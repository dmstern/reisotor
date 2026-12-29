import { describe, it, expect } from 'vitest';
import {
  FILTER_NONE,
  isFilterNone,
  isMultiOptionChecked,
  getEffectiveSelected,
  getExcludedCount,
  isMultiFilterRestricted,
  toggleMultiOption,
  toggleAllMultiOptions,
  stripFilterNone,
  matchesMultiFilter,
} from './multiSelectFilter';

const ALL = ['a', 'b', 'c'] as const;

describe('multiSelectFilter', () => {
  it('treats empty array as all selected', () => {
    expect(isFilterNone([])).toBe(false);
    expect(isMultiOptionChecked([], 'a')).toBe(true);
    expect(isMultiOptionChecked(undefined, 'b')).toBe(true);
    expect(getEffectiveSelected([], ALL)).toEqual(['a', 'b', 'c']);
    expect(getExcludedCount([], ALL)).toBe(0);
    expect(isMultiFilterRestricted([], ALL)).toBe(false);
    expect(matchesMultiFilter([], 'a')).toBe(true);
    expect(matchesMultiFilter(undefined, 'z')).toBe(true);
  });

  it('treats FILTER_NONE as nothing selected', () => {
    expect(isFilterNone([FILTER_NONE])).toBe(true);
    expect(isMultiOptionChecked([FILTER_NONE], 'a')).toBe(false);
    expect(getEffectiveSelected([FILTER_NONE], ALL)).toEqual([]);
    expect(getExcludedCount([FILTER_NONE], ALL)).toBe(3);
    expect(getExcludedCount([FILTER_NONE], [])).toBe(1);
    expect(isMultiFilterRestricted([FILTER_NONE], ALL)).toBe(true);
    expect(matchesMultiFilter([FILTER_NONE], 'a')).toBe(false);
  });

  it('handles partial inclusion arrays', () => {
    expect(isMultiOptionChecked(['a', 'c'], 'a')).toBe(true);
    expect(isMultiOptionChecked(['a', 'c'], 'b')).toBe(false);
    expect(getEffectiveSelected(['a', 'c'], ALL)).toEqual(['a', 'c']);
    expect(getExcludedCount(['a', 'c'], ALL)).toBe(1);
    expect(getExcludedCount(['a'], ALL)).toBe(2);
    expect(getExcludedCount(['a', 'b'], [])).toBe(2);
    expect(isMultiFilterRestricted(['a', 'c'], ALL)).toBe(true);
    expect(matchesMultiFilter(['a', 'c'], 'a')).toBe(true);
    expect(matchesMultiFilter(['a', 'c'], 'b')).toBe(false);
  });

  it('toggles single options cleanly across empty, partial, none, and full states', () => {
    // From all ([]) uncheck 'b' -> ['a', 'c']
    expect(toggleMultiOption([], 'b', ALL)).toEqual(['a', 'c']);

    // From ['a', 'c'] re-check 'b' -> normalized to []
    expect(toggleMultiOption(['a', 'c'], 'b', ALL)).toEqual([]);

    // From ['a'] uncheck last item 'a' -> [FILTER_NONE]
    expect(toggleMultiOption(['a'], 'a', ALL)).toEqual([FILTER_NONE]);

    // From [FILTER_NONE] check 'c' -> ['c']
    expect(toggleMultiOption([FILTER_NONE], 'c', ALL)).toEqual(['c']);

    // Preserves order of allOptions
    expect(toggleMultiOption(['c'], 'a', ALL)).toEqual(['a', 'c']);
  });

  it('toggles all options on and off', () => {
    expect(toggleAllMultiOptions([], ALL)).toEqual([FILTER_NONE]);
    expect(toggleAllMultiOptions(['a', 'b'], ALL)).toEqual([]);
    expect(toggleAllMultiOptions([FILTER_NONE], ALL)).toEqual([]);
    expect(toggleAllMultiOptions(['a', 'b', 'c'], ALL)).toEqual([FILTER_NONE]);
    expect(toggleAllMultiOptions([], [])).toEqual([]);
  });

  it('strips FILTER_NONE for backend and URL serialization', () => {
    expect(stripFilterNone([FILTER_NONE])).toEqual([]);
    expect(stripFilterNone(['a', 'b'])).toEqual(['a', 'b']);
    expect(stripFilterNone(['a', FILTER_NONE])).toEqual(['a']);
    expect(stripFilterNone(undefined)).toEqual([]);
  });
});
