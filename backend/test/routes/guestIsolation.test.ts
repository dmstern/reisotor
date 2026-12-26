import { beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { buildTestApp } from '../helpers/buildTestApp.js';
import { onlineUserIds, subscribe, updatePosition, clearPosition } from '../../src/activity.js';

describe('Gast-Isolation, Echtzeit-Datenschutz & Urlaubs-Übersicht (#1028 – Teil 1)', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    const built = await buildTestApp();
    app = built.app;
  });

  async function register(username: string, email: string) {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username, email, password: 'correct-horse' },
    });
    const setCookie = res.headers['set-cookie'];
    const cookie = Array.isArray(setCookie) ? setCookie.join('; ') : String(setCookie);
    return { cookie, userId: res.json().id as number };
  }

  async function createTripWithRoles(prefix: string) {
    const admin = await register(`${prefix}_admin`, `${prefix}_admin@example.com`);
    const member = await register(`${prefix}_member`, `${prefix}_member@example.com`);
    const guest = await register(`${prefix}_guest`, `${prefix}_guest@example.com`);

    const tripRes = await app.inject({
      method: 'POST',
      url: '/api/trips',
      headers: { cookie: admin.cookie },
      payload: { name: `Urlaub ${prefix}`, start_date: '2026-09-01', end_date: '2026-09-10' },
    });
    expect(tripRes.statusCode).toBe(201);
    const tripId = tripRes.json().id as number;

    await app.inject({
      method: 'POST',
      url: `/api/trips/${tripId}/members`,
      headers: { cookie: admin.cookie },
      payload: { user_id: member.userId, role: 'member' },
    });

    await app.inject({
      method: 'POST',
      url: `/api/trips/${tripId}/members`,
      headers: { cookie: admin.cookie },
      payload: { user_id: guest.userId, role: 'guest' },
    });

    return { admin, member, guest, tripId };
  }

  function createMockSseReply() {
    const events: string[] = [];
    const reply = {
      raw: {
        write(chunk: string) {
          events.push(chunk);
        },
      },
    } as unknown as FastifyReply;
    return { reply, events };
  }

  it('blockiert alle gesperrten Domänen und Live-Standort-Endpunkte für Gäste mit 403', async () => {
    const { member, guest, tripId } = await createTripWithRoles('blocked');

    const blockedGets = [
      `/api/budget?trip_id=${tripId}`,
      `/api/budget/budgets?trip_id=${tripId}`,
      `/api/budget/transfers?trip_id=${tripId}`,
      `/api/packing?trip_id=${tripId}`,
      `/api/shopping?trip_id=${tripId}`,
      `/api/todos?trip_id=${tripId}`,
      `/api/notes?trip_id=${tripId}`,
      `/api/schedule?trip_id=${tripId}`,
      `/api/trash?trip_id=${tripId}`,
      `/api/drafts?trip_id=${tripId}`,
      `/api/attachments?trip_id=${tripId}`,
      `/api/trips/${tripId}/members`,
      `/api/realtime/location-share?trip_id=${tripId}`,
    ];

    for (const url of blockedGets) {
      const guestRes = await app.inject({
        method: 'GET',
        url,
        headers: { cookie: guest.cookie },
      });
      expect(guestRes.statusCode, `GET ${url} should be 403 for guest`).toBe(403);
    }

    // Mitglied darf weiterhin auf gesperrte Domänen zugreifen
    const memberPacking = await app.inject({
      method: 'GET',
      url: `/api/packing?trip_id=${tripId}`,
      headers: { cookie: member.cookie },
    });
    expect(memberPacking.statusCode).toBe(200);

    const memberMembers = await app.inject({
      method: 'GET',
      url: `/api/trips/${tripId}/members`,
      headers: { cookie: member.cookie },
    });
    expect(memberMembers.statusCode).toBe(200);

    // Live-Standort & Location-Share Schreibzugriffe sind für Gäste gesperrt
    const postPos = await app.inject({
      method: 'POST',
      url: '/api/realtime/position',
      headers: { cookie: guest.cookie },
      payload: { trip_id: tripId, lat: 47.37, lng: 8.54 },
    });
    expect(postPos.statusCode).toBe(403);

    const delPos = await app.inject({
      method: 'DELETE',
      url: `/api/realtime/position?trip_id=${tripId}`,
      headers: { cookie: guest.cookie },
    });
    expect(delPos.statusCode).toBe(403);

    const putShare = await app.inject({
      method: 'PUT',
      url: '/api/realtime/location-share',
      headers: { cookie: guest.cookie },
      payload: { trip_id: tripId, duration: 'day' },
    });
    expect(putShare.statusCode).toBe(403);
  });

  it('erlaubt Gästen Likes & Kommentare nur auf guest_visible-Inhalten (diary, spots, ideas)', async () => {
    const { member, guest, tripId } = await createTripWithRoles('social');

    const publicDiary = await app.inject({
      method: 'POST',
      url: '/api/diary',
      headers: { cookie: member.cookie },
      payload: { trip_id: tripId, title: 'Offen', content: 'Hallo', guest_visible: true },
    });
    const privateDiary = await app.inject({
      method: 'POST',
      url: '/api/diary',
      headers: { cookie: member.cookie },
      payload: { trip_id: tripId, title: 'Privat', content: 'Geheim', guest_visible: false },
    });

    const publicSpot = await app.inject({
      method: 'POST',
      url: '/api/spots',
      headers: { cookie: member.cookie },
      payload: { trip_id: tripId, title: 'Offener Spot', guest_visible: true },
    });
    const privateSpot = await app.inject({
      method: 'POST',
      url: '/api/spots',
      headers: { cookie: member.cookie },
      payload: { trip_id: tripId, title: 'Privater Spot', guest_visible: false },
    });

    const publicIdea = await app.inject({
      method: 'POST',
      url: '/api/ideas',
      headers: { cookie: member.cookie },
      payload: { trip_id: tripId, title: 'Offene Tour', guest_visible: true },
    });
    const privateIdea = await app.inject({
      method: 'POST',
      url: '/api/ideas',
      headers: { cookie: member.cookie },
      payload: { trip_id: tripId, title: 'Private Tour', guest_visible: false },
    });

    const publicDiaryId = publicDiary.json().id as number;
    const privateDiaryId = privateDiary.json().id as number;
    const publicSpotId = publicSpot.json().id as number;
    const privateSpotId = privateSpot.json().id as number;
    const publicIdeaId = publicIdea.json().id as number;
    const privateIdeaId = privateIdea.json().id as number;

    // Gast darf öffentliche Inhalte liken und kommentieren
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/api/diary/${publicDiaryId}/like`,
          headers: { cookie: guest.cookie },
        })
      ).statusCode
    ).toBe(200);

    const guestDiaryComment = await app.inject({
      method: 'POST',
      url: `/api/diary/${publicDiaryId}/comments`,
      headers: { cookie: guest.cookie },
      payload: { content: 'Toller Beitrag!' },
    });
    expect(guestDiaryComment.statusCode).toBe(201);
    const diaryCommentId = guestDiaryComment.json().id as number;

    // Eigenen Kommentar bearbeiten und wieder löschen
    const editComment = await app.inject({
      method: 'PUT',
      url: `/api/diary/comments/${diaryCommentId}`,
      headers: { cookie: guest.cookie },
      payload: { content: 'Wirklich toller Beitrag!' },
    });
    expect(editComment.statusCode).toBe(200);

    const deleteComment = await app.inject({
      method: 'DELETE',
      url: `/api/diary/comments/${diaryCommentId}`,
      headers: { cookie: guest.cookie },
    });
    expect(deleteComment.statusCode).toBe(204);

    // Öffentliche Spots & Touren ebenfalls liken/kommentieren
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/api/spots/${publicSpotId}/like`,
          headers: { cookie: guest.cookie },
        })
      ).statusCode
    ).toBe(200);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/api/ideas/${publicIdeaId}/comments`,
          headers: { cookie: guest.cookie },
          payload: { content: 'Schöne Route' },
        })
      ).statusCode
    ).toBe(201);

    // Nicht-freigegebene Inhalte: Likes & Kommentare liefern 403
    for (const url of [
      `/api/diary/${privateDiaryId}/like`,
      `/api/diary/${privateDiaryId}/comments`,
      `/api/spots/${privateSpotId}/like`,
      `/api/spots/${privateSpotId}/comments`,
      `/api/ideas/${privateIdeaId}/like`,
      `/api/ideas/${privateIdeaId}/comments`,
    ]) {
      const res = await app.inject({
        method: 'POST',
        url,
        headers: { cookie: guest.cookie },
        payload: url.endsWith('/comments') ? { content: 'Darf nicht klappen' } : undefined,
      });
      expect(res.statusCode, `POST ${url} should be 403 for guest`).toBe(403);
    }
  });

  it('blendet in GET /trips und GET /trips/:id für Gäste die Mitgliederliste und Packlisten-Stats aus', async () => {
    const { member, guest, tripId } = await createTripWithRoles('overview');

    const packingRes = await app.inject({
      method: 'POST',
      url: '/api/packing',
      headers: { cookie: member.cookie },
      payload: { trip_id: tripId, label: 'Jacke', quantity: 2, category: 'Kleidung' },
    });
    expect(packingRes.statusCode).toBe(201);
    await app.inject({
      method: 'POST',
      url: '/api/spots',
      headers: { cookie: member.cookie },
      payload: { trip_id: tripId, title: 'Sichtbarer Spot', guest_visible: true },
    });
    await app.inject({
      method: 'POST',
      url: '/api/spots',
      headers: { cookie: member.cookie },
      payload: { trip_id: tripId, title: 'Versteckter Spot', guest_visible: false },
    });

    const guestTripsRes = await app.inject({
      method: 'GET',
      url: '/api/trips',
      headers: { cookie: guest.cookie },
    });
    expect(guestTripsRes.statusCode).toBe(200);
    const guestTrip = (
      guestTripsRes.json() as {
        id: number;
        my_role: string;
        members: unknown[];
        stats: { spots: number; packing_total: number; packing_packed: number };
      }[]
    ).find((t) => t.id === tripId);
    expect(guestTrip).toBeDefined();
    expect(guestTrip!.my_role).toBe('guest');
    expect(guestTrip!.members).toEqual([]);
    expect(guestTrip!.stats.spots).toBe(1);
    expect(guestTrip!.stats.packing_total).toBe(0);
    expect(guestTrip!.stats.packing_packed).toBe(0);

    const guestSingleRes = await app.inject({
      method: 'GET',
      url: `/api/trips/${tripId}`,
      headers: { cookie: guest.cookie },
    });
    expect(guestSingleRes.statusCode).toBe(200);
    expect(guestSingleRes.json().members).toEqual([]);

    const memberSingleRes = await app.inject({
      method: 'GET',
      url: `/api/trips/${tripId}`,
      headers: { cookie: member.cookie },
    });
    expect(memberSingleRes.statusCode).toBe(200);
    expect(memberSingleRes.json().members).toHaveLength(3);
    expect(memberSingleRes.json().stats.spots).toBe(2);
    expect(memberSingleRes.json().stats.packing_total).toBe(2);
  });

  it('isoliert SSE-Präsenz, Live-Standorte, SSE-Aktivitäten, /trip-activity und /notifications für Gäste', async () => {
    const { member, guest, tripId } = await createTripWithRoles('realtime');

    const memberSse = createMockSseReply();
    const guestSse = createMockSseReply();

    const unsubMember = subscribe(tripId, member.userId, memberSse.reply);
    const unsubGuest = subscribe(tripId, guest.userId, guestSse.reply);

    try {
      // Gast erscheint nicht in der Präsenzliste und erhält keine Präsenz-Events
      expect(onlineUserIds(tripId)).toEqual([member.userId]);
      expect(guestSse.events.some((chunk) => chunk.includes('event: presence'))).toBe(false);

      // Live-Standort geht nur an Mitglieder, nicht an Gäste
      updatePosition(tripId, member.userId, 47.37, 8.54);
      expect(memberSse.events.some((chunk) => chunk.includes('event: position'))).toBe(true);
      expect(guestSse.events.some((chunk) => chunk.includes('event: position'))).toBe(false);

      const since = new Date(Date.now() - 1).toISOString();

      // Interne / private Mutationen dürfen den Gast nicht erreichen
      await app.inject({
        method: 'POST',
        url: '/api/todos',
        headers: { cookie: member.cookie },
        payload: { trip_id: tripId, title: 'Geheimes ToDo' },
      });
      await app.inject({
        method: 'POST',
        url: '/api/diary',
        headers: { cookie: member.cookie },
        payload: { trip_id: tripId, title: 'Privat', content: 'Intern', guest_visible: false },
      });

      // Gast-sichtbarer Eintrag darf den Gast erreichen
      const publicDiaryRes = await app.inject({
        method: 'POST',
        url: '/api/diary',
        headers: { cookie: member.cookie },
        payload: { trip_id: tripId, title: 'Für Gäste', content: 'Hallo', guest_visible: true },
      });
      const publicDiaryId = publicDiaryRes.json().id as number;

      // SSE-Events prüfen
      const guestActivityChunks = guestSse.events.filter((chunk) =>
        chunk.includes('event: activity')
      );
      expect(guestActivityChunks).toHaveLength(1);
      expect(guestActivityChunks[0]).toContain(`"entity_id":${publicDiaryId}`);

      const memberActivityChunks = memberSse.events.filter((chunk) =>
        chunk.includes('event: activity')
      );
      expect(memberActivityChunks.length).toBeGreaterThanOrEqual(3);

      // GET /trip-activity filtert für Gäste auf guest_visible
      const guestBackfill = await app.inject({
        method: 'GET',
        url: `/api/trip-activity?trip_id=${tripId}&since=${encodeURIComponent(since)}`,
        headers: { cookie: guest.cookie },
      });
      expect(guestBackfill.statusCode).toBe(200);
      const guestActivities = guestBackfill.json() as { domain: string; entity_id: number }[];
      expect(guestActivities).toHaveLength(1);
      expect(guestActivities[0].domain).toBe('diary');
      expect(guestActivities[0].entity_id).toBe(publicDiaryId);

      // GET /notifications filtert für Gäste ebenfalls auf guest_visible
      const guestNotifsRes = await app.inject({
        method: 'GET',
        url: `/api/notifications?trip_id=${tripId}`,
        headers: { cookie: guest.cookie },
      });
      expect(guestNotifsRes.statusCode).toBe(200);
      const guestNotifs = guestNotifsRes.json() as {
        id: number;
        domain: string;
        entity_id: number;
      }[];
      expect(guestNotifs).toHaveLength(1);
      expect(guestNotifs[0].entity_id).toBe(publicDiaryId);

      // Member sieht alle Benachrichtigungen (inkl. todos)
      const memberNotifsRes = await app.inject({
        method: 'GET',
        url: `/api/notifications?trip_id=${tripId}`,
        headers: { cookie: member.cookie },
      });
      expect(memberNotifsRes.statusCode).toBe(200);
      const adminNotifFromMember = await app.inject({
        method: 'GET',
        url: `/api/trip-activity?trip_id=${tripId}&since=${encodeURIComponent(since)}`,
        headers: { cookie: member.cookie },
      });
      const todoActivity = (adminNotifFromMember.json() as { id: number; domain: string }[]).find(
        (item) => item.domain === 'todos'
      );
      expect(todoActivity).toBeDefined();

      // Gast darf interne Benachrichtigung nicht als gelesen markieren (403)
      const readForbidden = await app.inject({
        method: 'POST',
        url: `/api/notifications/${todoActivity!.id}/read`,
        headers: { cookie: guest.cookie },
      });
      expect(readForbidden.statusCode).toBe(403);

      // Gast darf sichtbare Benachrichtigung als gelesen markieren (204)
      const readAllowed = await app.inject({
        method: 'POST',
        url: `/api/notifications/${guestNotifs[0].id}/read`,
        headers: { cookie: guest.cookie },
      });
      expect(readAllowed.statusCode).toBe(204);
    } finally {
      clearPosition(tripId, member.userId);
      unsubGuest();
      unsubMember();
    }
  });
});
