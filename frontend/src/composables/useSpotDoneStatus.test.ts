// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { ref } from 'vue';
import { useSpotDoneStatus } from './useSpotDoneStatus';
import { useExcursionsStore } from '../stores/excursions';
import { useSpotsStore } from '../stores/spots';
import { useScheduleStore } from '../stores/schedule';
import { useTripStore } from '../stores/trip';
import { useDrawersStore } from '../stores/drawers';
import type { Excursion, ScheduleItem, Spot } from '../api/types';

vi.mock('../api/client', () => ({
  api: {
    get: vi.fn().mockResolvedValue([]),
    post: vi.fn().mockResolvedValue({}),
    put: vi.fn().mockResolvedValue({}),
    patch: vi.fn().mockResolvedValue({}),
  },
}));

class MockEventSource {
  addEventListener() {}
  removeEventListener() {}
  close() {}
}

function createMockSpot(partial: Partial<Spot>): Spot {
  return {
    id: 1,
    trip_id: 10,
    title: 'Test Spot',
    category: 'Aktivität',
    done: 0,
    dates: [],
    ...partial,
  } as Spot;
}

function createMockExcursion(partial: Partial<Excursion>): Excursion {
  return {
    id: 1,
    trip_id: 10,
    title: 'Test Tour',
    spot_ids: [],
    ...partial,
  } as Excursion;
}

describe('useSpotDoneStatus', () => {
  beforeEach(() => {
    vi.stubGlobal('EventSource', MockEventSource);
    setActivePinia(createPinia());
  });

  it('berechnet Erledigt-Status für ungeplanten Spot anhand spot.done', () => {
    const spot = ref(createMockSpot({ id: 1, done: 0 }));
    const scheduledDate = ref<string | null>(null);

    const { isSpotDone, isSpotPartiallyDone, totalItemsCount } = useSpotDoneStatus({
      spot,
      scheduledDate,
    });

    expect(totalItemsCount.value).toBe(0);
    expect(isSpotDone.value).toBe(false);
    expect(isSpotPartiallyDone.value).toBe(false);

    spot.value = createMockSpot({ id: 1, done: 1 });
    expect(isSpotDone.value).toBe(true);
  });

  it('berechnet Erledigt- und Teil-Erledigt-Status für mehrere geplante Termine', () => {
    const spot = ref(
      createMockSpot({
        id: 1,
        done: 0,
        dates: [
          { id: 101, trip_id: 10, spot_id: 1, date: '2026-07-02', done: 0, created_at: '' },
          { id: 102, trip_id: 10, spot_id: 1, date: '2026-07-01', done: 1, created_at: '' },
        ],
      })
    );
    const scheduledDate = ref<string | null>('2026-07-01');

    const {
      scheduledItemsForSpot,
      totalItemsCount,
      doneItemsCount,
      allItemsDone,
      isSpotDone,
      isSpotPartiallyDone,
    } = useSpotDoneStatus({ spot, scheduledDate });

    // Sortiert nach Datum: 2026-07-01 vor 2026-07-02
    expect(scheduledItemsForSpot.value.map((i) => i.id)).toEqual([102, 101]);
    expect(totalItemsCount.value).toBe(2);
    expect(doneItemsCount.value).toBe(1);
    expect(allItemsDone.value).toBe(false);
    expect(isSpotPartiallyDone.value).toBe(true);
    expect(isSpotDone.value).toBe(false);

    // Beide erledigt
    spot.value = createMockSpot({
      id: 1,
      done: 1,
      dates: (spot.value.dates ?? []).map((entry) => ({ ...entry, done: 1 })),
    });
    expect(allItemsDone.value).toBe(true);
    expect(isSpotDone.value).toBe(true);
    expect(isSpotPartiallyDone.value).toBe(false);
  });

  it('öffnet Popover bei 1 Termin und toggelt via toggleScheduledItemDone', async () => {
    const spotsStore = useSpotsStore();
    const updateDateSpy = vi.spyOn(spotsStore, 'updateDate').mockResolvedValue({
      id: 101,
      trip_id: 10,
      spot_id: 1,
      date: '2026-07-01',
      done: 1,
      created_at: '',
    });

    const spot = ref(
      createMockSpot({
        id: 1,
        dates: [{ id: 101, trip_id: 10, spot_id: 1, date: '2025-07-01', done: 0, created_at: '' }],
      })
    );
    const scheduledDate = ref<string | null>('2025-07-01');

    const { onToggleDone, datesPopoverOpen, scheduledItemsForSpot, toggleScheduledItemDone } =
      useSpotDoneStatus({ spot, scheduledDate });

    await onToggleDone();
    expect(datesPopoverOpen.value).toBe(true);

    await toggleScheduledItemDone(scheduledItemsForSpot.value[0]);
    expect(updateDateSpy).toHaveBeenCalledWith(1, 101, { done: true });
  });

  it('öffnet Popover bei Fallback-scheduledDate und hakt über toggleScheduledItemDone ab', async () => {
    const spotsStore = useSpotsStore();
    const spotDoneSpy = vi.spyOn(spotsStore, 'setDone').mockResolvedValue();

    const spot = ref(createMockSpot({ id: 1, done: 0, dates: [] }));
    const scheduledDate = ref<string | null>('2025-07-01');

    const { onToggleDone, datesPopoverOpen, scheduledItemsForSpot, toggleScheduledItemDone } =
      useSpotDoneStatus({ spot, scheduledDate });

    await onToggleDone();
    expect(datesPopoverOpen.value).toBe(true);

    await toggleScheduledItemDone(scheduledItemsForSpot.value[0]);
    expect(spotDoneSpy).toHaveBeenCalledWith(1, true);
  });

  it('öffnet Popover bei >1 Terminen bzw. bei ungeplanten Spots', async () => {
    const spot = ref(createMockSpot({ id: 1, done: 0, dates: [] }));
    const scheduledDate = ref<string | null>(null);

    const { onToggleDone, unplannedPopoverOpen, datesPopoverOpen } = useSpotDoneStatus({
      spot,
      scheduledDate,
    });

    // Ungeplant -> Unplanned Popover öffnet
    await onToggleDone();
    expect(unplannedPopoverOpen.value).toBe(true);
    expect(datesPopoverOpen.value).toBe(false);

    // Multi-Termine -> Dates Popover öffnet
    spot.value = createMockSpot({
      id: 1,
      dates: [
        { id: 1, trip_id: 10, spot_id: 1, date: '2026-07-01', done: 0, created_at: '' },
        { id: 2, trip_id: 10, spot_id: 1, date: '2026-07-02', done: 0, created_at: '' },
      ],
    });
    await onToggleDone();
    expect(datesPopoverOpen.value).toBe(true);
  });

  it('submitUnplannedDone ruft spotsStore.addDate auf wenn Datum gesetzt ist', async () => {
    const spotsStore = useSpotsStore();
    const addDateSpy = vi.spyOn(spotsStore, 'addDate').mockResolvedValue({
      id: 201,
      trip_id: 10,
      spot_id: 1,
      date: '2026-07-10',
      done: 1,
      created_at: '',
    });
    const tripStore = useTripStore();
    tripStore.currentTripId = 10;

    const spot = ref(createMockSpot({ id: 1, title: 'Museum' }));
    const scheduledDate = ref<string | null>(null);

    const { unplannedDoneDate, submitUnplannedDone, unplannedPopoverOpen } = useSpotDoneStatus({
      spot,
      scheduledDate,
    });

    unplannedPopoverOpen.value = true;
    unplannedDoneDate.value = '2025-07-10';

    await submitUnplannedDone();

    expect(addDateSpy).toHaveBeenCalledWith(1, '2025-07-10', true);
    expect(unplannedPopoverOpen.value).toBe(false);
  });

  it('blockiert Markieren als besucht für zukünftige Termine, erlaubt aber Abwählen und Einplanen', async () => {
    const spotsStore = useSpotsStore();
    const updateDateSpy = vi.spyOn(spotsStore, 'updateDate').mockResolvedValue({
      id: 101,
      trip_id: 10,
      spot_id: 1,
      date: '2099-07-10',
      done: 0,
      created_at: '',
    });
    const addDateSpy = vi.spyOn(spotsStore, 'addDate').mockResolvedValue({
      id: 202,
      trip_id: 10,
      spot_id: 1,
      date: '2099-07-11',
      done: 0,
      created_at: '',
    });

    const spot = ref(
      createMockSpot({
        id: 1,
        dates: [{ id: 101, trip_id: 10, spot_id: 1, date: '2099-07-10', done: 0, created_at: '' }],
      })
    );
    const {
      scheduledItemsForSpot,
      toggleScheduledItemDone,
      submitUnplannedDone,
      submitUnplannedPlan,
      unplannedDoneDate,
    } = useSpotDoneStatus({ spot, scheduledDate: ref('2099-07-10') });

    await toggleScheduledItemDone(scheduledItemsForSpot.value[0]);
    expect(updateDateSpy).not.toHaveBeenCalled();

    unplannedDoneDate.value = '2099-07-11';
    await submitUnplannedDone();
    expect(addDateSpy).not.toHaveBeenCalled();

    await submitUnplannedPlan();
    expect(addDateSpy).toHaveBeenCalledWith(1, '2099-07-11', false);

    // Bereits abgehakter Zukunftstermin darf abgewählt werden
    spot.value = createMockSpot({
      id: 1,
      dates: [{ id: 101, trip_id: 10, spot_id: 1, date: '2099-07-10', done: 1, created_at: '' }],
    });
    await toggleScheduledItemDone(scheduledItemsForSpot.value[0]);
    expect(updateDateSpy).toHaveBeenCalledWith(1, 101, { done: false });
  });

  it('submitUnplannedDone erlaubt Besucht-Status ohne Datum über spotsStore.setDone', async () => {
    const spotsStore = useSpotsStore();
    const addDateSpy = vi.spyOn(spotsStore, 'addDate');
    const setDoneSpy = vi.spyOn(spotsStore, 'setDone').mockResolvedValue();

    const spot = ref(createMockSpot({ id: 1, title: 'Museum', done: 0 }));
    const scheduledDate = ref<string | null>(null);

    const { unplannedDoneDate, submitUnplannedDone, unplannedPopoverOpen } = useSpotDoneStatus({
      spot,
      scheduledDate,
    });

    unplannedPopoverOpen.value = true;
    unplannedDoneDate.value = '';

    await submitUnplannedDone();

    expect(addDateSpy).not.toHaveBeenCalled();
    expect(setDoneSpy).toHaveBeenCalledWith(1, true);
    expect(unplannedPopoverOpen.value).toBe(false);
  });

  it('submitUnplannedPlan ruft spotsStore.addDate mit done: false auf', async () => {
    const spotsStore = useSpotsStore();
    const addDateSpy = vi.spyOn(spotsStore, 'addDate').mockResolvedValue({
      id: 202,
      trip_id: 10,
      spot_id: 1,
      date: '2026-07-11',
      done: 0,
      created_at: '',
    });
    const tripStore = useTripStore();
    tripStore.currentTripId = 10;

    const spot = ref(createMockSpot({ id: 1, title: 'Museum' }));
    const scheduledDate = ref<string | null>(null);

    const { unplannedDoneDate, submitUnplannedPlan, unplannedPopoverOpen } = useSpotDoneStatus({
      spot,
      scheduledDate,
    });

    unplannedPopoverOpen.value = true;
    unplannedDoneDate.value = '2026-07-11';

    await submitUnplannedPlan();

    expect(addDateSpy).toHaveBeenCalledWith(1, '2026-07-11', false);
    expect(unplannedPopoverOpen.value).toBe(false);
  });

  it('openCalendarConfirmDone triggert drawers.startPendingSchedule mit confirm-done', () => {
    const drawers = useDrawersStore();
    const pendingSpy = vi.spyOn(drawers, 'startPendingSchedule');

    const spot = ref(createMockSpot({ id: 42 }));
    const scheduledDate = ref<string | null>(null);

    const { openCalendarConfirmDone, unplannedPopoverOpen } = useSpotDoneStatus({
      spot,
      scheduledDate,
    });

    unplannedPopoverOpen.value = true;
    openCalendarConfirmDone();

    expect(unplannedPopoverOpen.value).toBe(false);
    expect(pendingSpy).toHaveBeenCalledWith('spot', 42, 'confirm-done');
  });

  it('erfasst und zählt Daten aus zwei Touren (z. B. Hinflug und Rückflug)', async () => {
    const excursionsStore = useExcursionsStore();
    excursionsStore.excursions = [
      createMockExcursion({
        id: 201,
        title: 'Hinflug nach Lissabon',
        date: '2026-11-07',
        spot_ids: [1],
        done: 0,
      }),
      createMockExcursion({
        id: 202,
        title: 'Rückflug nach Berlin',
        date: '2026-11-17',
        spot_ids: [1],
        done: 0,
      }),
    ];

    const setDoneSpy = vi.spyOn(excursionsStore, 'setDone').mockResolvedValue(undefined);
    const spot = ref(createMockSpot({ id: 1, done: 0 }));
    const scheduledDate = ref<string | null>('2026-11-07');

    const {
      scheduledItemsForSpot,
      totalItemsCount,
      doneItemsCount,
      isSpotDone,
      isSpotPartiallyDone,
      toggleScheduledItemDone,
    } = useSpotDoneStatus({ spot, scheduledDate });

    expect(totalItemsCount.value).toBe(2);
    expect(scheduledItemsForSpot.value.map((i) => i.date)).toEqual(['2026-11-07', '2026-11-17']);
    expect(scheduledItemsForSpot.value[0].title).toBe('Hinflug nach Lissabon');
    expect(scheduledItemsForSpot.value[1].title).toBe('Rückflug nach Berlin');
    expect(doneItemsCount.value).toBe(0);
    expect(isSpotDone.value).toBe(false);

    // Hinflug als erledigt markieren
    await toggleScheduledItemDone(scheduledItemsForSpot.value[0]);
    expect(setDoneSpy).toHaveBeenCalledWith(201, true);

    // Wenn Hinflug erledigt ist
    excursionsStore.excursions = [
      { ...excursionsStore.excursions[0], done: 1 },
      excursionsStore.excursions[1],
    ];
    expect(doneItemsCount.value).toBe(1);
    expect(isSpotPartiallyDone.value).toBe(true);
    expect(isSpotDone.value).toBe(false);

    // Wenn beide Touren erledigt sind
    excursionsStore.excursions = [
      excursionsStore.excursions[0],
      { ...excursionsStore.excursions[1], done: 1 },
    ];
    expect(doneItemsCount.value).toBe(2);
    expect(isSpotPartiallyDone.value).toBe(false);
    expect(isSpotDone.value).toBe(true);
  });

  it('erfasst und zählt gemischte Daten aus Spot-Datum und Tour', async () => {
    const spotsStore = useSpotsStore();
    const excursionsStore = useExcursionsStore();
    excursionsStore.excursions = [
      createMockExcursion({
        id: 201,
        title: 'Panoramatour',
        date: '2026-11-08',
        spot_ids: [1],
        done: 0,
      }),
    ];

    const spotUpdateDateSpy = vi.spyOn(spotsStore, 'updateDate').mockResolvedValue({
      id: 101,
      trip_id: 10,
      spot_id: 1,
      date: '2026-10-27',
      done: 1,
      created_at: '',
    });
    const excSetDoneSpy = vi.spyOn(excursionsStore, 'setDone').mockResolvedValue(undefined);

    const spot = ref(
      createMockSpot({
        id: 1,
        done: 0,
        dates: [{ id: 101, trip_id: 10, spot_id: 1, date: '2026-10-27', done: 0, created_at: '' }],
      })
    );
    const scheduledDate = ref<string | null>('2026-10-27');

    const { scheduledItemsForSpot, totalItemsCount, toggleScheduledItemDone } = useSpotDoneStatus({
      spot,
      scheduledDate,
    });

    expect(totalItemsCount.value).toBe(2);
    expect(scheduledItemsForSpot.value.map((i) => i.date)).toEqual(['2026-10-27', '2026-11-08']);
    expect(scheduledItemsForSpot.value[0].type).toBe('spotDate');
    expect(scheduledItemsForSpot.value[1].type).toBe('tour');

    // Togglen des Spot-Datums
    await toggleScheduledItemDone(scheduledItemsForSpot.value[0]);
    expect(spotUpdateDateSpy).toHaveBeenCalledWith(1, 101, { done: true });

    // Togglen der Tour
    await toggleScheduledItemDone(scheduledItemsForSpot.value[1]);
    expect(excSetDoneSpy).toHaveBeenCalledWith(201, true);
  });

  it('erfasst manuell verknüpfte Kalender-Termine (scheduleStore.items) und toggelt sie über scheduleStore.setDone', async () => {
    const scheduleStore = useScheduleStore();
    const setScheduleDoneSpy = vi.spyOn(scheduleStore, 'setDone').mockResolvedValue({ done: true });

    scheduleStore.items = [
      {
        id: 301,
        trip_id: 10,
        date: '2026-09-05',
        end_date: null,
        time: null,
        end_time: null,
        title: 'Abendessen am Hafen',
        note: null,
        location: null,
        maps_link: null,
        lat: null,
        lng: null,
        category: 'other',
        spot_id: 1,
        idea_id: null,
        done: 0,
      } as ScheduleItem,
    ];

    const spot = ref(createMockSpot({ id: 1, done: 0, dates: [] }));
    const scheduledDate = ref<string | null>('2026-09-05');

    const {
      scheduledItemsForSpot,
      totalItemsCount,
      doneItemsCount,
      isSpotDone,
      toggleScheduledItemDone,
    } = useSpotDoneStatus({ spot, scheduledDate });

    expect(totalItemsCount.value).toBe(1);
    expect(scheduledItemsForSpot.value[0].type).toBe('schedule');
    expect(doneItemsCount.value).toBe(0);
    expect(isSpotDone.value).toBe(false);

    await toggleScheduledItemDone(scheduledItemsForSpot.value[0]);
    expect(setScheduleDoneSpy).toHaveBeenCalledWith(301, true);

    scheduleStore.items = [{ ...scheduleStore.items[0], done: 1 }];
    expect(doneItemsCount.value).toBe(1);
    expect(isSpotDone.value).toBe(true);
  });

  it('überschreibt bei gemischtem Spot (spot.dates + Tour) spot.done nicht beim Abhaken der Tour', async () => {
    const spotsStore = useSpotsStore();
    const excursionsStore = useExcursionsStore();
    const spotSetDoneSpy = vi.spyOn(spotsStore, 'setDone').mockResolvedValue();
    const excSetDoneSpy = vi.spyOn(excursionsStore, 'setDone').mockResolvedValue(undefined);

    excursionsStore.excursions = [
      createMockExcursion({
        id: 201,
        title: 'Stadtrundgang',
        date: '2026-11-08',
        spot_ids: [1],
        done: 0,
      }),
    ];

    const spot = ref(
      createMockSpot({
        id: 1,
        done: 1,
        dates: [{ id: 101, trip_id: 10, spot_id: 1, date: '2026-10-27', done: 1, created_at: '' }],
      })
    );
    const scheduledDate = ref<string | null>('2026-10-27');

    const { scheduledItemsForSpot, toggleScheduledItemDone } = useSpotDoneStatus({
      spot,
      scheduledDate,
    });

    await toggleScheduledItemDone(scheduledItemsForSpot.value[1]);
    expect(spotSetDoneSpy).not.toHaveBeenCalled();
    expect(excSetDoneSpy).toHaveBeenCalledWith(201, true);
  });
});
