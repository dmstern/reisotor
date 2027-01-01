import { beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildTestApp } from '../helpers/buildTestApp.js';

// Regressionsnetz für die Notification-Inbox (#97): trip_activity-Zeilen von ANDEREN Mitgliedern
// landen in der Liste (nicht die eigenen), sind zunächst ungelesen, und lassen sich einzeln bzw.
// komplett als gelesen markieren (notification_reads, siehe db/index.ts). Auth-/Mitgliedschafts-
// Gating folgt demselben requireTripMember()-Muster wie jede andere Urlaub-Route.
describe('notifications routes', () => {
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

  it('lists activity from other members as unread, excludes own activity, and supports marking read', async () => {
    const owner = await register('mira', 'mira@example.com');
    const member = await register('nils', 'nils@example.com');

    const tripRes = await app.inject({
      method: 'POST',
      url: '/api/trips',
      headers: { cookie: owner.cookie },
      payload: { name: 'Inbox-Trip', start_date: '2026-05-01', end_date: '2026-05-05' },
    });
    const tripId = tripRes.json().id;
    await app.inject({
      method: 'POST',
      url: `/api/trips/${tripId}/members`,
      headers: { cookie: owner.cookie },
      payload: { user_id: member.userId },
    });

    // Eigene Aktion des Owners soll NICHT in dessen eigener Inbox auftauchen.
    const ownTodo = await app.inject({
      method: 'POST',
      url: '/api/todos',
      headers: { cookie: owner.cookie },
      payload: { trip_id: tripId, title: 'Sonnencreme einpacken' },
    });
    expect(ownTodo.statusCode).toBe(201);

    // Fremde Aktion (member) soll in der Inbox des Owners auftauchen.
    const memberTodo = await app.inject({
      method: 'POST',
      url: '/api/todos',
      headers: { cookie: member.cookie },
      payload: { trip_id: tripId, title: 'Reisepass prüfen' },
    });
    const memberTodoId = memberTodo.json().id;

    const forbidden = await app.inject({
      method: 'GET',
      url: `/api/notifications?trip_id=${tripId}`,
      headers: { cookie: (await register('otto', 'otto@example.com')).cookie },
    });
    expect(forbidden.statusCode).toBe(403);

    const listRes = await app.inject({
      method: 'GET',
      url: `/api/notifications?trip_id=${tripId}`,
      headers: { cookie: owner.cookie },
    });
    expect(listRes.statusCode).toBe(200);
    const notifications = listRes.json() as {
      id: number;
      domain: string;
      entity_id: number;
      action: string;
      read: boolean;
      actor: { username: string };
    }[];
    expect(notifications.every((n) => n.actor.username !== 'mira')).toBe(true);
    const created = notifications.find(
      (n) => n.entity_id === memberTodoId && n.action === 'created'
    );
    expect(created).toBeTruthy();
    expect(created!.read).toBe(false);

    const readRes = await app.inject({
      method: 'POST',
      url: `/api/notifications/${created!.id}/read`,
      headers: { cookie: owner.cookie },
    });
    expect(readRes.statusCode).toBe(204);

    const afterRead = await app.inject({
      method: 'GET',
      url: `/api/notifications?trip_id=${tripId}`,
      headers: { cookie: owner.cookie },
    });
    expect(
      (afterRead.json() as { id: number; read: boolean }[]).find((n) => n.id === created!.id)?.read
    ).toBe(true);
  });

  it('POST /notifications/read-all marks every unread notification of the trip as read', async () => {
    const owner = await register('paula', 'paula@example.com');
    const member = await register('quentin', 'quentin@example.com');

    const tripRes = await app.inject({
      method: 'POST',
      url: '/api/trips',
      headers: { cookie: owner.cookie },
      payload: { name: 'Read-All-Trip', start_date: '2026-06-01', end_date: '2026-06-05' },
    });
    const tripId = tripRes.json().id;
    await app.inject({
      method: 'POST',
      url: `/api/trips/${tripId}/members`,
      headers: { cookie: owner.cookie },
      payload: { user_id: member.userId },
    });

    await app.inject({
      method: 'POST',
      url: '/api/todos',
      headers: { cookie: member.cookie },
      payload: { trip_id: tripId, title: 'Zelt reservieren' },
    });
    await app.inject({
      method: 'POST',
      url: '/api/todos',
      headers: { cookie: member.cookie },
      payload: { trip_id: tripId, title: 'Karte laden' },
    });

    const readAll = await app.inject({
      method: 'POST',
      url: '/api/notifications/read-all',
      headers: { cookie: owner.cookie },
      payload: { trip_id: tripId },
    });
    expect(readAll.statusCode).toBe(204);

    const listRes = await app.inject({
      method: 'GET',
      url: `/api/notifications?trip_id=${tripId}`,
      headers: { cookie: owner.cookie },
    });
    const notifications = listRes.json() as { read: boolean }[];
    expect(notifications.length).toBeGreaterThan(0);
    expect(notifications.every((n) => n.read)).toBe(true);
  });

  it('liking/commenting on a diary entry creates a notification for other members', async () => {
    const owner = await register('rosa', 'rosa@example.com');
    const member = await register('sven', 'sven@example.com');

    const tripRes = await app.inject({
      method: 'POST',
      url: '/api/trips',
      headers: { cookie: owner.cookie },
      payload: { name: 'Diary-Trip', start_date: '2026-07-01', end_date: '2026-07-05' },
    });
    const tripId = tripRes.json().id;
    await app.inject({
      method: 'POST',
      url: `/api/trips/${tripId}/members`,
      headers: { cookie: owner.cookie },
      payload: { user_id: member.userId },
    });

    const entryRes = await app.inject({
      method: 'POST',
      url: '/api/diary',
      headers: { cookie: owner.cookie },
      payload: { trip_id: tripId, content: 'Toller Tag am Strand', date: '2026-07-02' },
    });
    const entryId = entryRes.json().id;

    await app.inject({
      method: 'POST',
      url: `/api/diary/${entryId}/like`,
      headers: { cookie: member.cookie },
    });
    await app.inject({
      method: 'POST',
      url: `/api/diary/${entryId}/comments`,
      headers: { cookie: member.cookie },
      payload: { content: 'Sieht super aus!' },
    });

    const listRes = await app.inject({
      method: 'GET',
      url: `/api/notifications?trip_id=${tripId}`,
      headers: { cookie: owner.cookie },
    });
    const notifications = listRes.json() as { domain: string; entity_id: number; action: string }[];
    expect(notifications).toContainEqual(
      expect.objectContaining({ domain: 'diary', entity_id: entryId, action: 'liked' })
    );
    expect(notifications).toContainEqual(
      expect.objectContaining({ domain: 'diary', entity_id: entryId, action: 'commented' })
    );
  });

  it('reports changed_fields and specific action_label for tour and spot updates, filtering sensitive fields for guests', async () => {
    const owner = await register('tina', 'tina@example.com');
    const member = await register('urs', 'urs@example.com');
    const guest = await register('vera', 'vera@example.com');

    const tripRes = await app.inject({
      method: 'POST',
      url: '/api/trips',
      headers: { cookie: owner.cookie },
      payload: { name: 'Diff-Trip', start_date: '2026-08-01', end_date: '2026-08-05' },
    });
    const tripId = tripRes.json().id;
    await app.inject({
      method: 'POST',
      url: `/api/trips/${tripId}/members`,
      headers: { cookie: owner.cookie },
      payload: { user_id: member.userId, role: 'member' },
    });
    await app.inject({
      method: 'POST',
      url: `/api/trips/${tripId}/members`,
      headers: { cookie: owner.cookie },
      payload: { user_id: guest.userId, role: 'guest' },
    });

    const ideaRes = await app.inject({
      method: 'POST',
      url: '/api/ideas',
      headers: { cookie: owner.cookie },
      payload: {
        trip_id: tripId,
        title: 'Bootsausflug',
        note: 'Start am Hafen',
        amount: 20,
        paid_by_user_id: owner.userId,
        guest_visible: true,
      },
    });
    const ideaId = ideaRes.json().id;

    const updateIdeaRes = await app.inject({
      method: 'PUT',
      url: `/api/ideas/${ideaId}`,
      headers: { cookie: member.cookie },
      payload: {
        trip_id: tripId,
        title: 'Bootsausflug',
        note: 'Start am Nordhafen',
        amount: 35,
        paid_by_user_id: owner.userId,
        guest_visible: true,
      },
    });
    expect(updateIdeaRes.statusCode).toBe(200);

    const spotRes = await app.inject({
      method: 'POST',
      url: '/api/spots',
      headers: { cookie: owner.cookie },
      payload: {
        trip_id: tripId,
        title: 'Aussichtsturm',
        address: 'Bergweg 1',
        note: 'Schöne Aussicht',
        guest_visible: true,
      },
    });
    const spotId = spotRes.json().id;

    const updateSpotRes = await app.inject({
      method: 'PUT',
      url: `/api/spots/${spotId}`,
      headers: { cookie: member.cookie },
      payload: {
        trip_id: tripId,
        title: 'Aussichtsturm',
        address: 'Bergweg 2',
        note: 'Tolle Aussicht bei Sonnenuntergang',
        guest_visible: true,
      },
    });
    expect(updateSpotRes.statusCode).toBe(200);

    const ownerListRes = await app.inject({
      method: 'GET',
      url: `/api/notifications?trip_id=${tripId}`,
      headers: { cookie: owner.cookie },
    });
    const ownerNotifs = ownerListRes.json() as {
      domain: string;
      entity_id: number;
      action: string;
      action_label: string;
      changed_fields: string[];
      changed_field_labels: string[];
    }[];

    const ideaUpdateNotif = ownerNotifs.find(
      (n) => n.domain === 'ideas' && n.entity_id === ideaId && n.action === 'updated'
    );
    expect(ideaUpdateNotif?.changed_fields).toEqual(['note', 'costs']);
    expect(ideaUpdateNotif?.changed_field_labels).toEqual(['Beschreibung', 'Kosten']);
    expect(ideaUpdateNotif?.action_label).toBe('Beschreibung & Kosten geändert');

    const spotUpdateNotif = ownerNotifs.find(
      (n) => n.domain === 'spots' && n.entity_id === spotId && n.action === 'updated'
    );
    expect(spotUpdateNotif?.changed_fields).toEqual(['note', 'address']);
    expect(spotUpdateNotif?.changed_field_labels).toEqual(['Beschreibung', 'Adresse']);
    expect(spotUpdateNotif?.action_label).toBe('Beschreibung & Adresse geändert');

    const guestListRes = await app.inject({
      method: 'GET',
      url: `/api/notifications?trip_id=${tripId}`,
      headers: { cookie: guest.cookie },
    });
    const guestNotifs = guestListRes.json() as {
      domain: string;
      entity_id: number;
      action: string;
      action_label: string;
      changed_fields: string[];
    }[];
    const guestIdeaNotif = guestNotifs.find(
      (n) => n.domain === 'ideas' && n.entity_id === ideaId && n.action === 'updated'
    );
    expect(guestIdeaNotif?.changed_fields).toEqual(['note']);
    expect(guestIdeaNotif?.action_label).toBe('Beschreibung geändert');

    const guestActivityRes = await app.inject({
      method: 'GET',
      url: `/api/trip-activity?trip_id=${tripId}`,
      headers: { cookie: guest.cookie },
    });
    expect(guestActivityRes.statusCode).toBe(200);
    const guestActivityRows = guestActivityRes.json() as {
      domain: string;
      entity_id: number;
      action: string;
      changed_fields: string | null;
    }[];
    const guestIdeaActivity = guestActivityRows.find(
      (row) => row.domain === 'ideas' && row.entity_id === ideaId && row.action === 'updated'
    );
    expect(guestIdeaActivity?.changed_fields).toBe('["note"]');
  });

  it('GET /notifications/unread-summary aggregates unread counts per trip respecting read status and guest visibility', async () => {
    const owner = await register('willi', 'willi@example.com');
    const member = await register('xena', 'xena@example.com');
    const guest = await register('yannik', 'yannik@example.com');

    const tripARes = await app.inject({
      method: 'POST',
      url: '/api/trips',
      headers: { cookie: owner.cookie },
      payload: { name: 'Summary-Trip-A', create_default_entries: false },
    });
    const tripAId = tripARes.json().id as number;
    const tripBRes = await app.inject({
      method: 'POST',
      url: '/api/trips',
      headers: { cookie: owner.cookie },
      payload: { name: 'Summary-Trip-B', create_default_entries: false },
    });
    const tripBId = tripBRes.json().id as number;

    await app.inject({
      method: 'POST',
      url: `/api/trips/${tripAId}/members`,
      headers: { cookie: owner.cookie },
      payload: { user_id: member.userId, role: 'member' },
    });
    await app.inject({
      method: 'POST',
      url: `/api/trips/${tripAId}/members`,
      headers: { cookie: owner.cookie },
      payload: { user_id: guest.userId, role: 'guest' },
    });
    await app.inject({
      method: 'POST',
      url: `/api/trips/${tripBId}/members`,
      headers: { cookie: owner.cookie },
      payload: { user_id: member.userId, role: 'member' },
    });

    // Eigene Aktion zählt nicht für den Owner
    await app.inject({
      method: 'POST',
      url: '/api/todos',
      headers: { cookie: owner.cookie },
      payload: { trip_id: tripAId, title: 'Eigene Aufgabe' },
    });

    // Fremde Todo-Aktion (für Gäste unsichtbar) + gast-sichtbarer Spot in Trip A
    await app.inject({
      method: 'POST',
      url: '/api/todos',
      headers: { cookie: member.cookie },
      payload: { trip_id: tripAId, title: 'Fremde Aufgabe A' },
    });
    await app.inject({
      method: 'POST',
      url: '/api/spots',
      headers: { cookie: member.cookie },
      payload: { trip_id: tripAId, title: 'Öffentlicher Spot', guest_visible: true },
    });

    // Fremde Todo-Aktion in Trip B
    await app.inject({
      method: 'POST',
      url: '/api/todos',
      headers: { cookie: member.cookie },
      payload: { trip_id: tripBId, title: 'Fremde Aufgabe B' },
    });

    const ownerSummary = await app.inject({
      method: 'GET',
      url: '/api/notifications/unread-summary',
      headers: { cookie: owner.cookie },
    });
    expect(ownerSummary.statusCode).toBe(200);
    expect(ownerSummary.json().by_trip[tripAId]).toBe(2);
    expect(ownerSummary.json().by_trip[tripBId]).toBe(1);

    const guestSummary = await app.inject({
      method: 'GET',
      url: '/api/notifications/unread-summary',
      headers: { cookie: guest.cookie },
    });
    expect(guestSummary.statusCode).toBe(200);
    // Gast sieht nur den gast-sichtbaren Spot (nicht die Todos)
    expect(guestSummary.json().by_trip[tripAId]).toBe(1);

    // Eine Benachrichtigung in Trip A lesen -> Zähler sinkt um 1
    const tripAList = await app.inject({
      method: 'GET',
      url: `/api/notifications?trip_id=${tripAId}`,
      headers: { cookie: owner.cookie },
    });
    const firstId = tripAList.json()[0].id as number;
    await app.inject({
      method: 'POST',
      url: `/api/notifications/${firstId}/read`,
      headers: { cookie: owner.cookie },
    });

    const afterSingleRead = await app.inject({
      method: 'GET',
      url: '/api/notifications/unread-summary',
      headers: { cookie: owner.cookie },
    });
    expect(afterSingleRead.json().by_trip[tripAId]).toBe(1);
    expect(afterSingleRead.json().by_trip[tripBId]).toBe(1);

    // Alle in Trip A als gelesen markieren -> 0
    await app.inject({
      method: 'POST',
      url: '/api/notifications/read-all',
      headers: { cookie: owner.cookie },
      payload: { trip_id: tripAId },
    });

    const afterReadAll = await app.inject({
      method: 'GET',
      url: '/api/notifications/unread-summary',
      headers: { cookie: owner.cookie },
    });
    expect(afterReadAll.json().by_trip[tripAId]).toBe(0);
    expect(afterReadAll.json().by_trip[tripBId]).toBe(1);
  });

  it('POST /notifications/read-all with domain marks only matching domain read', async () => {
    const owner = await register('zoe-domain', 'zoe-domain@example.com');
    const member = await register('anton-domain', 'anton-domain@example.com');

    const tripRes = await app.inject({
      method: 'POST',
      url: '/api/trips',
      headers: { cookie: owner.cookie },
      payload: { name: 'Domain-Read-Trip', create_default_entries: false },
    });
    const tripId = tripRes.json().id as number;

    await app.inject({
      method: 'POST',
      url: `/api/trips/${tripId}/members`,
      headers: { cookie: owner.cookie },
      payload: { user_id: member.userId, role: 'member' },
    });

    await app.inject({
      method: 'POST',
      url: '/api/todos',
      headers: { cookie: member.cookie },
      payload: { trip_id: tripId, title: 'Fremdes Todo' },
    });
    await app.inject({
      method: 'POST',
      url: '/api/spots',
      headers: { cookie: member.cookie },
      payload: { trip_id: tripId, title: 'Fremder Spot' },
    });

    const before = await app.inject({
      method: 'GET',
      url: '/api/notifications/unread-summary',
      headers: { cookie: owner.cookie },
    });
    expect(before.json().by_trip[tripId]).toBe(2);

    const markTodos = await app.inject({
      method: 'POST',
      url: '/api/notifications/read-all',
      headers: { cookie: owner.cookie },
      payload: { trip_id: tripId, domain: 'todos' },
    });
    expect(markTodos.statusCode).toBe(204);

    const after = await app.inject({
      method: 'GET',
      url: '/api/notifications/unread-summary',
      headers: { cookie: owner.cookie },
    });
    expect(after.json().by_trip[tripId]).toBe(1);

    const remaining = await app.inject({
      method: 'GET',
      url: `/api/notifications?trip_id=${tripId}`,
      headers: { cookie: owner.cookie },
    });
    const unreadItems = remaining.json().filter((n: { read: boolean }) => !n.read);
    expect(unreadItems).toHaveLength(1);
    expect(unreadItems[0].domain).toBe('spots');
  });
});
