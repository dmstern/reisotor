<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { ApiError } from '../api/client';
import type { TripPhoto } from '../api/types';
import { useAuthStore } from '../stores/auth';
import { useTripStore } from '../stores/trip';
import { usePhotosStore } from '../stores/photos';
import { useLiveSyncStore } from '../stores/liveSync';
import { useToast } from '../composables/useToast';
import { useErrorNotifier } from '../composables/useErrorNotifier';
import { usePhotosFilter, type PhotoDayGroup } from '../composables/usePhotosFilter';
import { preparePhotoForUpload } from '../utils/photoUpload';
import { isImageFile } from '../utils/fileUpload';
import { isGuestVisible } from '../utils/guestVisibility';
import { isTripAdmin } from '../utils/tripRoles';
import { hashHighlightId } from '../utils/hashHighlight';
import { ACTION_ICONS } from '../utils/actionIcons';
import { SECTION_ICON_DEFS } from '../utils/sectionIcons';
import AppIcon from '../components/AppIcon.vue';
import ViewLoadingState from '../components/ViewLoadingState.vue';
import UploadProgressBar from '../components/UploadProgressBar.vue';
import Modal from '../components/Modal.vue';
import Badge from '../components/primitives/Badge.vue';
import Button from '../components/primitives/Button.vue';
import ButtonGroup from '../components/primitives/ButtonGroup.vue';
import Checkbox from '../components/primitives/Checkbox.vue';
import EmptyState from '../components/primitives/EmptyState.vue';
import PhotosToolbar from '../components/photos/PhotosToolbar.vue';
import PhotoGridTile from '../components/photos/PhotoGridTile.vue';
import PhotoBulkActionBar from '../components/photos/PhotoBulkActionBar.vue';
import PhotoLightboxModal from '../components/photos/PhotoLightboxModal.vue';
import PhotoLinkEntityModal from '../components/photos/PhotoLinkEntityModal.vue';

const DEFERRED_GROUP_START_INDEX = 2;
const UNDO_TOAST_DURATION_MS = 60_000;
const PERCENT_FULL = 100;

const route = useRoute();
const auth = useAuthStore();
const tripStore = useTripStore();
const photosStore = usePhotosStore();
const liveSync = useLiveSyncStore();
const { showToast } = useToast();
const { notifyError } = useErrorNotifier();

const tripId = computed(() => Number(route.params.tripId) || (tripStore.currentTripId as number));
const trip = computed(
  () => tripStore.trips.find((item) => item.id === tripId.value) ?? tripStore.currentTrip
);
const isGuestView = computed(() => tripStore.isGuestView);
const currentUserId = computed(() => auth.user?.id);
const canDeleteAny = computed(() => isTripAdmin(trip.value));
const uploadRestricted = computed(() => Boolean(auth.user?.restricted));

const loading = ref(true);
const highlightedIds = ref<Set<number>>(new Set());
const focusedPhotoId = ref<number | null>(null);
let lastHandledHash: string | null = null;

// Im Gast-Vorschau-Modus („Als Gast ansehen“) liefert das Backend alle Fotos der eigenen Session,
// daher hier clientseitig konsequent auf freigegebene Fotos & öffentliche Links filtern.
const visiblePhotos = computed<TripPhoto[]>(() => {
  if (!tripStore.guestPreview) {
    return photosStore.photos;
  }

  return photosStore.photos
    .filter((photo) => isGuestVisible(photo.guest_visible))
    .map((photo) => ({
      ...photo,
      links: photo.links.filter(
        (link) => link.domain === 'diary' || link.domain === 'spots' || link.domain === 'ideas'
      ),
    }));
});

const {
  searchQuery,
  dateFrom,
  dateTo,
  authorFilter,
  locationFilter,
  downloadFilter,
  sourceFilter,
  guestVisibilityFilter,
  likesFilter,
  sortOrder,
  authorOptions,
  locationOptions,
  filteredPhotos,
  dayGroups,
  activeFilterCount,
  activeFilterChips,
  resetFilters,
} = usePhotosFilter({
  photos: visiblePhotos,
  trip,
  currentUserId,
  isGuestView,
});

const newFromOthersCount = computed(() => {
  if (isGuestView.value || currentUserId.value == null) {
    return 0;
  }

  return visiblePhotos.value.filter(
    (photo) => photo.uploaded_by !== currentUserId.value && !photo.downloaded
  ).length;
});

const isFilteringNewFromOthers = computed(
  () => authorFilter.value === 'others' && downloadFilter.value === 'not_downloaded'
);

function toggleFilterNewFromOthers() {
  if (isFilteringNewFromOthers.value) {
    authorFilter.value = 'all';
    downloadFilter.value = 'all';
    return;
  }

  authorFilter.value = 'others';
  downloadFilter.value = 'not_downloaded';
}

// Upload-State & Drag&Drop
const fileInputRef = ref<HTMLInputElement | null>(null);
const uploading = ref(false);
const uploadCurrent = ref(1);
const uploadTotal = ref(0);
const uploadFileName = ref('');
const uploadPercent = ref(0);
const uploadError = ref('');
let uploadAbortController: AbortController | null = null;

const dragDepth = ref(0);
const isDragActive = computed(
  () => dragDepth.value > 0 && !isGuestView.value && !uploadRestricted.value && !uploading.value
);

function triggerFilePicker() {
  if (isGuestView.value || uploadRestricted.value) {
    return;
  }

  fileInputRef.value?.click();
}

function abortUpload() {
  uploadAbortController?.abort();
  uploadAbortController = null;
  uploading.value = false;
  uploadCurrent.value = 1;
  uploadTotal.value = 0;
  uploadFileName.value = '';
  uploadPercent.value = 0;
}

async function handleFiles(fileList: FileList | File[] | null) {
  if (isGuestView.value || uploadRestricted.value || !fileList) {
    return;
  }

  if (uploading.value) {
    showToast({
      message: 'Es läuft bereits ein Upload. Bitte warte, bis er abgeschlossen ist.',
      type: 'warning',
    });
    return;
  }

  const imageFiles = Array.from(fileList).filter(isImageFile);

  if (imageFiles.length === 0) {
    showToast({ message: 'Bitte wähle mindestens eine Bilddatei aus.', type: 'warning' });
    return;
  }

  const controller = new AbortController();
  uploadAbortController = controller;
  uploading.value = true;
  uploadError.value = '';
  uploadTotal.value = imageFiles.length;
  uploadCurrent.value = 1;
  uploadFileName.value = imageFiles[0].name;
  uploadPercent.value = 0;

  let uploadedCount = 0;
  let duplicateCount = 0;
  let errorCount = 0;

  try {
    for (let i = 0; i < imageFiles.length; i += 1) {
      if (controller.signal.aborted) {
        break;
      }

      const file = imageFiles[i];
      uploadCurrent.value = i + 1;
      uploadFileName.value = file.name;
      uploadPercent.value = Math.round((i / imageFiles.length) * PERCENT_FULL);

      try {
        const prepared = await preparePhotoForUpload(file);

        if (controller.signal.aborted) {
          break;
        }

        uploadPercent.value = Math.round(((i + 0.5) / imageFiles.length) * PERCENT_FULL);
        const result = await photosStore.uploadPhoto(
          { trip_id: tripId.value, ...prepared },
          { signal: controller.signal }
        );

        if (result.duplicate) {
          duplicateCount += 1;
        } else {
          uploadedCount += 1;
        }
      } catch (err) {
        if (controller.signal.aborted) {
          break;
        }

        errorCount += 1;
        uploadError.value =
          err instanceof ApiError
            ? err.message
            : 'Mindestens ein Foto konnte nicht hochgeladen werden.';
      }

      uploadPercent.value = Math.round(((i + 1) / imageFiles.length) * PERCENT_FULL);
    }

    if (!controller.signal.aborted) {
      const parts: string[] = [];

      if (uploadedCount > 0) {
        parts.push(
          uploadedCount === 1 ? '1 Foto hochgeladen' : `${uploadedCount} Fotos hochgeladen`
        );
      }

      if (duplicateCount > 0) {
        parts.push(
          duplicateCount === 1 ? '1 bereits vorhanden' : `${duplicateCount} bereits vorhanden`
        );
      }

      if (errorCount > 0) {
        parts.push(errorCount === 1 ? '1 fehlgeschlagen' : `${errorCount} fehlgeschlagen`);
      }

      if (parts.length > 0) {
        let toastType: 'warning' | 'success' | 'info';

        if (errorCount > 0) {
          toastType = 'warning';
        } else if (uploadedCount > 0) {
          toastType = 'success';
        } else {
          toastType = 'info';
        }

        showToast({
          message: parts.join(' · '),
          type: toastType,
        });
      }
    }
  } finally {
    uploading.value = false;
    uploadAbortController = null;
  }
}

function onFileInputChange(event: Event) {
  const input = event.target as HTMLInputElement;
  void handleFiles(input.files);
  input.value = '';
}

function hasFilesTransfer(event: DragEvent): boolean {
  return Boolean(event.dataTransfer?.types?.includes('Files'));
}

function onDragEnter(event: DragEvent) {
  if (!hasFilesTransfer(event) || isGuestView.value || uploadRestricted.value || uploading.value) {
    return;
  }

  dragDepth.value += 1;
}

function onDragOver(event: DragEvent) {
  if (!hasFilesTransfer(event) || isGuestView.value || uploadRestricted.value) {
    return;
  }

  event.preventDefault();
}

function onDragLeave(event: DragEvent) {
  if (!hasFilesTransfer(event)) {
    return;
  }

  dragDepth.value = Math.max(0, dragDepth.value - 1);
}

function onDrop(event: DragEvent) {
  if (!hasFilesTransfer(event)) {
    return;
  }

  event.preventDefault();
  dragDepth.value = 0;

  if (isGuestView.value || uploadRestricted.value) {
    return;
  }

  void handleFiles(event.dataTransfer?.files ?? null);
}

// Mehrfachauswahl (inkl. Tages-Checkbox & Shift+Click)
const selectedIds = ref<Set<number>>(new Set());
const selectionMode = ref(false);
const lastSelectedId = ref<number | null>(null);
const bulkBusy = ref(false);
const downloadingZip = ref(false);
const downloadingNewFromOthers = ref(false);

const effectiveSelectionMode = computed(
  () => !isGuestView.value && (selectionMode.value || selectedIds.value.size > 0)
);

const selectedPhotos = computed(() =>
  visiblePhotos.value.filter((photo) => selectedIds.value.has(photo.id))
);

const allFilteredSelected = computed(
  () =>
    filteredPhotos.value.length > 0 &&
    filteredPhotos.value.every((photo) => selectedIds.value.has(photo.id))
);

function canDeletePhoto(photo: TripPhoto): boolean {
  return !isGuestView.value && (canDeleteAny.value || photo.uploaded_by === currentUserId.value);
}

const canDeleteSelected = computed(() => {
  if (selectedPhotos.value.length === 0) {
    return false;
  }

  return selectedPhotos.value.every((photo) => canDeletePhoto(photo));
});

const hasAnyHiddenFromGuests = computed(() =>
  selectedPhotos.value.some((photo) => !photo.guest_visible)
);
const hasAnyVisibleToGuests = computed(() =>
  selectedPhotos.value.some((photo) => Boolean(photo.guest_visible))
);
const hasAnyNotDownloaded = computed(() => selectedPhotos.value.some((photo) => !photo.downloaded));
const hasAnyDownloaded = computed(() => selectedPhotos.value.some((photo) => photo.downloaded));

function clearSelection() {
  selectedIds.value = new Set();
  selectionMode.value = false;
  lastSelectedId.value = null;
}

function toggleSelectPhoto(photo: TripPhoto, shiftKey: boolean) {
  const next = new Set(selectedIds.value);

  if (shiftKey && lastSelectedId.value != null && lastSelectedId.value !== photo.id) {
    const flat = filteredPhotos.value;
    const startIdx = flat.findIndex((item) => item.id === lastSelectedId.value);
    const endIdx = flat.findIndex((item) => item.id === photo.id);

    if (startIdx !== -1 && endIdx !== -1) {
      const from = Math.min(startIdx, endIdx);
      const to = Math.max(startIdx, endIdx);

      for (let i = from; i <= to; i += 1) {
        next.add(flat[i].id);
      }

      selectedIds.value = next;
      lastSelectedId.value = photo.id;
      return;
    }
  }

  if (next.has(photo.id)) {
    next.delete(photo.id);
  } else {
    next.add(photo.id);
  }

  selectedIds.value = next;
  lastSelectedId.value = photo.id;
}

function isDayAllSelected(group: PhotoDayGroup): boolean {
  return group.photos.length > 0 && group.photos.every((photo) => selectedIds.value.has(photo.id));
}

function isDayPartiallySelected(group: PhotoDayGroup): boolean {
  const count = group.photos.filter((photo) => selectedIds.value.has(photo.id)).length;
  return count > 0 && count < group.photos.length;
}

function toggleSelectDay(group: PhotoDayGroup) {
  const next = new Set(selectedIds.value);
  const allSelected = isDayAllSelected(group);

  for (const photo of group.photos) {
    if (allSelected) {
      next.delete(photo.id);
    } else {
      next.add(photo.id);
    }
  }

  selectedIds.value = next;
}

function selectAllFiltered() {
  selectedIds.value = new Set(filteredPhotos.value.map((photo) => photo.id));
}

// Massen-Aktionen
async function downloadNewFromOthers() {
  downloadingNewFromOthers.value = true;

  try {
    await photosStore.downloadZip(tripId.value, { mode: 'new_from_others' }, currentUserId.value);
    showToast({
      message: 'Neue Fotos von anderen wurden als ZIP heruntergeladen.',
      type: 'success',
    });
  } catch (err) {
    notifyError(err, 'ZIP-Download fehlgeschlagen');
  } finally {
    downloadingNewFromOthers.value = false;
  }
}

async function downloadSelectedZip() {
  const ids = [...selectedIds.value];

  if (ids.length === 0) {
    return;
  }

  downloadingZip.value = true;

  try {
    await photosStore.downloadZip(
      tripId.value,
      { mode: 'selected', photoIds: ids },
      currentUserId.value
    );
    showToast({
      message:
        ids.length === 1 ? 'Foto heruntergeladen.' : `${ids.length} Fotos als ZIP heruntergeladen.`,
      type: 'success',
    });
  } catch (err) {
    notifyError(err, 'ZIP-Download fehlgeschlagen');
  } finally {
    downloadingZip.value = false;
  }
}

async function bulkMarkDownloaded(downloaded: boolean) {
  const ids = [...selectedIds.value];

  if (ids.length === 0) {
    return;
  }

  bulkBusy.value = true;

  try {
    await photosStore.bulkSetDownloaded(tripId.value, ids, downloaded);
    showToast({
      message: downloaded
        ? 'Als heruntergeladen markiert.'
        : 'Download-Status wurde zurückgesetzt.',
      type: 'success',
    });
  } catch (err) {
    notifyError(err, 'Download-Status konnte nicht aktualisiert werden');
  } finally {
    bulkBusy.value = false;
  }
}

async function bulkSetGuestVisibility(guestVisible: boolean) {
  const ids = [...selectedIds.value];

  if (ids.length === 0) {
    return;
  }

  bulkBusy.value = true;

  try {
    await photosStore.bulkSetGuestVisible(tripId.value, ids, guestVisible);
    showToast({
      message: guestVisible
        ? 'Ausgewählte Fotos sind jetzt für Gäste sichtbar.'
        : 'Ausgewählte Fotos sind jetzt nur für die Reisegruppe sichtbar.',
      type: 'success',
    });
  } catch (err) {
    notifyError(err, 'Gast-Sichtbarkeit konnte nicht aktualisiert werden');
  } finally {
    bulkBusy.value = false;
  }
}

// Löschen mit Bestätigung für verknüpfte Fotos & 60s-Undo (Bulk & Einzel-Vorschau)
const showDeleteConfirmModal = ref(false);
const pendingDeleteIds = ref<number[]>([]);
const pendingDeleteFromBulk = ref(false);
const linkedPendingDeleteCount = computed(
  () =>
    pendingDeleteIds.value
      .map((id) => photosStore.photos.find((photo) => photo.id === id))
      .filter((photo): photo is TripPhoto => Boolean(photo && photo.links.length > 0)).length
);

function cancelPendingDelete() {
  showDeleteConfirmModal.value = false;
  pendingDeleteIds.value = [];
  pendingDeleteFromBulk.value = false;
}

function requestDeleteByIds(ids: number[], fromBulk: boolean) {
  const deletableIds = ids.filter((id) => {
    const photo = photosStore.photos.find((item) => item.id === id);
    return Boolean(photo && canDeletePhoto(photo));
  });

  if (deletableIds.length === 0 || bulkBusy.value) {
    return;
  }

  pendingDeleteIds.value = deletableIds;
  pendingDeleteFromBulk.value = fromBulk;

  const hasLinked = deletableIds.some((id) => {
    const photo = photosStore.photos.find((item) => item.id === id);
    return Boolean(photo && photo.links.length > 0);
  });

  if (hasLinked) {
    showDeleteConfirmModal.value = true;
    return;
  }

  void executePendingDelete();
}

function requestDeleteSelected() {
  if (!canDeleteSelected.value || selectedIds.value.size === 0) {
    return;
  }

  requestDeleteByIds([...selectedIds.value], true);
}

async function executePendingDelete() {
  showDeleteConfirmModal.value = false;
  const ids = [...pendingDeleteIds.value];
  const fromBulk = pendingDeleteFromBulk.value;
  pendingDeleteIds.value = [];
  pendingDeleteFromBulk.value = false;

  if (ids.length === 0) {
    return;
  }

  bulkBusy.value = true;

  try {
    let deletedIds: number[];

    if (ids.length === 1) {
      await photosStore.deletePhoto(ids[0]);
      deletedIds = [ids[0]];
    } else {
      const res = await photosStore.bulkDeletePhotos(tripId.value, ids);
      deletedIds = res.deleted_ids;
    }

    if (fromBulk) {
      clearSelection();
    } else if (deletedIds.length > 0) {
      const deletedSet = new Set(deletedIds);
      const nextSelected = new Set(selectedIds.value);
      let changed = false;

      for (const id of deletedSet) {
        if (nextSelected.delete(id)) {
          changed = true;
        }
      }

      if (changed) {
        selectedIds.value = nextSelected;
      }
    }

    if (deletedIds.length === 0) {
      return;
    }

    const deletedSet = new Set(deletedIds);
    previewPhotoIds.value = previewPhotoIds.value.filter((id) => !deletedSet.has(id));

    if (previewPhotoIds.value.length === 0) {
      previewOpen.value = false;
    }

    showToast({
      message:
        deletedIds.length === 1
          ? 'Foto in den Papierkorb verschoben.'
          : `${deletedIds.length} Fotos in den Papierkorb verschoben.`,
      type: 'info',
      duration: UNDO_TOAST_DURATION_MS,
      onRestore: async () => {
        try {
          await photosStore.restorePhotos(deletedIds);
          showToast({
            message:
              deletedIds.length === 1
                ? 'Foto wiederhergestellt.'
                : `${deletedIds.length} Fotos wiederhergestellt.`,
            type: 'success',
          });
        } catch (restoreErr) {
          notifyError(restoreErr, 'Fotos konnten nicht wiederhergestellt werden');
        }
      },
    });
  } catch (err) {
    notifyError(err, 'Fotos konnten nicht gelöscht werden');
  } finally {
    bulkBusy.value = false;
  }
}

watch(showDeleteConfirmModal, (open) => {
  if (!open && pendingDeleteIds.value.length > 0 && !bulkBusy.value) {
    pendingDeleteIds.value = [];
    pendingDeleteFromBulk.value = false;
  }
});

const showBulkLinkModal = ref(false);

function onBulkLinkSaved() {
  clearSelection();
}

// Foto-Lightbox (inkl. Social, EXIF/Karte, Metadaten & Objekt-Querverweise)
const previewOpen = ref(false);
const previewIndex = ref(0);
const previewPhotoIds = ref<number[]>([]);

const previewPhotos = computed<TripPhoto[]>(() =>
  previewPhotoIds.value
    .map((id) => visiblePhotos.value.find((photo) => photo.id === id))
    .filter((photo): photo is TripPhoto => photo != null)
);

function openPhotoPreview(photo: TripPhoto) {
  const idx = filteredPhotos.value.findIndex((item) => item.id === photo.id);

  if (idx === -1) {
    return;
  }

  previewPhotoIds.value = filteredPhotos.value.map((item) => item.id);
  previewIndex.value = idx;
  previewOpen.value = true;
}

// Hash-Scroll (#photo-<id>)
function scrollToHashPhoto(hash: string) {
  const id = hashHighlightId(hash, 'photo');
  focusedPhotoId.value = id;

  if (id == null) {
    lastHandledHash = hash;
    return;
  }

  if (!filteredPhotos.value.some((photo) => photo.id === id)) {
    return;
  }

  lastHandledHash = hash;
  void nextTick(() => {
    document.getElementById(`photo-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
}

watch(
  () => [route.hash, loading.value, filteredPhotos.value.length] as const,
  ([hash, isLoading]) => {
    if (!hash) {
      lastHandledHash = null;
      focusedPhotoId.value = null;
      return;
    }

    if (!isLoading && hash !== lastHandledHash) {
      scrollToHashPhoto(hash);
    }
  },
  { immediate: true }
);

watch(tripId, async () => {
  clearSelection();
  loading.value = true;
  await photosStore.load(tripId.value);
  loading.value = false;
});

onMounted(async () => {
  highlightedIds.value = liveSync.markSeen('photos');
  await photosStore.load(tripId.value);
  loading.value = false;
});

onUnmounted(() => {
  abortUpload();
});
</script>

<template>
  <!-- Drag&Drop ist progressive Enhancement; Hochladen per Tastatur erfolgt über den Hochladen-Button. -->
  <!-- eslint-disable-next-line vuejs-accessibility/no-static-element-interactions -->
  <div
    v-if="!loading"
    class="page photos-page"
    @dragenter="onDragEnter"
    @dragover="onDragOver"
    @dragleave="onDragLeave"
    @drop="onDrop"
  >
    <Transition name="drop-overlay-fade">
      <div v-if="isDragActive" class="drop-overlay" aria-hidden="true">
        <div class="drop-overlay-card">
          <AppIcon :icon="ACTION_ICONS.photoPlus" :size="36" group="actions" />
          <strong>Fotos hier ablegen zum Hochladen</strong>
        </div>
      </div>
    </Transition>

    <div class="header">
      <div class="title-wrap">
        <h1>
          <AppIcon :icon="SECTION_ICON_DEFS.photos" :size="24" group="navigation" />
          Fotos
        </h1>
        <Badge v-if="visiblePhotos.length > 0" variant="default">
          {{ visiblePhotos.length }}
        </Badge>
      </div>

      <div v-if="!isGuestView" class="header-actions">
        <Badge
          v-if="visiblePhotos.length > 0 && newFromOthersCount === 0"
          variant="success"
          size="md"
          class="download-status-badge"
          title="Alle Fotos dieses Urlaubs sind bereits heruntergeladen"
        >
          <AppIcon :icon="ACTION_ICONS.done" :size="14" group="actions" />
          <span>Alles heruntergeladen</span>
        </Badge>
        <Badge
          v-else-if="visiblePhotos.length > 0"
          variant="warning"
          size="md"
          as="button"
          interactive
          :count="newFromOthersCount"
          class="download-status-badge download-status-badge--pending"
          :aria-pressed="isFilteringNewFromOthers"
          :title="
            isFilteringNewFromOthers
              ? 'Filter für neue Fotos aufheben'
              : `${newFromOthersCount === 1 ? '1 neues Foto' : `${newFromOthersCount} neue Fotos`} von anderen anzeigen`
          "
          @click="toggleFilterNewFromOthers"
        >
          <AppIcon :icon="ACTION_ICONS.download" :size="14" group="actions" />
          <span>Neue Fotos vorhanden</span>
        </Badge>

        <Button
          v-if="newFromOthersCount > 0"
          variant="tonal"
          size="md"
          :icon="ACTION_ICONS.download"
          :loading="downloadingNewFromOthers"
          class="new-photos-btn"
          title="Alle neuen Fotos von anderen herunterladen"
          @click="downloadNewFromOthers"
        >
          <span class="new-photos-label-full">Alle neuen Fotos von anderen herunterladen</span>
          <span class="new-photos-label-short">Neue Fotos von anderen</span>
          <Badge variant="primary" size="sm">{{ newFromOthersCount }}</Badge>
        </Button>

        <Button
          v-if="visiblePhotos.length > 0"
          :variant="selectionMode ? 'tonal' : 'secondary'"
          size="md"
          :icon="selectionMode ? ACTION_ICONS.close : ACTION_ICONS.checklist"
          @click="selectionMode ? clearSelection() : (selectionMode = true)"
        >
          {{ selectionMode ? 'Fertig' : 'Auswählen' }}
        </Button>

        <Button
          variant="primary"
          size="md"
          :icon="ACTION_ICONS.photoPlus"
          :disabled="uploadRestricted || uploading"
          :title="uploadRestricted ? 'Im eingeschränkten Modus nicht verfügbar' : 'Fotos hochladen'"
          @click="triggerFilePicker"
        >
          Hochladen
        </Button>
        <input
          ref="fileInputRef"
          type="file"
          accept="image/*,.heic,.heif"
          multiple
          aria-label="Fotos auswählen"
          class="sr-only-input"
          @change="onFileInputChange"
        />
      </div>
    </div>

    <UploadProgressBar
      v-if="uploading"
      :current="uploadCurrent"
      :total="uploadTotal"
      :progress-percent="uploadPercent"
      :filename="uploadFileName"
      :error="uploadError"
      class="photos-upload-progress"
      @cancel="abortUpload"
    />

    <PhotosToolbar
      v-if="visiblePhotos.length > 0"
      v-model:search-query="searchQuery"
      v-model:date-from="dateFrom"
      v-model:date-to="dateTo"
      v-model:author-filter="authorFilter"
      v-model:location-filter="locationFilter"
      v-model:download-filter="downloadFilter"
      v-model:source-filter="sourceFilter"
      v-model:guest-visibility-filter="guestVisibilityFilter"
      v-model:likes-filter="likesFilter"
      v-model:sort-order="sortOrder"
      :author-options="authorOptions"
      :location-options="locationOptions"
      :active-filter-count="activeFilterCount"
      :active-filter-chips="activeFilterChips"
      :filtered-count="filteredPhotos.length"
      :total-count="visiblePhotos.length"
      :is-guest-view="isGuestView"
      @reset="resetFilters"
    />

    <div v-if="dayGroups.length > 0" class="day-groups">
      <section
        v-for="(group, groupIndex) in dayGroups"
        :key="group.date"
        class="day-group"
        :class="{ 'is-deferred-day': groupIndex >= DEFERRED_GROUP_START_INDEX }"
      >
        <header class="day-header">
          <Checkbox
            v-if="!isGuestView"
            size="sm"
            :checked="isDayAllSelected(group)"
            :indeterminate="isDayPartiallySelected(group)"
            :aria-label="`Alle Fotos vom ${group.label} auswählen`"
            @change="toggleSelectDay(group)"
          />
          <h2 class="day-title">{{ group.label }}</h2>
          <Badge v-if="group.tripDayLabel" variant="primary" size="sm">
            {{ group.tripDayLabel }}
          </Badge>
          <span class="day-count">{{ group.photos.length }}</span>
        </header>

        <div class="photo-grid">
          <PhotoGridTile
            v-for="photo in group.photos"
            :key="photo.id"
            :photo="photo"
            :selected="selectedIds.has(photo.id)"
            :selection-mode="effectiveSelectionMode"
            :is-guest-view="isGuestView"
            :current-user-id="currentUserId"
            :highlighted="highlightedIds.has(photo.id)"
            :focused="focusedPhotoId === photo.id"
            @open="openPhotoPreview"
            @toggle-select="toggleSelectPhoto"
          />
        </div>
      </section>
    </div>

    <EmptyState v-else-if="isGuestView">
      <AppIcon :icon="SECTION_ICON_DEFS.photos" :size="32" group="navigation" />
      <p>Noch keine Fotos für Gäste freigegeben.</p>
    </EmptyState>
    <EmptyState v-else-if="visiblePhotos.length === 0">
      <AppIcon :icon="SECTION_ICON_DEFS.photos" :size="32" group="navigation" />
      <p>Noch keine Fotos im Album. Ziehe Bilder hierher oder lade welche hoch.</p>
      <Button
        v-if="!uploadRestricted"
        variant="primary"
        :icon="ACTION_ICONS.photoPlus"
        @click="triggerFilePicker"
      >
        Erste Fotos hochladen
      </Button>
    </EmptyState>
    <EmptyState v-else>
      <AppIcon :icon="ACTION_ICONS.search" :size="28" group="actions" />
      <p>Keine Fotos für die aktuellen Filter gefunden.</p>
      <Button variant="secondary" :icon="ACTION_ICONS.refresh" @click="resetFilters">
        Filter zurücksetzen
      </Button>
    </EmptyState>

    <PhotoBulkActionBar
      v-if="!isGuestView"
      :selected-count="selectedIds.size"
      :filtered-count="filteredPhotos.length"
      :all-filtered-selected="allFilteredSelected"
      :can-delete-selected="canDeleteSelected"
      :has-any-hidden-from-guests="hasAnyHiddenFromGuests"
      :has-any-visible-to-guests="hasAnyVisibleToGuests"
      :has-any-not-downloaded="hasAnyNotDownloaded"
      :has-any-downloaded="hasAnyDownloaded"
      :busy="bulkBusy"
      :downloading-zip="downloadingZip"
      @clear="clearSelection"
      @select-all-filtered="selectAllFiltered"
      @download-zip="downloadSelectedZip"
      @mark-downloaded="bulkMarkDownloaded"
      @set-guest-visible="bulkSetGuestVisibility"
      @link-selected="showBulkLinkModal = true"
      @delete-selected="requestDeleteSelected"
    />

    <PhotoLinkEntityModal
      v-if="!isGuestView"
      v-model="showBulkLinkModal"
      :trip-id="tripId"
      :photo-ids="[...selectedIds]"
      @saved="onBulkLinkSaved"
    />

    <PhotoLightboxModal
      v-model="previewOpen"
      :photos="previewPhotos"
      :initial-index="previewIndex"
      :trip-id="tripId"
      :is-guest-view="isGuestView"
      :current-user-id="currentUserId"
      :can-delete="canDeletePhoto"
      @remove="(photoId) => requestDeleteByIds([photoId], false)"
    />

    <Modal
      v-model="showDeleteConfirmModal"
      :title="
        pendingDeleteIds.length === 1 ? 'Verknüpftes Foto löschen?' : 'Verknüpfte Fotos löschen?'
      "
      size="sm"
    >
      <p v-if="!pendingDeleteFromBulk" class="confirm-text">
        Dieses Foto ist noch mit Tagebucheinträgen, Spots, Terminen, Notizen oder Touren verknüpft
        und wird dort ausgeblendet. Es bleibt 30 Tage im Papierkorb wiederherstellbar.
      </p>
      <p v-else class="confirm-text">
        {{
          linkedPendingDeleteCount === 1
            ? '1 ausgewähltes Foto ist'
            : `${linkedPendingDeleteCount} ausgewählte Fotos sind`
        }}
        noch mit Tagebucheinträgen, Spots, Terminen, Notizen oder Touren verknüpft und
        {{ linkedPendingDeleteCount === 1 ? 'wird' : 'werden' }} dort ausgeblendet.
        {{
          pendingDeleteIds.length === 1
            ? 'Das gelöschte Foto bleibt 30 Tage im Papierkorb wiederherstellbar.'
            : 'Alle gelöschten Fotos bleiben 30 Tage im Papierkorb wiederherstellbar.'
        }}
      </p>
      <ButtonGroup align="end">
        <Button variant="secondary" @click="cancelPendingDelete">Abbrechen</Button>
        <Button variant="danger" :icon="ACTION_ICONS.delete" @click="executePendingDelete">
          In den Papierkorb
        </Button>
      </ButtonGroup>
    </Modal>
  </div>
  <ViewLoadingState v-else />
</template>

<style lang="scss" scoped>
.photos-page {
  position: relative;
  padding-bottom: calc(var(--space-3xl) + var(--navbar-bottom-offset, 0px));
}

.header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-sm);
  margin-bottom: var(--space-lg);
}

.title-wrap {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
}

.title-wrap h1 {
  margin: 0;
  display: inline-flex;
  align-items: center;
  gap: var(--space-sm);
  line-height: var(--line-height-none);
}

.header-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-xs);
}

.download-status-badge {
  flex-shrink: 0;
}

.new-photos-btn {
  max-width: 100%;
}

.new-photos-label-short {
  display: none;
}

.sr-only-input {
  display: none;
}

.photos-upload-progress {
  margin-top: 0;
  margin-bottom: var(--space-lg);
}

.day-groups {
  display: flex;
  flex-direction: column;
  gap: var(--space-xl);
}

.day-group {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.day-group.is-deferred-day {
  content-visibility: auto;
  contain-intrinsic-size: auto none auto 360px;
}

.day-header {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  flex-wrap: wrap;
}

.day-title {
  margin: 0;
  font-size: var(--font-size-md);
  font-weight: 700;
  line-height: var(--line-height-tight);
}

.day-count {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  font-variant-numeric: tabular-nums;
}

.photo-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(156px, 100%), 1fr));
  gap: var(--space-xs);
}

.drop-overlay {
  position: fixed;
  inset: var(--space-md);
  z-index: calc(var(--z-modal, 1000) + 5);
  display: flex;
  align-items: center;
  justify-content: center;
  background: color-mix(in srgb, var(--color-primary-tint) 82%, transparent);
  backdrop-filter: var(--backdrop-blur-md);
  border: 3px dashed var(--color-primary);
  border-radius: var(--radius-xl-squircle);
  corner-shape: squircle;
  pointer-events: none;
}

.drop-overlay-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-sm);
  color: var(--color-primary-dark);
  font-size: var(--font-size-lg);
  text-align: center;
  padding: var(--space-xl);
}

.drop-overlay-fade-enter-active,
.drop-overlay-fade-leave-active {
  transition:
    opacity var(--duration-base, 200ms) var(--ease-out-expo, cubic-bezier(0.16, 1, 0.3, 1)),
    transform var(--duration-base, 200ms) var(--ease-out-expo, cubic-bezier(0.16, 1, 0.3, 1));
}

.drop-overlay-fade-enter-active .drop-overlay-card,
.drop-overlay-fade-leave-active .drop-overlay-card {
  transition: transform var(--duration-base, 200ms)
    var(--ease-out-expo, cubic-bezier(0.16, 1, 0.3, 1));
}

.drop-overlay-fade-enter-from,
.drop-overlay-fade-leave-to {
  opacity: 0;
  transform: scale(0.985);
}

.drop-overlay-fade-enter-from .drop-overlay-card,
.drop-overlay-fade-leave-to .drop-overlay-card {
  transform: scale(0.94);
}

@media (prefers-reduced-motion: reduce) {
  .drop-overlay-fade-enter-active,
  .drop-overlay-fade-leave-active,
  .drop-overlay-fade-enter-active .drop-overlay-card,
  .drop-overlay-fade-leave-active .drop-overlay-card {
    transition: none;
  }
}

.confirm-text {
  margin: 0 0 var(--space-lg);
  font-size: var(--font-size-sm);
  line-height: var(--line-height-normal);
  color: var(--color-text);
}

@include container-app-main-down('mobile') {
  .photo-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--space-2xs);
  }

  .header {
    flex-direction: column;
    align-items: stretch;
  }

  .header-actions {
    width: 100%;
  }

  .download-status-badge {
    width: 100%;
    justify-content: center;
  }

  .new-photos-btn {
    width: 100%;
    justify-content: center;
  }

  .header-actions .btn:not(.new-photos-btn) {
    flex: 1 1 0;
    min-width: 0;
    justify-content: center;
  }

  .new-photos-label-full {
    display: none;
  }

  .new-photos-label-short {
    display: inline;
  }
}
</style>
