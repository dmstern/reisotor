// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import PosterPolaroidStack from './PosterPolaroidStack.vue';
import PosterPostcardCard from './PosterPostcardCard.vue';
import PosterTicketCard from './PosterTicketCard.vue';
import PosterSpotSticker from './PosterSpotSticker.vue';
import PosterBasecampStamp from './PosterBasecampStamp.vue';
import PosterTourVignette from './PosterTourVignette.vue';
import PosterTrackVignette from './PosterTrackVignette.vue';
import PosterLuggageCorner from './PosterLuggageCorner.vue';
import type {
  PosterBasecampItem,
  PosterDiaryItem,
  PosterLuggageCorner as PosterLuggageCornerModel,
  PosterNoteItem,
  PosterPhotoItem,
  PosterRouteVignette,
  PosterSpotItem,
  PosterTicketItem,
  PosterTourItem,
  PosterTrackItem,
} from '../../utils/tripPosterTypes';

vi.mock('../../api/client', () => ({
  api: {
    get: vi.fn().mockResolvedValue({}),
    post: vi.fn().mockResolvedValue({}),
    put: vi.fn().mockResolvedValue({}),
    delete: vi.fn().mockResolvedValue({}),
  },
}));

const sampleVignette: PosterRouteVignette = {
  viewBox: '0 0 160 100',
  width: 160,
  height: 100,
  segments: [{ path: 'M 20 80 L 140 20', kind: 'route', transportType: 'Zu Fuß' }],
  pins: [
    {
      spotId: 1,
      title: 'Start',
      x: 20,
      y: 80,
      isStart: true,
      isEnd: false,
      isHome: false,
      category: null,
    },
    {
      spotId: 2,
      title: 'Ziel',
      x: 140,
      y: 20,
      isStart: false,
      isEnd: true,
      isHome: false,
      category: null,
    },
  ],
  distanceMeters: 3500,
  durationSeconds: 2700,
};

function makePhoto(id: number, overrides: Partial<PosterPhotoItem> = {}): PosterPhotoItem {
  return {
    key: `photo-${id}`,
    photoId: id,
    tripPhoto: null,
    diaryEntryId: null,
    thumbUrl: `/demo/photo-${id}.jpg`,
    fullUrl: `/demo/photo-${id}.jpg`,
    caption: `Foto ${id}`,
    effectiveTimestamp: '2026-05-01T10:00:00Z',
    locationName: null,
    likeCount: 0,
    commentCount: 0,
    tiltIndex: id % 4,
    isHighlighted: false,
    ...overrides,
  };
}

const sampleDiary: PosterDiaryItem = {
  entry: {
    id: 10,
    trip_id: 1,
    date: '2026-05-01',
    title: 'Sonnenuntergang am Tejo',
    content: '<p>Wunderschöner Abend</p>',
    content_format: 'html',
    images: [],
    spot_ids: [],
    excursion_ids: [],
    is_draft: 0,
    author_id: 1,
    editor_ids: [],
    created_at: '2026-05-01T18:00:00Z',
    updated_at: '2026-05-01T18:00:00Z',
  } as PosterDiaryItem['entry'],
  id: 10,
  date: '2026-05-01',
  title: 'Sonnenuntergang am Tejo',
  excerpt: 'Wunderschöner Abend am Fluss…',
  isTruncated: true,
  authorUsername: 'Mia',
  authorAvatar: '🦊',
  linkedSpotIds: [],
  linkedExcursionIds: [],
  photoIds: [1, 2],
  isHighlighted: true,
};

const sampleTicket: PosterTicketItem = {
  scheduleItem: {
    id: 20,
    trip_id: 1,
    date: '2026-05-01',
    end_date: null,
    time: '09:30',
    end_time: '11:00',
    title: 'Fähre nach Cacilhas',
    location: 'Cais do Sodré',
    category: 'travel',
    done: 1,
    spot_id: null,
  } as PosterTicketItem['scheduleItem'],
  id: 20,
  date: '2026-05-01',
  endDate: null,
  time: '09:30',
  endTime: '11:00',
  title: 'Fähre nach Cacilhas',
  location: 'Cais do Sodré',
  category: 'travel',
  done: true,
  linkedSpotId: null,
  documentAttachments: [],
  documentCount: 2,
  isHighlighted: false,
};

const sampleSpot: PosterSpotItem = {
  spot: {
    id: 30,
    trip_id: 1,
    title: 'Pastéis de Belém',
    category: 'Café',
    done: 1,
  } as PosterSpotItem['spot'],
  id: 30,
  title: 'Pastéis de Belém',
  category: 'Café',
  imageUrl: undefined,
  done: true,
  isBasecamp: false,
  documentAttachments: [],
  documentCount: 1,
  isHighlighted: false,
};

const sampleBasecamp: PosterBasecampItem = {
  spot: {
    id: 40,
    trip_id: 1,
    title: 'Casa Alfama',
    category: 'Unterkunft',
  } as PosterBasecampItem['spot'],
  id: 40,
  title: 'Casa Alfama',
  address: 'Rua do Vigário 12',
  startDate: '2026-05-01',
  endDate: '2026-05-04',
  nightsCount: 3,
  checkin: '15:00',
  checkout: '11:00',
  imageUrl: undefined,
  documentAttachments: [],
  documentCount: 1,
  isHighlighted: false,
};

const sampleTour: PosterTourItem = {
  excursion: { id: 50, trip_id: 1, title: 'Sintra Tagestour' } as PosterTourItem['excursion'],
  id: 50,
  title: 'Sintra Tagestour',
  role: 'onward',
  transportType: 'Zug',
  departureTime: '08:40',
  arrivalTime: '17:20',
  done: false,
  stations: [
    { id: 1, title: 'Rossio' },
    { id: 2, title: 'Palácio da Pena' },
    { id: 3, title: 'Quinta da Regaleira' },
    { id: 4, title: 'Cabo da Roca' },
  ] as PosterTourItem['stations'],
  bundledTracks: [{ id: 99 } as PosterTourItem['bundledTracks'][number]],
  vignette: sampleVignette,
  distanceMeters: 3500,
  durationSeconds: 2700,
  documentAttachments: [],
  documentCount: 1,
  isHighlighted: false,
};

const sampleTrack: PosterTrackItem = {
  track: { id: 60, trip_id: 1, started_at: '2026-05-01T08:00:00Z' } as PosterTrackItem['track'],
  id: 60,
  title: 'Morgenlauf am Ufer',
  startedAt: '2026-05-01T08:00:00Z',
  endedAt: '2026-05-01T08:45:00Z',
  authorUsername: 'Leo',
  authorAvatar: '🐻',
  hasPointsLoaded: true,
  vignette: sampleVignette,
  distanceMeters: 5200,
  durationSeconds: 1800,
  isHighlighted: false,
};

const sampleNote: PosterNoteItem = {
  note: {
    id: 70,
    trip_id: 1,
    title: 'Trinkgeld-Tipps',
    content: '10% üblich',
  } as PosterNoteItem['note'],
  id: 70,
  title: 'Trinkgeld-Tipps',
  excerpt: '10% üblich in Restaurants',
  isTruncated: false,
  tags: ['Praxis'],
  documentAttachments: [],
  documentCount: 1,
  isHighlighted: false,
};

describe('Poster building blocks', () => {
  let pinia: ReturnType<typeof createPinia>;

  beforeEach(() => {
    pinia = createPinia();
    setActivePinia(pinia);
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  function mountComponent(renderFn: () => ReturnType<typeof h>) {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const app = createApp({ render: renderFn });
    app.use(pinia);
    app.mount(container);
    return {
      container,
      cleanUp: () => {
        app.unmount();
        container.remove();
        document.body.innerHTML = '';
      },
    };
  }

  it('PosterPolaroidStack handles preview photos, +N button, expanded mode, and events', async () => {
    const photos = [makePhoto(1, { likeCount: 3 }), makePhoto(2), makePhoto(3)];
    const selected: string[] = [];
    let toggled = 0;

    const collapsed = mountComponent(() =>
      h(PosterPolaroidStack, {
        photos,
        previewPhotos: photos.slice(0, 1),
        hiddenPhotoCount: 2,
        expanded: false,
        onSelectPhoto: (photo: PosterPhotoItem) => selected.push(photo.key),
        onToggleExpand: () => {
          toggled += 1;
        },
      })
    );
    await nextTick();

    expect(collapsed.container.querySelectorAll('.poster-polaroid').length).toBe(1);
    expect(collapsed.container.textContent).toContain('+2 Fotos');
    expect(collapsed.container.textContent).toContain('3');

    collapsed.container
      .querySelector('.poster-polaroid')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    collapsed.container
      .querySelector('.polaroid-more-btn')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(selected).toEqual(['photo-1']);
    expect(toggled).toBe(1);
    collapsed.cleanUp();

    const expanded = mountComponent(() =>
      h(PosterPolaroidStack, {
        photos,
        previewPhotos: photos.slice(0, 1),
        hiddenPhotoCount: 2,
        expanded: true,
      })
    );
    await nextTick();
    expect(expanded.container.querySelectorAll('.poster-polaroid').length).toBe(3);
    expect(expanded.container.textContent).toContain('Stapel wieder schließen');
    expanded.cleanUp();

    const singleHidden = mountComponent(() =>
      h(PosterPolaroidStack, {
        photos: photos.slice(0, 2),
        previewPhotos: photos.slice(0, 1),
        hiddenPhotoCount: 1,
        expanded: false,
      })
    );
    await nextTick();
    expect(singleHidden.container.querySelector('.polaroid-more-count')?.textContent?.trim()).toBe(
      '+1 Foto'
    );
    singleHidden.cleanUp();
  });

  it('PosterPostcardCard renders details, highlight class, and emits select', async () => {
    let clicked: PosterDiaryItem | null = null;
    const { container, cleanUp } = mountComponent(() =>
      h(PosterPostcardCard, {
        item: sampleDiary,
        onSelect: (item: PosterDiaryItem) => {
          clicked = item;
        },
      })
    );
    await nextTick();

    const btn = container.querySelector('.poster-postcard');
    expect(btn?.classList.contains('is-highlighted')).toBe(true);
    expect(container.textContent).toContain('Sonnenuntergang am Tejo');
    expect(container.textContent).toContain('Mia');
    expect(container.textContent).toContain('Mehr lesen');

    btn?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(clicked).toEqual(sampleDiary);
    cleanUp();
  });

  it('PosterTicketCard renders time, location, done indicator, doc badge, and emits select', async () => {
    let clicked: PosterTicketItem | null = null;
    const { container, cleanUp } = mountComponent(() =>
      h(PosterTicketCard, {
        item: sampleTicket,
        onSelect: (item: PosterTicketItem) => {
          clicked = item;
        },
      })
    );
    await nextTick();

    expect(container.textContent).toContain('09:30–11:00');
    expect(container.textContent).toContain('Fähre nach Cacilhas');
    expect(container.textContent).toContain('Cais do Sodré');
    expect(container.textContent).toContain('Erledigt');
    expect(container.querySelector('.ticket-doc-badge')?.textContent?.trim()).toBe('2');

    container
      .querySelector('.poster-ticket')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(clicked).toEqual(sampleTicket);
    cleanUp();
  });

  it('PosterSpotSticker & PosterBasecampStamp render metadata and emit select', async () => {
    let selectedSpot: PosterSpotItem | null = null;
    let selectedBasecamp: PosterBasecampItem | null = null;

    const spotView = mountComponent(() =>
      h(PosterSpotSticker, {
        item: sampleSpot,
        onSelect: (item: PosterSpotItem) => {
          selectedSpot = item;
        },
      })
    );
    await nextTick();

    expect(spotView.container.textContent).toContain('Pastéis de Belém');
    expect(spotView.container.textContent).toContain('Café');
    expect(spotView.container.querySelector('.sticker-badge.is-doc')?.textContent?.trim()).toBe(
      '1'
    );
    spotView.container
      .querySelector('.poster-spot-sticker')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(selectedSpot).toEqual(sampleSpot);
    spotView.cleanUp();

    const basecampView = mountComponent(() =>
      h(PosterBasecampStamp, {
        item: sampleBasecamp,
        onSelect: (item: PosterBasecampItem) => {
          selectedBasecamp = item;
        },
      })
    );
    await nextTick();

    expect(basecampView.container.textContent).toContain('Casa Alfama');
    expect(basecampView.container.textContent).toContain('3 Nächte');
    expect(basecampView.container.textContent).toContain('Check-in 15:00');
    basecampView.container
      .querySelector('.poster-basecamp-stamp')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(selectedBasecamp).toEqual(sampleBasecamp);
    basecampView.cleanUp();
  });

  it('PosterTourVignette & PosterTrackVignette render SVG mini-route, metrics, and emit select', async () => {
    let selectedTour: PosterTourItem | null = null;
    let selectedTrack: PosterTrackItem | null = null;

    const tourView = mountComponent(() =>
      h(PosterTourVignette, {
        item: sampleTour,
        onSelect: (item: PosterTourItem) => {
          selectedTour = item;
        },
      })
    );
    await nextTick();

    expect(tourView.container.querySelector('svg.poster-mini-route-svg')).not.toBeNull();
    expect(tourView.container.textContent).toContain('Sintra Tagestour');
    expect(tourView.container.textContent).toContain('+1');
    expect(tourView.container.textContent).toContain('3,5 km');
    expect(tourView.container.textContent).toContain('45 Min.');
    expect(tourView.container.textContent).toContain('1 Track');
    tourView.container
      .querySelector('.poster-tour-vignette')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(selectedTour).toEqual(sampleTour);
    tourView.cleanUp();

    const trackView = mountComponent(() =>
      h(PosterTrackVignette, {
        item: sampleTrack,
        onSelect: (item: PosterTrackItem) => {
          selectedTrack = item;
        },
      })
    );
    await nextTick();

    expect(trackView.container.querySelector('svg.poster-mini-route-svg')).not.toBeNull();
    expect(trackView.container.textContent).toContain('Morgenlauf am Ufer');
    expect(trackView.container.textContent).toContain('5,2 km');
    expect(trackView.container.textContent).toContain('Leo');
    trackView.container
      .querySelector('.poster-track-vignette')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(selectedTrack).toEqual(sampleTrack);
    trackView.cleanUp();

    const zeroTourView = mountComponent(() =>
      h(PosterTourVignette, {
        item: { ...sampleTour, distanceMeters: 0, durationSeconds: 0 },
      })
    );
    await nextTick();
    expect(zeroTourView.container.textContent).not.toContain('0 m');
    expect(zeroTourView.container.textContent).not.toContain('0 Min.');
    zeroTourView.cleanUp();

    const zeroTrackView = mountComponent(() =>
      h(PosterTrackVignette, {
        item: { ...sampleTrack, distanceMeters: 0, durationSeconds: 0 },
      })
    );
    await nextTick();
    expect(zeroTrackView.container.textContent).not.toContain('0 m');
    expect(zeroTrackView.container.textContent).not.toContain('0 Min.');
    zeroTrackView.cleanUp();
  });

  it('PosterLuggageCorner hides when empty and forwards all selection events when populated', async () => {
    const emptyLuggage: PosterLuggageCornerModel = {
      notes: [],
      spots: [],
      tours: [],
      photos: [],
      totalCount: 0,
      isEmpty: true,
    };
    const emptyView = mountComponent(() => h(PosterLuggageCorner, { luggage: emptyLuggage }));
    await nextTick();
    expect(emptyView.container.querySelector('.poster-luggage-corner')).toBeNull();
    emptyView.cleanUp();

    const events: string[] = [];
    const filledLuggage: PosterLuggageCornerModel = {
      notes: [{ ...sampleNote, tags: ['Praxis', 'ÖPNV', 'Ticket', 'Tipp'] }],
      spots: [sampleSpot],
      tours: [sampleTour],
      photos: [makePhoto(1)],
      totalCount: 4,
      isEmpty: false,
    };

    const filledView = mountComponent(() =>
      h(PosterLuggageCorner, {
        luggage: filledLuggage,
        onSelectNote: () => events.push('note'),
        onSelectSpot: () => events.push('spot'),
        onSelectTour: () => events.push('tour'),
        onSelectPhoto: () => events.push('photo'),
      })
    );
    await nextTick();

    expect(filledView.container.textContent).toContain('Reisegepäck & Tipps');
    expect(filledView.container.textContent).toContain('Trinkgeld-Tipps');
    expect(filledView.container.querySelector('.note-tag.is-more')?.textContent?.trim()).toBe('+1');

    filledView.container
      .querySelector('.luggage-note-card')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    filledView.container
      .querySelector('.poster-spot-sticker')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    filledView.container
      .querySelector('.poster-tour-vignette')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    filledView.container
      .querySelector('.poster-polaroid')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(events).toEqual(['note', 'spot', 'tour', 'photo']);
    filledView.cleanUp();
  });
});
