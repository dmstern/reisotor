// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { createApp, h } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { renderToString } from 'vue/server-renderer';
import ExcursionCoverStack from './ExcursionCoverStack.vue';
import type { Excursion } from '../api/types';
import type { ExcursionStation } from '../utils/excursionStations';
import { useExcursionsStore } from '../stores/excursions';

describe('ExcursionCoverStack', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  const mockExcursion: Excursion = {
    id: 1,
    trip_id: 1,
    title: 'Wanderung',
    created_by: 1,
  } as unknown as Excursion;

  const mockStations: ExcursionStation[] = [
    { key: 'spot:10', kind: 'spot', id: 10, title: 'Start' } as ExcursionStation,
    { key: 'spot:11', kind: 'spot', id: 11, title: 'Ziel' } as ExcursionStation,
  ];

  function mountComponent(
    props: {
      excursion: Excursion;
      resolvedStations: ExcursionStation[];
      spotTourFrequency?: ReadonlyMap<number, number>;
    },
    pinia = createPinia()
  ) {
    setActivePinia(pinia);
    const app = createApp({
      render: () => h(ExcursionCoverStack, props),
    });
    app.use(pinia);
    return renderToString(app);
  }

  it('renders polaroid stack when resolved stations are present', async () => {
    const html = await mountComponent({
      excursion: mockExcursion,
      resolvedStations: mockStations,
    });
    expect(html).toContain('tour-visual-col');
    expect(html).toContain('tour-polaroid-stack');
  });

  it('renders category placeholder icon when no stations are present', async () => {
    const html = await mountComponent({
      excursion: mockExcursion,
      resolvedStations: [],
    });
    expect(html).toContain('tour-visual-col');
    expect(html).toContain('tour-placeholder');
  });

  it('places the destination station on top of the polaroid stack via spotTourFrequency prop', async () => {
    const stations: ExcursionStation[] = [
      {
        key: 'spot-10',
        kind: 'spot',
        id: 10,
        title: 'Zuhausii',
        category: 'Sonstiges',
      } as ExcursionStation,
      {
        key: 'spot-11',
        kind: 'spot',
        id: 11,
        title: 'Teufelsseemoor',
        category: 'Natur',
      } as ExcursionStation,
    ];
    const html = await mountComponent({
      excursion: { ...mockExcursion, title: 'Köpenick' },
      resolvedStations: stations,
      spotTourFrequency: new Map([
        [10, 4],
        [11, 1],
      ]),
    });

    const destinationIdx = html.indexOf('Teufelsseemoor');
    const hubIdx = html.indexOf('Zuhausii');
    expect(destinationIdx).toBeGreaterThan(-1);
    expect(hubIdx).toBeGreaterThan(destinationIdx);
  });

  it('reads spotTourFrequency from excursions store and deduplicates roundtrip tiles while keeping station count title', async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const store = useExcursionsStore(pinia);
    store.excursions = [
      { id: 1, trip_id: 1, title: 'Tour 1', spot_ids: [10, 11, 10] } as Excursion,
      { id: 2, trip_id: 1, title: 'Tour 2', spot_ids: [10, 12] } as Excursion,
    ];

    const start = {
      key: 'spot-10',
      kind: 'spot',
      id: 10,
      title: 'Zuhausii',
      category: 'Sonstiges',
    } as ExcursionStation;
    const mid = {
      key: 'spot-11',
      kind: 'spot',
      id: 11,
      title: 'Waldblick',
      category: 'Natur',
    } as ExcursionStation;

    const html = await mountComponent(
      {
        excursion: { ...mockExcursion, title: 'Tour 1' },
        resolvedStations: [start, mid, start],
      },
      pinia
    );

    expect(html).toContain('title="3 Stationen"');
    const tileMatches = html.match(/class="polaroid-tile/g) ?? [];
    expect(tileMatches).toHaveLength(2);
    expect(html.indexOf('Waldblick')).toBeLessThan(html.indexOf('Zuhausii'));
  });
});
