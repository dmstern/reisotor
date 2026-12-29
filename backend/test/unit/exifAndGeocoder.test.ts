import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type Database from 'better-sqlite3';
import {
  computeSha256,
  extractImageDimensions,
  extractJpegExif,
  validateImageMagicBytes,
} from '../../src/utils/exif.js';

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
);

function buildSyntheticExifJpeg(opts: {
  bigEndian: boolean;
  date: string;
  lat: number;
  lng: number;
  altitude?: number;
}): Buffer {
  const dateBuf = Buffer.from(`${opts.date}\0`, 'ascii');
  const writeU16 = (buf: Buffer, val: number, offset: number) =>
    opts.bigEndian ? buf.writeUInt16BE(val, offset) : buf.writeUInt16LE(val, offset);
  const writeU32 = (buf: Buffer, val: number, offset: number) =>
    opts.bigEndian ? buf.writeUInt32BE(val, offset) : buf.writeUInt32LE(val, offset);

  const ifd0Offset = 8;
  const ifd0Count = 2;
  const ifd0Size = 2 + ifd0Count * 12 + 4;
  const exifIfdOffset = ifd0Offset + ifd0Size;
  const exifIfdCount = 1;
  const exifIfdSize = 2 + exifIfdCount * 12 + 4;
  const dateValueOffset = exifIfdOffset + exifIfdSize;
  const gpsIfdOffset = dateValueOffset + dateBuf.length;
  const hasAlt = opts.altitude !== undefined;
  const gpsIfdCount = hasAlt ? 6 : 4;
  const gpsIfdSize = 2 + gpsIfdCount * 12 + 4;
  const latArrOffset = gpsIfdOffset + gpsIfdSize;
  const lngArrOffset = latArrOffset + 24;
  const altOffset = lngArrOffset + 24;
  const totalSize = hasAlt ? altOffset + 8 : altOffset;

  const tiff = Buffer.alloc(totalSize);
  tiff.write(opts.bigEndian ? 'MM' : 'II', 0, 'ascii');
  writeU16(tiff, 0x002a, 2);
  writeU32(tiff, ifd0Offset, 4);

  let pos = ifd0Offset;
  writeU16(tiff, ifd0Count, pos);
  pos += 2;
  writeU16(tiff, 0x8769, pos);
  writeU16(tiff, 4, pos + 2);
  writeU32(tiff, 1, pos + 4);
  writeU32(tiff, exifIfdOffset, pos + 8);
  pos += 12;
  writeU16(tiff, 0x8825, pos);
  writeU16(tiff, 4, pos + 2);
  writeU32(tiff, 1, pos + 4);
  writeU32(tiff, gpsIfdOffset, pos + 8);
  pos += 12;
  writeU32(tiff, 0, pos);

  pos = exifIfdOffset;
  writeU16(tiff, exifIfdCount, pos);
  pos += 2;
  writeU16(tiff, 0x9003, pos);
  writeU16(tiff, 2, pos + 2);
  writeU32(tiff, dateBuf.length, pos + 4);
  writeU32(tiff, dateValueOffset, pos + 8);
  pos += 12;
  writeU32(tiff, 0, pos);
  dateBuf.copy(tiff, dateValueOffset);

  const absLat = Math.abs(opts.lat);
  const latDeg = Math.floor(absLat);
  const latMin = Math.floor((absLat - latDeg) * 60);
  const latSec = Math.round(((absLat - latDeg) * 60 - latMin) * 60 * 1000);
  const absLng = Math.abs(opts.lng);
  const lngDeg = Math.floor(absLng);
  const lngMin = Math.floor((absLng - lngDeg) * 60);
  const lngSec = Math.round(((absLng - lngDeg) * 60 - lngMin) * 60 * 1000);

  pos = gpsIfdOffset;
  writeU16(tiff, gpsIfdCount, pos);
  pos += 2;
  writeU16(tiff, 0x0001, pos);
  writeU16(tiff, 2, pos + 2);
  writeU32(tiff, 2, pos + 4);
  tiff.write(opts.lat >= 0 ? 'N\0' : 'S\0', pos + 8, 'ascii');
  pos += 12;
  writeU16(tiff, 0x0002, pos);
  writeU16(tiff, 5, pos + 2);
  writeU32(tiff, 3, pos + 4);
  writeU32(tiff, latArrOffset, pos + 8);
  pos += 12;
  writeU16(tiff, 0x0003, pos);
  writeU16(tiff, 2, pos + 2);
  writeU32(tiff, 2, pos + 4);
  tiff.write(opts.lng >= 0 ? 'E\0' : 'W\0', pos + 8, 'ascii');
  pos += 12;
  writeU16(tiff, 0x0004, pos);
  writeU16(tiff, 5, pos + 2);
  writeU32(tiff, 3, pos + 4);
  writeU32(tiff, lngArrOffset, pos + 8);
  pos += 12;

  if (hasAlt) {
    writeU16(tiff, 0x0005, pos);
    writeU16(tiff, 1, pos + 2);
    writeU32(tiff, 1, pos + 4);
    tiff[pos + 8] = opts.altitude! < 0 ? 1 : 0;
    pos += 12;
    writeU16(tiff, 0x0006, pos);
    writeU16(tiff, 5, pos + 2);
    writeU32(tiff, 1, pos + 4);
    writeU32(tiff, altOffset, pos + 8);
    pos += 12;
    writeU32(tiff, Math.round(Math.abs(opts.altitude!) * 100), altOffset);
    writeU32(tiff, 100, altOffset + 4);
  }

  writeU32(tiff, 0, pos);

  writeU32(tiff, latDeg, latArrOffset);
  writeU32(tiff, 1, latArrOffset + 4);
  writeU32(tiff, latMin, latArrOffset + 8);
  writeU32(tiff, 1, latArrOffset + 12);
  writeU32(tiff, latSec, latArrOffset + 16);
  writeU32(tiff, 1000, latArrOffset + 20);

  writeU32(tiff, lngDeg, lngArrOffset);
  writeU32(tiff, 1, lngArrOffset + 4);
  writeU32(tiff, lngMin, lngArrOffset + 8);
  writeU32(tiff, 1, lngArrOffset + 12);
  writeU32(tiff, lngSec, lngArrOffset + 16);
  writeU32(tiff, 1000, lngArrOffset + 20);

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

describe('EXIF-, Dimension- & Magic-Byte-Utils', () => {
  it('validiert Magic Bytes für JPEG, PNG und WebP und weist falsche Daten ab', () => {
    expect(validateImageMagicBytes(TINY_PNG, 'image/png')).toBe(true);
    expect(validateImageMagicBytes(TINY_PNG, 'image/jpeg')).toBe(false);
    expect(validateImageMagicBytes(Buffer.from([0xff, 0xd8, 0xff, 0xe0]), 'image/jpeg')).toBe(true);
    expect(validateImageMagicBytes(Buffer.from('RIFF\x00\x00\x00\x00WEBP'), 'image/webp')).toBe(
      true
    );
    expect(validateImageMagicBytes(Buffer.from('not-an-image'), 'image/jpeg')).toBe(false);
  });

  it('extrahiert Dimensionen für PNG und SHA-256 deterministisch', () => {
    expect(extractImageDimensions(TINY_PNG, 'image/png')).toEqual({ width: 1, height: 1 });
    expect(computeSha256(TINY_PNG)).toMatch(/^[0-9a-f]{64}$/);
    expect(computeSha256(TINY_PNG)).toBe(computeSha256(TINY_PNG));
  });

  it('extrahiert Datum, GPS & Höhe aus Little-Endian und Big-Endian EXIF-JPEGs', () => {
    const leJpg = buildSyntheticExifJpeg({
      bigEndian: false,
      date: '2026:08:05 09:15:30',
      lat: 47.3769,
      lng: 8.5417,
      altitude: 408.5,
    });
    const leMeta = extractJpegExif(leJpg);
    expect(leMeta.takenAt).toBe('2026-08-05T09:15:30');
    expect(leMeta.lat).toBeCloseTo(47.3769, 3);
    expect(leMeta.lng).toBeCloseTo(8.5417, 3);
    expect(leMeta.altitude).toBeCloseTo(408.5, 1);

    const beJpg = buildSyntheticExifJpeg({
      bigEndian: true,
      date: '2026:12:01 18:45:00',
      lat: -33.8688,
      lng: -70.6693,
      altitude: -12.25,
    });
    const beMeta = extractJpegExif(beJpg);
    expect(beMeta.takenAt).toBe('2026-12-01T18:45:00');
    expect(beMeta.lat).toBeCloseTo(-33.8688, 3);
    expect(beMeta.lng).toBeCloseTo(-70.6693, 3);
    expect(beMeta.altitude).toBeCloseTo(-12.25, 1);
  });

  it('gibt bei defektem/leerem Buffer ein leeres Objekt ohne Exception zurück', () => {
    expect(extractJpegExif(Buffer.alloc(0))).toEqual({});
    expect(extractJpegExif(Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x20, 0x45]))).toEqual({});
    expect(extractJpegExif(Buffer.from('not-a-jpeg'))).toEqual({});
  });
});

describe('photoGeocoder (~1-km-Raster-Cache, Deduplizierung & nominatim_enabled)', () => {
  let db: Database.Database;
  let tripId: number;
  const origFetch = globalThis.fetch;

  beforeAll(async () => {
    process.env.DB_PATH = ':memory:';
    const mod = await import('../../src/db/index.js');
    db = mod.db;
    tripId = Number(
      db.prepare('INSERT INTO trips (name) VALUES (?)').run('Geocoder-Trip').lastInsertRowid
    );
  });

  beforeEach(async () => {
    const geocoder = await import('../../src/services/photoGeocoder.js');
    geocoder.resetPhotoGeocoderForTests();
    geocoder.configurePhotoGeocoderForTests({ minIntervalMs: 0 });
    db.prepare('DELETE FROM photo_geocode_cache').run();
    db.prepare('DELETE FROM trip_photos').run();
    db.prepare("DELETE FROM instance_settings WHERE key = 'nominatim_enabled'").run();
  });

  afterEach(() => {
    globalThis.fetch = origFetch;
    vi.restoreAllMocks();
  });

  function insertTestPhoto(filename: string): number {
    return Number(
      db
        .prepare(
          `INSERT INTO trip_photos (trip_id, filename, original_name, mime_type, size_bytes, source_type, guest_visible, created_at)
           VALUES (?, ?, ?, 'image/jpeg', 10, 'album', 0, '2026-08-01T12:00:00Z')`
        )
        .run(tripId, filename, filename).lastInsertRowid
    );
  }

  it('dedupliziert Requests innerhalb derselben ~1-km-Zelle und cached das Ergebnis in SQLite', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          lat: '48.137',
          lon: '11.576',
          display_name: 'Marienplatz, München, Deutschland',
          address: { city: 'München', country: 'Deutschland' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    const { enqueuePhotoGeocode, flushPhotoGeocoderForTests, toGeocodeGridKey } =
      await import('../../src/services/photoGeocoder.js');

    expect(toGeocodeGridKey(48.1371, 11.5751)).toBe(toGeocodeGridKey(48.1399, 11.5799));

    const p1 = insertTestPhoto('p1.jpg');
    const p2 = insertTestPhoto('p2.jpg');

    enqueuePhotoGeocode(p1, 48.1371, 11.5751);
    enqueuePhotoGeocode(p2, 48.1382, 11.5762);
    await flushPhotoGeocoderForTests();

    expect(fetchMock).toHaveBeenCalledTimes(1);

    const r1 = db.prepare('SELECT location_name FROM trip_photos WHERE id = ?').get(p1) as {
      location_name: string | null;
    };
    const r2 = db.prepare('SELECT location_name FROM trip_photos WHERE id = ?').get(p2) as {
      location_name: string | null;
    };
    expect(r1.location_name).toBe('München, Deutschland');
    expect(r2.location_name).toBe('München, Deutschland');

    // Drittes Foto im selben Raster bekommt Ergebnis synchron aus SQLite-Cache ohne fetch
    const p3 = insertTestPhoto('p3.jpg');
    const syncHit = enqueuePhotoGeocode(p3, 48.136, 11.578);
    expect(syncHit).toBe('München, Deutschland');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('respektiert nominatim_enabled = false und führt keinen Netzwerk-Request aus', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const { setInstanceSetting } = await import('../../src/instanceSettings.js');
    setInstanceSetting('nominatim_enabled', 'false');

    const { enqueuePhotoGeocode, flushPhotoGeocoderForTests } =
      await import('../../src/services/photoGeocoder.js');
    const p1 = insertTestPhoto('disabled.jpg');
    const result = enqueuePhotoGeocode(p1, 48.1371, 11.5751);
    await flushPhotoGeocoderForTests();

    expect(result).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();

    const row = db
      .prepare('SELECT location_name, location_resolved_at FROM trip_photos WHERE id = ?')
      .get(p1) as { location_name: string | null; location_resolved_at: string | null };
    expect(row.location_name).toBeNull();
    expect(row.location_resolved_at).toBeNull();
  });
});
