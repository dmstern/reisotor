/**
 * Sentinel value representing "no options selected" in an inclusion-array multi-select filter.
 *
 * Background: multi-select filters use `[]` to mean "all options enabled (no restriction)".
 * When the user explicitly unchecks the last remaining option (or clicks "Alle abwählen"),
 * storing `[FILTER_NONE]` distinguishes "hide everything" from "show everything".
 *
 * Never send `FILTER_NONE` to the backend or URL query params — use `stripFilterNone()` first.
 */
export const FILTER_NONE = '__none__';

export function isFilterNone(current: readonly string[] | undefined): boolean {
  return Boolean(current && current.length === 1 && current[0] === FILTER_NONE);
}

export function isMultiOptionChecked<T extends string>(
  current: readonly T[] | undefined,
  value: T
): boolean {
  if (!current || current.length === 0) {
    return true;
  }

  if (isFilterNone(current)) {
    return false;
  }

  return current.includes(value);
}

export function getEffectiveSelected<T extends string>(
  current: readonly T[] | undefined,
  allOptions: readonly T[]
): T[] {
  if (!current || current.length === 0) {
    return [...allOptions];
  }

  if (isFilterNone(current)) {
    return [];
  }

  const allowed = new Set<string>(current);
  return allOptions.filter((option) => allowed.has(option));
}

export function getExcludedCount<T extends string>(
  current: readonly T[] | undefined,
  allOptions: readonly T[]
): number {
  if (!current || current.length === 0) {
    return 0;
  }

  if (isFilterNone(current)) {
    return allOptions.length || 1;
  }

  if (allOptions.length === 0) {
    return current.length;
  }

  const selected = new Set<string>(current);
  let excluded = 0;

  for (const option of allOptions) {
    if (!selected.has(option)) {
      excluded += 1;
    }
  }

  return excluded;
}

export function isMultiFilterRestricted<T extends string>(
  current: readonly T[] | undefined,
  allOptions: readonly T[]
): boolean {
  return getExcludedCount(current, allOptions) > 0;
}

export function toggleMultiOption<T extends string>(
  current: readonly T[] | undefined,
  value: T,
  allOptions: readonly T[]
): T[] {
  const effective = new Set<T>(getEffectiveSelected(current, allOptions));

  if (effective.has(value)) {
    effective.delete(value);
  } else {
    effective.add(value);
  }

  if (effective.size === 0) {
    return [FILTER_NONE as T];
  }

  if (allOptions.length > 0 && allOptions.every((option) => effective.has(option))) {
    return [];
  }

  return allOptions.filter((option) => effective.has(option));
}

export function toggleAllMultiOptions<T extends string>(
  current: readonly T[] | undefined,
  allOptions: readonly T[]
): T[] {
  if (allOptions.length === 0) {
    return [];
  }

  const allSelected = allOptions.every((option) => isMultiOptionChecked(current, option));
  return allSelected ? [FILTER_NONE as T] : [];
}

export function stripFilterNone<T extends string>(current: readonly T[] | undefined): T[] {
  if (!current || isFilterNone(current)) {
    return [];
  }

  return current.filter((item) => item !== FILTER_NONE);
}

export function matchesMultiFilter<T extends string>(
  current: readonly T[] | undefined,
  value: T
): boolean {
  if (!current || current.length === 0) {
    return true;
  }

  if (isFilterNone(current)) {
    return false;
  }

  return current.includes(value);
}
