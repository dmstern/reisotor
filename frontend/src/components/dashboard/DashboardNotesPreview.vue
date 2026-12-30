<script setup lang="ts">
import { computed } from 'vue';
import type { Note } from '../../api/types';
import { stripHtml } from '../../utils/richText';

const props = defineProps<{
  notes: Note[];
}>();

const latestNote = computed(() => {
  if (!props.notes.length) {
    return null;
  }

  return props.notes[0];
});

const MAX_PRIMARY_NOTE_PREVIEW_CHARS = 72;
const MAX_SECONDARY_NOTE_PREVIEW_CHARS = 44;
const MAX_VISIBLE_NOTES = 5;

const noteCount = computed(() => props.notes.length);
const isEmpty = computed(() => noteCount.value === 0);

const backgroundLayers = computed(() => {
  const visibleCount = Math.min(noteCount.value, MAX_VISIBLE_NOTES);
  const backCount = Math.max(visibleCount - 1, 0);
  return Array.from({ length: backCount }, (_, index) => backCount - index);
});

const overflowCount = computed(() => Math.max(noteCount.value - MAX_VISIBLE_NOTES, 0));

const previewText = computed(() => {
  if (!latestNote.value) {
    return 'Notiz schreiben… ✍️';
  }

  const text = latestNote.value.title?.trim() || stripHtml(latestNote.value.content);
  return text ? text.slice(0, MAX_PRIMARY_NOTE_PREVIEW_CHARS) : 'Notiz';
});

const secondPreviewText = computed(() => {
  if (props.notes.length > 1) {
    const second = props.notes[1];
    const text = second.title?.trim() || stripHtml(second.content);
    return text ? text.slice(0, MAX_SECONDARY_NOTE_PREVIEW_CHARS) : '';
  }

  if (latestNote.value?.title?.trim() && latestNote.value.content) {
    const text = stripHtml(latestNote.value.content);
    return text ? text.slice(0, MAX_SECONDARY_NOTE_PREVIEW_CHARS) : '';
  }

  return '';
});
</script>

<template>
  <div class="notes-preview-stage" aria-hidden="true">
    <!-- Dynamische Hintergrund-Notizzettel passend zur tatsächlichen Anzahl -->
    <div
      v-for="layer in backgroundLayers"
      :key="layer"
      class="sticky-note"
      :class="`back-note-${layer}`"
    />

    <!-- Oberer Notizzettel (gelbes Post-It oder leerer Platzhalter) -->
    <div class="sticky-note top-note" :class="{ 'is-empty': isEmpty }">
      <!-- Washi-Tape am oberen Rand -->
      <div class="washi-tape" />

      <!-- Eselsohr / Papierecke unten rechts -->
      <div v-if="!isEmpty" class="curl-corner" />

      <!-- Linierte Notizzeilen -->
      <div class="note-lines">
        <span class="note-line" />
        <span class="note-line" />
        <span class="note-line" />
      </div>

      <!-- Vorschautext -->
      <div class="note-body">
        <p class="note-text">{{ previewText }}</p>
        <p v-if="secondPreviewText" class="note-subtext">· {{ secondPreviewText }}</p>
      </div>

      <!-- Hinweis auf weitere Notizen bei mehr als 5 -->
      <span v-if="overflowCount > 0" class="overflow-badge">+{{ overflowCount }}</span>
    </div>
  </div>
</template>

<style lang="scss" scoped>
@use './previewHover' as *;

.notes-preview-stage {
  position: relative;
  width: 100%;
  max-width: 196px;
  height: auto;
  min-height: 108px;
  margin: 0 auto;
  perspective: 600px;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: auto;
  user-select: none;
}

.sticky-note {
  position: absolute;
  width: 146px;
  height: 98px;
  border-radius: var(--radius-2xs);
  box-shadow:
    0 4px 10px rgba(0, 0, 0, 0.12),
    0 1px 3px rgba(0, 0, 0, 0.08);
  @include preview-spring-and(box-shadow, 0.24s, $preview-duration);
}

.back-note-4 {
  background: var(--color-like-tint);
  border: 1px solid color-mix(in srgb, var(--color-like-border) 45%, transparent);
  transform: rotate(-10deg) translate(-8px, 4px);
  z-index: 1;
  transition-delay: 125ms, 0ms;
}

.back-note-3 {
  background: var(--color-primary-tint);
  border: 1px solid color-mix(in srgb, var(--color-primary) 35%, transparent);
  transform: rotate(9deg) translate(7px, 2px);
  z-index: 2;
  transition-delay: 95ms, 0ms;
}

.back-note-2 {
  background: var(--color-travel-tint);
  border: 1px solid var(--color-travel-border);
  transform: rotate(-6deg) translate(-4px, 2px);
  z-index: 3;
  transition-delay: 65ms, 0ms;
}

.back-note-1 {
  background: var(--color-tour-tint);
  border: 1px solid var(--color-tour-border);
  transform: rotate(5deg) translate(3px, -1px);
  z-index: 4;
  transition-delay: 35ms, 0ms;
}

.top-note {
  background: var(--color-highlight);
  border: 1px solid var(--color-highlight-border);
  transform: rotate(-1.5deg);
  z-index: 5;
  padding: 12px 7px 6px 8px;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
}

.top-note.is-empty {
  border-style: dashed;
  border-color: rgba(161, 98, 7, 0.35);
  background: color-mix(in srgb, var(--color-highlight) 70%, transparent);
}

:root[data-theme='dark'] .top-note.is-empty {
  border-color: rgba(250, 204, 21, 0.3);
  background: color-mix(in srgb, var(--color-highlight) 55%, transparent);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .top-note.is-empty {
    border-color: rgba(250, 204, 21, 0.3);
    background: color-mix(in srgb, var(--color-highlight) 55%, transparent);
  }
}

.overflow-badge {
  position: absolute;
  bottom: -5px;
  left: -6px;
  padding: 1px 4px;
  border-radius: var(--radius-pill);
  background: var(--color-surface);
  border: 1px solid var(--color-highlight-border);
  color: #713f12;
  font-size: 0.44rem;
  font-weight: 800;
  line-height: 1.2;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.14);
  z-index: 6;
  @include preview-spring-transform($preview-duration-fast, 60ms);
}

:root[data-theme='dark'] .overflow-badge {
  color: #fef08a;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .overflow-badge {
    color: #fef08a;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
  }
}

/* Washi-Tape Klebestreifen */
.washi-tape {
  position: absolute;
  top: -6px;
  left: 50%;
  transform: translateX(-50%) rotate(1deg);
  width: 32px;
  height: 12px;
  background: rgba(255, 255, 255, 0.7);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.12);
  border-left: 1px dashed rgba(0, 0, 0, 0.15);
  border-right: 1px dashed rgba(0, 0, 0, 0.15);
  backdrop-filter: blur(1px);
  z-index: 4;
  @include preview-spring-transform($preview-duration-fast, 30ms);
}

:root[data-theme='dark'] .washi-tape {
  background: rgba(255, 255, 255, 0.25);
  border-color: rgba(255, 255, 255, 0.3);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .washi-tape {
    background: rgba(255, 255, 255, 0.25);
    border-color: rgba(255, 255, 255, 0.3);
  }
}

/* Umgebogene Papierecke unten rechts */
.curl-corner {
  position: absolute;
  bottom: 0;
  right: 0;
  width: 14px;
  height: 14px;
  background:
    linear-gradient(135deg, transparent 50%, rgba(0, 0, 0, 0.09) 50%),
    linear-gradient(315deg, transparent 50%, #fde047 50%);
  border-top-left-radius: 3px;
  box-shadow: -1px -1px 3px rgba(0, 0, 0, 0.12);
  transform-origin: bottom right;
  @include preview-spring-transform($preview-duration, 50ms);
}

:root[data-theme='dark'] .curl-corner {
  background:
    linear-gradient(135deg, transparent 50%, rgba(0, 0, 0, 0.4) 50%),
    linear-gradient(315deg, transparent 50%, #854d0e 50%);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .curl-corner {
    background:
      linear-gradient(135deg, transparent 50%, rgba(0, 0, 0, 0.4) 50%),
      linear-gradient(315deg, transparent 50%, #854d0e 50%);
  }
}

.note-lines {
  position: absolute;
  top: 22px;
  left: 10px;
  right: 10px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  pointer-events: none;
}

.note-line {
  height: 1px;
  background: rgba(202, 138, 4, 0.22);
}

:root[data-theme='dark'] .note-line {
  background: rgba(250, 204, 21, 0.15);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .note-line {
    background: rgba(250, 204, 21, 0.15);
  }
}

.note-body {
  position: relative;
  z-index: 2;
  margin-top: 6px;
}

.note-text {
  font-size: 0.7rem;
  font-weight: 700;
  color: #713f12;
  line-height: var(--line-height-snug);
  margin: 0;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  max-width: none;
  font-family: inherit;
}

:root[data-theme='dark'] .note-text {
  color: #fef08a;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .note-text {
    color: #fef08a;
  }
}

.note-subtext {
  font-size: 0.6rem;
  color: #a16207;
  margin: 5px 0 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: none;
}

:root[data-theme='dark'] .note-subtext {
  color: #ca8a04;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .note-subtext {
    color: #ca8a04;
  }
}

/* Hover-Interaktion über Elternelement */
@include tile-hover-motion('.notes-preview-stage') {
  .top-note {
    transform: translateY(-5px) rotate(1.5deg) scale(1.03);
    box-shadow:
      0 8px 18px rgba(0, 0, 0, 0.16),
      0 2px 4px rgba(0, 0, 0, 0.1);
  }

  .curl-corner {
    transform: scale(1.38);
  }

  .washi-tape {
    transform: translateX(-50%) rotate(-1.5deg);
  }

  .back-note-1 {
    transform: rotate(9deg) translate(9px, -3px);
  }

  .back-note-2 {
    transform: rotate(-10deg) translate(-10px, 3px);
  }

  .back-note-3 {
    transform: rotate(14deg) translate(13px, 4px);
  }

  .back-note-4 {
    transform: rotate(-15deg) translate(-14px, 6px);
  }

  .overflow-badge {
    transform: scale(1.12) translateY(-1px);
  }
}
</style>
