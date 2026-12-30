import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const TINY_PNG_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
);

function buildExifJpeg(opts: { date: string; lat?: number; lng?: number }): Buffer {
  // Minimaler gültiger Little-Endian TIFF-Block mit DateTimeOriginal und optional GPS
  const dateBuf = Buffer.from(`${opts.date}\0`, 'ascii');
  const hasGps = opts.lat !== undefined && opts.lng !== undefined;

  const ifd0Count = hasGps ? 1 : 1; // ExifIFD (+ GPSIFD)
  const actualIfd0Count = hasGps ? 2 : 1;
  const ifd0Offset = 8;
  const ifd0Size = 2 + actualIfd0Count * 12 + 4;
  const exifIfdOffset = ifd0Offset + ifd0Size;
  const exifIfdCount = 1;
  const exifIfdSize = 2 + exifIfdCount * 12 + 4;
  const dateValueOffset = exifIfdOffset + exifIfdSize;
  const gpsIfdOffset = dateValueOffset + dateBuf.length;
  const gpsIfdCount = hasGps ? 4 : 0;
  const gpsIfdSize = hasGps ? 2 + gpsIfdCount * 12 + 4 : 0;
  const gpsDataOffset = gpsIfdOffset + gpsIfdSize;
  const gpsDataSize = hasGps ? 24 + 24 : 0;
  const totalTiffSize = gpsDataOffset + gpsDataSize + ifd0Count * 0;

  const tiff = Buffer.alloc(totalTiffSize);
  tiff.write('II', 0, 'ascii');
  tiff.writeUInt16LE(0x002a, 2);
  tiff.writeUInt32LE(ifd0Offset, 4);

  let pos = ifd0Offset;
  tiff.writeUInt16LE(actualIfd0Count, pos);
  pos += 2;
  // ExifIFDPointer (0x8769)
  tiff.writeUInt16LE(0x8769, pos);
  tiff.writeUInt16LE(4, pos + 2);
  tiff.writeUInt32LE(1, pos + 4);
  tiff.writeUInt32LE(exifIfdOffset, pos + 8);
  pos += 12;

  if (hasGps) {
    // GPSInfoIFDPointer (0x8825)
    tiff.writeUInt16LE(0x8825, pos);
    tiff.writeUInt16LE(4, pos + 2);
    tiff.writeUInt32LE(1, pos + 4);
    tiff.writeUInt32LE(gpsIfdOffset, pos + 8);
    pos += 12;
  }

  tiff.writeUInt32LE(0, pos);

  // Exif SubIFD
  pos = exifIfdOffset;
  tiff.writeUInt16LE(exifIfdCount, pos);
  pos += 2;
  tiff.writeUInt16LE(0x9003, pos);
  tiff.writeUInt16LE(2, pos + 2);
  tiff.writeUInt32LE(dateBuf.length, pos + 4);
  tiff.writeUInt32LE(dateValueOffset, pos + 8);
  pos += 12;
  tiff.writeUInt32LE(0, pos);
  dateBuf.copy(tiff, dateValueOffset);

  if (hasGps) {
    const absLat = Math.abs(opts.lat!);
    const absLng = Math.abs(opts.lng!);
    const latDeg = Math.floor(absLat);
    const latMin = Math.floor((absLat - latDeg) * 60);
    const latSec = Math.round(((absLat - latDeg) * 60 - latMin) * 60 * 1000);
    const lngDeg = Math.floor(absLng);
    const lngMin = Math.floor((absLng - lngDeg) * 60);
    const lngSec = Math.round(((absLng - lngDeg) * 60 - lngMin) * 60 * 1000);

    const latArrOffset = gpsDataOffset;
    const lngArrOffset = gpsDataOffset + 24;

    pos = gpsIfdOffset;
    tiff.writeUInt16LE(gpsIfdCount, pos);
    pos += 2;
    // LatRef
    tiff.writeUInt16LE(0x0001, pos);
    tiff.writeUInt16LE(2, pos + 2);
    tiff.writeUInt32LE(2, pos + 4);
    tiff.write(opts.lat! >= 0 ? 'N\0' : 'S\0', pos + 8, 'ascii');
    pos += 12;
    // Lat
    tiff.writeUInt16LE(0x0002, pos);
    tiff.writeUInt16LE(5, pos + 2);
    tiff.writeUInt32LE(3, pos + 4);
    tiff.writeUInt32LE(latArrOffset, pos + 8);
    pos += 12;
    // LngRef
    tiff.writeUInt16LE(0x0003, pos);
    tiff.writeUInt16LE(2, pos + 2);
    tiff.writeUInt32LE(2, pos + 4);
    tiff.write(opts.lng! >= 0 ? 'E\0' : 'W\0', pos + 8, 'ascii');
    pos += 12;
    // Lng
    tiff.writeUInt16LE(0x0004, pos);
    tiff.writeUInt16LE(5, pos + 2);
    tiff.writeUInt32LE(3, pos + 4);
    tiff.writeUInt32LE(lngArrOffset, pos + 8);
    pos += 12;
    tiff.writeUInt32LE(0, pos);

    // Lat rationals
    tiff.writeUInt32LE(latDeg, latArrOffset);
    tiff.writeUInt32LE(1, latArrOffset + 4);
    tiff.writeUInt32LE(latMin, latArrOffset + 8);
    tiff.writeUInt32LE(1, latArrOffset + 12);
    tiff.writeUInt32LE(latSec, latArrOffset + 16);
    tiff.writeUInt32LE(1000, latArrOffset + 20);
    // Lng rationals
    tiff.writeUInt32LE(lngDeg, lngArrOffset);
    tiff.writeUInt32LE(1, lngArrOffset + 4);
    tiff.writeUInt32LE(lngMin, lngArrOffset + 8);
    tiff.writeUInt32LE(1, lngArrOffset + 12);
    tiff.writeUInt32LE(lngSec, lngArrOffset + 16);
    tiff.writeUInt32LE(1000, lngArrOffset + 20);
  }

  const exifPayload = Buffer.concat([Buffer.from('Exif\0\0', 'ascii'), tiff]);
  const app1Header = Buffer.alloc(4);
  app1Header[0] = 0xff;
  app1Header[1] = 0xe1;
  app1Header.writeUInt16BE(exifPayload.length + 2, 2);

  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    app1Header,
    exifPayload,
    Buffer.from([0xff, 0xd9]),
  ]);
}

describe('Foto-Album DB-Migration & Backfill (#1054)', () => {
  let tmpDir: string | undefined;

  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    delete process.env.DB_PATH;
    delete process.env.UPLOADS_DIR;

    if (tmpDir) {
      rmSync(tmpDir, { recursive: true, force: true });
      tmpDir = undefined;
    }
  });

  it('legt alle Foto-Tabellen additiv an, führt Backfill korrekt aus und ist idempotent', async () => {
    tmpDir = mkdtempSync(path.join(tmpdir(), 'reisotor-photo-mig-'));
    const dbPath = path.join(tmpDir, 'legacy.sqlite');
    const uploadsPath = path.join(tmpDir, 'uploads');
    const { mkdirSync } = await import('node:fs');
    mkdirSync(uploadsPath, { recursive: true });

    // Dateien auf Platte anlegen
    const diaryExifJpg = buildExifJpeg({
      date: '2026:07:15 14:30:00',
      lat: 48.1372,
      lng: 11.5755,
    });
    writeFileSync(path.join(uploadsPath, 'diary-shared.jpg'), diaryExifJpg);
    writeFileSync(path.join(uploadsPath, 'diary-hidden.png'), TINY_PNG_BUFFER);
    writeFileSync(path.join(uploadsPath, 'spot-photo.png'), TINY_PNG_BUFFER);

    const legacy = new Database(dbPath);
    legacy.exec(`
      CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT NOT NULL, password_hash TEXT NOT NULL);
      CREATE TABLE trips (id INTEGER PRIMARY KEY, name TEXT NOT NULL, image_url TEXT);
      CREATE TABLE spots (id INTEGER PRIMARY KEY, trip_id INTEGER, title TEXT NOT NULL, image_url TEXT, deleted_at TEXT);
      CREATE TABLE schedule_items (id INTEGER PRIMARY KEY, trip_id INTEGER, date TEXT, title TEXT, deleted_at TEXT);
      CREATE TABLE notes (id INTEGER PRIMARY KEY, trip_id INTEGER, title TEXT, content TEXT, created_by INTEGER, created_at TEXT, is_draft INTEGER DEFAULT 0, deleted_at TEXT);
      CREATE TABLE ideas (id INTEGER PRIMARY KEY, trip_id INTEGER, title TEXT, image_url TEXT, deleted_at TEXT);
      CREATE TABLE diary_entries (
        id INTEGER PRIMARY KEY, trip_id INTEGER, author_id INTEGER, title TEXT, content TEXT,
        images TEXT, date TEXT, created_at TEXT, is_draft INTEGER DEFAULT 0, guest_visible INTEGER DEFAULT 0, deleted_at TEXT
      );
      CREATE TABLE attachments (
        id INTEGER PRIMARY KEY, trip_id INTEGER, domain TEXT NOT NULL, entity_id INTEGER NOT NULL,
        filename TEXT NOT NULL, original_name TEXT NOT NULL, mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL, uploaded_by INTEGER NOT NULL, created_at TEXT NOT NULL
      );
    `);

    legacy
      .prepare('INSERT INTO users (id, username, password_hash) VALUES (1, ?, ?)')
      .run('alice', 'hash');
    legacy
      .prepare('INSERT INTO trips (id, name, image_url) VALUES (1, ?, ?)')
      .run('Sommer', '/api/uploads/trip-cover.jpg');
    legacy
      .prepare(
        'INSERT INTO spots (id, trip_id, title, image_url, deleted_at) VALUES (10, 1, ?, ?, NULL), (11, 1, ?, NULL, ?)'
      )
      .run('Marienplatz', '/api/uploads/spot-cover.jpg', 'Gelöscht', '2026-07-20T00:00:00Z');
    legacy
      .prepare(
        'INSERT INTO notes (id, trip_id, title, content, created_by, created_at, is_draft, deleted_at) VALUES (20, 1, ?, ?, 1, ?, 1, NULL)'
      )
      .run('Entwurf-Notiz', 'Secret', '2026-07-16T10:00:00Z');

    // Öffentlicher Tagebucheintrag mit 2 Fotos (1x sichtbar, 1x guest_visible=false)
    legacy
      .prepare(
        `INSERT INTO diary_entries (id, trip_id, author_id, title, content, images, date, created_at, is_draft, guest_visible, deleted_at)
         VALUES (100, 1, 1, 'Tag 1', 'Super', ?, '2026-07-15', '2026-07-15T18:00:00Z', 0, 1, NULL)`
      )
      .run(
        JSON.stringify([
          { url: '/api/uploads/diary-shared.jpg', original_name: 'rathaus.jpg' },
          {
            url: '/api/uploads/diary-hidden.png',
            original_name: 'privat.png',
            guest_visible: false,
          },
        ])
      );

    // Zweiter Tagebucheintrag referenziert dasselbe Foto -> muss dedupliziert werden!
    legacy
      .prepare(
        `INSERT INTO diary_entries (id, trip_id, author_id, title, content, images, date, created_at, is_draft, guest_visible, deleted_at)
         VALUES (101, 1, 1, 'Tag 2', 'Nochmal', ?, '2026-07-16', '2026-07-16T12:00:00Z', 0, 0, NULL)`
      )
      .run(JSON.stringify(['/api/uploads/diary-shared.jpg']));

    // Gelöschter Tagebucheintrag -> darf NICHT backfilled werden
    legacy
      .prepare(
        `INSERT INTO diary_entries (id, trip_id, author_id, title, content, images, date, created_at, is_draft, guest_visible, deleted_at)
         VALUES (102, 1, 1, 'Alt', 'Weg', ?, '2026-07-14', '2026-07-14T12:00:00Z', 0, 0, '2026-07-20T00:00:00Z')`
      )
      .run(JSON.stringify(['/api/uploads/deleted-diary.jpg']));

    // Anhänge: 1 gültiges Spot-Bild, 1 PDF (ausschließen!), 1 Budget-Bild (ausschließen!), 1 excursion_legs-Bild (ausschließen!), 1 gelöschter Spot (ausschließen!)
    legacy
      .prepare(
        `INSERT INTO attachments (id, trip_id, domain, entity_id, filename, original_name, mime_type, size_bytes, uploaded_by, created_at)
         VALUES
           (1, 1, 'spots', 10, 'spot-photo.png', 'spot.png', 'image/png', 100, 1, '2026-07-15T12:00:00Z'),
           (2, 1, 'spots', 10, 'ticket.pdf', 'ticket.pdf', 'application/pdf', 200, 1, '2026-07-15T12:00:00Z'),
           (3, 1, 'budget', 1, 'beleg.png', 'beleg.png', 'image/png', 300, 1, '2026-07-15T12:00:00Z'),
           (4, 1, 'excursion_legs', 1, 'etappe.png', 'etappe.png', 'image/png', 400, 1, '2026-07-15T12:00:00Z'),
           (5, 1, 'spots', 11, 'deleted-spot.png', 'old.png', 'image/png', 500, 1, '2026-07-15T12:00:00Z'),
           (6, 1, 'notes', 20, 'draft-note.png', 'note.png', 'image/png', 600, 1, '2026-07-16T10:00:00Z')`
      )
      .run();
    legacy.close();

    process.env.DB_PATH = dbPath;
    process.env.UPLOADS_DIR = uploadsPath;

    const { db } = await import('../../src/db/index.js');

    const tables = db
      .prepare(
        `SELECT name FROM sqlite_master WHERE type = 'table' AND name IN (
          'trip_photos', 'trip_photo_links', 'trip_photo_downloads',
          'trip_photo_likes', 'trip_photo_comments', 'trip_photo_comment_likes', 'photo_geocode_cache'
        )`
      )
      .all() as { name: string }[];
    expect(tables).toHaveLength(7);

    const photos = db
      .prepare(
        'SELECT filename, original_name, source_type, guest_visible, taken_at, lat, lng, sha256, width, height FROM trip_photos ORDER BY filename'
      )
      .all() as {
      filename: string;
      original_name: string;
      source_type: string;
      guest_visible: number;
      taken_at: string | null;
      lat: number | null;
      lng: number | null;
      sha256: string | null;
      width: number | null;
      height: number | null;
    }[];

    // Genau 4 Fotos: diary-hidden.png, diary-shared.jpg, draft-note.png, spot-photo.png
    expect(photos.map((p) => p.filename)).toEqual([
      'diary-hidden.png',
      'diary-shared.jpg',
      'draft-note.png',
      'spot-photo.png',
    ]);

    const shared = photos.find((p) => p.filename === 'diary-shared.jpg')!;
    expect(shared.original_name).toBe('rathaus.jpg');
    expect(shared.source_type).toBe('diary');
    expect(shared.guest_visible).toBe(1);
    expect(shared.taken_at).toBe('2026-07-15T14:30:00');
    expect(shared.lat).toBeCloseTo(48.1372, 3);
    expect(shared.lng).toBeCloseTo(11.5755, 3);
    expect(shared.sha256).toMatch(/^[0-9a-f]{64}$/);

    // Links für diary-shared.jpg: beide Tagebucheinträge 100 & 101 verknüpft (dedupliziert)
    const sharedLinks = db
      .prepare(
        `SELECT l.domain, l.entity_id FROM trip_photo_links l
         JOIN trip_photos p ON p.id = l.photo_id
         WHERE p.filename = 'diary-shared.jpg'
         ORDER BY l.entity_id`
      )
      .all();
    expect(sharedLinks).toEqual([
      { domain: 'diary', entity_id: 100 },
      { domain: 'diary', entity_id: 101 },
    ]);

    // Ausgeblendetes Tagebuchfoto bleibt privat
    const hidden = photos.find((p) => p.filename === 'diary-hidden.png')!;
    expect(hidden.guest_visible).toBe(0);

    // Spot-Foto: guest_visible = 0 + PNG-Dimensionen aus Datei gelesen
    const spotPhoto = photos.find((p) => p.filename === 'spot-photo.png')!;
    expect(spotPhoto.source_type).toBe('spots');
    expect(spotPhoto.guest_visible).toBe(0);
    expect(spotPhoto.width).toBe(1);
    expect(spotPhoto.height).toBe(1);

    // Eigene Fotos aus dem Backfill sind für ihren Uploader in trip_photo_downloads markiert
    const downloads = db
      .prepare('SELECT photo_id, user_id FROM trip_photo_downloads ORDER BY photo_id')
      .all() as { photo_id: number; user_id: number }[];
    expect(downloads).toHaveLength(4);
    expect(downloads.every((d) => d.user_id === 1)).toBe(true);

    // Idempotenz: erneutes Laden der DB-Initialisierung verändert die Anzahl nicht
    vi.resetModules();
    const { db: db2 } = await import('../../src/db/index.js');
    const countAfterReload = (
      db2.prepare('SELECT COUNT(*) AS count FROM trip_photos').get() as { count: number }
    ).count;
    expect(countAfterReload).toBe(4);
  });
});
