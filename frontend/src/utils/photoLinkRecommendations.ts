import type {
  DiaryEntry,
  Excursion,
  Note,
  PhotoLinkDomain,
  ScheduleItem,
  Spot,
  TripPhoto,
} from '../api/types';
import { formatDate } from './dateFormat';
import { haversineMeters } from './trackGeometry';

const GPS_SPOT_ON_METERS = 50;
const GPS_CLOSE_METERS = 250;
const GPS_NEAR_METERS = 1000;
const GPS_TOUR_NEAR_METERS = 350;
const METERS_PER_KM = 1000;
const ROUND_METERS_STEP = 10;
const MIN_NOTE_KEYWORD_LENGTH = 4;

const MAX_SCHEDULE_EXPAND_DAYS = 31;
const MAX_ENTITY_RECOMMENDATIONS = 8;
const MAX_PHOTO_RECOMMENDATIONS = 12;

const SCORE_GPS_CLOSE = 100;
const SCORE_GPS_NEAR = 65;
const SCORE_DATE_TRUSTED = 85;
const SCORE_DATE_TOUR_SPOT = 72;
const SCORE_DATE_UPLOAD = 40;
const SCORE_COMBO_BONUS = 35;
const SCORE_NOTE_TEXT = 50;
const SCORE_BULK_RATIO_WEIGHT = 30;

export interface PhotoEntityRecommendation {
  key: string;
  domain: PhotoLinkDomain;
  entityId: number;
  label: string;
  category?: string | null;
  reason: string;
  score: number;
  matchedPhotoCount: number;
}

export interface PhotoRecommendContext {
  dates?: string[];
  lat?: number | null;
  lng?: number | null;
}

export interface PhotoPickerRecommendation {
  photoId: number;
  score: number;
  reason: string;
}

export interface PhotoEntityRecommendationResult {
  all: PhotoEntityRecommendation[];
  byKey: Map<string, PhotoEntityRecommendation>;
  topPills: PhotoEntityRecommendation[];
}

export interface ComputePhotoEntityRecommendationsParams {
  photos: TripPhoto[];
  diaryEntries: DiaryEntry[];
  spots: Spot[];
  excursions: Excursion[];
  scheduleItems: ScheduleItem[];
  notes: Note[];
  currentUserId?: number;
}

interface PhotoSignalPoint {
  photoId: number;
  lat: number;
  lng: number;
  date: string;
}

interface PhotoSignals {
  totalPhotos: number;
  trustedDateCounts: Map<string, number>;
  uploadDateCounts: Map<string, number>;
  gpsPoints: PhotoSignalPoint[];
  searchTexts: string[];
  distinctDatesCount: number;
}

function hasValidCoords(lat: number | null | undefined, lng: number | null | undefined): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng)
  );
}

function formatApproxDistance(meters: number): string {
  if (meters < GPS_SPOT_ON_METERS) {
    return 'Direkt am Ort';
  }

  if (meters < METERS_PER_KM) {
    const rounded = Math.max(
      ROUND_METERS_STEP,
      Math.round(meters / ROUND_METERS_STEP) * ROUND_METERS_STEP
    );
    return `~${rounded} m`;
  }

  return `~${(meters / METERS_PER_KM).toFixed(1).replace('.', ',')} km`;
}

function buildPhotoSignals(photos: TripPhoto[]): PhotoSignals {
  const trustedDateCounts = new Map<string, number>();
  const uploadDateCounts = new Map<string, number>();
  const allDates = new Set<string>();
  const gpsPoints: PhotoSignalPoint[] = [];
  const searchTexts: string[] = [];

  for (const photo of photos) {
    const date = photo.effective_date;

    if (date) {
      allDates.add(date);
      const targetMap = photo.date_source === 'upload' ? uploadDateCounts : trustedDateCounts;
      targetMap.set(date, (targetMap.get(date) ?? 0) + 1);
    }

    if (hasValidCoords(photo.lat, photo.lng)) {
      gpsPoints.push({
        photoId: photo.id,
        lat: photo.lat as number,
        lng: photo.lng as number,
        date,
      });
    }

    const combinedText = [photo.location_name, photo.caption]
      .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
      .join(' ')
      .toLowerCase();

    if (combinedText) {
      searchTexts.push(combinedText);
    }
  }

  return {
    totalPhotos: photos.length,
    trustedDateCounts,
    uploadDateCounts,
    gpsPoints,
    searchTexts,
    distinctDatesCount: allDates.size,
  };
}

function matchDateCounts(
  dates: Iterable<string>,
  signals: PhotoSignals
): { trustedCount: number; uploadCount: number; firstMatchedDate: string | null } {
  let trustedCount = 0;
  let uploadCount = 0;
  let firstMatchedDate: string | null = null;
  const seen = new Set<string>();

  for (const date of dates) {
    if (!date || seen.has(date)) {
      continue;
    }

    seen.add(date);
    const trusted = signals.trustedDateCounts.get(date) ?? 0;
    const upload = signals.uploadDateCounts.get(date) ?? 0;

    if (trusted > 0 || upload > 0) {
      trustedCount += trusted;
      uploadCount += upload;

      if (!firstMatchedDate) {
        firstMatchedDate = date;
      }
    }
  }

  return { trustedCount, uploadCount, firstMatchedDate };
}

function matchGpsPoints(
  lat: number | null | undefined,
  lng: number | null | undefined,
  points: PhotoSignalPoint[],
  maxMeters: number
): { minDistance: number; matchedPhotoIds: Set<number> } {
  let minDistance = Infinity;
  const matchedPhotoIds = new Set<number>();

  if (!hasValidCoords(lat, lng)) {
    return { minDistance, matchedPhotoIds };
  }

  const target = { lat: lat as number, lng: lng as number };

  for (const point of points) {
    const distance = haversineMeters(target, point);

    if (distance <= maxMeters) {
      matchedPhotoIds.add(point.photoId);

      if (distance < minDistance) {
        minDistance = distance;
      }
    }
  }

  return { minDistance, matchedPhotoIds };
}

function dateLabel(matchedDate: string | null, signals: PhotoSignals): string {
  if (signals.distinctDatesCount > 1 && matchedDate) {
    return formatDate(matchedDate, { includeYear: false });
  }

  return 'Selber Tag';
}

function bulkBonus(matchedCount: number, totalPhotos: number): number {
  if (totalPhotos <= 1) {
    return 0;
  }

  return Math.round((Math.min(matchedCount, totalPhotos) / totalPhotos) * SCORE_BULK_RATIO_WEIGHT);
}

function scoreDiaryEntries(
  diaryEntries: DiaryEntry[],
  signals: PhotoSignals,
  currentUserId?: number
): PhotoEntityRecommendation[] {
  const results: PhotoEntityRecommendation[] = [];

  for (const entry of diaryEntries) {
    if (entry.is_draft && entry.author_id !== currentUserId) {
      continue;
    }

    const { trustedCount, uploadCount, firstMatchedDate } = matchDateCounts([entry.date], signals);
    const totalMatched = trustedCount + uploadCount;

    if (totalMatched === 0) {
      continue;
    }

    const baseScore = trustedCount > 0 ? SCORE_DATE_TRUSTED : SCORE_DATE_UPLOAD;
    const formattedDate = entry.date ? formatDate(entry.date, { includeYear: false }) : '';
    const rawTitle =
      entry.title?.trim() || (formattedDate ? `Eintrag vom ${formattedDate}` : 'Tagebucheintrag');
    const label = entry.is_draft ? `${rawTitle} (Entwurf)` : rawTitle;

    results.push({
      key: `diary:${entry.id}`,
      domain: 'diary',
      entityId: entry.id,
      label,
      reason: dateLabel(firstMatchedDate, signals),
      score: baseScore + bulkBonus(totalMatched, signals.totalPhotos),
      matchedPhotoCount: totalMatched,
    });
  }

  return results;
}

function scoreSpots(
  spots: Spot[],
  excursions: Excursion[],
  signals: PhotoSignals
): PhotoEntityRecommendation[] {
  const results: PhotoEntityRecommendation[] = [];
  const tourDatesBySpotId = new Map<number, string[]>();

  for (const excursion of excursions) {
    if (!excursion.date) {
      continue;
    }

    for (const spotId of excursion.spot_ids ?? []) {
      const list = tourDatesBySpotId.get(spotId) ?? [];
      list.push(excursion.date);
      tourDatesBySpotId.set(spotId, list);
    }
  }

  for (const spot of spots) {
    const gps = matchGpsPoints(spot.lat, spot.lng, signals.gpsPoints, GPS_NEAR_METERS);
    const explicitDates = (spot.dates ?? []).map((entry) => entry.date).filter(Boolean);
    const explicitMatch = matchDateCounts(explicitDates, signals);
    const tourMatch = matchDateCounts(tourDatesBySpotId.get(spot.id) ?? [], signals);

    const hasGps = gps.matchedPhotoIds.size > 0;
    const hasExplicitDate = explicitMatch.trustedCount + explicitMatch.uploadCount > 0;
    const hasTourDate = !hasExplicitDate && tourMatch.trustedCount + tourMatch.uploadCount > 0;

    if (!hasGps && !hasExplicitDate && !hasTourDate) {
      continue;
    }

    const activeDateMatch = hasExplicitDate ? explicitMatch : tourMatch;
    const matchedDateCount = activeDateMatch.trustedCount + activeDateMatch.uploadCount;
    const matchedPhotoCount = Math.max(gps.matchedPhotoIds.size, matchedDateCount);

    let score = 0;
    let reason = '';

    if (hasGps) {
      score += gps.minDistance <= GPS_CLOSE_METERS ? SCORE_GPS_CLOSE : SCORE_GPS_NEAR;
    }

    if (hasExplicitDate) {
      score += explicitMatch.trustedCount > 0 ? SCORE_DATE_TRUSTED : SCORE_DATE_UPLOAD;
    } else if (hasTourDate) {
      score += tourMatch.trustedCount > 0 ? SCORE_DATE_TOUR_SPOT : SCORE_DATE_UPLOAD;
    }

    if (hasGps && (hasExplicitDate || hasTourDate)) {
      score += SCORE_COMBO_BONUS;
      reason = `${formatApproxDistance(gps.minDistance)} · ${dateLabel(activeDateMatch.firstMatchedDate, signals)}`;
    } else if (hasGps) {
      reason = formatApproxDistance(gps.minDistance);
    } else if (hasExplicitDate) {
      reason = dateLabel(explicitMatch.firstMatchedDate, signals);
    } else {
      reason = 'Tour am selben Tag';
    }

    results.push({
      key: `spots:${spot.id}`,
      domain: 'spots',
      entityId: spot.id,
      label: spot.title,
      category: spot.category,
      reason,
      score: score + bulkBonus(matchedPhotoCount, signals.totalPhotos),
      matchedPhotoCount,
    });
  }

  return results;
}

function scoreExcursions(
  excursions: Excursion[],
  spotsById: Map<number, Spot>,
  signals: PhotoSignals
): PhotoEntityRecommendation[] {
  const results: PhotoEntityRecommendation[] = [];

  for (const excursion of excursions) {
    const dateMatch = excursion.date
      ? matchDateCounts([excursion.date], signals)
      : { trustedCount: 0, uploadCount: 0, firstMatchedDate: null };
    const matchedDateCount = dateMatch.trustedCount + dateMatch.uploadCount;

    const routePhotoIds = new Set<number>();

    for (const spotId of excursion.spot_ids ?? []) {
      const spot = spotsById.get(spotId);
      const gps = matchGpsPoints(spot?.lat, spot?.lng, signals.gpsPoints, GPS_TOUR_NEAR_METERS);

      for (const photoId of gps.matchedPhotoIds) {
        routePhotoIds.add(photoId);
      }
    }

    const hasDate = matchedDateCount > 0;
    const hasRouteGps = routePhotoIds.size > 0;

    if (!hasDate && !hasRouteGps) {
      continue;
    }

    const matchedPhotoCount = Math.max(matchedDateCount, routePhotoIds.size);
    let score = 0;
    let reason = '';

    if (hasDate) {
      score += dateMatch.trustedCount > 0 ? SCORE_DATE_TRUSTED : SCORE_DATE_UPLOAD;
    }

    if (hasRouteGps) {
      score += SCORE_GPS_NEAR;
    }

    if (hasDate && hasRouteGps) {
      score += SCORE_COMBO_BONUS;
      reason = 'Ort & Tag';
    } else if (hasRouteGps) {
      reason = 'Ort auf Route';
    } else {
      reason = dateLabel(dateMatch.firstMatchedDate, signals);
    }

    results.push({
      key: `ideas:${excursion.id}`,
      domain: 'ideas',
      entityId: excursion.id,
      label: excursion.title,
      reason,
      score: score + bulkBonus(matchedPhotoCount, signals.totalPhotos),
      matchedPhotoCount,
    });
  }

  return results;
}

export function expandDateRange(startDate: string, endDate?: string | null): string[] {
  if (!startDate) {
    return [];
  }

  if (!endDate || endDate <= startDate) {
    return [startDate];
  }

  const dates: string[] = [];
  const cursor = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);

  if (Number.isNaN(cursor.getTime()) || Number.isNaN(end.getTime())) {
    return [startDate];
  }

  while (cursor <= end && dates.length < MAX_SCHEDULE_EXPAND_DAYS) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return dates;
}

function scoreScheduleItems(
  scheduleItems: ScheduleItem[],
  spotsById: Map<number, Spot>,
  signals: PhotoSignals
): PhotoEntityRecommendation[] {
  const results: PhotoEntityRecommendation[] = [];

  for (const item of scheduleItems) {
    const dates = expandDateRange(item.date, item.end_date);
    const dateMatch = matchDateCounts(dates, signals);
    const matchedDateCount = dateMatch.trustedCount + dateMatch.uploadCount;

    const linkedSpot = item.spot_id != null ? spotsById.get(item.spot_id) : undefined;
    const lat = hasValidCoords(item.lat, item.lng) ? item.lat : linkedSpot?.lat;
    const lng = hasValidCoords(item.lat, item.lng) ? item.lng : linkedSpot?.lng;
    const gps = matchGpsPoints(lat, lng, signals.gpsPoints, GPS_NEAR_METERS);

    const hasDate = matchedDateCount > 0;
    const hasGps = gps.matchedPhotoIds.size > 0;

    if (!hasDate && !hasGps) {
      continue;
    }

    const matchedPhotoCount = Math.max(matchedDateCount, gps.matchedPhotoIds.size);
    let score = 0;
    let reason = '';

    if (hasGps) {
      score += gps.minDistance <= GPS_CLOSE_METERS ? SCORE_GPS_CLOSE : SCORE_GPS_NEAR;
    }

    if (hasDate) {
      score += dateMatch.trustedCount > 0 ? SCORE_DATE_TRUSTED : SCORE_DATE_UPLOAD;
    }

    if (hasGps && hasDate) {
      score += SCORE_COMBO_BONUS;
      reason = 'Ort & Tag';
    } else if (hasGps) {
      reason = formatApproxDistance(gps.minDistance);
    } else {
      reason = dateLabel(dateMatch.firstMatchedDate, signals);
    }

    results.push({
      key: `schedule:${item.id}`,
      domain: 'schedule',
      entityId: item.id,
      label: item.title,
      reason,
      score: score + bulkBonus(matchedPhotoCount, signals.totalPhotos),
      matchedPhotoCount,
    });
  }

  return results;
}

function scoreNotes(
  notes: Note[],
  signals: PhotoSignals,
  currentUserId?: number
): PhotoEntityRecommendation[] {
  if (signals.searchTexts.length === 0) {
    return [];
  }

  const results: PhotoEntityRecommendation[] = [];

  for (const note of notes) {
    if (note.is_draft === 1 && note.created_by !== currentUserId) {
      continue;
    }

    const keywords: string[] = [];
    const normalizedTitle = note.title?.trim().toLowerCase() ?? '';

    if (normalizedTitle.length >= MIN_NOTE_KEYWORD_LENGTH) {
      keywords.push(normalizedTitle);
    }

    for (const tag of note.tags ?? []) {
      const normalizedTag = tag.trim().toLowerCase();

      if (normalizedTag.length >= MIN_NOTE_KEYWORD_LENGTH) {
        keywords.push(normalizedTag);
      }
    }

    if (keywords.length === 0) {
      continue;
    }

    const matchedCount = signals.searchTexts.filter((text) =>
      keywords.some((keyword) => text.includes(keyword))
    ).length;

    if (matchedCount === 0) {
      continue;
    }

    const rawTitle = note.title?.trim() || 'Ohne Titel';
    const label = note.is_draft === 1 ? `${rawTitle} (Entwurf)` : rawTitle;

    results.push({
      key: `notes:${note.id}`,
      domain: 'notes',
      entityId: note.id,
      label,
      reason: 'Passendes Thema',
      score: SCORE_NOTE_TEXT + bulkBonus(matchedCount, signals.totalPhotos),
      matchedPhotoCount: matchedCount,
    });
  }

  return results;
}

export function computePhotoEntityRecommendations(
  params: ComputePhotoEntityRecommendationsParams
): PhotoEntityRecommendationResult {
  if (params.photos.length === 0) {
    return { all: [], byKey: new Map(), topPills: [] };
  }

  const signals = buildPhotoSignals(params.photos);
  const spotsById = new Map(params.spots.map((spot) => [spot.id, spot]));

  const all = [
    ...scoreSpots(params.spots, params.excursions, signals),
    ...scoreDiaryEntries(params.diaryEntries, signals, params.currentUserId),
    ...scoreExcursions(params.excursions, spotsById, signals),
    ...scoreScheduleItems(params.scheduleItems, spotsById, signals),
    ...scoreNotes(params.notes, signals, params.currentUserId),
  ].sort((left, right) => {
    if (right.score !== left.score) {
      return right.score - left.score;
    }

    if (right.matchedPhotoCount !== left.matchedPhotoCount) {
      return right.matchedPhotoCount - left.matchedPhotoCount;
    }

    return left.label.localeCompare(right.label, 'de');
  });

  const byKey = new Map<string, PhotoEntityRecommendation>();

  for (const recommendation of all) {
    byKey.set(recommendation.key, recommendation);
  }

  return {
    all,
    byKey,
    topPills: all.slice(0, MAX_ENTITY_RECOMMENDATIONS),
  };
}

export function computeRecommendedPhotos(
  photos: TripPhoto[],
  context?: PhotoRecommendContext
): Map<number, PhotoPickerRecommendation> {
  const result = new Map<number, PhotoPickerRecommendation>();

  if (!context) {
    return result;
  }

  const dateSet = new Set((context.dates ?? []).filter(Boolean));
  const hasContextCoords = hasValidCoords(context.lat, context.lng);

  if (dateSet.size === 0 && !hasContextCoords) {
    return result;
  }

  const contextCoords = hasContextCoords
    ? { lat: context.lat as number, lng: context.lng as number }
    : null;
  const candidates: PhotoPickerRecommendation[] = [];

  for (const photo of photos) {
    const hasDateMatch = dateSet.has(photo.effective_date);
    const distance =
      contextCoords && hasValidCoords(photo.lat, photo.lng)
        ? haversineMeters(contextCoords, { lat: photo.lat as number, lng: photo.lng as number })
        : Infinity;
    const hasGpsMatch = distance <= GPS_NEAR_METERS;

    if (!hasDateMatch && !hasGpsMatch) {
      continue;
    }

    let score = 0;
    let reason = '';

    if (hasGpsMatch) {
      score += distance <= GPS_CLOSE_METERS ? SCORE_GPS_CLOSE : SCORE_GPS_NEAR;
    }

    if (hasDateMatch) {
      score += photo.date_source === 'upload' ? SCORE_DATE_UPLOAD : SCORE_DATE_TRUSTED;
    }

    if (hasGpsMatch && hasDateMatch) {
      score += SCORE_COMBO_BONUS;
      reason = 'Ort & Tag';
    } else if (hasGpsMatch) {
      reason = formatApproxDistance(distance);
    } else {
      reason = 'Selber Tag';
    }

    candidates.push({ photoId: photo.id, score, reason });
  }

  candidates.sort((left, right) => right.score - left.score);

  for (const candidate of candidates.slice(0, MAX_PHOTO_RECOMMENDATIONS)) {
    result.set(candidate.photoId, candidate);
  }

  return result;
}
