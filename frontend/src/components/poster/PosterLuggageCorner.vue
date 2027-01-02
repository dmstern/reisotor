<script setup lang="ts">
import { computed, useId } from 'vue';
import AppIcon from '../AppIcon.vue';
import { ACTION_ICONS } from '../../utils/actionIcons';
import type {
  PosterLuggageCorner,
  PosterNoteItem,
  PosterPhotoItem,
  PosterSpotItem,
  PosterTourItem,
} from '../../utils/tripPosterTypes';
import PosterPolaroidStack from './PosterPolaroidStack.vue';
import PosterSpotSticker from './PosterSpotSticker.vue';
import PosterTourVignette from './PosterTourVignette.vue';

const props = withDefaults(
  defineProps<{
    luggage: PosterLuggageCorner;
    photosExpanded?: boolean;
  }>(),
  {
    photosExpanded: false,
  }
);

const emit = defineEmits<{
  (e: 'select-note', item: PosterNoteItem): void;
  (e: 'select-spot', item: PosterSpotItem): void;
  (e: 'select-tour', item: PosterTourItem): void;
  (e: 'select-photo', item: PosterPhotoItem): void;
  (e: 'toggle-photos-expand'): void;
}>();

const PHOTO_PREVIEW_LIMIT = 4;
const MAX_VISIBLE_NOTE_TAGS = 3;
const NOTE_TONE_COUNT = 2;
const headingId = useId();

const previewPhotos = computed(() => props.luggage.photos.slice(0, PHOTO_PREVIEW_LIMIT));
const hiddenPhotoCount = computed(() =>
  Math.max(0, props.luggage.photos.length - PHOTO_PREVIEW_LIMIT)
);
</script>

<template>
  <section v-if="!luggage.isEmpty" class="poster-luggage-corner" :aria-labelledby="headingId">
    <header class="luggage-header">
      <span class="luggage-icon" aria-hidden="true">
        <AppIcon :icon="ACTION_ICONS.luggage" group="actions" :size="18" />
      </span>
      <h3 :id="headingId" class="luggage-title">Reisegepäck &amp; Tipps</h3>
      <span class="luggage-count">{{ luggage.totalCount }}</span>
    </header>

    <div v-if="luggage.notes.length > 0" class="luggage-section">
      <h4 class="luggage-section-title">Notizen</h4>
      <div class="luggage-notes-grid">
        <button
          v-for="(note, idx) in luggage.notes"
          :key="note.id"
          type="button"
          class="luggage-note-card"
          :class="[
            idx % NOTE_TONE_COUNT === 0 ? 'tone-sun' : 'tone-lavender',
            { 'is-highlighted': note.isHighlighted },
          ]"
          @click="emit('select-note', note)"
        >
          <span v-if="note.title" class="note-title">{{ note.title }}</span>
          <span v-if="note.excerpt" class="note-excerpt">{{ note.excerpt }}</span>
          <span v-if="note.tags.length > 0 || note.documentCount > 0" class="note-meta">
            <span
              v-for="tag in note.tags.slice(0, MAX_VISIBLE_NOTE_TAGS)"
              :key="tag"
              class="note-tag"
            >
              <AppIcon :icon="ACTION_ICONS.tag" group="actions" :size="11" />
              {{ tag }}
            </span>
            <span v-if="note.tags.length > MAX_VISIBLE_NOTE_TAGS" class="note-tag is-more">
              +{{ note.tags.length - MAX_VISIBLE_NOTE_TAGS }}
            </span>
            <span
              v-if="note.documentCount > 0"
              class="note-doc"
              :title="note.documentCount === 1 ? '1 Anhang' : `${note.documentCount} Anhänge`"
              :aria-label="note.documentCount === 1 ? '1 Anhang' : `${note.documentCount} Anhänge`"
            >
              <AppIcon :icon="ACTION_ICONS.attachment" group="actions" :size="11" />
              {{ note.documentCount }}
            </span>
          </span>
        </button>
      </div>
    </div>

    <div v-if="luggage.spots.length > 0" class="luggage-section">
      <h4 class="luggage-section-title">Ungeplante Orte</h4>
      <div class="luggage-spots-wrap">
        <PosterSpotSticker
          v-for="spot in luggage.spots"
          :key="spot.id"
          :item="spot"
          compact
          @select="emit('select-spot', $event)"
        />
      </div>
    </div>

    <div v-if="luggage.tours.length > 0" class="luggage-section">
      <h4 class="luggage-section-title">Ungeplante Touren</h4>
      <div class="luggage-tours-grid">
        <PosterTourVignette
          v-for="tour in luggage.tours"
          :key="tour.id"
          :item="tour"
          @select="emit('select-tour', $event)"
        />
      </div>
    </div>

    <div v-if="luggage.photos.length > 0" class="luggage-section">
      <h4 class="luggage-section-title">Undatierte Fotos</h4>
      <PosterPolaroidStack
        :photos="luggage.photos"
        :preview-photos="previewPhotos"
        :hidden-photo-count="hiddenPhotoCount"
        :expanded="photosExpanded"
        compact
        @select-photo="emit('select-photo', $event)"
        @toggle-expand="emit('toggle-photos-expand')"
      />
    </div>
  </section>
</template>

<style lang="scss" scoped>
.poster-luggage-corner {
  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
  padding: var(--space-lg);
  @include concentric-parent($radius: var(--radius-lg), $inset: var(--space-lg), $border: 1.5px);
  border: 1.5px solid var(--color-poster-border);
  background:
    radial-gradient(
      circle at 95% 8%,
      color-mix(in srgb, var(--color-poster-lavender-soft) 72%, transparent),
      transparent 44%
    ),
    var(--color-poster-canvas-alt);
  color: var(--color-poster-ink);
  width: 100%;
  min-width: 0;
}

.luggage-header {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
}

.luggage-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: var(--radius-pill);
  background: var(--color-poster-sun-soft);
  color: var(--color-poster-sun-ink);
  flex-shrink: 0;
}

.luggage-title {
  margin: 0;
  font-family: var(--font-poster-display);
  font-size-adjust: from-font;
  font-size: var(--font-size-lg);
  font-weight: 700;
  line-height: var(--line-height-tight);
  color: var(--color-poster-ink);
}

.luggage-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: var(--space-2xs) var(--space-sm);
  border-radius: var(--radius-pill);
  background: var(--color-poster-paper);
  color: var(--color-poster-ink-muted);
  font-size: var(--font-size-xs);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.luggage-section {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.luggage-section-title {
  margin: 0;
  font-size: var(--font-size-xs);
  font-weight: 700;
  letter-spacing: 0.03em;
  color: var(--color-poster-ink-muted);
}

.luggage-notes-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
  gap: var(--space-sm);
}

.luggage-note-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  padding: var(--space-md);
  border: 1.5px solid var(--color-poster-border);
  @include concentric-child($fallback: var(--radius-sm), $min: var(--radius-sm), $squircle: true);
  text-align: left;
  font-family: inherit;
  cursor: pointer;
  box-shadow: var(--shadow-xs);
  min-width: 0;
  transition:
    transform var(--transition-fast),
    box-shadow var(--transition-fast),
    border-color var(--transition-fast);
}

.luggage-note-card.tone-sun {
  background: var(--color-poster-sun-soft);
  color: var(--color-poster-sun-ink);
}

.luggage-note-card.tone-lavender {
  background: var(--color-poster-lavender-soft);
  color: var(--color-poster-lavender-ink);
}

@include can-hover {
  .luggage-note-card:hover {
    transform: translateY(-2px);
    box-shadow: var(--shadow-sm);
  }
}

.luggage-note-card:active {
  transform: translateY(1px) scale(0.99);
}

.luggage-note-card:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-primary));
  outline-offset: var(--focus-ring-offset, 2px);
  box-shadow: var(--focus-ring-halo, 0 0 0 2px var(--color-surface));
}

.luggage-note-card.is-highlighted {
  border-color: var(--color-success);
  box-shadow:
    0 0 0 2px color-mix(in srgb, var(--color-success) 35%, transparent),
    var(--shadow-xs);
}

.note-title {
  font-weight: 700;
  font-size: var(--font-size-sm);
  line-height: var(--line-height-tight);
  color: var(--color-poster-ink);
  overflow-wrap: break-word;
}

.note-excerpt {
  font-size: var(--font-size-xs);
  line-height: var(--line-height-normal);
  color: var(--color-poster-ink);
  text-wrap: pretty;
  overflow-wrap: break-word;
}

.note-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-xs);
  margin-top: auto;
}

.note-tag,
.note-doc {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2xs);
  padding: var(--space-2xs) var(--space-xs);
  border-radius: var(--radius-pill);
  background: var(--color-poster-paper);
  color: var(--color-poster-ink-muted);
  font-size: var(--font-size-xs);
  font-weight: 600;
}

.luggage-spots-wrap {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-sm);
}

.luggage-tours-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: var(--space-sm);
}

@media (forced-colors: active) {
  .poster-luggage-corner,
  .luggage-note-card,
  .luggage-count,
  .note-tag,
  .note-doc {
    border: 1px solid CanvasText;
  }
}

@media (prefers-reduced-motion: reduce) {
  .luggage-note-card,
  .luggage-note-card:hover,
  .luggage-note-card:active {
    transform: none;
    transition: none;
  }
}
</style>
