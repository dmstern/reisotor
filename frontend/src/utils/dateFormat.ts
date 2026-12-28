import { useCalendarSettingsStore } from '../stores/calendarSettings';

function pad2(num: number): string {
  return String(num).padStart(2, '0');
}

/** Prüft, ob ein Datumsstring (`YYYY-MM-DD`, optional mit Zeitanteil) streng nach dem lokalen
 *  heutigen Kalendertag liegt. Vergangenheit und heute geben `false` zurück. */
export function isFutureDate(dateStr?: string | null, now: Date = new Date()): boolean {
  if (!dateStr || !ISO_DATE_PREFIX_PATTERN.test(dateStr)) {
    return false;
  }

  return dateStr.slice(0, ISO_DATE_LENGTH) > toLocalDateString(now);
}

/** Lokaler Kalendertag (am Gerät) als 'YYYY-MM-DD' - bewusst NICHT `date.toISOString().slice(0,
 *  10)`: das rechnet zuerst auf UTC um, was den Kalendertag in jeder Zeitzone östlich von UTC
 *  (z. B. Europa) einen Teil des Tages lang fälschlich auf den VORTAG verschiebt (z. B. 00:30 Uhr
 *  MESZ/UTC+2 ist bereits 22:30 UTC des Vortags). Betraf u. a. den Wochenanfang im Kalender-
 *  Monatsraster und den "Bis zur Abreise"-Countdown im Dashboard. */
export function toLocalDateString(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** Zentrale Zahlen-Datumsformatierung, ersetzt die zuvor über die App verstreuten, lokal je Datei
 *  duplizierten `toLocaleDateString('de-DE', ...)`-Aufrufe. Respektiert die in SettingsView.vue
 *  einstellbare `calendarSettings.dateFormat` (deutsch/ISO/US) statt fest `'de-DE'` zu verwenden. */
export function formatDate(
  dateStr: string,
  { includeYear = true }: { includeYear?: boolean } = {}
): string {
  const calendarSettings = useCalendarSettingsStore();
  const parsedDate = new Date(dateStr);
  const day = pad2(parsedDate.getDate());
  const month = pad2(parsedDate.getMonth() + 1);
  const year = parsedDate.getFullYear();

  switch (calendarSettings.dateFormat) {
    case 'iso':
      return includeYear ? `${year}-${month}-${day}` : `${month}-${day}`;
    case 'us':
      return includeYear ? `${month}/${day}/${year}` : `${month}/${day}`;
    default:
      return includeYear ? `${day}.${month}.${year}` : `${day}.${month}`;
  }
}

/** Datum + feste Uhrzeit (Uhrzeit-Format ist nicht Teil der Datumsformat-Einstellung). */
export function formatDateTime(dateStr: string): string {
  const parsedDate = new Date(dateStr);
  const hours = pad2(parsedDate.getHours());
  const minutes = pad2(parsedDate.getMinutes());
  return `${formatDate(dateStr)} ${hours}:${minutes}`;
}

const weekdayShortFormatter = new Intl.DateTimeFormat('de-DE', { weekday: 'short' });

/** Kurzer Wochentagsname + Tag/Monat (ohne Jahr), z. B. "So., 15.03". Der Wochentagsname bleibt
 *  bewusst immer deutsch (die App-UI-Sprache ist durchgängig Deutsch) – nur die Zahlenformatierung
 *  respektiert calendarSettings.dateFormat. Nicht für lange Datumsüberschriften mit ausgeschriebenem
 *  Monatsnamen gedacht (z. B. ScheduleView.vue's Tages-Detail-Überschrift "Montag, 15. März") – das
 *  bleibt bewusst eine reine Prosa-Formatierung, unabhängig von der Zahlenformat-Einstellung. */
export function formatWeekdayDate(dateStr: string): string {
  return `${weekdayShortFormatter.format(new Date(dateStr))}, ${formatDate(dateStr, { includeYear: false })}`;
}

const WEEKDAY_OFFSET_MONDAY = 6;
const DAYS_IN_WEEK = 7;
const WEEK_END_OFFSET_DAYS = 6;
const ISO_YEAR_LENGTH = 4;
/** Länge eines ISO-Datums (`YYYY-MM-DD`) – zentral exportiert, damit alle Stellen, die Datums-
 *  Strings an dieser Länge kürzen (z. B. tripDateRange.ts, Tagebuch-Baseline), denselben Wert
 *  nutzen, statt eigene Kopien der Magic Number zu pflegen. */
export const ISO_DATE_LENGTH = 10;
const ISO_DATE_PREFIX_PATTERN = /^\d{4}-\d{2}-\d{2}/;
const MS_PER_MINUTE = 60000;
const DAYS_PER_MONTH_APPROX = 30;
const DAYS_PER_YEAR = 365;

/** Montag/Sonntag-Start der Woche, in der `date` liegt – respektiert calendarSettings.weekStart.
 *  Montag-Fall: dieselbe (getDay()+6)%7-Formel wie zuvor hart codiert in ScheduleView.vue. */
export function startOfWeek(date: Date): Date {
  const calendarSettings = useCalendarSettingsStore();
  const result = new Date(date);
  const offset =
    calendarSettings.weekStart === 'sunday'
      ? result.getDay()
      : (result.getDay() + WEEKDAY_OFFSET_MONDAY) % DAYS_IN_WEEK;
  result.setDate(result.getDate() - offset);
  return result;
}

/** Letzter Tag derselben Woche (6 Tage nach startOfWeek) – für das Monatsraster (ScheduleView.vue's
 *  monthWeeks), das führende/nachfolgende Tage aus Nachbarmonaten bis zum vollen Wochenanfang/-ende
 *  auffüllt, unabhängig vom eingestellten Wochenanfang. */
export function endOfWeek(date: Date): Date {
  const result = startOfWeek(date);
  result.setDate(result.getDate() + WEEK_END_OFFSET_DAYS);
  return result;
}

/** Prüft, ob zwischen zwei aufeinanderfolgenden Tagen (`YYYY-MM-DD`) eine neue Kalenderwoche
 *  beginnt – respektiert `calendarSettings.weekStart` (Montag oder Sonntag). */
export function isNewWeek(prevDateStr: string | undefined, currDateStr: string): boolean {
  if (!prevDateStr || !currDateStr) {
    return false;
  }

  const prevDate = new Date(`${prevDateStr}T00:00:00`);
  const currDate = new Date(`${currDateStr}T00:00:00`);

  if (isNaN(prevDate.getTime()) || isNaN(currDate.getTime())) {
    return false;
  }

  return toLocalDateString(startOfWeek(prevDate)) !== toLocalDateString(startOfWeek(currDate));
}

/**
 * Datumsbereich für das Urlaubsbanner (#212).
 * Regel:
 * - Vor/während des Urlaubs im selben Kalenderjahr: Jahr weglassen (z. B. "12.08. – 20.08.")
 * - Im Kalenderjahr vor dem Urlaub (z. B. heute 2025, Urlaub 2026): Jahr anzeigen (z. B. "12.08.2026 – 20.08.2026")
 * - Zeitraum nach dem Urlaub (auch schon ab dem Folgetag): Jahr anzeigen (z. B. "12.08.2026 – 20.08.2026")
 * - Jahresübergreifender Urlaub: Jahr anzeigen (z. B. "28.12.2026 – 05.01.2027")
 */
export function formatTripDateRange(
  startDateStr?: string | null,
  endDateStr?: string | null,
  now: Date = new Date()
): string {
  if (!startDateStr && !endDateStr) {
    return 'Datum noch offen';
  }

  if (startDateStr && !endDateStr) {
    return formatDate(startDateStr);
  }

  if (!startDateStr && endDateStr) {
    return formatDate(endDateStr);
  }

  const today = toLocalDateString(now);
  const currentYear = now.getFullYear();
  const startYear = parseInt(startDateStr!.slice(0, ISO_YEAR_LENGTH), 10);
  const endYear = parseInt(endDateStr!.slice(0, ISO_YEAR_LENGTH), 10);

  const isPastTrip = today > endDateStr!;
  const isFutureYearTrip = currentYear < startYear;
  const isCrossYearTrip = startYear !== endYear;

  const includeYear = isPastTrip || isFutureYearTrip || isCrossYearTrip;

  return `${formatDate(startDateStr!, { includeYear })} – ${formatDate(endDateStr!, { includeYear })}`;
}

/** Konvertiert einen ISO-Timestamp in das für <input type="datetime-local"> erforderliche Format
 *  'YYYY-MM-DDTHH:mm' (in lokaler Zeit des Browsers). */
export function toLocalDatetimeInputValue(dateStr?: string | null): string {
  if (!dateStr) {
    return '';
  }

  const parsedDate = new Date(dateStr);

  if (isNaN(parsedDate.getTime())) {
    return '';
  }

  return `${parsedDate.getFullYear()}-${pad2(parsedDate.getMonth() + 1)}-${pad2(parsedDate.getDate())}T${pad2(parsedDate.getHours())}:${pad2(parsedDate.getMinutes())}`;
}

/** Konvertiert den Wert eines <input type="datetime-local"> ('YYYY-MM-DDTHH:mm') zurück
 *  in einen ISO-String. Gibt null zurück, wenn der String ungültig oder leer ist. */
export function fromLocalDatetimeInputValue(val?: string | null): string | null {
  if (!val) {
    return null;
  }

  const parsedDate = new Date(val);

  if (isNaN(parsedDate.getTime())) {
    return null;
  }

  return parsedDate.toISOString();
}

/**
 * Formatiert den Zeitpunkt des letzten Logins kompakt und menschenlesbar (z. B. für Admin-Listen).
 * Gibt "Nie" zurück, wenn kein Datum vorliegt.
 */
export function formatLastLogin(dateStr?: string | null, now: Date = new Date()): string {
  if (!dateStr) {
    return 'Nie';
  }

  const parsedDate = new Date(dateStr);

  if (isNaN(parsedDate.getTime())) {
    return '—';
  }

  const diffMs = now.getTime() - parsedDate.getTime();

  if (diffMs < 0) {
    return 'Gerade eben';
  }

  const diffMinutes = Math.floor(diffMs / MS_PER_MINUTE);

  if (diffMinutes < 1) {
    return 'Gerade eben';
  }

  if (diffMinutes < 60) {
    return `vor ${diffMinutes} Min.`;
  }

  const diffHours = Math.floor(diffMinutes / 60);

  if (diffHours < 24) {
    return diffHours === 1 ? 'vor 1 Std.' : `vor ${diffHours} Std.`;
  }

  const diffDays = Math.floor(diffHours / 24);

  if (diffDays === 1) {
    return 'Gestern';
  }

  if (diffDays < DAYS_IN_WEEK) {
    return `vor ${diffDays} Tagen`;
  }

  if (diffDays < DAYS_PER_MONTH_APPROX) {
    const weeks = Math.floor(diffDays / DAYS_IN_WEEK);
    return weeks === 1 ? 'vor 1 Woche' : `vor ${weeks} Wochen`;
  }

  if (diffDays < DAYS_PER_YEAR) {
    const months = Math.floor(diffDays / DAYS_PER_MONTH_APPROX);
    return months === 1 ? 'vor 1 Monat' : `vor ${months} Monaten`;
  }

  const years = Math.floor(diffDays / DAYS_PER_YEAR);
  return years === 1 ? 'vor 1 Jahr' : `vor ${years} Jahren`;
}
