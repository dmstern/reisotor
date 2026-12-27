// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import DiaryEntryCard from './DiaryEntryCard.vue';
import SpotCard from './SpotCard.vue';
import SpotDetailView from './SpotDetailView.vue';
import ExcursionCard from './ExcursionCard.vue';
import TourDetailView from './TourDetailView.vue';
import AttachmentThumbnails from './AttachmentThumbnails.vue';
import AttachmentPreviewModal from './AttachmentPreviewModal.vue';
import type { DiaryEntry, Excursion, Spot } from '../api/types';

function createBaseDiaryEntry(overrides: Partial<DiaryEntry> = {}): DiaryEntry {
  return {
    id: 1,
    trip_id: 1,
    author_id: 1,
    author_username: 'Max',
    author_avatar: '🧑',
    title: 'Strandtag',
    content: '<p>Sonne und Meer</p>',
    content_format: 'html',
    images: [],
    date: '2026-07-10',
    created_at: '2026-07-10T10:00:00Z',
    updated_at: null,
    excursion_ids: [],
    spot_ids: [],
    editor_ids: [],
    is_draft: 0,
    guest_visible: 0,
    ...overrides,
  };
}

function createBaseSpot(overrides: Partial<Spot> = {}): Spot {
  return {
    id: 10,
    trip_id: 1,
    title: 'Aussichtspunkt',
    image_url: null,
    category: 'Aussicht',
    note: null,
    note_format: 'html',
    maps_link: null,
    lat: 48.1,
    lng: 11.5,
    created_by: 1,
    is_home: 0,
    address: null,
    start_date: null,
    end_date: null,
    checkin: null,
    checkout: null,
    contact: null,
    amount: null,
    paid_by_user_id: null,
    budget_expense_id: null,
    done: 0,
    guest_visible: 0,
    ...overrides,
  };
}

function createBaseExcursion(overrides: Partial<Excursion> = {}): Excursion {
  return {
    id: 20,
    trip_id: 1,
    title: 'Küstenwanderung',
    image_url: null,
    note: null,
    note_format: 'html',
    date: '2026-07-11',
    created_by: 1,
    spot_ids: [],
    done: 0,
    role: null,
    transport_type: null,
    departure_time: null,
    arrival_time: null,
    checkin_info: null,
    amount: null,
    paid_by_user_id: null,
    luggage: null,
    seat: null,
    ticket_link: null,
    budget_expense_id: null,
    guest_visible: 0,
    ...overrides,
  };
}

describe('Guest visibility UI controls (#1027)', () => {
  let pinia: ReturnType<typeof createPinia>;

  beforeEach(() => {
    document.body.innerHTML = '';
    pinia = createPinia();
    setActivePinia(pinia);
  });

  it('shows status badge and 1-click toggle on DiaryEntryCard when canManageGuestVisibility is true', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const toggled: DiaryEntry[] = [];
    const entry = createBaseDiaryEntry({ guest_visible: 1 });

    const app = createApp({
      render: () =>
        h(DiaryEntryCard, {
          entry,
          canManageGuestVisibility: true,
          onToggleGuestVisibility: (e: DiaryEntry) => toggled.push(e),
        }),
    });
    app.use(pinia);
    app.mount(container);

    expect(container.querySelector('.guest-visibility-badge')?.textContent).toContain(
      'Für Gäste sichtbar'
    );
    const toggleBtn = container.querySelector('.guest-visibility-toggle-btn') as HTMLButtonElement;
    expect(toggleBtn).toBeTruthy();
    toggleBtn.click();
    await nextTick();
    expect(toggled).toHaveLength(1);
    expect(toggled[0].id).toBe(1);

    app.unmount();
    container.remove();
  });

  it('shows status badge without inline toggle on SpotCard', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const spot = createBaseSpot({ guest_visible: 1 });

    const app = createApp({
      render: () =>
        h(SpotCard, {
          spot,
          likeCount: 0,
          liked: false,
          comments: [],
          canManageGuestVisibility: true,
        }),
    });
    app.use(pinia);
    app.mount(container);

    expect(container.querySelector('.guest-visibility-badge')?.textContent).toContain(
      'Für Gäste sichtbar'
    );
    expect(container.querySelector('.guest-visibility-toggle-btn')).toBeNull();

    app.unmount();
    container.remove();
  });

  it('shows status badge and 1-click toggle on SpotDetailView', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const toggled: Spot[] = [];
    const spot = createBaseSpot({ guest_visible: 1 });

    const app = createApp({
      render: () =>
        h(SpotDetailView, {
          spot,
          creatorLabel: 'Max',
          likeCount: 0,
          liked: false,
          comments: [],
          scheduledDate: null,
          canManageGuestVisibility: true,
          onToggleGuestVisibility: (s: Spot) => toggled.push(s),
        }),
    });
    app.use(pinia);
    app.mount(container);

    expect(container.querySelector('.guest-visibility-badge')?.textContent).toContain(
      'Für Gäste sichtbar'
    );
    const toggleBtn = container.querySelector('.guest-visibility-toggle-btn') as HTMLButtonElement;
    expect(toggleBtn).toBeTruthy();
    toggleBtn.click();
    await nextTick();

    expect(toggled).toHaveLength(1);
    expect(toggled[0].id).toBe(10);

    app.unmount();
    container.remove();
  });

  it('shows status badge without inline toggle on ExcursionCard', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const excursion = createBaseExcursion({ guest_visible: 1 });

    const app = createApp({
      render: () =>
        h(ExcursionCard, {
          excursion,
          likeCount: 0,
          liked: false,
          comments: [],
          stations: [],
          travelItems: [],
          canManageGuestVisibility: true,
        }),
    });
    app.use(pinia);
    app.mount(container);

    expect(container.querySelector('.guest-visibility-badge')?.textContent).toContain(
      'Für Gäste sichtbar'
    );
    expect(container.querySelector('.guest-visibility-toggle-btn')).toBeNull();

    app.unmount();
    container.remove();
  });

  it('shows status badge and 1-click toggle on TourDetailView', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const toggled: Excursion[] = [];
    const excursion = createBaseExcursion({ guest_visible: 1 });

    const app = createApp({
      render: () =>
        h(TourDetailView, {
          excursion,
          creatorLabel: 'Max',
          likeCount: 0,
          liked: false,
          comments: [],
          stations: [],
          travelItems: [],
          canManageGuestVisibility: true,
          onToggleGuestVisibility: (e: Excursion) => toggled.push(e),
        }),
    });
    app.use(pinia);
    app.mount(container);

    expect(container.querySelector('.guest-visibility-badge')?.textContent).toContain(
      'Für Gäste sichtbar'
    );
    const toggleBtn = container.querySelector('.guest-visibility-toggle-btn') as HTMLButtonElement;
    expect(toggleBtn).toBeTruthy();
    toggleBtn.click();
    await nextTick();

    expect(toggled).toHaveLength(1);
    expect(toggled[0].id).toBe(20);

    app.unmount();
    container.remove();
  });

  it('shows per-photo visibility toggle and group-only overlay badge in AttachmentThumbnails', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const toggledIndices: number[] = [];

    const app = createApp({
      render: () =>
        h(AttachmentThumbnails, {
          items: [
            { url: '/api/uploads/a.jpg', original_name: 'a.jpg', guest_visible: true },
            { url: '/api/uploads/b.jpg', original_name: 'b.jpg', guest_visible: false },
          ],
          fanned: true,
          showGuestVisibilityToggle: true,
          onToggleGuestVisibility: (idx: number) => toggledIndices.push(idx),
        }),
    });
    app.use(pinia);
    app.mount(container);

    const badges = container.querySelectorAll('.polaroid-group-only-badge');
    expect(badges).toHaveLength(1);
    expect(badges[0].textContent).toContain('Nur Reisegruppe');

    const toggleBtns = container.querySelectorAll<HTMLButtonElement>('.guest-visibility-thumb-btn');
    expect(toggleBtns).toHaveLength(2);
    toggleBtns[1].click();
    await nextTick();
    expect(toggledIndices).toEqual([1]);

    app.unmount();
    container.remove();
  });

  it('renders photo visibility toggle button and badge inside AttachmentPreviewModal', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const toggledIndices: number[] = [];

    const app = createApp({
      render: () =>
        h(AttachmentPreviewModal, {
          modelValue: true,
          attachments: [
            { url: '/api/uploads/a.jpg', original_name: 'a.jpg', guest_visible: false },
          ],
          showGuestVisibilityToggle: true,
          onToggleGuestVisibility: (idx: number) => toggledIndices.push(idx),
        }),
    });
    app.use(pinia);
    app.mount(container);
    await nextTick();

    const badge = document.body.querySelector('.preview-guest-badge');
    expect(badge?.textContent).toContain('Nur Reisegruppe');

    const buttons = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button'));
    const toggleBtn = buttons.find((btn) => btn.textContent?.includes('Für Gäste freigeben'));
    expect(toggleBtn).toBeTruthy();
    toggleBtn?.click();
    await nextTick();
    expect(toggledIndices).toEqual([0]);

    app.unmount();
    container.remove();
  });
});
