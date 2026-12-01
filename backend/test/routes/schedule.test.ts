import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import bcrypt from 'bcrypt';
import type { FastifyInstance } from 'fastify';
import { buildTestApp } from '../helpers/buildTestApp.js';

describe('schedule route maps link resolution', () => {
  let app: FastifyInstance;
  let cookie: string;
  let tripId: number;

  beforeAll(async () => {
    const built = await buildTestApp();
    app = built.app;
    built.db
      .prepare('INSERT INTO users (username, password_hash, avatar) VALUES (?, ?, ?)')
      .run('scheduletester', bcrypt.hashSync('correct-horse', 10), '📅');

    const login = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'scheduletester', password: 'correct-horse' },
    });
    const setCookie = login.headers['set-cookie'];
    cookie = Array.isArray(setCookie) ? setCookie.join('; ') : String(setCookie);

    const tripRes = await app.inject({
      method: 'POST',
      url: '/api/trips',
      headers: { cookie },
      payload: { name: 'Termin-Testreise', start_date: '2026-06-01', end_date: '2026-06-10' },
    });
    tripId = tripRes.json().id;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('löst Maps-Kurzlinks bei POST /api/schedule serverseitig zu Koordinaten auf', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      status: 302,
      headers: new Headers({
        location: 'https://www.google.com/maps/place/Test/@38.7139,-9.1394,17z',
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await app.inject({
      method: 'POST',
      url: '/api/schedule',
      headers: { cookie },
      payload: {
        trip_id: tripId,
        date: '2026-06-02',
        title: 'Altstadt-Treff',
        location: 'Praça do Comércio',
        maps_link: 'https://maps.app.goo.gl/abc123',
      },
    });

    expect(res.statusCode).toBe(201);
    const created = res.json();
    expect(created.lat).toBeCloseTo(38.7139, 4);
    expect(created.lng).toBeCloseTo(-9.1394, 4);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('übernimmt explizite Koordinaten bei POST /api/schedule ohne fetch-Aufruf', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const res = await app.inject({
      method: 'POST',
      url: '/api/schedule',
      headers: { cookie },
      payload: {
        trip_id: tripId,
        date: '2026-06-03',
        title: 'Direkter Pin',
        location: 'Miradouro',
        maps_link: 'https://maps.app.goo.gl/ignored',
        lat: 38.715,
        lng: -9.133,
      },
    });

    expect(res.statusCode).toBe(201);
    const created = res.json();
    expect(created.lat).toBe(38.715);
    expect(created.lng).toBe(-9.133);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('übernimmt Koordinaten und Maps-Link vom verknüpften Spot ohne fetch-Aufruf', async () => {
    const spotRes = await app.inject({
      method: 'POST',
      url: '/api/spots',
      headers: { cookie },
      payload: {
        trip_id: tripId,
        title: 'Castelo de São Jorge',
        lat: 38.7139,
        lng: -9.1335,
        maps_link: 'https://www.google.com/maps/@38.7139,-9.1335,17z',
      },
    });
    expect(spotRes.statusCode).toBe(201);
    const spot = spotRes.json();

    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const res = await app.inject({
      method: 'POST',
      url: '/api/schedule',
      headers: { cookie },
      payload: {
        trip_id: tripId,
        date: '2026-06-04',
        title: 'Burgbesuch',
        spot_id: spot.id,
      },
    });

    expect(res.statusCode).toBe(201);
    const created = res.json();
    expect(created.spot_id).toBe(spot.id);
    expect(created.lat).toBe(38.7139);
    expect(created.lng).toBe(-9.1335);
    expect(created.maps_link).toBe('https://www.google.com/maps/@38.7139,-9.1335,17z');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('löst Maps-Kurzlinks bei PUT /api/schedule/:id auf und leert Koordinaten beim Entfernen des Orts', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/schedule',
      headers: { cookie },
      payload: {
        trip_id: tripId,
        date: '2026-06-05',
        title: 'Abendessen',
      },
    });
    expect(createRes.statusCode).toBe(201);
    const created = createRes.json();

    const fetchMock = vi.fn().mockResolvedValue({
      status: 302,
      headers: new Headers({
        location: 'https://www.google.com/maps/place/TimeOut/@38.7069,-9.1456,17z',
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const updateRes = await app.inject({
      method: 'PUT',
      url: `/api/schedule/${created.id}`,
      headers: { cookie },
      payload: {
        trip_id: tripId,
        date: '2026-06-05',
        title: 'Abendessen',
        location: 'Time Out Market',
        maps_link: 'https://maps.app.goo.gl/xyz789',
      },
    });

    expect(updateRes.statusCode).toBe(200);
    const updated = updateRes.json();
    expect(updated.lat).toBeCloseTo(38.7069, 4);
    expect(updated.lng).toBeCloseTo(-9.1456, 4);

    const clearRes = await app.inject({
      method: 'PUT',
      url: `/api/schedule/${created.id}`,
      headers: { cookie },
      payload: {
        trip_id: tripId,
        date: '2026-06-05',
        title: 'Abendessen',
      },
    });

    expect(clearRes.statusCode).toBe(200);
    const cleared = clearRes.json();
    expect(cleared.location).toBeNull();
    expect(cleared.maps_link).toBeNull();
    expect(cleared.lat).toBeNull();
    expect(cleared.lng).toBeNull();
  });
});
