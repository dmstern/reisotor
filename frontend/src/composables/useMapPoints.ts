import { computed, type ComputedRef, type Ref } from 'vue';
import type {
  Excursion,
  LocationTrack,
  MapAreaFilter,
  ScheduleItem,
  Spot,
  SpotStatusFilter,
  TrackPoint,
  TravelItem,
} from '../api/types';
import type { IconDef } from '../utils/icon';
import type { MapFocusGallery } from '../stores/drawers';
import { useTripStore } from '../stores/trip';
import { useDrawersStore } from '../stores/drawers';
import { useSpotsStore } from '../stores/spots';
import { useExcursionsStore } from '../stores/excursions';
import { useTracksStore } from '../stores/tracks';
import { useAuthStore } from '../stores/auth';
import { buildDayStations } from '../utils/dayStations';
import { buildTravelDerivedLocations } from '../utils/travelDerivedLocations';
import { spotCategoryMeta } from '../utils/spotCategory';
import { FORM_FIELD_ICONS } from '../utils/formFieldIcons';
import { excursionStationKeys, type ExcursionStation } from '../utils/excursionStations';
import { toLocalDateString } from '../utils/dateFormat';
import {
  buildSpotStatusMap,
  extractSpotScheduledDates,
  resolveItemStatus,
} from '../utils/spotStatus';
import { isGuestVisible } from '../utils/guestVisibility';
import { isFilterNone, matchesMultiFilter } from '../utils/multiSelectFilter';

export type MapOrigin = 'travel' | 'spot' | 'location';

export interface MapPoint {
  key: string;
  origin: MapOrigin;
  lat: number;
  lng: number;
  title: string;
  icon: IconDef;
  imageUrl?: string;
  dateBadge?: string;
  color: string;
  category: string;
  homeSide?: boolean;
  done?: boolean;
  status?: SpotStatusFilter;
  gallery?: MapFocusGallery;
}

export const TRAVEL_COLOR = '#4a3aa7';

export interface ExcursionTrackWithPoints {
  track: LocationTrack;
  points: TrackPoint[];
}

export interface UseMapPointsOptions {
  travelItems: ComputedRef<TravelItem[]>;
  scheduleItems: Ref<ScheduleItem[]> | ComputedRef<ScheduleItem[]>;
  excursionPhotoPoints: Ref<MapPoint[]>;
  allTripPhotoPoints: Ref<MapPoint[]>;
  categoryFilter?: Ref<string[] | undefined>;
  statusFilter?: Ref<SpotStatusFilter[] | undefined>;
  areaFilter?: Ref<MapAreaFilter[] | undefined>;
  tourRoleFilter?: Ref<string[] | undefined>;
  showPhotos?: Ref<boolean>;
}

export function useMapPoints(options: UseMapPointsOptions) {
  const tripStore = useTripStore();
  const drawers = useDrawersStore();
  const spotsStore = useSpotsStore();
  const excursionsStore = useExcursionsStore();
  const tracksStore = useTracksStore();
  const auth = useAuthStore();

  const focusedExcursion = computed<Excursion | null>(() => {
    if (drawers.mapFocusExcursionId == null) {
      return null;
    }

    return excursionsStore.excursions.find((e) => e.id === drawers.mapFocusExcursionId) ?? null;
  });

  const focusedSpot = computed<Spot | null>(() => {
    if (!drawers.mapFocusKey?.startsWith('spot-')) {
      return null;
    }

    const spotId = Number(drawers.mapFocusKey.replace('spot-', ''));

    if (Number.isNaN(spotId)) {
      return null;
    }

    return spotsStore.spots.find((spot) => spot.id === spotId) ?? null;
  });

  const focusedTrack = computed<LocationTrack | null>(() => {
    if (drawers.mapFocusTrackId == null) {
      return null;
    }

    const found = tracksStore.tracks.find(
      (track) => Number(track.id) === Number(drawers.mapFocusTrackId)
    );

    if (found) {
      return found;
    }

    return {
      id: drawers.mapFocusTrackId,
      trip_id: Number(tripStore.currentTripId) || 0,
      user_id: auth.user?.id ?? 0,
      excursion_id: null,
      title: null,
      visibility: 'private',
      started_at: new Date().toISOString(),
      ended_at: new Date().toISOString(),
    };
  });

  const focusedTrackPoints = computed<TrackPoint[]>(() => {
    if (!focusedTrack.value) {
      return [];
    }

    return tracksStore.getPointsForTrack(focusedTrack.value.id);
  });

  const focusedExcursionTracks = computed<LocationTrack[]>(() => {
    if (!focusedExcursion.value) {
      return [];
    }

    return tracksStore.tracks.filter((track) => track.excursion_id === focusedExcursion.value!.id);
  });

  const focusedExcursionTracksWithPoints = computed<ExcursionTrackWithPoints[]>(() =>
    focusedExcursionTracks.value.map((track) => ({
      track,
      points: tracksStore.getPointsForTrack(track.id),
    }))
  );

  const focusedDateStations = computed<ExcursionStation[]>(() => {
    if (focusedExcursion.value || !drawers.mapFocusDate) {
      return [];
    }

    return buildDayStations(
      drawers.mapFocusDate,
      options.scheduleItems.value,
      excursionsStore.excursions,
      options.travelItems.value,
      spotsStore.spots
    );
  });

  const spotStatusMap = computed(() =>
    buildSpotStatusMap(spotsStore.spots, excursionsStore.excursions, options.scheduleItems.value)
  );

  const spotScheduledDates = computed(() => extractSpotScheduledDates(spotStatusMap.value));

  const points = computed<MapPoint[]>(() => {
    const result: MapPoint[] = [];
    const travelItemById = new Map<number, TravelItem>(
      options.travelItems.value.map((item) => [item.id, item])
    );

    for (const loc of buildTravelDerivedLocations(options.travelItems.value)) {
      const sourceTravelItem = travelItemById.get(loc.travelItemId);
      const travelStatus = sourceTravelItem ? resolveItemStatus(sourceTravelItem) : 'unplanned';

      result.push({
        key: loc.key,
        origin: 'travel',
        lat: loc.lat,
        lng: loc.lng,
        title: loc.title,
        category: loc.category,
        homeSide: loc.homeSide,
        done: travelStatus === 'done',
        status: travelStatus,
        icon: loc.tabler,
        color: TRAVEL_COLOR,
      });
    }

    for (const spot of spotsStore.spots) {
      if (tripStore.guestPreview && !isGuestVisible(spot.guest_visible)) {
        continue;
      }

      if (spot.lat != null && spot.lng != null) {
        const meta = spotCategoryMeta(spot.category);
        result.push({
          key: `spot-${spot.id}`,
          origin: 'spot',
          lat: spot.lat,
          lng: spot.lng,
          title: spot.title,
          icon: meta.tabler,
          color: meta.color,
          category: spot.category ?? 'Sonstiges',
          homeSide: !!spot.is_home,
          done: spotStatusMap.value.get(spot.id)?.isDone ?? Boolean(spot.done),
        });
      }
    }

    if (drawers.mapFocusLocation) {
      result.push({
        key: 'photo-location',
        origin: 'location',
        lat: drawers.mapFocusLocation.lat,
        lng: drawers.mapFocusLocation.lng,
        title: drawers.mapFocusLocation.title || 'Foto-Standort',
        icon: FORM_FIELD_ICONS.image,
        imageUrl: drawers.mapFocusLocation.imageUrl,
        dateBadge: drawers.mapFocusLocation.dateBadge,
        color: '#9141ac',
        category: 'Foto',
      });
    }

    const photosVisible = options.showPhotos?.value ?? true;

    if (photosVisible && focusedExcursion.value && options.excursionPhotoPoints.value.length) {
      for (const pt of options.excursionPhotoPoints.value) {
        result.push(pt);
      }
    }

    if (photosVisible && !focusedExcursion.value && options.allTripPhotoPoints.value.length) {
      const focusedImageUrl = drawers.mapFocusLocation?.imageUrl;

      for (const pt of options.allTripPhotoPoints.value) {
        if (focusedImageUrl && pt.imageUrl === focusedImageUrl) {
          continue;
        }

        result.push(pt);
      }
    }

    return result;
  });

  const filteredPoints = computed(() => {
    const categoryFilterActive =
      options.categoryFilter?.value && options.categoryFilter.value.length > 0;
    const statusFilterActive = options.statusFilter?.value && options.statusFilter.value.length > 0;
    const areaFilterActive = options.areaFilter?.value && options.areaFilter.value.length > 0;
    const tourRoleFilterActive =
      options.tourRoleFilter?.value && options.tourRoleFilter.value.length > 0;

    if (
      !categoryFilterActive &&
      !statusFilterActive &&
      !areaFilterActive &&
      !tourRoleFilterActive
    ) {
      return points.value;
    }

    return points.value.filter((point) => {
      if (point.origin === 'location') {
        return true;
      }

      if (areaFilterActive) {
        const pointArea: MapAreaFilter = point.homeSide ? 'home' : 'vacation';

        if (!matchesMultiFilter(options.areaFilter!.value, pointArea)) {
          return false;
        }
      }

      if (
        categoryFilterActive &&
        !matchesMultiFilter(options.categoryFilter!.value, point.category)
      ) {
        return false;
      }

      if (statusFilterActive) {
        if (point.origin === 'spot') {
          const spotId = Number(point.key.slice('spot-'.length));
          const primaryStatus = spotStatusMap.value.get(spotId)?.primaryStatus ?? 'unplanned';

          if (!matchesMultiFilter(options.statusFilter!.value, primaryStatus)) {
            return false;
          }
        } else if (point.origin === 'travel') {
          if (!matchesMultiFilter(options.statusFilter!.value, point.status ?? 'unplanned')) {
            return false;
          }
        }
      }

      if (tourRoleFilterActive) {
        if (isFilterNone(options.tourRoleFilter!.value)) {
          return false;
        }

        if (point.origin === 'travel') {
          const matchesTravel = options.travelItems.value.some((travelItem) => {
            const tRole = travelItem.role ?? 'arrival';
            return matchesMultiFilter(options.tourRoleFilter!.value, tRole);
          });

          if (!matchesTravel) {
            return false;
          }
        } else if (point.origin === 'spot') {
          const spotId = Number(point.key.slice('spot-'.length));
          const spotTours = excursionsStore.excursions.filter((e) => e.spot_ids.includes(spotId));
          const matchesTourRole = spotTours.some((tour) =>
            tour.role
              ? matchesMultiFilter(options.tourRoleFilter!.value, tour.role)
              : matchesMultiFilter(options.tourRoleFilter!.value, 'excursion')
          );

          if (!matchesTourRole) {
            return false;
          }
        }
      }

      return true;
    });
  });

  const vacationPoints = computed(() =>
    filteredPoints.value.filter((point) => point.origin !== 'location' && !point.homeSide)
  );
  const homePoints = computed(() =>
    filteredPoints.value.filter((point) => point.origin !== 'location' && !!point.homeSide)
  );

  const visiblePoints = computed(() => {
    const excursion = focusedExcursion.value;

    if (excursion) {
      const excursionKeys = excursionStationKeys(excursion.spot_ids);
      return points.value.filter(
        (point) => point.origin !== 'spot' || excursionKeys.includes(point.key)
      );
    }

    if (drawers.mapFocusDate) {
      const keys = new Set(focusedDateStations.value.map((station) => station.key));
      return points.value.filter((point) => point.origin !== 'spot' || keys.has(point.key));
    }

    return filteredPoints.value;
  });

  const vacationDays = computed<string[]>(() => {
    const trip = tripStore.currentTrip;

    if (!trip || !trip.start_date || !trip.end_date) {
      return [];
    }

    const days: string[] = [];
    const cursor = new Date(trip.start_date);
    const end = new Date(trip.end_date);

    while (cursor <= end) {
      days.push(toLocalDateString(cursor));
      cursor.setDate(cursor.getDate() + 1);
    }

    return days;
  });

  function dayHasContent(date: string): boolean {
    if (excursionsStore.excursions.some((e) => e.date === date)) {
      return true;
    }

    if (options.travelItems.value.some((travelItem) => travelItem.date === date)) {
      return true;
    }

    if (
      spotsStore.spots.some(
        (spot) =>
          spot.category === 'Unterkunft' &&
          spot.start_date &&
          spot.end_date &&
          spot.start_date <= date &&
          date <= spot.end_date
      )
    ) {
      return true;
    }

    if (
      spotsStore.spots.some(
        (spot) =>
          spot.category !== 'Unterkunft' &&
          spot.lat != null &&
          spot.lng != null &&
          spot.dates?.some((entry) => entry.date === date)
      )
    ) {
      return true;
    }

    return options.scheduleItems.value.some(
      (item) =>
        item.lat != null &&
        item.lng != null &&
        item.date <= date &&
        date <= (item.end_date ?? item.date)
    );
  }

  function toggleDayFocus(date: string) {
    if (drawers.mapFocusDate === date) {
      drawers.mapFocusDate = null;
    } else {
      drawers.focusMapOnDate(date);
    }
  }

  const totalAccommodationsCount = computed(
    () => spotsStore.spots.filter((spot) => spot.category === 'Unterkunft').length
  );

  const accommodationPoints = computed(() =>
    filteredPoints.value.filter((point) => point.category === 'Unterkunft')
  );

  return {
    focusedExcursion,
    focusedSpot,
    focusedTrack,
    focusedTrackPoints,
    focusedExcursionTracks,
    focusedExcursionTracksWithPoints,
    focusedDateStations,
    points,
    spotScheduledDates,
    filteredPoints,
    vacationPoints,
    homePoints,
    visiblePoints,
    vacationDays,
    dayHasContent,
    toggleDayFocus,
    totalAccommodationsCount,
    accommodationPoints,
  };
}
