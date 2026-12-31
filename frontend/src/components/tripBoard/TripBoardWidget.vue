<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
  type CSSProperties,
} from 'vue';
import type { AttachmentPreviewItem } from '../../utils/attachment';
import type { DiaryEntry, DiaryImage, Note, ScheduleItem, Spot, Excursion } from '../../api/types';
import { api } from '../../api/client';
import { useAuthStore } from '../../stores/auth';
import { useSpotsStore } from '../../stores/spots';
import { useExcursionsStore } from '../../stores/excursions';
import { usePhotosStore } from '../../stores/photos';
import { usePersistedRef } from '../../composables/usePersistedRef';
import { useScheduleItemForm } from '../../composables/useScheduleItemForm';
import { useToast } from '../../composables/useToast';
import type { TripBoardData } from '../../composables/useTripBoardData';
import { deterministicItemTransform, type BoardItem } from '../../utils/tripBoardLayout';
import { formatDate } from '../../utils/dateFormat';
import { SECTION_ICON_DEFS } from '../../utils/sectionIcons';
import { ACTION_ICONS } from '../../utils/actionIcons';
import AppIcon from '../AppIcon.vue';
import IconButton from '../primitives/IconButton.vue';
import CollapseTransition from '../primitives/CollapseTransition.vue';
import SpotFormModal from '../SpotFormModal.vue';
import ExcursionFormModal from '../ExcursionFormModal.vue';
import DiaryEditModal from '../DiaryEditModal.vue';
import ScheduleEditModal from '../ScheduleEditModal.vue';
import NoteDialog from '../notes/NoteDialog.vue';
import PhotoLightboxModal from '../photos/PhotoLightboxModal.vue';
import AttachmentPreviewModal from '../AttachmentPreviewModal.vue';
import BoardCard from './BoardCard.vue';
import TripBoardMap from './TripBoardMap.vue';

const props = defineProps<{
  data: TripBoardData;
}>();

const spotsStore = useSpotsStore();
const excursionsStore = useExcursionsStore();
const photosStore = usePhotosStore();
const auth = useAuthStore();
const { showToast } = useToast();

const collapsed = usePersistedRef<boolean>('reisotor-trip-board-collapsed', false);
const isFullscreen = ref(false);
const rootEl = ref<HTMLElement | null>(null);
const pileOpen = ref(false);
let previouslyFocusedEl: HTMLElement | null = null;
let fullscreenWasOpen = false;

const layout = computed(() => props.data.layout.value);
const isGuest = computed(() => props.data.isGuest.value);
const highlightedKeys = computed(() => props.data.highlightedKeys.value);
const itemsById = computed(() => props.data.itemsById.value);
const tripStartDate = computed(() => props.data.tripStartDate.value);
const tripId = computed(() => props.data.tripId);
const users = computed(() => props.data.users.value);

const summary = computed(() => {
  const total = layout.value.total;

  if (total === 0) {
    return 'Noch keine Erinnerungen gesammelt';
  }

  const parts = [`${total} ${total === 1 ? 'Erinnerung' : 'Erinnerungen'}`];
  const anchorCount = layout.value.anchors.length;

  if (anchorCount > 0) {
    parts.push(`${anchorCount} ${anchorCount === 1 ? 'Ort' : 'Orte'}`);
  }

  if (isGuest.value) {
    parts.push('Nur Ansicht');
  }

  return parts.join(' · ');
});

function onSave(item: BoardItem, field: 'title' | 'text', value: string) {
  void props.data.saveInlineEdit(item, field, value);
}

function staticCardStyle(item: BoardItem): CSSProperties {
  const transform = deterministicItemTransform(item.id);
  return {
    '--board-static-rotation': `${transform.rotation}deg`,
  };
}

// --- Dialoge & Viewer ---

const spotDialogOpen = ref(false);
const activeSpot = ref<Spot | null>(null);
const excursionDialogOpen = ref(false);
const activeExcursion = ref<Excursion | null>(null);
const activeDiary = ref<DiaryEntry | null>(null);
const activeNote = ref<Note | null>(null);
const emptyScheduledDates = new Map<number, string>();

const scheduleForm = useScheduleItemForm();
const {
  editingItem: editingSchedule,
  startEdit: startEditSchedule,
  closeEditForm: closeScheduleEditForm,
} = scheduleForm;

watch(editingSchedule, (item, previous) => {
  if (previous && !item) {
    void props.data.refreshSchedule();
  }
});

const lightboxOpen = ref(false);
const lightboxIndex = ref(0);
const previewOpen = ref(false);
const previewIndex = ref(0);
const previewAttachments = ref<AttachmentPreviewItem[]>([]);

const lightboxPhotos = computed(() =>
  photosStore.photos.filter(
    (photo) => !photo.deleted_at && (!isGuest.value || Boolean(photo.guest_visible))
  )
);

const allNoteTags = computed(() => {
  const tags = new Set<string>();

  for (const note of props.data.notes.value) {
    for (const tag of note.tags ?? []) {
      const trimmed = tag.trim();

      if (trimmed) {
        tags.add(trimmed);
      }
    }
  }

  return [...tags].sort((left, right) => left.localeCompare(right));
});

function noteAuthorLabel(note: Note): string {
  if (note.created_by == null) {
    return '';
  }

  const member = users.value.find((candidate) => candidate.id === note.created_by);
  return member ? `${member.avatar} ${member.username}` : '';
}

function noteDateLabel(note: Note): string {
  const value = note.updated_at ?? note.created_at;
  return value ? formatDate(value) : '';
}

function isTagFiltered(): boolean {
  return false;
}

const isAnyDialogOpen = computed(
  () =>
    spotDialogOpen.value ||
    excursionDialogOpen.value ||
    activeDiary.value !== null ||
    editingSchedule.value !== null ||
    activeNote.value !== null ||
    lightboxOpen.value ||
    previewOpen.value
);

function openEdit(item: BoardItem) {
  if (isGuest.value) {
    return;
  }

  switch (item.kind) {
    case 'spot': {
      const raw = spotsStore.spots.find((spot) => spot.id === item.entityId) ?? null;

      if (raw) {
        activeSpot.value = raw;
        spotDialogOpen.value = true;
      }

      break;
    }

    case 'excursion': {
      const raw = excursionsStore.excursions.find((entry) => entry.id === item.entityId) ?? null;

      if (raw) {
        activeExcursion.value = raw;
        excursionDialogOpen.value = true;
      }

      break;
    }

    case 'diary': {
      const raw = props.data.diaryEntries.value.find((entry) => entry.id === item.entityId) ?? null;

      if (raw) {
        activeDiary.value = raw;
      }

      break;
    }

    case 'schedule': {
      const raw =
        props.data.scheduleItems.value.find((entry) => entry.id === item.entityId) ?? null;

      if (raw) {
        startEditSchedule(raw as ScheduleItem);
      }

      break;
    }

    case 'note': {
      const raw = props.data.notes.value.find((entry) => entry.id === item.entityId) ?? null;

      if (raw) {
        activeNote.value = raw;
      }

      break;
    }

    case 'photo':
      openMedia(item);
      break;
  }
}

function onSpotShowUpdate(value: boolean) {
  spotDialogOpen.value = value;

  if (!value) {
    activeSpot.value = null;
  }
}

function onExcursionShowUpdate(value: boolean) {
  excursionDialogOpen.value = value;

  if (!value) {
    activeExcursion.value = null;
  }
}

function onDiaryEntryUpdate(entry: DiaryEntry | null) {
  activeDiary.value = entry;
}

function onDiaryUpdated(updated: DiaryEntry) {
  props.data.replaceDiaryEntry(updated);
  activeDiary.value = null;
}

async function onDiaryRemoved(id: number) {
  activeDiary.value = null;

  try {
    await api.delete(`/diary/${id}`);
    props.data.removeDiaryEntry(id);
    showToast({
      message: 'Eintrag gelöscht. Er befindet sich nun im Papierkorb.',
      type: 'info',
    });
  } catch {
    showToast({ message: 'Eintrag konnte nicht gelöscht werden.', type: 'error' });
  }
}

function onScheduleDialogClose() {
  closeScheduleEditForm();
}

function onNoteClose() {
  activeNote.value = null;
}

function onNoteSaved(updated: Note) {
  props.data.replaceNote(updated);
  activeNote.value = null;
}

function onNoteDraftSaved(updated: Note) {
  props.data.replaceNote(updated);
  activeNote.value = updated;
}

function onNoteDraftRemoved(noteId: number) {
  props.data.removeNote(noteId);
  activeNote.value = null;
}

async function onNoteDelete(noteId: number) {
  activeNote.value = null;

  try {
    await api.delete(`/notes/${noteId}`);
    props.data.removeNote(noteId);
    showToast({
      message: 'Notiz gelöscht. Sie befindet sich nun im Papierkorb.',
      type: 'info',
    });
  } catch {
    showToast({ message: 'Notiz konnte nicht gelöscht werden.', type: 'error' });
  }
}

function isDiaryImageVisibleForGuest(image: DiaryImage): boolean {
  if (typeof image === 'string') {
    return true;
  }

  return image.guest_visible !== false;
}

function openMedia(item: BoardItem) {
  if (item.kind !== 'photo') {
    return;
  }

  if (item.source === 'photo-album') {
    const index = lightboxPhotos.value.findIndex((photo) => photo.id === item.entityId);

    if (index === -1) {
      return;
    }

    lightboxIndex.value = index;
    lightboxOpen.value = true;
    return;
  }

  if (item.source === 'photo-diary') {
    const entry = props.data.diaryEntries.value.find((candidate) => candidate.id === item.entityId);
    const images = (entry?.images ?? []).filter(
      (image) => !isGuest.value || isDiaryImageVisibleForGuest(image)
    );
    const items: AttachmentPreviewItem[] = images.map((image) => {
      if (typeof image === 'string') {
        return { url: image };
      }

      return {
        url: image.url,
        original_name: image.original_name,
        guest_visible: image.guest_visible,
      };
    });

    if (items.length === 0 && item.imageUrl) {
      items.push({ url: item.imageUrl, original_name: item.title });
    }

    const index = items.findIndex((entryItem) => entryItem.url === item.imageUrl);
    previewAttachments.value = items;
    previewIndex.value = index >= 0 ? index : 0;
    previewOpen.value = true;
    return;
  }

  if (item.source !== 'photo-attachment' || !item.imageUrl) {
    return;
  }

  previewAttachments.value = [{ url: item.imageUrl, original_name: item.title }];
  previewIndex.value = 0;
  previewOpen.value = true;
}

function onLightboxModel(value: boolean) {
  if (!value) {
    lightboxOpen.value = false;
  }
}

async function onLightboxRemove(photoId: number) {
  try {
    await photosStore.deletePhoto(photoId);

    if (lightboxPhotos.value.length === 0) {
      lightboxOpen.value = false;
    }
  } catch {
    showToast({ message: 'Foto konnte nicht gelöscht werden.', type: 'error' });
  }
}

function onPreviewModel(value: boolean) {
  if (!value) {
    previewOpen.value = false;
  }
}

// --- Vollbild ---

function toggleFullscreen() {
  isFullscreen.value = !isFullscreen.value;
}

function onFullscreenKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !isFullscreen.value) {
    return;
  }

  if (event.defaultPrevented || isAnyDialogOpen.value) {
    return;
  }

  event.preventDefault();
  event.stopPropagation();
  isFullscreen.value = false;
}

watch(isFullscreen, async (open) => {
  if (typeof document === 'undefined') {
    return;
  }

  if (open) {
    fullscreenWasOpen = true;
    previouslyFocusedEl =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.classList.add('board-fullscreen-open');
    await nextTick();
    rootEl.value?.focus({ preventScroll: true });
  } else {
    document.body.classList.remove('board-fullscreen-open');

    if (fullscreenWasOpen) {
      fullscreenWasOpen = false;
      await nextTick();

      if (previouslyFocusedEl?.isConnected) {
        previouslyFocusedEl.focus({ preventScroll: true });
      }

      previouslyFocusedEl = null;
    }
  }
});

onMounted(() => {
  document.addEventListener('keydown', onFullscreenKeydown);
});

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onFullscreenKeydown);
  document.body.classList.remove('board-fullscreen-open');
});
</script>

<template>
  <Teleport to="body" :disabled="!isFullscreen">
    <section
      ref="rootEl"
      class="trip-board"
      :class="{
        'trip-board--fullscreen': isFullscreen,
        'trip-board--collapsed': collapsed && !isFullscreen,
      }"
      :tabindex="isFullscreen ? -1 : undefined"
      :aria-label="isFullscreen ? 'Reiseposter im Vollbild' : undefined"
    >
      <header class="trip-board__head">
        <div class="trip-board__heading">
          <span class="trip-board__emblem" aria-hidden="true">
            <AppIcon :icon="SECTION_ICON_DEFS.map" :size="20" group="navigation" />
          </span>
          <div class="trip-board__titles">
            <h2 class="trip-board__title">Reiseposter</h2>
            <p class="trip-board__summary">{{ summary }}</p>
          </div>
        </div>
        <div class="trip-board__actions">
          <IconButton
            v-if="!isFullscreen"
            :icon="collapsed ? ACTION_ICONS.chevronDown : ACTION_ICONS.chevronUp"
            variant="secondary"
            size="sm"
            :aria-label="collapsed ? 'Reiseposter ausklappen' : 'Reiseposter einklappen'"
            :title="collapsed ? 'Reiseposter ausklappen' : 'Reiseposter einklappen'"
            @click="collapsed = !collapsed"
          />
          <IconButton
            :icon="isFullscreen ? ACTION_ICONS.minimize : ACTION_ICONS.maximize"
            variant="secondary"
            size="sm"
            :aria-label="
              isFullscreen ? 'Reiseposter-Vollbild schließen' : 'Reiseposter im Vollbild öffnen'
            "
            :title="
              isFullscreen ? 'Reiseposter-Vollbild schließen' : 'Reiseposter im Vollbild öffnen'
            "
            @click="toggleFullscreen"
          />
        </div>
      </header>

      <CollapseTransition>
        <div v-if="isFullscreen || !collapsed" class="trip-board__body">
          <p v-if="layout.total === 0" class="trip-board__empty">
            {{
              isGuest
                ? 'Noch keine für Gäste freigegebenen Erinnerungen auf der Pinnwand.'
                : 'Noch keine Erinnerungen auf der Pinnwand. Sobald Spots, Tagebucheinträge, Fotos, Termine, Touren oder Notizen existieren, erscheinen sie hier.'
            }}
          </p>

          <template v-else>
            <TripBoardMap
              v-if="layout.hasGeo"
              :layout="layout"
              :is-guest="isGuest"
              :trip-start-date="tripStartDate"
              :is-fullscreen="isFullscreen"
              :highlighted-keys="highlightedKeys"
              :items-by-id="itemsById"
              @save="(item, field, value) => onSave(item, field, value)"
              @edit="openEdit"
              @open-media="openMedia"
            />
            <p v-else class="trip-board__fallback-note">
              Noch keine Orte mit Kartenposition – eure Erinnerungen liegen in Tagen und der Ablage.
            </p>

            <section v-if="layout.days.length > 0" class="trip-board__days" aria-label="Tage">
              <div v-for="day in layout.days" :key="day.key" class="trip-board__day">
                <h3 class="trip-board__day-stamp">{{ day.stamp }}</h3>
                <div class="trip-board__day-cards">
                  <div
                    v-for="item in day.items"
                    :key="item.id"
                    class="trip-board__static-card"
                    :style="staticCardStyle(item)"
                  >
                    <BoardCard
                      :item="item"
                      :is-guest="isGuest"
                      :highlighted="highlightedKeys.has(`${item.domain}:${item.entityId}`)"
                      :trip-start-date="tripStartDate"
                      @save="(field, value) => onSave(item, field, value)"
                      @edit="openEdit(item)"
                      @open-media="openMedia(item)"
                    />
                  </div>
                </div>
              </div>
            </section>

            <section v-if="layout.pile.length > 0" class="trip-board__pile">
              <button
                type="button"
                class="trip-board__pile-toggle"
                :aria-expanded="pileOpen"
                @click="pileOpen = !pileOpen"
              >
                <AppIcon
                  :icon="ACTION_ICONS.chevronDown"
                  :size="15"
                  group="actions"
                  class="trip-board__pile-chevron"
                />
                <span>Ablage ({{ layout.pile.length }})</span>
              </button>
              <CollapseTransition>
                <div v-if="pileOpen" class="trip-board__pile-cards">
                  <div
                    v-for="item in layout.pile"
                    :key="item.id"
                    class="trip-board__static-card"
                    :style="staticCardStyle(item)"
                  >
                    <BoardCard
                      :item="item"
                      :is-guest="isGuest"
                      :highlighted="highlightedKeys.has(`${item.domain}:${item.entityId}`)"
                      :trip-start-date="tripStartDate"
                      @save="(field, value) => onSave(item, field, value)"
                      @edit="openEdit(item)"
                      @open-media="openMedia(item)"
                    />
                  </div>
                </div>
              </CollapseTransition>
            </section>
          </template>
        </div>
      </CollapseTransition>

      <!-- Bestehende Dialoge & Viewer direkt am Board-Host -->
      <SpotFormModal
        :show="spotDialogOpen"
        :spot="activeSpot"
        :trip-id="tripId"
        :users="users"
        :spot-scheduled-dates="emptyScheduledDates"
        @update:show="onSpotShowUpdate"
      />

      <ExcursionFormModal
        :show="excursionDialogOpen"
        :excursion="activeExcursion"
        :users="users"
        @update:show="onExcursionShowUpdate"
      />

      <DiaryEditModal
        :entry="activeDiary"
        @update:entry="onDiaryEntryUpdate"
        @updated="onDiaryUpdated"
        @removed="onDiaryRemoved"
      />

      <ScheduleEditModal
        :item="editingSchedule"
        :form="scheduleForm"
        @close="onScheduleDialogClose"
      />

      <NoteDialog
        :note="activeNote"
        mode="edit"
        opened-in-mode="edit"
        :all-tags="allNoteTags"
        :author-label="activeNote ? noteAuthorLabel(activeNote) : ''"
        :date-label="activeNote ? noteDateLabel(activeNote) : ''"
        :like-count="0"
        :liked="false"
        :comments="[]"
        :is-tag-filtered="isTagFiltered"
        @close="onNoteClose"
        @saved="onNoteSaved"
        @draft-saved="onNoteDraftSaved"
        @draft-removed="onNoteDraftRemoved"
        @delete="onNoteDelete"
      />

      <PhotoLightboxModal
        v-if="lightboxOpen"
        :model-value="true"
        :photos="lightboxPhotos"
        :initial-index="lightboxIndex"
        :trip-id="tripId"
        :is-guest-view="isGuest"
        :current-user-id="auth.user?.id"
        @update:model-value="onLightboxModel"
        @remove="onLightboxRemove"
      />

      <AttachmentPreviewModal
        v-if="previewOpen"
        :model-value="true"
        :attachments="previewAttachments"
        :initial-index="previewIndex"
        @update:model-value="onPreviewModel"
      />
    </section>
  </Teleport>
</template>

<style lang="scss" scoped>
.trip-board {
  position: relative;
  box-sizing: border-box;
  margin-bottom: var(--space-3);
  padding: var(--space-3);
  border: 1px solid var(--color-board-line);
  border-radius: var(--radius-md-squircle);
  corner-shape: squircle;
  background: var(--color-board-paper);
  color: var(--color-board-ink);
  box-shadow:
    0 2px 8px var(--color-board-shadow),
    0 18px 38px -26px var(--color-board-shadow);
}

.trip-board--fullscreen {
  position: fixed;
  inset: 0;
  z-index: var(--z-board-fullscreen);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  margin: 0;
  padding: calc(var(--app-header-height, 72px) + var(--space-3)) var(--space-3) var(--space-3);
  border: none;
  border-radius: 0;
  overflow: hidden;
  box-shadow: none;
  outline: none;
}

.trip-board--fullscreen .trip-board__body {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: var(--space-3);
  min-height: 0;
  overflow-y: auto;
}

.trip-board__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  margin-bottom: var(--space-3);
}

.trip-board--fullscreen .trip-board__head {
  margin-bottom: 0;
}

.trip-board--collapsed .trip-board__head {
  margin-bottom: 0;
}

.trip-board__heading {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  min-width: 0;
}

.trip-board__emblem {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  border: 1px dashed var(--color-board-stamp);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--color-board-accent) 20%, transparent);
  color: var(--color-board-pin);
  transform: rotate(-4deg);
}

.trip-board__titles {
  min-width: 0;
}

.trip-board__title {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 800;
  letter-spacing: 0.02em;
  line-height: 1.15;
}

.trip-board__summary {
  margin: 2px 0 0;
  font-size: 0.76rem;
  color: var(--color-board-ink-muted);
}

.trip-board__actions {
  display: flex;
  align-items: center;
  gap: var(--space-2xs);
  flex-shrink: 0;
}

.trip-board__body {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.trip-board__empty {
  margin: 0;
  padding: var(--space-3);
  border: 1px dashed var(--color-board-line);
  border-radius: var(--radius-sm-squircle);
  corner-shape: squircle;
  background: var(--color-board-paper-sunken);
  color: var(--color-board-ink-muted);
  font-size: 0.82rem;
  line-height: 1.45;
}

.trip-board__fallback-note {
  margin: 0;
  font-size: 0.76rem;
  color: var(--color-board-ink-muted);
}

/* Tagesleiste */
.trip-board__days {
  display: flex;
  gap: var(--space-3);
  overflow-x: auto;
  padding: 2px 2px var(--space-sm);
  scroll-snap-type: x proximity;
  scrollbar-width: thin;
}

.trip-board__day {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  gap: var(--space-sm);
  max-width: min(76vw, 620px);
  padding: var(--space-sm);
  border: 1px dashed var(--color-board-line);
  border-radius: var(--radius-sm-squircle);
  corner-shape: squircle;
  background: color-mix(in srgb, var(--color-board-paper-sunken) 55%, transparent);
  scroll-snap-align: start;
}

.trip-board__day-stamp {
  align-self: flex-start;
  margin: 0;
  padding: 3px 10px;
  border: 2px solid var(--color-board-stamp);
  border-radius: var(--radius-xs);
  color: var(--color-board-stamp);
  font-size: 0.78rem;
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  transform: rotate(-1.5deg);
}

.trip-board__day-cards {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-sm);
  padding: var(--space-2xs);
}

.trip-board__static-card {
  transform: rotate(var(--board-static-rotation, 0deg));
  transition: transform 0.18s ease;
}

.trip-board__static-card:hover,
.trip-board__static-card:focus-within {
  transform: rotate(0deg) scale(1.02);
  z-index: 2;
}

/* Ablage */
.trip-board__pile {
  padding-top: var(--space-2xs);
}

.trip-board__pile-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  padding: 4px 12px;
  border: 1px dashed var(--color-board-line);
  border-radius: var(--radius-pill);
  background: var(--color-board-paper-raised);
  color: var(--color-board-ink);
  font: inherit;
  font-size: 0.76rem;
  font-weight: 700;
  cursor: pointer;
}

.trip-board__pile-toggle:hover,
.trip-board__pile-toggle:focus-visible {
  border-color: var(--color-board-pin);
  color: var(--color-board-pin);
}

.trip-board__pile-chevron {
  transition: transform 0.18s ease;
}

.trip-board__pile-toggle[aria-expanded='true'] .trip-board__pile-chevron {
  transform: rotate(180deg);
}

.trip-board__pile-cards {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-sm);
  padding: var(--space-sm) var(--space-2xs) var(--space-2xs);
}

@media (hover: none) {
  .trip-board__actions :deep(.btn) {
    min-width: 44px;
    min-height: 44px;
  }

  .trip-board__pile-toggle {
    min-height: 44px;
  }
}

@include media-down('tablet-sm') {
  .trip-board {
    padding: var(--space-sm);
  }

  .trip-board__day {
    max-width: 84vw;
  }

  .trip-board__pile-toggle {
    min-height: 44px;
  }

  .trip-board__static-card:hover,
  .trip-board__static-card:focus-within {
    transform: rotate(0deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .trip-board__static-card,
  .trip-board__pile-chevron {
    transition: none;
  }
}
</style>
