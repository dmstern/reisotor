<script setup lang="ts">
import { computed, ref } from 'vue';
import type { IconDef } from '../../utils/icon';
import { ACTION_ICONS } from '../../utils/actionIcons';
import AppIcon from '../AppIcon.vue';
import PremiumBadge from '../PremiumBadge.vue';
import UploadProgressBar from '../UploadProgressBar.vue';
import Button from './Button.vue';

const props = withDefaults(
  defineProps<{
    accept?: string;
    multiple?: boolean;
    disabled?: boolean;
    restricted?: boolean;
    uploading?: boolean;
    uploadCurrent?: number;
    uploadTotal?: number;
    uploadPercent?: number;
    uploadFilename?: string;
    buttonLabel?: string;
    buttonIcon?: IconDef;
    dropHint?: string;
    inputAriaLabel?: string;
  }>(),
  {
    accept: undefined,
    multiple: true,
    disabled: false,
    restricted: false,
    uploading: false,
    uploadCurrent: 1,
    uploadTotal: 0,
    uploadPercent: 0,
    uploadFilename: '',
    buttonLabel: 'Datei hinzufügen',
    buttonIcon: () => ACTION_ICONS.filePlus,
    dropHint: 'Dateien hierher ziehen oder auswählen',
    inputAriaLabel: 'Datei auswählen',
  }
);

const emit = defineEmits<{
  (e: 'select', files: File[]): void;
  (e: 'cancel'): void;
  (e: 'restricted-click'): void;
}>();

const fileInputRef = ref<HTMLInputElement | null>(null);
const dragDepth = ref(0);

const isInteractionDisabled = computed(() => props.disabled || props.uploading);
const isDragActive = computed(() => dragDepth.value > 0 && !isInteractionDisabled.value);

function hasFilesTransfer(event: DragEvent): boolean {
  return Boolean(event.dataTransfer?.types?.includes('Files'));
}

function handleDragEnter(event: DragEvent) {
  if (!hasFilesTransfer(event) || isInteractionDisabled.value) {
    return;
  }

  dragDepth.value += 1;
}

function handleDragOver(event: DragEvent) {
  if (!hasFilesTransfer(event) || isInteractionDisabled.value) {
    return;
  }

  event.preventDefault();

  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = props.restricted ? 'none' : 'copy';
  }
}

function handleDragLeave(event: DragEvent) {
  if (!hasFilesTransfer(event)) {
    return;
  }

  dragDepth.value = Math.max(0, dragDepth.value - 1);
}

function handleDrop(event: DragEvent) {
  if (!hasFilesTransfer(event)) {
    return;
  }

  event.preventDefault();
  dragDepth.value = 0;

  if (isInteractionDisabled.value) {
    return;
  }

  if (props.restricted) {
    emit('restricted-click');
    return;
  }

  const rawFiles = event.dataTransfer?.files ? Array.from(event.dataTransfer.files) : [];

  if (rawFiles.length === 0) {
    return;
  }

  emit('select', props.multiple ? rawFiles : rawFiles.slice(0, 1));
}

function handleButtonClick() {
  if (props.restricted) {
    emit('restricted-click');
    return;
  }

  fileInputRef.value?.click();
}

function handleFileChange(event: Event) {
  const input = event.target as HTMLInputElement;
  const rawFiles = input.files ? Array.from(input.files) : [];
  input.value = '';

  if (rawFiles.length === 0) {
    return;
  }

  emit('select', props.multiple ? rawFiles : rawFiles.slice(0, 1));
}
</script>

<template>
  <!-- Drag&Drop ist progressive Enhancement; Tastatur-/Touch-Zugang erfolgt über den Upload-Button. -->
  <!-- eslint-disable-next-line vuejs-accessibility/no-static-element-interactions -->
  <div
    class="file-drop-zone"
    :class="{
      'is-drag-active': isDragActive,
      'is-uploading': uploading,
      'is-disabled': disabled,
    }"
    @dragenter="handleDragEnter"
    @dragover="handleDragOver"
    @dragleave="handleDragLeave"
    @drop="handleDrop"
  >
    <input
      v-if="!restricted"
      ref="fileInputRef"
      type="file"
      class="file-input-hidden"
      :accept="accept"
      :multiple="multiple"
      :aria-label="inputAriaLabel"
      :disabled="isInteractionDisabled"
      @change="handleFileChange"
    />

    <UploadProgressBar
      v-if="uploading"
      :current="uploadCurrent"
      :total="uploadTotal"
      :progress-percent="uploadPercent"
      :filename="uploadFilename"
      @cancel="emit('cancel')"
    />

    <template v-else>
      <div class="drop-hint" aria-hidden="true">
        <AppIcon :icon="ACTION_ICONS.upload" :size="15" group="actions" />
        <span>{{ isDragActive ? 'Jetzt loslassen zum Hochladen' : dropHint }}</span>
      </div>
      <div class="drop-actions">
        <Button
          type="button"
          variant="secondary"
          size="md"
          :icon="buttonIcon"
          :disabled="disabled"
          @click="handleButtonClick"
        >
          {{ buttonLabel }}
          <PremiumBadge v-if="restricted" feature="uploads" as="span" :stop="false" />
        </Button>
        <slot name="actions" />
      </div>
    </template>
  </div>
</template>

<style lang="scss" scoped>
.file-drop-zone {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  padding: var(--space-sm);
  background: var(--color-surface-sunken);
  border: 1.5px dashed var(--color-border-divider);
  @include concentric-parent($radius: var(--radius-md), $inset: var(--space-sm), $border: 1.5px);
  transition:
    border-color var(--transition-fast),
    background-color var(--transition-fast),
    box-shadow var(--transition-fast);
}

.file-drop-zone.is-drag-active {
  border-color: var(--color-primary);
  background: var(--color-primary-tint);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--color-primary) 20%, transparent);
}

.file-drop-zone.is-disabled {
  opacity: 0.65;
}

.file-input-hidden {
  display: none;
}

.drop-hint {
  display: none;
  align-items: center;
  gap: var(--space-xs);
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  pointer-events: none;
}

.file-drop-zone.is-drag-active .drop-hint {
  color: var(--color-primary-dark);
  font-weight: 600;
}

@include can-hover {
  .drop-hint {
    display: flex;
  }
}

.drop-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-xs);
}

@include media-down('mobile') {
  .drop-actions {
    flex-direction: column;
    align-items: stretch;
  }

  .drop-actions .btn {
    width: 100%;
    justify-content: center;
  }
}

@media (prefers-reduced-motion: reduce) {
  .file-drop-zone {
    transition: none;
  }
}
</style>
