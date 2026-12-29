import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { nextTick, reactive, ref, effectScope } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import type { RouteLocationNormalizedLoaded, Router } from 'vue-router';
import { useExcursionsFilter } from './useExcursionsFilter';
import { FILTER_NONE } from '../utils/multiSelectFilter';
import { useSpotsStore } from '../stores/spots';
import { useExcursionsStore } from '../stores/excursions';
import { useScheduleStore } from '../stores/schedule';
import { useLiveSyncStore } from '../stores/liveSync';
import { api } from '../api/client';
import type { Excursion, ScheduleItem, Spot, SpotStatusFilter } from '../api/types';

function createMockSpot(partial: Partial<Spot>): Spot {
  return partial as unknown as Spot;
}

function createMockExcursion(partial: Partial<Excursion>): Excursion {
  return partial as unknown as Excursion;
}

function createMockScheduleItem(partial: Partial<ScheduleItem>): ScheduleItem {
  return partial as unknown as ScheduleItem;
}

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => store.clear(),
  };
}

describe('useExcursionsFilter', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.stubGlobal('localStorage', createMemoryStorage());
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const mockRoute = {
    path: '/trip/1/excursions',
    query: {},
    hash: '',
  } as unknown as RouteLocationNormalizedLoaded;

  const mockRouter = {
    replace: () => Promise.resolve(),
  } as unknown as Router;

  it('erkennt aktive Filter und setzt sie sauber zurück', () => {
    const filter = useExcursionsFilter({
      route: mockRoute,
      router: mockRouter,
    });

    expect(filter.hasActiveFilters.value).toBe(false);

    filter.searchQuery.value = 'Strand';
    expect(filter.hasActiveFilters.value).toBe(true);

    filter.clearAllFilters();
    expect(filter.hasActiveFilters.value).toBe(false);
    expect(filter.searchQuery.value).toBe('');
    expect(filter.categoryFilter.value).toEqual([]);
    expect(filter.statusFilter.value).toEqual([]);
    expect(filter.tourRoleFilter.value).toEqual([]);
  });

  it('filtert Spots nach Kategorie, Status und Suchbegriff', () => {
    const spotsStore = useSpotsStore();

    spotsStore.spots = [
      createMockSpot({
        id: 1,
        trip_id: 1,
        title: 'Traumstrand',
        category: 'Strand',
        lat: 10,
        lng: 10,
        dates: [{ id: 10, trip_id: 1, spot_id: 1, date: '2026-06-15', done: 0, created_at: '' }],
      }),
      createMockSpot({
        id: 2,
        trip_id: 1,
        title: 'Berggipfel',
        category: 'Aussichtspunkt',
        lat: 20,
        lng: 20,
        dates: [],
      }),
    ];

    const filter = useExcursionsFilter({
      route: mockRoute,
      router: mockRouter,
    });

    expect(filter.filteredSpotItems.value.length).toBe(2);

    // Filter nach Kategorie
    filter.categoryFilter.value = ['Strand'];
    expect(filter.filteredSpotItems.value.length).toBe(1);
    expect(filter.filteredSpotItems.value[0].spot.title).toBe('Traumstrand');

    // Filter nach Status 'unplanned' schließt Spot 1 aus
    filter.categoryFilter.value = [];
    filter.statusFilter.value = ['unplanned'];
    expect(filter.filteredSpotItems.value.length).toBe(1);
    expect(filter.filteredSpotItems.value[0].spot.title).toBe('Berggipfel');

    // Suche
    filter.statusFilter.value = [];
    filter.searchQuery.value = 'berg';
    expect(filter.filteredSpotItems.value.length).toBe(1);
    expect(filter.filteredSpotItems.value[0].spot.title).toBe('Berggipfel');
  });

  it('übernimmt group=spots und group=category aus der Route-Query und schaltet auf die Spotansicht (category)', () => {
    const route = {
      path: '/trip/1/excursions',
      query: { group: 'tours' },
      hash: '',
    } as unknown as RouteLocationNormalizedLoaded;

    const filter = useExcursionsFilter({
      route,
      router: mockRouter,
    });

    filter.applyRouteQuery();
    expect(filter.groupMode.value).toBe('tours');

    route.query = { group: 'spots' };
    filter.applyRouteQuery();
    expect(filter.groupMode.value).toBe('category');

    route.query = { group: 'tours' };
    filter.applyRouteQuery();
    expect(filter.groupMode.value).toBe('tours');

    route.query = { group: 'category' };
    filter.applyRouteQuery();
    expect(filter.groupMode.value).toBe('category');

    route.query = { group: 'tracks', category: 'Unterkunft' };
    filter.applyRouteQuery();
    expect(filter.groupMode.value).toBe('tracks');
    expect(filter.categoryFilter.value).toEqual(['Unterkunft']);
  });

  it('bezieht Datumsangaben aus Touren in spotScheduledDates ein und filtert danach als geplant', () => {
    const spotsStore = useSpotsStore();
    const excursionsStore = useExcursionsStore();

    spotsStore.spots = [
      createMockSpot({ id: 10, trip_id: 1, title: 'Museum', category: 'Kultur' }),
      createMockSpot({ id: 20, trip_id: 1, title: 'Park', category: 'Natur' }),
    ];

    excursionsStore.excursions = [
      createMockExcursion({
        id: 5,
        trip_id: 1,
        title: 'Kulturtour',
        date: '2026-08-01',
        spot_ids: [10],
      }),
    ];

    const filter = useExcursionsFilter({
      route: mockRoute,
      router: mockRouter,
    });

    expect(filter.spotScheduledDates.value.get(10)).toBe('2026-08-01');
    expect(filter.spotScheduledDates.value.has(20)).toBe(false);

    filter.statusFilter.value = ['planned'];
    expect(filter.filteredSpotItems.value.length).toBe(1);
    expect(filter.filteredSpotItems.value[0].spot.id).toBe(10);
  });

  it('schließt im Touren-Modus (groupMode=tours) Spots ohne Tour nicht als "Ohne Tour" Gruppe ein (#664)', () => {
    const spotsStore = useSpotsStore();
    const excursionsStore = useExcursionsStore();

    spotsStore.spots = [
      createMockSpot({ id: 1, trip_id: 1, title: 'Zugeordneter Spot', category: 'Kultur' }),
      createMockSpot({ id: 2, trip_id: 1, title: 'Freier Spot', category: 'Natur' }),
    ];

    excursionsStore.excursions = [
      createMockExcursion({
        id: 10,
        trip_id: 1,
        title: 'Tagesausflug',
        spot_ids: [1],
      }),
    ];

    const filter = useExcursionsFilter({
      route: mockRoute,
      router: mockRouter,
    });

    filter.groupMode.value = 'tours';

    // In Touren-Ansicht gibt es nur die Gruppe "Tagesausflug" mit Spot 1.
    // Spot 2 ("Freier Spot") darf nicht in einer "Ohne Tour" Gruppe auftauchen.
    expect(filter.spotGroups.value.length).toBe(1);
    expect(filter.spotGroups.value[0].category).toBe('Tagesausflug');
    expect(filter.spotGroups.value[0].items.length).toBe(1);
    expect(filter.spotGroups.value[0].items[0].spot.id).toBe(1);

    // Wenn keine Touren vorhanden sind, ist spotGroups leer
    excursionsStore.excursions = [];
    expect(filter.spotGroups.value.length).toBe(0);
  });

  it('trennt highlightedSpotIds und highlightedExcursionIds sauber und leert gesehene Highlights beim Moduswechsel', () => {
    const highlightedSpotIds = { value: new Set([99]) };
    const highlightedExcursionIds = { value: new Set([88]) };

    const filter = useExcursionsFilter({
      route: mockRoute,
      router: mockRouter,
      highlightedSpotIds: highlightedSpotIds as never,
      highlightedExcursionIds: highlightedExcursionIds as never,
    });

    filter.markSeenForGroupMode('category');
    expect([...highlightedSpotIds.value]).toEqual([]);
    expect([...highlightedExcursionIds.value]).toEqual([88]);

    filter.markSeenForGroupMode('tours');
    expect([...highlightedExcursionIds.value]).toEqual([]);
  });

  it('löscht LiveSync-Highlights beim Initial-Mount mit Query-Moduswechsel nicht durch doppeltes markSeen', async () => {
    const liveSync = useLiveSyncStore();
    const markSeenSpy = vi
      .spyOn(liveSync, 'markSeen')
      .mockImplementationOnce(() => new Set([42]))
      .mockImplementation(() => new Set());

    const highlightedSpotIds = ref<Set<number>>(new Set());
    const highlightedExcursionIds = ref<Set<number>>(new Set());
    const toursRoute = {
      path: '/trip/1/excursions',
      query: { group: 'tours' },
      hash: '',
    } as unknown as RouteLocationNormalizedLoaded;

    const filter = useExcursionsFilter({
      route: toursRoute,
      router: mockRouter,
      highlightedSpotIds,
      highlightedExcursionIds,
    });

    filter.applyRouteQuery();
    filter.markSeenForGroupMode(filter.groupMode.value);
    await nextTick();

    expect(markSeenSpy).toHaveBeenCalledTimes(1);
    expect(markSeenSpy).toHaveBeenCalledWith('ideas');
    expect([...highlightedExcursionIds.value]).toEqual([42]);

    // Echter Moduswechsel auf Spots und zurück auf Touren leert die gesehenen Highlights
    filter.groupMode.value = 'category';
    await nextTick();
    filter.groupMode.value = 'tours';
    await nextTick();

    expect([...highlightedExcursionIds.value]).toEqual([]);
  });

  it('gruppiert Spots nach Status (Geplant, Ungeplant, Gemacht) und liefert passende Icon-Gruppen', () => {
    const spotsStore = useSpotsStore();

    spotsStore.spots = [
      createMockSpot({
        id: 1,
        trip_id: 1,
        title: 'Abgehakter Strand',
        category: 'Strand',
        done: 1,
        dates: [{ id: 10, trip_id: 1, spot_id: 1, date: '2026-06-15', done: 1, created_at: '' }],
      }),
      createMockSpot({
        id: 2,
        trip_id: 1,
        title: 'Geplantes Museum',
        category: 'Kultur',
        done: 0,
        dates: [{ id: 11, trip_id: 1, spot_id: 2, date: '2026-06-16', done: 0, created_at: '' }],
      }),
      createMockSpot({
        id: 3,
        trip_id: 1,
        title: 'Offener Aussichtspunkt',
        category: 'Aussichtspunkt',
        done: 0,
        dates: [],
      }),
    ];

    const filter = useExcursionsFilter({
      route: mockRoute,
      router: mockRouter,
      tripId: 1,
      userId: 1,
    });

    expect(filter.spotViewMode.value).toBe('list');
    expect(filter.spotGroupBy.value).toBe('none');

    filter.spotGroupBy.value = 'status';
    const groups = filter.spotGroups.value;
    expect(groups.map((grp) => grp.category)).toEqual(['Geplant', 'Ungeplant', 'Gemacht']);
    expect(groups[0].items.map((item) => item.spot.title)).toEqual(['Geplantes Museum']);
    expect(groups[0].iconGroup).toBe('formFields');
    expect(groups[1].items.map((item) => item.spot.title)).toEqual(['Offener Aussichtspunkt']);
    expect(groups[1].iconGroup).toBe('formFields');
    expect(groups[2].items.map((item) => item.spot.title)).toEqual(['Abgehakter Strand']);
    expect(groups[2].iconGroup).toBe('actions');

    filter.spotGroupBy.value = 'none';
    const ungrouped = filter.spotGroups.value;
    expect(ungrouped.length).toBe(1);
    expect(ungrouped[0].category).toBe('');
    expect(ungrouped[0].items.map((item) => item.spot.title)).toEqual([
      'Abgehakter Strand',
      'Geplantes Museum',
      'Offener Aussichtspunkt',
    ]);

    filter.searchQuery.value = 'nicht-vorhanden';
    expect(filter.spotGroups.value).toEqual([]);
  });

  it('lädt Präferenzen aus der DB, respektiert explizite Route-Query-Filter und speichert Änderungen debounced', async () => {
    vi.useFakeTimers();

    const getSpy = vi.spyOn(api, 'get').mockResolvedValue({
      spots_view_mode: 'list',
      spots_group_by: 'status',
      spots_sort_mode: 'likes',
      spots_category_filter: ['Strand'],
      spots_status_filter: ['planned'],
      spots_tour_role_filter: [],
    });
    const putSpy = vi.spyOn(api, 'put').mockResolvedValue({
      spots_view_mode: 'list',
      spots_group_by: 'status',
      spots_sort_mode: 'likes',
      spots_category_filter: ['Strand'],
      spots_status_filter: ['planned'],
      spots_tour_role_filter: ['excursion'],
    });

    const queryRoute = {
      path: '/trip/7/excursions',
      query: { category: 'Unterkunft' },
      hash: '',
    } as unknown as RouteLocationNormalizedLoaded;

    const filter = useExcursionsFilter({
      route: queryRoute,
      router: mockRouter,
      tripId: 7,
      userId: 3,
    });

    filter.applyRouteQuery();
    await filter.loadPreferences();
    await nextTick();

    expect(getSpy).toHaveBeenCalledWith('/trips/7/preferences');
    expect(filter.spotViewMode.value).toBe('list');
    expect(filter.spotGroupBy.value).toBe('status');
    expect(filter.sortMode.value).toBe('likes');
    // Expliziter Query-Filter bleibt erhalten statt von DB überschrieben zu werden
    expect(filter.categoryFilter.value).toEqual(['Unterkunft']);
    expect(filter.statusFilter.value).toEqual(['planned']);
    // Hydration selbst löst keinen PUT aus
    vi.advanceTimersByTime(300);
    expect(putSpy).not.toHaveBeenCalled();

    // Schnelle Nutzeränderungen werden zusammengefasst gespeichert
    filter.spotViewMode.value = 'cards';
    filter.tourRoleFilter.value = ['excursion'];
    await nextTick();
    vi.advanceTimersByTime(250);
    await Promise.resolve();

    expect(putSpy).toHaveBeenCalledTimes(1);
    expect(putSpy).toHaveBeenCalledWith('/trips/7/preferences', {
      spots_view_mode: 'cards',
      spots_group_by: 'status',
      spots_sort_mode: 'likes',
      spots_category_filter: ['Unterkunft'],
      spots_status_filter: ['planned'],
      spots_tour_role_filter: ['excursion'],
    });

    vi.useRealTimers();
    getSpy.mockRestore();
    putSpy.mockRestore();
  });

  it('ignoriert ungültige Preferences-Payloads und flusht offene Debounce-Saves beim Scope-Dispose für die eingefrorene tripId', async () => {
    vi.useFakeTimers();

    const getSpy = vi.spyOn(api, 'get').mockResolvedValue([] as unknown as never);
    const putSpy = vi.spyOn(api, 'put').mockResolvedValue({} as never);

    const scope = effectScope();
    const filter = scope.run(() =>
      useExcursionsFilter({
        route: mockRoute,
        router: mockRouter,
        tripId: 11,
        userId: 2,
      })
    )!;

    await filter.loadPreferences();
    expect(filter.spotViewMode.value).toBe('list');
    expect(filter.spotGroupBy.value).toBe('none');
    expect(filter.sortMode.value).toBe('date');

    filter.spotViewMode.value = 'cards';
    await nextTick();
    // Noch innerhalb des 200ms Debounce-Fensters wird der Scope beendet (z. B. Trip-Wechsel)
    scope.stop();
    await Promise.resolve();

    expect(putSpy).toHaveBeenCalledTimes(1);
    expect(putSpy).toHaveBeenCalledWith(
      '/trips/11/preferences',
      expect.objectContaining({ spots_view_mode: 'cards' })
    );

    vi.useRealTimers();
    getSpy.mockRestore();
    putSpy.mockRestore();
  });

  it('trennt gemachte Spots sauber von Geplant/Ungeplant und erkennt Tour-, Kalender- und Teil-Status konsistent (#934)', () => {
    const spotsStore = useSpotsStore();
    const excursionsStore = useExcursionsStore();
    const scheduleStore = useScheduleStore();

    spotsStore.spots = [
      // 1) Gemacht über spot.dates
      createMockSpot({
        id: 1,
        trip_id: 1,
        title: 'Besuchter Strand',
        category: 'Strand',
        done: 1,
        dates: [{ id: 10, trip_id: 1, spot_id: 1, date: '2026-06-10', done: 1, created_at: '' }],
      }),
      // 2) Gemacht über abgeschlossene Tour (spot.done = 0, aber excursion.done = 1)
      createMockSpot({
        id: 2,
        trip_id: 1,
        title: 'Tour-Station erledigt',
        category: 'Kultur',
        done: 0,
        dates: [],
      }),
      // 3) Gemacht ohne Datum (spot.done = 1, ungeplant)
      createMockSpot({
        id: 3,
        trip_id: 1,
        title: 'Spontan besucht',
        category: 'Essen',
        done: 1,
        dates: [],
      }),
      // 4) Teilweise erledigter Multi-Datum-Spot (Backend setzt spot.done = 1, aber 1 Termin offen) -> Geplant
      createMockSpot({
        id: 4,
        trip_id: 1,
        title: 'Mehrfach-Spot teilweise besucht',
        category: 'Kultur',
        done: 1,
        dates: [
          { id: 11, trip_id: 1, spot_id: 4, date: '2026-06-11', done: 1, created_at: '' },
          { id: 12, trip_id: 1, spot_id: 4, date: '2026-06-15', done: 0, created_at: '' },
        ],
      }),
      // 5) Geplant über manuell verknüpften Kalender-Termin (offen)
      createMockSpot({
        id: 5,
        trip_id: 1,
        title: 'Kalender-Spot offen',
        category: 'Natur',
        done: 0,
        dates: [],
      }),
      // 6) Gemacht über abgehakten Kalender-Termin
      createMockSpot({
        id: 6,
        trip_id: 1,
        title: 'Kalender-Spot erledigt',
        category: 'Natur',
        done: 0,
        dates: [],
      }),
      // 7) Unterkunft mit Zeitraum in erledigter Tour -> bleibt geplant (nicht done)
      createMockSpot({
        id: 7,
        trip_id: 1,
        title: 'Hotel Altstadt',
        category: 'Unterkunft',
        start_date: '2026-06-09',
        end_date: '2026-06-16',
        done: 0,
        dates: [],
      }),
      // 8) Unterkunft ohne Zeitraum -> ungeplant
      createMockSpot({
        id: 8,
        trip_id: 1,
        title: 'Unterkunft ohne Datum',
        category: 'Unterkunft',
        done: 0,
        dates: [],
      }),
    ];

    excursionsStore.excursions = [
      createMockExcursion({
        id: 100,
        trip_id: 1,
        title: 'Abgeschlossene Stadttour',
        date: '2026-06-12',
        done: 1,
        spot_ids: [2, 7],
      }),
    ];

    scheduleStore.items = [
      createMockScheduleItem({
        id: 201,
        trip_id: 1,
        date: '2026-06-13',
        title: 'Wanderung',
        spot_id: 5,
        done: 0,
      }),
      createMockScheduleItem({
        id: 202,
        trip_id: 1,
        date: '2026-06-14',
        title: 'Botanischer Garten',
        spot_id: 6,
        done: 1,
      }),
    ];

    const filter = useExcursionsFilter({
      route: mockRoute,
      router: mockRouter,
      tripId: 1,
      userId: 1,
    });

    // Geplante Daten aus allen Quellen vorhanden
    expect(filter.spotScheduledDates.value.get(5)).toBe('2026-06-13');
    expect(filter.spotScheduledDates.value.get(7)).toBe('2026-06-09');
    expect(filter.spotScheduledDates.value.has(8)).toBe(false);

    // Status-Gruppierung liefert alle drei Gruppen (ExcursionCategoryNav sichtbar)
    filter.spotGroupBy.value = 'status';
    expect(filter.spotGroups.value.map((grp) => grp.category)).toEqual([
      'Geplant',
      'Ungeplant',
      'Gemacht',
    ]);
    expect(filter.spotGroups.value[0].items.map((item) => item.spot.id)).toEqual([7, 4, 5]);
    expect(filter.spotGroups.value[1].items.map((item) => item.spot.id)).toEqual([8]);
    expect(filter.spotGroups.value[2].items.map((item) => item.spot.id)).toEqual([1, 2, 6, 3]);

    // Filterung entspricht exakt der Gruppierung
    filter.statusFilter.value = ['planned'];
    expect(filter.filteredSpotItems.value.map((item) => item.spot.id)).toEqual([4, 5, 7]);

    filter.statusFilter.value = ['unplanned'];
    expect(filter.filteredSpotItems.value.map((item) => item.spot.id)).toEqual([8]);

    filter.statusFilter.value = ['done'];
    expect(filter.filteredSpotItems.value.map((item) => item.spot.id)).toEqual([1, 2, 3, 6]);

    filter.statusFilter.value = ['planned', 'done'];
    expect(filter.filteredSpotItems.value.map((item) => item.spot.id)).toEqual([
      1, 2, 3, 4, 5, 6, 7,
    ]);
  });

  it('findet Spots anhand ihres Vegan-Status über die Textsuche (vegan, rein vegan, vegane optionen)', () => {
    const spotsStore = useSpotsStore();
    spotsStore.spots = [
      createMockSpot({
        id: 1,
        trip_id: 1,
        title: 'Bistro Grün',
        category: 'Restaurant',
        vegan: 'only',
      }),
      createMockSpot({ id: 2, trip_id: 1, title: 'Eiscafé Nord', category: 'Café', vegan: 'yes' }),
      createMockSpot({
        id: 3,
        trip_id: 1,
        title: 'Steakhaus',
        category: 'Restaurant',
        vegan: null,
      }),
    ];

    const filter = useExcursionsFilter({
      route: mockRoute,
      router: mockRouter,
    });

    filter.searchQuery.value = 'vegan';
    expect(filter.filteredSpotItems.value.map((item) => item.spot.id)).toEqual([1, 2]);

    filter.searchQuery.value = 'rein vegan';
    expect(filter.filteredSpotItems.value.map((item) => item.spot.id)).toEqual([1]);

    filter.searchQuery.value = 'vegane optionen';
    expect(filter.filteredSpotItems.value.map((item) => item.spot.id)).toEqual([2]);
  });

  it('findet Spots anhand ihres Barrierefreiheits-Status über die Textsuche (barrierefrei, rollstuhlgerecht, stufenlos, teilweise)', () => {
    const spotsStore = useSpotsStore();
    spotsStore.spots = [
      createMockSpot({
        id: 1,
        trip_id: 1,
        title: 'Museum Nord',
        category: 'Museum',
        wheelchair: 'yes',
      }),
      createMockSpot({
        id: 2,
        trip_id: 1,
        title: 'Café Süd',
        category: 'Café',
        wheelchair: 'limited',
      }),
      createMockSpot({
        id: 3,
        trip_id: 1,
        title: 'Aussichtsturm',
        category: 'Sehenswürdigkeit',
        wheelchair: null,
      }),
    ];

    const filter = useExcursionsFilter({
      route: mockRoute,
      router: mockRouter,
    });

    filter.searchQuery.value = 'barrierefrei';
    expect(filter.filteredSpotItems.value.map((item) => item.spot.id)).toEqual([1, 2]);

    filter.searchQuery.value = 'stufenlos';
    expect(filter.filteredSpotItems.value.map((item) => item.spot.id)).toEqual([1]);

    filter.searchQuery.value = 'teilweise barrierefrei';
    expect(filter.filteredSpotItems.value.map((item) => item.spot.id)).toEqual([2]);

    filter.searchQuery.value = 'rollstuhlgerecht';
    expect(filter.filteredSpotItems.value.map((item) => item.spot.id)).toEqual([1, 2]);
  });

  it('filtert eigene Spots nach veganFilter/wheelchairFilter und behält nearbyMatchedSpotIds bei Tippfehlern', () => {
    const spotsStore = useSpotsStore();
    spotsStore.spots = [
      createMockSpot({
        id: 1,
        trip_id: 1,
        title: 'Grüner Garten',
        category: 'Restaurant',
        vegan: 'only',
        wheelchair: 'yes',
      }),
      createMockSpot({
        id: 2,
        trip_id: 1,
        title: 'Markthalle',
        category: 'Restaurant',
        vegan: 'yes',
        wheelchair: 'limited',
      }),
      createMockSpot({
        id: 3,
        trip_id: 1,
        title: 'Steakhouse',
        category: 'Restaurant',
        vegan: null,
        wheelchair: null,
      }),
    ];

    const veganFilter = ref<'all' | 'yes' | 'only'>('all');
    const wheelchairFilter = ref<'all' | 'yes' | 'limited'>('all');
    const nearbyMatchedSpotIds = ref<ReadonlySet<number>>(new Set([2]));

    const filter = useExcursionsFilter({
      route: mockRoute,
      router: mockRouter,
      veganFilter,
      wheelchairFilter,
      nearbyMatchedSpotIds,
    });

    veganFilter.value = 'only';
    expect(filter.filteredSpotItems.value.map((item) => item.spot.id)).toEqual([1]);
    expect(filter.hasActiveFilters.value).toBe(true);

    veganFilter.value = 'yes';
    expect(filter.filteredSpotItems.value.map((item) => item.spot.id)).toEqual([1, 2]);

    veganFilter.value = 'all';
    wheelchairFilter.value = 'yes';
    expect(filter.filteredSpotItems.value.map((item) => item.spot.id)).toEqual([1]);

    wheelchairFilter.value = 'limited';
    expect(filter.filteredSpotItems.value.map((item) => item.spot.id)).toEqual([1, 2]);

    wheelchairFilter.value = 'all';
    filter.searchQuery.value = 'time out markte';
    expect(filter.filteredSpotItems.value.map((item) => item.spot.id)).toEqual([2]);
  });

  it('filtert im Touren-Modus direkt nach Tour-Status, Tour-Typ und Suche ohne einzelne Spots auszublenden', () => {
    const spotsStore = useSpotsStore();
    const excursionsStore = useExcursionsStore();

    spotsStore.spots = [
      createMockSpot({
        id: 1,
        trip_id: 1,
        title: 'Dom',
        category: 'Kultur',
        vegan: null,
        wheelchair: null,
      }),
      createMockSpot({
        id: 2,
        trip_id: 1,
        title: 'Bistro',
        category: 'Restaurant',
        vegan: 'only',
        wheelchair: 'yes',
      }),
      createMockSpot({
        id: 3,
        trip_id: 1,
        title: 'Bahnhof',
        category: 'Transport',
        vegan: null,
        wheelchair: null,
      }),
    ];

    excursionsStore.excursions = [
      createMockExcursion({
        id: 10,
        trip_id: 1,
        title: 'Altstadt-Runde',
        note: 'Gemütlicher Spaziergang',
        date: '2026-07-01',
        done: 0,
        role: null,
        spot_ids: [1, 2],
      }),
      createMockExcursion({
        id: 11,
        trip_id: 1,
        title: 'Spontane Idee',
        note: null,
        date: null,
        done: 0,
        role: null,
        spot_ids: [2],
      }),
      createMockExcursion({
        id: 12,
        trip_id: 1,
        title: 'Anreise per Zug',
        note: 'ICE',
        date: '2026-06-30',
        done: 1,
        role: 'arrival',
        spot_ids: [3],
      }),
    ];

    const veganFilter = ref<'all' | 'yes' | 'only'>('only');
    const wheelchairFilter = ref<'all' | 'yes' | 'limited'>('yes');

    const filter = useExcursionsFilter({
      route: mockRoute,
      router: mockRouter,
      veganFilter,
      wheelchairFilter,
    });

    filter.groupMode.value = 'tours';
    // Spot-only Filter (Kategorie, Vegan, Barrierefreiheit) dürfen Touren und hasActiveFilters nicht beeinflussen
    filter.categoryFilter.value = ['Natur'];
    expect(filter.hasActiveFilters.value).toBe(false);
    expect(filter.spotGroups.value.map((grp) => grp.category)).toEqual([
      'Anreise per Zug',
      'Altstadt-Runde',
      'Spontane Idee',
    ]);
    expect(filter.spotGroups.value[1].items.map((item) => item.spot.id)).toEqual([1, 2]);

    // Status-Filter auf Touren
    filter.statusFilter.value = ['planned'];
    expect(filter.hasActiveFilters.value).toBe(true);
    expect(filter.spotGroups.value.map((grp) => grp.category)).toEqual(['Altstadt-Runde']);

    filter.statusFilter.value = ['unplanned'];
    expect(filter.spotGroups.value.map((grp) => grp.category)).toEqual(['Spontane Idee']);

    filter.statusFilter.value = ['done'];
    expect(filter.spotGroups.value.map((grp) => grp.category)).toEqual(['Anreise per Zug']);

    // Tour-Typ-Filter
    filter.statusFilter.value = [];
    filter.tourRoleFilter.value = ['arrival'];
    expect(filter.spotGroups.value.map((grp) => grp.category)).toEqual(['Anreise per Zug']);

    // Suche nach Stations-Spot findet Tour und behält ALLE Stationen der Tour bei
    filter.tourRoleFilter.value = [];
    filter.searchQuery.value = 'Dom';
    expect(filter.spotGroups.value.map((grp) => grp.category)).toEqual(['Altstadt-Runde']);
    expect(filter.spotGroups.value[0].items.map((item) => item.spot.id)).toEqual([1, 2]);

    // Suche nach Tour-Notiz
    filter.searchQuery.value = 'Spaziergang';
    expect(filter.spotGroups.value.map((grp) => grp.category)).toEqual(['Altstadt-Runde']);

    // Spot-only Sortiermodi ('distance', 'likes') fallen im Touren-Modus auf 'date' zurück
    filter.searchQuery.value = '';
    filter.sortMode.value = 'distance';
    expect(filter.spotGroups.value.map((grp) => grp.category)).toEqual([
      'Anreise per Zug',
      'Altstadt-Runde',
      'Spontane Idee',
    ]);

    filter.sortMode.value = 'likes';
    expect(filter.spotGroups.value.map((grp) => grp.category)).toEqual([
      'Anreise per Zug',
      'Altstadt-Runde',
      'Spontane Idee',
    ]);

    filter.sortMode.value = 'alpha';
    expect(filter.spotGroups.value.map((grp) => grp.category)).toEqual([
      'Altstadt-Runde',
      'Anreise per Zug',
      'Spontane Idee',
    ]);

    // clearAllFilters im Touren-Modus setzt Touren-Filter zurück, behält aber categoryFilter bei
    filter.searchQuery.value = 'Altstadt';
    filter.statusFilter.value = ['planned'];
    filter.tourRoleFilter.value = ['excursion'];
    filter.clearAllFilters();
    expect(filter.searchQuery.value).toBe('');
    expect(filter.statusFilter.value).toEqual([]);
    expect(filter.tourRoleFilter.value).toEqual([]);
    expect(filter.categoryFilter.value).toEqual(['Natur']);
  });

  it('setzt FILTER_NONE beim Bereinigen der Route-Query nicht durch self-triggered applyRouteQuery zurück', async () => {
    const reactiveRoute = reactive({
      path: '/trip/1/excursions',
      query: { status: 'planned' } as Record<string, string>,
      hash: '',
    });

    const reactiveRouter = {
      replace: vi.fn((to: { query: Record<string, string>; hash?: string }) => {
        reactiveRoute.query = { ...to.query };
        return Promise.resolve();
      }),
    } as unknown as Router;

    const filter = useExcursionsFilter({
      route: reactiveRoute as unknown as RouteLocationNormalizedLoaded,
      router: reactiveRouter,
    });

    filter.applyRouteQuery();
    await nextTick();
    expect(filter.statusFilter.value).toEqual(['planned']);

    filter.statusFilter.value = [FILTER_NONE as SpotStatusFilter];
    await nextTick();
    await nextTick();
    await Promise.resolve();
    await nextTick();

    expect(reactiveRoute.query.status).toBeUndefined();
    expect(filter.statusFilter.value).toEqual([FILTER_NONE]);

    // Externe Query-Änderung wird danach weiterhin übernommen
    reactiveRoute.query = { status: 'done' };
    await nextTick();
    expect(filter.statusFilter.value).toEqual(['done']);
  });
});
