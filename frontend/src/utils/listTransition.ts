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
