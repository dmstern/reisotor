// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import DiaryEntryPicker from './DiaryEntryPicker.vue';
import { useDiaryStore } from '../stores/diary';
import { useTripStore } from '../stores/trip';
import { useToast } from '../composables/useToast';
import type { DiaryEntry } from '../api/types';

vi.mock('../api/client', () => ({
  api: {
    get: vi.fn().mockResolvedValue([]),
  },
}));

class MockEventSource {
  addEventListener() {}
  removeEventListener() {}
  close() {}
}

describe('DiaryEntryPicker', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    window.localStorage.clear();
    vi.stubGlobal('EventSource', MockEventSource);
  });

  function makeEntry(overrides: Partial<DiaryEntry>): DiaryEntry {
    return {
      id: 1,
      trip_id: 1,
      author_id: 1,
      title: 'Standard-Eintrag',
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
      ...overrides,
    };
  }

  it('renders nothing when only drafts or no diary entries exist', async () => {
    const tripStore = useTripStore();
    tripStore.currentTripId = 1;
    const diaryStore = useDiaryStore();
    diaryStore.setEntries([makeEntry({ id: 10, title: 'Geheimer Entwurf', is_draft: 1 })]);

    const container = document.createElement('div');
    const selectedIds = ref<number[]>([]);
    const app = createApp({
      render: () =>
        h(DiaryEntryPicker, {
          idPrefix: 'test-diary',
          modelValue: selectedIds.value,
          'onUpdate:modelValue': (nextIds: number[]) => {
            selectedIds.value = nextIds;
          },
        }),
    });
    app.use(createPinia());
    // Re-set active pinia to ensure same store instance
    setActivePinia(app.config.globalProperties.$pinia);
    const mountedTripStore = useTripStore();
    mountedTripStore.currentTripId = 1;
    const mountedDiaryStore = useDiaryStore();
    mountedDiaryStore.setEntries([makeEntry({ id: 10, title: 'Geheimer Entwurf', is_draft: 1 })]);

    app.mount(container);
    await nextTick();

    expect(container.querySelector('fieldset')).toBeNull();
    app.unmount();
  });

  it('filters out drafts, sorts matching-date entries first with recommended badge, and toggles selection', async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const tripStore = useTripStore();
    tripStore.currentTripId = 1;
    const diaryStore = useDiaryStore();
    diaryStore.setEntries([
      makeEntry({ id: 1, title: 'Alter Tag', date: '2026-08-05', is_draft: 0 }),
      makeEntry({ id: 2, title: 'Passender Tag', date: '2026-08-12', is_draft: 0 }),
      makeEntry({ id: 3, title: 'Entwurf am selben Tag', date: '2026-08-12', is_draft: 1 }),
      makeEntry({ id: 4, title: 'Neuerer Tag', date: '2026-08-14', is_draft: 0 }),
    ]);

    const container = document.createElement('div');
    const selectedIds = ref<number[]>([1]);
    const app = createApp({
      render: () =>
        h(DiaryEntryPicker, {
          idPrefix: 'tour-diary',
          dates: ['2026-08-12'],
          modelValue: selectedIds.value,
          'onUpdate:modelValue': (nextIds: number[]) => {
            selectedIds.value = nextIds;
          },
        }),
    });
    app.use(pinia);
    app.mount(container);
    await nextTick();

    const fieldset = container.querySelector('fieldset');
    expect(fieldset).not.toBeNull();
    expect(fieldset?.classList.contains('is-open')).toBe(true);
    expect(container.textContent).toContain('(1 zugeordnet)');
    expect(container.textContent).not.toContain('Entwurf am selben Tag');

    const names = Array.from(container.querySelectorAll('.dropdown-item-label')).map((element) =>
      element.textContent?.trim()
    );
    expect(names).toEqual(['Passender Tag', 'Neuerer Tag', 'Alter Tag']);
    expect(container.textContent).toContain('Empfohlen – gleicher Tag');
    expect(container.textContent).toContain('14.08.2026');

    const checkbox = container.querySelector('#tour-diary-2') as HTMLInputElement | null;
    expect(checkbox).not.toBeNull();
    checkbox!.checked = true;
    checkbox!.dispatchEvent(new Event('change'));
    await nextTick();

    expect(selectedIds.value).toEqual([1, 2]);
    app.unmount();
  });

  it('shows QuickRecommendationBar with toggle, dismiss, and accept-all', async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const tripStore = useTripStore();
    tripStore.currentTripId = 1;
    const diaryStore = useDiaryStore();
    diaryStore.setEntries([
      makeEntry({ id: 1, title: 'Morgenrunde', date: '2026-08-12', is_draft: 0 }),
      makeEntry({ id: 2, title: 'Abendessen', date: '2026-08-12', is_draft: 0 }),
      makeEntry({ id: 3, title: 'Anderer Tag', date: '2026-08-15', is_draft: 0 }),
    ]);

    const container = document.createElement('div');
    const selectedIds = ref<number[]>([]);
    const app = createApp({
      render: () =>
        h(DiaryEntryPicker, {
          idPrefix: 'spot-diary',
          dates: ['2026-08-12'],
          modelValue: selectedIds.value,
          'onUpdate:modelValue': (nextIds: number[]) => {
            selectedIds.value = nextIds;
          },
        }),
    });
    app.use(pinia);
    app.mount(container);
    await nextTick();

    const recBar = container.querySelector('.quick-rec-bar');
    expect(recBar).not.toBeNull();
    expect(recBar?.textContent).toContain('Morgenrunde');
    expect(recBar?.textContent).toContain('Abendessen');
    expect(recBar?.textContent).not.toContain('Anderer Tag');

    // Toggle first pill (id 2 - newest first) -> accepted
    const firstPillMain = recBar?.querySelector('.quick-rec-pill__main') as HTMLButtonElement;
    firstPillMain.click();
    await nextTick();
    expect(selectedIds.value).toEqual([2]);
    expect(firstPillMain.closest('.quick-rec-pill')?.classList.contains('is-accepted')).toBe(true);

    // Accept all remaining
    const acceptAllBtn = recBar?.querySelector('.quick-rec-bar__accept-all') as HTMLButtonElement;
    expect(acceptAllBtn).not.toBeNull();
    acceptAllBtn.click();
    await nextTick();
    expect(selectedIds.value).toEqual([2, 1]);
    expect(recBar?.querySelector('.quick-rec-bar__accept-all')).toBeNull();

    // Unselect and dismiss second pill (id 1)
    const pillMains = recBar?.querySelectorAll(
      '.quick-rec-pill__main'
    ) as NodeListOf<HTMLButtonElement>;
    pillMains[1].click();
    await nextTick();
    expect(selectedIds.value).toEqual([2]);

    const dismissBtn = recBar?.querySelector('.quick-rec-pill__dismiss') as HTMLButtonElement;
    expect(dismissBtn).not.toBeNull();
    dismissBtn.click();
    await nextTick();
    expect(recBar?.textContent).not.toContain('Morgenrunde');
    app.unmount();
  });

  it('shows DateMismatchAlert, supports single/all removal, dismiss with localStorage + undo toast, and re-shows on new mismatch', async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const tripStore = useTripStore();
    tripStore.currentTripId = 1;
    const diaryStore = useDiaryStore();
    diaryStore.setEntries([
      makeEntry({ id: 1, title: 'Falscher Tag 1', date: '2026-08-20', is_draft: 0 }),
      makeEntry({ id: 2, title: 'Falscher Tag 2', date: '2026-08-21', is_draft: 0 }),
      makeEntry({ id: 3, title: 'Falscher Tag 3', date: '2026-08-22', is_draft: 0 }),
    ]);

    const container = document.createElement('div');
    const selectedIds = ref<number[]>([1, 2]);
    const app = createApp({
      render: () =>
        h(DiaryEntryPicker, {
          idPrefix: 'spot-diary',
          mismatchScope: 'spot:1:99',
          dates: ['2026-08-12'],
          modelValue: selectedIds.value,
          'onUpdate:modelValue': (nextIds: number[]) => {
            selectedIds.value = nextIds;
          },
        }),
    });
    app.use(pinia);
    app.mount(container);
    await nextTick();

    const alert = container.querySelector('[data-testid="diary-entry-date-mismatch-alert"]');
    expect(alert).not.toBeNull();
    expect(alert?.textContent).toContain('Falscher Tag 1');
    expect(alert?.textContent).toContain('Falscher Tag 2');
    expect(alert?.textContent).toContain('Alle 2 Zuordnungen aufheben');

    // Dismiss alert -> saved to localStorage + undo toast shown
    const dismissBtn = alert?.querySelector(
      'button[aria-label="Datums-Hinweis ausblenden"]'
    ) as HTMLButtonElement;
    expect(dismissBtn).not.toBeNull();
    dismissBtn.click();
    await nextTick();
    expect(container.querySelector('[data-testid="diary-entry-date-mismatch-alert"]')).toBeNull();

    const { toasts } = useToast();
    expect(toasts.value.length).toBeGreaterThan(0);
    const lastToast = toasts.value[toasts.value.length - 1];
    expect(lastToast.action?.label).toBe('Wieder anzeigen');

    // Adding a new mismatch shows alert again automatically
    selectedIds.value = [1, 2, 3];
    await nextTick();
    const reappeared = container.querySelector('[data-testid="diary-entry-date-mismatch-alert"]');
    expect(reappeared).not.toBeNull();
    expect(reappeared?.textContent).toContain('Falscher Tag 3');
    expect(reappeared?.textContent).not.toContain('Falscher Tag 1');

    // Undo toast restores dismissed items
    lastToast.action!.onClick?.();
    await nextTick();
    const restored = container.querySelector('[data-testid="diary-entry-date-mismatch-alert"]');
    expect(restored?.textContent).toContain('Falscher Tag 1');
    expect(restored?.textContent).toContain('Alle 3 Zuordnungen aufheben');

    // Remove single mismatch
    const removeOneBtn = restored?.querySelector(
      'button[aria-label="Zuordnung zu Falscher Tag 1 aufheben"]'
    ) as HTMLButtonElement;
    removeOneBtn.click();
    await nextTick();
    expect(selectedIds.value).toEqual([2, 3]);

    // Remove all remaining mismatches
    const removeAllBtn = Array.from(
      container.querySelectorAll('.mismatch-alert-actions button')
    ).find((btn) => btn.textContent?.includes('Alle 2 Zuordnungen aufheben')) as HTMLButtonElement;
    removeAllBtn.click();
    await nextTick();
    expect(selectedIds.value).toEqual([]);
    expect(container.querySelector('[data-testid="diary-entry-date-mismatch-alert"]')).toBeNull();
    app.unmount();
  });

  it('does not warn for entries inside allowedDateRanges and respects showRecommendations/showMismatchAlert=false', async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const tripStore = useTripStore();
    tripStore.currentTripId = 1;
    const diaryStore = useDiaryStore();
    diaryStore.setEntries([
      makeEntry({ id: 1, title: 'Im Aufenthalt', date: '2026-08-13', is_draft: 0 }),
      makeEntry({ id: 2, title: 'Am Check-in', date: '2026-08-10', is_draft: 0 }),
      makeEntry({ id: 3, title: 'Außerhalb', date: '2026-08-25', is_draft: 0 }),
    ]);

    const container = document.createElement('div');
    const selectedIds = ref<number[]>([1]);
    const app = createApp({
      render: () =>
        h(DiaryEntryPicker, {
          idPrefix: 'acc-diary',
          dates: ['2026-08-10'],
          allowedDateRanges: [{ start: '2026-08-10', end: '2026-08-17' }],
          modelValue: selectedIds.value,
          'onUpdate:modelValue': (nextIds: number[]) => {
            selectedIds.value = nextIds;
          },
        }),
    });
    app.use(pinia);
    app.mount(container);
    await nextTick();

    // Entry inside accommodation stay triggers no alert
    expect(container.querySelector('[data-testid="diary-entry-date-mismatch-alert"]')).toBeNull();

    // Entry outside triggers alert
    selectedIds.value = [1, 3];
    await nextTick();
    const alert = container.querySelector('[data-testid="diary-entry-date-mismatch-alert"]');
    expect(alert).not.toBeNull();
    expect(alert?.textContent).toContain('Außerhalb');
    expect(alert?.textContent).not.toContain('Im Aufenthalt');
    app.unmount();

    // Hidden when showRecommendations=false and showMismatchAlert=false
    const hiddenContainer = document.createElement('div');
    const hiddenApp = createApp({
      render: () =>
        h(DiaryEntryPicker, {
          idPrefix: 'tour-diary',
          dates: ['2026-08-10'],
          showRecommendations: false,
          showMismatchAlert: false,
          modelValue: [3],
        }),
    });
    hiddenApp.use(pinia);
    hiddenApp.mount(hiddenContainer);
    await nextTick();

    expect(hiddenContainer.querySelector('.quick-rec-bar')).toBeNull();
    expect(
      hiddenContainer.querySelector('[data-testid="diary-entry-date-mismatch-alert"]')
    ).toBeNull();
    hiddenApp.unmount();
  });
});
