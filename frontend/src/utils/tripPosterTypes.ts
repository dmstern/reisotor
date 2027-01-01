import type {
  Attachment,
  DiaryEntry,
  Excursion,
  IdeaRole,
  LocationTrack,
  Note,
  ScheduleCategory,
  ScheduleItem,
  Spot,
  TrackPoint,
  Trip,
  TripPhoto,
} from '../api/types';

export interface PosterSvgPoint {
  x: number;
  y: number;
}

export interface PosterGeoPoint {
  lat: number;
  lng: number;
}

export interface PosterSvgBoxOptions {
  width?: number;
  height?: number;
  padding?: number;
}

export interface PosterVignetteSegment {
  path: string;
  kind: 'route' | 'arc' | 'track';
  transportType: string | null;
}

export interface PosterVignettePin {
  spotId: number | null;
  title: string;
  x: number;
  y: number;
  isStart: boolean;
  isEnd: boolean;
  isHome: boolean;
  category: string | null;
}

export interface PosterRouteVignette {
  viewBox: string;
  width: number;
  height: number;
  segments: PosterVignetteSegment[];
  pins: PosterVignettePin[];
  distanceMeters: number | null;
  durationSeconds: number | null;
}

export interface PosterHeaderMapPin {
  id: string;
  spotId: number | null;
  title: string;
  x: number;
  y: number;
  kind: 'basecamp' | 'spot' | 'trip-center';
  category: string | null;
  clusterCount: number;
}

export interface PosterHeaderMapSegment {
  path: string;
  kind: 'route' | 'arc' | 'track';
  role: IdeaRole | null;
  transportType: string | null;
}

export interface PosterHeaderEdgeArrow {
  kind: 'arrival' | 'departure';
  label: string;
  transportType: string | null;
  path: string;
  edgeX: number;
  edgeY: number;
  targetX: number;
  targetY: number;
}

export interface PosterHeaderMap {
  viewBox: string;
  width: number;
  height: number;
  pins: PosterHeaderMapPin[];
  segments: PosterHeaderMapSegment[];
  edgeArrows: PosterHeaderEdgeArrow[];
}

export interface PosterPhotoItem {
  key: string;
  photoId: number | null;
  tripPhoto: TripPhoto | null;
  diaryEntryId: number | null;
  thumbUrl: string;
  fullUrl: string;
  caption: string | null;
  effectiveTimestamp: string;
  locationName: string | null;
  likeCount: number;
  commentCount: number;
  tiltIndex: number;
  isHighlighted: boolean;
}

export interface PosterDiaryItem {
  entry: DiaryEntry;
  id: number;
  date: string;
  title: string | null;
  excerpt: string;
  isTruncated: boolean;
  authorUsername: string | null;
  authorAvatar: string | null;
  linkedSpotIds: number[];
  linkedExcursionIds: number[];
  photoIds: number[];
  isHighlighted: boolean;
}

export interface PosterBasecampItem {
  spot: Spot;
  id: number;
  title: string;
  address: string | null;
  startDate: string | null;
  endDate: string | null;
  nightsCount: number | null;
  checkin: string | null;
  checkout: string | null;
  imageUrl: string | undefined;
  documentAttachments: Attachment[];
  documentCount: number;
  isHighlighted: boolean;
}

export interface PosterSpotItem {
  spot: Spot;
  id: number;
  title: string;
  category: string | null;
  imageUrl: string | undefined;
  done: boolean;
  isBasecamp: boolean;
  documentAttachments: Attachment[];
  documentCount: number;
  isHighlighted: boolean;
}

export interface PosterTourItem {
  excursion: Excursion;
  id: number;
  title: string;
  role: IdeaRole | null;
  transportType: string | null;
  departureTime: string | null;
  arrivalTime: string | null;
  done: boolean;
  stations: Spot[];
  bundledTracks: LocationTrack[];
  vignette: PosterRouteVignette | null;
  distanceMeters: number | null;
  durationSeconds: number | null;
  documentAttachments: Attachment[];
  documentCount: number;
  isHighlighted: boolean;
}

export interface PosterTrackItem {
  track: LocationTrack;
  id: number;
  title: string;
  startedAt: string;
  endedAt: string | null;
  authorUsername: string | null;
  authorAvatar: string | null;
  hasPointsLoaded: boolean;
  vignette: PosterRouteVignette | null;
  distanceMeters: number | null;
  durationSeconds: number | null;
  isHighlighted: boolean;
}

export interface PosterTicketItem {
  scheduleItem: ScheduleItem;
  id: number;
  date: string;
  endDate: string | null;
  time: string | null;
  endTime: string | null;
  title: string;
  location: string | null;
  category: ScheduleCategory;
  done: boolean;
  linkedSpotId: number | null;
  documentAttachments: Attachment[];
  documentCount: number;
  isHighlighted: boolean;
}

export interface PosterNoteItem {
  note: Note;
  id: number;
  title: string | null;
  excerpt: string;
  isTruncated: boolean;
  tags: string[];
  documentAttachments: Attachment[];
  documentCount: number;
  isHighlighted: boolean;
}

export interface PosterDayChapter {
  kind: 'day';
  key: string;
  date: string;
  dayNumber: number | null;
  isOutsideTripRange: boolean;
  side: 'left' | 'right';
  accentIndex: number;
  basecamps: PosterBasecampItem[];
  tours: PosterTourItem[];
  tickets: PosterTicketItem[];
  diaryEntries: PosterDiaryItem[];
  spots: PosterSpotItem[];
  tracks: PosterTrackItem[];
  photos: PosterPhotoItem[];
  previewPhotos: PosterPhotoItem[];
  hiddenPhotoCount: number;
  totalItemCount: number;
}

export interface PosterFreeDayBridge {
  kind: 'bridge';
  key: string;
  startDate: string;
  endDate: string;
  startDayNumber: number;
  endDayNumber: number;
  dayCount: number;
}

export type PosterTimelineNode = PosterDayChapter | PosterFreeDayBridge;

export interface PosterLuggageCorner {
  notes: PosterNoteItem[];
  spots: PosterSpotItem[];
  tours: PosterTourItem[];
  photos: PosterPhotoItem[];
  totalCount: number;
  isEmpty: boolean;
}

export interface PosterStats {
  daysCount: number;
  activeDaysCount: number;
  placesCount: number;
  photosCount: number;
  toursCount: number;
  tracksCount: number;
  totalDistanceMeters: number;
}

export interface PosterHeaderModel {
  title: string;
  destination: string | null;
  countryCode: string | null;
  countryName: string | null;
  startDate: string | null;
  endDate: string | null;
  stats: PosterStats;
  schematicMap: PosterHeaderMap | null;
}

export type PosterHighlightDomains = Partial<
  Record<'diary' | 'photos' | 'spots' | 'ideas' | 'schedule' | 'notes', ReadonlySet<number>>
>;

export interface BuildTripPosterInput {
  trip: Trip | null;
  spots: Spot[];
  excursions: Excursion[];
  tracks: LocationTrack[];
  trackPointsByTrackId?: Record<number, TrackPoint[]>;
  diaryEntries: DiaryEntry[];
  scheduleItems: ScheduleItem[];
  notes: Note[];
  photos: TripPhoto[];
  attachments?: Attachment[];
  isGuestView?: boolean;
  currentUserId?: number | null;
  highlightedByDomain?: PosterHighlightDomains;
  comfortDayLimit?: number;
  photoStackPreviewLimit?: number;
}

export interface TripPosterModel {
  isEmpty: boolean;
  isGuestView: boolean;
  header: PosterHeaderModel;
  chapters: PosterDayChapter[];
  timeline: PosterTimelineNode[];
  collapsedTimelineSlice: PosterTimelineNode[];
  hasMoreThanComfortLimit: boolean;
  hiddenChapterCount: number;
  luggageCorner: PosterLuggageCorner;
}
