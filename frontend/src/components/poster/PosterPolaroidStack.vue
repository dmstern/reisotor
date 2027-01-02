<script setup lang="ts">
import { computed } from 'vue';
import AppIcon from '../AppIcon.vue';
import Button from '../primitives/Button.vue';
import { ACTION_ICONS } from '../../utils/actionIcons';
import { SECTION_ICON_DEFS } from '../../utils/sectionIcons';
import type { PosterPhotoItem } from '../../utils/tripPosterTypes';

const props = withDefaults(
  defineProps<{
    photos: PosterPhotoItem[];
    previewPhotos?: PosterPhotoItem[];
    hiddenPhotoCount?: number;
    expanded?: boolean;
    compact?: boolean;
  }>(),
  {
    hiddenPhotoCount: 0,
    expanded: false,
    compact: false,
  }
);

const emit = defineEmits<{
  (e: 'select-photo', photo: PosterPhotoItem): void;
  (e: 'toggle-expand'): void;
}>();

const TAPE_VARIANT_COUNT = 3;

const visiblePhotos = computed(() =>
  props.expanded ? props.photos : (props.previewPhotos ?? props.photos)
);

const effectiveHiddenCount = computed(() =>
  props.hiddenPhotoCount > 0
    ? props.hiddenPhotoCount
    : Math.max(0, props.photos.length - (props.previewPhotos?.length ?? props.photos.length))
);

const morePhotosLabel = computed(() =>
  effectiveHiddenCount.value === 1 ? '+1 Foto' : `+${effectiveHiddenCount.value} Fotos`
);

const showMoreButton = computed(() => !props.expanded && effectiveHiddenCount.value > 0);
const showCollapseButton = computed(() => props.expanded && effectiveHiddenCount.value > 0);

function photoAlt(photo: PosterPhotoItem): string {
  if (photo.caption?.trim() || photo.locationName?.trim()) {
    return '';
  }

  return 'Reisefoto';
}
</script>

<template>
  <div class="poster-polaroid-stack" :class="{ 'is-compact': compact, 'is-expanded': expanded }">
    <div class="polaroid-grid">
      <button
        v-for="(photo, idx) in visiblePhotos"
        :key="photo.key"
        type="button"
        class="poster-polaroid"
        :class="[
          `tilt-${photo.tiltIndex}`,
          `tape-${idx % TAPE_VARIANT_COUNT}`,
          { 'is-highlighted': photo.isHighlighted },
        ]"
        @click="emit('select-photo', photo)"
      >
        <span class="polaroid-frame">
          <img :src="photo.thumbUrl" :alt="photoAlt(photo)" loading="lazy" decoding="async" />
        </span>
        <span v-if="photo.caption || photo.locationName" class="polaroid-caption">
          {{ photo.caption || photo.locationName }}
        </span>
        <span v-if="photo.likeCount > 0 || photo.commentCount > 0" class="polaroid-meta">
          <span
            v-if="photo.likeCount > 0"
            class="polaroid-meta-item"
            :title="`${photo.likeCount} Gefällt mir`"
            :aria-label="`${photo.likeCount} Gefällt mir`"
          >
            <AppIcon :icon="ACTION_ICONS.liked" group="actions" :size="12" />
            {{ photo.likeCount }}
          </span>
          <span
            v-if="photo.commentCount > 0"
            class="polaroid-meta-item"
            :title="`${photo.commentCount} Kommentare`"
            :aria-label="`${photo.commentCount} Kommentare`"
          >
            <AppIcon :icon="ACTION_ICONS.comment" group="actions" :size="12" />
            {{ photo.commentCount }}
          </span>
        </span>
      </button>

      <button
        v-if="showMoreButton"
        type="button"
        class="polaroid-more-btn"
        :aria-expanded="expanded"
        @click="emit('toggle-expand')"
      >
        <span class="polaroid-more-icon" aria-hidden="true">
          <AppIcon :icon="SECTION_ICON_DEFS.photos" group="navigation" :size="20" />
        </span>
        <span class="polaroid-more-count">{{ morePhotosLabel }}</span>
        <span class="polaroid-more-hint">Alle auffächern</span>
      </button>
    </div>

    <div v-if="showCollapseButton" class="polaroid-stack-actions">
      <Button
        variant="secondary"
        shape="pill"
        size="xs"
        :icon="ACTION_ICONS.foldUp"
        :aria-expanded="expanded"
        class="polaroid-collapse-btn"
        @click="emit('toggle-expand')"
      >
        Stapel wieder schließen
      </Button>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.poster-polaroid-stack {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  width: 100%;
  min-width: 0;
}

.polaroid-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
  gap: var(--space-md);
  align-items: start;
}

.is-compact .polaroid-grid {
  grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
  gap: var(--space-sm);
}

.poster-polaroid {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  padding: var(--space-sm) var(--space-sm) var(--space-md);
  border: 1px solid var(--color-poster-border);
  border-radius: var(--radius-xs);
  background: var(--color-poster-paper);
  color: var(--color-poster-ink);
  box-shadow: var(--shadow-card-polaroid);
  cursor: pointer;
  text-align: left;
  font-family: inherit;
  min-width: 0;
  transition:
    transform var(--transition-fast),
    box-shadow var(--transition-fast),
    border-color var(--transition-fast);
}

.poster-polaroid::before {
  content: '';
  position: absolute;
  top: -7px;
  left: 50%;
  width: 44px;
  height: 13px;
  transform: translateX(-50%) rotate(-3deg);
  border-radius: 2px;
  background: var(--color-poster-tape-a);
  pointer-events: none;
}

.poster-polaroid.tape-1::before {
  background: var(--color-poster-tape-b);
  transform: translateX(-50%) rotate(4deg);
}

.poster-polaroid.tape-2::before {
  background: var(--color-poster-tape-c);
  transform: translateX(-50%) rotate(-2deg);
}

.poster-polaroid.tilt-0 {
  transform: rotate(-1.6deg);
}

.poster-polaroid.tilt-1 {
  transform: rotate(1.3deg);
}

.poster-polaroid.tilt-2 {
  transform: rotate(-0.8deg);
}

.poster-polaroid.tilt-3 {
  transform: rotate(1.9deg);
}

@include can-hover {
  .poster-polaroid:hover {
    transform: translateY(-3px) rotate(0deg);
    box-shadow: var(--shadow-card-polaroid-hover);
    z-index: 2;
  }
}

.poster-polaroid:active {
  transform: translateY(1px) scale(0.99);
}

.poster-polaroid:focus-visible,
.polaroid-more-btn:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-primary));
  outline-offset: var(--focus-ring-offset, 2px);
  box-shadow: var(--focus-ring-halo, 0 0 0 2px var(--color-surface));
}

.poster-polaroid.is-highlighted {
  border-color: var(--color-success);
  box-shadow:
    0 0 0 2px color-mix(in srgb, var(--color-success) 35%, transparent),
    var(--shadow-card-polaroid);
}

.polaroid-frame {
  display: block;
  width: 100%;
  aspect-ratio: 4 / 3;
  overflow: hidden;
  border-radius: var(--radius-2xs);
  background: var(--color-poster-canvas-alt);
}

.polaroid-frame img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.polaroid-caption {
  font-family: var(--font-diary);
  font-size: var(--font-size-xs);
  line-height: var(--line-height-snug);
  color: var(--color-poster-ink);
  overflow-wrap: break-word;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.polaroid-meta {
  display: inline-flex;
  align-items: center;
  gap: var(--space-sm);
  font-size: var(--font-size-xs);
  color: var(--color-poster-ink-muted);
  font-variant-numeric: tabular-nums;
}

.polaroid-meta-item {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2xs);
}

.polaroid-more-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-xs);
  min-height: 118px;
  padding: var(--space-md);
  border: 2px solid var(--color-poster-berry);
  border-radius: var(--radius-sm-squircle);
  corner-shape: squircle;
  background: var(--color-poster-berry-soft);
  color: var(--color-poster-berry-ink);
  font-family: inherit;
  cursor: pointer;
  box-shadow:
    4px 4px 0 var(--color-poster-paper),
    5px 5px 0 var(--color-poster-border-strong);
  transition:
    transform var(--transition-fast),
    box-shadow var(--transition-fast);
}

@include can-hover {
  .polaroid-more-btn:hover {
    transform: translateY(-2px);
  }
}

.polaroid-more-btn:active {
  transform: translateY(1px) scale(0.99);
}

.polaroid-more-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.polaroid-more-count {
  font-family: var(--font-poster-display);
  font-size-adjust: from-font;
  font-size: var(--font-size-md);
  font-weight: 700;
  line-height: var(--line-height-tight);
}

.polaroid-more-hint {
  font-size: var(--font-size-xs);
  font-weight: 600;
}

.polaroid-stack-actions {
  display: flex;
  justify-content: flex-start;
}

@media (forced-colors: active) {
  .poster-polaroid,
  .polaroid-more-btn {
    border: 1px solid CanvasText;
  }
}

@media (prefers-reduced-motion: reduce) {
  .poster-polaroid,
  .poster-polaroid.tilt-0,
  .poster-polaroid.tilt-1,
  .poster-polaroid.tilt-2,
  .poster-polaroid.tilt-3,
  .poster-polaroid:hover,
  .poster-polaroid:active,
  .polaroid-more-btn,
  .polaroid-more-btn:hover,
  .polaroid-more-btn:active {
    transform: none;
    transition: none;
  }
}
</style>
