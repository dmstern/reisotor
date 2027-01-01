// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { useTripStore } from '../stores/trip';
import GuestPreviewBanner from './GuestPreviewBanner.vue';
import GuestRestrictedNotice from './GuestRestrictedNotice.vue';
import TripCard from './TripCard.vue';
import DashboardHero from './dashboard/DashboardHero.vue';
import DiaryEntryCard from './DiaryEntryCard.vue';
import SpotDetails from './SpotDetails.vue';
import type { DiaryEntry, Spot, Trip } from '../api/types';

const pushMock = vi.fn();

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>();
  return {
    ...actual,
    useRouter: () => ({ push: pushMock }),
  };
});

function mountInDom(renderFn: () => ReturnType<typeof h>, pinia: ReturnType<typeof createPinia>) {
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

describe('Guest mode UI & preview state (#1028)', () => {
  let pinia: ReturnType<typeof createPinia>;

  const memberTrip: Trip = {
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
  };

  const guestTrip: Trip = {
    ...memberTrip,
    id: 2,
    name: 'Fotoalbum Sardinien',
    my_role: 'guest',
    members: [{ id: 1, username: 'alice', avatar: '👩', role: 'admin' }],
    stats: {
      spots: 5,
      tours: 2,
      diary: 3,
      packing_packed: 4,
      packing_total: 10,
      photos_total: 3,
      photos_not_downloaded: 0,
    },
  };

  beforeEach(() => {
    document.body.innerHTML = '';
    pushMock.mockReset();
    pinia = createPinia();
    setActivePinia(pinia);
  });

  it('tracks isGuestRole, guestPreview, isGuestView and resets preview on trip switch', () => {
    const tripStore = useTripStore();
    tripStore.trips = [memberTrip, guestTrip];
    tripStore.selectTrip(1);

    expect(tripStore.isGuestRole).toBe(false);
    expect(tripStore.isGuestView).toBe(false);
    expect(tripStore.canPreviewAsGuest).toBe(true);

    tripStore.enterGuestPreview();
    expect(tripStore.guestPreview).toBe(true);
    expect(tripStore.isGuestView).toBe(true);

    tripStore.selectTrip(2);
    expect(tripStore.guestPreview).toBe(false);
    expect(tripStore.isGuestRole).toBe(true);
    expect(tripStore.isGuestView).toBe(true);
    expect(tripStore.canPreviewAsGuest).toBe(false);

    tripStore.selectTrip(1);
    tripStore.enterGuestPreview();
    tripStore.exitGuestPreview();
    expect(tripStore.guestPreview).toBe(false);
    expect(tripStore.isGuestView).toBe(false);
  });

  it('renders GuestPreviewBanner and exits preview when clicking "Vorschau beenden"', async () => {
    const tripStore = useTripStore();
    tripStore.trips = [memberTrip];
    tripStore.selectTrip(1);
    tripStore.enterGuestPreview();

    const { container, cleanUp } = mountInDom(() => h(GuestPreviewBanner), pinia);
    await nextTick();

    expect(container.textContent).toContain('Vorschau: Gast-Ansicht');
    const exitBtn = container.querySelector('button');
    expect(exitBtn?.textContent).toContain('Vorschau beenden');
    exitBtn?.click();
    await nextTick();

    expect(tripStore.guestPreview).toBe(false);
    cleanUp();
  });

  it('renders GuestRestrictedNotice and navigates back to trip overview', async () => {
    const { container, cleanUp } = mountInDom(
      () => h(GuestRestrictedNotice, { tripId: 42 }),
      pinia
    );
    await nextTick();

    expect(container.textContent).toContain('Dieser Bereich ist nur für Mitreisende sichtbar');
    const btn = container.querySelector('button');
    expect(btn?.textContent).toContain('Zur Übersicht');
    btn?.click();

    expect(pushMock).toHaveBeenCalledWith('/trip/42');
    cleanUp();
  });

  it('shows Gast badge and hides edit, members and packing stats on TripCard for guests', async () => {
    const { container, cleanUp } = mountInDom(
      () => h(TripCard, { trip: guestTrip, active: false }),
      pinia
    );
    await nextTick();

    expect(container.textContent).toContain('Gast');
    expect(container.querySelector('.trip-edit-btn')).toBeNull();
    expect(container.querySelector('.trip-members-row')).toBeNull();
    expect(container.textContent).not.toContain('gepackt');
    expect(container.textContent).toContain('5 Spots');
    expect(container.textContent).toContain('2 Touren');
    expect(container.textContent).toContain('3 Einträge');
    cleanUp();
  });

  it('shows Gast badge and leave button on DashboardHero in guest view without admin/member actions', async () => {
    const onLeave = vi.fn();
    const { container, cleanUp } = mountInDom(
      () =>
        h(DashboardHero, {
          trip: guestTrip,
          isGuestView: true,
          isGuestPreview: false,
          onLeave,
        }),
      pinia
    );
    await nextTick();

    expect(container.textContent).toContain('Gast · kann zuschauen');
    expect(container.textContent).toContain('Urlaub verlassen');
    expect(container.textContent).not.toContain('Bearbeiten');
    expect(container.textContent).not.toContain('Teilen');
    expect(container.textContent).not.toContain('Mitglieder');

    const leaveBtn = container.querySelector('button[aria-label="Urlaub verlassen"]');
    expect(leaveBtn).not.toBeNull();
    (leaveBtn as HTMLButtonElement).click();
    expect(onLeave).toHaveBeenCalledTimes(1);
    cleanUp();
  });

  it('hides edit controls on DiaryEntryCard in readOnly mode while keeping SocialRow', async () => {
    const entry: DiaryEntry = {
      id: 11,
      trip_id: 2,
      author_id: 1,
      title: 'Sonnenuntergang',
      content: 'Wunderschön!',
      content_format: 'plain',
      images: [],
      excursion_ids: [],
      spot_ids: [],
      editor_ids: [],
      date: '2026-08-02',
      created_at: '2026-08-02T19:00:00Z',
      updated_at: null,
      guest_visible: 1,
      is_draft: 0,
    };

    const { container, cleanUp } = mountInDom(
      () =>
        h(DiaryEntryCard, {
          entry,
          likeCount: 3,
          liked: false,
          commentCount: 1,
          readOnly: true,
          canManageGuestVisibility: false,
        }),
      pinia
    );
    await nextTick();

    expect(container.querySelector('.entry-actions')).toBeNull();
    expect(container.querySelector('.social-row')).not.toBeNull();
    cleanUp();
  });

  it('hides contact and cost details on SpotDetails when hideSensitiveFields is true', async () => {
    const spot: Spot = {
      id: 9,
      trip_id: 2,
      title: 'Casa do Mar',
      category: 'Unterkunft',
      image_url: null,
      note: null,
      note_format: 'plain',
      maps_link: null,
      link: null,
      lat: null,
      lng: null,
      address: 'Rua do Mar 12',
      start_date: null,
      end_date: null,
      checkin: null,
      checkout: null,
      contact: '+351 123 456 789',
      amount: 450,
      paid_by_user_id: 1,
      done: 0,
      is_home: 0,
      budget_expense_id: null,
      created_by: 1,
      guest_visible: 1,
    };

    const { container, cleanUp } = mountInDom(
      () =>
        h(SpotDetails, {
          spot,
          isAccommodation: true,
          payerLabel: 'alice',
          hasMultipleMembers: true,
          hideSensitiveFields: true,
        }),
      pinia
    );
    await nextTick();

    expect(container.textContent).toContain('Rua do Mar 12');
    expect(container.textContent).not.toContain('+351 123 456 789');
    expect(container.textContent).not.toContain('450');
    cleanUp();
  });
});
