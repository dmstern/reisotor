import {
  computed,
  getCurrentScope,
  onScopeDispose,
  ref,
  watch,
  type ComputedRef,
  type Ref,
} from 'vue';
import type { Spot, SpotVeganStatus, SpotWheelchairStatus } from '../api/types';
import { useConnectivityStore } from '../stores/connectivity';
import { useDrawersStore } from '../stores/drawers';
import { useSpotsStore } from '../stores/spots';
import { buildGoogleMapsLink } from '../utils/googleMaps';
import { classifyLocationInput } from '../utils/locationInputClassifier';
import { haversineMeters } from '../utils/trackGeometry';
import { createCapturedError, useErrorNotifier, type CapturedError } from './useErrorNotifier';
import {
  detectVeganQueryKeyword,
  detectWheelchairQueryKeyword,
  type PlaceSearchResult,
  type PlaceVeganFilter,
  type PlaceWheelchairFilter,
} from './usePlaceSearch';
import {
  deriveVeganFromPreview,
  deriveWheelchairFromPreview,
  type SpotInitialPlace,
} from './useSpotForm';
import { useToast } from './useToast';

export interface DrawerSearchBounds {
  south: number;
  west: number;
  north: number;
  east: number;
  center: { lat: number; lng: number };
  zoom: number;
  latSpanKm: number;
  lngSpanKm: number;
}

export type DrawerSearchCameraReason = 'debounce' | 'submit' | 'link' | 'area';
export type DrawerNearbyPlaceSource = 'search' | 'maps_link' | 'booking_link' | 'place_link';

export interface DrawerNearbyPlace extends PlaceSearchResult {
  key: string;
  source: DrawerNearbyPlaceSource;
  mapsLink?: string;
  sourceUrl?: string;
  providerLabel?: string;
  imageUrl?: string | null;
  images?: string[];
  amount?: number | null;
  startDate?: string | null;
  endDate?: string | null;
  checkin?: string | null;
  checkout?: string | null;
  contact?: string | null;
}

interface SpotPreviewResponse {
  name: string | null;
  imageUrl: string | null;
  images?: string[];
  category?: string | null;
  address?: string | null;
  city?: string | null;
  amount?: number | null;
  currency?: string | null;
  lat?: number | null;
  lng?: number | null;
  checkin?: string | null;
  checkout?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  contact?: string | null;
  sourceUrl?: string | null;
  provider?: string | null;
  attributes?: string[];
  vegan?: SpotVeganStatus | null;
  wheelchair?: SpotWheelchairStatus | null;
}

export interface UseDrawerNearbySearchOptions {
  query: Ref<string>;
  enabled: ComputedRef<boolean>;
  paused?: ComputedRef<boolean>;
  tripId: number;
  getVisibleBounds: () => DrawerSearchBounds | null;
  fallbackCenter: ComputedRef<{ lat: number; lng: number } | null>;
  veganFilter?: Ref<PlaceVeganFilter>;
  wheelchairFilter?: Ref<PlaceWheelchairFilter>;
  onResultsReady?: (places: DrawerNearbyPlace[], reason: DrawerSearchCameraReason) => void;
  onSpotSaved?: (placeKey: string, spot: Spot) => void;
}

export const SEARCH_DEBOUNCE_MS = 300;
export const MIN_QUERY_LENGTH = 2;
export const DEFAULT_SEARCH_LIMIT = 10;
export const MAX_DRAWER_SEARCH_RESULTS = 50;
export const MAX_VISIBLE_BBOX_SPAN_KM = 50;
export const VIEWPORT_SHIFT_THRESHOLD_RATIO = 0.25;
export const VIEWPORT_ZOOM_THRESHOLD = 1;
export const DUPLICATE_SPOT_RADIUS_METERS = 50;
export const DUPLICATE_COORD_EPSILON_DEG = 0.0005;
export const MIN_CONTAINS_NAME_LENGTH = 4;

const HTTP_STATUS_UNAUTHORIZED = 401;
const HTTP_STATUS_SERVICE_UNAVAILABLE = 503;
const MIN_SPAN_DEG = 1e-6;
const COORD_KEY_DECIMALS = 5;
const OSM_TILE_PREFIX = 'https://tile.openstreetmap.org/';

function normalizeUrlForMatch(url: string | null | undefined): string | null {
  if (!url) {
    return null;
  }

  const trimmed = url.trim().toLowerCase();

  if (!trimmed) {
    return null;
  }

  return trimmed.replace(/\/+$/, '');
}

function areSpotNamesSimilar(first: string, second: string): boolean {
  const a = first.trim().toLowerCase();
  const b = second.trim().toLowerCase();

  if (!a || !b) {
    return false;
  }

  if (a === b) {
    return true;
  }

  const shorterLength = Math.min(a.length, b.length);

  if (shorterLength < MIN_CONTAINS_NAME_LENGTH) {
    return false;
  }

  return a.includes(b) || b.includes(a);
}

/**
 * Checks whether the map viewport moved or zoomed enough to offer "Search in this area".
 */
export function isViewportSignificantlyMoved(
  prev: DrawerSearchBounds,
  next: DrawerSearchBounds
): boolean {
  if (Math.abs(next.zoom - prev.zoom) >= VIEWPORT_ZOOM_THRESHOLD) {
    return true;
  }

  const latSpan = Math.max(prev.north - prev.south, MIN_SPAN_DEG);
  const lngSpan = Math.max(prev.east - prev.west, MIN_SPAN_DEG);
  const latShiftRatio = Math.abs(next.center.lat - prev.center.lat) / latSpan;
  const lngShiftRatio = Math.abs(next.center.lng - prev.center.lng) / lngSpan;

  return (
    latShiftRatio > VIEWPORT_SHIFT_THRESHOLD_RATIO || lngShiftRatio > VIEWPORT_SHIFT_THRESHOLD_RATIO
  );
}

/**
 * Finds an already saved spot matching a search/link result by URL or 50 m proximity + name.
 */
export function findMatchingSavedSpot(place: DrawerNearbyPlace, spots: Spot[]): Spot | null {
  const candidateUrls = [
    normalizeUrlForMatch(place.mapsLink),
    normalizeUrlForMatch(place.sourceUrl),
  ].filter((item): item is string => item !== null);

  if (candidateUrls.length > 0) {
    for (const spot of spots) {
      const spotMapsUrl = normalizeUrlForMatch(spot.maps_link);
      const spotLinkUrl = normalizeUrlForMatch(spot.link);

      if (
        (spotMapsUrl && candidateUrls.includes(spotMapsUrl)) ||
        (spotLinkUrl && candidateUrls.includes(spotLinkUrl))
      ) {
        return spot;
      }
    }
  }

  if (!Number.isFinite(place.lat) || !Number.isFinite(place.lng)) {
    return null;
  }

  for (const spot of spots) {
    if (
      spot.lat == null ||
      spot.lng == null ||
      !Number.isFinite(spot.lat) ||
      !Number.isFinite(spot.lng)
    ) {
      continue;
    }

    const distance = haversineMeters(
      { lat: place.lat, lng: place.lng },
      { lat: spot.lat, lng: spot.lng }
    );

    if (distance <= DUPLICATE_SPOT_RADIUS_METERS && areSpotNamesSimilar(place.name, spot.title)) {
      return spot;
    }
  }

  return null;
}

/**
 * Booking links with stay dates or price should open the prefilled accommodation dialog.
 */
export function shouldOpenAccommodationDialog(place: DrawerNearbyPlace): boolean {
  if (place.source !== 'booking_link') {
    return false;
  }

  return (
    Boolean(place.startDate) ||
    Boolean(place.endDate) ||
    (place.amount != null && Number.isFinite(place.amount) && place.amount > 0)
  );
}

/**
 * Determines whether a spot still uses a default OSM tile preview rather than a custom photo.
 */
export function isDefaultTilePreviewImage(
  imageUrl: string | null | undefined,
  initialImageUrl?: string | null
): boolean {
  if (!imageUrl) {
    return true;
  }

  if (
    initialImageUrl &&
    initialImageUrl.startsWith(OSM_TILE_PREFIX) &&
    imageUrl === initialImageUrl
  ) {
    return true;
  }

  return imageUrl.startsWith(OSM_TILE_PREFIX);
}

/**
 * Converts a drawer search place into initial values for SpotFormModal.
 */
export function toSpotInitialPlace(place: DrawerNearbyPlace): SpotInitialPlace {
  const category = place.category || (place.source === 'booking_link' ? 'Unterkunft' : undefined);
  return {
    name: place.name,
    address: place.formatted_address || place.address,
    lat: Number.isFinite(place.lat) ? place.lat : undefined,
    lng: Number.isFinite(place.lng) ? place.lng : undefined,
    category,
    city: place.city,
    mapsLink: place.mapsLink,
    link: place.sourceUrl,
    imageUrl: place.imageUrl ?? undefined,
    images: place.images,
    vegan: place.vegan ?? null,
    wheelchair: place.wheelchair ?? null,
    startDate: place.startDate ?? undefined,
    endDate: place.endDate ?? undefined,
    checkin: place.checkin ?? undefined,
    checkout: place.checkout ?? undefined,
    contact: place.contact ?? undefined,
    amount: place.amount ?? undefined,
  };
}

function buildPlaceKey(place: PlaceSearchResult, source: DrawerNearbyPlaceSource): string {
  if (place.id) {
    return place.id;
  }

  if (Number.isFinite(place.lat) && Number.isFinite(place.lng)) {
    const latPart = place.lat.toFixed(COORD_KEY_DECIMALS);
    const lngPart = place.lng.toFixed(COORD_KEY_DECIMALS);
    return `${source}:${latPart},${lngPart}:${place.name.trim().toLowerCase()}`;
  }

  return `${source}:${place.name.trim().toLowerCase()}`;
}

function mapSearchResultToDrawerPlace(place: PlaceSearchResult): DrawerNearbyPlace {
  return {
    ...place,
    key: buildPlaceKey(place, 'search'),
    source: 'search',
    mapsLink:
      Number.isFinite(place.lat) && Number.isFinite(place.lng)
        ? buildGoogleMapsLink(place.lat, place.lng)
        : undefined,
  };
}

/**
 * Encapsulates combined external place/link search, viewport tracking, and serialized quick-save
 * for the Spots drawer.
 */
export function useDrawerNearbySearch(options: UseDrawerNearbySearchOptions) {
  const spotsStore = useSpotsStore();
  const drawers = useDrawersStore();
  const connectivityStore = useConnectivityStore();
  const { showToast } = useToast();
  const { notifyError, openErrorFeedback } = useErrorNotifier();

  const veganFilter = options.veganFilter ?? ref<PlaceVeganFilter>('all');
  const wheelchairFilter = options.wheelchairFilter ?? ref<PlaceWheelchairFilter>('all');

  const isVeganFilterActive = computed(() => veganFilter.value !== 'all');
  const isWheelchairFilterActive = computed(() => wheelchairFilter.value !== 'all');
  const isAnyAttributeFilterActive = computed(
    () => isVeganFilterActive.value || isWheelchairFilterActive.value
  );
  const isKeywordVeganActive = computed(() => detectVeganQueryKeyword(options.query.value));
  const isKeywordWheelchairActive = computed(() =>
    detectWheelchairQueryKeyword(options.query.value)
  );

  const results = ref<DrawerNearbyPlace[]>([]);
  const isSearching = ref(false);
  const isLoadingMore = ref(false);
  const hasMore = ref(false);
  const hasSearched = ref(false);
  const searchError = ref<CapturedError | null>(null);
  const isOfflineError = ref(false);
  const activePlaceKey = ref<string | null>(null);
  const isAreaDirty = ref(false);
  const lastSearchSource = ref<'none' | 'search' | 'link'>('none');
  const savingKeys = ref<Set<string>>(new Set());
  const savedSpotIdByKey = ref<Map<string, number>>(new Map());
  const previewPhotoByKey = ref<Map<string, string | null>>(new Map());
  const loadingPhotoKeys = ref<Set<string>>(new Set());
  let previewPhotoAbortController: AbortController | null = null;

  const isCombinedSearchActive = computed(
    () =>
      options.enabled.value &&
      (options.query.value.trim().length > 0 || isAnyAttributeFilterActive.value)
  );

  const showSearchInAreaButton = computed(
    () =>
      options.enabled.value &&
      !options.paused?.value &&
      isAreaDirty.value &&
      !isSearching.value &&
      lastSearchSource.value === 'search'
  );

  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let activeAbortController: AbortController | null = null;
  let loadMoreAbortController: AbortController | null = null;
  let latestRequestId = 0;
  let pendingSubmitCamera = false;
  let lastSearchedBounds: DrawerSearchBounds | null = null;
  const inFlightSaves = new Map<string, Promise<Spot | null>>();

  function clearPendingSearch() {
    latestRequestId++;
    pendingSubmitCamera = false;

    if (debounceTimer !== null) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }

    if (activeAbortController) {
      activeAbortController.abort();
      activeAbortController = null;
    }

    if (loadMoreAbortController) {
      loadMoreAbortController.abort();
      loadMoreAbortController = null;
    }
  }

  function resolveSearchCenter(): { lat: number; lng: number } | null {
    const bounds = options.getVisibleBounds();

    if (bounds && Number.isFinite(bounds.center.lat) && Number.isFinite(bounds.center.lng)) {
      return bounds.center;
    }

    return options.fallbackCenter.value;
  }

  function hasSearchCenter(): boolean {
    const center = resolveSearchCenter();
    return Boolean(center && Number.isFinite(center.lat) && Number.isFinite(center.lng));
  }

  function resolveVeganParam(trimmedQuery: string): string | null {
    if (veganFilter.value === 'only') {
      return 'only';
    }

    if (veganFilter.value === 'yes') {
      return 'yes';
    }

    if (detectVeganQueryKeyword(trimmedQuery)) {
      return 'true';
    }

    return null;
  }

  function resolveWheelchairParam(trimmedQuery: string): string | null {
    if (wheelchairFilter.value === 'yes') {
      return 'yes';
    }

    if (wheelchairFilter.value === 'limited') {
      return 'limited';
    }

    if (detectWheelchairQueryKeyword(trimmedQuery)) {
      return 'true';
    }

    return null;
  }

  function buildSearchUrl(
    trimmedQuery: string,
    offset?: number,
    overrideBounds?: DrawerSearchBounds | null
  ): string {
    const params = new URLSearchParams();
    params.set('q', trimmedQuery);
    params.set('limit', String(DEFAULT_SEARCH_LIMIT));

    if (offset !== undefined) {
      params.set('offset', String(offset));
    }

    const veganParam = resolveVeganParam(trimmedQuery);

    if (veganParam) {
      params.set('vegan', veganParam);
    }

    const wheelchairParam = resolveWheelchairParam(trimmedQuery);

    if (wheelchairParam) {
      params.set('wheelchair', wheelchairParam);
    }

    const bounds = overrideBounds !== undefined ? overrideBounds : options.getVisibleBounds();
    const canUseBounds =
      bounds !== null &&
      bounds.latSpanKm <= MAX_VISIBLE_BBOX_SPAN_KM &&
      bounds.lngSpanKm <= MAX_VISIBLE_BBOX_SPAN_KM;

    if (canUseBounds && bounds) {
      const bboxStr = [
        bounds.south.toFixed(COORD_KEY_DECIMALS),
        bounds.west.toFixed(COORD_KEY_DECIMALS),
        bounds.north.toFixed(COORD_KEY_DECIMALS),
        bounds.east.toFixed(COORD_KEY_DECIMALS),
      ].join(',');
      params.set('bbox', bboxStr);
      params.set('lat', bounds.center.lat.toFixed(COORD_KEY_DECIMALS));
      params.set('lng', bounds.center.lng.toFixed(COORD_KEY_DECIMALS));
    } else {
      const fallback = options.fallbackCenter.value ?? bounds?.center ?? null;

      if (fallback && Number.isFinite(fallback.lat) && Number.isFinite(fallback.lng)) {
        params.set('lat', fallback.lat.toFixed(COORD_KEY_DECIMALS));
        params.set('lng', fallback.lng.toFixed(COORD_KEY_DECIMALS));
      }
    }

    return `/api/places/search?${params.toString()}`;
  }

  function captureSearchFailure(err: unknown, path: string, status?: number) {
    const errorOpts = {
      kind: 'api' as const,
      method: 'GET',
      path,
      status,
      context: 'Ortssuche',
      summaryOverride: 'Ortssuche momentan nicht erreichbar',
    };
    searchError.value = notifyError(err, errorOpts) ?? createCapturedError(err, errorOpts);
  }

  function resetEmptyState() {
    clearPendingSearch();
    isSearching.value = false;
    isLoadingMore.value = false;
    hasMore.value = false;
    hasSearched.value = false;
    results.value = [];
    searchError.value = null;
    isOfflineError.value = false;
    activePlaceKey.value = null;
    isAreaDirty.value = false;
    lastSearchSource.value = 'none';
    lastSearchedBounds = null;
    previewPhotoAbortController?.abort();
    previewPhotoAbortController = null;
    loadingPhotoKeys.value = new Set();
  }

  async function executeLinkPreview(
    url: string,
    source: 'maps_link' | 'booking_link' | 'place_link',
    fallbackCoords?: { lat: number; lng: number } | null,
    providerLabel?: string
  ) {
    if (!connectivityStore.isOnline) {
      clearPendingSearch();
      isSearching.value = false;
      isLoadingMore.value = false;
      hasMore.value = false;
      hasSearched.value = true;
      results.value = [];
      searchError.value = null;
      isOfflineError.value = true;
      lastSearchSource.value = 'link';
      return;
    }

    clearPendingSearch();
    const requestId = latestRequestId;
    const controller = new AbortController();
    activeAbortController = controller;
    const previewPath = `/api/spots/preview?maps_link=${encodeURIComponent(url)}&variant=polaroid`;

    isSearching.value = true;
    isLoadingMore.value = false;
    hasMore.value = false;
    searchError.value = null;
    isOfflineError.value = false;
    isAreaDirty.value = false;
    lastSearchedBounds = null;

    try {
      const res = await fetch(previewPath, {
        signal: controller.signal,
        credentials: 'include',
      });

      if (requestId !== latestRequestId) {
        return;
      }

      if (!res.ok) {
        if (res.status === HTTP_STATUS_UNAUTHORIZED) {
          results.value = [];
          hasSearched.value = false;
          return;
        }

        results.value = [];
        hasSearched.value = true;
        captureSearchFailure(
          new Error(`Link-Vorschau fehlgeschlagen (HTTP ${res.status})`),
          previewPath,
          res.status
        );
        return;
      }

      const preview = (await res.json()) as SpotPreviewResponse;

      if (requestId !== latestRequestId) {
        return;
      }

      const lat =
        preview.lat != null && Number.isFinite(preview.lat)
          ? preview.lat
          : (fallbackCoords?.lat ?? Number.NaN);
      const lng =
        preview.lng != null && Number.isFinite(preview.lng)
          ? preview.lng
          : (fallbackCoords?.lng ?? Number.NaN);
      const name = preview.name?.trim() || providerLabel || 'Gefundener Ort';
      const formattedAddress = preview.address?.trim() || url;
      const isExternalLink = source === 'booking_link' || source === 'place_link';
      const sourceUrl = preview.sourceUrl || (isExternalLink ? url : undefined);
      let mapsLink: string | undefined;

      if (source === 'maps_link') {
        mapsLink = url;
      } else if (Number.isFinite(lat) && Number.isFinite(lng)) {
        mapsLink = buildGoogleMapsLink(lat, lng);
      }

      const category =
        preview.category?.trim() || (source === 'booking_link' ? 'Unterkunft' : undefined);

      const place: DrawerNearbyPlace = {
        id: `${source}:${url}`,
        key: `${source}:${url}`,
        source,
        name,
        formatted_address: formattedAddress,
        address: preview.address ?? undefined,
        lat,
        lng,
        category,
        city: preview.city ?? undefined,
        vegan: deriveVeganFromPreview(preview) ?? undefined,
        wheelchair: deriveWheelchairFromPreview(preview) ?? undefined,
        mapsLink,
        sourceUrl,
        providerLabel,
        imageUrl: preview.imageUrl,
        images: preview.images,
        amount: preview.amount,
        startDate: preview.startDate,
        endDate: preview.endDate,
        checkin: preview.checkin,
        checkout: preview.checkout,
        contact: preview.contact,
      };

      results.value = [place];
      hasSearched.value = true;
      lastSearchSource.value = 'link';
      activePlaceKey.value = place.key;
      options.onResultsReady?.([place], 'link');
    } catch (err: unknown) {
      if (
        requestId !== latestRequestId ||
        (err instanceof DOMException && err.name === 'AbortError')
      ) {
        return;
      }

      results.value = [];
      hasSearched.value = true;

      if (!connectivityStore.isOnline) {
        isOfflineError.value = true;
        searchError.value = null;
      } else {
        captureSearchFailure(err, previewPath);
      }
    } finally {
      if (requestId === latestRequestId) {
        isSearching.value = false;
      }
    }
  }

  async function executePlaceSearch(
    trimmedQuery: string,
    reason: DrawerSearchCameraReason,
    requestId: number
  ) {
    if (!connectivityStore.isOnline) {
      if (requestId !== latestRequestId) {
        return;
      }

      isSearching.value = false;
      isLoadingMore.value = false;
      hasMore.value = false;
      hasSearched.value = true;
      results.value = [];
      searchError.value = null;
      isOfflineError.value = true;
      lastSearchSource.value = 'search';
      return;
    }

    const url = buildSearchUrl(trimmedQuery);
    const snapshotBounds = options.getVisibleBounds();

    try {
      const controller = new AbortController();
      activeAbortController = controller;
      const res = await fetch(url, {
        signal: controller.signal,
        credentials: 'include',
      });

      if (requestId !== latestRequestId) {
        return;
      }

      if (!res.ok) {
        pendingSubmitCamera = false;

        if (res.status === HTTP_STATUS_UNAUTHORIZED) {
          results.value = [];
          hasMore.value = false;
          searchError.value = null;
          return;
        }

        results.value = [];
        hasMore.value = false;
        hasSearched.value = true;
        captureSearchFailure(
          new Error(`Ortssuche fehlgeschlagen (HTTP ${res.status})`),
          url,
          res.status
        );
        return;
      }

      const upstreamError = res.headers?.get?.('X-Places-Error') ?? null;
      const data = (await res.json()) as PlaceSearchResult[];

      if (requestId !== latestRequestId) {
        return;
      }

      const list = Array.isArray(data) ? data : [];

      if (upstreamError && list.length === 0) {
        pendingSubmitCamera = false;
        results.value = [];
        hasMore.value = false;
        hasSearched.value = true;
        captureSearchFailure(
          new Error(`Suchdienste nicht erreichbar (${upstreamError})`),
          url,
          HTTP_STATUS_SERVICE_UNAVAILABLE
        );
        return;
      }

      const mapped = list.map(mapSearchResultToDrawerPlace);
      searchError.value = null;
      isOfflineError.value = false;
      hasSearched.value = true;
      lastSearchSource.value = 'search';
      lastSearchedBounds = snapshotBounds;
      isAreaDirty.value = false;
      results.value = mapped;
      hasMore.value = list.length >= DEFAULT_SEARCH_LIMIT;

      if (activePlaceKey.value && !mapped.some((item) => item.key === activePlaceKey.value)) {
        activePlaceKey.value = null;
      }

      const effectiveReason: DrawerSearchCameraReason = pendingSubmitCamera ? 'submit' : reason;
      pendingSubmitCamera = false;

      if (mapped.length > 0) {
        const cameraPlaces = unsavedResults.value.length > 0 ? unsavedResults.value : mapped;
        options.onResultsReady?.(cameraPlaces, effectiveReason);
        lastSearchedBounds = options.getVisibleBounds() ?? snapshotBounds;
      }
    } catch (err: unknown) {
      if (
        requestId !== latestRequestId ||
        (err instanceof DOMException && err.name === 'AbortError')
      ) {
        return;
      }

      pendingSubmitCamera = false;
      results.value = [];
      hasMore.value = false;
      hasSearched.value = true;

      if (!connectivityStore.isOnline) {
        isOfflineError.value = true;
        searchError.value = null;
      } else {
        captureSearchFailure(err, url);
      }
    } finally {
      if (requestId === latestRequestId) {
        isSearching.value = false;
      }
    }
  }

  function triggerSearch(immediate = false, reason: DrawerSearchCameraReason = 'debounce') {
    if (!options.enabled.value) {
      resetEmptyState();
      return;
    }

    if (options.paused?.value) {
      return;
    }

    const classification = classifyLocationInput(options.query.value);

    if (classification.type === 'maps_link') {
      void executeLinkPreview(classification.url, 'maps_link', classification.coords);
      return;
    }

    if (classification.type === 'booking_link') {
      void executeLinkPreview(classification.url, 'booking_link');
      return;
    }

    if (classification.type === 'place_link') {
      void executeLinkPreview(
        classification.url,
        'place_link',
        undefined,
        classification.providerLabel
      );
      return;
    }

    const trimmed = classification.type === 'query' ? classification.query.trim() : '';
    const canSearchAttributeOnly =
      trimmed.length < MIN_QUERY_LENGTH && isAnyAttributeFilterActive.value && hasSearchCenter();

    if (trimmed.length < MIN_QUERY_LENGTH && !canSearchAttributeOnly) {
      resetEmptyState();
      return;
    }

    clearPendingSearch();
    const requestId = latestRequestId;
    isSearching.value = true;
    isLoadingMore.value = false;
    hasMore.value = false;
    searchError.value = null;
    isOfflineError.value = false;

    if (immediate) {
      void executePlaceSearch(trimmed, reason, requestId);
      return;
    }

    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      void executePlaceSearch(trimmed, reason, requestId);
    }, SEARCH_DEBOUNCE_MS);
  }

  watch(
    [() => options.query.value, () => options.enabled.value, () => Boolean(options.paused?.value)],
    ([newQuery, enabled, paused], [oldQuery, wasEnabled, wasPaused]) => {
      if (!enabled) {
        resetEmptyState();
        return;
      }

      if (paused) {
        clearPendingSearch();
        isSearching.value = false;
        isLoadingMore.value = false;
        return;
      }

      if (wasPaused && wasEnabled && newQuery === oldQuery) {
        return;
      }

      const justEnabled = enabled && wasEnabled === false;
      triggerSearch(justEnabled, 'debounce');
    }
  );

  function submitSearch() {
    if (!options.enabled.value || options.paused?.value) {
      return;
    }

    if (debounceTimer !== null) {
      triggerSearch(true, 'submit');
      return;
    }

    if (isSearching.value) {
      pendingSubmitCamera = true;
      return;
    }

    if (results.value.length > 0) {
      const cameraPlaces = unsavedResults.value.length > 0 ? unsavedResults.value : results.value;
      options.onResultsReady?.(cameraPlaces, 'submit');
      return;
    }

    if (!hasSearched.value) {
      triggerSearch(true, 'submit');
    }
  }

  function searchInCurrentArea() {
    if (!options.enabled.value || options.paused?.value) {
      return;
    }

    isAreaDirty.value = false;
    triggerSearch(true, 'area');
  }

  function retrySearch() {
    triggerSearch(true, 'area');
  }

  async function loadMore() {
    if (
      !options.enabled.value ||
      options.paused?.value ||
      !connectivityStore.isOnline ||
      isLoadingMore.value ||
      isSearching.value ||
      !hasMore.value ||
      lastSearchSource.value !== 'search'
    ) {
      return;
    }

    const classification = classifyLocationInput(options.query.value);

    if (classification.type !== 'query' && classification.type !== 'empty') {
      return;
    }

    const trimmed = classification.type === 'query' ? classification.query.trim() : '';
    const canSearchAttributeOnly =
      trimmed.length < MIN_QUERY_LENGTH && isAnyAttributeFilterActive.value && hasSearchCenter();

    if (trimmed.length < MIN_QUERY_LENGTH && !canSearchAttributeOnly) {
      return;
    }

    loadMoreAbortController?.abort();
    const controller = new AbortController();
    loadMoreAbortController = controller;
    isLoadingMore.value = true;
    const requestId = latestRequestId;

    try {
      const url = buildSearchUrl(trimmed, results.value.length, lastSearchedBounds);
      const res = await fetch(url, {
        signal: controller.signal,
        credentials: 'include',
      });

      if (requestId !== latestRequestId) {
        return;
      }

      if (!res.ok) {
        hasMore.value = false;
        return;
      }

      const data = (await res.json()) as PlaceSearchResult[];

      if (requestId !== latestRequestId) {
        return;
      }

      if (!Array.isArray(data) || data.length === 0) {
        hasMore.value = false;
        return;
      }

      const existingIds = new Set(results.value.map((item) => item.id).filter(Boolean));
      const newItems: DrawerNearbyPlace[] = [];

      for (const rawItem of data) {
        if (rawItem.id && existingIds.has(rawItem.id)) {
          continue;
        }

        const isDuplicate = results.value.some(
          (existing) =>
            Math.abs(existing.lat - rawItem.lat) < DUPLICATE_COORD_EPSILON_DEG &&
            Math.abs(existing.lng - rawItem.lng) < DUPLICATE_COORD_EPSILON_DEG &&
            existing.name.toLowerCase() === rawItem.name.toLowerCase()
        );

        if (!isDuplicate) {
          newItems.push(mapSearchResultToDrawerPlace(rawItem));

          if (rawItem.id) {
            existingIds.add(rawItem.id);
          }
        }
      }

      results.value = [...results.value, ...newItems].slice(0, MAX_DRAWER_SEARCH_RESULTS);
      hasMore.value =
        data.length >= DEFAULT_SEARCH_LIMIT && results.value.length < MAX_DRAWER_SEARCH_RESULTS;
    } catch {
      if (requestId === latestRequestId) {
        hasMore.value = false;
      }
    } finally {
      if (requestId === latestRequestId) {
        isLoadingMore.value = false;
      }
    }
  }

  function onMapViewportChange(bounds: DrawerSearchBounds) {
    if (
      !options.enabled.value ||
      options.paused?.value ||
      lastSearchSource.value !== 'search' ||
      !hasSearched.value ||
      isSearching.value ||
      !lastSearchedBounds
    ) {
      return;
    }

    if (isViewportSignificantlyMoved(lastSearchedBounds, bounds)) {
      isAreaDirty.value = true;
    }
  }

  function setVeganFilter(next: PlaceVeganFilter) {
    if (veganFilter.value === next) {
      return;
    }

    veganFilter.value = next;
    triggerSearch(true, 'debounce');
  }

  function setWheelchairFilter(next: PlaceWheelchairFilter) {
    if (wheelchairFilter.value === next) {
      return;
    }

    wheelchairFilter.value = next;
    triggerSearch(true, 'debounce');
  }

  function resetFilters() {
    const hadFilter = isAnyAttributeFilterActive.value;
    veganFilter.value = 'all';
    wheelchairFilter.value = 'all';

    if (hadFilter && options.enabled.value) {
      triggerSearch(true, 'debounce');
    }
  }

  function resetSearch() {
    veganFilter.value = 'all';
    wheelchairFilter.value = 'all';
    resetEmptyState();
  }

  function getSavedSpotForPlace(place: DrawerNearbyPlace): Spot | null {
    const knownSpotId = savedSpotIdByKey.value.get(place.key);

    if (knownSpotId != null) {
      const found = spotsStore.spots.find((spot) => spot.id === knownSpotId);

      if (found) {
        return found;
      }
    }

    return findMatchingSavedSpot(place, spotsStore.spots);
  }

  function isPlaceSaved(place: DrawerNearbyPlace): boolean {
    return getSavedSpotForPlace(place) !== null;
  }

  function isPlaceSaving(place: DrawerNearbyPlace): boolean {
    return savingKeys.value.has(place.key);
  }

  const savedPlaceKeys = computed(() => {
    const next = new Set<string>();

    for (const place of results.value) {
      if (getSavedSpotForPlace(place) !== null) {
        next.add(place.key);
      }
    }

    return next;
  });

  const matchedSavedSpotIds = computed(() => {
    const next = new Set<number>();

    for (const place of results.value) {
      const saved = getSavedSpotForPlace(place);

      if (saved !== null) {
        next.add(saved.id);
      }
    }

    return next;
  });

  const unsavedResults = computed(() =>
    results.value.filter((place) => !savedPlaceKeys.value.has(place.key))
  );

  function registerSavedSpot(placeKey: string, spotId: number) {
    const nextSavedMap = new Map(savedSpotIdByKey.value);
    nextSavedMap.set(placeKey, spotId);
    savedSpotIdByKey.value = nextSavedMap;

    if (activePlaceKey.value === placeKey) {
      activePlaceKey.value = null;
    }
  }

  function resolvePreviewPhotoUrl(place: DrawerNearbyPlace): string | null {
    if (place.imageUrl) {
      return place.imageUrl;
    }

    return previewPhotoByKey.value.get(place.key) ?? null;
  }

  async function ensurePreviewPhoto(place: DrawerNearbyPlace): Promise<string | null> {
    if (place.imageUrl) {
      return place.imageUrl;
    }

    if (previewPhotoByKey.value.has(place.key)) {
      return previewPhotoByKey.value.get(place.key) ?? null;
    }

    if (!connectivityStore.isOnline || !place.name?.trim()) {
      return null;
    }

    previewPhotoAbortController?.abort();
    const controller = new AbortController();
    previewPhotoAbortController = controller;

    const nextLoading = new Set(loadingPhotoKeys.value);
    nextLoading.add(place.key);
    loadingPhotoKeys.value = nextLoading;

    try {
      const params = new URLSearchParams();
      params.set('name', place.name);

      if (Number.isFinite(place.lat)) {
        params.set('lat', String(place.lat));
      }

      if (Number.isFinite(place.lng)) {
        params.set('lng', String(place.lng));
      }

      if (place.city) {
        params.set('city', place.city);
      }

      if (place.category) {
        params.set('category', place.category);
      }

      params.set('variant', 'polaroid');
      params.set('limit', '1');

      const res = await fetch(`/api/spots/preview?${params.toString()}`, {
        credentials: 'include',
        signal: controller.signal,
      });

      if (!res.ok) {
        return null;
      }

      const preview = (await res.json()) as SpotPreviewResponse;

      if (controller.signal.aborted) {
        return null;
      }

      const imageUrl =
        preview.imageUrl && !preview.imageUrl.startsWith(OSM_TILE_PREFIX) ? preview.imageUrl : null;

      const nextMap = new Map(previewPhotoByKey.value);
      nextMap.set(place.key, imageUrl);
      previewPhotoByKey.value = nextMap;
      return imageUrl;
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return null;
      }

      return null;
    } finally {
      if (previewPhotoAbortController === controller) {
        previewPhotoAbortController = null;
      }

      const afterLoading = new Set(loadingPhotoKeys.value);
      afterLoading.delete(place.key);
      loadingPhotoKeys.value = afterLoading;
    }
  }

  watch(activePlaceKey, (key) => {
    if (!key) {
      return;
    }

    const target = unsavedResults.value.find((item) => item.key === key);

    if (target) {
      void ensurePreviewPhoto(target);
    }
  });

  async function enrichSavedSpotCoverPhoto(createdSpot: Spot, place: DrawerNearbyPlace) {
    try {
      const params = new URLSearchParams();

      if (place.mapsLink) {
        params.set('maps_link', place.mapsLink);
      }

      if (place.name) {
        params.set('name', place.name);
      }

      if (Number.isFinite(place.lat)) {
        params.set('lat', String(place.lat));
      }

      if (Number.isFinite(place.lng)) {
        params.set('lng', String(place.lng));
      }

      if (place.city) {
        params.set('city', place.city);
      }

      if (place.category) {
        params.set('category', place.category);
      }

      params.set('variant', 'polaroid');
      params.set('limit', '1');

      const res = await fetch(`/api/spots/preview?${params.toString()}`, {
        credentials: 'include',
      });

      if (!res.ok) {
        return;
      }

      const preview = (await res.json()) as SpotPreviewResponse;

      if (!preview.imageUrl || preview.imageUrl.startsWith(OSM_TILE_PREFIX)) {
        return;
      }

      const latest = spotsStore.spots.find((spot) => spot.id === createdSpot.id);

      if (!latest || !isDefaultTilePreviewImage(latest.image_url, createdSpot.image_url)) {
        return;
      }

      await spotsStore.update(latest.id, {
        trip_id: latest.trip_id,
        title: latest.title,
        image_url: preview.imageUrl,
        category: latest.category ?? undefined,
        note: latest.note ?? undefined,
        note_format: (latest.note_format as 'html' | 'legacy') || undefined,
        maps_link: latest.maps_link ?? undefined,
        lat: latest.lat ?? undefined,
        lng: latest.lng ?? undefined,
        is_home: Boolean(latest.is_home),
        address: latest.address ?? undefined,
        start_date: latest.start_date ?? undefined,
        end_date: latest.end_date ?? undefined,
        checkin: latest.checkin ?? undefined,
        checkout: latest.checkout ?? undefined,
        contact: latest.contact ?? undefined,
        amount: latest.amount ?? undefined,
        paid_by_user_id: latest.paid_by_user_id ?? undefined,
        link: latest.link ?? undefined,
        done: Boolean(latest.done),
        dates: latest.dates?.map((entry) => ({ date: entry.date, done: Boolean(entry.done) })),
        vegan: latest.vegan ?? null,
        wheelchair: latest.wheelchair ?? null,
      });
    } catch {
      // Hintergrund-Anreicherung ist rein optional und darf keine Fehlermeldung auslösen
    }
  }

  async function quickSavePlace(place: DrawerNearbyPlace): Promise<Spot | null> {
    const existingSpot = getSavedSpotForPlace(place);

    if (existingSpot) {
      return existingSpot;
    }

    const pendingSave = inFlightSaves.get(place.key);

    if (pendingSave) {
      return pendingSave;
    }

    const nextSaving = new Set(savingKeys.value);
    nextSaving.add(place.key);
    savingKeys.value = nextSaving;

    const savePromise = (async () => {
      try {
        const hasValidCoords = Number.isFinite(place.lat) && Number.isFinite(place.lng);
        const resolvedImageUrl = resolvePreviewPhotoUrl(place);
        const created = await spotsStore.create({
          trip_id: options.tripId,
          title: place.name,
          category: place.category || undefined,
          address: place.formatted_address || place.address || undefined,
          lat: hasValidCoords ? place.lat : undefined,
          lng: hasValidCoords ? place.lng : undefined,
          maps_link:
            place.mapsLink ||
            (hasValidCoords ? buildGoogleMapsLink(place.lat, place.lng) : undefined),
          link: place.sourceUrl || undefined,
          image_url: resolvedImageUrl || undefined,
          contact: place.contact || undefined,
          vegan: place.vegan ?? null,
          wheelchair: place.wheelchair ?? null,
        });

        registerSavedSpot(place.key, created.id);
        options.onSpotSaved?.(place.key, created);
        drawers.touchLocations();
        showToast({ message: `„${created.title}“ gespeichert`, type: 'success' });

        const needsBackgroundCoverEnrichment =
          !resolvedImageUrl &&
          (!previewPhotoByKey.value.has(place.key) ||
            (place.source !== 'search' && Boolean(place.mapsLink)));

        if (needsBackgroundCoverEnrichment) {
          void enrichSavedSpotCoverPhoto(created, place);
        }

        return created;
      } catch (err: unknown) {
        notifyError(err, {
          kind: 'api',
          method: 'POST',
          path: '/spots',
          context: 'Spot speichern',
          summaryOverride: 'Spot konnte nicht gespeichert werden',
        });
        return null;
      } finally {
        inFlightSaves.delete(place.key);
        const afterSaving = new Set(savingKeys.value);
        afterSaving.delete(place.key);
        savingKeys.value = afterSaving;
      }
    })();

    inFlightSaves.set(place.key, savePromise);
    return savePromise;
  }

  function reportSearchError() {
    if (searchError.value) {
      openErrorFeedback(searchError.value);
    }
  }

  if (getCurrentScope()) {
    onScopeDispose(() => {
      clearPendingSearch();
      previewPhotoAbortController?.abort();
      previewPhotoAbortController = null;
    });
  }

  return {
    veganFilter,
    wheelchairFilter,
    isVeganFilterActive,
    isWheelchairFilterActive,
    isAnyAttributeFilterActive,
    isKeywordVeganActive,
    isKeywordWheelchairActive,
    results,
    unsavedResults,
    isSearching,
    isLoadingMore,
    hasMore,
    hasSearched,
    searchError,
    isOfflineError,
    activePlaceKey,
    isAreaDirty,
    lastSearchSource,
    savingKeys,
    savedPlaceKeys,
    matchedSavedSpotIds,
    previewPhotoByKey,
    loadingPhotoKeys,
    isCombinedSearchActive,
    showSearchInAreaButton,
    submitSearch,
    searchInCurrentArea,
    retrySearch,
    loadMore,
    onMapViewportChange,
    setVeganFilter,
    setWheelchairFilter,
    resetFilters,
    resetSearch,
    getSavedSpotForPlace,
    registerSavedSpot,
    resolvePreviewPhotoUrl,
    ensurePreviewPhoto,
    isPlaceSaved,
    isPlaceSaving,
    quickSavePlace,
    reportSearchError,
  };
}
