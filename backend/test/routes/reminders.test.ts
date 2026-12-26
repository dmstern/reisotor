import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import bcrypt from 'bcrypt';
import type { FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { buildTestApp } from '../helpers/buildTestApp.js';

describe('reminders & unified notifications routes (#1029)', () => {
  let app: FastifyInstance;
  let db: Database.Database;
  let aliceCookie: string;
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

    const login = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'alice', password: 'correct-horse' },
    });
    const setCookie = login.headers['set-cookie'];
    aliceCookie = Array.isArray(setCookie) ? setCookie.join('; ') : String(setCookie);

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

  it('liefert und aktualisiert /api/reminders/settings inkl. Validierung', async () => {
    const getInitial = await app.inject({
      method: 'GET',
      url: '/api/reminders/settings',
      headers: { cookie: aliceCookie },
    });
    expect(getInitial.statusCode).toBe(200);
    const initial = getInitial.json();
    expect(initial.daily_time).toBe('08:30');
    expect(initial.timed_event_offsets).toEqual([60]);
    expect(initial.departure_days).toEqual([14, 7, 2, 1]);
    expect(initial.channels.departure).toEqual({ in_app: true, push: true, email: false });

    const putRes = await app.inject({
      method: 'PUT',
      url: '/api/reminders/settings',
      headers: { cookie: aliceCookie },
      payload: {
        timezone: 'Europe/Zurich',
        daily_time: '07:45',
        timed_event_offsets: [30, 120],
        departure_days: [7, 1],
        channels: {
          todos: { in_app: true, push: false, email: true },
        },
      },
    });
    expect(putRes.statusCode).toBe(200);
    const updated = putRes.json();
    expect(updated.timezone).toBe('Europe/Zurich');
    expect(updated.daily_time).toBe('07:45');
    expect(updated.timed_event_offsets).toEqual([120, 30]);
    expect(updated.departure_days).toEqual([7, 1]);
    expect(updated.channels.todos).toEqual({ in_app: true, push: false, email: true });

    const badTz = await app.inject({
      method: 'PUT',
      url: '/api/reminders/settings',
      headers: { cookie: aliceCookie },
      payload: { timezone: 'Mars/Olympus' },
    });
    expect(badTz.statusCode).toBe(400);

    const badTime = await app.inject({
      method: 'PUT',
      url: '/api/reminders/settings',
      headers: { cookie: aliceCookie },
      payload: { daily_time: '25:99' },
    });
    expect(badTime.statusCode).toBe(400);

    // Vorab-Erinnerungs-Modi & eigene Tage (#1030)
    const putPreTrip = await app.inject({
      method: 'PUT',
      url: '/api/reminders/settings',
      headers: { cookie: aliceCookie },
      payload: {
        packing_mode: 'custom',
        packing_days: [2, 10, 4],
        shopping_mode: 'custom',
        shopping_days: [1, 7],
      },
    });
    expect(putPreTrip.statusCode).toBe(200);
    const updatedPreTrip = putPreTrip.json();
    expect(updatedPreTrip.packing_mode).toBe('custom');
    expect(updatedPreTrip.packing_days).toEqual([10, 4, 2]);
    expect(updatedPreTrip.shopping_mode).toBe('custom');
    expect(updatedPreTrip.shopping_days).toEqual([7, 1]);

    const badMode = await app.inject({
      method: 'PUT',
      url: '/api/reminders/settings',
      headers: { cookie: aliceCookie },
      payload: { packing_mode: 'invalid' },
    });
    expect(badMode.statusCode).toBe(400);

    const badDays = await app.inject({
      method: 'PUT',
      url: '/api/reminders/settings',
      headers: { cookie: aliceCookie },
      payload: { shopping_days: [-1] },
    });
    expect(badDays.statusCode).toBe(400);
  });

  it('liefert Aktivitäten + sichtbare Erinnerungen vereinheitlicht in /api/notifications und markiert sie als gelesen', async () => {
    db.prepare(
      `INSERT INTO trip_activity (trip_id, domain, entity_id, action, actor_user_id, created_at)
       VALUES (?, 'todos', 1, 'created', ?, '2026-08-01T07:00:00.000Z')`
    ).run(tripId, bobId);

    const visibleReminderId = Number(
      db
        .prepare(
          `INSERT INTO user_reminders (
            user_id, trip_id, dedup_key, kind, domain, entity_id,
            title, body, target_url, in_app_visible, created_at
          ) VALUES (?, ?, 'briefing:2026-08-01', 'daily_briefing', 'todos', 1,
            'Tages-Briefing · Kroatien', 'ToDo fällig: Tickets drucken', '/trip/1/listen?tab=todo#todo-1', 1, '2026-08-01T08:30:00.000Z')`
        )
        .run(aliceId, tripId).lastInsertRowid
    );

    // Unsichtbare Dedup-Zeile darf nicht in der Inbox auftauchen
    db.prepare(
      `INSERT INTO user_reminders (
        user_id, trip_id, dedup_key, kind, domain, entity_id,
        title, body, target_url, in_app_visible, created_at
      ) VALUES (?, ?, 'departure:2026-08-01:7', 'departure_dedup', 'departure', ?,
        '', '', '/trip/1', 0, '2026-07-25T08:30:00.000Z')`
    ).run(aliceId, tripId, tripId);

    const listRes = await app.inject({
      method: 'GET',
      url: `/api/notifications?trip_id=${tripId}`,
      headers: { cookie: aliceCookie },
    });
    expect(listRes.statusCode).toBe(200);
    const items = listRes.json() as Array<{
      id: number;
      kind: string;
      title?: string;
      read: boolean;
    }>;
    expect(items).toHaveLength(2);
    expect(items[0].kind).toBe('reminder');
    expect(items[0].id).toBe(visibleReminderId);
    expect(items[0].title).toBe('Tages-Briefing · Kroatien');
    expect(items[0].read).toBe(false);
    expect(items[1].kind).toBe('activity');
    expect(items[1].read).toBe(false);

    // Einzelne Erinnerung als gelesen markieren
    const markReminder = await app.inject({
      method: 'POST',
      url: `/api/notifications/reminders/${visibleReminderId}/read`,
      headers: { cookie: aliceCookie },
    });
    expect(markReminder.statusCode).toBe(204);

    const afterSingle = (
      await app.inject({
        method: 'GET',
        url: `/api/notifications?trip_id=${tripId}`,
        headers: { cookie: aliceCookie },
      })
    ).json() as Array<{ kind: string; read: boolean }>;
    expect(afterSingle.find((i) => i.kind === 'reminder')?.read).toBe(true);
    expect(afterSingle.find((i) => i.kind === 'activity')?.read).toBe(false);

    // read-all markiert verbleibende Aktivitäten & Erinnerungen
    const readAll = await app.inject({
      method: 'POST',
      url: '/api/notifications/read-all',
      headers: { cookie: aliceCookie },
      payload: { trip_id: tripId },
    });
    expect(readAll.statusCode).toBe(204);

    const afterAll = (
      await app.inject({
        method: 'GET',
        url: `/api/notifications?trip_id=${tripId}`,
        headers: { cookie: aliceCookie },
      })
    ).json() as Array<{ read: boolean }>;
    expect(afterAll.every((i) => i.read)).toBe(true);
  });
});
