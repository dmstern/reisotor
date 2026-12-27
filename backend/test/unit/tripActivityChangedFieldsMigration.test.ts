import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('trip_activity changed_fields Migration (#1035)', () => {
  let dbPath: string | undefined;

  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    delete process.env.DB_PATH;

    if (dbPath) {
      rmSync(path.dirname(dbPath), { recursive: true, force: true });
    }
  });

  it('ergänzt changed_fields additiv auf bestehender trip_activity-Tabelle ohne Datenverlust', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'reisotor-migration-test-1035-'));
    dbPath = path.join(dir, 'legacy.sqlite');

    const legacy = new Database(dbPath);
    legacy.exec(`
      CREATE TABLE trips (id INTEGER PRIMARY KEY, name TEXT NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL);
      CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT NOT NULL, password_hash TEXT NOT NULL);
      CREATE TABLE trip_activity (
        id INTEGER PRIMARY KEY,
        trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
        domain TEXT NOT NULL,
        entity_id INTEGER,
        action TEXT NOT NULL,
        actor_user_id INTEGER NOT NULL REFERENCES users(id),
        created_at TEXT NOT NULL
      );
    `);
    legacy
      .prepare(
        `INSERT INTO trips (id, name, start_date, end_date) VALUES (1, 'Testreise', '2026-08-01', '2026-08-05')`
      )
      .run();
    legacy
      .prepare(`INSERT INTO users (id, username, password_hash) VALUES (1, 'anna', 'hash')`)
      .run();
    legacy
      .prepare(
        `INSERT INTO trip_activity (id, trip_id, domain, entity_id, action, actor_user_id, created_at)
         VALUES (10, 1, 'ideas', 42, 'updated', 1, ?)`
      )
      .run(new Date().toISOString());
    legacy.close();

    process.env.DB_PATH = dbPath;
    const { db } = await import('../../src/db/index.js');

    const columns = db.prepare("PRAGMA table_info('trip_activity')").all() as { name: string }[];
    expect(columns.some((col) => col.name === 'changed_fields')).toBe(true);

    const row = db
      .prepare(
        'SELECT id, domain, entity_id, action, changed_fields FROM trip_activity WHERE id = 10'
      )
      .get() as {
      id: number;
      domain: string;
      entity_id: number;
      action: string;
      changed_fields: string | null;
    };
    expect(row).toEqual({
      id: 10,
      domain: 'ideas',
      entity_id: 42,
      action: 'updated',
      changed_fields: null,
    });
  });
});
