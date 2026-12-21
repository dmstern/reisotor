import { reverseGeocode, type ReverseGeocodeResult } from './places.js';

export interface TrackPointLike {
  lat: number;
  lng: number;
  recorded_at: string;
  altitude?: number | null;
}

export type MovementType = 'walk' | 'hike' | 'bike' | 'drive' | 'stationary' | 'generic';

export interface ExtractedPlace {
  label: string;
  kind: 'poi' | 'nature' | 'district' | 'city' | 'region';
}

export interface GenerateTrackTitleOptions {
  startedAt: string;
  endedAt?: string | null;
  points?: TrackPointLike[];
  reverseGeocodeFn?: (options: {
    lat: number;
    lng: number;
    lang?: string;
  }) => Promise<ReverseGeocodeResult | null>;
}

const GERMAN_WEEKDAYS = [
  'Sonntag',
  'Montag',
  'Dienstag',
  'Mittwoch',
  'Donnerstag',
  'Freitag',
  'Samstag',
] as const;

/**
 * Luftlinien-Distanz zweier Koordinaten in Metern (Haversine-Formel).
 */
export function haversineMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const EARTH_RADIUS_METERS = 6_371_000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(h));
}

/**
 * Ermittelt relevante Metriken für einen Track (Gesamtdistanz, Luftlinie Start-Ziel, Dauer, Höhenmeter, Tempo).
 */
export function calculateTrackMetrics(
  points: TrackPointLike[],
  startedAt: string,
  endedAt?: string | null
): {
  totalDistanceMeters: number;
  straightLineMeters: number;
  durationMs: number;
  elevationGain: number;
  speedKmh: number | null;
} {
  if (!points || points.length === 0) {
    return {
      totalDistanceMeters: 0,
      straightLineMeters: 0,
      durationMs: 0,
      elevationGain: 0,
      speedKmh: null,
    };
  }

  let totalDistanceMeters = 0;
  let elevationGain = 0;

  for (let i = 1; i < points.length; i++) {
    totalDistanceMeters += haversineMeters(points[i - 1], points[i]);
    const altDiff = (points[i].altitude ?? 0) - (points[i - 1].altitude ?? 0);

    if (altDiff > 0 && points[i].altitude != null && points[i - 1].altitude != null) {
      elevationGain += altDiff;
    }
  }

  const startPt = points[0];
  const endPt = points[points.length - 1];
  const straightLineMeters = haversineMeters(startPt, endPt);

  let durationMs = 0;

  if (endedAt) {
    durationMs = Math.max(0, new Date(endedAt).getTime() - new Date(startedAt).getTime());
  } else if (points.length >= 2) {
    durationMs = Math.max(
      0,
      new Date(endPt.recorded_at).getTime() - new Date(startPt.recorded_at).getTime()
    );
  }

  let speedKmh: number | null = null;

  if (totalDistanceMeters > 0 && durationMs > 0) {
    const MS_PER_HOUR = 3_600_000;
    speedKmh = totalDistanceMeters / 1000 / (durationMs / MS_PER_HOUR);
  }

  return {
    totalDistanceMeters,
    straightLineMeters,
    durationMs,
    elevationGain,
    speedKmh,
  };
}

/**
 * Schätzt die Fortbewegungsart anhand von Durchschnittsgeschwindigkeit, Distanz und Höhenmetern.
 */
const STATIONARY_MIN_DISTANCE_M = 40;
const STATIONARY_MIN_DURATION_MS = 30_000;
const WALK_MAX_SPEED_KMH = 7.5;
const HIKE_MIN_DISTANCE_M = 4500;
const HIKE_MIN_ELEVATION_GAIN_M = 120;
const HIKE_MIN_DURATION_MINUTES = 45;
const HIKE_DURATION_MIN_DISTANCE_M = 3000;
const BIKE_MAX_SPEED_KMH = 28;
const MORNING_START_HOUR = 5;
const MIDDAY_START_HOUR = 11;
const AFTERNOON_START_HOUR = 14;
const EVENING_START_HOUR = 18;
const NIGHT_START_HOUR = 22;
const SATURDAY_WEEKDAY_INDEX = 6;
const LOOP_MAX_STRAIGHT_LINE_M = 350;
const LOOP_MIN_TOTAL_DISTANCE_M = 500;
const LOOP_STRAIGHT_LINE_RATIO = 0.28;

export function inferMovementType(
  speedKmh: number | null,
  distanceMeters: number,
  durationMs: number,
  elevationGain = 0
): MovementType {
  if (
    speedKmh == null ||
    distanceMeters < STATIONARY_MIN_DISTANCE_M ||
    durationMs < STATIONARY_MIN_DURATION_MS
  ) {
    return 'stationary';
  }

  if (speedKmh < WALK_MAX_SPEED_KMH) {
    // Wandern: Bei spürbarer Strecke (> 4.5 km) oder signifikanten Höhenmetern (> 120m)
    if (
      distanceMeters >= HIKE_MIN_DISTANCE_M ||
      elevationGain >= HIKE_MIN_ELEVATION_GAIN_M ||
      (durationMs >= HIKE_MIN_DURATION_MINUTES * 60 * 1000 &&
        distanceMeters >= HIKE_DURATION_MIN_DISTANCE_M)
    ) {
      return 'hike';
    }

    return 'walk';
  }

  if (speedKmh < BIKE_MAX_SPEED_KMH) {
    return 'bike';
  }

  return 'drive';
}

const NATURE_OR_SIGHT_TOURISM_VALUES = new Set([
  'attraction',
  'viewpoint',
  'theme_park',
  'zoo',
  'aquarium',
  'museum',
]);

const NATURE_OR_SIGHT_HISTORIC_VALUES = new Set([
  'castle',
  'monument',
  'memorial',
  'ruins',
  'archaeological_site',
]);

const NATURE_OR_SIGHT_CATEGORIES = new Set([
  'Sehenswürdigkeit',
  'Ausflugsziel',
  'Park & Garten',
  'Natur',
]);

const EXCLUDED_NAME_OSM_KEYS = new Set(['amenity', 'shop', 'highway', 'building']);

function isNatureOrSightPlace(
  geo: ReverseGeocodeResult,
  osmKey: string,
  osmValue: string
): boolean {
  if (osmKey === 'leisure' || osmKey === 'natural') {
    return true;
  }

  if (osmKey === 'tourism' && NATURE_OR_SIGHT_TOURISM_VALUES.has(osmValue)) {
    return true;
  }

  if (osmKey === 'historic' && NATURE_OR_SIGHT_HISTORIC_VALUES.has(osmValue)) {
    return true;
  }

  return Boolean(geo.category && NATURE_OR_SIGHT_CATEGORIES.has(geo.category));
}

/**
 * Filtert irrelevante Details (wie spezifische Restaurant-Namen, Geschäfte oder Hausnummern) heraus
 * und extrahiert den passendsten geographischen Begriff (POI/Park/Natur, Stadtteil, Ort, Stadt).
 */
export function extractPlaceLabel(geo: ReverseGeocodeResult | null): ExtractedPlace | null {
  if (!geo) {
    return null;
  }

  const osmKey = geo.osmKey || '';
  const osmValue = geo.osmValue || '';
  const name = geo.name?.trim();

  // 1. Natur / Parks / Sehenswürdigkeiten / markante Ausflugsziele bevorzugen
  if (isNatureOrSightPlace(geo, osmKey, osmValue) && name && name !== 'Unbekannter Ort') {
    return { label: name, kind: osmKey === 'natural' || osmKey === 'leisure' ? 'nature' : 'poi' };
  }

  // 2. Stadtteil / Bezirk (z. B. "Kreuzberg", "Belém", "Altona")
  if (geo.district?.trim()) {
    return { label: geo.district.trim(), kind: 'district' };
  }

  // 3. Ortsteil / Gemeinde (z. B. "Trebbin")
  if (geo.locality?.trim()) {
    return { label: geo.locality.trim(), kind: 'city' };
  }

  // 4. Stadt / Gemeinde (z. B. "Berlin", "Hamburg", "Potsdam", "Lisboa")
  if (geo.city?.trim()) {
    return { label: geo.city.trim(), kind: 'city' };
  }

  // 5. Name nutzen, sofern es keine reine Wohnstraße mit Hausnummer oder Gewerbe ist
  if (
    !EXCLUDED_NAME_OSM_KEYS.has(osmKey) &&
    name &&
    name !== 'Unbekannter Ort' &&
    !/\d+/.test(name)
  ) {
    return { label: name, kind: 'poi' };
  }

  // 6. Bundesland / Region als letzter Fallback
  if (geo.state?.trim()) {
    return { label: geo.state.trim(), kind: 'region' };
  }

  return null;
}

/**
 * Formatiert den Ort mit einer idiomatischen deutschen Präposition (z. B. "durch den Plänterwald", "in Kreuzberg").
 */
export function formatPrepositionAndPlace(place: ExtractedPlace): string {
  const name = place.label.trim();
  const lower = name.toLowerCase();

  // Falls der Name bereits eine Präposition enthält (z. B. "Am Wannsee", "Im Tiergarten")
  if (/^(in|am|im|auf|durch|um|beim?|zur?)\b/i.test(name)) {
    return name;
  }

  // Städte, Stadtteile, Regionen -> immer "in [Name]" (z. B. "in Kreuzberg", "in Heidelberg", "in Berlin")
  if (place.kind === 'district' || place.kind === 'city' || place.kind === 'region') {
    return `in ${name}`;
  }

  // Wälder, Parks, Gärten, Forste -> "durch den [Name]"
  if (
    lower.endsWith('wald') ||
    lower.endsWith('park') ||
    lower.endsWith('garten') ||
    lower.endsWith('hain') ||
    lower.endsWith('forst')
  ) {
    return `durch den ${name}`;
  }

  // Seen, Teiche -> "um den [Name]"
  if (
    lower.endsWith('see') ||
    lower.endsWith('teich') ||
    lower.endsWith('weiher') ||
    lower.endsWith('talsperre')
  ) {
    return `um den ${name}`;
  }

  // Berge, Gipfel, Hügel -> "am [Name]"
  if (
    lower.endsWith('berg') ||
    lower.endsWith('spitze') ||
    lower.endsWith('gipfel') ||
    lower.endsWith('hügel')
  ) {
    return `am ${name}`;
  }

  // Inseln -> "auf der [Name]"
  if (lower.endsWith('insel')) {
    return `auf der ${name}`;
  }

  // Bekannte Bauwerke / Sehenswürdigkeiten -> "bei [Name]"
  if (place.kind === 'poi' || place.kind === 'nature') {
    return `bei ${name}`;
  }

  // Städte, Stadtteile, Regionen -> "in [Name]"
  return `in ${name}`;
}

type TimeOfDay = 'morning' | 'midday' | 'afternoon' | 'evening' | 'night';

type TimeTitleSpec = string | (Partial<Record<TimeOfDay, string>> & { default: string });

const SUNDAY_TITLES: Record<MovementType, TimeTitleSpec> = {
  hike: 'Sonntagswanderung',
  bike: { morning: 'Morgendliche Sonntags-Radtour', default: 'Sonntags-Radtour' },
  drive: 'Sonntagsfahrt',
  stationary: 'Sonntags-Stopp',
  walk: {
    morning: 'Sonntagsspaziergang',
    midday: 'Sonntagsrunde',
    evening: 'Abendlicher Sonntagsspaziergang',
    night: 'Nächtlicher Sonntagsspaziergang',
    default: 'Sonntagsspaziergang',
  },
  generic: {
    morning: 'Morgendliche Sonntagsrunde',
    midday: 'Sonntagsrunde',
    afternoon: 'Sonntagstour',
    evening: 'Sonntagabend-Runde',
    default: 'Nächtliche Sonntagsrunde',
  },
};

const SATURDAY_TITLES: Record<MovementType, TimeTitleSpec> = {
  hike: 'Samstagswanderung',
  bike: { morning: 'Morgendliche Samstags-Radtour', default: 'Samstags-Radtour' },
  drive: 'Samstagsfahrt',
  stationary: 'Samstags-Stopp',
  walk: {
    evening: 'Abendlicher Samstagsspaziergang',
    default: 'Samstagsspaziergang',
  },
  generic: {
    morning: 'Morgendliche Samstagsrunde',
    afternoon: 'Wochenend-Ausflug',
    evening: 'Samstagabend-Runde',
    default: 'Samstagsrunde',
  },
};

const WEEKDAY_TITLE_PREFIXES: Record<MovementType, TimeTitleSpec> = {
  hike: 'Wanderung',
  bike: {
    morning: 'Morgendliche Radtour',
    midday: 'Mittags-Radtour',
    afternoon: 'Nachmittags-Radtour',
    evening: 'Feierabend-Radtour',
    night: 'Nächtliche Radtour',
    default: 'Radtour',
  },
  drive: {
    morning: 'Morgendliche Fahrt',
    evening: 'Abendfahrt',
    default: 'Fahrt',
  },
  stationary: 'Kurzer Stopp',
  walk: {
    morning: 'Morgenspaziergang',
    midday: 'Mittagsspaziergang',
    afternoon: 'Nachmittagsspaziergang',
    evening: 'Abendspaziergang',
    night: 'Nächtlicher Spaziergang',
    default: 'Spaziergang',
  },
  generic: {
    morning: 'Morgendliche Tour',
    midday: 'Mittagsrunde',
    afternoon: 'Nachmittagstour',
    evening: 'Feierabendrunde',
    default: 'Nachttour',
  },
};

function getTimeOfDay(hour: number): TimeOfDay {
  if (hour >= MORNING_START_HOUR && hour < MIDDAY_START_HOUR) {
    return 'morning';
  }

  if (hour >= MIDDAY_START_HOUR && hour < AFTERNOON_START_HOUR) {
    return 'midday';
  }

  if (hour >= AFTERNOON_START_HOUR && hour < EVENING_START_HOUR) {
    return 'afternoon';
  }

  if (hour >= EVENING_START_HOUR && hour < NIGHT_START_HOUR) {
    return 'evening';
  }

  return 'night';
}

function resolveTimeTitle(spec: TimeTitleSpec, timeOfDay: TimeOfDay): string {
  if (typeof spec === 'string') {
    return spec;
  }

  return spec[timeOfDay] ?? spec.default;
}

/**
 * Erzeugt einen charmanten, abwechslungsreichen Zeit- und Wochentagstitel, wenn kein Standort
 * auf der Karte ermittelt werden kann.
 */
export function formatTimeBasedTrackTitle(
  dateInput: Date | string | number,
  movement: MovementType = 'generic'
): string {
  const date = new Date(dateInput);

  if (isNaN(date.getTime())) {
    return 'Aufzeichnung';
  }

  const dayIndex = date.getDay();
  const timeOfDay = getTimeOfDay(date.getHours());

  if (dayIndex === 0) {
    return resolveTimeTitle(SUNDAY_TITLES[movement], timeOfDay);
  }

  if (dayIndex === SATURDAY_WEEKDAY_INDEX) {
    return resolveTimeTitle(SATURDAY_TITLES[movement], timeOfDay);
  }

  const prefix = resolveTimeTitle(WEEKDAY_TITLE_PREFIXES[movement], timeOfDay);
  return `${prefix} am ${GERMAN_WEEKDAYS[dayIndex]}`;
}

/**
 * Erstellt einen vollautomatischen, kontextuellen Aufzeichnungs-Titel basierend auf
 * Geokoordinaten, Streckenverlauf, Geschwindigkeit und Wochentag.
 */
export async function generateSmartTrackTitle(options: GenerateTrackTitleOptions): Promise<string> {
  const { startedAt, endedAt, points = [] } = options;
  const reverseFn = options.reverseGeocodeFn ?? reverseGeocode;

  // 1. Fall: Keine oder nur ein einzelner GPS-Punkt
  if (points.length === 0) {
    return formatTimeBasedTrackTitle(startedAt, 'generic');
  }

  if (points.length === 1) {
    const pt = points[0];
    const geo = await reverseFn({ lat: pt.lat, lng: pt.lng }).catch(() => null);
    const place = extractPlaceLabel(geo);

    if (place) {
      if (place.kind === 'poi' || place.kind === 'nature') {
        return `Stopp bei ${place.label}`;
      }

      return `Stopp in ${place.label}`;
    }

    return formatTimeBasedTrackTitle(startedAt, 'stationary');
  }

  // 2. Metriken und Bewegungsart ermitteln
  const metrics = calculateTrackMetrics(points, startedAt, endedAt);
  const movement = inferMovementType(
    metrics.speedKmh,
    metrics.totalDistanceMeters,
    metrics.durationMs,
    metrics.elevationGain
  );

  const startPt = points[0];
  const endPt = points[points.length - 1];

  // Ist es eine Rundtour (Start und Ende nah beieinander im Verhältnis zur Gesamtstrecke)?
  const isLoop =
    metrics.straightLineMeters < LOOP_MAX_STRAIGHT_LINE_M ||
    (metrics.totalDistanceMeters >= LOOP_MIN_TOTAL_DISTANCE_M &&
      metrics.straightLineMeters / metrics.totalDistanceMeters < LOOP_STRAIGHT_LINE_RATIO);

  // 3. Geokodierung für Startpunkt durchführen
  const startGeo = await reverseFn({ lat: startPt.lat, lng: startPt.lng }).catch(() => null);
  const startPlace = extractPlaceLabel(startGeo);

  // Falls es keine Rundtour ist und nennenswerte Luftlinie vorliegt, auch Endpunkt geokodieren
  let endPlace: ExtractedPlace | null = null;

  if (!isLoop && metrics.straightLineMeters >= LOOP_MAX_STRAIGHT_LINE_M) {
    const endGeo = await reverseFn({ lat: endPt.lat, lng: endPt.lng }).catch(() => null);
    endPlace = extractPlaceLabel(endGeo);
  }

  // 4. Titel zusammensetzen

  // Fall A: Start- und Zielort sind verschieden ("von A nach B")
  if (
    startPlace &&
    endPlace &&
    startPlace.label.trim().toLowerCase() !== endPlace.label.trim().toLowerCase()
  ) {
    const startLabel = startPlace.label.trim();
    const endLabel = endPlace.label.trim();

    if (movement === 'drive') {
      return `Fahrt von ${startLabel} nach ${endLabel}`;
    }

    if (movement === 'bike') {
      return `Radtour von ${startLabel} nach ${endLabel}`;
    }

    if (movement === 'hike') {
      return `Wanderung von ${startLabel} nach ${endLabel}`;
    }

    return `Spaziergang von ${startLabel} nach ${endLabel}`;
  }

  // Fall B: Einzelner Ort, Rundtour oder Start/Ende im selben Ort
  const activePlace = startPlace || endPlace;

  if (activePlace) {
    if (movement === 'stationary') {
      if (activePlace.kind === 'poi' || activePlace.kind === 'nature') {
        return `Stopp bei ${activePlace.label}`;
      }

      return `Stopp in ${activePlace.label}`;
    }

    const prep = formatPrepositionAndPlace(activePlace);

    if (movement === 'drive') {
      return `Fahrt ${prep}`;
    }

    if (movement === 'bike') {
      return `Radtour ${prep}`;
    }

    if (movement === 'hike') {
      return `Wanderung ${prep}`;
    }

    if (movement === 'walk') {
      if (isLoop && (activePlace.kind === 'district' || activePlace.kind === 'city')) {
        return `Runde ${prep}`;
      }

      return `Spaziergang ${prep}`;
    }

    return `Tour ${prep}`;
  }

  // Fall C: Keine Geodaten auffindbar (z. B. offline, kein Treffer) -> Zeit-Fallback
  return formatTimeBasedTrackTitle(startedAt, movement);
}
