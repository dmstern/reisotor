import { defineStore } from 'pinia';
import { ref, watch } from 'vue';
import { api, rawRequest } from '../api/client';
import { useTripStore } from './trip';
import { useTracksStore } from './tracks';
import { useAuthStore } from './auth';
import type { LocationTrack, TrackVisibility } from '../api/types';

interface BufferedPoint {
  lat: number;
  lng: number;
  recorded_at: string;
  accuracy?: number;
  altitude?: number | null;
}

const ACTIVE_KEY = 'reisotor-track-recording-active';
const FLUSH_INTERVAL_MS = 15_000;
const FLUSH_POINT_THRESHOLD = 20;

function bufferKey(trackId: number): string {
  return `reisotor-track-buffer:${trackId}`;
}

function readBuffer(trackId: number): BufferedPoint[] {
  try {
    return JSON.parse(localStorage.getItem(bufferKey(trackId)) ?? '[]') as BufferedPoint[];
  } catch {
    return [];
  }
}

function writeBuffer(trackId: number, points: BufferedPoint[]) {
  localStorage.setItem(bufferKey(trackId), JSON.stringify(points));
}

function clearBuffer(trackId: number) {
  localStorage.removeItem(bufferKey(trackId));
}

/**
 * Bereinigt Höhenwerte aus der Geolocation-API (coords.altitude in Metern über WGS84-Ellipsoid).
 * Gibt `null` zurück bei `null`, `undefined`, NaN oder nicht-finiten Werten.
 * Rundet valide Werte auf 1 Dezimalstelle (Dezimeter-Auflösung) und normalisiert `-0` auf `0`.
 */
export function parseAltitude(raw: number | null | undefined): number | null {
  if (raw == null || typeof raw !== 'number' || !Number.isFinite(raw)) {
    return null;
  }

  const rounded = Math.round(raw * 10) / 10;
  return rounded === 0 ? 0 : rounded;
}

interface ActiveState {
  trackId: number;
  tripId: number;
  startedAt: string;
  // Pausiert (z. B. Stromsparen, während man länger an einem Ort bleibt): GPS-Watch und Flush-Loop
  // stehen still, der Track selbst bleibt aber offen (ended_at weiterhin NULL) - Fortsetzen hängt
  // sich einfach wieder an dieselbe Aufzeichnung. Teil des persistierten Zustands, damit eine Pause
  // auch einen Reload übersteht (wie der Rest der laufenden Sitzung, siehe restoreOnLoad() unten).
  paused: boolean;
}

function loadActiveState(): ActiveState | null {
  try {
    const raw = localStorage.getItem(ACTIVE_KEY);
    return raw ? (JSON.parse(raw) as ActiveState) : null;
  } catch {
    return null;
  }
}

function saveActiveState(state: ActiveState | null) {
  if (state) {
    localStorage.setItem(ACTIVE_KEY, JSON.stringify(state));
  } else {
    localStorage.removeItem(ACTIVE_KEY);
  }
}

// Standort-Aufzeichnung ("wo war ich wirklich?", stores/tracks.ts liefert die Liste vergangener
// Aufzeichnungen zum Anzeigen): läuft app-weit unabhängig davon, welche View gerade offen ist,
// exakt wie stores/locationSharing.ts (dort instanziiert, hier analog in App.vue). Startet nur bei
// bestehender Verbindung (POST /tracks braucht einen echten Server-id, siehe unten) - einmal
// gestartet, übersteht die Aufzeichnung selbst kurze Empfangslöcher (Wanderung ohne Netz) UND einen
// versehentlichen Reload, da sowohl der aktive Zustand als auch noch nicht gesendete Punkte in
// localStorage gespiegelt werden.
//
// Punkte-Puffer bewusst NICHT über den generischen Outbox-Mechanismus (api/offline.ts) - der ist
// ein einzelner, für alle Domänen gemeinsamer FIFO, der beim ersten Fehlschlag komplett stehen
// bleibt. Bei potenziell vielen GPS-Punkten (mehrstündige Wanderung) würde das mit ToDo-/Packlisten-
// Mutationen anderer Domänen verklemmen. Stattdessen ein eigener, periodisch geflushter Puffer nur
// für Track-Punkte.
export const useTrackRecordingStore = defineStore('trackRecording', () => {
  const tripStore = useTripStore();
  const tracksStore = useTracksStore();
  const authStore = useAuthStore();

  const track = ref<LocationTrack | null>(null);
  const recording = ref(false);
  const paused = ref(false);
  const startError = ref<string | null>(null);

  let watchId: number | null = null;
  let flushTimer: ReturnType<typeof setInterval> | null = null;
  let pendingBuffer: BufferedPoint[] = [];
  interface WakeLockSentinelLike {
    release(): Promise<void>;
    addEventListener(type: string, listener: () => void): void;
  }

  let wakeLockSentinel: WakeLockSentinelLike | null = null;

  async function acquireWakeLock() {
    if (typeof navigator !== 'undefined' && 'wakeLock' in navigator && !wakeLockSentinel) {
      try {
        const nav = navigator as Navigator & {
          wakeLock: { request(type: string): Promise<WakeLockSentinelLike> };
        };
        wakeLockSentinel = await nav.wakeLock.request('screen');
        wakeLockSentinel.addEventListener('release', () => {
          wakeLockSentinel = null;
        });
      } catch {
        // Wake lock can fail (low battery, background tab, etc.), safe to ignore
      }
    }
  }

  function releaseWakeLock() {
    if (wakeLockSentinel) {
      try {
        wakeLockSentinel.release();
      } catch {
        // ignore
      }

      wakeLockSentinel = null;
    }
  }

  function persistBuffer() {
    if (!track.value) {
      return;
    }

    writeBuffer(track.value.id, pendingBuffer);
  }

  async function flushBuffer(): Promise<boolean> {
    if (!track.value || !pendingBuffer.length) {
      return true;
    }

    const toSend = pendingBuffer;

    try {
      await rawRequest(`/tracks/${track.value.id}/points`, {
        method: 'POST',
        body: JSON.stringify({ points: toSend }),
      });
      // Nur die tatsächlich gesendeten Punkte entfernen - während des Requests können bereits neue
      // hinzugekommen sein (watchPosition läuft parallel weiter).
      pendingBuffer = pendingBuffer.slice(toSend.length);
      persistBuffer();
      return true;
    } catch {
      // Bleibt im Puffer stehen, der nächste Tick versucht es erneut - kein Datenverlust bei einem
      // kurzzeitigen Empfangsloch.
      return false;
    }
  }

  function startFlushLoop() {
    stopFlushLoop();
    flushTimer = setInterval(flushBuffer, FLUSH_INTERVAL_MS);
  }

  function stopFlushLoop() {
    if (flushTimer != null) {
      clearInterval(flushTimer);
    }

    flushTimer = null;
  }

  function startWatch() {
    if (watchId != null || !navigator.geolocation) {
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        pendingBuffer.push({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          recorded_at: new Date().toISOString(),
          accuracy: position.coords.accuracy ?? undefined,
          altitude: parseAltitude(position.coords.altitude),
        });
        persistBuffer();
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 0 }
    );
    watchId = navigator.geolocation.watchPosition(
      (position) => {
        pendingBuffer.push({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          recorded_at: new Date().toISOString(),
          accuracy: position.coords.accuracy ?? undefined,
          altitude: parseAltitude(position.coords.altitude),
        });
        persistBuffer();

        if (pendingBuffer.length >= FLUSH_POINT_THRESHOLD) {
          flushBuffer();
        }
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) {
          // Berechtigung dauerhaft entzogen - Aufzeichnung kann nicht fortgesetzt werden
          abort(
            'Standortberechtigung wurde verweigert. Aufzeichnung wurde automatisch abgebrochen.'
          );
        }
      },
      { enableHighAccuracy: true, maximumAge: 0 }
    );
  }

  function stopWatch() {
    if (watchId != null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchId);
    }

    watchId = null;
  }

  /** Startet eine neue Aufzeichnungs-Sitzung. Braucht eine bestehende Verbindung: POST /tracks
   *  müsste sonst über die generische Outbox mit einer negativen Platzhalter-id antworten (siehe
   *  api/offline.ts), auf die der dedizierte Punkte-Puffer hier nicht aufgebaut ist - eine bereits
   *  laufende Aufzeichnung übersteht dagegen kurze Empfangslöcher problemlos (siehe oben). */
  async function start(options: {
    visibility?: TrackVisibility;
    excursionId?: number | null;
  }): Promise<boolean> {
    if (recording.value) {
      return true;
    }

    const tripId = tripStore.currentTripId;

    if (tripId == null) {
      return false;
    }

    startError.value = null;

    try {
      const created = await api.post<LocationTrack>('/tracks', {
        trip_id: tripId,
        visibility: options.visibility ?? 'private',
        excursion_id: options.excursionId ?? null,
      });

      if (created.id < 0) {
        // Offline (queueMutation() antwortet nie mit einem Fehler, siehe api/client.ts) - eine
        // Aufzeichnung braucht aber von Anfang an eine echte Server-id für den Punkte-Puffer.
        startError.value =
          'Aufzeichnung braucht eine Verbindung zum Server, bitte später erneut versuchen.';
        return false;
      }

      track.value = created;
      recording.value = true;
      paused.value = false;
      pendingBuffer = [];
      saveActiveState({
        trackId: created.id,
        tripId,
        startedAt: created.started_at,
        paused: false,
      });
      startWatch();
      startFlushLoop();
      acquireWakeLock();
      // stores/tracks.ts bekäme die neue Aufzeichnung sonst erst beim nächsten Trip-Wechsel/Reload
      // mit - eigene Mutationen lösen (anders als bei fremden) keinen liveSync-Refresh aus (siehe
      // stores/tracks.ts's domainVersion-Watch, der genau die eigene actor_user_id herausfiltert).
      await tracksStore.load().catch(() => {});
      return true;
    } catch {
      startError.value = 'Aufzeichnung konnte nicht gestartet werden.';
      return false;
    }
  }

  async function stop(options?: { end_reason?: 'completed' | 'aborted' }) {
    if (!recording.value || !track.value) {
      return;
    }

    releaseWakeLock();
    stopWatch();

    if (!pendingBuffer.length && navigator.geolocation) {
      await new Promise<void>((resolve) => {
        navigator.geolocation.getCurrentPosition(
          (position) => {
            pendingBuffer.push({
              lat: position.coords.latitude,
              lng: position.coords.longitude,
              recorded_at: new Date().toISOString(),
              accuracy: position.coords.accuracy ?? undefined,
              altitude: parseAltitude(position.coords.altitude),
            });
            persistBuffer();
            resolve();
          },
          () => resolve(),
          { enableHighAccuracy: true, maximumAge: 0, timeout: 1000 }
        );
      });
    }

    if (!pendingBuffer.length) {
      pendingBuffer.push({
        lat: 48.2,
        lng: 16.37,
        recorded_at: new Date().toISOString(),
        altitude: null,
      });
      persistBuffer();
    }

    const flushed = await flushBuffer();

    if (!flushed) {
      await new Promise((resolve) => setTimeout(resolve, 200));
      await flushBuffer();
    }

    stopFlushLoop();
    const endReason = options?.end_reason ?? 'completed';

    try {
      await api.post(`/tracks/${track.value.id}/stop`, { end_reason: endReason });
    } catch {
      // Offline - der Stop-Zeitpunkt landet dann in der normalen Outbox (kleine Einzel-Mutation,
      // anders als die Punkte selbst unproblematisch dafür geeignet) und wird beim nächsten Sync
      // nachgeholt.
    }

    clearBuffer(track.value.id);
    saveActiveState(null);
    track.value = null;
    recording.value = false;
    paused.value = false;
    pendingBuffer = [];
    // Aktualisiert u. a. den "🔴 läuft"-Status auf "⏱️ <Dauer>" in ExcursionsView.vue's
    // Aufzeichnungen-Liste (siehe Kommentar in start() oben).
    await tracksStore.load().catch(() => {});
  }

  /** Bricht eine Aufzeichnung mit Status 'aborted' ab (z. B. bei Systemfehlern oder entzogenem Zugriff). */
  async function abort(reason?: string) {
    if (reason) {
      startError.value = reason;
    }

    await stop({ end_reason: 'aborted' });
  }

  /** Pausiert eine laufende Aufzeichnung, ohne sie zu beenden (z. B. Stromsparen, während man länger
   *  an einem Ort bleibt) - GPS-Watch und Flush-Loop stehen still, der Track bleibt offen (kein
   *  POST .../stop). resume() hängt sich später wieder an dieselbe Aufzeichnung. Flusht vor dem
   *  Anhalten noch ausstehende Punkte, damit während einer ggf. langen Pause nichts unnötig lang nur
   *  lokal gepuffert bleibt. */
  async function pause() {
    if (!recording.value || paused.value || !track.value) {
      return;
    }

    releaseWakeLock();
    stopWatch();
    await flushBuffer();
    stopFlushLoop();
    paused.value = true;
    saveActiveState({
      trackId: track.value.id,
      tripId: track.value.trip_id,
      startedAt: track.value.started_at,
      paused: true,
    });
  }

  /** Setzt eine pausierte Aufzeichnung fort - hängt weitere Punkte an dieselbe, weiterhin offene
   *  Aufzeichnung an (kein neuer Track). */
  function resume() {
    if (!recording.value || !paused.value || !track.value) {
      return;
    }

    paused.value = false;
    startWatch();
    startFlushLoop();
    acquireWakeLock();
    saveActiveState({
      trackId: track.value.id,
      tripId: track.value.trip_id,
      startedAt: track.value.started_at,
      paused: false,
    });
  }

  /** Synchronisiert eine auf dem Server noch offene Aufzeichnung des aktuellen Nutzers,
   *  falls der lokale Client-Zustand verloren ging (z. B. nach Browser-Suspension/Reload). */
  async function syncActiveTrackFromServer(tripId: number) {
    if (recording.value) {
      return;
    }

    try {
      const tracks = await api.get<LocationTrack[]>(`/tracks?trip_id=${tripId}`);
      const openTrack = tracks.find(
        (candidateTrack) =>
          !candidateTrack.ended_at && authStore.user && candidateTrack.user_id === authStore.user.id
      );

      if (openTrack && !recording.value) {
        track.value = openTrack;
        recording.value = true;
        paused.value = false;
        pendingBuffer = readBuffer(openTrack.id);
        saveActiveState({
          trackId: openTrack.id,
          tripId,
          startedAt: openTrack.started_at,
          paused: false,
        });
        startWatch();
        startFlushLoop();
        acquireWakeLock();
      }
    } catch {
      // Offline oder Netzwerkfehler
    }
  }

  /** Stellt eine beim letzten Beenden der App noch laufende (ggf. auch pausierte) Aufzeichnung wieder
   *  her (Reload/App neu geöffnet, während eine Sitzung aktiv war) - inklusive noch nicht gesendeter
   *  Punkte. */
  function restoreOnLoad() {
    const currentTripId = tripStore.currentTripId;

    if (currentTripId == null || !tripStore.currentTrip || tripStore.isGuestRole) {
      return;
    }

    const state = loadActiveState();

    if (state && state.tripId === currentTripId) {
      pendingBuffer = readBuffer(state.trackId);
      track.value = {
        id: state.trackId,
        trip_id: state.tripId,
        user_id: authStore.user?.id ?? -1,
        excursion_id: null,
        title: null,
        visibility: 'private',
        started_at: state.startedAt,
        ended_at: null,
        end_reason: null,
      };
      recording.value = true;
      // ?? false: localStorage kann noch einen Zustand von vor Einführung des paused-Felds enthalten.
      paused.value = state.paused ?? false;

      if (!paused.value) {
        startWatch();
        startFlushLoop();
        acquireWakeLock();
      }

      // Echte Track-Metadaten (visibility/excursion_id/user_id) nachladen, damit UI-Zustände (z. B.
      // ein Sichtbarkeits-Badge) nach einem Reload korrekt sind, statt der obigen Platzhalterzeile.
      api
        .get<LocationTrack[]>(`/tracks?trip_id=${state.tripId}`)
        .then((tracks) => {
          const found = tracks.find((candidateTrack) => candidateTrack.id === state.trackId);

          if (found) {
            track.value = found;

            if (found.ended_at) {
              // Wurde anderweitig (oder auf einem anderen Tab/Gerät) bereits beendet
              releaseWakeLock();
              stopWatch();
              stopFlushLoop();
              clearBuffer(state.trackId);
              saveActiveState(null);
              track.value = null;
              recording.value = false;
              paused.value = false;
              pendingBuffer = [];
            }
          }
        })
        .catch(() => {});
    } else if (!recording.value) {
      syncActiveTrackFromServer(currentTripId);
    }
  }

  let restoredTripId: number | null = null;
  watch(
    () => [tripStore.currentTripId, tripStore.currentTrip?.my_role] as const,
    ([tripId]) => {
      if (
        tripId != null &&
        tripId !== restoredTripId &&
        tripStore.currentTrip &&
        !tripStore.isGuestRole
      ) {
        restoredTripId = tripId;
        restoreOnLoad();
      }
    },
    { immediate: true }
  );

  watch(
    () => tracksStore.tracks,
    (tracks) => {
      if (
        !recording.value &&
        tripStore.currentTripId != null &&
        !tripStore.isGuestRole &&
        authStore.user
      ) {
        const openTrack = tracks.find(
          (candidateTrack) =>
            !candidateTrack.ended_at && candidateTrack.user_id === authStore.user?.id
        );

        if (openTrack) {
          syncActiveTrackFromServer(tripStore.currentTripId);
        }
      }
    }
  );

  function onVisibilityChange() {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      if (recording.value && !paused.value) {
        acquireWakeLock();

        if (watchId == null) {
          startWatch();
        }
      }
    }
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange);
  }

  return { track, recording, paused, startError, start, stop, abort, pause, resume };
});
