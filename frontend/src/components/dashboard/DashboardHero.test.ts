// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { createApp, h } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import type { Trip } from '../../api/types';
import DashboardHero from './DashboardHero.vue';

function createSampleTrip(overrides: Partial<Trip> = {}): Trip {
  return {
    id: 1,
    name: 'Italien 2026',
    destination: 'Rom',
    start_date: '2026-07-01',
    end_date: '2026-07-10',
    maps_link: null,
    lat: null,
    lng: null,
    image_url: null,
    packing_category_required: 1,
    weather_model: 'ecmwf_ifs025',
    my_role: 'admin',
    ...overrides,
  };
}

function mountHero(props: Record<string, unknown>) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const pinia = createPinia();
  setActivePinia(pinia);
  const app = createApp({
    render: () => h(DashboardHero, props),
  });
  app.use(pinia);
  app.mount(container);

  return {
    container,
    cleanUp() {
      app.unmount();
      container.remove();
    },
  };
}

describe('DashboardHero', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('shows Teilen and Bearbeiten buttons for trip admins', () => {
    const events: string[] = [];
    const { container, cleanUp } = mountHero({
      trip: createSampleTrip({ my_role: 'admin' }),
      onShare: () => events.push('share'),
      onEdit: () => events.push('edit'),
    });

    const shareBtn = container.querySelector(
      'button[aria-label="Urlaub teilen"]'
    ) as HTMLButtonElement | null;
    const editBtn = container.querySelector(
      'button[aria-label="Urlaub bearbeiten"]'
    ) as HTMLButtonElement | null;
    const membersBtn = container.querySelector('button[aria-label="Mitglieder anzeigen"]');

    expect(shareBtn).not.toBeNull();
    expect(editBtn).not.toBeNull();
    expect(membersBtn).toBeNull();

    shareBtn?.click();
    editBtn?.click();
    expect(events).toEqual(['share', 'edit']);
    cleanUp();
  });

  it('shows Mitglieder button and hides Bearbeiten/Teilen for regular members', () => {
    const events: string[] = [];
    const { container, cleanUp } = mountHero({
      trip: createSampleTrip({ my_role: 'member' }),
      onMembers: () => events.push('members'),
    });

    const shareBtn = container.querySelector('button[aria-label="Urlaub teilen"]');
    const editBtn = container.querySelector('button[aria-label="Urlaub bearbeiten"]');
    const membersBtn = container.querySelector(
      'button[aria-label="Mitglieder anzeigen"]'
    ) as HTMLButtonElement | null;

    expect(shareBtn).toBeNull();
    expect(editBtn).toBeNull();
    expect(membersBtn).not.toBeNull();

    membersBtn?.click();
    expect(events).toEqual(['members']);
    cleanUp();
  });

  it('shows Anpassen button for non-guest users and hides it in guest view', () => {
    const events: string[] = [];
    const memberHero = mountHero({
      trip: createSampleTrip({ my_role: 'member' }),
      onCustomize: () => events.push('customize'),
    });

    const customizeBtn = memberHero.container.querySelector(
      'button[aria-label="Dashboard anpassen"]'
    ) as HTMLButtonElement | null;
    expect(customizeBtn).not.toBeNull();
    customizeBtn?.click();
    expect(events).toEqual(['customize']);
    memberHero.cleanUp();

    const guestHero = mountHero({
      trip: createSampleTrip({ my_role: 'member' }),
      isGuestView: true,
    });
    expect(guestHero.container.querySelector('button[aria-label="Dashboard anpassen"]')).toBeNull();
    guestHero.cleanUp();
  });
});
