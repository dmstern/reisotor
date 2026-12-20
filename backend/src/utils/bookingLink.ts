import { isSafeUrl, isGenericPlaceholderImage } from './mapsLink.js';
import { searchPlaces } from './places.js';
import {
  BROWSER_UA,
  PREVIEW_UA,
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

export { extractJsonLdBlocks };
export const cleanBookingUrl = cleanExternalUrl;

export interface AccommodationPreview {
  name: string | null;
  imageUrl: string | null;
  images: string[];
  category: 'Unterkunft';
  address: string | null;
  city: string | null;
  amount: number | null;
  currency: string | null;
  lat: number | null;
  lng: number | null;
  checkin: string | null;
  checkout: string | null;
  startDate: string | null;
  endDate: string | null;
  contact: string | null;
  sourceUrl: string;
}

const BOOKING_DOMAINS_REGEX =
  /(?:^|\.)(?:booking\.com|airbnb\.[a-z.]+|abnb\.me|trivago\.[a-z.]+|fewo-direkt\.de|vrbo\.com|expedia\.[a-z.]+|hotels\.com|agoda\.com|hostelworld\.com|tripadvisor\.[a-z.]+|kayak\.[a-z.]+|momondo\.[a-z.]+|holidu\.[a-z.]+|hrs\.[a-z.]+|accor\.[a-z.]+|marriott\.[a-z.]+|hilton\.[a-z.]+|hyatt\.[a-z.]+|ihg\.[a-z.]+|bestwestern\.[a-z.]+)(?::\d+)?(?:\/|$)/i;

const ACCOMMODATION_PATH_REGEX =
  /\/(?:hotel|hotels|rooms|room|accommodations|accommodation|unterkunft|ferienwohnung|chalet|resort|hostel|pension)\//i;

/** Prüft, ob ein URL-String zu einer bekannten Buchungsplattform oder Unterkunftsseite gehört. */
export function isBookingLinkUrl(urlString: string | null | undefined): boolean {
  if (!urlString) {
    return false;
  }

  const trimmed = urlString.trim();

  if (!trimmed) {
    return false;
  }

  let urlToTest = trimmed;

  if (!/^[a-z]+:\/\//i.test(urlToTest)) {
    urlToTest = 'https://' + urlToTest;
  }

  try {
    const parsed = new URL(urlToTest);
    const host = parsed.hostname.toLowerCase();

    if (BOOKING_DOMAINS_REGEX.test(host)) {
      return true;
    }

    if (ACCOMMODATION_PATH_REGEX.test(parsed.pathname)) {
      return true;
    }
  } catch {
    return false;
  }

  return false;
}

/** Bereinigt typische Marketing- und Plattform-Zusätze aus Hotel-/Unterkunftstiteln. */
export function cleanAccommodationTitle(raw: string): string {
  let title = raw.trim();

  if (!title) {
    return '';
  }

  // Typische Booking.com-Zusätze: "Hotel Sacher Wien, Wien – Aktualisierte Preise für 2026"
  title = title.replace(/\s*[-–—]\s*Aktualisierte Preise.*$/i, '');
  title = title.replace(/\s*[-–—]\s*Updated \d{4} Prices.*$/i, '');
  title = title.replace(/\s*\([^)]*Preise[^)]*\)/gi, '');
  title = title.replace(/\s*\([^)]*Prices[^)]*\)/gi, '');
  title = title.replace(/\s*[|–—-]\s*Booking\.com$/i, '');

  // Typische Airbnb-Zusätze: "Loft in Lisbon - Wohnungen zur Miete in Lisbon - Airbnb"
  title = title.replace(/\s*[|–—-]\s*Airbnb$/i, '');
  title = title.replace(/\s*[-–—]\s*Wohnungen zur Miete.*$/i, '');
  title = title.replace(/\s*[-–—]\s*Apartments for Rent.*$/i, '');
  title = title.replace(/\s*·\s*★.*$/i, ''); // Rating-Snippets wie · ★4,9 · 2 Schlafzimmer

  // Typische Trivago-Zusätze: "Hotel Adlon Kempinski, Berlin | trivago.de" oder "Parkhotel | trivago"
  title = title.replace(/\s*[|–—-]\s*trivago(?:\.[a-z.]+)?$/i, '');

  // Allgemeine Plattform-Suffixe
  title = title.replace(
    /\s*[|–—-]\s*(?:Expedia|Hotels\.com|Agoda|Tripadvisor|Fewo-direkt|Vrbo).*$/i,
    ''
  );

  // HTML-Entities dekodieren falls vorhanden
  title = decodeHtmlEntities(title);

  // Booking.com URL-Slug Transliteration für Umlaute (z. B. ma1-4ritz -> müritz, a1-4 -> ü)
  title = title
    .replace(/\b([a-z]+)a1-4([a-z]+)\b/gi, '$1ü$2')
    .replace(/([a-z]+)a-1-4([a-z]+)/gi, '$1ä$2')
    .replace(/([a-z]+)o-?1-4([a-z]+)/gi, '$1ö$2')
    .replace(/\ba1-4/gi, 'ü');

  return title.trim();
}

/** Extrahiert Datumsangaben im Format YYYY-MM-DD oder YYYYMMDD aus Query-Parametern. */
export function parseDateParam(val: string | null | undefined): string | null {
  if (!val) {
    return null;
  }

  const trimmed = val.trim();

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }

  const matchCompact = /^(\d{4})(\d{2})(\d{2})$/.exec(trimmed);

  if (matchCompact) {
    return `${matchCompact[1]}-${matchCompact[2]}-${matchCompact[3]}`;
  }

  return null;
}

/** Extrahiert einen numerischen Betrag aus einem Preiswert (String oder Zahl). */
export function parsePrice(val: unknown): number | null {
  if (val == null) {
    return null;
  }

  if (typeof val === 'number') {
    return Number.isFinite(val) && val > 0 ? val : null;
  }

  if (typeof val !== 'string') {
    return null;
  }

  let str = val.trim();

  if (!str) {
    return null;
  }

  // Währungssymbole und Buchstaben entfernen
  str = str.replace(/[^0-9.,]/g, '');

  if (!str) {
    return null;
  }

  // Format 1.250,50 vs 1,250.50
  if (str.includes('.') && str.includes(',')) {
    if (str.lastIndexOf(',') > str.lastIndexOf('.')) {
      str = str.replace(/\./g, '').replace(',', '.');
    } else {
      str = str.replace(/,/g, '');
    }
  } else if (str.includes(',')) {
    str = str.replace(',', '.');
  }

  const num = parseFloat(str);
  return Number.isFinite(num) && num > 0 ? Math.round(num * 100) / 100 : null;
}

/** Formatiert eine Zeitangabe (z. B. "15:00:00" -> "15:00"). */
function formatTime(val: unknown): string | null {
  if (!val || typeof val !== 'string') {
    return null;
  }

  const match = /(\d{1,2}:\d{2})/.exec(val);
  return match ? match[1] : val.trim().slice(0, 10);
}

const LODGING_TYPES = new Set([
  'hotel',
  'lodgingbusiness',
  'accommodation',
  'resort',
  'motel',
  'hostel',
  'bedandbreakfast',
  'apartment',
  'house',
  'vacationrental',
  'place',
  'product',
  'localbusiness',
]);

function isLodgingType(typeVal: unknown): boolean {
  if (!typeVal) {
    return false;
  }

  if (typeof typeVal === 'string') {
    return LODGING_TYPES.has(normalizeSchemaType(typeVal));
  }

  if (Array.isArray(typeVal)) {
    return typeVal.some(
      (typeItem) => typeof typeItem === 'string' && LODGING_TYPES.has(normalizeSchemaType(typeItem))
    );
  }

  return false;
}

interface LodgingJsonLdMetadata {
  name: string | null;
  address: string | null;
  city: string | null;
  amount: number | null;
  currency: string | null;
  lat: number | null;
  lng: number | null;
  checkin: string | null;
  checkout: string | null;
  contact: string | null;
}

function appendSafeImage(rawCandidate: unknown, images: string[]): void {
  let candidate: unknown = rawCandidate;

  if (rawCandidate && typeof rawCandidate === 'object') {
    const obj = rawCandidate as Record<string, unknown>;
    candidate = obj.url ?? obj.contentUrl;
  }

  if (!candidate || typeof candidate !== 'string') {
    return;
  }

  let normalized = candidate;

  if (normalized.startsWith('//')) {
    normalized = 'https:' + normalized;
  }

  if (
    isSafeUrl(normalized) &&
    !isGenericPlaceholderImage(normalized) &&
    !images.includes(normalized)
  ) {
    images.push(normalized);
  }
}

function parseJsonLdGeo(rawGeo: unknown): { lat: number; lng: number } | null {
  if (!rawGeo || typeof rawGeo !== 'object') {
    return null;
  }

  const geo = rawGeo as Record<string, unknown>;
  const gLat = parseFloat(String(geo.latitude));
  const gLng = parseFloat(String(geo.longitude));

  if (Number.isFinite(gLat) && Number.isFinite(gLng)) {
    return { lat: gLat, lng: gLng };
  }

  return null;
}

function parseJsonLdOffers(rawOffers: unknown): { amount: number | null; currency: string | null } {
  const offers = (Array.isArray(rawOffers) ? rawOffers[0] : rawOffers) as
    Record<string, unknown> | undefined;

  if (!offers) {
    return { amount: null, currency: null };
  }

  const amount = parsePrice(offers.price ?? offers.lowPrice);
  const currency =
    offers.priceCurrency && typeof offers.priceCurrency === 'string'
      ? offers.priceCurrency.trim()
      : null;

  return { amount, currency };
}

function extractLodgingJsonLdMetadata(
  lodgingObject: Record<string, unknown> | undefined,
  images: string[]
): LodgingJsonLdMetadata {
  const result: LodgingJsonLdMetadata = {
    name: null,
    address: null,
    city: null,
    amount: null,
    currency: null,
    lat: null,
    lng: null,
    checkin: null,
    checkout: null,
    contact: null,
  };

  if (!lodgingObject) {
    return result;
  }

  if (lodgingObject.name && typeof lodgingObject.name === 'string') {
    result.name = cleanAccommodationTitle(lodgingObject.name);
  }

  if (lodgingObject.image) {
    const rawImgs = Array.isArray(lodgingObject.image)
      ? lodgingObject.image
      : [lodgingObject.image];

    for (const img of rawImgs) {
      appendSafeImage(img, images);
    }
  }

  if (lodgingObject.address) {
    const parsed = parsePostalAddress(lodgingObject.address as Record<string, unknown> | string);
    result.address = parsed.address ?? null;
    result.city = parsed.city ?? null;
  }

  const geo = parseJsonLdGeo(lodgingObject.geo);

  if (geo) {
    result.lat = geo.lat;
    result.lng = geo.lng;
  }

  if (lodgingObject.offers) {
    const offers = parseJsonLdOffers(lodgingObject.offers);
    result.amount = offers.amount;
    result.currency = offers.currency;
  }

  if (lodgingObject.checkinTime) {
    result.checkin = formatTime(lodgingObject.checkinTime);
  }

  if (lodgingObject.checkoutTime) {
    result.checkout = formatTime(lodgingObject.checkoutTime);
  }

  if (lodgingObject.telephone && typeof lodgingObject.telephone === 'string') {
    result.contact = lodgingObject.telephone.trim();
  }

  return result;
}

function extractFallbackAddressFromJsonLd(jsonLdBlocks: Record<string, unknown>[]): {
  address: string | null;
  city: string | null;
} {
  const postalObj = jsonLdBlocks.find(
    (obj) =>
      normalizeSchemaType(String(obj['@type'])) === 'postaladdress' ||
      (obj.address && typeof obj.address === 'object')
  );

  if (!postalObj) {
    return { address: null, city: null };
  }

  const addrData =
    normalizeSchemaType(String(postalObj['@type'])) === 'postaladdress'
      ? postalObj
      : (postalObj.address as Record<string, unknown>);

  if (!addrData || typeof addrData !== 'object') {
    return { address: null, city: null };
  }

  const parsed = parsePostalAddress(addrData);
  return {
    address: parsed.address || null,
    city: parsed.city ? parsed.city.split(',')[0].trim() : null,
  };
}

function extractAddressFromMetaTags(html: string): {
  address: string | null;
  city: string | null;
} {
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

  const locParts = [postal, locality].filter(Boolean);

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

function extractHtmlCoordinates(html: string): { lat: number | null; lng: number | null } {
  const stdCoords = extractStandardHtmlCoords(html);

  if (stdCoords.lat != null && stdCoords.lng != null) {
    return stdCoords;
  }

  const bookingCoordsMatch =
    /data-atlas-latlng=["'](-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)["']/i.exec(html) ||
    /booking\.env\.b_map_center_latitude\s*=\s*['"]?(-?\d+\.\d+)['"]?[\s\S]*?booking\.env\.b_map_center_longitude\s*=\s*['"]?(-?\d+\.\d+)['"]?/i.exec(
      html
    ) ||
    /b_map_center_latitude\s*:\s*['"]?(-?\d+\.\d+)['"]?[\s\S]*?b_map_center_longitude\s*:\s*['"]?(-?\d+\.\d+)['"]?/i.exec(
      html
    );

  if (bookingCoordsMatch) {
    const parsedLat = parseFloat(bookingCoordsMatch[1]);
    const parsedLng = parseFloat(bookingCoordsMatch[2]);

    if (Number.isFinite(parsedLat) && Number.isFinite(parsedLng)) {
      return { lat: parsedLat, lng: parsedLng };
    }
  }

  const bboxMatch =
    /data-atlas-bbox=["'](-?\d+\.\d+),(-?\d+\.\d+),(-?\d+\.\d+),(-?\d+\.\d+)["']/i.exec(html);

  if (bboxMatch) {
    const lat1 = parseFloat(bboxMatch[1]);
    const lng1 = parseFloat(bboxMatch[2]);
    const lat2 = parseFloat(bboxMatch[3]);
    const lng2 = parseFloat(bboxMatch[4]);

    if (
      Number.isFinite(lat1) &&
      Number.isFinite(lat2) &&
      Number.isFinite(lng1) &&
      Number.isFinite(lng2)
    ) {
      return { lat: (lat1 + lat2) / 2, lng: (lng1 + lng2) / 2 };
    }
  }

  return { lat: stdCoords.lat, lng: stdCoords.lng };
}

function extractTitleFromMeta(html: string): string | null {
  const ogTitle =
    extractMetaTag(html, 'og:title') ||
    extractMetaTag(html, 'twitter:title') ||
    /<title[^>]*>([^<]+)<\/title>/i.exec(html)?.[1];

  return ogTitle ? cleanAccommodationTitle(ogTitle) : null;
}

function extractTitleFromUrlPath(url: string): string | null {
  if (!url) {
    return null;
  }

  try {
    const parsedUrl = new URL(url);
    const hotelMatch = /\/hotel\/[a-z]{2}\/([^/.]+)/i.exec(parsedUrl.pathname);

    if (hotelMatch) {
      return cleanAccommodationTitle(hotelMatch[1].replace(/-/g, ' '));
    }

    const trivagoMatch = /\/(?:srl|hotel)\/([^/?]+)/i.exec(parsedUrl.pathname);

    if (trivagoMatch) {
      return cleanAccommodationTitle(trivagoMatch[1].replace(/-/g, ' '));
    }
  } catch {
    // Ignoriere Parsing-Fehler
  }

  return null;
}

function extractMetaPrice(html: string): { amount: number | null; currency: string | null } {
  const priceMeta =
    extractMetaTag(html, 'product:price:amount') || extractMetaTag(html, 'og:price:amount');
  const currMeta =
    extractMetaTag(html, 'product:price:currency') || extractMetaTag(html, 'og:price:currency');

  return {
    amount: priceMeta ? parsePrice(priceMeta) : null,
    currency: currMeta ? currMeta.trim() : null,
  };
}

/** Extrahiert Metadaten aus dem geladenen HTML und der Ziel-URL. */
export function extractBookingMetadataFromHtml(
  html: string,
  url: string
): Partial<AccommodationPreview> {
  const images: string[] = [];
  const jsonLdBlocks = extractJsonLdBlocks(html);
  const lodgingObject = jsonLdBlocks.find((b) => isLodgingType(b['@type'])) || jsonLdBlocks[0];
  const lodging = extractLodgingJsonLdMetadata(lodgingObject, images);

  let name = lodging.name || extractTitleFromMeta(html);
  let address = lodging.address;
  let city = lodging.city;
  let amount = lodging.amount;
  let currency = lodging.currency;
  let lat = lodging.lat;
  let lng = lodging.lng;
  let checkin = lodging.checkin;
  let checkout = lodging.checkout;

  const ogImages = [
    ...extractMetaTagsAll(html, 'og:image'),
    ...extractMetaTagsAll(html, 'twitter:image'),
  ];

  for (const img of ogImages) {
    appendSafeImage(img, images);
  }

  const imageUrl = images[0] ?? null;

  if (!address) {
    const fallbackAddr = extractFallbackAddressFromJsonLd(jsonLdBlocks);
    address = fallbackAddr.address;

    if (!city && fallbackAddr.city) {
      city = fallbackAddr.city;
    }
  }

  if (!address) {
    const metaAddr = extractAddressFromMetaTags(html);
    address = metaAddr.address;

    if (!city && metaAddr.city) {
      city = metaAddr.city;
    }
  }

  if (lat == null || lng == null) {
    const htmlCoords = extractHtmlCoordinates(html);
    lat = htmlCoords.lat;
    lng = htmlCoords.lng;
  }

  if (!checkin) {
    const ciMatch = /Check-in[^<>\n]{0,60}?(?:ab|von)\s*(\d{1,2}:\d{2})/i.exec(html);

    if (ciMatch) {
      checkin = formatTime(ciMatch[1]);
    }
  }

  if (!checkout) {
    const coMatch = /Check-out[^<>\n]{0,60}?(?:bis)\s*(\d{1,2}:\d{2})/i.exec(html);

    if (coMatch) {
      checkout = formatTime(coMatch[1]);
    }
  }

  if (amount == null) {
    const metaPrice = extractMetaPrice(html);
    amount = metaPrice.amount;

    if (metaPrice.currency) {
      currency = metaPrice.currency;
    }
  }

  if (!name) {
    name = extractTitleFromUrlPath(url);
  }

  return {
    name,
    imageUrl,
    images,
    category: 'Unterkunft',
    address,
    city,
    amount,
    currency,
    lat,
    lng,
    checkin,
    checkout,
    contact: lodging.contact,
  };
}

const MIN_PRICE_CENTS_DIGITS = 3;
const START_DATE_QUERY_KEYS = ['checkin', 'checkIn', 'check_in', 'arrival', 'from'] as const;
const END_DATE_QUERY_KEYS = ['checkout', 'checkOut', 'check_out', 'departure', 'to'] as const;

function normalizeBookingFetchUrl(
  url: string | null | undefined
): { trimmed: string; normalizedUrl: string } | null {
  if (!url) {
    return null;
  }

  const trimmed = url.trim();
  let normalizedUrl = trimmed;

  if (!/^[a-z]+:\/\//i.test(normalizedUrl)) {
    normalizedUrl = 'https://' + normalizedUrl;
  }

  if (!isSafeUrl(normalizedUrl)) {
    return null;
  }

  return { trimmed, normalizedUrl };
}

async function fetchAccommodationHtml(
  normalizedUrl: string
): Promise<{ html: string; finalUrl: string }> {
  let isBookingDomain = false;

  try {
    const host = new URL(normalizedUrl).hostname.toLowerCase();
    isBookingDomain = host.includes('booking.com') || host.includes('bstatic.com');
  } catch {
    // ignore
  }

  // Booking.com blockiert Standard-Browser-User-Agents mit AWS WAF, erlaubt aber Social Preview Bots
  const primaryUa = isBookingDomain ? PREVIEW_UA : BROWSER_UA;
  const secondaryUa = isBookingDomain ? BROWSER_UA : PREVIEW_UA;

  const fetchResult = await fetchWithFollowRedirects(normalizedUrl, primaryUa);
  let html = fetchResult?.html || '';
  let finalUrl = fetchResult?.finalUrl || normalizedUrl;

  if (!html || isBotChallenge(html)) {
    const retryResult = await fetchWithFollowRedirects(normalizedUrl, secondaryUa);

    if (retryResult?.html && !isBotChallenge(retryResult.html)) {
      html = retryResult.html;
      finalUrl = retryResult.finalUrl;
    }
  }

  return { html, finalUrl };
}

function findFirstDateParam(
  keys: readonly string[],
  getParam: (name: string) => string | null | undefined
): string | null {
  for (const key of keys) {
    const parsed = parseDateParam(getParam(key));

    if (parsed) {
      return parsed;
    }
  }

  return null;
}

function extractQueryBookingParams(
  normalizedUrl: string,
  finalUrl: string
): { startDate: string | null; endDate: string | null; priAmount: number | null } {
  let startDate: string | null = null;
  let endDate: string | null = null;
  let priAmount: number | null = null;

  try {
    const origUrl = new URL(normalizedUrl);
    const finalParsed = finalUrl !== normalizedUrl ? new URL(finalUrl) : null;
    const getParam = (name: string) =>
      origUrl.searchParams.get(name) || finalParsed?.searchParams.get(name);

    startDate = findFirstDateParam(START_DATE_QUERY_KEYS, getParam);
    endDate = findFirstDateParam(END_DATE_QUERY_KEYS, getParam);

    // Trivago Datumsbereich (;dr-YYYYMMDD-YYYYMMDD)
    if (!startDate || !endDate) {
      const searchParam = getParam('search') || '';
      const drMatch = /;?dr-(\d{4})(\d{2})(\d{2})-(\d{4})(\d{2})(\d{2})/i.exec(searchParam);

      if (drMatch) {
        startDate ??= `${drMatch[1]}-${drMatch[2]}-${drMatch[3]}`;
        endDate ??= `${drMatch[4]}-${drMatch[5]}-${drMatch[6]}`;
      }
    }

    // Preis aus Booking sr_pri_blocks extrahieren falls vorhanden (z. B. sr_pri_blocks=...__23409 -> 234.09)
    const priParam = getParam('sr_pri_blocks');
    const priMatch = priParam ? /__(\d+)(?:$|&)/.exec(priParam) : null;

    if (priMatch && priMatch[1].length >= MIN_PRICE_CENTS_DIGITS) {
      const cents = parseInt(priMatch[1], 10);

      if (!Number.isNaN(cents) && cents > 0) {
        priAmount = Math.round((cents / 100) * 100) / 100;
      }
    }
  } catch {
    // Ignoriere URL-Fehler
  }

  return { startDate, endDate, priAmount };
}

async function resolveFallbackGeocode(meta: Partial<AccommodationPreview>): Promise<{
  lat: number | null;
  lng: number | null;
  address: string | null;
}> {
  const lat = meta.lat ?? null;
  const lng = meta.lng ?? null;
  const address = meta.address ?? null;

  if ((lat != null && lng != null) || (!address && !(meta.name && meta.city))) {
    return { lat, lng, address };
  }

  try {
    const query = address || `${meta.name}, ${meta.city}`;
    const searchRes = await searchPlaces({ q: query, limit: 1 });

    if (searchRes.length > 0) {
      return {
        lat: searchRes[0].lat,
        lng: searchRes[0].lng,
        address: address || searchRes[0].formatted_address || null,
      };
    }
  } catch {
    // Geocoding-Fehler stillschweigend ignorieren
  }

  return { lat, lng, address };
}

/** Lädt eine Unterkunfts-URL ab, folgt Redirects sicher und extrahiert strukturierte Metadaten. */
export async function fetchAccommodationPreview(
  url: string | null | undefined
): Promise<AccommodationPreview | null> {
  const normalized = normalizeBookingFetchUrl(url);

  if (!normalized) {
    return null;
  }

  const { html, finalUrl } = await fetchAccommodationHtml(normalized.normalizedUrl);
  const meta = html ? extractBookingMetadataFromHtml(html, finalUrl) : {};
  const queryParams = extractQueryBookingParams(normalized.normalizedUrl, finalUrl);

  let amount = meta.amount ?? null;
  let currency = meta.currency ?? null;

  if (amount == null && queryParams.priAmount != null) {
    amount = queryParams.priAmount;
    currency ||= 'EUR';
  }

  const geocoded = await resolveFallbackGeocode(meta);

  return {
    name: meta.name ?? null,
    imageUrl: meta.imageUrl ?? null,
    images: meta.images ?? [],
    category: 'Unterkunft',
    address: geocoded.address,
    city: meta.city ?? null,
    amount,
    currency,
    lat: geocoded.lat,
    lng: geocoded.lng,
    checkin: meta.checkin ?? null,
    checkout: meta.checkout ?? null,
    startDate: queryParams.startDate,
    endDate: queryParams.endDate,
    contact: meta.contact ?? null,
    sourceUrl: cleanBookingUrl(normalized.trimmed),
  };
}
