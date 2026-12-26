import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('Granulare Gast-Sichtbarkeit Migration (#1027)', () => {
  let dbPath: string | undefined;

  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    delete process.env.DB_PATH;

    if (dbPath) {
      rmSync(path.dirname(dbPath), { recursive: true, force: true });
      dbPath = undefined;
    }
  });

  it('ergänzt default_guest_visible und guest_visible additiv mit Default 0 und bleibt idempotent', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'reisotor-migration-test-1027-'));
    dbPath = path.join(dir, 'legacy.sqlite');

    const legacy = new Database(dbPath);
    legacy.exec(`
      CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL);
      CREATE TABLE trips (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
      CREATE TABLE diary_entries (
        id INTEGER PRIMARY KEY,
        trip_id INTEGER REFERENCES trips(id) ON DELETE CASCADE,
        author_id INTEGER NOT NULL REFERENCES users(id),
        title TEXT,
        content TEXT NOT NULL,
        images TEXT,
        created_at TEXT NOT NULL
      );
      CREATE TABLE spots (
        id INTEGER PRIMARY KEY,
        trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
        title TEXT NOT NULL
      );
      CREATE TABLE ideas (
        id INTEGER PRIMARY KEY,
        trip_id INTEGER REFERENCES trips(id) ON DELETE CASCADE,
        title TEXT NOT NULL
      );
    `);
    legacy
      .prepare("INSERT INTO users (id, username, password_hash) VALUES (1, 'alice', 'h')")
      .run();
    legacy.prepare("INSERT INTO trips (id, name) VALUES (1, 'Nordsee')").run();
    legacy
      .prepare(
        "INSERT INTO diary_entries (id, trip_id, author_id, title, content, created_at) VALUES (1, 1, 1, 'Tag 1', 'Hallo', '2026-07-01T10:00:00Z')"
      )
      .run();
    legacy.prepare("INSERT INTO spots (id, trip_id, title) VALUES (1, 1, 'Leuchtturm')").run();
    legacy.prepare("INSERT INTO ideas (id, trip_id, title) VALUES (1, 1, 'Wattwanderung')").run();
    legacy.close();

    process.env.DB_PATH = dbPath;
    const { db } = await import('../../src/db/index.js');

    const trip = db.prepare('SELECT default_guest_visible FROM trips WHERE id = 1').get() as {
      default_guest_visible: number;
    };
    const diary = db.prepare('SELECT guest_visible FROM diary_entries WHERE id = 1').get() as {
      guest_visible: number;
    };
    const spot = db.prepare('SELECT guest_visible FROM spots WHERE id = 1').get() as {
      guest_visible: number;
    };
    const idea = db.prepare('SELECT guest_visible FROM ideas WHERE id = 1').get() as {
      guest_visible: number;
    };

    expect(trip.default_guest_visible).toBe(0);
    expect(diary.guest_visible).toBe(0);
    expect(spot.guest_visible).toBe(0);
    expect(idea.guest_visible).toBe(0);

    // location_tracks akzeptiert 'guests' als visibility und startet per Default mit 'private'
    db.prepare(
      "INSERT INTO location_tracks (trip_id, user_id, title, started_at) VALUES (1, 1, 'Default Track', '2026-07-01T11:00:00Z')"
    ).run();
    db.prepare(
      "INSERT INTO location_tracks (trip_id, user_id, title, visibility, started_at) VALUES (1, 1, 'Guest Track', 'guests', '2026-07-01T12:00:00Z')"
    ).run();
    const tracks = db
      .prepare('SELECT title, visibility FROM location_tracks ORDER BY id')
      .all() as { title: string; visibility: string }[];
    expect(tracks).toEqual([
      { title: 'Default Track', visibility: 'private' },
      { title: 'Guest Track', visibility: 'guests' },
    ]);

    // Freigabe setzen und Neustart-Idempotenz prüfen
    db.prepare('UPDATE trips SET default_guest_visible = 1 WHERE id = 1').run();
    db.prepare('UPDATE diary_entries SET guest_visible = 1 WHERE id = 1').run();
    db.close();

    vi.resetModules();
    const { db: dbReloaded } = await import('../../src/db/index.js');
    expect(
      (
        dbReloaded.prepare('SELECT default_guest_visible FROM trips WHERE id = 1').get() as {
          default_guest_visible: number;
        }
      ).default_guest_visible
    ).toBe(1);
    expect(
      (
        dbReloaded.prepare('SELECT guest_visible FROM diary_entries WHERE id = 1').get() as {
          guest_visible: number;
        }
      ).guest_visible
    ).toBe(1);
    dbReloaded.close();
  });
});
