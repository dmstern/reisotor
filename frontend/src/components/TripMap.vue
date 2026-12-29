<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, toRef, watch } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '../api/client';
import type { Excursion, MapAreaFilter, SpotStatusFilter, User } from '../api/types';
import AttachmentPreviewModal, { type AttachmentPreviewItem } from './AttachmentPreviewModal.vue';
import { deriveTravelItems } from '../utils/deriveTravelItems';
import { useTripStore } from '../stores/trip';
import { useDrawersStore } from '../stores/drawers';
import { useExcursionsStore } from '../stores/excursions';
import { useSpotsStore } from '../stores/spots';
import { useScheduleStore } from '../stores/schedule';
import { useTracksStore } from '../stores/tracks';
import { useAuthStore } from '../stores/auth';
import { useLiveSyncStore } from '../stores/liveSync';
import { formatDate } from '../utils/dateFormat';
import { useIsDesktop } from '../composables/useIsDesktop';
import { useMapPhotos } from '../composables/useMapPhotos';
import { useMapPoints, type MapPoint } from '../composables/useMapPoints';
import { useMapLiveLocation } from '../composables/useMapLiveLocation';
import { useLeafletTripMap } from '../composables/useLeafletTripMap';
import type { DrawerNearbyPlace, DrawerSearchBounds } from '../composables/useDrawerNearbySearch';
import { ACTION_ICONS } from '../utils/actionIcons';
import { TOUR_ROLE_META, TOUR_ROLE_OPTIONS } from '../utils/travelRole';
import {
  getExcludedCount,
  isFilterNone,
  toggleAllMultiOptions,
  toggleMultiOption,
} from '../utils/multiSelectFilter';
import Button from './primitives/Button.vue';
import IconButton from './primitives/IconButton.vue';
import EmptyState from './primitives/EmptyState.vue';
import TripMapTools from './TripMapTools.vue';
import TripMapFocusBanner from './TripMapFocusBanner.vue';
import TripMapStatusPills from './TripMapStatusPills.vue';
import TripMapDockTeleport from './TripMapDockTeleport.vue';
import TravelDetailDialog from './TravelDetailDialog.vue';
import TrackPlayback from './TrackPlayback.vue';

const props = withDefaults(
  defineProps<{
    categoryFilter?: string[];
    statusFilter?: SpotStatusFilter[];
    tourRoleFilter?: string[];
    categoryOptions?: string[];
    sheetCollapsed?: boolean;
    coveredBottomPx?: number;
    coveredLeftPx?: number;
    sheetOverlayMode?: boolean;
    searchPreviewPlaces?: DrawerNearbyPlace[];
    activePreviewPlaceKey?: string | null;
    showSearchInAreaButton?: boolean;
    isSearchingArea?: boolean;
  }>(),
  {
    categoryFilter: () => [],
    statusFilter: () => [],
    tourRoleFilter: () => [],
    categoryOptions: () => [],
    sheetCollapsed: false,
  }
);

const emit = defineEmits<{
  (e: 'focus-spot', spotId: number): void;
  (e: 'focus-excursion', excursionId: number): void;
  (e: 'edit-excursion', excursion: Excursion): void;
  (e: 'select-preview-place', placeKey: string): void;
  (e: 'clear-preview-place'): void;
  (e: 'search-in-area'): void;
  (e: 'viewport-change', bounds: DrawerSearchBounds): void;
  (e: 'update:categoryFilter', value: string[]): void;
  (e: 'update:statusFilter', value: SpotStatusFilter[]): void;
  (e: 'update:tourRoleFilter', value: string[]): void;
}>();

const STATUS_OPTIONS: readonly SpotStatusFilter[] = ['done', 'planned', 'unplanned'];
const AREA_OPTIONS: readonly MapAreaFilter[] = ['vacation', 'home'];

const STATUS_SUMMARY_LABELS: Record<SpotStatusFilter, string> = {
  done: 'Gemacht',
  planned: 'Geplant',
  unplanned: 'Ungeplant',
};

const AREA_SUMMARY_LABELS: Record<MapAreaFilter, string> = {
  vacation: 'Urlaubsort',
  home: 'Heimat',
};

const areaFilter = ref<MapAreaFilter[]>([]);
const showPhotos = ref(true);
let suppressNextAreaFit = false;
const tripMapToolsRef = ref<InstanceType<typeof TripMapTools> | null>(null);

function togglePhotosFilter() {
  showPhotos.value = !showPhotos.value;
}

function toggleStatusFilter(value: SpotStatusFilter) {
  emit('update:statusFilter', toggleMultiOption(props.statusFilter, value, STATUS_OPTIONS));
}

function toggleAreaFilter(value: MapAreaFilter) {
  areaFilter.value = toggleMultiOption(areaFilter.value, value, AREA_OPTIONS);
}

function toggleCategoryFilter(value: string) {
  emit(
    'update:categoryFilter',
    toggleMultiOption(props.categoryFilter, value, props.categoryOptions)
  );
}

function toggleTourRoleFilter(value: string) {
  emit('update:tourRoleFilter', toggleMultiOption(props.tourRoleFilter, value, TOUR_ROLE_OPTIONS));
}

function toggleSectionAll(sectionKey: 'status' | 'area' | 'category' | 'tourRole') {
  if (sectionKey === 'status') {
    emit('update:statusFilter', toggleAllMultiOptions(props.statusFilter, STATUS_OPTIONS));
  } else if (sectionKey === 'area') {
    areaFilter.value = toggleAllMultiOptions(areaFilter.value, AREA_OPTIONS);
  } else if (sectionKey === 'category') {
    emit(
      'update:categoryFilter',
      toggleAllMultiOptions(props.categoryFilter, props.categoryOptions)
    );
  } else if (sectionKey === 'tourRole') {
    emit('update:tourRoleFilter', toggleAllMultiOptions(props.tourRoleFilter, TOUR_ROLE_OPTIONS));
  }
}

function resetMapFilters() {
  if (areaFilter.value.length > 0) {
    areaFilter.value = [];
  }

  showPhotos.value = true;
  emit('update:categoryFilter', []);
  emit('update:statusFilter', []);
  emit('update:tourRoleFilter', []);
}

const activeMapFilterCount = computed(
  () =>
    (showPhotos.value ? 0 : 1) +
    getExcludedCount(props.statusFilter, STATUS_OPTIONS) +
    getExcludedCount(areaFilter.value, AREA_OPTIONS) +
    getExcludedCount(props.categoryFilter, props.categoryOptions) +
    getExcludedCount(props.tourRoleFilter, TOUR_ROLE_OPTIONS)
);

const showActiveFilterPill = computed(
  () =>
    activeMapFilterCount.value > 0 &&
    (props.sheetCollapsed || areaFilter.value.length > 0 || !showPhotos.value)
);

const activeFilterSummaryLabel = computed(() => {
  const parts: string[] = [];

  if (!showPhotos.value) {
    parts.push('Ohne Fotos');
  }

  if (isFilterNone(areaFilter.value)) {
    parts.push('Kein Bereich');
  } else {
    for (const area of areaFilter.value) {
      parts.push(AREA_SUMMARY_LABELS[area]);
    }
  }

  if (isFilterNone(props.statusFilter)) {
    parts.push('Kein Status');
  } else {
    for (const status of props.statusFilter) {
      parts.push(STATUS_SUMMARY_LABELS[status]);
    }
  }

  if (isFilterNone(props.categoryFilter)) {
    parts.push('Keine Kategorien');
  } else if (props.categoryFilter.length === 1) {
    parts.push(props.categoryFilter[0]);
  } else if (props.categoryFilter.length > 1) {
    parts.push(`${props.categoryFilter.length} Kategorien`);
  }

  if (isFilterNone(props.tourRoleFilter)) {
    parts.push('Keine Touren');
  } else if (props.tourRoleFilter.length === 1) {
    const roleKey = props.tourRoleFilter[0] as keyof typeof TOUR_ROLE_META;
    parts.push(TOUR_ROLE_META[roleKey]?.label ?? props.tourRoleFilter[0]);
  } else if (props.tourRoleFilter.length > 1) {
    parts.push(`${props.tourRoleFilter.length} Tour-Typen`);
  }

  return parts.join(' · ');
});

const router = useRouter();
const isDesktop = useIsDesktop();
const drawers = useDrawersStore();
const tripStore = useTripStore();
const excursionsStore = useExcursionsStore();
const spotsStore = useSpotsStore();
const scheduleStore = useScheduleStore();
const tracksStore = useTracksStore();
const auth = useAuthStore();
const liveSync = useLiveSyncStore();

const calendarOffset = computed(() => {
  return isDesktop.value && drawers.calendarOpen ? drawers.calendarWidth : 0;
});

const calendarMargin = computed(() => {
  return isDesktop.value && drawers.calendarOpen
    ? 'calc(var(--space-4) * 2)'
    : 'var(--drawer-tab-width)';
});

const isNarrowLayout = computed(() => props.sheetOverlayMode ?? !isDesktop.value);

const teleportReady = ref(false);

function updateTeleportReady() {
  teleportReady.value =
    typeof document !== 'undefined' && !!document.getElementById('map-focus-dock');
}

const canTeleportToDock = computed(() => isNarrowLayout.value && teleportReady.value);

const travelItems = computed(() => deriveTravelItems(excursionsStore.excursions, spotsStore.spots));
const scheduleItems = computed(() => scheduleStore.items);
const users = ref<User[]>([]);

const mapEl = ref<HTMLDivElement | null>(null);
const trackPlaybackProgress = ref(0);

// Travel dialog state
const openTravelId = ref<number | null>(null);
const travelDialogOpen = ref(false);
const openTravel = computed(
  () => travelItems.value.find((item) => item.id === openTravelId.value) ?? null
);

function onTravelDialogUpdate(isOpen: boolean) {
  travelDialogOpen.value = isOpen;

  if (!isOpen) {
    drawers.mapFocusKey = null;
  }
}

function editOpenTravel() {
  const id = openTravelId.value;
  travelDialogOpen.value = false;
  router.push(`/excursions#excursion-${id}`);
}

function payerLabelFor(userId: number | null) {
  if (userId == null) {
    return null;
  }

  const user = users.value.find((candidate) => candidate.id === userId);
  return user ? `${user.avatar} ${user.username}` : null;
}

function trackAuthorUser(userId: number | undefined) {
  if (userId == null) {
    return null;
  }

  return (
    users.value.find((user) => user.id === userId) ?? (auth.user?.id === userId ? auth.user : null)
  );
}

// 1. Photos composable
const photos = useMapPhotos({
  onPhotosUpdated: () => leafletTripMap.renderMarkers(),
});
const {
  excursionPhotoPoints,
  allTripPhotoPoints,
  allTripPhotosLoaded,
  photoPreviewOpen,
  photoPreviewIndex,
  photoPreviewAttachments,
  openPhotoPreview,
  loadAllTripPhotos,
  loadExcursionPhotoPoints,
} = photos;

// 2. Map Points & filtering composable
const mapPoints = useMapPoints({
  travelItems,
  scheduleItems,
  excursionPhotoPoints,
  allTripPhotoPoints,
  categoryFilter: toRef(props, 'categoryFilter'),
  statusFilter: toRef(props, 'statusFilter'),
  areaFilter,
  tourRoleFilter: toRef(props, 'tourRoleFilter'),
  showPhotos,
});
const {
  focusedExcursion,
  focusedSpot,
  focusedTrack,
  focusedTrackPoints,
  focusedExcursionTracks,
  focusedExcursionTracksWithPoints,
  focusedDateStations,
  points,
  filteredPoints,
  vacationPoints,
  homePoints,
  visiblePoints,
  totalAccommodationsCount,
  accommodationPoints,
  vacationDays,
} = mapPoints;

const selectedExcursionTrackId = ref<number | null>(null);
const excursionPlaybackDismissed = ref(false);

const playableExcursionTracks = computed(() =>
  focusedExcursionTracksWithPoints.value.filter((item) => item.points.length >= 2)
);

const activeExcursionTrackEntry = computed(() => {
  if (
    !focusedExcursion.value ||
    excursionPlaybackDismissed.value ||
    !playableExcursionTracks.value.length
  ) {
    return null;
  }

  return (
    playableExcursionTracks.value.find(
      (item) => item.track.id === selectedExcursionTrackId.value
    ) ?? playableExcursionTracks.value[0]
  );
});

const activePlaybackTrack = computed(
  () => focusedTrack.value ?? activeExcursionTrackEntry.value?.track ?? null
);

const activePlaybackTrackPoints = computed(() => {
  if (focusedTrack.value) {
    return focusedTrackPoints.value;
  }

  return activeExcursionTrackEntry.value?.points ?? [];
});

function selectExcursionTrack(trackId: number) {
  selectedExcursionTrackId.value = trackId;
  excursionPlaybackDismissed.value = false;
  trackPlaybackProgress.value = 0;
  leafletTripMap.renderTracks();
}

// 3. Live Location composable
const liveLocation = useMapLiveLocation({
  users,
  onPositionUpdate: () => leafletTripMap.renderPositions(),
  setMapBearing: (bearing) => leafletTripMap.setBearing(bearing),
  centerOnPoint: (latlng, zoom) => leafletTripMap.centerOnPoint(latlng, zoom),
  onClearFocus: () => clearFocus(),
});
const {
  ownPosition,
  mapOrientation,
  otherMembers,
  setMapOrientationMode,
  isMemberOnline,
  hasMemberPosition,
  jumpToMemberLocation,
  jumpToMyLocation,
} = liveLocation;

// 7. Leaflet Map composable
const leafletTripMap = useLeafletTripMap({
  coveredBottomPx: toRef(props, 'coveredBottomPx'),
  coveredLeftPx: toRef(props, 'coveredLeftPx'),
  calendarOffsetPx: calendarOffset,
  statusFilter: toRef(props, 'statusFilter'),
  areaFilter,
  tourRoleFilter: toRef(props, 'tourRoleFilter'),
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
  focusedExcursionTracks: focusedExcursionTracksWithPoints,
  activePlaybackTrack,
  activePlaybackTrackPoints,
  focusedDateStations,
  excursionPhotoPoints,
  allTripPhotoPoints,
  ownPosition,
  ownHeading: liveLocation.ownHeading,
  currentBearing: liveLocation.currentBearing,
  users,
  trackPlaybackProgress,
  searchPreviewPlaces: toRef(props, 'searchPreviewPlaces'),
  activePreviewPlaceKey: toRef(props, 'activePreviewPlaceKey'),
  onPointClick: handlePointClick,
  onSelectExcursionTrack: selectExcursionTrack,
  onSelectPreviewPlace: (placeKey) => emit('select-preview-place', placeKey),
  onClearPreviewPlace: () => emit('clear-preview-place'),
  onViewportChange: (bounds) => emit('viewport-change', bounds),
});

const {
  fitToSpotIds,
  fitVacation,
  fitHome,
  fitAccommodations,
  focusCategory,
  getVisibleSearchBounds,
  focusPreviewPlace,
  syncSearchPreviewCamera,
} = leafletTripMap;

defineExpose({
  fitToSpotIds,
  focusCategory,
  getVisibleSearchBounds,
  focusPreviewPlace,
  syncSearchPreviewCamera,
});

function handlePointClick(point: MapPoint) {
  if (point.origin === 'location') {
    drawers.mapFocusKey = point.key;

    if (point.gallery) {
      openPhotoPreview(
        point.gallery.attachments as AttachmentPreviewItem[],
        point.gallery.initialIndex
      );
    } else {
      openPhotoPreview();
    }

    return;
  }

  drawers.mapFocusLocation = null;

  if (point.origin === 'spot') {
    const spotId = Number(point.key.slice('spot-'.length));
    drawers.mapFocusKey = point.key;
    emit('focus-spot', spotId);
  } else {
    const isFrom = point.key.startsWith('travel-from-');
    openTravelId.value = Number(point.key.slice((isFrom ? 'travel-from-' : 'travel-to-').length));
    travelDialogOpen.value = true;
    drawers.mapFocusKey = point.key;
  }
}

async function focusAllPhotos() {
  showPhotos.value = true;

  if (!allTripPhotosLoaded.value) {
    await loadAllTripPhotos();
  }

  leafletTripMap.clearFocusState();
  await nextTick();
  leafletTripMap.renderMarkers();
  leafletTripMap.renderRoutes();
  leafletTripMap.fitAllPhotos();
}

function clearFocus() {
  if (focusedTrack.value) {
    drawers.mapFocusTrackId = null;
  } else if (focusedExcursion.value) {
    drawers.mapFocusExcursionId = null;
  } else if (drawers.mapFocusDate) {
    drawers.mapFocusDate = null;
  } else if (drawers.mapFocusLocation) {
    drawers.mapFocusLocation = null;
    drawers.mapFocusKey = null;
  } else if (drawers.mapFocusKey) {
    drawers.mapFocusKey = null;
  }

  if (drawers.mapFocusAllPhotos) {
    drawers.mapFocusAllPhotos = false;
  }
}

function clearTrackFocus() {
  if (focusedTrack.value) {
    drawers.mapFocusTrackId = null;
    trackPlaybackProgress.value = 0;
    leafletTripMap.clearTrackLayers();
    return;
  }

  if (!focusedExcursion.value) {
    return;
  }

  excursionPlaybackDismissed.value = true;
  trackPlaybackProgress.value = 0;
  leafletTripMap.updateTrackPlaybackMarker();
}

async function isCurrentTripGuest(tripId: number): Promise<boolean> {
  await tripStore.ensureLoaded();
  return (
    tripStore.isGuestRole || tripStore.trips.find((trip) => trip.id === tripId)?.my_role === 'guest'
  );
}

async function loadAll() {
  const tripId = tripStore.currentTripId;

  if (tripId == null) {
    return;
  }

  const isGuest = await isCurrentTripGuest(tripId);
  await Promise.all([isGuest ? Promise.resolve() : scheduleStore.load(), loadAllTripPhotos()]);
}

onMounted(async () => {
  updateTeleportReady();

  if (!teleportReady.value) {
    nextTick(updateTeleportReady);
  }

  const tripId = tripStore.currentTripId;
  const isGuest = tripId != null ? await isCurrentTripGuest(tripId) : false;

  const [, , usersRes] = await Promise.all([
    loadAll(),
    spotsStore.load(),
    isGuest || tripId == null
      ? Promise.resolve<User[]>([])
      : api.get<User[]>(`/trips/${tripId}/members`),
  ]);
  users.value = usersRes;
  photos.setupPhotoListeners();

  if (mapEl.value) {
    leafletTripMap.initMap(mapEl.value);
  }

  liveLocation.startLocationWatch();
  liveLocation.initCompassAuto();
});

onUnmounted(() => {
  photos.cleanupPhotoListeners();
  liveLocation.stopLocationWatch();
  leafletTripMap.destroyMap();
});

watch(isNarrowLayout, () => {
  if (isNarrowLayout.value && !teleportReady.value) {
    updateTeleportReady();
  }
});

watch(
  () => tripStore.currentTripId,
  async () => {
    if (areaFilter.value.length > 0) {
      suppressNextAreaFit = true;
      areaFilter.value = [];
    }

    showPhotos.value = true;

    await loadAll();
    leafletTripMap.renderMarkers();
    leafletTripMap.renderRoutes();
    leafletTripMap.fitAll();
  }
);

watch(
  () => drawers.mapFocusKey,
  () => leafletTripMap.renderMarkers()
);

watch(
  () => drawers.mapFocusExcursionId,
  () => {
    leafletTripMap.renderMarkers();
    leafletTripMap.renderRoutes();
  }
);

watch(
  () => drawers.mapFocusDate,
  () => {
    leafletTripMap.renderMarkers();
    leafletTripMap.renderRoutes();
  }
);

watch(
  () => drawers.mapFocusLocation,
  () => {
    leafletTripMap.renderMarkers();
    leafletTripMap.renderRoutes();
  },
  { deep: true }
);

watch(
  () => drawers.mapFocusAllPhotos,
  () => {
    leafletTripMap.renderMarkers();
    leafletTripMap.renderRoutes();
  }
);

watch(allTripPhotoPoints, () => {
  if (showPhotos.value || drawers.mapFocusAllPhotos) {
    leafletTripMap.renderMarkers();
  }
});

watch(showPhotos, () => {
  leafletTripMap.renderMarkers();
});

watch(excursionPhotoPoints, () => {
  leafletTripMap.renderMarkers();
});

watch(
  () => drawers.focusVersion,
  () => {
    leafletTripMap.renderMarkers();
    leafletTripMap.renderRoutes();

    if (focusedTrackPoints.value.length >= 2 || focusedExcursionTracks.value.length > 0) {
      leafletTripMap.renderTracks();
    }

    if (drawers.mapFocusAllPhotos) {
      leafletTripMap.fitAllPhotos();
    }
  }
);

watch(
  () => [props.categoryFilter, props.statusFilter, props.tourRoleFilter],
  () => {
    leafletTripMap.renderMarkers();
    leafletTripMap.renderRoutes();
  },
  { deep: true }
);

watch(
  areaFilter,
  async () => {
    if (suppressNextAreaFit) {
      suppressNextAreaFit = false;
      return;
    }

    await nextTick();
    leafletTripMap.renderMarkers();
    leafletTripMap.renderRoutes();

    if (isFilterNone(areaFilter.value)) {
      return;
    }

    if (areaFilter.value.length === 1 && areaFilter.value[0] === 'home') {
      leafletTripMap.fitHome();
      return;
    }

    if (areaFilter.value.length === 1 && areaFilter.value[0] === 'vacation') {
      leafletTripMap.fitVacation();
      return;
    }

    leafletTripMap.fitAll();
  },
  { deep: true }
);

watch(
  () => [props.coveredBottomPx, props.coveredLeftPx],
  () => {
    leafletTripMap.recenterActiveFocus(true);
  }
);

watch(
  () => excursionsStore.excursions,
  () => {
    leafletTripMap.renderMarkers();
    leafletTripMap.renderRoutes();

    if (drawers.mapFocusExcursionId != null) {
      loadExcursionPhotoPoints(drawers.mapFocusExcursionId);
    }
  },
  { deep: true }
);

watch(
  () => scheduleStore.items,
  () => {
    leafletTripMap.renderMarkers();
    leafletTripMap.renderRoutes();
  }
);

watch(
  () => drawers.locationsVersion,
  async () => {
    await loadAll();
    leafletTripMap.renderMarkers();
    leafletTripMap.renderRoutes();
  }
);

watch(
  () => liveSync.memberPositions,
  () => leafletTripMap.renderPositions(),
  { deep: true }
);

watch(
  focusedTrack,
  async (track) => {
    trackPlaybackProgress.value = 0;
    leafletTripMap.renderTracks();

    if (track && !tracksStore.getPointsForTrack(track.id).length) {
      try {
        const pts = await tracksStore.loadPoints(track.id);
        leafletTripMap.renderTracks();

        if (!pts.length) {
          const TRACK_POINTS_RETRY_DELAY_MS = 600;
          setTimeout(async () => {
            if (focusedTrack.value?.id === track.id) {
              await tracksStore.loadPoints(track.id).catch(() => []);
              leafletTripMap.renderTracks();
            }
          }, TRACK_POINTS_RETRY_DELAY_MS);
        }
      } catch {}
    }
  },
  { immediate: true }
);

watch(
  () => focusedExcursion.value?.id,
  () => {
    selectedExcursionTrackId.value = null;
    excursionPlaybackDismissed.value = false;
    trackPlaybackProgress.value = 0;
    leafletTripMap.renderTracks();
  }
);

watch(
  focusedExcursionTracks,
  async (tracks) => {
    if (!tracks.length) {
      leafletTripMap.renderTracks();
      return;
    }

    const missing = tracks.filter((track) => !tracksStore.getPointsForTrack(track.id).length);

    if (missing.length) {
      await Promise.all(missing.map((track) => tracksStore.loadPoints(track.id).catch(() => [])));
    }

    leafletTripMap.renderMarkers();
    leafletTripMap.renderTracks();
  },
  { immediate: true }
);

watch(
  () => activePlaybackTrackPoints.value.length,
  () => leafletTripMap.renderTracks()
);

watch(trackPlaybackProgress, () => leafletTripMap.updateTrackPlaybackMarker());

watch(
  () => [props.searchPreviewPlaces, props.activePreviewPlaceKey],
  () => leafletTripMap.renderSearchPreviewMarkers(),
  { deep: true }
);
</script>

<template>
  <div
    class="karte"
    :class="{ 'sheet-overlay-mode': isNarrowLayout }"
    :style="{
      '--calendar-offset': `${calendarOffset}px`,
      '--calendar-margin': calendarMargin,
      ...(props.coveredLeftPx ? { '--spots-col-right-px': `${props.coveredLeftPx}px` } : {}),
    }"
  >
    <div class="map-wrap">
      <TripMapFocusBanner
        :focused-excursion="focusedExcursion"
        :focused-date="drawers.mapFocusDate"
        :focused-spot="focusedSpot"
        :focused-location="drawers.mapFocusLocation"
        :focused-all-photos="drawers.mapFocusAllPhotos"
        :all-trip-photo-points-count="allTripPhotoPoints.length"
        :vacation-days="vacationDays"
        :format-date="formatDate"
        @clear="clearFocus"
        @change-date="drawers.focusMapOnDate"
        @open-photo-preview="openPhotoPreview"
      />
      <Transition name="search-area-fade">
        <div v-if="showSearchInAreaButton" class="search-in-area-anchor">
          <Button
            variant="floating"
            shape="pill"
            size="sm"
            :icon="ACTION_ICONS.search"
            :loading="isSearchingArea"
            class="search-in-area-btn"
            data-testid="search-in-area-btn"
            @click="emit('search-in-area')"
          >
            <span>In diesem Bereich suchen</span>
          </Button>
        </div>
      </Transition>
      <Transition name="map-filter-pill-fade">
        <div v-if="showActiveFilterPill" class="map-filter-pill" role="status" aria-live="polite">
          <Button
            variant="ghost"
            size="sm"
            shape="pill"
            :icon="ACTION_ICONS.filter"
            title="Kartenfilter öffnen"
            class="map-filter-pill-trigger"
            @click="tripMapToolsRef?.openFilterMenu()"
          >
            <span class="map-filter-pill-label">{{ activeFilterSummaryLabel }}</span>
          </Button>
          <IconButton
            variant="ghost"
            size="sm"
            shape="circle"
            :icon="ACTION_ICONS.close"
            aria-label="Kartenfilter zurücksetzen"
            title="Kartenfilter zurücksetzen"
            class="map-filter-pill-reset"
            @click="resetMapFilters"
          />
        </div>
      </Transition>
      <TripMapTools
        ref="tripMapToolsRef"
        :vacation-points-count="vacationPoints.length"
        :home-points-count="homePoints.length"
        :accommodation-points-count="accommodationPoints.length"
        :total-accommodations-count="totalAccommodationsCount"
        :all-trip-photos-loaded="allTripPhotosLoaded"
        :all-trip-photo-points-count="allTripPhotoPoints.length"
        :has-own-position="!!ownPosition"
        :user-avatar="auth.user?.avatar"
        :other-members="tripStore.isGuestView ? [] : otherMembers"
        :is-member-online="isMemberOnline"
        :has-member-position="hasMemberPosition"
        :map-orientation-mode="mapOrientation.mode"
        :read-only="tripStore.isGuestView"
        :show-photos="showPhotos"
        :status-filter="props.statusFilter"
        :area-filter="areaFilter"
        :category-filter="props.categoryFilter"
        :tour-role-filter="props.tourRoleFilter"
        :category-options="props.categoryOptions"
        @fit-vacation="fitVacation"
        @fit-home="fitHome"
        @fit-accommodations="fitAccommodations"
        @focus-all-photos="focusAllPhotos"
        @open-focus-menu="loadAllTripPhotos"
        @jump-my-location="jumpToMyLocation"
        @jump-member-location="jumpToMemberLocation"
        @set-orientation-mode="setMapOrientationMode"
        @toggle-photos-filter="togglePhotosFilter"
        @toggle-status-filter="toggleStatusFilter"
        @toggle-area-filter="toggleAreaFilter"
        @toggle-category-filter="toggleCategoryFilter"
        @toggle-tour-role-filter="toggleTourRoleFilter"
        @toggle-section-all="toggleSectionAll"
        @reset-map-filters="resetMapFilters"
      />
      <div ref="mapEl" class="map"></div>
      <TripMapStatusPills />
    </div>

    <!-- Mobil/schmales Layout: TrackPlayback landet per Teleport im Spots-Drawer (#map-focus-dock) -->
    <TripMapDockTeleport :active="canTeleportToDock">
      <div
        v-if="activePlaybackTrack && activePlaybackTrackPoints.length >= 2"
        class="map-track-playback-container"
      >
        <div
          v-if="!focusedTrack && playableExcursionTracks.length > 1"
          class="excursion-track-switcher"
          role="tablist"
          aria-label="Aufzeichnungen der Tour"
        >
          <button
            v-for="(item, index) in playableExcursionTracks"
            :key="item.track.id"
            type="button"
            role="tab"
            :aria-selected="activePlaybackTrack.id === item.track.id"
            class="excursion-track-pill"
            :class="{ 'is-active': activePlaybackTrack.id === item.track.id }"
            @click="selectExcursionTrack(item.track.id)"
          >
            <span
              v-if="item.track.author_avatar || trackAuthorUser(item.track.user_id)?.avatar"
              class="excursion-track-pill-avatar"
              aria-hidden="true"
            >
              {{ item.track.author_avatar || trackAuthorUser(item.track.user_id)?.avatar }}
            </span>
            <span class="excursion-track-pill-label">
              {{ item.track.title || `Aufzeichnung ${index + 1}` }}
            </span>
          </button>
        </div>
        <TrackPlayback
          :track="activePlaybackTrack"
          :title="activePlaybackTrack?.title"
          :author-avatar="
            activePlaybackTrack?.author_avatar ||
            trackAuthorUser(activePlaybackTrack?.user_id)?.avatar
          "
          :author-name="
            activePlaybackTrack?.author_username ||
            trackAuthorUser(activePlaybackTrack?.user_id)?.username
          "
          :points="activePlaybackTrackPoints"
          v-model:progress="trackPlaybackProgress"
          @close="clearTrackFocus"
        />
      </div>
    </TripMapDockTeleport>

    <TravelDetailDialog
      v-if="openTravel"
      :model-value="travelDialogOpen"
      @update:model-value="onTravelDialogUpdate"
      :item="openTravel"
      :payer-label="payerLabelFor(openTravel.paid_by_user_id)"
      :has-multiple-members="users.length > 1"
      @edit="editOpenTravel"
      @show-on-map-from="travelDialogOpen = false"
      @show-on-map-to="travelDialogOpen = false"
      @update-note="(html) => excursionsStore.updateNote(openTravel!.id, html)"
    />

    <AttachmentPreviewModal
      v-model="photoPreviewOpen"
      :attachments="photoPreviewAttachments"
      :initial-index="photoPreviewIndex"
      :editable="false"
    />

    <EmptyState v-if="!points.length && !searchPreviewPlaces?.length">
      Noch keine Orte mit Koordinaten hinterlegt. Füge bei Unterkunft, Reise-Einträgen oder Spots
      einen Maps-Link (Google/Apple) hinzu, damit sie hier erscheinen.
    </EmptyState>
  </div>
</template>

<style scoped lang="scss">
/* Mobil (Default): die Karte füllt ihren Container (.map-col in ExcursionsView.vue, dort auf Mobil
   position:absolute über den ganzen Bildschirm) randlos vollflächig aus, ähnlich Google Maps –
   .karte spannt als absoluter Container den trip-map Query-Container auf, damit alle untergeordneten
   Karten-Tools, Badges und Controls stufenlos und unabhängig vom Viewport responsiv reagieren. */
.karte {
  position: absolute;
  inset: 0;
  container: trip-map / inline-size;
}

.map-wrap {
  /* Eckenabstand/Lücke über --space-3/--space-2, auf Mobil wie auf Desktop einheitlich.
     Touch-Targets halten stets mindestens 44px x 44px gemäß DESIGN.md §7.1 und WCAG 2.5.5 ein.
     Der Stapel umfasst 4 Buttons (.map-filter-btn, .focus-btn, .share-location-btn, .record-btn). */
  --fit-btn-size: 44px;
  --fit-btn-gap: var(--space-2);
  --fit-btn-inset: var(--space-3);
  /* Berücksichtigt den schwebenden AppHeader auf Mobil (Karte ragt jetzt darunter) */
  --fit-btn-top-inset: calc(var(--app-header-height, 56px) + var(--space-3));
  --fit-btn-right-inset: var(--space-3);
  --fit-btn-step: calc(var(--fit-btn-size) + var(--fit-btn-gap));
  position: absolute;
  inset: 0;
}

.map {
  position: relative;
  z-index: 0;
  height: 100%;
  border-radius: 0;
  overflow: hidden;
  border: none;
}

.map-track-playback-container {
  position: absolute;
  left: var(--space-2);
  right: var(--space-2);
  bottom: calc(var(--navbar-bottom-offset, 0px) + var(--space-2));
  z-index: 1000;
  max-width: calc(100% - var(--space-3));
  box-sizing: border-box;
}

#map-focus-dock .map-track-playback-container {
  position: relative;
  left: auto;
  right: auto;
  bottom: auto;
  z-index: auto;
  width: 100%;
  max-width: 100%;
  margin-bottom: 0;
}

.excursion-track-switcher {
  display: flex;
  flex-wrap: nowrap;
  gap: var(--space-2);
  overflow-x: auto;
  scrollbar-width: none;
  margin-bottom: var(--space-2);
  padding: var(--space-1-5) var(--space-2xs);
}

.excursion-track-switcher::-webkit-scrollbar {
  display: none;
}

.excursion-track-pill {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  flex: 0 0 auto;
  max-width: 220px;
  min-height: 44px;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-pill);
  border: 1px solid var(--color-surface-glass-border);
  background: var(--color-surface-glass-dense, var(--color-surface-glass));
  backdrop-filter: var(--backdrop-blur-md);
  box-shadow: var(--shadow-control);
  color: var(--color-text);
  font-size: var(--font-size-xs);
  font-weight: 600;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease,
    color 0.15s ease;
}

.excursion-track-pill:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
  outline-offset: var(--focus-ring-offset, 2px);
  box-shadow: var(--focus-ring-halo), var(--shadow-control);
}

.excursion-track-pill.is-active {
  background: var(--color-primary);
  border-color: var(--color-primary);
  color: var(--color-primary-contrast, #ffffff);
}

.excursion-track-pill-avatar {
  line-height: var(--line-height-none);
}

.excursion-track-pill-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Im Sheet-Overlay-Modus (z. B. auf Mobil oder bei schmalem .app-main Container)
   schwebt Track-Playback oberhalb des Sheets mit sauberem Abstand */
.karte.sheet-overlay-mode .map-track-playback-container {
  left: calc(
    var(--calendar-margin, var(--drawer-tab-width, 32px)) + var(--calendar-offset, 0px) +
      var(--space-3)
  );
  right: var(--space-3);
  margin: 0 auto;
  width: min(
    520px,
    calc(
      100% - var(--calendar-margin, var(--drawer-tab-width, 32px)) - var(
          --calendar-offset,
          0px
        ) - var(--space-5)
    )
  );
}

/* Die OpenStreetMap-Kacheln selbst kennen keinen Dark Mode – ein Farb-Invert nur auf der
   Kachel-Ebene (nicht auf Markern/Popups) sorgt für eine abgedunkelte Karte statt eines
   grellen weißen Rechtecks im ansonsten dunklen UI. */
:root[data-theme='dark'] .map :deep(.leaflet-tile-pane) {
  filter: invert(1) hue-rotate(180deg) brightness(0.95) contrast(0.9);
}

/* Hintergrund der Karte anpassen, damit beim Nachladen der Kacheln
   keine weiße Fläche aufblitzt. var(--color-bg) passt sich automatisch
   dem aktuellen Theme (Light/Dark) an. */
.map,
:deep(.leaflet-container) {
  background: var(--color-bg);
}

/* Ein weicherer Fade-In für nachladende Kacheln, um das visuelle Erlebnis
   beim schnellen Scrollen/Zoomen weiter zu verbessern. */
:deep(.leaflet-fade-anim .leaflet-tile) {
  transition: opacity 0.3s ease-in-out;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .map :deep(.leaflet-tile-pane) {
    filter: invert(1) hue-rotate(180deg) brightness(0.95) contrast(0.9);
  }
}

/* Anpassung der Leaflet Zoom-Buttons an den Reisotor Styleguide (Glass-Style) */
:deep(.leaflet-bar) {
  border: 1px solid var(--color-surface-glass-border) !important;
  background: var(--color-surface-glass) !important;
  backdrop-filter: var(--backdrop-blur-md);
  box-shadow: var(--shadow-floating-island) !important;
  border-radius: var(--radius-md-squircle) !important;
  corner-shape: squircle;
  overflow: hidden;
}

:deep(.leaflet-control-zoom) {
  display: none !important;
}

:deep(.leaflet-bar a) {
  background-color: transparent !important;
  background-image: none !important;
  color: var(--color-text) !important;
  border-bottom: 1px solid var(--color-surface-glass-border) !important;
  width: 44px !important;
  height: 44px !important;
  line-height: 44px !important;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

:deep(.leaflet-bar a:hover) {
  background-color: color-mix(
    in srgb,
    var(--color-hover) 80%,
    var(--color-surface-glass)
  ) !important;
  color: var(--color-primary-dark) !important;
}

:deep(.leaflet-bar a:active) {
  background-color: color-mix(
    in srgb,
    var(--color-hover) 90%,
    var(--color-surface-glass)
  ) !important;
  box-shadow: none !important;
}

:deep(.leaflet-bar a:last-child) {
  border-bottom: none !important;
}

:deep(.leaflet-bar a.leaflet-disabled) {
  color: var(--color-text-muted) !important;
  background-color: transparent !important;
  background-image: none !important;
  box-shadow: none !important;
}

:deep(.leaflet-top) {
  /* Berücksichtigt den schwebenden AppHeader auf Mobil (Karte ragt jetzt darunter) */
  top: calc(var(--app-header-height, 56px) + var(--space-3)) !important;
}

/* Desktop & breite Container: Die Kartenwerkzeuge (.fit-btn) und Zoom-Buttons nutzen auf breiten
   Containern größere Insets, um unter dem schwebenden Header zu liegen.
   Die Zoom-Buttons sitzen rechts neben den Drawers: im Side-by-Side-Modus rechts neben beiden Drawers,
   im Sheet-Overlay-Modus (wenn z. B. der Kalender auf Zwischengrößen ausgeklappt ist) direkt rechts
   neben der Kalender-Schublade. */
@container trip-map (min-width: 720px) {
  :deep(.leaflet-control-zoom) {
    display: block !important;
  }

  .map-wrap {
    --fit-btn-size: 44px;
    --fit-btn-top-inset: calc(var(--app-header-height, 56px) + var(--space-4));
    --fit-btn-right-inset: var(--space-4);
  }

  :deep(.leaflet-top) {
    top: calc(var(--app-header-height, 56px) + var(--space-4)) !important;
  }

  :deep(.leaflet-left .leaflet-control) {
    margin-left: 0 !important;
  }

  :deep(.leaflet-top .leaflet-control) {
    margin-top: 0 !important;
  }

  .map-track-playback-container {
    left: var(--spots-col-right-px, 400px);
    right: var(--space-3);
    margin: 0 auto;
    width: min(520px, calc(100% - var(--spots-col-right-px, 400px) - var(--space-6)));
    max-width: calc(100% - var(--spots-col-right-px, 400px) - var(--space-4));
    bottom: calc(var(--navbar-bottom-offset, 0px) + var(--space-4));
  }
}

.map-filter-pill {
  position: absolute;
  top: var(--fit-btn-top-inset, var(--space-3));
  right: calc(
    var(--fit-btn-right-inset, var(--space-3)) + var(--fit-btn-size, 44px) + var(--space-2)
  );
  z-index: 1000;
  display: inline-flex;
  align-items: center;
  gap: var(--space-2xs);
  height: var(--fit-btn-size, 44px);
  box-sizing: border-box;
  max-width: min(
    260px,
    calc(
      100% - 2 *
        var(--fit-btn-size, 44px) - var(--fit-btn-right-inset, var(--space-3)) - var(--space-3) -
        2 * var(--space-2)
    )
  );
  @include concentric-pill(
    var(--space-2xs),
    var(--space-2xs),
    $circle-start: true,
    $circle-end: true
  );
  background: var(--color-surface-glass-dense, var(--color-surface));
  backdrop-filter: var(--backdrop-blur-md);
  border: 2px solid var(--color-primary);
  box-shadow: var(--shadow-md);
  color: var(--color-primary-dark);
}

@container trip-map (min-width: 720px) {
  .map-filter-pill {
    max-width: min(
      260px,
      calc(
        100% - var(--spots-col-right-px, 0px) - var(--fit-btn-right-inset, var(--space-4)) - var(
            --fit-btn-size,
            44px
          ) - var(--space-3) - var(--space-2)
      )
    );
  }
}

.map-filter-pill-trigger {
  flex: 1 1 auto;
  justify-content: flex-start;
  min-width: 0;
  max-width: 100%;
  height: var(--control-height-sm, 36px);
  padding: 0 var(--space-2);
  font-size: var(--font-size-xs);
  color: inherit;
}

.map-filter-pill-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.map-filter-pill-reset {
  flex-shrink: 0;
}

.map-filter-pill-fade-enter-active,
.map-filter-pill-fade-leave-active {
  transition:
    opacity var(--duration-fast, 0.18s) ease,
    transform var(--duration-fast, 0.18s) ease;
}

.map-filter-pill-fade-enter-from,
.map-filter-pill-fade-leave-to {
  opacity: 0;
  transform: translateX(6px);
}

@media (prefers-reduced-motion: reduce) {
  .map-filter-pill-fade-enter-active,
  .map-filter-pill-fade-leave-active {
    transition: none;
  }
}

.search-in-area-anchor {
  position: absolute;
  top: var(--fit-btn-top-inset, var(--space-3));
  left: 50%;
  transform: translateX(-50%);
  z-index: 1005;
}

@container trip-map (min-width: 720px) {
  .search-in-area-anchor {
    left: calc(50% + var(--spots-col-right-px, 0px) / 2);
  }
}

.karte.sheet-overlay-mode .search-in-area-anchor {
  left: calc(50% + var(--calendar-offset, 0px) / 2);
}

.search-in-area-btn {
  min-height: 44px;
  white-space: nowrap;
}

.search-area-fade-enter-active,
.search-area-fade-leave-active {
  transition:
    opacity var(--duration-fast, 0.18s) ease,
    transform var(--duration-fast, 0.18s) ease;
}

.search-area-fade-enter-from,
.search-area-fade-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(-6px);
}

@media (prefers-reduced-motion: reduce) {
  .search-area-fade-enter-active,
  .search-area-fade-leave-active {
    transition: opacity var(--duration-fast, 0.18s) ease;
  }

  .search-area-fade-enter-from,
  .search-area-fade-leave-to {
    transform: translateX(-50%);
  }
}
</style>

<!-- Bewusst NICHT scoped: pulsingEmojiPin() (utils/mapRoute.ts) fügt sein Markup per innerHTML in
     einen von Leaflet verwalteten DOM-Knoten außerhalb von Vues Template-Kompilierung ein – ein
     scoped Style-Block würde sein data-v-*-Attribut nie auf dieses Markup anwenden, die Regel griffe
     dadurch nie. -->
<style>
.map-pulse-ring {
  animation: map-pulse-ring 2s ease-out infinite;
}

@media (prefers-reduced-motion: reduce) {
  .map-pulse-ring {
    animation: none;
    opacity: 0.32;
    transform: scale(1.18);
  }
}

@keyframes map-pulse-ring {
  0% {
    transform: scale(0.6);
    opacity: 0.55;
  }
  100% {
    transform: scale(1.6);
    opacity: 0;
  }
}

.leaflet-tooltip.map-marker-tooltip {
  font-family: var(--font-sans);
  font-size: var(--font-size-xs);
  font-weight: 600;
  color: var(--color-text);
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm-squircle);
  corner-shape: squircle;
  box-shadow: var(--shadow-sm);
  padding: var(--space-1) var(--space-2);
  pointer-events: none;
  white-space: nowrap;
}

.leaflet-tooltip.map-marker-tooltip::before {
  border-top-color: var(--color-surface);
}

:root[data-theme='dark'] .leaflet-tooltip.map-marker-tooltip {
  background: var(--color-surface);
  color: var(--color-text);
  border-color: var(--color-border);
}

:root[data-theme='dark'] .leaflet-tooltip.map-marker-tooltip::before {
  border-top-color: var(--color-surface);
}

.photo-marker-pin {
  background: transparent;
  border: none;
}

.photo-map-pin {
  transition: transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1);
}

.photo-marker-pin:hover .photo-map-pin {
  transform: rotate(-45deg) scale(1.08);
}

.photo-pin-date-badge {
  position: absolute;
  top: 100%;
  left: 50%;
  transform: translateX(-50%);
  margin-top: var(--space-1);
  white-space: nowrap;
  font-size: var(--font-size-xs);
  font-weight: 600;
  line-height: var(--line-height-snug);
  padding: 1px var(--space-1);
  border-radius: var(--radius-pill);
  background: rgba(20, 20, 25, 0.88);
  color: #ffffff;
  border: 1px solid rgba(255, 255, 255, 0.25);
  box-shadow: var(--shadow-sm);
  backdrop-filter: blur(4px);
  pointer-events: none;
  z-index: 10;
}

.search-preview-marker {
  cursor: pointer;
  background: transparent;
  border: none;
}

.search-preview-marker--active .candidate-map-pin {
  --candidate-pin-scale: 1.18;
  --candidate-pin-shadow: 0 4px 12px rgba(0, 0, 0, 0.45);
}

.leaflet-tooltip.map-marker-tooltip--active-preview {
  font-weight: 700;
  border-color: color-mix(in srgb, var(--color-primary) 50%, var(--color-border));
  box-shadow: var(--shadow-md);
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
