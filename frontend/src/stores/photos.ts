import { defineStore } from 'pinia';
import { ref, shallowRef, watch } from 'vue';
import { api, ApiError } from '../api/client';
import { restoreTrashItem } from '../api/trash';
import type { TripPhoto, UploadPhotoPayload, UploadPhotoResponse } from '../api/types';
import { useTripStore } from './trip';
import { useLiveSyncStore } from './liveSync';

const UPLOAD_TIMEOUT_MS = 60_000;
const HTTP_UNAUTHORIZED = 401;

function sortPhotosDesc(list: TripPhoto[]): TripPhoto[] {
  return [...list].sort((left, right) => {
    const tsCmp = right.effective_timestamp.localeCompare(left.effective_timestamp);
    return tsCmp !== 0 ? tsCmp : right.id - left.id;
  });
}

function extractFilenameFromDisposition(header: string | null, fallback: string): string {
  if (!header) {
    return fallback;
  }

  const utf8Match = /filename\*=UTF-8''([^;]+)/i.exec(header);

  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim());
    } catch {
      return fallback;
    }
  }

  const asciiMatch = /filename="([^"]+)"/i.exec(header) ?? /filename=([^;]+)/i.exec(header);

  if (asciiMatch?.[1]) {
    return asciiMatch[1].trim();
  }

  return fallback;
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function notifyPhotosChanged() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('photos-changed'));
  }
}

export const usePhotosStore = defineStore('photos', () => {
  const tripStore = useTripStore();
  const liveSync = useLiveSyncStore();

  const photos = shallowRef<TripPhoto[]>([]);
  const loaded = ref(false);
  const loading = ref(false);
  let loadSeq = 0;

  async function load(tripIdOverride?: number) {
    const seq = ++loadSeq;
    const tripId = tripIdOverride ?? tripStore.currentTripId;

    if (tripId == null) {
      photos.value = [];
      loaded.value = false;
      return;
    }

    loading.value = true;

    try {
      const res = await api.get<TripPhoto[]>(`/photos?trip_id=${tripId}`);

      if (seq !== loadSeq) {
        return;
      }

      photos.value = sortPhotosDesc(Array.isArray(res) ? res : []);
      loaded.value = true;
    } catch {
      // Offline und (noch) kein Cache-Eintrag
    } finally {
      if (seq === loadSeq) {
        loading.value = false;
      }
    }
  }

  function reset() {
    loadSeq += 1;
    photos.value = [];
    loaded.value = false;
    loading.value = false;
  }

  function upsertPhoto(photo: TripPhoto) {
    const idx = photos.value.findIndex((item) => item.id === photo.id);

    if (idx === -1) {
      photos.value = sortPhotosDesc([photo, ...photos.value]);
      return;
    }

    const copy = [...photos.value];
    copy[idx] = photo;
    photos.value = sortPhotosDesc(copy);
  }

  async function uploadPhoto(
    payload: UploadPhotoPayload,
    options?: { signal?: AbortSignal }
  ): Promise<UploadPhotoResponse> {
    const res = await api.post<UploadPhotoResponse>('/photos', payload, {
      noQueue: true,
      timeoutMs: UPLOAD_TIMEOUT_MS,
      signal: options?.signal,
    });
    upsertPhoto(res);
    notifyPhotosChanged();
    return res;
  }

  async function setGuestVisible(photoId: number, guestVisible: boolean) {
    const res = await api.patch<{ id: number; guest_visible: boolean }>(
      `/photos/${photoId}/guest-visibility`,
      { guest_visible: guestVisible }
    );
    const nextVal = res.guest_visible ? 1 : 0;
    photos.value = photos.value.map((photo) =>
      photo.id === photoId ? { ...photo, guest_visible: nextVal } : photo
    );
    notifyPhotosChanged();
    return res;
  }

  async function bulkSetGuestVisible(tripId: number, photoIds: number[], guestVisible: boolean) {
    const res = await api.post<{ updated: number; guest_visible: boolean }>(
      '/photos/bulk/guest-visibility',
      { trip_id: tripId, photo_ids: photoIds, guest_visible: guestVisible },
      { noQueue: true }
    );
    const idSet = new Set(photoIds);
    const nextVal = res.guest_visible ? 1 : 0;
    photos.value = photos.value.map((photo) =>
      idSet.has(photo.id) ? { ...photo, guest_visible: nextVal } : photo
    );
    notifyPhotosChanged();
    return res;
  }

  async function setDownloaded(photoId: number, downloaded: boolean) {
    const res = await api.put<{ id: number; downloaded: boolean; downloaded_at: string | null }>(
      `/photos/${photoId}/downloaded`,
      { downloaded }
    );
    photos.value = photos.value.map((photo) =>
      photo.id === photoId
        ? { ...photo, downloaded: res.downloaded, downloaded_at: res.downloaded_at }
        : photo
    );
    return res;
  }

  async function bulkSetDownloaded(tripId: number, photoIds: number[], downloaded: boolean) {
    const res = await api.post<{ updated: number; downloaded: boolean }>(
      '/photos/bulk/downloaded',
      { trip_id: tripId, photo_ids: photoIds, downloaded },
      { noQueue: true }
    );
    const idSet = new Set(photoIds);
    const now = downloaded ? new Date().toISOString() : null;
    photos.value = photos.value.map((photo) =>
      idSet.has(photo.id) ? { ...photo, downloaded, downloaded_at: now } : photo
    );
    return res;
  }

  async function deletePhoto(photoId: number) {
    await api.delete(`/photos/${photoId}`);
    photos.value = photos.value.filter((photo) => photo.id !== photoId);
    notifyPhotosChanged();
  }

  async function bulkDeletePhotos(tripId: number, photoIds: number[]) {
    const res = await api.post<{ deleted: number; deleted_ids: number[] }>(
      '/photos/bulk/delete',
      { trip_id: tripId, photo_ids: photoIds },
      { noQueue: true }
    );
    const deletedSet = new Set(res.deleted_ids);
    photos.value = photos.value.filter((photo) => !deletedSet.has(photo.id));
    notifyPhotosChanged();
    return res;
  }

  async function restorePhotos(photoIds: number[]) {
    await Promise.all(photoIds.map((id) => restoreTrashItem('trip_photo', id)));
    await load();
    notifyPhotosChanged();
  }

  async function downloadZip(
    tripId: number,
    options: { mode: 'selected'; photoIds: number[] } | { mode: 'new_from_others' },
    currentUserId?: number
  ) {
    const clientVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'unknown';
    const body =
      options.mode === 'new_from_others'
        ? { trip_id: tripId, mode: 'new_from_others' }
        : { trip_id: tripId, mode: 'selected', photo_ids: options.photoIds };

    const res = await fetch('/api/photos/download-zip', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Client-Version': clientVersion,
      },
      body: JSON.stringify(body),
    });

    if (res.status === HTTP_UNAUTHORIZED && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('reisotor:session-expired'));
    }

    if (!res.ok) {
      let message = 'ZIP-Download fehlgeschlagen';

      try {
        const parsed = (await res.json()) as { error?: string; message?: string };
        message = parsed?.error ?? parsed?.message ?? message;
      } catch {
        // kein JSON-Fehlerbody
      }

      throw new ApiError(res.status, message, { method: 'POST', path: '/photos/download-zip' });
    }

    const blob = await res.blob();
    const fallbackName = `reisotor-fotos-${tripId}.zip`;
    const filename = extractFilenameFromDisposition(
      res.headers.get('Content-Disposition'),
      fallbackName
    );
    triggerBlobDownload(blob, filename);

    // Optimistisch als heruntergeladen markieren
    const now = new Date().toISOString();

    if (options.mode === 'new_from_others') {
      photos.value = photos.value.map((photo) =>
        photo.uploaded_by !== currentUserId && !photo.downloaded
          ? { ...photo, downloaded: true, downloaded_at: now }
          : photo
      );
    } else {
      const idSet = new Set(options.photoIds);
      photos.value = photos.value.map((photo) =>
        idSet.has(photo.id) ? { ...photo, downloaded: true, downloaded_at: now } : photo
      );
    }
  }

  watch(
    () => liveSync.domainVersion.photos,
    () => {
      void load();
    }
  );

  watch(
    () => tripStore.currentTripId,
    () => {
      loaded.value = false;
      photos.value = [];
      void load();
    }
  );

  return {
    photos,
    loaded,
    loading,
    load,
    reset,
    upsertPhoto,
    uploadPhoto,
    setGuestVisible,
    bulkSetGuestVisible,
    setDownloaded,
    bulkSetDownloaded,
    deletePhoto,
    bulkDeletePhotos,
    restorePhotos,
    downloadZip,
  };
});
