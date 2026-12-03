// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import type { Budget, BudgetExpense } from '../api/types';
import {
  BUDGET_QUICKSTART_PRESETS,
  dismissBudgetQuickstart,
  isBudgetQuickstartDismissed,
  parseQuickstartTarget,
  shouldShowBudgetQuickstart,
} from './budgetQuickstart';

function makeBudget(overrides: Partial<Budget> = {}): Budget {
  return {
    id: 1,
    trip_id: 1,
    name: 'Gemeinsames Budget',
    owner_id: null,
    target_amount: null,
    ...overrides,
  };
}

function makeExpense(overrides: Partial<BudgetExpense> = {}): BudgetExpense {
  return {
    id: 1,
    trip_id: 1,
    title: 'Kaffee',
    category: 'Essen & Trinken',
    amount: 5,
    paid_by_user_id: 1,
    date: null,
    note: null,
    budget_id: 1,
    ...overrides,
  };
}

describe('budgetQuickstart helpers', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('defines exactly 3 group presets with titles and descriptions', () => {
    expect(BUDGET_QUICKSTART_PRESETS.map((preset) => preset.id)).toEqual([
      'all_shared',
      'shared_and_private',
      'each_own',
    ]);
  });

  it('parses optional target amount strings safely', () => {
    expect(parseQuickstartTarget('')).toEqual({ valid: true, value: null });
    expect(parseQuickstartTarget('   ')).toEqual({ valid: true, value: null });
    expect(parseQuickstartTarget('1200')).toEqual({ valid: true, value: 1200 });
    expect(parseQuickstartTarget('750,50')).toEqual({ valid: true, value: 750.5 });
    expect(parseQuickstartTarget('0')).toEqual({ valid: false });
    expect(parseQuickstartTarget('-15')).toEqual({ valid: false });
    expect(parseQuickstartTarget('abc')).toEqual({ valid: false });
  });

  it('persists dismissal flag in localStorage per trip', () => {
    expect(isBudgetQuickstartDismissed(42)).toBe(false);
    dismissBudgetQuickstart(42);
    expect(isBudgetQuickstartDismissed(42)).toBe(true);
    expect(isBudgetQuickstartDismissed(99)).toBe(false);
  });

  it('shows quickstart only when loaded, 0 expenses, no target amount, not dismissed, and default budget setup', () => {
    const baseState = {
      tripId: 1,
      loaded: true,
      expenses: [] as BudgetExpense[],
      budgets: [makeBudget()],
      dismissed: false,
    };

    expect(shouldShowBudgetQuickstart(baseState)).toBe(true);
    expect(shouldShowBudgetQuickstart({ ...baseState, loaded: false })).toBe(false);
    expect(shouldShowBudgetQuickstart({ ...baseState, tripId: null })).toBe(false);
    expect(shouldShowBudgetQuickstart({ ...baseState, dismissed: true })).toBe(false);
    expect(shouldShowBudgetQuickstart({ ...baseState, expenses: [makeExpense()] })).toBe(false);
    expect(
      shouldShowBudgetQuickstart({ ...baseState, budgets: [makeBudget({ target_amount: 500 })] })
    ).toBe(false);
    expect(
      shouldShowBudgetQuickstart({ ...baseState, budgets: [makeBudget({ owner_id: 1 })] })
    ).toBe(false);
    expect(
      shouldShowBudgetQuickstart({
        ...baseState,
        budgets: [makeBudget({ id: 1 }), makeBudget({ id: 2, name: 'Extra' })],
      })
    ).toBe(false);
  });
});
