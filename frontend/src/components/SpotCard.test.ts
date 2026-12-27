// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { renderToString } from 'vue/server-renderer';
import SpotCard from './SpotCard.vue';
import type { Spot } from '../api/types';
import { api } from '../api/client';

import type { CommentItem } from './Comments.vue';

describe('SpotCard', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const mockSpot: Spot = {
    id: 42,
    trip_id: 1,
    title: 'Schloss Sanssouci',
    category: 'Sehenswürdigkeit',
    lat: 52.4042,
    lng: 13.0385,
    image_url: null,
    address: 'Maulbeerallee, 14469 Potsdam',
    note: 'Historisches Schloss von Friedrich dem Großen',
    note_format: 'text',
    created_by: 1,
    is_home: 0,
  } as Spot;

  function mountComponent(props: {
    spot: Spot;
    likeCount: number;
    liked: boolean;
    comments: CommentItem[];
    layoverMinutes?: number | null;
    iconOnlyCategory?: boolean;
    accommodationDistance?: any;
    layout?: 'cards' | 'list';
  }) {
    const app = createApp({
      render: () => h(SpotCard, props),
    });
    app.use(createPinia());
    return renderToString(app);
  }

  it('renders polaroid preview with category badge, clamped note and chevron without social row', async () => {
    const html = await mountComponent({
      spot: mockSpot,
      likeCount: 5,
      liked: false,
      comments: [],
    });

    expect(html).toContain('spot-card');
    expect(html).toContain('Schloss Sanssouci');
    expect(html).toContain('Historisches Schloss von Friedrich dem Großen');
    expect(html).toContain('category-badge');
    expect(html).toContain('Sehenswürdigkeit');
    expect(html).not.toContain('social-row');
    expect(html).not.toContain('is-readonly');
    expect(html).toContain('spot-detail-chevron');
    expect(html).not.toContain('spot-edit-btn');
    expect(html).not.toContain('disclosure-pill');
    expect(html).not.toContain('like-btn');
  });

  it('renders layover badge when layoverMinutes is provided', async () => {
    const html = await mountComponent({
      spot: mockSpot,
      likeCount: 0,
      liked: false,
      comments: [],
      layoverMinutes: 45,
    });

    expect(html).toContain('spot-layover-badge');
    expect(html).toContain('Umstieg');
    expect(html).toContain('45');
  });

  it('renders spot location warning badge when spot has no coordinates', async () => {
    const spotNoCoords = { ...mockSpot, lat: null, lng: null };
    const html = await mountComponent({
      spot: spotNoCoords,
      likeCount: 0,
      liked: false,
      comments: [],
    });

    expect(html).toContain('spot-location-badge');
    expect(html).toContain('Standort fehlt');
  });

  it('renders accommodation distance badge when accommodationDistance is provided', async () => {
    const html = await mountComponent({
      spot: mockSpot,
      likeCount: 0,
      liked: false,
      comments: [],
      accommodationDistance: {
        accommodationId: 10,
        accommodationTitle: 'Hotel Central',
        distanceMeters: 1200,
        durationSeconds: 900,
        profile: 'foot-walking',
        isFallback: false,
      },
    });

    expect(html).toContain('spot-distance-badge');
    expect(html).toContain('1,2\u00A0km');
    expect(html).toContain('Hotel Central');
  });

  it('shows subtle cost badge only when amount > 0', async () => {
    const pricedSpot: Spot = {
      ...mockSpot,
      amount: 14.5,
      paid_by_user_id: 1,
    };

    const pricedHtml = await mountComponent({
      spot: pricedSpot,
      likeCount: 0,
      liked: false,
      comments: [],
    });
    expect(pricedHtml).toContain('spot-cost-badge');
    expect(pricedHtml).toContain('14,50\u00A0€');

    const zeroHtml = await mountComponent({
      spot: { ...mockSpot, amount: 0 },
      likeCount: 0,
      liked: false,
      comments: [],
    });
    expect(zeroHtml).not.toContain('spot-cost-badge');
  });

  it('renders compact list row with scrollRight chevron and plain-text metadata when layout is list', async () => {
    const listHtml = await mountComponent({
      spot: { ...mockSpot, amount: 14.5, paid_by_user_id: 1 },
      likeCount: 3,
      liked: false,
      comments: [],
      layout: 'list',
      accommodationDistance: {
        accommodationId: 10,
        accommodationTitle: 'Hotel Central',
        distanceMeters: 1200,
        durationSeconds: 900,
        profile: 'foot-walking',
        isFallback: false,
      },
    });

    expect(listHtml).toContain('is-list-item');
    expect(listHtml).toContain('tabindex="-1"');
    expect(listHtml).toContain('spot-list-row');
    expect(listHtml).toContain('Schloss Sanssouci');
    expect(listHtml).toContain('spot-detail-chevron');
    expect(listHtml).toContain('spot-list-meta-item');
    expect(listHtml).toContain('14,50\u00A0€');
    expect(listHtml).toContain('1,2\u00A0km');
    expect(listHtml).not.toContain('spot-distance-badge');
    expect(listHtml).not.toContain('spot-cost-badge');
    expect(listHtml).not.toContain('spot-edit-btn');
    expect(listHtml).not.toContain('show-on-map-btn');
    expect(listHtml).not.toContain('done-toggle');
  });

  function mountToDom(options: { spot: Spot }) {
    vi.spyOn(api, 'get').mockResolvedValue([]);

    const container = document.createElement('div');
    document.body.appendChild(container);

    const onOpen = vi.fn();

    const app = createApp({
      render: () =>
        h(SpotCard, {
          spot: options.spot,
          likeCount: 0,
          liked: false,
          comments: [],
          onOpen,
        }),
    });
    app.use(createPinia());
    app.mount(container);

    return {
      container,
      onOpen,
      cleanup: () => {
        app.unmount();
        container.remove();
      },
    };
  }

  it('ignores clicks on status badges while category badge and keyboard open the detail view', async () => {
    const pendingSpotNoCoords: Spot = {
      ...mockSpot,
      lat: null,
      lng: null,
      _pending: true,
    };
    const { container, onOpen, cleanup } = mountToDom({
      spot: pendingSpotNoCoords,
    });

    try {
      const cardEl = container.querySelector('.spot-card') as HTMLElement;
      const titleBtn = container.querySelector('.spot-card-title-btn') as HTMLButtonElement;
      const locationBadge = container.querySelector('.spot-location-badge') as HTMLElement;
      const pendingBadge = container.querySelector('.pending-sync-badge') as HTMLElement;
      const categoryBadge = container.querySelector('.category-badge') as HTMLElement;

      expect(cardEl.getAttribute('role')).toBeNull();
      expect(titleBtn).not.toBeNull();
      expect(locationBadge).not.toBeNull();
      expect(pendingBadge).not.toBeNull();
      expect(categoryBadge).not.toBeNull();

      locationBadge.click();
      pendingBadge.click();
      await nextTick();
      expect(onOpen).not.toHaveBeenCalled();

      titleBtn.click();
      await nextTick();
      expect(onOpen).toHaveBeenCalledTimes(1);

      categoryBadge.click();
      await nextTick();
      expect(onOpen).toHaveBeenCalledTimes(2);

      cardEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await nextTick();
      expect(onOpen).toHaveBeenCalledTimes(3);
    } finally {
      cleanup();
    }
  });

  it('renders SpotVeganBadge in both card and list layouts when spot.vegan is set', async () => {
    const veganOnlyHtml = await mountComponent({
      spot: { ...mockSpot, vegan: 'only' },
      likeCount: 0,
      liked: false,
      comments: [],
      layout: 'cards',
    });
    expect(veganOnlyHtml).toContain('Rein vegan');

    const veganOptionsListHtml = await mountComponent({
      spot: { ...mockSpot, vegan: 'yes' },
      likeCount: 0,
      liked: false,
      comments: [],
      layout: 'list',
    });
    expect(veganOptionsListHtml).toContain('Vegane Optionen');
  });

  it('renders SpotWheelchairBadge in both card and list layouts when spot.wheelchair is set', async () => {
    const accessibleCardHtml = await mountComponent({
      spot: { ...mockSpot, wheelchair: 'yes' },
      likeCount: 0,
      liked: false,
      comments: [],
      layout: 'cards',
    });
    expect(accessibleCardHtml).toContain('spot-wheelchair-badge');
    expect(accessibleCardHtml).toContain('Barrierefrei');

    const limitedListHtml = await mountComponent({
      spot: { ...mockSpot, wheelchair: 'limited' },
      likeCount: 0,
      liked: false,
      comments: [],
      layout: 'list',
    });
    expect(limitedListHtml).toContain('spot-wheelchair-badge');
    expect(limitedListHtml).toContain('Teilweise barrierefrei');
  });
});
