// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import ExcursionFormModal from './ExcursionFormModal.vue';
import { useSpotsStore } from '../stores/spots';
import { useTracksStore } from '../stores/tracks';
import { useDiaryStore } from '../stores/diary';
import { useTripStore } from '../stores/trip';
import { useToast } from '../composables/useToast';
import type { DiaryEntry, Excursion, LocationTrack, Spot, User } from '../api/types';

vi.mock('../api/client', () => ({
  api: {
    get: vi.fn().mockResolvedValue([]),
    post: vi.fn().mockResolvedValue({ id: 10 }),
    put: vi.fn().mockResolvedValue({}),
    delete: vi.fn().mockResolvedValue({}),
  },
}));

describe('ExcursionFormModal', () => {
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

  const dummyExcursion: Excursion = {
    id: 20,
    trip_id: 1,
    title: 'Fahrradtour am Fluss',
    spot_ids: [1, 2],
    created_by: 1,
  } as unknown as Excursion;

  function mountModal(props: any) {
    const pinia = createPinia();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const app = createApp({
      render: () => h(ExcursionFormModal, props),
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

  it('renders "Neue Tour" modal when show is true and excursion is null', async () => {
    const { cleanUp } = mountModal({
      show: true,
      excursion: null,
      users: [dummyUser],
    });
    await nextTick();

    expect(document.body.textContent).toContain('Neue Tour');
    expect(document.body.textContent).toContain('🎒 Ausflug');
    expect(document.body.textContent).toContain('Hinzufügen');
    cleanUp();
  });

  it('renders "Tour bearbeiten" modal when editing an existing excursion', async () => {
    const { cleanUp } = mountModal({
      show: true,
      excursion: dummyExcursion,
      users: [dummyUser],
    });
    await nextTick();

    expect(document.body.textContent).toContain('Tour bearbeiten');
    expect(document.body.textContent).toContain('Speichern');
    expect(document.body.textContent).toContain('Löschen');
    cleanUp();
  });

  it('does not render modal content when show is false and excursion is null', async () => {
    const { cleanUp } = mountModal({
      show: false,
      excursion: null,
      users: [dummyUser],
    });
    await nextTick();

    expect(document.body.textContent).not.toContain('Tour bearbeiten');
    expect(document.body.textContent).not.toContain('Neue Tour');
    cleanUp();
  });

  it('pre-fills role and title when defaultRole and defaultTitle are passed', async () => {
    const { cleanUp } = mountModal({
      show: true,
      excursion: null,
      defaultRole: 'arrival',
      defaultTitle: 'Anreise',
      users: [dummyUser],
    });
    await nextTick();

    const titleInput = document.querySelector('input[type="text"]') as HTMLInputElement;
    expect(titleInput.value).toBe('Anreise');

    const roleSelect = document.querySelector('select') as HTMLSelectElement;
    expect(roleSelect.value).toBe('arrival');
    cleanUp();
  });

  it('places the date field below the role field and renders an editable Gemacht ToggleSwitchCard with top label', async () => {
    const { cleanUp } = mountModal({
      show: true,
      excursion: { ...dummyExcursion, done: 1 },
      users: [dummyUser],
    });
    await nextTick();

    const roleSelect = document.querySelector('select') as HTMLSelectElement;
    const dateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
    expect(roleSelect).not.toBeNull();
    expect(dateInput).not.toBeNull();
    // Datum-Feld steht im DOM nach dem Rollen-Feld
    expect(
      roleSelect.compareDocumentPosition(dateInput) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    const fieldLabel = document.querySelector('.tour-done-field .form-field-label');
    expect(fieldLabel?.textContent).toContain('Status');

    const switchCard = document.querySelector(
      '.tour-done-field .toggle-switch-card--field'
    ) as HTMLLabelElement;
    expect(switchCard).not.toBeNull();
    expect(switchCard.textContent).toContain('Gemacht');
    expect(document.querySelectorAll('.tour-done-state-option')).toHaveLength(0);

    const doneSwitch = document.querySelector(
      '.tour-done-field button[role="switch"]'
    ) as HTMLButtonElement;
    expect(doneSwitch).not.toBeNull();
    expect(doneSwitch.getAttribute('aria-checked')).toBe('true');

    doneSwitch.click();
    await nextTick();
    expect(doneSwitch.getAttribute('aria-checked')).toBe('false');

    const cardLabelText = switchCard.querySelector('.toggle-switch-card__label') as HTMLElement;
    expect(cardLabelText).not.toBeNull();
    cardLabelText.click();
    await nextTick();
    expect(doneSwitch.getAttribute('aria-checked')).toBe('true');
    cleanUp();
  });

  it('resets done state and disables the Gemacht toggle when changing the date to a future date', async () => {
    const { cleanUp } = mountModal({
      show: true,
      excursion: { ...dummyExcursion, date: '2025-07-15', done: 1 },
      users: [dummyUser],
    });
    await nextTick();

    const dateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
    const doneSwitch = document.querySelector(
      '.tour-done-field button[role="switch"]'
    ) as HTMLButtonElement;
    expect(doneSwitch.getAttribute('aria-checked')).toBe('true');
    expect(doneSwitch.disabled).toBe(false);

    dateInput.value = '2099-07-15';
    dateInput.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();

    expect(doneSwitch.getAttribute('aria-checked')).toBe('false');
    expect(doneSwitch.disabled).toBe(true);
    cleanUp();
  });

  it('preserves done state when opening an already-done future excursion so it can be unchecked', async () => {
    const { cleanUp } = mountModal({
      show: true,
      excursion: { ...dummyExcursion, date: '2099-07-15', done: 1 },
      users: [dummyUser],
    });
    await nextTick();

    const doneSwitch = document.querySelector(
      '.tour-done-field button[role="switch"]'
    ) as HTMLButtonElement;
    expect(doneSwitch.getAttribute('aria-checked')).toBe('true');
    expect(doneSwitch.disabled).toBe(false);

    doneSwitch.click();
    await nextTick();

    expect(doneSwitch.getAttribute('aria-checked')).toBe('false');
    expect(doneSwitch.disabled).toBe(true);
    cleanUp();
  });

  it('shows unified QuickRecommendationBar for matching spots, tracks, and diary entries and guards private tracks', async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const tripStore = useTripStore();
    tripStore.currentTripId = 1;
    await nextTick();
    await Promise.resolve();
    const spotsStore = useSpotsStore();
    const tracksStore = useTracksStore();
    const diaryStore = useDiaryStore();
    await new Promise((resolve) => setTimeout(resolve, 0));
    spotsStore.spots = [
      {
        id: 10,
        trip_id: 1,
        title: 'Gipfelkreuz',
        category: 'Aussichtspunkt',
        dates: [{ id: 1, trip_id: 1, spot_id: 10, date: '2026-08-11', done: 0 }],
      } as unknown as Spot,
    ];
    tracksStore.tracks = [
      {
        id: 30,
        trip_id: 1,
        user_id: 1,
        excursion_id: null,
        title: 'Private Wanderung',
        visibility: 'private',
        started_at: '2026-08-11T09:00:00',
        ended_at: '2026-08-11T12:00:00',
      } as LocationTrack,
    ];
    diaryStore.setEntries([
      {
        id: 40,
        trip_id: 1,
        author_id: 1,
        title: 'Bergtag',
        content: '<p>Super</p>',
        content_format: 'html',
        images: [],
        excursion_ids: [],
        spot_ids: [],
        editor_ids: [],
        date: '2026-08-11',
        is_draft: 0,
        created_at: '2026-08-11T18:00:00Z',
        updated_at: null,
      } as DiaryEntry,
    ]);

    const secondUser: User = {
      id: 2,
      username: 'Mia',
      avatar: '🐻',
      email: 'mia@example.com',
    };

    const container = document.createElement('div');
    document.body.appendChild(container);
    const app = createApp({
      render: () =>
        h(ExcursionFormModal, {
          show: true,
          excursion: { ...dummyExcursion, date: '2026-08-11', spot_ids: [] },
          users: [dummyUser, secondUser],
        }),
    });
    app.use(pinia);
    app.mount(container);
    await nextTick();

    const recBar = document.querySelector('.quick-rec-bar');
    expect(recBar).not.toBeNull();
    expect(recBar?.textContent).toContain('Gipfelkreuz');
    expect(recBar?.textContent).toContain('Private Wanderung');
    expect(recBar?.textContent).toContain('Bergtag');

    // Accept all -> spot & diary adopted, private track triggers share warning modal instead of silent add
    const acceptAllBtn = recBar?.querySelector('.quick-rec-bar__accept-all') as HTMLButtonElement;
    acceptAllBtn.click();
    await nextTick();

    const pills = Array.from(recBar?.querySelectorAll('.quick-rec-pill') ?? []);
    const spotPill = pills.find((el) => el.textContent?.includes('Gipfelkreuz'));
    const trackPill = pills.find((el) => el.textContent?.includes('Private Wanderung'));
    const diaryPill = pills.find((el) => el.textContent?.includes('Bergtag'));
    expect(spotPill?.classList.contains('is-accepted')).toBe(true);
    expect(diaryPill?.classList.contains('is-accepted')).toBe(true);
    expect(trackPill?.classList.contains('is-accepted')).toBe(false);
    expect(document.body.textContent).toContain('Private Wanderung');

    app.unmount();
    container.remove();
  });

  it('shows unified DateMismatchAlert for mismatched spots, tracks, and diary entries and skips accommodation stay dates', async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const tripStore = useTripStore();
    tripStore.currentTripId = 1;
    await nextTick();
    await Promise.resolve();
    const spotsStore = useSpotsStore();
    const tracksStore = useTracksStore();
    const diaryStore = useDiaryStore();
    await new Promise((resolve) => setTimeout(resolve, 0));
    spotsStore.spots = [
      {
        id: 1,
        trip_id: 1,
        title: 'Strand im Winter',
        category: 'Strand',
        dates: [{ id: 1, trip_id: 1, spot_id: 1, date: '2026-12-28', done: 0 }],
      } as unknown as Spot,
      {
        id: 2,
        trip_id: 1,
        title: 'Hotel am See',
        category: 'Unterkunft',
        start_date: '2026-08-10',
        end_date: '2026-08-17',
        dates: [{ id: 2, trip_id: 1, spot_id: 2, date: '2026-08-10', done: 0 }],
      } as unknown as Spot,
    ];
    tracksStore.tracks = [
      {
        id: 30,
        trip_id: 1,
        user_id: 1,
        excursion_id: 20,
        title: 'Wintertrack',
        visibility: 'shared',
        started_at: '2026-12-28T10:00:00',
        ended_at: '2026-12-28T12:00:00',
      } as LocationTrack,
    ];
    diaryStore.setEntries([
      {
        id: 40,
        trip_id: 1,
        author_id: 1,
        title: 'Wintereintrag',
        content: '<p>Text</p>',
        content_format: 'html',
        images: [],
        excursion_ids: [20],
        spot_ids: [],
        editor_ids: [],
        date: '2026-12-29',
        is_draft: 0,
        created_at: '2026-12-29T10:00:00Z',
        updated_at: null,
      } as DiaryEntry,
    ]);

    const container = document.createElement('div');
    document.body.appendChild(container);
    const app = createApp({
      render: () =>
        h(ExcursionFormModal, {
          show: true,
          excursion: { ...dummyExcursion, date: '2026-08-11', spot_ids: [1, 2] },
          users: [dummyUser],
        }),
    });
    app.use(pinia);
    app.mount(container);
    await nextTick();

    // Only one DateMismatchAlert (DiaryEntryPicker's alert is disabled inside ExcursionFormModal)
    const alerts = document.querySelectorAll('.date-mismatch-alert');
    expect(alerts.length).toBe(1);
    const alert = document.querySelector('[data-testid="tour-date-mismatch-alert"]');
    expect(alert).not.toBeNull();
    expect(alert?.textContent).toContain('Strand im Winter');
    expect(alert?.textContent).toContain('Wintertrack');
    expect(alert?.textContent).toContain('Wintereintrag');
    expect(alert?.textContent).not.toContain('Hotel am See');
    expect(alert?.textContent).toContain('Alle 3 Zuordnungen aufheben');

    // Dismiss & verify undo toast
    const dismissBtn = alert?.querySelector(
      'button[aria-label="Datums-Hinweis ausblenden"]'
    ) as HTMLButtonElement;
    dismissBtn.click();
    await nextTick();
    expect(document.querySelector('[data-testid="tour-date-mismatch-alert"]')).toBeNull();

    const { toasts } = useToast();
    const lastToast = toasts.value[toasts.value.length - 1];
    expect(lastToast.action?.label).toBe('Wieder anzeigen');
    lastToast.action!.onClick?.();
    await nextTick();
    expect(document.querySelector('[data-testid="tour-date-mismatch-alert"]')).not.toBeNull();

    // Remove all 3 mismatches
    const removeAllBtn = Array.from(
      document.querySelectorAll('.mismatch-alert-actions button')
    ).find((btn) => btn.textContent?.includes('Alle 3 Zuordnungen aufheben')) as HTMLButtonElement;
    removeAllBtn.click();
    await nextTick();
    expect(document.querySelector('[data-testid="tour-date-mismatch-alert"]')).toBeNull();

    app.unmount();
    container.remove();
  });
});
