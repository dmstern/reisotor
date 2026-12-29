import { createHash } from 'node:crypto';

export interface ImageDimensions {
  width: number;
  height: number;
}

export interface ParsedExifMetadata {
  takenAt?: string;
  lat?: number;
  lng?: number;
  altitude?: number;
  width?: number;
  height?: number;
}

// Magic-Byte-Konstanten
const JPEG_BYTE_0 = 0xff;
const JPEG_BYTE_1 = 0xd8;
const JPEG_BYTE_2 = 0xff;
const JPEG_MIN_BYTES = 3;

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const PNG_IHDR_MIN_BYTES = 24;
const PNG_WIDTH_OFFSET = 16;
const PNG_HEIGHT_OFFSET = 20;

const WEBP_MIN_BYTES = 12;
const WEBP_RIFF_START = 0;
const WEBP_RIFF_END = 4;
const WEBP_FORMAT_START = 8;
const WEBP_FORMAT_END = 12;
const WEBP_CHUNK_HEADER_START = 12;
const WEBP_CHUNK_HEADER_END = 16;
const WEBP_VP8X_MIN_BYTES = 30;
const WEBP_VP8X_WIDTH_OFFSET = 24;
const WEBP_VP8X_HEIGHT_OFFSET = 27;
const WEBP_VP8_MIN_BYTES = 30;
const WEBP_VP8_SYNC_OFFSET = 23;
const WEBP_VP8_SYNC_0 = 0x9d;
const WEBP_VP8_SYNC_1 = 0x01;
const WEBP_VP8_SYNC_2 = 0x2a;
const WEBP_VP8_WIDTH_OFFSET = 26;
const WEBP_VP8_HEIGHT_OFFSET = 28;
const WEBP_VP8_SIZE_MASK = 0x3fff;
const WEBP_VP8L_MIN_BYTES = 25;
const WEBP_VP8L_SIG_OFFSET = 20;
const WEBP_VP8L_SIG_BYTE = 0x2f;
const WEBP_VP8L_DATA_OFFSET = 21;
const WEBP_VP8L_BIT_MASK = 0x3fff;
const WEBP_VP8L_HEIGHT_SHIFT = 14;
const SHIFT_8 = 8;
const SHIFT_16 = 16;

// JPEG-Marker-Konstanten
const MARKER_PREFIX = 0xff;
const MARKER_APP1 = 0xe1;
const MARKER_SOF0 = 0xc0;
const MARKER_SOF1 = 0xc1;
const MARKER_SOF2 = 0xc2;
const MARKER_SOS = 0xda;
const MARKER_EOI = 0xd9;
const MARKER_TEM = 0x01;
const MARKER_RST0 = 0xd0;
const MARKER_RST7 = 0xd7;
const JPEG_SOF_MIN_LENGTH = 7;
const JPEG_SOF_HEIGHT_OFFSET = 3;
const JPEG_SOF_WIDTH_OFFSET = 5;

// TIFF / EXIF-Konstanten
const EXIF_HEADER = 'Exif\0\0';
const EXIF_HEADER_LENGTH = 6;
const TIFF_HEADER_MIN_BYTES = 8;
const TIFF_LITTLE_ENDIAN = 0x4949;
const TIFF_BIG_ENDIAN = 0x4d4d;
const TIFF_MAGIC = 0x002a;
const TIFF_MAGIC_OFFSET = 2;
const TIFF_IFD0_OFFSET = 4;
const IFD_ENTRY_SIZE = 12;
const IFD_ENTRY_TAG_OFFSET = 0;
const IFD_ENTRY_TYPE_OFFSET = 2;
const IFD_ENTRY_COUNT_OFFSET = 4;
const IFD_ENTRY_VALUE_OFFSET = 8;
const INLINE_DATA_BYTES = 4;

const TYPE_BYTE = 1;
const TYPE_ASCII = 2;
const TYPE_SHORT = 3;
const TYPE_LONG = 4;
const TYPE_RATIONAL = 5;
const TYPE_SRATIONAL = 10;

const RATIONAL_SIZE = 8;

// EXIF-Tags
const TAG_DATE_TIME = 0x0132;
const TAG_EXIF_IFD_POINTER = 0x8769;
const TAG_GPS_IFD_POINTER = 0x8825;

const TAG_DATE_TIME_ORIGINAL = 0x9003;
const TAG_DATE_TIME_DIGITIZED = 0x9004;
const TAG_PIXEL_X_DIMENSION = 0xa002;
const TAG_PIXEL_Y_DIMENSION = 0xa003;

const TAG_GPS_LAT_REF = 0x0001;
const TAG_GPS_LAT = 0x0002;
const TAG_GPS_LNG_REF = 0x0003;
const TAG_GPS_LNG = 0x0004;
const TAG_GPS_ALT_REF = 0x0005;
const TAG_GPS_ALT = 0x0006;

const MINUTES_PER_HOUR = 60;
const SECONDS_PER_HOUR = 3600;
const DMS_PARTS = 3;
const MAX_LAT = 90;
const MAX_LNG = 180;
const EXIF_DATE_REGEX = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})$/;
const MAX_MONTH = 12;
const MAX_DAY = 31;
const MAX_HOUR = 23;
const MAX_MINUTE_OR_SECOND = 59;

export function computeSha256(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex');
}

export function validateImageMagicBytes(buffer: Buffer, mimeType: string): boolean {
  const normalizedMime = mimeType.toLowerCase();

  if (normalizedMime === 'image/jpeg' || normalizedMime === 'image/jpg') {
    return (
      buffer.length >= JPEG_MIN_BYTES &&
      buffer[0] === JPEG_BYTE_0 &&
      buffer[1] === JPEG_BYTE_1 &&
      buffer[2] === JPEG_BYTE_2
    );
  }

  if (normalizedMime === 'image/png') {
    if (buffer.length < PNG_SIGNATURE.length) {
      return false;
    }

    return PNG_SIGNATURE.every((byte, index) => buffer[index] === byte);
  }

  if (normalizedMime === 'image/webp') {
    if (buffer.length < WEBP_MIN_BYTES) {
      return false;
    }

    const riff = buffer.toString('ascii', WEBP_RIFF_START, WEBP_RIFF_END);
    const webp = buffer.toString('ascii', WEBP_FORMAT_START, WEBP_FORMAT_END);
    return riff === 'RIFF' && webp === 'WEBP';
  }

  return false;
}

function isStandaloneMarker(marker: number): boolean {
  return marker === MARKER_TEM || (marker >= MARKER_RST0 && marker <= MARKER_RST7);
}

function extractPngDimensions(buffer: Buffer): ImageDimensions | null {
  if (buffer.length < PNG_IHDR_MIN_BYTES) {
    return null;
  }

  const width = buffer.readUInt32BE(PNG_WIDTH_OFFSET);
  const height = buffer.readUInt32BE(PNG_HEIGHT_OFFSET);

  if (width === 0 || height === 0) {
    return null;
  }

  return { width, height };
}

function extractWebpDimensions(buffer: Buffer): ImageDimensions | null {
  if (buffer.length < WEBP_CHUNK_HEADER_END) {
    return null;
  }

  const chunkType = buffer.toString('ascii', WEBP_CHUNK_HEADER_START, WEBP_CHUNK_HEADER_END);

  if (chunkType === 'VP8X' && buffer.length >= WEBP_VP8X_MIN_BYTES) {
    const width =
      1 +
      (buffer[WEBP_VP8X_WIDTH_OFFSET] |
        (buffer[WEBP_VP8X_WIDTH_OFFSET + 1] << SHIFT_8) |
        (buffer[WEBP_VP8X_WIDTH_OFFSET + 2] << SHIFT_16));
    const height =
      1 +
      (buffer[WEBP_VP8X_HEIGHT_OFFSET] |
        (buffer[WEBP_VP8X_HEIGHT_OFFSET + 1] << SHIFT_8) |
        (buffer[WEBP_VP8X_HEIGHT_OFFSET + 2] << SHIFT_16));
    return width > 0 && height > 0 ? { width, height } : null;
  }

  if (chunkType === 'VP8 ' && buffer.length >= WEBP_VP8_MIN_BYTES) {
    const validSync =
      buffer[WEBP_VP8_SYNC_OFFSET] === WEBP_VP8_SYNC_0 &&
      buffer[WEBP_VP8_SYNC_OFFSET + 1] === WEBP_VP8_SYNC_1 &&
      buffer[WEBP_VP8_SYNC_OFFSET + 2] === WEBP_VP8_SYNC_2;

    if (!validSync) {
      return null;
    }

    const width = buffer.readUInt16LE(WEBP_VP8_WIDTH_OFFSET) & WEBP_VP8_SIZE_MASK;
    const height = buffer.readUInt16LE(WEBP_VP8_HEIGHT_OFFSET) & WEBP_VP8_SIZE_MASK;
    return width > 0 && height > 0 ? { width, height } : null;
  }

  if (
    chunkType === 'VP8L' &&
    buffer.length >= WEBP_VP8L_MIN_BYTES &&
    buffer[WEBP_VP8L_SIG_OFFSET] === WEBP_VP8L_SIG_BYTE
  ) {
    const bits = buffer.readUInt32LE(WEBP_VP8L_DATA_OFFSET);
    const width = 1 + (bits & WEBP_VP8L_BIT_MASK);
    const height = 1 + ((bits >>> WEBP_VP8L_HEIGHT_SHIFT) & WEBP_VP8L_BIT_MASK);
    return width > 0 && height > 0 ? { width, height } : null;
  }

  return null;
}

function extractJpegDimensions(buffer: Buffer): ImageDimensions | null {
  if (buffer.length < 2 || buffer[0] !== JPEG_BYTE_0 || buffer[1] !== JPEG_BYTE_1) {
    return null;
  }

  let offset = 2;

  while (offset + 1 < buffer.length) {
    if (buffer[offset] !== MARKER_PREFIX) {
      offset += 1;
      continue;
    }

    while (offset < buffer.length && buffer[offset] === MARKER_PREFIX) {
      offset += 1;
    }

    if (offset >= buffer.length) {
      break;
    }

    const marker = buffer[offset];
    offset += 1;

    if (marker === MARKER_SOS || marker === MARKER_EOI) {
      break;
    }

    if (isStandaloneMarker(marker)) {
      continue;
    }

    if (offset + 2 > buffer.length) {
      break;
    }

    const segmentLength = buffer.readUInt16BE(offset);

    if (segmentLength < 2 || offset + segmentLength > buffer.length) {
      break;
    }

    if (marker === MARKER_SOF0 || marker === MARKER_SOF1 || marker === MARKER_SOF2) {
      if (segmentLength < JPEG_SOF_MIN_LENGTH) {
        return null;
      }

      const height = buffer.readUInt16BE(offset + JPEG_SOF_HEIGHT_OFFSET);
      const width = buffer.readUInt16BE(offset + JPEG_SOF_WIDTH_OFFSET);
      return width > 0 && height > 0 ? { width, height } : null;
    }

    offset += segmentLength;
  }

  return null;
}

export function extractImageDimensions(buffer: Buffer, mimeType: string): ImageDimensions | null {
  const normalizedMime = mimeType.toLowerCase();

  try {
    if (normalizedMime === 'image/png') {
      return extractPngDimensions(buffer);
    }

    if (normalizedMime === 'image/webp') {
      return extractWebpDimensions(buffer);
    }

    if (normalizedMime === 'image/jpeg' || normalizedMime === 'image/jpg') {
      return extractJpegDimensions(buffer);
    }
  } catch {
    return null;
  }

  return null;
}

interface TiffReader {
  buffer: Buffer;
  tiffStart: number;
  tiffEnd: number;
  littleEndian: boolean;
}

function readU16(reader: TiffReader, relOffset: number): number | null {
  const absOffset = reader.tiffStart + relOffset;

  if (absOffset < reader.tiffStart || absOffset + 2 > reader.tiffEnd) {
    return null;
  }

  return reader.littleEndian
    ? reader.buffer.readUInt16LE(absOffset)
    : reader.buffer.readUInt16BE(absOffset);
}

function readU32(reader: TiffReader, relOffset: number): number | null {
  const absOffset = reader.tiffStart + relOffset;

  if (absOffset < reader.tiffStart || absOffset + INLINE_DATA_BYTES > reader.tiffEnd) {
    return null;
  }

  return reader.littleEndian
    ? reader.buffer.readUInt32LE(absOffset)
    : reader.buffer.readUInt32BE(absOffset);
}

function readI32(reader: TiffReader, relOffset: number): number | null {
  const absOffset = reader.tiffStart + relOffset;

  if (absOffset < reader.tiffStart || absOffset + INLINE_DATA_BYTES > reader.tiffEnd) {
    return null;
  }

  return reader.littleEndian
    ? reader.buffer.readInt32LE(absOffset)
    : reader.buffer.readInt32BE(absOffset);
}

interface IfdEntry {
  tag: number;
  type: number;
  count: number;
  valueFieldOffset: number;
}

function readIfdEntries(reader: TiffReader, ifdRelOffset: number): IfdEntry[] {
  const entryCount = readU16(reader, ifdRelOffset);

  if (entryCount === null) {
    return [];
  }

  const entries: IfdEntry[] = [];
  let cursor = ifdRelOffset + 2;

  for (let i = 0; i < entryCount; i += 1) {
    if (reader.tiffStart + cursor + IFD_ENTRY_SIZE > reader.tiffEnd) {
      break;
    }

    const tag = readU16(reader, cursor + IFD_ENTRY_TAG_OFFSET);
    const type = readU16(reader, cursor + IFD_ENTRY_TYPE_OFFSET);
    const count = readU32(reader, cursor + IFD_ENTRY_COUNT_OFFSET);

    if (tag === null || type === null || count === null) {
      break;
    }

    entries.push({
      tag,
      type,
      count,
      valueFieldOffset: cursor + IFD_ENTRY_VALUE_OFFSET,
    });
    cursor += IFD_ENTRY_SIZE;
  }

  return entries;
}

function readAsciiValue(reader: TiffReader, entry: IfdEntry): string | null {
  if (entry.type !== TYPE_ASCII || entry.count === 0) {
    return null;
  }

  let dataRelOffset = entry.valueFieldOffset;

  if (entry.count > INLINE_DATA_BYTES) {
    const pointer = readU32(reader, entry.valueFieldOffset);

    if (pointer === null) {
      return null;
    }

    dataRelOffset = pointer;
  }

  const absStart = reader.tiffStart + dataRelOffset;
  const absEnd = absStart + entry.count;

  if (absStart < reader.tiffStart || absEnd > reader.tiffEnd) {
    return null;
  }

  return reader.buffer.toString('ascii', absStart, absEnd).replace(/\0+$/, '').trim();
}

function readNumericValue(reader: TiffReader, entry: IfdEntry): number | null {
  if (entry.type === TYPE_SHORT && entry.count >= 1) {
    return readU16(reader, entry.valueFieldOffset);
  }

  if (entry.type === TYPE_LONG && entry.count >= 1) {
    return readU32(reader, entry.valueFieldOffset);
  }

  if (entry.type === TYPE_BYTE && entry.count >= 1) {
    const absOffset = reader.tiffStart + entry.valueFieldOffset;
    return absOffset < reader.tiffEnd ? reader.buffer[absOffset] : null;
  }

  return null;
}

function readRationalAt(reader: TiffReader, relOffset: number, signed: boolean): number | null {
  const num = signed ? readI32(reader, relOffset) : readU32(reader, relOffset);
  const den = signed
    ? readI32(reader, relOffset + INLINE_DATA_BYTES)
    : readU32(reader, relOffset + INLINE_DATA_BYTES);

  if (num === null || den === null || den === 0) {
    return null;
  }

  const value = num / den;
  return Number.isFinite(value) ? value : null;
}

function readRationalArray(reader: TiffReader, entry: IfdEntry, expectedCount: number): number[] {
  const isRational = entry.type === TYPE_RATIONAL;
  const isSRational = entry.type === TYPE_SRATIONAL;

  if ((!isRational && !isSRational) || entry.count < expectedCount) {
    return [];
  }

  const dataRelOffset = readU32(reader, entry.valueFieldOffset);

  if (dataRelOffset === null) {
    return [];
  }

  const values: number[] = [];

  for (let i = 0; i < expectedCount; i += 1) {
    const value = readRationalAt(reader, dataRelOffset + i * RATIONAL_SIZE, isSRational);

    if (value === null) {
      return [];
    }

    values.push(value);
  }

  return values;
}

function parseExifDateToIso(raw: string | null): string | undefined {
  if (!raw) {
    return undefined;
  }

  const match = EXIF_DATE_REGEX.exec(raw);

  if (!match) {
    return undefined;
  }

  const [, yearStr, monthStr, dayStr, hourStr, minStr, secStr] = match;
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  const hour = Number(hourStr);
  const minute = Number(minStr);
  const second = Number(secStr);

  if (
    year === 0 ||
    month < 1 ||
    month > MAX_MONTH ||
    day < 1 ||
    day > MAX_DAY ||
    hour > MAX_HOUR ||
    minute > MAX_MINUTE_OR_SECOND ||
    second > MAX_MINUTE_OR_SECOND
  ) {
    return undefined;
  }

  return `${yearStr}-${monthStr}-${dayStr}T${hourStr}:${minStr}:${secStr}`;
}

function findExifTiffSlice(buffer: Buffer): { start: number; end: number } | null {
  if (buffer.length < 2 || buffer[0] !== JPEG_BYTE_0 || buffer[1] !== JPEG_BYTE_1) {
    return null;
  }

  let offset = 2;

  while (offset + 1 < buffer.length) {
    if (buffer[offset] !== MARKER_PREFIX) {
      offset += 1;
      continue;
    }

    while (offset < buffer.length && buffer[offset] === MARKER_PREFIX) {
      offset += 1;
    }

    if (offset >= buffer.length) {
      break;
    }

    const marker = buffer[offset];
    offset += 1;

    if (marker === MARKER_SOS || marker === MARKER_EOI) {
      break;
    }

    if (isStandaloneMarker(marker)) {
      continue;
    }

    if (offset + 2 > buffer.length) {
      break;
    }

    const segmentLength = buffer.readUInt16BE(offset);

    if (segmentLength < 2 || offset + segmentLength > buffer.length) {
      break;
    }

    const payloadStart = offset + 2;
    const payloadEnd = offset + segmentLength;

    if (
      marker === MARKER_APP1 &&
      payloadEnd - payloadStart >= EXIF_HEADER_LENGTH + TIFF_HEADER_MIN_BYTES &&
      buffer.toString('ascii', payloadStart, payloadStart + EXIF_HEADER_LENGTH) === EXIF_HEADER
    ) {
      return { start: payloadStart + EXIF_HEADER_LENGTH, end: payloadEnd };
    }

    offset += segmentLength;
  }

  return null;
}

function parseExifSubIfd(
  reader: TiffReader,
  ifdOffset: number
): { dateOriginal?: string; dateDigitized?: string; width?: number; height?: number } {
  const result: {
    dateOriginal?: string;
    dateDigitized?: string;
    width?: number;
    height?: number;
  } = {};

  for (const entry of readIfdEntries(reader, ifdOffset)) {
    if (entry.tag === TAG_DATE_TIME_ORIGINAL) {
      result.dateOriginal = parseExifDateToIso(readAsciiValue(reader, entry));
    } else if (entry.tag === TAG_DATE_TIME_DIGITIZED) {
      result.dateDigitized = parseExifDateToIso(readAsciiValue(reader, entry));
    } else if (entry.tag === TAG_PIXEL_X_DIMENSION) {
      const value = readNumericValue(reader, entry);

      if (value && value > 0) {
        result.width = value;
      }
    } else if (entry.tag === TAG_PIXEL_Y_DIMENSION) {
      const value = readNumericValue(reader, entry);

      if (value && value > 0) {
        result.height = value;
      }
    }
  }

  return result;
}

function parseGpsSubIfd(
  reader: TiffReader,
  ifdOffset: number
): { lat?: number; lng?: number; altitude?: number } {
  let latRef: string | null = null;
  let lngRef: string | null = null;
  let latDms: number[] = [];
  let lngDms: number[] = [];
  let altRef = 0;
  let altValue: number | null = null;

  for (const entry of readIfdEntries(reader, ifdOffset)) {
    if (entry.tag === TAG_GPS_LAT_REF) {
      latRef = readAsciiValue(reader, entry);
    } else if (entry.tag === TAG_GPS_LAT) {
      latDms = readRationalArray(reader, entry, DMS_PARTS);
    } else if (entry.tag === TAG_GPS_LNG_REF) {
      lngRef = readAsciiValue(reader, entry);
    } else if (entry.tag === TAG_GPS_LNG) {
      lngDms = readRationalArray(reader, entry, DMS_PARTS);
    } else if (entry.tag === TAG_GPS_ALT_REF) {
      altRef = readNumericValue(reader, entry) ?? 0;
    } else if (entry.tag === TAG_GPS_ALT) {
      const values = readRationalArray(reader, entry, 1);

      if (values.length === 1) {
        altValue = values[0];
      }
    }
  }

  const result: { lat?: number; lng?: number; altitude?: number } = {};

  if (latDms.length === DMS_PARTS && latRef) {
    const absLat = latDms[0] + latDms[1] / MINUTES_PER_HOUR + latDms[2] / SECONDS_PER_HOUR;
    const lat = latRef.toUpperCase().startsWith('S') ? -absLat : absLat;

    if (Number.isFinite(lat) && Math.abs(lat) <= MAX_LAT) {
      result.lat = lat;
    }
  }

  if (lngDms.length === DMS_PARTS && lngRef) {
    const absLng = lngDms[0] + lngDms[1] / MINUTES_PER_HOUR + lngDms[2] / SECONDS_PER_HOUR;
    const lng = lngRef.toUpperCase().startsWith('W') ? -absLng : absLng;

    if (Number.isFinite(lng) && Math.abs(lng) <= MAX_LNG) {
      result.lng = lng;
    }
  }

  if (altValue !== null && Number.isFinite(altValue)) {
    result.altitude = altRef === 1 ? -altValue : altValue;
  }

  return result;
}

export function extractJpegExif(buffer: Buffer): ParsedExifMetadata {
  try {
    const slice = findExifTiffSlice(buffer);

    if (!slice || slice.end - slice.start < TIFF_HEADER_MIN_BYTES) {
      return {};
    }

    const byteOrder = buffer.readUInt16BE(slice.start);

    if (byteOrder !== TIFF_LITTLE_ENDIAN && byteOrder !== TIFF_BIG_ENDIAN) {
      return {};
    }

    const reader: TiffReader = {
      buffer,
      tiffStart: slice.start,
      tiffEnd: slice.end,
      littleEndian: byteOrder === TIFF_LITTLE_ENDIAN,
    };

    if (readU16(reader, TIFF_MAGIC_OFFSET) !== TIFF_MAGIC) {
      return {};
    }

    const ifd0Offset = readU32(reader, TIFF_IFD0_OFFSET);

    if (ifd0Offset === null) {
      return {};
    }

    let dateTime: string | undefined;
    let exifIfdOffset: number | null = null;
    let gpsIfdOffset: number | null = null;

    for (const entry of readIfdEntries(reader, ifd0Offset)) {
      if (entry.tag === TAG_DATE_TIME) {
        dateTime = parseExifDateToIso(readAsciiValue(reader, entry));
      } else if (entry.tag === TAG_EXIF_IFD_POINTER) {
        exifIfdOffset = readNumericValue(reader, entry);
      } else if (entry.tag === TAG_GPS_IFD_POINTER) {
        gpsIfdOffset = readNumericValue(reader, entry);
      }
    }

    const exifSub = exifIfdOffset !== null ? parseExifSubIfd(reader, exifIfdOffset) : {};
    const gpsSub = gpsIfdOffset !== null ? parseGpsSubIfd(reader, gpsIfdOffset) : {};
    const takenAt = exifSub.dateOriginal ?? exifSub.dateDigitized ?? dateTime;

    const result: ParsedExifMetadata = {};

    if (takenAt) {
      result.takenAt = takenAt;
    }

    if (gpsSub.lat !== undefined && gpsSub.lng !== undefined) {
      result.lat = gpsSub.lat;
      result.lng = gpsSub.lng;
    }

    if (gpsSub.altitude !== undefined) {
      result.altitude = gpsSub.altitude;
    }

    if (exifSub.width !== undefined) {
      result.width = exifSub.width;
    }

    if (exifSub.height !== undefined) {
      result.height = exifSub.height;
    }

    return result;
  } catch {
    return {};
  }
}
