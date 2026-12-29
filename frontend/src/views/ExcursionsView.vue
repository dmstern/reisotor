<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '../api/client';
import type {
  Excursion,
  ExcursionComment,
  ExcursionLike,
  IdeaRole,
  Spot,
  SpotSortMode,
  User,
} from '../api/types';
import { deriveTravelItems } from '../utils/deriveTravelItems';
import { spotCategoryMeta } from '../utils/spotCategory';
import { buildSpotScheduledDatesMap } from '../utils/spotStatus';
import {
  captureMorphSourceSnapshot,
  runSpotMorphFlight,
  type MorphSourceSnapshot,
} from '../utils/spotMorphFlight';
import { useAuthStore } from '../stores/auth';
import { useTripStore } from '../stores/trip';
import { useSpotsStore } from '../stores/spots';
import { useScheduleStore } from '../stores/schedule';
import { useDrawersStore } from '../stores/drawers';
import { useLiveSyncStore } from '../stores/liveSync';
import { useExcursionsStore } from '../stores/excursions';
import { useDiaryStore } from '../stores/diary';
import { useTracksStore } from '../stores/tracks';
import { useNotificationsStore } from '../stores/notifications';
import { useIsDesktop } from '../composables/useIsDesktop';
import { hashHighlightId } from '../utils/hashHighlight';
import SpotCard from '../components/SpotCard.vue';
import SpotDetailView from '../components/SpotDetailView.vue';
import ExcursionCard from '../components/ExcursionCard.vue';
import TourDetailView from '../components/TourDetailView.vue';
import SegmentedToggle from '../components/SegmentedToggle.vue';
import SearchFilterBar from '../components/SearchFilterBar.vue';
import TripMap from '../components/TripMap.vue';
import TrackRecordingWarningModal from '../components/TrackRecordingWarningModal.vue';
import ResizeHandle from '../components/ResizeHandle.vue';
import ViewLoadingState from '../components/ViewLoadingState.vue';
import LegTransportModal from '../components/LegTransportModal.vue';
import { SECTION_ICON_DEFS } from '../utils/sectionIcons';
import { FORM_FIELD_ICONS } from '../utils/formFieldIcons';
import { ACTION_ICONS } from '../utils/actionIcons';
import { canManageGuestVisibility, isGuestVisible } from '../utils/guestVisibility';
import { getExcludedCount, isFilterNone } from '../utils/multiSelectFilter';
import { usePersistedRef } from '../composables/usePersistedRef';
import { TOUR_ROLE_OPTIONS } from '../utils/travelRole';
import GuestVisibilityBadge from '../components/GuestVisibilityBadge.vue';
import SpotVeganBadge from '../components/SpotVeganBadge.vue';
import SpotWheelchairBadge from '../components/SpotWheelchairBadge.vue';
import AppIcon from '../components/AppIcon.vue';
import AnimatedText from '../components/AnimatedText.vue';
import Button from '../components/primitives/Button.vue';
import IconButton from '../components/primitives/IconButton.vue';
import InfoPopover from '../components/primitives/InfoPopover.vue';
import EmptyState from '../components/primitives/EmptyState.vue';
import Badge from '../components/primitives/Badge.vue';
import Accordion from '../components/primitives/Accordion.vue';
import AnimatedList from '../components/primitives/AnimatedList.vue';
import CollapseTransition from '../components/primitives/CollapseTransition.vue';

// Subkomponenten (Phase 2: UI-Dekomposition & Deduplizierung, #446)
import TabBar, { type TabBarItem } from '../components/TabBar.vue';
import ExcursionTracksList from '../components/ExcursionTracksList.vue';
import TourSerpentineWrap from '../components/TourSerpentineWrap.vue';
import SpotFormModal from '../components/SpotFormModal.vue';
import ExcursionFormModal from '../components/ExcursionFormModal.vue';
import TrackEditModal from '../components/TrackEditModal.vue';
import TourSpotAssignDropdown from '../components/TourSpotAssignDropdown.vue';
import NearbySearchResultsSection from '../components/NearbySearchResultsSection.vue';

// Composables extrahiert im Rahmen von Phase 1 (Logik- & State-Entflechtung, #446)
import { useExcursionsLayout } from '../composables/useExcursionsLayout';
import { useCategoryNavSpy } from '../composables/useCategoryNavSpy';
import {
  useExcursionsFilter,
  STATUS_FILTER_ICON,
  STATUS_FILTER_LABEL,
} from '../composables/useExcursionsFilter';
import { useTourSerpentine } from '../composables/useTourSerpentine';
import { useExcursionTracks } from '../composables/useExcursionTracks';
import { useExcursionSocial } from '../composables/useExcursionSocial';
import { useAccommodationDistances } from '../composables/useAccommodationDistances';
import {
  shouldOpenAccommodationDialog,
  toSpotInitialPlace,
  useDrawerNearbySearch,
  type DrawerNearbyPlace,
} from '../composables/useDrawerNearbySearch';
import type { SpotInitialPlace } from '../composables/useSpotForm';
import type { PlaceVeganFilter, PlaceWheelchairFilter } from '../composables/usePlaceSearch';
import type { SpotAccommodationDistanceInfo } from '../utils/spotAccommodationDistance';
import { DEFAULT_DRAWER_SPOT_PLACEHOLDER_PHRASES } from '../composables/useAnimatedPlaceholder';

const auth = useAuthStore();
const tripStore = useTripStore();
const route = useRoute();
const router = useRouter();
const tripId = tripStore.currentTripId as number;
const spotsStore = useSpotsStore();
const scheduleStore = useScheduleStore();
const drawers = useDrawersStore();
const liveSync = useLiveSyncStore();
const excursionsStore = useExcursionsStore();
const diaryStore = useDiaryStore();
const tracksStore = useTracksStore();
const notificationsStore = useNotificationsStore();
const isDesktop = useIsDesktop();

const tripMapRef = ref<InstanceType<typeof TripMap> | null>(null);
const users = ref<User[]>([]);
const loading = ref(true);
const highlightedSpotIds = ref<Set<number>>(new Set());
const highlightedExcursionIds = ref<Set<number>>(new Set());
const travelItems = computed(() => deriveTravelItems(excursionsStore.excursions, spotsStore.spots));

// 1. Layout & Responsive Bottom Sheet
const layout = useExcursionsLayout({
  isDesktop,
  tripMapRef,
});
const {
  spotsColWidth,
  resizingCol,
  onColResizeStart,
  sheetState,
  sheetDragging,
  isSheetMoving,
  sheetEl,
  sheetHeightPx,
  onSheetDragStart,
  onSheetBodyPointerDown,
  stepSheet,
  canExpandSheet,
  canCollapseSheet,
  spotsColRightPx,
  isSheetOverlayMode,
  isSpotsColCompact,
  mapCoveredBottomPx,
  mapCoveredLeftPx,
} = layout;

// 2. Filtering, Searching, Sorting & Grouping
// spotScheduledDates vorab aus Spot-Besuchstagen, Kalender-Terminen & Touren ableiten für useAccommodationDistances
const spotScheduledDatesPreview = computed(() =>
  buildSpotScheduledDatesMap(spotsStore.spots, excursionsStore.excursions, scheduleStore.items)
);

const { spotAccommodationDistances, getDistanceForCoords, fetchRouteForCoords } =
  useAccommodationDistances({
    spotScheduledDates: spotScheduledDatesPreview,
  });

const nearbyVeganFilter = ref<PlaceVeganFilter>('all');
const nearbyWheelchairFilter = ref<PlaceWheelchairFilter>('all');
const nearbyMatchedSpotIds = shallowRef<ReadonlySet<number>>(new Set());
const nearbySearchSectionRef = ref<InstanceType<typeof NearbySearchResultsSection> | null>(null);

const filter = useExcursionsFilter({
  route,
  router,
  tripId,
  highlightedSpotIds,
  highlightedExcursionIds,
  spotAccommodationDistances,
  veganFilter: nearbyVeganFilter,
  wheelchairFilter: nearbyWheelchairFilter,
  nearbyMatchedSpotIds,
});
const {
  spotViewMode,
  spotGroupBy,
  sortMode,
  groupMode,
  categoryFilter,
  statusFilter,
  tourRoleFilter,
  guestVisibilityFilter,
  searchQuery,
  spotScheduledDates,
  hasActiveFilters,
  clearAllFilters,
  removeCategoryFilter,
  removeStatusFilter,
  removeTourRoleFilter,
  tourRoleIconDef,
  tourRoleLabel,
  groupIconDef,
  groupIconColor,
  applyRouteQuery,
  loadPreferences,
  spotGroups,
  filteredSpotItems,
  filterCategoryOptions,
  excursionForGroupTitle,
} = filter;

const STATUS_FILTER_OPTIONS = ['planned', 'unplanned', 'done'] as const;
const MAP_LIST_SYNC_DEBOUNCE_MS = 250;

const mapListSync = usePersistedRef<boolean>('reisotor-map-list-sync', false);

const visibleListSpotIds = computed<number[]>(() => {
  if (groupMode.value === 'category') {
    return filteredSpotItems.value
      .filter((item) => item.spot.lat != null && item.spot.lng != null)
      .map((item) => item.spot.id);
  }

  if (groupMode.value === 'tours') {
    const ids = new Set<number>();

    for (const grp of spotGroups.value) {
      for (const item of grp.items) {
        if (item.spot.lat != null && item.spot.lng != null) {
          ids.add(item.spot.id);
        }
      }
    }

    return [...ids];
  }

  return [];
});

const visibleListSpotIdsKey = computed(() => visibleListSpotIds.value.join(','));
let mapListSyncTimer: ReturnType<typeof setTimeout> | null = null;

function hasExplicitMapFocus(): boolean {
  return Boolean(
    drawers.mapFocusExcursionId != null ||
    drawers.mapFocusDate ||
    drawers.mapFocusTrackId != null ||
    drawers.mapFocusLocation ||
    drawers.mapFocusAllPhotos
  );
}

watch(mapListSync, (enabled) => {
  if (!enabled) {
    if (mapListSyncTimer) {
      clearTimeout(mapListSyncTimer);
      mapListSyncTimer = null;
    }

    return;
  }

  if (isDetailOpen.value) {
    syncOpenDetailToMap();
    return;
  }

  if (groupMode.value === 'tracks') {
    return;
  }

  if (visibleListSpotIds.value.length > 0) {
    tripMapRef.value?.fitToSpotIds(visibleListSpotIds.value);
  }
});

watch(visibleListSpotIdsKey, () => {
  if (
    !mapListSync.value ||
    isDetailOpen.value ||
    groupMode.value === 'tracks' ||
    hasExplicitMapFocus()
  ) {
    if (mapListSyncTimer) {
      clearTimeout(mapListSyncTimer);
      mapListSyncTimer = null;
    }

    return;
  }

  if (mapListSyncTimer) {
    clearTimeout(mapListSyncTimer);
  }

  mapListSyncTimer = setTimeout(() => {
    mapListSyncTimer = null;

    if (
      mapListSync.value &&
      !isDetailOpen.value &&
      groupMode.value !== 'tracks' &&
      !hasExplicitMapFocus() &&
      visibleListSpotIds.value.length > 0
    ) {
      tripMapRef.value?.fitToSpotIds(visibleListSpotIds.value);
    }
  }, MAP_LIST_SYNC_DEBOUNCE_MS);
});

onUnmounted(() => {
  if (mapListSyncTimer) {
    clearTimeout(mapListSyncTimer);
    mapListSyncTimer = null;
  }
});

const isGuestView = computed(() => tripStore.isGuestView);
const canManageGuests = computed(
  () => !isGuestView.value && canManageGuestVisibility(tripStore.currentTrip)
);
const visibleTracks = computed(() =>
  tripStore.guestPreview
    ? tracksStore.tracks.filter((track) => track.visibility === 'guests')
    : tracksStore.tracks
);

const hasActiveFilterChips = computed(
  () =>
    (groupMode.value === 'category' && categoryFilter.value.length > 0) ||
    statusFilter.value.length > 0 ||
    tourRoleFilter.value.length > 0 ||
    (canManageGuests.value && guestVisibilityFilter.value !== 'all') ||
    (groupMode.value === 'category' &&
      (nearbySearch.isVeganFilterActive.value || nearbySearch.isWheelchairFilterActive.value))
);

const SEARCH_PLACEHOLDER_BY_MODE = {
  category: 'Spots, Orte oder Links suchen…',
  tours: 'Touren suchen...',
  tracks: 'Tracks suchen...',
} as const;
const searchPlaceholder = computed(() => SEARCH_PLACEHOLDER_BY_MODE[groupMode.value]);

const selectedExcursionId = ref<number | null>(null);
const tourDetailScreenEl = ref<HTMLElement | null>(null);
const selectedSpotId = ref<number | null>(null);
const spotDetailScreenEl = ref<HTMLElement | null>(null);

const selectedExcursion = computed(() =>
  selectedExcursionId.value != null
    ? (excursionsStore.excursions.find((e) => e.id === selectedExcursionId.value) ?? null)
    : null
);

const selectedSpot = computed(() =>
  selectedSpotId.value != null
    ? (spotsStore.spots.find((spot) => spot.id === selectedSpotId.value) ?? null)
    : null
);

const isSpotDetailOpen = computed(() => selectedSpot.value != null);

const highlightedTourFields = computed(() => {
  const highlight = notificationsStore.detailFieldHighlight;

  if (
    !highlight ||
    highlight.domain !== 'ideas' ||
    highlight.entityId !== selectedExcursion.value?.id
  ) {
    return [];
  }

  return highlight.fields;
});

const highlightedSpotFields = computed(() => {
  const highlight = notificationsStore.detailFieldHighlight;

  if (!highlight || highlight.domain !== 'spots' || highlight.entityId !== selectedSpot.value?.id) {
    return [];
  }

  return highlight.fields;
});

function clearDetailHighlightIfOther(domain: string, entityId: number) {
  const highlight = notificationsStore.detailFieldHighlight;

  if (highlight && (highlight.domain !== domain || highlight.entityId !== entityId)) {
    notificationsStore.clearDetailFieldHighlight();
  }
}

function clearDetailHighlightIfMatches(domain: string, entityId: number | null) {
  const highlight = notificationsStore.detailFieldHighlight;

  if (highlight && highlight.domain === domain && highlight.entityId === entityId) {
    notificationsStore.clearDetailFieldHighlight();
  }
}

const isTourDetailOpen = computed(
  () => !isSpotDetailOpen.value && groupMode.value === 'tours' && selectedExcursion.value != null
);

const isDetailOpen = computed(() => isSpotDetailOpen.value || isTourDetailOpen.value);

function excursionHasMapContent(excursion: Excursion): boolean {
  const hasMappedSpot = excursion.spot_ids.some((spotId) => {
    const spot = spotsStore.spots.find((spotItem) => spotItem.id === spotId);
    return spot != null && spot.lat != null && spot.lng != null;
  });

  if (hasMappedSpot) {
    return true;
  }

  return tracksStore.tracks.some((track) => track.excursion_id === excursion.id);
}

function syncOpenDetailToMap() {
  if (!mapListSync.value) {
    return;
  }

  const spot = selectedSpot.value;

  if (spot) {
    if (spot.lat != null && spot.lng != null && drawers.mapFocusKey !== `spot-${spot.id}`) {
      drawers.openMapAt(`spot-${spot.id}`);
    }

    return;
  }

  const excursion = selectedExcursion.value;

  if (
    excursion &&
    excursionHasMapContent(excursion) &&
    drawers.mapFocusExcursionId !== excursion.id
  ) {
    drawers.openMapForExcursion(excursion.id);
  }
}

watch(
  () => [selectedSpot.value?.id ?? null, selectedExcursion.value?.id ?? null] as const,
  ([spotId, excursionId], [prevSpotId, prevExcursionId]) => {
    if (!mapListSync.value) {
      return;
    }

    if (spotId != null || excursionId != null) {
      syncOpenDetailToMap();
      return;
    }

    const wasDetailOpen = prevSpotId != null || prevExcursionId != null;

    if (
      wasDetailOpen &&
      groupMode.value !== 'tracks' &&
      !hasExplicitMapFocus() &&
      visibleListSpotIds.value.length > 0
    ) {
      tripMapRef.value?.fitToSpotIds(visibleListSpotIds.value);
    }
  }
);

const detailBackLabel = computed(() => {
  if (isSpotDetailOpen.value) {
    return selectedExcursion.value != null ? 'Zurück zur Tour' : 'Alle Spots';
  }

  return 'Alle Touren';
});

const canShowSearch = computed(() => {
  if (groupMode.value === 'tracks' || isDetailOpen.value) {
    return false;
  }

  if (groupMode.value === 'category') {
    return true;
  }

  return excursionsStore.excursions.length > 0 || hasActiveFilters.value;
});

const fallbackSearchCenter = computed(() => {
  const trip = tripStore.currentTrip;

  if (
    trip?.lat != null &&
    trip?.lng != null &&
    Number.isFinite(trip.lat) &&
    Number.isFinite(trip.lng)
  ) {
    return { lat: trip.lat, lng: trip.lng };
  }

  const firstAccommodation = spotsStore.spots.find(
    (spot) =>
      spot.category === 'Unterkunft' &&
      spot.lat != null &&
      spot.lng != null &&
      Number.isFinite(spot.lat) &&
      Number.isFinite(spot.lng)
  );

  if (firstAccommodation) {
    return { lat: firstAccommodation.lat as number, lng: firstAccommodation.lng as number };
  }

  return null;
});

const isSpotsTabActive = computed(() => groupMode.value === 'category');

const isSpotsTabSearchEnabled = computed(() => isSpotsTabActive.value && !isDetailOpen.value);

const nearbySearch = useDrawerNearbySearch({
  query: searchQuery,
  enabled: isSpotsTabActive,
  paused: isDetailOpen,
  tripId,
  getVisibleBounds: () => tripMapRef.value?.getVisibleSearchBounds() ?? null,
  fallbackCenter: fallbackSearchCenter,
  veganFilter: nearbyVeganFilter,
  wheelchairFilter: nearbyWheelchairFilter,
  onResultsReady: (places, reason) => {
    tripMapRef.value?.syncSearchPreviewCamera(places, reason);
  },
  onSpotSaved: (placeKey, created) => {
    startSpotMorphTransfer(placeKey, created);
  },
});

watch(
  () => nearbySearch.matchedSavedSpotIds.value,
  (ids) => {
    nearbyMatchedSpotIds.value = ids;
  },
  { immediate: true }
);

watch(
  () => drawers.mapFocusKey,
  (key) => {
    if (key) {
      nearbySearch.activePlaceKey.value = null;
    }
  }
);

const nearbyPlaceDistances = computed<Map<string, SpotAccommodationDistanceInfo>>(() => {
  const map = new Map<string, SpotAccommodationDistanceInfo>();

  for (const place of nearbySearch.unsavedResults.value) {
    const dist = getDistanceForCoords(place.lat, place.lng, place.category);

    if (dist) {
      map.set(place.key, dist);
    }
  }

  return map;
});

watch(
  () => nearbySearch.activePlaceKey.value,
  (key) => {
    if (!key) {
      return;
    }

    const place = nearbySearch.unsavedResults.value.find((item) => item.key === key);

    if (place) {
      void fetchRouteForCoords(place.lat, place.lng, place.category);
    }
  }
);

const showCombinedSearchSections = computed(
  () => groupMode.value === 'category' && nearbySearch.isCombinedSearchActive.value
);

const localSpotsMatchedCount = computed(() =>
  spotGroups.value.reduce((total, grp) => total + grp.items.length, 0)
);

const isSearchOrAttributeFilterActive = computed(
  () =>
    searchQuery.value.trim().length > 0 ||
    (groupMode.value === 'category' && nearbySearch.isAnyAttributeFilterActive.value)
);

const isDrawerSearchCollapsed = computed(
  () =>
    isSheetOverlayMode.value &&
    sheetState.value !== 'full' &&
    !(sheetState.value === 'partial' && isSearchOrAttributeFilterActive.value)
);

const isCollapsedSearchVisible = computed(
  () => isSheetOverlayMode.value && sheetState.value === 'collapsed' && canShowSearch.value
);

const searchPlaceholderPhrases = computed(() =>
  groupMode.value === 'category' && !isDrawerSearchCollapsed.value
    ? DEFAULT_DRAWER_SPOT_PLACEHOLDER_PHRASES
    : []
);

const SPOT_SORT_MODES: readonly SpotSortMode[] = ['date', 'alpha', 'likes', 'distance'];
const TOUR_SORT_MODES: readonly SpotSortMode[] = ['date', 'alpha'];

const availableSortModes = computed(() =>
  groupMode.value === 'tours' ? TOUR_SORT_MODES : SPOT_SORT_MODES
);

const searchFilterBarRef = ref<InstanceType<typeof SearchFilterBar> | null>(null);

const activeSearchAndFilterCount = computed(() => {
  const isSpotsMode = groupMode.value === 'category';
  const nearbyAttrCount = isSpotsMode
    ? (nearbySearch.veganFilter.value !== 'all' ? 1 : 0) +
      (nearbySearch.wheelchairFilter.value !== 'all' ? 1 : 0)
    : 0;
  const isSortActive =
    availableSortModes.value.includes(sortMode.value) && sortMode.value !== 'date';

  return (
    (isSpotsMode ? getExcludedCount(categoryFilter.value, filterCategoryOptions.value) : 0) +
    getExcludedCount(statusFilter.value, STATUS_FILTER_OPTIONS) +
    getExcludedCount(tourRoleFilter.value, TOUR_ROLE_OPTIONS) +
    nearbyAttrCount +
    (isSortActive ? 1 : 0) +
    (isSpotsMode && spotGroupBy.value !== 'none' ? 1 : 0) +
    (searchQuery.value.trim() ? 1 : 0)
  );
});

function resetAllFiltersAndSearch() {
  clearAllFilters();

  if (groupMode.value === 'category') {
    nearbySearch.resetFilters();
  }
}

function onSearchSubmit() {
  if (groupMode.value === 'category') {
    nearbySearch.submitSearch();
  }

  if (isSheetOverlayMode.value) {
    searchFilterBarRef.value?.blurInput();

    if (sheetState.value === 'full') {
      sheetState.value = 'partial';
    }
  }
}

const pendingMorphSnapshots = new Map<
  string,
  { snapshot: MorphSourceSnapshot; hadLocalResults: boolean }
>();
const morphingLeavingKeys = ref<Set<string>>(new Set());
const morphingTargetSpotIds = ref<Set<number>>(new Set());
const activeMorphCount = ref(0);
const activeMorphCleanups = new Set<() => void>();
const combinedLocalHeaderRef = ref<HTMLElement | null>(null);
let isViewUnmounted = false;

function startSpotMorphTransfer(placeKey: string, spot: Spot) {
  const entry = pendingMorphSnapshots.get(placeKey);
  pendingMorphSnapshots.delete(placeKey);

  if (!entry) {
    return;
  }

  const nextLeaving = new Set(morphingLeavingKeys.value);
  nextLeaving.add(placeKey);
  morphingLeavingKeys.value = nextLeaving;

  const nextTargets = new Set(morphingTargetSpotIds.value);
  nextTargets.add(spot.id);
  morphingTargetSpotIds.value = nextTargets;

  activeMorphCount.value += 1;

  let morphEnded = false;
  let cancelFlight: (() => void) | null = null;

  const revealTarget = () => {
    const afterTargets = new Set(morphingTargetSpotIds.value);

    if (afterTargets.delete(spot.id)) {
      morphingTargetSpotIds.value = afterTargets;
    }
  };

  const finishMorph = () => {
    if (morphEnded) {
      return;
    }

    morphEnded = true;

    if (cancelFlight) {
      activeMorphCleanups.delete(cancelFlight);
      cancelFlight = null;
    }

    revealTarget();

    const afterLeaving = new Set(morphingLeavingKeys.value);
    afterLeaving.delete(placeKey);
    morphingLeavingKeys.value = afterLeaving;

    activeMorphCount.value = Math.max(0, activeMorphCount.value - 1);
  };

  void nextTick().then(() => {
    if (isViewUnmounted) {
      finishMorph();
      return;
    }

    const targetEl = getSpotElement(spot.id, null);

    if (!targetEl) {
      finishMorph();
      return;
    }

    let headerDelta = 0;

    if (!entry.hadLocalResults && combinedLocalHeaderRef.value) {
      const headerEl = combinedLocalHeaderRef.value;
      headerDelta = Math.max(0, headerEl.scrollHeight - headerEl.getBoundingClientRect().height);
    }

    cancelFlight = runSpotMorphFlight({
      source: entry.snapshot,
      targetEl,
      clipContainerEl: spotsColBodyEl.value,
      targetTopOffsetPx: headerDelta,
      onRevealTarget: revealTarget,
      onComplete: finishMorph,
    });

    if (!morphEnded && cancelFlight) {
      activeMorphCleanups.add(cancelFlight);
    }
  });
}

function onSelectNearbyPlace(place: DrawerNearbyPlace) {
  drawers.mapFocusKey = null;
  nearbySearch.activePlaceKey.value = place.key;
  tripMapRef.value?.focusPreviewPlace(place.key);

  if (isSheetOverlayMode.value && sheetState.value === 'full') {
    sheetState.value = 'partial';
  }
}

function onSelectPreviewPlaceFromMap(placeKey: string) {
  drawers.mapFocusKey = null;
  nearbySearch.activePlaceKey.value = placeKey;

  if (isSheetOverlayMode.value && sheetState.value === 'collapsed') {
    sheetState.value = 'partial';
  }
}

function onClearPreviewPlaceFromMap() {
  nearbySearch.activePlaceKey.value = null;
}

async function onQuickSaveNearbyPlace(place: DrawerNearbyPlace) {
  if (shouldOpenAccommodationDialog(place)) {
    openSpotFormFromNearbyPlace(place);
    return;
  }

  const snapshot = captureMorphSourceSnapshot(
    nearbySearchSectionRef.value?.getRowElement(place.key) ?? null
  );

  if (snapshot) {
    pendingMorphSnapshots.set(place.key, {
      snapshot,
      hadLocalResults: localSpotsMatchedCount.value > 0,
    });
  }

  const created = await nearbySearch.quickSavePlace(place);

  if (!created) {
    pendingMorphSnapshots.delete(place.key);
  }
}

const SHEET_EXPAND_FOCUS_DELAY_MS = 320;
let expandSearchTimeout: ReturnType<typeof setTimeout> | null = null;

function clearExpandSearchTimeout() {
  if (expandSearchTimeout) {
    clearTimeout(expandSearchTimeout);
    expandSearchTimeout = null;
  }
}

function expandAndFocusSearch() {
  sheetState.value = 'full';
  clearExpandSearchTimeout();

  expandSearchTimeout = setTimeout(() => {
    expandSearchTimeout = null;

    if (
      sheetDragging.value ||
      !canShowSearch.value ||
      (isSheetOverlayMode.value && sheetState.value !== 'full')
    ) {
      return;
    }

    searchFilterBarRef.value?.focusInput();
  }, SHEET_EXPAND_FOCUS_DELAY_MS);
}

watch(
  [sheetState, sheetDragging, canShowSearch, isSheetOverlayMode],
  ([state, dragging, searchable, overlay]) => {
    if (dragging || !searchable || (overlay && state !== 'full')) {
      clearExpandSearchTimeout();
    }
  }
);

// 3. Category Navigation, Sticky Sentinel & Scroll Spy
const navSpy = useCategoryNavSpy({
  spotGroups,
  isSheetOverlayMode,
  sheetState,
  sheetHeightPx,
  sheetEl,
  tripMapRef,
  shouldFocusMapOnCategorySelect: () =>
    groupMode.value === 'category' && spotGroupBy.value === 'category',
});
const {
  pageTitleHeight,
  setPageTitleRef,
  spotsColBodyEl,
  setCategoryRef,
  setTourCardRef,
  setSpotRef,
  activeCategory,
  scrollToExcursion,
  scrollToSpot,
  isCardWellVisibleInBody,
  getExcursionElement,
  getSpotElement,
  cancelProgrammaticScroll,
} = navSpy;

const categoryTabItems = computed<TabBarItem[]>(() =>
  spotGroups.value.map((grp) => ({
    key: grp.category,
    label: grp.category,
    icon: grp.iconDef,
    iconGroup: grp.iconGroup ?? 'categories',
    iconColor: groupIconColor(grp),
  }))
);

const visibleSpotGroups = computed(() => {
  if (groupMode.value === 'category' && spotGroupBy.value !== 'none') {
    const active =
      spotGroups.value.find((grp) => grp.category === activeCategory.value) ?? spotGroups.value[0];
    return active ? [active] : [];
  }

  return spotGroups.value;
});

function selectCategoryTab(category: string) {
  activeCategory.value = category;

  if (groupMode.value === 'category' && spotGroupBy.value === 'category') {
    tripMapRef.value?.focusCategory(category);
  }
}

function ensureSpotTabActive(spotId: number): boolean {
  if (groupMode.value !== 'category' || spotGroupBy.value === 'none') {
    return false;
  }

  const targetGroup = spotGroups.value.find((grp) =>
    grp.items.some((item) => item.spot.id === spotId)
  );

  if (!targetGroup || targetGroup.category === activeCategory.value) {
    return false;
  }

  activeCategory.value = targetGroup.category;
  return true;
}

// 4. Tour Serpentine Lines & Leg Modal
const serpentine = useTourSerpentine({
  spotGroups,
});
const {
  tourLines,
  getTourCols,
  getTourRows,
  getTourLayover,
  recomputeTourLine,
  setTourWrapRef,
  editingCardLeg,
  showCardLegModal,
  openCardLegModal,
  onSaveCardLeg,
  onDeleteCardLeg,
} = serpentine;

// 5. Tracks Management & Warning Modals
const tracks = useExcursionTracks({
  users,
  isSheetOverlayMode,
  sheetState,
});
const {
  onTrackShowOnMap,
  editingTrack,
  startEditTrack,
  showTrackRecordingWarningModal,
  hasActiveRecording,
  onRecordButtonClick,
  startRecordingConfirmed,
  stopTrackDirect,
} = tracks;

// 6. Social: Likes & Comments
const social = useExcursionSocial({
  users,
});
const {
  creatorLabel,
  spotCommentItemsFor,
  toggleSpotLike,
  toggleSpotCommentLike,
  submitSpotComment,
  removeSpotComment,
  updateSpotComment,
  excursionLikesFor,
  excursionLikedByMe,
  excursionCommentItemsFor,
  toggleExcursionLike,
  toggleExcursionCommentLike,
  submitExcursionComment,
  removeExcursionComment,
  updateExcursionComment,
} = social;

// Contextual Actions & Buttons (Issue #698)
const isAccommodationFilterActive = computed(() => {
  return (
    groupMode.value === 'category' &&
    categoryFilter.value.length === 1 &&
    categoryFilter.value[0] === 'Unterkunft'
  );
});

const isTravelFilterActive = computed(() => {
  return (
    groupMode.value === 'tours' &&
    tourRoleFilter.value.length > 0 &&
    !isFilterNone(tourRoleFilter.value) &&
    !tourRoleFilter.value.includes('excursion')
  );
});

const defaultTravelRole = computed<IdeaRole>(() => {
  if (
    tourRoleFilter.value.length === 1 &&
    !isFilterNone(tourRoleFilter.value) &&
    tourRoleFilter.value[0] !== 'excursion'
  ) {
    return tourRoleFilter.value[0] as IdeaRole;
  }

  const hasArrival = excursionsStore.excursions.some((e) => e.role === 'arrival');
  return hasArrival ? 'onward' : 'arrival';
});

const defaultTravelTitle = computed<string | undefined>(() => {
  if (defaultTravelRole.value === 'arrival') {
    return 'Anreise';
  }

  if (defaultTravelRole.value === 'departure') {
    return 'Abreise';
  }

  return undefined;
});

const emptyTravelCtaLabel = computed<string>(() => {
  if (defaultTravelRole.value === 'arrival') {
    return 'Anreise anlegen';
  }

  if (defaultTravelRole.value === 'departure') {
    return 'Abreise anlegen';
  }

  return 'Weiterreise anlegen';
});

const TRAVEL_BUTTON_LABELS = ['Neue Fahrt', 'Neuer Flug', 'Neuer Zug'];
const TRAVEL_LABEL_CYCLE_MS = 3500;
const travelLabelIndex = ref(0);
let travelLabelInterval: ReturnType<typeof setInterval> | null = null;

watch(
  isTravelFilterActive,
  (active) => {
    if (active) {
      if (!travelLabelInterval) {
        travelLabelInterval = setInterval(() => {
          travelLabelIndex.value = (travelLabelIndex.value + 1) % TRAVEL_BUTTON_LABELS.length;
        }, TRAVEL_LABEL_CYCLE_MS);
      }
    } else {
      if (travelLabelInterval) {
        clearInterval(travelLabelInterval);
        travelLabelInterval = null;
      }

      travelLabelIndex.value = 0;
    }
  },
  { immediate: true }
);

onUnmounted(() => {
  if (travelLabelInterval) {
    clearInterval(travelLabelInterval);
    travelLabelInterval = null;
  }
});

const currentAddButtonText = computed(() => {
  if (groupMode.value === 'tracks') {
    return hasActiveRecording.value ? 'Beenden' : 'Aufzeichnen';
  }

  if (isAccommodationFilterActive.value) {
    return 'Neue Unterkunft';
  }

  if (isTravelFilterActive.value) {
    return TRAVEL_BUTTON_LABELS[travelLabelIndex.value];
  }

  if (groupMode.value === 'tours') {
    return 'Neue Tour';
  }

  return 'Neuer Spot';
});

const currentAddButtonAriaLabel = computed(() => {
  if (groupMode.value === 'tracks') {
    return hasActiveRecording.value ? 'Aufzeichnung beenden' : 'Weg aufzeichnen';
  }

  if (isAccommodationFilterActive.value) {
    return 'Neue Unterkunft';
  }

  if (isTravelFilterActive.value) {
    return 'Neue Reise anlegen';
  }

  if (groupMode.value === 'tours') {
    return 'Neue Tour';
  }

  return 'Neuer Spot';
});

const currentAddButtonIcon = computed(() => {
  if (groupMode.value === 'tracks') {
    return hasActiveRecording.value ? ACTION_ICONS.recordStop : ACTION_ICONS.recordStart;
  }

  if (isAccommodationFilterActive.value) {
    return spotCategoryMeta('Unterkunft').tabler;
  }

  if (isTravelFilterActive.value) {
    return SECTION_ICON_DEFS.travel;
  }

  if (groupMode.value === 'tours') {
    return ACTION_ICONS.mapPlus;
  }

  return ACTION_ICONS.mapPinPlus;
});

const currentAddButtonIconGroup = computed(() => {
  if (isAccommodationFilterActive.value) {
    return 'categories' as const;
  }

  return 'actions' as const;
});

const animatedTextOptions = [
  'Neuer Spot',
  'Neue Tour',
  'Aufzeichnen',
  'Beenden',
  'Neue Unterkunft',
  ...TRAVEL_BUTTON_LABELS,
];

// 7. Tour Form Modal State & Helpers
const showExcursionModal = ref(false);
const editingExcursion = ref<Excursion | null>(null);
const activeExcursionRole = ref<IdeaRole | ''>('');
const activeExcursionTitle = ref<string | undefined>(undefined);

function openExcursionForm(initialRole?: IdeaRole | '', initialTitle?: string) {
  editingExcursion.value = null;
  activeExcursionRole.value =
    initialRole ?? (isTravelFilterActive.value ? defaultTravelRole.value : '');
  activeExcursionTitle.value =
    initialTitle ?? (isTravelFilterActive.value ? defaultTravelTitle.value : undefined);
  showExcursionModal.value = true;
}

function startEditExcursion(excursion: Excursion | number) {
  notificationsStore.clearDetailFieldHighlight();

  if (typeof excursion === 'number') {
    const found = excursionsStore.excursions.find((e) => e.id === excursion);
    editingExcursion.value = found ?? null;
  } else {
    editingExcursion.value = excursion;
  }

  showExcursionModal.value = true;
}

const excursionFormModalRef = ref<InstanceType<typeof ExcursionFormModal> | null>(null);

// 8. Spot Form Modal State
const showSpotModal = ref(false);
const editingSpot = ref<Spot | null>(null);
const defaultSpotCategory = ref<string | undefined>(undefined);
const defaultSpotTourTitle = ref<string | undefined>(undefined);
const initialSpotPlace = ref<SpotInitialPlace | null>(null);
const pendingTourIdForNewSpot = ref<number | null>(null);
const pendingAddSpotToExcursionForm = ref(false);
const pendingNearbyPlaceKey = ref<string | null>(null);

function openSpotForm(initialCategory?: string, initialTourTitle?: string) {
  editingSpot.value = null;
  initialSpotPlace.value = null;
  pendingNearbyPlaceKey.value = null;
  defaultSpotCategory.value =
    initialCategory ?? (isAccommodationFilterActive.value ? 'Unterkunft' : undefined);
  defaultSpotTourTitle.value = initialTourTitle;
  pendingTourIdForNewSpot.value = null;
  pendingAddSpotToExcursionForm.value = false;
  showSpotModal.value = true;
}

function openSpotFormFromNearbyPlace(place: DrawerNearbyPlace) {
  editingSpot.value = null;
  const resolvedPhoto = nearbySearch.resolvePreviewPhotoUrl(place);
  initialSpotPlace.value = toSpotInitialPlace({
    ...place,
    imageUrl: resolvedPhoto ?? place.imageUrl,
  });
  defaultSpotCategory.value =
    place.category || (place.source === 'booking_link' ? 'Unterkunft' : undefined);
  defaultSpotTourTitle.value = undefined;
  pendingTourIdForNewSpot.value = null;
  pendingAddSpotToExcursionForm.value = false;
  pendingNearbyPlaceKey.value = place.key;

  const snapshot = captureMorphSourceSnapshot(
    nearbySearchSectionRef.value?.getRowElement(place.key) ?? null
  );

  if (snapshot) {
    pendingMorphSnapshots.set(place.key, {
      snapshot,
      hadLocalResults: localSpotsMatchedCount.value > 0,
    });
  }

  showSpotModal.value = true;
}

function startEditSpot(spot: Spot | number) {
  notificationsStore.clearDetailFieldHighlight();

  if (typeof spot === 'number') {
    const found = spotsStore.spots.find((candidate) => candidate.id === spot);
    editingSpot.value = found ?? null;
  } else {
    editingSpot.value = spot;
  }

  initialSpotPlace.value = null;
  pendingNearbyPlaceKey.value = null;
  defaultSpotTourTitle.value = undefined;
  pendingTourIdForNewSpot.value = null;
  pendingAddSpotToExcursionForm.value = false;
  showSpotModal.value = true;
}

const TOUR_LINE_RECOMPUTE_DELAY_MS = 350;

watch(showSpotModal, (isOpen) => {
  if (isOpen) {
    return;
  }

  if (pendingNearbyPlaceKey.value) {
    pendingMorphSnapshots.delete(pendingNearbyPlaceKey.value);
  }

  pendingAddSpotToExcursionForm.value = false;
  pendingTourIdForNewSpot.value = null;
  pendingNearbyPlaceKey.value = null;
  defaultSpotTourTitle.value = undefined;
  initialSpotPlace.value = null;
});

async function onAddExistingSpotToTour(excursion: Excursion, spotId: number) {
  const current = excursionsStore.excursions.find((item) => item.id === excursion.id) ?? excursion;
  selectedExcursionId.value = current.id;

  await excursionsStore.update(current.id, {
    title: current.title,
    image_url: current.image_url ?? undefined,
    note: current.note ?? undefined,
    note_format: (current.note_format as 'html' | 'legacy') || undefined,
    date: current.date ?? undefined,
    spot_ids: [...current.spot_ids, spotId],
    legs: current.legs,
    role: current.role,
    transport_type: current.transport_type,
    departure_time: current.departure_time,
    arrival_time: current.arrival_time,
    checkin_info: current.checkin_info,
    amount: current.amount,
    paid_by_user_id: current.paid_by_user_id,
    luggage: current.luggage,
    seat: current.seat,
    ticket_link: current.ticket_link,
  });

  await nextTick();
  recomputeTourLine(current.id);
  setTimeout(() => {
    recomputeTourLine(current.id);
  }, TOUR_LINE_RECOMPUTE_DELAY_MS);
}

function onCreateSpotForTourCard(excursion: Excursion) {
  pendingTourIdForNewSpot.value = excursion.id;
  pendingAddSpotToExcursionForm.value = false;
  pendingNearbyPlaceKey.value = null;
  defaultSpotTourTitle.value = excursion.title;
  editingSpot.value = null;
  defaultSpotCategory.value = undefined;
  showSpotModal.value = true;
}

function onCreateSpotFromExcursionModal() {
  pendingAddSpotToExcursionForm.value = true;
  pendingTourIdForNewSpot.value = null;
  pendingNearbyPlaceKey.value = null;
  defaultSpotTourTitle.value = undefined;
  editingSpot.value = null;
  defaultSpotCategory.value = undefined;
  showSpotModal.value = true;
}

async function onSpotCreated(spot: Spot) {
  const isFromExcursionForm = pendingAddSpotToExcursionForm.value;
  const tourId = pendingTourIdForNewSpot.value;
  const nearbyKey = pendingNearbyPlaceKey.value;

  if (nearbyKey) {
    pendingNearbyPlaceKey.value = null;
    nearbySearch.registerSavedSpot(nearbyKey, spot.id);
    startSpotMorphTransfer(nearbyKey, spot);
  }

  if (isFromExcursionForm) {
    excursionFormModalRef.value?.addSpotIdToActiveForm(spot.id);
    pendingAddSpotToExcursionForm.value = false;
    return;
  }

  if (tourId == null) {
    return;
  }

  const excursion = excursionsStore.excursions.find((e) => e.id === tourId);

  if (excursion) {
    selectedExcursionId.value = excursion.id;

    if (!excursion.spot_ids.includes(spot.id)) {
      await onAddExistingSpotToTour(excursion, spot.id);
    } else {
      await nextTick();
      recomputeTourLine(excursion.id);
      setTimeout(() => {
        recomputeTourLine(excursion.id);
      }, TOUR_LINE_RECOMPUTE_DELAY_MS);
    }
  }

  pendingTourIdForNewSpot.value = null;
  defaultSpotTourTitle.value = undefined;
}

function onAddButtonClick() {
  if (groupMode.value === 'tracks') {
    onRecordButtonClick();
  } else if (groupMode.value === 'tours') {
    if (isTravelFilterActive.value) {
      openExcursionForm(defaultTravelRole.value, defaultTravelTitle.value);
    } else {
      openExcursionForm();
    }
  } else if (isAccommodationFilterActive.value) {
    openSpotForm('Unterkunft');
  } else {
    openSpotForm();
  }
}

// Detail Drill-Down & Map Cross-Focus Orchestration
let savedTourListScrollTop = 0;
let savedSpotListScrollTop = 0;
let savedTourDetailScrollTop = 0;
let lastTransitionSource: 'list' | 'tour' | 'spot' = 'list';

const selectedExcursionStationItems = computed(() => {
  const excursion = selectedExcursion.value;

  if (!excursion) {
    return [];
  }

  const spotById = new Map(spotsStore.spots.map((spot) => [spot.id, spot]));
  const items: Array<{ kind: 'spot'; spot: Spot }> = [];

  for (const spotId of excursion.spot_ids) {
    const spot = spotById.get(spotId);

    if (spot && (!tripStore.guestPreview || isGuestVisible(spot.guest_visible))) {
      items.push({ kind: 'spot', spot });
    }
  }

  return items;
});

const selectedSpotLayoverMinutes = computed(() => {
  const excursion = selectedExcursion.value;
  const spot = selectedSpot.value;

  if (!excursion || !spot) {
    return null;
  }

  const items = selectedExcursionStationItems.value;
  const idx = items.findIndex((item) => item.spot.id === spot.id);

  if (idx <= 0 || idx >= items.length - 1) {
    return null;
  }

  return getTourLayover(excursion, items, idx);
});

const TOUR_LINE_SETTLE_DELAY_MS = 320;
const TOUR_LINE_FINAL_DELAY_MS = 420;
let tourLineTimeouts: ReturnType<typeof setTimeout>[] = [];

function clearTourLineTimeouts() {
  for (const timer of tourLineTimeouts) {
    clearTimeout(timer);
  }

  tourLineTimeouts = [];
}

const tourViewTransitionName = ref<'tour-drill-forward' | 'tour-drill-back' | ''>('');
let pendingDetailFocusExcursionId: number | null = null;
let pendingDetailFocusSpotId: number | null = null;

watch(selectedExcursionId, (newId, oldId) => {
  clearTourLineTimeouts();
  pendingDetailFocusExcursionId = newId;

  if (newId != null) {
    excursionsStore.lastViewedExcursionId = newId;
  }

  if (
    newId != null &&
    oldId == null &&
    selectedSpotId.value == null &&
    groupMode.value === 'tours'
  ) {
    tourViewTransitionName.value = 'tour-drill-forward';
  }

  if (newId == null) {
    return;
  }

  nextTick(() => recomputeTourLine(newId));
  tourLineTimeouts.push(
    setTimeout(() => recomputeTourLine(newId), TOUR_LINE_SETTLE_DELAY_MS),
    setTimeout(() => recomputeTourLine(newId), TOUR_LINE_FINAL_DELAY_MS)
  );
});

function parseRouteId(param: unknown): number | null {
  const raw = Array.isArray(param) ? param[0] : param;

  if (raw == null || raw === '') {
    return null;
  }

  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function syncDetailRoute(
  target: { excursionId: number | null; spotId: number | null },
  mode: 'push' | 'replace' = 'push'
) {
  const currentExcursionId = parseRouteId(route.params.excursionId);
  const currentSpotId = parseRouteId(route.params.spotId);
  const targetTripId = route.params.tripId ? String(route.params.tripId) : String(tripId);

  if (target.excursionId != null && target.spotId != null) {
    if (
      route.name === 'excursion-spot-detail' &&
      currentExcursionId === target.excursionId &&
      currentSpotId === target.spotId
    ) {
      return;
    }

    void router[mode]({
      name: 'excursion-spot-detail',
      params: {
        tripId: targetTripId,
        excursionId: String(target.excursionId),
        spotId: String(target.spotId),
      },
      query: route.query,
    });
    return;
  }

  if (target.spotId != null) {
    if (
      route.name === 'spot-detail' &&
      currentExcursionId == null &&
      currentSpotId === target.spotId
    ) {
      return;
    }

    void router[mode]({
      name: 'spot-detail',
      params: {
        tripId: targetTripId,
        spotId: String(target.spotId),
      },
      query: route.query,
    });
    return;
  }

  if (
    route.name === 'excursions' &&
    currentExcursionId === target.excursionId &&
    currentSpotId == null
  ) {
    return;
  }

  void router[mode]({
    name: 'excursions',
    params: {
      tripId: targetTripId,
      excursionId: target.excursionId != null ? String(target.excursionId) : '',
    },
    query: route.query,
  });
}

watch(
  () => [route.params.excursionId, route.params.spotId] as const,
  ([newExcParam, newSpotParam], oldParams) => {
    const routeExcursionId = parseRouteId(newExcParam);
    const routeSpotId = parseRouteId(newSpotParam);
    const isInitialCall = oldParams === undefined;

    if (routeExcursionId != null && groupMode.value !== 'tours') {
      groupMode.value = 'tours';
    } else if (routeSpotId != null && routeExcursionId == null && groupMode.value !== 'category') {
      groupMode.value = 'category';
    }

    const prevSpotId = selectedSpotId.value;
    const prevExcursionId = selectedExcursionId.value;

    if (!isInitialCall) {
      const prevDepth = (prevExcursionId != null ? 1 : 0) + (prevSpotId != null ? 1 : 0);
      const nextDepth = (routeExcursionId != null ? 1 : 0) + (routeSpotId != null ? 1 : 0);

      if (prevSpotId != null && routeSpotId != null && prevSpotId !== routeSpotId) {
        tourViewTransitionName.value = '';
      } else if (nextDepth > prevDepth) {
        tourViewTransitionName.value = 'tour-drill-forward';
      } else if (nextDepth < prevDepth) {
        tourViewTransitionName.value = 'tour-drill-back';
      }
    }

    if (prevSpotId == null && routeSpotId != null && spotsColBodyEl.value) {
      if (routeExcursionId != null && prevExcursionId === routeExcursionId) {
        savedTourDetailScrollTop = spotsColBodyEl.value.scrollTop;
      } else {
        savedSpotListScrollTop = spotsColBodyEl.value.scrollTop;
      }
    } else if (prevExcursionId == null && routeExcursionId != null && spotsColBodyEl.value) {
      savedTourListScrollTop = spotsColBodyEl.value.scrollTop;
    }

    if (prevSpotId != null && routeSpotId == null) {
      lastTransitionSource = 'spot';
    } else if (prevExcursionId == null && routeExcursionId != null) {
      lastTransitionSource = 'list';
    }

    if (selectedExcursionId.value !== routeExcursionId) {
      const closingExcId = selectedExcursionId.value;
      selectedExcursionId.value = routeExcursionId;

      if (closingExcId != null && drawers.mapFocusExcursionId === closingExcId) {
        drawers.mapFocusExcursionId = null;
      }
    }

    if (selectedSpotId.value !== routeSpotId) {
      const closingSpotId = selectedSpotId.value;
      selectedSpotId.value = routeSpotId;

      if (routeSpotId != null) {
        spotsStore.lastViewedSpotId = routeSpotId;
        pendingDetailFocusSpotId = routeSpotId;
      } else if (closingSpotId != null && drawers.mapFocusKey === `spot-${closingSpotId}`) {
        drawers.mapFocusKey = null;
      }
    }
  },
  { immediate: true }
);

watch(
  () =>
    [
      selectedExcursionId.value,
      selectedExcursion.value,
      loading.value,
      excursionsStore.loaded,
    ] as const,
  ([id, excursion, isLoading, isLoaded]) => {
    if (id == null || excursion != null || isLoading || !isLoaded) {
      return;
    }

    selectedExcursionId.value = null;
    excursionsStore.lastViewedExcursionId = null;

    if (drawers.mapFocusExcursionId === id) {
      drawers.mapFocusExcursionId = null;
    }

    syncDetailRoute({ excursionId: null, spotId: selectedSpotId.value }, 'replace');
  }
);

watch(
  () => [selectedSpotId.value, selectedSpot.value, loading.value, spotsStore.loaded] as const,
  ([id, spot, isLoading, isLoaded]) => {
    if (id == null || spot != null || isLoading || !isLoaded) {
      return;
    }

    selectedSpotId.value = null;
    spotsStore.lastViewedSpotId = null;

    if (drawers.mapFocusKey === `spot-${id}`) {
      drawers.mapFocusKey = null;
    }

    syncDetailRoute({ excursionId: selectedExcursionId.value, spotId: null }, 'replace');
  }
);

watch(selectedExcursionStationItems, () => {
  if (selectedExcursionId.value != null) {
    const id = selectedExcursionId.value;
    nextTick(() => recomputeTourLine(id));
  }
});

watch(groupMode, (newMode) => {
  tourViewTransitionName.value = '';

  if (newMode !== 'tours') {
    excursionsStore.lastViewedExcursionId = null;
  }

  if (newMode !== 'tours' && selectedExcursionId.value != null) {
    selectedExcursionId.value = null;
  }

  if (newMode !== 'category' && selectedSpotId.value != null && selectedExcursionId.value == null) {
    selectedSpotId.value = null;
    spotsStore.lastViewedSpotId = null;
  }

  if (
    (newMode !== 'tours' && parseRouteId(route.params.excursionId) != null) ||
    (newMode !== 'category' &&
      parseRouteId(route.params.spotId) != null &&
      parseRouteId(route.params.excursionId) == null)
  ) {
    syncDetailRoute({ excursionId: null, spotId: null }, 'replace');
  }
});

function focusLastViewedExcursionCard() {
  const excursionId = excursionsStore.lastViewedExcursionId;

  if (excursionId == null || isDetailOpen.value || groupMode.value !== 'tours') {
    return;
  }

  const cardEl = getExcursionElement(excursionId);

  if (!cardEl) {
    return;
  }

  excursionsStore.lastViewedExcursionId = null;
  cardEl.focus({ preventScroll: true });

  if (!isCardWellVisibleInBody(cardEl)) {
    void scrollToExcursion(excursionId);
  }
}

function focusLastViewedSpotCard() {
  const spotId = spotsStore.lastViewedSpotId;

  if (spotId == null || isSpotDetailOpen.value) {
    return;
  }

  if (!isTourDetailOpen.value && groupMode.value !== 'category') {
    return;
  }

  if (!isTourDetailOpen.value && ensureSpotTabActive(spotId)) {
    void nextTick(() => {
      focusLastViewedSpotCard();
    });
    return;
  }

  const cardEl = getSpotElement(spotId, selectedExcursionId.value);

  if (!cardEl) {
    return;
  }

  spotsStore.lastViewedSpotId = null;
  cardEl.focus({ preventScroll: true });

  if (!isCardWellVisibleInBody(cardEl)) {
    void scrollToSpot(cardEl);
  }
}

const TOUR_DETAIL_FOCUSABLE_SELECTOR =
  'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

function focusFirstElementInDetail(container: HTMLElement | null) {
  if (!container) {
    return false;
  }

  if (document.activeElement && container.contains(document.activeElement)) {
    return true;
  }

  const firstFocusable = container.querySelector<HTMLElement>(TOUR_DETAIL_FOCUSABLE_SELECTOR);

  if (firstFocusable) {
    firstFocusable.focus({ preventScroll: true });
    return true;
  }

  return false;
}

function focusFirstElementInTourDetail() {
  if (
    !isTourDetailOpen.value ||
    selectedExcursionId.value == null ||
    pendingDetailFocusExcursionId !== selectedExcursionId.value
  ) {
    return;
  }

  if (focusFirstElementInDetail(tourDetailScreenEl.value)) {
    pendingDetailFocusExcursionId = null;
  }
}

function focusFirstElementInSpotDetail() {
  if (
    !isSpotDetailOpen.value ||
    selectedSpotId.value == null ||
    pendingDetailFocusSpotId !== selectedSpotId.value
  ) {
    return;
  }

  if (focusFirstElementInDetail(spotDetailScreenEl.value)) {
    pendingDetailFocusSpotId = null;
  }
}

watch(
  () => [loading.value, isSpotDetailOpen.value, isTourDetailOpen.value, groupMode.value] as const,
  ([isLoading, spotOpen, tourOpen, mode]) => {
    if (isLoading) {
      return;
    }

    if (spotOpen) {
      focusFirstElementInSpotDetail();
      return;
    }

    if (tourOpen && mode === 'tours') {
      if (lastTransitionSource === 'spot') {
        focusLastViewedSpotCard();
      } else {
        focusFirstElementInTourDetail();
      }

      return;
    }

    if (mode === 'tours' && excursionsStore.lastViewedExcursionId != null) {
      focusLastViewedExcursionCard();
    } else if (mode === 'category' && spotsStore.lastViewedSpotId != null) {
      focusLastViewedSpotCard();
    }
  },
  { flush: 'post' }
);

function onTourViewEnter() {
  if (!spotsColBodyEl.value) {
    return;
  }

  if (isSpotDetailOpen.value) {
    spotsColBodyEl.value.scrollTop = 0;
    nextTick(focusFirstElementInSpotDetail);
    return;
  }

  if (isTourDetailOpen.value && selectedExcursionId.value != null) {
    if (lastTransitionSource === 'spot') {
      spotsColBodyEl.value.scrollTop = savedTourDetailScrollTop;
      nextTick(focusLastViewedSpotCard);
    } else {
      spotsColBodyEl.value.scrollTop = 0;
      nextTick(focusFirstElementInTourDetail);
    }

    return;
  }

  spotsColBodyEl.value.scrollTop =
    groupMode.value === 'tours' ? savedTourListScrollTop : savedSpotListScrollTop;
  nextTick(() => {
    if (groupMode.value === 'tours') {
      focusLastViewedExcursionCard();
    } else {
      focusLastViewedSpotCard();
    }
  });
}

function onTourViewAfterEnter() {
  if (isSpotDetailOpen.value) {
    focusFirstElementInSpotDetail();
    return;
  }

  if (isTourDetailOpen.value && selectedExcursionId.value != null) {
    recomputeTourLine(selectedExcursionId.value);

    if (lastTransitionSource === 'spot') {
      focusLastViewedSpotCard();
      spotsStore.lastViewedSpotId = null;
    } else {
      focusFirstElementInTourDetail();
    }

    return;
  }

  if (groupMode.value === 'tours') {
    focusLastViewedExcursionCard();
    excursionsStore.lastViewedExcursionId = null;
  } else {
    focusLastViewedSpotCard();
    spotsStore.lastViewedSpotId = null;
  }
}

async function openTourDetail(excursionId: number) {
  if (selectedExcursionId.value === excursionId && selectedSpotId.value == null) {
    return;
  }

  clearDetailHighlightIfOther('ideas', excursionId);

  if (drawers.mapFocusExcursionId && drawers.mapFocusExcursionId !== excursionId) {
    drawers.mapFocusExcursionId = null;
  }

  if (drawers.mapFocusKey != null) {
    drawers.mapFocusKey = null;
  }

  if (selectedExcursionId.value == null && spotsColBodyEl.value) {
    savedTourListScrollTop = spotsColBodyEl.value.scrollTop;
  }

  lastTransitionSource = 'list';
  tourViewTransitionName.value = 'tour-drill-forward';
  selectedSpotId.value = null;
  selectedExcursionId.value = excursionId;
  syncDetailRoute({ excursionId, spotId: null }, 'push');

  await nextTick();
  recomputeTourLine(excursionId);
}

async function closeTourDetail() {
  const closingId = selectedExcursionId.value;
  clearDetailHighlightIfMatches('ideas', closingId);
  lastTransitionSource = 'tour';
  tourViewTransitionName.value = 'tour-drill-back';
  selectedSpotId.value = null;
  selectedExcursionId.value = null;

  if (closingId != null && drawers.mapFocusExcursionId === closingId) {
    drawers.mapFocusExcursionId = null;
  }

  syncDetailRoute({ excursionId: null, spotId: null }, 'push');

  await nextTick();
}

async function openSpotDetail(
  spotId: number,
  options?: { excursionId?: number | null; replace?: boolean }
) {
  const targetExcursionId = options?.excursionId !== undefined ? options.excursionId : null;

  if (selectedSpotId.value === spotId && selectedExcursionId.value === targetExcursionId) {
    return;
  }

  clearDetailHighlightIfOther('spots', spotId);

  if (drawers.mapFocusKey && drawers.mapFocusKey !== `spot-${spotId}`) {
    drawers.mapFocusKey = null;
  }

  if (
    drawers.mapFocusExcursionId != null &&
    (targetExcursionId == null || drawers.mapFocusExcursionId !== targetExcursionId)
  ) {
    drawers.mapFocusExcursionId = null;
  }

  if (selectedSpotId.value == null) {
    if (targetExcursionId != null && selectedExcursionId.value === targetExcursionId) {
      savedTourDetailScrollTop = spotsColBodyEl.value?.scrollTop ?? 0;
    } else {
      savedSpotListScrollTop = spotsColBodyEl.value?.scrollTop ?? 0;
    }

    tourViewTransitionName.value = 'tour-drill-forward';
  } else {
    tourViewTransitionName.value = '';

    if (spotsColBodyEl.value) {
      spotsColBodyEl.value.scrollTop = 0;
    }
  }

  lastTransitionSource = 'spot';
  selectedExcursionId.value = targetExcursionId;
  selectedSpotId.value = spotId;
  spotsStore.lastViewedSpotId = spotId;
  pendingDetailFocusSpotId = spotId;
  syncDetailRoute(
    { excursionId: targetExcursionId, spotId },
    options?.replace ? 'replace' : 'push'
  );
}

async function closeSpotDetail() {
  const closingSpotId = selectedSpotId.value;
  clearDetailHighlightIfMatches('spots', closingSpotId);
  const parentExcursionId = selectedExcursionId.value;
  lastTransitionSource = 'spot';
  tourViewTransitionName.value = 'tour-drill-back';
  selectedSpotId.value = null;

  if (closingSpotId != null && drawers.mapFocusKey === `spot-${closingSpotId}`) {
    drawers.mapFocusKey = null;
  }

  syncDetailRoute({ excursionId: parentExcursionId, spotId: null }, 'push');

  await nextTick();
}

function closeActiveDetail() {
  if (isSpotDetailOpen.value) {
    void closeSpotDetail();
  } else {
    void closeTourDetail();
  }
}

function onExcursionCardOpen(excursion: Excursion) {
  openTourDetail(excursion.id);
}

function onCancelProgrammaticScroll() {
  cancelProgrammaticScroll();
}

function onSpotShowOnMap(spot: Spot) {
  sheetState.value = 'partial';
  drawers.openMapAt(`spot-${spot.id}`);

  if (isSheetOverlayMode.value) {
    nextTick(() => {
      if (spotsColBodyEl.value) {
        spotsColBodyEl.value.scrollTop = 0;
      }
    });
  }
}

function onExcursionShowOnMap(excursionId: number) {
  sheetState.value = 'partial';
  selectedExcursionId.value = excursionId;
  drawers.openMapForExcursion(excursionId);
}

async function onFocusSpotFromMap(spotId: number) {
  const stayInCurrentTour =
    selectedExcursion.value != null && selectedExcursion.value.spot_ids.includes(spotId);
  const excursionId = stayInCurrentTour ? selectedExcursion.value!.id : null;

  if (!stayInCurrentTour) {
    groupMode.value = 'category';
  }

  if (sheetState.value === 'collapsed' || sheetState.value === 'full') {
    sheetState.value = 'partial';
  }

  await nextTick();
  await openSpotDetail(spotId, { excursionId });
}

async function onFocusExcursionFromMap(excursionId: number) {
  groupMode.value = 'tours';

  if (sheetState.value === 'collapsed' || sheetState.value === 'full') {
    sheetState.value = 'partial';
  }

  await nextTick();
  await openTourDetail(excursionId);
}

// Drawer & Map Focus Watchers
watch(
  () => [
    drawers.mapFocusDate,
    drawers.mapFocusExcursionId,
    drawers.mapFocusKey,
    drawers.mapFocusTrackId,
    drawers.mapFocusLocation,
  ],
  ([date, excId, key, trackId, loc]) => {
    if (date != null || excId != null || key != null || trackId != null || loc != null) {
      if (sheetState.value === 'collapsed' || sheetState.value === 'full') {
        sheetState.value = 'partial';
      }
    }
  }
);

watch(
  () => [drawers.mapFocusTrackId, drawers.focusVersion],
  ([trackId]) => {
    if (trackId != null) {
      groupMode.value = 'tracks';
    }
  },
  { immediate: true }
);

watch(
  () => [drawers.mapFocusExcursionId, drawers.focusVersion],
  ([excId]) => {
    if (excId != null) {
      nextTick(() => {
        onFocusExcursionFromMap(excId);
      });
    }
  }
);

watch(
  () => [drawers.mapFocusKey, drawers.focusVersion],
  ([key]) => {
    if (typeof key === 'string') {
      if (key.startsWith('spot-')) {
        const spotId = Number(key.replace('spot-', ''));

        if (!Number.isNaN(spotId)) {
          nextTick(() => {
            onFocusSpotFromMap(spotId);
          });
        }
      } else if (key.startsWith('excursion-')) {
        const excursionId = Number(key.replace('excursion-', ''));

        if (!Number.isNaN(excursionId)) {
          nextTick(() => {
            onFocusExcursionFromMap(excursionId);
          });
        }
      }
    }
  }
);

const dayFocusExcursionIds = computed(() => {
  const date = drawers.mapFocusDate;

  if (!date) {
    return new Set<number>();
  }

  return new Set(
    excursionsStore.excursions
      .filter((excursion) => excursion.date === date)
      .map((excursion) => excursion.id)
  );
});

const dayFocusSpotIds = computed(() => {
  const date = drawers.mapFocusDate;

  if (!date) {
    return new Set<number>();
  }

  const nextSpotIds = new Set<number>();

  for (const spot of spotsStore.spots) {
    if (spot.dates?.some((entry) => entry.date === date)) {
      nextSpotIds.add(spot.id);
    }
  }

  for (const item of scheduleStore.items) {
    if (item.date === date && item.spot_id != null) {
      nextSpotIds.add(item.spot_id);
    }
  }

  for (const entry of diaryStore.entries) {
    if (entry.date === date && Array.isArray(entry.spot_ids)) {
      for (const spotId of entry.spot_ids) {
        nextSpotIds.add(spotId);
      }
    }
  }

  return nextSpotIds;
});

watch(
  () => [drawers.mapFocusDate, drawers.focusVersion, loading.value] as const,
  ([date, , isLoading]) => {
    if (!date || isLoading) {
      return;
    }

    nextTick(() => {
      const firstExcursionId = dayFocusExcursionIds.value.values().next().value;

      if (groupMode.value === 'tours' && firstExcursionId != null) {
        scrollToExcursion(firstExcursionId);
        return;
      }

      const firstSpotId = dayFocusSpotIds.value.values().next().value;

      if (firstSpotId == null) {
        return;
      }

      if (ensureSpotTabActive(firstSpotId)) {
        void nextTick(() => {
          const el = getSpotElement(firstSpotId, selectedExcursionId.value);
          scrollToSpot(el ?? firstSpotId);
        });
        return;
      }

      const el = getSpotElement(firstSpotId, selectedExcursionId.value);
      scrollToSpot(el ?? firstSpotId);
    });
  },
  { immediate: true }
);

// Hash Watcher
watch(
  () => route.hash,
  async (newHash) => {
    if (!newHash) {
      return;
    }

    const spotId = hashHighlightId(newHash, 'spot');

    if (spotId != null) {
      await nextTick();
      drawers.openMapAt(`spot-${spotId}`);
      onFocusSpotFromMap(spotId);
      return;
    }

    const excursionId = hashHighlightId(newHash, 'excursion') ?? hashHighlightId(newHash, 'travel');

    if (excursionId == null) {
      return;
    }

    await nextTick();
    drawers.openMapForExcursion(excursionId);
    onFocusExcursionFromMap(excursionId);
  }
);

watch(
  () => drawers.mapFocusKey,
  (newKey) => {
    if (!newKey && route.hash.startsWith('#spot-')) {
      router.replace({ path: route.path, query: route.query, hash: '' });
    }
  }
);

watch(
  () => drawers.mapFocusExcursionId,
  (newId) => {
    if (
      newId == null &&
      (route.hash.startsWith('#excursion-') || route.hash.startsWith('#travel-'))
    ) {
      router.replace({ path: route.path, query: route.query, hash: '' });
    }
  }
);

function onDetailKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.defaultPrevented || !isDetailOpen.value) {
    return;
  }

  if (
    showSpotModal.value ||
    showExcursionModal.value ||
    showCardLegModal.value ||
    showTrackRecordingWarningModal.value ||
    editingTrack.value != null ||
    document.querySelector('.modal, .picker-backdrop, .dropdown-menu, [role="dialog"]')
  ) {
    return;
  }

  closeActiveDetail();
}

onMounted(async () => {
  window.addEventListener('keydown', onDetailKeydown);
  applyRouteQuery();

  if (parseRouteId(route.params.excursionId) != null && groupMode.value !== 'tours') {
    groupMode.value = 'tours';
  } else if (parseRouteId(route.params.spotId) != null && groupMode.value !== 'category') {
    groupMode.value = 'category';
  }

  filter.markSeenForGroupMode(groupMode.value);
  const hashId = hashHighlightId(route.hash, 'spot');
  const excursionHashId =
    hashHighlightId(route.hash, 'excursion') ?? hashHighlightId(route.hash, 'travel');

  try {
    await tripStore.ensureLoaded();
    const isGuest =
      tripStore.isGuestRole ||
      tripStore.trips.find((trip) => trip.id === Number(tripId))?.my_role === 'guest';
    const [usersRes, likesRes, commentsRes] = await Promise.all([
      isGuest ? Promise.resolve<User[]>([]) : api.get<User[]>(`/trips/${tripId}/members`),
      api.get<ExcursionLike[]>(`/ideas/likes?trip_id=${tripId}`),
      api.get<ExcursionComment[]>(`/ideas/comments?trip_id=${tripId}`),
      spotsStore.load(),
      excursionsStore.load(),
      diaryStore.load(),
      loadPreferences(),
    ]);
    users.value = usersRes;
    social.excursionLikes.value = likesRes;
    social.excursionComments.value = commentsRes;
  } catch {
    // Offline and not yet cached
  } finally {
    loading.value = false;
  }

  if (hashId != null) {
    await nextTick();
    drawers.openMapAt(`spot-${hashId}`);
    await onFocusSpotFromMap(hashId);
  } else if (excursionHashId != null) {
    await nextTick();
    drawers.openMapForExcursion(excursionHashId);
    await onFocusExcursionFromMap(excursionHashId);
  } else if (drawers.mapFocusKey) {
    if (drawers.mapFocusKey.startsWith('spot-')) {
      const spotId = Number(drawers.mapFocusKey.replace('spot-', ''));

      if (!Number.isNaN(spotId)) {
        await nextTick();
        await onFocusSpotFromMap(spotId);
      }
    } else if (drawers.mapFocusKey.startsWith('excursion-')) {
      const excId = Number(drawers.mapFocusKey.replace('excursion-', ''));

      if (!Number.isNaN(excId)) {
        await nextTick();
        await onFocusExcursionFromMap(excId);
      }
    }
  } else if (drawers.mapFocusExcursionId != null) {
    await nextTick();
    await onFocusExcursionFromMap(drawers.mapFocusExcursionId);
  }
});

onUnmounted(() => {
  isViewUnmounted = true;
  window.removeEventListener('keydown', onDetailKeydown);
  clearExpandSearchTimeout();
  clearTourLineTimeouts();

  for (const cleanup of Array.from(activeMorphCleanups)) {
    cleanup();
  }

  activeMorphCleanups.clear();
  pendingMorphSnapshots.clear();

  notificationsStore.clearDetailFieldHighlight();
  drawers.mapFocusKey = null;
  drawers.mapFocusExcursionId = null;
  drawers.mapFocusDate = null;
  drawers.mapFocusTrackId = null;
  sheetState.value = 'collapsed';
});
</script>

<template>
  <div class="page" v-if="!loading" :style="{ '--page-title-height': pageTitleHeight + 'px' }">
    <h1 class="page-title" :ref="setPageTitleRef">
      <AppIcon :icon="SECTION_ICON_DEFS.map" :size="22" group="navigation" /> Karte
    </h1>
    <div
      class="layout"
      :style="{
        '--spots-col-width': spotsColWidth + 'px',
        '--spots-col-right-px': `${spotsColRightPx}px`,
      }"
    >
      <div
        ref="sheetEl"
        class="spots-col"
        :class="[
          isSheetOverlayMode ? sheetState : null,
          {
            dragging: sheetDragging,
            'is-sheet-moving': isSheetMoving,
            'is-compact': isSpotsColCompact,
          },
        ]"
      >
        <div class="sheet-handle-row" @pointerdown="onSheetDragStart">
          <div
            class="sheet-title-group"
            :class="{ 'is-collapsed-search': isCollapsedSearchVisible }"
          >
            <template v-if="isCollapsedSearchVisible">
              <h2 class="sr-only">
                {{ groupMode === 'tours' ? 'Touren' : 'Spots' }}
              </h2>
              <button
                type="button"
                class="collapsed-search-trigger"
                :class="{
                  'has-query': Boolean(searchQuery.trim()),
                  'has-active-filters': activeSearchAndFilterCount > 0,
                }"
                :aria-label="
                  activeSearchAndFilterCount > 0
                    ? `${searchPlaceholder} (${activeSearchAndFilterCount} Filter aktiv)`
                    : searchPlaceholder
                "
                @click="expandAndFocusSearch"
              >
                <AppIcon
                  :icon="ACTION_ICONS.search"
                  :size="16"
                  group="actions"
                  class="collapsed-search-icon"
                />
                <span class="collapsed-search-text">
                  {{ searchQuery.trim() || searchPlaceholder }}
                </span>
                <Badge
                  v-if="activeSearchAndFilterCount > 0"
                  variant="primary"
                  size="sm"
                  class="collapsed-search-badge"
                >
                  {{ activeSearchAndFilterCount }}
                </Badge>
              </button>
            </template>
            <template v-else-if="isSheetOverlayMode && isDetailOpen">
              <div
                class="sheet-handle"
                role="separator"
                aria-orientation="horizontal"
                :aria-label="
                  isSpotDetailOpen ? 'Spot-Details ein-/ausklappen' : 'Tour-Details ein-/ausklappen'
                "
              >
                <Button
                  variant="ghost"
                  size="md"
                  shape="squircle"
                  :icon="ACTION_ICONS.arrowLeft"
                  class="tour-detail-back-btn"
                  @pointerdown.stop
                  @click="closeActiveDetail"
                >
                  {{ detailBackLabel }}
                </Button>
              </div>
            </template>
            <template v-else>
              <div
                class="sheet-handle"
                role="separator"
                aria-orientation="horizontal"
                aria-label="Spots-Liste ein-/ausklappen"
              >
                <h2 class="sheet-title">
                  <AnimatedText
                    aria-hidden="true"
                    :text="
                      groupMode === 'tours' ? 'Touren' : groupMode === 'tracks' ? 'Tracks' : 'Spots'
                    "
                    :direction="groupMode === 'tours' ? 'up' : 'down'"
                  />
                  <span class="sr-only">{{
                    groupMode === 'tours' ? 'Touren' : groupMode === 'tracks' ? 'Tracks' : 'Spots'
                  }}</span>
                </h2>
              </div>
              <InfoPopover
                v-if="sheetState !== 'collapsed'"
                class="header-info-popover"
                size="sm"
                :title="
                  groupMode === 'tours'
                    ? 'Was sind Touren?'
                    : groupMode === 'tracks'
                      ? 'Was sind Tracks?'
                      : 'Was sind Spots?'
                "
                :aria-label="
                  groupMode === 'tours'
                    ? 'Was sind Touren?'
                    : groupMode === 'tracks'
                      ? 'Was sind Tracks?'
                      : 'Was sind Spots?'
                "
                :menu-width="300"
              >
                <template v-if="groupMode === 'tours'">
                  <p>
                    <strong>Touren</strong> fassen mehrere Spots zu einer gemeinsamen Route oder
                    einem Tagesausflug zusammen. Eignet sich bspw. auch, um An- oder Abreise auf der
                    Karte zu visualisieren.
                  </p>
                  <p v-if="!isGuestView" class="popover-tip">
                    <strong>Tipp:</strong> Klicke auf eine Tour-Kachel, um deren Route und Wege auf
                    der Karte anzuzeigen.
                  </p>
                </template>
                <template v-else-if="groupMode === 'tracks'">
                  <p>
                    <strong>Tracks</strong> zeichnen deine zurückgelegten Wege per GPS auf. Du
                    kannst sie auf der Karte nachverfolgen, mit Mitreisenden teilen oder Touren
                    zuordnen.
                  </p>
                  <p v-if="!isGuestView" class="popover-tip">
                    <strong>Tipp:</strong> Starte eine Aufzeichnung per Klick auf „Aufzeichnen“ oder
                    direkt über den Button auf der Karte.
                  </p>
                </template>
                <template v-else>
                  <p>
                    <strong>Spots</strong> sind einzelne Orte (Restaurants, Sehenswürdigkeiten,
                    Strände, …) – als Ideensammlung oder zur Reiseplanung.
                  </p>
                  <p v-if="!isGuestView" class="popover-tip">
                    <strong>Tipp:</strong> Ziehe eine Spot-Karte direkt auf einen Kalendertag oder
                    eine Tour, um sie einzutakten.
                  </p>
                </template>
              </InfoPopover>
            </template>
          </div>
          <div class="sheet-handle-actions">
            <IconButton
              v-if="
                sheetState !== 'collapsed' &&
                sheetState !== 'full' &&
                canShowSearch &&
                isDrawerSearchCollapsed
              "
              variant="ghost"
              size="md"
              :active="activeSearchAndFilterCount > 0"
              :icon="ACTION_ICONS.search"
              :badge="activeSearchAndFilterCount > 0 ? activeSearchAndFilterCount : undefined"
              :title="
                activeSearchAndFilterCount > 0
                  ? `Suche & Filter öffnen (${activeSearchAndFilterCount} aktiv)`
                  : 'Suche & Filter öffnen'
              "
              :aria-label="
                activeSearchAndFilterCount > 0
                  ? `Suche und Filter öffnen (${activeSearchAndFilterCount} aktiv)`
                  : 'Suche und Filter öffnen'
              "
              @click="expandAndFocusSearch"
            />
            <Button
              v-if="!isGuestView && sheetState !== 'collapsed' && !isDetailOpen"
              size="md"
              class="add-button"
              :class="{ recording: groupMode === 'tracks' && hasActiveRecording }"
              :variant="groupMode === 'tracks' && hasActiveRecording ? 'danger' : 'primary'"
              :aria-label="currentAddButtonAriaLabel"
              @click="onAddButtonClick"
            >
              <AppIcon :icon="currentAddButtonIcon" :size="16" :group="currentAddButtonIconGroup" />
              <span class="add-button__label">
                <AnimatedText
                  :text="currentAddButtonText"
                  :options="animatedTextOptions"
                  :direction="groupMode === 'tours' ? 'up' : 'down'"
                />
              </span>
            </Button>
            <div class="sheet-stepper">
              <IconButton
                variant="ghost"
                size="md"
                class="sheet-step-btn"
                :disabled="!canCollapseSheet"
                :icon="ACTION_ICONS.foldDown"
                aria-label="Spots-Liste weiter runterschieben"
                title="Runterschieben"
                @click="stepSheet(-1)"
              />
              <IconButton
                variant="ghost"
                size="md"
                class="sheet-step-btn"
                :disabled="!canExpandSheet"
                :icon="ACTION_ICONS.foldUp"
                aria-label="Spots-Liste weiter hochschieben"
                title="Hochschieben"
                @click="stepSheet(1)"
              />
            </div>
          </div>
        </div>
        <div
          class="spots-col-body"
          ref="spotsColBodyEl"
          :inert="isSheetOverlayMode && sheetState === 'collapsed'"
          @pointerdown="onSheetBodyPointerDown"
          @touchstart.passive="onCancelProgrammaticScroll"
          @wheel.passive="onCancelProgrammaticScroll"
          @touchmove.passive="onCancelProgrammaticScroll"
        >
          <!-- Sprungziel für TripMap.vue's Tag-/Ausflug-Stationen-Liste: mobil (siehe TripMap.vue's
           Teleport) landet sie hier statt als Overlay über der Karte zu schweben (verdeckte dort
           Kartenausschnitt und teils die Zoom-Steuerung). Auf Desktop bleibt sie unverändert Teil
           der Karte-Spalte (Teleport dort deaktiviert), dieser Anker bleibt also leer. -->
          <div id="map-focus-dock" class="map-focus-dock"></div>
          <div v-if="!isSheetOverlayMode && !isDetailOpen" class="header">
            <h2>
              <AnimatedText
                :text="
                  groupMode === 'tours' ? 'Touren' : groupMode === 'tracks' ? 'Tracks' : 'Spots'
                "
                :direction="groupMode === 'tours' ? 'up' : 'down'"
              />
              <!-- Der frühere, immer sichtbare Erklärtext nahm spürbar Platz weg, v. a. auf mobile
               (Nutzer-Feedback) - jetzt hinter einem Info-Button versteckt, gleiches
               Popover-Muster (Backdrop + .picker-menu) wie die Kategorie-/Status-Filter unten statt
               eines neuen Tooltip-Mechanismus. -->
              <InfoPopover
                class="header-info-popover"
                size="sm"
                :title="
                  groupMode === 'tours'
                    ? 'Was sind Touren?'
                    : groupMode === 'tracks'
                      ? 'Was sind Tracks?'
                      : 'Was sind Spots?'
                "
                :aria-label="
                  groupMode === 'tours'
                    ? 'Was sind Touren?'
                    : groupMode === 'tracks'
                      ? 'Was sind Tracks?'
                      : 'Was sind Spots?'
                "
                :menu-width="300"
              >
                <template v-if="groupMode === 'tours'">
                  <p>
                    <strong>Touren</strong> fassen mehrere Spots zu einer gemeinsamen Route oder
                    einem Tagesausflug zusammen. Eignet sich bspw. auch, um An- oder Abreise auf der
                    Karte zu visualisieren.
                  </p>
                  <p v-if="!isGuestView" class="popover-tip">
                    <strong>Tipp:</strong> Klicke auf eine Tour-Kachel, um deren Route und Wege auf
                    der Karte anzuzeigen.
                  </p>
                </template>
                <template v-else-if="groupMode === 'tracks'">
                  <p>
                    <strong>Tracks</strong> zeichnen deine zurückgelegten Wege per GPS auf. Du
                    kannst sie auf der Karte nachverfolgen, mit Mitreisenden teilen oder Touren
                    zuordnen.
                  </p>
                  <p v-if="!isGuestView" class="popover-tip">
                    <strong>Tipp:</strong> Starte eine Aufzeichnung per Klick auf „Aufzeichnen“ oder
                    direkt über den Button auf der Karte.
                  </p>
                </template>
                <template v-else>
                  <p>
                    <strong>Spots</strong> sind einzelne Orte (Restaurants, Sehenswürdigkeiten,
                    Strände, …) – als Ideensammlung oder zur Reiseplanung.
                  </p>
                  <p v-if="!isGuestView" class="popover-tip">
                    <strong>Tipp:</strong> Ziehe eine Spot-Karte direkt auf einen Kalendertag oder
                    eine Tour, um sie einzutakten.
                  </p>
                </template>
              </InfoPopover>
            </h2>
            <div v-if="!isGuestView" class="header-actions">
              <Button
                size="md"
                class="add-button"
                :class="{ recording: groupMode === 'tracks' && hasActiveRecording }"
                :variant="groupMode === 'tracks' && hasActiveRecording ? 'danger' : 'primary'"
                :aria-label="currentAddButtonAriaLabel"
                @click="onAddButtonClick"
              >
                <AppIcon
                  :icon="currentAddButtonIcon"
                  :size="16"
                  :group="currentAddButtonIconGroup"
                />
                <span class="add-button__label">
                  <AnimatedText
                    :text="currentAddButtonText"
                    :options="animatedTextOptions"
                    :direction="groupMode === 'tours' ? 'up' : 'down'"
                  />
                </span>
              </Button>
            </div>
          </div>
          <!-- #515: Der 3-teilige SegmentedToggle (Spots / Touren / Tracks) bekommt eine eigene Zeile
           in voller Breite, damit die größeren 40px-Buttons auch auf 320px ohne Quetschen sitzen. -->
          <SegmentedToggle
            v-if="!isDetailOpen"
            v-model="groupMode"
            class="header-mode-toggle"
            :options="[
              {
                value: 'category',
                label: 'Spots',
                icon: FORM_FIELD_ICONS.category,
                iconGroup: 'formFields',
                dot: liveSync.hasUnseen('spots'),
              },
              {
                value: 'tours',
                label: 'Touren',
                icon: SECTION_ICON_DEFS.excursions,
                iconGroup: 'navigation',
                dot: liveSync.hasUnseen('ideas'),
              },
              {
                value: 'tracks',
                label: 'Tracks',
                icon: ACTION_ICONS.history,
                iconGroup: 'actions',
              },
            ]"
          />
          <div class="subheader" v-if="!isGuestView && hasActiveRecording">
            <div class="active-recording-banner">
              <span class="recording-pulse-dot" aria-hidden="true"></span>
              <span class="recording-banner-text">Standortaufzeichnung aktiv</span>
            </div>
          </div>

          <!-- Touren-Formular: Modale Komponente mit useTourForm (#446) -->
          <ExcursionFormModal
            v-if="!isGuestView"
            ref="excursionFormModalRef"
            v-model:show="showExcursionModal"
            v-model:excursion="editingExcursion"
            :default-role="activeExcursionRole"
            :default-title="activeExcursionTitle"
            :users="users"
            :excursion-for-group-title="excursionForGroupTitle"
            @create-spot="onCreateSpotFromExcursionModal"
          />

          <Accordion
            v-if="canShowSearch"
            :expanded="!isDrawerSearchCollapsed"
            class="drawer-search-accordion"
            inner-class="drawer-search-accordion-inner"
          >
            <div class="filter-bar">
              <SearchFilterBar
                ref="searchFilterBarRef"
                v-model:search-query="searchQuery"
                v-model:spot-view-mode="spotViewMode"
                v-model:spot-group-by="spotGroupBy"
                v-model:sort-mode="sortMode"
                v-model:category-filter="categoryFilter"
                v-model:status-filter="statusFilter"
                v-model:tour-role-filter="tourRoleFilter"
                v-model:guest-visibility-filter="guestVisibilityFilter"
                v-model:map-sync-enabled="mapListSync"
                :sort-options="availableSortModes"
                :show-spot-display-options="groupMode === 'category'"
                :show-place-attribute-filters="groupMode === 'category'"
                :show-category-filter="groupMode === 'category'"
                :show-guest-visibility-filter="canManageGuests"
                :show-map-sync-toggle="groupMode !== 'tracks'"
                :vegan-filter="nearbyVeganFilter"
                :wheelchair-filter="nearbyWheelchairFilter"
                :category-options="filterCategoryOptions"
                :search-placeholder="searchPlaceholder"
                :placeholder-phrases="searchPlaceholderPhrases"
                @update:vegan-filter="nearbySearch.setVeganFilter"
                @update:wheelchair-filter="nearbySearch.setWheelchairFilter"
                @submit-search="onSearchSubmit"
              />

              <Accordion :expanded="hasActiveFilterChips" class="filter-chips-accordion">
                <AnimatedList tag="div" class="filter-chips">
                  <template v-if="groupMode === 'category'">
                    <Badge
                      v-if="isFilterNone(categoryFilter)"
                      key="cat-none"
                      variant="primary"
                      size="sm"
                      closable
                      close-aria-label="Filter entfernen"
                      close-title="Filter entfernen"
                      class="filter-chip"
                      @close="categoryFilter = []"
                    >
                      Keine Kategorien
                    </Badge>
                    <Badge
                      v-for="cat in isFilterNone(categoryFilter) ? [] : categoryFilter"
                      :key="`cat-${cat}`"
                      variant="primary"
                      size="sm"
                      closable
                      close-aria-label="Filter entfernen"
                      close-title="Filter entfernen"
                      class="filter-chip"
                      @close="removeCategoryFilter(cat)"
                    >
                      <AppIcon :icon="groupIconDef(cat)" :size="13" group="categories" /> {{ cat }}
                    </Badge>
                  </template>
                  <Badge
                    v-if="isFilterNone(statusFilter)"
                    key="status-none"
                    variant="primary"
                    size="sm"
                    closable
                    close-aria-label="Filter entfernen"
                    close-title="Filter entfernen"
                    class="filter-chip"
                    @close="statusFilter = []"
                  >
                    Kein Status
                  </Badge>
                  <Badge
                    v-for="status in isFilterNone(statusFilter) ? [] : statusFilter"
                    :key="`status-${status}`"
                    variant="primary"
                    size="sm"
                    closable
                    close-aria-label="Filter entfernen"
                    close-title="Filter entfernen"
                    class="filter-chip"
                    @close="removeStatusFilter(status)"
                  >
                    <AppIcon :icon="STATUS_FILTER_ICON[status]" :size="13" group="actions" />
                    {{ STATUS_FILTER_LABEL[status] }}
                  </Badge>
                  <Badge
                    v-if="isFilterNone(tourRoleFilter)"
                    key="role-none"
                    variant="primary"
                    size="sm"
                    closable
                    close-title="Filter entfernen"
                    close-aria-label="Filter entfernen"
                    class="filter-chip"
                    @close="tourRoleFilter = []"
                  >
                    Keine Tour-Typen
                  </Badge>
                  <Badge
                    v-for="role in isFilterNone(tourRoleFilter) ? [] : tourRoleFilter"
                    :key="`role-${role}`"
                    variant="primary"
                    size="sm"
                    closable
                    close-title="Filter entfernen"
                    close-aria-label="Filter entfernen"
                    class="filter-chip"
                    @close="removeTourRoleFilter(role)"
                  >
                    <AppIcon :icon="tourRoleIconDef(role)" :size="13" group="categories" />
                    {{ tourRoleLabel(role) }}
                  </Badge>
                  <GuestVisibilityBadge
                    v-if="canManageGuests && guestVisibilityFilter !== 'all'"
                    key="guest-visibility"
                    :visible="guestVisibilityFilter === 'guests'"
                    closable
                    class="filter-chip"
                    @close="guestVisibilityFilter = 'all'"
                  />
                  <SpotVeganBadge
                    v-if="groupMode === 'category' && nearbySearch.isVeganFilterActive.value"
                    key="attr-vegan"
                    :vegan="nearbyVeganFilter === 'only' ? 'only' : 'yes'"
                    closable
                    close-title="Vegan-Filter entfernen"
                    close-aria-label="Vegan-Filter entfernen"
                    class="filter-chip"
                    @close="nearbySearch.setVeganFilter('all')"
                  />
                  <SpotWheelchairBadge
                    v-if="groupMode === 'category' && nearbySearch.isWheelchairFilterActive.value"
                    key="attr-wheelchair"
                    :wheelchair="nearbyWheelchairFilter === 'yes' ? 'yes' : 'limited'"
                    closable
                    close-title="Barrierefreiheit-Filter entfernen"
                    close-aria-label="Barrierefreiheit-Filter entfernen"
                    class="filter-chip"
                    @close="nearbySearch.setWheelchairFilter('all')"
                  />
                </AnimatedList>
              </Accordion>
            </div>
          </Accordion>

          <!-- Spot-Formular: Modale Komponente mit useSpotForm (#446) -->
          <SpotFormModal
            v-if="!isGuestView"
            v-model:show="showSpotModal"
            v-model:spot="editingSpot"
            :default-category="defaultSpotCategory"
            :default-tour-title="defaultSpotTourTitle"
            :initial-place="initialSpotPlace"
            :trip-id="tripId"
            :users="users"
            :spot-scheduled-dates="spotScheduledDates"
            @created="onSpotCreated"
          />

          <template v-if="groupMode !== 'tracks'">
            <Transition
              :name="tourViewTransitionName || undefined"
              :css="Boolean(tourViewTransitionName)"
              :mode="tourViewTransitionName ? 'out-in' : undefined"
              @enter="onTourViewEnter"
              @after-enter="onTourViewAfterEnter"
            >
              <div
                v-if="isSpotDetailOpen && selectedSpot"
                key="spot-detail"
                ref="spotDetailScreenEl"
                class="tour-detail-screen spot-detail-screen"
              >
                <div v-if="!isSheetOverlayMode" class="tour-detail-back-bar">
                  <Button
                    variant="ghost"
                    size="md"
                    shape="squircle"
                    :icon="ACTION_ICONS.arrowLeft"
                    class="tour-detail-back-btn"
                    @click="closeSpotDetail"
                  >
                    {{ detailBackLabel }}
                  </Button>
                </div>

                <SpotDetailView
                  :key="selectedSpot.id"
                  :spot="selectedSpot"
                  :creator-label="creatorLabel(selectedSpot.created_by)"
                  :payer-label="creatorLabel(selectedSpot.paid_by_user_id)"
                  :has-multiple-members="users.length > 1"
                  :like-count="spotsStore.likeCountFor(selectedSpot.id)"
                  :liked="spotsStore.likedByMe(selectedSpot.id, auth.user?.id)"
                  :comments="spotCommentItemsFor(selectedSpot.id)"
                  :scheduled-date="spotScheduledDates.get(selectedSpot.id) ?? null"
                  :accommodation-distance="spotAccommodationDistances.get(selectedSpot.id) ?? null"
                  :layover-minutes="selectedSpotLayoverMinutes"
                  :can-manage-guest-visibility="canManageGuests"
                  :read-only="isGuestView"
                  :highlighted-fields="highlightedSpotFields"
                  @edit="startEditSpot"
                  @toggle-like="toggleSpotLike(selectedSpot.id)"
                  @submit-comment="(content) => submitSpotComment(selectedSpot!.id, content)"
                  @remove-comment="removeSpotComment"
                  @update-comment="updateSpotComment"
                  @toggle-comment-like="toggleSpotCommentLike"
                  @show-on-map="onSpotShowOnMap(selectedSpot)"
                  @update-note="(html) => spotsStore.updateNote(selectedSpot!.id, html)"
                  @toggle-guest-visibility="
                    (spot) => spotsStore.setGuestVisible(spot.id, !spot.guest_visible)
                  "
                />
              </div>

              <div
                v-else-if="isTourDetailOpen && selectedExcursion"
                key="tour-detail"
                ref="tourDetailScreenEl"
                class="tour-detail-screen"
              >
                <div v-if="!isSheetOverlayMode" class="tour-detail-back-bar">
                  <Button
                    variant="ghost"
                    size="md"
                    shape="squircle"
                    :icon="ACTION_ICONS.arrowLeft"
                    class="tour-detail-back-btn"
                    @click="closeTourDetail"
                  >
                    Alle Touren
                  </Button>
                </div>

                <TourDetailView
                  :key="selectedExcursion.id"
                  :excursion="selectedExcursion"
                  :creator-label="creatorLabel(selectedExcursion.created_by)"
                  :like-count="excursionLikesFor(selectedExcursion.id).length"
                  :liked="excursionLikedByMe(selectedExcursion.id)"
                  :comments="excursionCommentItemsFor(selectedExcursion.id)"
                  :stations="spotsStore.spots"
                  :travel-items="travelItems"
                  :can-manage-guest-visibility="canManageGuests"
                  :read-only="isGuestView"
                  :highlighted-fields="highlightedTourFields"
                  @edit="startEditExcursion"
                  @toggle-like="toggleExcursionLike(selectedExcursion.id)"
                  @submit-comment="
                    (content) => submitExcursionComment(selectedExcursion!.id, content)
                  "
                  @remove-comment="removeExcursionComment"
                  @update-comment="updateExcursionComment"
                  @toggle-comment-like="toggleExcursionCommentLike"
                  @show-on-map="onExcursionShowOnMap(selectedExcursion.id)"
                  @update-note="(html) => excursionsStore.updateNote(selectedExcursion!.id, html)"
                  @toggle-guest-visibility="
                    (exc) => excursionsStore.setGuestVisible(exc.id, !exc.guest_visible)
                  "
                >
                  <template #stations>
                    <TourSerpentineWrap
                      v-if="selectedExcursionStationItems.length"
                      :excursion="selectedExcursion"
                      :items="selectedExcursionStationItems"
                      :tour-line="tourLines.get(selectedExcursion.id)"
                      :cols="getTourCols(selectedExcursion.id)"
                      :rows="getTourRows(selectedExcursion, selectedExcursionStationItems)"
                      :highlighted-ids="highlightedSpotIds"
                      :day-focus-highlighted-ids="dayFocusSpotIds"
                      :users="users"
                      :get-tour-layover="getTourLayover"
                      :set-spot-ref="setSpotRef"
                      :set-tour-wrap-ref="setTourWrapRef"
                      :read-only="isGuestView"
                      @open-leg-modal="
                        (fromSpot, toSpot) => openCardLegModal(selectedExcursion!, fromSpot, toSpot)
                      "
                      @edit-spot="(spot) => startEditSpot(spot.id)"
                      @open-spot="
                        (spot) => openSpotDetail(spot.id, { excursionId: selectedExcursion!.id })
                      "
                      @add-spot-to-tour="
                        (spotId) => onAddExistingSpotToTour(selectedExcursion!, spotId)
                      "
                      @create-spot-for-tour="onCreateSpotForTourCard(selectedExcursion!)"
                    />
                    <div v-else class="empty tour-empty-group">
                      <p class="tour-empty-text">
                        {{
                          isGuestView
                            ? 'Dieser Tour sind keine freigegebenen Spots zugeordnet.'
                            : 'Noch keine Spots zugeordnet – füge Stationen hinzu oder bearbeite die Tour-Details.'
                        }}
                      </p>
                      <div v-if="!isGuestView" class="tour-empty-actions">
                        <TourSpotAssignDropdown
                          :spots="spotsStore.spots"
                          :selected-spot-ids="selectedExcursion?.spot_ids ?? []"
                          @select-spot="
                            (spotId) => onAddExistingSpotToTour(selectedExcursion!, spotId)
                          "
                          @create-spot="onCreateSpotForTourCard(selectedExcursion!)"
                        />
                        <Button
                          variant="secondary"
                          size="sm"
                          class="tour-empty-action-btn"
                          @click="startEditExcursion(selectedExcursion)"
                        >
                          <AppIcon :icon="ACTION_ICONS.edit" :size="13" group="actions" />
                          <span>Tour bearbeiten</span>
                        </Button>
                      </div>
                    </div>
                  </template>
                </TourDetailView>
              </div>

              <div
                v-else
                key="list-view"
                class="tour-list-screen"
                :class="{ 'is-morph-transfer-active': activeMorphCount > 0 }"
              >
                <CollapseTransition>
                  <div
                    v-if="showCombinedSearchSections && localSpotsMatchedCount > 0"
                    ref="combinedLocalHeaderRef"
                    class="combined-local-header-wrap"
                    data-testid="combined-local-section-header"
                  >
                    <div class="combined-local-header">
                      <h3 class="combined-section-title">
                        <span>In deiner Reise</span>
                        <Badge variant="default" size="sm">
                          {{ localSpotsMatchedCount }}
                        </Badge>
                      </h3>
                    </div>
                  </div>
                </CollapseTransition>
                <!-- Klassische Tab-Navigation bei aktiver Spot-Gruppierung -->
                <div
                  v-if="groupMode === 'category' && spotGroupBy !== 'none' && spotGroups.length > 1"
                  class="spots-category-tabs"
                >
                  <TabBar
                    :tabs="categoryTabItems"
                    :active-key="activeCategory ?? spotGroups[0]?.category ?? ''"
                    :fade-bg="
                      isSheetOverlayMode && sheetState !== 'full' ? 'transparent' : 'surface'
                    "
                    @select="selectCategoryTab"
                  />
                </div>
                <AnimatedList tag="div" class="tour-groups-list">
                  <section
                    class="group category-group"
                    :class="{
                      'is-tour-group': !!grp.excursion,
                    }"
                    v-for="grp in visibleSpotGroups"
                    :key="grp.category || 'ungrouped'"
                  >
                    <ExcursionCard
                      v-if="grp.excursion"
                      :ref="(el) => setTourCardRef(grp.category, grp.excursion!.id, el)"
                      class="tour-group-card"
                      :excursion="grp.excursion"
                      :highlighted="highlightedExcursionIds.has(grp.excursion.id)"
                      :focused="dayFocusExcursionIds.has(grp.excursion.id)"
                      :stations="spotsStore.spots"
                      :travel-items="travelItems"
                      :can-manage-guest-visibility="canManageGuests"
                      @open="onExcursionCardOpen(grp.excursion)"
                    />
                    <template v-else>
                      <h3
                        v-if="
                          groupMode !== 'category' ||
                          (spotGroupBy !== 'none' && spotGroups.length <= 1)
                        "
                        class="category-heading"
                        :ref="(el) => setCategoryRef(grp.category, el)"
                      >
                        <AppIcon
                          :icon="grp.iconDef"
                          :group="grp.iconGroup ?? 'categories'"
                          :color="groupIconColor(grp)"
                        />
                        {{ grp.category }}
                      </h3>
                      <!-- Nicht-Touren (Kategorie-Modus): Standard-Grid oder kompakte Liste (#928) -->
                      <AnimatedList
                        tag="div"
                        class="grid cards"
                        :class="{ 'is-list-mode': spotViewMode === 'list' }"
                      >
                        <template v-for="(item, index) in grp.items" :key="`spot-${item.spot.id}`">
                          <SpotCard
                            :ref="(el) => setSpotRef(item.spot.id, el, null)"
                            class="staggered-spot"
                            :class="{
                              'is-morph-target-hidden': morphingTargetSpotIds.has(item.spot.id),
                            }"
                            :style="[
                              { '--stagger-idx': index, '--stagger-total': grp.items.length },
                            ]"
                            :spot="item.spot"
                            :layout="spotViewMode"
                            :highlighted="highlightedSpotIds.has(item.spot.id)"
                            :focused="dayFocusSpotIds.has(item.spot.id)"
                            :payer-label="creatorLabel(item.spot.paid_by_user_id)"
                            :has-multiple-members="users.length > 1"
                            :accommodation-distance="
                              spotAccommodationDistances.get(item.spot.id) ?? null
                            "
                            :can-manage-guest-visibility="canManageGuests"
                            :read-only="isGuestView"
                            @edit="startEditSpot"
                            @open="(spot) => openSpotDetail(spot.id, { excursionId: null })"
                          />
                        </template>
                      </AnimatedList>
                    </template>
                  </section>
                </AnimatedList>
                <Transition name="fade">
                  <div
                    v-if="!spotGroups.length && !showCombinedSearchSections"
                    class="empty-state-wrap"
                  >
                    <EmptyState
                      v-if="
                        isAccommodationFilterActive && !searchQuery.trim() && !statusFilter.length
                      "
                    >
                      Noch keine Unterkunft eingetragen. Trage hier dein Hotel, deine Ferienwohnung
                      oder deinen Campingplatz ein.
                    </EmptyState>
                    <EmptyState
                      v-else-if="
                        isTravelFilterActive && !searchQuery.trim() && !statusFilter.length
                      "
                    >
                      Noch keine Reise eingetragen. Hinterlege deine Anreise, Flüge oder
                      Zugverbindungen.
                    </EmptyState>
                    <EmptyState v-else>
                      <template v-if="hasActiveFilters">
                        Keine {{ groupMode === 'tours' ? 'Touren' : 'Spots' }} für die aktuellen
                        Filter oder Suchbegriffe gefunden.
                      </template>
                      <template v-else-if="groupMode === 'tours'">
                        Noch keine Touren angelegt.
                      </template>
                      <template v-else> Noch keine Spots angelegt. </template>
                    </EmptyState>

                    <Button
                      v-if="
                        !isGuestView &&
                        isAccommodationFilterActive &&
                        !searchQuery.trim() &&
                        !statusFilter.length
                      "
                      variant="primary"
                      size="md"
                      class="empty-cta-btn"
                      @click="openSpotForm('Unterkunft')"
                    >
                      <AppIcon
                        :icon="spotCategoryMeta('Unterkunft').tabler"
                        :size="18"
                        group="categories"
                      />
                      <span>Unterkunft eintragen</span>
                    </Button>

                    <Button
                      v-else-if="
                        !isGuestView &&
                        isTravelFilterActive &&
                        !searchQuery.trim() &&
                        !statusFilter.length
                      "
                      variant="primary"
                      size="md"
                      class="empty-cta-btn"
                      @click="openExcursionForm(defaultTravelRole, defaultTravelTitle)"
                    >
                      <AppIcon :icon="SECTION_ICON_DEFS.travel" :size="18" group="actions" />
                      <span>{{ emptyTravelCtaLabel }}</span>
                    </Button>

                    <Button
                      v-if="hasActiveFilters"
                      variant="secondary"
                      size="md"
                      class="clear-filters-btn"
                      @click="resetAllFiltersAndSearch"
                    >
                      <AppIcon :icon="ACTION_ICONS.close" :size="16" group="actions" />
                      <span>Filter zurücksetzen</span>
                    </Button>
                  </div>
                </Transition>

                <NearbySearchResultsSection
                  v-if="!isGuestView && showCombinedSearchSections"
                  ref="nearbySearchSectionRef"
                  :results="nearbySearch.unsavedResults.value"
                  :has-local-results="localSpotsMatchedCount > 0"
                  :is-searching="nearbySearch.isSearching.value"
                  :is-loading-more="nearbySearch.isLoadingMore.value"
                  :has-more="nearbySearch.hasMore.value"
                  :has-searched="nearbySearch.hasSearched.value"
                  :is-offline="nearbySearch.isOfflineError.value"
                  :search-error="nearbySearch.searchError.value"
                  :active-place-key="nearbySearch.activePlaceKey.value"
                  :saving-place-keys="nearbySearch.savingKeys.value"
                  :morphing-leaving-keys="morphingLeavingKeys"
                  :preview-photos="nearbySearch.previewPhotoByKey.value"
                  :loading-photo-keys="nearbySearch.loadingPhotoKeys.value"
                  :place-distances="nearbyPlaceDistances"
                  :query="searchQuery"
                  @select="onSelectNearbyPlace"
                  @quick-save="onQuickSaveNearbyPlace"
                  @customize="openSpotFormFromNearbyPlace"
                  @load-more="nearbySearch.loadMore"
                  @retry="nearbySearch.retrySearch"
                  @report-error="nearbySearch.reportSearchError"
                />
              </div>
            </Transition>
          </template>

          <ExcursionTracksList
            v-else
            :tracks="visibleTracks"
            :users="users"
            :active-track-id="drawers.mapFocusTrackId"
            :current-user-id="auth.user?.id"
            :read-only="isGuestView"
            @show-on-map="onTrackShowOnMap"
            @stop-track="stopTrackDirect"
            @edit-track="startEditTrack"
          />

          <!-- Hinweis-Modal für Standort-Aufzeichnung (#230) -->
          <TrackRecordingWarningModal
            v-if="!isGuestView"
            v-model="showTrackRecordingWarningModal"
            @confirm="startRecordingConfirmed"
          />

          <!-- Aufzeichnung bearbeiten (Name, Sichtbarkeit) via TrackEditModal (#446) -->
          <TrackEditModal v-if="!isGuestView" v-model:track="editingTrack" :users="users" />

          <!-- Schnelles Bearbeiten einer Teilstrecke direkt aus der Leg-Card (#361) -->
          <LegTransportModal
            v-if="!isGuestView && editingCardLeg"
            v-model="showCardLegModal"
            :from-spot="editingCardLeg.fromSpot"
            :to-spot="editingCardLeg.toSpot"
            :leg="editingCardLeg.leg"
            :users="users"
            @save="onSaveCardLeg"
            @delete="onDeleteCardLeg"
          />
        </div>
      </div>

      <ResizeHandle
        label="Aufteilung zwischen Spots-Liste und Karte anpassen"
        :is-resizing="resizingCol"
        class="col-resize-handle"
        @pointerdown="onColResizeStart"
      />

      <div class="map-col">
        <TripMap
          ref="tripMapRef"
          v-model:category-filter="categoryFilter"
          v-model:status-filter="statusFilter"
          v-model:tour-role-filter="tourRoleFilter"
          :category-options="filterCategoryOptions"
          :sheet-collapsed="isSheetOverlayMode && sheetState === 'collapsed'"
          :covered-bottom-px="mapCoveredBottomPx"
          :sheet-overlay-mode="isSheetOverlayMode"
          :covered-left-px="mapCoveredLeftPx"
          :search-preview-places="
            !isGuestView && isSpotsTabSearchEnabled ? nearbySearch.unsavedResults.value : []
          "
          :active-preview-place-key="isGuestView ? null : nearbySearch.activePlaceKey.value"
          :show-search-in-area-button="!isGuestView && nearbySearch.showSearchInAreaButton.value"
          :is-searching-area="nearbySearch.isSearching.value"
          @focus-spot="onFocusSpotFromMap"
          @focus-excursion="onFocusExcursionFromMap"
          @edit-excursion="startEditExcursion"
          @select-preview-place="onSelectPreviewPlaceFromMap"
          @clear-preview-place="onClearPreviewPlaceFromMap"
          @search-in-area="nearbySearch.searchInCurrentArea"
          @viewport-change="nearbySearch.onMapViewportChange"
        />
      </div>
    </div>
  </div>
  <ViewLoadingState v-else />
</template>

<style lang="scss" scoped>
/* Mobil (Default): kein eigener Titel-Balken über der (jetzt dahinterliegenden, siehe .map-col
   weiter unten) vollflächigen Karte – anders als bei Google Maps (Vorbild für die vollflächige
   Karte) ist das hier kein Suchfeld, nur eine leere Kopfzeile ohne Funktion. Auf Desktop
   (@container weiter unten) bleibt der bisherige schlichte Titel unverändert sichtbar. */
.page-title {
  display: none;
  font-size: var(--font-size-xl);
  color: var(--color-primary-dark);
}

/* Mobil (Default) UND Desktop mit stark eingeschränktem .app-main (z. B. beide Schubladen
   gleichzeitig aufgeklappt, siehe @container weiter unten für die genaue Schwelle): .page zieht sich
   per negativem margin-top unter den transparenten schwebenden Header, sodass die Karte randlos
   und vollflächig von der oberen Gerätekante (unter Statusbar/Dynamic Island) bis zum unteren
   Bildschirmrand reicht.
   Zusammen mit der Klasse .map-view-active auf html/body (siehe onMounted) wird jegliches
   Überhang-Scrollen des Viewports verhindert. */
.page {
  position: relative;
  margin-top: calc(-1 * var(--app-header-height, 56px));
  height: 100dvh;
  overflow: hidden;
  padding: 0;
}

.layout {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.map-col {
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: auto;
}

/* Bottom-Sheet mit drei Rasteinungen (siehe sheetState/onSheetDragStart im Script) – Höhe kommt
   entweder aus der Zustands-Klasse (collapsed/full, Default = "partial" ohne eigene Klasse) oder,
   während eines aktiven Ziehens, wird sie vom Script direkt aufs Element geschrieben (siehe
   applySheetHeight() im Script) statt über eine reaktive :style-Bindung, um jeden Vue-Render-Tick
   zu sparen. .dragging schaltet die Transition ab, damit das Ziehen nicht hinterherhinkt.
   BEWUSST height statt transform: translateY() (naheliegender für GPU-beschleunigtes Compositing,
   ohne Reflow/Repaint bei jedem Frame) – ein eigener Versuch damit zeigte ein nicht sauber
   eingrenzbares Race mit TripMap.vue's ResizeObserver/invalidateSize() (siehe dortiger Kommentar):
   ein transform auf .spots-col ließ die Karte (.map-col, Geschwisterelement) nach einem
   Fokus-Klick auf einen Spot in ca. 4 von 5 Läufen an eine falsche Position springen (per E2E
   reproduziert, Ursache trotz Analyse nicht abschließend gefunden). Nicht erneut versuchen, ohne
   dieses Race zuerst zuverlässig zu verstehen/zu beheben. */
.spots-col {
  /* Macht .spots-col selbst zum Container für die Kompakt-Zeile-Entscheidung in SpotCard.vue/
     .cards weiter unten (@container-Abfragen dort) – reagiert dadurch auf
     die TATSÄCHLICHE Breite dieser Spalte (auch beim Verschieben des Anfassers auf Desktop),
     unabhängig von Viewport/anderer-Container-Breite. Gilt unverändert in beiden Modi (Mobil
     fixed/Desktop sticky), da hier nicht zurückgesetzt. Benannt (statt anonym) und die Kompakt-
     Zeilen-Abfragen unten explizit "spots-col" statt unbenannt: sonst würden auch die unbenannten
     @container(min-width:720px)-Abfragen für Nachfahren wie .sheet-handle/.spots-col-body
     versehentlich gegen DIESEN (statt gegen .app-main, App.vue) ausgewertet – .spots-col ist selbst
     nie ≥720px breit, das "Desktop"-Zurücksetzen von .sheet-handle etc. hätte dadurch nie gegriffen. */
  container: spots-col / inline-size;
  /* Deckelt alle drei Höhen-Zustände (unten) auf .page's eigene Höhe (siehe .page weiter oben, die
     rechnet Kopfzeile/NavBar bereits ein) – reine vh-Werte kennen weder NavBar- noch Titel-Höhe und
     wuchsen sonst über den verfügbaren Platz hinaus. 100% statt einer eigenen vh-Rechnung, da
     .spots-col jetzt position:absolute innerhalb des bereits korrekt bemessenen .page ist (dessen
     Höhe ist die "Containing Block"-Höhe, gegen die % hier auflöst) – einfacher und automatisch
     konsistent mit .page, statt dieselbe Formel ein zweites Mal zu duplizieren. Reine CSS-Rechnung,
     nicht die JS-Berechnung in sheetHeightPx() – die greift nur während eines aktiven Ziehens/beim
     Einrasten, nicht für diesen ruhenden Grundzustand. */
  --sheet-max-height: calc(100% - var(--app-header-height, 56px) - 8px);
  --sheet-collapsed-height: 64px;
  position: absolute;
  /* Links und rechts auf var(--space-4) ausgerichtet (Fluchtlinie passend zum Standard-Seitenabstand). */
  left: var(--space-4);
  right: var(--space-4);
  /* Wie bei Apple: solange nicht ganz hochgezogen (collapsed/partial, .full überschreibt unten auf
     0) schwebt das Sheet mit einem sauberen Abstand (--space-3) über der unteren NavBar
     (--navbar-bottom-offset). Dadurch kleben Drawer und NavBar nicht aneinander und der Drawer wird
     nie von ihr verdeckt (#303). */
  bottom: calc(var(--space-3) + var(--navbar-bottom-offset, 0px));
  z-index: 5;
  pointer-events: auto;
  display: flex;
  flex-direction: column;
  background: transparent;
  @include concentric-parent(
    $radius: var(--radius-lg),
    $inset: var(--space-lg),
    $border: var(--border-width)
  );
  /* Feiner Rand wie bei Apples schwebendem Sheet (siehe PR-Referenzscreenshot) - ohne ihn verlor
     sich die Kante der Karte gegen eine bunte Karte im Hintergrund, der box-shadow allein reicht
     dafür nicht. Gleiches --color-border-Muster wie z. B. Drawer.vue's/.picker-menu's Buttons. */
  border: 1px solid var(--color-border);
  box-shadow: var(--shadow-md);
  height: min(46vh, var(--sheet-max-height));
  transition:
    height 0.3s cubic-bezier(0.32, 0.72, 0, 1),
    bottom 0.3s cubic-bezier(0.32, 0.72, 0, 1);
  overflow: hidden;
  /* Bekannter iOS-Safari-Bug: ein fixed/absolute positioniertes Element mit border-radius+box-shadow
     malt seinen Hintergrund beim allerersten Paint mitunter nicht korrekt (bleibt transparent, bis
     irgendeine Interaktion – z. B. das Ziehen am Griff – einen Repaint erzwingt). Zudem dient ::before
     im Liquid-Glass-Modus (.collapsed / .partial) als eigenständige Hintergrund-/Blur-Ebene unter
     den Kindern, damit .spots-col selbst keinen Backdrop-Root bildet und sticky Kinder wie
     .category-nav-wrap ihren eigenen backdrop-filter auf gescrollte Karten anwenden können. */
}

.spots-col::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  border-radius: inherit;
  corner-shape: inherit;
  background: var(--color-surface);
  backdrop-filter: none;
  transform: translateZ(0);
  transition: background-color var(--duration-fast) var(--ease-out);
}

/* Obere Glanzkante als eigenes Overlay-Layer über .spots-col-body und sticky .category-nav-wrap,
   damit der opake Hintergrund der fixierten Tab-Leiste beim Scrollen die Kante nicht überdeckt. */
.spots-col::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 20;
  pointer-events: none;
  border-radius: inherit;
  corner-shape: inherit;
  box-shadow: inset 0 1px 0 var(--shadow-control-highlight);
}

/* Wie bei Apple Karten: im eingeklappten ("klein") und angeschnittenen ("halb") Zustand schwebt
   das Sheet mit Liquid-Glass-Effekt über der Karte; erst ganz hochgezogen (.full) wird es
   undurchsichtig. */
.spots-col.collapsed,
.spots-col.partial {
  --color-divider-groove: var(--color-divider-groove-glass);
  --color-divider-highlight: var(--color-divider-highlight-glass);
  border-color: var(--color-surface-glass-border);
  box-shadow: var(--shadow-floating-island);
}

.spots-col.collapsed::before,
.spots-col.partial::before {
  background: var(--color-surface-glass);
  backdrop-filter: var(--backdrop-blur-md);
}

.spots-category-tabs {
  margin-bottom: var(--space-lg);
}

/* Wie bei Apples eingeklapptem Suchleisten-Zustand: eine reine Pille (nur die Anfasser-Zeile ist
   groß genug, um sichtbar zu bleiben) statt einer 96px hohen Karte, in die vorher noch eine Zeile
   Inhalt hineinragte. .spots-col-body braucht dafür kein eigenes display:none - flex:1 auf einem
   Elternelement, dessen Höhe exakt auf die Anfasser-Zeile passt, lässt ihm ohnehin keinen Platz
   mehr; schrumpft dadurch während der height-Transition weich zusammen statt beim Klassenwechsel
   hart zu verschwinden. border-radius nutzt bewusst exakt calc(var(--sheet-collapsed-height) / 2)
   (= 32px) statt var(--radius-pill) (9999px) + corner-shape:round: bei 64px Ruhezustand entsteht
   dieselbe echte Kreisbogen-Pille, aber beim Hochziehen (solange .collapsed noch aktiv ist) klemmt
   CSS 9999px sonst auf min(Breite/2, Höhe/2) und bläht die Karte zu einem Riesenkreis auf. 64px
   ergibt sich aus der Anfasser-Zeile selbst (~33px Inhalt + 16px Polster oben + 16px unten, siehe
   .sheet-handle-row unten) - kein willkürlicher Wert. */
.spots-col.collapsed {
  height: min(var(--sheet-collapsed-height), var(--sheet-max-height));
  border-radius: calc(var(--sheet-collapsed-height) / 2);
  corner-shape: round;
}

/* Ganz hochgezogen: wie bei Apple erst jetzt randlos volle Breite UND -höhe (kein Abstand mehr nach
   unten, sonst wie collapsed/partial), nur noch oben gerundete Ecken (statt der rundum gerundeten
   "schwebenden Karte" oben) - Übergang läuft über dieselben bottom/left/right/border-radius-
   Transitions wie an .spots-col selbst. Reicht unten bis var(--navbar-bottom-offset, 0px) hoch,
   damit die Navbar nicht überfahren wird. */
.spots-col.full {
  left: 0;
  right: 0;
  bottom: 0;
  border-left: 0;
  border-right: 0;
  border-radius: var(--radius-lg-squircle) var(--radius-lg-squircle) 0 0;
  corner-shape: squircle;
  height: min(100vh, var(--sheet-max-height));
  height: min(100dvh, var(--sheet-max-height));

  .spots-col-body {
    padding-bottom: calc(var(--navbar-bottom-offset, 0px) + var(--spots-col-pad));
  }
}

.spots-col.dragging,
.spots-col.dragging::before {
  transition: none;
}

/* Während Ziehen und Einrast-Animation auf Mobilgeräten (#1047):
   1. Vollflächen-Backdrop-Blur über der Leaflet-Karte pausieren und auf dichtere
      halbtransparente Glas-Füllung ausweichen; beim Einrasten blendet background-color
      weich auf --color-surface-glass über den wieder aktiven Blur zurück.
   2. Standard-RRect (corner-shape: round) statt Squircle-SkPath für Skias GPU-Fast-Path
      auf Android Chrome.
   3. Innere Listen-Box auf fester Höhe + eigene Compositing-Ebene + contain isolieren,
      sodass height-Änderungen an .spots-col weder Reflow noch Repaint der Spot-Karten
      auslösen. Im Ruhezustand werden contain/transform wieder entfernt, damit
      position:fixed-Overlays (z. B. PickerMenu) nicht in .spots-col gefangen werden. */
.spots-col.is-sheet-moving {
  contain: layout style;
}

.spots-col.is-sheet-moving.partial {
  border-radius: var(--radius-lg);
  corner-shape: round;
}

.spots-col.is-sheet-moving.full {
  border-radius: var(--radius-lg) var(--radius-lg) 0 0;
  corner-shape: round;
}

.spots-col.is-sheet-moving.collapsed::before,
.spots-col.is-sheet-moving.partial::before {
  background: var(--color-surface-glass-dense);
  backdrop-filter: none;
  transition: none;
}

.spots-col.is-sheet-moving .spots-col-body {
  flex: 0 0 auto;
  height: var(--sheet-body-frozen-height, calc(100dvh - var(--app-header-height, 56px) - 72px));
  overflow-y: hidden;
  contain: layout style paint;
  transform: translateZ(0);
  will-change: transform;
}

.spots-col.is-sheet-moving .drawer-search-accordion,
.spots-col.is-sheet-moving .drawer-search-accordion :deep(.drawer-search-accordion-inner) {
  transition: none;
  animation: none;
}

.sheet-handle-row {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  /* Seitliches/oberes Polster deutlich großzügiger als die alten 8px/4px - bei der jetzt sichtbar
     gerundeten Sheet-Ecke (--radius-lg-squircle, siehe .spots-col oben) saßen die Stufen-Buttons
     sonst fast in der Rundung selbst statt sichtbar davor (genau der von Apples "X"-Button
     abweichende Effekt aus dem PR-Review-Screenshot). */
  padding: var(--space-lg) var(--space-lg) var(--space-md);
  /* Gilt für die ganze Zeile (nicht nur .sheet-handle): ein Zug, der knapp neben dem eigentlichen
     Anfasser beginnt (z. B. noch über den Stufen-Buttons), soll trotzdem nicht als Seiten-Scroll/
     Pull-to-Refresh interpretiert werden. */
  touch-action: none;
}

/* Im collapsed-Zustand ist die Anfasser-Zeile der komplette sichtbare Inhalt der Pille (siehe
   .spots-col.collapsed oben) - feste Höhe calc(var(--sheet-collapsed-height) - 2 * var(--border-width, 1px))
   (= 62px innerhalb der 1px-Rahmen oben/unten) statt 100%, damit sie beim Hochziehen aus .collapsed
   sauber oben verankert bleibt statt mitzuwachsen und den Titel mittig zu zentrieren. Zentriertes
   Flex-Layout und seitliches Polster von 12px innerhalb des 1px-Rahmens (= 13px zur Außenkante),
   damit sowohl das 38px hohe Suchfeld links als auch die 38x38px-Stufenbuttons rechts oben, unten
   und seitlich exakt denselben konzentrischen Abstand zur 64px-Pille (Radius 32px) einhalten. */
.spots-col.collapsed .sheet-handle-row {
  height: calc(var(--sheet-collapsed-height) - 2 * var(--border-width, 1px));
  box-sizing: border-box;
  align-items: center;
  padding: 0 var(--space-md);
}

.sheet-title-group {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  min-width: 0;
}

.sheet-title-group .header-info-popover :deep(.info-popover-btn)::after {
  content: '';
  position: absolute;
  top: 50%;
  left: 50%;
  width: 44px;
  height: 44px;
  transform: translate(-50%, -50%);
}

.sheet-title-group.is-collapsed-search {
  flex: 1 1 auto;
}

.collapsed-search-trigger {
  position: relative;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  width: 100%;
  min-width: 0;
  height: 38px;
  padding: 0 var(--space-3);
  box-sizing: border-box;
  border-radius: var(--radius-pill);
  corner-shape: round;
  background-color: var(--color-glass-field-inset-bg);
  background-image: none;
  border: 1px solid var(--color-glass-field-inset-border);
  box-shadow: var(--shadow-glass-field-inset);
  color: var(--color-text-muted);
  font-family: inherit;
  font-size: var(--font-size-sm);
  font-weight: 500;
  text-align: left;
  cursor: text;
  user-select: none;
  touch-action: none;
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease,
    color 0.15s ease,
    box-shadow 0.15s ease;
}

.collapsed-search-trigger::after {
  content: '';
  position: absolute;
  top: 50%;
  left: 0;
  right: 0;
  height: 44px;
  transform: translateY(-50%);
}

.collapsed-search-trigger.has-query {
  color: var(--color-text);
}

.collapsed-search-trigger.has-active-filters {
  border-color: color-mix(in srgb, var(--color-primary) 45%, var(--color-glass-field-inset-border));
}

@include can-hover {
  .collapsed-search-trigger:hover {
    background-color: var(--color-glass-field-inset-hover-bg);
    color: var(--color-text);
  }
}

.collapsed-search-trigger:active {
  background-color: var(--color-glass-field-inset-hover-bg);
  box-shadow: var(--shadow-control-active);
}

.collapsed-search-trigger:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-primary));
  outline-offset: var(--focus-ring-offset, 2px);
  box-shadow: var(--focus-ring-halo), var(--shadow-glass-field-inset);
}

.collapsed-search-icon {
  flex-shrink: 0;
  opacity: 0.85;
}

.collapsed-search-text {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.collapsed-search-badge {
  flex-shrink: 0;
}

.sheet-handle {
  display: flex;
  align-items: center;
  flex-shrink: 0;
  gap: var(--space-1-5);
  min-width: 0;
  cursor: grab;
  touch-action: none;
}

.spots-col.collapsed .sheet-handle {
  padding: 0;
  margin: 0;
}

.sheet-title {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1-5);
  margin: 0;
  min-width: 0;
  font-size: var(--font-size-xl);
  font-weight: 700;
  color: var(--color-text);
  user-select: none;
}

.sheet-title :deep(.animated-text) {
  flex-shrink: 0;
}

.sheet-title-group .sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border-width: 0;
}

.sheet-handle-actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-shrink: 0;
  touch-action: none;

  :deep(button),
  :deep(.btn) {
    touch-action: none;
  }
}

.sheet-stepper {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  margin-left: var(--space-2);
}

.sheet-stepper:first-child {
  margin-left: 0;
}

/* Alternative zum Ziehen am Anfasser (weniger präzise auf kleinen Touch-Zielen): schaltet jeweils
   einen Rasterschritt weiter, disabled am jeweiligen Ende (siehe canExpandSheet/canCollapseSheet
   im Script). */
.sheet-step-btn {
  flex-shrink: 0;
  position: relative;
}

.sheet-step-btn::after {
  content: '';
  position: absolute;
  top: 50%;
  left: 50%;
  width: 44px;
  height: 44px;
  transform: translate(-50%, -50%);
}

.spots-col-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  /* Verhindert, dass der Browser die Scrollposition beim Auf-/Zuklappen einer Spot-Karte (SpotCard.vue,
     ändert ihre Höhe drastisch) eigenmächtig "korrigiert" (CSS Scroll Anchoring, standardmäßig an) -
     kollidiert hier mit der View-Transition (#90, siehe animateSpotExpand() im Script): während die
     transitionierende Karte kurzzeitig aus dem normalen Layout genommen wird (view-transition-name),
     kann der Browser den falschen Anker wählen und springt sichtbar zu einer völlig anderen Stelle in
     der Liste (#140 - "Details verschwinden", auf Safari/iOS deutlich ausgeprägter als auf Chrome). */
  overflow-anchor: none;
  --spots-col-pad: var(--space-lg);
  padding: 0 var(--spots-col-pad) var(--spots-col-pad);
  --category-nav-clearance: 0px;
}

/* Wie bei Apple Maps: nur im "voll"-Zustand ist die Liste selbst scrollbar. In "angeschnitten"/
   eingeklappt übernimmt stattdessen ein Zug irgendwo auf der Liste das Verschieben der ganzen
   Schublade (siehe onSheetBodyPointerDown() im Script) statt sie zu scrollen. touch-action:none
   verhindert, dass der Browser hier von sich aus zu scrollen anfängt, bevor unser eigener
   Pointer-Handler die Zugbewegung übernehmen kann. */
.spots-col.collapsed .spots-col-body,
.spots-col.partial .spots-col-body {
  overflow-y: hidden;
  touch-action: none;

  :deep(*) {
    touch-action: none;
  }
}

/* Leer (kein Fokus aktiv bzw. Desktop, siehe TripMap.vue), wenn nichts hineingeteleportet wurde –
   dann soll der Anker keinen Platz beanspruchen. */
.map-focus-dock:empty {
  display: none;
}

.map-focus-dock:not(:empty) {
  padding-top: 0;
  margin-bottom: var(--space-lg);
}

/* Nebeneinander statt untereinander, sobald genug Breite verfügbar ist – schmalere Spots-Liste
   links, große Karte rechts (grob an Google Maps orientiert: Liste/Suche links, Karte füllt den
   Rest). Container-Query statt @media, da sich die verfügbare Breite durchs Auf-/Zuklappen der
   Schubladen ändert, ohne dass sich das Browserfenster ändert (der Container ist .app-main in
   App.vue, nicht diese Seite selbst). Zusätzlich wird hier auch .page breiter gemacht – dessen
   normaler max-width:960px-Deckel (style.css, für die einspaltige Lesbarkeit auf allen anderen
   Seiten gedacht) würde die zwei Spalten sonst weiterhin auf denselben schmalen Streifen
   zusammenquetschen, obwohl links/rechts noch reichlich Platz frei wäre. */
/* Anfasser zwischen Spots-Liste und Karte: nur auf dem Desktop-Grid sichtbar (mobil stapeln sich
   die Spalten normal untereinander, ein horizontaler Anfasser ergäbe dort keinen Sinn). Eigene
   Grid-Spalte statt eines absolut positionierten Elements im Gap (wie ursprünglich bei Drawer.vue's
   Schubladen-Anfasser) – vermeidet dieselbe Falle wie dort: .spots-col/.map-col sind overflow-y:
   auto, was overflow-x laut CSS-Spec implizit auf auto setzt und ein überlappendes Element clippen
   würde. */
.col-resize-handle {
  display: none;
}

/* Zurück zu @container(app-main): jetzt, wo Karte+Sheet innerhalb von .page bleiben
   (position:absolute statt fixed, siehe .page/.map-col/.spots-col weiter oben), ist ein knappes
   .app-main (z. B. durch beide gleichzeitig geöffneten Schubladen) kein Problem mehr – die Karte
   quetscht sich dann einfach mit in den (jetzt wieder passend bemessenen) mobilen Vollbild-Modus,
   statt von den Schubladen überdeckt zu werden. Genau dieses Verhalten ist inzwischen auch
   gewünscht: bei sehr wenig Platz (unabhängig davon, ob das an einem schmalen Gerät oder an
   geöffneten Schubladen auf Desktop liegt) macht ein enges 2-Spalten-Grid weniger Sinn als eine
   große Karte mit Sheet darüber. Die feinere "wie schmal darf .spots-col selbst werden"-Frage
   (Kompakt-Zeile, Ein-Spalten-Raster) bleibt weiterhin ein separates @container(spots-col)-Query. */
/* Desktop: Die Karte (.map-col) ist auf Desktop stets vollflächig über die gesamte
   Bildschirmbreite (position:fixed von left:0 bis right:0), sodass hinter der schwebenden
   Kalender-Schublade nie ein grauer Hintergrund entsteht, sondern die Karte durchgängig sichtbar
   bleibt – unabhängig davon, wie breit der Kalender ausgeklappt ist.
   Die Spots-Spalte (.spots-col) ist auf Desktop stets permanent sichtbar und schwebt links im
   Hauptbereich (.app-main), ausgerichtet an derselben Ober- und Unterkante wie die Kalender-Schublade
    (top: var(--space-4), bottom: calc(var(--navbar-bottom-offset) + var(--space-4))).
    Das mobile Bottom-Sheet (inkl. Anfasser und Ein-/Ausklappstufen) greift auf Mobilgeräten (<1024px)
    sowie auf Desktop-Geräten (≥1024px) bei schmalem .app-main Container (<720px, z. B. bei geöffnetem Kalender). */
@include media-up('desktop') {
  /* .page bleibt wie auf Mobil absolute und vollbild, Karte füllt den Bereich aus */
  .page {
    max-width: none;
    margin: 0;
    padding: 0;
    position: relative;
    /* Desktop: Wieder normale Höhe, da margin-top=0 */
    height: calc(100vh - var(--app-header-height, 56px) - var(--navbar-offset, 0px));
    height: calc(100dvh - var(--app-header-height, 56px) - var(--navbar-offset, 0px));
  }

  /* Auf Desktop ist der Titel visuell ausgeblendet, bleibt aber für Screenreader lesbar */
  .page-title {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border-width: 0;
  }

  .layout {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }

  .map-col {
    position: fixed;
    top: 0;
    bottom: 0;
    left: 0;
    right: 0;
    z-index: 1;
    pointer-events: auto;
  }

  /* Volle Höhe im Sheet-Fallback auf Desktop unterhalb des Headers */
  .spots-col {
    --sheet-max-height: calc(100% - 8px);
  }

  @container app-main (min-width: 720px) {
    .spots-col,
    .spots-col.collapsed,
    .spots-col.partial,
    .spots-col.full {
      position: absolute;
      left: var(--space-4);
      right: auto;
      top: var(--space-4);
      bottom: calc(var(--navbar-bottom-offset, 0px) + var(--space-4));
      height: auto;
      max-height: none;
      z-index: 5;
      background: var(--color-surface);
      backdrop-filter: none;
      @include concentric-parent(
        $radius: var(--drawer-radius),
        $inset: var(--drawer-padding),
        $border: var(--border-width)
      );
      --card-radius: max(
        calc(var(--drawer-radius) - var(--drawer-padding) - var(--border-width)),
        var(--radius-sm)
      );
      border: 1px solid var(--color-border);
      box-shadow: var(--shadow-md);
      --color-divider-groove: var(--color-divider-groove-surface);
      --color-divider-highlight: var(--color-divider-highlight-surface);
      width: var(--spots-col-width);
      /* Hält mindestens 380px Freiraum am rechten Rand von .app-main frei,
         damit nicht nur die Floating- und Zoom-Buttons Platz haben, sondern auch der
         Day-Strip unten rechts breit genug bleiben kann. */
      max-width: calc(100% - var(--space-4) - 380px);
      min-width: 280px;
      pointer-events: auto;

      display: flex;
      flex-direction: column;
      overflow: hidden;

      /* Override mobile transforms and bottom offsets */
      transform: none;
      transition: border-radius var(--duration-base) var(--ease-out-expo);
    }

    .spots-col.is-compact,
    .spots-col.is-compact.collapsed,
    .spots-col.is-compact.partial,
    .spots-col.is-compact.full {
      --drawer-padding: var(--drawer-padding-compact);
      --drawer-radius: var(--drawer-radius-compact);
      @include concentric-parent(
        $radius: var(--drawer-radius),
        $inset: var(--drawer-padding),
        $border: var(--border-width)
      );
      --card-radius: max(
        calc(var(--drawer-radius) - var(--drawer-padding) - var(--border-width)),
        var(--radius-sm)
      );
    }

    .spots-col::before,
    .spots-col.collapsed::before,
    .spots-col.partial::before,
    .spots-col.full::before {
      background: var(--color-surface);
      backdrop-filter: none;
      transition: none;
    }

    .sheet-handle-row {
      display: none;
    }

    .spots-col-body,
    .spots-col.collapsed .spots-col-body,
    .spots-col.partial .spots-col-body,
    .spots-col.full .spots-col-body {
      flex: 1;
      overflow-y: auto;
      overflow-x: hidden;
      --spots-col-pad: var(--drawer-padding);
      padding: var(--spots-col-pad);
      --concentric-child-radius: calc(
        var(--drawer-radius) - var(--spots-col-pad) - var(--border-width)
      );
      transition: padding var(--duration-base) var(--ease-out-expo);
      touch-action: auto;
    }

    .col-resize-handle {
      display: flex;
      position: absolute;
      left: calc(
        var(--space-4) +
          max(280px, min(var(--spots-col-width), calc(100% - var(--space-4) - 380px))) +
          (var(--space-4) - var(--drawer-handle-gap, 12px)) / 2
      );
      top: var(--space-4);
      bottom: calc(var(--navbar-bottom-offset, 0px) + var(--space-4));
      height: auto;
      z-index: 10;
      pointer-events: auto;
    }
  }
}

.header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-sm);
  margin-bottom: var(--space-lg);
}

.subheader {
  margin-bottom: var(--space-3);
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
}

.header h2 {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
  margin: 0;
  min-width: 0;
}

.header h2 :deep(.animated-text) {
  flex-shrink: 0;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-left: auto;
}

/* #515: Der 3-teilige SegmentedToggle (Spots / Touren / Tracks) sitzt in einer eigenen Zeile
   über die volle Breite des Drawer-Headers, sodass die Segmente auch auf 320px ohne Quetschen sitzen. */
.header-mode-toggle {
  width: 100%;
  flex: 1 1 100%;
  margin-bottom: var(--space-md);
}

.header-mode-toggle :deep(.segmented-option) {
  flex: 1;
  justify-content: center;
  min-width: 0;
}

@include container-spots-col-down('mobile') {
  .sheet-handle-actions {
    gap: var(--space-1);
  }

  .sheet-handle-actions .add-button {
    width: var(--control-height-md, 46px);
    min-width: var(--control-height-md, 46px);
    padding: 0;
  }

  .sheet-handle-actions .add-button__label {
    display: none;
  }

  .sheet-stepper {
    gap: 0;
    margin-left: 0;
  }

  .sheet-step-btn.btn.btn--icon-only.btn--md {
    width: var(--control-height-xs, 30px);
    min-width: var(--control-height-xs, 30px);
  }
}

.add-button {
  gap: var(--space-1);
  white-space: nowrap;
}

.add-button__label {
  display: inline-flex;
  align-items: center;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}

/* Gleicher Rec-Ton wie TrackRecordingIndicator.vue's .recording-pill, damit "läuft gerade" app-weit
   dieselbe Farbe trägt. */
.header-actions button.recording {
  background: var(--color-danger);
  border-color: var(--color-danger);
  color: #fff;
}

@include can-hover {
  .header-actions button.recording:hover {
    background: color-mix(in srgb, var(--color-danger) 85%, black);
    border-color: color-mix(in srgb, var(--color-danger) 85%, black);
  }
}

.active-recording-banner {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-1-5) var(--space-md);
  background: color-mix(in srgb, var(--color-danger) 10%, var(--color-surface));
  border: 1px solid color-mix(in srgb, var(--color-danger) 30%, var(--color-border));
  border-radius: var(--radius-sm-squircle);
  corner-shape: squircle;
  color: var(--color-danger);
  font-size: var(--font-size-xs);
  font-weight: 500;
  margin-top: var(--space-2);
}

.recording-pulse-dot {
  width: 8px;
  height: 8px;
  border-radius: var(--radius-pill);
  background-color: var(--color-danger);
  box-shadow: 0 0 0 0 color-mix(in srgb, var(--color-danger) 70%, transparent);
  animation: recording-pulse 1.5s infinite;
}

@keyframes recording-pulse {
  0% {
    transform: scale(0.95);
    box-shadow: 0 0 0 0 color-mix(in srgb, var(--color-danger) 70%, transparent);
  }
  70% {
    transform: scale(1);
    box-shadow: 0 0 0 6px color-mix(in srgb, var(--color-danger) 0%, transparent);
  }
  100% {
    transform: scale(0.95);
    box-shadow: 0 0 0 0 color-mix(in srgb, var(--color-danger) 0%, transparent);
  }
}

.group {
  margin-bottom: var(--space-xl);
  min-width: 0;
}

.group:last-of-type {
  margin-bottom: 0;
}

.category-group.is-tour-group {
  margin-left: calc(var(--spots-col-pad, var(--space-lg)) * -1);
  margin-right: calc(var(--spots-col-pad, var(--space-lg)) * -1);
  margin-bottom: 0;
  @include divider-engraved('bottom');
  transition:
    background 0.25s ease,
    box-shadow 0.25s ease,
    border-color 0.25s ease,
    margin-left var(--duration-base) var(--ease-out-expo),
    margin-right var(--duration-base) var(--ease-out-expo);
}

.category-group.is-tour-group.list-move,
.category-group.is-tour-group.list-enter-active,
.category-group.is-tour-group.list-leave-active {
  transition: var(--transition-list);
}

.category-group.is-tour-group:first-of-type {
  @include divider-engraved('both');
}

.tour-empty-group {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-3);
}

.tour-empty-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.tour-empty-text {
  margin: 0;
}

.category-group.is-tour-group + .category-group:not(.is-tour-group) {
  margin-top: var(--space-xl);
}

.group h3 {
  font-size: var(--font-size-md);
  color: var(--color-primary-dark);
  margin: 0 0 var(--space-md);
}

.cards {
  grid-template-columns: repeat(auto-fill, minmax(min(240px, 100%), 1fr));
  align-items: start;
}

.cards.is-list-mode {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 0;
  margin-left: calc(var(--spots-col-pad, var(--space-lg)) * -1);
  margin-right: calc(var(--spots-col-pad, var(--space-lg)) * -1);
  transition:
    margin-left var(--duration-base) var(--ease-out-expo),
    margin-right var(--duration-base) var(--ease-out-expo);
}

.cards.is-list-mode
  > :deep(
    .spot-card.is-list-item:not(:last-child):not(.is-map-focused):not(:focus):not(
        .new-highlight
      ):not(:has(.spot-card-title-btn:focus-visible))
  ) {
  @include divider-engraved('bottom');
}

.cards.is-list-mode
  > :deep(
    .spot-card.is-list-item:first-child:not(:last-child):not(.is-map-focused):not(:focus):not(
        .new-highlight
      ):not(:has(.spot-card-title-btn:focus-visible))
  ) {
  @include divider-engraved('both');
}

.cards.is-list-mode
  > :deep(
    .spot-card.is-list-item:first-child:last-child:not(.is-map-focused):not(:focus):not(
        .new-highlight
      ):not(:has(.spot-card-title-btn:focus-visible))
  ) {
  @include divider-engraved('top');
}

/* Wenn oberhalb der Liste die Kategorie-/Status-TabBar sichtbar ist, bringt diese bereits ihre
   eigene untere Trennlinie mit — das oberste Listenelement braucht dann keine obere Linie. */
.spots-category-tabs
  + .tour-groups-list
  .cards.is-list-mode
  > :deep(
    .spot-card.is-list-item:first-child:not(:last-child):not(.is-map-focused):not(:focus):not(
        .new-highlight
      ):not(:has(.spot-card-title-btn:focus-visible))
  ) {
  border-top: none;
  @include divider-engraved('bottom');
}

.spots-category-tabs
  + .tour-groups-list
  .cards.is-list-mode
  > :deep(
    .spot-card.is-list-item:first-child:last-child:not(.is-map-focused):not(:focus):not(
        .new-highlight
      ):not(:has(.spot-card-title-btn:focus-visible))
  ) {
  border-top: none;
  box-shadow: none;
}

.tour-detail-screen,
.tour-list-screen,
.tour-groups-list {
  min-width: 0;
}

.tour-list-screen,
.tour-groups-list {
  position: relative;
}

.tour-detail-back-bar {
  display: flex;
  align-items: center;
  padding: 0 0 var(--space-md);
  @include divider-engraved('bottom');
}

.tour-detail-back-btn {
  color: var(--color-text-muted);
}

.tour-drill-forward-enter-active,
.tour-drill-back-enter-active {
  will-change: transform, opacity;
  transition:
    opacity 200ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
}

.tour-drill-forward-leave-active,
.tour-drill-back-leave-active {
  will-change: transform, opacity;
  transition:
    opacity 120ms cubic-bezier(0.4, 0, 1, 1),
    transform 140ms cubic-bezier(0.4, 0, 1, 1);
}

.tour-drill-forward-enter-from {
  opacity: 0;
  transform: translateX(28px);
}

.tour-drill-forward-leave-to {
  opacity: 0;
  transform: translateX(-28px);
}

.tour-drill-back-enter-from {
  opacity: 0;
  transform: translateX(-28px);
}

.tour-drill-back-leave-to {
  opacity: 0;
  transform: translateX(28px);
}

@media (prefers-reduced-motion: reduce) {
  .spots-col,
  .spots-col::before,
  .spots-col-body,
  .cards.is-list-mode {
    transition: none;
  }
  .category-group.is-tour-group {
    transition: none;
  }
  .recording-pulse-dot {
    animation: none;
  }
  .tour-drill-forward-enter-active,
  .tour-drill-forward-leave-active,
  .tour-drill-back-enter-active,
  .tour-drill-back-leave-active {
    transform: none !important;
    transition: opacity 0.12s ease !important;
  }
  .tour-drill-forward-enter-from,
  .tour-drill-forward-leave-to,
  .tour-drill-back-enter-from,
  .tour-drill-back-leave-to {
    transform: none !important;
  }
  .empty-state-wrap.fade-enter-active {
    transition-delay: 0s;
  }
}

.empty-state-wrap {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-md);
  padding: var(--space-xl);
}

.empty-state-wrap.fade-enter-active {
  transition-delay: 120ms;
}

.empty-state-wrap.fade-leave-active {
  position: absolute;
  inset-inline: 0;
  top: 0;
  pointer-events: none;
}

.empty-state-wrap .empty {
  padding: 0;
}

/* Auf schmalen .spots-col-Breiten (Bottom-Sheet auf Mobil, ODER auf Desktop, wenn der Anfasser sehr
   weit zur Karte hin gezogen wurde) immer eine einzelne Spalte statt auto-fill – bei knapper, aber
   nicht ganz ausreichender Breite für zwei 240px-Spalten schnitt auto-fill die zweite Karte sonst
   am rechten Rand ab, statt sie in eine neue Zeile umbrechen zu lassen. Container-Query statt
   @media (siehe container-type auf .spots-col oben) – reagiert dadurch auf die tatsächliche
   Spalten-Breite, nicht auf die Fenster-/Viewport-Breite. Derselbe Schwellenwert wie in
   SpotCard.vue (muss übereinstimmen, sonst driftet die Kompakt-Zeile dort
   von der Ein-Spalten-Entscheidung hier auseinander). Explizit "spots-col" statt unbenannt, damit
   eindeutig gegen diesen (statt versehentlich gegen .app-main) ausgewertet wird. */
@include container-spots-col-down('mobile') {
  .cards {
    /* minmax(0, 1fr) statt nacktem 1fr (= minmax(auto, 1fr)): eine bloße 1fr-Spalte bleibt trotz
       Ein-Spalten-Rasters implizit mindestens so breit wie ihr Inhalt (z. B. ein langer, per
       white-space:nowrap+ellipsis eigentlich kürzbarer Spot-Titel in SpotCard.vue), was auf schmalen
       Mobilbreiten eine horizontale Scrollleiste der ganzen Liste erzeugte statt den Titel zu
       kürzen. Die explizite 0-Untergrenze erlaubt der Spalte, echt auf die verfügbare Breite zu
       schrumpfen. */
    grid-template-columns: minmax(0, 1fr);
  }
}

/* Eigene, dezente "Werkzeugleisten"-Box (heller/kleinerer Radius als .card, damit sie sich klar den
   eigentlichen Inhalts-Cards darunter unterordnet) statt frei im Seitenfluss stehender Buttons -
   fasst Gruppieren/Sortieren/Filtern als ein zusammengehöriges, klar abgegrenztes Werkzeug
   optisch zusammen (Nutzer-Feedback: wirkte vorher "gebastelt"). */
/* --color-primary-tint (leichte Markenfarbe) statt des neutralen --color-hover: dieser Bereich ist
   ein Steuerungs-/Werkzeug-Element (Gruppieren/Sortieren/Filtern), keine Dateninhalt-Fläche - siehe
   DESIGN.md, Abschnitt "Farben" für die Unterscheidung Steuerungselement (leicht eingefärbt) vs.
   Karte mit Dateninhalt (weiß/--color-surface, z. B. SpotCard.vue). */
/* Im partial-Zustand des mobilen Bottom-Sheets klappt die Such-/Filterleiste weich ein (#684),
   damit die eigentlichen Spots/Touren direkt sichtbar sind. */
.drawer-search-accordion :deep(.drawer-search-accordion-inner) {
  padding-top: var(--space-1-5);
  margin-top: calc(-1 * var(--space-1-5));
  padding-bottom: var(--space-1-5);
  margin-bottom: calc(-1 * var(--space-1-5));
}

.filter-bar {
  display: flex;
  flex-direction: column;
  gap: 0;
  margin: 0 0 var(--space-lg);
  border-radius: var(--radius-md-squircle);
  corner-shape: squircle;
}

.filter-chips {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  padding-top: var(--space-sm);
  flex: 1;
}

.filter-chip {
  border: 1px solid var(--color-primary);
}

.category-heading {
  display: flex;
  align-items: center;
  gap: var(--space-1-5);
  /* scrollToCategory() landet sonst mit der Überschrift teilweise unter der sticky Kategorie-Nav.
     Bewusst OHNE --app-header-height/--navbar-offset (anders als .spots-col/.map-col weiter oben
     und Drawer.vue, wo tatsächlich das Fenster/eine eigene Overlay-Ebene relativ zur AppHeader
     scrollt): .category-heading scrollt dagegen innerhalb von .spots-col bzw. .spots-col-body, die
     schon selbst unterhalb von AppHeader/NavBar sitzen (Desktop per position:sticky mit
     entsprechendem top; Mobil als eigenständig positioniertes Sheet ohnehin unabhängig von der
     AppHeader) - ein zusätzliches Abziehen von deren Höhe landete den Sprung dadurch systematisch zu
     weit unten (per E2E-Test verifiziert, ursprünglich fälschlich von .spots-col/Drawer.vue
     übernommen, siehe Git-Historie #101). --category-nav-clearance (siehe .spots-col-body oben)
     reserviert weiterhin Platz für die sticky Kategorie-/Touren-Nav-Leiste selbst. */
  scroll-margin-top: calc(var(--space-2) + var(--category-nav-clearance));
}

/* Tour-Gruppen-Überschrift bei Touren-Gruppierung (ExcursionCard statt reinem Text, siehe Template)
   – gleicher scroll-margin-top wie .category-heading oben (dieselbe scrollToCategory()-Zielgruppe),
   plus Abstand zur darunterliegenden Spot-Card-Grid, die .category-heading dort bereits über ihren
   eigenen margin-bottom bekommt (h3-Element-Default reicht bei einer Card nicht). */
.tour-group-card {
  scroll-margin-top: calc(var(--space-2) + var(--category-nav-clearance));
  margin-bottom: 0;
}

.combined-local-header {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  margin-bottom: var(--space-2);
}

.combined-section-title {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  margin: 0;
  font-size: var(--font-size-md);
  font-weight: 700;
  color: var(--color-text);
}

.tour-list-screen.is-morph-transfer-active {
  --duration-list: 0.56s;
  --transition-list:
    opacity 0.3s var(--ease-standard), transform 0.56s cubic-bezier(0.32, 0.72, 0, 1);
  --transition-list-height: height 0.56s cubic-bezier(0.32, 0.72, 0, 1);
}

:deep(.staggered-spot.is-morph-target-hidden) {
  opacity: 0 !important;
  transform: none !important;
  transition: none !important;
  pointer-events: none;
}
</style>
