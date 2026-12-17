import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearPlacesCache,
  resetOverpassCooldown,
  searchPlacesWithMeta,
} from '../../src/utils/places.js';
import { detectWheelchairIntent } from '../../src/utils/wheelchairPlaces.js';

describe('Wheelchair Place Search (#977)', () => {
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

  describe('detectWheelchairIntent', () => {
    it('recognizes German and English full accessibility keywords and strips them cleanly', () => {
      expect(detectWheelchairIntent('Barrierefreies Café Berlin')).toEqual({
        hasWheelchairKeyword: true,
        impliedMode: 'yes',
        queryWithoutWheelchair: 'Café Berlin',
      });

      expect(detectWheelchairIntent('rollstuhlgerechte Museen München')).toEqual({
        hasWheelchairKeyword: true,
        impliedMode: 'yes',
        queryWithoutWheelchair: 'Museen München',
      });

      expect(detectWheelchairIntent('stufenloses Restaurant Wismar')).toEqual({
        hasWheelchairKeyword: true,
        impliedMode: 'yes',
        queryWithoutWheelchair: 'Restaurant Wismar',
      });

      expect(detectWheelchairIntent('wheelchair accessible hotel london')).toEqual({
        hasWheelchairKeyword: true,
        impliedMode: 'yes',
        queryWithoutWheelchair: 'hotel london',
      });

      expect(detectWheelchairIntent('step-free cafe')).toEqual({
        hasWheelchairKeyword: true,
        impliedMode: 'yes',
        queryWithoutWheelchair: 'cafe',
      });

      expect(detectWheelchairIntent('barrierefrei')).toEqual({
        hasWheelchairKeyword: true,
        impliedMode: 'yes',
        queryWithoutWheelchair: '',
      });
    });

    it('detects limited accessibility modifiers as impliedMode="limited"', () => {
      expect(detectWheelchairIntent('teilweise barrierefreies Restaurant Wismar')).toEqual({
        hasWheelchairKeyword: true,
        impliedMode: 'limited',
        queryWithoutWheelchair: 'Restaurant Wismar',
      });

      expect(detectWheelchairIntent('eingeschränkt rollstuhlgerecht')).toEqual({
        hasWheelchairKeyword: true,
        impliedMode: 'limited',
        queryWithoutWheelchair: '',
      });

      expect(detectWheelchairIntent('partially wheelchair-accessible museum')).toEqual({
        hasWheelchairKeyword: true,
        impliedMode: 'limited',
        queryWithoutWheelchair: 'museum',
      });

      expect(detectWheelchairIntent('barrierearmes Hotel Hamburg')).toEqual({
        hasWheelchairKeyword: true,
        impliedMode: 'limited',
        queryWithoutWheelchair: 'Hotel Hamburg',
      });
    });

    it('leaves unrelated queries untouched', () => {
      expect(detectWheelchairIntent('Café Central Wien')).toEqual({
        hasWheelchairKeyword: false,
        queryWithoutWheelchair: 'Café Central Wien',
      });
    });
  });

  it('queries Overpass with wheelchair=yes|designated for strict mode and maps wheelchair & vegan tags together', async () => {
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
                  lat: 52.521,
                  lon: 13.405,
                  tags: {
                    name: 'Café Stufenlos',
                    amenity: 'cafe',
                    wheelchair: 'yes',
                    'toilets:wheelchair': 'yes',
                    'diet:vegan': 'only',
                    'addr:street': 'Torstraße',
                    'addr:housenumber': '10',
                    'addr:city': 'Berlin',
                  },
                },
                {
                  type: 'node',
                  id: 102,
                  lat: 52.522,
                  lon: 13.406,
                  tags: {
                    name: 'Bistro Ramp',
                    amenity: 'cafe',
                    wheelchair: 'designated',
                    'addr:street': 'Linienstraße',
                    'addr:city': 'Berlin',
                  },
                },
                {
                  type: 'way',
                  id: 103,
                  center: { lat: 52.523, lon: 13.407 },
                  tags: {
                    name: 'Hauptstraße',
                    highway: 'residential',
                    wheelchair: 'yes',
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
      q: 'barrierefreies café',
      lat: 52.52,
      lng: 13.4,
      limit: 10,
    });

    expect(outcome.error).toBeUndefined();
    expect(outcome.results.map((item) => item.name)).toEqual(['Café Stufenlos', 'Bistro Ramp']);
    expect(outcome.results[0]?.wheelchair).toBe('yes');
    expect(outcome.results[0]?.vegan).toBe('only');
    expect(outcome.results[1]?.wheelchair).toBe('yes');
    expect(outcome.results[1]?.vegan).toBeUndefined();

    const overpassCall = fetchMock.mock.calls.find((call) =>
      String(call[0]).includes('overpass-api.de')
    );
    const bodyStr = decodeURIComponent(String((overpassCall?.[1] as RequestInit)?.body ?? ''));
    expect(bodyStr).toContain('"wheelchair"="yes"');
    expect(bodyStr).toContain('"wheelchair"="designated"');
    expect(bodyStr).not.toContain('"wheelchair"="limited"');
  });

  it('supports wheelchair="limited" 2-tier query and reuses shared pool cache when switching to wheelchair="yes"', async () => {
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
                  id: 201,
                  lat: 52.52,
                  lon: 13.4,
                  tags: {
                    name: 'Voll Barrierefrei Café',
                    amenity: 'cafe',
                    wheelchair: 'yes',
                    'addr:street': 'Torstraße',
                    'addr:city': 'Berlin',
                  },
                },
                {
                  type: 'node',
                  id: 202,
                  lat: 52.52,
                  lon: 13.4,
                  tags: {
                    name: 'Eine Stufe Café',
                    amenity: 'cafe',
                    wheelchair: 'limited',
                    'addr:street': 'Torstraße',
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
      q: 'cafe',
      lat: 52.52,
      lng: 13.4,
      wheelchair: 'limited',
      limit: 10,
    });

    expect(inclusive.results.map((item) => item.name)).toEqual([
      'Voll Barrierefrei Café',
      'Eine Stufe Café',
    ]);
    expect(inclusive.results[0]?.wheelchair).toBe('yes');
    expect(inclusive.results[1]?.wheelchair).toBe('limited');

    const overpassCall = fetchMock.mock.calls.find((call) =>
      String(call[0]).includes('overpass-api.de')
    );
    const bodyStr = decodeURIComponent(String((overpassCall?.[1] as RequestInit)?.body ?? ''));
    expect(bodyStr).toContain('->.yes;');
    expect(bodyStr).toContain('->.limited;');

    const callsAfterFirst = fetchMock.mock.calls.length;

    const strict = await searchPlacesWithMeta({
      q: 'cafe',
      lat: 52.52,
      lng: 13.4,
      wheelchair: 'yes',
      limit: 10,
    });
    expect(strict.results.map((item) => item.name)).toEqual(['Voll Barrierefrei Café']);
    expect(fetchMock.mock.calls.length).toBe(callsAfterFirst);
  });

  it('combines vegan and wheelchair filters in a single Overpass query for "barrierefreies veganes café berlin"', async () => {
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
                  id: 301,
                  lat: 52.521,
                  lon: 13.406,
                  tags: {
                    name: 'Green Access Café',
                    amenity: 'cafe',
                    'diet:vegan': 'only',
                    wheelchair: 'yes',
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
      q: 'barrierefreies veganes café berlin',
      limit: 10,
    });

    const overpassCalls = fetchMock.mock.calls.filter((call) =>
      String(call[0]).includes('overpass-api.de')
    );
    expect(overpassCalls).toHaveLength(1);

    const bodyStr = decodeURIComponent(String((overpassCalls[0]?.[1] as RequestInit)?.body ?? ''));
    expect(bodyStr).toContain('"diet:vegan"="only"');
    expect(bodyStr).toContain('"wheelchair"~"^(yes|designated)$"');
    expect(bodyStr).toContain('"amenity"="cafe"');

    expect(outcome.results).toHaveLength(1);
    expect(outcome.results[0]).toMatchObject({
      name: 'Green Access Café',
      vegan: 'only',
      wheelchair: 'yes',
      category: 'Café',
    });
  });

  it('excludes wheelchair=no via Nominatim extratags and marks Overpass 504 fallback as degraded', async () => {
    const fetchMock = vi.fn((input: string | URL) => {
      const urlStr = String(input);

      if (urlStr.includes('overpass')) {
        return Promise.resolve({ ok: false, status: 504, statusText: 'Gateway Timeout' });
      }

      if (urlStr.includes('nominatim')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve([
              {
                place_id: 1,
                osm_type: 'node',
                osm_id: 401,
                lat: '52.521',
                lon: '13.401',
                category: 'amenity',
                type: 'restaurant',
                name: 'Stufenloses Bistro',
                display_name: 'Stufenloses Bistro, Berlin',
                extratags: { wheelchair: 'yes' },
              },
              {
                place_id: 2,
                osm_type: 'node',
                osm_id: 402,
                lat: '52.522',
                lon: '13.402',
                category: 'amenity',
                type: 'restaurant',
                name: 'Treppen-Keller',
                display_name: 'Treppen-Keller, Berlin',
                extratags: { wheelchair: 'no' },
              },
              {
                place_id: 3,
                osm_type: 'node',
                osm_id: 403,
                lat: '52.523',
                lon: '13.403',
                category: 'amenity',
                type: 'restaurant',
                name: 'Eine-Stufe-Lokal',
                display_name: 'Eine-Stufe-Lokal, Berlin',
                extratags: { wheelchair: 'limited' },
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
      q: 'barrierefreies restaurant',
      lat: 52.52,
      lng: 13.4,
      limit: 10,
    });

    expect(outcome.degraded).toBe(true);
    expect(outcome.results.map((item) => item.name)).toEqual(['Stufenloses Bistro']);
    expect(outcome.results[0]?.wheelchair).toBe('yes');
  });

  it('fails over from overpass-api.de 502 to overpass.openstreetmap.fr for wheelchair searches', async () => {
    const fetchMock = vi.fn((input: string | URL) => {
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
                  id: 501,
                  lat: 52.52,
                  lon: 13.4,
                  tags: {
                    name: 'Mirror Accessible Museum',
                    tourism: 'museum',
                    wheelchair: 'yes',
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
      q: '',
      lat: 52.52,
      lng: 13.4,
      wheelchair: 'yes',
      limit: 10,
    });

    expect(outcome.degraded).toBeUndefined();
    expect(outcome.results).toHaveLength(1);
    expect(outcome.results[0]?.name).toBe('Mirror Accessible Museum');
    expect(outcome.results[0]?.wheelchair).toBe('yes');
  });

  it('scopes category-less wheelchair Overpass queries to Spot POIs and filters non-Spot OSM infrastructure', async () => {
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
                  id: 601,
                  lat: 52.52,
                  lon: 13.4,
                  tags: {
                    name: 'Technikmuseum',
                    tourism: 'museum',
                    wheelchair: 'yes',
                  },
                },
                {
                  type: 'node',
                  id: 602,
                  lat: 52.5205,
                  lon: 13.4005,
                  tags: {
                    name: 'Strandbad',
                    natural: 'beach',
                    wheelchair: 'yes',
                  },
                },
                {
                  type: 'node',
                  id: 603,
                  lat: 52.521,
                  lon: 13.401,
                  tags: {
                    name: 'Gleis 4',
                    public_transport: 'platform',
                    railway: 'platform',
                    wheelchair: 'yes',
                  },
                },
                {
                  type: 'node',
                  id: 604,
                  lat: 52.5215,
                  lon: 13.4015,
                  tags: {
                    name: 'Haupteingang',
                    entrance: 'main',
                    wheelchair: 'yes',
                  },
                },
                {
                  type: 'node',
                  id: 605,
                  lat: 52.522,
                  lon: 13.402,
                  tags: {
                    name: 'Öffentliche Toilette',
                    amenity: 'toilets',
                    wheelchair: 'yes',
                  },
                },
                {
                  type: 'node',
                  id: 606,
                  lat: 52.5225,
                  lon: 13.4025,
                  tags: {
                    name: 'Fahrkartenautomat',
                    amenity: 'vending_machine',
                    wheelchair: 'yes',
                  },
                },
                {
                  type: 'node',
                  id: 607,
                  lat: 52.523,
                  lon: 13.403,
                  tags: {
                    name: 'Infotafel Altstadt',
                    tourism: 'information',
                    wheelchair: 'yes',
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
      q: '',
      lat: 52.52,
      lng: 13.4,
      wheelchair: 'yes',
      limit: 10,
    });

    const overpassCall = fetchMock.mock.calls.find((call) =>
      String(call[0]).includes('overpass-api.de')
    );
    const bodyStr = decodeURIComponent(String((overpassCall?.[1] as RequestInit)?.body ?? ''));
    expect(bodyStr).toContain('["tourism"]["tourism"!="information"]');
    expect(bodyStr).toContain('["amenity"]["amenity"!~');
    expect(bodyStr).not.toContain('[!"highway"]');

    expect(outcome.results.map((item) => item.name)).toEqual(['Technikmuseum', 'Strandbad']);
  });

  it('resolves railway=station and natural=beach categories in wheelchair searches', async () => {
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
                  id: 701,
                  lat: 52.525,
                  lon: 13.369,
                  tags: {
                    name: 'Berlin Hauptbahnhof',
                    railway: 'station',
                    wheelchair: 'yes',
                  },
                },
                {
                  type: 'node',
                  id: 702,
                  lat: 54.178,
                  lon: 12.081,
                  tags: {
                    name: 'Strand Warnemünde',
                    natural: 'beach',
                    wheelchair: 'yes',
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

    const stationOutcome = await searchPlacesWithMeta({
      q: 'barrierefreier bahnhof',
      lat: 52.52,
      lng: 13.4,
      limit: 10,
    });
    const station = stationOutcome.results.find((item) => item.name === 'Berlin Hauptbahnhof');
    expect(station?.osmKey).toBe('railway');
    expect(station?.category).toBe('Bahnhof');

    clearPlacesCache();

    const beachOutcome = await searchPlacesWithMeta({
      q: 'barrierefreier strand',
      lat: 54.17,
      lng: 12.08,
      limit: 10,
    });
    const beach = beachOutcome.results.find((item) => item.name === 'Strand Warnemünde');
    expect(beach?.osmKey).toBe('natural');
    expect(beach?.category).toBe('Strand');
  });
});
