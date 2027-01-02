import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import bcrypt from 'bcrypt';
import type { FastifyInstance } from 'fastify';
import { buildTestApp } from '../helpers/buildTestApp.js';

describe('trips routes', () => {
  let app: FastifyInstance;
  let testDb: Awaited<ReturnType<typeof buildTestApp>>['db'];
  let cookie: string;

  beforeAll(async () => {
    const built = await buildTestApp();
    app = built.app;
    testDb = built.db;
    built.db
      .prepare('INSERT INTO users (username, password_hash, avatar) VALUES (?, ?, ?)')
      .run('testuser', bcrypt.hashSync('correct-horse', 10), '🧪');

    const login = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'testuser', password: 'correct-horse' },
    });
    const setCookie = login.headers['set-cookie'];
    cookie = Array.isArray(setCookie) ? setCookie.join('; ') : String(setCookie);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('resolves lat/lng from a parseable maps_link and auto-fills image_url', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/trips',
      headers: { cookie },
      payload: {
        name: 'Lissabon',
        start_date: '2026-01-01',
        end_date: '2026-01-10',
        maps_link: 'https://www.google.com/maps/@38.7223,-9.1393,15z',
      },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.lat).toBeCloseTo(38.7223);
    expect(body.lng).toBeCloseTo(-9.1393);
    expect(body.image_url).toContain('tile.openstreetmap.org');
  });

  it('keeps explicit lat/lng untouched when given directly (no maps_link needed)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/trips',
      headers: { cookie },
      payload: {
        name: 'Direkt',
        start_date: '2026-01-01',
        end_date: '2026-01-10',
        lat: 1.5,
        lng: 2.5,
      },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ lat: 1.5, lng: 2.5 });
  });

  it('retains existing coordinates when the maps_link on update does not parse (network fallback stubbed to avoid a real fetch)', async () => {
    // parseLatLngFromText findet in einem nicht-URL-artigen String kein Muster, resolveLatLng würde
    // danach einen echten fetch()-Fallback versuchen (Kurzlink-Redirect-Auflösung) - hier gemockt,
    // damit der Test garantiert ohne Netzwerkzugriff läuft statt nur zufällig schnell zu scheitern.
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network disabled in tests')));

    const created = await app.inject({
      method: 'POST',
      url: '/api/trips',
      headers: { cookie },
      payload: {
        name: 'Mit Koordinaten',
        start_date: '2026-01-01',
        end_date: '2026-01-10',
        lat: 10,
        lng: 20,
      },
    });
    const id = created.json().id;

    const updated = await app.inject({
      method: 'PUT',
      url: `/api/trips/${id}`,
      headers: { cookie },
      payload: {
        name: 'Mit Koordinaten',
        start_date: '2026-01-01',
        end_date: '2026-01-10',
        maps_link: 'kaputter-nicht-parsebarer-link',
      },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toMatchObject({ lat: 10, lng: 20 });
  });

  it('allows creating and updating a trip without start_date and end_date (Issue #319)', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/trips',
      headers: { cookie },
      payload: {
        name: 'Zukunftsplanung ohne Datum',
      },
    });
    expect(created.statusCode).toBe(201);
    const body = created.json();
    expect(body.name).toBe('Zukunftsplanung ohne Datum');
    expect(body.start_date).toBeNull();
    expect(body.end_date).toBeNull();

    const updated = await app.inject({
      method: 'PUT',
      url: `/api/trips/${body.id}`,
      headers: { cookie },
      payload: {
        name: 'Zukunftsplanung mit neuem Namen',
        start_date: null,
        end_date: null,
      },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toMatchObject({
      name: 'Zukunftsplanung mit neuem Namen',
      start_date: null,
      end_date: null,
    });
  });

  it('clears lat/lng when maps_link is explicitly emptied on update', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/trips',
      headers: { cookie },
      payload: {
        name: 'Wird geleert',
        start_date: '2026-01-01',
        end_date: '2026-01-10',
        lat: 5,
        lng: 6,
      },
    });
    const id = created.json().id;

    const updated = await app.inject({
      method: 'PUT',
      url: `/api/trips/${id}`,
      headers: { cookie },
      payload: {
        name: 'Wird geleert',
        start_date: '2026-01-01',
        end_date: '2026-01-10',
        maps_link: '',
      },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toMatchObject({ lat: null, lng: null });
  });

  // Mitgliedschaft (tripAccess.ts) wird vor dem Existenz-Check geprüft: eine Person ohne
  // trip_members-Zeile für 999999 bekommt 403 statt 404, egal ob der Urlaub existiert oder nicht
  // (verrät damit nicht, ob eine fremde id überhaupt existiert).
  it('returns 403 when updating a non-existent (and therefore inaccessible) trip', async () => {
    const res = await app.inject({
      method: 'PUT',
      url: '/api/trips/999999',
      headers: { cookie },
      payload: { name: 'x', start_date: '2026-01-01', end_date: '2026-01-10' },
    });
    expect(res.statusCode).toBe(403);
  });

  // Reiseregion-Infos (utils/regionInfo.ts): Auth-Gating der neuen Route + Fallback-Antwort ohne
  // Koordinaten (kein Reverse-Geocoding möglich, also auch kein Ländercode) + der eigentliche
  // Reverse-Geocoding-/Region-Info-Pfad mit gemocktem fetch (kein echtes Netzwerk in Tests).
  describe('GET /trips/:id/region-info', () => {
    it('requires membership', async () => {
      const created = await app.inject({
        method: 'POST',
        url: '/api/trips',
        headers: { cookie },
        payload: { name: 'Regions-Trip', start_date: '2026-02-01', end_date: '2026-02-05' },
      });
      const id = created.json().id;

      const outsiderRes = await app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: {
          username: 'region-outsider',
          email: 'region-outsider@example.com',
          password: 'correct-horse',
        },
      });
      const outsiderCookie = Array.isArray(outsiderRes.headers['set-cookie'])
        ? outsiderRes.headers['set-cookie'].join('; ')
        : String(outsiderRes.headers['set-cookie']);

      const forbidden = await app.inject({
        method: 'GET',
        url: `/api/trips/${id}/region-info`,
        headers: { cookie: outsiderCookie },
      });
      expect(forbidden.statusCode).toBe(403);
    });

    it('returns an empty result when the trip has no coordinates (no country to resolve)', async () => {
      const created = await app.inject({
        method: 'POST',
        url: '/api/trips',
        headers: { cookie },
        payload: { name: 'Ohne Koordinaten', start_date: '2026-02-01', end_date: '2026-02-05' },
      });
      const id = created.json().id;

      const res = await app.inject({
        method: 'GET',
        url: `/api/trips/${id}/region-info`,
        headers: { cookie },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({
        countryName: null,
        languages: [],
        currency: null,
        exchangeRate: null,
        advisory: null,
      });
    });

    it('resolves the country once from lat/lng and returns region info (mocked external APIs)', async () => {
      const created = await app.inject({
        method: 'POST',
        url: '/api/trips',
        headers: { cookie },
        payload: {
          name: 'Lissabon-Region',
          start_date: '2026-02-01',
          end_date: '2026-02-05',
          lat: 38.7,
          lng: -9.1,
        },
      });
      const id = created.json().id;

      vi.stubGlobal(
        'fetch',
        vi.fn((url: string) => {
          if (url.includes('nominatim.openstreetmap.org')) {
            return Promise.resolve({
              ok: true,
              json: () => Promise.resolve({ address: { country: 'Portugal', country_code: 'pt' } }),
            });
          }

          if (url.includes('restcountries.com')) {
            return Promise.resolve({
              ok: true,
              json: () =>
                Promise.resolve([
                  { languages: { por: 'Portuguese' }, currencies: { EUR: { name: 'Euro' } } },
                ]),
            });
          }

          return Promise.reject(new Error('unexpected URL in test: ' + url));
        })
      );

      const res = await app.inject({
        method: 'GET',
        url: `/api/trips/${id}/region-info`,
        headers: { cookie },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({
        countryName: 'Portugal',
        languages: ['Portuguese'],
        currency: { code: 'EUR', name: 'Euro' },
        advisory: null,
      });
    });

    it('sets default weather_model ecmwf_ifs025 or stores explicitly passed weather_model and updates it', async () => {
      const defaultRes = await app.inject({
        method: 'POST',
        url: '/api/trips',
        headers: { cookie },
        payload: { name: 'Default Model Trip' },
      });
      expect(defaultRes.statusCode).toBe(201);
      expect(defaultRes.json().weather_model).toBe('ecmwf_ifs025');

      const customRes = await app.inject({
        method: 'POST',
        url: '/api/trips',
        headers: { cookie },
        payload: { name: 'Custom Model Trip', weather_model: 'icon_seamless' },
      });
      expect(customRes.statusCode).toBe(201);
      const tripId = customRes.json().id;
      expect(customRes.json().weather_model).toBe('icon_seamless');

      const updateRes = await app.inject({
        method: 'PUT',
        url: `/api/trips/${tripId}`,
        headers: { cookie },
        payload: { name: 'Custom Model Trip', weather_model: 'jma_seamless' },
      });
      expect(updateRes.statusCode).toBe(200);
      expect(updateRes.json().weather_model).toBe('jma_seamless');
    });

    it('clears country_code and country_name when trip coordinates change in PUT /api/trips/:id', async () => {
      const created = await app.inject({
        method: 'POST',
        url: '/api/trips',
        headers: { cookie },
        payload: {
          name: 'Standort-Wechsel',
          lat: 48.8566,
          lng: 2.3522,
        },
      });
      const id = created.json().id;

      // Mock nominatim & restcountries for initial resolve
      vi.stubGlobal(
        'fetch',
        vi.fn((url: string) => {
          if (url.includes('nominatim.openstreetmap.org')) {
            return Promise.resolve({
              ok: true,
              json: () =>
                Promise.resolve({ address: { country: 'Frankreich', country_code: 'fr' } }),
            });
          }

          if (url.includes('restcountries.com')) {
            return Promise.resolve({
              ok: true,
              json: () =>
                Promise.resolve([
                  { languages: { fra: 'French' }, currencies: { EUR: { name: 'Euro' } } },
                ]),
            });
          }

          return Promise.resolve({ ok: false, status: 503 });
        })
      );

      const firstRegionRes = await app.inject({
        method: 'GET',
        url: `/api/trips/${id}/region-info`,
        headers: { cookie },
      });
      expect(firstRegionRes.statusCode).toBe(200);
      expect(firstRegionRes.json().countryName).toBe('Frankreich');

      // Now update location to Norway
      const updated = await app.inject({
        method: 'PUT',
        url: `/api/trips/${id}`,
        headers: { cookie },
        payload: {
          name: 'Standort-Wechsel',
          lat: 59.9139,
          lng: 10.7522,
        },
      });
      expect(updated.statusCode).toBe(200);
      expect(updated.json().country_code).toBeNull();
      expect(updated.json().country_name).toBeNull();

      // Next region-info call should now resolve to Norway
      vi.stubGlobal(
        'fetch',
        vi.fn((url: string) => {
          if (url.includes('nominatim.openstreetmap.org')) {
            return Promise.resolve({
              ok: true,
              json: () => Promise.resolve({ address: { country: 'Norwegen', country_code: 'no' } }),
            });
          }

          if (url.includes('restcountries.com')) {
            return Promise.resolve({
              ok: true,
              json: () =>
                Promise.resolve([
                  {
                    languages: { nor: 'Norwegian' },
                    currencies: { NOK: { name: 'Norwegian Krone' } },
                  },
                ]),
            });
          }

          return Promise.resolve({ ok: false, status: 503 });
        })
      );

      const secondRegionRes = await app.inject({
        method: 'GET',
        url: `/api/trips/${id}/region-info`,
        headers: { cookie },
      });
      expect(secondRegionRes.statusCode).toBe(200);
      expect(secondRegionRes.json().countryName).toBe('Norwegen');
    });
  });

  describe('enriched trip members & stats (Issue #858)', () => {
    it('returns members and aggregated stats excluding soft-deleted records and private drafts', async () => {
      const partnerResult = testDb
        .prepare('INSERT INTO users (username, password_hash, avatar) VALUES (?, ?, ?)')
        .run('partner', bcrypt.hashSync('correct-horse', 10), '🧭');
      const partnerId = Number(partnerResult.lastInsertRowid);

      const created = await app.inject({
        method: 'POST',
        url: '/api/trips',
        headers: { cookie },
        payload: {
          name: 'Statistik-Testreise',
          destination: 'Sizilien',
          start_date: '2026-09-01',
          end_date: '2026-09-10',
          create_default_entries: false,
        },
      });
      expect(created.statusCode).toBe(201);
      const tripId = created.json().id as number;

      await app.inject({
        method: 'POST',
        url: `/api/trips/${tripId}/members`,
        headers: { cookie },
        payload: { user_id: partnerId },
      });

      const spotRes = await app.inject({
        method: 'POST',
        url: '/api/spots',
        headers: { cookie },
        payload: { trip_id: tripId, title: 'Ätna', category: 'Aussichtspunkt' },
      });
      expect(spotRes.statusCode).toBe(201);

      const deletedSpotRes = await app.inject({
        method: 'POST',
        url: '/api/spots',
        headers: { cookie },
        payload: { trip_id: tripId, title: 'Gelöschter Spot', category: 'Sonstiges' },
      });
      await app.inject({
        method: 'DELETE',
        url: `/api/spots/${deletedSpotRes.json().id}`,
        headers: { cookie },
      });

      const tourRes = await app.inject({
        method: 'POST',
        url: '/api/ideas',
        headers: { cookie },
        payload: { trip_id: tripId, title: 'Küstentour' },
      });
      expect(tourRes.statusCode).toBe(201);

      await app.inject({
        method: 'POST',
        url: '/api/diary',
        headers: { cookie },
        payload: { trip_id: tripId, title: 'Tag 1', content: 'Angekommen', date: '2026-09-01' },
      });

      testDb
        .prepare(
          'INSERT INTO diary_entries (trip_id, author_id, title, content, date, created_at, is_draft) VALUES (?, ?, ?, ?, ?, ?, 1)'
        )
        .run(
          tripId,
          partnerId,
          'Fremder Entwurf',
          'Geheim',
          '2026-09-02',
          new Date().toISOString()
        );

      await app.inject({
        method: 'POST',
        url: '/api/packing',
        headers: { cookie },
        payload: {
          trip_id: tripId,
          category: 'Kleidung',
          label: 'T-Shirt',
          quantity: 3,
          packed_count: 2,
        },
      });
      await app.inject({
        method: 'POST',
        url: '/api/packing',
        headers: { cookie },
        payload: {
          trip_id: tripId,
          category: 'Technik',
          label: 'Kamera',
          quantity: 1,
          packed_count: 1,
        },
      });

      const listRes = await app.inject({
        method: 'GET',
        url: '/api/trips',
        headers: { cookie },
      });
      expect(listRes.statusCode).toBe(200);
      const found = listRes.json().find((entry: { id: number }) => entry.id === tripId);
      expect(found).toBeDefined();
      expect(found.members).toEqual([
        { id: 1, username: 'testuser', avatar: '🧪', role: 'admin' },
        { id: partnerId, username: 'partner', avatar: '🧭', role: 'member' },
      ]);
      expect(found.stats).toEqual({
        spots: 1,
        tours: 1,
        diary: 1,
        packing_packed: 3,
        packing_total: 4,
        photos_total: 0,
        photos_not_downloaded: 0,
      });
    });

    it('computes photos_total and photos_not_downloaded excluding own, downloaded, and draft-hidden photos (Issue #1100)', async () => {
      const tinyPng1 =
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
      const tinyPng2 =
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
      const tinyWebp =
        'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';

      const photoPartnerRes = testDb
        .prepare('INSERT INTO users (username, password_hash, avatar) VALUES (?, ?, ?)')
        .run('photopartner', bcrypt.hashSync('correct-horse', 10), '📷');
      const photoPartnerId = Number(photoPartnerRes.lastInsertRowid);
      const partnerLogin = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { username: 'photopartner', password: 'correct-horse' },
      });
      const partnerCookie = partnerLogin.headers['set-cookie'] as string;

      const created = await app.inject({
        method: 'POST',
        url: '/api/trips',
        headers: { cookie },
        payload: { name: 'Foto-Status-Reise', create_default_entries: false },
      });
      expect(created.statusCode).toBe(201);
      const tripId = created.json().id as number;

      await app.inject({
        method: 'POST',
        url: `/api/trips/${tripId}/members`,
        headers: { cookie },
        payload: { user_id: photoPartnerId },
      });

      // Eigener Upload zählt nicht als ungeladen
      const ownUpload = await app.inject({
        method: 'POST',
        url: '/api/photos',
        headers: { cookie },
        payload: { trip_id: tripId, data: tinyPng1, filename: 'own.png' },
      });
      expect(ownUpload.statusCode).toBe(201);

      let userTrip = (
        await app.inject({ method: 'GET', url: `/api/trips/${tripId}`, headers: { cookie } })
      ).json();
      expect(userTrip.stats.photos_total).toBe(1);
      expect(userTrip.stats.photos_not_downloaded).toBe(0);

      // Upload durch Partner: für testuser 1 neues Foto, für photopartner 1 neues Foto (testusers Upload)
      const partnerUpload = await app.inject({
        method: 'POST',
        url: '/api/photos',
        headers: { cookie: partnerCookie },
        payload: { trip_id: tripId, data: tinyPng2, filename: 'partner.png' },
      });
      expect(partnerUpload.statusCode).toBe(201);
      const partnerPhotoId = partnerUpload.json().id as number;

      userTrip = (
        await app.inject({ method: 'GET', url: `/api/trips/${tripId}`, headers: { cookie } })
      ).json();
      expect(userTrip.stats.photos_total).toBe(2);
      expect(userTrip.stats.photos_not_downloaded).toBe(1);

      const partnerTrip = (
        await app.inject({
          method: 'GET',
          url: `/api/trips/${tripId}`,
          headers: { cookie: partnerCookie },
        })
      ).json();
      expect(partnerTrip.stats.photos_total).toBe(2);
      expect(partnerTrip.stats.photos_not_downloaded).toBe(1);

      // testuser markiert Partner-Foto als heruntergeladen
      const markRes = await app.inject({
        method: 'PUT',
        url: `/api/photos/${partnerPhotoId}/downloaded`,
        headers: { cookie },
        payload: { downloaded: true },
      });
      expect(markRes.statusCode).toBe(200);

      userTrip = (
        await app.inject({ method: 'GET', url: `/api/trips/${tripId}`, headers: { cookie } })
      ).json();
      expect(userTrip.stats.photos_total).toBe(2);
      expect(userTrip.stats.photos_not_downloaded).toBe(0);

      // Foto, das nur an einem privaten Tagebuch-Entwurf des Partners hängt, bleibt für testuser unsichtbar
      const draftRes = await app.inject({
        method: 'POST',
        url: '/api/diary',
        headers: { cookie: partnerCookie },
        payload: {
          trip_id: tripId,
          date: '2026-09-02',
          title: 'Entwurf mit Foto',
          content: 'Geheim',
          is_draft: true,
          images: [tinyWebp],
        },
      });
      expect(draftRes.statusCode).toBe(201);

      userTrip = (
        await app.inject({ method: 'GET', url: `/api/trips/${tripId}`, headers: { cookie } })
      ).json();
      expect(userTrip.stats.photos_total).toBe(2);
      expect(userTrip.stats.photos_not_downloaded).toBe(0);
    });

    it('includes unread_notifications count on GET /trips and GET /trips/:id', async () => {
      const partnerReg = await app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: {
          username: 'unread-partner',
          email: 'unread-partner@example.com',
          password: 'correct-horse',
        },
      });
      const partnerId = partnerReg.json().id as number;
      const partnerCookie = Array.isArray(partnerReg.headers['set-cookie'])
        ? partnerReg.headers['set-cookie'].join('; ')
        : String(partnerReg.headers['set-cookie']);

      const guestReg = await app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: {
          username: 'unread-guest',
          email: 'unread-guest@example.com',
          password: 'correct-horse',
        },
      });
      const guestId = guestReg.json().id as number;
      const guestCookie = Array.isArray(guestReg.headers['set-cookie'])
        ? guestReg.headers['set-cookie'].join('; ')
        : String(guestReg.headers['set-cookie']);

      const created = await app.inject({
        method: 'POST',
        url: '/api/trips',
        headers: { cookie },
        payload: { name: 'Unread-Count-Trip', create_default_entries: false },
      });
      const tripId = created.json().id as number;

      await app.inject({
        method: 'POST',
        url: `/api/trips/${tripId}/members`,
        headers: { cookie },
        payload: { user_id: partnerId, role: 'member' },
      });
      await app.inject({
        method: 'POST',
        url: `/api/trips/${tripId}/members`,
        headers: { cookie },
        payload: { user_id: guestId, role: 'guest' },
      });

      // Eigene Aktion zählt nicht
      await app.inject({
        method: 'POST',
        url: '/api/todos',
        headers: { cookie },
        payload: { trip_id: tripId, title: 'Eigenes Todo' },
      });
      // Fremdes Todo (nur für Mitglieder sichtbar) + fremder gast-sichtbarer Spot
      await app.inject({
        method: 'POST',
        url: '/api/todos',
        headers: { cookie: partnerCookie },
        payload: { trip_id: tripId, title: 'Fremdes Todo' },
      });
      await app.inject({
        method: 'POST',
        url: '/api/spots',
        headers: { cookie: partnerCookie },
        payload: { trip_id: tripId, title: 'Sichtbarer Spot', guest_visible: true },
      });

      const listRes = await app.inject({
        method: 'GET',
        url: '/api/trips',
        headers: { cookie },
      });
      const listedTrip = listRes.json().find((entry: { id: number }) => entry.id === tripId);
      expect(listedTrip.unread_notifications).toBe(2);

      const singleRes = await app.inject({
        method: 'GET',
        url: `/api/trips/${tripId}`,
        headers: { cookie },
      });
      expect(singleRes.json().unread_notifications).toBe(2);

      const guestTripRes = await app.inject({
        method: 'GET',
        url: `/api/trips/${tripId}`,
        headers: { cookie: guestCookie },
      });
      expect(guestTripRes.json().unread_notifications).toBe(1);

      await app.inject({
        method: 'POST',
        url: '/api/notifications/read-all',
        headers: { cookie },
        payload: { trip_id: tripId },
      });

      const afterReadRes = await app.inject({
        method: 'GET',
        url: `/api/trips/${tripId}`,
        headers: { cookie },
      });
      expect(afterReadRes.json().unread_notifications).toBe(0);
    });
  });

  describe('trip user preferences (Issue #928)', () => {
    it('returns default preferences and persists partial/full updates per trip and user', async () => {
      const tripRes = await app.inject({
        method: 'POST',
        url: '/api/trips',
        headers: { cookie },
        payload: { name: 'Prefs Trip', create_default_entries: false },
      });
      expect(tripRes.statusCode).toBe(201);
      const tripId = tripRes.json().id as number;

      const otherTripRes = await app.inject({
        method: 'POST',
        url: '/api/trips',
        headers: { cookie },
        payload: { name: 'Other Trip', create_default_entries: false },
      });
      const otherTripId = otherTripRes.json().id as number;

      // Default preferences
      const initialGet = await app.inject({
        method: 'GET',
        url: `/api/trips/${tripId}/preferences`,
        headers: { cookie },
      });
      expect(initialGet.statusCode).toBe(200);
      expect(initialGet.json()).toEqual({
        spots_view_mode: 'list',
        spots_group_by: 'none',
        spots_sort_mode: 'date',
        spots_category_filter: [],
        spots_status_filter: [],
        spots_tour_role_filter: [],
      });

      // Partial update
      const firstPut = await app.inject({
        method: 'PUT',
        url: `/api/trips/${tripId}/preferences`,
        headers: { cookie },
        payload: {
          spots_view_mode: 'list',
          spots_group_by: 'status',
          spots_category_filter: ['Strand', 'Strand', 'Kulinarik'],
        },
      });
      expect(firstPut.statusCode).toBe(200);
      expect(firstPut.json()).toEqual({
        spots_view_mode: 'list',
        spots_group_by: 'status',
        spots_sort_mode: 'date',
        spots_category_filter: ['Strand', 'Kulinarik'],
        spots_status_filter: [],
        spots_tour_role_filter: [],
      });

      // Second partial update preserves earlier fields and supports 'none' grouping
      const secondPut = await app.inject({
        method: 'PUT',
        url: `/api/trips/${tripId}/preferences`,
        headers: { cookie },
        payload: {
          spots_group_by: 'none',
          spots_sort_mode: 'likes',
          spots_status_filter: ['planned', 'done'],
          spots_tour_role_filter: ['excursion'],
        },
      });
      expect(secondPut.statusCode).toBe(200);
      expect(secondPut.json()).toEqual({
        spots_view_mode: 'list',
        spots_group_by: 'none',
        spots_sort_mode: 'likes',
        spots_category_filter: ['Strand', 'Kulinarik'],
        spots_status_filter: ['planned', 'done'],
        spots_tour_role_filter: ['excursion'],
      });

      // Verify other trip still has defaults
      const otherTripGet = await app.inject({
        method: 'GET',
        url: `/api/trips/${otherTripId}/preferences`,
        headers: { cookie },
      });
      expect(otherTripGet.statusCode).toBe(200);
      expect(otherTripGet.json().spots_view_mode).toBe('list');
      expect(otherTripGet.json().spots_group_by).toBe('none');

      // Invite second user and verify user isolation
      const regRes = await app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: {
          username: 'seconduser',
          email: 'second@example.com',
          password: 'correct-horse-password',
          avatar: '🧭',
        },
      });
      expect(regRes.statusCode).toBe(201);
      const secondCookie = regRes.headers['set-cookie'] as string;
      const secondUserId = regRes.json().id as number;

      // Non-member gets 403
      const forbiddenGet = await app.inject({
        method: 'GET',
        url: `/api/trips/${tripId}/preferences`,
        headers: { cookie: secondCookie },
      });
      expect(forbiddenGet.statusCode).toBe(403);

      await app.inject({
        method: 'POST',
        url: `/api/trips/${tripId}/members`,
        headers: { cookie },
        payload: { user_id: secondUserId },
      });

      const secondUserGet = await app.inject({
        method: 'GET',
        url: `/api/trips/${tripId}/preferences`,
        headers: { cookie: secondCookie },
      });
      expect(secondUserGet.statusCode).toBe(200);
      expect(secondUserGet.json()).toEqual({
        spots_view_mode: 'list',
        spots_group_by: 'none',
        spots_sort_mode: 'date',
        spots_category_filter: [],
        spots_status_filter: [],
        spots_tour_role_filter: [],
      });

      // Invalid payload returns 400
      const invalidPut = await app.inject({
        method: 'PUT',
        url: `/api/trips/${tripId}/preferences`,
        headers: { cookie },
        payload: { spots_view_mode: 'invalid-mode' },
      });
      expect(invalidPut.statusCode).toBe(400);

      const invalidFilterPut = await app.inject({
        method: 'PUT',
        url: `/api/trips/${tripId}/preferences`,
        headers: { cookie },
        payload: { spots_status_filter: ['unknown'] },
      });
      expect(invalidFilterPut.statusCode).toBe(400);

      const oversizedCategoryPut = await app.inject({
        method: 'PUT',
        url: `/api/trips/${tripId}/preferences`,
        headers: { cookie },
        payload: { spots_category_filter: ['x'.repeat(101)] },
      });
      expect(oversizedCategoryPut.statusCode).toBe(400);
    });
  });
});
