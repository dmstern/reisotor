import { defineStore } from 'pinia';
import { ref, shallowRef, watch } from 'vue';
import { api, ApiError } from '../api/client';
import { restoreTrashItem } from '../api/trash';
import type {
  PhotoComment,
  PhotoLinkDomain,
  TripPhoto,
  UpdatePhotoPayload,
  UploadPhotoPayload,
  UploadPhotoResponse,
} from '../api/types';
import { DEMO_MODE } from '../demo/isDemoMode';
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

function notifyAttachmentsChanged(domain: PhotoLinkDomain, entityId: number) {
  if (domain !== 'diary' && typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('attachments-changed', {
        detail: { domain, entityId },
      })
    );
  }
}

export const usePhotosStore = defineStore('photos', () => {
  const tripStore = useTripStore();
  const liveSync = useLiveSyncStore();

  const photos = shallowRef<TripPhoto[]>([]);
  const loaded = ref(false);
  const loadedTripId = ref<number | null>(null);
  const loading = ref(false);
  const comments = shallowRef<PhotoComment[]>([]);
  const commentsLoaded = ref(false);
  const commentsLoading = ref(false);
  let loadSeq = 0;
  let commentsLoadSeq = 0;
  const likeQueue = new Map<number, Promise<void>>();
  const commentLikeQueue = new Map<number, Promise<void>>();

  async function load(tripIdOverride?: number) {
    const seq = ++loadSeq;
    const tripId = tripIdOverride ?? tripStore.currentTripId;

    if (tripId == null) {
      photos.value = [];
      loaded.value = false;
      loadedTripId.value = null;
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
      loadedTripId.value = tripId;
    } catch {
      // Offline und (noch) kein Cache-Eintrag
    } finally {
      if (seq === loadSeq) {
        loading.value = false;
      }
    }
  }

  async function loadComments(tripIdOverride?: number) {
    const seq = ++commentsLoadSeq;
    const tripId = tripIdOverride ?? tripStore.currentTripId;

    if (tripId == null) {
      comments.value = [];
      commentsLoaded.value = false;
      return;
    }

    commentsLoading.value = true;

    try {
      const res = await api.get<PhotoComment[]>(`/photos/comments?trip_id=${tripId}`);

      if (seq !== commentsLoadSeq) {
        return;
      }

      comments.value = Array.isArray(res) ? res : [];
      commentsLoaded.value = true;
    } catch {
      // Offline oder vorübergehender Fehler
    } finally {
      if (seq === commentsLoadSeq) {
        commentsLoading.value = false;
      }
    }
  }

  function reset() {
    loadSeq += 1;
    commentsLoadSeq += 1;
    photos.value = [];
    loaded.value = false;
    loadedTripId.value = null;
    loading.value = false;
    comments.value = [];
    commentsLoaded.value = false;
    commentsLoading.value = false;
    likeQueue.clear();
    commentLikeQueue.clear();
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

    if (loadedTripId.value === payload.trip_id) {
      upsertPhoto(res);
    }

    notifyPhotosChanged();
    return res;
  }

  async function updatePhoto(photoId: number, payload: UpdatePhotoPayload): Promise<TripPhoto> {
    const res = await api.patch<TripPhoto>(`/photos/${photoId}`, payload);
    upsertPhoto(res);
    notifyPhotosChanged();
    return res;
  }

  async function downloadPhoto(photo: TripPhoto): Promise<void> {
    const now = new Date().toISOString();

    if (DEMO_MODE || photo.url.startsWith('data:')) {
      const link = document.createElement('a');
      link.href = photo.url;
      link.download = photo.original_name || 'foto.jpg';
      link.rel = 'noopener';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      photos.value = photos.value.map((item) =>
        item.id === photo.id ? { ...item, downloaded: true, downloaded_at: now } : item
      );
      return;
    }

    const clientVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'unknown';
    const res = await fetch(`/api/photos/${photo.id}/download`, {
      method: 'GET',
      credentials: 'include',
      headers: {
        'X-Client-Version': clientVersion,
      },
    });

    if (res.status === HTTP_UNAUTHORIZED && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('reisotor:session-expired'));
    }

    if (!res.ok) {
      let message = 'Download fehlgeschlagen';

      try {
        const parsed = (await res.json()) as { error?: string; message?: string };
        message = parsed?.error ?? parsed?.message ?? message;
      } catch {
        // kein JSON-Fehlerbody
      }

      throw new ApiError(res.status, message, {
        method: 'GET',
        path: `/photos/${photo.id}/download`,
      });
    }

    const blob = await res.blob();
    const filename = extractFilenameFromDisposition(
      res.headers.get('Content-Disposition'),
      photo.original_name || 'foto.jpg'
    );
    triggerBlobDownload(blob, filename);
    photos.value = photos.value.map((item) =>
      item.id === photo.id ? { ...item, downloaded: true, downloaded_at: now } : item
    );
  }

  async function toggleLike(photoId: number): Promise<{ liked: boolean; like_count: number }> {
    const previous = likeQueue.get(photoId) ?? Promise.resolve();
    let result: { liked: boolean; like_count: number } | undefined;
    let error: unknown;
    let hasError = false;

    const current = previous.then(async () => {
      const target = photos.value.find((item) => item.id === photoId);
      const prevLiked = target?.liked ?? false;
      const prevCount = target?.like_count ?? 0;
      const optimisticLiked = !prevLiked;
      const optimisticCount = Math.max(0, prevCount + (optimisticLiked ? 1 : -1));

      if (target) {
        photos.value = photos.value.map((item) =>
          item.id === photoId
            ? { ...item, liked: optimisticLiked, like_count: optimisticCount }
            : item
        );
      }

      try {
        const res = await api.post<{ liked: boolean; like_count: number }>(
          `/photos/${photoId}/like`
        );
        result = res;
        photos.value = photos.value.map((item) =>
          item.id === photoId ? { ...item, liked: res.liked, like_count: res.like_count } : item
        );
      } catch (err) {
        hasError = true;
        error = err;

        if (target) {
          photos.value = photos.value.map((item) =>
            item.id === photoId ? { ...item, liked: prevLiked, like_count: prevCount } : item
          );
        }
      }
    });

    likeQueue.set(photoId, current);
    await current;

    if (likeQueue.get(photoId) === current) {
      likeQueue.delete(photoId);
    }

    if (hasError) {
      throw error;
    }

    return result!;
  }

  async function addComment(photoId: number, content: string): Promise<PhotoComment> {
    const created = await api.post<PhotoComment>(`/photos/${photoId}/comments`, { content });
    comments.value = [...comments.value, created];
    photos.value = photos.value.map((item) =>
      item.id === photoId ? { ...item, comment_count: item.comment_count + 1 } : item
    );
    return created;
  }

  async function updateComment(commentId: number, content: string): Promise<PhotoComment> {
    const updated = await api.put<PhotoComment>(`/photos/comments/${commentId}`, { content });
    comments.value = comments.value.map((comment) =>
      comment.id === commentId ? updated : comment
    );
    return updated;
  }

  async function deleteComment(commentId: number, photoId: number): Promise<void> {
    await api.delete(`/photos/comments/${commentId}`);
    comments.value = comments.value.filter((comment) => comment.id !== commentId);
    photos.value = photos.value.map((item) =>
      item.id === photoId ? { ...item, comment_count: Math.max(0, item.comment_count - 1) } : item
    );
  }

  async function toggleCommentLike(
    commentId: number
  ): Promise<{ liked: boolean; like_count: number }> {
    const previous = commentLikeQueue.get(commentId) ?? Promise.resolve();
    let result: { liked: boolean; like_count: number } | undefined;
    let error: unknown;
    let hasError = false;

    const current = previous.then(async () => {
      const target = comments.value.find((item) => item.id === commentId);
      const prevLiked = Boolean(target?.liked);
      const prevCount = target?.like_count ?? 0;
      const optimisticLiked = !prevLiked;
      const optimisticCount = Math.max(0, prevCount + (optimisticLiked ? 1 : -1));

      if (target) {
        comments.value = comments.value.map((item) =>
          item.id === commentId
            ? { ...item, liked: optimisticLiked, like_count: optimisticCount }
            : item
        );
      }

      try {
        const res = await api.post<{ liked: boolean; like_count: number }>(
          `/photos/comments/${commentId}/like`
        );
        result = res;
        comments.value = comments.value.map((item) =>
          item.id === commentId ? { ...item, liked: res.liked, like_count: res.like_count } : item
        );
      } catch (err) {
        hasError = true;
        error = err;

        if (target) {
          comments.value = comments.value.map((item) =>
            item.id === commentId ? { ...item, liked: prevLiked, like_count: prevCount } : item
          );
        }
      }
    });

    commentLikeQueue.set(commentId, current);
    await current;

    if (commentLikeQueue.get(commentId) === current) {
      commentLikeQueue.delete(commentId);
    }

    if (hasError) {
      throw error;
    }

    return result!;
  }

  async function setGuestVisible(
    photoId: number,
    guestVisible: boolean,
    options?: { applyToStore?: boolean }
  ) {
    const res = await api.patch<{ id: number; guest_visible: boolean }>(
      `/photos/${photoId}/guest-visibility`,
      { guest_visible: guestVisible }
    );

    if (options?.applyToStore !== false) {
      const nextVal = res.guest_visible ? 1 : 0;
      photos.value = photos.value.map((photo) =>
        photo.id === photoId ? { ...photo, guest_visible: nextVal } : photo
      );
    }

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

  async function setDownloaded(
    photoId: number,
    downloaded: boolean,
    options?: { applyToStore?: boolean }
  ) {
    const res = await api.put<{ id: number; downloaded: boolean; downloaded_at: string | null }>(
      `/photos/${photoId}/downloaded`,
      { downloaded }
    );

    if (options?.applyToStore !== false) {
      photos.value = photos.value.map((photo) =>
        photo.id === photoId
          ? { ...photo, downloaded: res.downloaded, downloaded_at: res.downloaded_at }
          : photo
      );
    }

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

  async function linkPhoto(
    photoId: number,
    domain: PhotoLinkDomain,
    entityId: number
  ): Promise<TripPhoto> {
    const res = await api.post<TripPhoto>(`/photos/${photoId}/links`, {
      domain,
      entity_id: entityId,
    });
    upsertPhoto(res);
    notifyPhotosChanged();
    notifyAttachmentsChanged(domain, entityId);
    return res;
  }

  async function unlinkPhoto(
    photoId: number,
    domain: PhotoLinkDomain,
    entityId: number
  ): Promise<void> {
    await api.delete(`/photos/${photoId}/links?domain=${domain}&entity_id=${entityId}`);
    photos.value = photos.value.map((photo) =>
      photo.id === photoId
        ? {
            ...photo,
            links: photo.links.filter(
              (link) => !(link.domain === domain && link.entity_id === entityId)
            ),
          }
        : photo
    );
    notifyPhotosChanged();
    notifyAttachmentsChanged(domain, entityId);
  }

  async function bulkLinkPhotos(
    tripId: number,
    photoIds: number[],
    domain: PhotoLinkDomain,
    entityId: number
  ): Promise<{ linked: number }> {
    const res = await api.post<{ linked: number }>(
      '/photos/bulk/links',
      { trip_id: tripId, photo_ids: photoIds, domain, entity_id: entityId },
      { noQueue: true }
    );
    await load(tripId);
    notifyPhotosChanged();
    notifyAttachmentsChanged(domain, entityId);
    return res;
  }

  async function downloadZip(
    tripId: number,
    options: { mode: 'selected'; photoIds: number[] } | { mode: 'new_from_others' },
    currentUserId?: number,
    fetchOptions?: { signal?: AbortSignal }
  ) {
    if (DEMO_MODE) {
      if (fetchOptions?.signal?.aborted) {
        return;
      }

      if (loadedTripId.value === tripId) {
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

      return;
    }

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
      signal: fetchOptions?.signal,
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

    if (fetchOptions?.signal?.aborted) {
      return;
    }

    const fallbackName = `reisotor-fotos-${tripId}.zip`;
    const filename = extractFilenameFromDisposition(
      res.headers.get('Content-Disposition'),
      fallbackName
    );
    triggerBlobDownload(blob, filename);

    // Optimistisch als heruntergeladen markieren (nur wenn derselbe Urlaub noch geladen ist)
    if (loadedTripId.value === tripId) {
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
  }

  watch(
    () => liveSync.domainVersion.photos,
    () => {
      void load();

      if (commentsLoaded.value) {
        void loadComments();
      }
    }
  );

  watch(
    () => tripStore.currentTripId,
    () => {
      loaded.value = false;
      loadedTripId.value = null;
      photos.value = [];
      commentsLoadSeq += 1;
      comments.value = [];
      commentsLoaded.value = false;
      commentsLoading.value = false;
      void load();
    }
  );

  return {
    photos,
    loaded,
    loadedTripId,
    loading,
    comments,
    commentsLoaded,
    commentsLoading,
    load,
    loadComments,
    reset,
    upsertPhoto,
    uploadPhoto,
    updatePhoto,
    downloadPhoto,
    toggleLike,
    addComment,
    updateComment,
    deleteComment,
    toggleCommentLike,
    setGuestVisible,
    bulkSetGuestVisible,
    setDownloaded,
    bulkSetDownloaded,
    deletePhoto,
    bulkDeletePhotos,
    restorePhotos,
    linkPhoto,
    unlinkPhoto,
    bulkLinkPhotos,
    downloadZip,
  };
});
