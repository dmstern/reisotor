<script setup lang="ts">
import { computed } from 'vue';
import type { CalendarEntry } from '../../api/types';
import { formatDate as formatDateShared } from '../../utils/dateFormat';
import { SCHEDULE_CATEGORY_META } from '../../utils/scheduleCategory';

const props = defineProps<{
  upcoming: CalendarEntry[];
}>();

const MAX_CALENDAR_PREVIEW_ITEMS = 4;
const SPIRAL_RING_COUNT = 7;

const previewEntries = computed(() => props.upcoming.slice(0, MAX_CALENDAR_PREVIEW_ITEMS));
const remainingCount = computed(() =>
  Math.max(0, props.upcoming.length - MAX_CALENDAR_PREVIEW_ITEMS)
);

const nextEntry = computed(() => previewEntries.value[0] ?? null);

// Datum ermitteln (entweder nächster Termin oder heute)
const displayDate = computed(() => {
  const targetDate = nextEntry.value ? new Date(`${nextEntry.value.date}T00:00:00`) : new Date();
  return {
    dayNum: targetDate.getDate(),
    weekday: targetDate.toLocaleDateString('de-DE', { weekday: 'short' }),
    month: targetDate.toLocaleDateString('de-DE', { month: 'short' }).toUpperCase(),
    year: targetDate.getFullYear(),
  };
});

function formatEntryDate(dateStr: string): string {
  return formatDateShared(dateStr, { includeYear: false });
}

function entryColor(entry: CalendarEntry): string {
  return SCHEDULE_CATEGORY_META[entry.category]?.color ?? 'var(--color-primary)';
}
</script>

<template>
  <div class="calendar-preview-stage" aria-hidden="true">
    <!-- Spiral-Papier-Kalender (Paper Desk Planner) -->
    <div class="desk-calendar">
      <!-- Metallische Spiralbindung oben -->
      <div class="spiral-rings">
        <span v-for="ring in SPIRAL_RING_COUNT" :key="ring" class="spiral-ring" />
      </div>

      <!-- Kalenderblatt -->
      <div class="calendar-sheet">
        <!-- Rotes Monats-Banner mit Tages-Pill -->
        <div class="month-header">
          <span class="month-text">{{ displayDate.month }} {{ displayDate.year }}</span>
          <span class="header-day-badge">
            <span class="weekday-text">{{ displayDate.weekday }}</span>
            <span class="day-number">{{ displayDate.dayNum }}</span>
          </span>
        </div>

        <!-- Agenda-Zeilen oder freier Abreißkalender -->
        <div class="sheet-body">
          <template v-if="previewEntries.length">
            <div class="calendar-agenda">
              <div v-for="entry in previewEntries" :key="entry.key" class="calendar-entry-row">
                <span class="calendar-entry-date">{{ formatEntryDate(entry.date) }}</span>
                <span class="calendar-entry-bar" :style="{ background: entryColor(entry) }" />
                <span class="calendar-entry-title">
                  <span v-if="entry.time" class="calendar-entry-time">{{ entry.time }}</span>
                  {{ entry.title }}
                </span>
              </div>
            </div>
            <div v-if="remainingCount > 0" class="calendar-more">+{{ remainingCount }} weitere</div>
          </template>

          <div v-else class="event-empty">
            <span class="empty-day-large">{{ displayDate.dayNum }}</span>
            <span class="empty-weekday">{{ displayDate.weekday }}</span>
            <span class="empty-hint">Freier Kalender</span>
          </div>
        </div>

        <!-- Feine umgebogene Papierecke unten rechts -->
        <div class="sheet-curl" />
      </div>

      <!-- Angedeutete gestapelte Kalenderblätter / Standfußkante -->
      <div class="calendar-stand" />
    </div>
  </div>
</template>

<style lang="scss" scoped>
@use './previewHover' as *;

.calendar-preview-stage {
  position: relative;
  width: 100%;
  max-width: 214px;
  height: auto;
  min-height: 118px;
  margin: 0 auto;
  perspective: 600px;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: auto;
  user-select: none;
}

.desk-calendar {
  position: relative;
  width: 100%;
  max-width: 196px;
  display: flex;
  flex-direction: column;
  align-items: center;
}

/* Spiralringe */
.spiral-rings {
  position: relative;
  width: calc(100% - 24px);
  height: 9px;
  display: flex;
  justify-content: space-between;
  margin-bottom: -4px;
  z-index: 5;
}

.spiral-ring {
  width: 4px;
  height: 9px;
  background: linear-gradient(180deg, #94a3b8 0%, #ffffff 42%, #64748b 100%);
  border-radius: 2px;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
}

/* Kalenderblatt */
.calendar-sheet {
  position: relative;
  width: 100%;
  min-height: 108px;
  background: #fffdf8;
  border-radius: var(--radius-xs);
  box-shadow:
    0 6px 14px rgba(0, 0, 0, 0.16),
    0 1px 3px rgba(0, 0, 0, 0.08);
  border: 1px solid rgba(0, 0, 0, 0.08);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  z-index: 2;
  transform: rotate(-1deg);
  transform-origin: center top;
  @include preview-spring-and(box-shadow, 0.26s, $preview-duration);
}

:root[data-theme='dark'] .calendar-sheet {
  background: #1e293b;
  border-color: rgba(255, 255, 255, 0.12);
  box-shadow:
    0 8px 18px rgba(0, 0, 0, 0.45),
    0 1px 3px rgba(0, 0, 0, 0.2);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .calendar-sheet {
    background: #1e293b;
    border-color: rgba(255, 255, 255, 0.12);
    box-shadow:
      0 8px 18px rgba(0, 0, 0, 0.45),
      0 1px 3px rgba(0, 0, 0, 0.2);
  }
}

.month-header {
  background: linear-gradient(135deg, #ef4444 0%, #dc2626 100%);
  padding: 7px 9px 4px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.month-text {
  font-size: 0.56rem;
  font-weight: 800;
  color: #ffffff;
  letter-spacing: 0.7px;
  line-height: var(--line-height-none);
}

.header-day-badge {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  background: rgba(255, 255, 255, 0.22);
  padding: 1px 6px;
  border-radius: var(--radius-pill);
  color: #ffffff;
  line-height: var(--line-height-tight);
  @include preview-spring-transform($preview-duration-fast, 40ms);
}

.weekday-text {
  font-size: 0.46rem;
  font-weight: 700;
  text-transform: uppercase;
  opacity: 0.9;
}

.day-number {
  font-size: 0.6rem;
  font-weight: 900;
  font-variant-numeric: tabular-nums;
}

.sheet-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding: 5px 8px 7px;
  box-sizing: border-box;
  min-width: 0;
}

.calendar-agenda {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.calendar-entry-row {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 3.5px 0;
  border-bottom: 1px solid rgba(148, 163, 184, 0.24);
  min-width: 0;
}

.calendar-entry-row:last-child {
  border-bottom: none;
}

.calendar-entry-date {
  width: 34px;
  text-align: right;
  padding-right: 5px;
  border-right: 1px solid rgba(148, 163, 184, 0.28);
  font-size: 0.6rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: #64748b;
  flex-shrink: 0;
}

:root[data-theme='dark'] .calendar-entry-date {
  color: #94a3b8;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .calendar-entry-date {
    color: #94a3b8;
  }
}

.calendar-entry-bar {
  width: 3px;
  height: 11px;
  border-radius: var(--radius-pill);
  flex-shrink: 0;
  @include preview-spring-transform($preview-duration-fast, 60ms);
}

.calendar-entry-title {
  font-size: 0.66rem;
  font-weight: 600;
  color: #1e293b;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  flex: 1;
  min-width: 0;
  text-align: left;
  line-height: var(--line-height-tight);
}

:root[data-theme='dark'] .calendar-entry-title {
  color: #e2e8f0;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .calendar-entry-title {
    color: #e2e8f0;
  }
}

.calendar-entry-time {
  font-size: 0.58rem;
  font-weight: 700;
  color: #64748b;
  margin-right: 3px;
  font-variant-numeric: tabular-nums;
}

:root[data-theme='dark'] .calendar-entry-time {
  color: #94a3b8;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .calendar-entry-time {
    color: #94a3b8;
  }
}

.calendar-more {
  font-size: 0.58rem;
  font-weight: 600;
  color: var(--color-text-muted);
  margin-top: 2px;
  padding-left: 44px;
  text-align: left;
  line-height: var(--line-height-tight);
}

.event-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  padding: 6px 0;
}

.empty-day-large {
  font-size: var(--font-size-2xl);
  font-weight: 900;
  color: #0f172a;
  line-height: var(--line-height-none);
}

:root[data-theme='dark'] .empty-day-large {
  color: #f8fafc;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .empty-day-large {
    color: #f8fafc;
  }
}

.empty-weekday {
  font-size: 0.58rem;
  font-weight: 700;
  color: #64748b;
  text-transform: uppercase;
}

:root[data-theme='dark'] .empty-weekday {
  color: #94a3b8;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .empty-weekday {
    color: #94a3b8;
  }
}

.empty-hint {
  font-size: 0.58rem;
  color: #94a3b8;
  font-style: italic;
}

.sheet-curl {
  position: absolute;
  bottom: 0;
  right: 0;
  width: 11px;
  height: 11px;
  background:
    linear-gradient(135deg, transparent 50%, rgba(0, 0, 0, 0.08) 50%),
    linear-gradient(315deg, transparent 50%, #e2e8f0 50%);
  border-top-left-radius: 3px;
  pointer-events: none;
  transform-origin: bottom right;
  @include preview-spring-transform($preview-duration, 50ms);
}

:root[data-theme='dark'] .sheet-curl {
  background:
    linear-gradient(135deg, transparent 50%, rgba(0, 0, 0, 0.4) 50%),
    linear-gradient(315deg, transparent 50%, #334155 50%);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .sheet-curl {
    background:
      linear-gradient(135deg, transparent 50%, rgba(0, 0, 0, 0.4) 50%),
      linear-gradient(315deg, transparent 50%, #334155 50%);
  }
}

/* Angedeutete gestapelte Kalenderblätter / Standfußkante */
.calendar-stand {
  position: absolute;
  bottom: -4px;
  width: calc(100% - 14px);
  height: 7px;
  background: #e2e8f0;
  border-radius: 0 0 4px 4px;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.14);
  z-index: 1;
  @include preview-spring-transform($preview-duration-fast);
}

:root[data-theme='dark'] .calendar-stand {
  background: #0f172a;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .calendar-stand {
    background: #0f172a;
  }
}

/* Hover-Interaktion über Elternelement */
@include tile-hover-motion('.calendar-preview-stage') {
  .calendar-sheet {
    transform: rotate(0deg) rotateX(10deg) translateY(-4px) scale(1.02);
    box-shadow:
      0 10px 20px rgba(0, 0, 0, 0.2),
      0 2px 4px rgba(0, 0, 0, 0.1);
  }

  .sheet-curl {
    transform: scale(1.45);
  }

  .header-day-badge {
    transform: scale(1.09);
  }

  .calendar-entry-row:first-child .calendar-entry-bar {
    transform: scaleY(1.24);
  }

  .calendar-stand {
    transform: translateY(1px);
  }
}
</style>
