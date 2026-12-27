import type { FastifyPluginAsync } from 'fastify';
import crypto from 'node:crypto';
import { db } from '../db/index.js';
import {
  requireTripAdmin,
  getTripRole,
  ensureAccessibleBudgetForMember,
  TRIP_ROLE_RANK,
  type TripRole,
} from '../tripAccess.js';
import { recordActivity } from '../activity.js';
import {
  isTripOwnerRestricted,
  isUserRestricted,
  RESTRICTED_MAX_MEMBERS,
} from '../registrationConfig.js';

type InviteLinkRole = 'member' | 'guest';

const INVITE_LINK_ROLES: InviteLinkRole[] = ['member', 'guest'];
const VALID_INVITE_LINK_ROLES = new Set<InviteLinkRole>(INVITE_LINK_ROLES);
const INVITE_TOKEN_BYTES = 24;

interface InviteLinkRow {
  id: number;
  trip_id: number;
  role: InviteLinkRole;
  token: string;
  enabled: number;
  created_by: number | null;
  created_at: string;
  updated_at: string;
}

interface InviteLinkResponse {
  role: InviteLinkRole;
  enabled: boolean;
  token: string | null;
  created_at: string | null;
  updated_at: string | null;
}

interface InviteLookupRow {
  trip_id: number;
  role: InviteLinkRole;
  trip_name: string;
  destination: string | null;
  start_date: string | null;
  end_date: string | null;
  image_url: string | null;
}

function generateInviteToken(): string {
  return crypto.randomBytes(INVITE_TOKEN_BYTES).toString('base64url');
}

function isValidInviteLinkRole(role: string): role is InviteLinkRole {
  return VALID_INVITE_LINK_ROLES.has(role as InviteLinkRole);
}

function formatInviteLink(role: InviteLinkRole, row?: InviteLinkRow): InviteLinkResponse {
  if (!row) {
    return {
      role,
      enabled: false,
      token: null,
      created_at: null,
      updated_at: null,
    };
  }

  return {
    role: row.role,
    enabled: Boolean(row.enabled),
    token: row.token,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function isMemberCapReached(tripId: number, userId: number): boolean {
  if (!isTripOwnerRestricted(tripId) || !isUserRestricted(userId)) {
    return false;
  }

  const memberCount = (
    db.prepare('SELECT COUNT(*) AS count FROM trip_members WHERE trip_id = ?').get(tripId) as {
      count: number;
    }
  ).count;
  return memberCount >= RESTRICTED_MAX_MEMBERS;
}

export const invitesRoutes: FastifyPluginAsync = async (app) => {
  const selectTripLinksStmt = db.prepare(
    'SELECT * FROM trip_invite_links WHERE trip_id = ? ORDER BY id'
  );
  const selectTripLinkByRoleStmt = db.prepare(
    'SELECT * FROM trip_invite_links WHERE trip_id = ? AND role = ?'
  );
  const selectActiveInviteByTokenStmt = db.prepare(
    `SELECT til.trip_id, til.role,
            t.name AS trip_name, t.destination, t.start_date, t.end_date, t.image_url
     FROM trip_invite_links til
     JOIN trips t ON t.id = til.trip_id
     WHERE til.token = ? AND til.enabled = 1`
  );

  // Alle Einladungs-Link-Slots ('member', 'guest') eines Urlaubs abrufen (nur Urlaubs-Admin)
  app.get<{ Params: { id: string } }>('/trips/:id/invite-links', async (req, reply) => {
    if (!requireTripAdmin(reply, req.params.id, req.session.userId)) {
      return;
    }

    const tripId = Number(req.params.id);
    const rows = selectTripLinksStmt.all(tripId) as InviteLinkRow[];
    const byRole = new Map<InviteLinkRole, InviteLinkRow>();

    for (const row of rows) {
      byRole.set(row.role, row);
    }

    return INVITE_LINK_ROLES.map((role) => formatInviteLink(role, byRole.get(role)));
  });

  // Einladungs-Link für eine Rolle aktivieren oder deaktivieren (nur Urlaubs-Admin)
  app.patch<{ Params: { id: string; role: string }; Body: { enabled?: boolean } }>(
    '/trips/:id/invite-links/:role',
    async (req, reply) => {
      if (!requireTripAdmin(reply, req.params.id, req.session.userId)) {
        return;
      }

      const roleParam = req.params.role;

      if (!isValidInviteLinkRole(roleParam)) {
        return reply.code(400).send({ error: 'Ungültige Einladungs-Rolle' });
      }

      if (typeof req.body?.enabled !== 'boolean') {
        return reply.code(400).send({ error: 'Feld "enabled" (boolean) erforderlich' });
      }

      const tripId = Number(req.params.id);
      const userId = req.session.userId!;
      const enabled = req.body.enabled;
      const now = new Date().toISOString();
      const existing = selectTripLinkByRoleStmt.get(tripId, roleParam) as InviteLinkRow | undefined;

      if (!existing) {
        if (!enabled) {
          return formatInviteLink(roleParam);
        }

        const token = generateInviteToken();
        db.prepare(
          `INSERT INTO trip_invite_links (trip_id, role, token, enabled, created_by, created_at, updated_at)
           VALUES (?, ?, ?, 1, ?, ?, ?)`
        ).run(tripId, roleParam, token, userId, now, now);
      } else {
        db.prepare(
          'UPDATE trip_invite_links SET enabled = ?, updated_at = ? WHERE trip_id = ? AND role = ?'
        ).run(enabled ? 1 : 0, now, tripId, roleParam);
      }

      recordActivity(tripId, 'members', null, 'invite_link_updated', userId);
      const updated = selectTripLinkByRoleStmt.get(tripId, roleParam) as InviteLinkRow | undefined;
      return formatInviteLink(roleParam, updated);
    }
  );

  // Token eines Einladungs-Links rotieren und den alten Link sofort invalidieren (nur Urlaubs-Admin)
  app.post<{ Params: { id: string; role: string } }>(
    '/trips/:id/invite-links/:role/regenerate',
    async (req, reply) => {
      if (!requireTripAdmin(reply, req.params.id, req.session.userId)) {
        return;
      }

      const roleParam = req.params.role;

      if (!isValidInviteLinkRole(roleParam)) {
        return reply.code(400).send({ error: 'Ungültige Einladungs-Rolle' });
      }

      const tripId = Number(req.params.id);
      const userId = req.session.userId!;
      const now = new Date().toISOString();
      const newToken = generateInviteToken();
      const existing = selectTripLinkByRoleStmt.get(tripId, roleParam) as InviteLinkRow | undefined;

      if (!existing) {
        db.prepare(
          `INSERT INTO trip_invite_links (trip_id, role, token, enabled, created_by, created_at, updated_at)
           VALUES (?, ?, ?, 1, ?, ?, ?)`
        ).run(tripId, roleParam, newToken, userId, now, now);
      } else {
        db.prepare(
          'UPDATE trip_invite_links SET token = ?, updated_at = ? WHERE trip_id = ? AND role = ?'
        ).run(newToken, now, tripId, roleParam);
      }

      recordActivity(tripId, 'members', null, 'invite_link_regenerated', userId);
      const updated = selectTripLinkByRoleStmt.get(tripId, roleParam) as InviteLinkRow | undefined;
      return formatInviteLink(roleParam, updated);
    }
  );

  // Vorschau für einen Einladungs-Link (hinter requireAuth – kein Leak vor Login)
  app.get<{ Params: { token: string } }>('/invites/:token', async (req, reply) => {
    const token = req.params.token?.trim();

    if (!token) {
      return reply.code(404).send({ error: 'Einladungs-Link ungültig oder nicht mehr aktiv' });
    }

    const invite = selectActiveInviteByTokenStmt.get(token) as InviteLookupRow | undefined;

    if (!invite) {
      return reply.code(404).send({ error: 'Einladungs-Link ungültig oder nicht mehr aktiv' });
    }

    const userId = req.session.userId!;
    const currentRole = getTripRole(invite.trip_id, userId);
    const alreadyMember = currentRole !== null;
    const memberCapReached = !alreadyMember && isMemberCapReached(invite.trip_id, userId);

    return {
      trip_id: invite.trip_id,
      trip_name: invite.trip_name,
      destination: invite.destination,
      start_date: invite.start_date,
      end_date: invite.end_date,
      image_url: invite.image_url,
      role: invite.role,
      already_member: alreadyMember,
      current_role: currentRole,
      member_cap_reached: memberCapReached,
    };
  });

  // Beitritt über einen aktiven Einladungs-Link (hinter requireAuth)
  app.post<{ Params: { token: string } }>('/invites/:token/join', async (req, reply) => {
    const token = req.params.token?.trim();

    if (!token) {
      return reply.code(404).send({ error: 'Einladungs-Link ungültig oder nicht mehr aktiv' });
    }

    const invite = selectActiveInviteByTokenStmt.get(token) as InviteLookupRow | undefined;

    if (!invite) {
      return reply.code(404).send({ error: 'Einladungs-Link ungültig oder nicht mehr aktiv' });
    }

    const userId = req.session.userId!;
    const currentRole = getTripRole(invite.trip_id, userId);

    // Bestehende Mitgliedschaft: niemals herabstufen, aber z. B. guest -> member hochstufen
    if (currentRole !== null) {
      const targetRole: TripRole = invite.role;

      if (TRIP_ROLE_RANK[targetRole] > TRIP_ROLE_RANK[currentRole]) {
        db.transaction(() => {
          db.prepare('UPDATE trip_members SET role = ? WHERE trip_id = ? AND user_id = ?').run(
            targetRole,
            invite.trip_id,
            userId
          );
          ensureAccessibleBudgetForMember(invite.trip_id, userId);
        })();
        recordActivity(invite.trip_id, 'members', userId, 'member_role_updated', userId);
        return {
          trip_id: invite.trip_id,
          role: targetRole,
          already_member: true,
          upgraded: true,
        };
      }

      return {
        trip_id: invite.trip_id,
        role: currentRole,
        already_member: true,
        upgraded: false,
      };
    }

    if (isMemberCapReached(invite.trip_id, userId)) {
      return reply
        .code(403)
        .send({ error: 'Eingeschränkter Modus - Maximal drei Nutzer pro Urlaub' });
    }

    db.transaction(() => {
      db.prepare(
        'INSERT OR IGNORE INTO trip_members (trip_id, user_id, role, created_at) VALUES (?, ?, ?, ?)'
      ).run(invite.trip_id, userId, invite.role, new Date().toISOString());

      if (invite.role !== 'guest') {
        ensureAccessibleBudgetForMember(invite.trip_id, userId);
      }
    })();
    recordActivity(invite.trip_id, 'members', userId, 'member_added', userId);

    reply.code(201);
    return {
      trip_id: invite.trip_id,
      role: invite.role,
      already_member: false,
      upgraded: false,
    };
  });
};
