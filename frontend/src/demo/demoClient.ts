// Backend-Ersatz für den Demo-Build (Issue #172): simuliert GET/POST/PUT/DELETE gegen die
// Dummy-Daten aus demoData.ts, komplett im Browser (in-memory). Wird von api/client.ts's
// rawRequest() anstelle des echten fetch() aufgerufen, wenn DEMO_MODE aktiv ist - alle
// aufrufenden Stores/Views bleiben dadurch unverändert.
import { createDemoData } from './demoData';
import {
  DEMO_LEGAL_CONFIG,
  type SpotGroupBy,
  type SpotSortMode,
  type SpotStatusFilter,
  type SpotTourRoleFilter,
  type SpotViewMode,
  type TripUserPreferences,
  type User,
} from '../api/types';

const STORAGE_KEY = 'reisotor-demo-store';

type Collection = Record<string, unknown>[];
type Store = Record<string, Collection>;

interface DemoRequestContext {
  path: string;
  basePath: string;
  method: string;
  body: Record<string, unknown> | undefined;
}

const UNHANDLED = Symbol('unhandled');

type DemoHandler = (ctx: DemoRequestContext) => unknown;

interface PatternRoute {
  pattern: RegExp;
  matchTarget?: 'path' | 'basePath';
  methods?: readonly string[];
  handler: (ctx: DemoRequestContext, match: RegExpExecArray) => unknown;
}

type PostEnricher = (
  created: Record<string, unknown>,
  id: number,
  body: Record<string, unknown> | undefined
) => void;

type PutUpdater = (id: number, body: Record<string, unknown> | undefined) => unknown;

export function defaultStore(baseDate?: Date): Store {
  const data = createDemoData(baseDate);
  return {
    '/trips': [data.trip] as unknown as Collection,
    '/schedule': data.schedule as unknown as Collection,
    '/ideas': data.excursions as unknown as Collection,
    '/ideas/likes': data.excursionLikes as unknown as Collection,
    '/ideas/comments': data.excursionComments as unknown as Collection,
    '/spots': data.spots as unknown as Collection,
    '/spots/likes': data.spotLikes as unknown as Collection,
    '/spots/comments': data.spotComments as unknown as Collection,
    '/budget': data.budgetExpenses as unknown as Collection,
    '/budget/budgets': data.budgets as unknown as Collection,
    '/budget/transfers': data.budgetTransfers as unknown as Collection,
    '/packing': data.packing as unknown as Collection,
    '/shopping': data.shopping as unknown as Collection,
    '/todos': data.todos as unknown as Collection,
    '/notes': data.notes as unknown as Collection,
    '/notes/comments': [],
    '/diary': data.diary as unknown as Collection,
    '/diary/likes': data.diaryLikes as unknown as Collection,
    '/diary/comments': data.diaryComments as unknown as Collection,
    '/tracks': [],
    '/tracks/points': [],
    '/notifications': [],
    '/attachments': [],
    '/users/me/icon-settings': [],
    '/users/me/app-settings': [],
    '/trip_categories': [],
    '/trip_user_preferences': [],
  };
}

// Säubern von Altlasten im Browser: frühere Versionen haben den Demo-Store in localStorage
// abgelegt. Dadurch froren Datumsangaben im August 2026 fest, sodass der Urlaub bei späteren Besuchen
// in der Vergangenheit lag. Im Demo-Modus werden Daten nun bei jedem Besuch frisch generiert.
try {
  localStorage.removeItem(STORAGE_KEY);
} catch {
  // korrupter/deaktivierter localStorage - no-op
}

let store: Store = defaultStore();
let currentDemoUsers: User[] = createDemoData().users;

const demoAdminSettings = {
  registration: {
    registrationMode: 'restricted' as const,
    requireEmailVerification: false,
  },
  legal: {
    operatorName: 'Reisotor Demo Host',
    operatorAddress: 'Demoweg 42\n10115 Berlin',
    contactEmail: 'admin@reisotor.local',
    contactPhone: '+49 30 1234567',
    hostingLocation: 'Berlin',
    hostingProviderName: '',
    hostingProviderAddress: '',
  },
  geo: {
    isOrsApiKeySet: true,
    photonApiUrl: 'https://photon.komoot.io/api/',
    nominatimApiUrl: 'https://nominatim.openstreetmap.org/search',
    nominatimEnabled: true,
  },
  email: {
    smtpHost: 'smtp.example.com',
    smtpPort: 587,
    smtpSecure: false,
    smtpUser: 'demo-mailer',
    isSmtpPassSet: true,
    smtpFrom: '"Reisotor" <demo@reisotor.local>',
    appUrl: 'http://localhost:5173',
  },
  feedback: {
    githubRepo: 'dmstern/reisotor',
    isGithubTokenSet: false,
    feedbackRelayForwarding: true,
    feedbackRelayUrl: 'https://reise.ruebenherz.de/api/feedback/relay',
  },
  push: {
    vapidPublicKey: 'BC_DEMO_KEY_PUBLIC_1234567890abcdef',
    isVapidPrivateKeySet: true,
    vapidSubject: 'mailto:admin@example.com',
  },
};
let currentDemoUser: User = currentDemoUsers[0];

const DEMO_REMINDER_TWO_WEEKS = 14;
const DEMO_REMINDER_ONE_WEEK = 7;
const DEMO_REMINDER_PACKING_LEAD = 5;
const DEMO_REMINDER_SHOPPING_LEAD = 4;

function defaultDemoReminderSettings() {
  return {
    timezone: 'Europe/Berlin',
    daily_time: '08:30',
    timed_event_offsets: [60],
    departure_days: [DEMO_REMINDER_TWO_WEEKS, DEMO_REMINDER_ONE_WEEK, 2, 1],
    packing_mode: 'smart',
    packing_days: [DEMO_REMINDER_PACKING_LEAD, 1],
    shopping_mode: 'smart',
    shopping_days: [DEMO_REMINDER_SHOPPING_LEAD, 1],
    weather_lead_days: DEMO_REMINDER_ONE_WEEK,
    channels: {
      departure: { in_app: true, push: true, email: false },
      todos: { in_app: true, push: true, email: false },
      shopping: { in_app: true, push: true, email: false },
      packing: { in_app: true, push: true, email: false },
      schedule: { in_app: true, push: true, email: false },
      ideas: { in_app: true, push: true, email: false },
      spots: { in_app: true, push: true, email: false },
      weather: { in_app: true, push: true, email: false },
    },
  };
}

let demoReminderSettings = defaultDemoReminderSettings();
let demoEntityReminders = new Map<
  string,
  {
    domain: string;
    entity_id: number;
    trip_id: number;
    reminders: Array<Record<string, unknown>>;
    updated_at: string;
  }
>();

function persist() {
  // In-Memory-Store: Änderungen während der laufenden Nutzersitzung bleiben im Speicher
  // erhalten, ohne in localStorage festzufrieren.
}

/** Setzt den Demo-Datensatz auf den Ausgangszustand zurück - von DemoModeBanner.vue's
 *  "Demo zurücksetzen"-Aktion aufgerufen. */
export function resetDemoStore(baseDate?: Date) {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // no-op
  }

  store = defaultStore(baseDate);
  demoReminderSettings = defaultDemoReminderSettings();
  demoEntityReminders = new Map();
  const data = createDemoData(baseDate);
  currentDemoUsers = data.users;
  currentDemoUser = currentDemoUsers[0];
}

function collectionOf(path: string): string {
  return path.split('?')[0].replace(/\/-?\d+$/, '');
}

function idFromPath(path: string): number | undefined {
  const match = /\/(-?\d+)(?:\?.*)?$/.exec(path.split('?')[0]);
  return match ? Number(match[1]) : undefined;
}

let nextId = 1000;

const DEMO_DELAY_MS = 120;
const EARTH_RADIUS_KM = 6371;
const ROUTE_DETOUR_FACTOR = 1.2;
const BIKE_SPEED_KMH = 18;
const WALK_SPEED_KMH = 4.5;
const CAR_SPEED_KMH = 60;
const SECONDS_PER_HOUR = 3600;
const DEMO_ROUTE_CURVE_OFFSET_DEG = 0.002;
const DEMO_PASSWORD_RADIX = 36;
const DEMO_PASSWORD_SLICE = -6;
const BASE64_NUMERATOR = 3;
const BASE64_DENOMINATOR = 4;

const DEMO_HTTP_BAD_REQUEST = 400;
const DEMO_HTTP_CONFLICT = 409;
const DEMO_FEEDBACK_ISSUE_NUMBER = 999;

const DEFAULT_TRIP_PREFERENCES: TripUserPreferences = {
  spots_view_mode: 'list',
  spots_group_by: 'none',
  spots_sort_mode: 'date',
  spots_category_filter: [],
  spots_status_filter: [],
  spots_tour_role_filter: [],
};

const VALID_VIEW_MODES = new Set<SpotViewMode>(['cards', 'list']);
const VALID_GROUP_BY = new Set<SpotGroupBy>(['none', 'category', 'status']);
const VALID_SORT_MODES = new Set<SpotSortMode>(['date', 'alpha', 'likes', 'distance']);
const VALID_STATUS_FILTERS = new Set<SpotStatusFilter>(['planned', 'unplanned', 'done']);
const VALID_TOUR_ROLE_FILTERS = new Set<SpotTourRoleFilter>([
  'excursion',
  'arrival',
  'departure',
  'onward',
]);

const DEMO_TRANSPORT_SPEED_KMH: Record<string, number> = {
  Fahrrad: BIKE_SPEED_KMH,
  'zu Fuß': WALK_SPEED_KMH,
};

const DEMO_TRANSPORT_PROFILE: Record<string, string> = {
  Fahrrad: 'cycling-regular',
  'zu Fuß': 'foot-walking',
};

const DOMAIN_FK_KEYS: Record<string, string> = {
  ideas: 'idea_id',
  diary: 'entry_id',
  notes: 'note_id',
};

const SUB_COLLECTION_PARENT: Record<string, { parent: string; fk: string }> = {
  '/spots/likes': { parent: '/spots', fk: 'spot_id' },
  '/spots/comments': { parent: '/spots', fk: 'spot_id' },
  '/ideas/likes': { parent: '/ideas', fk: 'idea_id' },
  '/ideas/comments': { parent: '/ideas', fk: 'idea_id' },
  '/diary/likes': { parent: '/diary', fk: 'entry_id' },
  '/diary/comments': { parent: '/diary', fk: 'entry_id' },
  '/notes/comments': { parent: '/notes', fk: 'note_id' },
};

function delay(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, DEMO_DELAY_MS));
}

function methodOnly(allowedMethod: string, handler: DemoHandler): DemoHandler {
  return (ctx) => (ctx.method === allowedMethod ? handler(ctx) : UNHANDLED);
}

function findCurrentDemoUserInList(): User | undefined {
  return currentDemoUsers.find((user) => user.id === currentDemoUser.id);
}

function resolveArray<V>(first: unknown, second: unknown): V[] {
  if (Array.isArray(first)) {
    return first as V[];
  }

  if (Array.isArray(second)) {
    return second as V[];
  }

  return [];
}

function normalizeDemoSpotDates(
  spotId: number,
  tripId: number,
  rawDates: unknown[],
  existingDates: Record<string, unknown>[] = []
) {
  const existingByDate = new Map<string, Record<string, unknown>>();

  for (const entry of existingDates) {
    if (typeof entry.date === 'string') {
      existingByDate.set(entry.date, entry);
    }
  }

  const deduped = new Map<string, { id?: number; date: string; done?: boolean | number }>();

  for (const entry of rawDates) {
    if (
      !entry ||
      typeof (entry as { date?: unknown }).date !== 'string' ||
      String((entry as { date: string }).date).trim().length === 0
    ) {
      continue;
    }

    const item = entry as { id?: number; date: string; done?: boolean | number };
    deduped.set(item.date.trim(), { ...item, date: item.date.trim() });
  }

  return [...deduped.values()]
    .map((item) => {
      const previous = existingByDate.get(item.date);
      let entryDone = (previous?.done as number) ?? 0;

      if (item.done !== undefined) {
        entryDone = item.done ? 1 : 0;
      }

      return {
        id: item.id ?? (previous?.id as number | undefined) ?? nextId++,
        trip_id: tripId,
        spot_id: spotId,
        date: item.date,
        done: entryDone,
        created_at: (previous?.created_at as string | undefined) ?? new Date().toISOString(),
      };
    })
    .sort((left, right) => left.date.localeCompare(right.date));
}

function syncDemoPublishedDiaryLinks(
  linkField: 'spot_ids' | 'excursion_ids',
  entityId: number,
  tripId: number,
  rawDiaryIds: unknown[]
) {
  const selectedIds = new Set(
    rawDiaryIds.map((val) => Number(val)).filter((val) => Number.isInteger(val))
  );

  if (!Array.isArray(store['/diary'])) {
    return;
  }

  store['/diary'] = store['/diary'].map((entry) => {
    if ((entry.trip_id as number | undefined) !== tripId || Boolean(entry.is_draft)) {
      return entry;
    }

    const currentIds = Array.isArray(entry[linkField]) ? (entry[linkField] as number[]) : [];
    const shouldBeLinked = selectedIds.has(entry.id as number);
    const isLinked = currentIds.includes(entityId);

    if (shouldBeLinked === isLinked) {
      return entry;
    }

    const nextIds = shouldBeLinked
      ? [...currentIds, entityId]
      : currentIds.filter((id) => id !== entityId);
    return { ...entry, [linkField]: nextIds };
  });
}

function handleDeleteBudget(budgetId: number, requestPath: string) {
  const targetBudget = store['/budget/budgets'].find(
    (item) => (item as { id: number }).id === budgetId
  );

  if (!targetBudget) {
    return;
  }

  const tripBudgets = store['/budget/budgets'].filter(
    (item) =>
      (item as { trip_id: number }).trip_id === (targetBudget as { trip_id: number }).trip_id
  );

  if (tripBudgets.length <= 1) {
    throw Object.assign(new Error('Das letzte gemeinsame Budget kann nicht gelöscht werden'), {
      status: DEMO_HTTP_BAD_REQUEST,
    });
  }

  const searchParams = new URLSearchParams(
    requestPath.includes('?') ? requestPath.split('?')[1] : ''
  );
  const targetBudgetIdRaw = searchParams.get('target_budget_id');
  const deleteExpenses = searchParams.get('delete_expenses') === 'true';

  if (targetBudgetIdRaw) {
    const targetId = Number(targetBudgetIdRaw);
    store['/budget'] = store['/budget'].map((item) =>
      (item as { budget_id?: number }).budget_id === budgetId
        ? { ...item, budget_id: targetId }
        : item
    );
    return;
  }

  const matchingCount = store['/budget'].filter(
    (item) => (item as { budget_id?: number }).budget_id === budgetId
  ).length;

  if (!deleteExpenses && matchingCount > 0) {
    throw Object.assign(new Error('Budget enthält noch Ausgaben'), {
      status: DEMO_HTTP_CONFLICT,
      data: { expense_count: matchingCount },
    });
  }

  store['/budget'] = store['/budget'].filter(
    (item) => (item as { budget_id?: number }).budget_id !== budgetId
  );
}

// --- Auth, Build Info, Profile & Settings Handlers ---

function handleBuildInfo() {
  const demoVersion = __APP_VERSION__.includes('(Demo)')
    ? __APP_VERSION__
    : `${__APP_VERSION__} (Demo)`;
  return {
    version: demoVersion,
    minClientVersion: __APP_VERSION__,
    ref: __APP_COMMIT__,
    builtAt: __APP_BUILT_AT__,
    changelog: {
      version: demoVersion,
      date: new Date().toISOString().slice(0, 10),
      notes: [
        '🔔 **Update-Dialoge**: Neue Dialoge für verfügbare Updates und Versions-Changelogs',
        '⚙️ **Einstellungen**: Einstellungs-Option zum Deaktivieren von Update-Popups',
        '⚡ **Performance**: Verbesserte Offline-Stabilität und schnellere Ladezeiten',
      ],
      groups: [
        {
          title: 'Design & Navigation',
          notes: [
            '🔔 **Update-Dialoge**: Neue Dialoge für verfügbare Updates und Versions-Changelogs',
          ],
        },
        {
          title: 'Einstellungen & Synchronisation',
          notes: ['⚙️ **Einstellungen**: Einstellungs-Option zum Deaktivieren von Update-Popups'],
        },
        {
          title: 'Leistung & Stabilität',
          notes: ['⚡ **Performance**: Verbesserte Offline-Stabilität und schnellere Ladezeiten'],
        },
      ],
    },
    repoUrl: __REPO_URL__,
    hostingLocation: 'GitHub Pages (Demo)',
    environment: 'production',
  };
}

function handleUpdateMyAvatar(ctx: DemoRequestContext) {
  const avatar = String(ctx.body?.avatar ?? '👤');
  currentDemoUser.avatar = avatar;
  const meInList = findCurrentDemoUserInList();

  if (meInList) {
    meInList.avatar = avatar;
  }

  return structuredClone(currentDemoUser);
}

function handleUpdateMyUsername(ctx: DemoRequestContext) {
  const username = String(ctx.body?.username ?? currentDemoUser.username);
  currentDemoUser.username = username;
  const meInList = findCurrentDemoUserInList();

  if (meInList) {
    meInList.username = username;
  }

  return structuredClone(currentDemoUser);
}

function handleUpdateMyEmail(ctx: DemoRequestContext) {
  const email = String(ctx.body?.email ?? '');
  currentDemoUser.email = email;
  currentDemoUser.is_email_verified = true;
  currentDemoUser.pending_email = null;
  const meInList = findCurrentDemoUserInList();

  if (meInList) {
    meInList.email = email;
    meInList.is_email_verified = true;
  }

  return {
    requiresVerification: false,
    email,
    is_email_verified: true,
    message: 'E-Mail-Adresse erfolgreich gespeichert (Demo-Modus)',
  };
}

function handleDeletePendingEmail() {
  currentDemoUser.pending_email = null;
  return undefined;
}

function handleIconSettings(ctx: DemoRequestContext) {
  if (ctx.method === 'GET') {
    return store['/users/me/icon-settings']?.[0] ?? {};
  }

  if (ctx.method === 'PUT') {
    store['/users/me/icon-settings'] = [(ctx.body ?? {}) as Record<string, unknown>];
    persist();
    return ctx.body ?? {};
  }

  return UNHANDLED;
}

function handleAppSettings(ctx: DemoRequestContext) {
  if (ctx.method === 'GET') {
    return store['/users/me/app-settings']?.[0] ?? {};
  }

  if (ctx.method === 'PUT') {
    const settings =
      (ctx.body as { settings?: Record<string, unknown> })?.settings ??
      (ctx.body as Record<string, unknown>) ??
      {};
    store['/users/me/app-settings'] = [settings];
    persist();
    return settings;
  }

  return UNHANDLED;
}

function handleImageUpload(ctx: DemoRequestContext) {
  return {
    url: String(ctx.body?.data ?? ''),
    original_name: String(ctx.body?.filename ?? 'Bild'),
  };
}

function handleVapidPublicKey() {
  return {
    publicKey: demoAdminSettings.push.vapidPublicKey || 'BC_DEMO_KEY_PUBLIC_1234567890abcdef',
  };
}

// --- Admin & User Handlers ---

function handleAdminMessageItem(ctx: DemoRequestContext) {
  if (ctx.method === 'PUT') {
    return { success: true };
  }

  if (ctx.method === 'DELETE') {
    return undefined;
  }

  return UNHANDLED;
}

function applyAdminSecretFlag(
  payloadSection: Record<string, unknown> | undefined,
  targetSection: Record<string, unknown>,
  keys: { clearKey: string; secretKey: string; flagKey: string }
) {
  if (!payloadSection) {
    return;
  }

  Object.assign(targetSection, payloadSection);

  if (payloadSection[keys.clearKey]) {
    targetSection[keys.flagKey] = false;
  } else if (payloadSection[keys.secretKey]) {
    targetSection[keys.flagKey] = true;
  }
}

function updateDemoAdminSettings(payload: Record<string, Record<string, unknown>>) {
  if (payload.registration) {
    Object.assign(demoAdminSettings.registration, payload.registration);
  }

  if (payload.legal) {
    Object.assign(demoAdminSettings.legal, payload.legal);
  }

  applyAdminSecretFlag(payload.geo, demoAdminSettings.geo, {
    clearKey: 'clearOrsApiKey',
    secretKey: 'orsApiKey',
    flagKey: 'isOrsApiKeySet',
  });
  applyAdminSecretFlag(payload.email, demoAdminSettings.email, {
    clearKey: 'clearSmtpPass',
    secretKey: 'smtpPass',
    flagKey: 'isSmtpPassSet',
  });
  applyAdminSecretFlag(payload.feedback, demoAdminSettings.feedback, {
    clearKey: 'clearGithubToken',
    secretKey: 'githubToken',
    flagKey: 'isGithubTokenSet',
  });

  if (payload.push) {
    Object.assign(demoAdminSettings.push, payload.push);

    if (payload.push.clearVapidKeys) {
      demoAdminSettings.push.vapidPublicKey = '';
      demoAdminSettings.push.isVapidPrivateKeySet = false;
    }
  }
}

function handleAdminSettings(ctx: DemoRequestContext) {
  if (ctx.method === 'GET') {
    return { settings: structuredClone(demoAdminSettings) };
  }

  if (ctx.method === 'PUT') {
    updateDemoAdminSettings(ctx.body as Record<string, Record<string, unknown>>);
    return { settings: structuredClone(demoAdminSettings) };
  }

  return UNHANDLED;
}

function handleGenerateVapidKey() {
  demoAdminSettings.push.vapidPublicKey = 'BC_NEW_DEMO_KEY_' + Date.now();
  demoAdminSettings.push.isVapidPrivateKeySet = true;
  return {
    publicKey: demoAdminSettings.push.vapidPublicKey,
    isPrivateKeySet: true,
  };
}

function handleUsersCollection(ctx: DemoRequestContext) {
  if (ctx.method === 'GET') {
    return structuredClone(currentDemoUsers);
  }

  if (ctx.method === 'POST') {
    const newUser = {
      id: Date.now(),
      username: String(ctx.body?.username ?? 'NeuerNutzer'),
      email: ctx.body?.email ? String(ctx.body.email) : null,
      avatar: String(ctx.body?.avatar ?? '🙂'),
      is_admin: Boolean(ctx.body?.is_admin),
      must_change_password: true,
    };
    currentDemoUsers.push(newUser as unknown as User);
    return structuredClone(newUser);
  }

  return UNHANDLED;
}

function handleUserAdminFlag(ctx: DemoRequestContext, match: RegExpExecArray) {
  const targetId = Number(match[1]);
  const user = currentDemoUsers.find((candidateUser) => candidateUser.id === targetId);

  if (!user) {
    return UNHANDLED;
  }

  user.is_admin = Boolean(ctx.body?.is_admin);
  return structuredClone(user);
}

function handleUserRole(ctx: DemoRequestContext, match: RegExpExecArray) {
  const targetId = Number(match[1]);
  const user = currentDemoUsers.find((candidateUser) => candidateUser.id === targetId);

  if (!user) {
    return UNHANDLED;
  }

  const role = (ctx.body?.role as string) ?? 'plus';
  user.is_admin = role === 'admin';
  user.is_restricted = role === 'restricted';
  user.restricted = role === 'restricted';
  return structuredClone(user);
}

function handleUserResetPassword(ctx: DemoRequestContext, match: RegExpExecArray) {
  const targetId = Number(match[1]);
  const user = currentDemoUsers.find((candidateUser) => candidateUser.id === targetId);
  const tempPw =
    (ctx.body?.temporaryPassword as string)?.trim() ||
    `Demo-${Math.random().toString(DEMO_PASSWORD_RADIX).slice(DEMO_PASSWORD_SLICE)}`;
  return {
    temporaryPassword: tempPw,
    resetUrl: `${window.location.origin}/reset-password?token=demo-token-${targetId}`,
    emailSent: false,
    username: user?.username ?? 'demo-user',
    message: 'Passwort erfolgreich zurückgesetzt',
  };
}

function handleUserVerifyEmail(_ctx: DemoRequestContext, match: RegExpExecArray) {
  const targetId = Number(match[1]);
  const user = currentDemoUsers.find((candidateUser) => candidateUser.id === targetId);

  if (!user) {
    return UNHANDLED;
  }

  user.is_email_verified = true;
  return { success: true, is_email_verified: true };
}

function handleUserLock(ctx: DemoRequestContext, match: RegExpExecArray) {
  const targetId = Number(match[1]);
  const user = currentDemoUsers.find((candidateUser) => candidateUser.id === targetId);

  if (!user) {
    return UNHANDLED;
  }

  user.is_locked = Boolean(ctx.body?.is_locked);
  return structuredClone(user);
}

function handleDeleteUser(_ctx: DemoRequestContext, match: RegExpExecArray) {
  const targetId = Number(match[1]);
  const idx = currentDemoUsers.findIndex((candidateUser) => candidateUser.id === targetId);

  if (idx !== -1) {
    currentDemoUsers.splice(idx, 1);
  }

  return {};
}

function handleUserSearch(ctx: DemoRequestContext) {
  const searchQuery = (
    new URLSearchParams(ctx.path.split('?')[1] ?? '').get('q') ?? ''
  ).toLowerCase();
  return currentDemoUsers.filter((candidateUser) =>
    candidateUser.username.toLowerCase().includes(searchQuery)
  );
}

// --- Trip Preferences, Categories, Region & Directions Handlers ---

function getTripPreferences(tripId: number, userId: number): TripUserPreferences {
  const list = (store['/trip_user_preferences'] ?? []) as unknown as Array<
    TripUserPreferences & { trip_id: number; user_id: number }
  >;
  const existing = list.find((entry) => entry.trip_id === tripId && entry.user_id === userId);

  if (!existing) {
    return {
      ...DEFAULT_TRIP_PREFERENCES,
      spots_category_filter: [],
      spots_status_filter: [],
      spots_tour_role_filter: [],
    };
  }

  return {
    spots_view_mode: existing.spots_view_mode,
    spots_group_by: existing.spots_group_by,
    spots_sort_mode: existing.spots_sort_mode,
    spots_category_filter: [...existing.spots_category_filter],
    spots_status_filter: [...existing.spots_status_filter],
    spots_tour_role_filter: [...existing.spots_tour_role_filter],
  };
}

function updateTripPreferences(
  tripId: number,
  userId: number,
  currentPrefs: TripUserPreferences,
  body: Record<string, unknown>
): TripUserPreferences {
  const nextPrefs: TripUserPreferences = {
    spots_view_mode: VALID_VIEW_MODES.has(body.spots_view_mode as SpotViewMode)
      ? (body.spots_view_mode as SpotViewMode)
      : currentPrefs.spots_view_mode,
    spots_group_by: VALID_GROUP_BY.has(body.spots_group_by as SpotGroupBy)
      ? (body.spots_group_by as SpotGroupBy)
      : currentPrefs.spots_group_by,
    spots_sort_mode: VALID_SORT_MODES.has(body.spots_sort_mode as SpotSortMode)
      ? (body.spots_sort_mode as SpotSortMode)
      : currentPrefs.spots_sort_mode,
    spots_category_filter: Array.isArray(body.spots_category_filter)
      ? body.spots_category_filter.filter((val): val is string => typeof val === 'string')
      : currentPrefs.spots_category_filter,
    spots_status_filter: Array.isArray(body.spots_status_filter)
      ? body.spots_status_filter.filter((val): val is SpotStatusFilter =>
          VALID_STATUS_FILTERS.has(val as SpotStatusFilter)
        )
      : currentPrefs.spots_status_filter,
    spots_tour_role_filter: Array.isArray(body.spots_tour_role_filter)
      ? body.spots_tour_role_filter.filter((val): val is SpotTourRoleFilter =>
          VALID_TOUR_ROLE_FILTERS.has(val as SpotTourRoleFilter)
        )
      : currentPrefs.spots_tour_role_filter,
  };

  const record = { ...nextPrefs, trip_id: tripId, user_id: userId };

  if (!store['/trip_user_preferences']) {
    store['/trip_user_preferences'] = [];
  }

  const list = store['/trip_user_preferences'] as unknown as Array<{
    trip_id: number;
    user_id: number;
  }>;
  const idx = list.findIndex((entry) => entry.trip_id === tripId && entry.user_id === userId);

  if (idx >= 0) {
    store['/trip_user_preferences'][idx] = record;
  } else {
    store['/trip_user_preferences'].push(record);
  }

  persist();
  return structuredClone(nextPrefs);
}

function handleTripPreferences(ctx: DemoRequestContext, match: RegExpExecArray) {
  const tripId = Number(match[1]);
  const userId = currentDemoUser.id;
  const currentPrefs = getTripPreferences(tripId, userId);

  if (ctx.method === 'GET') {
    return structuredClone(currentPrefs);
  }

  if (ctx.method === 'PUT' && ctx.body && typeof ctx.body === 'object') {
    return updateTripPreferences(tripId, userId, currentPrefs, ctx.body);
  }

  return UNHANDLED;
}

function handleTripCategoriesGet(ctx: DemoRequestContext, match: RegExpExecArray) {
  const tripId = Number(match[1]);
  const filterType = new URLSearchParams(ctx.path.includes('?') ? ctx.path.split('?')[1] : '').get(
    'type'
  );
  const all = (store['/trip_categories'] || []) as Array<{
    id: number;
    trip_id: number;
    type: string;
    name: string;
    icon: string;
    emoji: string | null;
    color: string | null;
    default_name: string | null;
    is_hidden: number;
    usage_count: number;
    created_at: string;
  }>;
  const filtered = all.filter(
    (category) => category.trip_id === tripId && (!filterType || category.type === filterType)
  );
  return { categories: structuredClone(filtered) };
}

function handleTripCategoriesPost(ctx: DemoRequestContext, match: RegExpExecArray) {
  const tripId = Number(match[1]);
  const id = nextId++;
  const created = {
    id,
    trip_id: tripId,
    type: (ctx.body?.type as string) || 'spot',
    name: String(ctx.body?.name ?? '').trim(),
    icon: (ctx.body?.icon as string) || 'category',
    emoji: (ctx.body?.emoji as string) || '🏷️',
    color: (ctx.body?.color as string) || null,
    default_name: (ctx.body?.default_name as string) || null,
    is_hidden: 0,
    usage_count: 0,
    created_at: new Date().toISOString(),
  };

  if (!store['/trip_categories']) {
    store['/trip_categories'] = [];
  }

  const idx = (
    store['/trip_categories'] as Array<{ id: number; type: string; name: string }>
  ).findIndex(
    (category) =>
      category.type === created.type && category.name.toLowerCase() === created.name.toLowerCase()
  );

  if (idx >= 0) {
    store['/trip_categories'][idx] = created;
  } else {
    store['/trip_categories'].push(created);
  }

  persist();
  return structuredClone(created);
}

function handleTripCategoryItem(ctx: DemoRequestContext, match: RegExpExecArray) {
  const catId = Number(match[2]);

  if (ctx.method === 'PUT') {
    const list = (store['/trip_categories'] || []) as Array<{ id: number }>;
    const existing = list.find((category) => category.id === catId);

    if (existing) {
      Object.assign(existing, ctx.body ?? {});
      persist();
      return structuredClone(existing);
    }

    const created = { id: catId, ...(ctx.body ?? {}), usage_count: 0 };
    list.push(created);
    persist();
    return structuredClone(created);
  }

  if (ctx.method === 'DELETE') {
    if (store['/trip_categories']) {
      store['/trip_categories'] = (store['/trip_categories'] as Array<{ id: number }>).filter(
        (category) => category.id !== catId
      );
      persist();
    }

    return { success: true };
  }

  return UNHANDLED;
}

function handleTripCategoryReset(_ctx: DemoRequestContext, match: RegExpExecArray) {
  const catId = Number(match[2]);

  if (store['/trip_categories']) {
    store['/trip_categories'] = (store['/trip_categories'] as Array<{ id: number }>).filter(
      (category) => category.id !== catId
    );
    persist();
  }

  return { success: true };
}

function handleTripCategoryHide(ctx: DemoRequestContext, match: RegExpExecArray) {
  const tripId = Number(match[1]);
  const { type, name, is_hidden } = (ctx.body ?? {}) as {
    type?: string;
    name?: string;
    is_hidden?: boolean | number;
  };

  if (!type || !name) {
    return { success: true };
  }

  if (!store['/trip_categories']) {
    store['/trip_categories'] = [];
  }

  const list = store['/trip_categories'] as Array<{
    id: number;
    trip_id: number;
    type: string;
    name: string;
    is_hidden: number;
    icon?: string;
    emoji?: string | null;
    color?: string | null;
    default_name?: string | null;
    usage_count?: number;
    created_at?: string;
  }>;
  const found = list.find(
    (category) =>
      category.trip_id === tripId &&
      category.type === type &&
      category.name.toLowerCase() === name.toLowerCase()
  );
  const hiddenVal = is_hidden ? 1 : 0;

  if (found) {
    found.is_hidden = hiddenVal;
  } else {
    list.push({
      id: nextId++,
      trip_id: tripId,
      type,
      name,
      icon: 'category',
      emoji: '🏷️',
      color: null,
      default_name: name,
      is_hidden: hiddenVal,
      usage_count: 0,
      created_at: new Date().toISOString(),
    });
  }

  persist();
  return { success: true };
}

function handleTripRegionInfo() {
  return {
    countryName: 'Portugal',
    languages: ['Portugiesisch'],
    currency: { code: 'EUR', name: 'Euro' },
    exchangeRate: null,
    advisory: null,
  };
}

function handleTripDirections(ctx: DemoRequestContext) {
  const { from_lat, from_lng, to_lat, to_lng, transport_type } = (ctx.body ?? {}) as {
    from_lat?: number;
    from_lng?: number;
    to_lat?: number;
    to_lng?: number;
    transport_type?: string;
  };

  if (from_lat == null || from_lng == null || to_lat == null || to_lng == null) {
    return UNHANDLED;
  }

  const dLat = ((to_lat - from_lat) * Math.PI) / 180;
  const dLng = ((to_lng - from_lng) * Math.PI) / 180;
  const haversine =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((from_lat * Math.PI) / 180) *
      Math.cos((to_lat * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const centralAngle = 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
  const distKm = EARTH_RADIUS_KM * centralAngle;
  const distance_meters = Math.round(distKm * 1000 * ROUTE_DETOUR_FACTOR);
  const speedKmh = (transport_type && DEMO_TRANSPORT_SPEED_KMH[transport_type]) || CAR_SPEED_KMH;
  const duration_seconds = Math.round((distance_meters / (speedKmh * 1000)) * SECONDS_PER_HOUR);
  const profile = (transport_type && DEMO_TRANSPORT_PROFILE[transport_type]) || 'driving-car';

  return {
    supported: true,
    routes: [
      {
        coordinates: [
          [from_lat, from_lng],
          [
            from_lat + (to_lat - from_lat) * 0.5 + DEMO_ROUTE_CURVE_OFFSET_DEG,
            from_lng + (to_lng - from_lng) * 0.5 - DEMO_ROUTE_CURVE_OFFSET_DEG,
          ],
          [to_lat, to_lng],
        ],
        distance_meters,
        duration_seconds,
        profile,
      },
    ],
  };
}

// --- Likes, Comments, Done, Spot Dates & Tracks Handlers ---

function handleToggleLike(_ctx: DemoRequestContext, match: RegExpExecArray) {
  const domain = match[1];
  const targetId = Number(match[2]);
  const likesKey = `/${domain === 'ideas' ? 'ideas' : domain}/likes`;
  const fkKey = DOMAIN_FK_KEYS[domain] ?? 'spot_id';

  if (!(likesKey in store)) {
    store[likesKey] = [];
  }

  const existingIdx = store[likesKey].findIndex(
    (item) => item[fkKey] === targetId && item.user_id === currentDemoUser.id
  );

  if (existingIdx !== -1) {
    store[likesKey].splice(existingIdx, 1);
    persist();
    return { liked: false };
  }

  store[likesKey].push({ id: nextId++, [fkKey]: targetId, user_id: currentDemoUser.id });
  persist();
  return { liked: true };
}

function handleCreateComment(ctx: DemoRequestContext, match: RegExpExecArray) {
  const domain = match[1];
  const targetId = Number(match[2]);
  const commentsKey = `/${domain}/comments`;
  const fkKey = DOMAIN_FK_KEYS[domain] ?? 'spot_id';

  if (!(commentsKey in store)) {
    store[commentsKey] = [];
  }

  const created = {
    id: nextId++,
    [fkKey]: targetId,
    author_id: currentDemoUser.id,
    content: String(ctx.body?.content ?? ''),
    created_at: new Date().toISOString(),
  };
  store[commentsKey].push(created);
  persist();
  return created;
}

function handleToggleCommentLike(_ctx: DemoRequestContext, match: RegExpExecArray) {
  const domain = match[1];
  const commentId = Number(match[2]);
  const commentsKey = `/${domain}/comments`;
  const comment = store[commentsKey]?.find(
    (candidateComment) => (candidateComment as { id: number }).id === commentId
  ) as { id: number; liked?: boolean; like_count?: number } | undefined;

  if (!comment) {
    throw new Error('Not found');
  }

  const wasLiked = Boolean(comment.liked);
  comment.liked = !wasLiked;
  comment.like_count = Math.max(0, ((comment.like_count as number) ?? 0) + (wasLiked ? -1 : 1));
  persist();
  return { liked: comment.liked, like_count: comment.like_count };
}

function handleToggleDone(ctx: DemoRequestContext, match: RegExpExecArray) {
  const domain = match[1];
  const targetId = Number(match[2]);
  const coll = `/${domain}`;
  const doneVal = ctx.body?.done ? 1 : 0;
  const existing = store[coll]?.find((item) => (item as { id: number }).id === targetId) as
    (Record<string, unknown> & { dates?: Array<Record<string, unknown>> }) | undefined;

  if (existing) {
    existing.done = doneVal;

    if (domain === 'spots' && Array.isArray(existing.dates)) {
      existing.dates = existing.dates.map((entry) => ({ ...entry, done: doneVal }));
    }
  }

  persist();
  return { done: Boolean(doneVal) };
}

function patchSpotDate(
  spot: Record<string, unknown> & { dates: Array<Record<string, unknown>> },
  dateId: number,
  body: Record<string, unknown> | undefined
) {
  const idx = spot.dates.findIndex((entry) => entry.id === dateId);

  if (idx < 0) {
    return undefined;
  }

  const current = spot.dates[idx];
  const updatedEntry = {
    ...current,
    ...(body?.date !== undefined ? { date: String(body.date) } : {}),
    ...(body?.done !== undefined ? { done: body.done ? 1 : 0 } : {}),
  };
  spot.dates = spot.dates.map((entry, entryIdx) => (entryIdx === idx ? updatedEntry : entry));
  spot.dates.sort((left, right) => String(left.date).localeCompare(String(right.date)));

  if (body?.done !== undefined) {
    spot.done = spot.dates.some((entry) => Boolean(entry.done)) ? 1 : 0;
  }

  persist();
  return structuredClone({
    entry: updatedEntry,
    dates: spot.dates,
    spot_done: Boolean(spot.done),
  });
}

function handleSpotDateItem(ctx: DemoRequestContext, match: RegExpExecArray) {
  const spotId = Number(match[1]);
  const dateId = Number(match[2]);
  const spot = store['/spots']?.find((item) => (item as { id: number }).id === spotId) as
    (Record<string, unknown> & { dates?: Array<Record<string, unknown>> }) | undefined;

  if (!spot || !Array.isArray(spot.dates)) {
    return undefined;
  }

  const typedSpot = spot as Record<string, unknown> & { dates: Array<Record<string, unknown>> };

  if (ctx.method === 'PATCH') {
    return patchSpotDate(typedSpot, dateId, ctx.body);
  }

  if (ctx.method === 'DELETE') {
    typedSpot.dates = typedSpot.dates.filter((entry) => entry.id !== dateId);
    persist();
    return { ok: true };
  }

  return undefined;
}

function handleSpotDatesPost(ctx: DemoRequestContext, match: RegExpExecArray) {
  const spotId = Number(match[1]);
  const spot = store['/spots']?.find((item) => (item as { id: number }).id === spotId) as
    | (Record<string, unknown> & { dates?: Array<Record<string, unknown>>; trip_id?: number })
    | undefined;

  if (!spot) {
    return undefined;
  }

  const dateStr = String(ctx.body?.date ?? '').trim();
  const doneVal = ctx.body?.done ? 1 : 0;
  const datesList = Array.isArray(spot.dates) ? [...spot.dates] : [];
  const existingIdx = datesList.findIndex((entry) => entry.date === dateStr);
  let resultEntry: Record<string, unknown>;

  if (existingIdx >= 0) {
    resultEntry = {
      ...datesList[existingIdx],
      done: ctx.body?.done !== undefined ? doneVal : datesList[existingIdx].done,
    };
    datesList[existingIdx] = resultEntry;
  } else {
    resultEntry = {
      id: nextId++,
      trip_id: spot.trip_id ?? 1,
      spot_id: spotId,
      date: dateStr,
      done: doneVal,
      created_at: new Date().toISOString(),
    };
    datesList.push(resultEntry);
  }

  datesList.sort((left, right) => String(left.date).localeCompare(String(right.date)));
  spot.dates = datesList;

  if (resultEntry.done) {
    spot.done = 1;
  }

  persist();
  return structuredClone({
    entry: resultEntry,
    dates: spot.dates,
    spot_done: Boolean(spot.done),
  });
}

function handleCreateTrack(ctx: DemoRequestContext) {
  const created = {
    id: nextId++,
    trip_id: Number(ctx.body?.trip_id ?? 1),
    user_id: currentDemoUser.id,
    author_username: currentDemoUser.username,
    author_avatar: currentDemoUser.avatar,
    excursion_id: (ctx.body?.excursion_id as number | null) ?? null,
    title: null,
    visibility: (ctx.body?.visibility as string) ?? 'private',
    started_at: new Date().toISOString(),
    ended_at: null,
  };

  if (!store['/tracks']) {
    store['/tracks'] = [];
  }

  store['/tracks'].push(created);
  persist();
  return created;
}

function handleTrackStop(_ctx: DemoRequestContext, match: RegExpExecArray) {
  const trackId = Number(match[1]);
  const found = store['/tracks']?.find((track) => (track as { id: number }).id === trackId);

  if (found) {
    found.ended_at = new Date().toISOString();
  }

  persist();
  return found;
}

function handleTrackPoints(ctx: DemoRequestContext, match: RegExpExecArray) {
  const trackId = Number(match[1]);

  if (!store['/tracks/points']) {
    store['/tracks/points'] = [];
  }

  if (ctx.method === 'GET') {
    return store['/tracks/points'].filter(
      (point) => (point as { track_id: number }).track_id === trackId
    );
  }

  if (ctx.method === 'POST') {
    const rawPoints = Array.isArray(ctx.body?.points) ? ctx.body.points : [];
    const createdPoints = rawPoints.map((point) => ({
      id: nextId++,
      track_id: trackId,
      lat: Number((point as { lat: number }).lat),
      lng: Number((point as { lng: number }).lng),
      recorded_at: String(
        (point as { recorded_at?: string }).recorded_at ?? new Date().toISOString()
      ),
      accuracy: (point as { accuracy?: number }).accuracy ?? null,
      altitude: (point as { altitude?: number | null }).altitude ?? null,
    }));
    store['/tracks/points'].push(...createdPoints);
    persist();
    return createdPoints;
  }

  return UNHANDLED;
}

// --- Generic Collection CRUD Handlers ---

function handleCollectionGet(ctx: DemoRequestContext, collection: string) {
  const rawList = store[collection];
  const searchParams = new URLSearchParams(ctx.path.includes('?') ? ctx.path.split('?')[1] : '');
  const queryTripId = searchParams.get('trip_id') ? Number(searchParams.get('trip_id')) : undefined;

  if (queryTripId !== undefined) {
    const subMeta = SUB_COLLECTION_PARENT[collection];

    if (subMeta) {
      const parentIds = new Set(
        store[subMeta.parent]?.filter((item) => item.trip_id === queryTripId).map((item) => item.id)
      );
      return structuredClone(rawList.filter((item) => parentIds.has(item[subMeta.fk] as number)));
    }

    return structuredClone(rawList.filter((item) => item.trip_id === queryTripId));
  }

  if (collection === '/attachments') {
    const domain = searchParams.get('domain');
    const entityId = searchParams.get('entity_id')
      ? Number(searchParams.get('entity_id'))
      : undefined;
    const tripId = searchParams.get('trip_id') ? Number(searchParams.get('trip_id')) : undefined;
    return structuredClone(
      rawList.filter(
        (item) =>
          (tripId === undefined || (item as { trip_id?: number }).trip_id === tripId) &&
          (!domain || (item as { domain?: string }).domain === domain) &&
          (entityId === undefined || (item as { entity_id?: number }).entity_id === entityId)
      )
    );
  }

  return structuredClone(rawList);
}

function enrichCreatedSpot(
  created: Record<string, unknown>,
  id: number,
  body: Record<string, unknown> | undefined
) {
  const tripId = (body?.trip_id as number | undefined) ?? 1;
  const rawDates = Array.isArray(body?.dates) ? body.dates : [];
  const normalizedDates = normalizeDemoSpotDates(id, tripId, rawDates);
  created.dates = normalizedDates;
  created.done = body?.done || normalizedDates.some((entry) => entry.done === 1) ? 1 : 0;

  if (Array.isArray(body?.diary_ids)) {
    syncDemoPublishedDiaryLinks('spot_ids', id, tripId, body.diary_ids);
  }

  delete created.diary_ids;
}

function enrichCreatedIdea(
  created: Record<string, unknown>,
  id: number,
  body: Record<string, unknown> | undefined
) {
  const tripId = (body?.trip_id as number | undefined) ?? 1;
  created.done = body?.done ? 1 : 0;

  if (Array.isArray(body?.diary_ids)) {
    syncDemoPublishedDiaryLinks('excursion_ids', id, tripId, body.diary_ids);
  }

  delete created.diary_ids;
}

function enrichCreatedDiary(
  created: Record<string, unknown>,
  _id: number,
  body: Record<string, unknown> | undefined
) {
  const now = new Date().toISOString();
  created.author_id = currentDemoUser.id;
  created.author_username = currentDemoUser.username;
  created.author_avatar = currentDemoUser.avatar;
  created.title = (body?.title as string) ?? null;
  created.content = (body?.content as string) ?? '';
  created.content_format = (body?.content_format as string) ?? 'html';
  created.images = Array.isArray(body?.images) ? body.images : [];
  created.date = (body?.date as string) || now.slice(0, 10);
  created.created_at = now;
  created.updated_at = null;
  created.excursion_ids = Array.isArray(body?.excursion_ids) ? body.excursion_ids : [];
  created.spot_ids = Array.isArray(body?.spot_ids) ? body.spot_ids : [];
  created.editor_ids = [];
  created.is_draft = body?.is_draft ? 1 : 0;
}

function enrichCreatedNote(
  created: Record<string, unknown>,
  _id: number,
  body: Record<string, unknown> | undefined
) {
  const now = new Date().toISOString();
  created.created_by = currentDemoUser.id;
  created.author_id = currentDemoUser.id;
  created.author_username = currentDemoUser.username;
  created.author_avatar = currentDemoUser.avatar;
  created.title = (body?.title as string) ?? '';
  created.content = (body?.content as string) ?? '';
  created.content_format = (body?.content_format as string) ?? 'html';
  created.created_at = now;
  created.updated_at = null;
  created.is_draft = body?.is_draft ? 1 : 0;
}

function enrichCreatedAttachment(
  created: Record<string, unknown>,
  _id: number,
  body: Record<string, unknown> | undefined
) {
  const dataUrl = String(body?.data ?? '');
  const mimeMatch = /^data:([^;]+);base64,/i.exec(dataUrl);
  const mimeType = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
  const sizeBytes = Math.round((dataUrl.length * BASE64_NUMERATOR) / BASE64_DENOMINATOR);
  created.url = dataUrl;
  created.original_name = String(body?.filename ?? 'attachment');
  created.mime_type = mimeType;
  created.size_bytes = sizeBytes;
  created.created_at = new Date().toISOString();
}

const POST_ENRICHERS: Record<string, PostEnricher> = {
  '/spots': enrichCreatedSpot,
  '/ideas': enrichCreatedIdea,
  '/diary': enrichCreatedDiary,
  '/notes': enrichCreatedNote,
  '/attachments': enrichCreatedAttachment,
};

function handleCollectionPost(ctx: DemoRequestContext, collection: string) {
  const id = nextId++;
  const created: Record<string, unknown> = { ...(ctx.body ?? {}), id };

  if (Object.hasOwn(POST_ENRICHERS, collection)) {
    POST_ENRICHERS[collection](created, id, ctx.body);
  }

  store[collection] = [...store[collection], created];
  persist();
  return created;
}

function updateDemoSpot(id: number, body: Record<string, unknown> | undefined) {
  const existing = store['/spots']?.find((item) => (item as { id: number }).id === id);

  if (!existing) {
    return UNHANDLED;
  }

  const tripId = (existing.trip_id as number | undefined) ?? 1;
  const existingDates = Array.isArray(existing.dates)
    ? (existing.dates as Record<string, unknown>[])
    : [];
  const nextDates = Array.isArray(body?.dates)
    ? normalizeDemoSpotDates(id, tripId, body.dates, existingDates)
    : existingDates;
  let nextDone = existing.done ? 1 : 0;

  if (body?.done !== undefined) {
    nextDone = body.done ? 1 : 0;
  } else if (Array.isArray(body?.dates) && nextDates.some((entry) => entry.done === 1)) {
    nextDone = 1;
  }

  if (Array.isArray(body?.diary_ids)) {
    syncDemoPublishedDiaryLinks('spot_ids', id, tripId, body.diary_ids);
  }

  const updated: Record<string, unknown> = {
    ...existing,
    ...(body ?? {}),
    id,
    dates: nextDates,
    done: nextDone,
  };
  delete updated.diary_ids;
  store['/spots'] = store['/spots'].map((item) =>
    (item as { id: number }).id === id ? updated : item
  );
  persist();
  return updated;
}

function updateDemoIdea(id: number, body: Record<string, unknown> | undefined) {
  const existing = store['/ideas']?.find((item) => (item as { id: number }).id === id);

  if (!existing) {
    return UNHANDLED;
  }

  const tripId = (existing.trip_id as number | undefined) ?? 1;
  let nextDone = existing.done ? 1 : 0;

  if (body?.done !== undefined) {
    nextDone = body.done ? 1 : 0;
  }

  if (Array.isArray(body?.diary_ids)) {
    syncDemoPublishedDiaryLinks('excursion_ids', id, tripId, body.diary_ids);
  }

  const updated: Record<string, unknown> = {
    ...existing,
    ...(body ?? {}),
    id,
    done: nextDone,
  };
  delete updated.diary_ids;
  store['/ideas'] = store['/ideas'].map((item) =>
    (item as { id: number }).id === id ? updated : item
  );
  persist();
  return updated;
}

function updateDemoDiary(id: number, body: Record<string, unknown> | undefined) {
  const existing = store['/diary']?.find((item) => (item as { id: number }).id === id);

  if (!existing) {
    return UNHANDLED;
  }

  const now = new Date().toISOString();
  const existingEditorIds = Array.isArray(existing.editor_ids)
    ? (existing.editor_ids as number[])
    : [];
  const editorIds = [...existingEditorIds];

  if (currentDemoUser.id !== existing.author_id && !editorIds.includes(currentDemoUser.id)) {
    editorIds.push(currentDemoUser.id);
  }

  let isDraft = (existing.is_draft as number) ?? 0;

  if (body?.is_draft !== undefined) {
    isDraft = body.is_draft ? 1 : 0;
  }

  const updated = {
    ...existing,
    ...(body ?? {}),
    id,
    updated_at: now,
    editor_ids: editorIds,
    excursion_ids: resolveArray(body?.excursion_ids, existing.excursion_ids),
    spot_ids: resolveArray(body?.spot_ids, existing.spot_ids),
    images: resolveArray(body?.images, existing.images),
    is_draft: isDraft,
  };
  store['/diary'] = store['/diary'].map((item) =>
    (item as { id: number }).id === id ? updated : item
  );
  persist();
  return updated;
}

function updateDemoNote(id: number, body: Record<string, unknown> | undefined) {
  const existing = store['/notes']?.find((item) => (item as { id: number }).id === id);

  if (!existing) {
    return UNHANDLED;
  }

  const now = new Date().toISOString();
  const updated = {
    ...existing,
    ...(body ?? {}),
    id,
    updated_at: now,
  };
  store['/notes'] = store['/notes'].map((item) =>
    (item as { id: number }).id === id ? updated : item
  );
  persist();
  return updated;
}

const PUT_UPDATERS: Record<string, PutUpdater> = {
  '/spots': updateDemoSpot,
  '/ideas': updateDemoIdea,
  '/diary': updateDemoDiary,
  '/notes': updateDemoNote,
};

function handleCollectionPut(ctx: DemoRequestContext, collection: string) {
  if (/^\/trips\/\d+\/budget-mode$/.test(ctx.path)) {
    return {
      budget_mode: ctx.body?.budget_mode === 'separate' ? 'separate' : 'shared',
    };
  }

  const id = idFromPath(ctx.path);

  if (id != null && Object.hasOwn(PUT_UPDATERS, collection)) {
    const result = PUT_UPDATERS[collection](id, ctx.body);

    if (result !== UNHANDLED) {
      return result;
    }
  }

  store[collection] = store[collection].map((item) =>
    (item as { id: number }).id === id ? { ...item, ...(ctx.body ?? {}) } : item
  );
  const updated = store[collection].find((item) => (item as { id: number }).id === id);

  persist();
  return updated;
}

function handleCollectionDelete(ctx: DemoRequestContext, collection: string) {
  const id = idFromPath(ctx.path);

  if (collection === '/budget/budgets' && id != null) {
    handleDeleteBudget(id, ctx.path);
  }

  store[collection] = store[collection].filter((item) => (item as { id: number }).id !== id);
  persist();
  return undefined;
}

const COLLECTION_HANDLERS: Record<
  string,
  (ctx: DemoRequestContext, collection: string) => unknown
> = {
  GET: handleCollectionGet,
  POST: handleCollectionPost,
  PUT: handleCollectionPut,
  DELETE: handleCollectionDelete,
};

// --- Declarative Dispatch Tables ---

const EXACT_PATH_ROUTES: Record<string, DemoHandler> = {
  '/auth/me': () => structuredClone(currentDemoUser),
  '/auth/config': () => ({ registrationMode: 'off', contactAdminEnabled: true }),
  '/auth/contact-admin': methodOnly('POST', () => ({
    success: true,
    message: 'Deine Nachricht wurde an die Administration übermittelt.',
  })),
  '/admin/messages': methodOnly('GET', () => ({ messages: [], unreadCount: 0 })),
  '/legal': () => structuredClone(DEMO_LEGAL_CONFIG),
  '/auth/login': () => structuredClone(currentDemoUser),
  '/auth/register': () => structuredClone(currentDemoUser),
  '/auth/logout': () => undefined,
  '/build-info': handleBuildInfo,
  '/users/me/avatar': methodOnly('PUT', handleUpdateMyAvatar),
  '/users/me/username': methodOnly('PUT', handleUpdateMyUsername),
  '/users/me/email': methodOnly('PUT', handleUpdateMyEmail),
  '/users/me/email-pending': methodOnly('DELETE', handleDeletePendingEmail),
  '/users/me/resend-verification-email': methodOnly('POST', () => ({
    success: true,
    message: 'Bestätigungslink erneut versendet (Demo-Modus).',
  })),
  '/users/me/icon-settings': handleIconSettings,
  '/users/me/app-settings': handleAppSettings,
  '/feedback': methodOnly('POST', () => ({
    issueUrl: 'https://github.com/dmstern/reisotor/issues/demo',
    issueNumber: DEMO_FEEDBACK_ISSUE_NUMBER,
  })),
  '/images': methodOnly('POST', handleImageUpload),
  '/diary/images': methodOnly('POST', handleImageUpload),
  '/admin/settings': handleAdminSettings,
  '/admin/settings/vapid-generate': methodOnly('POST', handleGenerateVapidKey),
  '/users': handleUsersCollection,
};

function handleReminderSettings(ctx: DemoRequestContext): unknown {
  if (ctx.method === 'GET') {
    return structuredClone(demoReminderSettings);
  }

  if (ctx.method === 'PUT' && ctx.body) {
    const incoming = ctx.body as Record<string, unknown>;
    const nextChannels = structuredClone(demoReminderSettings.channels) as Record<
      string,
      { in_app: boolean; push: boolean; email: boolean }
    >;

    if (incoming.channels && typeof incoming.channels === 'object') {
      for (const [cat, cfg] of Object.entries(incoming.channels as Record<string, unknown>)) {
        if (cat in nextChannels && cfg && typeof cfg === 'object') {
          nextChannels[cat] = {
            ...nextChannels[cat],
            ...(cfg as Partial<{ in_app: boolean; push: boolean; email: boolean }>),
          };
        }
      }
    }

    demoReminderSettings = {
      ...demoReminderSettings,
      ...(incoming as Partial<typeof demoReminderSettings>),
      channels: nextChannels as typeof demoReminderSettings.channels,
    };
    return structuredClone(demoReminderSettings);
  }

  return UNHANDLED;
}

function handleMarkReminderRead(ctx: DemoRequestContext, match: RegExpExecArray): unknown {
  const reminderId = Number(match[1]);
  const list = store['/notifications'] ?? [];

  for (const entry of list) {
    if (entry.kind === 'reminder' && entry.id === reminderId) {
      entry.read = true;
    }
  }

  return undefined;
}

function handleEntityRemindersList(ctx: DemoRequestContext): unknown {
  const queryStr = ctx.path.includes('?') ? ctx.path.slice(ctx.path.indexOf('?') + 1) : '';
  const tripId = Number(new URLSearchParams(queryStr).get('trip_id'));
  const result = [];

  for (const record of demoEntityReminders.values()) {
    if (!tripId || record.trip_id === tripId) {
      result.push(structuredClone(record));
    }
  }

  return result;
}

function handleEntityReminderItem(ctx: DemoRequestContext, match: RegExpExecArray): unknown {
  const domain = match[1];
  const entityId = Number(match[2]);
  const key = `${domain}:${entityId}`;

  if (ctx.method === 'DELETE') {
    demoEntityReminders.delete(key);
    return undefined;
  }

  if (ctx.method === 'PUT' && ctx.body) {
    const incoming = ctx.body as {
      trip_id?: number;
      reminders?: Array<Record<string, unknown>>;
    };
    const record = {
      domain,
      entity_id: entityId,
      trip_id: Number(incoming.trip_id ?? 1),
      reminders: Array.isArray(incoming.reminders) ? structuredClone(incoming.reminders) : [],
      updated_at: new Date().toISOString(),
    };
    demoEntityReminders.set(key, record);
    return structuredClone(record);
  }

  return UNHANDLED;
}

const EXACT_BASE_PATH_ROUTES: Record<string, DemoHandler> = {
  '/push/vapid-public-key': methodOnly('GET', handleVapidPublicKey),
  '/tracks': methodOnly('POST', handleCreateTrack),
  '/reminders/settings': handleReminderSettings,
  '/reminders/entities': methodOnly('GET', handleEntityRemindersList),
};

const PATTERN_ROUTES: readonly PatternRoute[] = [
  {
    pattern: /^\/reminders\/entities\/(schedule|ideas|todos|spots)\/(-?\d+)$/,
    methods: ['PUT', 'DELETE'],
    handler: handleEntityReminderItem,
  },
  {
    pattern: /^\/notifications\/reminders\/(-?\d+)\/read$/,
    methods: ['POST'],
    handler: handleMarkReminderRead,
  },
  { pattern: /^\/admin\/messages\//, matchTarget: 'path', handler: handleAdminMessageItem },
  { pattern: /^\/trips\/(-?\d+)\/preferences$/, handler: handleTripPreferences },
  { pattern: /^\/trips\/(-?\d+)\/categories$/, methods: ['GET'], handler: handleTripCategoriesGet },
  {
    pattern: /^\/trips\/(-?\d+)\/categories\/[^/]+\/[^/]+\/usage$/,
    methods: ['GET'],
    handler: () => ({ usages: [] }),
  },
  {
    pattern: /^\/trips\/(-?\d+)\/categories$/,
    methods: ['POST'],
    handler: handleTripCategoriesPost,
  },
  {
    pattern: /^\/trips\/(-?\d+)\/categories\/(\d+)$/,
    methods: ['PUT', 'DELETE'],
    handler: handleTripCategoryItem,
  },
  {
    pattern: /^\/trips\/(-?\d+)\/categories\/(\d+)\/reset$/,
    methods: ['POST'],
    handler: handleTripCategoryReset,
  },
  {
    pattern: /^\/trips\/(-?\d+)\/categories\/hide$/,
    methods: ['POST'],
    handler: handleTripCategoryHide,
  },
  { pattern: /^\/trips\/-?\d+\/members$/, handler: () => structuredClone(currentDemoUsers) },
  { pattern: /^\/trips\/-?\d+\/region-info$/, handler: handleTripRegionInfo },
  {
    pattern: /^\/trips\/-?\d+\/routes\/directions$/,
    methods: ['POST'],
    handler: handleTripDirections,
  },
  { pattern: /^\/users\/(\d+)\/admin$/, methods: ['PUT'], handler: handleUserAdminFlag },
  { pattern: /^\/users\/(\d+)\/role$/, methods: ['PUT'], handler: handleUserRole },
  {
    pattern: /^\/users\/(\d+)\/reset-password$/,
    methods: ['POST'],
    handler: handleUserResetPassword,
  },
  { pattern: /^\/users\/(\d+)\/verify-email$/, methods: ['POST'], handler: handleUserVerifyEmail },
  { pattern: /^\/users\/(\d+)\/lock$/, methods: ['PUT'], handler: handleUserLock },
  { pattern: /^\/users\/(\d+)$/, methods: ['DELETE'], handler: handleDeleteUser },
  { pattern: /^\/users\/search/, matchTarget: 'path', handler: handleUserSearch },
  {
    pattern: /^\/(spots|ideas|notes|diary)\/(-?\d+)\/like$/,
    methods: ['POST'],
    handler: handleToggleLike,
  },
  {
    pattern: /^\/(spots|ideas|notes|diary)\/(-?\d+)\/comments$/,
    methods: ['POST'],
    handler: handleCreateComment,
  },
  {
    pattern: /^\/(spots|ideas|notes|diary)\/comments\/(-?\d+)\/like$/,
    methods: ['POST'],
    handler: handleToggleCommentLike,
  },
  {
    pattern: /^\/(spots|ideas|schedule)\/(-?\d+)\/done$/,
    methods: ['POST'],
    handler: handleToggleDone,
  },
  { pattern: /^\/spots\/(-?\d+)\/dates\/(-?\d+)$/, handler: handleSpotDateItem },
  { pattern: /^\/spots\/(-?\d+)\/dates$/, methods: ['POST'], handler: handleSpotDatesPost },
  { pattern: /^\/tracks\/(-?\d+)\/stop$/, methods: ['POST'], handler: handleTrackStop },
  { pattern: /^\/tracks\/(-?\d+)\/points$/, handler: handleTrackPoints },
];

function dispatchExactRoute(ctx: DemoRequestContext): unknown {
  if (Object.hasOwn(EXACT_PATH_ROUTES, ctx.path)) {
    const result = EXACT_PATH_ROUTES[ctx.path](ctx);

    if (result !== UNHANDLED) {
      return result;
    }
  }

  if (Object.hasOwn(EXACT_BASE_PATH_ROUTES, ctx.basePath)) {
    const result = EXACT_BASE_PATH_ROUTES[ctx.basePath](ctx);

    if (result !== UNHANDLED) {
      return result;
    }
  }

  return UNHANDLED;
}

function dispatchPatternRoute(ctx: DemoRequestContext): unknown {
  for (const route of PATTERN_ROUTES) {
    if (route.methods && !route.methods.includes(ctx.method)) {
      continue;
    }

    const target = route.matchTarget === 'path' ? ctx.path : ctx.basePath;
    const match = route.pattern.exec(target);

    if (!match) {
      continue;
    }

    const result = route.handler(ctx, match);

    if (result !== UNHANDLED) {
      return result;
    }
  }

  return UNHANDLED;
}

function dispatchCollectionCrud(ctx: DemoRequestContext): unknown {
  const collection = collectionOf(ctx.path);

  if (!(collection in store)) {
    // Unbekannter Pfad (z. B. Push-Abo, Standortfreigabe, Entwürfe) - im Demo-Modus bewusst
    // erfolgreich no-open statt einen Fehler zu werfen, damit die jeweilige View nicht hängen bleibt.
    return ctx.method === 'GET' ? [] : undefined;
  }

  const handler = COLLECTION_HANDLERS[ctx.method];
  return handler ? handler(ctx, collection) : undefined;
}

export async function demoRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  await delay();
  const ctx: DemoRequestContext = {
    path,
    basePath: path.split('?')[0],
    method: (options.method ?? 'GET').toUpperCase(),
    body:
      typeof options.body === 'string'
        ? (JSON.parse(options.body) as Record<string, unknown>)
        : undefined,
  };

  const exactResult = dispatchExactRoute(ctx);

  if (exactResult !== UNHANDLED) {
    return exactResult as T;
  }

  const patternResult = dispatchPatternRoute(ctx);

  if (patternResult !== UNHANDLED) {
    return patternResult as T;
  }

  return dispatchCollectionCrud(ctx) as T;
}
