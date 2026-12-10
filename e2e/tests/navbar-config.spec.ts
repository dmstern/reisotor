import { test, expect, type Page } from '@playwright/test';

async function waitForSettingsSave(page: Page, action: () => Promise<void>) {
  const savePromise = page.waitForResponse(
    (r) => r.url().includes('/api/users/me/app-settings') && r.status() === 200
  );
  await action();
  await savePromise;
}

// Regressionsnetz für die konfigurierbare NavBar (Reihenfolge + Sichtbarkeit, siehe
// stores/navConfig.ts, SettingsView.vue).
test('hiding a nav entry in SettingsView removes it from the NavBar', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('nav.navbar a', { hasText: 'Notizen' })).toBeVisible();

  await page.goto('/settings?tab=app');
  const notesRow = page.locator('.nav-config-row', { hasText: 'Notizen' });
  await waitForSettingsSave(page, () => notesRow.locator('input[type="checkbox"]').uncheck());

  await page.goto('/');
  await expect(page.locator('nav.navbar a', { hasText: 'Notizen' })).toHaveCount(0);

  // Aufräumen, damit der Zustand nicht in andere Tests dieser Suite durchsickert.
  await page.goto('/settings?tab=app');
  await waitForSettingsSave(page, () =>
    page
      .locator('.nav-config-row', { hasText: 'Notizen' })
      .locator('input[type="checkbox"]')
      .check()
  );
});

test('reordering nav entries in SettingsView changes their order in the NavBar', async ({
  page,
}) => {
  await page.goto('/settings?tab=app');
  const firstRowLabel = page.locator('.nav-config-row').first().locator('.nav-config-label');
  const initialFirstLabel = await firstRowLabel.textContent();

  await waitForSettingsSave(page, async () => {
    const handle = page.locator('.nav-config-row').nth(1).locator('.drag-handle');
    await handle.focus();
    await handle.press('ArrowUp');
  });

  const newFirstLabel = await page
    .locator('.nav-config-row')
    .first()
    .locator('.nav-config-label')
    .textContent();
  expect(newFirstLabel).not.toBe(initialFirstLabel);

  await page.goto('/');
  // :visible schließt den Kalender-Link aus (.mobile-page-link, per CSS nur <1024px sichtbar,
  // Playwright läuft hier auf einem breiteren Default-Viewport, er bleibt aber im DOM vorhanden). Erst auf das
  // erste sichtbare Nav-Icon warten, damit allTextContents() nicht auf einer noch leeren/im Aufbau
  // befindlichen NavBar landet (allTextContents() selbst wartet nicht wie expect() automatisch).
  const navLinks = page.locator('nav.navbar .links .link:visible');
  await expect(navLinks.first()).toBeVisible();
  const navLabels = await navLinks.locator('.label').allTextContents();
  // "Übersicht" bleibt fix an erster Stelle, danach folgt jetzt der nach oben verschobene Eintrag.
  expect(navLabels[0]).toBe('Übersicht');
  expect(navLabels[1]?.trim()).toBe(newFirstLabel?.trim());

  // Aufräumen: wieder zurückverschieben.
  await page.goto('/settings?tab=app');
  await waitForSettingsSave(page, async () => {
    const handle = page.locator('.nav-config-row').first().locator('.drag-handle');
    await handle.focus();
    await handle.press('ArrowDown');
  });
});

test('accommodation nav entry in SettingsView and category filter behavior', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('nav.navbar a', { hasText: 'Unterkunft' })).toBeVisible();

  // Unterkunft in Navigationseinstellungen ausblenden
  await page.goto('/settings?tab=app');
  const accRow = page.locator('.nav-config-row', { hasText: 'Unterkunft' });
  await waitForSettingsSave(page, () => accRow.locator('input[type="checkbox"]').uncheck());

  await page.goto('/');
  await expect(page.locator('nav.navbar a', { hasText: 'Unterkunft' })).toHaveCount(0);

  // Klick auf Unterkunft-Kachel im Dashboard
  await page.locator('.tile', { hasText: 'Unterkunft' }).click();
  await expect(page).toHaveURL(/category=Unterkunft/);
  // Bei ausgeblendeter Unterkunft bleibt "Karte" aktiv
  await expect(page.locator('nav.navbar a.link.active', { hasText: 'Karte' })).toBeVisible();

  // Unterkunft in Navigationseinstellungen wieder aktivieren
  await page.goto('/settings?tab=app');
  await waitForSettingsSave(page, () =>
    page
      .locator('.nav-config-row', { hasText: 'Unterkunft' })
      .locator('input[type="checkbox"]')
      .check()
  );

  await page.goto('/');
  const accNavLink = page.locator('nav.navbar a', { hasText: 'Unterkunft' });
  await expect(accNavLink).toBeVisible();

  // Klick auf Unterkunft in der NavBar
  await accNavLink.click();
  await expect(page).toHaveURL(/category=Unterkunft/);
  await expect(page.locator('nav.navbar a.link.active', { hasText: 'Unterkunft' })).toBeVisible();
  await expect(page.locator('.filter-chip', { hasText: 'Unterkunft' })).toBeVisible();

  // Klick auf "Karte" in der NavBar setzt den Filter zurück
  await page.locator('nav.navbar a', { hasText: 'Karte' }).click();
  await expect(page.locator('nav.navbar a.link.active', { hasText: 'Karte' })).toBeVisible();
  await expect(page.locator('.filter-chip', { hasText: 'Unterkunft' })).toHaveCount(0);
});
