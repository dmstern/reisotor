import { describe, expect, it } from 'vitest';
import {
  computeBudgetSummary,
  computeCategoryBreakdown,
  UNCATEGORIZED_LABEL,
} from './budgetBreakdown';
import type { Budget, BudgetExpense } from '../api/types';

function makeBudget(id: number, targetAmount: number | null = 500): Budget {
  return {
    id,
    trip_id: 1,
    name: `Budget ${id}`,
    owner_id: null,
    target_amount: targetAmount,
  };
}

function makeExpense(
  id: number,
  budgetId: number,
  amount: number,
  category: string | null = 'Essen & Trinken'
): BudgetExpense {
  return {
    id,
    trip_id: 1,
    title: `Posten ${id}`,
    category,
    amount,
    paid_by_user_id: 1,
    date: '2026-08-15',
    note: null,
    budget_id: budgetId,
  };
}

describe('computeBudgetSummary', () => {
  it('computes netSpent, grossSpent, totalCredits, counts and remaining for a budget with target', () => {
    const budget = makeBudget(1, 500);
    const expenses = [
      makeExpense(1, 1, 120.4, 'Unterkunft'),
      makeExpense(2, 1, 45.6, 'Essen & Trinken'),
      makeExpense(3, 1, -20, 'Unterkunft'), // Erstattung
      makeExpense(4, 2, 999, 'Unterkunft'), // anderes Budget -> ignoriert
    ];

    const summary = computeBudgetSummary(budget, expenses);

    expect(summary.hasTarget).toBe(true);
    expect(summary.target).toBe(500);
    expect(summary.grossSpent).toBe(166);
    expect(summary.totalCredits).toBe(20);
    expect(summary.netSpent).toBe(146);
    expect(summary.expenseCount).toBe(2);
    expect(summary.creditCount).toBe(1);
    expect(summary.totalCount).toBe(3);
    expect(summary.remaining).toBe(354);
    expect(summary.creditItems).toHaveLength(1);
    expect(summary.creditItems[0].id).toBe(3);
  });

  it('returns remaining null and hasTarget false when budget has no target_amount', () => {
    const budget = makeBudget(1, null);
    const summary = computeBudgetSummary(budget, [makeExpense(1, 1, 42)]);

    expect(summary.hasTarget).toBe(false);
    expect(summary.target).toBe(0);
    expect(summary.remaining).toBeNull();
    expect(summary.netSpent).toBe(42);
  });
});

describe('computeCategoryBreakdown', () => {
  it('groups case-insensitively, maps empty categories to "Ohne Kategorie" and guarantees exact sum equality', () => {
    const budget = makeBudget(1, 300);
    const expenses = [
      makeExpense(1, 1, 40.25, 'Essen & Trinken'),
      makeExpense(2, 1, 19.75, ' essen & trinken '),
      makeExpense(3, 1, 100, 'Unterkunft'),
      makeExpense(4, 1, 15, null),
      makeExpense(5, 1, 5, '   '),
      makeExpense(6, 1, -30, 'Kaution'),
      makeExpense(7, 2, 500, 'Unterkunft'), // anderes Budget
    ];

    const summary = computeBudgetSummary(budget, expenses);
    const rows = computeCategoryBreakdown(1, expenses, budget.target_amount);

    // Sortierung: höchste positive Netto-Kategorie zuerst, reine Gutschriften am Ende
    expect(rows.map((r) => r.category)).toEqual([
      'Unterkunft',
      'Essen & Trinken',
      UNCATEGORIZED_LABEL,
      'Kaution',
    ]);

    expect(rows[0].netAmount).toBe(100);
    expect(rows[0].shareOfTarget).toBeCloseTo(100 / 300);
    expect(rows[1].netAmount).toBe(60);
    expect(rows[1].items).toHaveLength(2);
    expect(rows[2].isUncategorized).toBe(true);
    expect(rows[2].netAmount).toBe(20);
    expect(rows[3].netAmount).toBe(-30);
    expect(rows[3].creditAmount).toBe(30);
    expect(rows[3].shareOfGross).toBe(0);

    // Eiserne Invariante: Summe aller Kategorie-Zeilen === netSpent auf den Cent genau
    const breakdownSum = Math.round(rows.reduce((s, r) => s + r.netAmount, 0) * 100) / 100;
    expect(breakdownSum).toBe(summary.netSpent);
  });

  it('returns empty array when budget has no expenses', () => {
    expect(computeCategoryBreakdown(1, [makeExpense(1, 2, 50)], 200)).toEqual([]);
  });
});
