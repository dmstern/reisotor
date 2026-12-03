import type { Excursion, IdeaRole } from '../api/types';
import type { ExcursionStation } from './excursionStations';
import { orderExcursionDestinationStations } from './excursionCoverOrder';
import { isHomeCategory, isLogisticsSpotCategory } from './spotCategory';

export interface RankPrimaryWeatherStationsOptions {
  excursion: Pick<Excursion, 'title' | 'role'>;
  mappedStations: ReadonlyArray<ExcursionStation>;
  spotTourFrequency?: ReadonlyMap<number, number>;
}

export interface SelectSummaryWeatherEntriesOptions {
  role: IdeaRole | null;
  primaryStationKey: string | null;
}

/**
 * Prüft, ob eine Station ein Heimatort ist (per Flag oder Kategorie).
 */
export function isWeatherHomeStation(station: ExcursionStation): boolean {
  return Boolean(station.isHome) || isHomeCategory(station.category);
}

/**
 * Prüft, ob eine Station ein reiner Logistik-, Transit- oder Übernachtungsort ist
 * (Heimatort, Unterkunft, Bahnhof, Flughafen, Parkplatz, Reise-Etappenende).
 */
export function isWeatherLogisticsStation(station: ExcursionStation): boolean {
  return (
    isWeatherHomeStation(station) ||
    isLogisticsSpotCategory(station.category) ||
    station.kind === 'travel-from' ||
    station.kind === 'travel-to'
  );
}

/**
 * Dedupliziert Stationen anhand ihres `key` unter Beibehaltung der ersten Position
 * in der Tour-Reihenfolge (z. B. Start = Ende bei Rundtouren).
 */
export function deduplicateRouteStations(
  stations: ReadonlyArray<ExcursionStation>
): ExcursionStation[] {
  const seen = new Set<string>();
  const unique: ExcursionStation[] = [];

  for (const station of stations) {
    if (seen.has(station.key)) {
      continue;
    }

    seen.add(station.key);
    unique.push(station);
  }

  return unique;
}

/**
 * Bestimmt die Prioritätsreihenfolge der kartierten Stationen für den primären Wetter-Ort.
 * Erwartet bewusst die NICHT-deduplizierten `mappedStations`, damit Rundtouren (Start = Ende)
 * zuverlässig erkannt werden können.
 */
export function rankPrimaryWeatherStations(
  options: RankPrimaryWeatherStationsOptions
): ExcursionStation[] {
  const { excursion, mappedStations, spotTourFrequency } = options;

  if (mappedStations.length <= 1) {
    return [...mappedStations];
  }

  if (excursion.role != null) {
    const seen = new Set<string>();
    const reversedUnique: ExcursionStation[] = [];

    for (let i = mappedStations.length - 1; i >= 0; i--) {
      const station = mappedStations[i];

      if (seen.has(station.key)) {
        continue;
      }

      seen.add(station.key);
      reversedUnique.push(station);
    }

    return reversedUnique;
  }

  return orderExcursionDestinationStations({
    excursion,
    stations: mappedStations,
    spotTourFrequency,
  });
}

/**
 * Wählt die für die Header-Wetterzusammenfassung maßgeblichen Stationen aus:
 * 1. Alle Nicht-Logistik-Stationen (echte Ausflugsziele)
 * 2. Bei reinen Reise-Touren (`role != null`) ohne Ausflugsziele: nur der primäre Ziel-Ort
 * 3. Alle Nicht-Heimat-Stationen
 * 4. Fallback: alle übergebenen Stationen
 */
export function selectSummaryWeatherEntries<T extends { station: ExcursionStation }>(
  entries: ReadonlyArray<T>,
  options: SelectSummaryWeatherEntriesOptions
): T[] {
  if (!entries.length) {
    return [];
  }

  const nonLogistics = entries.filter((entry) => !isWeatherLogisticsStation(entry.station));

  if (nonLogistics.length > 0) {
    return nonLogistics;
  }

  if (options.role != null && options.primaryStationKey != null) {
    const primaryEntry = entries.find((entry) => entry.station.key === options.primaryStationKey);

    if (primaryEntry) {
      return [primaryEntry];
    }
  }

  const nonHome = entries.filter((entry) => !isWeatherHomeStation(entry.station));

  if (nonHome.length > 0) {
    return nonHome;
  }

  return [...entries];
}
