import { defineStore } from 'pinia';
import { ref } from 'vue';
import { api } from '../api/client';
import type {
  ReminderCategory,
  ReminderChannelConfig,
  ReminderSettings,
  ReminderSettingsPatch,
} from '../api/types';

export const REMINDER_CATEGORIES: readonly ReminderCategory[] = [
  'departure',
  'todos',
  'schedule',
  'ideas',
  'spots',
  'packing',
  'shopping',
  'weather',
];

const DAYS_TWO_WEEKS = 14;
const DAYS_ONE_WEEK = 7;
const DAYS_PACKING_LEAD = 5;
const DAYS_SHOPPING_LEAD = 4;

export const DEFAULT_REMINDER_DAILY_TIME = '08:30';
export const DEFAULT_REMINDER_TIMED_OFFSETS = [60];
export const DEFAULT_REMINDER_DEPARTURE_DAYS = [DAYS_TWO_WEEKS, DAYS_ONE_WEEK, 2, 1];
export const DEFAULT_REMINDER_PACKING_DAYS = [DAYS_PACKING_LEAD, 1];
export const DEFAULT_REMINDER_SHOPPING_DAYS = [DAYS_SHOPPING_LEAD, 1];
export const DEFAULT_REMINDER_WEATHER_LEAD_DAYS = DAYS_ONE_WEEK;

export function buildDefaultReminderChannels(): Record<ReminderCategory, ReminderChannelConfig> {
  return Object.fromEntries(
    REMINDER_CATEGORIES.map((category) => [category, { in_app: true, push: true, email: false }])
  ) as Record<ReminderCategory, ReminderChannelConfig>;
}

export function detectBrowserTimeZone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

    if (tz && typeof tz === 'string') {
      return tz;
    }
  } catch {
    // Fallback
  }

  return 'Europe/Berlin';
}

function normalizeNumberArray(value: unknown, fallback: readonly number[]): number[] {
  if (!Array.isArray(value)) {
    return [...fallback];
  }

  return value.filter((item): item is number => typeof item === 'number' && Number.isFinite(item));
}

function normalizeReminderMode(value: unknown): ReminderSettings['packing_mode'] {
  return value === 'custom' ? 'custom' : 'smart';
}

export function normalizeReminderSettings(
  raw: Partial<ReminderSettings> | null | undefined
): ReminderSettings {
  const defaultChannels = buildDefaultReminderChannels();
  const rawChannels = raw?.channels;
  const channels = { ...defaultChannels };

  for (const category of REMINDER_CATEGORIES) {
    const rawCat = rawChannels?.[category];

    if (rawCat) {
      channels[category] = {
        in_app:
          typeof rawCat.in_app === 'boolean' ? rawCat.in_app : defaultChannels[category].in_app,
        push: typeof rawCat.push === 'boolean' ? rawCat.push : defaultChannels[category].push,
        email: typeof rawCat.email === 'boolean' ? rawCat.email : defaultChannels[category].email,
      };
    }
  }

  return {
    timezone:
      typeof raw?.timezone === 'string' && raw.timezone.trim().length > 0
        ? raw.timezone
        : detectBrowserTimeZone(),
    daily_time:
      typeof raw?.daily_time === 'string' && raw.daily_time.trim().length > 0
        ? raw.daily_time
        : DEFAULT_REMINDER_DAILY_TIME,
    timed_event_offsets: normalizeNumberArray(
      raw?.timed_event_offsets,
      DEFAULT_REMINDER_TIMED_OFFSETS
    ),
    departure_days: normalizeNumberArray(raw?.departure_days, DEFAULT_REMINDER_DEPARTURE_DAYS),
    packing_mode: normalizeReminderMode(raw?.packing_mode),
    packing_days: normalizeNumberArray(raw?.packing_days, DEFAULT_REMINDER_PACKING_DAYS),
    shopping_mode: normalizeReminderMode(raw?.shopping_mode),
    shopping_days: normalizeNumberArray(raw?.shopping_days, DEFAULT_REMINDER_SHOPPING_DAYS),
    weather_lead_days:
      typeof raw?.weather_lead_days === 'number' && Number.isFinite(raw.weather_lead_days)
        ? raw.weather_lead_days
        : DEFAULT_REMINDER_WEATHER_LEAD_DAYS,
    channels,
  };
}

function mergePatchIntoSettings(
  base: ReminderSettings,
  patch: ReminderSettingsPatch
): ReminderSettings {
  const nextChannels: Record<ReminderCategory, ReminderChannelConfig> = { ...base.channels };

  if (patch.channels) {
    for (const category of REMINDER_CATEGORIES) {
      const catPatch = patch.channels[category];

      if (catPatch) {
        nextChannels[category] = {
          in_app: catPatch.in_app ?? base.channels[category].in_app,
          push: catPatch.push ?? base.channels[category].push,
          email: catPatch.email ?? base.channels[category].email,
        };
      }
    }
  }

  return {
    timezone: patch.timezone ?? base.timezone,
    daily_time: patch.daily_time ?? base.daily_time,
    timed_event_offsets: patch.timed_event_offsets
      ? [...patch.timed_event_offsets].sort((a, b) => b - a)
      : base.timed_event_offsets,
    departure_days: patch.departure_days
      ? [...patch.departure_days].sort((a, b) => b - a)
      : base.departure_days,
    packing_mode: patch.packing_mode ?? base.packing_mode,
    packing_days: patch.packing_days
      ? [...patch.packing_days].sort((a, b) => b - a)
      : base.packing_days,
    shopping_mode: patch.shopping_mode ?? base.shopping_mode,
    shopping_days: patch.shopping_days
      ? [...patch.shopping_days].sort((a, b) => b - a)
      : base.shopping_days,
    weather_lead_days: patch.weather_lead_days ?? base.weather_lead_days,
    channels: nextChannels,
  };
}

function mergePatches(
  existing: ReminderSettingsPatch | null,
  incoming: ReminderSettingsPatch
): ReminderSettingsPatch {
  if (!existing) {
    return {
      ...incoming,
      channels: incoming.channels ? { ...incoming.channels } : undefined,
    };
  }

  const mergedChannels =
    existing.channels || incoming.channels
      ? { ...(existing.channels ?? {}), ...(incoming.channels ?? {}) }
      : undefined;

  if (existing.channels && incoming.channels && mergedChannels) {
    for (const category of REMINDER_CATEGORIES) {
      if (existing.channels[category] && incoming.channels[category]) {
        mergedChannels[category] = {
          ...existing.channels[category],
          ...incoming.channels[category],
        };
      }
    }
  }

  return {
    ...existing,
    ...incoming,
    channels: mergedChannels,
  };
}

export const useReminderSettingsStore = defineStore('reminderSettings', () => {
  const settings = ref<ReminderSettings | null>(null);
  const loading = ref(false);
  const error = ref('');
  let pendingPatch: ReminderSettingsPatch | null = null;
  let flushInFlight = false;
  let tzSynced = false;

  async function flushQueue() {
    if (flushInFlight) {
      return;
    }

    flushInFlight = true;

    try {
      while (pendingPatch) {
        const patchToSend = pendingPatch;
        pendingPatch = null;
        const updated = await api.put<Partial<ReminderSettings>>(
          '/reminders/settings',
          patchToSend
        );

        // Nur übernehmen, wenn inzwischen kein neuerer optimistischer Patch wartet
        if (!pendingPatch) {
          settings.value = normalizeReminderSettings(updated);
        }
      }

      error.value = '';
    } catch (err) {
      error.value =
        err instanceof Error
          ? err.message
          : 'Erinnerungs-Einstellungen konnten nicht gespeichert werden';

      // Autoritativen Server-Stand nachladen, falls kein neuer Patch ansteht
      if (!pendingPatch) {
        try {
          settings.value = normalizeReminderSettings(
            await api.get<Partial<ReminderSettings>>('/reminders/settings')
          );
        } catch {
          // Fehlertext bleibt stehen
        }
      }
    } finally {
      flushInFlight = false;
    }
  }

  async function load() {
    loading.value = true;
    error.value = '';

    try {
      const loaded = normalizeReminderSettings(
        await api.get<Partial<ReminderSettings>>('/reminders/settings')
      );
      settings.value = loaded;

      const browserTz = detectBrowserTimeZone();

      if (!tzSynced && browserTz && loaded.timezone !== browserTz) {
        tzSynced = true;
        await update({ timezone: browserTz });
      }
    } catch (err) {
      error.value =
        err instanceof Error
          ? err.message
          : 'Erinnerungs-Einstellungen konnten nicht geladen werden';
    } finally {
      loading.value = false;
    }
  }

  async function update(patch: ReminderSettingsPatch) {
    error.value = '';

    if (settings.value) {
      settings.value = mergePatchIntoSettings(settings.value, patch);
    }

    pendingPatch = mergePatches(pendingPatch, patch);
    await flushQueue();
  }

  async function resetToDefaults() {
    await update({
      timezone: detectBrowserTimeZone(),
      daily_time: DEFAULT_REMINDER_DAILY_TIME,
      timed_event_offsets: [...DEFAULT_REMINDER_TIMED_OFFSETS],
      departure_days: [...DEFAULT_REMINDER_DEPARTURE_DAYS],
      packing_mode: 'smart',
      packing_days: [...DEFAULT_REMINDER_PACKING_DAYS],
      shopping_mode: 'smart',
      shopping_days: [...DEFAULT_REMINDER_SHOPPING_DAYS],
      weather_lead_days: DEFAULT_REMINDER_WEATHER_LEAD_DAYS,
      channels: buildDefaultReminderChannels(),
    });
  }

  return {
    settings,
    loading,
    error,
    load,
    update,
    resetToDefaults,
  };
});
