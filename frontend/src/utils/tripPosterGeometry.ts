import type { Excursion, ExcursionLeg, Spot, TrackPoint, Trip } from '../api/types';
import { haversineMeters, trackDistanceMeters, trackDurationMs } from './trackGeometry';
import type {
  PosterGeoPoint,
  PosterHeaderEdgeArrow,
  PosterHeaderMap,
  PosterHeaderMapPin,
  PosterHeaderMapSegment,
  PosterRouteVignette,
  PosterSvgBoxOptions,
  PosterSvgPoint,
  PosterVignettePin,
  PosterVignetteSegment,
} from './tripPosterTypes';

const MAX_LAT = 90;
const MAX_LNG = 180;
const MIN_COS_LAT = 0.1;
const MIN_GEO_SPAN = 1e-5;
const SVG_ROUND_FACTOR = 10;

const DEFAULT_HEADER_MAP_WIDTH = 360;
const DEFAULT_HEADER_MAP_HEIGHT = 220;
const DEFAULT_HEADER_MAP_PADDING = 28;
const HEADER_EDGE_MARGIN_PX = 12;
const MIN_PIN_CLUSTER_DISTANCE_PX = 14;

const DEFAULT_VIGNETTE_WIDTH = 160;
const DEFAULT_VIGNETTE_HEIGHT = 100;
const DEFAULT_VIGNETTE_PADDING = 14;

const DEFAULT_SIMPLIFY_EPSILON_PX = 1.5;
const DEFAULT_SIMPLIFY_MAX_POINTS = 96;
const DEFAULT_ARC_CURVATURE = 0.18;
const HEADER_ARROW_CURVATURE = 0.14;
const MIN_ARC_DIST_PX = 1;
const DIRECTION_EPSILON = 1e-9;

export interface GeoProjector {
  width: number;
  height: number;
  padding: number;
  cosLat: number;
  project: (point: PosterGeoPoint) => PosterSvgPoint;
}

export interface BuildRouteVignetteOptions {
  stations?: readonly Spot[];
  legs?: readonly ExcursionLeg[];
  tracks?: readonly TrackPoint[][];
  box?: PosterSvgBoxOptions;
}

export interface BuildHeaderMapOptions {
  trip: Trip | null;
  spots: readonly Spot[];
  excursions: readonly Excursion[];
  trackPointsByTrackId?: Record<number, TrackPoint[]>;
  box?: PosterSvgBoxOptions;
}

function roundSvgCoord(value: number): number {
  return Math.round(value * SVG_ROUND_FACTOR) / SVG_ROUND_FACTOR;
}

export function isAccommodationSpot(spot: Spot): boolean {
  return spot.category?.trim().toLowerCase() === 'unterkunft';
}

export function isValidGeoPoint(
  lat: number | null | undefined,
  lng: number | null | undefined
): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= MAX_LAT &&
    Math.abs(lng) <= MAX_LNG
  );
}

export function createGeoProjector(
  points: readonly PosterGeoPoint[],
  box: PosterSvgBoxOptions = {}
): GeoProjector {
  const width = box.width ?? DEFAULT_HEADER_MAP_WIDTH;
  const height = box.height ?? DEFAULT_HEADER_MAP_HEIGHT;
  const padding = box.padding ?? DEFAULT_HEADER_MAP_PADDING;

  if (points.length === 0) {
    return {
      width,
      height,
      padding,
      cosLat: 1,
      project: () => ({ x: roundSvgCoord(width / 2), y: roundSvgCoord(height / 2) }),
    };
  }

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;

  for (const point of points) {
    if (point.lat < minLat) {
      minLat = point.lat;
    }

    if (point.lat > maxLat) {
      maxLat = point.lat;
    }

    if (point.lng < minLng) {
      minLng = point.lng;
    }

    if (point.lng > maxLng) {
      maxLng = point.lng;
    }
  }

  const meanLatRad = ((minLat + maxLat) / 2) * (Math.PI / 180);
  const cosLat = Math.max(MIN_COS_LAT, Math.cos(meanLatRad));

  const minRawX = minLng * cosLat;
  const maxRawX = maxLng * cosLat;
  const minRawY = -maxLat;
  const maxRawY = -minLat;

  const spanX = maxRawX - minRawX;
  const spanY = maxRawY - minRawY;
  const centerRawX = (minRawX + maxRawX) / 2;
  const centerRawY = (minRawY + maxRawY) / 2;
  const centerX = width / 2;
  const centerY = height / 2;

  if (spanX < MIN_GEO_SPAN && spanY < MIN_GEO_SPAN) {
    return {
      width,
      height,
      padding,
      cosLat,
      project: () => ({ x: roundSvgCoord(centerX), y: roundSvgCoord(centerY) }),
    };
  }

  const innerWidth = Math.max(1, width - padding * 2);
  const innerHeight = Math.max(1, height - padding * 2);
  const effectiveSpanX = Math.max(spanX, MIN_GEO_SPAN);
  const effectiveSpanY = Math.max(spanY, MIN_GEO_SPAN);
  const scale = Math.min(innerWidth / effectiveSpanX, innerHeight / effectiveSpanY);

  return {
    width,
    height,
    padding,
    cosLat,
    project: (point: PosterGeoPoint) => {
      const rawX = point.lng * cosLat;
      const rawY = -point.lat;
      return {
        x: roundSvgCoord(centerX + (rawX - centerRawX) * scale),
        y: roundSvgCoord(centerY + (rawY - centerRawY) * scale),
      };
    },
  };
}

function perpendicularDistanceSq(
  point: PosterSvgPoint,
  lineStart: PosterSvgPoint,
  lineEnd: PosterSvgPoint
): number {
  const dx = lineEnd.x - lineStart.x;
  const dy = lineEnd.y - lineStart.y;
  const lengthSq = dx * dx + dy * dy;

  if (lengthSq <= DIRECTION_EPSILON) {
    const px = point.x - lineStart.x;
    const py = point.y - lineStart.y;
    return px * px + py * py;
  }

  const projFactor = Math.max(
    0,
    Math.min(1, ((point.x - lineStart.x) * dx + (point.y - lineStart.y) * dy) / lengthSq)
  );
  const projX = lineStart.x + projFactor * dx;
  const projY = lineStart.y + projFactor * dy;
  const distX = point.x - projX;
  const distY = point.y - projY;
  return distX * distX + distY * distY;
}

function strideSamplePoints(
  points: readonly PosterSvgPoint[],
  maxPoints: number
): PosterSvgPoint[] {
  if (points.length <= maxPoints || maxPoints < 2) {
    return [...points];
  }

  const sampled: PosterSvgPoint[] = [points[0]];
  const step = (points.length - 1) / (maxPoints - 1);

  for (let i = 1; i < maxPoints - 1; i += 1) {
    sampled.push(points[Math.round(i * step)]);
  }

  sampled.push(points[points.length - 1]);
  return sampled;
}

/**
 * Iterative Ramer-Douglas-Peucker simplification for projected SVG points,
 * followed by even stride-sampling if the result still exceeds `maxPoints`.
 */
export function simplifySvgPoints(
  points: readonly PosterSvgPoint[],
  epsilonPx = DEFAULT_SIMPLIFY_EPSILON_PX,
  maxPoints = DEFAULT_SIMPLIFY_MAX_POINTS
): PosterSvgPoint[] {
  if (points.length <= 2) {
    return [...points];
  }

  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;

  const epsilonSq = Math.max(0, epsilonPx) ** 2;
  const stack: Array<[number, number]> = [[0, points.length - 1]];

  while (stack.length > 0) {
    const [startIdx, endIdx] = stack.pop()!;

    if (endIdx - startIdx <= 1) {
      continue;
    }

    let maxDistSq = -1;
    let splitIdx = -1;

    for (let i = startIdx + 1; i < endIdx; i += 1) {
      const distSq = perpendicularDistanceSq(points[i], points[startIdx], points[endIdx]);

      if (distSq > maxDistSq) {
        maxDistSq = distSq;
        splitIdx = i;
      }
    }

    if (maxDistSq > epsilonSq && splitIdx !== -1) {
      keep[splitIdx] = 1;
      stack.push([startIdx, splitIdx], [splitIdx, endIdx]);
    }
  }

  const simplified: PosterSvgPoint[] = [];

  for (let i = 0; i < points.length; i += 1) {
    if (keep[i] === 1) {
      simplified.push(points[i]);
    }
  }

  return strideSamplePoints(simplified, maxPoints);
}

export function buildSvgPolylinePath(points: readonly PosterSvgPoint[]): string {
  if (points.length < 2) {
    return '';
  }

  const deduped: PosterSvgPoint[] = [];

  for (const point of points) {
    const rounded = { x: roundSvgCoord(point.x), y: roundSvgCoord(point.y) };
    const prev = deduped[deduped.length - 1];

    if (!prev || prev.x !== rounded.x || prev.y !== rounded.y) {
      deduped.push(rounded);
    }
  }

  if (deduped.length < 2) {
    return '';
  }

  const [first, ...rest] = deduped;
  const commands = rest.map((point) => `L ${point.x} ${point.y}`);
  return `M ${first.x} ${first.y} ${commands.join(' ')}`;
}

export function buildCurvedArcSvgPath(
  from: PosterSvgPoint,
  to: PosterSvgPoint,
  curvature = DEFAULT_ARC_CURVATURE
): string {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy);

  if (dist < MIN_ARC_DIST_PX) {
    return '';
  }

  const midX = (from.x + to.x) / 2;
  const midY = (from.y + to.y) / 2;
  const normalX = -dy / dist;
  const normalY = dx / dist;
  const ctrlX = roundSvgCoord(midX + normalX * dist * curvature);
  const ctrlY = roundSvgCoord(midY + normalY * dist * curvature);

  return `M ${roundSvgCoord(from.x)} ${roundSvgCoord(from.y)} Q ${ctrlX} ${ctrlY} ${roundSvgCoord(to.x)} ${roundSvgCoord(to.y)}`;
}

function findMatchingLeg(
  legs: readonly ExcursionLeg[] | undefined,
  position: number,
  fromSpotId: number,
  toSpotId: number
): ExcursionLeg | undefined {
  if (!legs || legs.length === 0) {
    return undefined;
  }

  return (
    legs.find(
      (leg) =>
        leg.position === position && leg.from_spot_id === fromSpotId && leg.to_spot_id === toSpotId
    ) ?? legs.find((leg) => leg.from_spot_id === fromSpotId && leg.to_spot_id === toSpotId)
  );
}

function parseRouteGeometryPairs(
  geometryStr: string | null | undefined
): [number, number][] | null {
  if (!geometryStr) {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(geometryStr);

    if (Array.isArray(parsed) && parsed.length >= 2 && Array.isArray(parsed[0])) {
      return parsed as [number, number][];
    }
  } catch {
    // Ignore malformed JSON geometry
  }

  return null;
}

function extractValidGeoCoords(raw: [number, number][] | null): PosterGeoPoint[] {
  if (!raw) {
    return [];
  }

  const coords: PosterGeoPoint[] = [];

  for (const pair of raw) {
    if (Array.isArray(pair) && isValidGeoPoint(pair[0], pair[1])) {
      coords.push({ lat: pair[0], lng: pair[1] });
    }
  }

  return coords;
}

function extractValidTrackCoords(points: readonly TrackPoint[]): PosterGeoPoint[] {
  const coords: PosterGeoPoint[] = [];

  for (const point of points) {
    if (isValidGeoPoint(point.lat, point.lng)) {
      coords.push({ lat: point.lat, lng: point.lng });
    }
  }

  return coords;
}

function computeVignetteMetrics(
  validStations: readonly Spot[],
  legs: readonly ExcursionLeg[] | undefined,
  tracks: readonly TrackPoint[][]
): { distanceMeters: number | null; durationSeconds: number | null } {
  let legDistanceSum = 0;
  let hasLegDistance = false;
  let legDurationSum = 0;
  let hasLegDuration = false;

  for (const leg of legs ?? []) {
    if (typeof leg.distance_meters === 'number' && leg.distance_meters > 0) {
      legDistanceSum += leg.distance_meters;
      hasLegDistance = true;
    }

    if (typeof leg.duration_seconds === 'number' && leg.duration_seconds > 0) {
      legDurationSum += leg.duration_seconds;
      hasLegDuration = true;
    }
  }

  let trackDistanceSum = 0;
  let trackDurationMsSum = 0;

  for (const trackPoints of tracks) {
    if (trackPoints.length >= 2) {
      const dist = trackDistanceMeters(trackPoints);

      if (Number.isFinite(dist) && dist > 0) {
        trackDistanceSum += dist;
      }

      const dur = trackDurationMs(trackPoints);

      if (Number.isFinite(dur) && dur > 0) {
        trackDurationMsSum += dur;
      }
    }
  }

  let distanceMeters: number | null = null;

  if (hasLegDistance) {
    distanceMeters = Math.round(legDistanceSum);
  } else if (trackDistanceSum > 0) {
    distanceMeters = Math.round(trackDistanceSum);
  } else if (validStations.length >= 2) {
    let stationDist = 0;

    for (let i = 1; i < validStations.length; i += 1) {
      stationDist += haversineMeters(
        { lat: validStations[i - 1].lat!, lng: validStations[i - 1].lng! },
        { lat: validStations[i].lat!, lng: validStations[i].lng! }
      );
    }

    distanceMeters = stationDist > 0 ? Math.round(stationDist) : null;
  }

  let durationSeconds: number | null = null;

  if (hasLegDuration) {
    durationSeconds = Math.round(legDurationSum);
  } else if (trackDurationMsSum > 0) {
    durationSeconds = Math.round(trackDurationMsSum / 1000);
  }

  return { distanceMeters, durationSeconds };
}

function buildVignetteStationSegments(
  validStations: readonly Spot[],
  legs: readonly ExcursionLeg[] | undefined,
  projector: GeoProjector
): PosterVignetteSegment[] {
  const segments: PosterVignetteSegment[] = [];

  for (let i = 0; i < validStations.length - 1; i += 1) {
    const fromSpot = validStations[i];
    const toSpot = validStations[i + 1];
    const leg = findMatchingLeg(legs, i, fromSpot.id, toSpot.id);
    const geom = extractValidGeoCoords(parseRouteGeometryPairs(leg?.route_geometry));

    if (geom.length >= 2) {
      const projected = geom.map((coord) => projector.project(coord));
      const path = buildSvgPolylinePath(simplifySvgPoints(projected));

      if (path) {
        segments.push({
          path,
          kind: 'route',
          transportType: leg?.transport_type ?? null,
        });
      }

      continue;
    }

    const fromPt = projector.project({ lat: fromSpot.lat!, lng: fromSpot.lng! });
    const toPt = projector.project({ lat: toSpot.lat!, lng: toSpot.lng! });
    const path = buildCurvedArcSvgPath(fromPt, toPt);

    if (path) {
      segments.push({
        path,
        kind: 'arc',
        transportType: leg?.transport_type ?? null,
      });
    }
  }

  return segments;
}

function buildVignetteTrackSegments(
  validTrackPointLists: readonly TrackPoint[][],
  projector: GeoProjector
): PosterVignetteSegment[] {
  const segments: PosterVignetteSegment[] = [];

  for (const trackList of validTrackPointLists) {
    const geoCoords = extractValidTrackCoords(trackList);

    if (geoCoords.length < 2) {
      continue;
    }

    const projected = geoCoords.map((coord) => projector.project(coord));
    const path = buildSvgPolylinePath(simplifySvgPoints(projected));

    if (path) {
      segments.push({ path, kind: 'track', transportType: null });
    }
  }

  return segments;
}

function buildVignettePins(
  validStations: readonly Spot[],
  validTrackPointLists: readonly TrackPoint[][],
  projector: GeoProjector
): PosterVignettePin[] {
  const pins: PosterVignettePin[] = validStations.map((spot, idx) => {
    const pt = projector.project({ lat: spot.lat!, lng: spot.lng! });
    return {
      spotId: spot.id,
      title: spot.title,
      x: pt.x,
      y: pt.y,
      isStart: idx === 0,
      isEnd: idx === validStations.length - 1,
      isHome: Boolean(spot.is_home),
      category: spot.category,
    };
  });

  if (pins.length > 0 || validTrackPointLists.length === 0) {
    return pins;
  }

  const firstTrack = extractValidTrackCoords(validTrackPointLists[0]);

  if (firstTrack.length < 2) {
    return pins;
  }

  const startPt = projector.project(firstTrack[0]);
  const endPt = projector.project(firstTrack[firstTrack.length - 1]);
  pins.push(
    {
      spotId: null,
      title: 'Start',
      x: startPt.x,
      y: startPt.y,
      isStart: true,
      isEnd: false,
      isHome: false,
      category: null,
    },
    {
      spotId: null,
      title: 'Ziel',
      x: endPt.x,
      y: endPt.y,
      isStart: false,
      isEnd: true,
      isHome: false,
      category: null,
    }
  );
  return pins;
}

export function buildPosterRouteVignette(
  options: BuildRouteVignetteOptions
): PosterRouteVignette | null {
  const stations = options.stations ?? [];
  const legs = options.legs;
  const tracks = options.tracks ?? [];
  const width = options.box?.width ?? DEFAULT_VIGNETTE_WIDTH;
  const height = options.box?.height ?? DEFAULT_VIGNETTE_HEIGHT;
  const padding = options.box?.padding ?? DEFAULT_VIGNETTE_PADDING;

  const validStations = stations.filter((spot) => isValidGeoPoint(spot.lat, spot.lng));
  const validTrackPointLists = tracks
    .map((list) => list.filter((point) => isValidGeoPoint(point.lat, point.lng)))
    .filter((list) => list.length >= 2);
  const allGeoPoints: PosterGeoPoint[] = validStations.map((spot) => ({
    lat: spot.lat!,
    lng: spot.lng!,
  }));

  for (let i = 0; i < validStations.length - 1; i += 1) {
    const leg = findMatchingLeg(legs, i, validStations[i].id, validStations[i + 1].id);
    const geom = extractValidGeoCoords(parseRouteGeometryPairs(leg?.route_geometry));

    for (const point of geom) {
      allGeoPoints.push(point);
    }
  }

  for (const trackList of validTrackPointLists) {
    for (const point of extractValidTrackCoords(trackList)) {
      allGeoPoints.push(point);
    }
  }

  if (allGeoPoints.length === 0 || (validStations.length === 0 && allGeoPoints.length < 2)) {
    return null;
  }

  const projector = createGeoProjector(allGeoPoints, { width, height, padding });
  const segments = [
    ...buildVignetteStationSegments(validStations, legs, projector),
    ...buildVignetteTrackSegments(validTrackPointLists, projector),
  ];
  const pins = buildVignettePins(validStations, validTrackPointLists, projector);
  const metrics = computeVignetteMetrics(validStations, legs, validTrackPointLists);

  return {
    viewBox: `0 0 ${width} ${height}`,
    width,
    height,
    segments,
    pins,
    distanceMeters: metrics.distanceMeters,
    durationSeconds: metrics.durationSeconds,
  };
}

interface RayFrameInput {
  origin: PosterSvgPoint;
  direction: PosterSvgPoint;
  width: number;
  height: number;
  margin: number;
}

function projectRayToFrame(input: RayFrameInput): PosterSvgPoint {
  const { origin, direction, width, height, margin } = input;
  const minX = margin;
  const maxX = Math.max(margin, width - margin);
  const minY = margin;
  const maxY = Math.max(margin, height - margin);

  const len = Math.hypot(direction.x, direction.y);

  if (len <= DIRECTION_EPSILON) {
    return { x: minX, y: roundSvgCoord(height / 2) };
  }

  const dx = direction.x / len;
  const dy = direction.y / len;
  const candidates: number[] = [];

  if (Math.abs(dx) > DIRECTION_EPSILON) {
    const tLeft = (minX - origin.x) / dx;
    const tRight = (maxX - origin.x) / dx;

    if (tLeft > 0) {
      candidates.push(tLeft);
    }

    if (tRight > 0) {
      candidates.push(tRight);
    }
  }

  if (Math.abs(dy) > DIRECTION_EPSILON) {
    const tTop = (minY - origin.y) / dy;
    const tBottom = (maxY - origin.y) / dy;

    if (tTop > 0) {
      candidates.push(tTop);
    }

    if (tBottom > 0) {
      candidates.push(tBottom);
    }
  }

  const tMin = candidates.length > 0 ? Math.min(...candidates) : 0;
  const edgeX = Math.max(minX, Math.min(maxX, origin.x + dx * tMin));
  const edgeY = Math.max(minY, Math.min(maxY, origin.y + dy * tMin));
  return { x: roundSvgCoord(edgeX), y: roundSvgCoord(edgeY) };
}

interface HeaderFocusInput {
  trip: Trip | null;
  vacationSpots: readonly Spot[];
  homeSpots: readonly Spot[];
  spotsMap: Map<number, Spot>;
  excursions: readonly Excursion[];
  trackPointsByTrackId: Record<number, TrackPoint[]>;
}

function collectHeaderFocusPoints(input: HeaderFocusInput): {
  focusPoints: PosterGeoPoint[];
  usedTripCenterFallback: boolean;
} {
  const { trip, vacationSpots, homeSpots, spotsMap, excursions, trackPointsByTrackId } = input;
  const focusPoints: PosterGeoPoint[] = vacationSpots.map((spot) => ({
    lat: spot.lat!,
    lng: spot.lng!,
  }));

  for (const excursion of excursions) {
    for (let i = 0; i < excursion.spot_ids.length - 1; i += 1) {
      const fromSpot = spotsMap.get(excursion.spot_ids[i]);
      const toSpot = spotsMap.get(excursion.spot_ids[i + 1]);

      if (!fromSpot || !toSpot || fromSpot.is_home || toSpot.is_home) {
        continue;
      }

      const leg = findMatchingLeg(excursion.legs, i, fromSpot.id, toSpot.id);
      const geom = extractValidGeoCoords(parseRouteGeometryPairs(leg?.route_geometry));

      for (const point of geom) {
        focusPoints.push(point);
      }
    }
  }

  for (const trackList of Object.values(trackPointsByTrackId)) {
    for (const point of extractValidTrackCoords(trackList)) {
      focusPoints.push(point);
    }
  }

  if (focusPoints.length > 0) {
    return { focusPoints, usedTripCenterFallback: false };
  }

  if (isValidGeoPoint(trip?.lat, trip?.lng)) {
    return {
      focusPoints: [{ lat: trip!.lat!, lng: trip!.lng! }],
      usedTripCenterFallback: true,
    };
  }

  if (homeSpots.length > 0) {
    return {
      focusPoints: homeSpots.map((spot) => ({ lat: spot.lat!, lng: spot.lng! })),
      usedTripCenterFallback: false,
    };
  }

  return { focusPoints: [], usedTripCenterFallback: false };
}

function getSpotFirstDate(spot: Spot | undefined): string {
  if (!spot) {
    return '9999-12-31';
  }

  if (spot.start_date) {
    return spot.start_date.slice(0, 10);
  }

  if (spot.dates && spot.dates.length > 0) {
    const sorted = spot.dates.map((entry) => entry.date.slice(0, 10)).sort();
    return sorted[0] ?? '9999-12-31';
  }

  return '9999-12-31';
}

function clusterHeaderPins(
  orderedSpots: readonly Spot[],
  projector: GeoProjector
): PosterHeaderMapPin[] {
  const placed: PosterHeaderMapPin[] = [];

  for (const spot of orderedSpots) {
    const pt = projector.project({ lat: spot.lat!, lng: spot.lng! });
    const nearby = placed.find(
      (pin) => Math.hypot(pin.x - pt.x, pin.y - pt.y) < MIN_PIN_CLUSTER_DISTANCE_PX
    );

    if (nearby) {
      nearby.clusterCount += 1;
      continue;
    }

    placed.push({
      id: `spot-${spot.id}`,
      spotId: spot.id,
      title: spot.title,
      x: pt.x,
      y: pt.y,
      kind: isAccommodationSpot(spot) ? 'basecamp' : 'spot',
      category: spot.category,
      clusterCount: 1,
    });
  }

  return placed;
}

function getSpotPinPriority(spot: Spot, tourSpotIds: Set<number>): number {
  if (isAccommodationSpot(spot)) {
    return 0;
  }

  if (tourSpotIds.has(spot.id)) {
    return 1;
  }

  return 2;
}

interface HeaderExcursionGeometryInput {
  excursions: readonly Excursion[];
  spotsMap: Map<number, Spot>;
  hasVacationSpots: boolean;
  projector: GeoProjector;
}

function collectHeaderExcursionGeometry(input: HeaderExcursionGeometryInput): {
  segments: PosterHeaderMapSegment[];
  edgeArrows: PosterHeaderEdgeArrow[];
} {
  const { excursions, spotsMap, hasVacationSpots, projector } = input;
  const segments: PosterHeaderMapSegment[] = [];
  const edgeArrows: PosterHeaderEdgeArrow[] = [];
  const seenArrowKeys = new Set<string>();

  for (const excursion of excursions) {
    for (let i = 0; i < excursion.spot_ids.length - 1; i += 1) {
      const fromSpot = spotsMap.get(excursion.spot_ids[i]);
      const toSpot = spotsMap.get(excursion.spot_ids[i + 1]);

      if (!fromSpot || !toSpot) {
        continue;
      }

      const leg = findMatchingLeg(excursion.legs, i, fromSpot.id, toSpot.id);
      const fromHome = Boolean(fromSpot.is_home);
      const toHome = Boolean(toSpot.is_home);
      const transportType = leg?.transport_type ?? excursion.transport_type ?? null;

      if (fromHome !== toHome) {
        const homeSpot = fromHome ? fromSpot : toSpot;
        const vacSpot = fromHome ? toSpot : fromSpot;
        const kind: 'arrival' | 'departure' = fromHome ? 'arrival' : 'departure';
        const arrowKey = `${kind}:${homeSpot.id}:${vacSpot.id}`;

        if (seenArrowKeys.has(arrowKey)) {
          continue;
        }

        seenArrowKeys.add(arrowKey);
        const targetPt = projector.project({ lat: vacSpot.lat!, lng: vacSpot.lng! });
        let dLng = homeSpot.lng! - vacSpot.lng!;

        if (dLng > MAX_LNG) {
          dLng -= MAX_LNG * 2;
        } else if (dLng < -MAX_LNG) {
          dLng += MAX_LNG * 2;
        }

        const direction = {
          x: dLng * projector.cosLat,
          y: -(homeSpot.lat! - vacSpot.lat!),
        };
        const edgePt = projectRayToFrame({
          origin: targetPt,
          direction,
          width: projector.width,
          height: projector.height,
          margin: Math.min(HEADER_EDGE_MARGIN_PX, Math.floor(projector.padding / 2)),
        });
        const path =
          kind === 'arrival'
            ? buildCurvedArcSvgPath(edgePt, targetPt, HEADER_ARROW_CURVATURE)
            : buildCurvedArcSvgPath(targetPt, edgePt, HEADER_ARROW_CURVATURE);

        if (path) {
          edgeArrows.push({
            kind,
            label: homeSpot.title,
            transportType,
            path,
            edgeX: edgePt.x,
            edgeY: edgePt.y,
            targetX: targetPt.x,
            targetY: targetPt.y,
          });
        }

        continue;
      }

      if (fromHome && toHome && hasVacationSpots) {
        continue;
      }

      const geom = extractValidGeoCoords(parseRouteGeometryPairs(leg?.route_geometry));

      if (geom.length >= 2) {
        const projected = geom.map((coord) => projector.project(coord));
        const path = buildSvgPolylinePath(simplifySvgPoints(projected));

        if (path) {
          segments.push({ path, kind: 'route', role: excursion.role, transportType });
        }

        continue;
      }

      const fromPt = projector.project({ lat: fromSpot.lat!, lng: fromSpot.lng! });
      const toPt = projector.project({ lat: toSpot.lat!, lng: toSpot.lng! });
      const path = buildCurvedArcSvgPath(fromPt, toPt);

      if (path) {
        segments.push({ path, kind: 'arc', role: excursion.role, transportType });
      }
    }
  }

  return { segments, edgeArrows };
}

function buildFallbackHeaderSegments(
  vacationSpots: readonly Spot[],
  pins: readonly PosterHeaderMapPin[],
  spotsMap: Map<number, Spot>,
  projector: GeoProjector
): PosterHeaderMapSegment[] {
  const basecampSpots = vacationSpots
    .filter((spot) => isAccommodationSpot(spot))
    .sort((left, right) => getSpotFirstDate(left).localeCompare(getSpotFirstDate(right)));
  const fallbackChain =
    basecampSpots.length >= 2
      ? basecampSpots.map((spot) => projector.project({ lat: spot.lat!, lng: spot.lng! }))
      : pins
          .slice()
          .sort((left, right) => {
            const leftSpot = left.spotId != null ? spotsMap.get(left.spotId) : undefined;
            const rightSpot = right.spotId != null ? spotsMap.get(right.spotId) : undefined;
            return getSpotFirstDate(leftSpot).localeCompare(getSpotFirstDate(rightSpot));
          })
          .map((pin) => ({ x: pin.x, y: pin.y }));

  const segments: PosterHeaderMapSegment[] = [];

  for (let i = 0; i < fallbackChain.length - 1; i += 1) {
    const path = buildCurvedArcSvgPath(fallbackChain[i], fallbackChain[i + 1]);

    if (path) {
      segments.push({ path, kind: 'arc', role: null, transportType: null });
    }
  }

  return segments;
}

export function buildPosterHeaderMap(options: BuildHeaderMapOptions): PosterHeaderMap | null {
  const width = options.box?.width ?? DEFAULT_HEADER_MAP_WIDTH;
  const height = options.box?.height ?? DEFAULT_HEADER_MAP_HEIGHT;
  const padding = options.box?.padding ?? DEFAULT_HEADER_MAP_PADDING;
  const trackPointsByTrackId = options.trackPointsByTrackId ?? {};

  const validSpots = options.spots.filter((spot) => isValidGeoPoint(spot.lat, spot.lng));
  const spotsMap = new Map<number, Spot>(validSpots.map((spot) => [spot.id, spot]));
  const vacationSpots = validSpots.filter((spot) => !spot.is_home);
  const homeSpots = validSpots.filter((spot) => Boolean(spot.is_home));

  const { focusPoints, usedTripCenterFallback } = collectHeaderFocusPoints({
    trip: options.trip,
    vacationSpots,
    homeSpots,
    spotsMap,
    excursions: options.excursions,
    trackPointsByTrackId,
  });

  if (focusPoints.length === 0) {
    return null;
  }

  const projector = createGeoProjector(focusPoints, { width, height, padding });
  const tourSpotIds = new Set<number>();

  for (const excursion of options.excursions) {
    for (const spotId of excursion.spot_ids) {
      tourSpotIds.add(spotId);
    }
  }

  let baseSpots: readonly Spot[] = [];

  if (vacationSpots.length > 0) {
    baseSpots = vacationSpots;
  } else if (!usedTripCenterFallback) {
    baseSpots = homeSpots;
  }

  const orderedSpots = [...baseSpots].sort((left, right) => {
    const priorityDiff =
      getSpotPinPriority(left, tourSpotIds) - getSpotPinPriority(right, tourSpotIds);
    return priorityDiff !== 0 ? priorityDiff : left.id - right.id;
  });

  const pins = clusterHeaderPins(orderedSpots, projector);

  if (pins.length === 0 && usedTripCenterFallback && options.trip) {
    const centerPt = projector.project({ lat: options.trip.lat!, lng: options.trip.lng! });
    pins.push({
      id: 'trip-center',
      spotId: null,
      title: options.trip.destination || options.trip.name,
      x: centerPt.x,
      y: centerPt.y,
      kind: 'trip-center',
      category: null,
      clusterCount: 1,
    });
  }

  const { segments, edgeArrows } = collectHeaderExcursionGeometry({
    excursions: options.excursions,
    spotsMap,
    hasVacationSpots: vacationSpots.length > 0,
    projector,
  });

  for (const trackList of Object.values(trackPointsByTrackId)) {
    const geoCoords = extractValidTrackCoords(trackList);

    if (geoCoords.length < 2) {
      continue;
    }

    const projected = geoCoords.map((coord) => projector.project(coord));
    const path = buildSvgPolylinePath(simplifySvgPoints(projected));

    if (path) {
      segments.push({ path, kind: 'track', role: null, transportType: null });
    }
  }

  const finalSegments =
    segments.length > 0
      ? segments
      : buildFallbackHeaderSegments(vacationSpots, pins, spotsMap, projector);

  return {
    viewBox: `0 0 ${width} ${height}`,
    width,
    height,
    pins,
    segments: finalSegments,
    edgeArrows,
  };
}
