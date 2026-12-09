import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { waitForAppReady } from './helpers/fonts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const seeded = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'seeded-data.json'), 'utf-8')
);
const tripId = seeded.trip.id;

test.describe('Tab and Category Navigation Underline', () => {
  test.afterEach(async ({ page }) => {
    await page.request.put(`/api/trips/${tripId}/preferences`, {
      data: { spots_group_by: 'none' },
    });
  });

  test('TabBar underline slides and aligns with active tab on click in ListenView', async ({
    page,
  }) => {
    await page.goto('/listen');
    await waitForAppReady(page);

    const tabBar = page.locator('.tab-bar');
    await tabBar.waitFor({ state: 'visible' });

    const track = tabBar.locator('.tab-bar-track');
    await expect(track).toBeVisible();

    const tabs = tabBar.locator('.tab');
    const tabCount = await tabs.count();
    expect(tabCount).toBeGreaterThanOrEqual(2);

    const underline = tabBar.locator('.tab-underline');
    await expect(underline).toBeVisible();

    async function assertUnderlineMatchesActive() {
      // Allow CSS transition to finish
      await page.waitForTimeout(300);
      const activeTab = tabBar.locator('.tab.active');
      await expect(activeTab).toBeVisible();

      const activeRect = await activeTab.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, width: r.width };
      });
      const underlineRect = await underline.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, width: r.width };
      });

      expect(underlineRect.width).toBeGreaterThan(0);
      expect(Math.abs(underlineRect.left - activeRect.left)).toBeLessThanOrEqual(3);
      expect(Math.abs(underlineRect.width - activeRect.width)).toBeLessThanOrEqual(3);
    }

    // Initial tab
    await assertUnderlineMatchesActive();

    // Click second tab
    await tabs.nth(1).click();
    await assertUnderlineMatchesActive();

    // Click third tab if present
    if (tabCount > 2) {
      await tabs.nth(2).click();
      await assertUnderlineMatchesActive();
    }
  });

  test('Category tab bar underline aligns with active tab and filters spots in ExcursionsView', async ({
    page,
  }) => {
    await page.request.put(`/api/trips/${tripId}/preferences`, {
      data: { spots_group_by: 'category' },
    });
    await page.goto('/excursions');
    await waitForAppReady(page);

    const catNav = page.locator('.spots-category-tabs .tab-bar');

    // If only one category exists in seed, test passes gracefully
    if ((await catNav.count()) === 0) {
      return;
    }

    await catNav.waitFor({ state: 'visible' });

    const track = catNav.locator('.tab-bar-track');
    await expect(track).toBeVisible();

    const items = catNav.locator('.tab');
    const count = await items.count();
    expect(count).toBeGreaterThanOrEqual(2);

    const underline = catNav.locator('.tab-underline');
    await expect(underline).toBeVisible();

    async function assertCategoryUnderlineMatchesActive() {
      await page.waitForTimeout(350);
      const activeItem = catNav.locator('.tab.active');
      await expect(activeItem).toBeVisible();

      const activeRect = await activeItem.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, width: r.width };
      });
      const underlineRect = await underline.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, width: r.width };
      });

      expect(underlineRect.width).toBeGreaterThan(0);
      expect(Math.abs(underlineRect.left - activeRect.left)).toBeLessThanOrEqual(3);
      expect(Math.abs(underlineRect.width - activeRect.width)).toBeLessThanOrEqual(3);
    }

    // Initial category: only one group rendered in classic tab mode
    await assertCategoryUnderlineMatchesActive();
    await expect(page.locator('.tour-groups-list .category-group')).toHaveCount(1);

    // Click second tab
    await items.nth(1).click();
    await assertCategoryUnderlineMatchesActive();
    await expect(page.locator('.tour-groups-list .category-group')).toHaveCount(1);

    // Click last item
    await items.nth(count - 1).click();
    await assertCategoryUnderlineMatchesActive();
  });

  test('Category tab bar underline remains aligned when scrolled horizontally on narrow viewports', async ({
    page,
  }) => {
    await page.request.put(`/api/trips/${tripId}/preferences`, {
      data: { spots_group_by: 'category' },
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/excursions');
    await waitForAppReady(page);

    const catNav = page.locator('.spots-category-tabs .tab-bar');

    if ((await catNav.count()) === 0) {
      return;
    }

    const items = catNav.locator('.tab');
    const count = await items.count();

    if (count < 2) {
      return;
    }

    const lastItem = items.nth(count - 1);
    await lastItem.click();
    await page.waitForTimeout(400);

    const underline = catNav.locator('.tab-underline');
    await expect(underline).toBeVisible();

    const activeItem = catNav.locator('.tab.active');
    await expect(activeItem).toBeVisible();

    const activeRect = await activeItem.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, width: r.width };
    });
    const underlineRect = await underline.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, width: r.width };
    });

    expect(underlineRect.width).toBeGreaterThan(0);
    expect(Math.abs(underlineRect.left - activeRect.left)).toBeLessThanOrEqual(3);
    expect(Math.abs(underlineRect.width - activeRect.width)).toBeLessThanOrEqual(3);
  });
});
