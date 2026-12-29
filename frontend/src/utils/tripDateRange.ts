/** Reine Hilfsfunktionen rund um den Urlaubs-Zeitraum (Start-/Enddatum des aktuellen Urlaubs).
 *  Bewusst ohne Store-Zugriff, damit die Prüfung einfach testbar bleibt – der zuständige Store
 *  (`stores/trip.ts`) wird von der aufrufenden Stelle übergeben. */

import { ISO_DATE_LENGTH } from './dateFormat';

export interface TripDateRange {
  start_date?: string | null;
  end_date?: string | null;
}

/** Prüft, ob ein Datum (`YYYY-MM-DD`, toleriert angehängte Uhrzeit) außerhalb des
 *  Urlaubszeitraums liegt. Ohne Urlaubs-Start- und Enddatum gibt es keine Abweichung (false), ein
 *  fehlendes Start- bzw. Enddatum lässt den Zeitraum nach unten bzw. oben offen. Reine
 *  String-Vergleiche genügen, da beide Seiten ISO-formatiert sind. */
export function isDateOutsideTrip(
  date: string | null | undefined,
  trip: TripDateRange | null | undefined
): boolean {
  if (!date || !(trip?.start_date || trip?.end_date)) {
    return false;
  }

  const day = date.slice(0, ISO_DATE_LENGTH);

  if (trip.start_date && day < trip.start_date) {
    return true;
  }

  return Boolean(trip.end_date && day > trip.end_date);
}

/** Filtert Datumskandidaten auf diejenigen außerhalb des Urlaubszeitraums – eindeutig
 *  (dedupliziert) und aufsteigend sortiert, damit der Warn-Dialog (#1053) eine stabile,
 *  kompakte Liste zeigen kann. Leere/fehlende Kandidaten werden ignoriert. */
export function findDatesOutsideTrip(
  dates: (string | null | undefined)[],
  trip: TripDateRange | null | undefined
): string[] {
  const uniqueDays = [...new Set(dates.map((date) => (date || '').slice(0, ISO_DATE_LENGTH)))];

  return uniqueDays.filter((day) => day && isDateOutsideTrip(day, trip)).sort();
}
