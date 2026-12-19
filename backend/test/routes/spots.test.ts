import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import bcrypt from 'bcrypt';
import type { FastifyInstance } from 'fastify';
import { buildTestApp } from '../helpers/buildTestApp.js';
import { clearPhotoCache } from '../../src/utils/placePhoto.js';

describe('spots route coordinate preservation', () => {
  let app: FastifyInstance;
  let cookie: string;
  let tripId: number;

  beforeAll(async () => {
    const built = await buildTestApp();
    app = built.app;
    built.db
      .prepare('INSERT INTO users (username, password_hash, avatar) VALUES (?, ?, ?)')
      .run('spottester', bcrypt.hashSync('correct-horse', 10), '🗺️');

    const login = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'spottester', password: 'correct-horse' },
    });
    const setCookie = login.headers['set-cookie'];
    cookie = Array.isArray(setCookie) ? setCookie.join('; ') : String(setCookie);

    const tripRes = await app.inject({
      method: 'POST',
      url: '/api/trips',
      headers: { cookie },
      payload: { name: 'Spot-Testreise', start_date: '2026-06-01', end_date: '2026-06-10' },
    });
    tripId = tripRes.json().id;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearPhotoCache();
  });

  it('creates a spot with coordinates and preserves them on edit without maps_link', async () => {
    // 1. Create a spot with coordinates (e.g. from manual pin)
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/spots',
      headers: { cookie },
      payload: {
        trip_id: tripId,
        title: 'Hotel Alfama',
        category: 'Unterkunft',
        lat: 38.72,
        lng: -9.12,
        address: 'Rua de São Pedro 12',
        link: 'https://www.booking.com/hotel/pt/alfama.html',
      },
    });
    expect(createRes.statusCode).toBe(201);
    const created = createRes.json();
    expect(created.lat).toBe(38.72);
    expect(created.lng).toBe(-9.12);
    expect(created.link).toBe('https://www.booking.com/hotel/pt/alfama.html');

    // 2. Edit spot: change title/address/link, but DO NOT provide lat/lng/maps_link
    const updateRes = await app.inject({
      method: 'PUT',
      url: `/api/spots/${created.id}`,
      headers: { cookie },
      payload: {
        trip_id: tripId,
        title: 'Hotel Alfama Renoviert',
        category: 'Unterkunft',
        address: 'Rua dos Caminhos de Ferro 40',
        link: 'https://www.airbnb.de/rooms/998877',
        // lat, lng, maps_link omitted/undefined!
      },
    });
    expect(updateRes.statusCode).toBe(200);

    // 3. Verify coordinates were not wiped and link was updated
    const getRes = await app.inject({
      method: 'GET',
      url: `/api/spots?trip_id=${tripId}`,
      headers: { cookie },
    });
    const spots = getRes.json();
    const spot = spots.find((s: { id: number }) => s.id === created.id);
    expect(spot.title).toBe('Hotel Alfama Renoviert');
    expect(spot.address).toBe('Rua dos Caminhos de Ferro 40');
    expect(spot.link).toBe('https://www.airbnb.de/rooms/998877');
    expect(spot.lat).toBe(38.72);
    expect(spot.lng).toBe(-9.12);

    // 4. Edit spot: clear link explicitly
    const clearLinkRes = await app.inject({
      method: 'PUT',
      url: `/api/spots/${created.id}`,
      headers: { cookie },
      payload: {
        trip_id: tripId,
        title: 'Hotel Alfama Ohne Link',
        link: null,
      },
    });
    expect(clearLinkRes.statusCode).toBe(200);
    const clearedSpot = clearLinkRes.json();
    expect(clearedSpot.link).toBeNull();
  });

  it('auto-populates cleaned link when maps_link is a booking link and link is omitted (issue #607)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network disabled in tests')));

    const res = await app.inject({
      method: 'POST',
      url: '/api/spots',
      headers: { cookie },
      payload: {
        trip_id: tripId,
        title: 'Booking Spot Test',
        category: 'Unterkunft',
        maps_link:
          'https://www.booking.com/hotel/at/sacher.html?aid=123456&label=gen173nr&checkin=2026-09-01',
      },
    });
    expect(res.statusCode).toBe(201);
    const created = res.json();
    expect(created.link).toBe('https://www.booking.com/hotel/at/sacher.html?checkin=2026-09-01');
  });

  it('auto-populates cleaned link and resolves coordinates when maps_link is a HappyCow link (issue #974)', async () => {
    const mockHappyCowHtml = `
      <html>
        <head>
          <script type="application/ld+json">
            {
              "@type": "Restaurant",
              "name": "VielSinn",
              "geo": { "@type": "GeoCoordinates", "latitude": 53.8905474, "longitude": 11.4681203 }
            }
          </script>
        </head>
      </html>
    `;

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        status: 200,
        url: 'https://www.happycow.net/reviews/vielsinn-wismar-341900',
        headers: new Headers(),
        text: () => Promise.resolve(mockHappyCowHtml),
      })
    );

    const res = await app.inject({
      method: 'POST',
      url: '/api/spots',
      headers: { cookie },
      payload: {
        trip_id: tripId,
        title: 'VielSinn',
        category: 'Restaurant',
        maps_link: 'https://www.happycow.net/reviews/vielsinn-wismar-341900?utm_source=test',
      },
    });
    expect(res.statusCode).toBe(201);
    const created = res.json();
    expect(created.link).toBe('https://www.happycow.net/reviews/vielsinn-wismar-341900');
    expect(created.lat).toBeCloseTo(53.8905474, 5);
    expect(created.lng).toBeCloseTo(11.4681203, 5);
  });

  it('allows explicitly clearing coordinates by passing null', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/spots',
      headers: { cookie },
      payload: {
        trip_id: tripId,
        title: 'Spot mit Pin',
        category: 'Aussichtspunkt',
        lat: 38.71,
        lng: -9.13,
      },
    });
    const created = createRes.json();
    expect(created.lat).toBe(38.71);

    // Clear coordinates explicitly
    const updateRes = await app.inject({
      method: 'PUT',
      url: `/api/spots/${created.id}`,
      headers: { cookie },
      payload: {
        trip_id: tripId,
        title: 'Spot ohne Pin',
        category: 'Aussichtspunkt',
        lat: null,
        lng: null,
      },
    });
    expect(updateRes.statusCode).toBe(200);

    const getRes = await app.inject({
      method: 'GET',
      url: `/api/spots?trip_id=${tripId}`,
      headers: { cookie },
    });
    const spots = getRes.json();
    const spot = spots.find((s: { id: number }) => s.id === created.id);
    expect(spot.lat).toBeNull();
    expect(spot.lng).toBeNull();
  });

  it('manages visit dates via /spots/:id/dates without touching schedule_items and keeps done on date removal (#800)', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/spots',
      headers: { cookie },
      payload: { trip_id: tripId, title: 'Café Pastéis', category: 'Essen & Trinken' },
    });
    expect(createRes.statusCode).toBe(201);
    const spotId = createRes.json().id as number;
    expect(createRes.json().dates).toEqual([]);

    const addDate1 = await app.inject({
      method: 'POST',
      url: `/api/spots/${spotId}/dates`,
      headers: { cookie },
      payload: { date: '2026-06-02', done: true },
    });
    expect(addDate1.statusCode).toBe(201);
    expect(addDate1.json().spot_done).toBe(true);
    expect(addDate1.json().dates).toHaveLength(1);
    const date1Id = addDate1.json().entry.id as number;

    const addDate2 = await app.inject({
      method: 'POST',
      url: `/api/spots/${spotId}/dates`,
      headers: { cookie },
      payload: { date: '2026-06-05' },
    });
    expect(addDate2.statusCode).toBe(201);
    const date2Id = addDate2.json().entry.id as number;

    const patchRes = await app.inject({
      method: 'PATCH',
      url: `/api/spots/${spotId}/dates/${date2Id}`,
      headers: { cookie },
      payload: { done: true },
    });
    expect(patchRes.statusCode).toBe(200);
    expect(patchRes.json().entry.done).toBe(1);

    // Manueller Kalender-Termin mit Spot als Orts-Referenz ändert weder spot_dates noch done
    const schedRes = await app.inject({
      method: 'POST',
      url: '/api/schedule',
      headers: { cookie },
      payload: {
        trip_id: tripId,
        date: '2026-06-09',
        title: 'Abendessen',
        spot_id: spotId,
        done: false,
      },
    });
    expect(schedRes.statusCode).toBe(201);

    const del1 = await app.inject({
      method: 'DELETE',
      url: `/api/spots/${spotId}/dates/${date1Id}`,
      headers: { cookie },
    });
    expect(del1.statusCode).toBe(204);

    const del2 = await app.inject({
      method: 'DELETE',
      url: `/api/spots/${spotId}/dates/${date2Id}`,
      headers: { cookie },
    });
    expect(del2.statusCode).toBe(204);

    // Nach Entfernen aller Besuchstage bleibt done = 1 auf dem Spot erhalten (#800)
    const getRes = await app.inject({
      method: 'GET',
      url: `/api/spots?trip_id=${tripId}`,
      headers: { cookie },
    });
    const updatedSpot = getRes.json().find((s: { id: number }) => s.id === spotId);
    expect(updatedSpot.dates).toEqual([]);
    expect(updatedSpot.done).toBe(1);
  });

  describe('GET /api/spots/preview', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
      clearPhotoCache();
    });

    it('returns place name and resolves a photo when name and coordinates are provided', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(() =>
          Promise.resolve({
            ok: true,
            text: () =>
              Promise.resolve(
                `<div id="resitem-0">
                  <a data-origurl="https://upload.wikimedia.org/wikipedia/commons/stephansdom.jpg"
                     data-referenceurl="https://example.com/stephansdom">
                    <img src="https://upload.wikimedia.org/wikipedia/commons/thumb/stephansdom.jpg" />
                    <p class="tile-title">Stephansdom</p>
                  </a>
                </div>`
              ),
            json: () => Promise.resolve({ query: { pages: [] } }),
          })
        )
      );

      const res = await app.inject({
        method: 'GET',
        url: '/api/spots/preview?name=Stephansdom&lat=48.2085&lng=16.3738&city=Wien',
        headers: { cookie },
      });
      expect(res.statusCode).toBe(200);
      const data = res.json();
      expect(data.name).toBe('Stephansdom');
      // Should find a photo or null, but never throw 500
      expect(data).toHaveProperty('imageUrl');
      expect(Array.isArray(data.images)).toBe(true);
    });

    it('returns imageUrl null when place has no photo without throwing', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(() =>
          Promise.resolve({
            ok: true,
            text: () => Promise.resolve(''),
            json: () => Promise.resolve({ query: { pages: [] } }),
          })
        )
      );

      const res = await app.inject({
        method: 'GET',
        url: '/api/spots/preview?name=UnbekannterOrtXYZ12345',
        headers: { cookie },
      });
      expect(res.statusCode).toBe(200);
      const data = res.json();
      expect(data.name).toBe('UnbekannterOrtXYZ12345');
      expect(data.imageUrl).toBeNull();
      expect(Array.isArray(data.images)).toBe(true);
      expect(data.images).toEqual([]);
    });

    it('accepts variant=banner parameter and handles banner requests', async () => {
      const fetchMock = vi.fn(() =>
        Promise.resolve({
          ok: true,
          text: () => Promise.resolve(''),
          json: () => Promise.resolve({ query: { pages: [] } }),
        })
      );
      vi.stubGlobal('fetch', fetchMock);

      const res = await app.inject({
        method: 'GET',
        url: '/api/spots/preview?name=Lissabon&variant=banner',
        headers: { cookie },
      });
      expect(res.statusCode).toBe(200);
      const data = res.json();
      expect(data.name).toBe('Lissabon');
      expect(Array.isArray(data.images)).toBe(true);
      expect(
        fetchMock.mock.calls.some(([callUrl]) => String(callUrl).includes('pithumbsize=2000'))
      ).toBe(true);
    });

    it('limits returned photos when limit=1 and safely clamps invalid limits', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(() =>
          Promise.resolve({
            ok: true,
            text: () =>
              Promise.resolve(
                `<div id="resitem-0">
                  <a data-origurl="https://upload.wikimedia.org/wikipedia/commons/photo1.jpg"
                     data-referenceurl="https://example.com/photo1">
                    <img src="https://upload.wikimedia.org/wikipedia/commons/thumb/photo1.jpg" />
                    <p class="tile-title">Ort 1</p>
                  </a>
                </div>
                <div id="resitem-1">
                  <a data-origurl="https://upload.wikimedia.org/wikipedia/commons/photo2.jpg"
                     data-referenceurl="https://example.com/photo2">
                    <img src="https://upload.wikimedia.org/wikipedia/commons/thumb/photo2.jpg" />
                    <p class="tile-title">Ort 2</p>
                  </a>
                </div>`
              ),
            json: () => Promise.resolve({ query: { pages: [] } }),
          })
        )
      );

      const limitedRes = await app.inject({
        method: 'GET',
        url: '/api/spots/preview?name=LimitOrt&lat=48.2&lng=16.3&limit=1',
        headers: { cookie },
      });
      expect(limitedRes.statusCode).toBe(200);
      expect(limitedRes.json().images.length).toBeLessThanOrEqual(1);

      const zeroRes = await app.inject({
        method: 'GET',
        url: '/api/spots/preview?name=ZeroLimitOrt&lat=48.2&lng=16.3&limit=0',
        headers: { cookie },
      });
      expect(zeroRes.statusCode).toBe(200);
      expect(zeroRes.json().images.length).toBeLessThanOrEqual(1);

      const invalidRes = await app.inject({
        method: 'GET',
        url: '/api/spots/preview?name=InvalidLimitOrt&lat=48.2&lng=16.3&limit=abc',
        headers: { cookie },
      });
      expect(invalidRes.statusCode).toBe(200);
      expect(Array.isArray(invalidRes.json().images)).toBe(true);
    });

    it('resolves booking link preview with accommodation fields (issue #607)', async () => {
      const mockBookingHtml = `
        <!DOCTYPE html>
        <html>
          <head>
            <script type="application/ld+json">
              {
                "@context": "https://schema.org",
                "@type": "Hotel",
                "name": "Grand Hotel Wien – Aktualisierte Preise für 2026",
                "image": "https://images.example.com/grand-hotel.jpg",
                "address": {
                  "@type": "PostalAddress",
                  "streetAddress": "Kärntner Ring 9",
                  "postalCode": "1010",
                  "addressLocality": "Wien",
                  "addressCountry": "Österreich"
                },
                "geo": {
                  "@type": "GeoCoordinates",
                  "latitude": 48.2014,
                  "longitude": 16.3712
                },
                "offers": {
                  "@type": "Offer",
                  "price": 280,
                  "priceCurrency": "EUR"
                },
                "checkinTime": "15:00",
                "checkoutTime": "11:00",
                "telephone": "+43 1 515800"
              }
            </script>
          </head>
        </html>
      `;

      vi.stubGlobal(
        'fetch',
        vi.fn((url: string) => {
          if (String(url).includes('booking.com')) {
            return Promise.resolve({
              status: 200,
              url: 'https://www.booking.com/hotel/at/grand-hotel-wien.html?checkin=2026-09-10&checkout=2026-09-15',
              text: () => Promise.resolve(mockBookingHtml),
            });
          }

          return Promise.resolve({
            ok: true,
            text: () => Promise.resolve(''),
            json: () => Promise.resolve({ query: { pages: [] } }),
          });
        })
      );

      const testLink =
        'https://www.booking.com/hotel/at/grand-hotel-wien.html?checkin=2026-09-10&checkout=2026-09-15&aid=123&utm_source=test';
      const res = await app.inject({
        method: 'GET',
        url: `/api/spots/preview?maps_link=${encodeURIComponent(testLink)}`,
        headers: { cookie },
      });

      expect(res.statusCode).toBe(200);
      const data = res.json();
      expect(data.name).toBe('Grand Hotel Wien');
      expect(data.category).toBe('Unterkunft');
      expect(data.imageUrl).toBe('https://images.example.com/grand-hotel.jpg');
      expect(data.address).toBe('Kärntner Ring 9, 1010 Wien, Österreich');
      expect(data.city).toBe('Wien');
      expect(data.amount).toBe(280);
      expect(data.currency).toBe('EUR');
      expect(data.lat).toBe(48.2014);
      expect(data.lng).toBe(16.3712);
      expect(data.checkin).toBe('15:00');
      expect(data.checkout).toBe('11:00');
      expect(data.startDate).toBe('2026-09-10');
      expect(data.endDate).toBe('2026-09-15');
      expect(data.sourceUrl).toBe(
        'https://www.booking.com/hotel/at/grand-hotel-wien.html?checkin=2026-09-10&checkout=2026-09-15'
      );
      expect(data.contact).toBe('+43 1 515800');
    });

    it('resolves HappyCow link preview with restaurant fields, provider and attributes (issue #974)', async () => {
      const mockHappyCowHtml = `
        <!DOCTYPE html>
        <html>
          <head>
            <meta property="og:description" content="100% vegan restaurant in Wismar." />
            <script type="application/ld+json">
              {
                "@context": "https://schema.org",
                "@type": "Restaurant",
                "name": "VielSinn",
                "image": "https://cdn.happycow.net/photos/vielsinn.jpg",
                "address": {
                  "@type": "PostalAddress",
                  "streetAddress": "Schatterau 16",
                  "postalCode": "23966",
                  "addressLocality": "Wismar",
                  "addressCountry": "Deutschland"
                },
                "geo": {
                  "@type": "GeoCoordinates",
                  "latitude": 53.8905474,
                  "longitude": 11.4681203
                },
                "telephone": "+49 3841 123456"
              }
            </script>
          </head>
        </html>
      `;

      vi.stubGlobal(
        'fetch',
        vi.fn((url: string) => {
          if (String(url).includes('happycow.net')) {
            return Promise.resolve({
              status: 200,
              url: 'https://www.happycow.net/reviews/vielsinn-wismar-341900',
              headers: new Headers(),
              text: () => Promise.resolve(mockHappyCowHtml),
            });
          }

          return Promise.resolve({
            ok: true,
            text: () => Promise.resolve(''),
            json: () => Promise.resolve({ query: { pages: [] } }),
          });
        })
      );

      const testLink = 'https://www.happycow.net/reviews/vielsinn-wismar-341900?utm_source=test';
      const res = await app.inject({
        method: 'GET',
        url: `/api/spots/preview?maps_link=${encodeURIComponent(testLink)}`,
        headers: { cookie },
      });

      expect(res.statusCode).toBe(200);
      const data = res.json();
      expect(data.name).toBe('VielSinn');
      expect(data.category).toBe('Restaurant');
      expect(data.imageUrl).toBe('https://cdn.happycow.net/photos/vielsinn.jpg');
      expect(data.address).toBe('Schatterau 16, 23966 Wismar, Deutschland');
      expect(data.city).toBe('Wismar');
      expect(data.lat).toBe(53.8905474);
      expect(data.lng).toBe(11.4681203);
      expect(data.contact).toBe('+49 3841 123456');
      expect(data.provider).toBe('happycow');
      expect(data.attributes).toEqual(['vegan']);
      expect(data.sourceUrl).toBe('https://www.happycow.net/reviews/vielsinn-wismar-341900');
    });
  });

  describe('budget sync for non-accommodation spots (#869)', () => {
    it('stores planned spot amount without creating a budget item until paid_by_user_id is set', async () => {
      const meRes = await app.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { cookie },
      });
      const userId = meRes.json().id as number;

      const createRes = await app.inject({
        method: 'POST',
        url: '/api/spots',
        headers: { cookie },
        payload: {
          trip_id: tripId,
          title: 'Louvre Museum',
          category: 'Museum',
          amount: 22,
          dates: [{ date: '2026-06-05' }, { date: '2026-06-03' }],
        },
      });
      expect(createRes.statusCode).toBe(201);
      const created = createRes.json();
      expect(created.amount).toBe(22);
      expect(created.paid_by_user_id).toBeNull();
      expect(created.budget_expense_id).toBeNull();

      const budgetBefore = await app.inject({
        method: 'GET',
        url: `/api/budget?trip_id=${tripId}`,
        headers: { cookie },
      });
      const matchingBefore = budgetBefore
        .json()
        .filter((item: { title: string }) => item.title === 'Louvre Museum');
      expect(matchingBefore).toHaveLength(0);

      // Set paid_by_user_id -> creates linked budget item with mapped category and earliest date
      const updatePaidRes = await app.inject({
        method: 'PUT',
        url: `/api/spots/${created.id}`,
        headers: { cookie },
        payload: {
          trip_id: tripId,
          title: 'Louvre Museum',
          category: 'Museum',
          amount: 22,
          paid_by_user_id: userId,
        },
      });
      expect(updatePaidRes.statusCode).toBe(200);
      const updatedPaid = updatePaidRes.json();
      expect(updatedPaid.budget_expense_id).toBeTruthy();

      const budgetAfterPaid = await app.inject({
        method: 'GET',
        url: `/api/budget?trip_id=${tripId}`,
        headers: { cookie },
      });
      const linkedExpense = budgetAfterPaid
        .json()
        .find((item: { id: number }) => item.id === updatedPaid.budget_expense_id);
      expect(linkedExpense).toBeDefined();
      expect(linkedExpense.category).toBe('Aktivitäten & Ausflüge');
      expect(linkedExpense.amount).toBe(22);
      expect(linkedExpense.date).toBe('2026-06-03');
      expect(linkedExpense.paid_by_user_id).toBe(userId);

      // Remove paid_by_user_id -> deletes linked budget item while keeping planned amount
      const clearPaidRes = await app.inject({
        method: 'PUT',
        url: `/api/spots/${created.id}`,
        headers: { cookie },
        payload: {
          trip_id: tripId,
          title: 'Louvre Museum',
          category: 'Museum',
          amount: 22,
          paid_by_user_id: null,
        },
      });
      expect(clearPaidRes.statusCode).toBe(200);
      const cleared = clearPaidRes.json();
      expect(cleared.amount).toBe(22);
      expect(cleared.paid_by_user_id).toBeNull();
      expect(cleared.budget_expense_id).toBeNull();

      const budgetAfterClear = await app.inject({
        method: 'GET',
        url: `/api/budget?trip_id=${tripId}`,
        headers: { cookie },
      });
      const deletedExpense = budgetAfterClear
        .json()
        .find((item: { id: number }) => item.id === updatedPaid.budget_expense_id);
      expect(deletedExpense).toBeUndefined();
    });

    it('soft-deletes and restores linked budget item for a normal spot', async () => {
      const meRes = await app.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { cookie },
      });
      const userId = meRes.json().id as number;

      const createRes = await app.inject({
        method: 'POST',
        url: '/api/spots',
        headers: { cookie },
        payload: {
          trip_id: tripId,
          title: 'Konzert Elbphilharmonie',
          category: 'Theater & Bühne',
          amount: 65,
          paid_by_user_id: userId,
        },
      });
      expect(createRes.statusCode).toBe(201);
      const spot = createRes.json();
      expect(spot.budget_expense_id).toBeTruthy();

      const delRes = await app.inject({
        method: 'DELETE',
        url: `/api/spots/${spot.id}`,
        headers: { cookie },
      });
      expect(delRes.statusCode).toBe(204);

      const budgetAfterDel = await app.inject({
        method: 'GET',
        url: `/api/budget?trip_id=${tripId}`,
        headers: { cookie },
      });
      expect(
        budgetAfterDel.json().find((item: { id: number }) => item.id === spot.budget_expense_id)
      ).toBeUndefined();

      const restoreRes = await app.inject({
        method: 'POST',
        url: `/api/trash/spot/${spot.id}/restore`,
        headers: { cookie },
      });
      expect(restoreRes.statusCode).toBe(200);

      const budgetAfterRestore = await app.inject({
        method: 'GET',
        url: `/api/budget?trip_id=${tripId}`,
        headers: { cookie },
      });
      const restoredExpense = budgetAfterRestore
        .json()
        .find((item: { id: number }) => item.id === spot.budget_expense_id);
      expect(restoredExpense).toBeDefined();
      expect(restoredExpense.category).toBe('Aktivitäten & Ausflüge');
    });
  });

  describe('spots vegan field persistence (#976)', () => {
    it('persists vegan status on create and preserves or updates it on edit', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/api/spots',
        headers: { cookie },
        payload: {
          trip_id: tripId,
          title: 'VielSinn Wismar',
          category: 'Café',
          lat: 53.89,
          lng: 11.46,
          vegan: 'only',
        },
      });
      expect(createRes.statusCode).toBe(201);
      const created = createRes.json();
      expect(created.vegan).toBe('only');

      // PUT without vegan preserves existing value
      const keepRes = await app.inject({
        method: 'PUT',
        url: `/api/spots/${created.id}`,
        headers: { cookie },
        payload: {
          trip_id: tripId,
          title: 'VielSinn Café',
          category: 'Café',
        },
      });
      expect(keepRes.statusCode).toBe(200);
      expect(keepRes.json().vegan).toBe('only');

      // PUT with vegan='yes' updates it
      const updateRes = await app.inject({
        method: 'PUT',
        url: `/api/spots/${created.id}`,
        headers: { cookie },
        payload: {
          trip_id: tripId,
          title: 'VielSinn Café',
          category: 'Café',
          vegan: 'yes',
        },
      });
      expect(updateRes.statusCode).toBe(200);
      expect(updateRes.json().vegan).toBe('yes');

      // PUT with vegan=null clears it
      const clearRes = await app.inject({
        method: 'PUT',
        url: `/api/spots/${created.id}`,
        headers: { cookie },
        payload: {
          trip_id: tripId,
          title: 'VielSinn Café',
          category: 'Café',
          vegan: null,
        },
      });
      expect(clearRes.statusCode).toBe(200);
      expect(clearRes.json().vegan).toBeNull();

      // PUT with unchanged maps_link preserves vegan=null
      const keepNullRes = await app.inject({
        method: 'PUT',
        url: `/api/spots/${created.id}`,
        headers: { cookie },
        payload: {
          trip_id: tripId,
          title: 'VielSinn Café',
          category: 'Café',
        },
      });
      expect(keepNullRes.statusCode).toBe(200);
      expect(keepNullRes.json().vegan).toBeNull();

      // PUT adding a new HappyCow maps_link derives vegan='only'
      vi.stubGlobal(
        'fetch',
        vi.fn((input: string | URL) => {
          const urlStr = String(input);

          if (urlStr.includes('happycow.net')) {
            const html = `<!doctype html><html><head>
              <script type="application/ld+json">
                {"@context":"https://schema.org","@type":"Restaurant","name":"VielSinn","servesCuisine":"Vegan","geo":{"latitude":53.8905,"longitude":11.4681}}
              </script>
            </head><body></body></html>`;
            return Promise.resolve({
              ok: true,
              status: 200,
              url: 'https://www.happycow.net/reviews/vielsinn-wismar-341900',
              text: () => Promise.resolve(html),
            });
          }

          return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
        })
      );

      const deriveOnEditRes = await app.inject({
        method: 'PUT',
        url: `/api/spots/${created.id}`,
        headers: { cookie },
        payload: {
          trip_id: tripId,
          title: 'VielSinn Café',
          category: 'Café',
          maps_link: 'https://www.happycow.net/reviews/vielsinn-wismar-341900',
        },
      });
      expect(deriveOnEditRes.statusCode).toBe(200);
      expect(deriveOnEditRes.json().vegan).toBe('only');
    });
  });

  describe('spots wheelchair field persistence & Wheelmap preview (#977)', () => {
    it('resolves Wheelmap link preview with wheelchair status and attributes', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn((input: string | URL) => {
          const urlStr = String(input);

          if (urlStr.includes('nominatim.openstreetmap.org/lookup')) {
            return Promise.resolve({
              ok: true,
              json: () =>
                Promise.resolve([
                  {
                    lat: '52.5208',
                    lon: '13.4094',
                    category: 'amenity',
                    type: 'cafe',
                    name: 'Café Stufenlos',
                    display_name: 'Café Stufenlos, Torstraße 5, 10119 Berlin, Deutschland',
                    address: {
                      road: 'Torstraße',
                      house_number: '5',
                      postcode: '10119',
                      city: 'Berlin',
                      country: 'Deutschland',
                    },
                    extratags: {
                      wheelchair: 'yes',
                    },
                  },
                ]),
            });
          }

          return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
        })
      );

      const testLink = 'https://wheelmap.org/de/nodes/123456?utm_source=test';
      const res = await app.inject({
        method: 'GET',
        url: `/api/spots/preview?maps_link=${encodeURIComponent(testLink)}`,
        headers: { cookie },
      });

      expect(res.statusCode).toBe(200);
      const data = res.json();
      expect(data.provider).toBe('wheelmap');
      expect(data.name).toBe('Café Stufenlos');
      expect(data.category).toBe('Café');
      expect(data.attributes).toEqual(['wheelchair_accessible']);
      expect(data.wheelchair).toBe('yes');
      expect(data.sourceUrl).toBe('https://wheelmap.org/de/nodes/123456');
    });

    it('persists wheelchair status on create and preserves, updates, clears or derives it on edit', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/api/spots',
        headers: { cookie },
        payload: {
          trip_id: tripId,
          title: 'Barrierefreies Museum',
          category: 'Museum',
          wheelchair: 'yes',
        },
      });
      expect(createRes.statusCode).toBe(201);
      const created = createRes.json();
      expect(created.wheelchair).toBe('yes');

      // PUT without wheelchair preserves existing value
      const keepRes = await app.inject({
        method: 'PUT',
        url: `/api/spots/${created.id}`,
        headers: { cookie },
        payload: {
          trip_id: tripId,
          title: 'Barrierefreies Museum Neu',
          category: 'Museum',
        },
      });
      expect(keepRes.statusCode).toBe(200);
      expect(keepRes.json().wheelchair).toBe('yes');

      // PUT with wheelchair='limited' updates it
      const updateRes = await app.inject({
        method: 'PUT',
        url: `/api/spots/${created.id}`,
        headers: { cookie },
        payload: {
          trip_id: tripId,
          title: 'Barrierefreies Museum Neu',
          category: 'Museum',
          wheelchair: 'limited',
        },
      });
      expect(updateRes.statusCode).toBe(200);
      expect(updateRes.json().wheelchair).toBe('limited');

      // PUT with wheelchair=null clears it
      const clearRes = await app.inject({
        method: 'PUT',
        url: `/api/spots/${created.id}`,
        headers: { cookie },
        payload: {
          trip_id: tripId,
          title: 'Barrierefreies Museum Neu',
          category: 'Museum',
          wheelchair: null,
        },
      });
      expect(clearRes.statusCode).toBe(200);
      expect(clearRes.json().wheelchair).toBeNull();

      // PUT adding a new Wheelmap maps_link derives wheelchair='limited'
      vi.stubGlobal(
        'fetch',
        vi.fn((input: string | URL) => {
          const urlStr = String(input);

          if (urlStr.includes('nominatim.openstreetmap.org/lookup')) {
            return Promise.resolve({
              ok: true,
              json: () =>
                Promise.resolve([
                  {
                    lat: '52.5208',
                    lon: '13.4094',
                    category: 'tourism',
                    type: 'museum',
                    name: 'Museum Altstadt',
                    display_name: 'Museum Altstadt, Berlin',
                    extratags: { wheelchair: 'limited' },
                  },
                ]),
            });
          }

          return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
        })
      );

      const deriveOnEditRes = await app.inject({
        method: 'PUT',
        url: `/api/spots/${created.id}`,
        headers: { cookie },
        payload: {
          trip_id: tripId,
          title: 'Barrierefreies Museum Neu',
          category: 'Museum',
          maps_link: 'https://wheelmap.org/de/nodes/555111',
        },
      });
      expect(deriveOnEditRes.statusCode).toBe(200);
      expect(deriveOnEditRes.json().wheelchair).toBe('limited');
    });
  });
});
