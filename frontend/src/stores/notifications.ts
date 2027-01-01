import { defineStore } from 'pinia';
import { computed, ref, shallowRef, watch } from 'vue';
import { api } from '../api/client';
import type { NotificationItem } from '../api/types';
import { useTripStore } from './trip';
import { useLiveSyncStore } from './liveSync';

export interface DetailFieldHighlight {
  domain: string;
  entityId: number;
  fields: string[];
  version: number;
}

// Notification-Inbox (#97): dünner Client über GET/POST /notifications (routes/notifications.ts),
// das seinerseits nur das bereits bestehende trip_activity-Log liest/annotiert (siehe activity.ts).
// Lädt neu bei Urlaubswechsel und bei jeder fremden Aktivität (liveSync.ts's notificationVersion) -
// kein eigener SSE-Konsument, der Server bleibt für den read-Zustand ohnehin die einzige
// Quelle der Wahrheit.
export const useNotificationsStore = defineStore('notifications', () => {
  const tripStore = useTripStore();
  const liveSync = useLiveSyncStore();

  const items = shallowRef<NotificationItem[]>([]);
  const loaded = ref(false);
  const detailFieldHighlight = shallowRef<DetailFieldHighlight | null>(null);
  let fieldHighlightVersion = 0;
  const unreadCount = computed(
    () => items.value.filter((notification) => !notification.read).length
  );
  let loadSeq = 0;

  async function load() {
    const tripId = tripStore.currentTripId;
    const seq = ++loadSeq;

    if (tripId == null) {
      items.value = [];
      loaded.value = true;
      return;
    }

    try {
      const fetched = await api.get<NotificationItem[]>(`/notifications?trip_id=${tripId}`);

      if (seq !== loadSeq || tripStore.currentTripId !== tripId) {
        return;
      }

      items.value = fetched;
      tripStore.setTripUnreadCount(
        tripId,
        fetched.filter((notification) => !notification.read).length
      );
    } catch {
      // Best effort - ein fehlgeschlagenes Nachladen soll die restliche App nicht blockieren, die
      // Glocke zeigt dann einfach weiter den zuletzt bekannten Stand.
    } finally {
      if (seq === loadSeq) {
        loaded.value = true;
      }
    }
  }

  watch(() => tripStore.currentTripId, load, { immediate: true });
  watch(() => liveSync.notificationVersion, load);

  /** Von NotificationInbox.vue beim Klick auf einen Eintrag aufgerufen - optimistisch lokal
   *  markieren (Badge/Highlight verschwinden sofort), Server-Aufruf best effort im Hintergrund. */
  async function markRead(id: number, kind: 'activity' | 'reminder' = 'activity') {
    const idx = items.value.findIndex(
      (notification) => notification.id === id && (notification.kind ?? 'activity') === kind
    );

    if (idx === -1 || items.value[idx].read) {
      return;
    }

    const next = [...items.value];
    next[idx] = { ...next[idx], read: true };
    items.value = next;

    if (tripStore.currentTripId != null) {
      tripStore.setTripUnreadCount(tripStore.currentTripId, unreadCount.value);
    }

    try {
      const endpoint =
        kind === 'reminder' ? `/notifications/reminders/${id}/read` : `/notifications/${id}/read`;
      const req = api.post(endpoint);
      tripStore.trackPendingUnreadMutation(req);
      await req;
    } catch {
      // Nächstes load() (Urlaubswechsel/neue Aktivität) korrigiert den Stand notfalls wieder.
    }
  }

  async function markAllRead() {
    const tripId = tripStore.currentTripId;

    if (tripId == null) {
      return;
    }

    items.value = items.value.map((item) => (item.read ? item : { ...item, read: true }));
    tripStore.setTripUnreadCount(tripId, 0);

    try {
      const req = api.post('/notifications/read-all', { trip_id: tripId });
      tripStore.trackPendingUnreadMutation(req);
      await req;
    } catch {
      // siehe markRead()
    }
  }

  async function markDomainRead(tripId: number, domain: string, hadUnseen = false) {
    const hasUnreadInDomain = items.value.some(
      (item) => item.trip_id === tripId && item.domain === domain && !item.read
    );
    const hasUnknownUnreadForTrip =
      !loaded.value &&
      (tripStore.trips.find((trip) => trip.id === tripId)?.unread_notifications ?? 0) > 0;

    if (!hadUnseen && !hasUnreadInDomain && !hasUnknownUnreadForTrip) {
      return;
    }

    if (hasUnreadInDomain) {
      items.value = items.value.map((item) =>
        item.trip_id === tripId && item.domain === domain && !item.read
          ? { ...item, read: true }
          : item
      );

      if (tripStore.currentTripId === tripId) {
        tripStore.setTripUnreadCount(tripId, unreadCount.value);
      }
    }

    try {
      const req = api.post('/notifications/read-all', { trip_id: tripId, domain });
      tripStore.trackPendingUnreadMutation(req);
      await req;

      if (!hasUnreadInDomain) {
        void tripStore.refreshUnreadCounts();

        if (tripStore.currentTripId === tripId) {
          void load();
        }
      }
    } catch {
      // Best effort - siehe markRead()
    }
  }

  function setDetailFieldHighlight(domain: string, entityId: number, fields: string[]) {
    if (!fields.length) {
      detailFieldHighlight.value = null;
      return;
    }

    detailFieldHighlight.value = {
      domain,
      entityId,
      fields: [...fields],
      version: ++fieldHighlightVersion,
    };
  }

  function clearDetailFieldHighlight() {
    detailFieldHighlight.value = null;
  }

  return {
    items,
    loaded,
    unreadCount,
    detailFieldHighlight,
    load,
    markRead,
    markAllRead,
    markDomainRead,
    setDetailFieldHighlight,
    clearDetailFieldHighlight,
  };
});
