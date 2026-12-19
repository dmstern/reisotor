<script setup lang="ts">
import type { CalendarEntry } from '../api/types';
import type { DayWeatherEntry } from '../utils/dayWeather';
import Card from './primitives/Card.vue';
import Badge from './primitives/Badge.vue';
import Button from './primitives/Button.vue';
import EmptyState from './primitives/EmptyState.vue';
import AnimatedList from './primitives/AnimatedList.vue';
import AppIcon from './AppIcon.vue';
import WeatherIcon from './WeatherIcon.vue';
import ScheduleEntryItem from './ScheduleEntryItem.vue';
import { SECTION_ICON_DEFS } from '../utils/sectionIcons';
import { ACTION_ICONS } from '../utils/actionIcons';
import { spotCategoryMeta } from '../utils/spotCategory';
import { weatherCodeMeta } from '../utils/weather';

defineProps<{
  selectedDate: string;
  entries: CalendarEntry[];
  accommodations: Array<{ id: number; title: string }>;
  weatherEntries: DayWeatherEntry[];
  isToday: boolean;
  isTripDate: boolean;
  formatDay: string;
  entryDone: (entry: CalendarEntry) => boolean;
}>();

defineEmits<{
  (e: 'showOnMap'): void;
  (e: 'openAccommodation', id: number): void;
  (e: 'openEntry', entry: CalendarEntry): void;
  (e: 'toggleTodoDone', todoId: number): void;
}>();
</script>

<template>
  <Card class="day-detail">
    <div class="day-detail-head">
      <div class="day-detail-title-group">
        <h3>{{ formatDay }}</h3>
        <Badge v-if="isToday" variant="accent" size="sm">Heute</Badge>
        <Badge v-else-if="isTripDate" variant="primary" size="sm">Urlaubstag</Badge>
      </div>
      <div class="day-detail-actions">
        <Button variant="tonal" size="sm" @click="$emit('showOnMap')">
          <AppIcon :icon="SECTION_ICON_DEFS.map" :size="14" group="navigation" /> Tag auf Karte
          anzeigen
        </Button>
      </div>
    </div>

    <div class="day-meta-bar" v-if="weatherEntries.length || accommodations.length">
      <div
        v-for="entry in weatherEntries"
        :key="entry.key"
        class="day-meta-pill weather-pill"
        :title="`${entry.label}: ${weatherCodeMeta(entry.weather.weatherCode).label}`"
      >
        <WeatherIcon :code="entry.weather.weatherCode" :size="16" />
        <span class="meta-label">{{ entry.label }}:</span>
        <span class="temp-range">
          <template v-if="entry.weather.tempMax != null && entry.weather.tempMin != null">
            <strong>{{ Math.round(entry.weather.tempMax) }}°</strong>
            <span class="temp-min"> / {{ Math.round(entry.weather.tempMin) }}°</span>
          </template>
          <template v-else-if="entry.weather.tempMax != null">
            <strong>{{ Math.round(entry.weather.tempMax) }}°</strong>
          </template>
          <template v-else-if="entry.weather.tempMin != null">
            <strong>{{ Math.round(entry.weather.tempMin) }}°</strong>
          </template>
          <template v-else>
            <strong>–</strong>
          </template>
        </span>
        <span v-if="entry.weather.precipitationProbability != null" class="rain-prob">
          · <AppIcon :icon="ACTION_ICONS.rain" :size="12" group="actions" />
          {{ entry.weather.precipitationProbability }}%
        </span>
      </div>

      <Badge
        v-for="acc in accommodations"
        :key="acc.id"
        as="button"
        class="acc-pill"
        variant="accent-secondary"
        size="sm"
        :title="`Unterkunft: ${acc.title} auf Karte anzeigen`"
        @click="$emit('openAccommodation', acc.id)"
      >
        <AppIcon :icon="spotCategoryMeta('Unterkunft').tabler" :size="14" group="categories" />
        <span>Unterkunft:</span>
        <strong>{{ acc.title }}</strong>
      </Badge>
    </div>

    <AnimatedList tag="ul" class="items">
      <ScheduleEntryItem
        v-for="(entry, index) in entries"
        :key="entry.key"
        :entry="entry"
        :index="index"
        :is-done="entryDone(entry)"
        @click="$emit('openEntry', entry)"
        @toggle-todo="entry.todoId != null && $emit('toggleTodoDone', entry.todoId)"
      />
      <EmptyState v-if="!entries.length" key="empty" tag="li">
        Noch keine Termine an diesem Tag.
      </EmptyState>
    </AnimatedList>
  </Card>
</template>

<style scoped>
.day-detail {
  container-type: inline-size;
  container-name: day-detail;
  min-width: 0;
}

.day-detail-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--space-sm);
  margin-bottom: var(--space-md);
  flex-wrap: wrap;
  min-width: 0;
}

.day-detail-title-group {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-sm);
  min-width: 0;
  flex: 1 1 180px;
}

.day-detail-title-group h3 {
  color: var(--color-primary-dark);
  margin: 0;
  font-size: var(--font-size-lg);
  min-width: 0;
  overflow-wrap: break-word;
}

.day-detail-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-sm);
}

.day-meta-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-sm);
  margin-bottom: var(--space-lg);
}

.day-meta-pill {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
  padding: var(--space-xs) var(--space-sm);
  border-radius: var(--radius-pill);
  font-size: var(--font-size-xs);
  border: var(--border-width) solid var(--color-border-divider);
  background: var(--color-hover);
  color: var(--color-text);
  max-width: 100%;
  min-width: 0;
}

.day-meta-pill.weather-pill {
  background: color-mix(in srgb, var(--color-primary) 6%, var(--color-surface));
  border-color: color-mix(in srgb, var(--color-primary) 20%, transparent);
}

.meta-label {
  font-weight: 500;
  color: var(--color-text-muted);
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.temp-range {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2xs);
  white-space: nowrap;
  flex-shrink: 0;
}

.temp-min {
  color: var(--color-text-muted);
  font-weight: normal;
}

.rain-prob {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2xs);
  color: var(--color-text-muted);
  font-size: var(--font-size-xs);
  white-space: nowrap;
  flex-shrink: 0;
}

.acc-pill {
  max-width: 100%;
  overflow: hidden;
}

.acc-pill span,
.acc-pill :deep(.app-icon) {
  flex-shrink: 0;
}

.acc-pill strong {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.items {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}
</style>
