import { beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { buildTestApp } from '../helpers/buildTestApp.js';

describe('Urlaubs-Rollen, Admin-Guards & Einladungs-Links (#1026)', () => {
  let app: FastifyInstance;
  let db: Database.Database;

  beforeAll(async () => {
    const built = await buildTestApp();
    app = built.app;
    db = built.db;
  });

  async function register(username: string, email: string) {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username, email, password: 'correct-horse' },
    });
    const setCookie = res.headers['set-cookie'];
    const cookie = Array.isArray(setCookie) ? setCookie.join('; ') : String(setCookie);
    return { res, cookie, userId: res.json().id as number };
  }

  it('setzt Ersteller:in als admin, liefert my_role mit und schützt Admin-Routen gegen member', async () => {
    const admin = await register('role_admin', 'role_admin@example.com');
    const member = await register('role_member', 'role_member@example.com');
    const outsider = await register('role_outsider', 'role_outsider@example.com');

    const createRes = await app.inject({
      method: 'POST',
      url: '/api/trips',
      headers: { cookie: admin.cookie },
      payload: {
        name: 'Kroatien',
        destination: 'Split',
        start_date: '2026-07-01',
        end_date: '2026-07-10',
      },
    });
    expect(createRes.statusCode).toBe(201);
    const trip = createRes.json();
    expect(trip.my_role).toBe('admin');
    expect(trip.members).toEqual([expect.objectContaining({ id: admin.userId, role: 'admin' })]);

    // Admin lädt Mitglied ein (Default-Rolle 'member')
    const inviteRes = await app.inject({
      method: 'POST',
      url: `/api/trips/${trip.id}/members`,
      headers: { cookie: admin.cookie },
      payload: { user_id: member.userId },
    });
    expect(inviteRes.statusCode).toBe(201);
    expect(inviteRes.json().role).toBe('member');

    // GET /trips liefert für member my_role='member'
    const memberTripsRes = await app.inject({
      method: 'GET',
      url: '/api/trips',
      headers: { cookie: member.cookie },
    });
    const memberTrip = memberTripsRes.json().find((t: { id: number }) => t.id === trip.id);
    expect(memberTrip.my_role).toBe('member');

    // Member darf lesen, aber keine Admin-Aktionen ausführen
    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/api/trips/${trip.id}/members`,
          headers: { cookie: member.cookie },
        })
      ).statusCode
    ).toBe(200);

    expect(
      (
        await app.inject({
          method: 'PUT',
          url: `/api/trips/${trip.id}`,
          headers: { cookie: member.cookie },
          payload: { name: 'Umbenannt' },
        })
      ).statusCode
    ).toBe(403);

    expect(
      (
        await app.inject({
          method: 'PUT',
          url: `/api/trips/${trip.id}/budget-mode`,
          headers: { cookie: member.cookie },
          payload: { budget_mode: 'separate' },
        })
      ).statusCode
    ).toBe(403);

    expect(
      (
        await app.inject({
          method: 'DELETE',
          url: `/api/trips/${trip.id}`,
          headers: { cookie: member.cookie },
        })
      ).statusCode
    ).toBe(403);

    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/api/trips/${trip.id}/members`,
          headers: { cookie: member.cookie },
          payload: { user_id: outsider.userId },
        })
      ).statusCode
    ).toBe(403);

    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/api/trips/${trip.id}/categories`,
          headers: { cookie: member.cookie },
          payload: { type: 'spot', name: 'Strandbar' },
        })
      ).statusCode
    ).toBe(403);

    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/api/trips/${trip.id}/invite-links`,
          headers: { cookie: member.cookie },
        })
      ).statusCode
    ).toBe(403);

    // Admin darf Kategorie anlegen
    const adminCatRes = await app.inject({
      method: 'POST',
      url: `/api/trips/${trip.id}/categories`,
      headers: { cookie: admin.cookie },
      payload: { type: 'spot', name: 'Strandbar' },
    });
    expect(adminCatRes.statusCode).toBe(200);

    // Nicht-Mitglied bekommt generische 403-Meldung ohne Existenz-Leak
    const outsiderRes = await app.inject({
      method: 'PUT',
      url: `/api/trips/${trip.id}`,
      headers: { cookie: outsider.cookie },
      payload: { name: 'Hack' },
    });
    expect(outsiderRes.statusCode).toBe(403);
    expect(outsiderRes.json().error).toBe('Kein Zugriff auf diesen Urlaub');
  });

  it('erlaubt Rollenwechsel, schützt den letzten Admin und ermöglicht Selbst-Verlassen', async () => {
    const admin1 = await register('guard_admin1', 'guard_admin1@example.com');
    const member1 = await register('guard_member1', 'guard_member1@example.com');

    const tripId = (
      await app.inject({
        method: 'POST',
        url: '/api/trips',
        headers: { cookie: admin1.cookie },
        payload: { name: 'Island' },
      })
    ).json().id as number;

    await app.inject({
      method: 'POST',
      url: `/api/trips/${tripId}/members`,
      headers: { cookie: admin1.cookie },
      payload: { user_id: member1.userId, role: 'member' },
    });

    // Letzter Admin darf sich weder zurückstufen noch den Urlaub verlassen
    const demoteLastAdmin = await app.inject({
      method: 'PATCH',
      url: `/api/trips/${tripId}/members/${admin1.userId}`,
      headers: { cookie: admin1.cookie },
      payload: { role: 'member' },
    });
    expect(demoteLastAdmin.statusCode).toBe(400);

    const leaveAsLastAdmin = await app.inject({
      method: 'DELETE',
      url: `/api/trips/${tripId}/members/${admin1.userId}`,
      headers: { cookie: admin1.cookie },
    });
    expect(leaveAsLastAdmin.statusCode).toBe(400);

    // member1 kann sich selbst entfernen (Urlaub verlassen)
    const memberLeave = await app.inject({
      method: 'DELETE',
      url: `/api/trips/${tripId}/members/${member1.userId}`,
      headers: { cookie: member1.cookie },
    });
    expect(memberLeave.statusCode).toBe(204);

    // Wieder einladen, zum Admin befördern -> danach darf admin1 verlassen
    await app.inject({
      method: 'POST',
      url: `/api/trips/${tripId}/members`,
      headers: { cookie: admin1.cookie },
      payload: { user_id: member1.userId, role: 'member' },
    });

    const promoteRes = await app.inject({
      method: 'PATCH',
      url: `/api/trips/${tripId}/members/${member1.userId}`,
      headers: { cookie: admin1.cookie },
      payload: { role: 'admin' },
    });
    expect(promoteRes.statusCode).toBe(200);
    expect(promoteRes.json().role).toBe('admin');

    const admin1Leave = await app.inject({
      method: 'DELETE',
      url: `/api/trips/${tripId}/members/${admin1.userId}`,
      headers: { cookie: admin1.cookie },
    });
    expect(admin1Leave.statusCode).toBe(204);
  });

  it('steuert Einladungs-Links inkl. Auth-Gate, Rotation, Deaktivierung, Downgrade-Schutz und Upgrade', async () => {
    const admin = await register('inv_admin', 'inv_admin@example.com');
    const joiner = await register('inv_joiner', 'inv_joiner@example.com');
    const guestUser = await register('inv_guest', 'inv_guest@example.com');

    const tripId = (
      await app.inject({
        method: 'POST',
        url: '/api/trips',
        headers: { cookie: admin.cookie },
        payload: {
          name: 'Norwegen',
          destination: 'Lofoten',
          start_date: '2026-08-01',
          end_date: '2026-08-14',
        },
      })
    ).json().id as number;

    // Initial sind beide Slots inaktiv
    const initialLinks = await app.inject({
      method: 'GET',
      url: `/api/trips/${tripId}/invite-links`,
      headers: { cookie: admin.cookie },
    });
    expect(initialLinks.statusCode).toBe(200);
    expect(initialLinks.json()).toEqual([
      { role: 'member', enabled: false, token: null, created_at: null, updated_at: null },
      { role: 'guest', enabled: false, token: null, created_at: null, updated_at: null },
    ]);

    // Member-Link aktivieren
    const enableRes = await app.inject({
      method: 'PATCH',
      url: `/api/trips/${tripId}/invite-links/member`,
      headers: { cookie: admin.cookie },
      payload: { enabled: true },
    });
    expect(enableRes.statusCode).toBe(200);
    const memberToken = enableRes.json().token as string;
    expect(memberToken).toBeTruthy();

    // Ohne Login kein Zugriff (401, kein Leak)
    expect(
      (await app.inject({ method: 'GET', url: `/api/invites/${memberToken}` })).statusCode
    ).toBe(401);
    expect(
      (await app.inject({ method: 'POST', url: `/api/invites/${memberToken}/join` })).statusCode
    ).toBe(401);

    // Vorschau für eingeloggten Nicht-Member
    const previewRes = await app.inject({
      method: 'GET',
      url: `/api/invites/${memberToken}`,
      headers: { cookie: joiner.cookie },
    });
    expect(previewRes.statusCode).toBe(200);
    expect(previewRes.json()).toMatchObject({
      trip_id: tripId,
      trip_name: 'Norwegen',
      destination: 'Lofoten',
      role: 'member',
      already_member: false,
      current_role: null,
      member_cap_reached: false,
    });

    // Beitritt über Member-Link
    const joinRes = await app.inject({
      method: 'POST',
      url: `/api/invites/${memberToken}/join`,
      headers: { cookie: joiner.cookie },
    });
    expect(joinRes.statusCode).toBe(201);
    expect(joinRes.json()).toEqual({
      trip_id: tripId,
      role: 'member',
      already_member: false,
      upgraded: false,
    });

    // Guest-Link aktivieren -> Downgrade-Schutz für admin und member
    const guestLinkRes = await app.inject({
      method: 'PATCH',
      url: `/api/trips/${tripId}/invite-links/guest`,
      headers: { cookie: admin.cookie },
      payload: { enabled: true },
    });
    const guestToken = guestLinkRes.json().token as string;

    const adminOpensGuest = await app.inject({
      method: 'POST',
      url: `/api/invites/${guestToken}/join`,
      headers: { cookie: admin.cookie },
    });
    expect(adminOpensGuest.statusCode).toBe(200);
    expect(adminOpensGuest.json()).toEqual({
      trip_id: tripId,
      role: 'admin',
      already_member: true,
      upgraded: false,
    });

    const memberOpensGuest = await app.inject({
      method: 'POST',
      url: `/api/invites/${guestToken}/join`,
      headers: { cookie: joiner.cookie },
    });
    expect(memberOpensGuest.statusCode).toBe(200);
    expect(memberOpensGuest.json()).toEqual({
      trip_id: tripId,
      role: 'member',
      already_member: true,
      upgraded: false,
    });

    // Neuer Nutzer tritt erst als guest bei und wird dann über member-Link hochgestuft
    const guestJoin = await app.inject({
      method: 'POST',
      url: `/api/invites/${guestToken}/join`,
      headers: { cookie: guestUser.cookie },
    });
    expect(guestJoin.statusCode).toBe(201);
    expect(guestJoin.json().role).toBe('guest');

    const guestUpgrade = await app.inject({
      method: 'POST',
      url: `/api/invites/${memberToken}/join`,
      headers: { cookie: guestUser.cookie },
    });
    expect(guestUpgrade.statusCode).toBe(200);
    expect(guestUpgrade.json()).toEqual({
      trip_id: tripId,
      role: 'member',
      already_member: true,
      upgraded: true,
    });

    // Rotation invalidiert alten Token sofort
    const regenRes = await app.inject({
      method: 'POST',
      url: `/api/trips/${tripId}/invite-links/member/regenerate`,
      headers: { cookie: admin.cookie },
    });
    expect(regenRes.statusCode).toBe(200);
    const rotatedToken = regenRes.json().token as string;
    expect(rotatedToken).not.toBe(memberToken);

    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/api/invites/${memberToken}`,
          headers: { cookie: joiner.cookie },
        })
      ).statusCode
    ).toBe(404);

    // Deaktivieren macht auch den neuen Token ungültig
    await app.inject({
      method: 'PATCH',
      url: `/api/trips/${tripId}/invite-links/member`,
      headers: { cookie: admin.cookie },
      payload: { enabled: false },
    });

    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/api/invites/${rotatedToken}`,
          headers: { cookie: joiner.cookie },
        })
      ).statusCode
    ).toBe(404);
  });

  it('berücksichtigt das Basis-Konto-Limit und das Sponsor-Prinzip beim Beitritt per Link', async () => {
    const r1 = await register('cap_r1', 'cap_r1@example.com');
    const r2 = await register('cap_r2', 'cap_r2@example.com');
    const r3 = await register('cap_r3', 'cap_r3@example.com');
    const r4 = await register('cap_r4', 'cap_r4@example.com');
    const sponsor = await register('cap_sponsor', 'cap_sponsor@example.com');

    // r1..r4 auf restricted setzen, sponsor bleibt Vollzugriff
    db.prepare('UPDATE users SET is_restricted = 1 WHERE id IN (?, ?, ?, ?)').run(
      r1.userId,
      r2.userId,
      r3.userId,
      r4.userId
    );
    db.prepare('UPDATE users SET is_restricted = 0 WHERE id = ?').run(sponsor.userId);

    const tripId = (
      await app.inject({
        method: 'POST',
        url: '/api/trips',
        headers: { cookie: r1.cookie },
        payload: { name: 'Basis-Trip' },
      })
    ).json().id as number;

    const token = (
      await app.inject({
        method: 'PATCH',
        url: `/api/trips/${tripId}/invite-links/member`,
        headers: { cookie: r1.cookie },
        payload: { enabled: true },
      })
    ).json().token as string;

    // r2 und r3 treten bei (jetzt 3 Mitglieder = RESTRICTED_MAX_MEMBERS)
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/api/invites/${token}/join`,
          headers: { cookie: r2.cookie },
        })
      ).statusCode
    ).toBe(201);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/api/invites/${token}/join`,
          headers: { cookie: r3.cookie },
        })
      ).statusCode
    ).toBe(201);

    // r4 (restricted) sieht member_cap_reached=true und erhält 403
    const previewR4 = await app.inject({
      method: 'GET',
      url: `/api/invites/${token}`,
      headers: { cookie: r4.cookie },
    });
    expect(previewR4.statusCode).toBe(200);
    expect(previewR4.json().member_cap_reached).toBe(true);

    const joinR4 = await app.inject({
      method: 'POST',
      url: `/api/invites/${token}/join`,
      headers: { cookie: r4.cookie },
    });
    expect(joinR4.statusCode).toBe(403);

    // sponsor (nicht restricted) hebt den Deckel auf und kann beitreten
    const previewSponsor = await app.inject({
      method: 'GET',
      url: `/api/invites/${token}`,
      headers: { cookie: sponsor.cookie },
    });
    expect(previewSponsor.json().member_cap_reached).toBe(false);

    const joinSponsor = await app.inject({
      method: 'POST',
      url: `/api/invites/${token}/join`,
      headers: { cookie: sponsor.cookie },
    });
    expect(joinSponsor.statusCode).toBe(201);
  });
});
