import { computed, getCurrentInstance, onUnmounted, ref, watch, type Ref } from 'vue';
import type { SpotVeganStatus, SpotWheelchairStatus } from '../api/types';
import { classifyLocationInput, type PlaceLinkProvider } from '../utils/locationInputClassifier';
import { createCapturedError, useErrorNotifier, type CapturedError } from './useErrorNotifier';

export type PlaceVeganFilter = 'all' | 'yes' | 'only';
export type PlaceWheelchairFilter = 'all' | 'limited' | 'yes';

const HTTP_STATUS_UNAUTHORIZED = 401;
const HTTP_STATUS_SERVICE_UNAVAILABLE = 503;
const IME_PROCESS_KEY_CODE = 229;
const VEGAN_KEYWORD_REGEX = /\b(?:vegane[rnms]?|vegan|plant-based|plantbased)\b/i;
const WHEELCHAIR_KEYWORD_REGEX =
  /\b(?:barrierefrei\w*|barrierearm\w*|rollstuhlgerecht\w*|rollstuhlfreundlich\w*|stufenlos\w*|wheelchair[- ]?accessible|wheelchair[- ]?friendly|step[- ]?free)\b/i;

export function detectVeganQueryKeyword(query: string): boolean {
  return VEGAN_KEYWORD_REGEX.test(query.trim());
}

export function detectWheelchairQueryKeyword(query: string): boolean {
  return WHEELCHAIR_KEYWORD_REGEX.test(query.trim());
}

export interface PlaceSearchResult {
  id?: string;
  name: string;
  formatted_address: string;
  address?: string;
  lat: number;
  lng: number;
  category?: string;
  city?: string;
  country?: string;
  countryCode?: string;
  postcode?: string;
  vegan?: SpotVeganStatus;
  wheelchair?: SpotWheelchairStatus;
}

export interface UsePlaceSearchOptions {
  modelValue?: Ref<{ lat: number; lng: number } | null | undefined>;
  title?: Ref<string | undefined>;
  address?: Ref<string | undefined>;
  mapsLink?: Ref<string | undefined>;
  proximityBias?: Ref<{ lat: number; lng: number } | null | undefined>;
  center?: Ref<{ lat: number; lng: number } | undefined>;
  onSelectPlace?: (place: PlaceSearchResult) => void;
  onCommitPreviewResults?: (results: PlaceSearchResult[]) => void;
  onClearPreviewResults?: () => void;
  onMapsLinkResolved?: (coords: { lat: number; lng: number }, url: string) => void;
  onMapsLinkInput?: (url: string) => void;
  onBookingLinkInput?: (url: string) => void;
  onPlaceLinkInput?: (url: string, provider: PlaceLinkProvider) => void;
}

export function usePlaceSearch(options: UsePlaceSearchOptions = {}) {
  const inputText = ref('');
  const isSearching = ref(false);
  const isLoadingMore = ref(false);
  const hasMore = ref(false);
  const isOpen = ref(false);
  const results = ref<PlaceSearchResult[]>([]);
  const activeIndex = ref(-1);
  const selectedPlace = ref<PlaceSearchResult | null>(null);
  const shortlinkDetected = ref(false);
  const bookingLinkDetected = ref(false);
  const detectedPlaceLink = ref<{ provider: PlaceLinkProvider; label: string } | null>(null);
  const searchError = ref<CapturedError | null>(null);
  const hasSearched = ref(false);
  const veganFilter = ref<PlaceVeganFilter>('all');
  const isVeganFilterActive = computed(() => veganFilter.value !== 'all');
  const isKeywordVeganActive = computed(() => detectVeganQueryKeyword(inputText.value));
  const isVeganSearchActive = computed(
    () => isVeganFilterActive.value || isKeywordVeganActive.value
  );
  const wheelchairFilter = ref<PlaceWheelchairFilter>('all');
  const isWheelchairFilterActive = computed(() => wheelchairFilter.value !== 'all');
  const isKeywordWheelchairActive = computed(() => detectWheelchairQueryKeyword(inputText.value));
  const isWheelchairSearchActive = computed(
    () => isWheelchairFilterActive.value || isKeywordWheelchairActive.value
  );
  const isAnyAttributeFilterActive = computed(
    () => isVeganFilterActive.value || isWheelchairFilterActive.value
  );

  const { notifyError, openErrorFeedback } = useErrorNotifier();

  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let blurCloseTimer: ReturnType<typeof setTimeout> | null = null;
  let activeAbortController: AbortController | null = null;
  let latestSearchRequestId = 0;
  let pendingPreviewCommit = false;

  function hasValidProximityBias(): boolean {
    const bias = options.proximityBias?.value ?? options.center?.value;
    return Boolean(bias && Number.isFinite(bias.lat) && Number.isFinite(bias.lng));
  }

  function resolveVeganQueryParam(trimmedQuery: string): string | null {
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

  function resolveWheelchairQueryParam(trimmedQuery: string): string | null {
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

  function buildPlaceSearchUrl(trimmedQuery: string, offset?: number): string {
    const bias = options.proximityBias?.value ?? options.center?.value;
    const veganParam = resolveVeganQueryParam(trimmedQuery);
    const wheelchairParam = resolveWheelchairQueryParam(trimmedQuery);
    let url = `/api/places/search?q=${encodeURIComponent(trimmedQuery)}&limit=10`;

    if (offset !== undefined) {
      url += `&offset=${offset}`;
    }

    if (veganParam) {
      url += `&vegan=${veganParam}`;
    }

    if (wheelchairParam) {
      url += `&wheelchair=${wheelchairParam}`;
    }

    if (bias && Number.isFinite(bias.lat) && Number.isFinite(bias.lng)) {
      url += `&lat=${bias.lat}&lng=${bias.lng}`;
    }

    return url;
  }

  function clearBlurCloseTimer() {
    if (blurCloseTimer) {
      clearTimeout(blurCloseTimer);
      blurCloseTimer = null;
    }
  }

  function handleSearchFailure(err: unknown, path: string, status?: number) {
    const errorOpts = {
      kind: 'api' as const,
      method: 'GET',
      path,
      status,
      context: 'Ortssuche',
      summaryOverride: 'Ortssuche momentan nicht erreichbar',
    };
    const captured = notifyError(err, errorOpts) ?? createCapturedError(err, errorOpts);
    searchError.value = captured;
  }

  // Initialisiere Textfeld mit übergebenem Link oder Adresse nur, wenn noch kein Standort gesetzt ist
  if (options.mapsLink) {
    watch(
      options.mapsLink,
      (link) => {
        if (
          link &&
          !inputText.value &&
          !options.modelValue?.value &&
          options.title?.value === undefined
        ) {
          inputText.value = link;
        }
      },
      { immediate: true }
    );
  }

  if (options.address) {
    watch(
      options.address,
      (addr) => {
        if (
          addr &&
          !inputText.value &&
          !options.modelValue?.value &&
          !options.mapsLink?.value &&
          options.title?.value === undefined
        ) {
          inputText.value = addr;
        }
      },
      { immediate: true }
    );
  }

  function cancelDebounceAndInFlight() {
    latestSearchRequestId++;
    clearBlurCloseTimer();

    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }

    if (activeAbortController) {
      activeAbortController.abort();
      activeAbortController = null;
    }
  }

  function handleInput(val: string, immediate = false, commitPreviewOnComplete = false) {
    inputText.value = val;
    shortlinkDetected.value = false;
    bookingLinkDetected.value = false;
    detectedPlaceLink.value = null;
    searchError.value = null;
    pendingPreviewCommit = false;
    options.onClearPreviewResults?.();

    cancelDebounceAndInFlight();

    const classification = classifyLocationInput(val);

    if (
      classification.type === 'empty' &&
      !(isAnyAttributeFilterActive.value && hasValidProximityBias())
    ) {
      isSearching.value = false;
      isLoadingMore.value = false;
      hasMore.value = false;
      isOpen.value = isAnyAttributeFilterActive.value;
      results.value = [];
      activeIndex.value = -1;
      hasSearched.value = false;
      return;
    }

    if (classification.type === 'maps_link') {
      isSearching.value = false;
      isLoadingMore.value = false;
      hasMore.value = false;
      isOpen.value = false;
      results.value = [];
      activeIndex.value = -1;

      options.onMapsLinkInput?.(classification.url);

      if (classification.coords) {
        options.onMapsLinkResolved?.(classification.coords, classification.url);
      } else if (classification.isShortlink) {
        shortlinkDetected.value = true;
      }

      return;
    }

    if (classification.type === 'booking_link') {
      isSearching.value = false;
      isLoadingMore.value = false;
      hasMore.value = false;
      isOpen.value = false;
      results.value = [];
      activeIndex.value = -1;
      bookingLinkDetected.value = true;

      options.onBookingLinkInput?.(classification.url);
      options.onMapsLinkInput?.(classification.url);
      return;
    }

    if (classification.type === 'place_link') {
      isSearching.value = false;
      isLoadingMore.value = false;
      hasMore.value = false;
      isOpen.value = false;
      results.value = [];
      activeIndex.value = -1;
      detectedPlaceLink.value = {
        provider: classification.provider,
        label: classification.providerLabel,
      };

      options.onPlaceLinkInput?.(classification.url, classification.provider);
      options.onMapsLinkInput?.(classification.url);
      return;
    }

    // Free-text search query (or empty attribute proximity search)
    const trimmed = classification.type === 'query' ? classification.query.trim() : '';

    if (trimmed.length < 2 && !(isAnyAttributeFilterActive.value && hasValidProximityBias())) {
      isSearching.value = false;
      isLoadingMore.value = false;
      hasMore.value = false;
      isOpen.value = isAnyAttributeFilterActive.value;
      results.value = [];
      activeIndex.value = -1;
      hasSearched.value = false;
      return;
    }

    isSearching.value = true;
    hasMore.value = false;
    activeIndex.value = -1;
    pendingPreviewCommit = commitPreviewOnComplete && Boolean(options.onCommitPreviewResults);

    if (isAnyAttributeFilterActive.value) {
      isOpen.value = true;
    }

    const requestId = latestSearchRequestId;

    const runSearch = async () => {
      debounceTimer = null;
      const url = buildPlaceSearchUrl(trimmed);

      try {
        const controller = new AbortController();
        activeAbortController = controller;
        const res = await fetch(url, { signal: controller.signal });

        if (requestId !== latestSearchRequestId) {
          return;
        }

        if (!res.ok) {
          pendingPreviewCommit = false;
          options.onClearPreviewResults?.();

          if (res.status === HTTP_STATUS_UNAUTHORIZED) {
            results.value = [];
            hasMore.value = false;
            isOpen.value = false;
            searchError.value = null;
            return;
          }

          results.value = [];
          hasMore.value = false;
          isOpen.value = true;
          handleSearchFailure(
            new Error(`Ortssuche fehlgeschlagen (HTTP ${res.status})`),
            url,
            res.status
          );
          return;
        }

        const upstreamError = res.headers?.get?.('X-Places-Error') ?? null;
        const data = (await res.json()) as PlaceSearchResult[];

        if (requestId !== latestSearchRequestId) {
          return;
        }

        const list = Array.isArray(data) ? data : [];

        if (upstreamError && list.length === 0) {
          pendingPreviewCommit = false;
          options.onClearPreviewResults?.();
          results.value = [];
          hasMore.value = false;
          isOpen.value = true;
          handleSearchFailure(
            new Error(`Suchdienste nicht erreichbar (${upstreamError})`),
            url,
            HTTP_STATUS_SERVICE_UNAVAILABLE
          );
          return;
        }

        searchError.value = null;
        hasSearched.value = true;
        results.value = list;
        hasMore.value = list.length >= 10;

        if (list.length === 0) {
          pendingPreviewCommit = false;
          isOpen.value = true;
          options.onClearPreviewResults?.();
          return;
        }

        if (pendingPreviewCommit && options.onCommitPreviewResults) {
          pendingPreviewCommit = false;
          isOpen.value = false;
          activeIndex.value = -1;
          options.onCommitPreviewResults(list);
          return;
        }

        isOpen.value = true;
      } catch (err: unknown) {
        if (
          requestId !== latestSearchRequestId ||
          (err instanceof DOMException && err.name === 'AbortError')
        ) {
          return;
        }

        pendingPreviewCommit = false;
        options.onClearPreviewResults?.();
        results.value = [];
        hasMore.value = false;
        isOpen.value = true;
        handleSearchFailure(err, url);
      } finally {
        if (requestId === latestSearchRequestId) {
          isSearching.value = false;
        }
      }
    };

    const SEARCH_DEBOUNCE_MS = 300;

    if (immediate) {
      void runSearch();
    } else {
      debounceTimer = setTimeout(runSearch, SEARCH_DEBOUNCE_MS);
    }
  }

  async function loadMore() {
    if (isLoadingMore.value || isSearching.value || !hasMore.value) {
      return;
    }

    const classification = classifyLocationInput(inputText.value);
    const canSearchEmptyAttribute =
      classification.type === 'empty' &&
      isAnyAttributeFilterActive.value &&
      hasValidProximityBias();

    if (classification.type !== 'query' && !canSearchEmptyAttribute) {
      return;
    }

    const trimmed = classification.type === 'query' ? classification.query.trim() : '';

    if (trimmed.length < 2 && !canSearchEmptyAttribute) {
      return;
    }

    isLoadingMore.value = true;
    const requestId = latestSearchRequestId;

    try {
      const url = buildPlaceSearchUrl(trimmed, results.value.length);

      const res = await fetch(url);

      if (requestId !== latestSearchRequestId) {
        return;
      }

      if (!res.ok) {
        hasMore.value = false;
        return;
      }

      const data = (await res.json()) as PlaceSearchResult[];

      if (requestId !== latestSearchRequestId) {
        return;
      }

      if (!Array.isArray(data) || data.length === 0) {
        hasMore.value = false;
        return;
      }

      const existingIds = new Set(results.value.map((resultItem) => resultItem.id).filter(Boolean));
      const newItems: PlaceSearchResult[] = [];

      for (const item of data) {
        if (item.id && existingIds.has(item.id)) {
          continue;
        }

        const DUPLICATE_COORD_EPSILON_DEG = 0.0005;
        const isDup = results.value.some(
          (existingResult) =>
            Math.abs(existingResult.lat - item.lat) < DUPLICATE_COORD_EPSILON_DEG &&
            Math.abs(existingResult.lng - item.lng) < DUPLICATE_COORD_EPSILON_DEG &&
            existingResult.name.toLowerCase() === item.name.toLowerCase()
        );

        if (!isDup) {
          newItems.push(item);

          if (item.id) {
            existingIds.add(item.id);
          }
        }
      }

      const MAX_SEARCH_RESULTS = 50;
      results.value = [...results.value, ...newItems];
      hasMore.value = data.length >= 10 && results.value.length < MAX_SEARCH_RESULTS;
    } catch {
      if (requestId === latestSearchRequestId) {
        hasMore.value = false;
      }
    } finally {
      if (requestId === latestSearchRequestId) {
        isLoadingMore.value = false;
      }
    }
  }

  function selectPlace(place: PlaceSearchResult) {
    pendingPreviewCommit = false;
    cancelDebounceAndInFlight();
    selectedPlace.value = place;
    inputText.value = '';
    isOpen.value = false;
    hasMore.value = false;
    isLoadingMore.value = false;
    results.value = [];
    activeIndex.value = -1;
    searchError.value = null;
    options.onClearPreviewResults?.();
    options.onSelectPlace?.(place);
  }

  function resetSearch() {
    pendingPreviewCommit = false;
    selectedPlace.value = null;
    isOpen.value = false;
    hasMore.value = false;
    isLoadingMore.value = false;
    results.value = [];
    activeIndex.value = -1;
    shortlinkDetected.value = false;
    bookingLinkDetected.value = false;
    detectedPlaceLink.value = null;
    searchError.value = null;
    hasSearched.value = false;
    veganFilter.value = 'all';
    wheelchairFilter.value = 'all';
    cancelDebounceAndInFlight();
    inputText.value = '';
    options.onClearPreviewResults?.();
  }

  function applyAttributeFilterChange() {
    clearBlurCloseTimer();
    const trimmed = inputText.value.trim();

    if (isAnyAttributeFilterActive.value) {
      isOpen.value = true;

      if (trimmed.length >= 2 || hasValidProximityBias()) {
        handleInput(inputText.value, true);
      } else {
        pendingPreviewCommit = false;
        cancelDebounceAndInFlight();
        isSearching.value = false;
        isLoadingMore.value = false;
        hasMore.value = false;
        results.value = [];
        activeIndex.value = -1;
        searchError.value = null;
        hasSearched.value = false;
        options.onClearPreviewResults?.();
      }

      return;
    }

    if (trimmed.length >= 2) {
      isOpen.value = true;
      handleInput(inputText.value, true);
      return;
    }

    pendingPreviewCommit = false;
    cancelDebounceAndInFlight();
    isSearching.value = false;
    isLoadingMore.value = false;
    hasMore.value = false;
    isOpen.value = false;
    results.value = [];
    activeIndex.value = -1;
    searchError.value = null;
    hasSearched.value = false;
    options.onClearPreviewResults?.();
  }

  function setVeganFilter(next: PlaceVeganFilter) {
    veganFilter.value = next;
    applyAttributeFilterChange();
  }

  function setWheelchairFilter(next: PlaceWheelchairFilter) {
    wheelchairFilter.value = next;
    applyAttributeFilterChange();
  }

  function openDropdown() {
    clearBlurCloseTimer();
    isOpen.value = true;
    const trimmed = inputText.value.trim();

    if (
      results.value.length === 0 &&
      (trimmed.length >= 2 || (isAnyAttributeFilterActive.value && hasValidProximityBias()))
    ) {
      handleInput(inputText.value, true);
    }
  }

  function closeDropdown() {
    clearBlurCloseTimer();
    isOpen.value = false;
    activeIndex.value = -1;
  }

  function clearSearch() {
    resetSearch();
  }

  function handleArrowDownKey(e: KeyboardEvent) {
    if (!isOpen.value) {
      if (results.value.length > 0) {
        isOpen.value = true;
        activeIndex.value = 0;
      }

      return;
    }

    if (results.value.length === 0) {
      return;
    }

    e.preventDefault();
    const current =
      Number.isInteger(activeIndex.value) && activeIndex.value >= 0 ? activeIndex.value : -1;
    activeIndex.value = (current + 1) % results.value.length;
  }

  function handleArrowUpKey(e: KeyboardEvent) {
    if (!isOpen.value || results.value.length === 0) {
      return;
    }

    e.preventDefault();
    const current = Number.isInteger(activeIndex.value) ? activeIndex.value : 0;
    activeIndex.value = current <= 0 ? results.value.length - 1 : current - 1;
  }

  function canSearchCurrentInput(): boolean {
    const classification = classifyLocationInput(inputText.value);

    if (classification.type === 'query') {
      return classification.query.trim().length >= 2;
    }

    return (
      classification.type === 'empty' && isAnyAttributeFilterActive.value && hasValidProximityBias()
    );
  }

  function handleEnterKey(e: KeyboardEvent) {
    if (e.isComposing || e.keyCode === IME_PROCESS_KEY_CODE) {
      return;
    }

    if (isOpen.value && activeIndex.value >= 0 && activeIndex.value < results.value.length) {
      e.preventDefault();
      selectPlace(results.value[activeIndex.value]);
      return;
    }

    if (!options.onCommitPreviewResults) {
      return;
    }

    const canSearch = canSearchCurrentInput();

    if (debounceTimer !== null) {
      e.preventDefault();
      handleInput(inputText.value, true, true);
      return;
    }

    if (isSearching.value) {
      e.preventDefault();
      pendingPreviewCommit = true;
      return;
    }

    if (results.value.length > 0) {
      e.preventDefault();
      clearBlurCloseTimer();
      isOpen.value = false;
      activeIndex.value = -1;
      options.onCommitPreviewResults(results.value);
      return;
    }

    if (!hasSearched.value && canSearch) {
      e.preventDefault();
      handleInput(inputText.value, true, true);
      return;
    }

    if (isOpen.value || canSearch) {
      e.preventDefault();
    }
  }

  function onKeydown(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      handleArrowDownKey(e);
    } else if (e.key === 'ArrowUp') {
      handleArrowUpKey(e);
    } else if (e.key === 'Enter') {
      handleEnterKey(e);
    } else if (e.key === 'Escape') {
      if (isOpen.value) {
        e.preventDefault();
        isOpen.value = false;
      }
    }
  }

  function onBlur(e: FocusEvent, onEmitBlur?: (e: FocusEvent) => void) {
    clearBlurCloseTimer();
    blurCloseTimer = window.setTimeout(() => {
      blurCloseTimer = null;
      isOpen.value = false;
    }, 200);
    onEmitBlur?.(e);
  }

  function onFocus() {
    clearBlurCloseTimer();

    if (
      ((results.value.length > 0 || searchError.value !== null) &&
        (inputText.value.trim().length >= 2 || isAnyAttributeFilterActive.value)) ||
      isAnyAttributeFilterActive.value
    ) {
      isOpen.value = true;
    }
  }

  function reportSearchError() {
    if (searchError.value) {
      openErrorFeedback(searchError.value);
    }
  }

  if (getCurrentInstance()) {
    onUnmounted(() => {
      cancelDebounceAndInFlight();
    });
  }

  return {
    inputText,
    isSearching,
    isLoadingMore,
    hasMore,
    isOpen,
    results,
    activeIndex,
    selectedPlace,
    shortlinkDetected,
    bookingLinkDetected,
    detectedPlaceLink,
    searchError,
    hasSearched,
    veganFilter,
    isVeganFilterActive,
    isKeywordVeganActive,
    isVeganSearchActive,
    wheelchairFilter,
    isWheelchairFilterActive,
    isKeywordWheelchairActive,
    isWheelchairSearchActive,
    handleInput,
    loadMore,
    selectPlace,
    resetSearch,
    clearSearch,
    closeDropdown,
    openDropdown,
    setVeganFilter,
    setWheelchairFilter,
    reportSearchError,
    onKeydown,
    onBlur,
    onFocus,
  };
}
