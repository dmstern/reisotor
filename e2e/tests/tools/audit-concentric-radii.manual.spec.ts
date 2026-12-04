import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { forceFontDisplayBlock, waitForAppReady } from '../helpers/fonts.js';
import { mockOsmTiles } from '../helpers/externalMocks.js';
import { setCalendarDrawerOpen } from '../helpers/layout.js';
import {
  buildConcentricAuditReport,
  collectConcentricFindings,
  type ConcentricAuditTargetResult,
} from '../helpers/concentricAudit.js';
import {
  SCREENSHOT_REGION_INFO,
  SCREENSHOT_WEATHER,
} from '../../../frontend/src/demo/screenshotData.js';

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

async function setupAuditMocks(page: Page): Promise<void> {
  page.setDefaultTimeout(10_000);
  await mockOsmTiles(page);

  await page.route('**/api/weather*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(SCREENSHOT_WEATHER),
    });
  });

  await page.route('**/api/trips/*/region-info*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(SCREENSHOT_REGION_INFO),
    });
  });

  await page.route('**/api/places/search*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          id: 'node/101',
          name: 'Pastéis de Belém',
          formatted_address: 'Rua de Belém 84-92, 1300-085 Lissabon',
          address: 'Rua de Belém 84-92',
          lat: 38.6975,
          lng: -9.2032,
          category: 'Bäckerei / Café',
          city: 'Lissabon',
          country: 'Portugal',
        },
        {
          id: 'node/102',
          name: 'Antiga Confeitaria de Belém',
          formatted_address: 'Belém, 1300-085 Lissabon',
          address: 'Belém',
          lat: 38.6976,
          lng: -9.2033,
          category: 'Sehenswürdigkeit',
          city: 'Lissabon',
          country: 'Portugal',
        },
      ]),
    });
  });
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

interface InteractiveTargetSpec {
  slug: string;
  path: string;
  rootSelector: string;
  open: (page: Page) => Promise<void>;
  waitSelector: string;
}

const DIALOGS: InteractiveTargetSpec[] = [
  {
    slug: 'dialog-trip',
    path: '/trips',
    rootSelector: '.modal',
    open: async (page) => {
      const btn = page.locator('.trip-card').first().locator('.edit-btn');
      await btn.scrollIntoViewIfNeeded();
      await btn.click();
    },
    waitSelector: '.modal:has-text("Urlaub bearbeiten"), .trip-form',
  },
  {
    slug: 'dialog-trip-banner-image',
    path: '/trips',
    rootSelector: '.modal',
    open: async (page) => {
      const btn = page.locator('.trip-card').first().locator('.edit-btn');
      await btn.scrollIntoViewIfNeeded();
      await btn.click();
      const tripModal = page.locator('.modal:has-text("Urlaub bearbeiten")');
      await tripModal.waitFor({ state: 'visible', timeout: 8000 });
      const editBannerBtn = tripModal.locator('.banner-edit-btn');
      await editBannerBtn.scrollIntoViewIfNeeded();
      await editBannerBtn.click();
    },
    waitSelector: '.modal:has-text("Dashboard-Banner bearbeiten")',
  },
  {
    slug: 'dialog-create-user',
    path: '/settings?tab=users',
    rootSelector: '.modal',
    open: async (page) => {
      const btn = page.locator('button:has-text("Nutzer anlegen")');
      await btn.scrollIntoViewIfNeeded();
      await btn.click();
    },
    waitSelector: '.modal:has-text("Neuen Nutzer anlegen"), .create-user-dialog',
  },
  {
    slug: 'dialog-feedback',
    path: '/settings?tab=about',
    rootSelector: '.modal',
    open: async (page) => {
      const btn = page.locator('button:has-text("Feedback geben")');
      await btn.scrollIntoViewIfNeeded();
      await btn.click();
    },
    waitSelector: '.modal:has-text("Feedback & Bug melden"), .feedback-dialog',
  },
  {
    slug: 'dialog-spot',
    path: '/excursions?group=category',
    rootSelector: '.modal',
    open: async (page) => {
      const card = page.locator('.spot-card').first();
      await card.waitFor({ state: 'visible', timeout: 10000 });
      const titleBtn = card.locator('.spot-card-title-btn').first();
      await titleBtn.scrollIntoViewIfNeeded();
      await titleBtn.click();
      const btn = page
        .locator(
          '.spot-detail-view .spot-edit-btn, .spot-detail-view button[aria-label*="bearbeiten"]'
        )
        .first();
      await btn.waitFor({ state: 'visible', timeout: 8000 });
      await btn.click();
    },
    waitSelector: '.modal:has-text("Spot bearbeiten")',
  },
  {
    slug: 'dialog-spot-image',
    path: '/excursions?group=category',
    rootSelector: '.modal',
    open: async (page) => {
      const card = page.locator('.spot-card').first();
      await card.waitFor({ state: 'visible', timeout: 10000 });
      const titleBtn = card.locator('.spot-card-title-btn').first();
      await titleBtn.scrollIntoViewIfNeeded();
      await titleBtn.click();
      const btn = page
        .locator(
          '.spot-detail-view .spot-edit-btn, .spot-detail-view button[aria-label*="bearbeiten"]'
        )
        .first();
      await btn.waitFor({ state: 'visible', timeout: 8000 });
      await btn.click();
      const spotModal = page.locator('.modal:has-text("Spot bearbeiten")');
      await spotModal.waitFor({ state: 'visible', timeout: 8000 });
      const editImgBtn = spotModal.locator('.banner-edit-btn');
      await editImgBtn.scrollIntoViewIfNeeded();
      await editImgBtn.click();
    },
    waitSelector: '.modal:has-text("Spot-Bild bearbeiten")',
  },
  {
    slug: 'dialog-spot-create',
    path: '/excursions?group=category',
    rootSelector: '.modal',
    open: async (page) => {
      const addBtn = page
        .locator(
          'button[aria-label="Neuer Spot"]:visible, button[title="Neuer Spot"]:visible, button:has-text("Neuer Spot"):visible'
        )
        .first();
      await addBtn.waitFor({ state: 'visible', timeout: 10000 });
      await addBtn.click();
      const modal = page.locator('.modal:has-text("Neuer Spot")');
      await modal.waitFor({ state: 'visible', timeout: 8000 });
      const searchInput = modal.locator('.location-picker-input');
      await searchInput.fill('Pastéis de Belém');
      await page
        .locator('.location-result-item')
        .first()
        .waitFor({ state: 'visible', timeout: 8000 });
    },
    waitSelector: '.modal:has-text("Neuer Spot")',
  },
  {
    slug: 'dialog-tour',
    path: '/excursions?group=tours#excursion-3',
    rootSelector: '.modal',
    open: async (page) => {
      const editBtn = page.locator('.tour-edit-btn').first();
      await editBtn.waitFor({ state: 'visible', timeout: 10000 });
      await editBtn.scrollIntoViewIfNeeded();
      await editBtn.click();
    },
    waitSelector: '.modal:has-text("Tour bearbeiten")',
  },
  {
    slug: 'dialog-leg',
    path: '/excursions?group=tours#excursion-3',
    rootSelector: '.modal',
    open: async (page) => {
      const legPill = page.locator('.tour-leg-pill').first();
      await legPill.waitFor({ state: 'visible', timeout: 10000 });
      await legPill.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'center' }));
      await page.waitForTimeout(150);
      await legPill.click({ force: true });
    },
    waitSelector: '.modal:has-text("Teilstrecke:"), .leg-form',
  },
  {
    slug: 'dialog-track',
    path: '/excursions?group=tracks',
    rootSelector: '.modal',
    open: async (page) => {
      const btn = page.locator('[aria-label="Aufzeichnung bearbeiten"]').first();
      await btn.waitFor({ state: 'visible', timeout: 10000 });
      await btn.scrollIntoViewIfNeeded();
      await btn.click();
    },
    waitSelector: '.modal:has-text("Aufzeichnung bearbeiten")',
  },
  {
    slug: 'dialog-todo',
    path: '/listen?tab=todo',
    rootSelector: '.modal',
    open: async (page) => {
      await page.locator('.todo-page').waitFor({ state: 'visible', timeout: 10000 });
      const item = page.locator('.checkable-list-item').first();
      await item.waitFor({ state: 'visible', timeout: 10000 });
      const btn = item.locator('.edit-btn');
      await btn.scrollIntoViewIfNeeded();
      await btn.click();
    },
    waitSelector: '.modal:has-text("Aufgabe bearbeiten")',
  },
  {
    slug: 'dialog-packing',
    path: '/listen?tab=packing',
    rootSelector: '.modal',
    open: async (page) => {
      await page.locator('.packing-page').waitFor({ state: 'visible', timeout: 10000 });
      const item = page.locator('.checkable-list-item').first();
      await item.waitFor({ state: 'visible', timeout: 10000 });
      const btn = item.locator('.edit-btn');
      await btn.scrollIntoViewIfNeeded();
      await btn.click();
    },
    waitSelector: '.modal:has-text("Gegenstand bearbeiten")',
  },
  {
    slug: 'dialog-shopping',
    path: '/listen?tab=shopping',
    rootSelector: '.modal',
    open: async (page) => {
      await page.locator('.shopping-page').waitFor({ state: 'visible', timeout: 10000 });
      const item = page.locator('.checkable-list-item').first();
      await item.waitFor({ state: 'visible', timeout: 10000 });
      const btn = item.locator('.edit-btn');
      await btn.scrollIntoViewIfNeeded();
      await btn.click();
    },
    waitSelector: '.modal:has-text("Artikel bearbeiten")',
  },
  {
    slug: 'dialog-budget-pot',
    path: '/budget',
    rootSelector: '.modal',
    open: async (page) => {
      const btn = page.locator('button:has-text("Budget anlegen")').first();
      await btn.waitFor({ state: 'visible', timeout: 10000 });
      await btn.scrollIntoViewIfNeeded();
      await btn.click();
    },
    waitSelector: '.modal:has-text("Budget anlegen")',
  },
  {
    slug: 'dialog-budget-expense',
    path: '/budget',
    rootSelector: '.modal',
    open: async (page) => {
      const btn = page.getByRole('button', { name: /Ausgabe.*eintragen/i }).first();
      await btn.waitFor({ state: 'visible', timeout: 10000 });
      await btn.scrollIntoViewIfNeeded();
      await btn.click();
    },
    waitSelector: '.modal:has-text("Ausgabe eintragen")',
  },
  {
    slug: 'dialog-budget-transfer',
    path: '/budget',
    rootSelector: '.modal',
    open: async (page) => {
      const btn = page.locator('button:has-text("Überweisung eintragen")').first();
      await btn.waitFor({ state: 'visible', timeout: 10000 });
      await btn.scrollIntoViewIfNeeded();
      await btn.click();
    },
    waitSelector: '.modal:has-text("Überweisung eintragen")',
  },
  {
    slug: 'dialog-schedule',
    path: '/calendar',
    rootSelector: '.modal',
    open: async (page) => {
      const btn = page
        .locator(
          '.calendar-drawer-content button:has-text("Neu"), .calendar-controls button:has-text("Neu"), button:has-text("Neu")'
        )
        .first();
      await btn.waitFor({ state: 'visible', timeout: 10000 });
      await btn.scrollIntoViewIfNeeded();
      await btn.click();
    },
    waitSelector: '.modal:has-text("Termin anlegen")',
  },
  {
    slug: 'dialog-note',
    path: '/notes',
    rootSelector: '.modal',
    open: async (page) => {
      const card = page.locator('.note-card').first();
      await card.waitFor({ state: 'visible', timeout: 10000 });
      const btn = card.locator('.edit-btn');
      await btn.scrollIntoViewIfNeeded();
      await btn.click();
    },
    waitSelector: '.modal:has-text("Notiz bearbeiten")',
  },
  {
    slug: 'dialog-diary',
    path: '/diary',
    rootSelector: '.modal',
    open: async (page) => {
      const entry = page.locator('.entries .entry').first();
      await entry.waitFor({ state: 'visible', timeout: 10000 });
      const btn = entry.locator('.edit-btn');
      await btn.scrollIntoViewIfNeeded();
      await btn.click();
    },
    waitSelector: '.modal:has-text("Eintrag bearbeiten")',
  },
];

const MENUS: InteractiveTargetSpec[] = [
  {
    slug: 'menu-trip-switcher',
    path: '/',
    rootSelector: '.trip-switcher-dropdown',
    open: async (page) => {
      const btn = page.locator('.trip-switcher .switcher-btn:visible').first();
      await btn.waitFor({ state: 'visible', timeout: 8000 });
      await btn.click();
    },
    waitSelector: '.trip-switcher-dropdown',
  },
  {
    slug: 'menu-map-focus',
    path: '/excursions?group=category',
    rootSelector: '.picker-menu, .focus-picker-menu',
    open: async (page) => {
      const btn = page
        .locator('.fit-btn.focus-btn, button[aria-label*="Kartenausschnitt & Ausrichtung"]')
        .first();
      await btn.waitFor({ state: 'visible', timeout: 8000 });
      await btn.click();
    },
    waitSelector: '.picker-menu, .focus-picker-menu',
  },
];

const allResults: ConcentricAuditTargetResult[] = [];

async function prepareCalendarDrawer(
  page: Page,
  slug: string,
  vpName: 'desktop' | 'mobile'
): Promise<void> {
  if (vpName !== 'desktop') {
    return;
  }

  await setCalendarDrawerOpen(page, slug === 'calendar' || slug === 'dialog-schedule');
}

test.describe('Concentric Border-Radius & Corner-Inset Diagnostic Audit', () => {
  test.afterAll(() => {
    const report = buildConcentricAuditReport(allResults);
    const outPath = path.join(process.cwd(), '.tmp', 'concentric-audit-report.md');
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, report.markdown, 'utf-8');

    console.log('\n' + '='.repeat(80));
    console.log(report.summaryText);
    console.log(`Report: file://${outPath}`);
    console.log('='.repeat(80) + '\n');

    if (process.env.CONCENTRIC_STRICT === '1') {
      expect(report.highCount, `HIGH-Verstöße gefunden:\n${report.summaryText}`).toBe(0);
    } else if (process.env.CONCENTRIC_STRICT === 'all') {
      expect(report.totalUnique, `Konzentrische Verstöße gefunden:\n${report.summaryText}`).toBe(0);
    }
  });

  if (shouldIncludeSlug('login')) {
    test('Audit view: login', async ({ browser }) => {
      const context = await browser.newContext({ storageState: undefined });
      const page = await context.newPage();
      await setupAuditMocks(page);

      for (const vp of VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await forceFontDisplayBlock(page);
        await page.goto('/login');
        await page.locator('.login-page').waitFor({ state: 'visible', timeout: 10000 });
        await page.waitForTimeout(150);
        const findings = await collectConcentricFindings(page);
        allResults.push({ target: 'login', viewport: vp.name, findings });
      }

      await context.close();
    });
  }

  for (const view of VIEWS) {
    if (!shouldIncludeSlug(view.slug)) {
      continue;
    }

    test(`Audit view: ${view.slug}`, async ({ page }) => {
      test.setTimeout(60000);
      await setupAuditMocks(page);

      for (const vp of VIEWPORTS) {
        try {
          await page.setViewportSize({ width: vp.width, height: vp.height });
          await forceFontDisplayBlock(page);
          await page.goto(view.path);
          await waitForAppReady(page);
          await prepareCalendarDrawer(page, view.slug, vp.name);

          if (view.slug === 'dashboard') {
            await page
              .locator('.region-details')
              .waitFor({ state: 'visible', timeout: 5000 })
              .catch(() => {});
          }

          await page.waitForTimeout(150);
          const findings = await collectConcentricFindings(page);
          allResults.push({ target: view.slug, viewport: vp.name, findings });
        } catch (err) {
          allResults.push({
            target: view.slug,
            viewport: vp.name,
            findings: [],
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    });
  }

  for (const target of [...DIALOGS, ...MENUS]) {
    if (!shouldIncludeSlug(target.slug)) {
      continue;
    }

    test(`Audit interactive target: ${target.slug}`, async ({ page }) => {
      test.setTimeout(60000);
      await setupAuditMocks(page);

      for (const vp of VIEWPORTS) {
        try {
          await page.setViewportSize({ width: vp.width, height: vp.height });
          await forceFontDisplayBlock(page);
          await page.goto(target.path);
          await waitForAppReady(page);
          await prepareCalendarDrawer(page, target.slug, vp.name);

          await target.open(page);
          await page
            .locator(target.waitSelector)
            .first()
            .waitFor({ state: 'visible', timeout: 10000 });
          await page.waitForTimeout(200);

          const findings = await collectConcentricFindings(page, {
            rootSelector: target.rootSelector,
          });
          allResults.push({ target: target.slug, viewport: vp.name, findings });
        } catch (err) {
          allResults.push({
            target: target.slug,
            viewport: vp.name,
            findings: [],
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    });
  }
});
