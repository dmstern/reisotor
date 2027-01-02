<script setup lang="ts">
import { computed } from 'vue';
import AppIcon from '../AppIcon.vue';
import { ACTION_ICONS } from '../../utils/actionIcons';
import { spotCategoryMeta } from '../../utils/spotCategory';
import type { PosterSpotItem } from '../../utils/tripPosterTypes';

const props = withDefaults(
  defineProps<{
    item: PosterSpotItem;
    compact?: boolean;
  }>(),
  {
    compact: false,
  }
);

const emit = defineEmits<{
  (e: 'select', item: PosterSpotItem): void;
}>();

const categoryMeta = computed(() => spotCategoryMeta(props.item.category));
</script>

<template>
  <button
    type="button"
    class="poster-spot-sticker"
    :class="{
      'is-compact': compact,
      'is-done': item.done,
      'is-highlighted': item.isHighlighted,
      'has-end-badge': item.done || item.documentCount > 0,
    }"
    @click="emit('select', item)"
  >
    <span class="sticker-media" :class="{ 'has-image': Boolean(item.imageUrl) }">
      <img v-if="item.imageUrl" :src="item.imageUrl" alt="" loading="lazy" decoding="async" />
      <AppIcon v-else :icon="categoryMeta.tabler" group="categories" :size="compact ? 15 : 18" />
    </span>

    <span class="sticker-text">
      <span class="sticker-title">{{ item.title }}</span>
      <span v-if="!compact && item.category" class="sticker-category">{{ item.category }}</span>
    </span>

    <span v-if="item.done" class="sticker-badge is-done" title="Besucht" aria-label="Besucht">
      <AppIcon :icon="ACTION_ICONS.done" group="actions" :size="12" />
    </span>
    <span
      v-if="item.documentCount > 0"
      class="sticker-badge is-doc"
      :title="item.documentCount === 1 ? '1 Anhang' : `${item.documentCount} Anhänge`"
      :aria-label="item.documentCount === 1 ? '1 Anhang' : `${item.documentCount} Anhänge`"
    >
      <AppIcon :icon="ACTION_ICONS.attachment" group="actions" :size="12" />
      {{ item.documentCount }}
    </span>
  </button>
</template>

<style lang="scss" scoped>
.poster-spot-sticker {
  display: inline-flex;
  align-items: center;
  gap: var(--space-sm);
  max-width: 100%;
  min-width: 0;
  @include concentric-pill(
    $padding-block: var(--space-xs),
    $padding-inline: var(--space-md),
    $circle-start: true,
    $circle-end: false
  );
  border: 3px solid var(--color-poster-paper);
  background: var(--color-poster-sky-soft);
  color: var(--color-poster-sky-ink);
  box-shadow: var(--shadow-sm);
  cursor: pointer;
  text-align: left;
  font-family: inherit;
  transition:
    transform var(--transition-fast),
    box-shadow var(--transition-fast),
    border-color var(--transition-fast);
}

.poster-spot-sticker.has-end-badge {
  @include concentric-pill(
    $padding-block: var(--space-xs),
    $padding-inline: var(--space-md),
    $circle-start: true,
    $circle-end: true
  );
}

.poster-spot-sticker.is-compact {
  @include concentric-pill(
    $padding-block: var(--space-2xs),
    $padding-inline: var(--space-sm),
    $circle-start: true,
    $circle-end: false
  );
  gap: var(--space-xs);
  @include touch-target($expand: true);
}

.poster-spot-sticker.is-compact.has-end-badge {
  @include concentric-pill(
    $padding-block: var(--space-2xs),
    $padding-inline: var(--space-sm),
    $circle-start: true,
    $circle-end: true
  );
}

@include can-hover {
  .poster-spot-sticker:hover {
    transform: translateY(-2px);
    box-shadow: var(--shadow-md);
  }
}

.poster-spot-sticker:active {
  transform: translateY(1px) scale(0.99);
}

.poster-spot-sticker:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-primary));
  outline-offset: var(--focus-ring-offset, 2px);
  box-shadow: var(--focus-ring-halo, 0 0 0 2px var(--color-surface));
}

.poster-spot-sticker.is-highlighted {
  border-color: var(--color-success);
  box-shadow:
    0 0 0 2px color-mix(in srgb, var(--color-success) 35%, transparent),
    var(--shadow-sm);
}

.poster-spot-sticker.is-done {
  background: var(--color-poster-teal-soft);
  color: var(--color-poster-teal-ink);
}

.sticker-media {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  flex-shrink: 0;
  border-radius: var(--radius-pill);
  overflow: hidden;
  background: var(--color-poster-paper);
  color: var(--color-poster-ink);
}

.is-compact .sticker-media {
  width: 26px;
  height: 26px;
}

.sticker-media img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.sticker-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.sticker-title {
  font-size: var(--font-size-sm);
  font-weight: 700;
  line-height: var(--line-height-tight);
  overflow-wrap: break-word;
}

.is-compact .sticker-title {
  font-size: var(--font-size-xs);
}

.sticker-category {
  font-size: var(--font-size-xs);
  color: var(--color-poster-ink-muted);
  line-height: var(--line-height-tight);
}

.sticker-badge {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2xs);
  padding: var(--space-2xs) var(--space-xs);
  border-radius: var(--radius-pill);
  font-size: var(--font-size-xs);
  font-weight: 700;
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
}

.sticker-badge.is-done {
  width: 24px;
  height: 24px;
  padding: 0;
  justify-content: center;
  background: var(--color-poster-paper);
  color: var(--color-poster-teal-ink);
}

.sticker-badge.is-doc {
  background: var(--color-poster-paper);
  color: var(--color-poster-ink-muted);
}

@media (forced-colors: active) {
  .poster-spot-sticker,
  .sticker-badge {
    border: 1px solid CanvasText;
  }
}

@media (prefers-reduced-motion: reduce) {
  .poster-spot-sticker,
  .poster-spot-sticker:hover,
  .poster-spot-sticker:active {
    transform: none;
    transition: none;
  }
}
</style>
