// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { computed, effectScope, nextTick, ref } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { api } from '../api/client';
import type { Spot } from '../api/types';
import { useConnectivityStore } from '../stores/connectivity';
import { useSpotsStore } from '../stores/spots';
import {
  findMatchingSavedSpot,
  isViewportSignificantlyMoved,
  SEARCH_DEBOUNCE_MS,
  shouldOpenAccommodationDialog,
  useDrawerNearbySearch,
  type DrawerNearbyPlace,
  type DrawerSearchBounds,
} from './useDrawerNearbySearch';

function createBounds(overrides: Partial<DrawerSearchBounds> = {}): DrawerSearchBounds {
  return {
    south: 52.5,
    west: 13.38,
    north: 52.54,
    east: 13.44,
    center: { lat: 52.52, lng: 13.41 },
    zoom: 13,
    latSpanKm: 4.4,
    lngSpanKm: 4.1,
    ...overrides,
  };
}

function createSpot(overrides: Partial<Spot> = {}): Spot {
  return {
    id: 1,
    trip_id: 1,
    title: 'Café Mitte',
    image_url: 'https://tile.openstreetmap.org/15/17603/10742.png',
    category: 'Café',
    note: null,
    note_format: 'html',
    maps_link: 'https://www.google.com/maps/search/?api=1&query=52.52,13.41',
    lat: 52.52,
    lng: 13.41,
    is_home: 0,
    address: null,
    created_by: 1,
    ...overrides,
  } as Spot;
}

function createFetchJsonResponse(data: unknown, ok = true, status = 200) {
  return {
    ok,
    status,
    headers: {
      get: () => null,
    },
    json: async () => data,
  } as unknown as Response;
}

describe('useDrawerNearbySearch', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.useFakeTimers();
    const initFetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(createFetchJsonResponse({}));
    const connectivity = useConnectivityStore();
    connectivity.isOnline = true;
    connectivity.destroyListeners();
    initFetchSpy.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('debounces /api/places/search with visible bbox and calm camera reason', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      createFetchJsonResponse([
        {
          id: 'osm:1',
          name: 'Bar Central',
          formatted_address: 'Torstraße 1, Berlin',
          lat: 52.526,
          lng: 13.405,
          category: 'Bar',
        },
      ])
    );

    const onResultsReady = vi.fn();
    const query = ref('');
    const enabled = computed(() => true);
    const bounds = createBounds();

    const scope = effectScope();
    const search = scope.run(() =>
      useDrawerNearbySearch({
        query,
        enabled,
        tripId: 7,
        getVisibleBounds: () => bounds,
        fallbackCenter: computed(() => ({ lat: 52.5, lng: 13.4 })),
        onResultsReady,
      })
    )!;

    query.value = 'bars';
    await nextTick();
    expect(fetchSpy).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const calledUrl = String(fetchSpy.mock.calls[0][0]);
    expect(calledUrl).toContain('/api/places/search?');
    expect(calledUrl).toContain('q=bars');
    expect(calledUrl).toContain('bbox=52.50000%2C13.38000%2C52.54000%2C13.44000');
    expect(calledUrl).toContain('lat=52.52000');
    expect(calledUrl).toContain('lng=13.41000');

    expect(search.results.value).toHaveLength(1);
    expect(search.results.value[0].name).toBe('Bar Central');
    expect(onResultsReady).toHaveBeenCalledWith(search.results.value, 'debounce');
    scope.stop();
  });

  it('omits bbox and falls back to trip/accommodation center when map span > 50 km', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(createFetchJsonResponse([]));
    const query = ref('');
    const enabled = computed(() => true);
    const wideBounds = createBounds({ latSpanKm: 120, lngSpanKm: 95 });

    const scope = effectScope();
    scope.run(() =>
      useDrawerNearbySearch({
        query,
        enabled,
        tripId: 7,
        getVisibleBounds: () => wideBounds,
        fallbackCenter: computed(() => ({ lat: 48.137, lng: 11.575 })),
      })
    );

    query.value = 'museum';
    await nextTick();
    await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS);

    const calledUrl = String(fetchSpy.mock.calls[0][0]);
    expect(calledUrl).not.toContain('bbox=');
    expect(calledUrl).toContain('lat=48.13700');
    expect(calledUrl).toContain('lng=11.57500');
    scope.stop();
  });

  it('supports vegan & wheelchair attribute chips and keyword detection even with empty query', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(createFetchJsonResponse([]));
    const query = ref('');
    const enabled = computed(() => true);

    const scope = effectScope();
    const search = scope.run(() =>
      useDrawerNearbySearch({
        query,
        enabled,
        tripId: 7,
        getVisibleBounds: () => createBounds(),
        fallbackCenter: computed(() => null),
      })
    )!;

    search.setVeganFilter('only');
    await nextTick();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(String(fetchSpy.mock.calls[0][0])).toContain('vegan=only');

    search.setWheelchairFilter('yes');
    await nextTick();
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    const secondUrl = String(fetchSpy.mock.calls[1][0]);
    expect(secondUrl).toContain('vegan=only');
    expect(secondUrl).toContain('wheelchair=yes');

    search.resetFilters();
    query.value = 'vegane bars barrierefrei';
    await nextTick();
    expect(search.isKeywordVeganActive.value).toBe(true);
    expect(search.isKeywordWheelchairActive.value).toBe(true);
    await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS);

    const thirdUrl = String(fetchSpy.mock.calls[2][0]);
    expect(thirdUrl).toContain('vegan=true');
    expect(thirdUrl).toContain('wheelchair=true');
    scope.stop();
  });

  it('resolves pasted Maps, Booking, and Place links via /api/spots/preview with link camera reason', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      createFetchJsonResponse({
        name: 'Hotel Sonnenhof',
        address: 'Seestraße 10, Lindau',
        lat: 47.546,
        lng: 9.684,
        category: 'Unterkunft',
        amount: 340,
        startDate: '2026-07-01',
        endDate: '2026-07-04',
        sourceUrl: 'https://www.booking.com/hotel/de/sonnenhof.html',
        imageUrl: 'https://cdn.example.com/hotel.jpg',
      })
    );

    const onResultsReady = vi.fn();
    const query = ref('');
    const enabled = computed(() => true);

    const scope = effectScope();
    const search = scope.run(() =>
      useDrawerNearbySearch({
        query,
        enabled,
        tripId: 7,
        getVisibleBounds: () => createBounds(),
        fallbackCenter: computed(() => null),
        onResultsReady,
      })
    )!;

    query.value = 'https://www.booking.com/hotel/de/sonnenhof.html';
    await nextTick();
    await Promise.resolve();

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(String(fetchSpy.mock.calls[0][0])).toContain('/api/spots/preview?maps_link=');
    expect(search.results.value).toHaveLength(1);
    expect(search.results.value[0].source).toBe('booking_link');
    expect(shouldOpenAccommodationDialog(search.results.value[0])).toBe(true);
    expect(onResultsReady).toHaveBeenCalledWith(search.results.value, 'link');
    scope.stop();
  });

  it('cancels debounce on submitSearch() (Enter) and notifies submit camera reason', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      createFetchJsonResponse([
        {
          id: 'osm:9',
          name: 'Kino Royal',
          formatted_address: 'Hauptstraße 2',
          lat: 52.51,
          lng: 13.4,
        },
      ])
    );

    const onResultsReady = vi.fn();
    const query = ref('');
    const enabled = computed(() => true);

    const scope = effectScope();
    const search = scope.run(() =>
      useDrawerNearbySearch({
        query,
        enabled,
        tripId: 7,
        getVisibleBounds: () => createBounds(),
        fallbackCenter: computed(() => null),
        onResultsReady,
      })
    )!;

    query.value = 'kino';
    await nextTick();
    expect(fetchSpy).not.toHaveBeenCalled();

    search.submitSearch();
    await Promise.resolve();
    await Promise.resolve();

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(onResultsReady).toHaveBeenCalledWith(search.results.value, 'submit');
    scope.stop();
  });

  it('shows "In diesem Bereich suchen" only after significant viewport move or zoom', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(createFetchJsonResponse([]));
    const query = ref('');
    const enabled = computed(() => true);
    let currentBounds = createBounds();

    const scope = effectScope();
    const search = scope.run(() =>
      useDrawerNearbySearch({
        query,
        enabled,
        tripId: 7,
        getVisibleBounds: () => currentBounds,
        fallbackCenter: computed(() => null),
      })
    )!;

    query.value = 'cafe';
    await nextTick();
    await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS);
    expect(search.showSearchInAreaButton.value).toBe(false);

    // Minor shift (< 25%) does not trigger the button
    const minorMove = createBounds({ center: { lat: 52.522, lng: 13.412 } });
    expect(isViewportSignificantlyMoved(currentBounds, minorMove)).toBe(false);
    search.onMapViewportChange(minorMove);
    expect(search.showSearchInAreaButton.value).toBe(false);

    // Significant shift (> 25%) or zoom >= 1 triggers the button
    const majorMove = createBounds({ center: { lat: 52.55, lng: 13.41 } });
    expect(isViewportSignificantlyMoved(currentBounds, majorMove)).toBe(true);
    currentBounds = majorMove;
    search.onMapViewportChange(majorMove);
    expect(search.showSearchInAreaButton.value).toBe(true);

    search.searchInCurrentArea();
    await Promise.resolve();
    expect(search.showSearchInAreaButton.value).toBe(false);
    scope.stop();
  });

  it('detects existing saved spots within ~50m + similar name or matching link', () => {
    const spots = [
      createSpot({
        id: 11,
        title: 'Café Mitte',
        lat: 52.52,
        lng: 13.41,
        maps_link: 'https://www.google.com/maps/search/?api=1&query=52.52,13.41',
      }),
    ];

    const nearbyDuplicate: DrawerNearbyPlace = {
      key: 'osm:11',
      source: 'search',
      name: 'Café Mitte',
      formatted_address: 'Berlin',
      lat: 52.5202,
      lng: 13.4102,
    };

    const farPlace: DrawerNearbyPlace = {
      key: 'osm:12',
      source: 'search',
      name: 'Café Mitte',
      formatted_address: 'Berlin',
      lat: 52.53,
      lng: 13.42,
    };

    expect(findMatchingSavedSpot(nearbyDuplicate, spots)?.id).toBe(11);
    expect(findMatchingSavedSpot(farPlace, spots)).toBeNull();
  });

  it('serializes quickSavePlace against double clicks and enriches cover photo only if still default tile', async () => {
    const createdSpot = createSpot({
      id: 42,
      title: 'Bistro Verde',
      image_url: 'https://tile.openstreetmap.org/15/17603/10742.png',
    });

    const postSpy = vi.spyOn(api, 'post').mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      return createdSpot;
    });
    const putSpy = vi.spyOn(api, 'put').mockResolvedValue({
      ...createdSpot,
      image_url: 'https://cdn.example.com/bistro.jpg',
    });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      createFetchJsonResponse({
        name: 'Bistro Verde',
        imageUrl: 'https://cdn.example.com/bistro.jpg',
      })
    );

    const place: DrawerNearbyPlace = {
      key: 'osm:bistro',
      source: 'search',
      name: 'Bistro Verde',
      formatted_address: 'Hauptstraße 5',
      lat: 52.52,
      lng: 13.41,
      category: 'Restaurant',
      vegan: 'only',
    };

    const query = ref('');
    const enabled = computed(() => true);
    const scope = effectScope();
    const search = scope.run(() =>
      useDrawerNearbySearch({
        query,
        enabled,
        tripId: 7,
        getVisibleBounds: () => createBounds(),
        fallbackCenter: computed(() => null),
      })
    )!;

    search.results.value = [place];

    const p1 = search.quickSavePlace(place);
    const p2 = search.quickSavePlace(place);
    await vi.advanceTimersByTimeAsync(25);
    const [r1, r2] = await Promise.all([p1, p2]);

    expect(postSpy).toHaveBeenCalledTimes(1);
    expect(r1?.id).toBe(42);
    expect(r2?.id).toBe(42);
    expect(search.savedPlaceKeys.value.has(place.key)).toBe(true);

    // Wait for non-blocking background enrichment
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(putSpy).toHaveBeenCalledTimes(1);
    expect(putSpy.mock.calls[0][1]).toMatchObject({
      image_url: 'https://cdn.example.com/bistro.jpg',
    });
    scope.stop();
  });

  it('sets isOfflineError without calling fetch when offline', async () => {
    const connectivity = useConnectivityStore();
    connectivity.isOnline = false;
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const query = ref('');
    const enabled = computed(() => true);
    const scope = effectScope();
    const search = scope.run(() =>
      useDrawerNearbySearch({
        query,
        enabled,
        tripId: 7,
        getVisibleBounds: () => createBounds(),
        fallbackCenter: computed(() => null),
      })
    )!;

    query.value = 'museum';
    await nextTick();
    await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(search.isOfflineError.value).toBe(true);
    scope.stop();
  });

  it('aborts in-flight requests and resets results when disabled', async () => {
    const abortSpies: AbortSignal[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation((_url, init) => {
      if (init?.signal) {
        abortSpies.push(init.signal);
      }

      return new Promise(() => {
        // Never resolves unless aborted
      });
    });

    const query = ref('');
    const enabled = ref(true);
    const scope = effectScope();
    const search = scope.run(() =>
      useDrawerNearbySearch({
        query,
        enabled: computed(() => enabled.value),
        tripId: 7,
        getVisibleBounds: () => createBounds(),
        fallbackCenter: computed(() => null),
      })
    )!;

    query.value = 'bakery';
    await nextTick();
    await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS);
    expect(abortSpies).toHaveLength(1);
    expect(abortSpies[0].aborted).toBe(false);

    enabled.value = false;
    await nextTick();
    expect(abortSpies[0].aborted).toBe(true);
    expect(search.results.value).toEqual([]);
    scope.stop();
  });

  it('handles quickSavePlace API errors cleanly and clears savingKeys for retry', async () => {
    const createdSpot = createSpot({ id: 55, title: 'Retry Bistro' });
    const postSpy = vi
      .spyOn(api, 'post')
      .mockRejectedValueOnce(new Error('Network failed'))
      .mockResolvedValueOnce(createdSpot);

    const place: DrawerNearbyPlace = {
      key: 'osm:retry',
      source: 'search',
      name: 'Retry Bistro',
      formatted_address: 'Nebenstraße 3',
      lat: 52.52,
      lng: 13.41,
      imageUrl: 'https://cdn.example.com/retry.jpg',
    };

    const query = ref('');
    const enabled = computed(() => true);
    const scope = effectScope();
    const search = scope.run(() =>
      useDrawerNearbySearch({
        query,
        enabled,
        tripId: 7,
        getVisibleBounds: () => createBounds(),
        fallbackCenter: computed(() => null),
      })
    )!;

    search.results.value = [place];

    const firstAttempt = await search.quickSavePlace(place);
    expect(firstAttempt).toBeNull();
    expect(search.savingKeys.value.has(place.key)).toBe(false);
    expect(search.savedPlaceKeys.value.has(place.key)).toBe(false);

    const secondAttempt = await search.quickSavePlace(place);
    expect(secondAttempt?.id).toBe(55);
    expect(postSpy).toHaveBeenCalledTimes(2);
    expect(search.savedPlaceKeys.value.has(place.key)).toBe(true);
    scope.stop();
  });

  it('refreshes lastSearchedBounds after onResultsReady camera sync', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      createFetchJsonResponse([
        {
          id: 'osm:20',
          name: 'Remote Spot',
          formatted_address: 'Far away',
          lat: 52.58,
          lng: 13.5,
        },
      ])
    );

    let currentBounds = createBounds();
    const pannedBounds = createBounds({
      south: 52.56,
      west: 13.48,
      north: 52.6,
      east: 13.54,
      center: { lat: 52.58, lng: 13.51 },
    });

    const query = ref('');
    const enabled = computed(() => true);
    const scope = effectScope();
    const search = scope.run(() =>
      useDrawerNearbySearch({
        query,
        enabled,
        tripId: 7,
        getVisibleBounds: () => currentBounds,
        fallbackCenter: computed(() => null),
        onResultsReady: () => {
          currentBounds = pannedBounds;
        },
      })
    )!;

    query.value = 'remote';
    await nextTick();
    await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS);

    // Small movement from the new panned bounds must not trigger "Search in area"
    const tinyFollowUpMove = createBounds({
      south: 52.561,
      west: 13.481,
      north: 52.601,
      east: 13.541,
      center: { lat: 52.581, lng: 13.511 },
    });
    search.onMapViewportChange(tinyFollowUpMove);
    expect(search.showSearchInAreaButton.value).toBe(false);
    scope.stop();
  });

  it('preserves results and skips re-fetch when paused and resumed with same query', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      createFetchJsonResponse([
        {
          id: 'osm:pause-1',
          name: 'Pause Café',
          formatted_address: 'Hauptstraße 10',
          lat: 52.521,
          lng: 13.411,
        },
      ])
    );

    const query = ref('');
    const enabled = ref(true);
    const paused = ref(false);
    const scope = effectScope();
    const search = scope.run(() =>
      useDrawerNearbySearch({
        query,
        enabled: computed(() => enabled.value),
        paused: computed(() => paused.value),
        tripId: 7,
        getVisibleBounds: () => createBounds(),
        fallbackCenter: computed(() => null),
      })
    )!;

    query.value = 'cafe';
    await nextTick();
    await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(search.results.value).toHaveLength(1);
    expect(search.hasSearched.value).toBe(true);

    // Pause (e.g. opening SpotDetailView) keeps results and hides area pill
    search.onMapViewportChange(createBounds({ zoom: 16 }));
    expect(search.showSearchInAreaButton.value).toBe(true);
    paused.value = true;
    await nextTick();
    expect(search.results.value).toHaveLength(1);
    expect(search.hasSearched.value).toBe(true);
    expect(search.showSearchInAreaButton.value).toBe(false);

    // Resume (closing SpotDetailView) keeps results without re-fetching
    paused.value = false;
    await nextTick();
    await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(search.results.value).toHaveLength(1);
    expect(search.showSearchInAreaButton.value).toBe(true);

    // Disabling (switching away from Spots tab) still clears everything
    enabled.value = false;
    await nextTick();
    expect(search.results.value).toEqual([]);
    expect(search.hasSearched.value).toBe(false);
    scope.stop();
  });

  it('deduplicates saved spots via unsavedResults & matchedSavedSpotIds and clears activePlaceKey on registerSavedSpot', async () => {
    const spotsStore = useSpotsStore();
    spotsStore.spots = [
      createSpot({
        id: 11,
        trip_id: 7,
        title: 'Time Out Market',
        lat: 38.7071,
        lng: -9.1459,
        maps_link: 'https://www.google.com/maps/search/?api=1&query=38.7071,-9.1459',
      }),
    ];

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      createFetchJsonResponse([
        {
          id: 'osm:saved-1',
          name: 'Time Out Market',
          formatted_address: 'Av. 24 de Julho 49',
          lat: 38.7071,
          lng: -9.1459,
        },
        {
          id: 'osm:new-2',
          name: 'Café Gelo',
          formatted_address: 'Praça Dom Pedro IV 64',
          lat: 38.7138,
          lng: -9.1394,
        },
      ])
    );

    const query = ref('');
    const externalVegan = ref<'all' | 'yes' | 'only'>('all');
    const externalWheelchair = ref<'all' | 'yes' | 'limited'>('all');
    const scope = effectScope();
    const search = scope.run(() =>
      useDrawerNearbySearch({
        query,
        enabled: computed(() => true),
        tripId: 7,
        getVisibleBounds: () => createBounds(),
        fallbackCenter: computed(() => null),
        veganFilter: externalVegan,
        wheelchairFilter: externalWheelchair,
      })
    )!;

    query.value = 'market';
    await nextTick();
    await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS);

    expect(search.matchedSavedSpotIds.value.has(11)).toBe(true);
    expect(search.unsavedResults.value.map((place) => place.key)).toEqual(['osm:new-2']);

    search.activePlaceKey.value = 'osm:new-2';
    spotsStore.spots = [
      ...spotsStore.spots,
      createSpot({
        id: 22,
        trip_id: 7,
        title: 'Café Gelo',
        lat: 38.7138,
        lng: -9.1394,
      }),
    ];
    search.registerSavedSpot('osm:new-2', 22);
    expect(search.activePlaceKey.value).toBeNull();
    expect(search.unsavedResults.value).toEqual([]);

    search.setVeganFilter('only');
    expect(externalVegan.value).toBe('only');
    scope.stop();
  });

  it('invokes onSpotSaved synchronously during quickSavePlace', async () => {
    const spotsStore = useSpotsStore();
    const createdSpot = createSpot({
      id: 99,
      trip_id: 7,
      title: 'Café Sync',
      lat: 38.711,
      lng: -9.141,
    });
    vi.spyOn(spotsStore, 'create').mockImplementation(async () => {
      spotsStore.spots = [...spotsStore.spots, createdSpot];
      return createdSpot;
    });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(createFetchJsonResponse({}));

    const onSpotSaved = vi.fn();
    const scope = effectScope();
    const search = scope.run(() =>
      useDrawerNearbySearch({
        query: ref(''),
        enabled: computed(() => true),
        tripId: 7,
        getVisibleBounds: () => createBounds(),
        fallbackCenter: computed(() => null),
        onSpotSaved,
      })
    )!;

    const place: DrawerNearbyPlace = {
      key: 'osm:sync-1',
      id: 'osm:sync-1',
      name: 'Café Sync',
      formatted_address: 'Rua 1',
      lat: 38.711,
      lng: -9.141,
      source: 'search',
      imageUrl: 'https://example.com/photo.jpg',
    };

    const result = await search.quickSavePlace(place);
    expect(result?.id).toBe(99);
    expect(onSpotSaved).toHaveBeenCalledTimes(1);
    expect(onSpotSaved).toHaveBeenCalledWith('osm:sync-1', createdSpot);
    scope.stop();
  });

  it('loads preview photo on activePlaceKey focus with limit=1 and reuses it in quickSavePlace', async () => {
    const spotsStore = useSpotsStore();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);

      if (url.startsWith('/api/places/search')) {
        return createFetchJsonResponse([
          {
            id: 'osm:photo-1',
            name: 'Café Foto',
            formatted_address: 'Rua Nova 1',
            lat: 38.712,
            lng: -9.142,
            category: 'Café',
          },
        ]);
      }

      if (url.startsWith('/api/spots/preview')) {
        return createFetchJsonResponse({
          imageUrl: 'https://example.com/cafe-foto.jpg',
        });
      }

      return createFetchJsonResponse({});
    });

    const createSpy = vi.spyOn(spotsStore, 'create').mockImplementation(async (payload) => {
      const created = createSpot({
        id: 123,
        trip_id: 7,
        title: payload.title,
        image_url: payload.image_url ?? null,
      });
      spotsStore.spots = [...spotsStore.spots, created];
      return created;
    });

    const query = ref('');
    const scope = effectScope();
    const search = scope.run(() =>
      useDrawerNearbySearch({
        query,
        enabled: computed(() => true),
        tripId: 7,
        getVisibleBounds: () => createBounds(),
        fallbackCenter: computed(() => null),
      })
    )!;

    query.value = 'foto';
    await nextTick();
    await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS);
    expect(search.unsavedResults.value).toHaveLength(1);

    search.activePlaceKey.value = 'osm:photo-1';
    await nextTick();
    await Promise.resolve();
    await Promise.resolve();

    const previewCalls = fetchSpy.mock.calls.filter(([url]) =>
      String(url).startsWith('/api/spots/preview')
    );
    expect(previewCalls).toHaveLength(1);
    expect(String(previewCalls[0][0])).toContain('limit=1');
    expect(String(previewCalls[0][0])).not.toContain('maps_link=');
    expect(search.previewPhotoByKey.value.get('osm:photo-1')).toBe(
      'https://example.com/cafe-foto.jpg'
    );

    const saved = await search.quickSavePlace(search.unsavedResults.value[0]);
    expect(saved?.id).toBe(123);
    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        image_url: 'https://example.com/cafe-foto.jpg',
      })
    );

    // Kein zweiter /api/spots/preview-Aufruf beim Speichern nötig
    const previewCallsAfterSave = fetchSpy.mock.calls.filter(([url]) =>
      String(url).startsWith('/api/spots/preview')
    );
    expect(previewCallsAfterSave).toHaveLength(1);
    scope.stop();
  });

  it('uses limit=1 for background enrichment and skips redundant call when preview already resolved null', async () => {
    const spotsStore = useSpotsStore();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);

      if (url.startsWith('/api/places/search')) {
        return createFetchJsonResponse([
          {
            id: 'osm:enrich-1',
            name: 'Café Ohne Bild',
            formatted_address: 'Rua 1',
            lat: 38.713,
            lng: -9.143,
            category: 'Café',
          },
          {
            id: 'osm:enrich-2',
            name: 'Bäckerei Direkt',
            formatted_address: 'Rua 2',
            lat: 38.714,
            lng: -9.144,
            category: 'Café',
          },
        ]);
      }

      if (url.startsWith('/api/spots/preview')) {
        return createFetchJsonResponse({
          imageUrl: null,
        });
      }

      return createFetchJsonResponse({});
    });

    let nextId = 200;
    vi.spyOn(spotsStore, 'create').mockImplementation(async (payload) => {
      nextId += 1;
      const created = createSpot({
        id: nextId,
        trip_id: 7,
        title: payload.title,
        image_url: payload.image_url ?? null,
      });
      spotsStore.spots = [...spotsStore.spots, created];
      return created;
    });

    const query = ref('');
    const scope = effectScope();
    const search = scope.run(() =>
      useDrawerNearbySearch({
        query,
        enabled: computed(() => true),
        tripId: 7,
        getVisibleBounds: () => createBounds(),
        fallbackCenter: computed(() => null),
      })
    )!;

    query.value = 'enrich';
    await nextTick();
    await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS);
    expect(search.unsavedResults.value).toHaveLength(2);

    // 1. Fokus auf ersten Treffer lädt Vorschau (Ergebnis null wird gecacht)
    search.activePlaceKey.value = 'osm:enrich-1';
    await nextTick();
    await Promise.resolve();
    await Promise.resolve();

    expect(search.previewPhotoByKey.value.get('osm:enrich-1')).toBeNull();

    // Speichern des ersten Treffers darf keinen zweiten /api/spots/preview-Aufruf auslösen
    await search.quickSavePlace(search.unsavedResults.value[0]);
    await Promise.resolve();

    const previewCallsAfterFirstSave = fetchSpy.mock.calls.filter(([url]) =>
      String(url).startsWith('/api/spots/preview')
    );
    expect(previewCallsAfterFirstSave).toHaveLength(1);

    // 2. Direktes Speichern des zweiten Treffers (ohne vorherigen Fokus) nutzt limit=1
    await search.quickSavePlace(search.unsavedResults.value[0]);
    await Promise.resolve();

    const previewCallsAfterSecondSave = fetchSpy.mock.calls.filter(([url]) =>
      String(url).startsWith('/api/spots/preview')
    );
    expect(previewCallsAfterSecondSave).toHaveLength(2);
    expect(String(previewCallsAfterSecondSave[1][0])).toContain('limit=1');
    scope.stop();
  });
});
