import { ref } from 'vue';
import { useTripStore } from '../stores/trip';
import { findDatesOutsideTrip } from '../utils/tripDateRange';

/** Globaler Speichern-Bestätigungs-Dialog für Datumsangaben außerhalb des Urlaubszeitraums
 *  (#1053). Modul-weiter Singleton-State nach dem Muster von useToast/useErrorNotifier: Der
 *  Dialog wird einmal in App.vue gemountet, die Speichern-Abläufe der Formulare (Spot, Termin,
 *  Tour, Tagebuch) fragen hier nach, ob wirklich gespeichert werden soll. */

const isOpen = ref(false);
const outsideDates = ref<string[]>([]);

let pendingResolve: ((accepted: boolean) => void) | null = null;

export function useOutsideTripDateConfirm() {
  const tripStore = useTripStore();

  /** Prüft die Datumskandidaten gegen den Zeitraum des aktuellen Urlaubs. Liegt mindestens
   *  eines außerhalb, wird der Warn-Dialog geöffnet und erst nach der Entscheidung fortgefahren.
   *  Löst mit true auf, wenn gespeichert werden soll („Ja, speichern“ oder kein Datum
   *  auffällig), sonst mit false („Nein, ändern“ oder Dialog geschlossen) – die aufrufende
   *  Stelle bricht dann das Speichern ab und lässt das Formular geöffnet. */
  async function confirmOutsideTripDates(dates: (string | null | undefined)[]): Promise<boolean> {
    const outside = findDatesOutsideTrip(dates, tripStore.currentTrip);

    if (outside.length === 0) {
      return true;
    }

    // Nie zwei offene Bestätigungen: eine ggf. noch laufende gilt als abgelehnt.
    if (pendingResolve) {
      pendingResolve(false);
    }

    outsideDates.value = outside;
    isOpen.value = true;

    return new Promise<boolean>((resolve) => {
      pendingResolve = resolve;
    });
  }

  /** Schließt den Dialog und gibt die Entscheidung an den wartenden Aufrufer weiter. */
  function settleOutsideTripDateConfirm(accepted: boolean) {
    if (!isOpen.value) {
      return;
    }

    isOpen.value = false;
    outsideDates.value = [];

    const resolve = pendingResolve;
    pendingResolve = null;
    resolve?.(accepted);
  }

  return {
    isOpen,
    outsideDates,
    confirmOutsideTripDates,
    settleOutsideTripDateConfirm,
  };
}
