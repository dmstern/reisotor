import { db } from './db/index.js';
import { fetchWeatherProxy } from './weatherSnapshots.js';
import {
  addDaysToIsoDate,
  type BriefingEntry,
  type ReminderChannelConfig,
  type ReminderSettings,
  type TripRow,
} from './reminders.js';

const FORECAST_HORIZON_DAYS = 15;
const FORECAST_FETCH_DAYS = 16;
const TEMP_DELTA_THRESHOLD_C = 5;
const PRECIP_DELTA_THRESHOLD_PCT = 30;
const PRECIP_CROSSING_MARK_PCT = 60;
const HEAT_ALERT_TEMP_C = 32;
const FROST_ALERT_TEMP_C = 0;
const MAX_HIGHLIGHTED_DAYS = 2;

const WMO_DRY_MAX_CLEAR = 3;
const WMO_FOG = 45;
const WMO_RIME_FOG = 48;
const WMO_PRECIP_MIN = 51;
const WMO_SNOW_MIN = 71;
const WMO_SNOW_MAX = 77;
const WMO_HEAVY_RAIN = 65;
const WMO_FREEZING_RAIN_HEAVY = 67;
const WMO_HEAVY_SNOW = 75;
const WMO_VIOLENT_RAIN_SHOWER = 82;
const WMO_SNOW_SHOWER_SLIGHT = 85;
const WMO_SNOW_SHOWER_HEAVY = 86;
const WMO_THUNDERSTORM = 95;
const WMO_THUNDERSTORM_HAIL_SLIGHT = 96;
const WMO_THUNDERSTORM_HAIL_HEAVY = 99;

const WMO_STORM_CODES = new Set([
  WMO_THUNDERSTORM,
  WMO_THUNDERSTORM_HAIL_SLIGHT,
  WMO_THUNDERSTORM_HAIL_HEAVY,
]);
const WMO_HEAVY_RAIN_CODES = new Set([
  WMO_HEAVY_RAIN,
  WMO_FREEZING_RAIN_HEAVY,
  WMO_VIOLENT_RAIN_SHOWER,
]);
const WMO_HEAVY_SNOW_CODES = new Set([WMO_HEAVY_SNOW, WMO_SNOW_SHOWER_HEAVY]);

export type SevereWeatherAlertType = 'storm' | 'heavy_rain' | 'heavy_snow' | 'heat' | 'frost';
type WeatherCategory = 'dry' | 'rain' | 'snow' | 'storm' | 'unknown';

interface ForecastDay {
  date: string;
  weathercode: number | null;
  tempMax: number | null;
  tempMin: number | null;
  precipitationProbability: number | null;
}

interface BaselineRow {
  trip_id: number;
  date: string;
  weathercode: number | null;
  temp_max: number | null;
  temp_min: number | null;
  precipitation_probability: number | null;
  alerted_types_json: string;
}

interface OpenMeteoDailyPayload {
  daily?: {
    time?: string[];
    weathercode?: (number | null)[];
    temperature_2m_max?: (number | null)[];
    temperature_2m_min?: (number | null)[];
    precipitation_probability_max?: (number | null)[];
  };
}

const ALERT_LABELS: Record<SevereWeatherAlertType, string> = {
  storm: 'Gewitter-/Unwetter-Warnung',
  heavy_rain: 'Starkregen-Warnung',
  heavy_snow: 'Starker Schneefall',
  heat: 'Hitze-Warnung',
  frost: 'Frost-Warnung',
};

const CATEGORY_LABELS: Record<Exclude<WeatherCategory, 'unknown'>, string> = {
  dry: 'trocken',
  rain: 'Regen',
  snow: 'Schnee',
  storm: 'Gewitter',
};

function isAnyChannelEnabled(channel: ReminderChannelConfig): boolean {
  return channel.in_app || channel.push || channel.email;
}

export function classifyWeatherCategory(code: number | null): WeatherCategory {
  if (code == null) {
    return 'unknown';
  }

  if ((code >= 0 && code <= WMO_DRY_MAX_CLEAR) || code === WMO_FOG || code === WMO_RIME_FOG) {
    return 'dry';
  }

  if (WMO_STORM_CODES.has(code)) {
    return 'storm';
  }

  if (
    (code >= WMO_SNOW_MIN && code <= WMO_SNOW_MAX) ||
    code === WMO_SNOW_SHOWER_SLIGHT ||
    code === WMO_SNOW_SHOWER_HEAVY
  ) {
    return 'snow';
  }

  if (code >= WMO_PRECIP_MIN) {
    return 'rain';
  }

  return 'unknown';
}

export function detectSevereWeatherAlerts(day: ForecastDay): SevereWeatherAlertType[] {
  const alerts: SevereWeatherAlertType[] = [];

  if (day.weathercode != null && WMO_STORM_CODES.has(day.weathercode)) {
    alerts.push('storm');
  } else if (day.weathercode != null && WMO_HEAVY_RAIN_CODES.has(day.weathercode)) {
    alerts.push('heavy_rain');
  } else if (day.weathercode != null && WMO_HEAVY_SNOW_CODES.has(day.weathercode)) {
    alerts.push('heavy_snow');
  }

  if (day.tempMax != null && day.tempMax >= HEAT_ALERT_TEMP_C) {
    alerts.push('heat');
  }

  if (day.tempMin != null && day.tempMin <= FROST_ALERT_TEMP_C) {
    alerts.push('frost');
  }

  return alerts;
}

function parseAlertedTypes(rawJson: string | null | undefined): SevereWeatherAlertType[] {
  if (!rawJson) {
    return [];
  }

  try {
    const parsed = JSON.parse(rawJson);

    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.filter(
      (item): item is SevereWeatherAlertType => typeof item === 'string' && item in ALERT_LABELS
    );
  } catch {
    return [];
  }
}

function formatShortGermanDate(isoDate: string): string {
  const [, month, day] = isoDate.split('-');
  return `${day}.${month}.`;
}

function isCategoryFlip(prev: WeatherCategory, next: WeatherCategory): boolean {
  if (prev === 'unknown' || next === 'unknown' || prev === next) {
    return false;
  }

  if (prev === 'dry' || next === 'dry') {
    return true;
  }

  return prev === 'rain' && (next === 'snow' || next === 'storm');
}

function hasPrecipThresholdCrossing(prevProb: number | null, nextProb: number | null): boolean {
  if (prevProb == null || nextProb == null) {
    return false;
  }

  if (Math.abs(nextProb - prevProb) < PRECIP_DELTA_THRESHOLD_PCT) {
    return false;
  }

  return (
    (prevProb < PRECIP_CROSSING_MARK_PCT && nextProb >= PRECIP_CROSSING_MARK_PCT) ||
    (prevProb >= PRECIP_CROSSING_MARK_PCT && nextProb < PRECIP_CROSSING_MARK_PCT)
  );
}

function evaluateDayDelta(
  day: ForecastDay,
  baseline: BaselineRow,
  currentAlerts: SevereWeatherAlertType[]
): string | null {
  const prevAlerts = new Set(parseAlertedTypes(baseline.alerted_types_json));
  const newAlerts = currentAlerts.filter((alertType) => !prevAlerts.has(alertType));

  if (newAlerts.length > 0) {
    return `${formatShortGermanDate(day.date)} ${ALERT_LABELS[newAlerts[0]]}`;
  }

  const prevCat = classifyWeatherCategory(baseline.weathercode);
  const nextCat = classifyWeatherCategory(day.weathercode);

  if (isCategoryFlip(prevCat, nextCat) && prevCat !== 'unknown' && nextCat !== 'unknown') {
    return `${formatShortGermanDate(day.date)} jetzt ${CATEGORY_LABELS[nextCat]} statt ${CATEGORY_LABELS[prevCat]}`;
  }

  if (day.tempMax != null && baseline.temp_max != null) {
    const diffMax = Math.round(day.tempMax - baseline.temp_max);

    if (Math.abs(diffMax) >= TEMP_DELTA_THRESHOLD_C) {
      const direction = diffMax > 0 ? 'wärmer' : 'kälter';
      return `${formatShortGermanDate(day.date)} ${Math.abs(diffMax)} °C ${direction} (${Math.round(day.tempMax)} °C)`;
    }
  }

  if (day.tempMin != null && baseline.temp_min != null) {
    const diffMin = Math.round(day.tempMin - baseline.temp_min);

    if (Math.abs(diffMin) >= TEMP_DELTA_THRESHOLD_C) {
      const direction = diffMin > 0 ? 'milder' : 'kälter';
      return `${formatShortGermanDate(day.date)} nachts ${Math.abs(diffMin)} °C ${direction} (${Math.round(day.tempMin)} °C)`;
    }
  }

  if (
    hasPrecipThresholdCrossing(baseline.precipitation_probability, day.precipitationProbability)
  ) {
    return `${formatShortGermanDate(day.date)} Regenrisiko ${Math.round(day.precipitationProbability!)} % (zuvor ${Math.round(baseline.precipitation_probability!)} %)`;
  }

  return null;
}

function upsertBaseline(
  tripId: number,
  day: ForecastDay,
  alerts: SevereWeatherAlertType[],
  nowIso: string
) {
  db.prepare(
    `INSERT INTO trip_weather_forecast_baselines (
       trip_id, date, weathercode, temp_max, temp_min,
       precipitation_probability, alerted_types_json, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(trip_id, date) DO UPDATE SET
       weathercode = excluded.weathercode,
       temp_max = excluded.temp_max,
       temp_min = excluded.temp_min,
       precipitation_probability = excluded.precipitation_probability,
       alerted_types_json = excluded.alerted_types_json,
       updated_at = excluded.updated_at`
  ).run(
    tripId,
    day.date,
    day.weathercode,
    day.tempMax,
    day.tempMin,
    day.precipitationProbability,
    JSON.stringify(alerts),
    nowIso
  );
}

function extractForecastDays(
  payload: OpenMeteoDailyPayload,
  rangeStart: string,
  rangeEnd: string
): ForecastDay[] {
  const daily = payload?.daily;

  if (!daily?.time || !Array.isArray(daily.time)) {
    return [];
  }

  const days: ForecastDay[] = [];

  for (let i = 0; i < daily.time.length; i += 1) {
    const date = daily.time[i];

    if (!date || date < rangeStart || date > rangeEnd) {
      continue;
    }

    days.push({
      date,
      weathercode: daily.weathercode?.[i] ?? null,
      tempMax: daily.temperature_2m_max?.[i] ?? null,
      tempMin: daily.temperature_2m_min?.[i] ?? null,
      precipitationProbability: daily.precipitation_probability_max?.[i] ?? null,
    });
  }

  return days;
}

/** Prüft im Rahmen des Tages-Briefings relevante Wetter-Umschwünge und neu auftretende
 *  Unwetter-Warnungen für einen Urlaub und führt die Baseline gegen Spam nach (#1031). */
export async function collectWeatherChangeEntry(params: {
  trip: TripRow;
  localDate: string;
  settings: ReminderSettings;
  nowIso: string;
}): Promise<BriefingEntry | null> {
  const { trip, localDate, settings, nowIso } = params;

  if (!isAnyChannelEnabled(settings.channels.weather)) {
    return null;
  }

  if (trip.lat == null || trip.lng == null || !trip.start_date || !trip.end_date) {
    return null;
  }

  const windowStart = addDaysToIsoDate(trip.start_date, -settings.weather_lead_days);

  if (localDate < windowStart || localDate > trip.end_date) {
    return null;
  }

  const rangeStart = localDate > trip.start_date ? localDate : trip.start_date;
  const maxForecastDate = addDaysToIsoDate(localDate, FORECAST_HORIZON_DAYS);
  const rangeEnd = trip.end_date < maxForecastDate ? trip.end_date : maxForecastDate;

  if (rangeStart > rangeEnd) {
    return null;
  }

  let payload: OpenMeteoDailyPayload;

  try {
    payload = (await fetchWeatherProxy({
      lat: trip.lat,
      lng: trip.lng,
      source: 'forecast',
      daily: 'weathercode,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
      timezone: 'auto',
      forecast_days: FORECAST_FETCH_DAYS,
      models: trip.weather_model || undefined,
    })) as OpenMeteoDailyPayload;
  } catch (err) {
    console.error(`weatherChangeReminders: fetch failed for trip ${trip.id}`, err);
    return null;
  }

  const forecastDays = extractForecastDays(payload, rangeStart, rangeEnd);

  if (forecastDays.length === 0) {
    return null;
  }

  const existingRows = db
    .prepare(
      `SELECT trip_id, date, weathercode, temp_max, temp_min,
              precipitation_probability, alerted_types_json
       FROM trip_weather_forecast_baselines
       WHERE trip_id = ? AND date >= ? AND date <= ?`
    )
    .all(trip.id, rangeStart, rangeEnd) as BaselineRow[];
  const baselineByDate = new Map(existingRows.map((row) => [row.date, row]));

  const notices: string[] = [];

  for (const day of forecastDays) {
    const currentAlerts = detectSevereWeatherAlerts(day);
    const baseline = baselineByDate.get(day.date);

    if (!baseline) {
      upsertBaseline(trip.id, day, currentAlerts, nowIso);

      if (currentAlerts.length > 0) {
        notices.push(`${formatShortGermanDate(day.date)} ${ALERT_LABELS[currentAlerts[0]]}`);
      }

      continue;
    }

    const changeNotice = evaluateDayDelta(day, baseline, currentAlerts);

    if (changeNotice) {
      notices.push(changeNotice);
      upsertBaseline(trip.id, day, currentAlerts, nowIso);
    }
  }

  if (notices.length === 0) {
    return null;
  }

  const shown = notices.slice(0, MAX_HIGHLIGHTED_DAYS);
  const extraCount = notices.length - shown.length;
  const summary =
    extraCount > 0
      ? `Wetterhinweis: ${shown.join('; ')} (+${extraCount} weitere)`
      : `Wetterhinweis: ${shown.join('; ')}`;

  return {
    category: 'weather',
    text: summary,
    entityId: null,
    targetUrl: `/trip/${trip.id}`,
  };
}
