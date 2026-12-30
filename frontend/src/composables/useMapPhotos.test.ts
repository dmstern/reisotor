// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { nextTick } from 'vue';
import { setActivePinia, createPinia } from 'pinia';
import { useMapPhotos } from './useMapPhotos';
import { api } from '../api/client';
import { useTripStore } from '../stores/trip';

class MockEventSource {
  addEventListener = vi.fn();
  removeEventListener = vi.fn();
  close = vi.fn();
}
vi.stubGlobal('EventSource', MockEventSource);

vi.mock('../utils/imageCompression', () => ({
  extractExifFromUrl: vi.fn(),
}));

describe('useMapPhotos', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
  });

  it('initializes photo preview and points empty', () => {
    const { photoPreviewOpen, excursionPhotoPoints, allTripPhotoPoints, allTripPhotosLoaded } =
      useMapPhotos();

    expect(photoPreviewOpen.value).toBe(false);
    expect(excursionPhotoPoints.value).toEqual([]);
    expect(allTripPhotoPoints.value).toEqual([]);
    expect(allTripPhotosLoaded.value).toBe(false);
  });

  it('opens and closes photo preview modal with custom attachments', async () => {
    const photos = useMapPhotos();
    const testItem = { url: 'https://example.com/test.jpg', original_name: 'test.jpg' };

    photos.openPhotoPreview([testItem], 0);
    expect(photos.photoPreviewOpen.value).toBe(true);
    expect(photos.photoPreviewIndex.value).toBe(0);
    expect(photos.photoPreviewAttachments.value).toEqual([testItem]);

    photos.photoPreviewOpen.value = false;
    await nextTick();
    expect(photos.activePreviewAttachments.value).toEqual([]);
  });

  it('loads all trip photos and parses valid image attachments', async () => {
    const tripStore = useTripStore();
    tripStore.currentTripId = 1;

    vi.spyOn(api, 'get').mockImplementation(async (path: string) => {
      if (path.startsWith('/attachments')) {
        return [
          {
            id: 1,
            trip_id: 1,
            url: 'https://example.com/photo1.jpg',
            original_name: 'photo1.jpg',
            mime_type: 'image/jpeg',
            size_bytes: 1000,
            created_at: '2026-06-01T12:00:00Z',
          },
        ];
      }

      return [];
    });

    const imageCompression = await import('../utils/imageCompression');
    vi.mocked(imageCompression.extractExifFromUrl).mockResolvedValue({
      latitude: 48.8584,
      longitude: 2.2945,
      dateTime: new Date('2026-06-01T12:00:00Z'),
    });

    const photos = useMapPhotos();
    await photos.loadAllTripPhotos();

    expect(photos.allTripPhotosLoaded.value).toBe(true);
    expect(photos.allTripPhotoPoints.value.length).toBe(1);
    expect(photos.allTripPhotoPoints.value[0].title).toBe('photo1.jpg');
    expect(photos.allTripPhotoPoints.value[0].lat).toBe(48.8584);
    expect(photos.allTripPhotoPoints.value[0].lng).toBe(2.2945);
  });

  it('loads album photos with lat/lng directly without extractExifFromUrl and deduplicates against attachments', async () => {
    const tripStore = useTripStore();
    tripStore.currentTripId = 1;

    vi.spyOn(api, 'get').mockImplementation(async (path: string) => {
      if (path.startsWith('/photos')) {
        return [
          {
            id: 42,
            trip_id: 1,
            filename: 'album-photo.jpg',
            url: '/api/uploads/album-photo.jpg',
            thumb_url: '/api/uploads/album-photo-thumb.jpg',
            original_name: 'IMG_1234.jpg',
            caption: 'Am Hafen',
            mime_type: 'image/jpeg',
            size_bytes: 2048,
            lat: 40.8518,
            lng: 14.2681,
            altitude: 12,
            taken_at: '2026-08-05T14:00:00Z',
            effective_date: '2026-08-05',
            effective_timestamp: '2026-08-05T14:00:00Z',
            guest_visible: 1,
            created_at: '2026-08-05T15:00:00Z',
            links: [],
          },
          {
            id: 43,
            trip_id: 1,
            filename: 'no-gps.jpg',
            url: '/api/uploads/no-gps.jpg',
            thumb_url: '/api/uploads/no-gps-thumb.jpg',
            original_name: 'screenshot.png',
            mime_type: 'image/png',
            size_bytes: 1024,
            lat: null,
            lng: null,
            effective_date: '2026-08-05',
            effective_timestamp: '2026-08-05T16:00:00Z',
            guest_visible: 1,
            created_at: '2026-08-05T16:00:00Z',
            links: [],
          },
        ];
      }

      if (path.startsWith('/attachments')) {
        return [
          {
            id: 99,
            trip_id: 1,
            url: '/api/uploads/album-photo.jpg',
            original_name: 'IMG_1234.jpg',
            mime_type: 'image/jpeg',
            size_bytes: 2048,
            created_at: '2026-08-05T15:00:00Z',
          },
        ];
      }

      return [];
    });

    const imageCompression = await import('../utils/imageCompression');
    const exifSpy = vi.mocked(imageCompression.extractExifFromUrl);

    const photos = useMapPhotos();
    await photos.loadAllTripPhotos();

    expect(photos.allTripPhotosLoaded.value).toBe(true);
    expect(photos.allTripPhotoPoints.value.length).toBe(1);
    expect(photos.allTripPhotoPoints.value[0].key).toBe('all-photo-album-42');
    expect(photos.allTripPhotoPoints.value[0].title).toBe('Am Hafen');
    expect(photos.allTripPhotoPoints.value[0].lat).toBe(40.8518);
    expect(photos.allTripPhotoPoints.value[0].lng).toBe(14.2681);
    expect(photos.allTripPhotoPoints.value[0].gallery?.attachments[0].id).toBeUndefined();
    expect(exifSpy).not.toHaveBeenCalled();
  });

  it('filters out non-guest-visible album photos in guest preview mode', async () => {
    const tripStore = useTripStore();
    tripStore.currentTripId = 1;
    tripStore.guestPreview = true;

    const getSpy = vi.spyOn(api, 'get').mockImplementation(async (path: string) => {
      if (path.startsWith('/photos')) {
        return [
          {
            id: 1,
            trip_id: 1,
            filename: 'public.jpg',
            url: '/api/uploads/public.jpg',
            thumb_url: '/api/uploads/public-thumb.jpg',
            original_name: 'public.jpg',
            mime_type: 'image/jpeg',
            size_bytes: 1000,
            lat: 40.8,
            lng: 14.2,
            effective_date: '2026-08-05',
            effective_timestamp: '2026-08-05T10:00:00Z',
            guest_visible: 1,
            created_at: '2026-08-05T10:00:00Z',
            links: [],
          },
          {
            id: 2,
            trip_id: 1,
            filename: 'private.jpg',
            url: '/api/uploads/private.jpg',
            thumb_url: '/api/uploads/private-thumb.jpg',
            original_name: 'private.jpg',
            mime_type: 'image/jpeg',
            size_bytes: 1000,
            lat: 40.9,
            lng: 14.3,
            effective_date: '2026-08-05',
            effective_timestamp: '2026-08-05T11:00:00Z',
            guest_visible: 0,
            created_at: '2026-08-05T11:00:00Z',
            links: [],
          },
        ];
      }

      if (path.startsWith('/attachments')) {
        return [
          {
            id: 99,
            trip_id: 1,
            url: '/api/uploads/private.jpg',
            original_name: 'private.jpg',
            mime_type: 'image/jpeg',
            size_bytes: 1000,
            created_at: '2026-08-05T11:00:00Z',
          },
        ];
      }

      if (path.startsWith('/diary')) {
        return [
          {
            id: 50,
            trip_id: 1,
            guest_visible: 0,
            date: '2026-08-05',
            created_at: '2026-08-05T11:00:00Z',
            images: [{ url: '/api/uploads/private.jpg', original_name: 'private.jpg' }],
          },
          {
            id: 51,
            trip_id: 1,
            guest_visible: 0,
            date: '2026-08-05',
            created_at: '2026-08-05T11:30:00Z',
            content: '<img src="/api/uploads/private-diary-only.jpg" />',
          },
        ];
      }

      return [];
    });

    const imageCompression = await import('../utils/imageCompression');
    const exifSpy = vi.mocked(imageCompression.extractExifFromUrl);

    const photos = useMapPhotos();
    await photos.loadAllTripPhotos();

    expect(photos.allTripPhotoPoints.value.length).toBe(1);
    expect(photos.allTripPhotoPoints.value[0].key).toBe('all-photo-album-1');
    expect(getSpy).not.toHaveBeenCalledWith(expect.stringContaining('/attachments'));
    expect(exifSpy).not.toHaveBeenCalled();
  });

  it('reloads album photos when photos-changed event is dispatched', async () => {
    const tripStore = useTripStore();
    tripStore.currentTripId = 1;
    tripStore.loaded = true;

    let callCount = 0;
    const getSpy = vi.spyOn(api, 'get').mockImplementation(async (path: string) => {
      if (path.startsWith('/photos')) {
        callCount += 1;

        if (callCount === 1) {
          return [];
        }

        return [
          {
            id: 7,
            trip_id: 1,
            filename: 'new.jpg',
            url: '/api/uploads/new.jpg',
            thumb_url: '/api/uploads/new-thumb.jpg',
            original_name: 'new.jpg',
            mime_type: 'image/jpeg',
            size_bytes: 1000,
            lat: 40.85,
            lng: 14.27,
            effective_date: '2026-08-05',
            effective_timestamp: '2026-08-05T12:00:00Z',
            guest_visible: 1,
            created_at: '2026-08-05T12:00:00Z',
            links: [],
          },
        ];
      }

      return [];
    });

    const photos = useMapPhotos();
    photos.setupPhotoListeners();
    await photos.loadAllTripPhotos();
    expect(photos.allTripPhotoPoints.value.length).toBe(0);

    window.dispatchEvent(new CustomEvent('photos-changed'));
    await vi.waitFor(() => {
      expect(photos.allTripPhotoPoints.value.length).toBe(1);
    });

    expect(getSpy).toHaveBeenCalledWith('/photos?trip_id=1');
    photos.cleanupPhotoListeners();
  });
});
