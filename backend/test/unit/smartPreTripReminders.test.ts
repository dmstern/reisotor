import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import bcrypt from 'bcrypt';
import type Database from 'better-sqlite3';
import { buildTestApp } from '../helpers/buildTestApp.js';

describe('smartPreTripReminders (#1030)', () => {
  let db: Database.Database;
  let aliceId: number;
  let bobId: number;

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
  });

  function createTrip(name: string, startDate: string | null, endDate: string | null): number {
    return Number(
      db
        .prepare('INSERT INTO trips (name, start_date, end_date) VALUES (?, ?, ?)')
        .run(name, startDate, endDate).lastInsertRowid
    );
  }

  it('skaliert Smart-Pack- und Einkaufs-Tage nach Urlaubsdauer (Kurztrip, Standard, Langzeit & Fallback ohne end_date)', async () => {
    const { calculateTripDurationDays, getSmartPackingStages, getSmartShoppingDays } =
      await import('../../src/smartPreTripReminders.js');

    // Kurztrip (1-3 Tage)
    expect(calculateTripDurationDays('2026-08-10', '2026-08-12')).toBe(3);
    expect(getSmartPackingStages(3).map((s) => s.daysBefore)).toEqual([2, 1]);
    expect(getSmartShoppingDays(3)).toEqual([3, 1]);

    // Standard-Urlaub (4-9 Tage)
    expect(calculateTripDurationDays('2026-08-10', '2026-08-16')).toBe(7);
    expect(getSmartPackingStages(7).map((s) => s.daysBefore)).toEqual([5, 2, 1]);
    expect(getSmartShoppingDays(7)).toEqual([6, 2]);

    // Langzeit-/Fernreise (>= 10 Tage)
    expect(calculateTripDurationDays('2026-08-10', '2026-08-23')).toBe(14);
    expect(getSmartPackingStages(14).map((s) => s.daysBefore)).toEqual([10, 4, 1]);
    expect(getSmartShoppingDays(14)).toEqual([10, 3]);

    // Fallback ohne end_date -> 5 Tage (Standard-Urlaub)
    expect(calculateTripDurationDays('2026-08-10', null)).toBe(5);
  });

  it('unterscheidet Rauslegen- und Einpacken-Zähler, unterdrückt bei 100 % Fortschritt und filtert fremde owner_id', async () => {
    const { collectSmartPreTripEntries } = await import('../../src/smartPreTripReminders.js');
    const { getDefaultReminderSettings } = await import('../../src/reminders.js');

    // Standard-Urlaub (7 Tage): Smart-Packtage sind 5 (Rauslegen starten), 2 (Rauslegen & Einpacken), 1 (Koffer-Endspurt)
    const tripId = createTrip('Wochenurlaub', '2026-08-10', '2026-08-16');
    const trip = {
      id: tripId,
      name: 'Wochenurlaub',
      start_date: '2026-08-10',
      end_date: '2026-08-16',
    };
    const settings = getDefaultReminderSettings();

    // Alice: 5 T-Shirts (2 rausgelegt, 0 eingepackt -> 3 unlaid, 5 unpacked)
    // Gemeinsam (owner_id NULL): 6 Paar Socken (3 rausgelegt, 0 eingepackt -> 3 unlaid, 6 unpacked)
    // Bob (fremd!): 10 Jacken (0 rausgelegt, 0 eingepackt -> darf für Alice NICHT zählen)
    db.prepare(
      `INSERT INTO packing_items (trip_id, category, label, owner_id, quantity, laid_out_count, packed_count) VALUES
        (?, 'Kleidung', 'T-Shirts', ?, 5, 2, 0),
        (?, 'Kleidung', 'Socken', NULL, 6, 3, 0),
        (?, 'Kleidung', 'Bobs Jacken', ?, 10, 0, 0)`
    ).run(tripId, aliceId, tripId, tripId, bobId);

    // 5 Tage vorher (2026-08-05): unlaid = 6, unpacked = 11 -> feuert mit konkreten Zahlen
    const fiveDaysBefore = collectSmartPreTripEntries(aliceId, trip, '2026-08-05', settings);
    expect(fiveDaysBefore).toHaveLength(1);
    expect(fiveDaysBefore[0].category).toBe('packing');
    expect(fiveDaysBefore[0].targetUrl).toBe(`/trip/${tripId}/listen?tab=packing`);
    expect(fiveDaysBefore[0].text).toContain('Noch 6 Dinge rauszulegen und 11 einzupacken');

    // Wenn alles rausgelegt ist (unlaid = 0, unpacked > 0):
    db.prepare(
      `UPDATE packing_items SET laid_out_count = quantity WHERE trip_id = ? AND (owner_id IS NULL OR owner_id = ?)`
    ).run(tripId, aliceId);

    // Frühe Rauslege-Stufe (5 Tage vorher) -> unterdrückt, da nichts mehr rauszulegen ist
    expect(collectSmartPreTripEntries(aliceId, trip, '2026-08-05', settings)).toHaveLength(0);

    // Letzter Tag vor Abreise (1 Tag vorher) -> feuert trotzdem, da noch 11 einzupacken sind
    const oneDayBefore = collectSmartPreTripEntries(aliceId, trip, '2026-08-09', settings);
    expect(oneDayBefore).toHaveLength(1);
    expect(oneDayBefore[0].text).toContain('Noch 11 Dinge einzupacken');

    // Alles eingepackt (100 % Fortschritt) -> keine Erinnerung (trotz Bobs offener Jacken)
    db.prepare(
      `UPDATE packing_items SET packed_count = quantity WHERE trip_id = ? AND (owner_id IS NULL OR owner_id = ?)`
    ).run(tripId, aliceId);
    expect(collectSmartPreTripEntries(aliceId, trip, '2026-08-09', settings)).toHaveLength(0);
  });

  it('unterstützt benutzerdefinierte Vorlauf-Tage (packing_mode = custom & shopping_mode = custom)', async () => {
    const { collectSmartPreTripEntries } = await import('../../src/smartPreTripReminders.js');
    const { getDefaultReminderSettings } = await import('../../src/reminders.js');

    const tripId = createTrip('Städtetrip', '2026-08-10', '2026-08-12');
    const trip = {
      id: tripId,
      name: 'Städtetrip',
      start_date: '2026-08-10',
      end_date: '2026-08-12',
    };
    const settings = {
      ...getDefaultReminderSettings(),
      packing_mode: 'custom' as const,
      packing_days: [7, 2],
      shopping_mode: 'custom' as const,
      shopping_days: [7],
    };

    db.prepare(
      `INSERT INTO packing_items (trip_id, category, label, owner_id, quantity, laid_out_count, packed_count)
       VALUES (?, 'Kleidung', 'Hemd', ?, 2, 2, 0)`
    ).run(tripId, aliceId);
    db.prepare(
      `INSERT INTO shopping_items (trip_id, label, period, checked, assigned_to_user_id)
       VALUES (?, 'Reiseadapter', 'before', 0, ?)`
    ).run(tripId, aliceId);

    // 7 Tage vorher (2026-08-03): beide custom-Tage greifen (auch wenn schon alles rausgelegt ist)
    const sevenDaysBefore = collectSmartPreTripEntries(aliceId, trip, '2026-08-03', settings);
    expect(sevenDaysBefore).toHaveLength(2);
    expect(sevenDaysBefore.map((e) => e.category)).toEqual(['packing', 'shopping']);
    expect(sevenDaysBefore[0].text).toContain('Noch 2 Dinge einzupacken');
    expect(sevenDaysBefore[1].text).toContain('Noch 1 offener Artikel');

    // 3 Tage vorher (Smart-Einkaufstag für Kurztrip) -> im custom-Modus NICHT aktiv
    expect(collectSmartPreTripEntries(aliceId, trip, '2026-08-07', settings)).toHaveLength(0);
  });

  it('zählt offene Vorab-Einkäufe und datumlose Vorab-ToDos mit Zuständigkeitsfilter und ignoriert erledigte/andere Perioden', async () => {
    const { collectSmartPreTripEntries } = await import('../../src/smartPreTripReminders.js');
    const { getDefaultReminderSettings } = await import('../../src/reminders.js');

    // Langzeitreise (12 Tage): Smart-Shopping-Tage sind [10, 3]
    const tripId = createTrip('Japan', '2026-09-15', '2026-09-26');
    const trip = {
      id: tripId,
      name: 'Japan',
      start_date: '2026-09-15',
      end_date: '2026-09-26',
    };
    const settings = getDefaultReminderSettings();

    // Einkäufe: 1 offen für Alice, 1 offen unzugewiesen, 1 offen für Bob (ignoriert),
    // 1 bereits abgehakt (ignoriert), 1 mit period='during' (ignoriert)
    db.prepare(
      `INSERT INTO shopping_items (trip_id, label, period, checked, assigned_to_user_id) VALUES
        (?, 'Sonnencreme', 'before', 0, ?),
        (?, 'Reiseapotheke', 'before', 0, NULL),
        (?, 'Bobs Snacks', 'before', 0, ?),
        (?, 'Schon gekauft', 'before', 1, ?),
        (?, 'Vor Ort kaufen', 'during', 0, ?)`
    ).run(tripId, aliceId, tripId, tripId, bobId, tripId, aliceId, tripId, aliceId);

    // Vorab-ToDos: 1 datumlos offen für Alice, 1 datumlos offen für Bob (ignoriert),
    // 1 mit due_date (ignoriert, wird über fällige ToDos behandelt), 1 erledigt (ignoriert)
    db.prepare(
      `INSERT INTO todo_items (trip_id, title, period, due_date, done, assigned_to_user_id) VALUES
        (?, 'Blumen gießen organisieren', 'before', NULL, 0, ?),
        (?, 'Bobs Vorab-ToDo', 'before', NULL, 0, ?),
        (?, 'ToDo mit Datum', 'before', '2026-09-10', 0, ?),
        (?, 'Schon erledigt', 'before', NULL, 1, ?)`
    ).run(tripId, aliceId, tripId, bobId, tripId, aliceId, tripId, aliceId);

    // 10 Tage vorher (2026-09-05)
    const entries = collectSmartPreTripEntries(aliceId, trip, '2026-09-05', settings);
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      category: 'shopping',
      targetUrl: `/trip/${tripId}/listen?tab=shopping`,
    });
    expect(entries[0].text).toContain('2 offene Artikel');
    expect(entries[1]).toMatchObject({
      category: 'todos',
      targetUrl: `/trip/${tripId}/listen?tab=todo`,
    });
    expect(entries[1].text).toContain('1 offene Aufgabe');

    // Wenn shopping-Kanal deaktiviert ist, kommt nur noch das Vorab-ToDo
    const mutedShopping = {
      ...settings,
      channels: {
        ...settings.channels,
        shopping: { in_app: false, push: false, email: false },
      },
    };
    const onlyTodos = collectSmartPreTripEntries(aliceId, trip, '2026-09-05', mutedShopping);
    expect(onlyTodos).toHaveLength(1);
    expect(onlyTodos[0].category).toBe('todos');

    // Ohne start_date -> keine Vorab-Erinnerung
    expect(
      collectSmartPreTripEntries(
        aliceId,
        { id: tripId, name: 'Ohne Datum', start_date: null, end_date: null },
        '2026-09-05',
        settings
      )
    ).toHaveLength(0);
  });
});
