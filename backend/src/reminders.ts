import { db, purgeOldReminders } from './db/index.js';
import { sendEventToUser } from './activity.js';
import {
  buildEntityOverrideKey,
  collectDueEntityReminders,
  getEntityReminderMapForTrip,
  type EntityReminderRule,
} from './entityReminders.js';
import { sendEmailToUser, sendPushToUser } from './push.js';
import { collectSmartPreTripEntries } from './smartPreTripReminders.js';
import { collectWeatherChangeEntry } from './weatherChangeReminders.js';

export const REMINDER_CATEGORIES = [
  'departure',
  'todos',
  'shopping',
  'packing',
  'schedule',
  'ideas',
  'spots',
  'weather',
] as const;

export type ReminderCategory = (typeof REMINDER_CATEGORIES)[number];
export type ReminderMode = 'smart' | 'custom';

export interface ReminderChannelConfig {
  in_app: boolean;
  push: boolean;
  email: boolean;
}

export interface ReminderSettings {
  timezone: string;
  daily_time: string;
  timed_event_offsets: number[];
  departure_days: number[];
  packing_mode: ReminderMode;
  packing_days: number[];
  shopping_mode: ReminderMode;
  shopping_days: number[];
  weather_lead_days: number;
  channels: Record<ReminderCategory, ReminderChannelConfig>;
}

export interface ReminderSettingsPatch {
  timezone?: string;
  daily_time?: string;
  timed_event_offsets?: number[];
  departure_days?: number[];
  packing_mode?: ReminderMode;
  packing_days?: number[];
  shopping_mode?: ReminderMode;
  shopping_days?: number[];
  weather_lead_days?: number;
  channels?: Partial<Record<ReminderCategory, Partial<ReminderChannelConfig>>>;
}

const DAYS_TWO_WEEKS = 14;
const DAYS_ONE_WEEK = 7;
const DAYS_PACKING_LEAD = 5;
const DAYS_SHOPPING_LEAD = 4;
const TRIP_LOOKBACK_DAYS = -2;

export const DEFAULT_TIMEZONE = 'Europe/Berlin';
export const DEFAULT_DAILY_TIME = '08:30';
export const DEFAULT_TIMED_EVENT_OFFSETS = [60];
export const DEFAULT_DEPARTURE_DAYS = [DAYS_TWO_WEEKS, DAYS_ONE_WEEK, 2, 1];
export const DEFAULT_PACKING_MODE: ReminderMode = 'smart';
export const DEFAULT_PACKING_DAYS = [DAYS_PACKING_LEAD, 1];
export const DEFAULT_SHOPPING_MODE: ReminderMode = 'smart';
export const DEFAULT_SHOPPING_DAYS = [DAYS_SHOPPING_LEAD, 1];
export const DEFAULT_WEATHER_LEAD_DAYS = DAYS_ONE_WEEK;

const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR;
const DAY_MS = 24 * 60 * 60 * 1000;
const DAILY_BRIEFING_CATCHUP_MINUTES = 180;
const TIMED_EVENT_CATCHUP_MINUTES = 30;
const SCHEDULER_INTERVAL_MS = 60 * 1000;
const PURGE_EVERY_TICKS = 360;
const MAX_HOURS = 23;
const MAX_MINUTES = 59;

interface SettingsRow {
  user_id: number;
  timezone: string;
  daily_time: string;
  timed_event_offsets_json: string;
  departure_days_json: string;
  packing_mode: string;
  packing_days_json: string;
  shopping_mode: string;
  shopping_days_json: string;
  weather_lead_days: number;
}

interface ChannelRow {
  category: string;
  in_app: number;
  push: number;
  email: number;
}

interface LocalDateTimeParts {
  date: string;
  hour: number;
  minute: number;
  minutesOfDay: number;
}

export interface TripRow {
  id: number;
  name: string;
  start_date: string | null;
  end_date: string | null;
  lat?: number | null;
  lng?: number | null;
  weather_model?: string | null;
}

export interface BriefingEntry {
  category: ReminderCategory;
  text: string;
  entityId: number | null;
  targetUrl: string;
}

interface TimedEventCandidate {
  category: ReminderCategory;
  entityId: number;
  eventDate: string;
  eventTime: string;
  dedupPrefix: string;
  title: string;
  bodyPrefix: string;
  targetUrl: string;
}

export function isValidTimeZone(timeZone: string): boolean {
  if (!timeZone || typeof timeZone !== 'string') {
    return false;
  }

  try {
    new Intl.DateTimeFormat('en-CA', { timeZone });
    return true;
  } catch {
    return false;
  }
}

export function resolveTimeZone(timeZone: string | null | undefined): string {
  if (timeZone && isValidTimeZone(timeZone)) {
    return timeZone;
  }

  return DEFAULT_TIMEZONE;
}

export function parseTimeToMinutes(timeStr: string | null | undefined): number | null {
  if (!timeStr) {
    return null;
  }

  const match = /^(\d{2}):(\d{2})$/.exec(timeStr.trim());

  if (!match) {
    return null;
  }

  const hour = Number(match[1]);
  const minute = Number(match[2]);

  if (hour < 0 || hour > MAX_HOURS || minute < 0 || minute > MAX_MINUTES) {
    return null;
  }

  return hour * MINUTES_PER_HOUR + minute;
}

export function getLocalDateTimeParts(now: Date, timeZone: string): LocalDateTimeParts {
  const safeTimeZone = resolveTimeZone(timeZone);
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: safeTimeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts = formatter.formatToParts(now);
  const map = new Map(parts.map((part) => [part.type, part.value]));
  const year = map.get('year') ?? '1970';
  const month = map.get('month') ?? '01';
  const day = map.get('day') ?? '01';
  const rawHour = Number(map.get('hour') ?? '0');
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(map.get('minute') ?? '0');

  return {
    date: `${year}-${month}-${day}`,
    hour,
    minute,
    minutesOfDay: hour * MINUTES_PER_HOUR + minute,
  };
}

export function daysBetweenIsoDates(fromDate: string, toDate: string): number {
  const [fromYear, fromMonth, fromDay] = fromDate.split('-').map(Number);
  const [toYear, toMonth, toDay] = toDate.split('-').map(Number);
  const fromUtc = Date.UTC(fromYear, fromMonth - 1, fromDay);
  const toUtc = Date.UTC(toYear, toMonth - 1, toDay);
  return Math.round((toUtc - fromUtc) / DAY_MS);
}

export function addDaysToIsoDate(dateStr: string, days: number): string {
  const [year, month, day] = dateStr.split('-').map(Number);
  const target = new Date(Date.UTC(year, month - 1, day + days));
  const targetYear = target.getUTCFullYear();
  const targetMonth = String(target.getUTCMonth() + 1).padStart(2, '0');
  const targetDay = String(target.getUTCDate()).padStart(2, '0');
  return `${targetYear}-${targetMonth}-${targetDay}`;
}

function parseNumberList(rawJson: string | undefined, fallback: number[]): number[] {
  if (!rawJson) {
    return [...fallback];
  }

  try {
    const parsed = JSON.parse(rawJson);

    if (!Array.isArray(parsed)) {
      return [...fallback];
    }

    return parsed
      .filter((item): item is number => typeof item === 'number' && Number.isInteger(item))
      .filter((item) => item >= 0);
  } catch {
    return [...fallback];
  }
}

function normalizeMode(raw: string | undefined, fallback: ReminderMode): ReminderMode {
  if (raw === 'custom' || raw === 'fixed') {
    return 'custom';
  }

  if (raw === 'smart') {
    return 'smart';
  }

  return fallback;
}

export function buildDefaultChannels(): Record<ReminderCategory, ReminderChannelConfig> {
  return Object.fromEntries(
    REMINDER_CATEGORIES.map((category) => [category, { in_app: true, push: true, email: false }])
  ) as Record<ReminderCategory, ReminderChannelConfig>;
}

export function getDefaultReminderSettings(): ReminderSettings {
  return {
    timezone: DEFAULT_TIMEZONE,
    daily_time: DEFAULT_DAILY_TIME,
    timed_event_offsets: [...DEFAULT_TIMED_EVENT_OFFSETS],
    departure_days: [...DEFAULT_DEPARTURE_DAYS],
    packing_mode: DEFAULT_PACKING_MODE,
    packing_days: [...DEFAULT_PACKING_DAYS],
    shopping_mode: DEFAULT_SHOPPING_MODE,
    shopping_days: [...DEFAULT_SHOPPING_DAYS],
    weather_lead_days: DEFAULT_WEATHER_LEAD_DAYS,
    channels: buildDefaultChannels(),
  };
}

export function getReminderSettings(userId: number): ReminderSettings {
  const row = db.prepare('SELECT * FROM user_reminder_settings WHERE user_id = ?').get(userId) as
    SettingsRow | undefined;

  const channelRows = db
    .prepare('SELECT category, in_app, push, email FROM user_reminder_channels WHERE user_id = ?')
    .all(userId) as ChannelRow[];

  const channels = buildDefaultChannels();

  for (const channelRow of channelRows) {
    if ((REMINDER_CATEGORIES as readonly string[]).includes(channelRow.category)) {
      channels[channelRow.category as ReminderCategory] = {
        in_app: !!channelRow.in_app,
        push: !!channelRow.push,
        email: !!channelRow.email,
      };
    }
  }

  if (!row) {
    return {
      ...getDefaultReminderSettings(),
      channels,
    };
  }

  return {
    timezone: resolveTimeZone(row.timezone),
    daily_time: parseTimeToMinutes(row.daily_time) != null ? row.daily_time : DEFAULT_DAILY_TIME,
    timed_event_offsets: parseNumberList(row.timed_event_offsets_json, DEFAULT_TIMED_EVENT_OFFSETS),
    departure_days: parseNumberList(row.departure_days_json, DEFAULT_DEPARTURE_DAYS),
    packing_mode: normalizeMode(row.packing_mode, DEFAULT_PACKING_MODE),
    packing_days: parseNumberList(row.packing_days_json, DEFAULT_PACKING_DAYS),
    shopping_mode: normalizeMode(row.shopping_mode, DEFAULT_SHOPPING_MODE),
    shopping_days: parseNumberList(row.shopping_days_json, DEFAULT_SHOPPING_DAYS),
    weather_lead_days:
      typeof row.weather_lead_days === 'number' && row.weather_lead_days >= 1
        ? row.weather_lead_days
        : DEFAULT_WEATHER_LEAD_DAYS,
    channels,
  };
}

export function updateReminderSettings(
  userId: number,
  patch: ReminderSettingsPatch
): ReminderSettings {
  const current = getReminderSettings(userId);
  const next: ReminderSettings = {
    timezone: patch.timezone !== undefined ? resolveTimeZone(patch.timezone) : current.timezone,
    daily_time: patch.daily_time !== undefined ? patch.daily_time : current.daily_time,
    timed_event_offsets:
      patch.timed_event_offsets !== undefined
        ? [...new Set(patch.timed_event_offsets)].sort((a, b) => b - a)
        : current.timed_event_offsets,
    departure_days:
      patch.departure_days !== undefined
        ? [...new Set(patch.departure_days)].sort((a, b) => b - a)
        : current.departure_days,
    packing_mode: patch.packing_mode !== undefined ? patch.packing_mode : current.packing_mode,
    packing_days:
      patch.packing_days !== undefined
        ? [...new Set(patch.packing_days)].sort((a, b) => b - a)
        : current.packing_days,
    shopping_mode: patch.shopping_mode !== undefined ? patch.shopping_mode : current.shopping_mode,
    shopping_days:
      patch.shopping_days !== undefined
        ? [...new Set(patch.shopping_days)].sort((a, b) => b - a)
        : current.shopping_days,
    weather_lead_days:
      patch.weather_lead_days !== undefined ? patch.weather_lead_days : current.weather_lead_days,
    channels: { ...current.channels },
  };

  if (patch.channels) {
    for (const category of REMINDER_CATEGORIES) {
      const catPatch = patch.channels[category];

      if (!catPatch) {
        continue;
      }

      next.channels[category] = {
        in_app: catPatch.in_app ?? current.channels[category].in_app,
        push: catPatch.push ?? current.channels[category].push,
        email: catPatch.email ?? current.channels[category].email,
      };
    }
  }

  const nowIso = new Date().toISOString();
  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO user_reminder_settings (
        user_id, timezone, daily_time, timed_event_offsets_json,
        departure_days_json, packing_mode, packing_days_json,
        shopping_mode, shopping_days_json, weather_lead_days, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        timezone = excluded.timezone,
        daily_time = excluded.daily_time,
        timed_event_offsets_json = excluded.timed_event_offsets_json,
        departure_days_json = excluded.departure_days_json,
        packing_mode = excluded.packing_mode,
        packing_days_json = excluded.packing_days_json,
        shopping_mode = excluded.shopping_mode,
        shopping_days_json = excluded.shopping_days_json,
        weather_lead_days = excluded.weather_lead_days,
        updated_at = excluded.updated_at`
    ).run(
      userId,
      next.timezone,
      next.daily_time,
      JSON.stringify(next.timed_event_offsets),
      JSON.stringify(next.departure_days),
      next.packing_mode,
      JSON.stringify(next.packing_days),
      next.shopping_mode,
      JSON.stringify(next.shopping_days),
      next.weather_lead_days,
      nowIso
    );

    if (patch.channels) {
      const upsertChannel = db.prepare(
        `INSERT INTO user_reminder_channels (user_id, category, in_app, push, email)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(user_id, category) DO UPDATE SET
           in_app = excluded.in_app,
           push = excluded.push,
           email = excluded.email`
      );

      for (const category of REMINDER_CATEGORIES) {
        if (patch.channels[category]) {
          const cfg = next.channels[category];
          upsertChannel.run(
            userId,
            category,
            cfg.in_app ? 1 : 0,
            cfg.push ? 1 : 0,
            cfg.email ? 1 : 0
          );
        }
      }
    }
  });

  tx();
  return getReminderSettings(userId);
}

function isAnyChannelEnabled(channel: ReminderChannelConfig): boolean {
  return channel.in_app || channel.push || channel.email;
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

function hasDedupKey(userId: number, tripId: number, dedupKey: string): boolean {
  return !!db
    .prepare(
      'SELECT 1 FROM user_reminders WHERE user_id = ? AND trip_id = ? AND dedup_key = ? LIMIT 1'
    )
    .get(userId, tripId, dedupKey);
}

function insertReminderRow(params: {
  userId: number;
  tripId: number;
  dedupKey: string;
  kind: string;
  domain: string;
  entityId: number | null;
  title: string;
  body: string;
  targetUrl: string | null;
  inAppVisible: boolean;
  createdAt: string;
}): number | null {
  const result = db
    .prepare(
      `INSERT OR IGNORE INTO user_reminders (
        user_id, trip_id, dedup_key, kind, domain, entity_id,
        title, body, target_url, in_app_visible, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      params.userId,
      params.tripId,
      params.dedupKey,
      params.kind,
      params.domain,
      params.entityId,
      params.title,
      params.body,
      params.targetUrl,
      params.inAppVisible ? 1 : 0,
      params.createdAt
    );

  if (result.changes === 0) {
    return null;
  }

  return Number(result.lastInsertRowid);
}

function collectBriefingEntries(params: {
  userId: number;
  trip: TripRow;
  localDate: string;
  settings: ReminderSettings;
  overrideMap: Map<string, EntityReminderRule[]>;
}): { entries: BriefingEntry[]; departureDedupKey: string | null } {
  const { userId, trip, localDate, settings, overrideMap } = params;
  const entries: BriefingEntry[] = [];
  let departureDedupKey: string | null = null;

  // 1. Abreise-Countdown
  if (isAnyChannelEnabled(settings.channels.departure) && trip.start_date) {
    const days = daysBetweenIsoDates(localDate, trip.start_date);

    if (settings.departure_days.includes(days)) {
      const candidateKey = `departure:${trip.start_date}:${days}`;

      if (!hasDedupKey(userId, trip.id, candidateKey)) {
        const label = days === 1 ? '1 Tag' : `${days} Tage`;
        entries.push({
          category: 'departure',
          text: days === 0 ? 'Heute geht es los!' : `Nur noch ${label} bis zur Abreise`,
          entityId: trip.id,
          targetUrl: `/trip/${trip.id}`,
        });
        departureDedupKey = candidateKey;
      }
    }
  }

  // 2. Fällige ToDos (nur unzugeordnete oder eigene, ohne persönlichen Override)
  if (isAnyChannelEnabled(settings.channels.todos)) {
    const allDueTodos = db
      .prepare(
        `SELECT id, title FROM todo_items
         WHERE trip_id = ? AND deleted_at IS NULL AND done = 0 AND due_date = ?
           AND (assigned_to_user_id IS NULL OR assigned_to_user_id = ?)
         ORDER BY id ASC`
      )
      .all(trip.id, localDate, userId) as { id: number; title: string }[];
    const dueTodos = allDueTodos.filter(
      (todo) => !overrideMap.has(buildEntityOverrideKey('todos', todo.id))
    );

    if (dueTodos.length === 1) {
      entries.push({
        category: 'todos',
        text: `ToDo fällig: ${dueTodos[0].title}`,
        entityId: dueTodos[0].id,
        targetUrl: `/trip/${trip.id}/listen?tab=todo#todo-${dueTodos[0].id}`,
      });
    } else if (dueTodos.length > 1) {
      entries.push({
        category: 'todos',
        text: `${dueTodos.length} ToDos heute fällig (${dueTodos[0].title} …)`,
        entityId: dueTodos[0].id,
        targetUrl: `/trip/${trip.id}/listen?tab=todo`,
      });
    }
  }

  // 3. Termine (schedule_items, ohne persönlichen Override)
  if (isAnyChannelEnabled(settings.channels.schedule)) {
    const allScheduleItems = db
      .prepare(
        `SELECT id, title, time FROM schedule_items
         WHERE trip_id = ? AND deleted_at IS NULL AND COALESCE(done, 0) = 0 AND date = ?
         ORDER BY COALESCE(time, '99:99') ASC, id ASC`
      )
      .all(trip.id, localDate) as { id: number; title: string; time: string | null }[];
    const scheduleItems = allScheduleItems.filter(
      (item) => !overrideMap.has(buildEntityOverrideKey('schedule', item.id))
    );

    if (scheduleItems.length === 1) {
      const item = scheduleItems[0];
      const timePrefix = item.time ? `${item.time} ` : '';
      entries.push({
        category: 'schedule',
        text: `Termin: ${timePrefix}${item.title}`,
        entityId: item.id,
        targetUrl: `/trip/${trip.id}/calendar`,
      });
    } else if (scheduleItems.length > 1) {
      entries.push({
        category: 'schedule',
        text: `${scheduleItems.length} Termine heute (${scheduleItems[0].title} …)`,
        entityId: scheduleItems[0].id,
        targetUrl: `/trip/${trip.id}/calendar`,
      });
    }
  }

  // 4. Touren & Reise-Etappen (ideas, ohne persönlichen Override)
  if (isAnyChannelEnabled(settings.channels.ideas)) {
    const allTours = db
      .prepare(
        `SELECT id, title FROM ideas
         WHERE trip_id = ? AND deleted_at IS NULL AND COALESCE(done, 0) = 0 AND date = ?
         ORDER BY id ASC`
      )
      .all(trip.id, localDate) as { id: number; title: string }[];
    const tours = allTours.filter(
      (tour) => !overrideMap.has(buildEntityOverrideKey('ideas', tour.id))
    );

    if (tours.length === 1) {
      entries.push({
        category: 'ideas',
        text: `Tour: ${tours[0].title}`,
        entityId: tours[0].id,
        targetUrl: `/trip/${trip.id}/excursions#excursion-${tours[0].id}`,
      });
    } else if (tours.length > 1) {
      entries.push({
        category: 'ideas',
        text: `${tours.length} Touren heute (${tours[0].title} …)`,
        entityId: tours[0].id,
        targetUrl: `/trip/${trip.id}/excursions`,
      });
    }
  }

  // 5. Geplante Spots (spot_dates) & Unterkunfts-Check-in/-out (ohne persönlichen Override)
  if (isAnyChannelEnabled(settings.channels.spots)) {
    const allPlannedSpots = db
      .prepare(
        `SELECT s.id, s.title
         FROM spot_dates sd
         JOIN spots s ON s.id = sd.spot_id
         WHERE sd.trip_id = ? AND sd.date = ? AND sd.done = 0
           AND s.deleted_at IS NULL AND COALESCE(s.category, '') != 'Unterkunft'
         ORDER BY sd.id ASC`
      )
      .all(trip.id, localDate) as { id: number; title: string }[];
    const plannedSpots = allPlannedSpots.filter(
      (spot) => !overrideMap.has(buildEntityOverrideKey('spots', spot.id))
    );

    if (plannedSpots.length === 1) {
      entries.push({
        category: 'spots',
        text: `Geplanter Spot: ${plannedSpots[0].title}`,
        entityId: plannedSpots[0].id,
        targetUrl: `/trip/${trip.id}/excursions#spot-${plannedSpots[0].id}`,
      });
    } else if (plannedSpots.length > 1) {
      entries.push({
        category: 'spots',
        text: `${plannedSpots.length} geplante Spots heute (${plannedSpots[0].title} …)`,
        entityId: plannedSpots[0].id,
        targetUrl: `/trip/${trip.id}/excursions`,
      });
    }

    const accommodations = db
      .prepare(
        `SELECT id, title, start_date, end_date, checkin, checkout
         FROM spots
         WHERE trip_id = ? AND deleted_at IS NULL AND category = 'Unterkunft'
           AND (start_date = ? OR end_date = ?)
         ORDER BY id ASC`
      )
      .all(trip.id, localDate, localDate) as {
      id: number;
      title: string;
      start_date: string | null;
      end_date: string | null;
      checkin: string | null;
      checkout: string | null;
    }[];

    for (const acc of accommodations) {
      if (overrideMap.has(buildEntityOverrideKey('spots', acc.id))) {
        continue;
      }

      if (acc.start_date === localDate) {
        const timeHint = acc.checkin ? ` (${acc.checkin})` : '';
        entries.push({
          category: 'spots',
          text: `Check-in: ${acc.title}${timeHint}`,
          entityId: acc.id,
          targetUrl: `/trip/${trip.id}/excursions#spot-${acc.id}`,
        });
      }

      if (acc.end_date === localDate) {
        const timeHint = acc.checkout ? ` (${acc.checkout})` : '';
        entries.push({
          category: 'spots',
          text: `Check-out: ${acc.title}${timeHint}`,
          entityId: acc.id,
          targetUrl: `/trip/${trip.id}/excursions#spot-${acc.id}`,
        });
      }
    }
  }

  // 6. Smarte Vorab-Erinnerungen (Packliste, Vorab-Einkäufe & datumlose Vorab-ToDos)
  entries.push(...collectSmartPreTripEntries(userId, trip, localDate, settings));

  return { entries, departureDedupKey };
}

async function processDailyBriefing(params: {
  userId: number;
  trip: TripRow;
  localParts: LocalDateTimeParts;
  settings: ReminderSettings;
  nowIso: string;
  weatherEntryCache: Map<string, BriefingEntry | null>;
  overrideMap: Map<string, EntityReminderRule[]>;
}) {
  const { userId, trip, localParts, settings, nowIso, weatherEntryCache, overrideMap } = params;
  const dailyMinutes = parseTimeToMinutes(settings.daily_time);

  if (dailyMinutes == null) {
    return;
  }

  const withinWindow =
    localParts.minutesOfDay >= dailyMinutes &&
    localParts.minutesOfDay <= dailyMinutes + DAILY_BRIEFING_CATCHUP_MINUTES;

  if (!withinWindow) {
    return;
  }

  const briefingDedupKey = `briefing:${localParts.date}`;

  if (hasDedupKey(userId, trip.id, briefingDedupKey)) {
    return;
  }

  const { entries, departureDedupKey } = collectBriefingEntries({
    userId,
    trip,
    localDate: localParts.date,
    settings,
    overrideMap,
  });

  if (isAnyChannelEnabled(settings.channels.weather)) {
    const weatherCacheKey = `${trip.id}:${localParts.date}:${settings.weather_lead_days}`;
    let weatherEntry = weatherEntryCache.get(weatherCacheKey);

    if (weatherEntry === undefined) {
      weatherEntry = await collectWeatherChangeEntry({
        trip,
        localDate: localParts.date,
        settings,
        nowIso,
      });
      weatherEntryCache.set(weatherCacheKey, weatherEntry);
    }

    if (weatherEntry) {
      entries.push(weatherEntry);
    }
  }

  if (entries.length === 0) {
    return;
  }

  const inAppEntries = entries.filter((entry) => settings.channels[entry.category].in_app);
  const pushEntries = entries.filter((entry) => settings.channels[entry.category].push);
  const emailEntries = entries.filter((entry) => settings.channels[entry.category].email);

  const primary = inAppEntries[0] ?? entries[0];
  const title = `Tages-Briefing · ${trip.name}`;
  const inAppBody = (inAppEntries.length > 0 ? inAppEntries : entries)
    .map((entry) => entry.text)
    .join(' · ');
  const targetUrl = entries.length === 1 ? primary.targetUrl : `/trip/${trip.id}`;

  const insertedId = insertReminderRow({
    userId,
    tripId: trip.id,
    dedupKey: briefingDedupKey,
    kind: 'daily_briefing',
    domain: primary.category,
    entityId: entries.length === 1 ? primary.entityId : null,
    title,
    body: inAppBody,
    targetUrl,
    inAppVisible: inAppEntries.length > 0,
    createdAt: nowIso,
  });

  if (insertedId == null) {
    return;
  }

  if (departureDedupKey) {
    insertReminderRow({
      userId,
      tripId: trip.id,
      dedupKey: departureDedupKey,
      kind: 'departure_dedup',
      domain: 'departure',
      entityId: trip.id,
      title: '',
      body: '',
      targetUrl: `/trip/${trip.id}`,
      inAppVisible: false,
      createdAt: nowIso,
    });
  }

  if (inAppEntries.length > 0) {
    sendEventToUser(trip.id, userId, 'reminder', {
      id: insertedId,
      trip_id: trip.id,
      kind: 'daily_briefing',
    });
  }

  if (pushEntries.length > 0) {
    const pushBody = pushEntries.map((entry) => entry.text).join(' · ');
    await sendPushToUser(userId, {
      title,
      body: pushBody,
      tripId: trip.id,
      url: targetUrl,
    });
  }

  if (emailEntries.length > 0) {
    const emailBody = emailEntries.map((entry) => entry.text).join('\n');
    await sendEmailToUser(userId, {
      title,
      body: emailBody,
      tripId: trip.id,
      tripName: trip.name,
    });
  }
}

function collectTimedEventCandidates(
  trip: TripRow,
  localDate: string,
  nextLocalDate: string,
  settings: ReminderSettings
): TimedEventCandidate[] {
  const candidates: TimedEventCandidate[] = [];

  // 1. Termine mit Uhrzeit (schedule_items)
  if (isAnyChannelEnabled(settings.channels.schedule)) {
    const rows = db
      .prepare(
        `SELECT id, date, time, title FROM schedule_items
         WHERE trip_id = ? AND deleted_at IS NULL AND COALESCE(done, 0) = 0
           AND date IN (?, ?) AND time IS NOT NULL AND time != ''`
      )
      .all(trip.id, localDate, nextLocalDate) as {
      id: number;
      date: string;
      time: string;
      title: string;
    }[];

    for (const row of rows) {
      candidates.push({
        category: 'schedule',
        entityId: row.id,
        eventDate: row.date,
        eventTime: row.time,
        dedupPrefix: `schedule:${row.id}`,
        title: `Termin · ${row.title}`,
        bodyPrefix: `Beginnt um ${row.time}`,
        targetUrl: `/trip/${trip.id}/calendar`,
      });
    }
  }

  // 2. Touren / Reise-Etappen mit Abfahrtszeit (excursion_legs / ideas)
  if (isAnyChannelEnabled(settings.channels.ideas)) {
    const legRows = db
      .prepare(
        `SELECT el.id AS leg_id, i.id AS idea_id, i.title, i.date, el.departure_time
         FROM excursion_legs el
         JOIN ideas i ON i.id = el.idea_id
         WHERE i.trip_id = ? AND i.deleted_at IS NULL AND COALESCE(i.done, 0) = 0
           AND i.date IN (?, ?) AND el.departure_time IS NOT NULL AND el.departure_time != ''`
      )
      .all(trip.id, localDate, nextLocalDate) as {
      leg_id: number;
      idea_id: number;
      title: string;
      date: string;
      departure_time: string;
    }[];

    const ideasWithTimedLegs = new Set<number>();

    for (const leg of legRows) {
      ideasWithTimedLegs.add(leg.idea_id);
      candidates.push({
        category: 'ideas',
        entityId: leg.idea_id,
        eventDate: leg.date,
        eventTime: leg.departure_time,
        dedupPrefix: `ideas:${leg.idea_id}:leg:${leg.leg_id}`,
        title: `Tour · ${leg.title}`,
        bodyPrefix: `Abfahrt um ${leg.departure_time}`,
        targetUrl: `/trip/${trip.id}/excursions#excursion-${leg.idea_id}`,
      });
    }

    const ideaRows = db
      .prepare(
        `SELECT id, title, date, departure_time FROM ideas
         WHERE trip_id = ? AND deleted_at IS NULL AND COALESCE(done, 0) = 0
           AND date IN (?, ?) AND departure_time IS NOT NULL AND departure_time != ''`
      )
      .all(trip.id, localDate, nextLocalDate) as {
      id: number;
      title: string;
      date: string;
      departure_time: string;
    }[];

    for (const idea of ideaRows) {
      if (ideasWithTimedLegs.has(idea.id)) {
        continue;
      }

      candidates.push({
        category: 'ideas',
        entityId: idea.id,
        eventDate: idea.date,
        eventTime: idea.departure_time,
        dedupPrefix: `ideas:${idea.id}`,
        title: `Tour · ${idea.title}`,
        bodyPrefix: `Abfahrt um ${idea.departure_time}`,
        targetUrl: `/trip/${trip.id}/excursions#excursion-${idea.id}`,
      });
    }
  }

  // 3. Unterkunfts-Check-in/-out mit Uhrzeit
  if (isAnyChannelEnabled(settings.channels.spots)) {
    const accommodations = db
      .prepare(
        `SELECT id, title, start_date, end_date, checkin, checkout FROM spots
         WHERE trip_id = ? AND deleted_at IS NULL AND category = 'Unterkunft'
           AND (start_date IN (?, ?) OR end_date IN (?, ?))`
      )
      .all(trip.id, localDate, nextLocalDate, localDate, nextLocalDate) as {
      id: number;
      title: string;
      start_date: string | null;
      end_date: string | null;
      checkin: string | null;
      checkout: string | null;
    }[];

    for (const acc of accommodations) {
      if (acc.start_date && (acc.start_date === localDate || acc.start_date === nextLocalDate)) {
        if (parseTimeToMinutes(acc.checkin) != null) {
          candidates.push({
            category: 'spots',
            entityId: acc.id,
            eventDate: acc.start_date,
            eventTime: acc.checkin!.trim(),
            dedupPrefix: `spots:${acc.id}:checkin`,
            title: `Check-in · ${acc.title}`,
            bodyPrefix: `Check-in um ${acc.checkin!.trim()}`,
            targetUrl: `/trip/${trip.id}/excursions#spot-${acc.id}`,
          });
        }
      }

      if (acc.end_date && (acc.end_date === localDate || acc.end_date === nextLocalDate)) {
        if (parseTimeToMinutes(acc.checkout) != null) {
          candidates.push({
            category: 'spots',
            entityId: acc.id,
            eventDate: acc.end_date,
            eventTime: acc.checkout!.trim(),
            dedupPrefix: `spots:${acc.id}:checkout`,
            title: `Check-out · ${acc.title}`,
            bodyPrefix: `Check-out um ${acc.checkout!.trim()}`,
            targetUrl: `/trip/${trip.id}/excursions#spot-${acc.id}`,
          });
        }
      }
    }
  }

  return candidates;
}

async function processTimedEvents(params: {
  userId: number;
  trip: TripRow;
  localParts: LocalDateTimeParts;
  settings: ReminderSettings;
  nowIso: string;
  overrideMap: Map<string, EntityReminderRule[]>;
}) {
  const { userId, trip, localParts, settings, nowIso, overrideMap } = params;

  if (settings.timed_event_offsets.length === 0) {
    return;
  }

  const nextLocalDate = addDaysToIsoDate(localParts.date, 1);
  const candidates = collectTimedEventCandidates(trip, localParts.date, nextLocalDate, settings);

  for (const candidate of candidates) {
    if (
      (candidate.category === 'schedule' ||
        candidate.category === 'ideas' ||
        candidate.category === 'spots') &&
      overrideMap.has(buildEntityOverrideKey(candidate.category, candidate.entityId))
    ) {
      continue;
    }

    const eventMinutes = parseTimeToMinutes(candidate.eventTime);

    if (eventMinutes == null) {
      continue;
    }

    const dayDiff = daysBetweenIsoDates(localParts.date, candidate.eventDate);
    const eventMinuteFromToday = dayDiff * MINUTES_PER_DAY + eventMinutes;
    const channel = settings.channels[candidate.category];

    for (const offsetMin of settings.timed_event_offsets) {
      const triggerStart = eventMinuteFromToday - offsetMin;
      const triggerEnd = Math.min(eventMinuteFromToday, triggerStart + TIMED_EVENT_CATCHUP_MINUTES);
      const isBeforeEvent =
        offsetMin > 0
          ? localParts.minutesOfDay < eventMinuteFromToday
          : localParts.minutesOfDay <= eventMinuteFromToday;

      if (
        localParts.minutesOfDay < triggerStart ||
        localParts.minutesOfDay > triggerEnd ||
        !isBeforeEvent
      ) {
        continue;
      }

      const dedupKey = `${candidate.dedupPrefix}:${candidate.eventDate}:${candidate.eventTime}:${offsetMin}`;
      const body = `${candidate.bodyPrefix} (${formatOffsetLabel(offsetMin)})`;

      const insertedId = insertReminderRow({
        userId,
        tripId: trip.id,
        dedupKey,
        kind: 'timed_event',
        domain: candidate.category,
        entityId: candidate.entityId,
        title: candidate.title,
        body,
        targetUrl: candidate.targetUrl,
        inAppVisible: channel.in_app,
        createdAt: nowIso,
      });

      if (insertedId == null) {
        continue;
      }

      if (channel.in_app) {
        sendEventToUser(trip.id, userId, 'reminder', {
          id: insertedId,
          trip_id: trip.id,
          kind: 'timed_event',
        });
      }

      if (channel.push) {
        await sendPushToUser(userId, {
          title: candidate.title,
          body,
          tripId: trip.id,
          url: candidate.targetUrl,
        });
      }

      if (channel.email) {
        await sendEmailToUser(userId, {
          title: candidate.title,
          body,
          tripId: trip.id,
          tripName: trip.name,
        });
      }
    }
  }
}

async function processEntityOverrides(params: {
  userId: number;
  trip: TripRow;
  localParts: LocalDateTimeParts;
  settings: ReminderSettings;
  nowIso: string;
  overrideMap: Map<string, EntityReminderRule[]>;
  isGuest?: boolean;
}) {
  const { userId, trip, localParts, settings, nowIso, overrideMap, isGuest = false } = params;

  if (overrideMap.size === 0) {
    return;
  }

  const dueReminders = collectDueEntityReminders({
    trip,
    localDate: localParts.date,
    minutesOfDay: localParts.minutesOfDay,
    settings,
    overrideMap,
    isGuest,
  });

  for (const item of dueReminders) {
    const channel = settings.channels[item.domain];
    const insertedId = insertReminderRow({
      userId,
      tripId: trip.id,
      dedupKey: item.dedupKey,
      kind: 'entity_reminder',
      domain: item.domain,
      entityId: item.entityId,
      title: item.title,
      body: item.body,
      targetUrl: item.targetUrl,
      inAppVisible: channel.in_app,
      createdAt: nowIso,
    });

    if (insertedId == null) {
      continue;
    }

    if (channel.in_app) {
      sendEventToUser(trip.id, userId, 'reminder', {
        id: insertedId,
        trip_id: trip.id,
        kind: 'entity_reminder',
      });
    }

    if (channel.push) {
      await sendPushToUser(userId, {
        title: item.title,
        body: item.body,
        tripId: trip.id,
        url: item.targetUrl,
      });
    }

    if (channel.email) {
      await sendEmailToUser(userId, {
        title: item.title,
        body: item.body,
        tripId: trip.id,
        tripName: trip.name,
      });
    }
  }
}

/** Prüft für alle aktiven/künftigen Urlaube und deren Mitglieder fällige Tages-Briefings und
 *  Uhrzeit-Vorlauf-Erinnerungen in der jeweiligen Nutzer-Zeitzone. */
export async function checkReminders(now: Date = new Date()) {
  const nowIso = now.toISOString();
  const utcToday = nowIso.slice(0, 10);
  const cutoffDate = addDaysToIsoDate(utcToday, TRIP_LOOKBACK_DAYS);
  const trips = db
    .prepare(
      `SELECT id, name, start_date, end_date, lat, lng, weather_model FROM trips
       WHERE end_date IS NULL OR end_date = '' OR end_date >= ?`
    )
    .all(cutoffDate) as TripRow[];

  if (trips.length === 0) {
    return;
  }

  const membersStmt = db.prepare('SELECT user_id, role FROM trip_members WHERE trip_id = ?');
  const settingsCache = new Map<number, ReminderSettings>();
  const weatherEntryCache = new Map<string, BriefingEntry | null>();

  for (const trip of trips) {
    const members = membersStmt.all(trip.id) as { user_id: number; role: string }[];

    for (const { user_id: userId, role } of members) {
      let settings = settingsCache.get(userId);

      if (!settings) {
        settings = getReminderSettings(userId);
        settingsCache.set(userId, settings);
      }

      const localParts = getLocalDateTimeParts(now, settings.timezone);
      const overrideMap = getEntityReminderMapForTrip(userId, trip.id);
      const isGuest = role === 'guest';

      if (!isGuest) {
        await processDailyBriefing({
          userId,
          trip,
          localParts,
          settings,
          nowIso,
          weatherEntryCache,
          overrideMap,
        });
        await processTimedEvents({ userId, trip, localParts, settings, nowIso, overrideMap });
      }

      await processEntityOverrides({
        userId,
        trip,
        localParts,
        settings,
        nowIso,
        overrideMap,
        isGuest,
      });
    }
  }
}

let schedulerTimer: ReturnType<typeof setInterval> | null = null;
let tickCount = 0;
let isChecking = false;

async function runScheduledCheck() {
  if (isChecking) {
    return;
  }

  isChecking = true;

  try {
    await checkReminders();
  } finally {
    isChecking = false;
  }
}

export function startReminderScheduler() {
  if (schedulerTimer) {
    return;
  }

  runScheduledCheck().catch((err) => console.error('reminders: initial check failed', err));
  schedulerTimer = setInterval(() => {
    tickCount += 1;

    if (tickCount % PURGE_EVERY_TICKS === 0) {
      try {
        purgeOldReminders();
      } catch (err) {
        console.error('reminders: purge failed', err);
      }
    }

    runScheduledCheck().catch((err) => console.error('reminders: periodic check failed', err));
  }, SCHEDULER_INTERVAL_MS);
}
