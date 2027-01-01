import { defineStore } from 'pinia';
import { computed, ref, shallowRef } from 'vue';
import { api } from '../api/client';
import type { Trip } from '../api/types';
import { useAuthStore } from './auth';

export interface TripFormData {
  name: string;
  destination?: string;
  start_date?: string | null;
  end_date?: string | null;
  maps_link?: string;
  lat?: number;
  lng?: number;
  image_url?: string;
  packing_category_required?: boolean;
  weather_model?: string;
  default_guest_visible?: boolean;
  create_default_entries?: boolean;
}

export const useTripStore = defineStore('trip', () => {
  const auth = useAuthStore();
  const trips = shallowRef<Trip[]>([]);
  // Kein synchrones Pre-Seeding aus localStorage mehr beim Store-Aufbau: der Schlüssel ist jetzt
  // pro Nutzer-Id (siehe storageKey() unten), die Nutzer-Id steht beim Store-Aufbau aber noch nicht
  // fest (auth.checkSession() ist zu dem Zeitpunkt noch nicht durchgelaufen). Unproblematisch, da
  // laut App.vue's Template ohnehin KEINE Domänen-Ansicht mountet, bevor tripStore.loaded (Ende von
  // loadTrips() unten) true ist - der frühere "null-Flash vermeiden"-Grund für das Pre-Seeding
  // entfällt dadurch.
  const currentTripId = ref<number | null>(null);
  const loaded = ref(false);
  const guestPreview = ref(false);
  // Zählt hoch, wenn aus einer einbettenden Sicht (z. B. Kalender) zur Urlaub-Bearbeitung
  // gesprungen werden soll. TripSwitcher beobachtet das und öffnet dafür sein Edit-Modal
  // (Architekturregel Batch 3: Fremdobjekte springen zur Ursprungssicht statt inline editierbar zu sein).
  const editTripRequestId = ref(0);
  const editTripInitialTab = ref<'general' | 'settings' | 'categories' | 'permissions'>('general');
  const editTripInitialCategoryType = ref<'expense' | 'spot'>('spot');

  const currentTrip = computed(
    () => trips.value.find((trip) => trip.id === currentTripId.value) ?? null
  );
  const otherTripsUnreadCount = computed(() =>
    trips.value.reduce((sum, trip) => {
      if (trip.id === currentTripId.value) {
        return sum;
      }

      return sum + Math.max(0, trip.unread_notifications ?? 0);
    }, 0)
  );
  const hasOtherTripsUnread = computed(() => otherTripsUnreadCount.value > 0);
  const isGuestRole = computed(() => currentTrip.value?.my_role === 'guest');
  const isGuestView = computed(() => isGuestRole.value || guestPreview.value);
  const canPreviewAsGuest = computed(() => Boolean(currentTrip.value) && !isGuestRole.value);

  function enterGuestPreview() {
    if (!canPreviewAsGuest.value) {
      return;
    }

    guestPreview.value = true;
  }

  function exitGuestPreview() {
    guestPreview.value = false;
  }

  // Pro Nutzer-Id (nicht global): sonst würde reset() unten (bei JEDEM Logout, nicht nur bei einem
  // echten Nutzerwechsel) die zuletzt angesehene Auswahl löschen, weil ein einziger geteilter
  // Schlüssel keine Möglichkeit hat, "für wen" der Wert eigentlich galt.
  function storageKey(): string | null {
    return auth.user ? `reisotor-current-trip-id:${auth.user.id}` : null;
  }

  function persist() {
    const key = storageKey();

    if (!key) {
      return;
    }

    if (currentTripId.value == null) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, String(currentTripId.value));
    }
  }

  let loadingPromise: Promise<void> | null = null;
  let unreadRefreshSeq = 0;
  let tripsRefreshSeq = 0;
  const tripUnreadVersion = new Map<number, number>();
  const pendingUnreadMutations = new Set<Promise<unknown>>();

  function trackPendingUnreadMutation(promise: Promise<unknown>) {
    pendingUnreadMutations.add(promise);
    promise.finally(() => {
      pendingUnreadMutations.delete(promise);
    });
  }

  function setTripUnreadCount(tripId: number, count: number) {
    const nextCount = Math.max(0, Math.floor(count));
    tripUnreadVersion.set(tripId, (tripUnreadVersion.get(tripId) ?? 0) + 1);
    const idx = trips.value.findIndex((trip) => trip.id === tripId);

    if (idx === -1 || (trips.value[idx].unread_notifications ?? 0) === nextCount) {
      return;
    }

    const next = [...trips.value];
    next[idx] = { ...next[idx], unread_notifications: nextCount };
    trips.value = next;
  }

  async function refreshUnreadCounts() {
    if (!auth.user || trips.value.length === 0) {
      return;
    }

    const seq = ++unreadRefreshSeq;

    if (pendingUnreadMutations.size > 0) {
      await Promise.allSettled([...pendingUnreadMutations]);

      if (seq !== unreadRefreshSeq) {
        return;
      }
    }

    const versionSnapshot = new Map(tripUnreadVersion);

    try {
      const res = await api.get<{ by_trip: Record<string, number> }>(
        '/notifications/unread-summary'
      );

      if (seq !== unreadRefreshSeq) {
        return;
      }

      let changed = false;
      const next = trips.value.map((trip) => {
        if ((tripUnreadVersion.get(trip.id) ?? 0) !== (versionSnapshot.get(trip.id) ?? 0)) {
          return trip;
        }

        const nextCount = Math.max(0, Number(res.by_trip?.[String(trip.id)] ?? 0));

        if ((trip.unread_notifications ?? 0) === nextCount) {
          return trip;
        }

        changed = true;
        return { ...trip, unread_notifications: nextCount };
      });

      if (changed) {
        trips.value = next;
      }
    } catch {
      // Best effort – bestehende Zähler bleiben erhalten.
    }
  }

  async function loadTrips() {
    loadingPromise = (async () => {
      const loadedTrips = await api.get<Trip[]>('/trips');
      unreadRefreshSeq++;
      tripsRefreshSeq++;
      tripUnreadVersion.clear();
      trips.value = loadedTrips;

      const key = storageKey();
      const stored = key ? Number(localStorage.getItem(key)) : NaN;
      const storedIsValid =
        Number.isFinite(stored) && trips.value.some((trip) => trip.id === stored);

      if (storedIsValid) {
        currentTripId.value = stored;
      } else if (trips.value.length === 1) {
        // Einzige sinnvolle Wahl - keine Rätselraterei nötig.
        currentTripId.value = trips.value[0].id;
        persist();
      } else {
        // Keine gespeicherte Präferenz für DIESES Gerät (erster Login hier) und kein/mehr als ein
        // Urlaub - bewusst nicht "irgendeinen" (z. B. den ältesten) raten. App.vue leitet bei null auf
        // die Urlaubsübersicht (/trips) um, dort wählt der Nutzer bewusst.
        currentTripId.value = null;
      }

      loaded.value = true;
    })();
    await loadingPromise;
    loadingPromise = null;
  }

  async function refreshTrips() {
    if (!auth.user) {
      return;
    }

    const seq = ++tripsRefreshSeq;

    if (pendingUnreadMutations.size > 0) {
      await Promise.allSettled([...pendingUnreadMutations]);

      if (seq !== tripsRefreshSeq || !auth.user) {
        return;
      }
    }

    const versionSnapshot = new Map(tripUnreadVersion);

    try {
      const freshTrips = await api.get<Trip[]>('/trips');

      if (seq !== tripsRefreshSeq || !auth.user) {
        return;
      }

      const existingById = new Map(trips.value.map((trip) => [trip.id, trip]));
      trips.value = freshTrips.map((trip) => {
        if ((tripUnreadVersion.get(trip.id) ?? 0) !== (versionSnapshot.get(trip.id) ?? 0)) {
          const existing = existingById.get(trip.id);

          if (existing) {
            return { ...trip, unread_notifications: existing.unread_notifications };
          }
        }

        return trip;
      });
    } catch {
      // Offline oder vorübergehender Fehler: bestehenden Stand beibehalten
    }
  }

  async function ensureLoaded() {
    if (loaded.value) {
      return;
    }

    if (loadingPromise) {
      await loadingPromise;
      return;
    }

    await loadTrips();
  }

  function hasTrip(id: number): boolean {
    return trips.value.some((trip) => trip.id === id);
  }

  function selectTrip(id: number) {
    if (currentTripId.value !== id) {
      guestPreview.value = false;
    }

    currentTripId.value = id;
    persist();
  }

  // Bei Login/Logout/Nutzerwechsel aufgerufen (siehe App.vue's Watcher auf auth.user?.id) - ohne
  // das würde currentTripId/trips eines vorherigen Nutzers für den gesamten SPA-Tab bestehen
  // bleiben, wenn sich jemand im selben Tab neu anmeldet, ohne dass die Seite hart neu geladen wird
  // (LoginView.vue navigiert per router.push). Nur In-Memory-State, bewusst OHNE persist(): die
  // pro-Nutzer localStorage-Präferenz (storageKey() oben) soll einen Logout überleben, damit
  // derselbe Nutzer beim nächsten Login auf diesem Gerät wieder seinen zuletzt angesehenen Urlaub
  // sieht, statt ihn bei jedem Ab-/Anmelden neu wählen zu müssen.
  function reset() {
    trips.value = [];
    currentTripId.value = null;
    loaded.value = false;
    guestPreview.value = false;
    loadingPromise = null;
    unreadRefreshSeq++;
    tripsRefreshSeq++;
    tripUnreadVersion.clear();
    editTripRequestId.value = 0;
  }

  function requestEditTrip(
    tab: 'general' | 'settings' | 'categories' | 'permissions' = 'general',
    categoryType?: 'expense' | 'spot'
  ) {
    editTripInitialTab.value = tab;

    if (categoryType) {
      editTripInitialCategoryType.value = categoryType;
    }

    editTripRequestId.value++;
  }

  async function createTrip(body: TripFormData) {
    const created = await api.post<Trip>('/trips', body);
    trips.value = [...trips.value, created];
    selectTrip(created.id);
    return created;
  }

  async function updateTrip(id: number, body: TripFormData) {
    const updated = await api.put<Trip>(`/trips/${id}`, body);
    const idx = trips.value.findIndex((trip) => trip.id === id);

    if (idx !== -1) {
      const next = [...trips.value];
      next[idx] = updated;
      trips.value = next;
    }

    return updated;
  }

  async function deleteTrip(id: number) {
    await api.delete(`/trips/${id}`);
    trips.value = trips.value.filter((trip) => trip.id !== id);

    if (currentTripId.value === id) {
      currentTripId.value = trips.value[0]?.id ?? null;
      persist();
    }
  }

  return {
    trips,
    currentTripId,
    currentTrip,
    otherTripsUnreadCount,
    hasOtherTripsUnread,
    loaded,
    guestPreview,
    isGuestRole,
    isGuestView,
    canPreviewAsGuest,
    editTripRequestId,
    editTripInitialTab,
    editTripInitialCategoryType,
    loadTrips,
    refreshTrips,
    ensureLoaded,
    setTripUnreadCount,
    refreshUnreadCounts,
    trackPendingUnreadMutation,
    hasTrip,
    reset,
    selectTrip,
    enterGuestPreview,
    exitGuestPreview,
    requestEditTrip,
    createTrip,
    updateTrip,
    deleteTrip,
  };
});
