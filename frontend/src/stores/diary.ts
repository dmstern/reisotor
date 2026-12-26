import { defineStore } from 'pinia';
import { ref, shallowRef, watch } from 'vue';
import { api } from '../api/client';
import type { DiaryEntry } from '../api/types';
import { useTripStore } from './trip';
import { useLiveSyncStore } from './liveSync';

export const useDiaryStore = defineStore('diary', () => {
  const tripStore = useTripStore();
  const liveSync = useLiveSyncStore();
  const entries = shallowRef<DiaryEntry[]>([]);
  const loaded = ref(false);

  async function load() {
    const tripId = tripStore.currentTripId;

    if (tripId == null) {
      entries.value = [];
      loaded.value = false;
      return;
    }

    try {
      const res = await api.get<DiaryEntry[]>(`/diary?trip_id=${tripId}`);
      entries.value = (res || []).map((e) => ({
        ...e,
        images: Array.isArray(e.images) ? e.images.filter(Boolean) : [],
        excursion_ids: Array.isArray(e.excursion_ids) ? e.excursion_ids : [],
        spot_ids: Array.isArray(e.spot_ids) ? e.spot_ids : [],
        editor_ids: Array.isArray(e.editor_ids) ? e.editor_ids : [],
      }));
      loaded.value = true;
    } catch {
      // Offline und (noch) kein Cache-Eintrag
    }
  }

  function setEntries(newEntries: DiaryEntry[]) {
    entries.value = newEntries.map((e) => ({
      ...e,
      images: Array.isArray(e.images) ? e.images.filter(Boolean) : [],
      excursion_ids: Array.isArray(e.excursion_ids) ? e.excursion_ids : [],
      spot_ids: Array.isArray(e.spot_ids) ? e.spot_ids : [],
      editor_ids: Array.isArray(e.editor_ids) ? e.editor_ids : [],
    }));
    loaded.value = true;
  }

  function syncLinksForExcursion(excursionId: number, diaryIds: number[]) {
    const selectedIds = new Set(diaryIds);

    entries.value = entries.value.map((entry) => {
      if (entry.is_draft) {
        return entry;
      }

      const currentIds = entry.excursion_ids ?? [];
      const shouldBeLinked = selectedIds.has(entry.id);
      const isLinked = currentIds.includes(excursionId);

      if (shouldBeLinked === isLinked) {
        return entry;
      }

      const nextIds = shouldBeLinked
        ? [...currentIds, excursionId]
        : currentIds.filter((id) => id !== excursionId);
      return { ...entry, excursion_ids: nextIds };
    });
  }

  function syncLinksForSpot(spotId: number, diaryIds: number[]) {
    const selectedIds = new Set(diaryIds);

    entries.value = entries.value.map((entry) => {
      if (entry.is_draft) {
        return entry;
      }

      const currentIds = entry.spot_ids ?? [];
      const shouldBeLinked = selectedIds.has(entry.id);
      const isLinked = currentIds.includes(spotId);

      if (shouldBeLinked === isLinked) {
        return entry;
      }

      const nextIds = shouldBeLinked
        ? [...currentIds, spotId]
        : currentIds.filter((id) => id !== spotId);
      return { ...entry, spot_ids: nextIds };
    });
  }

  async function setGuestVisible(id: number, guestVisible: boolean) {
    const result = await api.patch<{ id: number; guest_visible: boolean }>(
      `/diary/${id}/guest-visibility`,
      { guest_visible: guestVisible }
    );
    const nextVal: 0 | 1 = result.guest_visible ? 1 : 0;
    entries.value = entries.value.map((entry) =>
      entry.id === id ? { ...entry, guest_visible: nextVal } : entry
    );
    return result;
  }

  watch(() => liveSync.domainVersion.diary, load);
  watch(
    () => tripStore.currentTripId,
    () => {
      loaded.value = false;
      void load();
    }
  );

  return {
    entries,
    loaded,
    load,
    setEntries,
    setGuestVisible,
    syncLinksForExcursion,
    syncLinksForSpot,
  };
});
