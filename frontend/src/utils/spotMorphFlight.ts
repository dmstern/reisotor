import { prefersReducedMotion } from './listTransition';

export interface MorphSourceSnapshot {
  rect: DOMRect;
  clone: HTMLElement;
  borderRadius: string;
  backgroundColor: string;
  borderColor: string;
}

export interface SpotMorphFlightOptions {
  source: MorphSourceSnapshot;
  targetEl: HTMLElement;
  clipContainerEl: HTMLElement | null;
  targetTopOffsetPx?: number;
  onRevealTarget?: () => void;
  onComplete: () => void;
}

const MORPH_FLIGHT_DURATION_MS = 560;
const MORPH_HANDOFF_DURATION_MS = 140;
const MORPH_SAFETY_TIMEOUT_MS = 950;
const MORPH_FLIGHT_EASING = 'cubic-bezier(0.32, 0.72, 0, 1)';
const MORPH_CHROME_FADE_MS = 180;
const MORPH_FROM_FADE_DELAY_MS = 110;
const MORPH_FROM_FADE_MS = 270;
const MORPH_TO_FADE_DELAY_MS = 150;
const MORPH_TO_FADE_MS = 310;
const MORPH_VIEWPORT_Z_INDEX = 9999;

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
  };
}

function clampTargetTop(top: number, targetHeight: number, viewportHeight: number): number {
  const minTop = -targetHeight;
  const maxTop = viewportHeight + targetHeight;
  return Math.max(minTop, Math.min(maxTop, top));
}

function resolveTargetBackground(
  targetEl: HTMLElement,
  clipContainerEl: HTMLElement | null,
  fallbackColor: string
): { targetRadius: string; targetBg: string } {
  const targetComputed = window.getComputedStyle(targetEl);
  const targetRadius = targetComputed.borderRadius || '0px';
  const clipBg = clipContainerEl ? window.getComputedStyle(clipContainerEl).backgroundColor : '';
  const fallbackBg = clipBg && clipBg !== 'rgba(0, 0, 0, 0)' ? clipBg : fallbackColor;
  const targetBg =
    targetComputed.backgroundColor && targetComputed.backgroundColor !== 'rgba(0, 0, 0, 0)'
      ? targetComputed.backgroundColor
      : fallbackBg;

  return { targetRadius, targetBg };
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

function buildShellElement(): HTMLElement {
  const shellEl = document.createElement('div');
  shellEl.style.position = 'absolute';
  shellEl.style.top = '0';
  shellEl.style.left = '0';
  shellEl.style.overflow = 'hidden';
  shellEl.style.boxSizing = 'border-box';
  shellEl.style.border = 'none';
  shellEl.style.willChange =
    'transform, width, height, border-radius, background-color, box-shadow, opacity';
  return shellEl;
}

function startChromeFade(fromLayer: HTMLElement, animations: Animation[]): void {
  const chromeElements = fromLayer.querySelectorAll<HTMLElement>(
    '.nearby-pin-number, .nearby-card-expanded, .nearby-row-quick-action'
  );

  for (const chromeEl of Array.from(chromeElements)) {
    animations.push(
      chromeEl.animate(
        [
          { opacity: 1, transform: 'scale(1)' },
          { opacity: 0, transform: 'scale(0.86)' },
        ],
        {
          duration: MORPH_CHROME_FADE_MS,
          easing: 'ease-out',
          fill: 'forwards',
        }
      )
    );
  }
}

/**
 * Runs a 560 ms WAAPI shared-element morph flight followed by a 140 ms cross-dissolve
 * handoff into the newly rendered `SpotCard` in `In deiner Reise`.
 */
export function runSpotMorphFlight(options: SpotMorphFlightOptions): () => void {
  const {
    source,
    targetEl,
    clipContainerEl,
    targetTopOffsetPx = 0,
    onRevealTarget,
    onComplete,
  } = options;

  let revealed = false;

  const revealTargetOnce = () => {
    if (revealed) {
      return;
    }

    revealed = true;
    onRevealTarget?.();
  };

  if (prefersReducedMotion() || typeof HTMLElement.prototype.animate !== 'function') {
    revealTargetOnce();
    onComplete();

    return () => {};
  }

  const targetRect = targetEl.getBoundingClientRect();

  if (targetRect.width <= 0 || targetRect.height <= 0) {
    revealTargetOnce();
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

  const { targetRadius, targetBg } = resolveTargetBackground(
    targetEl,
    clipContainerEl,
    source.backgroundColor
  );
  const viewportEl = buildOverlayContainer(clipRect, clipContainerEl);
  const shellEl = buildShellElement();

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

  const finalize = () => {
    if (finished) {
      return;
    }

    finished = true;

    if (safetyTimer !== null) {
      clearTimeout(safetyTimer);
      safetyTimer = null;
    }

    revealTargetOnce();
    onComplete();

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
          transform: `translate3d(${fromLeft}px, ${fromTop}px, 0)`,
          width: `${source.rect.width}px`,
          height: `${source.rect.height}px`,
          borderRadius: source.borderRadius,
          backgroundColor: source.backgroundColor,
        },
        {
          transform: `translate3d(${toLeft}px, ${toTop}px, 0)`,
          width: `${targetRect.width}px`,
          height: `${targetRect.height}px`,
          borderRadius: targetRadius,
          backgroundColor: targetBg,
        },
      ],
      {
        duration: MORPH_FLIGHT_DURATION_MS,
        easing: MORPH_FLIGHT_EASING,
        fill: 'forwards',
      }
    );

    const shadowAnim = shellEl.animate(
      [
        {
          boxShadow: `inset 0 0 0 1px ${source.borderColor}, 0 2px 8px rgba(0, 0, 0, 0.14)`,
          offset: 0,
        },
        {
          boxShadow: `inset 0 0 0 1px ${source.borderColor}, 0 12px 28px rgba(0, 0, 0, 0.24)`,
          offset: 0.32,
        },
        {
          boxShadow: 'inset 0 0 0 1px transparent, 0 0 0 rgba(0, 0, 0, 0)',
          offset: 1,
        },
      ],
      {
        duration: MORPH_FLIGHT_DURATION_MS,
        easing: 'ease-in-out',
        fill: 'forwards',
      }
    );

    const fromAnim = fromLayer.animate(
      [
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
        { opacity: 0, transform: 'translate3d(0, -4px, 0)' },
      ],
      {
        delay: MORPH_FROM_FADE_DELAY_MS,
        duration: MORPH_FROM_FADE_MS,
        easing: 'ease-in-out',
        fill: 'forwards',
      }
    );

    const toAnim = toLayer.animate(
      [
        { opacity: 0, transform: 'translate3d(0, 4px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      {
        delay: MORPH_TO_FADE_DELAY_MS,
        duration: MORPH_TO_FADE_MS,
        easing: 'ease-in-out',
        fill: 'forwards',
      }
    );

    animations.push(shellAnim, shadowAnim, fromAnim, toAnim);
    startChromeFade(fromLayer, animations);

    shellAnim.onfinish = () => {
      if (finished) {
        return;
      }

      revealTargetOnce();

      try {
        const handoffAnim = shellEl.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: MORPH_HANDOFF_DURATION_MS,
          easing: 'ease-out',
          fill: 'forwards',
        });
        animations.push(handoffAnim);
        handoffAnim.onfinish = finalize;
        handoffAnim.oncancel = finalize;
      } catch {
        finalize();
      }
    };

    shellAnim.oncancel = finalize;
    safetyTimer = setTimeout(finalize, MORPH_SAFETY_TIMEOUT_MS);
  } catch {
    finalize();
  }

  return finalize;
}
