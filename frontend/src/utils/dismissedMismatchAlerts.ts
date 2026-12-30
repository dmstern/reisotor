const STORAGE_PREFIX = 'reisotor:dismissed-date-mismatch:v1:';
const MAX_STORED_KEYS = 200;

function storageKey(userId?: number | null): string {
  const scope = typeof userId === 'number' && Number.isFinite(userId) ? String(userId) : 'anon';
  return `${STORAGE_PREFIX}${scope}`;
}

export function loadDismissedMismatchKeys(userId?: number | null): Set<string> {
  if (typeof window === 'undefined' || !window.localStorage) {
    return new Set();
  }

  try {
    const raw = window.localStorage.getItem(storageKey(userId));

    if (!raw) {
      return new Set();
    }

    const parsed: unknown = JSON.parse(raw);

    if (!Array.isArray(parsed)) {
      return new Set();
    }

    return new Set(parsed.filter((item): item is string => typeof item === 'string'));
  } catch {
    return new Set();
  }
}

export function saveDismissedMismatchKeys(keys: Set<string>, userId?: number | null): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }

  try {
    const trimmed = Array.from(keys).slice(-MAX_STORED_KEYS);
    window.localStorage.setItem(storageKey(userId), JSON.stringify(trimmed));
  } catch {
    // Speicherlimit oder deaktivierter Speicher — still ignorieren
  }
}

export function addDismissedMismatchKeys(newKeys: string[], userId?: number | null): Set<string> {
  const next = loadDismissedMismatchKeys(userId);

  for (const key of newKeys) {
    next.add(key);
  }

  saveDismissedMismatchKeys(next, userId);
  return next;
}

export function removeDismissedMismatchKeys(
  keysToRemove: string[],
  userId?: number | null
): Set<string> {
  const next = loadDismissedMismatchKeys(userId);

  for (const key of keysToRemove) {
    next.delete(key);
  }

  saveDismissedMismatchKeys(next, userId);
  return next;
}
