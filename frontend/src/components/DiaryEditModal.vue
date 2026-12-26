<script setup lang="ts">
import { computed, watch } from 'vue';
import type { DiaryEntry, DiaryImage } from '../api/types';
import { useAuthStore } from '../stores/auth';
import { useDiaryEditForm } from '../composables/useDiaryEditForm';
import { useAccountTierModal } from '../composables/useAccountTierModal';
import PremiumBadge from './PremiumBadge.vue';
import { ACTION_ICONS } from '../utils/actionIcons';
import { FORM_FIELD_ICONS } from '../utils/formFieldIcons';
import { toggleDiaryImageGuestVisibility } from '../utils/guestVisibility';
import Modal from './Modal.vue';
import FormField from './FormField.vue';
import Input from './primitives/Input.vue';
import Button from './primitives/Button.vue';
import ButtonGroup from './primitives/ButtonGroup.vue';
import ToggleSwitchCard from './primitives/ToggleSwitchCard.vue';
import RichTextEditor from './RichTextEditor.vue';
import UploadProgressBar from './UploadProgressBar.vue';
import AttachmentThumbnails from './AttachmentThumbnails.vue';
import DraftStatusBar from './DraftStatusBar.vue';
import DiaryEntityPicker from './DiaryEntityPicker.vue';

const props = defineProps<{
  entry: DiaryEntry | null;
}>();

const emit = defineEmits<{
  (e: 'update:entry', entry: DiaryEntry | null): void;
  (e: 'updated', entry: DiaryEntry): void;
  (e: 'removed', id: number): void;
  (
    e: 'linkDone',
    excursionIds: number[],
    spotIds: number[],
    date: string,
    moveSpotIds?: number[]
  ): void;
  (
    e: 'previewImage',
    images: DiaryImage[],
    index: number,
    onRemove: (idx: number) => void,
    guestVisibility?: { enabled: boolean; onToggle: (idx: number) => void }
  ): void;
}>();

const auth = useAuthStore();

const editFormLogic = useDiaryEditForm({
  onEntryUpdated: (updated) => {
    emit('updated', updated);
    emit('update:entry', null);
  },
  onEntryRemoved: async (id) => {
    emit('removed', id);
    emit('update:entry', null);
  },
  onLinkDone: (excursionIds, spotIds, date, moveSpotIds) => {
    emit('linkDone', excursionIds, spotIds, date, moveSpotIds);
  },
});

const {
  editingEntry,
  editForm,
  moveSpotIds,
  editorRef,
  contentTouched,
  dateTouched,
  showDateError,
  showContentError,
  canSave,
  saveTooltip,
  canSaveDraft,
  saveDraftTooltip,
  isDeleteDisabled,
  deleteTooltip,
  editDraft,
  startEdit,
  submitEditEntry,
  saveDraftOnly,
  closeEditForm: internalCloseEditForm,
  discardEditDraft,
  deleteEditingEntry,
} = editFormLogic;

const {
  uploading: editUploading,
  uploadError: editUploadError,
  fileInputRef: editFileInputRef,
  uploadCurrent: editUploadCurrent,
  uploadTotal: editUploadTotal,
  uploadFileName: editUploadFileName,
  uploadPercent: editUploadPercent,
  abortUpload: abortEditUpload,
  onFilesSelected: handleEditFilesSelected,
} = editFormLogic.upload;

const onEditFilesSelected = (e: Event) => handleEditFilesSelected(e, editForm.value);

function closeEdit() {
  internalCloseEditForm();
  emit('update:entry', null);
}

function removeImage(index: number) {
  editForm.value.images.splice(index, 1);
}

function toggleImageGuestVisibility(index: number) {
  const current = editForm.value.images[index];

  if (!current) {
    return;
  }

  editForm.value.images.splice(index, 1, toggleDiaryImageGuestVisibility(current));
}

function openPreview(index: number) {
  emit(
    'previewImage',
    editForm.value.images,
    index,
    (idx) => removeImage(idx),
    editForm.value.guest_visible
      ? { enabled: true, onToggle: (idx) => toggleImageGuestVisibility(idx) }
      : undefined
  );
}

watch(
  () => props.entry,
  (newEntry) => {
    if (newEntry) {
      startEdit(newEntry);
    } else if (editingEntry.value) {
      internalCloseEditForm();
    }
  },
  { immediate: true }
);

defineExpose({
  startEdit,
  close: closeEdit,
});

const { openAccountTierModal } = useAccountTierModal();

function handleUploadClick() {
  if (auth.user?.restricted) {
    openAccountTierModal('uploads');
    return;
  }

  editFileInputRef.value?.click();
}

const isEditMode = computed(() => editingEntry.value !== null && !editingEntry.value.is_draft);
const isDateModified = computed(() => {
  if (!isEditMode.value || !editingEntry.value) {
    return false;
  }

  const initialDate = editingEntry.value.date ?? editingEntry.value.created_at?.slice(0, 10) ?? '';
  return editForm.value.date !== initialDate;
});
const isTitleModified = computed(() => {
  if (!isEditMode.value || !editingEntry.value) {
    return false;
  }

  return editForm.value.title !== (editingEntry.value.title ?? '');
});
const isContentModified = computed(() => {
  if (!isEditMode.value || !editingEntry.value) {
    return false;
  }

  return editForm.value.content !== editingEntry.value.content;
});
const isGuestVisibleModified = computed(() => {
  if (!isEditMode.value || !editingEntry.value) {
    return false;
  }

  return Boolean(editForm.value.guest_visible) !== Boolean(editingEntry.value.guest_visible);
});
</script>

<template>
  <Modal
    :model-value="editingEntry !== null"
    :title="editingEntry?.is_draft ? 'Eintrag anlegen' : 'Eintrag bearbeiten'"
    full-height
    :confirm-close="!editingEntry?.is_draft && editDraft.isDirty.value"
    confirm-close-entity="Eintrag"
    @update:model-value="(v) => !v && closeEdit()"
  >
    <form class="add-form" @submit.prevent="submitEditEntry">
      <FormField
        icon="date"
        label="Datum"
        required
        :invalid="showDateError"
        :modified="isDateModified"
        :error="showDateError ? 'Dieses Feld muss noch ausgefüllt werden.' : undefined"
        v-slot="{ id, invalid, modified }"
      >
        <Input
          :id="id"
          v-model="editForm.date"
          type="date"
          required
          :invalid="invalid"
          :modified="modified"
          @blur="dateTouched = true"
        />
      </FormField>

      <FormField icon="title" label="Titel" :modified="isTitleModified" v-slot="{ id, modified }">
        <Input
          :id="id"
          v-model="editForm.title"
          type="text"
          placeholder="Titel"
          :modified="modified"
        />
      </FormField>

      <FormField
        icon="note"
        label="Eintrag"
        required
        :invalid="showContentError"
        :modified="isContentModified"
        :error="showContentError ? 'Dieses Feld muss noch ausgefüllt werden.' : undefined"
        v-slot="{ invalid, modified }"
      >
        <RichTextEditor
          ref="editorRef"
          class="diary-editor"
          v-model="editForm.content"
          :invalid="invalid"
          :modified="modified"
          @blur="contentTouched = true"
        />
      </FormField>

      <div class="upload-control">
        <input
          v-if="!auth.user?.restricted"
          ref="editFileInputRef"
          type="file"
          class="file-input-hidden"
          accept="image/*,.heic,.heif"
          multiple
          aria-label="Bilder auswählen"
          :disabled="editUploading"
          @change="onEditFilesSelected"
        />
        <UploadProgressBar
          v-if="editUploading"
          :current="editUploadCurrent"
          :total="editUploadTotal"
          :progress-percent="editUploadPercent"
          :filename="editUploadFileName"
          @cancel="abortEditUpload"
        />
        <Button
          v-else
          type="button"
          variant="secondary"
          size="sm"
          :icon="FORM_FIELD_ICONS.image"
          @click="handleUploadClick"
        >
          Bilder hinzufügen
          <PremiumBadge v-if="auth.user?.restricted" feature="uploads" as="span" :stop="false" />
        </Button>
      </div>
      <p v-if="editUploadError" class="hint error">{{ editUploadError }}</p>

      <AttachmentThumbnails
        v-if="editForm.images.length"
        :items="editForm.images"
        :show-guest-visibility-toggle="editForm.guest_visible"
        remove-title="Bild entfernen"
        remove-aria-label="Bild entfernen"
        @click="openPreview"
        @remove="removeImage"
        @toggle-guest-visibility="toggleImageGuestVisibility"
      />

      <DiaryEntityPicker
        :date="editForm.date"
        v-model:excursion-ids="editForm.excursion_ids"
        v-model:spot-ids="editForm.spot_ids"
        v-model:move-spot-ids="moveSpotIds"
      />

      <ToggleSwitchCard
        id="diary-edit-guest-visible"
        v-model="editForm.guest_visible"
        :icon="editForm.guest_visible ? ACTION_ICONS.guestVisible : ACTION_ICONS.guestHidden"
        :modified="isGuestVisibleModified"
        label="Auch für Gäste sichtbar"
        :description="
          editForm.guest_visible
            ? 'Gäste im Lesemodus können diesen Eintrag sehen. Einzelne Fotos lassen sich oben ausblenden.'
            : 'Nur Reisegruppe – für Gäste ausgeblendet.'
        "
      />

      <DraftStatusBar
        :status="editDraft.status.value"
        :restored="editDraft.restored.value"
        :can-discard="true"
        :mode="editingEntry?.is_draft ? 'create' : 'edit'"
        @discard="discardEditDraft"
      />

      <ButtonGroup no-margin class="actions-row">
        <Button
          v-if="editingEntry?.author_id === auth.user?.id"
          type="button"
          variant="danger"
          secondary
          :icon="ACTION_ICONS.delete"
          :disabled="isDeleteDisabled"
          :title="deleteTooltip"
          @click="deleteEditingEntry"
        >
          {{ editingEntry?.is_draft ? 'Entwurf verwerfen' : 'Löschen' }}
        </Button>
        <div class="spacer"></div>
        <Button type="button" variant="secondary" class="btn-cancel" @click="closeEdit">
          Abbrechen
        </Button>
        <Button
          v-if="editingEntry?.is_draft"
          type="button"
          variant="secondary"
          :disabled="!canSaveDraft"
          :title="saveDraftTooltip"
          @click="saveDraftOnly"
        >
          Entwurf speichern
        </Button>
        <Button type="submit" :disabled="!canSave" :title="saveTooltip">
          {{ editingEntry?.is_draft ? 'Veröffentlichen' : 'Speichern' }}
        </Button>
      </ButtonGroup>
    </form>
  </Modal>
</template>

<style scoped>
.add-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
}

.file-input-hidden {
  display: none;
}

.upload-control {
  display: flex;
  align-items: center;
}

.hint {
  margin: 0;
  font-size: var(--font-size-sm);
  color: var(--color-text-muted);
}

.hint.error {
  color: var(--color-danger);
}

.diary-editor :deep(.richtext-content) {
  font-family: var(--font-diary);
  font-size-adjust: from-font;
  font-size: var(--font-size-md);
  line-height: var(--line-height-normal);
}
</style>
