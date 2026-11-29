import type { FastifyPluginAsync } from 'fastify';
import bcrypt from 'bcrypt';
import crypto from 'node:crypto';
import { db, hasColumn, hasTable, purgeAttachmentsForEntities } from '../db/index.js';
import {
  isUserAdmin,
  isUserRestricted,
  getRegistrationMode,
  setRegistrationMode,
  type RegistrationMode,
} from '../registrationConfig.js';
import {
  getAppUrl,
  isEmailConfigured,
  isEmailVerificationRequired,
  sendPasswordResetEmail,
  sendVerificationEmail,
} from '../utils/mailer.js';

interface UserRow {
  id: number;
  username: string;
  email?: string | null;
  password_hash: string;
  avatar: string;
  is_admin: number;
  is_restricted: number;
  must_change_password: number;
  is_email_verified?: number;
  last_login_at?: string | null;
  is_locked?: number;
}

interface CreateUserBody {
  username: string;
  email?: string;
  password: string;
  avatar?: string;
  is_admin?: boolean;
  is_restricted?: boolean;
  role?: 'admin' | 'plus' | 'restricted';
}

interface ToggleAdminBody {
  is_admin: boolean;
}

interface ToggleRestrictedBody {
  is_restricted: boolean;
}

interface ChangeRoleBody {
  role: 'admin' | 'plus' | 'restricted';
}

interface ToggleLockBody {
  is_locked: boolean;
}

interface RegistrationModeBody {
  registrationMode: RegistrationMode;
}

interface AvatarBody {
  avatar: string;
}

interface UsernameBody {
  username: string;
}

interface EmailBody {
  email: string;
}

interface PasswordBody {
  currentPassword: string;
  newPassword: string;
}

interface IconSettingsBody {
  settings: Record<string, unknown>;
}

interface AppSettingsBody {
  settings: Record<string, unknown>;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const usersRoutes: FastifyPluginAsync = async (app) => {
  app.get('/users', async (req) => {
    const admin = isUserAdmin(req.session.userId);

    if (admin) {
      const rows = db
        .prepare(
          'SELECT id, username, email, avatar, is_admin, is_restricted, must_change_password, is_email_verified, last_login_at, is_locked FROM users ORDER BY id'
        )
        .all() as UserRow[];
      return rows.map((userRow) => {
        const restricted = isUserRestricted(userRow.id);
        return {
          id: userRow.id,
          username: userRow.username,
          email: userRow.email ?? null,
          avatar: userRow.avatar,
          is_admin: Boolean(userRow.is_admin),
          is_restricted: restricted,
          restricted,
          must_change_password: Boolean(userRow.must_change_password),
          is_email_verified: userRow.is_email_verified !== 0,
          last_login_at: userRow.last_login_at ?? null,
          is_locked: Boolean(userRow.is_locked),
        };
      });
    }

    return db.prepare('SELECT id, username, avatar FROM users ORDER BY id').all();
  });

  // Autocomplete für die Einladen-Suche (TripPermissionsSettings.vue) – durchsucht ALLE
  // registrierten Nutzer:innen (nicht nur Mitglieder des aktuellen Urlaubs, sonst ließe sich
  // niemand Neues finden/einladen) nach Benutzername oder E-Mail. `trip_id` blendet bereits
  // eingeladene Mitglieder aus dem Ergebnis aus, damit man sie nicht versehentlich doppelt
  // vorschlägt. Mindestens 2 Zeichen, um bei jedem Tastendruck nicht die gesamte Nutzerliste
  // zurückzugeben.
  app.get<{ Querystring: { q?: string; trip_id?: string } }>('/users/search', async (req) => {
    const query = (req.query.q ?? '').trim();

    if (query.length < 2) {
      return [];
    }

    const escaped = query.replace(/[%_\\]/g, '\\$&');
    const like = `%${escaped}%`;
    const excludeTripId = req.query.trip_id ? Number(req.query.trip_id) : null;
    return db
      .prepare(
        `SELECT id, username, avatar FROM users
         WHERE (username LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\')
           AND (? IS NULL OR id NOT IN (SELECT user_id FROM trip_members WHERE trip_id = ?))
         ORDER BY username COLLATE NOCASE
         LIMIT 10`
      )
      .all(like, like, excludeTripId, excludeTripId);
  });

  // Vom Admin neu angelegte Nutzer (Issue #224): setzt must_change_password = 1, sodass die Person
  // beim ersten Login zur Passwortänderung aufgefordert wird.
  app.post<{ Body: CreateUserBody }>('/users', async (req, reply) => {
    if (!isUserAdmin(req.session.userId)) {
      return reply.code(403).send({ error: 'Nur Administrator:innen dürfen neue Nutzer anlegen' });
    }

    const {
      username,
      email,
      password,
      avatar,
      is_admin: isAdminInput,
      is_restricted: isRestrictedInput,
      role,
    } = req.body ?? {};

    if (!username?.trim() || !password) {
      return reply.code(400).send({ error: 'Benutzername und Passwort erforderlich' });
    }

    const MIN_PASSWORD_LENGTH = 6;

    if (password.length < MIN_PASSWORD_LENGTH) {
      return reply.code(400).send({ error: 'Passwort muss mindestens 6 Zeichen haben' });
    }

    if (email?.trim() && !EMAIL_PATTERN.test(email.trim())) {
      return reply.code(400).send({ error: 'Ungültige E-Mail-Adresse' });
    }

    if (role && role !== 'admin' && role !== 'plus' && role !== 'restricted') {
      return reply
        .code(400)
        .send({ error: 'Ungültige Rolle. Erlaubt sind: admin, plus, restricted' });
    }

    const trimmedUsername = username.trim();
    const trimmedEmail = email?.trim() || null;

    const existingUsername = db
      .prepare('SELECT id FROM users WHERE username = ?')
      .get(trimmedUsername);

    if (existingUsername) {
      return reply.code(409).send({ error: 'Benutzername bereits vergeben' });
    }

    if (trimmedEmail) {
      const existingEmail = db.prepare('SELECT id FROM users WHERE email = ?').get(trimmedEmail);

      if (existingEmail) {
        return reply.code(409).send({ error: 'E-Mail-Adresse wird bereits verwendet' });
      }
    }

    const hash = bcrypt.hashSync(password, 10);
    let isAdmin = 0;
    let isRestricted = 0;

    if (role) {
      isAdmin = role === 'admin' ? 1 : 0;
      isRestricted = role === 'restricted' ? 1 : 0;
    } else {
      isAdmin = isAdminInput ? 1 : 0;
      isRestricted = isRestrictedInput ? 1 : 0;
    }

    const mustChangePassword = 1;

    const result = db
      .prepare(
        'INSERT INTO users (username, email, password_hash, avatar, is_admin, is_restricted, must_change_password) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
      .run(
        trimmedUsername,
        trimmedEmail,
        hash,
        avatar ?? '🙂',
        isAdmin,
        isRestricted,
        mustChangePassword
      );
    const userId = result.lastInsertRowid as number;

    reply.code(201);
    const created = db
      .prepare(
        'SELECT id, username, email, avatar, is_admin, is_restricted, must_change_password FROM users WHERE id = ?'
      )
      .get(userId) as UserRow;
    const restricted = isUserRestricted(created.id);
    return {
      id: created.id,
      username: created.username,
      email: created.email ?? null,
      avatar: created.avatar,
      is_admin: Boolean(created.is_admin),
      is_restricted: restricted,
      restricted,
      must_change_password: Boolean(created.must_change_password),
    };
  });

  // Admin-Rolle ändern (Issue #224)
  app.put<{ Params: { id: string }; Body: ToggleAdminBody }>(
    '/users/:id/admin',
    async (req, reply) => {
      if (!isUserAdmin(req.session.userId)) {
        return reply
          .code(403)
          .send({ error: 'Nur Administrator:innen dürfen Admin-Rechte verwalten' });
      }

      const targetUserId = Number(req.params.id);
      const { is_admin: nextIsAdmin } = req.body ?? {};

      const targetUser = db
        .prepare('SELECT id, is_admin FROM users WHERE id = ?')
        .get(targetUserId) as { id: number; is_admin: number } | undefined;

      if (!targetUser) {
        return reply.code(404).send({ error: 'Nutzer nicht gefunden' });
      }

      // Schutz vor Aussperrung: Wenn man sich selbst Admin-Rechte entzieht, muss mindestens ein weiterer Admin existieren
      if (targetUserId === req.session.userId && !nextIsAdmin) {
        const adminCount = (
          db.prepare('SELECT COUNT(*) as count FROM users WHERE is_admin = 1').get() as {
            count: number;
          }
        ).count;

        if (adminCount <= 1) {
          return reply.code(400).send({
            error: 'Der letzte Administrator kann sich selbst die Admin-Rechte nicht entziehen',
          });
        }
      }

      // Wird jemand zum Admin gemacht, verliert er automatisch jegliche Einschränkung
      if (nextIsAdmin) {
        db.prepare('UPDATE users SET is_admin = 1, is_restricted = 0 WHERE id = ?').run(
          targetUserId
        );
      } else {
        db.prepare('UPDATE users SET is_admin = 0 WHERE id = ?').run(targetUserId);
      }

      const updated = db
        .prepare(
          'SELECT id, username, email, avatar, is_admin, is_restricted, must_change_password FROM users WHERE id = ?'
        )
        .get(targetUserId) as UserRow;
      const restricted = isUserRestricted(updated.id);
      return {
        id: updated.id,
        username: updated.username,
        email: updated.email ?? null,
        avatar: updated.avatar,
        is_admin: Boolean(updated.is_admin),
        is_restricted: restricted,
        restricted,
        must_change_password: Boolean(updated.must_change_password),
      };
    }
  );

  // Basis-Account / Vollzugriff Rolle umschalten
  app.put<{ Params: { id: string }; Body: ToggleRestrictedBody }>(
    '/users/:id/restricted',
    async (req, reply) => {
      if (!isUserAdmin(req.session.userId)) {
        return reply
          .code(403)
          .send({ error: 'Nur Administrator:innen dürfen Benutzerrechte verwalten' });
      }

      const targetUserId = Number(req.params.id);
      const { is_restricted: nextIsRestricted } = req.body ?? {};

      if (typeof nextIsRestricted !== 'boolean') {
        return reply.code(400).send({ error: 'is_restricted als Boolean erforderlich' });
      }

      const targetUser = db
        .prepare('SELECT id, is_admin, is_restricted FROM users WHERE id = ?')
        .get(targetUserId) as { id: number; is_admin: number; is_restricted: number } | undefined;

      if (!targetUser) {
        return reply.code(404).send({ error: 'Nutzer nicht gefunden' });
      }

      if (targetUserId === req.session.userId && nextIsRestricted) {
        return reply.code(400).send({
          error: 'Du kannst deinen eigenen Account nicht einschränken',
        });
      }

      if (targetUser.is_admin && nextIsRestricted) {
        return reply.code(400).send({
          error: 'Administrator-Accounts können nicht eingeschränkt werden',
        });
      }

      db.prepare('UPDATE users SET is_restricted = ? WHERE id = ?').run(
        nextIsRestricted ? 1 : 0,
        targetUserId
      );
      const updated = db
        .prepare(
          'SELECT id, username, email, avatar, is_admin, is_restricted, must_change_password FROM users WHERE id = ?'
        )
        .get(targetUserId) as UserRow;
      const restricted = isUserRestricted(updated.id);
      return {
        id: updated.id,
        username: updated.username,
        email: updated.email ?? null,
        avatar: updated.avatar,
        is_admin: Boolean(updated.is_admin),
        is_restricted: restricted,
        restricted,
        must_change_password: Boolean(updated.must_change_password),
      };
    }
  );

  // Benutzerrolle ändern (Admin, Plus, Basis-Konto)
  app.put<{ Params: { id: string }; Body: ChangeRoleBody }>(
    '/users/:id/role',
    async (req, reply) => {
      if (!isUserAdmin(req.session.userId)) {
        return reply
          .code(403)
          .send({ error: 'Nur Administrator:innen dürfen Benutzerrechte verwalten' });
      }

      const targetUserId = Number(req.params.id);
      const { role } = req.body ?? {};

      if (!role || (role !== 'admin' && role !== 'plus' && role !== 'restricted')) {
        return reply
          .code(400)
          .send({ error: 'Ungültige Rolle. Erlaubt sind: admin, plus, restricted' });
      }

      const targetUser = db
        .prepare('SELECT id, is_admin, is_restricted FROM users WHERE id = ?')
        .get(targetUserId) as { id: number; is_admin: number; is_restricted: number } | undefined;

      if (!targetUser) {
        return reply.code(404).send({ error: 'Nutzer nicht gefunden' });
      }

      // Schutz vor Aussperrung: Wenn man sich selbst Admin-Rechte entzieht, muss mindestens ein weiterer Admin existieren
      if (targetUserId === req.session.userId && role !== 'admin') {
        const adminCount = (
          db.prepare('SELECT COUNT(*) as count FROM users WHERE is_admin = 1').get() as {
            count: number;
          }
        ).count;

        if (adminCount <= 1) {
          return reply.code(400).send({
            error: 'Der letzte Administrator kann sich selbst die Admin-Rechte nicht entziehen',
          });
        }
      }

      // Schutz vor Selbst-Einschränkung
      if (targetUserId === req.session.userId && role === 'restricted') {
        return reply.code(400).send({
          error: 'Du kannst deinen eigenen Account nicht einschränken',
        });
      }

      if (role === 'admin') {
        db.prepare('UPDATE users SET is_admin = 1, is_restricted = 0 WHERE id = ?').run(
          targetUserId
        );
      } else if (role === 'plus') {
        db.prepare('UPDATE users SET is_admin = 0, is_restricted = 0 WHERE id = ?').run(
          targetUserId
        );
      } else if (role === 'restricted') {
        db.prepare('UPDATE users SET is_admin = 0, is_restricted = 1 WHERE id = ?').run(
          targetUserId
        );
      }

      const updated = db
        .prepare(
          'SELECT id, username, email, avatar, is_admin, is_restricted, must_change_password FROM users WHERE id = ?'
        )
        .get(targetUserId) as UserRow;
      const restricted = isUserRestricted(updated.id);
      return {
        id: updated.id,
        username: updated.username,
        email: updated.email ?? null,
        avatar: updated.avatar,
        is_admin: Boolean(updated.is_admin),
        is_restricted: restricted,
        restricted,
        must_change_password: Boolean(updated.must_change_password),
      };
    }
  );

  // Benutzerkonto sperren / entsperren
  app.put<{ Params: { id: string }; Body: ToggleLockBody }>(
    '/users/:id/lock',
    async (req, reply) => {
      if (!isUserAdmin(req.session.userId)) {
        return reply
          .code(403)
          .send({ error: 'Nur Administrator:innen dürfen Benutzerkonten sperren' });
      }

      const targetUserId = Number(req.params.id);
      const { is_locked: nextIsLocked } = req.body ?? {};

      if (typeof nextIsLocked !== 'boolean') {
        return reply.code(400).send({ error: 'is_locked als Boolean erforderlich' });
      }

      const targetUser = db
        .prepare('SELECT id, is_admin FROM users WHERE id = ?')
        .get(targetUserId) as { id: number; is_admin: number } | undefined;

      if (!targetUser) {
        return reply.code(404).send({ error: 'Nutzer nicht gefunden' });
      }

      if (targetUserId === req.session.userId && nextIsLocked) {
        return reply.code(400).send({
          error: 'Du kannst deinen eigenen Account nicht sperren',
        });
      }

      if (targetUser.is_admin && nextIsLocked) {
        return reply.code(400).send({
          error: 'Administrator-Accounts können nicht gesperrt werden',
        });
      }

      db.prepare('UPDATE users SET is_locked = ? WHERE id = ?').run(
        nextIsLocked ? 1 : 0,
        targetUserId
      );

      const updated = db
        .prepare(
          'SELECT id, username, email, avatar, is_admin, is_restricted, must_change_password, is_email_verified, last_login_at, is_locked FROM users WHERE id = ?'
        )
        .get(targetUserId) as UserRow;
      const restricted = isUserRestricted(updated.id);
      return {
        id: updated.id,
        username: updated.username,
        email: updated.email ?? null,
        avatar: updated.avatar,
        is_admin: Boolean(updated.is_admin),
        is_restricted: restricted,
        restricted,
        must_change_password: Boolean(updated.must_change_password),
        is_email_verified: updated.is_email_verified !== 0,
        last_login_at: updated.last_login_at ?? null,
        is_locked: Boolean(updated.is_locked),
      };
    }
  );

  // Registrierungsmodus abfragen (für Admins)
  app.get('/users/registration-mode', async (req, reply) => {
    if (!isUserAdmin(req.session.userId)) {
      return reply
        .code(403)
        .send({ error: 'Nur Administrator:innen dürfen den Registrierungsmodus einsehen' });
    }

    return { registrationMode: getRegistrationMode() };
  });

  // Registrierungsmodus ändern (für Admins)
  app.put<{ Body: RegistrationModeBody }>('/users/registration-mode', async (req, reply) => {
    if (!isUserAdmin(req.session.userId)) {
      return reply
        .code(403)
        .send({ error: 'Nur Administrator:innen dürfen den Registrierungsmodus ändern' });
    }

    const { registrationMode } = req.body ?? {};

    if (
      registrationMode !== 'off' &&
      registrationMode !== 'full' &&
      registrationMode !== 'restricted'
    ) {
      return reply.code(400).send({ error: 'Ungültiger Registrierungsmodus' });
    }

    setRegistrationMode(registrationMode);
    return { registrationMode: getRegistrationMode() };
  });

  // Nutzer löschen (Issue #224)
  app.delete<{ Params: { id: string } }>('/users/:id', async (req, reply) => {
    if (!isUserAdmin(req.session.userId)) {
      return reply.code(403).send({ error: 'Nur Administrator:innen dürfen Nutzer löschen' });
    }

    const targetUserId = Number(req.params.id);

    if (targetUserId === req.session.userId) {
      return reply.code(400).send({ error: 'Du kannst deinen eigenen Account nicht löschen' });
    }

    const targetUser = db.prepare('SELECT id FROM users WHERE id = ?').get(targetUserId);

    if (!targetUser) {
      return reply.code(404).send({ error: 'Nutzer nicht gefunden' });
    }

    const deleteUserTx = db.transaction((id: number) => {
      const safeSetNull = (table: string, column: string) => {
        if (hasTable(table) && hasColumn(table, column)) {
          db.prepare(`UPDATE ${table} SET ${column} = NULL WHERE ${column} = ?`).run(id);
        }
      };

      const safeDelete = (table: string, column: string) => {
        if (hasTable(table) && hasColumn(table, column)) {
          db.prepare(`DELETE FROM ${table} WHERE ${column} = ?`).run(id);
        }
      };

      // 1. SET NULL für optionale Nutzer-Referenzen
      safeSetNull('packing_items', 'assigned_to_user_id');
      safeSetNull('packing_items', 'owner_id');
      safeSetNull('shopping_items', 'assigned_to_user_id');
      safeSetNull('todo_items', 'assigned_to_user_id');
      safeSetNull('ideas', 'created_by');
      safeSetNull('ideas', 'suggested_by_user_id');
      safeSetNull('ideas', 'paid_by_user_id');
      safeSetNull('spots', 'created_by');
      safeSetNull('spots', 'paid_by_user_id');
      safeSetNull('notes', 'created_by');
      safeSetNull('budget_items', 'paid_by_user_id');
      safeSetNull('accommodation', 'paid_by_user_id');
      safeSetNull('trip_members', 'invited_by_user_id');

      // 2. Löschen abhängiger Zeilen in Verknüpfungstabellen ohne ON DELETE CASCADE
      safeDelete('trip_members', 'user_id');
      safeDelete('trip_activity', 'actor_user_id');
      safeDelete('sessions', 'user_id');
      safeDelete('attachments', 'uploaded_by');
      safeDelete('spot_likes', 'user_id');
      safeDelete('spot_comments', 'author_id');
      safeDelete('idea_likes', 'user_id');
      safeDelete('idea_comments', 'author_id');
      safeDelete('diary_likes', 'user_id');
      safeDelete('diary_comments', 'author_id');
      safeDelete('note_likes', 'user_id');
      safeDelete('note_comments', 'author_id');
      safeDelete('diary_entries', 'author_id');
      safeDelete('diary_entry_editors', 'user_id');

      if (hasTable('budget_transfers') && hasColumn('budget_transfers', 'from_user_id')) {
        db.prepare('DELETE FROM budget_transfers WHERE from_user_id = ? OR to_user_id = ?').run(
          id,
          id
        );
      }

      safeDelete('push_subscriptions', 'user_id');
      safeDelete('push_preferences', 'user_id');
      safeDelete('email_preferences', 'user_id');
      safeDelete('drafts', 'user_id');
      safeDelete('location_tracks', 'user_id');
      safeDelete('user_icon_settings', 'user_id');
      safeDelete('password_reset_tokens', 'user_id');
      safeDelete('email_verification_tokens', 'user_id');

      // Private Budgets des Users vor ON DELETE CASCADE bereinigen, damit private Ausgaben
      // nicht über budget_items.budget_id ON DELETE SET NULL an andere Mitglieder durchsickern.
      if (hasTable('budgets') && hasTable('budget_items')) {
        const privateBudgetItems = db
          .prepare(
            'SELECT id FROM budget_items WHERE budget_id IN (SELECT id FROM budgets WHERE owner_id = ?)'
          )
          .all(id) as { id: number }[];
        const privateItemIds = privateBudgetItems.map((row) => row.id);

        if (privateItemIds.length > 0) {
          for (const refTable of ['spots', 'ideas', 'excursion_legs']) {
            if (hasTable(refTable) && hasColumn(refTable, 'budget_expense_id')) {
              db.prepare(
                `UPDATE ${refTable}
                 SET budget_expense_id = NULL
                 WHERE budget_expense_id IN (
                   SELECT id FROM budget_items WHERE budget_id IN (SELECT id FROM budgets WHERE owner_id = ?)
                 )`
              ).run(id);
            }
          }

          purgeAttachmentsForEntities('budget', privateItemIds);
          db.prepare(
            'DELETE FROM budget_items WHERE budget_id IN (SELECT id FROM budgets WHERE owner_id = ?)'
          ).run(id);
        }
      }

      // Private Ausgaben privater Budgets des Nutzers vor dem Löschen entfernen, damit
      // ON DELETE CASCADE auf budgets keine privaten Ausgaben via SET NULL veröffentlicht.
      if (hasTable('budgets') && hasTable('budget_items')) {
        const privateItemIds = (
          db
            .prepare(
              'SELECT id FROM budget_items WHERE budget_id IN (SELECT id FROM budgets WHERE owner_id = ?)'
            )
            .all(id) as { id: number }[]
        ).map((row) => row.id);

        if (privateItemIds.length > 0) {
          const placeholders = privateItemIds.map(() => '?').join(',');

          for (const refTable of ['spots', 'ideas', 'excursion_legs']) {
            if (hasTable(refTable) && hasColumn(refTable, 'budget_expense_id')) {
              db.prepare(
                `UPDATE ${refTable} SET budget_expense_id = NULL WHERE budget_expense_id IN (${placeholders})`
              ).run(...privateItemIds);
            }
          }

          purgeAttachmentsForEntities('budget', privateItemIds);
          db.prepare(`DELETE FROM budget_items WHERE id IN (${placeholders})`).run(
            ...privateItemIds
          );
        }
      }

      // 3. Nutzerzeile löschen
      db.prepare('DELETE FROM users WHERE id = ?').run(id);
    });

    deleteUserTx(targetUserId);
    return reply.code(204).send();
  });

  // Passwort durch Administrator zurücksetzen
  app.post<{ Params: { id: string }; Body: { temporaryPassword?: string } }>(
    '/users/:id/reset-password',
    async (req, reply) => {
      if (!isUserAdmin(req.session.userId)) {
        return reply
          .code(403)
          .send({ error: 'Nur Administrator:innen dürfen Passwörter zurücksetzen' });
      }

      const targetUserId = Number(req.params.id);
      const targetUser = db
        .prepare('SELECT id, username, email FROM users WHERE id = ?')
        .get(targetUserId) as { id: number; username: string; email: string | null } | undefined;

      if (!targetUser) {
        return reply.code(404).send({ error: 'Nutzer nicht gefunden' });
      }

      const TEMP_PASSWORD_BYTES = 4;
      const MIN_PASSWORD_LENGTH = 6;
      const TOKEN_BYTES = 32;
      const SMTP_RACE_TIMEOUT_MS = 2500;
      const rawTempPassword =
        req.body?.temporaryPassword?.trim() ||
        `Reiso-${crypto.randomBytes(TEMP_PASSWORD_BYTES).toString('hex')}`;

      if (rawTempPassword.length < MIN_PASSWORD_LENGTH) {
        return reply
          .code(400)
          .send({ error: 'Das temporäre Passwort muss mindestens 6 Zeichen haben' });
      }

      const hash = bcrypt.hashSync(rawTempPassword, 10);
      db.prepare('UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ?').run(
        hash,
        targetUserId
      );

      // Sessions invalidieren
      if (hasTable('sessions') && hasColumn('sessions', 'user_id')) {
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetUserId);
      }

      // Einmal-Reset-Link generieren (24h gültig)
      db.prepare('DELETE FROM password_reset_tokens WHERE user_id = ?').run(targetUserId);
      const rawToken = crypto.randomBytes(TOKEN_BYTES).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

      db.prepare(
        'INSERT INTO password_reset_tokens (user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?)'
      ).run(targetUserId, tokenHash, expiresAt, new Date().toISOString());

      const resetUrl = `${getAppUrl()}/reset-password?token=${encodeURIComponent(rawToken)}`;

      // Falls der Nutzer eine E-Mail-Adresse hat und SMTP konfiguriert ist, Mail senden (max. 2.5s Timeout, um UI nicht zu blockieren)
      let emailSent = false;

      if (targetUser.email && isEmailConfigured()) {
        try {
          const mailResult = await Promise.race([
            sendPasswordResetEmail({
              to: targetUser.email,
              username: targetUser.username,
              token: rawToken,
            }),
            new Promise<{
              success: boolean;
              simulated?: boolean;
              actionUrl: string;
              error?: string;
            }>((resolve) =>
              setTimeout(
                () => resolve({ success: false, actionUrl: resetUrl, error: 'SMTP Timeout' }),
                SMTP_RACE_TIMEOUT_MS
              )
            ),
          ]);
          emailSent = mailResult.success && !mailResult.simulated;
        } catch {
          emailSent = false;
        }
      }

      return {
        temporaryPassword: rawTempPassword,
        resetUrl,
        emailSent,
        username: targetUser.username,
        message: 'Passwort erfolgreich zurückgesetzt',
      };
    }
  );

  // E-Mail-Adresse manuell durch Administrator bestätigen
  app.post<{ Params: { id: string } }>('/users/:id/verify-email', async (req, reply) => {
    if (!isUserAdmin(req.session.userId)) {
      return reply
        .code(403)
        .send({ error: 'Nur Administrator:innen dürfen E-Mail-Adressen bestätigen' });
    }

    const targetUserId = Number(req.params.id);
    const targetUser = db
      .prepare('SELECT id, username, email FROM users WHERE id = ?')
      .get(targetUserId) as { id: number; username: string; email: string | null } | undefined;

    if (!targetUser) {
      return reply.code(404).send({ error: 'Nutzer nicht gefunden' });
    }

    db.prepare('UPDATE users SET is_email_verified = 1 WHERE id = ?').run(targetUserId);
    db.prepare('DELETE FROM email_verification_tokens WHERE user_id = ?').run(targetUserId);

    return {
      success: true,
      is_email_verified: true,
      message: 'E-Mail-Adresse erfolgreich verifiziert',
    };
  });

  app.put<{ Body: AvatarBody }>('/users/me/avatar', async (req, reply) => {
    const { avatar } = req.body ?? {};

    if (!avatar) {
      return reply.code(400).send({ error: 'Avatar erforderlich' });
    }

    db.prepare('UPDATE users SET avatar = ? WHERE id = ?').run(avatar, req.session.userId);
    return db
      .prepare('SELECT id, username, email, avatar FROM users WHERE id = ?')
      .get(req.session.userId);
  });

  app.put<{ Body: UsernameBody }>('/users/me/username', async (req, reply) => {
    const { username } = req.body ?? {};

    if (!username?.trim()) {
      return reply.code(400).send({ error: 'Benutzername erforderlich' });
    }

    const existing = db
      .prepare('SELECT id FROM users WHERE username = ? AND id != ?')
      .get(username.trim(), req.session.userId);

    if (existing) {
      return reply.code(409).send({ error: 'Benutzername bereits vergeben' });
    }

    db.prepare('UPDATE users SET username = ? WHERE id = ?').run(
      username.trim(),
      req.session.userId
    );
    return db
      .prepare('SELECT id, username, email, avatar FROM users WHERE id = ?')
      .get(req.session.userId);
  });

  app.put<{ Body: EmailBody }>('/users/me/email', async (req, reply) => {
    const { email } = req.body ?? {};
    const trimmedEmail = email?.trim();

    if (!trimmedEmail) {
      return reply.code(400).send({ error: 'E-Mail-Adresse erforderlich' });
    }

    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      return reply.code(400).send({ error: 'Ungültige E-Mail-Adresse' });
    }

    const currentUser = db
      .prepare('SELECT id, username, email, is_email_verified FROM users WHERE id = ?')
      .get(req.session.userId) as
      { id: number; username: string; email: string | null; is_email_verified: number } | undefined;

    if (!currentUser) {
      return reply.code(404).send({ error: 'Nutzer nicht gefunden' });
    }

    // Prüfen, ob eine andere Person diese E-Mail bereits nutzt
    const existingOther = db
      .prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?) AND id != ?')
      .get(trimmedEmail, currentUser.id);

    if (existingOther) {
      return reply.code(409).send({ error: 'E-Mail-Adresse wird bereits verwendet' });
    }

    // Wenn die E-Mail identisch zur bereits verifizierten E-Mail ist
    if (
      currentUser.email &&
      currentUser.email.toLowerCase() === trimmedEmail.toLowerCase() &&
      currentUser.is_email_verified !== 0
    ) {
      return reply.code(400).send({ error: 'Dies ist bereits deine hinterlegte E-Mail-Adresse' });
    }

    if (isEmailVerificationRequired()) {
      const TOKEN_BYTES = 32;
      const HTTP_SERVICE_UNAVAILABLE = 503;
      const rawToken = crypto.randomBytes(TOKEN_BYTES).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

      db.prepare('DELETE FROM email_verification_tokens WHERE user_id = ?').run(currentUser.id);
      db.prepare(
        'INSERT INTO email_verification_tokens (user_id, token_hash, pending_email, expires_at, created_at) VALUES (?, ?, ?, ?, ?)'
      ).run(currentUser.id, tokenHash, trimmedEmail, expiresAt, new Date().toISOString());

      const mailResult = await sendVerificationEmail({
        to: trimmedEmail,
        username: currentUser.username,
        token: rawToken,
        isChange: true,
      });

      if (!mailResult.success) {
        const errorDetail = mailResult.error ? ` (${mailResult.error})` : '';

        // Für Administrator:innen: Die Mail trotzdem im Profil als unbestätigt (is_email_verified = 0)
        // speichern, damit der Admin nicht blockiert wird und z. B. Test-E-Mails senden kann.
        if (isUserAdmin(currentUser.id)) {
          db.prepare('UPDATE users SET email = ?, is_email_verified = 0 WHERE id = ?').run(
            trimmedEmail,
            currentUser.id
          );
          return {
            requiresVerification: true,
            pendingEmail: trimmedEmail,
            email: trimmedEmail,
            is_email_verified: false,
            message: `E-Mail-Adresse wurde im Profil hinterlegt. Die Bestätigungs-E-Mail konnte jedoch nicht zugestellt werden${errorDetail}. Als Administrator kannst du dein Konto manuell in der Nutzerverwaltung freischalten oder die SMTP-Einstellungen prüfen.`,
          };
        }

        db.prepare('DELETE FROM email_verification_tokens WHERE user_id = ?').run(currentUser.id);
        return reply.code(HTTP_SERVICE_UNAVAILABLE).send({
          error: `Die Bestätigungs-E-Mail konnte nicht gesendet werden${errorDetail}. Bitte überprüfe die SMTP-Einstellungen oder wende dich an die Administration.`,
        });
      }

      return {
        requiresVerification: true,
        pendingEmail: trimmedEmail,
        email: currentUser.email ?? null,
        message:
          'Bestätigungslink wurde an deine neue E-Mail-Adresse gesendet. Bitte bestätige die Adresse über den Link in der E-Mail.',
      };
    }

    // Falls keine Bestätigung erforderlich ist, direkt aktualisieren
    db.prepare('DELETE FROM email_verification_tokens WHERE user_id = ?').run(currentUser.id);
    db.prepare('UPDATE users SET email = ?, is_email_verified = 1 WHERE id = ?').run(
      trimmedEmail,
      currentUser.id
    );

    return {
      requiresVerification: false,
      email: trimmedEmail,
      is_email_verified: true,
      message: 'E-Mail-Adresse erfolgreich geändert',
    };
  });

  // Ausstehende E-Mail-Änderung abbrechen
  app.delete('/users/me/email-pending', async (req, reply) => {
    db.prepare('DELETE FROM email_verification_tokens WHERE user_id = ?').run(req.session.userId);
    return reply.code(204).send();
  });

  // Bestätigungs-E-Mail erneut senden
  app.post('/users/me/resend-verification-email', async (req, reply) => {
    const user = db
      .prepare('SELECT id, username, email, is_email_verified FROM users WHERE id = ?')
      .get(req.session.userId) as
      { id: number; username: string; email: string | null; is_email_verified: number } | undefined;

    if (!user) {
      return reply.code(404).send({ error: 'Nutzer nicht gefunden' });
    }

    const pendingToken = db
      .prepare(
        'SELECT pending_email FROM email_verification_tokens WHERE user_id = ? AND expires_at > ? ORDER BY id DESC LIMIT 1'
      )
      .get(user.id, new Date().toISOString()) as { pending_email: string | null } | undefined;

    const targetEmail = pendingToken?.pending_email || user.email;

    if (!targetEmail) {
      return reply.code(400).send({ error: 'Keine E-Mail-Adresse zum Bestätigen hinterlegt' });
    }

    const TOKEN_BYTES = 32;
    const HTTP_SERVICE_UNAVAILABLE = 503;
    const rawToken = crypto.randomBytes(TOKEN_BYTES).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    db.prepare('DELETE FROM email_verification_tokens WHERE user_id = ?').run(user.id);
    db.prepare(
      'INSERT INTO email_verification_tokens (user_id, token_hash, pending_email, expires_at, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(user.id, tokenHash, targetEmail, expiresAt, new Date().toISOString());

    const mailResult = await sendVerificationEmail({
      to: targetEmail,
      username: user.username,
      token: rawToken,
      isChange: Boolean(pendingToken?.pending_email),
    });

    if (!mailResult.success) {
      const errorDetail = mailResult.error ? ` (${mailResult.error})` : '';
      return reply.code(HTTP_SERVICE_UNAVAILABLE).send({
        error: `Die Bestätigungs-E-Mail konnte nicht erneut gesendet werden${errorDetail}. Bitte versuche es später erneut.`,
      });
    }

    return {
      success: true,
      message: `Ein neuer Bestätigungslink wurde an ${targetEmail} gesendet.`,
    };
  });

  app.put<{ Body: PasswordBody }>('/users/me/password', async (req, reply) => {
    const { currentPassword, newPassword } = req.body ?? {};

    if (!currentPassword || !newPassword) {
      return reply.code(400).send({ error: 'Aktuelles und neues Passwort erforderlich' });
    }

    const MIN_PASSWORD_LENGTH = 6;

    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      return reply.code(400).send({ error: 'Neues Passwort muss mindestens 6 Zeichen haben' });
    }

    const user = db
      .prepare('SELECT id, password_hash FROM users WHERE id = ?')
      .get(req.session.userId) as Pick<UserRow, 'id' | 'password_hash'> | undefined;

    if (!user || !bcrypt.compareSync(currentPassword, user.password_hash)) {
      return reply.code(401).send({ error: 'Aktuelles Passwort ist falsch' });
    }

    const hash = bcrypt.hashSync(newPassword, 10);
    db.prepare('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?').run(
      hash,
      user.id
    );
    return reply.code(204).send();
  });

  // Icon-Stil-Einstellungen (#105): bisher nur in localStorage, jetzt pro Account statt pro Gerät.
  // Ein JSON-Blob statt Einzelspalten - das Frontend (stores/iconStyle.ts) lädt/speichert immer den
  // kompletten Einstellungs-Zustand auf einmal. `null` (noch nie gespeichert) liefert `{}`, damit
  // das Frontend seine lokalen Defaults anwenden kann.
  app.get('/users/me/icon-settings', async (req) => {
    const row = db
      .prepare('SELECT icon_settings FROM users WHERE id = ?')
      .get(req.session.userId) as { icon_settings: string | null } | undefined;

    if (!row?.icon_settings) {
      return {};
    }

    try {
      return JSON.parse(row.icon_settings);
    } catch {
      return {};
    }
  });

  app.put<{ Body: IconSettingsBody }>('/users/me/icon-settings', async (req, reply) => {
    const { settings } = req.body ?? {};

    if (!settings || typeof settings !== 'object') {
      return reply.code(400).send({ error: 'Einstellungen erforderlich' });
    }

    db.prepare('UPDATE users SET icon_settings = ? WHERE id = ?').run(
      JSON.stringify(settings),
      req.session.userId
    );
    return settings;
  });

  // App-Einstellungen (Issue #324): Persistieren aller App-Einstellungen (Theme, UI, Nav, Dashboard, etc.) pro User
  app.get('/users/me/app-settings', async (req) => {
    const row = db
      .prepare('SELECT app_settings FROM users WHERE id = ?')
      .get(req.session.userId) as { app_settings: string | null } | undefined;

    if (!row?.app_settings) {
      return {};
    }

    try {
      return JSON.parse(row.app_settings);
    } catch {
      return {};
    }
  });

  app.put<{ Body: AppSettingsBody }>('/users/me/app-settings', async (req, reply) => {
    const { settings } = req.body ?? {};

    if (!settings || typeof settings !== 'object') {
      return reply.code(400).send({ error: 'Einstellungen erforderlich' });
    }

    db.prepare('UPDATE users SET app_settings = ? WHERE id = ?').run(
      JSON.stringify(settings),
      req.session.userId
    );
    return settings;
  });
};
