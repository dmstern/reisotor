import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import bcrypt from 'bcrypt';
import type { FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { buildTestApp } from '../helpers/buildTestApp.js';

interface MockDailyForecast {
  time: string[];
  weathercode: number[];
  temperature_2m_max: number[];
  temperature_2m_min: number[];
  precipitation_probability_max: number[];
}

function mockOpenMeteoFetch(daily: MockDailyForecast) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(
    async () =>
      ({
        ok: true,
        status: 200,
        json: async () => ({ daily }),
      }) as Response
  );
}

describe('weatherChangeReminders (#1031)', () => {
  let app: FastifyInstance;
  let db: Database.Database;
  let aliceCookie: string;
  let aliceId: number;
  let tripId: number;

  beforeAll(async () => {
    const built = await buildTestApp();
    app = built.app;
    db = built.db;
  });

  beforeEach(async () => {
    vi.restoreAllMocks();
    const { clearDatabase } = await import('../../src/db/index.js');
    const { clearWeatherProxyCache } = await import('../../src/weatherSnapshots.js');
    clearDatabase(db);
    clearWeatherProxyCache();

    const hash = bcrypt.hashSync('secret-pass', 4);
    aliceId = Number(
      db
        .prepare('INSERT INTO users (username, password_hash, avatar) VALUES (?, ?, ?)')
        .run('alice', hash, '🧪').lastInsertRowid
    );

    const login = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'alice', password: 'secret-pass' },
    });
    const setCookie = login.headers['set-cookie'];
    aliceCookie = Array.isArray(setCookie) ? setCookie.join('; ') : String(setCookie);

    const createTrip = await app.inject({
      method: 'POST',
      url: '/api/trips',
      headers: { cookie: aliceCookie },
      payload: {
        name: 'Südtirol',
        start_date: '2026-08-10',
        end_date: '2026-08-14',
        lat: 46.5,
        lng: 11.35,
      },
    });
    tripId = createTrip.json().id as number;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('speichert bei normalem Wetter eine stille Erst-Baseline, meldet aber sofortige Unwetter-Erstwarnungen', async () => {
    const { collectWeatherChangeEntry } = await import('../../src/weatherChangeReminders.js');
    const { getDefaultReminderSettings } = await import('../../src/reminders.js');
    const { clearWeatherProxyCache } = await import('../../src/weatherSnapshots.js');

    const settings = getDefaultReminderSettings();
    const trip = {
      id: tripId,
      name: 'Südtirol',
      start_date: '2026-08-10',
      end_date: '2026-08-14',
      lat: 46.5,
      lng: 11.35,
    };

    // 1. Erst-Abruf mit normalem Wetter -> still, aber Baseline wird angelegt
    mockOpenMeteoFetch({
      time: ['2026-08-10', '2026-08-11'],
      weathercode: [1, 2],
      temperature_2m_max: [24, 25],
      temperature_2m_min: [14, 15],
      precipitation_probability_max: [10, 20],
    });

    const first = await collectWeatherChangeEntry({
      trip,
      localDate: '2026-08-05',
      settings,
      nowIso: '2026-08-05T06:30:00Z',
    });
    expect(first).toBeNull();

    const stored = db
      .prepare(
        'SELECT date, weathercode, temp_max FROM trip_weather_forecast_baselines WHERE trip_id = ? ORDER BY date'
      )
      .all(tripId) as { date: string; weathercode: number; temp_max: number }[];
    expect(stored).toEqual([
      { date: '2026-08-10', weathercode: 1, temp_max: 24 },
      { date: '2026-08-11', weathercode: 2, temp_max: 25 },
    ]);

    // 2. Erst-Abruf für Tag 12 mit sofortiger Gewitter-Warnung (WMO 95) -> meldet sofort & vermerkt alert
    vi.restoreAllMocks();
    clearWeatherProxyCache();
    mockOpenMeteoFetch({
      time: ['2026-08-10', '2026-08-11', '2026-08-12'],
      weathercode: [1, 2, 95],
      temperature_2m_max: [24, 25, 23],
      temperature_2m_min: [14, 15, 13],
      precipitation_probability_max: [10, 20, 80],
    });

    const withInitialStorm = await collectWeatherChangeEntry({
      trip,
      localDate: '2026-08-05',
      settings,
      nowIso: '2026-08-05T06:35:00Z',
    });
    expect(withInitialStorm?.category).toBe('weather');
    expect(withInitialStorm?.text).toContain('12.08. Gewitter-/Unwetter-Warnung');

    const stormBaseline = db
      .prepare(
        'SELECT alerted_types_json FROM trip_weather_forecast_baselines WHERE trip_id = ? AND date = ?'
      )
      .get(tripId, '2026-08-12') as { alerted_types_json: string };
    expect(JSON.parse(stormBaseline.alerted_types_json)).toEqual(['storm']);
  });

  it('erkennt ±5 °C-Schwelle, Trocken↔Regen-Umschwung, 60 %-Regenrisiko-Schwelle und wendet Hysterese/Baseline-Update an', async () => {
    const { collectWeatherChangeEntry } = await import('../../src/weatherChangeReminders.js');
    const { getDefaultReminderSettings } = await import('../../src/reminders.js');
    const { clearWeatherProxyCache } = await import('../../src/weatherSnapshots.js');

    const settings = getDefaultReminderSettings();
    const trip = {
      id: tripId,
      name: 'Südtirol',
      start_date: '2026-08-10',
      end_date: '2026-08-14',
      lat: 46.5,
      lng: 11.35,
    };

    // Initial-Baseline für 3 Tage
    mockOpenMeteoFetch({
      time: ['2026-08-10', '2026-08-11', '2026-08-12'],
      weathercode: [1, 1, 2],
      temperature_2m_max: [24, 24, 24],
      temperature_2m_min: [14, 14, 14],
      precipitation_probability_max: [20, 20, 25],
    });
    expect(
      await collectWeatherChangeEntry({
        trip,
        localDate: '2026-08-06',
        settings,
        nowIso: '2026-08-06T06:30:00Z',
      })
    ).toBeNull();

    // Unterhalb aller Schwellen: +4 °C, Regenrisiko 20 -> 55 % (kreuzt 60 % nicht), 25 -> 50 %
    vi.restoreAllMocks();
    clearWeatherProxyCache();
    mockOpenMeteoFetch({
      time: ['2026-08-10', '2026-08-11', '2026-08-12'],
      weathercode: [2, 1, 3],
      temperature_2m_max: [28, 25, 24],
      temperature_2m_min: [15, 14, 14],
      precipitation_probability_max: [55, 45, 50],
    });
    expect(
      await collectWeatherChangeEntry({
        trip,
        localDate: '2026-08-07',
        settings,
        nowIso: '2026-08-07T06:30:00Z',
      })
    ).toBeNull();

    // Jetzt echte Umschwünge:
    // 10.08.: Trocken -> Regen (WMO 61)
    // 11.08.: -6 °C kälter (18 °C statt 24 °C)
    // 12.08.: Regenrisiko 25 % -> 65 % (Sprung +40pp über 60 %-Marke)
    vi.restoreAllMocks();
    clearWeatherProxyCache();
    mockOpenMeteoFetch({
      time: ['2026-08-10', '2026-08-11', '2026-08-12'],
      weathercode: [61, 1, 2],
      temperature_2m_max: [22, 18, 24],
      temperature_2m_min: [13, 12, 14],
      precipitation_probability_max: [70, 20, 65],
    });
    const changed = await collectWeatherChangeEntry({
      trip,
      localDate: '2026-08-08',
      settings,
      nowIso: '2026-08-08T06:30:00Z',
    });
    expect(changed?.text).toContain('10.08. jetzt Regen statt trocken');
    expect(changed?.text).toContain('11.08. 6 °C kälter (18 °C)');
    expect(changed?.text).toContain('(+1 weitere)');

    // Hysterese: Am Folgetag nur leichtes Pendeln um die neuen Werte -> KEIN erneuter Alarm
    vi.restoreAllMocks();
    clearWeatherProxyCache();
    mockOpenMeteoFetch({
      time: ['2026-08-10', '2026-08-11', '2026-08-12'],
      weathercode: [63, 1, 2],
      temperature_2m_max: [21, 19, 25],
      temperature_2m_min: [13, 12, 14],
      precipitation_probability_max: [75, 25, 62],
    });
    expect(
      await collectWeatherChangeEntry({
        trip,
        localDate: '2026-08-09',
        settings,
        nowIso: '2026-08-09T06:30:00Z',
      })
    ).toBeNull();
  });

  it('sendet keine Open-Meteo-Requests außerhalb des Vorlauf- oder Briefing-Fensters', async () => {
    const { collectWeatherChangeEntry } = await import('../../src/weatherChangeReminders.js');
    const { checkReminders, getDefaultReminderSettings } = await import('../../src/reminders.js');

    const fetchSpy = mockOpenMeteoFetch({
      time: ['2026-08-10'],
      weathercode: [95],
      temperature_2m_max: [35],
      temperature_2m_min: [20],
      precipitation_probability_max: [90],
    });

    const settings = getDefaultReminderSettings(); // weather_lead_days = 7
    const trip = {
      id: tripId,
      name: 'Südtirol',
      start_date: '2026-08-10',
      end_date: '2026-08-14',
      lat: 46.5,
      lng: 11.35,
    };

    // 8 Tage vorher (2026-08-02) -> außerhalb 7-Tage-Vorlauf -> kein Fetch
    expect(
      await collectWeatherChangeEntry({
        trip,
        localDate: '2026-08-02',
        settings,
        nowIso: '2026-08-02T06:30:00Z',
      })
    ).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();

    // Nach Urlaubsende (2026-08-15) -> kein Fetch
    expect(
      await collectWeatherChangeEntry({
        trip,
        localDate: '2026-08-15',
        settings,
        nowIso: '2026-08-15T06:30:00Z',
      })
    ).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();

    // Außerhalb des Briefing-Zeitfensters (08:00 Berlin = 06:00Z, daily_time ist 08:30) -> kein Fetch
    await checkReminders(new Date('2026-08-05T06:00:00Z'));
    expect(fetchSpy).not.toHaveBeenCalled();

    // Innerhalb des Briefing-Zeitfensters (08:30 Berlin = 06:30Z) -> genau 1 Fetch & Briefing erstellt
    await checkReminders(new Date('2026-08-05T06:30:00Z'));
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const briefing = db
      .prepare(
        `SELECT body FROM user_reminders WHERE user_id = ? AND trip_id = ? AND kind = 'daily_briefing'`
      )
      .get(aliceId, tripId) as { body: string } | undefined;
    expect(briefing?.body).toContain('Wetterhinweis: 10.08. Gewitter-/Unwetter-Warnung');
  });

  it('leert trip_weather_forecast_baselines beim Ortswechsel über PUT /api/trips/:id', async () => {
    db.prepare(
      `INSERT INTO trip_weather_forecast_baselines (
        trip_id, date, weathercode, temp_max, temp_min,
        precipitation_probability, alerted_types_json, updated_at
      ) VALUES (?, '2026-08-10', 1, 24, 14, 10, '[]', '2026-08-05T06:30:00Z')`
    ).run(tripId);

    const updateRes = await app.inject({
      method: 'PUT',
      url: `/api/trips/${tripId}`,
      headers: { cookie: aliceCookie },
      payload: {
        name: 'Südtirol',
        start_date: '2026-08-10',
        end_date: '2026-08-14',
        lat: 48.13,
        lng: 11.58,
      },
    });
    expect(updateRes.statusCode).toBe(200);

    const remaining = db
      .prepare('SELECT COUNT(*) AS cnt FROM trip_weather_forecast_baselines WHERE trip_id = ?')
      .get(tripId) as { cnt: number };
    expect(remaining.cnt).toBe(0);
  });
});
