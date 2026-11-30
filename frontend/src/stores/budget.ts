import { defineStore } from 'pinia';
import { computed, ref, shallowRef, watch } from 'vue';
import { api } from '../api/client';
import type { Budget, BudgetExpense, BudgetTransfer, User } from '../api/types';
import {
  computeBalances,
  computeSettlementSuggestions,
  isSharedExpense,
} from '../utils/budgetBalances';
import { useTripStore } from './trip';
import { useLiveSyncStore } from './liveSync';
import { useTripCategoriesStore } from './tripCategories';

export interface BudgetFormInput {
  name: string;
  owner_id?: number | null;
  target_amount?: number | null;
}

export interface ExpenseInput {
  trip_id: number;
  title: string;
  category?: string;
  amount: number;
  paid_by_user_id?: number | null;
  date?: string;
  note?: string;
  budget_id: number;
}

export interface TransferInput {
  trip_id: number;
  from_user_id: number;
  to_user_id: number;
  amount: number;
  date?: string;
  note?: string;
}

export interface RemoveBudgetOptions {
  targetBudgetId?: number;
  deleteExpenses?: boolean;
}

function lastBudgetStorageKey(tripId: number): string {
  return `reisotor:lastBudget:${tripId}`;
}

/** Zentralisiert Fetching + Berechnungen für die Budget-Domäne. */
export const useBudgetStore = defineStore('budget', () => {
  const tripStore = useTripStore();
  const liveSync = useLiveSyncStore();
  const tripCategoriesStore = useTripCategoriesStore();
  const users = shallowRef<User[]>([]);
  const expenses = shallowRef<BudgetExpense[]>([]);
  const budgets = shallowRef<Budget[]>([]);
  const transfers = shallowRef<BudgetTransfer[]>([]);
  const loaded = ref(false);
  const preferredBudgetCache = new Map<number, number>();

  async function load() {
    const tripId = tripStore.currentTripId;

    if (tripId == null) {
      users.value = [];
      expenses.value = [];
      budgets.value = [];
      transfers.value = [];
      loaded.value = false;
      return;
    }

    try {
      const [fetchedUsers, fetchedExpenses, fetchedBudgets, fetchedTransfers] = await Promise.all([
        api.get<User[]>(`/trips/${tripId}/members`),
        api.get<BudgetExpense[]>(`/budget?trip_id=${tripId}`),
        api.get<Budget[]>(`/budget/budgets?trip_id=${tripId}`),
        api.get<BudgetTransfer[]>(`/budget/transfers?trip_id=${tripId}`),
      ]);
      users.value = fetchedUsers;
      expenses.value = fetchedExpenses;
      budgets.value = fetchedBudgets;
      transfers.value = fetchedTransfers;
    } catch {
      users.value = [];
      expenses.value = [];
      budgets.value = [];
      transfers.value = [];
    } finally {
      loaded.value = true;
    }
  }

  watch(() => tripStore.currentTripId, load, { immediate: true });
  watch(() => liveSync.domainVersion.budget, load);

  function reset() {
    users.value = [];
    expenses.value = [];
    budgets.value = [];
    transfers.value = [];
    preferredBudgetCache.clear();
    loaded.value = false;
  }

  function userName(id: number | null) {
    if (id == null) {
      return 'Gemeinsam';
    }

    return users.value.find((user) => user.id === id)?.username ?? '?';
  }

  function userAvatar(id: number | null) {
    if (id == null) {
      return '🤝';
    }

    return users.value.find((user) => user.id === id)?.avatar ?? '❓';
  }

  function budgetLabel(budget: Budget) {
    return budget.owner_id == null
      ? '🤝 Gemeinsam'
      : `${userAvatar(budget.owner_id)} ${userName(budget.owner_id)}`;
  }

  function budgetDisplayName(budget: Budget): string {
    if (budget.name === 'Gemeinsames Budget' && users.value.length <= 1) {
      return 'Hauptbudget';
    }

    return budget.name;
  }

  function budgetOptionLabel(budget: Budget): string {
    const name = budgetDisplayName(budget);
    return users.value.length > 1 ? `${name} (${budgetLabel(budget)})` : name;
  }

  // --- Budgets (persönlich oder geteilt) ---
  const sharedBudgets = computed(() => budgets.value.filter((b) => b.owner_id == null));
  const hasMultipleSharedBudgets = computed(() => sharedBudgets.value.length >= 2);

  function budgetTarget(budget: Budget): number {
    return budget.target_amount ?? 0;
  }

  const grandTotal = computed(() =>
    sharedBudgets.value.reduce((sum, budget) => sum + (budget.target_amount ?? 0), 0)
  );

  // "Ausgegeben" zählt bewusst nur geteilte Ausgaben (dieselbe Definition wie die Schulden-
  // Berechnung unten, siehe utils/budgetBalances.ts's isSharedExpense).
  const totalSpent = computed(() =>
    expenses.value
      .filter((expense) => isSharedExpense(expense, budgets.value))
      .reduce((sum, expense) => sum + expense.amount, 0)
  );
  const remaining = computed(() => grandTotal.value - totalSpent.value);

  const expenseCategories = computed(() => {
    const hidden = tripCategoriesStore.hiddenNamesByType.get('expense') ?? new Set();
    const replaced = tripCategoriesStore.replacedDefaultNamesByType.get('expense') ?? new Set();
    const set = new Set<string>(tripCategoriesStore.activeExpenseCategories);

    for (const expense of expenses.value) {
      const cat = expense.category?.trim();

      if (!cat) {
        continue;
      }

      const lower = cat.toLowerCase();

      if (!hidden.has(lower) && !replaced.has(lower)) {
        set.add(cat);
      }
    }

    return [...set].sort((a, b) => a.localeCompare(b, 'de'));
  });

  function savePreferredBudgetId(tripId: number | null, budgetId: number): void {
    if (tripId == null) {
      return;
    }

    preferredBudgetCache.set(tripId, budgetId);

    if (typeof localStorage === 'undefined' || typeof localStorage.setItem !== 'function') {
      return;
    }

    try {
      localStorage.setItem(lastBudgetStorageKey(tripId), String(budgetId));
    } catch {
      // Speicher voll oder blockiert – unkritisch
    }
  }

  function preferredBudgetId(tripId: number | null, currentUserId?: number | null): number | null {
    if (budgets.value.length === 0) {
      return null;
    }

    if (budgets.value.length === 1) {
      return budgets.value[0].id;
    }

    if (tripId != null) {
      const cached = preferredBudgetCache.get(tripId);

      if (cached != null && budgets.value.some((b) => b.id === cached)) {
        return cached;
      }

      if (typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function') {
        try {
          const raw = localStorage.getItem(lastBudgetStorageKey(tripId));
          const parsed = raw ? Number(raw) : NaN;

          if (Number.isInteger(parsed) && budgets.value.some((b) => b.id === parsed)) {
            preferredBudgetCache.set(tripId, parsed);
            return parsed;
          }
        } catch {
          // Ignorieren
        }
      }
    }

    const firstShared = sharedBudgets.value[0];

    if (firstShared) {
      return firstShared.id;
    }

    if (currentUserId != null) {
      const ownPrivate = budgets.value.find((b) => b.owner_id === currentUserId);

      if (ownPrivate) {
        return ownPrivate.id;
      }
    }

    return budgets.value[0].id;
  }

  // --- Salden / Schulden (Berechnung in utils/budgetBalances.ts) ---
  const balances = computed(() =>
    computeBalances(users.value, expenses.value, transfers.value, budgets.value)
  );
  const settlementSuggestions = computed(() => computeSettlementSuggestions(balances.value));

  async function addBudget(tripId: number, input: BudgetFormInput) {
    const created = await api.post<Budget>('/budget/budgets', { trip_id: tripId, ...input });
    budgets.value = [...budgets.value, created];
    return created;
  }

  async function updateBudget(id: number, input: BudgetFormInput) {
    const updated = await api.put<Budget>(`/budget/budgets/${id}`, input);
    const idx = budgets.value.findIndex((b) => b.id === id);

    if (idx !== -1) {
      const next = [...budgets.value];
      next[idx] = updated;
      budgets.value = next;
    }

    return updated;
  }

  async function removeBudget(id: number, options?: RemoveBudgetOptions) {
    const params = new URLSearchParams();

    if (options?.targetBudgetId != null) {
      params.set('target_budget_id', String(options.targetBudgetId));
    } else if (options?.deleteExpenses) {
      params.set('delete_expenses', 'true');
    }

    const query = params.toString();
    await api.delete(`/budget/budgets/${id}${query ? `?${query}` : ''}`);
    budgets.value = budgets.value.filter((b) => b.id !== id);

    if (options?.targetBudgetId != null) {
      const targetId = options.targetBudgetId;
      expenses.value = expenses.value.map((e) =>
        e.budget_id === id ? { ...e, budget_id: targetId } : e
      );
    } else {
      expenses.value = expenses.value.filter((e) => e.budget_id !== id);
    }
  }

  // --- Ausgaben (Bezahlungen) ---
  async function submitExpense(body: ExpenseInput) {
    const created = await api.post<BudgetExpense>('/budget', body);
    expenses.value = [created, ...expenses.value];
    return created;
  }

  async function updateExpense(id: number, body: ExpenseInput) {
    const updated = await api.put<BudgetExpense>(`/budget/${id}`, body);
    const idx = expenses.value.findIndex((e) => e.id === updated.id);

    if (idx !== -1) {
      const next = [...expenses.value];
      next[idx] = updated;
      expenses.value = next;
    }

    return updated;
  }

  async function removeExpense(id: number) {
    await api.delete(`/budget/${id}`);
    expenses.value = expenses.value.filter((e) => e.id !== id);
  }

  // --- Überweisungen ---
  async function submitTransfer(body: TransferInput) {
    const created = await api.post<BudgetTransfer>('/budget/transfers', body);
    transfers.value = [created, ...transfers.value];
    return created;
  }

  async function updateTransfer(
    id: number,
    body: Omit<TransferInput, 'trip_id'> & { trip_id?: number }
  ) {
    const updated = await api.put<BudgetTransfer>(`/budget/transfers/${id}`, body);
    const idx = transfers.value.findIndex((transfer) => transfer.id === updated.id);

    if (idx !== -1) {
      const next = [...transfers.value];
      next[idx] = updated;
      transfers.value = next;
    }

    return updated;
  }

  async function removeTransfer(id: number) {
    await api.delete(`/budget/transfers/${id}`);
    transfers.value = transfers.value.filter((transfer) => transfer.id !== id);
  }

  return {
    users,
    expenses,
    budgets,
    sharedBudgets,
    hasMultipleSharedBudgets,
    transfers,
    loaded,
    load,
    reset,
    userName,
    userAvatar,
    budgetLabel,
    budgetDisplayName,
    budgetOptionLabel,
    budgetTarget,
    grandTotal,
    totalSpent,
    remaining,
    expenseCategories,
    preferredBudgetId,
    savePreferredBudgetId,
    balances,
    settlementSuggestions,
    addBudget,
    updateBudget,
    removeBudget,
    submitExpense,
    updateExpense,
    removeExpense,
    submitTransfer,
    updateTransfer,
    removeTransfer,
  };
});
