import { computed } from 'vue';
import { useSpotsStore } from '../stores/spots';
import { useExcursionsStore } from '../stores/excursions';
import { deriveTravelItems } from '../utils/deriveTravelItems';

export interface BudgetAutoSource {
  label: string;
  path: string;
}

export function useBudgetSources() {
  const spotsStore = useSpotsStore();
  const excursionsStore = useExcursionsStore();

  const accommodations = computed(() =>
    spotsStore.spots.filter((spot) => spot.category === 'Unterkunft')
  );

  const travelItems = computed(() =>
    deriveTravelItems(excursionsStore.excursions, spotsStore.spots)
  );

  function autoSourceFor(expenseId: number): BudgetAutoSource | null {
    const linkedSpot = spotsStore.spots.find((spot) => spot.budget_expense_id === expenseId);

    if (linkedSpot) {
      return {
        label: linkedSpot.category === 'Unterkunft' ? 'Zur Unterkunft' : 'Zum Spot',
        path: `/excursions#spot-${linkedSpot.id}`,
      };
    }

    const travelItem = travelItems.value.find((item) => item.budget_expense_id === expenseId);

    if (travelItem) {
      return { label: 'Zur Reise', path: `/excursions#excursion-${travelItem.id}` };
    }

    const linkedExcursion = excursionsStore.excursions.find(
      (excursion) =>
        excursion.budget_expense_id === expenseId ||
        (excursion.legs ?? []).some((leg) => leg.budget_expense_id === expenseId)
    );

    if (linkedExcursion) {
      return {
        label: linkedExcursion.role ? 'Zur Reise' : 'Zur Tour',
        path: `/excursions#excursion-${linkedExcursion.id}`,
      };
    }

    return null;
  }

  return {
    accommodations,
    travelItems,
    autoSourceFor,
  };
}
