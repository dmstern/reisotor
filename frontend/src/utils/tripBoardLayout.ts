import type {
  Attachment,
  DiaryEntry,
  DiaryImage,
  Excursion,
  Note,
  PhotoLinkDomain,
  ScheduleItem,
  Spot,
  TripPhoto,
} from '../api/types';

export type BoardItemKind = 'spot' | 'excursion' | 'diary' | 'schedule' | 'note' | 'photo';
export type BoardItemDomain = 'spots' | 'ideas' | 'diary' | 'schedule' | 'notes' | 'photos';
export type BoardItemSource =
  | 'spot'
  | 'excursion'
  | 'diary'
  | 'schedule'
  | 'note'
  | 'photo-album'
  | 'photo-diary'
  | 'photo-attachment';

export interface BoardItem {
  id: string;
  kind: BoardItemKind;
  domain: BoardItemDomain;
  entityId: number;
  source: BoardItemSource;
  title: string;
  text: string;
  date: string | null;
  lat: number | null;
  lng: number | null;
  imageUrl: string | null;
  thumbUrl: string | null;
  linkIds: string[];
  category: string | null;
  isAccommodation: boolean;
  isGuestVisible: boolean;
  routeSpotIds: number[];
  routeGeometry: [number, number][] | null;
  originalName?: string;
  location?: string | null;
  time?: string | null;
}

export interface BoardNormalizeInput {
  tripId: number;
  isGuest: boolean;
  spots: Spot[];
  excursions: Excursion[];
  diaryEntries: DiaryEntry[];
  scheduleItems: ScheduleItem[];
  notes: Note[];
  photos: TripPhoto[];
  attachments: Attachment[];
  /** Optional vorab mit parseRouteGeometry() geparste Leg-Geometrien je Ausflug. */
  routeGeometryByExcursion?: Map<number, [number, number][] | null>;
}

export interface BoardAnchor {
  key: string;
  spotId: number | null;
  title: string;
  lat: number;
  lng: number;
  category: string | null;
  isAccommodation: boolean;
  date: string | null;
  dayNumber: number | null;
  dayStamp: string | null;
  clusterId: string;
}

export interface BoardPlacement {
  itemId: string;
  x: number;
  y: number;
  rotation: number;
  zIndex: number;
  width: number;
  height: number;
}

export interface BoardThread {
  id: string;
  fromItemId: string;
  toItemId: string;
}

export interface BoardCluster {
  id: string;
  anchorKey: string;
  anchor: BoardAnchor;
  items: BoardItem[];
  visible: BoardItem[];
  hidden: BoardItem[];
  overflowCount: number;
  cover: BoardItem | null;
  placements: BoardPlacement[];
  threads: BoardThread[];
}

export interface BoardDay {
  key: string;
  date: string;
  dayNumber: number | null;
  stamp: string;
  items: BoardItem[];
}

export interface BoardRoute {
  id: string;
  itemId: string;
  title: string;
  coordinates: [number, number][];
  isFallback: boolean;
}

export interface BoardLayout {
  anchors: BoardAnchor[];
  clusters: BoardCluster[];
  days: BoardDay[];
  pile: BoardItem[];
  routes: BoardRoute[];
  total: number;
  hasGeo: boolean;
}

export interface BoardLayoutOptions {
  tripStartDate?: string | null;
  tripEndDate?: string | null;
  maxClusterItems?: number;
}

export const BOARD_CARD_WIDTH = 148;
export const BOARD_CARD_HEIGHT = 120;
export const BOARD_CLUSTER_MAX_ITEMS = 4;

export const BOARD_ANCHOR_PREFIX = 'anchor:';

const KIND_PRIORITY: Record<BoardItemKind, number> = {
  spot: 0,
  photo: 1,
  diary: 2,
  excursion: 3,
  schedule: 4,
  note: 5,
};

const MONTH_NAMES = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
];

const PHOTO_LINK_PREFIX: Record<PhotoLinkDomain, string> = {
  spots: 'spot',
  ideas: 'excursion',
  diary: 'diary',
  schedule: 'schedule',
  notes: 'note',
};

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})/;
const MS_PER_DAY = 86_400_000;

/** Kleiner, stabiler FNV-1a-Hash – Grundlage aller deterministischen Layout-Entscheidungen. */
export function hashString(input: string): number {
  let hash = 0x811c9dc5;

  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }

  return hash >>> 0;
}

/** Deterministic pseudo-random unit value in [0, 1) from a string seed. */
export function hashUnit(input: string): number {
  return (hashString(input) % 10_000) / 10_000;
}

export function hashRange(input: string, min: number, max: number): number {
  return min + hashUnit(input) * (max - min);
}

/** Deterministische Rotation/Offset-Werte für ein Item (ohne Math.random). */
export function deterministicItemTransform(seed: string): {
  rotation: number;
  offsetX: number;
  offsetY: number;
} {
  return {
    rotation: Math.round(hashRange(`${seed}:rotation`, -4.5, 4.5) * 10) / 10,
    offsetX: Math.round(hashRange(`${seed}:offset-x`, -6, 6)),
    offsetY: Math.round(hashRange(`${seed}:offset-y`, -5, 5)),
  };
}

export function normalizeDate(value?: string | null): string | null {
  if (!value) {
    return null;
  }

  const match = ISO_DATE_PATTERN.exec(value);

  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const parsed = new Date(Date.UTC(year, month - 1, day));

  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return null;
  }

  return `${match[1]}-${match[2]}-${match[3]}`;
}

export function isValidCoordinate(lat?: number | null, lng?: number | null): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function computeDayNumber(
  date?: string | null,
  tripStartDate?: string | null
): number | null {
  const normalizedDate = normalizeDate(date);
  const normalizedStart = normalizeDate(tripStartDate);

  if (!normalizedDate || !normalizedStart) {
    return null;
  }

  const dateMs = Date.parse(`${normalizedDate}T00:00:00Z`);
  const startMs = Date.parse(`${normalizedStart}T00:00:00Z`);
  const diffDays = Math.round((dateMs - startMs) / MS_PER_DAY);

  return diffDays >= 0 ? diffDays + 1 : null;
}

export function formatDayDate(date: string): string {
  const normalized = normalizeDate(date);

  if (!normalized) {
    return date;
  }

  const day = Number(normalized.slice(8, 10));
  const month = Number(normalized.slice(5, 7));
  return `${day}. ${MONTH_NAMES[month - 1] ?? ''}`.trim();
}

export function formatDayStamp(date: string, dayNumber?: number | null): string {
  const dateLabel = formatDayDate(date);

  return dayNumber != null && dayNumber > 0 ? `Tag ${dayNumber} · ${dateLabel}` : dateLabel;
}

/** Wandelt (einfaches) HTML in kompakten Klartext für Kartenexzerpte um. */
export function plainTextOf(value?: string | null): string {
  if (!value) {
    return '';
  }

  return value
    .replace(/<\s*br\s*\/?\s*>/gi, ' ')
    .replace(/<\/\s*(p|div|li|h[1-6])\s*>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function truncateBoardText(value: string, maxLength = 140): string {
  if (value.length <= maxLength) {
    return value;
  }

  const cut = value.slice(0, Math.max(1, maxLength - 1)).trimEnd();
  return `${cut}…`;
}

function isImageMimeOrName(mimeType?: string | null, name?: string | null): boolean {
  if (mimeType?.startsWith('image/')) {
    return true;
  }

  return /\.(jpe?g|png|webp|gif|svg|avif|heic|heif)(\?.*)?$/i.test(name ?? '');
}

function normalizeImageUrlKey(url: string): string {
  return url.trim();
}

function asDiaryImageItem(image: DiaryImage): { url: string; guestVisible: boolean } | null {
  if (typeof image === 'string') {
    return image.trim() ? { url: image, guestVisible: true } : null;
  }

  if (!image || typeof image !== 'object' || !image.url) {
    return null;
  }

  return {
    url: image.url,
    guestVisible: image.guest_visible !== false,
  };
}

function spotPrimaryDate(spot: Spot): string | null {
  const start = normalizeDate(spot.start_date);

  if (start) {
    return start;
  }

  const dates = (spot.dates ?? [])
    .map((entry) => normalizeDate(entry.date))
    .filter((entry): entry is string => Boolean(entry))
    .sort();

  return dates[0] ?? null;
}

function itemSelfLinkKey(item: BoardItem): string | null {
  switch (item.kind) {
    case 'spot':
      return `spot:${item.entityId}`;
    case 'excursion':
      return `excursion:${item.entityId}`;
    case 'diary':
      return `diary:${item.entityId}`;
    case 'schedule':
      return `schedule:${item.entityId}`;
    case 'note':
      return `note:${item.entityId}`;
    default:
      return null;
  }
}

function makeBaseItem(partial: Omit<BoardItem, 'routeSpotIds' | 'routeGeometry'>): BoardItem {
  return {
    ...partial,
    routeSpotIds: [],
    routeGeometry: null,
  };
}

/**
 * Normalisiert alle Quellen in eine einheitliche BoardItem-Liste, filtert Gast-Sichtbarkeit,
 * dedupliziert Bilder über Album/Tagebuch/Anhänge und löst Verknüpfungen auf.
 */
export function normalizeBoardItems(input: BoardNormalizeInput): BoardItem[] {
  const { isGuest } = input;
  const items: BoardItem[] = [];
  // Album-Fotos haben Vorrang (inkl. Caption/Links/Datum): ihre URLs vorab registrieren,
  // damit Tagebuch- und Anhangsbilder mit identischer URL nicht doppelt erscheinen.
  const seenImageUrls = new Set<string>();

  for (const photo of input.photos) {
    if (photo.deleted_at || (isGuest && !photo.guest_visible)) {
      continue;
    }

    const key = normalizeImageUrlKey(photo.url);

    if (key) {
      seenImageUrls.add(key);
    }

    const thumbKey = photo.thumb_url ? normalizeImageUrlKey(photo.thumb_url) : '';

    if (thumbKey) {
      seenImageUrls.add(thumbKey);
    }
  }

  const visibleSpots = input.spots.filter((spot) => !isGuest || Boolean(spot.guest_visible));
  const visibleExcursions = input.excursions.filter(
    (excursion) => !isGuest || Boolean(excursion.guest_visible)
  );
  const visibleDiary = input.diaryEntries.filter(
    (entry) => !isGuest || (!entry.is_draft && Boolean(entry.guest_visible))
  );

  const spotDates = new Map<number, string | null>();
  const excursionDates = new Map<number, string | null>();
  const scheduleDates = new Map<number, string | null>();
  const legToExcursion = new Map<number, number>();

  for (const excursion of input.excursions) {
    for (const leg of excursion.legs ?? []) {
      if (leg.id != null) {
        legToExcursion.set(leg.id, excursion.id);
      }
    }
  }

  // 1. Spots (inkl. Unterkunft)
  for (const spot of visibleSpots) {
    const date = spotPrimaryDate(spot);
    spotDates.set(spot.id, date);
    const isAccommodation = (spot.category ?? '').trim().toLowerCase() === 'unterkunft';
    items.push(
      makeBaseItem({
        id: `spot:${spot.id}`,
        kind: 'spot',
        domain: 'spots',
        entityId: spot.id,
        source: 'spot',
        title: spot.title?.trim() || 'Spot',
        text: plainTextOf(spot.note),
        date,
        lat: isValidCoordinate(spot.lat, spot.lng) ? spot.lat : null,
        lng: isValidCoordinate(spot.lat, spot.lng) ? spot.lng : null,
        imageUrl: spot.image_url ?? null,
        thumbUrl: spot.image_url ?? null,
        linkIds: [],
        category: spot.category ?? null,
        isAccommodation,
        isGuestVisible: Boolean(spot.guest_visible),
      })
    );
  }

  // 2. Ausflüge / Touren
  for (const excursion of visibleExcursions) {
    const date = normalizeDate(excursion.date);
    excursionDates.set(excursion.id, date);
    items.push({
      ...makeBaseItem({
        id: `excursion:${excursion.id}`,
        kind: 'excursion',
        domain: 'ideas',
        entityId: excursion.id,
        source: 'excursion',
        title: excursion.title?.trim() || 'Tour',
        text: plainTextOf(excursion.note),
        date,
        lat: null,
        lng: null,
        imageUrl: excursion.image_url ?? null,
        thumbUrl: excursion.image_url ?? null,
        linkIds: (excursion.spot_ids ?? []).map((id) => `spot:${id}`),
        category: excursion.role ?? null,
        isAccommodation: false,
        isGuestVisible: Boolean(excursion.guest_visible),
      }),
      routeSpotIds: [...(excursion.spot_ids ?? [])],
      routeGeometry: input.routeGeometryByExcursion?.get(excursion.id) ?? null,
    });
  }

  // 3. Tagebucheinträge + eingebettete Tagebuchbilder
  for (const entry of visibleDiary) {
    const date = normalizeDate(entry.date ?? entry.created_at);
    const linkIds = [
      ...(entry.spot_ids ?? []).map((id) => `spot:${id}`),
      ...(entry.excursion_ids ?? []).map((id) => `excursion:${id}`),
    ];
    items.push(
      makeBaseItem({
        id: `diary:${entry.id}`,
        kind: 'diary',
        domain: 'diary',
        entityId: entry.id,
        source: 'diary',
        title: entry.title?.trim() || 'Tagebucheintrag',
        text: plainTextOf(entry.content),
        date,
        lat: null,
        lng: null,
        imageUrl: null,
        thumbUrl: null,
        linkIds,
        category: null,
        isAccommodation: false,
        isGuestVisible: Boolean(entry.guest_visible),
      })
    );

    (entry.images ?? []).forEach((rawImage, index) => {
      const image = asDiaryImageItem(rawImage);

      if (!image || (isGuest && !image.guestVisible)) {
        return;
      }

      const key = normalizeImageUrlKey(image.url);

      if (seenImageUrls.has(key)) {
        return;
      }

      seenImageUrls.add(key);
      items.push(
        makeBaseItem({
          id: `photo-diary:${entry.id}:${index}`,
          kind: 'photo',
          domain: 'diary',
          entityId: entry.id,
          source: 'photo-diary',
          title: entry.title?.trim() || 'Tagebuchfoto',
          text: '',
          date,
          lat: null,
          lng: null,
          imageUrl: image.url,
          thumbUrl: image.url,
          linkIds: [...linkIds, `diary:${entry.id}`],
          category: null,
          isAccommodation: false,
          isGuestVisible: Boolean(entry.guest_visible),
          originalName: `Bild ${index + 1}`,
        })
      );
    });
  }

  // 4. Termine (Gäste sehen keine Termine)
  if (!isGuest) {
    for (const item of input.scheduleItems) {
      const date = normalizeDate(item.date);
      scheduleDates.set(item.id, date);
      items.push(
        makeBaseItem({
          id: `schedule:${item.id}`,
          kind: 'schedule',
          domain: 'schedule',
          entityId: item.id,
          source: 'schedule',
          title: item.title?.trim() || 'Termin',
          text: plainTextOf(item.note),
          date,
          lat: isValidCoordinate(item.lat, item.lng) ? item.lat : null,
          lng: isValidCoordinate(item.lat, item.lng) ? item.lng : null,
          imageUrl: null,
          thumbUrl: null,
          linkIds: item.spot_id != null ? [`spot:${item.spot_id}`] : [],
          category: item.category ?? null,
          isAccommodation: false,
          isGuestVisible: true,
          location: item.location ?? null,
          time: item.time ?? null,
        })
      );
    }

    // 5. Notizen
    for (const note of input.notes) {
      items.push(
        makeBaseItem({
          id: `note:${note.id}`,
          kind: 'note',
          domain: 'notes',
          entityId: note.id,
          source: 'note',
          title: note.title?.trim() || 'Notiz',
          text: plainTextOf(note.content),
          date: normalizeDate(note.created_at),
          lat: null,
          lng: null,
          imageUrl: null,
          thumbUrl: null,
          linkIds: [],
          category: null,
          isAccommodation: false,
          isGuestVisible: true,
        })
      );
    }
  }

  // 6. Album-Fotos inkl. Links / Metadaten
  for (const photo of input.photos) {
    if (photo.deleted_at) {
      continue;
    }

    if (isGuest && !photo.guest_visible) {
      continue;
    }

    const caption = photo.caption?.trim() ?? '';
    items.push(
      makeBaseItem({
        id: `photo-album:${photo.id}`,
        kind: 'photo',
        domain: 'photos',
        entityId: photo.id,
        source: 'photo-album',
        title: caption || photo.original_name?.trim() || 'Foto',
        text: caption,
        date: normalizeDate(photo.effective_date ?? photo.taken_at ?? photo.created_at),
        lat: isValidCoordinate(photo.lat, photo.lng) ? photo.lat : null,
        lng: isValidCoordinate(photo.lat, photo.lng) ? photo.lng : null,
        imageUrl: photo.url,
        thumbUrl: photo.thumb_url || photo.url,
        linkIds: (photo.links ?? []).map(
          (link) => `${PHOTO_LINK_PREFIX[link.domain]}:${link.entity_id}`
        ),
        category: null,
        isAccommodation: false,
        isGuestVisible: Boolean(photo.guest_visible),
        originalName: photo.original_name,
      })
    );
  }

  // 7. Bild-Anhänge (nur Bilder, keine Dokumente)
  for (const attachment of input.attachments) {
    if (!isImageMimeOrName(attachment.mime_type, attachment.original_name || attachment.filename)) {
      continue;
    }

    if (seenImageUrls.has(normalizeImageUrlKey(attachment.url))) {
      continue;
    }

    let domain: BoardItemDomain;
    let entityId: number;
    let linkId: string;
    let date: string | null = normalizeDate(attachment.created_at);

    if (attachment.domain === 'spots') {
      if (isGuest && !visibleSpots.some((spot) => spot.id === attachment.entity_id)) {
        continue;
      }

      domain = 'spots';
      entityId = attachment.entity_id;
      linkId = `spot:${attachment.entity_id}`;
      date = spotDates.get(attachment.entity_id) ?? date;
    } else if (attachment.domain === 'ideas') {
      if (isGuest && !visibleExcursions.some((exc) => exc.id === attachment.entity_id)) {
        continue;
      }

      domain = 'ideas';
      entityId = attachment.entity_id;
      linkId = `excursion:${attachment.entity_id}`;
      date = excursionDates.get(attachment.entity_id) ?? date;
    } else if (attachment.domain === 'excursion_legs') {
      const excursionId = legToExcursion.get(attachment.entity_id);

      if (excursionId == null) {
        continue;
      }

      if (isGuest && !visibleExcursions.some((exc) => exc.id === excursionId)) {
        continue;
      }

      domain = 'ideas';
      entityId = excursionId;
      linkId = `excursion:${excursionId}`;
      date = excursionDates.get(excursionId) ?? date;
    } else if (attachment.domain === 'notes') {
      if (isGuest) {
        continue;
      }

      domain = 'notes';
      entityId = attachment.entity_id;
      linkId = `note:${attachment.entity_id}`;
    } else if (attachment.domain === 'schedule') {
      if (isGuest) {
        continue;
      }

      domain = 'schedule';
      entityId = attachment.entity_id;
      linkId = `schedule:${attachment.entity_id}`;
      date = scheduleDates.get(attachment.entity_id) ?? date;
    } else {
      // Budget-Anhänge haben keine eigene Board-Domäne.
      continue;
    }

    seenImageUrls.add(normalizeImageUrlKey(attachment.url));
    items.push(
      makeBaseItem({
        id: `photo-attachment:${attachment.id}`,
        kind: 'photo',
        domain,
        entityId,
        source: 'photo-attachment',
        title: attachment.original_name?.trim() || 'Bild',
        text: '',
        date,
        lat: null,
        lng: null,
        imageUrl: attachment.url,
        thumbUrl: attachment.url,
        linkIds: [linkId],
        category: null,
        isAccommodation: false,
        isGuestVisible: true,
        originalName: attachment.original_name,
      })
    );
  }

  return sortBoardItems(items);
}

export function sortBoardItems(items: BoardItem[]): BoardItem[] {
  return [...items].sort((left, right) => {
    const dateCmp = (left.date ?? '9999-99-99').localeCompare(right.date ?? '9999-99-99');

    if (dateCmp !== 0) {
      return dateCmp;
    }

    const kindCmp = KIND_PRIORITY[left.kind] - KIND_PRIORITY[right.kind];

    if (kindCmp !== 0) {
      return kindCmp;
    }

    return left.id.localeCompare(right.id);
  });
}

function sortClusterItems(items: BoardItem[]): BoardItem[] {
  return [...items].sort((left, right) => {
    if (left.kind === 'photo' && left.imageUrl && !(right.kind === 'photo' && right.imageUrl)) {
      return -1;
    }

    if (right.kind === 'photo' && right.imageUrl && !(left.kind === 'photo' && left.imageUrl)) {
      return 1;
    }

    const priorityCmp = KIND_PRIORITY[left.kind] - KIND_PRIORITY[right.kind];

    if (priorityCmp !== 0) {
      return priorityCmp;
    }

    return left.id.localeCompare(right.id);
  });
}

function collectLinkAnchor(
  linkIds: string[],
  anchorKeys: Set<string>,
  entityItemByLink: Map<string, BoardItem>,
  visited = new Set<string>()
): string | null {
  for (const linkId of linkIds) {
    if (visited.has(linkId)) {
      continue;
    }

    visited.add(linkId);

    if (anchorKeys.has(linkId)) {
      return linkId;
    }

    const target = entityItemByLink.get(linkId);

    if (!target) {
      continue;
    }

    const targetOwnKey = itemSelfLinkKey(target);

    if (targetOwnKey && anchorKeys.has(targetOwnKey)) {
      return targetOwnKey;
    }

    if (target.linkIds.length > 0) {
      const resolved = collectLinkAnchor(target.linkIds, anchorKeys, entityItemByLink, visited);

      if (resolved) {
        return resolved;
      }
    }
  }

  return null;
}

function roundCoord(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

/** Deterministischer quadratischer Bogen zwischen zwei Koordinaten (Fallback ohne Route-Geometrie). */
export function curvedRouteBetween(
  from: [number, number],
  to: [number, number],
  seed: string
): [number, number][] {
  const [lat1, lng1] = from;
  const [lat2, lng2] = to;
  const dLat = lat2 - lat1;
  const dLng = lng2 - lng1;
  const direction = hashUnit(seed) >= 0.5 ? 1 : -1;
  const offsetFactor = 0.14 + hashUnit(`${seed}:offset`) * 0.04;
  const controlLat = (lat1 + lat2) / 2 - dLng * offsetFactor * direction;
  const controlLng = (lng1 + lng2) / 2 + dLat * offsetFactor * direction;
  const segments = 24;
  const points: [number, number][] = [];

  for (let i = 0; i <= segments; i++) {
    const progress = i / segments;
    const inv = 1 - progress;
    points.push([
      roundCoord(inv * inv * lat1 + 2 * inv * progress * controlLat + progress * progress * lat2),
      roundCoord(inv * inv * lng1 + 2 * inv * progress * controlLng + progress * progress * lng2),
    ]);
  }

  return points;
}

export function buildFallbackRoute(
  stations: [number, number][],
  seedPrefix: string
): [number, number][] {
  if (stations.length < 2) {
    return [];
  }

  const route: [number, number][] = [];

  for (let i = 0; i < stations.length - 1; i++) {
    const segment = curvedRouteBetween(
      stations[i],
      stations[i + 1],
      `${seedPrefix}:${i}:${stations[i][0]},${stations[i][1]}`
    );
    route.push(...(i === 0 ? segment : segment.slice(1)));
  }

  return route;
}

export function computeClusterPlacements(items: BoardItem[], clusterKey: string): BoardPlacement[] {
  const placed: BoardPlacement[] = [];
  const gap = 10;

  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    const baseAngle = hashUnit(`${clusterKey}:${item.id}:angle`) * Math.PI * 2;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    let chosenX = 0;
    let chosenY = 0;

    for (let attempt = 0; attempt < 180; attempt++) {
      const angle = baseAngle + attempt * goldenAngle;
      const radius = 92 + attempt * 18;
      const candidateX = Math.round(Math.cos(angle) * radius);
      const candidateY = Math.round(Math.sin(angle) * radius * 0.72);
      const overlapsAnchor = Math.abs(candidateX) < 54 && Math.abs(candidateY) < 46;
      const overlapsPlaced = placed.some(
        (other) =>
          Math.abs(candidateX - other.x) < BOARD_CARD_WIDTH + gap &&
          Math.abs(candidateY - other.y) < BOARD_CARD_HEIGHT + gap
      );

      if (!overlapsAnchor && !overlapsPlaced) {
        chosenX = candidateX;
        chosenY = candidateY;
        break;
      }
    }

    placed.push({
      itemId: item.id,
      x: chosenX,
      y: chosenY,
      rotation: Math.round(hashRange(`${clusterKey}:${item.id}:rotation`, -4.5, 4.5) * 10) / 10,
      zIndex: 10 + index * 2 + (hashString(`${clusterKey}:${item.id}:z`) % 3),
      width: BOARD_CARD_WIDTH,
      height: BOARD_CARD_HEIGHT,
    });
  }

  return placed;
}

function createClusterThreads(
  clusterId: string,
  visible: BoardItem[],
  placements: BoardPlacement[]
): BoardThread[] {
  const placementIds = new Set(placements.map((placement) => placement.itemId));
  const photos = visible.filter(
    (item) => item.kind === 'photo' && item.imageUrl && placementIds.has(item.id)
  );
  const diaries = visible.filter((item) => item.kind === 'diary' && placementIds.has(item.id));

  if (photos.length === 0 || diaries.length === 0) {
    return [];
  }

  const threads: BoardThread[] = [];
  const count = Math.min(photos.length, diaries.length, 2);

  for (let i = 0; i < count; i++) {
    const photo = photos[i];
    const diary = diaries[i];
    threads.push({
      id: `${clusterId}:thread:${photo.id}->${diary.id}`,
      fromItemId: photo.id,
      toItemId: diary.id,
    });
  }

  return threads;
}

/**
 * Berechnet das komplette, deterministische Reiseposter-Layout:
 * Anker (Geo-Spots), Docking über Links/Tages-Spot, Tagesleiste, Ablage, Routen und Cluster.
 */
export function computeBoardLayout(
  items: BoardItem[],
  options: BoardLayoutOptions = {}
): BoardLayout {
  const maxClusterItems = Math.max(1, options.maxClusterItems ?? BOARD_CLUSTER_MAX_ITEMS);
  const sortedItems = sortBoardItems(items);
  const anchorMap = new Map<string, BoardAnchor>();
  const nonSpotOwners = new Map<string, string>();

  const makeAnchor = (
    key: string,
    item: BoardItem,
    spotId: number | null,
    lat: number,
    lng: number
  ): BoardAnchor => {
    const dayNumber = computeDayNumber(item.date, options.tripStartDate);
    return {
      key,
      spotId,
      title: item.title,
      lat,
      lng,
      category: item.category,
      isAccommodation: item.isAccommodation,
      date: item.date,
      dayNumber,
      dayStamp: item.date ? formatDayStamp(item.date, dayNumber) : null,
      clusterId: `${BOARD_ANCHOR_PREFIX}${key}`,
    };
  };

  // 1. Spots mit gültigen Koordinaten werden zu Karten-Ankern.
  for (const item of sortedItems) {
    if (item.kind === 'spot' && isValidCoordinate(item.lat, item.lng)) {
      const key = `spot:${item.entityId}`;
      anchorMap.set(key, makeAnchor(key, item, item.entityId, item.lat!, item.lng!));
    }
  }

  // 2. Lookup für Verknüpfungs-Auflösung (inkl. transitiver Links).
  const entityItemByLink = new Map<string, BoardItem>();

  for (const item of sortedItems) {
    const selfKey = itemSelfLinkKey(item);

    if (selfKey && !entityItemByLink.has(selfKey)) {
      entityItemByLink.set(selfKey, item);
    }
  }

  // 3. Non-Spot-Items mit eigenen Koordinaten, die nicht per Link an einem Spot hängen, werden eigene Anker.
  for (const item of sortedItems) {
    if (item.kind === 'spot' || !isValidCoordinate(item.lat, item.lng)) {
      continue;
    }

    const linkAnchor = collectLinkAnchor(item.linkIds, new Set(anchorMap.keys()), entityItemByLink);

    if (linkAnchor) {
      continue;
    }

    const key = `item:${item.id}`;
    anchorMap.set(key, makeAnchor(key, item, null, item.lat!, item.lng!));
    nonSpotOwners.set(key, item.id);
  }

  const anchorKeys = new Set(anchorMap.keys());
  const spotAnchorsByDate = new Map<string, string[]>();

  for (const anchor of anchorMap.values()) {
    if (anchor.spotId == null || !anchor.date) {
      continue;
    }

    const list = spotAnchorsByDate.get(anchor.date) ?? [];
    list.push(anchor.key);
    spotAnchorsByDate.set(anchor.date, list);
  }

  for (const list of spotAnchorsByDate.values()) {
    list.sort();
  }

  const clusterItemsByAnchor = new Map<string, BoardItem[]>();
  const dayItemsByDate = new Map<string, BoardItem[]>();
  const pile: BoardItem[] = [];

  for (const item of sortedItems) {
    if (item.kind === 'spot') {
      const ownAnchorKey = `spot:${item.entityId}`;

      if (anchorKeys.has(ownAnchorKey)) {
        continue;
      }
    }

    let dockedAnchorKey: string | null = null;

    if (item.kind !== 'spot' && isValidCoordinate(item.lat, item.lng)) {
      const ownAnchorKey = `item:${item.id}`;

      if (anchorKeys.has(ownAnchorKey) && nonSpotOwners.get(ownAnchorKey) === item.id) {
        dockedAnchorKey = ownAnchorKey;
      }
    }

    if (!dockedAnchorKey && item.linkIds.length > 0) {
      dockedAnchorKey = collectLinkAnchor(item.linkIds, anchorKeys, entityItemByLink);
    }

    if (!dockedAnchorKey && item.date) {
      const dayAnchors = spotAnchorsByDate.get(item.date);

      if (dayAnchors && dayAnchors.length > 0) {
        dockedAnchorKey = dayAnchors[0];
      }
    }

    if (dockedAnchorKey) {
      const list = clusterItemsByAnchor.get(dockedAnchorKey) ?? [];
      list.push(item);
      clusterItemsByAnchor.set(dockedAnchorKey, list);
      continue;
    }

    if (item.date) {
      const list = dayItemsByDate.get(item.date) ?? [];
      list.push(item);
      dayItemsByDate.set(item.date, list);
      continue;
    }

    pile.push(item);
  }

  // 4. Anker + Cluster sortieren und deterministisch belegen.
  const anchors = [...anchorMap.values()].sort((left, right) => left.key.localeCompare(right.key));
  const clusters: BoardCluster[] = [];

  for (const anchor of anchors) {
    const rawItems = clusterItemsByAnchor.get(anchor.key) ?? [];
    // Der Spot selbst bleibt als Pin/Nameplate sichtbar, nicht zusätzlich als Karte im Cluster.
    const clusterItems = sortClusterItems(rawItems);
    const visible = clusterItems.slice(0, maxClusterItems);
    const hidden = clusterItems.slice(maxClusterItems);
    const placements = computeClusterPlacements(visible, anchor.clusterId);

    clusters.push({
      id: anchor.clusterId,
      anchorKey: anchor.key,
      anchor,
      items: clusterItems,
      visible,
      hidden,
      overflowCount: hidden.length,
      cover: visible[0] ?? null,
      placements,
      threads: createClusterThreads(anchor.clusterId, visible, placements),
    });
  }

  const days: BoardDay[] = [...dayItemsByDate.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([date, dayItems]) => {
      const dayNumber = computeDayNumber(date, options.tripStartDate);
      return {
        key: `day:${date}`,
        date,
        dayNumber,
        stamp: formatDayStamp(date, dayNumber),
        items: sortClusterItems(dayItems),
      };
    });

  // 5. Routen aus Ausflügen: echte Geometrie bevorzugen, sonst deterministischer Bogen.
  const routes: BoardRoute[] = [];

  for (const item of sortedItems) {
    if (item.kind !== 'excursion') {
      continue;
    }

    let coordinates: [number, number][] = [];

    if (
      item.routeGeometry &&
      item.routeGeometry.length >= 2 &&
      item.routeGeometry.every((coord) => isValidCoordinate(coord[0], coord[1]))
    ) {
      coordinates = item.routeGeometry.map(([lat, lng]) => [lat, lng]);
    } else {
      const stations = item.routeSpotIds
        .map((spotId) => {
          const anchor = anchorMap.get(`spot:${spotId}`);
          return anchor ? ([anchor.lat, anchor.lng] as [number, number]) : null;
        })
        .filter((coord): coord is [number, number] => Boolean(coord));

      if (stations.length >= 2) {
        coordinates = buildFallbackRoute(stations, `route:${item.entityId}`);
      }
    }

    if (coordinates.length >= 2) {
      routes.push({
        id: `route:${item.entityId}`,
        itemId: item.id,
        title: item.title,
        coordinates,
        isFallback: false,
      });
    }
  }

  // Markiere Fallback-Routen separat über Geometrie-Herkunft (UI nutzt immer gestrichelte Linien).
  for (const route of routes) {
    const item = sortedItems.find((candidate) => candidate.id === route.itemId);
    route.isFallback = !(
      item?.routeGeometry &&
      item.routeGeometry.length >= 2 &&
      item.routeGeometry.every((coord) => isValidCoordinate(coord[0], coord[1]))
    );
  }

  return {
    anchors,
    clusters,
    days,
    pile,
    routes,
    total: sortedItems.length,
    hasGeo: anchors.length > 0,
  };
}
