import type { FastifyPluginAsync } from 'fastify';
import path from 'node:path';
import fs from 'node:fs';
import { db } from '../db/index.js';
import { uploadsDir } from '../uploads.js';
import { getUploads } from '../uploadRegistry.js';
import { getTripRole } from '../tripAccess.js';

const stmtIsAttachmentFilename = db.prepare('SELECT 1 FROM attachments WHERE filename = ? LIMIT 1');
const stmtHasTripCover = db.prepare('SELECT 1 FROM trips WHERE id = ? AND image_url = ? LIMIT 1');
const stmtHasGuestSpotCover = db.prepare(
  'SELECT 1 FROM spots WHERE trip_id = ? AND deleted_at IS NULL AND guest_visible = 1 AND image_url = ? LIMIT 1'
);
const stmtHasGuestIdeaCover = db.prepare(
  'SELECT 1 FROM ideas WHERE trip_id = ? AND deleted_at IS NULL AND guest_visible = 1 AND image_url = ? LIMIT 1'
);
const stmtGuestDiaryImages = db.prepare(
  `SELECT images FROM diary_entries
   WHERE trip_id = ? AND deleted_at IS NULL AND is_draft = 0 AND guest_visible = 1 AND images LIKE ?`
);

function hasGuestVisibleDiaryPhoto(rawImages: string | null, uploadUrl: string): boolean {
  if (!rawImages) {
    return false;
  }

  try {
    const parsed = JSON.parse(rawImages) as unknown;

    if (!Array.isArray(parsed)) {
      return false;
    }

    return parsed.some((item) => {
      if (typeof item === 'string') {
        return item === uploadUrl;
      }

      if (typeof item === 'object' && item !== null) {
        const candidate = item as { url?: unknown; guest_visible?: unknown };
        return candidate.url === uploadUrl && candidate.guest_visible !== false;
      }

      return false;
    });
  } catch {
    return false;
  }
}

/** Prüft, ob eine Upload-Datei für eine `guest`-Session eines Urlaubs freigegeben ist (#1027):
 *  - Dateien aus `attachments` (Tickets, Buchungen, PDFs) sind für Gäste immer gesperrt.
 *  - Erlaubt sind ausschließlich Trip-Titelbild, Cover freigegebener Spots/Touren sowie nicht
 *    ausgeblendete Fotos (`guest_visible !== false`) freigegebener, veröffentlichter Tagebucheinträge. */
function isUploadAccessibleForGuest(filename: string, tripId: number): boolean {
  if (stmtIsAttachmentFilename.get(filename)) {
    return false;
  }

  const uploadUrl = `/api/uploads/${filename}`;

  if (stmtHasTripCover.get(tripId, uploadUrl)) {
    return true;
  }

  if (stmtHasGuestSpotCover.get(tripId, uploadUrl)) {
    return true;
  }

  if (stmtHasGuestIdeaCover.get(tripId, uploadUrl)) {
    return true;
  }

  const diaryRows = stmtGuestDiaryImages.all(tripId, `%${filename}%`) as {
    images: string | null;
  }[];

  return diaryRows.some((row) => hasGuestVisibleDiaryPhoto(row.images, uploadUrl));
}

export const uploadsRoutes: FastifyPluginAsync = async (app) => {
  app.get<{ Params: { filename: string } }>('/uploads/:filename', async (req, reply) => {
    const rawFilename = req.params.filename;
    // Defensiver Path-Traversal-Schutz: Dateiname darf keine Verzeichnistrenner oder führende Punkte enthalten
    const filename = path.basename(rawFilename);

    if (!filename || filename !== rawFilename || filename.startsWith('.')) {
      return reply.code(400).send({ error: 'Ungültiger Dateiname' });
    }

    const userId = req.session.userId;

    if (!userId) {
      return reply.code(401).send({ error: 'Nicht eingeloggt' });
    }

    const records = getUploads(filename);

    if (records.length === 0) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    const hasAccess = records.some((record) => {
      if (record.trip_id != null) {
        const role = getTripRole(record.trip_id, userId);

        if (role === 'admin' || role === 'member') {
          return true;
        }

        if (role === 'guest') {
          return isUploadAccessibleForGuest(filename, record.trip_id);
        }

        return false;
      }

      return record.uploaded_by != null && record.uploaded_by === userId;
    });

    if (!hasAccess) {
      return reply.code(403).send({ error: 'Kein Zugriff auf diesen Urlaub' });
    }

    const filePath = path.join(uploadsDir, filename);

    if (!fs.existsSync(filePath)) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    reply.header('Cache-Control', 'private, max-age=3600');
    reply.header('X-Content-Type-Options', 'nosniff');
    return reply.sendFile(filename, uploadsDir, { cacheControl: false });
  });
};
