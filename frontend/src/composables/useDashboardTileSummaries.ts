import { computed, type ComputedRef, type Ref } from 'vue';
import type {
  CalendarEntry,
  DiaryEntry,
  PackingItem,
  ScheduleItem,
  ShoppingItem,
  Spot,
  TodoItem,
  TravelItem,
  Trip,
  User,
} from '../api/types';
import { useExcursionsStore } from '../stores/excursions';
import { useSpotsStore } from '../stores/spots';
import { buildAllEntries } from '../utils/calendarEntries';
import { formatDate as formatDateShared, toLocalDateString } from '../utils/dateFormat';

export interface UseDashboardTileSummariesOptions {
  trip: Ref<Trip | null | undefined> | ComputedRef<Trip | null | undefined>;
  schedule: Ref<ScheduleItem[]>;
  todos: Ref<TodoItem[]>;
  packing: Ref<PackingItem[]>;
  shopping: Ref<ShoppingItem[]>;
  diaryEntries: Ref<DiaryEntry[]>;
  users: Ref<User[]>;
  travelItems: Ref<TravelItem[]> | ComputedRef<TravelItem[]>;
  accommodations: Ref<Spot[]> | ComputedRef<Spot[]>;
  currentUserId?: Ref<number | undefined> | ComputedRef<number | undefined>;
}

export interface PackingListBreakdown {
  key: string;
  title: string;
  avatar?: string | null;
  total: number;
  checked: number;
}

export interface PackingMemberSuitcase {
  key: string;
  userId: number;
  name: string;
  avatar?: string | null;
  total: number;
  checked: number;
}

export interface UseDashboardTileSummariesReturn {
  upcomingEntries: ComputedRef<CalendarEntry[]>;
  packingTotal: ComputedRef<{ total: number; checked: number }>;
  packingLists: ComputedRef<PackingListBreakdown[]>;
  memberPackingLists: ComputedRef<PackingMemberSuitcase[]>;
  shoppingProgress: ComputedRef<{ total: number; checked: number }>;
  todoProgress: ComputedRef<{ total: number; done: number }>;
  nextTravelItem: ComputedRef<TravelItem | null>;
  currentOrNextAccommodation: ComputedRef<Spot | null>;
  latestDiaryEntry: ComputedRef<DiaryEntry | null>;
  formatDate: (dateStr: string) => string;
}

export function progressOfPacking(listItems: PackingItem[]): { total: number; checked: number } {
  const total = listItems.reduce((sum, item) => sum + item.quantity, 0);
  const checked = listItems.reduce(
    (sum, item) => sum + Math.min(item.packed_count, item.quantity),
    0
  );
  return { total, checked };
}

function hasSpotImage(spot: Spot): boolean {
  return Boolean(spot.image_url?.trim());
}

function compareImagePreference(a: Spot, b: Spot): number {
  return Number(hasSpotImage(b)) - Number(hasSpotImage(a));
}

function earliestUpcomingSpotDate(spot: Spot, today: string): string | null {
  const upcoming = (spot.dates ?? [])
    .map((entry) => entry.date)
    .filter((date) => date >= today)
    .sort((a, b) => a.localeCompare(b));

  return upcoming[0] ?? null;
}

function latestSpotDate(spot: Spot): string | null {
  const dates = (spot.dates ?? []).map((entry) => entry.date).sort((a, b) => b.localeCompare(a));
  return dates[0] ?? null;
}

function selectCurrentOrNextAccommodation(accommodations: Spot[], today: string): Spot | null {
  if (accommodations.length === 0) {
    return null;
  }

  const active = accommodations
    .filter((spot) => {
      if (!spot.start_date || spot.start_date > today) {
        return false;
      }

      if (spot.end_date) {
        return today <= spot.end_date;
      }

      return spot.start_date === today;
    })
    .sort(compareImagePreference);

  if (active.length > 0) {
    return active[0];
  }

  const upcomingByStartDate = accommodations
    .filter((spot) => spot.start_date && spot.start_date >= today)
    .sort(
      (a, b) =>
        (a.start_date ?? '').localeCompare(b.start_date ?? '') || compareImagePreference(a, b)
    );

  if (upcomingByStartDate.length > 0) {
    return upcomingByStartDate[0];
  }

  const upcomingByDates = accommodations
    .map((spot) => ({ spot, nextDate: earliestUpcomingSpotDate(spot, today) }))
    .filter((entry): entry is { spot: Spot; nextDate: string } => entry.nextDate !== null)
    .sort((a, b) => a.nextDate.localeCompare(b.nextDate) || compareImagePreference(a.spot, b.spot));

  if (upcomingByDates.length > 0) {
    return upcomingByDates[0].spot;
  }

  const undated = accommodations
    .filter((spot) => !spot.start_date && !spot.end_date && !(spot.dates && spot.dates.length > 0))
    .sort(compareImagePreference);

  if (undated.length > 0) {
    return undated[0];
  }

  const past = accommodations
    .filter((spot) => Boolean(spot.end_date || spot.start_date || latestSpotDate(spot)))
    .sort((a, b) => {
      const aDate = a.end_date ?? a.start_date ?? latestSpotDate(a) ?? '';
      const bDate = b.end_date ?? b.start_date ?? latestSpotDate(b) ?? '';
      return bDate.localeCompare(aDate) || compareImagePreference(a, b);
    });

  if (past.length > 0) {
    return past[0];
  }

  return [...accommodations].sort(compareImagePreference)[0] ?? null;
}

export function useDashboardTileSummaries(
  options: UseDashboardTileSummariesOptions
): UseDashboardTileSummariesReturn {
  const excursionsStore = useExcursionsStore();
  const spotsStore = useSpotsStore();

  const todayStr = () => toLocalDateString(new Date());

  const UPCOMING_SCHEDULE_LIMIT = 3;

  const upcomingEntries = computed(() =>
    buildAllEntries(
      options.schedule.value,
      options.trip.value ?? null,
      options.todos.value,
      options.travelItems.value,
      excursionsStore.excursions,
      spotsStore.spots
    )
      .filter((e) => e.endDate >= todayStr())
      .sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? '')))
      .slice(0, UPCOMING_SCHEDULE_LIMIT)
  );

  const packingTotal = computed(() => progressOfPacking(options.packing.value));

  const packingLists = computed(() => {
    const shared = {
      key: 'shared',
      title: 'Gemeinsam',
      avatar: '🤝',
      ...progressOfPacking(options.packing.value.filter((item) => item.owner_id == null)),
    };
    const myId = options.currentUserId?.value;
    const perUser = options.users.value.map((user) => ({
      key: `user-${user.id}`,
      title: user.id === myId ? 'Meine Liste' : user.username,
      avatar: user.avatar,
      ...progressOfPacking(options.packing.value.filter((item) => item.owner_id === user.id)),
    }));
    return [...perUser, shared];
  });

  const memberPackingLists = computed<PackingMemberSuitcase[]>(() => {
    const myId = options.currentUserId?.value;
    const orderedUsers = [...options.users.value].sort((a, b) => {
      if (a.id === myId && b.id !== myId) {
        return -1;
      }

      if (b.id === myId && a.id !== myId) {
        return 1;
      }

      return 0;
    });

    return orderedUsers.map((user) => ({
      key: `user-${user.id}`,
      userId: user.id,
      name: user.username?.trim() || 'Mitreisende:r',
      avatar: user.avatar,
      ...progressOfPacking(options.packing.value.filter((item) => item.owner_id === user.id)),
    }));
  });

  const shoppingProgress = computed(() => {
    const total = options.shopping.value.length;
    const checked = options.shopping.value.filter((item) => item.checked).length;
    return { total, checked };
  });

  const todoProgress = computed(() => {
    const total = options.todos.value.length;
    const done = options.todos.value.filter((item) => item.done).length;
    return { total, done };
  });

  const nextTravelItem = computed(
    () =>
      [...options.travelItems.value]
        .filter((item) => item.date && item.date >= todayStr())
        .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''))[0] ?? null
  );

  const currentOrNextAccommodation = computed(() =>
    selectCurrentOrNextAccommodation(options.accommodations.value, todayStr())
  );

  const latestDiaryEntry = computed(
    () =>
      [...options.diaryEntries.value].sort(
        (a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at)
      )[0] ?? null
  );

  function formatDate(dateStr: string) {
    return formatDateShared(dateStr, { includeYear: false });
  }

  return {
    upcomingEntries,
    packingTotal,
    packingLists,
    memberPackingLists,
    shoppingProgress,
    todoProgress,
    nextTravelItem,
    currentOrNextAccommodation,
    latestDiaryEntry,
    formatDate,
  };
}
