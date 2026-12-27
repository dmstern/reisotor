// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createApp, defineComponent, h, nextTick, ref } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import type { PlaceSearchResult } from './usePlaceSearch';

(globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
};

interface MockMarker {
  options?: { title?: string; interactive?: boolean; zIndexOffset?: number };
  setLatLng: ReturnType<typeof vi.fn>;
  addTo: ReturnType<typeof vi.fn>;
  remove: ReturnType<typeof vi.fn>;
  getLatLng: ReturnType<typeof vi.fn>;
  bindTooltip: ReturnType<typeof vi.fn>;
  on: ReturnType<typeof vi.fn>;
  dragging: { enable: ReturnType<typeof vi.fn>; disable: ReturnType<typeof vi.fn> };
  triggerClick?: (event?: unknown) => void;
}

let mockMapInstance: {
  setView: ReturnType<typeof vi.fn>;
  fitBounds: ReturnType<typeof vi.fn>;
  project: ReturnType<typeof vi.fn>;
  unproject: ReturnType<typeof vi.fn>;
  attributionControl: { setPrefix: ReturnType<typeof vi.fn> };
  on: ReturnType<typeof vi.fn>;
  remove: ReturnType<typeof vi.fn>;
  invalidateSize: ReturnType<typeof vi.fn>;
  getZoom: ReturnType<typeof vi.fn>;
  getCenter: ReturnType<typeof vi.fn>;
  getSize: ReturnType<typeof vi.fn>;
  dragging: { enable: ReturnType<typeof vi.fn>; disable: ReturnType<typeof vi.fn> };
  touchZoom: { enable: ReturnType<typeof vi.fn>; disable: ReturnType<typeof vi.fn> };
  doubleClickZoom: { enable: ReturnType<typeof vi.fn>; disable: ReturnType<typeof vi.fn> };
  scrollWheelZoom: { enable: ReturnType<typeof vi.fn>; disable: ReturnType<typeof vi.fn> };
} | null = null;

const createdMarkers: MockMarker[] = [];
const createdLayerGroups: {
  addTo: ReturnType<typeof vi.fn>;
  clearLayers: ReturnType<typeof vi.fn>;
}[] = [];
const { domStopPropagationMock } = vi.hoisted(() => ({
  domStopPropagationMock: vi.fn(),
}));

vi.mock('leaflet', () => {
  return {
    default: {
      map: vi.fn(() => {
        mockMapInstance = {
          setView: vi.fn().mockReturnThis(),
          fitBounds: vi.fn().mockReturnThis(),
          project: vi.fn((latlng: [number, number] | { lat: number; lng: number }) => {
            const lat = Array.isArray(latlng) ? latlng[0] : latlng.lat;
            const lng = Array.isArray(latlng) ? latlng[1] : latlng.lng;
            return {
              x: lng * 1000,
              y: lat * 1000,
              add: vi.fn((offset: [number, number]) => ({
                x: lng * 1000 + offset[0],
                y: lat * 1000 + offset[1],
              })),
            };
          }),
          unproject: vi.fn((pt: { x: number; y: number }) => ({
            lat: pt.y / 1000,
            lng: pt.x / 1000,
          })),
          attributionControl: { setPrefix: vi.fn() },
          on: vi.fn(),
          remove: vi.fn(),
          invalidateSize: vi.fn(),
          getZoom: vi.fn().mockReturnValue(15),
          getCenter: vi.fn().mockReturnValue({ lat: 48.5, lng: 10 }),
          getSize: vi.fn().mockReturnValue({ x: 800, y: 440 }),
          dragging: { enable: vi.fn(), disable: vi.fn() },
          touchZoom: { enable: vi.fn(), disable: vi.fn() },
          doubleClickZoom: { enable: vi.fn(), disable: vi.fn() },
          scrollWheelZoom: { enable: vi.fn(), disable: vi.fn() },
        };
        return mockMapInstance;
      }),
      tileLayer: vi.fn(() => ({ addTo: vi.fn().mockReturnThis() })),
      latLngBounds: vi.fn((coords: [number, number][]) => ({ coords })),
      DomEvent: {
        stopPropagation: domStopPropagationMock,
      },
      marker: vi.fn((coords: [number, number], opts?: MockMarker['options']) => {
        const handlers = new Map<string, (e?: unknown) => void>();
        const instance: MockMarker = {
          options: opts,
          setLatLng: vi.fn().mockReturnThis(),
          addTo: vi.fn().mockReturnThis(),
          remove: vi.fn(),
          getLatLng: vi.fn().mockReturnValue({ lat: coords[0], lng: coords[1] }),
          bindTooltip: vi.fn().mockReturnThis(),
          on: vi.fn((event: string, handler: (e?: unknown) => void) => {
            handlers.set(event, handler);
          }),
          dragging: { enable: vi.fn(), disable: vi.fn() },
          triggerClick: (event?: unknown) => handlers.get('click')?.(event),
        };
        createdMarkers.push(instance);
        return instance;
      }),
      layerGroup: vi.fn(() => {
        const group = {
          addTo: vi.fn().mockReturnThis(),
          clearLayers: vi.fn(),
        };
        createdLayerGroups.push(group);
        return group;
      }),
      divIcon: vi.fn((opts?: unknown) => opts ?? {}),
    },
  };
});

import {
  useLocationPickerMap,
  FALLBACK_CENTER,
  FALLBACK_ZOOM,
  OWN_LOCATION_ICON,
} from './useLocationPickerMap';

describe('useLocationPickerMap', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    createdMarkers.length = 0;
    createdLayerGroups.length = 0;
    mockMapInstance = null;
    domStopPropagationMock.mockClear();
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });
  it('exports correct fallback constants and icon def', () => {
    expect(FALLBACK_CENTER).toEqual({ lat: 48.5, lng: 10 });
    expect(FALLBACK_ZOOM).toBe(4);
    expect(OWN_LOCATION_ICON.id).toBe('compass');
  });

  it('initializes with default locatingSelf and locateError flags', () => {
    const mapEl = ref<HTMLDivElement | null>(null);
    const polaroidCardEl = ref<HTMLDivElement | null>(null);
    const modelValue = ref(null);
    const isDetailsVisible = ref(false);
    const hasMediaSlot = ref(false);
    const onManualCoordsSet = vi.fn();

    const map = useLocationPickerMap({
      mapEl,
      polaroidCardEl,
      modelValue,
      isDetailsVisible,
      hasMediaSlot,
      onManualCoordsSet,
    });

    expect(map.locatingSelf.value).toBe(false);
    expect(map.locateError.value).toBe(false);
    expect(map.isMobileMapExpanded.value).toBe(false);
  });

  it('toggles isMobileMapExpanded when toggleMobileMapExpanded is called', () => {
    const mapEl = ref<HTMLDivElement | null>(null);
    const polaroidCardEl = ref<HTMLDivElement | null>(null);
    const modelValue = ref(null);
    const isDetailsVisible = ref(true);
    const hasMediaSlot = ref(false);
    const onManualCoordsSet = vi.fn();

    const map = useLocationPickerMap({
      mapEl,
      polaroidCardEl,
      modelValue,
      isDetailsVisible,
      hasMediaSlot,
      onManualCoordsSet,
    });

    expect(map.isMobileMapExpanded.value).toBe(false);
    map.toggleMobileMapExpanded();
    expect(map.isMobileMapExpanded.value).toBe(true);
    map.toggleMobileMapExpanded();
    expect(map.isMobileMapExpanded.value).toBe(false);
  });

  it('resets isMobileMapExpanded to false when isDetailsVisible becomes false', async () => {
    const mapEl = ref<HTMLDivElement | null>(null);
    const polaroidCardEl = ref<HTMLDivElement | null>(null);
    const modelValue = ref(null);
    const isDetailsVisible = ref(true);
    const hasMediaSlot = ref(false);
    const onManualCoordsSet = vi.fn();

    const map = useLocationPickerMap({
      mapEl,
      polaroidCardEl,
      modelValue,
      isDetailsVisible,
      hasMediaSlot,
      onManualCoordsSet,
    });

    map.toggleMobileMapExpanded();
    expect(map.isMobileMapExpanded.value).toBe(true);

    isDetailsVisible.value = false;
    await vi.waitFor(() => {
      expect(map.isMobileMapExpanded.value).toBe(false);
    });
  });

  it('renders numbered candidate pins with tooltips, handles click with stopPropagation, and clears on empty list', async () => {
    const candidates = ref<PlaceSearchResult[]>([
      {
        id: 'c1',
        name: 'Pergamonmuseum',
        formatted_address: 'Berlin',
        category: 'Museum',
        lat: 52.5212,
        lng: 13.3969,
      },
      {
        id: 'c2',
        name: 'Bode-Museum',
        formatted_address: 'Berlin',
        lat: 52.5219,
        lng: 13.3947,
      },
    ]);
    const onSelectCandidate = vi.fn();
    let api!: ReturnType<typeof useLocationPickerMap>;

    const Host = defineComponent({
      setup() {
        const mapEl = ref<HTMLDivElement | null>(null);
        const polaroidCardEl = ref<HTMLDivElement | null>(null);
        const modelValue = ref(null);
        const isDetailsVisible = ref(false);
        const hasMediaSlot = ref(false);
        api = useLocationPickerMap({
          mapEl,
          polaroidCardEl,
          modelValue,
          previewCandidates: candidates,
          isDetailsVisible,
          hasMediaSlot,
          onManualCoordsSet: vi.fn(),
          onSelectCandidate,
        });
        return () => h('div', { ref: mapEl });
      },
    });

    const container = document.createElement('div');
    document.body.appendChild(container);
    const app = createApp(Host);
    app.mount(container);

    await nextTick();
    await nextTick();

    expect(createdMarkers).toHaveLength(2);
    expect(createdMarkers[0].options?.interactive).toBe(true);
    expect(createdMarkers[0].options?.title).toBe('Pergamonmuseum · Museum');
    expect(createdMarkers[0].bindTooltip).toHaveBeenCalledWith(
      'Pergamonmuseum · Museum',
      expect.objectContaining({ className: 'map-marker-tooltip location-candidate-tooltip' })
    );
    expect(createdMarkers[1].bindTooltip).toHaveBeenCalledWith(
      'Bode-Museum',
      expect.objectContaining({ className: 'map-marker-tooltip location-candidate-tooltip' })
    );

    const fakeClickEvent = { originalEvent: {} };
    createdMarkers[0].triggerClick?.(fakeClickEvent);
    expect(domStopPropagationMock).toHaveBeenCalledWith(fakeClickEvent);
    expect(onSelectCandidate).toHaveBeenCalledWith(candidates.value[0]);

    candidates.value = [];
    await nextTick();
    expect(createdLayerGroups[0].clearLayers).toHaveBeenCalled();
    expect(api.fitCandidates).toBeTypeOf('function');

    app.unmount();
  });

  it('fits candidate bounds with desktop Polaroid and search bar offsets, and centers single candidate', async () => {
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 1024,
    });

    const candidates = ref<PlaceSearchResult[]>([
      { name: 'Museum 1', formatted_address: 'Berlin', lat: 52.52, lng: 13.39 },
      { name: 'Museum 2', formatted_address: 'Berlin', lat: 52.51, lng: 13.41 },
    ]);
    let api!: ReturnType<typeof useLocationPickerMap>;

    const Host = defineComponent({
      setup() {
        const mapEl = ref<HTMLDivElement | null>(null);
        const polaroidCardEl = ref<HTMLDivElement | null>(null);
        const searchBarEl = ref<HTMLElement | null>(null);
        const modelValue = ref(null);
        const isDetailsVisible = ref(true);
        const hasMediaSlot = ref(false);
        api = useLocationPickerMap({
          mapEl,
          polaroidCardEl,
          searchBarEl,
          modelValue,
          previewCandidates: candidates,
          isDetailsVisible,
          hasMediaSlot,
          onManualCoordsSet: vi.fn(),
        });
        return () => h('div', { ref: mapEl });
      },
    });

    const container = document.createElement('div');
    document.body.appendChild(container);
    const app = createApp(Host);
    app.mount(container);

    await nextTick();
    await nextTick();

    api.fitCandidates(candidates.value);
    expect(mockMapInstance?.fitBounds).toHaveBeenCalledWith(
      expect.objectContaining({
        coords: [
          [52.52, 13.39],
          [52.51, 13.41],
        ],
      }),
      expect.objectContaining({
        paddingTopLeft: [300, 96],
        paddingBottomRight: [28, 48],
        maxZoom: 15,
      })
    );

    api.fitCandidates([candidates.value[0]]);
    expect(mockMapInstance?.setView).toHaveBeenCalled();

    app.unmount();
  });

  it('prioritizes previewCandidates over modelValue when toggling mobile map expansion', async () => {
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 375,
    });

    const candidates = ref<PlaceSearchResult[]>([
      { name: 'Museum 1', formatted_address: 'Berlin', lat: 52.52, lng: 13.39 },
      { name: 'Museum 2', formatted_address: 'Berlin', lat: 52.51, lng: 13.41 },
    ]);
    let api!: ReturnType<typeof useLocationPickerMap>;

    const Host = defineComponent({
      setup() {
        const mapEl = ref<HTMLDivElement | null>(null);
        const polaroidCardEl = ref<HTMLDivElement | null>(null);
        const modelValue = ref({ lat: 48.1351, lng: 11.582 });
        const isDetailsVisible = ref(true);
        const hasMediaSlot = ref(false);
        api = useLocationPickerMap({
          mapEl,
          polaroidCardEl,
          modelValue,
          previewCandidates: candidates,
          isDetailsVisible,
          hasMediaSlot,
          onManualCoordsSet: vi.fn(),
        });
        return () => h('div', { ref: mapEl });
      },
    });

    const container = document.createElement('div');
    document.body.appendChild(container);
    const app = createApp(Host);
    app.mount(container);

    await nextTick();
    await nextTick();

    mockMapInstance?.fitBounds.mockClear();
    mockMapInstance?.setView.mockClear();

    api.toggleMobileMapExpanded();
    await nextTick();

    expect(mockMapInstance?.fitBounds).toHaveBeenCalledWith(
      expect.objectContaining({
        coords: [
          [52.52, 13.39],
          [52.51, 13.41],
        ],
      }),
      expect.any(Object)
    );
    expect(mockMapInstance?.setView).not.toHaveBeenCalled();

    app.unmount();
  });

  it('disables scrollWheelZoom on desktop by default and enables it when expanded', async () => {
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 1024,
    });

    let api!: ReturnType<typeof useLocationPickerMap>;

    const Host = defineComponent({
      setup() {
        const mapEl = ref<HTMLDivElement | null>(null);
        const polaroidCardEl = ref<HTMLDivElement | null>(null);
        const modelValue = ref({ lat: 48.1351, lng: 11.582 });
        const isDetailsVisible = ref(true);
        const hasMediaSlot = ref(false);
        api = useLocationPickerMap({
          mapEl,
          polaroidCardEl,
          modelValue,
          isDetailsVisible,
          hasMediaSlot,
          onManualCoordsSet: vi.fn(),
        });
        return () => h('div', { ref: mapEl });
      },
    });

    const container = document.createElement('div');
    document.body.appendChild(container);
    const app = createApp(Host);
    app.mount(container);

    await nextTick();
    await nextTick();

    const leafletModule = await import('leaflet');
    expect(leafletModule.default.map).toHaveBeenLastCalledWith(
      expect.any(HTMLElement),
      expect.objectContaining({
        shiftKeyRotate: false,
        scrollWheelZoom: false,
      })
    );
    expect(mockMapInstance?.scrollWheelZoom.disable).toHaveBeenCalled();
    expect(mockMapInstance?.dragging.enable).toHaveBeenCalled();

    mockMapInstance?.scrollWheelZoom.enable.mockClear();
    mockMapInstance?.scrollWheelZoom.disable.mockClear();

    api.toggleMobileMapExpanded();
    await nextTick();

    expect(mockMapInstance?.scrollWheelZoom.enable).toHaveBeenCalled();

    api.toggleMobileMapExpanded();
    await nextTick();

    expect(mockMapInstance?.scrollWheelZoom.disable).toHaveBeenCalled();

    app.unmount();
  });
});
