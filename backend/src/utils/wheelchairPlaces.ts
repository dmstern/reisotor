import {
  clearTaggedPoolCache,
  fetchOverpassTaggedPlaces,
  resetOverpassCooldown,
  searchOsmTaggedPlaces,
  type OverpassFetchOutcome,
  type SpotWheelchairStatus,
  type WheelchairFilterMode,
} from './osmTaggedPlaces.js';
import type { ParsedCategory, PlaceSearchOutcome, SearchPlacesOptions } from './places.js';

export { resetOverpassCooldown, type SpotWheelchairStatus, type WheelchairFilterMode };

export interface WheelchairIntentResult {
  hasWheelchairKeyword: boolean;
  impliedMode?: WheelchairFilterMode;
  queryWithoutWheelchair: string;
}

export interface SearchWheelchairPlacesOptions {
  rawQuery: string;
  queryWithoutWheelchair: string;
  lat?: number;
  lng?: number;
  limit: number;
  offset: number;
  lang: string;
  mode?: WheelchairFilterMode;
  geocodeSearch: (options: SearchPlacesOptions) => Promise<PlaceSearchOutcome>;
}

const WHEELCHAIR_KEYWORD_REGEX =
  /\b(?:barrierefrei\w*|barrierearm\w*|rollstuhlgerecht\w*|rollstuhlfreundlich\w*|stufenlos\w*|wheelchair[- ]?accessible|wheelchair[- ]?friendly|step[- ]?free)\b/i;
const LIMITED_WHEELCHAIR_REGEX =
  /\b(?:barrierearm\w*|(?:teilweise|eingeschränkt|bedingt|partially|limited)\s+(?:barrierefrei\w*|rollstuhlgerecht\w*|rollstuhlfreundlich\w*|stufenlos\w*|wheelchair[- ]?accessible|wheelchair[- ]?friendly|step[- ]?free))\b/i;
const WHEELCHAIR_STRIP_REGEX =
  /\b(?:(?:teilweise|eingeschränkt|bedingt|vollständig|voll|komplett|partially|limited|fully)\s+)?(?:barrierefrei\w*|barrierearm\w*|rollstuhlgerecht\w*|rollstuhlfreundlich\w*|stufenlos\w*|wheelchair[- ]?accessible|wheelchair[- ]?friendly|step[- ]?free)\b/gi;

export function clearWheelchairPoolCache(): void {
  clearTaggedPoolCache();
}

export function detectWheelchairIntent(rawQuery: string): WheelchairIntentResult {
  const trimmed = rawQuery.trim();

  if (!trimmed) {
    return { hasWheelchairKeyword: false, queryWithoutWheelchair: '' };
  }

  const hasWheelchairKeyword = WHEELCHAIR_KEYWORD_REGEX.test(trimmed);

  if (!hasWheelchairKeyword) {
    return { hasWheelchairKeyword: false, queryWithoutWheelchair: trimmed };
  }

  const isLimitedWheelchair = LIMITED_WHEELCHAIR_REGEX.test(trimmed);
  WHEELCHAIR_STRIP_REGEX.lastIndex = 0;
  const stripped = trimmed
    .replace(WHEELCHAIR_STRIP_REGEX, ' ')
    .replace(/[\s,]+/g, ' ')
    .trim();

  return {
    hasWheelchairKeyword: true,
    impliedMode: isLimitedWheelchair ? 'limited' : 'yes',
    queryWithoutWheelchair: stripped,
  };
}

export async function fetchOverpassWheelchairPlaces(options: {
  lat: number;
  lng: number;
  category?: ParsedCategory;
  hasVenueTerms: boolean;
  mode?: WheelchairFilterMode;
}): Promise<OverpassFetchOutcome> {
  return fetchOverpassTaggedPlaces({
    lat: options.lat,
    lng: options.lng,
    category: options.category,
    hasVenueTerms: options.hasVenueTerms,
    wheelchair: options.mode ?? 'yes',
  });
}

export async function searchWheelchairPlaces(
  options: SearchWheelchairPlacesOptions
): Promise<PlaceSearchOutcome> {
  return searchOsmTaggedPlaces({
    rawQuery: options.rawQuery,
    cleanedQuery: options.queryWithoutWheelchair,
    lat: options.lat,
    lng: options.lng,
    limit: options.limit,
    offset: options.offset,
    lang: options.lang,
    wheelchair: options.mode ?? 'yes',
    geocodeSearch: options.geocodeSearch,
  });
}
