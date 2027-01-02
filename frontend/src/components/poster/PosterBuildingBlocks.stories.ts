import type { Meta, StoryObj } from '@storybook/vue3';
import { ref } from 'vue';
import type { Excursion, Spot, TrackPoint, Trip } from '../../api/types';
import { buildPosterHeaderMap, buildPosterRouteVignette } from '../../utils/tripPosterGeometry';
import type {
  PosterBasecampItem,
  PosterDiaryItem,
  PosterHeaderModel,
  PosterLuggageCorner as PosterLuggageCornerModel,
  PosterNoteItem,
  PosterPhotoItem,
  PosterSpotItem,
  PosterTicketItem,
  PosterTourItem,
  PosterTrackItem,
} from '../../utils/tripPosterTypes';
import PosterBasecampStamp from './PosterBasecampStamp.vue';
import PosterHeader from './PosterHeader.vue';
import PosterLuggageCorner from './PosterLuggageCorner.vue';
import PosterPolaroidStack from './PosterPolaroidStack.vue';
import PosterPostcardCard from './PosterPostcardCard.vue';
import PosterSpotSticker from './PosterSpotSticker.vue';
import PosterTicketCard from './PosterTicketCard.vue';
import PosterTourVignette from './PosterTourVignette.vue';
import PosterTrackVignette from './PosterTrackVignette.vue';

const demoTrip = {
  id: 1,
  name: 'Lissabon Frühling',
  destination: 'Lissabon',
  country_code: 'PT',
  country_name: 'Portugal',
  start_date: '2026-05-01',
  end_date: '2026-05-06',
  lat: 38.7139,
  lng: -9.1394,
} as Trip;

const homeSpot = {
  id: 1,
  trip_id: 1,
  title: 'Zürich Airport',
  category: 'Flughafen',
  lat: 47.4582,
  lng: 8.5555,
  is_home: 1,
} as Spot;

const hotelSpot = {
  id: 2,
  trip_id: 1,
  title: 'Casa Alfama Boutique',
  category: 'Unterkunft',
  address: 'Rua do Vigário 12, Alfama',
  lat: 38.7117,
  lng: -9.1268,
  image_url: '/demo/spot-hotel-alfama.jpg',
  start_date: '2026-05-01',
  end_date: '2026-05-06',
  checkin: '15:00',
  checkout: '11:00',
  is_home: 0,
} as Spot;

const casteloSpot = {
  id: 3,
  trip_id: 1,
  title: 'Castelo de São Jorge',
  category: 'Sehenswürdigkeit',
  lat: 38.7139,
  lng: -9.1334,
  image_url: '/demo/spot-castelo-de-sao-jorge.jpg',
  done: 1,
  is_home: 0,
} as Spot;

const santaLuziaSpot = {
  id: 4,
  trip_id: 1,
  title: 'Miradouro de Santa Luzia',
  category: 'Aussichtspunkt',
  lat: 38.7116,
  lng: -9.1303,
  image_url: '/demo/spot-santa-luzia.jpg',
  done: 1,
  is_home: 0,
} as Spot;

const marketSpot = {
  id: 5,
  trip_id: 1,
  title: 'Time Out Market',
  category: 'Restaurant',
  lat: 38.7071,
  lng: -9.1459,
  image_url: '/demo/spot-time-out-market.jpg',
  done: 0,
  is_home: 0,
} as Spot;

const belemSpot = {
  id: 6,
  trip_id: 1,
  title: 'Torre de Belém',
  category: 'Sehenswürdigkeit',
  lat: 38.6916,
  lng: -9.216,
  image_url: '/demo/spot-torre-de-belem.jpg',
  done: 0,
  is_home: 0,
} as Spot;

const sintraSpot = {
  id: 7,
  trip_id: 1,
  title: 'Palácio da Pena',
  category: 'Sehenswürdigkeit',
  lat: 38.7876,
  lng: -9.3906,
  image_url: '/demo/photo-sintra-palace.jpg',
  done: 0,
  is_home: 0,
} as Spot;

const demoSpots: Spot[] = [
  homeSpot,
  hotelSpot,
  casteloSpot,
  santaLuziaSpot,
  marketSpot,
  belemSpot,
  sintraSpot,
];

const demoTrackPoints: TrackPoint[] = [
  { lat: 38.7117, lng: -9.1268, recorded_at: '2026-05-02T09:00:00Z' },
  { lat: 38.7126, lng: -9.1292, recorded_at: '2026-05-02T09:10:00Z' },
  { lat: 38.7139, lng: -9.1334, recorded_at: '2026-05-02T09:24:00Z' },
  { lat: 38.711, lng: -9.138, recorded_at: '2026-05-02T09:41:00Z' },
  { lat: 38.7071, lng: -9.1459, recorded_at: '2026-05-02T09:58:00Z' },
] as TrackPoint[];

const demoExcursions: Excursion[] = [
  {
    id: 100,
    trip_id: 1,
    title: 'Anreise Zürich → Lissabon',
    role: 'arrival',
    transport_type: 'Flug',
    spot_ids: [homeSpot.id, hotelSpot.id],
    legs: [],
  } as unknown as Excursion,
  {
    id: 101,
    trip_id: 1,
    title: 'Altstadt-Spaziergang Alfama',
    role: null,
    transport_type: 'zu Fuß',
    departure_time: '09:30',
    arrival_time: '12:45',
    spot_ids: [hotelSpot.id, santaLuziaSpot.id, casteloSpot.id, marketSpot.id],
    legs: [],
  } as unknown as Excursion,
  {
    id: 102,
    trip_id: 1,
    title: 'Rückreise Lissabon → Zürich',
    role: 'departure',
    transport_type: 'Flug',
    spot_ids: [hotelSpot.id, homeSpot.id],
    legs: [],
  } as unknown as Excursion,
];

const demoHeaderMap = buildPosterHeaderMap({
  trip: demoTrip,
  spots: demoSpots,
  excursions: demoExcursions,
  trackPointsByTrackId: { 1: demoTrackPoints },
});

const demoHeader: PosterHeaderModel = {
  title: 'Lissabon Frühling',
  destination: 'Lissabon',
  countryCode: 'PT',
  countryName: 'Portugal',
  startDate: '2026-05-01',
  endDate: '2026-05-06',
  stats: {
    daysCount: 6,
    activeDaysCount: 5,
    placesCount: 6,
    photosCount: 6,
    toursCount: 3,
    tracksCount: 1,
    totalDistanceMeters: 18400,
  },
  schematicMap: demoHeaderMap,
};

const demoPhotos: PosterPhotoItem[] = [
  {
    key: 'p-1',
    photoId: 1,
    tripPhoto: null,
    diaryEntryId: 1,
    thumbUrl: '/demo/photo-tram-28.jpg',
    fullUrl: '/demo/photo-tram-28.jpg',
    caption: 'Tram 28 durch Alfama',
    effectiveTimestamp: '2026-05-02T10:15:00Z',
    locationName: 'Alfama',
    likeCount: 5,
    commentCount: 2,
    tiltIndex: 0,
    isHighlighted: false,
  },
  {
    key: 'p-2',
    photoId: 2,
    tripPhoto: null,
    diaryEntryId: 1,
    thumbUrl: '/demo/photo-pasteis-de-nata.jpg',
    fullUrl: '/demo/photo-pasteis-de-nata.jpg',
    caption: 'Noch warm aus dem Ofen!',
    effectiveTimestamp: '2026-05-02T11:30:00Z',
    locationName: 'Belém',
    likeCount: 8,
    commentCount: 1,
    tiltIndex: 1,
    isHighlighted: true,
  },
  {
    key: 'p-3',
    photoId: 3,
    tripPhoto: null,
    diaryEntryId: 1,
    thumbUrl: '/demo/photo-tejo-sunset.jpg',
    fullUrl: '/demo/photo-tejo-sunset.jpg',
    caption: 'Goldener Abend am Tejo',
    effectiveTimestamp: '2026-05-02T20:10:00Z',
    locationName: 'Cais do Sodré',
    likeCount: 11,
    commentCount: 3,
    tiltIndex: 2,
    isHighlighted: false,
  },
  {
    key: 'p-4',
    photoId: 4,
    tripPhoto: null,
    diaryEntryId: null,
    thumbUrl: '/demo/photo-azulejos-alfama.jpg',
    fullUrl: '/demo/photo-azulejos-alfama.jpg',
    caption: 'Azulejos in der Sonne',
    effectiveTimestamp: '2026-05-03T09:40:00Z',
    locationName: 'Alfama',
    likeCount: 3,
    commentCount: 0,
    tiltIndex: 3,
    isHighlighted: false,
  },
  {
    key: 'p-5',
    photoId: 5,
    tripPhoto: null,
    diaryEntryId: null,
    thumbUrl: '/demo/photo-sintra-palace.jpg',
    fullUrl: '/demo/photo-sintra-palace.jpg',
    caption: 'Farbenrausch in Sintra',
    effectiveTimestamp: '2026-05-04T13:20:00Z',
    locationName: 'Sintra',
    likeCount: 6,
    commentCount: 1,
    tiltIndex: 0,
    isHighlighted: false,
  },
  {
    key: 'p-6',
    photoId: 6,
    tripPhoto: null,
    diaryEntryId: null,
    thumbUrl: '/demo/spot-torre-de-belem.jpg',
    fullUrl: '/demo/spot-torre-de-belem.jpg',
    caption: 'Blick auf den Torre de Belém',
    effectiveTimestamp: '2026-05-05T15:00:00Z',
    locationName: 'Belém',
    likeCount: 4,
    commentCount: 0,
    tiltIndex: 1,
    isHighlighted: false,
  },
];

const demoBasecamp: PosterBasecampItem = {
  spot: hotelSpot,
  id: hotelSpot.id,
  title: hotelSpot.title,
  address: hotelSpot.address,
  startDate: '2026-05-01',
  endDate: '2026-05-06',
  nightsCount: 5,
  checkin: '15:00',
  checkout: '11:00',
  imageUrl: hotelSpot.image_url ?? undefined,
  documentAttachments: [],
  documentCount: 1,
  isHighlighted: false,
};

const demoDiary: PosterDiaryItem = {
  entry: {
    id: 1,
    trip_id: 1,
    date: '2026-05-02',
    title: 'Durch die Gassen von Alfama',
    content: '<p>Morgens noch ganz still, später Musik aus jedem zweiten Fenster.</p>',
    content_format: 'html',
    images: [],
    spot_ids: [casteloSpot.id],
    excursion_ids: [101],
    is_draft: 0,
    author_id: 1,
    editor_ids: [],
    created_at: '2026-05-02T21:00:00Z',
    updated_at: '2026-05-02T21:00:00Z',
  } as PosterDiaryItem['entry'],
  id: 1,
  date: '2026-05-02',
  title: 'Durch die Gassen von Alfama',
  excerpt:
    'Morgens noch ganz still, später Musik aus jedem zweiten Fenster. Vom Aussichtspunkt Santa Luzia schien der ganze Tejo zu glitzern…',
  isTruncated: true,
  authorUsername: 'Mia',
  authorAvatar: '🦊',
  linkedSpotIds: [casteloSpot.id],
  linkedExcursionIds: [101],
  photoIds: [1, 2, 3],
  isHighlighted: false,
};

const demoDiaryHighlighted: PosterDiaryItem = {
  ...demoDiary,
  id: 2,
  title: 'Frisch aktualisierter Eintrag',
  excerpt: 'Gerade von jemand anderem ergänzt — dezenter Live-Sync-Rahmen in Grün.',
  isTruncated: false,
  authorUsername: 'Leo',
  authorAvatar: '🐻',
  isHighlighted: true,
};

const demoTicket: PosterTicketItem = {
  scheduleItem: {
    id: 20,
    trip_id: 1,
    date: '2026-05-02',
    end_date: null,
    time: '09:30',
    end_time: '11:00',
    title: 'Fähre nach Cacilhas',
    location: 'Cais do Sodré',
    category: 'travel',
    done: 0,
    spot_id: null,
  } as PosterTicketItem['scheduleItem'],
  id: 20,
  date: '2026-05-02',
  endDate: null,
  time: '09:30',
  endTime: '11:00',
  title: 'Fähre nach Cacilhas',
  location: 'Cais do Sodré',
  category: 'travel',
  done: false,
  linkedSpotId: null,
  documentAttachments: [],
  documentCount: 2,
  isHighlighted: false,
};

const demoTicketDone: PosterTicketItem = {
  ...demoTicket,
  id: 21,
  time: '19:00',
  endTime: '21:00',
  title: 'Tisch im Time Out Market',
  location: 'Mercado da Ribeira',
  category: 'spot',
  done: true,
  documentCount: 0,
};

const demoSpotWithImage: PosterSpotItem = {
  spot: casteloSpot,
  id: casteloSpot.id,
  title: casteloSpot.title,
  category: casteloSpot.category,
  imageUrl: casteloSpot.image_url ?? undefined,
  done: true,
  isBasecamp: false,
  documentAttachments: [],
  documentCount: 1,
  isHighlighted: false,
};

const demoSpotIconOnly: PosterSpotItem = {
  spot: marketSpot,
  id: marketSpot.id,
  title: marketSpot.title,
  category: marketSpot.category,
  imageUrl: undefined,
  done: false,
  isBasecamp: false,
  documentAttachments: [],
  documentCount: 0,
  isHighlighted: false,
};

const demoTourVignette = buildPosterRouteVignette({
  stations: [hotelSpot, santaLuziaSpot, casteloSpot, marketSpot],
  tracks: [demoTrackPoints],
});

const demoTour: PosterTourItem = {
  excursion: demoExcursions[1],
  id: 101,
  title: 'Altstadt-Spaziergang Alfama',
  role: null,
  transportType: 'zu Fuß',
  departureTime: '09:30',
  arrivalTime: '12:45',
  done: false,
  stations: [hotelSpot, santaLuziaSpot, casteloSpot, marketSpot],
  bundledTracks: [{ id: 1 } as PosterTourItem['bundledTracks'][number]],
  vignette: demoTourVignette,
  distanceMeters: demoTourVignette?.distanceMeters ?? 3400,
  durationSeconds: 5400,
  documentAttachments: [],
  documentCount: 1,
  isHighlighted: false,
};

const demoTravelVignette = buildPosterRouteVignette({
  stations: [hotelSpot, sintraSpot],
});

const demoTravelTour: PosterTourItem = {
  excursion: {
    id: 103,
    trip_id: 1,
    title: 'Ausflug nach Sintra',
    role: 'onward',
    transport_type: 'Zug',
    spot_ids: [hotelSpot.id, sintraSpot.id],
    legs: [],
  } as unknown as Excursion,
  id: 103,
  title: 'Ausflug nach Sintra',
  role: 'onward',
  transportType: 'Zug',
  departureTime: '08:40',
  arrivalTime: '17:20',
  done: true,
  stations: [hotelSpot, sintraSpot],
  bundledTracks: [],
  vignette: demoTravelVignette,
  distanceMeters: 28500,
  durationSeconds: 2400,
  documentAttachments: [],
  documentCount: 0,
  isHighlighted: false,
};

const demoTrackVignette = buildPosterRouteVignette({
  tracks: [demoTrackPoints],
});

const demoTrack: PosterTrackItem = {
  track: {
    id: 1,
    trip_id: 1,
    started_at: '2026-05-02T09:00:00Z',
  } as PosterTrackItem['track'],
  id: 1,
  title: 'Morgenspaziergang zur Burg',
  startedAt: '2026-05-02T09:00:00Z',
  endedAt: '2026-05-02T09:58:00Z',
  authorUsername: 'Mia',
  authorAvatar: '🦊',
  hasPointsLoaded: true,
  vignette: demoTrackVignette,
  distanceMeters: demoTrackVignette?.distanceMeters ?? 2300,
  durationSeconds: 3480,
  isHighlighted: false,
};

const demoTrackNoPoints: PosterTrackItem = {
  ...demoTrack,
  id: 2,
  title: 'Hafenrunde (ohne Punkte)',
  hasPointsLoaded: false,
  vignette: null,
  distanceMeters: null,
  durationSeconds: null,
  authorUsername: 'Leo',
  authorAvatar: '🐻',
};

const demoNotes: PosterNoteItem[] = [
  {
    note: {
      id: 1,
      trip_id: 1,
      title: 'Navegante-Karte',
      content: 'Am Flughafen laden',
    } as PosterNoteItem['note'],
    id: 1,
    title: 'Navegante-Karte',
    excerpt: 'Am Flughafen direkt für Tram 28, Metro und Fähren aufladen.',
    isTruncated: false,
    tags: ['ÖPNV', 'Praxis'],
    documentAttachments: [],
    documentCount: 1,
    isHighlighted: false,
  },
  {
    note: {
      id: 2,
      trip_id: 1,
      title: 'Bequeme Schuhe',
      content: 'Viele Hügel',
    } as PosterNoteItem['note'],
    id: 2,
    title: 'Bequeme Schuhe',
    excerpt: 'Das Kopfsteinpflaster in Alfama ist bei Sonne ziemlich glatt.',
    isTruncated: false,
    tags: ['Packtipp'],
    documentAttachments: [],
    documentCount: 0,
    isHighlighted: true,
  },
];

const demoLuggage: PosterLuggageCornerModel = {
  notes: demoNotes,
  spots: [demoSpotWithImage, demoSpotIconOnly],
  tours: [demoTravelTour],
  photos: demoPhotos,
  totalCount: demoNotes.length + 2 + 1 + demoPhotos.length,
  isEmpty: false,
};

const meta: Meta = {
  title: 'Poster/Paket 2a – Bausteine',
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Visuelles Showcase für alle isolierten Bausteine aus Issue #1055 Paket 2a (Retro-Candy-Pastell-Tokens, Fredoka-Display-Font, SVG-Routenkarte, Polaroids, Postkarten, Tickets, Sticker, Basislager-Stempel, Touren-/Track-Vignetten & Reisegepäck-Ecke). Light/Dark Mode oben über die Backgrounds-Toolbar umschalten.',
      },
    },
  },
};

export default meta;
type Story = StoryObj;

function showcaseComponents() {
  return {
    PosterHeader,
    PosterPolaroidStack,
    PosterPostcardCard,
    PosterTicketCard,
    PosterSpotSticker,
    PosterBasecampStamp,
    PosterTourVignette,
    PosterTrackVignette,
    PosterLuggageCorner,
  };
}

export const AlleBausteineShowcase: Story = {
  render: () => ({
    components: showcaseComponents(),
    setup() {
      const photosExpanded = ref(false);
      const luggageExpanded = ref(false);
      const lastEvent = ref('Noch kein Klick — probier Karten, Pins oder +2 Fotos aus.');

      function report(label: string) {
        lastEvent.value = `Letzter Klick: ${label}`;
      }

      return {
        demoHeader,
        demoBasecamp,
        demoPhotos,
        demoDiary,
        demoTicket,
        demoTicketDone,
        demoSpotWithImage,
        demoSpotIconOnly,
        demoTour,
        demoTrack,
        demoLuggage,
        photosExpanded,
        luggageExpanded,
        lastEvent,
        report,
      };
    },
    template: `
      <div
        style="
          max-width: 980px;
          margin: 0 auto;
          padding: var(--space-lg);
          border-radius: var(--radius-xl-squircle);
          corner-shape: squircle;
          border: 1.5px solid var(--color-poster-border);
          background: var(--color-poster-canvas);
          color: var(--color-poster-ink);
          display: flex;
          flex-direction: column;
          gap: var(--space-xl);
        "
      >
        <div
          style="
            padding: var(--space-xs) var(--space-md);
            border-radius: var(--radius-pill);
            background: var(--color-poster-paper);
            border: 1px solid var(--color-poster-border);
            font-size: var(--font-size-xs);
            color: var(--color-poster-ink-muted);
          "
        >
          {{ lastEvent }}
        </div>

        <PosterHeader :header="demoHeader" @select-spot="(id) => report('Karten-Pin #' + id)" />

        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: var(--space-lg); align-items: start;">
          <PosterBasecampStamp :item="demoBasecamp" @select="(i) => report('Basislager: ' + i.title)" />
          <PosterPostcardCard :item="demoDiary" @select="(i) => report('Postkarte: ' + i.title)" />
          <PosterTicketCard :item="demoTicket" @select="(i) => report('Ticket: ' + i.title)" />
          <PosterTicketCard :item="demoTicketDone" @select="(i) => report('Ticket: ' + i.title)" />
        </div>

        <div style="display: flex; flex-wrap: wrap; gap: var(--space-sm); align-items: center;">
          <PosterSpotSticker :item="demoSpotWithImage" @select="(i) => report('Sticker: ' + i.title)" />
          <PosterSpotSticker :item="demoSpotIconOnly" @select="(i) => report('Sticker: ' + i.title)" />
          <PosterSpotSticker :item="demoSpotWithImage" compact @select="(i) => report('Sticker (kompakt): ' + i.title)" />
        </div>

        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: var(--space-lg); align-items: start;">
          <PosterTourVignette :item="demoTour" @select="(i) => report('Tour: ' + i.title)" />
          <PosterTrackVignette :item="demoTrack" @select="(i) => report('Track: ' + i.title)" />
        </div>

        <PosterPolaroidStack
          :photos="demoPhotos"
          :preview-photos="demoPhotos.slice(0, 4)"
          :hidden-photo-count="2"
          :expanded="photosExpanded"
          @select-photo="(p) => report('Foto: ' + (p.caption || p.key))"
          @toggle-expand="photosExpanded = !photosExpanded; report('Polaroid-Stapel: ' + (photosExpanded ? 'offen' : 'geschlossen'))"
        />

        <PosterLuggageCorner
          :luggage="demoLuggage"
          :photos-expanded="luggageExpanded"
          @select-note="(n) => report('Notiz: ' + n.title)"
          @select-spot="(s) => report('Gepäck-Ort: ' + s.title)"
          @select-tour="(t) => report('Gepäck-Tour: ' + t.title)"
          @select-photo="(p) => report('Gepäck-Foto: ' + (p.caption || p.key))"
          @toggle-photos-expand="luggageExpanded = !luggageExpanded"
        />
      </div>
    `,
  }),
};

export const HeaderUndRoutenkarte: Story = {
  render: () => ({
    components: { PosterHeader },
    setup() {
      return { demoHeader };
    },
    template: `
      <div style="max-width: 920px; padding: var(--space-md); background: var(--color-poster-canvas); border-radius: var(--radius-lg-squircle); corner-shape: squircle;">
        <PosterHeader :header="demoHeader">
          <template #actions>
            <span style="padding: var(--space-2xs) var(--space-sm); border-radius: var(--radius-pill); background: var(--color-poster-paper); border: 1px solid var(--color-poster-border); font-size: var(--font-size-xs); font-weight: 600;">
              Slot: #actions
            </span>
          </template>
        </PosterHeader>
      </div>
    `,
  }),
};

export const PolaroidStapel: Story = {
  render: () => ({
    components: { PosterPolaroidStack },
    setup() {
      const expanded = ref(false);
      return { demoPhotos, expanded };
    },
    template: `
      <div style="max-width: 780px; padding: var(--space-lg); background: var(--color-poster-canvas); border-radius: var(--radius-lg-squircle); corner-shape: squircle;">
        <PosterPolaroidStack
          :photos="demoPhotos"
          :preview-photos="demoPhotos.slice(0, 4)"
          :hidden-photo-count="2"
          :expanded="expanded"
          @toggle-expand="expanded = !expanded"
        />
      </div>
    `,
  }),
};

export const ErinnerungsKarten: Story = {
  render: () => ({
    components: { PosterBasecampStamp, PosterPostcardCard, PosterTicketCard, PosterSpotSticker },
    setup() {
      return {
        demoBasecamp,
        demoDiary,
        demoDiaryHighlighted,
        demoTicket,
        demoTicketDone,
        demoSpotWithImage,
        demoSpotIconOnly,
      };
    },
    template: `
      <div style="max-width: 820px; padding: var(--space-lg); background: var(--color-poster-canvas); border-radius: var(--radius-lg-squircle); corner-shape: squircle; display: flex; flex-direction: column; gap: var(--space-lg);">
        <PosterBasecampStamp :item="demoBasecamp" />
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: var(--space-md);">
          <PosterPostcardCard :item="demoDiary" />
          <PosterPostcardCard :item="demoDiaryHighlighted" />
        </div>
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: var(--space-md);">
          <PosterTicketCard :item="demoTicket" />
          <PosterTicketCard :item="demoTicketDone" />
        </div>
        <div style="display: flex; flex-wrap: wrap; gap: var(--space-sm);">
          <PosterSpotSticker :item="demoSpotWithImage" />
          <PosterSpotSticker :item="demoSpotIconOnly" />
          <PosterSpotSticker :item="demoSpotWithImage" compact />
        </div>
      </div>
    `,
  }),
};

export const TourenUndTracks: Story = {
  render: () => ({
    components: { PosterTourVignette, PosterTrackVignette },
    setup() {
      return { demoTour, demoTravelTour, demoTrack, demoTrackNoPoints };
    },
    template: `
      <div style="max-width: 820px; padding: var(--space-lg); background: var(--color-poster-canvas); border-radius: var(--radius-lg-squircle); corner-shape: squircle; display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: var(--space-md); align-items: start;">
        <PosterTourVignette :item="demoTour" />
        <PosterTourVignette :item="demoTravelTour" />
        <PosterTrackVignette :item="demoTrack" />
        <PosterTrackVignette :item="demoTrackNoPoints" />
      </div>
    `,
  }),
};

export const ReisegepaeckEcke: Story = {
  render: () => ({
    components: { PosterLuggageCorner },
    setup() {
      const photosExpanded = ref(false);
      return { demoLuggage, photosExpanded };
    },
    template: `
      <div style="max-width: 900px; padding: var(--space-lg); background: var(--color-poster-canvas); border-radius: var(--radius-lg-squircle); corner-shape: squircle;">
        <PosterLuggageCorner
          :luggage="demoLuggage"
          :photos-expanded="photosExpanded"
          @toggle-photos-expand="photosExpanded = !photosExpanded"
        />
      </div>
    `,
  }),
};

export const MobileSchmal: Story = {
  render: () => ({
    components: showcaseComponents(),
    setup() {
      const photosExpanded = ref(false);
      return {
        demoHeader,
        demoBasecamp,
        demoDiary,
        demoTicket,
        demoSpotWithImage,
        demoTour,
        demoTrack,
        demoPhotos,
        photosExpanded,
      };
    },
    template: `
      <div
        style="
          width: 360px;
          max-width: 100%;
          padding: var(--space-sm);
          border-radius: var(--radius-lg-squircle);
          corner-shape: squircle;
          border: 1.5px solid var(--color-poster-border);
          background: var(--color-poster-canvas);
          display: flex;
          flex-direction: column;
          gap: var(--space-md);
        "
      >
        <PosterHeader :header="demoHeader" />
        <PosterBasecampStamp :item="demoBasecamp" />
        <PosterPostcardCard :item="demoDiary" />
        <PosterTicketCard :item="demoTicket" />
        <PosterSpotSticker :item="demoSpotWithImage" />
        <PosterTourVignette :item="demoTour" />
        <PosterTrackVignette :item="demoTrack" />
        <PosterPolaroidStack
          :photos="demoPhotos"
          :preview-photos="demoPhotos.slice(0, 4)"
          :hidden-photo-count="2"
          :expanded="photosExpanded"
          compact
          @toggle-expand="photosExpanded = !photosExpanded"
        />
      </div>
    `,
  }),
};
