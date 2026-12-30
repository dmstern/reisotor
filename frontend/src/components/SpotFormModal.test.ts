// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import SpotFormModal from './SpotFormModal.vue';
import { useDiaryStore } from '../stores/diary';
import { useTripStore } from '../stores/trip';
import type { DiaryEntry, Spot, User } from '../api/types';

vi.mock('../api/client', () => ({
  api: {
    get: vi.fn().mockResolvedValue([]),
    post: vi.fn().mockResolvedValue({}),
    put: vi.fn().mockResolvedValue({}),
    delete: vi.fn().mockResolvedValue({}),
  },
}));

describe('SpotFormModal', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    window.localStorage.clear();
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  const dummyUser: User = {
    id: 1,
    username: 'Max',
    avatar: '🦊',
    email: 'max@example.com',
  };

  const dummySpot: Spot = {
    id: 42,
    trip_id: 1,
    title: 'Traumstrand',
    category: 'Strand',
    created_by: 1,
    is_home: 0,
    address: 'Küstenstraße 1',
  } as unknown as Spot;

  function mountModal(props: any) {
    const pinia = createPinia();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const app = createApp({
      render: () => h(SpotFormModal, props),
    });
    app.use(pinia);
    app.mount(container);
    return {
      cleanUp: () => {
        app.unmount();
        container.remove();
        document.body.innerHTML = '';
      },
    };
  }

  it('renders "Neuer Spot" modal when show is true and spot is null with clean defaults', async () => {
    const { cleanUp } = mountModal({
      show: true,
      spot: null,
      tripId: 1,
      users: [dummyUser],
      spotScheduledDates: new Map(),
    });
    await nextTick();

    expect(document.body.textContent).toContain('Neuer Spot');
    expect(document.body.textContent).toContain('Hinzufügen');
    // Confusing SegmentedToggle with "Urlaubsort" is replaced by smart logic
    expect(document.body.textContent).not.toContain('Urlaubsort');
    // Subtle action to set home location if needed
    expect(document.body.textContent).toContain('Als Heimatort festlegen');
    const titleInput = document.querySelector(
      '[data-testid="spot-title-input"]'
    ) as HTMLInputElement;
    expect(titleInput.placeholder).toBe('Name des Spots...');
    cleanUp();
  });

  it('renders "Spot bearbeiten" modal when editing an existing spot', async () => {
    const { cleanUp } = mountModal({
      show: true,
      spot: dummySpot,
      tripId: 1,
      users: [dummyUser],
      spotScheduledDates: new Map(),
    });
    await nextTick();

    expect(document.body.textContent).toContain('Spot bearbeiten');
    expect(document.body.textContent).toContain('Speichern');
    expect(document.body.textContent).toContain('Löschen');
    cleanUp();
  });

  it('renders "Zuordnung" segmented toggle with "Urlaubsregion" active for transit spots (e.g. Flughafen)', async () => {
    const transitSpot: Spot = {
      ...dummySpot,
      id: 50,
      title: 'Flughafen Lissabon',
      category: 'Flughafen',
      is_home: 0,
    };
    const { cleanUp } = mountModal({
      show: true,
      spot: transitSpot,
      tripId: 1,
      users: [dummyUser],
      spotScheduledDates: new Map(),
    });
    await nextTick();

    expect(document.body.textContent).toContain('Zuordnung');
    expect(document.body.textContent).toContain('Am Reiseziel');
    const toggleEl = document.querySelector('#spotRegionToggle');
    expect(toggleEl).not.toBeNull();
    const vacationBtn = toggleEl?.querySelector('button[aria-label="Urlaubsregion"]');
    const homeBtn = toggleEl?.querySelector('button[aria-label="Heimat-Seite"]');
    expect(vacationBtn?.getAttribute('aria-pressed')).toBe('true');
    expect(homeBtn?.getAttribute('aria-pressed')).toBe('false');

    const infoBtn = document.querySelector(
      '.spot-region-card .info-popover-btn'
    ) as HTMLButtonElement;
    expect(infoBtn).not.toBeNull();
    infoBtn.click();
    await nextTick();
    expect(document.body.textContent).toContain('Kartenausschnitt auf der Urlaubsregion');
    expect(document.body.textContent).toContain('Heimat-Wetter');
    cleanUp();
  });

  it('renders "Zuordnung" segmented toggle with "Heimat-Seite" active for home spots (is_home: 1)', async () => {
    const homeSpot: Spot = {
      ...dummySpot,
      id: 51,
      title: 'Zuhause',
      category: 'Zuhause',
      is_home: 1,
    };
    const { cleanUp } = mountModal({
      show: true,
      spot: homeSpot,
      tripId: 1,
      users: [dummyUser],
      spotScheduledDates: new Map(),
    });
    await nextTick();

    expect(document.body.textContent).toContain('Zuordnung');
    expect(document.body.textContent).toContain('Auf der Heimat-Seite');
    const toggleEl = document.querySelector('#spotRegionToggle');
    expect(toggleEl).not.toBeNull();
    const vacationBtn = toggleEl?.querySelector('button[aria-label="Urlaubsregion"]');
    const homeBtn = toggleEl?.querySelector('button[aria-label="Heimat-Seite"]');
    expect(vacationBtn?.getAttribute('aria-pressed')).toBe('false');
    expect(homeBtn?.getAttribute('aria-pressed')).toBe('true');
    cleanUp();
  });

  it('allows clicking "Als Heimatort festlegen" to reveal and switch the region segmented toggle', async () => {
    const { cleanUp } = mountModal({
      show: true,
      spot: null,
      tripId: 1,
      users: [dummyUser],
      spotScheduledDates: new Map(),
    });
    await nextTick();

    const overrideBtn = document.querySelector('.spot-region-override-btn') as HTMLButtonElement;
    expect(overrideBtn).not.toBeNull();
    overrideBtn.click();
    await nextTick();

    expect(document.body.textContent).toContain('Zuordnung');
    expect(document.body.textContent).toContain('Auf der Heimat-Seite');
    const toggleEl = document.querySelector('#spotRegionToggle');
    expect(toggleEl).not.toBeNull();
    const vacationBtn = toggleEl?.querySelector(
      'button[aria-label="Urlaubsregion"]'
    ) as HTMLButtonElement;
    const homeBtn = toggleEl?.querySelector(
      'button[aria-label="Heimat-Seite"]'
    ) as HTMLButtonElement;
    // After marking as home, Heimat-Seite is active
    expect(homeBtn?.getAttribute('aria-pressed')).toBe('true');
    expect(vacationBtn?.getAttribute('aria-pressed')).toBe('false');

    // Clicking Urlaubsregion switches back to vacation side
    vacationBtn.click();
    await nextTick();
    expect(vacationBtn.getAttribute('aria-pressed')).toBe('true');
    expect(homeBtn.getAttribute('aria-pressed')).toBe('false');
    expect(document.body.textContent).toContain('Am Reiseziel');
    cleanUp();
  });

  it('allows clicking "Heimat-Seite" button to switch a transit spot to home side', async () => {
    const transitSpot: Spot = {
      ...dummySpot,
      id: 52,
      title: 'Flughafen Berlin',
      category: 'Flughafen',
      is_home: 0,
    };
    const { cleanUp } = mountModal({
      show: true,
      spot: transitSpot,
      tripId: 1,
      users: [dummyUser],
      spotScheduledDates: new Map(),
    });
    await nextTick();

    const toggleEl = document.querySelector('#spotRegionToggle');
    const vacationBtn = toggleEl?.querySelector(
      'button[aria-label="Urlaubsregion"]'
    ) as HTMLButtonElement;
    const homeBtn = toggleEl?.querySelector(
      'button[aria-label="Heimat-Seite"]'
    ) as HTMLButtonElement;
    expect(vacationBtn.getAttribute('aria-pressed')).toBe('true');

    homeBtn.click();
    await nextTick();

    expect(homeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(vacationBtn.getAttribute('aria-pressed')).toBe('false');
    expect(document.body.textContent).toContain('Auf der Heimat-Seite');
    cleanUp();
  });

  it('does not render modal content when show is false and spot is null', async () => {
    const { cleanUp } = mountModal({
      show: false,
      spot: null,
      tripId: 1,
      users: [dummyUser],
      spotScheduledDates: new Map(),
    });
    await nextTick();

    expect(document.body.textContent).not.toContain('Spot bearbeiten');
    expect(document.body.textContent).not.toContain('Neuer Spot');
    cleanUp();
  });

  it('renders TourAssignDropdown ("Tour zuordnen") button in edit mode', async () => {
    const { cleanUp } = mountModal({
      show: true,
      spot: dummySpot,
      tripId: 1,
      users: [dummyUser],
      spotScheduledDates: new Map(),
    });
    await nextTick();

    const tourAssignBtn = document.querySelector('.tour-assign-btn');
    expect(tourAssignBtn).not.toBeNull();
    expect(tourAssignBtn?.textContent).toContain('Tour zuordnen');
    cleanUp();
  });

  it('renders "Tour zuordnen" and "Datum hinzufügen" buttons in create mode', async () => {
    const { cleanUp } = mountModal({
      show: true,
      spot: null,
      tripId: 1,
      users: [dummyUser],
      spotScheduledDates: new Map(),
    });
    await nextTick();

    const tourAssignBtn = document.querySelector('.tour-assign-btn');
    expect(tourAssignBtn).not.toBeNull();
    expect(tourAssignBtn?.textContent).toContain('Tour zuordnen');

    const addScheduleBtn = document.querySelector('.add-schedule-btn');
    expect(addScheduleBtn).not.toBeNull();
    expect(addScheduleBtn?.textContent).toContain('Datum hinzufügen');
    cleanUp();
  });

  it('allows adding and removing a scheduled date in create mode', async () => {
    const { cleanUp } = mountModal({
      show: true,
      spot: null,
      tripId: 1,
      users: [dummyUser],
      spotScheduledDates: new Map(),
    });
    await nextTick();

    const addScheduleBtn = document.querySelector('.add-schedule-btn') as HTMLButtonElement;
    expect(addScheduleBtn).not.toBeNull();
    addScheduleBtn.click();
    await nextTick();

    const dateInput = document.querySelector(
      '.add-schedule-popover input[type="date"]'
    ) as HTMLInputElement;
    expect(dateInput).not.toBeNull();

    // Incomplete year from typing should not trigger submission
    dateInput.value = '0002-10-22';
    dateInput.dispatchEvent(new Event('input', { bubbles: true }));
    dateInput.dispatchEvent(new Event('change', { bubbles: true }));
    await nextTick();
    expect(document.querySelector('.assign-chip--schedule')).toBeNull();

    dateInput.value = '2026-10-22';
    dateInput.dispatchEvent(new Event('input', { bubbles: true }));
    dateInput.dispatchEvent(new Event('change', { bubbles: true }));
    await nextTick();

    // Check that schedule chip appears
    const chip = document.querySelector('.assign-chip--schedule');
    expect(chip).not.toBeNull();
    expect(chip?.textContent).toContain('22.10.2026');

    // Remove the chip
    const removeBtn = chip?.querySelector('.assign-chip-remove') as HTMLButtonElement;
    expect(removeBtn).not.toBeNull();
    removeBtn.click();
    await nextTick();

    expect(document.querySelector('.assign-chip--schedule')).toBeNull();
    cleanUp();
  });

  it('pre-selects accommodation category and reveals accommodation fields when defaultCategory is passed', async () => {
    const { cleanUp } = mountModal({
      show: true,
      spot: null,
      defaultCategory: 'Unterkunft',
      tripId: 1,
      users: [dummyUser],
      spotScheduledDates: new Map(),
    });
    await nextTick();

    // Accommodation specific fields such as Check-in-Datum should be visible
    expect(document.body.textContent).toContain('Check-in-Datum');
    expect(document.body.textContent).toContain('Check-out-Datum');
    expect(document.body.textContent).toContain('Check-in-Zeit');
    expect(document.body.textContent).toContain('Check-out-Zeit');
    expect(document.querySelectorAll('input[type="time"]').length).toBe(2);

    // Title placeholder should adapt to accommodation
    const titleInput = document.querySelector(
      '[data-testid="spot-title-input"]'
    ) as HTMLInputElement;
    expect(titleInput.placeholder).toBe('Name der Unterkunft...');
    cleanUp();
  });

  it('adapts title placeholder to specific categories like Kneipe or Restaurant', async () => {
    const { cleanUp: cleanUpKneipe } = mountModal({
      show: true,
      spot: null,
      defaultCategory: 'Kneipe',
      tripId: 1,
      users: [dummyUser],
      spotScheduledDates: new Map(),
    });
    await nextTick();

    const kneipeTitleInput = document.querySelector(
      '[data-testid="spot-title-input"]'
    ) as HTMLInputElement;
    expect(kneipeTitleInput.placeholder).toBe('Name der Kneipe...');
    cleanUpKneipe();

    const { cleanUp: cleanUpRestaurant } = mountModal({
      show: true,
      spot: null,
      defaultCategory: 'Restaurant',
      tripId: 1,
      users: [dummyUser],
      spotScheduledDates: new Map(),
    });
    await nextTick();

    const restaurantTitleInput = document.querySelector(
      '[data-testid="spot-title-input"]'
    ) as HTMLInputElement;
    expect(restaurantTitleInput.placeholder).toBe('Name des Restaurants...');
    cleanUpRestaurant();
  });

  it('displays an inline warning banner when an accommodation is marked as home', async () => {
    const { cleanUp } = mountModal({
      show: true,
      spot: null,
      defaultCategory: 'Unterkunft',
      tripId: 1,
      users: [dummyUser],
      spotScheduledDates: new Map(),
    });
    await nextTick();

    const overrideBtn = document.querySelector('.spot-region-override-btn') as HTMLButtonElement;
    expect(overrideBtn).not.toBeNull();
    overrideBtn.click();
    await nextTick();

    // SegmentedToggle should now be visible with Heimat-Seite active
    const toggleEl = document.querySelector('#spotRegionToggle');
    const vacationBtn = toggleEl?.querySelector(
      'button[aria-label="Urlaubsregion"]'
    ) as HTMLButtonElement;
    const homeBtn = toggleEl?.querySelector(
      'button[aria-label="Heimat-Seite"]'
    ) as HTMLButtonElement;
    expect(toggleEl).not.toBeNull();
    expect(homeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(vacationBtn.getAttribute('aria-pressed')).toBe('false');

    // Inline info notice should be displayed
    const infoAlert = document.querySelector('.spot-region-info-alert');
    expect(infoAlert).not.toBeNull();
    expect(infoAlert?.classList.contains('alert--info')).toBe(true);
    expect(infoAlert?.textContent).toContain('Bist du sicher?');
    expect(infoAlert?.textContent).toContain(
      'Orte der Kategorie „Unterkunft“ liegen üblicherweise am Reiseziel'
    );
    expect(infoAlert?.textContent).toContain(
      'Als Heimatort wird dieser Ort auf der Karte separat außerhalb der Urlaubsregion geführt.'
    );

    // Dismissing hides the notice
    const dismissBtn = infoAlert?.querySelector(
      'button[aria-label="Hinweis schließen"]'
    ) as HTMLButtonElement | null;
    expect(dismissBtn).not.toBeNull();
    dismissBtn!.click();
    await nextTick();
    expect(document.querySelector('.spot-region-info-alert')).toBeNull();

    // Switching back to Urlaubsregion and then Heimat-Seite shows the notice again
    vacationBtn.click();
    await nextTick();
    expect(vacationBtn.getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelector('.spot-region-info-alert')).toBeNull();

    homeBtn.click();
    await nextTick();
    expect(document.querySelector('.spot-region-info-alert')).not.toBeNull();

    // Switching back to Urlaubsregion removes notice
    vacationBtn.click();
    await nextTick();
    expect(vacationBtn.getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelector('.spot-region-info-alert')).toBeNull();

    cleanUp();
  });

  it('does not display a home warning banner for generic categories like Apotheke', async () => {
    const { cleanUp } = mountModal({
      show: true,
      spot: null,
      defaultCategory: 'Apotheke',
      tripId: 1,
      users: [dummyUser],
      spotScheduledDates: new Map(),
    });
    await nextTick();

    const overrideBtn = document.querySelector('.spot-region-override-btn') as HTMLButtonElement;
    expect(overrideBtn).not.toBeNull();
    overrideBtn.click();
    await nextTick();

    expect(document.querySelector('.spot-region-info-alert')).toBeNull();
    cleanUp();
  });

  it('does not render a separate Besucht status field in the spot modal', async () => {
    const { cleanUp } = mountModal({
      show: true,
      spot: { ...dummySpot, done: 1 },
      tripId: 1,
      users: [dummyUser],
      spotScheduledDates: new Map(),
    });
    await nextTick();

    expect(document.querySelector('.done-status-field')).toBeNull();
    cleanUp();
  });

  it('allows toggling visited state directly on date chips in create mode', async () => {
    const { cleanUp } = mountModal({
      show: true,
      spot: null,
      tripId: 1,
      users: [dummyUser],
      spotScheduledDates: new Map(),
    });
    await nextTick();

    const addScheduleBtn = document.querySelector('.add-schedule-btn') as HTMLButtonElement;
    addScheduleBtn.click();
    await nextTick();

    const dateInput = document.querySelector(
      '.add-schedule-popover input[type="date"]'
    ) as HTMLInputElement;
    dateInput.value = '2025-10-22';
    dateInput.dispatchEvent(new Event('input', { bubbles: true }));
    dateInput.dispatchEvent(new Event('change', { bubbles: true }));
    await nextTick();

    const chip = document.querySelector('.assign-chip--schedule') as HTMLElement;
    const chipToggle = chip.querySelector('.assign-chip-done-toggle') as HTMLButtonElement;
    expect(chipToggle).not.toBeNull();
    expect(chipToggle.disabled).toBe(false);
    expect(chip.classList.contains('is-done')).toBe(false);

    chipToggle.click();
    await nextTick();
    expect(chip.classList.contains('is-done')).toBe(true);
    cleanUp();
  });

  it('disables visited toggle on future date chips in create mode', async () => {
    const { cleanUp } = mountModal({
      show: true,
      spot: null,
      tripId: 1,
      users: [dummyUser],
      spotScheduledDates: new Map(),
    });
    await nextTick();

    const addScheduleBtn = document.querySelector('.add-schedule-btn') as HTMLButtonElement;
    addScheduleBtn.click();
    await nextTick();

    const dateInput = document.querySelector(
      '.add-schedule-popover input[type="date"]'
    ) as HTMLInputElement;
    dateInput.value = '2099-10-22';
    dateInput.dispatchEvent(new Event('input', { bubbles: true }));
    dateInput.dispatchEvent(new Event('change', { bubbles: true }));
    await nextTick();

    const chip = document.querySelector('.assign-chip--schedule') as HTMLElement;
    const chipToggle = chip.querySelector('.assign-chip-done-toggle') as HTMLButtonElement;
    expect(chipToggle.disabled).toBe(true);
    chipToggle.click();
    await nextTick();
    expect(chip.classList.contains('is-done')).toBe(false);
    cleanUp();
  });

  it('renders collapsible Kosten section for non-accommodation spots with single-user checkbox and multi-user select', async () => {
    const secondUser: User = {
      id: 2,
      username: 'Mia',
      avatar: '🐻',
      email: 'mia@example.com',
    };

    const { cleanUp } = mountModal({
      show: true,
      spot: {
        ...dummySpot,
        amount: 25,
        paid_by_user_id: null,
      },
      tripId: 1,
      users: [dummyUser],
      spotScheduledDates: new Map(),
    });
    await nextTick();

    expect(document.body.textContent).toContain('Kosten');
    expect(document.body.textContent).toContain('25,00\u00A0€');
    expect(document.body.textContent).toContain('Bereits bezahlt – ins Budget übernehmen');
    const paidCheckbox = document.querySelector('#spotSingleUserPaid') as HTMLInputElement;
    expect(paidCheckbox).not.toBeNull();
    expect(paidCheckbox.checked).toBe(false);
    cleanUp();

    const multi = mountModal({
      show: true,
      spot: dummySpot,
      tripId: 1,
      users: [dummyUser, secondUser],
      spotScheduledDates: new Map(),
    });
    await nextTick();

    expect(document.body.textContent).toContain('Bezahlt von');
    expect(document.querySelector('#spotSingleUserPaid')).toBeNull();
    multi.cleanUp();
  });

  it('does not warn for diary entries inside an accommodation stay range but warns outside', async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const tripStore = useTripStore();
    tripStore.currentTripId = 1;
    const diaryStore = useDiaryStore();
    diaryStore.setEntries([
      {
        id: 10,
        trip_id: 1,
        author_id: 1,
        title: 'Tag im Hotel',
        content: '<p>Text</p>',
        content_format: 'html',
        images: [],
        excursion_ids: [],
        spot_ids: [77],
        editor_ids: [],
        date: '2026-08-13',
        is_draft: 0,
        created_at: '2026-08-13T10:00:00Z',
        updated_at: null,
      } as DiaryEntry,
      {
        id: 11,
        trip_id: 1,
        author_id: 1,
        title: 'Tag außerhalb',
        content: '<p>Text</p>',
        content_format: 'html',
        images: [],
        excursion_ids: [],
        spot_ids: [],
        editor_ids: [],
        date: '2026-08-25',
        is_draft: 0,
        created_at: '2026-08-25T10:00:00Z',
        updated_at: null,
      } as DiaryEntry,
      {
        id: 12,
        trip_id: 1,
        author_id: 1,
        title: 'Check-in Tag',
        content: '<p>Text</p>',
        content_format: 'html',
        images: [],
        excursion_ids: [],
        spot_ids: [],
        editor_ids: [],
        date: '2026-08-10',
        is_draft: 0,
        created_at: '2026-08-10T10:00:00Z',
        updated_at: null,
      } as DiaryEntry,
    ]);

    const hotelSpot: Spot = {
      ...dummySpot,
      id: 77,
      title: 'Hotel Sonne',
      category: 'Unterkunft',
      start_date: '2026-08-10',
      end_date: '2026-08-17',
      dates: [{ id: 1, trip_id: 1, spot_id: 77, date: '2026-08-10', done: 0 }],
    };

    const container = document.createElement('div');
    document.body.appendChild(container);
    const app = createApp({
      render: () =>
        h(SpotFormModal, {
          show: true,
          spot: hotelSpot,
          tripId: 1,
          users: [dummyUser],
          spotScheduledDates: new Map(),
        }),
    });
    app.use(pinia);
    app.mount(container);
    await nextTick();

    // Quick recommendation bar suggests Check-in Tag
    expect(document.querySelector('.quick-rec-bar')?.textContent).toContain('Check-in Tag');
    // Diary entry during stay (13.08.) triggers no mismatch warning
    expect(document.querySelector('[data-testid="diary-entry-date-mismatch-alert"]')).toBeNull();

    // Selecting diary entry outside stay (25.08.) triggers mismatch warning
    const outsideCheckbox = document.querySelector('#spot-diary-11') as HTMLInputElement;
    expect(outsideCheckbox).not.toBeNull();
    outsideCheckbox.checked = true;
    outsideCheckbox.dispatchEvent(new Event('change'));
    await nextTick();

    const alert = document.querySelector('[data-testid="diary-entry-date-mismatch-alert"]');
    expect(alert).not.toBeNull();
    expect(alert?.textContent).toContain('Tag außerhalb');
    expect(alert?.textContent).not.toContain('Tag im Hotel');

    app.unmount();
    container.remove();
  });
});
