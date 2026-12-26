import leaflet from 'leaflet';
import { useIconStyleStore } from '../stores/iconStyle';
import { tablerMarkerSvg } from './tablerMarkerSvg';
import type { IconDef } from './icon';

// Leaflets Default-Attribution-Prefix stellt der "Leaflet"-Verlinkung eine kleine
// Ukraine-Flaggen-SVG voran (Control.Attribution.js, seit 2022 aus Solidarität fest einprogrammiert,
// nicht konfigurierbar außer durch komplettes Überschreiben des prefix). Gleicher Link-Text/-Ziel,
// nur ohne die Flagge – an alle Karten mit sichtbarer Attribution-Control übergeben (siehe
// TripMap.vue/LocationPicker.vue; ExcursionMiniMap.vue braucht das nicht, da dort
// attributionControl:false).
export const LEAFLET_ATTRIBUTION_PREFIX =
  '<a href="https://leafletjs.com" title="A JavaScript library for interactive maps">Leaflet</a>';

// Ein Marker-Glyph ist entweder ein reines Emoji (String - z. B. das frei gewählte Nutzer-Avatar,
// siehe TripMap.vue's compassPin(auth.user.avatar, ...)/cachedEmojiPin(user.avatar, ...) - bleibt
// IMMER Emoji, unabhängig von der iconStyle-Einstellung, da es Identitätsdaten sind, kein festes
// Konzept mit Tabler-Äquivalent) oder ein IconDef (Kategorie-/Ortsmarker aus den Registries, siehe
// utils/icon.ts) - dann style-abhängig entweder Emoji oder eine rohe Tabler-SVG (tablerMarkerSvg.ts,
// kein Fallback-Icon kuratiert -> bleibt ebenfalls Emoji).
export type MarkerGlyph = IconDef | string;

function markerGlyphHtml(icon: MarkerGlyph, sizePx: number): string {
  if (typeof icon === 'string') {
    return `<span style="font-size:${sizePx}px;line-height:1;">${icon}</span>`;
  }

  const iconStyle = useIconStyleStore();

  if (iconStyle.styleForGroup('categories') === 'emoji') {
    return `<span style="font-size:${sizePx}px;line-height:1;">${icon.emoji}</span>`;
  }

  const svg = tablerMarkerSvg(icon.id, 'outline', sizePx);
  return svg
    ? `<span style="color:#fff;display:inline-flex;width:${sizePx}px;height:${sizePx}px;">${svg}</span>`
    : `<span style="font-size:${sizePx}px;line-height:1;">${icon.emoji}</span>`;
}

// Aus TripMap.vue extrahiert: Marker-Icon- und Bogen-Routen-Helfer, die jetzt sowohl von der
// großen Karte als auch von der kleinen Ausflug-Mini-Karte (ExcursionMiniMap.vue) gebraucht
// werden – ein gemeinsamer Icon-Cache spart auf dem ressourcenschwachen Pi 2 unnötige
// L.DivIcon-Instanzen, egal welche Karte gerade rendert.
// `large`: dezent vergrößerte Variante für den aktuell hervorgehobenen Punkt (siehe
// TripMap.vue's drawers.mapFocusKey-Kopplung mit der Spots-/Detail-Ansicht) – eigener
// Cache-Eintrag pro Größe, da L.DivIcon-Instanzen unveränderlich sind.
const EMOJI_PIN_LARGE_SIZE = 54;
const EMOJI_PIN_DEFAULT_SIZE = 32;
const EMOJI_PIN_LARGE_FONT = 25;
const EMOJI_PIN_DEFAULT_FONT = 15;
const IMAGE_PIN_LARGE_SIZE = 56;
const IMAGE_PIN_DEFAULT_SIZE = 42;
const IMAGE_PIN_LARGE_THUMB = 42;
const IMAGE_PIN_DEFAULT_THUMB = 30;
const IMAGE_PIN_LARGE_FALLBACK_FONT = 20;
const IMAGE_PIN_DEFAULT_FALLBACK_FONT = 14;
const COMPASS_PIN_ICON_FONT = 16;
const CANDIDATE_PIN_SIZE = 32;
const CANDIDATE_PIN_FONT_SIZE = 13;
const ARC_CURVE_OFFSET_FACTOR = 0.15;
const FOCUS_PULSE_INSET_PX = 10;

function focusPulseRingHtml(color: string): string {
  const safeColor = escapeHtmlAttr(color);
  return `<div class="map-pulse-ring map-focus-pulse-ring" style="position:absolute;inset:-${FOCUS_PULSE_INSET_PX}px;border-radius:var(--radius-pill,9999px);background:${safeColor};pointer-events:none;"></div>`;
}

export function emojiPin(icon: MarkerGlyph, color: string, large = false, pulsing = false) {
  const size = large ? EMOJI_PIN_LARGE_SIZE : EMOJI_PIN_DEFAULT_SIZE;
  const fontSize = large ? EMOJI_PIN_LARGE_FONT : EMOJI_PIN_DEFAULT_FONT;
  const pinHtml = `<div style="position:relative;width:${size}px;height:${size}px;border-radius:50% 50% 50% 0;background:${color};
      transform:rotate(-45deg);display:flex;align-items:center;justify-content:center;
      box-shadow:0 2px 6px rgba(0,0,0,.35);border:2px solid white;">
      <span style="transform:rotate(45deg);">${markerGlyphHtml(icon, fontSize)}</span></div>`;
  return leaflet.divIcon({
    html: pulsing
      ? `<div style="position:relative;width:${size}px;height:${size}px;">${focusPulseRingHtml(color)}${pinHtml}</div>`
      : pinHtml,
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size],
    popupAnchor: [0, -size + 2],
  });
}

const iconCache = new Map<string, leaflet.DivIcon>();

export function cachedEmojiPin(icon: MarkerGlyph, color: string, large = false, pulsing = false) {
  const iconStyle = useIconStyleStore();
  const identity = typeof icon === 'string' ? `emoji:${icon}` : `def:${icon.id}`;
  const key = `${identity}|${iconStyle.styleForGroup('categories')}|${color}|${large}|${pulsing}`;
  let cached = iconCache.get(key);

  if (!cached) {
    cached = emojiPin(icon, color, large, pulsing);
    iconCache.set(key, cached);
  }

  return cached;
}

const DEFAULT_CANDIDATE_PIN_COLOR = 'var(--color-primary, #9141ac)';
const DEFAULT_CANDIDATE_PIN_TEXT_COLOR = 'var(--color-primary-contrast, #ffffff)';

export interface NumberedPreviewPinOptions {
  color?: string;
  textColor?: string;
  extraClass?: string;
  pulsing?: boolean;
}

export function numberedPreviewPin(number: number, options: NumberedPreviewPinOptions = {}) {
  const {
    color = DEFAULT_CANDIDATE_PIN_COLOR,
    textColor = DEFAULT_CANDIDATE_PIN_TEXT_COLOR,
    extraClass = '',
    pulsing = false,
  } = options;
  const size = CANDIDATE_PIN_SIZE;
  const label = escapeHtmlAttr(String(number));
  const safeColor = escapeHtmlAttr(color);
  const safeTextColor = escapeHtmlAttr(textColor);
  const className = extraClass
    ? `location-candidate-marker ${extraClass}`
    : 'location-candidate-marker';
  const pinHtml = `<div class="candidate-map-pin" style="position:relative;width:${size}px;height:${size}px;border-radius:50% 50% 50% 0;background:${safeColor};color:${safeTextColor};
      transform:rotate(-45deg) scale(var(--candidate-pin-scale, 1));display:flex;align-items:center;justify-content:center;
      box-shadow:var(--candidate-pin-shadow, 0 2px 6px rgba(0,0,0,.35));border:2px solid #ffffff;
      font-family:var(--font-sans,sans-serif);font-size:${CANDIDATE_PIN_FONT_SIZE}px;font-weight:700;
      font-variant-numeric:tabular-nums;line-height:1;">
      <span style="transform:rotate(45deg);">${label}</span></div>`;
  return leaflet.divIcon({
    html: pulsing
      ? `<div style="position:relative;width:${size}px;height:${size}px;">${focusPulseRingHtml(color)}${pinHtml}</div>`
      : pinHtml,
    className,
    iconSize: [size, size],
    iconAnchor: [size / 2, size],
    popupAnchor: [0, -size + 2],
  });
}

const candidateIconCache = new Map<string, leaflet.DivIcon>();

export function cachedNumberedPreviewPin(number: number, options: NumberedPreviewPinOptions = {}) {
  const {
    color = DEFAULT_CANDIDATE_PIN_COLOR,
    textColor = DEFAULT_CANDIDATE_PIN_TEXT_COLOR,
    extraClass = '',
    pulsing = false,
  } = options;
  const key = `${number}|${color}|${textColor}|${extraClass}|${pulsing}`;
  let cached = candidateIconCache.get(key);

  if (!cached) {
    cached = numberedPreviewPin(number, { color, textColor, extraClass, pulsing });
    candidateIconCache.set(key, cached);
  }

  return cached;
}

function escapeHtmlAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// Marker-Pin mit Foto-Thumbnail für Aufnahmestandorte von Bildern (z. B. aus Notizen/Tagebuch mit
// EXIF-GPS-Metadaten). Baut auf derselben markanten Teardrop-Pin-Silhouette auf wie emojiPin(),
// bettet das Foto aber als runden Zuschnitt im Pin-Kopf ein (inkl. 🖼️-Fallback, falls das Bild noch lädt
// oder nicht verfügbar ist).
export interface ImagePinOptions {
  dateBadge?: string | null;
  pulsing?: boolean;
}

function resolveImagePinOptions(
  dateBadgeOrOptions?: string | ImagePinOptions | null
): Required<ImagePinOptions> {
  if (dateBadgeOrOptions && typeof dateBadgeOrOptions === 'object') {
    return {
      dateBadge: dateBadgeOrOptions.dateBadge ?? null,
      pulsing: Boolean(dateBadgeOrOptions.pulsing),
    };
  }

  return {
    dateBadge: dateBadgeOrOptions ?? null,
    pulsing: false,
  };
}

export function imagePin(
  imageUrl: string,
  color: string,
  large = false,
  dateBadgeOrOptions?: string | ImagePinOptions | null
) {
  const { dateBadge, pulsing } = resolveImagePinOptions(dateBadgeOrOptions);
  const size = large ? IMAGE_PIN_LARGE_SIZE : IMAGE_PIN_DEFAULT_SIZE;
  const thumbSize = large ? IMAGE_PIN_LARGE_THUMB : IMAGE_PIN_DEFAULT_THUMB;
  const fallbackSize = large ? IMAGE_PIN_LARGE_FALLBACK_FONT : IMAGE_PIN_DEFAULT_FALLBACK_FONT;
  const safeUrl = escapeHtmlAttr(imageUrl);
  const badgeHtml = dateBadge
    ? `<span class="photo-pin-date-badge">${escapeHtmlAttr(dateBadge)}</span>`
    : '';
  const pulseHtml = pulsing ? focusPulseRingHtml(color) : '';
  return leaflet.divIcon({
    html: `<div class="photo-map-pin-container" style="position:relative;width:${size}px;height:${size}px;display:flex;justify-content:center;">
      ${pulseHtml}
      <div class="photo-map-pin ${large ? 'photo-map-pin--large' : ''}" style="position:relative;width:${size}px;height:${size}px;border-radius:50% 50% 50% 0;background:${color};
        transform:rotate(-45deg);display:flex;align-items:center;justify-content:center;
        box-shadow:0 3px 10px rgba(0,0,0,.4);border:2.5px solid white;">
        <div style="transform:rotate(45deg);width:${thumbSize}px;height:${thumbSize}px;border-radius:50%;overflow:hidden;
          background:#1a1a1a;display:flex;align-items:center;justify-content:center;position:relative;">
          <span style="position:absolute;font-size:${fallbackSize}px;line-height:1;user-select:none;">🖼️</span>
          <img src="${safeUrl}" alt="" style="position:relative;width:100%;height:100%;object-fit:cover;display:block;border-radius:50%;" onerror="this.style.display='none'" />
        </div>
      </div>
      ${badgeHtml}
    </div>`,
    className: 'photo-marker-pin',
    iconSize: [size, size],
    iconAnchor: [size / 2, size],
    popupAnchor: [0, -size + 2],
  });
}

const imageIconCache = new Map<string, leaflet.DivIcon>();

export function cachedImagePin(
  imageUrl: string,
  color: string,
  large = false,
  dateBadgeOrOptions?: string | ImagePinOptions | null
) {
  const { dateBadge, pulsing } = resolveImagePinOptions(dateBadgeOrOptions);
  const key = `${imageUrl}|${color}|${large}|${dateBadge ?? ''}|${pulsing}`;
  let cached = imageIconCache.get(key);

  if (!cached) {
    cached = imagePin(imageUrl, color, large, { dateBadge, pulsing });
    imageIconCache.set(key, cached);
  }

  return cached;
}

// Für den eigenen Standort auf der Karte (TripMap.vue, Live-Standort): derselbe Pin wie emojiPin(),
// zusätzlich von einem pulsierenden Ring umgeben (CSS-Animation "map-pulse-ring", siehe TripMap.vue's
// zweiter, bewusst NICHT scoped-er <style>-Block – Leaflets dynamisch per innerHTML eingefügtes
// Markup bekommt keine Vue-Scoping-Attribute, ein @keyframes-Regelsatz muss daher global gelten).
export function pulsingEmojiPin(icon: MarkerGlyph, color: string) {
  const size = 32;
  return leaflet.divIcon({
    html: `<div style="position:relative;width:${size}px;height:${size}px;">
      <div class="map-pulse-ring" style="position:absolute;inset:-10px;border-radius:50%;background:${color};"></div>
      <div style="position:relative;width:${size}px;height:${size}px;border-radius:50% 50% 50% 0;background:${color};
        transform:rotate(-45deg);display:flex;align-items:center;justify-content:center;
        box-shadow:0 2px 6px rgba(0,0,0,.35);border:2px solid white;">
        <span style="transform:rotate(45deg);">${markerGlyphHtml(icon, EMOJI_PIN_DEFAULT_FONT)}</span>
      </div>
    </div>`,
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size],
    popupAnchor: [0, -size + 2],
  });
}

// Eigener Standort auf der großen Karte (TripMap.vue, Live-Standort): bewusst ein Kreis statt des
// Pin-Ballons (emojiPin/pulsingEmojiPin oben) - ein Pin zeigt "hier ist ein Ort", während die
// eigene Position sich bewegt und (bei vorhandenem Kompass) eine Blickrichtung hat, wie man es von
// Google/Apple Maps kennt. Zeigt trotzdem weiterhin das eigene Avatar-Emoji im Kreis (wie vorher der
// Pin-Ballon) statt eines schlichten Punkts, damit "das bin ich" auf einen Blick erkennbar bleibt.
// `headingDeg` (0 = Norden, im Uhrzeigersinn, siehe TripMap.vue's headingFromOrientationEvent()) ist
// optional - ohne Kompasszugriff (kein Sensor, Berechtigung verweigert, Desktop ohne Gerätesensor)
// bleibt der Kegel schlicht weg, nur der Kreis bleibt sichtbar. Pulsierender Ring (.map-pulse-ring,
// siehe der globale <style>-Block in TripMap.vue) bleibt wie zuvor bei pulsingEmojiPin() erhalten.
export function compassPin(icon: MarkerGlyph, color: string, headingDeg: number | null) {
  const size = 64;
  const dotSize = 34;
  const half = size / 2;
  // Klassischer CSS-Dreieck-Trick (0 Breite/Höhe, zwei transparente Seitenborder + eine gefüllte
  // Bottom-Border) ergibt ein nach oben zeigendes Dreieck - "oben" entspricht Norden, da Leaflet die
  // Karte hier nicht mitrotiert. transform-origin am unteren Rand des Dreiecks (= Zentrum des
  // Punkts) statt der Mitte, damit die Rotation um den Standortpunkt selbst erfolgt statt um die
  // Dreiecksmitte zu "eiern".
  // Eigene Klassen (statt nur Inline-Styles wie bei den übrigen Icon-Fabriken oben) - erlauben
  // e2e-Tests, gezielt "ist das der Kreis-Marker?" bzw. "ist der Richtungskegel gerade sichtbar?" zu
  // prüfen, ohne Inline-Style-Strings parsen zu müssen (siehe own-location-marker.spec.ts).
  const cone =
    headingDeg == null
      ? ''
      : `<div class="own-location-cone" style="position:absolute;left:50%;top:50%;width:0;height:0;
          border-left:12px solid transparent;border-right:12px solid transparent;
          border-bottom:28px solid ${color};opacity:.6;
          transform-origin:50% 100%;transform:translate(-50%,-100%) rotate(${headingDeg}deg);"></div>`;
  return leaflet.divIcon({
    html: `<div class="own-location-marker" style="position:relative;width:${size}px;height:${size}px;">
      <div class="map-pulse-ring" style="position:absolute;left:50%;top:50%;width:${dotSize + 10}px;height:${dotSize + 10}px;
        margin:${-(dotSize + 10) / 2}px 0 0 ${-(dotSize + 10) / 2}px;border-radius:50%;background:${color};"></div>
      ${cone}
      <div style="position:absolute;left:50%;top:50%;width:${dotSize}px;height:${dotSize}px;
        margin:${-dotSize / 2}px 0 0 ${-dotSize / 2}px;border-radius:50%;background:${color};
        border:3px solid white;box-shadow:0 1px 5px rgba(0,0,0,.4);
        display:flex;align-items:center;justify-content:center;">${markerGlyphHtml(icon, COMPASS_PIN_ICON_FONT)}</div>
    </div>`,
    className: '',
    iconSize: [size, size],
    iconAnchor: [half, half],
  });
}

// Sample-Punkte für einen gestrichelten Bogen zwischen zwei Koordinaten (quadratische Bezier-
// Kurve, Kontrollpunkt senkrecht zur Verbindungslinie versetzt) – rein optisch, wie man es von
// schematischen Flugrouten-Darstellungen kennt, keine echte Streckenführung/Großkreisberechnung.
export function arcPoints(
  from: leaflet.LatLngExpression,
  to: leaflet.LatLngExpression,
  segments = 32
): leaflet.LatLngExpression[] {
  const [lat1, lng1] = from as [number, number];
  const [lat2, lng2] = to as [number, number];
  const dLat = lat2 - lat1;
  const dLng = lng2 - lng1;
  // Versatz proportional zur Streckenlänge (dLat/dLng selbst) – kurze Routen bekommen dadurch
  // automatisch einen dezenteren, lange einen deutlicheren Bogen. 0.15 ist ein reiner Optik-Faktor.
  const controlLat = (lat1 + lat2) / 2 - dLng * ARC_CURVE_OFFSET_FACTOR;
  const controlLng = (lng1 + lng2) / 2 + dLat * ARC_CURVE_OFFSET_FACTOR;
  const points: leaflet.LatLngExpression[] = [];

  for (let i = 0; i <= segments; i++) {
    const progress = i / segments;
    const lat =
      (1 - progress) ** 2 * lat1 +
      2 * (1 - progress) * progress * controlLat +
      progress ** 2 * lat2;
    const lng =
      (1 - progress) ** 2 * lng1 +
      2 * (1 - progress) * progress * controlLng +
      progress ** 2 * lng2;
    points.push([lat, lng]);
  }

  return points;
}

// Verkettet arcPoints() über beliebig viele Wegpunkte zu einer durchgehenden Route – Startpunkt
// jedes Folgesegments wird weggelassen, sonst wäre er doppelt (identisch mit dem Endpunkt des
// vorigen Segments). Braucht mindestens 2 Punkte, sonst wird ein leeres Array zurückgegeben.
export function arcRoute(
  coords: leaflet.LatLngExpression[],
  segments = 32
): leaflet.LatLngExpression[] {
  if (coords.length < 2) {
    return [];
  }

  const arced: leaflet.LatLngExpression[] = [];

  for (let i = 0; i < coords.length - 1; i++) {
    const segment = arcPoints(coords[i], coords[i + 1], segments);
    arced.push(...(i === 0 ? segment : segment.slice(1)));
  }

  return arced;
}

const ROUTE_COLOR_CYCLING = '#10b981';
const ROUTE_COLOR_WALKING = '#a855f7';
const ROUTE_COLOR_DRIVING = '#3b82f6';
const ROUTE_COLOR_DEFAULT = '#06b6d4';
const CASING_DEFAULT_COLOR = '#ffffff';

const CASING_EXTRA_WEIGHT = 3;
const DEFAULT_ROUTE_WEIGHT = 4;
const CASING_SOLID_OPACITY = 0.85;
const CASING_DASHED_OPACITY = 0.6;
const ROUTE_SOLID_OPACITY = 0.95;
const ROUTE_DASHED_OPACITY = 0.88;

export interface CasedPolylineOptions {
  color: string;
  weight?: number;
  opacity?: number;
  dashArray?: string;
  className?: string;
}

/**
 * Ermittelt die Linienfarbe für ein Verkehrsmittel oder Routing-Profil.
 * Bewusst abseits der OSM-Straßenfarben (Orange/Ocker/Rosa) gewählt, damit Routen
 * sowohl auf heller als auch auf invertierter Dark-Mode-Karte klar erkennbar bleiben.
 */
export function getRouteColor(
  transportType?: string | null,
  routingProfile?: string | null
): string {
  if (routingProfile === 'cycling-regular') {
    return ROUTE_COLOR_CYCLING;
  }

  if (routingProfile === 'foot-walking') {
    return ROUTE_COLOR_WALKING;
  }

  if (routingProfile === 'driving-car') {
    return ROUTE_COLOR_DRIVING;
  }

  const normalizedType = transportType?.trim().toLowerCase();

  if (normalizedType === 'fahrrad') {
    return ROUTE_COLOR_CYCLING;
  }

  if (normalizedType === 'zu fuß' || normalizedType === 'zu fuss') {
    return ROUTE_COLOR_WALKING;
  }

  if (normalizedType === 'auto') {
    return ROUTE_COLOR_DRIVING;
  }

  return ROUTE_COLOR_DEFAULT;
}

/**
 * Zeichnet eine Routen-Polyline mit Kontur (Casing), damit sie sich auch auf
 * dichten Stadtplänen ("Wimmel-Karten") sauber vom Straßennetz abhebt.
 */
export function addCasedRoutePolyline(
  layer: leaflet.LayerGroup,
  coords: leaflet.LatLngExpression[],
  options: CasedPolylineOptions
): leaflet.Polyline {
  const weight = options.weight ?? DEFAULT_ROUTE_WEIGHT;
  const isDashed = Boolean(options.dashArray);
  const opacity = options.opacity ?? (isDashed ? ROUTE_DASHED_OPACITY : ROUTE_SOLID_OPACITY);

  leaflet
    .polyline(coords, {
      color: CASING_DEFAULT_COLOR,
      weight: weight + CASING_EXTRA_WEIGHT,
      opacity: isDashed ? CASING_DASHED_OPACITY : CASING_SOLID_OPACITY,
      dashArray: options.dashArray,
      lineCap: 'round',
      lineJoin: 'round',
      interactive: false,
      className: 'route-polyline-casing',
    })
    .addTo(layer);

  const mainClassName = options.className
    ? `route-polyline-main ${options.className}`
    : 'route-polyline-main';

  return leaflet
    .polyline(coords, {
      color: options.color,
      weight,
      opacity,
      dashArray: options.dashArray,
      lineCap: 'round',
      lineJoin: 'round',
      className: mainClassName,
    })
    .addTo(layer);
}

/**
 * Parst die gespeicherte Route-Geometrie (JSON-Array aus [lat, lng]) sicher.
 */
export function parseRouteGeometry(geometryStr?: string | null): [number, number][] | null {
  if (!geometryStr) {
    return null;
  }

  try {
    const parsed = JSON.parse(geometryStr);

    if (Array.isArray(parsed) && parsed.length >= 2 && Array.isArray(parsed[0])) {
      return parsed as [number, number][];
    }
  } catch {
    // Ignoriere Parsing-Fehler
  }

  return null;
}

export interface MarkerActivationOptions {
  stopPropagation?: boolean;
}

/**
 * Bindet Klick- und Tastatur-Aktivierung (Enter/Leertaste) einheitlich an einen Leaflet-Marker.
 */
export function bindMarkerActivation(
  marker: leaflet.Marker,
  onActivate: (event: leaflet.LeafletEvent) => void,
  options: MarkerActivationOptions = {}
): leaflet.Marker {
  marker.on('click', (event: leaflet.LeafletMouseEvent) => {
    if (options.stopPropagation) {
      leaflet.DomEvent?.stopPropagation?.(event);
    }

    onActivate(event);
  });

  marker.on('keydown', (event: leaflet.LeafletKeyboardEvent) => {
    const key = event.originalEvent?.key;

    if (key !== 'Enter' && key !== ' ') {
      return;
    }

    event.originalEvent?.preventDefault?.();

    if (options.stopPropagation) {
      leaflet.DomEvent?.stopPropagation?.(event);
    } else {
      event.originalEvent?.stopPropagation?.();
    }

    onActivate(event);
  });

  return marker;
}
