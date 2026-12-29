<script setup lang="ts">
import { computed, ref, useId, onUnmounted } from 'vue';
import { api } from '../api/client';
import { compressImage } from '../utils/imageCompression';
import { useAuthStore } from '../stores/auth';
import { useAccountTierModal } from '../composables/useAccountTierModal';
import PremiumBadge from './PremiumBadge.vue';
import Alert from './primitives/Alert.vue';
import Button from './primitives/Button.vue';
import FormField from './FormField.vue';
import Input from './primitives/Input.vue';
import UploadProgressBar from './UploadProgressBar.vue';
import { FORM_FIELD_ICONS } from '../utils/formFieldIcons';
import { useErrorNotifier } from '../composables/useErrorNotifier';

const auth = useAuthStore();
const { notifyError } = useErrorNotifier();

// Ergänzt das reine Bild-URL-Textfeld (extern gehostetes Bild) um einen direkten Datei-Upload -
// beide schreiben am Ende in dasselbe image_url-Feld (Trip-/Spot-/Tour-Titelbild), es gibt keinen
// eigenen "hochgeladen vs. verlinkt"-Unterschied im Datenmodell. Nutzt denselben client-seitigen
// Komprimierungsweg wie DiaryView.vue's Galerie (compressImage()), lädt aber über den generischen
// backend/src/routes/images.ts-Endpoint hoch (kein trip_id/entity_id nötig, anders als
// FileAttachments.vue) und ohne Mehrfachauswahl/Galerie - hier gibt es immer nur EIN Titelbild.
const props = defineProps<{
  modelValue: string | undefined;
  placeholder?: string;
  uploading?: boolean;
  tripId?: number;
  variant?: 'banner' | 'polaroid';
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
  (e: 'update:uploading', value: boolean): void;
}>();

const fileInputRef = ref<HTMLInputElement | null>(null);
const urlInputId = useId();

const urlValue = computed<string>({
  get: () => props.modelValue ?? '',
  set: (v) => emit('update:modelValue', v),
});

const isUploading = ref(false);
const progressPercent = ref(0);
const currentFileName = ref('');
const uploadError = ref('');
let abortController: AbortController | null = null;
const { openAccountTierModal } = useAccountTierModal();
let progressTimer: ReturnType<typeof setInterval> | null = null;

function setUploading(value: boolean) {
  isUploading.value = value;
  emit('update:uploading', value);
}

function clearProgressTimer() {
  if (progressTimer) {
    clearInterval(progressTimer);
    progressTimer = null;
  }
}

function abortUpload() {
  clearProgressTimer();

  if (abortController) {
    abortController.abort();
    abortController = null;
  }

  setUploading(false);
  progressPercent.value = 0;
  currentFileName.value = '';
}

async function onFileSelected(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0] ?? null;
  input.value = '';

  if (!file) {
    return;
  }

  clearProgressTimer();
  abortController = new AbortController();
  currentFileName.value = file.name;
  progressPercent.value = 0;
  uploadError.value = '';
  setUploading(true);

  try {
    const BANNER_MAX_DIMENSION_PX = 2560;
    const STANDARD_MAX_DIMENSION_PX = 1600;
    const UPLOAD_PROGRESS_CAP = 90;
    const UPLOAD_PROGRESS_STEP = 5;
    const UPLOAD_PROGRESS_INTERVAL_MS = 150;

    progressPercent.value = 20;
    const maxDimension =
      props.variant === 'banner' ? BANNER_MAX_DIMENSION_PX : STANDARD_MAX_DIMENSION_PX;
    const compressed = await compressImage(file, { maxDimension });

    if (abortController.signal.aborted) {
      return;
    }

    progressPercent.value = 50;

    progressTimer = setInterval(() => {
      if (progressPercent.value < UPLOAD_PROGRESS_CAP) {
        progressPercent.value = Math.min(
          UPLOAD_PROGRESS_CAP,
          progressPercent.value + UPLOAD_PROGRESS_STEP
        );
      }
    }, UPLOAD_PROGRESS_INTERVAL_MS);

    const { url } = await api.post<{ url: string }>(
      '/images',
      { data: compressed, ...(props.tripId ? { trip_id: props.tripId } : {}) },
      { signal: abortController.signal }
    );

    if (abortController.signal.aborted) {
      return;
    }

    clearProgressTimer();
    progressPercent.value = 100;
    emit('update:modelValue', url);
  } catch (err) {
    if (abortController?.signal.aborted) {
      return;
    }

    uploadError.value = 'Bild-Upload fehlgeschlagen. Bitte erneut versuchen.';
    notifyError(err, {
      context: 'Bild-Upload',
      componentInfo: 'ImageUrlInput',
      silent: true,
    });
  } finally {
    clearProgressTimer();
    setUploading(false);
    abortController = null;
  }
}

function handleUploadClick() {
  if (auth.user?.restricted) {
    openAccountTierModal('uploads');
    return;
  }

  fileInputRef.value?.click();
}

onUnmounted(() => {
  abortUpload();
});

defineExpose({
  abortUpload,
  uploading: isUploading,
});
</script>

<template>
  <div class="image-url-input">
    <!-- type="text" statt "url": das Feld kann seit dem Datei-Upload oben auch eine relative
         /api/uploads/…-URL enthalten (kein eigenes Schema/Host), das würde die native
         type="url"-Validierung des Browsers sonst ablehnen und das Formular blockieren. -->
    <FormField :id="urlInputId" icon="link" label="Bild-URL">
      <Input
        :id="urlInputId"
        v-model="urlValue"
        type="text"
        :placeholder="placeholder ?? 'https://…'"
        :disabled="isUploading"
      />
    </FormField>

    <div class="upload-control">
      <input
        v-if="!auth.user?.restricted"
        ref="fileInputRef"
        type="file"
        class="file-input-hidden"
        accept="image/*,.heic,.heif"
        aria-label="Bild hochladen"
        :disabled="isUploading"
        @change="onFileSelected"
      />
      <UploadProgressBar
        v-if="isUploading"
        :progress-percent="progressPercent"
        :filename="currentFileName"
        :cancellable="true"
        @cancel="abortUpload"
      />
      <Button
        v-else
        type="button"
        variant="secondary"
        size="md"
        class="upload-trigger-btn"
        :icon="FORM_FIELD_ICONS.image"
        @click="handleUploadClick"
      >
        Oder Bild hochladen
        <PremiumBadge v-if="auth.user?.restricted" feature="uploads" as="span" :stop="false" />
      </Button>
    </div>

    <Alert
      v-if="uploadError"
      variant="danger"
      size="sm"
      reportable
      :description="uploadError"
      error-context="Bild-Upload"
      class="hint error"
    />
  </div>
</template>

<style scoped>
.image-url-input {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.file-input-hidden {
  display: none;
}

.upload-trigger-btn {
  width: 100%;
}
</style>
