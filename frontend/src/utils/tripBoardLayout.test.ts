import { describe, expect, it } from 'vitest';
import type {
  Attachment,
  DiaryEntry,
  Excursion,
  Note,
  ScheduleItem,
  Spot,
  TripPhoto,
} from '../api/types';
import {
  BOARD_CLUSTER_MAX_ITEMS,
  computeBoardLayout,
  computeDayNumber,
  curvedRouteBetween,
  deterministicItemTransform,
  formatDayStamp,
  hashString,
  normalizeBoardItems,
  plainTextOf,
  type BoardItem,
} from './tripBoardLayout';

function spot(overrides: Partial<Spot> & { id: number }): Spot {
  return {
    trip_id: 1,
    title: `Spot ${overrides.id}`,
    image_url: null,
    category: 'Ausflugsziel',
    note: null,
    note_format: 'html',
    maps_link: null,
    lat: null,
    lng: null,
    created_by: 1,
    is_home: 0,
    address: null,
    start_date: null,
    end_date: null,
    checkin: null,
    checkout: null,
    contact: null,
    amount: null,
    paid_by_user_id: null,
    budget_expense_id: null,
    done: 0,
    guest_visible: 0,
    ...overrides,
  };
}

function excursion(overrides: Partial<Excursion> & { id: number }): Excursion {
  return {
    trip_id: 1,
    title: `Tour ${overrides.id}`,
    image_url: null,
    note: null,
    note_format: 'html',
    date: null,
    created_by: 1,
    spot_ids: [],
    done: 0,
    role: null,
    transport_type: null,
    departure_time: null,
    arrival_time: null,
    checkin_info: null,
    amount: null,
    paid_by_user_id: null,
    luggage: null,
    seat: null,
    ticket_link: null,
    budget_expense_id: null,
    guest_visible: 0,
    ...overrides,
  };
}

function diary(overrides: Partial<DiaryEntry> & { id: number }): DiaryEntry {
  return {
    trip_id: 1,
    author_id: 1,
    title: `Tag ${overrides.id}`,
    content: '<p>Inhalt</p>',
    content_format: 'html',
    images: [],
    date: '2026-05-14',
    created_at: '2026-05-14T10:00:00.000Z',
    updated_at: null,
    excursion_ids: [],
    spot_ids: [],
    editor_ids: [],
    is_draft: 0,
    guest_visible: 0,
    ...overrides,
  };
}

function schedule(overrides: Partial<ScheduleItem> & { id: number }): ScheduleItem {
  return {
    trip_id: 1,
    date: '2026-05-14',
    end_date: null,
    time: null,
    end_time: null,
    title: `Termin ${overrides.id}`,
    note: null,
    location: null,
    maps_link: null,
    lat: null,
    lng: null,
    category: 'other',
    spot_id: null,
    idea_id: null,
    ...overrides,
  };
}

function note(overrides: Partial<Note> & { id: number }): Note {
  return {
    trip_id: 1,
    title: `Notiz ${overrides.id}`,
    content: '<p>Merken</p>',
    content_format: 'html',
    created_by: 1,
    created_at: '2026-05-14T10:00:00.000Z',
    updated_at: null,
    is_draft: 0,
    tags: [],
    ...overrides,
  };
}

function photo(overrides: Partial<TripPhoto> & { id: number }): TripPhoto {
  return {
    trip_id: 1,
    filename: `photo-${overrides.id}.jpg`,
    thumb_filename: null,
    original_name: `photo-${overrides.id}.jpg`,
    mime_type: 'image/jpeg',
    size_bytes: 1000,
    sha256: null,
    original_sha256: null,
    width: null,
    height: null,
    caption: null,
    taken_at: null,
    taken_at_manual: 0,
    lat: null,
    lng: null,
    altitude: null,
    location_name: null,
    location_resolved_at: null,
    source_type: 'album',
    guest_visible: 0,
    uploaded_by: 1,
    created_at: '2026-05-14T10:00:00.000Z',
    updated_at: null,
    deleted_at: null,
    url: `/api/uploads/photo-${overrides.id}.jpg`,
    thumb_url: `/api/uploads/thumb-${overrides.id}.jpg`,
    has_thumb: true,
    downloaded: false,
    downloaded_at: null,
    like_count: 0,
    liked: false,
    comment_count: 0,
    links: [],
    effective_date: '2026-05-14',
    effective_timestamp: '2026-05-14T10:00:00.000Z',
    date_source: 'manual',
    ...overrides,
  };
}

function attachment(overrides: Partial<Attachment> & { id: number }): Attachment {
  return {
    trip_id: 1,
    domain: 'spots',
    entity_id: 1,
    filename: `att-${overrides.id}.jpg`,
    original_name: `att-${overrides.id}.jpg`,
    mime_type: 'image/jpeg',
    size_bytes: 100,
    uploaded_by: 1,
    created_at: '2026-05-14T10:00:00.000Z',
    url: `/api/uploads/att-${overrides.id}.jpg`,
    ...overrides,
  };
}

describe('tripBoardLayout basics', () => {
  it('hashes deterministically without Math.random and produces stable transforms', () => {
    expect(hashString('abc')).toBe(hashString('abc'));
    expect(hashString('abc')).not.toBe(hashString('abd'));
    expect(deterministicItemTransform('spot:1')).toEqual(deterministicItemTransform('spot:1'));
    const rotation = deterministicItemTransform('spot:2').rotation;
    expect(rotation).toBeGreaterThanOrEqual(-4.5);
    expect(rotation).toBeLessThanOrEqual(4.5);
  });

  it('computes day numbers and German day stamps from the trip start', () => {
    expect(computeDayNumber('2026-05-14', '2026-05-12')).toBe(3);
    expect(computeDayNumber('2026-05-11', '2026-05-12')).toBeNull();
    expect(computeDayNumber(null, '2026-05-12')).toBeNull();
    expect(formatDayStamp('2026-05-14', 3)).toBe('Tag 3 · 14. Mai');
    expect(formatDayStamp('2026-05-14', null)).toBe('14. Mai');
  });

  it('converts simple HTML to compact plain text', () => {
    expect(plainTextOf('<p>Hallo <strong>Welt</strong></p><p>Zeile 2 &amp; mehr</p>')).toBe(
      'Hallo Welt Zeile 2 & mehr'
    );
  });

  it('builds deterministic curved fallback routes between two coordinates', () => {
    const routeA = curvedRouteBetween([47.1, 11.2], [47.3, 11.5], 'route:1');
    const routeB = curvedRouteBetween([47.1, 11.2], [47.3, 11.5], 'route:1');
    expect(routeA).toEqual(routeB);
    expect(routeA.length).toBeGreaterThan(2);
    expect(routeA[0]).toEqual([47.1, 11.2]);
    expect(routeA[routeA.length - 1]).toEqual([47.3, 11.5]);
  });
});

describe('normalizeBoardItems', () => {
  const baseInput = {
    tripId: 1,
    isGuest: false,
    spots: [
      spot({
        id: 1,
        title: 'Basislager',
        category: 'Unterkunft',
        lat: 47.1,
        lng: 11.2,
        note: '<p>Zuhause auf Zeit</p>',
        start_date: '2026-05-12',
        guest_visible: 1,
      }),
      spot({ id: 2, title: 'Geheim', lat: 47.2, lng: 11.3, guest_visible: 0 }),
    ],
    excursions: [
      excursion({
        id: 10,
        title: 'Gipfeltour',
        date: '2026-05-14',
        spot_ids: [1, 2],
        guest_visible: 1,
        legs: [{ id: 5, position: 0, from_spot_id: 1, to_spot_id: 2 }],
      }),
    ],
    diaryEntries: [
      diary({
        id: 20,
        title: 'Bergtag',
        spot_ids: [1],
        images: [
          { url: '/api/uploads/diary-a.jpg', guest_visible: false },
          { url: '/api/uploads/diary-b.jpg', guest_visible: true },
        ],
        guest_visible: 1,
      }),
      diary({ id: 21, title: 'Entwurf', is_draft: 1, guest_visible: 1 }),
    ],
    scheduleItems: [
      schedule({
        id: 30,
        title: 'Frühstück',
        date: '2026-05-14',
        spot_id: 1,
        note: '<p>8 Uhr</p>',
      }),
    ],
    notes: [note({ id: 40, content: '<p>Puffer</p><p>einplanen</p>' })],
    photos: [
      photo({
        id: 50,
        caption: 'Gipfelblick',
        guest_visible: 0,
        effective_date: '2026-05-14',
        links: [{ domain: 'spots', entity_id: 1 } as TripPhoto['links'][number]],
      }),
      photo({
        id: 51,
        caption: 'Doppelt',
        url: '/api/uploads/diary-b.jpg',
        guest_visible: 1,
      }),
    ],
    attachments: [
      attachment({ id: 60, domain: 'spots', entity_id: 1, url: '/api/uploads/att-60.jpg' }),
      attachment({ id: 61, domain: 'excursion_legs', entity_id: 5, url: '/api/uploads/leg.jpg' }),
      attachment({
        id: 62,
        domain: 'budget',
        entity_id: 1,
        url: '/api/uploads/budget.jpg',
      }),
    ],
  };

  it('normalizes all sources, detects accommodation, links and dedupes images', () => {
    const items = normalizeBoardItems({ ...baseInput, isGuest: false });
    const ids = items.map((item) => item.id);
    expect(ids).toContain('spot:1');
    expect(ids).toContain('spot:2');
    expect(ids).toContain('excursion:10');
    expect(ids).toContain('diary:20');
    expect(ids).toContain('diary:21');
    expect(ids).toContain('schedule:30');
    expect(ids).toContain('note:40');
    expect(ids).toContain('photo-album:50');
    expect(ids).toContain('photo-diary:20:0');
    // Album-Foto hat Vorrang vor demselben Bild im Tagebuch (Deduplizierung über URL).
    expect(ids).not.toContain('photo-diary:20:1');
    expect(ids).toContain('photo-album:51');
    expect(ids).toContain('photo-attachment:60');
    expect(ids).toContain('photo-attachment:61');
    expect(ids).not.toContain('photo-attachment:62');

    const accommodation = items.find((item) => item.id === 'spot:1')!;
    expect(accommodation.isAccommodation).toBe(true);
    expect(accommodation.text).toBe('Zuhause auf Zeit');
    const tour = items.find((item) => item.id === 'excursion:10')!;
    expect(tour.linkIds).toEqual(['spot:1', 'spot:2']);
    expect(tour.routeSpotIds).toEqual([1, 2]);
    const scheduleItem = items.find((item) => item.id === 'schedule:30')!;
    expect(scheduleItem.linkIds).toEqual(['spot:1']);
    expect(scheduleItem.date).toBe('2026-05-14');
    const albumPhoto = items.find((item) => item.id === 'photo-album:50')!;
    expect(albumPhoto.linkIds).toEqual(['spot:1']);
    expect(albumPhoto.title).toBe('Gipfelblick');
  });

  it('respects guest visibility and hides member-only domains', () => {
    const items = normalizeBoardItems({ ...baseInput, isGuest: true });
    const ids = items.map((item) => item.id);
    expect(ids).toContain('spot:1');
    expect(ids).not.toContain('spot:2');
    expect(ids).toContain('excursion:10');
    expect(ids).toContain('diary:20');
    expect(ids).not.toContain('diary:21');
    expect(ids).not.toContain('photo-diary:20:1');
    expect(ids).not.toContain('photo-diary:20:0');
    expect(ids).not.toContain('schedule:30');
    expect(ids).not.toContain('note:40');
    expect(ids).not.toContain('photo-album:50');
    expect(ids).toContain('photo-album:51');
    expect(ids).toContain('photo-attachment:60');
    expect(ids).toContain('photo-attachment:61'); // Leg gehört zu einem für Gäste sichtbaren Ausflug
  });

  it('docks items by links, day anchors, day rail and pile', () => {
    const input = {
      tripId: 1,
      isGuest: false,
      spots: [
        spot({
          id: 1,
          title: 'Basislager',
          category: 'Unterkunft',
          lat: 47.1,
          lng: 11.2,
          start_date: '2026-05-12',
        }),
        spot({ id: 2, title: 'See', lat: 47.2, lng: 11.3, start_date: '2026-05-13' }),
        spot({ id: 3, title: 'Ohne Koordinaten' }),
      ],
      excursions: [
        excursion({
          id: 10,
          title: 'Seetour',
          date: '2026-05-13',
          spot_ids: [2, 1],
        }),
      ],
      diaryEntries: [diary({ id: 20, spot_ids: [1] }), diary({ id: 21, date: '2026-06-01' })],
      scheduleItems: [schedule({ id: 30, spot_id: null, date: '2026-05-13' })],
      notes: [
        note({ id: 40, created_at: '' }),
        note({ id: 41, created_at: '2026-05-13T12:00:00.000Z' }),
      ],
      photos: [
        photo({ id: 50, links: [{ domain: 'spots', entity_id: 2 } as TripPhoto['links'][number]] }),
        photo({
          id: 51,
          lat: 47.5,
          lng: 11.5,
          links: [],
        }),
      ],
      attachments: [] as Attachment[],
    };
    const items = normalizeBoardItems(input);
    const layout = computeBoardLayout(items, {
      tripStartDate: '2026-05-12',
    });

    expect(layout.hasGeo).toBe(true);
    // 3 Spot-Anker (1,2,51) + 2 eigene Anker? 51 ist Foto mit Koordinaten => eigener Anker
    expect(layout.anchors.map((anchor) => anchor.key)).toContain('spot:1');
    expect(layout.anchors.map((anchor) => anchor.key)).toContain('spot:2');
    expect(layout.anchors.map((anchor) => anchor.key)).toContain('item:photo-album:51');

    const anchorOne = layout.clusters.find((cluster) => cluster.anchorKey === 'spot:1')!;
    expect(anchorOne.items.map((item) => item.id)).toContain('diary:20');
    const anchorTwo = layout.clusters.find((cluster) => cluster.anchorKey === 'spot:2')!;
    expect(anchorTwo.items.map((item) => item.id)).toContain('photo-album:50');
    // Ausflug 10 hat Links zu Spot 2 und 1, dockt an ersten aufgelösten Link (spot:2)
    expect(anchorTwo.items.map((item) => item.id)).toContain('excursion:10');
    // Tages-Spot-Docking: Spot 3 hat kein Geo, Notiz 41 hat Datum ohne Tages-Spot => Tagesleiste
    expect(layout.days.map((day) => day.date)).toContain('2026-06-01');

    // Notiz 40 ohne Datum landet in der Ablage
    expect(layout.pile.map((item) => item.id)).toContain('note:40');
    // Tagesleiste enthält Einträge mit Datum, die nicht an einem Spot hängen
    const dayDate = layout.days.find((day) => day.date === '2026-06-01')!;
    expect(dayDate.dayNumber).toBe(21);
    expect(dayDate.stamp).toBe('Tag 21 · 1. Juni');
    expect(dayDate.items.map((item) => item.id)).toContain('diary:21');
  });

  it('limits clusters to max items and reports overflow deterministically', () => {
    const spots = [
      spot({ id: 1, title: 'Basislager', lat: 47.1, lng: 11.2, start_date: '2026-05-12' }),
    ];
    const photos = Array.from({ length: 7 }, (_, index) =>
      photo({
        id: 100 + index,
        caption: `Foto ${index}`,
        links: [{ domain: 'spots', entity_id: 1 } as TripPhoto['links'][number]],
      })
    );
    const items = normalizeBoardItems({
      tripId: 1,
      isGuest: false,
      spots,
      excursions: [],
      diaryEntries: [],
      scheduleItems: [],
      notes: [],
      photos,
      attachments: [],
    });
    const layoutA = computeBoardLayout(items, { tripStartDate: '2026-05-12' });
    const layoutB = computeBoardLayout(items, { tripStartDate: '2026-05-12' });
    const cluster = layoutA.clusters[0];
    expect(cluster.visible).toHaveLength(BOARD_CLUSTER_MAX_ITEMS);
    expect(cluster.hidden).toHaveLength(3);
    expect(cluster.overflowCount).toBe(3);
    expect(cluster.cover?.id).toBe(cluster.visible[0].id);
    expect(layoutA).toEqual(layoutB);

    // Keine Kartenüberlappung innerhalb des Clusters
    for (let i = 0; i < cluster.placements.length; i++) {
      for (let j = i + 1; j < cluster.placements.length; j++) {
        const a = cluster.placements[i];
        const b = cluster.placements[j];
        const overlapX = Math.abs(a.x - b.x) < a.width;
        const overlapY = Math.abs(a.y - b.y) < a.height;
        expect(overlapX && overlapY).toBe(false);
      }
    }
  });

  it('creates routes from geometry or deterministic fallback and threads only photo↔diary', () => {
    const geometry: [number, number][] = [
      [47.1, 11.2],
      [47.15, 11.25],
      [47.2, 11.3],
    ];
    const items = normalizeBoardItems({
      tripId: 1,
      isGuest: false,
      spots: [
        spot({ id: 1, title: 'A', lat: 47.1, lng: 11.2 }),
        spot({ id: 2, title: 'B', lat: 47.2, lng: 11.3 }),
      ],
      excursions: [
        excursion({ id: 10, title: 'Mit Geometrie', spot_ids: [1, 2] }),
        excursion({ id: 11, title: 'Ohne Geometrie', spot_ids: [1, 2] }),
      ],
      diaryEntries: [diary({ id: 20, spot_ids: [1] })],
      scheduleItems: [],
      notes: [],
      photos: [
        photo({
          id: 50,
          links: [{ domain: 'spots', entity_id: 1 } as TripPhoto['links'][number]],
        }),
      ],
      attachments: [],
      routeGeometryByExcursion: new Map<number, [number, number][] | null>([
        [10, geometry],
        [11, null],
      ]),
    });
    const layout = computeBoardLayout(items);
    const routeWithGeometry = layout.routes.find((route) => route.itemId === 'excursion:10')!;
    expect(routeWithGeometry.isFallback).toBe(false);
    expect(routeWithGeometry.coordinates).toEqual(geometry);
    const fallback = layout.routes.find((route) => route.itemId === 'excursion:11')!;
    expect(fallback.isFallback).toBe(true);
    expect(fallback.coordinates[0]).toEqual([47.1, 11.2]);
    expect(fallback.coordinates[fallback.coordinates.length - 1]).toEqual([47.2, 11.3]);

    const cluster = layout.clusters.find((c) => c.anchorKey === 'spot:1')!;
    expect(cluster.threads.length).toBe(1);
    expect(cluster.threads[0].fromItemId).toBe('photo-album:50');
    expect(cluster.threads[0].toItemId).toBe('diary:20');
  });

  it('falls back to poster mode with no geo anchors', () => {
    const items = normalizeBoardItems({
      tripId: 1,
      isGuest: false,
      spots: [spot({ id: 1, title: 'Ohne Karte' })],
      excursions: [],
      diaryEntries: [diary({ id: 20, date: '2026-05-14' })],
      scheduleItems: [],
      notes: [],
      photos: [],
      attachments: [],
    });
    const layout = computeBoardLayout(items, { tripStartDate: '2026-05-12' });
    expect(layout.hasGeo).toBe(false);
    expect(layout.anchors).toHaveLength(0);
    expect(layout.days).toHaveLength(1);
    expect(layout.days[0].stamp).toBe('Tag 3 · 14. Mai');
    const pileIds = layout.pile.map((item) => item.id);
    expect(pileIds).toContain('spot:1');
    expect(pileIds).not.toContain('diary:20');
  });
});

describe('tripBoardLayout type sanity', () => {
  it('keeps BoardItem compatible with normalized output', () => {
    const items = normalizeBoardItems({
      tripId: 1,
      isGuest: false,
      spots: [],
      excursions: [],
      diaryEntries: [],
      scheduleItems: [],
      notes: [],
      photos: [],
      attachments: [],
    });
    const typed: BoardItem[] = items;
    expect(typed).toEqual([]);
  });
});
