import type { Trip, TripMember, TripRole } from '../api/types';

export interface TripRoleMeta {
  role: TripRole;
  label: string;
  shortDescription: string;
  badgeVariant: 'accent-secondary' | 'primary' | 'default';
  sortOrder: number;
}

export const TRIP_ROLE_META: Record<TripRole, TripRoleMeta> = {
  admin: {
    role: 'admin',
    label: 'Trip-Admin',
    shortDescription:
      'Verwaltet Urlaubsdaten, Einstellungen, Kategorien, Mitglieder und Einladungs-Links.',
    badgeVariant: 'accent-secondary',
    sortOrder: 0,
  },
  member: {
    role: 'member',
    label: 'Mitreisende:r',
    shortDescription:
      'Plant aktiv mit (Termine, Karte, Listen, Tagebuch, Budget), verwaltet aber keine Mitglieder oder Urlaubs-Einstellungen.',
    badgeVariant: 'primary',
    sortOrder: 1,
  },
  guest: {
    role: 'guest',
    label: 'Gast',
    shortDescription:
      'Lesender Zugriff auf freigegebene Highlights des Urlaubs (Tagebuch, Fotos, Karte & Touren).',
    badgeVariant: 'default',
    sortOrder: 2,
  },
};

export const TRIP_ROLE_RANK: Record<TripRole, number> = {
  guest: 1,
  member: 2,
  admin: 3,
};

/**
 * Liefert true, wenn die aktuell eingeloggte Person Admin dieses Urlaubs ist.
 * Fehlt `my_role` (z. B. in älteren Test-Fixtures oder im Demo-Modus), wird aus
 * Abwärtskompatibilität von `'admin'` ausgegangen.
 */
export function isTripAdmin(trip?: Pick<Trip, 'my_role'> | null): boolean {
  if (!trip) {
    return false;
  }

  return (trip.my_role ?? 'admin') === 'admin';
}

export function isTripGuest(trip?: Pick<Trip, 'my_role'> | null): boolean {
  if (!trip) {
    return false;
  }

  return trip.my_role === 'guest';
}

export function getTripRoleLabel(role: TripRole): string {
  return TRIP_ROLE_META[role]?.label ?? role;
}

export function getTripRoleBadgeVariant(
  role: TripRole
): 'accent-secondary' | 'primary' | 'default' {
  return TRIP_ROLE_META[role]?.badgeVariant ?? 'default';
}

const UNKNOWN_ROLE_SORT_ORDER = 99;

export function sortTripMembers<T extends Pick<TripMember, 'role' | 'username'>>(
  members: readonly T[]
): T[] {
  return [...members].sort((a, b) => {
    const orderDiff =
      (TRIP_ROLE_META[a.role]?.sortOrder ?? UNKNOWN_ROLE_SORT_ORDER) -
      (TRIP_ROLE_META[b.role]?.sortOrder ?? UNKNOWN_ROLE_SORT_ORDER);

    if (orderDiff !== 0) {
      return orderDiff;
    }

    return a.username.localeCompare(b.username, 'de', { sensitivity: 'base' });
  });
}

export function buildInviteUrl(token: string): string {
  if (typeof window === 'undefined') {
    return `/invite/${token}`;
  }

  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${window.location.origin}${normalizedBase}invite/${encodeURIComponent(token)}`;
}

/**
 * Validiert ein Redirect-Ziel aus der Login-Query, um Open-Redirects zu verhindern.
 * Erlaubt ausschließlich interne relative Pfade (beginnend mit genau einem `/`),
 * die nicht wieder auf `/login` zeigen.
 */
export function sanitizeRedirectPath(raw: unknown): string | null {
  if (typeof raw !== 'string') {
    return null;
  }

  const trimmed = raw.trim();

  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return null;
  }

  if (trimmed === '/login' || trimmed.startsWith('/login?')) {
    return null;
  }

  return trimmed;
}
