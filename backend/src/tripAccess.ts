import type { FastifyReply } from 'fastify';
import { db, ensureDefaultSharedBudget } from './db/index.js';

export type TripRole = 'admin' | 'member' | 'guest';

export const VALID_TRIP_ROLES = new Set<TripRole>(['admin', 'member', 'guest']);

export const TRIP_ROLE_RANK: Record<TripRole, number> = {
  guest: 0,
  member: 1,
  admin: 2,
};

// Pre-compiled statement for hot-path authorization check.
// Pre-compiling avoids re-parsing SQL on every API request (~10x query check speedup).
const stmtGetTripRole = db.prepare(
  'SELECT role FROM trip_members WHERE trip_id = ? AND user_id = ?'
);
const stmtGetTripDefaultGuestVisible = db.prepare(
  'SELECT default_guest_visible FROM trips WHERE id = ?'
);

export function getTripDefaultGuestVisible(tripId: number): 0 | 1 {
  const row = stmtGetTripDefaultGuestVisible.get(tripId) as
    { default_guest_visible?: number } | undefined;
  return row?.default_guest_visible ? 1 : 0;
}

export function resolveBooleanFlag(
  explicitValue: boolean | number | undefined,
  fallback: boolean | number | null | undefined = 0
): 0 | 1 {
  if (explicitValue !== undefined) {
    return explicitValue ? 1 : 0;
  }

  return fallback ? 1 : 0;
}

export function resolveGuestVisibleFlag(
  tripId: number,
  explicitValue: boolean | number | undefined
): 0 | 1 {
  if (explicitValue !== undefined) {
    return explicitValue ? 1 : 0;
  }

  return getTripDefaultGuestVisible(tripId);
}

export function getTripRole(tripId: number, userId: number): TripRole | null {
  const row = stmtGetTripRole.get(tripId, userId) as { role: string } | undefined;

  if (!row) {
    return null;
  }

  return VALID_TRIP_ROLES.has(row.role as TripRole) ? (row.role as TripRole) : 'member';
}

export function isTripMember(tripId: number, userId: number): boolean {
  return getTripRole(tripId, userId) !== null;
}

export function isTripAdmin(tripId: number, userId: number): boolean {
  return getTripRole(tripId, userId) === 'admin';
}

export function isTripGuest(tripId: number, userId: number): boolean {
  return getTripRole(tripId, userId) === 'guest';
}

export function isTripParticipant(tripId: number, userId: number): boolean {
  const role = getTripRole(tripId, userId);
  return role === 'admin' || role === 'member';
}

/** Zentraler Zugriffs-Check für praktisch jede Urlaub-bezogene Route (siehe routes/*.ts): sendet
 *  bei fehlender Mitgliedschaft (oder fehlendem/ungültigem trip_id) selbst eine 403-Antwort und
 *  gibt zurück, ob die Route fortfahren darf. Aufrufer müssen bei `false` sofort `return`en, ohne
 *  selbst noch eine Antwort zu senden – reply wurde bereits befüllt. */
export function requireTripMember(
  reply: FastifyReply,
  tripId: number | string | null | undefined,
  userId: number | undefined
): boolean {
  const id = typeof tripId === 'string' ? Number(tripId) : tripId;

  if (id == null || !Number.isFinite(id) || userId == null || !isTripMember(id, userId)) {
    reply.code(403).send({ error: 'Kein Zugriff auf diesen Urlaub' });
    return false;
  }

  return true;
}

/** Zugriffs-Check für aktive Reisegruppen-Mitglieder (`admin` oder `member`): schließt `guest`
 *  explizit aus (403), Nicht-Mitglieder erhalten weiterhin die generische 403-Meldung. */
export function requireTripParticipant(
  reply: FastifyReply,
  tripId: number | string | null | undefined,
  userId: number | undefined
): boolean {
  const id = typeof tripId === 'string' ? Number(tripId) : tripId;

  if (id == null || !Number.isFinite(id) || userId == null) {
    reply.code(403).send({ error: 'Kein Zugriff auf diesen Urlaub' });
    return false;
  }

  const role = getTripRole(id, userId);

  if (role === null) {
    reply.code(403).send({ error: 'Kein Zugriff auf diesen Urlaub' });
    return false;
  }

  if (role === 'guest') {
    reply.code(403).send({ error: 'Gäste haben für diese Aktion keine Berechtigung' });
    return false;
  }

  return true;
}

/** Zugriffs-Check für administrative Urlaubs-Aktionen (Stammdaten, Einstellungen, Kategorien,
 *  Urlaub löschen, Mitgliederverwaltung, Einladungs-Links). Nicht-Mitglieder erhalten weiterhin
 *  die generische 403-Meldung (kein Existenz-Leak), Nicht-Admins eine klare Berechtigungsmeldung. */
export function requireTripAdmin(
  reply: FastifyReply,
  tripId: number | string | null | undefined,
  userId: number | undefined
): boolean {
  const id = typeof tripId === 'string' ? Number(tripId) : tripId;

  if (id == null || !Number.isFinite(id) || userId == null) {
    reply.code(403).send({ error: 'Kein Zugriff auf diesen Urlaub' });
    return false;
  }

  const role = getTripRole(id, userId);

  if (role === null) {
    reply.code(403).send({ error: 'Kein Zugriff auf diesen Urlaub' });
    return false;
  }

  if (role !== 'admin') {
    reply.code(403).send({ error: 'Nur Urlaubs-Admins dürfen diese Aktion ausführen' });
    return false;
  }

  return true;
}

/** Stellt sicher, dass ein neu hinzugefügtes (oder zu `member` hochgestuftes) Mitglied im Urlaub
 *  ein nutzbares Budget hat (persönliches Budget im 'separate'-Modus, sonst Standard-Geteilt-Budget). */
export function ensureAccessibleBudgetForMember(tripId: number, userId: number): void {
  const hasAccessibleBudget = db
    .prepare(
      'SELECT 1 FROM budgets WHERE trip_id = ? AND (owner_id IS NULL OR owner_id = ?) LIMIT 1'
    )
    .get(tripId, userId);

  if (hasAccessibleBudget) {
    return;
  }

  const tripRow = db.prepare('SELECT budget_mode FROM trips WHERE id = ?').get(tripId) as
    { budget_mode?: string } | undefined;

  if (tripRow?.budget_mode === 'separate') {
    db.prepare(
      'INSERT INTO budgets (trip_id, name, owner_id, target_amount) VALUES (?, ?, ?, NULL)'
    ).run(tripId, 'Mein Budget', userId);
  } else {
    ensureDefaultSharedBudget(tripId);
  }
}
