import type {
  Attachment,
  DiaryEntry,
  DiaryImage,
  Excursion,
  LocationTrack,
  ScheduleItem,
  Spot,
  TrackPoint,
  TripPhoto,
} from '../api/types';
import { isDiaryImageGuestVisible, isGuestVisible } from './guestVisibility';
import { imageDisplayUrl } from './imageDisplayUrl';
import { trackDistanceMeters, trackDurationMs } from './trackGeometry';
import { getTrackTitle } from './trackTitles';
import { isDateOutsideTrip } from './tripDateRange';
import {
  buildPosterHeaderMap,
  buildPosterRouteVignette,
  isAccommodationSpot,
  isValidGeoPoint,
} from './tripPosterGeometry';
import type {
  BuildTripPosterInput,
  PosterBasecampItem,
  PosterDayChapter,
  PosterDiaryItem,
  PosterFreeDayBridge,
  PosterLuggageCorner,
  PosterPhotoItem,
  PosterSpotItem,
  PosterTicketItem,
  PosterTimelineNode,
  PosterTourItem,
  PosterTrackItem,
  TripPosterModel,
} from './tripPosterTypes';

const ISO_DAY_LENGTH = 10;
const ISO_YEAR_END = 4;
const ISO_MONTH_START = 5;
const ISO_MONTH_END = 7;
const ISO_DAY_START = 8;
const YEAR_PAD_LENGTH = 4;
const ISO_DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})/;
const MS_PER_DAY = 86_400_000;
const MAX_BRIDGE_RANGE_DAYS = 366;
const DEFAULT_COMFORT_DAY_LIMIT = 4;
const DEFAULT_PHOTO_PREVIEW_LIMIT = 4;
const DEFAULT_EXCERPT_MAX_LENGTH = 180;
const POLAROID_TILT_VARIANTS = 4;
const POSTER_ACCENT_PALETTE_SIZE = 6;
const YEAR_INDEX = 1;
const MONTH_INDEX = 2;
const DAY_INDEX = 3;

interface DayBucket {
  basecamps: PosterBasecampItem[];
  tours: PosterTourItem[];
  tickets: PosterTicketItem[];
  diaryEntries: PosterDiaryItem[];
  spots: PosterSpotItem[];
  tracks: PosterTrackItem[];
  photos: PosterPhotoItem[];
}

interface DocumentAttachmentIndex {
  bySpot: Map<number, Attachment[]>;
  byExcursion: Map<number, Attachment[]>;
  bySchedule: Map<number, Attachment[]>;
  byNote: Map<number, Attachment[]>;
}

interface PosterAccumulator {
  buckets: Map<string, DayBucket>;
  luggageCorner: PosterLuggageCorner;
  docIndex: DocumentAttachmentIndex;
  knownPhotoUrls: Set<string>;
  visibleSpots: Spot[];
  visibleSpotsMap: Map<number, Spot>;
  visibleExcursions: Excursion[];
  visibleDiary: DiaryEntry[];
  visibleDiaryById: Map<number, DiaryEntry>;
  visibleTracks: LocationTrack[];
  visibleSchedule: ScheduleItem[];
  visiblePhotos: TripPhoto[];
  trackPointsByTrackId: Record<number, TrackPoint[]>;
  highlighted: BuildTripPosterInput['highlightedByDomain'];
  isGuestView: boolean;
  tripStart: string | null;
  tripEnd: string | null;
  trip: BuildTripPosterInput['trip'];
}

export function normalizeIsoDay(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }

  const match = ISO_DAY_PATTERN.exec(value);

  if (!match) {
    return null;
  }

  const year = Number(match[YEAR_INDEX]);
  const month = Number(match[MONTH_INDEX]);
  const day = Number(match[DAY_INDEX]);
  const utcDate = new Date(Date.UTC(year, month - 1, day));

  if (
    utcDate.getUTCFullYear() !== year ||
    utcDate.getUTCMonth() !== month - 1 ||
    utcDate.getUTCDate() !== day
  ) {
    return null;
  }

  return value.slice(0, ISO_DAY_LENGTH);
}

function parseIsoUtcMs(isoDay: string): number {
  const year = Number(isoDay.slice(0, ISO_YEAR_END));
  const month = Number(isoDay.slice(ISO_MONTH_START, ISO_MONTH_END));
  const day = Number(isoDay.slice(ISO_DAY_START, ISO_DAY_LENGTH));
  return Date.UTC(year, month - 1, day);
}

export function diffCalendarDays(startIso: string, endIso: string): number {
  return Math.round((parseIsoUtcMs(endIso) - parseIsoUtcMs(startIso)) / MS_PER_DAY);
}

export function addCalendarDays(isoDay: string, deltaDays: number): string {
  const date = new Date(parseIsoUtcMs(isoDay) + deltaDays * MS_PER_DAY);
  const year = String(date.getUTCFullYear()).padStart(YEAR_PAD_LENGTH, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function extractPlainTextExcerpt(
  raw: string | null | undefined,
  maxLength = DEFAULT_EXCERPT_MAX_LENGTH
): { excerpt: string; isTruncated: boolean } {
  if (!raw) {
    return { excerpt: '', isTruncated: false };
  }

  const plain = raw
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<li[^>]*>/gi, ' • ')
    .replace(/<\/(p|div|li|h[1-6]|blockquote|tr)>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();

  if (plain.length <= maxLength) {
    return { excerpt: plain, isTruncated: false };
  }

  const slice = plain.slice(0, maxLength);
  const lastSpaceIdx = slice.lastIndexOf(' ');
  const cut = lastSpaceIdx > Math.floor(maxLength / 2) ? slice.slice(0, lastSpaceIdx) : slice;
  return {
    excerpt: `${cut.replace(/[.,;:!?–—-]+$/, '').trim()}…`,
    isTruncated: true,
  };
}

function ensureBucket(buckets: Map<string, DayBucket>, day: string): DayBucket {
  let bucket = buckets.get(day);

  if (!bucket) {
    bucket = {
      basecamps: [],
      tours: [],
      tickets: [],
      diaryEntries: [],
      spots: [],
      tracks: [],
      photos: [],
    };
    buckets.set(day, bucket);
  }

  return bucket;
}

function normalizePhotoUrlKey(url: string): string {
  const clean = url.split(/[?#]/)[0].trim();
  const uploadIdx = clean.lastIndexOf('/api/uploads/');

  if (uploadIdx !== -1) {
    return clean.slice(uploadIdx);
  }

  return clean;
}

function getDiaryImageUrl(image: DiaryImage): string {
  return typeof image === 'string' ? image : image.url;
}

function getDiaryImageName(image: DiaryImage): string | null {
  return typeof image === 'string' ? null : (image.original_name ?? null);
}

function resolveScheduleLocation(item: ScheduleItem, spotsMap: Map<number, Spot>): string | null {
  if (item.location?.trim()) {
    return item.location.trim();
  }

  if (item.spot_id == null) {
    return null;
  }

  const spot = spotsMap.get(item.spot_id);

  if (!spot) {
    return null;
  }

  if (spot.title.trim().toLowerCase() === item.title.trim().toLowerCase()) {
    return spot.address?.trim() || null;
  }

  return spot.address?.trim() ? `${spot.title}, ${spot.address.trim()}` : spot.title;
}

function buildDocumentAttachmentIndex(
  attachments: readonly Attachment[],
  visibleSpotsMap: Map<number, Spot>,
  visibleExcursions: readonly Excursion[],
  isGuestView: boolean
): DocumentAttachmentIndex {
  const legToExcursionId = new Map<number, number>();

  for (const excursion of visibleExcursions) {
    for (const leg of excursion.legs ?? []) {
      if (leg.id != null) {
        legToExcursionId.set(leg.id, excursion.id);
      }
    }
  }

  const visibleExcursionIds = new Set(visibleExcursions.map((exc) => exc.id));
  const bySpot = new Map<number, Attachment[]>();
  const byExcursion = new Map<number, Attachment[]>();
  const bySchedule = new Map<number, Attachment[]>();
  const byNote = new Map<number, Attachment[]>();

  const pushTo = (map: Map<number, Attachment[]>, id: number, att: Attachment) => {
    const list = map.get(id);

    if (list) {
      list.push(att);
      return;
    }

    map.set(id, [att]);
  };

  for (const att of attachments) {
    if (att.mime_type.toLowerCase().startsWith('image/')) {
      continue;
    }

    if (att.domain === 'spots') {
      if (!isGuestView || visibleSpotsMap.has(att.entity_id)) {
        pushTo(bySpot, att.entity_id, att);
      }

      continue;
    }

    if (att.domain === 'ideas') {
      if (!isGuestView || visibleExcursionIds.has(att.entity_id)) {
        pushTo(byExcursion, att.entity_id, att);
      }

      continue;
    }

    if (att.domain === 'excursion_legs') {
      const parentId = legToExcursionId.get(att.entity_id);

      if (parentId != null) {
        pushTo(byExcursion, parentId, att);
      }

      continue;
    }

    if (isGuestView) {
      continue;
    }

    if (att.domain === 'schedule') {
      pushTo(bySchedule, att.entity_id, att);
    } else if (att.domain === 'notes') {
      pushTo(byNote, att.entity_id, att);
    }
  }

  return { bySpot, byExcursion, bySchedule, byNote };
}

function isHighlighted(
  highlightedByDomain: BuildTripPosterInput['highlightedByDomain'],
  domain: 'diary' | 'photos' | 'spots' | 'ideas' | 'schedule' | 'notes',
  id: number
): boolean {
  return Boolean(highlightedByDomain?.[domain]?.has(id));
}

function createSpotItem(spot: Spot, docs: Attachment[], highlighted: boolean): PosterSpotItem {
  return {
    spot,
    id: spot.id,
    title: spot.title,
    category: spot.category,
    imageUrl: imageDisplayUrl(spot.image_url),
    done: Boolean(spot.done),
    isBasecamp: isAccommodationSpot(spot),
    documentAttachments: docs,
    documentCount: docs.length,
    isHighlighted: highlighted,
  };
}

function createBasecampItem(
  spot: Spot,
  docs: Attachment[],
  highlighted: boolean
): PosterBasecampItem {
  const startDate = normalizeIsoDay(spot.start_date);
  const endDate = normalizeIsoDay(spot.end_date);
  const nightsCount =
    startDate && endDate && endDate > startDate ? diffCalendarDays(startDate, endDate) : null;

  return {
    spot,
    id: spot.id,
    title: spot.title,
    address: spot.address,
    startDate,
    endDate,
    nightsCount,
    checkin: spot.checkin,
    checkout: spot.checkout,
    imageUrl: imageDisplayUrl(spot.image_url),
    documentAttachments: docs,
    documentCount: docs.length,
    isHighlighted: highlighted,
  };
}

function buildTrackItem(
  track: LocationTrack,
  trackPoints: TrackPoint[],
  highlighted: boolean
): PosterTrackItem {
  const validPoints = trackPoints.filter((point) => isValidGeoPoint(point.lat, point.lng));
  const hasPointsLoaded = validPoints.length > 0;
  const vignette =
    validPoints.length >= 2 ? buildPosterRouteVignette({ tracks: [validPoints] }) : null;
  const rawDistance = validPoints.length >= 2 ? trackDistanceMeters(validPoints) : 0;
  const distanceMeters =
    Number.isFinite(rawDistance) && rawDistance > 0 ? Math.round(rawDistance) : null;
  const durationMs = validPoints.length >= 2 ? trackDurationMs(validPoints) : 0;
  const durationSeconds =
    Number.isFinite(durationMs) && durationMs > 0 ? Math.round(durationMs / 1000) : null;
  const fallbackTitle = getTrackTitle(track) || 'GPS-Track';

  return {
    track,
    id: track.id,
    title: fallbackTitle,
    startedAt: track.started_at,
    endedAt: track.ended_at,
    authorUsername: track.author_username ?? null,
    authorAvatar: track.author_avatar ?? null,
    hasPointsLoaded,
    vignette,
    distanceMeters,
    durationSeconds,
    isHighlighted: highlighted,
  };
}

function populateAccommodations(acc: PosterAccumulator): void {
  for (const spot of acc.visibleSpots) {
    if (!isAccommodationSpot(spot) || spot.is_home) {
      continue;
    }

    const docs = acc.docIndex.bySpot.get(spot.id) ?? [];
    const spotHighlighted = isHighlighted(acc.highlighted, 'spots', spot.id);
    const earliestSpotDate = (spot.dates ?? [])
      .map((entry) => normalizeIsoDay(entry.date))
      .filter((day): day is string => day !== null)
      .sort()[0];
    const checkinDay = normalizeIsoDay(spot.start_date) ?? earliestSpotDate ?? null;

    if (checkinDay) {
      ensureBucket(acc.buckets, checkinDay).basecamps.push(
        createBasecampItem(spot, docs, spotHighlighted)
      );
    } else {
      acc.luggageCorner.spots.push(createSpotItem(spot, docs, spotHighlighted));
    }
  }
}

function populateToursAndTracks(acc: PosterAccumulator): {
  tourConsumedSpotsByDay: Map<string, Set<number>>;
  everInDatedTour: Set<number>;
  totalDistanceMeters: number;
} {
  const tracksByExcursion = new Map<number, LocationTrack[]>();

  for (const track of acc.visibleTracks) {
    if (track.excursion_id == null) {
      continue;
    }

    const existing = tracksByExcursion.get(track.excursion_id);

    if (existing) {
      existing.push(track);
    } else {
      tracksByExcursion.set(track.excursion_id, [track]);
    }
  }

  const consumedTrackIds = new Set<number>();
  const tourConsumedSpotsByDay = new Map<string, Set<number>>();
  const everInDatedTour = new Set<number>();
  let totalDistanceMeters = 0;

  for (const excursion of acc.visibleExcursions) {
    const stations = excursion.spot_ids
      .map((spotId) => acc.visibleSpotsMap.get(spotId))
      .filter((spot): spot is Spot => spot !== undefined);
    const excursionDay = normalizeIsoDay(excursion.date);
    const bundledTracks = excursionDay ? (tracksByExcursion.get(excursion.id) ?? []) : [];
    const trackPointLists = bundledTracks
      .map((track) => acc.trackPointsByTrackId[track.id] ?? [])
      .filter((list) => list.length >= 2);
    const vignette = buildPosterRouteVignette({
      stations,
      legs: excursion.legs,
      tracks: trackPointLists,
    });
    const docs = acc.docIndex.byExcursion.get(excursion.id) ?? [];

    const tourItem: PosterTourItem = {
      excursion,
      id: excursion.id,
      title: excursion.title,
      role: excursion.role,
      transportType: excursion.transport_type,
      departureTime: excursion.departure_time,
      arrivalTime: excursion.arrival_time,
      done: Boolean(excursion.done),
      stations,
      bundledTracks,
      vignette,
      distanceMeters: vignette?.distanceMeters ?? null,
      durationSeconds: vignette?.durationSeconds ?? null,
      documentAttachments: docs,
      documentCount: docs.length,
      isHighlighted: isHighlighted(acc.highlighted, 'ideas', excursion.id),
    };

    if (tourItem.distanceMeters && tourItem.distanceMeters > 0) {
      totalDistanceMeters += tourItem.distanceMeters;
    }

    if (!excursionDay) {
      acc.luggageCorner.tours.push(tourItem);
      continue;
    }

    ensureBucket(acc.buckets, excursionDay).tours.push(tourItem);

    for (const track of bundledTracks) {
      consumedTrackIds.add(track.id);
    }

    let consumedSet = tourConsumedSpotsByDay.get(excursionDay);

    if (!consumedSet) {
      consumedSet = new Set<number>();
      tourConsumedSpotsByDay.set(excursionDay, consumedSet);
    }

    for (const station of stations) {
      if (!station.is_home) {
        consumedSet.add(station.id);
        everInDatedTour.add(station.id);
      }
    }
  }

  for (const track of acc.visibleTracks) {
    if (consumedTrackIds.has(track.id)) {
      continue;
    }

    const trackDay = normalizeIsoDay(track.started_at);

    if (!trackDay) {
      continue;
    }

    const points = acc.trackPointsByTrackId[track.id] ?? [];
    const trackItem = buildTrackItem(
      track,
      points,
      isHighlighted(acc.highlighted, 'ideas', track.excursion_id ?? -1)
    );
    ensureBucket(acc.buckets, trackDay).tracks.push(trackItem);

    if (trackItem.distanceMeters && trackItem.distanceMeters > 0) {
      totalDistanceMeters += trackItem.distanceMeters;
    }
  }

  return { tourConsumedSpotsByDay, everInDatedTour, totalDistanceMeters };
}

function populateSpots(
  acc: PosterAccumulator,
  tourConsumedSpotsByDay: Map<string, Set<number>>,
  everInDatedTour: Set<number>
): void {
  const diaryDatesBySpotId = new Map<number, Set<string>>();

  for (const entry of acc.visibleDiary) {
    const entryDay = normalizeIsoDay(entry.date);

    if (!entryDay) {
      continue;
    }

    for (const spotId of entry.spot_ids) {
      let dates = diaryDatesBySpotId.get(spotId);

      if (!dates) {
        dates = new Set<string>();
        diaryDatesBySpotId.set(spotId, dates);
      }

      dates.add(entryDay);
    }
  }

  for (const spot of acc.visibleSpots) {
    if (isAccommodationSpot(spot) || spot.is_home) {
      continue;
    }

    const explicitDates = new Set<string>();

    for (const entry of spot.dates ?? []) {
      const normalized = normalizeIsoDay(entry.date);

      if (normalized) {
        explicitDates.add(normalized);
      }
    }

    const docs = acc.docIndex.bySpot.get(spot.id) ?? [];
    const spotHighlighted = isHighlighted(acc.highlighted, 'spots', spot.id);
    let visitDates = [...explicitDates].sort();

    if (visitDates.length === 0 && !everInDatedTour.has(spot.id)) {
      visitDates = [...(diaryDatesBySpotId.get(spot.id) ?? [])].sort();
    }

    if (visitDates.length === 0) {
      if (!everInDatedTour.has(spot.id)) {
        acc.luggageCorner.spots.push(createSpotItem(spot, docs, spotHighlighted));
      }

      continue;
    }

    for (const day of visitDates) {
      if (tourConsumedSpotsByDay.get(day)?.has(spot.id)) {
        continue;
      }

      ensureBucket(acc.buckets, day).spots.push(createSpotItem(spot, docs, spotHighlighted));
    }
  }
}

function populateScheduleTickets(acc: PosterAccumulator): void {
  for (const item of acc.visibleSchedule) {
    const itemDay = normalizeIsoDay(item.date);

    if (!itemDay) {
      continue;
    }

    const docs = acc.docIndex.bySchedule.get(item.id) ?? [];
    const ticket: PosterTicketItem = {
      scheduleItem: item,
      id: item.id,
      date: itemDay,
      endDate: normalizeIsoDay(item.end_date),
      time: item.time,
      endTime: item.end_time,
      title: item.title,
      location: resolveScheduleLocation(item, acc.visibleSpotsMap),
      category: item.category || 'other',
      done: Boolean(item.done),
      linkedSpotId: item.spot_id,
      documentAttachments: docs,
      documentCount: docs.length,
      isHighlighted: isHighlighted(acc.highlighted, 'schedule', item.id),
    };
    ensureBucket(acc.buckets, itemDay).tickets.push(ticket);
  }
}

function resolvePhotoTargetDay(acc: PosterAccumulator, photo: TripPhoto): string | null {
  let photoDay = normalizeIsoDay(photo.effective_date);

  if (photo.date_source !== 'linked') {
    return photoDay;
  }

  const linkedDiary = photo.links
    .filter((link) => link.domain === 'diary')
    .map((link) => acc.visibleDiaryById.get(link.entity_id))
    .find((entry): entry is DiaryEntry => entry !== undefined);
  const diaryDay = normalizeIsoDay(linkedDiary?.date);

  if (diaryDay) {
    photoDay = diaryDay;
  }

  return photoDay;
}

function populateTripPhotos(
  acc: PosterAccumulator,
  diaryPhotoIdsMap: Map<number, number[]>,
  registerSeenUrl: (day: string, rawUrl: string) => void
): void {
  const uniquePhotosById = new Map<number, TripPhoto>();

  for (const photo of acc.visiblePhotos) {
    if (!uniquePhotosById.has(photo.id)) {
      uniquePhotosById.set(photo.id, photo);
    }
  }

  for (const photo of uniquePhotosById.values()) {
    for (const link of photo.links) {
      if (link.domain === 'diary' && acc.visibleDiaryById.has(link.entity_id)) {
        const list = diaryPhotoIdsMap.get(link.entity_id);

        if (list) {
          list.push(photo.id);
        } else {
          diaryPhotoIdsMap.set(link.entity_id, [photo.id]);
        }
      }
    }

    const isPreTripUndatedUpload =
      photo.date_source === 'upload' &&
      Boolean(acc.tripStart || acc.tripEnd) &&
      isDateOutsideTrip(photo.effective_date, {
        start_date: acc.tripStart,
        end_date: acc.tripEnd,
      }) &&
      photo.links.length > 0 &&
      photo.links.every((link) => !normalizeIsoDay(link.date));

    const thumbUrl = imageDisplayUrl(photo.thumb_url || photo.url) ?? photo.url;
    const fullUrl = imageDisplayUrl(photo.url) ?? photo.url;
    const posterPhoto: PosterPhotoItem = {
      key: `photo-${photo.id}`,
      photoId: photo.id,
      tripPhoto: photo,
      diaryEntryId:
        photo.links.find(
          (link) => link.domain === 'diary' && acc.visibleDiaryById.has(link.entity_id)
        )?.entity_id ?? null,
      thumbUrl,
      fullUrl,
      caption: photo.caption,
      effectiveTimestamp: photo.effective_timestamp || photo.effective_date,
      locationName: photo.location_name,
      likeCount: photo.like_count,
      commentCount: photo.comment_count,
      tiltIndex: 0,
      isHighlighted: isHighlighted(acc.highlighted, 'photos', photo.id),
    };

    if (isPreTripUndatedUpload) {
      acc.luggageCorner.photos.push(posterPhoto);
      continue;
    }

    const photoDay = resolvePhotoTargetDay(acc, photo);

    if (!photoDay) {
      acc.luggageCorner.photos.push(posterPhoto);
      continue;
    }

    registerSeenUrl(photoDay, photo.url);

    if (photo.thumb_url) {
      registerSeenUrl(photoDay, photo.thumb_url);
    }

    ensureBucket(acc.buckets, photoDay).photos.push(posterPhoto);
  }
}

function populatePhotosAndDiary(acc: PosterAccumulator): void {
  const diaryPhotoIdsMap = new Map<number, number[]>();
  const seenPhotoUrlsByDay = new Map<string, Set<string>>();

  const registerSeenUrl = (day: string, rawUrl: string) => {
    let urlSet = seenPhotoUrlsByDay.get(day);

    if (!urlSet) {
      urlSet = new Set<string>();
      seenPhotoUrlsByDay.set(day, urlSet);
    }

    urlSet.add(normalizePhotoUrlKey(rawUrl));
  };

  populateTripPhotos(acc, diaryPhotoIdsMap, registerSeenUrl);

  for (const entry of acc.visibleDiary) {
    const entryDay = normalizeIsoDay(entry.date);

    if (!entryDay) {
      continue;
    }

    const { excerpt, isTruncated } = extractPlainTextExcerpt(entry.content);
    const bucket = ensureBucket(acc.buckets, entryDay);
    bucket.diaryEntries.push({
      entry,
      id: entry.id,
      date: entryDay,
      title: entry.title,
      excerpt,
      isTruncated,
      authorUsername: entry.author_username ?? null,
      authorAvatar: entry.author_avatar ?? null,
      linkedSpotIds: [...entry.spot_ids],
      linkedExcursionIds: [...entry.excursion_ids],
      photoIds: diaryPhotoIdsMap.get(entry.id) ?? [],
      isHighlighted: isHighlighted(acc.highlighted, 'diary', entry.id),
    });

    const visibleImages = acc.isGuestView
      ? entry.images.filter((image) => isDiaryImageGuestVisible(image))
      : entry.images;

    for (let idx = 0; idx < visibleImages.length; idx += 1) {
      const image = visibleImages[idx];
      const rawUrl = getDiaryImageUrl(image);

      if (!rawUrl) {
        continue;
      }

      const keyUrl = normalizePhotoUrlKey(rawUrl);

      if (acc.knownPhotoUrls.has(keyUrl) || seenPhotoUrlsByDay.get(entryDay)?.has(keyUrl)) {
        continue;
      }

      registerSeenUrl(entryDay, rawUrl);
      const displayUrl = imageDisplayUrl(rawUrl) ?? rawUrl;
      bucket.photos.push({
        key: `diary-img-${entry.id}-${idx}`,
        photoId: null,
        tripPhoto: null,
        diaryEntryId: entry.id,
        thumbUrl: displayUrl,
        fullUrl: displayUrl,
        caption: getDiaryImageName(image),
        effectiveTimestamp: entry.created_at || `${entryDay}T00:00:00Z`,
        locationName: null,
        likeCount: 0,
        commentCount: 0,
        tiltIndex: 0,
        isHighlighted: isHighlighted(acc.highlighted, 'diary', entry.id),
      });
    }
  }
}

interface BuildDayChapterOptions {
  date: string;
  idx: number;
  bucket: DayBucket;
  tripStart: string | null;
  tripEnd: string | null;
  photoStackPreviewLimit: number;
}

function buildDayChapter(options: BuildDayChapterOptions): PosterDayChapter {
  const { date, idx, bucket, tripStart, tripEnd, photoStackPreviewLimit } = options;
  bucket.basecamps.sort((left, right) => left.title.localeCompare(right.title, 'de'));
  bucket.tours.sort((left, right) => {
    const timeCmp = (left.departureTime ?? '99:99').localeCompare(right.departureTime ?? '99:99');
    return timeCmp !== 0 ? timeCmp : left.title.localeCompare(right.title, 'de');
  });
  bucket.tickets.sort((left, right) => {
    const timeCmp = (left.time ?? '99:99').localeCompare(right.time ?? '99:99');
    return timeCmp !== 0 ? timeCmp : left.title.localeCompare(right.title, 'de');
  });
  bucket.diaryEntries.sort((left, right) =>
    (left.entry.created_at ?? '').localeCompare(right.entry.created_at ?? '')
  );
  bucket.spots.sort((left, right) => left.title.localeCompare(right.title, 'de'));
  bucket.tracks.sort((left, right) => left.startedAt.localeCompare(right.startedAt));
  bucket.photos.sort((left, right) => {
    const tsCmp = left.effectiveTimestamp.localeCompare(right.effectiveTimestamp);
    return tsCmp !== 0 ? tsCmp : (left.photoId ?? 0) - (right.photoId ?? 0);
  });
  bucket.photos.forEach((photo, photoIdx) => {
    photo.tiltIndex = photoIdx % POLAROID_TILT_VARIANTS;
  });

  const isOutsideTripRange = Boolean(
    (tripStart && date < tripStart) || (tripEnd && date > tripEnd)
  );

  let dayNumber: number | null = idx + 1;

  if (isOutsideTripRange) {
    dayNumber = null;
  } else if (tripStart) {
    dayNumber = diffCalendarDays(tripStart, date) + 1;
  }

  const previewPhotos = bucket.photos.slice(0, photoStackPreviewLimit);
  const hiddenPhotoCount = Math.max(0, bucket.photos.length - previewPhotos.length);
  const totalItemCount =
    bucket.basecamps.length +
    bucket.tours.length +
    bucket.tickets.length +
    bucket.diaryEntries.length +
    bucket.spots.length +
    bucket.tracks.length +
    bucket.photos.length;

  return {
    kind: 'day',
    key: `day-${date}`,
    date,
    dayNumber,
    isOutsideTripRange,
    side: idx % 2 === 0 ? 'left' : 'right',
    accentIndex: idx % POSTER_ACCENT_PALETTE_SIZE,
    basecamps: bucket.basecamps,
    tours: bucket.tours,
    tickets: bucket.tickets,
    diaryEntries: bucket.diaryEntries,
    spots: bucket.spots,
    tracks: bucket.tracks,
    photos: bucket.photos,
    previewPhotos,
    hiddenPhotoCount,
    totalItemCount,
  };
}

function buildTimelineNodes(
  chapters: PosterDayChapter[],
  tripStart: string | null,
  tripEnd: string | null
): PosterTimelineNode[] {
  if (chapters.length === 0 || !tripStart || !tripEnd || tripEnd < tripStart) {
    return [...chapters];
  }

  if (diffCalendarDays(tripStart, tripEnd) > MAX_BRIDGE_RANGE_DAYS) {
    return [...chapters];
  }

  const chapterByDate = new Map(chapters.map((chapter) => [chapter.date, chapter]));
  const timeline: PosterTimelineNode[] = [];

  for (const chapter of chapters) {
    if (chapter.date < tripStart) {
      timeline.push(chapter);
    }
  }

  let current = tripStart;
  let freeStart: string | null = null;
  let freeEnd: string | null = null;
  let freeStartNum = 0;
  let freeEndNum = 0;

  const flushBridge = () => {
    if (!freeStart || !freeEnd) {
      return;
    }

    const bridge: PosterFreeDayBridge = {
      kind: 'bridge',
      key: `bridge-${freeStart}..${freeEnd}`,
      startDate: freeStart,
      endDate: freeEnd,
      startDayNumber: freeStartNum,
      endDayNumber: freeEndNum,
      dayCount: diffCalendarDays(freeStart, freeEnd) + 1,
    };
    timeline.push(bridge);
    freeStart = null;
    freeEnd = null;
  };

  while (current <= tripEnd) {
    const dayNum = diffCalendarDays(tripStart, current) + 1;
    const chapter = chapterByDate.get(current);

    if (chapter) {
      flushBridge();
      timeline.push(chapter);
    } else if (!freeStart) {
      freeStart = current;
      freeEnd = current;
      freeStartNum = dayNum;
      freeEndNum = dayNum;
    } else {
      freeEnd = current;
      freeEndNum = dayNum;
    }

    current = addCalendarDays(current, 1);
  }

  flushBridge();

  for (const chapter of chapters) {
    if (chapter.date > tripEnd) {
      timeline.push(chapter);
    }
  }

  return timeline;
}

function sliceCollapsedTimeline(
  timeline: PosterTimelineNode[],
  comfortDayLimit: number
): PosterTimelineNode[] {
  const result: PosterTimelineNode[] = [];
  let seenDays = 0;

  for (const node of timeline) {
    result.push(node);

    if (node.kind === 'day') {
      seenDays += 1;

      if (seenDays >= comfortDayLimit) {
        break;
      }
    }
  }

  return result;
}

function buildLuggageNotes(acc: PosterAccumulator, input: BuildTripPosterInput): void {
  const visibleNotes = acc.isGuestView ? [] : input.notes.filter((note) => !note.is_draft);

  for (const note of visibleNotes) {
    const { excerpt, isTruncated } = extractPlainTextExcerpt(note.content);
    const docs = acc.docIndex.byNote.get(note.id) ?? [];
    acc.luggageCorner.notes.push({
      note,
      id: note.id,
      title: note.title,
      excerpt,
      isTruncated,
      tags: [...(note.tags ?? [])],
      documentAttachments: docs,
      documentCount: docs.length,
      isHighlighted: isHighlighted(acc.highlighted, 'notes', note.id),
    });
  }

  acc.luggageCorner.notes.sort((left, right) =>
    (left.title ?? left.excerpt).localeCompare(right.title ?? right.excerpt, 'de')
  );
  acc.luggageCorner.spots.sort((left, right) => left.title.localeCompare(right.title, 'de'));
  acc.luggageCorner.tours.sort((left, right) => left.title.localeCompare(right.title, 'de'));
  acc.luggageCorner.photos.sort((left, right) => {
    const tsCmp = left.effectiveTimestamp.localeCompare(right.effectiveTimestamp);
    return tsCmp !== 0 ? tsCmp : (left.photoId ?? 0) - (right.photoId ?? 0);
  });
  acc.luggageCorner.photos.forEach((photo, idx) => {
    photo.tiltIndex = idx % POLAROID_TILT_VARIANTS;
  });
  acc.luggageCorner.totalCount =
    acc.luggageCorner.notes.length +
    acc.luggageCorner.spots.length +
    acc.luggageCorner.tours.length +
    acc.luggageCorner.photos.length;
  acc.luggageCorner.isEmpty = acc.luggageCorner.totalCount === 0;
}

function createPosterAccumulator(input: BuildTripPosterInput): PosterAccumulator {
  const isGuestView = Boolean(input.isGuestView);
  const currentUserId = input.currentUserId ?? null;
  const tripStart = normalizeIsoDay(input.trip?.start_date);
  const rawTripEnd = normalizeIsoDay(input.trip?.end_date);
  const tripEnd = rawTripEnd && (!tripStart || rawTripEnd >= tripStart) ? rawTripEnd : null;

  const visibleSpots = isGuestView
    ? input.spots.filter((spot) => isGuestVisible(spot.guest_visible))
    : input.spots;
  const visibleSpotsMap = new Map<number, Spot>(visibleSpots.map((spot) => [spot.id, spot]));

  const visibleExcursions = isGuestView
    ? input.excursions.filter((exc) => isGuestVisible(exc.guest_visible))
    : input.excursions;

  const visibleDiary = input.diaryEntries.filter(
    (entry) => !entry.is_draft && (!isGuestView || isGuestVisible(entry.guest_visible))
  );
  const visibleDiaryById = new Map<number, DiaryEntry>(
    visibleDiary.map((entry) => [entry.id, entry])
  );

  const visibleTracks = input.tracks.filter((track) => {
    if (isGuestView) {
      return track.visibility === 'guests';
    }

    return (
      track.visibility !== 'private' || currentUserId == null || track.user_id === currentUserId
    );
  });

  const visibleSchedule = isGuestView ? [] : input.scheduleItems;
  const visiblePhotos = input.photos.filter(
    (photo) => !photo.deleted_at && (!isGuestView || isGuestVisible(photo.guest_visible))
  );
  const knownPhotoUrls = new Set<string>();

  for (const photo of input.photos) {
    if (photo.url) {
      knownPhotoUrls.add(normalizePhotoUrlKey(photo.url));
    }

    if (photo.thumb_url) {
      knownPhotoUrls.add(normalizePhotoUrlKey(photo.thumb_url));
    }
  }

  const visibleTrackIds = new Set(visibleTracks.map((track) => track.id));
  const filteredTrackPointsByTrackId: Record<number, TrackPoint[]> = {};

  for (const [trackIdKey, points] of Object.entries(input.trackPointsByTrackId ?? {})) {
    const trackId = Number(trackIdKey);

    if (visibleTrackIds.has(trackId)) {
      filteredTrackPointsByTrackId[trackId] = points;
    }
  }

  return {
    buckets: new Map<string, DayBucket>(),
    luggageCorner: {
      notes: [],
      spots: [],
      tours: [],
      photos: [],
      totalCount: 0,
      isEmpty: true,
    },
    docIndex: buildDocumentAttachmentIndex(
      input.attachments ?? [],
      visibleSpotsMap,
      visibleExcursions,
      isGuestView
    ),
    knownPhotoUrls,
    visibleSpots,
    visibleSpotsMap,
    visibleExcursions,
    visibleDiary,
    visibleDiaryById,
    visibleTracks,
    visibleSchedule,
    visiblePhotos,
    trackPointsByTrackId: filteredTrackPointsByTrackId,
    highlighted: input.highlightedByDomain,
    isGuestView,
    tripStart,
    tripEnd,
    trip: input.trip,
  };
}

export function buildTripPosterModel(input: BuildTripPosterInput): TripPosterModel {
  const comfortDayLimit = Math.max(1, input.comfortDayLimit ?? DEFAULT_COMFORT_DAY_LIMIT);
  const photoStackPreviewLimit = Math.max(
    1,
    input.photoStackPreviewLimit ?? DEFAULT_PHOTO_PREVIEW_LIMIT
  );
  const acc = createPosterAccumulator(input);

  populateAccommodations(acc);
  const { tourConsumedSpotsByDay, everInDatedTour, totalDistanceMeters } =
    populateToursAndTracks(acc);
  populateSpots(acc, tourConsumedSpotsByDay, everInDatedTour);
  populateScheduleTickets(acc);
  populatePhotosAndDiary(acc);
  buildLuggageNotes(acc, input);

  const sortedDates = [...acc.buckets.keys()].sort();
  const chapters = sortedDates.map((date, idx) =>
    buildDayChapter({
      date,
      idx,
      bucket: acc.buckets.get(date)!,
      tripStart: acc.tripStart,
      tripEnd: acc.tripEnd,
      photoStackPreviewLimit,
    })
  );
  const totalPhotosCount =
    acc.luggageCorner.photos.length +
    chapters.reduce((sum, chapter) => sum + chapter.photos.length, 0);

  const timeline = buildTimelineNodes(chapters, acc.tripStart, acc.tripEnd);
  const hasMoreThanComfortLimit = chapters.length > comfortDayLimit;
  const hiddenChapterCount = Math.max(0, chapters.length - comfortDayLimit);
  const collapsedTimelineSlice = hasMoreThanComfortLimit
    ? sliceCollapsedTimeline(timeline, comfortDayLimit)
    : timeline;

  const daysCount =
    acc.tripStart && acc.tripEnd && acc.tripEnd >= acc.tripStart
      ? diffCalendarDays(acc.tripStart, acc.tripEnd) + 1
      : chapters.length;
  const placesCount = acc.visibleSpots.filter((spot) => !spot.is_home).length;

  const schematicMap = buildPosterHeaderMap({
    trip: input.trip,
    spots: acc.visibleSpots,
    excursions: acc.visibleExcursions,
    trackPointsByTrackId: acc.trackPointsByTrackId,
  });

  return {
    isEmpty: chapters.length === 0 && acc.luggageCorner.isEmpty,
    isGuestView: acc.isGuestView,
    header: {
      title: input.trip?.name || input.trip?.destination || 'Reiseposter',
      destination: input.trip?.destination ?? null,
      countryCode: input.trip?.country_code ?? null,
      countryName: input.trip?.country_name ?? null,
      startDate: acc.tripStart,
      endDate: acc.tripEnd,
      stats: {
        daysCount,
        activeDaysCount: chapters.length,
        placesCount,
        photosCount: totalPhotosCount,
        toursCount: acc.visibleExcursions.length,
        tracksCount: acc.visibleTracks.length,
        totalDistanceMeters: Math.round(totalDistanceMeters),
      },
      schematicMap,
    },
    chapters,
    timeline,
    collapsedTimelineSlice,
    hasMoreThanComfortLimit,
    hiddenChapterCount,
    luggageCorner: acc.luggageCorner,
  };
}
