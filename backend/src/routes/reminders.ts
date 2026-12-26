import type { FastifyPluginAsync } from 'fastify';
import {
  getReminderSettings,
  isValidTimeZone,
  parseTimeToMinutes,
  REMINDER_CATEGORIES,
  updateReminderSettings,
  type ReminderCategory,
  type ReminderChannelConfig,
  type ReminderMode,
  type ReminderSettingsPatch,
} from '../reminders.js';

const MAX_OFFSET_MINUTES = 10080;
const MAX_DAYS_VALUE = 365;
const MIN_WEATHER_LEAD_DAYS = 1;
const MAX_WEATHER_LEAD_DAYS = 14;
const MAX_LIST_LENGTH = 20;

function validateIntArray(
  value: unknown,
  fieldName: string,
  maxVal: number
): { ok: true; values: number[] } | { ok: false; error: string } {
  if (!Array.isArray(value) || value.length > MAX_LIST_LENGTH) {
    return { ok: false, error: `Ungültige Liste für ${fieldName}` };
  }

  for (const item of value) {
    if (typeof item !== 'number' || !Number.isInteger(item) || item < 0 || item > maxVal) {
      return { ok: false, error: `Ungültiger Wert in ${fieldName}` };
    }
  }

  return { ok: true, values: value };
}

function validateMode(
  value: unknown,
  fieldName: string
): { ok: true; mode: ReminderMode } | { ok: false; error: string } {
  if (value === 'smart' || value === 'custom') {
    return { ok: true, mode: value };
  }

  return { ok: false, error: `Ungültiger Modus für ${fieldName}` };
}

function validateChannels(
  rawChannels: unknown
):
  | { ok: true; channels: Partial<Record<ReminderCategory, Partial<ReminderChannelConfig>>> }
  | { ok: false; error: string } {
  if (!rawChannels || typeof rawChannels !== 'object' || Array.isArray(rawChannels)) {
    return { ok: false, error: 'Ungültige Kanal-Konfiguration' };
  }

  const knownCategories = new Set<string>(REMINDER_CATEGORIES);
  const channels: Partial<Record<ReminderCategory, Partial<ReminderChannelConfig>>> = {};

  for (const [category, rawCfg] of Object.entries(rawChannels as Record<string, unknown>)) {
    if (!knownCategories.has(category)) {
      return { ok: false, error: `Unbekannte Erinnerungs-Kategorie: ${category}` };
    }

    if (!rawCfg || typeof rawCfg !== 'object' || Array.isArray(rawCfg)) {
      return { ok: false, error: `Ungültige Kanal-Einträge für ${category}` };
    }

    const cfgObj = rawCfg as Record<string, unknown>;
    const parsed: Partial<ReminderChannelConfig> = {};

    for (const key of ['in_app', 'push', 'email'] as const) {
      if (cfgObj[key] !== undefined) {
        if (typeof cfgObj[key] !== 'boolean') {
          return { ok: false, error: `Ungültiger Wert für ${category}.${key}` };
        }

        parsed[key] = cfgObj[key] as boolean;
      }
    }

    channels[category as ReminderCategory] = parsed;
  }

  return { ok: true, channels };
}

export const remindersRoutes: FastifyPluginAsync = async (app) => {
  app.get('/reminders/settings', async (req) => {
    return getReminderSettings(req.session.userId!);
  });

  app.put<{ Body: Record<string, unknown> }>('/reminders/settings', async (req, reply) => {
    const body = req.body ?? {};
    const patch: ReminderSettingsPatch = {};

    if (body.timezone !== undefined) {
      if (typeof body.timezone !== 'string' || !isValidTimeZone(body.timezone)) {
        return reply.code(400).send({ error: 'Ungültige Zeitzone' });
      }

      patch.timezone = body.timezone;
    }

    if (body.daily_time !== undefined) {
      if (typeof body.daily_time !== 'string' || parseTimeToMinutes(body.daily_time) == null) {
        return reply.code(400).send({ error: 'Ungültige Uhrzeit (erwartet HH:MM)' });
      }

      patch.daily_time = body.daily_time.trim();
    }

    if (body.timed_event_offsets !== undefined) {
      const checked = validateIntArray(
        body.timed_event_offsets,
        'timed_event_offsets',
        MAX_OFFSET_MINUTES
      );

      if (!checked.ok) {
        return reply.code(400).send({ error: checked.error });
      }

      patch.timed_event_offsets = checked.values;
    }

    if (body.departure_days !== undefined) {
      const checked = validateIntArray(body.departure_days, 'departure_days', MAX_DAYS_VALUE);

      if (!checked.ok) {
        return reply.code(400).send({ error: checked.error });
      }

      patch.departure_days = checked.values;
    }

    if (body.packing_mode !== undefined) {
      const checked = validateMode(body.packing_mode, 'packing_mode');

      if (!checked.ok) {
        return reply.code(400).send({ error: checked.error });
      }

      patch.packing_mode = checked.mode;
    }

    if (body.packing_days !== undefined) {
      const checked = validateIntArray(body.packing_days, 'packing_days', MAX_DAYS_VALUE);

      if (!checked.ok) {
        return reply.code(400).send({ error: checked.error });
      }

      patch.packing_days = checked.values;
    }

    if (body.shopping_mode !== undefined) {
      const checked = validateMode(body.shopping_mode, 'shopping_mode');

      if (!checked.ok) {
        return reply.code(400).send({ error: checked.error });
      }

      patch.shopping_mode = checked.mode;
    }

    if (body.shopping_days !== undefined) {
      const checked = validateIntArray(body.shopping_days, 'shopping_days', MAX_DAYS_VALUE);

      if (!checked.ok) {
        return reply.code(400).send({ error: checked.error });
      }

      patch.shopping_days = checked.values;
    }

    if (body.weather_lead_days !== undefined) {
      const val = body.weather_lead_days;

      if (
        typeof val !== 'number' ||
        !Number.isInteger(val) ||
        val < MIN_WEATHER_LEAD_DAYS ||
        val > MAX_WEATHER_LEAD_DAYS
      ) {
        return reply.code(400).send({ error: 'Ungültiger Wetter-Vorlauf' });
      }

      patch.weather_lead_days = val;
    }

    if (body.channels !== undefined) {
      const checked = validateChannels(body.channels);

      if (!checked.ok) {
        return reply.code(400).send({ error: checked.error });
      }

      patch.channels = checked.channels;
    }

    return updateReminderSettings(req.session.userId!, patch);
  });
};
