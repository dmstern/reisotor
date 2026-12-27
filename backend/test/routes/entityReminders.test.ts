import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import bcrypt from 'bcrypt';
import type { FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { buildTestApp } from '../helpers/buildTestApp.js';

vi.mock('../../src/push.js', () => ({
  sendPushToUser: vi.fn().mockResolvedValue(undefined),
  sendEmailToUser: vi.fn().mockResolvedValue(undefined),
  sendPushToTripMembers: vi.fn().mockResolvedValue(undefined),
  sendEmailToTripMembers: vi.fn().mockResolvedValue(undefined),
  getVapidPublicKey: vi.fn().mockReturnValue(null),
  initWebPush: vi.fn(),
  isPushEnabled: vi.fn().mockReturnValue(false),
  isEmailEnabled: vi.fn().mockReturnValue(false),
}));

describe('entity reminders routes & scheduler overrides (#1032)', () => {
  let app: FastifyInstance;
  let db: Database.Database;
  let aliceCookie: string;
  let bobCookie: string;
  let aliceId: number;
  let bobId: number;
  let tripId: number;

  beforeAll(async () => {
    const built = await buildTestApp();
    app = built.app;
    db = built.db;
  });

  beforeEach(async () => {
    const { clearDatabase } = await import('../../src/db/index.js');
    clearDatabase(db);

    const hash = bcrypt.hashSync('correct-horse', 4);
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

    const aliceLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'alice', password: 'correct-horse' },
    });
    const aliceSetCookie = aliceLogin.headers['set-cookie'];
    aliceCookie = Array.isArray(aliceSetCookie)
      ? aliceSetCookie.join('; ')
      : String(aliceSetCookie);

    const bobLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'bob', password: 'correct-horse' },
    });
    const bobSetCookie = bobLogin.headers['set-cookie'];
    bobCookie = Array.isArray(bobSetCookie) ? bobSetCookie.join('; ') : String(bobSetCookie);

    const createTrip = await app.inject({
      method: 'POST',
      url: '/api/trips',
      headers: { cookie: aliceCookie },
      payload: { name: 'Kroatien', start_date: '2026-08-01', end_date: '2026-08-10' },
    });
    tripId = createTrip.json().id as number;
    db.prepare('INSERT INTO trip_members (trip_id, user_id, created_at) VALUES (?, ?, ?)').run(
      tripId,
      bobId,
      new Date().toISOString()
    );
  });

  it('unterstützt CRUD, Validierung, Stummschaltung, Isolation zwischen Mitgliedern und erzeugt kein trip_activity', async () => {
    const activityBefore = (
      db.prepare('SELECT COUNT(*) AS cnt FROM trip_activity').get() as { cnt: number }
    ).cnt;

    // 1. Alice legt Mehrfach-Erinnerungen für Termin #42 an
    const putAlice = await app.inject({
      method: 'PUT',
      url: '/api/reminders/entities/schedule/42',
      headers: { cookie: aliceCookie },
      payload: {
        trip_id: tripId,
        reminders: [
          { type: 'offset_minutes', minutes: 180 },
          { type: 'day_offset_time', days_before: 1, time: '09:00' },
        ],
      },
    });
    expect(putAlice.statusCode).toBe(200);
    expect(putAlice.json().reminders).toEqual([
      { type: 'offset_minutes', minutes: 180 },
      { type: 'day_offset_time', days_before: 1, time: '09:00' },
    ]);

    // 2. Bob schaltet Termin #42 für sich stumm ([])
    const putBob = await app.inject({
      method: 'PUT',
      url: '/api/reminders/entities/schedule/42',
      headers: { cookie: bobCookie },
      payload: {
        trip_id: tripId,
        reminders: [],
      },
    });
    expect(putBob.statusCode).toBe(200);
    expect(putBob.json().reminders).toEqual([]);

    // 3. Strenge Isolation: Alice sieht nur ihre Regeln, Bob nur seine Stummschaltung
    const listAlice = await app.inject({
      method: 'GET',
      url: `/api/reminders/entities?trip_id=${tripId}`,
      headers: { cookie: aliceCookie },
    });
    expect(listAlice.statusCode).toBe(200);
    expect(listAlice.json()).toHaveLength(1);
    expect(listAlice.json()[0].reminders).toHaveLength(2);

    const listBob = await app.inject({
      method: 'GET',
      url: `/api/reminders/entities?trip_id=${tripId}`,
      headers: { cookie: bobCookie },
    });
    expect(listBob.statusCode).toBe(200);
    expect(listBob.json()).toHaveLength(1);
    expect(listBob.json()[0].reminders).toEqual([]);

    // 4. Validierungsfehler: ungültige Domäne, > 5 Regeln, ungültige Uhrzeit
    const badDomain = await app.inject({
      method: 'PUT',
      url: '/api/reminders/entities/weather/42',
      headers: { cookie: aliceCookie },
      payload: { trip_id: tripId, reminders: [] },
    });
    expect(badDomain.statusCode).toBe(400);

    const tooMany = await app.inject({
      method: 'PUT',
      url: '/api/reminders/entities/todos/10',
      headers: { cookie: aliceCookie },
      payload: {
        trip_id: tripId,
        reminders: [
          { type: 'offset_minutes', minutes: 10 },
          { type: 'offset_minutes', minutes: 20 },
          { type: 'offset_minutes', minutes: 30 },
          { type: 'offset_minutes', minutes: 40 },
          { type: 'offset_minutes', minutes: 50 },
          { type: 'offset_minutes', minutes: 60 },
        ],
      },
    });
    expect(tooMany.statusCode).toBe(400);

    const badTime = await app.inject({
      method: 'PUT',
      url: '/api/reminders/entities/todos/10',
      headers: { cookie: aliceCookie },
      payload: {
        trip_id: tripId,
        reminders: [{ type: 'day_offset_time', days_before: 1, time: '25:99' }],
      },
    });
    expect(badTime.statusCode).toBe(400);

    // 5. Alice setzt auf Standard zurück (DELETE) — Bobs Override bleibt unberührt
    const delAlice = await app.inject({
      method: 'DELETE',
      url: '/api/reminders/entities/schedule/42',
      headers: { cookie: aliceCookie },
    });
    expect(delAlice.statusCode).toBe(204);

    const listAliceAfter = await app.inject({
      method: 'GET',
      url: `/api/reminders/entities?trip_id=${tripId}`,
      headers: { cookie: aliceCookie },
    });
    expect(listAliceAfter.json()).toEqual([]);

    const listBobAfter = await app.inject({
      method: 'GET',
      url: `/api/reminders/entities?trip_id=${tripId}`,
      headers: { cookie: bobCookie },
    });
    expect(listBobAfter.json()).toHaveLength(1);

    // 6. Kein einziger trip_activity-Eintrag erzeugt
    const activityAfter = (
      db.prepare('SELECT COUNT(*) AS cnt FROM trip_activity').get() as { cnt: number }
    ).cnt;
    expect(activityAfter).toBe(activityBefore);
  });

  it('wertet persönliche Mehrfach-Erinnerungen und Stummschaltungen im Scheduler pro Nutzer isoliert aus', async () => {
    const { checkReminders } = await import('../../src/reminders.js');

    // Flug-Termin am 2026-08-05 um 15:00 (Europe/Berlin = UTC+2 im August)
    const scheduleId = Number(
      db
        .prepare(
          `INSERT INTO schedule_items (trip_id, date, time, title)
           VALUES (?, '2026-08-05', '15:00', 'Flug nach Split')`
        )
        .run(tripId).lastInsertRowid
    );

    // Alice: 1 Tag vorher um 09:00 + 3 Std. vorher (12:00)
    await app.inject({
      method: 'PUT',
      url: `/api/reminders/entities/schedule/${scheduleId}`,
      headers: { cookie: aliceCookie },
      payload: {
        trip_id: tripId,
        reminders: [
          { type: 'day_offset_time', days_before: 1, time: '09:00' },
          { type: 'offset_minutes', minutes: 180 },
        ],
      },
    });

    // Bob: stummgeschaltet ([])
    await app.inject({
      method: 'PUT',
      url: `/api/reminders/entities/schedule/${scheduleId}`,
      headers: { cookie: bobCookie },
      payload: {
        trip_id: tripId,
        reminders: [],
      },
    });

    // 1. 2026-08-04 09:05 MESZ (07:05 UTC): Alice bekommt day_offset_time-Erinnerung, Bob nichts
    await checkReminders(new Date('2026-08-04T07:05:00.000Z'));
    const aliceDayRows = db
      .prepare(
        "SELECT kind, title, body FROM user_reminders WHERE user_id = ? AND kind = 'entity_reminder'"
      )
      .all(aliceId) as { kind: string; title: string; body: string }[];
    expect(aliceDayRows).toHaveLength(1);
    expect(aliceDayRows[0].title).toContain('Flug nach Split');
    expect(aliceDayRows[0].body).toContain('Morgen');

    const bobRowsAfterDay = db.prepare('SELECT * FROM user_reminders WHERE user_id = ?').all(bobId);
    expect(bobRowsAfterDay).toHaveLength(0);

    // 2. 2026-08-05 08:35 MESZ (06:35 UTC, Tages-Briefing):
    // Weder Alice (hat Override) noch Bob (stummgeschaltet) erhalten den Termin im globalen Briefing
    await checkReminders(new Date('2026-08-05T06:35:00.000Z'));
    const briefingRows = db
      .prepare("SELECT * FROM user_reminders WHERE kind = 'daily_briefing'")
      .all();
    expect(briefingRows).toHaveLength(0);

    // 3. 2026-08-05 12:05 MESZ (10:05 UTC, 3 Std. vorher):
    // Alice bekommt ihre 180-Min.-Override-Erinnerung, Bob bleibt stumm
    await checkReminders(new Date('2026-08-05T10:05:00.000Z'));
    const aliceAll = db
      .prepare(
        "SELECT body FROM user_reminders WHERE user_id = ? AND kind = 'entity_reminder' ORDER BY id ASC"
      )
      .all(aliceId) as { body: string }[];
    expect(aliceAll).toHaveLength(2);
    expect(aliceAll[1].body).toContain('in 3 Std.');

    // 4. 2026-08-05 14:05 MESZ (12:05 UTC, globaler 60-Min.-Vorlauf):
    // Weder Alice noch Bob erhalten einen globalen timed_event-Push, weil beide einen Override haben
    await checkReminders(new Date('2026-08-05T12:05:00.000Z'));
    const timedRows = db.prepare("SELECT * FROM user_reminders WHERE kind = 'timed_event'").all();
    expect(timedRows).toHaveLength(0);
    const bobTotal = db.prepare('SELECT * FROM user_reminders WHERE user_id = ?').all(bobId);
    expect(bobTotal).toHaveLength(0);
  });

  it('löst persönliche Tour-Erinnerungen (ideas) mit excursion_legs ohne SQL-Fehler aus', async () => {
    const { checkReminders } = await import('../../src/reminders.js');

    const fromSpotId = Number(
      db.prepare('INSERT INTO spots (trip_id, title) VALUES (?, ?)').run(tripId, 'Split Hafen')
        .lastInsertRowid
    );
    const toSpotId = Number(
      db.prepare('INSERT INTO spots (trip_id, title) VALUES (?, ?)').run(tripId, 'Hvar')
        .lastInsertRowid
    );
    const ideaId = Number(
      db
        .prepare(
          `INSERT INTO ideas (trip_id, title, date)
           VALUES (?, 'Katamaran nach Hvar', '2026-08-06')`
        )
        .run(tripId).lastInsertRowid
    );
    db.prepare(
      `INSERT INTO excursion_legs (idea_id, position, from_spot_id, to_spot_id, departure_time)
       VALUES (?, 0, ?, ?, '10:30')`
    ).run(ideaId, fromSpotId, toSpotId);

    const putRes = await app.inject({
      method: 'PUT',
      url: `/api/reminders/entities/ideas/${ideaId}`,
      headers: { cookie: aliceCookie },
      payload: {
        trip_id: tripId,
        reminders: [{ type: 'offset_minutes', minutes: 60 }],
      },
    });
    expect(putRes.statusCode).toBe(200);

    // 2026-08-06 09:35 MESZ (07:35 UTC): 60 Min. vor 10:30
    await expect(checkReminders(new Date('2026-08-06T07:35:00.000Z'))).resolves.toBeUndefined();

    const rows = db
      .prepare(
        "SELECT title, body FROM user_reminders WHERE user_id = ? AND kind = 'entity_reminder'"
      )
      .all(aliceId) as { title: string; body: string }[];
    expect(rows).toHaveLength(1);
    expect(rows[0].title).toContain('Katamaran nach Hvar');
    expect(rows[0].body).toContain('in 1 Std.');
  });

  it('sperrt Gäste bei internen Erinnerungs-Domänen und nicht freigegebenen Spots/Touren', async () => {
    db.prepare('UPDATE trip_members SET role = ? WHERE trip_id = ? AND user_id = ?').run(
      'guest',
      tripId,
      bobId
    );

    const scheduleId = Number(
      db
        .prepare(
          `INSERT INTO schedule_items (trip_id, date, time, title)
           VALUES (?, '2026-08-05', '15:00', 'Interner Termin')`
        )
        .run(tripId).lastInsertRowid
    );
    const todoId = Number(
      db
        .prepare(
          `INSERT INTO todo_items (trip_id, title, due_date, done)
           VALUES (?, 'Reisepass einpacken', '2026-08-05', 0)`
        )
        .run(tripId).lastInsertRowid
    );
    const hiddenSpotId = Number(
      db
        .prepare('INSERT INTO spots (trip_id, title, guest_visible) VALUES (?, ?, 0)')
        .run(tripId, 'Geheimer Spot').lastInsertRowid
    );
    const visibleSpotId = Number(
      db
        .prepare('INSERT INTO spots (trip_id, title, guest_visible) VALUES (?, ?, 1)')
        .run(tripId, 'Strand für Gäste').lastInsertRowid
    );

    const payload = {
      trip_id: tripId,
      reminders: [{ type: 'day_offset_time', days_before: 1, time: '09:00' }],
    };

    const scheduleRes = await app.inject({
      method: 'PUT',
      url: `/api/reminders/entities/schedule/${scheduleId}`,
      headers: { cookie: bobCookie },
      payload,
    });
    expect(scheduleRes.statusCode).toBe(403);

    const todoRes = await app.inject({
      method: 'PUT',
      url: `/api/reminders/entities/todos/${todoId}`,
      headers: { cookie: bobCookie },
      payload,
    });
    expect(todoRes.statusCode).toBe(403);

    const hiddenSpotRes = await app.inject({
      method: 'PUT',
      url: `/api/reminders/entities/spots/${hiddenSpotId}`,
      headers: { cookie: bobCookie },
      payload,
    });
    expect(hiddenSpotRes.statusCode).toBe(403);

    const visibleSpotRes = await app.inject({
      method: 'PUT',
      url: `/api/reminders/entities/spots/${visibleSpotId}`,
      headers: { cookie: bobCookie },
      payload,
    });
    expect(visibleSpotRes.statusCode).toBe(200);
  });

  it('sendet Gästen weder Tages-Briefing noch Timed-Events und respektiert nachträgliches Verbergen', async () => {
    const { checkReminders } = await import('../../src/reminders.js');

    db.prepare('UPDATE trip_members SET role = ? WHERE trip_id = ? AND user_id = ?').run(
      'guest',
      tripId,
      bobId
    );
    db.prepare(
      `INSERT INTO schedule_items (trip_id, date, time, title)
       VALUES (?, '2026-08-05', '15:00', 'Gruppen-Meeting')`
    ).run(tripId);
    db.prepare(
      `INSERT INTO packing_items (trip_id, category, label, owner_id, quantity, laid_out_count, packed_count)
       VALUES (?, 'Kleidung', 'Jacke', ?, 1, 0, 0)`
    ).run(tripId, aliceId);
    db.prepare(
      `INSERT INTO todo_items (trip_id, title, due_date, done)
       VALUES (?, 'Check-in ausfüllen', '2026-08-05', 0)`
    ).run(tripId);

    const visibleSpotId = Number(
      db
        .prepare('INSERT INTO spots (trip_id, title, guest_visible) VALUES (?, ?, 1)')
        .run(tripId, 'Aussichtspunkt').lastInsertRowid
    );
    db.prepare('INSERT INTO spot_dates (spot_id, trip_id, date, done) VALUES (?, ?, ?, 0)').run(
      visibleSpotId,
      tripId,
      '2026-08-05'
    );

    const hiddenLaterSpotId = Number(
      db
        .prepare('INSERT INTO spots (trip_id, title, guest_visible) VALUES (?, ?, 1)')
        .run(tripId, 'Später verborgener Spot').lastInsertRowid
    );
    db.prepare('INSERT INTO spot_dates (spot_id, trip_id, date, done) VALUES (?, ?, ?, 0)').run(
      hiddenLaterSpotId,
      tripId,
      '2026-08-05'
    );

    // Gast legt Erinnerungen auf beide freigegebenen Spots an
    for (const spotId of [visibleSpotId, hiddenLaterSpotId]) {
      const res = await app.inject({
        method: 'PUT',
        url: `/api/reminders/entities/spots/${spotId}`,
        headers: { cookie: bobCookie },
        payload: {
          trip_id: tripId,
          reminders: [{ type: 'day_offset_time', days_before: 0, time: '09:00' }],
        },
      });
      expect(res.statusCode).toBe(200);
    }

    // Zweiter Spot wird nachträglich verborgen
    db.prepare('UPDATE spots SET guest_visible = 0 WHERE id = ?').run(hiddenLaterSpotId);

    // 08:35 MESZ (Briefing-Fenster): Gast bekommt kein Briefing
    await checkReminders(new Date('2026-08-05T06:35:00.000Z'));
    // 09:05 MESZ (Entity-Reminder-Fenster): nur der noch freigegebene Spot feuert
    await checkReminders(new Date('2026-08-05T07:05:00.000Z'));
    // 14:05 MESZ (Timed-Event-Fenster): Gast bekommt kein Gruppen-Meeting-Event
    await checkReminders(new Date('2026-08-05T12:05:00.000Z'));

    const bobReminders = db
      .prepare('SELECT kind, title FROM user_reminders WHERE user_id = ? ORDER BY id ASC')
      .all(bobId) as { kind: string; title: string }[];

    expect(bobReminders).toHaveLength(1);
    expect(bobReminders[0].kind).toBe('entity_reminder');
    expect(bobReminders[0].title).toContain('Aussichtspunkt');
    expect(bobReminders[0].title).not.toContain('Später verborgener Spot');
  });
});
