// @vitest-environment jsdom
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useBudgetStore } from './budget';
import { useTripCategoriesStore } from './tripCategories';
import { api } from '../api/client';
import type { Budget, BudgetExpense } from '../api/types';

vi.mock('../composables/useToast', () => ({
  useToast: () => ({
    showToast: vi.fn(),
  }),
}));

describe('useBudgetStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.restoreAllMocks();

    if (typeof localStorage !== 'undefined') {
      localStorage.clear();
    }
  });

  function budget(id: number, targetAmount: number | null, ownerId: number | null = null): Budget {
    return { id, trip_id: 1, name: `Topf ${id}`, owner_id: ownerId, target_amount: targetAmount };
  }

  function expense(
    amount: number,
    budgetId: number,
    category: string | null = null
  ): BudgetExpense {
    return {
      id: Math.random(),
      trip_id: 1,
      title: 'x',
      category,
      amount,
      paid_by_user_id: null,
      date: null,
      note: null,
      budget_id: budgetId,
    };
  }

  it('computes grandTotal solely from shared budgets target_amount', () => {
    const store = useBudgetStore();
    store.budgets = [budget(1, 300), budget(2, 200), budget(3, 500, 99), budget(4, null)];

    expect(store.sharedBudgets).toHaveLength(3);
    expect(store.hasMultipleSharedBudgets).toBe(true);
    expect(store.grandTotal).toBe(500);
    expect(store.budgetTarget(store.budgets[0])).toBe(300);
    expect(store.budgetTarget(store.budgets[3])).toBe(0);
  });

  it('totalSpent excludes expenses linked to a private budget', () => {
    const store = useBudgetStore();
    store.budgets = [budget(1, null, null), budget(2, null, 42)];
    store.expenses = [expense(50, 1), expense(500, 2)];
    expect(store.totalSpent).toBe(50);
  });

  it('remaining goes negative once totalSpent exceeds grandTotal and credits reduce totalSpent', () => {
    const store = useBudgetStore();
    store.budgets = [budget(1, 500, null)];
    store.expenses = [expense(200, 1), expense(-50, 1)];
    expect(store.totalSpent).toBe(150);
    expect(store.remaining).toBe(350);

    store.expenses = [expense(600, 1)];
    expect(store.remaining).toBe(-100);
  });

  it('excludes hidden categories from expenseCategories even when used in expenses', () => {
    const budgetStore = useBudgetStore();
    const categoriesStore = useTripCategoriesStore();

    categoriesStore.categories = [
      {
        id: 1,
        trip_id: 1,
        type: 'expense',
        name: 'Flug',
        default_name: 'Flug',
        icon: null,
        emoji: null,
        color: null,
        is_hidden: 1,
        created_at: '',
      },
    ];

    budgetStore.expenses = [expense(50, 1, 'Flug'), expense(20, 1, 'Kaffee')];

    expect(budgetStore.expenseCategories).not.toContain('Flug');
    expect(budgetStore.expenseCategories).toContain('Kaffee');
  });

  it('remembers and restores preferredBudgetId per trip with fallback to shared budget', () => {
    const store = useBudgetStore();
    store.budgets = [budget(10, 500, null), budget(20, 150, 7)];

    expect(store.preferredBudgetId(1, 7)).toBe(10);

    store.savePreferredBudgetId(1, 20);
    expect(store.preferredBudgetId(1, 7)).toBe(20);
    expect(store.preferredBudgetId(2, 7)).toBe(10);

    // Entferntes gespeichertes Budget fällt sauber zurück
    store.budgets = [budget(10, 500, null), budget(30, 200, null)];
    expect(store.preferredBudgetId(1, 7)).toBe(10);
  });

  it('removeBudget moves local expenses when targetBudgetId is passed and deletes them when deleteExpenses is true', async () => {
    const store = useBudgetStore();
    store.budgets = [budget(1, 500, null), budget(2, 200, null), budget(3, 100, 1)];
    store.expenses = [expense(40, 2, 'Essen & Trinken'), expense(15, 3, 'Sonstiges')];

    const deleteSpy = vi.spyOn(api, 'delete').mockResolvedValue(undefined as never);

    await store.removeBudget(2, { targetBudgetId: 1 });
    expect(deleteSpy).toHaveBeenCalledWith('/budget/budgets/2?target_budget_id=1');
    expect(store.budgets.find((b) => b.id === 2)).toBeUndefined();
    expect(store.expenses[0].budget_id).toBe(1);

    await store.removeBudget(3, { deleteExpenses: true });
    expect(deleteSpy).toHaveBeenCalledWith('/budget/budgets/3?delete_expenses=true');
    expect(store.expenses).toHaveLength(1);
  });
});
