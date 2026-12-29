import { getEffectiveSetting } from '../instanceSettings.js';
import {
  resetOverpassCooldown,
  searchOsmTaggedPlaces,
  type SpotVeganStatus,
  type SpotWheelchairStatus,
  type VeganFilterMode,
  type WheelchairFilterMode,
} from './osmTaggedPlaces.js';
import { detectVeganIntent } from './veganPlaces.js';
import { detectWheelchairIntent } from './wheelchairPlaces.js';

export {
  resetOverpassCooldown,
  type SpotVeganStatus,
  type SpotWheelchairStatus,
  type VeganFilterMode,
  type WheelchairFilterMode,
};

export interface PhotonFeatureProperties {
  osm_type?: string;
  osm_id?: number;
  osm_key?: string;
  osm_value?: string;
  type?: string;
  name?: string;
  street?: string;
  housenumber?: string;
  postcode?: string;
  city?: string;
  district?: string;
  locality?: string;
  state?: string;
  country?: string;
  countrycode?: string;
}

export interface PhotonFeature {
  type: string;
  geometry: {
    type: string;
    coordinates: [number, number]; // [lon, lat]
  };
  properties: PhotonFeatureProperties;
}

export interface PhotonResponse {
  type: string;
  features?: PhotonFeature[];
}

export interface PlaceSearchResult {
  id?: string;
  name: string;
  formatted_address: string;
  address: string;
  lat: number;
  lng: number;
  category?: string;
  osmKey?: string;
  osmValue?: string;
  osmType?: string;
  city?: string;
  country?: string;
  countryCode?: string;
  postcode?: string;
  vegan?: SpotVeganStatus;
  wheelchair?: SpotWheelchairStatus;
}

export type BoundingBox = [number, number, number, number];

export interface NormalizedSearchBounds {
  bbox?: BoundingBox;
  lat?: number;
  lng?: number;
}

export interface SearchPlacesOptions {
  q: string;
  lat?: number;
  lng?: number;
  bbox?: BoundingBox;
  limit?: number;
  offset?: number;
  lang?: string;
  vegan?: boolean | VeganFilterMode;
  wheelchair?: boolean | WheelchairFilterMode;
  onPhotonFallback?: (reason: string) => void;
}

export interface PlaceSearchOutcome {
  results: PlaceSearchResult[];
  error?: string;
  degraded?: boolean;
}

function buildOsmValueMap(
  groups: ReadonlyArray<readonly [readonly string[], string]>
): Map<string, string> {
  const map = new Map<string, string>();

  for (const [values, category] of groups) {
    for (const value of values) {
      map.set(value, category);
    }
  }

  return map;
}

interface OsmCategoryRule {
  values: Map<string, string>;
  fallback?: string;
}

const OSM_CATEGORY_RULES = new Map<string, OsmCategoryRule>([
  [
    'tourism',
    {
      values: buildOsmValueMap([
        [['hotel', 'motel', 'hostel', 'guest_house', 'chalet', 'apartment'], 'Unterkunft'],
        [['camp_site', 'caravan_site'], 'Campingplatz'],
        [['museum'], 'Museum'],
        [['viewpoint'], 'Aussichtspunkt'],
        [['zoo', 'theme_park'], 'Zoo & Tierpark'],
        [['attraction'], 'Sehenswürdigkeit'],
      ]),
      fallback: 'Ausflugsziel',
    },
  ],
  [
    'office',
    {
      values: buildOsmValueMap([
        [['advertising', 'graphic_design', 'it', 'web_design', 'media', 'marketing'], 'Agentur'],
      ]),
      fallback: 'Unternehmen',
    },
  ],
  [
    'healthcare',
    {
      values: buildOsmValueMap([[['hospital', 'clinic'], 'Krankenhaus & Klinik']]),
      fallback: 'Gesundheit',
    },
  ],
  [
    'amenity',
    {
      values: buildOsmValueMap([
        [['restaurant', 'fast_food', 'food_court'], 'Restaurant'],
        [['cafe'], 'Café'],
        [['ice_cream'], 'Eiscafé'],
        [['nightclub'], 'Club'],
        [['bar'], 'Bar'],
        [['pub', 'biergarten'], 'Kneipe'],
        [['cinema'], 'Kino'],
        [['library'], 'Bibliothek & Buchhandlung'],
        [['hospital'], 'Krankenhaus & Klinik'],
        [['pharmacy'], 'Apotheke'],
        [['dentist', 'doctors', 'clinic'], 'Gesundheit'],
        [['fuel', 'charging_station'], 'Tankstelle'],
        [['bank', 'atm'], 'Geldautomat & Bank'],
        [['place_of_worship'], 'Kirche & Tempel'],
        [['theatre', 'arts_centre'], 'Theater & Bühne'],
        [['parking', 'parking_space', 'parking_entrance'], 'Parkplatz'],
        [['bus_station'], 'Busbahnhof'],
      ]),
    },
  ],
  [
    'craft',
    {
      values: buildOsmValueMap([[['brewery'], 'Kneipe']]),
    },
  ],
  [
    'historic',
    {
      values: buildOsmValueMap([
        [
          ['castle', 'monument', 'memorial', 'ruins', 'archaeological_site', 'city_gate'],
          'Sehenswürdigkeit',
        ],
        [['church'], 'Kirche & Tempel'],
      ]),
      fallback: 'Sehenswürdigkeit',
    },
  ],
  [
    'leisure',
    {
      values: buildOsmValueMap([
        [['park', 'garden'], 'Park & Garten'],
        [['playground'], 'Spielplatz'],
        [['sports_centre', 'pitch', 'fitness_centre', 'stadium'], 'Sport & Fitness'],
        [['nature_reserve'], 'Natur'],
        [['beach_resort'], 'Strand'],
        [['water_park', 'miniature_golf'], 'Aktivität'],
        [['spa', 'sauna'], 'Wellness & Therme'],
      ]),
    },
  ],
  [
    'shop',
    {
      values: buildOsmValueMap([
        [['supermarket', 'convenience', 'grocery'], 'Supermarkt'],
        [['bakery', 'pastry'], 'Bäckerei'],
        [['books', 'bookstore'], 'Bibliothek & Buchhandlung'],
      ]),
      fallback: 'Shop',
    },
  ],
  [
    'natural',
    {
      values: buildOsmValueMap([
        [['beach'], 'Strand'],
        [['peak', 'volcano', 'cliff'], 'Aussichtspunkt'],
        [['wood', 'tree', 'scrub', 'water'], 'Natur'],
      ]),
    },
  ],
  [
    'aeroway',
    {
      values: buildOsmValueMap([[['aerodrome', 'terminal', 'gate'], 'Flughafen']]),
    },
  ],
  [
    'railway',
    {
      values: buildOsmValueMap([[['station', 'halt', 'subway_entrance'], 'Bahnhof']]),
    },
  ],
  [
    'highway',
    {
      values: buildOsmValueMap([[['bus_stop'], 'Busbahnhof']]),
    },
  ],
  [
    'place',
    {
      values: buildOsmValueMap([[['city', 'town', 'village', 'hamlet', 'island'], 'Ausflugsziel']]),
    },
  ],
]);

export function mapOsmToCategory(osmKey?: string, osmValue?: string): string {
  if (!osmKey || !osmValue) {
    return '';
  }

  const rule = OSM_CATEGORY_RULES.get(osmKey);

  if (!rule) {
    return '';
  }

  return rule.values.get(osmValue) ?? rule.fallback ?? '';
}

export function formatAddress(props: PhotonFeatureProperties): string {
  const streetLine = [props.street, props.housenumber].filter(Boolean).join(' ');
  const cityLine = [props.postcode, props.city || props.district || props.locality]
    .filter(Boolean)
    .join(' ');
  const parts: string[] = [];

  if (streetLine) {
    parts.push(streetLine);
  }

  if (cityLine) {
    parts.push(cityLine);
  }

  if (props.country && !cityLine.includes(props.country)) {
    parts.push(props.country);
  }

  return parts.join(', ');
}

export function derivePlaceName(props: PhotonFeatureProperties): string {
  if (props.name?.trim()) {
    return props.name.trim();
  }

  const streetLine = [props.street, props.housenumber].filter(Boolean).join(' ');

  if (streetLine) {
    return streetLine;
  }

  return (
    props.city ||
    props.district ||
    props.locality ||
    props.state ||
    props.country ||
    'Unbekannter Ort'
  );
}

interface CacheEntry {
  expiresAt: number;
  data: PlaceSearchResult[];
}

const CACHE_TTL_MS = 60 * 60 * 1000; // 1 Stunde
const MAX_CACHE_ENTRIES = 500;
const placesCache = new Map<string, CacheEntry>();

export interface BuildCacheKeyOptions {
  lat?: number;
  lng?: number;
  bbox?: BoundingBox;
  limit?: number;
  lang?: string;
  vegan?: boolean | VeganFilterMode;
  wheelchair?: boolean | WheelchairFilterMode;
}

const PHOTON_TIMEOUT_MS = 5000;
const PHOTON_COOLDOWN_MS = 2 * 60 * 1000;
const NOMINATIM_TIMEOUT_MS = 4000;
const DEFAULT_SEARCH_LIMIT = 5;
export const MAX_SEARCH_LIMIT = 20;
const MAX_FETCH_LIMIT = 30;
const MAX_BBOX_SPAN_KM = 50;
const BBOX_COORD_COUNT = 4;
const EARTH_RADIUS_KM = 6371;
const DEG_TO_RAD = Math.PI / 180;
const KM_PER_DEGREE_LAT = (Math.PI * EARTH_RADIUS_KM) / 180;
const MIN_BBOX_COS_LAT = 0.1;
const DUPLICATE_COORD_EPSILON_DEG = 0.0005;
const REVERSE_CACHE_KEY_PRECISION = 4;
const HTTP_STATUS_FORBIDDEN = 403;
const HTTP_STATUS_TOO_MANY_REQUESTS = 429;
const HTTP_STATUS_SERVER_ERROR = 500;
const NOMINATIM_VIEWBOX_DELTA_DEG = 0.5;
const MAX_LATITUDE = 90;
const MAX_LONGITUDE = 180;
const PHOTON_USER_AGENT = 'Reisotor/1.0 (https://github.com/dmstern/reisotor)';
const NOMINATIM_USER_AGENT = 'Reisotor/1.3 (https://github.com/dmstern/reisotor)';

let photonCooldownUntil = 0;
let photonCooldownUrl = '';

function isPhotonInCooldown(baseUrl: string): boolean {
  return photonCooldownUrl === baseUrl && Date.now() < photonCooldownUntil;
}

function markPhotonUnavailable(baseUrl: string): void {
  photonCooldownUrl = baseUrl;
  photonCooldownUntil = Date.now() + PHOTON_COOLDOWN_MS;
}

function shouldTripPhotonCooldown(status?: number): boolean {
  if (status === undefined) {
    return true;
  }

  return (
    status >= HTTP_STATUS_SERVER_ERROR ||
    status === HTTP_STATUS_TOO_MANY_REQUESTS ||
    status === HTTP_STATUS_FORBIDDEN
  );
}

export function resetPhotonCooldown(): void {
  photonCooldownUntil = 0;
  photonCooldownUrl = '';
}

export function normalizeSearchBounds(options: {
  lat?: number;
  lng?: number;
  bbox?: BoundingBox;
}): NormalizedSearchBounds {
  let lat =
    options.lat != null && Number.isFinite(options.lat) && Math.abs(options.lat) <= MAX_LATITUDE
      ? options.lat
      : undefined;
  let lng =
    options.lng != null && Number.isFinite(options.lng) && Math.abs(options.lng) <= MAX_LONGITUDE
      ? options.lng
      : undefined;
  let bbox: BoundingBox | undefined;

  if (Array.isArray(options.bbox) && options.bbox.length === BBOX_COORD_COUNT) {
    const [south, west, north, east] = options.bbox;
    const allFinite = options.bbox.every((coord) => Number.isFinite(coord));
    const validOrder =
      allFinite &&
      south >= -MAX_LATITUDE &&
      north <= MAX_LATITUDE &&
      south < north &&
      west >= -MAX_LONGITUDE &&
      east <= MAX_LONGITUDE &&
      west < east;

    if (validOrder) {
      const centerLat = (south + north) / 2;
      const centerLng = (west + east) / 2;
      const latSpanKm = (north - south) * KM_PER_DEGREE_LAT;
      const widestAbsLat =
        south <= 0 && north >= 0 ? 0 : Math.min(Math.abs(south), Math.abs(north));
      const lngSpanKm =
        (east - west) *
        KM_PER_DEGREE_LAT *
        Math.max(Math.cos(widestAbsLat * DEG_TO_RAD), MIN_BBOX_COS_LAT);

      if (latSpanKm <= MAX_BBOX_SPAN_KM && lngSpanKm <= MAX_BBOX_SPAN_KM) {
        bbox = [south, west, north, east];
        lat = centerLat;
        lng = centerLng;
      } else if (lat === undefined || lng === undefined) {
        lat = centerLat;
        lng = centerLng;
      }
    }
  }

  return { bbox, lat, lng };
}

export function buildCacheKey(query: string, options?: BuildCacheKeyOptions): string {
  const COORD_KEY_PRECISION = 3;
  const { lat, lng, bbox, limit = 5, lang = 'de', vegan, wheelchair } = options ?? {};
  const latStr = lat != null && Number.isFinite(lat) ? lat.toFixed(COORD_KEY_PRECISION) : '';
  const lngStr = lng != null && Number.isFinite(lng) ? lng.toFixed(COORD_KEY_PRECISION) : '';
  let key = `${query.trim().toLowerCase()}|${latStr}|${lngStr}|${limit}|${lang}`;

  if (
    Array.isArray(bbox) &&
    bbox.length === BBOX_COORD_COUNT &&
    bbox.every((coord) => Number.isFinite(coord))
  ) {
    key += `|bbox:${bbox.map((coord) => coord.toFixed(COORD_KEY_PRECISION)).join(',')}`;
  }

  if (vegan === 'only') {
    key += '|vegan:only';
  } else if (vegan === 'yes' || vegan === true) {
    key += '|vegan:yes';
  }

  if (wheelchair === 'limited') {
    key += '|wheelchair:limited';
  } else if (wheelchair === 'yes' || wheelchair === true) {
    key += '|wheelchair:yes';
  }

  return key;
}

export function getCachedPlaces(key: string): PlaceSearchResult[] | null {
  const entry = placesCache.get(key);

  if (!entry) {
    return null;
  }

  if (Date.now() > entry.expiresAt) {
    placesCache.delete(key);
    return null;
  }

  // LRU Refresh: Löschen und wieder ans Ende einfügen
  placesCache.delete(key);
  placesCache.set(key, entry);
  return entry.data;
}

export function setCachedPlaces(key: string, data: PlaceSearchResult[]): void {
  if (placesCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = placesCache.keys().next().value;

    if (oldestKey !== undefined) {
      placesCache.delete(oldestKey);
    }
  }

  placesCache.set(key, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    data,
  });
}

export function clearPlacesCache(): void {
  placesCache.clear();
  resetPhotonCooldown();
  resetOverpassCooldown();
}

export const _clearPlacesCache = clearPlacesCache;

export function getPlacesCacheSize(): number {
  return placesCache.size;
}

export interface ParsedCategory {
  keyword: string;
  label: string;
  tags: Array<{ key: string; value?: string }>;
}

export interface ParsedLocationQuery {
  raw: string;
  cleaned: string;
  category?: ParsedCategory;
  strippedQuery: string;
  cleanedTerms: string[];
  wantsStreet: boolean;
}

const CATEGORY_KEYWORDS: Record<
  string,
  { label: string; tags: Array<{ key: string; value?: string }> }
> = {
  // Clubs
  club: {
    tags: [
      { key: 'amenity', value: 'nightclub' },
      { key: 'amenity', value: 'bar' },
    ],
    label: 'Club',
  },
  clubs: {
    tags: [
      { key: 'amenity', value: 'nightclub' },
      { key: 'amenity', value: 'bar' },
    ],
    label: 'Club',
  },
  nachtclub: { tags: [{ key: 'amenity', value: 'nightclub' }], label: 'Club' },
  nightclub: { tags: [{ key: 'amenity', value: 'nightclub' }], label: 'Club' },
  disco: { tags: [{ key: 'amenity', value: 'nightclub' }], label: 'Club' },
  diskothek: { tags: [{ key: 'amenity', value: 'nightclub' }], label: 'Club' },
  discotheque: { tags: [{ key: 'amenity', value: 'nightclub' }], label: 'Club' },
  nachtleben: {
    tags: [
      { key: 'amenity', value: 'nightclub' },
      { key: 'amenity', value: 'bar' },
      { key: 'amenity', value: 'pub' },
    ],
    label: 'Nachtleben',
  },
  nightlife: {
    tags: [
      { key: 'amenity', value: 'nightclub' },
      { key: 'amenity', value: 'bar' },
      { key: 'amenity', value: 'pub' },
    ],
    label: 'Nachtleben',
  },

  // Bars
  bar: {
    tags: [
      { key: 'amenity', value: 'bar' },
      { key: 'amenity', value: 'pub' },
    ],
    label: 'Bar',
  },
  bars: {
    tags: [
      { key: 'amenity', value: 'bar' },
      { key: 'amenity', value: 'pub' },
    ],
    label: 'Bar',
  },
  cocktailbar: { tags: [{ key: 'amenity', value: 'bar' }], label: 'Bar' },
  lounge: { tags: [{ key: 'amenity', value: 'bar' }], label: 'Bar' },

  // Kneipen & Pubs
  kneipe: {
    tags: [
      { key: 'amenity', value: 'pub' },
      { key: 'amenity', value: 'bar' },
      { key: 'amenity', value: 'biergarten' },
    ],
    label: 'Kneipe',
  },
  kneipen: {
    tags: [
      { key: 'amenity', value: 'pub' },
      { key: 'amenity', value: 'bar' },
      { key: 'amenity', value: 'biergarten' },
    ],
    label: 'Kneipe',
  },
  pub: {
    tags: [
      { key: 'amenity', value: 'pub' },
      { key: 'amenity', value: 'bar' },
    ],
    label: 'Kneipe',
  },
  pubs: {
    tags: [
      { key: 'amenity', value: 'pub' },
      { key: 'amenity', value: 'bar' },
    ],
    label: 'Kneipe',
  },
  biergarten: {
    tags: [
      { key: 'amenity', value: 'biergarten' },
      { key: 'amenity', value: 'pub' },
    ],
    label: 'Kneipe',
  },
  brauhaus: {
    tags: [
      { key: 'amenity', value: 'pub' },
      { key: 'craft', value: 'brewery' },
    ],
    label: 'Kneipe',
  },

  // Agencies
  agentur: {
    tags: [{ key: 'office', value: 'company' }, { key: 'office', value: 'it' }, { key: 'office' }],
    label: 'Agentur',
  },
  agency: { tags: [{ key: 'office', value: 'company' }, { key: 'office' }], label: 'Agentur' },
  digitalagentur: {
    tags: [
      { key: 'office', value: 'company' },
      { key: 'office', value: 'it' },
    ],
    label: 'Agentur',
  },
  werbeagentur: {
    tags: [{ key: 'office', value: 'advertising' }, { key: 'office' }],
    label: 'Agentur',
  },

  // Companies / Offices
  firma: { tags: [{ key: 'office', value: 'company' }, { key: 'office' }], label: 'Unternehmen' },
  unternehmen: {
    tags: [{ key: 'office', value: 'company' }, { key: 'office' }],
    label: 'Unternehmen',
  },
  company: { tags: [{ key: 'office', value: 'company' }, { key: 'office' }], label: 'Unternehmen' },
  büro: { tags: [{ key: 'office' }], label: 'Unternehmen' },
  office: { tags: [{ key: 'office' }], label: 'Unternehmen' },

  // Cafés
  café: { tags: [{ key: 'amenity', value: 'cafe' }], label: 'Café' },
  cafe: { tags: [{ key: 'amenity', value: 'cafe' }], label: 'Café' },
  cafes: { tags: [{ key: 'amenity', value: 'cafe' }], label: 'Café' },
  cafés: { tags: [{ key: 'amenity', value: 'cafe' }], label: 'Café' },
  kaffee: { tags: [{ key: 'amenity', value: 'cafe' }], label: 'Café' },
  coffee: { tags: [{ key: 'amenity', value: 'cafe' }], label: 'Café' },
  coffeeshop: { tags: [{ key: 'amenity', value: 'cafe' }], label: 'Café' },

  // Restaurants & Food
  restaurant: {
    tags: [
      { key: 'amenity', value: 'restaurant' },
      { key: 'amenity', value: 'fast_food' },
    ],
    label: 'Restaurant',
  },
  restaurants: {
    tags: [
      { key: 'amenity', value: 'restaurant' },
      { key: 'amenity', value: 'fast_food' },
    ],
    label: 'Restaurant',
  },
  gaststätte: {
    tags: [
      { key: 'amenity', value: 'restaurant' },
      { key: 'amenity', value: 'fast_food' },
    ],
    label: 'Restaurant',
  },
  gasthaus: {
    tags: [
      { key: 'amenity', value: 'restaurant' },
      { key: 'amenity', value: 'fast_food' },
    ],
    label: 'Restaurant',
  },
  gasthof: {
    tags: [
      { key: 'amenity', value: 'restaurant' },
      { key: 'amenity', value: 'fast_food' },
    ],
    label: 'Restaurant',
  },
  lokal: {
    tags: [
      { key: 'amenity', value: 'restaurant' },
      { key: 'amenity', value: 'fast_food' },
    ],
    label: 'Restaurant',
  },
  lokale: {
    tags: [
      { key: 'amenity', value: 'restaurant' },
      { key: 'amenity', value: 'fast_food' },
    ],
    label: 'Restaurant',
  },
  essen: {
    tags: [
      { key: 'amenity', value: 'restaurant' },
      { key: 'amenity', value: 'fast_food' },
    ],
    label: 'Restaurant',
  },
  food: {
    tags: [
      { key: 'amenity', value: 'restaurant' },
      { key: 'amenity', value: 'fast_food' },
    ],
    label: 'Restaurant',
  },
  gastronomie: {
    tags: [
      { key: 'amenity', value: 'restaurant' },
      { key: 'amenity', value: 'fast_food' },
    ],
    label: 'Restaurant',
  },
  bistro: {
    tags: [
      { key: 'amenity', value: 'restaurant' },
      { key: 'amenity', value: 'cafe' },
    ],
    label: 'Restaurant',
  },
  pizzeria: { tags: [{ key: 'amenity', value: 'restaurant' }], label: 'Restaurant' },
  imbiss: { tags: [{ key: 'amenity', value: 'fast_food' }], label: 'Restaurant' },
  döner: { tags: [{ key: 'amenity', value: 'fast_food' }], label: 'Restaurant' },
  burger: {
    tags: [
      { key: 'amenity', value: 'fast_food' },
      { key: 'amenity', value: 'restaurant' },
    ],
    label: 'Restaurant',
  },
  sushi: { tags: [{ key: 'amenity', value: 'restaurant' }], label: 'Restaurant' },

  // Bakeries
  bäcker: { tags: [{ key: 'shop', value: 'bakery' }], label: 'Bäckerei' },
  bäckerei: { tags: [{ key: 'shop', value: 'bakery' }], label: 'Bäckerei' },
  bäckereien: { tags: [{ key: 'shop', value: 'bakery' }], label: 'Bäckerei' },
  bakery: { tags: [{ key: 'shop', value: 'bakery' }], label: 'Bäckerei' },
  konditorei: {
    tags: [
      { key: 'shop', value: 'bakery' },
      { key: 'shop', value: 'pastry' },
    ],
    label: 'Bäckerei',
  },

  // Pharmacy
  apotheke: { tags: [{ key: 'amenity', value: 'pharmacy' }], label: 'Apotheke' },
  apotheken: { tags: [{ key: 'amenity', value: 'pharmacy' }], label: 'Apotheke' },
  pharmacy: { tags: [{ key: 'amenity', value: 'pharmacy' }], label: 'Apotheke' },

  // Supermarket & Groceries
  supermarkt: {
    tags: [
      { key: 'shop', value: 'supermarket' },
      { key: 'shop', value: 'convenience' },
    ],
    label: 'Supermarkt',
  },
  supermärkte: { tags: [{ key: 'shop', value: 'supermarket' }], label: 'Supermarkt' },
  supermarket: { tags: [{ key: 'shop', value: 'supermarket' }], label: 'Supermarkt' },
  lebensmittel: {
    tags: [
      { key: 'shop', value: 'supermarket' },
      { key: 'shop', value: 'convenience' },
    ],
    label: 'Supermarkt',
  },

  // Medical / Health
  zahnarzt: { tags: [{ key: 'amenity', value: 'dentist' }], label: 'Gesundheit' },
  dentist: { tags: [{ key: 'amenity', value: 'dentist' }], label: 'Gesundheit' },
  arzt: {
    tags: [
      { key: 'amenity', value: 'doctors' },
      { key: 'amenity', value: 'clinic' },
    ],
    label: 'Gesundheit',
  },
  ärzte: { tags: [{ key: 'amenity', value: 'doctors' }], label: 'Gesundheit' },
  doctor: { tags: [{ key: 'amenity', value: 'doctors' }], label: 'Gesundheit' },
  praxis: {
    tags: [
      { key: 'amenity', value: 'doctors' },
      { key: 'amenity', value: 'dentist' },
    ],
    label: 'Gesundheit',
  },
  klinik: {
    tags: [
      { key: 'amenity', value: 'clinic' },
      { key: 'amenity', value: 'hospital' },
    ],
    label: 'Krankenhaus & Klinik',
  },
  krankenhaus: { tags: [{ key: 'amenity', value: 'hospital' }], label: 'Krankenhaus & Klinik' },
  hospital: { tags: [{ key: 'amenity', value: 'hospital' }], label: 'Krankenhaus & Klinik' },
  spital: { tags: [{ key: 'amenity', value: 'hospital' }], label: 'Krankenhaus & Klinik' },

  // Accommodations
  hotel: {
    tags: [
      { key: 'tourism', value: 'hotel' },
      { key: 'tourism', value: 'guest_house' },
    ],
    label: 'Unterkunft',
  },
  hotels: { tags: [{ key: 'tourism', value: 'hotel' }], label: 'Unterkunft' },
  hostel: { tags: [{ key: 'tourism', value: 'hostel' }], label: 'Unterkunft' },
  hostels: { tags: [{ key: 'tourism', value: 'hostel' }], label: 'Unterkunft' },
  motel: { tags: [{ key: 'tourism', value: 'motel' }], label: 'Unterkunft' },
  unterkunft: {
    tags: [
      { key: 'tourism', value: 'hotel' },
      { key: 'tourism', value: 'hostel' },
      { key: 'tourism', value: 'guest_house' },
    ],
    label: 'Unterkunft',
  },
  pension: { tags: [{ key: 'tourism', value: 'guest_house' }], label: 'Unterkunft' },
  ferienwohnung: { tags: [{ key: 'tourism', value: 'apartment' }], label: 'Unterkunft' },
  camping: {
    tags: [
      { key: 'tourism', value: 'camp_site' },
      { key: 'tourism', value: 'caravan_site' },
    ],
    label: 'Campingplatz',
  },
  campingplatz: { tags: [{ key: 'tourism', value: 'camp_site' }], label: 'Campingplatz' },
  zeltplatz: { tags: [{ key: 'tourism', value: 'camp_site' }], label: 'Campingplatz' },

  // Sights & Culture
  museum: { tags: [{ key: 'tourism', value: 'museum' }], label: 'Museum' },
  museen: { tags: [{ key: 'tourism', value: 'museum' }], label: 'Museum' },
  sehenswürdigkeit: {
    tags: [{ key: 'tourism', value: 'attraction' }, { key: 'historic' }],
    label: 'Sehenswürdigkeit',
  },
  sehenswürdigkeiten: {
    tags: [{ key: 'tourism', value: 'attraction' }, { key: 'historic' }],
    label: 'Sehenswürdigkeit',
  },
  attraktion: { tags: [{ key: 'tourism', value: 'attraction' }], label: 'Sehenswürdigkeit' },
  schloss: { tags: [{ key: 'historic', value: 'castle' }], label: 'Sehenswürdigkeit' },
  burg: { tags: [{ key: 'historic', value: 'castle' }], label: 'Sehenswürdigkeit' },
  aussichtspunkt: { tags: [{ key: 'tourism', value: 'viewpoint' }], label: 'Aussichtspunkt' },
  viewpoint: { tags: [{ key: 'tourism', value: 'viewpoint' }], label: 'Aussichtspunkt' },

  // Parks & Nature
  park: { tags: [{ key: 'leisure', value: 'park' }], label: 'Park & Garten' },
  parks: { tags: [{ key: 'leisure', value: 'park' }], label: 'Park & Garten' },
  garten: { tags: [{ key: 'leisure', value: 'garden' }], label: 'Park & Garten' },
  strand: {
    tags: [
      { key: 'natural', value: 'beach' },
      { key: 'leisure', value: 'beach_resort' },
    ],
    label: 'Strand',
  },
  beach: { tags: [{ key: 'natural', value: 'beach' }], label: 'Strand' },

  // Entertainment & Cinema
  kino: { tags: [{ key: 'amenity', value: 'cinema' }], label: 'Kino' },
  cinema: { tags: [{ key: 'amenity', value: 'cinema' }], label: 'Kino' },
  filmpalast: { tags: [{ key: 'amenity', value: 'cinema' }], label: 'Kino' },
  theater: {
    tags: [
      { key: 'amenity', value: 'theatre' },
      { key: 'amenity', value: 'arts_centre' },
    ],
    label: 'Theater & Bühne',
  },
  theatre: { tags: [{ key: 'amenity', value: 'theatre' }], label: 'Theater & Bühne' },

  // Ice Cream / Eiscafé
  eiscafé: { tags: [{ key: 'amenity', value: 'ice_cream' }], label: 'Eiscafé' },
  eiscafe: { tags: [{ key: 'amenity', value: 'ice_cream' }], label: 'Eiscafé' },
  eiscafés: { tags: [{ key: 'amenity', value: 'ice_cream' }], label: 'Eiscafé' },
  eiscafes: { tags: [{ key: 'amenity', value: 'ice_cream' }], label: 'Eiscafé' },
  eisdiele: { tags: [{ key: 'amenity', value: 'ice_cream' }], label: 'Eiscafé' },
  eisdielen: { tags: [{ key: 'amenity', value: 'ice_cream' }], label: 'Eiscafé' },
  eis: { tags: [{ key: 'amenity', value: 'ice_cream' }], label: 'Eiscafé' },
  gelateria: { tags: [{ key: 'amenity', value: 'ice_cream' }], label: 'Eiscafé' },
  gelato: { tags: [{ key: 'amenity', value: 'ice_cream' }], label: 'Eiscafé' },

  // Books & Library
  bibliothek: { tags: [{ key: 'amenity', value: 'library' }], label: 'Bibliothek & Buchhandlung' },
  bücherei: { tags: [{ key: 'amenity', value: 'library' }], label: 'Bibliothek & Buchhandlung' },
  buchhandlung: { tags: [{ key: 'shop', value: 'books' }], label: 'Bibliothek & Buchhandlung' },
  buchladen: { tags: [{ key: 'shop', value: 'books' }], label: 'Bibliothek & Buchhandlung' },

  // Transport & Mobility
  tankstelle: {
    tags: [
      { key: 'amenity', value: 'fuel' },
      { key: 'amenity', value: 'charging_station' },
    ],
    label: 'Tankstelle',
  },
  ladestation: { tags: [{ key: 'amenity', value: 'charging_station' }], label: 'Tankstelle' },
  parkplatz: { tags: [{ key: 'amenity', value: 'parking' }], label: 'Parkplatz' },
  parkhaus: { tags: [{ key: 'amenity', value: 'parking' }], label: 'Parkplatz' },
  parking: { tags: [{ key: 'amenity', value: 'parking' }], label: 'Parkplatz' },
  bahnhof: { tags: [{ key: 'railway', value: 'station' }], label: 'Bahnhof' },
  station: { tags: [{ key: 'railway', value: 'station' }], label: 'Bahnhof' },
  hbf: { tags: [{ key: 'railway', value: 'station' }], label: 'Bahnhof' },
  hauptbahnhof: { tags: [{ key: 'railway', value: 'station' }], label: 'Bahnhof' },
  flughafen: { tags: [{ key: 'aeroway', value: 'aerodrome' }], label: 'Flughafen' },
  airport: { tags: [{ key: 'aeroway', value: 'aerodrome' }], label: 'Flughafen' },
};

const STOP_WORDS = new Set([
  'in',
  'im',
  'am',
  'an',
  'der',
  'die',
  'das',
  'den',
  'dem',
  'des',
  'bei',
  'beim',
  'von',
  'vom',
  'near',
  'at',
  'of',
  'and',
  'und',
  '&',
]);

const STREET_TERMS = [
  'straße',
  'strasse',
  'str.',
  'str',
  'street',
  'road',
  'gasse',
  'weg',
  'allee',
  'boulevard',
  'avenue',
  'platz',
];

const MIN_CATEGORY_PREFIX_LEN = 5;

export function parseLocationQuery(rawQ: string): ParsedLocationQuery {
  // Klammern (z. B. ]init[ AG) und redundante Zeichen entfernen
  const cleaned = rawQ
    .replace(/[\[\]\(\)\{\}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const words = cleaned.toLowerCase().split(/\s+/).filter(Boolean);
  let detectedCategory: ParsedCategory | undefined;

  for (const word of words) {
    const entry = CATEGORY_KEYWORDS[word];

    if (entry) {
      detectedCategory = {
        keyword: word,
        label: entry.label,
        tags: entry.tags,
      };
      break;
    }
  }

  if (!detectedCategory) {
    const keywordEntries = Object.entries(CATEGORY_KEYWORDS);

    for (const word of words) {
      if (word.length < MIN_CATEGORY_PREFIX_LEN) {
        continue;
      }

      const matches = keywordEntries.filter(([key]) => key.startsWith(word));

      if (matches.length > 0 && matches.every(([, entry]) => entry.label === matches[0][1].label)) {
        detectedCategory = {
          keyword: word,
          label: matches[0][1].label,
          tags: matches[0][1].tags,
        };
        break;
      }
    }
  }

  const cleanedTerms: string[] = [];

  for (const word of words) {
    if (detectedCategory && word === detectedCategory.keyword) {
      continue;
    }

    if (STOP_WORDS.has(word)) {
      continue;
    }

    cleanedTerms.push(word);
  }

  const strippedQuery = cleanedTerms.join(' ');
  const rawLower = cleaned.toLowerCase();
  const wantsStreet = STREET_TERMS.some((term) => rawLower.includes(term));

  return {
    raw: rawQ,
    cleaned,
    category: detectedCategory,
    strippedQuery,
    cleanedTerms,
    wantsStreet,
  };
}

export function haversineDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const centralAngle = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * centralAngle;
}

export function scorePlace(
  place: PlaceSearchResult,
  parsed: ParsedLocationQuery,
  targetLat?: number,
  targetLng?: number
): number {
  const SCORE_CATEGORY_EXACT = 40;
  const SCORE_NAME_MATCH = 25;
  const SCORE_ALL_TERMS_BONUS = 30;
  const SCORE_STREET_MATCH = 30;
  const SCORE_STREET_PENALTY = 20;
  const SCORE_POI_BASE_BONUS = 15;
  const DIST_TIER_VERY_CLOSE_KM = 5;
  const DIST_TIER_CLOSE_KM = 20;
  const DIST_TIER_MEDIUM_KM = 50;
  const SCORE_DIST_VERY_CLOSE = 30;
  const SCORE_DIST_CLOSE = 20;
  const SCORE_DIST_MEDIUM = 10;
  const SCORE_DIST_FAR = 5;

  let score = 0;
  const nameLower = place.name.toLowerCase();
  const addressLower = (place.formatted_address || place.address || '').toLowerCase();

  // 1. Kategorie-Übereinstimmung
  if (parsed.category) {
    const hasTagMatch = parsed.category.tags.some(
      (tag) => tag.key === place.osmKey && (!tag.value || tag.value === place.osmValue)
    );

    if (hasTagMatch) {
      score += 60;
    } else if (
      place.category &&
      place.category.toLowerCase() === parsed.category.label.toLowerCase()
    ) {
      score += SCORE_CATEGORY_EXACT;
    }
  }

  // 2. Namens- & Adressübereinstimmung für die Kernbegriffe
  const terms = parsed.cleanedTerms;
  let matchedTermsCount = 0;

  for (const term of terms) {
    if (nameLower.includes(term)) {
      matchedTermsCount++;
      score += SCORE_NAME_MATCH;
    } else if (addressLower.includes(term)) {
      matchedTermsCount++;
      score += 10;
    }
  }

  if (terms.length > 0 && matchedTermsCount === terms.length) {
    score += SCORE_ALL_TERMS_BONUS; // Volltreffer: alle Kernsuchbegriffe gefunden
  }

  // 3. POI vs. Straße: POIs (Kneipen, Clubs, Agenturen, Cafés) vor reinen Wohnstraßen bevorzugen
  const isStreetOrHighway =
    place.osmKey === 'highway' ||
    place.osmValue === 'residential' ||
    place.osmValue === 'living_street' ||
    place.osmValue === 'service';

  if (isStreetOrHighway) {
    if (parsed.wantsStreet) {
      score += SCORE_STREET_MATCH;
    } else {
      score -= SCORE_STREET_PENALTY; // Straßen abwerten, wenn nicht explizit nach Straße gesucht wurde
    }
  } else {
    score += SCORE_POI_BASE_BONUS; // POI-Grundbonus
  }

  // 4. Näherungsbonus (falls Koordinaten übergeben)
  if (
    targetLat != null &&
    targetLng != null &&
    Number.isFinite(place.lat) &&
    Number.isFinite(place.lng)
  ) {
    const distKm = haversineDistance(targetLat, targetLng, place.lat, place.lng);

    if (distKm < DIST_TIER_VERY_CLOSE_KM) {
      score += SCORE_DIST_VERY_CLOSE;
    } else if (distKm < DIST_TIER_CLOSE_KM) {
      score += SCORE_DIST_CLOSE;
    } else if (distKm < DIST_TIER_MEDIUM_KM) {
      score += SCORE_DIST_MEDIUM;
    } else if (distKm < 100) {
      score += SCORE_DIST_FAR;
    }
  }

  return score;
}

function parsePhotonFeatures(data: PhotonResponse): PlaceSearchResult[] {
  if (!data || !Array.isArray(data.features)) {
    return [];
  }

  const results: PlaceSearchResult[] = [];

  for (const feature of data.features) {
    if (
      !feature.geometry ||
      feature.geometry.type !== 'Point' ||
      !Array.isArray(feature.geometry.coordinates) ||
      feature.geometry.coordinates.length < 2
    ) {
      continue;
    }

    const [lon, featLat] = feature.geometry.coordinates;

    if (
      typeof lon !== 'number' ||
      typeof featLat !== 'number' ||
      !Number.isFinite(lon) ||
      !Number.isFinite(featLat)
    ) {
      continue;
    }

    const props = feature.properties || {};
    const name = derivePlaceName(props);
    const formattedAddress = formatAddress(props) || name;
    const category = mapOsmToCategory(props.osm_key, props.osm_value);
    const id =
      props.osm_type && props.osm_id != null ? `${props.osm_type}${props.osm_id}` : undefined;

    results.push({
      id,
      name,
      formatted_address: formattedAddress,
      address: formattedAddress,
      lat: featLat,
      lng: lon,
      category: category || undefined,
      osmKey: props.osm_key,
      osmValue: props.osm_value,
      osmType: props.osm_type,
      city: props.city || props.district || props.locality,
      country: props.country,
      countryCode: props.countrycode,
      postcode: props.postcode,
    });
  }

  return results;
}

interface FetchPhotonOptions {
  lat?: number;
  lng?: number;
  limit?: number;
  lang?: string;
  tags?: Array<{ key: string; value?: string }>;
  signal?: AbortSignal;
}

async function fetchPhotonPlaces(
  baseUrl: string,
  query: string,
  options: FetchPhotonOptions = {}
): Promise<PlaceSearchResult[]> {
  let url: URL;

  try {
    url = new URL(baseUrl);
  } catch {
    return [];
  }

  url.searchParams.set('q', query);
  url.searchParams.set('limit', String(options.limit ?? 10));
  url.searchParams.set('lang', options.lang || 'de');

  if (options.lat != null && Number.isFinite(options.lat)) {
    url.searchParams.set('lat', String(options.lat));
  }

  if (options.lng != null && Number.isFinite(options.lng)) {
    // CRITICAL: Photon requires 'lon', NOT 'lng'. Photon returns 400 if 'lng' is sent.
    url.searchParams.set('lon', String(options.lng));
  }

  if (options.tags && options.tags.length > 0) {
    for (const tag of options.tags) {
      url.searchParams.append('osm_tag', tag.value ? `${tag.key}:${tag.value}` : tag.key);
    }
  }

  try {
    const res = await fetch(url.toString(), {
      signal: options.signal || AbortSignal.timeout(PHOTON_TIMEOUT_MS),
      headers: {
        'User-Agent': PHOTON_USER_AGENT,
        Accept: 'application/json',
      },
    });

    if (!res.ok) {
      return [];
    }

    const data = (await res.json()) as PhotonResponse;
    return parsePhotonFeatures(data);
  } catch {
    return [];
  }
}

interface NominatimAddress {
  house_number?: string;
  road?: string;
  suburb?: string;
  quarter?: string;
  neighbourhood?: string;
  city?: string;
  town?: string;
  village?: string;
  hamlet?: string;
  municipality?: string;
  county?: string;
  state?: string;
  postcode?: string;
  country?: string;
  country_code?: string;
}

interface NominatimPlace {
  place_id: number;
  osm_type?: string;
  osm_id?: number;
  lat: string;
  lon: string;
  category?: string;
  type?: string;
  name?: string;
  display_name: string;
  address?: NominatimAddress;
  error?: string;
}

interface NominatimSearchResponse {
  ok: boolean;
  results: PlaceSearchResult[];
  reason?: string;
}

function classifyFetchError(err: unknown): string {
  if (
    (err instanceof DOMException && err.name === 'TimeoutError') ||
    (err instanceof Error && err.name === 'TimeoutError')
  ) {
    return 'timeout';
  }

  return 'network';
}

function formatNominatimAddress(item: NominatimPlace): string {
  const addr = item.address;

  if (!addr) {
    return item.display_name || '';
  }

  const streetLine = [addr.road, addr.house_number].filter(Boolean).join(' ');
  const cityPart =
    addr.city || addr.town || addr.village || addr.hamlet || addr.suburb || addr.municipality;
  const cityLine = [addr.postcode, cityPart].filter(Boolean).join(' ');
  const parts: string[] = [];

  if (streetLine) {
    parts.push(streetLine);
  }

  if (cityLine) {
    parts.push(cityLine);
  }

  if (!streetLine && addr.state && !cityLine.includes(addr.state)) {
    parts.push(addr.state);
  }

  if (addr.country && !cityLine.includes(addr.country)) {
    parts.push(addr.country);
  }

  return parts.length > 0 ? parts.join(', ') : item.display_name;
}

function buildNominatimSearchUrl(
  query: string,
  options: {
    lat?: number;
    lng?: number;
    bbox?: BoundingBox;
    bounded?: boolean;
    limit?: number;
    lang?: string;
  }
): URL | null {
  const baseUrl =
    getEffectiveSetting(
      'nominatim_api_url',
      'NOMINATIM_API_URL',
      'https://nominatim.openstreetmap.org/search'
    ) || 'https://nominatim.openstreetmap.org/search';
  let url: URL;

  try {
    url = new URL(baseUrl);
  } catch {
    return null;
  }

  url.searchParams.set('q', query);
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('addressdetails', '1');
  url.searchParams.set('limit', String(options.limit ?? 10));

  if (options.lang) {
    url.searchParams.set('accept-language', options.lang);
  }

  if (options.bbox) {
    const [south, west, north, east] = options.bbox;
    url.searchParams.set('viewbox', `${west},${north},${east},${south}`);

    if (options.bounded) {
      url.searchParams.set('bounded', '1');
    }
  } else if (
    options.lat != null &&
    options.lng != null &&
    Number.isFinite(options.lat) &&
    Number.isFinite(options.lng)
  ) {
    const minLon = Math.max(-MAX_LONGITUDE, options.lng - NOMINATIM_VIEWBOX_DELTA_DEG);
    const maxLon = Math.min(MAX_LONGITUDE, options.lng + NOMINATIM_VIEWBOX_DELTA_DEG);
    const minLat = Math.max(-MAX_LATITUDE, options.lat - NOMINATIM_VIEWBOX_DELTA_DEG);
    const maxLat = Math.min(MAX_LATITUDE, options.lat + NOMINATIM_VIEWBOX_DELTA_DEG);
    url.searchParams.set('viewbox', `${minLon},${maxLat},${maxLon},${minLat}`);
  }

  return url;
}

function mapNominatimPlaceToResult(item: NominatimPlace): PlaceSearchResult | null {
  const latNum = Number(item.lat);
  const lngNum = Number(item.lon);

  if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) {
    return null;
  }

  const name = item.name?.trim() || item.display_name.split(',')[0].trim() || 'Unbekannter Ort';
  const formattedAddress = formatNominatimAddress(item) || name;
  const category = mapOsmToCategory(item.category, item.type);
  const osmTypePrefix = item.osm_type ? item.osm_type.charAt(0).toUpperCase() : undefined;
  const id = osmTypePrefix && item.osm_id != null ? `${osmTypePrefix}${item.osm_id}` : undefined;
  const addr = item.address;

  return {
    id,
    name,
    formatted_address: formattedAddress,
    address: formattedAddress,
    lat: latNum,
    lng: lngNum,
    category: category || undefined,
    osmKey: item.category,
    osmValue: item.type,
    osmType: osmTypePrefix,
    city: addr?.city || addr?.town || addr?.village || addr?.hamlet || addr?.suburb,
    country: addr?.country,
    countryCode: addr?.country_code ? addr.country_code.toUpperCase() : undefined,
    postcode: addr?.postcode,
  };
}

async function fetchNominatimPlaces(
  query: string,
  options: {
    lat?: number;
    lng?: number;
    bbox?: BoundingBox;
    bounded?: boolean;
    limit?: number;
    lang?: string;
    signal?: AbortSignal;
  } = {}
): Promise<NominatimSearchResponse> {
  if (getEffectiveSetting('nominatim_enabled', 'NOMINATIM_ENABLED', 'true') === 'false') {
    return { ok: false, results: [], reason: 'disabled' };
  }

  const url = buildNominatimSearchUrl(query, options);

  if (!url) {
    return { ok: false, results: [], reason: 'invalid_url' };
  }

  try {
    const res = await fetch(url.toString(), {
      signal: options.signal || AbortSignal.timeout(NOMINATIM_TIMEOUT_MS),
      headers: {
        'User-Agent': NOMINATIM_USER_AGENT,
        Accept: 'application/json',
      },
    });

    if (!res.ok) {
      return { ok: false, results: [], reason: `http_${res.status}` };
    }

    const data = (await res.json()) as NominatimPlace[];

    if (!Array.isArray(data)) {
      return { ok: false, results: [], reason: 'invalid_json' };
    }

    const results: PlaceSearchResult[] = [];

    for (const item of data) {
      const mapped = mapNominatimPlaceToResult(item);

      if (mapped) {
        results.push(mapped);
      }
    }

    return { ok: true, results };
  } catch (err: unknown) {
    return { ok: false, results: [], reason: classifyFetchError(err) };
  }
}

interface PrimaryPhotonAttempt {
  ok: boolean;
  results: PlaceSearchResult[];
  tripCooldown: boolean;
  reason?: string;
}

async function fetchPrimaryPhoton(primaryUrl: URL): Promise<PrimaryPhotonAttempt> {
  let primaryResponse: Response;

  try {
    primaryResponse = await fetch(primaryUrl.toString(), {
      signal: AbortSignal.timeout(PHOTON_TIMEOUT_MS),
      headers: {
        'User-Agent': PHOTON_USER_AGENT,
        Accept: 'application/json',
      },
    });
  } catch (err: unknown) {
    return { ok: false, results: [], tripCooldown: true, reason: classifyFetchError(err) };
  }

  if (!primaryResponse.ok) {
    return {
      ok: false,
      results: [],
      tripCooldown: shouldTripPhotonCooldown(primaryResponse.status),
      reason: `http_${primaryResponse.status}`,
    };
  }

  try {
    const primaryData = (await primaryResponse.json()) as PhotonResponse;
    return {
      ok: true,
      results: parsePhotonFeatures(primaryData),
      tripCooldown: false,
    };
  } catch {
    return { ok: false, results: [], tripCooldown: true, reason: 'invalid_json' };
  }
}

async function runNominatimSearchFallback(
  rawQ: string,
  parsed: ParsedLocationQuery,
  options: {
    lat?: number;
    lng?: number;
    bbox?: BoundingBox;
    bounded?: boolean;
    limit: number;
    lang: string;
  }
): Promise<NominatimSearchResponse> {
  if (parsed.category && parsed.strippedQuery) {
    const rawAttempt = await fetchNominatimPlaces(rawQ, options);

    if (rawAttempt.ok && rawAttempt.results.length === 0 && parsed.strippedQuery !== rawQ) {
      return fetchNominatimPlaces(parsed.strippedQuery, options);
    }

    return rawAttempt;
  }

  return fetchNominatimPlaces(parsed.cleaned, options);
}

function normalizeSearchPagination(options: SearchPlacesOptions): {
  limit: number;
  offset: number;
  lang: string;
} {
  const limit =
    options.limit != null && Number.isFinite(options.limit)
      ? Math.min(Math.max(Math.floor(options.limit), 1), MAX_SEARCH_LIMIT)
      : DEFAULT_SEARCH_LIMIT;
  const offset =
    options.offset != null && Number.isFinite(options.offset)
      ? Math.max(Math.floor(options.offset), 0)
      : 0;
  const lang = options.lang?.trim() || 'de';

  return { limit, offset, lang };
}

function resolveEffectiveVeganMode(
  option: SearchPlacesOptions['vegan'],
  intent: ReturnType<typeof detectVeganIntent>
): VeganFilterMode | undefined {
  if (option === 'only' || option === 'yes') {
    return option;
  }

  if (option === true || intent.hasVeganKeyword) {
    return intent.impliedMode ?? 'yes';
  }

  return undefined;
}

function resolveEffectiveWheelchairMode(
  option: SearchPlacesOptions['wheelchair'],
  intent: ReturnType<typeof detectWheelchairIntent>
): WheelchairFilterMode | undefined {
  if (option === 'limited' || option === 'yes') {
    return option;
  }

  if (option === true || intent.hasWheelchairKeyword) {
    return intent.impliedMode ?? 'yes';
  }

  return undefined;
}

export async function searchPlacesWithMeta(
  options: SearchPlacesOptions
): Promise<PlaceSearchOutcome> {
  const rawQ = options.q?.trim() ?? '';
  const { limit, offset, lang } = normalizeSearchPagination(options);
  const { bbox, lat, lng } = normalizeSearchBounds({
    lat: options.lat,
    lng: options.lng,
    bbox: options.bbox,
  });

  const veganIntent = detectVeganIntent(rawQ);
  const wheelchairIntent = detectWheelchairIntent(veganIntent.queryWithoutVegan);
  const cleanedTaggedQuery = wheelchairIntent.queryWithoutWheelchair;

  const effectiveVeganMode = resolveEffectiveVeganMode(options.vegan, veganIntent);
  const effectiveWheelchairMode = resolveEffectiveWheelchairMode(
    options.wheelchair,
    wheelchairIntent
  );

  const parsed = parseLocationQuery(cleanedTaggedQuery);
  const hasTaggedFilter = Boolean(effectiveVeganMode || effectiveWheelchairMode);
  const hasLocationContext = Boolean(bbox || (lat !== undefined && lng !== undefined));
  const isPureCategoryNearbySearch =
    !hasTaggedFilter &&
    hasLocationContext &&
    Boolean(parsed.category && parsed.category.tags.length > 0 && !parsed.strippedQuery);

  if (hasTaggedFilter || isPureCategoryNearbySearch) {
    const taggedCacheKey = buildCacheKey(`${cleanedTaggedQuery}|off:${offset}`, {
      lat,
      lng,
      bbox,
      limit,
      lang,
      vegan: effectiveVeganMode,
      wheelchair: effectiveWheelchairMode,
    });
    const cachedTagged = getCachedPlaces(taggedCacheKey);

    if (cachedTagged) {
      return { results: cachedTagged };
    }

    const taggedOutcome = await searchOsmTaggedPlaces({
      rawQuery: rawQ,
      cleanedQuery: cleanedTaggedQuery,
      lat,
      lng,
      bbox,
      limit,
      offset,
      lang,
      vegan: effectiveVeganMode,
      wheelchair: effectiveWheelchairMode,
      geocodeSearch: (geoOpts) =>
        searchStandardPlacesWithMeta({
          ...geoOpts,
          onPhotonFallback: options.onPhotonFallback,
        }),
    });

    if (!taggedOutcome.error && !taggedOutcome.degraded) {
      setCachedPlaces(taggedCacheKey, taggedOutcome.results);
    }

    return taggedOutcome;
  }

  return searchStandardPlacesWithMeta({
    ...options,
    lat,
    lng,
    bbox,
  });
}

function buildPrimaryPhotonUrl(
  baseUrl: string,
  params: { query: string; limit: number; lang: string; lat?: number; lng?: number }
): URL | null {
  let primaryUrl: URL;

  try {
    primaryUrl = new URL(baseUrl);
  } catch {
    return null;
  }

  primaryUrl.searchParams.set('q', params.query);
  primaryUrl.searchParams.set('limit', String(params.limit));
  primaryUrl.searchParams.set('lang', params.lang);

  if (params.lat != null) {
    primaryUrl.searchParams.set('lat', String(params.lat));
  }

  if (params.lng != null) {
    // CRITICAL: Photon requires 'lon', NOT 'lng'. Photon returns 400 if 'lng' is sent.
    primaryUrl.searchParams.set('lon', String(params.lng));
  }

  return primaryUrl;
}

function hasExactCategoryMatch(results: PlaceSearchResult[], parsed: ParsedLocationQuery): boolean {
  const category = parsed.category;

  if (!category) {
    return false;
  }

  return results.some((candidate) => {
    const tagMatch = category.tags.some(
      (tag) => tag.key === candidate.osmKey && (!tag.value || tag.value === candidate.osmValue)
    );
    const nameMatch =
      parsed.cleanedTerms.length === 0 ||
      parsed.cleanedTerms.some((term) => candidate.name.toLowerCase().includes(term));
    return tagMatch && nameMatch;
  });
}

async function fetchCategoryEnrichmentCandidates(params: {
  baseUrl: string;
  rawQ: string;
  parsed: ParsedLocationQuery;
  lat?: number;
  lng?: number;
  bbox?: BoundingBox;
  shouldBoundNominatim: boolean;
  fetchLimit: number;
  lang: string;
}): Promise<PlaceSearchResult[]> {
  const { parsed, baseUrl, rawQ, lat, lng, bbox, shouldBoundNominatim, fetchLimit, lang } = params;
  const photonTagQuery = parsed.strippedQuery || parsed.cleaned;
  const photonTagTask =
    parsed.category && parsed.category.tags.length > 0 && photonTagQuery
      ? fetchPhotonPlaces(baseUrl, photonTagQuery, {
          lat,
          lng,
          limit: fetchLimit,
          lang,
          tags: parsed.category.tags,
        })
      : Promise.resolve([]);
  const nomRawTask = fetchNominatimPlaces(rawQ, {
    lat,
    lng,
    bbox,
    bounded: shouldBoundNominatim,
    limit: fetchLimit,
    lang,
  });
  const nomStrippedTask =
    parsed.strippedQuery && parsed.strippedQuery !== rawQ
      ? fetchNominatimPlaces(parsed.strippedQuery, { lat, lng, bbox, limit: fetchLimit, lang })
      : Promise.resolve<NominatimSearchResponse>({ ok: false, results: [] });

  const [photonTagRes, nomRawRes, nomStrippedRes] = await Promise.allSettled([
    photonTagTask,
    nomRawTask,
    nomStrippedTask,
  ]);

  const enriched: PlaceSearchResult[] = [];

  if (photonTagRes.status === 'fulfilled') {
    enriched.push(...photonTagRes.value);
  }

  if (nomRawRes.status === 'fulfilled' && nomRawRes.value.ok) {
    enriched.push(...nomRawRes.value.results);
  }

  if (nomStrippedRes.status === 'fulfilled' && nomStrippedRes.value.ok) {
    enriched.push(...nomStrippedRes.value.results);
  }

  return enriched;
}

function deduplicatePlaceCandidates(candidates: PlaceSearchResult[]): PlaceSearchResult[] {
  const seenIds = new Set<string>();
  const deduplicated: PlaceSearchResult[] = [];

  for (const place of candidates) {
    if (place.id && seenIds.has(place.id)) {
      continue;
    }

    const isDuplicate = deduplicated.some((existing) => {
      if (
        Math.abs(existing.lat - place.lat) < DUPLICATE_COORD_EPSILON_DEG &&
        Math.abs(existing.lng - place.lng) < DUPLICATE_COORD_EPSILON_DEG
      ) {
        const n1 = existing.name.toLowerCase().trim();
        const n2 = place.name.toLowerCase().trim();
        return n1 === n2 || n1.includes(n2) || n2.includes(n1);
      }

      return false;
    });

    if (isDuplicate) {
      continue;
    }

    if (place.id) {
      seenIds.add(place.id);
    }

    deduplicated.push(place);
  }

  return deduplicated;
}

function shouldUseUncategorizedNominatimFallback(
  parsed: ParsedLocationQuery,
  primaryResults: PlaceSearchResult[]
): boolean {
  return (
    !parsed.category &&
    primaryResults.length === 0 &&
    !parsed.wantsStreet &&
    parsed.cleaned.length > 2 &&
    (parsed.cleaned.includes(' ') || parsed.cleanedTerms.length > 1)
  );
}

async function searchStandardPlacesWithMeta(
  options: SearchPlacesOptions
): Promise<PlaceSearchOutcome> {
  const rawQ = options.q?.trim();

  if (!rawQ) {
    return { results: [] };
  }

  const { limit, offset, lang } = normalizeSearchPagination(options);
  const { bbox, lat, lng } = normalizeSearchBounds({
    lat: options.lat,
    lng: options.lng,
    bbox: options.bbox,
  });

  const cacheKey = buildCacheKey(`${rawQ}|off:${offset}`, { lat, lng, bbox, limit, lang });
  const cached = getCachedPlaces(cacheKey);

  if (cached) {
    return { results: cached };
  }

  const parsed = parseLocationQuery(rawQ);
  const baseUrl =
    getEffectiveSetting('photon_api_url', 'PHOTON_API_URL', 'https://photon.komoot.io/api/') ||
    'https://photon.komoot.io/api/';
  const fetchLimit = Math.min(Math.max(limit + offset, 10), MAX_FETCH_LIMIT);

  // 1. Primäre Photon-Abfrage (mit bereinigter Suchanfrage, sofern nicht im Cooldown)
  const primaryUrl = buildPrimaryPhotonUrl(baseUrl, {
    query: parsed.cleaned,
    limit: offset === 0 ? limit : fetchLimit,
    lang,
    lat,
    lng,
  });

  if (!primaryUrl) {
    return { results: [], error: 'photon:invalid_url' };
  }

  const photonSkipped = isPhotonInCooldown(baseUrl);
  const primaryAttempt: PrimaryPhotonAttempt = photonSkipped
    ? { ok: false, results: [], tripCooldown: false, reason: 'cooldown' }
    : await fetchPrimaryPhoton(primaryUrl);
  const photonFailed = photonSkipped || !primaryAttempt.ok;
  const shouldTrip = !photonSkipped && primaryAttempt.tripCooldown;
  const photonReason = primaryAttempt.reason ?? 'unknown';

  const primaryResults = primaryAttempt.results;
  const allCandidates: PlaceSearchResult[] = [...primaryResults];
  let anyProviderSucceeded = !photonFailed;
  let nominatimReason = '';

  const hasExactCategoryInPrimary = hasExactCategoryMatch(primaryResults, parsed);
  const shouldBoundNominatim = Boolean(bbox && parsed.category && !parsed.strippedQuery);

  // 2. Fallback bei Photon-Ausfall oder sekundäre Strategien (Tag-Filterung & Nominatim-Bereicherung)
  if (photonFailed) {
    const fallback = await runNominatimSearchFallback(rawQ, parsed, {
      lat,
      lng,
      bbox,
      bounded: shouldBoundNominatim,
      limit: fetchLimit,
      lang,
    });

    if (fallback.ok) {
      anyProviderSucceeded = true;
      allCandidates.push(...fallback.results);

      if (shouldTrip) {
        markPhotonUnavailable(baseUrl);
        options.onPhotonFallback?.(photonReason);
      }
    } else {
      if (photonSkipped) {
        resetPhotonCooldown();
      }

      nominatimReason = fallback.reason ?? 'unknown';
    }
  } else if (parsed.category && (!hasExactCategoryInPrimary || offset > 0)) {
    const enriched = await fetchCategoryEnrichmentCandidates({
      baseUrl,
      rawQ,
      parsed,
      lat,
      lng,
      bbox,
      shouldBoundNominatim,
      fetchLimit,
      lang,
    });
    allCandidates.push(...enriched);
  } else if (shouldUseUncategorizedNominatimFallback(parsed, primaryResults)) {
    // Falls keine Kategorie erkannt wurde, Photon aber 0 Treffer lieferte: Nominatim als Fallback versuchen
    const nomFallback = await fetchNominatimPlaces(parsed.cleaned, {
      lat,
      lng,
      bbox,
      limit: fetchLimit,
      lang,
    });

    if (nomFallback.ok) {
      allCandidates.push(...nomFallback.results);
    }
  }

  // 3. Deduplizierung & 4. Scoring
  const deduplicated = deduplicatePlaceCandidates(allCandidates);
  const scored = deduplicated.map((place) => ({
    place,
    score: scorePlace(place, parsed, lat, lng),
  }));

  scored.sort((a, b) => b.score - a.score);

  const results = scored.slice(offset, offset + limit).map((scoredItem) => scoredItem.place);

  if (!anyProviderSucceeded) {
    return {
      results: [],
      error: `photon:${photonReason};nominatim:${nominatimReason || 'unknown'}`,
    };
  }

  if (photonFailed && results.length === 0) {
    return { results: [] };
  }

  setCachedPlaces(cacheKey, results);
  return { results };
}

export async function searchPlaces(options: SearchPlacesOptions): Promise<PlaceSearchResult[]> {
  const outcome = await searchPlacesWithMeta(options);
  return outcome.results;
}

export interface ReverseGeocodeOptions {
  lat: number;
  lng: number;
  lang?: string;
  onPhotonFallback?: (reason: string) => void;
}

export interface ReverseGeocodeOutcome {
  result: ReverseGeocodeResult | null;
  error?: string;
}

export interface ReverseGeocodeResult {
  name: string;
  formatted_address: string;
  address: string;
  lat: number;
  lng: number;
  category?: string;
  osmKey?: string;
  osmValue?: string;
  city?: string;
  district?: string;
  locality?: string;
  state?: string;
  country?: string;
  postcode?: string;
}

interface ReverseCacheEntry {
  expiresAt: number;
  data: ReverseGeocodeResult | null;
}

const reverseCache = new Map<string, ReverseCacheEntry>();

export function clearReverseCache(): void {
  reverseCache.clear();
  resetPhotonCooldown();
}

export function setCachedReverse(key: string, data: ReverseGeocodeResult | null): void {
  if (reverseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = reverseCache.keys().next().value;

    if (oldestKey !== undefined) {
      reverseCache.delete(oldestKey);
    }
  }

  reverseCache.set(key, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    data,
  });
}

interface PhotonReverseAttempt {
  ok: boolean;
  result: ReverseGeocodeResult | null;
  tripCooldown: boolean;
  reason?: string;
}

async function fetchPhotonReverse(
  url: URL,
  fallbackLat: number,
  fallbackLng: number
): Promise<PhotonReverseAttempt> {
  let res: Response;

  try {
    res = await fetch(url.toString(), {
      signal: AbortSignal.timeout(PHOTON_TIMEOUT_MS),
      headers: {
        'User-Agent': PHOTON_USER_AGENT,
        Accept: 'application/json',
      },
    });
  } catch (err: unknown) {
    return { ok: false, result: null, tripCooldown: true, reason: classifyFetchError(err) };
  }

  if (!res.ok) {
    return {
      ok: false,
      result: null,
      tripCooldown: shouldTripPhotonCooldown(res.status),
      reason: `http_${res.status}`,
    };
  }

  let data: PhotonResponse;

  try {
    data = (await res.json()) as PhotonResponse;
  } catch {
    return { ok: false, result: null, tripCooldown: true, reason: 'invalid_json' };
  }

  if (!data?.features || !Array.isArray(data.features) || data.features.length === 0) {
    return { ok: true, result: null, tripCooldown: false };
  }

  const feature = data.features[0];
  const props = feature.properties || {};
  const name = derivePlaceName(props);
  const formattedAddress = formatAddress(props);

  if (!formattedAddress && (!name || name === 'Unbekannter Ort')) {
    return { ok: true, result: null, tripCooldown: false };
  }

  const [lon, featLat] = feature.geometry?.coordinates ?? [fallbackLng, fallbackLat];
  const result: ReverseGeocodeResult = {
    name,
    formatted_address: formattedAddress || name,
    address: formattedAddress || name,
    lat: typeof featLat === 'number' && Number.isFinite(featLat) ? featLat : fallbackLat,
    lng: typeof lon === 'number' && Number.isFinite(lon) ? lon : fallbackLng,
    category: mapOsmToCategory(props.osm_key, props.osm_value) || undefined,
    osmKey: props.osm_key,
    osmValue: props.osm_value,
    city: props.city || props.district || props.locality,
    district: props.district,
    locality: props.locality,
    state: props.state,
    country: props.country,
    postcode: props.postcode,
  };

  return { ok: true, result, tripCooldown: false };
}

function buildNominatimReverseUrl(options: ReverseGeocodeOptions): URL | null {
  const nominatimSearchUrl =
    getEffectiveSetting(
      'nominatim_api_url',
      'NOMINATIM_API_URL',
      'https://nominatim.openstreetmap.org/search'
    ) || 'https://nominatim.openstreetmap.org/search';
  let url: URL;

  try {
    url = new URL(nominatimSearchUrl);
    url.search = '';

    if (/\/search\/?$/.test(url.pathname)) {
      url.pathname = url.pathname.replace(/\/search\/?$/, '/reverse');
    } else {
      url.pathname = `${url.pathname.replace(/\/+$/, '')}/reverse`;
    }
  } catch {
    return null;
  }

  url.searchParams.set('lat', String(options.lat));
  url.searchParams.set('lon', String(options.lng));
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('addressdetails', '1');

  if (options.lang) {
    url.searchParams.set('accept-language', options.lang);
  }

  return url;
}

function extractNominatimReverseName(data: NominatimPlace): string {
  const addr = data.address;
  const roadName = addr?.road ? [addr.road, addr.house_number].filter(Boolean).join(' ') : '';
  return (
    data.name?.trim() || roadName || data.display_name?.split(',')[0]?.trim() || 'Unbekannter Ort'
  );
}

function extractNominatimReverseCity(addr?: NominatimPlace['address']): string | undefined {
  return addr?.city || addr?.town || addr?.village || addr?.hamlet || addr?.municipality;
}

function mapNominatimReverseResult(
  data: NominatimPlace,
  fallbackLat: number,
  fallbackLng: number
): ReverseGeocodeResult | null {
  if (!data || data.error) {
    return null;
  }

  const addr = data.address;
  const name = extractNominatimReverseName(data);
  const formattedAddress = formatNominatimAddress(data);

  if (!formattedAddress && (!name || name === 'Unbekannter Ort')) {
    return null;
  }

  const latNum = Number(data.lat);
  const lngNum = Number(data.lon);

  return {
    name,
    formatted_address: formattedAddress || name,
    address: formattedAddress || name,
    lat: Number.isFinite(latNum) ? latNum : fallbackLat,
    lng: Number.isFinite(lngNum) ? lngNum : fallbackLng,
    category: mapOsmToCategory(data.category, data.type) || undefined,
    osmKey: data.category,
    osmValue: data.type,
    city: extractNominatimReverseCity(addr),
    district: addr?.suburb || addr?.quarter,
    locality: addr?.neighbourhood,
    state: addr?.state,
    country: addr?.country,
    postcode: addr?.postcode,
  };
}

async function fetchNominatimReverse(
  options: ReverseGeocodeOptions
): Promise<{ ok: boolean; result: ReverseGeocodeResult | null; reason?: string }> {
  if (getEffectiveSetting('nominatim_enabled', 'NOMINATIM_ENABLED', 'true') === 'false') {
    return { ok: false, result: null, reason: 'disabled' };
  }

  const url = buildNominatimReverseUrl(options);

  if (!url) {
    return { ok: false, result: null, reason: 'invalid_url' };
  }

  try {
    const res = await fetch(url.toString(), {
      signal: AbortSignal.timeout(NOMINATIM_TIMEOUT_MS),
      headers: {
        'User-Agent': NOMINATIM_USER_AGENT,
        Accept: 'application/json',
      },
    });

    if (!res.ok) {
      return { ok: false, result: null, reason: `http_${res.status}` };
    }

    const data = (await res.json()) as NominatimPlace;
    return { ok: true, result: mapNominatimReverseResult(data, options.lat, options.lng) };
  } catch (err: unknown) {
    return { ok: false, result: null, reason: classifyFetchError(err) };
  }
}

export async function reverseGeocodeWithMeta(
  options: ReverseGeocodeOptions
): Promise<ReverseGeocodeOutcome> {
  const { lat, lng } = options;

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { result: null };
  }

  const lang = options.lang?.trim() || 'de';
  const cacheKey = `rev|${lat.toFixed(REVERSE_CACHE_KEY_PRECISION)}|${lng.toFixed(REVERSE_CACHE_KEY_PRECISION)}|${lang}`;
  const cached = reverseCache.get(cacheKey);

  if (cached && Date.now() < cached.expiresAt) {
    return { result: cached.data };
  }

  const photonBaseUrl =
    getEffectiveSetting('photon_api_url', 'PHOTON_API_URL', 'https://photon.komoot.io/api/') ||
    'https://photon.komoot.io/api/';
  let url: URL;

  try {
    url = new URL(photonBaseUrl);
    url.pathname = url.pathname.replace(/\/api\/?$/, '/reverse');
  } catch {
    return { result: null, error: 'photon:invalid_url' };
  }

  url.searchParams.set('lat', String(lat));
  url.searchParams.set('lon', String(lng));

  if (lang) {
    url.searchParams.set('lang', lang);
  }

  const photonSkipped = isPhotonInCooldown(photonBaseUrl);
  let photonTripCooldown = false;
  let photonReason = 'cooldown';

  if (!photonSkipped) {
    const photonAttempt = await fetchPhotonReverse(url, lat, lng);

    if (photonAttempt.ok) {
      setCachedReverse(cacheKey, photonAttempt.result);
      return { result: photonAttempt.result };
    }

    photonTripCooldown = photonAttempt.tripCooldown;
    photonReason = photonAttempt.reason ?? 'unknown';
  }

  const nomAttempt = await fetchNominatimReverse({ lat, lng, lang });

  if (!nomAttempt.ok) {
    if (photonSkipped) {
      resetPhotonCooldown();
    }

    return {
      result: null,
      error: `photon:${photonReason};nominatim:${nomAttempt.reason ?? 'unknown'}`,
    };
  }

  if (!photonSkipped && photonTripCooldown) {
    markPhotonUnavailable(photonBaseUrl);
    options.onPhotonFallback?.(photonReason);
  }

  if (nomAttempt.result !== null) {
    setCachedReverse(cacheKey, nomAttempt.result);
  }

  return { result: nomAttempt.result };
}

export async function reverseGeocode(
  options: ReverseGeocodeOptions
): Promise<ReverseGeocodeResult | null> {
  const outcome = await reverseGeocodeWithMeta(options);
  return outcome.result;
}

export async function reverseGeocodeNominatim(
  options: ReverseGeocodeOptions
): Promise<{ ok: boolean; result: ReverseGeocodeResult | null; reason?: string }> {
  return fetchNominatimReverse(options);
}
