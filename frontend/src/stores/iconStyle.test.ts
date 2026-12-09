import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useIconStyleStore } from './iconStyle';

const apiGet = vi.fn();
const apiPut = vi.fn();
// #105: Icon-Einstellungen sind seit diesem Issue eine Account-Einstellung (persistiert über
// /users/me/icon-settings, siehe backend/src/routes/users.ts) statt localStorage - die api.get/put-
// Aufrufe werden hier gemockt statt eines echten Netzwerk-/Backend-Zugriffs. vi.mock() wird von
// Vitest vor die obigen Imports gehoisted, der Store bekommt also von Anfang an das Mock.
vi.mock('../api/client', () => ({
  api: {
    get: (...args: unknown[]) => apiGet(...args),
    put: (...args: unknown[]) => apiPut(...args),
  },
}));

describe('useIconStyleStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    apiGet.mockReset();
    apiPut.mockReset();
    apiPut.mockResolvedValue({});
  });

  it('defaults to icons everywhere with monochrome navigation/categories and colored weather before load() resolves', () => {
    const store = useIconStyleStore();
    expect(store.groups.navigation).toBe('icons');
    expect(store.groups.categories).toBe('icons');
    expect(store.groups.weather).toBe('icons');
    expect(store.navColored).toBe(false);
    expect(store.colorizeWeather).toBe(true);
    expect(store.colorizeCategories).toBe(false);
    expect(store.isDefault).toBe(true);
  });

  // #168: 'formFields'/'actions' sind nicht mehr konfigurierbar - styleForGroup
  // muss dort IMMER SVG liefern, unabhängig von jedem gespeicherten Wert.
  it('forces SVG icons for the non-configurable formFields/actions groups', async () => {
    apiGet.mockResolvedValue({});
    const store = useIconStyleStore();
    await store.load();
    expect(store.styleForGroup('formFields')).toBe('icons');
    expect(store.styleForGroup('actions')).toBe('icons');
  });

  it('falls back to the default per group when a stored value is not a valid option', async () => {
    apiGet.mockResolvedValue({
      groups: { navigation: 'garbage', categories: 'emoji' },
    });
    const store = useIconStyleStore();
    await store.load();
    expect(store.groups.navigation).toBe('icons');
    expect(store.groups.categories).toBe('emoji');
    expect(store.groups.weather).toBe('icons');
  });

  it('applies stored group overrides from the backend on load()', async () => {
    apiGet.mockResolvedValue({
      groups: { navigation: 'emoji' },
      navColored: true,
    });
    const store = useIconStyleStore();
    await store.load();
    expect(store.groups.navigation).toBe('emoji');
    expect(store.groups.categories).toBe('icons');
    expect(store.navColored).toBe(true);
    expect(store.isDefault).toBe(false);
  });

  it('load() only fetches once, even when called again', async () => {
    apiGet.mockResolvedValue({});
    const store = useIconStyleStore();
    await store.load();
    await store.load();
    expect(apiGet).toHaveBeenCalledTimes(1);
  });

  it('persists per-group style overrides to the backend', () => {
    const store = useIconStyleStore();
    store.setGroupOverride('categories', 'icons');
    expect(apiPut).toHaveBeenLastCalledWith(
      '/users/me/icon-settings',
      expect.objectContaining({
        settings: expect.objectContaining({
          groups: expect.objectContaining({ categories: 'icons' }),
        }),
      })
    );
  });

  it('setAllGroups sets every group to the same value at once', () => {
    const store = useIconStyleStore();
    store.setAllGroups('emoji');
    expect(Object.values(store.groups).every((v) => v === 'emoji')).toBe(true);
    store.setAllGroups('icons');
    expect(Object.values(store.groups).every((v) => v === 'icons')).toBe(true);
  });

  it('resetToDefaults restores the shipped defaults after changes', () => {
    const store = useIconStyleStore();
    store.setAllGroups('emoji');
    store.navColored = true;
    store.colorizeWeather = false;
    store.colorizeCategories = true;
    expect(store.isDefault).toBe(false);

    store.resetToDefaults();

    expect(store.groups.categories).toBe('icons');
    expect(store.groups.navigation).toBe('icons');
    expect(store.groups.weather).toBe('icons');
    expect(store.navColored).toBe(false);
    expect(store.colorizeWeather).toBe(true);
    expect(store.colorizeCategories).toBe(false);
    expect(store.isDefault).toBe(true);
  });

  it('clearOnLogout resets state and allows the next login to load() again', async () => {
    apiGet.mockResolvedValue({ groups: { navigation: 'emoji' } });
    const store = useIconStyleStore();
    await store.load();
    expect(store.groups.navigation).toBe('emoji');

    store.clearOnLogout();
    expect(store.groups.navigation).toBe('icons');

    apiGet.mockResolvedValue({ groups: { navigation: 'emoji' } });
    await store.load();
    expect(apiGet).toHaveBeenCalledTimes(2);
    expect(store.groups.navigation).toBe('emoji');
  });
});
