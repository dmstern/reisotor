import type { Budget, BudgetExpense } from '../api/types';
import type { ActionIconKey } from './actionIcons';

export type BudgetQuickstartPreset = 'all_shared' | 'shared_and_private' | 'each_own';

export interface BudgetQuickstartPresetOption {
  id: BudgetQuickstartPreset;
  title: string;
  audience: string;
  description: string;
  icon: ActionIconKey;
}

export interface BudgetQuickstartVisibilityInput {
  tripId: number | null;
  loaded: boolean;
  expenses: BudgetExpense[];
  budgets: Budget[];
  dismissed: boolean;
}

export type QuickstartTargetParseResult = { valid: true; value: number | null } | { valid: false };

const CENTS_FACTOR = 100;

export const BUDGET_QUICKSTART_PRESETS: readonly BudgetQuickstartPresetOption[] = [
  {
    id: 'all_shared',
    title: 'Alles gemeinsam',
    audience: 'Paare / Familien',
    description: '1 geteiltes Budget – alle Ausgaben werden fair geteilt.',
    icon: 'shared',
  },
  {
    id: 'shared_and_private',
    title: 'Gemeinsame Kasse + eigenes Taschengeld',
    audience: 'Freundesgruppen',
    description:
      '1 geteiltes Budget (z. B. Unterkunft, Mietwagen, Einkäufe) plus 1 privates Budget nur für dich.',
    icon: 'moneybagPlus',
  },
  {
    id: 'each_own',
    title: 'Jeder zahlt für sich',
    audience: 'Getrennte Kassen',
    description:
      'Für alle aktuellen und später eingeladenen Mitglieder je 1 eigenes privates Budget ohne Gruppenschulden.',
    icon: 'private',
  },
];

export function budgetQuickstartStorageKey(tripId: number): string {
  return `reisotor:budgetQuickstartDismissed:${tripId}`;
}

export function isBudgetQuickstartDismissed(tripId: number | null): boolean {
  if (
    tripId == null ||
    typeof localStorage === 'undefined' ||
    typeof localStorage.getItem !== 'function'
  ) {
    return false;
  }

  try {
    return localStorage.getItem(budgetQuickstartStorageKey(tripId)) === 'true';
  } catch {
    return false;
  }
}

export function dismissBudgetQuickstart(tripId: number | null): void {
  if (
    tripId == null ||
    typeof localStorage === 'undefined' ||
    typeof localStorage.setItem !== 'function'
  ) {
    return;
  }

  try {
    localStorage.setItem(budgetQuickstartStorageKey(tripId), 'true');
  } catch {
    // Speicher voll oder blockiert – unkritisch
  }
}

export function parseQuickstartTarget(rawValue: string): QuickstartTargetParseResult {
  const trimmed = rawValue.trim();

  if (!trimmed) {
    return { valid: true, value: null };
  }

  const normalized = trimmed.replace(',', '.');
  const parsed = Number(normalized);

  if (!Number.isFinite(parsed) || parsed <= 0) {
    return { valid: false };
  }

  return { valid: true, value: Math.round(parsed * CENTS_FACTOR) / CENTS_FACTOR };
}

export function shouldShowBudgetQuickstart(input: BudgetQuickstartVisibilityInput): boolean {
  if (input.tripId == null || !input.loaded || input.dismissed) {
    return false;
  }

  if (input.expenses.length > 0) {
    return false;
  }

  if (input.budgets.some((budgetItem) => (budgetItem.target_amount ?? 0) > 0)) {
    return false;
  }

  // Wurde bereits mehr als 1 Budget oder schon ein privates Budget angelegt, ist die Startkonfiguration erledigt.
  if (input.budgets.length > 1 || input.budgets.some((budgetItem) => budgetItem.owner_id != null)) {
    return false;
  }

  return true;
}
