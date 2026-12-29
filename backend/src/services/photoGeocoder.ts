import { db } from '../db/index.js';
import { getEffectiveSetting } from '../instanceSettings.js';
import { reverseGeocodeNominatim, type ReverseGeocodeResult } from '../utils/places.js';

const DEFAULT_MIN_INTERVAL_MS = 1100;
const GRID_SCALE = 100;
const GRID_PRECISION = 2;

let minIntervalMs = DEFAULT_MIN_INTERVAL_MS;
let lastRequestAt = 0;
let workerRunning = false;
let currentWorkerPromise: Promise<void> | null = null;

const pendingByGridKey = new Map<string, Set<number>>();
const queue: { gridKey: string; lat: number; lng: number }[] = [];
const queuedKeys = new Set<string>();

const stmtGetCache = db.prepare('SELECT location_name FROM photo_geocode_cache WHERE grid_key = ?');
const stmtSetCache = db.prepare(
  'INSERT OR REPLACE INTO photo_geocode_cache (grid_key, location_name, resolved_at) VALUES (?, ?, ?)'
);
const stmtUpdatePhotoLocation = db.prepare(
  'UPDATE trip_photos SET location_name = ?, location_resolved_at = ? WHERE id = ? AND location_name IS NULL'
);

export function toGeocodeGridKey(lat: number, lng: number): string {
  const gridLat = (Math.round(lat * GRID_SCALE) / GRID_SCALE).toFixed(GRID_PRECISION);
  const gridLng = (Math.round(lng * GRID_SCALE) / GRID_SCALE).toFixed(GRID_PRECISION);
  return `${gridLat},${gridLng}`;
}

export function formatPhotoLocationName(result: ReverseGeocodeResult | null): string | null {
  if (!result) {
    return null;
  }

  const place =
    result.city ||
    result.locality ||
    result.district ||
    (result.name && result.name !== 'Unbekannter Ort' ? result.name : '');
  const country = result.country?.trim() || '';

  if (place && country && !place.includes(country)) {
    return `${place}, ${country}`;
  }

  return place || country || null;
}

export function isNominatimEnabled(): boolean {
  return getEffectiveSetting('nominatim_enabled', 'NOMINATIM_ENABLED', 'true') !== 'false';
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function processQueue(): Promise<void> {
  workerRunning = true;

  try {
    while (queue.length > 0) {
      const item = queue.shift()!;
      queuedKeys.delete(item.gridKey);

      const photoIds = pendingByGridKey.get(item.gridKey);
      pendingByGridKey.delete(item.gridKey);

      if (!photoIds || photoIds.size === 0) {
        continue;
      }

      if (!isNominatimEnabled()) {
        continue;
      }

      const cached = stmtGetCache.get(item.gridKey) as { location_name: string | null } | undefined;

      if (cached) {
        const now = new Date().toISOString();

        for (const photoId of photoIds) {
          stmtUpdatePhotoLocation.run(cached.location_name, now, photoId);
        }

        continue;
      }

      const elapsed = Date.now() - lastRequestAt;

      if (lastRequestAt > 0 && elapsed < minIntervalMs) {
        await sleep(minIntervalMs - elapsed);
      }

      lastRequestAt = Date.now();

      try {
        const outcome = await reverseGeocodeNominatim({
          lat: item.lat,
          lng: item.lng,
          lang: 'de',
        });

        if (!outcome.ok) {
          continue;
        }

        const locationName = formatPhotoLocationName(outcome.result);
        const resolvedAt = new Date().toISOString();
        stmtSetCache.run(item.gridKey, locationName, resolvedAt);

        for (const photoId of photoIds) {
          stmtUpdatePhotoLocation.run(locationName, resolvedAt, photoId);
        }
      } catch {
        // Netzwerk-/Fetch-Fehler still tolerieren; nicht cachen, damit später ein Retry möglich ist
      }
    }
  } finally {
    workerRunning = false;
    currentWorkerPromise = null;
  }
}

export function enqueuePhotoGeocode(photoId: number, lat: number, lng: number): string | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !isNominatimEnabled()) {
    return null;
  }

  const gridKey = toGeocodeGridKey(lat, lng);
  const cached = stmtGetCache.get(gridKey) as { location_name: string | null } | undefined;

  if (cached) {
    const resolvedAt = new Date().toISOString();
    stmtUpdatePhotoLocation.run(cached.location_name, resolvedAt, photoId);
    return cached.location_name;
  }

  let ids = pendingByGridKey.get(gridKey);

  if (!ids) {
    ids = new Set<number>();
    pendingByGridKey.set(gridKey, ids);
  }

  ids.add(photoId);

  if (!queuedKeys.has(gridKey)) {
    queuedKeys.add(gridKey);
    queue.push({ gridKey, lat, lng });
  }

  if (!workerRunning) {
    currentWorkerPromise = processQueue();
  }

  return null;
}

export function configurePhotoGeocoderForTests(opts: { minIntervalMs?: number }): void {
  if (opts.minIntervalMs !== undefined) {
    minIntervalMs = opts.minIntervalMs;
  }
}

export async function flushPhotoGeocoderForTests(): Promise<void> {
  while (currentWorkerPromise) {
    await currentWorkerPromise;
  }
}

export function resetPhotoGeocoderForTests(): void {
  minIntervalMs = DEFAULT_MIN_INTERVAL_MS;
  lastRequestAt = 0;
  queue.length = 0;
  queuedKeys.clear();
  pendingByGridKey.clear();
}
