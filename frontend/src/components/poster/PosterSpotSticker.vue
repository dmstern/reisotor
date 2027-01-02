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
    }"
    @click="emit('select', item)"
  >
    <span class="sticker-media" :class="{ 'has-image': Boolean(item.imageUrl) }">
      <img
        v-if="item.imageUrl"
        :src="item.imageUrl"
        :alt="item.title"
        loading="lazy"
        decoding="async"
      />
      <AppIcon v-else :icon="categoryMeta.tabler" group="categories" :size="compact ? 15 : 18" />
    </span>

    <span class="sticker-text">
      <span class="sticker-title">{{ item.title }}</span>
      <span v-if="!compact && item.category" class="sticker-category">{{ item.category }}</span>
    </span>

    <span v-if="item.done" class="sticker-badge is-done" aria-label="Besucht">
      <AppIcon :icon="ACTION_ICONS.done" group="actions" :size="12" />
    </span>
    <span v-if="item.documentCount > 0" class="sticker-badge is-doc">
      <AppIcon :icon="ACTION_ICONS.attachment" group="actions" :size="12" />
      {{ item.documentCount }}
    </span>
  </button>
</template>

<style scoped>
.poster-spot-sticker {
  display: inline-flex;
  align-items: center;
  gap: var(--space-sm);
  max-width: 100%;
  min-width: 0;
  padding: var(--space-xs) var(--space-md) var(--space-xs) var(--space-xs);
  border: 3px solid var(--color-poster-paper);
  border-radius: var(--radius-pill);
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

.poster-spot-sticker.is-compact {
  padding: var(--space-2xs) var(--space-sm) var(--space-2xs) var(--space-2xs);
  gap: var(--space-xs);
}

.poster-spot-sticker:hover {
  transform: translateY(-2px);
  box-shadow: var(--shadow-md);
}

.poster-spot-sticker:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-primary));
  outline-offset: var(--focus-ring-offset, 2px);
  box-shadow: var(--focus-ring-halo, 0 0 0 2px var(--color-surface));
}

.poster-spot-sticker.is-highlighted {
  border-color: var(--color-success);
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
  .poster-spot-sticker:hover {
    transform: none;
    transition: none;
  }
}
</style>
