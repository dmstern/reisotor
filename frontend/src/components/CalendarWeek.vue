<script setup lang="ts">
import type { CalendarEntry, Spot } from '../api/types';
import { SCHEDULE_CATEGORY_META } from '../utils/scheduleCategory';
import { weatherCodeMeta } from '../utils/weather';
import type { DayWeatherEntry } from '../utils/dayWeather';
import { toLocalDateString } from '../utils/dateFormat';
import { ACCOMMODATION_ICON } from '../utils/dashboardTiles';
import AppIcon from './AppIcon.vue';
import WeatherIcon from './WeatherIcon.vue';

interface Day {
  date: string;
  entries: CalendarEntry[];
  /** Unterkunft-Spots (Kategorie "Unterkunft"), die an diesem Tag aktiv sind – siehe
   *  Migrationskommentar in db/index.ts. */
  accommodations: Spot[];
  weatherEntries: DayWeatherEntry[];
  /** Nur in der echten Monatsansicht gesetzt (ScheduleView.vue's monthWeeks): führende/nachfolgende
   *  Tage aus dem Vor-/Folgemonat, die das Wochen-Raster auffüllen – optisch gedämpft, damit auf
   *  einen Blick klar ist, welche Tage zum aktuell angezeigten Monat gehören. */
  otherMonth?: boolean;
}

const props = defineProps<{
  days: Day[];
  selectedDate: string | null;
  tabbableDate?: string | null;
  tripStartDate?: string | null;
  tripEndDate?: string | null;
}>();

export type CalendarNavigateKey =
  'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown' | 'Home' | 'End' | 'PageUp' | 'PageDown';

const emit = defineEmits<{
  (e: 'select', date: string): void;
  (e: 'navigate', payload: { date: string; key: CalendarNavigateKey }): void;
}>();

const NAVIGATION_KEYS = new Set<string>([
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
  'PageUp',
  'PageDown',
]);

function onDayKeydown(event: KeyboardEvent, date: string) {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    emit('select', date);
    return;
  }

  if (NAVIGATION_KEYS.has(event.key)) {
    event.preventDefault();
    emit('navigate', { date, key: event.key as CalendarNavigateKey });
  }
}

const weekdayFormatter = new Intl.DateTimeFormat('de-DE', { weekday: 'short' });

function dayNumber(date: string) {
  return new Date(date).getDate();
}

function weekday(date: string) {
  return weekdayFormatter.format(new Date(date));
}

function isToday(date: string) {
  return date === toLocalDateString(new Date());
}

function isInTrip(date: string) {
  if (!props.tripStartDate || !props.tripEndDate) {
    return false;
  }

  return date >= props.tripStartDate && date <= props.tripEndDate;
}

function isTripStart(date: string) {
  return props.tripStartDate != null && date === props.tripStartDate;
}

function isTripEnd(date: string) {
  return props.tripEndDate != null && date === props.tripEndDate;
}
</script>

<template>
  <div class="week">
    <!-- Roving Tabindex: genau eine Zelle hat tabindex="0", übrige per Pfeiltasten erreichbar -->
    <!-- eslint-disable-next-line vuejs-accessibility/interactive-supports-focus -->
    <div
      v-for="day in days"
      :key="day.date"
      class="day"
      role="button"
      :tabindex="tabbableDate ? (day.date === tabbableDate ? 0 : -1) : 0"
      :aria-pressed="day.date === selectedDate"
      :aria-current="isToday(day.date) ? 'date' : undefined"
      :data-date="day.date"
      :class="{
        active: day.date === selectedDate,
        today: isToday(day.date),
        'in-trip': isInTrip(day.date),
        'trip-start': isTripStart(day.date),
        'trip-end': isTripEnd(day.date),
        'other-month': day.otherMonth,
      }"
      @click="emit('select', day.date)"
      @keydown="onDayKeydown($event, day.date)"
    >
      <div class="day-head">
        <!-- Weekday bleibt für Screen-Reader und E2E-Tests vorhanden, wird aber für Sehende
             durch die übergeordnete Wochentagszeile (ScheduleView) ersetzt -->
        <span class="weekday sr-only">{{ weekday(day.date) }}</span>
        <div class="day-badge-wrap">
          <span class="num">{{ dayNumber(day.date) }}</span>
          <div class="day-weather-row" v-if="day.weatherEntries.length">
            <span
              v-for="entry in day.weatherEntries"
              :key="entry.key"
              class="day-weather"
              :title="`${entry.label}: ${weatherCodeMeta(entry.weather.weatherCode).label}`"
            >
              <WeatherIcon :code="entry.weather.weatherCode" :size="11" />
              <span>{{
                entry.weather.tempMax != null ? `${Math.round(entry.weather.tempMax)}°` : '–'
              }}</span>
            </span>
          </div>
        </div>
      </div>

      <div class="acc-bar" v-for="acc in day.accommodations" :key="acc.id" :title="acc.title">
        <AppIcon :icon="ACCOMMODATION_ICON" :size="10" group="categories" />
        <span class="acc-bar-title">{{ acc.title }}</span>
      </div>

      <div class="items">
        <div
          class="item-line"
          v-for="entry in day.entries.slice(0, 3)"
          :key="entry.key"
          :title="entry.title"
          :style="{
            '--item-cat-color': SCHEDULE_CATEGORY_META[entry.category].color,
          }"
        >
          <span v-if="entry.time" class="time">{{ entry.time }}</span>
          <!-- Rein visuell (nicht klickbar, pointer-events:none): diese kompakte Zelle ist selbst
               ein großer Klick-Ziel für "Tag auswählen" (@click auf .day oben) – eine hier
               tatsächlich klickbare Checkbox würde bei ungünstiger Cursor-Position versehentlich
               statt der Tagesauswahl das Todo abhaken (siehe day-detail-Liste unten für die echte,
               anklickbare Checkbox mit ausreichend Abstand). -->
          <span
            v-if="entry.kind === 'todo'"
            class="item-checkbox"
            :class="{ checked: entry.done }"
            aria-hidden="true"
          />
          <AppIcon
            v-else
            :icon="entry.iconDef ?? SCHEDULE_CATEGORY_META[entry.category].tabler"
            :size="10"
            group="categories"
          />
          <span class="item-line-title">{{ entry.title }}</span>
        </div>
        <div class="more" v-if="day.entries.length > 3">+{{ day.entries.length - 3 }} mehr</div>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.week {
  container-type: inline-size;
  display: grid;
  /* minmax(0, 1fr) statt nur 1fr: ohne das explizite Minimum von 0 verhindert die intrinsische
     Mindestbreite von unumbrochenem Text (z. B. langer Termin-Titel) das gleichmäßige
     Zusammenschrumpfen der Spalten – einzelne Tage würden sonst aus dem Raster herausfallen,
     besonders in der schmalen Kalender-Schublade. */
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: var(--space-xs);
  margin-bottom: var(--space-xs);
}

.week:last-child {
  margin-bottom: 0;
}

.day {
  @include surface-tile-interactive(
    var(--color-surface),
    $radius: null,
    $min-radius: var(--radius-2xs),
    $squircle: true
  );
  position: relative;
  padding: var(--space-1-5) var(--space-xs);
  display: flex;
  flex-direction: column;
  gap: var(--space-2xs);
  color: var(--color-text);
  min-height: 64px;
  min-width: 0;
  overflow: hidden;
}

@include can-hover {
  .day:hover {
    background-color: var(--color-hover);
  }
}

.day:focus-visible {
  outline-offset: -2px;
}

.day.in-trip {
  background-color: color-mix(in srgb, var(--color-primary) 6%, var(--color-surface));
}

@include can-hover {
  .day.in-trip:hover {
    background-color: color-mix(in srgb, var(--color-primary) 10%, var(--color-surface));
  }
}

/* Urlaubs-Streifen am unteren Rand der Zelle */
.day.in-trip::after {
  content: '';
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  height: 3px;
  background: var(--color-primary);
  opacity: 0.7;
  pointer-events: none;
}

.day.in-trip.trip-start::after {
  left: 3px;
  border-top-left-radius: 3px;
  border-bottom-left-radius: 3px;
}

.day.in-trip.trip-end::after {
  right: 3px;
  border-top-right-radius: 3px;
  border-bottom-right-radius: 3px;
}

.day.active {
  background-color: var(--color-primary-tint);
  border-color: var(--color-primary);
  box-shadow: 0 0 0 1px var(--color-primary);
}

/* Leucht-Effekt, wenn der "Einplanen"-Modus über das Kalender-Auswahl-Menü aktiv ist */
:global(body.is-dragging-calendar .day) {
  background: var(--color-scheduled-tint);
  border-color: color-mix(in srgb, var(--color-scheduled) 50%, transparent);
  box-shadow:
    0 0 0 1px color-mix(in srgb, var(--color-scheduled) 30%, transparent),
    0 2px 8px -2px color-mix(in srgb, var(--color-scheduled) 20%, transparent);
  transition:
    background 0.18s ease,
    border-color 0.18s ease,
    box-shadow 0.18s ease,
    transform 0.18s ease;
}

:global(body.is-dragging-calendar .day.in-trip) {
  background: color-mix(in srgb, var(--color-scheduled) 16%, var(--color-surface));
  border-color: var(--color-scheduled);
  box-shadow:
    0 0 0 2px color-mix(in srgb, var(--color-scheduled) 50%, transparent),
    0 4px 14px -2px color-mix(in srgb, var(--color-scheduled) 35%, transparent);
  animation: calendar-drop-pulse 2.2s ease-in-out infinite alternate;
}

@keyframes calendar-drop-pulse {
  0% {
    box-shadow:
      0 0 0 1.5px color-mix(in srgb, var(--color-scheduled) 40%, transparent),
      0 3px 10px -2px color-mix(in srgb, var(--color-scheduled) 25%, transparent);
  }
  100% {
    box-shadow:
      0 0 0 2.5px var(--color-scheduled),
      0 6px 18px -1px color-mix(in srgb, var(--color-scheduled) 45%, transparent);
  }
}

@include can-hover {
  :global(body.is-dragging-calendar .day:hover) {
    background: color-mix(in srgb, var(--color-scheduled) 28%, var(--color-surface));
    border-color: var(--color-scheduled);
    box-shadow:
      0 0 0 3px var(--color-scheduled),
      0 8px 22px -2px color-mix(in srgb, var(--color-scheduled) 55%, transparent);
    transform: translateY(-2px) scale(1.02);
    z-index: 5;
  }
}

/* Führende/nachfolgende Tage aus dem Vor-/Folgemonat in der echten Monatsansicht (siehe otherMonth
   oben) – dezent abgesetzt statt per harter Deckkraft gedämpft, damit Text und Wetterwerte WCAG AA
   Kontrastanforderungen (4.5:1) für interaktive Zellen erfüllen und Termine lesbar bleiben. */
.day.other-month {
  background-color: var(--color-surface-sunken);
  border-style: dashed;
  border-color: color-mix(in srgb, var(--color-border-divider) 85%, transparent);
  box-shadow: none;
}

.day.other-month .num {
  color: var(--color-text-muted);
}

.day-head {
  display: flex;
  flex-direction: column;
  line-height: var(--line-height-tight);
}

.weekday.sr-only {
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

.day-badge-wrap {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2xs);
  min-height: 22px;
}

@include container-down('mobile') {
  .day-badge-wrap {
    flex-direction: column;
    align-items: center;
    gap: var(--space-2xs);
  }

  .day-weather-row {
    justify-content: center;
  }

  .day-weather:nth-child(n + 2) {
    display: none;
  }
}

@include container-down('mobile-compact') {
  .day {
    padding: var(--space-xs) var(--space-2xs);
  }
}

.num {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  height: 20px;
  padding: 0 3px;
  border-radius: var(--radius-pill);
  font-size: var(--font-size-sm);
  font-weight: 600;
  color: var(--color-text);
  line-height: var(--line-height-none);
}

.day.today .num {
  background: var(--color-primary);
  color: var(--color-primary-contrast, #ffffff);
  font-weight: 700;
  box-shadow: var(--shadow-sm);
}

.day-weather-row {
  display: flex;
  align-items: center;
  gap: var(--space-2xs);
}

.day-weather {
  display: inline-flex;
  align-items: center;
  gap: 1px;
  font-size: var(--font-size-xs);
  font-weight: 600;
  color: var(--color-text-muted);
  white-space: nowrap;
  line-height: var(--line-height-none);
}

.acc-bar {
  display: flex;
  align-items: center;
  gap: var(--space-2xs);
  background: var(--color-accent-secondary-bg);
  color: var(--color-accent-secondary);
  font-size: var(--font-size-xs);
  font-weight: 600;
  border-radius: var(--radius-xs);
  padding: 1px var(--space-xs);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  line-height: var(--line-height-tight);
}

.acc-bar :deep(.app-icon) {
  flex-shrink: 0;
}

.acc-bar-title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.items {
  display: flex;
  flex-direction: column;
  gap: var(--space-2xs);
}

.item-line {
  display: flex;
  align-items: center;
  gap: var(--space-2xs);
  font-size: var(--font-size-xs);
  background: var(--color-hover);
  border-radius: var(--radius-xs);
  border-left: 2.5px solid var(--item-cat-color, var(--color-primary));
  padding: 1px 3px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  line-height: var(--line-height-tight);
}

.item-line :deep(.app-icon) {
  flex-shrink: 0;
}

.item-line-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}

.item-checkbox {
  appearance: none;
  display: inline-block;
  flex-shrink: 0;
  width: 9px;
  height: 9px;
  margin: 0 var(--space-2xs) 0 0;
  padding: 0;
  border: 1.5px solid var(--color-border-strong);
  border-radius: 2px;
  background: var(--color-surface);
  position: relative;
  vertical-align: -1px;
  /* Rein informativ, siehe Template-Kommentar oben – Klicks fallen durch zum Tages-@click. */
  pointer-events: none;
}

.item-checkbox:checked,
.item-checkbox.checked {
  background: var(--color-primary);
  border-color: var(--color-primary);
}

.item-checkbox:checked::after,
.item-checkbox.checked::after {
  content: '';
  width: 2px;
  height: 5px;
  border: solid var(--color-primary-contrast, #ffffff);
  border-width: 0 1.5px 1.5px 0;
  position: absolute;
  left: 2px;
  top: 0px;
  transform: rotate(45deg);
}

.time {
  color: var(--color-primary-dark);
  font-weight: 700;
  margin-right: var(--space-2xs);
  flex-shrink: 0;
  white-space: nowrap;
}

.more {
  font-size: var(--font-size-xs);
  font-weight: 600;
  color: var(--color-text-muted);
  padding: 0 var(--space-xs);
  text-align: right;
  white-space: nowrap;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

@container (min-width: 520px) {
  .day {
    min-height: 84px;
    padding: var(--space-sm) var(--space-1-5);
    gap: var(--space-xs);
  }
}

@media (prefers-reduced-motion: reduce) {
  .day {
    transition: none;
  }

  :global(body.is-dragging-calendar .day.in-trip) {
    animation: none;
  }
}
</style>
