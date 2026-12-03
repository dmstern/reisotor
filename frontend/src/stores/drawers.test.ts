// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { nextTick } from 'vue';
import { useDrawersStore } from './drawers';
import router from '../router';

describe('drawers store', () => {
  let matchMediaMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    setActivePinia(createPinia());
    localStorage.clear();
    document.body.style.overflow = '';

    matchMediaMock = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    window.matchMedia = matchMediaMock as unknown as typeof window.matchMedia;
  });

  afterEach(() => {
    document.body.style.overflow = '';
    vi.restoreAllMocks();
  });

  describe('Mobile behavior (<1024px)', () => {
    beforeEach(() => {
      matchMediaMock.mockImplementation((query: string) => ({
        matches: !query.includes('min-width: 1024px'),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));
    });

    it('never locks body scroll when initialized on mobile', () => {
      const store = useDrawersStore();
      expect(document.body.style.overflow).toBe('');
      expect(store.calendarOpen).toBe(false);
    });

    it('ignores stored true preference on mobile so calendar drawer remains closed', () => {
      localStorage.setItem('reisotor-drawer-calendar-open', 'true');
      const store = useDrawersStore();

      expect(store.calendarOpen).toBe(false);
      expect(document.body.style.overflow).toBe('');
    });

    it('does not lock body scroll even if calendarOpen is set to true on mobile', async () => {
      const store = useDrawersStore();
      store.calendarOpen = true;
      await nextTick();

      expect(document.body.style.overflow).toBe('');
      // Does not persist to localStorage on mobile
      expect(localStorage.getItem('reisotor-drawer-calendar-open')).toBeNull();
    });

    it('routes to /calendar on mobile when openCalendar is invoked', () => {
      const pushSpy = vi.spyOn(router, 'push').mockResolvedValue(undefined as never);
      const store = useDrawersStore();

      store.openCalendar();
      expect(pushSpy).toHaveBeenCalledWith('/calendar');
      expect(store.calendarOpen).toBe(false);
    });

    it('routes to /calendar with query param when openCalendar is invoked with date on mobile', () => {
      const pushSpy = vi.spyOn(router, 'push').mockResolvedValue(undefined as never);
      const store = useDrawersStore();

      store.openCalendar('2026-11-05');
      expect(pushSpy).toHaveBeenCalledWith({ path: '/calendar', query: { date: '2026-11-05' } });
      expect(store.calendarTargetDate).toBe('2026-11-05');
      expect(store.calendarOpen).toBe(false);
    });
  });

  describe('Desktop behavior (>=1024px)', () => {
    beforeEach(() => {
      matchMediaMock.mockImplementation((query: string) => ({
        matches: !!query.includes('min-width: 1024px'),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));
    });

    it('defaults calendar to open on desktop without locking body scroll', () => {
      const store = useDrawersStore();
      expect(store.calendarOpen).toBe(true);
      expect(document.body.style.overflow).toBe('');
    });

    it('respects stored desktop preference and persists changes', async () => {
      localStorage.setItem('reisotor-drawer-calendar-open', 'false');
      const store = useDrawersStore();
      expect(store.calendarOpen).toBe(false);

      store.calendarOpen = true;
      await nextTick();
      expect(localStorage.getItem('reisotor-drawer-calendar-open')).toBe('true');
      expect(document.body.style.overflow).toBe('');
    });

    it('sets calendarOpen to true on desktop when openCalendar is invoked', () => {
      const store = useDrawersStore();
      store.calendarOpen = false;

      store.openCalendar();
      expect(store.calendarOpen).toBe(true);
    });

    it('sets calendarTargetDate and calendarOpen on desktop when openCalendar is invoked with date', () => {
      const store = useDrawersStore();
      store.calendarOpen = false;

      store.openCalendar('2026-11-05');
      expect(store.calendarOpen).toBe(true);
      expect(store.calendarTargetDate).toBe('2026-11-05');
    });
  });

  describe('openMapAt and openMapForExcursion', () => {
    it('sets mapFocusKey for spot keys and routes to /excursions', () => {
      const pushSpy = vi.spyOn(router, 'push').mockResolvedValue(undefined as never);
      const store = useDrawersStore();

      store.openMapAt('spot-42');
      expect(store.mapFocusKey).toBe('spot-42');
      expect(store.mapFocusExcursionId).toBeNull();
      expect(pushSpy).toHaveBeenCalledWith('/excursions');
    });

    it('delegates excursion- prefix in openMapAt to openMapForExcursion', () => {
      const pushSpy = vi.spyOn(router, 'push').mockResolvedValue(undefined as never);
      const store = useDrawersStore();

      store.openMapAt('excursion-15');
      expect(store.mapFocusExcursionId).toBe(15);
      expect(store.mapFocusKey).toBeNull();
      expect(pushSpy).toHaveBeenCalledWith('/excursions');
    });

    it('sets mapFocusExcursionId in openMapForExcursion and routes to /excursions', () => {
      const pushSpy = vi.spyOn(router, 'push').mockResolvedValue(undefined as never);
      const store = useDrawersStore();

      store.openMapForExcursion(88);
      expect(store.mapFocusExcursionId).toBe(88);
      expect(store.mapFocusKey).toBeNull();
      expect(pushSpy).toHaveBeenCalledWith('/excursions');
    });

    it('does not redirect to /excursions when already on spot-detail or excursion-spot-detail', async () => {
      const { useAuthStore } = await import('./auth');
      const { useTripStore } = await import('./trip');
      const auth = useAuthStore();
      auth.user = { id: 1, username: 'test', avatar: '🦊' };
      auth.checked = true;
      const tripStore = useTripStore();
      tripStore.trips = [{ id: 1, name: 'Test' } as any];
      tripStore.loaded = true;

      await router.replace({ name: 'spot-detail', params: { tripId: '1', spotId: '42' } });
      const pushSpy = vi.spyOn(router, 'push').mockResolvedValue(undefined as never);
      const store = useDrawersStore();

      store.openMapAt('spot-42');
      expect(pushSpy).not.toHaveBeenCalled();

      await router.replace({
        name: 'excursion-spot-detail',
        params: { tripId: '1', excursionId: '7', spotId: '42' },
      });
      store.openMapAt('spot-42');
      expect(pushSpy).not.toHaveBeenCalled();
    });
  });
});
