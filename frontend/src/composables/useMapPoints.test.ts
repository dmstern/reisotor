// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { computed, ref } from 'vue';
import { useMapPoints } from './useMapPoints';
import { useSpotsStore } from '../stores/spots';
import { useExcursionsStore } from '../stores/excursions';
import { useTripStore } from '../stores/trip';
import { useDrawersStore } from '../stores/drawers';
import { api } from '../api/client';
import type { Excursion, ScheduleItem, Spot, TravelItem, Trip } from '../api/types';

class MockEventSource {
  addEventListener = vi.fn();
  removeEventListener = vi.fn();
  close = vi.fn();
}
vi.stubGlobal('EventSource', MockEventSource);

describe('useMapPoints', () => {
  beforeEach(() => {
    vi.spyOn(api, 'get').mockResolvedValue([]);
    setActivePinia(createPinia());
  });

  it('aggregates spots into points and filters out missing coordinates', () => {
    const spotsStore = useSpotsStore();
    spotsStore.spots = [
      {
        id: 1,
        trip_id: 1,
        title: 'Eiffelturm',
        category: 'Aktivität',
        lat: 48.8584,
        lng: 2.2945,
        done: 0,
        is_home: 0,
      },
      {
        id: 2,
        trip_id: 1,
        title: 'Ohne Koordinaten',
        category: 'Aktivität',
        lat: null,
        lng: null,
        done: 0,
        is_home: 0,
      },
    ] as unknown as Spot[];

    const travelItems = computed<TravelItem[]>(() => []);
    const scheduleItems = ref<ScheduleItem[]>([]);
    const excursionPhotoPoints = ref([]);
    const allTripPhotoPoints = ref([]);

    const { points, filteredPoints } = useMapPoints({
      travelItems,
      scheduleItems,
      excursionPhotoPoints,
      allTripPhotoPoints,
    });

    expect(points.value.length).toBe(1);
    expect(points.value[0].title).toBe('Eiffelturm');
    expect(points.value[0].origin).toBe('spot');
    expect(filteredPoints.value.length).toBe(1);
  });

  it('filters points by category and status', () => {
    const spotsStore = useSpotsStore();
    spotsStore.spots = [
      {
        id: 1,
        trip_id: 1,
        title: 'Spot 1',
        category: 'Aktivität',
        lat: 48.1,
        lng: 11.5,
        done: 1,
        is_home: 0,
      },
      {
        id: 2,
        trip_id: 1,
        title: 'Spot 2',
        category: 'Restaurant',
        lat: 48.2,
        lng: 11.6,
        done: 0,
        is_home: 0,
      },
    ] as unknown as Spot[];

    const travelItems = computed<TravelItem[]>(() => []);
    const scheduleItems = ref<ScheduleItem[]>([]);
    const excursionPhotoPoints = ref([]);
    const allTripPhotoPoints = ref([]);
    const categoryFilter = ref<string[]>(['Aktivität']);
    const statusFilter = ref<('planned' | 'unplanned' | 'done')[]>(['done']);

    const { filteredPoints } = useMapPoints({
      travelItems,
      scheduleItems,
      excursionPhotoPoints,
      allTripPhotoPoints,
      categoryFilter,
      statusFilter,
    });

    expect(filteredPoints.value.length).toBe(1);
    expect(filteredPoints.value[0].title).toBe('Spot 1');
  });

  it('computes vacationDays and dayHasContent correctly', () => {
    const tripStore = useTripStore();
    tripStore.trips = [
      {
        id: 1,
        name: 'Paris',
        start_date: '2026-06-01',
        end_date: '2026-06-03',
        destination: 'Paris',
        role: 'owner',
      },
    ] as unknown as Trip[];
    tripStore.currentTripId = 1;

    const travelItems = computed<TravelItem[]>(() => [
      {
        id: 1,
        date: '2026-06-01',
        type: 'flight',
        title: 'Flug',
      } as unknown as TravelItem,
    ]);
    const scheduleItems = ref<ScheduleItem[]>([]);
    const excursionPhotoPoints = ref([]);
    const allTripPhotoPoints = ref([]);

    const { vacationDays, dayHasContent, toggleDayFocus } = useMapPoints({
      travelItems,
      scheduleItems,
      excursionPhotoPoints,
      allTripPhotoPoints,
    });

    expect(vacationDays.value).toEqual(['2026-06-01', '2026-06-02', '2026-06-03']);
    expect(dayHasContent('2026-06-01')).toBe(true);
    expect(dayHasContent('2026-06-02')).toBe(false);

    const drawers = useDrawersStore();
    toggleDayFocus('2026-06-01');
    expect(drawers.mapFocusDate).toBe('2026-06-01');
    toggleDayFocus('2026-06-01');
    expect(drawers.mapFocusDate).toBeNull();
  });

  it('splits filteredPoints into vacationPoints and homePoints based on is_home', () => {
    const spotsStore = useSpotsStore();
    spotsStore.spots = [
      {
        id: 1,
        trip_id: 1,
        title: 'Strandhotel',
        category: 'Unterkunft',
        lat: 38.7,
        lng: -9.1,
        done: 0,
        is_home: 0,
      },
      {
        id: 2,
        trip_id: 1,
        title: 'Heimatflughafen',
        category: 'Flughafen',
        lat: 50.0,
        lng: 8.5,
        done: 0,
        is_home: 1,
      },
    ] as unknown as Spot[];

    const travelItems = computed<TravelItem[]>(() => []);
    const scheduleItems = ref<ScheduleItem[]>([]);
    const excursionPhotoPoints = ref([]);
    const allTripPhotoPoints = ref([]);

    const { vacationPoints, homePoints } = useMapPoints({
      travelItems,
      scheduleItems,
      excursionPhotoPoints,
      allTripPhotoPoints,
    });

    expect(vacationPoints.value.map((p) => p.title)).toEqual(['Strandhotel']);
    expect(homePoints.value.map((p) => p.title)).toEqual(['Heimatflughafen']);
  });

  it('returns linked tracks and their points for the focused excursion', async () => {
    const { useExcursionsStore } = await import('../stores/excursions');
    const { useTracksStore } = await import('../stores/tracks');
    const excursionsStore = useExcursionsStore();
    const tracksStore = useTracksStore();
    const drawers = useDrawersStore();

    excursionsStore.excursions = [
      {
        id: 10,
        trip_id: 1,
        title: 'Gipfeltour',
        spot_ids: [],
        legs: [],
        done: 0,
      },
    ] as never;

    tracksStore.tracks = [
      {
        id: 101,
        trip_id: 1,
        user_id: 1,
        excursion_id: 10,
        title: 'Aufstieg',
        visibility: 'shared',
        started_at: '',
        ended_at: '',
      },
      {
        id: 102,
        trip_id: 1,
        user_id: 1,
        excursion_id: 99,
        title: 'Andere Tour',
        visibility: 'shared',
        started_at: '',
        ended_at: '',
      },
    ] as never;

    tracksStore.pointsByTrack = {
      101: [
        { id: 1, track_id: 101, lat: 47.0, lng: 11.0, recorded_at: '2026-06-01T08:00:00Z' },
        { id: 2, track_id: 101, lat: 47.1, lng: 11.1, recorded_at: '2026-06-01T09:00:00Z' },
      ],
    } as never;

    drawers.mapFocusExcursionId = 10;

    const { focusedExcursionTracks, focusedExcursionTracksWithPoints } = useMapPoints({
      travelItems: computed<TravelItem[]>(() => []),
      scheduleItems: ref<ScheduleItem[]>([]),
      excursionPhotoPoints: ref([]),
      allTripPhotoPoints: ref([]),
    });

    expect(focusedExcursionTracks.value.map((track) => track.id)).toEqual([101]);
    expect(focusedExcursionTracksWithPoints.value).toHaveLength(1);
    expect(focusedExcursionTracksWithPoints.value[0].points).toHaveLength(2);
  });

  it('berücksichtigt spot.dates für den Geplant-Statusfilter und dayHasContent (#800)', () => {
    const spotsStore = useSpotsStore();
    spotsStore.spots = [
      {
        id: 1,
        trip_id: 1,
        title: 'Geplanter Spot',
        category: 'Aktivität',
        lat: 38.7,
        lng: -9.1,
        done: 0,
        is_home: 0,
        dates: [{ id: 10, trip_id: 1, spot_id: 1, date: '2026-06-02', done: 0 }],
      },
      {
        id: 2,
        trip_id: 1,
        title: 'Ungeplanter Spot',
        category: 'Aktivität',
        lat: 38.71,
        lng: -9.11,
        done: 0,
        is_home: 0,
        dates: [],
      },
    ] as unknown as Spot[];

    const statusFilter = ref<('planned' | 'unplanned' | 'done')[]>(['planned']);
    const { filteredPoints, dayHasContent } = useMapPoints({
      travelItems: computed<TravelItem[]>(() => []),
      scheduleItems: ref<ScheduleItem[]>([]),
      excursionPhotoPoints: ref([]),
      allTripPhotoPoints: ref([]),
      statusFilter,
    });

    expect(filteredPoints.value.map((point) => point.title)).toEqual(['Geplanter Spot']);
    expect(dayHasContent('2026-06-02')).toBe(true);
    expect(dayHasContent('2026-06-03')).toBe(false);
  });

  it('filtert Karten-Marker konsistent nach primaryStatus inkl. Tour- und Kalender-Status (#934)', () => {
    const spotsStore = useSpotsStore();
    const excursionsStore = useExcursionsStore();

    spotsStore.spots = [
      {
        id: 1,
        trip_id: 1,
        title: 'Geplant über Datum',
        category: 'Aktivität',
        lat: 38.7,
        lng: -9.1,
        done: 0,
        is_home: 0,
        dates: [{ id: 10, trip_id: 1, spot_id: 1, date: '2026-06-02', done: 0 }],
      },
      {
        id: 2,
        trip_id: 1,
        title: 'Gemacht über Tour',
        category: 'Aktivität',
        lat: 38.71,
        lng: -9.11,
        done: 0,
        is_home: 0,
        dates: [],
      },
      {
        id: 3,
        trip_id: 1,
        title: 'Geplant über Kalender',
        category: 'Aktivität',
        lat: 38.72,
        lng: -9.12,
        done: 0,
        is_home: 0,
        dates: [],
      },
    ] as unknown as Spot[];

    excursionsStore.excursions = [
      {
        id: 50,
        trip_id: 1,
        title: 'Abgeschlossene Tour',
        date: '2026-06-03',
        done: 1,
        spot_ids: [2],
      } as unknown as Excursion,
    ];

    const scheduleItems = ref<ScheduleItem[]>([
      {
        id: 70,
        trip_id: 1,
        date: '2026-06-04',
        title: 'Kalendertermin',
        spot_id: 3,
        done: 0,
      } as unknown as ScheduleItem,
    ]);

    const statusFilter = ref<('planned' | 'unplanned' | 'done')[]>(['planned']);
    const { filteredPoints } = useMapPoints({
      travelItems: computed<TravelItem[]>(() => []),
      scheduleItems,
      excursionPhotoPoints: ref([]),
      allTripPhotoPoints: ref([]),
      statusFilter,
    });

    expect(filteredPoints.value.map((point) => point.title)).toEqual([
      'Geplant über Datum',
      'Geplant über Kalender',
    ]);

    statusFilter.value = ['done'];
    expect(filteredPoints.value.map((point) => point.title)).toEqual(['Gemacht über Tour']);
  });

  it('filters spots, accommodations, and travel items by areaFilter and statusFilter', () => {
    const spotsStore = useSpotsStore();
    spotsStore.spots = [
      {
        id: 1,
        trip_id: 1,
        title: 'Zuhause',
        category: 'Unterkunft',
        lat: 48.1,
        lng: 11.5,
        done: 1,
        is_home: 1,
      },
      {
        id: 2,
        trip_id: 1,
        title: 'Hotel Lissabon',
        category: 'Unterkunft',
        lat: 38.72,
        lng: -9.14,
        done: 0,
        is_home: 0,
      },
    ] as unknown as Spot[];

    const travelItems = computed<TravelItem[]>(() => [
      {
        id: 10,
        trip_id: 1,
        title: 'Hinflug',
        type: 'Flug',
        from_location: 'München',
        to_location: 'Lissabon',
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
        from_lat: 48.35,
        from_lng: 11.78,
        to_maps_link: null,
        to_lat: 38.77,
        to_lng: -9.13,
        role: 'arrival',
        from_place_id: null,
        to_place_id: null,
        done: true,
      },
    ]);

    const areaFilter = ref<('vacation' | 'home')[]>(['vacation']);
    const statusFilter = ref<('planned' | 'unplanned' | 'done')[]>([]);
    const { filteredPoints, accommodationPoints } = useMapPoints({
      travelItems,
      scheduleItems: ref([]),
      excursionPhotoPoints: ref([]),
      allTripPhotoPoints: ref([]),
      areaFilter,
      statusFilter,
    });

    expect(filteredPoints.value.map((point) => point.title)).toEqual([
      'Hinflug (Ankunft)',
      'Hotel Lissabon',
    ]);
    expect(accommodationPoints.value.map((point) => point.title)).toEqual(['Hotel Lissabon']);

    statusFilter.value = ['done'];
    expect(filteredPoints.value.map((point) => point.title)).toEqual(['Hinflug (Ankunft)']);
    expect(accommodationPoints.value).toEqual([]);

    areaFilter.value = ['home'];
    expect(filteredPoints.value.map((point) => point.title)).toEqual([
      'Hinflug (Abflug/Abfahrt)',
      'Zuhause',
    ]);
    expect(accommodationPoints.value.map((point) => point.title)).toEqual(['Zuhause']);
  });

  it('includes allTripPhotoPoints in filteredPoints when showPhotos is true, but excludes location points from vacationPoints and homePoints', () => {
    const spotsStore = useSpotsStore();
    spotsStore.spots = [
      {
        id: 1,
        trip_id: 1,
        title: 'Strand',
        category: 'Strand',
        lat: 38.7,
        lng: -9.1,
        done: 0,
        is_home: 0,
      },
      {
        id: 2,
        trip_id: 1,
        title: 'Heimatbahnhof',
        category: 'Transport',
        lat: 50.0,
        lng: 8.5,
        done: 0,
        is_home: 1,
      },
    ] as unknown as Spot[];

    const showPhotos = ref(true);
    const allTripPhotoPoints = ref([
      {
        key: 'all-photo-1',
        origin: 'location' as const,
        lat: 38.72,
        lng: -9.14,
        title: 'Urlaubsfoto',
        category: 'Foto',
        icon: { id: 'photo', emoji: '📸', outline: {} as never },
        color: '#9141ac',
      },
    ]);

    const { filteredPoints, vacationPoints, homePoints } = useMapPoints({
      travelItems: computed<TravelItem[]>(() => []),
      scheduleItems: ref<ScheduleItem[]>([]),
      excursionPhotoPoints: ref([]),
      allTripPhotoPoints,
      showPhotos,
    });

    expect(filteredPoints.value.map((point) => point.key)).toEqual([
      'spot-1',
      'spot-2',
      'all-photo-1',
    ]);
    expect(vacationPoints.value.map((point) => point.key)).toEqual(['spot-1']);
    expect(homePoints.value.map((point) => point.key)).toEqual(['spot-2']);

    showPhotos.value = false;
    expect(filteredPoints.value.map((point) => point.key)).toEqual(['spot-1', 'spot-2']);
  });
});
