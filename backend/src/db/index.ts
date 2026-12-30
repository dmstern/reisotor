import Database from 'better-sqlite3';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import { uploadsDir } from '../uploads.js';
import { computeSha256, extractImageDimensions, extractJpegExif } from '../utils/exif.js';
import { findStandardCategory, STANDARD_CATEGORIES_BY_TYPE } from '../utils/standardCategories.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dbPath = process.env.DB_PATH ?? path.join(__dirname, '..', '..', 'data.sqlite');

export const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Migration von der alten Singleton-Tabelle "trip" (immer nur eine Zeile mit id=1)
// zur neuen Liste "trips" (mehrere Urlaube möglich) – per RENAME bleiben alle
// bestehenden Daten und die ursprüngliche id erhalten.
const hasOldTripTable = db
  .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'trip'")
  .get();

if (hasOldTripTable) {
  db.exec('ALTER TABLE trip RENAME TO trips');
}

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS trips (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  destination TEXT,
  start_date TEXT,
  end_date TEXT
);

CREATE TABLE IF NOT EXISTS schedule_items (
  id INTEGER PRIMARY KEY,
  date TEXT NOT NULL,
  time TEXT,
  title TEXT NOT NULL,
  note TEXT
);

CREATE TABLE IF NOT EXISTS packing_items (
  id INTEGER PRIMARY KEY,
  category TEXT,
  label TEXT NOT NULL,
  checked INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS ideas (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  image_url TEXT,
  link TEXT,
  note TEXT,
  status TEXT DEFAULT 'idea'
);

CREATE TABLE IF NOT EXISTS accommodation (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  address TEXT,
  checkin TEXT,
  checkout TEXT,
  contact TEXT,
  note TEXT,
  lat REAL,
  lng REAL
);

CREATE TABLE IF NOT EXISTS budget_items (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT,
  amount REAL NOT NULL,
  paid_by TEXT,
  is_paid INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS budget_transfers (
  id INTEGER PRIMARY KEY,
  from_user_id INTEGER NOT NULL REFERENCES users(id),
  to_user_id INTEGER NOT NULL REFERENCES users(id),
  amount REAL NOT NULL,
  date TEXT,
  note TEXT
);

-- Ein Budget ist entweder persönlich (owner_id gesetzt) oder geteilt (owner_id NULL) und trägt
-- optional ein Gesamtziel (target_amount, weiter unten per ensureColumn ergänzt).
CREATE TABLE IF NOT EXISTS budgets (
  id INTEGER PRIMARY KEY,
  trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  owner_id INTEGER REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS shopping_items (
  id INTEGER PRIMARY KEY,
  label TEXT NOT NULL,
  assigned_to_user_id INTEGER REFERENCES users(id),
  checked INTEGER DEFAULT 0,
  note TEXT
);

CREATE TABLE IF NOT EXISTS todo_items (
  id INTEGER PRIMARY KEY,
  trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  assigned_to_user_id INTEGER REFERENCES users(id),
  due_date TEXT,
  period TEXT,
  priority TEXT NOT NULL DEFAULT 'medium',
  note TEXT,
  done INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY,
  title TEXT,
  content TEXT NOT NULL,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS diary_entries (
  id INTEGER PRIMARY KEY,
  author_id INTEGER NOT NULL REFERENCES users(id),
  title TEXT,
  content TEXT NOT NULL,
  images TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS diary_likes (
  id INTEGER PRIMARY KEY,
  entry_id INTEGER NOT NULL REFERENCES diary_entries(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  UNIQUE(entry_id, user_id)
);

CREATE TABLE IF NOT EXISTS diary_comments (
  id INTEGER PRIMARY KEY,
  entry_id INTEGER NOT NULL REFERENCES diary_entries(id) ON DELETE CASCADE,
  author_id INTEGER NOT NULL REFERENCES users(id),
  content TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS diary_comment_likes (
  id INTEGER PRIMARY KEY,
  comment_id INTEGER NOT NULL REFERENCES diary_comments(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  UNIQUE(comment_id, user_id)
);

-- Zuordnung Tagebucheintrag <-> Ausflug (m:n): ein Eintrag kann z. B. mehrere an diesem Tag
-- unternommene Ausflüge referenzieren. idea_id, weil Ausflüge intern weiterhin in der
-- "ideas"-Tabelle liegen (siehe excursion_spots).
CREATE TABLE IF NOT EXISTS diary_excursions (
  id INTEGER PRIMARY KEY,
  entry_id INTEGER NOT NULL REFERENCES diary_entries(id) ON DELETE CASCADE,
  idea_id INTEGER NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
  UNIQUE(entry_id, idea_id)
);

-- Zuordnung Tagebucheintrag <-> Spot (m:n, analog diary_excursions) - direkt verknüpft, OHNE dass
-- dafür (wie früher, siehe DiaryView.vue's "Spot direkt zuordnen"-Picker vor #216) im Hintergrund
-- ein unsichtbarer Ein-Spot-Ausflug angelegt werden muss. Ein zugeordneter Spot wird stattdessen
-- direkt über schedule_items.spot_id eingeplant (siehe stores/schedule.ts's setSpotDate), diese
-- Tabelle hält nur die reine Verknüpfung zum Tagebucheintrag selbst.
CREATE TABLE IF NOT EXISTS diary_spots (
  id INTEGER PRIMARY KEY,
  entry_id INTEGER NOT NULL REFERENCES diary_entries(id) ON DELETE CASCADE,
  spot_id INTEGER NOT NULL REFERENCES spots(id) ON DELETE CASCADE,
  UNIQUE(entry_id, spot_id)
);

-- Wer (neben der Haupt-Autorin, author_id auf diary_entries) einen Tagebucheintrag bereits bearbeitet
-- hat (#93: alle Mitreisenden dürfen bearbeiten, sollen dabei aber als Mit-Autor:innen erkennbar
-- bleiben). Ein UPSERT pro Bearbeitung aktualisiert nur edited_at, kein Verlauf einzelner Änderungen.
CREATE TABLE IF NOT EXISTS diary_entry_editors (
  entry_id INTEGER NOT NULL REFERENCES diary_entries(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  edited_at TEXT NOT NULL,
  UNIQUE(entry_id, user_id)
);

CREATE TABLE IF NOT EXISTS idea_likes (
  id INTEGER PRIMARY KEY,
  idea_id INTEGER NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  UNIQUE(idea_id, user_id)
);

CREATE TABLE IF NOT EXISTS idea_comments (
  id INTEGER PRIMARY KEY,
  idea_id INTEGER NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
  author_id INTEGER NOT NULL REFERENCES users(id),
  content TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS idea_comment_likes (
  id INTEGER PRIMARY KEY,
  comment_id INTEGER NOT NULL REFERENCES idea_comments(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  UNIQUE(comment_id, user_id)
);

CREATE TABLE IF NOT EXISTS note_likes (
  id INTEGER PRIMARY KEY,
  note_id INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  UNIQUE(note_id, user_id)
);

CREATE TABLE IF NOT EXISTS note_comments (
  id INTEGER PRIMARY KEY,
  note_id INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  author_id INTEGER NOT NULL REFERENCES users(id),
  content TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS note_comment_likes (
  id INTEGER PRIMARY KEY,
  comment_id INTEGER NOT NULL REFERENCES note_comments(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  UNIQUE(comment_id, user_id)
);

-- travel_items wird NICHT mehr hier angelegt (#176: vollständige Ablösung durch ideas mit
-- role/transport_type/... - siehe Migrationsblock weiter unten, der eine noch vorhandene
-- travel_items-Tabelle einmalig nach ideas überführt und danach droppt). Ein CREATE TABLE
-- IF NOT EXISTS an dieser Stelle würde auf einer DB, die die Tabelle bereits einmalig migriert
-- und gedroppt hat, bei jedem weiteren Neustart eine neue LEERE travel_items-Tabelle anlegen und
-- den folgenden Migrationsblock (gated über hasTable) fälschlich erneut auslösen (exakt derselbe
-- Bug, der zuvor schon travel_places betraf - siehe dortiger Kommentar-Rest).

CREATE TABLE IF NOT EXISTS spots (
  id INTEGER PRIMARY KEY,
  trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  image_url TEXT,
  category TEXT,
  note TEXT,
  maps_link TEXT,
  lat REAL,
  lng REAL,
  created_by INTEGER REFERENCES users(id),
  link TEXT,
  vegan TEXT,
  wheelchair TEXT
);

-- Verknüpfung Tour<->Spot: welche Spots gehören zu welcher Tour, in welcher Reihenfolge (Batch 13:
-- Reihenfolge/Mehrfachbesuche nachgerüstet; Batch 14: generischer station_key statt spot_id, damit
-- auch Unterkunft/Reise-Etappen-Enden ohne eigenen Spot als Station gehen). Seit Unterkunft/Reise-
-- Orte längst normale Spots sind (siehe Migrationskommentare weiter unten), ist eine Tour-Station
-- jetzt IMMER ein echter Spot – station_key wird daher wieder zur echten spot_id-Fremdschlüssel-
-- spalte. Reihenfolge (position) und Mehrfachbesuch (kein UNIQUE, ein Rundgang darf denselben Ort
-- z. B. als Start UND Ende enthalten) bleiben bewusst erhalten: zwei UI-Modi teilen sich dasselbe
-- Datenmodell – ein einfacher Tagging-Modus ("Tour zuordnen" im Spot-Formular, ohne Reihenfolge-
-- Pflege) und ein optionaler "Erweiterte Touren-Bearbeitung"-Modus (Einstellung in ProfileView.vue),
-- der weiterhin Drag&Drop-Reihenfolge + Mehrfachbesuch im Touren-Formular (SpotOrderPicker.vue)
-- anbietet. position bestimmt die Abklapper-Reihenfolge, nicht die Zeilen-Id.
CREATE TABLE IF NOT EXISTS excursion_spots (
  id INTEGER PRIMARY KEY,
  idea_id INTEGER NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
  spot_id INTEGER NOT NULL REFERENCES spots(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0
);

-- Teilstrecken einer Tour (Issue #361): Teilstrecke zwischen Station i und i+1 mit individuellen
-- Verkehrsmitteln, Zeiten, Sitzplatz, Gepäck, Notiz, Kosten/Budget etc.
CREATE TABLE IF NOT EXISTS excursion_legs (
  id INTEGER PRIMARY KEY,
  idea_id INTEGER NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0,
  from_spot_id INTEGER NOT NULL REFERENCES spots(id) ON DELETE CASCADE,
  to_spot_id INTEGER NOT NULL REFERENCES spots(id) ON DELETE CASCADE,
  transport_type TEXT,
  departure_time TEXT,
  arrival_time TEXT,
  checkin_info TEXT,
  seat TEXT,
  luggage TEXT,
  ticket_link TEXT,
  note TEXT,
  amount REAL,
  paid_by_user_id INTEGER REFERENCES users(id),
  budget_expense_id INTEGER REFERENCES budget_items(id),
  route_geometry TEXT,
  distance_meters INTEGER,
  duration_seconds INTEGER,
  routing_profile TEXT
);

-- Likes/Kommentare für Spots (analog idea_likes/idea_comments): ersetzt den bisherigen
-- Verworfen-Status – Spots werden per Like-Anzahl statt eines aktiv/verworfen-Flags sortiert.
CREATE TABLE IF NOT EXISTS spot_likes (
  id INTEGER PRIMARY KEY,
  spot_id INTEGER NOT NULL REFERENCES spots(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  UNIQUE(spot_id, user_id)
);

CREATE TABLE IF NOT EXISTS spot_comments (
  id INTEGER PRIMARY KEY,
  spot_id INTEGER NOT NULL REFERENCES spots(id) ON DELETE CASCADE,
  author_id INTEGER NOT NULL REFERENCES users(id),
  content TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS spot_comment_likes (
  id INTEGER PRIMARY KEY,
  comment_id INTEGER NOT NULL REFERENCES spot_comments(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  UNIQUE(comment_id, user_id)
);

-- Persistenter Session-Store (sessionStore.ts) statt @fastify/session-Default (nur Arbeitsspeicher
-- – laut dessen eigener Dokumentation "should not be used in a production environment"): sonst
-- verliert jeder Nutzer seinen Login bei jedem Prozess-Neustart (Crash, Deploy, OOM auf dem Pi).
CREATE TABLE IF NOT EXISTS sessions (
  sid TEXT PRIMARY KEY,
  sess TEXT NOT NULL,
  expires INTEGER
);
`);

// Additive Migrationen (idempotent): erlaubt, das Schema weiterzuentwickeln,
// ohne bestehende Daten in data.sqlite zu verlieren. Läuft bei jedem Backend-Start automatisch
// gegen die echte Prod-Datei (deploy.sh/Pi-Cronjob überschreiben *.sqlite* nie) - das IST der
// Prod-Migrationsmechanismus, kein separater Schritt nötig.
//
// Vor jedem dropColumnIfExists/Rename einer Spalte, die schon vor dem letzten Prod-Deploy live war
// (Check: git diff gegen Merge-Base mit letztem Release-Tag `v*.*.*`, siehe AGENTS.md): Backfill davor, falls die Spalte echte
// Werte tragen könnte; sonst gehen sie beim nächsten Deploy kommentarlos verloren. Siehe AGENTS.md, Abschnitt
// "Datenmodell-Änderungen (DB-Migrationen)", für den vollständigen Check.
function ensureColumn(table: string, column: string, definition: string) {
  const existing = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];

  if (!existing.some((col) => col.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function dropColumnIfExists(table: string, column: string) {
  const existing = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];

  if (existing.some((col) => col.name === column)) {
    try {
      db.exec(`ALTER TABLE ${table} DROP COLUMN ${column}`);
    } catch (err: unknown) {
      if (!(err instanceof Error && err.message.includes('no such column'))) {
        throw err;
      }
    }
  }
}

export function hasColumn(table: string, column: string) {
  const existing = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  return existing.some((col) => col.name === column);
}

export function hasTable(name: string) {
  return !!db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(name);
}

// Selbstregistrierung (Login-Seite) braucht eine E-Mail-Adresse zusätzlich zum Benutzernamen.
// Nullable statt UNIQUE NOT NULL: bestehende Nutzer:innen (vor Einführung der Registrierung
// angelegt) haben noch keine E-Mail; Eindeutigkeit wird wie beim bereits bestehenden `username`
// applikationsseitig per SELECT-Check vor dem INSERT geprüft (siehe routes/auth.ts) statt per
// SQL-Constraint, da SQLite eine UNIQUE-Spalte nicht nachträglich per ALTER TABLE ADD COLUMN
// ergänzen kann.
ensureColumn('users', 'email', 'TEXT');

// Mitgliedschaftskonzept pro Urlaub (Registrierung + Einladung): ein Urlaub ist nur noch für seine
// Mitglieder sichtbar/bearbeitbar (siehe tripAccess.ts, in praktisch jeder Urlaub-bezogenen Route
// verwendet) statt wie bisher implizit für alle Nutzer:innen. Backfill direkt hier bei der
// Einführung der Tabelle, nicht als dauerhafter Teil des Start-Skripts: alle zum
// Migrationszeitpunkt bestehenden Nutzer:innen werden einmalig Mitglied aller zu diesem Zeitpunkt
// bestehenden Urlaube, damit die schon aktiv nutzenden (echten) Nutzer:innen ihre bestehenden
// Urlaube nicht verlieren. Neu angelegte Urlaube bekommen danach nur noch die anlegende Person als
// Mitglied (routes/trips.ts), neu registrierte Nutzer:innen treten KEINEM bestehenden Urlaub
// automatisch bei – der Backfill läuft deshalb bewusst nur einmalig (gated auf "Tabelle existierte
// vorher noch nicht"), nicht bei jedem Backend-Start, sonst würde jede/r neu registrierte Person
// bei jedem Neustart rückwirkend allen bestehenden Urlauben beitreten.
const hadTripMembersTable = hasTable('trip_members');
db.exec(`
  CREATE TABLE IF NOT EXISTS trip_members (
    id INTEGER PRIMARY KEY,
    trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    UNIQUE(trip_id, user_id)
  );
`);

if (!hadTripMembersTable) {
  const allTripsForMembershipBackfill = db.prepare('SELECT id FROM trips').all() as {
    id: number;
  }[];
  const allUsersForMembershipBackfill = db.prepare('SELECT id FROM users').all() as {
    id: number;
  }[];
  const insertBackfillMembership = db.prepare(
    'INSERT OR IGNORE INTO trip_members (trip_id, user_id, created_at) VALUES (?, ?, ?)'
  );
  const membershipBackfillNow = new Date().toISOString();

  for (const trip of allTripsForMembershipBackfill) {
    for (const user of allUsersForMembershipBackfill) {
      insertBackfillMembership.run(trip.id, user.id, membershipBackfillNow);
    }
  }
}

// Kategorien-Verwaltung pro Urlaub (Ausgaben, Spots, Packliste): speichert benutzerdefinierte
// Kategorien mit eigenem Icon, Emoji und Farbcode sowie Ausblendungen von Standardkategorien.
db.exec(`
  CREATE TABLE IF NOT EXISTS trip_categories (
    id INTEGER PRIMARY KEY,
    trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    name TEXT NOT NULL,
    default_name TEXT,
    icon TEXT,
    emoji TEXT,
    color TEXT,
    is_hidden INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    deleted_at TEXT,
    UNIQUE(trip_id, type, name)
  );
  CREATE INDEX IF NOT EXISTS idx_trip_categories_trip ON trip_categories (trip_id, type);
`);

ensureColumn('trip_categories', 'default_name', 'TEXT');

// Backfill für bestehende trip_categories: default_name für Standard-Kategorien initialisieren
(() => {
  const pendingRows = db
    .prepare('SELECT id, type, name FROM trip_categories WHERE default_name IS NULL')
    .all() as { id: number; type: string; name: string }[];

  if (pendingRows.length === 0) {
    return;
  }

  const updateStmt = db.prepare('UPDATE trip_categories SET default_name = ? WHERE id = ?');
  const tx = db.transaction(() => {
    for (const row of pendingRows) {
      const standards = STANDARD_CATEGORIES_BY_TYPE[row.type] || [];
      const trimmedLower = row.name.trim().toLowerCase();
      // 1. Exakter Match
      const exactMatch = standards.find((standard) => standard.toLowerCase() === trimmedLower);

      if (exactMatch) {
        updateStmt.run(exactMatch, row.id);
        continue;
      }

      // 2. Präfix-Match (z. B. "Flughafennnnn" beginnt mit "Flughafen", "Aktivitätsbk" beginnt mit "Aktivität")
      const prefixMatch = standards.find((standard) =>
        trimmedLower.startsWith(standard.toLowerCase())
      );

      if (prefixMatch) {
        updateStmt.run(prefixMatch, row.id);
      }
    }
  });
  tx();
})();

// Standort-Freigabe pro Mitgliedschaft: wählbare Dauer ("dauerhaft"/"1 Woche"/"1 Tag"), siehe
// routes/realtime.ts's location-share-Endpunkte. NULL = keine Freigabe (Default, entspricht dem
// bisherigen Verhalten: Broadcast nur solange TripMap.vue selbst gemountet ist). Ein Zeitstempel in
// der Zukunft aktiviert app-weites Teilen (auch außerhalb der Kartenansicht) bis zu diesem
// Zeitpunkt; "dauerhaft" wird als sehr weit in der Zukunft liegender Zeitstempel abgelegt statt
// eines eigenen Sonderwerts, damit ein einzelner Ablauf-Check (`location_share_until > now`)
// überall reicht.
ensureColumn('trip_members', 'location_share_until', 'TEXT');

ensureColumn('users', 'avatar', "TEXT DEFAULT '🙂'");
ensureColumn('ideas', 'lat', 'REAL');
ensureColumn('ideas', 'lng', 'REAL');
ensureColumn('ideas', 'maps_link', 'TEXT');
ensureColumn('packing_items', 'owner_id', 'INTEGER REFERENCES users(id)');
ensureColumn('schedule_items', 'idea_id', 'INTEGER REFERENCES ideas(id)');
ensureColumn('accommodation', 'start_date', 'TEXT');
ensureColumn('accommodation', 'end_date', 'TEXT');
ensureColumn('accommodation', 'maps_link', 'TEXT');
ensureColumn('budget_items', 'paid_by_user_id', 'INTEGER REFERENCES users(id)');
ensureColumn('budget_items', 'date', 'TEXT');
ensureColumn('budget_items', 'note', 'TEXT');
dropColumnIfExists('budget_items', 'paid_by');
dropColumnIfExists('budget_items', 'is_paid');
ensureColumn('shopping_items', 'link', 'TEXT');
ensureColumn('shopping_items', 'shop', 'TEXT');
ensureColumn('accommodation', 'amount', 'REAL');
ensureColumn('accommodation', 'paid_by_user_id', 'INTEGER REFERENCES users(id)');
ensureColumn('accommodation', 'budget_expense_id', 'INTEGER REFERENCES budget_items(id)');
// Buchungs-Link entfällt: Links gehören stattdessen ins Notizen-Feld (rendert sie automatisch,
// siehe utils/richText.ts), statt ein eigenes, oft mit dem Maps-Link verwechseltes Feld zu sein.
dropColumnIfExists('accommodation', 'link');
ensureColumn('schedule_items', 'end_date', 'TEXT');
ensureColumn('schedule_items', 'location', 'TEXT');
ensureColumn('schedule_items', 'maps_link', 'TEXT');
ensureColumn('schedule_items', 'lat', 'REAL');
ensureColumn('schedule_items', 'lng', 'REAL');
ensureColumn('schedule_items', 'category', "TEXT DEFAULT 'other'");
// Ein Termin kann statt (oder zusätzlich zu) einer Freitext-Adresse/Koordinate mit einem echten
// Spot oder einer Tour (ideas) verknüpft sein – siehe routes/schedule.ts. ON DELETE SET NULL statt
// CASCADE: der Termin bleibt als eigenständiges Kalender-Objekt bestehen, auch wenn der
// verknüpfte Spot später gelöscht wird (er verliert nur die Verknüpfung, nicht sich selbst).
ensureColumn('schedule_items', 'spot_id', 'INTEGER REFERENCES spots(id) ON DELETE SET NULL');
// Enduhrzeit zusätzlich zur Startuhrzeit (analog zu travel_items.arrival_time) – ein Termin kann
// damit einen echten Zeitraum statt nur eines Startpunkts abbilden.
ensureColumn('schedule_items', 'end_time', 'TEXT');
ensureColumn('schedule_items', 'auto_created', 'INTEGER DEFAULT 0');
ensureColumn('schedule_items', 'user_modified', 'INTEGER DEFAULT 0');
ensureColumn('trips', 'maps_link', 'TEXT');
ensureColumn('trips', 'lat', 'REAL');
ensureColumn('trips', 'lng', 'REAL');
ensureColumn('budget_items', 'budget_id', 'INTEGER REFERENCES budgets(id) ON DELETE SET NULL');
// Optionales Gesamtziel (target_amount) auf Budgets – direktes Kostenlimit ohne Unterkategorien.
ensureColumn('budgets', 'target_amount', 'REAL');
ensureColumn('shopping_items', 'period', 'TEXT');
ensureColumn('ideas', 'suggested_by_user_id', 'INTEGER REFERENCES users(id)');
// Packliste: Unterkategorien (z. B. "Outfit Tag 1" innerhalb "Kleidung"), eine Anzahl pro Gegenstand
// sowie zwei Packstufen (rausgelegt/eingepackt) statt eines einfachen Ja/Nein-Häkchens – beide Zähler
// sind pro Einheit gedacht und dürfen laid_out_count >= packed_count sein (etwas Eingepacktes war
// zwangsläufig vorher rausgelegt), siehe Klammerung in routes/packing.ts.
ensureColumn('packing_items', 'subcategory', 'TEXT');
ensureColumn('packing_items', 'quantity', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('packing_items', 'laid_out_count', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('packing_items', 'packed_count', 'INTEGER NOT NULL DEFAULT 0');

// Backfill + Ablösung des alten einfachen checked-Flags: bereits abgehakte Gegenstände gelten ab
// sofort als vollständig eingepackt (und damit auch rausgelegt), statt ihren Fortschritt beim
// Umstieg auf das neue Modell zu verlieren.
if (hasColumn('packing_items', 'checked')) {
  db.exec(
    `UPDATE packing_items SET packed_count = quantity, laid_out_count = quantity
     WHERE checked = 1 AND packed_count = 0`
  );
  dropColumnIfExists('packing_items', 'checked');
}

ensureColumn('trips', 'image_url', 'TEXT');

// #176: travel_items' Spalten werden nicht mehr per ensureColumn gepflegt - die Tabelle wird nicht
// mehr neu angelegt (siehe Kommentar bei der entfernten CREATE TABLE weiter oben) und nie mehr
// beschrieben (routes/travel.ts entfällt). Eine auf einer bestehenden DB noch vorhandene
// travel_items-Tabelle trägt bereits alle Spalten aus früheren Deploys - der Migrationsblock weiter
// unten (`if (hasTable('travel_items'))`) liest sie nur noch einmalig aus und droppt sie danach.
// Ort-Art (Zuhause/Flughafen/Bahnhof/Busbahnhof/Hafen/Raststätte/Sonstiger Zwischenstopp) – rein
// fürs passende Icon in der Reise-Sicht UND den davon abgeleiteten Karten-/Spots-Einträgen (siehe
// utils/travelPlaceType.ts). Bewusst UNABHÄNGIG von is_home: is_home bleibt die alleinige Quelle
// dafür, ob ein Ort zur Heimat-Seite oder zur Urlaubsregion zählt (Rollen-Herleitung in
// applyPlaces() unten UND TripMap.vue's Urlaubsfokus/vacationPoints) – ein "Flughafen"-Ort kann
// z. B. sowohl der heimische Abflughafen (is_home) als auch der Zielflughafen (nicht is_home) sein,
// type allein könnte das nicht unterscheiden. Keine Migration/kein Backfill nötig, da neu und
// unabhängig von bestehenden Spalten (NULL = noch keine Art gewählt, Frontend zeigt dann den
// generischen Pin).
// Nur noch relevant auf einer (sehr alten) Prod-DB, die travel_places tatsächlich noch besitzt
// (siehe Bugfix-Kommentar bei `if (hasTable('travel_places'))` weiter unten) – auf jeder anderen DB
// existiert die Tabelle nicht (mehr), ensureColumn() würde dort sonst mit "no such table" scheitern.
if (hasTable('travel_places')) {
  ensureColumn('travel_places', 'type', 'TEXT');
}

// Ausflug ist ein reines Container-Objekt (Titel/Bild/Notiz/Spots) – "geplant"/"in Planung" ergibt
// sich nicht mehr aus einer eigenen Datums-Spalte, sondern daraus, ob ein Kalender-Termin
// (schedule_items) über idea_id auf diesen Ausflug verweist (routes/ideas.ts serialisiert das
// Datum dieses Termins zurück als Excursion.date, damit alle bestehenden Verbraucher davon
// unverändert weiterlaufen). Dasselbe gilt für einzelne Spots (schedule_items.spot_id) – beide
// Fälle legen dafür jetzt einen echten Termin an statt (wie zuvor) einen unsichtbaren
// Ein-Spot-Ausflug zu erzeugen. Backfill + Drop stehen weiter unten (nach dem trip_id-Block),
// weil der Backfill schedule_items.trip_id braucht, das erst dort sicher existiert.
ensureColumn('ideas', 'created_by', 'INTEGER REFERENCES users(id)');
dropColumnIfExists('ideas', 'link');
dropColumnIfExists('ideas', 'maps_link');
dropColumnIfExists('ideas', 'lat');
dropColumnIfExists('ideas', 'lng');
dropColumnIfExists('ideas', 'status');
dropColumnIfExists('ideas', 'suggested_by_user_id');

// Spot übernimmt die bisherige Rolle des alten "Ausflugs" (Ziel/Ort): "name" -> "title",
// zusätzlich Bild-URL und Ersteller. Additiv statt im CREATE TABLE, falls die Tabelle (z. B. in
// einer bereits laufenden Dev-Instanz) schon mit dem alten Schema angelegt wurde.
ensureColumn('spots', 'title', 'TEXT');
ensureColumn('spots', 'image_url', 'TEXT');
ensureColumn('spots', 'category', 'TEXT');
ensureColumn('spots', 'maps_link', 'TEXT');
ensureColumn('spots', 'lat', 'REAL');
ensureColumn('spots', 'lng', 'REAL');
ensureColumn('spots', 'created_by', 'INTEGER REFERENCES users(id)');
// Heimat-Seite (unabhängig von der Kategorie – ein Flughafen kann sowohl der heimische Abflughafen
// als auch der Zielflughafen sein): übernimmt travel_places.is_home (siehe Migration weiter unten,
// nach dem trip_id-/deleted_at-Block), sobald Reise-Orte in Spots aufgehen. Für gewöhnliche Spots
// (Restaurant, Sehenswürdigkeit, …) bleibt es einfach 0, keine eigene UI-Bedeutung dort.
ensureColumn('spots', 'is_home', 'INTEGER NOT NULL DEFAULT 0');
// Unterkunft (accommodation) verschmilzt mit Spots (siehe Migration weiter unten, nach dem
// trip_id-/deleted_at-Block): ein Spot der Kategorie "Unterkunft" trägt zusätzlich Adresse/
// Zeitraum/Check-in-out/Kontakt/Kosten – bei gewöhnlichen Spots (Restaurant, Sehenswürdigkeit, …)
// bleiben diese Felder einfach leer, keine eigene UI-Bedeutung dort.
ensureColumn('spots', 'address', 'TEXT');
ensureColumn('spots', 'start_date', 'TEXT');
ensureColumn('spots', 'end_date', 'TEXT');
ensureColumn('spots', 'checkin', 'TEXT');
ensureColumn('spots', 'checkout', 'TEXT');
ensureColumn('spots', 'contact', 'TEXT');
ensureColumn('spots', 'amount', 'REAL');
ensureColumn('spots', 'paid_by_user_id', 'INTEGER REFERENCES users(id)');
ensureColumn('spots', 'budget_expense_id', 'INTEGER REFERENCES budget_items(id)');
// Verworfen-Status entfällt: Spots bekommen stattdessen Likes/Kommentare (spot_likes/
// spot_comments) und werden danach sortiert/gruppiert statt nach aktiv/verworfen.
dropColumnIfExists('spots', 'discarded');

if (hasColumn('spots', 'name')) {
  db.exec('UPDATE spots SET title = name WHERE title IS NULL');
  dropColumnIfExists('spots', 'name');
}

dropColumnIfExists('spots', 'link');

// trip_id auf allen Inhalts-Tabellen: ordnet jede Zeile einem Urlaub zu. ON DELETE CASCADE
// sorgt dafür, dass beim Löschen eines Urlaubs alle zugehörigen Daten mit verschwinden.
const TRIP_SCOPED_TABLES = [
  'schedule_items',
  'packing_items',
  'ideas',
  'budget_items',
  'budget_transfers',
  'shopping_items',
  'notes',
  'diary_entries',
] as const;

for (const table of TRIP_SCOPED_TABLES) {
  ensureColumn(table, 'trip_id', 'INTEGER REFERENCES trips(id) ON DELETE CASCADE');
}

// Backfill: bestehende Zeilen (aus der Zeit vor Multi-Urlaub-Unterstützung) dem
// jeweils ersten/ältesten Urlaub zuordnen, damit keine verwaisten Daten entstehen.
const firstTrip = db.prepare('SELECT id FROM trips ORDER BY id LIMIT 1').get() as
  { id: number } | undefined;

if (firstTrip) {
  for (const table of TRIP_SCOPED_TABLES) {
    db.prepare(`UPDATE ${table} SET trip_id = ? WHERE trip_id IS NULL`).run(firstTrip.id);
  }
}

// Hinweis (#800): ideas.date bleibt als direkte Datums-Spalte auf Touren erhalten (wird weiter
// unten explizit per ensureColumn gesichert und aus alten schedule_items zurückübertragen).

/** Legt für einen Urlaub das Standard-"Gemeinsame Budget" an,
 *  sofern noch kein geteiltes Budget existiert, und gibt dessen id zurück. */
export function ensureDefaultSharedBudget(tripId: number): number {
  const existing = db
    .prepare('SELECT id FROM budgets WHERE trip_id = ? AND owner_id IS NULL ORDER BY id LIMIT 1')
    .get(tripId) as { id: number } | undefined;

  if (existing) {
    return existing.id;
  }

  return db
    .prepare('INSERT INTO budgets (trip_id, name, owner_id) VALUES (?, ?, NULL)')
    .run(tripId, 'Gemeinsames Budget').lastInsertRowid as number;
}

/** Ermittelt das Ziel-Budget für automatisch erzeugte oder zu verknüpfende Ausgaben:
 *  1. Erstes geteiltes Budget des Urlaubs,
 *  2. sonst privates Budget der zahlenden Person (vermeidet Geister-Gemeinschaftsbudgets),
 *  3. sonst Fallback auf das Standard-"Gemeinsame Budget". */
export function resolveDefaultBudgetForExpense(
  tripId: number,
  paidByUserId?: number | null
): number {
  const shared = db
    .prepare('SELECT id FROM budgets WHERE trip_id = ? AND owner_id IS NULL ORDER BY id LIMIT 1')
    .get(tripId) as { id: number } | undefined;

  if (shared) {
    return shared.id;
  }

  if (paidByUserId != null) {
    const personal = db
      .prepare('SELECT id FROM budgets WHERE trip_id = ? AND owner_id = ? ORDER BY id LIMIT 1')
      .get(tripId, paidByUserId) as { id: number } | undefined;

    if (personal) {
      return personal.id;
    }
  }

  return ensureDefaultSharedBudget(tripId);
}

/** Prüft bei Updates einer verknüpften Ausgabe, ob deren bestehende budget_id weiterhin
 *  existiert, und fällt andernfalls auf resolveDefaultBudgetForExpense zurück. */
export function resolveExpenseBudgetId(
  tripId: number,
  existingExpenseId: number | null | undefined,
  paidByUserId?: number | null
): number {
  if (existingExpenseId != null) {
    const existing = db
      .prepare('SELECT budget_id FROM budget_items WHERE id = ?')
      .get(existingExpenseId) as { budget_id: number | null } | undefined;

    if (existing?.budget_id != null) {
      const validBudget = db
        .prepare('SELECT id FROM budgets WHERE id = ? AND trip_id = ?')
        .get(existing.budget_id, tripId);

      if (validBudget) {
        return existing.budget_id;
      }
    }
  }

  return resolveDefaultBudgetForExpense(tripId, paidByUserId);
}

// Einmalige Migration vom ältesten Budget-Modell (budget_targets / budget_category_targets)
// direkt auf budgets.target_amount.
if (hasTable('budget_targets')) {
  const migrateBudgets = db.transaction(() => {
    const targets = db.prepare('SELECT * FROM budget_targets').all() as {
      trip_id: number;
      owner_id: number | null;
      amount: number;
    }[];
    const categoryTargets = hasTable('budget_category_targets')
      ? (db.prepare('SELECT * FROM budget_category_targets').all() as {
          trip_id: number;
          category: string;
          amount: number;
        }[])
      : [];

    const insertBudget = db.prepare(
      'INSERT INTO budgets (trip_id, name, owner_id, target_amount) VALUES (?, ?, ?, ?)'
    );
    const usernameOf = (id: number) =>
      (
        db.prepare('SELECT username FROM users WHERE id = ?').get(id) as
          { username: string } | undefined
      )?.username ?? `Nutzer ${id}`;

    for (const target of targets) {
      if (target.owner_id === null) {
        const allocatedSum = categoryTargets
          .filter((categoryTarget) => categoryTarget.trip_id === target.trip_id)
          .reduce((sum, categoryTarget) => sum + categoryTarget.amount, 0);
        const totalTarget = Math.max(target.amount, allocatedSum);
        insertBudget.run(
          target.trip_id,
          'Gemeinsames Budget',
          null,
          totalTarget > 0 ? totalTarget : null
        );
      } else if (target.amount > 0) {
        insertBudget.run(
          target.trip_id,
          `Persönliches Budget (${usernameOf(target.owner_id)})`,
          target.owner_id,
          target.amount
        );
      }
    }

    db.exec('DROP TABLE IF EXISTS budget_targets');
    db.exec('DROP TABLE IF EXISTS budget_category_targets');
  });
  migrateBudgets();
}

// Für Urlaube ganz ohne Budget einmalig das Standard-"Gemeinsame Budget" anlegen
// (Urlaube mit ausschließlich privaten Budgets bleiben unberührt).
const allTrips = db.prepare('SELECT id FROM trips').all() as { id: number }[];
const countBudgetsByTripStmt = db.prepare('SELECT COUNT(*) as cnt FROM budgets WHERE trip_id = ?');

for (const trip of allTrips) {
  const { cnt } = countBudgetsByTripStmt.get(trip.id) as { cnt: number };

  if (cnt === 0) {
    ensureDefaultSharedBudget(trip.id);
  }
}

// Bugfix-Backfill (Batch 11): Automatisch aus Unterkunft-/Reise-Einträgen erzeugte Alt-Ausgaben
// ohne budget_id nachträglich verknüpfen.
const orphanedAutoExpenses = db
  .prepare(
    "SELECT id, trip_id, paid_by_user_id FROM budget_items WHERE trip_id IS NOT NULL AND budget_id IS NULL AND note LIKE 'Automatisch%'"
  )
  .all() as { id: number; trip_id: number; paid_by_user_id: number | null }[];
const linkAutoExpense = db.prepare('UPDATE budget_items SET budget_id = ? WHERE id = ?');

for (const row of orphanedAutoExpenses) {
  linkAutoExpense.run(resolveDefaultBudgetForExpense(row.trip_id, row.paid_by_user_id), row.id);
}

// Datei-Anhänge (Tickets/Dokumente, siehe routes/attachments.ts): polymorphe Referenz analog zu
// trip_activity weiter unten – entity_id hat bewusst KEINEN FK, da die Zieltabelle je nach domain
// variiert (schedule_items/accommodation/notes/travel_items/budget_items), SQLite kennt keinen FK
// auf eine von mehreren möglichen Tabellen. Muss VOR purgeOldTrash() unten existieren, da dessen
// Aufräum-Logik bereits auf diese Tabelle zugreift (siehe purgeAttachmentsForEntities).
db.exec(`
  CREATE TABLE IF NOT EXISTS attachments (
    id INTEGER PRIMARY KEY,
    trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    domain TEXT NOT NULL,
    entity_id INTEGER NOT NULL,
    filename TEXT NOT NULL,
    original_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    uploaded_by INTEGER NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL
  );
`);
ensureColumn('attachments', 'trip_id', 'INTEGER REFERENCES trips(id) ON DELETE CASCADE');
db.exec(
  'CREATE INDEX IF NOT EXISTS idx_attachments_domain_entity ON attachments (domain, entity_id)'
);
db.exec('CREATE INDEX IF NOT EXISTS idx_attachments_trip_id ON attachments (trip_id)');

// Backfill für ältere attachments-Zeilen, bei denen trip_id noch NULL ist (#412):
// trip_id aus der jeweiligen Ziel-Tabelle nachschlagen.
db.exec(`
  UPDATE attachments SET trip_id = (SELECT trip_id FROM spots WHERE spots.id = attachments.entity_id) WHERE trip_id IS NULL AND domain = 'spots';
  UPDATE attachments SET trip_id = (SELECT trip_id FROM notes WHERE notes.id = attachments.entity_id) WHERE trip_id IS NULL AND domain = 'notes';
  UPDATE attachments SET trip_id = (SELECT trip_id FROM ideas WHERE ideas.id = attachments.entity_id) WHERE trip_id IS NULL AND domain = 'ideas';
  UPDATE attachments SET trip_id = (SELECT trip_id FROM schedule_items WHERE schedule_items.id = attachments.entity_id) WHERE trip_id IS NULL AND domain = 'schedule';
  UPDATE attachments SET trip_id = (SELECT trip_id FROM budget_items WHERE budget_items.id = attachments.entity_id) WHERE trip_id IS NULL AND domain = 'budget';
  UPDATE attachments SET trip_id = (SELECT ideas.trip_id FROM excursion_legs JOIN ideas ON ideas.id = excursion_legs.idea_id WHERE excursion_legs.id = attachments.entity_id) WHERE trip_id IS NULL AND domain = 'excursion_legs';
`);

/** Löscht Anhang-Zeilen + zugehörige Dateien auf der Platte für eine Menge von Objekt-ids einer
 *  Attachment-Domäne (siehe routes/attachments.ts's DOMAIN_TABLE) – aufgerufen, bevor die
 *  referenzierenden Zeilen selbst endgültig verschwinden (Papierkorb-Purge unten, Urlaub-Löschung
 *  in routes/trips.ts), sonst blieben verwaiste Dateien dauerhaft auf der Platte liegen. */
export function purgeAttachmentsForEntities(domain: string, entityIds: number[]) {
  if (!entityIds.length) {
    return;
  }

  const placeholders = entityIds.map(() => '?').join(',');
  const rows = db
    .prepare(`SELECT filename FROM attachments WHERE domain = ? AND entity_id IN (${placeholders})`)
    .all(domain, ...entityIds) as { filename: string }[];
  db.prepare(`DELETE FROM attachments WHERE domain = ? AND entity_id IN (${placeholders})`).run(
    domain,
    ...entityIds
  );

  if (
    hasTable('trip_photo_links') &&
    (domain === 'spots' || domain === 'schedule' || domain === 'notes' || domain === 'ideas')
  ) {
    db.prepare(
      `DELETE FROM trip_photo_links WHERE domain = ? AND entity_id IN (${placeholders})`
    ).run(domain, ...entityIds);
  }

  const hasTripPhotos = hasTable('trip_photos');
  const isReferencedByTripPhotoStmt = hasTripPhotos
    ? db.prepare('SELECT 1 FROM trip_photos WHERE filename = ? OR thumb_filename = ? LIMIT 1')
    : null;
  const deleteUploadStmt = hasTable('uploads')
    ? db.prepare('DELETE FROM uploads WHERE filename = ?')
    : null;

  for (const row of rows) {
    if (isReferencedByTripPhotoStmt?.get(row.filename, row.filename)) {
      continue;
    }

    deleteUploadStmt?.run(row.filename);

    try {
      fs.unlinkSync(path.join(uploadsDir, row.filename));
    } catch {
      // Datei schon weg (oder nie erfolgreich geschrieben) – kein Fehlerfall.
    }
  }
}

// Foto-Album (Issue #1054): zentrale Single-Source-of-Truth für Urlaubsfotos inkl. Verknüpfungen
// zu Tagebuch, Spots, Terminen, Notizen und Touren sowie Downloads, Likes, Kommentaren und
// Reverse-Geocoding-Cache. Muss VOR TRASH_TABLES angelegt werden, da purgeOldTrash() darüber läuft.
const hadTripPhotosTable = hasTable('trip_photos');

db.exec(`
  CREATE TABLE IF NOT EXISTS trip_photos (
    id INTEGER PRIMARY KEY,
    trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    filename TEXT NOT NULL,
    thumb_filename TEXT,
    original_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL DEFAULT 0,
    sha256 TEXT,
    original_sha256 TEXT,
    width INTEGER,
    height INTEGER,
    caption TEXT,
    taken_at TEXT,
    taken_at_manual INTEGER NOT NULL DEFAULT 0,
    lat REAL,
    lng REAL,
    altitude REAL,
    location_name TEXT,
    location_resolved_at TEXT,
    source_type TEXT NOT NULL DEFAULT 'album',
    guest_visible INTEGER NOT NULL DEFAULT 0,
    uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT,
    deleted_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_trip_photos_trip_deleted ON trip_photos (trip_id, deleted_at);
  CREATE INDEX IF NOT EXISTS idx_trip_photos_trip_filename ON trip_photos (trip_id, filename);
  CREATE INDEX IF NOT EXISTS idx_trip_photos_trip_sha256 ON trip_photos (trip_id, sha256);
  CREATE INDEX IF NOT EXISTS idx_trip_photos_trip_orig_sha256 ON trip_photos (trip_id, original_sha256);
  CREATE INDEX IF NOT EXISTS idx_trip_photos_thumb_filename ON trip_photos (thumb_filename);

  CREATE TABLE IF NOT EXISTS trip_photo_links (
    id INTEGER PRIMARY KEY,
    photo_id INTEGER NOT NULL REFERENCES trip_photos(id) ON DELETE CASCADE,
    domain TEXT NOT NULL CHECK (domain IN ('diary', 'spots', 'schedule', 'notes', 'ideas')),
    entity_id INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(photo_id, domain, entity_id)
  );
  CREATE INDEX IF NOT EXISTS idx_trip_photo_links_photo ON trip_photo_links (photo_id);
  CREATE INDEX IF NOT EXISTS idx_trip_photo_links_domain_entity ON trip_photo_links (domain, entity_id);

  CREATE TABLE IF NOT EXISTS trip_photo_downloads (
    photo_id INTEGER NOT NULL REFERENCES trip_photos(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    downloaded_at TEXT NOT NULL,
    PRIMARY KEY (photo_id, user_id)
  );
  CREATE INDEX IF NOT EXISTS idx_trip_photo_downloads_user ON trip_photo_downloads (user_id, photo_id);

  CREATE TABLE IF NOT EXISTS trip_photo_likes (
    id INTEGER PRIMARY KEY,
    photo_id INTEGER NOT NULL REFERENCES trip_photos(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    UNIQUE(photo_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS trip_photo_comments (
    id INTEGER PRIMARY KEY,
    photo_id INTEGER NOT NULL REFERENCES trip_photos(id) ON DELETE CASCADE,
    author_id INTEGER NOT NULL REFERENCES users(id),
    content TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_trip_photo_comments_photo ON trip_photo_comments (photo_id, created_at);

  CREATE TABLE IF NOT EXISTS trip_photo_comment_likes (
    id INTEGER PRIMARY KEY,
    comment_id INTEGER NOT NULL REFERENCES trip_photo_comments(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    UNIQUE(comment_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS photo_geocode_cache (
    grid_key TEXT PRIMARY KEY,
    location_name TEXT,
    resolved_at TEXT NOT NULL
  );
`);

// Weicher Löschvorgang (Papierkorb, routes/trash.ts): Löschen setzt nur noch deleted_at statt die
// Zeile per DELETE zu entfernen, damit sie sich wiederherstellen lässt. Gilt für alle Objekttypen,
// die der Nutzer selbst aktiv anlegt/löscht (nicht für reine Zuordnungstabellen wie
// excursion_spots/likes/comments oder Referenzdaten wie travel_places/budgets).
export const TRASH_TABLES = [
  'schedule_items',
  'ideas',
  'spots',
  'budget_items',
  'budget_transfers',
  'todo_items',
  'packing_items',
  'shopping_items',
  'notes',
  'diary_entries',
  'trip_categories',
  'trip_photos',
] as const;

for (const table of TRASH_TABLES) {
  ensureColumn(table, 'deleted_at', 'TEXT');
}

// ⚡ Bolt Performance Optimization:
// Add database indexes for frequently filtered columns to avoid full table scans O(N).
// 1. spots (trip_id, deleted_at): queried heavily by spots/map routes and schedule dropdowns.
// 2. trip_members (user_id, trip_id): queried whenever fetching user trips or checking membership.
db.exec('CREATE INDEX IF NOT EXISTS idx_spots_trip_deleted ON spots (trip_id, deleted_at)');
db.exec(
  'CREATE INDEX IF NOT EXISTS idx_trip_categories_deleted ON trip_categories (trip_id, deleted_at)'
);
db.exec('CREATE INDEX IF NOT EXISTS idx_trip_members_user_trip ON trip_members (user_id, trip_id)');

// Reise-Orte (travel_places) verschmelzen mit Spots: statt einer eigenen, parallelen Orte-Liste nur
// für Reise-Etappen ist ein "Ort" (Flughafen/Bahnhof/Zuhause/…) jetzt einfach ein ganz normaler Spot
// mit passender Kategorie – er lässt sich direkt in der Spots-Sicht anlegen und erscheint dort auch
// automatisch, sobald er als Von/Nach einer Etappe gewählt wird ("eingebettet", keine zweite
// Darstellung mehr nötig). is_home (siehe ensureColumn('spots', 'is_home', …) oben) bleibt dabei
// unabhängig von der Kategorie erhalten – ein Flughafen kann sowohl der heimische Abflughafen als
// auch der Zielflughafen sein.
//
// Muss NACH den beiden Schleifen oben laufen: die travel_items-Tabelle wird komplett neu angelegt
// (siehe unten) und muss dafür bereits ihre trip_id-/deleted_at-Spalten besitzen, die erst durch die
// TRIP_SCOPED_TABLES-/TRASH_TABLES-Schleifen ergänzt werden – sonst schlägt der Neuaufbau auf einer
// frischen/Test-DB mit "no such column" fehl (siehe AGENTS.md, Migrations-Reihenfolge).
//
// Bugfix (#68-Vorarbeit): travel_places wurde bis eben zusätzlich unconditional per
// `CREATE TABLE IF NOT EXISTS` im Basis-Schema weiter oben angelegt – dieser Block hier löscht die
// Tabelle am Ende aber wieder (`DROP TABLE travel_places`). In Kombination bedeutete das: JEDER
// Backend-Neustart legte travel_places leer neu an, hasTable() war dadurch dauerhaft wahr, und dieser
// komplette Block lief bei JEDEM Neustart erneut – mit einer LEEREN placeToSpotId-Map, die jedes
// gesetzte travel_items.from_place_id/to_place_id stillschweigend auf NULL zurücksetzte (echter
// Datenverlust auf Prod bei jedem Deploy/Neustart). Die `CREATE TABLE IF NOT EXISTS travel_places`-
// Zeile ist jetzt entfernt – dieser Block läuft dadurch nur noch echt einmalig, nämlich auf einer
// (sehr alten) Prod-DB, die travel_places tatsächlich noch mit echten Alt-Daten besitzt.
if (hasTable('travel_places')) {
  interface LegacyTravelPlaceRow {
    id: number;
    trip_id: number;
    name: string;
    is_home: number;
    type: string | null;
    maps_link: string | null;
    lat: number | null;
    lng: number | null;
  }
  const places = db.prepare('SELECT * FROM travel_places').all() as LegacyTravelPlaceRow[];
  const placeToSpotId = new Map<number, number>();
  const insertSpot = db.prepare(
    `INSERT INTO spots (trip_id, title, category, maps_link, lat, lng, is_home) VALUES (?, ?, ?, ?, ?, ?, ?)`
  );

  for (const place of places) {
    const result = insertSpot.run(
      place.trip_id,
      place.name,
      place.type,
      place.maps_link,
      place.lat,
      place.lng,
      place.is_home
    );
    placeToSpotId.set(place.id, result.lastInsertRowid as number);
  }

  // travel_items.from_place_id/to_place_id verweisen per FK fest auf travel_places(id) (foreign_keys
  // ist oben per PRAGMA aktiviert) – SQLite erlaubt kein nachträgliches Ändern des FK-Ziels einer
  // bestehenden Spalte, daher das Standard-SQLite-Muster fürs Ändern einer Spalten-FK: Tabelle
  // komplett neu anlegen (mit from_place_id/to_place_id REFERENCES spots(id)) und alle Zeilen mit
  // umgeschriebenen Von/Nach-Ids (alte travel_places.id -> neue spots.id, siehe placeToSpotId oben)
  // hinüberkopieren. id wird dabei explizit mit übernommen (nicht neu vergeben) – sonst bräche jede
  // bestehende Referenz auf einen Reise-Eintrag (budget_expense_id-Rückverweis, Attachments,
  // excursion_spots' 'travel-from-<id>'/'travel-to-<id>'-Stationsschlüssel, Kalender-Verknüpfungen).
  db.exec('ALTER TABLE travel_items RENAME TO travel_items_migrating');
  db.exec(`
    CREATE TABLE travel_items (
      id INTEGER PRIMARY KEY,
      title TEXT NOT NULL,
      type TEXT,
      from_location TEXT,
      to_location TEXT,
      date TEXT,
      departure_time TEXT,
      checkin_info TEXT,
      amount REAL,
      paid_by_user_id INTEGER REFERENCES users(id),
      luggage TEXT,
      seat TEXT,
      link TEXT,
      note TEXT,
      budget_expense_id INTEGER REFERENCES budget_items(id),
      from_maps_link TEXT,
      from_lat REAL,
      from_lng REAL,
      to_maps_link TEXT,
      to_lat REAL,
      to_lng REAL,
      role TEXT,
      arrival_time TEXT,
      from_place_id INTEGER REFERENCES spots(id) ON DELETE SET NULL,
      to_place_id INTEGER REFERENCES spots(id) ON DELETE SET NULL,
      trip_id INTEGER REFERENCES trips(id) ON DELETE CASCADE,
      deleted_at TEXT
    )
  `);
  const oldItems = db.prepare('SELECT * FROM travel_items_migrating').all() as Record<
    string,
    unknown
  >[];
  const insertItem = db.prepare(`
    INSERT INTO travel_items (
      id, title, type, from_location, to_location, date, departure_time, checkin_info, amount,
      paid_by_user_id, luggage, seat, link, note, budget_expense_id, from_maps_link, from_lat, from_lng,
      to_maps_link, to_lat, to_lng, role, arrival_time, from_place_id, to_place_id, trip_id, deleted_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const row of oldItems) {
    const fromPlaceId =
      row.from_place_id != null ? (placeToSpotId.get(row.from_place_id as number) ?? null) : null;
    const toPlaceId =
      row.to_place_id != null ? (placeToSpotId.get(row.to_place_id as number) ?? null) : null;
    insertItem.run(
      row.id,
      row.title,
      row.type,
      row.from_location,
      row.to_location,
      row.date,
      row.departure_time,
      row.checkin_info,
      row.amount,
      row.paid_by_user_id,
      row.luggage,
      row.seat,
      row.link,
      row.note,
      row.budget_expense_id,
      row.from_maps_link,
      row.from_lat,
      row.from_lng,
      row.to_maps_link,
      row.to_lat,
      row.to_lng,
      row.role,
      row.arrival_time,
      fromPlaceId,
      toPlaceId,
      row.trip_id,
      row.deleted_at
    );
  }

  db.exec('DROP TABLE travel_items_migrating');

  // station_keys, die bislang auf einen eigenen "travel-place-<id>"-Eintrag zeigten (vorheriger
  // Batch, siehe utils/excursionStations.ts), zeigen jetzt direkt auf den entsprechenden Spot
  // ('spot-<neue id>') – derselbe Ort, kein eigener Stations-Typ mehr nötig. Nur relevant, solange
  // excursion_spots noch die alte station_key-Spalte hat (siehe die spätere Tagging-Vereinfachungs-
  // Migration unten) – auf einer brandneuen DB hat excursion_spots von Anfang an nur noch spot_id,
  // ein unbedingtes SELECT auf station_key würde dort mit "no such column" fehlschlagen.
  if (hasColumn('excursion_spots', 'station_key')) {
    const legacyStationRows = db
      .prepare(
        `SELECT id, station_key FROM excursion_spots WHERE station_key LIKE 'travel-place-%'`
      )
      .all() as { id: number; station_key: string }[];
    const updateStationKey = db.prepare('UPDATE excursion_spots SET station_key = ? WHERE id = ?');

    for (const row of legacyStationRows) {
      const oldPlaceId = Number(row.station_key.slice('travel-place-'.length));
      const newSpotId = placeToSpotId.get(oldPlaceId);

      if (newSpotId != null) {
        updateStationKey.run(`spot-${newSpotId}`, row.id);
      }
    }
  }

  db.exec('DROP TABLE travel_places');
}

// Unterkunft (accommodation) verschmilzt mit Spots: bisher eine eigene Mini-Tabelle für i. d. R.
// genau einen Ort mit ein paar mehr Feldern (Adresse, Zeitraum, Check-in/-out, Kontakt, Kosten) –
// jetzt einfach ein Spot der Kategorie "Unterkunft" mit denselben Zusatzfeldern (siehe
// ensureColumn('spots', 'address', …) weiter oben). id bleibt NICHT erhalten (anders als bei der
// travel_places-Migration oben) – nichts referenziert accommodation.id per SQL-FK, nur
// excursion_spots' 'accommodation-<id>'-Stationsschlüssel und attachments' domain='accommodation'
// (beide werden unten auf die neue Spot-Id umgeschrieben), daher genügt eine einfache Id-Um-Map
// ohne Tabellen-Neubau.
if (hasTable('accommodation')) {
  interface LegacyAccommodationRow {
    id: number;
    trip_id: number;
    name: string;
    address: string | null;
    maps_link: string | null;
    start_date: string | null;
    end_date: string | null;
    checkin: string | null;
    checkout: string | null;
    contact: string | null;
    note: string | null;
    lat: number | null;
    lng: number | null;
    amount: number | null;
    paid_by_user_id: number | null;
    budget_expense_id: number | null;
    deleted_at: string | null;
  }
  const accommodations = db
    .prepare('SELECT * FROM accommodation')
    .all() as LegacyAccommodationRow[];
  const accommodationToSpotId = new Map<number, number>();

  // Statement nur vorbereiten, wenn tatsächlich Zeilen zu übernehmen sind – accommodation existiert
  // dank CREATE TABLE IF NOT EXISTS oben auf JEDER (auch brandneuen/Test-)DB, meist aber leer; ein
  // vorbereitetes INSERT würde sonst unnötig gegen alle Zielspalten (u. a. spots.note) validiert.
  if (accommodations.length > 0) {
    const insertAccommodationSpot = db.prepare(`
      INSERT INTO spots (
        trip_id, title, category, note, maps_link, lat, lng, address, start_date, end_date,
        checkin, checkout, contact, amount, paid_by_user_id, budget_expense_id, deleted_at
      ) VALUES (?, ?, 'Unterkunft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const a of accommodations) {
      const result = insertAccommodationSpot.run(
        a.trip_id,
        a.name,
        a.note,
        a.maps_link,
        a.lat,
        a.lng,
        a.address,
        a.start_date,
        a.end_date,
        a.checkin,
        a.checkout,
        a.contact,
        a.amount,
        a.paid_by_user_id,
        a.budget_expense_id,
        a.deleted_at
      );
      accommodationToSpotId.set(a.id, result.lastInsertRowid as number);
    }
  }

  // station_keys, die bislang auf 'accommodation-<id>' zeigten, zeigen jetzt direkt auf den
  // entsprechenden Spot ('spot-<neue id>') – derselbe Ort, kein eigener Stations-Typ mehr nötig
  // (siehe utils/excursionStations.ts). Nur relevant, solange excursion_spots noch die alte
  // station_key-Spalte hat (siehe die spätere Tagging-Vereinfachungs-Migration unten) – auf einer
  // brandneuen DB hat excursion_spots von Anfang an nur noch spot_id, ein unbedingtes SELECT auf
  // station_key würde dort mit "no such column" fehlschlagen.
  if (hasColumn('excursion_spots', 'station_key')) {
    const legacyAccommodationStationRows = db
      .prepare(
        `SELECT id, station_key FROM excursion_spots WHERE station_key LIKE 'accommodation-%'`
      )
      .all() as { id: number; station_key: string }[];
    const updateAccommodationStationKey = db.prepare(
      'UPDATE excursion_spots SET station_key = ? WHERE id = ?'
    );

    for (const row of legacyAccommodationStationRows) {
      const oldAccommodationId = Number(row.station_key.slice('accommodation-'.length));
      const newSpotId = accommodationToSpotId.get(oldAccommodationId);

      if (newSpotId != null) {
        updateAccommodationStationKey.run(`spot-${newSpotId}`, row.id);
      }
    }
  }

  // Datei-Anhänge (routes/attachments.ts) hingen bisher an domain='accommodation' + der alten
  // accommodation.id – zeigen jetzt auf domain='spots' + die neue Spot-Id, sonst verlöre man beim
  // nächsten Öffnen kommentarlos den Zugriff auf bereits hochgeladene Tickets/Dokumente.
  const legacyAccommodationAttachmentRows = db
    .prepare(`SELECT id, entity_id FROM attachments WHERE domain = 'accommodation'`)
    .all() as { id: number; entity_id: number }[];
  const updateAttachmentDomain = db.prepare(
    `UPDATE attachments SET domain = 'spots', entity_id = ? WHERE id = ?`
  );

  for (const row of legacyAccommodationAttachmentRows) {
    const newSpotId = accommodationToSpotId.get(row.entity_id);

    if (newSpotId != null) {
      updateAttachmentDomain.run(newSpotId, row.id);
    }
  }

  db.exec('DROP TABLE accommodation');
}

// Touren (Ausflüge) verlieren ihren generischen station_key zugunsten einer echten spot_id-Fremd-
// schlüsselspalte (siehe CREATE TABLE excursion_spots oben) – Reihenfolge (position) und Mehrfach-
// besuch (kein UNIQUE) bleiben erhalten, nur der Stationstyp ist jetzt IMMER ein echter Spot (siehe
// dortiger Kommentar). Muss NACH den travel_places-/accommodation-Migrationsblöcken oben laufen:
// die schreiben 'travel-place-<id>'/'accommodation-<id>'-Stationsschlüssel bereits auf 'spot-<id>'
// um, und travel_items.from_place_id/to_place_id zeigen an dieser Stelle schon auf spots(id) statt
// travel_places(id) (siehe dortiger Kommentar) – beides wird hier gebraucht, um alte Stations-
// schlüssel auf eine Spot-Id aufzulösen. Gate über die alte station_key-Spalte statt hasTable():
// excursion_spots existiert dank CREATE TABLE IF NOT EXISTS oben immer schon (auch auf einer
// brandneuen DB, dort aber bereits im neuen Schema, siehe oben – hasColumn liefert dann false,
// Migration bleibt ein No-Op).
if (hasColumn('excursion_spots', 'station_key')) {
  interface LegacyExcursionSpotRow {
    id: number;
    idea_id: number;
    station_key: string;
    position: number;
  }
  const legacyRows = db.prepare('SELECT * FROM excursion_spots').all() as LegacyExcursionSpotRow[];

  // Löst einen alten station_key auf eine Spot-Id auf – 'travel-from-<id>'/'travel-to-<id>' nur,
  // wenn die Etappe tatsächlich einen verknüpften Ort hat (from_place_id/to_place_id), sonst (reine
  // Freitext-Etappe ohne eigenen Spot) gibt es dafür in der neuen, spot-only Tour-Welt keine
  // Entsprechung mehr – diese Station fällt ersatzlos weg (der einzige echte Funktionsverlust
  // dieser Migration, alles andere - Reihenfolge, Mehrfachbesuch - bleibt erhalten).
  function resolveLegacySpotId(stationKey: string): number | null {
    if (stationKey.startsWith('spot-')) {
      return Number(stationKey.slice('spot-'.length));
    }

    const isFrom = stationKey.startsWith('travel-from-');
    const isTo = stationKey.startsWith('travel-to-');

    if (!isFrom && !isTo) {
      return null;
    }

    const travelId = Number(stationKey.slice((isFrom ? 'travel-from-' : 'travel-to-').length));
    const travelItem = db
      .prepare(`SELECT from_place_id, to_place_id FROM travel_items WHERE id = ?`)
      .get(travelId) as { from_place_id: number | null; to_place_id: number | null } | undefined;

    if (!travelItem) {
      return null;
    }

    return (isFrom ? travelItem.from_place_id : travelItem.to_place_id) ?? null;
  }

  db.exec('ALTER TABLE excursion_spots RENAME TO excursion_spots_migrating');
  db.exec(`
    CREATE TABLE excursion_spots (
      id INTEGER PRIMARY KEY,
      idea_id INTEGER NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
      spot_id INTEGER NOT NULL REFERENCES spots(id) ON DELETE CASCADE,
      position INTEGER NOT NULL DEFAULT 0
    )
  `);

  if (legacyRows.length > 0) {
    // Nur vorbereiten, wenn tatsächlich Altzeilen existieren (gleiches Muster wie die
    // Unterkunft-Migration oben) – auf einer frischen DB ohne station_key-Spalte greift dieser
    // Zweig ohnehin nie.
    const insertSpotLink = db.prepare(
      'INSERT INTO excursion_spots (idea_id, spot_id, position) VALUES (?, ?, ?)'
    );
    const spotExists = db.prepare('SELECT 1 FROM spots WHERE id = ?');

    for (const row of legacyRows) {
      const spotId = resolveLegacySpotId(row.station_key);

      // Sowohl unauflösbare (s. o.) als auch auf mittlerweile gelöschte Spots zeigende Stationen
      // (alte station_key-Strings hatten keinen SQL-FK, ein Spot-Löschen konnte sie daher als
      // Karteileiche zurücklassen) werden übersprungen statt gegen den neuen FK zu verstoßen.
      if (spotId == null || !spotExists.get(spotId)) {
        continue;
      }

      insertSpotLink.run(row.idea_id, spotId, row.position);
    }
  }

  db.exec('DROP TABLE excursion_spots_migrating');
}

// Ordnet einer Trash-Tabelle (falls vorhanden) ihre Attachment-Domäne zu (siehe
// routes/attachments.ts's DOMAIN_TABLE) – nur diese 5 Tabellen können Datei-Anhänge tragen.
const ATTACHMENT_DOMAIN_BY_TABLE: Partial<Record<(typeof TRASH_TABLES)[number], string>> = {
  schedule_items: 'schedule',
  spots: 'spots',
  notes: 'notes',
  // ideas trägt seit #176 (Ablösung von travel_items) Anhänge für Touren mit gesetzter role
  // (ehemalige Reise-Etappen), siehe routes/attachments.ts's DOMAIN_TABLE.
  ideas: 'ideas',
  budget_items: 'budget',
};

function removeUploadUrlFromDiaryEntries(tripId: number, filename: string) {
  const uploadUrl = `/api/uploads/${filename}`;
  const diaryRows = db
    .prepare('SELECT id, images FROM diary_entries WHERE trip_id = ? AND images LIKE ?')
    .all(tripId, `%${filename}%`) as { id: number; images: string | null }[];
  const updateDiaryStmt = db.prepare('UPDATE diary_entries SET images = ? WHERE id = ?');

  for (const diaryRow of diaryRows) {
    if (!diaryRow.images) {
      continue;
    }

    try {
      const parsed = JSON.parse(diaryRow.images) as unknown;

      if (!Array.isArray(parsed)) {
        continue;
      }

      const filtered = parsed.filter((item) => {
        if (typeof item === 'string') {
          return item !== uploadUrl;
        }

        if (typeof item === 'object' && item !== null) {
          return (item as { url?: unknown }).url !== uploadUrl;
        }

        return true;
      });

      if (filtered.length !== parsed.length) {
        updateDiaryStmt.run(JSON.stringify(filtered), diaryRow.id);
      }
    } catch {
      // Ungültiges JSON ignorieren
    }
  }
}

function isFilenameStillReferenced(filename: string): boolean {
  if (
    hasTable('trip_photos') &&
    db
      .prepare('SELECT 1 FROM trip_photos WHERE filename = ? OR thumb_filename = ? LIMIT 1')
      .get(filename, filename)
  ) {
    return true;
  }

  if (
    hasTable('attachments') &&
    db.prepare('SELECT 1 FROM attachments WHERE filename = ? LIMIT 1').get(filename)
  ) {
    return true;
  }

  const uploadUrl = `/api/uploads/${filename}`;

  if (
    hasColumn('trips', 'image_url') &&
    db.prepare('SELECT 1 FROM trips WHERE image_url = ? LIMIT 1').get(uploadUrl)
  ) {
    return true;
  }

  if (
    hasColumn('spots', 'image_url') &&
    db.prepare('SELECT 1 FROM spots WHERE image_url = ? LIMIT 1').get(uploadUrl)
  ) {
    return true;
  }

  if (
    hasColumn('ideas', 'image_url') &&
    db.prepare('SELECT 1 FROM ideas WHERE image_url = ? LIMIT 1').get(uploadUrl)
  ) {
    return true;
  }

  return false;
}

function hardDeleteTripPhotos(ids: number[]) {
  const placeholders = ids.map(() => '?').join(',');
  const photoRows = db
    .prepare(
      `SELECT id, trip_id, filename, thumb_filename FROM trip_photos WHERE id IN (${placeholders}) AND deleted_at IS NOT NULL`
    )
    .all(...ids) as {
    id: number;
    trip_id: number;
    filename: string;
    thumb_filename: string | null;
  }[];

  if (!photoRows.length) {
    return;
  }

  const deleteAttachmentStmt = db.prepare(
    'DELETE FROM attachments WHERE trip_id = ? AND filename = ?'
  );

  const filesToCheck = new Set<string>();

  for (const photo of photoRows) {
    deleteAttachmentStmt.run(photo.trip_id, photo.filename);
    removeUploadUrlFromDiaryEntries(photo.trip_id, photo.filename);
    filesToCheck.add(photo.filename);

    if (photo.thumb_filename) {
      filesToCheck.add(photo.thumb_filename);
    }
  }

  db.prepare(
    `DELETE FROM trip_photos WHERE id IN (${placeholders}) AND deleted_at IS NOT NULL`
  ).run(...ids);

  const deleteUploadStmt = hasTable('uploads')
    ? db.prepare('DELETE FROM uploads WHERE filename = ?')
    : null;

  for (const filename of filesToCheck) {
    if (isFilenameStillReferenced(filename)) {
      continue;
    }

    deleteUploadStmt?.run(filename);

    try {
      fs.unlinkSync(path.join(uploadsDir, filename));
    } catch {
      // Datei bereits gelöscht oder nicht vorhanden – kein Fehlerfall.
    }
  }
}

export function hardDeleteTrashItems(table: (typeof TRASH_TABLES)[number], ids: number[]) {
  if (!ids.length) {
    return;
  }

  if (table === 'trip_photos') {
    hardDeleteTripPhotos(ids);
    return;
  }

  const attachmentDomain = ATTACHMENT_DOMAIN_BY_TABLE[table];

  if (attachmentDomain) {
    purgeAttachmentsForEntities(attachmentDomain, ids);

    if (table === 'ideas') {
      const placeholders = ids.map(() => '?').join(',');
      const legRows = db
        .prepare(`SELECT id FROM excursion_legs WHERE idea_id IN (${placeholders})`)
        .all(...ids) as { id: number }[];

      if (legRows.length) {
        purgeAttachmentsForEntities(
          'excursion_legs',
          legRows.map((row) => row.id)
        );
      }
    }
  }

  if (table === 'diary_entries' && hasTable('trip_photo_links')) {
    const placeholders = ids.map(() => '?').join(',');
    db.prepare(
      `DELETE FROM trip_photo_links WHERE domain = 'diary' AND entity_id IN (${placeholders})`
    ).run(...ids);
  }

  const placeholders = ids.map(() => '?').join(',');
  db.prepare(`DELETE FROM ${table} WHERE id IN (${placeholders}) AND deleted_at IS NOT NULL`).run(
    ...ids
  );
}

// Endgültiges Aufräumen (optional, siehe AGENTS.md-Auftrag "kein Muss"): Objekte, die länger als
// 30 Tage im Papierkorb liegen, werden beim Backend-Start hart gelöscht. budget_transfers hat kein
// trip_id (siehe CREATE TABLE oben), braucht daher keinen Join/Backfill – deleted_at reicht für den
// Alters-Check bei allen Tabellen gleichermaßen aus. Vor dem Hart-Löschen werden zugehörige
// Datei-Anhänge (falls die Tabelle Anhänge tragen kann) mit aufgeräumt, sonst blieben deren Dateien
// dauerhaft verwaist auf der Platte liegen.
export function purgeOldTrash(maxAgeDays = 30) {
  const cutoff = new Date(Date.now() - maxAgeDays * 24 * 60 * 60 * 1000).toISOString();

  for (const table of TRASH_TABLES) {
    const staleRows = db
      .prepare(`SELECT id FROM ${table} WHERE deleted_at IS NOT NULL AND deleted_at < ?`)
      .all(cutoff) as { id: number }[];

    if (staleRows.length) {
      hardDeleteTrashItems(
        table,
        staleRows.map((row) => row.id)
      );
    }
  }
}

purgeOldTrash();

// Append-only Aktivitäts-Log (Echtzeit-Sync/Nav-Badges/Push, siehe activity.ts): eine Zeile pro
// Mutation (angelegt/geändert/gelöscht/wiederhergestellt/Mitglied hinzugefügt/entfernt). Bewusst
// eine einzige generische Tabelle statt pro Domäne eigener Spalten – entity_id ist nullable für
// domänenweite Ereignisse ohne einzelne Objekt-id (z. B. "Mitglied eingeladen"). Dient sowohl als
// Quelle für den SSE-Broadcast im selben Moment als auch als Nachhol-Protokoll für Clients, die beim
// Ändern nicht verbunden waren (GET /trip-activity?since=).
db.exec(`
  CREATE TABLE IF NOT EXISTS trip_activity (
    id INTEGER PRIMARY KEY,
    trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    domain TEXT NOT NULL,
    entity_id INTEGER,
    action TEXT NOT NULL,
    actor_user_id INTEGER NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL
  );
`);
ensureColumn('trip_activity', 'changed_fields', 'TEXT');
db.exec(
  'CREATE INDEX IF NOT EXISTS idx_trip_activity_trip_created ON trip_activity (trip_id, created_at)'
);

export function purgeOldActivity(maxAgeDays = 30) {
  const cutoff = new Date(Date.now() - maxAgeDays * 24 * 60 * 60 * 1000).toISOString();
  db.prepare('DELETE FROM trip_activity WHERE created_at < ?').run(cutoff);
}

purgeOldActivity();

// Web-Push-Abonnements (Push-Benachrichtigungen, siehe push.ts): ein Browser/Gerät je Zeile, per
// endpoint eindeutig (derselbe Nutzer kann auf mehreren Geräten abonniert sein). p256dh/auth sind
// die vom Browser gelieferten Verschlüsselungsschlüssel für die Push-Nachricht (PushSubscriptionJSON).
db.exec(`
  CREATE TABLE IF NOT EXISTS push_subscriptions (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
`);

// Push-Benachrichtigungs-Präferenzen pro Nutzer:in und Domäne (differenzierte Stufen statt eines
// globalen An/Aus, siehe ProfileView.vue). Key-Value statt einer Spalte pro Domäne (analog
// stores/navConfig.ts): fehlende Zeile für (user_id, domain) bedeutet "aktiviert" (Default true) -
// das erhält für alle, die Push schon vor diesem Feature aktiviert hatten, unverändert das
// bisherige "Alles"-Verhalten, ohne dass eine künftig neu hinzukommende Domäne eine Migration
// bräuchte.
db.exec(`
  CREATE TABLE IF NOT EXISTS push_preferences (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    domain TEXT NOT NULL,
    enabled INTEGER NOT NULL,
    PRIMARY KEY (user_id, domain)
  );
`);

// E-Mail-Benachrichtigungs-Präferenzen pro Nutzer:in und Domäne (analog push_preferences).
// Fehlende Zeile bedeutet "deaktiviert" (Default false) - Opt-in für E-Mail-Versand.
db.exec(`
  CREATE TABLE IF NOT EXISTS email_preferences (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    domain TEXT NOT NULL,
    enabled INTEGER NOT NULL,
    PRIMARY KEY (user_id, domain)
  );
`);

// Reiseregion-Infos (Dashboard-Widget, siehe utils/regionInfo.ts): einmalig per Reverse-Geocoding
// aus lat/lng ermittelt und dauerhaft gecacht, nur neu aufgelöst, wenn sich lat/lng ändern.
ensureColumn('trips', 'country_code', 'TEXT');
ensureColumn('trips', 'country_name', 'TEXT');

// Merkt sich, welche "Bis zur Abreise"-Erinnerungs-Push (departureReminders.ts, Schwellwerte in
// Tagen vor Abreise) für welchen Urlaub schon verschickt wurde - ohne das würde derselbe
// Schwellwert bei jedem periodischen Check (bzw. nach jedem Server-Neustart) erneut ausgelöst.
// Zusammengesetzter Primärschlüssel statt eigener id-Spalte, da (trip_id, threshold_days) bereits
// eindeutig ist und die Abfrage "wurde dieser Schwellwert schon verschickt?" so ohne zusätzlichen
// Index auskommt.
db.exec(`
  CREATE TABLE IF NOT EXISTS trip_departure_reminders_sent (
    trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    threshold_days INTEGER NOT NULL,
    sent_at TEXT NOT NULL,
    PRIMARY KEY (trip_id, threshold_days)
  );
`);

// Tägliche Wetter-Ist-Werte für die Urlaubsregion (weatherSnapshots.ts, periodischer Scheduler wie
// departureReminders.ts oben) - Open-Meteo selbst liefert live nur ~16 Tage Vorhersage plus 1 Tag
// rückwirkend (siehe frontend/src/utils/weather.ts), ohne diese Tabelle wäre das Wetter eines
// Urlaubs nach Ablauf dieses Fensters unwiederbringlich weg. Nur strikt vergangene, abgeschlossene
// Tage werden hier gespeichert (siehe weatherSnapshots.ts) - der laufende Tag bleibt bewusst live
// abgefragt, sein Wert ist bei Open-Meteo noch nicht final. Feldnamen bewusst nah an
// utils/weather.ts's DailyWeather, damit GET /trips/:id/weather-history ohne Übersetzung
// konsumierbar ist.
db.exec(`
  CREATE TABLE IF NOT EXISTS trip_weather_snapshots (
    id INTEGER PRIMARY KEY,
    trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    date TEXT NOT NULL,
    weathercode INTEGER NOT NULL,
    temp_max REAL NOT NULL,
    temp_min REAL NOT NULL,
    precipitation_probability REAL,
    UNIQUE(trip_id, lat, lng, date)
  );
`);

if (!hasColumn('trip_weather_snapshots', 'lat')) {
  db.exec(`
    CREATE TABLE trip_weather_snapshots_new (
      id INTEGER PRIMARY KEY,
      trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      date TEXT NOT NULL,
      weathercode INTEGER NOT NULL,
      temp_max REAL NOT NULL,
      temp_min REAL NOT NULL,
      precipitation_probability REAL,
      UNIQUE(trip_id, lat, lng, date)
    );
    INSERT INTO trip_weather_snapshots_new (id, trip_id, lat, lng, date, weathercode, temp_max, temp_min, precipitation_probability)
    SELECT s.id, s.trip_id, COALESCE(t.lat, 0), COALESCE(t.lng, 0), s.date, s.weathercode, s.temp_max, s.temp_min, s.precipitation_probability
    FROM trip_weather_snapshots s
    LEFT JOIN trips t ON s.trip_id = t.id;
    DROP TABLE trip_weather_snapshots;
    ALTER TABLE trip_weather_snapshots_new RENAME TO trip_weather_snapshots;
  `);
}

// Zwischenspeicher für noch nicht abgeschickte Create-/Edit-Formulare (Nutzer-Feedback: Eingaben
// sollen bei einem App-Absturz nicht verloren gehen) - siehe routes/drafts.ts und
// frontend/src/composables/useDraftAutosave.ts. Rein persönlich (pro user_id), nicht über
// trip_members/Echtzeit-Sync geteilt - ein Entwurf ist kein fertiges Domänen-Objekt, das andere
// Mitglieder sehen sollen. Kein deleted_at/Papierkorb-Eintrag wie bei den 11 echten Domänen-
// Tabellen (siehe AGENTS.md) - ein Entwurf ist Ablage-Infrastruktur wie sessions/
// push_subscriptions, kein wiederherstellbares Nutzerobjekt.
db.exec(`
  CREATE TABLE IF NOT EXISTS drafts (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    draft_key TEXT NOT NULL,
    data TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(user_id, trip_id, draft_key)
  );
`);

// Ob die Packlisten-Kategorie beim Anlegen/Bearbeiten eines Gegenstands Pflichtfeld ist (Standard:
// ja) - pro Urlaub statt global, da unterschiedliche Trips das unterschiedlich streng handhaben
// wollen können. NOT NULL DEFAULT 1 statt nullable: additiv unbedenklich (kein Datenverlust, siehe
// AGENTS.md "Datenmodell-Änderungen"), und macht "noch nicht konfiguriert" unnötig - alle
// bestehenden Trips bekommen automatisch die gewünschte neue Standardeinstellung "Pflicht". Gilt nur
// für neue/bearbeitete Gegenstände, bereits vorhandene Einträge ohne Kategorie werden dadurch nicht
// rückwirkend zurückgewiesen (siehe routes/packing.ts).
ensureColumn('trips', 'packing_category_required', 'INTEGER NOT NULL DEFAULT 1');

// Migration: start_date und end_date auf trips nullable machen (Issue #319)
const tripsInfo = db.prepare('PRAGMA table_info(trips)').all() as {
  name: string;
  notnull: number;
}[];
const startDateCol = tripsInfo.find((col) => col.name === 'start_date');

if (startDateCol && startDateCol.notnull === 1) {
  db.exec('PRAGMA foreign_keys = OFF');
  db.exec(`
    CREATE TABLE trips_new (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      destination TEXT,
      start_date TEXT,
      end_date TEXT,
      maps_link TEXT,
      lat REAL,
      lng REAL,
      image_url TEXT,
      country_code TEXT,
      country_name TEXT,
      packing_category_required INTEGER NOT NULL DEFAULT 1,
      weather_model TEXT NOT NULL DEFAULT 'ecmwf_ifs025'
    )
  `);
  const oldCols = (db.prepare('PRAGMA table_info(trips)').all() as { name: string }[]).map(
    (col) => col.name
  );
  const targetCols = [
    'id',
    'name',
    'destination',
    'start_date',
    'end_date',
    'maps_link',
    'lat',
    'lng',
    'image_url',
    'country_code',
    'country_name',
    'packing_category_required',
    'weather_model',
  ].filter((col) => oldCols.includes(col));
  const colsStr = targetCols.join(', ');
  db.exec(`
    INSERT INTO trips_new (${colsStr})
    SELECT ${colsStr} FROM trips
  `);
  db.exec('DROP TABLE trips');
  db.exec('ALTER TABLE trips_new RENAME TO trips');
  db.exec('PRAGMA foreign_keys = ON');
}

// Bevorzugtes Wettermodell (Open-Meteo-Modell wie 'ecmwf_ifs025', 'icon_seamless', 'gfs_seamless',
// 'jma_seamless' etc.) pro Urlaub statt globalem User-Setting - sorgt dafür, dass alle
// Urlauber:innen dieselbe Vorhersage sehen und erlaubt die Wahl regional optimierter Wetterdienste.
ensureColumn('trips', 'weather_model', "TEXT NOT NULL DEFAULT 'ecmwf_ifs025'");

// Budget-Setup-Modus pro Urlaub ('shared' = Default mit Gemeinschaftsbudget, 'separate' = "Jeder
// zahlt für sich" aus dem Schnellstart #931). Nur relevant beim Einladen späterer Mitglieder,
// damit diese im Modus 'separate' direkt ihr eigenes privates Budget bekommen statt eines
// unerwarteten Gemeinschaftsbudgets. Rein additiv mit Default 'shared', kein Backfill nötig.
ensureColumn('trips', 'budget_mode', "TEXT NOT NULL DEFAULT 'shared'");

// Format der Freitext-/Notizfelder, die früher als reiner Markdown-ähnlicher Text galten und über
// utils/richText.ts gerendert wurden - der neue WYSIWYG-Editor (RichTextEditor.vue) schreibt
// stattdessen sanitiztes HTML. 'legacy' (Default) markiert bereits vorhandene Zeilen: sie werden
// weiterhin über renderRichText() angezeigt (siehe RichTextDisplay.vue), 'html' markiert neu über
// den Editor gespeicherte Inhalte. Bewusst ein Format-Flag statt einer Content-Sniffing-Heuristik -
// eindeutig statt zu raten, ob ein gespeicherter String Markdown-Text oder schon HTML ist. Kein
// Backfill nötig (reiner Default, keine Bedeutungsverschiebung bestehender Werte).
ensureColumn('notes', 'content_format', "TEXT NOT NULL DEFAULT 'legacy'");
ensureColumn('diary_entries', 'content_format', "TEXT NOT NULL DEFAULT 'legacy'");

// Freitext-Tags pro Notiz (#1056) - JSON-Array mit kurzen Tag-Namen, z. B.
// '["Ausrüstung","Wetter"]'. Bewusst JSON-Spalte statt m:n-Tabelle: Notizen werden immer
// komplett clientseitig geladen (keine Pagination), Tag-Filter/-Gruppierung entstehen aus den
// geladenen Daten im Frontend - ein JOIN über eine Zuordnungstabelle würde nichts Vereinfachen.
// Rein additiv mit leerem Array als Default, kein Backfill nötig (alle bestehenden Notizen sind
// einfach ungetaggt).
ensureColumn('notes', 'tags', "TEXT NOT NULL DEFAULT '[]'");
ensureColumn('ideas', 'note_format', "TEXT NOT NULL DEFAULT 'legacy'");
ensureColumn('spots', 'note_format', "TEXT NOT NULL DEFAULT 'legacy'");

// Frei änderbares "Datum des Eintrags" (z. B. rückblickend am Folgetag über den Vortag geschrieben) -
// bisher gab es dafür nur das unveränderliche created_at (Zeitpunkt des Speicherns). Nullable statt
// NOT NULL DEFAULT: bestehende Zeilen brauchen einen echten Backfill (das Datum von created_at
// übernehmen), nicht nur einen pauschalen Default-Wert, sonst würden alte Einträge alle denselben
// falschen Tag zeigen. Neue Einträge setzen das Feld immer explizit (siehe routes/diary.ts).
ensureColumn('diary_entries', 'date', 'TEXT');
db.exec('UPDATE diary_entries SET date = substr(created_at, 1, 10) WHERE date IS NULL');

// "Gemacht"-Status: unabhängiges Flag neben geplant/ungeplant (das weiterhin rein aus verknüpften
// schedule_items abgeleitet wird, siehe Kommentar bei den ideas-Migrationen oben) - auch spontane,
// nie geplante Besuche sollen als erledigt markierbar sein, ohne dass das ursprüngliche
// Datum/geplant-Feld dafür ersetzt oder angetastet wird. Eigenes Feld auf beiden Tabellen (nicht nur
// auf ideas), weil ein einzelner Spot auch unabhängig von jeder Tour als gemacht markierbar sein
// muss. NOT NULL DEFAULT 0 statt nullable: additiv unbedenklich, kein Backfill nötig (neue Spalte,
// alle bestehenden Zeilen sind naturgemäß "noch nicht gemacht").
ensureColumn('spots', 'done', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('ideas', 'done', 'INTEGER NOT NULL DEFAULT 0');

// schedule_items.done: ermöglicht das gezielte Abhaken einzelner Termine (z. B. wenn ein Spot für
// mehrere Tage eingeplant ist und an verschiedenen Tagen besucht/nicht besucht wurde).
const hadScheduleItemsDone = hasColumn('schedule_items', 'done');
ensureColumn('schedule_items', 'done', 'INTEGER NOT NULL DEFAULT 0');

if (!hadScheduleItemsDone) {
  db.exec(`
    UPDATE schedule_items
    SET done = 1
    WHERE spot_id IS NOT NULL
      AND spot_id IN (SELECT id FROM spots WHERE done = 1)
  `);
}

// Standort-Aufzeichnung ("wo war ich wirklich?", im Gegensatz zum rein ephemeren Live-Standort in
// activity.ts's lastPositionsByTrip): eine Aufzeichnungs-Sitzung (location_tracks) plus die dabei
// gesammelten GPS-Punkte (location_track_points). Komplett neue Tabellen, kein Backfill nötig.
// visibility folgt demselben 🔒/🤝-Konzept wie private/geteilte Budget-Töpfe (siehe DESIGN.md):
// 'private' (Standard) ist nur für die aufzeichnende Person sichtbar, 'shared' für alle
// Trip-Mitglieder. excursion_id ist optional (ON DELETE SET NULL statt CASCADE, analog zu
// schedule_items.spot_id) - eine Aufzeichnung bleibt als eigenständiges Objekt bestehen, auch wenn
// die verknüpfte Tour später gelöscht wird.
db.exec(`
  CREATE TABLE IF NOT EXISTS location_tracks (
    id INTEGER PRIMARY KEY,
    trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    excursion_id INTEGER REFERENCES ideas(id) ON DELETE SET NULL,
    title TEXT,
    visibility TEXT NOT NULL DEFAULT 'private',
    started_at TEXT NOT NULL,
    ended_at TEXT,
    end_reason TEXT,
    deleted_at TEXT
  );

  CREATE TABLE IF NOT EXISTS location_track_points (
    id INTEGER PRIMARY KEY,
    track_id INTEGER NOT NULL REFERENCES location_tracks(id) ON DELETE CASCADE,
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    recorded_at TEXT NOT NULL,
    accuracy REAL,
    altitude REAL
  );
`);
db.exec(
  'CREATE INDEX IF NOT EXISTS idx_track_points_track_recorded ON location_track_points (track_id, recorded_at)'
);

// Entwurfs-Status als sichtbarer, weiterbearbeitbarer Eintrag statt nur der bisherigen, unsichtbaren
// Zwischenspeicherung in `drafts` (#89: Nutzer-Feedback, ein per useDraftAutosave gesichertes
// Formular verschwand beim Schließen des Dialogs spurlos - weder in der Übersicht sichtbar noch beim
// nächsten "Neuer Eintrag" wiederzufinden). Additiv mit Default 0 (kein Backfill nötig): bestehende
// Notizen/Tagebucheinträge sind alle bereits veröffentlicht. Sichtbarkeit wird in den jeweiligen
// GET-Routen (routes/notes.ts, routes/diary.ts) auf die eigene user_id/author_id beschränkt - ein
// Entwurf ist wie ein persönlicher `drafts`-Eintrag nie für andere Trip-Mitglieder sichtbar.
ensureColumn('notes', 'is_draft', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('diary_entries', 'is_draft', 'INTEGER NOT NULL DEFAULT 0');

// Icon-Stil-Einstellungen (App-Einstellungen-Tab, #105): waren bisher nur in localStorage
// (stores/iconStyle.ts) und damit pro Gerät statt pro Account. Ein JSON-Blob statt Einzelspalten -
// die Einstellung wird immer als Ganzes vom Frontend geladen/gespeichert (wie der bisherige
// localStorage-Zustand), eine eigene Tabelle mit einer Spalte pro Feld wäre hier reiner Overhead.
// NULL = noch nie gespeichert, Frontend füllt dann seine lokalen Defaults.
ensureColumn('users', 'icon_settings', 'TEXT');

// App-Einstellungen (Issue #324): Persistieren der App-Einstellungen (Erscheinungsbild, Farbakzent,
// Rahmendicke, Glassmorphism, Navigation, Dashboard-Kacheln, Kalender-Anzeige, etc.) am User-Datensatz.
ensureColumn('users', 'app_settings', 'TEXT');

// Notification-Inbox (#97): merkt sich pro Nutzer:in, welche trip_activity-Zeilen bereits gelesen
// wurden (Klick auf die Nachricht bzw. "Alle als gelesen markieren", siehe routes/notifications.ts).
// Komplett neue, additive Tabelle statt einer Spalte auf trip_activity - eine Aktivität wird von
// mehreren Mitgliedern unabhängig voneinander gelesen, eine einzelne "read"-Spalte auf trip_activity
// könnte das nicht abbilden. ON DELETE CASCADE auf activity_id, damit purgeOldActivity() (siehe
// dortiger Kommentar) keine verwaisten Zeilen hinterlässt.
db.exec(`
  CREATE TABLE IF NOT EXISTS notification_reads (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    activity_id INTEGER NOT NULL REFERENCES trip_activity(id) ON DELETE CASCADE,
    read_at TEXT NOT NULL,
    PRIMARY KEY (user_id, activity_id)
  );
`);

// #96: konfigurierbare Registrierung (REGISTRATION_MODE=off/full/restricted, siehe
// registrationConfig.ts). Wird beim Registrieren gesetzt (routes/auth.ts) und bleibt danach
// bestehen, auch wenn REGISTRATION_MODE später geändert wird – kein Backfill nötig, da additiv mit
// Default 0 (alle bisherigen Accounts sind unrestricted).
ensureColumn('users', 'is_restricted', 'INTEGER NOT NULL DEFAULT 0');

// #224: Nutzerverwaltung & Rechte-/Rollensystem (is_admin, must_change_password).
ensureColumn('users', 'is_admin', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('users', 'must_change_password', 'INTEGER NOT NULL DEFAULT 0');

// Falls noch kein Nutzer Admin ist (z. B. auf einer bestehenden Instanz nach dem Update),
// bekommt die erste angelegte Person (MIN(id)) automatisch Admin-Rechte, damit die Instanz
// nicht ohne Administrator bleibt.
const hasAdmin = db.prepare('SELECT 1 FROM users WHERE is_admin = 1 LIMIT 1').get();

if (!hasAdmin) {
  db.exec('UPDATE users SET is_admin = 1 WHERE id = (SELECT MIN(id) FROM users)');
}

// #68: Zusammenführung von Touren/Routen/Reisen. Eine Reise-Etappe (travel_items) ist im Kern eine
// Tour mit genau zwei Stationen (Von/Nach) plus Transportmittel-Zusatzfeldern – diese Zusatzfelder
// wandern additiv auf ideas (Touren), als Grundlage für die spätere Ablösung von travel_items/
// TravelView.vue/dem NavBar-Punkt "Reise" (siehe Konzept-Kommentar in Issue #68, UI-Umsetzung in
// #175). budget_expense_id bleibt bewusst NICHT auf ideas gespiegelt: der Budget-Sync-Eintrag gehört
// bis zur tatsächlichen Route/UI-Ablösung weiterhin exklusiv dem alten travel_items-Eintrag
// (routes/travel.ts) – sonst würden zwei Objekte denselben budget_items-Datensatz beanspruchen und
// sich beim Löschen gegenseitig die Ausgabe wegreißen. Budget-Sync/Anhänge/Kalender-Verknüpfung auf
// das neue Modell umstellen und travel_items danach entfernen: #176.
ensureColumn('ideas', 'role', 'TEXT');
dropColumnIfExists('ideas', 'destination_spot_id');
ensureColumn('ideas', 'transport_type', 'TEXT');
ensureColumn('ideas', 'departure_time', 'TEXT');
ensureColumn('ideas', 'arrival_time', 'TEXT');
ensureColumn('ideas', 'checkin_info', 'TEXT');
ensureColumn('ideas', 'amount', 'REAL');
ensureColumn('ideas', 'paid_by_user_id', 'INTEGER REFERENCES users(id)');
ensureColumn('ideas', 'luggage', 'TEXT');
ensureColumn('ideas', 'seat', 'TEXT');
ensureColumn('ideas', 'ticket_link', 'TEXT');
// #176: eigene budget_expense_id-Spalte auf ideas, damit eine Tour mit role/amount/paid_by_user_id
// (ehemalige Reise-Etappe) genau wie ein Unterkunft-Spot/eine Reise-Etappe eine Ausgabe in
// budget_items führen kann (Sync-Logik siehe routes/ideas.ts's planIdeaBudgetExpense()).
ensureColumn('ideas', 'budget_expense_id', 'INTEGER REFERENCES budget_items(id)');

// #176: vollständige Ablösung von travel_items durch ideas (role/transport_type/...). Läuft nur auf
// einer DB, die travel_items tatsächlich noch besitzt (siehe Kommentar bei der entfernten CREATE
// TABLE weiter oben) - jede Zeile wird als Tour mit ihren Von-/Nach-Stationen gespiegelt (bereits
// gespiegelte Zeilen, markiert per travel_items.migrated_idea_id, werden nicht erneut angelegt,
// aber weiterhin auf fehlenden Kalender-Termin/fehlende Budget-Ausgabe geprüft - das deckt auch
// Zeilen ab, die schon auf einer früher deployten Umgebung gespiegelt wurden, bevor es diese
// Zusatzfelder gab). Anschließend werden Anhänge umgehängt und die Tabelle gedroppt - anders als bei
// den travel_places-/accommodation-Migrationen oben also EIN Block für Spiegeln UND endgültige
// Ablösung, weil travel_items hier nie wieder beschrieben wird (routes/travel.ts entfällt komplett).
if (hasTable('travel_items')) {
  ensureColumn(
    'travel_items',
    'migrated_idea_id',
    'INTEGER REFERENCES ideas(id) ON DELETE SET NULL'
  );

  function migrateTravelItems() {
    interface TravelRow {
      id: number;
      trip_id: number;
      title: string;
      type: string | null;
      note: string | null;
      note_format: string;
      role: string | null;
      date: string | null;
      departure_time: string | null;
      arrival_time: string | null;
      checkin_info: string | null;
      amount: number | null;
      paid_by_user_id: number | null;
      luggage: string | null;
      seat: string | null;
      link: string | null;
      from_location: string | null;
      from_maps_link: string | null;
      from_lat: number | null;
      from_lng: number | null;
      from_place_id: number | null;
      to_location: string | null;
      to_maps_link: string | null;
      to_lat: number | null;
      to_lng: number | null;
      to_place_id: number | null;
      budget_expense_id: number | null;
      deleted_at: string | null;
      migrated_idea_id: number | null;
    }

    const allRows = db.prepare('SELECT * FROM travel_items').all() as TravelRow[];

    if (allRows.length === 0) {
      db.exec('DROP TABLE travel_items');
      return;
    }

    const insertIdea = db.prepare(`
      INSERT INTO ideas (
        title, note, note_format, trip_id, role, transport_type, departure_time, arrival_time,
        checkin_info, amount, paid_by_user_id, luggage, seat, ticket_link, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertSpot = db.prepare(
      'INSERT INTO spots (trip_id, title, maps_link, lat, lng) VALUES (?, ?, ?, ?, ?)'
    );
    const insertStation = db.prepare(
      'INSERT INTO excursion_spots (idea_id, spot_id, position) VALUES (?, ?, ?)'
    );
    const markMigrated = db.prepare('UPDATE travel_items SET migrated_idea_id = ? WHERE id = ?');
    const hasSchedule = db.prepare(
      'SELECT 1 FROM schedule_items WHERE idea_id = ? AND deleted_at IS NULL'
    );
    const insertSchedule = db.prepare(
      'INSERT INTO schedule_items (trip_id, date, title, idea_id) VALUES (?, ?, ?, ?)'
    );
    const getIdeaBudgetExpense = db.prepare('SELECT budget_expense_id FROM ideas WHERE id = ?');
    const setIdeaBudgetExpense = db.prepare('UPDATE ideas SET budget_expense_id = ? WHERE id = ?');

    for (const row of allRows) {
      let ideaId = row.migrated_idea_id;

      if (ideaId == null) {
        ideaId = insertIdea.run(
          row.title,
          row.note,
          row.note_format ?? 'legacy',
          row.trip_id,
          row.role,
          row.type,
          row.departure_time,
          row.arrival_time,
          row.checkin_info,
          row.amount,
          row.paid_by_user_id,
          row.luggage,
          row.seat,
          row.link,
          row.deleted_at
        ).lastInsertRowid as number;

        let position = 0;

        const addStation = (station: {
          placeId: number | null;
          location: string | null;
          mapsLink: string | null;
          lat: number | null;
          lng: number | null;
        }) => {
          const { placeId, location, mapsLink, lat, lng } = station;
          const spotId =
            placeId ??
            (location
              ? (insertSpot.run(row.trip_id, location, mapsLink, lat, lng)
                  .lastInsertRowid as number)
              : null);

          if (spotId == null) {
            return;
          }

          insertStation.run(ideaId, spotId, position);
          position += 1;
        };

        addStation({
          placeId: row.from_place_id,
          location: row.from_location,
          mapsLink: row.from_maps_link,
          lat: row.from_lat,
          lng: row.from_lng,
        });
        addStation({
          placeId: row.to_place_id,
          location: row.to_location,
          mapsLink: row.to_maps_link,
          lat: row.to_lat,
          lng: row.to_lng,
        });

        markMigrated.run(ideaId, row.id);
      }

      // Kalender-Termin nachziehen, falls die gespiegelte Tour noch keinen hat (deckt sowohl frisch
      // gespiegelte als auch ältere, schon gespiegelte Zeilen ab - siehe Blockkommentar oben).
      if (row.date && !hasSchedule.get(ideaId)) {
        insertSchedule.run(row.trip_id, row.date, row.title, ideaId);
      }

      // Budget-Ausgabe übernehmen (Ownership-Wechsel, keine neue Zeile) statt zu duplizieren - nur
      // falls die Tour noch keine eigene budget_expense_id trägt.
      if (row.budget_expense_id) {
        const idea = getIdeaBudgetExpense.get(ideaId) as
          { budget_expense_id: number | null } | undefined;

        if (idea && idea.budget_expense_id == null) {
          setIdeaBudgetExpense.run(row.budget_expense_id, ideaId);
        }
      }
    }

    // Anhänge (Buchungsbestätigungen/Tickets, siehe routes/attachments.ts) von der alten
    // travel_items-Zeile auf die gespiegelte Tour umhängen - erst danach kann travel_items
    // gefahrlos fallen, ohne dass Datei-Referenzen ins Leere zeigen.
    const travelAttachments = db
      .prepare(`SELECT id, entity_id FROM attachments WHERE domain = 'travel'`)
      .all() as { id: number; entity_id: number }[];

    if (travelAttachments.length > 0) {
      const findMigratedIdea = db.prepare('SELECT migrated_idea_id FROM travel_items WHERE id = ?');
      const moveAttachment = db.prepare(
        `UPDATE attachments SET domain = 'ideas', entity_id = ? WHERE id = ?`
      );

      for (const a of travelAttachments) {
        const ti = findMigratedIdea.get(a.entity_id) as
          { migrated_idea_id: number | null } | undefined;

        if (ti?.migrated_idea_id != null) {
          moveAttachment.run(ti.migrated_idea_id, a.id);
        }
      }
    }

    db.exec('DROP TABLE travel_items');
  }

  migrateTravelItems();
}

// Issue #361: Backfill für bestehende Touren mit Transport-Infos auf der ideas-Tabelle
// Falls eine Tour Transportmittel/Zeiten/Kosten und mindestens 2 Stationen in excursion_spots hat,
// aber noch keine Einträge in excursion_legs existieren, wird die erste Teilstrecke (Leg 0) erzeugt.
const ideasWithTransport = db
  .prepare(
    `SELECT i.id, i.transport_type, i.departure_time, i.arrival_time, i.checkin_info,
            i.seat, i.luggage, i.ticket_link, i.amount, i.paid_by_user_id, i.budget_expense_id
     FROM ideas i
     WHERE (i.role IS NOT NULL OR i.transport_type IS NOT NULL)
       AND NOT EXISTS (SELECT 1 FROM excursion_legs el WHERE el.idea_id = i.id)`
  )
  .all() as {
  id: number;
  transport_type: string | null;
  departure_time: string | null;
  arrival_time: string | null;
  checkin_info: string | null;
  seat: string | null;
  luggage: string | null;
  ticket_link: string | null;
  amount: number | null;
  paid_by_user_id: number | null;
  budget_expense_id: number | null;
}[];

if (ideasWithTransport.length > 0) {
  const selectSpotsStmt = db.prepare(
    'SELECT spot_id FROM excursion_spots WHERE idea_id = ? ORDER BY position ASC LIMIT 2'
  );
  const insertLegStmt = db.prepare(
    `INSERT INTO excursion_legs (
      idea_id, position, from_spot_id, to_spot_id,
      transport_type, departure_time, arrival_time, checkin_info,
      seat, luggage, ticket_link, amount, paid_by_user_id, budget_expense_id
    ) VALUES (?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const checkUserExists = db.prepare('SELECT 1 FROM users WHERE id = ?');
  const checkBudgetExists = db.prepare('SELECT 1 FROM budget_items WHERE id = ?');

  for (const idea of ideasWithTransport) {
    const spots = selectSpotsStmt.all(idea.id) as { spot_id: number }[];

    if (spots.length >= 2) {
      const validUserId =
        idea.paid_by_user_id && checkUserExists.get(idea.paid_by_user_id)
          ? idea.paid_by_user_id
          : null;
      const validBudgetId =
        idea.budget_expense_id && checkBudgetExists.get(idea.budget_expense_id)
          ? idea.budget_expense_id
          : null;

      insertLegStmt.run(
        idea.id,
        spots[0].spot_id,
        spots[1].spot_id,
        idea.transport_type,
        idea.departure_time,
        idea.arrival_time,
        idea.checkin_info,
        idea.seat,
        idea.luggage,
        idea.ticket_link,
        idea.amount,
        validUserId,
        validBudgetId
      );
    }
  }
}

// Manueller Reiseabschnitt für ToDos (vor/während/nach der Reise) ergänzend zum Fälligkeitsdatum (#306ecf6)
ensureColumn('todo_items', 'period', 'TEXT');
// Kommentar-Bearbeitung: updated_at für alle 4 Kommentar-Tabellen (spot_comments,
// idea_comments, note_comments, diary_comments), damit erkennbar ist, ob und wann
// ein Kommentar nachträglich bearbeitet wurde.
ensureColumn('spot_comments', 'updated_at', 'TEXT');
ensureColumn('idea_comments', 'updated_at', 'TEXT');
ensureColumn('note_comments', 'updated_at', 'TEXT');
ensureColumn('diary_comments', 'updated_at', 'TEXT');
// Grund für das Beenden einer Aufzeichnung ('completed' = regulär beendet, 'aborted' = vom System abgebrochen):
ensureColumn('location_tracks', 'end_reason', 'TEXT');
// Höhendaten in Metern über dem Meeresspiegel (sofern vom GPS/Browser bereitgestellt):
ensureColumn('location_track_points', 'altitude', 'REAL');

// OpenRouteService Routing: Exakte Routengeometrien & Reisedauer für Teilstrecken (#361)
ensureColumn('excursion_legs', 'route_geometry', 'TEXT');
ensureColumn('excursion_legs', 'distance_meters', 'INTEGER');
ensureColumn('excursion_legs', 'duration_seconds', 'INTEGER');
ensureColumn('excursion_legs', 'routing_profile', 'TEXT');

// Caching für Routing-Anfragen (Quota-Schonung & Offline-Verfügbarkeit)
db.exec(`
  CREATE TABLE IF NOT EXISTS routing_cache (
    id INTEGER PRIMARY KEY,
    from_lat REAL NOT NULL,
    from_lng REAL NOT NULL,
    to_lat REAL NOT NULL,
    to_lng REAL NOT NULL,
    profile TEXT NOT NULL,
    response_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_routing_cache_lookup ON routing_cache(profile, from_lat, from_lng, to_lat, to_lng);
`);

// Repariere Koordinaten von "Hotel Alfama", falls diese durch früheres Spot-Bearbeiten verloren gingen:
if (
  hasTable('spots') &&
  hasColumn('spots', 'lat') &&
  hasColumn('spots', 'lng') &&
  hasColumn('spots', 'category')
) {
  db.prepare(
    `
    UPDATE spots
    SET lat = 38.72, lng = -9.12, maps_link = COALESCE(maps_link, 'https://maps.google.com/?q=Alfama+Lissabon')
    WHERE title = 'Hotel Alfama' AND category = 'Unterkunft' AND lat IS NULL AND lng IS NULL
  `
  ).run();
}

// Instanzeinstellungen (z. B. Registrierungs-Modus 'restricted' | 'full' | 'off')
db.exec(`
  CREATE TABLE IF NOT EXISTS instance_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`);

// Deduplizierung von externen Web-Bildern: Merkt sich heruntergeladene URLs -> lokale Datei,
// damit dieselbe URL über mehrere Spots/Urlaube hinweg nicht mehrfach gespeichert wird.
db.exec(`
  CREATE TABLE IF NOT EXISTS remote_image_cache (
    url TEXT PRIMARY KEY,
    filename TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
`);

// E-Mail-Verifizierung (Double-Opt-In) & Passwort-Rücksetzung
ensureColumn('users', 'is_email_verified', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('users', 'last_login_at', 'TEXT');
ensureColumn('users', 'is_locked', 'INTEGER NOT NULL DEFAULT 0');

db.exec(`
  CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_hash ON password_reset_tokens(token_hash);

  CREATE TABLE IF NOT EXISTS email_verification_tokens (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    pending_email TEXT,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_email_verification_tokens_hash ON email_verification_tokens(token_hash);

  CREATE TABLE IF NOT EXISTS admin_messages (
    id INTEGER PRIMARY KEY,
    type TEXT NOT NULL DEFAULT 'registration_help',
    name TEXT,
    email TEXT,
    username TEXT,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'unread',
    ip_hash TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_admin_messages_status ON admin_messages(status);
  CREATE INDEX IF NOT EXISTS idx_admin_messages_created_at ON admin_messages(created_at);
`);

ensureColumn('email_verification_tokens', 'pending_email', 'TEXT');

// Zentrales Upload-Register für Bild- und Dateianhänge (Issue #629):
// Erlaubt performante Autorisierungsprüfungen (Urlaubs-Mitgliedschaft) beim Ausliefern von /api/uploads/*
db.exec(`
  CREATE TABLE IF NOT EXISTS uploads (
    id INTEGER PRIMARY KEY,
    filename TEXT NOT NULL,
    trip_id INTEGER REFERENCES trips(id) ON DELETE CASCADE,
    uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_uploads_filename_trip ON uploads (filename, trip_id);
  CREATE INDEX IF NOT EXISTS idx_uploads_filename ON uploads (filename);
  CREATE INDEX IF NOT EXISTS idx_uploads_trip ON uploads (trip_id);
`);

function backfillDiaryImageUploads(
  entries: { trip_id: number; author_id: number | null; images: string }[],
  insertUploadStmt: { run: (...args: unknown[]) => unknown }
) {
  for (const entry of entries) {
    try {
      const parsed = JSON.parse(entry.images);

      if (!Array.isArray(parsed)) {
        continue;
      }

      for (const img of parsed) {
        const url = typeof img === 'string' ? img : img?.url;

        if (typeof url === 'string' && url.startsWith('/api/uploads/')) {
          const filename = url.slice('/api/uploads/'.length);
          insertUploadStmt.run(filename, entry.trip_id, entry.author_id);
        }
      }
    } catch {
      // Ungültiges JSON ignorieren
    }
  }
}

try {
  const uploadsCount = (
    db.prepare('SELECT COUNT(*) as count FROM uploads').get() as { count: number }
  ).count;

  // Backfill nur ausführen, wenn die uploads-Tabelle noch leer ist (Startup-Performance #629)
  if (uploadsCount === 0) {
    // 1. Dateianhänge (attachments)
    db.exec(`
    INSERT OR IGNORE INTO uploads (filename, trip_id, uploaded_by, created_at)
    SELECT
      a.filename,
      a.trip_id,
      CASE WHEN u.id IS NOT NULL THEN a.uploaded_by ELSE NULL END,
      a.created_at
    FROM attachments a
    JOIN trips t ON a.trip_id = t.id
    LEFT JOIN users u ON a.uploaded_by = u.id
    WHERE a.filename IS NOT NULL AND a.filename != '';
  `);

    // 2. Spots (image_url)
    db.exec(`
    INSERT OR IGNORE INTO uploads (filename, trip_id, uploaded_by, created_at)
    SELECT
      substr(s.image_url, 14),
      s.trip_id,
      CASE WHEN u.id IS NOT NULL THEN s.created_by ELSE NULL END,
      datetime('now')
    FROM spots s
    JOIN trips t ON s.trip_id = t.id
    LEFT JOIN users u ON s.created_by = u.id
    WHERE s.image_url LIKE '/api/uploads/%';
  `);

    // 3. Ideas / Touren (image_url)
    db.exec(`
    INSERT OR IGNORE INTO uploads (filename, trip_id, uploaded_by, created_at)
    SELECT
      substr(i.image_url, 14),
      i.trip_id,
      CASE WHEN u.id IS NOT NULL THEN i.created_by ELSE NULL END,
      datetime('now')
    FROM ideas i
    JOIN trips t ON i.trip_id = t.id
    LEFT JOIN users u ON i.created_by = u.id
    WHERE i.image_url LIKE '/api/uploads/%';
  `);

    // 4. Trips (image_url)
    db.exec(`
    INSERT OR IGNORE INTO uploads (filename, trip_id, uploaded_by, created_at)
    SELECT substr(t.image_url, 14), t.id, NULL, datetime('now')
    FROM trips t
    WHERE t.image_url LIKE '/api/uploads/%';
  `);

    // 5. Tagebucheinträge (diary_entries.images als JSON-Array)
    const diaryEntriesWithImages = db
      .prepare(
        `
      SELECT
        d.trip_id,
        CASE WHEN u.id IS NOT NULL THEN d.author_id ELSE NULL END AS author_id,
        d.images
      FROM diary_entries d
      JOIN trips t ON d.trip_id = t.id
      LEFT JOIN users u ON d.author_id = u.id
      WHERE d.images IS NOT NULL AND d.images != ''
    `
      )
      .all() as { trip_id: number; author_id: number | null; images: string }[];

    const insertUploadStmt = db.prepare(
      "INSERT OR IGNORE INTO uploads (filename, trip_id, uploaded_by, created_at) VALUES (?, ?, ?, datetime('now'))"
    );

    backfillDiaryImageUploads(diaryEntriesWithImages, insertUploadStmt);
  }
} catch {
  // Fehler beim Backfill tolerieren
}

// Optionaler externer Link / Buchungs-Link für Spots (Issue #607):
// Ermöglicht das Hinterlegen und Aufrufen von Buchungs-Links (Booking, Airbnb, Trivago etc.)
// sowie allgemeinen Ticket- und Webseiten-Links für alle Spot-Kategorien.
ensureColumn('spots', 'link', 'TEXT');

// Veganes Angebot eines Spots (#976): 'only' (rein vegan), 'yes' (gutes veganes Angebot) oder NULL.
ensureColumn('spots', 'vegan', 'TEXT');

// Barrierefreiheit eines Spots (#977): 'yes' (barrierefrei), 'limited' (teilweise barrierefrei) oder NULL.
ensureColumn('spots', 'wheelchair', 'TEXT');

// Direkte Kalender-Projektion (Issue #800):
// 1. Touren (ideas) tragen ihr Datum direkt als Spalte ideas.date statt über Schatten-Termine.
// 2. Spots unterstützen Mehrfach-Besuchstage über eine eigene Tabelle spot_dates.
// 3. Bestehende Schatten-Termine aus schedule_items (idea_id / auto_created spot_id) sowie
//    bestehende Tagebuch-Spot-Verknüpfungen werden einmalig und idempotent übertragen.
ensureColumn('ideas', 'date', 'TEXT');
ensureColumn('schedule_items', 'time', 'TEXT');
ensureColumn('schedule_items', 'note', 'TEXT');

const hadSpotDatesTable = hasTable('spot_dates');
db.exec(`
  CREATE TABLE IF NOT EXISTS spot_dates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    spot_id INTEGER NOT NULL REFERENCES spots(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    done INTEGER NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now')),
    UNIQUE(spot_id, date)
  );
  CREATE INDEX IF NOT EXISTS idx_spot_dates_trip_id ON spot_dates(trip_id);
  CREATE INDEX IF NOT EXISTS idx_spot_dates_spot_id ON spot_dates(spot_id);
`);

function hasNonEmptyRichText(note: string | null | undefined): boolean {
  if (!note) {
    return false;
  }

  return note.replace(/<[^>]*>/g, '').trim() !== '' || /<img\b/i.test(note);
}

// eslint-disable-next-line complexity -- Historische DB-Migration bewusst nicht künstlich zerlegen (Regressionsrisiko)
const migrateCalendarLinks800 = db.transaction(() => {
  interface IdeaScheduleRow {
    id: number;
    idea_id: number;
    date: string;
    end_date: string | null;
    time: string | null;
    end_time: string | null;
    title: string | null;
    note: string | null;
    location: string | null;
    maps_link: string | null;
    user_modified: number | null;
    done: number | null;
    deleted_at: string | null;
  }

  const ideaScheduleRows = db
    .prepare(
      `SELECT id, idea_id, date, end_date, time, end_time, title, note, location, maps_link, user_modified, done, deleted_at
       FROM schedule_items
       WHERE idea_id IS NOT NULL`
    )
    .all() as IdeaScheduleRow[];

  const selectIdeaStmt = db.prepare(
    'SELECT id, title, date, done, deleted_at FROM ideas WHERE id = ?'
  );
  const updateIdeaDateStmt = db.prepare('UPDATE ideas SET date = ? WHERE id = ?');
  const updateIdeaDoneStmt = db.prepare('UPDATE ideas SET done = 1 WHERE id = ?');
  const deleteScheduleStmt = db.prepare('DELETE FROM schedule_items WHERE id = ?');
  const unlinkScheduleIdeaStmt = db.prepare(
    'UPDATE schedule_items SET idea_id = NULL WHERE id = ?'
  );

  for (const row of ideaScheduleRows) {
    const idea = selectIdeaStmt.get(row.idea_id) as
      | { id: number; title: string; date: string | null; done: number; deleted_at: string | null }
      | undefined;

    if (idea) {
      const shouldCopyDate =
        !idea.date && Boolean(row.date) && (row.deleted_at == null || idea.deleted_at != null);

      if (shouldCopyDate) {
        updateIdeaDateStmt.run(row.date, idea.id);
      }

      if (row.done === 1 && row.deleted_at == null && idea.done !== 1) {
        updateIdeaDoneStmt.run(idea.id);
      }
    }

    const hasCustomEndDate = Boolean(row.end_date?.trim() && row.end_date.trim() !== row.date);
    const hasCustomTitle =
      Boolean(idea && row.title?.trim()) &&
      row.title!.trim().toLowerCase() !== idea!.title.trim().toLowerCase();
    const hasCustomDetails =
      Boolean(row.user_modified) ||
      Boolean(row.time?.trim()) ||
      Boolean(row.end_time?.trim()) ||
      hasCustomEndDate ||
      hasNonEmptyRichText(row.note) ||
      Boolean(row.location?.trim()) ||
      Boolean(row.maps_link?.trim()) ||
      hasCustomTitle;

    if (hasCustomDetails) {
      unlinkScheduleIdeaStmt.run(row.id);
    } else {
      deleteScheduleStmt.run(row.id);
    }
  }

  if (!hadSpotDatesTable) {
    db.exec(`
      INSERT OR IGNORE INTO spot_dates (trip_id, spot_id, date, done)
      SELECT si.trip_id, si.spot_id, si.date, MAX(COALESCE(si.done, 0))
      FROM schedule_items si
      JOIN spots s ON s.id = si.spot_id
      WHERE si.spot_id IS NOT NULL
        AND COALESCE(s.category, '') != 'Unterkunft'
        AND si.date IS NOT NULL
        AND si.date != ''
        AND si.deleted_at IS NULL
        AND s.deleted_at IS NULL
      GROUP BY si.trip_id, si.spot_id, si.date;
    `);

    interface SpotScheduleRow {
      id: number;
      date: string;
      end_date: string | null;
      time: string | null;
      end_time: string | null;
      title: string | null;
      note: string | null;
      location: string | null;
      maps_link: string | null;
      auto_created: number | null;
      user_modified: number | null;
      deleted_at: string | null;
      spot_title: string;
      spot_category: string | null;
      spot_maps_link: string | null;
      spot_deleted_at: string | null;
    }

    const spotScheduleRows = db
      .prepare(
        `SELECT si.id, si.date, si.end_date, si.time, si.end_time, si.title, si.note, si.location,
                si.maps_link, si.auto_created, si.user_modified, si.deleted_at,
                s.title AS spot_title, s.category AS spot_category,
                s.maps_link AS spot_maps_link, s.deleted_at AS spot_deleted_at
         FROM schedule_items si
         JOIN spots s ON s.id = si.spot_id
         WHERE si.spot_id IS NOT NULL`
      )
      .all() as SpotScheduleRow[];

    for (const row of spotScheduleRows) {
      if (row.spot_category === 'Unterkunft') {
        continue;
      }

      const hasCustomEndDate = Boolean(row.end_date?.trim() && row.end_date.trim() !== row.date);
      const hasCustomMapsLink =
        Boolean(row.maps_link?.trim()) &&
        row.maps_link!.trim() !== (row.spot_maps_link?.trim() ?? '');
      const hasCustomTitle =
        Boolean(row.title?.trim()) &&
        row.title!.trim().toLowerCase() !== row.spot_title.trim().toLowerCase();
      const hasCustomDetails =
        Boolean(row.user_modified) ||
        Boolean(row.time?.trim()) ||
        Boolean(row.end_time?.trim()) ||
        hasCustomEndDate ||
        hasNonEmptyRichText(row.note) ||
        Boolean(row.location?.trim()) ||
        hasCustomMapsLink ||
        hasCustomTitle;

      if (hasCustomDetails) {
        continue;
      }

      const isActiveLegacyShadow = row.deleted_at == null && row.spot_deleted_at == null;

      if (Boolean(row.auto_created) || isActiveLegacyShadow) {
        deleteScheduleStmt.run(row.id);
      }
    }

    db.exec(`
      INSERT OR IGNORE INTO spot_dates (trip_id, spot_id, date, done)
      SELECT d.trip_id, ds.spot_id, d.date, 1
      FROM diary_spots ds
      JOIN diary_entries d ON d.id = ds.entry_id
      JOIN spots s ON s.id = ds.spot_id
      WHERE d.is_draft = 0
        AND d.deleted_at IS NULL
        AND d.date IS NOT NULL
        AND d.date != ''
        AND COALESCE(s.category, '') != 'Unterkunft'
        AND s.deleted_at IS NULL
        AND s.done = 1;
    `);
  }
});

migrateCalendarLinks800();

// Einmalige Budget-Vereinfachung (#694, gated auf hasTable('budget_allocations')):
// 1. Zielbeträge aus budget_allocations auf budgets.target_amount retten (sofern noch NULL).
// 2. budget_allocations droppen.
// 3. Alt-Standardkategorien auf die 8 Kern-Kategorien konsolidieren (Reise-Etappen mit
//    'Transport' -> 'An- & Abreise'; benutzerdefinierte Custom-Kategorien bleiben unangetastet).
// 4. Verwaiste budget_items (budget_id IS NULL, aktiv wie Papierkorb) einem Budget zuordnen.
if (hasTable('budget_allocations')) {
  const CATEGORY_CONSOLIDATION_MAP: Record<string, string> = {
    'flug & anreise': 'An- & Abreise',
    transport: 'Mobilität vor Ort',
    'mietwagen & roller': 'Mobilität vor Ort',
    'tanken & laden': 'Mobilität vor Ort',
    'maut & vignetten': 'Mobilität vor Ort',
    'parken & stellplatz': 'Mobilität vor Ort',
    'nachtleben & bars': 'Essen & Trinken',
    'aktivitäten & spaß': 'Aktivitäten & Ausflüge',
    'kultur & sehenswürdigkeiten': 'Aktivitäten & Ausflüge',
    'tickets & events': 'Aktivitäten & Ausflüge',
    'natur & nationalparks': 'Aktivitäten & Ausflüge',
    'strand & wasser': 'Aktivitäten & Ausflüge',
    'wellness & entspannung': 'Aktivitäten & Ausflüge',
    'shopping & mode': 'Shopping & Souvenirs',
    souvenirs: 'Shopping & Souvenirs',
    'ausrüstung & outdoor': 'Shopping & Souvenirs',
    'gesundheit & apotheke': 'Sonstiges',
    'kurtaxe & gebühren': 'Sonstiges',
    trinkgelder: 'Sonstiges',
    'sim-karte & internet': 'Sonstiges',
    'versicherungen & schutz': 'Sonstiges',
    'wäsche & reinigung': 'Sonstiges',
  };

  const migrateBudgetSimplification694 = db.transaction(() => {
    // 1. Zielbeträge retten (Standard-0€-Allokationen belassen target_amount bei NULL)
    db.exec(`
      UPDATE budgets
      SET target_amount = (
        SELECT SUM(amount)
        FROM budget_allocations
        WHERE budget_id = budgets.id
      )
      WHERE target_amount IS NULL
        AND COALESCE((SELECT SUM(amount) FROM budget_allocations WHERE budget_id = budgets.id), 0) > 0
    `);

    // 2. budget_allocations droppen
    db.exec('DROP TABLE budget_allocations');

    // 3a. Reise-Etappen (ideas.role IS NOT NULL) mit 'Transport' -> 'An- & Abreise'
    db.exec(`
      UPDATE budget_items
      SET category = 'An- & Abreise'
      WHERE LOWER(TRIM(COALESCE(category, ''))) = 'transport'
        AND (
          id IN (SELECT budget_expense_id FROM ideas WHERE role IS NOT NULL AND budget_expense_id IS NOT NULL)
          OR id IN (
            SELECT el.budget_expense_id
            FROM excursion_legs el
            JOIN ideas i ON i.id = el.idea_id
            WHERE i.role IS NOT NULL AND el.budget_expense_id IS NOT NULL
          )
        )
    `);

    // 3b. Alle übrigen Alt-Standardkategorien auf budget_items konsolidieren
    const updateCategoryStmt = db.prepare(
      "UPDATE budget_items SET category = ? WHERE LOWER(TRIM(COALESCE(category, ''))) = ?"
    );

    for (const [legacyLower, targetCategory] of Object.entries(CATEGORY_CONSOLIDATION_MAP)) {
      updateCategoryStmt.run(targetCategory, legacyLower);
    }

    // 3c. Unveränderte Auto-Zeilen der wegfallenden Standard-Namen in trip_categories bereinigen
    const retiredNames = Object.keys(CATEGORY_CONSOLIDATION_MAP);
    const retiredPlaceholders = retiredNames.map(() => '?').join(',');
    db.prepare(
      `DELETE FROM trip_categories
       WHERE type = 'expense'
         AND LOWER(TRIM(name)) IN (${retiredPlaceholders})
         AND icon IS NULL
         AND emoji IS NULL
         AND color IS NULL
         AND (default_name IS NULL OR LOWER(TRIM(default_name)) = LOWER(TRIM(name)))`
    ).run(...retiredNames);

    // Ziel-Kategorien in trip_categories ergänzen, sofern genutzt und noch nicht vorhanden
    const usedCategories = db
      .prepare(
        `SELECT DISTINCT trip_id, category
         FROM budget_items
         WHERE trip_id IS NOT NULL AND category IS NOT NULL AND TRIM(category) != ''`
      )
      .all() as { trip_id: number; category: string }[];
    const hasTripCategoryStmt = db.prepare(
      `SELECT 1 FROM trip_categories WHERE trip_id = ? AND type = 'expense' AND LOWER(name) = LOWER(?) LIMIT 1`
    );
    const insertTripCategoryStmt = db.prepare(
      `INSERT OR IGNORE INTO trip_categories (trip_id, type, name, default_name, is_hidden)
       VALUES (?, 'expense', ?, ?, 0)`
    );

    for (const row of usedCategories) {
      const standardTarget = findStandardCategory('expense', row.category);

      if (standardTarget && !hasTripCategoryStmt.get(row.trip_id, standardTarget)) {
        insertTripCategoryStmt.run(row.trip_id, standardTarget, standardTarget);
      }
    }

    // 4. Verwaiste budget_items (aktiv wie im Papierkorb) einem Budget zuordnen
    const orphanedItems = db
      .prepare(
        'SELECT id, trip_id, paid_by_user_id FROM budget_items WHERE trip_id IS NOT NULL AND budget_id IS NULL'
      )
      .all() as { id: number; trip_id: number; paid_by_user_id: number | null }[];
    const assignBudgetStmt = db.prepare('UPDATE budget_items SET budget_id = ? WHERE id = ?');

    for (const item of orphanedItems) {
      assignBudgetStmt.run(
        resolveDefaultBudgetForExpense(item.trip_id, item.paid_by_user_id),
        item.id
      );
    }
  });

  migrateBudgetSimplification694();
}

// Nutzer- und urlaubsspezifische Darstellungs- & Filter-Präferenzen für die Spots-Liste (Issue #928)
db.exec(`
  CREATE TABLE IF NOT EXISTS trip_user_preferences (
    trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    spots_view_mode TEXT NOT NULL DEFAULT 'list',
    spots_group_by TEXT NOT NULL DEFAULT 'none',
    spots_sort_mode TEXT NOT NULL DEFAULT 'date',
    spots_category_filter TEXT NOT NULL DEFAULT '[]',
    spots_status_filter TEXT NOT NULL DEFAULT '[]',
    spots_tour_role_filter TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (trip_id, user_id)
  );
`);

// Rollenbasierte Berechtigungen pro Urlaub & Einladungs-Links (Issue #1026, Phase 1 von #619):
// Bestehende Mitglieder bestehender Urlaube werden einmalig (gated auf fehlende Spalte `role`)
// auf 'admin' gesetzt, damit bestehende Urlaube nahtlos weiterverwaltet werden können.
const hadTripMembersRoleColumn = hasColumn('trip_members', 'role');
ensureColumn('trip_members', 'role', "TEXT NOT NULL DEFAULT 'member'");

if (!hadTripMembersRoleColumn) {
  db.exec("UPDATE trip_members SET role = 'admin'");
}

db.exec(`
  CREATE TABLE IF NOT EXISTS trip_invite_links (
    id INTEGER PRIMARY KEY,
    trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('member', 'guest')),
    token TEXT NOT NULL UNIQUE,
    enabled INTEGER NOT NULL DEFAULT 0,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(trip_id, role)
  );
  CREATE INDEX IF NOT EXISTS idx_trip_invite_links_token ON trip_invite_links (token);
`);

// Granulare Gast-Sichtbarkeit (Issue #1027, Phase 2 von #619):
// Privacy-by-Default (Opt-in): bestehende und neue Urlaube sowie Einträge starten mit 0.
// location_tracks.visibility bleibt standardmäßig 'private' und akzeptiert zusätzlich 'guests'.
ensureColumn('trips', 'default_guest_visible', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('diary_entries', 'guest_visible', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('spots', 'guest_visible', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('ideas', 'guest_visible', 'INTEGER NOT NULL DEFAULT 0');

// Zeitzonenbewusstes Erinnerungs-Subsystem (Issue #794 / #1029):
// 1. user_reminder_settings: globale Nutzer-Einstellungen (Zeitzone, Tages-Briefing-Uhrzeit,
//    Uhrzeit-Vorläufe, Abreise-/Pack-/Einkaufs-/Wetter-Parameter).
// 2. user_reminder_channels: Kanal-Matrix (In-App, Push, E-Mail) pro Erinnerungs-Kategorie.
// 3. user_reminders: kombiniertes Idempotenz-/Dedup-Log + sichtbare In-App-Glocken-Einträge.
const hadUserReminderChannelsTable = hasTable('user_reminder_channels');
const hadUserRemindersTable = hasTable('user_reminders');

db.exec(`
  CREATE TABLE IF NOT EXISTS user_reminder_settings (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    timezone TEXT NOT NULL DEFAULT 'Europe/Berlin',
    daily_time TEXT NOT NULL DEFAULT '08:30',
    timed_event_offsets_json TEXT NOT NULL DEFAULT '[60]',
    departure_days_json TEXT NOT NULL DEFAULT '[14,7,2,1]',
    packing_mode TEXT NOT NULL DEFAULT 'smart',
    packing_days_json TEXT NOT NULL DEFAULT '[5,1]',
    shopping_mode TEXT NOT NULL DEFAULT 'smart',
    shopping_days_json TEXT NOT NULL DEFAULT '[4,1]',
    weather_lead_days INTEGER NOT NULL DEFAULT 7,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS user_reminder_channels (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category TEXT NOT NULL,
    in_app INTEGER NOT NULL DEFAULT 1,
    push INTEGER NOT NULL DEFAULT 1,
    email INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, category)
  );

  CREATE TABLE IF NOT EXISTS user_reminders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    dedup_key TEXT NOT NULL,
    kind TEXT NOT NULL,
    domain TEXT NOT NULL,
    entity_id INTEGER,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    target_url TEXT,
    in_app_visible INTEGER NOT NULL DEFAULT 1,
    read_at TEXT,
    created_at TEXT NOT NULL,
    UNIQUE(user_id, trip_id, dedup_key)
  );

  CREATE INDEX IF NOT EXISTS idx_user_reminders_inbox
    ON user_reminders (user_id, trip_id, in_app_visible, created_at DESC);

  CREATE TABLE IF NOT EXISTS trip_weather_forecast_baselines (
    trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    weathercode INTEGER,
    temp_max REAL,
    temp_min REAL,
    precipitation_probability REAL,
    alerted_types_json TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT NOT NULL,
    PRIMARY KEY (trip_id, date)
  );

  CREATE TABLE IF NOT EXISTS user_entity_reminders (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    domain TEXT NOT NULL,
    entity_id INTEGER NOT NULL,
    reminders_json TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (user_id, domain, entity_id)
  );

  CREATE INDEX IF NOT EXISTS idx_user_entity_reminders_trip_user
    ON user_entity_reminders (trip_id, user_id);
`);

// Einmaliger Backfill für 'departure' aus den bisherigen Push-/E-Mail-Präferenzen (#1029)
if (!hadUserReminderChannelsTable) {
  db.exec(`
    INSERT OR IGNORE INTO user_reminder_channels (user_id, category, in_app, push, email)
    SELECT
      u.id,
      'departure',
      1,
      COALESCE(pp.enabled, 1),
      COALESCE(ep.enabled, 0)
    FROM users u
    LEFT JOIN push_preferences pp ON pp.user_id = u.id AND pp.domain = 'departure'
    LEFT JOIN email_preferences ep ON ep.user_id = u.id AND ep.domain = 'departure'
    WHERE pp.user_id IS NOT NULL OR ep.user_id IS NOT NULL;
  `);
}

// Einmaliger Backfill bereits gesendeter Abreise-Erinnerungen als unsichtbare Dedup-Zeilen,
// damit beim Rollout kein Doppel-Push für bereits verschickte Schwellwerte entsteht (#1029).
if (!hadUserRemindersTable && hasColumn('trips', 'start_date')) {
  db.exec(`
    INSERT OR IGNORE INTO user_reminders (
      user_id, trip_id, dedup_key, kind, domain, entity_id,
      title, body, target_url, in_app_visible, read_at, created_at
    )
    SELECT
      tm.user_id,
      td.trip_id,
      'departure:' || COALESCE(t.start_date, '') || ':' || td.threshold_days,
      'departure_dedup',
      'departure',
      td.trip_id,
      '',
      '',
      '/trip/' || td.trip_id,
      0,
      td.sent_at,
      td.sent_at
    FROM trip_departure_reminders_sent td
    JOIN trips t ON t.id = td.trip_id
    JOIN trip_members tm ON tm.trip_id = td.trip_id
    JOIN users u ON u.id = tm.user_id;
  `);
}

export function purgeOldReminders(maxAgeDays = 30) {
  const cutoff = new Date(Date.now() - maxAgeDays * 24 * 60 * 60 * 1000).toISOString();
  db.prepare('DELETE FROM user_reminders WHERE created_at < ?').run(cutoff);
}

purgeOldReminders();

// Einmaliger Backfill für das Foto-Album (Issue #1054):
// Übernimmt bestehende Tagebuch-Bilder (diary_entries.images) und Bild-Anhänge aus
// Spots, Terminen, Notizen und Touren in trip_photos + trip_photo_links.
// PDFs, Budget-Belege, excursion_legs, gelöschte Objekte und image_url-Cover werden bewusst ausgeschlossen.
const PHOTO_BACKFILL_MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

function sanitizeBackfillFilename(raw: string): string | null {
  if (
    !raw ||
    raw.includes('/') ||
    raw.includes('\\') ||
    raw.includes('..') ||
    raw.startsWith('.')
  ) {
    return null;
  }

  const base = path.basename(raw);
  return base === raw ? base : null;
}

function readPhotoFileMetaForBackfill(filename: string, mimeType: string) {
  const fullPath = path.join(uploadsDir, filename);

  if (!fs.existsSync(fullPath)) {
    return {
      sizeBytes: 0,
      sha256: null as string | null,
      width: null as number | null,
      height: null as number | null,
      takenAt: null as string | null,
      lat: null as number | null,
      lng: null as number | null,
      altitude: null as number | null,
    };
  }

  try {
    const buffer = fs.readFileSync(fullPath);
    const dims = extractImageDimensions(buffer, mimeType);
    const exif = mimeType === 'image/jpeg' ? extractJpegExif(buffer) : {};

    return {
      sizeBytes: buffer.byteLength,
      sha256: computeSha256(buffer),
      width: dims?.width ?? exif.width ?? null,
      height: dims?.height ?? exif.height ?? null,
      takenAt: exif.takenAt ?? null,
      lat: exif.lat ?? null,
      lng: exif.lng ?? null,
      altitude: exif.altitude ?? null,
    };
  } catch {
    return {
      sizeBytes: 0,
      sha256: null as string | null,
      width: null as number | null,
      height: null as number | null,
      takenAt: null as string | null,
      lat: null as number | null,
      lng: null as number | null,
      altitude: null as number | null,
    };
  }
}

if (!hadTripPhotosTable) {
  try {
    const extractDiaryBackfillUrl = (item: unknown): string | null => {
      if (typeof item === 'string') {
        return item;
      }

      if (typeof item === 'object' && item !== null) {
        const rawUrl = (item as { url?: unknown }).url;
        return typeof rawUrl === 'string' ? rawUrl : null;
      }

      return null;
    };

    const extractDiaryBackfillOriginalName = (item: unknown, fallback: string): string => {
      if (typeof item !== 'object' || item === null) {
        return fallback;
      }

      const rawName = (item as { original_name?: unknown }).original_name;
      return typeof rawName === 'string' && rawName.trim() ? rawName.trim() : fallback;
    };

    const isDiaryBackfillItemGuestAllowed = (item: unknown): boolean => {
      if (typeof item === 'string') {
        return true;
      }

      return (
        typeof item === 'object' &&
        item !== null &&
        (item as { guest_visible?: unknown }).guest_visible !== false
      );
    };

    const backfillTripPhotos = db.transaction(() => {
      const now = new Date().toISOString();
      const findPhotoStmt = db.prepare(
        'SELECT id, guest_visible FROM trip_photos WHERE trip_id = ? AND filename = ? LIMIT 1'
      );
      const insertPhotoStmt = db.prepare(
        `INSERT INTO trip_photos (
          trip_id, filename, original_name, mime_type, size_bytes, sha256,
          width, height, taken_at, taken_at_manual, lat, lng, altitude,
          source_type, guest_visible, uploaded_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?)`
      );
      const makeGuestVisibleStmt = db.prepare(
        'UPDATE trip_photos SET guest_visible = 1 WHERE id = ? AND guest_visible = 0'
      );
      const insertLinkStmt = db.prepare(
        'INSERT OR IGNORE INTO trip_photo_links (photo_id, domain, entity_id, created_at) VALUES (?, ?, ?, ?)'
      );
      const insertDownloadStmt = db.prepare(
        'INSERT OR IGNORE INTO trip_photo_downloads (photo_id, user_id, downloaded_at) VALUES (?, ?, ?)'
      );
      const insertUploadStmt = db.prepare(
        'INSERT OR IGNORE INTO uploads (filename, trip_id, uploaded_by, created_at) VALUES (?, ?, ?, ?)'
      );
      const userExistsStmt = db.prepare('SELECT 1 FROM users WHERE id = ?');

      const validUserId = (id: number | null | undefined): number | null => {
        if (id == null) {
          return null;
        }

        return userExistsStmt.get(id) ? id : null;
      };

      const backfillDiaryEntryPhotos = () => {
        // A. Tagebuch-Bilder (diary_entries.images)
        const diaryRows = db
          .prepare(
            `SELECT d.id, d.trip_id, d.author_id, d.images, d.created_at, d.is_draft, d.guest_visible
             FROM diary_entries d
             JOIN trips t ON d.trip_id = t.id
             WHERE d.deleted_at IS NULL AND d.images IS NOT NULL AND d.images != ''`
          )
          .all() as {
          id: number;
          trip_id: number;
          author_id: number | null;
          images: string;
          created_at: string | null;
          is_draft: number;
          guest_visible: number;
        }[];

        for (const entry of diaryRows) {
          let parsed: unknown;

          try {
            parsed = JSON.parse(entry.images);
          } catch {
            continue;
          }

          if (!Array.isArray(parsed)) {
            continue;
          }

          for (const item of parsed) {
            const url = extractDiaryBackfillUrl(item);

            if (!url || !url.startsWith('/api/uploads/')) {
              continue;
            }

            const filename = sanitizeBackfillFilename(url.slice('/api/uploads/'.length));

            if (!filename) {
              continue;
            }

            const mimeType = PHOTO_BACKFILL_MIME_BY_EXT[path.extname(filename).toLowerCase()];

            if (!mimeType) {
              continue;
            }

            const shouldBeGuestVisible =
              entry.guest_visible === 1 && !entry.is_draft && isDiaryBackfillItemGuestAllowed(item)
                ? 1
                : 0;
            const originalName = extractDiaryBackfillOriginalName(item, filename);
            const uploadedBy = validUserId(entry.author_id);
            const createdAt = entry.created_at || now;

            let existing = findPhotoStmt.get(entry.trip_id, filename) as
              { id: number; guest_visible: number } | undefined;

            if (!existing) {
              const meta = readPhotoFileMetaForBackfill(filename, mimeType);
              const result = insertPhotoStmt.run(
                entry.trip_id,
                filename,
                originalName,
                mimeType,
                meta.sizeBytes,
                meta.sha256,
                meta.width,
                meta.height,
                meta.takenAt,
                meta.lat,
                meta.lng,
                meta.altitude,
                'diary',
                shouldBeGuestVisible,
                uploadedBy,
                createdAt
              );
              existing = {
                id: Number(result.lastInsertRowid),
                guest_visible: shouldBeGuestVisible,
              };

              if (uploadedBy != null) {
                insertDownloadStmt.run(existing.id, uploadedBy, createdAt);
              }

              insertUploadStmt.run(filename, entry.trip_id, uploadedBy, createdAt);
            } else if (shouldBeGuestVisible && existing.guest_visible === 0) {
              makeGuestVisibleStmt.run(existing.id);
            }

            insertLinkStmt.run(existing.id, 'diary', entry.id, createdAt);
          }
        }
      };

      const backfillAttachmentPhotos = () => {
        // B. Bild-Anhänge aus Spots, Terminen, Notizen und Touren
        const attachmentTableByDomain: Record<string, string> = {
          spots: 'spots',
          schedule: 'schedule_items',
          notes: 'notes',
          ideas: 'ideas',
        };

        const attachmentRows = db
          .prepare(
            `SELECT a.id, a.trip_id, a.domain, a.entity_id, a.filename, a.original_name,
                    a.mime_type, a.size_bytes, a.uploaded_by, a.created_at
             FROM attachments a
             JOIN trips t ON a.trip_id = t.id
             WHERE a.domain IN ('spots', 'schedule', 'notes', 'ideas')
               AND a.mime_type LIKE 'image/%'`
          )
          .all() as {
          id: number;
          trip_id: number;
          domain: string;
          entity_id: number;
          filename: string;
          original_name: string;
          mime_type: string;
          size_bytes: number;
          uploaded_by: number | null;
          created_at: string | null;
        }[];

        const parentExistsStmts = Object.fromEntries(
          Object.entries(attachmentTableByDomain).map(([domain, table]) => [
            domain,
            db.prepare(`SELECT 1 FROM ${table} WHERE id = ? AND deleted_at IS NULL LIMIT 1`),
          ])
        );

        for (const att of attachmentRows) {
          if (!parentExistsStmts[att.domain]?.get(att.entity_id)) {
            continue;
          }

          const filename = sanitizeBackfillFilename(att.filename);

          if (!filename) {
            continue;
          }

          const uploadedBy = validUserId(att.uploaded_by);
          const createdAt = att.created_at || now;
          let existing = findPhotoStmt.get(att.trip_id, filename) as
            { id: number; guest_visible: number } | undefined;

          if (!existing) {
            const meta = readPhotoFileMetaForBackfill(filename, att.mime_type);
            const result = insertPhotoStmt.run(
              att.trip_id,
              filename,
              att.original_name || filename,
              att.mime_type,
              meta.sizeBytes || att.size_bytes || 0,
              meta.sha256,
              meta.width,
              meta.height,
              meta.takenAt,
              meta.lat,
              meta.lng,
              meta.altitude,
              att.domain,
              0,
              uploadedBy,
              createdAt
            );
            existing = { id: Number(result.lastInsertRowid), guest_visible: 0 };

            if (uploadedBy != null) {
              insertDownloadStmt.run(existing.id, uploadedBy, createdAt);
            }

            insertUploadStmt.run(filename, att.trip_id, uploadedBy, createdAt);
          }

          insertLinkStmt.run(existing.id, att.domain, att.entity_id, createdAt);
        }
      };

      backfillDiaryEntryPhotos();
      backfillAttachmentPhotos();
    });

    backfillTripPhotos();
  } catch {
    // Fehler beim einmaligen Backfill auf sehr alten Teil-Schemas tolerieren
  }
}

/**
 * Leert alle Anwendungs-Tabellen in der Datenbank und setzt Auto-Inkrement-Sequenzen zurück.
 * Optional werden auch hochgeladene Dateien bereinigt.
 */
export function clearDatabase(
  database: Database.Database = db,
  options: { clearUploads?: boolean } = {}
): void {
  database.pragma('foreign_keys = OFF');
  const tables = database
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
    .all() as { name: string }[];

  const clearAll = database.transaction(() => {
    for (const { name } of tables) {
      database.prepare(`DELETE FROM "${name}"`).run();
    }

    const hasSeq = database
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'sqlite_sequence'")
      .get();

    if (hasSeq) {
      database.prepare('DELETE FROM sqlite_sequence').run();
    }
  });
  clearAll();
  database.pragma('foreign_keys = ON');

  if (options.clearUploads && fs.existsSync(uploadsDir)) {
    for (const file of fs.readdirSync(uploadsDir)) {
      if (file !== '.gitkeep') {
        try {
          fs.unlinkSync(path.join(uploadsDir, file));
        } catch {
          // Datei bereits gelöscht oder nicht beschreibbar – kein Fehlerfall.
        }
      }
    }
  }
}
