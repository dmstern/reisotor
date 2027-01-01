import { describe, expect, it } from 'vitest';
import type {
  Attachment,
  DiaryEntry,
  Excursion,
  LocationTrack,
  Note,
  ScheduleItem,
  Spot,
  TrackPoint,
  Trip,
  TripPhoto,
} from '../api/types';
import {
  addCalendarDays,
  buildTripPosterModel,
  diffCalendarDays,
  extractPlainTextExcerpt,
  normalizeIsoDay,
} from './tripPosterModel';

function makeTrip(overrides: Partial<Trip> = {}): Trip {
  return {
    id: 1,
    name: 'Lissabon 2026',
    destination: 'Lissabon',
    start_date: '2026-07-01',
    end_date: '2026-07-06',
    maps_link: null,
    lat: 38.7223,
    lng: -9.1393,
    image_url: null,
    packing_category_required: 0,
    weather_model: 'best_match',
    ...overrides,
  };
}

function makeSpot(overrides: Partial<Spot> & { id: number; title: string }): Spot {
  return {
    trip_id: 1,
    image_url: null,
    category: 'Sehenswürdigkeit',
    note: null,
    note_format: 'html',
    maps_link: null,
    lat: 38.72,
    lng: -9.14,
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
    guest_visible: 1,
    ...overrides,
  };
}

function makeExcursion(overrides: Partial<Excursion> & { id: number; title: string }): Excursion {
  return {
    trip_id: 1,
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
    guest_visible: 1,
    ...overrides,
  };
}

function makeTrack(
  overrides: Partial<LocationTrack> & { id: number; started_at: string }
): LocationTrack {
  return {
    trip_id: 1,
    user_id: 1,
    excursion_id: null,
    title: null,
    visibility: 'shared',
    ended_at: null,
    ...overrides,
  };
}

function makeDiary(overrides: Partial<DiaryEntry> & { id: number; date: string }): DiaryEntry {
  return {
    trip_id: 1,
    author_id: 1,
    title: null,
    content: '<p>Wunderbarer Tag!</p>',
    content_format: 'html',
    images: [],
    created_at: `${overrides.date}T20:00:00Z`,
    updated_at: null,
    excursion_ids: [],
    spot_ids: [],
    editor_ids: [],
    is_draft: 0,
    guest_visible: 1,
    ...overrides,
  };
}

function makeSchedule(
  overrides: Partial<ScheduleItem> & { id: number; date: string; title: string }
): ScheduleItem {
  return {
    trip_id: 1,
    end_date: null,
    time: '10:00',
    end_time: null,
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

function makeNote(overrides: Partial<Note> & { id: number }): Note {
  return {
    trip_id: 1,
    title: 'Pack-Tipp',
    content: '<p>Sonnencreme <strong>nicht</strong> vergessen!</p>',
    content_format: 'html',
    created_by: 1,
    created_at: '2026-06-20T12:00:00Z',
    updated_at: null,
    is_draft: 0,
    tags: [],
    ...overrides,
  };
}

function makePhoto(
  overrides: Partial<TripPhoto> & { id: number; effective_date: string }
): TripPhoto {
  return {
    trip_id: 1,
    filename: `photo-${overrides.id}.jpg`,
    thumb_filename: `photo-${overrides.id}-thumb.jpg`,
    original_name: `photo-${overrides.id}.jpg`,
    mime_type: 'image/jpeg',
    size_bytes: 120000,
    sha256: null,
    original_sha256: null,
    width: 1200,
    height: 900,
    caption: null,
    taken_at: null,
    taken_at_manual: 0,
    lat: null,
    lng: null,
    altitude: null,
    location_name: null,
    location_resolved_at: null,
    source_type: 'album',
    guest_visible: 1,
    uploaded_by: 1,
    created_at: `${overrides.effective_date}T12:00:00Z`,
    updated_at: null,
    deleted_at: null,
    url: `/api/uploads/photo-${overrides.id}.jpg`,
    thumb_url: `/api/uploads/photo-${overrides.id}-thumb.jpg`,
    has_thumb: true,
    downloaded: false,
    downloaded_at: null,
    like_count: 0,
    liked: false,
    comment_count: 0,
    links: [],
    effective_timestamp: `${overrides.effective_date}T12:00:00Z`,
    date_source: 'exif',
    ...overrides,
  };
}

function makeAttachment(
  overrides: Partial<Attachment> & { id: number; domain: Attachment['domain']; entity_id: number }
): Attachment {
  return {
    trip_id: 1,
    filename: `file-${overrides.id}.pdf`,
    original_name: `ticket-${overrides.id}.pdf`,
    mime_type: 'application/pdf',
    size_bytes: 50000,
    uploaded_by: 1,
    created_at: '2026-06-25T10:00:00Z',
    url: `/api/uploads/file-${overrides.id}.pdf`,
    ...overrides,
  };
}

describe('tripPosterModel helpers', () => {
  it('normalizes and validates ISO dates safely using UTC arithmetic', () => {
    expect(normalizeIsoDay('2026-07-01')).toBe('2026-07-01');
    expect(normalizeIsoDay('2026-07-01T14:30:00Z')).toBe('2026-07-01');
    expect(normalizeIsoDay('2026-02-30')).toBeNull();
    expect(normalizeIsoDay('invalid')).toBeNull();
    expect(diffCalendarDays('2026-03-28', '2026-03-30')).toBe(2); // across EU DST spring forward
    expect(addCalendarDays('2026-03-28', 2)).toBe('2026-03-30');
  });

  it('extracts plain text excerpts and truncates at word boundaries', () => {
    expect(extractPlainTextExcerpt('<p>Hallo &amp; <strong>Welt</strong>!<br>Super.</p>')).toEqual({
      excerpt: 'Hallo & Welt! Super.',
      isTruncated: false,
    });

    const long = extractPlainTextExcerpt(
      '<p>Das ist ein sehr langer Tagebucheintrag über unseren wunderschönen Ausflug durch die Altstadt von Lissabon.</p>',
      45
    );
    expect(long.isTruncated).toBe(true);
    expect(long.excerpt.endsWith('…')).toBe(true);
    expect(long.excerpt.length).toBeLessThanOrEqual(46);
  });
});

describe('buildTripPosterModel', () => {
  it('returns empty state when there are no chapters and empty luggage corner', () => {
    const model = buildTripPosterModel({
      trip: makeTrip(),
      spots: [],
      excursions: [],
      tracks: [],
      diaryEntries: [],
      scheduleItems: [],
      notes: [],
      photos: [],
    });

    expect(model.isEmpty).toBe(true);
    expect(model.chapters).toEqual([]);
    expect(model.timeline).toEqual([]);
    expect(model.luggageCorner.isEmpty).toBe(true);
  });

  it('builds free-day bridges, pre-/post-trip chapters, and check-in-only basecamps', () => {
    const hotel = makeSpot({
      id: 1,
      title: 'Hotel Alfama',
      category: 'Unterkunft',
      start_date: '2026-07-01',
      end_date: '2026-07-05',
      checkin: '15:00',
      checkout: '11:00',
    });

    const model = buildTripPosterModel({
      trip: makeTrip({ start_date: '2026-07-01', end_date: '2026-07-06' }),
      spots: [hotel],
      excursions: [],
      tracks: [],
      diaryEntries: [
        makeDiary({ id: 1, date: '2026-06-30', title: 'Vorabend' }),
        makeDiary({ id: 2, date: '2026-07-05', title: 'Abschiedsabend' }),
        makeDiary({ id: 3, date: '2026-07-07', title: 'Wieder zuhause' }),
      ],
      scheduleItems: [],
      notes: [],
      photos: [],
    });

    expect(model.chapters.map((ch) => ch.date)).toEqual([
      '2026-06-30',
      '2026-07-01',
      '2026-07-05',
      '2026-07-07',
    ]);
    expect(model.chapters[0].isOutsideTripRange).toBe(true);
    expect(model.chapters[0].dayNumber).toBeNull();
    expect(model.chapters[1].dayNumber).toBe(1);
    expect(model.chapters[1].basecamps).toHaveLength(1);
    expect(model.chapters[1].basecamps[0].nightsCount).toBe(4);
    expect(model.chapters[2].dayNumber).toBe(5);
    expect(model.chapters[2].basecamps).toHaveLength(0);
    expect(model.chapters[3].isOutsideTripRange).toBe(true);
    expect(model.chapters[3].dayNumber).toBeNull();

    // Timeline: pre-trip, Day 1, bridge(Days 2-4), Day 5, bridge(Day 6), post-trip
    expect(model.timeline.map((node) => node.kind)).toEqual([
      'day',
      'day',
      'bridge',
      'day',
      'bridge',
      'day',
    ]);
    const bridge1 = model.timeline[2];
    expect(bridge1.kind).toBe('bridge');

    if (bridge1.kind === 'bridge') {
      expect(bridge1.startDayNumber).toBe(2);
      expect(bridge1.endDayNumber).toBe(4);
      expect(bridge1.dayCount).toBe(3);
    }

    const bridge2 = model.timeline[4];
    expect(bridge2.kind).toBe('bridge');

    if (bridge2.kind === 'bridge') {
      expect(bridge2.dayCount).toBe(1);
    }
  });

  it('bundles tour stations and linked tracks without duplicating them on the same day', () => {
    const stationA = makeSpot({
      id: 10,
      title: 'Torre de Belém',
      lat: 38.6916,
      lng: -9.216,
      dates: [{ id: 1, trip_id: 1, spot_id: 10, date: '2026-07-02', done: 1 }],
    });
    const standaloneSpot = makeSpot({
      id: 11,
      title: 'Miradouro',
      lat: 38.712,
      lng: -9.13,
      dates: [{ id: 2, trip_id: 1, spot_id: 11, date: '2026-07-02', done: 0 }],
    });
    const tour = makeExcursion({
      id: 20,
      title: 'Belém Tour',
      date: '2026-07-02',
      spot_ids: [10],
    });
    const linkedTrack = makeTrack({
      id: 30,
      excursion_id: 20,
      title: 'Walk am Tejo',
      started_at: '2026-07-02T10:00:00Z',
    });
    const standaloneTrack = makeTrack({
      id: 31,
      excursion_id: null,
      title: 'Abendspaziergang',
      started_at: '2026-07-02T19:00:00Z',
    });
    const trackPoints: Record<number, TrackPoint[]> = {
      30: [
        {
          id: 1,
          track_id: 30,
          lat: 38.69,
          lng: -9.21,
          recorded_at: '2026-07-02T10:00:00Z',
          accuracy: 5,
        },
        {
          id: 2,
          track_id: 30,
          lat: 38.695,
          lng: -9.2,
          recorded_at: '2026-07-02T10:30:00Z',
          accuracy: 5,
        },
      ],
    };

    const model = buildTripPosterModel({
      trip: makeTrip(),
      spots: [stationA, standaloneSpot],
      excursions: [tour],
      tracks: [linkedTrack, standaloneTrack],
      trackPointsByTrackId: trackPoints,
      diaryEntries: [],
      scheduleItems: [],
      notes: [],
      photos: [],
    });

    expect(model.chapters).toHaveLength(1);
    const day = model.chapters[0];
    expect(day.tours).toHaveLength(1);
    expect(day.tours[0].bundledTracks).toHaveLength(1);
    expect(day.tours[0].vignette).not.toBeNull();
    // stationA is bundled inside the tour -> only standaloneSpot remains in day.spots
    expect(day.spots.map((s) => s.id)).toEqual([11]);
    // linkedTrack is bundled inside the tour -> only standaloneTrack remains in day.tracks
    expect(day.tracks.map((t) => t.id)).toEqual([31]);
  });

  it('deduplicates photos across diary/spots, slices +N previews, and moves pre-trip undated uploads to luggageCorner', () => {
    const photos: TripPhoto[] = [
      makePhoto({
        id: 1,
        effective_date: '2026-07-02',
        links: [
          {
            id: 1,
            domain: 'diary',
            entity_id: 50,
            title: 'Tag 2',
            date: '2026-07-02',
            category: null,
          },
          {
            id: 2,
            domain: 'spots',
            entity_id: 10,
            title: 'Spot',
            date: '2026-07-02',
            category: null,
          },
        ],
      }),
      makePhoto({ id: 2, effective_date: '2026-07-02' }),
      makePhoto({ id: 3, effective_date: '2026-07-02' }),
      makePhoto({ id: 4, effective_date: '2026-07-02' }),
      makePhoto({ id: 5, effective_date: '2026-07-02' }),
      makePhoto({
        id: 99,
        effective_date: '2026-06-15',
        date_source: 'upload',
        links: [
          { id: 3, domain: 'notes', entity_id: 70, title: 'Packliste', date: null, category: null },
        ],
      }),
    ];

    const diary = makeDiary({
      id: 50,
      date: '2026-07-02',
      images: [
        '/api/uploads/photo-1.jpg', // already synced as TripPhoto #1 -> must NOT duplicate
        'https://example.com/offline-photo.jpg', // unsynced fallback -> included once
      ],
    });

    const model = buildTripPosterModel({
      trip: makeTrip(),
      spots: [],
      excursions: [],
      tracks: [],
      diaryEntries: [diary],
      scheduleItems: [],
      notes: [makeNote({ id: 70 })],
      photos,
    });

    expect(model.chapters).toHaveLength(1);
    const day = model.chapters[0];
    // 5 TripPhotos + 1 unsynced external diary image = 6 (photo-1 NOT duplicated!)
    expect(day.photos).toHaveLength(6);
    expect(day.previewPhotos).toHaveLength(4);
    expect(day.hiddenPhotoCount).toBe(2);
    expect(day.diaryEntries[0].photoIds).toEqual([1]);

    // Pre-trip upload linked only to undated note goes to luggageCorner, no bogus June 15 chapter
    expect(model.luggageCorner.photos.map((p) => p.photoId)).toEqual([99]);
    expect(model.header.stats.photosCount).toBe(7);
  });

  it('collects notes, undated spots/tours and attaches PDF documents only', () => {
    const model = buildTripPosterModel({
      trip: makeTrip(),
      spots: [makeSpot({ id: 1, title: 'Ideen-Cafe' })],
      excursions: [makeExcursion({ id: 2, title: 'Ungeplante Tour', date: null })],
      tracks: [],
      diaryEntries: [],
      scheduleItems: [makeSchedule({ id: 3, date: '2026-07-03', title: 'Konzert' })],
      notes: [makeNote({ id: 4, title: 'Restaurant-Tipps' })],
      photos: [],
      attachments: [
        makeAttachment({ id: 10, domain: 'schedule', entity_id: 3, mime_type: 'application/pdf' }),
        makeAttachment({ id: 11, domain: 'schedule', entity_id: 3, mime_type: 'image/jpeg' }),
        makeAttachment({ id: 12, domain: 'notes', entity_id: 4, mime_type: 'application/pdf' }),
      ],
    });

    expect(model.luggageCorner.spots).toHaveLength(1);
    expect(model.luggageCorner.tours).toHaveLength(1);
    expect(model.luggageCorner.notes).toHaveLength(1);
    expect(model.luggageCorner.notes[0].documentCount).toBe(1);
    expect(model.chapters[0].tickets[0].documentCount).toBe(1);
  });

  it('hides drafts always and enforces strict guest visibility filtering', () => {
    const model = buildTripPosterModel({
      trip: makeTrip(),
      spots: [
        makeSpot({
          id: 1,
          title: 'Public Spot',
          guest_visible: 1,
          dates: [{ id: 1, trip_id: 1, spot_id: 1, date: '2026-07-02', done: 0 }],
        }),
        makeSpot({
          id: 2,
          title: 'Private Spot',
          guest_visible: 0,
          dates: [{ id: 2, trip_id: 1, spot_id: 2, date: '2026-07-02', done: 0 }],
        }),
      ],
      excursions: [
        makeExcursion({ id: 3, title: 'Private Tour', date: '2026-07-02', guest_visible: 0 }),
      ],
      tracks: [
        makeTrack({ id: 4, started_at: '2026-07-02T09:00:00Z', visibility: 'shared' }),
        makeTrack({ id: 5, started_at: '2026-07-02T11:00:00Z', visibility: 'guests' }),
      ],
      diaryEntries: [
        makeDiary({
          id: 6,
          date: '2026-07-02',
          is_draft: 0,
          guest_visible: 1,
          images: [{ url: 'https://example.com/private.jpg', guest_visible: false }],
        }),
        makeDiary({ id: 7, date: '2026-07-02', is_draft: 1, guest_visible: 1 }),
      ],
      scheduleItems: [makeSchedule({ id: 8, date: '2026-07-02', title: 'Geheimer Termin' })],
      notes: [makeNote({ id: 9, title: 'Interne Notiz' })],
      photos: [
        makePhoto({ id: 10, effective_date: '2026-07-02', guest_visible: 0 }),
        makePhoto({ id: 11, effective_date: '2026-07-02', guest_visible: 1 }),
      ],
      isGuestView: true,
    });

    expect(model.isGuestView).toBe(true);
    expect(model.luggageCorner.isEmpty).toBe(true);
    const day = model.chapters[0];
    expect(day.spots.map((s) => s.id)).toEqual([1]);
    expect(day.tours).toEqual([]);
    expect(day.tracks.map((t) => t.id)).toEqual([5]);
    expect(day.tickets).toEqual([]);
    expect(day.diaryEntries.map((d) => d.id)).toEqual([6]);
    expect(day.photos.map((p) => p.photoId)).toEqual([11]);
  });

  it('filters trackPointsByTrackId out of header schematicMap for hidden tracks', () => {
    const sharedTrack = makeTrack({
      id: 100,
      started_at: '2026-07-02T09:00:00Z',
      visibility: 'shared',
      user_id: 1,
    });
    const privateOtherTrack = makeTrack({
      id: 101,
      started_at: '2026-07-02T11:00:00Z',
      visibility: 'private',
      user_id: 2,
    });
    const makePts = (trackId: number): TrackPoint[] => [
      {
        id: trackId * 10 + 1,
        track_id: trackId,
        lat: 38.71,
        lng: -9.14,
        recorded_at: '2026-07-02T09:00:00Z',
        accuracy: 5,
      },
      {
        id: trackId * 10 + 2,
        track_id: trackId,
        lat: 38.73,
        lng: -9.12,
        recorded_at: '2026-07-02T09:30:00Z',
        accuracy: 5,
      },
    ];

    const guestModel = buildTripPosterModel({
      trip: makeTrip({ lat: null, lng: null }),
      spots: [],
      excursions: [],
      tracks: [sharedTrack, privateOtherTrack],
      trackPointsByTrackId: {
        100: makePts(100),
        101: makePts(101),
      },
      diaryEntries: [],
      scheduleItems: [],
      notes: [],
      photos: [],
      isGuestView: true,
      currentUserId: 1,
    });

    expect(guestModel.header.schematicMap).toBeNull();

    const memberModel = buildTripPosterModel({
      trip: makeTrip({ lat: null, lng: null }),
      spots: [],
      excursions: [],
      tracks: [sharedTrack, privateOtherTrack],
      trackPointsByTrackId: {
        100: makePts(100),
        101: makePts(101),
      },
      diaryEntries: [],
      scheduleItems: [],
      notes: [],
      photos: [],
      isGuestView: false,
      currentUserId: 1,
    });

    expect(memberModel.header.schematicMap).not.toBeNull();
    expect(memberModel.header.schematicMap!.segments).toHaveLength(1);
    expect(memberModel.header.schematicMap!.segments[0].kind).toBe('track');
  });

  it('prevents cross-day photo duplication and blocks guest leakage via diary image fallback', () => {
    const syncedOtherDay = makePhoto({
      id: 201,
      effective_date: '2026-07-02',
      url: '/api/uploads/photo-201.jpg',
      guest_visible: 1,
    });
    const privateSynced = makePhoto({
      id: 202,
      effective_date: '2026-07-03',
      url: '/api/uploads/photo-202.jpg',
      guest_visible: 0,
    });
    const diary = makeDiary({
      id: 300,
      date: '2026-07-03',
      guest_visible: 1,
      images: ['/api/uploads/photo-201.jpg', '/api/uploads/photo-202.jpg'],
    });

    const normalModel = buildTripPosterModel({
      trip: makeTrip(),
      spots: [],
      excursions: [],
      tracks: [],
      diaryEntries: [diary],
      scheduleItems: [],
      notes: [],
      photos: [syncedOtherDay, privateSynced],
      isGuestView: false,
    });

    const day2 = normalModel.chapters.find((c) => c.date === '2026-07-02')!;
    const day3 = normalModel.chapters.find((c) => c.date === '2026-07-03')!;
    expect(day2.photos.map((p) => p.photoId)).toEqual([201]);
    // photo-201 must NOT be duplicated on day 3 via diary.images
    expect(day3.photos.map((p) => p.photoId)).toEqual([202]);

    const guestModel = buildTripPosterModel({
      trip: makeTrip(),
      spots: [],
      excursions: [],
      tracks: [],
      diaryEntries: [diary],
      scheduleItems: [],
      notes: [],
      photos: [syncedOtherDay, privateSynced],
      isGuestView: true,
    });

    const guestDay3 = guestModel.chapters.find((c) => c.date === '2026-07-03')!;
    // photo-202 (guest_visible: 0) must NOT leak through diary.images plain URL string
    expect(guestDay3.photos).toEqual([]);
  });

  it('computes comfort threshold slicing and liveSync highlights', () => {
    const model = buildTripPosterModel({
      trip: makeTrip({ start_date: '2026-07-01', end_date: '2026-07-06' }),
      spots: [],
      excursions: [],
      tracks: [],
      diaryEntries: [1, 2, 3, 4, 5, 6].map((day) =>
        makeDiary({ id: day, date: `2026-07-0${day}`, title: `Tag ${day}` })
      ),
      scheduleItems: [],
      notes: [],
      photos: [],
      comfortDayLimit: 4,
      highlightedByDomain: {
        diary: new Set([3]),
      },
    });

    expect(model.hasMoreThanComfortLimit).toBe(true);
    expect(model.hiddenChapterCount).toBe(2);
    expect(model.collapsedTimelineSlice).toHaveLength(4);
    expect(model.chapters[2].diaryEntries[0].isHighlighted).toBe(true);
    expect(model.chapters[0].diaryEntries[0].isHighlighted).toBe(false);
  });
});
