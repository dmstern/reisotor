import { getEffectiveSetting } from '../instanceSettings.js';
import {
  formatAddress,
  haversineDistance,
  mapOsmToCategory,
  parseLocationQuery,
  scorePlace,
  type ParsedCategory,
  type ParsedLocationQuery,
  type PlaceSearchOutcome,
  type PlaceSearchResult,
  type SearchPlacesOptions,
} from './places.js';

export type SpotVeganStatus = 'only' | 'yes';
export type VeganFilterMode = 'only' | 'yes';

export interface VeganIntentResult {
  hasVeganKeyword: boolean;
  impliedMode?: VeganFilterMode;
  queryWithoutVegan: string;
}

export interface SearchVeganPlacesOptions {
  rawQuery: string;
  queryWithoutVegan: string;
  lat?: number;
  lng?: number;
  limit: number;
  offset: number;
  lang: string;
  mode?: VeganFilterMode;
  geocodeSearch: (options: SearchPlacesOptions) => Promise<PlaceSearchOutcome>;
}

interface OverpassElement {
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

interface VeganCandidate {
  place: PlaceSearchResult;
  searchMeta: string;
  hasStreetAddress: boolean;
}

interface OverpassFetchOutcome {
  ok: boolean;
  results: VeganCandidate[];
  reason?: string;
}

interface NominatimVeganPlace {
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

interface VeganPoolCacheEntry {
  expiresAt: number;
  poolComplete: boolean;
  results: PlaceSearchResult[];
}

const DEFAULT_OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
const FALLBACK_OVERPASS_MIRRORS = ['https://overpass.openstreetmap.fr/api/interpreter'] as const;
const DEFAULT_NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
const OVERPASS_TIMEOUT_MS = 6000;
const NOMINATIM_TIMEOUT_MS = 4500;
const OVERPASS_COOLDOWN_MS = 90_000;
const OVERPASS_HEDGE_DELAY_MS = 1400;
const OVERPASS_USER_AGENT = 'Reisotor/2.4 (https://github.com/dmstern/reisotor)';
const NOMINATIM_USER_AGENT = 'Reisotor/2.4 (https://github.com/dmstern/reisotor)';
const DEFAULT_BBOX_RADIUS_METERS = 12000;
const BROAD_BBOX_RADIUS_METERS = 9000;
const METERS_PER_DEGREE_LAT = 111_320;
const MIN_COS_LAT = 0.1;
const BBOX_COORD_PRECISION = 5;
const OVERPASS_ONLY_LIMIT = 100;
const OVERPASS_YES_LIMIT = 150;
const OVERPASS_ONLY_SOLO_LIMIT = 120;
const OVERPASS_QUERY_TIMEOUT_SECONDS = 8;
const GEOCODE_PLACE_LIMIT = 5;
const FALLBACK_FETCH_LIMIT = 10;
const NOMINATIM_VEGAN_LIMIT = 25;
const NOMINATIM_VIEWBOX_DELTA_DEG = 0.35;
const MIN_OVERPASS_RESULTS_BEFORE_SUPPLEMENT = 10;
const MAX_AREA_SUPPLEMENT_DISTANCE_KM = 50;
const DUPLICATE_COORD_EPSILON_DEG = 0.0005;
const HTTP_FORBIDDEN = 403;
const HTTP_TOO_MANY_REQUESTS = 429;
const HTTP_SERVER_ERROR = 500;
const SCORE_VEGAN_ONLY_BONUS = 30;
const SCORE_VEGAN_YES_BONUS = 25;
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

const VEGAN_KEYWORD_REGEX = /\b(?:vegane[rnms]?|vegan|plant-based|plantbased)\b/i;
const STRICT_VEGAN_REGEX =
  /\b(?:rein\s+vegane?[rnms]?|100\s*%\s*vegane?[rnms]?|strictly\s+vegan|pure(?:ly)?\s+vegan|vegan[-\s]+only)\b/i;
const VEGAN_STRIP_REGEX =
  /\b(?:(?:rein|strictly|pure(?:ly)?)\s+|100\s*%\s*)?(?:vegane[rnms]?|vegan|plant-based|plantbased)(?:[-\s]+only)?\b/gi;

const overpassCooldownByUrl = new Map<string, number>();
const veganPoolCache = new Map<string, VeganPoolCacheEntry>();

export function clearVeganPoolCache(): void {
  veganPoolCache.clear();
}

export function resetOverpassCooldown(): void {
  overpassCooldownByUrl.clear();
  clearVeganPoolCache();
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

export function detectVeganIntent(rawQuery: string): VeganIntentResult {
  const trimmed = rawQuery.trim();

  if (!trimmed) {
    return { hasVeganKeyword: false, queryWithoutVegan: '' };
  }

  const hasVeganKeyword = VEGAN_KEYWORD_REGEX.test(trimmed);

  if (!hasVeganKeyword) {
    return { hasVeganKeyword: false, queryWithoutVegan: trimmed };
  }

  const isStrictVegan = STRICT_VEGAN_REGEX.test(trimmed);
  VEGAN_STRIP_REGEX.lastIndex = 0;
  const stripped = trimmed
    .replace(VEGAN_STRIP_REGEX, ' ')
    .replace(/[\s,]+/g, ' ')
    .trim();

  if (isStrictVegan) {
    return {
      hasVeganKeyword: true,
      impliedMode: 'only',
      queryWithoutVegan: stripped,
    };
  }

  return {
    hasVeganKeyword: true,
    queryWithoutVegan: stripped,
  };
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

function buildTagFilterClauses(options: {
  dietMode: 'only' | 'yes';
  bbox: string;
  category?: ParsedCategory;
  requireName: boolean;
}): string[] {
  const { dietMode, bbox, category, requireName } = options;
  const nameFilter = requireName ? '["name"]' : '';

  if (!category || category.tags.length === 0) {
    if (dietMode === 'only') {
      return [`  nw["diet:vegan"="only"]${nameFilter}(${bbox});`];
    }

    return [
      `  nw["diet:vegan"="yes"]${nameFilter}(${bbox});`,
      `  nw["cuisine"="vegan"]["diet:vegan"!="no"]["diet:vegan"!="only"]${nameFilter}(${bbox});`,
    ];
  }

  const clauses: string[] = [];

  for (const tag of category.tags) {
    const safeKey = escapeOverpassValue(tag.key);
    const tagExpr = tag.value
      ? `["${safeKey}"="${escapeOverpassValue(tag.value)}"]`
      : `["${safeKey}"]`;

    if (dietMode === 'only') {
      clauses.push(`  nw["diet:vegan"="only"]${tagExpr}${nameFilter}(${bbox});`);
    } else {
      clauses.push(`  nw["diet:vegan"="yes"]${tagExpr}${nameFilter}(${bbox});`);
      clauses.push(
        `  nw["cuisine"="vegan"]["diet:vegan"!="no"]["diet:vegan"!="only"]${tagExpr}${nameFilter}(${bbox});`
      );
    }
  }

  if (category.label === 'Eiscafé') {
    const iceDietExpr = dietMode === 'only' ? '["diet:vegan"="only"]' : '["diet:vegan"="yes"]';
    clauses.push(`  nw${iceDietExpr}["cuisine"="ice_cream"]${nameFilter}(${bbox});`);
  }

  return clauses;
}

function buildOverpassQuery(options: {
  lat: number;
  lng: number;
  category?: ParsedCategory;
  requireName: boolean;
  radiusMeters: number;
  mode: VeganFilterMode;
}): string {
  const { lat, lng, category, requireName, radiusMeters, mode } = options;
  const bbox = computeOverpassBbox(lat, lng, radiusMeters);
  const onlyClauses = buildTagFilterClauses({
    dietMode: 'only',
    bbox,
    category,
    requireName,
  });

  if (mode === 'only') {
    return `[out:json][timeout:${OVERPASS_QUERY_TIMEOUT_SECONDS}];\n(\n${onlyClauses.join('\n')}\n);\nout center tags ${OVERPASS_ONLY_SOLO_LIMIT};`;
  }

  const yesClauses = buildTagFilterClauses({
    dietMode: 'yes',
    bbox,
    category,
    requireName,
  });

  return [
    `[out:json][timeout:${OVERPASS_QUERY_TIMEOUT_SECONDS}];`,
    `(\n${onlyClauses.join('\n')}\n)->.only;`,
    `.only out center tags ${OVERPASS_ONLY_LIMIT};`,
    `(\n${yesClauses.join('\n')}\n)->.yes;`,
    `.yes out center tags ${OVERPASS_YES_LIMIT};`,
  ].join('\n');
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
    const value = tags[key];

    if (value && value.trim()) {
      return { osmKey: key, osmValue: value.trim() };
    }
  }

  return {};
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

function mapOverpassElements(elements: OverpassElement[]): VeganCandidate[] {
  const results: VeganCandidate[] = [];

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
    const veganStatus: SpotVeganStatus =
      tags['diet:vegan']?.trim().toLowerCase() === 'only' ? 'only' : 'yes';
    const searchMeta = [tags.cuisine, tags.description, tags['diet:vegan:description'], category]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    results.push({
      place: {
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
        vegan: veganStatus,
      },
      searchMeta,
      hasStreetAddress,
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

async function fetchSingleOverpassEndpoint(
  endpointUrl: string,
  overpassQuery: string,
  externalSignal?: AbortSignal
): Promise<OverpassFetchOutcome> {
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

      return { ok: false, results: [], reason: `http_${response.status}` };
    }

    const data = (await response.json()) as OverpassResponse;

    if (!data || !Array.isArray(data.elements)) {
      markOverpassUnavailable(endpointUrl);
      return { ok: false, results: [], reason: 'invalid_json' };
    }

    return { ok: true, results: mapOverpassElements(data.elements) };
  } catch (err: unknown) {
    if (externalSignal?.aborted) {
      return { ok: false, results: [], reason: 'aborted' };
    }

    markOverpassUnavailable(endpointUrl);
    const isTimeout =
      (err instanceof DOMException && err.name === 'TimeoutError') ||
      (err instanceof Error && err.name === 'TimeoutError');
    return { ok: false, results: [], reason: isTimeout ? 'timeout' : 'network' };
  }
}

async function fetchWithStaggeredMirrors(
  endpoints: string[],
  overpassQuery: string
): Promise<OverpassFetchOutcome> {
  if (endpoints.length === 1) {
    return fetchSingleOverpassEndpoint(endpoints[0], overpassQuery);
  }

  const [primaryUrl, mirrorUrl] = endpoints;
  const primaryController = new AbortController();
  const mirrorController = new AbortController();
  let hedgeTimer: ReturnType<typeof setTimeout> | null = null;
  let mirrorPromise: Promise<OverpassFetchOutcome> | null = null;

  const startMirror = () => {
    if (!mirrorPromise) {
      mirrorPromise = fetchSingleOverpassEndpoint(
        mirrorUrl,
        overpassQuery,
        mirrorController.signal
      );
    }

    return mirrorPromise;
  };

  const primaryPromise = fetchSingleOverpassEndpoint(
    primaryUrl,
    overpassQuery,
    primaryController.signal
  );

  try {
    const firstWinner = await new Promise<{
      source: 'primary' | 'mirror';
      outcome: OverpassFetchOutcome;
    }>((resolve) => {
      let settled = false;

      const finish = (source: 'primary' | 'mirror', outcome: OverpassFetchOutcome) => {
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

export async function fetchOverpassVeganPlaces(options: {
  lat: number;
  lng: number;
  category?: ParsedCategory;
  hasVenueTerms: boolean;
  mode?: VeganFilterMode;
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
  const overpassQuery = buildOverpassQuery({
    lat: options.lat,
    lng: options.lng,
    category: options.category,
    requireName: isBroadSearch,
    radiusMeters: isBroadSearch ? BROAD_BBOX_RADIUS_METERS : DEFAULT_BBOX_RADIUS_METERS,
    mode: options.mode ?? 'yes',
  });

  return fetchWithStaggeredMirrors(orderedEndpoints, overpassQuery);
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

function matchesAnyTerm(candidate: VeganCandidate, terms: string[]): boolean {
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

function formatNominatimVeganAddress(item: NominatimVeganPlace): string {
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

async function fetchNominatimVeganPlaces(options: {
  query: string;
  lat?: number;
  lng?: number;
  lang: string;
}): Promise<{ candidates: VeganCandidate[]; excludedIds: Set<string> }> {
  const emptyResult = { candidates: [] as VeganCandidate[], excludedIds: new Set<string>() };

  if (getEffectiveSetting('nominatim_enabled', 'NOMINATIM_ENABLED', 'true') === 'false') {
    return emptyResult;
  }

  const baseUrl =
    getEffectiveSetting('nominatim_api_url', 'NOMINATIM_API_URL', DEFAULT_NOMINATIM_URL).trim() ||
    DEFAULT_NOMINATIM_URL;
  let url: URL;

  try {
    url = new URL(baseUrl);
  } catch {
    return emptyResult;
  }

  url.searchParams.set('q', options.query);
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('addressdetails', '1');
  url.searchParams.set('extratags', '1');
  url.searchParams.set('limit', String(NOMINATIM_VEGAN_LIMIT));

  if (options.lang) {
    url.searchParams.set('accept-language', options.lang);
  }

  if (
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

    const data = (await response.json()) as NominatimVeganPlace[];

    if (!Array.isArray(data)) {
      return emptyResult;
    }

    const candidates: VeganCandidate[] = [];
    const excludedIds = new Set<string>();

    for (const item of data) {
      const latNum = Number(item.lat);
      const lngNum = Number(item.lon);

      if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) {
        continue;
      }

      const osmTypePrefix = item.osm_type ? item.osm_type.charAt(0).toUpperCase() : undefined;
      const id =
        osmTypePrefix && item.osm_id != null ? `${osmTypePrefix}${item.osm_id}` : undefined;
      const dietVegan = item.extratags?.['diet:vegan']?.trim().toLowerCase();

      if (dietVegan === 'no') {
        if (id) {
          excludedIds.add(id);
        }

        continue;
      }

      const name = item.name?.trim() || item.display_name?.split(',')[0]?.trim() || '';

      if (!name) {
        continue;
      }

      const formattedAddress = formatNominatimVeganAddress(item) || name;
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
        city:
          item.address?.city ||
          item.address?.town ||
          item.address?.village ||
          item.address?.hamlet ||
          item.address?.suburb,
        country: item.address?.country,
        countryCode: item.address?.country_code
          ? item.address.country_code.toUpperCase()
          : undefined,
        postcode: item.address?.postcode,
      };

      if (isAdministrativeResult(place) || isStreetResult(place)) {
        continue;
      }

      if (dietVegan === 'only') {
        place.vegan = 'only';
      } else if (dietVegan === 'yes' || dietVegan === 'limited' || hasVeganNameSignal(place)) {
        place.vegan = 'yes';
      }

      const searchMeta = [item.extratags?.cuisine, category]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      candidates.push({
        place,
        searchMeta,
        hasStreetAddress: Boolean(item.address?.road?.trim()),
      });
    }

    return { candidates, excludedIds };
  } catch {
    return emptyResult;
  }
}

function deduplicateVeganResults(candidates: VeganCandidate[]): VeganCandidate[] {
  const result: VeganCandidate[] = [];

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

    const existing = result[existingIdx];

    if (!existing.place.vegan && candidate.place.vegan) {
      result[existingIdx] = candidate;
    } else if (existing.place.vegan === 'yes' && candidate.place.vegan === 'only') {
      result[existingIdx] = candidate;
    }
  }

  return result;
}

function scoreVeganCandidate(
  candidate: VeganCandidate,
  parsed: ParsedLocationQuery,
  targetLat?: number,
  targetLng?: number
): number {
  const { place, hasStreetAddress } = candidate;
  let score = scorePlace(place, parsed, targetLat, targetLng);

  if (place.vegan === 'only') {
    score += SCORE_VEGAN_ONLY_BONUS;
  } else if (place.vegan === 'yes') {
    score += SCORE_VEGAN_YES_BONUS;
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

function buildVeganPoolCacheKey(options: {
  cleanedQuery: string;
  lat?: number;
  lng?: number;
  lang: string;
}): string {
  const latStr =
    options.lat != null && Number.isFinite(options.lat)
      ? options.lat.toFixed(POOL_COORD_PRECISION)
      : '';
  const lngStr =
    options.lng != null && Number.isFinite(options.lng)
      ? options.lng.toFixed(POOL_COORD_PRECISION)
      : '';
  return `${options.cleanedQuery.toLowerCase()}|${latStr}|${lngStr}|${options.lang}`;
}

function getVeganPoolFromCache(key: string, mode: VeganFilterMode): PlaceSearchResult[] | null {
  const entry = veganPoolCache.get(key);

  if (!entry) {
    return null;
  }

  if (Date.now() > entry.expiresAt) {
    veganPoolCache.delete(key);
    return null;
  }

  if (!entry.poolComplete && mode !== 'only') {
    return null;
  }

  veganPoolCache.delete(key);
  veganPoolCache.set(key, entry);
  return entry.results;
}

function setVeganPoolInCache(
  key: string,
  results: PlaceSearchResult[],
  poolComplete: boolean
): void {
  if (veganPoolCache.size >= MAX_POOL_CACHE_ENTRIES) {
    const oldestKey = veganPoolCache.keys().next().value;

    if (oldestKey !== undefined) {
      veganPoolCache.delete(oldestKey);
    }
  }

  veganPoolCache.set(key, {
    expiresAt: Date.now() + POOL_CACHE_TTL_MS,
    poolComplete,
    results,
  });
}

function applyModeAndSlice(
  pool: PlaceSearchResult[],
  mode: VeganFilterMode,
  offset: number,
  limit: number
): PlaceSearchResult[] {
  const filtered = mode === 'only' ? pool.filter((item) => item.vegan === 'only') : pool;
  return filtered.slice(offset, offset + limit);
}

async function appendSupplementCandidates(options: {
  fallbackTerms: string;
  searchLat?: number;
  searchLng?: number;
  lang: string;
  limit: number;
  overpassOk: boolean;
  hasVenueTerms: boolean;
  allCandidates: VeganCandidate[];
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

    return (
      haversineDistance(options.searchLat, options.searchLng, candidateLat, candidateLng) <=
      MAX_AREA_SUPPLEMENT_DISTANCE_KM
    );
  };

  const nominatimOutcome = await fetchNominatimVeganPlaces({
    query: options.fallbackTerms,
    lat: options.searchLat,
    lng: options.searchLng,
    lang: options.lang,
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

    const taggedItem: PlaceSearchResult = hasVeganNameSignal(item)
      ? { ...item, vegan: item.vegan ?? 'yes' }
      : item;
    options.allCandidates.push({
      place: taggedItem,
      searchMeta: (item.category || '').toLowerCase(),
      hasStreetAddress: Boolean(item.formatted_address && item.formatted_address.includes(',')),
    });
  }

  return fallbackOutcome.error;
}

export async function searchVeganPlaces(
  options: SearchVeganPlacesOptions
): Promise<PlaceSearchOutcome> {
  const mode: VeganFilterMode = options.mode ?? 'yes';
  const parsed = parseLocationQuery(options.queryWithoutVegan);
  const poolKey = buildVeganPoolCacheKey({
    cleanedQuery: parsed.cleaned,
    lat: options.lat,
    lng: options.lng,
    lang: options.lang,
  });

  const cachedPool = getVeganPoolFromCache(poolKey, mode);

  if (cachedPool) {
    return { results: applyModeAndSlice(cachedPool, mode, options.offset, options.limit) };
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

  const allCandidates: VeganCandidate[] = [];
  let overpassOutcome: OverpassFetchOutcome = { ok: false, results: [], reason: 'no_coords' };

  if (searchLat != null && searchLng != null) {
    overpassOutcome = await fetchOverpassVeganPlaces({
      lat: searchLat,
      lng: searchLng,
      category: parsed.category,
      hasVenueTerms: venueTerms.length > 0,
      mode,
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
  const needsSupplement =
    venueTerms.length > 0 ||
    !overpassOutcome.ok ||
    allCandidates.length < MIN_OVERPASS_RESULTS_BEFORE_SUPPLEMENT;

  if (needsSupplement) {
    const fallbackTerms = options.queryWithoutVegan
      ? `vegan ${options.queryWithoutVegan}`
      : `vegan ${parsed.category?.label || ''}`.trim();

    fallbackError = await appendSupplementCandidates({
      fallbackTerms,
      searchLat,
      searchLng,
      lang: options.lang,
      limit: options.limit,
      overpassOk: overpassOutcome.ok,
      hasVenueTerms: venueTerms.length > 0,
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

  const deduplicated = deduplicateVeganResults(allCandidates);
  const scoringParsed: ParsedLocationQuery = {
    ...parsed,
    cleanedTerms: venueTerms,
  };

  const scored = deduplicated.map((candidate) => ({
    place: candidate.place,
    score: scoreVeganCandidate(candidate, scoringParsed, searchLat, searchLng),
  }));

  scored.sort((a, b) => b.score - a.score);
  const fullPool = scored.map((entry) => entry.place);
  const isDegradedOverpass = searchLat != null && searchLng != null && !overpassOutcome.ok;

  if (!isDegradedOverpass) {
    setVeganPoolInCache(poolKey, fullPool, mode !== 'only');
  }

  const sliced = applyModeAndSlice(fullPool, mode, options.offset, options.limit);

  return isDegradedOverpass ? { results: sliced, degraded: true } : { results: sliced };
}
