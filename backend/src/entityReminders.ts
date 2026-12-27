import { db } from './db/index.js';
import {
  addDaysToIsoDate,
  daysBetweenIsoDates,
  parseTimeToMinutes,
  type ReminderSettings,
  type TripRow,
} from './reminders.js';

export const ENTITY_REMINDER_DOMAINS = ['schedule', 'ideas', 'todos', 'spots'] as const;
export type EntityReminderDomain = (typeof ENTITY_REMINDER_DOMAINS)[number];

export interface OffsetMinutesReminderRule {
  type: 'offset_minutes';
  minutes: number;
}

export interface DayOffsetTimeReminderRule {
  type: 'day_offset_time';
  days_before: number;
  time: string;
}

export type EntityReminderRule = OffsetMinutesReminderRule | DayOffsetTimeReminderRule;

export interface EntityReminderRecord {
  domain: EntityReminderDomain;
  entity_id: number;
  trip_id: number;
  reminders: EntityReminderRule[];
  updated_at: string;
}

export interface DueEntityReminder {
  domain: EntityReminderDomain;
  entityId: number;
  dedupKey: string;
  title: string;
  body: string;
  targetUrl: string;
}

export const MAX_ENTITY_REMINDERS = 5;
const MAX_OFFSET_MINUTES = 10080;
const MAX_DAYS_BEFORE = 365;
const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR;
const ENTITY_REMINDER_CATCHUP_MINUTES = 30;

interface EntityReminderRow {
  domain: string;
  entity_id: number;
  trip_id: number;
  reminders_json: string;
  updated_at: string;
}

interface EntityOccurrence {
  date: string;
  time: string | null;
  title: string;
  bodyPrefix: string;
  targetUrl: string;
}

export function isEntityReminderDomain(value: string): value is EntityReminderDomain {
  return (ENTITY_REMINDER_DOMAINS as readonly string[]).includes(value);
}

export function buildEntityOverrideKey(domain: EntityReminderDomain, entityId: number): string {
  return `${domain}:${entityId}`;
}

function serializeRuleKey(rule: EntityReminderRule): string {
  if (rule.type === 'offset_minutes') {
    return `offset:${rule.minutes}`;
  }

  return `day:${rule.days_before}:${rule.time}`;
}

export function validateEntityReminderRules(
  raw: unknown
): { ok: true; rules: EntityReminderRule[] } | { ok: false; error: string } {
  if (!Array.isArray(raw)) {
    return { ok: false, error: 'Erinnerungsregeln müssen ein Array sein' };
  }

  if (raw.length > MAX_ENTITY_REMINDERS) {
    return {
      ok: false,
      error: `Maximal ${MAX_ENTITY_REMINDERS} Erinnerungen pro Element erlaubt`,
    };
  }

  const normalized: EntityReminderRule[] = [];
  const seen = new Set<string>();

  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { ok: false, error: 'Ungültige Erinnerungsregel' };
    }

    const obj = item as Record<string, unknown>;

    if (obj.type === 'offset_minutes') {
      const mins = obj.minutes;

      if (
        typeof mins !== 'number' ||
        !Number.isInteger(mins) ||
        mins < 0 ||
        mins > MAX_OFFSET_MINUTES
      ) {
        return { ok: false, error: 'Ungültiger Minuten-Vorlauf (0–10080 erwartet)' };
      }

      const rule: OffsetMinutesReminderRule = { type: 'offset_minutes', minutes: mins };
      const key = serializeRuleKey(rule);

      if (!seen.has(key)) {
        seen.add(key);
        normalized.push(rule);
      }

      continue;
    }

    if (obj.type === 'day_offset_time') {
      const daysBefore = obj.days_before;
      const time = obj.time;

      if (
        typeof daysBefore !== 'number' ||
        !Number.isInteger(daysBefore) ||
        daysBefore < 0 ||
        daysBefore > MAX_DAYS_BEFORE
      ) {
        return { ok: false, error: 'Ungültiger Tages-Vorlauf (0–365 erwartet)' };
      }

      if (typeof time !== 'string' || parseTimeToMinutes(time) == null) {
        return { ok: false, error: 'Ungültige Uhrzeit in Erinnerungsregel (HH:MM erwartet)' };
      }

      const rule: DayOffsetTimeReminderRule = {
        type: 'day_offset_time',
        days_before: daysBefore,
        time: time.trim(),
      };
      const key = serializeRuleKey(rule);

      if (!seen.has(key)) {
        seen.add(key);
        normalized.push(rule);
      }

      continue;
    }

    return { ok: false, error: 'Unbekannter Erinnerungs-Typ' };
  }

  return { ok: true, rules: normalized };
}

function parseStoredRules(rawJson: string): EntityReminderRule[] {
  try {
    const parsed = JSON.parse(rawJson);
    const checked = validateEntityReminderRules(parsed);
    return checked.ok ? checked.rules : [];
  } catch {
    return [];
  }
}

export function listEntityRemindersForTrip(userId: number, tripId: number): EntityReminderRecord[] {
  const rows = db
    .prepare(
      `SELECT domain, entity_id, trip_id, reminders_json, updated_at
       FROM user_entity_reminders
       WHERE user_id = ? AND trip_id = ?
       ORDER BY domain ASC, entity_id ASC`
    )
    .all(userId, tripId) as EntityReminderRow[];

  const result: EntityReminderRecord[] = [];

  for (const row of rows) {
    if (!isEntityReminderDomain(row.domain)) {
      continue;
    }

    result.push({
      domain: row.domain,
      entity_id: row.entity_id,
      trip_id: row.trip_id,
      reminders: parseStoredRules(row.reminders_json),
      updated_at: row.updated_at,
    });
  }

  return result;
}

export function getEntityReminderMapForTrip(
  userId: number,
  tripId: number
): Map<string, EntityReminderRule[]> {
  const records = listEntityRemindersForTrip(userId, tripId);
  const map = new Map<string, EntityReminderRule[]>();

  for (const record of records) {
    map.set(buildEntityOverrideKey(record.domain, record.entity_id), record.reminders);
  }

  return map;
}

export function upsertEntityReminder(params: {
  userId: number;
  tripId: number;
  domain: EntityReminderDomain;
  entityId: number;
  rules: EntityReminderRule[];
}): EntityReminderRecord {
  const { userId, tripId, domain, entityId, rules } = params;
  const nowIso = new Date().toISOString();
  db.prepare(
    `INSERT INTO user_entity_reminders (
      user_id, trip_id, domain, entity_id, reminders_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, domain, entity_id) DO UPDATE SET
      trip_id = excluded.trip_id,
      reminders_json = excluded.reminders_json,
      updated_at = excluded.updated_at`
  ).run(userId, tripId, domain, entityId, JSON.stringify(rules), nowIso);

  return {
    domain,
    entity_id: entityId,
    trip_id: tripId,
    reminders: rules,
    updated_at: nowIso,
  };
}

export function deleteEntityReminder(
  userId: number,
  domain: EntityReminderDomain,
  entityId: number
): void {
  db.prepare(
    `DELETE FROM user_entity_reminders
     WHERE user_id = ? AND domain = ? AND entity_id = ?`
  ).run(userId, domain, entityId);
}

function formatOffsetLabel(offsetMinutes: number): string {
  if (offsetMinutes === 0) {
    return 'jetzt';
  }

  if (offsetMinutes % MINUTES_PER_DAY === 0) {
    const days = offsetMinutes / MINUTES_PER_DAY;
    return days === 1 ? 'in 1 Tag' : `in ${days} Tagen`;
  }

  if (offsetMinutes % MINUTES_PER_HOUR === 0) {
    const hours = offsetMinutes / MINUTES_PER_HOUR;
    return hours === 1 ? 'in 1 Std.' : `in ${hours} Std.`;
  }

  return `in ${offsetMinutes} Min.`;
}

function formatDayOffsetPrefix(daysBefore: number): string {
  if (daysBefore === 0) {
    return 'Heute';
  }

  if (daysBefore === 1) {
    return 'Morgen';
  }

  return `In ${daysBefore} Tagen`;
}

function loadEntityOccurrences(
  trip: TripRow,
  domain: EntityReminderDomain,
  entityId: number,
  isGuest = false
): EntityOccurrence[] {
  if (isGuest && (domain === 'schedule' || domain === 'todos')) {
    return [];
  }

  if (domain === 'schedule') {
    const row = db
      .prepare(
        `SELECT id, date, time, title FROM schedule_items
         WHERE id = ? AND trip_id = ? AND deleted_at IS NULL AND COALESCE(done, 0) = 0
           AND date IS NOT NULL AND date != ''`
      )
      .get(entityId, trip.id) as
      { id: number; date: string; time: string | null; title: string } | undefined;

    if (!row) {
      return [];
    }

    const validTime = parseTimeToMinutes(row.time) != null ? row.time!.trim() : null;
    return [
      {
        date: row.date,
        time: validTime,
        title: `Termin · ${row.title}`,
        bodyPrefix: validTime ? `Beginnt um ${validTime}` : row.title,
        targetUrl: `/trip/${trip.id}/calendar`,
      },
    ];
  }

  if (domain === 'ideas') {
    const guestFilter = isGuest ? ' AND guest_visible = 1' : '';
    const row = db
      .prepare(
        `SELECT id, date, departure_time, title FROM ideas
         WHERE id = ? AND trip_id = ? AND deleted_at IS NULL AND COALESCE(done, 0) = 0
           AND date IS NOT NULL AND date != ''${guestFilter}`
      )
      .get(entityId, trip.id) as
      { id: number; date: string; departure_time: string | null; title: string } | undefined;

    if (!row) {
      return [];
    }

    const legRow = db
      .prepare(
        `SELECT departure_time FROM excursion_legs
         WHERE idea_id = ? AND departure_time IS NOT NULL AND departure_time != ''
         ORDER BY position ASC, id ASC
         LIMIT 1`
      )
      .get(entityId) as { departure_time: string } | undefined;

    const rawTime = legRow?.departure_time ?? row.departure_time;
    const validTime = parseTimeToMinutes(rawTime) != null ? rawTime!.trim() : null;

    return [
      {
        date: row.date,
        time: validTime,
        title: `Tour · ${row.title}`,
        bodyPrefix: validTime ? `Abfahrt um ${validTime}` : row.title,
        targetUrl: `/trip/${trip.id}/excursions#excursion-${row.id}`,
      },
    ];
  }

  if (domain === 'todos') {
    const row = db
      .prepare(
        `SELECT id, due_date, title FROM todo_items
         WHERE id = ? AND trip_id = ? AND deleted_at IS NULL AND done = 0
           AND due_date IS NOT NULL AND due_date != ''`
      )
      .get(entityId, trip.id) as { id: number; due_date: string; title: string } | undefined;

    if (!row) {
      return [];
    }

    return [
      {
        date: row.due_date,
        time: null,
        title: `ToDo · ${row.title}`,
        bodyPrefix: `Fällig: ${row.title}`,
        targetUrl: `/trip/${trip.id}/listen?tab=todo#todo-${row.id}`,
      },
    ];
  }

  // domain === 'spots'
  const spotGuestFilter = isGuest ? ' AND guest_visible = 1' : '';
  const spot = db
    .prepare(
      `SELECT id, title, category, start_date, checkin
       FROM spots
       WHERE id = ? AND trip_id = ? AND deleted_at IS NULL${spotGuestFilter}`
    )
    .get(entityId, trip.id) as
    | {
        id: number;
        title: string;
        category: string | null;
        start_date: string | null;
        checkin: string | null;
      }
    | undefined;

  if (!spot) {
    return [];
  }

  const targetUrl = `/trip/${trip.id}/excursions#spot-${spot.id}`;

  if (spot.category === 'Unterkunft') {
    if (!spot.start_date) {
      return [];
    }

    const validTime = parseTimeToMinutes(spot.checkin) != null ? spot.checkin!.trim() : null;
    return [
      {
        date: spot.start_date,
        time: validTime,
        title: `Check-in · ${spot.title}`,
        bodyPrefix: validTime ? `Check-in um ${validTime}` : `Check-in: ${spot.title}`,
        targetUrl,
      },
    ];
  }

  const spotDates = db
    .prepare(
      `SELECT date FROM spot_dates
       WHERE spot_id = ? AND trip_id = ? AND done = 0
       ORDER BY date ASC`
    )
    .all(entityId, trip.id) as { date: string }[];

  return spotDates.map((sd) => ({
    date: sd.date,
    time: null,
    title: `Spot · ${spot.title}`,
    bodyPrefix: `Geplanter Spot: ${spot.title}`,
    targetUrl,
  }));
}

function evaluateRuleForOccurrence(params: {
  domain: EntityReminderDomain;
  entityId: number;
  occurrence: EntityOccurrence;
  rule: EntityReminderRule;
  localDate: string;
  minutesOfDay: number;
}): DueEntityReminder | null {
  const { domain, entityId, occurrence, rule, localDate, minutesOfDay } = params;

  if (rule.type === 'offset_minutes') {
    const eventMinutes = parseTimeToMinutes(occurrence.time);

    if (eventMinutes == null) {
      return null;
    }

    const dayDiff = daysBetweenIsoDates(localDate, occurrence.date);
    const eventMinuteFromToday = dayDiff * MINUTES_PER_DAY + eventMinutes;
    const triggerStart = eventMinuteFromToday - rule.minutes;
    const triggerEnd = Math.min(
      eventMinuteFromToday,
      triggerStart + ENTITY_REMINDER_CATCHUP_MINUTES
    );
    const isBeforeEvent =
      rule.minutes > 0 ? minutesOfDay < eventMinuteFromToday : minutesOfDay <= eventMinuteFromToday;

    if (minutesOfDay < triggerStart || minutesOfDay > triggerEnd || !isBeforeEvent) {
      return null;
    }

    return {
      domain,
      entityId,
      dedupKey: `entity:${domain}:${entityId}:${occurrence.date}:${occurrence.time}:offset:${rule.minutes}`,
      title: occurrence.title,
      body: `${occurrence.bodyPrefix} (${formatOffsetLabel(rule.minutes)})`,
      targetUrl: occurrence.targetUrl,
    };
  }

  const triggerDate = addDaysToIsoDate(occurrence.date, -rule.days_before);

  if (triggerDate !== localDate) {
    return null;
  }

  const triggerMinutes = parseTimeToMinutes(rule.time);

  if (triggerMinutes == null) {
    return null;
  }

  const withinWindow =
    minutesOfDay >= triggerMinutes &&
    minutesOfDay <= triggerMinutes + ENTITY_REMINDER_CATCHUP_MINUTES;

  if (!withinWindow) {
    return null;
  }

  const prefix = formatDayOffsetPrefix(rule.days_before);
  return {
    domain,
    entityId,
    dedupKey: `entity:${domain}:${entityId}:${occurrence.date}:day:${rule.days_before}:${rule.time}`,
    title: occurrence.title,
    body: `${prefix}: ${occurrence.bodyPrefix}`,
    targetUrl: occurrence.targetUrl,
  };
}

export function collectDueEntityReminders(params: {
  trip: TripRow;
  localDate: string;
  minutesOfDay: number;
  settings: ReminderSettings;
  overrideMap: Map<string, EntityReminderRule[]>;
  isGuest?: boolean;
}): DueEntityReminder[] {
  const { trip, localDate, minutesOfDay, settings, overrideMap, isGuest = false } = params;
  const due: DueEntityReminder[] = [];

  for (const [key, rules] of overrideMap.entries()) {
    if (rules.length === 0) {
      continue;
    }

    const sepIdx = key.indexOf(':');
    const domain = key.slice(0, sepIdx);
    const entityId = Number(key.slice(sepIdx + 1));

    if (!isEntityReminderDomain(domain) || !Number.isInteger(entityId)) {
      continue;
    }

    const channel = settings.channels[domain];

    if (!channel.in_app && !channel.push && !channel.email) {
      continue;
    }

    const occurrences = loadEntityOccurrences(trip, domain, entityId, isGuest);

    for (const occurrence of occurrences) {
      for (const rule of rules) {
        const matched = evaluateRuleForOccurrence({
          domain,
          entityId,
          occurrence,
          rule,
          localDate,
          minutesOfDay,
        });

        if (matched) {
          due.push(matched);
        }
      }
    }
  }

  return due;
}
