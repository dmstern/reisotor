<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { DiaryEntry, DiaryImage, TripPhoto } from '../api/types';
import { useAuthStore } from '../stores/auth';
import { useTripStore } from '../stores/trip';
import { useDiaryNewForm } from '../composables/useDiaryNewForm';
import { useAccountTierModal } from '../composables/useAccountTierModal';
import { ACTION_ICONS } from '../utils/actionIcons';
import { FORM_FIELD_ICONS } from '../utils/formFieldIcons';
import { SECTION_ICON_DEFS } from '../utils/sectionIcons';
import { toggleDiaryImageGuestVisibility } from '../utils/guestVisibility';
import Modal from './Modal.vue';
import FormField from './FormField.vue';
import Input from './primitives/Input.vue';
import Button from './primitives/Button.vue';
import ButtonGroup from './primitives/ButtonGroup.vue';
import FileDropZone from './primitives/FileDropZone.vue';
import ToggleSwitchCard from './primitives/ToggleSwitchCard.vue';
import RichTextEditor from './RichTextEditor.vue';
import AttachmentThumbnails from './AttachmentThumbnails.vue';
import DraftStatusBar from './DraftStatusBar.vue';
import DiaryEntityPicker from './DiaryEntityPicker.vue';
import TripPhotoPickerModal from './photos/TripPhotoPickerModal.vue';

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
const tripStore = useTripStore();
const showPhotoPicker = ref(false);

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
  uploadCurrent,
  uploadTotal,
  uploadFileName,
  uploadPercent,
  uploadFiles,
  abortUpload,
} = newFormLogic.upload;

const handleSelectFiles = (files: File[]) => uploadFiles(files, form.value);

function diaryImageUrl(img: DiaryImage): string {
  return typeof img === 'string' ? img : img.url;
}

function onAlbumPhotosSelected(photos: TripPhoto[]) {
  const existingUrls = new Set(form.value.images.map(diaryImageUrl));

  for (const photo of photos) {
    if (!existingUrls.has(photo.url)) {
      form.value.images.push({
        url: photo.url,
        original_name: photo.original_name,
      });
      existingUrls.add(photo.url);
    }
  }
}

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

function handleRestrictedUpload() {
  openAccountTierModal('uploads');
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

      <FileDropZone
        accept="image/*,.heic,.heif"
        multiple
        :restricted="Boolean(auth.user?.restricted)"
        :uploading="uploading"
        :upload-current="uploadCurrent"
        :upload-total="uploadTotal"
        :upload-percent="uploadPercent"
        :upload-filename="uploadFileName"
        button-label="Bilder hinzufügen"
        :button-icon="FORM_FIELD_ICONS.image"
        drop-hint="Bilder hierher ziehen oder auswählen"
        input-aria-label="Bilder auswählen"
        @select="handleSelectFiles"
        @cancel="abortUpload"
        @restricted-click="handleRestrictedUpload"
      >
        <template v-if="!tripStore.isGuestView && tripId > 0" #actions>
          <Button
            type="button"
            variant="secondary"
            size="md"
            :icon="SECTION_ICON_DEFS.photos"
            icon-group="navigation"
            @click="showPhotoPicker = true"
          >
            Aus Foto-Album
          </Button>
        </template>
      </FileDropZone>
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

    <TripPhotoPickerModal
      v-if="!tripStore.isGuestView && tripId > 0"
      v-model="showPhotoPicker"
      :trip-id="tripId"
      :multiple="true"
      :already-selected-urls="form.images.map(diaryImageUrl)"
      :recommend-context="form.date ? { dates: [form.date] } : undefined"
      @select="onAlbumPhotosSelected"
    />
  </Modal>
</template>

<style scoped>
.add-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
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
