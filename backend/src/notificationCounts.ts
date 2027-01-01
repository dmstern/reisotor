import { db } from './db/index.js';
import { isActivityGuestVisible } from './activity.js';
import type { TripRole } from './tripAccess.js';

export const MAX_NOTIFICATIONS = 50;

interface GuestActivityCandidateRow {
  id: number;
  trip_id: number;
  domain: string;
  entity_id: number | null;
  action: string;
  created_at: string;
  read: 0 | 1;
}

interface NotificationWindowRow {
  created_at: string;
  read: 0 | 1;
}

const stmtGuestActivityCandidates = db.prepare(
  `SELECT trip_activity.id, trip_activity.trip_id, trip_activity.domain, trip_activity.entity_id,
          trip_activity.action, trip_activity.created_at,
          CASE WHEN notification_reads.user_id IS NULL THEN 0 ELSE 1 END AS read
   FROM trip_activity
   JOIN users ON users.id = trip_activity.actor_user_id
   LEFT JOIN notification_reads
     ON notification_reads.activity_id = trip_activity.id AND notification_reads.user_id = ?
   WHERE trip_activity.trip_id = ?
     AND trip_activity.actor_user_id != ?
     AND trip_activity.domain IN ('diary', 'spots', 'ideas', 'photos')
   ORDER BY trip_activity.created_at DESC`
);

const stmtMemberActivityWindow = db.prepare(
  `SELECT trip_activity.created_at,
          CASE WHEN notification_reads.user_id IS NULL THEN 0 ELSE 1 END AS read
   FROM trip_activity
   JOIN users ON users.id = trip_activity.actor_user_id
   LEFT JOIN notification_reads
     ON notification_reads.activity_id = trip_activity.id AND notification_reads.user_id = ?
   WHERE trip_activity.trip_id = ? AND trip_activity.actor_user_id != ?
   ORDER BY trip_activity.created_at DESC
   LIMIT ?`
);

const stmtMemberReminderWindow = db.prepare(
  `SELECT created_at,
          CASE WHEN read_at IS NULL THEN 0 ELSE 1 END AS read
   FROM user_reminders
   WHERE user_id = ? AND trip_id = ? AND in_app_visible = 1
   ORDER BY created_at DESC
   LIMIT ?`
);

const stmtUserTripMemberships = db.prepare(
  'SELECT trip_id, role FROM trip_members WHERE user_id = ?'
);

/** Zählt ungelesene Benachrichtigungen für einen Urlaub exakt im selben Fenster
 *  (MAX_NOTIFICATIONS) und mit derselben Gast-Filterung wie GET /notifications. */
export function countUnreadNotificationsForTrip(
  tripId: number,
  userId: number,
  role: TripRole | null
): number {
  if (!role) {
    return 0;
  }

  if (role === 'guest') {
    let visibleCount = 0;
    let unreadCount = 0;

    for (const row of stmtGuestActivityCandidates.iterate(
      userId,
      tripId,
      userId
    ) as IterableIterator<GuestActivityCandidateRow>) {
      if (!isActivityGuestVisible(row)) {
        continue;
      }

      visibleCount++;

      if (row.read === 0) {
        unreadCount++;
      }

      if (visibleCount >= MAX_NOTIFICATIONS) {
        break;
      }
    }

    return unreadCount;
  }

  const activityRows = stmtMemberActivityWindow.all(
    userId,
    tripId,
    userId,
    MAX_NOTIFICATIONS
  ) as NotificationWindowRow[];
  const reminderRows = stmtMemberReminderWindow.all(
    userId,
    tripId,
    MAX_NOTIFICATIONS
  ) as NotificationWindowRow[];

  const merged = [...activityRows, ...reminderRows]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, MAX_NOTIFICATIONS);

  let unreadCount = 0;

  for (const row of merged) {
    if (row.read === 0) {
      unreadCount++;
    }
  }

  return unreadCount;
}

export function getUnreadNotificationCountsByTrip(userId: number): Record<number, number> {
  const memberships = stmtUserTripMemberships.all(userId) as { trip_id: number; role: TripRole }[];
  const byTrip: Record<number, number> = {};

  for (const membership of memberships) {
    byTrip[membership.trip_id] = countUnreadNotificationsForTrip(
      membership.trip_id,
      userId,
      membership.role
    );
  }

  return byTrip;
}
