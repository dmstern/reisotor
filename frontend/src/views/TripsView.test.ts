// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { useTripStore } from '../stores/trip';
import type { Trip } from '../api/types';
import TripsView from './TripsView.vue';

if (typeof window !== 'undefined' && typeof window.matchMedia !== 'function') {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

if (typeof globalThis.ResizeObserver !== 'function') {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

const pushMock = vi.fn();

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>();
  return {
    ...actual,
    useRouter: () => ({ push: pushMock }),
  };
});

function createTripFixture(overrides: Partial<Trip>): Trip {
  return {
    id: 1,
    name: 'Portugal 2026',
    destination: 'Lissabon',
    start_date: '2026-08-01',
    end_date: '2026-08-10',
    maps_link: null,
    image_url: null,
    packing_category_required: 1,
    weather_model: 'ecmwf_ifs025',
    lat: 38.72,
    lng: -9.14,
    my_role: 'admin',
    ...overrides,
  };
}

function mountTripsView(pinia: ReturnType<typeof createPinia>) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const app = createApp({ render: () => h(TripsView) });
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

describe('TripsView guest trips section', () => {
  let pinia: ReturnType<typeof createPinia>;

  beforeEach(() => {
    document.body.innerHTML = '';
    pushMock.mockReset();
    pinia = createPinia();
    setActivePinia(pinia);
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      cb(0);
      return 0;
    });
  });

  it('splits own trips and guest trips into separate sections', async () => {
    const tripStore = useTripStore();
    tripStore.trips = [
      createTripFixture({ id: 1, name: 'Admin Urlaub', my_role: 'admin' }),
      createTripFixture({ id: 2, name: 'Mitreisenden Urlaub', my_role: 'member' }),
      createTripFixture({ id: 3, name: 'Gast Fotoalbum', my_role: 'guest' }),
    ];

    const { container, cleanUp } = mountTripsView(pinia);
    await nextTick();

    const guestSection = container.querySelector('.guest-trips-section');
    expect(guestSection).not.toBeNull();
    expect(guestSection?.textContent).toContain('Urlaube von anderen');
    expect(guestSection?.textContent).toContain('Gast Fotoalbum');
    expect(guestSection?.textContent).not.toContain('Admin Urlaub');
    expect(guestSection?.textContent).not.toContain('Mitreisenden Urlaub');

    const ownGrid = container.querySelector('.page > .trip-grid');
    expect(ownGrid).not.toBeNull();
    expect(ownGrid?.textContent).toContain('Admin Urlaub');
    expect(ownGrid?.textContent).toContain('Mitreisenden Urlaub');
    expect(ownGrid?.textContent).not.toContain('Gast Fotoalbum');

    cleanUp();
  });

  it('does not render the guest trips section when there are no guest trips', async () => {
    const tripStore = useTripStore();
    tripStore.trips = [
      createTripFixture({ id: 1, name: 'Eigener Urlaub', my_role: 'admin' }),
      createTripFixture({ id: 2, name: 'Gruppenreise', my_role: 'member' }),
    ];

    const { container, cleanUp } = mountTripsView(pinia);
    await nextTick();

    expect(container.querySelector('.guest-trips-section')).toBeNull();
    expect(container.querySelector('.empty-own-trips')).toBeNull();
    expect(container.textContent).toContain('Eigener Urlaub');
    expect(container.textContent).toContain('Gruppenreise');

    cleanUp();
  });

  it('shows compact own-trips hint and guest section when user only has guest trips', async () => {
    const tripStore = useTripStore();
    tripStore.trips = [createTripFixture({ id: 3, name: 'Nur als Gast', my_role: 'guest' })];

    const { container, cleanUp } = mountTripsView(pinia);
    await nextTick();

    expect(container.textContent).not.toContain('Willkommen bei Reisotor!');
    expect(container.querySelector('.empty-own-trips')?.textContent).toContain(
      'Du hast noch keinen eigenen Urlaub angelegt.'
    );
    const guestSection = container.querySelector('.guest-trips-section');
    expect(guestSection).not.toBeNull();
    expect(guestSection?.textContent).toContain('Urlaube von anderen');
    expect(guestSection?.textContent).toContain('Nur als Gast');

    cleanUp();
  });

  it('preserves edits when dirty state changes and confirms closing only while dirty', async () => {
    const tripStore = useTripStore();
    tripStore.trips = [createTripFixture({ id: 1, name: 'Portugal 2026', my_role: 'admin' })];

    const { container, cleanUp } = mountTripsView(pinia);
    await nextTick();

    const editBtn = container.querySelector('.trip-card .edit-btn') as HTMLButtonElement | null;
    expect(editBtn).not.toBeNull();
    editBtn?.click();
    await nextTick();
    await nextTick();

    const nameInput = document.querySelector('.modal input[type="text"]') as HTMLInputElement;
    expect(nameInput).not.toBeNull();
    expect(nameInput.value).toBe('Portugal 2026');

    nameInput.value = 'Portugal 2027';
    nameInput.dispatchEvent(new Event('input'));
    await nextTick();
    await nextTick();

    expect(nameInput.value).toBe('Portugal 2027');

    const closeBtn = document.querySelector('.modal .close-btn') as HTMLButtonElement;
    closeBtn.click();
    await nextTick();

    const confirmDialog = document.querySelector('.confirm-close-dialog');
    expect(confirmDialog).not.toBeNull();
    expect(confirmDialog?.textContent).toContain('diesem Urlaub');

    const keepEditingBtn = Array.from(
      document.querySelectorAll('.confirm-close-actions button')
    ).find((btn) => btn.textContent?.includes('Weiter bearbeiten')) as HTMLButtonElement;
    expect(keepEditingBtn).toBeDefined();
    keepEditingBtn.click();
    await nextTick();
    await nextTick();

    expect(document.querySelector('.confirm-close-dialog')).toBeNull();

    nameInput.value = 'Portugal 2026';
    nameInput.dispatchEvent(new Event('input'));
    await nextTick();
    await nextTick();

    closeBtn.click();
    await nextTick();

    expect(document.querySelector('.confirm-close-dialog')).toBeNull();
    expect(document.querySelector('.modal')).toBeNull();

    cleanUp();
  });

  it('shows draft confirm-close dialog when closing a new trip with input', async () => {
    const tripStore = useTripStore();
    tripStore.trips = [createTripFixture({ id: 1, name: 'Portugal 2026', my_role: 'admin' })];

    const { container, cleanUp } = mountTripsView(pinia);
    await nextTick();

    const createBtn = Array.from(container.querySelectorAll('.header button')).find((btn) =>
      btn.textContent?.includes('Neuer Urlaub')
    ) as HTMLButtonElement;
    expect(createBtn).toBeDefined();
    createBtn.click();
    await nextTick();
    await nextTick();

    const nameInput = document.querySelector('.modal input[type="text"]') as HTMLInputElement;
    nameInput.value = 'Spanien 2027';
    nameInput.dispatchEvent(new Event('input'));
    await nextTick();
    await nextTick();

    const closeBtn = document.querySelector('.modal .close-btn') as HTMLButtonElement;
    closeBtn.click();
    await nextTick();

    const confirmDialog = document.querySelector('.confirm-close-dialog');
    expect(confirmDialog).not.toBeNull();
    expect(confirmDialog?.textContent).toContain('diesen Urlaub');

    cleanUp();
  });
});
