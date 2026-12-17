import { parseLatLngFromMapsLink, type LatLng } from './googleMaps';

/** Unterstützte Ortsportal-Provider (#974 HappyCow, #977 Wheelmap). */
export type PlaceLinkProvider = 'happycow' | 'wheelmap';

export type LocationInputType = 'empty' | 'maps_link' | 'booking_link' | 'place_link' | 'query';

export interface EmptyLocationInput {
  type: 'empty';
}

export interface MapsLinkLocationInput {
  type: 'maps_link';
  url: string;
  coords: LatLng | null;
  isShortlink: boolean;
}

export interface BookingLinkLocationInput {
  type: 'booking_link';
  url: string;
}

export interface PlaceLinkLocationInput {
  type: 'place_link';
  url: string;
  provider: PlaceLinkProvider;
  providerLabel: string;
}

export interface QueryLocationInput {
  type: 'query';
  query: string;
}

export type LocationInputClassification =
  | EmptyLocationInput
  | MapsLinkLocationInput
  | BookingLinkLocationInput
  | PlaceLinkLocationInput
  | QueryLocationInput;

const MAPS_SHORTLINK_REGEX =
  /(?:maps\.app\.goo\.gl|goo\.gl\/maps|maps\.apple\.com\/p\/|bit\.ly\/|tinyurl\.com\/)/i;

const MAPS_DOMAIN_OR_SCHEME_REGEX =
  /^(?:https?:\/\/)?(?:www\.)?(?:google\.[a-z.]+\/maps|maps\.google\.[a-z.]+|maps\.app\.goo\.gl|goo\.gl\/maps|maps\.apple\.com|openstreetmap\.org|osm\.org)/i;

const GEO_OR_MAPS_SCHEME_REGEX = /^(?:geo:|maps:\/\/)/i;

const BOOKING_DOMAINS_REGEX =
  /^(?:https?:\/\/)?(?:www\.)?(?:[a-z0-9-]+\.)*(?:booking\.com|airbnb\.[a-z.]+|abnb\.me|trivago\.[a-z.]+|fewo-direkt\.de|vrbo\.com|expedia\.[a-z.]+|hotels\.com|agoda\.com|hostelworld\.com|tripadvisor\.[a-z.]+|kayak\.[a-z.]+|momondo\.[a-z.]+|holidu\.[a-z.]+|hrs\.[a-z.]+|accor\.[a-z.]+|marriott\.[a-z.]+|hilton\.[a-z.]+|hyatt\.[a-z.]+|ihg\.[a-z.]+|bestwestern\.[a-z.]+)(?::\d+)?(?:\/.*)?$/i;

const ACCOMMODATION_PATH_REGEX =
  /^(?:https?:\/\/)?[^/]+\/(?:hotel|hotels|rooms|room|accommodations|accommodation|unterkunft|ferienwohnung|chalet|resort|hostel|pension)\//i;

interface PlaceLinkProviderDef {
  id: PlaceLinkProvider;
  label: string;
  hostRegex: RegExp;
}

const PLACE_LINK_PROVIDERS: PlaceLinkProviderDef[] = [
  {
    id: 'happycow',
    label: 'HappyCow',
    hostRegex: /(?:^|\.)happycow\.net$/i,
  },
  {
    id: 'wheelmap',
    label: 'Wheelmap',
    hostRegex: /(?:^|\.)wheelmap\.org$/i,
  },
];

/**
 * Checks whether an input string represents a known external place portal link
 * (e.g. HappyCow; extensible for Wheelmap in #977) and returns provider metadata.
 */
export function detectPlaceLink(
  input: string | null | undefined
): { provider: PlaceLinkProvider; providerLabel: string; url: string } | null {
  if (!input) {
    return null;
  }

  const trimmed = input.trim();

  if (!trimmed) {
    return null;
  }

  let normalized = trimmed;

  if (!/^[a-z]+:\/\//i.test(normalized)) {
    normalized = 'https://' + normalized;
  }

  try {
    const parsed = new URL(normalized);

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }

    const matchedProvider = PLACE_LINK_PROVIDERS.find((providerDef) =>
      providerDef.hostRegex.test(parsed.hostname)
    );

    if (!matchedProvider) {
      return null;
    }

    return {
      provider: matchedProvider.id,
      providerLabel: matchedProvider.label,
      url: normalized,
    };
  } catch {
    return null;
  }
}

/**
 * Checks whether an input string represents a known external place portal link.
 */
export function isPlaceLink(input: string | null | undefined): boolean {
  return detectPlaceLink(input) !== null;
}

/**
 * Checks whether an input string represents a known booking or accommodation website link
 * (e.g. Booking.com, Airbnb, Trivago, Expedia, VRBO, or accommodation paths).
 */
export function isBookingLink(input: string | null | undefined): boolean {
  if (!input) {
    return false;
  }

  const trimmed = input.trim();

  if (!trimmed) {
    return false;
  }

  if (BOOKING_DOMAINS_REGEX.test(trimmed)) {
    return true;
  }

  if (ACCOMMODATION_PATH_REGEX.test(trimmed)) {
    return true;
  }

  return false;
}

/**
 * Checks whether an input string represents a known maps link (Google Maps, Apple Maps,
 * OpenStreetMap, geo: URI, or known shortlink).
 */
export function isMapsLink(input: string | null | undefined): boolean {
  if (!input) {
    return false;
  }

  const trimmed = input.trim();

  if (!trimmed) {
    return false;
  }

  if (GEO_OR_MAPS_SCHEME_REGEX.test(trimmed)) {
    return true;
  }

  if (MAPS_DOMAIN_OR_SCHEME_REGEX.test(trimmed)) {
    return true;
  }

  if (MAPS_SHORTLINK_REGEX.test(trimmed)) {
    return true;
  }

  // Also verify if coordinates can be extracted directly (e.g. embed links, custom formats)
  return parseLatLngFromMapsLink(trimmed) !== null;
}

/**
 * Classifies an arbitrary user input string into:
 * - 'empty': Empty string or whitespace
 * - 'maps_link': A recognized Maps link or geo: URI, returning extracted coords (if any) and shortlink flag
 * - 'query': Free-text POI or address search query
 */
export function classifyLocationInput(
  input: string | null | undefined
): LocationInputClassification {
  if (!input) {
    return { type: 'empty' };
  }

  const trimmed = input.trim();

  if (!trimmed) {
    return { type: 'empty' };
  }

  // 1. Try extracting coordinates directly via parseLatLngFromMapsLink
  const coords = parseLatLngFromMapsLink(trimmed);

  if (coords) {
    return {
      type: 'maps_link',
      url: trimmed,
      coords,
      isShortlink: false,
    };
  }

  // 2. Check if it's a known maps link without directly extractable coordinates (e.g. shortlink or search link)
  if (isMapsLink(trimmed)) {
    const isShortlink = MAPS_SHORTLINK_REGEX.test(trimmed);
    return {
      type: 'maps_link',
      url: trimmed,
      coords: null,
      isShortlink,
    };
  }

  // 3. Check if it's a known external place portal link (e.g. HappyCow)
  const detectedPlace = detectPlaceLink(trimmed);

  if (detectedPlace) {
    return {
      type: 'place_link',
      url: detectedPlace.url,
      provider: detectedPlace.provider,
      providerLabel: detectedPlace.providerLabel,
    };
  }

  // 4. Check if it's a booking / accommodation link (Booking.com, Airbnb, Trivago, etc.)
  if (isBookingLink(trimmed)) {
    let normalized = trimmed;

    if (!/^[a-z]+:\/\//i.test(normalized)) {
      normalized = 'https://' + normalized;
    }

    return {
      type: 'booking_link',
      url: normalized,
    };
  }

  // 5. Otherwise treat as free-text search query
  return {
    type: 'query',
    query: trimmed,
  };
}
