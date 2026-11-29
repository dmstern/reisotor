<script setup lang="ts">
import type { DailyWeather, WeatherAlert } from '../../utils/weather';
import { weatherCodeMeta } from '../../utils/weather';
import type { IconDef } from '../../utils/icon';
import AppIcon from '../AppIcon.vue';
import WeatherIcon from '../WeatherIcon.vue';
import { ACTION_ICONS } from '../../utils/actionIcons';

defineProps<{
  weather: DailyWeather;
  label: string;
  icon?: IconDef;
  alert?: WeatherAlert;
}>();

defineEmits<{
  (e: 'click'): void;
}>();
</script>

<template>
  <div
    class="weather-today clickable"
    role="button"
    tabindex="0"
    @click="$emit('click')"
    @keydown.enter.prevent="$emit('click')"
    @keydown.space.prevent="$emit('click')"
  >
    <span class="weather-today-label">
      <AppIcon v-if="icon" :icon="icon" :size="14" group="actions" />
      <span class="weather-today-text">{{ label }}</span>
    </span>
    <div class="weather-icon-wrapper">
      <WeatherIcon
        class="weather-icon"
        :size="22"
        :code="weather.weatherCode"
        :title="weatherCodeMeta(weather.weatherCode).label"
      />
      <span v-if="alert" class="weather-alert-badge" :class="alert.severity" :title="alert.title">
        <AppIcon :icon="ACTION_ICONS.warning" :size="10" group="actions" />
      </span>
    </div>
    <span class="weather-temp">
      <template v-if="weather.tempMax != null && weather.tempMin != null">
        {{ Math.round(weather.tempMax) }}° / {{ Math.round(weather.tempMin) }}°
      </template>
      <template v-else-if="weather.tempMax != null"> {{ Math.round(weather.tempMax) }}° </template>
      <template v-else-if="weather.tempMin != null"> {{ Math.round(weather.tempMin) }}° </template>
      <template v-else> – </template>
    </span>
    <span v-if="weather.precipitationProbability != null" class="weather-rain">
      <AppIcon :icon="ACTION_ICONS.rain" :size="13" group="actions" />{{
        weather.precipitationProbability
      }}%
    </span>
  </div>
</template>

<style lang="scss" scoped>
.weather-today {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-xs) var(--space-sm);
  margin-inline: calc(-1 * var(--space-sm));
  border-radius: var(--radius-sm-squircle);
  corner-shape: squircle;
  font-weight: 600;
}

.weather-today.clickable {
  @include touch-target($expand: true);
  cursor: pointer;
  transition:
    background-color var(--transition-fast),
    color var(--transition-fast);
}

@include can-hover {
  .weather-today.clickable:hover {
    background-color: var(--color-hover);
  }

  .weather-today.clickable:hover .weather-today-label {
    color: var(--color-text);
  }
}

.weather-today.clickable:active {
  background-color: var(--color-control-active-bg);
}

.weather-today.clickable:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
  outline-offset: var(--focus-ring-offset, 2px);
  box-shadow: var(--focus-ring-halo);
}

@media (prefers-reduced-motion: reduce) {
  .weather-today.clickable {
    transition: none;
  }
}

.weather-today-label {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  flex: 1;
  min-width: 0;
  color: var(--color-text-muted);
  font-weight: 600;
  font-size: var(--font-size-sm);
}

.weather-today-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.weather-icon-wrapper {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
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
  line-height: var(--line-height-tight);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  flex-shrink: 0;
}

.weather-rain {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2xs);
  font-size: var(--font-size-xs);
  font-weight: 500;
  line-height: var(--line-height-none);
  font-variant-numeric: tabular-nums;
  color: var(--color-accent-secondary);
  white-space: nowrap;
  flex-shrink: 0;
}
</style>
