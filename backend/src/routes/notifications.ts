import type { FastifyPluginAsync } from 'fastify';
import { db } from '../db/index.js';
import { isTripGuest, requireTripMember } from '../tripAccess.js';
import { isActivityGuestVisible } from '../activity.js';
import {
  changedFieldLabels,
  filterGuestVisibleChangedFields,
  formatActivityActionLabel,
  parseChangedFields,
} from '../activityFields.js';
import {
  DOMAIN_LABEL,
  ACTION_LABEL,
  getEmailPreferences,
  setEmailPreferences,
  PUSH_PREFERENCE_DOMAINS,
  type PushPreferenceDomain,
} from '../push.js';
import { MAX_NOTIFICATIONS, getUnreadNotificationCountsByTrip } from '../notificationCounts.js';

interface NotificationRow {
  id: number;
  trip_id: number;
  domain: string;
  entity_id: number | null;
  action: string;
  actor_user_id: number;
  created_at: string;
  changed_fields: string | null;
  actor_username: string;
  actor_avatar: string | null;
  read: 0 | 1;
}

interface ReminderRow {
  id: number;
  trip_id: number;
  kind: string;
  domain: string;
  entity_id: number | null;
  title: string;
  body: string;
  target_url: string | null;
  read_at: string | null;
  created_at: string;
}

function toActivityNotification(row: NotificationRow, guestOnly = false) {
  const rawFields = parseChangedFields(row.changed_fields);
  const changedFields = guestOnly ? filterGuestVisibleChangedFields(rawFields) : rawFields;
  const fieldLabels = changedFieldLabels(changedFields);

  return {
    id: row.id,
    kind: 'activity' as const,
    trip_id: row.trip_id,
    domain: row.domain,
    entity_id: row.entity_id,
    action: row.action,
    created_at: row.created_at,
    actor: { id: row.actor_user_id, username: row.actor_username, avatar: row.actor_avatar },
    domain_label: DOMAIN_LABEL[row.domain] ?? row.domain,
    action_label: formatActivityActionLabel(row.action, changedFields, ACTION_LABEL),
    changed_fields: changedFields,
    changed_field_labels: fieldLabels,
    read: !!row.read,
  };
}

function toReminderNotification(row: ReminderRow) {
  return {
    id: row.id,
    kind: 'reminder' as const,
    reminder_kind: row.kind,
    trip_id: row.trip_id,
    domain: row.domain,
    entity_id: row.entity_id,
    action: row.kind,
    created_at: row.created_at,
    actor: null,
    domain_label: DOMAIN_LABEL[row.domain] ?? row.domain,
    action_label: '',
    title: row.title,
    body: row.body,
    target_url: row.target_url,
    read: row.read_at != null,
  };
}

// Notification-Inbox (#97 & #1029): liefert vereinheitlicht Aktivitäten anderer Mitglieder
// (kind: 'activity') und persönliche In-App-Erinnerungen (kind: 'reminder', in_app_visible = 1).
export const notificationsRoutes: FastifyPluginAsync = async (app) => {
  app.get('/notifications/unread-summary', async (req) => {
    return { by_trip: getUnreadNotificationCountsByTrip(req.session.userId!) };
  });

  app.get<{ Querystring: { trip_id?: string } }>('/notifications', async (req, reply) => {
    if (!requireTripMember(reply, req.query.trip_id, req.session.userId)) {
      return;
    }

    const guestOnly = isTripGuest(Number(req.query.trip_id), req.session.userId!);

    if (guestOnly) {
      const candidateRows = db
        .prepare(
          `SELECT trip_activity.*, users.username AS actor_username, users.avatar AS actor_avatar,
                  CASE WHEN notification_reads.user_id IS NULL THEN 0 ELSE 1 END AS read
           FROM trip_activity
           JOIN users ON users.id = trip_activity.actor_user_id
           LEFT JOIN notification_reads
             ON notification_reads.activity_id = trip_activity.id AND notification_reads.user_id = ?
           WHERE trip_activity.trip_id = ?
             AND trip_activity.actor_user_id != ?
             AND trip_activity.domain IN ('diary', 'spots', 'ideas', 'photos')
           ORDER BY trip_activity.created_at DESC`
        )
        .all(req.session.userId, req.query.trip_id, req.session.userId) as NotificationRow[];
      return candidateRows
        .filter((row) => isActivityGuestVisible(row))
        .slice(0, MAX_NOTIFICATIONS)
        .map((row) => toActivityNotification(row, true));
    }

    const activityRows = db
      .prepare(
        `SELECT trip_activity.*, users.username AS actor_username, users.avatar AS actor_avatar,
                CASE WHEN notification_reads.user_id IS NULL THEN 0 ELSE 1 END AS read
         FROM trip_activity
         JOIN users ON users.id = trip_activity.actor_user_id
         LEFT JOIN notification_reads
           ON notification_reads.activity_id = trip_activity.id AND notification_reads.user_id = ?
         WHERE trip_activity.trip_id = ? AND trip_activity.actor_user_id != ?
         ORDER BY trip_activity.created_at DESC
         LIMIT ?`
      )
      .all(
        req.session.userId,
        req.query.trip_id,
        req.session.userId,
        MAX_NOTIFICATIONS
      ) as NotificationRow[];

    const reminderRows = db
      .prepare(
        `SELECT id, trip_id, kind, domain, entity_id, title, body, target_url, read_at, created_at
         FROM user_reminders
         WHERE user_id = ? AND trip_id = ? AND in_app_visible = 1
         ORDER BY created_at DESC
         LIMIT ?`
      )
      .all(req.session.userId, req.query.trip_id, MAX_NOTIFICATIONS) as ReminderRow[];

    const merged = [
      ...activityRows.map((row) => toActivityNotification(row, false)),
      ...reminderRows.map(toReminderNotification),
    ].sort((a, b) => b.created_at.localeCompare(a.created_at));

    return merged.slice(0, MAX_NOTIFICATIONS);
  });

  app.post<{ Params: { id: string } }>('/notifications/reminders/:id/read', async (req, reply) => {
    const reminder = db
      .prepare('SELECT trip_id FROM user_reminders WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.session.userId) as { trip_id: number } | undefined;

    if (!reminder) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripMember(reply, reminder.trip_id, req.session.userId)) {
      return;
    }

    db.prepare(
      'UPDATE user_reminders SET read_at = COALESCE(read_at, ?) WHERE id = ? AND user_id = ?'
    ).run(new Date().toISOString(), req.params.id, req.session.userId);
    return reply.code(204).send();
  });

  app.post<{ Params: { id: string } }>('/notifications/:id/read', async (req, reply) => {
    const activity = db
      .prepare('SELECT trip_id, domain, entity_id, action FROM trip_activity WHERE id = ?')
      .get(req.params.id) as
      { trip_id: number; domain: string; entity_id: number | null; action: string } | undefined;

    if (!activity) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripMember(reply, activity.trip_id, req.session.userId)) {
      return;
    }

    if (isTripGuest(activity.trip_id, req.session.userId!) && !isActivityGuestVisible(activity)) {
      return reply.code(403).send({ error: 'Kein Zugriff auf diese Benachrichtigung' });
    }

    db.prepare(
      `INSERT INTO notification_reads (user_id, activity_id, read_at) VALUES (?, ?, ?)
       ON CONFLICT(user_id, activity_id) DO NOTHING`
    ).run(req.session.userId, req.params.id, new Date().toISOString());
    return reply.code(204).send();
  });

  app.post<{ Body: { trip_id?: number; domain?: string } }>(
    '/notifications/read-all',
    async (req, reply) => {
      const { trip_id, domain } = req.body ?? {};

      if (!requireTripMember(reply, trip_id, req.session.userId)) {
        return;
      }

      if (domain !== undefined && (typeof domain !== 'string' || domain.trim().length === 0)) {
        return reply.code(400).send({ error: 'Ungültige Domäne' });
      }

      const trimmedDomain = typeof domain === 'string' ? domain.trim() : null;
      const now = new Date().toISOString();

      if (trimmedDomain) {
        db.prepare(
          `INSERT INTO notification_reads (user_id, activity_id, read_at)
           SELECT ?, trip_activity.id, ?
           FROM trip_activity
           WHERE trip_activity.trip_id = ? AND trip_activity.actor_user_id != ? AND trip_activity.domain = ?
           ON CONFLICT(user_id, activity_id) DO NOTHING`
        ).run(req.session.userId, now, trip_id, req.session.userId, trimmedDomain);

        db.prepare(
          `UPDATE user_reminders
           SET read_at = ?
           WHERE user_id = ? AND trip_id = ? AND domain = ? AND in_app_visible = 1 AND read_at IS NULL`
        ).run(now, req.session.userId, trip_id, trimmedDomain);
      } else {
        db.prepare(
          `INSERT INTO notification_reads (user_id, activity_id, read_at)
           SELECT ?, trip_activity.id, ?
           FROM trip_activity
           WHERE trip_activity.trip_id = ? AND trip_activity.actor_user_id != ?
           ON CONFLICT(user_id, activity_id) DO NOTHING`
        ).run(req.session.userId, now, trip_id, req.session.userId);

        db.prepare(
          `UPDATE user_reminders
           SET read_at = ?
           WHERE user_id = ? AND trip_id = ? AND in_app_visible = 1 AND read_at IS NULL`
        ).run(now, req.session.userId, trip_id);
      }

      return reply.code(204).send();
    }
  );

  // E-Mail-Benachrichtigungs-Präferenzen (pro Nutzer:in)
  const getEmailPrefsHandler = async (req: { session: { userId?: number } }) => {
    return getEmailPreferences(req.session.userId!);
  };

  const putEmailPrefsHandler = async (
    req: { session: { userId?: number }; body?: Record<string, boolean> },
    reply: { code: (c: number) => { send: (o: unknown) => unknown } }
  ) => {
    const body = req.body ?? {};
    const knownDomains = new Set<string>(PUSH_PREFERENCE_DOMAINS);
    const prefs: Partial<Record<PushPreferenceDomain, boolean>> = {};

    for (const [domain, enabled] of Object.entries(body)) {
      if (!knownDomains.has(domain) || typeof enabled !== 'boolean') {
        return reply.code(400).send({ error: `Ungültige Präferenz: ${domain}` });
      }

      prefs[domain as PushPreferenceDomain] = enabled;
    }

    setEmailPreferences(req.session.userId!, prefs);
    return getEmailPreferences(req.session.userId!);
  };

  app.get('/notifications/email-preferences', getEmailPrefsHandler);
  app.put<{ Body: Record<string, boolean> }>(
    '/notifications/email-preferences',
    putEmailPrefsHandler
  );
};
