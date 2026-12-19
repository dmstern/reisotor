export interface LeavingElementRect {
  top: number;
  left: number;
  width: number;
  height?: number;
}

const batchedParents = new WeakSet<HTMLElement>();
const siblingRectCache = new WeakMap<Element, LeavingElementRect>();

function captureSiblingRects(parent: HTMLElement): void {
  if (batchedParents.has(parent)) {
    return;
  }

  batchedParents.add(parent);
  const snapshotChildren: HTMLElement[] = [];

  for (const child of Array.from(parent.children)) {
    if (!(child instanceof HTMLElement) || child.classList.contains('list-leave-active')) {
      continue;
    }

    siblingRectCache.set(child, {
      top: child.offsetTop,
      left: child.offsetLeft,
      width: child.offsetWidth,
      height: child.offsetHeight,
    });
    snapshotChildren.push(child);
  }

  queueMicrotask(() => {
    batchedParents.delete(parent);

    for (const child of snapshotChildren) {
      siblingRectCache.delete(child);
    }
  });
}

/**
 * Fixiert Position und Maße eines Elements vor dem Entfernen aus einer
 * `<TransitionGroup name="list">`, damit `.list-leave-active { position: absolute }`
 * auch bei mehreren gleichzeitig ausblendenden Geschwistern und scoped `position: relative`
 * exakt an Ort und Stelle ausblendet.
 */
export function pinLeavingElementRect(el: Element, capturedRect?: LeavingElementRect): void {
  if (!(el instanceof HTMLElement)) {
    return;
  }

  let rect = capturedRect;

  if (!rect && el.parentElement instanceof HTMLElement) {
    captureSiblingRects(el.parentElement);
    rect = siblingRectCache.get(el);
    siblingRectCache.delete(el);
  }

  const resolvedRect: LeavingElementRect = rect ?? {
    top: el.offsetTop,
    left: el.offsetLeft,
    width: el.offsetWidth,
    height: el.offsetHeight,
  };

  el.style.position = 'absolute';
  el.style.top = `${resolvedRect.top}px`;
  el.style.left = `${resolvedRect.left}px`;
  el.style.width = `${resolvedRect.width}px`;

  if (resolvedRect.height != null) {
    el.style.height = `${resolvedRect.height}px`;
  }

  el.style.margin = '0';
  el.style.boxSizing = 'border-box';
  el.style.pointerEvents = 'none';
}

/**
 * Setzt zuvor per `pinLeavingElementRect` gesetzte Inline-Styles zurück,
 * z. B. wenn ein Leave-Übergang durch schnelles Umschalten abgebrochen wird.
 */
export function clearLeavingElementRect(el: Element): void {
  if (!(el instanceof HTMLElement)) {
    return;
  }

  el.style.position = '';
  el.style.top = '';
  el.style.left = '';
  el.style.width = '';
  el.style.height = '';
  el.style.margin = '';
  el.style.boxSizing = '';
  el.style.pointerEvents = '';
}

const HEIGHT_DIFF_EPSILON_PX = 1;
const HEIGHT_CLEANUP_FALLBACK_MS = 800;
const HEIGHT_TRANSITION_CLASS = 'animated-list--height-transitioning';

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export interface ListHeightController {
  captureBeforeUpdate: (container: HTMLElement | null) => void;
  prepareTransition: (container: HTMLElement | null) => void;
  dispose: () => void;
}

/**
 * Steuert weiche Höhen-Übergänge auf Listen-Containern (`AnimatedList`),
 * damit beim Hinzufügen oder Wegfiltern von Einträgen die umschließende Card
 * nicht in Frame 1 abrupt auf ihre neue Größe zusammenschnappt.
 */
export function createListHeightController(): ListHeightController {
  let beforeUpdateHeight: number | null = null;
  let batchPending = false;
  let disposed = false;
  let pendingContainer: HTMLElement | null = null;
  let activeCleanup: ((resetStyles: boolean) => void) | null = null;

  function cleanupActiveTransition(resetStyles: boolean): void {
    if (!activeCleanup) {
      return;
    }

    const fn = activeCleanup;
    activeCleanup = null;
    fn(resetStyles);
  }

  function commitTargetHeight(container: HTMLElement, fromHeight: number): void {
    pendingContainer = null;
    batchPending = false;
    beforeUpdateHeight = null;

    if (disposed) {
      return;
    }

    container.style.height = 'auto';
    const toHeight = container.getBoundingClientRect().height;

    if (Math.abs(toHeight - fromHeight) < HEIGHT_DIFF_EPSILON_PX) {
      container.style.height = '';
      container.style.transition = '';
      return;
    }

    container.style.height = `${fromHeight}px`;
    void container.offsetHeight;
    container.style.transition = '';
    container.classList.add(HEIGHT_TRANSITION_CLASS);
    container.style.height = `${toHeight}px`;

    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

    const finish = (resetStyles: boolean) => {
      container.removeEventListener('transitionend', onTransitionEnd);

      if (fallbackTimer !== null) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }

      if (resetStyles) {
        container.classList.remove(HEIGHT_TRANSITION_CLASS);
        container.style.height = '';
        container.style.transition = '';
      }

      if (activeCleanup === finish) {
        activeCleanup = null;
      }
    };

    const onTransitionEnd = (event: TransitionEvent) => {
      if (event.target === container && event.propertyName === 'height') {
        finish(true);
      }
    };

    activeCleanup = finish;
    container.addEventListener('transitionend', onTransitionEnd);
    fallbackTimer = setTimeout(() => finish(true), HEIGHT_CLEANUP_FALLBACK_MS);
  }

  function captureBeforeUpdate(container: HTMLElement | null): void {
    if (disposed || !container || prefersReducedMotion() || batchPending) {
      return;
    }

    beforeUpdateHeight = container.getBoundingClientRect().height;
    queueMicrotask(() => {
      if (!batchPending) {
        beforeUpdateHeight = null;
      }
    });
  }

  function prepareTransition(container: HTMLElement | null): void {
    if (disposed || !container || prefersReducedMotion() || batchPending) {
      return;
    }

    const fromHeight = beforeUpdateHeight ?? container.getBoundingClientRect().height;
    cleanupActiveTransition(false);
    container.classList.remove(HEIGHT_TRANSITION_CLASS);
    container.style.transition = 'none';
    container.style.height = `${fromHeight}px`;
    batchPending = true;
    pendingContainer = container;

    queueMicrotask(() => {
      commitTargetHeight(container, fromHeight);
    });
  }

  function dispose(): void {
    disposed = true;

    if (pendingContainer) {
      pendingContainer.classList.remove(HEIGHT_TRANSITION_CLASS);
      pendingContainer.style.height = '';
      pendingContainer.style.transition = '';
      pendingContainer = null;
    }

    cleanupActiveTransition(true);
    beforeUpdateHeight = null;
    batchPending = false;
  }

  return {
    captureBeforeUpdate,
    prepareTransition,
    dispose,
  };
}
