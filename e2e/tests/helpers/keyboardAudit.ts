import type { Page } from '@playwright/test';

export type KeyboardFindingSeverity = 'HIGH' | 'MEDIUM' | 'INFO';

export type KeyboardFindingKind =
  'hidden-focus' | 'body-focus-loss' | 'visual-backjump' | 'unreachable-interactive';

export interface KeyboardAuditFinding {
  kind: KeyboardFindingKind;
  severity: KeyboardFindingSeverity;
  selector: string;
  label: string;
  detail: string;
}

export interface KeyboardAuditTargetResult {
  target: string;
  viewport: 'desktop' | 'mobile';
  tabCount: number;
  findings: KeyboardAuditFinding[];
  error?: string;
}

export interface CollectKeyboardAuditOptions {
  maxTabs?: number;
  rootSelector?: string;
}

interface ActiveElementSnapshot {
  isBody: boolean;
  selector: string;
  label: string;
  rect: { x: number; y: number; width: number; height: number };
  flowY: number;
  visible: boolean;
  containerKey: string;
  key: string;
}

interface UnreachableCandidate {
  selector: string;
  label: string;
  reason: string;
}

const BACKJUMP_THRESHOLD_PX = 150;
const COLUMN_SHIFT_TOLERANCE_PX = 4;
const ENVELOPE_TOLERANCE_PX = 4;
const ENVELOPE_HEIGHT_MULTIPLIER = 2;
const DEFAULT_MAX_TABS = 160;

async function readActiveElementSnapshot(page: Page): Promise<ActiveElementSnapshot> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;

    if (!el || el === document.body || el === document.documentElement) {
      return {
        isBody: true,
        selector: 'body',
        label: 'body',
        rect: { x: 0, y: 0, width: 0, height: 0 },
        flowY: 0,
        visible: true,
        containerKey: 'body',
        key: 'body',
      };
    }

    const rect = el.getBoundingClientRect();
    const style = window.getComputedStyle(el);
    const hasOpacity = Number.parseFloat(style.opacity || '1') > 0;
    const isNativeSelectOverlay =
      el.tagName === 'SELECT' &&
      style.position === 'absolute' &&
      !hasOpacity &&
      (() => {
        const parent = el.parentElement;

        if (!parent) {
          return false;
        }

        const parentRect = parent.getBoundingClientRect();
        const parentStyle = window.getComputedStyle(parent);

        return (
          parentStyle.display !== 'none' &&
          parentStyle.visibility !== 'hidden' &&
          Number.parseFloat(parentStyle.opacity || '1') > 0 &&
          parentRect.width > 0 &&
          parentRect.height > 0
        );
      })();
    const visible =
      style.display !== 'none' &&
      style.visibility !== 'hidden' &&
      (hasOpacity || isNativeSelectOverlay) &&
      rect.width > 0 &&
      rect.height > 0;

    let flowY = rect.top;
    let isFixed = false;
    let ancestor: HTMLElement | null = el;

    while (ancestor && ancestor !== document.documentElement) {
      const ancStyle = window.getComputedStyle(ancestor);

      if (ancStyle.position === 'fixed') {
        isFixed = true;
        break;
      }

      if (ancestor !== el) {
        const overflowY = ancStyle.overflowY;
        const isScrollable =
          (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') &&
          ancestor.scrollHeight > ancestor.clientHeight;

        if (isScrollable) {
          flowY += ancestor.scrollTop;
        }
      }

      ancestor = ancestor.parentElement;
    }

    if (!isFixed) {
      flowY += window.scrollY;
    }

    const tag = el.tagName.toLowerCase();
    const idPart = el.id ? `#${el.id}` : '';
    const classes =
      typeof el.className === 'string'
        ? el.className
            .trim()
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map((c) => `.${c}`)
            .join('')
        : '';
    const selector = `${tag}${idPart}${classes}`;

    const label =
      el.getAttribute('aria-label') ||
      el.getAttribute('title') ||
      (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40) ||
      selector;

    const container =
      el.closest('header, nav, .spots-col, .map-col, main, .drawer-panel, .modal') ?? document.body;
    const containerKey =
      container.tagName.toLowerCase() +
      (container.className && typeof container.className === 'string'
        ? '.' + container.className.trim().split(/\s+/)[0]
        : '');

    // Eindeutige Kennung im DOM für Zyklus-Erkennung
    const pathParts: string[] = [];
    let cur: HTMLElement | null = el;

    while (cur && cur !== document.body) {
      const parent = cur.parentElement;
      const idx = parent ? Array.prototype.indexOf.call(parent.children, cur) : 0;
      pathParts.unshift(`${cur.tagName.toLowerCase()}:${idx}`);
      cur = parent;
    }

    const key = pathParts.join('>');

    return {
      isBody: false,
      selector,
      label,
      rect: {
        x: Math.round(rect.left),
        y: Math.round(rect.top),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      },
      flowY: Math.round(flowY),
      visible,
      containerKey,
      key,
    };
  });
}

async function markFocusedElement(page: Page, index: number): Promise<void> {
  await page.evaluate((idx) => {
    const el = document.activeElement as HTMLElement | null;

    if (el && el !== document.body && el !== document.documentElement) {
      el.setAttribute('data-kb-audit-visited', String(idx));
    }
  }, index);
}

async function clearAuditMarkers(page: Page): Promise<void> {
  await page.evaluate(() => {
    document.querySelectorAll('[data-kb-audit-visited]').forEach((el) => {
      el.removeAttribute('data-kb-audit-visited');
    });
  });
}

async function findUnreachableInteractiveElements(
  page: Page,
  rootSelector?: string
): Promise<UnreachableCandidate[]> {
  return page.evaluate((rootSel) => {
    const root: Element | Document = rootSel
      ? (document.querySelector(rootSel) ?? document)
      : document;
    const candidates = new Set<HTMLElement>();

    root
      .querySelectorAll<HTMLElement>('button, a[href], [role="button"], input, select, textarea')
      .forEach((el) => candidates.add(el));

    // Sichtbare Elemente mit cursor: pointer (z. B. klickbare <div>/<li> ohne Tastatur-Support)
    root.querySelectorAll<HTMLElement>('div, li, span, article, section').forEach((el) => {
      const style = window.getComputedStyle(el);

      if (style.cursor === 'pointer') {
        candidates.add(el);
      }
    });

    const results: Array<{ selector: string; label: string; reason: string }> = [];

    for (const el of candidates) {
      if (el.hasAttribute('data-kb-audit-visited')) {
        continue;
      }

      // Wenn ein Kind oder Vorfahre per Tab erreicht wurde, zählt die Gruppe als bedienbar
      if (el.querySelector('[data-kb-audit-visited]')) {
        continue;
      }

      if (el.closest('[data-kb-audit-visited]')) {
        continue;
      }

      // Dekorative/inhaltliche Kinder innerhalb einer Card mit besuchtem Fokus-Element (z. B. SpotCard)
      // erben oft cursor:pointer vom Card-Root, sind aber über dessen Titel-Button bedienbar.
      const isSemanticInteractive = el.matches(
        'button, a[href], [role="button"], input, select, textarea'
      );
      const cardAncestor = el.closest('.card');

      if (!isSemanticInteractive && cardAncestor?.querySelector('[data-kb-audit-visited]')) {
        continue;
      }

      // Roving-Tabindex-Zellen im Kalender (-1) und ihre Kinder sind per Pfeiltasten erreichbar
      if (el.closest('.day[tabindex="-1"]')) {
        continue;
      }

      // WAI-ARIA Listbox-Optionen (z. B. Combobox) sind per Pfeiltasten + aria-activedescendant bedienbar
      if (el.closest('[role="listbox"]')) {
        continue;
      }

      // WAI-ARIA Roving-Tabindex-Elemente (RadioGroup / TabList) und deren Kindelemente
      // (die z. B. cursor:pointer erben) sind per Pfeiltasten bedienbar, sofern das
      // zugehörige Widget selbst mindestens einen besuchten Tab-Stopp besitzt.
      if (
        el.closest('[role="radio"][tabindex="-1"]') &&
        Boolean(el.closest('[role="radiogroup"]')?.querySelector('[data-kb-audit-visited]'))
      ) {
        continue;
      }

      if (
        el.closest('[role="tab"][tabindex="-1"]') &&
        Boolean(el.closest('[role="tablist"]')?.querySelector('[data-kb-audit-visited]'))
      ) {
        continue;
      }

      if (el.closest('[inert], [aria-hidden="true"]')) {
        continue;
      }

      if ((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') {
        continue;
      }

      const style = window.getComputedStyle(el);

      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
        continue;
      }

      const rect = el.getBoundingClientRect();

      if (rect.width < 4 || rect.height < 4) {
        continue;
      }

      const inViewport =
        rect.bottom > 0 &&
        rect.right > 0 &&
        rect.top < window.innerHeight &&
        rect.left < window.innerWidth;

      if (!inViewport) {
        continue;
      }

      const tag = el.tagName.toLowerCase();
      const classes =
        typeof el.className === 'string'
          ? el.className
              .trim()
              .split(/\s+/)
              .filter(Boolean)
              .slice(0, 2)
              .map((c) => `.${c}`)
              .join('')
          : '';
      const selector = `${tag}${el.id ? `#${el.id}` : ''}${classes}`;
      const label =
        el.getAttribute('aria-label') ||
        el.getAttribute('title') ||
        (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40) ||
        selector;

      const tabindexAttr = el.getAttribute('tabindex');
      let reason = 'per Tab nicht erreicht';

      if (tabindexAttr === '-1') {
        reason = 'tabindex="-1"';
      } else if (
        tag === 'div' ||
        tag === 'span' ||
        tag === 'li' ||
        tag === 'article' ||
        tag === 'section'
      ) {
        reason = 'cursor:pointer ohne Fokusziel';
      }

      results.push({ selector, label, reason });
    }

    return results.slice(0, 15);
  }, rootSelector);
}

async function isAcceptableVisualJump(
  page: Page,
  prevVisitIndex: number,
  currVisitIndex: number
): Promise<boolean> {
  return page.evaluate(
    ({ prevIdx, currIdx, columnTol, envelopeTol, minEnvelopeHeight }) => {
      const prevEl = document.querySelector<HTMLElement>(`[data-kb-audit-visited="${prevIdx}"]`);
      const currEl = document.querySelector<HTMLElement>(`[data-kb-audit-visited="${currIdx}"]`);

      if (!prevEl || !currEl) {
        return false;
      }

      const prevRect = prevEl.getBoundingClientRect();
      const currRect = currEl.getBoundingClientRect();

      if (
        currRect.height >= minEnvelopeHeight &&
        currRect.top <= prevRect.top + envelopeTol &&
        currRect.bottom >= prevRect.bottom - envelopeTol
      ) {
        return true;
      }

      const prevAncestors: HTMLElement[] = [];
      let node: HTMLElement | null = prevEl;

      while (node) {
        prevAncestors.push(node);
        node = node.parentElement;
      }

      let lca: HTMLElement | null = currEl.parentElement;

      while (lca && !prevAncestors.includes(lca)) {
        lca = lca.parentElement;
      }

      if (!lca) {
        return false;
      }

      let prevBranch: HTMLElement | null = prevEl;

      while (prevBranch && prevBranch.parentElement !== lca) {
        prevBranch = prevBranch.parentElement;
      }

      let currBranch: HTMLElement | null = currEl;

      while (currBranch && currBranch.parentElement !== lca) {
        currBranch = currBranch.parentElement;
      }

      if (!prevBranch || !currBranch || prevBranch === currBranch) {
        return false;
      }

      const prevBranchRect = prevBranch.getBoundingClientRect();
      const currBranchRect = currBranch.getBoundingClientRect();
      return currBranchRect.left >= prevBranchRect.right - columnTol;
    },
    {
      prevIdx: prevVisitIndex,
      currIdx: currVisitIndex,
      columnTol: COLUMN_SHIFT_TOLERANCE_PX,
      envelopeTol: ENVELOPE_TOLERANCE_PX,
      minEnvelopeHeight: BACKJUMP_THRESHOLD_PX * ENVELOPE_HEIGHT_MULTIPLIER,
    }
  );
}

export async function collectKeyboardAuditFindings(
  page: Page,
  options: CollectKeyboardAuditOptions = {}
): Promise<{ tabCount: number; findings: KeyboardAuditFinding[] }> {
  const maxTabs = options.maxTabs ?? DEFAULT_MAX_TABS;
  const findings: KeyboardAuditFinding[] = [];
  const seenKeys = new Set<string>();
  const prevByContainer = new Map<string, { flowY: number; visitIndex: number }>();
  let tabCount = 0;

  await clearAuditMarkers(page);
  // Sequential Focus Navigation Starting Point auf Dokument-Anfang zurücksetzen
  // (ein bloßes active.blur() behält den Startpunkt im Browser bei, z. B. nach Drawer-Schließen).
  await page.evaluate(() => {
    const hadTabIndex = document.body.hasAttribute('tabindex');
    const prevTabIndex = document.body.getAttribute('tabindex');
    document.body.setAttribute('tabindex', '-1');
    document.body.focus({ preventScroll: true });

    if (hadTabIndex && prevTabIndex !== null) {
      document.body.setAttribute('tabindex', prevTabIndex);
    } else {
      document.body.removeAttribute('tabindex');
    }
  });

  let pendingBodyLossAtTab: number | null = null;

  for (let i = 0; i < maxTabs; i++) {
    await page.keyboard.press('Tab');
    const snap = await readActiveElementSnapshot(page);

    if (snap.isBody) {
      if (i > 0 && pendingBodyLossAtTab === null) {
        pendingBodyLossAtTab = i + 1;
      }

      continue;
    }

    if (seenKeys.has(snap.key)) {
      pendingBodyLossAtTab = null;
      break;
    }

    if (pendingBodyLossAtTab !== null) {
      findings.push({
        kind: 'body-focus-loss',
        severity: 'MEDIUM',
        selector: 'body',
        label: 'document.body',
        detail: `Fokus fiel nach Tab #${pendingBodyLossAtTab} auf <body> zurück.`,
      });
      pendingBodyLossAtTab = null;
    }

    seenKeys.add(snap.key);
    tabCount++;
    await markFocusedElement(page, tabCount);

    if (!snap.visible) {
      findings.push({
        kind: 'hidden-focus',
        severity: 'HIGH',
        selector: snap.selector,
        label: snap.label,
        detail: `Unsichtbares Element fokussiert (${snap.rect.width}x${snap.rect.height}px).`,
      });
      continue;
    }

    const prev = prevByContainer.get(snap.containerKey);

    if (prev !== undefined && snap.flowY < prev.flowY - BACKJUMP_THRESHOLD_PX) {
      const acceptable = await isAcceptableVisualJump(page, prev.visitIndex, tabCount);

      if (!acceptable) {
        findings.push({
          kind: 'visual-backjump',
          severity: 'MEDIUM',
          selector: snap.selector,
          label: snap.label,
          detail: `Visueller Rücksprung in ${snap.containerKey}: flowY=${prev.flowY}px → flowY=${snap.flowY}px.`,
        });
      }
    }

    prevByContainer.set(snap.containerKey, { flowY: snap.flowY, visitIndex: tabCount });
  }

  const unreachable = await findUnreachableInteractiveElements(page, options.rootSelector);

  for (const item of unreachable) {
    findings.push({
      kind: 'unreachable-interactive',
      severity: 'HIGH',
      selector: item.selector,
      label: item.label,
      detail: `Sichtbares interaktives Element per Tab nicht erreicht (${item.reason}).`,
    });
  }

  await clearAuditMarkers(page);

  return { tabCount, findings };
}

export function buildKeyboardAuditReport(results: KeyboardAuditTargetResult[]): {
  markdown: string;
  summaryText: string;
  highCount: number;
  totalFindings: number;
} {
  let highCount = 0;
  let mediumCount = 0;
  const lines: string[] = [
    '# Keyboard & Tab-Order Audit Report',
    '',
    `Geprüfte Kombinationen: ${results.length}`,
    '',
  ];

  for (const res of results) {
    lines.push(`## ${res.target} (${res.viewport}) — ${res.tabCount} Tab-Stopps`);

    if (res.error) {
      lines.push(`- **ERROR:** ${res.error}`);
      lines.push('');
      continue;
    }

    if (res.findings.length === 0) {
      lines.push('- Keine Auffälligkeiten.');
      lines.push('');
      continue;
    }

    for (const f of res.findings) {
      if (f.severity === 'HIGH') {
        highCount++;
      } else if (f.severity === 'MEDIUM') {
        mediumCount++;
      }

      lines.push(
        `- **[${f.severity}]** \`${f.kind}\` · \`${f.selector}\` (${f.label}): ${f.detail}`
      );
    }

    lines.push('');
  }

  const totalFindings = highCount + mediumCount;
  const summaryText = `Keyboard-Audit: ${results.length} Targets | HIGH: ${highCount} | MEDIUM: ${mediumCount}`;

  return {
    markdown: lines.join('\n'),
    summaryText,
    highCount,
    totalFindings,
  };
}
