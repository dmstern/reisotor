import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('Direkte Kalender-Projektion Migration (#800)', () => {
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

  it('migriert shadow schedule_items (idea_id und auto_created spot_id) nach ideas.date und spot_dates', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'reisotor-migration-test-800-'));
    dbPath = path.join(dir, 'legacy.sqlite');

    const legacy = new Database(dbPath);
    legacy.exec(`
      CREATE TABLE trips (id INTEGER PRIMARY KEY, name TEXT NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL);
      CREATE TABLE ideas (id INTEGER PRIMARY KEY, trip_id INTEGER, title TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0, deleted_at TEXT);
      CREATE TABLE spots (id INTEGER PRIMARY KEY, trip_id INTEGER, title TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0, deleted_at TEXT);
      CREATE TABLE diary_entries (id INTEGER PRIMARY KEY, trip_id INTEGER, title TEXT NOT NULL, date TEXT, is_draft INTEGER NOT NULL DEFAULT 0, deleted_at TEXT, created_at TEXT DEFAULT '2026-08-04');
      CREATE TABLE diary_spots (entry_id INTEGER NOT NULL, spot_id INTEGER NOT NULL);
      CREATE TABLE schedule_items (id INTEGER PRIMARY KEY, trip_id INTEGER, date TEXT NOT NULL, time TEXT, end_date TEXT, end_time TEXT, title TEXT NOT NULL, note TEXT, location TEXT, idea_id INTEGER, spot_id INTEGER, auto_created INTEGER DEFAULT 0, user_modified INTEGER DEFAULT 0, done INTEGER NOT NULL DEFAULT 0, deleted_at TEXT);
    `);
    legacy
      .prepare(
        `INSERT INTO trips (id, name, start_date, end_date) VALUES (1, 'Sommerurlaub', '2026-08-01', '2026-08-14')`
      )
      .run();
    legacy
      .prepare(
        `INSERT INTO ideas (id, trip_id, title, done) VALUES (1, 1, 'Bootstour', 0), (2, 1, 'Stadtführung', 0)`
      )
      .run();
    legacy
      .prepare(
        `INSERT INTO spots (id, trip_id, title, done) VALUES (10, 1, 'Aussichtspunkt', 0), (11, 1, 'Tagebuch-Spot', 1)`
      )
      .run();
    legacy
      .prepare(
        `INSERT INTO schedule_items (id, trip_id, date, time, title, idea_id, spot_id, auto_created, user_modified, done)
         VALUES
           (101, 1, '2026-08-05', NULL, 'Bootstour', 1, NULL, 0, 0, 1),
           (102, 1, '2026-08-06', '14:00', 'Stadtführung', 2, NULL, 0, 1, 0),
           (103, 1, '2026-08-07', NULL, 'Aussichtspunkt', NULL, 10, 1, 0, 1),
           (104, 1, '2026-08-08', '19:30', 'Abendessen am Aussichtspunkt', NULL, 10, 0, 1, 0)`
      )
      .run();
    legacy
      .prepare(
        `INSERT INTO diary_entries (id, trip_id, title, date, is_draft) VALUES (200, 1, 'Toller Tag', '2026-08-09', 0)`
      )
      .run();
    legacy.prepare(`INSERT INTO diary_spots (entry_id, spot_id) VALUES (200, 11)`).run();
    legacy.close();

    process.env.DB_PATH = dbPath;
    const { db } = await import('../../src/db/index.js');

    const idea1 = db.prepare('SELECT date, done FROM ideas WHERE id = 1').get() as {
      date: string | null;
      done: number;
    };
    expect(idea1).toEqual({ date: '2026-08-05', done: 1 });

    const idea2 = db.prepare('SELECT date, done FROM ideas WHERE id = 2').get() as {
      date: string | null;
      done: number;
    };
    expect(idea2).toEqual({ date: '2026-08-06', done: 0 });

    // Reiner Schatten-Termin der Tour (101) & auto_created Spot-Termin (103) wurden entfernt
    expect(db.prepare('SELECT id FROM schedule_items WHERE id = 101').get()).toBeUndefined();
    expect(db.prepare('SELECT id FROM schedule_items WHERE id = 103').get()).toBeUndefined();

    // Manuell bearbeiteter Termin (102) bleibt ohne idea_id erhalten, manueller Spot-Termin (104) bleibt erhalten
    const keptTourItem = db
      .prepare('SELECT id, idea_id, time FROM schedule_items WHERE id = 102')
      .get() as {
      id: number;
      idea_id: number | null;
      time: string;
    };
    expect(keptTourItem).toEqual({ id: 102, idea_id: null, time: '14:00' });
    expect(db.prepare('SELECT id FROM schedule_items WHERE id = 104').get()).toBeDefined();

    // spot_dates enthält Besuchstage aus schedule_items UND Tagebuch-Verknüpfung
    const spot10Dates = db
      .prepare('SELECT date, done FROM spot_dates WHERE spot_id = 10 ORDER BY date')
      .all() as { date: string; done: number }[];
    expect(spot10Dates).toEqual([
      { date: '2026-08-07', done: 1 },
      { date: '2026-08-08', done: 0 },
    ]);

    const spot11Dates = db
      .prepare('SELECT date, done FROM spot_dates WHERE spot_id = 11')
      .all() as { date: string; done: number }[];
    expect(spot11Dates).toEqual([{ date: '2026-08-09', done: 1 }]);
  });

  it('überträgt spots.done auf verknüpfte spot_dates und modifizierte schedule_items bei der Migration', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'reisotor-migration-test-done-'));
    dbPath = path.join(dir, 'legacy.sqlite');

    const legacy = new Database(dbPath);
    legacy.exec(`
      CREATE TABLE trips (id INTEGER PRIMARY KEY, name TEXT NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL);
      CREATE TABLE spots (id INTEGER PRIMARY KEY, trip_id INTEGER, title TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 1);
      CREATE TABLE schedule_items (id INTEGER PRIMARY KEY, trip_id INTEGER, date TEXT NOT NULL, time TEXT, title TEXT NOT NULL, spot_id INTEGER);
    `);
    legacy
      .prepare(
        `INSERT INTO trips (id, name, start_date, end_date) VALUES (1, 'Sommerurlaub', '2026-08-01', '2026-08-14')`
      )
      .run();
    legacy
      .prepare(`INSERT INTO spots (id, trip_id, title, done) VALUES (10, 1, 'Museum', 1)`)
      .run();
    legacy
      .prepare(
        `INSERT INTO schedule_items (id, trip_id, date, time, title, spot_id)
         VALUES
           (100, 1, '2026-08-03', NULL, 'Museum', 10),
           (101, 1, '2026-08-04', '10:00', 'Museum mit Führung', 10)`
      )
      .run();
    legacy.close();

    process.env.DB_PATH = dbPath;
    const { db } = await import('../../src/db/index.js');

    // Unmodifizierter Alt-Termin (100) wird nach spot_dates (done=1) migriert und aus schedule_items entfernt
    expect(db.prepare('SELECT id FROM schedule_items WHERE id = 100').get()).toBeUndefined();
    const spotDateRow = db
      .prepare('SELECT date, done FROM spot_dates WHERE spot_id = 10 AND date = ?')
      .get('2026-08-03') as { date: string; done: number } | undefined;
    expect(spotDateRow).toEqual({ date: '2026-08-03', done: 1 });

    // Modifizierter Termin (101) bleibt in schedule_items erhalten und übernimmt spots.done
    const scheduleRow = db.prepare('SELECT id, done FROM schedule_items WHERE id = 101').get() as
      { id: number; done: number } | undefined;

    expect(scheduleRow?.done).toBe(1);
  });

  it('schützt bearbeitete auto_created-Spot-Termine und bereinigt unmodifizierte Alt-Termine (#800)', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'reisotor-migration-test-legacy-auto-'));
    dbPath = path.join(dir, 'legacy.sqlite');

    const legacy = new Database(dbPath);
    legacy.exec(`
      CREATE TABLE trips (id INTEGER PRIMARY KEY, name TEXT NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL);
      CREATE TABLE ideas (id INTEGER PRIMARY KEY, trip_id INTEGER, title TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0, deleted_at TEXT);
      CREATE TABLE spots (id INTEGER PRIMARY KEY, trip_id INTEGER, title TEXT NOT NULL, category TEXT, maps_link TEXT, done INTEGER NOT NULL DEFAULT 0, deleted_at TEXT);
      CREATE TABLE schedule_items (
        id INTEGER PRIMARY KEY,
        trip_id INTEGER,
        date TEXT NOT NULL,
        time TEXT,
        end_date TEXT,
        end_time TEXT,
        title TEXT NOT NULL,
        note TEXT,
        location TEXT,
        maps_link TEXT,
        idea_id INTEGER,
        spot_id INTEGER,
        auto_created INTEGER DEFAULT 0,
        user_modified INTEGER DEFAULT 0,
        done INTEGER NOT NULL DEFAULT 0,
        deleted_at TEXT
      );
    `);
    legacy
      .prepare(
        `INSERT INTO trips (id, name, start_date, end_date) VALUES (1, 'Lissabon', '2026-09-01', '2026-09-10')`
      )
      .run();
    legacy
      .prepare(`INSERT INTO ideas (id, trip_id, title, done) VALUES (1, 1, 'Altstadt-Tour', 0)`)
      .run();
    legacy
      .prepare(
        `INSERT INTO spots (id, trip_id, title, category, maps_link, done)
         VALUES
           (10, 1, 'Castelo', 'Sehenswürdigkeit', 'https://maps.google.com/?q=castelo', 0),
           (11, 1, 'Hotel Alfama', 'Unterkunft', NULL, 0)`
      )
      .run();
    legacy
      .prepare(
        `INSERT INTO schedule_items (id, trip_id, date, time, end_date, title, note, maps_link, idea_id, spot_id, auto_created, user_modified, done)
         VALUES
           -- Unmodifizierter auto_created=1-Termin mit vom Spot kopiertem maps_link & leerem <p></p> -> löschen
           (201, 1, '2026-09-02', NULL, '2026-09-02', 'Castelo', '<p></p>', 'https://maps.google.com/?q=castelo', NULL, 10, 1, 0, 0),
           -- Unmodifizierter Alt-Termin aus Version vor auto_created (auto_created=0) -> löschen (kein Duplikat)
           (202, 1, '2026-09-03', NULL, NULL, 'Castelo', NULL, NULL, NULL, 10, 0, 0, 1),
           -- Bearbeiteter auto_created=1-Termin ohne user_modified-Flag (Uhrzeit gesetzt) -> behalten!
           (203, 1, '2026-09-04', '11:30', NULL, 'Castelo', NULL, NULL, NULL, 10, 1, 0, 0),
           -- Bearbeiteter auto_created=1-Termin ohne user_modified-Flag (Titel geändert) -> behalten!
           (204, 1, '2026-09-05', NULL, NULL, 'Castelo Sonnenuntergang', NULL, NULL, NULL, 10, 1, 0, 0),
           -- Unterkunft-Termin -> behalten (Unterkünfte werden nicht über spot_dates projiziert)
           (205, 1, '2026-09-01', NULL, NULL, 'Hotel Alfama', NULL, NULL, NULL, 11, 1, 0, 0),
           -- Tour-Termin mit geändertem Titel ohne user_modified=1 -> entkoppeln & behalten!
           (206, 1, '2026-09-06', NULL, NULL, 'Altstadt-Tour Spezial', NULL, NULL, 1, NULL, 0, 0, 0)`
      )
      .run();
    legacy.close();

    process.env.DB_PATH = dbPath;
    const { db } = await import('../../src/db/index.js');

    expect(db.prepare('SELECT id FROM schedule_items WHERE id = 201').get()).toBeUndefined();
    expect(db.prepare('SELECT id FROM schedule_items WHERE id = 202').get()).toBeUndefined();

    expect(db.prepare('SELECT id, time FROM schedule_items WHERE id = 203').get()).toEqual({
      id: 203,
      time: '11:30',
    });
    expect(db.prepare('SELECT id, title FROM schedule_items WHERE id = 204').get()).toEqual({
      id: 204,
      title: 'Castelo Sonnenuntergang',
    });
    expect(db.prepare('SELECT id, spot_id FROM schedule_items WHERE id = 205').get()).toEqual({
      id: 205,
      spot_id: 11,
    });
    expect(
      db.prepare('SELECT id, idea_id, title FROM schedule_items WHERE id = 206').get()
    ).toEqual({
      id: 206,
      idea_id: null,
      title: 'Altstadt-Tour Spezial',
    });

    const spot10Dates = db
      .prepare('SELECT date, done FROM spot_dates WHERE spot_id = 10 ORDER BY date')
      .all() as { date: string; done: number }[];
    expect(spot10Dates).toEqual([
      { date: '2026-09-02', done: 0 },
      { date: '2026-09-03', done: 1 },
      { date: '2026-09-04', done: 0 },
      { date: '2026-09-05', done: 0 },
    ]);
    expect(db.prepare('SELECT * FROM spot_dates WHERE spot_id = 11').all()).toEqual([]);

    const idea1 = db.prepare('SELECT date FROM ideas WHERE id = 1').get() as {
      date: string | null;
    };
    expect(idea1.date).toBe('2026-09-06');
  });
});

describe('ideas -> excursion_legs Transport-Backfill', () => {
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

  it('überträgt Transport-Felder einer Tour auf einen neuen excursion_legs-Eintrag (Issue #361)', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'reisotor-migration-test-legs-'));
    dbPath = path.join(dir, 'legacy.sqlite');

    const legacy = new Database(dbPath);
    legacy.exec(`
      CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT NOT NULL, password TEXT NOT NULL);
      CREATE TABLE trips (id INTEGER PRIMARY KEY, name TEXT NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL);
      CREATE TABLE budget_items (id INTEGER PRIMARY KEY, trip_id INTEGER);
      CREATE TABLE ideas (
        id INTEGER PRIMARY KEY,
        trip_id INTEGER,
        title TEXT NOT NULL,
        role TEXT,
        transport_type TEXT,
        departure_time TEXT,
        arrival_time TEXT,
        checkin_info TEXT,
        seat TEXT,
        luggage TEXT,
        ticket_link TEXT,
        amount REAL,
        paid_by_user_id INTEGER,
        budget_expense_id INTEGER
      );
      CREATE TABLE spots (id INTEGER PRIMARY KEY, trip_id INTEGER, title TEXT NOT NULL);
      CREATE TABLE excursion_spots (idea_id INTEGER, spot_id INTEGER, position INTEGER);
    `);

    legacy
      .prepare(`INSERT INTO users (id, email, password) VALUES (1, 'test@test.com', 'test')`)
      .run();
    legacy
      .prepare(
        `INSERT INTO trips (id, name, start_date, end_date) VALUES (1, 'Urlaub', '2026-08-01', '2026-08-14')`
      )
      .run();
    legacy.prepare(`INSERT INTO budget_items (id, trip_id) VALUES (99, 1)`).run();
    legacy
      .prepare(
        `
      INSERT INTO ideas (
        id, trip_id, title, role, transport_type, departure_time, arrival_time,
        checkin_info, seat, luggage, ticket_link, amount, paid_by_user_id, budget_expense_id
      ) VALUES (
        42, 1, 'Hinfahrt', 'arrival', 'Zug', '10:00', '14:00',
        'Gleis 9', 'Wagen 2 Platz 14', '1 Koffer', 'http://ticket', 49.90, 1, 99
      )
    `
      )
      .run();
    legacy
      .prepare(`INSERT INTO spots (id, trip_id, title) VALUES (10, 1, 'Start'), (11, 1, 'Ziel')`)
      .run();
    legacy
      .prepare(
        `INSERT INTO excursion_spots (idea_id, spot_id, position) VALUES (42, 10, 0), (42, 11, 1)`
      )
      .run();

    legacy.close();

    process.env.DB_PATH = dbPath;
    const { db } = await import('../../src/db/index.js');

    const legRow = db.prepare('SELECT * FROM excursion_legs WHERE idea_id = 42').get() as Record<
      string,
      unknown
    >;

    expect(legRow).toBeDefined();
    expect(legRow.position).toBe(0);
    expect(legRow.from_spot_id).toBe(10);
    expect(legRow.to_spot_id).toBe(11);
    expect(legRow.transport_type).toBe('Zug');
    expect(legRow.departure_time).toBe('10:00');
    expect(legRow.arrival_time).toBe('14:00');
    expect(legRow.checkin_info).toBe('Gleis 9');
    expect(legRow.seat).toBe('Wagen 2 Platz 14');
    expect(legRow.luggage).toBe('1 Koffer');
    expect(legRow.ticket_link).toBe('http://ticket');
    expect(legRow.amount).toBe(49.9);
    expect(legRow.paid_by_user_id).toBe(1);
    expect(legRow.budget_expense_id).toBe(99);
  });
});

describe('trip_categories Schema-Initialisierung', () => {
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

  it('erstellt die Tabelle trip_categories mit Indizes', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'reisotor-categories-test-'));
    dbPath = path.join(dir, 'test.sqlite');

    process.env.DB_PATH = dbPath;
    const { db } = await import('../../src/db/index.js');

    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='trip_categories'")
      .all() as { name: string }[];
    expect(tables.length).toBe(1);

    const columns = db.prepare('PRAGMA table_info(trip_categories)').all() as {
      name: string;
      type: string;
    }[];
    const columnNames = columns.map((c) => c.name);
    expect(columnNames).toContain('id');
    expect(columnNames).toContain('trip_id');
    expect(columnNames).toContain('type');
    expect(columnNames).toContain('name');
    expect(columnNames).toContain('icon');
    expect(columnNames).toContain('emoji');
    expect(columnNames).toContain('color');
    expect(columnNames).toContain('is_hidden');
  });
});

describe('location_tracks.end_reason Migration', () => {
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

  it('ergänzt die Spalte end_reason in einer bestehenden location_tracks Tabelle', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'reisotor-tracks-migration-test-'));
    dbPath = path.join(dir, 'legacy.sqlite');

    const legacy = new Database(dbPath);
    legacy.exec(`
      CREATE TABLE trips (id INTEGER PRIMARY KEY, name TEXT NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL);
      CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT NOT NULL, name TEXT NOT NULL, password TEXT NOT NULL);
      CREATE TABLE location_tracks (
        id INTEGER PRIMARY KEY,
        trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        excursion_id INTEGER,
        title TEXT,
        visibility TEXT NOT NULL DEFAULT 'private',
        started_at TEXT NOT NULL,
        ended_at TEXT,
        deleted_at TEXT
      );
    `);
    legacy
      .prepare(
        `INSERT INTO trips (id, name, start_date, end_date) VALUES (1, 'Test-Trip', '2026-09-01', '2026-09-10')`
      )
      .run();
    legacy
      .prepare(
        `INSERT INTO users (id, email, name, password) VALUES (1, 'test@example.com', 'Tester', 'secret')`
      )
      .run();
    legacy
      .prepare(
        `INSERT INTO location_tracks (id, trip_id, user_id, started_at) VALUES (1, 1, 1, '2026-09-25T10:00:00Z')`
      )
      .run();
    legacy.close();

    process.env.DB_PATH = dbPath;
    const { db } = await import('../../src/db/index.js');

    const columns = db.prepare('PRAGMA table_info(location_tracks)').all() as { name: string }[];
    expect(columns.some((c) => c.name === 'end_reason')).toBe(true);

    const row = db.prepare('SELECT id, end_reason FROM location_tracks WHERE id = 1').get() as {
      id: number;
      end_reason: string | null;
    };
    expect(row.end_reason).toBeNull();
  });

  it('ergänzt Routing-Spalten auf excursion_legs und legt routing_cache Tabelle an', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'reisotor-migration-test-routing-'));
    dbPath = path.join(dir, 'legacy.sqlite');

    const legacy = new Database(dbPath);
    legacy.exec(`
      CREATE TABLE trips (id INTEGER PRIMARY KEY, name TEXT NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL);
      CREATE TABLE ideas (id INTEGER PRIMARY KEY, trip_id INTEGER, title TEXT NOT NULL);
      CREATE TABLE spots (id INTEGER PRIMARY KEY, trip_id INTEGER, title TEXT NOT NULL);
      CREATE TABLE excursion_legs (
        id INTEGER PRIMARY KEY,
        idea_id INTEGER NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
        position INTEGER NOT NULL DEFAULT 0,
        from_spot_id INTEGER NOT NULL REFERENCES spots(id) ON DELETE CASCADE,
        to_spot_id INTEGER NOT NULL REFERENCES spots(id) ON DELETE CASCADE
      );
    `);
    legacy
      .prepare(
        `INSERT INTO trips (id, name, start_date, end_date) VALUES (1, 'Trip', '2026-09-01', '2026-09-10')`
      )
      .run();
    legacy.prepare(`INSERT INTO ideas (id, trip_id, title) VALUES (1, 1, 'Tour 1')`).run();
    legacy
      .prepare(`INSERT INTO spots (id, trip_id, title) VALUES (1, 1, 'Spot A'), (2, 1, 'Spot B')`)
      .run();
    legacy
      .prepare(
        `INSERT INTO excursion_legs (id, idea_id, position, from_spot_id, to_spot_id) VALUES (1, 1, 0, 1, 2)`
      )
      .run();
    legacy.close();

    process.env.DB_PATH = dbPath;
    const { db } = await import('../../src/db/index.js');

    const legColumns = db.prepare('PRAGMA table_info(excursion_legs)').all() as { name: string }[];
    expect(legColumns.some((c) => c.name === 'route_geometry')).toBe(true);
    expect(legColumns.some((c) => c.name === 'distance_meters')).toBe(true);
    expect(legColumns.some((c) => c.name === 'duration_seconds')).toBe(true);
    expect(legColumns.some((c) => c.name === 'routing_profile')).toBe(true);

    const cacheColumns = db.prepare('PRAGMA table_info(routing_cache)').all() as { name: string }[];
    expect(cacheColumns.length).toBeGreaterThan(0);
    expect(cacheColumns.some((c) => c.name === 'response_json')).toBe(true);
  });
});

describe('location_track_points.altitude Migration', () => {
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

  it('ergänzt die Spalte altitude in einer bestehenden location_track_points Tabelle, behält Altpunkte mit NULL und speichert neue Höhendaten', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'reisotor-track-points-migration-test-'));
    dbPath = path.join(dir, 'legacy.sqlite');

    const legacy = new Database(dbPath);
    legacy.exec(`
      CREATE TABLE trips (id INTEGER PRIMARY KEY, name TEXT NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL);
      CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT NOT NULL, name TEXT NOT NULL, password TEXT NOT NULL);
      CREATE TABLE location_tracks (
        id INTEGER PRIMARY KEY,
        trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT,
        visibility TEXT NOT NULL DEFAULT 'private',
        started_at TEXT NOT NULL
      );
      CREATE TABLE location_track_points (
        id INTEGER PRIMARY KEY,
        track_id INTEGER NOT NULL REFERENCES location_tracks(id) ON DELETE CASCADE,
        lat REAL NOT NULL,
        lng REAL NOT NULL,
        recorded_at TEXT NOT NULL,
        accuracy REAL
      );
    `);
    legacy
      .prepare(
        `INSERT INTO trips (id, name, start_date, end_date) VALUES (1, 'Test-Trip', '2026-09-01', '2026-09-10')`
      )
      .run();
    legacy
      .prepare(
        `INSERT INTO users (id, email, name, password) VALUES (1, 'test@example.com', 'Tester', 'secret')`
      )
      .run();
    legacy
      .prepare(
        `INSERT INTO location_tracks (id, trip_id, user_id, started_at) VALUES (1, 1, 1, '2026-09-25T10:00:00Z')`
      )
      .run();
    legacy
      .prepare(
        `INSERT INTO location_track_points (id, track_id, lat, lng, recorded_at, accuracy) VALUES (1, 1, 48.2082, 16.3738, '2026-09-25T10:00:00Z', 5.0)`
      )
      .run();
    legacy.close();

    process.env.DB_PATH = dbPath;
    const { db } = await import('../../src/db/index.js');

    const columns = db.prepare('PRAGMA table_info(location_track_points)').all() as {
      name: string;
      type: string;
    }[];
    const altitudeCol = columns.find((c) => c.name === 'altitude');
    expect(altitudeCol).toBeDefined();
    expect(altitudeCol?.type.toUpperCase()).toBe('REAL');

    // Bestehende Altpunkte haben altitude = null
    const existingRow = db
      .prepare('SELECT id, lat, lng, altitude FROM location_track_points WHERE id = 1')
      .get() as {
      id: number;
      lat: number;
      lng: number;
      altitude: number | null;
    };
    expect(existingRow.altitude).toBeNull();

    // Neue Punkte können Höhendaten speichern
    db.prepare(
      'INSERT INTO location_track_points (id, track_id, lat, lng, recorded_at, accuracy, altitude) VALUES (2, 1, 48.2090, 16.3750, ?, 4.5, ?)'
    ).run('2026-09-25T10:00:10Z', 235.6);

    const newRow = db
      .prepare('SELECT id, lat, lng, altitude FROM location_track_points WHERE id = 2')
      .get() as {
      id: number;
      lat: number;
      lng: number;
      altitude: number | null;
    };
    expect(newRow.altitude).toBe(235.6);
  });

  it('erstellt die Spalte altitude standardmäßig bei einer neuen Datenbank', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'reisotor-track-points-fresh-test-'));
    dbPath = path.join(dir, 'fresh.sqlite');

    process.env.DB_PATH = dbPath;
    const { db } = await import('../../src/db/index.js');

    const columns = db.prepare('PRAGMA table_info(location_track_points)').all() as {
      name: string;
      type: string;
    }[];
    const altitudeCol = columns.find((c) => c.name === 'altitude');
    expect(altitudeCol).toBeDefined();
    expect(altitudeCol?.type.toUpperCase()).toBe('REAL');
  });

  it('ergänzt die Spalte deleted_at in trip_categories bei einer bestehenden Datenbank', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'reisotor-trip-cat-migration-test-'));
    dbPath = path.join(dir, 'legacy.sqlite');

    const legacy = new Database(dbPath);
    legacy.exec(`
      CREATE TABLE trips (id INTEGER PRIMARY KEY, name TEXT NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL);
      CREATE TABLE trip_categories (
        id INTEGER PRIMARY KEY,
        trip_id INTEGER NOT NULL,
        type TEXT NOT NULL,
        name TEXT NOT NULL,
        is_hidden INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `);
    legacy.close();

    process.env.DB_PATH = dbPath;
    const { db } = await import('../../src/db/index.js');

    const columns = db.prepare('PRAGMA table_info(trip_categories)').all() as {
      name: string;
      type: string;
    }[];
    const deletedAtCol = columns.find((c) => c.name === 'deleted_at');
    expect(deletedAtCol).toBeDefined();
    const defaultNameCol = columns.find((c) => c.name === 'default_name');
    expect(defaultNameCol).toBeDefined();
  });

  it('ergänzt default_name und führt Backfill für bestehende Standardkategorien durch', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'reisotor-trip-cat-default-name-test-'));
    dbPath = path.join(dir, 'legacy.sqlite');

    const legacy = new Database(dbPath);
    legacy.exec(`
      CREATE TABLE trips (id INTEGER PRIMARY KEY, name TEXT NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL);
      CREATE TABLE trip_categories (
        id INTEGER PRIMARY KEY,
        trip_id INTEGER NOT NULL,
        type TEXT NOT NULL,
        name TEXT NOT NULL,
        is_hidden INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `);
    legacy
      .prepare(
        `INSERT INTO trips (id, name, start_date, end_date) VALUES (1, 'Test', '2026-06-01', '2026-06-15')`
      )
      .run();
    legacy
      .prepare(
        `INSERT INTO trip_categories (id, trip_id, type, name) VALUES (1, 1, 'spot', 'Flughafennnnn')`
      )
      .run();
    legacy
      .prepare(
        `INSERT INTO trip_categories (id, trip_id, type, name) VALUES (2, 1, 'spot', 'Restaurant')`
      )
      .run();
    legacy
      .prepare(
        `INSERT INTO trip_categories (id, trip_id, type, name) VALUES (3, 1, 'spot', 'MeinGeheimerSpot')`
      )
      .run();
    legacy.close();

    process.env.DB_PATH = dbPath;
    const { db } = await import('../../src/db/index.js');

    const rows = db
      .prepare('SELECT id, name, default_name FROM trip_categories ORDER BY id ASC')
      .all() as {
      id: number;
      name: string;
      default_name: string | null;
    }[];

    expect(rows[0].default_name).toBe('Flughafen'); // Präfix-Match
    expect(rows[1].default_name).toBe('Restaurant'); // Exakter Match
    expect(rows[2].default_name).toBeNull(); // Custom, kein Match
  });
});

describe('instance_settings und remote_image_cache Tabellen-Initialisierung', () => {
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

  it('erstellt instance_settings und remote_image_cache Tabellen additiv', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'reisotor-settings-cache-test-'));
    dbPath = path.join(dir, 'test.sqlite');

    process.env.DB_PATH = dbPath;
    const { db } = await import('../../src/db/index.js');

    const instanceSettings = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='instance_settings'")
      .get() as { name: string } | undefined;
    expect(instanceSettings?.name).toBe('instance_settings');

    const remoteImageCache = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='remote_image_cache'")
      .get() as { name: string } | undefined;
    expect(remoteImageCache?.name).toBe('remote_image_cache');

    const resetTokens = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='password_reset_tokens'")
      .get() as { name: string } | undefined;
    expect(resetTokens?.name).toBe('password_reset_tokens');

    const verifyTokens = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='email_verification_tokens'"
      )
      .get() as { name: string } | undefined;
    expect(verifyTokens?.name).toBe('email_verification_tokens');

    const verifyTokenCols = db.prepare('PRAGMA table_info(email_verification_tokens)').all() as {
      name: string;
    }[];
    expect(verifyTokenCols.some((c) => c.name === 'pending_email')).toBe(true);

    const userCols = db.prepare('PRAGMA table_info(users)').all() as { name: string }[];
    expect(userCols.some((c) => c.name === 'is_email_verified')).toBe(true);

    const adminMessages = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='admin_messages'")
      .get() as { name: string } | undefined;
    expect(adminMessages?.name).toBe('admin_messages');

    const adminMessageCols = db.prepare('PRAGMA table_info(admin_messages)').all() as {
      name: string;
    }[];
    expect(adminMessageCols.some((c) => c.name === 'type')).toBe(true);
    expect(adminMessageCols.some((c) => c.name === 'message')).toBe(true);
    expect(adminMessageCols.some((c) => c.name === 'status')).toBe(true);
  });
});

describe('uploads Tabellen-Initialisierung und Backfill (#629)', () => {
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

  it('erstellt uploads-Tabelle und migriert bestehende Attachments, Spots und Tagebuchbilder', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'reisotor-uploads-migration-test-'));
    dbPath = path.join(dir, 'test.sqlite');

    // Altes Schema simulieren
    const legacy = new Database(dbPath);
    legacy.exec(`
      CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT, password_hash TEXT);
      CREATE TABLE trips (id INTEGER PRIMARY KEY, name TEXT, start_date TEXT, end_date TEXT, image_url TEXT);
      CREATE TABLE spots (id INTEGER PRIMARY KEY, trip_id INTEGER, title TEXT, image_url TEXT, created_by INTEGER);
      CREATE TABLE ideas (id INTEGER PRIMARY KEY, trip_id INTEGER, title TEXT, image_url TEXT, created_by INTEGER);
      CREATE TABLE attachments (id INTEGER PRIMARY KEY, trip_id INTEGER, domain TEXT, entity_id INTEGER, filename TEXT, uploaded_by INTEGER, created_at TEXT);
      CREATE TABLE diary_entries (id INTEGER PRIMARY KEY, trip_id INTEGER, author_id INTEGER, images TEXT, created_at TEXT);

      INSERT INTO users (id, username, password_hash) VALUES (2, 'u2', 'p');
      INSERT INTO users (id, username, password_hash) VALUES (3, 'u3', 'p');
      INSERT INTO users (id, username, password_hash) VALUES (4, 'u4', 'p');
      INSERT INTO users (id, username, password_hash) VALUES (5, 'u5', 'p');
      INSERT INTO trips (id, name, image_url) VALUES (1, 'Trip 1', '/api/uploads/trip-cover.jpg');
      INSERT INTO spots (id, trip_id, title, image_url, created_by) VALUES (10, 1, 'Spot 1', '/api/uploads/spot-cover.jpg', 2);
      INSERT INTO ideas (id, trip_id, title, image_url, created_by) VALUES (20, 1, 'Idea 1', '/api/uploads/idea-cover.jpg', 3);
      INSERT INTO attachments (id, trip_id, filename, uploaded_by, created_at) VALUES (30, 1, 'ticket.pdf', 4, '2026-06-01');
      INSERT INTO diary_entries (id, trip_id, author_id, images) VALUES (40, 1, 5, '[{"url": "/api/uploads/diary-photo.png"}]');
    `);
    legacy.close();

    process.env.DB_PATH = dbPath;
    const { db } = await import('../../src/db/index.js');

    const uploads = db
      .prepare('SELECT filename, trip_id, uploaded_by FROM uploads ORDER BY filename ASC')
      .all() as { filename: string; trip_id: number | null; uploaded_by: number | null }[];

    expect(uploads).toEqual([
      { filename: 'diary-photo.png', trip_id: 1, uploaded_by: 5 },
      { filename: 'idea-cover.jpg', trip_id: 1, uploaded_by: 3 },
      { filename: 'spot-cover.jpg', trip_id: 1, uploaded_by: 2 },
      { filename: 'ticket.pdf', trip_id: 1, uploaded_by: 4 },
      { filename: 'trip-cover.jpg', trip_id: 1, uploaded_by: null },
    ]);
  });

  it('entfernt bei purgeAttachmentsForEntities auch die Einträge aus uploads', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'reisotor-uploads-purge-test-'));
    dbPath = path.join(dir, 'test.sqlite');
    process.env.DB_PATH = dbPath;

    const { db, purgeAttachmentsForEntities } = await import('../../src/db/index.js');
    db.prepare("INSERT INTO users (id, username, password_hash) VALUES (1, 'u', 'p')").run();
    db.prepare(
      "INSERT INTO trips (id, name, start_date, end_date) VALUES (1, 'Trip', '2026-06-01', '2026-06-10')"
    ).run();
    db.prepare("INSERT INTO spots (id, trip_id, title) VALUES (10, 1, 'Spot')").run();
    db.prepare(
      "INSERT INTO attachments (id, trip_id, domain, entity_id, filename, uploaded_by, original_name, mime_type, size_bytes, created_at) VALUES (1, 1, 'spots', 10, 'spot-doc.pdf', 1, 'doc.pdf', 'application/pdf', 100, datetime('now'))"
    ).run();
    db.prepare(
      "INSERT INTO uploads (filename, trip_id, uploaded_by) VALUES ('spot-doc.pdf', 1, 1)"
    ).run();

    purgeAttachmentsForEntities('spots', [10]);

    const remainingAttachments = db.prepare('SELECT * FROM attachments WHERE id = 1').all();
    expect(remainingAttachments).toHaveLength(0);

    const remainingUploads = db
      .prepare("SELECT * FROM uploads WHERE filename = 'spot-doc.pdf'")
      .all();
    expect(remainingUploads).toHaveLength(0);
  });
});

describe('todo_items.period Migration & Persistenz', () => {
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

  it('behält gesetzte period-Werte von todo_items bei Serverstarts und löscht sie nicht versehentlich', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'reisotor-todo-period-test-'));
    dbPath = path.join(dir, 'test.sqlite');

    const legacy = new Database(dbPath);
    legacy.exec(`
      CREATE TABLE trips (id INTEGER PRIMARY KEY, name TEXT NOT NULL, start_date TEXT, end_date TEXT);
      CREATE TABLE todo_items (
        id INTEGER PRIMARY KEY,
        trip_id INTEGER,
        title TEXT NOT NULL,
        period TEXT
      );
      INSERT INTO trips (id, name) VALUES (1, 'Test-Urlaub');
      INSERT INTO todo_items (id, trip_id, title, period) VALUES (1, 1, 'Reisepass prüfen', 'before');
      INSERT INTO todo_items (id, trip_id, title, period) VALUES (2, 1, 'Postkarte abschicken', 'during');
    `);
    legacy.close();

    process.env.DB_PATH = dbPath;
    const { db } = await import('../../src/db/index.js');

    const rows = db.prepare('SELECT id, title, period FROM todo_items ORDER BY id ASC').all() as {
      id: number;
      title: string;
      period: string | null;
    }[];

    expect(rows).toEqual([
      { id: 1, title: 'Reisepass prüfen', period: 'before' },
      { id: 2, title: 'Postkarte abschicken', period: 'during' },
    ]);

    db.close();

    // Zweiter Start / Server-Neustart simulieren:
    vi.resetModules();
    const { db: dbRestart } = await import('../../src/db/index.js');
    const rowsAfterRestart = dbRestart
      .prepare('SELECT id, title, period FROM todo_items ORDER BY id ASC')
      .all() as { id: number; title: string; period: string | null }[];

    expect(rowsAfterRestart).toEqual([
      { id: 1, title: 'Reisepass prüfen', period: 'before' },
      { id: 2, title: 'Postkarte abschicken', period: 'during' },
    ]);
  });

  it('ergänzt period additiv auf einer legacy DB ohne period Spalte', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'reisotor-todo-period-legacy-test-'));
    dbPath = path.join(dir, 'test.sqlite');

    const legacy = new Database(dbPath);
    legacy.exec(`
      CREATE TABLE trips (id INTEGER PRIMARY KEY, name TEXT NOT NULL, start_date TEXT, end_date TEXT);
      CREATE TABLE todo_items (
        id INTEGER PRIMARY KEY,
        trip_id INTEGER,
        title TEXT NOT NULL
      );
      INSERT INTO trips (id, name) VALUES (1, 'Test-Urlaub');
      INSERT INTO todo_items (id, trip_id, title) VALUES (1, 1, 'Altes ToDo ohne period');
    `);
    legacy.close();

    process.env.DB_PATH = dbPath;
    const { db } = await import('../../src/db/index.js');

    const columns = db.prepare('PRAGMA table_info(todo_items)').all() as { name: string }[];
    expect(columns.some((c) => c.name === 'period')).toBe(true);

    const row = db.prepare('SELECT id, title, period FROM todo_items WHERE id = 1').get() as {
      id: number;
      title: string;
      period: string | null;
    };
    expect(row.period).toBeNull();
  });

  it('ergänzt last_login_at additiv auf der users Tabelle einer legacy DB', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'reisotor-users-last-login-test-'));
    dbPath = path.join(dir, 'test.sqlite');

    const legacy = new Database(dbPath);
    legacy.exec(`
      CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL);
      INSERT INTO users (id, username, password_hash) VALUES (1, 'legacy_user', 'hash');
    `);
    legacy.close();

    process.env.DB_PATH = dbPath;
    const { db } = await import('../../src/db/index.js');

    const columns = db.prepare('PRAGMA table_info(users)').all() as { name: string }[];
    expect(columns.some((c) => c.name === 'last_login_at')).toBe(true);
    expect(columns.some((c) => c.name === 'is_locked')).toBe(true);

    const row = db
      .prepare('SELECT id, username, last_login_at, is_locked FROM users WHERE id = 1')
      .get() as {
      id: number;
      username: string;
      last_login_at: string | null;
      is_locked: number;
    };
    expect(row.last_login_at).toBeNull();
    expect(row.is_locked).toBe(0);
  });

  it('erstellt email_preferences Tabelle additiv auf einer legacy DB', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'reisotor-email-prefs-test-'));
    dbPath = path.join(dir, 'test.sqlite');

    const legacy = new Database(dbPath);
    legacy.exec(`
      CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL);
    `);
    legacy.close();

    process.env.DB_PATH = dbPath;
    const { db } = await import('../../src/db/index.js');

    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='email_preferences'")
      .all() as { name: string }[];
    expect(tables.length).toBe(1);
  });

  it('ergänzt spots.link additiv auf einer legacy DB (Issue #607)', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'reisotor-spots-link-test-'));
    dbPath = path.join(dir, 'test.sqlite');

    const legacy = new Database(dbPath);
    legacy.exec(`
      CREATE TABLE trips (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
      CREATE TABLE spots (id INTEGER PRIMARY KEY, trip_id INTEGER, title TEXT NOT NULL);
      INSERT INTO trips (id, name) VALUES (1, 'Urlaub');
      INSERT INTO spots (id, trip_id, title) VALUES (1, 1, 'Hotel Sonne');
    `);
    legacy.close();

    process.env.DB_PATH = dbPath;
    const { db } = await import('../../src/db/index.js');

    const columns = db.prepare('PRAGMA table_info(spots)').all() as { name: string }[];
    expect(columns.some((c) => c.name === 'link')).toBe(true);

    // Kann aktualisiert werden
    db.prepare('UPDATE spots SET link = ? WHERE id = ?').run(
      'https://www.booking.com/hotel/de/sonne.html',
      1
    );
    const row = db.prepare('SELECT id, title, link FROM spots WHERE id = 1').get() as {
      id: number;
      title: string;
      link: string | null;
    };
    expect(row.link).toBe('https://www.booking.com/hotel/de/sonne.html');
  });

  it('entfernt destination_spot_id von ideas bei einer legacy DB', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'reisotor-dest-spot-test-'));
    dbPath = path.join(dir, 'test.sqlite');

    const legacy = new Database(dbPath);
    legacy.exec(`
      CREATE TABLE trips (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
      CREATE TABLE spots (id INTEGER PRIMARY KEY, trip_id INTEGER, title TEXT NOT NULL);
      CREATE TABLE ideas (id INTEGER PRIMARY KEY, trip_id INTEGER, title TEXT NOT NULL, destination_spot_id INTEGER);
      INSERT INTO trips (id, name) VALUES (1, 'Urlaub');
      INSERT INTO spots (id, trip_id, title) VALUES (1, 1, 'Strand');
      INSERT INTO ideas (id, trip_id, title, destination_spot_id) VALUES (1, 1, 'Tour', 1);
    `);
    legacy.close();

    process.env.DB_PATH = dbPath;
    const { db } = await import('../../src/db/index.js');

    const columns = db.prepare('PRAGMA table_info(ideas)').all() as { name: string }[];
    expect(columns.some((c) => c.name === 'destination_spot_id')).toBe(false);
  });

  it('legt trip_user_preferences additiv mit Defaults und Cascade-Deletes an (Issue #928)', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'reisotor-trip-user-prefs-test-'));
    dbPath = path.join(dir, 'test.sqlite');

    process.env.DB_PATH = dbPath;
    const { db } = await import('../../src/db/index.js');

    const columns = db.prepare('PRAGMA table_info(trip_user_preferences)').all() as {
      name: string;
      dflt_value: string | null;
    }[];
    const colNames = columns.map((c) => c.name);
    expect(colNames).toEqual([
      'trip_id',
      'user_id',
      'spots_view_mode',
      'spots_group_by',
      'spots_sort_mode',
      'spots_category_filter',
      'spots_status_filter',
      'spots_tour_role_filter',
      'updated_at',
    ]);

    const userRes = db
      .prepare('INSERT INTO users (username, password_hash, avatar) VALUES (?, ?, ?)')
      .run('alice', 'hash', '🧭');
    const tripRes = db.prepare('INSERT INTO trips (name) VALUES (?)').run('Testurlaub');

    const userId = Number(userRes.lastInsertRowid);
    const tripId = Number(tripRes.lastInsertRowid);

    db.prepare('INSERT INTO trip_user_preferences (trip_id, user_id) VALUES (?, ?)').run(
      tripId,
      userId
    );

    const row = db
      .prepare('SELECT * FROM trip_user_preferences WHERE trip_id = ? AND user_id = ?')
      .get(tripId, userId) as {
      spots_view_mode: string;
      spots_group_by: string;
      spots_sort_mode: string;
      spots_category_filter: string;
      spots_status_filter: string;
      spots_tour_role_filter: string;
    };

    expect(row.spots_view_mode).toBe('list');
    expect(row.spots_group_by).toBe('none');
    expect(row.spots_sort_mode).toBe('date');
    expect(row.spots_category_filter).toBe('[]');
    expect(row.spots_status_filter).toBe('[]');
    expect(row.spots_tour_role_filter).toBe('[]');

    db.prepare('DELETE FROM trips WHERE id = ?').run(tripId);
    const remaining = db
      .prepare('SELECT * FROM trip_user_preferences WHERE trip_id = ? AND user_id = ?')
      .get(tripId, userId);
    expect(remaining).toBeUndefined();
  });
});

describe('Budget-Vereinfachung Migration (#694)', () => {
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

  it('übernimmt Summen > 0 nach target_amount, droppt budget_allocations, konsolidiert Alt-Kategorien und verknüpft Waisen', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'reisotor-budget-694-test-'));
    dbPath = path.join(dir, 'legacy.sqlite');
    const recentDeletedAt = new Date().toISOString();

    const legacy = new Database(dbPath);
    legacy.exec(`
      CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL);
      CREATE TABLE trips (id INTEGER PRIMARY KEY, name TEXT NOT NULL, start_date TEXT, end_date TEXT);
      CREATE TABLE budgets (id INTEGER PRIMARY KEY, trip_id INTEGER NOT NULL, name TEXT NOT NULL, owner_id INTEGER, target_amount REAL);
      CREATE TABLE budget_allocations (id INTEGER PRIMARY KEY, budget_id INTEGER NOT NULL, category TEXT NOT NULL, amount REAL NOT NULL DEFAULT 0);
      CREATE TABLE budget_items (id INTEGER PRIMARY KEY, trip_id INTEGER, title TEXT NOT NULL, category TEXT, amount REAL NOT NULL, paid_by_user_id INTEGER, date TEXT, note TEXT, budget_id INTEGER, deleted_at TEXT);
      CREATE TABLE ideas (id INTEGER PRIMARY KEY, trip_id INTEGER, title TEXT NOT NULL, role TEXT, budget_expense_id INTEGER, deleted_at TEXT);
      CREATE TABLE excursion_legs (id INTEGER PRIMARY KEY, idea_id INTEGER NOT NULL, position INTEGER NOT NULL DEFAULT 0, from_spot_id INTEGER NOT NULL, to_spot_id INTEGER NOT NULL, transport_type TEXT, departure_time TEXT, arrival_time TEXT, checkin_info TEXT, seat TEXT, luggage TEXT, ticket_link TEXT, amount REAL, paid_by_user_id INTEGER, budget_expense_id INTEGER);
      CREATE TABLE trip_categories (id INTEGER PRIMARY KEY, trip_id INTEGER NOT NULL, type TEXT NOT NULL, name TEXT NOT NULL, default_name TEXT, icon TEXT, emoji TEXT, color TEXT, is_hidden INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')), deleted_at TEXT);
    `);
    legacy
      .prepare(
        `INSERT INTO users (id, username, password_hash) VALUES (1, 'anna', 'x'), (2, 'ben', 'x')`
      )
      .run();
    legacy
      .prepare(
        `INSERT INTO trips (id, name, start_date, end_date) VALUES (1, 'Sommerurlaub', '2026-08-01', '2026-08-10'), (2, 'Privat-Trip', '2026-09-01', '2026-09-05')`
      )
      .run();

    legacy
      .prepare(
        `INSERT INTO budgets (id, trip_id, name, owner_id, target_amount)
         VALUES
           (1, 1, 'Gemeinsames Budget', NULL, NULL),
           (2, 1, 'Detailliertes Budget', NULL, NULL),
           (3, 1, 'Explizites Budget', NULL, 900),
           (4, 2, 'Annas Privatbudget', 1, 300)`
      )
      .run();

    legacy
      .prepare(
        `INSERT INTO budget_allocations (budget_id, category, amount)
         VALUES
           (1, 'Essen & Trinken', 0),
           (1, 'Transport', 0),
           (2, 'Essen & Trinken', 400),
           (2, 'Souvenirs', 150),
           (3, 'Unterkunft', 200)`
      )
      .run();

    legacy
      .prepare(
        `INSERT INTO budget_items (id, trip_id, title, category, amount, paid_by_user_id, budget_id, deleted_at)
         VALUES
           (10, 1, 'Hinflug', 'Transport', 180, 1, NULL, NULL),
           (11, 1, 'Inlandszug Leg', 'Transport', 45, 1, 1, NULL),
           (12, 1, 'Straßenbahn', 'Transport', 3.5, 1, 1, NULL),
           (13, 1, 'Flughafenbus', 'Flug & Anreise', 18, 1, 1, NULL),
           (14, 1, 'Museum', 'Kultur & Sehenswürdigkeiten', 15, 2, 1, NULL),
           (15, 1, 'Magnet', 'souvenirs', 6, 1, 1, NULL),
           (16, 1, 'Cocktailbar', 'Nachtleben & Bars', 24, 1, 1, NULL),
           (17, 1, 'Pflaster', 'Gesundheit & Apotheke', 8, 1, 1, NULL),
           (18, 1, 'Tauchschein', 'Tauchkurs', 250, 1, 1, NULL),
           (19, 1, 'Gelöschte Waise', 'Trinkgelder', 5, 1, NULL, ?),
           (20, 2, 'Privat-Snack', 'Supermarkt & Lebensmittel', 9, 1, NULL, NULL)`
      )
      .run(recentDeletedAt);

    legacy
      .prepare(
        `INSERT INTO ideas (id, trip_id, title, role, budget_expense_id) VALUES (1, 1, 'Anreise', 'arrival', 10), (2, 1, 'Weiterreise', 'onward', NULL)`
      )
      .run();
    legacy
      .prepare(
        `INSERT INTO excursion_legs (id, idea_id, position, from_spot_id, to_spot_id, budget_expense_id) VALUES (1, 2, 0, 1, 2, 11)`
      )
      .run();

    legacy
      .prepare(
        `INSERT INTO trip_categories (trip_id, type, name, default_name, icon, emoji, color)
         VALUES
           (1, 'expense', 'Souvenirs', NULL, NULL, NULL, NULL),
           (1, 'expense', 'Transport', 'Transport', NULL, NULL, NULL),
           (1, 'expense', 'Trinkgelder', NULL, NULL, NULL, '#f59e0b'),
           (1, 'expense', 'Tauchkurs', NULL, 'scuba-diving', NULL, '#0ea5e9')`
      )
      .run();
    legacy.close();

    process.env.DB_PATH = dbPath;
    const { db } = await import('../../src/db/index.js');

    expect(
      db
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='budget_allocations'")
        .get()
    ).toBeUndefined();

    const budgets = db.prepare('SELECT id, target_amount FROM budgets ORDER BY id').all() as {
      id: number;
      target_amount: number | null;
    }[];
    expect(budgets).toEqual([
      { id: 1, target_amount: null },
      { id: 2, target_amount: 550 },
      { id: 3, target_amount: 900 },
      { id: 4, target_amount: 300 },
    ]);

    const trip2Budgets = db.prepare('SELECT id FROM budgets WHERE trip_id = 2').all();
    expect(trip2Budgets).toHaveLength(1);

    const items = db
      .prepare('SELECT id, category, budget_id FROM budget_items ORDER BY id')
      .all() as { id: number; category: string | null; budget_id: number | null }[];
    expect(items).toEqual([
      { id: 10, category: 'An- & Abreise', budget_id: 1 },
      { id: 11, category: 'An- & Abreise', budget_id: 1 },
      { id: 12, category: 'Mobilität vor Ort', budget_id: 1 },
      { id: 13, category: 'An- & Abreise', budget_id: 1 },
      { id: 14, category: 'Aktivitäten & Ausflüge', budget_id: 1 },
      { id: 15, category: 'Shopping & Souvenirs', budget_id: 1 },
      { id: 16, category: 'Essen & Trinken', budget_id: 1 },
      { id: 17, category: 'Sonstiges', budget_id: 1 },
      { id: 18, category: 'Tauchkurs', budget_id: 1 },
      { id: 19, category: 'Sonstiges', budget_id: 1 },
      { id: 20, category: 'Supermarkt & Lebensmittel', budget_id: 4 },
    ]);

    const cats = db
      .prepare(
        "SELECT name, default_name FROM trip_categories WHERE trip_id = 1 AND type = 'expense'"
      )
      .all() as { name: string; default_name: string | null }[];
    const catNames = cats.map((c) => c.name);
    expect(catNames).not.toContain('Souvenirs');
    expect(catNames).not.toContain('Transport');
    expect(catNames).toContain('Trinkgelder');
    expect(catNames).toContain('Tauchkurs');
    expect(catNames).toContain('An- & Abreise');
    expect(catNames).toContain('Mobilität vor Ort');
    expect(catNames).toContain('Aktivitäten & Ausflüge');
    expect(catNames).toContain('Shopping & Souvenirs');
  });
});

describe('Budget-Quickstart budget_mode Migration (#931)', () => {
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

  it('ergänzt trips.budget_mode additiv mit Default shared für bestehende Urlaube', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'reisotor-migration-test-931-'));
    dbPath = path.join(dir, 'legacy.sqlite');

    const legacy = new Database(dbPath);
    legacy.exec(`
      CREATE TABLE trips (id INTEGER PRIMARY KEY, name TEXT NOT NULL, start_date TEXT, end_date TEXT);
      INSERT INTO trips (id, name, start_date, end_date) VALUES (1, 'Alturlaub', '2026-07-01', '2026-07-10');
    `);
    legacy.close();

    process.env.DB_PATH = dbPath;
    const { db } = await import('../../src/db/index.js');

    const row = db.prepare('SELECT id, budget_mode FROM trips WHERE id = 1').get() as {
      id: number;
      budget_mode: string;
    };
    expect(row).toEqual({ id: 1, budget_mode: 'shared' });
  });

  it('ergänzt spots.vegan additiv mit Default NULL für bestehende Spots (#976)', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'reisotor-migration-test-976-'));
    dbPath = path.join(dir, 'legacy.sqlite');

    const legacy = new Database(dbPath);
    legacy.exec(`
      CREATE TABLE trips (id INTEGER PRIMARY KEY, name TEXT NOT NULL, start_date TEXT, end_date TEXT);
      CREATE TABLE spots (id INTEGER PRIMARY KEY, trip_id INTEGER, title TEXT NOT NULL, deleted_at TEXT);
      INSERT INTO trips (id, name, start_date, end_date) VALUES (1, 'Alturlaub', '2026-07-01', '2026-07-10');
      INSERT INTO spots (id, trip_id, title) VALUES (1, 1, 'Alt-Spot');
    `);
    legacy.close();

    process.env.DB_PATH = dbPath;
    const { db } = await import('../../src/db/index.js');

    const row = db.prepare('SELECT id, vegan FROM spots WHERE id = 1').get() as {
      id: number;
      vegan: string | null;
    };
    expect(row).toEqual({ id: 1, vegan: null });
  });

  it('ergänzt spots.wheelchair additiv mit Default NULL für bestehende Spots (#977)', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'reisotor-migration-test-977-'));
    dbPath = path.join(dir, 'legacy.sqlite');

    const legacy = new Database(dbPath);
    legacy.exec(`
      CREATE TABLE trips (id INTEGER PRIMARY KEY, name TEXT NOT NULL, start_date TEXT, end_date TEXT);
      CREATE TABLE spots (id INTEGER PRIMARY KEY, trip_id INTEGER, title TEXT NOT NULL, vegan TEXT, deleted_at TEXT);
      INSERT INTO trips (id, name, start_date, end_date) VALUES (1, 'Alturlaub', '2026-07-01', '2026-07-10');
      INSERT INTO spots (id, trip_id, title, vegan) VALUES (1, 1, 'Alt-Spot', 'yes');
    `);
    legacy.close();

    process.env.DB_PATH = dbPath;
    const { db } = await import('../../src/db/index.js');

    const row = db.prepare('SELECT id, vegan, wheelchair FROM spots WHERE id = 1').get() as {
      id: number;
      vegan: string | null;
      wheelchair: string | null;
    };
    expect(row).toEqual({ id: 1, vegan: 'yes', wheelchair: null });
  });

  it('legt Reminder-Tabellen additiv an und übernimmt departure-Präferenzen sowie gesendete Dedup-Zeilen (#1029)', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'reisotor-migration-test-1029-'));
    dbPath = path.join(dir, 'legacy.sqlite');

    const legacy = new Database(dbPath);
    legacy.exec(`
      CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL);
      CREATE TABLE trips (id INTEGER PRIMARY KEY, name TEXT NOT NULL, start_date TEXT, end_date TEXT);
      CREATE TABLE trip_members (id INTEGER PRIMARY KEY, trip_id INTEGER NOT NULL, user_id INTEGER NOT NULL, created_at TEXT NOT NULL);
      CREATE TABLE push_preferences (user_id INTEGER NOT NULL, domain TEXT NOT NULL, enabled INTEGER NOT NULL, PRIMARY KEY (user_id, domain));
      CREATE TABLE email_preferences (user_id INTEGER NOT NULL, domain TEXT NOT NULL, enabled INTEGER NOT NULL, PRIMARY KEY (user_id, domain));
      CREATE TABLE trip_departure_reminders_sent (trip_id INTEGER NOT NULL, threshold_days INTEGER NOT NULL, sent_at TEXT NOT NULL, PRIMARY KEY (trip_id, threshold_days));
      INSERT INTO users (id, username, password_hash) VALUES (1, 'alice', 'hash'), (2, 'bob', 'hash');
      INSERT INTO trips (id, name, start_date, end_date) VALUES (10, 'Lissabon', '2026-09-10', '2026-09-20');
      INSERT INTO trip_members (id, trip_id, user_id, created_at) VALUES (1, 10, 1, '2026-08-01T00:00:00Z'), (2, 10, 2, '2026-08-01T00:00:00Z');
      INSERT INTO push_preferences (user_id, domain, enabled) VALUES (1, 'departure', 0);
      INSERT INTO email_preferences (user_id, domain, enabled) VALUES (1, 'departure', 1);
      INSERT INTO trip_departure_reminders_sent (trip_id, threshold_days, sent_at) VALUES (10, 7, datetime('now'));
    `);
    legacy.close();

    process.env.DB_PATH = dbPath;
    const { db } = await import('../../src/db/index.js');

    const aliceChannel = db
      .prepare(
        `SELECT in_app, push, email FROM user_reminder_channels WHERE user_id = 1 AND category = 'departure'`
      )
      .get() as { in_app: number; push: number; email: number };
    expect(aliceChannel).toEqual({ in_app: 1, push: 0, email: 1 });

    const dedupRows = db
      .prepare(
        `SELECT user_id, trip_id, dedup_key, in_app_visible FROM user_reminders WHERE domain = 'departure' ORDER BY user_id ASC`
      )
      .all() as { user_id: number; trip_id: number; dedup_key: string; in_app_visible: number }[];
    expect(dedupRows).toEqual([
      { user_id: 1, trip_id: 10, dedup_key: 'departure:2026-09-10:7', in_app_visible: 0 },
      { user_id: 2, trip_id: 10, dedup_key: 'departure:2026-09-10:7', in_app_visible: 0 },
    ]);
  });
});

describe('notes.tags Migration (#1056)', () => {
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

  it('ergänzt die Spalte tags in einer bestehenden notes Tabelle, bestehende Zeilen erhalten ein leeres Array', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'reisotor-notes-tags-migration-test-'));
    dbPath = path.join(dir, 'legacy.sqlite');

    const legacy = new Database(dbPath);
    legacy.exec(`
      CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT NOT NULL, password_hash TEXT NOT NULL);
      CREATE TABLE notes (
        id INTEGER PRIMARY KEY,
        title TEXT,
        content TEXT NOT NULL,
        created_by INTEGER REFERENCES users(id),
        created_at TEXT NOT NULL,
        updated_at TEXT
      );
      INSERT INTO notes (id, title, content, created_at) VALUES (1, 'Alte Notiz', 'Bestand', '2026-09-01T00:00:00Z');
    `);
    legacy.close();

    process.env.DB_PATH = dbPath;
    const { db } = await import('../../src/db/index.js');

    const columns = db.prepare('PRAGMA table_info(notes)').all() as { name: string }[];
    expect(columns.some((column) => column.name === 'tags')).toBe(true);

    // Bestehende Zeilen bekommen den Spalten-Default '[]' - alte Notizen sind einfach ungetaggt.
    const row = db.prepare('SELECT id, tags FROM notes WHERE id = 1').get() as {
      id: number;
      tags: string;
    };
    expect(row.tags).toBe('[]');
  });
});
