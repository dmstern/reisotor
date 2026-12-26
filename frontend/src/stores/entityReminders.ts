import { defineStore } from 'pinia';
import { ref } from 'vue';
import { api } from '../api/client';
import type { EntityReminderDomain, EntityReminderRecord, EntityReminderRule } from '../api/types';

type PendingEntityOp =
  { kind: 'put'; tripId: number; rules: EntityReminderRule[] } | { kind: 'delete'; tripId: number };

export function buildEntityReminderKey(domain: EntityReminderDomain, entityId: number): string {
  return `${domain}:${entityId}`;
}

export const useEntityRemindersStore = defineStore('entityReminders', () => {
  const overridesByTrip = ref<Record<number, Record<string, EntityReminderRule[]>>>({});
  const loadedTrips = ref<Record<number, boolean>>({});
  const loadingTrips = ref<Record<number, boolean>>({});
  const error = ref('');

  const inFlightKeys = new Set<string>();
  const pendingOps = new Map<string, PendingEntityOp>();
  const inFlightLoads = new Map<number, Promise<void>>();

  function ensureTripBucket(tripId: number): Record<string, EntityReminderRule[]> {
    if (!overridesByTrip.value[tripId]) {
      overridesByTrip.value = {
        ...overridesByTrip.value,
        [tripId]: {},
      };
    }

    return overridesByTrip.value[tripId];
  }

  function applyLocalOverride(
    tripId: number,
    domain: EntityReminderDomain,
    entityId: number,
    rules: EntityReminderRule[] | undefined
  ) {
    const key = buildEntityReminderKey(domain, entityId);
    const bucket = { ...ensureTripBucket(tripId) };

    if (rules === undefined) {
      delete bucket[key];
    } else {
      bucket[key] = rules.map((rule) => ({ ...rule }));
    }

    overridesByTrip.value = {
      ...overridesByTrip.value,
      [tripId]: bucket,
    };
  }

  async function loadForTrip(tripId: number): Promise<void> {
    if (!Number.isInteger(tripId) || tripId <= 0) {
      return;
    }

    const existing = inFlightLoads.get(tripId);

    if (existing) {
      return existing;
    }

    loadingTrips.value = { ...loadingTrips.value, [tripId]: true };
    error.value = '';

    const promise = (async () => {
      try {
        const records = await api.get<EntityReminderRecord[]>(
          `/reminders/entities?trip_id=${tripId}`
        );
        const bucket: Record<string, EntityReminderRule[]> = {};

        for (const record of records) {
          bucket[buildEntityReminderKey(record.domain, record.entity_id)] = record.reminders;
        }

        overridesByTrip.value = {
          ...overridesByTrip.value,
          [tripId]: bucket,
        };
        loadedTrips.value = { ...loadedTrips.value, [tripId]: true };
      } catch (err) {
        error.value =
          err instanceof Error
            ? err.message
            : 'Persönliche Erinnerungen konnten nicht geladen werden';
      } finally {
        loadingTrips.value = { ...loadingTrips.value, [tripId]: false };
        inFlightLoads.delete(tripId);
      }
    })();

    inFlightLoads.set(tripId, promise);
    return promise;
  }

  async function ensureLoaded(tripId: number): Promise<void> {
    if (!Number.isInteger(tripId) || tripId <= 0) {
      return;
    }

    if (loadedTrips.value[tripId]) {
      return;
    }

    await loadForTrip(tripId);
  }

  function getOverride(
    tripId: number,
    domain: EntityReminderDomain,
    entityId: number
  ): EntityReminderRule[] | undefined {
    const bucket = overridesByTrip.value[tripId];

    if (!bucket) {
      return undefined;
    }

    return bucket[buildEntityReminderKey(domain, entityId)];
  }

  async function executePendingOp(
    domain: EntityReminderDomain,
    entityId: number,
    key: string,
    op: PendingEntityOp
  ): Promise<void> {
    try {
      if (op.kind === 'put') {
        const saved = await api.put<EntityReminderRecord>(
          `/reminders/entities/${domain}/${entityId}`,
          {
            trip_id: op.tripId,
            reminders: op.rules,
          }
        );

        if (!pendingOps.has(key)) {
          applyLocalOverride(op.tripId, domain, entityId, saved.reminders);
        }
      } else {
        await api.delete(`/reminders/entities/${domain}/${entityId}`);

        if (!pendingOps.has(key)) {
          applyLocalOverride(op.tripId, domain, entityId, undefined);
        }
      }

      error.value = '';
    } catch (err) {
      error.value =
        err instanceof Error
          ? err.message
          : 'Persönliche Erinnerung konnte nicht gespeichert werden';

      if (!pendingOps.has(key)) {
        await loadForTrip(op.tripId);
      }
    }
  }

  async function flushEntityKey(domain: EntityReminderDomain, entityId: number): Promise<void> {
    const key = buildEntityReminderKey(domain, entityId);

    if (inFlightKeys.has(key)) {
      return;
    }

    inFlightKeys.add(key);

    try {
      while (pendingOps.has(key)) {
        const op = pendingOps.get(key)!;
        pendingOps.delete(key);
        await executePendingOp(domain, entityId, key, op);
      }
    } finally {
      inFlightKeys.delete(key);
    }
  }

  async function setReminders(
    tripId: number,
    domain: EntityReminderDomain,
    entityId: number,
    rules: EntityReminderRule[]
  ): Promise<void> {
    const copied = rules.map((rule) => ({ ...rule }));
    applyLocalOverride(tripId, domain, entityId, copied);
    const key = buildEntityReminderKey(domain, entityId);
    pendingOps.set(key, { kind: 'put', tripId, rules: copied });
    await flushEntityKey(domain, entityId);
  }

  async function muteEntity(
    tripId: number,
    domain: EntityReminderDomain,
    entityId: number
  ): Promise<void> {
    await setReminders(tripId, domain, entityId, []);
  }

  async function resetToDefault(
    tripId: number,
    domain: EntityReminderDomain,
    entityId: number
  ): Promise<void> {
    applyLocalOverride(tripId, domain, entityId, undefined);
    const key = buildEntityReminderKey(domain, entityId);
    pendingOps.set(key, { kind: 'delete', tripId });
    await flushEntityKey(domain, entityId);
  }

  function clearAll() {
    overridesByTrip.value = {};
    loadedTrips.value = {};
    loadingTrips.value = {};
    error.value = '';
    pendingOps.clear();
  }

  return {
    overridesByTrip,
    loadedTrips,
    loadingTrips,
    error,
    loadForTrip,
    ensureLoaded,
    getOverride,
    setReminders,
    muteEntity,
    resetToDefault,
    clearAll,
  };
});
