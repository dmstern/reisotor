import type { FastifyPluginAsync } from 'fastify';
import { ZipArchive } from 'archiver';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { db } from '../db/index.js';
import { uploadsDir } from '../uploads.js';
import {
  isTripAdmin,
  isTripGuest,
  requireTripMember,
  requireTripParticipant,
} from '../tripAccess.js';
import { recordActivity } from '../activity.js';
import { isUserRestricted } from '../registrationConfig.js';
import { registerUpload } from '../uploadRegistry.js';
import {
  computeSha256,
  extractImageDimensions,
  extractJpegExif,
  validateImageMagicBytes,
} from '../utils/exif.js';
import { enqueuePhotoGeocode } from '../services/photoGeocoder.js';
import {
  getDraftHiddenPhotoIds,
  isPhotoDraftHiddenForUser,
  isPhotoLinkDomain,
  linkPhotoToEntity,
  unlinkPhotoFromEntity,
  validateLinkTarget,
  type PhotoLinkDomain,
} from '../services/photoSync.js';

const ALLOWED_IMAGE_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};
const MAX_PHOTO_MB = 12;
const MAX_PHOTO_BYTES = MAX_PHOTO_MB * 1024 * 1024;
const MAX_THUMB_MB = 2;
const MAX_THUMB_BYTES = MAX_THUMB_MB * 1024 * 1024;
const HTTP_PAYLOAD_TOO_LARGE = 413;
const MAX_LAT = 90;
const MAX_LNG = 180;
const SHA256_HEX_REGEX = /^[0-9a-f]{64}$/i;
const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATETIME_REGEX =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})?$/;
const MAX_CAPTION_LENGTH = 1000;
const DEFAULT_ZIP_TIME = '12:00:00';
const DATE_PREFIX_LEN = 10;
const TIME_SLICE_START = 11;
const TIME_SLICE_END = 19;
const MAX_BULK_IDS = 500;
const HEX_RADIX = 16;

interface PhotoRow {
  id: number;
  trip_id: number;
  filename: string;
  thumb_filename: string | null;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  sha256: string | null;
  original_sha256: string | null;
  width: number | null;
  height: number | null;
  caption: string | null;
  taken_at: string | null;
  taken_at_manual: number;
  lat: number | null;
  lng: number | null;
  altitude: number | null;
  location_name: string | null;
  location_resolved_at: string | null;
  source_type: string;
  guest_visible: number;
  uploaded_by: number | null;
  created_at: string;
  updated_at: string | null;
  deleted_at: string | null;
  uploader_username?: string | null;
  uploader_avatar?: string | null;
}

interface ResolvedPhotoLink {
  id: number;
  domain: PhotoLinkDomain;
  entity_id: number;
  title: string | null;
  date: string | null;
  category: string | null;
}

interface EnrichedPhoto extends PhotoRow {
  url: string;
  thumb_url: string;
  has_thumb: boolean;
  downloaded: boolean;
  downloaded_at: string | null;
  like_count: number;
  liked: boolean;
  comment_count: number;
  links: ResolvedPhotoLink[];
  effective_date: string;
  effective_timestamp: string;
  date_source: 'manual' | 'exif' | 'linked' | 'upload';
}

interface PhotoLinkInput {
  domain: string;
  entity_id: number;
}

interface UploadPhotoBody {
  trip_id: number;
  data: string;
  thumbnail_data?: string;
  filename?: string;
  original_sha256?: string;
  taken_at?: string;
  lat?: number;
  lng?: number;
  altitude?: number;
  width?: number;
  height?: number;
  caption?: string;
  links?: PhotoLinkInput[];
}

interface PatchPhotoBody {
  caption?: string | null;
  taken_at?: string | null;
  guest_visible?: boolean | number;
}

interface CommentBody {
  content: string;
}

// Pre-compiled statements
const stmtSelectPhotoById = db.prepare(
  `SELECT p.*, u.username AS uploader_username, u.avatar AS uploader_avatar
   FROM trip_photos p
   LEFT JOIN users u ON u.id = p.uploaded_by
   WHERE p.id = ?`
);
const stmtSelectPhotosByTrip = db.prepare(
  `SELECT p.*, u.username AS uploader_username, u.avatar AS uploader_avatar
   FROM trip_photos p
   LEFT JOIN users u ON u.id = p.uploaded_by
   WHERE p.trip_id = ? AND p.deleted_at IS NULL`
);
const stmtSelectGuestPhotosByTrip = db.prepare(
  `SELECT p.*, u.username AS uploader_username, u.avatar AS uploader_avatar
   FROM trip_photos p
   LEFT JOIN users u ON u.id = p.uploaded_by
   WHERE p.trip_id = ? AND p.deleted_at IS NULL AND p.guest_visible = 1`
);
const stmtUpsertDownload = db.prepare(
  `INSERT INTO trip_photo_downloads (photo_id, user_id, downloaded_at)
   VALUES (?, ?, ?)
   ON CONFLICT(photo_id, user_id) DO UPDATE SET downloaded_at = excluded.downloaded_at`
);
const stmtDeleteDownload = db.prepare(
  'DELETE FROM trip_photo_downloads WHERE photo_id = ? AND user_id = ?'
);
const stmtSoftDeletePhoto = db.prepare(
  'UPDATE trip_photos SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL'
);
const stmtUpdateGuestVisibility = db.prepare(
  'UPDATE trip_photos SET guest_visible = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL'
);
const stmtSelectPhotoLike = db.prepare(
  'SELECT id FROM trip_photo_likes WHERE photo_id = ? AND user_id = ?'
);
const stmtDeletePhotoLike = db.prepare('DELETE FROM trip_photo_likes WHERE id = ?');
const stmtInsertPhotoLike = db.prepare(
  'INSERT INTO trip_photo_likes (photo_id, user_id, created_at) VALUES (?, ?, ?)'
);
const stmtCountPhotoLikes = db.prepare(
  'SELECT COUNT(*) AS count FROM trip_photo_likes WHERE photo_id = ?'
);
const stmtInsertPhotoComment = db.prepare(
  'INSERT INTO trip_photo_comments (photo_id, author_id, content, created_at) VALUES (?, ?, ?, ?)'
);
const stmtSelectPhotoCommentById = db.prepare(
  `SELECT c.*, u.username AS author_username, u.avatar AS author_avatar,
     (SELECT COUNT(*) FROM trip_photo_comment_likes WHERE comment_id = c.id) AS like_count,
     CASE WHEN EXISTS (
       SELECT 1 FROM trip_photo_comment_likes WHERE comment_id = c.id AND user_id = ?
     ) THEN 1 ELSE 0 END AS liked
   FROM trip_photo_comments c
   LEFT JOIN users u ON u.id = c.author_id
   WHERE c.id = ?`
);
const stmtSelectCommentWithPhoto = db.prepare(
  `SELECT c.id, c.author_id, c.photo_id, p.trip_id, p.guest_visible, p.deleted_at
   FROM trip_photo_comments c
   JOIN trip_photos p ON p.id = c.photo_id
   WHERE c.id = ?`
);
const stmtDeletePhotoComment = db.prepare('DELETE FROM trip_photo_comments WHERE id = ?');
const stmtUpdatePhotoComment = db.prepare(
  'UPDATE trip_photo_comments SET content = ?, updated_at = ? WHERE id = ?'
);
const stmtSelectCommentLike = db.prepare(
  'SELECT id FROM trip_photo_comment_likes WHERE comment_id = ? AND user_id = ?'
);
const stmtInsertCommentLike = db.prepare(
  'INSERT INTO trip_photo_comment_likes (comment_id, user_id, created_at) VALUES (?, ?, ?)'
);
const stmtDeleteCommentLike = db.prepare('DELETE FROM trip_photo_comment_likes WHERE id = ?');
const stmtCountCommentLikes = db.prepare(
  'SELECT COUNT(*) AS count FROM trip_photo_comment_likes WHERE comment_id = ?'
);

function sanitizeOriginalFilename(raw: string | undefined, fallback: string): string {
  if (!raw) {
    return fallback;
  }

  const cleaned = raw
    .split(/[\\/]/)
    .pop()
    ?.replace(/[\x00-\x1f\x7f]/g, '')
    .trim();
  return cleaned || fallback;
}

function parseImageDataUrl(
  dataUrl: string | undefined,
  maxBytes: number
):
  | { ok: true; mimeType: string; extension: string; buffer: Buffer }
  | { ok: false; status: number; error: string } {
  const match = /^data:(image\/[a-z]+);base64,(.+)$/i.exec(dataUrl ?? '');

  if (!match) {
    return { ok: false, status: 400, error: 'Ungültiges Bildformat' };
  }

  const mimeType = match[1].toLowerCase();
  const extension = ALLOWED_IMAGE_TYPES[mimeType];

  if (!extension) {
    return { ok: false, status: 400, error: 'Nicht unterstützter Bildtyp' };
  }

  const buffer = Buffer.from(match[2], 'base64');

  if (buffer.byteLength === 0) {
    return { ok: false, status: 400, error: 'Bilddatei ist leer' };
  }

  if (buffer.byteLength > maxBytes) {
    return { ok: false, status: HTTP_PAYLOAD_TOO_LARGE, error: 'Bild ist zu groß' };
  }

  if (!validateImageMagicBytes(buffer, mimeType)) {
    return { ok: false, status: 400, error: 'Bildinhalt stimmt nicht mit Dateityp überein' };
  }

  return { ok: true, mimeType, extension, buffer };
}

function normalizeTakenAt(raw: string | undefined | null): string | null | undefined {
  if (raw === undefined) {
    return undefined;
  }

  if (raw === null || raw.trim() === '') {
    return null;
  }

  const trimmed = raw.trim();

  if (DATE_ONLY_REGEX.test(trimmed)) {
    return `${trimmed}T${DEFAULT_ZIP_TIME}`;
  }

  if (ISO_DATETIME_REGEX.test(trimmed)) {
    return trimmed;
  }

  const parsed = new Date(trimmed);

  if (Number.isNaN(parsed.getTime())) {
    return undefined;
  }

  return parsed.toISOString();
}

function normalizePhotoIds(input: unknown): number[] {
  if (!Array.isArray(input)) {
    return [];
  }

  const unique = new Set<number>();

  for (const raw of input) {
    const num = Number(raw);

    if (Number.isInteger(num) && num > 0) {
      unique.add(num);
    }

    if (unique.size >= MAX_BULK_IDS) {
      break;
    }
  }

  return [...unique];
}

function sanitizeZipFilenamePart(name: string): string {
  const withoutPath = name.split(/[\\/]/).pop() ?? 'foto.jpg';
  const cleaned = withoutPath
    .replace(/[\x00-\x1f\x7f<>:"/\\|?*]/g, '_')
    .replace(/\s+/g, '_')
    .trim();
  return cleaned || 'foto.jpg';
}

function formatZipTimestampPrefix(effectiveTimestamp: string): string {
  const datePart = effectiveTimestamp.slice(0, DATE_PREFIX_LEN);
  const rawTime = effectiveTimestamp.slice(TIME_SLICE_START, TIME_SLICE_END);
  const timePart = /^\d{2}:\d{2}:\d{2}$/.test(rawTime) ? rawTime.replace(/:/g, '-') : '12-00-00';
  return `${datePart}_${timePart}`;
}

function buildUniqueZipEntryName(
  effectiveTimestamp: string,
  originalName: string,
  mimeType: string,
  usedNames: Set<string>
): string {
  const prefix = formatZipTimestampPrefix(effectiveTimestamp);
  let safeName = sanitizeZipFilenamePart(originalName);
  const ext = path.extname(safeName);

  if (!ext) {
    const fallbackExt = ALLOWED_IMAGE_TYPES[mimeType] ?? 'jpg';
    safeName = `${safeName}.${fallbackExt}`;
  }

  const baseName = `${prefix}_${safeName}`;

  if (!usedNames.has(baseName)) {
    usedNames.add(baseName);
    return baseName;
  }

  const extWithDot = path.extname(baseName);
  const stem = extWithDot ? baseName.slice(0, -extWithDot.length) : baseName;
  let counter = 2;

  while (usedNames.has(`${stem}_${counter}${extWithDot}`)) {
    counter += 1;
  }

  const uniqueName = `${stem}_${counter}${extWithDot}`;
  usedNames.add(uniqueName);
  return uniqueName;
}

function computeEffectiveDateInfo(
  row: PhotoRow,
  links: ResolvedPhotoLink[]
): {
  effective_date: string;
  effective_timestamp: string;
  date_source: 'manual' | 'exif' | 'linked' | 'upload';
} {
  if (row.taken_at) {
    const datePart = row.taken_at.slice(0, DATE_PREFIX_LEN);
    const ts = row.taken_at.includes('T') ? row.taken_at : `${datePart}T${DEFAULT_ZIP_TIME}`;
    return {
      effective_date: datePart,
      effective_timestamp: ts,
      date_source: row.taken_at_manual ? 'manual' : 'exif',
    };
  }

  const diaryDates = links
    .filter((link) => link.domain === 'diary' && link.date)
    .map((link) => link.date!.slice(0, DATE_PREFIX_LEN))
    .sort();

  if (diaryDates.length > 0) {
    const linkedDate = diaryDates[0];
    const timePart = row.created_at?.slice(TIME_SLICE_START, TIME_SLICE_END) || DEFAULT_ZIP_TIME;
    return {
      effective_date: linkedDate,
      effective_timestamp: `${linkedDate}T${timePart}`,
      date_source: 'linked',
    };
  }

  const scheduleDates = links
    .filter((link) => link.domain === 'schedule' && link.date)
    .map((link) => link.date!.slice(0, DATE_PREFIX_LEN))
    .sort();

  if (scheduleDates.length > 0) {
    const linkedDate = scheduleDates[0];
    const timePart = row.created_at?.slice(TIME_SLICE_START, TIME_SLICE_END) || DEFAULT_ZIP_TIME;
    return {
      effective_date: linkedDate,
      effective_timestamp: `${linkedDate}T${timePart}`,
      date_source: 'linked',
    };
  }

  const fallbackDate =
    row.created_at?.slice(0, DATE_PREFIX_LEN) || new Date().toISOString().slice(0, DATE_PREFIX_LEN);
  return {
    effective_date: fallbackDate,
    effective_timestamp: row.created_at || `${fallbackDate}T${DEFAULT_ZIP_TIME}`,
    date_source: 'upload',
  };
}

interface RawLinkJoinRow {
  id: number;
  photo_id: number;
  domain: PhotoLinkDomain;
  entity_id: number;
  diary_title: string | null;
  diary_date: string | null;
  diary_is_draft: number | null;
  diary_author_id: number | null;
  diary_guest_visible: number | null;
  diary_deleted_at: string | null;
  spot_title: string | null;
  spot_category: string | null;
  spot_guest_visible: number | null;
  spot_deleted_at: string | null;
  schedule_title: string | null;
  schedule_date: string | null;
  schedule_category: string | null;
  schedule_deleted_at: string | null;
  note_title: string | null;
  note_is_draft: number | null;
  note_author_id: number | null;
  note_deleted_at: string | null;
  idea_title: string | null;
  idea_date: string | null;
  idea_role: string | null;
  idea_guest_visible: number | null;
  idea_deleted_at: string | null;
}

function mapVisibleLinkRow(
  row: RawLinkJoinRow,
  userId: number | null,
  guestOnly: boolean
): ResolvedPhotoLink | null {
  if (row.domain === 'diary') {
    if (row.diary_deleted_at !== null || (row.diary_title === null && row.diary_date === null)) {
      return null;
    }

    if (guestOnly && (row.diary_is_draft === 1 || row.diary_guest_visible !== 1)) {
      return null;
    }

    if (!guestOnly && row.diary_is_draft === 1 && row.diary_author_id !== userId) {
      return null;
    }

    return {
      id: row.id,
      domain: 'diary',
      entity_id: row.entity_id,
      title: row.diary_title,
      date: row.diary_date,
      category: null,
    };
  }

  if (row.domain === 'spots') {
    if (row.spot_deleted_at !== null || row.spot_title === null) {
      return null;
    }

    if (guestOnly && row.spot_guest_visible !== 1) {
      return null;
    }

    return {
      id: row.id,
      domain: 'spots',
      entity_id: row.entity_id,
      title: row.spot_title,
      date: null,
      category: row.spot_category,
    };
  }

  if (row.domain === 'ideas') {
    if (row.idea_deleted_at !== null || row.idea_title === null) {
      return null;
    }

    if (guestOnly && row.idea_guest_visible !== 1) {
      return null;
    }

    return {
      id: row.id,
      domain: 'ideas',
      entity_id: row.entity_id,
      title: row.idea_title,
      date: row.idea_date,
      category: row.idea_role,
    };
  }

  if (guestOnly) {
    return null;
  }

  if (row.domain === 'schedule') {
    if (row.schedule_deleted_at !== null || row.schedule_title === null) {
      return null;
    }

    return {
      id: row.id,
      domain: 'schedule',
      entity_id: row.entity_id,
      title: row.schedule_title,
      date: row.schedule_date,
      category: row.schedule_category,
    };
  }

  if (row.domain === 'notes') {
    if (row.note_deleted_at !== null) {
      return null;
    }

    if (row.note_is_draft === 1 && row.note_author_id !== userId) {
      return null;
    }

    return {
      id: row.id,
      domain: 'notes',
      entity_id: row.entity_id,
      title: row.note_title,
      date: null,
      category: null,
    };
  }

  return null;
}

function enrichPhotos(rows: PhotoRow[], userId: number, guestOnly: boolean): EnrichedPhoto[] {
  if (rows.length === 0) {
    return [];
  }

  const photoIds = rows.map((row) => row.id);
  const placeholders = photoIds.map(() => '?').join(',');

  // Downloads
  const downloadRows = db
    .prepare(
      `SELECT photo_id, downloaded_at FROM trip_photo_downloads WHERE user_id = ? AND photo_id IN (${placeholders})`
    )
    .all(userId, ...photoIds) as { photo_id: number; downloaded_at: string }[];
  const downloadMap = new Map(downloadRows.map((row) => [row.photo_id, row.downloaded_at]));

  // Likes
  const likeCountRows = db
    .prepare(
      `SELECT photo_id, COUNT(*) AS count FROM trip_photo_likes WHERE photo_id IN (${placeholders}) GROUP BY photo_id`
    )
    .all(...photoIds) as { photo_id: number; count: number }[];
  const likeCountMap = new Map(likeCountRows.map((row) => [row.photo_id, row.count]));

  const likedRows = db
    .prepare(
      `SELECT photo_id FROM trip_photo_likes WHERE user_id = ? AND photo_id IN (${placeholders})`
    )
    .all(userId, ...photoIds) as { photo_id: number }[];
  const likedSet = new Set(likedRows.map((row) => row.photo_id));

  // Comments count
  const commentCountRows = db
    .prepare(
      `SELECT photo_id, COUNT(*) AS count FROM trip_photo_comments WHERE photo_id IN (${placeholders}) GROUP BY photo_id`
    )
    .all(...photoIds) as { photo_id: number; count: number }[];
  const commentCountMap = new Map(commentCountRows.map((row) => [row.photo_id, row.count]));

  // Links batch load
  const rawLinks = db
    .prepare(
      `SELECT l.id, l.photo_id, l.domain, l.entity_id,
              d.title AS diary_title, d.date AS diary_date, d.is_draft AS diary_is_draft,
              d.author_id AS diary_author_id, d.guest_visible AS diary_guest_visible,
              d.deleted_at AS diary_deleted_at,
              s.title AS spot_title, s.category AS spot_category,
              s.guest_visible AS spot_guest_visible, s.deleted_at AS spot_deleted_at,
              sc.title AS schedule_title, sc.date AS schedule_date,
              sc.category AS schedule_category, sc.deleted_at AS schedule_deleted_at,
              n.title AS note_title, n.is_draft AS note_is_draft,
              n.created_by AS note_author_id, n.deleted_at AS note_deleted_at,
              i.title AS idea_title, i.date AS idea_date, i.role AS idea_role,
              i.guest_visible AS idea_guest_visible, i.deleted_at AS idea_deleted_at
       FROM trip_photo_links l
       LEFT JOIN diary_entries d ON l.domain = 'diary' AND d.id = l.entity_id
       LEFT JOIN spots s ON l.domain = 'spots' AND s.id = l.entity_id
       LEFT JOIN schedule_items sc ON l.domain = 'schedule' AND sc.id = l.entity_id
       LEFT JOIN notes n ON l.domain = 'notes' AND n.id = l.entity_id
       LEFT JOIN ideas i ON l.domain = 'ideas' AND i.id = l.entity_id
       WHERE l.photo_id IN (${placeholders})
       ORDER BY l.id ASC`
    )
    .all(...photoIds) as RawLinkJoinRow[];

  const linksByPhoto = new Map<number, ResolvedPhotoLink[]>();

  for (const rawLink of rawLinks) {
    const resolved = mapVisibleLinkRow(rawLink, userId, guestOnly);

    if (!resolved) {
      continue;
    }

    const list = linksByPhoto.get(rawLink.photo_id) ?? [];
    list.push(resolved);
    linksByPhoto.set(rawLink.photo_id, list);
  }

  return rows.map((row) => {
    const links = linksByPhoto.get(row.id) ?? [];
    const downloadedAt = downloadMap.get(row.id) ?? null;
    const dateInfo = computeEffectiveDateInfo(row, links);
    const hasThumb = Boolean(row.thumb_filename);

    return {
      ...row,
      url: `/api/uploads/${row.filename}`,
      thumb_url: hasThumb ? `/api/uploads/${row.thumb_filename}` : `/api/uploads/${row.filename}`,
      has_thumb: hasThumb,
      downloaded: downloadedAt !== null,
      downloaded_at: downloadedAt,
      like_count: likeCountMap.get(row.id) ?? 0,
      liked: likedSet.has(row.id),
      comment_count: commentCountMap.get(row.id) ?? 0,
      links,
      ...dateInfo,
    };
  });
}

function getVisiblePhotosForTrip(tripId: number, userId: number): EnrichedPhoto[] {
  const guestOnly = isTripGuest(tripId, userId);
  const rows = guestOnly
    ? (stmtSelectGuestPhotosByTrip.all(tripId) as PhotoRow[])
    : (stmtSelectPhotosByTrip.all(tripId) as PhotoRow[]);
  const draftHiddenIds = getDraftHiddenPhotoIds(tripId, guestOnly ? null : userId);
  const visibleRows =
    draftHiddenIds.size > 0 ? rows.filter((row) => !draftHiddenIds.has(row.id)) : rows;
  const enriched = enrichPhotos(visibleRows, userId, guestOnly);
  enriched.sort((left, right) => {
    const tsCmp = right.effective_timestamp.localeCompare(left.effective_timestamp);
    return tsCmp !== 0 ? tsCmp : right.id - left.id;
  });
  return enriched;
}

function getPhotoAndCheckReadAccess(
  photoId: number,
  userId: number,
  reply: { code: (status: number) => { send: (body: unknown) => unknown } }
): { photo: PhotoRow; guestOnly: boolean } | null {
  const photo = stmtSelectPhotoById.get(photoId) as PhotoRow | undefined;

  if (!photo || photo.deleted_at !== null) {
    reply.code(404).send({ error: 'Nicht gefunden' });
    return null;
  }

  if (!requireTripMember(reply as never, photo.trip_id, userId)) {
    return null;
  }

  const guestOnly = isTripGuest(photo.trip_id, userId);

  if (guestOnly && photo.guest_visible !== 1) {
    reply.code(403).send({ error: 'Kein Zugriff auf dieses Foto' });
    return null;
  }

  if (isPhotoDraftHiddenForUser(photo.id, guestOnly ? null : userId)) {
    reply.code(403).send({ error: 'Kein Zugriff auf dieses Foto' });
    return null;
  }

  return { photo, guestOnly };
}

function canDeletePhoto(photo: PhotoRow, userId: number): boolean {
  return photo.uploaded_by === userId || isTripAdmin(photo.trip_id, userId);
}

function validateUploadLinks(
  rawLinks: PhotoLinkInput[] | undefined,
  tripId: number,
  userId: number
):
  | { ok: true; links: { domain: PhotoLinkDomain; entity_id: number }[] }
  | { ok: false; status: number; error: string } {
  const validatedLinks: { domain: PhotoLinkDomain; entity_id: number }[] = [];

  if (!Array.isArray(rawLinks)) {
    return { ok: true, links: validatedLinks };
  }

  for (const link of rawLinks) {
    if (!link || !isPhotoLinkDomain(link.domain)) {
      return { ok: false, status: 400, error: 'Ungültiger Verknüpfungs-Typ' };
    }

    const entityId = Number(link.entity_id);

    if (!Number.isInteger(entityId) || entityId <= 0) {
      return { ok: false, status: 400, error: 'Ungültige entity_id' };
    }

    const check = validateLinkTarget(link.domain, entityId, tripId, userId);

    if (!check.ok) {
      return check;
    }

    validatedLinks.push({ domain: link.domain, entity_id: entityId });
  }

  return { ok: true, links: validatedLinks };
}

function findVisibleDuplicatePhoto(
  tripId: number,
  sha256: string,
  originalSha256: string | null,
  userId: number
): PhotoRow | undefined {
  const candidates = db
    .prepare(
      `SELECT p.*, u.username AS uploader_username, u.avatar AS uploader_avatar
       FROM trip_photos p
       LEFT JOIN users u ON u.id = p.uploaded_by
       WHERE p.trip_id = ? AND p.deleted_at IS NULL
         AND (p.sha256 = ? OR (? IS NOT NULL AND p.original_sha256 = ?))`
    )
    .all(tripId, sha256, originalSha256, originalSha256) as PhotoRow[];

  return candidates.find((row) => !isPhotoDraftHiddenForUser(row.id, userId));
}

function extractUploadMetadata(
  buffer: Buffer,
  mimeType: string,
  body: UploadPhotoBody
): {
  takenAt: string | null;
  lat: number | null;
  lng: number | null;
  altitude: number | null;
  width: number | null;
  height: number | null;
} {
  const exif = mimeType === 'image/jpeg' ? extractJpegExif(buffer) : {};
  const dims = extractImageDimensions(buffer, mimeType);

  const clientTakenAt = normalizeTakenAt(body.taken_at);
  const takenAt = exif.takenAt ?? clientTakenAt ?? null;
  const validClientLat =
    typeof body.lat === 'number' && Number.isFinite(body.lat) && Math.abs(body.lat) <= MAX_LAT
      ? body.lat
      : null;
  const validClientLng =
    typeof body.lng === 'number' && Number.isFinite(body.lng) && Math.abs(body.lng) <= MAX_LNG
      ? body.lng
      : null;
  const hasClientCoords = validClientLat !== null && validClientLng !== null;
  const lat = exif.lat ?? (hasClientCoords ? validClientLat : null);
  const lng = exif.lng ?? (hasClientCoords ? validClientLng : null);
  const altitude =
    exif.altitude ??
    (typeof body.altitude === 'number' && Number.isFinite(body.altitude) ? body.altitude : null);
  const width =
    dims?.width ??
    exif.width ??
    (typeof body.width === 'number' && body.width > 0 ? Math.round(body.width) : null);
  const height =
    dims?.height ??
    exif.height ??
    (typeof body.height === 'number' && body.height > 0 ? Math.round(body.height) : null);

  return { takenAt, lat, lng, altitude, width, height };
}

export const photosRoutes: FastifyPluginAsync = async (app) => {
  app.get<{ Querystring: { trip_id?: string } }>('/photos', async (req, reply) => {
    if (!req.query.trip_id) {
      return reply.code(400).send({ error: 'trip_id erforderlich' });
    }

    const tripId = Number(req.query.trip_id);

    if (!Number.isInteger(tripId) || tripId <= 0) {
      return reply.code(400).send({ error: 'Ungültige trip_id' });
    }

    if (!requireTripMember(reply, tripId, req.session.userId)) {
      return;
    }

    return getVisiblePhotosForTrip(tripId, req.session.userId!);
  });

  app.get<{ Querystring: { trip_id?: string } }>('/photos/likes', async (req, reply) => {
    if (!req.query.trip_id) {
      return reply.code(400).send({ error: 'trip_id erforderlich' });
    }

    const tripId = Number(req.query.trip_id);

    if (!Number.isInteger(tripId) || tripId <= 0) {
      return reply.code(400).send({ error: 'Ungültige trip_id' });
    }

    if (!requireTripMember(reply, tripId, req.session.userId)) {
      return;
    }

    const guestOnly = isTripGuest(tripId, req.session.userId!);
    const draftHiddenIds = getDraftHiddenPhotoIds(tripId, guestOnly ? null : req.session.userId!);
    const rows = guestOnly
      ? (db
          .prepare(
            `SELECT pl.* FROM trip_photo_likes pl
             JOIN trip_photos p ON p.id = pl.photo_id
             WHERE p.trip_id = ? AND p.deleted_at IS NULL AND p.guest_visible = 1`
          )
          .all(tripId) as { photo_id: number }[])
      : (db
          .prepare(
            `SELECT pl.* FROM trip_photo_likes pl
             JOIN trip_photos p ON p.id = pl.photo_id
             WHERE p.trip_id = ? AND p.deleted_at IS NULL`
          )
          .all(tripId) as { photo_id: number }[]);

    return draftHiddenIds.size > 0 ? rows.filter((row) => !draftHiddenIds.has(row.photo_id)) : rows;
  });

  app.get<{ Querystring: { trip_id?: string } }>('/photos/comments', async (req, reply) => {
    if (!req.query.trip_id) {
      return reply.code(400).send({ error: 'trip_id erforderlich' });
    }

    const tripId = Number(req.query.trip_id);

    if (!Number.isInteger(tripId) || tripId <= 0) {
      return reply.code(400).send({ error: 'Ungültige trip_id' });
    }

    if (!requireTripMember(reply, tripId, req.session.userId)) {
      return;
    }

    const guestOnly = isTripGuest(tripId, req.session.userId!);
    const draftHiddenIds = getDraftHiddenPhotoIds(tripId, guestOnly ? null : req.session.userId!);
    const userId = req.session.userId ?? null;
    const rows = guestOnly
      ? (db
          .prepare(
            `SELECT c.*, u.username AS author_username, u.avatar AS author_avatar,
               (SELECT COUNT(*) FROM trip_photo_comment_likes WHERE comment_id = c.id) AS like_count,
               CASE WHEN EXISTS (
                 SELECT 1 FROM trip_photo_comment_likes WHERE comment_id = c.id AND user_id = ?
               ) THEN 1 ELSE 0 END AS liked
             FROM trip_photo_comments c
             LEFT JOIN users u ON u.id = c.author_id
             JOIN trip_photos p ON p.id = c.photo_id
             WHERE p.trip_id = ? AND p.deleted_at IS NULL AND p.guest_visible = 1
             ORDER BY c.created_at ASC, c.id ASC`
          )
          .all(userId, tripId) as { photo_id: number }[])
      : (db
          .prepare(
            `SELECT c.*, u.username AS author_username, u.avatar AS author_avatar,
               (SELECT COUNT(*) FROM trip_photo_comment_likes WHERE comment_id = c.id) AS like_count,
               CASE WHEN EXISTS (
                 SELECT 1 FROM trip_photo_comment_likes WHERE comment_id = c.id AND user_id = ?
               ) THEN 1 ELSE 0 END AS liked
             FROM trip_photo_comments c
             LEFT JOIN users u ON u.id = c.author_id
             JOIN trip_photos p ON p.id = c.photo_id
             WHERE p.trip_id = ? AND p.deleted_at IS NULL
             ORDER BY c.created_at ASC, c.id ASC`
          )
          .all(userId, tripId) as { photo_id: number }[]);

    return draftHiddenIds.size > 0 ? rows.filter((row) => !draftHiddenIds.has(row.photo_id)) : rows;
  });

  app.get<{ Params: { id: string } }>('/photos/:id', async (req, reply) => {
    const access = getPhotoAndCheckReadAccess(Number(req.params.id), req.session.userId!, reply);

    if (!access) {
      return;
    }

    const [enriched] = enrichPhotos([access.photo], req.session.userId!, access.guestOnly);
    return enriched;
  });

  app.post<{ Body: UploadPhotoBody }>('/photos', async (req, reply) => {
    const body = req.body ?? ({} as UploadPhotoBody);
    const tripId = Number(body.trip_id);

    if (!Number.isInteger(tripId) || tripId <= 0) {
      return reply.code(400).send({ error: 'trip_id erforderlich' });
    }

    if (!requireTripParticipant(reply, tripId, req.session.userId)) {
      return;
    }

    if (isUserRestricted(req.session.userId)) {
      return reply.code(403).send({ error: 'Eingeschränkter Modus - Kein Datei-Upload möglich' });
    }

    const parsedMain = parseImageDataUrl(body.data, MAX_PHOTO_BYTES);

    if (!parsedMain.ok) {
      return reply.code(parsedMain.status).send({ error: parsedMain.error });
    }

    let parsedThumb: { mimeType: string; extension: string; buffer: Buffer } | null = null;

    if (body.thumbnail_data) {
      const thumbResult = parseImageDataUrl(body.thumbnail_data, MAX_THUMB_BYTES);

      if (!thumbResult.ok) {
        return reply.code(thumbResult.status).send({ error: thumbResult.error });
      }

      parsedThumb = thumbResult;
    }

    // Optionale Links vorab validieren
    const linksValidation = validateUploadLinks(body.links, tripId, req.session.userId!);

    if (!linksValidation.ok) {
      return reply.code(linksValidation.status).send({ error: linksValidation.error });
    }

    const validatedLinks = linksValidation.links;
    const sha256 = computeSha256(parsedMain.buffer);
    const originalSha256 =
      typeof body.original_sha256 === 'string' && SHA256_HEX_REGEX.test(body.original_sha256.trim())
        ? body.original_sha256.trim().toLowerCase()
        : null;

    // Duplikat-Schutz pro Urlaub
    const duplicateRow = findVisibleDuplicatePhoto(
      tripId,
      sha256,
      originalSha256,
      req.session.userId!
    );

    if (duplicateRow) {
      for (const link of validatedLinks) {
        linkPhotoToEntity({
          photoId: duplicateRow.id,
          tripId,
          domain: link.domain,
          entityId: link.entity_id,
          actorUserId: req.session.userId!,
        });
      }

      if (validatedLinks.length > 0) {
        recordActivity(tripId, 'photos', duplicateRow.id, 'updated', req.session.userId!);
      }

      const [existingEnriched] = enrichPhotos([duplicateRow], req.session.userId!, false);
      return reply.code(200).send({ ...existingEnriched, duplicate: true });
    }

    const uuid = randomUUID();
    const filename = `${uuid}.${parsedMain.extension}`;
    const thumbFilename = parsedThumb ? `${uuid}-thumb.${parsedThumb.extension}` : null;

    await writeFile(path.join(uploadsDir, filename), parsedMain.buffer);
    registerUpload(filename, tripId, req.session.userId!);

    if (parsedThumb && thumbFilename) {
      await writeFile(path.join(uploadsDir, thumbFilename), parsedThumb.buffer);
      registerUpload(thumbFilename, tripId, req.session.userId!);
    }

    const { takenAt, lat, lng, altitude, width, height } = extractUploadMetadata(
      parsedMain.buffer,
      parsedMain.mimeType,
      body
    );

    const caption =
      typeof body.caption === 'string'
        ? body.caption.trim().slice(0, MAX_CAPTION_LENGTH) || null
        : null;
    const originalName = sanitizeOriginalFilename(body.filename, filename);
    const now = new Date().toISOString();

    // Privacy-by-Default: Direkte Album-Uploads starten IMMER mit guest_visible = 0
    const result = db
      .prepare(
        `INSERT INTO trip_photos (
          trip_id, filename, thumb_filename, original_name, mime_type, size_bytes,
          sha256, original_sha256, width, height, caption, taken_at, taken_at_manual,
          lat, lng, altitude, source_type, guest_visible, uploaded_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 'album', 0, ?, ?)`
      )
      .run(
        tripId,
        filename,
        thumbFilename,
        originalName,
        parsedMain.mimeType,
        parsedMain.buffer.byteLength,
        sha256,
        originalSha256,
        width,
        height,
        caption,
        takenAt,
        lat,
        lng,
        altitude,
        req.session.userId,
        now
      );

    const photoId = Number(result.lastInsertRowid);
    // Eigene Fotos automatisch als heruntergeladen markieren (kann manuell wieder abgewählt werden)
    stmtUpsertDownload.run(photoId, req.session.userId!, now);

    for (const link of validatedLinks) {
      linkPhotoToEntity({
        photoId,
        tripId,
        domain: link.domain,
        entityId: link.entity_id,
        actorUserId: req.session.userId!,
      });
    }

    if (lat !== null && lng !== null) {
      enqueuePhotoGeocode(photoId, lat, lng);
    }

    recordActivity(tripId, 'photos', photoId, 'created', req.session.userId!);
    const createdRow = stmtSelectPhotoById.get(photoId) as PhotoRow;
    const [enriched] = enrichPhotos([createdRow], req.session.userId!, false);
    return reply.code(201).send({ ...enriched, duplicate: false });
  });

  app.patch<{ Params: { id: string }; Body: PatchPhotoBody }>('/photos/:id', async (req, reply) => {
    const photo = stmtSelectPhotoById.get(Number(req.params.id)) as PhotoRow | undefined;

    if (!photo || photo.deleted_at !== null) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripParticipant(reply, photo.trip_id, req.session.userId)) {
      return;
    }

    if (isPhotoDraftHiddenForUser(photo.id, req.session.userId!)) {
      return reply.code(403).send({ error: 'Kein Zugriff auf dieses Foto' });
    }

    const body = req.body ?? {};
    const changedFields: string[] = [];
    let nextCaption = photo.caption;
    let nextTakenAt = photo.taken_at;
    let nextTakenAtManual = photo.taken_at_manual;
    let nextGuestVisible = photo.guest_visible;

    if (body.caption !== undefined) {
      nextCaption =
        body.caption === null
          ? null
          : String(body.caption).trim().slice(0, MAX_CAPTION_LENGTH) || null;

      if (nextCaption !== photo.caption) {
        changedFields.push('caption');
      }
    }

    if (body.taken_at !== undefined) {
      const normalized = normalizeTakenAt(body.taken_at);

      if (normalized === undefined) {
        return reply.code(400).send({ error: 'Ungültiges Datum' });
      }

      nextTakenAt = normalized;
      nextTakenAtManual = normalized === null ? 0 : 1;

      if (nextTakenAt !== photo.taken_at || nextTakenAtManual !== photo.taken_at_manual) {
        changedFields.push('date');
      }
    }

    if (body.guest_visible !== undefined) {
      nextGuestVisible = body.guest_visible ? 1 : 0;

      if (nextGuestVisible !== photo.guest_visible) {
        changedFields.push('guest_visible');
      }
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE trip_photos
         SET caption = ?, taken_at = ?, taken_at_manual = ?, guest_visible = ?, updated_at = ?
         WHERE id = ?`
    ).run(nextCaption, nextTakenAt, nextTakenAtManual, nextGuestVisible, now, photo.id);

    recordActivity({
      tripId: photo.trip_id,
      domain: 'photos',
      entityId: photo.id,
      action: 'updated',
      actorUserId: req.session.userId!,
      changedFields,
    });

    const updatedRow = stmtSelectPhotoById.get(photo.id) as PhotoRow;
    const [enriched] = enrichPhotos([updatedRow], req.session.userId!, false);
    return enriched;
  });

  app.patch<{ Params: { id: string }; Body: { guest_visible: boolean | number } }>(
    '/photos/:id/guest-visibility',
    async (req, reply) => {
      const photo = stmtSelectPhotoById.get(Number(req.params.id)) as PhotoRow | undefined;

      if (!photo || photo.deleted_at !== null) {
        return reply.code(404).send({ error: 'Nicht gefunden' });
      }

      if (!requireTripParticipant(reply, photo.trip_id, req.session.userId)) {
        return;
      }

      if (isPhotoDraftHiddenForUser(photo.id, req.session.userId!)) {
        return reply.code(403).send({ error: 'Kein Zugriff auf dieses Foto' });
      }

      const nextGuestVisible = req.body?.guest_visible ? 1 : 0;
      stmtUpdateGuestVisibility.run(nextGuestVisible, new Date().toISOString(), photo.id);
      recordActivity({
        tripId: photo.trip_id,
        domain: 'photos',
        entityId: photo.id,
        action: 'updated',
        actorUserId: req.session.userId!,
        changedFields: ['guest_visible'],
      });
      return { id: photo.id, guest_visible: nextGuestVisible === 1 };
    }
  );

  app.post<{ Body: { trip_id?: number; photo_ids?: number[]; guest_visible?: boolean | number } }>(
    '/photos/bulk/guest-visibility',
    async (req, reply) => {
      const tripId = Number(req.body?.trip_id);

      if (!Number.isInteger(tripId) || tripId <= 0) {
        return reply.code(400).send({ error: 'trip_id erforderlich' });
      }

      if (!requireTripParticipant(reply, tripId, req.session.userId)) {
        return;
      }

      const photoIds = normalizePhotoIds(req.body?.photo_ids);

      if (photoIds.length === 0) {
        return reply.code(400).send({ error: 'photo_ids erforderlich' });
      }

      const nextGuestVisible = req.body?.guest_visible ? 1 : 0;
      const now = new Date().toISOString();
      const draftHiddenIds = getDraftHiddenPhotoIds(tripId, req.session.userId!);
      const allowedIds = photoIds.filter((id) => !draftHiddenIds.has(id));

      let updated = 0;

      const tx = db.transaction(() => {
        const stmt = db.prepare(
          'UPDATE trip_photos SET guest_visible = ?, updated_at = ? WHERE id = ? AND trip_id = ? AND deleted_at IS NULL'
        );

        for (const id of allowedIds) {
          updated += stmt.run(nextGuestVisible, now, id, tripId).changes;
        }
      });
      tx();

      if (updated > 0) {
        recordActivity({
          tripId,
          domain: 'photos',
          entityId: null,
          action: 'updated',
          actorUserId: req.session.userId!,
          changedFields: ['guest_visible'],
        });
      }

      return { updated, guest_visible: nextGuestVisible === 1 };
    }
  );

  app.delete<{ Params: { id: string } }>('/photos/:id', async (req, reply) => {
    const photo = stmtSelectPhotoById.get(Number(req.params.id)) as PhotoRow | undefined;

    if (!photo || photo.deleted_at !== null) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripParticipant(reply, photo.trip_id, req.session.userId)) {
      return;
    }

    if (isPhotoDraftHiddenForUser(photo.id, req.session.userId!)) {
      return reply.code(403).send({ error: 'Kein Zugriff auf dieses Foto' });
    }

    if (!canDeletePhoto(photo, req.session.userId!)) {
      return reply.code(403).send({
        error: 'Nur die Uploaderin/der Uploader oder Trip-Admins dürfen dieses Foto löschen',
      });
    }

    const now = new Date().toISOString();
    stmtSoftDeletePhoto.run(now, now, photo.id);
    recordActivity(photo.trip_id, 'photos', photo.id, 'deleted', req.session.userId!);
    return reply.code(204).send();
  });

  app.post<{ Body: { trip_id?: number; photo_ids?: number[] } }>(
    '/photos/bulk/delete',
    async (req, reply) => {
      const tripId = Number(req.body?.trip_id);

      if (!Number.isInteger(tripId) || tripId <= 0) {
        return reply.code(400).send({ error: 'trip_id erforderlich' });
      }

      if (!requireTripParticipant(reply, tripId, req.session.userId)) {
        return;
      }

      const photoIds = normalizePhotoIds(req.body?.photo_ids);

      if (photoIds.length === 0) {
        return reply.code(400).send({ error: 'photo_ids erforderlich' });
      }

      const placeholders = photoIds.map(() => '?').join(',');
      const targetRows = db
        .prepare(
          `SELECT * FROM trip_photos WHERE trip_id = ? AND deleted_at IS NULL AND id IN (${placeholders})`
        )
        .all(tripId, ...photoIds) as PhotoRow[];

      const userId = req.session.userId!;
      const draftHiddenIds = getDraftHiddenPhotoIds(tripId, userId);
      const visibleTargets = targetRows.filter((row) => !draftHiddenIds.has(row.id));
      const hasForbidden = visibleTargets.some((row) => !canDeletePhoto(row, userId));

      if (hasForbidden) {
        return reply
          .code(403)
          .send({ error: 'Nur eigene Fotos oder Fotos als Trip-Admin dürfen gelöscht werden' });
      }

      const now = new Date().toISOString();
      const deletedIds: number[] = [];

      const tx = db.transaction(() => {
        for (const row of visibleTargets) {
          const result = stmtSoftDeletePhoto.run(now, now, row.id);

          if (result.changes > 0) {
            deletedIds.push(row.id);
          }
        }
      });
      tx();

      if (deletedIds.length > 0) {
        recordActivity(tripId, 'photos', null, 'deleted', userId);
      }

      return { deleted: deletedIds.length, deleted_ids: deletedIds };
    }
  );

  app.get<{ Params: { id: string } }>('/photos/:id/download', async (req, reply) => {
    const access = getPhotoAndCheckReadAccess(Number(req.params.id), req.session.userId!, reply);

    if (!access) {
      return;
    }

    const filePath = path.join(uploadsDir, access.photo.filename);

    if (!fs.existsSync(filePath)) {
      return reply.code(404).send({ error: 'Datei nicht gefunden' });
    }

    stmtUpsertDownload.run(access.photo.id, req.session.userId!, new Date().toISOString());

    const safeAsciiName =
      access.photo.original_name
        .replace(/[^\x20-\x7e]/g, '_')
        .replace(/["\\;]/g, '_')
        .trim() || 'foto';
    const encodedName = encodeURIComponent(access.photo.original_name).replace(
      /['()*]/g,
      (char) => `%${char.charCodeAt(0).toString(HEX_RADIX).toUpperCase()}`
    );
    reply.header(
      'Content-Disposition',
      `attachment; filename="${safeAsciiName}"; filename*=UTF-8''${encodedName}`
    );
    reply.header('Cache-Control', 'private, max-age=3600');
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.type(access.photo.mime_type);
    return reply.sendFile(access.photo.filename, uploadsDir, { cacheControl: false });
  });

  app.post<{
    Body: { trip_id?: number; photo_ids?: number[]; mode?: 'selected' | 'new_from_others' };
  }>('/photos/download-zip', async (req, reply) => {
    const tripId = Number(req.body?.trip_id);

    if (!Number.isInteger(tripId) || tripId <= 0) {
      return reply.code(400).send({ error: 'trip_id erforderlich' });
    }

    if (!requireTripParticipant(reply, tripId, req.session.userId)) {
      return;
    }

    const userId = req.session.userId!;
    const mode = req.body?.mode ?? 'selected';
    const visiblePhotos = getVisiblePhotosForTrip(tripId, userId);

    let selectedPhotos: EnrichedPhoto[];

    if (mode === 'new_from_others') {
      selectedPhotos = visiblePhotos.filter(
        (photo) => photo.uploaded_by !== userId && !photo.downloaded
      );
    } else {
      const requestedIds = new Set(normalizePhotoIds(req.body?.photo_ids));

      if (requestedIds.size === 0) {
        return reply.code(400).send({ error: 'photo_ids erforderlich' });
      }

      selectedPhotos = visiblePhotos.filter((photo) => requestedIds.has(photo.id));
    }

    const availablePhotos = selectedPhotos.filter((photo) =>
      fs.existsSync(path.join(uploadsDir, photo.filename))
    );

    if (availablePhotos.length === 0) {
      return reply.code(400).send({ error: 'Keine herunterladbaren Fotos gefunden' });
    }

    // Chronologische Sortierung im ZIP-Archiv
    availablePhotos.sort((left, right) => {
      const tsCmp = left.effective_timestamp.localeCompare(right.effective_timestamp);
      return tsCmp !== 0 ? tsCmp : left.id - right.id;
    });

    const now = new Date().toISOString();
    const markDownloadedTx = db.transaction(() => {
      for (const photo of availablePhotos) {
        stmtUpsertDownload.run(photo.id, userId, now);
      }
    });
    markDownloadedTx();

    // statConcurrency: 1 garantiert deterministische Reihenfolge der ZIP-Einträge entsprechend der
    // vorherigen chronologischen Sortierung (Default 4 lässt parallele fs.stat-Callbacks überholen).
    const archive = new ZipArchive({ store: true, statConcurrency: 1 });
    const usedNames = new Set<string>();

    archive.on('error', (err) => {
      req.log.error(err, 'ZIP archive stream error');
    });

    for (const photo of availablePhotos) {
      const entryName = buildUniqueZipEntryName(
        photo.effective_timestamp,
        photo.original_name,
        photo.mime_type,
        usedNames
      );
      archive.file(path.join(uploadsDir, photo.filename), { name: entryName });
    }

    const zipFilename = `reisotor-fotos-${tripId}-${now.slice(0, DATE_PREFIX_LEN)}.zip`;
    reply.header('Content-Type', 'application/zip');
    reply.header('Content-Disposition', `attachment; filename="${zipFilename}"`);
    reply.header('Cache-Control', 'private, no-store');
    reply.header('X-Content-Type-Options', 'nosniff');

    archive.finalize().catch((err) => {
      req.log.error(err, 'ZIP archive finalize error');
    });
    return reply.send(archive);
  });

  app.put<{ Params: { id: string }; Body: { downloaded?: boolean } }>(
    '/photos/:id/downloaded',
    async (req, reply) => {
      const photo = stmtSelectPhotoById.get(Number(req.params.id)) as PhotoRow | undefined;

      if (!photo || photo.deleted_at !== null) {
        return reply.code(404).send({ error: 'Nicht gefunden' });
      }

      if (!requireTripParticipant(reply, photo.trip_id, req.session.userId)) {
        return;
      }

      if (isPhotoDraftHiddenForUser(photo.id, req.session.userId!)) {
        return reply.code(403).send({ error: 'Kein Zugriff auf dieses Foto' });
      }

      const downloaded = Boolean(req.body?.downloaded);

      if (downloaded) {
        const now = new Date().toISOString();
        stmtUpsertDownload.run(photo.id, req.session.userId!, now);
        return { id: photo.id, downloaded: true, downloaded_at: now };
      }

      stmtDeleteDownload.run(photo.id, req.session.userId!);
      return { id: photo.id, downloaded: false, downloaded_at: null };
    }
  );

  app.post<{ Body: { trip_id?: number; photo_ids?: number[]; downloaded?: boolean } }>(
    '/photos/bulk/downloaded',
    async (req, reply) => {
      const tripId = Number(req.body?.trip_id);

      if (!Number.isInteger(tripId) || tripId <= 0) {
        return reply.code(400).send({ error: 'trip_id erforderlich' });
      }

      if (!requireTripParticipant(reply, tripId, req.session.userId)) {
        return;
      }

      const photoIds = normalizePhotoIds(req.body?.photo_ids);

      if (photoIds.length === 0) {
        return reply.code(400).send({ error: 'photo_ids erforderlich' });
      }

      const downloaded = Boolean(req.body?.downloaded);
      const userId = req.session.userId!;
      const draftHiddenIds = getDraftHiddenPhotoIds(tripId, userId);
      const validIds = photoIds.filter((id) => !draftHiddenIds.has(id));
      const now = new Date().toISOString();

      let updated = 0;

      const tx = db.transaction(() => {
        const existsStmt = db.prepare(
          'SELECT 1 FROM trip_photos WHERE id = ? AND trip_id = ? AND deleted_at IS NULL'
        );

        for (const id of validIds) {
          if (!existsStmt.get(id, tripId)) {
            continue;
          }

          if (downloaded) {
            stmtUpsertDownload.run(id, userId, now);
          } else {
            stmtDeleteDownload.run(id, userId);
          }

          updated += 1;
        }
      });
      tx();

      return { updated, downloaded };
    }
  );

  app.post<{ Params: { id: string }; Body: { domain?: string; entity_id?: number } }>(
    '/photos/:id/links',
    async (req, reply) => {
      const photo = stmtSelectPhotoById.get(Number(req.params.id)) as PhotoRow | undefined;

      if (!photo || photo.deleted_at !== null) {
        return reply.code(404).send({ error: 'Nicht gefunden' });
      }

      if (!requireTripParticipant(reply, photo.trip_id, req.session.userId)) {
        return;
      }

      if (isPhotoDraftHiddenForUser(photo.id, req.session.userId!)) {
        return reply.code(403).send({ error: 'Kein Zugriff auf dieses Foto' });
      }

      const domain = req.body?.domain ?? '';
      const entityId = Number(req.body?.entity_id);

      if (!isPhotoLinkDomain(domain) || !Number.isInteger(entityId) || entityId <= 0) {
        return reply.code(400).send({ error: 'domain und entity_id erforderlich' });
      }

      const check = validateLinkTarget(domain, entityId, photo.trip_id, req.session.userId!);

      if (!check.ok) {
        return reply.code(check.status).send({ error: check.error });
      }

      linkPhotoToEntity({
        photoId: photo.id,
        tripId: photo.trip_id,
        domain,
        entityId,
        actorUserId: req.session.userId!,
      });
      recordActivity(photo.trip_id, 'photos', photo.id, 'updated', req.session.userId!);
      const [enriched] = enrichPhotos([photo], req.session.userId!, false);
      return enriched;
    }
  );

  app.delete<{ Params: { id: string }; Querystring: { domain?: string; entity_id?: string } }>(
    '/photos/:id/links',
    async (req, reply) => {
      const photo = stmtSelectPhotoById.get(Number(req.params.id)) as PhotoRow | undefined;

      if (!photo || photo.deleted_at !== null) {
        return reply.code(404).send({ error: 'Nicht gefunden' });
      }

      if (!requireTripParticipant(reply, photo.trip_id, req.session.userId)) {
        return;
      }

      if (isPhotoDraftHiddenForUser(photo.id, req.session.userId!)) {
        return reply.code(403).send({ error: 'Kein Zugriff auf dieses Foto' });
      }

      const domain = req.query.domain ?? '';
      const entityId = Number(req.query.entity_id);

      if (!isPhotoLinkDomain(domain) || !Number.isInteger(entityId) || entityId <= 0) {
        return reply.code(400).send({ error: 'domain und entity_id erforderlich' });
      }

      const check = validateLinkTarget(domain, entityId, photo.trip_id, req.session.userId!);

      if (!check.ok) {
        return reply.code(check.status).send({ error: check.error });
      }

      unlinkPhotoFromEntity({
        photoId: photo.id,
        tripId: photo.trip_id,
        domain,
        entityId,
      });
      recordActivity(photo.trip_id, 'photos', photo.id, 'updated', req.session.userId!);
      return reply.code(204).send();
    }
  );

  app.post<{
    Body: { trip_id?: number; photo_ids?: number[]; domain?: string; entity_id?: number };
  }>('/photos/bulk/links', async (req, reply) => {
    const tripId = Number(req.body?.trip_id);

    if (!Number.isInteger(tripId) || tripId <= 0) {
      return reply.code(400).send({ error: 'trip_id erforderlich' });
    }

    if (!requireTripParticipant(reply, tripId, req.session.userId)) {
      return;
    }

    const domain = req.body?.domain ?? '';
    const entityId = Number(req.body?.entity_id);

    if (!isPhotoLinkDomain(domain) || !Number.isInteger(entityId) || entityId <= 0) {
      return reply.code(400).send({ error: 'domain und entity_id erforderlich' });
    }

    const photoIds = normalizePhotoIds(req.body?.photo_ids);

    if (photoIds.length === 0) {
      return reply.code(400).send({ error: 'photo_ids erforderlich' });
    }

    const check = validateLinkTarget(domain, entityId, tripId, req.session.userId!);

    if (!check.ok) {
      return reply.code(check.status).send({ error: check.error });
    }

    const userId = req.session.userId!;
    const draftHiddenIds = getDraftHiddenPhotoIds(tripId, userId);
    const validIds = photoIds.filter((id) => !draftHiddenIds.has(id));
    let linked = 0;

    const tx = db.transaction(() => {
      const existsStmt = db.prepare(
        'SELECT 1 FROM trip_photos WHERE id = ? AND trip_id = ? AND deleted_at IS NULL'
      );

      for (const id of validIds) {
        if (!existsStmt.get(id, tripId)) {
          continue;
        }

        linkPhotoToEntity({ photoId: id, tripId, domain, entityId, actorUserId: userId });
        linked += 1;
      }
    });
    tx();

    if (linked > 0) {
      recordActivity(tripId, 'photos', null, 'updated', userId);
    }

    return { linked };
  });

  // --- Social: Likes & Kommentare ---

  app.post<{ Params: { id: string } }>('/photos/:id/like', async (req, reply) => {
    const access = getPhotoAndCheckReadAccess(Number(req.params.id), req.session.userId!, reply);

    if (!access) {
      return;
    }

    const existing = stmtSelectPhotoLike.get(access.photo.id, req.session.userId!) as
      { id: number } | undefined;
    let liked: boolean;

    if (existing) {
      stmtDeletePhotoLike.run(existing.id);
      liked = false;
    } else {
      stmtInsertPhotoLike.run(access.photo.id, req.session.userId!, new Date().toISOString());
      recordActivity(access.photo.trip_id, 'photos', access.photo.id, 'liked', req.session.userId!);
      liked = true;
    }

    const countRow = stmtCountPhotoLikes.get(access.photo.id) as { count: number };
    return { liked, like_count: countRow.count };
  });

  app.post<{ Params: { id: string }; Body: CommentBody }>(
    '/photos/:id/comments',
    async (req, reply) => {
      const content = req.body?.content?.trim();

      if (!content) {
        return reply.code(400).send({ error: 'Inhalt darf nicht leer sein' });
      }

      const access = getPhotoAndCheckReadAccess(Number(req.params.id), req.session.userId!, reply);

      if (!access) {
        return;
      }

      const result = stmtInsertPhotoComment.run(
        access.photo.id,
        req.session.userId!,
        content,
        new Date().toISOString()
      );
      recordActivity(
        access.photo.trip_id,
        'photos',
        access.photo.id,
        'commented',
        req.session.userId!
      );
      reply.code(201);
      return stmtSelectPhotoCommentById.get(req.session.userId ?? null, result.lastInsertRowid);
    }
  );

  app.put<{ Params: { id: string }; Body: CommentBody }>(
    '/photos/comments/:id',
    async (req, reply) => {
      const content = req.body?.content?.trim();

      if (!content) {
        return reply.code(400).send({ error: 'Inhalt darf nicht leer sein' });
      }

      const comment = stmtSelectCommentWithPhoto.get(Number(req.params.id)) as
        | {
            id: number;
            author_id: number;
            photo_id: number;
            trip_id: number;
            guest_visible: number;
            deleted_at: string | null;
          }
        | undefined;

      if (!comment || comment.deleted_at !== null) {
        return reply.code(404).send({ error: 'Nicht gefunden' });
      }

      if (!requireTripMember(reply, comment.trip_id, req.session.userId)) {
        return;
      }

      const guestOnly = isTripGuest(comment.trip_id, req.session.userId!);

      if (
        (guestOnly && comment.guest_visible !== 1) ||
        isPhotoDraftHiddenForUser(comment.photo_id, guestOnly ? null : req.session.userId!)
      ) {
        return reply.code(403).send({ error: 'Kein Zugriff auf diesen Inhalt' });
      }

      if (comment.author_id !== req.session.userId) {
        return reply
          .code(403)
          .send({ error: 'Nur die Autorin/der Autor kann diesen Kommentar bearbeiten' });
      }

      stmtUpdatePhotoComment.run(content, new Date().toISOString(), comment.id);
      return stmtSelectPhotoCommentById.get(req.session.userId ?? null, comment.id);
    }
  );

  app.delete<{ Params: { id: string } }>('/photos/comments/:id', async (req, reply) => {
    const comment = stmtSelectCommentWithPhoto.get(Number(req.params.id)) as
      | {
          id: number;
          author_id: number;
          photo_id: number;
          trip_id: number;
          guest_visible: number;
          deleted_at: string | null;
        }
      | undefined;

    if (!comment || comment.deleted_at !== null) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripMember(reply, comment.trip_id, req.session.userId)) {
      return;
    }

    const guestOnly = isTripGuest(comment.trip_id, req.session.userId!);

    if (
      (guestOnly && comment.guest_visible !== 1) ||
      isPhotoDraftHiddenForUser(comment.photo_id, guestOnly ? null : req.session.userId!)
    ) {
      return reply.code(403).send({ error: 'Kein Zugriff auf diesen Inhalt' });
    }

    if (comment.author_id !== req.session.userId) {
      return reply
        .code(403)
        .send({ error: 'Nur die Autorin/der Autor kann diesen Kommentar löschen' });
    }

    stmtDeletePhotoComment.run(comment.id);
    return reply.code(204).send();
  });

  app.post<{ Params: { id: string } }>('/photos/comments/:id/like', async (req, reply) => {
    const comment = stmtSelectCommentWithPhoto.get(Number(req.params.id)) as
      | {
          id: number;
          author_id: number;
          photo_id: number;
          trip_id: number;
          guest_visible: number;
          deleted_at: string | null;
        }
      | undefined;

    if (!comment || comment.deleted_at !== null) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripMember(reply, comment.trip_id, req.session.userId)) {
      return;
    }

    const guestOnly = isTripGuest(comment.trip_id, req.session.userId!);

    if (
      (guestOnly && comment.guest_visible !== 1) ||
      isPhotoDraftHiddenForUser(comment.photo_id, guestOnly ? null : req.session.userId!)
    ) {
      return reply.code(403).send({ error: 'Kein Zugriff auf diesen Inhalt' });
    }

    const existing = stmtSelectCommentLike.get(comment.id, req.session.userId!) as
      { id: number } | undefined;
    let liked: boolean;

    if (existing) {
      stmtDeleteCommentLike.run(existing.id);
      liked = false;
    } else {
      stmtInsertCommentLike.run(comment.id, req.session.userId!, new Date().toISOString());
      recordActivity(comment.trip_id, 'photos', comment.photo_id, 'liked', req.session.userId!);
      liked = true;
    }

    const countRow = stmtCountCommentLikes.get(comment.id) as { count: number };
    return { liked, like_count: countRow.count };
  });
};
