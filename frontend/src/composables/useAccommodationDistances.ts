import { computed, onUnmounted, shallowRef, watch, type ComputedRef } from 'vue';
import type { Spot } from '../api/types';
import { api } from '../api/client';
import { useSpotsStore } from '../stores/spots';
import { useTripStore } from '../stores/trip';
import {
  chooseRoutingProfile,
  getValidAccommodations,
  haversineMeters,
  resolveReferenceAccommodation,
  shouldShowAccommodationDistance,
  type SpotAccommodationDistanceInfo,
} from '../utils/spotAccommodationDistance';

interface BatchSummaryResponse {
  results: Record<
    string,
    {
      distance_meters: number;
      duration_seconds: number | null;
      profile: 'foot-walking' | 'driving-car';
      is_fallback: boolean;
    }
  >;
}

export interface UseAccommodationDistancesOptions {
  spotScheduledDates?: ComputedRef<Map<number, string>>;
}

// In-Memory-Cache pro Session über Trip-Wechsel hinweg
const routingMemoryCache = new Map<
  string,
  { distance_meters: number; duration_seconds: number | null; is_fallback: boolean }
>();

// Verhindert doppelte parallele Netzwerk-Anfragen für dieselben Koordinatenpaare
const inFlightKeys = new Set<string>();

const COORD_DECIMALS = 5;
const ROUTING_DEBOUNCE_MS = 250;

function buildCacheKey(
  origin: { lat: number; lng: number },
  destination: { lat: number; lng: number },
  profile: string
): string {
  return `${origin.lat.toFixed(COORD_DECIMALS)},${origin.lng.toFixed(COORD_DECIMALS)}->${destination.lat.toFixed(COORD_DECIMALS)},${destination.lng.toFixed(COORD_DECIMALS)}:${profile}`;
}

export function useAccommodationDistances(options?: UseAccommodationDistancesOptions) {
  const spotsStore = useSpotsStore();
  const tripStore = useTripStore();

  const fetchedRoutingResults = shallowRef<
    Map<string, { distance_meters: number; duration_seconds: number | null; is_fallback: boolean }>
  >(new Map(routingMemoryCache));

  const validAccommodations = computed(() => getValidAccommodations(spotsStore.spots));

  const spotAccommodationDistances = computed<Map<number, SpotAccommodationDistanceInfo>>(() => {
    const map = new Map<number, SpotAccommodationDistanceInfo>();
    const accommodations = validAccommodations.value;

    if (!accommodations.length) {
      return map;
    }

    const scheduledMap = options?.spotScheduledDates?.value;

    for (const spot of spotsStore.spots) {
      if (!shouldShowAccommodationDistance(spot)) {
        continue;
      }

      const scheduledDate = scheduledMap?.get(spot.id) ?? null;
      const refAccommodation = resolveReferenceAccommodation(spot, accommodations, scheduledDate);

      if (!refAccommodation || refAccommodation.lat == null || refAccommodation.lng == null) {
        continue;
      }

      const airDistance = haversineMeters(
        { lat: refAccommodation.lat, lng: refAccommodation.lng },
        { lat: spot.lat!, lng: spot.lng! }
      );
      const profile = chooseRoutingProfile(airDistance);
      const cacheKey = buildCacheKey(
        { lat: refAccommodation.lat, lng: refAccommodation.lng },
        { lat: spot.lat!, lng: spot.lng! },
        profile
      );

      const cached = fetchedRoutingResults.value.get(cacheKey);

      if (cached) {
        map.set(spot.id, {
          accommodationId: refAccommodation.id,
          accommodationTitle: refAccommodation.title,
          distanceMeters: cached.distance_meters,
          durationSeconds: cached.duration_seconds,
          profile,
          isFallback: cached.is_fallback,
        });
      } else {
        // Sofortige synchrone Haversine-Initialanzeige
        map.set(spot.id, {
          accommodationId: refAccommodation.id,
          accommodationTitle: refAccommodation.title,
          distanceMeters: Math.round(airDistance),
          durationSeconds: null,
          profile,
          isFallback: true,
        });
      }
    }

    return map;
  });

  async function fetchMissingRoutes() {
    const tripId = tripStore.currentTripId;
    const accommodations = validAccommodations.value;

    if (!tripId || !accommodations.length) {
      return;
    }

    const scheduledMap = options?.spotScheduledDates?.value;
    const missingItems: Array<{
      key: string;
      from_lat: number;
      from_lng: number;
      to_lat: number;
      to_lng: number;
      profile: 'foot-walking' | 'driving-car';
    }> = [];
    const requestedKeys: string[] = [];

    for (const spot of spotsStore.spots) {
      if (!shouldShowAccommodationDistance(spot)) {
        continue;
      }

      const scheduledDate = scheduledMap?.get(spot.id) ?? null;
      const refAccommodation = resolveReferenceAccommodation(spot, accommodations, scheduledDate);

      if (!refAccommodation || refAccommodation.lat == null || refAccommodation.lng == null) {
        continue;
      }

      const airDistance = haversineMeters(
        { lat: refAccommodation.lat, lng: refAccommodation.lng },
        { lat: spot.lat!, lng: spot.lng! }
      );
      const profile = chooseRoutingProfile(airDistance);
      const cacheKey = buildCacheKey(
        { lat: refAccommodation.lat, lng: refAccommodation.lng },
        { lat: spot.lat!, lng: spot.lng! },
        profile
      );

      if (!routingMemoryCache.has(cacheKey) && !inFlightKeys.has(cacheKey)) {
        inFlightKeys.add(cacheKey);
        requestedKeys.push(cacheKey);
        missingItems.push({
          key: cacheKey,
          from_lat: refAccommodation.lat,
          from_lng: refAccommodation.lng,
          to_lat: spot.lat!,
          to_lng: spot.lng!,
          profile,
        });
      }
    }

    if (!missingItems.length) {
      return;
    }

    try {
      const res = await api.post<BatchSummaryResponse>(`/trips/${tripId}/routes/batch-summary`, {
        items: missingItems,
      });

      let hasNew = false;

      for (const [key, data] of Object.entries(res.results)) {
        routingMemoryCache.set(key, data);
        hasNew = true;
      }

      if (hasNew) {
        fetchedRoutingResults.value = new Map(routingMemoryCache);
      }
    } catch {
      // Offline oder Fehler -> Haversine-Fallback bleibt aktiv
    } finally {
      for (const key of requestedKeys) {
        inFlightKeys.delete(key);
      }
    }
  }

  // Stabiler String-Fingerprint: löst nur dann eine Neuberechnung aus, wenn sich koordinaten-
  // oder unterkunftsrelevante Daten tatsächlich geändert haben (ignoriert Likes, Kommentare etc.).
  const routingInputSignature = computed(() => {
    const tripId = tripStore.currentTripId;
    const accommodations = validAccommodations.value;

    if (!tripId || !accommodations.length) {
      return '';
    }

    const scheduledMap = options?.spotScheduledDates?.value;
    const signatureParts: string[] = [`trip:${tripId}`];

    for (const accommodation of accommodations) {
      signatureParts.push(
        `acc:${accommodation.id}:${accommodation.lat}:${accommodation.lng}:${accommodation.start_date ?? ''}:${accommodation.end_date ?? ''}`
      );
    }

    for (const spot of spotsStore.spots) {
      if (shouldShowAccommodationDistance(spot)) {
        const date = scheduledMap?.get(spot.id) ?? '';
        signatureParts.push(`spot:${spot.id}:${spot.lat}:${spot.lng}:${date}`);
      }
    }

    return signatureParts.join('|');
  });

  let debounceTimer: ReturnType<typeof setTimeout> | null = null;

  function scheduleFetch() {
    if (debounceTimer != null) {
      clearTimeout(debounceTimer);
    }

    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      fetchMissingRoutes();
    }, ROUTING_DEBOUNCE_MS);
  }

  watch(
    routingInputSignature,
    (signature) => {
      if (signature) {
        scheduleFetch();
      }
    },
    { immediate: true }
  );

  onUnmounted(() => {
    if (debounceTimer != null) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
  });

  function getDistanceForCoords(
    lat: number | null | undefined,
    lng: number | null | undefined,
    category?: string | null
  ): SpotAccommodationDistanceInfo | null {
    if (
      lat == null ||
      lng == null ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      category === 'Unterkunft'
    ) {
      return null;
    }

    const accommodations = validAccommodations.value;

    if (!accommodations.length) {
      return null;
    }

    const refAccommodation = resolveReferenceAccommodation({ lat, lng } as Spot, accommodations);

    if (!refAccommodation || refAccommodation.lat == null || refAccommodation.lng == null) {
      return null;
    }

    const airDistance = haversineMeters(
      { lat: refAccommodation.lat, lng: refAccommodation.lng },
      { lat, lng }
    );
    const profile = chooseRoutingProfile(airDistance);
    const cacheKey = buildCacheKey(
      { lat: refAccommodation.lat, lng: refAccommodation.lng },
      { lat, lng },
      profile
    );
    const cached = fetchedRoutingResults.value.get(cacheKey);

    if (cached) {
      return {
        accommodationId: refAccommodation.id,
        accommodationTitle: refAccommodation.title,
        distanceMeters: cached.distance_meters,
        durationSeconds: cached.duration_seconds,
        profile,
        isFallback: cached.is_fallback,
      };
    }

    return {
      accommodationId: refAccommodation.id,
      accommodationTitle: refAccommodation.title,
      distanceMeters: Math.round(airDistance),
      durationSeconds: null,
      profile,
      isFallback: true,
    };
  }

  async function fetchRouteForCoords(
    lat: number | null | undefined,
    lng: number | null | undefined,
    category?: string | null
  ): Promise<void> {
    const tripId = tripStore.currentTripId;
    const accommodations = validAccommodations.value;

    if (
      !tripId ||
      !accommodations.length ||
      lat == null ||
      lng == null ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      category === 'Unterkunft'
    ) {
      return;
    }

    const refAccommodation = resolveReferenceAccommodation({ lat, lng } as Spot, accommodations);

    if (!refAccommodation || refAccommodation.lat == null || refAccommodation.lng == null) {
      return;
    }

    const airDistance = haversineMeters(
      { lat: refAccommodation.lat, lng: refAccommodation.lng },
      { lat, lng }
    );
    const profile = chooseRoutingProfile(airDistance);
    const cacheKey = buildCacheKey(
      { lat: refAccommodation.lat, lng: refAccommodation.lng },
      { lat, lng },
      profile
    );

    if (routingMemoryCache.has(cacheKey) || inFlightKeys.has(cacheKey)) {
      return;
    }

    inFlightKeys.add(cacheKey);

    try {
      const res = await api.post<BatchSummaryResponse>(`/trips/${tripId}/routes/batch-summary`, {
        items: [
          {
            key: cacheKey,
            from_lat: refAccommodation.lat,
            from_lng: refAccommodation.lng,
            to_lat: lat,
            to_lng: lng,
            profile,
          },
        ],
      });

      let hasNew = false;

      for (const [key, data] of Object.entries(res.results)) {
        routingMemoryCache.set(key, data);
        hasNew = true;
      }

      if (hasNew) {
        fetchedRoutingResults.value = new Map(routingMemoryCache);
      }
    } catch {
      // Offline oder Fehler -> Haversine-Fallback bleibt aktiv
    } finally {
      inFlightKeys.delete(cacheKey);
    }
  }

  return {
    spotAccommodationDistances,
    validAccommodations,
    fetchMissingRoutes,
    getDistanceForCoords,
    fetchRouteForCoords,
  };
}
