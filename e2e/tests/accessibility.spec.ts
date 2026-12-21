import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mockOsmTiles, mockWeatherAndRegionInfo } from './helpers/externalMocks';

/**
 * Automated Accessibility (a11y) Tests using Axe.
 *
 * Runs accessibility checks across core application pages.
 * By default, all WCAG 2.0 / 2.1 AA rules (including color contrast) are verified.
 */

async function scanPageA11y(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await page
    .evaluate(async () => {
      await new Promise((r) => requestAnimationFrame(r));
      const finiteAnims = document.getAnimations().filter((a) => {
        const it = a.effect?.getTiming()?.iterations;
        return it !== Infinity && it !== undefined;
      });
      await Promise.allSettled(finiteAnims.map((a) => a.finished));
    })
    .catch(() => {});

  return new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
}

function formatViolations(
  violations: Array<{
    id: string;
    help: string;
    helpUrl?: string;
    impact?: string | null;
    nodes: Array<{ target: unknown; failureSummary?: string }>;
  }>
) {
  if (!violations || violations.length === 0) {
    return '';
  }

  return violations
    .map(
      (v) =>
        `[${v.impact ? v.impact.toUpperCase() : 'INFO'}] ${v.id}: ${v.help} (${v.helpUrl ?? ''})\n` +
        v.nodes
          .map(
            (n) =>
              `  - Target: ${Array.isArray(n.target) ? n.target.join(', ') : String(n.target)}\n    Summary: ${n.failureSummary ? n.failureSummary.replace(/\n/g, '\n    ') : ''}`
          )
          .join('\n')
    )
    .join('\n\n');
}

test.describe('Accessibility (a11y)', () => {
  test.use({ colorScheme: 'light' });

  test.describe('unauthenticated', () => {
    test.use({ storageState: { cookies: [], origins: [] } });

    test('login page accessibility scan', async ({ page }) => {
      await page.goto('/login');
      await expect(page.getByRole('button', { name: 'Anmelden', exact: true })).toBeVisible();

      const results = await scanPageA11y(page);
      expect(results.violations, formatViolations(results.violations)).toEqual([]);
    });
  });

  test.describe('authenticated views', () => {
    test.beforeEach(async ({ page }) => {
      await mockOsmTiles(page);
      await mockWeatherAndRegionInfo(page);
    });

    test('dashboard page accessibility scan', async ({ page }) => {
      await page.goto('/');
      await expect(page.locator('.tile-btn', { hasText: 'Kalender' })).toBeVisible();
      await expect(page.locator('.animate-cascade-children > *:last-child')).toBeVisible();

      const results = await scanPageA11y(page);
      expect(results.violations, formatViolations(results.violations)).toEqual([]);
    });

    test('calendar page accessibility scan', async ({ page }) => {
      await page.goto('/calendar');
      const tab = page.locator('.drawer-tab[aria-label*="Kalender"]');

      if ((await tab.count()) > 0 && (await tab.getAttribute('aria-expanded')) === 'false') {
        await tab.click();
      }

      await expect(
        page.getByRole('heading', { name: 'Kalender', exact: true, level: 2 })
      ).toBeVisible();

      const results = await scanPageA11y(page);
      expect(results.violations, formatViolations(results.violations)).toEqual([]);
    });

    test('excursions (spots) page accessibility scan', async ({ page }) => {
      await page.goto('/trip/1/excursions');
      await expect(
        page.getByRole('button', { name: 'Filtern & Sortieren', exact: true })
      ).toBeVisible({ timeout: 15_000 });
      await expect(page.locator('.spot-card').first()).toBeVisible({ timeout: 15_000 });

      const results = await scanPageA11y(page);
      expect(results.violations, formatViolations(results.violations)).toEqual([]);
    });

    test('settings page accessibility scan', async ({ page }) => {
      await page.goto('/settings');
      await expect(page.getByRole('heading', { name: 'Einstellungen', level: 1 })).toBeVisible({
        timeout: 15_000,
      });

      const results = await scanPageA11y(page);
      expect(results.violations, formatViolations(results.violations)).toEqual([]);
    });

    test('calendar drawer tab order moves focus into drawer panel on desktop', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/');
      await expect(page.locator('.tile-btn', { hasText: 'Kalender' })).toBeVisible();

      const closeBtn = page.locator('.close-drawer-btn[aria-label*="Kalender"]');

      if (await closeBtn.isVisible()) {
        await closeBtn.click();
      }

      const drawerTab = page.locator('.drawer-tab[aria-label*="Kalender"]');
      await expect(drawerTab).toBeVisible();

      await drawerTab.focus();
      await page.keyboard.press('Enter');
      await expect(page.locator('.drawer.left.open')).toBeVisible();

      const focusedImmediatelyInDrawer = await page.evaluate(() =>
        Boolean(document.activeElement?.closest('.drawer-panel'))
      );
      expect(focusedImmediatelyInDrawer).toBe(true);

      await page.keyboard.press('Tab');
      const activeInsideDrawerAfterTab = await page.evaluate(() =>
        Boolean(document.activeElement?.closest('.drawer-panel'))
      );
      expect(activeInsideDrawerAfterTab).toBe(true);
    });

    test('calendar grid uses roving tabindex and arrow key navigation', async ({ page }) => {
      await page.goto('/calendar');
      const tab = page.locator('.drawer-tab[aria-label*="Kalender"]');

      if ((await tab.count()) > 0 && (await tab.getAttribute('aria-expanded')) === 'false') {
        await tab.click();
      }

      const tabbableDays = page.locator('.calendar-weeks-viewport .day[tabindex="0"]');
      await expect(tabbableDays).toHaveCount(1);

      const startDate = await tabbableDays.first().getAttribute('data-date');
      expect(startDate).toBeTruthy();

      await tabbableDays.first().focus();
      await page.keyboard.press('ArrowRight');

      const nextDate = await page.evaluate(() => document.activeElement?.getAttribute('data-date'));
      expect(nextDate).toBeTruthy();
      expect(nextDate).not.toBe(startDate);

      await page.keyboard.press('ArrowDown');
      const nextWeekDate = await page.evaluate(() =>
        document.activeElement?.getAttribute('data-date')
      );
      expect(nextWeekDate).toBeTruthy();
      expect(nextWeekDate).not.toBe(nextDate);

      await page.keyboard.press('Enter');
      await expect(
        page.locator(`.calendar-weeks-viewport .day[data-date="${nextWeekDate}"]`)
      ).toHaveClass(/active/);

      await page.keyboard.press('PageDown');
      const pagedDate = await page.evaluate(() => {
        const active = document.activeElement as HTMLElement | null;

        if (!active?.classList.contains('day') || !active.closest('.calendar-weeks-viewport')) {
          return null;
        }

        return active.getAttribute('data-date');
      });
      expect(pagedDate).toBeTruthy();
      expect(pagedDate).not.toBe(nextWeekDate);
      await expect(
        page
          .locator('.calendar-weeks-viewport .calendar-weeks-page')
          .last()
          .locator('.day[tabindex="0"]')
      ).toHaveCount(1);
    });

    test('spot list items are focusable and open detail on Enter', async ({ page }) => {
      await page.goto('/trip/1/excursions');
      const firstSpotBtn = page.locator('.spot-card .spot-card-title-btn').first();
      await expect(firstSpotBtn).toBeVisible({ timeout: 15_000 });

      await firstSpotBtn.focus();
      const isFocused = await page.evaluate(
        () => document.activeElement?.classList.contains('spot-card-title-btn') ?? false
      );
      expect(isFocused).toBe(true);

      await page.keyboard.press('Enter');
      await expect(page.locator('.spot-detail-screen')).toBeVisible({
        timeout: 10_000,
      });
    });

    test('modal moves focus inside on open and restores focus to trigger on Escape', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/trip/1/excursions');
      const addBtn = page.locator('.spots-col-body .header .add-button').first();
      await expect(addBtn).toBeVisible({ timeout: 15_000 });

      await addBtn.focus();
      await page.keyboard.press('Enter');

      const modal = page.locator('.modal[role="dialog"]');
      await expect(modal).toBeVisible({ timeout: 10_000 });
      const focusedInsideModal = await page.evaluate(() =>
        Boolean(document.activeElement?.closest('.modal'))
      );
      expect(focusedInsideModal).toBe(true);

      await page.keyboard.press('Escape');
      await expect(modal).toBeHidden();
      const activeTag = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        return el ? `${el.tagName.toLowerCase()}.${el.className}` : 'null';
      });
      const restoredToAddBtn = await addBtn.evaluate((el) => document.activeElement === el);
      expect(restoredToAddBtn, `activeElement was ${activeTag}`).toBe(true);
    });

    test('popover moves focus inside on open and restores focus to trigger on Escape', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/trip/1/excursions');
      const infoBtn = page
        .locator('.spots-col-body .header .header-info-popover .info-popover-btn')
        .first();
      await expect(infoBtn).toBeVisible({ timeout: 15_000 });

      await infoBtn.focus();
      await page.keyboard.press('Enter');

      const popover = page.locator('.info-popover-menu');
      await expect(popover).toBeVisible();
      const focusedInsidePopover = await page.evaluate(() =>
        Boolean(document.activeElement?.closest('.info-popover-menu'))
      );
      expect(focusedInsidePopover).toBe(true);

      await page.keyboard.press('Escape');
      await expect(popover).toBeHidden();
      const restoredToInfoBtn = await infoBtn.evaluate((el) => document.activeElement === el);
      expect(restoredToInfoBtn).toBe(true);
    });

    test('nested popover inside modal closes only the popover on first Escape', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/trip/1/excursions');
      const addBtn = page.locator('.spots-col-body .header .add-button').first();
      await expect(addBtn).toBeVisible({ timeout: 15_000 });
      await addBtn.click();

      const modal = page.locator('.modal[role="dialog"]');
      await expect(modal).toBeVisible({ timeout: 10_000 });

      const infoBtn = modal.locator('.search-info-popover .info-popover-btn');
      await expect(infoBtn).toBeVisible();
      await infoBtn.focus();
      await page.keyboard.press('Enter');

      const popup = page.locator('.info-popover-menu');
      await expect(popup).toBeVisible();

      await page.keyboard.press('Escape');
      await expect(popup).toBeHidden();
      await expect(modal).toBeVisible();
      const restoredToInfoBtn = await infoBtn.evaluate((el) => document.activeElement === el);
      expect(restoredToInfoBtn).toBe(true);

      await page.keyboard.press('Escape');
      await expect(modal).toBeHidden();
    });
  });
});
