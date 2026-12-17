import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cleanHappyCowTitle,
  cleanWheelmapTitle,
  detectPlaceLinkProvider,
  extractHappyCowMetadataFromHtml,
  fetchExternalPlacePreview,
  isExternalPlaceLinkUrl,
  isHappyCowUrl,
  isWheelmapUrl,
  parseHappyCowReviewSlug,
  parseWheelmapNodeUrl,
} from '../../src/utils/placeLink.js';
import * as placesModule from '../../src/utils/places.js';

describe('placeLink', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe('URL & provider detection', () => {
    it('detects HappyCow URLs across subdomains and schemeless inputs', () => {
      expect(isHappyCowUrl('https://www.happycow.net/reviews/vielsinn-wismar-341900')).toBe(true);
      expect(isHappyCowUrl('https://happycow.net/reviews/vielsinn-wismar-341900')).toBe(true);
      expect(isHappyCowUrl('https://m.happycow.net/reviews/vielsinn-wismar-341900')).toBe(true);
      expect(
        isHappyCowUrl('www.happycow.net/reviews/vielsinn-wismar-341900?utm_source=share')
      ).toBe(true);
      expect(
        isExternalPlaceLinkUrl('https://www.happycow.net/reviews/vielsinn-wismar-341900')
      ).toBe(true);
      expect(
        detectPlaceLinkProvider('https://www.happycow.net/reviews/vielsinn-wismar-341900')?.id
      ).toBe('happycow');
    });

    it('rejects non-portal, non-http(s) or empty URLs', () => {
      expect(isHappyCowUrl('https://www.booking.com/hotel/at/sacher.html')).toBe(false);
      expect(isHappyCowUrl('https://maps.google.com/?q=53.89,11.46')).toBe(false);
      expect(isHappyCowUrl('https://nothappycow.net/reviews/foo')).toBe(false);
      expect(isHappyCowUrl('ftp://www.happycow.net/reviews/vielsinn-wismar-341900')).toBe(false);
      expect(isExternalPlaceLinkUrl('')).toBe(false);
      expect(isExternalPlaceLinkUrl(null)).toBe(false);
      expect(isExternalPlaceLinkUrl(undefined)).toBe(false);
    });
  });

  describe('parseHappyCowReviewSlug', () => {
    it('extracts searchQuery, fallbackTitle, listingId and tokens from standard review URL', () => {
      expect(
        parseHappyCowReviewSlug('https://www.happycow.net/reviews/vielsinn-wismar-341900')
      ).toEqual({
        listingId: '341900',
        searchQuery: 'vielsinn wismar',
        fallbackTitle: 'Vielsinn Wismar',
        tokens: ['vielsinn', 'wismar'],
      });
    });

    it('handles localized review paths and trailing slashes', () => {
      expect(
        parseHappyCowReviewSlug('https://www.happycow.net/de/reviews/cafe-gruen-berlin-12345/')
      ).toEqual({
        listingId: '12345',
        searchQuery: 'cafe gruen berlin',
        fallbackTitle: 'Cafe Gruen Berlin',
        tokens: ['cafe', 'gruen', 'berlin'],
      });
    });

    it('handles slugs without numeric ID and rejects non-review paths', () => {
      expect(parseHappyCowReviewSlug('https://www.happycow.net/reviews/bistro-sonne')).toEqual({
        listingId: null,
        searchQuery: 'bistro sonne',
        fallbackTitle: 'Bistro Sonne',
        tokens: ['bistro', 'sonne'],
      });
      expect(parseHappyCowReviewSlug('https://www.happycow.net/reviews/341900')).toEqual({
        listingId: '341900',
        searchQuery: null,
        fallbackTitle: null,
        tokens: [],
      });
      expect(parseHappyCowReviewSlug('https://www.happycow.net/europe/germany/wismar/')).toBeNull();
    });
  });

  describe('cleanHappyCowTitle', () => {
    it('strips HappyCow suffixes and extracts city hints', () => {
      expect(cleanHappyCowTitle('VielSinn - Wismar, Germany - HappyCow')).toEqual({
        name: 'VielSinn',
        cityHint: 'Wismar',
      });
      expect(cleanHappyCowTitle('Green Spoon | HappyCow.net')).toEqual({
        name: 'Green Spoon',
        cityHint: null,
      });
      expect(
        cleanHappyCowTitle('Plant &amp; Bean - Vegan Restaurant in Berlin | HappyCow')
      ).toEqual({
        name: 'Plant & Bean',
        cityHint: null,
      });
    });
  });

  describe('extractHappyCowMetadataFromHtml', () => {
    it('extracts full restaurant details, coordinates, category and vegan attribute from JSON-LD', () => {
      const html = `
        <!DOCTYPE html>
        <html>
          <head>
            <title>VielSinn - Wismar, Germany | HappyCow</title>
            <meta property="og:description" content="100% vegan restaurant serving burgers and bowls." />
            <script type="application/ld+json">
              {
                "@context": "https://schema.org",
                "@type": "Restaurant",
                "name": "VielSinn",
                "image": [
                  "https://www.happycow.net/img/happycow-logo.png",
                  "https://cdn.happycow.net/photos/vielsinn-1.jpg"
                ],
                "address": {
                  "@type": "PostalAddress",
                  "streetAddress": "Schatterau 16",
                  "postalCode": "23966",
                  "addressLocality": "Wismar",
                  "addressCountry": "DE"
                },
                "geo": {
                  "@type": "GeoCoordinates",
                  "latitude": 53.8905474,
                  "longitude": 11.4681203
                },
                "telephone": "+49 3841 123456",
                "wheelchairAccessible": true
              }
            </script>
          </head>
        </html>
      `;

      const meta = extractHappyCowMetadataFromHtml(
        html,
        'https://www.happycow.net/reviews/vielsinn-wismar-341900'
      );

      expect(meta.name).toBe('VielSinn');
      expect(meta.category).toBe('Restaurant');
      expect(meta.imageUrl).toBe('https://cdn.happycow.net/photos/vielsinn-1.jpg');
      expect(meta.images).toEqual(['https://cdn.happycow.net/photos/vielsinn-1.jpg']);
      expect(meta.address).toBe('Schatterau 16, 23966 Wismar, DE');
      expect(meta.city).toBe('Wismar');
      expect(meta.lat).toBe(53.8905474);
      expect(meta.lng).toBe(11.4681203);
      expect(meta.contact).toBe('+49 3841 123456');
      expect(meta.attributes).toEqual(['vegan', 'wheelchair_accessible']);
    });

    it('maps CafeOrCoffeeShop, IceCreamShop, Bakery and LodgingBusiness to Reisotor categories', () => {
      const makeHtml = (schemaType: string, desc: string) => `
        <html>
          <head>
            <meta property="og:description" content="${desc}" />
            <script type="application/ld+json">
              { "@type": "${schemaType}", "name": "Test Spot" }
            </script>
          </head>
        </html>
      `;

      expect(
        extractHappyCowMetadataFromHtml(
          makeHtml('CafeOrCoffeeShop', 'Vegetarian cafe with oat milk'),
          'https://www.happycow.net/reviews/test-1'
        )
      ).toMatchObject({ category: 'Café', attributes: ['vegetarian'] });

      expect(
        extractHappyCowMetadataFromHtml(
          makeHtml('IceCreamShop', 'Gelato with veg-options'),
          'https://www.happycow.net/reviews/test-2'
        )
      ).toMatchObject({ category: 'Eiscafé', attributes: ['veg_options'] });

      expect(
        extractHappyCowMetadataFromHtml(
          makeHtml('Bakery', 'Vegan bakery'),
          'https://www.happycow.net/reviews/test-3'
        )
      ).toMatchObject({ category: 'Bäckerei', attributes: ['vegan'] });

      expect(
        extractHappyCowMetadataFromHtml(
          makeHtml('LodgingBusiness', 'Vegan B&B'),
          'https://www.happycow.net/reviews/test-4'
        )
      ).toMatchObject({ category: 'Unterkunft', attributes: ['vegan'] });
    });

    it('falls back to OpenGraph and standard HTML coordinates when JSON-LD is absent', () => {
      const html = `
        <html>
          <head>
            <meta property="og:title" content="Green Bowl - Hamburg, Germany | HappyCow" />
            <meta property="og:image" content="https://cdn.happycow.net/photos/green-bowl.jpg" />
            <meta property="place:location:latitude" content="53.5511" />
            <meta property="place:location:longitude" content="9.9937" />
          </head>
        </html>
      `;

      const meta = extractHappyCowMetadataFromHtml(
        html,
        'https://www.happycow.net/reviews/green-bowl-hamburg-999'
      );

      expect(meta.name).toBe('Green Bowl');
      expect(meta.city).toBe('Hamburg');
      expect(meta.imageUrl).toBe('https://cdn.happycow.net/photos/green-bowl.jpg');
      expect(meta.lat).toBe(53.5511);
      expect(meta.lng).toBe(9.9937);
    });

    it('detects accented categories (Café, Eiscafé) and returns null when no category hint matches', () => {
      const makeOgHtml = (title: string, desc: string) => `
        <html>
          <head>
            <meta property="og:title" content="${title}" />
            <meta property="og:description" content="${desc}" />
          </head>
        </html>
      `;

      expect(
        extractHappyCowMetadataFromHtml(
          makeOgHtml('Bohne - Berlin, Germany | HappyCow', 'Veganes Café in Berlin'),
          'https://www.happycow.net/reviews/bohne-1'
        ).category
      ).toBe('Café');

      expect(
        extractHappyCowMetadataFromHtml(
          makeOgHtml('Eiszeit - Hamburg, Germany | HappyCow', 'Veganes Eiscafé in Hamburg'),
          'https://www.happycow.net/reviews/eiszeit-2'
        ).category
      ).toBe('Eiscafé');

      expect(
        extractHappyCowMetadataFromHtml(
          makeOgHtml('VielSinn - Wismar, Germany | HappyCow', '100% vegan'),
          'https://www.happycow.net/reviews/vielsinn-3'
        ).category
      ).toBeNull();
    });
  });

  describe('fetchExternalPlacePreview', () => {
    it('extracts metadata from regular HTML and strips tracking params from sourceUrl', async () => {
      const mockHtml = `
        <html>
          <head>
            <script type="application/ld+json">
              {
                "@type": "Restaurant",
                "name": "VielSinn",
                "address": {
                  "@type": "PostalAddress",
                  "streetAddress": "Schatterau 16",
                  "postalCode": "23966",
                  "addressLocality": "Wismar"
                },
                "geo": { "@type": "GeoCoordinates", "latitude": 53.8905, "longitude": 11.4681 }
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
          text: () => Promise.resolve(mockHtml),
        })
      );

      const preview = await fetchExternalPlacePreview(
        'https://www.happycow.net/reviews/vielsinn-wismar-341900?utm_source=app&fbclid=123'
      );

      expect(preview).toMatchObject({
        provider: 'happycow',
        providerLabel: 'HappyCow',
        name: 'VielSinn',
        category: 'Restaurant',
        address: 'Schatterau 16, 23966 Wismar',
        city: 'Wismar',
        lat: 53.8905,
        lng: 11.4681,
        sourceUrl: 'https://www.happycow.net/reviews/vielsinn-wismar-341900',
      });
    });

    it('falls back cleanly to slug + searchPlaces when Incapsula WAF challenge is returned', async () => {
      const incapsulaHtml = `
        <html>
          <head>
            <META NAME="robots" CONTENT="noindex,nofollow">
            <script src="/_Incapsula_Resource?SWJIYLWA=5074a744"></script>
          </head>
          <body></body>
        </html>
      `;

      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
          status: 200,
          url: 'https://www.happycow.net/reviews/vielsinn-wismar-341900',
          headers: new Headers(),
          text: () => Promise.resolve(incapsulaHtml),
        })
      );

      const searchSpy = vi.spyOn(placesModule, 'searchPlaces').mockResolvedValue([
        {
          name: 'Wismar',
          formatted_address: 'Wismar, Mecklenburg-Vorpommern, Deutschland',
          address: 'Wismar',
          lat: 53.892,
          lng: 11.465,
          osmKey: 'place',
          osmValue: 'town',
        },
        {
          name: 'VielSinn Gaststube',
          formatted_address: 'Schatterau 16, 23966 Wismar, Deutschland',
          address: 'Schatterau 16, 23966 Wismar, Deutschland',
          lat: 53.8905474,
          lng: 11.4681203,
          category: 'Restaurant',
          osmKey: 'amenity',
          osmValue: 'restaurant',
          city: 'Wismar',
        },
      ]);

      const preview = await fetchExternalPlacePreview(
        'https://www.happycow.net/reviews/vielsinn-wismar-341900'
      );

      expect(searchSpy).toHaveBeenCalledWith({ q: 'vielsinn wismar', limit: 5 });
      expect(preview).toMatchObject({
        provider: 'happycow',
        providerLabel: 'HappyCow',
        name: 'VielSinn Gaststube',
        category: 'Restaurant',
        address: 'Schatterau 16, 23966 Wismar, Deutschland',
        city: 'Wismar',
        lat: 53.8905474,
        lng: 11.4681203,
        attributes: ['veg_options'],
        sourceUrl: 'https://www.happycow.net/reviews/vielsinn-wismar-341900',
      });
    });

    it('ignores city-only geocoding results and uses title-cased slug fallback without wrong pin', async () => {
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network error')));
      vi.spyOn(placesModule, 'searchPlaces').mockResolvedValue([
        {
          name: 'Wismar',
          formatted_address: 'Wismar, Deutschland',
          address: 'Wismar',
          lat: 53.892,
          lng: 11.465,
          osmKey: 'place',
          osmValue: 'town',
        },
      ]);

      const preview = await fetchExternalPlacePreview(
        'https://www.happycow.net/reviews/unknown-bistro-wismar-999999'
      );

      expect(preview).toMatchObject({
        provider: 'happycow',
        name: 'Unknown Bistro Wismar',
        lat: null,
        lng: null,
      });
    });

    it('falls back to slug + searchPlaces when server returns HTTP 403 without known WAF markers', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
          status: 403,
          url: 'https://www.happycow.net/reviews/vielsinn-wismar-341900',
          headers: new Headers(),
          text: () => Promise.resolve('<html><head><title>403 Forbidden</title></head></html>'),
        })
      );

      vi.spyOn(placesModule, 'searchPlaces').mockResolvedValue([
        {
          name: 'VielSinn Gaststube',
          formatted_address: 'Schatterau 16, 23966 Wismar, Deutschland',
          address: 'Schatterau 16, 23966 Wismar, Deutschland',
          lat: 53.8905474,
          lng: 11.4681203,
          category: 'Café',
          osmKey: 'amenity',
          osmValue: 'cafe',
          city: 'Wismar',
        },
      ]);

      const preview = await fetchExternalPlacePreview(
        'https://www.happycow.net/reviews/vielsinn-wismar-341900'
      );

      expect(preview).toMatchObject({
        provider: 'happycow',
        name: 'VielSinn Gaststube',
        category: 'Café',
        lat: 53.8905474,
        lng: 11.4681203,
      });
    });

    it('rejects city-only venue matches and 3-char prefix false positives in geocode fallback', async () => {
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network error')));
      vi.spyOn(placesModule, 'searchPlaces').mockResolvedValue([
        {
          name: 'Wismarer Fischhaus',
          formatted_address: 'Am Hafen 1, 23966 Wismar, Deutschland',
          address: 'Am Hafen 1, 23966 Wismar, Deutschland',
          lat: 53.895,
          lng: 11.462,
          osmKey: 'amenity',
          osmValue: 'restaurant',
          city: 'Wismar',
        },
        {
          name: "Greta's Steakhouse",
          formatted_address: 'Friedrichstr. 1, Berlin, Deutschland',
          address: 'Friedrichstr. 1, Berlin, Deutschland',
          lat: 52.52,
          lng: 13.4,
          osmKey: 'amenity',
          osmValue: 'restaurant',
          city: 'Berlin',
        },
      ]);

      const preview = await fetchExternalPlacePreview(
        'https://www.happycow.net/reviews/green-leaf-berlin-12345'
      );

      expect(preview).toMatchObject({
        provider: 'happycow',
        name: 'Green Leaf Berlin',
        lat: null,
        lng: null,
      });
    });

    it('rejects unsafe local or private URLs (SSRF protection)', async () => {
      await expect(
        fetchExternalPlacePreview('http://localhost/reviews/vielsinn-wismar-341900')
      ).resolves.toBeNull();
      await expect(
        fetchExternalPlacePreview('http://127.0.0.1/reviews/vielsinn-wismar-341900')
      ).resolves.toBeNull();
    });
  });

  describe('Wheelmap provider (#977)', () => {
    it('detects Wheelmap URLs and parses positive (node) and negative (way) IDs', () => {
      expect(isWheelmapUrl('https://wheelmap.org/nodes/123456')).toBe(true);
      expect(isWheelmapUrl('https://www.wheelmap.org/de/nodes/-987654')).toBe(true);
      expect(isWheelmapUrl('https://notwheelmap.org/nodes/123')).toBe(false);
      expect(isExternalPlaceLinkUrl('https://wheelmap.org/nodes/123456')).toBe(true);
      expect(detectPlaceLinkProvider('https://wheelmap.org/nodes/123456')?.id).toBe('wheelmap');

      expect(parseWheelmapNodeUrl('https://wheelmap.org/nodes/123456')).toEqual({
        osmType: 'N',
        osmId: '123456',
        rawNodeId: '123456',
      });
      expect(parseWheelmapNodeUrl('https://www.wheelmap.org/de/nodes/-987654/')).toEqual({
        osmType: 'W',
        osmId: '987654',
        rawNodeId: '-987654',
      });
      expect(parseWheelmapNodeUrl('https://wheelmap.org/de_DE/nodes/123456')).toEqual({
        osmType: 'N',
        osmId: '123456',
        rawNodeId: '123456',
      });
      expect(parseWheelmapNodeUrl('https://wheelmap.org/en_US/nodes/-654321')).toEqual({
        osmType: 'W',
        osmId: '654321',
        rawNodeId: '-654321',
      });
      expect(parseWheelmapNodeUrl('https://wheelmap.org/en-us/nodes/0')).toBeNull();
      expect(parseWheelmapNodeUrl('https://wheelmap.org/search?q=berlin')).toBeNull();

      expect(cleanWheelmapTitle('Café Barrierefrei | Wheelmap.org')).toEqual({
        name: 'Café Barrierefrei',
        cityHint: null,
      });
      expect(cleanWheelmapTitle('Wheelmap')).toEqual({
        name: '',
        cityHint: null,
      });
    });

    it('resolves Wheelmap node URL via Nominatim lookup with wheelchair_accessible and vegan tags', async () => {
      const fetchMock = vi.fn((input: string | URL) => {
        const urlStr = String(input);

        if (urlStr.includes('nominatim.openstreetmap.org/lookup')) {
          expect(urlStr).toContain('osm_ids=N123456');
          expect(urlStr).toContain('extratags=1');
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve([
                {
                  lat: '52.5208',
                  lon: '13.4094',
                  category: 'amenity',
                  type: 'cafe',
                  name: 'Café Zugänglich',
                  display_name: 'Café Zugänglich, Torstraße 5, 10119 Berlin, Deutschland',
                  address: {
                    road: 'Torstraße',
                    house_number: '5',
                    postcode: '10119',
                    city: 'Berlin',
                    country: 'Deutschland',
                  },
                  extratags: {
                    wheelchair: 'yes',
                    'diet:vegan': 'only',
                    phone: '+49 30 555123',
                  },
                },
              ]),
          });
        }

        return Promise.reject(new Error(`Unexpected fetch: ${urlStr}`));
      });

      vi.stubGlobal('fetch', fetchMock);

      const preview = await fetchExternalPlacePreview(
        'https://wheelmap.org/de/nodes/123456?utm_source=share'
      );

      expect(preview).toMatchObject({
        provider: 'wheelmap',
        providerLabel: 'Wheelmap',
        name: 'Café Zugänglich',
        category: 'Café',
        address: 'Torstraße 5, 10119 Berlin, Deutschland',
        city: 'Berlin',
        lat: 52.5208,
        lng: 13.4094,
        contact: '+49 30 555123',
        sourceUrl: 'https://wheelmap.org/de/nodes/123456',
        attributes: ['wheelchair_accessible', 'vegan'],
      });
    });

    it('falls back to Overpass for negative Wheelmap way IDs and maps wheelchair=limited', async () => {
      const fetchMock = vi.fn((input: string | URL) => {
        const urlStr = String(input);

        if (urlStr.includes('nominatim.openstreetmap.org/lookup')) {
          expect(urlStr).toContain('osm_ids=W987654');
          return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
        }

        if (urlStr.includes('overpass-api.de')) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                elements: [
                  {
                    type: 'way',
                    id: 987654,
                    center: { lat: 48.2082, lon: 16.3738 },
                    tags: {
                      name: 'Museum Altstadt',
                      tourism: 'museum',
                      wheelchair: 'limited',
                      'addr:street': 'Ringstraße',
                      'addr:housenumber': '1',
                      'addr:city': 'Wien',
                    },
                  },
                ],
              }),
          });
        }

        return Promise.resolve({ ok: false, status: 404, text: () => Promise.resolve('') });
      });

      vi.stubGlobal('fetch', fetchMock);

      const preview = await fetchExternalPlacePreview('https://www.wheelmap.org/de/nodes/-987654');

      expect(preview).toMatchObject({
        provider: 'wheelmap',
        providerLabel: 'Wheelmap',
        name: 'Museum Altstadt',
        category: 'Museum',
        city: 'Wien',
        lat: 48.2082,
        lng: 16.3738,
        attributes: ['wheelchair_limited'],
      });
    });

    it('falls back to Wheelmap HTML metadata when OSM lookups return nothing', async () => {
      const mockHtml = `
        <html>
          <head>
            <title>Bistro Rampe | Wheelmap.org</title>
            <meta property="og:description" content="Teilweise barrierefrei in Hamburg." />
            <meta property="place:location:latitude" content="53.5511" />
            <meta property="place:location:longitude" content="9.9937" />
          </head>
        </html>
      `;

      const fetchMock = vi.fn((input: string | URL) => {
        const urlStr = String(input);

        if (urlStr.includes('nominatim') || urlStr.includes('overpass')) {
          return Promise.resolve({ ok: false, status: 503 });
        }

        return Promise.resolve({
          status: 200,
          url: 'https://wheelmap.org/nodes/77777',
          headers: new Headers(),
          text: () => Promise.resolve(mockHtml),
        });
      });

      vi.stubGlobal('fetch', fetchMock);

      const preview = await fetchExternalPlacePreview('https://wheelmap.org/nodes/77777');

      expect(preview).toMatchObject({
        provider: 'wheelmap',
        providerLabel: 'Wheelmap',
        name: 'Bistro Rampe',
        lat: 53.5511,
        lng: 9.9937,
        attributes: ['wheelchair_limited'],
      });
    });

    it('does not misclassify negated accessibility statements in Wheelmap and HappyCow HTML fallbacks', async () => {
      const negatedWheelmapHtml = `
        <html>
          <head>
            <title>Kellerbar | Wheelmap.org</title>
            <meta property="og:description" content="Not wheelchair accessible. Nicht rollstuhlgerecht, kein barrierefreier Zugang." />
          </head>
        </html>
      `;

      vi.stubGlobal(
        'fetch',
        vi.fn((input: string | URL) => {
          const urlStr = String(input);

          if (urlStr.includes('nominatim') || urlStr.includes('overpass')) {
            return Promise.resolve({ ok: false, status: 503 });
          }

          return Promise.resolve({
            status: 200,
            url: 'https://wheelmap.org/nodes/88888',
            headers: new Headers(),
            text: () => Promise.resolve(negatedWheelmapHtml),
          });
        })
      );

      const wheelmapPreview = await fetchExternalPlacePreview('https://wheelmap.org/nodes/88888');
      expect(wheelmapPreview?.attributes).toEqual([]);

      const negatedHappyCowHtml = `
        <html>
          <head>
            <title>Green Stairs | HappyCow</title>
            <meta property="og:description" content="Vegan bistro, not wheelchair accessible." />
          </head>
        </html>
      `;
      const happyCowMeta = extractHappyCowMetadataFromHtml(
        negatedHappyCowHtml,
        'https://www.happycow.net/reviews/green-stairs-123'
      );
      expect(happyCowMeta.attributes).toEqual(['vegan']);
    });
  });
});
