// @vitest-environment jsdom
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useBudgetStore } from './budget';
import { useTripCategoriesStore } from './tripCategories';
import { ApiError, api } from '../api/client';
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

  it('applySoloQuickstartTarget updates primary budget target_amount', async () => {
    const store = useBudgetStore();
    store.budgets = [budget(1, null, null)];

    const putSpy = vi
      .spyOn(api, 'put')
      .mockResolvedValue({ id: 1, trip_id: 1, name: 'Topf 1', owner_id: null, target_amount: 950 });

    await store.applySoloQuickstartTarget(1, 950);

    expect(putSpy).toHaveBeenCalledWith('/budget/budgets/1', {
      name: 'Topf 1',
      owner_id: null,
      target_amount: 950,
    });
    expect(store.budgets[0].target_amount).toBe(950);
  });

  it('applyQuickstartPreset handles all_shared and shared_and_private presets cleanly', async () => {
    const store = useBudgetStore();
    store.budgets = [budget(1, null, null)];

    const putSpy = vi.spyOn(api, 'put').mockResolvedValue({
      id: 1,
      trip_id: 1,
      name: 'Topf 1',
      owner_id: null,
      target_amount: 1200,
    });
    const postSpy = vi.spyOn(api, 'post').mockResolvedValue({
      id: 2,
      trip_id: 1,
      name: 'Mein Taschengeld',
      owner_id: 7,
      target_amount: null,
    });

    await store.applyQuickstartPreset({
      tripId: 1,
      preset: 'all_shared',
      currentUserId: 7,
      targetAmount: 1200,
    });

    expect(putSpy).toHaveBeenCalledWith('/budget/budgets/1', {
      name: 'Topf 1',
      owner_id: null,
      target_amount: 1200,
    });
    expect(postSpy).not.toHaveBeenCalled();

    await store.applyQuickstartPreset({
      tripId: 1,
      preset: 'shared_and_private',
      currentUserId: 7,
      targetAmount: null,
    });

    expect(postSpy).toHaveBeenCalledWith('/budget/budgets', {
      trip_id: 1,
      name: 'Mein Taschengeld',
      owner_id: 7,
      target_amount: null,
    });
    expect(store.budgets).toHaveLength(2);
  });

  it('applyQuickstartPreset each_own creates private budgets per member, deletes empty shared budget, and sets budget_mode separate', async () => {
    const store = useBudgetStore();
    store.users = [
      { id: 7, username: 'alice', avatar: '🧑' },
      { id: 8, username: 'bob', avatar: '👨' },
    ];
    store.budgets = [budget(1, null, null)];

    const postSpy = vi
      .spyOn(api, 'post')
      .mockResolvedValueOnce({
        id: 10,
        trip_id: 1,
        name: 'Mein Budget',
        owner_id: 7,
        target_amount: 600,
      })
      .mockResolvedValueOnce({
        id: 11,
        trip_id: 1,
        name: 'Mein Budget',
        owner_id: 8,
        target_amount: null,
      });
    const deleteSpy = vi.spyOn(api, 'delete').mockResolvedValue(undefined as never);
    const putSpy = vi.spyOn(api, 'put').mockResolvedValue({ budget_mode: 'separate' });

    await store.applyQuickstartPreset({
      tripId: 1,
      preset: 'each_own',
      currentUserId: 7,
      targetAmount: 600,
    });

    expect(postSpy).toHaveBeenCalledTimes(2);
    expect(postSpy).toHaveBeenNthCalledWith(1, '/budget/budgets', {
      trip_id: 1,
      name: 'Mein Budget',
      owner_id: 7,
      target_amount: 600,
    });
    expect(postSpy).toHaveBeenNthCalledWith(2, '/budget/budgets', {
      trip_id: 1,
      name: 'Mein Budget',
      owner_id: 8,
      target_amount: null,
    });
    expect(deleteSpy).toHaveBeenCalledWith('/budget/budgets/1');
    expect(putSpy).toHaveBeenCalledWith('/trips/1/budget-mode', { budget_mode: 'separate' });
    // Fremdes privates Budget (id 11) darf lokal nicht sichtbar sein
    expect(store.budgets.map((budgetItem) => budgetItem.id)).toEqual([10]);
  });

  it('applyQuickstartPreset each_own keeps shared budget if server reports 409 conflict', async () => {
    const store = useBudgetStore();
    store.users = [
      { id: 7, username: 'alice', avatar: '🧑' },
      { id: 8, username: 'bob', avatar: '👨' },
    ];
    store.budgets = [budget(1, null, null)];

    vi.spyOn(api, 'post').mockImplementation((_path, body) =>
      Promise.resolve({
        id: (body as { owner_id: number }).owner_id === 7 ? 10 : 11,
        trip_id: 1,
        name: 'Mein Budget',
        owner_id: (body as { owner_id: number }).owner_id,
        target_amount: null,
      })
    );
    vi.spyOn(api, 'delete').mockRejectedValue(new ApiError(409, 'Budget enthält noch Ausgaben'));
    vi.spyOn(api, 'put').mockResolvedValue({ budget_mode: 'separate' });

    await store.applyQuickstartPreset({
      tripId: 1,
      preset: 'each_own',
      currentUserId: 7,
      targetAmount: null,
    });

    expect(store.budgets.map((budgetItem) => budgetItem.id)).toEqual([1, 10]);
  });
});
