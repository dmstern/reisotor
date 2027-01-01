import type { FastifyReply } from 'fastify';
import { db } from './db/index.js';
import {
  filterGuestVisibleChangedFields,
  parseChangedFields,
  serializeChangedFields,
} from './activityFields.js';
import { notifyTripMembers } from './push.js';
import { isUserAdmin } from './registrationConfig.js';
import { isTripGuest } from './tripAccess.js';
import { isPhotoDraftHiddenForUser } from './services/photoSync.js';

interface SseConnection {
  reply: FastifyReply;
  userId: number;
  isGuest: boolean;
}

const stmtIsDiaryGuestVisible = db.prepare(
  'SELECT 1 FROM diary_entries WHERE id = ? AND trip_id = ? AND deleted_at IS NULL AND is_draft = 0 AND guest_visible = 1'
);
const stmtIsDiaryGuestVisibleIncludingDeleted = db.prepare(
  'SELECT 1 FROM diary_entries WHERE id = ? AND trip_id = ? AND is_draft = 0 AND guest_visible = 1'
);
const stmtIsSpotGuestVisible = db.prepare(
  'SELECT 1 FROM spots WHERE id = ? AND trip_id = ? AND deleted_at IS NULL AND guest_visible = 1'
);
const stmtIsSpotGuestVisibleIncludingDeleted = db.prepare(
  'SELECT 1 FROM spots WHERE id = ? AND trip_id = ? AND guest_visible = 1'
);
const stmtIsIdeaGuestVisible = db.prepare(
  'SELECT 1 FROM ideas WHERE id = ? AND trip_id = ? AND deleted_at IS NULL AND guest_visible = 1'
);
const stmtIsIdeaGuestVisibleIncludingDeleted = db.prepare(
  'SELECT 1 FROM ideas WHERE id = ? AND trip_id = ? AND guest_visible = 1'
);
const stmtIsTrackGuestVisible = db.prepare(
  "SELECT 1 FROM location_tracks WHERE trip_id = ? AND visibility = 'guests' AND deleted_at IS NULL AND (id = ? OR excursion_id = ?) LIMIT 1"
);
const stmtIsPhotoGuestVisible = db.prepare(
  'SELECT 1 FROM trip_photos WHERE id = ? AND trip_id = ? AND deleted_at IS NULL AND guest_visible = 1'
);
const stmtIsPhotoGuestVisibleIncludingDeleted = db.prepare(
  'SELECT 1 FROM trip_photos WHERE id = ? AND trip_id = ? AND guest_visible = 1'
);

// In-Memory statt in der DB: Verbindungen sind pro Prozess flüchtig (überleben keinen Neustart,
// brauchen es auch nicht – ein neu verbindender Client bekommt seinen aktuellen Stand ohnehin über
// GET /trip-activity?since= nachgeliefert, siehe routes/realtime.ts).
const connectionsByTrip = new Map<number, Set<SseConnection>>();

function writeEvent(reply: FastifyReply, event: string, data: unknown) {
  try {
    reply.raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  } catch {
    // Verbindung ist zwischen Broadcast und Schreibversuch schon weg (Race mit dem close-Handler in
    // routes/realtime.ts) – kein Fehlerfall, der nächste Broadcast trifft diese Connection ohnehin
    // nicht mehr (sie wurde beim close bereits aus dem Set entfernt).
  }
}

export function onlineUserIds(tripId: number): number[] {
  const set = connectionsByTrip.get(tripId);

  if (!set) {
    return [];
  }

  return [...new Set([...set].filter((conn) => !conn.isGuest).map((conn) => conn.userId))];
}

function broadcastPresence(tripId: number) {
  const set = connectionsByTrip.get(tripId);

  if (!set) {
    return;
  }

  const online = onlineUserIds(tripId);

  for (const conn of set) {
    if (conn.isGuest) {
      continue;
    }

    writeEvent(conn.reply, 'presence', { online });
  }
}

export function broadcastToAdmins(event: string, data: unknown) {
  const adminReplies = new Set<FastifyReply>();

  for (const set of connectionsByTrip.values()) {
    for (const conn of set) {
      if (isUserAdmin(conn.userId)) {
        adminReplies.add(conn.reply);
      }
    }
  }

  for (const reply of adminReplies) {
    writeEvent(reply, event, data);
  }
}

/** Sendet ein gezieltes SSE-Event (z. B. 'reminder') an alle offenen Verbindungen einer
 *  einzelnen Nutzer:in im angegebenen Urlaub. Bei 'reminder' wird zusätzlich an Verbindungen
 *  derselben Nutzer:in in anderen Urlauben 'other_trip_activity' gesendet, damit der
 *  Urlaubs-Wechsler-Indikator live aktualisiert wird. */
export function sendEventToUser(tripId: number, userId: number, event: string, data: unknown) {
  const set = connectionsByTrip.get(tripId);

  if (set) {
    for (const conn of set) {
      if (conn.userId === userId) {
        writeEvent(conn.reply, event, data);
      }
    }
  }

  if (event === 'reminder') {
    for (const [otherTripId, otherSet] of connectionsByTrip) {
      if (otherTripId === tripId) {
        continue;
      }

      for (const conn of otherSet) {
        if (conn.userId === userId) {
          writeEvent(conn.reply, 'other_trip_activity', { trip_id: tripId });
        }
      }
    }
  }
}

/** Registriert eine offene SSE-Verbindung für einen Urlaub/eine Session (routes/realtime.ts ruft das
 *  direkt nach dem Öffnen des Streams auf) und broadcastet den neuen Online-Stand an alle Mitglieder
 *  desselben Urlaubs (Präsenzanzeige im Header, ähnlich Google Docs). Gibt eine Unsubscribe-Funktion
 *  zurück, die beim Verbindungsabbau (req.raw 'close') aufgerufen werden muss. */
export function subscribe(tripId: number, userId: number, reply: FastifyReply): () => void {
  const guest = isTripGuest(tripId, userId);
  const conn: SseConnection = { reply, userId, isGuest: guest };
  let set = connectionsByTrip.get(tripId);

  if (!set) {
    set = new Set();
    connectionsByTrip.set(tripId, set);
  }

  set.add(conn);

  if (!guest) {
    broadcastPresence(tripId);
  }

  return () => {
    set!.delete(conn);

    if (set!.size === 0) {
      connectionsByTrip.delete(tripId);
    }

    if (!guest) {
      broadcastPresence(tripId);
    }
  };
}

interface ActivityRow {
  id: number;
  trip_id: number;
  domain: string;
  entity_id: number | null;
  action: string;
  actor_user_id: number;
  created_at: string;
  changed_fields: string | null;
}

interface Position {
  lat: number;
  lng: number;
  updatedAt: string;
}

// Live-Standort auf der Karte (TripMap.vue): rein speicherinterner, ephemerer Broadcast-Kanal,
// bewusst GETRENNT von recordActivity()/trip_activity oben – ein GPS-Ping alle paar Sekunden soll
// weder eine dauerhafte DB-Zeile noch eine Push-Benachrichtigung pro Update auslösen. Nutzt
// dieselbe SSE-Verbindung (connectionsByTrip) wie die Aktivitäts-/Präsenz-Events, nur mit einem
// eigenen Event-Typ ('position'/'positions').
const lastPositionsByTrip = new Map<number, Map<number, Position>>();

export function positionsFor(tripId: number): Record<number, Position> {
  const map = lastPositionsByTrip.get(tripId);

  if (!map) {
    return {};
  }

  return Object.fromEntries(map);
}

export function updatePosition(tripId: number, userId: number, lat: number, lng: number) {
  let map = lastPositionsByTrip.get(tripId);

  if (!map) {
    map = new Map();
    lastPositionsByTrip.set(tripId, map);
  }

  const position: Position = { lat, lng, updatedAt: new Date().toISOString() };
  map.set(userId, position);
  broadcastPosition(tripId, userId, position);
}

export function clearPosition(tripId: number, userId: number) {
  const map = lastPositionsByTrip.get(tripId);

  if (!map?.delete(userId)) {
    return;
  }

  broadcastPosition(tripId, userId, null);
}

function broadcastPosition(tripId: number, userId: number, position: Position | null) {
  const set = connectionsByTrip.get(tripId);

  if (!set) {
    return;
  }

  for (const conn of set) {
    if (conn.isGuest) {
      continue;
    }

    writeEvent(conn.reply, 'position', { userId, position });
  }
}

export function isActivityGuestVisible(activity: {
  trip_id: number;
  domain: string;
  entity_id: number | null;
  action: string;
}): boolean {
  if (
    activity.entity_id == null ||
    activity.action === 'attachment_added' ||
    activity.action === 'attachment_deleted'
  ) {
    return false;
  }

  const isDelete = activity.action === 'deleted';

  if (activity.domain === 'diary') {
    const stmt = isDelete ? stmtIsDiaryGuestVisibleIncludingDeleted : stmtIsDiaryGuestVisible;
    return Boolean(stmt.get(activity.entity_id, activity.trip_id));
  }

  if (activity.domain === 'spots') {
    const stmt = isDelete ? stmtIsSpotGuestVisibleIncludingDeleted : stmtIsSpotGuestVisible;
    return Boolean(stmt.get(activity.entity_id, activity.trip_id));
  }

  if (activity.domain === 'ideas') {
    if (activity.action === 'track-shared') {
      return Boolean(
        stmtIsTrackGuestVisible.get(activity.trip_id, activity.entity_id, activity.entity_id)
      );
    }

    const stmt = isDelete ? stmtIsIdeaGuestVisibleIncludingDeleted : stmtIsIdeaGuestVisible;
    return Boolean(stmt.get(activity.entity_id, activity.trip_id));
  }

  if (activity.domain === 'photos') {
    const stmt = isDelete ? stmtIsPhotoGuestVisibleIncludingDeleted : stmtIsPhotoGuestVisible;

    if (!stmt.get(activity.entity_id, activity.trip_id)) {
      return false;
    }

    return !isPhotoDraftHiddenForUser(activity.entity_id, null);
  }

  return false;
}

function broadcastActivity(tripId: number, row: ActivityRow, guestVisible: boolean) {
  const set = connectionsByTrip.get(tripId);

  if (!set) {
    return;
  }

  let guestSafeRow: ActivityRow | null = null;

  for (const conn of set) {
    if (conn.isGuest) {
      if (!guestVisible) {
        continue;
      }

      if (!guestSafeRow) {
        const filteredFields = filterGuestVisibleChangedFields(
          parseChangedFields(row.changed_fields)
        );
        guestSafeRow = {
          ...row,
          changed_fields: serializeChangedFields(filteredFields),
        };
      }

      writeEvent(conn.reply, 'activity', guestSafeRow);
      continue;
    }

    writeEvent(conn.reply, 'activity', row);
  }
}

const stmtTripMemberRoles = db.prepare('SELECT user_id, role FROM trip_members WHERE trip_id = ?');

function broadcastOtherTripActivity(tripId: number, actorUserId: number, guestVisible: boolean) {
  let hasOtherTripConnections = false;

  for (const [otherTripId, otherSet] of connectionsByTrip) {
    if (otherTripId !== tripId && otherSet.size > 0) {
      hasOtherTripConnections = true;
      break;
    }
  }

  if (!hasOtherTripConnections) {
    return;
  }

  const members = stmtTripMemberRoles.all(tripId) as { user_id: number; role: string }[];
  const eligibleUserIds = new Set<number>();

  for (const member of members) {
    if (member.user_id === actorUserId) {
      continue;
    }

    if (!guestVisible && member.role === 'guest') {
      continue;
    }

    eligibleUserIds.add(member.user_id);
  }

  if (eligibleUserIds.size === 0) {
    return;
  }

  for (const [otherTripId, otherSet] of connectionsByTrip) {
    if (otherTripId === tripId) {
      continue;
    }

    for (const conn of otherSet) {
      if (eligibleUserIds.has(conn.userId)) {
        writeEvent(conn.reply, 'other_trip_activity', { trip_id: tripId });
      }
    }
  }
}

/** Zentraler Hook für jede Mutation an einem Urlaub-bezogenen Objekt (Echtzeit-Sync/Nav-Badges/Push):
 *  schreibt einen trip_activity-Log-Eintrag, broadcastet ihn per SSE an alle gerade verbundenen
 *  Mitglieder desselben Urlaubs und stößt (best effort, blockiert die aufrufende Route nie) eine
 *  Push-Benachrichtigung an alle ANDEREN Mitglieder an. `domain` folgt den Nav-Item-Domänen
 *  (schedule/packing/shopping/todos/spots/ideas/budget/diary/notes/members),
 *  siehe stores/liveSync.ts im Frontend für die Gegenseite. */
export interface RecordActivityOptions {
  tripId: number;
  domain: string;
  entityId: number | null;
  action: string;
  actorUserId: number;
  changedFields?: string[];
}

export function recordActivity(options: RecordActivityOptions): ActivityRow;
export function recordActivity(
  tripId: number,
  domain: string,
  entityId: number | null,
  ...actionAndActor: [action: string, actorUserId: number, changedFields?: string[]]
): ActivityRow;

export function recordActivity(
  tripIdOrOptions: number | RecordActivityOptions,
  domainArg?: string,
  entityIdArg: number | null = null,
  ...actionAndActor: [action?: string, actorUserId?: number, changedFields?: string[]]
): ActivityRow {
  const isOptions = typeof tripIdOrOptions === 'object';
  const tripId = isOptions ? tripIdOrOptions.tripId : tripIdOrOptions;
  const domain = isOptions ? tripIdOrOptions.domain : domainArg!;
  const entityId = isOptions ? tripIdOrOptions.entityId : entityIdArg;
  const action = isOptions ? tripIdOrOptions.action : actionAndActor[0]!;
  const actorUserId = isOptions ? tripIdOrOptions.actorUserId : actionAndActor[1]!;
  const rawChangedFields = isOptions ? tripIdOrOptions.changedFields : actionAndActor[2];
  const serializedChangedFields = serializeChangedFields(rawChangedFields);
  const parsedChangedFields = parseChangedFields(serializedChangedFields);
  const createdAt = new Date().toISOString();
  const result = db
    .prepare(
      'INSERT INTO trip_activity (trip_id, domain, entity_id, action, actor_user_id, created_at, changed_fields) VALUES (?, ?, ?, ?, ?, ?, ?)'
    )
    .run(tripId, domain, entityId, action, actorUserId, createdAt, serializedChangedFields);
  const row: ActivityRow = {
    id: result.lastInsertRowid as number,
    trip_id: tripId,
    domain,
    entity_id: entityId,
    action,
    actor_user_id: actorUserId,
    created_at: createdAt,
    changed_fields: serializedChangedFields,
  };
  const guestVisible = isActivityGuestVisible(row);
  broadcastActivity(tripId, row, guestVisible);
  broadcastOtherTripActivity(tripId, actorUserId, guestVisible);

  const trip = db.prepare('SELECT name FROM trips WHERE id = ?').get(tripId) as
    { name: string } | undefined;
  const actor = db.prepare('SELECT username FROM users WHERE id = ?').get(actorUserId) as
    { username: string } | undefined;

  if (trip && actor) {
    notifyTripMembers(tripId, actorUserId, {
      domain,
      action,
      tripName: trip.name,
      actorUsername: actor.username,
      guestVisible,
      changedFields: parsedChangedFields,
    }).catch(() => {});
  }

  return row;
}
