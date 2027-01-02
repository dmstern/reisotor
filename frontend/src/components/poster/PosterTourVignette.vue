<script setup lang="ts">
import { computed } from 'vue';
import AppIcon from '../AppIcon.vue';
import { ACTION_ICONS } from '../../utils/actionIcons';
import { formatDistance, formatDuration } from '../../utils/formatRoute';
import { TRAVEL_ROLE_META, getTourRoleIconDef } from '../../utils/travelRole';
import { travelTypeIconDef } from '../../utils/travelTypeIcon';
import type { PosterTourItem } from '../../utils/tripPosterTypes';
import PosterMiniRouteSvg from './PosterMiniRouteSvg.vue';

const props = defineProps<{
  item: PosterTourItem;
}>();

const emit = defineEmits<{
  (e: 'select', item: PosterTourItem): void;
}>();

const MAX_VISIBLE_STATIONS = 3;
const TIME_PREFIX_LENGTH = 5;

const roleLabel = computed(() =>
  props.item.role ? (TRAVEL_ROLE_META[props.item.role]?.label ?? 'Ausflug') : 'Ausflug'
);

const roleIcon = computed(() =>
  props.item.transportType
    ? travelTypeIconDef(props.item.transportType)
    : getTourRoleIconDef(props.item.role)
);

const timeRange = computed(() => {
  const start = props.item.departureTime?.trim().slice(0, TIME_PREFIX_LENGTH) ?? '';
  const end = props.item.arrivalTime?.trim().slice(0, TIME_PREFIX_LENGTH) ?? '';

  if (start && end && end !== start) {
    return `${start}–${end}`;
  }

  return start;
});

const visibleStations = computed(() => props.item.stations.slice(0, MAX_VISIBLE_STATIONS));
const extraStationCount = computed(() =>
  Math.max(0, props.item.stations.length - MAX_VISIBLE_STATIONS)
);

const distanceLabel = computed(() =>
  props.item.distanceMeters != null && props.item.distanceMeters > 0
    ? formatDistance(props.item.distanceMeters)
    : ''
);
const durationLabel = computed(() =>
  props.item.durationSeconds != null && props.item.durationSeconds > 0
    ? formatDuration(props.item.durationSeconds)
    : ''
);
const tracksLabel = computed(() => {
  const count = props.item.bundledTracks.length;

  if (count <= 0) {
    return '';
  }

  return count === 1 ? '1 Track' : `${count} Tracks`;
});
</script>

<template>
  <button
    type="button"
    class="poster-tour-vignette"
    :class="{ 'is-highlighted': item.isHighlighted, 'is-done': item.done }"
    @click="emit('select', item)"
  >
    <span class="tour-top-row">
      <span class="tour-role-badge" :class="{ 'is-travel': item.role != null }">
        <AppIcon :icon="roleIcon" group="categories" :size="14" />
        <span>{{ roleLabel }}</span>
      </span>

      <span class="tour-badges">
        <span v-if="timeRange" class="tour-meta-pill">{{ timeRange }}</span>
        <span v-if="item.done" class="tour-meta-pill is-done">
          <AppIcon :icon="ACTION_ICONS.done" group="actions" :size="12" />
          Fertig
        </span>
        <span
          v-if="item.documentCount > 0"
          class="tour-meta-pill"
          :title="item.documentCount === 1 ? '1 Anhang' : `${item.documentCount} Anhänge`"
          :aria-label="item.documentCount === 1 ? '1 Anhang' : `${item.documentCount} Anhänge`"
        >
          <AppIcon :icon="ACTION_ICONS.attachment" group="actions" :size="12" />
          {{ item.documentCount }}
        </span>
      </span>
    </span>

    <span class="tour-title">{{ item.title }}</span>

    <PosterMiniRouteSvg v-if="item.vignette" :vignette="item.vignette" variant="tour" />

    <span v-if="visibleStations.length > 0" class="tour-stations">
      <span v-for="station in visibleStations" :key="station.id" class="tour-station-chip">
        {{ station.title }}
      </span>
      <span v-if="extraStationCount > 0" class="tour-station-chip is-more">
        +{{ extraStationCount }}
      </span>
    </span>

    <span v-if="distanceLabel || durationLabel || tracksLabel" class="tour-footer">
      <span v-if="distanceLabel" class="tour-footer-item">
        <AppIcon :icon="ACTION_ICONS.distance" group="actions" :size="12" />
        {{ distanceLabel }}
      </span>
      <span v-if="durationLabel" class="tour-footer-item">
        <AppIcon :icon="ACTION_ICONS.duration" group="actions" :size="12" />
        {{ durationLabel }}
      </span>
      <span v-if="tracksLabel" class="tour-footer-item">
        <AppIcon :icon="ACTION_ICONS.history" group="actions" :size="12" />
        {{ tracksLabel }}
      </span>
    </span>
  </button>
</template>

<style lang="scss" scoped>
.poster-tour-vignette {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  width: 100%;
  min-width: 0;
  padding: var(--space-md);
  border: 1.5px solid var(--color-poster-border);
  @include concentric-parent($radius: var(--radius-md), $inset: var(--space-md), $border: 1.5px);
  background: var(--color-poster-paper);
  color: var(--color-poster-ink);
  box-shadow: var(--shadow-sm);
  cursor: pointer;
  text-align: left;
  font-family: inherit;
  transition:
    transform var(--transition-fast),
    box-shadow var(--transition-fast),
    border-color var(--transition-fast);
}

@include can-hover {
  .poster-tour-vignette:hover {
    transform: translateY(-2px);
    box-shadow: var(--shadow-md);
  }
}

.poster-tour-vignette:active {
  transform: translateY(1px) scale(0.99);
}

.poster-tour-vignette:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-primary));
  outline-offset: var(--focus-ring-offset, 2px);
  box-shadow: var(--focus-ring-halo, 0 0 0 2px var(--color-surface));
}

.poster-tour-vignette.is-done {
  border-color: color-mix(in srgb, var(--color-poster-teal) 55%, var(--color-poster-border));
}

.poster-tour-vignette.is-highlighted {
  border-color: var(--color-success);
  box-shadow:
    0 0 0 2px color-mix(in srgb, var(--color-success) 35%, transparent),
    var(--shadow-sm);
}

.tour-top-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-xs);
}

.tour-role-badge {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
  padding: var(--space-2xs) var(--space-sm);
  border-radius: var(--radius-pill);
  background: var(--color-poster-coral-soft);
  color: var(--color-poster-coral-ink);
  font-size: var(--font-size-xs);
  font-weight: 700;
}

.tour-role-badge.is-travel {
  background: var(--color-poster-teal-soft);
  color: var(--color-poster-teal-ink);
}

.tour-badges {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-xs);
}

.tour-meta-pill {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2xs);
  padding: var(--space-2xs) var(--space-xs);
  border-radius: var(--radius-pill);
  background: var(--color-poster-canvas-alt);
  color: var(--color-poster-ink-muted);
  font-size: var(--font-size-xs);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.tour-meta-pill.is-done {
  background: var(--color-poster-teal-soft);
  color: var(--color-poster-teal-ink);
}

.tour-title {
  font-family: var(--font-poster-display);
  font-size-adjust: from-font;
  font-size: var(--font-size-md);
  font-weight: 600;
  line-height: var(--line-height-tight);
  color: var(--color-poster-ink);
  overflow-wrap: break-word;
}

.tour-stations {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-xs);
}

.tour-station-chip {
  padding: var(--space-2xs) var(--space-sm);
  border-radius: var(--radius-pill);
  background: var(--color-poster-sky-soft);
  color: var(--color-poster-sky-ink);
  font-size: var(--font-size-xs);
  font-weight: 600;
  overflow-wrap: break-word;
}

.tour-station-chip.is-more {
  background: var(--color-poster-lavender-soft);
  color: var(--color-poster-lavender-ink);
}

.tour-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-xs) var(--space-md);
  font-size: var(--font-size-xs);
  font-weight: 600;
  color: var(--color-poster-ink-muted);
  font-variant-numeric: tabular-nums;
}

.tour-footer-item {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2xs);
}

@media (forced-colors: active) {
  .poster-tour-vignette,
  .tour-role-badge,
  .tour-meta-pill,
  .tour-station-chip {
    border: 1px solid CanvasText;
  }
}

@media (prefers-reduced-motion: reduce) {
  .poster-tour-vignette,
  .poster-tour-vignette:hover,
  .poster-tour-vignette:active {
    transform: none;
    transition: none;
  }
}
</style>
