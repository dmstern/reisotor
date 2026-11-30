import type { Budget, BudgetExpense } from '../api/types';

export const UNCATEGORIZED_LABEL = 'Ohne Kategorie';
const UNCATEGORIZED_KEY = '__uncategorized__';

export interface BudgetSummary {
  target: number;
  hasTarget: boolean;
  netSpent: number;
  grossSpent: number;
  totalCredits: number;
  creditCount: number;
  expenseCount: number;
  totalCount: number;
  remaining: number | null;
  creditItems: BudgetExpense[];
}

export interface CategoryBreakdownRow {
  key: string;
  category: string;
  isUncategorized: boolean;
  items: BudgetExpense[];
  netAmount: number;
  grossAmount: number;
  creditAmount: number;
  shareOfTarget: number | null;
  shareOfGross: number;
}

function roundCents(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Berechnet Kennzahlen eines einzelnen Budgets (Nettoverbrauch, Bruttoausgaben, Gutschriften,
 *  Restbetrag) direkt über BudgetExpense.budget_id ohne Kategorie-Raten. */
export function computeBudgetSummary(budget: Budget, expenses: BudgetExpense[]): BudgetSummary {
  const budgetItems = expenses.filter((expense) => expense.budget_id === budget.id);
  const creditItems = budgetItems.filter((expense) => expense.amount < 0);
  const positiveItems = budgetItems.filter((expense) => expense.amount > 0);

  const netSpent = roundCents(budgetItems.reduce((sum, item) => sum + item.amount, 0));
  const grossSpent = roundCents(positiveItems.reduce((sum, item) => sum + item.amount, 0));
  const totalCredits = roundCents(
    creditItems.reduce((sum, item) => sum + Math.abs(item.amount), 0)
  );
  const target = budget.target_amount ?? 0;
  const hasTarget = target > 0;

  return {
    target,
    hasTarget,
    netSpent,
    grossSpent,
    totalCredits,
    creditCount: creditItems.length,
    expenseCount: positiveItems.length,
    totalCount: budgetItems.length,
    remaining: hasTarget ? roundCents(target - netSpent) : null,
    creditItems,
  };
}

/** Gruppiert alle Buchungen eines Budgets nach normalisiertem Kategorienamen (leere Kategorie ->
 *  'Ohne Kategorie'). Garantiert: sum(rows.map(r => r.netAmount)) === netSpent. */
export function computeCategoryBreakdown(
  budgetId: number,
  expenses: BudgetExpense[],
  targetAmount?: number | null
): CategoryBreakdownRow[] {
  const budgetItems = expenses.filter((expense) => expense.budget_id === budgetId);

  if (budgetItems.length === 0) {
    return [];
  }

  const groups = new Map<
    string,
    { category: string; isUncategorized: boolean; items: BudgetExpense[] }
  >();

  for (const item of budgetItems) {
    const trimmed = item.category?.trim() ?? '';
    const isUncategorized = trimmed.length === 0;
    const key = isUncategorized ? UNCATEGORIZED_KEY : trimmed.toLowerCase();
    let group = groups.get(key);

    if (!group) {
      group = {
        category: isUncategorized ? UNCATEGORIZED_LABEL : trimmed,
        isUncategorized,
        items: [],
      };
      groups.set(key, group);
    }

    group.items.push(item);
  }

  const draftRows = Array.from(groups.entries()).map(([key, group]) => {
    const netAmount = roundCents(group.items.reduce((sum, item) => sum + item.amount, 0));
    const grossAmount = roundCents(
      group.items.filter((item) => item.amount > 0).reduce((sum, item) => sum + item.amount, 0)
    );
    const creditAmount = roundCents(
      group.items
        .filter((item) => item.amount < 0)
        .reduce((sum, item) => sum + Math.abs(item.amount), 0)
    );
    return {
      key,
      category: group.category,
      isUncategorized: group.isUncategorized,
      items: group.items,
      netAmount,
      grossAmount,
      creditAmount,
    };
  });

  const totalPositiveCategoryNet = draftRows.reduce(
    (sum, row) => sum + Math.max(0, row.netAmount),
    0
  );
  const effectiveTarget = targetAmount && targetAmount > 0 ? targetAmount : null;

  const rows: CategoryBreakdownRow[] = draftRows.map((row) => ({
    ...row,
    shareOfTarget: effectiveTarget !== null ? Math.max(0, row.netAmount) / effectiveTarget : null,
    shareOfGross:
      totalPositiveCategoryNet > 0 ? Math.max(0, row.netAmount) / totalPositiveCategoryNet : 0,
  }));

  rows.sort((a, b) => {
    const aCreditOnly = a.netAmount <= 0;
    const bCreditOnly = b.netAmount <= 0;

    if (aCreditOnly !== bCreditOnly) {
      return aCreditOnly ? 1 : -1;
    }

    if (b.netAmount !== a.netAmount) {
      return b.netAmount - a.netAmount;
    }

    return a.category.localeCompare(b.category, 'de');
  });

  return rows;
}
