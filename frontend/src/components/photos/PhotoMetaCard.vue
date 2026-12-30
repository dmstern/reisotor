<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import type { PhotoDateSource, TripPhoto } from '../../api/types';
import type { AttachmentPreviewItem } from '../../utils/attachment';
import { useDrawersStore } from '../../stores/drawers';
import {
  formatDate,
  formatDateTime,
  fromLocalDatetimeInputValue,
  toLocalDatetimeInputValue,
} from '../../utils/dateFormat';
import { formatFileSize } from '../../utils/fileUpload';
import { formatGeoCoordinates } from '../../utils/imageCompression';
import { ACTION_ICONS } from '../../utils/actionIcons';
import { FORM_FIELD_ICONS } from '../../utils/formFieldIcons';
import AppIcon from '../AppIcon.vue';
import MapsAppPicker from '../MapsAppPicker.vue';
import Badge from '../primitives/Badge.vue';
import Button from '../primitives/Button.vue';
import Input from '../primitives/Input.vue';

const DATE_SOURCE_LABELS: Record<PhotoDateSource, string> = {
  manual: 'Manuell',
  exif: 'EXIF',
  linked: 'Verknüpftes Objekt',
  upload: 'Upload-Datum',
};

const props = withDefaults(
  defineProps<{
    photo: TripPhoto;
    allPhotos: TripPhoto[];
    currentIndex: number;
    isGuestView?: boolean;
    savingDate?: boolean;
  }>(),
  {
    isGuestView: false,
    savingDate: false,
  }
);

const emit = defineEmits<{
  (e: 'save-date', takenAt: string | null): void;
  (e: 'close-lightbox'): void;
}>();

const drawers = useDrawersStore();

const editingDate = ref(false);
const dateDraft = ref('');
const dateInputRef = ref<{ $el?: HTMLInputElement } | HTMLInputElement | null>(null);

watch(
  () => props.photo.id,
  () => {
    editingDate.value = false;
    dateDraft.value = '';
  }
);

watch(
  () => props.photo.effective_timestamp,
  () => {
    if (editingDate.value && !props.savingDate) {
      editingDate.value = false;
    }
  }
);

const formattedDate = computed(() => {
  const ts = props.photo.effective_timestamp;

  if (ts && ts.includes('T')) {
    try {
      return `${formatDateTime(ts)}\u00A0Uhr`;
    } catch {
      // fallback unten
    }
  }

  return formatDate(props.photo.effective_date);
});

const dateSourceLabel = computed(() => DATE_SOURCE_LABELS[props.photo.date_source]);

const hasLocation = computed(() => props.photo.lat != null && props.photo.lng != null);

const formattedCoordinates = computed(() => {
  if (props.photo.lat == null || props.photo.lng == null) {
    return '';
  }

  const coords = formatGeoCoordinates(props.photo.lat, props.photo.lng);

  if (props.photo.altitude != null && Number.isFinite(props.photo.altitude)) {
    return `${coords} · ${Math.round(props.photo.altitude)} m`;
  }

  return coords;
});

const fileInfoText = computed(() => {
  const parts: string[] = [];

  if (props.photo.original_name) {
    parts.push(props.photo.original_name);
  }

  if (props.photo.width && props.photo.height) {
    parts.push(`${props.photo.width} × ${props.photo.height} px`);
  }

  if (props.photo.size_bytes > 0) {
    parts.push(formatFileSize(props.photo.size_bytes));
  }

  return parts.join(' · ');
});

const mapTitle = computed(
  () =>
    props.photo.caption?.trim() ||
    props.photo.location_name ||
    props.photo.original_name ||
    'Foto-Standort'
);

function startDateEdit() {
  dateDraft.value = toLocalDatetimeInputValue(
    props.photo.taken_at ?? props.photo.effective_timestamp
  );
  editingDate.value = true;
  void nextTick(() => {
    const raw = dateInputRef.value;
    const el = (raw && '$el' in raw && raw.$el ? raw.$el : raw) as HTMLInputElement | null;
    el?.focus?.();
  });
}

function cancelDateEdit() {
  editingDate.value = false;
  dateDraft.value = '';
}

function submitDateEdit() {
  const iso = fromLocalDatetimeInputValue(dateDraft.value);

  if (!iso) {
    return;
  }

  emit('save-date', iso);
}

function resetManualDate() {
  emit('save-date', null);
}

function onShowLocationOnMap() {
  if (props.photo.lat == null || props.photo.lng == null) {
    return;
  }

  const galleryAttachments: AttachmentPreviewItem[] = props.allPhotos.map((item) => ({
    url: item.url,
    original_name: item.caption?.trim() || item.original_name,
    mime_type: item.mime_type,
    size_bytes: item.size_bytes,
    created_at: item.effective_timestamp,
    guest_visible: Boolean(item.guest_visible),
  }));

  const lat = props.photo.lat;
  const lng = props.photo.lng;
  const title = mapTitle.value;
  const imageUrl = props.photo.url;
  const dateBadge = formatDate(props.photo.effective_date, { includeYear: false });

  emit('close-lightbox');
  drawers.openMapAtLocation(lat, lng, {
    title,
    imageUrl,
    gallery: {
      attachments: galleryAttachments,
      initialIndex: props.currentIndex,
    },
    dateBadge,
  });
}
</script>

<template>
  <section class="photo-meta-card" data-testid="photo-meta-card" aria-label="Foto-Metadaten">
    <div class="meta-main">
      <div class="meta-details">
        <div class="meta-item" data-testid="photo-meta-date">
          <div class="meta-icon-badge" aria-hidden="true">
            <AppIcon :icon="FORM_FIELD_ICONS.time" :size="16" group="formFields" />
          </div>
          <div class="meta-text">
            <div class="meta-label-row">
              <span class="meta-label">Aufnahmedatum</span>
              <Badge size="sm" :variant="photo.date_source === 'manual' ? 'primary' : 'default'">
                {{ dateSourceLabel }}
              </Badge>
            </div>

            <form
              v-if="editingDate && !isGuestView"
              class="date-edit-form"
              @submit.prevent="submitDateEdit"
            >
              <Input
                ref="dateInputRef"
                v-model="dateDraft"
                type="datetime-local"
                size="sm"
                aria-label="Aufnahmedatum und Uhrzeit"
                class="date-edit-input"
                @keydown.escape.stop="cancelDateEdit"
              />
              <div class="date-edit-actions">
                <Button
                  type="submit"
                  variant="primary"
                  size="xs"
                  :loading="savingDate"
                  :disabled="!dateDraft"
                >
                  Speichern
                </Button>
                <Button
                  v-if="photo.taken_at_manual === 1"
                  type="button"
                  variant="secondary"
                  size="xs"
                  :disabled="savingDate"
                  @click="resetManualDate"
                >
                  Zurücksetzen
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  :disabled="savingDate"
                  @click="cancelDateEdit"
                >
                  Abbrechen
                </Button>
              </div>
            </form>
            <div v-else class="meta-value-row">
              <span class="meta-value">{{ formattedDate }}</span>
              <Button
                v-if="!isGuestView"
                type="button"
                variant="ghost"
                size="xs"
                :icon="ACTION_ICONS.edit"
                aria-label="Aufnahmedatum korrigieren"
                @click="startDateEdit"
              >
                Korrigieren
              </Button>
            </div>
          </div>
        </div>

        <div v-if="hasLocation" class="meta-item" data-testid="photo-meta-location">
          <div class="meta-icon-badge" aria-hidden="true">
            <AppIcon :icon="FORM_FIELD_ICONS.location" :size="16" group="formFields" />
          </div>
          <div class="meta-text">
            <span class="meta-label">Standort</span>
            <span v-if="photo.location_name" class="meta-value">{{ photo.location_name }}</span>
            <span class="meta-subvalue">{{ formattedCoordinates }}</span>
          </div>
        </div>
      </div>

      <div v-if="hasLocation" class="meta-actions">
        <Button
          variant="secondary"
          size="sm"
          class="btn-show-map"
          :icon="FORM_FIELD_ICONS.maps"
          @click="onShowLocationOnMap"
        >
          Ort auf Karte anzeigen
        </Button>
        <MapsAppPicker
          :lat="photo.lat!"
          :lng="photo.lng!"
          :title="mapTitle"
          size="sm"
          variant="secondary"
        />
      </div>
    </div>

    <p v-if="fileInfoText" class="meta-file-info">
      {{ fileInfoText }}
    </p>
  </section>
</template>

<style lang="scss" scoped>
.photo-meta-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
  padding: var(--space-lg);
  background: var(--color-surface-sunken);
  border: var(--border-width) solid var(--color-border-divider);
  border-radius: var(--radius-md-squircle);
  corner-shape: squircle;
  transition: border-color var(--transition-fast);
}

@include can-hover {
  .photo-meta-card:hover {
    border-color: var(--color-border-strong);
  }
}

.meta-main {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  flex-wrap: wrap;
  gap: var(--space-lg);
}

.meta-details {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
  min-width: 0;
  flex: 1 1 260px;
}

.meta-item {
  display: flex;
  align-items: flex-start;
  gap: var(--space-sm);
  min-width: 0;
}

.meta-icon-badge {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: var(--radius-sm-squircle);
  corner-shape: squircle;
  background: var(--color-primary-tint);
  color: var(--color-primary);
  flex-shrink: 0;
}

.meta-text {
  display: flex;
  flex-direction: column;
  gap: var(--space-2xs);
  line-height: var(--line-height-tight);
  min-width: 0;
  flex: 1;
}

.meta-label-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-xs);
}

.meta-label {
  font-size: var(--font-size-xs);
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--color-text-muted);
}

.meta-value-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-xs);
}

.meta-value {
  font-size: var(--font-size-sm);
  font-weight: 500;
  color: var(--color-text);
  font-feature-settings: 'tnum';
  font-variant-numeric: tabular-nums;
  word-break: break-word;
}

.meta-subvalue {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  font-feature-settings: 'tnum';
  font-variant-numeric: tabular-nums;
  word-break: break-word;
}

.date-edit-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  margin-top: var(--space-2xs);
}

.date-edit-input {
  max-width: 240px;
}

.date-edit-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-xs);
}

.meta-actions {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  flex-wrap: wrap;
}

.meta-file-info {
  margin: 0;
  padding-top: var(--space-sm);
  @include divider-engraved('top');
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  word-break: break-all;
}

@include container-down('modal', 'mobile') {
  .meta-main {
    flex-direction: column;
    align-items: stretch;
  }

  .meta-actions {
    width: 100%;
    justify-content: flex-start;
  }
}

@include container-down('tablet-sm') {
  .meta-actions {
    width: 100%;
  }
}

@include container-down('mobile-compact') {
  .meta-actions {
    flex-direction: column;
    align-items: stretch;
  }

  .meta-actions :deep(.btn-show-map),
  .meta-actions :deep(.maps-picker),
  .meta-actions :deep(.maps-picker .btn) {
    width: 100%;
    justify-content: center;
  }
}

@media (prefers-reduced-motion: reduce) {
  .photo-meta-card {
    transition: none;
  }
}
</style>
