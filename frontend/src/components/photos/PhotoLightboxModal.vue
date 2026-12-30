<script setup lang="ts">
import { computed, nextTick, ref, toRef, watch } from 'vue';
import type { PhotoLink, PhotoLinkDomain, TripPhoto } from '../../api/types';
import type { AttachmentPreviewItem } from '../../utils/attachment';
import type { IconDef } from '../../utils/icon';
import { useDiaryStore } from '../../stores/diary';
import { usePhotosStore } from '../../stores/photos';
import { useDrawersStore } from '../../stores/drawers';
import { useToast } from '../../composables/useToast';
import { useErrorNotifier } from '../../composables/useErrorNotifier';
import { useAttachmentSlider } from '../../composables/useAttachmentSlider';
import { useAttachmentHeight } from '../../composables/useAttachmentHeight';
import { createLatestWinsSaveQueue } from '../../utils/richTextChecklist';
import { ACTION_ICONS } from '../../utils/actionIcons';
import { SECTION_ICON_DEFS } from '../../utils/sectionIcons';
import Comments, { type CommentItem } from '../Comments.vue';
import Modal from '../Modal.vue';
import SocialRow from '../SocialRow.vue';
import Accordion from '../primitives/Accordion.vue';
import Button from '../primitives/Button.vue';
import ButtonGroup from '../primitives/ButtonGroup.vue';
import IconButton from '../primitives/IconButton.vue';
import LinkedEntityButton from '../primitives/LinkedEntityButton.vue';
import PagerButton from '../primitives/PagerButton.vue';
import Textarea from '../primitives/Textarea.vue';
import PhotoLinkEntityModal from './PhotoLinkEntityModal.vue';
import PhotoMetaCard from './PhotoMetaCard.vue';

const MAX_CAPTION_LENGTH = 1000;

const LINK_META: Record<PhotoLinkDomain, { icon: IconDef; fallbackLabel: string }> = {
  diary: { icon: SECTION_ICON_DEFS.diary, fallbackLabel: 'Tagebucheintrag' },
  spots: { icon: SECTION_ICON_DEFS.map, fallbackLabel: 'Spot' },
  ideas: { icon: SECTION_ICON_DEFS.excursions, fallbackLabel: 'Tour' },
  notes: { icon: SECTION_ICON_DEFS.notes, fallbackLabel: 'Notiz' },
  schedule: { icon: SECTION_ICON_DEFS.calendar, fallbackLabel: 'Termin' },
};

const props = withDefaults(
  defineProps<{
    modelValue: boolean;
    photos: TripPhoto[];
    initialIndex?: number;
    tripId: number;
    isGuestView?: boolean;
    currentUserId?: number;
    canDelete?: (photo: TripPhoto) => boolean;
  }>(),
  {
    initialIndex: 0,
    isGuestView: false,
    currentUserId: undefined,
    canDelete: undefined,
  }
);

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'remove', photoId: number): void;
}>();

const diaryStore = useDiaryStore();
const photosStore = usePhotosStore();
const drawers = useDrawersStore();
const { showToast } = useToast();
const { notifyError } = useErrorNotifier();

const showLinkModal = ref(false);
const unlinkingKey = ref<string | null>(null);

const visibilitySaveQueue = createLatestWinsSaveQueue<{ id: number; guest_visible: boolean }>();
const downloadedSaveQueue = createLatestWinsSaveQueue<{
  id: number;
  downloaded: boolean;
  downloaded_at: string | null;
}>();

const previewItems = computed<AttachmentPreviewItem[]>(() =>
  props.photos.map((photo) => ({
    url: photo.url,
    original_name: photo.caption?.trim() || photo.original_name,
    mime_type: photo.mime_type,
    size_bytes: photo.size_bytes,
    created_at: photo.effective_timestamp,
    guest_visible: Boolean(photo.guest_visible),
  }))
);

function isBehindAnotherDialog(): boolean {
  if (typeof document === 'undefined') {
    return false;
  }

  const activeDialog =
    document.activeElement instanceof HTMLElement
      ? document.activeElement.closest('[role="dialog"]')
      : null;
  const ownDialog = previewContentRef.value?.closest('[role="dialog"]') ?? null;
  return Boolean(activeDialog && ownDialog && activeDialog !== ownDialog);
}

function isTypingInInput(): boolean {
  if (typeof document === 'undefined') {
    return false;
  }

  const el = document.activeElement;

  if (!(el instanceof HTMLElement)) {
    return false;
  }

  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

const {
  currentIndex,
  visibleSlides,
  isDragging,
  isAnimating,
  trackStyle,
  prev,
  next,
  onTouchStart,
  onTouchMove,
  onTouchEnd,
  onTouchCancel,
  onMouseDown,
} = useAttachmentSlider({
  items: previewItems,
  initialIndex: toRef(props, 'initialIndex'),
  isOpen: toRef(props, 'modelValue'),
  onClose: () => {
    if (props.modelValue) {
      emit('update:modelValue', false);
    }
  },
  shouldIgnoreKeydown: () => showLinkModal.value || isBehindAnotherDialog() || isTypingInInput(),
});

const {
  previewContentRef,
  sliderTrackRef,
  isTransitionReady,
  contentStyle,
  updateContentHeight,
  onImageLoad,
  resetHeightState,
} = useAttachmentHeight({
  isOpen: toRef(props, 'modelValue'),
  slidesCountOrKey: visibleSlides,
});

const currentPhoto = computed<TripPhoto | null>(() => props.photos[currentIndex.value] ?? null);

const modalTitle = computed(
  () => currentPhoto.value?.caption?.trim() || currentPhoto.value?.original_name || 'Foto-Vorschau'
);

const canDeleteCurrent = computed(() => {
  if (props.isGuestView || !currentPhoto.value) {
    return false;
  }

  return props.canDelete ? props.canDelete(currentPhoto.value) : true;
});

watch(
  () => props.modelValue,
  (open) => {
    if (open) {
      resetHeightState();

      if (!photosStore.commentsLoaded) {
        void photosStore.loadComments(props.tripId);
      }

      void nextTick(() => {
        updateContentHeight(false);
      });
    } else {
      resetHeightState();
      cancelCaptionEdit();
      commentsOpen.value = false;
      showLinkModal.value = false;
    }
  }
);

// Bildunterschrift-Bearbeitung
const editingCaption = ref(false);
const captionDraft = ref('');
const savingCaption = ref(false);
const captionInputRef = ref<{ $el?: HTMLTextAreaElement } | HTMLTextAreaElement | null>(null);

watch(
  () => currentPhoto.value?.id,
  () => {
    editingCaption.value = false;
    captionDraft.value = '';
    commentsOpen.value = false;
    showLinkModal.value = false;
  }
);

function startCaptionEdit() {
  if (props.isGuestView || !currentPhoto.value) {
    return;
  }

  captionDraft.value = currentPhoto.value.caption ?? '';
  editingCaption.value = true;
  void nextTick(() => {
    const raw = captionInputRef.value;
    const el = (raw && '$el' in raw && raw.$el ? raw.$el : raw) as HTMLTextAreaElement | null;
    el?.focus?.();
  });
}

function cancelCaptionEdit() {
  editingCaption.value = false;
  captionDraft.value = '';
}

async function saveCaption() {
  const photo = currentPhoto.value;

  if (!photo || props.isGuestView || savingCaption.value) {
    return;
  }

  savingCaption.value = true;

  try {
    await photosStore.updatePhoto(photo.id, { caption: captionDraft.value.trim() || null });
    editingCaption.value = false;
    captionDraft.value = '';
    showToast({ message: 'Bildunterschrift gespeichert.', type: 'success' });
  } catch (err) {
    notifyError(err, 'Bildunterschrift konnte nicht gespeichert werden');
  } finally {
    savingCaption.value = false;
  }
}

// Manuelle Datums-Korrektur
const savingDate = ref(false);
const dateSaveSeq = ref(0);

async function handleSaveDate(takenAt: string | null) {
  const photo = currentPhoto.value;

  if (!photo || props.isGuestView || savingDate.value) {
    return;
  }

  savingDate.value = true;

  try {
    await photosStore.updatePhoto(photo.id, { taken_at: takenAt });
    dateSaveSeq.value += 1;
    showToast({
      message:
        takenAt === null ? 'Datum auf automatischen Wert zurückgesetzt.' : 'Datum aktualisiert.',
      type: 'success',
    });
  } catch (err) {
    notifyError(err, 'Datum konnte nicht gespeichert werden');
  } finally {
    savingDate.value = false;
  }
}

// Gast-Sichtbarkeit umschalten (serialisiert pro Foto)
async function handleToggleGuestVisibility() {
  const photo = currentPhoto.value;

  if (!photo || props.isGuestView) {
    return;
  }

  const nextVisible = !photo.guest_visible;
  const previousFlag = photo.guest_visible ? 1 : 0;

  photosStore.photos = photosStore.photos.map((item) =>
    item.id === photo.id ? { ...item, guest_visible: nextVisible ? 1 : 0 } : item
  );

  await visibilitySaveQueue.enqueue(String(photo.id), {
    captureSnapshot: () => ({ id: photo.id, guest_visible: previousFlag === 1 }),
    persist: () => photosStore.setGuestVisible(photo.id, nextVisible, { applyToStore: false }),
    onCommitted: (result) => {
      photosStore.photos = photosStore.photos.map((item) =>
        item.id === result.id ? { ...item, guest_visible: result.guest_visible ? 1 : 0 } : item
      );
    },
    onRollback: (snapshot) => {
      photosStore.photos = photosStore.photos.map((item) =>
        item.id === snapshot.id ? { ...item, guest_visible: snapshot.guest_visible ? 1 : 0 } : item
      );
      showToast({ message: 'Gast-Sichtbarkeit konnte nicht gespeichert werden.', type: 'error' });
    },
  });
}

// Einzel-Download & Heruntergeladen-Toggle
const downloadingSingle = ref(false);

async function handleDownloadSingle() {
  const photo = currentPhoto.value;

  if (!photo || downloadingSingle.value) {
    return;
  }

  downloadingSingle.value = true;

  try {
    await photosStore.downloadPhoto(photo);
  } catch (err) {
    notifyError(err, 'Foto konnte nicht heruntergeladen werden');
  } finally {
    downloadingSingle.value = false;
  }
}

async function handleToggleDownloaded() {
  const photo = currentPhoto.value;

  if (!photo || props.isGuestView) {
    return;
  }

  const nextDownloaded = !photo.downloaded;
  const prevDownloaded = photo.downloaded;
  const prevDownloadedAt = photo.downloaded_at;
  const optimisticAt = nextDownloaded ? new Date().toISOString() : null;

  photosStore.photos = photosStore.photos.map((item) =>
    item.id === photo.id
      ? { ...item, downloaded: nextDownloaded, downloaded_at: optimisticAt }
      : item
  );

  await downloadedSaveQueue.enqueue(String(photo.id), {
    captureSnapshot: () => ({
      id: photo.id,
      downloaded: prevDownloaded,
      downloaded_at: prevDownloadedAt,
    }),
    persist: () => photosStore.setDownloaded(photo.id, nextDownloaded, { applyToStore: false }),
    onCommitted: (result) => {
      photosStore.photos = photosStore.photos.map((item) =>
        item.id === result.id
          ? { ...item, downloaded: result.downloaded, downloaded_at: result.downloaded_at }
          : item
      );
    },
    onRollback: (snapshot) => {
      photosStore.photos = photosStore.photos.map((item) =>
        item.id === snapshot.id
          ? { ...item, downloaded: snapshot.downloaded, downloaded_at: snapshot.downloaded_at }
          : item
      );
      showToast({ message: 'Download-Status konnte nicht gespeichert werden.', type: 'error' });
    },
  });
}

// Löschen an Parent delegieren (Bestätigungsdialog & 60s-Undo)
function handleRemoveCurrent() {
  if (!currentPhoto.value || !canDeleteCurrent.value) {
    return;
  }

  emit('remove', currentPhoto.value.id);
}

// Objekt-Querverweise & Zuordnen / Lösen
function linkIcon(domain: PhotoLinkDomain): IconDef {
  return LINK_META[domain].icon;
}

function linkLabel(link: PhotoLink): string {
  return link.title?.trim() || LINK_META[link.domain].fallbackLabel;
}

function linkTo(link: PhotoLink): string | undefined {
  if (link.domain === 'diary') {
    return `/trip/${props.tripId}/diary#entry-${link.entity_id}`;
  }

  if (link.domain === 'spots') {
    return `/trip/${props.tripId}/spots/${link.entity_id}`;
  }

  if (link.domain === 'ideas') {
    return `/trip/${props.tripId}/excursions/${link.entity_id}`;
  }

  if (link.domain === 'notes') {
    return `/trip/${props.tripId}/notes`;
  }

  return undefined;
}

function onLinkClick(link: PhotoLink) {
  emit('update:modelValue', false);

  if (link.domain === 'schedule') {
    drawers.openCalendar(link.date ?? undefined);
  }
}

async function handleUnlink(link: PhotoLink) {
  const photo = currentPhoto.value;

  if (!photo || props.isGuestView) {
    return;
  }

  const key = `${link.domain}:${link.entity_id}`;

  if (unlinkingKey.value === key) {
    return;
  }

  unlinkingKey.value = key;

  try {
    await photosStore.unlinkPhoto(photo.id, link.domain, link.entity_id);

    if (link.domain === 'diary') {
      void diaryStore.load();
    }

    showToast({ message: 'Verknüpfung gelöst.', type: 'info' });
  } catch (err) {
    notifyError(err, 'Verknüpfung konnte nicht gelöst werden');
  } finally {
    unlinkingKey.value = null;
  }
}

// Social: Likes & Kommentare
const commentsOpen = ref(false);

const commentItems = computed<CommentItem[]>(() => {
  const photo = currentPhoto.value;

  if (!photo) {
    return [];
  }

  return photosStore.comments
    .filter((comment) => comment.photo_id === photo.id)
    .sort((left, right) => {
      const cmp = left.created_at.localeCompare(right.created_at);
      return cmp !== 0 ? cmp : left.id - right.id;
    })
    .map((comment) => ({
      id: comment.id,
      avatar: comment.author_avatar ?? '❓',
      username: comment.author_username ?? '?',
      content: comment.content,
      created_at: comment.created_at,
      updated_at: comment.updated_at,
      canRemove: comment.author_id === props.currentUserId,
      canEdit: comment.author_id === props.currentUserId,
      likeCount: comment.like_count ?? 0,
      liked: Boolean(comment.liked),
    }));
});

function toggleComments() {
  commentsOpen.value = !commentsOpen.value;

  if (commentsOpen.value && !photosStore.commentsLoaded) {
    void photosStore.loadComments(props.tripId);
  }
}

async function handleToggleLike() {
  const photo = currentPhoto.value;

  if (!photo) {
    return;
  }

  try {
    await photosStore.toggleLike(photo.id);
  } catch (err) {
    notifyError(err, 'Like konnte nicht gespeichert werden');
  }
}

async function handleSubmitComment(content: string) {
  const photo = currentPhoto.value;

  if (!photo) {
    return;
  }

  try {
    await photosStore.addComment(photo.id, content);
  } catch (err) {
    notifyError(err, 'Kommentar konnte nicht gesendet werden');
  }
}

async function handleUpdateComment(commentId: number, content: string) {
  try {
    await photosStore.updateComment(commentId, content);
  } catch (err) {
    notifyError(err, 'Kommentar konnte nicht bearbeitet werden');
  }
}

async function handleRemoveComment(commentId: number) {
  const photo = currentPhoto.value;

  if (!photo) {
    return;
  }

  try {
    await photosStore.deleteComment(commentId, photo.id);
  } catch (err) {
    notifyError(err, 'Kommentar konnte nicht gelöscht werden');
  }
}

async function handleToggleCommentLike(commentId: number) {
  try {
    await photosStore.toggleCommentLike(commentId);
  } catch (err) {
    notifyError(err, 'Like konnte nicht gespeichert werden');
  }
}
</script>

<template>
  <Modal
    :model-value="modelValue"
    size="lg"
    :title="modalTitle"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div v-if="currentPhoto" class="lightbox-container">
      <!-- Obere Meta-Leiste -->
      <div v-if="photos.length > 1 || currentPhoto.uploader_username" class="lightbox-meta">
        <span v-if="photos.length > 1" class="lightbox-counter">
          {{ currentIndex + 1 }} von {{ photos.length }}
        </span>

        <span v-if="currentPhoto.uploader_username" class="lightbox-author">
          <span v-if="currentPhoto.uploader_avatar" class="author-avatar" aria-hidden="true">
            {{ currentPhoto.uploader_avatar }}
          </span>
          <span>{{ currentPhoto.uploader_username }}</span>
        </span>
      </div>

      <!-- Bild-Bühne mit Swipe/Drag & Pager -->
      <!-- eslint-disable-next-line vuejs-accessibility/no-static-element-interactions -->
      <div
        class="preview-stage"
        @touchstart="onTouchStart"
        @touchmove="onTouchMove"
        @touchend="onTouchEnd"
        @touchcancel="onTouchCancel"
        @mousedown="onMouseDown"
      >
        <PagerButton
          v-if="photos.length > 1"
          direction="prev"
          size="md"
          class="nav-btn prev-btn"
          title="Vorheriges Foto (Pfeiltaste links)"
          aria-label="Vorheriges Foto"
          :disabled="isAnimating"
          @click="prev"
        />

        <div
          ref="previewContentRef"
          class="preview-content"
          :class="{
            'is-draggable': photos.length > 1 && !isAnimating,
            'is-dragging': isDragging,
            'has-transition': isTransitionReady,
          }"
          :style="contentStyle"
        >
          <div ref="sliderTrackRef" class="slider-track" :style="trackStyle">
            <div
              v-for="slide in visibleSlides"
              :key="slide.slot"
              class="slider-slide"
              :aria-hidden="slide.ariaHidden || undefined"
            >
              <div v-if="slide.item" class="image-wrapper">
                <img
                  :src="slide.item.url"
                  :alt="slide.item.original_name"
                  class="preview-img"
                  :loading="slide.slot === 'current' ? 'eager' : 'lazy'"
                  draggable="false"
                  @load="onImageLoad"
                />
              </div>
            </div>
          </div>
        </div>

        <PagerButton
          v-if="photos.length > 1"
          direction="next"
          size="md"
          class="nav-btn next-btn"
          title="Nächstes Foto (Pfeiltaste rechts)"
          aria-label="Nächstes Foto"
          :disabled="isAnimating"
          @click="next"
        />
      </div>

      <!-- Aktionsleiste direkt unter dem Bild -->
      <div class="lightbox-actions">
        <Button
          v-if="!isGuestView"
          variant="danger"
          secondary
          size="md"
          :icon="ACTION_ICONS.delete"
          :disabled="!canDeleteCurrent"
          :title="
            canDeleteCurrent
              ? 'Foto in den Papierkorb verschieben'
              : 'Nur eigene Fotos oder als Trip-Admin löschbar'
          "
          @click="handleRemoveCurrent"
        >
          Löschen
        </Button>
        <Button
          variant="primary"
          size="md"
          class="download-btn"
          :icon="ACTION_ICONS.download"
          :loading="downloadingSingle"
          @click="handleDownloadSingle"
        >
          Herunterladen
        </Button>
      </div>

      <!-- Bildunterschrift -->
      <div v-if="currentPhoto.caption || editingCaption || !isGuestView" class="caption-section">
        <form
          v-if="editingCaption && !isGuestView"
          class="caption-form"
          @submit.prevent="saveCaption"
        >
          <Textarea
            ref="captionInputRef"
            v-model="captionDraft"
            :rows="2"
            :maxlength="MAX_CAPTION_LENGTH"
            placeholder="Bildunterschrift hinzufügen…"
            aria-label="Bildunterschrift"
            @keydown.escape.stop="cancelCaptionEdit"
          />
          <ButtonGroup align="end" no-margin>
            <Button
              type="button"
              variant="secondary"
              size="md"
              :disabled="savingCaption"
              @click="cancelCaptionEdit"
            >
              Abbrechen
            </Button>
            <Button type="submit" variant="primary" size="md" :loading="savingCaption">
              Speichern
            </Button>
          </ButtonGroup>
        </form>

        <div v-else-if="currentPhoto.caption" class="caption-display">
          <p class="caption-text">{{ currentPhoto.caption }}</p>
          <Button
            v-if="!isGuestView"
            type="button"
            variant="ghost"
            size="sm"
            :icon="ACTION_ICONS.edit"
            aria-label="Bildunterschrift bearbeiten"
            @click="startCaptionEdit"
          >
            Bearbeiten
          </Button>
        </div>

        <Button
          v-else-if="!isGuestView"
          type="button"
          variant="ghost"
          size="md"
          :icon="ACTION_ICONS.edit"
          class="add-caption-btn"
          @click="startCaptionEdit"
        >
          Bildunterschrift hinzufügen
        </Button>
      </div>

      <!-- EXIF & Metadaten -->
      <PhotoMetaCard
        :photo="currentPhoto"
        :all-photos="photos"
        :current-index="currentIndex"
        :current-user-id="currentUserId"
        :is-guest-view="isGuestView"
        :saving-date="savingDate"
        :date-save-seq="dateSaveSeq"
        @save-date="handleSaveDate"
        @toggle-guest-visibility="handleToggleGuestVisibility"
        @toggle-downloaded="handleToggleDownloaded"
        @close-lightbox="emit('update:modelValue', false)"
      />

      <!-- Klickbare Objekt-Querverweise -->
      <section v-if="currentPhoto.links.length > 0 || !isGuestView" class="linked-section">
        <div class="linked-header">
          <h3 class="section-heading">Verknüpfte Objekte</h3>
          <Button
            v-if="!isGuestView"
            type="button"
            variant="secondary"
            size="sm"
            :icon="ACTION_ICONS.link"
            @click="showLinkModal = true"
          >
            Objekt zuordnen
          </Button>
        </div>
        <div v-if="currentPhoto.links.length > 0" class="linked-chips">
          <div
            v-for="link in currentPhoto.links"
            :key="`${link.domain}-${link.entity_id}`"
            class="linked-chip-item"
          >
            <LinkedEntityButton
              :label="linkLabel(link)"
              :icon="linkIcon(link.domain)"
              icon-group="navigation"
              :to="linkTo(link)"
              @click="onLinkClick(link)"
            />
            <IconButton
              v-if="!isGuestView"
              variant="ghost"
              size="xs"
              :icon="ACTION_ICONS.close"
              :disabled="unlinkingKey === `${link.domain}:${link.entity_id}`"
              :title="`Verknüpfung zu ${linkLabel(link)} lösen`"
              :aria-label="`Verknüpfung zu ${linkLabel(link)} lösen`"
              class="linked-chip-unlink"
              @click="handleUnlink(link)"
            />
          </div>
        </div>
      </section>

      <!-- Reaktionen & einklappbare Kommentare (auch für Gäste auf freigegebenen Fotos) -->
      <section class="lightbox-social">
        <div class="lightbox-social-bar">
          <h3 class="section-heading">Reaktionen &amp; Kommentare</h3>
          <SocialRow
            :like-count="currentPhoto.like_count"
            :liked="currentPhoto.liked"
            :comment-count="currentPhoto.comment_count"
            :comments-open="commentsOpen"
            @toggle-like="handleToggleLike"
            @toggle-comments="toggleComments"
          />
        </div>
        <Accordion class="lightbox-comments-accordion" :expanded="commentsOpen">
          <Comments
            :comments="commentItems"
            @submit="handleSubmitComment"
            @remove="handleRemoveComment"
            @update="handleUpdateComment"
            @toggle-like="handleToggleCommentLike"
          />
        </Accordion>
      </section>
    </div>

    <PhotoLinkEntityModal
      v-if="currentPhoto && !isGuestView"
      v-model="showLinkModal"
      :trip-id="tripId"
      :photo-ids="[currentPhoto.id]"
      :initial-links="currentPhoto.links"
    />
  </Modal>
</template>

<style scoped lang="scss">
.lightbox-container {
  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
}

.lightbox-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-sm);
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
}

.lightbox-counter {
  font-variant-numeric: tabular-nums;
  font-weight: 600;
}

.lightbox-author {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2xs);
  color: var(--color-text);
  font-weight: 500;
}

.author-avatar {
  font-size: var(--font-size-md);
  line-height: 1;
}

.preview-stage {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-sm);
  min-height: 200px;
  touch-action: pan-y pinch-zoom;
}

.nav-btn {
  flex-shrink: 0;
  transition:
    transform var(--transition-fast),
    background-color var(--transition-fast),
    box-shadow var(--transition-fast);
}

@include container-down('modal', 'mobile') {
  .preview-stage {
    position: relative;
  }

  .nav-btn {
    @include control-overlay-interactive;
    position: absolute;
    top: 0;
    bottom: 0;
    margin-block: auto;
    z-index: 10;
  }

  .nav-btn.prev-btn {
    left: var(--space-sm);
  }

  .nav-btn.next-btn {
    right: var(--space-sm);
  }
}

.preview-content {
  flex: 1;
  min-width: 0;
  width: 100%;
  overflow: hidden;
  position: relative;
  border-radius: var(--radius-md-squircle);
  corner-shape: squircle;
  display: flex;
  align-items: center;
  justify-content: center;
}

.preview-content.has-transition {
  transition: height 0.32s cubic-bezier(0.22, 1, 0.36, 1);
}

.preview-content.is-draggable {
  cursor: grab;
}

.preview-content.is-dragging {
  cursor: grabbing;
  user-select: none;
}

.slider-track {
  display: flex;
  width: 100%;
  height: 100%;
  align-items: center;
  will-change: transform;
}

.slider-slide {
  flex: 0 0 100%;
  width: 100%;
  min-width: 100%;
  max-width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
}

.image-wrapper {
  width: 100%;
  max-height: min(65vh, 680px);
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  border-radius: var(--radius-md-squircle);
  corner-shape: squircle;
}

.preview-img {
  max-width: 100%;
  max-height: min(65vh, 680px);
  object-fit: contain;
  border-radius: var(--radius-md-squircle);
  corner-shape: squircle;
  display: block;
  user-select: none;
  -webkit-user-drag: none;
}

.lightbox-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-sm);
}

.download-btn {
  margin-left: auto;
}

.caption-section {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-xs);
}

.caption-display {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-sm);
  width: 100%;
}

.caption-text {
  margin: 0;
  flex: 1;
  min-width: 0;
  font-size: var(--font-size-sm);
  line-height: var(--line-height-normal);
  color: var(--color-text);
  white-space: pre-wrap;
  word-break: break-word;
}

.caption-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
  width: 100%;
}

.add-caption-btn {
  color: var(--color-text-muted);
}

.linked-section {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.linked-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-xs);
}

.section-heading {
  margin: 0;
  font-size: var(--font-size-xs);
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--color-text-muted);
}

.linked-chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-sm);
}

.linked-chip-item {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2xs);
  max-width: 100%;
  min-width: 0;
}

.linked-chip-unlink {
  color: var(--color-text-muted);
  flex-shrink: 0;
}

.lightbox-social {
  display: flex;
  flex-direction: column;
  padding-top: var(--space-lg);
  @include divider-engraved('top');
}

.lightbox-social-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-sm);
}

.lightbox-comments-accordion :deep(.comments) {
  margin-top: var(--space-sm);
}

@include container-down('modal', 'mobile') {
  .lightbox-actions {
    flex-direction: column;
    align-items: stretch;
  }

  .download-btn {
    margin-left: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .slider-track,
  .preview-content,
  .nav-btn {
    transition: none !important;
  }
}
</style>
