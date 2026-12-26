import { defineStore } from 'pinia';
import { computed, ref, shallowRef, watch } from 'vue';
import { api } from '../api/client';
import type { Excursion, ExcursionLeg, IdeaRole } from '../api/types';
import { useTripStore } from './trip';
import { useLiveSyncStore } from './liveSync';
import { useToast } from '../composables/useToast';
import { restoreTrashItem } from '../api/trash';
import { createLatestWinsSaveQueue } from '../utils/richTextChecklist';
import { buildSpotTourFrequency } from '../utils/excursionCoverOrder';
export interface ExcursionFormData {
  trip_id?: number;
  title: string;
  image_url?: string;
  note?: string;
  note_format?: 'html' | 'legacy';
  date?: string;
  spot_ids?: number[];
  diary_ids?: number[];
  legs?: ExcursionLeg[];
  // Transportmittel-Kontext (#176) - macht aus einer normalen Tour eine ehemalige Reise-Etappe.
  role?: IdeaRole | null;
  transport_type?: string | null;
  departure_time?: string | null;
  arrival_time?: string | null;
  checkin_info?: string | null;
  amount?: number | null;
  paid_by_user_id?: number | null;
  luggage?: string | null;
  seat?: string | null;
  ticket_link?: string | null;
  done?: boolean;
  guest_visible?: boolean;
}

// Eigener Store statt lokalem State in ExcursionsView: Ausflüge werden per Drag&Drop aus der
// Ausflüge-Sicht heraus in die (global gemountete) Kalender-Schublade gezogen, wo das Datum
// gesetzt wird. Beide Stellen müssen dieselbe reaktive Liste sehen, sonst zeigt die Ausflüge-Sicht
// nach dem Drop weiterhin das alte (fehlende) Datum an.
export const useExcursionsStore = defineStore('excursions', () => {
  const tripStore = useTripStore();
  const liveSync = useLiveSyncStore();
  const excursions = shallowRef<Excursion[]>([]);
  const loaded = ref(false);
  const lastViewedExcursionId = ref<number | null>(null);
  const spotTourFrequency = computed(() => buildSpotTourFrequency(excursions.value));
  let loadedTripId: number | null = null;

  async function load() {
    const tripId = tripStore.currentTripId;

    if (tripId !== loadedTripId) {
      lastViewedExcursionId.value = null;
      loadedTripId = tripId;
    }

    if (tripId == null) {
      excursions.value = [];
      loaded.value = false;
      return;
    }

    excursions.value = await api.get<Excursion[]>(`/ideas?trip_id=${tripId}`);
    loaded.value = true;
  }

  watch(() => tripStore.currentTripId, load, { immediate: true });
  // Echtzeit-Sync (siehe stores/liveSync.ts): lädt neu, sobald ein anderes Mitglied etwas an den
  // Touren/Ausflügen ändert.
  watch(() => liveSync.domainVersion.ideas, load);

  async function create(body: ExcursionFormData) {
    const created = await api.post<Excursion>('/ideas', {
      trip_id: tripStore.currentTripId,
      ...body,
    });
    excursions.value = [created, ...excursions.value];
    return created;
  }

  async function update(id: number, body: ExcursionFormData) {
    const updated = await api.put<Excursion>(`/ideas/${id}`, body);
    const idx = excursions.value.findIndex((e) => e.id === id);

    if (idx !== -1) {
      const next = [...excursions.value];
      next[idx] = updated;
      excursions.value = next;
    }

    return updated;
  }

  async function remove(id: number) {
    const { showToast } = useToast();
    await api.delete(`/ideas/${id}`);
    excursions.value = excursions.value.filter((e) => e.id !== id);

    if (lastViewedExcursionId.value === id) {
      lastViewedExcursionId.value = null;
    }

    showToast({
      message: 'Element gelöscht. Es befindet sich nun im Papierkorb.',
      type: 'info',
      onRestore: async () => {
        await restoreTrashItem('excursion', id);
        await load();
      },
    });
  }

  /** Setzt/ändert nur das Datum (Drag&Drop auf einen Kalendertag) – restliche Felder bleiben,
   *  inklusive Transportmittel-Kontext (role/...) einer ehemaligen Reise-Etappe: update() ersetzt
   *  bei PUT /ideas immer alle Felder, ein Weglassen hier würde sie sonst stillschweigend löschen. */
  async function setDate(id: number, date: string | null) {
    const existing = excursions.value.find((e) => e.id === id);

    if (!existing) {
      return;
    }

    await update(id, {
      title: existing.title,
      image_url: existing.image_url ?? undefined,
      note: existing.note ?? undefined,
      note_format: existing.note_format === 'html' ? 'html' : 'legacy',
      date: date ?? undefined,
      spot_ids: existing.spot_ids,
      legs: existing.legs,
      role: existing.role,
      transport_type: existing.transport_type,
      departure_time: existing.departure_time,
      arrival_time: existing.arrival_time,
      checkin_info: existing.checkin_info,
      amount: existing.amount,
      paid_by_user_id: existing.paid_by_user_id,
      luggage: existing.luggage,
      seat: existing.seat,
      ticket_link: existing.ticket_link,
      guest_visible: Boolean(existing.guest_visible),
    });
  }

  /** Setzt/entfernt den "gemacht"-Status, unabhängig von geplant/ungeplant (siehe date oben) -
   *  eigener Endpunkt statt eines vollen update(), damit ein Toggle nicht alle anderen Felder
   *  (Titel/Notiz/Spots/Datum) erneut mitschicken muss. */
  async function setDone(id: number, done: boolean) {
    const result = await api.post<{ done: boolean }>(`/ideas/${id}/done`, { done });
    const idx = excursions.value.findIndex((e) => e.id === id);

    if (idx === -1) {
      return;
    }

    const next = [...excursions.value];
    next[idx] = { ...next[idx], done: result.done ? 1 : 0 };
    excursions.value = next;
  }

  const noteSaveQueue = createLatestWinsSaveQueue<Excursion>();
  const guestVisibilityQueue = createLatestWinsSaveQueue<{ id: number; guest_visible: boolean }>();

  function replaceExcursion(updated: Excursion) {
    const idx = excursions.value.findIndex((excursion) => excursion.id === updated.id);

    if (idx === -1) {
      return;
    }

    const next = [...excursions.value];
    next[idx] = updated;
    excursions.value = next;
  }

  /** Aktualisiert nur die Notiz (z. B. direktes Abhaken von Checklisten in TourDetailView /
   *  TravelDetailDialog) optimistisch und bewahrt alle übrigen Felder bei PUT /ideas. */
  async function updateNote(id: number, note: string) {
    const idx = excursions.value.findIndex((excursion) => excursion.id === id);

    if (idx === -1) {
      return;
    }

    const existing = excursions.value[idx];
    const next = [...excursions.value];
    next[idx] = { ...existing, note, note_format: 'html' };
    excursions.value = next;

    await noteSaveQueue.enqueue(String(id), {
      captureSnapshot: () => existing,
      persist: () =>
        api.put<Excursion>(`/ideas/${id}`, {
          title: existing.title,
          image_url: existing.image_url ?? undefined,
          note,
          note_format: 'html',
          date: existing.date ?? undefined,
          spot_ids: existing.spot_ids,
          legs: existing.legs,
          role: existing.role,
          transport_type: existing.transport_type,
          departure_time: existing.departure_time,
          arrival_time: existing.arrival_time,
          checkin_info: existing.checkin_info,
          amount: existing.amount,
          paid_by_user_id: existing.paid_by_user_id,
          luggage: existing.luggage,
          seat: existing.seat,
          ticket_link: existing.ticket_link,
          guest_visible: Boolean(existing.guest_visible),
        }),
      onCommitted: (updated) => {
        replaceExcursion(updated);
      },
      onRollback: (snapshot) => {
        replaceExcursion(snapshot);
        const { showToast } = useToast();
        showToast({
          message: 'Checklisten-Status konnte nicht gespeichert werden.',
          type: 'error',
        });
      },
    });
  }

  async function setGuestVisible(id: number, guestVisible: boolean) {
    const idx = excursions.value.findIndex((excursion) => excursion.id === id);

    if (idx === -1) {
      return;
    }

    const existing = excursions.value[idx];
    const nextVal: 0 | 1 = guestVisible ? 1 : 0;
    const next = [...excursions.value];
    next[idx] = { ...existing, guest_visible: nextVal };
    excursions.value = next;

    await guestVisibilityQueue.enqueue(String(id), {
      captureSnapshot: () => ({ id, guest_visible: Boolean(existing.guest_visible) }),
      persist: () =>
        api.patch<{ id: number; guest_visible: boolean }>(`/ideas/${id}/guest-visibility`, {
          guest_visible: guestVisible,
        }),
      onCommitted: (result) => {
        const current = excursions.value.find((excursion) => excursion.id === id);

        if (current) {
          replaceExcursion({ ...current, guest_visible: result.guest_visible ? 1 : 0 });
        }
      },
      onRollback: (snapshot) => {
        const current = excursions.value.find((excursion) => excursion.id === id);

        if (current) {
          replaceExcursion({ ...current, guest_visible: snapshot.guest_visible ? 1 : 0 });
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
    excursions,
    loaded,
    lastViewedExcursionId,
    spotTourFrequency,
    load,
    create,
    update,
    remove,
    setDate,
    setDone,
    setGuestVisible,
    updateNote,
  };
});
