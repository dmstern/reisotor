<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type { CalendarEntry } from '../api/types';
import { useTripStore } from '../stores/trip';
import { useDrawersStore } from '../stores/drawers';
import { toLocalDateString } from '../utils/dateFormat';
import Card from '../components/primitives/Card.vue';
import Button from '../components/primitives/Button.vue';
import AppIcon from '../components/AppIcon.vue';
import { ACTION_ICONS } from '../utils/actionIcons';
import CalendarWeek, { type CalendarNavigateKey } from '../components/CalendarWeek.vue';
import ViewLoadingState from '../components/ViewLoadingState.vue';
import ScheduleToolbar from '../components/ScheduleToolbar.vue';
import ScheduleDayDetail from '../components/ScheduleDayDetail.vue';
import ScheduleAddModal from '../components/ScheduleAddModal.vue';
import ScheduleEditModal from '../components/ScheduleEditModal.vue';
import ScheduleDetailModal from '../components/ScheduleDetailModal.vue';
import { useCalendarData } from '../composables/useCalendarData';
import { usePendingSchedule } from '../composables/usePendingSchedule';
import { useCalendarNavigation } from '../composables/useCalendarNavigation';
import { useScheduleItemForm } from '../composables/useScheduleItemForm';
import { useScheduleItemDetail } from '../composables/useScheduleItemDetail';

// Auf Desktop weiterhin eigenständig gemountete Schublade (App.vue, linker Platz). Auf Mobil
// dagegen dieselbe Komponente als eigenständige Seite (Route /calendar, siehe router/index.ts)
// statt in einer kaum bedienbaren Schublade – standalone (per Route-Prop gesetzt) reserviert dafür
// wie jede andere Seite unten Platz für eine unten fixierte mobile NavBar (siehe .page-Pendant in
// style.css; im Schubladen-Kontext übernimmt das stattdessen Drawer.vue's eigenes Scroll-Panel).
const props = defineProps<{ standalone?: boolean }>();
const router = useRouter();
const route = useRoute();
const tripStore = useTripStore();
const drawers = useDrawersStore();

// 1. Kalender-Daten & Synchronisation
const {
  trip,
  loading,
  allEntries,
  accommodationsForDate,
  weatherEntriesFor,
  entriesForDate,
  entryDone,
  toggleTodoDone,
  initCalendarData,
} = useCalendarData();

// 2. Einplanen-Workflow
const { pendingScheduleLabel, finishPendingSchedule, cancelPendingSchedule } = usePendingSchedule({
  standalone: props.standalone,
});

// 3. Kalenderraster-Navigation & Datumsauswahl
const {
  granularity,
  selectedDate,
  canGoPrev,
  canGoNext,
  prevPageLabel,
  nextPageLabel,
  visibleRangeLabel,
  prevPage,
  nextPage,
  isTodayActive,
  isTripActive,
  jumpToToday,
  goToTripDates,
  goToDate,
  jumpToDate,
  weekdayHeaders,
  slideDirection,
  calendarTransitionName,
  calendarPageKey,
  visibleWeeks,
  selectDay,
  initNavigation,
  formatDay,
  isToday,
  isTripDate,
} = useCalendarNavigation({
  trip,
  entriesForDate,
  accommodationsForDate,
  weatherEntriesFor,
});

const weeksViewportRef = ref<HTMLElement | null>(null);
const focusedDate = ref<string | null>(null);

const visibleDays = computed(() => visibleWeeks.value.flat());

const tabbableDate = computed<string | null>(() => {
  const days = visibleDays.value;

  if (days.length === 0) {
    return null;
  }

  if (focusedDate.value && days.some((day) => day.date === focusedDate.value)) {
    return focusedDate.value;
  }

  if (selectedDate.value && days.some((day) => day.date === selectedDate.value)) {
    return selectedDate.value;
  }

  const today = toLocalDateString(new Date());

  if (days.some((day) => day.date === today)) {
    return today;
  }

  const firstCurrentMonth = days.find((day) => !day.otherMonth);
  return firstCurrentMonth?.date ?? days[0]?.date ?? null;
});

watch(selectedDate, (next) => {
  if (next) {
    focusedDate.value = next;
  }
});

function addDaysLocal(isoDate: string, deltaDays: number): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  return toLocalDateString(new Date(year, month - 1, day + deltaDays));
}

function resolvePageBoundaryTarget(date: string, key: 'Home' | 'End'): string {
  const week = visibleWeeks.value.find((w) => w.some((day) => day.date === date));

  if (!week || week.length === 0) {
    return date;
  }

  return key === 'Home' ? week[0].date : week[week.length - 1].date;
}

function resolveDayDeltaTarget(date: string, key: CalendarNavigateKey): string | null {
  const DAYS_PER_WEEK = 7;
  const deltaByKey: Partial<Record<CalendarNavigateKey, number>> = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowUp: -DAYS_PER_WEEK,
    ArrowDown: DAYS_PER_WEEK,
  };
  const delta = deltaByKey[key];

  if (delta !== undefined) {
    return addDaysLocal(date, delta);
  }

  if (key === 'Home' || key === 'End') {
    return resolvePageBoundaryTarget(date, key);
  }

  return null;
}

async function handleDayNavigate(payload: { date: string; key: CalendarNavigateKey }) {
  const { date, key } = payload;
  let targetIso: string | null = null;

  if (key === 'PageUp' || key === 'PageDown') {
    if (key === 'PageUp') {
      prevPage();
    } else {
      nextPage();
    }

    await nextTick();
    const firstCurrent = visibleDays.value.find((day) => !day.otherMonth);
    targetIso = firstCurrent?.date ?? visibleDays.value[0]?.date ?? null;
  } else {
    targetIso = resolveDayDeltaTarget(date, key);
  }

  if (!targetIso) {
    return;
  }

  if (!visibleDays.value.some((day) => day.date === targetIso)) {
    slideDirection.value = targetIso > date ? 'next' : 'prev';
    goToDate(targetIso);
  }

  focusedDate.value = targetIso;
  await nextTick();
  weeksViewportRef.value
    ?.querySelector<HTMLElement>(
      `.calendar-weeks-page[data-page-key="${calendarPageKey.value}"] .day[data-date="${targetIso}"]`
    )
    ?.focus();
}

function handleDaySelect(date: string) {
  focusedDate.value = date;
  selectDay(date);
  const pending = drawers.pendingSchedule;

  if (!pending) {
    return;
  }

  void finishPendingSchedule(pending, date);
}

// 4. Formular für neue/bearbeitete Termine
const scheduleItemForm = useScheduleItemForm({ selectedDate });
const { showAddForm, editingItem, openAddForm, closeEditForm, startEdit } = scheduleItemForm;

// 5. Detail-Ansicht für Termine
const scheduleItemDetail = useScheduleItemDetail({
  allEntries,
  weatherEntriesFor,
  onStartEdit: startEdit,
});
const { viewingItem, openAccommodationSpot } = scheduleItemDetail;

// Tages-Detailberechnungen
const dayEntries = computed(() => (selectedDate.value ? entriesForDate(selectedDate.value) : []));
const dayAccommodations = computed(() =>
  selectedDate.value ? accommodationsForDate(selectedDate.value) : []
);
const selectedDateWeatherEntries = computed(() =>
  selectedDate.value ? weatherEntriesFor(selectedDate.value) : []
);

function showDayOnMap() {
  if (!selectedDate.value) {
    return;
  }

  drawers.focusMapOnDate(selectedDate.value);
  drawers.restoreMaximized();
}

function jumpToTrip() {
  tripStore.requestEditTrip();
}

function openEntry(entry: CalendarEntry) {
  const tripPrefix = tripStore.currentTripId ? `/trip/${tripStore.currentTripId}` : '';

  if (entry.kind === 'trip') {
    jumpToTrip();
  } else if (entry.kind === 'todo') {
    drawers.restoreMaximized();
    router.push(`${tripPrefix}/listen?tab=todo#todo-${entry.todoId}`);
  } else if ((entry.kind === 'travel' || entry.kind === 'excursion') && entry.ideaId != null) {
    drawers.openMapForExcursion(entry.ideaId);
    drawers.restoreMaximized();
    router.push({
      path: `${tripPrefix}/excursions/${entry.ideaId}`,
      query: { group: 'tours' },
    });
  } else if (entry.kind === 'spot' && entry.spotId != null) {
    drawers.openMapAt(`spot-${entry.spotId}`);
    drawers.restoreMaximized();
    router.push({
      path: `${tripPrefix}/excursions`,
      query: { group: 'spots' },
      hash: `#spot-${entry.spotId}`,
    });
  } else if (entry.kind === 'diary' && entry.diaryEntryId != null) {
    drawers.restoreMaximized();
    router.push({
      path: `${tripPrefix}/diary`,
      hash: `#entry-${entry.diaryEntryId}`,
    });
  } else if (entry.kind === 'schedule') {
    viewingItem.value = entry.scheduleItem;
  }
}

watch(
  () => drawers.calendarTargetDate,
  (targetDate) => {
    if (targetDate) {
      jumpToDate(targetDate);
      drawers.calendarTargetDate = null;
    }
  },
  { immediate: true }
);

watch(
  () => route.query.date,
  (queryDate) => {
    if (typeof queryDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(queryDate)) {
      jumpToDate(queryDate);
    }
  },
  { immediate: true }
);

onMounted(async () => {
  await initCalendarData();
  const queryDate =
    typeof route.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(route.query.date)
      ? route.query.date
      : null;
  const targetDate = drawers.calendarTargetDate || queryDate;

  if (targetDate) {
    jumpToDate(targetDate);
    drawers.calendarTargetDate = null;
  } else {
    initNavigation();
  }

  loading.value = false;
});
</script>

<template>
  <div class="calendar-drawer-content" :class="{ standalone, page: standalone }" v-if="!loading">
    <header class="calendar-header">
      <h1 v-if="standalone">Kalender</h1>
      <h2 v-else>Kalender</h2>
      <Button size="md" class="add-btn" @click="openAddForm">
        <AppIcon :icon="ACTION_ICONS.calendarPlus" :size="16" group="actions" /> Neu
      </Button>
    </header>

    <ScheduleToolbar
      :pending-schedule="drawers.pendingSchedule"
      :pending-schedule-label="pendingScheduleLabel"
      v-model:granularity="granularity"
      :can-go-prev="canGoPrev"
      :can-go-next="canGoNext"
      :prev-page-label="prevPageLabel"
      :next-page-label="nextPageLabel"
      :visible-range-label="visibleRangeLabel"
      :is-today-active="isTodayActive"
      :is-trip-active="isTripActive"
      :has-trip-start-date="!!trip?.start_date"
      @cancel-pending-schedule="cancelPendingSchedule"
      @prev-page="prevPage"
      @next-page="nextPage"
      @jump-to-today="jumpToToday"
      @go-to-trip-dates="goToTripDates"
    />

    <Card class="weeks">
      <div class="calendar-weekday-headers" aria-hidden="true">
        <span v-for="h in weekdayHeaders" :key="h" class="weekday-col-header">{{ h }}</span>
      </div>
      <div ref="weeksViewportRef" class="calendar-weeks-viewport">
        <Transition :name="calendarTransitionName">
          <div :key="calendarPageKey" :data-page-key="calendarPageKey" class="calendar-weeks-page">
            <CalendarWeek
              v-for="week in visibleWeeks"
              :key="week[0]?.date"
              :days="week"
              :selected-date="selectedDate"
              :tabbable-date="tabbableDate"
              :trip-start-date="trip?.start_date"
              :trip-end-date="trip?.end_date"
              @select="handleDaySelect"
              @navigate="handleDayNavigate"
            />
          </div>
        </Transition>
      </div>
    </Card>

    <ScheduleDayDetail
      v-if="selectedDate"
      :selected-date="selectedDate"
      :entries="dayEntries"
      :accommodations="dayAccommodations"
      :weather-entries="selectedDateWeatherEntries"
      :is-today="isToday(selectedDate)"
      :is-trip-date="isTripDate(selectedDate)"
      :format-day="formatDay(selectedDate)"
      :entry-done="entryDone"
      @show-on-map="showDayOnMap"
      @open-accommodation="openAccommodationSpot"
      @open-entry="openEntry"
      @toggle-todo-done="toggleTodoDone"
    />

    <ScheduleAddModal v-model="showAddForm" :form="scheduleItemForm" />

    <ScheduleEditModal :item="editingItem" :form="scheduleItemForm" @close="closeEditForm" />

    <ScheduleDetailModal
      :model-value="viewingItem !== null"
      :detail="scheduleItemDetail"
      @update:model-value="(v) => !v && (viewingItem = null)"
    />
  </div>
  <ViewLoadingState v-else />
</template>

<style lang="scss" scoped>
.calendar-drawer-content {
  container: schedule-view / inline-size;
  padding: var(--drawer-padding, var(--space-lg));
  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
  min-width: 0;
  transition: padding var(--duration-base) var(--ease-out-expo);
}

/* Als eigenständige Seite (Route /calendar) übernimmt kein Drawer-Panel mehr das Scrollen/die
   Höhenbegrenzung – braucht deshalb wie jede andere Seite unten Platz für eine unten fixierte
   mobile NavBar (siehe .page-Pendant in style.css, inkl. des zusätzlichen --space-4 dort für einen
   sichtbaren Mindestabstand, den --navbar-bottom-offset allein nicht liefert). */
.calendar-drawer-content.standalone {
  max-width: var(--page-max-width);
  margin: 0 auto;
  padding: var(--space-xl);
  padding-bottom: calc(var(--navbar-bottom-offset, 88px) + var(--space-xl));
  box-sizing: border-box;
}

@include container-app-main-down('mobile') {
  .calendar-drawer-content.standalone {
    padding-inline: var(--space-lg);
  }
}

.calendar-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-sm);
  flex-wrap: nowrap;
  min-width: 0;
}

.calendar-header h1,
.calendar-header h2 {
  margin: 0;
  min-width: 0;
  color: var(--color-primary-dark);
}

.calendar-header h2 {
  font-size: var(--font-size-lg);
}

.calendar-header .add-btn {
  flex-shrink: 0;
  white-space: nowrap;
}

.calendar-drawer-content:not(.standalone) .calendar-header {
  padding-right: calc(var(--control-height-md, 46px) * 2 + var(--space-sm));
}

@include container-down('schedule-view', 'mobile-compact') {
  .calendar-drawer-content:not(.standalone) .calendar-header {
    flex-wrap: wrap;
    gap: var(--space-sm) var(--space-xs);
    padding-right: calc(var(--control-height-md, 46px) * 2 + var(--space-xs) * 2);
  }

  .calendar-drawer-content:not(.standalone) .calendar-header h2 {
    display: flex;
    align-items: center;
    min-height: var(--control-height-md, 46px);
  }

  .calendar-drawer-content:not(.standalone) .calendar-header .add-btn {
    padding-inline: var(--space-md);
  }
}

.weeks {
  --card-padding: var(--space-xs);
  padding: var(--space-sm) 0 0;
  min-width: 0;
  transition:
    border-color 0.2s ease,
    box-shadow 0.2s ease;
}

/* Leucht-Effekt für den gesamten Kalender-Wochenbereich während des aktiven Einplanen-Modus */
:global(body.is-dragging-calendar .weeks) {
  border-color: color-mix(in srgb, var(--color-scheduled) 60%, transparent);
  box-shadow:
    0 0 0 2px color-mix(in srgb, var(--color-scheduled) 35%, transparent),
    0 6px 20px -2px color-mix(in srgb, var(--color-scheduled) 25%, transparent);
}

.calendar-weekday-headers {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: var(--space-xs);
  margin-bottom: var(--space-2xs);
  padding: 0 var(--space-xs);
  text-align: center;
}

.weekday-col-header {
  font-size: var(--font-size-xs);
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--color-text-muted);
  padding: var(--space-2xs) 0;
  line-height: var(--line-height-tight);
}

.calendar-weeks-viewport {
  position: relative;
  overflow: hidden;
  display: grid;
  grid-template-columns: 100%;
  padding: var(--space-xs);
  border-bottom-left-radius: inherit;
  border-bottom-right-radius: inherit;
  corner-shape: inherit;
}

.calendar-weeks-page {
  grid-area: 1 / 1;
  width: 100%;
  will-change: transform, opacity;
}

/* Blätter-Animation für den Kalender (Monat, Woche, 2 Wochen) */
.calendar-slide-next-enter-active,
.calendar-slide-next-leave-active,
.calendar-slide-prev-enter-active,
.calendar-slide-prev-leave-active {
  transition:
    transform 0.26s cubic-bezier(0.25, 1, 0.5, 1),
    opacity 0.22s ease;
}

.calendar-slide-next-leave-active,
.calendar-slide-prev-leave-active,
.calendar-slide-fade-leave-active {
  pointer-events: none;
}

.calendar-slide-next-enter-from {
  transform: translateX(100%);
  opacity: 0.2;
}

.calendar-slide-next-leave-to {
  transform: translateX(-100%);
  opacity: 0.2;
}

.calendar-slide-prev-enter-from {
  transform: translateX(-100%);
  opacity: 0.2;
}

.calendar-slide-prev-leave-to {
  transform: translateX(100%);
  opacity: 0.2;
}

.calendar-slide-fade-enter-active,
.calendar-slide-fade-leave-active {
  transition: opacity 0.2s ease;
}

.calendar-slide-fade-enter-from,
.calendar-slide-fade-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .calendar-drawer-content {
    transition: none;
  }

  .calendar-slide-next-enter-active,
  .calendar-slide-next-leave-active,
  .calendar-slide-prev-enter-active,
  .calendar-slide-prev-leave-active,
  .calendar-slide-fade-enter-active,
  .calendar-slide-fade-leave-active {
    transition: none !important;
    transform: none !important;
  }
}
</style>
