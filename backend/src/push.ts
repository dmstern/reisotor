import * as webpush from 'web-push';
import { db } from './db/index.js';
import { filterGuestVisibleChangedFields, formatActivityActionLabel } from './activityFields.js';
import { getEffectiveSetting, getInstanceSetting, setInstanceSetting } from './instanceSettings.js';
import { readBuildInfo } from './routes/buildInfo.js';
import { getAppUrl, isEmailConfigured, sendActivityEmail } from './utils/mailer.js';

export function ensureVapidConfigured(): boolean {
  const pub = getEffectiveSetting('vapid_public_key', 'VAPID_PUBLIC_KEY').trim();
  const priv = getEffectiveSetting('vapid_private_key', 'VAPID_PRIVATE_KEY').trim();
  const subject =
    getEffectiveSetting('vapid_subject', 'VAPID_SUBJECT', 'mailto:admin@example.com').trim() ||
    'mailto:admin@example.com';

  if (pub && priv) {
    try {
      webpush.setVapidDetails(subject, pub, priv);
      return true;
    } catch {
      return false;
    }
  }

  return false;
}

// Push ist optional: ohne gesetzte VAPID_*-Schlüssel bleibt die App voll funktionsfähig, nur ohne Push
ensureVapidConfigured();

export function getVapidPublicKey(): string | null {
  const pub = getEffectiveSetting('vapid_public_key', 'VAPID_PUBLIC_KEY').trim();
  return pub || null;
}

interface PushSubscriptionInput {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

interface PushSubscriptionRow {
  id: number;
  user_id: number;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export function saveSubscription(userId: number, sub: PushSubscriptionInput) {
  db.prepare(
    `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, created_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`
  ).run(userId, sub.endpoint, sub.keys.p256dh, sub.keys.auth, new Date().toISOString());
}

export function removeSubscription(endpoint: string, userId: number) {
  db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?').run(
    endpoint,
    userId
  );
}

// Alle Domänen und Optionen, für die Push-Präferenzen einstellbar sind: die 11 recordActivity()-
// Domänen, die Abreise-Erinnerung (departureReminders.ts), Versions-Updates ('version')
// sowie der Aktivitäts-Umfang ('activity_updates': true = alle Änderungen, false = nur neue Elemente).
export const PUSH_PREFERENCE_DOMAINS = [
  'schedule',
  'packing',
  'shopping',
  'todos',
  'spots',
  'ideas',
  'budget',
  'diary',
  'notes',
  'photos',
  'members',
  'departure',
  'version',
  'activity_updates',
] as const;
export type PushPreferenceDomain = (typeof PUSH_PREFERENCE_DOMAINS)[number];

interface PushPreferenceRow {
  domain: string;
  enabled: number;
}

/** Liefert die vollständige Präferenz-Map für alle bekannten Domänen - fehlende Zeilen (Domäne nie
 *  angefasst) werden als `true` aufgefüllt (siehe Kommentar an der Tabellendefinition in
 *  db/index.ts). */
export function getPushPreferences(userId: number): Record<PushPreferenceDomain, boolean> {
  const rows = db
    .prepare('SELECT domain, enabled FROM push_preferences WHERE user_id = ?')
    .all(userId) as PushPreferenceRow[];
  const byDomain = new Map(rows.map((row) => [row.domain, !!row.enabled]));
  return Object.fromEntries(
    PUSH_PREFERENCE_DOMAINS.map((domain) => [domain, byDomain.get(domain) ?? true])
  ) as Record<PushPreferenceDomain, boolean>;
}

/** Upsert je übergebenem Domain-Key (Teil- oder Vollmenge von PUSH_PREFERENCE_DOMAINS). */
export function setPushPreferences(
  userId: number,
  prefs: Partial<Record<PushPreferenceDomain, boolean>>
) {
  const stmt = db.prepare(
    `INSERT INTO push_preferences (user_id, domain, enabled) VALUES (?, ?, ?)
     ON CONFLICT(user_id, domain) DO UPDATE SET enabled = excluded.enabled`
  );

  for (const [domain, enabled] of Object.entries(prefs)) {
    if (enabled === undefined) {
      continue;
    }

    stmt.run(userId, domain, enabled ? 1 : 0);
  }
}

/** Liefert die vollständige E-Mail-Präferenz-Map für alle bekannten Domänen.
 *  Fehlende Zeilen bedeuten `false` (Opt-in-Prinzip für E-Mails). */
export function getEmailPreferences(userId: number): Record<PushPreferenceDomain, boolean> {
  const rows = db
    .prepare('SELECT domain, enabled FROM email_preferences WHERE user_id = ?')
    .all(userId) as PushPreferenceRow[];
  const byDomain = new Map(rows.map((row) => [row.domain, !!row.enabled]));
  return Object.fromEntries(
    PUSH_PREFERENCE_DOMAINS.map((domain) => [domain, byDomain.get(domain) ?? false])
  ) as Record<PushPreferenceDomain, boolean>;
}

/** Upsert je übergebenem Domain-Key für E-Mail-Präferenzen. */
export function setEmailPreferences(
  userId: number,
  prefs: Partial<Record<PushPreferenceDomain, boolean>>
) {
  const stmt = db.prepare(
    `INSERT INTO email_preferences (user_id, domain, enabled) VALUES (?, ?, ?)
     ON CONFLICT(user_id, domain) DO UPDATE SET enabled = excluded.enabled`
  );

  for (const [domain, enabled] of Object.entries(prefs)) {
    if (enabled === undefined) {
      continue;
    }

    stmt.run(userId, domain, enabled ? 1 : 0);
  }
}

// Exportiert (statt modul-privat wie ursprünglich), da routes/notifications.ts dieselben Labels für
// die Notification-Inbox (#97) braucht - eine einzige Übersetzungsstelle statt zweier
// auseinanderlaufender Kopien.
export const DOMAIN_LABEL: Record<string, string> = {
  schedule: 'Kalender',
  packing: 'Packliste',
  shopping: 'Einkaufsliste',
  todos: 'ToDos',
  spots: 'Spots',
  ideas: 'Touren',
  travel: 'Reise',
  budget: 'Budget',
  diary: 'Tagebuch',
  notes: 'Notizen',
  photos: 'Fotos',
  members: 'Mitglieder',
  departure: 'Abreise',
  weather: 'Wetter',
  version: 'Neue Versionen',
};

export const ACTION_LABEL: Record<string, string> = {
  created: 'etwas hinzugefügt',
  updated: 'etwas geändert',
  deleted: 'etwas gelöscht',
  restored: 'etwas wiederhergestellt',
  member_added: 'jemanden eingeladen',
  member_removed: 'jemanden entfernt',
  member_role_updated: 'eine Rolle geändert',
  member_left: 'den Urlaub verlassen',
  invite_link_updated: 'den Einladungslink geändert',
  invite_link_regenerated: 'den Einladungslink erneuert',
  attachment_added: 'einen Anhang hinzugefügt',
  attachment_deleted: 'einen Anhang entfernt',
  'track-shared': 'einen GPS-Track geteilt',
  liked: 'etwas geliked',
  commented: 'einen Kommentar hinterlassen',
};

interface ActivityPushInfo {
  domain: string;
  action: string;
  tripName: string;
  actorUsername: string;
  guestVisible?: boolean;
  changedFields?: string[];
}

export const NEW_ELEMENT_ACTIONS = new Set([
  'created',
  'member_added',
  'attachment_added',
  'create_category',
]);

/** Gemeinsamer Versand-Kern für alle Urlaub-bezogenen Push-Auslöser dieser Datei
 *  (Aktivitäts-Benachrichtigungen hier UND departureReminders.ts's Abreise-Erinnerungen):
 *  lädt die Abos aller Urlaub-Mitglieder (optional abzüglich einer ausschließenden user_id,
 *  z. B. der auslösenden Aktivitäts-Akteurin), gefiltert per LEFT JOIN auf push_preferences
 *  nach der jeweiligen Empfänger:in-Präferenz für `domain` sowie bei Updates/Änderungen
 *  ('isUpdate = true') zusätzlich nach der 'activity_updates'-Präferenz (fehlende Zeile = aktiviert).
 *  Verschickt denselben JSON-Payload an jedes verbleibende Abo. Tote Abonnements räumt sich hier
 *  selbst auf. Best-effort - wirft nie, ruft nie process.exit o. Ä. */
export interface SendTripNotificationOptions {
  excludeUserId?: number;
  isUpdate?: boolean;
  includeGuests?: boolean;
  guestPayload?: Record<string, unknown>;
  guestBody?: string;
}

export async function sendPushToTripMembers(
  tripId: number,
  payload: Record<string, unknown>,
  domain: PushPreferenceDomain,
  options: SendTripNotificationOptions = {}
) {
  const { excludeUserId, isUpdate = false, includeGuests = false, guestPayload } = options;

  if (!ensureVapidConfigured()) {
    return;
  }

  const guestFilter = includeGuests ? '' : "AND trip_members.role != 'guest'";

  type ScopedPushSubscriptionRow = PushSubscriptionRow & { member_role: string };

  function getPushSubscriptions(): ScopedPushSubscriptionRow[] {
    if (isUpdate) {
      if (excludeUserId != null) {
        return db
          .prepare(
            `SELECT push_subscriptions.*, trip_members.role AS member_role FROM push_subscriptions
             JOIN trip_members ON trip_members.user_id = push_subscriptions.user_id
             LEFT JOIN push_preferences pref_domain ON pref_domain.user_id = push_subscriptions.user_id
               AND pref_domain.domain = ?
             LEFT JOIN push_preferences pref_updates ON pref_updates.user_id = push_subscriptions.user_id
               AND pref_updates.domain = 'activity_updates'
             WHERE trip_members.trip_id = ? AND push_subscriptions.user_id != ?
               ${guestFilter}
               AND (pref_domain.enabled IS NULL OR pref_domain.enabled = 1)
               AND (pref_updates.enabled IS NULL OR pref_updates.enabled = 1)`
          )
          .all(domain, tripId, excludeUserId) as ScopedPushSubscriptionRow[];
      }

      return db
        .prepare(
          `SELECT push_subscriptions.*, trip_members.role AS member_role FROM push_subscriptions
           JOIN trip_members ON trip_members.user_id = push_subscriptions.user_id
           LEFT JOIN push_preferences pref_domain ON pref_domain.user_id = push_subscriptions.user_id
             AND pref_domain.domain = ?
           LEFT JOIN push_preferences pref_updates ON pref_updates.user_id = push_subscriptions.user_id
             AND pref_updates.domain = 'activity_updates'
           WHERE trip_members.trip_id = ?
             ${guestFilter}
             AND (pref_domain.enabled IS NULL OR pref_domain.enabled = 1)
             AND (pref_updates.enabled IS NULL OR pref_updates.enabled = 1)`
        )
        .all(domain, tripId) as ScopedPushSubscriptionRow[];
    }

    if (excludeUserId != null) {
      return db
        .prepare(
          `SELECT push_subscriptions.*, trip_members.role AS member_role FROM push_subscriptions
           JOIN trip_members ON trip_members.user_id = push_subscriptions.user_id
           LEFT JOIN push_preferences pref_domain ON pref_domain.user_id = push_subscriptions.user_id
             AND pref_domain.domain = ?
           WHERE trip_members.trip_id = ? AND push_subscriptions.user_id != ?
             ${guestFilter}
             AND (pref_domain.enabled IS NULL OR pref_domain.enabled = 1)`
        )
        .all(domain, tripId, excludeUserId) as ScopedPushSubscriptionRow[];
    }

    return db
      .prepare(
        `SELECT push_subscriptions.*, trip_members.role AS member_role FROM push_subscriptions
         JOIN trip_members ON trip_members.user_id = push_subscriptions.user_id
         LEFT JOIN push_preferences pref_domain ON pref_domain.user_id = push_subscriptions.user_id
           AND pref_domain.domain = ?
         WHERE trip_members.trip_id = ?
           ${guestFilter}
           AND (pref_domain.enabled IS NULL OR pref_domain.enabled = 1)`
      )
      .all(domain, tripId) as ScopedPushSubscriptionRow[];
  }

  const subs = getPushSubscriptions();

  if (!subs.length) {
    return;
  }

  if (!ensureVapidConfigured()) {
    return;
  }

  const memberBody = JSON.stringify(payload);
  const guestSerialized = guestPayload ? JSON.stringify(guestPayload) : memberBody;
  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          sub.member_role === 'guest' ? guestSerialized : memberBody
        );
      } catch (err) {
        const statusCode = (err as { statusCode?: number }).statusCode;

        const HTTP_GONE = 410;

        if (statusCode === 404 || statusCode === HTTP_GONE) {
          db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(sub.endpoint);
        }
      }
    })
  );
}

/** Versendet eine Benachrichtigung an alle Push-Abonnenten, die eine gegebene Domäne (z. B. 'version')
 *  nicht abgewählt haben. */
export async function sendPushToAllSubscribers(
  payload: Record<string, unknown>,
  domain: PushPreferenceDomain
) {
  if (!ensureVapidConfigured()) {
    return;
  }

  const subs = db
    .prepare(
      `SELECT push_subscriptions.* FROM push_subscriptions
       LEFT JOIN push_preferences ON push_preferences.user_id = push_subscriptions.user_id
         AND push_preferences.domain = ?
       WHERE (push_preferences.enabled IS NULL OR push_preferences.enabled = 1)`
    )
    .all(domain) as PushSubscriptionRow[];

  if (!subs.length) {
    return;
  }

  if (!ensureVapidConfigured()) {
    return;
  }

  const body = JSON.stringify(payload);
  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          body
        );
      } catch (err) {
        const statusCode = (err as { statusCode?: number }).statusCode;

        const HTTP_GONE = 410;

        if (statusCode === 404 || statusCode === HTTP_GONE) {
          db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(sub.endpoint);
        }
      }
    })
  );
}

/** Versendet eine Benachrichtigung über ein neues App-Release an alle interessierten Nutzer:innen. */
export async function sendVersionNotification(version: string, detail?: string) {
  const payload = {
    title: `Reisotor · Version v${version}`,
    body: detail ?? 'Eine neue Version von Reisotor steht bereit!',
    url: '/settings?tab=about',
  };
  await sendPushToAllSubscribers(payload, 'version');
  await sendEmailToAllSubscribers(
    {
      title: payload.title,
      body: payload.body,
      actionUrl: `${getAppUrl()}/settings?tab=about`,
      actionLabel: 'Versionshinweise ansehen',
    },
    'version'
  );
}

/** Versendet eine Push-Benachrichtigung an alle Administrator:innen (z. B. bei neuen Kontaktanfragen). */
export async function sendPushToAdmins(payload: Record<string, unknown>) {
  if (!ensureVapidConfigured()) {
    return;
  }

  const subs = db
    .prepare(
      `SELECT push_subscriptions.* FROM push_subscriptions
       JOIN users ON users.id = push_subscriptions.user_id
       WHERE users.is_admin = 1`
    )
    .all() as PushSubscriptionRow[];

  if (!subs.length) {
    return;
  }

  const body = JSON.stringify(payload);
  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          body
        );
      } catch (err) {
        const statusCode = (err as { statusCode?: number }).statusCode;

        const HTTP_GONE = 410;

        if (statusCode === 404 || statusCode === HTTP_GONE) {
          db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(sub.endpoint);
        }
      }
    })
  );
}

/** Prüft beim Server-Start, ob eine neue Version ausgerollt wurde, und benachrichtigt Abonnenten einmalig. */
export async function checkVersionNotification() {
  const info = readBuildInfo();

  if (!info.version) {
    return;
  }

  const currentVersion = info.version;
  const lastNotified = getInstanceSetting('last_notified_version');

  if (!lastNotified) {
    // Bei erstem Start keine Spam-Benachrichtigung für die bestehende Version
    setInstanceSetting('last_notified_version', currentVersion);
    return;
  }

  if (lastNotified === currentVersion) {
    return;
  }

  const detail = info.changelog?.notes?.[0];
  await sendVersionNotification(currentVersion, detail);
  setInstanceSetting('last_notified_version', currentVersion);
}

/** Versendet Aktivitäts-E-Mails an Mitglieder des Urlaubs, die E-Mail-Benachrichtigungen für die
 *  entsprechende Domäne aktiviert haben (Opt-in, gefiltert nach email_preferences). */
export async function sendEmailToTripMembers(
  tripId: number,
  params: { title: string; body: string; tripId: number; tripName: string },
  domain: PushPreferenceDomain,
  options: SendTripNotificationOptions = {}
) {
  const { excludeUserId, isUpdate = false, includeGuests = false, guestBody } = options;

  if (!isEmailConfigured()) {
    return;
  }

  const guestFilter = includeGuests ? '' : "AND trip_members.role != 'guest'";

  type EmailRecipientRow = { id: number; email: string; username: string; member_role: string };

  function getEmailRecipients(): EmailRecipientRow[] {
    if (isUpdate) {
      if (excludeUserId != null) {
        return db
          .prepare(
            `SELECT users.id, users.email, users.username, trip_members.role AS member_role FROM users
             JOIN trip_members ON trip_members.user_id = users.id
             JOIN email_preferences pref_domain ON pref_domain.user_id = users.id
               AND pref_domain.domain = ? AND pref_domain.enabled = 1
             LEFT JOIN email_preferences pref_updates ON pref_updates.user_id = users.id
               AND pref_updates.domain = 'activity_updates'
             WHERE trip_members.trip_id = ? AND users.id != ?
               ${guestFilter}
               AND users.email IS NOT NULL AND users.email != ''
               AND (pref_updates.enabled IS NULL OR pref_updates.enabled = 1)`
          )
          .all(domain, tripId, excludeUserId) as EmailRecipientRow[];
      }

      return db
        .prepare(
          `SELECT users.id, users.email, users.username, trip_members.role AS member_role FROM users
           JOIN trip_members ON trip_members.user_id = users.id
           JOIN email_preferences pref_domain ON pref_domain.user_id = users.id
             AND pref_domain.domain = ? AND pref_domain.enabled = 1
           LEFT JOIN email_preferences pref_updates ON pref_updates.user_id = users.id
             AND pref_updates.domain = 'activity_updates'
           WHERE trip_members.trip_id = ?
             ${guestFilter}
             AND users.email IS NOT NULL AND users.email != ''
             AND (pref_updates.enabled IS NULL OR pref_updates.enabled = 1)`
        )
        .all(domain, tripId) as EmailRecipientRow[];
    }

    if (excludeUserId != null) {
      return db
        .prepare(
          `SELECT users.id, users.email, users.username, trip_members.role AS member_role FROM users
           JOIN trip_members ON trip_members.user_id = users.id
           JOIN email_preferences pref_domain ON pref_domain.user_id = users.id
             AND pref_domain.domain = ? AND pref_domain.enabled = 1
           WHERE trip_members.trip_id = ? AND users.id != ?
             ${guestFilter}
             AND users.email IS NOT NULL AND users.email != ''`
        )
        .all(domain, tripId, excludeUserId) as EmailRecipientRow[];
    }

    return db
      .prepare(
        `SELECT users.id, users.email, users.username, trip_members.role AS member_role FROM users
         JOIN trip_members ON trip_members.user_id = users.id
         JOIN email_preferences pref_domain ON pref_domain.user_id = users.id
           AND pref_domain.domain = ? AND pref_domain.enabled = 1
         WHERE trip_members.trip_id = ?
           ${guestFilter}
           AND users.email IS NOT NULL AND users.email != ''`
      )
      .all(domain, tripId) as EmailRecipientRow[];
  }

  const users = getEmailRecipients();

  if (!users.length) {
    return;
  }

  await Promise.all(
    users.map(async (recipient) => {
      try {
        await sendActivityEmail({
          to: recipient.email,
          username: recipient.username,
          tripId,
          tripName: params.tripName,
          title: params.title,
          body: recipient.member_role === 'guest' && guestBody ? guestBody : params.body,
        });
      } catch (err) {
        console.warn(`[Mailer] Activity-Mail an ${recipient.email} fehlgeschlagen:`, err);
      }
    })
  );
}

/** Versendet eine E-Mail an alle Nutzer:innen, die eine gegebene Domäne (z. B. 'version')
 *  in ihren E-Mail-Präferenzen aktiviert haben (Opt-in). */
export async function sendEmailToAllSubscribers(
  params: { title: string; body: string; actionUrl?: string; actionLabel?: string },
  domain: PushPreferenceDomain
) {
  if (!isEmailConfigured()) {
    return;
  }

  const users = db
    .prepare(
      `SELECT users.id, users.email, users.username FROM users
       JOIN email_preferences ON email_preferences.user_id = users.id
         AND email_preferences.domain = ? AND email_preferences.enabled = 1
       WHERE users.email IS NOT NULL AND users.email != ''`
    )
    .all(domain) as { id: number; email: string; username: string }[];

  if (!users.length) {
    return;
  }

  await Promise.all(
    users.map(async (recipient) => {
      try {
        await sendActivityEmail({
          to: recipient.email,
          username: recipient.username,
          title: params.title,
          body: params.body,
          actionUrl: params.actionUrl,
          actionLabel: params.actionLabel,
        });
      } catch (err) {
        console.warn(`[Mailer] Benachrichtigungs-Mail an ${recipient.email} fehlgeschlagen:`, err);
      }
    })
  );
}

/** Versendet eine Push-Benachrichtigung direkt an alle aktiven Abos einer einzelnen Nutzer:in
 *  (z. B. für persönliche Erinnerungen aus reminders.ts). Räumt tote Abos (404/410) selbst auf. */
export async function sendPushToUser(userId: number, payload: Record<string, unknown>) {
  if (!ensureVapidConfigured()) {
    return;
  }

  const subs = db
    .prepare('SELECT * FROM push_subscriptions WHERE user_id = ?')
    .all(userId) as PushSubscriptionRow[];

  if (!subs.length) {
    return;
  }

  const body = JSON.stringify(payload);
  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          body
        );
      } catch (err) {
        const statusCode = (err as { statusCode?: number }).statusCode;
        const HTTP_GONE = 410;

        if (statusCode === 404 || statusCode === HTTP_GONE) {
          db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(sub.endpoint);
        }
      }
    })
  );
}

/** Versendet eine Benachrichtigungs-E-Mail direkt an eine einzelne Nutzer:in (z. B. Erinnerungen). */
export async function sendEmailToUser(
  userId: number,
  params: {
    title: string;
    body: string;
    tripId?: number;
    tripName?: string;
    actionUrl?: string;
    actionLabel?: string;
  }
) {
  if (!isEmailConfigured()) {
    return;
  }

  const user = db
    .prepare("SELECT email, username FROM users WHERE id = ? AND email IS NOT NULL AND email != ''")
    .get(userId) as { email: string; username: string } | undefined;

  if (!user) {
    return;
  }

  try {
    await sendActivityEmail({
      to: user.email,
      username: user.username,
      tripId: params.tripId,
      tripName: params.tripName,
      title: params.title,
      body: params.body,
      actionUrl: params.actionUrl,
      actionLabel: params.actionLabel,
    });
  } catch (err) {
    console.warn(`[Mailer] Erinnerungs-Mail an ${user.email} fehlgeschlagen:`, err);
  }
}

/** Best-effort – wird von activity.ts's recordActivity() nach jeder Mutation angestoßen, blockiert
 *  die auslösende Route nie (siehe dortiger .catch()). */
export async function notifyTripMembers(
  tripId: number,
  excludeUserId: number,
  info: ActivityPushInfo
) {
  const domainLabel = DOMAIN_LABEL[info.domain] ?? info.domain;
  const pushTitle = `${domainLabel} · ${info.tripName}`;
  const includeGuests = info.guestVisible ?? false;
  const allFields = info.changedFields ?? [];
  const memberActionLabel = formatActivityActionLabel(info.action, allFields, ACTION_LABEL);
  const memberBody = `${info.actorUsername} hat ${memberActionLabel}`;
  const guestActionLabel = formatActivityActionLabel(
    info.action,
    filterGuestVisibleChangedFields(allFields),
    ACTION_LABEL
  );
  const guestBody = `${info.actorUsername} hat ${guestActionLabel}`;
  const isUpdate = !NEW_ELEMENT_ACTIONS.has(info.action);
  await sendPushToTripMembers(
    tripId,
    { title: pushTitle, body: memberBody, tripId },
    info.domain as PushPreferenceDomain,
    {
      excludeUserId,
      isUpdate,
      includeGuests,
      guestPayload: includeGuests ? { title: pushTitle, body: guestBody, tripId } : undefined,
    }
  );
  await sendEmailToTripMembers(
    tripId,
    { title: domainLabel, body: memberBody, tripId, tripName: info.tripName },
    info.domain as PushPreferenceDomain,
    {
      excludeUserId,
      isUpdate,
      includeGuests,
      guestBody: includeGuests ? guestBody : undefined,
    }
  );
}
