// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import PosterHeaderMap from './PosterHeaderMap.vue';
import PosterHeader from './PosterHeader.vue';
import type {
  PosterHeaderMap as PosterHeaderMapModel,
  PosterHeaderModel,
} from '../../utils/tripPosterTypes';

vi.mock('../../api/client', () => ({
  api: {
    get: vi.fn().mockResolvedValue({}),
    post: vi.fn().mockResolvedValue({}),
    put: vi.fn().mockResolvedValue({}),
    delete: vi.fn().mockResolvedValue({}),
  },
}));

describe('PosterHeaderMap & PosterHeader', () => {
  let pinia: ReturnType<typeof createPinia>;

  beforeEach(() => {
    pinia = createPinia();
    setActivePinia(pinia);
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  function mountComponent(renderFn: () => ReturnType<typeof h>) {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const app = createApp({ render: renderFn });
    app.use(pinia);
    app.mount(container);
    return {
      container,
      cleanUp: () => {
        app.unmount();
        container.remove();
        document.body.innerHTML = '';
      },
    };
  }

  const sampleMap: PosterHeaderMapModel = {
    viewBox: '0 0 360 220',
    width: 360,
    height: 220,
    pins: [
      {
        id: 'spot-1',
        spotId: 1,
        title: 'Hotel Alfama',
        x: 120,
        y: 110,
        kind: 'basecamp',
        category: 'Unterkunft',
        clusterCount: 1,
      },
      {
        id: 'spot-2',
        spotId: 2,
        title: 'Castelo',
        x: 240,
        y: 90,
        kind: 'spot',
        category: 'Sehenswürdigkeit',
        clusterCount: 3,
      },
      {
        id: 'trip-center',
        spotId: null,
        title: 'Lissabon',
        x: 180,
        y: 140,
        kind: 'trip-center',
        category: null,
        clusterCount: 1,
      },
    ],
    segments: [
      { path: 'M 120 110 L 240 90', kind: 'route', role: null, transportType: 'Zu Fuß' },
      { path: 'M 120 110 Q 180 60 240 90', kind: 'arc', role: 'onward', transportType: 'Zug' },
      { path: 'M 100 120 L 150 130', kind: 'track', role: null, transportType: null },
    ],
    edgeArrows: [
      {
        kind: 'arrival',
        label: 'Zürich',
        transportType: 'Flug',
        path: 'M 12 40 Q 60 60 120 110',
        edgeX: 12,
        edgeY: 40,
        targetX: 120,
        targetY: 110,
      },
      {
        kind: 'departure',
        label: 'Basel',
        transportType: 'Flug',
        path: 'M 240 90 Q 300 70 348 40',
        edgeX: 348,
        edgeY: 40,
        targetX: 240,
        targetY: 90,
      },
    ],
  };

  it('renders SVG viewBox, segments, pins, cluster badge, edge arrows, and legend', async () => {
    const { container, cleanUp } = mountComponent(() => h(PosterHeaderMap, { map: sampleMap }));
    await nextTick();

    const svg = container.querySelector('svg.poster-header-map-svg');
    expect(svg).not.toBeNull();
    expect(svg?.getAttribute('role')).toBe('group');
    expect(svg?.getAttribute('viewBox')).toBe('0 0 360 220');

    expect(container.querySelectorAll('.map-segment').length).toBe(3);
    expect(container.querySelectorAll('.map-pin').length).toBe(3);
    expect(container.querySelector('.map-pin-cluster-text')?.textContent?.trim()).toBe('+2');
    expect(container.querySelectorAll('.map-edge-arrow').length).toBe(2);
    expect(container.textContent).toContain('Anreise: Zürich');
    expect(container.textContent).toContain('Abreise: Basel');
    expect(container.textContent).toContain('Basislager');
    expect(container.textContent).toContain('Orte');
    expect(container.textContent).toContain('Route');
    expect(container.textContent).toContain('GPS-Track');

    cleanUp();
  });

  it('emits select-spot on click, Enter, and Space for interactive pins only', async () => {
    const selected: number[] = [];
    const { container, cleanUp } = mountComponent(() =>
      h(PosterHeaderMap, {
        map: sampleMap,
        interactive: true,
        onSelectSpot: (id: number) => selected.push(id),
      })
    );
    await nextTick();

    const interactivePins = container.querySelectorAll('.map-pin.is-interactive');
    expect(interactivePins.length).toBe(2);

    interactivePins[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    interactivePins[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    interactivePins[1].dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));

    expect(selected).toEqual([1, 2, 2]);
    cleanUp();
  });

  it('does not emit select-spot when interactive is false', async () => {
    const selected: number[] = [];
    const { container, cleanUp } = mountComponent(() =>
      h(PosterHeaderMap, {
        map: sampleMap,
        interactive: false,
        onSelectSpot: (id: number) => selected.push(id),
      })
    );
    await nextTick();

    expect(container.querySelector('svg.poster-header-map-svg')?.getAttribute('role')).toBe('img');
    expect(container.querySelectorAll('.map-pin.is-interactive').length).toBe(0);
    container.querySelector('.map-pin')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(selected).toEqual([]);
    cleanUp();
  });

  it('renders PosterHeader title, destination, date range, non-zero stats, and actions slot', async () => {
    const header: PosterHeaderModel = {
      title: 'Lissabon Frühling',
      destination: 'Lissabon',
      countryCode: 'PT',
      countryName: 'Portugal',
      startDate: '2026-05-01',
      endDate: '2026-05-05',
      stats: {
        daysCount: 5,
        activeDaysCount: 4,
        placesCount: 8,
        photosCount: 12,
        toursCount: 2,
        tracksCount: 0,
        totalDistanceMeters: 14200,
      },
      schematicMap: sampleMap,
    };

    const { container, cleanUp } = mountComponent(() =>
      h(
        PosterHeader,
        { header },
        { actions: () => h('button', { type: 'button', class: 'slot-action' }, 'Vollbild') }
      )
    );
    await nextTick();

    expect(container.querySelector('.poster-title')?.textContent?.trim()).toBe('Lissabon Frühling');
    expect(container.textContent).toContain('Lissabon, Portugal');
    expect(container.textContent).toContain('5 Tage');
    expect(container.textContent).toContain('8 Orte');
    expect(container.textContent).toContain('12 Fotos');
    expect(container.textContent).toContain('2 Touren');
    expect(container.textContent).not.toContain('Tracks');
    expect(container.textContent).toContain('14,2 km');
    expect(container.querySelector('.slot-action')?.textContent).toBe('Vollbild');
    expect(container.querySelector('svg.poster-header-map-svg')).not.toBeNull();

    cleanUp();
  });
});
