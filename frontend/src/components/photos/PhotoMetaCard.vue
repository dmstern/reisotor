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
import { ACTION_ICONS } from '../../utils/actionIcons';
import { FORM_FIELD_ICONS } from '../../utils/formFieldIcons';
import AppIcon from '../AppIcon.vue';
import MapsAppPicker from '../MapsAppPicker.vue';
import Badge from '../primitives/Badge.vue';
import Button from '../primitives/Button.vue';
import ButtonGroup from '../primitives/ButtonGroup.vue';
import CollapsibleFieldset from '../primitives/CollapsibleFieldset.vue';
import Input from '../primitives/Input.vue';
import ToggleSwitchCard from '../primitives/ToggleSwitchCard.vue';

const DATE_SOURCE_LABELS: Record<PhotoDateSource, string> = {
  manual: 'Manuell',
  exif: 'Aus Foto',
  linked: 'Verknüpftes Objekt',
  upload: 'Upload-Datum',
};

const props = withDefaults(
  defineProps<{
    photo: TripPhoto;
    allPhotos: TripPhoto[];
    currentIndex: number;
    currentUserId?: number;
    isGuestView?: boolean;
    savingDate?: boolean;
    dateSaveSeq?: number;
  }>(),
  {
    currentUserId: undefined,
    isGuestView: false,
    savingDate: false,
    dateSaveSeq: 0,
  }
);

const isOwnPhoto = computed(
  () =>
    !props.isGuestView &&
    props.photo.uploaded_by != null &&
    props.photo.uploaded_by === props.currentUserId
);

const downloadedBadgeLabel = computed(() =>
  isOwnPhoto.value ? 'Eigenes Foto' : 'Heruntergeladen'
);

const emit = defineEmits<{
  (e: 'save-date', takenAt: string | null): void;
  (e: 'close-lightbox'): void;
  (e: 'toggle-guest-visibility'): void;
  (e: 'toggle-downloaded'): void;
}>();

const drawers = useDrawersStore();

const detailsOpen = ref(false);
const editingDate = ref(false);
const dateDraft = ref('');
const dateInputRef = ref<InstanceType<typeof Input> | null>(null);

watch(
  () => props.photo.id,
  () => {
    editingDate.value = false;
    dateDraft.value = '';
  }
);

watch(
  () => props.dateSaveSeq,
  () => {
    editingDate.value = false;
    dateDraft.value = '';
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

const summaryLabel = computed(() => {
  const datePart = formatDate(props.photo.effective_date);
  const locationPart = props.photo.location_name?.trim();
  return locationPart ? `${datePart} · ${locationPart}` : datePart;
});

const dateSourceLabel = computed(() => DATE_SOURCE_LABELS[props.photo.date_source]);

const hasLocation = computed(() => props.photo.lat != null && props.photo.lng != null);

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
    dateInputRef.value?.focus();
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
  <CollapsibleFieldset
    v-model="detailsOpen"
    :icon="FORM_FIELD_ICONS.time"
    icon-group="formFields"
    class="photo-meta-card"
    data-testid="photo-meta-card"
  >
    <template #label>
      <span class="meta-summary-label">{{ summaryLabel }}</span>
    </template>
    <template v-if="!isGuestView && (photo.guest_visible || photo.downloaded)" #badge>
      <span class="meta-status-icons">
        <AppIcon
          v-if="photo.guest_visible"
          :icon="ACTION_ICONS.guestVisible"
          :size="14"
          group="actions"
          class="meta-status-icon meta-status-icon--guest"
          title="Für Gäste sichtbar"
          aria-label="Für Gäste sichtbar"
        />
        <AppIcon
          v-if="photo.downloaded"
          :icon="ACTION_ICONS.done"
          :size="14"
          group="actions"
          class="meta-status-icon meta-status-icon--downloaded"
          :title="downloadedBadgeLabel"
          :aria-label="downloadedBadgeLabel"
        />
      </span>
    </template>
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
                aria-label="Aufnahmedatum und Uhrzeit"
                class="date-edit-input"
                @keydown.escape.stop="cancelDateEdit"
              />
              <ButtonGroup align="start" no-margin>
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  :disabled="savingDate"
                  @click="cancelDateEdit"
                >
                  Abbrechen
                </Button>
                <Button
                  v-if="photo.taken_at_manual === 1"
                  type="button"
                  variant="tonal"
                  size="md"
                  :icon="ACTION_ICONS.restore"
                  :disabled="savingDate"
                  @click="resetManualDate"
                >
                  Zurücksetzen
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  :loading="savingDate"
                  :disabled="!dateDraft"
                >
                  Speichern
                </Button>
              </ButtonGroup>
            </form>
            <div v-else class="meta-value-row">
              <span class="meta-value">{{ formattedDate }}</span>
              <Button
                v-if="!isGuestView"
                type="button"
                variant="ghost"
                size="sm"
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
            <span class="meta-value">{{
              photo.location_name || 'Standort im Foto gespeichert'
            }}</span>
          </div>
        </div>
      </div>

      <div v-if="hasLocation" class="meta-actions">
        <Button
          variant="tonal"
          size="md"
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
          size="md"
          variant="tonal"
        />
      </div>
    </div>

    <div v-if="!isGuestView" class="meta-toggles">
      <ToggleSwitchCard
        variant="row"
        size="md"
        tone="warning"
        no-margin
        :model-value="Boolean(photo.guest_visible)"
        :icon="photo.guest_visible ? ACTION_ICONS.guestVisible : ACTION_ICONS.guestHidden"
        label="Für Gäste sichtbar"
        @update:model-value="emit('toggle-guest-visibility')"
      />
      <ToggleSwitchCard
        variant="row"
        size="md"
        tone="success"
        no-margin
        :model-value="photo.downloaded"
        :icon="photo.downloaded ? ACTION_ICONS.done : ACTION_ICONS.download"
        :label="isOwnPhoto ? 'Heruntergeladen (Eigenes Foto)' : 'Heruntergeladen'"
        @update:model-value="emit('toggle-downloaded')"
      />
    </div>

    <p v-if="fileInfoText" class="meta-file-info">
      {{ fileInfoText }}
    </p>
  </CollapsibleFieldset>
</template>

<style lang="scss" scoped>
.meta-summary-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.meta-status-icons {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
  margin-left: var(--space-2xs);
  flex-shrink: 0;
}

.meta-status-icon--guest {
  color: var(--color-warning-dark);
}

.meta-status-icon--downloaded {
  color: var(--color-success-dark, var(--color-success));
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
  gap: var(--space-lg);
  min-width: 0;
  flex: 1 1 260px;
}

.meta-item {
  display: flex;
  align-items: flex-start;
  gap: var(--space-md);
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
  gap: var(--space-sm);
}

.meta-value {
  font-size: var(--font-size-sm);
  font-weight: 500;
  color: var(--color-text);
  font-feature-settings: 'tnum';
  font-variant-numeric: tabular-nums;
  word-break: break-word;
}

.date-edit-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
  margin-top: var(--space-xs);
}

.date-edit-input {
  width: 100%;
  max-width: 280px;
}

.meta-actions {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  flex-wrap: wrap;
}

.meta-toggles {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  padding-top: var(--space-md);
  @include divider-engraved('top');
}

.meta-file-info {
  margin: 0;
  padding-top: var(--space-md);
  @include divider-engraved('top');
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  word-break: break-all;
}

@include container-down('modal', 'tablet-sm') {
  .meta-actions {
    width: 100%;
  }
}

@include container-down('modal', 'mobile') {
  .meta-main {
    flex-direction: column;
    align-items: stretch;
    justify-content: flex-start;
  }

  .meta-details {
    flex: 0 0 auto;
  }

  .meta-actions {
    justify-content: flex-start;
  }
}

@include container-down('modal', 'mobile-compact') {
  .meta-actions {
    flex-direction: column;
    align-items: stretch;
  }

  .meta-actions .btn-show-map,
  .meta-actions :deep(.maps-picker),
  .meta-actions :deep(.maps-picker .btn) {
    width: 100%;
    justify-content: center;
  }
}
</style>
