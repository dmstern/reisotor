import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  _clearPlacesCache,
  buildCacheKey,
  clearPlacesCache,
  derivePlaceName,
  formatAddress,
  getCachedPlaces,
  getPlacesCacheSize,
  mapOsmToCategory,
  normalizeSearchBounds,
  searchPlaces,
  setCachedPlaces,
  reverseGeocode,
  clearReverseCache,
} from '../../src/utils/places.js';

describe('places utility (unit)', () => {
  beforeEach(() => {
    clearPlacesCache();
    clearReverseCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    clearPlacesCache();
    clearReverseCache();
  });

  describe('mapOsmToCategory', () => {
    it('maps tourism tags correctly', () => {
      expect(mapOsmToCategory('tourism', 'hotel')).toBe('Unterkunft');
      expect(mapOsmToCategory('tourism', 'hostel')).toBe('Unterkunft');
      expect(mapOsmToCategory('tourism', 'camp_site')).toBe('Campingplatz');
      expect(mapOsmToCategory('tourism', 'museum')).toBe('Museum');
      expect(mapOsmToCategory('tourism', 'viewpoint')).toBe('Aussichtspunkt');
      expect(mapOsmToCategory('tourism', 'zoo')).toBe('Zoo & Tierpark');
      expect(mapOsmToCategory('tourism', 'attraction')).toBe('Sehenswürdigkeit');
      expect(mapOsmToCategory('tourism', 'something_else')).toBe('Ausflugsziel');
    });

    it('maps amenity tags correctly', () => {
      expect(mapOsmToCategory('amenity', 'restaurant')).toBe('Restaurant');
      expect(mapOsmToCategory('amenity', 'cafe')).toBe('Café');
      expect(mapOsmToCategory('amenity', 'bar')).toBe('Bar');
      expect(mapOsmToCategory('amenity', 'pub')).toBe('Kneipe');
      expect(mapOsmToCategory('amenity', 'nightclub')).toBe('Club');
      expect(mapOsmToCategory('amenity', 'cinema')).toBe('Kino');
      expect(mapOsmToCategory('amenity', 'ice_cream')).toBe('Eiscafé');
      expect(mapOsmToCategory('amenity', 'library')).toBe('Bibliothek & Buchhandlung');
      expect(mapOsmToCategory('amenity', 'hospital')).toBe('Krankenhaus & Klinik');
      expect(mapOsmToCategory('amenity', 'pharmacy')).toBe('Apotheke');
      expect(mapOsmToCategory('amenity', 'fuel')).toBe('Tankstelle');
      expect(mapOsmToCategory('amenity', 'bank')).toBe('Geldautomat & Bank');
      expect(mapOsmToCategory('amenity', 'place_of_worship')).toBe('Kirche & Tempel');
      expect(mapOsmToCategory('amenity', 'theatre')).toBe('Theater & Bühne');
      expect(mapOsmToCategory('amenity', 'parking')).toBe('Parkplatz');
      expect(mapOsmToCategory('amenity', 'bus_station')).toBe('Busbahnhof');
      expect(mapOsmToCategory('office', 'advertising')).toBe('Agentur');
      expect(mapOsmToCategory('office', 'company')).toBe('Unternehmen');
    });

    it('maps historic, leisure, shop, natural and transport tags correctly', () => {
      expect(mapOsmToCategory('historic', 'castle')).toBe('Sehenswürdigkeit');
      expect(mapOsmToCategory('historic', 'church')).toBe('Kirche & Tempel');
      expect(mapOsmToCategory('leisure', 'park')).toBe('Park & Garten');
      expect(mapOsmToCategory('leisure', 'playground')).toBe('Spielplatz');
      expect(mapOsmToCategory('leisure', 'sports_centre')).toBe('Sport & Fitness');
      expect(mapOsmToCategory('leisure', 'nature_reserve')).toBe('Natur');
      expect(mapOsmToCategory('leisure', 'beach_resort')).toBe('Strand');
      expect(mapOsmToCategory('leisure', 'spa')).toBe('Wellness & Therme');
      expect(mapOsmToCategory('shop', 'supermarket')).toBe('Supermarkt');
      expect(mapOsmToCategory('shop', 'bakery')).toBe('Bäckerei');
      expect(mapOsmToCategory('shop', 'clothes')).toBe('Shop');
      expect(mapOsmToCategory('natural', 'beach')).toBe('Strand');
      expect(mapOsmToCategory('natural', 'peak')).toBe('Aussichtspunkt');
      expect(mapOsmToCategory('natural', 'wood')).toBe('Natur');
      expect(mapOsmToCategory('aeroway', 'aerodrome')).toBe('Flughafen');
      expect(mapOsmToCategory('railway', 'station')).toBe('Bahnhof');
      expect(mapOsmToCategory('highway', 'bus_stop')).toBe('Busbahnhof');
      expect(mapOsmToCategory('place', 'city')).toBe('Ausflugsziel');
    });

    it('returns empty string for missing or unknown tags', () => {
      expect(mapOsmToCategory()).toBe('');
      expect(mapOsmToCategory('unknown_key', 'unknown_value')).toBe('');
    });
  });

  describe('derivePlaceName & formatAddress', () => {
    it('uses properties.name when available', () => {
      const props = {
        name: 'Café Central',
        street: 'Herrengasse',
        housenumber: '14',
        city: 'Wien',
      };
      expect(derivePlaceName(props)).toBe('Café Central');
    });

    it('derives name from street and housenumber when name is missing', () => {
      const props = {
        street: 'Friedrichstraße',
        housenumber: '100',
        city: 'Berlin',
      };
      expect(derivePlaceName(props)).toBe('Friedrichstraße 100');
    });

    it('falls back to locality or Unbekannter Ort', () => {
      expect(derivePlaceName({ city: 'Hamburg' })).toBe('Hamburg');
      expect(derivePlaceName({})).toBe('Unbekannter Ort');
    });

    it('formats address cleanly without undefined or orphan commas', () => {
      const addr = formatAddress({
        street: 'Philharmonikerstraße',
        housenumber: '4',
        postcode: '1010',
        city: 'Wien',
        country: 'Österreich',
      });
      expect(addr).toBe('Philharmonikerstraße 4, 1010 Wien, Österreich');
    });
  });

  describe('searchPlaces', () => {
    it('returns empty array when query is empty or whitespace', async () => {
      const fetchSpy = vi.fn();
      vi.stubGlobal('fetch', fetchSpy);

      expect(await searchPlaces({ q: '' })).toEqual([]);
      expect(await searchPlaces({ q: '   ' })).toEqual([]);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('fetches from Photon API and maps coordinates [lon, lat] to { lat, lng }', async () => {
      const mockResponse = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            geometry: {
              type: 'Point',
              coordinates: [16.3697, 48.204], // [lon, lat]
            },
            properties: {
              osm_type: 'W',
              osm_id: 628990501,
              osm_key: 'tourism',
              osm_value: 'hotel',
              name: 'Hotel Sacher',
              street: 'Philharmonikerstraße',
              housenumber: '4',
              postcode: '1010',
              city: 'Wien',
              country: 'Österreich',
              countrycode: 'AT',
            },
          },
        ],
      };

      let calledUrl = '';
      let calledHeaders: Record<string, string> = {};

      vi.stubGlobal(
        'fetch',
        vi.fn((url: string, opts?: RequestInit) => {
          calledUrl = url;
          calledHeaders = (opts?.headers as Record<string, string>) || {};
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve(mockResponse),
          });
        })
      );

      const results = await searchPlaces({ q: 'Hotel Sacher' });

      expect(calledUrl).toContain('https://photon.komoot.io/api/');
      expect(calledUrl).toContain('q=Hotel+Sacher');
      expect(calledHeaders['User-Agent']).toContain('Reisotor/1.0');

      expect(results).toHaveLength(1);
      const place = results[0];
      expect(place.name).toBe('Hotel Sacher');
      // Crucial: GeoJSON [lon, lat] mapped to { lat, lng }
      expect(place.lat).toBe(48.204);
      expect(place.lng).toBe(16.3697);
      expect(place.category).toBe('Unterkunft');
      expect(place.id).toBe('W628990501');
      expect(place.formatted_address).toBe('Philharmonikerstraße 4, 1010 Wien, Österreich');
      expect(place.address).toBe('Philharmonikerstraße 4, 1010 Wien, Österreich');
    });

    it('translates query parameter lng to lon and NEVER sends lng to Photon', async () => {
      let requestedUrl = '';
      vi.stubGlobal(
        'fetch',
        vi.fn((url: string) => {
          requestedUrl = url;
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({ type: 'FeatureCollection', features: [] }),
          });
        })
      );

      await searchPlaces({
        q: 'Stephansdom',
        lat: 48.208,
        lng: 16.373,
        limit: 8,
      });

      const parsedUrl = new URL(requestedUrl);
      expect(parsedUrl.searchParams.get('q')).toBe('Stephansdom');
      expect(parsedUrl.searchParams.get('lat')).toBe('48.208');
      expect(parsedUrl.searchParams.get('lon')).toBe('16.373');
      expect(parsedUrl.searchParams.get('limit')).toBe('8');

      // CRITICAL: Photon rejects 'lng' with HTTP 400. Ensure 'lng' is NOT present!
      expect(parsedUrl.searchParams.has('lng')).toBe(false);
      expect(requestedUrl).not.toContain('lng=');
    });

    it('caches responses in memory and reuses them on identical queries', async () => {
      const fetchSpy = vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                geometry: { type: 'Point', coordinates: [13.4, 52.5] },
                properties: { name: 'Brandenburger Tor' },
              },
            ],
          }),
      });
      vi.stubGlobal('fetch', fetchSpy);

      // First call: should call fetch
      const res1 = await searchPlaces({ q: 'Brandenburger Tor' });
      expect(res1).toHaveLength(1);
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      // Second identical call: should hit cache, NOT call fetch
      const res2 = await searchPlaces({ q: 'Brandenburger Tor' });
      expect(res2).toEqual(res1);
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      // Clearing cache triggers new fetch
      clearPlacesCache();
      const res3 = await searchPlaces({ q: 'Brandenburger Tor' });
      expect(res3).toHaveLength(1);
      expect(fetchSpy).toHaveBeenCalledTimes(2);

      // Alias _clearPlacesCache works as well
      _clearPlacesCache();
      await searchPlaces({ q: 'Brandenburger Tor' });
      expect(fetchSpy).toHaveBeenCalledTimes(3);
    });

    it('evicts expired cache entries based on TTL (1 hour)', () => {
      const key = buildCacheKey('test');
      const data = [{ name: 'Test', formatted_address: 'Test', address: 'Test', lat: 1, lng: 1 }];

      // Set entry with expired time
      vi.spyOn(Date, 'now').mockReturnValue(1000);
      setCachedPlaces(key, data);
      expect(getCachedPlaces(key)).toEqual(data);

      // Advance time by 1 hour + 1 millisecond
      vi.spyOn(Date, 'now').mockReturnValue(1000 + 60 * 60 * 1000 + 1);
      expect(getCachedPlaces(key)).toBeNull();
    });

    it('enforces LRU capacity limit of 500 entries', () => {
      for (let i = 0; i < 505; i++) {
        const key = `key-${i}`;
        setCachedPlaces(key, [
          { name: `Place ${i}`, formatted_address: 'Addr', address: 'Addr', lat: 0, lng: 0 },
        ]);
      }

      expect(getPlacesCacheSize()).toBeLessThanOrEqual(500);
      // First 5 entries should have been evicted
      expect(getCachedPlaces('key-0')).toBeNull();
      expect(getCachedPlaces('key-1')).toBeNull();
      expect(getCachedPlaces('key-2')).toBeNull();
      expect(getCachedPlaces('key-3')).toBeNull();
      expect(getCachedPlaces('key-4')).toBeNull();
      // Most recent entries should be present
      expect(getCachedPlaces('key-504')).not.toBeNull();
    });

    it('gracefully returns empty array on HTTP error (500, 429, etc.) instead of throwing', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(() => Promise.resolve({ ok: false, status: 500, statusText: 'Server Error' }))
      );

      const results = await searchPlaces({ q: 'Crash Test' });
      expect(results).toEqual([]);
    });

    it('gracefully returns empty array on network failure or timeout', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(() => Promise.reject(new Error('Network connection aborted (timeout)')))
      );

      const results = await searchPlaces({ q: 'Timeout Test' });
      expect(results).toEqual([]);
    });

    it('skips invalid features missing coordinates gracefully', async () => {
      const mockResponse = {
        type: 'FeatureCollection',
        features: [
          { type: 'Feature', geometry: null, properties: { name: 'Invalid 1' } },
          {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: ['invalid', 'coords'] },
            properties: { name: 'Invalid 2' },
          },
          {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [10.0, 50.0] },
            properties: { name: 'Valid Place' },
          },
        ],
      };

      vi.stubGlobal(
        'fetch',
        vi.fn(() =>
          Promise.resolve({
            ok: true,
            json: () => Promise.resolve(mockResponse),
          })
        )
      );

      const results = await searchPlaces({ q: 'Mixed features' });
      expect(results).toHaveLength(1);
      expect(results[0].name).toBe('Valid Place');
      expect(results[0].lat).toBe(50.0);
      expect(results[0].lng).toBe(10.0);
    });

    it('falls back to Nominatim for single-word queries when Photon times out or returns 503', async () => {
      const fetchSpy = vi.fn((url: string) => {
        if (url.includes('nominatim')) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve([
                {
                  place_id: 143341426,
                  osm_type: 'relation',
                  osm_id: 62599,
                  lat: '53.8909832',
                  lon: '11.4647932',
                  category: 'boundary',
                  type: 'administrative',
                  name: 'Wismar',
                  display_name: 'Wismar, Nordwestmecklenburg, Mecklenburg-Vorpommern, Deutschland',
                  address: {
                    town: 'Wismar',
                    county: 'Nordwestmecklenburg',
                    state: 'Mecklenburg-Vorpommern',
                    country: 'Deutschland',
                    country_code: 'de',
                  },
                },
              ]),
          });
        }

        return Promise.reject(new DOMException('The operation timed out', 'TimeoutError'));
      });
      vi.stubGlobal('fetch', fetchSpy);

      const results = await searchPlaces({ q: 'Wismar', limit: 5 });
      expect(results).toHaveLength(1);
      expect(results[0].name).toBe('Wismar');
      expect(results[0].lat).toBeCloseTo(53.8909832);
      expect(results[0].lng).toBeCloseTo(11.4647932);
      expect(results[0].formatted_address).toContain('Mecklenburg-Vorpommern');
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });

    it('activates Photon cooldown after outage fallback and skips Photon until cooldown expires or URL changes', async () => {
      const requestedUrls: string[] = [];
      let fakeNow = 1_000_000;
      vi.spyOn(Date, 'now').mockImplementation(() => fakeNow);

      vi.stubGlobal(
        'fetch',
        vi.fn((url: string) => {
          requestedUrls.push(url);

          if (url.includes('nominatim')) {
            return Promise.resolve({
              ok: true,
              json: () =>
                Promise.resolve([
                  {
                    place_id: 1,
                    osm_type: 'node',
                    osm_id: 11,
                    lat: '54.0924',
                    lon: '12.0991',
                    name: 'Rostock',
                    display_name: 'Rostock, Deutschland',
                  },
                ]),
            });
          }

          return Promise.resolve({ ok: false, status: 503, statusText: 'Service Unavailable' });
        })
      );

      // 1. Call: Photon fails (503) -> Nominatim succeeds -> Cooldown tripped
      const first = await searchPlaces({ q: 'Wismar' });
      expect(first).toHaveLength(1);
      expect(requestedUrls.some((u) => u.includes('photon.komoot.io'))).toBe(true);
      expect(requestedUrls.some((u) => u.includes('nominatim'))).toBe(true);

      // 2. Call within cooldown: Photon is skipped completely
      requestedUrls.length = 0;
      const second = await searchPlaces({ q: 'Rostock' });
      expect(second).toHaveLength(1);
      expect(requestedUrls.some((u) => u.includes('photon.komoot.io'))).toBe(false);
      expect(requestedUrls.some((u) => u.includes('nominatim'))).toBe(true);

      // 3. Call with different PHOTON_API_URL: cooldown is keyed per URL, so new URL is tried
      const originalPhotonUrl = process.env.PHOTON_API_URL;
      process.env.PHOTON_API_URL = 'https://custom-photon.example/api/';

      try {
        requestedUrls.length = 0;
        await searchPlaces({ q: 'Lübeck' });
        expect(requestedUrls.some((u) => u.includes('custom-photon.example'))).toBe(true);
      } finally {
        if (originalPhotonUrl === undefined) {
          delete process.env.PHOTON_API_URL;
        } else {
          process.env.PHOTON_API_URL = originalPhotonUrl;
        }
      }

      // 4. Advance past 2-minute cooldown: default Photon is queried again
      fakeNow += 2 * 60 * 1000 + 1;
      requestedUrls.length = 0;
      await searchPlaces({ q: 'Stralsund' });
      expect(requestedUrls.some((u) => u.includes('photon.komoot.io'))).toBe(true);
    });

    it('does not cache empty results or trip cooldown when both Photon and Nominatim fail', async () => {
      let photonCalls = 0;
      vi.stubGlobal(
        'fetch',
        vi.fn((url: string) => {
          if (url.includes('photon.komoot.io')) {
            photonCalls++;
          }

          return Promise.resolve({ ok: false, status: 500, statusText: 'Server Error' });
        })
      );

      const first = await searchPlaces({ q: 'BothFail' });
      expect(first).toEqual([]);
      expect(photonCalls).toBe(1);

      const second = await searchPlaces({ q: 'BothFail' });
      expect(second).toEqual([]);
      expect(photonCalls).toBe(2);
    });

    it('resets Photon cooldown when Nominatim fails during cooldown so Photon is probed again', async () => {
      let photonHealthy = false;
      let nominatimHealthy = true;
      const requestedUrls: string[] = [];

      vi.stubGlobal(
        'fetch',
        vi.fn((url: string) => {
          requestedUrls.push(url);

          if (url.includes('nominatim')) {
            if (!nominatimHealthy) {
              return Promise.resolve({ ok: false, status: 429, statusText: 'Too Many Requests' });
            }

            return Promise.resolve({
              ok: true,
              json: () =>
                Promise.resolve([
                  {
                    place_id: 1,
                    osm_type: 'node',
                    osm_id: 11,
                    lat: '53.89',
                    lon: '11.46',
                    name: 'Wismar',
                    display_name: 'Wismar, Deutschland',
                  },
                ]),
            });
          }

          if (!photonHealthy) {
            return Promise.resolve({ ok: false, status: 503, statusText: 'Service Unavailable' });
          }

          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                type: 'FeatureCollection',
                features: [
                  {
                    type: 'Feature',
                    geometry: { type: 'Point', coordinates: [12.0991, 54.0924] },
                    properties: {
                      osm_id: 22,
                      osm_type: 'N',
                      name: 'Rostock',
                      country: 'Deutschland',
                    },
                  },
                ],
              }),
          });
        })
      );

      // 1. Photon fails, Nominatim succeeds -> Cooldown tripped
      const first = await searchPlaces({ q: 'Wismar' });
      expect(first).toHaveLength(1);

      // 2. Photon recovered & Nominatim rate-limited (429) during cooldown -> cooldown resets
      photonHealthy = true;
      nominatimHealthy = false;
      requestedUrls.length = 0;
      const second = await searchPlaces({ q: 'Rostock' });
      expect(second).toEqual([]);
      expect(requestedUrls.some((u) => u.includes('photon.komoot.io'))).toBe(false);

      // 3. Next request probes Photon again and succeeds
      requestedUrls.length = 0;
      const third = await searchPlaces({ q: 'Rostock' });
      expect(third).toHaveLength(1);
      expect(third[0].name).toBe('Rostock');
      expect(requestedUrls.some((u) => u.includes('photon.komoot.io'))).toBe(true);
    });

    it('includes rounded bbox in buildCacheKey', () => {
      const key = buildCacheKey('bars', {
        lat: 52.51234,
        lng: 13.41234,
        bbox: [52.49123, 13.38123, 52.53456, 13.45678],
        limit: 10,
        lang: 'de',
      });
      expect(key).toBe('bars|52.512|13.412|10|de|bbox:52.491,13.381,52.535,13.457');
    });

    it('routes pure category search with bbox to Overpass using the viewport bbox and extracts vegan/wheelchair badges', async () => {
      const requestedUrls: string[] = [];
      let overpassBody = '';

      vi.stubGlobal(
        'fetch',
        vi.fn((url: string, init?: RequestInit) => {
          requestedUrls.push(url);

          if (url.includes('overpass')) {
            overpassBody = decodeURIComponent(String(init?.body || ''));
            return Promise.resolve({
              ok: true,
              json: () =>
                Promise.resolve({
                  elements: [
                    {
                      type: 'node',
                      id: 99801,
                      lat: 52.51,
                      lon: 13.42,
                      tags: {
                        name: 'Kiez Bar',
                        amenity: 'bar',
                        'addr:street': 'Oranienstraße',
                        'addr:housenumber': '10',
                        'addr:city': 'Berlin',
                        'diet:vegan': 'yes',
                        wheelchair: 'limited',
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

      const results = await searchPlaces({
        q: 'bars',
        bbox: [52.49, 13.38, 52.53, 13.45],
        limit: 15,
      });

      expect(requestedUrls.some((u) => u.includes('overpass'))).toBe(true);
      expect(overpassBody).toContain('52.49000,13.38000,52.53000,13.45000');
      expect(overpassBody).toContain('["amenity"="bar"]["name"]');
      expect(overpassBody).toContain('["amenity"="pub"]["name"]');
      expect(results).toHaveLength(1);
      expect(results[0]).toMatchObject({
        id: 'N99801',
        name: 'Kiez Bar',
        category: 'Bar',
        vegan: 'yes',
        wheelchair: 'limited',
      });
    });

    it('routes pure category search with lat/lng (without bbox) to Overpass using radius', async () => {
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
                      id: 99802,
                      lat: 52.52,
                      lon: 13.405,
                      tags: {
                        name: 'Eckkneipe',
                        amenity: 'pub',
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

      const results = await searchPlaces({
        q: 'bars',
        lat: 52.52,
        lng: 13.405,
      });

      expect(overpassBody).toContain('["amenity"="bar"]["name"]');
      expect(overpassBody).not.toContain('52.49000,13.38000,52.53000,13.45000');
      expect(results).toHaveLength(1);
      expect(results[0].name).toBe('Eckkneipe');
    });

    it('falls back to Photon osm_tag and Nominatim bounded viewbox when Overpass fails', async () => {
      const requestedUrls: string[] = [];

      vi.stubGlobal(
        'fetch',
        vi.fn((url: string) => {
          requestedUrls.push(url);

          if (url.includes('overpass')) {
            return Promise.resolve({ ok: false, status: 503, statusText: 'Service Unavailable' });
          }

          if (url.includes('nominatim')) {
            return Promise.resolve({
              ok: true,
              json: () =>
                Promise.resolve([
                  {
                    place_id: 99803,
                    osm_type: 'node',
                    osm_id: 99803,
                    lat: '52.515',
                    lon: '13.41',
                    category: 'amenity',
                    type: 'bar',
                    name: 'Fallback Bar',
                    display_name: 'Fallback Bar, Berlin',
                  },
                ]),
            });
          }

          if (url.includes('photon') && url.includes('osm_tag=')) {
            return Promise.resolve({
              ok: true,
              json: () =>
                Promise.resolve({
                  type: 'FeatureCollection',
                  features: [
                    {
                      type: 'Feature',
                      geometry: { type: 'Point', coordinates: [13.415, 52.518] },
                      properties: {
                        osm_type: 'N',
                        osm_id: 99804,
                        osm_key: 'amenity',
                        osm_value: 'bar',
                        name: 'Photon Tag Bar',
                        city: 'Berlin',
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

      const results = await searchPlaces({
        q: 'bars',
        bbox: [52.49, 13.38, 52.53, 13.45],
      });

      const nominatimUrl = requestedUrls.find((u) => u.includes('nominatim'));
      expect(nominatimUrl).toBeDefined();
      const parsedNom = new URL(nominatimUrl!);
      expect(parsedNom.searchParams.get('viewbox')).toBe('13.38,52.53,13.45,52.49');
      expect(parsedNom.searchParams.get('bounded')).toBe('1');
      expect(
        requestedUrls.some((u) => u.includes('photon') && u.includes('osm_tag=amenity%3Abar'))
      ).toBe(true);
      expect(results.map((r) => r.name)).toContain('Fallback Bar');
      expect(results.map((r) => r.name)).toContain('Photon Tag Bar');
    });

    it('falls back safely to lat/lng radius when bbox is invalid or oversized (> 50 km)', async () => {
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
                      id: 99805,
                      lat: 52.52,
                      lon: 13.4,
                      tags: { name: 'Berlin Bar', amenity: 'bar' },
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

      const oversizedResults = await searchPlaces({
        q: 'bars',
        lat: 52.52,
        lng: 13.4,
        bbox: [51.0, 11.0, 54.0, 15.0],
      });

      expect(oversizedResults).toHaveLength(1);
      expect(overpassBody).not.toContain('51.00000,11.00000,54.00000,15.00000');

      clearPlacesCache();
      overpassBody = '';

      const invalidResults = await searchPlaces({
        q: 'bars',
        lat: 52.52,
        lng: 13.4,
        bbox: [53.0, 13.4, 52.0, 13.3],
      });

      expect(invalidResults).toHaveLength(1);
      expect(overpassBody).not.toContain('53.00000');
    });

    it('rejects antimeridian-wrapping bbox and prefers active bbox center over distant lat/lng', () => {
      const antimeridian = normalizeSearchBounds({
        lat: 0,
        lng: 179.9,
        bbox: [-0.1, -179.9, 0.1, 179.9],
      });

      expect(antimeridian.bbox).toBeUndefined();
      expect(antimeridian.lat).toBe(0);
      expect(antimeridian.lng).toBe(179.9);

      const pannedToBerlin = normalizeSearchBounds({
        lat: 48.13,
        lng: 11.58,
        bbox: [52.49, 13.38, 52.53, 13.45],
      });

      expect(pannedToBerlin.bbox).toEqual([52.49, 13.38, 52.53, 13.45]);
      expect(pannedToBerlin.lat).toBeCloseTo(52.51, 5);
      expect(pannedToBerlin.lng).toBeCloseTo(13.415, 5);

      const oversizedWithCenter = normalizeSearchBounds({
        lat: 48.13,
        lng: 11.58,
        bbox: [51.0, 11.0, 54.0, 15.0],
      });

      expect(oversizedWithCenter.bbox).toBeUndefined();
      expect(oversizedWithCenter.lat).toBe(48.13);
      expect(oversizedWithCenter.lng).toBe(11.58);
    });

    it('passes Nominatim viewbox without bounded=1 for explicit city queries when bbox is active', async () => {
      const requestedUrls: string[] = [];

      vi.stubGlobal(
        'fetch',
        vi.fn((url: string) => {
          requestedUrls.push(url);

          if (url.includes('nominatim')) {
            return Promise.resolve({
              ok: true,
              json: () =>
                Promise.resolve([
                  {
                    place_id: 99806,
                    osm_type: 'node',
                    osm_id: 99806,
                    lat: '55.429',
                    lon: '13.82',
                    category: 'amenity',
                    type: 'cafe',
                    name: 'Ystad Café',
                    display_name: 'Ystad Café, Ystad',
                  },
                ]),
            });
          }

          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({ type: 'FeatureCollection', features: [] }),
          });
        })
      );

      const results = await searchPlaces({
        q: 'cafes in ystad',
        bbox: [52.49, 13.38, 52.53, 13.45],
      });

      const nominatimUrl = requestedUrls.find((u) => u.includes('nominatim'));
      expect(nominatimUrl).toBeDefined();
      const parsedNom = new URL(nominatimUrl!);
      expect(parsedNom.searchParams.get('viewbox')).toBe('13.38,52.53,13.45,52.49');
      expect(parsedNom.searchParams.get('bounded')).toBeNull();
      expect(results.map((r) => r.name)).toContain('Ystad Café');
    });

    it('filters out Photon fallback candidates outside active bbox when Overpass fails', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn((url: string) => {
          if (url.includes('overpass')) {
            return Promise.resolve({ ok: false, status: 503, statusText: 'Service Unavailable' });
          }

          if (url.includes('nominatim')) {
            return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
          }

          if (url.includes('photon')) {
            return Promise.resolve({
              ok: true,
              json: () =>
                Promise.resolve({
                  type: 'FeatureCollection',
                  features: [
                    {
                      type: 'Feature',
                      geometry: { type: 'Point', coordinates: [13.41, 52.51] },
                      properties: {
                        osm_type: 'N',
                        osm_id: 99807,
                        osm_key: 'amenity',
                        osm_value: 'bar',
                        name: 'Inside BBox Bar',
                        city: 'Berlin',
                      },
                    },
                    {
                      type: 'Feature',
                      geometry: { type: 'Point', coordinates: [13.6, 52.6] },
                      properties: {
                        osm_type: 'N',
                        osm_id: 99808,
                        osm_key: 'amenity',
                        osm_value: 'bar',
                        name: 'Outside BBox Bar',
                        city: 'Berlin',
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

      const results = await searchPlaces({
        q: 'bars',
        bbox: [52.49, 13.38, 52.53, 13.45],
      });

      expect(results.map((r) => r.name)).toEqual(['Inside BBox Bar']);
    });
  });

  describe('reverseGeocode', () => {
    it('returns formatted address and place name for valid coordinates', async () => {
      const mockResponse = {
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
              osm_key: 'tourism',
              osm_value: 'artwork',
            },
          },
        ],
      };

      vi.stubGlobal(
        'fetch',
        vi.fn(() =>
          Promise.resolve({
            ok: true,
            json: () => Promise.resolve(mockResponse),
          })
        )
      );

      const result = await reverseGeocode({ lat: 52.5163, lng: 13.3777 });
      expect(result).not.toBeNull();
      expect(result?.name).toBe('Quadriga mit Victoria');
      expect(result?.formatted_address).toBe('Platz des 18. März, 10117 Berlin, Deutschland');
      expect(result?.category).toBe('Ausflugsziel');
    });

    it('returns null when no features are found', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(() =>
          Promise.resolve({
            ok: true,
            json: () => Promise.resolve({ type: 'FeatureCollection', features: [] }),
          })
        )
      );

      const result = await reverseGeocode({ lat: 0, lng: 0 });
      expect(result).toBeNull();
    });

    it('returns null gracefully on network failure', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(() => Promise.reject(new Error('Network failure')))
      );

      const result = await reverseGeocode({ lat: 52.5, lng: 13.4 });
      expect(result).toBeNull();
    });

    it('falls back to Nominatim /reverse when Photon /reverse times out or returns 503', async () => {
      const fetchSpy = vi.fn((url: string) => {
        if (url.includes('nominatim.openstreetmap.org/reverse')) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                place_id: 144478055,
                lat: '53.8909732',
                lon: '11.4647549',
                category: 'building',
                type: 'residential',
                name: '',
                display_name: '1, Dankwartstraße, Altstadt, Wismar, Deutschland',
                address: {
                  house_number: '1',
                  road: 'Dankwartstraße',
                  suburb: 'Altstadt',
                  town: 'Wismar',
                  postcode: '23966',
                  country: 'Deutschland',
                },
              }),
          });
        }

        return Promise.resolve({ ok: false, status: 503, statusText: 'Service Unavailable' });
      });
      vi.stubGlobal('fetch', fetchSpy);

      const result = await reverseGeocode({ lat: 53.8909832, lng: 11.4647932 });
      expect(result).not.toBeNull();
      expect(result?.name).toBe('Dankwartstraße 1');
      expect(result?.formatted_address).toBe('Dankwartstraße 1, 23966 Wismar, Deutschland');
      expect(result?.city).toBe('Wismar');
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });

    it('preserves subpath prefix when deriving Nominatim /reverse URL from NOMINATIM_API_URL', async () => {
      const requestedUrls: string[] = [];
      const originalNomUrl = process.env.NOMINATIM_API_URL;
      process.env.NOMINATIM_API_URL = 'https://proxy.example/nominatim';

      vi.stubGlobal(
        'fetch',
        vi.fn((url: string) => {
          requestedUrls.push(url);

          if (url.includes('proxy.example')) {
            return Promise.resolve({
              ok: true,
              json: () =>
                Promise.resolve({
                  place_id: 1,
                  lat: '53.89',
                  lon: '11.46',
                  name: 'Wismar',
                  display_name: 'Wismar, Deutschland',
                }),
            });
          }

          return Promise.resolve({ ok: false, status: 503, statusText: 'Service Unavailable' });
        })
      );

      try {
        const result = await reverseGeocode({ lat: 53.89, lng: 11.46 });
        expect(result?.name).toBe('Wismar');
        expect(
          requestedUrls.some((u) => u.startsWith('https://proxy.example/nominatim/reverse'))
        ).toBe(true);
      } finally {
        if (originalNomUrl === undefined) {
          delete process.env.NOMINATIM_API_URL;
        } else {
          process.env.NOMINATIM_API_URL = originalNomUrl;
        }
      }
    });
  });
});
