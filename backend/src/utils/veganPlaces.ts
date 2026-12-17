import {
  clearTaggedPoolCache,
  fetchOverpassTaggedPlaces,
  resetOverpassCooldown,
  searchOsmTaggedPlaces,
  type OverpassFetchOutcome,
  type SpotVeganStatus,
  type VeganFilterMode,
} from './osmTaggedPlaces.js';
import type { ParsedCategory, PlaceSearchOutcome, SearchPlacesOptions } from './places.js';

export { resetOverpassCooldown, type SpotVeganStatus, type VeganFilterMode };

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

const VEGAN_KEYWORD_REGEX = /\b(?:vegane[rnms]?|vegan|plant-based|plantbased)\b/i;
const STRICT_VEGAN_REGEX =
  /\b(?:rein\s+vegane?[rnms]?|100\s*%\s*vegane?[rnms]?|strictly\s+vegan|pure(?:ly)?\s+vegan|vegan[-\s]+only)\b/i;
const VEGAN_STRIP_REGEX =
  /\b(?:(?:rein|strictly|pure(?:ly)?)\s+|100\s*%\s*)?(?:vegane[rnms]?|vegan|plant-based|plantbased)(?:[-\s]+only)?\b/gi;

export function clearVeganPoolCache(): void {
  clearTaggedPoolCache();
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

export async function fetchOverpassVeganPlaces(options: {
  lat: number;
  lng: number;
  category?: ParsedCategory;
  hasVenueTerms: boolean;
  mode?: VeganFilterMode;
}): Promise<OverpassFetchOutcome> {
  return fetchOverpassTaggedPlaces({
    lat: options.lat,
    lng: options.lng,
    category: options.category,
    hasVenueTerms: options.hasVenueTerms,
    vegan: options.mode ?? 'yes',
  });
}

export async function searchVeganPlaces(
  options: SearchVeganPlacesOptions
): Promise<PlaceSearchOutcome> {
  return searchOsmTaggedPlaces({
    rawQuery: options.rawQuery,
    cleanedQuery: options.queryWithoutVegan,
    lat: options.lat,
    lng: options.lng,
    limit: options.limit,
    offset: options.offset,
    lang: options.lang,
    vegan: options.mode ?? 'yes',
    geocodeSearch: options.geocodeSearch,
  });
}
