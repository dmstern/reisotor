// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { computed, ref } from 'vue';
import {
  useLeafletTripMap,
  calcFitBoundsPadding,
  trackPlaybackIcon,
  TRACK_START_ICON,
  TRACK_GOAL_ICON,
  getDefaultMapCenterAndZoom,
  FALLBACK_CENTER,
  FALLBACK_ZOOM,
  DEFAULT_TRIP_ZOOM,
} from './useLeafletTripMap';
import { useTripStore } from '../stores/trip';
import { useSpotsStore } from '../stores/spots';
import { useExcursionsStore } from '../stores/excursions';
import leaflet from 'leaflet';
import type { Excursion, Spot, TrackPoint, TravelItem, Trip } from '../api/types';
import type { MapPoint } from './useMapPoints';

describe('useLeafletTripMap', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('getDefaultMapCenterAndZoom falls back to Europe when trip has no coordinates', () => {
    expect(getDefaultMapCenterAndZoom(null)).toEqual({
      center: [FALLBACK_CENTER.lat, FALLBACK_CENTER.lng],
      zoom: FALLBACK_ZOOM,
    });
    expect(getDefaultMapCenterAndZoom({ lat: null, lng: null })).toEqual({
      center: [FALLBACK_CENTER.lat, FALLBACK_CENTER.lng],
      zoom: FALLBACK_ZOOM,
    });
  });

  it('getDefaultMapCenterAndZoom uses trip destination coordinates when available', () => {
    expect(getDefaultMapCenterAndZoom({ lat: 41.9, lng: 12.5 })).toEqual({
      center: [41.9, 12.5],
      zoom: DEFAULT_TRIP_ZOOM,
    });
  });

  it('initializes map with Europe default view when trip has no coordinates and no points', () => {
    const tripStore = useTripStore();
    vi.spyOn(tripStore, 'currentTrip', 'get').mockReturnValue({
      id: 1,
      name: 'Urlaub ohne Ort',
      destination: null,
      lat: null,
      lng: null,
      start_date: null,
      end_date: null,
      maps_link: null,
      image_url: null,
      packing_category_required: 0,
      weather_model: 'best_match',
    } as Trip);

    const mapEl = document.createElement('div');
    document.body.appendChild(mapEl);

    const leafletTripMap = useLeafletTripMap({
      travelItems: computed(() => []),
      points: computed(() => []),
      filteredPoints: computed(() => []),
      vacationPoints: computed(() => []),
      homePoints: computed(() => []),
      visiblePoints: computed(() => []),
      accommodationPoints: computed(() => []),
      focusedExcursion: computed(() => null),
      focusedTrack: computed(() => null),
      focusedTrackPoints: computed(() => []),
      focusedExcursionTracks: computed(() => []),
      activePlaybackTrack: computed(() => null),
      activePlaybackTrackPoints: computed(() => []),
      focusedDateStations: computed(() => []),
      excursionPhotoPoints: ref([]),
      allTripPhotoPoints: ref([]),
      ownPosition: ref(null),
      ownHeading: ref(null),
      currentBearing: ref(0),
      users: ref([]),
      trackPlaybackProgress: ref(0),
      onPointClick: vi.fn(),
    });

    leafletTripMap.initMap(mapEl);

    // Leaflet map is loaded immediately, does NOT throw 'Set map center and zoom first'
    expect(() => leafletTripMap.fitAll()).not.toThrow();
    expect(leafletTripMap.getBounds()).toBeDefined();

    leafletTripMap.destroyMap();
    mapEl.remove();
  });

  it('initializes map with trip destination coordinates when present', () => {
    const tripStore = useTripStore();
    vi.spyOn(tripStore, 'currentTrip', 'get').mockReturnValue({
      id: 2,
      name: 'Italien Reise',
      destination: 'Rom',
      lat: 41.9028,
      lng: 12.4964,
      start_date: null,
      end_date: null,
      maps_link: null,
      image_url: null,
      packing_category_required: 0,
      weather_model: 'best_match',
    } as Trip);

    const mapEl = document.createElement('div');
    document.body.appendChild(mapEl);

    const leafletTripMap = useLeafletTripMap({
      travelItems: computed(() => []),
      points: computed(() => []),
      filteredPoints: computed(() => []),
      vacationPoints: computed(() => []),
      homePoints: computed(() => []),
      visiblePoints: computed(() => []),
      accommodationPoints: computed(() => []),
      focusedExcursion: computed(() => null),
      focusedTrack: computed(() => null),
      focusedTrackPoints: computed(() => []),
      focusedExcursionTracks: computed(() => []),
      activePlaybackTrack: computed(() => null),
      activePlaybackTrackPoints: computed(() => []),
      focusedDateStations: computed(() => []),
      excursionPhotoPoints: ref([]),
      allTripPhotoPoints: ref([]),
      ownPosition: ref(null),
      ownHeading: ref(null),
      currentBearing: ref(0),
      users: ref([]),
      trackPlaybackProgress: ref(0),
      onPointClick: vi.fn(),
    });

    leafletTripMap.initMap(mapEl);

    expect(() => leafletTripMap.fitAll()).not.toThrow();

    leafletTripMap.destroyMap();
    mapEl.remove();
  });

  it('exports valid track marker icons and creates div icon for playback', () => {
    expect(TRACK_START_ICON.id).toBe('flag');
    expect(TRACK_GOAL_ICON.id).toBe('target');

    const icon = trackPlaybackIcon();
    expect(icon).toBeDefined();
    expect(icon.options.html).toContain('track-playback-marker');
  });

  it('provides camera fitting and rendering methods without errors when uninitialized', () => {
    const travelItems = computed<TravelItem[]>(() => []);
    const points = computed<MapPoint[]>(() => []);
    const filteredPoints = computed<MapPoint[]>(() => []);
    const vacationPoints = computed<MapPoint[]>(() => []);
    const homePoints = computed<MapPoint[]>(() => []);
    const visiblePoints = computed<MapPoint[]>(() => []);
    const accommodationPoints = computed<MapPoint[]>(() => []);
    const focusedExcursion = computed(() => null);
    const focusedTrack = computed(() => null);
    const focusedTrackPoints = computed(() => []);
    const focusedDateStations = computed(() => []);
    const excursionPhotoPoints = ref<MapPoint[]>([]);
    const allTripPhotoPoints = ref<MapPoint[]>([]);
    const ownPosition = ref(null);
    const ownHeading = ref(null);
    const currentBearing = ref(0);
    const users = ref([]);
    const trackPlaybackProgress = ref(0);
    const onPointClick = vi.fn();

    const leafletTripMap = useLeafletTripMap({
      travelItems,
      points,
      filteredPoints,
      vacationPoints,
      homePoints,
      visiblePoints,
      accommodationPoints,
      focusedExcursion,
      focusedTrack,
      focusedTrackPoints,
      focusedExcursionTracks: computed(() => []),
      activePlaybackTrack: computed(() => null),
      activePlaybackTrackPoints: computed(() => []),
      focusedDateStations,
      excursionPhotoPoints,
      allTripPhotoPoints,
      ownPosition,
      ownHeading,
      currentBearing,
      users,
      trackPlaybackProgress,
      onPointClick,
    });

    expect(() => {
      leafletTripMap.fitAll();
      leafletTripMap.fitVacation();
      leafletTripMap.fitHome();
      leafletTripMap.fitAccommodations();
      leafletTripMap.fitAllPhotos();
      leafletTripMap.focusCategory('Sonstiges');
      leafletTripMap.renderMarkers();
      leafletTripMap.renderRoutes();
      leafletTripMap.renderTracks();
      leafletTripMap.renderPositions();
      leafletTripMap.updateTrackPlaybackMarker();
    }).not.toThrow();
  });

  it('calculates generous centered padding for photos with room for focus banner and day strip', () => {
    // Foto-Fokus: Mindestens 190px oben (unter Fokus-Banner), 120px unten (über Day-Strip), 90px links/rechts
    const padding = calcFitBoundsPadding({
      isPhotos: true,
      hasFocusBanner: true,
      coveredLeftPx: 0,
      coveredBottomPx: 0,
      mapSize: { x: 1200, y: 800 },
    });

    expect(padding.paddingTop).toBe(190);
    expect(padding.paddingBottom).toBe(120);
    expect(padding.paddingLeft).toBe(90);
    expect(padding.paddingRight).toBe(90);
  });

  it('incorporates coveredLeftPx and coveredBottomPx with photo margins', () => {
    const padding = calcFitBoundsPadding({
      isPhotos: true,
      hasFocusBanner: true,
      coveredLeftPx: 400,
      coveredBottomPx: 200,
      mapSize: { x: 1400, y: 900 },
    });

    expect(padding.paddingLeft).toBe(400 + 90);
    expect(padding.paddingBottom).toBe(200 + 48);
    expect(padding.paddingTop).toBe(190);
    expect(padding.paddingRight).toBe(90);
  });

  it('scales down padding on small screens to prevent map clipping', () => {
    // 300px Höhe -> max 75% = 225px. 190 + 120 = 310 > 225
    const padding = calcFitBoundsPadding({
      isPhotos: true,
      hasFocusBanner: true,
      mapSize: { x: 200, y: 300 },
    });

    expect(padding.paddingTop + padding.paddingBottom).toBeLessThanOrEqual(225);
    expect(padding.paddingLeft + padding.paddingRight).toBeLessThanOrEqual(150);
  });

  it('uses standard padding when not in photo mode', () => {
    const standard = calcFitBoundsPadding({
      isPhotos: false,
      coveredLeftPx: 0,
      coveredBottomPx: 0,
      mapSize: { x: 1000, y: 800 },
    });
    expect(standard.paddingTop).toBe(32);
    expect(standard.paddingBottom).toBe(32);
    expect(standard.paddingLeft).toBe(32);
    expect(standard.paddingRight).toBe(32);
  });

  it('activates a rendered POI marker via Enter and Space keydown but not Escape', () => {
    const mapEl = document.createElement('div');
    document.body.appendChild(mapEl);

    const point: MapPoint = {
      key: 'spot-42',
      origin: 'spot',
      title: 'Castelo de São Jorge',
      category: 'Aussichtspunkt',
      lat: 38.7139,
      lng: -9.1334,
      icon: TRACK_START_ICON,
      color: '#9141ac',
      homeSide: false,
    };
    const onPointClick = vi.fn();

    const leafletTripMap = useLeafletTripMap({
      travelItems: computed(() => []),
      points: computed(() => [point]),
      filteredPoints: computed(() => [point]),
      vacationPoints: computed(() => [point]),
      homePoints: computed(() => []),
      visiblePoints: computed(() => [point]),
      accommodationPoints: computed(() => []),
      focusedExcursion: computed(() => null),
      focusedTrack: computed(() => null),
      focusedTrackPoints: computed(() => []),
      focusedExcursionTracks: computed(() => []),
      activePlaybackTrack: computed(() => null),
      activePlaybackTrackPoints: computed(() => []),
      focusedDateStations: computed(() => []),
      excursionPhotoPoints: ref([]),
      allTripPhotoPoints: ref([]),
      ownPosition: ref(null),
      ownHeading: ref(null),
      currentBearing: ref(0),
      users: ref([]),
      trackPlaybackProgress: ref(0),
      onPointClick,
    });

    leafletTripMap.initMap(mapEl);
    leafletTripMap.renderMarkers();

    const markerEl = mapEl.querySelector<HTMLElement>('.leaflet-marker-icon');
    expect(markerEl).not.toBeNull();

    markerEl!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(onPointClick).toHaveBeenCalledTimes(1);
    expect(onPointClick).toHaveBeenLastCalledWith(point);

    markerEl!.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    expect(onPointClick).toHaveBeenCalledTimes(2);
    expect(onPointClick).toHaveBeenLastCalledWith(point);

    markerEl!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(onPointClick).toHaveBeenCalledTimes(2);

    leafletTripMap.destroyMap();
    mapEl.remove();
  });

  it('filters excursion and travel routes by statusFilter and areaFilter', () => {
    const mapEl = document.createElement('div');
    document.body.appendChild(mapEl);

    const spotsStore = useSpotsStore();
    spotsStore.spots = [
      {
        id: 1,
        trip_id: 1,
        title: 'Zuhause',
        category: 'Sonstiges',
        lat: 48.1,
        lng: 11.5,
        is_home: 1,
      },
      {
        id: 2,
        trip_id: 1,
        title: 'Spot A',
        category: 'Aktivität',
        lat: 38.71,
        lng: -9.13,
        is_home: 0,
      },
      {
        id: 3,
        trip_id: 1,
        title: 'Spot B',
        category: 'Aktivität',
        lat: 38.72,
        lng: -9.14,
        is_home: 0,
      },
    ] as unknown as Spot[];

    const excursionsStore = useExcursionsStore();
    excursionsStore.excursions = [
      {
        id: 100,
        trip_id: 1,
        title: 'Gemachte Tour',
        date: '2026-06-02',
        done: 1,
        role: null,
        spot_ids: [2, 3],
      },
      {
        id: 101,
        trip_id: 1,
        title: 'Ungeplante Tour',
        date: null,
        done: 0,
        role: null,
        spot_ids: [2, 3],
      },
      {
        id: 102,
        trip_id: 1,
        title: 'Gemischte Tour',
        date: '2026-06-03',
        done: 1,
        role: null,
        spot_ids: [1, 2],
      },
    ] as unknown as Excursion[];

    const travelItems = computed<TravelItem[]>(() => [
      {
        id: 200,
        trip_id: 1,
        title: 'Anreise',
        type: 'Flug',
        from_location: 'Zuhause',
        to_location: 'Spot A',
        date: '2026-06-01',
        departure_time: null,
        arrival_time: null,
        checkin_info: null,
        amount: null,
        paid_by_user_id: null,
        luggage: null,
        seat: null,
        link: null,
        note: null,
        note_format: 'plain',
        budget_expense_id: null,
        from_maps_link: null,
        from_lat: 48.1,
        from_lng: 11.5,
        to_maps_link: null,
        to_lat: 38.71,
        to_lng: -9.13,
        role: 'arrival',
        from_place_id: 1,
        to_place_id: 2,
        done: true,
      },
      {
        id: 201,
        trip_id: 1,
        title: 'Transfer vor Ort',
        type: 'Zug',
        from_location: 'Spot A',
        to_location: 'Spot B',
        date: '2026-06-02',
        departure_time: null,
        arrival_time: null,
        checkin_info: null,
        amount: null,
        paid_by_user_id: null,
        luggage: null,
        seat: null,
        link: null,
        note: null,
        note_format: 'plain',
        budget_expense_id: null,
        from_maps_link: null,
        from_lat: 38.71,
        from_lng: -9.13,
        to_maps_link: null,
        to_lat: 38.72,
        to_lng: -9.14,
        role: 'onward',
        from_place_id: 2,
        to_place_id: 3,
        done: true,
      },
    ]);

    const statusFilter = ref<('planned' | 'unplanned' | 'done')[]>([]);
    const areaFilter = ref<('vacation' | 'home')[]>([]);

    const leafletTripMap = useLeafletTripMap({
      statusFilter,
      areaFilter,
      travelItems,
      points: computed(() => []),
      filteredPoints: computed(() => []),
      vacationPoints: computed(() => []),
      homePoints: computed(() => []),
      visiblePoints: computed(() => []),
      accommodationPoints: computed(() => []),
      focusedExcursion: computed(() => null),
      focusedTrack: computed(() => null),
      focusedTrackPoints: computed(() => []),
      focusedExcursionTracks: computed(() => []),
      activePlaybackTrack: computed(() => null),
      activePlaybackTrackPoints: computed(() => []),
      focusedDateStations: computed(() => []),
      excursionPhotoPoints: ref([]),
      allTripPhotoPoints: ref([]),
      ownPosition: ref(null),
      ownHeading: ref(null),
      currentBearing: ref(0),
      users: ref([]),
      trackPlaybackProgress: ref(0),
      onPointClick: vi.fn(),
    });

    leafletTripMap.initMap(mapEl);

    // Ohne Filter: 2 Reise-Etappen + 3 Touren = 5 Routen
    leafletTripMap.renderRoutes();
    const unfilteredPaths = mapEl.querySelectorAll('path.leaflet-interactive').length;
    expect(unfilteredPaths).toBe(5);

    // Nur "Gemacht": Ungeplante Tour (101) entfällt → 4 Routen
    statusFilter.value = ['done'];
    leafletTripMap.renderRoutes();
    expect(mapEl.querySelectorAll('path.leaflet-interactive').length).toBe(4);

    // Nur "Gemacht" + "Urlaubsort": Anreise (200) & Gemischte Tour (102) entfallen → 2 Routen
    areaFilter.value = ['vacation'];
    leafletTripMap.renderRoutes();
    expect(mapEl.querySelectorAll('path.leaflet-interactive').length).toBe(2);

    leafletTripMap.destroyMap();
    mapEl.remove();
  });

  it('recenterActiveFocus fits bounds for focusedTrack only when includeFocusedTrack is true (default)', () => {
    const mapEl = document.createElement('div');
    document.body.appendChild(mapEl);
    vi.spyOn(mapEl, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 800,
      bottom: 600,
      width: 800,
      height: 600,
      toJSON: () => ({}),
    });

    const focusedTrack = computed(() => ({ id: 42, title: 'Ridge Trail' }) as never);
    const focusedTrackPoints = computed<TrackPoint[]>(() => [
      { id: 1, track_id: 42, lat: 47.0, lng: 8.0, ele: 1000, recorded_at: '', accuracy: null },
      { id: 2, track_id: 42, lat: 47.1, lng: 8.1, ele: 1200, recorded_at: '', accuracy: null },
    ]);

    const leafletTripMap = useLeafletTripMap({
      travelItems: computed(() => []),
      points: computed(() => []),
      filteredPoints: computed(() => []),
      vacationPoints: computed(() => []),
      homePoints: computed(() => []),
      visiblePoints: computed(() => []),
      accommodationPoints: computed(() => []),
      focusedExcursion: computed(() => null),
      focusedTrack,
      focusedTrackPoints,
      focusedExcursionTracks: computed(() => []),
      activePlaybackTrack: computed(() => null),
      activePlaybackTrackPoints: computed(() => []),
      focusedDateStations: computed(() => []),
      excursionPhotoPoints: ref([]),
      allTripPhotoPoints: ref([]),
      ownPosition: ref(null),
      ownHeading: ref(null),
      currentBearing: ref(0),
      users: ref([]),
      trackPlaybackProgress: ref(0),
      onPointClick: vi.fn(),
    });

    const fitBoundsSpy = vi.spyOn(leaflet.Map.prototype, 'fitBounds');
    leafletTripMap.initMap(mapEl);
    fitBoundsSpy.mockClear();

    // Explicit false skips focusedTrack recentering (used inside renderMarkers)
    leafletTripMap.recenterActiveFocus(false);
    expect(fitBoundsSpy).not.toHaveBeenCalled();

    // Default (true) recenters on the focusedTrack bounds
    leafletTripMap.recenterActiveFocus();
    expect(fitBoundsSpy).toHaveBeenCalledTimes(1);

    // Explicit true also recenters on the focusedTrack bounds
    leafletTripMap.recenterActiveFocus(true);
    expect(fitBoundsSpy).toHaveBeenCalledTimes(2);

    fitBoundsSpy.mockRestore();
    leafletTripMap.destroyMap();
    mapEl.remove();
  });

  it('fitToSpotIds respects filteredPoints when areaFilter is active and no-ops when none remain', () => {
    const mapEl = document.createElement('div');
    document.body.appendChild(mapEl);

    const vacationPoint: MapPoint = {
      key: 'spot-1',
      origin: 'spot',
      title: 'Urlaubs-Spot',
      category: 'Strand',
      lat: 38.7,
      lng: -9.1,
      icon: TRACK_START_ICON,
      color: '#9141ac',
      homeSide: false,
    };
    const homePoint: MapPoint = {
      key: 'spot-2',
      origin: 'spot',
      title: 'Heimat-Spot',
      category: 'Transport',
      lat: 52.5,
      lng: 13.4,
      icon: TRACK_START_ICON,
      color: '#9141ac',
      homeSide: true,
    };

    const areaFilter = ref<('vacation' | 'home')[]>(['vacation']);
    const leafletTripMap = useLeafletTripMap({
      travelItems: computed(() => []),
      points: computed(() => [vacationPoint, homePoint]),
      filteredPoints: computed(() =>
        areaFilter.value.includes('vacation') ? [vacationPoint] : []
      ),
      vacationPoints: computed(() => [vacationPoint]),
      homePoints: computed(() => [homePoint]),
      visiblePoints: computed(() => [vacationPoint]),
      accommodationPoints: computed(() => []),
      focusedExcursion: computed(() => null),
      focusedTrack: computed(() => null),
      focusedTrackPoints: computed(() => []),
      focusedExcursionTracks: computed(() => []),
      activePlaybackTrack: computed(() => null),
      activePlaybackTrackPoints: computed(() => []),
      focusedDateStations: computed(() => []),
      excursionPhotoPoints: ref([]),
      allTripPhotoPoints: ref([]),
      ownPosition: ref(null),
      ownHeading: ref(null),
      currentBearing: ref(0),
      users: ref([]),
      trackPlaybackProgress: ref(0),
      areaFilter,
      onPointClick: vi.fn(),
    });

    const setViewSpy = vi.spyOn(leaflet.Map.prototype, 'setView');
    const fitBoundsSpy = vi.spyOn(leaflet.Map.prototype, 'fitBounds');
    leafletTripMap.initMap(mapEl);
    setViewSpy.mockClear();
    fitBoundsSpy.mockClear();

    // Only vacationPoint matches filteredPoints; homePoint must be ignored
    leafletTripMap.fitToSpotIds([1, 2]);
    expect(fitBoundsSpy).not.toHaveBeenCalled();
    expect(setViewSpy).toHaveBeenCalledTimes(1);
    const [center] = setViewSpy.mock.calls[0] as [[number, number], number];
    expect(center).toEqual([38.7, -9.1]);

    // When areaFilter hides all requested spots, fitToSpotIds must no-op
    setViewSpy.mockClear();
    leafletTripMap.fitToSpotIds([2]);
    expect(setViewSpy).not.toHaveBeenCalled();
    expect(fitBoundsSpy).not.toHaveBeenCalled();

    setViewSpy.mockRestore();
    fitBoundsSpy.mockRestore();
    leafletTripMap.destroyMap();
    mapEl.remove();
  });
});
