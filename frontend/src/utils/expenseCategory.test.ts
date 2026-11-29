import { describe, it, expect } from 'vitest';
import {
  expenseCategoryMeta,
  EXPENSE_CATEGORY_SUGGESTIONS,
  KNOWN_EXPENSE_CATEGORIES,
} from './expenseCategory';

describe('expenseCategory', () => {
  it('provides the 8 streamlined core expense category suggestions', () => {
    expect(EXPENSE_CATEGORY_SUGGESTIONS).toHaveLength(8);
    expect(EXPENSE_CATEGORY_SUGGESTIONS).toEqual(
      [
        'Unterkunft',
        'An- & Abreise',
        'Mobilität vor Ort',
        'Essen & Trinken',
        'Supermarkt & Lebensmittel',
        'Aktivitäten & Ausflüge',
        'Shopping & Souvenirs',
        'Sonstiges',
      ].sort((a, b) => a.localeCompare(b, 'de'))
    );
  });

  it('provides valid IconDef and emoji for all known categories', () => {
    for (const cat of KNOWN_EXPENSE_CATEGORIES) {
      expect(cat.icon).toBeTruthy();
      expect(cat.tabler).toBeDefined();
      expect(cat.tabler.id).toBeTruthy();
      expect(cat.tabler.emoji).toBe(cat.icon);
      expect(cat.tabler.outline).toBeDefined();
      expect(cat.color).toMatch(/^#[0-9a-fA-F]{6}$/);
    }
  });

  it('resolves exact category names case-insensitively with trimming', () => {
    const meta = expenseCategoryMeta('  essen & trinken  ');
    expect(meta.icon).toBe('🍽️');
    expect(meta.tabler.id).toBe('tools-kitchen-2');
    expect(meta.color).toBe('#e34948');
  });

  it('resolves aliases and legacy free-text terms to matching icons', () => {
    expect(expenseCategoryMeta('hotel').icon).toBe('🛏️');
    expect(expenseCategoryMeta('restaurant').icon).toBe('🍽️');
    expect(expenseCategoryMeta('zug').icon).toBe('🚆');
    expect(expenseCategoryMeta('flug').icon).toBe('✈️');
    expect(expenseCategoryMeta('tanken').icon).toBe('⛽');
    expect(expenseCategoryMeta('vignette').icon).toBe('🛣️');
    expect(expenseCategoryMeta('kurtaxe').icon).toBe('🏷️');
    expect(expenseCategoryMeta('trinkgeld').icon).toBe('🪙');
    expect(expenseCategoryMeta('esim').icon).toBe('📶');
  });

  it('returns fallback for unknown categories with deterministic color', () => {
    const meta1 = expenseCategoryMeta('Geocaching Ausrüstung');
    const meta2 = expenseCategoryMeta('Geocaching Ausrüstung');
    expect(meta1.tabler.id).toBe('category');
    expect(meta1.color).toBe(meta2.color);
  });

  it('handles null, undefined and empty string gracefully', () => {
    expect(expenseCategoryMeta(null).tabler.id).toBe('category');
    expect(expenseCategoryMeta(undefined).tabler.id).toBe('category');
    expect(expenseCategoryMeta('').tabler.id).toBe('category');
    expect(expenseCategoryMeta('   ').tabler.id).toBe('category');
  });
});
