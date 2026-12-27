import { defineStore } from 'pinia';
import { computed, ref, watch } from 'vue';
import { api } from '../api/client';
import { useTripStore } from './trip';
import { useLiveSyncStore } from './liveSync';

export type ShareDuration = 'off' | 'day' | 'week' | 'forever';

// setTimeout()s Maximalverzögerung liegt bei ca. 24,8 Tagen (32-Bit-Signed-Int-Millisekunden) -
// reicht für "1 Tag", aber nicht für "1 Woche"/"dauerhaft". Statt eines einzelnen zu großen
// Timeouts wird in handhabbaren Schritten neu geplant.
const MAX_TIMEOUT_MS = 24 * 60 * 60 * 1000;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const DAYS_PER_YEAR = 365;
const ONE_YEAR_MS = DAYS_PER_YEAR * ONE_DAY_MS;

function getStoredDuration(tripId: number, until: string): ShareDuration | null {
  try {
    const raw = localStorage.getItem(`reisotor-location-share-${tripId}`);

    if (!raw) {
      return null;
    }

    const parsed = JSON.parse(raw);

    if (parsed.shareUntil === until && ['day', 'week', 'forever'].includes(parsed.duration)) {
      return parsed.duration;
    }
  } catch {
    // ignore
  }

  return null;
}

function inferDuration(untilStr: string): ShareDuration {
  const remainingMs = new Date(untilStr).getTime() - Date.now();

  if (remainingMs <= 0) {
    return 'off';
  }

  if (remainingMs > ONE_YEAR_MS) {
    return 'forever';
  }

  if (remainingMs > ONE_DAY_MS) {
    return 'week';
  }

  return 'day';
}

// Standort-Freigabe unabhängig von der Kartenansicht (Nutzer-Feedback: bisher sah man andere
// Mitglieder nur, solange diese selbst gerade TripMap.vue geöffnet hatten). Läuft app-weit,
// solange die PWA/der Tab irgendwo offen ist (instanziiert in App.vue, analog zu liveSync.ts) -
// echtes Tracking bei vollständig geschlossener App/im Hintergrund ist mit Standard-Web-Technologie
// nicht erreichbar (kein navigator.geolocation-Zugriff aus einem Service Worker oder nach
// Schließen der App, insbesondere iOS Safari/PWA). Das hier ist das erreichbare Maximum: einmal
// gewählt, übersteht die Freigabe App-Neustarts (serverseitig als Ablaufzeitpunkt persistiert,
// siehe routes/realtime.ts) und sendet unabhängig davon, welche Ansicht gerade sichtbar ist -
// nicht mehr nur, solange TripMap.vue selbst gemountet ist.
export const useLocationSharingStore = defineStore('locationSharing', () => {
  const tripStore = useTripStore();
  const liveSync = useLiveSyncStore();

  const shareUntil = ref<string | null>(null);
  const selectedDuration = ref<ShareDuration | null>(null);
  const active = ref(false);

  let watchId: number | null = null;
  let expiryTimer: ReturnType<typeof setTimeout> | null = null;

  function clearExpiryTimer() {
    if (expiryTimer != null) {
      clearTimeout(expiryTimer);
    }

    expiryTimer = null;
  }

  function stopWatch() {
    if (watchId != null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchId);
    }

    watchId = null;
    active.value = false;
  }

  function startWatch() {
    if (watchId != null || !navigator.geolocation) {
      return;
    }

    active.value = true;
    watchId = navigator.geolocation.watchPosition(
      (position) => {
        liveSync.sendPosition(position.coords.latitude, position.coords.longitude);
      },
      () => {
        // Zugriff verweigert/fehlgeschlagen - Freigabe bleibt serverseitig gesetzt (nächster
        // erfolgreicher watchPosition()-Callback, z. B. nach Berechtigungs-Erteilung, greift dann
        // automatisch wieder), nur ohne aktuelle Positions-Updates in der Zwischenzeit.
      },
      { enableHighAccuracy: true, maximumAge: 10_000 }
    );
  }

  function scheduleExpiry() {
    clearExpiryTimer();

    if (!shareUntil.value) {
      selectedDuration.value = 'off';
      return;
    }

    const remainingMs = new Date(shareUntil.value).getTime() - Date.now();

    if (remainingMs <= 0) {
      shareUntil.value = null;
      selectedDuration.value = 'off';
      stopWatch();
      return;
    }

    expiryTimer = setTimeout(scheduleExpiry, Math.min(remainingMs, MAX_TIMEOUT_MS));
  }

  async function load(tripId: number | null) {
    stopWatch();
    clearExpiryTimer();
    shareUntil.value = null;
    selectedDuration.value = null;

    if (tripId == null || !tripStore.currentTrip || tripStore.isGuestRole) {
      return;
    }

    try {
      const res = await api.get<{ location_share_until: string | null }>(
        `/realtime/location-share?trip_id=${tripId}`
      );
      shareUntil.value = res.location_share_until;
    } catch {
      return;
    }

    if (shareUntil.value) {
      if (new Date(shareUntil.value).getTime() > Date.now()) {
        selectedDuration.value =
          getStoredDuration(tripId, shareUntil.value) ?? inferDuration(shareUntil.value);
        startWatch();
        scheduleExpiry();
      } else {
        shareUntil.value = null;
        selectedDuration.value = 'off';
      }
    } else {
      selectedDuration.value = 'off';
    }
  }

  async function setDuration(duration: ShareDuration) {
    const tripId = tripStore.currentTripId;

    if (tripId == null || !tripStore.currentTrip || tripStore.isGuestRole) {
      return;
    }

    const res = await api.put<{ location_share_until: string | null }>('/realtime/location-share', {
      trip_id: tripId,
      duration,
    });
    shareUntil.value = res.location_share_until;
    clearExpiryTimer();

    if (shareUntil.value && duration !== 'off') {
      selectedDuration.value = duration;

      try {
        localStorage.setItem(
          `reisotor-location-share-${tripId}`,
          JSON.stringify({ duration, shareUntil: shareUntil.value })
        );
      } catch {
        // ignore
      }

      startWatch();
      scheduleExpiry();
    } else {
      shareUntil.value = null;
      selectedDuration.value = 'off';

      try {
        localStorage.removeItem(`reisotor-location-share-${tripId}`);
      } catch {
        // ignore
      }

      stopWatch();
      liveSync.stopSharingPosition();
    }
  }

  const activeDuration = computed<ShareDuration>(() => {
    if (!shareUntil.value) {
      return 'off';
    }

    if (new Date(shareUntil.value).getTime() <= Date.now()) {
      return 'off';
    }

    return selectedDuration.value ?? inferDuration(shareUntil.value);
  });

  watch(
    () => [tripStore.currentTripId, tripStore.currentTrip?.my_role],
    () => {
      void load(tripStore.currentTripId);
    },
    { immediate: true }
  );

  return { shareUntil, active, activeDuration, setDuration };
});
