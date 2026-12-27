import { defineStore } from 'pinia';
import { ref, shallowRef, watch, computed } from 'vue';
import { api } from '../api/client';
import type {
  Spot,
  SpotComment,
  SpotDateEntry,
  SpotLike,
  SpotVeganStatus,
  SpotWheelchairStatus,
} from '../api/types';
import { useTripStore } from './trip';
import { useLiveSyncStore } from './liveSync';
import { useToast } from '../composables/useToast';
import { restoreTrashItem } from '../api/trash';
import { useTripCategoriesStore } from './tripCategories';
import { createLatestWinsSaveQueue } from '../utils/richTextChecklist';
export interface SpotFormData {
  trip_id: number;
  title: string;
  image_url?: string;
  category?: string;
  note?: string;
  note_format?: 'html' | 'legacy';
  maps_link?: string;
  lat?: number | null;
  lng?: number | null;
  /** Heimat-Seite (Flughafen/Bahnhof/Zuhause/…), unabhängig von der Kategorie – siehe Spot.is_home
   *  in api/types.ts. Nur für als Reise-Etappen-Ort verwendete Spots relevant. */
  is_home?: boolean;
  // Zusatzfelder für Spots der Kategorie "Unterkunft" (siehe Spot.address/… in api/types.ts).
  address?: string;
  start_date?: string;
  end_date?: string;
  checkin?: string;
  checkout?: string;
  contact?: string;
  amount?: number;
  paid_by_user_id?: number | null;
  link?: string | null;
  dates?: { date: string; done?: boolean | number }[];
  diary_ids?: number[];
  done?: boolean;
  vegan?: SpotVeganStatus | null;
  wheelchair?: SpotWheelchairStatus | null;
  guest_visible?: boolean;
}

// Eigener Store statt lokalem State in ExcursionsView (analog zu stores/excursions.ts): Spots
// werden jetzt auch außerhalb der Ausflüge-Sicht gebraucht (TripMap.vue's Stationsliste), die
// dabei denselben Like-/Kommentar-Stand sehen soll wie die Spots-Übersicht, ohne eigene
// Parallel-Fetches.
export const useSpotsStore = defineStore('spots', () => {
  const tripStore = useTripStore();
  const liveSync = useLiveSyncStore();
  const tripCategoriesStore = useTripCategoriesStore();
  const spots = shallowRef<Spot[]>([]);
  const spotLikes = shallowRef<SpotLike[]>([]);
  const spotComments = shallowRef<SpotComment[]>([]);
  const loaded = ref(false);
  const lastViewedSpotId = ref<number | null>(null);
  let loadedTripId: number | null = null;

  const spotCategories = computed(() => {
    const hidden = tripCategoriesStore.hiddenNamesByType.get('spot') ?? new Set();
    const replaced = tripCategoriesStore.replacedDefaultNamesByType.get('spot') ?? new Set();
    const set = new Set<string>(tripCategoriesStore.activeSpotCategories);
    spots.value.forEach((spot) => {
      if (!spot.category) {
        return;
      }

      const lower = spot.category.trim().toLowerCase();

      if (!hidden.has(lower) && !replaced.has(lower)) {
        set.add(spot.category.trim());
      }
    });
    return [...set].sort((a, b) => a.localeCompare(b, 'de'));
  });

  async function load() {
    const tripId = tripStore.currentTripId;

    if (tripId !== loadedTripId) {
      lastViewedSpotId.value = null;
      loadedTripId = tripId;
    }

    if (tripId == null) {
      spots.value = [];
      spotLikes.value = [];
      spotComments.value = [];
      loaded.value = false;
      return;
    }

    const [spotsRes, likesRes, commentsRes] = await Promise.all([
      api.get<Spot[]>(`/spots?trip_id=${tripId}`),
      api.get<SpotLike[]>(`/spots/likes?trip_id=${tripId}`),
      api.get<SpotComment[]>(`/spots/comments?trip_id=${tripId}`),
    ]);
    spots.value = spotsRes;
    spotLikes.value = likesRes;
    spotComments.value = commentsRes;
    loaded.value = true;
  }

  watch(() => tripStore.currentTripId, load, { immediate: true });
  // Echtzeit-Sync (siehe stores/liveSync.ts): lädt neu, sobald ein anderes Mitglied etwas an den
  // Spots ändert.
  watch(() => liveSync.domainVersion.spots, load);

  function likesFor(spotId: number) {
    return spotLikes.value.filter((like) => like.spot_id === spotId);
  }

  function likeCountFor(spotId: number) {
    return likesFor(spotId).length;
  }

  function likedByMe(spotId: number, userId: number | undefined) {
    return userId != null && likesFor(spotId).some((like) => like.user_id === userId);
  }

  function commentsFor(spotId: number) {
    return spotComments.value
      .filter((comment) => comment.spot_id === spotId)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
  }

  async function create(body: SpotFormData) {
    const created = await api.post<Spot>('/spots', body);
    spots.value = [created, ...spots.value];
    return created;
  }

  async function update(id: number, body: SpotFormData) {
    const updated = await api.put<Spot>(`/spots/${id}`, body);
    const idx = spots.value.findIndex((spot) => spot.id === id);

    if (idx !== -1) {
      const next = [...spots.value];
      next[idx] = updated;
      spots.value = next;
    }

    return updated;
  }

  async function remove(id: number) {
    const { showToast } = useToast();
    await api.delete(`/spots/${id}`);
    spots.value = spots.value.filter((spot) => spot.id !== id);

    if (lastViewedSpotId.value === id) {
      lastViewedSpotId.value = null;
    }

    showToast({
      message: 'Ort gelöscht. Er befindet sich nun im Papierkorb.',
      type: 'info',
      onRestore: async () => {
        await restoreTrashItem('spot', id);
        await load();
      },
    });
  }

  async function toggleLike(spotId: number, userId: number) {
    const result = await api.post<{ liked: boolean }>(`/spots/${spotId}/like`);

    if (result.liked) {
      spotLikes.value = [...spotLikes.value, { id: Date.now(), spot_id: spotId, user_id: userId }];
    } else {
      spotLikes.value = spotLikes.value.filter(
        (like) => !(like.spot_id === spotId && like.user_id === userId)
      );
    }
  }

  async function submitComment(spotId: number, content: string) {
    const created = await api.post<SpotComment>(`/spots/${spotId}/comments`, { content });
    spotComments.value = [...spotComments.value, created];
    return created;
  }

  async function removeComment(id: number) {
    await api.delete(`/spots/comments/${id}`);
    spotComments.value = spotComments.value.filter((comment) => comment.id !== id);
  }

  async function updateComment(id: number, content: string) {
    const updated = await api.put<SpotComment>(`/spots/comments/${id}`, { content });
    spotComments.value = spotComments.value.map((comment) =>
      comment.id === id ? updated : comment
    );
    return updated;
  }

  async function toggleCommentLike(commentId: number) {
    const comment = spotComments.value.find((item) => item.id === commentId);

    if (!comment) {
      return;
    }

    const wasLiked = Boolean(comment.liked);
    const originalCount = comment.like_count ?? 0;
    const optimisticLiked = !wasLiked;
    const optimisticCount = Math.max(0, originalCount + (wasLiked ? -1 : 1));

    spotComments.value = spotComments.value.map((item) =>
      item.id === commentId
        ? { ...item, liked: optimisticLiked, like_count: optimisticCount }
        : item
    );

    try {
      const result = await api.post<{ liked: boolean; like_count: number }>(
        `/spots/comments/${commentId}/like`
      );
      spotComments.value = spotComments.value.map((item) =>
        item.id === commentId
          ? { ...item, liked: result.liked, like_count: result.like_count }
          : item
      );
    } catch (err) {
      spotComments.value = spotComments.value.map((item) =>
        item.id === commentId ? { ...item, liked: wasLiked, like_count: originalCount } : item
      );
      throw err;
    }
  }

  /** Setzt/entfernt den "besucht"-Status unabhängig von eingetragenen Besuchstagen (#800). */
  async function setDone(id: number, done: boolean) {
    const result = await api.post<{ done: boolean }>(`/spots/${id}/done`, { done });
    const nextDoneVal: 0 | 1 = result.done ? 1 : 0;
    const idx = spots.value.findIndex((spot) => spot.id === id);

    if (idx === -1) {
      return;
    }

    const existing = spots.value[idx];
    const nextDates = existing.dates?.map((entry) => ({ ...entry, done: nextDoneVal }));
    const next = [...spots.value];
    next[idx] = { ...existing, done: nextDoneVal, dates: nextDates };
    spots.value = next;
  }

  async function addDate(spotId: number, date: string, done?: boolean) {
    const result = await api.post<{
      entry: SpotDateEntry;
      dates: SpotDateEntry[];
      spot_done: boolean;
    }>(`/spots/${spotId}/dates`, { date, done }, { noQueue: true });
    const idx = spots.value.findIndex((spot) => spot.id === spotId);

    if (idx !== -1) {
      const next = [...spots.value];
      next[idx] = {
        ...next[idx],
        dates: result.dates,
        done: result.spot_done ? 1 : 0,
      };
      spots.value = next;
    }

    return result.entry;
  }

  async function updateDate(
    spotId: number,
    dateId: number,
    patch: { date?: string; done?: boolean }
  ) {
    const result = await api.patch<{
      entry: SpotDateEntry;
      dates: SpotDateEntry[];
      spot_done: boolean;
    }>(`/spots/${spotId}/dates/${dateId}`, patch, { noQueue: true });
    const idx = spots.value.findIndex((spot) => spot.id === spotId);

    if (idx !== -1) {
      const next = [...spots.value];
      next[idx] = {
        ...next[idx],
        dates: result.dates,
        done: result.spot_done ? 1 : 0,
      };
      spots.value = next;
    }

    return result.entry;
  }

  async function removeDate(spotId: number, dateId: number) {
    await api.delete(`/spots/${spotId}/dates/${dateId}`, { noQueue: true });
    const idx = spots.value.findIndex((spot) => spot.id === spotId);

    if (idx === -1) {
      return;
    }

    const existing = spots.value[idx];
    const next = [...spots.value];
    next[idx] = {
      ...existing,
      dates: (existing.dates ?? []).filter((entry) => entry.id !== dateId),
    };
    spots.value = next;
  }

  function buildSpotNotePayload(existing: Spot, note: string): SpotFormData {
    return {
      trip_id: existing.trip_id,
      title: existing.title,
      image_url: existing.image_url ?? undefined,
      category: existing.category ?? undefined,
      note,
      note_format: 'html',
      maps_link: existing.maps_link ?? undefined,
      lat: existing.lat ?? undefined,
      lng: existing.lng ?? undefined,
      is_home: Boolean(existing.is_home),
      address: existing.address ?? undefined,
      start_date: existing.start_date ?? undefined,
      end_date: existing.end_date ?? undefined,
      checkin: existing.checkin ?? undefined,
      checkout: existing.checkout ?? undefined,
      contact: existing.contact ?? undefined,
      amount: existing.amount ?? undefined,
      paid_by_user_id: existing.paid_by_user_id ?? undefined,
      dates: existing.dates?.map((entry) => ({ date: entry.date, done: entry.done })),
      done: Boolean(existing.done),
      vegan: existing.vegan ?? null,
      wheelchair: existing.wheelchair ?? null,
      guest_visible: Boolean(existing.guest_visible),
    };
  }

  const noteSaveQueue = createLatestWinsSaveQueue<Spot>();
  const guestVisibilityQueue = createLatestWinsSaveQueue<{ id: number; guest_visible: boolean }>();

  function replaceSpot(updated: Spot) {
    const idx = spots.value.findIndex((spot) => spot.id === updated.id);

    if (idx === -1) {
      return;
    }

    const next = [...spots.value];
    next[idx] = updated;
    spots.value = next;
  }

  async function updateNote(id: number, note: string) {
    const idx = spots.value.findIndex((spot) => spot.id === id);

    if (idx === -1) {
      return;
    }

    const existing = spots.value[idx];
    const next = [...spots.value];
    next[idx] = { ...existing, note, note_format: 'html' };
    spots.value = next;

    await noteSaveQueue.enqueue(String(id), {
      captureSnapshot: () => existing,
      persist: () => api.put<Spot>(`/spots/${id}`, buildSpotNotePayload(existing, note)),
      onCommitted: (updated) => {
        replaceSpot(updated);
      },
      onRollback: (snapshot) => {
        replaceSpot(snapshot);
        const { showToast } = useToast();
        showToast({
          message: 'Checklisten-Status konnte nicht gespeichert werden.',
          type: 'error',
        });
      },
    });
  }

  async function setGuestVisible(id: number, guestVisible: boolean) {
    const idx = spots.value.findIndex((spot) => spot.id === id);

    if (idx === -1) {
      return;
    }

    const existing = spots.value[idx];
    const nextVal: 0 | 1 = guestVisible ? 1 : 0;
    const next = [...spots.value];
    next[idx] = { ...existing, guest_visible: nextVal };
    spots.value = next;

    await guestVisibilityQueue.enqueue(String(id), {
      captureSnapshot: () => ({ id, guest_visible: Boolean(existing.guest_visible) }),
      persist: () =>
        api.patch<{ id: number; guest_visible: boolean }>(`/spots/${id}/guest-visibility`, {
          guest_visible: guestVisible,
        }),
      onCommitted: (result) => {
        const current = spots.value.find((spot) => spot.id === id);

        if (current) {
          replaceSpot({ ...current, guest_visible: result.guest_visible ? 1 : 0 });
        }
      },
      onRollback: (snapshot) => {
        const current = spots.value.find((spot) => spot.id === id);

        if (current) {
          replaceSpot({ ...current, guest_visible: snapshot.guest_visible ? 1 : 0 });
        }

        const { showToast } = useToast();
        showToast({
          message: 'Gast-Sichtbarkeit konnte nicht gespeichert werden.',
          type: 'error',
        });
      },
    });
  }

  return {
    spots,
    spotLikes,
    spotComments,
    loaded,
    lastViewedSpotId,
    load,
    likesFor,
    likeCountFor,
    likedByMe,
    commentsFor,
    create,
    update,
    updateNote,
    setGuestVisible,
    remove,
    toggleLike,
    submitComment,
    removeComment,
    updateComment,
    toggleCommentLike,
    setDone,
    addDate,
    updateDate,
    removeDate,
    spotCategories,
  };
});
