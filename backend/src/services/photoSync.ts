import fs from 'node:fs';
import path from 'node:path';
import { db } from '../db/index.js';
import { uploadsDir } from '../uploads.js';
import { registerUpload } from '../uploadRegistry.js';
import { computeSha256, extractImageDimensions, extractJpegExif } from '../utils/exif.js';
import { enqueuePhotoGeocode } from './photoGeocoder.js';

export const PHOTO_LINK_DOMAINS = ['diary', 'spots', 'schedule', 'notes', 'ideas'] as const;
export type PhotoLinkDomain = (typeof PHOTO_LINK_DOMAINS)[number];

const PHOTO_LINK_DOMAIN_SET = new Set<string>(PHOTO_LINK_DOMAINS);

export function isPhotoLinkDomain(domain: string): domain is PhotoLinkDomain {
  return PHOTO_LINK_DOMAIN_SET.has(domain);
}

const MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

const DOMAIN_TABLE: Record<PhotoLinkDomain, string> = {
  diary: 'diary_entries',
  spots: 'spots',
  schedule: 'schedule_items',
  notes: 'notes',
  ideas: 'ideas',
};

const UPLOAD_URL_PREFIX = '/api/uploads/';

const stmtGetPhotoByTripFilename = db.prepare(
  'SELECT id, guest_visible, source_type, deleted_at FROM trip_photos WHERE trip_id = ? AND filename = ? LIMIT 1'
);
const stmtInsertPhoto = db.prepare(
  `INSERT INTO trip_photos (
    trip_id, filename, original_name, mime_type, size_bytes, sha256,
    width, height, taken_at, taken_at_manual, lat, lng, altitude,
    source_type, guest_visible, uploaded_by, created_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?)`
);
const stmtInsertLink = db.prepare(
  'INSERT OR IGNORE INTO trip_photo_links (photo_id, domain, entity_id, created_at) VALUES (?, ?, ?, ?)'
);
const stmtInsertPhotoDownload = db.prepare(
  'INSERT OR IGNORE INTO trip_photo_downloads (photo_id, user_id, downloaded_at) VALUES (?, ?, ?)'
);
const stmtDeleteLink = db.prepare(
  'DELETE FROM trip_photo_links WHERE photo_id = ? AND domain = ? AND entity_id = ?'
);
const stmtSoftDeletedFilenames = db.prepare(
  'SELECT filename FROM trip_photos WHERE trip_id = ? AND deleted_at IS NOT NULL'
);
const stmtUpdatePhotoGuestVisible = db.prepare(
  'UPDATE trip_photos SET guest_visible = ?, updated_at = ? WHERE id = ?'
);
const stmtFindDiaryPhotos = db.prepare(
  `SELECT p.id, p.filename, p.guest_visible, p.source_type
   FROM trip_photo_links l
   JOIN trip_photos p ON p.id = l.photo_id
   WHERE l.domain = 'diary' AND l.entity_id = ? AND p.trip_id = ? AND p.deleted_at IS NULL`
);
const stmtHasOtherPublicDiaryLink = db.prepare(
  `SELECT 1
   FROM trip_photo_links l
   JOIN diary_entries d ON d.id = l.entity_id
   WHERE l.photo_id = ?
     AND l.domain = 'diary'
     AND l.entity_id != ?
     AND d.deleted_at IS NULL
     AND d.is_draft = 0
     AND d.guest_visible = 1
   LIMIT 1`
);
const stmtHasAnyPhotoLinkForEntity = db.prepare(
  `SELECT 1
   FROM trip_photo_links l
   JOIN trip_photos p ON p.id = l.photo_id
   WHERE l.domain = ? AND l.entity_id = ? AND p.deleted_at IS NULL
   LIMIT 1`
);
const stmtFindPhotosByFilename = db.prepare(
  `SELECT id, source_type, uploaded_by, guest_visible, deleted_at
   FROM trip_photos
   WHERE trip_id = ? AND (filename = ? OR thumb_filename = ?)`
);
const stmtLinksForDraftCheck = db.prepare(
  `SELECT l.photo_id, l.domain, l.entity_id,
          d.is_draft AS diary_is_draft, d.author_id AS diary_author_id, d.deleted_at AS diary_deleted_at,
          n.is_draft AS note_is_draft, n.created_by AS note_author_id, n.deleted_at AS note_deleted_at
   FROM trip_photo_links l
   LEFT JOIN diary_entries d ON l.domain = 'diary' AND d.id = l.entity_id
   LEFT JOIN notes n ON l.domain = 'notes' AND n.id = l.entity_id
   WHERE l.photo_id = ?`
);

export function sanitizeUploadFilename(raw: string): string | null {
  if (
    !raw ||
    raw.includes('/') ||
    raw.includes('\\') ||
    raw.includes('..') ||
    raw.startsWith('.')
  ) {
    return null;
  }

  const base = path.basename(raw);
  return base === raw ? base : null;
}

export function extractUploadFilenameFromUrl(url: string | undefined | null): string | null {
  if (!url || !url.startsWith(UPLOAD_URL_PREFIX)) {
    return null;
  }

  const raw = url.slice(UPLOAD_URL_PREFIX.length).split('?')[0];
  return sanitizeUploadFilename(raw);
}

function readDiskMeta(filename: string, mimeType: string) {
  const fullPath = path.join(uploadsDir, filename);

  if (!fs.existsSync(fullPath)) {
    return {
      sizeBytes: 0,
      sha256: null as string | null,
      width: null as number | null,
      height: null as number | null,
      takenAt: null as string | null,
      lat: null as number | null,
      lng: null as number | null,
      altitude: null as number | null,
    };
  }

  try {
    const buffer = fs.readFileSync(fullPath);
    const dims = extractImageDimensions(buffer, mimeType);
    const exif = mimeType === 'image/jpeg' ? extractJpegExif(buffer) : {};

    return {
      sizeBytes: buffer.byteLength,
      sha256: computeSha256(buffer),
      width: dims?.width ?? exif.width ?? null,
      height: dims?.height ?? exif.height ?? null,
      takenAt: exif.takenAt ?? null,
      lat: exif.lat ?? null,
      lng: exif.lng ?? null,
      altitude: exif.altitude ?? null,
    };
  } catch {
    return {
      sizeBytes: 0,
      sha256: null as string | null,
      width: null as number | null,
      height: null as number | null,
      takenAt: null as string | null,
      lat: null as number | null,
      lng: null as number | null,
      altitude: null as number | null,
    };
  }
}

interface DraftLinkRow {
  photo_id: number;
  domain: string;
  entity_id: number;
  diary_is_draft: number | null;
  diary_author_id: number | null;
  diary_deleted_at: string | null;
  note_is_draft: number | null;
  note_author_id: number | null;
  note_deleted_at: string | null;
}

function evaluateDraftHidden(
  photo: { source_type: string; uploaded_by: number | null },
  links: DraftLinkRow[],
  userId: number | null
): boolean {
  if (photo.source_type !== 'diary' && photo.source_type !== 'notes') {
    return false;
  }

  if (userId != null && photo.uploaded_by === userId) {
    return false;
  }

  if (links.length === 0) {
    return false;
  }

  for (const link of links) {
    if (link.domain === 'diary') {
      if (link.diary_is_draft !== 1) {
        return false;
      }

      if (userId != null && link.diary_author_id === userId) {
        return false;
      }

      continue;
    }

    if (link.domain === 'notes') {
      if (link.note_is_draft !== 1) {
        return false;
      }

      if (userId != null && link.note_author_id === userId) {
        return false;
      }

      continue;
    }

    // Link auf eine Nicht-Entwurfs-Domäne (spot, schedule, idea) => sichtbar
    return false;
  }

  return true;
}

export function isPhotoDraftHiddenForUser(photoId: number, userId: number | null): boolean {
  const photo = db
    .prepare('SELECT source_type, uploaded_by FROM trip_photos WHERE id = ?')
    .get(photoId) as { source_type: string; uploaded_by: number | null } | undefined;

  if (!photo) {
    return false;
  }

  const links = stmtLinksForDraftCheck.all(photoId) as DraftLinkRow[];
  return evaluateDraftHidden(photo, links, userId);
}

export function getDraftHiddenPhotoIds(tripId: number, userId: number | null): Set<number> {
  const hidden = new Set<number>();
  const candidatePhotos = db
    .prepare(
      `SELECT id, source_type, uploaded_by
       FROM trip_photos
       WHERE trip_id = ? AND source_type IN ('diary', 'notes')`
    )
    .all(tripId) as { id: number; source_type: string; uploaded_by: number | null }[];

  if (candidatePhotos.length === 0) {
    return hidden;
  }

  const linkRows = db
    .prepare(
      `SELECT l.photo_id, l.domain, l.entity_id,
              d.is_draft AS diary_is_draft, d.author_id AS diary_author_id, d.deleted_at AS diary_deleted_at,
              n.is_draft AS note_is_draft, n.created_by AS note_author_id, n.deleted_at AS note_deleted_at
       FROM trip_photo_links l
       JOIN trip_photos p ON p.id = l.photo_id
       LEFT JOIN diary_entries d ON l.domain = 'diary' AND d.id = l.entity_id
       LEFT JOIN notes n ON l.domain = 'notes' AND n.id = l.entity_id
       WHERE p.trip_id = ? AND p.source_type IN ('diary', 'notes')`
    )
    .all(tripId) as DraftLinkRow[];

  const linksByPhoto = new Map<number, DraftLinkRow[]>();

  for (const row of linkRows) {
    const list = linksByPhoto.get(row.photo_id) ?? [];
    list.push(row);
    linksByPhoto.set(row.photo_id, list);
  }

  for (const photo of candidatePhotos) {
    const links = linksByPhoto.get(photo.id) ?? [];

    if (evaluateDraftHidden(photo, links, userId)) {
      hidden.add(photo.id);
    }
  }

  return hidden;
}

export function isPhotoFilenameDraftHiddenForUser(
  filename: string,
  tripId: number,
  userId: number
): boolean {
  const rows = stmtFindPhotosByFilename.all(tripId, filename, filename) as {
    id: number;
    source_type: string;
    uploaded_by: number | null;
    guest_visible: number;
    deleted_at: string | null;
  }[];

  if (rows.length === 0) {
    return false;
  }

  return rows.every((row) => isPhotoDraftHiddenForUser(row.id, userId));
}

export function getPhotoGuestUploadAccess(
  filename: string,
  tripId: number
): 'allow' | 'deny' | 'untracked' {
  const rows = stmtFindPhotosByFilename.all(tripId, filename, filename) as {
    id: number;
    source_type: string;
    uploaded_by: number | null;
    guest_visible: number;
    deleted_at: string | null;
  }[];

  if (rows.length === 0) {
    return 'untracked';
  }

  if (rows.some((row) => row.deleted_at !== null)) {
    return 'deny';
  }

  const allowed = rows.some(
    (row) => row.guest_visible === 1 && !isPhotoDraftHiddenForUser(row.id, null)
  );
  return allowed ? 'allow' : 'deny';
}

export function isPhotoSoftDeletedForFilename(filename: string, tripId: number): boolean {
  const row = db
    .prepare(
      'SELECT 1 FROM trip_photos WHERE trip_id = ? AND (filename = ? OR thumb_filename = ?) AND deleted_at IS NOT NULL LIMIT 1'
    )
    .get(tripId, filename, filename);
  return Boolean(row);
}

export function getSoftDeletedPhotoFilenames(tripId: number): Set<string> {
  const rows = stmtSoftDeletedFilenames.all(tripId) as { filename: string }[];
  return new Set(rows.map((row) => row.filename));
}

export function hasActiveLinksForDraftEntity(domain: 'diary' | 'notes', entityId: number): boolean {
  return Boolean(stmtHasAnyPhotoLinkForEntity.get(domain, entityId));
}

export interface DiaryImageItem {
  url: string;
  original_name?: string;
  guest_visible?: boolean;
}

function parseDiaryImageItem(item: string | DiaryImageItem): DiaryImageItem | null {
  if (typeof item === 'string') {
    return item ? { url: item } : null;
  }

  if (typeof item === 'object' && item !== null && typeof item.url === 'string' && item.url) {
    return item;
  }

  return null;
}

export interface SyncDiaryEntryPhotosParams {
  entryId: number;
  tripId: number;
  authorId: number | null;
  isDraft: boolean;
  guestVisible: boolean;
  images: (string | DiaryImageItem)[];
}

export function syncDiaryEntryPhotos(params: SyncDiaryEntryPhotosParams): void {
  const { entryId, tripId, authorId, isDraft, guestVisible, images } = params;
  const now = new Date().toISOString();
  const keptPhotoIds = new Set<number>();

  for (const rawImg of images) {
    const item = parseDiaryImageItem(rawImg);

    if (!item) {
      continue;
    }

    const filename = extractUploadFilenameFromUrl(item.url);

    if (!filename) {
      continue;
    }

    const ext = path.extname(filename).toLowerCase();
    const mimeType = MIME_BY_EXT[ext];

    if (!mimeType) {
      continue;
    }

    const photoGuestFlag = !isDraft && guestVisible && item.guest_visible !== false ? 1 : 0;
    let photo = stmtGetPhotoByTripFilename.get(tripId, filename) as
      | { id: number; guest_visible: number; source_type: string; deleted_at: string | null }
      | undefined;

    if (!photo) {
      const meta = readDiskMeta(filename, mimeType);
      const originalName = item.original_name?.trim() || filename;
      const result = stmtInsertPhoto.run(
        tripId,
        filename,
        originalName,
        mimeType,
        meta.sizeBytes,
        meta.sha256,
        meta.width,
        meta.height,
        meta.takenAt,
        meta.lat,
        meta.lng,
        meta.altitude,
        'diary',
        photoGuestFlag,
        authorId,
        now
      );
      const newPhotoId = Number(result.lastInsertRowid);

      if (authorId != null) {
        stmtInsertPhotoDownload.run(newPhotoId, authorId, now);
      }

      registerUpload(filename, tripId, authorId);
      photo = {
        id: newPhotoId,
        guest_visible: photoGuestFlag,
        source_type: 'diary',
        deleted_at: null,
      };

      if (meta.lat !== null && meta.lng !== null) {
        enqueuePhotoGeocode(newPhotoId, meta.lat, meta.lng);
      }
    } else if (photo.source_type === 'diary' && photo.deleted_at === null) {
      if (photoGuestFlag === 1 && photo.guest_visible === 0) {
        stmtUpdatePhotoGuestVisible.run(1, now, photo.id);
      } else if (
        photoGuestFlag === 0 &&
        photo.guest_visible === 1 &&
        !stmtHasOtherPublicDiaryLink.get(photo.id, entryId)
      ) {
        stmtUpdatePhotoGuestVisible.run(0, now, photo.id);
      }
    }

    keptPhotoIds.add(photo.id);
    stmtInsertLink.run(photo.id, 'diary', entryId, now);
  }

  // Entfernte Bilder nur vom Tagebucheintrag lösen – weich gelöschte Fotos behalten ihren Link für Undo/Restore
  const existingLinks = stmtFindDiaryPhotos.all(entryId, tripId) as {
    id: number;
    filename: string;
    guest_visible: number;
    source_type: string;
  }[];

  for (const existing of existingLinks) {
    if (!keptPhotoIds.has(existing.id)) {
      stmtDeleteLink.run(existing.id, 'diary', entryId);
    }
  }
}

function extractHiddenDiaryFilenames(rawImages: string | null): Set<string> {
  const hiddenFilenames = new Set<string>();

  if (!rawImages) {
    return hiddenFilenames;
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(rawImages);
  } catch {
    return hiddenFilenames;
  }

  if (!Array.isArray(parsed)) {
    return hiddenFilenames;
  }

  for (const item of parsed) {
    if (
      typeof item !== 'object' ||
      item === null ||
      (item as { guest_visible?: unknown }).guest_visible !== false
    ) {
      continue;
    }

    const fname = extractUploadFilenameFromUrl((item as { url?: string }).url);

    if (fname) {
      hiddenFilenames.add(fname);
    }
  }

  return hiddenFilenames;
}

function removeUploadUrlFromDiaryJson(rawImages: string | null, uploadUrl: string): string | null {
  if (!rawImages) {
    return null;
  }

  let raw: unknown;

  try {
    raw = JSON.parse(rawImages);
  } catch {
    return null;
  }

  if (!Array.isArray(raw)) {
    return null;
  }

  const next = raw.filter((item) => {
    const url = typeof item === 'string' ? item : item?.url;
    return url !== uploadUrl;
  });

  return next.length !== raw.length ? JSON.stringify(next) : null;
}

export function syncDiaryGuestVisibilityToPhotos(
  entryId: number,
  tripId: number,
  isDraft: boolean,
  guestVisible: boolean
): void {
  const entryRow = db
    .prepare('SELECT images FROM diary_entries WHERE id = ? AND trip_id = ?')
    .get(entryId, tripId) as { images: string | null } | undefined;

  const hiddenFilenames = extractHiddenDiaryFilenames(entryRow?.images ?? null);

  const linkedPhotos = stmtFindDiaryPhotos.all(entryId, tripId) as {
    id: number;
    filename: string;
    guest_visible: number;
    source_type: string;
  }[];
  const now = new Date().toISOString();

  for (const photo of linkedPhotos) {
    if (!isDraft && guestVisible && !hiddenFilenames.has(photo.filename)) {
      if (photo.guest_visible === 0) {
        stmtUpdatePhotoGuestVisible.run(1, now, photo.id);
      }

      continue;
    }

    if (
      photo.source_type === 'diary' &&
      photo.guest_visible === 1 &&
      !stmtHasOtherPublicDiaryLink.get(photo.id, entryId)
    ) {
      stmtUpdatePhotoGuestVisible.run(0, now, photo.id);
    }
  }
}

export interface SyncAttachmentToPhotoParams {
  tripId: number;
  domain: PhotoLinkDomain;
  entityId: number;
  filename: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedBy: number | null;
  buffer?: Buffer;
}

export function syncAttachmentToPhoto(params: SyncAttachmentToPhotoParams): number | null {
  const { tripId, domain, entityId, filename, originalName, mimeType, sizeBytes, uploadedBy } =
    params;

  if (!mimeType.startsWith('image/')) {
    return null;
  }

  const safeFilename = sanitizeUploadFilename(filename);

  if (!safeFilename) {
    return null;
  }

  const now = new Date().toISOString();
  let photo = stmtGetPhotoByTripFilename.get(tripId, safeFilename) as
    | { id: number; guest_visible: number; source_type: string; deleted_at: string | null }
    | undefined;

  if (!photo) {
    let sha256: string | null = null;
    let width: number | null = null;
    let height: number | null = null;
    let takenAt: string | null = null;
    let lat: number | null = null;
    let lng: number | null = null;
    let altitude: number | null = null;

    const buffer = params.buffer;

    if (buffer) {
      sha256 = computeSha256(buffer);
      const dims = extractImageDimensions(buffer, mimeType);
      const exif = mimeType === 'image/jpeg' ? extractJpegExif(buffer) : {};
      width = dims?.width ?? exif.width ?? null;
      height = dims?.height ?? exif.height ?? null;
      takenAt = exif.takenAt ?? null;
      lat = exif.lat ?? null;
      lng = exif.lng ?? null;
      altitude = exif.altitude ?? null;
    } else {
      const meta = readDiskMeta(safeFilename, mimeType);
      sha256 = meta.sha256;
      width = meta.width;
      height = meta.height;
      takenAt = meta.takenAt;
      lat = meta.lat;
      lng = meta.lng;
      altitude = meta.altitude;
    }

    // Privacy-by-Default: Bild-Anhänge starten IMMER mit guest_visible = 0
    const result = stmtInsertPhoto.run(
      tripId,
      safeFilename,
      originalName || safeFilename,
      mimeType,
      sizeBytes,
      sha256,
      width,
      height,
      takenAt,
      lat,
      lng,
      altitude,
      domain,
      0,
      uploadedBy,
      now
    );
    const photoId = Number(result.lastInsertRowid);

    if (uploadedBy != null) {
      stmtInsertPhotoDownload.run(photoId, uploadedBy, now);
    }

    photo = { id: photoId, guest_visible: 0, source_type: domain, deleted_at: null };

    if (lat !== null && lng !== null) {
      enqueuePhotoGeocode(photoId, lat, lng);
    }
  }

  stmtInsertLink.run(photo.id, domain, entityId, now);
  return photo.id;
}

export function unlinkAttachmentFromPhoto(params: {
  tripId: number;
  domain: string;
  entityId: number;
  filename: string;
}): boolean {
  const safeFilename = sanitizeUploadFilename(params.filename);

  if (!safeFilename) {
    return false;
  }

  const photo = stmtGetPhotoByTripFilename.get(params.tripId, safeFilename) as
    { id: number } | undefined;

  if (!photo) {
    return false;
  }

  if (isPhotoLinkDomain(params.domain)) {
    stmtDeleteLink.run(photo.id, params.domain, params.entityId);
  }

  // Foto bleibt im Album als Single Source of Truth erhalten -> Datei nicht löschen!
  return true;
}

export function validateLinkTarget(
  domain: PhotoLinkDomain,
  entityId: number,
  tripId: number,
  userId: number
): { ok: true } | { ok: false; status: number; error: string } {
  const table = DOMAIN_TABLE[domain];
  let row:
    | { trip_id: number; deleted_at: string | null; is_draft?: number; owner_id?: number | null }
    | undefined;

  if (domain === 'diary') {
    row = db
      .prepare(
        'SELECT trip_id, deleted_at, is_draft, author_id AS owner_id FROM diary_entries WHERE id = ?'
      )
      .get(entityId) as typeof row;
  } else if (domain === 'notes') {
    row = db
      .prepare(
        'SELECT trip_id, deleted_at, is_draft, created_by AS owner_id FROM notes WHERE id = ?'
      )
      .get(entityId) as typeof row;
  } else {
    row = db
      .prepare(`SELECT trip_id, deleted_at FROM ${table} WHERE id = ?`)
      .get(entityId) as typeof row;
  }

  if (!row || row.deleted_at !== null) {
    return { ok: false, status: 404, error: 'Zielobjekt nicht gefunden' };
  }

  if (row.trip_id !== tripId) {
    return { ok: false, status: 403, error: 'Zielobjekt gehört zu einem anderen Urlaub' };
  }

  if (row.is_draft === 1 && row.owner_id !== userId) {
    return {
      ok: false,
      status: 403,
      error: 'Nur die Autorin/der Autor kann diesen Entwurf verknüpfen',
    };
  }

  return { ok: true };
}

export function linkPhotoToEntity(params: {
  photoId: number;
  tripId: number;
  domain: PhotoLinkDomain;
  entityId: number;
  actorUserId: number;
}): void {
  const { photoId, tripId, domain, entityId, actorUserId } = params;
  const now = new Date().toISOString();
  stmtInsertLink.run(photoId, domain, entityId, now);

  const photo = db
    .prepare(
      'SELECT filename, original_name, mime_type, size_bytes, uploaded_by FROM trip_photos WHERE id = ?'
    )
    .get(photoId) as
    | {
        filename: string;
        original_name: string;
        mime_type: string;
        size_bytes: number;
        uploaded_by: number | null;
      }
    | undefined;

  if (!photo) {
    return;
  }

  if (domain === 'diary') {
    const entry = db.prepare('SELECT images FROM diary_entries WHERE id = ?').get(entityId) as
      { images: string | null } | undefined;
    const uploadUrl = `${UPLOAD_URL_PREFIX}${photo.filename}`;
    let parsed: (string | DiaryImageItem)[] = [];

    if (entry?.images) {
      try {
        const raw = JSON.parse(entry.images);

        if (Array.isArray(raw)) {
          parsed = raw;
        }
      } catch {
        parsed = [];
      }
    }

    const alreadyLinked = parsed.some((item) => {
      const url = typeof item === 'string' ? item : item?.url;
      return url === uploadUrl;
    });

    if (!alreadyLinked) {
      parsed.push({ url: uploadUrl, original_name: photo.original_name });
      db.prepare('UPDATE diary_entries SET images = ? WHERE id = ?').run(
        JSON.stringify(parsed),
        entityId
      );
    }

    return;
  }

  const existingAtt = db
    .prepare(
      'SELECT 1 FROM attachments WHERE trip_id = ? AND domain = ? AND entity_id = ? AND filename = ? LIMIT 1'
    )
    .get(tripId, domain, entityId, photo.filename);

  if (!existingAtt) {
    db.prepare(
      `INSERT INTO attachments (trip_id, domain, entity_id, filename, original_name, mime_type, size_bytes, uploaded_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      tripId,
      domain,
      entityId,
      photo.filename,
      photo.original_name,
      photo.mime_type,
      photo.size_bytes,
      photo.uploaded_by ?? actorUserId,
      now
    );
  }
}

export function unlinkPhotoFromEntity(params: {
  photoId: number;
  tripId: number;
  domain: PhotoLinkDomain;
  entityId: number;
}): boolean {
  const { photoId, tripId, domain, entityId } = params;
  const result = stmtDeleteLink.run(photoId, domain, entityId);

  const photo = db.prepare('SELECT filename FROM trip_photos WHERE id = ?').get(photoId) as
    { filename: string } | undefined;

  if (!photo) {
    return result.changes > 0;
  }

  if (domain === 'diary') {
    const entry = db
      .prepare('SELECT images FROM diary_entries WHERE id = ? AND trip_id = ?')
      .get(entityId, tripId) as { images: string | null } | undefined;
    const uploadUrl = `${UPLOAD_URL_PREFIX}${photo.filename}`;
    const updatedImages = removeUploadUrlFromDiaryJson(entry?.images ?? null, uploadUrl);

    if (updatedImages !== null) {
      db.prepare('UPDATE diary_entries SET images = ? WHERE id = ? AND trip_id = ?').run(
        updatedImages,
        entityId,
        tripId
      );
    }
  } else {
    db.prepare(
      'DELETE FROM attachments WHERE trip_id = ? AND domain = ? AND entity_id = ? AND filename = ?'
    ).run(tripId, domain, entityId, photo.filename);
  }

  return result.changes > 0;
}

export function isPhotoVisibleInTrash(photoId: number, userId: number | undefined): boolean {
  return !isPhotoDraftHiddenForUser(photoId, userId ?? null);
}
