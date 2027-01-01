import { defineStore } from 'pinia';
import { computed, onScopeDispose, ref, watch } from 'vue';
import { ApiError } from '../api/client';
import { useToast } from '../composables/useToast';
import { useErrorNotifier } from '../composables/useErrorNotifier';
import { preparePhotoForUpload } from '../utils/photoUpload';
import { isImageFile } from '../utils/fileUpload';
import { usePhotosStore } from './photos';

const PERCENT_FULL = 100;

export type ZipDownloadParams =
  | {
      tripId: number;
      mode: 'selected';
      photoIds: number[];
      currentUserId?: number;
    }
  | {
      tripId: number;
      mode: 'new_from_others';
      photoCount?: number;
      currentUserId?: number;
    };

function isViewingTripPhotos(tripId: number): boolean {
  if (typeof window === 'undefined') {
    return false;
  }

  return window.location.pathname.replace(/\/+$/, '').endsWith(`/trip/${tripId}/photos`);
}

function buildPhotosToastAction(tripId: number) {
  if (isViewingTripPhotos(tripId)) {
    return undefined;
  }

  return {
    label: 'Zu Fotos',
    to: `/trip/${tripId}/photos`,
    icon: 'arrowRight' as const,
  };
}

export const usePhotoTransfersStore = defineStore('photoTransfers', () => {
  const photosStore = usePhotosStore();
  const { showToast } = useToast();
  const { notifyError } = useErrorNotifier();

  // Upload-State
  const uploadActive = ref(false);
  const uploadTripId = ref<number | null>(null);
  const uploadCurrent = ref(1);
  const uploadTotal = ref(0);
  const uploadFileName = ref('');
  const uploadPercent = ref(0);
  const uploadError = ref('');
  let uploadAbortController: AbortController | null = null;

  // ZIP-Download-State
  const downloadActive = ref(false);
  const downloadTripId = ref<number | null>(null);
  const downloadMode = ref<'selected' | 'new_from_others' | null>(null);
  const downloadCount = ref(0);
  let downloadAbortController: AbortController | null = null;

  const hasActiveTransfer = computed(() => uploadActive.value || downloadActive.value);

  function resetUploadState() {
    uploadActive.value = false;
    uploadTripId.value = null;
    uploadCurrent.value = 1;
    uploadTotal.value = 0;
    uploadFileName.value = '';
    uploadPercent.value = 0;
    uploadError.value = '';
  }

  function resetDownloadState() {
    downloadActive.value = false;
    downloadTripId.value = null;
    downloadMode.value = null;
    downloadCount.value = 0;
  }

  function cancelUpload() {
    const controller = uploadAbortController;
    uploadAbortController = null;
    controller?.abort();
    resetUploadState();
  }

  function cancelDownload() {
    const controller = downloadAbortController;
    downloadAbortController = null;
    controller?.abort();
    resetDownloadState();
  }

  function abortAll() {
    cancelUpload();
    cancelDownload();
  }

  async function startUpload(tripId: number, fileList: FileList | File[] | null) {
    if (!fileList) {
      return;
    }

    if (uploadActive.value) {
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
    uploadActive.value = true;
    uploadTripId.value = tripId;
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
            { trip_id: tripId, ...prepared },
            { signal: controller.signal }
          );

          if (controller.signal.aborted) {
            break;
          }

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
            action: buildPhotosToastAction(tripId),
          });
        }
      }
    } finally {
      if (uploadAbortController === controller) {
        uploadAbortController = null;
        resetUploadState();
      }
    }
  }

  async function startZipDownload(params: ZipDownloadParams) {
    if (downloadActive.value) {
      showToast({
        message: 'Es läuft bereits ein ZIP-Download. Bitte warte, bis er abgeschlossen ist.',
        type: 'warning',
      });
      return;
    }

    if (params.mode === 'selected' && params.photoIds.length === 0) {
      return;
    }

    const controller = new AbortController();
    downloadAbortController = controller;
    downloadActive.value = true;
    downloadTripId.value = params.tripId;
    downloadMode.value = params.mode;
    downloadCount.value =
      params.mode === 'selected' ? params.photoIds.length : (params.photoCount ?? 0);

    try {
      const options =
        params.mode === 'new_from_others'
          ? ({ mode: 'new_from_others' } as const)
          : ({ mode: 'selected', photoIds: params.photoIds } as const);

      await photosStore.downloadZip(params.tripId, options, params.currentUserId, {
        signal: controller.signal,
      });

      if (controller.signal.aborted) {
        return;
      }

      let message: string;

      if (params.mode === 'new_from_others') {
        message = 'Neue Fotos von anderen wurden als ZIP heruntergeladen.';
      } else if (params.photoIds.length === 1) {
        message = 'Foto heruntergeladen.';
      } else {
        message = `${params.photoIds.length} Fotos als ZIP heruntergeladen.`;
      }

      showToast({
        message,
        type: 'success',
        action: buildPhotosToastAction(params.tripId),
      });
    } catch (err) {
      if (controller.signal.aborted) {
        return;
      }

      notifyError(err, 'ZIP-Download fehlgeschlagen');
    } finally {
      if (downloadAbortController === controller) {
        downloadAbortController = null;
        resetDownloadState();
      }
    }
  }

  function handleBeforeUnload(event: BeforeUnloadEvent) {
    if (!hasActiveTransfer.value) {
      return;
    }

    event.preventDefault();
    event.returnValue = '';
  }

  function detachBeforeUnloadListener() {
    if (typeof window !== 'undefined') {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    }
  }

  watch(
    hasActiveTransfer,
    (active) => {
      if (typeof window === 'undefined') {
        return;
      }

      if (active) {
        window.addEventListener('beforeunload', handleBeforeUnload);
      } else {
        window.removeEventListener('beforeunload', handleBeforeUnload);
      }
    },
    { immediate: true }
  );

  onScopeDispose(() => {
    detachBeforeUnloadListener();
  });

  return {
    uploadActive,
    uploadTripId,
    uploadCurrent,
    uploadTotal,
    uploadFileName,
    uploadPercent,
    uploadError,
    downloadActive,
    downloadTripId,
    downloadMode,
    downloadCount,
    hasActiveTransfer,
    startUpload,
    cancelUpload,
    startZipDownload,
    cancelDownload,
    abortAll,
  };
});
