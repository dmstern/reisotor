import type { FastifyPluginAsync } from 'fastify';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { db } from '../db/index.js';
import { uploadsDir } from '../uploads.js';
import {
  isTripGuest,
  requireTripMember,
  requireTripParticipant,
  resolveBooleanFlag,
  resolveGuestVisibleFlag,
} from '../tripAccess.js';
import { recordActivity } from '../activity.js';
import { sanitizeHtml } from '../utils/sanitizeHtml.js';
import { isUserRestricted } from '../registrationConfig.js';
import { registerUpload, associateUploadWithTrip } from '../uploadRegistry.js';
import {
  extractUploadFilenameFromUrl,
  getSoftDeletedPhotoFilenames,
  hasActiveLinksForDraftEntity,
  syncDiaryEntryPhotos,
  syncDiaryGuestVisibilityToPhotos,
} from '../services/photoSync.js';

interface EntryRow {
  id: number;
  trip_id: number;
  author_id: number;
  title: string | null;
  content: string;
  images: string | null;
  date: string;
  created_at: string;
  updated_at: string | null;
  deleted_at?: string | null;
  is_draft: number;
  guest_visible: number;
  author_username?: string;
  author_avatar?: string;
}

interface DiaryImageObject {
  url: string;
  original_name?: string;
  guest_visible?: boolean;
}

type DiaryImageInput = string | DiaryImageObject;

interface EntryBody {
  trip_id: number;
  title?: string;
  content: string;
  content_format?: 'html' | 'legacy';
  images?: DiaryImageInput[];
  excursion_ids?: number[];
  spot_ids?: number[];
  date?: string;
  is_draft?: boolean;
  guest_visible?: boolean | number;
}

// Top-level pre-compiled statements for hot paths
const deleteDiaryExcursionsStmt = db.prepare('DELETE FROM diary_excursions WHERE entry_id = ?');
const insertDiaryExcursionStmt = db.prepare(
  'INSERT INTO diary_excursions (entry_id, idea_id) VALUES (?, ?)'
);

const deleteDiarySpotsStmt = db.prepare('DELETE FROM diary_spots WHERE entry_id = ?');
const insertDiarySpotStmt = db.prepare('INSERT INTO diary_spots (entry_id, spot_id) VALUES (?, ?)');

const recordEditorStmt = db.prepare(
  `INSERT INTO diary_entry_editors (entry_id, user_id, edited_at) VALUES (?, ?, ?)
   ON CONFLICT(entry_id, user_id) DO UPDATE SET edited_at = excluded.edited_at`
);

const selectEntryByIdStmt = db.prepare(
  'SELECT e.*, u.username as author_username, u.avatar as author_avatar FROM diary_entries e LEFT JOIN users u ON e.author_id = u.id WHERE e.id = ?'
);
const selectEntryTripIdByIdStmt = db.prepare(
  'SELECT id, trip_id, guest_visible, is_draft, deleted_at FROM diary_entries WHERE id = ?'
);
const deleteDiaryEntryStmt = db.prepare('UPDATE diary_entries SET deleted_at = ? WHERE id = ?');

const selectDiaryLikeStmt = db.prepare(
  'SELECT id FROM diary_likes WHERE entry_id = ? AND user_id = ?'
);
const deleteDiaryLikeStmt = db.prepare('DELETE FROM diary_likes WHERE id = ?');
const insertDiaryLikeStmt = db.prepare(
  'INSERT INTO diary_likes (entry_id, user_id, created_at) VALUES (?, ?, ?)'
);

const insertDiaryCommentStmt = db.prepare(
  'INSERT INTO diary_comments (entry_id, author_id, content, created_at) VALUES (?, ?, ?, ?)'
);
const selectDiaryCommentByIdStmt = db.prepare(
  `SELECT diary_comments.*, users.username as author_username, users.avatar as author_avatar,
     (SELECT COUNT(*) FROM diary_comment_likes WHERE comment_id = diary_comments.id) AS like_count,
     CASE WHEN EXISTS (
       SELECT 1 FROM diary_comment_likes WHERE comment_id = diary_comments.id AND user_id = ?
     ) THEN 1 ELSE 0 END AS liked
   FROM diary_comments LEFT JOIN users ON diary_comments.author_id = users.id WHERE diary_comments.id = ?`
);
const selectDiaryCommentsByTripStmt = db.prepare(
  `SELECT diary_comments.*, u.username as author_username, u.avatar as author_avatar,
     (SELECT COUNT(*) FROM diary_comment_likes WHERE comment_id = diary_comments.id) AS like_count,
     CASE WHEN EXISTS (
       SELECT 1 FROM diary_comment_likes WHERE comment_id = diary_comments.id AND user_id = ?
     ) THEN 1 ELSE 0 END AS liked
   FROM diary_comments LEFT JOIN users u ON diary_comments.author_id = u.id
   JOIN diary_entries ON diary_entries.id = diary_comments.entry_id
   WHERE diary_entries.trip_id = ?
   ORDER BY diary_comments.created_at ASC, diary_comments.id ASC`
);
const selectDiaryCommentsByTripGuestStmt = db.prepare(
  `SELECT diary_comments.*, u.username as author_username, u.avatar as author_avatar,
     (SELECT COUNT(*) FROM diary_comment_likes WHERE comment_id = diary_comments.id) AS like_count,
     CASE WHEN EXISTS (
       SELECT 1 FROM diary_comment_likes WHERE comment_id = diary_comments.id AND user_id = ?
     ) THEN 1 ELSE 0 END AS liked
   FROM diary_comments LEFT JOIN users u ON diary_comments.author_id = u.id
   JOIN diary_entries ON diary_entries.id = diary_comments.entry_id
   WHERE diary_entries.trip_id = ?
     AND diary_entries.deleted_at IS NULL
     AND diary_entries.is_draft = 0
     AND diary_entries.guest_visible = 1
   ORDER BY diary_comments.created_at ASC, diary_comments.id ASC`
);
const updateDiaryGuestVisibilityStmt = db.prepare(
  'UPDATE diary_entries SET guest_visible = ? WHERE id = ?'
);
const selectDiaryCommentWithTripStmt = db.prepare(
  `SELECT diary_comments.id, diary_comments.author_id, diary_entries.trip_id,
          diary_entries.guest_visible, diary_entries.is_draft, diary_entries.deleted_at
   FROM diary_comments
   JOIN diary_entries ON diary_entries.id = diary_comments.entry_id
   WHERE diary_comments.id = ?`
);
const deleteDiaryCommentStmt = db.prepare('DELETE FROM diary_comments WHERE id = ?');
const updateDiaryCommentStmt = db.prepare(
  'UPDATE diary_comments SET content = ?, updated_at = ? WHERE id = ?'
);
const selectDiaryCommentLikeStmt = db.prepare(
  'SELECT id FROM diary_comment_likes WHERE comment_id = ? AND user_id = ?'
);
const insertDiaryCommentLikeStmt = db.prepare(
  'INSERT INTO diary_comment_likes (comment_id, user_id, created_at) VALUES (?, ?, ?)'
);
const deleteDiaryCommentLikeStmt = db.prepare('DELETE FROM diary_comment_likes WHERE id = ?');
const countDiaryCommentLikesStmt = db.prepare(
  'SELECT COUNT(*) as count FROM diary_comment_likes WHERE comment_id = ?'
);

// Zuordnung Tagebucheintrag -> Ausflüge (m:n, analog syncExcursionSpots in ideas.ts): wird bei
// jedem Anlegen/Bearbeiten komplett neu geschrieben statt gedifft – kleine Anzahl Zeilen pro Eintrag.
function syncDiaryExcursions(entryId: number, excursionIds: number[]) {
  deleteDiaryExcursionsStmt.run(entryId);

  for (const excursionId of excursionIds) {
    insertDiaryExcursionStmt.run(entryId, excursionId);
  }
}

function excursionIdsFor(entryIds: number[], guestOnly = false): Map<number, number[]> {
  const map = new Map<number, number[]>();

  if (!entryIds.length) {
    return map;
  }

  const placeholders = entryIds.map(() => '?').join(',');
  const query = guestOnly
    ? `SELECT de.entry_id, de.idea_id
       FROM diary_excursions de
       JOIN ideas i ON i.id = de.idea_id
       WHERE de.entry_id IN (${placeholders}) AND i.deleted_at IS NULL AND i.guest_visible = 1`
    : `SELECT entry_id, idea_id FROM diary_excursions WHERE entry_id IN (${placeholders})`;
  const rows = db.prepare(query).all(...entryIds) as { entry_id: number; idea_id: number }[];

  for (const row of rows) {
    const list = map.get(row.entry_id) ?? [];
    list.push(row.idea_id);
    map.set(row.entry_id, list);
  }

  return map;
}

// Zuordnung Tagebucheintrag -> Spots (m:n, gleiches Muster wie syncDiaryExcursions oben) - direkte
// Verknüpfung OHNE (wie früher, #216) im Hintergrund einen Ein-Spot-Ausflug anzulegen.
function syncDiarySpots(entryId: number, spotIds: number[]) {
  deleteDiarySpotsStmt.run(entryId);

  for (const spotId of spotIds) {
    insertDiarySpotStmt.run(entryId, spotId);
  }
}

function spotIdsFor(entryIds: number[], guestOnly = false): Map<number, number[]> {
  const map = new Map<number, number[]>();

  if (!entryIds.length) {
    return map;
  }

  const placeholders = entryIds.map(() => '?').join(',');
  const query = guestOnly
    ? `SELECT ds.entry_id, ds.spot_id
       FROM diary_spots ds
       JOIN spots s ON s.id = ds.spot_id
       WHERE ds.entry_id IN (${placeholders}) AND s.deleted_at IS NULL AND s.guest_visible = 1`
    : `SELECT entry_id, spot_id FROM diary_spots WHERE entry_id IN (${placeholders})`;
  const rows = db.prepare(query).all(...entryIds) as { entry_id: number; spot_id: number }[];

  for (const row of rows) {
    const list = map.get(row.entry_id) ?? [];
    list.push(row.spot_id);
    map.set(row.entry_id, list);
  }

  return map;
}

// Mit-Bearbeiter:innen (#93) - Haupt-Autorin bleibt author_id, jede:r andere Bearbeiter:in landet
// zusätzlich hier, geordnet nach erster Bearbeitung.
function editorIdsFor(entryIds: number[]): Map<number, number[]> {
  const map = new Map<number, number[]>();

  if (!entryIds.length) {
    return map;
  }

  const placeholders = entryIds.map(() => '?').join(',');
  const rows = db
    .prepare(
      `SELECT entry_id, user_id FROM diary_entry_editors WHERE entry_id IN (${placeholders}) ORDER BY edited_at ASC`
    )
    .all(...entryIds) as { entry_id: number; user_id: number }[];

  for (const row of rows) {
    const list = map.get(row.entry_id) ?? [];
    list.push(row.user_id);
    map.set(row.entry_id, list);
  }

  return map;
}

function recordEditor(entryId: number, userId: number) {
  recordEditorStmt.run(entryId, userId, new Date().toISOString());
}

interface CommentBody {
  content: string;
}

interface ImageUploadBody {
  data: string;
  filename?: string;
  trip_id?: number;
}

const ALLOWED_IMAGE_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};
const MAX_IMAGE_MB = 5;
const MAX_IMAGE_BYTES = MAX_IMAGE_MB * 1024 * 1024;
const HTTP_PAYLOAD_TOO_LARGE = 413;

function normalizeDiaryImages(images: DiaryImageInput[] | undefined): DiaryImageInput[] {
  if (!Array.isArray(images)) {
    return [];
  }

  const normalized: DiaryImageInput[] = [];

  for (const img of images) {
    if (!img) {
      continue;
    }

    if (typeof img === 'string') {
      normalized.push(img);
      continue;
    }

    if (typeof img === 'object' && typeof img.url === 'string' && img.url) {
      const next: DiaryImageObject = { url: img.url };

      if (typeof img.original_name === 'string' && img.original_name) {
        next.original_name = img.original_name;
      }

      if (typeof img.guest_visible === 'boolean') {
        next.guest_visible = img.guest_visible;
      }

      normalized.push(next);
    }
  }

  return normalized;
}

function isDiaryImageVisibleForGuest(image: DiaryImageInput): boolean {
  if (typeof image === 'string') {
    return true;
  }

  return image.guest_visible !== false;
}

interface SerializeEntryOptions {
  excursionIds: number[];
  spotIds?: number[];
  editorIds?: number[];
  guestOnly?: boolean;
  deletedFilenames?: Set<string>;
}

function preserveSoftDeletedDiaryImages(
  prevRawImages: string | null,
  nextImages: DiaryImageInput[],
  deletedFilenames: Set<string>
): void {
  if (!prevRawImages || deletedFilenames.size === 0) {
    return;
  }

  let prevParsed: unknown;

  try {
    prevParsed = JSON.parse(prevRawImages);
  } catch {
    return;
  }

  if (!Array.isArray(prevParsed)) {
    return;
  }

  const presentUrls = new Set(nextImages.map((img) => (typeof img === 'string' ? img : img?.url)));

  for (const prevItem of prevParsed) {
    const prevUrl = typeof prevItem === 'string' ? prevItem : prevItem?.url;
    const prevFilename = extractUploadFilenameFromUrl(prevUrl);

    if (prevFilename && deletedFilenames.has(prevFilename) && !presentUrls.has(prevUrl)) {
      nextImages.push(prevItem);
      presentUrls.add(prevUrl);
    }
  }
}

function serializeEntry(row: EntryRow, options: SerializeEntryOptions) {
  const {
    excursionIds,
    spotIds = [],
    editorIds = [],
    guestOnly = false,
    deletedFilenames,
  } = options;
  let images: DiaryImageInput[] = [];

  if (row.images) {
    try {
      const parsed = JSON.parse(row.images);

      if (Array.isArray(parsed)) {
        images = parsed.filter(Boolean);
      }
    } catch {
      images = [];
    }
  }

  if (deletedFilenames && deletedFilenames.size > 0) {
    images = images.filter((img) => {
      const url = typeof img === 'string' ? img : img?.url;
      const filename = extractUploadFilenameFromUrl(url);
      return !filename || !deletedFilenames.has(filename);
    });
  }

  if (guestOnly) {
    images = images.filter(isDiaryImageVisibleForGuest);
  }

  return {
    ...row,
    date: row.date || row.created_at?.slice(0, 10) || new Date().toISOString().slice(0, 10),
    images,
    excursion_ids: excursionIds,
    spot_ids: spotIds,
    editor_ids: editorIds,
  };
}

export const diaryRoutes: FastifyPluginAsync = async (app) => {
  app.get<{ Querystring: { trip_id?: string } }>('/diary', async (req, reply) => {
    if (!req.query.trip_id) {
      return reply.code(400).send({ error: 'trip_id erforderlich' });
    }

    if (!requireTripMember(reply, req.query.trip_id, req.session.userId)) {
      return;
    }

    const guestOnly = isTripGuest(Number(req.query.trip_id), req.session.userId!);

    // Entwürfe (is_draft) sind rein persönlich (#89) - nur für die eigene author_id sichtbar.
    // Gäste sehen ausschließlich veröffentlichte, explizit für Gäste freigegebene Einträge.
    const rows = guestOnly
      ? (db
          .prepare(
            'SELECT e.*, u.username as author_username, u.avatar as author_avatar FROM diary_entries e LEFT JOIN users u ON e.author_id = u.id WHERE e.trip_id = ? AND e.deleted_at IS NULL AND e.is_draft = 0 AND e.guest_visible = 1 ORDER BY e.date DESC, e.created_at DESC, e.id DESC'
          )
          .all(req.query.trip_id) as EntryRow[])
      : (db
          .prepare(
            'SELECT e.*, u.username as author_username, u.avatar as author_avatar FROM diary_entries e LEFT JOIN users u ON e.author_id = u.id WHERE e.trip_id = ? AND e.deleted_at IS NULL AND (e.is_draft = 0 OR e.author_id = ?) ORDER BY e.date DESC, e.created_at DESC, e.id DESC'
          )
          .all(req.query.trip_id, req.session.userId) as EntryRow[]);
    const entryIds = rows.map((row) => row.id);
    const excursionIds = excursionIdsFor(entryIds, guestOnly);
    const spotIds = spotIdsFor(entryIds, guestOnly);
    const editorIds = editorIdsFor(entryIds);
    const deletedFilenames = getSoftDeletedPhotoFilenames(Number(req.query.trip_id));
    return rows.map((row) =>
      serializeEntry(row, {
        excursionIds: excursionIds.get(row.id) ?? [],
        spotIds: spotIds.get(row.id) ?? [],
        editorIds: editorIds.get(row.id) ?? [],
        guestOnly,
        deletedFilenames,
      })
    );
  });

  // trip_id jetzt erforderlich (vorher lieferten beide Routen ungefiltert ALLE Likes/Kommentare
  // aller Urlaube zurück – seit Einführung des Mitgliedschaftskonzepts wäre das ein Datenleck über
  // Urlaubsgrenzen hinweg, siehe tripAccess.ts).
  app.get<{ Querystring: { trip_id?: string } }>('/diary/likes', async (req, reply) => {
    if (!req.query.trip_id) {
      return reply.code(400).send({ error: 'trip_id erforderlich' });
    }

    if (!requireTripMember(reply, req.query.trip_id, req.session.userId)) {
      return;
    }

    if (isTripGuest(Number(req.query.trip_id), req.session.userId!)) {
      return db
        .prepare(
          `SELECT diary_likes.* FROM diary_likes
           JOIN diary_entries ON diary_entries.id = diary_likes.entry_id
           WHERE diary_entries.trip_id = ?
             AND diary_entries.deleted_at IS NULL
             AND diary_entries.is_draft = 0
             AND diary_entries.guest_visible = 1`
        )
        .all(req.query.trip_id);
    }

    return db
      .prepare(
        `SELECT diary_likes.* FROM diary_likes
         JOIN diary_entries ON diary_entries.id = diary_likes.entry_id
         WHERE diary_entries.trip_id = ?`
      )
      .all(req.query.trip_id);
  });

  app.get<{ Querystring: { trip_id?: string } }>('/diary/comments', async (req, reply) => {
    if (!req.query.trip_id) {
      return reply.code(400).send({ error: 'trip_id erforderlich' });
    }

    if (!requireTripMember(reply, req.query.trip_id, req.session.userId)) {
      return;
    }

    if (isTripGuest(Number(req.query.trip_id), req.session.userId!)) {
      return selectDiaryCommentsByTripGuestStmt.all(req.session.userId ?? null, req.query.trip_id);
    }

    return selectDiaryCommentsByTripStmt.all(req.session.userId ?? null, req.query.trip_id);
  });

  // Nimmt ein bereits client-seitig (Canvas-API) verkleinertes/komprimiertes Bild als Data-URL
  // entgegen und legt es als Datei ab – bewusst kein serverseitiges Resizing (z. B. via sharp),
  // das ist auf dem ressourcenschwachen Raspberry Pi 2 zu teuer.
  app.post<{ Body: ImageUploadBody }>('/diary/images', async (req, reply) => {
    if (isUserRestricted(req.session.userId)) {
      return reply.code(403).send({ error: 'Eingeschränkter Modus - Kein Datei-Upload möglich' });
    }

    if (req.body?.trip_id != null) {
      if (!requireTripParticipant(reply, req.body.trip_id, req.session.userId)) {
        return;
      }
    }

    const match = /^data:(image\/[a-z]+);base64,(.+)$/.exec(req.body?.data ?? '');

    if (!match) {
      return reply.code(400).send({ error: 'Ungültiges Bildformat' });
    }

    const [, mimeType, base64] = match;
    const extension = ALLOWED_IMAGE_TYPES[mimeType];

    if (!extension) {
      return reply.code(400).send({ error: 'Nicht unterstützter Bildtyp' });
    }

    const buffer = Buffer.from(base64, 'base64');

    if (buffer.byteLength > MAX_IMAGE_BYTES) {
      return reply
        .code(HTTP_PAYLOAD_TOO_LARGE)
        .send({ error: 'Bild ist zu groß (max. 5 MB nach Komprimierung)' });
    }

    const filename = `${randomUUID()}.${extension}`;
    await writeFile(path.join(uploadsDir, filename), buffer);
    registerUpload(filename, req.body?.trip_id ?? null, req.session.userId!);
    reply.code(201);
    const rawName = req.body?.filename
      ? req.body.filename
          .split(/[\\/]/)
          .pop()
          ?.replace(/[\x00-\x1f\x7f]/g, '')
          .trim()
      : '';
    const originalName = rawName || filename;
    return {
      url: `/api/uploads/${filename}`,
      original_name: originalName,
    };
  });

  app.post<{ Body: EntryBody }>('/diary', async (req, reply) => {
    const { trip_id, title, content, images, excursion_ids, spot_ids, date } = req.body;

    if (!requireTripParticipant(reply, trip_id, req.session.userId)) {
      return;
    }

    const isHtml = req.body.content_format === 'html';
    const now = new Date().toISOString();
    const sanitizedImages = normalizeDiaryImages(images);
    const guestVisible = resolveGuestVisibleFlag(trip_id, req.body.guest_visible);
    const result = db
      .prepare(
        'INSERT INTO diary_entries (trip_id, author_id, title, content, content_format, images, date, created_at, is_draft, guest_visible) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(
        trip_id,
        req.session.userId,
        title ?? null,
        isHtml ? sanitizeHtml(content) : content,
        isHtml ? 'html' : 'legacy',
        JSON.stringify(sanitizedImages),
        // Client schickt immer ein vorausgewähltes Datum (Default: heute, siehe DiaryView.vue) -
        // der Fallback hier greift nur defensiv, falls ein Client das Feld doch mal wegließe.
        date || now.slice(0, 10),
        now,
        req.body.is_draft ? 1 : 0,
        guestVisible
      );
    const entryId = result.lastInsertRowid as number;

    for (const img of sanitizedImages) {
      const url = typeof img === 'string' ? img : img?.url;

      if (url && typeof url === 'string' && url.startsWith('/api/uploads/')) {
        const filename = url.slice('/api/uploads/'.length);

        if (filename) {
          associateUploadWithTrip(filename, trip_id, req.session.userId);
        }
      }
    }

    syncDiaryEntryPhotos({
      entryId,
      tripId: trip_id,
      authorId: req.session.userId ?? null,
      isDraft: Boolean(req.body.is_draft),
      guestVisible: guestVisible === 1,
      images: sanitizedImages,
    });
    syncDiaryExcursions(entryId, excursion_ids ?? []);
    syncDiarySpots(entryId, spot_ids ?? []);
    recordActivity(trip_id, 'diary', entryId, 'created', req.session.userId!);
    reply.code(201);
    const row = selectEntryByIdStmt.get(entryId) as EntryRow;
    return serializeEntry(row, {
      excursionIds: excursion_ids ?? [],
      spotIds: spot_ids ?? [],
    });
  });

  // Bearbeiten ist seit #93 nicht mehr nur der Autorin/dem Autor vorbehalten - jedes Trip-Mitglied
  // darf z. B. ein falsches Datum korrigieren. Wer nicht selbst die Haupt-Autorin/der Haupt-Autor
  // ist, wird zusätzlich als Mit-Bearbeiter:in vermerkt (recordEditor) - Löschen bleibt bewusst
  // author-only (siehe DELETE-Route unten), das ist eine deutlich folgenreichere Aktion.
  app.put<{ Params: { id: string }; Body: EntryBody }>('/diary/:id', async (req, reply) => {
    const entry = selectEntryByIdStmt.get(req.params.id) as EntryRow | undefined;

    if (!entry) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripParticipant(reply, entry.trip_id, req.session.userId)) {
      return;
    }

    // Ein Entwurf bleibt rein persönlich (#89) - anders als veröffentlichte Einträge (dort darf seit
    // #93 jedes Trip-Mitglied mitbearbeiten) darf ihn nur die anlegende Person anfassen.
    if (entry.is_draft && entry.author_id !== req.session.userId) {
      return reply
        .code(403)
        .send({ error: 'Nur die Autorin/der Autor kann diesen Entwurf bearbeiten' });
    }

    const { title, content, images, excursion_ids, spot_ids, date } = req.body;
    const isHtml = req.body.content_format === 'html';
    const now = new Date().toISOString();
    let isDraft = entry.is_draft;

    if (req.body.is_draft !== undefined) {
      isDraft = req.body.is_draft ? 1 : 0;
    }

    const guestVisible = resolveBooleanFlag(req.body.guest_visible, entry.guest_visible);
    const sanitizedImages = normalizeDiaryImages(images);
    const deletedFilenames = getSoftDeletedPhotoFilenames(entry.trip_id);
    // Im Papierkorb liegende Fotos im JSON bewahren, damit Wiederherstellen sie zurückbringt
    preserveSoftDeletedDiaryImages(entry.images, sanitizedImages, deletedFilenames);

    db.prepare(
      'UPDATE diary_entries SET title = ?, content = ?, content_format = ?, images = ?, date = ?, updated_at = ?, is_draft = ?, guest_visible = ? WHERE id = ?'
    ).run(
      title ?? null,
      isHtml ? sanitizeHtml(content) : content,
      isHtml ? 'html' : 'legacy',
      JSON.stringify(sanitizedImages),
      date || entry.date || now.slice(0, 10),
      now,
      isDraft,
      guestVisible,
      req.params.id
    );

    for (const img of sanitizedImages) {
      const url = typeof img === 'string' ? img : img?.url;

      if (url && typeof url === 'string' && url.startsWith('/api/uploads/')) {
        const filename = url.slice('/api/uploads/'.length);

        if (filename) {
          associateUploadWithTrip(filename, entry.trip_id, req.session.userId);
        }
      }
    }

    syncDiaryEntryPhotos({
      entryId: Number(req.params.id),
      tripId: entry.trip_id,
      authorId: entry.author_id,
      isDraft: Boolean(isDraft),
      guestVisible: guestVisible === 1,
      images: sanitizedImages,
    });
    syncDiaryExcursions(Number(req.params.id), excursion_ids ?? []);
    syncDiarySpots(Number(req.params.id), spot_ids ?? []);

    if (req.session.userId !== entry.author_id) {
      recordEditor(Number(req.params.id), req.session.userId!);
    }

    if (
      entry.is_draft === 1 &&
      isDraft === 0 &&
      hasActiveLinksForDraftEntity('diary', Number(req.params.id))
    ) {
      recordActivity(entry.trip_id, 'photos', null, 'updated', req.session.userId!);
    }

    recordActivity(entry.trip_id, 'diary', Number(req.params.id), 'updated', req.session.userId!);
    const row = selectEntryByIdStmt.get(req.params.id) as EntryRow;
    const editorIds = editorIdsFor([Number(req.params.id)]).get(Number(req.params.id)) ?? [];
    return serializeEntry(row, {
      excursionIds: excursion_ids ?? [],
      spotIds: spot_ids ?? [],
      editorIds,
      deletedFilenames,
    });
  });

  app.patch<{ Params: { id: string }; Body: { guest_visible: boolean | number } }>(
    '/diary/:id/guest-visibility',
    async (req, reply) => {
      const entry = selectEntryByIdStmt.get(req.params.id) as EntryRow | undefined;

      if (!entry || entry.deleted_at) {
        return reply.code(404).send({ error: 'Nicht gefunden' });
      }

      if (!requireTripParticipant(reply, entry.trip_id, req.session.userId)) {
        return;
      }

      if (entry.is_draft && entry.author_id !== req.session.userId) {
        return reply
          .code(403)
          .send({ error: 'Nur die Autorin/der Autor kann diesen Entwurf bearbeiten' });
      }

      const nextGuestVisible = req.body?.guest_visible ? 1 : 0;
      updateDiaryGuestVisibilityStmt.run(nextGuestVisible, entry.id);
      syncDiaryGuestVisibilityToPhotos(
        entry.id,
        entry.trip_id,
        Boolean(entry.is_draft),
        nextGuestVisible === 1
      );
      recordActivity(entry.trip_id, 'diary', entry.id, 'updated', req.session.userId!);
      return { id: entry.id, guest_visible: nextGuestVisible === 1 };
    }
  );

  app.delete<{ Params: { id: string } }>('/diary/:id', async (req, reply) => {
    const entry = selectEntryByIdStmt.get(req.params.id) as EntryRow | undefined;

    if (!entry) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripParticipant(reply, entry.trip_id, req.session.userId)) {
      return;
    }

    if (entry.author_id !== req.session.userId) {
      return reply
        .code(403)
        .send({ error: 'Nur die Autorin/der Autor kann diesen Beitrag löschen' });
    }

    // Weicher Löschvorgang (Papierkorb, routes/trash.ts): setzt nur deleted_at statt die Zeile
    // wirklich zu entfernen.
    deleteDiaryEntryStmt.run(new Date().toISOString(), req.params.id);
    recordActivity(entry.trip_id, 'diary', Number(req.params.id), 'deleted', req.session.userId!);
    return reply.code(204).send();
  });

  app.post<{ Params: { id: string } }>('/diary/:id/like', async (req, reply) => {
    const entry = selectEntryTripIdByIdStmt.get(req.params.id) as
      | {
          id: number;
          trip_id: number;
          guest_visible: number;
          is_draft: number;
          deleted_at: string | null;
        }
      | undefined;

    if (!entry) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripMember(reply, entry.trip_id, req.session.userId)) {
      return;
    }

    if (
      isTripGuest(entry.trip_id, req.session.userId!) &&
      (!entry.guest_visible || entry.is_draft || entry.deleted_at)
    ) {
      return reply.code(403).send({ error: 'Kein Zugriff auf diesen Inhalt' });
    }

    const existing = selectDiaryLikeStmt.get(req.params.id, req.session.userId) as
      { id: number } | undefined;

    if (existing) {
      deleteDiaryLikeStmt.run(existing.id);
      return { liked: false };
    }

    insertDiaryLikeStmt.run(req.params.id, req.session.userId, new Date().toISOString());
    // Nur beim Liken selbst, nicht beim Zurücknehmen (#97, Notification-Inbox) - ein Un-Like ist kein
    // neues, benachrichtigungswürdiges Ereignis.
    recordActivity(entry.trip_id, 'diary', entry.id, 'liked', req.session.userId!);
    return { liked: true };
  });

  app.post<{ Params: { id: string }; Body: CommentBody }>(
    '/diary/:id/comments',
    async (req, reply) => {
      const entry = selectEntryTripIdByIdStmt.get(req.params.id) as
        | {
            id: number;
            trip_id: number;
            guest_visible: number;
            is_draft: number;
            deleted_at: string | null;
          }
        | undefined;

      if (!entry) {
        return reply.code(404).send({ error: 'Nicht gefunden' });
      }

      if (!requireTripMember(reply, entry.trip_id, req.session.userId)) {
        return;
      }

      if (
        isTripGuest(entry.trip_id, req.session.userId!) &&
        (!entry.guest_visible || entry.is_draft || entry.deleted_at)
      ) {
        return reply.code(403).send({ error: 'Kein Zugriff auf diesen Inhalt' });
      }

      const result = insertDiaryCommentStmt.run(
        req.params.id,
        req.session.userId,
        req.body.content,
        new Date().toISOString()
      );
      recordActivity(entry.trip_id, 'diary', entry.id, 'commented', req.session.userId!);
      reply.code(201);
      return selectDiaryCommentByIdStmt.get(req.session.userId ?? null, result.lastInsertRowid);
    }
  );

  app.delete<{ Params: { id: string } }>('/diary/comments/:id', async (req, reply) => {
    const comment = selectDiaryCommentWithTripStmt.get(req.params.id) as
      | {
          id: number;
          author_id: number;
          trip_id: number;
          guest_visible: number;
          is_draft: number;
          deleted_at: string | null;
        }
      | undefined;

    if (!comment) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripMember(reply, comment.trip_id, req.session.userId)) {
      return;
    }

    if (
      isTripGuest(comment.trip_id, req.session.userId!) &&
      (!comment.guest_visible || comment.is_draft || comment.deleted_at)
    ) {
      return reply.code(403).send({ error: 'Kein Zugriff auf diesen Inhalt' });
    }

    if (comment.author_id !== req.session.userId) {
      return reply
        .code(403)
        .send({ error: 'Nur die Autorin/der Autor kann diesen Kommentar löschen' });
    }

    deleteDiaryCommentStmt.run(req.params.id);
    return reply.code(204).send();
  });

  app.put<{ Params: { id: string }; Body: CommentBody }>(
    '/diary/comments/:id',
    async (req, reply) => {
      const content = req.body?.content?.trim();

      if (!content) {
        return reply.code(400).send({ error: 'Inhalt darf nicht leer sein' });
      }

      const comment = selectDiaryCommentWithTripStmt.get(req.params.id) as
        | {
            id: number;
            author_id: number;
            trip_id: number;
            guest_visible: number;
            is_draft: number;
            deleted_at: string | null;
          }
        | undefined;

      if (!comment) {
        return reply.code(404).send({ error: 'Nicht gefunden' });
      }

      if (!requireTripMember(reply, comment.trip_id, req.session.userId)) {
        return;
      }

      if (
        isTripGuest(comment.trip_id, req.session.userId!) &&
        (!comment.guest_visible || comment.is_draft || comment.deleted_at)
      ) {
        return reply.code(403).send({ error: 'Kein Zugriff auf diesen Inhalt' });
      }

      if (comment.author_id !== req.session.userId) {
        return reply
          .code(403)
          .send({ error: 'Nur die Autorin/der Autor kann diesen Kommentar bearbeiten' });
      }

      updateDiaryCommentStmt.run(content, new Date().toISOString(), req.params.id);
      return selectDiaryCommentByIdStmt.get(req.session.userId ?? null, req.params.id);
    }
  );

  app.post<{ Params: { id: string } }>('/diary/comments/:id/like', async (req, reply) => {
    const comment = selectDiaryCommentWithTripStmt.get(req.params.id) as
      | {
          id: number;
          author_id: number;
          trip_id: number;
          guest_visible: number;
          is_draft: number;
          deleted_at: string | null;
        }
      | undefined;

    if (!comment) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripMember(reply, comment.trip_id, req.session.userId)) {
      return;
    }

    if (
      isTripGuest(comment.trip_id, req.session.userId!) &&
      (!comment.guest_visible || comment.is_draft || comment.deleted_at)
    ) {
      return reply.code(403).send({ error: 'Kein Zugriff auf diesen Inhalt' });
    }

    const existing = selectDiaryCommentLikeStmt.get(req.params.id, req.session.userId) as
      { id: number } | undefined;

    let liked: boolean;

    if (existing) {
      deleteDiaryCommentLikeStmt.run(existing.id);
      liked = false;
    } else {
      insertDiaryCommentLikeStmt.run(req.params.id, req.session.userId, new Date().toISOString());
      recordActivity(comment.trip_id, 'diary', comment.id, 'liked', req.session.userId!);
      liked = true;
    }

    const countRow = countDiaryCommentLikesStmt.get(req.params.id) as { count: number };
    return { liked, like_count: countRow.count };
  });
};
