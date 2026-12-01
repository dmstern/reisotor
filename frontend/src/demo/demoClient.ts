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
const SECONDS_PER_HOUR = 3600;
const DEMO_ROUTE_CURVE_OFFSET_DEG = 0.002;
const DEMO_PASSWORD_RADIX = 36;
const DEMO_PASSWORD_SLICE = -6;
const BASE64_NUMERATOR = 3;
const BASE64_DENOMINATOR = 4;

const DEMO_HTTP_BAD_REQUEST = 400;
const DEMO_HTTP_CONFLICT = 409;

function delay(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, DEMO_DELAY_MS));
}

export async function demoRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  await delay();
  const method = (options.method ?? 'GET').toUpperCase();
  const body =
    typeof options.body === 'string'
      ? (JSON.parse(options.body) as Record<string, unknown>)
      : undefined;
  const basePath = path.split('?')[0];

  // Einzelfall-Endpunkte, die kein einfaches Collection-CRUD sind.
  if (path === '/auth/me') {
    return structuredClone(currentDemoUser) as unknown as T;
  }

  if (path === '/auth/config') {
    return { registrationMode: 'off', contactAdminEnabled: true } as unknown as T;
  }

  if (path === '/auth/contact-admin' && method === 'POST') {
    return {
      success: true,
      message: 'Deine Nachricht wurde an die Administration übermittelt.',
    } as unknown as T;
  }

  if (path === '/admin/messages' && method === 'GET') {
    return { messages: [], unreadCount: 0 } as unknown as T;
  }

  if (path.startsWith('/admin/messages/')) {
    if (method === 'PUT') {
      return { success: true } as unknown as T;
    }

    if (method === 'DELETE') {
      return undefined as T;
    }
  }

  if (path === '/legal') {
    return structuredClone(DEMO_LEGAL_CONFIG) as unknown as T;
  }

  if (path === '/auth/login' || path === '/auth/register') {
    return structuredClone(currentDemoUser) as unknown as T;
  }

  if (path === '/auth/logout') {
    return undefined as T;
  }

  if (path === '/build-info') {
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
    } as unknown as T;
  }

  // --- Profile/User settings ---
  if (path === '/users/me/avatar' && method === 'PUT') {
    const avatar = String(body?.avatar ?? '👤');
    currentDemoUser.avatar = avatar;
    const meInList = currentDemoUsers.find((user) => user.id === currentDemoUser.id);

    if (meInList) {
      meInList.avatar = avatar;
    }

    return structuredClone(currentDemoUser) as unknown as T;
  }

  if (path === '/users/me/username' && method === 'PUT') {
    const username = String(body?.username ?? currentDemoUser.username);
    currentDemoUser.username = username;
    const meInList = currentDemoUsers.find((user) => user.id === currentDemoUser.id);

    if (meInList) {
      meInList.username = username;
    }

    return structuredClone(currentDemoUser) as unknown as T;
  }

  if (path === '/users/me/email' && method === 'PUT') {
    const email = String(body?.email ?? '');
    currentDemoUser.email = email;
    currentDemoUser.is_email_verified = true;
    currentDemoUser.pending_email = null;
    const meInList = currentDemoUsers.find((user) => user.id === currentDemoUser.id);

    if (meInList) {
      meInList.email = email;
      meInList.is_email_verified = true;
    }

    return {
      requiresVerification: false,
      email,
      is_email_verified: true,
      message: 'E-Mail-Adresse erfolgreich gespeichert (Demo-Modus)',
    } as unknown as T;
  }

  if (path === '/users/me/email-pending' && method === 'DELETE') {
    currentDemoUser.pending_email = null;
    return undefined as unknown as T;
  }

  if (path === '/users/me/resend-verification-email' && method === 'POST') {
    return {
      success: true,
      message: 'Bestätigungslink erneut versendet (Demo-Modus).',
    } as unknown as T;
  }

  if (path === '/users/me/icon-settings') {
    if (method === 'GET') {
      return (store['/users/me/icon-settings']?.[0] ?? {}) as unknown as T;
    }

    if (method === 'PUT') {
      store['/users/me/icon-settings'] = [(body ?? {}) as Record<string, unknown>];
      persist();
      return (body ?? {}) as unknown as T;
    }
  }

  if (path === '/users/me/app-settings') {
    if (method === 'GET') {
      return (store['/users/me/app-settings']?.[0] ?? {}) as unknown as T;
    }

    if (method === 'PUT') {
      const settings =
        (body as { settings?: Record<string, unknown> })?.settings ??
        (body as Record<string, unknown>) ??
        {};
      store['/users/me/app-settings'] = [settings];
      persist();
      return settings as unknown as T;
    }
  }

  // --- Feedback & Image upload ---
  if (path === '/feedback' && method === 'POST') {
    return {
      issueUrl: 'https://github.com/dmstern/reisotor/issues/demo',
      issueNumber: 999,
    } as unknown as T;
  }

  if ((path === '/images' || path === '/diary/images') && method === 'POST') {
    return {
      url: String(body?.data ?? ''),
      original_name: String(body?.filename ?? 'Bild'),
    } as unknown as T;
  }

  // --- Push public key ---
  if (basePath === '/push/vapid-public-key' && method === 'GET') {
    return {
      publicKey: demoAdminSettings.push.vapidPublicKey || 'BC_DEMO_KEY_PUBLIC_1234567890abcdef',
    } as unknown as T;
  }

  // --- Trip user preferences endpoints (/trips/:id/preferences) ---
  const tripPreferencesMatch = /^\/trips\/(-?\d+)\/preferences$/.exec(basePath);

  if (tripPreferencesMatch) {
    const tripId = Number(tripPreferencesMatch[1]);
    const userId = currentDemoUser.id;
    const list = (store['/trip_user_preferences'] ?? []) as unknown as Array<
      TripUserPreferences & { trip_id: number; user_id: number }
    >;
    const existing = list.find((entry) => entry.trip_id === tripId && entry.user_id === userId);
    const currentPrefs: TripUserPreferences = existing
      ? {
          spots_view_mode: existing.spots_view_mode,
          spots_group_by: existing.spots_group_by,
          spots_sort_mode: existing.spots_sort_mode,
          spots_category_filter: [...existing.spots_category_filter],
          spots_status_filter: [...existing.spots_status_filter],
          spots_tour_role_filter: [...existing.spots_tour_role_filter],
        }
      : {
          spots_view_mode: 'cards',
          spots_group_by: 'category',
          spots_sort_mode: 'date',
          spots_category_filter: [],
          spots_status_filter: [],
          spots_tour_role_filter: [],
        };

    if (method === 'GET') {
      return structuredClone(currentPrefs) as unknown as T;
    }

    if (method === 'PUT' && body && typeof body === 'object') {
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
          ? body.spots_category_filter.filter((v): v is string => typeof v === 'string')
          : currentPrefs.spots_category_filter,
        spots_status_filter: Array.isArray(body.spots_status_filter)
          ? body.spots_status_filter.filter((v): v is SpotStatusFilter =>
              VALID_STATUS_FILTERS.has(v as SpotStatusFilter)
            )
          : currentPrefs.spots_status_filter,
        spots_tour_role_filter: Array.isArray(body.spots_tour_role_filter)
          ? body.spots_tour_role_filter.filter((v): v is SpotTourRoleFilter =>
              VALID_TOUR_ROLE_FILTERS.has(v as SpotTourRoleFilter)
            )
          : currentPrefs.spots_tour_role_filter,
      };

      const record = { ...nextPrefs, trip_id: tripId, user_id: userId };

      if (!store['/trip_user_preferences']) {
        store['/trip_user_preferences'] = [];
      }

      const idx = list.findIndex((entry) => entry.trip_id === tripId && entry.user_id === userId);

      if (idx >= 0) {
        store['/trip_user_preferences'][idx] = record;
      } else {
        store['/trip_user_preferences'].push(record);
      }

      persist();
      return structuredClone(nextPrefs) as unknown as T;
    }
  }

  // --- Trip categories endpoints (/trips/:id/categories, /trips/:id/categories/:id, etc.) ---
  const tripCategoriesGetMatch = /^\/trips\/(-?\d+)\/categories$/.exec(basePath);

  if (tripCategoriesGetMatch && method === 'GET') {
    const tripId = Number(tripCategoriesGetMatch[1]);
    const filterType = new URLSearchParams(path.includes('?') ? path.split('?')[1] : '').get(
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
    return { categories: structuredClone(filtered) } as unknown as T;
  }

  const tripCategoryUsageMatch = /^\/trips\/(-?\d+)\/categories\/[^/]+\/[^/]+\/usage$/.exec(
    basePath
  );

  if (tripCategoryUsageMatch && method === 'GET') {
    return { usages: [] } as unknown as T;
  }

  if (tripCategoriesGetMatch && method === 'POST') {
    const tripId = Number(tripCategoriesGetMatch[1]);
    const id = nextId++;
    const created = {
      id,
      trip_id: tripId,
      type: (body?.type as string) || 'spot',
      name: String(body?.name ?? '').trim(),
      icon: (body?.icon as string) || 'category',
      emoji: (body?.emoji as string) || '🏷️',
      color: (body?.color as string) || null,
      default_name: (body?.default_name as string) || null,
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
    return structuredClone(created) as unknown as T;
  }

  const tripCategoryItemMatch = /^\/trips\/(-?\d+)\/categories\/(\d+)$/.exec(basePath);

  if (tripCategoryItemMatch && method === 'PUT') {
    const catId = Number(tripCategoryItemMatch[2]);
    const list = (store['/trip_categories'] || []) as Array<{ id: number }>;
    const existing = list.find((category) => category.id === catId);

    if (existing) {
      Object.assign(existing, body ?? {});
      persist();
      return structuredClone(existing) as unknown as T;
    }

    const created = { id: catId, ...(body ?? {}), usage_count: 0 };
    list.push(created);
    persist();
    return structuredClone(created) as unknown as T;
  }

  if (tripCategoryItemMatch && method === 'DELETE') {
    const catId = Number(tripCategoryItemMatch[2]);

    if (store['/trip_categories']) {
      store['/trip_categories'] = (store['/trip_categories'] as Array<{ id: number }>).filter(
        (category) => category.id !== catId
      );
      persist();
    }

    return { success: true } as unknown as T;
  }

  const tripCategoryResetMatch = /^\/trips\/(-?\d+)\/categories\/(\d+)\/reset$/.exec(basePath);

  if (tripCategoryResetMatch && method === 'POST') {
    const catId = Number(tripCategoryResetMatch[2]);

    if (store['/trip_categories']) {
      store['/trip_categories'] = (store['/trip_categories'] as Array<{ id: number }>).filter(
        (category) => category.id !== catId
      );
      persist();
    }

    return { success: true } as unknown as T;
  }

  const tripCategoryHideMatch = /^\/trips\/(-?\d+)\/categories\/hide$/.exec(basePath);

  if (tripCategoryHideMatch && method === 'POST') {
    const tripId = Number(tripCategoryHideMatch[1]);
    const { type, name, is_hidden } = (body ?? {}) as {
      type?: string;
      name?: string;
      is_hidden?: boolean | number;
    };

    if (type && name) {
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
    }

    return { success: true } as unknown as T;
  }

  // --- Trip members & region info ---
  if (/^\/trips\/-?\d+\/members$/.test(basePath)) {
    return structuredClone(currentDemoUsers) as unknown as T;
  }

  if (/^\/trips\/-?\d+\/region-info$/.test(basePath)) {
    return {
      countryName: 'Portugal',
      languages: ['Portugiesisch'],
      currency: { code: 'EUR', name: 'Euro' },
      exchangeRate: null,
      advisory: null,
    } as unknown as T;
  }

  if (/^\/trips\/-?\d+\/routes\/directions$/.test(basePath) && method === 'POST') {
    const { from_lat, from_lng, to_lat, to_lng, transport_type } = (body ?? {}) as {
      from_lat?: number;
      from_lng?: number;
      to_lat?: number;
      to_lng?: number;
      transport_type?: string;
    };

    if (from_lat != null && from_lng != null && to_lat != null && to_lng != null) {
      const dLat = ((to_lat - from_lat) * Math.PI) / 180;
      const dLng = ((to_lng - from_lng) * Math.PI) / 180;
      const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos((from_lat * Math.PI) / 180) *
          Math.cos((to_lat * Math.PI) / 180) *
          Math.sin(dLng / 2) *
          Math.sin(dLng / 2);
      const centralAngle = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      const distKm = EARTH_RADIUS_KM * centralAngle;
      const distance_meters = Math.round(distKm * 1000 * ROUTE_DETOUR_FACTOR);
      let speedKmh = 60;

      if (transport_type === 'Fahrrad') {
        speedKmh = BIKE_SPEED_KMH;
      } else if (transport_type === 'zu Fuß') {
        speedKmh = WALK_SPEED_KMH;
      }

      const duration_seconds = Math.round((distance_meters / (speedKmh * 1000)) * SECONDS_PER_HOUR);
      let profile = 'driving-car';

      if (transport_type === 'Fahrrad') {
        profile = 'cycling-regular';
      } else if (transport_type === 'zu Fuß') {
        profile = 'foot-walking';
      }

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
      } as unknown as T;
    }
  }

  if (path === '/admin/settings') {
    if (method === 'GET') {
      return { settings: structuredClone(demoAdminSettings) } as unknown as T;
    }

    if (method === 'PUT') {
      const payload = body as Record<string, Record<string, unknown>>;

      if (payload.registration) {
        Object.assign(demoAdminSettings.registration, payload.registration);
      }

      if (payload.legal) {
        Object.assign(demoAdminSettings.legal, payload.legal);
      }

      if (payload.geo) {
        Object.assign(demoAdminSettings.geo, payload.geo);

        if (payload.geo.clearOrsApiKey) {
          demoAdminSettings.geo.isOrsApiKeySet = false;
        } else if (payload.geo.orsApiKey) {
          demoAdminSettings.geo.isOrsApiKeySet = true;
        }
      }

      if (payload.email) {
        Object.assign(demoAdminSettings.email, payload.email);

        if (payload.email.clearSmtpPass) {
          demoAdminSettings.email.isSmtpPassSet = false;
        } else if (payload.email.smtpPass) {
          demoAdminSettings.email.isSmtpPassSet = true;
        }
      }

      if (payload.feedback) {
        Object.assign(demoAdminSettings.feedback, payload.feedback);

        if (payload.feedback.clearGithubToken) {
          demoAdminSettings.feedback.isGithubTokenSet = false;
        } else if (payload.feedback.githubToken) {
          demoAdminSettings.feedback.isGithubTokenSet = true;
        }
      }

      if (payload.push) {
        Object.assign(demoAdminSettings.push, payload.push);

        if (payload.push.clearVapidKeys) {
          demoAdminSettings.push.vapidPublicKey = '';
          demoAdminSettings.push.isVapidPrivateKeySet = false;
        }
      }

      return { settings: structuredClone(demoAdminSettings) } as unknown as T;
    }
  }

  if (path === '/admin/settings/vapid-generate' && method === 'POST') {
    demoAdminSettings.push.vapidPublicKey = 'BC_NEW_DEMO_KEY_' + Date.now();
    demoAdminSettings.push.isVapidPrivateKeySet = true;
    return {
      publicKey: demoAdminSettings.push.vapidPublicKey,
      isPrivateKeySet: true,
    } as unknown as T;
  }

  if (path === '/users') {
    if (method === 'GET') {
      return structuredClone(currentDemoUsers) as unknown as T;
    }

    if (method === 'POST') {
      const newUser = {
        id: Date.now(),
        username: String(body?.username ?? 'NeuerNutzer'),
        email: body?.email ? String(body.email) : null,
        avatar: String(body?.avatar ?? '🙂'),
        is_admin: Boolean(body?.is_admin),
        must_change_password: true,
      };
      currentDemoUsers.push(newUser as unknown as User);
      return structuredClone(newUser) as unknown as T;
    }
  }

  const adminMatch = /^\/users\/(\d+)\/admin$/.exec(basePath);

  if (adminMatch && method === 'PUT') {
    const targetId = Number(adminMatch[1]);
    const user = currentDemoUsers.find((candidateUser) => candidateUser.id === targetId);

    if (user) {
      user.is_admin = Boolean(body?.is_admin);
      return structuredClone(user) as unknown as T;
    }
  }

  const roleMatch = /^\/users\/(\d+)\/role$/.exec(basePath);

  if (roleMatch && method === 'PUT') {
    const targetId = Number(roleMatch[1]);
    const user = currentDemoUsers.find((candidateUser) => candidateUser.id === targetId);

    if (user) {
      const role = (body?.role as string) ?? 'plus';
      user.is_admin = role === 'admin';
      user.is_restricted = role === 'restricted';
      user.restricted = role === 'restricted';
      return structuredClone(user) as unknown as T;
    }
  }

  const resetPasswordMatch = /^\/users\/(\d+)\/reset-password$/.exec(basePath);

  if (resetPasswordMatch && method === 'POST') {
    const targetId = Number(resetPasswordMatch[1]);
    const user = currentDemoUsers.find((candidateUser) => candidateUser.id === targetId);
    const tempPw =
      (body?.temporaryPassword as string)?.trim() ||
      `Demo-${Math.random().toString(DEMO_PASSWORD_RADIX).slice(DEMO_PASSWORD_SLICE)}`;
    return {
      temporaryPassword: tempPw,
      resetUrl: `${window.location.origin}/reset-password?token=demo-token-${targetId}`,
      emailSent: false,
      username: user?.username ?? 'demo-user',
      message: 'Passwort erfolgreich zurückgesetzt',
    } as unknown as T;
  }

  const verifyEmailMatch = /^\/users\/(\d+)\/verify-email$/.exec(basePath);

  if (verifyEmailMatch && method === 'POST') {
    const targetId = Number(verifyEmailMatch[1]);
    const user = currentDemoUsers.find((candidateUser) => candidateUser.id === targetId);

    if (user) {
      user.is_email_verified = true;
      return { success: true, is_email_verified: true } as unknown as T;
    }
  }

  const lockMatch = /^\/users\/(\d+)\/lock$/.exec(basePath);

  if (lockMatch && method === 'PUT') {
    const targetId = Number(lockMatch[1]);
    const user = currentDemoUsers.find((candidateUser) => candidateUser.id === targetId);

    if (user) {
      user.is_locked = Boolean(body?.is_locked);
      return structuredClone(user) as unknown as T;
    }
  }

  const deleteUserMatch = /^\/users\/(\d+)$/.exec(basePath);

  if (deleteUserMatch && method === 'DELETE') {
    const targetId = Number(deleteUserMatch[1]);
    const idx = currentDemoUsers.findIndex((candidateUser) => candidateUser.id === targetId);

    if (idx !== -1) {
      currentDemoUsers.splice(idx, 1);
    }

    return {} as T;
  }

  if (path.startsWith('/users/search')) {
    const searchQuery = (
      new URLSearchParams(path.split('?')[1] ?? '').get('q') ?? ''
    ).toLowerCase();
    return currentDemoUsers.filter((candidateUser) =>
      candidateUser.username.toLowerCase().includes(searchQuery)
    ) as unknown as T;
  }

  // --- Likes toggling (/spots/:id/like, /ideas/:id/like, /notes/:id/like, /diary/:id/like) ---
  const domainFkKeys: Record<string, string> = {
    ideas: 'idea_id',
    diary: 'entry_id',
    notes: 'note_id',
  };

  const likeMatch = /^\/(spots|ideas|notes|diary)\/(-?\d+)\/like$/.exec(basePath);

  if (likeMatch && method === 'POST') {
    const domain = likeMatch[1];
    const targetId = Number(likeMatch[2]);
    const likesKey = `/${domain === 'ideas' ? 'ideas' : domain}/likes`;
    const fkKey = domainFkKeys[domain] ?? 'spot_id';

    if (!(likesKey in store)) {
      store[likesKey] = [];
    }

    const existingIdx = store[likesKey].findIndex(
      (item) => item[fkKey] === targetId && item.user_id === currentDemoUser.id
    );

    if (existingIdx !== -1) {
      store[likesKey].splice(existingIdx, 1);
      persist();
      return { liked: false } as unknown as T;
    }

    store[likesKey].push({ id: nextId++, [fkKey]: targetId, user_id: currentDemoUser.id });
    persist();
    return { liked: true } as unknown as T;
  }

  // --- Comments posting (/spots/:id/comments, /ideas/:id/comments, /notes/:id/comments, /diary/:id/comments) ---
  const commentMatch = /^\/(spots|ideas|notes|diary)\/(-?\d+)\/comments$/.exec(basePath);

  if (commentMatch && method === 'POST') {
    const domain = commentMatch[1];
    const targetId = Number(commentMatch[2]);
    const commentsKey = `/${domain}/comments`;
    const fkKey = domainFkKeys[domain] ?? 'spot_id';

    if (!(commentsKey in store)) {
      store[commentsKey] = [];
    }

    const created = {
      id: nextId++,
      [fkKey]: targetId,
      author_id: currentDemoUser.id,
      content: String(body?.content ?? ''),
      created_at: new Date().toISOString(),
    };
    store[commentsKey].push(created);
    persist();
    return created as unknown as T;
  }

  // --- Comment Likes toggling (/spots/comments/:id/like, /ideas/comments/:id/like, /notes/comments/:id/like, /diary/comments/:id/like) ---
  const commentLikeMatch = /^\/(spots|ideas|notes|diary)\/comments\/(-?\d+)\/like$/.exec(basePath);

  if (commentLikeMatch && method === 'POST') {
    const domain = commentLikeMatch[1];
    const commentId = Number(commentLikeMatch[2]);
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
    return { liked: comment.liked, like_count: comment.like_count } as unknown as T;
  }

  // --- Done toggles (/spots/:id/done, /ideas/:id/done, /schedule/:id/done) ---
  const doneMatch = /^\/(spots|ideas|schedule)\/(-?\d+)\/done$/.exec(basePath);

  if (doneMatch && method === 'POST') {
    const domain = doneMatch[1];
    const targetId = Number(doneMatch[2]);
    const coll = `/${domain}`;
    const doneVal = body?.done ? 1 : 0;
    const existing = store[coll]?.find((item) => (item as { id: number }).id === targetId) as
      (Record<string, unknown> & { dates?: Array<Record<string, unknown>> }) | undefined;

    if (existing) {
      existing.done = doneVal;

      if (domain === 'spots' && Array.isArray(existing.dates)) {
        existing.dates = existing.dates.map((entry) => ({ ...entry, done: doneVal }));
      }
    }

    persist();
    return { done: !!doneVal } as unknown as T;
  }

  // --- Spot dates (/spots/:id/dates, /spots/:id/dates/:dateId) ---
  const spotDateItemMatch = /^\/spots\/(-?\d+)\/dates\/(-?\d+)$/.exec(basePath);

  if (spotDateItemMatch) {
    const spotId = Number(spotDateItemMatch[1]);
    const dateId = Number(spotDateItemMatch[2]);
    const spot = store['/spots']?.find((item) => (item as { id: number }).id === spotId) as
      (Record<string, unknown> & { dates?: Array<Record<string, unknown>> }) | undefined;

    if (spot && Array.isArray(spot.dates)) {
      if (method === 'PATCH') {
        const idx = spot.dates.findIndex((entry) => entry.id === dateId);

        if (idx >= 0) {
          const current = spot.dates[idx];
          const updatedEntry = {
            ...current,
            ...(body?.date !== undefined ? { date: String(body.date) } : {}),
            ...(body?.done !== undefined ? { done: body.done ? 1 : 0 } : {}),
          };
          spot.dates = spot.dates.map((entry, entryIdx) =>
            entryIdx === idx ? updatedEntry : entry
          );
          spot.dates.sort((left, right) => String(left.date).localeCompare(String(right.date)));

          if (body?.done !== undefined) {
            spot.done = spot.dates.some((entry) => Boolean(entry.done)) ? 1 : 0;
          }

          persist();
          return structuredClone({
            entry: updatedEntry,
            dates: spot.dates,
            spot_done: Boolean(spot.done),
          }) as unknown as T;
        }
      }

      if (method === 'DELETE') {
        spot.dates = spot.dates.filter((entry) => entry.id !== dateId);
        persist();
        return { ok: true } as unknown as T;
      }
    }

    return undefined as T;
  }

  const spotDatesMatch = /^\/spots\/(-?\d+)\/dates$/.exec(basePath);

  if (spotDatesMatch && method === 'POST') {
    const spotId = Number(spotDatesMatch[1]);
    const spot = store['/spots']?.find((item) => (item as { id: number }).id === spotId) as
      | (Record<string, unknown> & { dates?: Array<Record<string, unknown>>; trip_id?: number })
      | undefined;

    if (spot) {
      const dateStr = String(body?.date ?? '').trim();
      const doneVal = body?.done ? 1 : 0;
      const datesList = Array.isArray(spot.dates) ? [...spot.dates] : [];
      const existingIdx = datesList.findIndex((entry) => entry.date === dateStr);
      let resultEntry: Record<string, unknown>;

      if (existingIdx >= 0) {
        resultEntry = {
          ...datesList[existingIdx],
          done: body?.done !== undefined ? doneVal : datesList[existingIdx].done,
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
      }) as unknown as T;
    }

    return undefined as T;
  }

  // --- Track recording endpoints (/tracks, /tracks/:id/stop, /tracks/:id/points) ---
  if (basePath === '/tracks' && method === 'POST') {
    const created = {
      id: nextId++,
      trip_id: Number(body?.trip_id ?? 1),
      user_id: currentDemoUser.id,
      author_username: currentDemoUser.username,
      author_avatar: currentDemoUser.avatar,
      excursion_id: (body?.excursion_id as number | null) ?? null,
      title: null,
      visibility: (body?.visibility as string) ?? 'private',
      started_at: new Date().toISOString(),
      ended_at: null,
    };

    if (!store['/tracks']) {
      store['/tracks'] = [];
    }

    store['/tracks'].push(created);
    persist();
    return created as unknown as T;
  }

  const trackStopMatch = /^\/tracks\/(-?\d+)\/stop$/.exec(basePath);

  if (trackStopMatch && method === 'POST') {
    const trackId = Number(trackStopMatch[1]);
    const found = store['/tracks']?.find((track) => (track as { id: number }).id === trackId);

    if (found) {
      found.ended_at = new Date().toISOString();
    }

    persist();
    return found as unknown as T;
  }

  const trackPointsMatch = /^\/tracks\/(-?\d+)\/points$/.exec(basePath);

  if (trackPointsMatch) {
    const trackId = Number(trackPointsMatch[1]);

    if (!store['/tracks/points']) {
      store['/tracks/points'] = [];
    }

    if (method === 'GET') {
      return store['/tracks/points'].filter(
        (point) => (point as { track_id: number }).track_id === trackId
      ) as unknown as T;
    }

    if (method === 'POST') {
      const rawPoints = Array.isArray(body?.points) ? body.points : [];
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
      return createdPoints as unknown as T;
    }
  }

  const collection = collectionOf(path);

  if (!(collection in store)) {
    // Unbekannter Pfad (z. B. Push-Abo, Standortfreigabe, Entwürfe) - im Demo-Modus bewusst
    // erfolgreich no-open statt einen Fehler zu werfen, damit die jeweilige View nicht hängen bleibt.
    return (method === 'GET' ? [] : undefined) as unknown as T;
  }

  if (method === 'GET') {
    const rawList = store[collection];
    const searchParams = new URLSearchParams(path.includes('?') ? path.split('?')[1] : '');
    const queryTripId = searchParams.get('trip_id')
      ? Number(searchParams.get('trip_id'))
      : undefined;

    if (queryTripId !== undefined) {
      // Filtern nach trip_id (oder verknüpfter Eltern-ID für Sub-Collections)
      if (collection === '/spots/likes' || collection === '/spots/comments') {
        const tripSpotIds = new Set(
          store['/spots']?.filter((spot) => spot.trip_id === queryTripId).map((spot) => spot.id)
        );
        return structuredClone(
          rawList.filter((item) => tripSpotIds.has(item.spot_id as number))
        ) as unknown as T;
      }

      if (collection === '/ideas/likes' || collection === '/ideas/comments') {
        const tripIdeaIds = new Set(
          store['/ideas']?.filter((e) => e.trip_id === queryTripId).map((e) => e.id)
        );
        return structuredClone(
          rawList.filter((item) => tripIdeaIds.has(item.idea_id as number))
        ) as unknown as T;
      }

      if (collection === '/diary/likes' || collection === '/diary/comments') {
        const tripEntryIds = new Set(
          store['/diary']
            ?.filter((diaryEntry) => diaryEntry.trip_id === queryTripId)
            .map((diaryEntry) => diaryEntry.id)
        );
        return structuredClone(
          rawList.filter((item) => tripEntryIds.has(item.entry_id as number))
        ) as unknown as T;
      }

      if (collection === '/notes/comments') {
        const tripNoteIds = new Set(
          store['/notes']?.filter((note) => note.trip_id === queryTripId).map((note) => note.id)
        );
        return structuredClone(
          rawList.filter((item) => tripNoteIds.has(item.note_id as number))
        ) as unknown as T;
      }

      // Standard-Filterung für alle Sammlungen mit `trip_id`
      return structuredClone(
        rawList.filter((item) => item.trip_id === queryTripId)
      ) as unknown as T;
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
      ) as unknown as T;
    }

    return structuredClone(rawList) as unknown as T;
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

  if (method === 'POST') {
    const id = nextId++;
    const created: Record<string, unknown> = { ...(body ?? {}), id };

    if (collection === '/spots') {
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

    if (collection === '/ideas') {
      const tripId = (body?.trip_id as number | undefined) ?? 1;
      created.done = body?.done ? 1 : 0;

      if (Array.isArray(body?.diary_ids)) {
        syncDemoPublishedDiaryLinks('excursion_ids', id, tripId, body.diary_ids);
      }

      delete created.diary_ids;
    }

    if (collection === '/diary') {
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

    if (collection === '/notes') {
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

    if (collection === '/attachments') {
      const dataUrl = String(body?.data ?? '');
      const mimeMatch = /^data:([^;]+);base64,/i.exec(dataUrl);
      const mimeType = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
      const sizeBytes = Math.round((dataUrl.length * BASE64_NUMERATOR) / BASE64_DENOMINATOR);
      (created as Record<string, unknown>).url = dataUrl;
      (created as Record<string, unknown>).original_name = String(body?.filename ?? 'attachment');
      (created as Record<string, unknown>).mime_type = mimeType;
      (created as Record<string, unknown>).size_bytes = sizeBytes;
      (created as Record<string, unknown>).created_at = new Date().toISOString();
    }

    store[collection] = [...store[collection], created];

    persist();
    return created as unknown as T;
  }

  if (method === 'PUT') {
    if (/^\/trips\/\d+\/budget-mode$/.test(path)) {
      return {
        budget_mode: body?.budget_mode === 'separate' ? 'separate' : 'shared',
      } as unknown as T;
    }

    const id = idFromPath(path);

    if (collection === '/spots' && id != null) {
      const existing = store['/spots']?.find((item) => (item as { id: number }).id === id);

      if (existing) {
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
        return updated as unknown as T;
      }
    }

    if (collection === '/ideas' && id != null) {
      const existing = store['/ideas']?.find((item) => (item as { id: number }).id === id);

      if (existing) {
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
        return updated as unknown as T;
      }
    }

    if (collection === '/diary' && id != null) {
      const existing = store['/diary']?.find((item) => (item as { id: number }).id === id);

      if (existing) {
        const now = new Date().toISOString();
        const existingEditorIds = Array.isArray(existing.editor_ids)
          ? (existing.editor_ids as number[])
          : [];
        const editorIds = [...existingEditorIds];

        if (currentDemoUser.id !== existing.author_id && !editorIds.includes(currentDemoUser.id)) {
          editorIds.push(currentDemoUser.id);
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
        return updated as unknown as T;
      }
    }

    if (collection === '/notes' && id != null) {
      const existing = store['/notes']?.find((item) => (item as { id: number }).id === id);

      if (existing) {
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
        return updated as unknown as T;
      }
    }

    store[collection] = store[collection].map((item) =>
      (item as { id: number }).id === id ? { ...item, ...(body ?? {}) } : item
    );
    const updated = store[collection].find((item) => (item as { id: number }).id === id);

    persist();
    return updated as unknown as T;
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

  if (method === 'DELETE') {
    const id = idFromPath(path);

    if (collection === '/budget/budgets' && id != null) {
      handleDeleteBudget(id, path);
    }

    store[collection] = store[collection].filter((item) => (item as { id: number }).id !== id);

    persist();
    return undefined as T;
  }

  return undefined as T;
}
