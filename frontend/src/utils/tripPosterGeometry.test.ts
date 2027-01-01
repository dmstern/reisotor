import { describe, expect, it } from 'vitest';
import type { Excursion, Spot, TrackPoint, Trip } from '../api/types';
import {
  buildCurvedArcSvgPath,
  buildPosterHeaderMap,
  buildPosterRouteVignette,
  buildSvgPolylinePath,
  createGeoProjector,
  isValidGeoPoint,
  simplifySvgPoints,
} from './tripPosterGeometry';

function makeSpot(overrides: Partial<Spot> & { id: number; title: string }): Spot {
  return {
    trip_id: 1,
    image_url: null,
    category: 'Sehenswürdigkeit',
    note: null,
    note_format: 'html',
    maps_link: null,
    lat: 35.6762,
    lng: 139.6503,
    created_by: 1,
    is_home: 0,
    address: null,
    start_date: null,
    end_date: null,
    checkin: null,
    checkout: null,
    contact: null,
    amount: null,
    paid_by_user_id: null,
    budget_expense_id: null,
    done: 0,
    guest_visible: 1,
    ...overrides,
  };
}

function makeExcursion(overrides: Partial<Excursion> & { id: number; title: string }): Excursion {
  return {
    trip_id: 1,
    image_url: null,
    note: null,
    note_format: 'html',
    date: '2026-07-02',
    created_by: 1,
    spot_ids: [],
    done: 0,
    role: null,
    transport_type: null,
    departure_time: null,
    arrival_time: null,
    checkin_info: null,
    amount: null,
    paid_by_user_id: null,
    luggage: null,
    seat: null,
    ticket_link: null,
    budget_expense_id: null,
    guest_visible: 1,
    ...overrides,
  };
}

function makeTrip(overrides: Partial<Trip> = {}): Trip {
  return {
    id: 1,
    name: 'Japan Sommer',
    destination: 'Tokio',
    start_date: '2026-07-01',
    end_date: '2026-07-10',
    maps_link: null,
    lat: 35.6762,
    lng: 139.6503,
    image_url: null,
    packing_category_required: 0,
    weather_model: 'best_match',
    ...overrides,
  };
}

function makeTrackPoint(id: number, lat: number, lng: number, secOffset = 0): TrackPoint {
  return {
    id,
    track_id: 1,
    lat,
    lng,
    recorded_at: new Date(Date.UTC(2026, 6, 2, 10, 0, secOffset)).toISOString(),
    accuracy: 5,
  };
}

describe('tripPosterGeometry', () => {
  describe('isValidGeoPoint', () => {
    it('accepts finite in-range coordinates and rejects invalid values', () => {
      expect(isValidGeoPoint(0, 0)).toBe(true);
      expect(isValidGeoPoint(52.52, 13.405)).toBe(true);
      expect(isValidGeoPoint(-90, 180)).toBe(true);
      expect(isValidGeoPoint(91, 0)).toBe(false);
      expect(isValidGeoPoint(0, -181)).toBe(false);
      expect(isValidGeoPoint(NaN, 13)).toBe(false);
      expect(isValidGeoPoint(52, Infinity)).toBe(false);
      expect(isValidGeoPoint(null, 13)).toBe(false);
      expect(isValidGeoPoint(52, undefined)).toBe(false);
    });
  });

  describe('createGeoProjector', () => {
    it('centers a single point or identical points without NaN/Infinity', () => {
      const proj = createGeoProjector([{ lat: 48.137, lng: 11.576 }], {
        width: 200,
        height: 120,
        padding: 20,
      });
      const pt = proj.project({ lat: 48.137, lng: 11.576 });

      expect(pt).toEqual({ x: 100, y: 60 });
      expect(Number.isFinite(pt.x)).toBe(true);
      expect(Number.isFinite(pt.y)).toBe(true);
    });

    it('handles north-south collinear points cleanly', () => {
      const proj = createGeoProjector(
        [
          { lat: 48.0, lng: 11.0 },
          { lat: 49.0, lng: 11.0 },
        ],
        { width: 200, height: 120, padding: 10 }
      );
      const south = proj.project({ lat: 48.0, lng: 11.0 });
      const north = proj.project({ lat: 49.0, lng: 11.0 });

      expect(south.x).toBe(100);
      expect(north.x).toBe(100);
      expect(north.y).toBeLessThan(south.y);
    });

    it('preserves aspect ratio with cosine latitude scaling', () => {
      // At 60° latitude, cos(60°) = 0.5, so 2° of longitude ≈ 1° of latitude visually
      const proj = createGeoProjector(
        [
          { lat: 60.0, lng: 10.0 },
          { lat: 61.0, lng: 12.0 },
        ],
        { width: 220, height: 220, padding: 10 }
      );
      const sw = proj.project({ lat: 60.0, lng: 10.0 });
      const ne = proj.project({ lat: 61.0, lng: 12.0 });

      const dx = ne.x - sw.x;
      const dy = sw.y - ne.y;

      expect(Math.abs(dx - dy)).toBeLessThan(5);
    });
  });

  describe('simplifySvgPoints', () => {
    it('simplifies collinear intermediate points and keeps endpoints', () => {
      const points = [
        { x: 0, y: 0 },
        { x: 25, y: 0.2 },
        { x: 50, y: 0.1 },
        { x: 75, y: 0 },
        { x: 100, y: 0 },
      ];
      const simplified = simplifySvgPoints(points, 1.0, 20);

      expect(simplified).toEqual([
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ]);
    });

    it('caps large 500-point GPS tracks to maxPoints without stack overflow', () => {
      const points = Array.from({ length: 500 }, (_, i) => ({
        x: i,
        y: Math.sin(i * 0.4) * 20,
      }));
      const simplified = simplifySvgPoints(points, 0.5, 40);

      expect(simplified.length).toBeLessThanOrEqual(40);
      expect(simplified[0]).toEqual(points[0]);
      expect(simplified[simplified.length - 1]).toEqual(points[points.length - 1]);
    });
  });

  describe('SVG path builders', () => {
    it('builds polyline paths and deduplicates identical consecutive points', () => {
      expect(buildSvgPolylinePath([])).toBe('');
      expect(buildSvgPolylinePath([{ x: 1, y: 2 }])).toBe('');
      expect(
        buildSvgPolylinePath([
          { x: 10, y: 20 },
          { x: 10.01, y: 20.01 },
        ])
      ).toBe('');
      expect(
        buildSvgPolylinePath([
          { x: 10, y: 20 },
          { x: 10.01, y: 20.01 },
          { x: 50.34, y: 80.78 },
        ])
      ).toBe('M 10 20 L 50.3 80.8');
    });

    it('builds quadratic curved arcs and returns empty for coincident points', () => {
      expect(buildCurvedArcSvgPath({ x: 10, y: 10 }, { x: 10.2, y: 10.2 })).toBe('');
      expect(buildCurvedArcSvgPath({ x: 0, y: 0 }, { x: 100, y: 0 }, 0.2)).toBe(
        'M 0 0 Q 50 20 100 0'
      );
    });
  });

  describe('buildPosterRouteVignette', () => {
    it('returns null when no valid coordinates exist', () => {
      expect(buildPosterRouteVignette({ stations: [], legs: [], tracks: [] })).toBeNull();
      expect(
        buildPosterRouteVignette({
          stations: [makeSpot({ id: 1, title: 'No Coords', lat: null, lng: null })],
        })
      ).toBeNull();
    });

    it('uses leg route_geometry when present and falls back to arc otherwise', () => {
      const s1 = makeSpot({ id: 1, title: 'Start', lat: 35.67, lng: 139.7 });
      const s2 = makeSpot({ id: 2, title: 'Mid', lat: 35.69, lng: 139.74 });
      const s3 = makeSpot({ id: 3, title: 'End', lat: 35.71, lng: 139.77 });

      const vignette = buildPosterRouteVignette({
        stations: [s1, s2, s3],
        legs: [
          {
            position: 0,
            from_spot_id: 1,
            to_spot_id: 2,
            transport_type: 'Zu Fuß',
            distance_meters: 4200,
            duration_seconds: 3100,
            route_geometry: JSON.stringify([
              [35.67, 139.7],
              [35.68, 139.71],
              [35.69, 139.74],
            ]),
          },
        ],
      });

      expect(vignette).not.toBeNull();
      expect(vignette!.pins).toHaveLength(3);
      expect(vignette!.pins[0].isStart).toBe(true);
      expect(vignette!.pins[2].isEnd).toBe(true);
      expect(vignette!.segments).toHaveLength(2);
      expect(vignette!.segments[0].kind).toBe('route');
      expect(vignette!.segments[0].transportType).toBe('Zu Fuß');
      expect(vignette!.segments[1].kind).toBe('arc');
      expect(vignette!.distanceMeters).toBe(4200);
      expect(vignette!.durationSeconds).toBe(3100);
    });

    it('does not mismatch leg positions when an intermediate station lacks coordinates and tolerates malformed route_geometry entries', () => {
      const s1 = makeSpot({ id: 1, title: 'Start', lat: 35.67, lng: 139.7 });
      const sMissing = makeSpot({ id: 2, title: 'Missing', lat: null, lng: null });
      const s3 = makeSpot({ id: 3, title: 'End', lat: 35.71, lng: 139.77 });

      const vignette = buildPosterRouteVignette({
        stations: [s1, sMissing, s3],
        legs: [
          {
            position: 0,
            from_spot_id: 1,
            to_spot_id: 2,
            transport_type: 'Bahn',
            distance_meters: 1500,
            duration_seconds: 600,
            route_geometry: JSON.stringify([[35.67, 139.7], null, [35.68, 139.72]]),
          },
        ],
      });

      expect(vignette).not.toBeNull();
      expect(vignette!.pins.map((pin) => pin.spotId)).toEqual([1, 3]);
      expect(vignette!.segments).toHaveLength(1);
      // Should NOT match position 0 (s1 -> sMissing) to s1 -> s3
      expect(vignette!.segments[0].kind).toBe('arc');
      expect(vignette!.segments[0].transportType).toBeNull();
    });

    it('renders standalone GPS track vignettes with start/end pins and metrics', () => {
      const points = [
        makeTrackPoint(1, 48.135, 11.582, 0),
        makeTrackPoint(2, 48.14, 11.588, 600),
        makeTrackPoint(3, 48.145, 11.595, 1200),
      ];
      const vignette = buildPosterRouteVignette({ tracks: [points] });

      expect(vignette).not.toBeNull();
      expect(vignette!.segments).toHaveLength(1);
      expect(vignette!.segments[0].kind).toBe('track');
      expect(vignette!.pins).toHaveLength(2);
      expect(vignette!.pins[0].title).toBe('Start');
      expect(vignette!.pins[1].title).toBe('Ziel');
      expect(vignette!.distanceMeters).toBeGreaterThan(1000);
      expect(vignette!.durationSeconds).toBe(1200);
    });
  });

  describe('buildPosterHeaderMap', () => {
    it('focuses on vacation spots and renders home trips (Berlin -> Tokyo) as edge arrows', () => {
      const berlin = makeSpot({
        id: 1,
        title: 'BER Flughafen',
        lat: 52.3667,
        lng: 13.5033,
        is_home: 1,
      });
      const hotel = makeSpot({
        id: 2,
        title: 'Hotel Shinjuku',
        category: 'Unterkunft',
        lat: 35.6938,
        lng: 139.7034,
      });
      const asakusa = makeSpot({
        id: 3,
        title: 'Senso-ji',
        lat: 35.7148,
        lng: 139.7967,
      });

      const arrival = makeExcursion({
        id: 10,
        title: 'Hinflug Tokio',
        role: 'arrival',
        transport_type: 'Flug',
        spot_ids: [1, 2],
      });
      const departure = makeExcursion({
        id: 11,
        title: 'Rückflug Berlin',
        role: 'departure',
        transport_type: 'Flug',
        spot_ids: [2, 1],
      });

      const map = buildPosterHeaderMap({
        trip: makeTrip(),
        spots: [berlin, hotel, asakusa],
        excursions: [arrival, departure],
      });

      expect(map).not.toBeNull();
      // Only vacation spots appear as pins; Tokyo spots are well-spread, NOT squashed by Berlin!
      expect(map!.pins.map((pin) => pin.spotId)).toEqual([2, 3]);
      expect(map!.pins[0].kind).toBe('basecamp');
      const pinDist = Math.hypot(map!.pins[1].x - map!.pins[0].x, map!.pins[1].y - map!.pins[0].y);
      expect(pinDist).toBeGreaterThan(100);

      // Arrival and departure arrows originate/terminate on the inset frame edge
      expect(map!.edgeArrows).toHaveLength(2);
      expect(map!.edgeArrows.map((arrow) => arrow.kind).sort()).toEqual(['arrival', 'departure']);
      expect(map!.edgeArrows[0].label).toBe('BER Flughafen');
    });

    it('de-clutters nearby pins by incrementing clusterCount', () => {
      const s1 = makeSpot({
        id: 1,
        title: 'Cafe A',
        category: 'Unterkunft',
        lat: 35.68,
        lng: 139.75,
      });
      const s2 = makeSpot({ id: 2, title: 'Cafe B', lat: 35.6801, lng: 139.7501 });
      const far = makeSpot({ id: 3, title: 'Tower', lat: 35.75, lng: 139.85 });

      const map = buildPosterHeaderMap({
        trip: makeTrip(),
        spots: [s1, s2, far],
        excursions: [],
      });

      expect(map).not.toBeNull();
      expect(map!.pins).toHaveLength(2);
      expect(map!.pins[0].title).toBe('Cafe A');
      expect(map!.pins[0].clusterCount).toBe(2);
      expect(map!.pins[1].clusterCount).toBe(1);
    });

    it('falls back to trip center when only home spots exist and returns null when no coords exist', () => {
      const homeSpot = makeSpot({
        id: 1,
        title: 'Zuhause',
        lat: 52.52,
        lng: 13.405,
        is_home: 1,
      });
      const mapWithTripCenter = buildPosterHeaderMap({
        trip: makeTrip({ lat: 35.67, lng: 139.65 }),
        spots: [homeSpot],
        excursions: [],
      });

      expect(mapWithTripCenter).not.toBeNull();
      expect(mapWithTripCenter!.pins).toHaveLength(1);
      expect(mapWithTripCenter!.pins[0].kind).toBe('trip-center');

      const emptyMap = buildPosterHeaderMap({
        trip: makeTrip({ lat: null, lng: null }),
        spots: [],
        excursions: [],
      });

      expect(emptyMap).toBeNull();
    });
  });
});
