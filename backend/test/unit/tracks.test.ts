import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import bcrypt from 'bcrypt';
import type { FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { buildTestApp } from '../helpers/buildTestApp.js';

// Regressionsnetz für die Standort-Aufzeichnung (routes/tracks.ts, stores/trackRecording.ts):
// Ownership-Gate (nur die aufzeichnende Person darf Punkte anhängen/stoppen/bearbeiten/löschen)
// und Sichtbarkeitsfilter (private Aufzeichnungen bleiben für andere Mitglieder unsichtbar, außer
// nach dem Umschalten auf 'shared') sind die beiden zentralen, leicht kaputtgehenden Regeln hier -
// reine CRUD-Pfade ohne Verzweigungslogik brauchen laut CLAUDE.md keinen eigenen Test.
describe('Standort-Aufzeichnung (/tracks)', () => {
  let app: FastifyInstance;
  let db: Database.Database;
  let ownerCookie: string;
  let memberCookie: string;
  let outsiderCookie: string;
  let tripId: number;

  async function login(username: string, password: string): Promise<string> {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username, password },
    });
    const setCookie = res.headers['set-cookie'];
    return Array.isArray(setCookie) ? setCookie.join('; ') : String(setCookie);
  }

  beforeAll(async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  geometry: { type: 'Point', coordinates: [16.37, 48.2] },
                  properties: {
                    name: 'Stephansdom',
                    city: 'Wien',
                    country: 'Österreich',
                    osm_key: 'tourism',
                    osm_value: 'attraction',
                  },
                },
              ],
            }),
        })
      )
    );

    const built = await buildTestApp();
    app = built.app;
    db = built.db;

    for (const [username, avatar] of [
      ['track-owner', '🧭'],
      ['track-member', '🧑'],
      ['track-outsider', '🧟'],
    ] as const) {
      db.prepare('INSERT INTO users (username, password_hash, avatar) VALUES (?, ?, ?)').run(
        username,
        bcrypt.hashSync('correct-horse', 10),
        avatar
      );
    }

    ownerCookie = await login('track-owner', 'correct-horse');
    memberCookie = await login('track-member', 'correct-horse');
    outsiderCookie = await login('track-outsider', 'correct-horse');

    const create = await app.inject({
      method: 'POST',
      url: '/api/trips',
      headers: { cookie: ownerCookie },
      payload: { name: 'Aufzeichnungs-Trip', start_date: '2030-01-01', end_date: '2030-01-10' },
    });
    tripId = create.json().id as number;

    const memberId = db.prepare('SELECT id FROM users WHERE username = ?').get('track-member') as {
      id: number;
    };
    await app.inject({
      method: 'POST',
      url: `/api/trips/${tripId}/members`,
      headers: { cookie: ownerCookie },
      payload: { user_id: memberId.id },
    });
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
    delete process.env.VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;

    if (app) {
      await app.close();
    }
  });

  it('lehnt POST /tracks für Nicht-Mitglieder mit 403 ab', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/tracks',
      headers: { cookie: outsiderCookie },
      payload: { trip_id: tripId },
    });
    expect(res.statusCode).toBe(403);
  });

  it('legt eine private Aufzeichnung an, die für Mitglieder unsichtbar bleibt', async () => {
    const create = await app.inject({
      method: 'POST',
      url: '/api/tracks',
      headers: { cookie: ownerCookie },
      payload: { trip_id: tripId },
    });
    expect(create.statusCode).toBe(201);
    const track = create.json();
    expect(track.visibility).toBe('private');
    expect(track.user_id).toBeDefined();
    expect(track.author_username).toBe('track-owner');
    expect(track.author_avatar).toBe('🧭');

    const ownerList = await app.inject({
      method: 'GET',
      url: `/api/tracks?trip_id=${tripId}`,
      headers: { cookie: ownerCookie },
    });
    expect(ownerList.json().map((t: { id: number }) => t.id)).toContain(track.id);
    const ownerTrack = ownerList.json().find((t: { id: number }) => t.id === track.id);
    expect(ownerTrack.author_username).toBe('track-owner');
    expect(ownerTrack.author_avatar).toBe('🧭');

    const memberList = await app.inject({
      method: 'GET',
      url: `/api/tracks?trip_id=${tripId}`,
      headers: { cookie: memberCookie },
    });
    expect(memberList.json().map((t: { id: number }) => t.id)).not.toContain(track.id);
  });

  it('fremde Mitglieder können weder Punkte anhängen noch stoppen/bearbeiten/löschen', async () => {
    const create = await app.inject({
      method: 'POST',
      url: '/api/tracks',
      headers: { cookie: ownerCookie },
      payload: { trip_id: tripId },
    });
    const trackId = create.json().id as number;

    const appendPoints = await app.inject({
      method: 'POST',
      url: `/api/tracks/${trackId}/points`,
      headers: { cookie: memberCookie },
      payload: { points: [{ lat: 48.2, lng: 16.37, recorded_at: new Date().toISOString() }] },
    });
    expect(appendPoints.statusCode).toBe(403);

    const stop = await app.inject({
      method: 'POST',
      url: `/api/tracks/${trackId}/stop`,
      headers: { cookie: memberCookie },
    });
    expect(stop.statusCode).toBe(403);

    const update = await app.inject({
      method: 'PUT',
      url: `/api/tracks/${trackId}`,
      headers: { cookie: memberCookie },
      payload: { visibility: 'shared' },
    });
    expect(update.statusCode).toBe(403);

    const suggest = await app.inject({
      method: 'POST',
      url: `/api/tracks/${trackId}/suggest-title`,
      headers: { cookie: memberCookie },
    });
    expect(suggest.statusCode).toBe(403);

    const del = await app.inject({
      method: 'DELETE',
      url: `/api/tracks/${trackId}`,
      headers: { cookie: memberCookie },
    });
    expect(del.statusCode).toBe(403);
  });

  it('erlaubt Mitreisenden die Bearbeitung freigegebener Aufzeichnungen inkl. Tour-Verknüpfung, schützt aber Privat-Wechsel sowie laufende Aufzeichnungen', async () => {
    const createExc = await app.inject({
      method: 'POST',
      url: '/api/ideas',
      headers: { cookie: ownerCookie },
      payload: { trip_id: tripId, title: 'Gemeinsame Tour' },
    });
    const excursionId = createExc.json().id as number;

    const create = await app.inject({
      method: 'POST',
      url: '/api/tracks',
      headers: { cookie: ownerCookie },
      payload: { trip_id: tripId, visibility: 'shared', title: 'Starttitel' },
    });
    const trackId = create.json().id as number;

    // Laufende freigegebene Aufzeichnung: Bearbeiten (Titel, Tour, started_at, shared -> guests) erlaubt
    const updatedWhileRunning = await app.inject({
      method: 'PUT',
      url: `/api/tracks/${trackId}`,
      headers: { cookie: memberCookie },
      payload: {
        title: 'Mitbearbeiteter Titel',
        excursion_id: excursionId,
        visibility: 'guests',
        started_at: '2030-01-04T09:00:00.000Z',
      },
    });
    expect(updatedWhileRunning.statusCode).toBe(200);
    expect(updatedWhileRunning.json().title).toBe('Mitbearbeiteter Titel');
    expect(updatedWhileRunning.json().excursion_id).toBe(excursionId);
    expect(updatedWhileRunning.json().visibility).toBe('guests');
    expect(updatedWhileRunning.json().started_at).toBe('2030-01-04T09:00:00.000Z');

    // Titel-Vorschlag für freigegebene Aufzeichnung erlaubt
    const suggest = await app.inject({
      method: 'POST',
      url: `/api/tracks/${trackId}/suggest-title`,
      headers: { cookie: memberCookie },
    });
    expect(suggest.statusCode).toBe(200);

    // Rückwechsel auf 'private' über PUT ist für Nicht-Autor:innen verboten
    const backToPrivate = await app.inject({
      method: 'PUT',
      url: `/api/tracks/${trackId}`,
      headers: { cookie: memberCookie },
      payload: { visibility: 'private' },
    });
    expect(backToPrivate.statusCode).toBe(403);

    // Laufende Aufzeichnung: Punkte anhängen, stoppen und löschen bleiben owner-only
    const appendPoints = await app.inject({
      method: 'POST',
      url: `/api/tracks/${trackId}/points`,
      headers: { cookie: memberCookie },
      payload: { points: [{ lat: 48.2, lng: 16.37, recorded_at: '2030-01-04T09:05:00.000Z' }] },
    });
    expect(appendPoints.statusCode).toBe(403);

    const stop = await app.inject({
      method: 'POST',
      url: `/api/tracks/${trackId}/stop`,
      headers: { cookie: memberCookie },
    });
    expect(stop.statusCode).toBe(403);

    const deleteWhileRunning = await app.inject({
      method: 'DELETE',
      url: `/api/tracks/${trackId}`,
      headers: { cookie: memberCookie },
    });
    expect(deleteWhileRunning.statusCode).toBe(403);

    // Nach Beendigung durch die aufzeichnende Person darf ein Mitreisender löschen,
    // die gelöschte 'guests'-Aufzeichnung im Papierkorb sehen und wiederherstellen
    const ownerStop = await app.inject({
      method: 'POST',
      url: `/api/tracks/${trackId}/stop`,
      headers: { cookie: ownerCookie },
    });
    expect(ownerStop.statusCode).toBe(200);

    const deleteAfterStop = await app.inject({
      method: 'DELETE',
      url: `/api/tracks/${trackId}`,
      headers: { cookie: memberCookie },
    });
    expect(deleteAfterStop.statusCode).toBe(204);

    const memberTrash = await app.inject({
      method: 'GET',
      url: `/api/trash?trip_id=${tripId}`,
      headers: { cookie: memberCookie },
    });
    expect(
      memberTrash
        .json()
        .find((e: { type: string; id: number }) => e.type === 'location_track' && e.id === trackId)
    ).toBeDefined();

    const restore = await app.inject({
      method: 'POST',
      url: `/api/trash/location_track/${trackId}/restore`,
      headers: { cookie: memberCookie },
    });
    expect(restore.statusCode).toBe(200);
  });

  it('Eigentümer:in kann Punkte anhängen, stoppen und danach abrufen', async () => {
    const create = await app.inject({
      method: 'POST',
      url: '/api/tracks',
      headers: { cookie: ownerCookie },
      payload: { trip_id: tripId },
    });
    const trackId = create.json().id as number;

    const appendPoints = await app.inject({
      method: 'POST',
      url: `/api/tracks/${trackId}/points`,
      headers: { cookie: ownerCookie },
      payload: {
        points: [
          { lat: 48.2, lng: 16.37, recorded_at: '2030-01-02T10:00:00.000Z' },
          {
            lat: 48.21,
            lng: 16.38,
            recorded_at: '2030-01-02T10:00:10.000Z',
            accuracy: 5,
            altitude: 250.5,
          },
        ],
      },
    });
    expect(appendPoints.statusCode).toBe(204);

    const stop = await app.inject({
      method: 'POST',
      url: `/api/tracks/${trackId}/stop`,
      headers: { cookie: ownerCookie },
    });
    expect(stop.statusCode).toBe(200);
    expect(stop.json().ended_at).toBeTruthy();

    const points = await app.inject({
      method: 'GET',
      url: `/api/tracks/${trackId}/points`,
      headers: { cookie: ownerCookie },
    });
    expect(points.json()).toHaveLength(2);
    expect(points.json()[0].lat).toBe(48.2);
    expect(points.json()[0].altitude).toBeNull();
    expect(points.json()[1].altitude).toBe(250.5);
  });

  it('speichert und liefert Höhenwerte (altitude) für Track-Punkte korrekt', async () => {
    const create = await app.inject({
      method: 'POST',
      url: '/api/tracks',
      headers: { cookie: ownerCookie },
      payload: { trip_id: tripId },
    });
    const trackId = create.json().id as number;

    const appendPoints = await app.inject({
      method: 'POST',
      url: `/api/tracks/${trackId}/points`,
      headers: { cookie: ownerCookie },
      payload: {
        points: [
          { lat: 47.1, lng: 11.2, recorded_at: '2030-01-03T08:00:00.000Z', altitude: 540.2 },
          { lat: 47.11, lng: 11.21, recorded_at: '2030-01-03T08:00:05.000Z', altitude: 0 },
          { lat: 47.12, lng: 11.22, recorded_at: '2030-01-03T08:00:10.000Z', altitude: null },
          { lat: 47.13, lng: 11.23, recorded_at: '2030-01-03T08:00:15.000Z' },
        ],
      },
    });
    expect(appendPoints.statusCode).toBe(204);

    const pointsRes = await app.inject({
      method: 'GET',
      url: `/api/tracks/${trackId}/points`,
      headers: { cookie: ownerCookie },
    });
    expect(pointsRes.statusCode).toBe(200);
    const points = pointsRes.json();
    expect(points).toHaveLength(4);
    expect(points[0].altitude).toBe(540.2);
    expect(points[1].altitude).toBe(0);
    expect(points[2].altitude).toBeNull();
    expect(points[3].altitude).toBeNull();
  });

  it('macht eine Aufzeichnung nach dem Umschalten auf "shared" für andere Mitglieder sichtbar', async () => {
    const create = await app.inject({
      method: 'POST',
      url: '/api/tracks',
      headers: { cookie: ownerCookie },
      payload: { trip_id: tripId },
    });
    const trackId = create.json().id as number;

    const beforeShare = await app.inject({
      method: 'GET',
      url: `/api/tracks/${trackId}/points`,
      headers: { cookie: memberCookie },
    });
    expect(beforeShare.statusCode).toBe(403);

    const share = await app.inject({
      method: 'PUT',
      url: `/api/tracks/${trackId}`,
      headers: { cookie: ownerCookie },
      payload: { visibility: 'shared' },
    });
    expect(share.json().visibility).toBe('shared');

    const memberList = await app.inject({
      method: 'GET',
      url: `/api/tracks?trip_id=${tripId}`,
      headers: { cookie: memberCookie },
    });
    expect(memberList.json().map((t: { id: number }) => t.id)).toContain(trackId);

    const afterShare = await app.inject({
      method: 'GET',
      url: `/api/tracks/${trackId}/points`,
      headers: { cookie: memberCookie },
    });
    expect(afterShare.statusCode).toBe(200);
  });

  it('löscht eine Aufzeichnung weich (Papierkorb) statt sie hart zu entfernen', async () => {
    const create = await app.inject({
      method: 'POST',
      url: '/api/tracks',
      headers: { cookie: ownerCookie },
      payload: { trip_id: tripId, visibility: 'shared' },
    });
    const trackId = create.json().id as number;

    const del = await app.inject({
      method: 'DELETE',
      url: `/api/tracks/${trackId}`,
      headers: { cookie: ownerCookie },
    });
    expect(del.statusCode).toBe(204);

    const row = db.prepare('SELECT deleted_at FROM location_tracks WHERE id = ?').get(trackId) as {
      deleted_at: string | null;
    };
    expect(row.deleted_at).toBeTruthy();

    const list = await app.inject({
      method: 'GET',
      url: `/api/tracks?trip_id=${tripId}`,
      headers: { cookie: ownerCookie },
    });
    expect(list.json().map((t: { id: number }) => t.id)).not.toContain(trackId);

    const trash = await app.inject({
      method: 'GET',
      url: `/api/trash?trip_id=${tripId}`,
      headers: { cookie: ownerCookie },
    });
    const trashEntry = trash
      .json()
      .find((e: { type: string; id: number }) => e.type === 'location_track' && e.id === trackId);
    expect(trashEntry).toBeDefined();

    const restore = await app.inject({
      method: 'POST',
      url: `/api/trash/location_track/${trackId}/restore`,
      headers: { cookie: ownerCookie },
    });
    expect(restore.statusCode).toBe(200);
  });

  it('setzt ended_at und end_reason beim Beenden einer Aufzeichnung', async () => {
    const create = await app.inject({
      method: 'POST',
      url: '/api/tracks',
      headers: { cookie: ownerCookie },
      payload: { trip_id: tripId },
    });
    const trackId = create.json().id as number;
    expect(create.json().ended_at).toBeNull();
    expect(create.json().end_reason).toBeNull();

    // Reguläres Beenden
    const stopRes = await app.inject({
      method: 'POST',
      url: `/api/tracks/${trackId}/stop`,
      headers: { cookie: ownerCookie },
      payload: { end_reason: 'completed' },
    });
    expect(stopRes.statusCode).toBe(200);
    expect(stopRes.json().ended_at).toBeTruthy();
    expect(stopRes.json().end_reason).toBe('completed');
    expect(stopRes.json().title).toBeTruthy();
    expect(stopRes.json().title).not.toMatch(/^Aufzeichnung vom/);

    // Abbruch einer neuen Aufzeichnung testen
    const createAborted = await app.inject({
      method: 'POST',
      url: '/api/tracks',
      headers: { cookie: ownerCookie },
      payload: { trip_id: tripId },
    });
    const abortedId = createAborted.json().id as number;

    const abortRes = await app.inject({
      method: 'POST',
      url: `/api/tracks/${abortedId}/stop`,
      headers: { cookie: ownerCookie },
      payload: { end_reason: 'aborted' },
    });
    expect(abortRes.statusCode).toBe(200);
    expect(abortRes.json().ended_at).toBeTruthy();
    expect(abortRes.json().end_reason).toBe('aborted');
    expect(abortRes.json().title).toBeTruthy();
  });

  it('erlaubt das Abfragen eines vorgeschlagenen Titels über POST /tracks/:id/suggest-title', async () => {
    const create = await app.inject({
      method: 'POST',
      url: '/api/tracks',
      headers: { cookie: ownerCookie },
      payload: { trip_id: tripId },
    });
    const trackId = create.json().id as number;

    const res = await app.inject({
      method: 'POST',
      url: `/api/tracks/${trackId}/suggest-title`,
      headers: { cookie: ownerCookie },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().title).toBeTruthy();
    expect(typeof res.json().title).toBe('string');
  });

  it('kann started_at nachträglich anpassen und verschiebt ended_at sowie Punkte synchron', async () => {
    const create = await app.inject({
      method: 'POST',
      url: '/api/tracks',
      headers: { cookie: ownerCookie },
      payload: { trip_id: tripId },
    });
    const track = create.json() as { id: number; started_at: string };
    const trackId = track.id;

    // Einen GPS-Punkt anhängen
    await app.inject({
      method: 'POST',
      url: `/api/tracks/${trackId}/points`,
      headers: { cookie: ownerCookie },
      payload: {
        points: [{ lat: 46.5, lng: 8.0, recorded_at: track.started_at, accuracy: 5 }],
      },
    });

    // Aufzeichnung beenden
    const stopRes = await app.inject({
      method: 'POST',
      url: `/api/tracks/${trackId}/stop`,
      headers: { cookie: ownerCookie },
    });
    const initialEndedAt = stopRes.json().ended_at as string;
    const initialDurationMs =
      new Date(initialEndedAt).getTime() - new Date(track.started_at).getTime();

    // started_at um 1 Stunde nach vorne verschieben
    const newStartedAt = new Date(
      new Date(track.started_at).getTime() + 60 * 60 * 1000
    ).toISOString();

    const updateRes = await app.inject({
      method: 'PUT',
      url: `/api/tracks/${trackId}`,
      headers: { cookie: ownerCookie },
      payload: {
        title: 'Angepasste Wanderung',
        started_at: newStartedAt,
      },
    });
    expect(updateRes.statusCode).toBe(200);
    const updated = updateRes.json() as {
      title: string;
      started_at: string;
      ended_at: string;
    };
    expect(updated.title).toBe('Angepasste Wanderung');
    expect(updated.started_at).toBe(newStartedAt);

    // Dauer muss unverändert geblieben sein
    const newDurationMs =
      new Date(updated.ended_at).getTime() - new Date(updated.started_at).getTime();
    expect(newDurationMs).toBe(initialDurationMs);

    // Punkte müssen synchron verschoben worden sein
    const pointsRes = await app.inject({
      method: 'GET',
      url: `/api/tracks/${trackId}/points`,
      headers: { cookie: ownerCookie },
    });
    const points = pointsRes.json() as { recorded_at: string }[];
    expect(points[0].recorded_at).toBe(newStartedAt);
  });
});
