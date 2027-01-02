<script setup lang="ts">
import { computed } from 'vue';
import AppIcon from '../AppIcon.vue';
import { ACTION_ICONS } from '../../utils/actionIcons';
import { formatDistance, formatDuration } from '../../utils/formatRoute';
import type { PosterTrackItem } from '../../utils/tripPosterTypes';
import PosterMiniRouteSvg from './PosterMiniRouteSvg.vue';

const props = defineProps<{
  item: PosterTrackItem;
}>();

const emit = defineEmits<{
  (e: 'select', item: PosterTrackItem): void;
}>();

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
</script>

<template>
  <button
    type="button"
    class="poster-track-vignette"
    :class="{ 'is-highlighted': item.isHighlighted }"
    @click="emit('select', item)"
  >
    <span class="track-top-row">
      <span class="track-badge">
        <AppIcon :icon="ACTION_ICONS.history" group="actions" :size="13" />
        <span>GPS-Track</span>
      </span>
    </span>

    <span class="track-title">{{ item.title }}</span>

    <PosterMiniRouteSvg v-if="item.vignette" :vignette="item.vignette" variant="track" />
    <span v-else class="track-placeholder">Aufzeichnung</span>

    <span
      v-if="distanceLabel || durationLabel || item.authorUsername || item.authorAvatar"
      class="track-footer"
    >
      <span v-if="distanceLabel" class="track-footer-item">
        <AppIcon :icon="ACTION_ICONS.distance" group="actions" :size="12" />
        {{ distanceLabel }}
      </span>
      <span v-if="durationLabel" class="track-footer-item">
        <AppIcon :icon="ACTION_ICONS.duration" group="actions" :size="12" />
        {{ durationLabel }}
      </span>
      <span v-if="item.authorUsername || item.authorAvatar" class="track-author">
        <span v-if="item.authorAvatar" aria-hidden="true">{{ item.authorAvatar }}</span>
        <span v-if="item.authorUsername">{{ item.authorUsername }}</span>
      </span>
    </span>
  </button>
</template>

<style lang="scss" scoped>
.poster-track-vignette {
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
  .poster-track-vignette:hover {
    transform: translateY(-2px);
    box-shadow: var(--shadow-md);
  }
}

.poster-track-vignette:active {
  transform: translateY(1px) scale(0.99);
}

.poster-track-vignette:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-primary));
  outline-offset: var(--focus-ring-offset, 2px);
  box-shadow: var(--focus-ring-halo, 0 0 0 2px var(--color-surface));
}

.poster-track-vignette.is-highlighted {
  border-color: var(--color-success);
  box-shadow:
    0 0 0 2px color-mix(in srgb, var(--color-success) 35%, transparent),
    var(--shadow-sm);
}

.track-top-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-xs);
}

.track-badge {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
  padding: var(--space-2xs) var(--space-sm);
  border-radius: var(--radius-pill);
  background: var(--color-poster-lavender-soft);
  color: var(--color-poster-lavender-ink);
  font-size: var(--font-size-xs);
  font-weight: 700;
}

.track-title {
  font-family: var(--font-poster-display);
  font-size-adjust: from-font;
  font-size: var(--font-size-sm);
  font-weight: 600;
  line-height: var(--line-height-tight);
  color: var(--color-poster-ink);
  overflow-wrap: break-word;
}

.track-placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--space-sm) var(--space-md);
  @include concentric-child($fallback: var(--radius-sm), $min: var(--radius-sm), $squircle: true);
  background: var(--color-poster-canvas-alt);
  color: var(--color-poster-ink-muted);
  font-size: var(--font-size-xs);
  font-weight: 600;
}

.track-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-xs) var(--space-md);
  font-size: var(--font-size-xs);
  font-weight: 600;
  color: var(--color-poster-ink-muted);
  font-variant-numeric: tabular-nums;
}

.track-footer-item,
.track-author {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2xs);
}

@media (forced-colors: active) {
  .poster-track-vignette,
  .track-badge,
  .track-placeholder {
    border: 1px solid CanvasText;
  }
}

@media (prefers-reduced-motion: reduce) {
  .poster-track-vignette,
  .poster-track-vignette:hover,
  .poster-track-vignette:active {
    transform: none;
    transition: none;
  }
}
</style>
