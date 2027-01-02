<script setup lang="ts">
import AppIcon from '../AppIcon.vue';
import { SECTION_ICON_DEFS } from '../../utils/sectionIcons';
import type { PosterDiaryItem } from '../../utils/tripPosterTypes';

defineProps<{
  item: PosterDiaryItem;
}>();

const emit = defineEmits<{
  (e: 'select', item: PosterDiaryItem): void;
}>();
</script>

<template>
  <button
    type="button"
    class="poster-postcard"
    :class="{ 'is-highlighted': item.isHighlighted }"
    @click="emit('select', item)"
  >
    <span class="postcard-stamp" aria-hidden="true">
      <AppIcon :icon="SECTION_ICON_DEFS.diary" group="navigation" :size="16" />
    </span>
    <span class="postcard-postmark" aria-hidden="true" />

    <span class="postcard-body">
      <span v-if="item.title" class="postcard-title">{{ item.title }}</span>
      <span v-if="item.excerpt" class="postcard-excerpt">{{ item.excerpt }}</span>
    </span>

    <span class="postcard-footer">
      <span v-if="item.authorUsername || item.authorAvatar" class="postcard-author">
        <span v-if="item.authorAvatar" class="postcard-avatar" aria-hidden="true">
          {{ item.authorAvatar }}
        </span>
        <span v-if="item.authorUsername">{{ item.authorUsername }}</span>
      </span>

      <span class="postcard-badges">
        <span
          v-if="item.photoIds.length > 0"
          class="postcard-photo-count"
          :title="item.photoIds.length === 1 ? '1 Foto' : `${item.photoIds.length} Fotos`"
          :aria-label="item.photoIds.length === 1 ? '1 Foto' : `${item.photoIds.length} Fotos`"
        >
          <AppIcon :icon="SECTION_ICON_DEFS.photos" group="navigation" :size="12" />
          {{ item.photoIds.length }}
        </span>
        <span v-if="item.isTruncated" class="postcard-read-more">Mehr lesen</span>
      </span>
    </span>
  </button>
</template>

<style lang="scss" scoped>
.poster-postcard {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  width: 100%;
  min-width: 0;
  padding: var(--space-md) var(--space-lg);
  border: 2px solid var(--color-poster-border);
  border-left: 5px solid var(--color-poster-sky);
  border-radius: var(--radius-md-squircle);
  corner-shape: squircle;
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
  .poster-postcard:hover {
    transform: translateY(-2px);
    box-shadow: var(--shadow-md);
  }
}

.poster-postcard:active {
  transform: translateY(1px) scale(0.99);
}

.poster-postcard:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-primary));
  outline-offset: var(--focus-ring-offset, 2px);
  box-shadow: var(--focus-ring-halo, 0 0 0 2px var(--color-surface));
}

.poster-postcard.is-highlighted {
  border-color: var(--color-success);
  box-shadow:
    0 0 0 2px color-mix(in srgb, var(--color-success) 35%, transparent),
    var(--shadow-sm);
}

.postcard-stamp {
  position: absolute;
  top: var(--space-sm);
  right: var(--space-sm);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 38px;
  border-radius: var(--radius-2xs);
  background: var(--color-poster-coral-soft);
  color: var(--color-poster-coral-ink);
  border: 2px solid var(--color-poster-paper);
  box-shadow: 0 0 0 1px var(--color-poster-coral);
  transform: rotate(4deg);
}

.postcard-postmark {
  position: absolute;
  top: var(--space-lg);
  right: 34px;
  width: 28px;
  height: 28px;
  border-radius: var(--radius-pill);
  border: 1.5px solid color-mix(in srgb, var(--color-poster-ink-muted) 42%, transparent);
  pointer-events: none;
}

.postcard-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  padding-right: 48px;
  min-width: 0;
}

.postcard-title {
  font-family: var(--font-poster-display);
  font-size-adjust: from-font;
  font-size: var(--font-size-md);
  font-weight: 600;
  line-height: var(--line-height-tight);
  color: var(--color-poster-ink);
  overflow-wrap: break-word;
}

.postcard-excerpt {
  font-family: var(--font-diary);
  font-size: var(--font-size-sm);
  line-height: var(--line-height-normal);
  color: var(--color-poster-ink);
  text-wrap: pretty;
  overflow-wrap: break-word;
}

.postcard-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-xs) var(--space-sm);
  font-size: var(--font-size-xs);
  color: var(--color-poster-ink-muted);
}

.postcard-author {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
  font-weight: 600;
}

.postcard-avatar {
  line-height: var(--line-height-none);
}

.postcard-badges {
  display: inline-flex;
  align-items: center;
  gap: var(--space-sm);
}

.postcard-photo-count {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2xs);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.postcard-read-more {
  color: var(--color-poster-sky-ink);
  background: var(--color-poster-sky-soft);
  padding: var(--space-2xs) var(--space-sm);
  border-radius: var(--radius-pill);
  font-weight: 700;
}

@media (forced-colors: active) {
  .poster-postcard,
  .postcard-stamp,
  .postcard-read-more {
    border: 1px solid CanvasText;
  }
}

@media (prefers-reduced-motion: reduce) {
  .poster-postcard,
  .poster-postcard:hover,
  .poster-postcard:active,
  .postcard-stamp {
    transform: none;
    transition: none;
  }
}
</style>
