import { computed, ref, watch, toValue, type ComputedRef, type MaybeRefOrGetter } from 'vue';
import type { Excursion } from '../api/types';
import { useExcursionsStore } from '../stores/excursions';
import { useWeatherProviderStore } from '../stores/weatherProvider';
import type { ExcursionStation } from '../utils/excursionStations';
import {
  deduplicateRouteStations,
  isWeatherHomeStation,
  rankPrimaryWeatherStations,
  selectSummaryWeatherEntries,
} from '../utils/excursionWeatherTarget';
import {
  fetchMergedWeather,
  summarizeWeatherRange,
  type DailyWeather,
  type WeatherRangeSummary,
} from '../utils/weather';
import { formatDate as formatDateShared } from '../utils/dateFormat';

export interface UseExcursionWeatherOptions {
  excursion: MaybeRefOrGetter<Excursion>;
  resolvedStations: MaybeRefOrGetter<ExcursionStation[]>;
  spotTourFrequency?: MaybeRefOrGetter<ReadonlyMap<number, number> | undefined>;
}

export interface ExcursionWeatherLocation {
  lat: number;
  lng: number;
  label: string;
}

export interface ExcursionWeatherStation {
  key: string;
  label: string;
  lat: number;
  lng: number;
  category: string;
  isHome: boolean;
  day: DailyWeather | null;
  days: DailyWeather[];
  station: ExcursionStation;
}

export interface UseExcursionWeatherReturn {
  mappedStations: ComputedRef<ExcursionStation[]>;
  stationWeathers: ComputedRef<ExcursionWeatherStation[]>;
  primaryStationKey: ComputedRef<string | null>;
  weatherSummary: ComputedRef<WeatherRangeSummary | null>;
  statusDateLabel: ComputedRef<string>;
  primaryWeatherDay: ComputedRef<DailyWeather | null>;
  primaryWeatherDays: ComputedRef<DailyWeather[]>;
  primaryWeatherLocation: ComputedRef<ExcursionWeatherLocation | null>;
}

const COORD_KEY_PRECISION = 3;

function coordKeyFor(lat: number, lng: number): string {
  return `${lat.toFixed(COORD_KEY_PRECISION)},${lng.toFixed(COORD_KEY_PRECISION)}`;
}

export function useExcursionWeather(
  options: UseExcursionWeatherOptions
): UseExcursionWeatherReturn {
  const weatherProvider = useWeatherProviderStore();
  const excursionsStore = useExcursionsStore();

  const mappedStations = computed(() => {
    const stations = toValue(options.resolvedStations);
    return stations.filter((station) => station.lat != null && station.lng != null);
  });

  const effectiveSpotTourFrequency = computed(
    () => toValue(options.spotTourFrequency) ?? excursionsStore.spotTourFrequency
  );

  // Deduplizierte Koordinaten für den Fetch: verhindert unnötige Reloads bei Änderungen an
  // Titel, Kategorie oder done-Status und lädt jede eindeutige Koordinate genau einmal.
  const uniqueCoords = computed(() => {
    const seen = new Set<string>();
    const coords: Array<{ key: string; lat: number; lng: number }> = [];

    for (const station of mappedStations.value) {
      if (station.lat == null || station.lng == null) {
        continue;
      }

      const key = coordKeyFor(station.lat, station.lng);

      if (seen.has(key)) {
        continue;
      }

      seen.add(key);
      coords.push({ key, lat: station.lat, lng: station.lng });
    }

    return coords;
  });

  const uniqueCoordsKey = computed(() => uniqueCoords.value.map((coord) => coord.key).join('|'));

  const fetchedByCoord = ref<Map<string, DailyWeather[]>>(new Map());
  let activeRequestSeq = 0;

  watch(
    [
      () => toValue(options.excursion).date,
      () => toValue(options.excursion).trip_id,
      uniqueCoordsKey,
      () => weatherProvider.model,
    ],
    async ([date, tripId, _coordsKey, model]) => {
      const requestSeq = ++activeRequestSeq;
      const coords = uniqueCoords.value;

      fetchedByCoord.value = new Map();

      if (!date || !coords.length) {
        return;
      }

      const results = await Promise.allSettled(
        coords.map(async (coord) => {
          const days = await fetchMergedWeather(tripId, coord.lat, coord.lng, model);
          return { key: coord.key, days };
        })
      );

      if (requestSeq !== activeRequestSeq) {
        return;
      }

      const nextMap = new Map<string, DailyWeather[]>();

      for (const result of results) {
        if (result.status === 'fulfilled') {
          nextMap.set(result.value.key, result.value.days);
        }
      }

      fetchedByCoord.value = nextMap;
    },
    { immediate: true }
  );

  const uniqueMappedStations = computed(() => deduplicateRouteStations(mappedStations.value));

  const stationWeathers = computed<ExcursionWeatherStation[]>(() => {
    const excursion = toValue(options.excursion);
    const date = excursion.date;
    const entries: ExcursionWeatherStation[] = [];

    for (const station of uniqueMappedStations.value) {
      if (station.lat == null || station.lng == null) {
        continue;
      }

      const days = fetchedByCoord.value.get(coordKeyFor(station.lat, station.lng)) ?? [];
      const day = date ? (days.find((item) => item.date === date) ?? null) : null;

      entries.push({
        key: station.key,
        label: station.title || excursion.title || 'Reiseziel',
        lat: station.lat,
        lng: station.lng,
        category: station.category,
        isHome: isWeatherHomeStation(station),
        day,
        days,
        station,
      });
    }

    return entries;
  });

  const rankedPrimaryStations = computed(() =>
    rankPrimaryWeatherStations({
      excursion: toValue(options.excursion),
      mappedStations: mappedStations.value,
      spotTourFrequency: effectiveSpotTourFrequency.value,
    })
  );

  const primaryStation = computed<ExcursionWeatherStation | null>(() => {
    const entriesByKey = new Map(stationWeathers.value.map((entry) => [entry.key, entry]));

    for (const ranked of rankedPrimaryStations.value) {
      const candidate = entriesByKey.get(ranked.key);

      if (candidate?.day != null) {
        return candidate;
      }
    }

    for (const ranked of rankedPrimaryStations.value) {
      const candidate = entriesByKey.get(ranked.key);

      if (candidate && candidate.days.length > 0) {
        return candidate;
      }
    }

    return (
      stationWeathers.value.find((entry) => entry.day != null || entry.days.length > 0) ?? null
    );
  });

  const primaryStationKey = computed(() => primaryStation.value?.key ?? null);
  const primaryWeatherDay = computed(() => primaryStation.value?.day ?? null);
  const primaryWeatherDays = computed(() => primaryStation.value?.days ?? []);

  const primaryWeatherLocation = computed<ExcursionWeatherLocation | null>(() => {
    const primary = primaryStation.value;

    if (!primary) {
      return null;
    }

    return {
      lat: primary.lat,
      lng: primary.lng,
      label: primary.label,
    };
  });

  const weatherSummary = computed<WeatherRangeSummary | null>(() => {
    const excursion = toValue(options.excursion);
    const loadedEntries = stationWeathers.value.filter(
      (entry): entry is ExcursionWeatherStation & { day: DailyWeather } => entry.day != null
    );

    if (!loadedEntries.length) {
      return null;
    }

    const summaryEntries = selectSummaryWeatherEntries(loadedEntries, {
      role: excursion.role ?? null,
      primaryStationKey: primaryStationKey.value,
    });

    return summarizeWeatherRange(summaryEntries.map((entry) => entry.day));
  });

  const statusDateLabel = computed(() => {
    const excursion = toValue(options.excursion);
    return excursion.date ? formatDateShared(excursion.date, { includeYear: false }) : '';
  });

  return {
    mappedStations,
    stationWeathers,
    primaryStationKey,
    weatherSummary,
    statusDateLabel,
    primaryWeatherDay,
    primaryWeatherDays,
    primaryWeatherLocation,
  };
}
