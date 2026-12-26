import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('Urlaubs-Rollen & Einladungs-Links Migration (#1026)', () => {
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

  it('backfillt bestehende trip_members einmalig auf admin, behält Default member und legt trip_invite_links an', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'reisotor-migration-test-1026-'));
    dbPath = path.join(dir, 'legacy.sqlite');

    const legacy = new Database(dbPath);
    legacy.exec(`
      CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL);
      CREATE TABLE trips (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
      CREATE TABLE trip_members (
        id INTEGER PRIMARY KEY,
        trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        UNIQUE(trip_id, user_id)
      );
    `);
    legacy
      .prepare(
        "INSERT INTO users (id, username, password_hash) VALUES (1, 'alice', 'h'), (2, 'bob', 'h'), (3, 'carol', 'h')"
      )
      .run();
    legacy.prepare("INSERT INTO trips (id, name) VALUES (1, 'Alpen')").run();
    legacy
      .prepare(
        "INSERT INTO trip_members (trip_id, user_id, created_at) VALUES (1, 1, '2026-01-01T00:00:00Z'), (1, 2, '2026-01-02T00:00:00Z')"
      )
      .run();
    legacy.close();

    process.env.DB_PATH = dbPath;
    const { db } = await import('../../src/db/index.js');

    // 1. Bestehende Mitglieder wurden auf 'admin' migriert
    const migratedRoles = db
      .prepare('SELECT user_id, role FROM trip_members WHERE trip_id = 1 ORDER BY user_id')
      .all() as { user_id: number; role: string }[];
    expect(migratedRoles).toEqual([
      { user_id: 1, role: 'admin' },
      { user_id: 2, role: 'admin' },
    ]);

    // 2. Neues Mitglied ohne explizite Rolle bekommt Default 'member'
    db.prepare(
      "INSERT INTO trip_members (trip_id, user_id, created_at) VALUES (1, 3, '2026-01-03T00:00:00Z')"
    ).run();
    const newMember = db
      .prepare('SELECT role FROM trip_members WHERE trip_id = 1 AND user_id = 3')
      .get() as { role: string };
    expect(newMember.role).toBe('member');

    // 3. trip_invite_links-Tabelle existiert und erzwingt CHECK + UNIQUE Constraints
    db.prepare(
      `INSERT INTO trip_invite_links (trip_id, role, token, enabled, created_by, created_at, updated_at)
       VALUES (1, 'member', 'tok-123', 1, 1, '2026-01-04T00:00:00Z', '2026-01-04T00:00:00Z')`
    ).run();

    expect(() =>
      db
        .prepare(
          `INSERT INTO trip_invite_links (trip_id, role, token, enabled, created_by, created_at, updated_at)
           VALUES (1, 'admin', 'tok-bad', 1, 1, '2026-01-04T00:00:00Z', '2026-01-04T00:00:00Z')`
        )
        .run()
    ).toThrow();

    db.close();

    // 4. Idempotenz: zweiter Start überschreibt 'member' NICHT wieder auf 'admin'
    vi.resetModules();
    const { db: dbReloaded } = await import('../../src/db/index.js');
    const rolesAfterRestart = dbReloaded
      .prepare('SELECT user_id, role FROM trip_members WHERE trip_id = 1 ORDER BY user_id')
      .all() as { user_id: number; role: string }[];
    expect(rolesAfterRestart).toEqual([
      { user_id: 1, role: 'admin' },
      { user_id: 2, role: 'admin' },
      { user_id: 3, role: 'member' },
    ]);
    dbReloaded.close();
  });
});
