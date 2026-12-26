import { computed, onMounted, ref, unref, watch, type ComputedRef, type Ref } from 'vue';
import { api } from '../api/client';
import type { DiaryComment, DiaryEntry, DiaryLike, User } from '../api/types';
import { useAuthStore } from '../stores/auth';
import { useTripStore } from '../stores/trip';
import { useExcursionsStore } from '../stores/excursions';
import { useSpotsStore } from '../stores/spots';
import { useScheduleStore } from '../stores/schedule';
import { useDiaryStore } from '../stores/diary';
import { useLiveSyncStore } from '../stores/liveSync';
import { useToast } from './useToast';
import { restoreTrashItem } from '../api/trash';
import { useErrorNotifier } from './useErrorNotifier';
import { toggleDiaryImageGuestVisibility } from '../utils/guestVisibility';
import { createLatestWinsSaveQueue } from '../utils/richTextChecklist';

export interface UseDiaryDataOptions {
  tripId: number | Ref<number> | ComputedRef<number>;
  onSocialLoaded?: (likes: DiaryLike[], comments: DiaryComment[]) => void;
}

export function useDiaryData(options: UseDiaryDataOptions) {
  const { tripId, onSocialLoaded } = options;
  const auth = useAuthStore();
  const tripStore = useTripStore();
  const excursionsStore = useExcursionsStore();
  const spotsStore = useSpotsStore();
  const scheduleStore = useScheduleStore();
  const diaryStore = useDiaryStore();
  const liveSync = useLiveSyncStore();
  const { showToast } = useToast();
  const { notifyError } = useErrorNotifier();

  const entries = ref<DiaryEntry[]>([]);
  const users = ref<User[]>([]);
  const loading = ref(true);
  const highlightedIds = ref<Set<number>>(new Set());
  const imageVisibilitySaveQueue = createLatestWinsSaveQueue<DiaryEntry>();

  const myDraft = computed(
    () => entries.value.find((e) => e.is_draft && e.author_id === auth.user?.id) ?? null
  );

  function sortEntries() {
    entries.value.sort(
      (a, b) =>
        (b.date ?? b.created_at?.slice(0, 10) ?? '').localeCompare(
          a.date ?? a.created_at?.slice(0, 10) ?? ''
        ) ||
        (b.created_at ?? '').localeCompare(a.created_at ?? '') ||
        b.id - a.id
    );
  }

  function author(id: number) {
    return users.value.find((user) => user.id === id);
  }

  function coEditorsFor(entry: DiaryEntry): User[] {
    return (entry.editor_ids ?? [])
      .filter((id) => id !== entry.author_id)
      .map((id) => author(id))
      .filter((user): user is User => !!user);
  }

  async function load() {
    const currentTripId = unref(tripId);

    try {
      await tripStore.ensureLoaded();
      const isGuest =
        tripStore.isGuestRole ||
        tripStore.trips.find((trip) => trip.id === Number(currentTripId))?.my_role === 'guest';
      const [entriesRes, likesRes, commentsRes, usersRes] = await Promise.all([
        api.get<DiaryEntry[]>(`/diary?trip_id=${currentTripId}`),
        api.get<DiaryLike[]>(`/diary/likes?trip_id=${currentTripId}`),
        api.get<DiaryComment[]>(`/diary/comments?trip_id=${currentTripId}`),
        isGuest ? Promise.resolve<User[]>([]) : api.get<User[]>(`/trips/${currentTripId}/members`),
        excursionsStore.load(),
        spotsStore.load(),
        isGuest ? Promise.resolve() : scheduleStore.load(),
      ]);
      entries.value = entriesRes.map((e) => ({
        ...e,
        images: Array.isArray(e.images) ? e.images.filter(Boolean) : [],
        excursion_ids: Array.isArray(e.excursion_ids) ? e.excursion_ids : [],
        spot_ids: Array.isArray(e.spot_ids) ? e.spot_ids : [],
        editor_ids: Array.isArray(e.editor_ids) ? e.editor_ids : [],
      }));
      diaryStore.setEntries(entries.value);
      users.value = usersRes;

      if (onSocialLoaded) {
        onSocialLoaded(likesRes, commentsRes);
      }
    } catch {
      // Offline und (noch) kein Cache-Eintrag für mindestens einen der Endpunkte
    } finally {
      loading.value = false;
    }
  }

  async function removeEntry(id: number) {
    const entry = entries.value.find((e) => e.id === id);
    const isDraft = Boolean(entry?.is_draft);
    await api.delete(`/diary/${id}`);
    entries.value = entries.value.filter((e) => e.id !== id);
    diaryStore.setEntries(entries.value);
    showToast({
      message: isDraft
        ? 'Entwurf verworfen.'
        : 'Tagebucheintrag gelöscht. Er befindet sich nun im Papierkorb.',
      type: 'info',
      onRestore: isDraft
        ? undefined
        : async () => {
            await restoreTrashItem('diary_entry', id);
            await load();
          },
    });
  }

  async function removeImageFromEntry(entry: DiaryEntry, index: number) {
    if (auth.user?.restricted) {
      return;
    }

    const removed = entry.images[index];
    entry.images.splice(index, 1);
    const body = {
      title: entry.title || undefined,
      content: entry.content,
      content_format: entry.content_format || 'html',
      images: entry.images,
      excursion_ids: entry.excursion_ids ?? [],
      spot_ids: entry.spot_ids ?? [],
      date: entry.date ?? entry.created_at?.slice(0, 10),
      guest_visible: Boolean(entry.guest_visible),
      is_draft: Boolean(entry.is_draft),
    };

    try {
      const updated = await api.put<DiaryEntry>(`/diary/${entry.id}`, body);
      const idx = entries.value.findIndex((e) => e.id === updated.id);

      if (idx !== -1) {
        entries.value[idx] = updated;
        diaryStore.setEntries(entries.value);
      }

      sortEntries();
    } catch (err) {
      entry.images.splice(index, 0, removed);
      notifyError(err, 'Bild konnte nicht aus dem Tagebucheintrag entfernt werden');
    }
  }

  async function toggleImageGuestVisibility(entry: DiaryEntry, index: number) {
    if (!entry.images[index]) {
      return;
    }

    const previousImages = [...entry.images];
    entry.images.splice(index, 1, toggleDiaryImageGuestVisibility(entry.images[index]));
    diaryStore.setEntries(entries.value);

    let persistError: unknown = null;

    await imageVisibilitySaveQueue.enqueue(String(entry.id), {
      captureSnapshot: () => ({ ...entry, images: previousImages }),
      persist: async () => {
        try {
          return await api.put<DiaryEntry>(`/diary/${entry.id}`, {
            title: entry.title || undefined,
            content: entry.content,
            content_format: entry.content_format || 'html',
            images: [...entry.images],
            excursion_ids: entry.excursion_ids ?? [],
            spot_ids: entry.spot_ids ?? [],
            date: entry.date ?? entry.created_at?.slice(0, 10),
            guest_visible: Boolean(entry.guest_visible),
            is_draft: Boolean(entry.is_draft),
          });
        } catch (err) {
          persistError = err;
          throw err;
        }
      },
      onCommitted: (updated) => {
        const idx = entries.value.findIndex((e) => e.id === updated.id);

        if (idx !== -1) {
          entries.value[idx] = {
            ...updated,
            images: Array.isArray(updated.images) ? updated.images.filter(Boolean) : [],
            excursion_ids: Array.isArray(updated.excursion_ids) ? updated.excursion_ids : [],
            spot_ids: Array.isArray(updated.spot_ids) ? updated.spot_ids : [],
            editor_ids: Array.isArray(updated.editor_ids) ? updated.editor_ids : [],
          };
          diaryStore.setEntries(entries.value);
        }
      },
      onRollback: (snapshot) => {
        const idx = entries.value.findIndex((e) => e.id === entry.id);

        if (idx !== -1) {
          entries.value[idx].images.splice(
            0,
            entries.value[idx].images.length,
            ...(snapshot.images ?? [])
          );
          diaryStore.setEntries(entries.value);
        }

        if (persistError) {
          notifyError(persistError, 'Foto-Sichtbarkeit konnte nicht gespeichert werden');
        } else {
          showToast({
            message: 'Foto-Sichtbarkeit konnte nicht gespeichert werden',
            type: 'error',
          });
        }
      },
    });
  }

  watch(() => liveSync.domainVersion.diary, load);

  onMounted(async () => {
    highlightedIds.value = liveSync.markSeen('diary');
    await load();
  });

  return {
    entries,
    users,
    loading,
    highlightedIds,
    myDraft,
    sortEntries,
    author,
    coEditorsFor,
    load,
    removeEntry,
    removeImageFromEntry,
    toggleImageGuestVisibility,
  };
}
