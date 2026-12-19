import { prefersReducedMotion } from './listTransition';

export interface MorphSourceSnapshot {
  rect: DOMRect;
  clone: HTMLElement;
  borderRadius: string;
  backgroundColor: string;
  borderColor: string;
  borderWidth: string;
}

export interface SpotMorphFlightOptions {
  source: MorphSourceSnapshot;
  targetEl: HTMLElement;
  clipContainerEl: HTMLElement | null;
  targetTopOffsetPx?: number;
  onComplete: () => void;
}

const MORPH_FLIGHT_DURATION_MS = 720;
const MORPH_SAFETY_TIMEOUT_MS = 950;
const MORPH_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';
const MORPH_VIEWPORT_Z_INDEX = 9999;
const MORPH_LIFT_OFFSET_PX = 4;

function sanitizeClonedNode(root: HTMLElement, neutralChrome = false): HTMLElement {
  const clone = root.cloneNode(true) as HTMLElement;
  clone.removeAttribute('id');
  clone.removeAttribute('data-testid');

  for (const child of Array.from(clone.querySelectorAll('[id], [data-testid]'))) {
    child.removeAttribute('id');
    child.removeAttribute('data-testid');
  }

  clone.setAttribute('aria-hidden', 'true');
  clone.classList.remove('is-morph-target-hidden', 'is-morph-leaving', 'is-map-focused');
  clone.style.margin = '0';
  clone.style.pointerEvents = 'none';

  if (neutralChrome) {
    clone.style.background = 'transparent';
    clone.style.backgroundColor = 'transparent';
    clone.style.borderColor = 'transparent';
    clone.style.boxShadow = 'none';
  }

  return clone;
}

/**
 * Captures geometry, chrome styles, and a sanitized DOM clone of a search result card
 * right before it leaves `Neue Orte`.
 */
export function captureMorphSourceSnapshot(el: HTMLElement | null): MorphSourceSnapshot | null {
  if (!el || prefersReducedMotion()) {
    return null;
  }

  const rect = el.getBoundingClientRect();

  if (rect.width <= 0 || rect.height <= 0) {
    return null;
  }

  const computed = window.getComputedStyle(el);
  const clone = sanitizeClonedNode(el, true);

  return {
    rect,
    clone,
    borderRadius: computed.borderRadius || '12px',
    backgroundColor: computed.backgroundColor || 'var(--color-surface)',
    borderColor: computed.borderColor || 'var(--color-border)',
    borderWidth: computed.borderWidth || '1px',
  };
}

function clampTargetTop(top: number, targetHeight: number, viewportHeight: number): number {
  const minTop = -targetHeight;
  const maxTop = viewportHeight + targetHeight;
  return Math.max(minTop, Math.min(maxTop, top));
}

function buildOverlayContainer(
  clipRect: DOMRect | null,
  clipContainerEl: HTMLElement | null
): HTMLElement {
  const viewportEl = document.createElement('div');
  viewportEl.setAttribute('aria-hidden', 'true');
  viewportEl.style.position = 'fixed';
  viewportEl.style.overflow = 'hidden';
  viewportEl.style.pointerEvents = 'none';
  viewportEl.style.zIndex = String(MORPH_VIEWPORT_Z_INDEX);

  if (clipRect) {
    viewportEl.style.top = `${clipRect.top}px`;
    viewportEl.style.left = `${clipRect.left}px`;
    viewportEl.style.width = `${clipRect.width}px`;
    viewportEl.style.height = `${clipRect.height}px`;
  } else {
    viewportEl.style.inset = '0';
  }

  if (clipContainerEl) {
    const spotsColPad = window
      .getComputedStyle(clipContainerEl)
      .getPropertyValue('--spots-col-pad');

    if (spotsColPad.trim()) {
      viewportEl.style.setProperty('--spots-col-pad', spotsColPad.trim());
    }
  }

  return viewportEl;
}

function createMorphLayer(widthPx: number, heightPx: number, initialOpacity: string): HTMLElement {
  const layer = document.createElement('div');
  layer.style.position = 'absolute';
  layer.style.top = '0';
  layer.style.left = '0';
  layer.style.width = `${widthPx}px`;
  layer.style.height = `${heightPx}px`;
  layer.style.opacity = initialOpacity;
  layer.style.transformOrigin = 'top left';
  layer.style.willChange = 'opacity, transform';
  return layer;
}

/**
 * Runs a 720 ms WAAPI shared-element morph flight from the captured search card
 * into the newly rendered `SpotCard` in `In deiner Reise`.
 */
export function runSpotMorphFlight(options: SpotMorphFlightOptions): () => void {
  const { source, targetEl, clipContainerEl, targetTopOffsetPx = 0, onComplete } = options;

  if (prefersReducedMotion() || typeof HTMLElement.prototype.animate !== 'function') {
    onComplete();

    return () => {};
  }

  const targetRect = targetEl.getBoundingClientRect();

  if (targetRect.width <= 0 || targetRect.height <= 0) {
    onComplete();

    return () => {};
  }

  const clipRect = clipContainerEl?.getBoundingClientRect() ?? null;
  const originLeft = clipRect?.left ?? 0;
  const originTop = clipRect?.top ?? 0;
  const containerHeight = clipRect?.height ?? window.innerHeight;

  const fromLeft = source.rect.left - originLeft;
  const fromTop = source.rect.top - originTop;
  const toLeft = targetRect.left - originLeft;
  const toTop = clampTargetTop(
    targetRect.top + targetTopOffsetPx - originTop,
    targetRect.height,
    containerHeight
  );

  const targetComputed = window.getComputedStyle(targetEl);
  const targetRadius = targetComputed.borderRadius || '0px';
  const clipBg = clipContainerEl ? window.getComputedStyle(clipContainerEl).backgroundColor : '';
  const fallbackBg = clipBg && clipBg !== 'rgba(0, 0, 0, 0)' ? clipBg : source.backgroundColor;
  const targetBg =
    targetComputed.backgroundColor && targetComputed.backgroundColor !== 'rgba(0, 0, 0, 0)'
      ? targetComputed.backgroundColor
      : fallbackBg;

  const viewportEl = buildOverlayContainer(clipRect, clipContainerEl);

  const shellEl = document.createElement('div');
  shellEl.style.position = 'absolute';
  shellEl.style.top = '0';
  shellEl.style.left = '0';
  shellEl.style.overflow = 'hidden';
  shellEl.style.boxSizing = 'border-box';
  shellEl.style.borderStyle = 'solid';
  shellEl.style.borderWidth = source.borderWidth;
  shellEl.style.willChange =
    'transform, width, height, border-radius, background-color, border-color, box-shadow';

  const fromLayer = createMorphLayer(source.rect.width, source.rect.height, '1');
  fromLayer.className = 'morph-layer-from';
  fromLayer.appendChild(source.clone);

  const toClone = sanitizeClonedNode(targetEl, true);
  toClone.style.opacity = '1';
  toClone.style.width = `${targetRect.width}px`;

  const toLayer = createMorphLayer(targetRect.width, targetRect.height, '0');
  toLayer.className = 'morph-layer-to';
  toLayer.appendChild(toClone);

  shellEl.appendChild(fromLayer);
  shellEl.appendChild(toLayer);
  viewportEl.appendChild(shellEl);
  document.body.appendChild(viewportEl);

  let finished = false;
  let safetyTimer: ReturnType<typeof setTimeout> | null = null;
  const animations: Animation[] = [];

  const finalize = (invokeComplete: boolean) => {
    if (finished) {
      return;
    }

    finished = true;

    if (safetyTimer !== null) {
      clearTimeout(safetyTimer);
      safetyTimer = null;
    }

    if (invokeComplete) {
      onComplete();
    }

    for (const anim of animations) {
      try {
        anim.cancel();
      } catch {
        // Animation bereits beendet
      }
    }

    viewportEl.remove();
  };

  try {
    const shellAnim = shellEl.animate(
      [
        {
          transform: `translate3d(${fromLeft}px, ${fromTop}px, 0) scale(1)`,
          width: `${source.rect.width}px`,
          height: `${source.rect.height}px`,
          borderRadius: source.borderRadius,
          backgroundColor: source.backgroundColor,
          borderColor: source.borderColor,
          boxShadow: '0 4px 12px rgba(0, 0, 0, 0.16)',
          offset: 0,
        },
        {
          transform: `translate3d(${fromLeft}px, ${fromTop - MORPH_LIFT_OFFSET_PX}px, 0) scale(1.022)`,
          width: `${source.rect.width}px`,
          height: `${source.rect.height}px`,
          borderRadius: source.borderRadius,
          backgroundColor: source.backgroundColor,
          borderColor: source.borderColor,
          boxShadow: '0 14px 32px rgba(0, 0, 0, 0.28)',
          offset: 0.16,
        },
        {
          transform: `translate3d(${toLeft}px, ${toTop}px, 0) scale(1)`,
          width: `${targetRect.width}px`,
          height: `${targetRect.height}px`,
          borderRadius: targetRadius,
          backgroundColor: targetBg,
          borderColor: 'transparent',
          boxShadow: '0 4px 14px rgba(0, 0, 0, 0.12)',
          offset: 0.86,
        },
        {
          transform: `translate3d(${toLeft}px, ${toTop}px, 0) scale(1)`,
          width: `${targetRect.width}px`,
          height: `${targetRect.height}px`,
          borderRadius: targetRadius,
          backgroundColor: targetBg,
          borderColor: 'transparent',
          boxShadow: 'none',
          offset: 1,
        },
      ],
      {
        duration: MORPH_FLIGHT_DURATION_MS,
        easing: MORPH_EASING,
        fill: 'forwards',
      }
    );

    const fromAnim = fromLayer.animate(
      [
        { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)', offset: 0 },
        { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)', offset: 0.2 },
        { opacity: 0, transform: 'translate3d(0, -8px, 0) scale(0.97)', offset: 0.58 },
        { opacity: 0, transform: 'translate3d(0, -8px, 0) scale(0.97)', offset: 1 },
      ],
      {
        duration: MORPH_FLIGHT_DURATION_MS,
        easing: 'linear',
        fill: 'forwards',
      }
    );

    const toAnim = toLayer.animate(
      [
        { opacity: 0, transform: 'translate3d(0, 8px, 0) scale(0.97)', offset: 0 },
        { opacity: 0, transform: 'translate3d(0, 8px, 0) scale(0.97)', offset: 0.24 },
        { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)', offset: 0.68 },
        { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)', offset: 1 },
      ],
      {
        duration: MORPH_FLIGHT_DURATION_MS,
        easing: 'linear',
        fill: 'forwards',
      }
    );

    animations.push(shellAnim, fromAnim, toAnim);

    const chromeElements = fromLayer.querySelectorAll<HTMLElement>(
      '.nearby-pin-number, .nearby-card-expanded, .nearby-row-quick-action'
    );

    for (const chromeEl of Array.from(chromeElements)) {
      const chromeAnim = chromeEl.animate(
        [
          { opacity: 1, transform: 'scale(1)', offset: 0 },
          { opacity: 0, transform: 'scale(0.86)', offset: 0.28 },
          { opacity: 0, transform: 'scale(0.86)', offset: 1 },
        ],
        {
          duration: MORPH_FLIGHT_DURATION_MS,
          easing: 'ease-out',
          fill: 'forwards',
        }
      );
      animations.push(chromeAnim);
    }

    shellAnim.onfinish = () => finalize(true);
    shellAnim.oncancel = () => finalize(true);
    safetyTimer = setTimeout(() => finalize(true), MORPH_SAFETY_TIMEOUT_MS);
  } catch {
    finalize(true);
  }

  return () => finalize(true);
}
