import '../loadEnv.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcrypt';
import { uploadsDir } from '../uploads.js';
import { computeSha256, extractImageDimensions } from '../utils/exif.js';
import { clearDatabase, db, ensureDefaultSharedBudget } from './index.js';

// Demo-Seed für Sandbox-/Dev-Umgebungen: legt 3 Nutzer:innen an (eine Hauptperson + zwei
// Mitreisende) sowie einen kompletten Beispiel-Urlaub mit Daten in allen Bereichen, damit eine frische
// Instanz sofort "voll" aussieht und sich Änderungen ohne manuelles Anlegen von Trip/Unterkunft/Budget
// etc. testen lassen. Läuft NIE auf dem Produktions-Pi (siehe deploy.sh/README) – nur lokal/in
// Sandboxes. Bricht ab, statt Duplikate anzulegen, falls schon ein Urlaub existiert (es sei denn,
// --force wird übergeben, wodurch die bestehende Datenbank vorab bereinigt wird).
const isForced = process.argv.includes('--force') || process.env.FORCE === '1';
const existingTrip = db.prepare('SELECT id FROM trips LIMIT 1').get();

if (existingTrip && !isForced) {
  console.log(
    'Demo-Seed übersprungen: es existiert bereits mindestens ein Urlaub. (Nutze --force zum Überschreiben)'
  );
  process.exit(0);
}

if (isForced) {
  if (process.env.NODE_ENV === 'production' && !process.env.ALLOW_PROD_DB_CLEAR) {
    console.error('Fehler: Datenbank leeren ist in der Produktionsumgebung gesperrt.');
    process.exit(1);
  }

  console.log('Force-Flag erkannt: Bereinige bestehende Datenbank vor dem Demo-Seed...');
  clearDatabase(db, { clearUploads: true });
}

function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

function fmt(date: Date): string {
  return date.toISOString().slice(0, 10);
}

const users = [
  {
    username: process.env.SEED_USER1 ?? 'Mia',
    password: process.env.SEED_PASS1 ?? 'changeme1',
    avatar: process.env.SEED_AVATAR1 ?? '🦊',
  },
  {
    username: process.env.SEED_USER2 ?? 'Amari',
    password: process.env.SEED_PASS2 ?? 'changeme2',
    avatar: process.env.SEED_AVATAR2 ?? '🐼',
  },
  {
    username: process.env.SEED_USER3 ?? 'Alex',
    password: process.env.SEED_PASS3 ?? 'changeme3',
    avatar: process.env.SEED_AVATAR3 ?? '🐱',
  },
];

const insertUser = db.prepare(
  'INSERT OR IGNORE INTO users (username, password_hash, avatar, is_admin, must_change_password) VALUES (?, ?, ?, ?, ?)'
);

for (let i = 0; i < users.length; i++) {
  const user = users[i];
  insertUser.run(
    user.username,
    bcrypt.hashSync(user.password, 10),
    user.avatar,
    i === 0 ? 1 : 0,
    0
  );
  // NULL übernimmt automatisch die aktuellen Frontend-Defaults (stores/iconStyle.ts),
  // sodass Demo-Accounts nicht hinter Default-Änderungen zurückbleiben.
  db.prepare('UPDATE users SET icon_settings = NULL WHERE username = ?').run(user.username);
}

const [user1, user2, user3] = users.map(
  (user) =>
    db.prepare('SELECT id FROM users WHERE username = ?').get(user.username) as { id: number }
);

const isScreenshotMode =
  process.env.SCREENSHOT_MODE === '1' || process.env.STATIC_DEMO_DATES === '1';

const today = isScreenshotMode ? new Date('2026-08-07T10:00:00.000Z') : new Date();
const startDate = isScreenshotMode ? new Date('2026-08-14T00:00:00.000Z') : addDays(today, 14);
const endDate = isScreenshotMode ? new Date('2026-08-23T00:00:00.000Z') : addDays(today, 24);
const LISBON = { lat: 38.7223, lng: -9.1393 };

const tripResult = db
  .prepare(
    `INSERT INTO trips (name, destination, start_date, end_date, maps_link, lat, lng, image_url)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  )
  .run(
    'Sommerurlaub Lissabon',
    'Lissabon, Portugal',
    fmt(startDate),
    fmt(endDate),
    null,
    LISBON.lat,
    LISBON.lng,
    '/demo/lissabon.jpg'
  );
const tripId = tripResult.lastInsertRowid as number;

// Ohne diese Zeilen wäre der Demo-Urlaub für beide Seed-Nutzer:innen unsichtbar (siehe
// trip_members-Mitgliedschaftskonzept in tripAccess.ts) – normalerweise legt die POST /trips-Route
// das für den anlegenden Account automatisch an, dieses Skript umgeht die Route aber per Direkt-SQL.
const insertMembership = db.prepare(
  "INSERT OR IGNORE INTO trip_members (trip_id, user_id, role, created_at) VALUES (?, ?, 'admin', ?)"
);
const membershipNow = isScreenshotMode ? '2026-08-01T10:00:00.000Z' : new Date().toISOString();
const allUsers = db.prepare('SELECT id FROM users').all() as { id: number }[];

for (const user of allUsers) {
  insertMembership.run(tripId, user.id, membershipNow);
}

if (isScreenshotMode) {
  // Zusätzliche Urlaube für den Trip-Switcher anlegen (nur angelegt, ohne Datenballast)
  const extraTrip1 = db
    .prepare(
      `INSERT INTO trips (name, destination, start_date, end_date, maps_link, lat, lng, image_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      'Alpenüberquerung E5',
      'Oberstdorf – Meran',
      '2026-09-05',
      '2026-09-13',
      null,
      47.408,
      10.279,
      null
    ).lastInsertRowid as number;

  const extraTrip2 = db
    .prepare(
      `INSERT INTO trips (name, destination, start_date, end_date, maps_link, lat, lng, image_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      'Wochenende in Amsterdam',
      'Amsterdam, Niederlande',
      '2026-10-02',
      '2026-10-04',
      null,
      52.3676,
      4.9041,
      null
    ).lastInsertRowid as number;

  for (const user of allUsers) {
    insertMembership.run(extraTrip1, user.id, membershipNow);
    insertMembership.run(extraTrip2, user.id, membershipNow);
  }
}

// --- Budget: Zielbetrag des automatisch angelegten "Gemeinsamen Budgets" setzen ---
const sharedBudgetId = ensureDefaultSharedBudget(tripId);
db.prepare('UPDATE budgets SET target_amount = ? WHERE id = ?').run(1730, sharedBudgetId);

const insertExpense = db.prepare(
  `INSERT INTO budget_items (trip_id, title, category, amount, paid_by_user_id, date, note, budget_id)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
);

// --- Unterkunft (inkl. automatisch verknüpfter Budget-Ausgabe, analog spots.ts's planBudgetExpense)
// – seit der Verschmelzung von Unterkunft in Spots (siehe Migrationskommentar in db/index.ts) ein
// ganz normaler Spot der Kategorie "Unterkunft" statt einer eigenen Tabelle. ---
const accommodationAmount = 540;
const accommodationExpenseId = insertExpense.run(
  tripId,
  'Hotel Alfama',
  'Unterkunft',
  accommodationAmount,
  user1.id,
  fmt(startDate),
  'Automatisch aus Unterkunft-Eintrag',
  sharedBudgetId
).lastInsertRowid as number;

const hotelAlfamaResult = db
  .prepare(
    `INSERT INTO spots
    (trip_id, title, image_url, category, note, maps_link, lat, lng, address, start_date, end_date,
     checkin, checkout, contact, amount, paid_by_user_id, budget_expense_id)
   VALUES (?, ?, ?, 'Unterkunft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
  .run(
    tripId,
    'Hotel Alfama',
    '/demo/spot-hotel-alfama.jpg',
    'Zentrale Lage im Altstadtviertel Alfama, Klimaanlage vorhanden.',
    'https://maps.google.com/?q=Alfama+Lissabon',
    38.72,
    -9.12,
    'Rua dos Caminhos de Ferro 40, 1100-105 Lisboa',
    fmt(startDate),
    fmt(endDate),
    '15:00',
    '11:00',
    'reservas@hotelalfama.example',
    accommodationAmount,
    user1.id,
    accommodationExpenseId
  );
const hotelSpotId = hotelAlfamaResult.lastInsertRowid as number;

// --- Weitere Budget-Ausgaben (manuell, ohne Verknüpfung) ---
insertExpense.run(
  tripId,
  'Abendessen Time Out Market',
  'Essen & Trinken',
  42.5,
  user1.id,
  fmt(addDays(startDate, 1)),
  null,
  sharedBudgetId
);
insertExpense.run(
  tripId,
  'Tickets Torre de Belém',
  'Aktivitäten & Ausflüge',
  12,
  user2.id,
  fmt(addDays(startDate, 2)),
  null,
  sharedBudgetId
);
insertExpense.run(
  tripId,
  'Azulejo-Kacheln als Souvenir',
  'Shopping & Souvenirs',
  24.9,
  user1.id,
  fmt(addDays(startDate, 3)),
  null,
  sharedBudgetId
);
insertExpense.run(
  tripId,
  'Kaffee & Pastéis de Nata',
  'Essen & Trinken',
  16.5,
  user3.id,
  fmt(addDays(startDate, 2)),
  null,
  sharedBudgetId
);

// --- Überweisung (Schulden begleichen) ---
db.prepare(
  'INSERT INTO budget_transfers (trip_id, from_user_id, to_user_id, amount, date, note) VALUES (?, ?, ?, ?, ?, ?)'
).run(tripId, user2.id, user1.id, 120, fmt(addDays(startDate, 4)), 'Teilausgleich für Hotel');
db.prepare(
  'INSERT INTO budget_transfers (trip_id, from_user_id, to_user_id, amount, date, note) VALUES (?, ?, ?, ?, ?, ?)'
).run(tripId, user3.id, user1.id, 80, fmt(addDays(startDate, 4)), 'Anzahlung für Unterkunft');

// --- Ablauf/Kalender ---
const insertSchedule = db.prepare(
  `INSERT INTO schedule_items (trip_id, date, end_date, time, title, note, location, category)
   VALUES (?, ?, ?, ?, ?, ?, ?, 'other')`
);
insertSchedule.run(
  tripId,
  fmt(addDays(startDate, 1)),
  null,
  '19:30',
  'Abendessen im Time Out Market',
  'Tisch für 2 reservieren',
  'Time Out Market, Lissabon'
);
insertSchedule.run(
  tripId,
  fmt(addDays(startDate, 2)),
  null,
  '10:00',
  'Torre de Belém besichtigen',
  null,
  'Torre de Belém'
);
insertSchedule.run(
  tripId,
  fmt(addDays(startDate, 5)),
  null,
  '09:00',
  'Tagesausflug nach Sintra',
  'Zug ab Rossio-Bahnhof',
  'Sintra'
);

// --- Packliste (pro Nutzer + gemeinsam) ---
// packed_count/laid_out_count statt des alten booleschen "checked" (per Migration in db/index.ts
// entfernt) - bei "gepackt" beide auf quantity (Default 1) setzen, sonst beide 0.
const insertPacking = db.prepare(
  'INSERT INTO packing_items (trip_id, category, label, owner_id, packed_count, laid_out_count) VALUES (?, ?, ?, ?, ?, ?)'
);
insertPacking.run(tripId, 'Kleidung', 'Badehose', user1.id, 0, 0);
insertPacking.run(tripId, 'Kleidung', 'Sommerkleid', user2.id, 0, 0);
insertPacking.run(tripId, 'Kleidung', 'Sonnenhut', user3.id, 0, 0);
insertPacking.run(tripId, 'Elektronik', 'Reiseadapter', null, 1, 1);
insertPacking.run(tripId, 'Elektronik', 'Powerbank', null, 0, 0);
insertPacking.run(tripId, 'Dokumente', 'Reisepass', user1.id, 0, 0);
insertPacking.run(tripId, 'Dokumente', 'Reisepass', user2.id, 0, 0);
insertPacking.run(tripId, 'Dokumente', 'Reisepass', user3.id, 0, 0);

// --- Einkaufsliste ---
const insertShopping = db.prepare(
  'INSERT INTO shopping_items (trip_id, label, assigned_to_user_id, checked, link, note, shop, period) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
);
insertShopping.run(tripId, 'Sonnencreme', user2.id, 0, null, null, 'dm', 'before');
insertShopping.run(tripId, 'Reiseführer Lissabon', user1.id, 1, null, null, null, 'before');
insertShopping.run(tripId, 'Snacks für die Reise', user3.id, 0, null, null, null, 'before');
insertShopping.run(tripId, 'Postkarten', null, 0, null, null, null, 'during');

// --- ToDo-Liste ---
const insertTodo = db.prepare(
  `INSERT INTO todo_items (trip_id, title, assigned_to_user_id, due_date, period, priority, note, done)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
);
insertTodo.run(
  tripId,
  'Reisepässe auf Gültigkeit prüfen',
  user1.id,
  fmt(addDays(startDate, -7)),
  'before',
  'high',
  'Muss mind. 6 Monate über das Rückreisedatum hinaus gültig sein',
  1
);
insertTodo.run(
  tripId,
  'Auslandskrankenversicherung abschließen',
  user2.id,
  fmt(addDays(startDate, -5)),
  'before',
  'medium',
  'Versicherungsschein als PDF unter Dokumente hinterlegen',
  1
);
insertTodo.run(
  tripId,
  'Online-Check-in für Hinflug durchführen',
  user1.id,
  fmt(addDays(startDate, -1)),
  'before',
  'high',
  'Öffnet 24 Stunden vor Abflug auf der Airline-Website',
  0
);
insertTodo.run(
  tripId,
  'Pflanzen gießen & Nachbarn Schlüssel geben',
  user2.id,
  fmt(addDays(startDate, -1)),
  'before',
  'high',
  'Blumen auf dem Balkon gießen und Briefkasten leeren',
  0
);
insertTodo.run(
  tripId,
  'Viva-Viagem-Karten an Metrostation aufladen',
  user3.id,
  fmt(addDays(startDate, 1)),
  'during',
  'medium',
  'Am Fahrkartenautomaten am Flughafen oder Rossio-Bahnhof',
  0
);
insertTodo.run(
  tripId,
  'Tickets für Mosteiro dos Jerónimos vorab buchen',
  user1.id,
  fmt(addDays(startDate, 2)),
  'during',
  'medium',
  'Zeitfenster-Tickets sichern, um langes Anstehen zu vermeiden',
  0
);
insertTodo.run(
  tripId,
  'Pastéis de Belém frisch für die Familie besorgen',
  user2.id,
  fmt(addDays(endDate, -1)),
  'during',
  'low',
  'Am Abreisetag frisch in der Antiga Confeitaria de Belém holen',
  0
);

// --- Ausflugsideen & Spots (Karte) ---
const insertSpot = db.prepare(
  `INSERT INTO spots (trip_id, title, image_url, category, note, maps_link, lat, lng, address, created_by)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
);

const santaLuziaLat = 38.713;
const santaLuziaLng = -9.127;
const santaLuziaSpotId = insertSpot.run(
  tripId,
  'Miradouro de Santa Luzia',
  '/demo/spot-santa-luzia.jpg',
  'Aussichtspunkt',
  'Wunderschöner Panoramablick über die roten Ziegeldächer der Alfama bis zum Tejo.',
  null,
  santaLuziaLat,
  santaLuziaLng,
  'Largo Santa Luzia, 1100-487 Lisboa',
  user2.id
).lastInsertRowid as number;

const casteloLat = 38.718;
const casteloLng = -9.138;
const casteloSpotId = insertSpot.run(
  tripId,
  'Castelo de São Jorge',
  '/demo/spot-castelo-de-sao-jorge.jpg',
  'Sehenswürdigkeit',
  'Maurische Festung aus dem 11. Jahrhundert mit weitem Blick über ganz Lissabon.',
  null,
  casteloLat,
  casteloLng,
  'Rua de Santa Cruz do Castelo, 1100-129 Lisboa',
  user1.id
).lastInsertRowid as number;

const comercioLat = 38.7055;
const comercioLng = -9.133;
const comercioSpotId = insertSpot.run(
  tripId,
  'Praça do Comércio',
  '/demo/spot-praca-do-comercio.jpg',
  'Sehenswürdigkeit',
  'Historischer Hauptplatz direkt am Flussufer mit Triumphbogen.',
  null,
  comercioLat,
  comercioLng,
  'Praça do Comércio, 1100-148 Lisboa',
  user1.id
).lastInsertRowid as number;

const marketLat = 38.7069;
const marketLng = -9.1459;
const marketSpotId = insertSpot.run(
  tripId,
  'Time Out Market',
  '/demo/spot-time-out-market.jpg',
  'Restaurant',
  'Große Markthalle mit vielen Ständen bekannter Lissabonner Restaurants.',
  null,
  marketLat,
  marketLng,
  'Av. 24 de Julho 49, 1200-479 Lisboa',
  user2.id
).lastInsertRowid as number;

const belemLat = 38.6916;
const belemLng = -9.2159;
const belemSpotId = insertSpot.run(
  tripId,
  'Torre de Belém',
  '/demo/spot-torre-de-belem.jpg',
  'Sehenswürdigkeit',
  'Ikonischer Wehrturm direkt am Tejo.',
  null,
  belemLat,
  belemLng,
  'Av. Brasília, 1400-038 Lisboa',
  user1.id
).lastInsertRowid as number;

db.prepare('INSERT INTO spot_likes (spot_id, user_id, created_at) VALUES (?, ?, ?)').run(
  santaLuziaSpotId,
  user1.id,
  isScreenshotMode ? '2026-08-06T12:00:00.000Z' : new Date().toISOString()
);
db.prepare('INSERT INTO spot_likes (spot_id, user_id, created_at) VALUES (?, ?, ?)').run(
  belemSpotId,
  user2.id,
  isScreenshotMode ? '2026-08-06T12:30:00.000Z' : new Date().toISOString()
);
db.prepare('INSERT INTO spot_likes (spot_id, user_id, created_at) VALUES (?, ?, ?)').run(
  casteloSpotId,
  user3.id,
  isScreenshotMode ? '2026-08-06T13:00:00.000Z' : new Date().toISOString()
);
db.prepare(
  'INSERT INTO spot_comments (spot_id, author_id, content, created_at) VALUES (?, ?, ?, ?)'
).run(
  belemSpotId,
  user2.id,
  'Unbedingt früh morgens hin, bevor die Reisebusse kommen!',
  isScreenshotMode ? '2026-08-06T14:15:00.000Z' : new Date().toISOString()
);
db.prepare(
  'INSERT INTO spot_comments (spot_id, author_id, content, created_at) VALUES (?, ?, ?, ?)'
).run(
  casteloSpotId,
  user3.id,
  'Der Ausblick über die Stadt soll bei Sonnenuntergang fantastisch sein!',
  isScreenshotMode ? '2026-08-06T14:45:00.000Z' : new Date().toISOString()
);

// --- Reise/Transport: Hin- und Rückflug (#176: Touren mit gesetzter role statt einer eigenen
// travel_items-Tabelle - Von/Nach sind ganz normale Spots, genau wie bei einer Unterkunft) ---
const insertHomeSpot = db.prepare(
  'INSERT INTO spots (trip_id, title, category, is_home) VALUES (?, ?, ?, 1)'
);
const berlinSpotId = insertHomeSpot.run(tripId, 'Berlin (BER)', 'Flughafen')
  .lastInsertRowid as number;
// Eigene Koordinaten statt LISBON (Altstadt-Zentrum) - sonst läge der Flughafen-Pin praktisch
// deckungsgleich auf dem "Hotel Alfama"-Pin (LISBON.lat/lng + kleinem Offset). Bewusst nur wenige
// hundert Meter versetzt statt der echten ~7km zum tatsächlichen Flughafen Lissabon: ein Punkt so
// weit außerhalb der übrigen Spots (Belém/Market, siehe belemLat/marketLat oben) zwingt
// TripMap.vue's Default-fitBounds zu einem so starken Zoom-Out, dass die übrigen, eng
// beieinanderliegenden Spot-Pins auf kleinen Viewports (Mobil) sichtbar überlappen (e2e:
// map-focus-covered-drawer.spec.ts).
const LISBON_AIRPORT = { lat: 38.735, lng: -9.13 };
const lisbonAirportSpotId = insertSpot.run(
  tripId,
  'Lissabon (LIS)',
  null,
  'Flughafen',
  null,
  null,
  LISBON_AIRPORT.lat,
  LISBON_AIRPORT.lng,
  null,
  user1.id
).lastInsertRowid as number;

const insertTravelIdea = db.prepare(
  `INSERT INTO ideas (
    trip_id, title, note, date, created_by, role, transport_type, departure_time, arrival_time,
    checkin_info, amount, paid_by_user_id, luggage, seat, budget_expense_id
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
);
const insertTravelStation = db.prepare(
  'INSERT INTO excursion_spots (idea_id, spot_id, position) VALUES (?, ?, ?)'
);

const outboundExpenseId = insertExpense.run(
  tripId,
  'Hinflug nach Lissabon',
  'An- & Abreise',
  189,
  user2.id,
  fmt(startDate),
  'Automatisch aus Tour',
  sharedBudgetId
).lastInsertRowid as number;
const outboundIdeaId = insertTravelIdea.run(
  tripId,
  'Hinflug nach Lissabon',
  'Direktflug',
  fmt(startDate),
  user2.id,
  'arrival',
  'Flug',
  '07:20',
  '10:05',
  'Online-Check-in ab 24h vorher',
  189,
  user2.id,
  '1x 23kg Koffer',
  '14C',
  outboundExpenseId
).lastInsertRowid as number;
insertTravelStation.run(outboundIdeaId, berlinSpotId, 0);
insertTravelStation.run(outboundIdeaId, lisbonAirportSpotId, 1);

const returnExpenseId = insertExpense.run(
  tripId,
  'Rückflug nach Berlin',
  'An- & Abreise',
  189,
  user1.id,
  fmt(endDate),
  'Automatisch aus Tour',
  sharedBudgetId
).lastInsertRowid as number;
const returnIdeaId = insertTravelIdea.run(
  tripId,
  'Rückflug nach Berlin',
  'Direktflug',
  fmt(endDate),
  user1.id,
  'departure',
  'Flug',
  '18:40',
  '22:15',
  null,
  189,
  user1.id,
  '1x 23kg Koffer',
  '9A',
  returnExpenseId
).lastInsertRowid as number;
insertTravelStation.run(returnIdeaId, lisbonAirportSpotId, 0);
insertTravelStation.run(returnIdeaId, berlinSpotId, 1);

const panoramaTourResult = db
  .prepare(
    'INSERT INTO ideas (trip_id, title, image_url, note, date, created_by) VALUES (?, ?, ?, ?, ?, ?)'
  )
  .run(
    tripId,
    'Panoramatour Alfama & Belém',
    null,
    'Rundgang vom Aussichtspunkt über die Burg hinunter zum Tejo und mit der historischen Tram weiter nach Belém.',
    fmt(addDays(startDate, 1)),
    user1.id
  );
const panoramaTourId = panoramaTourResult.lastInsertRowid as number;

const insertStation = db.prepare(
  'INSERT INTO excursion_spots (idea_id, spot_id, position) VALUES (?, ?, ?)'
);
insertStation.run(panoramaTourId, hotelSpotId, 0);
insertStation.run(panoramaTourId, santaLuziaSpotId, 1);
insertStation.run(panoramaTourId, casteloSpotId, 2);
insertStation.run(panoramaTourId, comercioSpotId, 3);
insertStation.run(panoramaTourId, marketSpotId, 4);
insertStation.run(panoramaTourId, belemSpotId, 5);

db.prepare('INSERT INTO idea_likes (idea_id, user_id, created_at) VALUES (?, ?, ?)').run(
  panoramaTourId,
  user2.id,
  isScreenshotMode ? '2026-08-06T15:00:00.000Z' : new Date().toISOString()
);
db.prepare('INSERT INTO idea_likes (idea_id, user_id, created_at) VALUES (?, ?, ?)').run(
  panoramaTourId,
  user3.id,
  isScreenshotMode ? '2026-08-06T15:15:00.000Z' : new Date().toISOString()
);
db.prepare(
  'INSERT INTO idea_comments (idea_id, author_id, content, created_at) VALUES (?, ?, ?, ?)'
).run(
  panoramaTourId,
  user2.id,
  'Die Route ist perfekt für den ersten vollen Tag!',
  isScreenshotMode ? '2026-08-06T16:00:00.000Z' : new Date().toISOString()
);

// --- Teilstrecken (excursion_legs) für die Panoramatour ---
const insertLeg = db.prepare(
  `INSERT INTO excursion_legs (
    idea_id, position, from_spot_id, to_spot_id, transport_type, departure_time, arrival_time,
    seat, note, amount, paid_by_user_id, route_geometry, distance_meters, duration_seconds, routing_profile
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
);

const alfamaWalkingRoute = JSON.stringify([
  [38.72, -9.12],
  [38.7192, -9.1215],
  [38.7185, -9.1232],
  [38.7171, -9.1248],
  [38.7155, -9.1259],
  [38.7142, -9.1265],
  [38.713, -9.127],
]);

// Leg 0: Hotel Alfama -> Miradouro de Santa Luzia
insertLeg.run(
  panoramaTourId,
  0,
  hotelSpotId,
  santaLuziaSpotId,
  'Zu Fuß',
  '09:30',
  '09:45',
  null,
  'Durch die kleinen Gassen bergauf',
  null,
  null,
  alfamaWalkingRoute,
  1100,
  900,
  'foot-walking'
);

db.prepare(
  `INSERT OR REPLACE INTO routing_cache (profile, from_lat, from_lng, to_lat, to_lng, response_json, created_at)
   VALUES (?, ?, ?, ?, ?, ?, ?)`
).run(
  'foot-walking:fastest',
  38.72,
  -9.12,
  santaLuziaLat,
  santaLuziaLng,
  JSON.stringify({
    supported: true,
    routes: [
      {
        coordinates: [
          [38.72, -9.12],
          [38.7192, -9.1215],
          [38.7185, -9.1232],
          [38.7171, -9.1248],
          [38.7155, -9.1259],
          [38.7142, -9.1265],
          [38.713, -9.127],
        ],
        distance_meters: 1100,
        duration_seconds: 900,
        profile: 'foot-walking',
      },
    ],
  }),
  isScreenshotMode ? '2026-08-06T15:00:00.000Z' : new Date().toISOString()
);

// Leg 1: Miradouro de Santa Luzia -> Castelo de São Jorge
insertLeg.run(
  panoramaTourId,
  1,
  santaLuziaSpotId,
  casteloSpotId,
  'Zu Fuß',
  '10:30',
  '10:45',
  null,
  'Weiter zur Festungsmauer',
  null,
  null,
  null,
  null,
  null,
  null
);

// Leg 2: Castelo de São Jorge -> Praça do Comércio
insertLeg.run(
  panoramaTourId,
  2,
  casteloSpotId,
  comercioSpotId,
  'Straßenbahn',
  '12:00',
  '12:20',
  'Tram 28',
  'Historische Tram bergab',
  3.1,
  user1.id,
  null,
  null,
  null,
  null
);

// Leg 3: Praça do Comércio -> Time Out Market
insertLeg.run(
  panoramaTourId,
  3,
  comercioSpotId,
  marketSpotId,
  'Zu Fuß',
  '13:30',
  '13:45',
  null,
  'Flaniermeile am Flussufer',
  null,
  null,
  null,
  null,
  null,
  null
);

// Leg 4: Time Out Market -> Torre de Belém
insertLeg.run(
  panoramaTourId,
  4,
  marketSpotId,
  belemSpotId,
  'Straßenbahn',
  '15:15',
  '15:40',
  'Linie 15E',
  'Mit der Tram direkt nach Belém',
  3.1,
  user2.id,
  null,
  null,
  null,
  null
);

// Bestehender Ausflug für Belém & Market (wird u. a. von E2E-Tests wie calendar.spec.ts & map-focus-covered-drawer.spec.ts gesucht)
const belemIdeaResult = db
  .prepare(
    'INSERT INTO ideas (trip_id, title, image_url, note, date, created_by) VALUES (?, ?, ?, ?, ?, ?)'
  )
  .run(
    tripId,
    'Sightseeing-Tag Belém',
    null,
    'Turm + danach im Market essen',
    fmt(addDays(startDate, 2)),
    user1.id
  );
const belemIdeaId = belemIdeaResult.lastInsertRowid as number;
insertStation.run(belemIdeaId, belemSpotId, 0);
insertStation.run(belemIdeaId, marketSpotId, 1);

db.prepare('INSERT INTO idea_likes (idea_id, user_id, created_at) VALUES (?, ?, ?)').run(
  belemIdeaId,
  user2.id,
  isScreenshotMode ? '2026-08-06T15:30:00.000Z' : new Date().toISOString()
);
db.prepare(
  'INSERT INTO idea_comments (idea_id, author_id, content, created_at) VALUES (?, ?, ?, ?)'
).run(
  belemIdeaId,
  user2.id,
  'Klingt gut, sollten wir früh starten!',
  isScreenshotMode ? '2026-08-06T16:30:00.000Z' : new Date().toISOString()
);

// --- Tagebuch ---
const diaryResult = db
  .prepare(
    'INSERT INTO diary_entries (trip_id, author_id, title, content, images, date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  )
  .run(
    tripId,
    user1.id,
    'Ankunft in Lissabon',
    'Nach dem Flug direkt ins Hotel und dann noch einen Abendspaziergang durch die Alfama gemacht. Traumhafter Blick vom Miradouro!',
    JSON.stringify([
      '/api/uploads/demo-photo-lissabon.jpg',
      '/api/uploads/demo-photo-santa-luzia.jpg',
    ]),
    isScreenshotMode ? '2026-08-14' : fmt(startDate),
    isScreenshotMode ? '2026-08-14T20:30:00.000Z' : new Date().toISOString()
  );
const diaryEntryId = diaryResult.lastInsertRowid as number;
db.prepare('INSERT INTO diary_likes (entry_id, user_id, created_at) VALUES (?, ?, ?)').run(
  diaryEntryId,
  user2.id,
  isScreenshotMode ? '2026-08-14T21:00:00.000Z' : new Date().toISOString()
);
db.prepare('INSERT INTO diary_likes (entry_id, user_id, created_at) VALUES (?, ?, ?)').run(
  diaryEntryId,
  user3.id,
  isScreenshotMode ? '2026-08-14T21:05:00.000Z' : new Date().toISOString()
);
db.prepare(
  'INSERT INTO diary_comments (entry_id, author_id, content, created_at) VALUES (?, ?, ?, ?)'
).run(
  diaryEntryId,
  user2.id,
  'Sieht traumhaft aus, ich freu mich schon!',
  isScreenshotMode ? '2026-08-14T21:15:00.000Z' : new Date().toISOString()
);
db.prepare(
  'INSERT INTO diary_comments (entry_id, author_id, content, created_at) VALUES (?, ?, ?, ?)'
).run(
  diaryEntryId,
  user3.id,
  'Toller Start, freue mich schon auf morgen!',
  isScreenshotMode ? '2026-08-14T21:20:00.000Z' : new Date().toISOString()
);

// --- Notizen ---
db.prepare(
  'INSERT INTO notes (trip_id, title, content, created_by, created_at) VALUES (?, ?, ?, ?, ?)'
).run(
  tripId,
  'WLAN & Notfallkontakte',
  'Hotel-WLAN: siehe Zimmerkarte. Notfallnummer Portugal: 112.',
  user1.id,
  isScreenshotMode ? '2026-08-05T11:35:00.000Z' : new Date().toISOString()
);

// --- Tracks (Aufzeichnungen) ---
const insertTrack = db.prepare(
  `INSERT INTO location_tracks (trip_id, user_id, title, visibility, started_at, ended_at)
   VALUES (?, ?, ?, 'shared', ?, ?)`
);

const insertPoint = db.prepare(
  'INSERT INTO location_track_points (track_id, lat, lng, recorded_at, accuracy, altitude) VALUES (?, ?, ?, ?, ?, ?)'
);

interface SeedTrackPoint {
  lat: number;
  lng: number;
  offsetMin: number;
  alt: number;
}

interface SeedTrack {
  userId: number;
  title: string;
  durationMin: number;
  baseDate: Date;
  points: SeedTrackPoint[];
}

const seedTracks: SeedTrack[] = [
  {
    userId: user1.id,
    title: 'Abendspaziergang am Tejo',
    durationMin: 35,
    baseDate: isScreenshotMode
      ? new Date('2026-08-15T18:30:00.000Z')
      : (() => {
          const targetDate = new Date(today);
          targetDate.setDate(targetDate.getDate() - 3);
          targetDate.setHours(18, 30, 0, 0);
          return targetDate;
        })(),
    points: [
      { lat: 38.7061, lng: -9.145, offsetMin: 0, alt: 12.0 },
      { lat: 38.7058, lng: -9.1415, offsetMin: 7, alt: 11.5 },
      { lat: 38.7071, lng: -9.1365, offsetMin: 15, alt: 13.0 },
      { lat: 38.7085, lng: -9.1325, offsetMin: 22, alt: 16.5 },
      { lat: 38.711, lng: -9.128, offsetMin: 29, alt: 14.0 },
      { lat: 38.7125, lng: -9.124, offsetMin: 35, alt: 12.0 },
    ],
  },
  {
    userId: user2.id,
    title: 'Alfama & Miradouro-Runde',
    durationMin: 45,
    baseDate: isScreenshotMode
      ? new Date('2026-08-16T10:00:00.000Z')
      : (() => {
          const targetDate = new Date(today);
          targetDate.setDate(targetDate.getDate() - 2);
          targetDate.setHours(10, 0, 0, 0);
          return targetDate;
        })(),
    points: [
      { lat: 38.7099, lng: -9.133, offsetMin: 0, alt: 18.0 },
      { lat: 38.7112, lng: -9.1305, offsetMin: 8, alt: 32.0 },
      { lat: 38.7125, lng: -9.1285, offsetMin: 16, alt: 48.0 },
      { lat: 38.713, lng: -9.1272, offsetMin: 24, alt: 58.0 },
      { lat: 38.7138, lng: -9.1298, offsetMin: 31, alt: 65.0 },
      { lat: 38.7155, lng: -9.1325, offsetMin: 38, alt: 82.0 },
      { lat: 38.7175, lng: -9.1365, offsetMin: 45, alt: 105.0 },
    ],
  },
  {
    userId: user3.id,
    title: 'Uferpromenade Belém',
    durationMin: 38,
    baseDate: isScreenshotMode
      ? new Date('2026-08-17T09:30:00.000Z')
      : (() => {
          const targetDate = new Date(today);
          targetDate.setDate(targetDate.getDate() - 1);
          targetDate.setHours(15, 30, 0, 0);
          return targetDate;
        })(),
    points: [
      { lat: 38.696, lng: -9.1935, offsetMin: 0, alt: 4.0 },
      { lat: 38.6948, lng: -9.2005, offsetMin: 8, alt: 3.5 },
      { lat: 38.6936, lng: -9.2057, offsetMin: 17, alt: 3.0 },
      { lat: 38.6925, lng: -9.211, offsetMin: 25, alt: 3.0 },
      { lat: 38.6919, lng: -9.2145, offsetMin: 32, alt: 2.5 },
      { lat: 38.6916, lng: -9.216, offsetMin: 38, alt: 2.0 },
    ],
  },
];

for (const track of seedTracks) {
  const startMs = track.baseDate.getTime();
  const endMs = startMs + track.durationMin * 60 * 1000;

  const trackResult = insertTrack.run(
    tripId,
    track.userId,
    track.title,
    new Date(startMs).toISOString(),
    new Date(endMs).toISOString()
  );
  const trackId = trackResult.lastInsertRowid as number;

  for (const point of track.points) {
    const pointTime = new Date(startMs + point.offsetMin * 60 * 1000).toISOString();
    insertPoint.run(trackId, point.lat, point.lng, pointTime, 5.0, point.alt);
  }
}

// --- Demo-Foto-Album (12 lizenzfreie Beispielbilder aus public/demo/) ---
const demoAssetsDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../frontend/public/demo'
);

interface SeedPhotoDef {
  sourceFile: string;
  storedFile: string;
  originalName: string;
  caption: string;
  dayOffset: number;
  time: string;
  uploadedBy: number;
  guestVisible: 0 | 1;
  lat: number | null;
  lng: number | null;
  locationName: string | null;
  sourceType: 'album' | 'diary' | 'spots' | 'ideas';
  links: Array<{ domain: 'diary' | 'spots' | 'ideas'; entityId: number }>;
  downloadedByMia: boolean;
  likeUserIds: number[];
  comments: Array<{ authorId: number; content: string; offsetMin: number }>;
}

const seedPhotos: SeedPhotoDef[] = [
  {
    sourceFile: 'lissabon.jpg',
    storedFile: 'demo-photo-lissabon.jpg',
    originalName: 'lissabon-panorama.jpg',
    caption: 'Erster Blick über Lissabon kurz nach der Ankunft',
    dayOffset: 0,
    time: '17:45:00',
    uploadedBy: user1.id,
    guestVisible: 1,
    lat: 38.7139,
    lng: -9.1394,
    locationName: 'Baixa, Lissabon',
    sourceType: 'diary',
    links: [{ domain: 'diary', entityId: diaryEntryId }],
    downloadedByMia: true,
    likeUserIds: [user2.id, user3.id],
    comments: [{ authorId: user2.id, content: 'Was für eine Aussicht zum Start!', offsetMin: 25 }],
  },
  {
    sourceFile: 'spot-hotel-alfama.jpg',
    storedFile: 'demo-photo-hotel-alfama.jpg',
    originalName: 'hotel-alfama.jpg',
    caption: 'Unser Hotel mitten in der Altstadt von Alfama',
    dayOffset: 0,
    time: '15:30:00',
    uploadedBy: user1.id,
    guestVisible: 0,
    lat: 38.72,
    lng: -9.12,
    locationName: 'Alfama, Lissabon',
    sourceType: 'spots',
    links: [{ domain: 'spots', entityId: hotelSpotId }],
    downloadedByMia: true,
    likeUserIds: [user2.id],
    comments: [],
  },
  {
    sourceFile: 'spot-santa-luzia.jpg',
    storedFile: 'demo-photo-santa-luzia.jpg',
    originalName: 'miradouro-santa-luzia.jpg',
    caption: 'Abendlicht am Miradouro de Santa Luzia',
    dayOffset: 0,
    time: '19:15:00',
    uploadedBy: user2.id,
    guestVisible: 1,
    lat: santaLuziaLat,
    lng: santaLuziaLng,
    locationName: 'Alfama, Lissabon',
    sourceType: 'diary',
    links: [
      { domain: 'diary', entityId: diaryEntryId },
      { domain: 'spots', entityId: santaLuziaSpotId },
    ],
    downloadedByMia: true,
    likeUserIds: [user1.id, user3.id],
    comments: [{ authorId: user3.id, content: 'Die Farben sind einfach perfekt!', offsetMin: 40 }],
  },
  {
    sourceFile: 'photo-tram-28.jpg',
    storedFile: 'demo-photo-tram-28.jpg',
    originalName: 'tram-28-alfama.jpg',
    caption: 'Die legendäre gelbe Tram 28 schlängelt sich durch Alfama',
    dayOffset: 1,
    time: '10:20:00',
    uploadedBy: user2.id,
    guestVisible: 1,
    lat: 38.7118,
    lng: -9.1292,
    locationName: 'Alfama, Lissabon',
    sourceType: 'album',
    links: [{ domain: 'ideas', entityId: panoramaTourId }],
    downloadedByMia: false,
    likeUserIds: [user1.id],
    comments: [],
  },
  {
    sourceFile: 'photo-azulejos-alfama.jpg',
    storedFile: 'demo-photo-azulejos-alfama.jpg',
    originalName: 'azulejos-alfama.jpg',
    caption: 'Wunderschöne Azulejo-Fassade mit Bougainvillea',
    dayOffset: 1,
    time: '11:45:00',
    uploadedBy: user3.id,
    guestVisible: 0,
    lat: 38.7124,
    lng: -9.1281,
    locationName: 'Alfama, Lissabon',
    sourceType: 'album',
    links: [],
    downloadedByMia: false,
    likeUserIds: [],
    comments: [],
  },
  {
    sourceFile: 'spot-castelo-de-sao-jorge.jpg',
    storedFile: 'demo-photo-castelo-de-sao-jorge.jpg',
    originalName: 'castelo-sao-jorge.jpg',
    caption: 'Rundgang auf der Mauer vom Castelo de São Jorge',
    dayOffset: 1,
    time: '14:10:00',
    uploadedBy: user1.id,
    guestVisible: 1,
    lat: casteloLat,
    lng: casteloLng,
    locationName: 'Alfama, Lissabon',
    sourceType: 'spots',
    links: [{ domain: 'spots', entityId: casteloSpotId }],
    downloadedByMia: true,
    likeUserIds: [],
    comments: [],
  },
  {
    sourceFile: 'spot-time-out-market.jpg',
    storedFile: 'demo-photo-time-out-market.jpg',
    originalName: 'time-out-market.jpg',
    caption: 'Abendessen-Spot im Time Out Market',
    dayOffset: 1,
    time: '19:45:00',
    uploadedBy: user2.id,
    guestVisible: 0,
    lat: marketLat,
    lng: marketLng,
    locationName: 'Cais do Sodré, Lissabon',
    sourceType: 'spots',
    links: [{ domain: 'spots', entityId: marketSpotId }],
    downloadedByMia: true,
    likeUserIds: [user1.id],
    comments: [{ authorId: user1.id, content: 'Unbedingt nochmal hin!', offsetMin: 15 }],
  },
  {
    sourceFile: 'photo-pasteis-de-nata.jpg',
    storedFile: 'demo-photo-pasteis-de-nata.jpg',
    originalName: 'pasteis-de-nata.jpg',
    caption: 'Kaffeepause mit frischen Pastéis de Nata & Zimt',
    dayOffset: 2,
    time: '09:30:00',
    uploadedBy: user1.id,
    guestVisible: 1,
    lat: 38.6975,
    lng: -9.2032,
    locationName: 'Belém, Lissabon',
    sourceType: 'album',
    links: [{ domain: 'ideas', entityId: belemIdeaId }],
    downloadedByMia: true,
    likeUserIds: [user2.id, user3.id],
    comments: [{ authorId: user2.id, content: 'Beste Pause des ganzen Urlaubs!', offsetMin: 12 }],
  },
  {
    sourceFile: 'spot-torre-de-belem.jpg',
    storedFile: 'demo-photo-torre-de-belem.jpg',
    originalName: 'torre-de-belem.jpg',
    caption: 'Morgens am Torre de Belém bevor es voll wird',
    dayOffset: 2,
    time: '10:35:00',
    uploadedBy: user3.id,
    guestVisible: 1,
    lat: belemLat,
    lng: belemLng,
    locationName: 'Belém, Lissabon',
    sourceType: 'spots',
    links: [
      { domain: 'spots', entityId: belemSpotId },
      { domain: 'ideas', entityId: belemIdeaId },
    ],
    downloadedByMia: false,
    likeUserIds: [],
    comments: [],
  },
  {
    sourceFile: 'photo-tejo-sunset.jpg',
    storedFile: 'demo-photo-tejo-sunset.jpg',
    originalName: 'tejo-sonnenuntergang.jpg',
    caption: 'Goldener Sonnenuntergang mit Blick auf die Ponte 25 de Abril',
    dayOffset: 2,
    time: '20:40:00',
    uploadedBy: user2.id,
    guestVisible: 0,
    lat: 38.7042,
    lng: -9.1525,
    locationName: 'Cais do Sodré, Lissabon',
    sourceType: 'album',
    links: [],
    downloadedByMia: false,
    likeUserIds: [],
    comments: [],
  },
  {
    sourceFile: 'spot-praca-do-comercio.jpg',
    storedFile: 'demo-photo-praca-do-comercio.jpg',
    originalName: 'praca-do-comercio.jpg',
    caption: 'Sonniger Vormittag auf der Praça do Comércio',
    dayOffset: 3,
    time: '11:15:00',
    uploadedBy: user1.id,
    guestVisible: 0,
    lat: comercioLat,
    lng: comercioLng,
    locationName: 'Baixa, Lissabon',
    sourceType: 'spots',
    links: [{ domain: 'spots', entityId: comercioSpotId }],
    downloadedByMia: true,
    likeUserIds: [],
    comments: [],
  },
  {
    sourceFile: 'photo-sintra-palace.jpg',
    storedFile: 'demo-photo-sintra-palace.jpg',
    originalName: 'palacio-da-pena-sintra.jpg',
    caption: 'Tagesausflug nach Sintra: Palácio da Pena in der Sonne',
    dayOffset: 4,
    time: '13:20:00',
    uploadedBy: user3.id,
    guestVisible: 0,
    lat: 38.7876,
    lng: -9.3906,
    locationName: 'Sintra, Portugal',
    sourceType: 'album',
    links: [],
    downloadedByMia: false,
    likeUserIds: [],
    comments: [],
  },
];

if (fs.existsSync(demoAssetsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
  const insertDemoUpload = db.prepare(
    'INSERT OR IGNORE INTO uploads (filename, trip_id, uploaded_by, created_at) VALUES (?, ?, ?, ?)'
  );
  const insertDemoPhoto = db.prepare(
    `INSERT INTO trip_photos (
      trip_id, filename, original_name, mime_type, size_bytes, sha256,
      width, height, caption, taken_at, taken_at_manual, lat, lng,
      location_name, location_resolved_at, source_type, guest_visible, uploaded_by, created_at
    ) VALUES (?, ?, ?, 'image/jpeg', ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertDemoPhotoLink = db.prepare(
    'INSERT OR IGNORE INTO trip_photo_links (photo_id, domain, entity_id, created_at) VALUES (?, ?, ?, ?)'
  );
  const insertDemoPhotoDownload = db.prepare(
    'INSERT OR IGNORE INTO trip_photo_downloads (photo_id, user_id, downloaded_at) VALUES (?, ?, ?)'
  );
  const insertDemoPhotoLike = db.prepare(
    'INSERT OR IGNORE INTO trip_photo_likes (photo_id, user_id, created_at) VALUES (?, ?, ?)'
  );
  const insertDemoPhotoComment = db.prepare(
    'INSERT INTO trip_photo_comments (photo_id, author_id, content, created_at) VALUES (?, ?, ?, ?)'
  );

  for (const photo of seedPhotos) {
    const srcPath = path.join(demoAssetsDir, photo.sourceFile);

    if (!fs.existsSync(srcPath)) {
      continue;
    }

    const dstPath = path.join(uploadsDir, photo.storedFile);
    fs.copyFileSync(srcPath, dstPath);
    const buffer = fs.readFileSync(dstPath);
    const dims = extractImageDimensions(buffer, 'image/jpeg');
    const sha256 = computeSha256(buffer);
    const takenAtIso = `${fmt(addDays(startDate, photo.dayOffset))}T${photo.time}.000Z`;

    insertDemoUpload.run(photo.storedFile, tripId, photo.uploadedBy, takenAtIso);
    const photoResult = insertDemoPhoto.run(
      tripId,
      photo.storedFile,
      photo.originalName,
      buffer.byteLength,
      sha256,
      dims?.width ?? null,
      dims?.height ?? null,
      photo.caption,
      takenAtIso,
      photo.lat,
      photo.lng,
      photo.locationName,
      photo.locationName ? takenAtIso : null,
      photo.sourceType,
      photo.guestVisible,
      photo.uploadedBy,
      takenAtIso
    );
    const photoId = Number(photoResult.lastInsertRowid);

    for (const link of photo.links) {
      insertDemoPhotoLink.run(photoId, link.domain, link.entityId, takenAtIso);
    }

    // Uploader hat eigenes Foto automatisch heruntergeladen
    insertDemoPhotoDownload.run(photoId, photo.uploadedBy, takenAtIso);

    if (photo.downloadedByMia && photo.uploadedBy !== user1.id) {
      insertDemoPhotoDownload.run(photoId, user1.id, takenAtIso);
    }

    for (const likeUserId of photo.likeUserIds) {
      insertDemoPhotoLike.run(photoId, likeUserId, takenAtIso);
    }

    for (const comment of photo.comments) {
      const commentTime = new Date(
        new Date(takenAtIso).getTime() + comment.offsetMin * 60 * 1000
      ).toISOString();
      insertDemoPhotoComment.run(photoId, comment.authorId, comment.content, commentTime);
    }
  }
}

console.log(
  `Demo-Seed abgeschlossen: Trip "${tripId}" mit Unterkunft, Reise, Kalender, Packliste, ToDo-Liste, Einkaufsliste, Ausflug/Spots, Budget, Tagebuch, Notiz, Foto-Album und Tracks angelegt.`
);
