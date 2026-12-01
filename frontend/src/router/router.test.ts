import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import router, { isNavigating, navigatingTo } from './index';
import { useAuthStore } from '../stores/auth';
import { useTripStore } from '../stores/trip';

// In Node environment without jsdom, provide a simple in-memory localStorage stub
const storage = new Map<string, string>();
const localStorageMock = {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => storage.set(key, String(value)),
  removeItem: (key: string) => storage.delete(key),
  clear: () => storage.clear(),
  get length() {
    return storage.size;
  },
  key: (index: number) => Array.from(storage.keys())[index] ?? null,
};
vi.stubGlobal('localStorage', localStorageMock);
vi.stubGlobal('window', {
  matchMedia: vi.fn().mockReturnValue({ matches: false }),
});

vi.mock('leaflet', () => ({
  default: {},
}));

vi.mock('../views/ExcursionsView.vue', () => ({
  default: { template: '<div>Excursions</div>' },
}));

vi.mock('../views/TripsView.vue', () => ({
  default: { template: '<div>Trips</div>' },
}));

vi.mock('../views/ScheduleView.vue', () => ({
  default: { template: '<div>Schedule</div>' },
}));

vi.mock('../views/DashboardView.vue', () => ({
  default: { template: '<div>Dashboard</div>' },
}));

vi.mock('../views/ListenView.vue', () => ({
  default: { template: '<div>Listen</div>' },
}));

vi.mock('../views/BudgetView.vue', () => ({
  default: { template: '<div>Budget</div>' },
}));

vi.mock('../views/NotesView.vue', () => ({
  default: { template: '<div>Notes</div>' },
}));

vi.mock('../views/DiaryView.vue', () => ({
  default: { template: '<div>Diary</div>' },
}));

vi.mock('../views/TrashView.vue', () => ({
  default: { template: '<div>Trash</div>' },
}));

vi.mock('../views/LoginView.vue', () => ({
  default: { template: '<div>Login</div>' },
}));

vi.mock('../views/SettingsView.vue', () => ({
  default: { template: '<div>Settings</div>' },
}));

vi.mock('../views/SecurityCheckView.vue', () => ({
  default: { template: '<div>SecurityCheck</div>' },
}));

vi.mock('../api/client', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
  ApiError: class ApiError extends Error {},
}));

describe('Router Deeplinks & Navigation Guards', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    localStorage.clear();
  });

  it('leitet nicht eingeloggte Nutzer von /trip/1/excursions auf /login um', async () => {
    const auth = useAuthStore();
    auth.user = null;
    auth.checked = true;

    await router.push('/trip/1/excursions');
    expect(router.currentRoute.value.name).toBe('login');
  });

  it('erlaubt unauthentifizierten Zugriff auf /verify-email und /reset-password', async () => {
    const auth = useAuthStore();
    auth.user = null;
    auth.checked = true;

    await router.push('/verify-email?token=abc123def');
    expect(router.currentRoute.value.name).toBe('verify-email');
    expect(router.currentRoute.value.query.token).toBe('abc123def');

    await router.push('/reset-password?token=xyz789');
    expect(router.currentRoute.value.name).toBe('reset-password');
    expect(router.currentRoute.value.query.token).toBe('xyz789');
  });

  it('erlaubt Navigation zu /trip/:tripId/... wenn Trip existiert', async () => {
    const auth = useAuthStore();
    auth.user = { id: 1, username: 'test', avatar: '🦊' };
    auth.checked = true;

    const tripStore = useTripStore();
    tripStore.trips = [
      {
        id: 42,
        name: 'Sommerurlaub',
        destination: null,
        start_date: null,
        end_date: null,
        maps_link: null,
        lat: null,
        lng: null,
        image_url: null,
        packing_category_required: 0,
        weather_model: 'ecmwf_ifs025',
      },
    ];
    tripStore.loaded = true;

    await router.push('/trip/42/excursions');
    expect(router.currentRoute.value.name).toBe('excursions');
    expect(router.currentRoute.value.params.tripId).toBe('42');
    expect(router.currentRoute.value.params.excursionId).toBeFalsy();
    expect(tripStore.currentTripId).toBe(42);

    await router.push('/trip/42/excursions/7');
    expect(router.currentRoute.value.name).toBe('excursions');
    expect(router.currentRoute.value.params.tripId).toBe('42');
    expect(router.currentRoute.value.params.excursionId).toBe('7');

    await router.push('/excursions/19');
    expect(router.currentRoute.value.name).toBe('excursions');
    expect(router.currentRoute.value.path).toBe('/trip/42/excursions/19');
    expect(router.currentRoute.value.params.excursionId).toBe('19');

    await router.push({ name: 'excursions', params: { tripId: '42', excursionId: '' } });
    expect(router.currentRoute.value.path).toBe('/trip/42/excursions');
    expect(router.currentRoute.value.params.excursionId).toBeFalsy();

    await router.push('/trip/42/spots/9');
    expect(router.currentRoute.value.name).toBe('spot-detail');
    expect(router.currentRoute.value.params.tripId).toBe('42');
    expect(router.currentRoute.value.params.spotId).toBe('9');

    await router.push('/spots/11');
    expect(router.currentRoute.value.name).toBe('spot-detail');
    expect(router.currentRoute.value.path).toBe('/trip/42/spots/11');
    expect(router.currentRoute.value.params.spotId).toBe('11');

    await router.push('/trip/42/excursions/7/spots/9');
    expect(router.currentRoute.value.name).toBe('excursion-spot-detail');
    expect(router.currentRoute.value.params.tripId).toBe('42');
    expect(router.currentRoute.value.params.excursionId).toBe('7');
    expect(router.currentRoute.value.params.spotId).toBe('9');

    await router.push('/excursions/7/spots/15');
    expect(router.currentRoute.value.name).toBe('excursion-spot-detail');
    expect(router.currentRoute.value.path).toBe('/trip/42/excursions/7/spots/15');
    expect(router.currentRoute.value.params.excursionId).toBe('7');
    expect(router.currentRoute.value.params.spotId).toBe('15');
  });

  it('leitet zu /trips um, wenn Trip-ID nicht existiert', async () => {
    const auth = useAuthStore();
    auth.user = { id: 1, username: 'test', avatar: '🦊' };
    auth.checked = true;

    const tripStore = useTripStore();
    tripStore.trips = [
      {
        id: 42,
        name: 'Sommerurlaub',
        destination: null,
        start_date: null,
        end_date: null,
        maps_link: null,
        lat: null,
        lng: null,
        image_url: null,
        packing_category_required: 0,
        weather_model: 'ecmwf_ifs025',
      },
    ];
    tripStore.loaded = true;

    await router.push('/trip/999/listen');
    expect(router.currentRoute.value.name).toBe('trips');
  });

  it('leitet Legacy-Route /listen auf /trip/:currentTripId/listen weiter', async () => {
    const auth = useAuthStore();
    auth.user = { id: 1, username: 'test', avatar: '🦊' };
    auth.checked = true;

    const tripStore = useTripStore();
    tripStore.trips = [
      {
        id: 42,
        name: 'Sommerurlaub',
        destination: null,
        start_date: null,
        end_date: null,
        maps_link: null,
        lat: null,
        lng: null,
        image_url: null,
        packing_category_required: 0,
        weather_model: 'ecmwf_ifs025',
      },
    ];
    tripStore.currentTripId = 42;
    tripStore.loaded = true;

    await router.push('/listen?tab=todo');
    expect(router.currentRoute.value.path).toBe('/trip/42/listen');
    expect(router.currentRoute.value.query.tab).toBe('todo');
  });

  it('resets isNavigating and navigatingTo after navigation completes', async () => {
    const auth = useAuthStore();
    auth.user = { id: 1, username: 'test', avatar: '🦊' };
    auth.checked = true;

    await router.push('/settings');
    expect(router.currentRoute.value.name).toBe('settings');
    expect(isNavigating.value).toBe(false);
    expect(navigatingTo.value).toBeNull();
  });
});
