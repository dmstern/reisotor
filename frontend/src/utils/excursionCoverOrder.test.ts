import { describe, it, expect } from 'vitest';
import type { ExcursionStation } from './excursionStations';
import { buildSpotTourFrequency, orderExcursionCoverStations } from './excursionCoverOrder';

function makeStation(
  overrides: Partial<ExcursionStation> & { id: number; title: string }
): ExcursionStation {
  const { id, title, ...rest } = overrides;
  return {
    key: `spot-${id}`,
    kind: 'spot',
    id,
    title,
    icon: '📍',
    tabler: { id: 'map-pin', emoji: '📍', outline: {} as ExcursionStation['tabler']['outline'] },
    color: '#008300',
    category: 'Ausflugsziel',
    imageUrl: null,
    lat: null,
    lng: null,
    mapsLink: null,
    ...rest,
  };
}

describe('excursionCoverOrder', () => {
  it('returns empty or single-station arrays unchanged', () => {
    expect(
      orderExcursionCoverStations({
        excursion: { title: 'Leer' },
        stations: [],
      })
    ).toEqual([]);

    const single = [makeStation({ id: 1, title: 'See' })];
    expect(
      orderExcursionCoverStations({
        excursion: { title: 'Zum See' },
        stations: single,
      }).map((station) => station.id)
    ).toEqual([1]);
  });

  it('deduplicates identical start and end station when no other stations exist', () => {
    const start = makeStation({ id: 1, title: 'Zuhausii' });
    const result = orderExcursionCoverStations({
      excursion: { title: 'Spaziergang' },
      stations: [start, start],
    });
    expect(result.map((station) => station.id)).toEqual([1]);
  });

  it('counts distinct excursions per spot in buildSpotTourFrequency', () => {
    const freq = buildSpotTourFrequency([
      { spot_ids: [10, 11, 10] },
      { spot_ids: [10, 12] },
      { spot_ids: [12, 13] },
    ]);
    expect(freq.get(10)).toBe(2);
    expect(freq.get(11)).toBe(1);
    expect(freq.get(12)).toBe(2);
    expect(freq.get(13)).toBe(1);
  });

  it('demotes trip-wide hub spots even without logistics category and with photo', () => {
    const hub = makeStation({
      id: 1,
      title: 'Zuhausii',
      category: 'Sonstiges',
      imageUrl: 'https://example.com/zuhausii.jpg',
    });
    const destination = makeStation({
      id: 2,
      title: 'Krumme Lanke Biesenthal',
      category: 'Natur',
      imageUrl: 'https://example.com/wald.jpg',
    });
    const intermediate = makeStation({
      id: 3,
      title: 'Zwischenstopp',
      category: 'Aussichtspunkt',
    });

    const freq = new Map<number, number>([
      [1, 4],
      [2, 1],
      [3, 1],
    ]);

    const result = orderExcursionCoverStations({
      excursion: { title: 'Waldausflug nach Barnim' },
      stations: [hub, intermediate, destination],
      spotTourFrequency: freq,
    });

    expect(result[0].id).toBe(2);
    expect(result[result.length - 1].id).toBe(1);
  });

  it('demotes logistics and home categories even when placed at the end', () => {
    const hotel = makeStation({ id: 1, title: 'Hotel Adler', category: 'Unterkunft' });
    const lake = makeStation({ id: 2, title: 'Blausee', category: 'Natur' });
    const parking = makeStation({ id: 3, title: 'Parkplatz Nord', category: 'Parkplatz' });
    const home = makeStation({ id: 4, title: 'Mein Zuhause', category: 'Sonstiges', isHome: true });

    const result = orderExcursionCoverStations({
      excursion: { title: 'Ausflug' },
      stations: [hotel, lake, parking, home],
    });

    expect(result[0].id).toBe(2);
  });

  it('matches tour title tokens (including umlauts and compounds) without overriding logistics', () => {
    const hotel = makeStation({
      id: 1,
      title: 'Hotel Köpenick',
      category: 'Unterkunft',
      imageUrl: 'https://example.com/hotel.jpg',
    });
    const destination = makeStation({
      id: 2,
      title: 'Teufelsseemoor Köpenick',
      category: 'Natur',
    });
    const coastalSpot = makeStation({
      id: 3,
      title: 'Steilküste',
      category: 'Aussichtspunkt',
    });

    const koepenickResult = orderExcursionCoverStations({
      excursion: { title: 'Köpenick' },
      stations: [hotel, destination],
    });
    expect(koepenickResult[0].id).toBe(2);

    const compoundResult = orderExcursionCoverStations({
      excursion: { title: 'Ausflug zur Küste' },
      stations: [hotel, coastalSpot, destination],
    });
    expect(compoundResult[0].id).toBe(3);
  });

  it('prefers the end station on point-to-point tours when scores otherwise tie', () => {
    const stopA = makeStation({ id: 1, title: 'Waldweg' });
    const stopB = makeStation({ id: 2, title: 'Lichtung' });
    const stopC = makeStation({ id: 3, title: 'Gipfelkreuz' });

    const result = orderExcursionCoverStations({
      excursion: { title: 'Tagestour' },
      stations: [stopA, stopB, stopC],
    });

    expect(result[0].id).toBe(3);
  });

  it('picks the farthest station on a roundtrip with coordinates and deduplicates start/end', () => {
    const start = makeStation({ id: 1, title: 'Start', lat: 52.5, lng: 13.4 });
    const near = makeStation({ id: 2, title: 'Nah', lat: 52.51, lng: 13.41 });
    const far = makeStation({ id: 3, title: 'Fernziel', lat: 52.7, lng: 13.6 });

    const result = orderExcursionCoverStations({
      excursion: { title: 'Rundtour' },
      stations: [start, near, far, start],
    });

    expect(result.map((station) => station.id)).toEqual([3, 2, 1]);
  });

  it('falls back to midpoint centrality on a roundtrip without coordinates', () => {
    const start = makeStation({ id: 1, title: 'Start' });
    const stop1 = makeStation({ id: 2, title: 'Erster Halt' });
    const mid = makeStation({ id: 3, title: 'Mittelpunkt' });
    const stop3 = makeStation({ id: 4, title: 'Rückweg' });

    const result = orderExcursionCoverStations({
      excursion: { title: 'Runde' },
      stations: [start, stop1, mid, stop3, start],
    });

    expect(result[0].id).toBe(3);
    expect(result).toHaveLength(4);
  });

  it('detects near-roundtrip within 250m when an intermediate stop is much farther', () => {
    const start = makeStation({ id: 1, title: 'Eingang Nord', lat: 52.5, lng: 13.4 });
    const farTarget = makeStation({ id: 2, title: 'Aussichtsturm', lat: 52.53, lng: 13.43 });
    const end = makeStation({ id: 3, title: 'Eingang Süd', lat: 52.5005, lng: 13.4005 });

    const result = orderExcursionCoverStations({
      excursion: { title: 'Spaziergang' },
      stations: [start, farTarget, end],
    });

    expect(result[0].id).toBe(2);
  });

  it('does not misclassify a short point-to-point walk under 250m as a roundtrip', () => {
    const start = makeStation({ id: 1, title: 'Brunnen', lat: 52.5, lng: 13.4 });
    const mid = makeStation({ id: 2, title: 'Marktplatz', lat: 52.5006, lng: 13.4 });
    const end = makeStation({ id: 3, title: 'Rathaus', lat: 52.5012, lng: 13.4 });

    const result = orderExcursionCoverStations({
      excursion: { title: 'Altstadtbummel' },
      stations: [start, mid, end],
    });

    expect(result[0].id).toBe(3);
  });

  it('uses photo as tie-breaker without overriding logistics or hub penalties', () => {
    const hubWithPhoto = makeStation({
      id: 1,
      title: 'Hotel',
      category: 'Unterkunft',
      imageUrl: 'https://example.com/hotel.jpg',
    });
    const spotWithoutPhoto = makeStation({
      id: 2,
      title: 'Aussicht',
      category: 'Aussichtspunkt',
      imageUrl: null,
    });
    const spotWithPhoto = makeStation({
      id: 3,
      title: 'Schloss',
      category: 'Sehenswürdigkeit',
      imageUrl: 'https://example.com/schloss.jpg',
    });

    const result = orderExcursionCoverStations({
      excursion: { title: 'Tour' },
      stations: [hubWithPhoto, spotWithoutPhoto, spotWithPhoto, hubWithPhoto],
    });

    expect(result[0].id).toBe(3);

    const logisticsVsNoPhoto = orderExcursionCoverStations({
      excursion: { title: 'Tour' },
      stations: [hubWithPhoto, spotWithoutPhoto],
    });

    expect(logisticsVsNoPhoto[0].id).toBe(2);
  });

  it('falls back to destination over start when all stations are logistics spots', () => {
    const hotel = makeStation({ id: 1, title: 'Hotel', category: 'Unterkunft' });
    const station = makeStation({ id: 2, title: 'Hauptbahnhof', category: 'Bahnhof' });

    const result = orderExcursionCoverStations({
      excursion: { title: 'Abreise' },
      stations: [hotel, station],
    });

    expect(result[0].id).toBe(2);
  });

  it('does not falsely match short station names as substrings inside longer tour title tokens', () => {
    const bar = makeStation({ id: 1, title: 'Bar', category: 'Bar' });
    const destination = makeStation({ id: 2, title: 'Waldsee', category: 'Natur' });

    const result = orderExcursionCoverStations({
      excursion: { title: 'Waldausflug nach Barnim' },
      stations: [bar, destination],
    });

    expect(result[0].id).toBe(2);
  });

  it('demotes isHome spots consistently below vacation Unterkunft spots on arrival and departure legs', () => {
    const home = makeStation({
      id: 1,
      title: 'Daheim',
      category: 'Sonstiges',
      isHome: true,
      imageUrl: 'https://example.com/home.jpg',
    });
    const hotel = makeStation({
      id: 2,
      title: 'Berghotel',
      category: 'Unterkunft',
      isHome: false,
      imageUrl: null,
    });

    const arrival = orderExcursionCoverStations({
      excursion: { title: 'Anreise' },
      stations: [home, hotel],
    });
    expect(arrival[0].id).toBe(2);

    const departure = orderExcursionCoverStations({
      excursion: { title: 'Abreise' },
      stations: [hotel, home],
    });
    expect(departure[0].id).toBe(2);
  });
});
