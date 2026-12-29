import { compressImage, isHeicFile, readExifMetadata } from './imageCompression';

export const PHOTO_MAX_DIMENSION = 2560;
export const PHOTO_JPEG_QUALITY = 0.88;
export const THUMB_MAX_DIMENSION = 480;
export const THUMB_JPEG_QUALITY = 0.78;
const HEX_PAD_LEN = 2;
const HEX_RADIX = 16;

export interface PreparedPhotoPayload {
  data: string;
  thumbnail_data: string;
  filename: string;
  original_sha256?: string;
  taken_at?: string;
  lat?: number;
  lng?: number;
  altitude?: number;
  width?: number;
  height?: number;
}

/**
 * Berechnet einen SHA-256-Hex-Digest der Originaldatei für den serverseitigen Duplikat-Schutz.
 * Gibt `undefined` zurück, falls Web Crypto (`crypto.subtle`) nicht verfügbar ist.
 */
export async function computeOriginalFileSha256(file: File): Promise<string | undefined> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    return undefined;
  }

  try {
    const buffer = await file.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(HEX_RADIX).padStart(HEX_PAD_LEN, '0'))
      .join('');
  } catch {
    return undefined;
  }
}

/**
 * Erzeugt ein kleines JPEG-Thumbnail (~480 px) aus der bereits komprimierten Data-URL
 * und liefert zugleich die tatsächlichen Pixelmaße des Hauptbildes zurück.
 * Vermeidet doppeltes HEIC-WASM-Decoding.
 */
export function createThumbnailDataUrl(
  sourceDataUrl: string,
  maxDimension = THUMB_MAX_DIMENSION,
  quality = THUMB_JPEG_QUALITY
): Promise<{ dataUrl: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();

    img.onload = () => {
      const width = img.naturalWidth || img.width;
      const height = img.naturalHeight || img.height;
      const maxEdge = Math.max(width, height);
      const scale = maxEdge > 0 ? Math.min(1, maxDimension / maxEdge) : 1;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));

      const ctx = canvas.getContext('2d');

      if (!ctx) {
        reject(new Error('Canvas-Kontext nicht verfügbar'));
        return;
      }

      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve({
        dataUrl: canvas.toDataURL('image/jpeg', quality),
        width,
        height,
      });
    };

    img.onerror = () => reject(new Error('Thumbnail konnte nicht erzeugt werden'));
    img.src = sourceDataUrl;
  });
}

/**
 * Bereitet ein Foto clientseitig für den Album-Upload vor:
 * - Komprimierung auf max. 2560 px (JPEG 0.88) mit erhaltenen EXIF-Metadaten (inkl. HEIC)
 * - Thumbnail mit max. 480 px
 * - SHA-256-Hash der Originaldatei für Duplikat-Schutz
 */
export async function preparePhotoForUpload(file: File): Promise<PreparedPhotoPayload> {
  const [originalSha256, data] = await Promise.all([
    computeOriginalFileSha256(file),
    compressImage(file, {
      maxDimension: PHOTO_MAX_DIMENSION,
      quality: PHOTO_JPEG_QUALITY,
    }),
  ]);

  const exif = readExifMetadata(data);
  const thumbResult = await createThumbnailDataUrl(data);
  const filename = isHeicFile(file) ? file.name.replace(/\.(heic|heif)$/i, '.jpg') : file.name;

  return {
    data,
    thumbnail_data: thumbResult.dataUrl,
    filename,
    original_sha256: originalSha256,
    taken_at: exif?.dateTime ? exif.dateTime.toISOString() : undefined,
    lat: exif?.latitude,
    lng: exif?.longitude,
    altitude: exif?.altitude,
    width: thumbResult.width || undefined,
    height: thumbResult.height || undefined,
  };
}
