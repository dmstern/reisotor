import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import bcrypt from 'bcrypt';
import type { FastifyInstance } from 'fastify';
import { buildTestApp } from '../helpers/buildTestApp.js';
import { clearPlacesCache } from '../../src/utils/places.js';

describe('GET /api/places/search route', () => {
  let app: FastifyInstance;
  let cookie: string;

  beforeAll(async () => {
    const built = await buildTestApp();
    app = built.app;

    built.db
      .prepare('INSERT INTO users (username, password_hash, avatar) VALUES (?, ?, ?)')
      .run('places_user', bcrypt.hashSync('testpass123', 10), '🌍');

    const login = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'places_user', password: 'testpass123' },
    });
    const setCookie = login.headers['set-cookie'];
    cookie = Array.isArray(setCookie) ? setCookie.join('; ') : String(setCookie);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearPlacesCache();
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/places/search?q=Berlin',
    });
    expect(res.statusCode).toBe(401);
  });

  it('rejects missing or empty query string with 400', async () => {
    // Missing q
    const res1 = await app.inject({
      method: 'GET',
      url: '/api/places/search',
      headers: { cookie },
    });
    expect(res1.statusCode).toBe(400);

    // Empty q
    const res2 = await app.inject({
      method: 'GET',
      url: '/api/places/search?q=',
      headers: { cookie },
    });
    expect(res2.statusCode).toBe(400);

    // Whitespace only q
    const res3 = await app.inject({
      method: 'GET',
      url: '/api/places/search?q=%20%20%20',
      headers: { cookie },
    });
    expect(res3.statusCode).toBe(400);
  });

  it('returns 200 with mapped place results when authenticated and query is valid', async () => {
    const mockPhotonResponse = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: {
            type: 'Point',
            coordinates: [13.405, 52.52], // [lon, lat]
          },
          properties: {
            osm_type: 'N',
            osm_id: 123456,
            osm_key: 'tourism',
            osm_value: 'attraction',
            name: 'Fernsehturm',
            street: 'Panoramastraße',
            housenumber: '1A',
            postcode: '10178',
            city: 'Berlin',
            country: 'Deutschland',
          },
        },
      ],
    };

    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          json: () => Promise.resolve(mockPhotonResponse),
        })
      )
    );

    const res = await app.inject({
      method: 'GET',
      url: '/api/places/search?q=Fernsehturm&lat=52.52&lng=13.405&limit=5',
      headers: { cookie },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(Array.isArray(body)).toBe(true);
    expect(body).toHaveLength(1);

    const place = body[0];
    expect(place.name).toBe('Fernsehturm');
    expect(place.lat).toBe(52.52);
    expect(place.lng).toBe(13.405);
    expect(place.category).toBe('Sehenswürdigkeit');
    expect(place.formatted_address).toBe('Panoramastraße 1A, 10178 Berlin, Deutschland');
    expect(place.address).toBe('Panoramastraße 1A, 10178 Berlin, Deutschland');
    expect(place.id).toBe('N123456');
  });

  it('returns empty array 200 with X-Places-Error header when all upstream services fail, and omits header when fallback succeeds', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve({
          ok: false,
          status: 503,
          statusText: 'Service Unavailable',
        })
      )
    );

    const totalOutageRes = await app.inject({
      method: 'GET',
      url: '/api/places/search?q=CrashTest',
      headers: { cookie },
    });

    expect(totalOutageRes.statusCode).toBe(200);
    expect(totalOutageRes.json()).toEqual([]);
    expect(totalOutageRes.headers['x-places-error']).toBe('photon:http_503;nominatim:http_503');

    clearPlacesCache();

    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('nominatim')) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve([
                {
                  place_id: 1,
                  osm_type: 'relation',
                  osm_id: 62599,
                  lat: '53.8909832',
                  lon: '11.4647932',
                  name: 'Wismar',
                  display_name: 'Wismar, Deutschland',
                },
              ]),
          });
        }

        return Promise.resolve({
          ok: false,
          status: 503,
          statusText: 'Service Unavailable',
        });
      })
    );

    const fallbackRes = await app.inject({
      method: 'GET',
      url: '/api/places/search?q=Wismar',
      headers: { cookie },
    });

    expect(fallbackRes.statusCode).toBe(200);
    expect(fallbackRes.headers['x-places-error']).toBeUndefined();
    expect(fallbackRes.json()).toHaveLength(1);
    expect(fallbackRes.json()[0].name).toBe('Wismar');
  });

  it('clamps limit to maximum of 20 and defaults to 10', async () => {
    const requestedUrls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        requestedUrls.push(url);
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ type: 'FeatureCollection', features: [] }),
        });
      })
    );

    const resMax = await app.inject({
      method: 'GET',
      url: '/api/places/search?q=Wien&limit=50',
      headers: { cookie },
    });

    expect(resMax.statusCode).toBe(200);
    expect(new URL(requestedUrls[0]).searchParams.get('limit')).toBe('20');

    const resDefault = await app.inject({
      method: 'GET',
      url: '/api/places/search?q=Berlin',
      headers: { cookie },
    });

    expect(resDefault.statusCode).toBe(200);
    expect(new URL(requestedUrls[1]).searchParams.get('limit')).toBe('10');
  });

  describe('GET /api/places/reverse', () => {
    it('rejects unauthenticated requests with 401', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/api/places/reverse?lat=52.5163&lng=13.3777',
      });
      expect(res.statusCode).toBe(401);
    });

    it('rejects missing coordinates with 400', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/api/places/reverse',
        headers: { cookie },
      });
      expect(res.statusCode).toBe(400);
    });

    it('returns reverse geocoded place details for valid coordinates', async () => {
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
                    geometry: { type: 'Point', coordinates: [13.3777, 52.5163] },
                    properties: {
                      name: 'Quadriga mit Victoria',
                      street: 'Platz des 18. März',
                      postcode: '10117',
                      city: 'Berlin',
                      country: 'Deutschland',
                    },
                  },
                ],
              }),
          })
        )
      );

      const res = await app.inject({
        method: 'GET',
        url: '/api/places/reverse?lat=52.5163&lng=13.3777',
        headers: { cookie },
      });

      expect(res.statusCode).toBe(200);
      const data = res.json();
      expect(data.name).toBe('Quadriga mit Victoria');
      expect(data.formatted_address).toBe('Platz des 18. März, 10117 Berlin, Deutschland');
    });

    it('sets X-Places-Error header and returns null when all reverse geocoding services fail', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(() =>
          Promise.resolve({
            ok: false,
            status: 503,
            statusText: 'Service Unavailable',
          })
        )
      );

      const res = await app.inject({
        method: 'GET',
        url: '/api/places/reverse?lat=53.89&lng=11.46',
        headers: { cookie },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toBeNull();
      expect(res.headers['x-places-error']).toBe('photon:http_503;nominatim:http_503');
    });
  });

  describe('GET /api/places/search?vegan=true (#976)', () => {
    it('allows empty q when vegan=true and coordinates are given, but rejects without coordinates', async () => {
      const missingCoordsRes = await app.inject({
        method: 'GET',
        url: '/api/places/search?vegan=true',
        headers: { cookie },
      });
      expect(missingCoordsRes.statusCode).toBe(400);

      vi.stubGlobal(
        'fetch',
        vi.fn(() =>
          Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                elements: [
                  {
                    type: 'node',
                    id: 901,
                    lat: 53.891,
                    lon: 11.462,
                    tags: {
                      name: 'VielSinn',
                      amenity: 'cafe',
                      'diet:vegan': 'only',
                    },
                  },
                ],
              }),
          })
        )
      );

      const okRes = await app.inject({
        method: 'GET',
        url: '/api/places/search?vegan=true&lat=53.89&lng=11.46',
        headers: { cookie },
      });
      expect(okRes.statusCode).toBe(200);
      const data = okRes.json();
      expect(data).toHaveLength(1);
      expect(data[0].name).toBe('VielSinn');
      expect(data[0].vegan).toBe('only');
    });

    it('accepts vegan=yes and vegan=only string filter modes', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(() =>
          Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                elements: [
                  {
                    type: 'node',
                    id: 902,
                    lat: 52.52,
                    lon: 13.4,
                    tags: {
                      name: 'Pure Vegan',
                      amenity: 'restaurant',
                      'diet:vegan': 'only',
                    },
                  },
                  {
                    type: 'node',
                    id: 903,
                    lat: 52.521,
                    lon: 13.401,
                    tags: {
                      name: 'Mixed Vegan',
                      amenity: 'restaurant',
                      'diet:vegan': 'yes',
                    },
                  },
                ],
              }),
          })
        )
      );

      const yesRes = await app.inject({
        method: 'GET',
        url: '/api/places/search?vegan=yes&lat=52.52&lng=13.4',
        headers: { cookie },
      });
      expect(yesRes.statusCode).toBe(200);
      expect(yesRes.json().map((item: { name: string }) => item.name)).toEqual([
        'Pure Vegan',
        'Mixed Vegan',
      ]);

      const onlyRes = await app.inject({
        method: 'GET',
        url: '/api/places/search?vegan=only&lat=52.52&lng=13.4',
        headers: { cookie },
      });
      expect(onlyRes.statusCode).toBe(200);
      expect(onlyRes.json().map((item: { name: string }) => item.name)).toEqual(['Pure Vegan']);
    });
  });

  describe('GET /api/places/search?wheelchair=... (#977)', () => {
    it('allows empty q when wheelchair=yes and coordinates are given, but rejects without coordinates', async () => {
      const missingCoordsRes = await app.inject({
        method: 'GET',
        url: '/api/places/search?wheelchair=yes',
        headers: { cookie },
      });
      expect(missingCoordsRes.statusCode).toBe(400);

      vi.stubGlobal(
        'fetch',
        vi.fn(() =>
          Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                elements: [
                  {
                    type: 'node',
                    id: 1901,
                    lat: 53.891,
                    lon: 11.462,
                    tags: {
                      name: 'Stufenlos Café',
                      amenity: 'cafe',
                      wheelchair: 'yes',
                    },
                  },
                ],
              }),
          })
        )
      );

      const okRes = await app.inject({
        method: 'GET',
        url: '/api/places/search?wheelchair=yes&lat=53.89&lng=11.46',
        headers: { cookie },
      });
      expect(okRes.statusCode).toBe(200);
      const data = okRes.json();
      expect(data).toHaveLength(1);
      expect(data[0].name).toBe('Stufenlos Café');
      expect(data[0].wheelchair).toBe('yes');
    });

    it('accepts wheelchair=limited, wheelchair=yes and combined vegan+wheelchair filters', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(() =>
          Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                elements: [
                  {
                    type: 'node',
                    id: 1902,
                    lat: 52.52,
                    lon: 13.4,
                    tags: {
                      name: 'Voll Barrierefrei Vegan',
                      amenity: 'restaurant',
                      'diet:vegan': 'only',
                      wheelchair: 'yes',
                    },
                  },
                  {
                    type: 'node',
                    id: 1903,
                    lat: 52.521,
                    lon: 13.401,
                    tags: {
                      name: 'Teilweise Barrierefrei',
                      amenity: 'restaurant',
                      'diet:vegan': 'yes',
                      wheelchair: 'limited',
                    },
                  },
                ],
              }),
          })
        )
      );

      const limitedRes = await app.inject({
        method: 'GET',
        url: '/api/places/search?wheelchair=limited&lat=52.52&lng=13.4',
        headers: { cookie },
      });
      expect(limitedRes.statusCode).toBe(200);
      expect(limitedRes.json().map((item: { name: string }) => item.name)).toEqual([
        'Voll Barrierefrei Vegan',
        'Teilweise Barrierefrei',
      ]);

      const strictRes = await app.inject({
        method: 'GET',
        url: '/api/places/search?wheelchair=yes&lat=52.52&lng=13.4',
        headers: { cookie },
      });
      expect(strictRes.statusCode).toBe(200);
      expect(strictRes.json().map((item: { name: string }) => item.name)).toEqual([
        'Voll Barrierefrei Vegan',
      ]);

      const combinedRes = await app.inject({
        method: 'GET',
        url: '/api/places/search?vegan=yes&wheelchair=yes&lat=52.52&lng=13.4',
        headers: { cookie },
      });
      expect(combinedRes.statusCode).toBe(200);
      expect(combinedRes.json()).toHaveLength(1);
      expect(combinedRes.json()[0]).toMatchObject({
        name: 'Voll Barrierefrei Vegan',
        vegan: 'only',
        wheelchair: 'yes',
      });
    });
  });

  describe('GET /api/places/search?bbox=... (#998)', () => {
    it('routes pure category search with valid bbox to Overpass', async () => {
      let overpassBody = '';

      vi.stubGlobal(
        'fetch',
        vi.fn((url: string, init?: RequestInit) => {
          if (url.includes('overpass')) {
            overpassBody = decodeURIComponent(String(init?.body || ''));
            return Promise.resolve({
              ok: true,
              json: () =>
                Promise.resolve({
                  elements: [
                    {
                      type: 'node',
                      id: 99810,
                      lat: 52.51,
                      lon: 13.42,
                      tags: {
                        name: 'Viewport Bar',
                        amenity: 'bar',
                        'diet:vegan': 'yes',
                      },
                    },
                  ],
                }),
            });
          }

          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({ type: 'FeatureCollection', features: [] }),
          });
        })
      );

      const res = await app.inject({
        method: 'GET',
        url: '/api/places/search?q=bars&bbox=52.49,13.38,52.53,13.45&limit=20',
        headers: { cookie },
      });

      expect(res.statusCode).toBe(200);
      expect(overpassBody).toContain('52.49000,13.38000,52.53000,13.45000');
      expect(res.json()).toHaveLength(1);
      expect(res.json()[0]).toMatchObject({
        name: 'Viewport Bar',
        vegan: 'yes',
      });
    });

    it('handles invalid and oversized bbox gracefully without errors', async () => {
      let overpassBody = '';

      vi.stubGlobal(
        'fetch',
        vi.fn((url: string, init?: RequestInit) => {
          if (url.includes('overpass')) {
            overpassBody = decodeURIComponent(String(init?.body || ''));
            return Promise.resolve({
              ok: true,
              json: () =>
                Promise.resolve({
                  elements: [
                    {
                      type: 'node',
                      id: 99811,
                      lat: 52.52,
                      lon: 13.4,
                      tags: { name: 'Radius Bar', amenity: 'bar' },
                    },
                  ],
                }),
            });
          }

          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({ type: 'FeatureCollection', features: [] }),
          });
        })
      );

      const oversizedRes = await app.inject({
        method: 'GET',
        url: '/api/places/search?q=bars&lat=52.52&lng=13.4&bbox=50.0,10.0,55.0,16.0',
        headers: { cookie },
      });

      expect(oversizedRes.statusCode).toBe(200);
      expect(oversizedRes.json()).toHaveLength(1);
      expect(overpassBody).not.toContain('50.00000,10.00000,55.00000,16.00000');

      const invalidRes = await app.inject({
        method: 'GET',
        url: '/api/places/search?q=bars&lat=52.52&lng=13.4&bbox=not,a,valid,bbox',
        headers: { cookie },
      });

      expect(invalidRes.statusCode).toBe(200);

      overpassBody = '';

      const emptySegmentRes = await app.inject({
        method: 'GET',
        url: '/api/places/search?q=bars&lat=52.52&lng=13.4&bbox=-0.1,,0.1,0.1',
        headers: { cookie },
      });

      expect(emptySegmentRes.statusCode).toBe(200);
      expect(overpassBody).not.toContain('-0.10000,0.00000,0.10000,0.10000');
    });
  });
});
