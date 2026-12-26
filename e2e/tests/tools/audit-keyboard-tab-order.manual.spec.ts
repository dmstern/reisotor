import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { forceFontDisplayBlock, waitForAppReady } from '../helpers/fonts.js';
import { mockOsmTiles, mockWeatherAndRegionInfo } from '../helpers/externalMocks.js';
import { setCalendarDrawerOpen } from '../helpers/layout.js';
import {
  buildKeyboardAuditReport,
  collectKeyboardAuditFindings,
  type KeyboardAuditTargetResult,
} from '../helpers/keyboardAudit.js';

const VIEWPORTS: { name: 'desktop' | 'mobile'; width: number; height: number }[] = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'mobile', width: 390, height: 844 },
];

const AUDIT_FILTER_TOKENS = (process.env.AUDIT_FILTER ?? '')
  .split(',')
  .map((token) => token.trim().toLowerCase())
  .filter(Boolean);

function shouldIncludeSlug(slug: string): boolean {
  if (AUDIT_FILTER_TOKENS.length === 0) {
    return true;
  }

  const lower = slug.toLowerCase();
  return AUDIT_FILTER_TOKENS.some((token) => lower.includes(token));
}

const VIEWS: { slug: string; path: string }[] = [
  { slug: 'dashboard', path: '/' },
  { slug: 'trips', path: '/trips' },
  { slug: 'packing', path: '/listen?tab=packing' },
  { slug: 'todo', path: '/listen?tab=todo' },
  { slug: 'shopping', path: '/listen?tab=shopping' },
  { slug: 'spots', path: '/excursions?group=category' },
  { slug: 'tour', path: '/excursions?group=tours#excursion-3' },
  { slug: 'tracks', path: '/excursions?group=tracks' },
  { slug: 'calendar', path: '/calendar' },
  { slug: 'budget', path: '/budget' },
  { slug: 'notes', path: '/notes' },
  { slug: 'diary', path: '/diary' },
  { slug: 'trash', path: '/trip/1/trash' },
  { slug: 'settings-account', path: '/settings?tab=account' },
  { slug: 'settings-users', path: '/settings?tab=users' },
  { slug: 'settings-app', path: '/settings?tab=app' },
  { slug: 'settings-trip', path: '/settings?tab=trip' },
  { slug: 'settings-notifications', path: '/settings?tab=notifications' },
  { slug: 'settings-about', path: '/settings?tab=about' },
];

const allResults: KeyboardAuditTargetResult[] = [];

async function setupAuditMocks(page: Page): Promise<void> {
  page.setDefaultTimeout(10_000);
  await mockOsmTiles(page);
  await mockWeatherAndRegionInfo(page);
}

async function prepareCalendarDrawer(
  page: Page,
  slug: string,
  vpName: 'desktop' | 'mobile'
): Promise<void> {
  if (vpName !== 'desktop') {
    return;
  }

  await setCalendarDrawerOpen(page, slug === 'calendar');
}

test.describe('Keyboard Tab-Order & Reachability Diagnostic Audit', () => {
  test.afterAll(() => {
    const report = buildKeyboardAuditReport(allResults);
    const outPath = path.join(process.cwd(), '.tmp', 'keyboard-audit-report.md');
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, report.markdown, 'utf-8');

    console.log('\n' + '='.repeat(80));
    console.log(report.summaryText);
    console.log(`Report: file://${outPath}`);
    console.log('='.repeat(80) + '\n');

    if (process.env.KEYBOARD_STRICT === '1') {
      expect(report.highCount, `HIGH-Verstöße gefunden:\n${report.summaryText}`).toBe(0);
    }
  });

  if (shouldIncludeSlug('login')) {
    test('Keyboard audit: login', async ({ browser }) => {
      const context = await browser.newContext({ storageState: undefined });
      const page = await context.newPage();
      await setupAuditMocks(page);

      for (const vp of VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await forceFontDisplayBlock(page);
        await page.goto('/login');
        await page.locator('.login-page').waitFor({ state: 'visible', timeout: 10000 });
        await page.waitForTimeout(150);
        const { tabCount, findings } = await collectKeyboardAuditFindings(page);
        allResults.push({ target: 'login', viewport: vp.name, tabCount, findings });
      }

      await context.close();
    });
  }

  for (const view of VIEWS) {
    if (!shouldIncludeSlug(view.slug)) {
      continue;
    }

    test(`Keyboard audit: ${view.slug}`, async ({ page }) => {
      test.setTimeout(60000);
      await setupAuditMocks(page);

      for (const vp of VIEWPORTS) {
        try {
          await page.setViewportSize({ width: vp.width, height: vp.height });
          await forceFontDisplayBlock(page);
          await page.goto(view.path);
          await waitForAppReady(page);
          await page
            .locator(
              'main.app-main .page, main.app-main .listen-view, main.app-main .calendar-drawer-content'
            )
            .first()
            .waitFor({ state: 'visible', timeout: 15_000 });
          await page
            .locator('main.app-main .view-loading, main.app-main .loading-state')
            .waitFor({ state: 'detached', timeout: 15_000 })
            .catch(() => {});
          await prepareCalendarDrawer(page, view.slug, vp.name);
          await page.waitForTimeout(150);

          const { tabCount, findings } = await collectKeyboardAuditFindings(page);
          allResults.push({ target: view.slug, viewport: vp.name, tabCount, findings });
        } catch (err) {
          allResults.push({
            target: view.slug,
            viewport: vp.name,
            tabCount: 0,
            findings: [],
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    });
  }
});
