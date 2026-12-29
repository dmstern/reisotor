import { computed, onBeforeUnmount, onMounted, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useDrawersStore } from '../stores/drawers';
import { useExcursionsStore } from '../stores/excursions';
import { useSpotsStore } from '../stores/spots';
import { isFutureDate } from '../utils/dateFormat';
import { useOutsideTripDateConfirm } from './useOutsideTripDateConfirm';

export interface UsePendingScheduleOptions {
  standalone?: boolean;
}

/**
 * Verwaltet den Klick-Workflow zum Einplanen von Touren und Spots im Kalender
 * (inkl. 'confirm-done'-Modus und Rücksprung zur aufrufenden Karte per Hash).
 */
export function usePendingSchedule(options: UsePendingScheduleOptions = {}) {
  const router = useRouter();
  const drawers = useDrawersStore();
  const excursionsStore = useExcursionsStore();
  const spotsStore = useSpotsStore();
  const { confirmOutsideTripDates } = useOutsideTripDateConfirm();

  const pendingScheduleLabel = computed(() => {
    const pending = drawers.pendingSchedule;

    if (!pending) {
      return null;
    }

    if (pending.kind === 'excursion') {
      return excursionsStore.excursions.find((e) => e.id === pending.id)?.title ?? null;
    }

    return spotsStore.spots.find((spot) => spot.id === pending.id)?.title ?? null;
  });

  // Blau-Highlighting der Kalendertage, solange der Einplanen-/Auswahlmodus aktiv ist
  watch(
    () => drawers.pendingSchedule,
    (pending) => document.body.classList.toggle('is-dragging-calendar', !!pending),
    { immediate: true }
  );
  onBeforeUnmount(() => document.body.classList.remove('is-dragging-calendar'));

  function returnToCard(kind: 'excursion' | 'spot', id: number) {
    if (!options.standalone) {
      return;
    }

    router.push(`/excursions#${kind}-${id}`);
  }

  async function finishPendingSchedule(
    pending: { kind: 'excursion' | 'spot'; id: number; mode: 'plan' | 'confirm-done' },
    date: string
  ) {
    // #1053: Auch der im Kalender ausgewählte Tag wird gegen den Urlaubszeitraum geprüft (wie in
    // den Formularen) – bei „Nein, ändern“ bleibt der Auswahlmodus aktiv, es wird nichts
    // gespeichert und es kann ein anderer Tag gewählt werden.
    if (!(await confirmOutsideTripDates([date]))) {
      return;
    }

    const shouldMarkDone = pending.mode === 'confirm-done' && !isFutureDate(date);

    if (pending.kind === 'excursion') {
      await excursionsStore.setDate(pending.id, date);

      if (shouldMarkDone) {
        await excursionsStore.setDone(pending.id, true);
      }
    } else {
      await spotsStore.addDate(pending.id, date, shouldMarkDone ? true : undefined);
    }

    drawers.clearPendingSchedule();
    returnToCard(pending.kind, pending.id);
  }

  function cancelPendingSchedule() {
    const pending = drawers.pendingSchedule;

    if (!pending) {
      return;
    }

    drawers.clearPendingSchedule();
    returnToCard(pending.kind, pending.id);
  }

  function onEscape(event: KeyboardEvent) {
    if (event.key === 'Escape' && drawers.pendingSchedule) {
      cancelPendingSchedule();
    }
  }

  onMounted(() => document.addEventListener('keydown', onEscape));
  onBeforeUnmount(() => document.removeEventListener('keydown', onEscape));

  return {
    pendingSchedule: computed(() => drawers.pendingSchedule),
    pendingScheduleLabel,
    finishPendingSchedule,
    cancelPendingSchedule,
    returnToCard,
  };
}
