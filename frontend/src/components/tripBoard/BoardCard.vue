<script setup lang="ts">
import { computed } from 'vue';
import type { BoardItem } from '../../utils/tripBoardLayout';
import { computeDayNumber, formatDayStamp } from '../../utils/tripBoardLayout';
import { spotCategoryMeta } from '../../utils/spotCategory';
import { SCHEDULE_CATEGORY_META } from '../../utils/scheduleCategory';
import { SECTION_ICON_DEFS } from '../../utils/sectionIcons';
import { ACTION_ICONS } from '../../utils/actionIcons';
import { imageDisplayUrl } from '../../utils/imageDisplayUrl';
import AppIcon from '../AppIcon.vue';
import BoardEditableText from './BoardEditableText.vue';

const props = withDefaults(
  defineProps<{
    item: BoardItem;
    isGuest: boolean;
    highlighted?: boolean;
    tripStartDate?: string | null;
    compact?: boolean;
  }>(),
  { highlighted: false, tripStartDate: null, compact: false }
);

const emit = defineEmits<{
  (e: 'save', field: 'title' | 'text', value: string): void;
  (e: 'edit'): void;
  (e: 'open-media'): void;
}>();

const editable = computed(() => !props.isGuest);

const dayStamp = computed(() => {
  if (!props.item.date) {
    return null;
  }

  return formatDayStamp(
    props.item.date,
    computeDayNumber(props.item.date, props.tripStartDate ?? null)
  );
});

const spotMeta = computed(() =>
  props.item.kind === 'spot' ? spotCategoryMeta(props.item.category) : null
);

const photoSrc = computed(() => imageDisplayUrl(props.item.thumbUrl || props.item.imageUrl));

const canInlineEditTitle = computed(() => editable.value && props.item.kind !== 'photo');

const canInlineEditText = computed(() => {
  if (!editable.value) {
    return false;
  }

  if (props.item.kind === 'photo') {
    return props.item.source === 'photo-album';
  }

  return true;
});

const textPlaceholder = computed(() => {
  switch (props.item.kind) {
    case 'diary':
      return 'Eintrag schreiben…';
    case 'note':
      return 'Notiz schreiben…';
    case 'schedule':
      return 'Notiz hinzufügen…';
    case 'excursion':
      return 'Touren-Notiz…';
    case 'spot':
      return 'Notiz hinzufügen…';
    default:
      return 'Bildunterschrift…';
  }
});

function onPhotoActivate() {
  if (props.item.kind === 'photo') {
    emit('open-media');
  }
}
</script>

<template>
  <article
    class="board-card"
    :class="[
      `board-card--${item.kind}`,
      {
        'board-card--highlight': highlighted,
        'board-card--stamp': item.kind === 'spot' && item.isAccommodation,
        'board-card--compact': compact,
      },
    ]"
    :data-kind="item.kind"
  >
    <!-- Foto: Polaroid mit Klebeband -->
    <div v-if="item.kind === 'photo'" class="board-polaroid">
      <span class="board-tape" aria-hidden="true" />
      <button
        type="button"
        class="board-photo-btn"
        :aria-label="`${item.title} groß anzeigen`"
        @click.stop="onPhotoActivate"
      >
        <img
          v-if="photoSrc"
          :src="photoSrc"
          :alt="item.title"
          class="board-photo-img"
          loading="lazy"
        />
        <span v-else class="board-photo-placeholder" aria-hidden="true">
          <AppIcon :icon="SECTION_ICON_DEFS.photos" :size="22" group="navigation" />
        </span>
      </button>
      <BoardEditableText
        v-if="item.source === 'photo-album'"
        class="board-polaroid-caption"
        tag="p"
        :value="item.text"
        :editable="canInlineEditText"
        :placeholder="textPlaceholder"
        aria-label="Bildunterschrift bearbeiten"
        @save="(value) => emit('save', 'text', value)"
      />
      <p v-else class="board-polaroid-caption board-polaroid-caption--static">
        {{ item.title }}
      </p>
    </div>

    <!-- Alle übrigen Kartenarten -->
    <template v-else>
      <div v-if="item.kind === 'spot' && item.isAccommodation" class="board-stamp-head">
        <span class="board-stamp-label">Basislager</span>
      </div>
      <div v-if="item.kind === 'spot' || item.kind === 'excursion'" class="board-pin-row">
        <span class="board-kind-icon">
          <AppIcon
            v-if="item.kind === 'spot' && spotMeta"
            :icon="spotMeta.tabler"
            :size="16"
            group="categories"
          />
          <AppIcon
            v-else-if="item.kind === 'excursion'"
            :icon="SCHEDULE_CATEGORY_META.excursion.tabler"
            :size="16"
            group="categories"
          />
        </span>
      </div>

      <header class="board-card-head">
        <span v-if="item.kind === 'diary'" class="board-kind-icon">
          <AppIcon :icon="SECTION_ICON_DEFS.diary" :size="16" group="navigation" />
        </span>
        <span v-else-if="item.kind === 'note'" class="board-kind-icon">
          <AppIcon :icon="SECTION_ICON_DEFS.notes" :size="16" group="navigation" />
        </span>
        <span v-else-if="item.kind === 'schedule'" class="board-kind-icon">
          <AppIcon :icon="ACTION_ICONS.today" :size="16" group="actions" />
        </span>
        <BoardEditableText
          class="board-card-title"
          tag="h3"
          :value="item.title"
          :editable="canInlineEditTitle"
          :placeholder="item.kind === 'excursion' ? 'Tourenname' : 'Titel'"
          :aria-label="`${item.title} bearbeiten`"
          @save="(value) => emit('save', 'title', value)"
        />
      </header>

      <div v-if="item.kind === 'diary' && dayStamp" class="board-day-stamp">{{ dayStamp }}</div>

      <div v-if="item.kind === 'excursion'" class="board-tour-route" aria-hidden="true">
        <span class="board-tour-flag">
          <AppIcon :icon="ACTION_ICONS.onward" :size="13" group="actions" />
        </span>
      </div>

      <div
        v-if="item.kind === 'schedule' && (item.time || item.location)"
        class="board-ticket-meta"
      >
        <span v-if="item.time">{{ item.time }}</span>
        <span v-if="item.location">{{ item.location }}</span>
      </div>

      <BoardEditableText
        class="board-card-text"
        tag="p"
        :value="item.text"
        multiline
        :editable="canInlineEditText"
        :placeholder="textPlaceholder"
        :aria-label="`${item.title} Text bearbeiten`"
        @save="(value) => emit('save', 'text', value)"
      />
    </template>

    <button
      v-if="editable && item.kind !== 'photo'"
      type="button"
      class="board-card-edit"
      :aria-label="`${item.title} bearbeiten`"
      title="Bearbeiten"
      @click.stop="emit('edit')"
    >
      <AppIcon :icon="ACTION_ICONS.edit" :size="15" group="actions" />
    </button>
  </article>
</template>

<style lang="scss" scoped>
.board-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: var(--space-2xs);
  width: 148px;
  min-height: 112px;
  box-sizing: border-box;
  padding: var(--space-xs) var(--space-xs) var(--space-sm);
  border: 1px solid var(--color-board-line);
  border-radius: var(--radius-xs);
  background: var(--color-board-paper-raised);
  color: var(--color-board-ink);
  box-shadow:
    0 2px 5px var(--color-board-shadow),
    0 8px 18px -10px var(--color-board-shadow);
  text-align: left;
  transition:
    box-shadow 0.18s ease,
    transform 0.18s ease;
}

.board-card--compact {
  width: 156px;
}

.board-card:hover {
  box-shadow:
    0 4px 10px var(--color-board-shadow),
    0 14px 24px -10px var(--color-board-shadow);
}

.board-card--highlight {
  border-color: var(--color-success);
  box-shadow:
    0 0 0 2px var(--color-success),
    0 8px 22px -6px color-mix(in srgb, var(--color-success) 36%, transparent);
  animation: boardCardHighlightPulse 0.9s cubic-bezier(0.16, 1, 0.3, 1);
}

@keyframes boardCardHighlightPulse {
  0% {
    transform: scale(0.98);
  }
  60% {
    transform: scale(1.02);
  }
  100% {
    transform: scale(1);
  }
}

.board-card--highlight .board-card-edit {
  border-color: var(--color-success);
}

.board-card-head {
  display: flex;
  align-items: flex-start;
  gap: 4px;
  min-width: 0;
  padding-right: 20px;
}

.board-kind-icon {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--color-board-accent) 22%, transparent);
  color: var(--color-board-pin);
}

.board-card-title {
  margin: 0;
  font-size: 0.8rem;
  font-weight: 700;
  line-height: 1.25;
  letter-spacing: 0.01em;
}

.board-card-text {
  margin: 0;
  font-size: 0.72rem;
  line-height: 1.32;
  color: var(--color-board-ink-muted);
  display: -webkit-box;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.board-card-text:empty {
  display: none;
}

.board-card-edit {
  position: absolute;
  top: 3px;
  right: 3px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 1px solid color-mix(in srgb, var(--color-board-line) 80%, transparent);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--color-board-paper-raised) 88%, transparent);
  color: var(--color-board-ink-muted);
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.16s ease;
}

.board-card:hover .board-card-edit,
.board-card:focus-within .board-card-edit {
  opacity: 1;
}

@media (hover: none) {
  .board-card-edit {
    opacity: 1;
    width: 44px;
    height: 44px;
  }

  .board-card :deep(.board-editable--editable) {
    min-height: 44px;
  }

  .board-photo-btn {
    min-height: 44px;
  }
}

/* Polaroïd */
.board-card--photo {
  width: 132px;
  min-height: 0;
  padding: 8px 8px 10px;
  background: var(--color-board-paper-raised);
}

.board-polaroid {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.board-tape {
  position: absolute;
  top: -6px;
  left: 50%;
  width: 42px;
  height: 12px;
  transform: translateX(-50%) rotate(-2deg);
  background: var(--color-board-tape);
  box-shadow: 0 1px 2px var(--color-board-shadow);
  pointer-events: none;
}

.board-photo-btn {
  display: block;
  width: 100%;
  height: 86px;
  padding: 0;
  border: 1px solid var(--color-board-line);
  border-radius: var(--radius-2xs);
  overflow: hidden;
  background: var(--color-board-paper-sunken);
  cursor: zoom-in;
}

.board-photo-img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.board-photo-placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  color: var(--color-board-ink-muted);
}

.board-polaroid-caption {
  margin: 0;
  font-size: 0.72rem;
  line-height: 1.25;
  font-family: Georgia, 'Times New Roman', serif;
}

.board-polaroid-caption--static {
  color: var(--color-board-ink-muted);
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

/* Basislager-Stempel */
.board-card--stamp {
  background: var(--color-board-paper);
  border-style: dashed;
  border-color: var(--color-board-stamp);
}

.board-stamp-head {
  display: flex;
  justify-content: center;
}

.board-stamp-label {
  display: inline-block;
  padding: 2px 8px;
  border: 2px solid var(--color-board-stamp);
  border-radius: var(--radius-2xs);
  color: var(--color-board-stamp);
  font-size: 0.62rem;
  font-weight: 800;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  transform: rotate(-2deg);
}

.board-pin-row {
  display: flex;
  align-items: center;
}

/* Tagebuch-Postkarte */
.board-card--diary {
  background: var(--color-board-paper-raised);
  border-left: 3px solid var(--color-board-pin);
}

.board-day-stamp {
  align-self: flex-start;
  padding: 1px 6px;
  border: 1px solid var(--color-board-stamp);
  border-radius: var(--radius-2xs);
  color: var(--color-board-stamp);
  font-size: 0.6rem;
  font-weight: 700;
  letter-spacing: 0.03em;
  text-transform: uppercase;
}

/* Tour: gestrichelter Weg + Flagge */
.board-card--excursion {
  border-style: dashed;
  border-color: var(--color-board-pin);
}

.board-tour-route {
  position: relative;
  height: 0;
  border-top: 2px dashed var(--color-board-pin);
  margin: 2px 0 2px;
}

.board-tour-flag {
  position: absolute;
  right: -2px;
  top: -12px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: var(--radius-pill);
  background: var(--color-board-pin);
  color: var(--color-board-paper-raised);
}

/* Termin: Ticket-Stub */
.board-card--schedule {
  border-style: solid;
  border-color: var(--color-board-line);
  background:
    radial-gradient(circle at 0 50%, transparent 6px, var(--color-board-paper-raised) 6.5px),
    radial-gradient(circle at 100% 50%, transparent 6px, var(--color-board-paper-raised) 6.5px);
  border-left: 3px dotted var(--color-board-accent);
}

.board-ticket-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 8px;
  font-size: 0.62rem;
  font-weight: 600;
  color: var(--color-board-pin);
  letter-spacing: 0.02em;
}

/* Notiz: Indexkarte mit Pin */
.board-card--note {
  background: color-mix(in srgb, var(--color-board-paper) 82%, var(--color-board-accent));
  border-color: var(--color-board-line);
}

.board-card--note::before {
  content: '';
  position: absolute;
  top: -4px;
  left: 16px;
  width: 10px;
  height: 10px;
  border-radius: var(--radius-pill);
  background: var(--color-board-pin);
  box-shadow: 0 2px 3px var(--color-board-shadow);
}

@media (prefers-reduced-motion: reduce) {
  .board-card,
  .board-card-edit {
    transition: none;
  }

  .board-card--highlight {
    animation: none;
  }
}
</style>
