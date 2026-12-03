import type { Excursion } from '../api/types';
import type { ExcursionStation } from './excursionStations';
import { isHomeCategory, isLogisticsSpotCategory } from './spotCategory';
import { haversineMeters } from './trackGeometry';

const MIN_ROUNDTRIP_STATIONS = 3;
const ROUNDTRIP_PROXIMITY_METERS = 250;
const ROUNDTRIP_OUTLIER_RATIO = 1.5;

const LOGISTICS_CATEGORY_PENALTY = -50;
const HOME_SPOT_PENALTY = -30;

const HUB_MIN_TOUR_COUNT = 2;
const HUB_BASE_PENALTY = -45;
const HUB_PER_EXTRA_TOUR_PENALTY = 5;
const HUB_MAX_EXTRA_PENALTY = 20;

const TITLE_MATCH_BONUS = 35;
const MIN_TITLE_TOKEN_LENGTH = 3;
const MIN_COMPOUND_TOKEN_LENGTH = 5;

const GEOMETRY_MAX_BONUS = 20;
const PHOTO_BONUS = 8;

const TOUR_TITLE_STOPWORDS = new Set([
  'der',
  'die',
  'das',
  'den',
  'dem',
  'des',
  'ein',
  'eine',
  'einen',
  'einem',
  'einer',
  'und',
  'oder',
  'mit',
  'von',
  'vom',
  'zum',
  'zur',
  'bei',
  'beim',
  'nach',
  'aus',
  'auf',
  'über',
  'unter',
  'durch',
  'für',
  'bis',
  'ins',
  'ans',
  'tour',
  'ausflug',
  'wanderung',
  'spaziergang',
  'waldausflug',
  'waldspaziergang',
  'rundgang',
  'rundweg',
  'tagesausflug',
  'trip',
  'the',
  'and',
  'for',
  'from',
  'tag',
  'route',
  'fahrt',
  'reise',
  'anreise',
  'abreise',
  'weiterreise',
  'nord',
  'süd',
  'südl',
  'ost',
  'west',
  'teil',
  'weg',
  'parkplatz',
  'bahnhof',
  'hotel',
  'unterkunft',
  'zuhause',
]);

interface StationCandidate {
  station: ExcursionStation;
  firstIndex: number;
  lastIndex: number;
  indices: number[];
}

interface ScoredCandidate {
  station: ExcursionStation;
  firstIndex: number;
  score: number;
}

export interface OrderExcursionCoverStationsOptions {
  excursion: Pick<Excursion, 'title'>;
  stations: ReadonlyArray<ExcursionStation>;
  spotTourFrequency?: ReadonlyMap<number, number>;
}

/**
 * Zählt pro Spot-ID, in wie vielen verschiedenen Touren der Reise sie vorkommt.
 * Mehrfachbesuche innerhalb derselben Tour (z. B. Rundtour Start = Ende) werden nur einfach gezählt.
 */
export function buildSpotTourFrequency(
  excursions: ReadonlyArray<Pick<Excursion, 'spot_ids'>>
): Map<number, number> {
  const frequency = new Map<number, number>();

  for (const excursion of excursions) {
    const uniqueIds = new Set(excursion.spot_ids);

    for (const spotId of uniqueIds) {
      frequency.set(spotId, (frequency.get(spotId) ?? 0) + 1);
    }
  }

  return frequency;
}

function hasCoordinates(
  station: ExcursionStation
): station is ExcursionStation & { lat: number; lng: number } {
  return Number.isFinite(station.lat) && Number.isFinite(station.lng);
}

function detectRoundtrip(stations: ReadonlyArray<ExcursionStation>): boolean {
  if (stations.length < MIN_ROUNDTRIP_STATIONS) {
    return false;
  }

  const first = stations[0];
  const last = stations[stations.length - 1];

  if (first.key === last.key) {
    return true;
  }

  if (!hasCoordinates(first) || !hasCoordinates(last)) {
    return false;
  }

  const endDistance = haversineMeters(
    { lat: first.lat, lng: first.lng },
    { lat: last.lat, lng: last.lng }
  );

  if (endDistance > ROUNDTRIP_PROXIMITY_METERS) {
    return false;
  }

  let maxIntermediateDistance = 0;

  for (const intermediate of stations.slice(1, -1)) {
    if (!hasCoordinates(intermediate)) {
      continue;
    }

    const distance = haversineMeters(
      { lat: first.lat, lng: first.lng },
      { lat: intermediate.lat, lng: intermediate.lng }
    );

    if (distance > maxIntermediateDistance) {
      maxIntermediateDistance = distance;
    }
  }

  return maxIntermediateDistance > endDistance * ROUNDTRIP_OUTLIER_RATIO;
}

function buildCandidates(stations: ReadonlyArray<ExcursionStation>): StationCandidate[] {
  const byKey = new Map<string, StationCandidate>();

  for (let i = 0; i < stations.length; i++) {
    const station = stations[i];
    const existing = byKey.get(station.key);

    if (existing) {
      existing.lastIndex = i;
      existing.indices.push(i);
    } else {
      byKey.set(station.key, {
        station,
        firstIndex: i,
        lastIndex: i,
        indices: [i],
      });
    }
  }

  return Array.from(byKey.values());
}

function extractSignificantTokens(text: string): string[] {
  const rawTokens = text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

  return rawTokens.filter(
    (token) => token.length >= MIN_TITLE_TOKEN_LENGTH && !TOUR_TITLE_STOPWORDS.has(token)
  );
}

function matchesTourTitle(tourTitle: string, stationTitle: string): boolean {
  const tourTokens = extractSignificantTokens(tourTitle);
  const stationTokens = extractSignificantTokens(stationTitle);

  if (!tourTokens.length || !stationTokens.length) {
    return false;
  }

  const tourTokenSet = new Set(tourTokens);

  for (const stationToken of stationTokens) {
    if (tourTokenSet.has(stationToken)) {
      return true;
    }

    if (stationToken.length < MIN_COMPOUND_TOKEN_LENGTH) {
      continue;
    }

    for (const tourToken of tourTokens) {
      if (tourToken.length < MIN_COMPOUND_TOKEN_LENGTH) {
        continue;
      }

      if (tourToken.includes(stationToken) || stationToken.includes(tourToken)) {
        return true;
      }
    }
  }

  return false;
}

function computeHubPenalty(
  station: ExcursionStation,
  spotTourFrequency?: ReadonlyMap<number, number>
): number {
  if (station.kind !== 'spot' || !spotTourFrequency) {
    return 0;
  }

  const tourCount = spotTourFrequency.get(station.id) ?? 0;

  if (tourCount < HUB_MIN_TOUR_COUNT) {
    return 0;
  }

  const extraPenalty = Math.min(
    HUB_MAX_EXTRA_PENALTY,
    (tourCount - HUB_MIN_TOUR_COUNT) * HUB_PER_EXTRA_TOUR_PENALTY
  );
  return HUB_BASE_PENALTY - extraPenalty;
}

function computeGeometryBonus(
  candidate: StationCandidate,
  stations: ReadonlyArray<ExcursionStation>,
  isRoundtrip: boolean,
  maxDistanceMeters: number
): number {
  const first = stations[0];

  if (!isRoundtrip) {
    return Math.round((candidate.lastIndex / (stations.length - 1)) * GEOMETRY_MAX_BONUS);
  }

  if (candidate.station.key === first.key) {
    return 0;
  }

  if (maxDistanceMeters > 0 && hasCoordinates(first) && hasCoordinates(candidate.station)) {
    const distanceToFirst = haversineMeters(
      { lat: first.lat, lng: first.lng },
      { lat: candidate.station.lat, lng: candidate.station.lng }
    );
    return Math.round((distanceToFirst / maxDistanceMeters) * GEOMETRY_MAX_BONUS);
  }

  const mid = (stations.length - 1) / 2;

  if (mid <= 0) {
    return 0;
  }

  const minDistFromMid = Math.min(...candidate.indices.map((idx) => Math.abs(idx - mid)));
  const centrality = Math.max(0, 1 - minDistFromMid / mid);
  return Math.round(centrality * GEOMETRY_MAX_BONUS);
}

function scoreAndOrderExcursionStations(
  options: OrderExcursionCoverStationsOptions,
  includePhotoBonus: boolean
): ExcursionStation[] {
  const { excursion, stations, spotTourFrequency } = options;

  if (stations.length <= 1) {
    return [...stations];
  }

  const isRoundtrip = detectRoundtrip(stations);
  const candidates = buildCandidates(stations);

  if (candidates.length <= 1) {
    return candidates.map((candidate) => candidate.station);
  }

  const first = stations[0];
  let maxDistanceMeters = 0;

  if (isRoundtrip && hasCoordinates(first)) {
    for (const candidate of candidates) {
      if (candidate.station.key === first.key || !hasCoordinates(candidate.station)) {
        continue;
      }

      const distance = haversineMeters(
        { lat: first.lat, lng: first.lng },
        { lat: candidate.station.lat, lng: candidate.station.lng }
      );

      if (distance > maxDistanceMeters) {
        maxDistanceMeters = distance;
      }
    }
  }

  const scored: ScoredCandidate[] = candidates.map((candidate) => {
    const { station } = candidate;
    let score = 0;

    const isHomeSpot = Boolean(station.isHome) || isHomeCategory(station.category);

    if (
      isHomeSpot ||
      isLogisticsSpotCategory(station.category) ||
      station.kind === 'travel-from' ||
      station.kind === 'travel-to'
    ) {
      score += LOGISTICS_CATEGORY_PENALTY;
    }

    if (isHomeSpot) {
      score += HOME_SPOT_PENALTY;
    }

    score += computeHubPenalty(station, spotTourFrequency);

    if (matchesTourTitle(excursion.title, station.title)) {
      score += TITLE_MATCH_BONUS;
    }

    score += computeGeometryBonus(candidate, stations, isRoundtrip, maxDistanceMeters);

    if (includePhotoBonus && station.imageUrl) {
      score += PHOTO_BONUS;
    }

    return {
      station,
      firstIndex: candidate.firstIndex,
      score,
    };
  });

  scored.sort((left, right) => {
    if (right.score !== left.score) {
      return right.score - left.score;
    }

    return left.firstIndex - right.firstIndex;
  });

  return scored.map((entry) => entry.station);
}

/**
 * Sortiert die Stationen einer Tour für den Polaroid-Vorschau-Stapel so, dass das
 * wahrscheinlichste Ausflugsziel ganz oben liegt (Index 0) und wiederkehrende Start-/Logistik-Spots
 * nach hinten rücken. Doppelte Stationen (z. B. Start = Ende bei Rundtouren) werden dedupliziert.
 */
export function orderExcursionCoverStations(
  options: OrderExcursionCoverStationsOptions
): ExcursionStation[] {
  return scoreAndOrderExcursionStations(options, true);
}

/**
 * Sortiert die Stationen einer Tour nach dem wahrscheinlichsten Hauptziel für Wetterdaten
 * (identische Heuristik wie `orderExcursionCoverStations`, jedoch ohne Foto-Bonus).
 */
export function orderExcursionDestinationStations(
  options: OrderExcursionCoverStationsOptions
): ExcursionStation[] {
  return scoreAndOrderExcursionStations(options, false);
}
