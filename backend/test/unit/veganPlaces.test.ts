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
    expect(bodyStr).toContain('52.52,13.405');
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
});
