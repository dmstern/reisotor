// Dummy-Datensatz für den backend-losen Demo-Build (Issue #172) - angelehnt an
// backend/src/db/seedDemo.ts (ein Trip, zwei Nutzer:innen, Daten in allen Bereichen), aber als
// reine TS-Objekte passend zu api/types.ts statt SQL-Zeilen. Relative Daten (heute ± n Tage) wie
// im Backend-Seed, damit die Demo immer aktuell wirkt.
import type {
  Budget,
  BudgetExpense,
  BudgetTransfer,
  DiaryEntry,
  Excursion,
  Note,
  PackingItem,
  PhotoComment,
  ScheduleItem,
  ShoppingItem,
  Spot,
  TodoItem,
  TripPhoto,
  User,
} from '../api/types';
// Statisches Asset aus public/demo/ Lissabon-Panorama für den Demo-Build
const baseUrl =
  typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL ? import.meta.env.BASE_URL : '/';
const demoTripBanner = `${baseUrl}demo/lissabon.jpg`;
const demoHotelAlfamaImage = `${baseUrl}demo/spot-hotel-alfama.jpg`;
const demoSantaLuziaImage = `${baseUrl}demo/spot-santa-luzia.jpg`;
const demoCasteloImage = `${baseUrl}demo/spot-castelo-de-sao-jorge.jpg`;
const demoComercioImage = `${baseUrl}demo/spot-praca-do-comercio.jpg`;
const demoMarketImage = `${baseUrl}demo/spot-time-out-market.jpg`;
const demoBelemImage = `${baseUrl}demo/spot-torre-de-belem.jpg`;
const demoTram28Image = `${baseUrl}demo/photo-tram-28.jpg`;
const demoPasteisImage = `${baseUrl}demo/photo-pasteis-de-nata.jpg`;
const demoTejoSunsetImage = `${baseUrl}demo/photo-tejo-sunset.jpg`;
const demoAzulejosImage = `${baseUrl}demo/photo-azulejos-alfama.jpg`;
const demoSintraPalaceImage = `${baseUrl}demo/photo-sintra-palace.jpg`;

export interface DemoTrip {
  id: number;
  name: string;
  destination: string;
  start_date: string;
  end_date: string;
  maps_link: string;
  lat: number;
  lng: number;
  image_url: string;
  packing_category_required: number;
  weather_model: string;
}

export interface DemoDataSet {
  user: User;
  partner: User;
  user3: User;
  users: User[];
  trip: DemoTrip;
  spots: Spot[];
  schedule: ScheduleItem[];
  excursions: Excursion[];
  budgets: Budget[];
  budgetExpenses: BudgetExpense[];
  budgetTransfers: BudgetTransfer[];
  packing: PackingItem[];
  shopping: ShoppingItem[];
  todos: TodoItem[];
  notes: Note[];
  diary: DiaryEntry[];
  spotLikes: Array<{ id: number; spot_id: number; user_id: number }>;
  spotComments: Array<{
    id: number;
    spot_id: number;
    author_id: number;
    content: string;
    created_at: string;
  }>;
  excursionLikes: Array<{ id: number; idea_id: number; user_id: number }>;
  excursionComments: Array<{
    id: number;
    idea_id: number;
    author_id: number;
    content: string;
    created_at: string;
  }>;
  diaryLikes: Array<{ id: number; entry_id: number; user_id: number }>;
  diaryComments: Array<{
    id: number;
    entry_id: number;
    author_id: number;
    content: string;
    created_at: string;
  }>;
  photos: TripPhoto[];
  photoComments: PhotoComment[];
}

export function createDemoData(baseDate: Date = new Date()): DemoDataSet {
  const addDays = (days: number): string => {
    const targetDate = new Date(baseDate);
    targetDate.setDate(targetDate.getDate() + days);
    return targetDate.toISOString().slice(0, 10);
  };

  const nowIso = baseDate.toISOString();

  const DEMO_USER: User = {
    id: 1,
    username: 'Mia',
    avatar: '🦊',
    email: 'mia@example.com',
    is_admin: true,
    must_change_password: false,
    last_login_at: nowIso,
  };
  const DEMO_PARTNER: User = {
    id: 2,
    username: 'Amari',
    avatar: '🐼',
    email: 'jo@example.com',
    is_admin: false,
    must_change_password: false,
    last_login_at: addDays(-2),
  };
  const DEMO_USER_3: User = {
    id: 3,
    username: 'Alex',
    avatar: '🐱',
    email: 'alex@example.com',
    is_admin: false,
    must_change_password: false,
    last_login_at: null,
  };
  const DEMO_USERS: User[] = [DEMO_USER, DEMO_PARTNER, DEMO_USER_3];

  const DEMO_TRIP = {
    id: 1,
    name: 'Sommerurlaub Lissabon',
    destination: 'Lissabon, Portugal',
    start_date: addDays(3),
    end_date: addDays(10),
    maps_link: 'https://maps.google.com/?q=Lissabon',
    lat: 38.7223,
    lng: -9.1393,
    image_url: demoTripBanner,
    packing_category_required: 0,
    weather_model: 'ecmwf_ifs025',
  };

  const DEMO_SPOTS: Spot[] = [
    {
      id: 1,
      trip_id: 1,
      title: 'Hotel Alfama',
      image_url: demoHotelAlfamaImage,
      category: 'Unterkunft',
      note: 'Zentrale Lage im Altstadtviertel Alfama, Klimaanlage vorhanden.',
      note_format: 'plain',
      maps_link: 'https://maps.google.com/?q=Alfama+Lissabon',
      lat: 38.72,
      lng: -9.12,
      created_by: 1,
      is_home: 0,
      address: 'Rua de São Pedro 12, 1100-590 Lisboa',
      start_date: addDays(3),
      end_date: addDays(10),
      checkin: '15:00',
      checkout: '11:00',
      contact: '+351 21 000 0000',
      amount: 560,
      paid_by_user_id: 1,
      budget_expense_id: null,
      done: 0,
    },
    {
      id: 2,
      trip_id: 1,
      title: 'Torre de Belém',
      image_url: demoBelemImage,
      category: 'Sehenswürdigkeit',
      note: 'Unbedingt früh morgens, wird schnell voll.',
      note_format: 'plain',
      maps_link: 'https://maps.google.com/?q=Torre+de+Belem',
      lat: 38.6916,
      lng: -9.2159,
      created_by: 2,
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
    },
    {
      id: 3,
      trip_id: 1,
      title: 'Time Out Market',
      image_url: demoMarketImage,
      category: 'Restaurant',
      note: 'Gute Auswahl für beide.',
      note_format: 'plain',
      maps_link: null,
      lat: 38.7069,
      lng: -9.1459,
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
    },
    {
      id: 4,
      trip_id: 1,
      title: 'Flughafen BER',
      image_url: null,
      category: 'Flughafen',
      note: null,
      note_format: 'plain',
      maps_link: null,
      lat: 52.3667,
      lng: 13.5033,
      created_by: 1,
      is_home: 1,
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
    },
    {
      id: 5,
      trip_id: 1,
      title: 'Flughafen LIS',
      image_url: null,
      category: 'Flughafen',
      note: null,
      note_format: 'plain',
      maps_link: null,
      lat: 38.7742,
      lng: -9.1342,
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
    },
    {
      id: 6,
      trip_id: 1,
      title: 'Praça do Comércio',
      image_url: demoComercioImage,
      category: 'Sehenswürdigkeit',
      note: null,
      note_format: 'plain',
      maps_link: null,
      lat: 38.7055,
      lng: -9.133,
      created_by: 3,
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
    },
    {
      id: 7,
      trip_id: 1,
      title: 'Castelo de São Jorge',
      image_url: demoCasteloImage,
      category: 'Sehenswürdigkeit',
      note: 'Tolle Aussicht.',
      note_format: 'plain',
      maps_link: null,
      lat: 38.718,
      lng: -9.138,
      created_by: 3,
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
    },
    {
      id: 8,
      trip_id: 1,
      title: 'Miradouro de Santa Luzia',
      image_url: demoSantaLuziaImage,
      category: 'Aussichtspunkt',
      note: 'Wunderschöner Panoramablick über die roten Ziegeldächer der Alfama bis zum Tejo.',
      note_format: 'plain',
      maps_link: 'https://maps.google.com/?q=Miradouro+de+Santa+Luzia',
      lat: 38.713,
      lng: -9.127,
      created_by: 2,
      is_home: 0,
      address: 'Largo Santa Luzia, 1100-487 Lisboa',
      start_date: null,
      end_date: null,
      checkin: null,
      checkout: null,
      contact: null,
      amount: null,
      paid_by_user_id: null,
      budget_expense_id: null,
      done: 0,
    },
  ];

  const DEMO_SCHEDULE: ScheduleItem[] = [
    {
      id: 1,
      trip_id: 1,
      date: addDays(4),
      end_date: null,
      time: '09:00',
      end_time: '11:00',
      title: 'Torre de Belém besichtigen',
      note: null,
      location: null,
      maps_link: null,
      lat: null,
      lng: null,
      category: 'excursion',
      spot_id: 2,
      idea_id: null,
    },
    {
      id: 2,
      trip_id: 1,
      date: addDays(5),
      end_date: null,
      time: '19:00',
      end_time: null,
      title: 'Abendessen im Time Out Market',
      note: null,
      location: null,
      maps_link: null,
      lat: null,
      lng: null,
      category: 'other',
      spot_id: 3,
      idea_id: null,
    },
  ];

  const DEMO_EXCURSIONS: Excursion[] = [
    {
      id: 1,
      trip_id: 1,
      title: 'Tagestour Sintra',
      image_url: null,
      note: 'Mit dem Zug ab Rossio, ca. 40 Minuten.',
      note_format: 'plain',
      date: addDays(6),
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
    },
    {
      id: 2,
      trip_id: 1,
      title: 'Hinflug',
      image_url: null,
      note: 'Flug TP533',
      note_format: 'plain',
      date: addDays(3),
      created_by: 1,
      spot_ids: [4, 5],
      done: 0,
      role: 'arrival',
      transport_type: 'Flugzeug',
      departure_time: '14:00',
      arrival_time: '16:30',
      checkin_info: 'Terminal 1',
      amount: null,
      paid_by_user_id: null,
      luggage: null,
      seat: '12A, 12B',
      ticket_link: null,
      budget_expense_id: null,
    },
    {
      id: 3,
      trip_id: 1,
      title: 'Panoramatour Alfama & Belém',
      image_url: null,
      note: 'Rundgang vom Aussichtspunkt über die Burg hinunter zum Tejo und mit der historischen Tram weiter nach Belém.',
      note_format: 'plain',
      date: addDays(4),
      created_by: 1,
      spot_ids: [1, 8, 7, 6, 3, 2],
      legs: [
        {
          id: 1,
          position: 0,
          from_spot_id: 1,
          to_spot_id: 8,
          transport_type: 'Zu Fuß',
          departure_time: '09:30',
          arrival_time: '09:45',
          checkin_info: null,
          seat: null,
          luggage: null,
          ticket_link: null,
          note: 'Durch die kleinen Gassen bergauf',
          amount: null,
          paid_by_user_id: null,
          budget_expense_id: null,
          route_geometry:
            '[[38.72,-9.12],[38.7192,-9.1215],[38.7185,-9.1232],[38.7171,-9.1248],[38.7155,-9.1259],[38.7142,-9.1265],[38.713,-9.127]]',
          distance_meters: 1100,
          duration_seconds: 900,
          routing_profile: 'foot-walking',
        },
        {
          id: 2,
          position: 1,
          from_spot_id: 8,
          to_spot_id: 7,
          transport_type: 'Zu Fuß',
          departure_time: '10:30',
          arrival_time: '10:45',
          checkin_info: null,
          seat: null,
          luggage: null,
          ticket_link: null,
          note: 'Weiter zur Festungsmauer',
          amount: null,
          paid_by_user_id: null,
          budget_expense_id: null,
        },
        {
          id: 3,
          position: 2,
          from_spot_id: 7,
          to_spot_id: 6,
          transport_type: 'Straßenbahn',
          departure_time: '12:00',
          arrival_time: '12:20',
          checkin_info: null,
          seat: 'Tram 28',
          luggage: null,
          ticket_link: null,
          note: 'Historische Tram bergab',
          amount: 3.1,
          paid_by_user_id: 1,
          budget_expense_id: null,
        },
        {
          id: 4,
          position: 3,
          from_spot_id: 6,
          to_spot_id: 3,
          transport_type: 'Zu Fuß',
          departure_time: '13:30',
          arrival_time: '13:45',
          checkin_info: null,
          seat: null,
          luggage: null,
          ticket_link: null,
          note: 'Flaniermeile am Flussufer',
          amount: null,
          paid_by_user_id: null,
          budget_expense_id: null,
        },
        {
          id: 5,
          position: 4,
          from_spot_id: 3,
          to_spot_id: 2,
          transport_type: 'Straßenbahn',
          departure_time: '15:15',
          arrival_time: '15:40',
          checkin_info: null,
          seat: 'Linie 15E',
          luggage: null,
          ticket_link: null,
          note: 'Mit der Tram direkt nach Belém',
          amount: 3.1,
          paid_by_user_id: 2,
          budget_expense_id: null,
        },
      ],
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
    },
    {
      id: 4,
      trip_id: 1,
      title: 'Alfama Spaziergang',
      image_url: null,
      note: 'Durch die kleinen Gassen',
      note_format: 'plain',
      date: addDays(4),
      created_by: 3,
      spot_ids: [1, 7],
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
    },
    {
      id: 5,
      trip_id: 1,
      title: 'Innenstadt',
      image_url: null,
      note: 'Praça do Comércio und Umgebung',
      note_format: 'plain',
      date: addDays(5),
      created_by: 3,
      spot_ids: [6, 3],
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
    },
    {
      id: 6,
      trip_id: 1,
      title: 'Rückflug',
      image_url: null,
      note: 'Flug TP532',
      note_format: 'plain',
      date: addDays(10),
      created_by: 1,
      spot_ids: [5, 4],
      done: 0,
      role: 'departure',
      transport_type: 'Flugzeug',
      departure_time: '09:00',
      arrival_time: '13:30',
      checkin_info: null,
      amount: null,
      paid_by_user_id: null,
      luggage: null,
      seat: '14C, 14D',
      ticket_link: null,
      budget_expense_id: null,
    },
  ];

  const DEMO_BUDGETS: Budget[] = [
    { id: 1, trip_id: 1, name: 'Gemeinsame Kasse', owner_id: null, target_amount: 1200 },
  ];
  const DEMO_BUDGET_EXPENSES: BudgetExpense[] = [
    {
      id: 1,
      trip_id: 1,
      title: 'Anzahlung Apartment',
      category: 'Unterkunft',
      amount: 200,
      paid_by_user_id: 1,
      date: addDays(-10),
      note: null,
      budget_id: 1,
    },
    {
      id: 2,
      trip_id: 1,
      title: 'Zugtickets Sintra',
      category: 'Mobilität vor Ort',
      amount: 24,
      paid_by_user_id: 2,
      date: addDays(-2),
      note: null,
      budget_id: 1,
    },
    {
      id: 3,
      trip_id: 1,
      title: 'Kaffee & Pastéis de Nata',
      category: 'Essen & Trinken',
      amount: 15,
      paid_by_user_id: 3,
      date: addDays(1),
      note: null,
      budget_id: 1,
    },
  ];
  const DEMO_BUDGET_TRANSFERS: BudgetTransfer[] = [];

  const DEMO_PACKING: PackingItem[] = [
    {
      id: 1,
      trip_id: 1,
      category: 'Kleidung',
      subcategory: null,
      label: 'Badesachen',
      quantity: 2,
      laid_out_count: 0,
      packed_count: 0,
      owner_id: null,
    },
    {
      id: 2,
      trip_id: 1,
      category: 'Dokumente',
      subcategory: null,
      label: 'Personalausweis',
      quantity: 2,
      laid_out_count: 2,
      packed_count: 1,
      owner_id: null,
    },
    {
      id: 3,
      trip_id: 1,
      category: 'Technik',
      subcategory: null,
      label: 'Ladekabel',
      quantity: 1,
      laid_out_count: 0,
      packed_count: 0,
      owner_id: 1,
    },
    {
      id: 4,
      trip_id: 1,
      category: 'Kleidung',
      subcategory: null,
      label: 'Sonnenhut',
      quantity: 1,
      laid_out_count: 0,
      packed_count: 0,
      owner_id: 3,
    },
  ];

  const DEMO_SHOPPING: ShoppingItem[] = [
    {
      id: 1,
      trip_id: 1,
      label: 'Sonnencreme',
      assigned_to_user_id: 2,
      checked: 0,
      link: null,
      note: null,
      shop: null,
      period: 'before',
    },
    {
      id: 2,
      trip_id: 1,
      label: 'Reiseadapter',
      assigned_to_user_id: 1,
      checked: 1,
      link: null,
      note: null,
      shop: null,
      period: 'before',
    },
    {
      id: 3,
      trip_id: 1,
      label: 'Snacks für die Reise',
      assigned_to_user_id: 3,
      checked: 0,
      link: null,
      note: null,
      shop: null,
      period: 'before',
    },
  ];

  const DEMO_TODOS: TodoItem[] = [
    {
      id: 1,
      trip_id: 1,
      title: 'Reisepässe auf Gültigkeit prüfen',
      assigned_to_user_id: 1,
      due_date: addDays(-4),
      period: 'before',
      priority: 'high',
      note: 'Muss mind. 6 Monate über das Rückreisedatum hinaus gültig sein',
      done: 1,
    },
    {
      id: 2,
      trip_id: 1,
      title: 'Auslandskrankenversicherung abschließen',
      assigned_to_user_id: 2,
      due_date: addDays(-2),
      period: 'before',
      priority: 'medium',
      note: 'Versicherungsschein als PDF unter Dokumente hinterlegen',
      done: 1,
    },
    {
      id: 3,
      trip_id: 1,
      title: 'Online-Check-in für Hinflug durchführen',
      assigned_to_user_id: 1,
      due_date: addDays(0),
      period: 'before',
      priority: 'high',
      note: 'Öffnet 24 Stunden vor Abflug auf der Airline-Website',
      done: 0,
    },
    {
      id: 4,
      trip_id: 1,
      title: 'Pflanzen gießen & Nachbarn Schlüssel geben',
      assigned_to_user_id: 2,
      due_date: addDays(0),
      period: 'before',
      priority: 'high',
      note: 'Blumen auf dem Balkon gießen und Briefkasten leeren',
      done: 0,
    },
    {
      id: 5,
      trip_id: 1,
      title: 'Viva-Viagem-Karten an Metrostation aufladen',
      assigned_to_user_id: 3,
      due_date: addDays(1),
      period: 'during',
      priority: 'medium',
      note: 'Am Fahrkartenautomaten am Flughafen oder Rossio-Bahnhof',
      done: 0,
    },
    {
      id: 6,
      trip_id: 1,
      title: 'Tickets für Mosteiro dos Jerónimos vorab buchen',
      assigned_to_user_id: 1,
      due_date: addDays(2),
      period: 'during',
      priority: 'medium',
      note: 'Zeitfenster-Tickets sichern, um langes Anstehen zu vermeiden',
      done: 0,
    },
    {
      id: 7,
      trip_id: 1,
      title: 'Pastéis de Belém frisch für die Familie besorgen',
      assigned_to_user_id: 2,
      due_date: addDays(8),
      period: 'during',
      priority: 'low',
      note: 'Am Abreisetag frisch in der Antiga Confeitaria de Belém holen',
      done: 0,
    },
  ];

  const DEMO_NOTES: Note[] = [
    {
      id: 1,
      trip_id: 1,
      title: 'Packliste-Ideen',
      content: 'Nicht vergessen: Steckdosenadapter, Regenjacke für den Abend.',
      tags: [],
      content_format: 'plain',
      created_by: 1,
      created_at: nowIso,
      updated_at: null,
      is_draft: 0,
    },
  ];

  const DEMO_DIARY: DiaryEntry[] = [
    {
      id: 1,
      trip_id: 1,
      author_id: 1,
      title: 'Ankunft',
      content: 'Nach der Landung direkt in die Altstadt - schon jetzt ein toller erster Eindruck.',
      content_format: 'plain',
      images: [],
      date: addDays(3),
      created_at: nowIso,
      updated_at: null,
      excursion_ids: [],
      spot_ids: [],
      editor_ids: [],
      is_draft: 0,
    },
  ];

  const DEMO_SPOT_LIKES = [
    { id: 1, spot_id: 2, user_id: 3 },
    { id: 2, spot_id: 2, user_id: 2 },
  ];
  const DEMO_SPOT_COMMENTS = [
    {
      id: 1,
      spot_id: 2,
      author_id: 3,
      content: 'Da will ich unbedingt hin!',
      created_at: nowIso,
    },
  ];

  const DEMO_EXCURSION_LIKES = [
    { id: 1, idea_id: 1, user_id: 2 },
    { id: 2, idea_id: 3, user_id: 3 },
  ];
  const DEMO_EXCURSION_COMMENTS = [
    {
      id: 1,
      idea_id: 1,
      author_id: 2,
      content: 'Klingt super!',
      created_at: nowIso,
    },
    {
      id: 2,
      idea_id: 3,
      author_id: 2,
      content: 'Die Route ist perfekt für den ersten vollen Tag!',
      created_at: nowIso,
    },
  ];

  const DEMO_DIARY_LIKES = [{ id: 1, entry_id: 1, user_id: 3 }];
  const DEMO_DIARY_COMMENTS = [
    {
      id: 1,
      entry_id: 1,
      author_id: 3,
      content: 'Toller Start!',
      created_at: nowIso,
    },
  ];

  const userById = new Map(DEMO_USERS.map((user) => [user.id, user]));

  const makeDemoPhoto = (params: {
    id: number;
    url: string;
    originalName: string;
    caption: string;
    dayOffset: number;
    time: string;
    uploadedBy: number;
    guestVisible: 0 | 1;
    lat: number;
    lng: number;
    locationName: string;
    sourceType: TripPhoto['source_type'];
    links: TripPhoto['links'];
    downloaded: boolean;
    likeCount: number;
    liked: boolean;
    commentCount: number;
  }): TripPhoto => {
    const date = addDays(3 + params.dayOffset);
    const ts = `${date}T${params.time}.000Z`;
    const uploader = userById.get(params.uploadedBy) ?? DEMO_USER;
    return {
      id: params.id,
      trip_id: 1,
      filename: `demo-photo-${params.originalName}`,
      thumb_filename: null,
      original_name: params.originalName,
      mime_type: 'image/jpeg',
      size_bytes: 210_000,
      sha256: null,
      original_sha256: null,
      width: 1152,
      height: 864,
      caption: params.caption,
      taken_at: ts,
      taken_at_manual: 0,
      lat: params.lat,
      lng: params.lng,
      altitude: null,
      location_name: params.locationName,
      location_resolved_at: ts,
      source_type: params.sourceType,
      guest_visible: params.guestVisible,
      uploaded_by: params.uploadedBy,
      created_at: ts,
      updated_at: null,
      deleted_at: null,
      uploader_username: uploader.username,
      uploader_avatar: uploader.avatar,
      url: params.url,
      thumb_url: params.url,
      has_thumb: true,
      downloaded: params.downloaded,
      downloaded_at: params.downloaded ? ts : null,
      like_count: params.likeCount,
      liked: params.liked,
      comment_count: params.commentCount,
      links: params.links,
      effective_date: date,
      effective_timestamp: ts,
      date_source: 'exif',
    };
  };

  const DEMO_PHOTOS: TripPhoto[] = [
    makeDemoPhoto({
      id: 1,
      url: demoTripBanner,
      originalName: 'lissabon-panorama.jpg',
      caption: 'Erster Blick über Lissabon kurz nach der Ankunft',
      dayOffset: 0,
      time: '17:45:00',
      uploadedBy: 1,
      guestVisible: 1,
      lat: 38.7139,
      lng: -9.1394,
      locationName: 'Baixa, Lissabon',
      sourceType: 'diary',
      links: [
        {
          id: 1,
          domain: 'diary',
          entity_id: 1,
          title: 'Ankunft',
          date: addDays(3),
          category: null,
        },
      ],
      downloaded: true,
      likeCount: 2,
      liked: false,
      commentCount: 1,
    }),
    makeDemoPhoto({
      id: 2,
      url: demoHotelAlfamaImage,
      originalName: 'hotel-alfama.jpg',
      caption: 'Unser Hotel mitten in der Altstadt von Alfama',
      dayOffset: 0,
      time: '15:30:00',
      uploadedBy: 1,
      guestVisible: 0,
      lat: 38.72,
      lng: -9.12,
      locationName: 'Alfama, Lissabon',
      sourceType: 'spots',
      links: [
        {
          id: 2,
          domain: 'spots',
          entity_id: 1,
          title: 'Hotel Alfama',
          date: null,
          category: 'Unterkunft',
        },
      ],
      downloaded: true,
      likeCount: 1,
      liked: false,
      commentCount: 0,
    }),
    makeDemoPhoto({
      id: 3,
      url: demoSantaLuziaImage,
      originalName: 'miradouro-santa-luzia.jpg',
      caption: 'Abendlicht am Miradouro de Santa Luzia',
      dayOffset: 0,
      time: '19:15:00',
      uploadedBy: 2,
      guestVisible: 1,
      lat: 38.713,
      lng: -9.127,
      locationName: 'Alfama, Lissabon',
      sourceType: 'diary',
      links: [
        {
          id: 1,
          domain: 'diary',
          entity_id: 1,
          title: 'Ankunft',
          date: addDays(3),
          category: null,
        },
        {
          id: 3,
          domain: 'spots',
          entity_id: 8,
          title: 'Miradouro de Santa Luzia',
          date: null,
          category: 'Aussichtspunkt',
        },
      ],
      downloaded: true,
      likeCount: 2,
      liked: true,
      commentCount: 1,
    }),
    makeDemoPhoto({
      id: 4,
      url: demoTram28Image,
      originalName: 'tram-28-alfama.jpg',
      caption: 'Die legendäre gelbe Tram 28 schlängelt sich durch Alfama',
      dayOffset: 1,
      time: '10:20:00',
      uploadedBy: 2,
      guestVisible: 1,
      lat: 38.7118,
      lng: -9.1292,
      locationName: 'Alfama, Lissabon',
      sourceType: 'album',
      links: [
        {
          id: 4,
          domain: 'ideas',
          entity_id: 3,
          title: 'Panoramatour Alfama & Belém',
          date: addDays(4),
          category: null,
        },
      ],
      downloaded: false,
      likeCount: 1,
      liked: true,
      commentCount: 0,
    }),
    makeDemoPhoto({
      id: 5,
      url: demoAzulejosImage,
      originalName: 'azulejos-alfama.jpg',
      caption: 'Wunderschöne Azulejo-Fassade mit Bougainvillea',
      dayOffset: 1,
      time: '11:45:00',
      uploadedBy: 3,
      guestVisible: 0,
      lat: 38.7124,
      lng: -9.1281,
      locationName: 'Alfama, Lissabon',
      sourceType: 'album',
      links: [],
      downloaded: false,
      likeCount: 0,
      liked: false,
      commentCount: 0,
    }),
    makeDemoPhoto({
      id: 6,
      url: demoCasteloImage,
      originalName: 'castelo-sao-jorge.jpg',
      caption: 'Rundgang auf der Mauer vom Castelo de São Jorge',
      dayOffset: 1,
      time: '14:10:00',
      uploadedBy: 1,
      guestVisible: 1,
      lat: 38.718,
      lng: -9.138,
      locationName: 'Alfama, Lissabon',
      sourceType: 'spots',
      links: [
        {
          id: 5,
          domain: 'spots',
          entity_id: 7,
          title: 'Castelo de São Jorge',
          date: null,
          category: 'Sehenswürdigkeit',
        },
      ],
      downloaded: true,
      likeCount: 0,
      liked: false,
      commentCount: 0,
    }),
    makeDemoPhoto({
      id: 7,
      url: demoMarketImage,
      originalName: 'time-out-market.jpg',
      caption: 'Abendessen-Spot im Time Out Market',
      dayOffset: 1,
      time: '19:45:00',
      uploadedBy: 2,
      guestVisible: 0,
      lat: 38.7069,
      lng: -9.1459,
      locationName: 'Cais do Sodré, Lissabon',
      sourceType: 'spots',
      links: [
        {
          id: 6,
          domain: 'spots',
          entity_id: 3,
          title: 'Time Out Market',
          date: null,
          category: 'Restaurant',
        },
      ],
      downloaded: true,
      likeCount: 1,
      liked: true,
      commentCount: 1,
    }),
    makeDemoPhoto({
      id: 8,
      url: demoPasteisImage,
      originalName: 'pasteis-de-nata.jpg',
      caption: 'Kaffeepause mit frischen Pastéis de Nata & Zimt',
      dayOffset: 2,
      time: '09:30:00',
      uploadedBy: 1,
      guestVisible: 1,
      lat: 38.6975,
      lng: -9.2032,
      locationName: 'Belém, Lissabon',
      sourceType: 'album',
      links: [],
      downloaded: true,
      likeCount: 2,
      liked: false,
      commentCount: 1,
    }),
    makeDemoPhoto({
      id: 9,
      url: demoBelemImage,
      originalName: 'torre-de-belem.jpg',
      caption: 'Morgens am Torre de Belém bevor es voll wird',
      dayOffset: 2,
      time: '10:35:00',
      uploadedBy: 3,
      guestVisible: 1,
      lat: 38.6916,
      lng: -9.2159,
      locationName: 'Belém, Lissabon',
      sourceType: 'spots',
      links: [
        {
          id: 7,
          domain: 'spots',
          entity_id: 2,
          title: 'Torre de Belém',
          date: null,
          category: 'Sehenswürdigkeit',
        },
      ],
      downloaded: false,
      likeCount: 0,
      liked: false,
      commentCount: 0,
    }),
    makeDemoPhoto({
      id: 10,
      url: demoTejoSunsetImage,
      originalName: 'tejo-sonnenuntergang.jpg',
      caption: 'Goldener Sonnenuntergang mit Blick auf die Ponte 25 de Abril',
      dayOffset: 2,
      time: '20:40:00',
      uploadedBy: 2,
      guestVisible: 0,
      lat: 38.7042,
      lng: -9.1525,
      locationName: 'Cais do Sodré, Lissabon',
      sourceType: 'album',
      links: [],
      downloaded: false,
      likeCount: 0,
      liked: false,
      commentCount: 0,
    }),
    makeDemoPhoto({
      id: 11,
      url: demoComercioImage,
      originalName: 'praca-do-comercio.jpg',
      caption: 'Sonniger Vormittag auf der Praça do Comércio',
      dayOffset: 3,
      time: '11:15:00',
      uploadedBy: 1,
      guestVisible: 0,
      lat: 38.7055,
      lng: -9.133,
      locationName: 'Baixa, Lissabon',
      sourceType: 'spots',
      links: [
        {
          id: 8,
          domain: 'spots',
          entity_id: 6,
          title: 'Praça do Comércio',
          date: null,
          category: 'Sehenswürdigkeit',
        },
      ],
      downloaded: true,
      likeCount: 0,
      liked: false,
      commentCount: 0,
    }),
    makeDemoPhoto({
      id: 12,
      url: demoSintraPalaceImage,
      originalName: 'palacio-da-pena-sintra.jpg',
      caption: 'Tagesausflug nach Sintra: Palácio da Pena in der Sonne',
      dayOffset: 4,
      time: '13:20:00',
      uploadedBy: 3,
      guestVisible: 0,
      lat: 38.7876,
      lng: -9.3906,
      locationName: 'Sintra, Portugal',
      sourceType: 'album',
      links: [],
      downloaded: false,
      likeCount: 0,
      liked: false,
      commentCount: 0,
    }),
  ];

  const DEMO_PHOTO_COMMENTS: PhotoComment[] = [
    {
      id: 1,
      photo_id: 1,
      author_id: 2,
      author_username: DEMO_PARTNER.username,
      author_avatar: DEMO_PARTNER.avatar,
      content: 'Was für eine Aussicht zum Start!',
      created_at: `${addDays(3)}T18:10:00.000Z`,
      updated_at: null,
      like_count: 0,
      liked: false,
    },
    {
      id: 2,
      photo_id: 3,
      author_id: 3,
      author_username: DEMO_USER_3.username,
      author_avatar: DEMO_USER_3.avatar,
      content: 'Die Farben sind einfach perfekt!',
      created_at: `${addDays(3)}T19:55:00.000Z`,
      updated_at: null,
      like_count: 1,
      liked: false,
    },
    {
      id: 3,
      photo_id: 7,
      author_id: 1,
      author_username: DEMO_USER.username,
      author_avatar: DEMO_USER.avatar,
      content: 'Unbedingt nochmal hin!',
      created_at: `${addDays(4)}T20:00:00.000Z`,
      updated_at: null,
      like_count: 0,
      liked: false,
    },
    {
      id: 4,
      photo_id: 8,
      author_id: 2,
      author_username: DEMO_PARTNER.username,
      author_avatar: DEMO_PARTNER.avatar,
      content: 'Beste Pause des ganzen Urlaubs!',
      created_at: `${addDays(5)}T09:42:00.000Z`,
      updated_at: null,
      like_count: 0,
      liked: false,
    },
  ];

  return {
    user: DEMO_USER,
    partner: DEMO_PARTNER,
    user3: DEMO_USER_3,
    users: DEMO_USERS,
    trip: DEMO_TRIP,
    spots: DEMO_SPOTS,
    schedule: DEMO_SCHEDULE,
    excursions: DEMO_EXCURSIONS,
    budgets: DEMO_BUDGETS,
    budgetExpenses: DEMO_BUDGET_EXPENSES,
    budgetTransfers: DEMO_BUDGET_TRANSFERS,
    packing: DEMO_PACKING,
    shopping: DEMO_SHOPPING,
    todos: DEMO_TODOS,
    notes: DEMO_NOTES,
    diary: DEMO_DIARY,
    spotLikes: DEMO_SPOT_LIKES,
    spotComments: DEMO_SPOT_COMMENTS,
    excursionLikes: DEMO_EXCURSION_LIKES,
    excursionComments: DEMO_EXCURSION_COMMENTS,
    diaryLikes: DEMO_DIARY_LIKES,
    diaryComments: DEMO_DIARY_COMMENTS,
    photos: DEMO_PHOTOS,
    photoComments: DEMO_PHOTO_COMMENTS,
  };
}

const defaultData = createDemoData();
export const DEMO_USER = defaultData.user;
export const DEMO_PARTNER = defaultData.partner;
export const DEMO_USER_3 = defaultData.user3;
export const DEMO_USERS = defaultData.users;
export const DEMO_TRIP = defaultData.trip;
export const DEMO_SPOTS = defaultData.spots;
export const DEMO_SCHEDULE = defaultData.schedule;
export const DEMO_EXCURSIONS = defaultData.excursions;
export const DEMO_BUDGETS = defaultData.budgets;
export const DEMO_BUDGET_EXPENSES = defaultData.budgetExpenses;
export const DEMO_BUDGET_TRANSFERS = defaultData.budgetTransfers;
export const DEMO_PACKING = defaultData.packing;
export const DEMO_SHOPPING = defaultData.shopping;
export const DEMO_TODOS = defaultData.todos;
export const DEMO_NOTES = defaultData.notes;
export const DEMO_DIARY = defaultData.diary;
export const DEMO_SPOT_LIKES = defaultData.spotLikes;
export const DEMO_SPOT_COMMENTS = defaultData.spotComments;
export const DEMO_EXCURSION_LIKES = defaultData.excursionLikes;
export const DEMO_EXCURSION_COMMENTS = defaultData.excursionComments;
export const DEMO_DIARY_LIKES = defaultData.diaryLikes;
export const DEMO_DIARY_COMMENTS = defaultData.diaryComments;
export const DEMO_PHOTOS = defaultData.photos;
export const DEMO_PHOTO_COMMENTS = defaultData.photoComments;
