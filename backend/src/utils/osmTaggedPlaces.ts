import { getEffectiveSetting } from '../instanceSettings.js';
import {
  formatAddress,
  haversineDistance,
  mapOsmToCategory,
  parseLocationQuery,
  scorePlace,
  type BoundingBox,
  type ParsedCategory,
  type ParsedLocationQuery,
  type PlaceSearchOutcome,
  type PlaceSearchResult,
  type SearchPlacesOptions,
} from './places.js';

export type SpotVeganStatus = 'only' | 'yes';
export type VeganFilterMode = 'only' | 'yes';
export type SpotWheelchairStatus = 'yes' | 'limited';
export type WheelchairFilterMode = 'yes' | 'limited';

export interface SearchOsmTaggedPlacesOptions {
  rawQuery: string;
  cleanedQuery: string;
  lat?: number;
  lng?: number;
  bbox?: BoundingBox;
  limit: number;
  offset: number;
  lang: string;
  vegan?: VeganFilterMode;
  wheelchair?: WheelchairFilterMode;
  geocodeSearch: (options: SearchPlacesOptions) => Promise<PlaceSearchOutcome>;
}

export interface OverpassElement {
  type?: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: {
    lat?: number;
    lon?: number;
  };
  tags?: Record<string, string | undefined>;
}

interface OverpassResponse {
  elements?: OverpassElement[];
}

export interface TaggedPlaceCandidate {
  place: PlaceSearchResult;
  searchMeta: string;
  hasStreetAddress: boolean;
  hasWheelchairToilets?: boolean;
}

export interface OverpassFetchOutcome {
  ok: boolean;
  results: TaggedPlaceCandidate[];
  reason?: string;
}

interface NominatimTaggedPlace {
  place_id: number;
  osm_type?: string;
  osm_id?: number;
  lat: string;
  lon: string;
  category?: string;
  type?: string;
  name?: string;
  display_name: string;
  address?: {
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
    state?: string;
    postcode?: string;
    country?: string;
    country_code?: string;
  };
  extratags?: Record<string, string | undefined>;
}

interface TaggedPoolCacheEntry {
  expiresAt: number;
  hasAllVegan: boolean;
  hasAllWheelchair: boolean;
  results: PlaceSearchResult[];
}

const DEFAULT_OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
const FALLBACK_OVERPASS_MIRRORS = ['https://overpass.openstreetmap.fr/api/interpreter'] as const;
const DEFAULT_NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
const OVERPASS_TIMEOUT_MS = 6000;
const NOMINATIM_TIMEOUT_MS = 4500;
const OVERPASS_COOLDOWN_MS = 90_000;
const OVERPASS_HEDGE_DELAY_MS = 1400;
const OVERPASS_USER_AGENT = 'Reisotor/2.6 (https://github.com/dmstern/reisotor)';
const NOMINATIM_USER_AGENT = 'Reisotor/2.6 (https://github.com/dmstern/reisotor)';
const DEFAULT_BBOX_RADIUS_METERS = 12000;
const BROAD_BBOX_RADIUS_METERS = 9000;
const BROAD_WHEELCHAIR_BBOX_RADIUS_METERS = 4000;
const METERS_PER_DEGREE_LAT = 111_320;
const MIN_COS_LAT = 0.1;
const BBOX_COORD_PRECISION = 5;
const OVERPASS_PRIMARY_LIMIT = 100;
const OVERPASS_SECONDARY_LIMIT = 150;
const OVERPASS_SOLO_LIMIT = 120;
const OVERPASS_QUERY_TIMEOUT_SECONDS = 8;
const GEOCODE_PLACE_LIMIT = 5;
const FALLBACK_FETCH_LIMIT = 10;
const NOMINATIM_TAGGED_LIMIT = 25;
const NOMINATIM_VIEWBOX_DELTA_DEG = 0.35;
const MIN_OVERPASS_RESULTS_BEFORE_SUPPLEMENT = 10;
const MAX_AREA_SUPPLEMENT_DISTANCE_KM = 50;
const DUPLICATE_COORD_EPSILON_DEG = 0.0005;
const HTTP_FORBIDDEN = 403;
const HTTP_TOO_MANY_REQUESTS = 429;
const HTTP_SERVER_ERROR = 500;
const SCORE_VEGAN_ONLY_BONUS = 30;
const SCORE_VEGAN_YES_BONUS = 25;
const SCORE_WHEELCHAIR_YES_BONUS = 30;
const SCORE_WHEELCHAIR_LIMITED_BONUS = 18;
const SCORE_WHEELCHAIR_TOILETS_BONUS = 4;
const SCORE_ADDRESS_QUALITY_BONUS = 6;
const DISTANCE_TIEBREAK_RADIUS_KM = 15;
const DISTANCE_TIEBREAK_WEIGHT = 0.8;
const MAX_LATITUDE = 90;
const MAX_LONGITUDE = 180;
const MIN_ADMIN_PREFIX_MATCH_LEN = 4;
const POOL_CACHE_TTL_MS = 60 * 60 * 1000;
const MAX_POOL_CACHE_ENTRIES = 200;
const POOL_COORD_PRECISION = 3;
const VEGAN_NAME_SIGNAL_REGEX = /\b(?:vegan\w*|plant[- ]?based)\b/i;

const PRIMARY_OSM_KEYS = [
  'amenity',
  'shop',
  'tourism',
  'leisure',
  'craft',
  'historic',
  'office',
  'healthcare',
  'natural',
  'aeroway',
  'railway',
] as const;

const NON_SPOT_AMENITY_VALUES = new Set([
  'toilets',
  'bench',
  'waste_basket',
  'waste_disposal',
  'recycling',
  'vending_machine',
  'parcel_locker',
  'post_box',
  'telephone',
  'bicycle_parking',
  'bicycle_rental',
  'motorcycle_parking',
  'parking',
  'parking_space',
  'parking_entrance',
  'atm',
  'drinking_water',
  'shelter',
  'fountain',
  'clock',
  'grit_bin',
  'hunting_stand',
  'give_box',
  'loading_dock',
  'smoking_area',
  'trolley_bay',
  'sanitary_dump_station',
]);

const SPOT_RAILWAY_VALUES = new Set(['station', 'halt']);
const SPOT_AEROWAY_VALUES = new Set(['aerodrome', 'terminal', 'gate']);

const BROAD_WHEELCHAIR_POI_TAG_EXPRS = [
  '["amenity"]["amenity"!~"^(toilets|bench|waste_basket|waste_disposal|recycling|vending_machine|parcel_locker|post_box|telephone|bicycle_parking|bicycle_rental|motorcycle_parking|parking|parking_space|parking_entrance|atm|drinking_water|shelter|fountain|clock|grit_bin|hunting_stand|give_box|loading_dock|smoking_area|trolley_bay|sanitary_dump_station)$"]',
  '["tourism"]["tourism"!="information"]',
  '["leisure"]["leisure"!~"^(pitch|track|slipway|swimming_area|outdoor_seating)$"]',
  '["shop"]',
  '["historic"]["historic"!~"^(boundary_stone|milestone|wayside_cross|wayside_shrine)$"]',
  '["craft"]',
  '["healthcare"]',
  '["natural"="beach"]',
] as const;

const ADMIN_PLACE_VALUES = new Set([
  'city',
  'town',
  'village',
  'hamlet',
  'suburb',
  'quarter',
  'neighbourhood',
  'municipality',
  'county',
  'state',
  'country',
  'region',
  'island',
]);

const overpassCooldownByUrl = new Map<string, number>();
const taggedPoolCache = new Map<string, TaggedPoolCacheEntry>();

export function clearTaggedPoolCache(): void {
  taggedPoolCache.clear();
}

export function resetOverpassCooldown(): void {
  overpassCooldownByUrl.clear();
  clearTaggedPoolCache();
}

function isOverpassInCooldown(url: string): boolean {
  const until = overpassCooldownByUrl.get(url);

  if (until === undefined) {
    return false;
  }

  if (Date.now() >= until) {
    overpassCooldownByUrl.delete(url);
    return false;
  }

  return true;
}

function markOverpassUnavailable(url: string): void {
  overpassCooldownByUrl.set(url, Date.now() + OVERPASS_COOLDOWN_MS);
}

function shouldTripOverpassCooldown(status?: number): boolean {
  if (status === undefined) {
    return true;
  }

  return (
    status >= HTTP_SERVER_ERROR || status === HTTP_TOO_MANY_REQUESTS || status === HTTP_FORBIDDEN
  );
}

export function extractVeganStatusFromTags(
  tags?: Record<string, string | undefined>
): SpotVeganStatus | undefined {
  if (!tags) {
    return undefined;
  }

  const dietVegan = tags['diet:vegan']?.trim().toLowerCase();

  if (dietVegan === 'no') {
    return undefined;
  }

  if (dietVegan === 'only') {
    return 'only';
  }

  if (dietVegan === 'yes' || dietVegan === 'limited') {
    return 'yes';
  }

  const cuisine = tags.cuisine?.trim().toLowerCase();

  if (cuisine && cuisine.split(';').some((part) => part.trim() === 'vegan')) {
    return 'yes';
  }

  return undefined;
}

export function extractWheelchairStatusFromTags(
  tags?: Record<string, string | undefined>
): SpotWheelchairStatus | undefined {
  if (!tags) {
    return undefined;
  }

  const wheelchair = tags.wheelchair?.trim().toLowerCase();

  if (wheelchair === 'yes' || wheelchair === 'designated') {
    return 'yes';
  }

  if (wheelchair === 'limited') {
    return 'limited';
  }

  return undefined;
}

function hasWheelchairToiletsTag(tags?: Record<string, string | undefined>): boolean {
  const value = tags?.['toilets:wheelchair']?.trim().toLowerCase();
  return value === 'yes' || value === 'designated';
}

function escapeOverpassValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function computeOverpassBbox(lat: number, lng: number, radiusMeters: number): string {
  const dLat = radiusMeters / METERS_PER_DEGREE_LAT;
  const cosLat = Math.max(MIN_COS_LAT, Math.cos((lat * Math.PI) / 180));
  const dLng = radiusMeters / (METERS_PER_DEGREE_LAT * cosLat);
  const south = Math.max(-MAX_LATITUDE, lat - dLat).toFixed(BBOX_COORD_PRECISION);
  const west = Math.max(-MAX_LONGITUDE, lng - dLng).toFixed(BBOX_COORD_PRECISION);
  const north = Math.min(MAX_LATITUDE, lat + dLat).toFixed(BBOX_COORD_PRECISION);
  const east = Math.min(MAX_LONGITUDE, lng + dLng).toFixed(BBOX_COORD_PRECISION);
  return `${south},${west},${north},${east}`;
}

function formatOverpassBbox(bbox: BoundingBox): string {
  const [south, west, north, east] = bbox;
  return [
    south.toFixed(BBOX_COORD_PRECISION),
    west.toFixed(BBOX_COORD_PRECISION),
    north.toFixed(BBOX_COORD_PRECISION),
    east.toFixed(BBOX_COORD_PRECISION),
  ].join(',');
}

function buildCategoryTagExpressions(category?: ParsedCategory): string[] {
  if (!category || category.tags.length === 0) {
    return [''];
  }

  return category.tags.map((tag) => {
    const safeKey = escapeOverpassValue(tag.key);
    return tag.value ? `["${safeKey}"="${escapeOverpassValue(tag.value)}"]` : `["${safeKey}"]`;
  });
}

function buildVeganClauses(options: {
  dietMode: 'only' | 'yes';
  bbox: string;
  category?: ParsedCategory;
  requireName: boolean;
  wheelchairExpr: string;
}): string[] {
  const { dietMode, bbox, category, requireName, wheelchairExpr } = options;
  const nameFilter = requireName ? '["name"]' : '';
  const tagExprs = buildCategoryTagExpressions(category);
  const clauses: string[] = [];

  for (const tagExpr of tagExprs) {
    if (dietMode === 'only') {
      clauses.push(`  nw["diet:vegan"="only"]${wheelchairExpr}${tagExpr}${nameFilter}(${bbox});`);
    } else {
      clauses.push(`  nw["diet:vegan"="yes"]${wheelchairExpr}${tagExpr}${nameFilter}(${bbox});`);
      clauses.push(
        `  nw["cuisine"="vegan"]["diet:vegan"!="no"]["diet:vegan"!="only"]${wheelchairExpr}${tagExpr}${nameFilter}(${bbox});`
      );
    }
  }

  if (category?.label === 'Eiscafé') {
    const iceDietExpr = dietMode === 'only' ? '["diet:vegan"="only"]' : '["diet:vegan"="yes"]';
    clauses.push(
      `  nw${iceDietExpr}${wheelchairExpr}["cuisine"="ice_cream"]${nameFilter}(${bbox});`
    );
  }

  return clauses;
}

function buildWheelchairClauses(options: {
  tier: 'yes' | 'limited';
  bbox: string;
  category?: ParsedCategory;
  requireName: boolean;
}): string[] {
  const { tier, bbox, category, requireName } = options;
  const nameFilter = requireName ? '["name"]' : '';
  const hasCategory = Boolean(category && category.tags.length > 0);
  const tagExprs = hasCategory
    ? buildCategoryTagExpressions(category)
    : [...BROAD_WHEELCHAIR_POI_TAG_EXPRS];
  const clauses: string[] = [];

  for (const tagExpr of tagExprs) {
    if (tier === 'yes') {
      clauses.push(`  nw["wheelchair"="yes"]${tagExpr}${nameFilter}(${bbox});`);
      clauses.push(`  nw["wheelchair"="designated"]${tagExpr}${nameFilter}(${bbox});`);
    } else {
      clauses.push(`  nw["wheelchair"="limited"]${tagExpr}${nameFilter}(${bbox});`);
    }
  }

  if (category?.label === 'Eiscafé') {
    if (tier === 'yes') {
      clauses.push(`  nw["wheelchair"="yes"]["cuisine"="ice_cream"]${nameFilter}(${bbox});`);
      clauses.push(`  nw["wheelchair"="designated"]["cuisine"="ice_cream"]${nameFilter}(${bbox});`);
    } else {
      clauses.push(`  nw["wheelchair"="limited"]["cuisine"="ice_cream"]${nameFilter}(${bbox});`);
    }
  }

  return clauses;
}

function buildCategoryClauses(options: {
  bbox: string;
  category?: ParsedCategory;
  requireName: boolean;
}): string[] {
  const { bbox, category, requireName } = options;
  const nameFilter = requireName ? '["name"]' : '';
  const tagExprs = buildCategoryTagExpressions(category);
  const clauses = tagExprs.map((tagExpr) => `  nw${tagExpr}${nameFilter}(${bbox});`);

  if (category?.label === 'Eiscafé') {
    clauses.push(`  nw["cuisine"="ice_cream"]${nameFilter}(${bbox});`);
  }

  return clauses;
}

export function buildOverpassQuery(options: {
  lat: number;
  lng: number;
  bbox?: BoundingBox;
  category?: ParsedCategory;
  requireName: boolean;
  radiusMeters: number;
  vegan?: VeganFilterMode;
  wheelchair?: WheelchairFilterMode;
}): string {
  const {
    lat,
    lng,
    bbox: customBbox,
    category,
    requireName,
    radiusMeters,
    vegan,
    wheelchair,
  } = options;
  const bbox = customBbox
    ? formatOverpassBbox(customBbox)
    : computeOverpassBbox(lat, lng, radiusMeters);

  if (vegan) {
    let wheelchairExpr = '';

    if (wheelchair === 'yes') {
      wheelchairExpr = '["wheelchair"~"^(yes|designated)$"]';
    } else if (wheelchair === 'limited') {
      wheelchairExpr = '["wheelchair"~"^(yes|designated|limited)$"]';
    }

    const onlyClauses = buildVeganClauses({
      dietMode: 'only',
      bbox,
      category,
      requireName,
      wheelchairExpr,
    });

    if (vegan === 'only') {
      return `[out:json][timeout:${OVERPASS_QUERY_TIMEOUT_SECONDS}];\n(\n${onlyClauses.join('\n')}\n);\nout center tags ${OVERPASS_SOLO_LIMIT};`;
    }

    const yesClauses = buildVeganClauses({
      dietMode: 'yes',
      bbox,
      category,
      requireName,
      wheelchairExpr,
    });

    return [
      `[out:json][timeout:${OVERPASS_QUERY_TIMEOUT_SECONDS}];`,
      `(\n${onlyClauses.join('\n')}\n)->.only;`,
      `.only out center tags ${OVERPASS_PRIMARY_LIMIT};`,
      `(\n${yesClauses.join('\n')}\n)->.yes;`,
      `.yes out center tags ${OVERPASS_SECONDARY_LIMIT};`,
    ].join('\n');
  }

  if (wheelchair) {
    const yesClauses = buildWheelchairClauses({
      tier: 'yes',
      bbox,
      category,
      requireName,
    });

    if (wheelchair !== 'limited') {
      return `[out:json][timeout:${OVERPASS_QUERY_TIMEOUT_SECONDS}];\n(\n${yesClauses.join('\n')}\n);\nout center tags ${OVERPASS_SOLO_LIMIT};`;
    }

    const limitedClauses = buildWheelchairClauses({
      tier: 'limited',
      bbox,
      category,
      requireName,
    });

    return [
      `[out:json][timeout:${OVERPASS_QUERY_TIMEOUT_SECONDS}];`,
      `(\n${yesClauses.join('\n')}\n)->.yes;`,
      `.yes out center tags ${OVERPASS_PRIMARY_LIMIT};`,
      `(\n${limitedClauses.join('\n')}\n)->.limited;`,
      `.limited out center tags ${OVERPASS_SECONDARY_LIMIT};`,
    ].join('\n');
  }

  const categoryClauses = buildCategoryClauses({
    bbox,
    category,
    requireName,
  });
  return `[out:json][timeout:${OVERPASS_QUERY_TIMEOUT_SECONDS}];\n(\n${categoryClauses.join('\n')}\n);\nout center tags ${OVERPASS_SOLO_LIMIT};`;
}

function resolveElementCoords(element: OverpassElement): { lat: number; lng: number } | null {
  const lat = element.lat ?? element.center?.lat;
  const lng = element.lon ?? element.center?.lon;

  if (
    typeof lat !== 'number' ||
    typeof lng !== 'number' ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng)
  ) {
    return null;
  }

  return { lat, lng };
}

function resolveElementOsmTag(tags: Record<string, string | undefined>): {
  osmKey?: string;
  osmValue?: string;
} {
  for (const key of PRIMARY_OSM_KEYS) {
    const value = tags[key]?.trim();

    if (value) {
      return { osmKey: key, osmValue: value };
    }
  }

  if (tags.highway?.trim() === 'bus_stop') {
    return { osmKey: 'highway', osmValue: 'bus_stop' };
  }

  return {};
}

function isSearchInfrastructureNoise(options: {
  tags: Record<string, string | undefined>;
  osmKey?: string;
  osmValue?: string;
  requestedCategory?: ParsedCategory;
}): boolean {
  const { tags, osmKey, osmValue, requestedCategory } = options;

  if (!osmKey) {
    return !tags.cuisine?.trim();
  }

  if (
    requestedCategory &&
    requestedCategory.tags.some(
      (tag) => tag.key === osmKey && (!tag.value || tag.value === osmValue)
    )
  ) {
    return false;
  }

  if (osmKey === 'amenity' && osmValue && NON_SPOT_AMENITY_VALUES.has(osmValue)) {
    return true;
  }

  if (osmKey === 'railway') {
    return !osmValue || !SPOT_RAILWAY_VALUES.has(osmValue);
  }

  if (osmKey === 'aeroway') {
    return !osmValue || !SPOT_AEROWAY_VALUES.has(osmValue);
  }

  if (osmKey === 'tourism' && osmValue === 'information') {
    return true;
  }

  if (osmKey === 'highway') {
    return true;
  }

  return false;
}

function deriveElementCategory(
  tags: Record<string, string | undefined>,
  osmKey?: string,
  osmValue?: string
): string | undefined {
  const cuisine = (tags.cuisine || '').toLowerCase();

  if (
    cuisine.includes('ice_cream') &&
    (!osmValue || osmValue === 'cafe' || osmValue === 'ice_cream')
  ) {
    return 'Eiscafé';
  }

  const mapped = mapOsmToCategory(osmKey, osmValue);

  if (mapped) {
    return mapped;
  }

  if (cuisine.trim()) {
    return 'Restaurant';
  }

  return undefined;
}

export function mapOverpassElements(
  elements: OverpassElement[],
  options?: { excludeInfrastructureNoise?: boolean; requestedCategory?: ParsedCategory }
): TaggedPlaceCandidate[] {
  const results: TaggedPlaceCandidate[] = [];

  for (const element of elements) {
    const tags = element.tags;

    if (!tags) {
      continue;
    }

    const name = tags.name?.trim();

    if (!name) {
      continue;
    }

    const coords = resolveElementCoords(element);

    if (!coords) {
      continue;
    }

    const { osmKey, osmValue } = resolveElementOsmTag(tags);

    if (!osmKey && tags.highway && tags.highway !== 'bus_stop') {
      continue;
    }

    if (
      options?.excludeInfrastructureNoise &&
      isSearchInfrastructureNoise({
        tags,
        osmKey,
        osmValue,
        requestedCategory: options.requestedCategory,
      })
    ) {
      continue;
    }

    const category = deriveElementCategory(tags, osmKey, osmValue);
    const city = tags['addr:city'] || tags['addr:town'] || tags['addr:village'];
    const hasStreetAddress = Boolean(tags['addr:street']?.trim());
    const formattedAddress =
      formatAddress({
        street: tags['addr:street'],
        housenumber: tags['addr:housenumber'],
        postcode: tags['addr:postcode'],
        city,
        district: tags['addr:suburb'],
        country: tags['addr:country'],
      }) ||
      city ||
      name;
    const typePrefix = (element.type || 'node').charAt(0).toUpperCase();
    const veganStatus = extractVeganStatusFromTags(tags);
    const wheelchairStatus = extractWheelchairStatusFromTags(tags);
    const hasWheelchairToilets = hasWheelchairToiletsTag(tags);
    const searchMeta = [
      tags.cuisine,
      tags.description,
      tags['diet:vegan:description'],
      tags['wheelchair:description'],
      hasWheelchairToilets ? 'toilets:wheelchair' : undefined,
      category,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    const place: PlaceSearchResult = {
      id: `${typePrefix}${element.id}`,
      name,
      formatted_address: formattedAddress,
      address: formattedAddress,
      lat: coords.lat,
      lng: coords.lng,
      category,
      osmKey,
      osmValue,
      osmType: typePrefix,
      city,
      country: tags['addr:country'],
      countryCode: tags['addr:country'],
      postcode: tags['addr:postcode'],
    };

    if (veganStatus) {
      place.vegan = veganStatus;
    }

    if (wheelchairStatus) {
      place.wheelchair = wheelchairStatus;
    }

    results.push({
      place,
      searchMeta,
      hasStreetAddress,
      hasWheelchairToilets,
    });
  }

  return results;
}

function resolveOverpassEndpoints(): { endpoints: string[]; invalidUrl: boolean } {
  const configuredRaw = getEffectiveSetting('overpass_api_url', 'OVERPASS_API_URL', '').trim();
  const isCustom = Boolean(configuredRaw) && configuredRaw !== DEFAULT_OVERPASS_URL;
  const rawList = isCustom ? [configuredRaw] : [DEFAULT_OVERPASS_URL, ...FALLBACK_OVERPASS_MIRRORS];
  const validEndpoints: string[] = [];

  for (const rawUrl of rawList) {
    try {
      const parsed = new URL(rawUrl);

      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        validEndpoints.push(parsed.toString());
      }
    } catch {
      // Ungültige URL überspringen
    }
  }

  return {
    endpoints: validEndpoints,
    invalidUrl: validEndpoints.length === 0,
  };
}

function orderActiveEndpoints(endpoints: string[]): string[] {
  const available = endpoints.filter((url) => !isOverpassInCooldown(url));

  if (available.length > 0) {
    return available;
  }

  // Falls alle Endpoints im Cooldown sind, denjenigen mit kürzester Restzeit probieren
  return [...endpoints].sort(
    (urlA, urlB) => (overpassCooldownByUrl.get(urlA) ?? 0) - (overpassCooldownByUrl.get(urlB) ?? 0)
  );
}

interface RawOverpassFetchOutcome {
  ok: boolean;
  elements: OverpassElement[];
  reason?: string;
}

async function fetchSingleOverpassEndpointRaw(
  endpointUrl: string,
  overpassQuery: string,
  externalSignal?: AbortSignal
): Promise<RawOverpassFetchOutcome> {
  const timeoutSignal = AbortSignal.timeout(OVERPASS_TIMEOUT_MS);
  const signal =
    externalSignal && typeof AbortSignal.any === 'function'
      ? AbortSignal.any([timeoutSignal, externalSignal])
      : timeoutSignal;

  try {
    const response = await fetch(endpointUrl, {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'User-Agent': OVERPASS_USER_AGENT,
        Accept: 'application/json',
      },
      body: `data=${encodeURIComponent(overpassQuery)}`,
    });

    if (!response.ok) {
      if (shouldTripOverpassCooldown(response.status)) {
        markOverpassUnavailable(endpointUrl);
      }

      return { ok: false, elements: [], reason: `http_${response.status}` };
    }

    const data = (await response.json()) as OverpassResponse;

    if (!data || !Array.isArray(data.elements)) {
      markOverpassUnavailable(endpointUrl);
      return { ok: false, elements: [], reason: 'invalid_json' };
    }

    return { ok: true, elements: data.elements };
  } catch (err: unknown) {
    if (externalSignal?.aborted) {
      return { ok: false, elements: [], reason: 'aborted' };
    }

    markOverpassUnavailable(endpointUrl);
    const isTimeout =
      (err instanceof DOMException && err.name === 'TimeoutError') ||
      (err instanceof Error && err.name === 'TimeoutError');
    return { ok: false, elements: [], reason: isTimeout ? 'timeout' : 'network' };
  }
}

async function fetchRawWithStaggeredMirrors(
  endpoints: string[],
  overpassQuery: string
): Promise<RawOverpassFetchOutcome> {
  if (endpoints.length === 1) {
    return fetchSingleOverpassEndpointRaw(endpoints[0], overpassQuery);
  }

  const [primaryUrl, mirrorUrl] = endpoints;
  const primaryController = new AbortController();
  const mirrorController = new AbortController();
  let hedgeTimer: ReturnType<typeof setTimeout> | null = null;
  let mirrorPromise: Promise<RawOverpassFetchOutcome> | null = null;

  const startMirror = () => {
    if (!mirrorPromise) {
      mirrorPromise = fetchSingleOverpassEndpointRaw(
        mirrorUrl,
        overpassQuery,
        mirrorController.signal
      );
    }

    return mirrorPromise;
  };

  const primaryPromise = fetchSingleOverpassEndpointRaw(
    primaryUrl,
    overpassQuery,
    primaryController.signal
  );

  try {
    const firstWinner = await new Promise<{
      source: 'primary' | 'mirror';
      outcome: RawOverpassFetchOutcome;
    }>((resolve) => {
      let settled = false;

      const finish = (source: 'primary' | 'mirror', outcome: RawOverpassFetchOutcome) => {
        if (!settled) {
          settled = true;
          resolve({ source, outcome });
        }
      };

      hedgeTimer = setTimeout(() => {
        hedgeTimer = null;
        void startMirror().then((outcome) => finish('mirror', outcome));
      }, OVERPASS_HEDGE_DELAY_MS);

      void primaryPromise.then((outcome) => finish('primary', outcome));
    });

    if (firstWinner.outcome.ok) {
      if (firstWinner.source === 'primary') {
        mirrorController.abort();
      } else {
        primaryController.abort();
      }

      return firstWinner.outcome;
    }

    if (firstWinner.source === 'primary') {
      return await startMirror();
    }

    return await primaryPromise;
  } finally {
    if (hedgeTimer !== null) {
      clearTimeout(hedgeTimer);
      hedgeTimer = null;
    }
  }
}

export async function fetchOverpassElementByOsmId(
  osmType: 'N' | 'W',
  osmId: string
): Promise<OverpassElement | null> {
  if (getEffectiveSetting('overpass_enabled', 'OVERPASS_ENABLED', 'true') === 'false') {
    return null;
  }

  if (!/^\d+$/.test(osmId)) {
    return null;
  }

  const { endpoints, invalidUrl } = resolveOverpassEndpoints();

  if (invalidUrl) {
    return null;
  }

  const orderedEndpoints = orderActiveEndpoints(endpoints);
  const elementKind = osmType === 'W' ? 'way' : 'node';
  const query = `[out:json][timeout:${OVERPASS_QUERY_TIMEOUT_SECONDS}];\n${elementKind}(${osmId});\nout center tags;`;
  const rawOutcome = await fetchRawWithStaggeredMirrors(orderedEndpoints, query);

  if (!rawOutcome.ok || rawOutcome.elements.length === 0) {
    return null;
  }

  return rawOutcome.elements[0];
}

export async function fetchOverpassTaggedPlaces(options: {
  lat: number;
  lng: number;
  bbox?: BoundingBox;
  category?: ParsedCategory;
  hasVenueTerms: boolean;
  vegan?: VeganFilterMode;
  wheelchair?: WheelchairFilterMode;
}): Promise<OverpassFetchOutcome> {
  if (getEffectiveSetting('overpass_enabled', 'OVERPASS_ENABLED', 'true') === 'false') {
    return { ok: false, results: [], reason: 'disabled' };
  }

  if (
    !Number.isFinite(options.lat) ||
    !Number.isFinite(options.lng) ||
    Math.abs(options.lat) > MAX_LATITUDE ||
    Math.abs(options.lng) > MAX_LONGITUDE
  ) {
    return { ok: false, results: [], reason: 'invalid_coords' };
  }

  const { endpoints, invalidUrl } = resolveOverpassEndpoints();

  if (invalidUrl) {
    return { ok: false, results: [], reason: 'invalid_url' };
  }

  const orderedEndpoints = orderActiveEndpoints(endpoints);
  const isBroadSearch = !options.category && !options.hasVenueTerms;
  let radiusMeters = DEFAULT_BBOX_RADIUS_METERS;

  if (isBroadSearch) {
    radiusMeters =
      options.wheelchair && !options.vegan
        ? BROAD_WHEELCHAIR_BBOX_RADIUS_METERS
        : BROAD_BBOX_RADIUS_METERS;
  }

  const overpassQuery = buildOverpassQuery({
    lat: options.lat,
    lng: options.lng,
    bbox: options.bbox,
    category: options.category,
    requireName: isBroadSearch || (!options.vegan && !options.wheelchair),
    radiusMeters,
    vegan: options.vegan,
    wheelchair: options.wheelchair,
  });

  const rawOutcome = await fetchRawWithStaggeredMirrors(orderedEndpoints, overpassQuery);

  if (!rawOutcome.ok) {
    return { ok: false, results: [], reason: rawOutcome.reason };
  }

  return {
    ok: true,
    results: mapOverpassElements(rawOutcome.elements, {
      excludeInfrastructureNoise: true,
      requestedCategory: options.category,
    }),
  };
}

function isAdministrativeResult(place: PlaceSearchResult): boolean {
  if (place.osmKey === 'boundary') {
    return true;
  }

  return (
    place.osmKey === 'place' && Boolean(place.osmValue && ADMIN_PLACE_VALUES.has(place.osmValue))
  );
}

function isStreetResult(place: PlaceSearchResult): boolean {
  return (
    place.osmKey === 'highway' ||
    place.osmValue === 'residential' ||
    place.osmValue === 'living_street' ||
    place.osmValue === 'service'
  );
}

function tokenizePlaceText(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[\s,./()-]+/)
    .filter(Boolean);
}

function matchesAdminTokens(tokens: string[], term: string): boolean {
  return tokens.some(
    (token) =>
      token === term || (term.length >= MIN_ADMIN_PREFIX_MATCH_LEN && token.startsWith(term))
  );
}

function resolveTargetAreaFromGeocode(
  parsed: ParsedLocationQuery,
  candidates: PlaceSearchResult[],
  fallbackLat?: number,
  fallbackLng?: number
): { searchLat?: number; searchLng?: number; venueTerms: string[] } {
  const adminHits = candidates.filter((candidate) => isAdministrativeResult(candidate));

  if (adminHits.length === 0) {
    return {
      searchLat: fallbackLat,
      searchLng: fallbackLng,
      venueTerms: parsed.cleanedTerms,
    };
  }

  const allTermsMatch =
    parsed.cleanedTerms.length > 0
      ? adminHits.find((hit) => {
          const hitTokens = tokenizePlaceText(`${hit.name} ${hit.city || ''}`);
          return parsed.cleanedTerms.every((term) => matchesAdminTokens(hitTokens, term));
        })
      : undefined;

  if (allTermsMatch) {
    return {
      searchLat: allTermsMatch.lat,
      searchLng: allTermsMatch.lng,
      venueTerms: [],
    };
  }

  for (const hit of adminHits) {
    const nameTokens = tokenizePlaceText(hit.name);
    const matchedTerms = parsed.cleanedTerms.filter((term) => matchesAdminTokens(nameTokens, term));

    if (matchedTerms.length > 0) {
      const remainingTerms = parsed.cleanedTerms.filter((term) => !matchedTerms.includes(term));
      return {
        searchLat: hit.lat,
        searchLng: hit.lng,
        venueTerms: remainingTerms,
      };
    }
  }

  return {
    searchLat: fallbackLat,
    searchLng: fallbackLng,
    venueTerms: parsed.cleanedTerms,
  };
}

function matchesAnyTerm(candidate: TaggedPlaceCandidate, terms: string[]): boolean {
  if (terms.length === 0) {
    return true;
  }

  const { place, searchMeta } = candidate;
  const haystack =
    `${place.name} ${place.formatted_address || place.address} ${searchMeta}`.toLowerCase();
  return terms.some((term) => haystack.includes(term));
}

function hasVeganNameSignal(place: PlaceSearchResult): boolean {
  return VEGAN_NAME_SIGNAL_REGEX.test(place.name);
}

function formatNominatimTaggedAddress(item: NominatimTaggedPlace): string {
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

function extractNominatimTaggedCity(address?: NominatimTaggedPlace['address']): string | undefined {
  return address?.city || address?.town || address?.village || address?.hamlet || address?.suburb;
}

function buildNominatimTaggedUrl(options: {
  query: string;
  lat?: number;
  lng?: number;
  bbox?: BoundingBox;
  lang: string;
}): URL | null {
  const baseUrl =
    getEffectiveSetting('nominatim_api_url', 'NOMINATIM_API_URL', DEFAULT_NOMINATIM_URL).trim() ||
    DEFAULT_NOMINATIM_URL;
  let url: URL;

  try {
    url = new URL(baseUrl);
  } catch {
    return null;
  }

  url.searchParams.set('q', options.query);
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('addressdetails', '1');
  url.searchParams.set('extratags', '1');
  url.searchParams.set('limit', String(NOMINATIM_TAGGED_LIMIT));

  if (options.lang) {
    url.searchParams.set('accept-language', options.lang);
  }

  if (options.bbox) {
    const [south, west, north, east] = options.bbox;
    url.searchParams.set('viewbox', `${west},${north},${east},${south}`);
    url.searchParams.set('bounded', '1');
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

function buildTaggedPlaceCandidate(
  item: NominatimTaggedPlace,
  place: PlaceSearchResult,
  category: string | undefined,
  options: { vegan?: VeganFilterMode }
): TaggedPlaceCandidate {
  const veganStatus =
    extractVeganStatusFromTags(item.extratags) ??
    (options.vegan && hasVeganNameSignal(place) ? 'yes' : undefined);
  const wheelchairStatus = extractWheelchairStatusFromTags(item.extratags);
  const hasWheelchairToilets = hasWheelchairToiletsTag(item.extratags);

  if (veganStatus) {
    place.vegan = veganStatus;
  }

  if (wheelchairStatus) {
    place.wheelchair = wheelchairStatus;
  }

  const searchMeta = [
    item.extratags?.cuisine,
    item.extratags?.['wheelchair:description'],
    hasWheelchairToilets ? 'toilets:wheelchair' : undefined,
    category,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  return {
    place,
    searchMeta,
    hasStreetAddress: Boolean(item.address?.road?.trim()),
    hasWheelchairToilets,
  };
}

function mapNominatimTaggedItem(
  item: NominatimTaggedPlace,
  options: { vegan?: VeganFilterMode; wheelchair?: WheelchairFilterMode }
): { candidate?: TaggedPlaceCandidate; excludedId?: string } {
  const latNum = Number(item.lat);
  const lngNum = Number(item.lon);

  if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) {
    return {};
  }

  const osmTypePrefix = item.osm_type ? item.osm_type.charAt(0).toUpperCase() : undefined;
  const id = osmTypePrefix && item.osm_id != null ? `${osmTypePrefix}${item.osm_id}` : undefined;
  const dietVegan = item.extratags?.['diet:vegan']?.trim().toLowerCase();
  const rawWheelchair = item.extratags?.wheelchair?.trim().toLowerCase();

  if ((options.vegan && dietVegan === 'no') || (options.wheelchair && rawWheelchair === 'no')) {
    return id ? { excludedId: id } : {};
  }

  const name = item.name?.trim() || item.display_name?.split(',')[0]?.trim() || '';

  if (!name) {
    return {};
  }

  const formattedAddress = formatNominatimTaggedAddress(item) || name;
  const category = mapOsmToCategory(item.category, item.type) || undefined;

  const place: PlaceSearchResult = {
    id,
    name,
    formatted_address: formattedAddress,
    address: formattedAddress,
    lat: latNum,
    lng: lngNum,
    category,
    osmKey: item.category,
    osmValue: item.type,
    osmType: osmTypePrefix,
    city: extractNominatimTaggedCity(item.address),
    country: item.address?.country,
    countryCode: item.address?.country_code ? item.address.country_code.toUpperCase() : undefined,
    postcode: item.address?.postcode,
  };

  if (isAdministrativeResult(place) || isStreetResult(place)) {
    return {};
  }

  return { candidate: buildTaggedPlaceCandidate(item, place, category, options) };
}

async function fetchNominatimTaggedPlaces(options: {
  query: string;
  lat?: number;
  lng?: number;
  bbox?: BoundingBox;
  lang: string;
  vegan?: VeganFilterMode;
  wheelchair?: WheelchairFilterMode;
}): Promise<{ candidates: TaggedPlaceCandidate[]; excludedIds: Set<string> }> {
  const emptyResult = { candidates: [] as TaggedPlaceCandidate[], excludedIds: new Set<string>() };

  if (getEffectiveSetting('nominatim_enabled', 'NOMINATIM_ENABLED', 'true') === 'false') {
    return emptyResult;
  }

  const url = buildNominatimTaggedUrl(options);

  if (!url) {
    return emptyResult;
  }

  try {
    const response = await fetch(url.toString(), {
      signal: AbortSignal.timeout(NOMINATIM_TIMEOUT_MS),
      headers: {
        'User-Agent': NOMINATIM_USER_AGENT,
        Accept: 'application/json',
      },
    });

    if (!response.ok) {
      return emptyResult;
    }

    const data = (await response.json()) as NominatimTaggedPlace[];

    if (!Array.isArray(data)) {
      return emptyResult;
    }

    const candidates: TaggedPlaceCandidate[] = [];
    const excludedIds = new Set<string>();

    for (const item of data) {
      const mapped = mapNominatimTaggedItem(item, options);

      if (mapped.excludedId) {
        excludedIds.add(mapped.excludedId);
      } else if (mapped.candidate) {
        candidates.push(mapped.candidate);
      }
    }

    return { candidates, excludedIds };
  } catch {
    return emptyResult;
  }
}

function veganStrength(status?: SpotVeganStatus): number {
  if (status === 'only') {
    return 2;
  }

  if (status === 'yes') {
    return 1;
  }

  return 0;
}

function wheelchairStrength(status?: SpotWheelchairStatus): number {
  if (status === 'yes') {
    return 2;
  }

  if (status === 'limited') {
    return 1;
  }

  return 0;
}

function mergeDuplicateCandidates(
  existing: TaggedPlaceCandidate,
  incoming: TaggedPlaceCandidate
): TaggedPlaceCandidate {
  const bestVegan =
    veganStrength(incoming.place.vegan) > veganStrength(existing.place.vegan)
      ? incoming.place.vegan
      : existing.place.vegan;
  const bestWheelchair =
    wheelchairStrength(incoming.place.wheelchair) > wheelchairStrength(existing.place.wheelchair)
      ? incoming.place.wheelchair
      : existing.place.wheelchair;
  const preferIncoming =
    (!existing.hasStreetAddress && incoming.hasStreetAddress) ||
    veganStrength(incoming.place.vegan) + wheelchairStrength(incoming.place.wheelchair) >
      veganStrength(existing.place.vegan) + wheelchairStrength(existing.place.wheelchair);
  const base = preferIncoming ? incoming : existing;
  const other = preferIncoming ? existing : incoming;

  const mergedPlace: PlaceSearchResult = {
    ...base.place,
    category: base.place.category ?? other.place.category,
  };

  if (bestVegan) {
    mergedPlace.vegan = bestVegan;
  }

  if (bestWheelchair) {
    mergedPlace.wheelchair = bestWheelchair;
  }

  const mergedMeta = [base.searchMeta, other.searchMeta].filter(Boolean).join(' ').trim();

  return {
    place: mergedPlace,
    searchMeta: mergedMeta,
    hasStreetAddress: existing.hasStreetAddress || incoming.hasStreetAddress,
    hasWheelchairToilets: Boolean(existing.hasWheelchairToilets || incoming.hasWheelchairToilets),
  };
}

function deduplicateTaggedResults(candidates: TaggedPlaceCandidate[]): TaggedPlaceCandidate[] {
  const result: TaggedPlaceCandidate[] = [];

  for (const candidate of candidates) {
    const existingIdx = result.findIndex((existing) => {
      if (candidate.place.id && existing.place.id && candidate.place.id === existing.place.id) {
        return true;
      }

      const latDiff = Math.abs(existing.place.lat - candidate.place.lat);
      const lngDiff = Math.abs(existing.place.lng - candidate.place.lng);

      if (latDiff < DUPLICATE_COORD_EPSILON_DEG && lngDiff < DUPLICATE_COORD_EPSILON_DEG) {
        const nameA = existing.place.name.toLowerCase().trim();
        const nameB = candidate.place.name.toLowerCase().trim();
        return nameA === nameB || nameA.includes(nameB) || nameB.includes(nameA);
      }

      return false;
    });

    if (existingIdx === -1) {
      result.push(candidate);
      continue;
    }

    result[existingIdx] = mergeDuplicateCandidates(result[existingIdx], candidate);
  }

  return result;
}

function scoreTaggedCandidate(options: {
  candidate: TaggedPlaceCandidate;
  parsed: ParsedLocationQuery;
  targetLat?: number;
  targetLng?: number;
  vegan?: VeganFilterMode;
  wheelchair?: WheelchairFilterMode;
}): number {
  const { candidate, parsed, targetLat, targetLng, vegan, wheelchair } = options;
  const { place, hasStreetAddress, hasWheelchairToilets } = candidate;
  let score = scorePlace(place, parsed, targetLat, targetLng);

  if (vegan) {
    if (place.vegan === 'only') {
      score += SCORE_VEGAN_ONLY_BONUS;
    } else if (place.vegan === 'yes') {
      score += SCORE_VEGAN_YES_BONUS;
    }
  }

  if (wheelchair) {
    if (place.wheelchair === 'yes') {
      score += SCORE_WHEELCHAIR_YES_BONUS;
    } else if (place.wheelchair === 'limited') {
      score += SCORE_WHEELCHAIR_LIMITED_BONUS;
    }

    if (hasWheelchairToilets) {
      score += SCORE_WHEELCHAIR_TOILETS_BONUS;
    }
  }

  if (hasStreetAddress || (place.formatted_address && place.formatted_address.includes(','))) {
    score += SCORE_ADDRESS_QUALITY_BONUS;
  }

  if (
    targetLat != null &&
    targetLng != null &&
    Number.isFinite(place.lat) &&
    Number.isFinite(place.lng)
  ) {
    const distKm = haversineDistance(targetLat, targetLng, place.lat, place.lng);
    const proximityBonus = Math.max(
      0,
      Math.round(
        (DISTANCE_TIEBREAK_RADIUS_KM - Math.min(distKm, DISTANCE_TIEBREAK_RADIUS_KM)) *
          DISTANCE_TIEBREAK_WEIGHT
      )
    );
    score += proximityBonus;
  }

  return score;
}

function buildTaggedPoolCacheKey(options: {
  cleanedQuery: string;
  lat?: number;
  lng?: number;
  bbox?: BoundingBox;
  lang: string;
  vegan?: VeganFilterMode;
  wheelchair?: WheelchairFilterMode;
}): string {
  const familyParts: string[] = [];

  if (options.vegan) {
    familyParts.push('v');
  }

  if (options.wheelchair) {
    familyParts.push('w');
  }

  const family = familyParts.join('') || 'c';
  const latStr =
    options.lat != null && Number.isFinite(options.lat)
      ? options.lat.toFixed(POOL_COORD_PRECISION)
      : '';
  const lngStr =
    options.lng != null && Number.isFinite(options.lng)
      ? options.lng.toFixed(POOL_COORD_PRECISION)
      : '';
  const bboxStr = options.bbox
    ? options.bbox.map((coord) => coord.toFixed(POOL_COORD_PRECISION)).join(',')
    : '';
  return `${family}|${options.cleanedQuery.toLowerCase()}|${latStr}|${lngStr}|${bboxStr}|${options.lang}`;
}

function getTaggedPoolFromCache(
  key: string,
  vegan?: VeganFilterMode,
  wheelchair?: WheelchairFilterMode
): PlaceSearchResult[] | null {
  const entry = taggedPoolCache.get(key);

  if (!entry) {
    return null;
  }

  if (Date.now() > entry.expiresAt) {
    taggedPoolCache.delete(key);
    return null;
  }

  if (vegan === 'yes' && !entry.hasAllVegan) {
    return null;
  }

  if (wheelchair === 'limited' && !entry.hasAllWheelchair) {
    return null;
  }

  taggedPoolCache.delete(key);
  taggedPoolCache.set(key, entry);
  return entry.results;
}

function setTaggedPoolInCache(options: {
  key: string;
  results: PlaceSearchResult[];
  hasAllVegan: boolean;
  hasAllWheelchair: boolean;
}): void {
  if (taggedPoolCache.size >= MAX_POOL_CACHE_ENTRIES) {
    const oldestKey = taggedPoolCache.keys().next().value;

    if (oldestKey !== undefined) {
      taggedPoolCache.delete(oldestKey);
    }
  }

  taggedPoolCache.set(options.key, {
    expiresAt: Date.now() + POOL_CACHE_TTL_MS,
    hasAllVegan: options.hasAllVegan,
    hasAllWheelchair: options.hasAllWheelchair,
    results: options.results,
  });
}

function matchesTaggedFilters(options: {
  item: PlaceSearchResult;
  vegan?: VeganFilterMode;
  wheelchair?: WheelchairFilterMode;
  isDegraded: boolean;
}): boolean {
  const { item, vegan, wheelchair, isDegraded } = options;

  if (vegan === 'only' && item.vegan !== 'only') {
    return false;
  }

  if (vegan === 'yes' && wheelchair && !isDegraded && !item.vegan) {
    return false;
  }

  if (wheelchair === 'yes') {
    if (item.wheelchair === 'yes') {
      return true;
    }

    return isDegraded && item.wheelchair === undefined;
  }

  if (wheelchair === 'limited') {
    if (item.wheelchair === 'yes' || item.wheelchair === 'limited') {
      return true;
    }

    return isDegraded && item.wheelchair === undefined;
  }

  return true;
}

function applyFiltersAndSlice(options: {
  pool: PlaceSearchResult[];
  vegan?: VeganFilterMode;
  wheelchair?: WheelchairFilterMode;
  isDegraded: boolean;
  offset: number;
  limit: number;
}): PlaceSearchResult[] {
  const { pool, vegan, wheelchair, isDegraded, offset, limit } = options;
  const filtered = pool.filter((item) =>
    matchesTaggedFilters({ item, vegan, wheelchair, isDegraded })
  );
  return filtered.slice(offset, offset + limit);
}

async function appendSupplementCandidates(options: {
  fallbackTerms: string;
  searchLat?: number;
  searchLng?: number;
  bbox?: BoundingBox;
  lang: string;
  limit: number;
  overpassOk: boolean;
  hasVenueTerms: boolean;
  vegan?: VeganFilterMode;
  wheelchair?: WheelchairFilterMode;
  allCandidates: TaggedPlaceCandidate[];
  geocodeSearch: (opts: SearchPlacesOptions) => Promise<PlaceSearchOutcome>;
}): Promise<string | undefined> {
  if (!options.fallbackTerms) {
    return undefined;
  }

  const isWithinAreaRadius = (candidateLat: number, candidateLng: number): boolean => {
    if (options.hasVenueTerms || options.searchLat == null || options.searchLng == null) {
      return true;
    }

    if (!Number.isFinite(candidateLat) || !Number.isFinite(candidateLng)) {
      return false;
    }

    if (options.bbox) {
      const [south, west, north, east] = options.bbox;
      return (
        candidateLat >= south &&
        candidateLat <= north &&
        candidateLng >= west &&
        candidateLng <= east
      );
    }

    return (
      haversineDistance(options.searchLat, options.searchLng, candidateLat, candidateLng) <=
      MAX_AREA_SUPPLEMENT_DISTANCE_KM
    );
  };

  const nominatimOutcome = await fetchNominatimTaggedPlaces({
    query: options.fallbackTerms,
    lat: options.searchLat,
    lng: options.searchLng,
    bbox: options.bbox,
    lang: options.lang,
    vegan: options.vegan,
    wheelchair: options.wheelchair,
  });
  options.allCandidates.push(
    ...nominatimOutcome.candidates.filter((candidate) =>
      isWithinAreaRadius(candidate.place.lat, candidate.place.lng)
    )
  );

  if (options.overpassOk && options.allCandidates.length > 0 && !options.hasVenueTerms) {
    return undefined;
  }

  const fallbackOutcome = await options.geocodeSearch({
    q: options.fallbackTerms,
    lat: options.searchLat,
    lng: options.searchLng,
    bbox: options.bbox,
    limit: Math.max(options.limit, FALLBACK_FETCH_LIMIT),
    offset: 0,
    lang: options.lang,
  });

  for (const item of fallbackOutcome.results) {
    if (item.id && nominatimOutcome.excludedIds.has(item.id)) {
      continue;
    }

    if (isAdministrativeResult(item) || isStreetResult(item)) {
      continue;
    }

    if (!isWithinAreaRadius(item.lat, item.lng)) {
      continue;
    }

    const taggedItem: PlaceSearchResult =
      options.vegan && hasVeganNameSignal(item) ? { ...item, vegan: item.vegan ?? 'yes' } : item;
    options.allCandidates.push({
      place: taggedItem,
      searchMeta: (item.category || '').toLowerCase(),
      hasStreetAddress: Boolean(item.formatted_address && item.formatted_address.includes(',')),
    });
  }

  return fallbackOutcome.error;
}

function buildFallbackTerms(options: {
  cleanedQuery: string;
  categoryLabel?: string;
  vegan?: VeganFilterMode;
}): string {
  const { cleanedQuery, categoryLabel, vegan } = options;

  if (vegan) {
    return cleanedQuery ? `vegan ${cleanedQuery}` : `vegan ${categoryLabel || ''}`.trim();
  }

  return (cleanedQuery || categoryLabel || '').trim();
}

export async function searchOsmTaggedPlaces(
  options: SearchOsmTaggedPlacesOptions
): Promise<PlaceSearchOutcome> {
  const { vegan, wheelchair } = options;
  const parsed = parseLocationQuery(options.cleanedQuery);
  const hasCategoryTags = Boolean(parsed.category && parsed.category.tags.length > 0);

  if (!vegan && !wheelchair && !hasCategoryTags) {
    return { results: [] };
  }

  const poolKey = buildTaggedPoolCacheKey({
    cleanedQuery: parsed.cleaned,
    lat: options.lat,
    lng: options.lng,
    bbox: options.bbox,
    lang: options.lang,
    vegan,
    wheelchair,
  });

  const cachedPool = getTaggedPoolFromCache(poolKey, vegan, wheelchair);

  if (cachedPool) {
    return {
      results: applyFiltersAndSlice({
        pool: cachedPool,
        vegan,
        wheelchair,
        isDegraded: false,
        offset: options.offset,
        limit: options.limit,
      }),
    };
  }

  let searchLat = options.lat;
  let searchLng = options.lng;
  let venueTerms: string[] = [];

  if (parsed.strippedQuery) {
    const areaOutcome = await options.geocodeSearch({
      q: parsed.strippedQuery,
      lat: options.lat,
      lng: options.lng,
      limit: GEOCODE_PLACE_LIMIT,
      lang: options.lang,
    });
    const resolved = resolveTargetAreaFromGeocode(
      parsed,
      areaOutcome.results,
      options.lat,
      options.lng
    );
    searchLat = resolved.searchLat;
    searchLng = resolved.searchLng;
    venueTerms = resolved.venueTerms;
  }

  const activeBbox =
    !parsed.strippedQuery || (searchLat === options.lat && searchLng === options.lng)
      ? options.bbox
      : undefined;

  const allCandidates: TaggedPlaceCandidate[] = [];
  let overpassOutcome: OverpassFetchOutcome = { ok: false, results: [], reason: 'no_coords' };

  if (searchLat != null && searchLng != null) {
    overpassOutcome = await fetchOverpassTaggedPlaces({
      lat: searchLat,
      lng: searchLng,
      bbox: activeBbox,
      category: parsed.category,
      hasVenueTerms: venueTerms.length > 0,
      vegan,
      wheelchair,
    });

    if (overpassOutcome.ok) {
      const filteredOverpass =
        venueTerms.length > 0
          ? overpassOutcome.results.filter((item) => matchesAnyTerm(item, venueTerms))
          : overpassOutcome.results;
      allCandidates.push(...filteredOverpass);
    }
  }

  let fallbackError: string | undefined;
  const isPureCategorySearch = !vegan && !wheelchair;
  const needsSupplement = isPureCategorySearch
    ? !overpassOutcome.ok || allCandidates.length === 0
    : venueTerms.length > 0 ||
      !overpassOutcome.ok ||
      allCandidates.length < MIN_OVERPASS_RESULTS_BEFORE_SUPPLEMENT;

  if (needsSupplement) {
    const fallbackTerms = buildFallbackTerms({
      cleanedQuery: options.cleanedQuery,
      categoryLabel: parsed.category?.label,
      vegan,
    });

    fallbackError = await appendSupplementCandidates({
      fallbackTerms,
      searchLat,
      searchLng,
      bbox: activeBbox,
      lang: options.lang,
      limit: options.limit,
      overpassOk: overpassOutcome.ok,
      hasVenueTerms: venueTerms.length > 0,
      vegan,
      wheelchair,
      allCandidates,
      geocodeSearch: options.geocodeSearch,
    });
  }

  if (!overpassOutcome.ok && allCandidates.length === 0 && fallbackError) {
    return {
      results: [],
      error: `overpass:${overpassOutcome.reason ?? 'unknown'};${fallbackError}`,
    };
  }

  const deduplicated = deduplicateTaggedResults(allCandidates);
  const scoringParsed: ParsedLocationQuery = {
    ...parsed,
    cleanedTerms: venueTerms,
  };

  const scored = deduplicated.map((candidate) => ({
    place: candidate.place,
    score: scoreTaggedCandidate({
      candidate,
      parsed: scoringParsed,
      targetLat: searchLat,
      targetLng: searchLng,
      vegan,
      wheelchair,
    }),
  }));

  scored.sort((a, b) => b.score - a.score);
  const fullPool = scored.map((entry) => entry.place);
  const isDegradedOverpass = searchLat != null && searchLng != null && !overpassOutcome.ok;

  if (!isDegradedOverpass) {
    setTaggedPoolInCache({
      key: poolKey,
      results: fullPool,
      hasAllVegan: vegan !== 'only',
      hasAllWheelchair: wheelchair !== 'yes',
    });
  }

  const sliced = applyFiltersAndSlice({
    pool: fullPool,
    vegan,
    wheelchair,
    isDegraded: isDegradedOverpass,
    offset: options.offset,
    limit: options.limit,
  });

  return isDegradedOverpass ? { results: sliced, degraded: true } : { results: sliced };
}
