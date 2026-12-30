<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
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

import { useTripCountdown } from '../composables/useTripCountdown';
import { useDashboardData } from '../composables/useDashboardData';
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

const cardsGridRef = ref<HTMLElement | null>(null);
const doneButtonRef = ref<InstanceType<typeof Button> | null>(null);
const doneButtonEl = computed<HTMLElement | null>(() => {
  const el = doneButtonRef.value?.$el;
  return el instanceof HTMLElement ? el : null;
});

const isGuestViewRef = computed(() => tripStore.isGuestView);

const {
  isCustomizing,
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
  isDropTargetTile,
} = useDashboardCustomize({
  gridEl: cardsGridRef,
  isGuestView: isGuestViewRef,
  doneButtonEl,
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
  const el = cardsGridRef.value;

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
  cardsGridRef,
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

const hiddenRestoreItems = computed(() => {
  const items: Array<{
    key: string;
    label: string;
    icon: (typeof ACTION_ICONS)['sun'];
    isWeather?: boolean;
  }> = [];

  if (trip.value && !dashboardConfig.weatherVisible) {
    items.push({
      key: '__weather__',
      label: 'Wetter',
      icon: ACTION_ICONS.sun,
      isWeather: true,
    });
  }

  for (const entry of dashboardConfig.entries) {
    if (entry.visible) {
      continue;
    }

    const def = DASHBOARD_TILES.find((tile) => tile.key === entry.key);

    if (def) {
      items.push({
        key: def.key,
        label: def.label,
        icon: def.icon,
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
    dropTarget: isDropTargetTile(key),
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
      <Card
        v-if="isCustomizing"
        variant="elevated"
        class="customize-toolbar"
        role="region"
        aria-label="Dashboard anpassen"
      >
        <div class="customize-toolbar__info">
          <strong>Dashboard anpassen</strong>
          <span class="customize-toolbar__hint">
            Kacheln ziehen oder mit Pfeiltasten sortieren · − blendet aus · Esc beendet
          </span>
        </div>
        <div class="customize-toolbar__actions">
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
      </Card>

      <div
        v-if="isCustomizing && hiddenRestoreItems.length > 0"
        class="customize-add-bar"
        role="region"
        aria-label="Ausgeblendete Elemente hinzufügen"
      >
        <span class="customize-add-bar__label">Hinzufügen:</span>
        <div class="customize-add-bar__chips">
          <Button
            v-for="item in hiddenRestoreItems"
            :key="item.key"
            variant="secondary"
            size="xs"
            shape="pill"
            :icon="ACTION_ICONS.add"
            class="customize-add-chip"
            @click="restoreHiddenItem(item)"
          >
            {{ item.label }}
          </Button>
        </div>
      </div>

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

      <div
        v-else
        ref="cardsGridRef"
        class="grid cards"
        :class="{
          'animate-cascade-children': !isCustomizing,
          'is-customizing': isCustomizing,
        }"
      >
        <div
          v-if="trip && dashboardConfig.weatherVisible"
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

        <template v-for="key in visibleTileKeys" :key="key">
          <!-- Kalender: Desktop-Schublade bzw. Mobil-Seite /calendar (siehe drawers.openCalendar()),
               kein eigener router-link nötig, da die Kachel je nach Breite unterschiedlich navigieren muss -->
          <DashboardTile
            v-if="key === 'calendar'"
            v-bind="tileCustomizeProps(key)"
            :color="WIDGET_COLORS.get('schedule')!"
            :icon="SECTION_ICON_DEFS.calendar"
            title="Kalender"
            @click="drawers.openCalendar()"
            @hide="hideTile(key)"
            @tile-pointerdown="onTilePointerDown(key, $event)"
            @tile-keydown="onTileKeyDown(key, $event)"
          >
            <DashboardCalendarPreview :upcoming="upcomingEntries" />
            <p v-if="upcomingEntries.length">
              {{ upcomingEntries.length }}
              {{ upcomingEntries.length === 1 ? 'anstehender Termin' : 'anstehende Termine' }}
              · nächster {{ formatDate(upcomingEntries[0].date) }}
            </p>
            <p v-else>Noch nichts geplant</p>
          </DashboardTile>

          <!-- Packliste (zusammengefasst) -->
          <DashboardTile
            v-else-if="key === 'packing'"
            v-bind="tileCustomizeProps(key)"
            :to="`/trip/${tripId}/listen?tab=packing`"
            :color="WIDGET_COLORS.get('packing')!"
            :icon="SECTION_ICON_DEFS.packing"
            title="Packliste"
            @hide="hideTile(key)"
            @tile-pointerdown="onTilePointerDown(key, $event)"
            @tile-keydown="onTileKeyDown(key, $event)"
          >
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
          </DashboardTile>

          <!-- Budget -->
          <DashboardTile
            v-else-if="key === 'budget'"
            v-bind="tileCustomizeProps(key)"
            :to="`/trip/${tripId}/budget`"
            :color="WIDGET_COLORS.get('budget')!"
            :icon="SECTION_ICON_DEFS.budget"
            title="Budget"
            @hide="hideTile(key)"
            @tile-pointerdown="onTilePointerDown(key, $event)"
            @tile-keydown="onTileKeyDown(key, $event)"
          >
            <DashboardBudgetPreview
              :spent="budgetStore.totalSpent"
              :target="budgetStore.grandTotal"
            />
            <BudgetMeter :spent="budgetStore.totalSpent" :target="budgetStore.grandTotal" />
          </DashboardTile>

          <!-- Einkaufsliste -->
          <DashboardTile
            v-else-if="key === 'shopping'"
            v-bind="tileCustomizeProps(key)"
            :to="`/trip/${tripId}/listen?tab=shopping`"
            :color="WIDGET_COLORS.get('shopping')!"
            :icon="SECTION_ICON_DEFS.shopping"
            title="Einkaufsliste"
            @hide="hideTile(key)"
            @tile-pointerdown="onTilePointerDown(key, $event)"
            @tile-keydown="onTileKeyDown(key, $event)"
          >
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
          </DashboardTile>

          <!-- ToDo -->
          <DashboardTile
            v-else-if="key === 'todo'"
            v-bind="tileCustomizeProps(key)"
            :to="`/trip/${tripId}/listen?tab=todo`"
            :color="WIDGET_COLORS.get('todo')!"
            :icon="SECTION_ICON_DEFS.todo"
            title="ToDo"
            @hide="hideTile(key)"
            @tile-pointerdown="onTilePointerDown(key, $event)"
            @tile-keydown="onTileKeyDown(key, $event)"
          >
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
          </DashboardTile>

          <!-- Karte & Touren -->
          <DashboardTile
            v-else-if="key === 'excursions'"
            v-bind="tileCustomizeProps(key)"
            :to="`/trip/${tripId}/excursions`"
            :color="EXCURSIONS_TILE_COLOR"
            :icon="SECTION_ICON_DEFS.excursions"
            title="Karte & Touren"
            @hide="hideTile(key)"
            @tile-pointerdown="onTilePointerDown(key, $event)"
            @tile-keydown="onTileKeyDown(key, $event)"
          >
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
              {{ spotsStore.spots.length }} {{ spotsStore.spots.length === 1 ? 'Spot' : 'Spots' }} ·
              {{ excursionsStore.excursions.length }}
              {{ excursionsStore.excursions.length === 1 ? 'Tour' : 'Touren'
              }}<span v-if="tracksStore.tracks.length > 0">
                · {{ tracksStore.tracks.length }}
                {{ tracksStore.tracks.length === 1 ? 'Track' : 'Tracks' }}</span
              >
            </p>
            <p v-else>Noch keine Spots oder Touren</p>
          </DashboardTile>

          <!-- Reise (Fahrten/Flüge) -->
          <DashboardTile
            v-else-if="key === 'travel'"
            v-bind="tileCustomizeProps(key)"
            :to="`/trip/${tripId}/excursions?group=tours&tourRole=arrival,departure,onward`"
            :color="WIDGET_COLORS.get('travel')!"
            :icon="SECTION_ICON_DEFS.travel"
            title="Reise"
            @hide="hideTile(key)"
            @tile-pointerdown="onTilePointerDown(key, $event)"
            @tile-keydown="onTileKeyDown(key, $event)"
          >
            <DashboardTravelPreview :next-item="nextTravelItem" :count="travelItems.length" />
            <p v-if="nextTravelItem">
              {{ formatDate(nextTravelItem.date!) }} — {{ nextTravelItem.title }}
            </p>
            <p v-else-if="travelItems.length">
              {{ travelItems.length }} {{ travelItems.length === 1 ? 'Eintrag' : 'Einträge' }}
            </p>
            <p v-else>Noch nichts eingetragen</p>
          </DashboardTile>

          <!-- Unterkunft -->
          <DashboardTile
            v-else-if="key === 'accommodation'"
            v-bind="tileCustomizeProps(key)"
            :to="{
              path: `/trip/${tripId}/excursions`,
              query: { category: 'Unterkunft' },
              hash: currentOrNextAccommodation
                ? `#spot-${currentOrNextAccommodation.id}`
                : undefined,
            }"
            :color="WIDGET_COLORS.get('accommodation')!"
            :icon="ACCOMMODATION_ICON"
            title="Unterkunft"
            @hide="hideTile(key)"
            @tile-pointerdown="onTilePointerDown(key, $event)"
            @tile-keydown="onTileKeyDown(key, $event)"
          >
            <DashboardAccommodationPreview :accommodation="currentOrNextAccommodation" />
            <p v-if="currentOrNextAccommodation">
              {{ currentOrNextAccommodation.title
              }}<span v-if="currentOrNextAccommodation.start_date">
                · {{ formatDate(currentOrNextAccommodation.start_date) }}</span
              >
            </p>
            <p v-else-if="accommodations.length">
              {{ accommodations.length }} {{ accommodations.length === 1 ? 'Eintrag' : 'Einträge' }}
            </p>
            <p v-else>Noch nichts eingetragen</p>
          </DashboardTile>

          <!-- Tagebuch -->
          <DashboardTile
            v-else-if="key === 'diary'"
            v-bind="tileCustomizeProps(key)"
            :to="`/trip/${tripId}/diary`"
            :color="WIDGET_COLORS.get('diary')!"
            :icon="SECTION_ICON_DEFS.diary"
            title="Tagebuch"
            @hide="hideTile(key)"
            @tile-pointerdown="onTilePointerDown(key, $event)"
            @tile-keydown="onTileKeyDown(key, $event)"
          >
            <DashboardDiaryPreview :entries="diaryEntries" :latest-entry="latestDiaryEntry" />
            <p v-if="diaryEntries.length">
              {{ diaryEntries.length }} {{ diaryEntries.length === 1 ? 'Eintrag' : 'Einträge'
              }}<span v-if="latestDiaryEntry">
                · zuletzt {{ formatDate(latestDiaryEntry.date) }}</span
              >
            </p>
            <p v-else>Noch nichts geschrieben</p>
          </DashboardTile>

          <!-- Fotos -->
          <DashboardTile
            v-else-if="key === 'photos'"
            v-bind="tileCustomizeProps(key)"
            :to="`/trip/${tripId}/photos`"
            :color="PHOTOS_TILE_COLOR"
            :icon="SECTION_ICON_DEFS.photos"
            title="Fotos"
            @hide="hideTile(key)"
            @tile-pointerdown="onTilePointerDown(key, $event)"
            @tile-keydown="onTileKeyDown(key, $event)"
          >
            <DashboardPhotosPreview :photos="photosStore.photos" />
            <p v-if="photosStore.photos.length">
              {{ photosStore.photos.length }}
              {{ photosStore.photos.length === 1 ? 'Foto' : 'Fotos'
              }}<span v-if="newPhotosFromOthersCount > 0">
                · {{ newPhotosFromOthersCount }} neu von anderen</span
              >
            </p>
            <p v-else>Noch keine Fotos hochgeladen</p>
          </DashboardTile>

          <!-- Notizen -->
          <DashboardTile
            v-else-if="key === 'notes'"
            v-bind="tileCustomizeProps(key)"
            :to="`/trip/${tripId}/notes`"
            :color="WIDGET_COLORS.get('notes')!"
            :icon="SECTION_ICON_DEFS.notes"
            title="Notizen"
            @hide="hideTile(key)"
            @tile-pointerdown="onTilePointerDown(key, $event)"
            @tile-keydown="onTileKeyDown(key, $event)"
          >
            <DashboardNotesPreview :notes="notes" />
            <p v-if="notes.length">
              {{ notes.length }} {{ notes.length === 1 ? 'Notiz' : 'Notizen' }}
            </p>
            <p v-else>Noch nichts notiert</p>
          </DashboardTile>

          <!-- Sicherheits-Check -->
          <DashboardTile
            v-else-if="key === 'securityCheck'"
            v-bind="tileCustomizeProps(key)"
            to="/security-check"
            :color="SECURITY_TILE_COLOR"
            :icon="SECURITY_CHECK_ICON"
            title="Sicherheits-Check"
            @hide="hideTile(key)"
            @tile-pointerdown="onTilePointerDown(key, $event)"
            @tile-keydown="onTileKeyDown(key, $event)"
          >
            <DashboardSecurityPreview :destination="trip?.destination" />
            <p>Der Reisotor scannt eure Reiseregion 🤖🔍</p>
          </DashboardTile>

          <!-- Papierkorb -->
          <DashboardTile
            v-else-if="key === 'trash'"
            v-bind="tileCustomizeProps(key)"
            :to="`/trip/${tripId}/trash`"
            :color="TRASH_TILE_COLOR"
            :icon="ACTION_ICONS.delete"
            title="Papierkorb"
            @hide="hideTile(key)"
            @tile-pointerdown="onTilePointerDown(key, $event)"
            @tile-keydown="onTileKeyDown(key, $event)"
          >
            <DashboardTrashPreview :count="trashCount" />
            <p v-if="trashCount > 0">
              {{ trashCount }} gelöschte{{ trashCount === 1 ? 's Objekt' : ' Objekte' }}
            </p>
            <p v-else>Der Papierkorb ist leer</p>
          </DashboardTile>
        </template>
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

.weather-grid-slot {
  min-width: 0;
  align-self: stretch;
}

.customize-toolbar {
  position: sticky;
  top: calc(var(--app-header-height, 56px) + var(--navbar-offset, 0px) + var(--space-sm));
  z-index: var(--z-sticky);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-sm);
  margin-bottom: var(--space-md);
  --card-padding: var(--space-sm) var(--space-md);
  padding: var(--space-sm) var(--space-md);
  border-color: color-mix(in srgb, var(--color-primary) 45%, var(--color-border));
}

.customize-toolbar__info {
  display: flex;
  flex-direction: column;
  gap: var(--space-2xs);
  min-width: 0;
}

.customize-toolbar__info strong {
  color: var(--color-primary-dark);
  font-size: var(--font-size-sm);
}

.customize-toolbar__hint {
  color: var(--color-text-muted);
  font-size: var(--font-size-xs);
}

.customize-toolbar__actions {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  flex-shrink: 0;
}

.customize-add-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-xs);
  margin-bottom: var(--space-md);
  padding: var(--space-xs) var(--space-sm);
  @include concentric-parent($radius: var(--radius-md), $inset: var(--space-sm));
  background: color-mix(in srgb, var(--color-surface) 80%, var(--color-primary-tint));
  border: 1px dashed var(--color-border-strong);
}

.customize-add-bar__label {
  font-size: var(--font-size-xs);
  font-weight: 600;
  color: var(--color-text-muted);
  margin-right: var(--space-2xs);
}

.customize-add-bar__chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-xs);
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
  .customize-toolbar__actions {
    width: 100%;
    justify-content: flex-end;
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
