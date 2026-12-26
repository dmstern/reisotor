// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import TripPermissionsSettings from './TripPermissionsSettings.vue';
import { api } from '../api/client';
import { useAuthStore } from '../stores/auth';
import { useTripStore } from '../stores/trip';
import type { Trip, TripMember } from '../api/types';

const pushMock = vi.fn();

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: pushMock }),
}));

describe('TripPermissionsSettings', () => {
  let pinia: ReturnType<typeof createPinia>;

  const mockTrip: Trip = {
    id: 10,
    name: 'Sommerurlaub Lissabon',
    destination: 'Lissabon',
    start_date: '2026-08-01',
    end_date: '2026-08-10',
    maps_link: null,
    image_url: null,
    packing_category_required: 1,
    weather_model: 'ecmwf_ifs025',
    lat: 38.72,
    lng: -9.14,
    owner_restricted: false,
  };

  const mockMembers: TripMember[] = [
    { id: 1, username: 'alice', avatar: '👩', role: 'admin' },
    { id: 2, username: 'bob', avatar: '👨', role: 'member' },
  ];

  beforeEach(() => {
    document.body.innerHTML = '';
    pushMock.mockReset();
    pinia = createPinia();
    setActivePinia(pinia);

    const authStore = useAuthStore();
    authStore.user = { id: 1, username: 'alice', email: 'alice@example.com', avatar: '👩' };

    const tripStore = useTripStore();
    tripStore.trips = [mockTrip];

    vi.spyOn(api, 'get').mockImplementation(async (path: string) => {
      if (path === '/trips/10/members') {
        return mockMembers;
      }

      if (path === '/trips/10/invite-links') {
        return [
          {
            role: 'member',
            enabled: false,
            token: null,
            created_at: null,
            updated_at: null,
          },
          {
            role: 'guest',
            enabled: true,
            token: 'guest-token-123',
            created_at: '2026-01-01',
            updated_at: '2026-01-01',
          },
        ];
      }

      if (path.startsWith('/users/search')) {
        return [{ id: 3, username: 'charlie', email: 'charlie@example.com', avatar: '🧑' }];
      }

      return [];
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function mountComponent(props: { tripId: number; trip?: Trip | null } = { tripId: 10 }) {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const app = createApp({
      render: () => h(TripPermissionsSettings, props),
    });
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

  it('renders section title, members list, guest invite link slot, and search input', async () => {
    const { container, cleanUp } = mountComponent({ tripId: 10, trip: mockTrip });
    await nextTick();
    // Allow loadMembers + loadInviteLinks promises to resolve
    await new Promise((r) => setTimeout(r, 10));
    await nextTick();

    expect(container.textContent).toContain('Mitglieder (2)');
    expect(container.textContent).toContain('alice');
    expect(container.textContent).toContain('bob');
    expect(container.textContent).toContain('Einladungs-Link für Mitreisende');
    expect(container.textContent).toContain('Einladungs-Link für Gäste (Fotoalbum)');
    expect(container.textContent).toContain('Als Gast ansehen');
    expect(container.querySelector('input[type="search"]')).not.toBeNull();
    cleanUp();
  });

  it('starts guest preview mode when clicking "Als Gast ansehen"', async () => {
    const tripStore = useTripStore();
    const { container, cleanUp } = mountComponent({ tripId: 10, trip: mockTrip });
    await nextTick();
    await new Promise((r) => setTimeout(r, 10));
    await nextTick();

    const previewBtn = Array.from(container.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('Als Gast ansehen')
    );
    expect(previewBtn).toBeDefined();
    previewBtn?.click();
    await nextTick();

    expect(tripStore.guestPreview).toBe(true);
    expect(tripStore.isGuestView).toBe(true);
    expect(pushMock).toHaveBeenCalledWith('/trip/10');
    cleanUp();
  });

  it('shows delete button only for other members, not for current user', async () => {
    const { container, cleanUp } = mountComponent({ tripId: 10, trip: mockTrip });
    await nextTick();
    await new Promise((r) => setTimeout(r, 10));
    await nextTick();

    const deleteButtons = container.querySelectorAll('[aria-label$="entfernen"]');
    // Only 1 delete button (for bob, not alice who is current user)
    expect(deleteButtons.length).toBe(1);
    expect(deleteButtons[0]?.getAttribute('aria-label')).toBe('bob entfernen');
    cleanUp();
  });

  it('shows restricted mode hint when member cap is reached for restricted owner', async () => {
    const authStore = useAuthStore();
    authStore.user = { ...authStore.user!, restricted: true };

    const restrictedTrip: Trip = {
      ...mockTrip,
      owner_restricted: true,
    };
    const tripStore = useTripStore();
    tripStore.trips = [restrictedTrip];
    const threeMembers: TripMember[] = [
      ...mockMembers,
      { id: 3, username: 'charlie', avatar: '🧑', role: 'member' },
    ];
    vi.spyOn(api, 'get').mockImplementation(async (path: string) => {
      if (path === '/trips/10/members') {
        return threeMembers;
      }

      return [];
    });

    const { container, cleanUp } = mountComponent({ tripId: 10, trip: restrictedTrip });
    await nextTick();
    await new Promise((r) => setTimeout(r, 10));
    await nextTick();

    expect(container.textContent).toContain('Eingeschränkter Modus');
    expect(container.querySelector('input[type="search"]')).not.toBeNull();
    expect((container.querySelector('input[type="search"]') as HTMLInputElement).disabled).toBe(
      true
    );
    expect(container.querySelector('.premium-badge')).not.toBeNull();
    cleanUp();
  });

  it('reactively uses updated trip from tripStore when props.trip is stale', async () => {
    const authStore = useAuthStore();
    authStore.user = { ...authStore.user!, restricted: true };

    const tripStore = useTripStore();
    const initialTrip: Trip = {
      ...mockTrip,
      owner_restricted: true,
    };
    tripStore.trips = [initialTrip];

    const threeMembers: TripMember[] = [
      ...mockMembers,
      { id: 3, username: 'charlie', avatar: '🧑', role: 'member' },
    ];
    vi.spyOn(api, 'get').mockImplementation(async (path: string) => {
      if (path === '/trips/10/members') {
        return threeMembers;
      }

      return [];
    });

    const { container, cleanUp } = mountComponent({ tripId: 10, trip: initialTrip });
    await nextTick();
    await new Promise((r) => setTimeout(r, 10));
    await nextTick();

    expect((container.querySelector('input[type="search"]') as HTMLInputElement).disabled).toBe(
      true
    );

    // Trip in tripStore wird aktualisiert (z. B. Sponsor ist beigetreten: owner_restricted = false)
    tripStore.trips = [{ ...initialTrip, owner_restricted: false }];
    await nextTick();

    expect((container.querySelector('input[type="search"]') as HTMLInputElement).disabled).toBe(
      false
    );
    cleanUp();
  });
});
