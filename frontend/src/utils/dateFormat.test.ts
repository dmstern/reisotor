import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import {
  endOfWeek,
  formatDate,
  formatDateTime,
  formatLastLogin,
  formatTripDateRange,
  formatWeekdayDate,
  fromLocalDatetimeInputValue,
  isFutureDate,
  isNewWeek,
  startOfWeek,
  toLocalDateString,
  toLocalDatetimeInputValue,
} from './dateFormat';
import { useCalendarSettingsStore } from '../stores/calendarSettings';

// Testumgebung ist 'node' (vite.config.ts), es gibt daher kein globales localStorage – ein
// minimaler In-Memory-Stub reicht, calendarSettings.ts braucht nur getItem/setItem.
function createLocalStorageStub(): Storage {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
    clear: () => store.clear(),
    key: () => null,
    get length() {
      return store.size;
    },
  } as Storage;
}

// formatDate()/startOfWeek() lesen calendarSettings über Pinia – jeder Test braucht eine frische,
// aktive Pinia-Instanz (sonst würde ein in einem früheren Test gesetzter Store-Wert nachwirken).
beforeEach(() => {
  vi.stubGlobal('localStorage', createLocalStorageStub());
  setActivePinia(createPinia());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('formatDate', () => {
  it('formats as DD.MM.YYYY by default (deutsches Format)', () => {
    expect(formatDate('2026-03-05')).toBe('05.03.2026');
  });

  it('formats as YYYY-MM-DD when dateFormat is "iso"', () => {
    useCalendarSettingsStore().dateFormat = 'iso';
    expect(formatDate('2026-03-05')).toBe('2026-03-05');
  });

  it('formats as MM/DD/YYYY when dateFormat is "us"', () => {
    useCalendarSettingsStore().dateFormat = 'us';
    expect(formatDate('2026-03-05')).toBe('03/05/2026');
  });

  it('omits the year when includeYear is false', () => {
    expect(formatDate('2026-03-05', { includeYear: false })).toBe('05.03');
    useCalendarSettingsStore().dateFormat = 'iso';
    expect(formatDate('2026-03-05', { includeYear: false })).toBe('03-05');
  });
});

describe('formatDateTime', () => {
  it('appends HH:mm regardless of dateFormat', () => {
    expect(formatDateTime('2026-03-05T14:30:00')).toBe('05.03.2026 14:30');
  });
});

describe('formatWeekdayDate', () => {
  it('combines the (always-German) short weekday name with the numeric date', () => {
    // 2026-03-05 ist ein Donnerstag.
    expect(formatWeekdayDate('2026-03-05')).toBe('Do, 05.03');
  });
});

describe('startOfWeek', () => {
  // 2026-03-04 ist ein Mittwoch. Lokale Zeit (kein "Z"/ISO-UTC) statt new Date(dateOnlyString),
  // damit der Test unabhängig von der Zeitzone des Testrunners exakt Mittwoch 12 Uhr lokal trifft.
  const wednesday = new Date(2026, 2, 4, 12, 0, 0);

  it('returns the preceding Monday by default', () => {
    const result = startOfWeek(wednesday);
    expect(result.getDay()).toBe(1);
    expect([result.getFullYear(), result.getMonth(), result.getDate()]).toEqual([2026, 2, 2]);
  });

  it('returns the preceding Sunday when weekStart is "sunday"', () => {
    useCalendarSettingsStore().weekStart = 'sunday';
    const result = startOfWeek(wednesday);
    expect(result.getDay()).toBe(0);
    expect([result.getFullYear(), result.getMonth(), result.getDate()]).toEqual([2026, 2, 1]);
  });
});

describe('endOfWeek', () => {
  const wednesday = new Date(2026, 2, 4, 12, 0, 0);

  it('returns the following Sunday by default (Monday-start week)', () => {
    const result = endOfWeek(wednesday);
    expect(result.getDay()).toBe(0);
    expect([result.getFullYear(), result.getMonth(), result.getDate()]).toEqual([2026, 2, 8]);
  });

  it('returns the following Saturday when weekStart is "sunday"', () => {
    useCalendarSettingsStore().weekStart = 'sunday';
    const result = endOfWeek(wednesday);
    expect(result.getDay()).toBe(6);
    expect([result.getFullYear(), result.getMonth(), result.getDate()]).toEqual([2026, 2, 7]);
  });
});

describe('formatTripDateRange (#212)', () => {
  it('omits the year when before the trip in the same calendar year', () => {
    const now = new Date(2026, 7, 1); // 01.08.2026
    expect(formatTripDateRange('2026-08-10', '2026-08-20', now)).toBe('10.08 – 20.08');
  });

  it('omits the year when currently in the trip in the same calendar year', () => {
    const now = new Date(2026, 7, 15); // 15.08.2026
    expect(formatTripDateRange('2026-08-10', '2026-08-20', now)).toBe('10.08 – 20.08');
  });

  it('omits the year on the last day of the trip in the same calendar year', () => {
    const now = new Date(2026, 7, 20); // 20.08.2026
    expect(formatTripDateRange('2026-08-10', '2026-08-20', now)).toBe('10.08 – 20.08');
  });

  it('includes the year when in a calendar year prior to the trip', () => {
    const now = new Date(2025, 11, 15); // 15.12.2025
    expect(formatTripDateRange('2026-08-10', '2026-08-20', now)).toBe('10.08.2026 – 20.08.2026');
  });

  it('includes the year on the day after the trip ends and beyond', () => {
    const now = new Date(2026, 7, 21); // 21.08.2026
    expect(formatTripDateRange('2026-08-10', '2026-08-20', now)).toBe('10.08.2026 – 20.08.2026');
  });

  it('includes the year when trip spans multiple calendar years', () => {
    const now = new Date(2026, 11, 29); // 29.12.2026
    expect(formatTripDateRange('2026-12-28', '2027-01-05', now)).toBe('28.12.2026 – 05.01.2027');
  });

  it('handles optional / missing dates gracefully (#319)', () => {
    expect(formatTripDateRange(null, null)).toBe('Datum noch offen');
    expect(formatTripDateRange('2026-08-10', null)).toBe('10.08.2026');
    expect(formatTripDateRange(null, '2026-08-20')).toBe('20.08.2026');
  });

  it('respects dateFormat setting (iso / us)', () => {
    const now = new Date(2026, 7, 21);
    useCalendarSettingsStore().dateFormat = 'iso';
    expect(formatTripDateRange('2026-08-10', '2026-08-20', now)).toBe('2026-08-10 – 2026-08-20');

    useCalendarSettingsStore().dateFormat = 'us';
    expect(formatTripDateRange('2026-08-10', '2026-08-20', now)).toBe('08/10/2026 – 08/20/2026');
  });
});

describe('toLocalDatetimeInputValue', () => {
  it('formats ISO string to YYYY-MM-DDTHH:mm format in local time', () => {
    const testDate = new Date(2026, 8, 18, 14, 30); // 18.09.2026 14:30
    expect(toLocalDatetimeInputValue(testDate.toISOString())).toBe('2026-09-18T14:30');
  });

  it('returns empty string for null, undefined or invalid input', () => {
    expect(toLocalDatetimeInputValue(null)).toBe('');
    expect(toLocalDatetimeInputValue(undefined)).toBe('');
    expect(toLocalDatetimeInputValue('')).toBe('');
    expect(toLocalDatetimeInputValue('invalid-date')).toBe('');
  });
});

describe('fromLocalDatetimeInputValue', () => {
  it('converts YYYY-MM-DDTHH:mm input string to ISO string', () => {
    const iso = fromLocalDatetimeInputValue('2026-09-18T14:30');
    expect(iso).toBeTruthy();
    const parsed = new Date(iso!);
    expect(parsed.getFullYear()).toBe(2026);
    expect(parsed.getMonth()).toBe(8);
    expect(parsed.getDate()).toBe(18);
    expect(parsed.getHours()).toBe(14);
    expect(parsed.getMinutes()).toBe(30);
  });

  it('returns null for null, undefined or empty value', () => {
    expect(fromLocalDatetimeInputValue(null)).toBeNull();
    expect(fromLocalDatetimeInputValue(undefined)).toBeNull();
    expect(fromLocalDatetimeInputValue('')).toBeNull();
    expect(fromLocalDatetimeInputValue('invalid')).toBeNull();
  });
});

describe('formatLastLogin', () => {
  const baseTime = new Date('2026-10-30T14:00:00.000Z');

  it('returns "Nie" for null, undefined or empty value', () => {
    expect(formatLastLogin(null)).toBe('Nie');
    expect(formatLastLogin(undefined)).toBe('Nie');
    expect(formatLastLogin('')).toBe('Nie');
  });

  it('returns "—" for invalid dates', () => {
    expect(formatLastLogin('invalid-date')).toBe('—');
  });

  it('handles recent times correctly', () => {
    // 30 seconds ago
    expect(formatLastLogin('2026-10-30T13:59:30.000Z', baseTime)).toBe('Gerade eben');
    // slight future tolerance (clock skew)
    expect(formatLastLogin('2026-10-30T14:01:00.000Z', baseTime)).toBe('Gerade eben');
    // 15 minutes ago
    expect(formatLastLogin('2026-10-30T13:45:00.000Z', baseTime)).toBe('vor 15 Min.');
    // 1 hour ago
    expect(formatLastLogin('2026-10-30T13:00:00.000Z', baseTime)).toBe('vor 1 Std.');
    // 5 hours ago
    expect(formatLastLogin('2026-10-30T09:00:00.000Z', baseTime)).toBe('vor 5 Std.');
  });

  it('handles days, weeks, months and years correctly', () => {
    // 1 day ago
    expect(formatLastLogin('2026-10-29T14:00:00.000Z', baseTime)).toBe('Gestern');
    // 4 days ago
    expect(formatLastLogin('2026-10-26T14:00:00.000Z', baseTime)).toBe('vor 4 Tagen');
    // 1 week ago (7 days)
    expect(formatLastLogin('2026-10-23T14:00:00.000Z', baseTime)).toBe('vor 1 Woche');
    // 3 weeks ago (21 days)
    expect(formatLastLogin('2026-10-09T14:00:00.000Z', baseTime)).toBe('vor 3 Wochen');
    // 1 month ago (35 days)
    expect(formatLastLogin('2026-09-25T14:00:00.000Z', baseTime)).toBe('vor 1 Monat');
    // 4 months ago (120 days)
    expect(formatLastLogin('2026-07-01T14:00:00.000Z', baseTime)).toBe('vor 4 Monaten');
    // 1 year ago (400 days)
    expect(formatLastLogin('2025-09-25T14:00:00.000Z', baseTime)).toBe('vor 1 Jahr');
    // 2 years ago (800 days)
    expect(formatLastLogin('2024-08-20T14:00:00.000Z', baseTime)).toBe('vor 2 Jahren');
  });
});

describe('isNewWeek', () => {
  it('detects week boundary on Monday by default', () => {
    // 2026-11-29 is Sunday, 2026-11-30 is Monday, 2026-12-01 is Tuesday
    expect(isNewWeek('2026-11-29', '2026-11-30')).toBe(true);
    expect(isNewWeek('2026-11-30', '2026-12-01')).toBe(false);
    expect(isNewWeek(undefined, '2026-11-30')).toBe(false);
  });

  it('respects Sunday weekStart setting', () => {
    useCalendarSettingsStore().weekStart = 'sunday';
    // 2026-11-28 is Saturday, 2026-11-29 is Sunday, 2026-11-30 is Monday
    expect(isNewWeek('2026-11-28', '2026-11-29')).toBe(true);
    expect(isNewWeek('2026-11-29', '2026-11-30')).toBe(false);
  });
});

describe('isFutureDate', () => {
  const now = new Date(2026, 11, 27, 18, 0, 0); // 2026-12-27 local

  it('returns false for empty, null, undefined or invalid values', () => {
    expect(isFutureDate(null, now)).toBe(false);
    expect(isFutureDate(undefined, now)).toBe(false);
    expect(isFutureDate('', now)).toBe(false);
    expect(isFutureDate('invalid', now)).toBe(false);
  });

  it('returns false for past dates and today', () => {
    expect(isFutureDate('2025-07-15', now)).toBe(false);
    expect(isFutureDate('2026-12-26', now)).toBe(false);
    expect(isFutureDate(toLocalDateString(now), now)).toBe(false);
    expect(isFutureDate('2026-12-27T23:59:59', now)).toBe(false);
  });

  it('returns true strictly for future dates', () => {
    expect(isFutureDate('2026-12-28', now)).toBe(true);
    expect(isFutureDate('2027-01-10', now)).toBe(true);
    expect(isFutureDate('2099-07-15T08:00:00', now)).toBe(true);
  });
});
