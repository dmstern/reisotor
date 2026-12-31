<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter, type RouteLocationRaw } from 'vue-router';
import type { IconDef } from '../utils/icon';
import type { IconGroup } from '../stores/iconStyle';
import { api, ApiError } from '../api/client';
import { useAuthStore } from '../stores/auth';
import { useTripStore } from '../stores/trip';
import { useBudgetStore } from '../stores/budget';
import { useDrawersStore } from '../stores/drawers';
import { useDashboardConfigStore } from '../stores/dashboardConfig';
import { useSpotsStore } from '../stores/spots';
import { useExcursionsStore } from '../stores/excursions';
import { useTracksStore } from '../stores/tracks';
import { usePhotosStore } from '../stores/photos';
import { useToast } from '../composables/useToast';
import { isGuestVisible } from '../utils/guestVisibility';
import {
  WIDGET_COLORS,
  EXCURSIONS_TILE_COLOR,
  PHOTOS_TILE_COLOR,
  SECURITY_TILE_COLOR,
  TRASH_TILE_COLOR,
} from '../utils/widgetColors';
import { SECTION_ICON_DEFS } from '../utils/sectionIcons';
import { ACCOMMODATION_ICON, DASHBOARD_TILES, SECURITY_CHECK_ICON } from '../utils/dashboardTiles';
import BudgetMeter from '../components/BudgetMeter.vue';
import ViewLoadingState from '../components/ViewLoadingState.vue';
import Button from '../components/primitives/Button.vue';
import Card from '../components/primitives/Card.vue';
import EmptyState from '../components/primitives/EmptyState.vue';
import AnimatedList from '../components/primitives/AnimatedList.vue';
import CollapseTransition from '../components/primitives/CollapseTransition.vue';
import AppIcon from '../components/AppIcon.vue';
import { ACTION_ICONS } from '../utils/actionIcons';
import DashboardHero from '../components/dashboard/DashboardHero.vue';
import TripMembersModal from '../components/TripMembersModal.vue';
import DashboardWeatherCard from '../components/dashboard/DashboardWeatherCard.vue';
import DashboardTile from '../components/dashboard/DashboardTile.vue';
import DashboardNotesPreview from '../components/dashboard/DashboardNotesPreview.vue';
import DashboardTrashPreview from '../components/dashboard/DashboardTrashPreview.vue';
import DashboardAccommodationPreview from '../components/dashboard/DashboardAccommodationPreview.vue';
import DashboardDiaryPreview from '../components/dashboard/DashboardDiaryPreview.vue';
import DashboardPhotosPreview from '../components/dashboard/DashboardPhotosPreview.vue';
import DashboardSuitcasePreview from '../components/dashboard/DashboardSuitcasePreview.vue';
import DashboardShoppingPreview from '../components/dashboard/DashboardShoppingPreview.vue';
import DashboardTodoPreview from '../components/dashboard/DashboardTodoPreview.vue';
import DashboardBudgetPreview from '../components/dashboard/DashboardBudgetPreview.vue';
import DashboardTravelPreview from '../components/dashboard/DashboardTravelPreview.vue';
import DashboardMapPreview from '../components/dashboard/DashboardMapPreview.vue';
import DashboardCalendarPreview from '../components/dashboard/DashboardCalendarPreview.vue';
import DashboardSecurityPreview from '../components/dashboard/DashboardSecurityPreview.vue';
import TripBoardWidget from '../components/tripBoard/TripBoardWidget.vue';

import { useTripCountdown } from '../composables/useTripCountdown';
import { useDashboardData } from '../composables/useDashboardData';
import { useTripBoardData } from '../composables/useTripBoardData';
import { useDashboardTileSummaries } from '../composables/useDashboardTileSummaries';
import { useDashboardCustomize } from '../composables/useDashboardCustomize';
import { useAppSettingsReset } from '../composables/useAppSettingsReset';

const auth = useAuthStore();
const tripStore = useTripStore();
const budgetStore = useBudgetStore();
const drawers = useDrawersStore();
const dashboardConfig = useDashboardConfigStore();
const spotsStore = useSpotsStore();
const excursionsStore = useExcursionsStore();
const tracksStore = useTracksStore();
const photosStore = usePhotosStore();
const router = useRouter();
const { showToast } = useToast();

const visibleTileKeys = computed(() =>
  dashboardConfig.entries.filter((e) => e.visible).map((e) => e.key)
);

const { isDashboardDefault, resetDashboard } = useAppSettingsReset();

const cardsGridRef = ref<InstanceType<typeof AnimatedList> | null>(null);
const cardsGridEl = computed<HTMLElement | null>(() => {
  const el = cardsGridRef.value?.$el;
  return el instanceof HTMLElement ? el : null;
});
const doneButtonRef = ref<InstanceType<typeof Button> | null>(null);
const doneButtonEl = computed<HTMLElement | null>(() => {
  const el = doneButtonRef.value?.$el;
  return el instanceof HTMLElement ? el : null;
});

const isGuestViewRef = computed(() => tripStore.isGuestView);
const hasEnteredCustomize = ref(false);

const {
  isCustomizing,
  activeDrag,
  isDropping,
  isDragTransitionSuspended,
  isCommittingDrop,
  dropSlot,
  justMovedKey,
  liveAnnouncement,
  announce,
  enterCustomizing,
  stopCustomizing,
  toggleCustomizing,
  onTilePointerDown,
  onTileKeyDown,
  hideTile,
  getDragTransform,
  isDraggingTile,
  isDroppingTile,
  isShiftingTile,
} = useDashboardCustomize({
  gridEl: cardsGridEl,
  isGuestView: isGuestViewRef,
  doneButtonEl,
});

watch(isCustomizing, (active) => {
  if (active) {
    hasEnteredCustomize.value = true;
  }
});

const gridColumnCount = ref(1);
const weatherForecastDayCount = ref(0);
let gridResizeObserver: ResizeObserver | null = null;

const WEATHER_AUTO_COMPACT_MAX_DAYS = 6;
const WEATHER_COMPACT_MIN_COLS_AUTO = 4;
const WEATHER_COMPACT_MIN_COLS_MANUAL = 3;
const GRID_COLUMN_GAP_PX = 16;
const GRID_COLUMN_ESTIMATE_PX = 256;

function updateGridColumnCount() {
  const el = cardsGridEl.value;

  if (!el || typeof window === 'undefined') {
    return;
  }

  const template = window.getComputedStyle(el).gridTemplateColumns;
  const parsedCols = template
    .split(/\s+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && part !== 'none').length;

  if (parsedCols > 0) {
    gridColumnCount.value = parsedCols;
    return;
  }

  const width = el.clientWidth;
  gridColumnCount.value = Math.max(
    1,
    Math.floor((width + GRID_COLUMN_GAP_PX) / GRID_COLUMN_ESTIMATE_PX)
  );
}

watch(
  cardsGridEl,
  (el) => {
    gridResizeObserver?.disconnect();
    gridResizeObserver = null;

    if (!el) {
      return;
    }

    updateGridColumnCount();

    if (typeof ResizeObserver !== 'undefined') {
      gridResizeObserver = new ResizeObserver(() => {
        updateGridColumnCount();
      });
      gridResizeObserver.observe(el);
    }
  },
  { flush: 'post' }
);

onBeforeUnmount(() => {
  gridResizeObserver?.disconnect();
});

const effectiveWeatherSpan = computed<'compact' | 'wide'>(() => {
  const cols = gridColumnCount.value;
  const mode = dashboardConfig.weatherWidth;

  if (mode === 'wide') {
    return 'wide';
  }

  if (mode === 'compact') {
    return cols >= WEATHER_COMPACT_MIN_COLS_MANUAL ? 'compact' : 'wide';
  }

  return cols >= WEATHER_COMPACT_MIN_COLS_AUTO &&
    weatherForecastDayCount.value <= WEATHER_AUTO_COMPACT_MAX_DAYS
    ? 'compact'
    : 'wide';
});

const weatherSlotStyle = computed(() => {
  if (effectiveWeatherSpan.value === 'wide') {
    return { gridColumn: '1 / -1' };
  }

  const spanCols =
    gridColumnCount.value >= WEATHER_COMPACT_MIN_COLS_AUTO
      ? Math.floor(gridColumnCount.value / 2)
      : 2;
  return {
    gridColumn: `1 / span ${spanCols}`,
    gridRow: '1 / span 2',
  };
});

interface TileMeta {
  title: string;
  icon: IconDef;
  color: string;
}

const TILE_META: Record<string, TileMeta> = {
  calendar: {
    title: 'Kalender',
    icon: SECTION_ICON_DEFS.calendar,
    color: WIDGET_COLORS.get('schedule')!,
  },
  packing: {
    title: 'Packliste',
    icon: SECTION_ICON_DEFS.packing,
    color: WIDGET_COLORS.get('packing')!,
  },
  budget: {
    title: 'Budget',
    icon: SECTION_ICON_DEFS.budget,
    color: WIDGET_COLORS.get('budget')!,
  },
  shopping: {
    title: 'Einkaufsliste',
    icon: SECTION_ICON_DEFS.shopping,
    color: WIDGET_COLORS.get('shopping')!,
  },
  todo: {
    title: 'ToDo',
    icon: SECTION_ICON_DEFS.todo,
    color: WIDGET_COLORS.get('todo')!,
  },
  excursions: {
    title: 'Karte & Touren',
    icon: SECTION_ICON_DEFS.excursions,
    color: EXCURSIONS_TILE_COLOR,
  },
  travel: {
    title: 'Reise',
    icon: SECTION_ICON_DEFS.travel,
    color: WIDGET_COLORS.get('travel')!,
  },
  accommodation: {
    title: 'Unterkunft',
    icon: ACCOMMODATION_ICON,
    color: WIDGET_COLORS.get('accommodation')!,
  },
  diary: {
    title: 'Tagebuch',
    icon: SECTION_ICON_DEFS.diary,
    color: WIDGET_COLORS.get('diary')!,
  },
  photos: {
    title: 'Fotos',
    icon: SECTION_ICON_DEFS.photos,
    color: PHOTOS_TILE_COLOR,
  },
  notes: {
    title: 'Notizen',
    icon: SECTION_ICON_DEFS.notes,
    color: WIDGET_COLORS.get('notes')!,
  },
  securityCheck: {
    title: 'Sicherheits-Check',
    icon: SECURITY_CHECK_ICON,
    color: SECURITY_TILE_COLOR,
  },
  trash: {
    title: 'Papierkorb',
    icon: ACTION_ICONS.delete,
    color: TRASH_TILE_COLOR,
  },
};

function getTileTo(key: string): RouteLocationRaw | string | undefined {
  switch (key) {
    case 'calendar':
      return undefined;
    case 'packing':
      return `/trip/${tripId}/listen?tab=packing`;
    case 'budget':
      return `/trip/${tripId}/budget`;
    case 'shopping':
      return `/trip/${tripId}/listen?tab=shopping`;
    case 'todo':
      return `/trip/${tripId}/listen?tab=todo`;
    case 'excursions':
      return `/trip/${tripId}/excursions`;
    case 'travel':
      return `/trip/${tripId}/excursions?group=tours&tourRole=arrival,departure,onward`;
    case 'accommodation':
      return {
        path: `/trip/${tripId}/excursions`,
        query: { category: 'Unterkunft' },
        hash: currentOrNextAccommodation.value
          ? `#spot-${currentOrNextAccommodation.value.id}`
          : undefined,
      };
    case 'diary':
      return `/trip/${tripId}/diary`;
    case 'photos':
      return `/trip/${tripId}/photos`;
    case 'notes':
      return `/trip/${tripId}/notes`;
    case 'securityCheck':
      return '/security-check';
    case 'trash':
      return `/trip/${tripId}/trash`;
    default:
      return undefined;
  }
}

function onTileClick(key: string) {
  if (key === 'calendar') {
    drawers.openCalendar();
  }
}

const hiddenRestoreItems = computed(() => {
  const items: Array<{
    key: string;
    label: string;
    icon: IconDef;
    iconGroup: IconGroup;
    color?: string;
    isWeather?: boolean;
  }> = [];

  if (trip.value && !dashboardConfig.weatherVisible) {
    items.push({
      key: '__weather__',
      label: 'Wetter',
      icon: ACTION_ICONS.sun,
      iconGroup: 'actions',
      color: 'var(--color-accent)',
      isWeather: true,
    });
  }

  for (const entry of dashboardConfig.entries) {
    if (entry.visible) {
      continue;
    }

    const def = DASHBOARD_TILES.find((tile) => tile.key === entry.key);
    const meta = TILE_META[entry.key];

    if (def) {
      items.push({
        key: def.key,
        label: def.label,
        icon: meta?.icon ?? def.icon,
        iconGroup: 'navigation',
        color: meta?.color,
      });
    }
  }

  return items;
});

function restoreHiddenItem(item: { key: string; label: string; isWeather?: boolean }) {
  if (item.isWeather) {
    dashboardConfig.setWeatherVisible(true);
    announce(`${item.label} wieder eingeblendet.`);
    return;
  }

  dashboardConfig.setVisible(item.key, true);
  announce(`${item.label} wieder eingeblendet.`);
}

function hideWeatherWidget() {
  dashboardConfig.setWeatherVisible(false);
  announce('Wetter-Widget ausgeblendet.');
}

function handleResetDashboard() {
  resetDashboard();
  announce('Dashboard auf Standard zurückgesetzt.');
}

function tileCustomizeProps(key: string) {
  return {
    tileKey: key,
    customizing: isCustomizing.value,
    dragging: isDraggingTile(key),
    dropping: isDroppingTile(key),
    shifting: isShiftingTile(key),
    justMoved: justMovedKey.value === key,
    dragTransform: getDragTransform(key),
  };
}

const {
  trip,
  tripId,
  schedule,
  todos,
  packing,
  shopping,
  diaryEntries,
  notes,
  users,
  trashCount,
  travelItems,
  accommodations,
  loading,
  loadDashboardData,
} = useDashboardData();

const { departureCountdown, vacationPhase, isTripOver } = useTripCountdown(trip);

const tripBoardData = useTripBoardData({
  tripId,
  schedule,
  diaryEntries,
  notes,
  users,
});

const {
  upcomingEntries,
  packingTotal,
  memberPackingLists,
  shoppingProgress,
  todoProgress,
  nextTravelItem,
  currentOrNextAccommodation,
  latestDiaryEntry,
  formatDate,
} = useDashboardTileSummaries({
  trip,
  schedule,
  todos,
  packing,
  shopping,
  diaryEntries,
  travelItems,
  accommodations,
  users,
  currentUserId: computed(() => auth.user?.id),
});

const showMembersModal = ref(false);
const leavingTrip = ref(false);

const guestDiaryEntries = computed(() =>
  tripStore.guestPreview
    ? diaryEntries.value.filter((entry) => !entry.is_draft && isGuestVisible(entry.guest_visible))
    : diaryEntries.value
);

const latestGuestDiaryEntry = computed(() => guestDiaryEntries.value[0] ?? null);

const guestSpotsCount = computed(() =>
  tripStore.guestPreview
    ? spotsStore.spots.filter((spot) => isGuestVisible(spot.guest_visible)).length
    : spotsStore.spots.length
);

const guestExcursionsCount = computed(() =>
  tripStore.guestPreview
    ? excursionsStore.excursions.filter((excursion) => isGuestVisible(excursion.guest_visible))
        .length
    : excursionsStore.excursions.length
);

const guestTracksCount = computed(() =>
  tripStore.guestPreview
    ? tracksStore.tracks.filter((track) => track.visibility === 'guests').length
    : tracksStore.tracks.length
);

const guestPhotos = computed(() =>
  tripStore.guestPreview
    ? photosStore.photos.filter((photo) => isGuestVisible(photo.guest_visible))
    : photosStore.photos
);

const newPhotosFromOthersCount = computed(() => {
  const myId = auth.user?.id;

  if (myId == null) {
    return 0;
  }

  return photosStore.photos.filter((photo) => photo.uploaded_by !== myId && !photo.downloaded)
    .length;
});

const hasAnyGuestContent = computed(
  () =>
    guestDiaryEntries.value.length > 0 ||
    guestPhotos.value.length > 0 ||
    guestSpotsCount.value > 0 ||
    guestExcursionsCount.value > 0 ||
    guestTracksCount.value > 0
);

function jumpToTrip() {
  tripStore.requestEditTrip('general');
}

function shareTrip() {
  tripStore.requestEditTrip('permissions');
}

function openMembersModal() {
  showMembersModal.value = true;
}

async function leaveTripAsGuest() {
  const selfId = auth.user?.id;
  const activeTripId = trip.value?.id;

  if (!selfId || !activeTripId || tripStore.guestPreview) {
    return;
  }

  const tripName = trip.value?.name || 'diesen Urlaub';
  const confirmed = window.confirm(
    `Möchtest du „${tripName}“ wirklich verlassen? Du kannst danach nur über eine neue Einladung wieder beitreten.`
  );

  if (!confirmed) {
    return;
  }

  leavingTrip.value = true;

  try {
    await api.delete(`/trips/${activeTripId}/members/${selfId}`);
    showToast({ message: `Du hast „${tripName}“ verlassen.`, type: 'success' });
    await tripStore.loadTrips();
    await router.push({ name: 'trips' });
  } catch (err) {
    showToast({
      message: err instanceof ApiError ? err.message : 'Urlaub konnte nicht verlassen werden',
      type: 'error',
    });
  } finally {
    leavingTrip.value = false;
  }
}

onMounted(async () => {
  await loadDashboardData();
});
</script>

<template>
  <div class="page" v-if="!loading">
    <DashboardHero
      :trip="trip"
      :departure-countdown="departureCountdown"
      :vacation-phase="vacationPhase"
      :is-trip-over="isTripOver"
      :is-guest-view="tripStore.isGuestView"
      :is-guest-preview="tripStore.guestPreview"
      :leaving="leavingTrip"
      :customizing="isCustomizing"
      @edit="jumpToTrip"
      @share="shareTrip"
      @members="openMembersModal"
      @leave="leaveTripAsGuest"
      @customize="toggleCustomizing"
    />

    <TripMembersModal v-if="!tripStore.isGuestView" v-model="showMembersModal" :trip="trip" />

    <DashboardWeatherCard
      v-if="trip && tripStore.isGuestView"
      :trip="trip"
      :is-trip-over="isTripOver"
    />

    <TripBoardWidget v-if="trip && tripStore.isGuestView" :data="tripBoardData" />

    <template v-if="tripStore.isGuestView">
      <Card v-if="!hasAnyGuestContent" class="guest-empty-card">
        <EmptyState tag="div" class="guest-empty-state">
          <AppIcon :icon="ACTION_ICONS.show" :size="28" group="actions" />
          <strong>Noch keine Inhalte für Gäste freigegeben</strong>
          <p>
            Sobald die Reisegruppe Tagebucheinträge, Fotos, Spots, Touren oder Tracks freigibt,
            erscheinen sie hier.
          </p>
        </EmptyState>
      </Card>
      <div v-else class="grid cards animate-cascade-children">
        <DashboardTile
          :to="`/trip/${tripId}/diary`"
          :color="WIDGET_COLORS.get('diary')!"
          :icon="SECTION_ICON_DEFS.diary"
          title="Tagebuch"
        >
          <DashboardDiaryPreview
            :entries="guestDiaryEntries"
            :latest-entry="latestGuestDiaryEntry"
          />
          <p v-if="guestDiaryEntries.length">
            {{ guestDiaryEntries.length }}
            {{ guestDiaryEntries.length === 1 ? 'Eintrag' : 'Einträge'
            }}<span v-if="latestGuestDiaryEntry">
              · zuletzt {{ formatDate(latestGuestDiaryEntry.date) }}</span
            >
          </p>
          <p v-else>Noch keine freigegebenen Einträge</p>
        </DashboardTile>

        <DashboardTile
          :to="`/trip/${tripId}/photos`"
          :color="PHOTOS_TILE_COLOR"
          :icon="SECTION_ICON_DEFS.photos"
          title="Fotos"
        >
          <DashboardPhotosPreview :photos="guestPhotos" />
          <p v-if="guestPhotos.length">
            {{ guestPhotos.length }} {{ guestPhotos.length === 1 ? 'Foto' : 'Fotos' }}
          </p>
          <p v-else>Noch keine freigegebenen Fotos</p>
        </DashboardTile>

        <DashboardTile
          :to="`/trip/${tripId}/excursions`"
          :color="EXCURSIONS_TILE_COLOR"
          :icon="SECTION_ICON_DEFS.excursions"
          title="Karte & Touren"
        >
          <DashboardMapPreview
            :spots-count="guestSpotsCount"
            :excursions-count="guestExcursionsCount"
            :tracks-count="guestTracksCount"
          />
          <p v-if="guestSpotsCount || guestExcursionsCount || guestTracksCount">
            {{ guestSpotsCount }} {{ guestSpotsCount === 1 ? 'Spot' : 'Spots' }} ·
            {{ guestExcursionsCount }} {{ guestExcursionsCount === 1 ? 'Tour' : 'Touren'
            }}<span v-if="guestTracksCount > 0">
              · {{ guestTracksCount }} {{ guestTracksCount === 1 ? 'Track' : 'Tracks' }}</span
            >
          </p>
          <p v-else>Noch keine freigegebenen Orte</p>
        </DashboardTile>
      </div>
    </template>

    <template v-else>
      <TripBoardWidget v-if="trip" :data="tripBoardData" />

      <CollapseTransition>
        <div v-if="isCustomizing" class="customize-bar-sticky">
          <div class="customize-bar-inner">
            <Card
              variant="elevated"
              class="customize-bar"
              role="region"
              aria-label="Dashboard anpassen"
            >
              <div class="customize-bar__header">
                <div class="customize-bar__info">
                  <strong>Dashboard anpassen</strong>
                  <span class="customize-bar__hint">
                    Kacheln ziehen oder mit Pfeiltasten sortieren · − blendet aus · Esc beendet
                  </span>
                </div>
                <div class="customize-bar__actions">
                  <Button
                    variant="secondary"
                    size="sm"
                    :icon="ACTION_ICONS.restore"
                    :disabled="isDashboardDefault"
                    @click="handleResetDashboard"
                  >
                    Zurücksetzen
                  </Button>
                  <Button
                    ref="doneButtonRef"
                    variant="primary"
                    size="sm"
                    :icon="ACTION_ICONS.check"
                    @click="stopCustomizing"
                  >
                    Fertig
                  </Button>
                </div>
              </div>

              <CollapseTransition>
                <div
                  v-if="hiddenRestoreItems.length > 0"
                  class="customize-bar__add-wrap"
                  role="region"
                  aria-label="Ausgeblendete Elemente hinzufügen"
                >
                  <div class="customize-bar__add-section">
                    <span class="customize-bar__add-label">Hinzufügen:</span>
                    <AnimatedList tag="div" class="customize-bar__chips" :animate-height="false">
                      <Button
                        v-for="item in hiddenRestoreItems"
                        :key="item.key"
                        variant="secondary"
                        size="xs"
                        shape="pill"
                        class="customize-add-chip"
                        @click="restoreHiddenItem(item)"
                      >
                        <AppIcon
                          :icon="ACTION_ICONS.add"
                          :size="13"
                          group="actions"
                          class="customize-add-chip__plus"
                        />
                        <AppIcon
                          :icon="item.icon"
                          :size="15"
                          :group="item.iconGroup"
                          :color="item.color"
                        />
                        <span>{{ item.label }}</span>
                      </Button>
                    </AnimatedList>
                  </div>
                </div>
              </CollapseTransition>
            </Card>
          </div>
        </div>
      </CollapseTransition>

      <Card
        v-if="!isCustomizing && !dashboardConfig.weatherVisible && visibleTileKeys.length === 0"
        class="guest-empty-card"
      >
        <EmptyState tag="div" class="guest-empty-state">
          <AppIcon :icon="ACTION_ICONS.filterSettings" :size="28" group="actions" />
          <strong>Alle Dashboard-Kacheln sind ausgeblendet</strong>
          <p>Du kannst das Wetter-Widget und deine Kacheln jederzeit wieder einblenden.</p>
          <Button variant="primary" size="sm" @click="enterCustomizing(false)">
            Dashboard anpassen
          </Button>
        </EmptyState>
      </Card>

      <div v-else class="cards-grid-wrap">
        <Transition name="drop-slot-fade">
          <div
            v-if="dropSlot"
            class="dashboard-drop-indicator"
            :class="{ 'is-settling': isDropping }"
            :style="{
              transform: `translate3d(${dropSlot.left}px, ${dropSlot.top}px, 0)`,
              width: `${dropSlot.width}px`,
              height: `${dropSlot.height}px`,
            }"
            aria-hidden="true"
          >
            <span class="dashboard-drop-indicator__badge">
              <AppIcon :icon="ACTION_ICONS.dragHandle" :size="15" group="actions" />
              Hier ablegen
            </span>
          </div>
        </Transition>

        <AnimatedList
          ref="cardsGridRef"
          tag="div"
          class="grid cards"
          :name="isDragTransitionSuspended ? 'dashboard-drag-none' : 'list'"
          :animate-height="!isDragTransitionSuspended"
          :class="{
            'animate-cascade-children': !isCustomizing && !hasEnteredCustomize,
            'is-customizing': isCustomizing,
            'is-dragging-grid': Boolean(activeDrag),
            'is-committing-drop': isCommittingDrop,
          }"
        >
          <div
            v-if="trip && dashboardConfig.weatherVisible"
            key="__weather__"
            class="weather-grid-slot"
            :class="{ 'is-compact': effectiveWeatherSpan === 'compact' }"
            :style="weatherSlotStyle"
          >
            <DashboardWeatherCard
              :trip="trip"
              :is-trip-over="isTripOver"
              in-grid
              :customizing="isCustomizing"
              :weather-width="dashboardConfig.weatherWidth"
              @forecast-days-change="(count) => (weatherForecastDayCount = count)"
              @update:weather-width="dashboardConfig.setWeatherWidth"
              @hide="hideWeatherWidget"
            />
          </div>

          <DashboardTile
            v-for="key in visibleTileKeys"
            :key="key"
            v-bind="tileCustomizeProps(key)"
            :to="getTileTo(key)"
            :color="TILE_META[key]?.color ?? WIDGET_COLORS.get('notes')!"
            :icon="TILE_META[key]?.icon ?? SECTION_ICON_DEFS.notes"
            :title="TILE_META[key]?.title ?? key"
            @click="onTileClick(key)"
            @hide="hideTile(key)"
            @tile-pointerdown="onTilePointerDown(key, $event)"
            @tile-keydown="onTileKeyDown(key, $event)"
          >
            <template v-if="key === 'calendar'">
              <DashboardCalendarPreview :upcoming="upcomingEntries" />
              <p v-if="upcomingEntries.length">
                {{ upcomingEntries.length }}
                {{ upcomingEntries.length === 1 ? 'anstehender Termin' : 'anstehende Termine' }}
                · nächster {{ formatDate(upcomingEntries[0].date) }}
              </p>
              <p v-else>Noch nichts geplant</p>
            </template>

            <template v-else-if="key === 'packing'">
              <DashboardSuitcasePreview
                :members="memberPackingLists"
                :packed="packingTotal.checked"
                :total="packingTotal.total"
              />
              <BudgetMeter
                label="Gepackt"
                format="count"
                :spent="packingTotal.checked"
                :target="packingTotal.total"
                :color="WIDGET_COLORS.get('packing')!"
              />
            </template>

            <template v-else-if="key === 'budget'">
              <DashboardBudgetPreview
                :spent="budgetStore.totalSpent"
                :target="budgetStore.grandTotal"
              />
              <BudgetMeter :spent="budgetStore.totalSpent" :target="budgetStore.grandTotal" />
            </template>

            <template v-else-if="key === 'shopping'">
              <DashboardShoppingPreview
                :items="shopping"
                :checked="shoppingProgress.checked"
                :total="shoppingProgress.total"
              />
              <BudgetMeter
                label="Gekauft"
                format="count"
                :spent="shoppingProgress.checked"
                :target="shoppingProgress.total"
                :color="WIDGET_COLORS.get('shopping')!"
              />
            </template>

            <template v-else-if="key === 'todo'">
              <DashboardTodoPreview
                :todos="todos"
                :done="todoProgress.done"
                :total="todoProgress.total"
              />
              <BudgetMeter
                label="Erledigt"
                format="count"
                :spent="todoProgress.done"
                :target="todoProgress.total"
                :color="WIDGET_COLORS.get('todo')!"
              />
            </template>

            <template v-else-if="key === 'excursions'">
              <DashboardMapPreview
                :spots-count="spotsStore.spots.length"
                :excursions-count="excursionsStore.excursions.length"
                :tracks-count="tracksStore.tracks.length"
              />
              <p
                v-if="
                  spotsStore.spots.length ||
                  excursionsStore.excursions.length ||
                  tracksStore.tracks.length
                "
              >
                {{ spotsStore.spots.length }}
                {{ spotsStore.spots.length === 1 ? 'Spot' : 'Spots' }} ·
                {{ excursionsStore.excursions.length }}
                {{ excursionsStore.excursions.length === 1 ? 'Tour' : 'Touren'
                }}<span v-if="tracksStore.tracks.length > 0">
                  · {{ tracksStore.tracks.length }}
                  {{ tracksStore.tracks.length === 1 ? 'Track' : 'Tracks' }}</span
                >
              </p>
              <p v-else>Noch keine Spots oder Touren</p>
            </template>

            <template v-else-if="key === 'travel'">
              <DashboardTravelPreview :next-item="nextTravelItem" :count="travelItems.length" />
              <p v-if="nextTravelItem">
                {{ formatDate(nextTravelItem.date!) }} — {{ nextTravelItem.title }}
              </p>
              <p v-else-if="travelItems.length">
                {{ travelItems.length }} {{ travelItems.length === 1 ? 'Eintrag' : 'Einträge' }}
              </p>
              <p v-else>Noch nichts eingetragen</p>
            </template>

            <template v-else-if="key === 'accommodation'">
              <DashboardAccommodationPreview :accommodation="currentOrNextAccommodation" />
              <p v-if="currentOrNextAccommodation">
                {{ currentOrNextAccommodation.title
                }}<span v-if="currentOrNextAccommodation.start_date">
                  · {{ formatDate(currentOrNextAccommodation.start_date) }}</span
                >
              </p>
              <p v-else-if="accommodations.length">
                {{ accommodations.length }}
                {{ accommodations.length === 1 ? 'Eintrag' : 'Einträge' }}
              </p>
              <p v-else>Noch nichts eingetragen</p>
            </template>

            <template v-else-if="key === 'diary'">
              <DashboardDiaryPreview :entries="diaryEntries" :latest-entry="latestDiaryEntry" />
              <p v-if="diaryEntries.length">
                {{ diaryEntries.length }} {{ diaryEntries.length === 1 ? 'Eintrag' : 'Einträge'
                }}<span v-if="latestDiaryEntry">
                  · zuletzt {{ formatDate(latestDiaryEntry.date) }}</span
                >
              </p>
              <p v-else>Noch nichts geschrieben</p>
            </template>

            <template v-else-if="key === 'photos'">
              <DashboardPhotosPreview :photos="photosStore.photos" />
              <p v-if="photosStore.photos.length">
                {{ photosStore.photos.length }}
                {{ photosStore.photos.length === 1 ? 'Foto' : 'Fotos'
                }}<span v-if="newPhotosFromOthersCount > 0">
                  · {{ newPhotosFromOthersCount }} neu von anderen</span
                >
              </p>
              <p v-else>Noch keine Fotos hochgeladen</p>
            </template>

            <template v-else-if="key === 'notes'">
              <DashboardNotesPreview :notes="notes" />
              <p v-if="notes.length">
                {{ notes.length }} {{ notes.length === 1 ? 'Notiz' : 'Notizen' }}
              </p>
              <p v-else>Noch nichts notiert</p>
            </template>

            <template v-else-if="key === 'securityCheck'">
              <DashboardSecurityPreview :destination="trip?.destination" />
              <p>Der Reisotor scannt eure Reiseregion 🤖🔍</p>
            </template>

            <template v-else-if="key === 'trash'">
              <DashboardTrashPreview :count="trashCount" />
              <p v-if="trashCount > 0">
                {{ trashCount }} gelöschte{{ trashCount === 1 ? 's Objekt' : ' Objekte' }}
              </p>
              <p v-else>Der Papierkorb ist leer</p>
            </template>
          </DashboardTile>
        </AnimatedList>
      </div>

      <span class="sr-only" aria-live="polite" aria-atomic="true">{{ liveAnnouncement }}</span>
    </template>
  </div>
  <ViewLoadingState v-else />
</template>

<style lang="scss" scoped>
.cards {
  grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr));
  grid-auto-flow: dense;
  padding-top: 22px;
  /* Zeilenabstand größer als der globale .grid-Standard (--space-lg, 16px): .tile-icon ragt
     über den oberen Rand seiner eigenen Kachel hinaus (44px Kreis-Icon, 22px halb über die Kachel)
     - bei nur 16px Zeilenabstand überdeckt es damit die Kachel der Zeile darüber.
     --space-2xl lässt dafür ausreichend Luft; Spaltenabstand bleibt beim Standardwert --space-lg. */
  row-gap: var(--space-2xl);
  column-gap: var(--space-lg);
}

.cards-grid-wrap {
  position: relative;
}

.dashboard-drop-indicator {
  position: absolute;
  top: 0;
  left: 0;
  z-index: var(--z-canvas);
  pointer-events: none;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: calc(var(--radius-md) * var(--squircle-factor, 1));
  corner-shape: squircle;
  border: 2px dashed var(--color-primary);
  background: color-mix(in srgb, var(--color-primary-tint) 65%, transparent);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-primary) 20%, transparent);
  transition:
    transform 0.28s cubic-bezier(0.22, 1, 0.36, 1),
    width 0.28s cubic-bezier(0.22, 1, 0.36, 1),
    height 0.28s cubic-bezier(0.22, 1, 0.36, 1),
    opacity 0.18s ease;
}

.dashboard-drop-indicator.is-settling {
  opacity: 0;
}

.drop-slot-fade-enter-active,
.drop-slot-fade-leave-active {
  transition: opacity 0.18s ease;
}

.drop-slot-fade-enter-from,
.drop-slot-fade-leave-to {
  opacity: 0;
}

.dashboard-drop-indicator__badge {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
  padding: var(--space-xs) var(--space-md);
  border-radius: var(--radius-pill);
  background: var(--color-surface);
  color: var(--color-primary-dark);
  border: 1px solid color-mix(in srgb, var(--color-primary) 35%, var(--color-border));
  box-shadow: var(--shadow-xs);
  font-size: var(--font-size-xs);
  font-weight: 600;
}

.cards.is-dragging-grid {
  user-select: none;
  -webkit-user-select: none;
  cursor: grabbing;
}

.cards > :deep(.dashboard-drag-none-move) {
  transition: none !important;
}

.cards.is-committing-drop > :deep(.tile) {
  transition: none !important;
}

.weather-grid-slot {
  min-width: 0;
  align-self: stretch;
}

.customize-bar-sticky {
  position: sticky;
  top: calc(var(--app-header-height, 56px) + var(--navbar-offset, 0px) + var(--space-sm));
  z-index: var(--z-sticky);
}

.customize-bar-inner {
  padding-bottom: var(--space-md);
}

.customize-bar {
  --card-padding: var(--space-md);
  padding: var(--card-padding);
  border-color: color-mix(in srgb, var(--color-primary) 45%, var(--color-border));
}

.customize-bar__header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-sm);
}

.customize-bar__info {
  display: flex;
  flex-direction: column;
  gap: var(--space-2xs);
  min-width: 0;
}

.customize-bar__info strong {
  color: var(--color-primary-dark);
  font-size: var(--font-size-sm);
}

.customize-bar__hint {
  color: var(--color-text-muted);
  font-size: var(--font-size-xs);
}

.customize-bar__actions {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  flex-shrink: 0;
}

.customize-bar__add-wrap {
  min-width: 0;
}

.customize-bar__add-section {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-xs);
  margin-top: var(--space-md);
  padding-top: var(--space-md);
  @include divider-engraved('top');
}

.customize-bar__add-label {
  font-size: var(--font-size-xs);
  font-weight: 600;
  color: var(--color-text-muted);
  margin-right: var(--space-2xs);
}

.customize-bar__chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-xs);
}

.customize-add-chip__plus {
  opacity: 0.7;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

@include container-app-main-down('mobile') {
  .customize-bar__actions {
    width: 100%;
    justify-content: flex-end;
  }
}

@media (prefers-reduced-motion: reduce) {
  .dashboard-drop-indicator {
    transition: none;
  }
}

.guest-empty-card {
  margin-top: var(--space-lg);
}

.guest-empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-6) var(--space-4);
}

.guest-empty-state strong {
  color: var(--color-text);
  font-size: var(--font-size-md);
}

.guest-empty-state p {
  margin: 0;
  max-width: 42ch;
  font-size: var(--font-size-sm);
}
</style>
