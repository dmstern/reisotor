import { isSafeUrl } from './mapsLink.js';

export const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

export const PREVIEW_UA =
  'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)';

export const MAX_REDIRECT_HOPS = 5;
export const MAX_BOT_CHALLENGE_HTML_LENGTH = 80000;
export const FETCH_TIMEOUT_MS = 6000;
export const HTTP_REDIRECT_MIN = 300;
export const HTTP_REDIRECT_MAX = 400;
export const HTTP_ERROR_MIN = 400;

const TRACKING_QUERY_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'fbclid',
  'gclid',
  'msclkid',
  'ref',
  'referrer',
  // Booking.com Tracking & Session-Parameter
  'aid',
  'label',
  'sid',
  'srepoch',
  'srpvid',
  'ucfs',
  'hapos',
  'hpos',
  'matching_block_id',
  'sb_price_type',
  'sr_order',
  'sr_pri_blocks',
  'type',
  // Airbnb Tracking-Parameter
  'source_impression_id',
  'previous_page_section_name',
  'federated_search_id',
  'search_id',
  'section_id',
  // Trivago Tracking-Parameter
  'pceid',
  'psrid',
]);

/** Dekodiert gängige HTML-Entities in extrahierten Titeln und Metadaten. */
export function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ');
}

/**
 * Bereinigt eine externe Web- oder Buchungs-URL von überflüssigen Marketing- und
 * Tracking-Parametern, behält jedoch funktionale Parameter (z. B. Reisedaten, IDs) bei.
 */
export function cleanExternalUrl(rawUrl: string): string {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return '';
  }

  const trimmed = rawUrl.trim();
  let normalized = trimmed;

  if (!/^[a-z]+:\/\//i.test(normalized)) {
    normalized = 'https://' + normalized;
  }

  try {
    const url = new URL(normalized);
    const keysToDelete: string[] = [];
    url.searchParams.forEach((_, key) => {
      const lower = key.toLowerCase();

      if (TRACKING_QUERY_PARAMS.has(lower) || lower.startsWith('utm_')) {
        keysToDelete.push(key);
      }
    });

    for (const key of keysToDelete) {
      url.searchParams.delete(key);
    }

    return url.toString();
  } catch {
    return trimmed;
  }
}

export function normalizeSchemaType(val: string): string {
  return val
    .replace(/^https?:\/\/schema\.org\//i, '')
    .replace(/^schema:/i, '')
    .toLowerCase();
}

function collectJsonLdObjects(obj: unknown, target: Record<string, unknown>[]) {
  if (!obj) {
    return;
  }

  if (Array.isArray(obj)) {
    for (const item of obj) {
      collectJsonLdObjects(item, target);
    }

    return;
  }

  if (typeof obj !== 'object') {
    return;
  }

  const rec = obj as Record<string, unknown>;
  target.push(rec);

  if (rec['@graph']) {
    collectJsonLdObjects(rec['@graph'], target);
  }
}

/** Parst alle JSON-LD Skriptblöcke aus dem HTML und flacht Arrays / @graph-Strukturen ab. */
export function extractJsonLdBlocks(html: string): Record<string, unknown>[] {
  const results: Record<string, unknown>[] = [];
  const scriptRegex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;

  while ((match = scriptRegex.exec(html)) !== null) {
    const rawJson = match[1]?.trim();

    if (!rawJson) {
      continue;
    }

    try {
      const parsed: unknown = JSON.parse(rawJson);
      collectJsonLdObjects(parsed, results);
    } catch {
      // Ignoriere invalides JSON
    }
  }

  return results;
}

export function extractMetaTag(html: string, nameOrProperty: string): string | null {
  const escaped = nameOrProperty.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regexes = [
    new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`, 'i'),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`, 'i'),
  ];

  for (const reg of regexes) {
    const match = reg.exec(html);

    if (match?.[1]) {
      return match[1].trim();
    }
  }

  return null;
}

export function extractMetaTagsAll(html: string, nameOrProperty: string): string[] {
  const escaped = nameOrProperty.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const results: string[] = [];
  const regexes = [
    new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`, 'gi'),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`, 'gi'),
  ];

  for (const reg of regexes) {
    let match: RegExpExecArray | null;

    while ((match = reg.exec(html)) !== null) {
      if (match[1]) {
        results.push(match[1].trim());
      }
    }
  }

  return results;
}

export function parsePostalAddress(addr: Record<string, unknown> | string | undefined): {
  address: string | null;
  city: string | null;
} {
  if (!addr) {
    return { address: null, city: null };
  }

  if (typeof addr === 'string') {
    return { address: addr.trim(), city: null };
  }

  if (typeof addr !== 'object') {
    return { address: null, city: null };
  }

  let city: string | null = null;
  let address: string | null = null;

  const street = addr.streetAddress ? String(addr.streetAddress).trim() : '';
  const postal = addr.postalCode ? String(addr.postalCode).trim() : '';
  const locality = addr.addressLocality ? String(addr.addressLocality).trim() : '';
  let country = '';

  if (typeof addr.addressCountry === 'string') {
    country = addr.addressCountry.trim();
  } else if (addr.addressCountry) {
    country = (addr.addressCountry as { name?: string })?.name?.trim() || '';
  }

  if (locality) {
    city = locality;
  }

  if (street) {
    const zipCityMatch = /\b\d{4,5}\s+([A-Za-zäöüÄÖÜß\s-]+?)(?:,|$)/.exec(street);

    if (zipCityMatch?.[1].trim()) {
      city = zipCityMatch[1].trim();
    }
  }

  if (street && ((postal && street.includes(postal)) || (country && street.includes(country)))) {
    address = street;
  } else {
    const parts: string[] = [];

    if (street) {
      parts.push(street);
    }

    const locParts: string[] = [];

    if (postal) {
      locParts.push(postal);
    }

    if (locality && (!street || !street.includes(locality))) {
      locParts.push(locality);
    }

    if (locParts.length > 0) {
      parts.push(locParts.join(' '));
    }

    if (country && (!street || !street.includes(country))) {
      parts.push(country);
    }

    if (parts.length > 0) {
      address = parts.join(', ');
    }
  }

  return { address, city };
}

/** Extrahiert Koordinaten aus gängigen HTML-Meta-Tags, Attributen und eingebetteten Karten-Links. */
export function extractStandardHtmlCoords(html: string): {
  lat: number | null;
  lng: number | null;
} {
  const pLat = extractMetaTag(html, 'place:location:latitude');
  const pLng = extractMetaTag(html, 'place:location:longitude');

  if (pLat && pLng) {
    const parsedLat = parseFloat(pLat);
    const parsedLng = parseFloat(pLng);

    if (Number.isFinite(parsedLat) && Number.isFinite(parsedLng)) {
      return { lat: parsedLat, lng: parsedLng };
    }
  }

  const geoPos = extractMetaTag(html, 'geo.position') || extractMetaTag(html, 'ICBM');

  if (geoPos) {
    const parts = geoPos.split(/[;,]/).map((str) => parseFloat(str.trim()));

    if (parts.length >= 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
      return { lat: parts[0], lng: parts[1] };
    }
  }

  const standardCoordsMatch =
    /data-lat=["'](-?\d+\.\d+)["'][\s\S]*?data-lng=["'](-?\d+\.\d+)["']/i.exec(html) ||
    /"latitude"\s*:\s*(-?\d+\.\d+)\s*,\s*"longitude"\s*:\s*(-?\d+\.\d+)/i.exec(html) ||
    /"lat"\s*:\s*(-?\d+\.\d+)\s*,\s*"lng"\s*:\s*(-?\d+\.\d+)/i.exec(html) ||
    /maps\.google\.[a-z.]+(?:\/maps)?\?[^"']*?[?&](?:q|ll|center|markers)=(-?\d+\.\d+),(-?\d+\.\d+)/i.exec(
      html
    ) ||
    /maps\.googleapis\.com\/maps\/api\/staticmap\?[^"']*?[?&](?:center|markers)=(-?\d+\.\d+),(-?\d+\.\d+)/i.exec(
      html
    ) ||
    /openstreetmap\.org[^\s"']*?[?&]mlat=(-?\d+\.\d+)[?&]mlon=(-?\d+\.\d+)/i.exec(html);

  if (standardCoordsMatch) {
    const parsedLat = parseFloat(standardCoordsMatch[1]);
    const parsedLng = parseFloat(standardCoordsMatch[2]);

    if (Number.isFinite(parsedLat) && Number.isFinite(parsedLng)) {
      return { lat: parsedLat, lng: parsedLng };
    }
  }

  return { lat: null, lng: null };
}

/** Erkennt typische WAF- oder Bot-Challenge-Seiten (AWS WAF, Cloudflare, Imperva/Incapsula). */
export function isBotChallenge(html: string): boolean {
  if (!html || html.length > MAX_BOT_CHALLENGE_HTML_LENGTH) {
    return false;
  }

  return (
    html.includes('awsWafCookieDomainList') ||
    html.includes('challenge.js') ||
    html.includes('cf-browser-verification') ||
    html.includes('challenge-running') ||
    html.includes('Just a moment...') ||
    html.includes('_Incapsula_Resource') ||
    html.includes('Incapsula incident ID')
  );
}

/** Lädt eine URL mit manuellem Redirect-Following und SSRF-Prüfung auf jedem Hop. */
export async function fetchWithFollowRedirects(
  initialUrl: string,
  userAgent: string
): Promise<{ html: string; finalUrl: string; status?: number } | null> {
  let current = initialUrl;
  let finalHtml = '';
  let finalUrl = initialUrl;
  let finalStatus: number | undefined;

  const headers = {
    'User-Agent': userAgent,
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'de-DE,de;q=0.9,en-US;q=0.8,en;q=0.7',
  };

  for (let hop = 0; hop < MAX_REDIRECT_HOPS; hop++) {
    if (!isSafeUrl(current)) {
      return null;
    }

    let res: Response;

    try {
      res = await fetch(current, {
        redirect: 'manual',
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers,
      });
    } catch {
      break;
    }

    const location = res.headers?.get?.('location');

    if (
      location &&
      (res.status == null || (res.status >= HTTP_REDIRECT_MIN && res.status < HTTP_REDIRECT_MAX))
    ) {
      try {
        current = new URL(location, current).toString();
      } catch {
        break;
      }

      continue;
    }

    try {
      finalStatus = typeof res.status === 'number' ? res.status : undefined;
      finalHtml = await res.text();
      finalUrl = res.url || current;
      break;
    } catch {
      break;
    }
  }

  return { html: finalHtml, finalUrl, status: finalStatus };
}
