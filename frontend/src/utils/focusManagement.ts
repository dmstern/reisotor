/**
 * Zentrale Hilfsfunktionen für Tastatur-Fokusmanagement und einen
 * LIFO-Escape-Stack für überlagernde Popovers, Menüs und Dialoge.
 */

export const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface OverlayEscapeEntry {
  id: symbol;
  onEscape: () => void;
}

const overlayEscapeStack: OverlayEscapeEntry[] = [];
let escapeListenerAttached = false;

function handleGlobalEscapeKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.defaultPrevented || overlayEscapeStack.length === 0) {
    return;
  }

  const topEntry = overlayEscapeStack[overlayEscapeStack.length - 1];

  if (!topEntry) {
    return;
  }

  event.preventDefault();
  event.stopPropagation();
  topEntry.onEscape();
}

function syncEscapeListener() {
  if (typeof window === 'undefined') {
    return;
  }

  if (overlayEscapeStack.length > 0 && !escapeListenerAttached) {
    window.addEventListener('keydown', handleGlobalEscapeKeydown, true);
    escapeListenerAttached = true;
  } else if (overlayEscapeStack.length === 0 && escapeListenerAttached) {
    window.removeEventListener('keydown', handleGlobalEscapeKeydown, true);
    escapeListenerAttached = false;
  }
}

/**
 * Registriert einen Escape-Handler im globalen LIFO-Overlay-Stack (Capture-Phase).
 * Nur das oberste Overlay reagiert auf `Escape`, damit geschachtelte Menüs/Popovers
 * innerhalb von Modals diese nicht versehentlich mitschließen.
 */
export function registerOverlayEscape(onEscape: () => void): () => void {
  const id = Symbol('overlay-escape');
  overlayEscapeStack.push({ id, onEscape });
  syncEscapeListener();

  return () => {
    const idx = overlayEscapeStack.findIndex((entry) => entry.id === id);

    if (idx !== -1) {
      overlayEscapeStack.splice(idx, 1);
    }

    syncEscapeListener();
  };
}

/**
 * Prüft, ob ein Element sichtbar, aktiv und fokussierbar ist.
 * Überspringt den Layout-Box-Check in Umgebungen ohne echtes Layout (z. B. jsdom).
 */
export function isElementFocusable(el: HTMLElement): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }

  if (el.hasAttribute('hidden') || el.closest('[hidden], [inert], [aria-hidden="true"]')) {
    return false;
  }

  if ((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') {
    return false;
  }

  const style = window.getComputedStyle(el);

  if (style.display === 'none' || style.visibility === 'hidden') {
    return false;
  }

  const hasBrowserLayout =
    typeof document !== 'undefined' && document.body && document.body.getClientRects().length > 0;

  if (hasBrowserLayout) {
    return el.offsetWidth > 0 || el.offsetHeight > 0 || el.getClientRects().length > 0;
  }

  return true;
}

/**
 * Liefert alle sichtbar fokussierbaren Elemente innerhalb eines Containers.
 */
export function getFocusableElements(container: HTMLElement | null): HTMLElement[] {
  if (!container) {
    return [];
  }

  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    isElementFocusable
  );
}

/**
 * Stellt den Fokus sicher auf ein zuvor aktives Element zurück, sofern es noch
 * verbunden und fokussierbar ist.
 */
export function restoreFocusSafely(target: HTMLElement | null): boolean {
  if (!target || !target.isConnected || !isElementFocusable(target)) {
    return false;
  }

  target.focus({ preventScroll: true });
  return true;
}
