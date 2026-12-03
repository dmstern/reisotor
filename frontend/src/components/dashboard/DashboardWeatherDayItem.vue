<script setup lang="ts">
import { computed } from 'vue';
import type { DailyWeather, WeatherAlert } from '../../utils/weather';
import { weatherCodeMeta, getWeatherUnknownReason, isWeatherUnknown } from '../../utils/weather';
import AppIcon from '../AppIcon.vue';
import WeatherIcon from '../WeatherIcon.vue';
import { ACTION_ICONS } from '../../utils/actionIcons';

const props = defineProps<{
  day: DailyWeather;
  dateLabel: string;
  isPast?: boolean;
  isToday?: boolean;
  alert?: WeatherAlert;
}>();

defineEmits<{
  (e: 'click'): void;
}>();

const itemTitle = computed(() => {
  if (isWeatherUnknown(props.day)) {
    return `${props.dateLabel}: ${getWeatherUnknownReason(props.day.date)}`;
  }

  return `${props.dateLabel}: ${weatherCodeMeta(props.day.weatherCode).label}`;
});
</script>

<template>
  <div
    class="weather-day clickable"
    :class="{ past: isPast, today: isToday, unknown: isWeatherUnknown(day) }"
    role="button"
    tabindex="0"
    :aria-current="isToday ? 'date' : undefined"
    :title="itemTitle"
    @click="$emit('click')"
    @keydown.enter.prevent="$emit('click')"
    @keydown.space.prevent="$emit('click')"
  >
    <span class="weather-date">{{ dateLabel }}</span>
    <div class="weather-icon-wrapper">
      <WeatherIcon class="weather-icon" :size="22" :code="day.weatherCode" :title="itemTitle" />
      <span v-if="alert" class="weather-alert-badge" :class="alert.severity" :title="alert.title">
        <AppIcon :icon="ACTION_ICONS.warning" :size="10" group="actions" />
      </span>
    </div>
    <span class="weather-temp">
      <template v-if="day.tempMax != null && day.tempMin != null">
        {{ Math.round(day.tempMax) }}° / {{ Math.round(day.tempMin) }}°
      </template>
      <template v-else-if="day.tempMax != null"> {{ Math.round(day.tempMax) }}° </template>
      <template v-else-if="day.tempMin != null"> {{ Math.round(day.tempMin) }}° </template>
      <template v-else> – </template>
    </span>
    <span v-if="day.precipitationProbability != null" class="weather-rain">
      <AppIcon :icon="ACTION_ICONS.rain" :size="13" group="actions" />{{
        day.precipitationProbability
      }}%
    </span>
  </div>
</template>

<style lang="scss" scoped>
.weather-day {
  @include surface-tile-interactive;
  position: relative;
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-xs);
  min-width: 72px;
  padding: var(--space-sm);
}

/* Bereits vergangene Urlaubstage (Rückblick-Modus) optisch als ruhige, zurückgenommene Kachel abgesetzt */
.weather-day.past {
  background-color: transparent;
  border-style: dashed;
  border-color: color-mix(in srgb, var(--color-border-divider) 85%, transparent);
  color: var(--color-text-muted);
}

.weather-day.past .weather-temp {
  color: var(--color-text-muted);
}

/* Heutiger Urlaubstag im Streifen (vergangen | heute | Zukunft) klar hervorheben */
.weather-day.today {
  background-color: var(--color-primary-tint);
  border-color: var(--color-primary);
}

.weather-day.today .weather-date {
  color: var(--color-primary-dark);
  font-weight: 700;
}

@include can-hover {
  .weather-day.today:hover {
    background-color: color-mix(in srgb, var(--color-primary) 16%, var(--color-surface));
    border-color: var(--color-primary);
  }
}

.weather-date {
  font-size: var(--font-size-xs);
  font-weight: 600;
  color: var(--color-text-muted);
  text-transform: capitalize;
  line-height: var(--line-height-tight);
}

.weather-icon-wrapper {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.weather-icon {
  font-size: var(--font-size-xl);
}

.weather-alert-badge {
  position: absolute;
  top: -4px;
  right: -6px;
  width: 16px;
  height: 16px;
  border-radius: var(--radius-full);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: #ffffff;
  box-shadow: var(--shadow-sm);
}

.weather-alert-badge.warning {
  background: var(--color-warning);
}

.weather-alert-badge.danger {
  background: var(--color-danger);
}

.weather-temp {
  font-size: var(--font-size-sm);
  font-weight: 600;
  color: var(--color-text);
  line-height: var(--line-height-tight);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.weather-rain {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2xs);
  font-size: var(--font-size-xs);
  font-weight: 500;
  color: var(--color-accent-secondary);
  line-height: var(--line-height-none);
  font-variant-numeric: tabular-nums;
}
</style>
