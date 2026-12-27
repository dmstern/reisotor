import type { Excursion, IdeaRole, ScheduleItem, Spot, SpotStatusFilter } from '../api/types';

export interface ScheduledSpotItem {
  id: string | number;
  date: string;
  done: boolean;
  type: 'spotDate' | 'schedule' | 'tour' | 'prop';
  sourceId: number;
  title?: string;
  /** Nur bei type 'tour': Reiserolle (Anreise/Abreise/Weiterreise) bzw. null für Ausflüge. */
  role?: IdeaRole | null;
}

export interface SpotStatusOptions {
  excursions?: readonly Excursion[];
  scheduleItems?: readonly ScheduleItem[];
  fallbackDate?: string | null;
}

export interface SpotStatusSummary {
  scheduledItems: ScheduledSpotItem[];
  earliestDate: string | null;
  totalItemsCount: number;
  doneItemsCount: number;
  allItemsDone: boolean;
  isDone: boolean;
  isPartiallyDone: boolean;
  isPlanned: boolean;
  primaryStatus: SpotStatusFilter;
}

const SINGLE_ITEM_COUNT = 1;

function pickEarlierDate(first: string | null, second: string | null): string | null {
  if (!first) {
    return second;
  }

  if (!second) {
    return first;
  }

  return first < second ? first : second;
}

function collectSpotDateItems(spot: Spot): ScheduledSpotItem[] {
  const result: ScheduledSpotItem[] = [];

  for (const entry of spot.dates ?? []) {
    if (!entry.date) {
      continue;
    }

    result.push({
      id: entry.id,
      date: entry.date,
      done: Boolean(entry.done),
      type: 'spotDate',
      sourceId: entry.id,
      title: spot.title,
    });
  }

  return result;
}

function collectScheduleItemsForSpot(
  spotId: number,
  scheduleItems: readonly ScheduleItem[]
): ScheduledSpotItem[] {
  const result: ScheduledSpotItem[] = [];

  for (const item of scheduleItems) {
    if (item.spot_id !== spotId || !item.date) {
      continue;
    }

    result.push({
      id: `schedule-${item.id}`,
      date: item.date,
      done: Boolean(item.done),
      type: 'schedule',
      sourceId: item.id,
      title: item.title,
    });
  }

  return result;
}

function collectTourItemsForSpot(
  spotId: number,
  excursions: readonly Excursion[]
): ScheduledSpotItem[] {
  const result: ScheduledSpotItem[] = [];

  for (const excursion of excursions) {
    if (!excursion.date || !excursion.spot_ids.includes(spotId)) {
      continue;
    }

    result.push({
      id: `tour-${excursion.id}`,
      date: excursion.date,
      done: Boolean(excursion.done),
      type: 'tour',
      sourceId: excursion.id,
      title: excursion.title,
      role: excursion.role,
    });
  }

  return result;
}

/**
 * Sammelt alle geplanten/besuchten Termine eines Spots aus `spot.dates`,
 * manuell verknüpften Kalender-Terminen, Touren sowie einem optionalen Fallback-Datum.
 */
export function collectScheduledItemsForSpot(
  spot: Spot,
  options?: SpotStatusOptions
): ScheduledSpotItem[] {
  const result: ScheduledSpotItem[] = [
    ...collectSpotDateItems(spot),
    ...collectScheduleItemsForSpot(spot.id, options?.scheduleItems ?? []),
    ...collectTourItemsForSpot(spot.id, options?.excursions ?? []),
  ];

  if (result.length === 0 && options?.fallbackDate) {
    result.push({
      id: `prop-${options.fallbackDate}`,
      date: options.fallbackDate,
      done: Boolean(spot.done),
      type: 'prop',
      sourceId: spot.id,
      title: spot.title,
    });
  }

  const isSingleTour = result.length === SINGLE_ITEM_COUNT && result[0].type === 'tour';

  if (isSingleTour && spot.done) {
    result[0].done = true;
  }

  return result.sort((first, second) => first.date.localeCompare(second.date));
}

/**
 * Leitet den konsistenten Status (`Geplant`, `Ungeplant`, `Gemacht`) sowie alle
 * zugehörigen Zähler und das früheste geplante Datum für einen einzelnen Spot ab.
 */
export function resolveSpotStatus(spot: Spot, options?: SpotStatusOptions): SpotStatusSummary {
  const scheduledItems = collectScheduledItemsForSpot(spot, options);
  const isAccommodation = spot.category === 'Unterkunft';
  const accommodationDate = isAccommodation ? spot.start_date || spot.end_date || null : null;
  const earliestItemDate = scheduledItems[0]?.date ?? null;
  const earliestDate = pickEarlierDate(earliestItemDate, accommodationDate);

  const totalItemsCount = scheduledItems.length;
  const doneItemsCount = scheduledItems.filter((item) => item.done).length;
  const allItemsDone = totalItemsCount > 0 && doneItemsCount === totalItemsCount;

  let isDone: boolean;

  if (isAccommodation) {
    isDone = Boolean(spot.done);
  } else if (totalItemsCount > 0) {
    isDone = allItemsDone;
  } else {
    isDone = Boolean(spot.done);
  }

  const isPartiallyDone =
    !isAccommodation && totalItemsCount > SINGLE_ITEM_COUNT && doneItemsCount > 0 && !allItemsDone;
  const isPlanned = earliestDate != null;

  let primaryStatus: SpotStatusFilter;

  if (isDone) {
    primaryStatus = 'done';
  } else if (isPlanned) {
    primaryStatus = 'planned';
  } else {
    primaryStatus = 'unplanned';
  }

  return {
    scheduledItems,
    earliestDate,
    totalItemsCount,
    doneItemsCount,
    allItemsDone,
    isDone,
    isPartiallyDone,
    isPlanned,
    primaryStatus,
  };
}

/**
 * Erstellt eine vorindizierte Status-Map für alle Spots anhand von Touren und Kalender-Terminen.
 */
export function buildSpotStatusMap(
  spots: readonly Spot[],
  excursions: readonly Excursion[],
  scheduleItems: readonly ScheduleItem[] = []
): Map<number, SpotStatusSummary> {
  const excursionsBySpotId = new Map<number, Excursion[]>();

  for (const excursion of excursions) {
    if (!excursion.date) {
      continue;
    }

    for (const spotId of excursion.spot_ids) {
      const list = excursionsBySpotId.get(spotId) ?? [];
      list.push(excursion);
      excursionsBySpotId.set(spotId, list);
    }
  }

  const scheduleBySpotId = new Map<number, ScheduleItem[]>();

  for (const item of scheduleItems) {
    if (item.spot_id == null || !item.date) {
      continue;
    }

    const list = scheduleBySpotId.get(item.spot_id) ?? [];
    list.push(item);
    scheduleBySpotId.set(item.spot_id, list);
  }

  const statusMap = new Map<number, SpotStatusSummary>();

  for (const spot of spots) {
    const summary = resolveSpotStatus(spot, {
      excursions: excursionsBySpotId.get(spot.id) ?? [],
      scheduleItems: scheduleBySpotId.get(spot.id) ?? [],
    });
    statusMap.set(spot.id, summary);
  }

  return statusMap;
}

/**
 * Extrahiert die Map der frühesten geplanten Daten aus einer berechneten Status-Map.
 */
export function extractSpotScheduledDates(
  statusMap: ReadonlyMap<number, SpotStatusSummary>
): Map<number, string> {
  const datesMap = new Map<number, string>();

  for (const [spotId, summary] of statusMap.entries()) {
    if (summary.earliestDate != null) {
      datesMap.set(spotId, summary.earliestDate);
    }
  }

  return datesMap;
}

/**
 * Leitet den Status (`done`, `planned`, `unplanned`) eines einzelnen Eintrags (z. B. Tour oder
 * Reise-Etappe) anhand von `done` und `date` ab.
 */
export function resolveItemStatus(item: {
  done?: boolean | number | null;
  date?: string | null;
}): SpotStatusFilter {
  if (Boolean(item.done)) {
    return 'done';
  }

  if (Boolean(item.date)) {
    return 'planned';
  }

  return 'unplanned';
}

/**
 * Convenience-Helfer zur direkten Ableitung der frühesten geplanten Spot-Daten.
 */
export function buildSpotScheduledDatesMap(
  spots: readonly Spot[],
  excursions: readonly Excursion[],
  scheduleItems: readonly ScheduleItem[] = []
): Map<number, string> {
  return extractSpotScheduledDates(buildSpotStatusMap(spots, excursions, scheduleItems));
}
