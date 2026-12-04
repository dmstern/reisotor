import { expect, type Locator, type Page } from '@playwright/test';

/** Repräsentative Viewports für die Layout-Overlap-Suite (siehe layout-overlap.spec.ts):
 *  - mobile: fixierte NavBar + Bottom-Sheet-Schubladen (ExcursionsView.vue).
 *  - narrowDesktop: > 1024px (useIsDesktop.ts-Schwelle, Drawer.vue mountet) — deckt den
 *    Desktop-Modus mit geöffneter Kalender-Schublade ab.
 *  - desktop: komfortable Breite, beide Schubladen offen ohne Platznot. */
export const VIEWPORTS = {
  narrowMobile: { width: 320, height: 568 },
  mobile: { width: 390, height: 844 },
  narrowDesktop: { width: 1080, height: 900 },
  desktop: { width: 1280, height: 800 },
} as const;

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** Wrapped boundingBox() mit aussagekräftigem Fehler statt eines stillen `null`, falls das Element
 *  nicht im DOM oder nicht sichtbar ist (z. B. falscher Selektor, Element noch hinter einer
 *  Transition). */
export async function boxOf(locator: Locator): Promise<Box> {
  const box = await locator.boundingBox();

  if (!box) {
    throw new Error(`boxOf: Element nicht sichtbar/nicht im DOM (Selector: ${locator})`);
  }

  return {
    ...box,
    top: box.y,
    left: box.x,
    right: box.x + box.width,
    bottom: box.y + box.height,
  };
}

/** Kein Element darf über den sichtbaren Viewport hinausragen (Button/Karte "fließt raus"). */
export async function expectWithinViewport(page: Page, locator: Locator): Promise<void> {
  const box = await boxOf(locator);
  const viewport = page.viewportSize();
  expect(viewport, 'page.viewportSize() ist null').not.toBeNull();

  if (!viewport) {
    return;
  }

  expect(box.left, 'Element ragt links aus dem Viewport').toBeGreaterThanOrEqual(-0.5);
  expect(box.top, 'Element ragt oben aus dem Viewport').toBeGreaterThanOrEqual(-0.5);
  expect(box.right, 'Element ragt rechts aus dem Viewport').toBeLessThanOrEqual(
    viewport.width + 0.5
  );
  expect(box.bottom, 'Element ragt unten aus dem Viewport').toBeLessThanOrEqual(
    viewport.height + 0.5
  );
}

/** Das Kind-Element muss vollständig innerhalb der Box des Eltern-/Container-Elements liegen (z. B.
 *  ein Button darf nicht aus seiner Card herausragen). Kleine Toleranz für Subpixel-Rundung. */
export async function expectWithinBox(child: Locator, parent: Locator): Promise<void> {
  const childBox = await boxOf(child);
  const parentBox = await boxOf(parent);
  const tolerance = 1;
  expect(childBox.left, 'Element ragt links aus dem Container').toBeGreaterThanOrEqual(
    parentBox.left - tolerance
  );
  expect(childBox.top, 'Element ragt oben aus dem Container').toBeGreaterThanOrEqual(
    parentBox.top - tolerance
  );
  expect(childBox.right, 'Element ragt rechts aus dem Container').toBeLessThanOrEqual(
    parentBox.right + tolerance
  );
  expect(childBox.bottom, 'Element ragt unten aus dem Container').toBeLessThanOrEqual(
    parentBox.bottom + tolerance
  );
}

// Mittelpunkte der vier Kanten statt der Ecken: exakte Ecken-Testpunkte fallen bei abgerundeten
// Ecken (border-radius, in dieser App praktisch überall verwendet) leicht in den weggeschnittenen
// Ecken-Bereich der tatsächlichen Form – dort trifft elementFromPoint() dann fälschlich das
// dahinterliegende Element (z. B. ein Backdrop), obwohl das Zielelement selbst gar nicht verdeckt
// ist. Kanten-Mittelpunkte sind von border-radius nie betroffen, unabhängig vom Radius.
// Nur den sichtbaren Anteil der Box im Viewport sampeln: elementFromPoint() liefert sonst "null"
// für Koordinaten außerhalb des Viewports (z. B. schmale Mobile-Viewports + leicht überstehende
// Status-Pills), was zu falschen Fehlschlägen führt — siehe layout-overlap.spec.ts, Kommentar bei
// statusChip.scrollIntoViewIfNeeded().
function samplePoints(
  box: Box,
  viewport: { width: number; height: number }
): { x: number; y: number }[] {
  const left = Math.max(box.left, 0);
  const top = Math.max(box.top, 0);
  const right = Math.min(box.right, viewport.width);
  const bottom = Math.min(box.bottom, viewport.height);
  const visible: Box = {
    x: left,
    y: top,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top),
    left,
    top,
    right,
    bottom,
  };

  if (visible.width < 1 || visible.height < 1) {
    throw new Error('target-Element hat keinen sichtbaren Anteil im Viewport');
  }

  const inset = Math.min(2, visible.width / 4, visible.height / 4);
  const midX = visible.left + visible.width / 2;
  const midY = visible.top + visible.height / 2;
  return [
    { x: midX, y: midY },
    { x: midX, y: visible.top + inset },
    { x: midX, y: visible.bottom - inset },
    { x: visible.left + inset, y: midY },
    { x: visible.right - inset, y: midY },
  ];
}

/** Prüft per `document.elementFromPoint()` (statt reiner Rechteck-Überlappung), ob `target`
 *  tatsächlich sichtbar obenauf gerendert wird, statt von `blocker` (z. B. Schublade, NavBar,
 *  Dialog) optisch verdeckt zu sein — reine Boxen-Überlappung allein kann das nicht unterscheiden,
 *  da sie nichts über z-index/Render-Reihenfolge aussagt. Testet Mittelpunkt + vier (leicht nach
 *  innen versetzte) Ecken von `target`. */
export async function expectNotCoveredBy(
  page: Page,
  target: Locator,
  blocker: Locator
): Promise<void> {
  const targetHandle = await target.elementHandle();
  const blockerHandle = await blocker.elementHandle();
  expect(targetHandle, 'target-Element nicht auffindbar').not.toBeNull();

  if (!targetHandle) {
    return;
  }

  const box = await boxOf(target);
  const viewport = page.viewportSize();
  expect(viewport, 'page.viewportSize() ist null').not.toBeNull();

  if (!viewport) {
    return;
  }

  for (const point of samplePoints(box, viewport)) {
    const result = await page.evaluate(
      ([el, blockerEl, x, y]) => {
        const hit = document.elementFromPoint(x, y);
        const visible = !!hit && (hit === el || el.contains(hit) || hit.contains(el));
        const coveredByBlocker =
          !!hit && !!blockerEl && (hit === blockerEl || blockerEl.contains(hit));
        return {
          visible,
          coveredByBlocker,
          hitTag: hit
            ? hit.tagName + (hit.className ? `.${String(hit.className).split(' ').join('.')}` : '')
            : null,
        };
      },
      [targetHandle, blockerHandle, point.x, point.y] as const
    );
    expect(
      result.visible,
      `Punkt (${point.x}, ${point.y}) auf dem Ziel-Element trifft stattdessen "${result.hitTag}"` +
        (result.coveredByBlocker ? ' (verdeckt durch das als blocker übergebene Element)' : '')
    ).toBe(true);
  }
}

/** Rein geometrische Nicht-Überlappungs-Prüfung zweier Boxen, ohne Deckungs-Semantik — für Fälle, in
 *  denen zwei Elemente schlicht nebeneinander erwartet werden (z. B. zwei Buttons, die sich nicht
 *  überlappen sollen). Für "liegt A sichtbar über/unter B" stattdessen expectNotCoveredBy nutzen. */
export async function expectNoOverlap(a: Locator, b: Locator): Promise<void> {
  const boxA = await boxOf(a);
  const boxB = await boxOf(b);
  const overlaps =
    boxA.left < boxB.right &&
    boxA.right > boxB.left &&
    boxA.top < boxB.bottom &&
    boxA.bottom > boxB.top;
  expect(overlaps, 'Zwei Elemente überlappen sich geometrisch, obwohl sie das nicht sollten').toBe(
    false
  );
}

/** Prüft, ob das Layout die Breite des Viewports überschreitet (unerwünschter horizontaler Scrollbalken).
 *  Besonders kritisch auf mobilen Viewports (320px/390px), um Layout-Breaks und ungewolltes horizontales
 *  Ausbrechen sofort abzufangen. */
export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => {
    const doc = document.documentElement;
    const body = document.body;
    const scrollWidth = Math.max(doc.scrollWidth, body ? body.scrollWidth : 0);
    const clientWidth = doc.clientWidth;
    const hasOverflow = scrollWidth > clientWidth + 1; // 1px Toleranz für Subpixel-Rundung

    const culprits: string[] = [];

    if (hasOverflow) {
      const isClippedByAncestor = (el: Element): boolean => {
        let parent = el.parentElement;

        while (parent && parent !== doc && parent !== body) {
          const style = window.getComputedStyle(parent);
          const ox = style.overflowX;

          if (ox === 'hidden' || ox === 'auto' || ox === 'scroll' || ox === 'clip') {
            const pr = parent.getBoundingClientRect();

            if (pr.right <= clientWidth + 1.5) {
              return true;
            }
          }

          parent = parent.parentElement;
        }

        return false;
      };

      const candidates: Array<{ el: Element; right: number; width: number }> = [];

      for (const el of Array.from(document.querySelectorAll('*'))) {
        if (el === doc || el === body) {
          continue;
        }

        const r = el.getBoundingClientRect();

        if (
          r.right > clientWidth + 1.5 &&
          r.width > 0 &&
          r.height > 0 &&
          !isClippedByAncestor(el)
        ) {
          candidates.push({ el, right: r.right, width: r.width });
        }
      }

      // Bevorzuge das tiefste verursachende Element statt allgemeiner Eltern-Wrapper (.app-main, .page)
      const specific = candidates.filter(
        ({ el, right }) =>
          !Array.from(el.children).some(
            (child) => child.getBoundingClientRect().right >= right - 0.5
          )
      );
      const finalCandidates = (specific.length > 0 ? specific : candidates)
        .sort((a, b) => b.right - a.right)
        .slice(0, 5);

      for (const { el, right, width } of finalCandidates) {
        const id = el.id ? `#${el.id}` : '';
        const cls =
          typeof el.className === 'string' && el.className.trim()
            ? `.${el.className.trim().split(/\s+/).slice(0, 3).join('.')}`
            : '';
        culprits.push(
          `${el.tagName.toLowerCase()}${id}${cls} [right=${Math.round(right)}px, w=${Math.round(width)}px]`
        );
      }
    }

    return {
      scrollWidth,
      clientWidth,
      hasOverflow,
      culprits,
    };
  });
  expect(
    overflow.hasOverflow,
    `Horizontaler Overflow erkannt: scrollWidth (${overflow.scrollWidth}px) > clientWidth (${overflow.clientWidth}px)${
      overflow.culprits.length > 0
        ? ` — Verursachende Elemente: ${overflow.culprits.join(', ')}`
        : ''
    }`
  ).toBe(false);
}

/** Prüft, ob ein interaktives Element (Button, Chip, Icon-Button) die empfohlene Mindest-Touch-Target-
 *  Größe (Standard: 44x44px laut DESIGN.md und WCAG) einhält. */
export async function expectMinTouchTarget(locator: Locator, minSize = 44): Promise<void> {
  const box = await boxOf(locator);
  const tolerance = 0.5;
  expect(
    box.width,
    `Touch-Target-Breite (${box.width}px) ist kleiner als Mindestmaß ${minSize}px`
  ).toBeGreaterThanOrEqual(minSize - tolerance);
  expect(
    box.height,
    `Touch-Target-Höhe (${box.height}px) ist kleiner als Mindestmaß ${minSize}px`
  ).toBeGreaterThanOrEqual(minSize - tolerance);
}

/** Steuert den Zustand der Kalenderschublade (.drawer auf Desktop >=1024px) gezielt auf offen oder
 *  geschlossen, um Container-Queries (@container app-main) und Layout-Kollisionen bei reduzierter
 *  Inhaltsbreite (z. B. 1080px Viewport mit 360px Schublade = 720px Restbreite) zu testen. */
export async function setCalendarDrawerOpen(page: Page, open: boolean): Promise<void> {
  const drawer = page.locator('.drawer.left');

  if ((await drawer.count()) === 0) {
    return;
  } // Auf Mobile (<1024px) existiert keine Schublade

  const isOpen = await drawer.evaluate((el) => el.classList.contains('open'));

  if (isOpen !== open) {
    if (open) {
      // Wenn geschlossen: Klick auf den Tab zum Öffnen
      await page.locator('.drawer.left .drawer-tab').click();
    } else {
      // Wenn geöffnet: Klick auf den Schließen-Button im Header des Panels
      await page.locator('.drawer.left .close-drawer-btn').click();
    }

    await page.waitForTimeout(350); // Pause für die Einrast-Transition der Schublade
  }
}

/** Ermittelt die tatsächliche gerenderte Inhaltsbreite des .app-main Containers (Viewport abzüglich
 *  geöffneter Schubladen). Wichtig zur Validierung von @container app-main Abfragen. */
export async function getAppMainContentWidth(page: Page): Promise<number> {
  return await page.evaluate(() => {
    const el = document.querySelector('.app-main');
    return el ? el.getBoundingClientRect().width : window.innerWidth;
  });
}

/** Verstellt die Breite der Kalenderschublade auf Desktop stufenlos durch Ziehen des Anfassers.
 *  Erlaubt das Stresstesten extremer Breiten (z. B. Minimum 280px oder Maximum 500px+). */
export async function setCalendarDrawerWidth(page: Page, targetWidth: number): Promise<void> {
  await setCalendarDrawerOpen(page, true);
  const handle = page.locator('.drawer.left .resize-handle');

  if ((await handle.count()) === 0 || !(await handle.isVisible())) {
    return;
  }

  const box = await boxOf(handle);
  const deltaX = targetWidth - box.left;
  await page.mouse.move(box.left + box.width / 2, box.top + 100);
  await page.mouse.down();
  await page.mouse.move(box.left + deltaX, box.top + 100, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(150);
}

/** Verstellt die Breite der Spots-Spalte (.spots-col in ExcursionsView) auf Desktop stufenlos durch
 *  Ziehen des Spalten-Anfassers (.col-resize-handle). */
export async function setSpotsColumnWidth(page: Page, targetWidth: number): Promise<void> {
  const handle = page.locator('.col-resize-handle');

  if ((await handle.count()) === 0 || !(await handle.isVisible())) {
    return;
  }

  const box = await boxOf(handle);
  const deltaX = targetWidth - box.left;
  await page.mouse.move(box.left + box.width / 2, box.top + 100);
  await page.mouse.down();
  await page.mouse.move(box.left + deltaX, box.top + 100, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(150);
}

/** Prüft konservativ auf Verstöße gegen die konzentrische Ecken- & Abstands-Regel (DESIGN.md):
 *  A) Pill-End-Symmetrie: Runde Elemente am Anfang oder Ende einer Pille müssen denselben
 *     Abstand zur Außenkante wie im Mittel zur Ober-/Unterkante haben (|Δx - Δy| <= 3px).
 *  B) Radius-Monotonie in engen Box-Ecken: Eingebettete Boxen in Ecken dürfen keinen größeren
 *     Corner-Radius als ihr umschließender Container besitzen.
 *  Elemente mit `data-concentric-ignore` (oder innerhalb eines solchen Containers) werden übersprungen. */
export async function expectConcentricGeometry(page: Page): Promise<void> {
  const violations = await page.evaluate(() => {
    const PILL_MIN_HEIGHT = 14;
    const PILL_MAX_HEIGHT = 64;
    const PILL_MIN_WIDTH = 20;
    const CHILD_MIN_SIZE = 10;
    const BOX_MIN_SIZE = 20;
    const BOX_MIN_PARENT_RADIUS = 8;
    const BOX_MIN_CHILD_RADIUS = 4;
    const CORNER_MIN_GAP = 2;
    const CORNER_MAX_GAP = 16;
    const PILL_ASYMMETRY_TOLERANCE = 3;
    const RADIUS_MONOTONICITY_TOLERANCE = 1;
    const PILL_RADIUS_SLACK = 1;
    const BOX_NON_PILL_SLACK = 2;
    const ALPHA_ZERO_THRESHOLD = 0.01;
    const PERCENT_DIVISOR = 100;
    const CONTAINMENT_TOLERANCE = 0.5;
    const MAX_VIOLATIONS = 10;

    const describeEl = (el: Element): string => {
      const tag = el.tagName.toLowerCase();
      const cls =
        typeof el.className === 'string'
          ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 2).join('.')
          : '';

      return cls ? `${tag}.${cls}` : tag;
    };

    const parseRadiusPx = (value: string): number => {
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
        parseRadiusPx(style.borderTopWidth) > 0 && !isTransparentColor(style.borderTopColor);

      return hasBg || hasBorder;
    };

    const isVisibleElement = (el: Element, style: CSSStyleDeclaration, rect: DOMRect): boolean => {
      if (style.display === 'none' || style.visibility === 'hidden') {
        return false;
      }

      return rect.width > 0 && rect.height > 0;
    };

    const minCornerRadius = (style: CSSStyleDeclaration): number => {
      return Math.min(
        parseRadiusPx(style.borderTopLeftRadius),
        parseRadiusPx(style.borderTopRightRadius),
        parseRadiusPx(style.borderBottomRightRadius),
        parseRadiusPx(style.borderBottomLeftRadius)
      );
    };

    const innerContentBox = (rect: DOMRect, style: CSSStyleDeclaration) => {
      const bLeft = parseRadiusPx(style.borderLeftWidth);
      const bRight = parseRadiusPx(style.borderRightWidth);
      const bTop = parseRadiusPx(style.borderTopWidth);
      const bBottom = parseRadiusPx(style.borderBottomWidth);

      return {
        left: rect.left + bLeft,
        right: rect.right - bRight,
        top: rect.top + bTop,
        bottom: rect.bottom - bBottom,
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

    const checkPillEndSymmetry = (
      parent: Element,
      parentRect: DOMRect,
      parentStyle: CSSStyleDeclaration,
      found: string[]
    ): void => {
      if (
        parentRect.height < PILL_MIN_HEIGHT ||
        parentRect.height > PILL_MAX_HEIGHT ||
        parentRect.width < PILL_MIN_WIDTH
      ) {
        return;
      }

      const minRadius = minCornerRadius(parentStyle);

      if (minRadius < parentRect.height / 2 - PILL_RADIUS_SLACK) {
        return;
      }

      const flowChildren: { el: Element; rect: DOMRect; style: CSSStyleDeclaration }[] = [];

      for (const child of Array.from(parent.children)) {
        const childStyle = window.getComputedStyle(child);

        if (childStyle.position === 'absolute' || childStyle.position === 'fixed') {
          continue;
        }

        const childRect = child.getBoundingClientRect();

        if (!isVisibleElement(child, childStyle, childRect)) {
          continue;
        }

        flowChildren.push({ el: child, rect: childRect, style: childStyle });
      }

      if (flowChildren.length === 0) {
        return;
      }

      const parentInner = innerContentBox(parentRect, parentStyle);
      const firstChild = flowChildren[0];
      const lastChild = flowChildren[flowChildren.length - 1];
      const endpoints: {
        entry: { el: Element; rect: DOMRect; style: CSSStyleDeclaration };
        side: 'start' | 'end';
      }[] = [];

      if (
        !firstChild.el.hasAttribute('data-concentric-ignore') &&
        !hasTextBefore(parent, firstChild.el)
      ) {
        endpoints.push({ entry: firstChild, side: 'start' });
      }

      if (
        !lastChild.el.hasAttribute('data-concentric-ignore') &&
        !hasTextAfter(parent, lastChild.el)
      ) {
        endpoints.push({ entry: lastChild, side: 'end' });
      }

      for (const item of endpoints) {
        const { el: child, rect: childRect, style: childStyle } = item.entry;

        if (childRect.width < CHILD_MIN_SIZE || childRect.height < CHILD_MIN_SIZE) {
          continue;
        }

        if (!hasOwnSurface(child, childStyle) || !isInsideParent(childRect, parentInner)) {
          continue;
        }

        const childRadius = minCornerRadius(childStyle);

        if (childRadius < childRect.height / 2 - PILL_RADIUS_SLACK) {
          continue;
        }

        const gapTop = childRect.top - parentInner.top;
        const gapBottom = parentInner.bottom - childRect.bottom;
        const gapVertical = (gapTop + gapBottom) / 2;
        const gapEdge =
          item.side === 'start'
            ? childRect.left - parentInner.left
            : parentInner.right - childRect.right;

        if (Math.abs(gapEdge - gapVertical) > PILL_ASYMMETRY_TOLERANCE) {
          found.push(
            `Pill-End-Asymmetrie in ${describeEl(parent)} -> ${describeEl(child)} (${item.side}): ` +
              `Randabstand=${gapEdge.toFixed(1)}px vs. Vertikal=${gapVertical.toFixed(1)}px (DESIGN.md)`
          );
        }
      }
    };

    const findMatchingCornerViolation = (options: {
      parent: Element;
      parentRect: DOMRect;
      parentStyle: CSSStyleDeclaration;
      child: Element;
      childRect: DOMRect;
      childStyle: CSSStyleDeclaration;
      parentInner: { left: number; right: number; top: number; bottom: number };
    }): string | null => {
      const { parent, parentRect, parentStyle, child, childRect, childStyle, parentInner } =
        options;
      const gapLeft = childRect.left - parentInner.left;
      const gapRight = parentInner.right - childRect.right;
      const gapTop = childRect.top - parentInner.top;
      const gapBottom = parentInner.bottom - childRect.bottom;
      const parentPillCutoff = parentRect.height / 2 - BOX_NON_PILL_SLACK;
      const childPillCutoff = childRect.height / 2 - BOX_NON_PILL_SLACK;

      const corners = [
        {
          gapX: gapLeft,
          gapY: gapTop,
          parentRadius: parseRadiusPx(parentStyle.borderTopLeftRadius),
          childRadius: parseRadiusPx(childStyle.borderTopLeftRadius),
        },
        {
          gapX: gapRight,
          gapY: gapTop,
          parentRadius: parseRadiusPx(parentStyle.borderTopRightRadius),
          childRadius: parseRadiusPx(childStyle.borderTopRightRadius),
        },
        {
          gapX: gapRight,
          gapY: gapBottom,
          parentRadius: parseRadiusPx(parentStyle.borderBottomRightRadius),
          childRadius: parseRadiusPx(childStyle.borderBottomRightRadius),
        },
        {
          gapX: gapLeft,
          gapY: gapBottom,
          parentRadius: parseRadiusPx(parentStyle.borderBottomLeftRadius),
          childRadius: parseRadiusPx(childStyle.borderBottomLeftRadius),
        },
      ];

      for (const corner of corners) {
        const isInCorner =
          corner.gapX >= CORNER_MIN_GAP &&
          corner.gapX <= CORNER_MAX_GAP &&
          corner.gapY >= CORNER_MIN_GAP &&
          corner.gapY <= CORNER_MAX_GAP;

        if (!isInCorner) {
          continue;
        }

        const isParentCornerBox =
          corner.parentRadius >= BOX_MIN_PARENT_RADIUS && corner.parentRadius < parentPillCutoff;
        const isChildCornerBox =
          corner.childRadius >= BOX_MIN_CHILD_RADIUS && corner.childRadius < childPillCutoff;

        if (!isParentCornerBox || !isChildCornerBox) {
          continue;
        }

        if (corner.childRadius > corner.parentRadius + RADIUS_MONOTONICITY_TOLERANCE) {
          return (
            `Invertierter Eckradius in ${describeEl(parent)} (${corner.parentRadius.toFixed(1)}px) -> ` +
            `${describeEl(child)} (${corner.childRadius.toFixed(1)}px) (DESIGN.md)`
          );
        }
      }

      return null;
    };

    const checkBoxCornerMonotonicity = (
      parent: Element,
      parentRect: DOMRect,
      parentStyle: CSSStyleDeclaration,
      found: string[]
    ): void => {
      if (parentRect.width < BOX_MIN_SIZE || parentRect.height < BOX_MIN_SIZE) {
        return;
      }

      const parentInner = innerContentBox(parentRect, parentStyle);

      for (const child of Array.from(parent.children)) {
        if (child.hasAttribute('data-concentric-ignore')) {
          continue;
        }

        const childStyle = window.getComputedStyle(child);

        if (childStyle.position === 'absolute' || childStyle.position === 'fixed') {
          continue;
        }

        const childRect = child.getBoundingClientRect();

        if (
          !isVisibleElement(child, childStyle, childRect) ||
          childRect.width < BOX_MIN_SIZE ||
          childRect.height < BOX_MIN_SIZE
        ) {
          continue;
        }

        if (!hasOwnSurface(child, childStyle) || !isInsideParent(childRect, parentInner)) {
          continue;
        }

        const violation = findMatchingCornerViolation({
          parent,
          parentRect,
          parentStyle,
          child,
          childRect,
          childStyle,
          parentInner,
        });

        if (violation) {
          found.push(violation);
        }
      }
    };

    const collected: string[] = [];
    const allElements = Array.from(document.querySelectorAll('body *'));

    for (const parent of allElements) {
      if (collected.length >= MAX_VIOLATIONS) {
        break;
      }

      if (parent.closest('[data-concentric-ignore]')) {
        continue;
      }

      const parentStyle = window.getComputedStyle(parent);
      const parentRect = parent.getBoundingClientRect();

      if (!isVisibleElement(parent, parentStyle, parentRect)) {
        continue;
      }

      if (!hasOwnSurface(parent, parentStyle)) {
        continue;
      }

      checkPillEndSymmetry(parent, parentRect, parentStyle, collected);
      checkBoxCornerMonotonicity(parent, parentRect, parentStyle, collected);
    }

    return collected;
  });

  expect(
    violations,
    `Konzentrische Geometrie-Verstöße gefunden:\n${violations.join('\n')}`
  ).toEqual([]);
}
