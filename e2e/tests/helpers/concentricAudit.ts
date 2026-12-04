import type { Page } from '@playwright/test';

export type ConcentricFindingKind =
  'pill-end-asymmetry' | 'box-radius-inversion' | 'box-radius-mismatch' | 'box-corner-asymmetry';

export type ConcentricSeverity = 'high' | 'medium' | 'low';

export interface ConcentricFinding {
  kind: ConcentricFindingKind;
  severity: ConcentricSeverity;
  parent: string;
  child: string;
  corner: string;
  detail: string;
  deltaPx: number;
}

export interface ConcentricAuditTargetResult {
  target: string;
  viewport: 'desktop' | 'mobile';
  findings: ConcentricFinding[];
  error?: string;
}

export interface AggregatedConcentricFinding {
  key: string;
  kind: ConcentricFindingKind;
  severity: ConcentricSeverity;
  parent: string;
  child: string;
  corner: string;
  sampleDetail: string;
  maxDeltaPx: number;
  count: number;
  occurrences: string[];
}

export interface ConcentricAuditReport {
  summaryText: string;
  markdown: string;
  totalUnique: number;
  totalRaw: number;
  highCount: number;
  mediumCount: number;
  lowCount: number;
  errors: string[];
}

const SEVERITY_ORDER: Record<ConcentricSeverity, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

const SEVERITY_LABELS: Record<ConcentricSeverity, string> = {
  high: 'HIGH',
  medium: 'MEDIUM',
  low: 'LOW',
};

const MAX_OCCURRENCE_PREVIEW = 6;

/**
 * Prüft alle sichtbaren Elemente (oder einen bestimmten `rootSelector`, z. B. `.modal`)
 * gegen die strenge konzentrische Ecken- und Abstands-Regel aus `DESIGN.md`:
 *  A) Pill-End-Symmetrie (`pill-end-asymmetry`, high)
 *  B) Box-Radius-Inversion (`box-radius-inversion`, high)
 *  C) Abweichung von `R_inner = max(R_outer - inset, R_min)` (`box-radius-mismatch`, medium)
 *  D) Asymmetrischer Eck-Inset (`box-corner-asymmetry`, low)
 */
export async function collectConcentricFindings(
  page: Page,
  options: { rootSelector?: string } = {}
): Promise<ConcentricFinding[]> {
  return page.evaluate((rootSelector) => {
    const PILL_MIN_HEIGHT = 14;
    const PILL_MAX_HEIGHT = 64;
    const PILL_MIN_WIDTH = 20;
    const PILL_RADIUS_SLACK = 1;
    const PILL_ASYMMETRY_TOLERANCE = 2.5;
    const CHILD_MIN_CIRCLE_SIZE = 10;
    const BOX_MIN_SIZE = 20;
    const BOX_ASYMMETRY_MIN_SIZE = 24;
    const BOX_MIN_PARENT_RADIUS = 8;
    const BOX_MIN_CHILD_RADIUS = 4;
    const BOX_NON_PILL_SLACK = 2;
    const CORNER_MIN_GAP = 1;
    const CORNER_MAX_GAP = 24;
    const CORNER_ASYMMETRY_MAX_MIN_GAP = 16;
    const RADIUS_INVERSION_TOLERANCE = 1.0;
    const RADIUS_MISMATCH_TOLERANCE = 2.5;
    const CORNER_ASYMMETRY_TOLERANCE = 3.0;
    const MIN_BASE_RADIUS_SQUIRCLE = 10;
    const MIN_BASE_RADIUS_ROUND = 6;
    const CONTAINMENT_TOLERANCE = 0.5;
    const SIBLING_BLOCK_TOLERANCE = 2;
    const ALPHA_ZERO_THRESHOLD = 0.01;
    const PERCENT_DIVISOR = 100;
    const DEFAULT_SQUIRCLE_FACTOR = 1;
    const MAX_PILL_WRAPPER_DEPTH = 3;

    const rootFactorRaw = window
      .getComputedStyle(document.documentElement)
      .getPropertyValue('--squircle-factor')
      .trim();
    const parsedFactor = Number.parseFloat(rootFactorRaw);
    const squircleFactor =
      Number.isFinite(parsedFactor) && parsedFactor > 0 ? parsedFactor : DEFAULT_SQUIRCLE_FACTOR;

    let rootEl: Element = document.body;

    if (rootSelector) {
      const matched = Array.from(document.querySelectorAll(rootSelector)).filter((el) => {
        const st = window.getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        return st.display !== 'none' && st.visibility !== 'hidden' && rect.width > 0;
      });

      if (matched.length === 0) {
        return [];
      }

      rootEl = matched[matched.length - 1];
    }

    const describeEl = (el: Element): string => {
      const tag = el.tagName.toLowerCase();
      const cls =
        typeof el.className === 'string'
          ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 2).join('.')
          : '';

      return cls ? `${tag}.${cls}` : tag;
    };

    const parsePx = (value: string): number => {
      const parsed = Number.parseFloat(value);
      return Number.isFinite(parsed) ? parsed : 0;
    };

    const isTransparentColor = (color: string): boolean => {
      if (!color || color === 'transparent') {
        return true;
      }

      const slashMatch = color.match(/\/\s*([0-9.]+)(%?)\s*\)$/);

      if (slashMatch) {
        const rawAlpha = Number.parseFloat(slashMatch[1]);
        const normalizedAlpha = slashMatch[2] === '%' ? rawAlpha / PERCENT_DIVISOR : rawAlpha;
        return Number.isFinite(normalizedAlpha) && normalizedAlpha <= ALPHA_ZERO_THRESHOLD;
      }

      const rgbaMatch = color.match(/rgba?\(([^)]+)\)/i);

      if (!rgbaMatch) {
        return false;
      }

      const parts = rgbaMatch[1].split(',').map((part) => part.trim());

      if (parts.length < 4) {
        return false;
      }

      const alpha = Number.parseFloat(parts[3]);
      return Number.isFinite(alpha) && alpha <= ALPHA_ZERO_THRESHOLD;
    };

    const hasOwnSurface = (el: Element, style: CSSStyleDeclaration): boolean => {
      if (el.tagName === 'IMG') {
        return true;
      }

      const hasBg = !isTransparentColor(style.backgroundColor);
      const hasBorder =
        parsePx(style.borderTopWidth) > 0 && !isTransparentColor(style.borderTopColor);
      return hasBg || hasBorder;
    };

    const isVisibleElement = (style: CSSStyleDeclaration, rect: DOMRect): boolean => {
      if (style.display === 'none' || style.visibility === 'hidden') {
        return false;
      }

      return rect.width > 0 && rect.height > 0;
    };

    const isSkipped = (el: Element): boolean => {
      return Boolean(el.closest('[data-concentric-ignore], .leaflet-container'));
    };

    const isSquircleActive = (style: CSSStyleDeclaration, computedPx: number): boolean => {
      if (style.getPropertyValue('corner-shape').trim() === 'squircle') {
        return true;
      }

      return (
        squircleFactor > DEFAULT_SQUIRCLE_FACTOR &&
        computedPx >= MIN_BASE_RADIUS_SQUIRCLE * squircleFactor - 0.1
      );
    };

    const toBaseRadius = (computedPx: number, style: CSSStyleDeclaration): number => {
      return isSquircleActive(style, computedPx) ? computedPx / squircleFactor : computedPx;
    };

    const minCornerRadius = (style: CSSStyleDeclaration): number => {
      return Math.min(
        parsePx(style.borderTopLeftRadius),
        parsePx(style.borderTopRightRadius),
        parsePx(style.borderBottomRightRadius),
        parsePx(style.borderBottomLeftRadius)
      );
    };

    const maxCornerRadius = (style: CSSStyleDeclaration): number => {
      return Math.max(
        parsePx(style.borderTopLeftRadius),
        parsePx(style.borderTopRightRadius),
        parsePx(style.borderBottomRightRadius),
        parsePx(style.borderBottomLeftRadius)
      );
    };

    const innerContentBox = (rect: DOMRect, style: CSSStyleDeclaration) => {
      return {
        left: rect.left + parsePx(style.borderLeftWidth),
        right: rect.right - parsePx(style.borderRightWidth),
        top: rect.top + parsePx(style.borderTopWidth),
        bottom: rect.bottom - parsePx(style.borderBottomWidth),
        borderLeft: parsePx(style.borderLeftWidth),
        borderRight: parsePx(style.borderRightWidth),
        borderTop: parsePx(style.borderTopWidth),
        borderBottom: parsePx(style.borderBottomWidth),
      };
    };

    const isInsideParent = (
      childRect: DOMRect,
      parentInner: { left: number; right: number; top: number; bottom: number }
    ): boolean => {
      return (
        childRect.left >= parentInner.left - CONTAINMENT_TOLERANCE &&
        childRect.right <= parentInner.right + CONTAINMENT_TOLERANCE &&
        childRect.top >= parentInner.top - CONTAINMENT_TOLERANCE &&
        childRect.bottom <= parentInner.bottom + CONTAINMENT_TOLERANCE
      );
    };

    const hasTextBefore = (parent: Element, target: Element): boolean => {
      for (const node of Array.from(parent.childNodes)) {
        if (node === target) {
          return false;
        }

        if (node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim().length > 0) {
          return true;
        }
      }

      return false;
    };

    const hasTextAfter = (parent: Element, target: Element): boolean => {
      let seenTarget = false;

      for (const node of Array.from(parent.childNodes)) {
        if (node === target) {
          seenTarget = true;
          continue;
        }

        if (
          seenTarget &&
          node.nodeType === Node.TEXT_NODE &&
          (node.textContent ?? '').trim().length > 0
        ) {
          return true;
        }
      }

      return false;
    };

    const getVisibleFlowChildren = (container: Element) => {
      const result: { el: Element; rect: DOMRect; style: CSSStyleDeclaration }[] = [];

      for (const child of Array.from(container.children)) {
        const style = window.getComputedStyle(child);

        if (style.position === 'absolute' || style.position === 'fixed') {
          continue;
        }

        const rect = child.getBoundingClientRect();

        if (!isVisibleElement(style, rect)) {
          continue;
        }

        result.push({ el: child, rect, style });
      }

      return result;
    };

    const findEdgeCircle = (
      container: Element,
      side: 'start' | 'end',
      depth: number
    ): { el: Element; rect: DOMRect; style: CSSStyleDeclaration } | null => {
      if (depth > MAX_PILL_WRAPPER_DEPTH) {
        return null;
      }

      const flowChildren = getVisibleFlowChildren(container);

      if (flowChildren.length === 0) {
        return null;
      }

      const edgeEntry = side === 'start' ? flowChildren[0] : flowChildren[flowChildren.length - 1];
      const hasBlockingText =
        side === 'start'
          ? hasTextBefore(container, edgeEntry.el)
          : hasTextAfter(container, edgeEntry.el);

      if (hasBlockingText || edgeEntry.el.hasAttribute('data-concentric-ignore')) {
        return null;
      }

      if (hasOwnSurface(edgeEntry.el, edgeEntry.style)) {
        const childMinR = minCornerRadius(edgeEntry.style);
        const isCircle =
          edgeEntry.rect.width >= CHILD_MIN_CIRCLE_SIZE &&
          edgeEntry.rect.height >= CHILD_MIN_CIRCLE_SIZE &&
          childMinR >= edgeEntry.rect.height / 2 - PILL_RADIUS_SLACK;

        return isCircle ? edgeEntry : null;
      }

      return findEdgeCircle(edgeEntry.el, side, depth + 1);
    };

    const checkPillEndSymmetry = (
      parent: Element,
      parentRect: DOMRect,
      parentStyle: CSSStyleDeclaration,
      findings: ConcentricFinding[]
    ): void => {
      if (
        parentRect.height < PILL_MIN_HEIGHT ||
        parentRect.height > PILL_MAX_HEIGHT ||
        parentRect.width < PILL_MIN_WIDTH
      ) {
        return;
      }

      if (minCornerRadius(parentStyle) < parentRect.height / 2 - PILL_RADIUS_SLACK) {
        return;
      }

      const parentInner = innerContentBox(parentRect, parentStyle);
      const sides: ('start' | 'end')[] = ['start', 'end'];

      for (const side of sides) {
        const circle = findEdgeCircle(parent, side, 0);

        if (!circle || !isInsideParent(circle.rect, parentInner)) {
          continue;
        }

        const gapVertical =
          (circle.rect.top - parentInner.top + (parentInner.bottom - circle.rect.bottom)) / 2;
        const gapEdge =
          side === 'start'
            ? circle.rect.left - parentInner.left
            : parentInner.right - circle.rect.right;
        const delta = Math.abs(gapEdge - gapVertical);

        if (delta > PILL_ASYMMETRY_TOLERANCE) {
          findings.push({
            kind: 'pill-end-asymmetry',
            severity: 'high',
            parent: describeEl(parent),
            child: describeEl(circle.el),
            corner: side,
            detail: `Rand=${gapEdge.toFixed(1)}px vs. Vertikal=${gapVertical.toFixed(1)}px`,
            deltaPx: delta,
          });
        }
      }
    };

    const findRoundedSurfaceAncestor = (child: Element, childRect: DOMRect) => {
      let current = child.parentElement;

      while (current && current !== document.body && rootEl.contains(current)) {
        if (current.hasAttribute('data-concentric-ignore')) {
          return null;
        }

        const style = window.getComputedStyle(current);
        const rect = current.getBoundingClientRect();

        if (
          isVisibleElement(style, rect) &&
          hasOwnSurface(current, style) &&
          rect.width >= BOX_MIN_SIZE &&
          rect.height >= BOX_MIN_SIZE
        ) {
          const maxBaseR = toBaseRadius(maxCornerRadius(style), style);
          const isPill = minCornerRadius(style) >= rect.height / 2 - BOX_NON_PILL_SLACK;
          const inner = innerContentBox(rect, style);

          if (maxBaseR >= BOX_MIN_PARENT_RADIUS && !isPill && isInsideParent(childRect, inner)) {
            return { el: current, rect, style, inner };
          }
        }

        if (current === rootEl) {
          break;
        }

        current = current.parentElement;
      }

      return null;
    };

    const hasSiblingBetween = (
      child: Element,
      childRect: DOMRect,
      parent: Element,
      edge: 'left' | 'right' | 'top' | 'bottom'
    ): boolean => {
      let node: Element | null = child;

      while (node && node !== parent) {
        const holder = node.parentElement;

        if (!holder) {
          break;
        }

        for (const sibling of Array.from(holder.children)) {
          if (sibling === node) {
            continue;
          }

          const sibStyle = window.getComputedStyle(sibling);

          if (sibStyle.position === 'absolute' || sibStyle.position === 'fixed') {
            continue;
          }

          const sibRect = sibling.getBoundingClientRect();

          if (!isVisibleElement(sibStyle, sibRect)) {
            continue;
          }

          if (edge === 'top' && sibRect.bottom <= childRect.top + SIBLING_BLOCK_TOLERANCE) {
            return true;
          }

          if (edge === 'bottom' && sibRect.top >= childRect.bottom - SIBLING_BLOCK_TOLERANCE) {
            return true;
          }

          if (edge === 'left' && sibRect.right <= childRect.left + SIBLING_BLOCK_TOLERANCE) {
            return true;
          }

          if (edge === 'right' && sibRect.left >= childRect.right - SIBLING_BLOCK_TOLERANCE) {
            return true;
          }
        }

        node = holder;
      }

      return false;
    };

    const isOverflowClipping = (overflow: string): boolean => {
      return (
        overflow === 'hidden' || overflow === 'auto' || overflow === 'scroll' || overflow === 'clip'
      );
    };

    const isClippedByScrollAncestor = (
      child: Element,
      childRect: DOMRect,
      parent: Element,
      edge: 'left' | 'right' | 'top' | 'bottom'
    ): boolean => {
      let holder = child.parentElement;

      while (holder && holder !== parent) {
        const style = window.getComputedStyle(holder);
        const clipsY = isOverflowClipping(style.overflowY);
        const clipsX = isOverflowClipping(style.overflowX);

        if (!clipsY && !clipsX) {
          holder = holder.parentElement;
          continue;
        }

        const clipRect = holder.getBoundingClientRect();

        if (edge === 'top' && clipsY && childRect.top < clipRect.top - CONTAINMENT_TOLERANCE) {
          return true;
        }

        if (
          edge === 'bottom' &&
          clipsY &&
          childRect.bottom > clipRect.bottom + CONTAINMENT_TOLERANCE
        ) {
          return true;
        }

        if (edge === 'left' && clipsX && childRect.left < clipRect.left - CONTAINMENT_TOLERANCE) {
          return true;
        }

        if (
          edge === 'right' &&
          clipsX &&
          childRect.right > clipRect.right + CONTAINMENT_TOLERANCE
        ) {
          return true;
        }

        holder = holder.parentElement;
      }

      return false;
    };

    const checkBoxCorners = (
      child: Element,
      childRect: DOMRect,
      childStyle: CSSStyleDeclaration,
      findings: ConcentricFinding[]
    ): void => {
      if (childRect.width < BOX_MIN_SIZE || childRect.height < BOX_MIN_SIZE) {
        return;
      }

      const childMinComputed = minCornerRadius(childStyle);

      if (childMinComputed >= childRect.height / 2 - BOX_NON_PILL_SLACK) {
        return;
      }

      const ancestor = findRoundedSurfaceAncestor(child, childRect);

      if (!ancestor) {
        return;
      }

      const { el: parent, style: parentStyle, inner } = ancestor;
      const gapLeft = childRect.left - inner.left;
      const gapRight = inner.right - childRect.right;
      const gapTop = childRect.top - inner.top;
      const gapBottom = inner.bottom - childRect.bottom;

      const corners = [
        {
          name: 'top-left',
          xEdge: 'left' as const,
          yEdge: 'top' as const,
          gapX: gapLeft,
          gapY: gapTop,
          borderX: inner.borderLeft,
          borderY: inner.borderTop,
          parentR: toBaseRadius(parsePx(parentStyle.borderTopLeftRadius), parentStyle),
          childR: toBaseRadius(parsePx(childStyle.borderTopLeftRadius), childStyle),
          childSquircle: isSquircleActive(childStyle, parsePx(childStyle.borderTopLeftRadius)),
        },
        {
          name: 'top-right',
          xEdge: 'right' as const,
          yEdge: 'top' as const,
          gapX: gapRight,
          gapY: gapTop,
          borderX: inner.borderRight,
          borderY: inner.borderTop,
          parentR: toBaseRadius(parsePx(parentStyle.borderTopRightRadius), parentStyle),
          childR: toBaseRadius(parsePx(childStyle.borderTopRightRadius), childStyle),
          childSquircle: isSquircleActive(childStyle, parsePx(childStyle.borderTopRightRadius)),
        },
        {
          name: 'bottom-right',
          xEdge: 'right' as const,
          yEdge: 'bottom' as const,
          gapX: gapRight,
          gapY: gapBottom,
          borderX: inner.borderRight,
          borderY: inner.borderBottom,
          parentR: toBaseRadius(parsePx(parentStyle.borderBottomRightRadius), parentStyle),
          childR: toBaseRadius(parsePx(childStyle.borderBottomRightRadius), childStyle),
          childSquircle: isSquircleActive(childStyle, parsePx(childStyle.borderBottomRightRadius)),
        },
        {
          name: 'bottom-left',
          xEdge: 'left' as const,
          yEdge: 'bottom' as const,
          gapX: gapLeft,
          gapY: gapBottom,
          borderX: inner.borderLeft,
          borderY: inner.borderBottom,
          parentR: toBaseRadius(parsePx(parentStyle.borderBottomLeftRadius), parentStyle),
          childR: toBaseRadius(parsePx(childStyle.borderBottomLeftRadius), childStyle),
          childSquircle: isSquircleActive(childStyle, parsePx(childStyle.borderBottomLeftRadius)),
        },
      ];

      for (const corner of corners) {
        const isInCorner =
          corner.gapX >= CORNER_MIN_GAP &&
          corner.gapX <= CORNER_MAX_GAP &&
          corner.gapY >= CORNER_MIN_GAP &&
          corner.gapY <= CORNER_MAX_GAP;

        if (
          !isInCorner ||
          corner.parentR < BOX_MIN_PARENT_RADIUS ||
          corner.childR < BOX_MIN_CHILD_RADIUS
        ) {
          continue;
        }

        if (
          hasSiblingBetween(child, childRect, parent, corner.xEdge) ||
          hasSiblingBetween(child, childRect, parent, corner.yEdge) ||
          isClippedByScrollAncestor(child, childRect, parent, corner.xEdge) ||
          isClippedByScrollAncestor(child, childRect, parent, corner.yEdge)
        ) {
          continue;
        }

        const parentLabel = describeEl(parent);
        const childLabel = describeEl(child);

        if (corner.childR > corner.parentR + RADIUS_INVERSION_TOLERANCE) {
          findings.push({
            kind: 'box-radius-inversion',
            severity: 'high',
            parent: parentLabel,
            child: childLabel,
            corner: corner.name,
            detail: `Basis-R child=${corner.childR.toFixed(1)}px > parent=${corner.parentR.toFixed(1)}px`,
            deltaPx: corner.childR - corner.parentR,
          });
        } else {
          const avgOffset = (corner.gapX + corner.borderX + (corner.gapY + corner.borderY)) / 2;
          const minBaseR = corner.childSquircle ? MIN_BASE_RADIUS_SQUIRCLE : MIN_BASE_RADIUS_ROUND;
          const expectedR = Math.max(corner.parentR - avgOffset, minBaseR);
          const mismatchDelta = Math.abs(corner.childR - expectedR);

          if (mismatchDelta > RADIUS_MISMATCH_TOLERANCE) {
            findings.push({
              kind: 'box-radius-mismatch',
              severity: 'medium',
              parent: parentLabel,
              child: childLabel,
              corner: corner.name,
              detail:
                `Basis-R Ist=${corner.childR.toFixed(1)}px vs. Soll=${expectedR.toFixed(1)}px ` +
                `(Parent=${corner.parentR.toFixed(1)}px, Inset≈${avgOffset.toFixed(1)}px)`,
              deltaPx: mismatchDelta,
            });
          }
        }

        const insetDelta = Math.abs(corner.gapX - corner.gapY);

        if (
          childRect.width >= BOX_ASYMMETRY_MIN_SIZE &&
          childRect.height >= BOX_ASYMMETRY_MIN_SIZE &&
          Math.min(corner.gapX, corner.gapY) <= CORNER_ASYMMETRY_MAX_MIN_GAP &&
          insetDelta > CORNER_ASYMMETRY_TOLERANCE
        ) {
          findings.push({
            kind: 'box-corner-asymmetry',
            severity: 'low',
            parent: parentLabel,
            child: childLabel,
            corner: corner.name,
            detail: `gapX=${corner.gapX.toFixed(1)}px vs. gapY=${corner.gapY.toFixed(1)}px`,
            deltaPx: insetDelta,
          });
        }
      }
    };

    const findings: ConcentricFinding[] = [];
    const candidates = [rootEl, ...Array.from(rootEl.querySelectorAll('*'))];

    for (const el of candidates) {
      if (isSkipped(el)) {
        continue;
      }

      const style = window.getComputedStyle(el);
      const rect = el.getBoundingClientRect();

      if (!isVisibleElement(style, rect) || !hasOwnSurface(el, style)) {
        continue;
      }

      checkPillEndSymmetry(el, rect, style, findings);

      if (el !== rootEl && style.position !== 'absolute' && style.position !== 'fixed') {
        checkBoxCorners(el, rect, style, findings);
      }
    }

    return findings;
  }, options.rootSelector ?? null);
}

/**
 * Aggregiert und dedupliziert Audit-Treffer über alle Views/Dialoge und baut
 * sowohl eine kompakte Terminal-Zusammenfassung als auch einen Markdown-Report.
 */
export function buildConcentricAuditReport(
  results: ConcentricAuditTargetResult[]
): ConcentricAuditReport {
  const map = new Map<string, AggregatedConcentricFinding>();
  const errors: string[] = [];
  let totalRaw = 0;

  for (const res of results) {
    const targetLabel = `${res.target} (${res.viewport})`;

    if (res.error) {
      errors.push(`${targetLabel}: ${res.error}`);
    }

    for (const finding of res.findings) {
      totalRaw++;
      const key = `${finding.kind}|${finding.parent}|${finding.child}|${finding.corner}`;
      const existing = map.get(key);

      if (existing) {
        existing.count++;
        existing.maxDeltaPx = Math.max(existing.maxDeltaPx, finding.deltaPx);

        if (!existing.occurrences.includes(targetLabel)) {
          existing.occurrences.push(targetLabel);
        }
      } else {
        map.set(key, {
          key,
          kind: finding.kind,
          severity: finding.severity,
          parent: finding.parent,
          child: finding.child,
          corner: finding.corner,
          sampleDetail: finding.detail,
          maxDeltaPx: finding.deltaPx,
          count: 1,
          occurrences: [targetLabel],
        });
      }
    }
  }

  const aggregated = Array.from(map.values()).sort((a, b) => {
    const sevDiff = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];

    if (sevDiff !== 0) {
      return sevDiff;
    }

    const deltaDiff = b.maxDeltaPx - a.maxDeltaPx;

    if (Math.abs(deltaDiff) > 0.1) {
      return deltaDiff;
    }

    return b.count - a.count;
  });

  const highCount = aggregated.filter((f) => f.severity === 'high').length;
  const mediumCount = aggregated.filter((f) => f.severity === 'medium').length;
  const lowCount = aggregated.filter((f) => f.severity === 'low').length;

  const lines: string[] = [
    '# Konzentrischer Ecken- & Abstands-Audit (Views, Dialoge & Menüs)',
    '',
    `- **Geprüfte Targets:** ${results.length} (${errors.length} Öffnungs-/Ladehinweise)`,
    `- **Eindeutige Befunde:** ${aggregated.length} (Roh-Treffer gesamt: ${totalRaw})`,
    `  - **HIGH** (Pill-End-Asymmetrie / Radius-Inversion): ${highCount}`,
    `  - **MEDIUM** (Basis-Radius weicht von \`R_outer - inset\` ab): ${mediumCount}`,
    `  - **LOW** (Asymmetrischer Box-Eck-Inset \`gapX ≠ gapY\`): ${lowCount}`,
    '',
  ];

  if (errors.length > 0) {
    lines.push('## Hinweise / Nicht geöffnete Targets', '');

    for (const err of errors) {
      lines.push(`- ${err}`);
    }

    lines.push('');
  }

  if (aggregated.length === 0) {
    lines.push('Keine Verstöße gefunden.');
  } else {
    lines.push(
      '## Befunde (dedupliziert & nach Schweregrad sortiert)',
      '',
      '| Schweregrad | Typ | Parent | Child | Ecke | Messung | Vorkommen |',
      '| :--- | :--- | :--- | :--- | :--- | :--- | :--- |'
    );

    for (const item of aggregated) {
      const preview = item.occurrences.slice(0, MAX_OCCURRENCE_PREVIEW).join(', ');
      const extra =
        item.occurrences.length > MAX_OCCURRENCE_PREVIEW
          ? ` (+${item.occurrences.length - MAX_OCCURRENCE_PREVIEW} weitere)`
          : '';
      lines.push(
        `| ${SEVERITY_LABELS[item.severity]} | \`${item.kind}\` | \`${item.parent}\` | \`${item.child}\` | \`${item.corner}\` | ${item.sampleDetail} | ${item.count}× (${preview}${extra}) |`
      );
    }

    lines.push('');
  }

  const summaryLines = [
    `[Concentric Audit] Targets: ${results.length} | Unique: ${aggregated.length} (HIGH: ${highCount}, MEDIUM: ${mediumCount}, LOW: ${lowCount}) | Raw: ${totalRaw} | Errors: ${errors.length}`,
  ];

  for (const item of aggregated.slice(0, 15)) {
    summaryLines.push(
      `  - [${SEVERITY_LABELS[item.severity]}] ${item.kind}: ${item.parent} -> ${item.child} (${item.corner}) | ${item.sampleDetail} | ${item.count}x`
    );
  }

  return {
    summaryText: summaryLines.join('\n'),
    markdown: lines.join('\n'),
    totalUnique: aggregated.length,
    totalRaw,
    highCount,
    mediumCount,
    lowCount,
    errors,
  };
}
