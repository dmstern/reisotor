// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { computed, nextTick, ref } from 'vue';
import { useExcursionWeather } from './useExcursionWeather';
import * as weatherUtils from '../utils/weather';
import type { Excursion } from '../api/types';
import type { ExcursionStation } from '../utils/excursionStations';

function createMockExcursion(partial: Partial<Excursion>): Excursion {
  return {
    id: 1,
    trip_id: 10,
    title: 'Tour A',
    date: '2026-07-20',
    spot_ids: [1],
    role: null,
    ...partial,
  } as unknown as Excursion;
}

function createMockStation(partial: Partial<ExcursionStation>): ExcursionStation {
  const id = partial.id ?? 1;
  return {
    key: `spot-${id}`,
    kind: 'spot',
    id,
    title: `Station ${id}`,
    category: 'Ausflugsziel',
    lat: 48.208,
    lng: 16.373,
    isHome: false,
    ...partial,
  } as unknown as ExcursionStation;
}

describe('useExcursionWeather', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.restoreAllMocks();
  });

  it('formatiert statusDateLabel korrekt', () => {
    const excursion = ref(createMockExcursion({ date: '2026-07-20' }));
    const resolvedStations = ref<ExcursionStation[]>([]);

    const { statusDateLabel } = useExcursionWeather({
      excursion,
      resolvedStations,
    });

    expect(statusDateLabel.value).toBe('20.07');
  });

  it('gibt leeren Datums-String zurück wenn kein Datum vorhanden', () => {
    const excursion = ref(createMockExcursion({ date: null }));
    const resolvedStations = ref<ExcursionStation[]>([]);

    const { statusDateLabel } = useExcursionWeather({
      excursion,
      resolvedStations,
    });

    expect(statusDateLabel.value).toBe('');
  });

  it('lädt Wetter für alle kartierten Stationen und wählt bei Einweg-Tour das Ziel als primären Ort', async () => {
    vi.spyOn(weatherUtils, 'fetchMergedWeather').mockImplementation(async (_tripId, lat) => {
      const tempMax = lat > 48.25 ? 30 : 25;
      return [
        {
          date: '2026-07-20',
          weatherCode: 0,
          tempMax,
          tempMin: 18,
          precipitationProbability: 0,
        },
      ];
    });

    const excursion = ref(createMockExcursion({ date: '2026-07-20' }));
    const resolvedStations = ref<ExcursionStation[]>(
      [1, 2, 3].map((id) =>
        createMockStation({
          id,
          lat: id === 3 ? null : id === 2 ? 48.3 : 48.208,
          lng: id === 3 ? null : id === 2 ? 16.4 : 16.373,
        })
      )
    );

    const {
      mappedStations,
      stationWeathers,
      primaryStationKey,
      weatherSummary,
      primaryWeatherDay,
      primaryWeatherDays,
      primaryWeatherLocation,
    } = useExcursionWeather({
      excursion,
      resolvedStations,
    });

    expect(mappedStations.value).toHaveLength(2);

    await vi.waitFor(() => {
      expect(weatherSummary.value).not.toBeNull();
    });

    expect(weatherSummary.value?.weatherCode).toBe(0);
    expect(weatherSummary.value?.tempLabel).toBe('25°–30°');
    expect(stationWeathers.value).toHaveLength(2);
    expect(primaryStationKey.value).toBe('spot-2');
    expect(primaryWeatherDay.value?.date).toBe('2026-07-20');
    expect(primaryWeatherDays.value).toHaveLength(1);
    expect(primaryWeatherLocation.value).toEqual({
      lat: 48.3,
      lng: 16.4,
      label: 'Station 2',
    });
  });

  it('wählt bei Rundtour ab Unterkunft den Ziel-Spot, dedupliziert stationWeathers und schließt Unterkunft im Header aus', async () => {
    vi.spyOn(weatherUtils, 'fetchMergedWeather').mockImplementation(async (_tripId, lat) => {
      const tempMax = lat > 47.1 ? 16 : 26;
      return [
        {
          date: '2026-07-20',
          weatherCode: lat > 47.1 ? 3 : 0,
          tempMax,
          tempMin: 10,
          precipitationProbability: 10,
        },
      ];
    });

    const hotel = createMockStation({
      id: 1,
      title: 'Hotel Tal',
      category: 'Unterkunft',
      lat: 47.0,
      lng: 11.0,
    });
    const peak = createMockStation({
      id: 2,
      title: 'Berggipfel',
      category: 'Aussichtspunkt',
      lat: 47.2,
      lng: 11.2,
    });

    const excursion = ref(
      createMockExcursion({ title: 'Tour zum Berggipfel', date: '2026-07-20', spot_ids: [1, 2, 1] })
    );
    const resolvedStations = ref<ExcursionStation[]>([hotel, peak, hotel]);

    const { stationWeathers, primaryStationKey, primaryWeatherLocation, weatherSummary } =
      useExcursionWeather({
        excursion,
        resolvedStations,
      });

    await vi.waitFor(() => {
      expect(weatherSummary.value).not.toBeNull();
    });

    expect(stationWeathers.value.map((station) => station.key)).toEqual(['spot-1', 'spot-2']);
    expect(primaryStationKey.value).toBe('spot-2');
    expect(primaryWeatherLocation.value?.label).toBe('Berggipfel');
    expect(weatherSummary.value?.tempLabel).toBe('16°');
    expect(weatherSummary.value?.weatherCode).toBe(3);
  });

  it('wählt bei Reise-Touren (role) das Ziel für Header-Summary und Primär-Ort', async () => {
    vi.spyOn(weatherUtils, 'fetchMergedWeather').mockImplementation(async (_tripId, lat) => {
      const tempMax = lat > 50 ? 15 : 29;
      return [
        {
          date: '2026-07-20',
          weatherCode: lat > 50 ? 61 : 0,
          tempMax,
          tempMin: 12,
          precipitationProbability: 0,
        },
      ];
    });

    const home = createMockStation({
      id: 1,
      title: 'Zuhause',
      category: 'Zuhause',
      isHome: true,
      lat: 52.5,
      lng: 13.4,
    });
    const airport = createMockStation({
      id: 2,
      title: 'Flughafen',
      category: 'Flughafen',
      lat: 52.3,
      lng: 13.5,
    });
    const hotel = createMockStation({
      id: 3,
      title: 'Strandhotel',
      category: 'Unterkunft',
      lat: 38.7,
      lng: -9.1,
    });

    const excursion = ref(
      createMockExcursion({ title: 'Anreise', date: '2026-07-20', role: 'arrival' })
    );
    const resolvedStations = ref<ExcursionStation[]>([home, airport, hotel]);

    const { primaryStationKey, primaryWeatherLocation, weatherSummary } = useExcursionWeather({
      excursion,
      resolvedStations,
    });

    await vi.waitFor(() => {
      expect(weatherSummary.value).not.toBeNull();
    });

    expect(primaryStationKey.value).toBe('spot-3');
    expect(primaryWeatherLocation.value?.label).toBe('Strandhotel');
    expect(weatherSummary.value?.tempLabel).toBe('29°');
    expect(weatherSummary.value?.weatherCode).toBe(0);
  });

  it('lädt übrige Stationen weiter, wenn eine Koordinate fehlschlägt', async () => {
    vi.spyOn(weatherUtils, 'fetchMergedWeather').mockImplementation(async (_tripId, lat) => {
      if (lat > 48.25) {
        throw new Error('Network error');
      }

      return [
        {
          date: '2026-07-20',
          weatherCode: 1,
          tempMax: 22,
          tempMin: 14,
          precipitationProbability: 10,
        },
      ];
    });

    const excursion = ref(createMockExcursion({ date: '2026-07-20' }));
    const resolvedStations = ref<ExcursionStation[]>([
      createMockStation({ id: 1, title: 'Ort A', lat: 48.1, lng: 16.2 }),
      createMockStation({ id: 2, title: 'Ort B', lat: 48.3, lng: 16.4 }),
    ]);

    const { stationWeathers, primaryStationKey, weatherSummary } = useExcursionWeather({
      excursion,
      resolvedStations,
    });

    await vi.waitFor(() => {
      expect(weatherSummary.value).not.toBeNull();
    });

    expect(stationWeathers.value).toHaveLength(2);
    expect(primaryStationKey.value).toBe('spot-1');
    expect(weatherSummary.value?.tempLabel).toBe('22°');
  });

  it('lädt das Wetter nicht neu, wenn sich nur done oder die Array-Referenz der Stationen ändert', async () => {
    const fetchSpy = vi.spyOn(weatherUtils, 'fetchMergedWeather').mockResolvedValue([
      {
        date: '2026-07-20',
        weatherCode: 0,
        tempMax: 24,
        tempMin: 16,
        precipitationProbability: 0,
      },
    ]);

    const excursion = ref(createMockExcursion({ date: '2026-07-20', done: 0 }));
    const resolvedStations = computed(() =>
      excursion.value.spot_ids.map((id) => createMockStation({ id }))
    );

    const { weatherSummary } = useExcursionWeather({
      excursion,
      resolvedStations,
    });

    await vi.waitFor(() => {
      expect(weatherSummary.value).not.toBeNull();
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    excursion.value = { ...excursion.value, done: 1 } as unknown as Excursion;
    await nextTick();

    expect(weatherSummary.value?.tempLabel).toBe('24°');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});
