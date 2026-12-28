import { computed, toValue, type ComputedRef, type MaybeRefOrGetter, type Ref } from 'vue';
import type { Spot } from '../api/types';
import { useExcursionsStore } from '../stores/excursions';
import { useSpotsStore } from '../stores/spots';
import { useScheduleStore } from '../stores/schedule';
import { useDrawersStore } from '../stores/drawers';
import { resolveSpotStatus, type ScheduledSpotItem } from '../utils/spotStatus';
import { isFutureDate } from '../utils/dateFormat';
import { useOutsideTripDateConfirm } from './useOutsideTripDateConfirm';
import {
  DATES_POPOVER_WIDTH_PX,
  UNPLANNED_POPOVER_HEIGHT_PX,
  UNPLANNED_POPOVER_WIDTH_PX,
  useDoneStatusPopovers,
  type PopoverPositionStyle,
} from './useDoneStatusPopovers';

export type { ScheduledSpotItem } from '../utils/spotStatus';

const DATES_POPOVER_HEIGHT_PX = 240;

export interface UseSpotDoneStatusOptions {
  spot: MaybeRefOrGetter<Spot>;
  scheduledDate: MaybeRefOrGetter<string | null>;
}

export interface UseSpotDoneStatusReturn {
  scheduledItemsForSpot: ComputedRef<ScheduledSpotItem[]>;
  totalItemsCount: ComputedRef<number>;
  doneItemsCount: ComputedRef<number>;
  allItemsDone: ComputedRef<boolean>;
  isSpotDone: ComputedRef<boolean>;
  isSpotPartiallyDone: ComputedRef<boolean>;
  datesPopoverOpen: Ref<boolean>;
  datesPopoverStyle: Ref<PopoverPositionStyle>;
  unplannedPopoverOpen: Ref<boolean>;
  unplannedPopoverStyle: Ref<PopoverPositionStyle>;
  unplannedDoneDate: Ref<string>;
  onToggleDone: (event?: MouseEvent) => Promise<void>;
  toggleScheduledItemDone: (item: ScheduledSpotItem) => Promise<void>;
  submitUnplannedDone: () => Promise<void>;
  submitUnplannedPlan: () => Promise<void>;
  openCalendarConfirmDone: () => void;
}

export function useSpotDoneStatus(options: UseSpotDoneStatusOptions): UseSpotDoneStatusReturn {
  const excursionsStore = useExcursionsStore();
  const spotsStore = useSpotsStore();
  const scheduleStore = useScheduleStore();
  const drawers = useDrawersStore();
  const { confirmOutsideTripDates } = useOutsideTripDateConfirm();

  const {
    datesPopoverOpen,
    datesPopoverStyle,
    unplannedPopoverOpen,
    unplannedPopoverStyle,
    unplannedDoneDate,
    positionAndOpenPopover,
  } = useDoneStatusPopovers();

  const spotStatus = computed(() =>
    resolveSpotStatus(toValue(options.spot), {
      excursions: excursionsStore.excursions,
      scheduleItems: scheduleStore.items,
      fallbackDate: toValue(options.scheduledDate),
    })
  );

  const scheduledItemsForSpot = computed<ScheduledSpotItem[]>(
    () => spotStatus.value.scheduledItems
  );
  const totalItemsCount = computed(() => spotStatus.value.totalItemsCount);
  const doneItemsCount = computed(() => spotStatus.value.doneItemsCount);
  const allItemsDone = computed(() => spotStatus.value.allItemsDone);
  const isSpotDone = computed(() => spotStatus.value.isDone);
  const isSpotPartiallyDone = computed(() => spotStatus.value.isPartiallyDone);

  async function onToggleDone(event?: MouseEvent) {
    const spot = toValue(options.spot);

    if (totalItemsCount.value >= 1) {
      await positionAndOpenPopover({
        event,
        openRef: datesPopoverOpen,
        styleRef: datesPopoverStyle,
        selector: '.spot-dates-popover',
        widthPx: DATES_POPOVER_WIDTH_PX,
        heightPx: DATES_POPOVER_HEIGHT_PX,
      });
      return;
    }

    if (spot.done) {
      await spotsStore.setDone(spot.id, false);
      return;
    }

    await positionAndOpenPopover({
      event,
      openRef: unplannedPopoverOpen,
      styleRef: unplannedPopoverStyle,
      selector: '.spot-unplanned-popover',
      widthPx: UNPLANNED_POPOVER_WIDTH_PX,
      heightPx: UNPLANNED_POPOVER_HEIGHT_PX,
    });
  }

  async function toggleScheduledItemDone(item: ScheduledSpotItem) {
    if (!item.done && isFutureDate(item.date)) {
      return;
    }

    const spot = toValue(options.spot);

    if (item.type === 'tour') {
      if (spot.done && (spot.dates?.length ?? 0) === 0) {
        await spotsStore.setDone(spot.id, false);
      }

      await excursionsStore.setDone(item.sourceId, !item.done);
    } else if (item.type === 'schedule') {
      await scheduleStore.setDone(item.sourceId, !item.done);
    } else if (item.type === 'spotDate') {
      await spotsStore.updateDate(spot.id, item.sourceId, { done: !item.done });
    } else {
      await spotsStore.setDone(spot.id, !item.done);
    }
  }

  async function saveUnplannedDate(done: boolean) {
    const spot = toValue(options.spot);

    if (unplannedDoneDate.value) {
      // #1053: Auch die Direkteingabe im Popover wie im Spot-Formular gegen den Urlaubszeitraum
      // prüfen. Das Popover wird dafür geschlossen und bei „Nein, ändern“ (an alter Position,
      // mit dem getippten Datum) wieder geöffnet – sein PickerMenu-Backdrop läge sonst mit
      // --z-popover ÜBER dem Modal und schluckte den ersten Klick auf dessen Buttons.
      unplannedPopoverOpen.value = false;

      if (!(await confirmOutsideTripDates([unplannedDoneDate.value]))) {
        unplannedPopoverOpen.value = true;
        return;
      }

      await spotsStore.addDate(spot.id, unplannedDoneDate.value, done);
      unplannedPopoverOpen.value = false;
      return;
    }

    if (done) {
      await spotsStore.setDone(spot.id, true);
      unplannedPopoverOpen.value = false;
    }
  }

  async function submitUnplannedDone() {
    if (isFutureDate(unplannedDoneDate.value)) {
      return;
    }

    await saveUnplannedDate(true);
  }

  async function submitUnplannedPlan() {
    await saveUnplannedDate(false);
  }

  function openCalendarConfirmDone() {
    const spot = toValue(options.spot);
    unplannedPopoverOpen.value = false;
    drawers.startPendingSchedule('spot', spot.id, 'confirm-done');
  }

  return {
    scheduledItemsForSpot,
    totalItemsCount,
    doneItemsCount,
    allItemsDone,
    isSpotDone,
    isSpotPartiallyDone,
    datesPopoverOpen,
    datesPopoverStyle,
    unplannedPopoverOpen,
    unplannedPopoverStyle,
    unplannedDoneDate,
    onToggleDone,
    toggleScheduledItemDone,
    submitUnplannedDone,
    submitUnplannedPlan,
    openCalendarConfirmDone,
  };
}
