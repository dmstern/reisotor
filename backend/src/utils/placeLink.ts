import { getEffectiveSetting } from '../instanceSettings.js';
import { isGenericPlaceholderImage, isSafeUrl } from './mapsLink.js';
import {
  extractVeganStatusFromTags,
  extractWheelchairStatusFromTags,
  fetchOverpassElementByOsmId,
  mapOverpassElements,
} from './osmTaggedPlaces.js';
import { mapOsmToCategory, searchPlaces, type PlaceSearchResult } from './places.js';
import {
  BROWSER_UA,
  HTTP_ERROR_MIN,
  cleanExternalUrl,
  decodeHtmlEntities,
  extractJsonLdBlocks,
  extractMetaTag,
  extractMetaTagsAll,
  extractStandardHtmlCoords,
  fetchWithFollowRedirects,
  isBotChallenge,
  normalizeSchemaType,
  parsePostalAddress,
} from './webMetadata.js';

/** Unterstützte Ortsportal-Provider (#974 HappyCow, #977 Wheelmap). */
export type PlaceLinkProviderId = 'happycow' | 'wheelmap';

/** Strukturierte Merkmale, die aus externen Ortsportalen abgeleitet werden (für #976/#977). */
export type PlaceAttribute =
  'vegan' | 'vegetarian' | 'veg_options' | 'wheelchair_accessible' | 'wheelchair_limited';

export interface ExternalPlacePreview {
  provider: PlaceLinkProviderId;
  providerLabel: string;
  name: string | null;
  imageUrl: string | null;
  images: string[];
  category: string | null;
  address: string | null;
  city: string | null;
  lat: number | null;
  lng: number | null;
  contact: string | null;
  sourceUrl: string;
  attributes: PlaceAttribute[];
}

export interface PlaceLinkProvider {
  id: PlaceLinkProviderId;
  label: string;
  matches(url: URL): boolean;
  resolve(normalizedUrl: string, cleanedUrl: string): Promise<ExternalPlacePreview>;
}

export interface HappyCowSlugInfo {
  listingId: string | null;
  searchQuery: string | null;
  fallbackTitle: string | null;
  tokens: string[];
}

export interface WheelmapNodeInfo {
  osmType: 'N' | 'W';
  osmId: string;
  rawNodeId: string;
}

const HAPPYCOW_HOST_REGEX = /(?:^|\.)happycow\.net$/i;
const HAPPYCOW_REVIEW_PATH_REGEX = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?reviews\/([^/?#]+)/i;
const HAPPYCOW_TRAILING_ID_REGEX = /-(\d+)$/;
const WHEELMAP_HOST_REGEX = /(?:^|\.)wheelmap\.org$/i;
const WHEELMAP_NODE_PATH_REGEX = /^\/(?:[a-z]{2}(?:[-_][a-z]{2,4})?\/)?nodes\/(-?\d+)(?:\/|$)/i;
const DEFAULT_NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
const NOMINATIM_LOOKUP_TIMEOUT_MS = 4500;
const NOMINATIM_LOOKUP_USER_AGENT = 'Reisotor/2.6 (https://github.com/dmstern/reisotor)';

const PREFERRED_PLACE_SCHEMA_TYPES = new Set([
  'restaurant',
  'foodestablishment',
  'cafeorcoffeeshop',
  'bakery',
  'icecreamshop',
  'barorpub',
  'fastfoodrestaurant',
  'grocerystore',
  'store',
  'localbusiness',
  'lodgingbusiness',
  'hotel',
  'bedandbreakfast',
  'place',
  'healthandbeautybusiness',
]);

const ADMINISTRATIVE_OSM_VALUES = new Set([
  'city',
  'town',
  'village',
  'municipality',
  'suburb',
  'district',
  'county',
  'state',
  'country',
  'region',
]);

const VENUE_OSM_KEYS = new Set(['amenity', 'shop', 'tourism', 'craft', 'leisure']);

const TOKEN_STOPWORDS = new Set([
  'the',
  'der',
  'die',
  'das',
  'and',
  'und',
  'in',
  'at',
  'of',
  'restaurant',
  'cafe',
  'bistro',
  'bar',
  'vegan',
  'vegetarian',
]);

const MIN_WORD_PREFIX_LEN = 4;
const TOKEN_EXACT_SCORE = 10;
const TOKEN_SUBSTRING_SCORE = 5;
const VENUE_KEY_BONUS = 3;
const CITY_MATCH_BONUS = 2;
const GEOCODE_ADDRESS_LIMIT = 3;
const GEOCODE_VENUE_LIMIT = 5;

function normalizeHttpUrl(urlString: string | null | undefined): URL | null {
  if (!urlString) {
    return null;
  }

  const trimmed = urlString.trim();

  if (!trimmed) {
    return null;
  }

  let candidate = trimmed;

  if (!/^[a-z]+:\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  try {
    const parsed = new URL(candidate);

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

/** Prüft, ob eine URL zu HappyCow gehört. */
export function isHappyCowUrl(urlString: string | null | undefined): boolean {
  const parsed = normalizeHttpUrl(urlString);
  return parsed ? HAPPYCOW_HOST_REGEX.test(parsed.hostname) : false;
}

/** Prüft, ob eine URL zu Wheelmap gehört. */
export function isWheelmapUrl(urlString: string | null | undefined): boolean {
  const parsed = normalizeHttpUrl(urlString);
  return parsed ? WHEELMAP_HOST_REGEX.test(parsed.hostname) : false;
}

/** Extrahiert OSM-Typ (`N` für positive IDs, `W` für negative Way-IDs) und OSM-ID aus einer Wheelmap-URL. */
export function parseWheelmapNodeUrl(urlString: string): WheelmapNodeInfo | null {
  const parsed = normalizeHttpUrl(urlString);

  if (!parsed || !WHEELMAP_HOST_REGEX.test(parsed.hostname)) {
    return null;
  }

  const pathMatch = WHEELMAP_NODE_PATH_REGEX.exec(parsed.pathname);

  if (!pathMatch?.[1]) {
    return null;
  }

  const rawNodeId = pathMatch[1];
  const isWay = rawNodeId.startsWith('-');
  const osmId = isWay ? rawNodeId.slice(1) : rawNodeId;

  if (!osmId || /^0+$/.test(osmId)) {
    return null;
  }

  return {
    osmType: isWay ? 'W' : 'N',
    osmId,
    rawNodeId,
  };
}

function isPortalPlaceholderImage(url: string): boolean {
  if (isGenericPlaceholderImage(url)) {
    return true;
  }

  const lower = url.toLowerCase();
  return (
    lower.includes('happycow-logo') ||
    lower.includes('wheelmap-logo') ||
    lower.includes('/img/logo') ||
    lower.includes('cow-icon') ||
    lower.includes('og-default') ||
    lower.includes('default-thumbnail')
  );
}

/** Zerlegt einen HappyCow-Review-Pfad (z. B. /reviews/vielsinn-wismar-341900) in Suchbegriffe. */
export function parseHappyCowReviewSlug(urlString: string): HappyCowSlugInfo | null {
  const parsed = normalizeHttpUrl(urlString);

  if (!parsed) {
    return null;
  }

  const pathMatch = HAPPYCOW_REVIEW_PATH_REGEX.exec(parsed.pathname);

  if (!pathMatch?.[1]) {
    return null;
  }

  let slug = pathMatch[1].replace(/\/+$/, '');

  try {
    slug = decodeURIComponent(slug);
  } catch {
    // Bei ungültiger Prozent-Kodierung mit dem Roh-Slug weiterarbeiten
  }

  if (/^\d+$/.test(slug)) {
    return {
      listingId: slug,
      searchQuery: null,
      fallbackTitle: null,
      tokens: [],
    };
  }

  let listingId: string | null = null;
  const idMatch = HAPPYCOW_TRAILING_ID_REGEX.exec(slug);

  if (idMatch) {
    listingId = idMatch[1];
    slug = slug.slice(0, slug.length - idMatch[0].length);
  }

  const normalizedWords = slug.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();

  if (!normalizedWords || /^\d+$/.test(normalizedWords)) {
    return {
      listingId,
      searchQuery: null,
      fallbackTitle: null,
      tokens: [],
    };
  }

  const tokens = normalizedWords
    .split(' ')
    .map((part) => part.trim())
    .filter(Boolean);

  const fallbackTitle = tokens
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');

  return {
    listingId,
    searchQuery: normalizedWords.toLowerCase(),
    fallbackTitle,
    tokens,
  };
}

/** Bereinigt HappyCow-Seitentitel und extrahiert optional einen Stadt-Hinweis. */
export function cleanHappyCowTitle(raw: string): { name: string; cityHint: string | null } {
  let title = decodeHtmlEntities(raw).trim();

  if (!title) {
    return { name: '', cityHint: null };
  }

  title = title.replace(/\s*[|–—-]\s*HappyCow(?:\.net)?$/i, '').trim();
  title = title
    .replace(
      /\s*[-–—]\s*(?:Vegan|Vegetarian|Veg-Friendly)\s+(?:Restaurant|Cafe|Café|Bakery|Store|Shop|Eatery)\s+in\s+.+$/i,
      ''
    )
    .trim();

  let cityHint: string | null = null;
  const cityPattern = /^(.+?)\s+[-–—]\s+([^,–—-]+),\s*[^,]+$/.exec(title);

  if (cityPattern) {
    const candidateName = cityPattern[1].trim();
    const candidateCity = cityPattern[2].trim();

    if (candidateName && candidateCity) {
      title = candidateName;
      cityHint = candidateCity;
    }
  }

  return { name: title, cityHint };
}

/** Bereinigt Wheelmap-Seitentitel (z. B. "Café Beispiel | Wheelmap.org"). */
export function cleanWheelmapTitle(raw: string): { name: string; cityHint: string | null } {
  let title = decodeHtmlEntities(raw).trim();

  if (!title) {
    return { name: '', cityHint: null };
  }

  title = title.replace(/\s*[|–—-]\s*Wheelmap(?:\.org)?$/i, '').trim();

  if (/^wheelmap(?:\.org)?$/i.test(title)) {
    return { name: '', cityHint: null };
  }

  return { name: title, cityHint: null };
}

function getSchemaTypes(schemaObj: Record<string, unknown> | undefined): string[] {
  if (!schemaObj?.['@type']) {
    return [];
  }

  const rawType = schemaObj['@type'];

  if (typeof rawType === 'string') {
    return [normalizeSchemaType(rawType)];
  }

  if (Array.isArray(rawType)) {
    return rawType
      .filter((item): item is string => typeof item === 'string')
      .map((item) => normalizeSchemaType(item));
  }

  return [];
}

function isPreferredPlaceSchemaObject(obj: Record<string, unknown>): boolean {
  const types = getSchemaTypes(obj);
  return types.some((schemaType) => PREFERRED_PLACE_SCHEMA_TYPES.has(schemaType));
}

const CATEGORY_RULES: Array<{
  category: string;
  schemaTypes?: string[];
  textPattern: RegExp;
}> = [
  {
    category: 'Eiscafé',
    schemaTypes: ['icecreamshop'],
    textPattern: /\b(?:ice cream|gelato|eiscafe|eisdiele|sorbet)\b/,
  },
  {
    category: 'Bäckerei',
    schemaTypes: ['bakery'],
    textPattern: /\b(?:bakery|backerei|baeckerei|patisserie|donut|pastry)\b/,
  },
  {
    category: 'Café',
    schemaTypes: ['cafeorcoffeeshop'],
    textPattern: /\b(?:cafe|coffee|tea house|juice bar|espresso)\b/,
  },
  {
    category: 'Bar',
    schemaTypes: ['barorpub'],
    textPattern: /\b(?:cocktail|pub|brewery|taproom|wine bar|bar)\b/,
  },
  {
    category: 'Supermarkt',
    schemaTypes: ['grocerystore'],
    textPattern: /\b(?:health food store|supermarket|grocery|bio-?markt|organic market)\b/,
  },
  {
    category: 'Shop',
    schemaTypes: ['store'],
    textPattern: /\b(?:store|shop|boutique|market)\b/,
  },
  {
    category: 'Unterkunft',
    schemaTypes: ['hotel', 'lodgingbusiness', 'bedandbreakfast'],
    textPattern: /\b(?:hotel|lodging|b&b|bed and breakfast|retreat|hostel)\b/,
  },
  {
    category: 'Restaurant',
    schemaTypes: ['restaurant', 'foodestablishment', 'fastfoodrestaurant'],
    textPattern: /\b(?:restaurant|bistro|pizzeria|food truck|diner|eatery|kitchen|gaststube)\b/,
  },
];

function inferPortalCategory(schemaTypes: string[], textHints: string): string | null {
  const combinedHints = normalizeMatchText(`${schemaTypes.join(' ')} ${textHints}`);

  for (const rule of CATEGORY_RULES) {
    const matchesSchema = rule.schemaTypes?.some((type) => schemaTypes.includes(type)) ?? false;

    if (matchesSchema || rule.textPattern.test(combinedHints)) {
      return rule.category;
    }
  }

  return null;
}

function formatServesCuisine(servesCuisine: unknown): string {
  if (typeof servesCuisine === 'string') {
    return servesCuisine;
  }

  if (Array.isArray(servesCuisine)) {
    return servesCuisine.join(' ');
  }

  return '';
}

function detectDietAttribute(combined: string): PlaceAttribute {
  if (/\b(?:veg-options|veg options|veg-friendly|vegan options)\b/.test(combined)) {
    return 'veg_options';
  }

  if (/\bvegetarian\b/.test(combined) && !/\b(?:100%|fully|completely)\s+vegan\b/.test(combined)) {
    return 'vegetarian';
  }

  if (/\bvegan\b/.test(combined)) {
    return 'vegan';
  }

  return 'veg_options';
}

const NEGATED_WHEELCHAIR_HTML_REGEX =
  /\b(?:not|no|never|non|nicht|kein[a-zäöüß]*|kaum|ohne)(?:[-\s]+(?:fully|completely|vollständig|voll|komplett))?[-\s]+(?:wheelchair[-\s]+(?:accessible|friendly|access)|accessible\s+(?:by|for)\s+wheelchairs?|rollstuhlgerecht\w*|rollstuhlfreundlich\w*|barrierefrei\w*|barrierearm\w*|stufenlos\w*)\b/gi;

const LIMITED_WHEELCHAIR_HTML_REGEX =
  /\b(?:(?:partially|limited)[-\s]+wheelchair[-\s]+(?:accessible|friendly)|(?:teilweise|eingeschränkt|bedingt)\s+(?:rollstuhlgerecht\w*|rollstuhlfreundlich\w*|barrierefrei\w*)|barrierearm\w*)\b/i;

const FULL_WHEELCHAIR_HTML_REGEX =
  /\b(?:(?:fully\s+)?wheelchair[-\s]+(?:accessible|friendly)|(?:vollständig\s+)?(?:rollstuhlgerecht\w*|rollstuhlfreundlich\w*|barrierefrei\w*)|stufenlos\w*)\b/i;

function detectHtmlWheelchairAttribute(
  placeObject: Record<string, unknown> | undefined,
  combinedLower: string
): 'wheelchair_accessible' | 'wheelchair_limited' | null {
  if (placeObject?.wheelchairAccessible === false) {
    return null;
  }

  NEGATED_WHEELCHAIR_HTML_REGEX.lastIndex = 0;
  const sanitized = combinedLower.replace(NEGATED_WHEELCHAIR_HTML_REGEX, ' ');

  if (LIMITED_WHEELCHAIR_HTML_REGEX.test(sanitized)) {
    return 'wheelchair_limited';
  }

  if (placeObject?.wheelchairAccessible === true || FULL_WHEELCHAIR_HTML_REGEX.test(sanitized)) {
    return 'wheelchair_accessible';
  }

  return null;
}

function extractHappyCowAttributes(
  schemaObj: Record<string, unknown> | undefined,
  metaDescription: string | null,
  rawTitle: string | null
): PlaceAttribute[] {
  const hintParts = [
    rawTitle || '',
    metaDescription || '',
    formatServesCuisine(schemaObj?.servesCuisine),
    typeof schemaObj?.description === 'string' ? schemaObj.description : '',
  ];
  const combined = hintParts.join(' ').toLowerCase();
  const attributes: PlaceAttribute[] = [detectDietAttribute(combined)];

  const wheelchairAttr = detectHtmlWheelchairAttribute(schemaObj, combined);

  if (wheelchairAttr) {
    attributes.push(wheelchairAttr);
  }

  return attributes;
}

function collectSafeImagesFromSchema(
  schemaImage: unknown,
  images: string[],
  currentImageUrl: string | null
): string | null {
  if (!schemaImage) {
    return currentImageUrl;
  }

  const rawImgs = Array.isArray(schemaImage) ? schemaImage : [schemaImage];
  let resolvedImageUrl = currentImageUrl;

  for (const img of rawImgs) {
    let candidate =
      typeof img === 'string'
        ? img
        : (img as { url?: string; contentUrl?: string })?.url ||
          (img as { url?: string; contentUrl?: string })?.contentUrl;

    if (!candidate || typeof candidate !== 'string') {
      continue;
    }

    if (candidate.startsWith('//')) {
      candidate = `https:${candidate}`;
    }

    if (
      isSafeUrl(candidate) &&
      !isPortalPlaceholderImage(candidate) &&
      !images.includes(candidate)
    ) {
      images.push(candidate);

      if (!resolvedImageUrl) {
        resolvedImageUrl = candidate;
      }
    }
  }

  return resolvedImageUrl;
}

function collectMetaImages(
  html: string,
  images: string[],
  currentImageUrl: string | null
): string | null {
  const ogImages = [
    ...extractMetaTagsAll(html, 'og:image'),
    ...extractMetaTagsAll(html, 'twitter:image'),
  ];
  let resolvedImageUrl = currentImageUrl;

  for (const img of ogImages) {
    const cleanImg = img.startsWith('//') ? `https:${img}` : img;

    if (isSafeUrl(cleanImg) && !isPortalPlaceholderImage(cleanImg)) {
      if (!images.includes(cleanImg)) {
        images.push(cleanImg);
      }

      if (!resolvedImageUrl) {
        resolvedImageUrl = cleanImg;
      }
    }
  }

  return resolvedImageUrl;
}

function extractMetaAddress(html: string): { address: string | null; city: string | null } {
  const street =
    extractMetaTag(html, 'business:contact_data:street_address') ||
    extractMetaTag(html, 'og:street-address');
  const locality =
    extractMetaTag(html, 'business:contact_data:locality') ||
    extractMetaTag(html, 'og:locality') ||
    extractMetaTag(html, 'geo.placename');
  const postal =
    extractMetaTag(html, 'business:contact_data:postal_code') ||
    extractMetaTag(html, 'og:postal-code');
  const country =
    extractMetaTag(html, 'business:contact_data:country_name') ||
    extractMetaTag(html, 'og:country-name');

  const parts: string[] = [];

  if (street) {
    parts.push(street);
  }

  const locParts: string[] = [];

  if (postal) {
    locParts.push(postal);
  }

  if (locality) {
    locParts.push(locality);
  }

  if (locParts.length > 0) {
    parts.push(locParts.join(' '));
  }

  if (country) {
    parts.push(country);
  }

  return {
    address: parts.length > 0 ? parts.join(', ') : null,
    city: locality || null,
  };
}

function extractGeoFromSchema(geoVal: unknown): { lat: number | null; lng: number | null } {
  if (!geoVal || typeof geoVal !== 'object') {
    return { lat: null, lng: null };
  }

  const geo = geoVal as Record<string, unknown>;
  const gLat = parseFloat(String(geo.latitude));
  const gLng = parseFloat(String(geo.longitude));

  if (Number.isFinite(gLat) && Number.isFinite(gLng)) {
    return { lat: gLat, lng: gLng };
  }

  return { lat: null, lng: null };
}

function extractSchemaMetadata(
  placeObject: Record<string, unknown> | undefined,
  images: string[],
  cleanTitle: (raw: string) => { name: string; cityHint: string | null }
) {
  if (!placeObject) {
    return {
      name: null,
      imageUrl: null,
      address: null,
      city: null,
      lat: null,
      lng: null,
      contact: null,
    };
  }

  let name: string | null = null;
  let city: string | null = null;

  if (typeof placeObject.name === 'string' && placeObject.name.trim()) {
    const cleaned = cleanTitle(placeObject.name);
    name = cleaned.name || null;
    city = cleaned.cityHint;
  }

  const imageUrl = collectSafeImagesFromSchema(placeObject.image, images, null);
  let address: string | null = null;

  if (placeObject.address) {
    const parsedAddr = parsePostalAddress(placeObject.address as Record<string, unknown> | string);
    address = parsedAddr.address;
    city = parsedAddr.city || city;
  }

  const schemaGeo = extractGeoFromSchema(placeObject.geo);
  const contact =
    typeof placeObject.telephone === 'string' && placeObject.telephone.trim()
      ? placeObject.telephone.trim()
      : null;

  return {
    name,
    imageUrl,
    address,
    city,
    lat: schemaGeo.lat,
    lng: schemaGeo.lng,
    contact,
  };
}

interface StructuredHtmlMetadata {
  placeObject: Record<string, unknown> | undefined;
  rawTitle: string | null;
  metaDescription: string | null;
  name: string | null;
  imageUrl: string | null;
  images: string[];
  category: string | null;
  address: string | null;
  city: string | null;
  lat: number | null;
  lng: number | null;
  contact: string | null;
}

function extractStructuredHtmlMetadata(
  html: string,
  cleanTitle: (raw: string) => { name: string; cityHint: string | null }
): StructuredHtmlMetadata {
  const images: string[] = [];
  const jsonLdBlocks = extractJsonLdBlocks(html);
  const placeObject = jsonLdBlocks.find((block) => isPreferredPlaceSchemaObject(block));
  const schemaTypes = getSchemaTypes(placeObject);
  const schemaMeta = extractSchemaMetadata(placeObject, images, cleanTitle);

  let { name, imageUrl, address, city, lat, lng } = schemaMeta;

  const rawTitle =
    extractMetaTag(html, 'og:title') ||
    extractMetaTag(html, 'twitter:title') ||
    /<title[^>]*>([^<]+)<\/title>/i.exec(html)?.[1] ||
    null;

  if (!name && rawTitle) {
    const cleaned = cleanTitle(rawTitle);
    name = cleaned.name || null;
    city = city || cleaned.cityHint;
  }

  imageUrl = collectMetaImages(html, images, imageUrl);

  if (!address) {
    const metaAddr = extractMetaAddress(html);
    address = metaAddr.address;
    city = city || metaAddr.city;
  }

  if (lat == null || lng == null) {
    const stdCoords = extractStandardHtmlCoords(html);
    lat = stdCoords.lat;
    lng = stdCoords.lng;
  }

  const metaDescription =
    extractMetaTag(html, 'og:description') || extractMetaTag(html, 'description');
  const category = inferPortalCategory(schemaTypes, `${rawTitle || ''} ${metaDescription || ''}`);

  return {
    placeObject,
    rawTitle,
    metaDescription,
    name,
    imageUrl,
    images,
    category,
    address,
    city,
    lat,
    lng,
    contact: schemaMeta.contact,
  };
}

/** Extrahiert strukturierte Orts-Metadaten aus regulärem HappyCow-HTML. */
export function extractHappyCowMetadataFromHtml(
  html: string,
  _url: string
): Partial<ExternalPlacePreview> {
  const structured = extractStructuredHtmlMetadata(html, cleanHappyCowTitle);
  const attributes = extractHappyCowAttributes(
    structured.placeObject,
    structured.metaDescription,
    structured.rawTitle
  );

  return {
    name: structured.name,
    imageUrl: structured.imageUrl,
    images: structured.images,
    category: structured.category,
    address: structured.address,
    city: structured.city,
    lat: structured.lat,
    lng: structured.lng,
    contact: structured.contact,
    attributes,
  };
}

function extractWheelmapHtmlAttributes(
  placeObject: Record<string, unknown> | undefined,
  metaDescription: string | null,
  rawTitle: string | null
): PlaceAttribute[] {
  const combined = `${rawTitle || ''} ${metaDescription || ''}`.toLowerCase();
  const wheelchairAttr = detectHtmlWheelchairAttribute(placeObject, combined);

  return wheelchairAttr ? [wheelchairAttr] : [];
}

/** Extrahiert strukturierte Orts-Metadaten aus Wheelmap-HTML als Fallback. */
export function extractWheelmapMetadataFromHtml(html: string): Partial<ExternalPlacePreview> {
  const structured = extractStructuredHtmlMetadata(html, cleanWheelmapTitle);
  const attributes = extractWheelmapHtmlAttributes(
    structured.placeObject,
    structured.metaDescription,
    structured.rawTitle
  );

  return {
    name: structured.name,
    imageUrl: structured.imageUrl,
    images: structured.images,
    category: structured.category,
    address: structured.address,
    city: structured.city,
    lat: structured.lat,
    lng: structured.lng,
    contact: structured.contact,
    attributes,
  };
}

function normalizeMatchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function isAdministrativePlaceResult(candidate: PlaceSearchResult): boolean {
  if (candidate.osmKey === 'boundary') {
    return true;
  }

  return (
    candidate.osmKey === 'place' &&
    Boolean(candidate.osmValue && ADMINISTRATIVE_OSM_VALUES.has(candidate.osmValue))
  );
}

function scoreVenueCandidate(
  candidate: PlaceSearchResult,
  tokens: string[]
): { score: number; matchedToken: boolean } {
  const normalizedName = normalizeMatchText(candidate.name || '');
  const nameWords = normalizedName.split(/[\s\-/&,]+/).filter(Boolean);
  const normalizedCity = normalizeMatchText(candidate.city || '');
  const normalizedContext = normalizeMatchText(
    `${candidate.city || ''} ${candidate.formatted_address || ''}`
  );
  const meaningfulTokens = tokens
    .map((token) => normalizeMatchText(token))
    .filter((token) => token.length >= 2 && !TOKEN_STOPWORDS.has(token));

  const effectiveTokens =
    meaningfulTokens.length > 0
      ? meaningfulTokens
      : tokens.map((token) => normalizeMatchText(token)).filter(Boolean);

  let score = 0;
  let matchedToken = false;

  for (const token of effectiveTokens) {
    const isCityToken = Boolean(normalizedCity && token === normalizedCity);

    if (normalizedName === token || nameWords.includes(token)) {
      score += TOKEN_EXACT_SCORE;

      if (!isCityToken) {
        matchedToken = true;
      }
    } else {
      const isStrongPartialMatch =
        token.length >= MIN_WORD_PREFIX_LEN &&
        (normalizedName.includes(token) ||
          nameWords.some(
            (word) =>
              word.length >= MIN_WORD_PREFIX_LEN &&
              (word.startsWith(token) || token.startsWith(word))
          ));

      if (isStrongPartialMatch) {
        score += TOKEN_SUBSTRING_SCORE;

        if (!isCityToken) {
          matchedToken = true;
        }
      } else if (normalizedContext.includes(token)) {
        score += CITY_MATCH_BONUS;
      }
    }
  }

  if (candidate.osmKey && VENUE_OSM_KEYS.has(candidate.osmKey)) {
    score += VENUE_KEY_BONUS;
  }

  return { score, matchedToken };
}

function pickBestPlaceCandidate(
  candidates: PlaceSearchResult[],
  tokens: string[],
  requireVenueMatch: boolean
): PlaceSearchResult | null {
  if (candidates.length === 0) {
    return null;
  }

  if (!requireVenueMatch) {
    return candidates[0];
  }

  let bestCandidate: PlaceSearchResult | null = null;
  let bestScore = -1;

  for (const candidate of candidates) {
    if (isAdministrativePlaceResult(candidate)) {
      continue;
    }

    const { score, matchedToken } = scoreVenueCandidate(candidate, tokens);

    if (!matchedToken) {
      continue;
    }

    if (score > bestScore) {
      bestScore = score;
      bestCandidate = candidate;
    }
  }

  return bestCandidate;
}

function buildGeocodeQuery(
  address: string | null,
  name: string | null,
  city: string | null,
  slugInfo: HappyCowSlugInfo | null
): { query: string; tokens: string[]; requireVenueMatch: boolean } | null {
  if (address) {
    return { query: address, tokens: [], requireVenueMatch: false };
  }

  if (name && city) {
    return {
      query: `${name}, ${city}`,
      tokens: name.split(/\s+/).filter(Boolean),
      requireVenueMatch: true,
    };
  }

  if (slugInfo?.searchQuery) {
    return {
      query: slugInfo.searchQuery,
      tokens: slugInfo.tokens,
      requireVenueMatch: true,
    };
  }

  return null;
}

async function geocodeFallback(
  querySpec: { query: string; tokens: string[]; requireVenueMatch: boolean } | null
): Promise<PlaceSearchResult | null> {
  if (!querySpec) {
    return null;
  }

  try {
    const limit = querySpec.requireVenueMatch ? GEOCODE_VENUE_LIMIT : GEOCODE_ADDRESS_LIMIT;
    const candidates = await searchPlaces({ q: querySpec.query, limit });
    return pickBestPlaceCandidate(candidates, querySpec.tokens, querySpec.requireVenueMatch);
  } catch {
    return null;
  }
}

async function enrichPreviewWithGeocode(
  meta: Partial<ExternalPlacePreview>,
  slugInfo: HappyCowSlugInfo | null
): Promise<Partial<ExternalPlacePreview>> {
  if (meta.lat != null && meta.lng != null) {
    return meta;
  }

  const querySpec = buildGeocodeQuery(
    meta.address ?? null,
    meta.name ?? null,
    meta.city ?? null,
    slugInfo
  );
  const bestMatch = await geocodeFallback(querySpec);

  if (!bestMatch) {
    return meta;
  }

  return {
    ...meta,
    lat: bestMatch.lat,
    lng: bestMatch.lng,
    name: meta.name || bestMatch.name || null,
    address: meta.address || bestMatch.formatted_address || bestMatch.address || null,
    city: meta.city || bestMatch.city || null,
    category: meta.category || bestMatch.category || null,
  };
}

function buildFinalPreview(options: {
  provider: PlaceLinkProviderId;
  providerLabel: string;
  cleanedUrl: string;
  meta: Partial<ExternalPlacePreview>;
  defaultAttributes?: PlaceAttribute[];
}): ExternalPlacePreview {
  const { provider, providerLabel, cleanedUrl, meta, defaultAttributes = [] } = options;
  const attributes =
    meta.attributes && meta.attributes.length > 0 ? meta.attributes : defaultAttributes;

  return {
    provider,
    providerLabel,
    name: meta.name ?? null,
    imageUrl: meta.imageUrl ?? null,
    images: meta.images ?? [],
    category: meta.category ?? null,
    address: meta.address ?? null,
    city: meta.city ?? null,
    lat: meta.lat ?? null,
    lng: meta.lng ?? null,
    contact: meta.contact ?? null,
    sourceUrl: cleanedUrl,
    attributes,
  };
}

async function resolveHappyCowPreview(
  normalizedUrl: string,
  cleanedUrl: string
): Promise<ExternalPlacePreview> {
  const fetchResult = await fetchWithFollowRedirects(normalizedUrl, BROWSER_UA);
  const isHttpError = fetchResult?.status != null && fetchResult.status >= HTTP_ERROR_MIN;
  const hasUsableHtml = Boolean(
    fetchResult?.html && !isHttpError && !isBotChallenge(fetchResult.html)
  );
  const finalUrl = fetchResult?.finalUrl || normalizedUrl;

  const extracted = hasUsableHtml
    ? extractHappyCowMetadataFromHtml(fetchResult!.html, finalUrl)
    : {};
  const slugInfo = parseHappyCowReviewSlug(finalUrl) ?? parseHappyCowReviewSlug(normalizedUrl);
  const enriched = await enrichPreviewWithGeocode(extracted, slugInfo);

  if (!enriched.name && slugInfo?.fallbackTitle) {
    enriched.name = slugInfo.fallbackTitle;
  }

  return buildFinalPreview({
    provider: 'happycow',
    providerLabel: 'HappyCow',
    cleanedUrl,
    meta: enriched,
    defaultAttributes: ['veg_options'],
  });
}

const happyCowProvider: PlaceLinkProvider = {
  id: 'happycow',
  label: 'HappyCow',
  matches: (url) => HAPPYCOW_HOST_REGEX.test(url.hostname),
  resolve: resolveHappyCowPreview,
};

interface NominatimLookupItem {
  lat?: string;
  lon?: string;
  category?: string;
  type?: string;
  name?: string;
  display_name?: string;
  address?: {
    house_number?: string;
    road?: string;
    suburb?: string;
    city?: string;
    town?: string;
    village?: string;
    hamlet?: string;
    municipality?: string;
    state?: string;
    postcode?: string;
    country?: string;
  };
  extratags?: Record<string, string | undefined>;
}

function deriveAttributesFromOsmTags(tags?: Record<string, string | undefined>): PlaceAttribute[] {
  const attributes: PlaceAttribute[] = [];
  const wheelchairStatus = extractWheelchairStatusFromTags(tags);

  if (wheelchairStatus === 'yes') {
    attributes.push('wheelchair_accessible');
  } else if (wheelchairStatus === 'limited') {
    attributes.push('wheelchair_limited');
  }

  const veganStatus = extractVeganStatusFromTags(tags);

  if (veganStatus === 'only') {
    attributes.push('vegan');
  } else if (veganStatus === 'yes') {
    attributes.push('veg_options');
  }

  return attributes;
}

function extractCityFromLookupAddress(addr?: NominatimLookupItem['address']): string | null {
  if (!addr) {
    return null;
  }

  return (
    [addr.city, addr.town, addr.village, addr.hamlet, addr.suburb, addr.municipality].find(
      Boolean
    ) ?? null
  );
}

function formatLookupAddress(item: NominatimLookupItem): string | null {
  const addr = item.address;

  if (!addr) {
    return item.display_name?.trim() || null;
  }

  const streetLine = [addr.road, addr.house_number].filter(Boolean).join(' ');
  const cityPart = extractCityFromLookupAddress(addr);
  const cityLine = [addr.postcode, cityPart].filter(Boolean).join(' ');
  const parts = [streetLine, cityLine].filter(Boolean);

  if (addr.country && !cityLine.includes(addr.country)) {
    parts.push(addr.country);
  }

  if (parts.length > 0) {
    return parts.join(', ');
  }

  return item.display_name?.trim() || null;
}

function mapNominatimLookupItem(item: NominatimLookupItem): Partial<ExternalPlacePreview> {
  const latNum = item.lat != null ? Number(item.lat) : NaN;
  const lngNum = item.lon != null ? Number(item.lon) : NaN;
  const fallbackName = item.display_name?.split(',')[0]?.trim() || null;
  const contact =
    item.extratags?.phone?.trim() || item.extratags?.['contact:phone']?.trim() || null;

  return {
    name: item.name?.trim() || fallbackName,
    category: mapOsmToCategory(item.category, item.type) || null,
    address: formatLookupAddress(item),
    city: extractCityFromLookupAddress(item.address),
    lat: Number.isFinite(latNum) ? latNum : null,
    lng: Number.isFinite(lngNum) ? lngNum : null,
    contact,
    attributes: deriveAttributesFromOsmTags(item.extratags),
  };
}

function buildNominatimLookupUrl(nodeInfo: WheelmapNodeInfo): URL | null {
  const baseUrl =
    getEffectiveSetting('nominatim_api_url', 'NOMINATIM_API_URL', DEFAULT_NOMINATIM_URL).trim() ||
    DEFAULT_NOMINATIM_URL;

  try {
    const url = new URL(baseUrl);
    url.search = '';

    if (/\/search\/?$/.test(url.pathname)) {
      url.pathname = url.pathname.replace(/\/search\/?$/, '/lookup');
    } else {
      url.pathname = `${url.pathname.replace(/\/+$/, '')}/lookup`;
    }

    url.searchParams.set('osm_ids', `${nodeInfo.osmType}${nodeInfo.osmId}`);
    url.searchParams.set('format', 'jsonv2');
    url.searchParams.set('addressdetails', '1');
    url.searchParams.set('extratags', '1');
    url.searchParams.set('accept-language', 'de');
    return url;
  } catch {
    return null;
  }
}

async function fetchWheelmapNominatimLookup(
  nodeInfo: WheelmapNodeInfo
): Promise<Partial<ExternalPlacePreview> | null> {
  if (getEffectiveSetting('nominatim_enabled', 'NOMINATIM_ENABLED', 'true') === 'false') {
    return null;
  }

  const lookupUrl = buildNominatimLookupUrl(nodeInfo);

  if (!lookupUrl) {
    return null;
  }

  try {
    const response = await fetch(lookupUrl.toString(), {
      signal: AbortSignal.timeout(NOMINATIM_LOOKUP_TIMEOUT_MS),
      headers: {
        'User-Agent': NOMINATIM_LOOKUP_USER_AGENT,
        Accept: 'application/json',
      },
    });

    if (!response.ok) {
      return null;
    }

    const data = (await response.json()) as NominatimLookupItem[];

    if (!Array.isArray(data) || data.length === 0) {
      return null;
    }

    return mapNominatimLookupItem(data[0]);
  } catch {
    return null;
  }
}

async function fetchWheelmapOverpassLookup(
  nodeInfo: WheelmapNodeInfo
): Promise<Partial<ExternalPlacePreview> | null> {
  const element = await fetchOverpassElementByOsmId(nodeInfo.osmType, nodeInfo.osmId);

  if (!element?.tags) {
    return null;
  }

  const mapped = mapOverpassElements([element])[0];

  if (!mapped) {
    return null;
  }

  const { place } = mapped;
  const contact = element.tags.phone?.trim() || element.tags['contact:phone']?.trim() || null;

  return {
    name: place.name || null,
    category: place.category ?? null,
    address: place.formatted_address || place.address || null,
    city: place.city ?? null,
    lat: Number.isFinite(place.lat) ? place.lat : null,
    lng: Number.isFinite(place.lng) ? place.lng : null,
    contact,
    attributes: deriveAttributesFromOsmTags(element.tags),
  };
}

function mergeAttributes(
  primary?: PlaceAttribute[],
  secondary?: PlaceAttribute[]
): PlaceAttribute[] {
  const merged: PlaceAttribute[] = [];

  for (const attr of [...(primary ?? []), ...(secondary ?? [])]) {
    if (!merged.includes(attr)) {
      merged.push(attr);
    }
  }

  return merged;
}

function mergeUniqueStrings(primary?: string[], secondary?: string[]): string[] {
  const merged = [...(primary ?? [])];

  for (const item of secondary ?? []) {
    if (!merged.includes(item)) {
      merged.push(item);
    }
  }

  return merged;
}

function mergePlacePartial(
  base: Partial<ExternalPlacePreview>,
  fallback: Partial<ExternalPlacePreview> | null
): Partial<ExternalPlacePreview> {
  if (!fallback) {
    return base;
  }

  return {
    name: base.name ?? fallback.name ?? null,
    imageUrl: base.imageUrl ?? fallback.imageUrl ?? null,
    images: mergeUniqueStrings(base.images, fallback.images),
    category: base.category ?? fallback.category ?? null,
    address: base.address ?? fallback.address ?? null,
    city: base.city ?? fallback.city ?? null,
    lat: base.lat ?? fallback.lat ?? null,
    lng: base.lng ?? fallback.lng ?? null,
    contact: base.contact ?? fallback.contact ?? null,
    attributes: mergeAttributes(base.attributes, fallback.attributes),
  };
}

async function resolveWheelmapNodeMetadata(
  nodeInfo: WheelmapNodeInfo
): Promise<Partial<ExternalPlacePreview>> {
  const nominatimMeta = (await fetchWheelmapNominatimLookup(nodeInfo)) ?? {};

  if (nominatimMeta.name && nominatimMeta.lat != null && nominatimMeta.lng != null) {
    return nominatimMeta;
  }

  const overpassMeta = await fetchWheelmapOverpassLookup(nodeInfo);
  return mergePlacePartial(nominatimMeta, overpassMeta);
}

async function resolveWheelmapHtmlFallback(
  normalizedUrl: string,
  initialNodeInfo: WheelmapNodeInfo | null,
  currentMeta: Partial<ExternalPlacePreview>
): Promise<Partial<ExternalPlacePreview>> {
  let meta = currentMeta;
  const fetchResult = await fetchWithFollowRedirects(normalizedUrl, BROWSER_UA);
  const finalUrl = fetchResult?.finalUrl || normalizedUrl;
  const redirectedNodeInfo = !initialNodeInfo ? parseWheelmapNodeUrl(finalUrl) : null;

  if (redirectedNodeInfo) {
    meta = mergePlacePartial(meta, await resolveWheelmapNodeMetadata(redirectedNodeInfo));
  }

  const isHttpError = fetchResult?.status != null && fetchResult.status >= HTTP_ERROR_MIN;

  if (fetchResult?.html && !isHttpError && !isBotChallenge(fetchResult.html)) {
    meta = mergePlacePartial(meta, extractWheelmapMetadataFromHtml(fetchResult.html));
  }

  return meta;
}

async function resolveWheelmapPreview(
  normalizedUrl: string,
  cleanedUrl: string
): Promise<ExternalPlacePreview> {
  const initialNodeInfo = parseWheelmapNodeUrl(normalizedUrl);
  let meta: Partial<ExternalPlacePreview> = initialNodeInfo
    ? await resolveWheelmapNodeMetadata(initialNodeInfo)
    : {};

  if (!meta.name || meta.lat == null || meta.lng == null) {
    meta = await resolveWheelmapHtmlFallback(normalizedUrl, initialNodeInfo, meta);
  }

  const enriched = await enrichPreviewWithGeocode(meta, null);

  return buildFinalPreview({
    provider: 'wheelmap',
    providerLabel: 'Wheelmap',
    cleanedUrl,
    meta: enriched,
  });
}

const wheelmapProvider: PlaceLinkProvider = {
  id: 'wheelmap',
  label: 'Wheelmap',
  matches: (url) => WHEELMAP_HOST_REGEX.test(url.hostname),
  resolve: resolveWheelmapPreview,
};

export const PLACE_LINK_PROVIDERS: PlaceLinkProvider[] = [happyCowProvider, wheelmapProvider];

/** Ermittelt den passenden Ortsportal-Provider für eine URL (z. B. HappyCow). */
export function detectPlaceLinkProvider(
  urlString: string | null | undefined
): PlaceLinkProvider | null {
  const parsed = normalizeHttpUrl(urlString);

  if (!parsed) {
    return null;
  }

  return PLACE_LINK_PROVIDERS.find((provider) => provider.matches(parsed)) ?? null;
}

/** Prüft, ob eine URL zu einem unterstützten externen Ortsportal gehört. */
export function isExternalPlaceLinkUrl(urlString: string | null | undefined): boolean {
  return detectPlaceLinkProvider(urlString) !== null;
}

/** Löst einen unterstützten Ortsportal-Link sicher über den passenden Provider auf. */
export async function fetchExternalPlacePreview(
  urlString: string | null | undefined
): Promise<ExternalPlacePreview | null> {
  const parsed = normalizeHttpUrl(urlString);

  if (!parsed) {
    return null;
  }

  const normalizedUrl = parsed.toString();

  if (!isSafeUrl(normalizedUrl)) {
    return null;
  }

  const provider = detectPlaceLinkProvider(normalizedUrl);

  if (!provider) {
    return null;
  }

  const cleanedUrl = cleanExternalUrl(urlString!.trim());
  return provider.resolve(normalizedUrl, cleanedUrl);
}
