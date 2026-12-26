import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import bcrypt from 'bcrypt';
import type Database from 'better-sqlite3';
import { buildTestApp } from '../helpers/buildTestApp.js';

describe('reminders engine (#1029)', () => {
  let db: Database.Database;
  let aliceId: number;
  let bobId: number;
  let tripId: number;

  beforeAll(async () => {
    const built = await buildTestApp();
    db = built.db;
  });

  beforeEach(async () => {
    const { clearDatabase } = await import('../../src/db/index.js');
    clearDatabase(db);

    const hash = bcrypt.hashSync('secret-pass', 4);
    aliceId = Number(
      db
        .prepare('INSERT INTO users (username, password_hash, avatar) VALUES (?, ?, ?)')
        .run('alice', hash, '🧪').lastInsertRowid
    );
    bobId = Number(
      db
        .prepare('INSERT INTO users (username, password_hash, avatar) VALUES (?, ?, ?)')
        .run('bob', hash, '🧪').lastInsertRowid
    );
    tripId = Number(
      db
        .prepare('INSERT INTO trips (name, start_date, end_date) VALUES (?, ?, ?)')
        .run('Sommerurlaub', '2026-07-17', '2026-07-24').lastInsertRowid
    );
    const nowIso = new Date().toISOString();
    db.prepare('INSERT INTO trip_members (trip_id, user_id, created_at) VALUES (?, ?, ?)').run(
      tripId,
      aliceId,
      nowIso
    );
    db.prepare('INSERT INTO trip_members (trip_id, user_id, created_at) VALUES (?, ?, ?)').run(
      tripId,
      bobId,
      nowIso
    );
  });

  it('löst Zeitzonen inkl. Sommerzeit (DST) korrekt auf und fällt bei ungültiger Zeitzone auf Europe/Berlin zurück', async () => {
    const { getLocalDateTimeParts, resolveTimeZone } = await import('../../src/reminders.js');

    expect(resolveTimeZone('America/New_York')).toBe('America/New_York');
    expect(resolveTimeZone('Invalid/Zone')).toBe('Europe/Berlin');

    // 2026-07-10T06:30:00Z -> Europe/Berlin (CEST, UTC+2) = 08:30
    const summerBerlin = getLocalDateTimeParts(new Date('2026-07-10T06:30:00Z'), 'Europe/Berlin');
    expect(summerBerlin).toEqual({ date: '2026-07-10', hour: 8, minute: 30, minutesOfDay: 510 });

    // 2026-01-10T07:30:00Z -> Europe/Berlin (CET, UTC+1) = 08:30
    const winterBerlin = getLocalDateTimeParts(new Date('2026-01-10T07:30:00Z'), 'Europe/Berlin');
    expect(winterBerlin).toEqual({ date: '2026-01-10', hour: 8, minute: 30, minutesOfDay: 510 });

    // 2026-07-10T12:30:00Z -> America/New_York (EDT, UTC-4) = 08:30
    const summerNy = getLocalDateTimeParts(new Date('2026-07-10T12:30:00Z'), 'America/New_York');
    expect(summerNy).toEqual({ date: '2026-07-10', hour: 8, minute: 30, minutesOfDay: 510 });
  });

  it('bündelt Abreise, fällige ToDos (mit Zuständigkeitsfilter), Termine, Touren und Spots inkl. Unterkunft in ein Tages-Briefing', async () => {
    const { checkReminders } = await import('../../src/reminders.js');

    // 2026-07-10 -> exakt 7 Tage vor start_date 2026-07-17
    db.prepare(
      `INSERT INTO todo_items (trip_id, title, assigned_to_user_id, due_date, done) VALUES
        (?, 'Reisepass prüfen', NULL, '2026-07-10', 0),
        (?, 'Alice-Aufgabe', ?, '2026-07-10', 0),
        (?, 'Bob-Aufgabe', ?, '2026-07-10', 0),
        (?, 'Erledigtes ToDo', ?, '2026-07-10', 1)`
    ).run(tripId, tripId, aliceId, tripId, bobId, tripId, aliceId);

    db.prepare(
      `INSERT INTO schedule_items (trip_id, date, time, title) VALUES (?, '2026-07-10', '14:00', 'Mietwagen abholen')`
    ).run(tripId);

    db.prepare(
      `INSERT INTO ideas (trip_id, title, date) VALUES (?, 'Altstadt-Tour', '2026-07-10')`
    ).run(tripId);

    const spotId = Number(
      db
        .prepare(
          `INSERT INTO spots (trip_id, title, category) VALUES (?, 'Aussichtspunkt', 'Sehenswürdigkeit')`
        )
        .run(tripId).lastInsertRowid
    );
    db.prepare(
      `INSERT INTO spot_dates (trip_id, spot_id, date, done) VALUES (?, ?, '2026-07-10', 0)`
    ).run(tripId, spotId);
    db.prepare(
      `INSERT INTO spots (trip_id, title, category, start_date, checkin) VALUES (?, 'Hotel Meerblick', 'Unterkunft', '2026-07-10', '15:00')`
    ).run(tripId);

    // 08:30 Europe/Berlin (CEST = UTC+2) -> 06:30Z
    await checkReminders(new Date('2026-07-10T06:30:00Z'));

    const aliceBriefings = db
      .prepare(
        `SELECT dedup_key, title, body, in_app_visible FROM user_reminders WHERE user_id = ? AND kind = 'daily_briefing'`
      )
      .all(aliceId) as { dedup_key: string; title: string; body: string; in_app_visible: number }[];

    expect(aliceBriefings).toHaveLength(1);
    expect(aliceBriefings[0].dedup_key).toBe('briefing:2026-07-10');
    expect(aliceBriefings[0].in_app_visible).toBe(1);
    expect(aliceBriefings[0].body).toContain('Nur noch 7 Tage bis zur Abreise');
    expect(aliceBriefings[0].body).toContain('2 ToDos heute fällig');
    expect(aliceBriefings[0].body).toContain('Termin: 14:00 Mietwagen abholen');
    expect(aliceBriefings[0].body).toContain('Tour: Altstadt-Tour');
    expect(aliceBriefings[0].body).toContain('Geplanter Spot: Aussichtspunkt');
    expect(aliceBriefings[0].body).toContain('Check-in: Hotel Meerblick (15:00)');

    // Bob sieht nicht Alices ToDo (nur das unzugeordnete + sein eigenes = 2 ToDos)
    const bobBriefings = db
      .prepare(`SELECT body FROM user_reminders WHERE user_id = ? AND kind = 'daily_briefing'`)
      .all(bobId) as { body: string }[];
    expect(bobBriefings).toHaveLength(1);
    expect(bobBriefings[0].body).not.toContain('Alice-Aufgabe');

    // Idempotenz: zweiter Durchlauf erzeugt kein Duplikat
    await checkReminders(new Date('2026-07-10T06:35:00Z'));
    const countAfterSecond = db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM user_reminders WHERE user_id = ? AND kind = 'daily_briefing'`
      )
      .get(aliceId) as { cnt: number };
    expect(countAfterSecond.cnt).toBe(1);
  });

  it('beachtet das Catch-Up-Fenster für Tages-Briefings (0 bis +180 Min., nicht davor oder danach)', async () => {
    const { checkReminders } = await import('../../src/reminders.js');

    // Vor 08:30 Berlin (08:29 = 06:29Z) -> kein Briefing
    await checkReminders(new Date('2026-07-10T06:29:00Z'));
    expect(
      db.prepare(`SELECT COUNT(*) AS cnt FROM user_reminders WHERE kind = 'daily_briefing'`).get()
    ).toEqual({ cnt: 0 });

    // Nach 08:30 + 180 Min. = 11:30 Berlin (11:31 = 09:31Z) -> kein Briefing
    await checkReminders(new Date('2026-07-10T09:31:00Z'));
    expect(
      db.prepare(`SELECT COUNT(*) AS cnt FROM user_reminders WHERE kind = 'daily_briefing'`).get()
    ).toEqual({ cnt: 0 });

    // Innerhalb Catch-Up-Fenster (10:00 Berlin = 08:00Z) -> Briefing feuert
    await checkReminders(new Date('2026-07-10T08:00:00Z'));
    expect(
      db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM user_reminders WHERE user_id = ? AND kind = 'daily_briefing'`
        )
        .get(aliceId)
    ).toEqual({ cnt: 1 });
  });

  it('feuert Uhrzeit-Vorläufe im 30-Min-Catch-Up-Fenster, nie für vergangene Events, und erneut nach Terminverschiebung', async () => {
    const { checkReminders, updateReminderSettings } = await import('../../src/reminders.js');
    updateReminderSettings(aliceId, {
      timezone: 'Europe/Berlin',
      timed_event_offsets: [60],
    });

    const scheduleId = Number(
      db
        .prepare(
          `INSERT INTO schedule_items (trip_id, date, time, title) VALUES (?, '2026-07-12', '14:00', 'Fähre')`
        )
        .run(tripId).lastInsertRowid
    );

    // 12:59 Berlin (10:59Z) -> zu früh
    await checkReminders(new Date('2026-07-12T10:59:00Z'));
    expect(
      db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM user_reminders WHERE user_id = ? AND kind = 'timed_event'`
        )
        .get(aliceId)
    ).toEqual({ cnt: 0 });

    // 13:45 Berlin (11:45Z) -> außerhalb 30-Min-Catch-Up (13:00..13:30)
    await checkReminders(new Date('2026-07-12T11:45:00Z'));
    expect(
      db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM user_reminders WHERE user_id = ? AND kind = 'timed_event'`
        )
        .get(aliceId)
    ).toEqual({ cnt: 0 });

    // 13:15 Berlin (11:15Z) -> innerhalb [13:00, 13:30] -> feuert
    await checkReminders(new Date('2026-07-12T11:15:00Z'));
    const first = db
      .prepare(
        `SELECT dedup_key, title, body FROM user_reminders WHERE user_id = ? AND kind = 'timed_event'`
      )
      .all(aliceId) as { dedup_key: string; title: string; body: string }[];
    expect(first).toHaveLength(1);
    expect(first[0].dedup_key).toBe(`schedule:${scheduleId}:2026-07-12:14:00:60`);
    expect(first[0].title).toBe('Termin · Fähre');

    // Termin wird auf 15:00 verschoben -> bei 14:00 Berlin (12:00Z) neue Erinnerung wegen neuer Zeit im Dedup-Key
    db.prepare(`UPDATE schedule_items SET time = '15:00' WHERE id = ?`).run(scheduleId);
    await checkReminders(new Date('2026-07-12T12:00:00Z'));
    const second = db
      .prepare(
        `SELECT dedup_key FROM user_reminders WHERE user_id = ? AND kind = 'timed_event' ORDER BY id ASC`
      )
      .all(aliceId) as { dedup_key: string }[];
    expect(second.map((r) => r.dedup_key)).toEqual([
      `schedule:${scheduleId}:2026-07-12:14:00:60`,
      `schedule:${scheduleId}:2026-07-12:15:00:60`,
    ]);

    // Vergangener Termin (15:05 Berlin = 13:05Z mit offset=0? Nein, offset=60): darf nie nachfeuern
    await checkReminders(new Date('2026-07-12T13:05:00Z'));
    expect(
      db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM user_reminders WHERE user_id = ? AND kind = 'timed_event'`
        )
        .get(aliceId)
    ).toEqual({ cnt: 2 });
  });

  it('integriert smarte Vorab-Erinnerungen (Packliste & Vorab-Einkauf) ins gebündelte Tages-Briefing (#1030)', async () => {
    const { checkReminders } = await import('../../src/reminders.js');

    // tripId ist 2026-07-17 .. 2026-07-24 (8 Tage -> Standard-Urlaub: Packliste 5/2/1, Einkauf 6/2)
    db.prepare(
      `INSERT INTO packing_items (trip_id, category, label, owner_id, quantity, laid_out_count, packed_count)
       VALUES (?, 'Kleidung', 'Jacke', ?, 2, 0, 0)`
    ).run(tripId, aliceId);
    db.prepare(
      `INSERT INTO shopping_items (trip_id, label, period, checked, assigned_to_user_id)
       VALUES (?, 'Sonnencreme', 'before', 0, NULL)`
    ).run(tripId);

    // 2026-07-12 -> exakt 5 Tage vor 2026-07-17 (nur Packliste aktiv, Ziel-Link direkt auf Packliste)
    await checkReminders(new Date('2026-07-12T06:30:00Z'));
    const fiveDaysBriefing = db
      .prepare(
        `SELECT body, target_url FROM user_reminders WHERE user_id = ? AND dedup_key = 'briefing:2026-07-12'`
      )
      .get(aliceId) as { body: string; target_url: string } | undefined;

    expect(fiveDaysBriefing).toBeDefined();
    expect(fiveDaysBriefing?.body).toContain('Noch 2 Dinge rauszulegen und 2 einzupacken');
    expect(fiveDaysBriefing?.target_url).toBe(`/trip/${tripId}/listen?tab=packing`);

    // 2026-07-15 -> exakt 2 Tage vor 2026-07-17 (Abreise + Packliste + Vorab-Einkauf gebündelt)
    await checkReminders(new Date('2026-07-15T06:30:00Z'));
    const twoDaysBriefing = db
      .prepare(
        `SELECT body, target_url FROM user_reminders WHERE user_id = ? AND dedup_key = 'briefing:2026-07-15'`
      )
      .get(aliceId) as { body: string; target_url: string } | undefined;

    expect(twoDaysBriefing).toBeDefined();
    expect(twoDaysBriefing?.body).toContain('Nur noch 2 Tage bis zur Abreise');
    expect(twoDaysBriefing?.body).toContain('Packliste (Rauslegen & Einpacken)');
    expect(twoDaysBriefing?.body).toContain('Vorab-Einkauf: Noch 1 offener Artikel vor dem Urlaub');
    expect(twoDaysBriefing?.target_url).toBe(`/trip/${tripId}`);
  });
});
