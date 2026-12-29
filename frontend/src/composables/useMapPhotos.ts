import { computed, ref, watch } from 'vue';
import { api } from '../api/client';
import type { Attachment, DiaryEntry, ExcursionLeg, TripPhoto } from '../api/types';
import type { AttachmentPreviewItem } from '../utils/attachment';
import { useTripStore } from '../stores/trip';
import { useDrawersStore, type MapFocusGalleryItem } from '../stores/drawers';
import { useExcursionsStore } from '../stores/excursions';
import { useLiveSyncStore } from '../stores/liveSync';
import { extractExifFromUrl, type ImageExifMetadata } from '../utils/imageCompression';
import { isImageAttachment } from '../utils/fileUpload';
import { isGuestVisible } from '../utils/guestVisibility';
import { formatDate as formatDateShared, toLocalDateString } from '../utils/dateFormat';
import { FORM_FIELD_ICONS } from '../utils/formFieldIcons';
import type { MapPoint } from './useMapPoints';

export interface UseMapPhotosOptions {
  onPhotosUpdated?: () => void;
}

interface PhotoCandidateItem {
  id?: number;
  pointKey?: string;
  url: string;
  original_name: string;
  filename?: string;
  mime_type?: string;
  size_bytes?: number;
  created_at?: string;
  dateFallback?: string;
}

interface PhotoMetaItem {
  item: PhotoCandidateItem;
  meta: ImageExifMetadata;
  timestamp: number;
}

function parseTimestamp(value: string | null | undefined): number {
  if (!value) {
    return 0;
  }

  const parsed = new Date(value).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

function collectTripPhotoMetaItems(
  tripPhotos: TripPhoto[],
  guestPreview: boolean,
  seenUrls: Set<string>
): PhotoMetaItem[] {
  const items: PhotoMetaItem[] = [];

  for (const photo of tripPhotos) {
    if (!photo.url || seenUrls.has(photo.url)) {
      continue;
    }

    // Immer als gesehen markieren (auch bei fehlendem GPS oder in der Gast-Vorschau),
    // damit weder private Fotos über Fallback-Quellen durchsickern noch redundante EXIF-Fetches laufen.
    seenUrls.add(photo.url);

    if (
      (guestPreview && !isGuestVisible(photo.guest_visible)) ||
      photo.lat == null ||
      photo.lng == null
    ) {
      continue;
    }

    const parsedTakenAt = photo.taken_at ? new Date(photo.taken_at) : null;
    const dateTime =
      parsedTakenAt && !Number.isNaN(parsedTakenAt.getTime()) ? parsedTakenAt : undefined;
    const meta: ImageExifMetadata = {
      latitude: photo.lat,
      longitude: photo.lng,
      altitude: photo.altitude ?? undefined,
      dateTime,
    };
    const timestamp = dateTime
      ? dateTime.getTime()
      : parseTimestamp(photo.effective_timestamp || photo.created_at);

    items.push({
      item: {
        // id bewusst undefined lassen: AttachmentPreviewModal.download() nutzt sonst /api/attachments/:id/download
        pointKey: `all-photo-album-${photo.id}`,
        url: photo.url,
        original_name: photo.caption?.trim() || photo.original_name || 'Foto-Standort',
        filename: photo.filename,
        mime_type: photo.mime_type,
        size_bytes: photo.size_bytes,
        created_at: photo.created_at,
        dateFallback: photo.effective_date || photo.created_at,
      },
      meta,
      timestamp,
    });
  }

  return items;
}

function collectFallbackCandidates(
  attachments: Attachment[],
  diaryEntries: DiaryEntry[],
  guestPreview: boolean,
  seenUrls: Set<string>
): PhotoCandidateItem[] {
  const candidates: PhotoCandidateItem[] = [];

  for (const att of attachments) {
    if (isImageAttachment(att) && att.url && !seenUrls.has(att.url)) {
      seenUrls.add(att.url);
      candidates.push({
        id: att.id,
        url: att.url,
        original_name: att.original_name,
        filename: att.filename,
        mime_type: att.mime_type,
        size_bytes: att.size_bytes,
        created_at: att.created_at,
        dateFallback: att.created_at,
      });
    }
  }

  for (const entry of diaryEntries) {
    if (guestPreview && !isGuestVisible(entry.guest_visible)) {
      continue;
    }

    for (const img of entry.images ?? []) {
      const url = typeof img === 'string' ? img : img.url;

      if (!url || seenUrls.has(url)) {
        continue;
      }

      seenUrls.add(url);
      const original_name =
        typeof img === 'string'
          ? url.split('/').pop() || 'Foto'
          : img.original_name || url.split('/').pop() || 'Foto';
      candidates.push({
        url,
        original_name,
        filename: url.split('/').pop(),
        created_at: entry.created_at,
        dateFallback: entry.date || entry.created_at,
      });
    }

    const matches = entry.content?.includes('<img')
      ? entry.content.matchAll(/<img[^>]+src=["']([^"']+)["']/gi)
      : [];

    for (const match of matches) {
      const url = match[1];

      if (!url || seenUrls.has(url)) {
        continue;
      }

      seenUrls.add(url);
      candidates.push({
        url,
        original_name: url.split('/').pop() || 'Foto',
        filename: url.split('/').pop(),
        created_at: entry.created_at,
        dateFallback: entry.date || entry.created_at,
      });
    }
  }

  return candidates;
}

export function useMapPhotos(options: UseMapPhotosOptions = {}) {
  const tripStore = useTripStore();
  const drawers = useDrawersStore();
  const excursionsStore = useExcursionsStore();
  const liveSync = useLiveSyncStore();

  const excursionPhotoPoints = ref<MapPoint[]>([]);
  const allTripPhotoPoints = ref<MapPoint[]>([]);
  const allTripPhotosLoaded = ref(false);
  let loadedTripId: number | null = null;
  let loadedGuestPreview = false;
  let loadSeq = 0;

  // Photo preview modal state
  const photoPreviewOpen = ref(false);
  const photoPreviewIndex = ref(0);
  const activePreviewAttachments = ref<AttachmentPreviewItem[]>([]);

  const photoPreviewAttachments = computed<AttachmentPreviewItem[]>(() => {
    if (activePreviewAttachments.value.length) {
      return activePreviewAttachments.value;
    }

    if (drawers.mapFocusLocation?.gallery?.attachments?.length) {
      return drawers.mapFocusLocation.gallery.attachments as AttachmentPreviewItem[];
    }

    if (drawers.mapFocusLocation?.imageUrl) {
      return [
        {
          url: drawers.mapFocusLocation.imageUrl,
          original_name: drawers.mapFocusLocation.title || 'Foto-Standort',
        },
      ];
    }

    if (drawers.mapFocusAllPhotos && allTripPhotoPoints.value.length) {
      return (allTripPhotoPoints.value[0]?.gallery?.attachments as AttachmentPreviewItem[]) ?? [];
    }

    return [];
  });

  function openPhotoPreview(attachments?: AttachmentPreviewItem[], index?: number) {
    if (attachments && attachments.length) {
      activePreviewAttachments.value = attachments;
      photoPreviewIndex.value = index ?? 0;
      photoPreviewOpen.value = true;
      return;
    }

    activePreviewAttachments.value = [];

    if (!photoPreviewAttachments.value.length) {
      return;
    }

    photoPreviewIndex.value = drawers.mapFocusLocation?.gallery?.initialIndex ?? 0;
    photoPreviewOpen.value = true;
  }

  watch(
    photoPreviewOpen,
    (open) => {
      if (!open) {
        activePreviewAttachments.value = [];
      }
    },
    { flush: 'sync' }
  );

  async function loadExcursionPhotoPoints(excursionId: number) {
    await tripStore.ensureLoaded();
    const exc = excursionsStore.excursions.find((e) => e.id === excursionId);
    const excTripRole = exc
      ? tripStore.trips.find((trip) => trip.id === exc.trip_id)?.my_role
      : tripStore.currentTrip?.my_role;

    if (tripStore.isGuestRole || !excTripRole || excTripRole === 'guest') {
      excursionPhotoPoints.value = [];
      return;
    }

    try {
      const [tourAttachments, ...legsAttachmentsArrays] = await Promise.all([
        api.get<Attachment[]>(`/attachments?domain=ideas&entity_id=${excursionId}`).catch(() => []),
        ...(exc?.legs ?? [])
          .filter((leg): leg is ExcursionLeg & { id: number } => leg.id != null)
          .map((leg) =>
            api
              .get<Attachment[]>(`/attachments?domain=excursion_legs&entity_id=${leg.id}`)
              .catch(() => [])
          ),
      ]);

      if (drawers.mapFocusExcursionId !== excursionId) {
        return;
      }

      const allAttachments = [...tourAttachments, ...legsAttachmentsArrays.flat()];
      const seenIds = new Set<number>();
      const uniqueAttachments = allAttachments.filter((a) => {
        if (seenIds.has(a.id)) {
          return false;
        }

        seenIds.add(a.id);
        return true;
      });

      const imageAttachments = uniqueAttachments.filter((a) => isImageAttachment(a));

      if (!imageAttachments.length) {
        excursionPhotoPoints.value = [];
        return;
      }

      const galleryItems: MapFocusGalleryItem[] = imageAttachments.map((a) => ({
        id: a.id,
        url: a.url,
        original_name: a.original_name,
        filename: a.filename,
        mime_type: a.mime_type,
        size_bytes: a.size_bytes,
      }));

      const pointsWithExif: MapPoint[] = [];

      await Promise.all(
        imageAttachments.map(async (att, index) => {
          try {
            const meta = await extractExifFromUrl(att.url);

            if (meta?.latitude != null && meta?.longitude != null) {
              galleryItems[index].metadata = meta;
              let dateBadge: string | undefined;

              if (meta.dateTime) {
                dateBadge = formatDateShared(toLocalDateString(meta.dateTime), {
                  includeYear: false,
                });
              } else if (att.created_at) {
                dateBadge = formatDateShared(att.created_at, { includeYear: false });
              }

              pointsWithExif.push({
                key: `excursion-photo-${att.id}`,
                origin: 'location',
                lat: meta.latitude,
                lng: meta.longitude,
                title: att.original_name || 'Foto-Standort',
                category: 'Foto',
                icon: FORM_FIELD_ICONS.image,
                imageUrl: att.url,
                dateBadge,
                color: '#9141ac',
                gallery: {
                  attachments: galleryItems,
                  initialIndex: index,
                },
              });
            }
          } catch {
            // Bild ohne lesbare EXIF-Daten überspringen
          }
        })
      );

      if (drawers.mapFocusExcursionId === excursionId) {
        excursionPhotoPoints.value = pointsWithExif;
        options.onPhotosUpdated?.();
      }
    } catch (err) {
      console.warn('Fehler beim Laden der Tour-Anhänge für die Karte:', err);
      excursionPhotoPoints.value = [];
    }
  }

  async function loadAllTripPhotos(force = false) {
    const tripId = tripStore.currentTripId;
    const guestPreview = tripStore.guestPreview;

    if (
      allTripPhotosLoaded.value &&
      !force &&
      loadedTripId === tripId &&
      loadedGuestPreview === guestPreview
    ) {
      return;
    }

    const seq = ++loadSeq;

    if (tripId == null) {
      allTripPhotoPoints.value = [];
      loadedTripId = null;
      loadedGuestPreview = guestPreview;
      allTripPhotosLoaded.value = true;
      return;
    }

    try {
      await tripStore.ensureLoaded();
      const isGuestView =
        guestPreview ||
        tripStore.isGuestRole ||
        tripStore.trips.find((trip) => trip.id === tripId)?.my_role === 'guest';
      const [tripPhotos, attachments, diaryEntries] = await Promise.all([
        api.get<TripPhoto[]>(`/photos?trip_id=${tripId}`).catch(() => []),
        isGuestView
          ? Promise.resolve<Attachment[]>([])
          : api.get<Attachment[]>(`/attachments?trip_id=${tripId}`).catch(() => []),
        api.get<DiaryEntry[]>(`/diary?trip_id=${tripId}`).catch(() => []),
      ]);

      if (seq !== loadSeq) {
        return;
      }

      const seenUrls = new Set<string>();
      const itemsWithMeta = collectTripPhotoMetaItems(tripPhotos, guestPreview, seenUrls);
      const candidates = collectFallbackCandidates(
        attachments,
        diaryEntries,
        guestPreview,
        seenUrls
      );

      if (!candidates.length && !itemsWithMeta.length) {
        allTripPhotoPoints.value = [];
        loadedTripId = tripId;
        loadedGuestPreview = guestPreview;
        allTripPhotosLoaded.value = true;
        return;
      }

      if (candidates.length > 0) {
        await Promise.all(
          candidates.map(async (item) => {
            try {
              const meta = await extractExifFromUrl(item.url);

              if (meta?.latitude != null && meta?.longitude != null) {
                let timestamp = 0;

                if (meta.dateTime) {
                  timestamp = meta.dateTime.getTime();
                } else if (item.dateFallback) {
                  timestamp = new Date(item.dateFallback).getTime();
                }

                itemsWithMeta.push({ item, meta, timestamp });
              }
            } catch {
              // Bild ohne lesbare EXIF-Daten überspringen
            }
          })
        );
      }

      if (seq !== loadSeq) {
        return;
      }

      itemsWithMeta.sort((a, b) => a.timestamp - b.timestamp);

      const galleryItems: MapFocusGalleryItem[] = itemsWithMeta.map(({ item, meta }) => ({
        id: item.id,
        url: item.url,
        original_name: item.original_name,
        filename: item.filename,
        mime_type: item.mime_type,
        size_bytes: item.size_bytes,
        metadata: meta,
      }));

      allTripPhotoPoints.value = itemsWithMeta.map(({ item, meta }, index) => {
        let dateBadge: string | undefined;

        if (meta.dateTime) {
          dateBadge = formatDateShared(toLocalDateString(meta.dateTime), { includeYear: false });
        } else if (item.dateFallback) {
          dateBadge = formatDateShared(item.dateFallback, { includeYear: false });
        }

        const URL_KEY_TAIL_SLICE = -12;
        return {
          key:
            item.pointKey ?? `all-photo-${item.id ?? index}-${item.url.slice(URL_KEY_TAIL_SLICE)}`,
          origin: 'location',
          lat: meta.latitude!,
          lng: meta.longitude!,
          title: item.original_name || 'Foto-Standort',
          category: 'Foto',
          icon: FORM_FIELD_ICONS.image,
          imageUrl: item.url,
          dateBadge,
          color: '#9141ac',
          gallery: {
            attachments: galleryItems,
            initialIndex: index,
          },
        };
      });

      loadedTripId = tripId;
      loadedGuestPreview = guestPreview;

      if (drawers.mapFocusAllPhotos) {
        options.onPhotosUpdated?.();
      }
    } catch (err) {
      console.warn('Fehler beim Laden aller Urlaubs-Fotos für die Karte:', err);
      allTripPhotoPoints.value = [];
    } finally {
      allTripPhotosLoaded.value = true;
    }
  }

  watch(
    () => drawers.mapFocusExcursionId,
    (newId) => {
      if (newId != null) {
        loadExcursionPhotoPoints(newId);
      } else {
        excursionPhotoPoints.value = [];
      }
    },
    { immediate: true }
  );

  watch(
    () => liveSync.domainVersion.photos,
    () => {
      if (allTripPhotosLoaded.value) {
        void loadAllTripPhotos(true);
      }
    }
  );

  watch(
    () => tripStore.guestPreview,
    () => {
      if (allTripPhotosLoaded.value) {
        void loadAllTripPhotos(true);
      }
    }
  );

  function onPhotosChanged() {
    void loadAllTripPhotos(true);
  }

  function onAttachmentsChanged(e: Event) {
    loadAllTripPhotos(true);
    const custom = e as CustomEvent<{ domain: string; entityId: number }>;

    if (
      custom.detail &&
      drawers.mapFocusExcursionId != null &&
      (custom.detail.domain === 'ideas' || custom.detail.domain === 'excursion_legs')
    ) {
      loadExcursionPhotoPoints(drawers.mapFocusExcursionId);
    }
  }

  function setupPhotoListeners() {
    if (typeof window !== 'undefined') {
      window.addEventListener('attachments-changed', onAttachmentsChanged);
      window.addEventListener('photos-changed', onPhotosChanged);
    }
  }

  function cleanupPhotoListeners() {
    if (typeof window !== 'undefined') {
      window.removeEventListener('attachments-changed', onAttachmentsChanged);
      window.removeEventListener('photos-changed', onPhotosChanged);
    }
  }

  return {
    excursionPhotoPoints,
    allTripPhotoPoints,
    allTripPhotosLoaded,
    loadExcursionPhotoPoints,
    loadAllTripPhotos,
    photoPreviewOpen,
    photoPreviewIndex,
    activePreviewAttachments,
    photoPreviewAttachments,
    openPhotoPreview,
    setupPhotoListeners,
    cleanupPhotoListeners,
    onAttachmentsChanged,
  };
}
