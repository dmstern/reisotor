import type { FastifyPluginAsync } from 'fastify';
import { randomUUID } from 'node:crypto';
import { writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { db } from '../db/index.js';
import { uploadsDir } from '../uploads.js';
import { requireTripParticipant } from '../tripAccess.js';
import { recordActivity } from '../activity.js';
import { isUserRestricted } from '../registrationConfig.js';
import { registerUpload, deleteUpload } from '../uploadRegistry.js';
import {
  isPhotoLinkDomain,
  syncAttachmentToPhoto,
  unlinkAttachmentFromPhoto,
} from '../services/photoSync.js';

export type AttachmentDomain =
  'ideas' | 'spots' | 'notes' | 'schedule' | 'budget' | 'excursion_legs';

// Mappt jede Domäne auf ihre Tabelle – daraus wird trip_id server-seitig nachgeschlagen (nie vom
// Client vertraut), das verhindert Spoofing/Cross-Trip-Zugriff über eine falsche trip_id im Body.
// 'spots' deckt seit der Verschmelzung von Unterkunft in Spots (siehe Migrationskommentar in
// db/index.ts) auch Unterkunft-Anhänge (Tickets/Buchungsbestätigungen) ab – jeder Spot kann jetzt
// Datei-Anhänge tragen, nicht mehr nur die vormals eigene Unterkunft-Tabelle. 'ideas' deckt seit
// #176 (Ablösung von travel_items) auch die ehemaligen Reise-Etappen-Anhänge (Tickets/Buchungs-
// bestätigungen) ab - eine Tour mit gesetztem role trägt jetzt dieselben Anhänge wie zuvor der
// travel_items-Eintrag (siehe Migrationsblock in db/index.ts, der bestehende domain='travel'-Zeilen
// einmalig auf domain='ideas' + die neue Tour-Id umhängt).
// 'excursion_legs' erlaubt Datei-Anhänge (Tickets, Buchungen) pro einzelner Teilstrecke (#361).
const DOMAIN_TABLE: Record<AttachmentDomain, string> = {
  ideas: 'ideas',
  spots: 'spots',
  notes: 'notes',
  schedule: 'schedule_items',
  budget: 'budget_items',
  excursion_legs: 'excursion_legs',
};

function isAttachmentDomain(domain: string): domain is AttachmentDomain {
  return domain in DOMAIN_TABLE;
}

interface AttachmentRow {
  id: number;
  trip_id: number;
  domain: string;
  entity_id: number;
  filename: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  uploaded_by: number;
  created_at: string;
}

function serialize(row: AttachmentRow) {
  return { ...row, url: `/api/uploads/${row.filename}` };
}

/** Löst domain+entity_id zur trip_id des referenzierten Objekts auf (404, falls das Objekt nicht
 *  existiert) – entity_id ist polymorph (siehe attachments-Tabelle, analog trip_activity), es gibt
 *  daher keinen SQL-FK, der das automatisch prüfen würde. */
function tripIdForEntity(domain: AttachmentDomain, entityId: number): number | null {
  if (domain === 'excursion_legs') {
    const row = db
      .prepare(
        'SELECT i.trip_id FROM excursion_legs el JOIN ideas i ON el.idea_id = i.id WHERE el.id = ?'
      )
      .get(entityId) as { trip_id: number } | undefined;
    return row?.trip_id ?? null;
  }

  const row = db
    .prepare(`SELECT trip_id FROM ${DOMAIN_TABLE[domain]} WHERE id = ?`)
    .get(entityId) as { trip_id: number } | undefined;
  return row?.trip_id ?? null;
}

interface UploadBody {
  domain: string;
  entity_id: number;
  data: string;
  filename: string;
}

// Erweitert gegenüber routes/diary.ts's /diary/images um application/pdf (Tickets/Dokumente sind
// oft PDFs, nicht nur Fotos) – bewusst weiterhin kein serverseitiges Resizing/Verarbeiten (siehe
// dortiger Kommentar zum ressourcenschwachen Raspberry Pi 2 Host).
const ALLOWED_MIME_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};
const MAX_ATTACHMENT_MB = 15;
const MAX_ATTACHMENT_BYTES = MAX_ATTACHMENT_MB * 1024 * 1024;
const HTTP_PAYLOAD_TOO_LARGE = 413;

export const attachmentsRoutes: FastifyPluginAsync = async (app) => {
  app.get<{ Querystring: { domain?: string; entity_id?: string; trip_id?: string } }>(
    '/attachments',
    async (req, reply) => {
      const { domain, entity_id, trip_id } = req.query;

      if (trip_id != null && !domain && !entity_id) {
        const tripId = Number(trip_id);

        if (Number.isNaN(tripId)) {
          return reply.code(400).send({ error: 'Ungültige trip_id' });
        }

        if (!requireTripParticipant(reply, tripId, req.session.userId)) {
          return;
        }

        return db
          .prepare(
            `SELECT * FROM attachments
             WHERE trip_id = ?
               AND NOT EXISTS (
                 SELECT 1 FROM trip_photos tp
                 WHERE tp.trip_id = attachments.trip_id
                   AND tp.filename = attachments.filename
                   AND tp.deleted_at IS NOT NULL
               )
             ORDER BY created_at ASC`
          )
          .all(tripId)
          .map((row) => serialize(row as AttachmentRow));
      }

      if (!domain || !entity_id || !isAttachmentDomain(domain)) {
        return reply.code(400).send({ error: 'domain und entity_id erforderlich' });
      }

      const tripId = tripIdForEntity(domain, Number(entity_id));

      if (tripId == null) {
        return reply.code(404).send({ error: 'Nicht gefunden' });
      }

      if (!requireTripParticipant(reply, tripId, req.session.userId)) {
        return;
      }

      return db
        .prepare(
          `SELECT * FROM attachments
           WHERE domain = ? AND entity_id = ?
             AND NOT EXISTS (
               SELECT 1 FROM trip_photos tp
               WHERE tp.trip_id = attachments.trip_id
                 AND tp.filename = attachments.filename
                 AND tp.deleted_at IS NOT NULL
             )
           ORDER BY created_at ASC`
        )
        .all(domain, Number(entity_id))
        .map((row) => serialize(row as AttachmentRow));
    }
  );

  app.post<{ Body: UploadBody }>('/attachments', async (req, reply) => {
    const { domain, entity_id, filename } = req.body ?? {};

    if (!domain || !entity_id || !isAttachmentDomain(domain)) {
      return reply.code(400).send({ error: 'domain und entity_id erforderlich' });
    }

    const tripId = tripIdForEntity(domain, entity_id);

    if (tripId == null) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripParticipant(reply, tripId, req.session.userId)) {
      return;
    }

    if (isUserRestricted(req.session.userId)) {
      return reply.code(403).send({ error: 'Eingeschränkter Modus - Kein Datei-Upload möglich' });
    }

    const match = /^data:([a-z0-9.+-]+\/[a-z0-9.+-]+);base64,(.+)$/i.exec(req.body?.data ?? '');

    if (!match) {
      return reply.code(400).send({ error: 'Ungültiges Dateiformat' });
    }

    const [, mimeType, base64] = match;
    const extension = ALLOWED_MIME_TYPES[mimeType];

    if (!extension) {
      return reply.code(400).send({ error: 'Nicht unterstützter Dateityp' });
    }

    const buffer = Buffer.from(base64, 'base64');

    if (buffer.byteLength > MAX_ATTACHMENT_BYTES) {
      return reply.code(HTTP_PAYLOAD_TOO_LARGE).send({ error: 'Datei ist zu groß (max. 15 MB)' });
    }

    const storedFilename = `${randomUUID()}.${extension}`;
    await writeFile(path.join(uploadsDir, storedFilename), buffer);

    const result = db
      .prepare(
        `INSERT INTO attachments (trip_id, domain, entity_id, filename, original_name, mime_type, size_bytes, uploaded_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        tripId,
        domain,
        entity_id,
        storedFilename,
        filename || storedFilename,
        mimeType,
        buffer.byteLength,
        req.session.userId,
        new Date().toISOString()
      );
    registerUpload(storedFilename, tripId, req.session.userId!);

    if (isPhotoLinkDomain(domain) && mimeType.startsWith('image/')) {
      syncAttachmentToPhoto({
        tripId,
        domain,
        entityId: entity_id,
        filename: storedFilename,
        originalName: filename || storedFilename,
        mimeType,
        sizeBytes: buffer.byteLength,
        uploadedBy: req.session.userId!,
        buffer,
      });
    }

    recordActivity(tripId, domain, entity_id, 'attachment_added', req.session.userId!);
    reply.code(201);
    const row = db
      .prepare('SELECT * FROM attachments WHERE id = ?')
      .get(result.lastInsertRowid) as AttachmentRow;
    return serialize(row);
  });

  app.get<{ Params: { id: string } }>('/attachments/:id/download', async (req, reply) => {
    const existing = db.prepare('SELECT * FROM attachments WHERE id = ?').get(req.params.id) as
      AttachmentRow | undefined;

    if (!existing) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripParticipant(reply, existing.trip_id, req.session.userId)) {
      return;
    }

    const safeAsciiName = existing.original_name.replace(/["\\]/g, '_');
    const encodedName = encodeURIComponent(existing.original_name);
    reply.header(
      'Content-Disposition',
      `attachment; filename="${safeAsciiName}"; filename*=UTF-8''${encodedName}`
    );
    reply.header('Cache-Control', 'private, max-age=3600');
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.type(existing.mime_type);
    return reply.sendFile(existing.filename, uploadsDir, { cacheControl: false });
  });

  app.delete<{ Params: { id: string } }>('/attachments/:id', async (req, reply) => {
    const existing = db.prepare('SELECT * FROM attachments WHERE id = ?').get(req.params.id) as
      AttachmentRow | undefined;

    if (!existing) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripParticipant(reply, existing.trip_id, req.session.userId)) {
      return;
    }

    db.prepare('DELETE FROM attachments WHERE id = ?').run(req.params.id);
    const keepFile = unlinkAttachmentFromPhoto({
      tripId: existing.trip_id,
      domain: existing.domain,
      entityId: existing.entity_id,
      filename: existing.filename,
    });

    if (!keepFile) {
      deleteUpload(existing.filename);
      await unlink(path.join(uploadsDir, existing.filename)).catch(() => {});
    }

    recordActivity(
      existing.trip_id,
      existing.domain,
      existing.entity_id,
      'attachment_removed',
      req.session.userId!
    );
    return reply.code(204).send();
  });
};
