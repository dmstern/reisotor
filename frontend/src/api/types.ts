import type { IconDef } from '../utils/icon';

export interface User {
  id: number;
  username: string;
  avatar: string;
  email?: string | null;
  /** Eine noch unbestätigte E-Mail-Adresse nach Anforderung einer E-Mail-Änderung */
  pending_email?: string | null;
  /** Admin-Rechte (Issue #224): Zugriff auf Nutzerverwaltung und Datensicherung. */
  is_admin?: boolean;
  /** Pflicht zur Passwortänderung (Issue #224): gesetzt bei Erst-Anlegung mit Standard-Passwort. */
  must_change_password?: boolean;
  /** Eingeschränkter Modus (Issue #96, REGISTRATION_MODE=restricted): kein Datei-Upload, max. 1
   *  selbst angelegter Urlaub, max. 3 Mitglieder in einem selbst angelegten Urlaub.
   *  Hinweis: `is_restricted` ist ein Alias für `restricted` in der Admin-Nutzerliste. */
  restricted?: boolean;
  is_restricted?: boolean;
  /** Ob die E-Mail-Adresse des Nutzers bestätigt ist (Double-Opt-In). */
  is_email_verified?: boolean;
  /** Zeitpunkt des letzten erfolgreichen Logins (ISO-8601 String) */
  last_login_at?: string | null;
  /** Ob das Benutzerkonto von einem Admin gesperrt wurde */
  is_locked?: boolean;
}

export interface AdminResetPasswordResult {
  temporaryPassword: string;
  resetUrl: string;
  emailSent: boolean;
  username: string;
  message: string;
}

export interface AdminMessage {
  id: number;
  type: string;
  name: string | null;
  email: string | null;
  username: string | null;
  message: string;
  status: 'unread' | 'read' | 'resolved';
  created_at: string;
  matchedUser?: {
    id: number;
    username: string;
    is_email_verified: boolean;
  } | null;
}

export interface AdminSettings {
  registration: {
    registrationMode: 'off' | 'full' | 'restricted';
    requireEmailVerification: boolean;
    contactAdminEnabled: boolean;
  };
  legal: {
    operatorName: string;
    operatorAddress: string;
    contactEmail: string;
    contactPhone: string;
    hostingLocation: string;
    hostingProviderName: string;
    hostingProviderAddress: string;
  };
  geo: {
    isOrsApiKeySet: boolean;
    photonApiUrl: string;
    nominatimApiUrl: string;
    nominatimEnabled: boolean;
    overpassApiUrl?: string;
    overpassEnabled?: boolean;
  };
  email: {
    smtpHost: string;
    smtpPort: number;
    smtpSecure: boolean;
    smtpUser: string;
    isSmtpPassSet: boolean;
    smtpFrom: string;
    appUrl: string;
  };
  feedback: {
    githubRepo: string;
    isGithubTokenSet: boolean;
    feedbackRelayForwarding: boolean;
    feedbackRelayUrl: string;
  };
  push: {
    vapidPublicKey: string;
    isVapidPrivateKeySet: boolean;
    vapidSubject: string;
  };
}

export interface UpdateAdminSettingsPayload {
  registration?: Partial<AdminSettings['registration']>;
  legal?: Partial<AdminSettings['legal']>;
  geo?: Partial<AdminSettings['geo']> & { orsApiKey?: string; clearOrsApiKey?: boolean };
  email?: Partial<AdminSettings['email']> & { smtpPass?: string; clearSmtpPass?: boolean };
  feedback?: Partial<AdminSettings['feedback']> & {
    githubToken?: string;
    clearGithubToken?: boolean;
  };
  push?: Partial<AdminSettings['push']> & { vapidPrivateKey?: string; clearVapidKeys?: boolean };
}

export type TripRole = 'admin' | 'member' | 'guest';

export type InviteLinkRole = 'member' | 'guest';

export interface TripMemberSummary {
  id: number;
  username: string;
  avatar: string;
  role?: TripRole;
}

export interface TripMember {
  id: number;
  username: string;
  avatar: string;
  role: TripRole;
}

export interface TripInviteLink {
  role: InviteLinkRole;
  enabled: boolean;
  token: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface InvitePreview {
  trip_id: number;
  trip_name: string;
  destination: string | null;
  start_date: string | null;
  end_date: string | null;
  image_url: string | null;
  role: InviteLinkRole;
  already_member: boolean;
  current_role: TripRole | null;
  member_cap_reached: boolean;
}

export interface InviteJoinResult {
  trip_id: number;
  role: TripRole;
  already_member: boolean;
  upgraded: boolean;
}

export interface TripStats {
  spots: number;
  tours: number;
  diary: number;
  packing_packed: number;
  packing_total: number;
  photos_total?: number;
  photos_not_downloaded?: number;
}

export interface Trip {
  id: number;
  name: string;
  destination: string | null;
  start_date: string | null;
  end_date: string | null;
  maps_link: string | null;
  lat: number | null;
  lng: number | null;
  image_url: string | null;
  packing_category_required: number;
  weather_model: string;
  /** Standard-Sichtbarkeit neuer Tagebucheinträge, Spots & Touren für Gäste (0 = Opt-in, 1 = standardmäßig sichtbar). */
  default_guest_visible?: 0 | 1;
  country_code?: string | null;
  country_name?: string | null;
  /** Ob alle Mitglieder des Urlaubs im eingeschränkten Modus sind (Issue #96, Sponsor-Prinzip) – steuert den
   *  3-Mitglieder-Deckel in TripPermissionsSettings.vue. */
  owner_restricted?: boolean;
  /** Ob die aktuell eingeloggte Person diesen Urlaub selbst angelegt hat (für das 1-Urlaub-Limit im Basis-Konto). */
  created_by_me?: boolean;
  /** Eigene Rolle im Urlaub ('admin' | 'member' | 'guest') – von GET /trips & /trips/:id geliefert. */
  my_role?: TripRole;
  /** Mitglieder (Mitreisende) dieses Urlaubs – von GET /trips & /trips/:id geliefert. */
  members?: TripMemberSummary[];
  /** Kompakte Übersichtszähler (Spots, Touren, Tagebuch, Packliste) – von GET /trips & /trips/:id geliefert. */
  stats?: TripStats;
  /** Anzahl ungelesener Benachrichtigungen (Aktivitäten anderer + Erinnerungen) – von GET /trips & /trips/:id geliefert. */
  unread_notifications?: number;
}

export interface ChangelogGroup {
  title: string;
  notes: string[];
}

export interface BaseRelease {
  version: string;
  date: string;
  notes: string[];
  groups?: ChangelogGroup[];
}

export interface ChangelogEntry {
  version: string;
  date: string;
  notes: string[];
  groups?: ChangelogGroup[];
  baseRelease?: BaseRelease;
}

/** GET /build-info (backend/src/routes/buildInfo.ts). `environment` kommt aus der
 *  instanzspezifischen APP_ENV-Backend-Env-Var (Default 'production') – das Frontend wird für
 *  Staging und Produktion identisch gebaut (siehe .github/workflows/ci.yml), kann die
 *  Umgebung also nicht aus einem Build-Time-Wert erkennen, siehe Issue #219. */
export interface BuildInfo {
  version: string | null;
  minClientVersion?: string | null;
  ref: string | null;
  builtAt: string | null;
  changelog: ChangelogEntry | null;
  repoUrl: string;
  hostingLocation: string;
  environment: string;
}

export interface LegalOperator {
  name: string | null;
  address: string | null;
  email: string | null;
  phone: string | null;
}

export interface LegalHostingProvider {
  name: string | null;
  address: string | null;
}

export interface LegalServicesConfig {
  photonUrl: string;
  isCustomPhoton: boolean;
  nominatimEnabled: boolean;
  nominatimUrl: string;
  isCustomNominatim: boolean;
  overpassEnabled?: boolean;
  overpassUrl?: string;
  isCustomOverpass?: boolean;
  orsConfigured: boolean;
  githubFeedbackConfigured: boolean;
  feedbackRelayEnabled?: boolean;
  pushConfigured: boolean;
}

export interface LegalConfig {
  operator: LegalOperator;
  hasOperatorInfo: boolean;
  hostingProvider: LegalHostingProvider;
  services: LegalServicesConfig;
  hostingLocation: string;
}

export const DEFAULT_LEGAL_CONFIG: LegalConfig = {
  operator: {
    name: null,
    address: null,
    email: null,
    phone: null,
  },
  hasOperatorInfo: false,
  hostingProvider: {
    name: null,
    address: null,
  },
  services: {
    photonUrl: 'https://photon.komoot.io/api/',
    isCustomPhoton: false,
    nominatimEnabled: true,
    nominatimUrl: 'https://nominatim.openstreetmap.org/search',
    isCustomNominatim: false,
    overpassEnabled: true,
    overpassUrl: 'https://overpass-api.de/api/interpreter',
    isCustomOverpass: false,
    orsConfigured: false,
    githubFeedbackConfigured: false,
    feedbackRelayEnabled: true,
    pushConfigured: false,
  },
  hostingLocation: 'Berlin',
};

/** Gemeinsame Rechtskonfiguration für die statische GitHub-Pages-Landingpage (LandingView.vue)
 *  und die GitHub-Pages-Live-Demo (demo/demoClient.ts) – Single Source of Truth. */
export const DEMO_LEGAL_CONFIG: LegalConfig = {
  operator: {
    name: 'Daniel Morgenstern',
    address: null,
    email: 'reisotor@ruebenherz.de',
    phone: null,
  },
  hasOperatorInfo: true,
  hostingProvider: {
    name: null,
    address: null,
  },
  services: {
    photonUrl: 'https://photon.komoot.io/api/',
    isCustomPhoton: false,
    nominatimEnabled: true,
    nominatimUrl: 'https://nominatim.openstreetmap.org/search',
    isCustomNominatim: false,
    overpassEnabled: true,
    overpassUrl: 'https://overpass-api.de/api/interpreter',
    isCustomOverpass: false,
    orsConfigured: false,
    githubFeedbackConfigured: true,
    feedbackRelayEnabled: false,
    pushConfigured: true,
  },
  hostingLocation: 'GitHub Pages',
};

export type ScheduleCategory =
  'trip' | 'excursion' | 'todo' | 'travel' | 'spot' | 'diary' | 'other';

/** Zeitraum, in dem ein Einkaufs-/ToDo-Eintrag erledigt werden soll: vor oder während des Urlaubs. */
export type Period = 'before' | 'during';

export interface ScheduleItem {
  id: number;
  trip_id: number;
  date: string;
  end_date: string | null;
  time: string | null;
  end_time: string | null;
  title: string;
  note: string | null;
  location: string | null;
  maps_link: string | null;
  lat: number | null;
  lng: number | null;
  category: ScheduleCategory;
  /** Optionale Orts-Referenz auf einen Spot (#800: rein informativ für den Termin). */
  spot_id: number | null;
  /** Veraltet (nur noch für Migration/Abwärtskompatibilität im Backend): Touren erscheinen direkt. */
  idea_id: number | null;
  /** Veraltet (nur noch für Migration): wird von manuellen Terminen nicht mehr genutzt. */
  auto_created?: number | boolean | null;
  /** Veraltet (nur noch für Migration): wird von manuellen Terminen nicht mehr genutzt. */
  user_modified?: number | boolean | null;
  /** Ob der Termin als erledigt / besucht markiert wurde */
  done?: number | boolean | null;
}

/** Vereinheitlichte Darstellung für die Kalenderansicht (#800: direkte Kalender-Projektion):
 *  - 'schedule': ein echter, manuell angelegter Kalender-Termin (+ Termin, öffnet Detail-Modal)
 *  - 'trip', 'todo', 'excursion', 'travel', 'spot', 'diary': direkt projizierte Domänen-Objekte
 *    (Klick springt direkt zur Ursprungs-Ansicht, rechts wird ein →-Pfeil angezeigt). */
export interface CalendarEntry {
  key: string;
  kind: 'schedule' | 'trip' | 'todo' | 'excursion' | 'travel' | 'spot' | 'diary';
  date: string;
  endDate: string;
  time: string | null;
  endTime: string | null;
  title: string;
  note: string | null;
  location: string | null;
  /** Voller Orts-String für Kalender-Exporte (.ics / Google / Outlook), z. B. Spot-Titel + Adresse auch bei identischem Termin-Titel. */
  exportLocation?: string | null;
  category: ScheduleCategory;
  icon?: string;
  iconDef?: IconDef;
  ideaId: number | null;
  spotId: number | null;
  spotDateId?: number | null;
  todoId: number | null;
  diaryEntryId?: number | null;
  scheduleItem: ScheduleItem | null;
  done: boolean;
}

export interface PackingItem {
  id: number;
  trip_id: number;
  category: string | null;
  /** Unterkategorie innerhalb der Kategorie, z. B. "Outfit Tag 1" innerhalb "Kleidung". */
  subcategory: string | null;
  label: string;
  /** Wie viele Exemplare insgesamt eingepackt werden sollen (Standard 1). */
  quantity: number;
  /** Wie viele der `quantity` Exemplare bereits rausgelegt sind – umfasst auch bereits eingepackte
   *  Exemplare (laid_out_count >= packed_count), da etwas Eingepacktes vorher rausgelegt wurde. */
  laid_out_count: number;
  /** Wie viele der `quantity` Exemplare bereits eingepackt sind. */
  packed_count: number;
  owner_id: number | null;
  /** Nur clientseitig gesetzt (api/client.ts's optimistische Antwort auf ein offline gequeutes
   *  POST/PUT, siehe api/offline.ts) - dieses Objekt wurde offline angelegt/bearbeitet und wartet
   *  noch auf den nächsten erfolgreichen Sync-Versuch (stores/connectivity.ts). Nie vom Backend
   *  gesetzt. */
  _pending?: boolean;
}

/** Rolle einer Tour, die eigentlich eine Reise-Etappe ist (#176: ersetzt die frühere eigene
 *  travel_items-Tabelle) – für die Karten-Fokussierung auf den Urlaubsort ("Urlaubsfokus") muss die
 *  App wissen, welche Seite (Von/Nach) zuhause ist und welche zum Urlaubsziel gehört. `null`/
 *  `undefined` = normale Tour ohne Transportmittel-Kontext. */
export type IdeaRole = 'arrival' | 'departure' | 'onward';

export interface ExcursionLeg {
  id?: number;
  position: number;
  from_spot_id: number;
  to_spot_id: number;
  transport_type?: string | null;
  departure_time?: string | null;
  arrival_time?: string | null;
  checkin_info?: string | null;
  seat?: string | null;
  luggage?: string | null;
  ticket_link?: string | null;
  note?: string | null;
  amount?: number | null;
  paid_by_user_id?: number | null;
  budget_expense_id?: number | null;
  route_geometry?: string | null;
  distance_meters?: number | null;
  duration_seconds?: number | null;
  routing_profile?: string | null;
}

export interface RouteResult {
  coordinates: [number, number][];
  distance_meters: number;
  duration_seconds: number;
  profile: string;
}

export interface DirectionsResponse {
  supported: boolean;
  reason?: string;
  details?: string;
  routes: RouteResult[];
}

export interface Excursion {
  id: number;
  trip_id: number;
  title: string;
  image_url: string | null;
  note: string | null;
  note_format: string;
  /** Optionales Datum: gesetzt = "geplant" (im Kalender eingeplant), ungesetzt = "in Planung". */
  date: string | null;
  created_by: number | null;
  /** Spots dieser Tour, in Reihenfolge (Duplikate erlaubt, z. B. Start UND Ende am selben Ort bei
   *  einem Rundgang) – seit Unterkunft/Reise-Orte längst normale Spots sind, ist eine Tour-Station
   *  IMMER ein echter Spot (siehe Migrationskommentar in db/index.ts). Reihenfolge/Mehrfachbesuch
   *  lassen sich per Drag&Drop im Touren-Formular editieren (SpotOrderPicker.vue,
   *  ExcursionsView.vue); TourAssignDropdown.vue bietet daneben einen schnelleren Weg, einen Spot
   *  ohne Reihenfolge einer Tour zuzuordnen. Bei gesetzter `role` (siehe unten) mindestens zwei
   *  Stationen (Von/Nach). */
  spot_ids: number[];
  legs?: ExcursionLeg[];
  /** Unabhängig von `date`/geplant: explizit als tatsächlich unternommen markiert, auch für
   *  spontane, nie geplante Touren nutzbar (siehe stores/excursions.ts's setDone()). */
  done: 0 | 1;
  // Transportmittel-Kontext (#176) - macht aus einer normalen Tour eine ehemalige Reise-Etappe
  // (Anreise/Abreise/Weiterreise). role gesetzt => mindestens zwei spot_ids (Von/Nach), alle anderen
  // Felder bleiben bei einer normalen Tour null.
  role: IdeaRole | null;
  transport_type: string | null;
  departure_time: string | null;
  arrival_time: string | null;
  checkin_info: string | null;
  amount: number | null;
  paid_by_user_id: number | null;
  luggage: string | null;
  seat: string | null;
  ticket_link: string | null;
  budget_expense_id: number | null;
  /** Ob diese Tour für Gäste im Lesemodus sichtbar ist (0 = Nur Reisegruppe, 1 = Auch für Gäste). */
  guest_visible?: 0 | 1;
  /** Nur clientseitig gesetzt, siehe PackingItem._pending oben. */
  _pending?: boolean;
}

export interface ExcursionLike {
  id: number;
  idea_id: number;
  user_id: number;
}

export interface ExcursionComment {
  id: number;
  idea_id: number;
  author_id: number;
  author_username?: string;
  author_avatar?: string;
  content: string;
  created_at: string;
  updated_at?: string | null;
  like_count?: number;
  liked?: boolean | number;
}

/** 'private' (Standard beim Start) ist nur für die aufzeichnende Person sichtbar, 'shared' für alle
 *  Trip-Mitglieder, 'guests' zusätzlich auch für Gäste (Lesemodus). */
export type TrackVisibility = 'private' | 'shared' | 'guests';

/** Eine Standort-Aufzeichnungs-Sitzung ("wo war ich wirklich?", stores/trackRecording.ts) – im
 *  Gegensatz zum rein ephemeren Live-Standort (stores/liveSync.ts's memberPositions) tatsächlich
 *  persistiert, siehe backend/src/routes/tracks.ts. */
export interface LocationTrack {
  id: number;
  trip_id: number;
  user_id: number;
  author_username?: string;
  author_avatar?: string;
  excursion_id: number | null;
  title: string | null;
  visibility: TrackVisibility;
  started_at: string;
  /** null = Aufzeichnung läuft noch. */
  ended_at: string | null;
  /** Grund für das Beenden: 'completed' = regulär durch Nutzer, 'aborted' = automatisch abgebrochen */
  end_reason?: 'completed' | 'aborted' | null;
  /** Nur clientseitig gesetzt, siehe PackingItem._pending oben. */
  _pending?: boolean;
}

export interface TrackPoint {
  id: number;
  track_id: number;
  lat: number;
  lng: number;
  recorded_at: string;
  accuracy: number | null;
  altitude?: number | null;
}

/** #176: KEIN eigener Backend-Endpunkt mehr (travel_items/routes/travel.ts entfallen) - eine
 *  "Reise-Etappe" ist seitdem einfach eine Excursion mit gesetzter `role` und genau zwei
 *  `spot_ids` (Von/Nach). Dieses Shape bleibt aber als gemeinsame, abgeleitete Sicht bestehen
 *  (siehe utils/deriveTravelItems.ts), damit die vielen bestehenden Verbraucher (TripMap.vue,
 *  ExcursionCard.vue, calendarEntries.ts, dayStations.ts, excursionStations.ts,
 *  travelDerivedLocations.ts, BudgetView.vue, DashboardView.vue, ScheduleView.vue) unverändert
 *  weiterlaufen, statt jeweils einzeln auf Excursion+Spot umgestellt zu werden. */
export interface TravelItem {
  id: number;
  trip_id: number;
  title: string;
  type: string | null;
  from_location: string | null;
  to_location: string | null;
  date: string | null;
  departure_time: string | null;
  arrival_time: string | null;
  checkin_info: string | null;
  amount: number | null;
  paid_by_user_id: number | null;
  luggage: string | null;
  seat: string | null;
  link: string | null;
  note: string | null;
  note_format: string;
  budget_expense_id: number | null;
  from_maps_link: string | null;
  from_lat: number | null;
  from_lng: number | null;
  to_maps_link: string | null;
  to_lat: number | null;
  to_lng: number | null;
  role: IdeaRole | null;
  from_place_id: number | null;
  to_place_id: number | null;
  done?: boolean;
  legs?: ExcursionLeg[];
}

export interface SpotDateEntry {
  id: number;
  trip_id: number;
  spot_id: number;
  date: string;
  done: 0 | 1;
  created_at?: string;
}

export type SpotVeganStatus = 'only' | 'yes';
export type SpotWheelchairStatus = 'yes' | 'limited';

export interface Spot {
  id: number;
  trip_id: number;
  title: string;
  image_url: string | null;
  /** Freitext-Kategorie (Combobox mit Vorschlägen, siehe utils/spotCategory.ts). */
  category: string | null;
  note: string | null;
  note_format: string;
  maps_link: string | null;
  lat: number | null;
  lng: number | null;
  created_by: number | null;
  /** Heimat-Seite eines Orts (Flughafen/Bahnhof/Zuhause/…), unabhängig von der Kategorie – ein
   *  Flughafen kann sowohl der heimische Abflughafen als auch der Zielflughafen sein. Nur als
   *  Von/Nach-Station einer Tour mit gesetzter role relevant, bei gewöhnlichen Spots ungenutzt/0. */
  is_home: 0 | 1;
  // Zusatzfelder für Spots der Kategorie "Unterkunft" (ehemals eigene Accommodation-Tabelle, siehe
  // Migrationskommentar in db/index.ts) – bei anderen Kategorien einfach null/ungenutzt.
  address: string | null;
  start_date: string | null;
  end_date: string | null;
  checkin: string | null;
  checkout: string | null;
  contact: string | null;
  amount: number | null;
  paid_by_user_id: number | null;
  budget_expense_id: number | null;
  link?: string | null;
  /** Veganes Angebot (#976): 'only' = Rein vegan, 'yes' = Vegane Optionen, null = keine Angabe. */
  vegan?: SpotVeganStatus | null;
  /** Barrierefreiheit (#977): 'yes' = Barrierefrei, 'limited' = Teilweise barrierefrei, null = keine Angabe. */
  wheelchair?: SpotWheelchairStatus | null;
  /** Direkte Besuchstage des Spots (#800: Tabelle spot_dates). */
  dates?: SpotDateEntry[];
  /** Unabhängig von Besuchstagen: explizit als tatsächlich besucht markiert (#800). */
  done: 0 | 1;
  /** Ob dieser Spot für Gäste im Lesemodus sichtbar ist (0 = Nur Reisegruppe, 1 = Auch für Gäste). */
  guest_visible?: 0 | 1;
  /** Nur clientseitig gesetzt, siehe PackingItem._pending oben. */
  _pending?: boolean;
}

export interface SpotLike {
  id: number;
  spot_id: number;
  user_id: number;
}

export interface SpotComment {
  id: number;
  spot_id: number;
  author_id: number;
  author_username?: string;
  author_avatar?: string;
  content: string;
  created_at: string;
  updated_at?: string | null;
  like_count?: number;
  liked?: boolean | number;
}

export interface BudgetExpense {
  id: number;
  trip_id: number;
  title: string;
  category: string | null;
  amount: number;
  paid_by_user_id: number | null;
  date: string | null;
  note: string | null;
  budget_id: number;
}

/** Ein Budget ist entweder persönlich (owner_id gesetzt) oder geteilt (owner_id null)
 *  und trägt optional ein Gesamtziel (target_amount). */
export interface Budget {
  id: number;
  trip_id: number;
  name: string;
  owner_id: number | null;
  target_amount: number | null;
}

export interface BudgetTransfer {
  id: number;
  trip_id: number;
  from_user_id: number;
  to_user_id: number;
  amount: number;
  date: string | null;
  note: string | null;
}

export interface ShoppingItem {
  id: number;
  trip_id: number;
  label: string;
  assigned_to_user_id: number | null;
  checked: 0 | 1;
  link: string | null;
  note: string | null;
  shop: string | null;
  period: Period | null;
  /** Nur clientseitig gesetzt, siehe PackingItem._pending oben. */
  _pending?: boolean;
}

export type TodoPriority = 'low' | 'medium' | 'high';

export interface TodoItem {
  id: number;
  trip_id: number;
  title: string;
  assigned_to_user_id: number | null;
  due_date: string | null;
  period?: Period | null;
  priority: TodoPriority;
  note: string | null;
  done: 0 | 1;
  /** Nur clientseitig gesetzt, siehe PackingItem._pending oben. */
  _pending?: boolean;
}

export interface Note {
  id: number;
  trip_id: number;
  title: string | null;
  content: string;
  content_format: string;
  created_by: number | null;
  created_at: string;
  updated_at: string | null;
  /** Entwurf, nur für created_by sichtbar (#89) - siehe DraftBadge/isDraft-Handling in NotesView.vue. */
  is_draft: 0 | 1;
  /** Freitext-Tags (#1056) - kommt als echtes Array aus der API (routes/notes.ts' toNoteDto). */
  tags: string[];
  /** Nur clientseitig gesetzt, siehe PackingItem._pending oben. */
  _pending?: boolean;
}

export interface NoteLike {
  id: number;
  note_id: number;
  user_id: number;
}

export interface NoteComment {
  id: number;
  note_id: number;
  author_id: number;
  author_username?: string;
  author_avatar?: string;
  content: string;
  created_at: string;
  updated_at?: string | null;
  like_count?: number;
  liked?: boolean | number;
}

export interface DiaryImageItem {
  url: string;
  original_name?: string;
  /** Optionales Einzel-Foto-Flag: false = für Gäste ausgeblendet („Nur Reisegruppe“), Standard/true = erbt vom Eintrag. */
  guest_visible?: boolean;
}

export type DiaryImage = string | DiaryImageItem;

export interface DiaryEntry {
  id: number;
  trip_id: number;
  author_id: number;
  author_username?: string;
  author_avatar?: string;
  title: string | null;
  content: string;
  content_format: string;
  images: DiaryImage[];
  /** Frei änderbares Datum des Eintrags (YYYY-MM-DD) - unabhängig von created_at, siehe DiaryView.vue. */
  date: string;
  created_at: string;
  updated_at: string | null;
  /** IDs der Ausflüge, die diesem Eintrag zugeordnet sind (z. B. an diesem Tag unternommen). */
  excursion_ids: number[];
  /** IDs der Spots, die diesem Eintrag direkt zugeordnet sind (#216: ohne Umweg über einen im
   *  Hintergrund angelegten Ein-Spot-Ausflug, siehe DiaryView.vue). */
  spot_ids: number[];
  /** IDs der Mit-Bearbeiter:innen (jede:r außer author_id, der/die den Eintrag mal gespeichert hat). */
  editor_ids: number[];
  /** Entwurf, nur für author_id sichtbar (#89) - siehe DraftBadge/isDraft-Handling in DiaryView.vue. */
  is_draft: 0 | 1;
  /** Ob dieser Eintrag für Gäste im Lesemodus sichtbar ist (0 = Nur Reisegruppe, 1 = Auch für Gäste). */
  guest_visible?: 0 | 1;
  /** Nur clientseitig gesetzt, siehe PackingItem._pending oben. */
  _pending?: boolean;
}

export interface DiaryLike {
  id: number;
  entry_id: number;
  user_id: number;
}

export interface DiaryComment {
  id: number;
  entry_id: number;
  author_id: number;
  author_username?: string;
  author_avatar?: string;
  content: string;
  created_at: string;
  updated_at?: string | null;
  like_count?: number;
  liked?: boolean | number;
}

/** Domänen, die Datei-Anhänge (Tickets/Dokumente) tragen können – siehe FileAttachments.vue.
 *  'spots' deckt seit der Verschmelzung von Unterkunft in Spots auch Unterkunft-Anhänge ab (siehe
 *  Migrationskommentar in db/index.ts). */
export type AttachmentDomain =
  'ideas' | 'spots' | 'notes' | 'schedule' | 'budget' | 'excursion_legs';

export interface Attachment {
  id: number;
  trip_id: number;
  domain: AttachmentDomain;
  entity_id: number;
  filename: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  uploaded_by: number;
  created_at: string;
  url: string;
}

/** Ein Eintrag der Notification-Inbox (#97 & #1029) – entweder eine Aktivität anderer Mitglieder
 *  (kind: 'activity') oder eine persönliche In-App-Erinnerung (kind: 'reminder'). */
export interface NotificationItem {
  id: number;
  kind?: 'activity' | 'reminder';
  reminder_kind?: string;
  trip_id: number;
  domain: string;
  entity_id: number | null;
  action: string;
  created_at: string;
  actor: { id: number; username: string; avatar: string | null } | null;
  domain_label: string;
  action_label: string;
  changed_fields?: string[];
  changed_field_labels?: string[];
  title?: string;
  body?: string;
  target_url?: string | null;
  read: boolean;
}

export type ReminderCategory =
  'departure' | 'todos' | 'shopping' | 'packing' | 'schedule' | 'ideas' | 'spots' | 'weather';

export type ReminderMode = 'smart' | 'custom';

export interface ReminderChannelConfig {
  in_app: boolean;
  push: boolean;
  email: boolean;
}

export interface ReminderSettings {
  timezone: string;
  daily_time: string;
  timed_event_offsets: number[];
  departure_days: number[];
  packing_mode: ReminderMode;
  packing_days: number[];
  shopping_mode: ReminderMode;
  shopping_days: number[];
  weather_lead_days: number;
  channels: Record<ReminderCategory, ReminderChannelConfig>;
}

export interface ReminderSettingsPatch {
  timezone?: string;
  daily_time?: string;
  timed_event_offsets?: number[];
  departure_days?: number[];
  packing_mode?: ReminderMode;
  packing_days?: number[];
  shopping_mode?: ReminderMode;
  shopping_days?: number[];
  weather_lead_days?: number;
  channels?: Partial<Record<ReminderCategory, Partial<ReminderChannelConfig>>>;
}

export type EntityReminderDomain = 'schedule' | 'ideas' | 'todos' | 'spots';

export interface OffsetMinutesReminderRule {
  type: 'offset_minutes';
  minutes: number;
}

export interface DayOffsetTimeReminderRule {
  type: 'day_offset_time';
  days_before: number;
  time: string;
}

export type EntityReminderRule = OffsetMinutesReminderRule | DayOffsetTimeReminderRule;

export interface EntityReminderRecord {
  domain: EntityReminderDomain;
  entity_id: number;
  trip_id: number;
  reminders: EntityReminderRule[];
  updated_at: string;
}

export type SpotViewMode = 'cards' | 'list';
export type SpotGroupBy = 'none' | 'category' | 'status';
export type SpotSortMode = 'alpha' | 'likes' | 'date' | 'distance';
export type SpotStatusFilter = 'planned' | 'unplanned' | 'done';
export type MapAreaFilter = 'vacation' | 'home';
export type SpotTourRoleFilter = 'excursion' | 'arrival' | 'departure' | 'onward';

export interface TripUserPreferences {
  spots_view_mode: SpotViewMode;
  spots_group_by: SpotGroupBy;
  spots_sort_mode: SpotSortMode;
  spots_category_filter: string[];
  spots_status_filter: SpotStatusFilter[];
  spots_tour_role_filter: SpotTourRoleFilter[];
}

export type PhotoLinkDomain = 'diary' | 'spots' | 'schedule' | 'notes' | 'ideas';
export type PhotoDateSource = 'manual' | 'exif' | 'linked' | 'upload';
export type PhotoSourceType = 'album' | PhotoLinkDomain;

export interface PhotoLink {
  id: number;
  domain: PhotoLinkDomain;
  entity_id: number;
  title: string | null;
  date: string | null;
  category: string | null;
}

export interface TripPhoto {
  id: number;
  trip_id: number;
  filename: string;
  thumb_filename: string | null;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  sha256: string | null;
  original_sha256: string | null;
  width: number | null;
  height: number | null;
  caption: string | null;
  taken_at: string | null;
  taken_at_manual: number;
  lat: number | null;
  lng: number | null;
  altitude: number | null;
  location_name: string | null;
  location_resolved_at: string | null;
  source_type: PhotoSourceType;
  guest_visible: number;
  uploaded_by: number | null;
  created_at: string;
  updated_at: string | null;
  deleted_at: string | null;
  uploader_username?: string | null;
  uploader_avatar?: string | null;
  url: string;
  thumb_url: string;
  has_thumb: boolean;
  downloaded: boolean;
  downloaded_at: string | null;
  like_count: number;
  liked: boolean;
  comment_count: number;
  links: PhotoLink[];
  effective_date: string;
  effective_timestamp: string;
  date_source: PhotoDateSource;
}

export interface UploadPhotoPayload {
  trip_id: number;
  data: string;
  thumbnail_data?: string;
  filename?: string;
  original_sha256?: string;
  taken_at?: string;
  lat?: number;
  lng?: number;
  altitude?: number;
  width?: number;
  height?: number;
  caption?: string;
}

export interface UploadPhotoResponse extends TripPhoto {
  duplicate: boolean;
}

export interface PhotoComment {
  id: number;
  photo_id: number;
  author_id: number;
  content: string;
  created_at: string;
  updated_at?: string | null;
  author_username?: string | null;
  author_avatar?: string | null;
  like_count?: number;
  liked?: number | boolean;
}

export interface UpdatePhotoPayload {
  caption?: string | null;
  taken_at?: string | null;
  guest_visible?: boolean;
}
