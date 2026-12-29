<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import type { Note } from '../../api/types';
import Card from '../primitives/Card.vue';
import Badge from '../primitives/Badge.vue';
import DraftBadge from '../DraftBadge.vue';
import PendingSyncBadge from '../PendingSyncBadge.vue';
import EditButton from '../EditButton.vue';
import RichTextDisplay from '../RichTextDisplay.vue';
import FileAttachments from '../FileAttachments.vue';
import SocialRow from '../SocialRow.vue';

const TRUNCATION_TOLERANCE_PX = 2;

const props = withDefaults(
  defineProps<{
    note: Note;
    authorLabel: string;
    dateLabel: string;
    likeCount: number;
    liked: boolean;
    commentCount: number;
    highlight: boolean;
    staggerDelay?: number;
    isTagFiltered: (tag: string) => boolean;
  }>(),
  { staggerDelay: 0 }
);

const emit = defineEmits<{
  (e: 'open-view', note: Note): void;
  (e: 'open-comments', note: Note): void;
  (e: 'edit', note: Note): void;
  (e: 'toggle-like', noteId: number): void;
  (e: 'toggle-tag', tag: string): void;
  (e: 'update:content', note: Note, html: string): void;
}>();

const contentPreviewRef = ref<HTMLElement | null>(null);
const isTruncated = ref(false);
let resizeObserver: ResizeObserver | null = null;

const untitledAriaLabel = computed(() =>
  props.note.is_draft ? 'Entwurf bearbeiten' : 'Notiz öffnen'
);

function updateTruncation() {
  const containerEl = contentPreviewRef.value;

  if (!containerEl) {
    isTruncated.value = false;
    return;
  }

  const childHeight = containerEl.firstElementChild?.getBoundingClientRect().height ?? 0;
  isTruncated.value =
    Math.max(containerEl.scrollHeight, childHeight) >
    containerEl.clientHeight + TRUNCATION_TOLERANCE_PX;
}

function setupObserver() {
  resizeObserver?.disconnect();
  resizeObserver = null;

  const containerEl = contentPreviewRef.value;

  if (!containerEl || typeof ResizeObserver === 'undefined') {
    return;
  }

  resizeObserver = new ResizeObserver(() => {
    updateTruncation();
  });
  resizeObserver.observe(containerEl);

  if (containerEl.firstElementChild) {
    resizeObserver.observe(containerEl.firstElementChild);
  }
}

onMounted(() => {
  nextTick(() => {
    updateTruncation();
    setupObserver();
  });
});

watch(
  () => [props.note.content, props.note.content_format],
  () => {
    nextTick(() => {
      updateTruncation();
      setupObserver();
    });
  }
);

onUnmounted(() => {
  resizeObserver?.disconnect();
  resizeObserver = null;
});
</script>

<template>
  <Card
    tag="article"
    class="note-card animate-cascade"
    interactive
    :button-role="false"
    :highlight="highlight"
    :style="{ '--stagger-delay': `${staggerDelay}ms` }"
  >
    <div class="note-body">
      <div class="note-head">
        <h3 v-if="note.title" class="note-title">
          <button type="button" class="note-card-trigger" @click="emit('open-view', note)">
            {{ note.title }}
          </button>
        </h3>
        <button
          v-else
          type="button"
          class="note-card-trigger note-card-trigger--untitled"
          :aria-label="untitledAriaLabel"
          @click="emit('open-view', note)"
        />
        <div
          v-if="note.is_draft || note._pending"
          class="note-badges"
          :class="{ 'note-badges--below': Boolean(note.title) }"
        >
          <DraftBadge v-if="note.is_draft" />
          <PendingSyncBadge v-if="note._pending" />
        </div>
        <div class="note-actions">
          <EditButton size="md" shape="squircle" variant="ghost" @click="emit('edit', note)" />
        </div>
      </div>

      <div
        ref="contentPreviewRef"
        class="note-content-preview"
        :class="{ 'is-truncated': isTruncated }"
      >
        <RichTextDisplay
          class="content"
          :content="note.content"
          :format="note.content_format"
          interactive
          @update:content="(html) => emit('update:content', note, html)"
        />
      </div>

      <FileAttachments
        domain="notes"
        :entity-id="note.id"
        :editable="false"
        collapsed
        class="note-attachments"
      />

      <div class="note-bottom">
        <div v-if="note.tags?.length" class="note-tags">
          <Badge
            v-for="tag in note.tags"
            :key="tag"
            as="button"
            class="note-tag"
            :variant="isTagFiltered(tag) ? 'primary' : 'default'"
            :aria-pressed="isTagFiltered(tag)"
            :title="
              isTagFiltered(tag)
                ? `Filter nach „${tag}“ aufheben`
                : `Notizen mit dem Tag „${tag}“ zeigen`
            "
            @click.stop="emit('toggle-tag', tag)"
          >
            {{ tag }}
          </Badge>
        </div>
        <div class="note-footer">
          <p class="meta">{{ authorLabel }} · {{ dateLabel }}</p>
          <SocialRow
            class="note-social"
            :like-count="likeCount"
            :liked="liked"
            :comment-count="commentCount"
            :comments-open="false"
            @toggle-like="emit('toggle-like', note.id)"
            @toggle-comments="emit('open-comments', note)"
          />
        </div>
      </div>
    </div>
  </Card>
</template>

<style lang="scss" scoped>
.note-card {
  display: flex;
  flex-direction: column;
}

.note-card:has(.note-card-trigger:focus-visible) {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-primary));
  outline-offset: var(--focus-ring-offset, 2px);
  box-shadow: var(--focus-ring-halo, 0 0 0 2px var(--color-surface));
}

.note-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
  flex: 1;
}

.note-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-xs) var(--space-sm);
}

/* position: static ist Pflicht, damit der gestreckte Trigger-::after die gesamte .note-card abdeckt. */
.note-title {
  flex: 1;
  min-width: 0;
  margin: 0;
  font-size: var(--font-size-md);
  color: var(--color-primary-dark);
  overflow-wrap: break-word;
  position: static;
}

.note-card-trigger {
  background: none;
  border: none;
  padding: 0;
  font: inherit;
  color: inherit;
  text-align: left;
  cursor: pointer;
}

.note-card-trigger:focus-visible {
  outline: none;
}

.note-card-trigger:not(.note-card-trigger--untitled)::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 0;
}

/* Ohne Titel deckt der Button selbst die gesamte Karte ab (kein clip-path, der sonst ::after abschneidet). */
.note-card-trigger--untitled {
  position: absolute;
  inset: 0;
  z-index: 0;
  width: 100%;
  height: 100%;
  border-radius: inherit;
}

/* Eigenständige interaktive Controls über dem gestreckten Karten-Trigger halten. */
.note-actions,
.note-tag,
.note-social {
  position: relative;
  z-index: 1;
}

.note-attachments {
  align-self: flex-start;
  position: relative;
  z-index: 1;
}

.note-badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-xs);
  min-width: 0;
}

/* Bei vorhandenem Titel rutschen Status-Badges in eine eigene Zeile unter Titel + Edit-Button,
   damit h3 (flex: 1; min-width: 0) nicht neben den nicht-schrumpfenden Badges gestaucht wird. */
.note-badges--below {
  flex-basis: 100%;
  order: 1;
}

.note-actions {
  display: flex;
  gap: var(--space-xs);
  flex-shrink: 0;
  margin-left: auto;
}

.note-content-preview {
  max-block-size: 296px;
  overflow: clip;
  pointer-events: none;
}

.note-content-preview :deep(:is(a, input, label, li[data-type='taskItem'])) {
  pointer-events: auto;
  position: relative;
  z-index: 1;
}

.note-content-preview.is-truncated {
  mask-image: linear-gradient(to bottom, #000 calc(100% - 48px), transparent 100%);
}

.content {
  margin: 0;
  color: var(--color-text);
  overflow-wrap: anywhere;
}

.note-bottom {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  margin-top: auto;
}

.note-tags {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1-5);
}

.note-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-sm);
}

.meta {
  margin: 0;
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  min-width: 0;
  overflow-wrap: break-word;
}
</style>
