import { describe, it, expect } from 'vitest';
import { IconMapPin } from '@tabler/icons-vue';
import type { ExcursionStation } from './excursionStations';
import {
  deduplicateRouteStations,
  isWeatherHomeStation,
  isWeatherLogisticsStation,
  rankPrimaryWeatherStations,
  selectSummaryWeatherEntries,
} from './excursionWeatherTarget';

function createStation(partial: Partial<ExcursionStation>): ExcursionStation {
  return {
    key: `spot-${partial.id ?? 1}`,
    kind: 'spot',
    id: partial.id ?? 1,
    title: 'Spot',
    icon: '📍',
    tabler: { id: 'map-pin', emoji: '📍', outline: IconMapPin },
    color: '#2a78d6',
    category: 'Ausflugsziel',
    imageUrl: null,
    lat: 47.0,
    lng: 11.0,
    mapsLink: null,
    ...partial,
  };
}

describe('excursionWeatherTarget', () => {
  it('erkennt Heimat- und Logistik-Stationen korrekt', () => {
    const home = createStation({ id: 1, title: 'Daheim', category: 'Restaurant', isHome: true });
    const hotel = createStation({ id: 2, title: 'Hotel Sonne', category: 'Unterkunft' });
    const airport = createStation({ id: 3, title: 'Airport', category: 'Flughafen' });
    const summit = createStation({ id: 4, title: 'Gipfel', category: 'Aussichtspunkt' });

    expect(isWeatherHomeStation(home)).toBe(true);
    expect(isWeatherHomeStation(hotel)).toBe(false);
    expect(isWeatherLogisticsStation(home)).toBe(true);
    expect(isWeatherLogisticsStation(hotel)).toBe(true);
    expect(isWeatherLogisticsStation(airport)).toBe(true);
    expect(isWeatherLogisticsStation(summit)).toBe(false);
  });

  it('dedupliziert Rundtour-Stationen in Routenreihenfolge ab erstem Auftreten', () => {
    const hotel = createStation({ id: 1, title: 'Hotel', category: 'Unterkunft' });
    const peak = createStation({ id: 2, title: 'Gipfel', category: 'Aussichtspunkt' });
    const lake = createStation({ id: 3, title: 'Bergsee', category: 'Natur' });

    const deduped = deduplicateRouteStations([hotel, peak, lake, hotel]);

    expect(deduped.map((station) => station.key)).toEqual(['spot-1', 'spot-2', 'spot-3']);
  });

  it('wählt bei einer Rundtour ab Unterkunft den Ziel-Spot (nicht Unterkunft) und ignoriert Foto-Bonus', () => {
    const hotelWithPhoto = createStation({
      id: 1,
      title: 'Hotel Basis',
      category: 'Unterkunft',
      imageUrl: 'https://example.com/hotel.jpg',
      lat: 47.0,
      lng: 11.0,
    });
    const midpoint = createStation({
      id: 2,
      title: 'Zwischenstopp',
      category: 'Café',
      lat: 47.05,
      lng: 11.05,
    });
    const waterfallNoPhoto = createStation({
      id: 3,
      title: 'Großer Wasserfall',
      category: 'Natur',
      imageUrl: null,
      lat: 47.15,
      lng: 11.15,
    });

    const ranked = rankPrimaryWeatherStations({
      excursion: { title: 'Ausflug zum Wasserfall', role: null },
      mappedStations: [hotelWithPhoto, midpoint, waterfallNoPhoto, hotelWithPhoto],
    });

    expect(ranked[0].key).toBe('spot-3');
    expect(ranked[ranked.length - 1].key).toBe('spot-1');
  });

  it('berücksichtigt Hub-Häufigkeit bei der Ziel-Bestimmung', () => {
    const hotel = createStation({ id: 1, title: 'Hotel', category: 'Unterkunft' });
    const frequentSpot = createStation({
      id: 2,
      title: 'Zentralplatz',
      category: 'Sehenswürdigkeit',
      lat: 47.05,
      lng: 11.05,
    });
    const targetSpot = createStation({
      id: 3,
      title: 'Aussichtsturm',
      category: 'Aussichtspunkt',
      lat: 47.1,
      lng: 11.1,
    });

    const ranked = rankPrimaryWeatherStations({
      excursion: { title: 'Tagestour', role: null },
      mappedStations: [hotel, frequentSpot, targetSpot],
      spotTourFrequency: new Map([
        [1, 4],
        [2, 3],
        [3, 1],
      ]),
    });

    expect(ranked[0].key).toBe('spot-3');
  });

  it('wählt bei Reise-Touren (role) die letzte kartierte Station als primäres Ziel', () => {
    const home = createStation({ id: 1, title: 'Zuhause', category: 'Zuhause', isHome: true });
    const airport = createStation({ id: 2, title: 'Flughafen', category: 'Flughafen' });
    const hotel = createStation({ id: 3, title: 'Hotel Ziel', category: 'Unterkunft' });

    const arrivalRanked = rankPrimaryWeatherStations({
      excursion: { title: 'Anreise', role: 'arrival' },
      mappedStations: [home, airport, hotel],
    });
    expect(arrivalRanked.map((station) => station.key)).toEqual(['spot-3', 'spot-2', 'spot-1']);

    const departureRanked = rankPrimaryWeatherStations({
      excursion: { title: 'Abreise', role: 'departure' },
      mappedStations: [hotel, airport, home],
    });
    expect(departureRanked.map((station) => station.key)).toEqual(['spot-1', 'spot-2', 'spot-3']);
  });

  it('filtert Header-Summary auf Nicht-Logistik-Stationen, bei reinen Reise-Touren auf das Ziel', () => {
    const home = createStation({ id: 1, title: 'Zuhause', category: 'Zuhause', isHome: true });
    const hotel = createStation({ id: 2, title: 'Hotel', category: 'Unterkunft' });
    const peak = createStation({ id: 3, title: 'Gipfel', category: 'Aussichtspunkt' });
    const lake = createStation({ id: 4, title: 'See', category: 'Strand' });

    const regularSummary = selectSummaryWeatherEntries(
      [hotel, peak, lake].map((station) => ({ station })),
      { role: null, primaryStationKey: 'spot-3' }
    );
    expect(regularSummary.map((entry) => entry.station.key)).toEqual(['spot-3', 'spot-4']);

    const pureTravelSummary = selectSummaryWeatherEntries(
      [home, hotel].map((station) => ({ station })),
      { role: 'arrival', primaryStationKey: 'spot-2' }
    );
    expect(pureTravelSummary.map((entry) => entry.station.key)).toEqual(['spot-2']);

    const travelWithSightseeing = selectSummaryWeatherEntries(
      [home, peak, hotel].map((station) => ({ station })),
      { role: 'onward', primaryStationKey: 'spot-2' }
    );
    expect(travelWithSightseeing.map((entry) => entry.station.key)).toEqual(['spot-3']);

    const logisticsOnlyNonTravel = selectSummaryWeatherEntries(
      [home, hotel].map((station) => ({ station })),
      { role: null, primaryStationKey: 'spot-2' }
    );
    expect(logisticsOnlyNonTravel.map((entry) => entry.station.key)).toEqual(['spot-2']);

    const homeOnlyFallback = selectSummaryWeatherEntries([{ station: home }], {
      role: null,
      primaryStationKey: 'spot-1',
    });
    expect(homeOnlyFallback.map((entry) => entry.station.key)).toEqual(['spot-1']);
  });
});
