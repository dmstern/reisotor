<script setup lang="ts">
import { computed, watch } from 'vue';
import type { DiaryEntry, DiaryImage } from '../api/types';
import { useAuthStore } from '../stores/auth';
import { useDiaryNewForm } from '../composables/useDiaryNewForm';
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
  modelValue: boolean;
  tripId: number;
  myDraft?: DiaryEntry | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'created', entry: DiaryEntry): void;
  (e: 'startEditDraft', draft: DiaryEntry): void;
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

const newFormLogic = useDiaryNewForm({
  tripId: computed(() => props.tripId),
  onEntryCreated: (created) => {
    emit('created', created);
    emit('update:modelValue', false);
  },
  onLinkDone: (excursionIds, spotIds, date, moveSpotIds) => {
    emit('linkDone', excursionIds, spotIds, date, moveSpotIds);
  },
});

const {
  showForm,
  form,
  moveSpotIds,
  editorRef,
  contentTouched,
  dateTouched,
  showDateError,
  showContentError,
  canSubmit,
  saveTooltip,
  newDraft,
  openNewForm,
  submitEntry,
  closeForm: internalCloseForm,
  discardNewDraft,
} = newFormLogic;

const {
  uploading,
  uploadError,
  fileInputRef,
  uploadCurrent,
  uploadTotal,
  uploadFileName,
  uploadPercent,
  abortUpload,
  onFilesSelected: handleFilesSelected,
} = newFormLogic.upload;

const onFilesSelected = (e: Event) => handleFilesSelected(e, form.value);

function closeForm() {
  internalCloseForm();
  emit('update:modelValue', false);
}

function removeImage(index: number) {
  form.value.images.splice(index, 1);
}

function toggleImageGuestVisibility(index: number) {
  const current = form.value.images[index];

  if (!current) {
    return;
  }

  form.value.images.splice(index, 1, toggleDiaryImageGuestVisibility(current));
}

function openPreview(index: number) {
  emit(
    'previewImage',
    form.value.images,
    index,
    (idx) => removeImage(idx),
    form.value.guest_visible
      ? { enabled: true, onToggle: (idx) => toggleImageGuestVisibility(idx) }
      : undefined
  );
}

watch(
  () => props.modelValue,
  (isOpen) => {
    if (isOpen && !showForm.value) {
      openNewForm();
    } else if (!isOpen && showForm.value) {
      internalCloseForm();
    }
  },
  { immediate: true }
);

watch(showForm, (isOpen) => {
  if (props.modelValue !== isOpen) {
    emit('update:modelValue', isOpen);
  }
});

defineExpose({
  open: openNewForm,
  close: closeForm,
});

const { openAccountTierModal } = useAccountTierModal();

function handleUploadClick() {
  if (auth.user?.restricted) {
    openAccountTierModal('uploads');
    return;
  }

  fileInputRef.value?.click();
}
</script>

<template>
  <Modal
    :model-value="showForm"
    title="Neuer Tagebucheintrag"
    full-height
    @update:model-value="(v) => !v && closeForm()"
  >
    <form class="add-form" @submit.prevent="submitEntry">
      <FormField
        icon="date"
        label="Datum"
        required
        :invalid="showDateError"
        :error="showDateError ? 'Dieses Feld muss noch ausgefüllt werden.' : undefined"
        v-slot="{ id, invalid }"
      >
        <Input
          :id="id"
          v-model="form.date"
          type="date"
          required
          :invalid="invalid"
          @blur="dateTouched = true"
        />
      </FormField>

      <FormField icon="title" label="Titel" v-slot="{ id }">
        <Input :id="id" v-model="form.title" type="text" placeholder="Titel" />
      </FormField>

      <FormField
        icon="note"
        label="Eintrag"
        required
        :invalid="showContentError"
        :error="showContentError ? 'Dieses Feld muss noch ausgefüllt werden.' : undefined"
        v-slot="{ invalid }"
      >
        <RichTextEditor
          ref="editorRef"
          class="diary-editor"
          v-model="form.content"
          placeholder="Was ist heute passiert?"
          :invalid="invalid"
          @blur="contentTouched = true"
        />
      </FormField>

      <div class="upload-control">
        <input
          v-if="!auth.user?.restricted"
          ref="fileInputRef"
          type="file"
          class="file-input-hidden"
          accept="image/*,.heic,.heif"
          multiple
          aria-label="Bilder auswählen"
          :disabled="uploading"
          @change="onFilesSelected"
        />
        <UploadProgressBar
          v-if="uploading"
          :current="uploadCurrent"
          :total="uploadTotal"
          :progress-percent="uploadPercent"
          :filename="uploadFileName"
          @cancel="abortUpload"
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
      <p v-if="uploadError" class="hint error">{{ uploadError }}</p>

      <AttachmentThumbnails
        v-if="form.images.length"
        :items="form.images"
        :show-guest-visibility-toggle="form.guest_visible"
        remove-title="Bild entfernen"
        remove-aria-label="Bild entfernen"
        @click="openPreview"
        @remove="removeImage"
        @toggle-guest-visibility="toggleImageGuestVisibility"
      />

      <DiaryEntityPicker
        :date="form.date"
        v-model:excursion-ids="form.excursion_ids"
        v-model:spot-ids="form.spot_ids"
        v-model:move-spot-ids="moveSpotIds"
      />

      <ToggleSwitchCard
        id="diary-new-guest-visible"
        v-model="form.guest_visible"
        :icon="form.guest_visible ? ACTION_ICONS.guestVisible : ACTION_ICONS.guestHidden"
        label="Auch für Gäste sichtbar"
        :description="
          form.guest_visible
            ? 'Gäste im Lesemodus können diesen Eintrag sehen. Einzelne Fotos lassen sich oben ausblenden.'
            : 'Nur Reisegruppe – für Gäste ausgeblendet.'
        "
      />

      <DraftStatusBar
        :status="newDraft.status.value"
        :restored="newDraft.restored.value"
        :can-discard="true"
        mode="create"
        @discard="discardNewDraft"
      />

      <ButtonGroup no-margin class="actions-row">
        <Button type="button" variant="secondary" class="btn-cancel" @click="closeForm">
          Abbrechen
        </Button>
        <Button type="submit" :disabled="!canSubmit" :title="saveTooltip"> Eintragen </Button>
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
