import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearPlacesCache,
  resetOverpassCooldown,
  searchPlacesWithMeta,
} from '../../src/utils/places.js';
import { detectVeganIntent } from '../../src/utils/veganPlaces.js';

describe('Vegan Place Search (#976)', () => {
  const originalOverpassApiUrl = process.env.OVERPASS_API_URL;

  afterEach(() => {
    if (originalOverpassApiUrl === undefined) {
      delete process.env.OVERPASS_API_URL;
    } else {
      process.env.OVERPASS_API_URL = originalOverpassApiUrl;
    }

    vi.unstubAllGlobals();
    clearPlacesCache();
    resetOverpassCooldown();
  });

  describe('detectVeganIntent', () => {
    it('recognizes vegan keywords and strips them cleanly from query', () => {
      expect(detectVeganIntent('Vegane Eisdiele Wismar')).toEqual({
        hasVeganKeyword: true,
        queryWithoutVegan: 'Eisdiele Wismar',
      });

      expect(detectVeganIntent('plant-based restaurant berlin')).toEqual({
        hasVeganKeyword: true,
        queryWithoutVegan: 'restaurant berlin',
      });

      expect(detectVeganIntent('vegan')).toEqual({
        hasVeganKeyword: true,
        queryWithoutVegan: '',
      });
    });

    it('leaves non-vegan queries untouched', () => {
      expect(detectVeganIntent('Eisdiele Wismar')).toEqual({
        hasVeganKeyword: false,
        queryWithoutVegan: 'Eisdiele Wismar',
      });
    });
  });

  it('queries Overpass with diet:vegan and ice_cream filter for "vegane eisdiele"', async () => {
    const fetchMock = vi.fn((input: string | URL) => {
      const urlStr = String(input);

      if (urlStr.includes('overpass-api.de')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              elements: [
                {
                  type: 'node',
                  id: 101,
                  lat: 53.892,
                  lon: 11.465,
                  tags: {
                    name: 'Eiscafé Sonnenschein',
                    amenity: 'ice_cream',
                    'diet:vegan': 'yes',
                    'addr:street': 'Krämerstraße',
                    'addr:housenumber': '12',
                    'addr:city': 'Wismar',
                  },
                },
                {
                  type: 'node',
                  id: 102,
                  lat: 53.893,
                  lon: 11.466,
                  tags: {
                    name: 'Pure Vegan Gelato',
                    amenity: 'cafe',
                    cuisine: 'ice_cream',
                    'diet:vegan': 'only',
                    'addr:city': 'Wismar',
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
    });

    vi.stubGlobal('fetch', fetchMock);

    const outcome = await searchPlacesWithMeta({
      q: 'vegane eisdiele',
      lat: 53.89,
      lng: 11.46,
      limit: 10,
    });

    expect(outcome.error).toBeUndefined();
    expect(outcome.results.length).toBe(2);

    const overpassCall = fetchMock.mock.calls.find((call) =>
      String(call[0]).includes('overpass-api.de')
    );
    expect(overpassCall).toBeDefined();
    const bodyStr = decodeURIComponent(String((overpassCall?.[1] as RequestInit)?.body ?? ''));
    expect(bodyStr).toContain('diet:vegan');
    expect(bodyStr).toContain('ice_cream');

    const pureGelato = outcome.results.find((item) => item.name === 'Pure Vegan Gelato');
    const regularGelato = outcome.results.find((item) => item.name === 'Eiscafé Sonnenschein');
    expect(pureGelato?.vegan).toBe('only');
    expect(pureGelato?.category).toBe('Eiscafé');
    expect(regularGelato?.vegan).toBe('yes');
    expect(regularGelato?.category).toBe('Eiscafé');
  });

  it('resolves explicit city name "eisdiele berlin" via Photon and queries Overpass around Berlin', async () => {
    const fetchMock = vi.fn((input: string | URL) => {
      const urlStr = String(input);

      if (urlStr.includes('photon.komoot.io')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  geometry: { type: 'Point', coordinates: [13.405, 52.52] },
                  properties: {
                    osm_type: 'R',
                    osm_id: 62422,
                    osm_key: 'place',
                    osm_value: 'city',
                    name: 'Berlin',
                    country: 'Deutschland',
                  },
                },
              ],
            }),
        });
      }

      if (urlStr.includes('overpass-api.de')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              elements: [
                {
                  type: 'node',
                  id: 201,
                  lat: 52.521,
                  lon: 13.406,
                  tags: {
                    name: 'Balu Eis',
                    amenity: 'ice_cream',
                    'diet:vegan': 'only',
                    'addr:city': 'Berlin',
                  },
                },
              ],
            }),
        });
      }

      return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
    });

    vi.stubGlobal('fetch', fetchMock);

    const outcome = await searchPlacesWithMeta({
      q: 'eisdiele berlin',
      lat: 53.89,
      lng: 11.46,
      vegan: true,
      limit: 10,
    });

    const overpassCall = fetchMock.mock.calls.find((call) =>
      String(call[0]).includes('overpass-api.de')
    );
    const bodyStr = decodeURIComponent(String((overpassCall?.[1] as RequestInit)?.body ?? ''));
    expect(bodyStr).toMatch(/\(52\.4\d+,13\.2\d+,52\.6\d+,13\.5\d+\)/);
    expect(bodyStr).toContain('->.only;');
    expect(bodyStr).toContain('->.yes;');
    expect(outcome.results[0]?.name).toBe('Balu Eis');
    expect(outcome.results[0]?.vegan).toBe('only');
  });

  it('returns vegan POIs around coordinates when vegan=true and query is empty', async () => {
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
                  id: 301,
                  lat: 53.891,
                  lon: 11.461,
                  tags: {
                    name: 'VielSinn',
                    amenity: 'cafe',
                    'diet:vegan': 'only',
                    'addr:city': 'Wismar',
                  },
                },
              ],
            }),
        })
      )
    );

    const outcome = await searchPlacesWithMeta({
      q: '',
      lat: 53.89,
      lng: 11.46,
      vegan: true,
      limit: 10,
    });

    expect(outcome.results).toHaveLength(1);
    expect(outcome.results[0]?.name).toBe('VielSinn');
    expect(outcome.results[0]?.vegan).toBe('only');
  });

  it('falls back to Photon/Nominatim when Overpass fails with HTTP 504', async () => {
    const fetchMock = vi.fn((input: string | URL) => {
      const urlStr = String(input);

      if (urlStr.includes('overpass-api.de')) {
        return Promise.resolve({
          ok: false,
          status: 504,
          statusText: 'Gateway Timeout',
        });
      }

      if (urlStr.includes('photon.komoot.io')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  geometry: { type: 'Point', coordinates: [13.41, 52.53] },
                  properties: {
                    osm_type: 'N',
                    osm_id: 401,
                    osm_key: 'amenity',
                    osm_value: 'restaurant',
                    name: 'Vegan House',
                    city: 'Berlin',
                  },
                },
              ],
            }),
        });
      }

      return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
    });

    vi.stubGlobal('fetch', fetchMock);

    const outcome = await searchPlacesWithMeta({
      q: 'vegan restaurant',
      lat: 52.52,
      lng: 13.4,
      limit: 10,
    });

    expect(outcome.error).toBeUndefined();
    expect(outcome.results).toHaveLength(1);
    expect(outcome.results[0]?.name).toBe('Vegan House');
    expect(outcome.results[0]?.vegan).toBe('yes');
  });

  it('recognizes plural and short ice-cream queries ("vegane eisdielen", "veganes eis")', async () => {
    for (const query of ['vegane eisdielen', 'veganes eis']) {
      clearPlacesCache();
      const fetchMock = vi.fn((input: string | URL) => {
        const urlStr = String(input);

        if (urlStr.includes('overpass-api.de')) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                elements: [
                  {
                    type: 'node',
                    id: 501,
                    lat: 53.892,
                    lon: 11.465,
                    tags: {
                      name: 'Eiscafé Sonnenschein',
                      amenity: 'ice_cream',
                      'diet:vegan': 'yes',
                      'addr:city': 'Wismar',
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
      });

      vi.stubGlobal('fetch', fetchMock);

      const outcome = await searchPlacesWithMeta({
        q: query,
        lat: 53.89,
        lng: 11.46,
        limit: 10,
      });

      const overpassCall = fetchMock.mock.calls.find((call) =>
        String(call[0]).includes('overpass-api.de')
      );
      const bodyStr = decodeURIComponent(String((overpassCall?.[1] as RequestInit)?.body ?? ''));
      expect(bodyStr).toContain('ice_cream');
      expect(outcome.results).toHaveLength(1);
      expect(outcome.results[0]?.category).toBe('Eiscafé');
    }
  });

  it('tags "Plant-Based Bistro" as vegan="yes" in fallback without false-positive "plant" substrings', async () => {
    const fetchMock = vi.fn((input: string | URL) => {
      const urlStr = String(input);

      if (urlStr.includes('overpass-api.de')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ elements: [] }) });
      }

      if (urlStr.includes('photon.komoot.io')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  geometry: { type: 'Point', coordinates: [10.0, 53.55] },
                  properties: {
                    osm_type: 'N',
                    osm_id: 601,
                    osm_key: 'amenity',
                    osm_value: 'restaurant',
                    name: 'Plant-Based Bistro',
                    city: 'Hamburg',
                  },
                },
                {
                  type: 'Feature',
                  geometry: { type: 'Point', coordinates: [9.98, 53.56] },
                  properties: {
                    osm_type: 'W',
                    osm_id: 602,
                    osm_key: 'leisure',
                    osm_value: 'park',
                    name: 'Planten un Blomen',
                    city: 'Hamburg',
                  },
                },
                {
                  type: 'Feature',
                  geometry: { type: 'Point', coordinates: [9.99, 53.57] },
                  properties: {
                    osm_type: 'N',
                    osm_id: 603,
                    osm_key: 'amenity',
                    osm_value: 'clinic',
                    name: 'Implantatzentrum',
                    city: 'Hamburg',
                  },
                },
              ],
            }),
        });
      }

      return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
    });

    vi.stubGlobal('fetch', fetchMock);

    const outcome = await searchPlacesWithMeta({
      q: 'vegan hamburg',
      lat: 53.55,
      lng: 10.0,
      limit: 10,
    });

    const bistro = outcome.results.find((item) => item.name === 'Plant-Based Bistro');
    const park = outcome.results.find((item) => item.name === 'Planten un Blomen');
    const clinic = outcome.results.find((item) => item.name === 'Implantatzentrum');

    expect(bistro?.vegan).toBe('yes');
    expect(park?.vegan).toBeUndefined();
    expect(clinic?.vegan).toBeUndefined();
  });

  it('handles invalid OVERPASS_API_URL gracefully and avoids substring false-positives in admin area matching', async () => {
    process.env.OVERPASS_API_URL = 'not-a-url';

    const fetchMock = vi.fn((input: string | URL) => {
      const urlStr = String(input);

      if (urlStr.includes('photon.komoot.io')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  geometry: { type: 'Point', coordinates: [12.49, 41.9] },
                  properties: {
                    osm_type: 'R',
                    osm_id: 701,
                    osm_key: 'place',
                    osm_value: 'city',
                    name: 'Roma',
                    country: 'Italien',
                  },
                },
                {
                  type: 'Feature',
                  geometry: { type: 'Point', coordinates: [11.46, 53.89] },
                  properties: {
                    osm_type: 'N',
                    osm_id: 702,
                    osm_key: 'amenity',
                    osm_value: 'restaurant',
                    name: 'Tal Café',
                    city: 'Wismar',
                  },
                },
              ],
            }),
        });
      }

      return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
    });

    vi.stubGlobal('fetch', fetchMock);

    const outcome = await searchPlacesWithMeta({
      q: 'vegan tal',
      lat: 53.89,
      lng: 11.46,
      limit: 10,
    });

    expect(outcome.error).toBeUndefined();
    expect(outcome.results.some((item) => item.name === 'Tal Café')).toBe(true);
    const overpassCall = fetchMock.mock.calls.find((call) => String(call[0]).includes('not-a-url'));
    expect(overpassCall).toBeUndefined();
  });

  it('distinguishes vegan="only" vs vegan="yes" using shared pool cache and detects "rein veganes"', async () => {
    expect(detectVeganIntent('rein veganes restaurant berlin')).toEqual({
      hasVeganKeyword: true,
      impliedMode: 'only',
      queryWithoutVegan: 'restaurant berlin',
    });

    const fetchMock = vi.fn((input: string | URL) => {
      const urlStr = String(input);

      if (urlStr.includes('overpass-api.de')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              elements: [
                {
                  type: 'node',
                  id: 801,
                  lat: 52.52,
                  lon: 13.4,
                  tags: {
                    name: 'Pure Leaf',
                    amenity: 'restaurant',
                    'diet:vegan': 'only',
                    'addr:street': 'Torstraße',
                    'addr:city': 'Berlin',
                  },
                },
                {
                  type: 'node',
                  id: 802,
                  lat: 52.521,
                  lon: 13.401,
                  tags: {
                    name: 'Mixed Bistro',
                    amenity: 'restaurant',
                    'diet:vegan': 'yes',
                    'addr:street': 'Linienstraße',
                    'addr:city': 'Berlin',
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
    });

    vi.stubGlobal('fetch', fetchMock);

    const inclusive = await searchPlacesWithMeta({
      q: 'restaurant',
      lat: 52.52,
      lng: 13.4,
      vegan: 'yes',
      limit: 10,
    });
    expect(inclusive.results.map((item) => item.name)).toEqual(['Pure Leaf', 'Mixed Bistro']);

    const callsAfterFirst = fetchMock.mock.calls.length;

    const strict = await searchPlacesWithMeta({
      q: 'restaurant',
      lat: 52.52,
      lng: 13.4,
      vegan: 'only',
      limit: 10,
    });
    expect(strict.results.map((item) => item.name)).toEqual(['Pure Leaf']);
    expect(fetchMock.mock.calls.length).toBe(callsAfterFirst);
  });

  it('recognizes prefix category "restauran berlin" and matches cuisine tags like "pizza berlin"', async () => {
    const fetchMock = vi.fn((input: string | URL) => {
      const urlStr = String(input);

      if (urlStr.includes('photon.komoot.io')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  geometry: { type: 'Point', coordinates: [13.405, 52.52] },
                  properties: {
                    osm_type: 'R',
                    osm_id: 62422,
                    osm_key: 'place',
                    osm_value: 'city',
                    name: 'Berlin',
                    country: 'Deutschland',
                  },
                },
              ],
            }),
        });
      }

      if (urlStr.includes('overpass-api.de')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              elements: [
                {
                  type: 'node',
                  id: 901,
                  lat: 52.521,
                  lon: 13.406,
                  tags: {
                    name: 'La Stella Verde',
                    amenity: 'restaurant',
                    cuisine: 'pizza;italian',
                    'diet:vegan': 'only',
                    'addr:city': 'Berlin',
                  },
                },
                {
                  type: 'node',
                  id: 902,
                  lat: 52.522,
                  lon: 13.407,
                  tags: {
                    name: 'Kichererbse',
                    amenity: 'fast_food',
                    cuisine: 'falafel',
                    'diet:vegan': 'yes',
                    'addr:city': 'Berlin',
                  },
                },
              ],
            }),
        });
      }

      return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
    });

    vi.stubGlobal('fetch', fetchMock);

    const prefixOutcome = await searchPlacesWithMeta({
      q: 'restauran berlin',
      vegan: 'yes',
      limit: 10,
    });
    expect(prefixOutcome.results.map((item) => item.name)).toEqual([
      'La Stella Verde',
      'Kichererbse',
    ]);

    const cuisineOutcome = await searchPlacesWithMeta({
      q: 'pizza berlin',
      vegan: 'yes',
      limit: 10,
    });
    expect(cuisineOutcome.results.map((item) => item.name)).toEqual(['La Stella Verde']);
  });

  it('fails over from overpass-api.de 502 to overpass.openstreetmap.fr, but respects custom OVERPASS_API_URL', async () => {
    const defaultFetchMock = vi.fn((input: string | URL) => {
      const urlStr = String(input);

      if (urlStr.includes('overpass-api.de')) {
        return Promise.resolve({ ok: false, status: 502, statusText: 'Bad Gateway' });
      }

      if (urlStr.includes('overpass.openstreetmap.fr')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              elements: [
                {
                  type: 'node',
                  id: 951,
                  lat: 52.52,
                  lon: 13.4,
                  tags: {
                    name: 'Mirror Bistro',
                    amenity: 'restaurant',
                    'diet:vegan': 'only',
                  },
                },
              ],
            }),
        });
      }

      return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
    });

    vi.stubGlobal('fetch', defaultFetchMock);
    const failoverOutcome = await searchPlacesWithMeta({
      q: 'restaurant',
      lat: 52.52,
      lng: 13.4,
      vegan: 'yes',
      limit: 10,
    });
    expect(failoverOutcome.results.map((item) => item.name)).toEqual(['Mirror Bistro']);

    clearPlacesCache();
    process.env.OVERPASS_API_URL = 'https://custom-overpass.example/api/interpreter';
    const customFetchMock = vi.fn(() =>
      Promise.resolve({ ok: false, status: 502, statusText: 'Bad Gateway' })
    );
    vi.stubGlobal('fetch', customFetchMock);

    await searchPlacesWithMeta({
      q: 'restaurant',
      lat: 52.52,
      lng: 13.4,
      vegan: 'yes',
      limit: 10,
    });

    const calledUrls = customFetchMock.mock.calls.map((call) => String(call[0]));
    const overpassCalls = calledUrls.filter((url) => url.includes('overpass'));
    expect(overpassCalls).toEqual(['https://custom-overpass.example/api/interpreter']);
    expect(calledUrls.some((url) => url.includes('overpass.openstreetmap.fr'))).toBe(false);
  });

  it('maps Nominatim extratags diet:vegan=only|yes and excludes diet:vegan=no', async () => {
    const fetchMock = vi.fn((input: string | URL) => {
      const urlStr = String(input);

      if (urlStr.includes('overpass')) {
        return Promise.resolve({ ok: false, status: 502, statusText: 'Bad Gateway' });
      }

      if (urlStr.includes('nominatim')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve([
              {
                place_id: 1,
                osm_type: 'node',
                osm_id: 1001,
                lat: '52.52',
                lon: '13.40',
                category: 'amenity',
                type: 'restaurant',
                name: 'True Vegan Spot',
                display_name: 'True Vegan Spot, Berlin',
                extratags: { 'diet:vegan': 'only' },
              },
              {
                place_id: 2,
                osm_type: 'node',
                osm_id: 1002,
                lat: '52.521',
                lon: '13.401',
                category: 'amenity',
                type: 'restaurant',
                name: 'House of Vegan Steak',
                display_name: 'House of Vegan Steak, Berlin',
                extratags: { 'diet:vegan': 'no' },
              },
            ]),
        });
      }

      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ type: 'FeatureCollection', features: [] }),
      });
    });

    vi.stubGlobal('fetch', fetchMock);
    const outcome = await searchPlacesWithMeta({
      q: 'vegan restaurant',
      lat: 52.52,
      lng: 13.4,
      limit: 10,
    });

    expect(outcome.results.map((item) => item.name)).toEqual(['True Vegan Spot']);
    expect(outcome.results[0]?.vegan).toBe('only');
  });

  it('does not cache degraded Overpass-504 outcomes for 1h and filters >50km supplement candidates in area searches', async () => {
    let allowOverpassRecovery = false;
    let overpassCallCount = 0;

    const fetchMock = vi.fn((input: string | URL) => {
      const urlStr = String(input);

      if (urlStr.includes('overpass')) {
        overpassCallCount++;

        if (!allowOverpassRecovery) {
          return Promise.resolve({ ok: false, status: 504, statusText: 'Gateway Timeout' });
        }

        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              elements: [
                {
                  type: 'node',
                  id: 9001,
                  lat: 52.521,
                  lon: 13.402,
                  tags: {
                    name: 'Recovered Berlin Gelato',
                    amenity: 'ice_cream',
                    'diet:vegan': 'only',
                  },
                },
              ],
            }),
        });
      }

      if (urlStr.includes('nominatim')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve([
              {
                place_id: 10,
                osm_type: 'node',
                osm_id: 9002,
                lat: '48.1351',
                lon: '11.5820',
                category: 'amenity',
                type: 'ice_cream',
                name: 'Far Away Munich Ice',
                display_name: 'Far Away Munich Ice, München',
                extratags: { 'diet:vegan': 'only' },
              },
              {
                place_id: 11,
                osm_type: 'node',
                osm_id: 9003,
                lat: '52.522',
                lon: '13.405',
                category: 'amenity',
                type: 'ice_cream',
                name: 'Local Berlin Vegan Ice',
                display_name: 'Local Berlin Vegan Ice, Berlin',
                extratags: { 'diet:vegan': 'yes' },
              },
            ]),
        });
      }

      return Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                geometry: { type: 'Point', coordinates: [11.582, 48.1351] },
                properties: {
                  osm_type: 'N',
                  osm_id: 9004,
                  osm_key: 'amenity',
                  osm_value: 'ice_cream',
                  name: 'Photon Munich Ice',
                  city: 'München',
                  country: 'Germany',
                },
              },
            ],
          }),
      });
    });

    vi.stubGlobal('fetch', fetchMock);

    const degradedOutcome = await searchPlacesWithMeta({
      q: 'eisdiele',
      lat: 52.52,
      lng: 13.4,
      vegan: 'yes',
      limit: 10,
    });

    expect(degradedOutcome.degraded).toBe(true);
    expect(degradedOutcome.results.map((item) => item.name)).toEqual(['Local Berlin Vegan Ice']);

    const callsBeforeRecovery = overpassCallCount;
    allowOverpassRecovery = true;
    resetOverpassCooldown();

    const recoveredOutcome = await searchPlacesWithMeta({
      q: 'eisdiele',
      lat: 52.52,
      lng: 13.4,
      vegan: 'yes',
      limit: 10,
    });

    expect(overpassCallCount).toBeGreaterThan(callsBeforeRecovery);
    expect(recoveredOutcome.degraded).toBeUndefined();
    expect(recoveredOutcome.results.map((item) => item.name)).toContain('Recovered Berlin Gelato');
  });
});
