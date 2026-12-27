// @vitest-environment jsdom
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import {
  useUiSettingsStore,
  getPresetGlassValues,
  computeGlassCssValues,
  applyGlassStyle,
} from './uiSettings';
import { api } from '../api/client';

vi.mock('../api/client', () => ({
  api: {
    get: vi.fn(),
    put: vi.fn().mockReturnValue(Promise.resolve({})),
  },
}));

describe('uiSettings glass effect', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.style.removeProperty('--glass-opacity');
    document.documentElement.style.removeProperty('--glass-blur');
    document.documentElement.style.removeProperty('--backdrop-blur-md');
    setActivePinia(createPinia());
    vi.clearAllMocks();
    vi.mocked(api.put).mockReturnValue(Promise.resolve({}));
  });

  it('provides correct glass preset values', () => {
    expect(getPresetGlassValues('glass')).toEqual({ opacity: 42, blur: 6 });
    expect(getPresetGlassValues('frosted')).toEqual({ opacity: 80, blur: 24 });
    expect(getPresetGlassValues('opaque')).toEqual({ opacity: 100, blur: 0 });
  });

  it('computes glass css values properly for presets', () => {
    expect(computeGlassCssValues('glass')).toEqual({ opacity: 0.42, blur: 6 });
    expect(computeGlassCssValues('frosted')).toEqual({ opacity: 0.8, blur: 24 });
    expect(computeGlassCssValues('opaque')).toEqual({ opacity: 1, blur: 0 });
  });

  it('defaults to glass style', () => {
    const store = useUiSettingsStore();
    expect(store.glassStyle).toBe('glass');
  });

  it('applies CSS properties to document root', () => {
    applyGlassStyle('glass');
    expect(document.documentElement.style.getPropertyValue('--glass-opacity')).toBe('0.42');
    expect(document.documentElement.style.getPropertyValue('--glass-blur')).toBe('6px');
    expect(document.documentElement.style.getPropertyValue('--backdrop-blur-md')).toBe('');

    applyGlassStyle('frosted');
    expect(document.documentElement.style.getPropertyValue('--glass-opacity')).toBe('0.80');
    expect(document.documentElement.style.getPropertyValue('--glass-blur')).toBe('24px');
    expect(document.documentElement.style.getPropertyValue('--backdrop-blur-md')).toBe('');

    applyGlassStyle('opaque');
    expect(document.documentElement.style.getPropertyValue('--glass-opacity')).toBe('1.00');
    expect(document.documentElement.style.getPropertyValue('--glass-blur')).toBe('0px');
    expect(document.documentElement.style.getPropertyValue('--backdrop-blur-md')).toBe('none');

    applyGlassStyle('glass');
    expect(document.documentElement.style.getPropertyValue('--backdrop-blur-md')).toBe('');
  });

  it('persists preset changes to localStorage and calls API', async () => {
    const store = useUiSettingsStore();
    store.glassStyle = 'frosted';
    await nextTick();

    expect(localStorage.getItem('reisotor-glass-style')).toBe('frosted');
    expect(api.put).toHaveBeenCalled();
  });

  it('falls back to glass when legacy custom value is stored in localStorage or server', async () => {
    localStorage.setItem('reisotor-glass-style', 'custom');
    const store = useUiSettingsStore();
    expect(store.glassStyle).toBe('glass');

    store.glassStyle = 'opaque';
    await nextTick();

    vi.mocked(api.get).mockResolvedValueOnce({
      glassStyle: 'custom' as never,
    });

    await store.load(true);
    expect(store.glassStyle).toBe('glass');
  });
});
