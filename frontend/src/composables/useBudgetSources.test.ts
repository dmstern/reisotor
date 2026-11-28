// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { useBudgetSources } from './useBudgetSources';
import { useSpotsStore } from '../stores/spots';
import { useExcursionsStore } from '../stores/excursions';
import type { Excursion, Spot } from '../api/types';

describe('useBudgetSources', () => {
  let spotsStore: ReturnType<typeof useSpotsStore>;
  let excursionsStore: ReturnType<typeof useExcursionsStore>;

  beforeEach(() => {
    setActivePinia(createPinia());
    spotsStore = useSpotsStore();
    excursionsStore = useExcursionsStore();
  });

  it('filters accommodation spots', () => {
    spotsStore.spots = [
      {
        id: 1,
        title: 'Hotel Roma',
        category: 'Unterkunft',
        budget_expense_id: 101,
      } as unknown as Spot,
      {
        id: 2,
        title: 'Colosseum',
        category: 'Sehenswürdigkeit',
        budget_expense_id: null,
      } as unknown as Spot,
    ];

    const { accommodations } = useBudgetSources();
    expect(accommodations.value.length).toBe(1);
    expect(accommodations.value[0].title).toBe('Hotel Roma');
  });

  it('resolves autoSourceFor accommodation expense', () => {
    spotsStore.spots = [
      {
        id: 45,
        title: 'Hotel Roma',
        category: 'Unterkunft',
        budget_expense_id: 200,
      } as unknown as Spot,
    ];

    const { autoSourceFor } = useBudgetSources();
    const source = autoSourceFor(200);

    expect(source).toEqual({
      label: 'Zur Unterkunft',
      path: '/excursions#spot-45',
    });
  });

  it('resolves autoSourceFor normal spot expense', () => {
    spotsStore.spots = [
      {
        id: 52,
        title: 'Louvre',
        category: 'Museum',
        budget_expense_id: 305,
      } as unknown as Spot,
    ];

    const { autoSourceFor } = useBudgetSources();
    expect(autoSourceFor(305)).toEqual({
      label: 'Zum Spot',
      path: '/excursions#spot-52',
    });
  });

  it('resolves autoSourceFor excursion leg expense', () => {
    excursionsStore.excursions = [
      {
        id: 77,
        title: 'Tagestour',
        role: null,
        spot_ids: [1, 2],
        legs: [{ id: 9, position: 0, from_spot_id: 1, to_spot_id: 2, budget_expense_id: 410 }],
        budget_expense_id: null,
      } as unknown as Excursion,
    ];

    const { autoSourceFor } = useBudgetSources();
    expect(autoSourceFor(410)).toEqual({
      label: 'Zur Tour',
      path: '/excursions#excursion-77',
    });
  });

  it('returns null if expense is not linked to accommodation or travel item', () => {
    spotsStore.spots = [];
    excursionsStore.excursions = [];

    const { autoSourceFor } = useBudgetSources();
    expect(autoSourceFor(999)).toBeNull();
  });
});
