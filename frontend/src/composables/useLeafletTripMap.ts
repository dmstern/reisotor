import { type ComputedRef, type Ref } from 'vue';
import leaflet from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet-rotate';
import type {
  Excursion,
  LocationTrack,
  MapAreaFilter,
  Spot,
  SpotStatusFilter,
  TrackPoint,
  TravelItem,
  User,
} from '../api/types';
import { resolveItemStatus } from '../utils/spotStatus';
import { isFilterNone, matchesMultiFilter } from '../utils/multiSelectFilter';
import type { ExcursionStation } from '../utils/excursionStations';
import { excursionStationKeys, resolveStations } from '../utils/excursionStations';
import { interpolateTrackPosition } from '../utils/trackGeometry';
import {
  addCasedRoutePolyline,
  arcPoints,
  arcRoute,
  bindMarkerActivation,
  cachedEmojiPin,
  cachedImagePin,
  cachedNumberedPreviewPin,
  compassPin,
  getRouteColor,
  LEAFLET_ATTRIBUTION_PREFIX,
  parseRouteGeometry,
} from '../utils/mapRoute';
import type {
  DrawerNearbyPlace,
  DrawerSearchBounds,
  DrawerSearchCameraReason,
} from './useDrawerNearbySearch';
import type { IconDef } from '../utils/icon';
import { IconFlag, IconFlagFilled, IconTarget } from '@tabler/icons-vue';
import { useDrawersStore } from '../stores/drawers';
import { useSpotsStore } from '../stores/spots';
import { useExcursionsStore } from '../stores/excursions';
import { useAuthStore } from '../stores/auth';
import { useLiveSyncStore } from '../stores/liveSync';
import { useTripStore } from '../stores/trip';
import { FALLBACK_CENTER, FALLBACK_ZOOM } from './useLocationPickerMap';
import type { ExcursionTrackWithPoints, MapPoint } from './useMapPoints';
import { TRAVEL_COLOR } from './useMapPoints';

export { FALLBACK_CENTER, FALLBACK_ZOOM };
export const DEFAULT_TRIP_ZOOM = 11;

export function getDefaultMapCenterAndZoom(
  trip?: { lat?: number | null; lng?: number | null } | null
): {
  center: [number, number];
  zoom: number;
} {
  if (
    trip &&
    typeof trip.lat === 'number' &&
    typeof trip.lng === 'number' &&
    !Number.isNaN(trip.lat) &&
    !Number.isNaN(trip.lng)
  ) {
    return { center: [trip.lat, trip.lng], zoom: DEFAULT_TRIP_ZOOM };
  }

  return { center: [FALLBACK_CENTER.lat, FALLBACK_CENTER.lng], zoom: FALLBACK_ZOOM };
}

leaflet.Map.mergeOptions({ rotateControl: false });

export const TRACK_START_ICON: IconDef = {
  id: 'flag',
  emoji: '🚩',
  outline: IconFlag,
  filled: IconFlagFilled,
};

export const TRACK_GOAL_ICON: IconDef = {
  id: 'target',
  emoji: '🏁',
  outline: IconTarget,
};

export function trackPlaybackIcon(): leaflet.DivIcon {
  const size = 32;
  const dotSize = 24;
  const PULSE_RING_EXTRA_PX = 12;
  const pulseSize = dotSize + PULSE_RING_EXTRA_PX;
  const half = size / 2;
  const color = '#9141ac';
  return leaflet.divIcon({
    html: `<div class="track-playback-marker" style="position:relative;width:${size}px;height:${size}px;">
      <div class="map-pulse-ring" style="position:absolute;left:50%;top:50%;width:${pulseSize}px;height:${pulseSize}px;
        margin:${-pulseSize / 2}px 0 0 ${-pulseSize / 2}px;border-radius:50%;background:${color};"></div>
      <div style="position:absolute;left:50%;top:50%;width:${dotSize}px;height:${dotSize}px;
        margin:${-dotSize / 2}px 0 0 ${-dotSize / 2}px;border-radius:50%;background:${color};
        border:3px solid #ffffff;box-shadow:0 2px 8px rgba(0,0,0,0.45);
        display:flex;align-items:center;justify-content:center;">
        <div style="width:8px;height:8px;border-radius:50%;background:#ffffff;"></div>
      </div>
    </div>`,
    className: '',
    iconSize: [size, size],
    iconAnchor: [half, half],
  });
}

function isTravelItemAllowedByArea(
  travelItem: TravelItem,
  spotsById: ReadonlyMap<number, Spot>,
  allowedAreas: readonly MapAreaFilter[]
): boolean {
  if (isFilterNone(allowedAreas)) {
    return false;
  }

  const fromSpot =
    travelItem.from_place_id != null ? spotsById.get(travelItem.from_place_id) : undefined;
  const toSpot = travelItem.to_place_id != null ? spotsById.get(travelItem.to_place_id) : undefined;
  const fromArea: MapAreaFilter =
    travelItem.role === 'arrival' || fromSpot?.is_home ? 'home' : 'vacation';
  const toArea: MapAreaFilter =
    travelItem.role === 'departure' || toSpot?.is_home ? 'home' : 'vacation';

  return matchesMultiFilter(allowedAreas, fromArea) && matchesMultiFilter(allowedAreas, toArea);
}

function isStationAllowedByArea(
  stationKey: string,
  spotsById: ReadonlyMap<number, Spot>,
  allowedAreas: readonly MapAreaFilter[]
): boolean {
  if (isFilterNone(allowedAreas)) {
    return false;
  }

  if (!stationKey.startsWith('spot-')) {
    return true;
  }

  const spotId = Number(stationKey.slice('spot-'.length));
  const spot = spotsById.get(spotId);

  if (!spot) {
    return true;
  }

  const area: MapAreaFilter = spot.is_home ? 'home' : 'vacation';
  return matchesMultiFilter(allowedAreas, area);
}

export interface UseLeafletTripMapOptions {
  coveredBottomPx?: Ref<number | undefined>;
  coveredLeftPx?: Ref<number | undefined>;
  calendarOffsetPx?: Ref<number | undefined>;
  statusFilter?: Ref<SpotStatusFilter[] | undefined>;
  areaFilter?: Ref<MapAreaFilter[] | undefined>;
  tourRoleFilter?: Ref<string[] | undefined>;
  travelItems: ComputedRef<TravelItem[]>;
  points: ComputedRef<MapPoint[]>;
  filteredPoints: ComputedRef<MapPoint[]>;
  vacationPoints: ComputedRef<MapPoint[]>;
  homePoints: ComputedRef<MapPoint[]>;
  visiblePoints: ComputedRef<MapPoint[]>;
  accommodationPoints: ComputedRef<MapPoint[]>;
  focusedExcursion: ComputedRef<Excursion | null>;
  focusedTrack: ComputedRef<LocationTrack | null>;
  focusedTrackPoints: ComputedRef<TrackPoint[]>;
  focusedExcursionTracks: ComputedRef<ExcursionTrackWithPoints[]>;
  activePlaybackTrack: ComputedRef<LocationTrack | null>;
  activePlaybackTrackPoints: ComputedRef<TrackPoint[]>;
  focusedDateStations: ComputedRef<ExcursionStation[]>;
  excursionPhotoPoints: Ref<MapPoint[]>;
  allTripPhotoPoints: Ref<MapPoint[]>;
  ownPosition: Ref<{ lat: number; lng: number } | null>;
  ownHeading: Ref<number | null>;
  currentBearing: Ref<number>;
  users: Ref<User[]>;
  trackPlaybackProgress: Ref<number>;
  searchPreviewPlaces?: Ref<DrawerNearbyPlace[] | undefined>;
  activePreviewPlaceKey?: Ref<string | null | undefined>;
  onPointClick: (point: MapPoint) => void;
  onSelectExcursionTrack?: (trackId: number) => void;
  onSelectPreviewPlace?: (placeKey: string) => void;
  onClearPreviewPlace?: () => void;
  onViewportChange?: (bounds: DrawerSearchBounds) => void;
}

export interface FitBoundsPaddingOptions {
  paddingTop?: number;
  paddingBottom?: number;
  paddingLeft?: number;
  paddingRight?: number;
  maxZoom?: number;
}

const PHOTOS_PADDING_TOP_PX = 190;
const DEFAULT_PADDING_PX = 32;
const PHOTOS_PADDING_BOTTOM_EXTRA_PX = 48;
const PHOTOS_PADDING_BOTTOM_MIN_PX = 120;
const PHOTOS_PADDING_SIDE_PX = 90;
const MAX_FIT_PADDING_RATIO = 0.75;
const MIN_FIT_PADDING_PX = 16;
const DEFAULT_FIT_MAX_ZOOM = 15;
const SINGLE_POINT_ZOOM = 14;
const OVERVIEW_SINGLE_POINT_ZOOM = 13;
const FOCUS_LOCATION_ZOOM = 16;
const FOCUS_POINT_ZOOM = 15;
const MARKER_TOOLTIP_OFFSET_Y = -18;
const TRACK_ENDPOINT_TOOLTIP_OFFSET_Y = -28;
const PREVIEW_PIN_TOOLTIP_OFFSET_Y = -30;
const PREVIEW_PIN_ACTIVE_TOOLTIP_OFFSET_Y = -36;
const PREVIEW_PIN_Z_INDEX = 950;
const PREVIEW_PIN_ACTIVE_Z_INDEX = 1150;
const FOCUSED_SPOT_Z_INDEX = 1100;
const MIN_VISIBLE_MAP_HEIGHT_PX = 80;
const MIN_VISIBLE_MAP_WIDTH_PX = 80;
const PARTIAL_SHEET_FALLBACK_RATIO = 0.46;
const KM_PER_DEGREE_LAT = 111.32;
const DEG_TO_RAD = Math.PI / 180;
const MIN_COS_LAT = 0.1;
const PREVIEW_PIN_ACCENT_COLOR = 'var(--color-primary, #9141ac)';
const PREVIEW_PIN_ACTIVE_COLOR = 'var(--color-primary-dark, #7a2f95)';
const PREVIEW_PIN_TEXT_COLOR = 'var(--color-primary-contrast, #ffffff)';

export function calcFitBoundsPadding(params: {
  isPhotos: boolean;
  hasFocusBanner?: boolean;
  coveredLeftPx?: number;
  coveredBottomPx?: number;
  mapSize?: { x: number; y: number } | null;
  custom?: FitBoundsPaddingOptions;
}) {
  const coveredLeft = params.coveredLeftPx ?? 0;
  const coveredBottom = params.coveredBottomPx ?? 0;

  // Header ist 56px (--app-header-height). Bei sichtbarem Fokus-Banner reicht dieses bis ~116px von oben.
  // Marker ragen als Pin bis zu ~42-56px über ihre Koordinate hinaus.
  // Für Fotos ("Alle Fotos mit Standort") lassen wir zu allen Seiten großzügigen Freiraum,
  // damit kein Bild hinter dem Fokus-Banner oder Tages-Strip verdeckt wird und alle zentriert wirken.
  // Für reguläre Orte (Ausflüge, Spots, Urlaubsort) bleibt das bewährte Standard-Padding (32px) erhalten.
  const defaultTop = params.isPhotos ? PHOTOS_PADDING_TOP_PX : DEFAULT_PADDING_PX;
  const defaultBottom = params.isPhotos
    ? Math.max(coveredBottom + PHOTOS_PADDING_BOTTOM_EXTRA_PX, PHOTOS_PADDING_BOTTOM_MIN_PX)
    : DEFAULT_PADDING_PX + coveredBottom;
  const defaultLeft = coveredLeft + (params.isPhotos ? PHOTOS_PADDING_SIDE_PX : DEFAULT_PADDING_PX);
  const defaultRight = params.isPhotos ? PHOTOS_PADDING_SIDE_PX : DEFAULT_PADDING_PX;

  let paddingTop = params.custom?.paddingTop ?? defaultTop;
  let paddingBottom = params.custom?.paddingBottom ?? defaultBottom;
  let paddingLeft = params.custom?.paddingLeft ?? defaultLeft;
  let paddingRight = params.custom?.paddingRight ?? defaultRight;

  if (params.mapSize) {
    if (params.mapSize.y > 0) {
      const totalV = paddingTop + paddingBottom;
      const maxV = Math.floor(params.mapSize.y * MAX_FIT_PADDING_RATIO);

      if (totalV > maxV && totalV > 0) {
        const scale = maxV / totalV;
        paddingTop = Math.max(MIN_FIT_PADDING_PX, Math.floor(paddingTop * scale));
        paddingBottom = Math.max(MIN_FIT_PADDING_PX, Math.floor(paddingBottom * scale));
      }
    }

    if (params.mapSize.x > 0) {
      const totalH = paddingLeft + paddingRight;
      const maxH = Math.floor(params.mapSize.x * MAX_FIT_PADDING_RATIO);

      if (totalH > maxH && totalH > 0) {
        const scale = maxH / totalH;
        paddingLeft = Math.max(MIN_FIT_PADDING_PX, Math.floor(paddingLeft * scale));
        paddingRight = Math.max(MIN_FIT_PADDING_PX, Math.floor(paddingRight * scale));
      }
    }
  }

  return { paddingTop, paddingBottom, paddingLeft, paddingRight };
}

export function useLeafletTripMap(options: UseLeafletTripMapOptions) {
  const drawers = useDrawersStore();
  const spotsStore = useSpotsStore();
  const excursionsStore = useExcursionsStore();
  const auth = useAuthStore();
  const liveSync = useLiveSyncStore();
  const tripStore = useTripStore();

  let map: leaflet.Map | null = null;
  let markersLayer: leaflet.LayerGroup | null = null;
  let routesLayer: leaflet.LayerGroup | null = null;
  let positionsLayer: leaflet.LayerGroup | null = null;
  let tracksLayer: leaflet.LayerGroup | null = null;
  let trackPlaybackLayer: leaflet.LayerGroup | null = null;
  let searchPreviewLayer: leaflet.LayerGroup | null = null;
  const searchPreviewMarkers = new Map<string, leaflet.Marker>();
  let playbackMarker: leaflet.Marker | null = null;
  let resizeObserver: ResizeObserver | null = null;
  let isProgrammaticMove = false;

  function iconFor(point: MapPoint) {
    const isFocused = point.key === drawers.mapFocusKey;
    const isLarge = isFocused || (point.origin === 'location' && point.key === 'photo-location');

    if (point.imageUrl) {
      return cachedImagePin(point.imageUrl, point.color, isLarge, {
        dateBadge: point.dateBadge,
        pulsing: isFocused,
      });
    }

    return cachedEmojiPin(point.icon, point.color, isLarge, isFocused);
  }

  function centerOnPoint(latlng: leaflet.LatLngExpression, zoom: number) {
    if (!map) {
      return;
    }

    isProgrammaticMove = true;
    const coveredBottomPx = options.coveredBottomPx?.value ?? 0;
    const coveredLeftPx = options.coveredLeftPx?.value ?? 0;

    if (!coveredBottomPx && !coveredLeftPx) {
      map.setView(latlng, zoom, { animate: false });
      setTimeout(() => {
        isProgrammaticMove = false;
      }, 100);
      return;
    }

    const targetPoint = map.project(latlng, zoom);
    const shiftedCenter = map.unproject(
      targetPoint.add([-coveredLeftPx / 2, coveredBottomPx / 2]),
      zoom
    );
    map.setView(shiftedCenter, zoom, { animate: false });
    setTimeout(() => {
      isProgrammaticMove = false;
    }, 100);
  }

  function getCameraPadding(custom?: FitBoundsPaddingOptions) {
    const isPhotos = drawers.mapFocusAllPhotos;
    const hasFocusBanner =
      isPhotos ||
      options.focusedExcursion.value != null ||
      drawers.mapFocusDate != null ||
      drawers.mapFocusLocation != null;

    return calcFitBoundsPadding({
      isPhotos,
      hasFocusBanner,
      coveredLeftPx: options.coveredLeftPx?.value,
      coveredBottomPx: options.coveredBottomPx?.value,
      mapSize: map ? map.getSize() : null,
      custom,
    });
  }

  function fitBoundsWithCoveredBottom(
    bounds: leaflet.LatLngBoundsExpression,
    customPadding?: FitBoundsPaddingOptions
  ) {
    if (!map) {
      return;
    }

    isProgrammaticMove = true;
    const { paddingTop, paddingBottom, paddingLeft, paddingRight } =
      getCameraPadding(customPadding);
    map.fitBounds(bounds, {
      paddingTopLeft: [paddingLeft, paddingTop],
      paddingBottomRight: [paddingRight, paddingBottom],
      maxZoom: customPadding?.maxZoom ?? DEFAULT_FIT_MAX_ZOOM,
      animate: false,
    });
    setTimeout(() => {
      isProgrammaticMove = false;
    }, 100);
  }

  function checkFocusOutOfBounds() {
    if (!map) {
      return;
    }

    const hasFocus =
      drawers.mapFocusExcursionId != null ||
      drawers.mapFocusDate != null ||
      drawers.mapFocusKey != null ||
      drawers.mapFocusTrackId != null ||
      drawers.mapFocusLocation != null ||
      drawers.mapFocusAllPhotos;

    if (!hasFocus) {
      return;
    }

    let focusedLatLngs: [number, number][] = [];

    if (drawers.mapFocusAllPhotos) {
      focusedLatLngs = options.allTripPhotoPoints.value.map((point) => [point.lat, point.lng]);
    } else if (options.focusedExcursion.value) {
      const excursionStations = resolveStations(
        excursionStationKeys(options.focusedExcursion.value.spot_ids),
        spotsStore.spots,
        options.travelItems.value
      );
      focusedLatLngs = excursionStations
        .filter((station) => station.lat != null && station.lng != null)
        .map((station) => [station.lat as number, station.lng as number]);

      if (options.excursionPhotoPoints.value.length) {
        for (const photoPoint of options.excursionPhotoPoints.value) {
          focusedLatLngs.push([photoPoint.lat, photoPoint.lng]);
        }
      }

      for (const item of options.focusedExcursionTracks.value) {
        for (const pt of item.points) {
          focusedLatLngs.push([pt.lat, pt.lng]);
        }
      }
    } else if (drawers.mapFocusDate) {
      focusedLatLngs = options.focusedDateStations.value
        .filter((station) => station.lat != null && station.lng != null)
        .map((station) => [station.lat as number, station.lng as number]);
    } else if (drawers.mapFocusLocation) {
      focusedLatLngs = [[drawers.mapFocusLocation.lat, drawers.mapFocusLocation.lng]];
    } else if (drawers.mapFocusKey) {
      const focusPoint = options.points.value.find((pt) => pt.key === drawers.mapFocusKey);

      if (focusPoint) {
        focusedLatLngs = [[focusPoint.lat, focusPoint.lng]];
      }
    } else if (options.focusedTrack.value) {
      focusedLatLngs = options.focusedTrackPoints.value.map((pt) => [pt.lat, pt.lng]);
    }

    if (!focusedLatLngs.length) {
      return;
    }

    const coveredLeftPx = options.coveredLeftPx?.value ?? 0;
    const coveredBottomPx = options.coveredBottomPx?.value ?? 0;
    const mapSize = map.getSize();

    const isOutOfBounds = (lat: number, lng: number) => {
      const pt = map!.latLngToContainerPoint([lat, lng]);
      return (
        pt.x < coveredLeftPx || pt.x > mapSize.x || pt.y < 0 || pt.y > mapSize.y - coveredBottomPx
      );
    };

    const areAllOutOfBounds = focusedLatLngs.every(([lat, lng]) => isOutOfBounds(lat, lng));

    if (!areAllOutOfBounds) {
      return;
    }

    drawers.mapFocusExcursionId = null;
    drawers.mapFocusDate = null;
    drawers.mapFocusKey = null;
    drawers.mapFocusTrackId = null;
    drawers.mapFocusLocation = null;
    drawers.mapFocusAllPhotos = false;
  }

  function clearFocusState() {
    drawers.mapFocusExcursionId = null;
    drawers.mapFocusDate = null;
    drawers.mapFocusKey = null;
    drawers.mapFocusTrackId = null;
    drawers.mapFocusLocation = null;
    drawers.mapFocusAllPhotos = false;
  }

  function focusCategory(category: string) {
    if (!map) {
      return;
    }

    clearFocusState();
    const catPoints = options.filteredPoints.value.filter((point) => point.category === category);
    const latLngs = catPoints.map((point): leaflet.LatLngExpression => [point.lat, point.lng]);

    if (latLngs.length > 1) {
      fitBoundsWithCoveredBottom(leaflet.latLngBounds(latLngs));
    } else if (latLngs.length === 1) {
      centerOnPoint(latLngs[0], SINGLE_POINT_ZOOM);
    }
  }

  function fitAll() {
    if (!map) {
      return;
    }

    clearFocusState();
    const latLngs = options.filteredPoints.value.map((point): leaflet.LatLngExpression => [
      point.lat,
      point.lng,
    ]);

    if (latLngs.length > 1) {
      fitBoundsWithCoveredBottom(leaflet.latLngBounds(latLngs));
    } else if (latLngs.length === 1) {
      centerOnPoint(latLngs[0], OVERVIEW_SINGLE_POINT_ZOOM);
    } else {
      const { center, zoom } = getDefaultMapCenterAndZoom(tripStore.currentTrip);
      centerOnPoint(center, zoom);
    }
  }

  function fitToSpotIds(spotIds: readonly number[]) {
    if (!map || !spotIds.length) {
      return;
    }

    const idSet = new Set(spotIds.map((id) => `spot-${id}`));
    const filteredMatches = options.filteredPoints.value.filter((point) => idSet.has(point.key));
    const hasAreaFilter = Boolean(options.areaFilter?.value && options.areaFilter.value.length > 0);
    const matches =
      filteredMatches.length > 0 || hasAreaFilter
        ? filteredMatches
        : options.points.value.filter((point) => idSet.has(point.key));
    const latLngs = matches.map((point): leaflet.LatLngExpression => [point.lat, point.lng]);

    if (latLngs.length === 0) {
      return;
    }

    clearFocusState();

    if (latLngs.length > 1) {
      fitBoundsWithCoveredBottom(leaflet.latLngBounds(latLngs));
    } else {
      centerOnPoint(latLngs[0], OVERVIEW_SINGLE_POINT_ZOOM);
    }
  }

  function fitVacation() {
    if (!map) {
      return;
    }

    clearFocusState();
    const latLngs = options.vacationPoints.value.map((point): leaflet.LatLngExpression => [
      point.lat,
      point.lng,
    ]);

    if (latLngs.length > 1) {
      fitBoundsWithCoveredBottom(leaflet.latLngBounds(latLngs));
    } else if (latLngs.length === 1) {
      centerOnPoint(latLngs[0], OVERVIEW_SINGLE_POINT_ZOOM);
    } else {
      const { center, zoom } = getDefaultMapCenterAndZoom(tripStore.currentTrip);
      centerOnPoint(center, zoom);
    }
  }

  function fitAccommodations() {
    if (!map) {
      return;
    }

    clearFocusState();
    const latLngs = options.accommodationPoints.value.map((point): leaflet.LatLngExpression => [
      point.lat,
      point.lng,
    ]);

    if (latLngs.length > 1) {
      fitBoundsWithCoveredBottom(leaflet.latLngBounds(latLngs));
    } else if (latLngs.length === 1) {
      centerOnPoint(latLngs[0], OVERVIEW_SINGLE_POINT_ZOOM);
    }
  }

  function fitHome() {
    if (!map) {
      return;
    }

    clearFocusState();
    const latLngs = options.homePoints.value.map((point): leaflet.LatLngExpression => [
      point.lat,
      point.lng,
    ]);

    if (latLngs.length > 1) {
      fitBoundsWithCoveredBottom(leaflet.latLngBounds(latLngs));
    } else if (latLngs.length === 1) {
      centerOnPoint(latLngs[0], OVERVIEW_SINGLE_POINT_ZOOM);
    }
  }

  function fitAllPhotos() {
    if (!map) {
      return;
    }

    const latLngs = options.allTripPhotoPoints.value.map((point): leaflet.LatLngExpression => [
      point.lat,
      point.lng,
    ]);

    if (latLngs.length > 1) {
      fitBoundsWithCoveredBottom(leaflet.latLngBounds(latLngs), {
        paddingTop: PHOTOS_PADDING_TOP_PX,
        paddingBottom: Math.max(
          (options.coveredBottomPx?.value ?? 0) + PHOTOS_PADDING_BOTTOM_EXTRA_PX,
          PHOTOS_PADDING_BOTTOM_MIN_PX
        ),
        paddingLeft: (options.coveredLeftPx?.value ?? 0) + PHOTOS_PADDING_SIDE_PX,
        paddingRight: PHOTOS_PADDING_SIDE_PX,
      });
    } else if (latLngs.length === 1) {
      centerOnPoint(latLngs[0], SINGLE_POINT_ZOOM);
    }
  }

  function recenterActiveFocus(includeFocusedTrack = true) {
    if (!map) {
      return;
    }

    const excursion = options.focusedExcursion.value;
    const excursionStations = excursion
      ? resolveStations(
          excursionStationKeys(excursion.spot_ids),
          spotsStore.spots,
          options.travelItems.value
        )
      : [];
    const excursionLatLngs: leaflet.LatLngExpression[] = excursionStations
      .filter((station) => station.lat != null && station.lng != null)
      .map((station): leaflet.LatLngExpression => [station.lat as number, station.lng as number]);

    if (excursion && options.excursionPhotoPoints.value.length) {
      for (const photoPoint of options.excursionPhotoPoints.value) {
        excursionLatLngs.push([photoPoint.lat, photoPoint.lng]);
      }
    }

    if (excursion) {
      for (const item of options.focusedExcursionTracks.value) {
        for (const pt of item.points) {
          excursionLatLngs.push([pt.lat, pt.lng]);
        }
      }
    }

    const dateLatLngs: leaflet.LatLngExpression[] =
      !excursion && drawers.mapFocusDate
        ? options.focusedDateStations.value
            .filter((station) => station.lat != null && station.lng != null)
            .map((station): leaflet.LatLngExpression => [
              station.lat as number,
              station.lng as number,
            ])
        : [];

    const focusPoint = drawers.mapFocusKey
      ? options.points.value.find((pt) => pt.key === drawers.mapFocusKey)
      : null;

    if (drawers.mapFocusAllPhotos && options.allTripPhotoPoints.value.length) {
      const photoLatLngs = options.allTripPhotoPoints.value.map(
        (photoPoint): leaflet.LatLngExpression => [photoPoint.lat, photoPoint.lng]
      );

      if (photoLatLngs.length > 1) {
        fitBoundsWithCoveredBottom(leaflet.latLngBounds(photoLatLngs));
      } else if (photoLatLngs.length === 1) {
        centerOnPoint(photoLatLngs[0], SINGLE_POINT_ZOOM);
      }
    } else if (excursion) {
      if (excursionLatLngs.length > 1) {
        fitBoundsWithCoveredBottom(leaflet.latLngBounds(excursionLatLngs));
      } else if (excursionLatLngs.length === 1) {
        centerOnPoint(excursionLatLngs[0], SINGLE_POINT_ZOOM);
      }
    } else if (drawers.mapFocusLocation) {
      centerOnPoint(
        [drawers.mapFocusLocation.lat, drawers.mapFocusLocation.lng],
        FOCUS_LOCATION_ZOOM
      );
    } else if (drawers.mapFocusDate && dateLatLngs.length) {
      if (dateLatLngs.length > 1) {
        fitBoundsWithCoveredBottom(leaflet.latLngBounds(dateLatLngs));
      } else {
        centerOnPoint(dateLatLngs[0], SINGLE_POINT_ZOOM);
      }
    } else if (focusPoint) {
      centerOnPoint([focusPoint.lat, focusPoint.lng], FOCUS_POINT_ZOOM);
    } else if (
      includeFocusedTrack &&
      options.focusedTrack.value &&
      options.focusedTrackPoints.value.length >= 2
    ) {
      const trackCoords: leaflet.LatLngExpression[] = options.focusedTrackPoints.value.map(
        (point) => [point.lat, point.lng]
      );
      fitBoundsWithCoveredBottom(leaflet.latLngBounds(trackCoords));
    }
  }

  function renderMarkers() {
    if (!map || !markersLayer) {
      return;
    }

    markersLayer.clearLayers();

    const latLngs: leaflet.LatLngExpression[] = [];

    for (const point of options.visiblePoints.value) {
      const latlng: leaflet.LatLngExpression = [point.lat, point.lng];
      latLngs.push(latlng);
      const isFocused = point.key === drawers.mapFocusKey;
      const marker = leaflet
        .marker(latlng, {
          icon: iconFor(point),
          title: point.title,
          zIndexOffset: isFocused ? FOCUSED_SPOT_Z_INDEX : 0,
        })
        .addTo(markersLayer);
      bindMarkerActivation(marker, () => options.onPointClick(point));
      marker.bindTooltip(point.title, {
        direction: 'top',
        offset: [0, MARKER_TOOLTIP_OFFSET_Y],
        opacity: 0.95,
        className: 'map-marker-tooltip',
      });
    }

    recenterActiveFocus(false);
  }

  function renderRoutes() {
    if (!map || !routesLayer) {
      return;
    }

    routesLayer.clearLayers();

    const tourRoleFilterActive =
      options.tourRoleFilter?.value && options.tourRoleFilter.value.length > 0;
    const isExplicitFocus = Boolean(options.focusedExcursion.value || drawers.mapFocusDate);
    const statusFilterActive =
      !isExplicitFocus &&
      Boolean(options.statusFilter?.value && options.statusFilter.value.length > 0);
    const areaFilterActive =
      !isExplicitFocus && Boolean(options.areaFilter?.value && options.areaFilter.value.length > 0);
    const spotsById = new Map<number, Spot>(spotsStore.spots.map((spot) => [spot.id, spot]));

    for (const travelItem of options.travelItems.value) {
      if (drawers.mapFocusDate && travelItem.date !== drawers.mapFocusDate) {
        continue;
      }

      if (tourRoleFilterActive) {
        const itemRole = travelItem.role ?? 'arrival';

        if (!matchesMultiFilter(options.tourRoleFilter!.value, itemRole)) {
          continue;
        }
      }

      if (
        statusFilterActive &&
        !matchesMultiFilter(options.statusFilter!.value, resolveItemStatus(travelItem))
      ) {
        continue;
      }

      if (
        areaFilterActive &&
        !isTravelItemAllowedByArea(travelItem, spotsById, options.areaFilter!.value!)
      ) {
        continue;
      }

      if (
        travelItem.from_lat != null &&
        travelItem.from_lng != null &&
        travelItem.to_lat != null &&
        travelItem.to_lng != null
      ) {
        const leg = travelItem.legs?.[0];
        const geometryCoords = parseRouteGeometry(leg?.route_geometry);

        if (geometryCoords) {
          addCasedRoutePolyline(routesLayer, geometryCoords, {
            color: getRouteColor(travelItem.type, leg?.routing_profile),
            weight: 4,
          });
        } else {
          addCasedRoutePolyline(
            routesLayer,
            arcRoute([
              [travelItem.from_lat, travelItem.from_lng],
              [travelItem.to_lat, travelItem.to_lng],
            ]),
            {
              color: TRAVEL_COLOR,
              weight: 3,
              dashArray: '6 6',
            }
          );
        }
      }
    }

    if (!options.focusedExcursion.value && drawers.mapFocusDate) {
      const coords: leaflet.LatLngExpression[] = options.focusedDateStations.value
        .filter((station) => station.lat != null && station.lng != null)
        .map((station): leaflet.LatLngExpression => [station.lat as number, station.lng as number]);

      if (coords.length >= 2) {
        addCasedRoutePolyline(routesLayer, arcRoute(coords), {
          color: getRouteColor(),
          weight: 3,
          dashArray: '6 6',
        });
      }

      return;
    }

    let excursionsToDraw: Excursion[] = [];

    if (options.focusedExcursion.value) {
      if (!options.focusedExcursion.value.role) {
        excursionsToDraw = [options.focusedExcursion.value];
      }
    } else {
      excursionsToDraw = excursionsStore.excursions.filter((e) => {
        if (e.role) {
          return false;
        }

        if (
          tourRoleFilterActive &&
          !matchesMultiFilter(options.tourRoleFilter!.value, 'excursion')
        ) {
          return false;
        }

        if (
          statusFilterActive &&
          !matchesMultiFilter(options.statusFilter!.value, resolveItemStatus(e))
        ) {
          return false;
        }

        return true;
      });
    }

    for (const excursion of excursionsToDraw) {
      const stations = resolveStations(
        excursionStationKeys(excursion.spot_ids),
        spotsStore.spots,
        options.travelItems.value
      );

      for (let i = 0; i < stations.length - 1; i++) {
        const s1 = stations[i];
        const s2 = stations[i + 1];

        if (s1.lat == null || s1.lng == null || s2.lat == null || s2.lng == null) {
          continue;
        }

        if (areaFilterActive) {
          const allowedAreas = options.areaFilter!.value!;

          if (
            !isStationAllowedByArea(s1.key, spotsById, allowedAreas) ||
            !isStationAllowedByArea(s2.key, spotsById, allowedAreas)
          ) {
            continue;
          }
        }

        const leg = excursion.legs?.find(
          (excursionLeg) =>
            excursionLeg.position === i ||
            (excursionLeg.from_spot_id === s1.id && excursionLeg.to_spot_id === s2.id)
        );
        const geometryCoords = parseRouteGeometry(leg?.route_geometry);

        if (geometryCoords) {
          addCasedRoutePolyline(routesLayer, geometryCoords, {
            color: getRouteColor(leg?.transport_type, leg?.routing_profile),
            weight: 4,
          });
        } else {
          addCasedRoutePolyline(routesLayer, arcPoints([s1.lat, s1.lng], [s2.lat, s2.lng]), {
            color: getRouteColor(leg?.transport_type, leg?.routing_profile),
            weight: 3,
            dashArray: '6 6',
          });
        }
      }
    }
  }

  function addTrackStartGoalMarkers(trackPts: TrackPoint[]) {
    if (!tracksLayer || trackPts.length < 2) {
      return;
    }

    const startPt = trackPts[0];
    const startMarker = leaflet
      .marker([startPt.lat, startPt.lng], {
        icon: cachedEmojiPin(TRACK_START_ICON, '#3f8f5c'),
        zIndexOffset: 800,
        title: 'Start',
      })
      .bindTooltip('Start', {
        direction: 'top',
        offset: [0, TRACK_ENDPOINT_TOOLTIP_OFFSET_Y],
        opacity: 0.95,
        className: 'map-marker-tooltip',
      });
    bindMarkerActivation(startMarker, () => {
      options.trackPlaybackProgress.value = 0;
    });
    startMarker.addTo(tracksLayer);

    const goalPt = trackPts[trackPts.length - 1];
    const goalMarker = leaflet
      .marker([goalPt.lat, goalPt.lng], {
        icon: cachedEmojiPin(TRACK_GOAL_ICON, '#c1503f'),
        zIndexOffset: 800,
        title: 'Ziel',
      })
      .bindTooltip('Ziel', {
        direction: 'top',
        offset: [0, TRACK_ENDPOINT_TOOLTIP_OFFSET_Y],
        opacity: 0.95,
        className: 'map-marker-tooltip',
      });
    bindMarkerActivation(goalMarker, () => {
      options.trackPlaybackProgress.value = 1;
    });
    goalMarker.addTo(tracksLayer);
  }

  function renderTracks() {
    if (!map || !tracksLayer) {
      return;
    }

    tracksLayer.clearLayers();

    if (options.focusedTrack.value) {
      const trackPts = options.focusedTrackPoints.value;

      if (trackPts.length < 2) {
        if (trackPlaybackLayer) {
          trackPlaybackLayer.clearLayers();
          playbackMarker = null;
        }

        return;
      }

      const coords: leaflet.LatLngExpression[] = trackPts.map((point) => [point.lat, point.lng]);
      leaflet.polyline(coords, { color: '#2f6fed', weight: 4, opacity: 0.85 }).addTo(tracksLayer);
      addTrackStartGoalMarkers(trackPts);
      fitBoundsWithCoveredBottom(leaflet.latLngBounds(coords));
      updateTrackPlaybackMarker();
      return;
    }

    const playableTracks = options.focusedExcursionTracks.value.filter(
      (item) => item.points.length >= 2
    );

    if (!options.focusedExcursion.value || !playableTracks.length) {
      if (trackPlaybackLayer) {
        trackPlaybackLayer.clearLayers();
        playbackMarker = null;
      }

      return;
    }

    const ACTIVE_TRACK_WEIGHT = 4;
    const INACTIVE_TRACK_WEIGHT = 3;
    const ACTIVE_TRACK_OPACITY = 0.9;
    const INACTIVE_TRACK_OPACITY = 0.6;

    for (const item of playableTracks) {
      const isActive =
        playableTracks.length === 1 || options.activePlaybackTrack.value?.id === item.track.id;
      const coords: leaflet.LatLngExpression[] = item.points.map((point) => [point.lat, point.lng]);
      const polyline = leaflet
        .polyline(coords, {
          color: isActive ? '#2f6fed' : '#5b8def',
          weight: isActive ? ACTIVE_TRACK_WEIGHT : INACTIVE_TRACK_WEIGHT,
          opacity: isActive ? ACTIVE_TRACK_OPACITY : INACTIVE_TRACK_OPACITY,
        })
        .addTo(tracksLayer);

      polyline.bindTooltip(item.track.title || 'Aufzeichnung', {
        sticky: true,
        opacity: 0.95,
        className: 'map-marker-tooltip',
      });
      polyline.on('click', () => {
        options.onSelectExcursionTrack?.(item.track.id);
      });

      if (isActive) {
        addTrackStartGoalMarkers(item.points);
      }
    }

    updateTrackPlaybackMarker();
  }

  function updateTrackPlaybackMarker() {
    if (!map || !trackPlaybackLayer) {
      return;
    }

    const trackPts = options.activePlaybackTrackPoints.value;

    if (trackPts.length < 2) {
      trackPlaybackLayer.clearLayers();
      playbackMarker = null;
      return;
    }

    const pos = interpolateTrackPosition(trackPts, options.trackPlaybackProgress.value);

    if (!pos) {
      trackPlaybackLayer.clearLayers();
      playbackMarker = null;
      return;
    }

    if (!playbackMarker) {
      trackPlaybackLayer.clearLayers();
      playbackMarker = leaflet
        .marker([pos.lat, pos.lng], {
          icon: trackPlaybackIcon(),
          zIndexOffset: 1200,
          title: 'Aktuelle Position',
        })
        .addTo(trackPlaybackLayer);
    } else {
      playbackMarker.setLatLng([pos.lat, pos.lng]);
    }
  }

  function renderPositions() {
    if (!map || !positionsLayer) {
      return;
    }

    positionsLayer.clearLayers();

    if (!map.getPane('live-positions')) {
      const pane = map.createPane('live-positions');
      pane.style.zIndex = '650';
    }

    if (options.ownPosition.value && auth.user) {
      const coneRotation =
        options.ownHeading.value == null
          ? null
          : (options.ownHeading.value - options.currentBearing.value + 360) % 360;
      leaflet
        .marker([options.ownPosition.value.lat, options.ownPosition.value.lng], {
          icon: compassPin(auth.user.avatar, '#2f6fed', coneRotation),
          zIndexOffset: 1000,
          pane: 'live-positions',
        })
        .addTo(positionsLayer);
    }

    for (const [userId, position] of Object.entries(liveSync.memberPositions)) {
      const user = options.users.value.find((memberUser) => memberUser.id === Number(userId));

      if (!user) {
        continue;
      }

      leaflet
        .marker([position.lat, position.lng], {
          icon: cachedEmojiPin(user.avatar, '#2f6fed'),
          pane: 'live-positions',
        })
        .addTo(positionsLayer);
    }
  }

  function setBearing(bearing: number) {
    if (map) {
      map.setBearing(bearing);
    }
  }

  function getBounds() {
    return map?.getBounds();
  }

  function getVisibleSearchBounds(): DrawerSearchBounds | null {
    if (!map) {
      return null;
    }

    const mapSize = map.getSize();

    if (!mapSize || mapSize.x <= 0 || mapSize.y <= 0) {
      return null;
    }

    const coveredLeft = Math.max(
      options.coveredLeftPx?.value ?? 0,
      options.calendarOffsetPx?.value ?? 0
    );
    const rawBottom = Math.max(0, options.coveredBottomPx?.value ?? 0);
    const effectiveBottom =
      mapSize.y - rawBottom < MIN_VISIBLE_MAP_HEIGHT_PX
        ? Math.round(mapSize.y * PARTIAL_SHEET_FALLBACK_RATIO)
        : rawBottom;

    const minX = Math.min(
      Math.max(0, coveredLeft),
      Math.max(0, mapSize.x - MIN_VISIBLE_MAP_WIDTH_PX)
    );
    const maxX = mapSize.x;
    const minY = 0;
    const maxY = Math.max(MIN_VISIBLE_MAP_HEIGHT_PX, mapSize.y - effectiveBottom);

    const corners = [
      map.containerPointToLatLng([minX, minY]),
      map.containerPointToLatLng([maxX, minY]),
      map.containerPointToLatLng([minX, maxY]),
      map.containerPointToLatLng([maxX, maxY]),
    ];
    const lats = corners.map((corner) => corner.lat);
    const lngs = corners.map((corner) => corner.lng);
    const south = Math.min(...lats);
    const north = Math.max(...lats);
    const west = Math.min(...lngs);
    const east = Math.max(...lngs);
    const centerLat = (south + north) / 2;
    const centerLng = (west + east) / 2;
    const latSpanKm = (north - south) * KM_PER_DEGREE_LAT;
    const cosLat = Math.max(Math.cos(centerLat * DEG_TO_RAD), MIN_COS_LAT);
    const lngSpanKm = (east - west) * KM_PER_DEGREE_LAT * cosLat;

    return {
      south,
      west,
      north,
      east,
      center: { lat: centerLat, lng: centerLng },
      zoom: map.getZoom(),
      latSpanKm,
      lngSpanKm,
    };
  }

  function renderSearchPreviewMarkers() {
    if (!map || !searchPreviewLayer) {
      return;
    }

    searchPreviewLayer.clearLayers();
    searchPreviewMarkers.clear();

    const places = options.searchPreviewPlaces?.value;

    if (!places?.length) {
      return;
    }

    const activeKey = options.activePreviewPlaceKey?.value ?? null;

    for (const [index, place] of places.entries()) {
      if (!Number.isFinite(place.lat) || !Number.isFinite(place.lng)) {
        continue;
      }

      const isActive = place.key === activeKey;
      const pinColor = isActive ? PREVIEW_PIN_ACTIVE_COLOR : PREVIEW_PIN_ACCENT_COLOR;
      const extraClasses = ['search-preview-marker'];

      if (isActive) {
        extraClasses.push('search-preview-marker--active');
      }

      const marker = leaflet
        .marker([place.lat, place.lng], {
          icon: cachedNumberedPreviewPin(index + 1, {
            color: pinColor,
            textColor: PREVIEW_PIN_TEXT_COLOR,
            extraClass: extraClasses.join(' '),
            pulsing: isActive,
          }),
          title: place.name,
          alt: place.name,
          zIndexOffset: isActive ? PREVIEW_PIN_ACTIVE_Z_INDEX : PREVIEW_PIN_Z_INDEX,
        })
        .addTo(searchPreviewLayer);

      if (isActive) {
        marker.bindTooltip(place.name, {
          permanent: true,
          direction: 'top',
          offset: [0, PREVIEW_PIN_ACTIVE_TOOLTIP_OFFSET_Y],
          opacity: 0.96,
          className: 'map-marker-tooltip map-marker-tooltip--active-preview',
        });
      } else {
        marker.bindTooltip(place.category ? `${place.name} · ${place.category}` : place.name, {
          direction: 'top',
          offset: [0, PREVIEW_PIN_TOOLTIP_OFFSET_Y],
          opacity: 0.95,
          className: 'map-marker-tooltip',
        });
      }

      bindMarkerActivation(marker, () => options.onSelectPreviewPlace?.(place.key), {
        stopPropagation: true,
      });

      searchPreviewMarkers.set(place.key, marker);
    }
  }

  function focusPreviewPlace(placeKey: string) {
    if (!map) {
      return;
    }

    const place = options.searchPreviewPlaces?.value?.find((item) => item.key === placeKey);

    if (!place || !Number.isFinite(place.lat) || !Number.isFinite(place.lng)) {
      return;
    }

    const targetZoom = Math.max(map.getZoom(), FOCUS_POINT_ZOOM);
    centerOnPoint([place.lat, place.lng], targetZoom);
  }

  function syncSearchPreviewCamera(places: DrawerNearbyPlace[], reason: DrawerSearchCameraReason) {
    if (!map) {
      return;
    }

    const validPlaces = places.filter(
      (place) => Number.isFinite(place.lat) && Number.isFinite(place.lng)
    );

    if (validPlaces.length === 0) {
      return;
    }

    const visible = getVisibleSearchBounds();
    const anyInVisible =
      visible !== null &&
      validPlaces.some(
        (place) =>
          place.lat >= visible.south &&
          place.lat <= visible.north &&
          place.lng >= visible.west &&
          place.lng <= visible.east
      );

    if ((reason === 'debounce' || reason === 'area') && anyInVisible) {
      return;
    }

    if (validPlaces.length === 1) {
      centerOnPoint([validPlaces[0].lat, validPlaces[0].lng], FOCUS_POINT_ZOOM);
      return;
    }

    fitBoundsWithCoveredBottom(
      leaflet.latLngBounds(
        validPlaces.map((place): leaflet.LatLngExpression => [place.lat, place.lng])
      ),
      { maxZoom: DEFAULT_FIT_MAX_ZOOM }
    );
  }

  function initMap(mapEl: HTMLElement) {
    const { center: defaultCenter, zoom: defaultZoom } = getDefaultMapCenterAndZoom(
      tripStore.currentTrip
    );

    map = leaflet.map(mapEl, {
      center: defaultCenter,
      zoom: defaultZoom,
      rotate: true,
      rotateControl: false,
      zoomControl: false,
      touchRotate: true,
      bearing: 0,
      doubleClickZoom: true,
    });
    map.attributionControl.setPrefix(LEAFLET_ATTRIBUTION_PREFIX);
    mapEl.setAttribute('data-tiles-loading', 'true');
    const baseTileLayer = leaflet
      .tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap-Mitwirkende',
        maxZoom: 19,
      })
      .addTo(map);
    baseTileLayer.on('loading', () => {
      mapEl.setAttribute('data-tiles-loading', 'true');
      mapEl.removeAttribute('data-tiles-loaded');
    });
    baseTileLayer.on('load', () => {
      mapEl.removeAttribute('data-tiles-loading');
      mapEl.setAttribute('data-tiles-loaded', 'true');
    });

    routesLayer = leaflet.layerGroup().addTo(map);
    markersLayer = leaflet.layerGroup().addTo(map);
    searchPreviewLayer = leaflet.layerGroup().addTo(map);
    positionsLayer = leaflet.layerGroup().addTo(map);
    tracksLayer = leaflet.layerGroup().addTo(map);
    trackPlaybackLayer = leaflet.layerGroup().addTo(map);

    renderMarkers();
    renderSearchPreviewMarkers();
    renderRoutes();
    renderPositions();
    renderTracks();

    const hasFocus =
      drawers.mapFocusAllPhotos ||
      options.focusedExcursion.value != null ||
      drawers.mapFocusLocation != null ||
      drawers.mapFocusDate != null ||
      drawers.mapFocusKey != null;

    if (!hasFocus) {
      fitAll();
    }

    map.on('click', () => {
      options.onClearPreviewPlace?.();
    });

    map.on('rotate', () => {
      options.currentBearing.value = map!.getBearing();
      renderPositions();
    });

    map.on('moveend', () => {
      if (isProgrammaticMove) {
        return;
      }

      checkFocusOutOfBounds();
      const visibleBounds = getVisibleSearchBounds();

      if (visibleBounds) {
        options.onViewportChange?.(visibleBounds);
      }
    });

    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => map?.invalidateSize());
      resizeObserver.observe(mapEl);
    }
  }

  function clearTrackLayers() {
    if (tracksLayer) {
      tracksLayer.clearLayers();
    }

    if (trackPlaybackLayer) {
      trackPlaybackLayer.clearLayers();
      playbackMarker = null;
    }
  }

  function destroyMap() {
    resizeObserver?.disconnect();
    resizeObserver = null;
    clearTrackLayers();
    map?.remove();
    map = null;
    markersLayer = null;
    searchPreviewLayer = null;
    searchPreviewMarkers.clear();
    routesLayer = null;
    positionsLayer = null;
    tracksLayer = null;
    trackPlaybackLayer = null;
  }

  return {
    initMap,
    destroyMap,
    setBearing,
    getBounds,
    getVisibleSearchBounds,
    centerOnPoint,
    fitBoundsWithCoveredBottom,
    clearFocusState,
    checkFocusOutOfBounds,
    focusCategory,
    fitAll,
    fitToSpotIds,
    fitVacation,
    fitHome,
    fitAccommodations,
    fitAllPhotos,
    recenterActiveFocus,
    renderMarkers,
    renderSearchPreviewMarkers,
    focusPreviewPlace,
    syncSearchPreviewCamera,
    renderRoutes,
    renderTracks,
    renderPositions,
    updateTrackPlaybackMarker,
    clearTrackLayers,
  };
}
