import {
  ref,
  computed,
  watch,
  nextTick,
  getCurrentScope,
  onScopeDispose,
  type Ref,
  type ComputedRef,
} from 'vue';
import type { RouteLocationNormalizedLoaded, Router } from 'vue-router';
import type {
  Excursion,
  IdeaRole,
  Spot,
  SpotGroupBy,
  SpotSortMode,
  SpotStatusFilter,
  SpotViewMode,
  TripUserPreferences,
} from '../api/types';
import { api } from '../api/client';
import {
  TRAVEL_ROLE_META,
  TOUR_ROLE_META,
  TOUR_ROLE_OPTIONS,
  type TourRoleFilterOption,
} from '../utils/travelRole';
import { spotCategoryMeta, SPOT_CATEGORY_SUGGESTIONS } from '../utils/spotCategory';
import { SECTION_ICON_DEFS } from '../utils/sectionIcons';
import { FORM_FIELD_ICONS } from '../utils/formFieldIcons';
import { ACTION_ICONS } from '../utils/actionIcons';
import type { IconDef } from '../utils/icon';
import { usePersistedRef } from './usePersistedRef';
import { useSpotsStore } from '../stores/spots';
import { useExcursionsStore } from '../stores/excursions';
import { useScheduleStore } from '../stores/schedule';
import { useIconStyleStore, type IconGroup } from '../stores/iconStyle';
import { useLiveSyncStore } from '../stores/liveSync';
import { useTripStore } from '../stores/trip';
import { useAuthStore } from '../stores/auth';
import type { SpotAccommodationDistanceInfo } from '../utils/spotAccommodationDistance';
import type { PlaceVeganFilter, PlaceWheelchairFilter } from './usePlaceSearch';
import {
  buildSpotStatusMap,
  extractSpotScheduledDates,
  resolveSpotStatus,
  type SpotStatusSummary,
} from '../utils/spotStatus';

export type SpotsGroupItem = { kind: 'spot'; spot: Spot };

export const STATUS_FILTER_LABEL: Record<SpotStatusFilter, string> = {
  planned: 'Geplant',
  unplanned: 'Ungeplant',
  done: 'Gemacht',
};

export const STATUS_FILTER_ICON: Record<SpotStatusFilter, IconDef> = {
  planned: FORM_FIELD_ICONS.date,
  unplanned: FORM_FIELD_ICONS.note,
  done: ACTION_ICONS.done,
};

export const STATUS_GROUP_ORDER: readonly SpotStatusFilter[] = ['planned', 'unplanned', 'done'];

export const SPOT_GROUP_BY_OPTIONS: readonly { value: SpotGroupBy; label: string }[] = [
  { value: 'category', label: 'Kategorie' },
  { value: 'status', label: 'Status' },
  { value: 'none', label: 'Keine' },
];

export const CATEGORY_GROUP_ORDER = [...new Set(['Unterkunft', ...SPOT_CATEGORY_SUGGESTIONS])];

const PREFERENCES_SAVE_DEBOUNCE_MS = 200;

const VALID_VIEW_MODES = new Set<SpotViewMode>(['cards', 'list']);
const VALID_GROUP_BY_MODES = new Set<SpotGroupBy>(['none', 'category', 'status']);
const VALID_SORT_MODES = new Set<SpotSortMode>(['date', 'alpha', 'likes', 'distance']);

function isValidPreferencesPayload(raw: unknown): raw is TripUserPreferences {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return false;
  }

  const candidate = raw as Partial<TripUserPreferences>;

  return (
    typeof candidate.spots_view_mode === 'string' &&
    VALID_VIEW_MODES.has(candidate.spots_view_mode) &&
    typeof candidate.spots_group_by === 'string' &&
    VALID_GROUP_BY_MODES.has(candidate.spots_group_by) &&
    typeof candidate.spots_sort_mode === 'string' &&
    VALID_SORT_MODES.has(candidate.spots_sort_mode) &&
    Array.isArray(candidate.spots_category_filter) &&
    Array.isArray(candidate.spots_status_filter) &&
    Array.isArray(candidate.spots_tour_role_filter)
  );
}

export function buildSpotAttributeSearchText(spot: Pick<Spot, 'vegan' | 'wheelchair'>): string {
  const parts: string[] = [];

  if (spot.vegan === 'only') {
    parts.push('rein vegan veganes angebot');
  } else if (spot.vegan === 'yes') {
    parts.push('vegane optionen veganes angebot');
  }

  if (spot.wheelchair === 'yes') {
    parts.push('barrierefrei voll barrierefrei rollstuhlgerecht rollstuhlfreundlich stufenlos');
  } else if (spot.wheelchair === 'limited') {
    parts.push('teilweise barrierefrei eingeschränkt barrierefrei barrierearm rollstuhlgerecht');
  }

  return parts.join(' ');
}

export interface UseExcursionsFilterOptions {
  route: RouteLocationNormalizedLoaded;
  router: Router;
  tripId?: number | null;
  userId?: number | null;
  highlightedSpotIds?: Ref<Set<number>>;
  highlightedExcursionIds?: Ref<Set<number>>;
  spotAccommodationDistances?:
    | Ref<Map<number, SpotAccommodationDistanceInfo>>
    | ComputedRef<Map<number, SpotAccommodationDistanceInfo>>;
  veganFilter?: Ref<PlaceVeganFilter>;
  wheelchairFilter?: Ref<PlaceWheelchairFilter>;
  nearbyMatchedSpotIds?: Ref<ReadonlySet<number>> | ComputedRef<ReadonlySet<number>>;
}

export function useExcursionsFilter(options: UseExcursionsFilterOptions) {
  const { route, router, highlightedSpotIds, highlightedExcursionIds } = options;
  const internalDistances = ref<Map<number, SpotAccommodationDistanceInfo>>(new Map());
  const spotAccommodationDistances = options.spotAccommodationDistances ?? internalDistances;

  const spotsStore = useSpotsStore();
  const excursionsStore = useExcursionsStore();
  const scheduleStore = useScheduleStore();
  const iconStyle = useIconStyleStore();
  const liveSync = useLiveSyncStore();
  const tripStore = useTripStore();
  const authStore = useAuthStore();

  const resolvedTripId = computed(() => options.tripId ?? tripStore.currentTripId ?? null);
  const resolvedUserId = computed(() => options.userId ?? authStore.user?.id ?? null);

  function scopedPrefKey(baseKey: string): string {
    const tripId = resolvedTripId.value;
    const userId = resolvedUserId.value;

    if (tripId != null && userId != null) {
      return `${baseKey}-t${tripId}-u${userId}`;
    }

    if (tripId != null) {
      return `${baseKey}-t${tripId}`;
    }

    return baseKey;
  }

  let prefsRevision = 0;
  let isHydratingPreferences = false;
  let isSyncingScopedKey = false;
  let savePreferencesTimer: ReturnType<typeof setTimeout> | null = null;
  let scheduledTripId: number | null = null;
  let activeSaveTripId: number | null = null;
  let isSavingPreferences = false;
  let hasPendingPreferencesSave = false;

  // Verhindert, dass das asynchrone Nachladen von authStore.user (Key-Wechsel in usePersistedRef)
  // einen unbeabsichtigten PUT mit lokalen Default-Werten auslöst.
  watch([resolvedTripId, resolvedUserId], () => {
    isSyncingScopedKey = true;
    void nextTick(() => {
      isSyncingScopedKey = false;
    });
  });

  const spotViewMode = usePersistedRef<SpotViewMode>(
    () => scopedPrefKey('reisotor-excursions-view-mode'),
    'list'
  );

  const spotGroupBy = usePersistedRef<SpotGroupBy>(
    () => scopedPrefKey('reisotor-excursions-group-by'),
    'none'
  );

  const sortMode = usePersistedRef<SpotSortMode>(
    () => scopedPrefKey('reisotor-excursions-sort-mode'),
    'date'
  );

  const groupMode = usePersistedRef<'category' | 'tours' | 'tracks'>(
    'reisotor-excursions-group-mode',
    'category'
  );

  const categoryFilter = usePersistedRef<string[]>(
    () => scopedPrefKey('reisotor-excursions-category-filter'),
    []
  );
  const statusFilter = usePersistedRef<SpotStatusFilter[]>(
    () => scopedPrefKey('reisotor-excursions-status-filter'),
    []
  );
  const tourRoleFilter = usePersistedRef<TourRoleFilterOption[]>(
    () => scopedPrefKey('reisotor-excursions-tour-role-filter'),
    []
  );
  const searchQuery = ref('');

  let lastMarkedMode: 'category' | 'tours' | 'tracks' | null = null;

  function markSeenForGroupMode(mode: 'category' | 'tours' | 'tracks') {
    lastMarkedMode = mode;

    if (mode === 'category') {
      if (!highlightedSpotIds) {
        return;
      }

      highlightedSpotIds.value = liveSync.markSeen('spots');
      return;
    }

    if (mode === 'tours') {
      if (!highlightedExcursionIds) {
        return;
      }

      highlightedExcursionIds.value = liveSync.markSeen('ideas');
    }
  }

  watch(groupMode, (mode) => {
    if (mode === lastMarkedMode) {
      return;
    }

    markSeenForGroupMode(mode);
  });

  const spotStatusMap = computed(() =>
    buildSpotStatusMap(spotsStore.spots, excursionsStore.excursions, scheduleStore.items)
  );

  const spotScheduledDates = computed(() => extractSpotScheduledDates(spotStatusMap.value));

  function resolveItemStatusSummary(item: SpotsGroupItem): SpotStatusSummary {
    return (
      spotStatusMap.value.get(item.spot.id) ??
      resolveSpotStatus(item.spot, {
        excursions: excursionsStore.excursions,
        scheduleItems: scheduleStore.items,
      })
    );
  }

  function itemStatus(item: SpotsGroupItem): 'planned' | 'unplanned' {
    return resolveItemStatusSummary(item).isPlanned ? 'planned' : 'unplanned';
  }

  function itemCategory(item: SpotsGroupItem): string {
    return item.spot.category ?? 'Sonstiges';
  }

  function itemTitle(item: SpotsGroupItem): string {
    return item.spot.title;
  }

  function itemLikeCount(item: SpotsGroupItem): number {
    return spotsStore.likeCountFor(item.spot.id);
  }

  function itemDone(item: SpotsGroupItem): boolean {
    return resolveItemStatusSummary(item).isDone;
  }

  function itemPrimaryStatus(item: SpotsGroupItem): SpotStatusFilter {
    return resolveItemStatusSummary(item).primaryStatus;
  }

  function groupIconDef(category: string): IconDef {
    if (category === 'Unterkunft') {
      return spotCategoryMeta('Unterkunft').tabler;
    }

    return spotCategoryMeta(category).tabler;
  }

  function groupIconColor(grp: {
    category: string;
    excursion: Excursion | null;
  }): string | undefined {
    if (groupMode.value === 'tours' || spotGroupBy.value !== 'category') {
      return undefined;
    }

    return iconStyle.colorizeCategories ? spotCategoryMeta(grp.category).color : undefined;
  }

  function removeCategoryFilter(cat: string) {
    categoryFilter.value = categoryFilter.value.filter((category) => category !== cat);
  }

  function removeStatusFilter(status: 'planned' | 'unplanned' | 'done') {
    statusFilter.value = statusFilter.value.filter((st) => st !== status);
  }

  function removeTourRoleFilter(role: TourRoleFilterOption) {
    tourRoleFilter.value = tourRoleFilter.value.filter((tourRole) => tourRole !== role);
  }

  function tourRoleIconDef(role: TourRoleFilterOption): IconDef {
    return TOUR_ROLE_META[role].tabler;
  }

  function tourRoleLabel(role: TourRoleFilterOption): string {
    return TOUR_ROLE_META[role].label;
  }

  let isSyncingQuery = false;

  function applyRouteQuery() {
    isSyncingQuery = true;
    const query = route.query;

    if (query.group === 'tours') {
      groupMode.value = 'tours';
    } else if (query.group === 'tracks') {
      groupMode.value = 'tracks';
    } else if (query.group === 'category' || query.group === 'spots') {
      groupMode.value = 'category';
    } else if (query.group === 'travel') {
      groupMode.value = 'tours';
    }

    if (query.tourRole) {
      const roles = String(query.tourRole)
        .split(',')
        .filter((roleOption): roleOption is TourRoleFilterOption =>
          TOUR_ROLE_OPTIONS.includes(roleOption as TourRoleFilterOption)
        );
      tourRoleFilter.value = roles;
    } else if (query.group === 'travel') {
      tourRoleFilter.value = ['arrival', 'departure', 'onward'];
    } else {
      tourRoleFilter.value = [];
    }

    if (query.category) {
      categoryFilter.value = String(query.category).split(',').filter(Boolean);

      if (query.group !== 'tours' && query.group !== 'tracks') {
        groupMode.value = 'category';
      }
    } else {
      categoryFilter.value = [];
    }

    if (query.status) {
      statusFilter.value = String(query.status)
        .split(',')
        .filter((statusOption): statusOption is 'planned' | 'unplanned' | 'done' =>
          ['planned', 'unplanned', 'done'].includes(statusOption)
        );
    } else {
      statusFilter.value = [];
    }

    nextTick(() => {
      isSyncingQuery = false;
    });
  }

  function updateRouteQuery() {
    if (isSyncingQuery) {
      return;
    }

    const newQuery: Record<string, string> = {};

    for (const [k, v] of Object.entries(route.query)) {
      if (v != null) {
        newQuery[k] = Array.isArray(v) ? v.join(',') : String(v);
      }
    }

    if (groupMode.value === 'tours') {
      newQuery.group = 'tours';
    } else if (groupMode.value === 'tracks') {
      newQuery.group = 'tracks';
    } else {
      delete newQuery.group;
    }

    if (tourRoleFilter.value.length) {
      newQuery.tourRole = tourRoleFilter.value.join(',');
    } else {
      delete newQuery.tourRole;
    }

    if (categoryFilter.value.length) {
      newQuery.category = categoryFilter.value.join(',');
    } else {
      delete newQuery.category;
    }

    if (statusFilter.value.length) {
      newQuery.status = statusFilter.value.join(',');
    } else {
      delete newQuery.status;
    }

    const currentEntries = Object.entries(route.query);
    const newEntries = Object.entries(newQuery);
    const isDiff =
      currentEntries.length !== newEntries.length ||
      newEntries.some(([k, v]) => route.query[k] !== v);

    if (isDiff) {
      router.replace({ query: newQuery, hash: route.hash });
    }
  }

  watch([groupMode, tourRoleFilter, categoryFilter, statusFilter], () => {
    updateRouteQuery();
  });

  watch(
    () => route.query,
    () => {
      applyRouteQuery();
    }
  );

  function buildPreferencesPayload(): TripUserPreferences {
    return {
      spots_view_mode: spotViewMode.value,
      spots_group_by: spotGroupBy.value,
      spots_sort_mode: sortMode.value,
      spots_category_filter: [...categoryFilter.value],
      spots_status_filter: [...statusFilter.value],
      spots_tour_role_filter: [...tourRoleFilter.value],
    };
  }

  async function flushSavePreferences(targetTripId: number) {
    if (isSavingPreferences && activeSaveTripId === targetTripId) {
      hasPendingPreferencesSave = true;
      return;
    }

    isSavingPreferences = true;
    activeSaveTripId = targetTripId;

    try {
      while (true) {
        hasPendingPreferencesSave = false;
        const payload = buildPreferencesPayload();

        try {
          await api.put<TripUserPreferences>(`/trips/${targetTripId}/preferences`, payload);
        } catch {
          // Offline-Fallback über localStorage bleibt erhalten
        }

        if (!hasPendingPreferencesSave) {
          break;
        }
      }
    } finally {
      isSavingPreferences = false;
      activeSaveTripId = null;
    }
  }

  function scheduleSavePreferences() {
    const tripId = resolvedTripId.value;

    if (isHydratingPreferences || isSyncingScopedKey || isSyncingQuery || tripId == null) {
      return;
    }

    prefsRevision += 1;
    scheduledTripId = tripId;

    if (savePreferencesTimer) {
      clearTimeout(savePreferencesTimer);
    }

    savePreferencesTimer = setTimeout(() => {
      savePreferencesTimer = null;
      const targetTripId = scheduledTripId;
      scheduledTripId = null;

      if (targetTripId != null) {
        void flushSavePreferences(targetTripId);
      }
    }, PREFERENCES_SAVE_DEBOUNCE_MS);
  }

  if (getCurrentScope()) {
    onScopeDispose(() => {
      if (savePreferencesTimer) {
        clearTimeout(savePreferencesTimer);
        savePreferencesTimer = null;
        const targetTripId = scheduledTripId;
        scheduledTripId = null;

        if (targetTripId != null) {
          void flushSavePreferences(targetTripId);
        }
      }
    });
  }

  async function loadPreferences() {
    const tripId = resolvedTripId.value;

    if (tripId == null) {
      return;
    }

    const startRevision = prefsRevision;

    try {
      const prefs = await api.get<TripUserPreferences>(`/trips/${tripId}/preferences`);

      if (
        prefsRevision !== startRevision ||
        resolvedTripId.value !== tripId ||
        !isValidPreferencesPayload(prefs)
      ) {
        return;
      }

      isHydratingPreferences = true;

      try {
        spotViewMode.value = prefs.spots_view_mode;
        spotGroupBy.value = prefs.spots_group_by;
        sortMode.value = prefs.spots_sort_mode;

        if (!route.query.category) {
          categoryFilter.value = [...prefs.spots_category_filter];
        }

        if (!route.query.status) {
          statusFilter.value = [...prefs.spots_status_filter];
        }

        if (!route.query.tourRole && route.query.group !== 'travel') {
          tourRoleFilter.value = [...prefs.spots_tour_role_filter];
        }

        await nextTick();
      } finally {
        isHydratingPreferences = false;
      }
    } catch {
      // Offline oder noch nicht geladen – lokale Werte bleiben aktiv
    }
  }

  watch(
    [spotViewMode, spotGroupBy, sortMode, categoryFilter, statusFilter, tourRoleFilter],
    () => {
      scheduleSavePreferences();
    },
    { deep: true }
  );

  const hasActiveFilters = computed(() => {
    return (
      searchQuery.value.trim().length > 0 ||
      categoryFilter.value.length > 0 ||
      statusFilter.value.length > 0 ||
      tourRoleFilter.value.length > 0 ||
      (options.veganFilter?.value ?? 'all') !== 'all' ||
      (options.wheelchairFilter?.value ?? 'all') !== 'all'
    );
  });

  function clearAllFilters() {
    searchQuery.value = '';
    categoryFilter.value = [];
    statusFilter.value = [];
    tourRoleFilter.value = [];
  }

  const allSpotItems = computed<SpotsGroupItem[]>(() =>
    spotsStore.spots.map((spot): SpotsGroupItem => ({ kind: 'spot', spot }))
  );

  function tourTitlesForItem(item: SpotsGroupItem): string[] {
    return excursionsStore.excursions
      .filter((e) => e.spot_ids.includes(item.spot.id))
      .map((e) => e.title);
  }

  const filteredSpotItems = computed(() =>
    allSpotItems.value.filter((item) => {
      if (categoryFilter.value.length && !categoryFilter.value.includes(itemCategory(item))) {
        return false;
      }

      if (statusFilter.value.length && !statusFilter.value.includes(itemPrimaryStatus(item))) {
        return false;
      }

      if (tourRoleFilter.value.length) {
        const spotTours = excursionsStore.excursions.filter((e) =>
          e.spot_ids.includes(item.spot.id)
        );
        const matchesTourRole = spotTours.some((tour) =>
          tour.role
            ? tourRoleFilter.value.includes(tour.role)
            : tourRoleFilter.value.includes('excursion')
        );

        if (!matchesTourRole) {
          return false;
        }
      }

      const activeVeganFilter = options.veganFilter?.value ?? 'all';

      if (activeVeganFilter === 'only' && item.spot.vegan !== 'only') {
        return false;
      }

      if (activeVeganFilter === 'yes' && item.spot.vegan !== 'yes' && item.spot.vegan !== 'only') {
        return false;
      }

      const activeWheelchairFilter = options.wheelchairFilter?.value ?? 'all';

      if (activeWheelchairFilter === 'yes' && item.spot.wheelchair !== 'yes') {
        return false;
      }

      if (
        activeWheelchairFilter === 'limited' &&
        item.spot.wheelchair !== 'limited' &&
        item.spot.wheelchair !== 'yes'
      ) {
        return false;
      }

      if (searchQuery.value.trim()) {
        if (options.nearbyMatchedSpotIds?.value.has(item.spot.id)) {
          return true;
        }

        const query = searchQuery.value.trim().toLowerCase();
        const title = itemTitle(item).toLowerCase();
        const category = itemCategory(item).toLowerCase();
        const note = (item.spot.note ?? '').toLowerCase();
        const attributeText = buildSpotAttributeSearchText(item.spot);

        if (
          !title.includes(query) &&
          !category.includes(query) &&
          !note.includes(query) &&
          !attributeText.includes(query)
        ) {
          return false;
        }
      }

      return true;
    })
  );

  function sortedCategoryKeys(categories: Iterable<string>): string[] {
    const set = new Set(categories);
    const known = CATEGORY_GROUP_ORDER.filter((cat) => set.has(cat));
    const custom = [...set]
      .filter((cat) => !CATEGORY_GROUP_ORDER.includes(cat) && cat !== 'Sonstiges')
      .sort();
    return [...known, ...custom, ...(set.has('Sonstiges') ? ['Sonstiges'] : [])];
  }

  function excursionForGroupTitle(title: string): Excursion | null {
    return excursionsStore.excursions.find((e) => e.title === title) ?? null;
  }

  const spotGroups = computed(() => {
    if (groupMode.value === 'tracks') {
      return [];
    }

    const groups = new Map<string, SpotsGroupItem[]>();

    if (groupMode.value === 'tours') {
      const isTourRoleMatch = (role: IdeaRole | null | undefined) => {
        if (!tourRoleFilter.value.length) {
          return true;
        }

        return role
          ? tourRoleFilter.value.includes(role)
          : tourRoleFilter.value.includes('excursion');
      };

      const matchingExcursions = excursionsStore.excursions.filter((ex) =>
        isTourRoleMatch(ex.role)
      );
      const matchingTitles = new Set(matchingExcursions.map((e) => e.title));

      for (const item of filteredSpotItems.value) {
        const keys = tourTitlesForItem(item).filter((tourTitle) => matchingTitles.has(tourTitle));

        for (const key of keys) {
          const list = groups.get(key) ?? [];
          list.push(item);
          groups.set(key, list);
        }
      }

      const query = searchQuery.value.trim().toLowerCase();

      for (const ex of matchingExcursions) {
        if (!groups.has(ex.title)) {
          if (
            !query ||
            ex.title.toLowerCase().includes(query) ||
            (ex.note ?? '').toLowerCase().includes(query)
          ) {
            groups.set(ex.title, []);
          }
        }
      }
    } else {
      for (const item of filteredSpotItems.value) {
        let keys: string[];

        if (spotGroupBy.value === 'none') {
          keys = ['all'];
        } else if (spotGroupBy.value === 'status') {
          keys = [itemPrimaryStatus(item)];
        } else {
          keys = [itemCategory(item)];
        }

        for (const key of keys) {
          const list = groups.get(key) ?? [];
          list.push(item);
          groups.set(key, list);
        }
      }
    }

    for (const [key, list] of groups) {
      const excursion = groupMode.value === 'tours' ? excursionForGroupTitle(key) : null;

      if (excursion) {
        const order = new Map<number, number>();
        excursion.spot_ids.forEach((id, idx) => {
          if (!order.has(id)) {
            order.set(id, idx);
          }
        });
        list.sort((a, b) => {
          const ai = a.kind === 'spot' ? (order.get(a.spot.id) ?? Infinity) : Infinity;
          const bi = b.kind === 'spot' ? (order.get(b.spot.id) ?? Infinity) : Infinity;
          return ai - bi;
        });
      } else {
        list.sort((a, b) => {
          if (sortMode.value === 'date') {
            const dateA = spotScheduledDates.value.get(a.spot.id) || '\uFFFF';
            const dateB = spotScheduledDates.value.get(b.spot.id) || '\uFFFF';
            return dateA.localeCompare(dateB) || itemTitle(a).localeCompare(itemTitle(b));
          }

          if (sortMode.value === 'likes') {
            return itemLikeCount(b) - itemLikeCount(a) || itemTitle(a).localeCompare(itemTitle(b));
          }

          if (sortMode.value === 'distance') {
            const distMap = spotAccommodationDistances?.value;
            const distA = distMap?.get(a.spot.id)?.distanceMeters ?? Infinity;
            const distB = distMap?.get(b.spot.id)?.distanceMeters ?? Infinity;
            return distA - distB || itemTitle(a).localeCompare(itemTitle(b));
          }

          return itemTitle(a).localeCompare(itemTitle(b));
        });
      }
    }

    if (groupMode.value === 'tours') {
      const known = [...groups.keys()].sort((a, b) => {
        if (sortMode.value === 'date') {
          const ea = excursionForGroupTitle(a);
          const eb = excursionForGroupTitle(b);
          const da = ea?.date || '\uFFFF';
          const db = eb?.date || '\uFFFF';
          return da.localeCompare(db) || a.localeCompare(b);
        }

        return a.localeCompare(b);
      });
      return known.map((title) => {
        const excursion = excursionForGroupTitle(title);
        let iconDef = SECTION_ICON_DEFS.excursions;

        if (excursion?.role && TRAVEL_ROLE_META[excursion.role]) {
          iconDef = TRAVEL_ROLE_META[excursion.role].tabler;
        }

        return {
          category: title,
          iconDef,
          iconGroup: 'categories' as IconGroup,
          items: groups.get(title)!,
          excursion,
        };
      });
    }

    if (spotGroupBy.value === 'none') {
      const allItems = groups.get('all') ?? [];

      if (!allItems.length) {
        return [];
      }

      return [
        {
          category: '',
          iconDef: ACTION_ICONS.off,
          iconGroup: 'actions' as IconGroup,
          items: allItems,
          excursion: null as Excursion | null,
        },
      ];
    }

    if (spotGroupBy.value === 'status') {
      return STATUS_GROUP_ORDER.filter((status) => groups.has(status)).map((status) => ({
        category: STATUS_FILTER_LABEL[status],
        iconDef: STATUS_FILTER_ICON[status],
        iconGroup: (status === 'done' ? 'actions' : 'formFields') as IconGroup,
        items: groups.get(status)!,
        excursion: null as Excursion | null,
      }));
    }

    return sortedCategoryKeys(groups.keys()).map((category) => ({
      category,
      iconDef: groupIconDef(category),
      iconGroup: 'categories' as IconGroup,
      items: groups.get(category)!,
      excursion: null as Excursion | null,
    }));
  });

  const filterCategoryOptions = computed(() =>
    sortedCategoryKeys(allSpotItems.value.map(itemCategory))
  );

  function getTourTotalSpotsCount(excursion: Excursion): number {
    if (!excursion.spot_ids.length) {
      return 0;
    }

    const count = spotsStore.spots.filter((spot) => excursion.spot_ids.includes(spot.id)).length;
    return count > 0 ? count : excursion.spot_ids.length;
  }

  function isTourAllSpotsFiltered(excursion: Excursion, itemsCount: number): boolean {
    return itemsCount === 0 && getTourTotalSpotsCount(excursion) > 0 && hasActiveFilters.value;
  }

  function isTourPartiallyFiltered(excursion: Excursion, itemsCount: number): boolean {
    const total = getTourTotalSpotsCount(excursion);
    return itemsCount > 0 && itemsCount < total && hasActiveFilters.value;
  }

  function tourFilterReason(): string {
    const hasSearch = searchQuery.value.trim().length > 0;
    const hasCategoryOrStatus = categoryFilter.value.length > 0 || statusFilter.value.length > 0;

    if (hasCategoryOrStatus && !hasSearch) {
      return 'den Kategorie-/Status-Filter';
    }

    if (hasSearch && !hasCategoryOrStatus) {
      return 'den Suchfilter';
    }

    return 'aktive Filter';
  }

  function tourPartialFilteredPrefix(excursion: Excursion, itemsCount: number): string {
    const total = getTourTotalSpotsCount(excursion);
    const hiddenCount = total - itemsCount;
    const countText =
      hiddenCount === 1 ? 'Ein Spot dieser Tour ist' : 'Einige Spots dieser Tour sind';
    return `${countText} gerade durch ${tourFilterReason()} ausgeblendet – `;
  }

  return {
    spotViewMode,
    spotGroupBy,
    sortMode,
    groupMode,
    categoryFilter,
    statusFilter,
    tourRoleFilter,
    searchQuery,
    spotScheduledDates,
    hasActiveFilters,
    clearAllFilters,
    removeCategoryFilter,
    removeStatusFilter,
    removeTourRoleFilter,
    tourRoleIconDef,
    tourRoleLabel,
    itemStatus,
    itemPrimaryStatus,
    itemCategory,
    itemTitle,
    itemLikeCount,
    itemDone,
    groupIconDef,
    groupIconColor,
    applyRouteQuery,
    updateRouteQuery,
    loadPreferences,
    allSpotItems,
    filteredSpotItems,
    spotGroups,
    filterCategoryOptions,
    excursionForGroupTitle,
    tourTitlesForItem,
    getTourTotalSpotsCount,
    isTourAllSpotsFiltered,
    isTourPartiallyFiltered,
    tourFilterReason,
    tourPartialFilteredPrefix,
    markSeenForGroupMode,
  };
}
