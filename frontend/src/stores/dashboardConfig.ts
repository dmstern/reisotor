import { defineStore } from 'pinia';
import { ref, watch } from 'vue';
import { DASHBOARD_TILES } from '../utils/dashboardTiles';

const STORAGE_KEY = 'reisotor-dashboard-config';
const WEATHER_WIDTH_STORAGE_KEY = 'reisotor-dashboard-weather-width';
const WEATHER_VISIBLE_STORAGE_KEY = 'reisotor-dashboard-weather-visible';

export type DashboardWeatherWidth = 'auto' | 'compact' | 'wide';

export const DEFAULT_WEATHER_WIDTH: DashboardWeatherWidth = 'auto';

export const DASHBOARD_WEATHER_WIDTH_OPTIONS: ReadonlyArray<{
  value: DashboardWeatherWidth;
  label: string;
}> = [
  { value: 'auto', label: 'Auto' },
  { value: 'compact', label: '50 %' },
  { value: 'wide', label: '100 %' },
];

export interface DashboardConfigEntry {
  key: string;
  visible: boolean;
}

export function sanitizeDashboardWeatherWidth(value: unknown): DashboardWeatherWidth {
  if (value === 'auto' || value === 'compact' || value === 'wide') {
    return value;
  }

  return DEFAULT_WEATHER_WIDTH;
}

function safeStorageGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeStorageSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // ignore storage quota / privacy mode errors
  }
}

function defaultEntries(): DashboardConfigEntry[] {
  return DASHBOARD_TILES.map((tile) => ({ key: tile.key, visible: true }));
}

function loadEntries(): DashboardConfigEntry[] {
  const stored = safeStorageGet(STORAGE_KEY);
  let parsed: DashboardConfigEntry[] = [];

  if (stored) {
    try {
      parsed = JSON.parse(stored);
    } catch {
      parsed = [];
    }
  }

  // Nur bekannte Keys aus dem gespeicherten Zustand übernehmen (Reihenfolge + Sichtbarkeit); Keys,
  // die es beim letzten Speichern noch nicht gab (z. B. eine künftig neu hinzugekommene Kachel),
  // werden sichtbar ans Ende angehängt - sonst würden neue Kacheln für bestehende Nutzer:innen
  // sofort unsichtbar bleiben, ohne dass sie das je bewusst ausgeblendet hätten. 1:1 dieselbe
  // Reconciliation-Logik wie stores/navConfig.ts.
  const known = new Set(DASHBOARD_TILES.map((tile) => tile.key));
  const validExisting = parsed.filter((e) => known.has(e.key));
  const existingKeys = new Set(validExisting.map((e) => e.key));
  const missing = DASHBOARD_TILES.filter((tile) => !existingKeys.has(tile.key)).map((tile) => ({
    key: tile.key,
    visible: true,
  }));
  return [...validExisting, ...missing];
}

function loadWeatherWidth(): DashboardWeatherWidth {
  return sanitizeDashboardWeatherWidth(safeStorageGet(WEATHER_WIDTH_STORAGE_KEY));
}

function loadWeatherVisible(): boolean {
  const stored = safeStorageGet(WEATHER_VISIBLE_STORAGE_KEY);
  return stored === null ? true : stored !== 'false';
}

export function sanitizeDashboardEntries(parsed: DashboardConfigEntry[]): DashboardConfigEntry[] {
  const known = new Set(DASHBOARD_TILES.map((tile) => tile.key));
  const validExisting = parsed.filter((e) => known.has(e.key) && typeof e.visible === 'boolean');
  const existingKeys = new Set(validExisting.map((e) => e.key));
  const missing = DASHBOARD_TILES.filter((tile) => !existingKeys.has(tile.key)).map((tile) => ({
    key: tile.key,
    visible: true,
  }));
  return [...validExisting, ...missing];
}

// Account-Einstellung (Issue #324): Persistiert über /users/me/app-settings.
export const useDashboardConfigStore = defineStore('dashboardConfig', () => {
  const entries = ref<DashboardConfigEntry[]>(loadEntries());
  const weatherWidth = ref<DashboardWeatherWidth>(loadWeatherWidth());
  const weatherVisible = ref<boolean>(loadWeatherVisible());

  watch(entries, (value) => safeStorageSet(STORAGE_KEY, JSON.stringify(value)), {
    deep: true,
  });

  watch(weatherWidth, (value) => safeStorageSet(WEATHER_WIDTH_STORAGE_KEY, value));

  watch(weatherVisible, (value) => safeStorageSet(WEATHER_VISIBLE_STORAGE_KEY, String(value)));

  function moveUp(key: string) {
    const idx = entries.value.findIndex((e) => e.key === key);

    if (idx <= 0) {
      return;
    }

    const copy = [...entries.value];
    [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
    entries.value = copy;
  }

  function moveDown(key: string) {
    const idx = entries.value.findIndex((e) => e.key === key);

    if (idx === -1 || idx >= entries.value.length - 1) {
      return;
    }

    const copy = [...entries.value];
    [copy[idx], copy[idx + 1]] = [copy[idx + 1], copy[idx]];
    entries.value = copy;
  }

  function moveTo(fromIndex: number, toIndex: number) {
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= entries.value.length ||
      toIndex >= entries.value.length
    ) {
      return;
    }

    const copy = [...entries.value];
    const [moved] = copy.splice(fromIndex, 1);
    copy.splice(toIndex, 0, moved);
    entries.value = copy;
  }

  function moveKeyToKey(fromKey: string, toKey: string) {
    if (fromKey === toKey) {
      return;
    }

    const fromIndex = entries.value.findIndex((e) => e.key === fromKey);
    const toIndex = entries.value.findIndex((e) => e.key === toKey);

    if (fromIndex === -1 || toIndex === -1) {
      return;
    }

    moveTo(fromIndex, toIndex);
  }

  function moveVisibleKeyBy(key: string, delta: -1 | 1): boolean {
    const visibleKeys = entries.value.filter((e) => e.visible).map((e) => e.key);
    const visibleIndex = visibleKeys.indexOf(key);

    if (visibleIndex === -1) {
      return false;
    }

    const targetVisibleIndex = visibleIndex + delta;

    if (targetVisibleIndex < 0 || targetVisibleIndex >= visibleKeys.length) {
      return false;
    }

    moveKeyToKey(key, visibleKeys[targetVisibleIndex]);
    return true;
  }

  function moveVisibleKeyToEdge(key: string, edge: 'start' | 'end'): boolean {
    const visibleKeys = entries.value.filter((e) => e.visible).map((e) => e.key);
    const visibleIndex = visibleKeys.indexOf(key);

    if (visibleIndex === -1 || visibleKeys.length < 2) {
      return false;
    }

    const targetKey = edge === 'start' ? visibleKeys[0] : visibleKeys[visibleKeys.length - 1];

    if (targetKey === key) {
      return false;
    }

    moveKeyToKey(key, targetKey);
    return true;
  }

  function setVisible(key: string, visible: boolean) {
    const entry = entries.value.find((e) => e.key === key);

    if (entry) {
      entry.visible = visible;
    }
  }

  function setWeatherWidth(width: DashboardWeatherWidth) {
    weatherWidth.value = sanitizeDashboardWeatherWidth(width);
  }

  function setWeatherVisible(visible: boolean) {
    weatherVisible.value = visible;
  }

  function reset() {
    entries.value = defaultEntries();
    weatherWidth.value = DEFAULT_WEATHER_WIDTH;
    weatherVisible.value = true;
  }

  return {
    entries,
    weatherWidth,
    weatherVisible,
    moveUp,
    moveDown,
    moveTo,
    moveKeyToKey,
    moveVisibleKeyBy,
    moveVisibleKeyToEdge,
    setVisible,
    setWeatherWidth,
    setWeatherVisible,
    reset,
  };
});
