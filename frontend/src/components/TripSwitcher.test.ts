// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter } from 'vue-router';
import TripSwitcher from './TripSwitcher.vue';
import { useTripStore } from '../stores/trip';
import type { Trip } from '../api/types';

if (typeof window !== 'undefined' && typeof window.matchMedia !== 'function') {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

if (typeof globalThis.ResizeObserver !== 'function') {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

function createTripFixture(overrides: Partial<Trip>): Trip {
  return {
    id: 1,
    name: 'Sizilien 2026',
    destination: 'Palermo',
    start_date: '2026-07-01',
    end_date: '2026-07-10',
    maps_link: null,
    image_url: null,
    packing_category_required: 0,
    weather_model: 'ecmwf_ifs025',
    lat: 38.11,
    lng: 13.36,
    my_role: 'admin',
    ...overrides,
  };
}

describe('TripSwitcher unread news indicators', () => {
  let pinia: ReturnType<typeof createPinia>;
  let router: ReturnType<typeof createRouter>;

  beforeEach(async () => {
    document.body.innerHTML = '';
    pinia = createPinia();
    setActivePinia(pinia);
    router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: { template: '<div />' } },
        { path: '/trips', component: { template: '<div />' } },
        { path: '/trip/:tripId', component: { template: '<div />' } },
      ],
    });
    await router.push('/trip/1');
    await router.isReady();
  });

  function mountSwitcher() {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const app = createApp({ render: () => h(TripSwitcher) });
    app.use(pinia);
    app.use(router);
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

  it('shows no unread dot when only the current trip or no trip has unread notifications', async () => {
    const tripStore = useTripStore();
    tripStore.trips = [
      createTripFixture({ id: 1, name: 'Aktiver Urlaub', unread_notifications: 3 }),
      createTripFixture({ id: 2, name: 'Anderer Urlaub', unread_notifications: 0 }),
    ];
    tripStore.currentTripId = 1;

    const { container, cleanUp } = mountSwitcher();
    await nextTick();

    const btn = container.querySelector<HTMLButtonElement>('.switcher-btn');
    expect(btn?.getAttribute('title')).toBe('Urlaub wechseln');
    expect(container.querySelector('.switcher-unread-dot')).toBeNull();

    cleanUp();
  });

  it('shows the unread dot when another trip has unread notifications', async () => {
    const tripStore = useTripStore();
    tripStore.trips = [
      createTripFixture({ id: 1, name: 'Aktiver Urlaub', unread_notifications: 0 }),
      createTripFixture({ id: 2, name: 'Anderer Urlaub', unread_notifications: 2 }),
    ];
    tripStore.currentTripId = 1;

    const { container, cleanUp } = mountSwitcher();
    await nextTick();

    const btn = container.querySelector<HTMLButtonElement>('.switcher-btn');
    expect(btn?.getAttribute('title')).toBe(
      'Urlaub wechseln – Ungelesene Neuigkeiten in anderen Urlauben'
    );
    const dot = container.querySelector('.switcher-unread-dot');
    expect(dot).not.toBeNull();
    expect(dot?.getAttribute('aria-label')).toBe('Ungelesene Neuigkeiten in anderen Urlauben');

    cleanUp();
  });

  it('renders unread count badges in the dropdown with singular label, 9+ cap, and hides 0/undefined', async () => {
    const tripStore = useTripStore();
    tripStore.trips = [
      createTripFixture({ id: 1, name: 'Urlaub Eins', unread_notifications: 1 }),
      createTripFixture({ id: 2, name: 'Urlaub Zwei', unread_notifications: 12 }),
      createTripFixture({ id: 3, name: 'Urlaub Drei', unread_notifications: 0 }),
      createTripFixture({ id: 4, name: 'Urlaub Vier', unread_notifications: undefined }),
    ];
    tripStore.currentTripId = 1;

    const { container, cleanUp } = mountSwitcher();
    await nextTick();

    container.querySelector<HTMLButtonElement>('.switcher-btn')?.click();
    await nextTick();
    await nextTick();

    const rows = Array.from(document.querySelectorAll('.trip-switcher-dropdown .trip-row'));
    expect(rows).toHaveLength(4);

    const badge1 = rows[0].querySelector('.trip-row-unread-badge');
    expect(badge1?.textContent?.trim()).toBe('1');
    expect(badge1?.getAttribute('aria-label')).toBe('1 ungelesene Neuigkeit');

    const badge2 = rows[1].querySelector('.trip-row-unread-badge');
    expect(badge2?.textContent?.trim()).toBe('9+');
    expect(badge2?.getAttribute('aria-label')).toBe('12 ungelesene Neuigkeiten');

    expect(rows[2].querySelector('.trip-row-unread-badge')).toBeNull();
    expect(rows[3].querySelector('.trip-row-unread-badge')).toBeNull();

    cleanUp();
  });

  it('hides the unread dot immediately after switching to the only trip with unread notifications', async () => {
    const tripStore = useTripStore();
    tripStore.trips = [
      createTripFixture({ id: 1, name: 'Aktiver Urlaub', unread_notifications: 0 }),
      createTripFixture({ id: 2, name: 'Ziel Urlaub', unread_notifications: 4 }),
    ];
    tripStore.currentTripId = 1;

    const { container, cleanUp } = mountSwitcher();
    await nextTick();
    expect(container.querySelector('.switcher-unread-dot')).not.toBeNull();

    container.querySelector<HTMLButtonElement>('.switcher-btn')?.click();
    await nextTick();
    await nextTick();

    const targetBtn = Array.from(
      document.querySelectorAll<HTMLButtonElement>('.trip-switcher-dropdown .trip-select')
    ).find((el) => el.textContent?.includes('Ziel Urlaub'));
    expect(targetBtn).toBeDefined();
    targetBtn?.click();
    await nextTick();

    expect(tripStore.currentTripId).toBe(2);
    expect(container.querySelector('.switcher-unread-dot')).toBeNull();

    cleanUp();
  });

  it('removes the unread dot reactively when tripStore.setTripUnreadCount sets the count to 0', async () => {
    const tripStore = useTripStore();
    tripStore.trips = [
      createTripFixture({ id: 1, name: 'Aktiver Urlaub', unread_notifications: 0 }),
      createTripFixture({ id: 2, name: 'Anderer Urlaub', unread_notifications: 2 }),
    ];
    tripStore.currentTripId = 1;

    const { container, cleanUp } = mountSwitcher();
    await nextTick();
    expect(container.querySelector('.switcher-unread-dot')).not.toBeNull();

    tripStore.setTripUnreadCount(2, 0);
    await nextTick();

    expect(container.querySelector('.switcher-unread-dot')).toBeNull();
    expect(container.querySelector('.switcher-btn')?.getAttribute('title')).toBe('Urlaub wechseln');

    cleanUp();
  });
});
