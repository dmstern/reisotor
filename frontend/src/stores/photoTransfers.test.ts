// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { nextTick } from 'vue';
import type { UploadPhotoResponse } from '../api/types';
import { usePhotoTransfersStore } from './photoTransfers';
import { usePhotosStore } from './photos';
import { useToast } from '../composables/useToast';

const preparePhotoForUploadMock = vi.fn();

vi.mock('../utils/photoUpload', () => ({
  preparePhotoForUpload: (...args: unknown[]) => preparePhotoForUploadMock(...args),
}));

function makeImageFile(name: string): File {
  return new File(['img-bytes'], name, { type: 'image/jpeg' });
}

function makeUploadResponse(id: number, duplicate = false): UploadPhotoResponse {
  return {
    id,
    trip_id: 7,
    filename: `file-${id}.jpg`,
    thumb_filename: `thumb-${id}.jpg`,
    original_name: `photo-${id}.jpg`,
    mime_type: 'image/jpeg',
    size_bytes: 1234,
    sha256: null,
    original_sha256: null,
    width: 1000,
    height: 800,
    caption: null,
    taken_at: null,
    taken_at_manual: 0,
    lat: null,
    lng: null,
    altitude: null,
    location_name: null,
    location_resolved_at: null,
    source_type: 'album',
    guest_visible: 0,
    uploaded_by: 1,
    created_at: '2026-01-01T10:00:00.000Z',
    updated_at: null,
    deleted_at: null,
    uploader_username: 'Tester',
    url: `/api/uploads/file-${id}.jpg`,
    thumb_url: `/api/uploads/thumb-${id}.jpg`,
    has_thumb: true,
    downloaded: false,
    downloaded_at: null,
    like_count: 0,
    liked: false,
    comment_count: 0,
    links: [],
    effective_date: '2026-01-01',
    effective_timestamp: '2026-01-01T10:00:00.000Z',
    date_source: 'upload',
    duplicate,
  };
}

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('usePhotoTransfersStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    useToast().clearToasts();
    preparePhotoForUploadMock.mockReset();
    preparePhotoForUploadMock.mockImplementation(async (file: File) => ({
      data: 'data:image/jpeg;base64,AAAA',
      thumbnail_data: 'data:image/jpeg;base64,BBBB',
      filename: file.name,
    }));
    window.history.replaceState({}, '', '/trip/7');
  });

  afterEach(() => {
    const store = usePhotoTransfersStore();
    store.abortAll();
    vi.restoreAllMocks();
  });

  it('uploads files sequentially, updates progress, and adds Zu Fotos toast action when outside photos view', async () => {
    const photosStore = usePhotosStore();
    const uploadMock = vi
      .spyOn(photosStore, 'uploadPhoto')
      .mockResolvedValueOnce(makeUploadResponse(1))
      .mockResolvedValueOnce(makeUploadResponse(2, true));

    const transfers = usePhotoTransfersStore();
    await transfers.startUpload(7, [makeImageFile('a.jpg'), makeImageFile('b.jpg')]);

    expect(uploadMock).toHaveBeenCalledTimes(2);
    expect(transfers.uploadActive).toBe(false);
    expect(transfers.uploadTripId).toBeNull();
    expect(transfers.uploadPercent).toBe(0);

    const { toasts } = useToast();
    expect(toasts.value).toHaveLength(1);
    expect(toasts.value[0].message).toContain('1 Foto hochgeladen');
    expect(toasts.value[0].message).toContain('1 bereits vorhanden');
    expect(toasts.value[0].type).toBe('success');
    expect(toasts.value[0].action?.label).toBe('Zu Fotos');
    expect(toasts.value[0].action?.to).toBe('/trip/7/photos');
  });

  it('omits Zu Fotos toast action when already viewing the trip photos page', async () => {
    window.history.replaceState({}, '', '/trip/7/photos');
    const photosStore = usePhotosStore();
    vi.spyOn(photosStore, 'uploadPhoto').mockResolvedValueOnce(makeUploadResponse(1));

    const transfers = usePhotoTransfersStore();
    await transfers.startUpload(7, [makeImageFile('a.jpg')]);

    const { toasts } = useToast();
    expect(toasts.value).toHaveLength(1);
    expect(toasts.value[0].message).toBe('1 Foto hochgeladen');
    expect(toasts.value[0].action).toBeUndefined();
  });

  it('omits Zu Fotos toast action when viewing the trip photos page with trailing slash', async () => {
    window.history.replaceState({}, '', '/trip/7/photos/');
    const photosStore = usePhotosStore();
    vi.spyOn(photosStore, 'uploadPhoto').mockResolvedValueOnce(makeUploadResponse(1));

    const transfers = usePhotoTransfersStore();
    await transfers.startUpload(7, [makeImageFile('a.jpg')]);

    const { toasts } = useToast();
    expect(toasts.value).toHaveLength(1);
    expect(toasts.value[0].action).toBeUndefined();
  });

  it('ignores late uploadPhoto resolution after cancelUpload without updating progress or showing toast', async () => {
    const photosStore = usePhotosStore();
    const pending = deferred<UploadPhotoResponse>();
    vi.spyOn(photosStore, 'uploadPhoto').mockReturnValueOnce(pending.promise);

    const transfers = usePhotoTransfersStore();
    const uploadPromise = transfers.startUpload(7, [makeImageFile('race.jpg')]);
    await vi.waitFor(() => {
      expect(transfers.uploadActive).toBe(true);
    });

    transfers.cancelUpload();
    expect(transfers.uploadActive).toBe(false);
    expect(transfers.uploadPercent).toBe(0);

    pending.resolve(makeUploadResponse(99));
    await uploadPromise;

    expect(transfers.uploadActive).toBe(false);
    expect(transfers.uploadPercent).toBe(0);
    expect(useToast().toasts.value).toHaveLength(0);
  });

  it('rejects a second concurrent upload with a warning toast', async () => {
    const photosStore = usePhotosStore();
    const pending = deferred<UploadPhotoResponse>();
    vi.spyOn(photosStore, 'uploadPhoto').mockReturnValueOnce(pending.promise);

    const transfers = usePhotoTransfersStore();
    const firstUpload = transfers.startUpload(7, [makeImageFile('a.jpg')]);
    await nextTick();
    expect(transfers.uploadActive).toBe(true);

    await transfers.startUpload(7, [makeImageFile('b.jpg')]);

    const { toasts } = useToast();
    expect(toasts.value.some((t) => t.type === 'warning' && t.message.includes('Upload'))).toBe(
      true
    );

    pending.resolve(makeUploadResponse(1));
    await firstUpload;
  });

  it('aborts an active upload via AbortSignal and resets state without error toast', async () => {
    const photosStore = usePhotosStore();
    let receivedSignal: AbortSignal | undefined;
    const pending = deferred<UploadPhotoResponse>();

    vi.spyOn(photosStore, 'uploadPhoto').mockImplementationOnce((_payload, options) => {
      receivedSignal = options?.signal;
      return pending.promise;
    });

    const transfers = usePhotoTransfersStore();
    const uploadPromise = transfers.startUpload(7, [makeImageFile('slow.jpg')]);
    await vi.waitFor(() => {
      expect(receivedSignal).toBeDefined();
    });

    transfers.cancelUpload();
    expect(receivedSignal?.aborted).toBe(true);
    expect(transfers.uploadActive).toBe(false);
    expect(transfers.uploadTotal).toBe(0);

    pending.reject(new DOMException('Aborted', 'AbortError'));
    await uploadPromise;

    expect(useToast().toasts.value).toHaveLength(0);
  });

  it('starts ZIP download with AbortSignal, rejects parallel download, and cancels silently', async () => {
    const photosStore = usePhotosStore();
    let receivedSignal: AbortSignal | undefined;
    const pending = deferred<void>();

    const downloadSpy = vi
      .spyOn(photosStore, 'downloadZip')
      .mockImplementationOnce((_tripId, _opts, _userId, fetchOptions) => {
        receivedSignal = fetchOptions?.signal;
        return pending.promise;
      });

    const transfers = usePhotoTransfersStore();
    const dlPromise = transfers.startZipDownload({
      tripId: 7,
      mode: 'selected',
      photoIds: [10, 11],
      currentUserId: 1,
    });

    expect(transfers.downloadActive).toBe(true);
    expect(transfers.downloadCount).toBe(2);
    expect(transfers.downloadMode).toBe('selected');
    expect(downloadSpy).toHaveBeenCalledTimes(1);

    await transfers.startZipDownload({
      tripId: 7,
      mode: 'new_from_others',
      photoCount: 3,
      currentUserId: 1,
    });
    expect(
      useToast().toasts.value.some((t) => t.type === 'warning' && t.message.includes('ZIP'))
    ).toBe(true);
    expect(downloadSpy).toHaveBeenCalledTimes(1);

    useToast().clearToasts();
    transfers.cancelDownload();
    expect(receivedSignal?.aborted).toBe(true);
    expect(transfers.downloadActive).toBe(false);

    pending.reject(new DOMException('Aborted', 'AbortError'));
    await dlPromise;

    expect(useToast().toasts.value).toHaveLength(0);
  });

  it('shows success toast with Zu Fotos action after ZIP download completes outside photos view', async () => {
    const photosStore = usePhotosStore();
    vi.spyOn(photosStore, 'downloadZip').mockResolvedValueOnce(undefined);

    const transfers = usePhotoTransfersStore();
    await transfers.startZipDownload({
      tripId: 7,
      mode: 'selected',
      photoIds: [1, 2, 3],
      currentUserId: 1,
    });

    const { toasts } = useToast();
    expect(toasts.value).toHaveLength(1);
    expect(toasts.value[0].type).toBe('success');
    expect(toasts.value[0].message).toBe('3 Fotos als ZIP heruntergeladen.');
    expect(toasts.value[0].action?.to).toBe('/trip/7/photos');
  });

  it('registers beforeunload listener only while a transfer is active', async () => {
    const addSpy = vi.spyOn(window, 'addEventListener');
    const removeSpy = vi.spyOn(window, 'removeEventListener');

    const photosStore = usePhotosStore();
    const pending = deferred<void>();
    vi.spyOn(photosStore, 'downloadZip').mockReturnValueOnce(pending.promise);

    const transfers = usePhotoTransfersStore();
    await nextTick();
    expect(addSpy.mock.calls.some(([type]) => type === 'beforeunload')).toBe(false);

    const dlPromise = transfers.startZipDownload({
      tripId: 7,
      mode: 'new_from_others',
      photoCount: 4,
    });
    await nextTick();

    expect(addSpy.mock.calls.some(([type]) => type === 'beforeunload')).toBe(true);

    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);

    transfers.abortAll();
    await nextTick();
    expect(removeSpy.mock.calls.some(([type]) => type === 'beforeunload')).toBe(true);

    pending.resolve();
    await dlPromise;
  });
});
