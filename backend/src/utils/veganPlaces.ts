import { getEffectiveSetting } from '../instanceSettings.js';
import {
  formatAddress,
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

export interface VeganIntentResult {
  hasVeganKeyword: boolean;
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

interface OverpassFetchOutcome {
  ok: boolean;
  results: PlaceSearchResult[];
  reason?: string;
}

const DEFAULT_OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
const OVERPASS_TIMEOUT_MS = 4500;
const OVERPASS_COOLDOWN_MS = 2 * 60 * 1000;
const OVERPASS_USER_AGENT = 'Reisotor/2.4 (https://github.com/dmstern/reisotor)';
const DEFAULT_RADIUS_METERS = 15000;
const BROAD_RADIUS_METERS = 10000;
const OVERPASS_MAX_ELEMENTS = 80;
const OVERPASS_BROAD_MAX_ELEMENTS = 60;
const OVERPASS_QUERY_TIMEOUT_SECONDS = 10;
const GEOCODE_PLACE_LIMIT = 5;
const FALLBACK_FETCH_LIMIT = 10;
const DUPLICATE_COORD_EPSILON_DEG = 0.0005;
const HTTP_FORBIDDEN = 403;
const HTTP_TOO_MANY_REQUESTS = 429;
const HTTP_SERVER_ERROR = 500;
const SCORE_VEGAN_ONLY_BONUS = 30;
const SCORE_VEGAN_YES_BONUS = 25;
const MAX_LATITUDE = 90;
const MAX_LONGITUDE = 180;
const MIN_ADMIN_PREFIX_MATCH_LEN = 4;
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

const VEGAN_KEYWORD_REGEX = /\b(?:vegane[rnms]?|vegan|plant-based|plantbased)\b/gi;

let overpassCooldownUntil = 0;
let overpassCooldownUrl = '';

export function resetOverpassCooldown(): void {
  overpassCooldownUntil = 0;
  overpassCooldownUrl = '';
}

function isOverpassInCooldown(url: string): boolean {
  return overpassCooldownUrl === url && Date.now() < overpassCooldownUntil;
}

function markOverpassUnavailable(url: string): void {
  overpassCooldownUrl = url;
  overpassCooldownUntil = Date.now() + OVERPASS_COOLDOWN_MS;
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

  VEGAN_KEYWORD_REGEX.lastIndex = 0;
  const hasVeganKeyword = VEGAN_KEYWORD_REGEX.test(trimmed);

  if (!hasVeganKeyword) {
    return { hasVeganKeyword: false, queryWithoutVegan: trimmed };
  }

  VEGAN_KEYWORD_REGEX.lastIndex = 0;
  const stripped = trimmed
    .replace(VEGAN_KEYWORD_REGEX, ' ')
    .replace(/[\s,]+/g, ' ')
    .trim();

  return {
    hasVeganKeyword: true,
    queryWithoutVegan: stripped,
  };
}

function escapeOverpassValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function buildCategoryFilterClauses(
  category: ParsedCategory | undefined,
  requireName: boolean
): string[] {
  const nameFilter = requireName ? '["name"]' : '';

  if (!category || category.tags.length === 0) {
    return [
      `nwr["diet:vegan"~"^(only|yes)$"]${nameFilter}`,
      `nwr["cuisine"~"(^|;)vegan(;|$)",i]["diet:vegan"!="no"]${nameFilter}`,
    ];
  }

  const clauses: string[] = [];

  for (const tag of category.tags) {
    const safeKey = escapeOverpassValue(tag.key);
    const tagExpr = tag.value
      ? `["${safeKey}"="${escapeOverpassValue(tag.value)}"]`
      : `["${safeKey}"]`;

    clauses.push(`nwr["diet:vegan"~"^(only|yes)$"]${tagExpr}${nameFilter}`);
    clauses.push(`nwr["cuisine"~"(^|;)vegan(;|$)",i]["diet:vegan"!="no"]${tagExpr}${nameFilter}`);
  }

  if (category.label === 'Eiscafé') {
    clauses.push(`nwr["diet:vegan"~"^(only|yes)$"]["cuisine"~"ice_cream",i]${nameFilter}`);
  }

  return clauses;
}

function buildOverpassQuery(options: {
  lat: number;
  lng: number;
  category?: ParsedCategory;
  requireName: boolean;
  radiusMeters: number;
  maxElements: number;
}): string {
  const { lat, lng, category, requireName, radiusMeters, maxElements } = options;
  const around = `(around:${radiusMeters},${lat},${lng})`;
  const clauses = buildCategoryFilterClauses(category, requireName);
  const bodyLines = clauses.map((clause) => `  ${clause}${around};`).join('\n');

  return `[out:json][timeout:${OVERPASS_QUERY_TIMEOUT_SECONDS}];\n(\n${bodyLines}\n);\nout center tags ${maxElements};`;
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

function mapOverpassElements(elements: OverpassElement[]): PlaceSearchResult[] {
  const results: PlaceSearchResult[] = [];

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

    results.push({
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
      postcode: tags['addr:postcode'],
      vegan: veganStatus,
    });
  }

  return results;
}

export async function fetchOverpassVeganPlaces(options: {
  lat: number;
  lng: number;
  category?: ParsedCategory;
  hasVenueTerms: boolean;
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

  const baseUrl =
    getEffectiveSetting('overpass_api_url', 'OVERPASS_API_URL', DEFAULT_OVERPASS_URL).trim() ||
    DEFAULT_OVERPASS_URL;
  let parsedUrl: URL;

  try {
    parsedUrl = new URL(baseUrl);
  } catch {
    return { ok: false, results: [], reason: 'invalid_url' };
  }

  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    return { ok: false, results: [], reason: 'invalid_url' };
  }

  const normalizedUrl = parsedUrl.toString();

  if (isOverpassInCooldown(normalizedUrl)) {
    return { ok: false, results: [], reason: 'cooldown' };
  }

  const isBroadSearch = !options.category && !options.hasVenueTerms;
  const overpassQuery = buildOverpassQuery({
    lat: options.lat,
    lng: options.lng,
    category: options.category,
    requireName: isBroadSearch,
    radiusMeters: isBroadSearch ? BROAD_RADIUS_METERS : DEFAULT_RADIUS_METERS,
    maxElements: isBroadSearch ? OVERPASS_BROAD_MAX_ELEMENTS : OVERPASS_MAX_ELEMENTS,
  });

  try {
    const response = await fetch(normalizedUrl, {
      method: 'POST',
      signal: AbortSignal.timeout(OVERPASS_TIMEOUT_MS),
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'User-Agent': OVERPASS_USER_AGENT,
        Accept: 'application/json',
      },
      body: `data=${encodeURIComponent(overpassQuery)}`,
    });

    if (!response.ok) {
      if (shouldTripOverpassCooldown(response.status)) {
        markOverpassUnavailable(normalizedUrl);
      }

      return { ok: false, results: [], reason: `http_${response.status}` };
    }

    const data = (await response.json()) as OverpassResponse;

    if (!data || !Array.isArray(data.elements)) {
      return { ok: false, results: [], reason: 'invalid_json' };
    }

    return { ok: true, results: mapOverpassElements(data.elements) };
  } catch (err: unknown) {
    markOverpassUnavailable(normalizedUrl);
    const isTimeout =
      (err instanceof DOMException && err.name === 'TimeoutError') ||
      (err instanceof Error && err.name === 'TimeoutError');
    return { ok: false, results: [], reason: isTimeout ? 'timeout' : 'network' };
  }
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

function matchesAnyTerm(place: PlaceSearchResult, terms: string[]): boolean {
  if (terms.length === 0) {
    return true;
  }

  const haystack = `${place.name} ${place.formatted_address || place.address}`.toLowerCase();
  return terms.some((term) => haystack.includes(term));
}

function hasVeganNameSignal(place: PlaceSearchResult): boolean {
  return VEGAN_NAME_SIGNAL_REGEX.test(place.name);
}

function deduplicateVeganResults(candidates: PlaceSearchResult[]): PlaceSearchResult[] {
  const result: PlaceSearchResult[] = [];

  for (const candidate of candidates) {
    const existingIdx = result.findIndex((existing) => {
      if (candidate.id && existing.id && candidate.id === existing.id) {
        return true;
      }

      const latDiff = Math.abs(existing.lat - candidate.lat);
      const lngDiff = Math.abs(existing.lng - candidate.lng);

      if (latDiff < DUPLICATE_COORD_EPSILON_DEG && lngDiff < DUPLICATE_COORD_EPSILON_DEG) {
        const nameA = existing.name.toLowerCase().trim();
        const nameB = candidate.name.toLowerCase().trim();
        return nameA === nameB || nameA.includes(nameB) || nameB.includes(nameA);
      }

      return false;
    });

    if (existingIdx === -1) {
      result.push(candidate);
      continue;
    }

    const existing = result[existingIdx];

    if (!existing.vegan && candidate.vegan) {
      result[existingIdx] = candidate;
    } else if (existing.vegan === 'yes' && candidate.vegan === 'only') {
      result[existingIdx] = candidate;
    }
  }

  return result;
}

function scoreVeganCandidate(
  place: PlaceSearchResult,
  parsed: ParsedLocationQuery,
  targetLat?: number,
  targetLng?: number
): number {
  let score = scorePlace(place, parsed, targetLat, targetLng);

  if (place.vegan === 'only') {
    score += SCORE_VEGAN_ONLY_BONUS;
  } else if (place.vegan === 'yes') {
    score += SCORE_VEGAN_YES_BONUS;
  }

  return score;
}

export async function searchVeganPlaces(
  options: SearchVeganPlacesOptions
): Promise<PlaceSearchOutcome> {
  const parsed = parseLocationQuery(options.queryWithoutVegan);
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

  const allCandidates: PlaceSearchResult[] = [];
  let overpassOutcome: OverpassFetchOutcome = { ok: false, results: [], reason: 'no_coords' };

  if (searchLat != null && searchLng != null) {
    overpassOutcome = await fetchOverpassVeganPlaces({
      lat: searchLat,
      lng: searchLng,
      category: parsed.category,
      hasVenueTerms: venueTerms.length > 0,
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
  const hasOverpassCandidates = allCandidates.length > 0;

  if (venueTerms.length > 0 || !overpassOutcome.ok || !hasOverpassCandidates) {
    const fallbackTerms = options.queryWithoutVegan
      ? `vegan ${options.queryWithoutVegan}`
      : `vegan ${parsed.category?.label || ''}`.trim();

    if (fallbackTerms) {
      const fallbackLimit = hasOverpassCandidates
        ? FALLBACK_FETCH_LIMIT
        : Math.max(options.limit, FALLBACK_FETCH_LIMIT);
      const fallbackOffset = hasOverpassCandidates ? 0 : options.offset;
      const fallbackOutcome = await options.geocodeSearch({
        q: fallbackTerms,
        lat: searchLat,
        lng: searchLng,
        limit: fallbackLimit,
        offset: fallbackOffset,
        lang: options.lang,
      });

      if (fallbackOutcome.error) {
        fallbackError = fallbackOutcome.error;
      }

      for (const item of fallbackOutcome.results) {
        if (isAdministrativeResult(item) || isStreetResult(item)) {
          continue;
        }

        const taggedItem: PlaceSearchResult = hasVeganNameSignal(item)
          ? { ...item, vegan: item.vegan ?? 'yes' }
          : item;
        allCandidates.push(taggedItem);
      }
    }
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

  const scored = deduplicated.map((place) => ({
    place,
    score: scoreVeganCandidate(place, scoringParsed, searchLat, searchLng),
  }));

  scored.sort((a, b) => b.score - a.score);
  const sliceStart = hasOverpassCandidates ? options.offset : 0;
  const pagedResults = scored
    .slice(sliceStart, sliceStart + options.limit)
    .map((entry) => entry.place);

  return { results: pagedResults };
}
