import { db } from './db/index.js';
import {
  daysBetweenIsoDates,
  type BriefingEntry,
  type ReminderChannelConfig,
  type ReminderSettings,
  type TripRow,
} from './reminders.js';

const DEFAULT_TRIP_DURATION_DAYS = 5;
const SHORT_TRIP_MAX_DAYS = 3;
const STANDARD_TRIP_MAX_DAYS = 9;

type PackingStageFocus = 'lay_out' | 'both' | 'pack';

interface SmartPackingStage {
  daysBefore: number;
  label: string;
  focus: PackingStageFocus;
}

const SHORT_TRIP_PACKING_STAGES: readonly SmartPackingStage[] = [
  { daysBefore: 2, label: 'Rauslegen', focus: 'lay_out' },
  { daysBefore: 1, label: 'Einpacken', focus: 'pack' },
];

const STANDARD_TRIP_PACKING_STAGES: readonly SmartPackingStage[] = [
  { daysBefore: 5, label: 'Rauslegen starten', focus: 'lay_out' },
  { daysBefore: 2, label: 'Rauslegen & Einpacken', focus: 'both' },
  { daysBefore: 1, label: 'Koffer-Endspurt', focus: 'pack' },
];

const LONG_TRIP_PACKING_STAGES: readonly SmartPackingStage[] = [
  { daysBefore: 10, label: 'Früh-Check & Rauslegen', focus: 'lay_out' },
  { daysBefore: 4, label: 'Rauslegen abschließen', focus: 'lay_out' },
  { daysBefore: 1, label: 'Koffer-Endspurt', focus: 'pack' },
];

const SHOPPING_LEAD_SHORT_EARLY = 3;
const SHOPPING_LEAD_STANDARD_EARLY = 6;
const SHOPPING_LEAD_LONG_EARLY = 10;
const SHOPPING_LEAD_LONG_LATE = 3;

const SHORT_TRIP_SHOPPING_DAYS: readonly number[] = [SHOPPING_LEAD_SHORT_EARLY, 1];
const STANDARD_TRIP_SHOPPING_DAYS: readonly number[] = [SHOPPING_LEAD_STANDARD_EARLY, 2];
const LONG_TRIP_SHOPPING_DAYS: readonly number[] = [
  SHOPPING_LEAD_LONG_EARLY,
  SHOPPING_LEAD_LONG_LATE,
];

function isAnyChannelEnabled(channel: ReminderChannelConfig): boolean {
  return channel.in_app || channel.push || channel.email;
}

export function calculateTripDurationDays(
  startDate: string,
  endDate: string | null | undefined
): number {
  if (!endDate || !endDate.trim()) {
    return DEFAULT_TRIP_DURATION_DAYS;
  }

  return Math.max(1, daysBetweenIsoDates(startDate, endDate.trim()) + 1);
}

export function getSmartPackingStages(durationDays: number): readonly SmartPackingStage[] {
  if (durationDays <= SHORT_TRIP_MAX_DAYS) {
    return SHORT_TRIP_PACKING_STAGES;
  }

  if (durationDays <= STANDARD_TRIP_MAX_DAYS) {
    return STANDARD_TRIP_PACKING_STAGES;
  }

  return LONG_TRIP_PACKING_STAGES;
}

export function getSmartShoppingDays(durationDays: number): readonly number[] {
  if (durationDays <= SHORT_TRIP_MAX_DAYS) {
    return SHORT_TRIP_SHOPPING_DAYS;
  }

  if (durationDays <= STANDARD_TRIP_MAX_DAYS) {
    return STANDARD_TRIP_SHOPPING_DAYS;
  }

  return LONG_TRIP_SHOPPING_DAYS;
}

function formatThingCount(count: number): string {
  return count === 1 ? '1 Ding' : `${count} Dinge`;
}

function queryPackingProgress(
  tripId: number,
  userId: number
): { unlaidUnits: number; unpackedUnits: number } {
  const row = db
    .prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN COALESCE(quantity, 1) > COALESCE(laid_out_count, 0)
           THEN COALESCE(quantity, 1) - COALESCE(laid_out_count, 0) ELSE 0 END), 0) AS unlaid_units,
         COALESCE(SUM(CASE WHEN COALESCE(quantity, 1) > COALESCE(packed_count, 0)
           THEN COALESCE(quantity, 1) - COALESCE(packed_count, 0) ELSE 0 END), 0) AS unpacked_units
       FROM packing_items
       WHERE trip_id = ? AND deleted_at IS NULL
         AND (owner_id IS NULL OR owner_id = ?)`
    )
    .get(tripId, userId) as { unlaid_units: number; unpacked_units: number } | undefined;

  return {
    unlaidUnits: row?.unlaid_units ?? 0,
    unpackedUnits: row?.unpacked_units ?? 0,
  };
}

function buildPackingReminderText(
  unlaidUnits: number,
  unpackedUnits: number,
  stageLabel: string | null
): string {
  const prefix = stageLabel ? `Packliste (${stageLabel}): ` : 'Packliste: ';

  if (unlaidUnits > 0) {
    return `${prefix}Noch ${formatThingCount(unlaidUnits)} rauszulegen und ${unpackedUnits} einzupacken`;
  }

  return `${prefix}Noch ${formatThingCount(unpackedUnits)} einzupacken`;
}

interface PreTripEvalContext {
  userId: number;
  tripId: number;
  daysUntilDeparture: number;
  durationDays: number;
  settings: ReminderSettings;
}

function evaluatePackingReminder(ctx: PreTripEvalContext): BriefingEntry | null {
  const { userId, tripId, daysUntilDeparture, durationDays, settings } = ctx;

  if (!isAnyChannelEnabled(settings.channels.packing)) {
    return null;
  }

  let stageLabel: string | null = null;
  let requireUnlaid = false;

  if (settings.packing_mode === 'smart') {
    const stage = getSmartPackingStages(durationDays).find(
      (candidate) => candidate.daysBefore === daysUntilDeparture
    );

    if (!stage) {
      return null;
    }

    stageLabel = stage.label;
    requireUnlaid = stage.focus === 'lay_out';
  } else if (!settings.packing_days.includes(daysUntilDeparture)) {
    return null;
  }

  const { unlaidUnits, unpackedUnits } = queryPackingProgress(tripId, userId);

  if (unpackedUnits <= 0) {
    return null;
  }

  if (requireUnlaid && unlaidUnits <= 0) {
    return null;
  }

  return {
    category: 'packing',
    text: buildPackingReminderText(unlaidUnits, unpackedUnits, stageLabel),
    entityId: null,
    targetUrl: `/trip/${tripId}/listen?tab=packing`,
  };
}

function evaluateShoppingAndPreTripTodos(ctx: PreTripEvalContext): BriefingEntry[] {
  const { userId, tripId, daysUntilDeparture, durationDays, settings } = ctx;
  const shoppingEnabled = isAnyChannelEnabled(settings.channels.shopping);
  const todosEnabled = isAnyChannelEnabled(settings.channels.todos);

  if (!shoppingEnabled && !todosEnabled) {
    return [];
  }

  const activeDays =
    settings.shopping_mode === 'smart'
      ? getSmartShoppingDays(durationDays)
      : settings.shopping_days;

  if (!activeDays.includes(daysUntilDeparture)) {
    return [];
  }

  const entries: BriefingEntry[] = [];

  if (shoppingEnabled) {
    const shoppingRow = db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM shopping_items
         WHERE trip_id = ? AND deleted_at IS NULL AND COALESCE(checked, 0) = 0
           AND period = 'before'
           AND (assigned_to_user_id IS NULL OR assigned_to_user_id = ?)`
      )
      .get(tripId, userId) as { cnt: number };

    if (shoppingRow.cnt > 0) {
      const label =
        shoppingRow.cnt === 1
          ? 'Vorab-Einkauf: Noch 1 offener Artikel vor dem Urlaub'
          : `Vorab-Einkauf: Noch ${shoppingRow.cnt} offene Artikel vor dem Urlaub`;
      entries.push({
        category: 'shopping',
        text: label,
        entityId: null,
        targetUrl: `/trip/${tripId}/listen?tab=shopping`,
      });
    }
  }

  if (todosEnabled) {
    const todoRow = db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM todo_items
         WHERE trip_id = ? AND deleted_at IS NULL AND COALESCE(done, 0) = 0
           AND period = 'before'
           AND (due_date IS NULL OR due_date = '')
           AND (assigned_to_user_id IS NULL OR assigned_to_user_id = ?)`
      )
      .get(tripId, userId) as { cnt: number };

    if (todoRow.cnt > 0) {
      const label =
        todoRow.cnt === 1
          ? 'Vorab-ToDos: Noch 1 offene Aufgabe vor dem Urlaub'
          : `Vorab-ToDos: Noch ${todoRow.cnt} offene Aufgaben vor dem Urlaub`;
      entries.push({
        category: 'todos',
        text: label,
        entityId: null,
        targetUrl: `/trip/${tripId}/listen?tab=todo`,
      });
    }
  }

  return entries;
}

/** Ermittelt zustands- und reisedauerabhängige Vorab-Erinnerungen für Packliste,
 *  Vorab-Einkäufe und datumlose Vorab-ToDos vor Urlaubsbeginn. */
export function collectSmartPreTripEntries(
  userId: number,
  trip: TripRow,
  localDate: string,
  settings: ReminderSettings
): BriefingEntry[] {
  if (!trip.start_date) {
    return [];
  }

  const daysUntilDeparture = daysBetweenIsoDates(localDate, trip.start_date);

  if (daysUntilDeparture < 0) {
    return [];
  }

  const durationDays = calculateTripDurationDays(trip.start_date, trip.end_date);
  const ctx: PreTripEvalContext = {
    userId,
    tripId: trip.id,
    daysUntilDeparture,
    durationDays,
    settings,
  };
  const entries: BriefingEntry[] = [];

  const packingEntry = evaluatePackingReminder(ctx);

  if (packingEntry) {
    entries.push(packingEntry);
  }

  entries.push(...evaluateShoppingAndPreTripTodos(ctx));

  return entries;
}
