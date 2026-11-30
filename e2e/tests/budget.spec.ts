import { test, expect, type Locator, type Page } from '@playwright/test';
import { E2E_PASSWORD, E2E_PASSWORD_2, E2E_USERNAME, E2E_USERNAME_2 } from '../constants.js';
import { VIEWPORTS, expectWithinViewport } from './helpers/layout';
import { newContextWithReducedMotion } from './helpers/context';

// Regressionsnetz für die überarbeitete & konsolidierte Budget-Sicht (Issue #694):
// - 100 % Budget-Zuordnung (kein "Kein Budget" mehr; bei 1 Budget automatisch, bei >= 2 Pflichtfeld)
// - Gesamt-Übersicht erst ab >= 2 geteilten Budgets
// - Pot-Card ohne Kategorie-Targets, dafür mit Restbetrag, Gutschrift-Transparenz & Inline-Drilldown
// - Sicheres Budget-Löschen (Option A: verschieben, Option B: inkl. Buchungen löschen)
// - Privatsphäre privater Budgets, korrekte Schuldenberechnung & mobiles Layout

async function login(page: Page, username: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Benutzername').fill(username);
  await page.getByLabel('Passwort').fill(password);
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
  await expect(page.locator('.trip-name').first()).toBeVisible();
}

async function selectOptionByText(select: Locator, text: string) {
  const value = await select.locator('option', { hasText: text }).first().getAttribute('value');
  await select.selectOption(value!);
}

async function overviewValues(page: Page): Promise<{ spent: number; target: number }> {
  const text = await page.locator('.overview-card .values').innerText();
  const [spentPart, targetPart] = text.split('/');
  const parse = (raw: string) => parseFloat(raw.replace(/[^0-9.,-]/g, '').replace(',', '.'));
  return { spent: parse(spentPart), target: targetPart != null ? parse(targetPart) : 0 };
}

async function netFor(page: Page, username: string): Promise<number> {
  const row = page.locator('.balance-list li', { hasText: username });
  const text = (await row.locator('span').nth(1).innerText()).trim();
  const amount = parseFloat(text.replace(/[^0-9.,-]/g, '').replace(',', '.'));
  return /schuldet/.test(text) ? -amount : amount;
}

test('creates a second shared budget, reveals overview card, and drills down into category breakdown', async ({
  page,
}) => {
  await page.goto('/budget');
  await expect(page.locator('.budget-page')).toBeVisible();

  const potName = `E2E Geteilt ${Date.now()}`;
  await page.getByRole('button', { name: 'Budget anlegen' }).click();
  await page.getByPlaceholder('Name (z. B. Souvenirs)').fill(potName);
  await page.getByPlaceholder('Gesamtziel €').fill('100');
  await page.getByRole('button', { name: 'Anlegen', exact: true }).click();

  const potCard = page.locator('.pot-card', { hasText: potName });
  await expect(potCard).toBeVisible();
  await expect(page.locator('.overview-card')).toBeVisible();

  const { spent: spentBefore } = await overviewValues(page);

  const expenseTitle = `E2E Testausgabe ${Date.now()}`;
  await page.getByRole('button', { name: /Ausgabe.*eintragen/i }).click();
  await page.getByPlaceholder('Titel').fill(expenseTitle);
  await page
    .locator('.add-form')
    .getByPlaceholder('Kategorie', { exact: true })
    .fill('Aktivitäten & Ausflüge');
  await page.locator('.add-form').getByPlaceholder('Betrag').fill('40');
  await selectOptionByText(page.locator('.modal:visible .add-form select').nth(0), E2E_USERNAME);
  await selectOptionByText(page.locator('.modal:visible .add-form select').nth(1), potName);
  await page.locator('.modal:visible').getByRole('button', { name: 'Ausgabe eintragen' }).click();

  await expect(async () => {
    expect((await overviewValues(page)).spent).toBeCloseTo(spentBefore + 40, 1);
  }).toPass();

  await expect(potCard).toContainText('40.00');
  await expect(potCard).toContainText('Noch 60.00 € übrig');

  const breakdownToggle = potCard.locator('.breakdown-toggle');
  await expect(breakdownToggle).toContainText('Nach Kategorien (1)');
  await breakdownToggle.click();

  const catBtn = potCard.locator('.breakdown-row-btn', { hasText: 'Aktivitäten & Ausflüge' });
  await expect(catBtn).toBeVisible();
  await expect(catBtn).toContainText('40.00');
  await catBtn.click();

  await expect(potCard.locator('.drilldown-row', { hasText: expenseTitle })).toBeVisible();
});

test('a budget pot with only a target_amount shows remaining line without empty breakdown', async ({
  page,
}) => {
  await page.goto('/budget');
  await expect(page.locator('.budget-page')).toBeVisible();

  const potName = `E2E Einfacher Topf ${Date.now()}`;
  await page.getByRole('button', { name: 'Budget anlegen' }).click();
  await page.getByPlaceholder('Name (z. B. Souvenirs)').fill(potName);
  await page.getByPlaceholder('Gesamtziel €').fill('250');
  await page.getByRole('button', { name: 'Anlegen', exact: true }).click();

  const potCard = page.locator('.pot-card', { hasText: potName });
  await expect(potCard).toBeVisible();
  await expect(potCard).toContainText('250.00');
  await expect(potCard).toContainText('Noch 250.00 € übrig');
  await expect(potCard.locator('.breakdown-toggle')).toHaveCount(0);
});

test('a private budget pot stays invisible to another member, but shared expenses drive a correct settlement suggestion', async ({
  browser,
}) => {
  const ctxA = await newContextWithReducedMotion(browser, {
    storageState: { cookies: [], origins: [] },
  });
  const ctxB = await newContextWithReducedMotion(browser, {
    storageState: { cookies: [], origins: [] },
  });
  const pageA = await ctxA.newPage();
  const pageB = await ctxB.newPage();

  await login(pageA, E2E_USERNAME, E2E_PASSWORD);
  await login(pageB, E2E_USERNAME_2, E2E_PASSWORD_2);

  await pageA.goto('/budget');
  await pageB.goto('/budget');
  await expect(pageA.locator('.budget-page')).toBeVisible();
  await expect(pageB.locator('.budget-page')).toBeVisible();

  // Privatsphäre: user1 legt privates Budget + Ausgabe an, nur für sich selbst.
  const privatePotName = `E2E Privater Topf ${Date.now()}`;
  await pageA.getByRole('button', { name: 'Budget anlegen' }).click();
  await pageA.getByPlaceholder('Name (z. B. Souvenirs)').fill(privatePotName);
  await selectOptionByText(
    pageA.locator('.new-budget-form select').first(),
    'Privat (nur für mich sichtbar)'
  );
  await pageA.getByRole('button', { name: 'Anlegen', exact: true }).click();
  await expect(pageA.locator('.pot-card', { hasText: privatePotName })).toBeVisible();

  const privateExpenseTitle = `E2E Private Ausgabe ${Date.now()}`;
  await pageA.getByRole('button', { name: /Ausgabe.*eintragen/i }).click();
  await pageA.getByPlaceholder('Titel').fill(privateExpenseTitle);
  await pageA.locator('.add-form').getByPlaceholder('Betrag').fill('20');
  await selectOptionByText(pageA.locator('.modal:visible .add-form select').nth(1), privatePotName);
  await pageA.locator('.modal:visible').getByRole('button', { name: 'Ausgabe eintragen' }).click();
  await expect(pageA.locator('.row', { hasText: privateExpenseTitle })).toBeVisible();

  await pageB.reload();
  await expect(pageB.locator('.pot-card', { hasText: privatePotName })).toHaveCount(0);
  await expect(pageB.locator('.row', { hasText: privateExpenseTitle })).toHaveCount(0);
  await expect(pageA.locator('.pot-card', { hasText: privatePotName })).toBeVisible();

  // Geteilte Ausgabe im gemeinsamen Budget: user1 zahlt 15 €
  const netABefore = await netFor(pageA, E2E_USERNAME);
  const netBBefore = await netFor(pageB, E2E_USERNAME_2);

  const sharedExpenseTitle = `E2E Geteilte Ausgabe ${Date.now()}`;
  await pageA.getByRole('button', { name: /Ausgabe.*eintragen/i }).click();
  await pageA.getByPlaceholder('Titel').fill(sharedExpenseTitle);
  await pageA.locator('.add-form').getByPlaceholder('Betrag').fill('15');
  await selectOptionByText(
    pageA.locator('.modal:visible .add-form select').nth(1),
    'Gemeinsames Budget'
  );
  await selectOptionByText(pageA.locator('.modal:visible .add-form select').nth(0), E2E_USERNAME);
  await pageA.locator('.modal:visible').getByRole('button', { name: 'Ausgabe eintragen' }).click();
  await expect(pageA.locator('.row', { hasText: sharedExpenseTitle })).toBeVisible();

  await pageB.reload();
  await expect(async () => {
    expect(await netFor(pageA, E2E_USERNAME)).toBeCloseTo(netABefore + 10, 1);
    expect(await netFor(pageB, E2E_USERNAME_2)).toBeCloseTo(netBBefore - 5, 1);
  }).toPass();

  // Ausgleich per Überweisung: user2 zahlt user1 genau 5 €
  await pageB.getByRole('button', { name: 'Überweisung eintragen', exact: true }).click();
  await selectOptionByText(pageB.locator('.modal:visible .add-form select').nth(0), E2E_USERNAME_2);
  await selectOptionByText(pageB.locator('.modal:visible .add-form select').nth(1), E2E_USERNAME);
  await pageB.locator('.modal:visible .add-form').getByPlaceholder('Betrag').fill('5');
  await pageB.locator('.modal:visible').getByRole('button', { name: 'Eintragen' }).click();

  await pageA.reload();
  await expect(async () => {
    expect(await netFor(pageA, E2E_USERNAME)).toBeCloseTo(netABefore + 5, 1);
    expect(await netFor(pageB, E2E_USERNAME_2)).toBeCloseTo(netBBefore, 1);
  }).toPass();

  await ctxA.close();
  await ctxB.close();
});

test('clicking a settlement suggestion pre-fills the transfer form', async ({ page }) => {
  await page.goto('/budget');
  await expect(page.locator('.budget-page')).toBeVisible();

  await page.getByRole('button', { name: /Ausgabe.*eintragen/i }).click();
  await page.getByPlaceholder('Titel').fill(`E2E Suggestion-Ausgabe ${Date.now()}`);
  await page.locator('.add-form').getByPlaceholder('Betrag').fill('30');
  await selectOptionByText(page.locator('.modal:visible .add-form select').nth(0), E2E_USERNAME);
  const selects = page.locator('.modal:visible .add-form select');

  if ((await selects.count()) >= 2) {
    await selectOptionByText(selects.nth(1), 'Gemeinsames Budget');
  }

  await page.locator('.modal:visible').getByRole('button', { name: 'Ausgabe eintragen' }).click();

  const suggestionRow = page.locator('.suggestion-row').first();
  await expect(suggestionRow).toBeVisible();
  await suggestionRow.getByRole('button', { name: 'Als überwiesen eintragen' }).click();

  const transferModal = page.locator('.modal:visible', { hasText: 'Überweisung eintragen' });
  await expect(transferModal).toBeVisible();
  const amountValue = await transferModal.getByPlaceholder('Betrag').inputValue();
  expect(parseFloat(amountValue)).toBeGreaterThan(0);
});

test('edits a budget pot details and deletes an empty pot from the edit modal', async ({
  page,
}) => {
  await page.goto('/budget');
  await expect(page.locator('.budget-page')).toBeVisible();

  const originalName = `E2E Edit Topf ${Date.now()}`;
  await page.getByRole('button', { name: 'Budget anlegen' }).click();
  await page.getByPlaceholder('Name (z. B. Souvenirs)').fill(originalName);
  await page.getByPlaceholder('Gesamtziel €').fill('150');
  await page.getByRole('button', { name: 'Anlegen', exact: true }).click();

  const potCard = page.locator('.pot-card', { hasText: originalName });
  await expect(potCard).toBeVisible();

  await potCard.getByRole('button', { name: 'Budget bearbeiten' }).click();

  const editModal = page.locator('.modal:visible', { hasText: 'Budget bearbeiten' });
  await expect(editModal).toBeVisible();

  const updatedName = `${originalName} Aktualisiert`;
  await editModal.getByPlaceholder('Name (z. B. Souvenirs)').fill(updatedName);
  await editModal.getByPlaceholder('Gesamtziel €').fill('300');
  await editModal.getByRole('button', { name: 'Speichern', exact: true }).click();

  await expect(editModal).not.toBeVisible();
  const updatedPotCard = page.locator('.pot-card', { hasText: updatedName });
  await expect(updatedPotCard).toBeVisible();
  await expect(updatedPotCard).toContainText('300.00');

  await updatedPotCard.getByRole('button', { name: 'Budget bearbeiten' }).click();
  const editModalToDelete = page.locator('.modal:visible', { hasText: 'Budget bearbeiten' });
  await expect(editModalToDelete).toBeVisible();
  await editModalToDelete.getByRole('button', { name: 'Löschen', exact: true }).click();

  await expect(editModalToDelete).not.toBeVisible();
  await expect(page.locator('.pot-card', { hasText: updatedName })).toHaveCount(0);
});

test('deleting a non-empty budget prompts to move bookings into another budget', async ({
  page,
}) => {
  await page.goto('/budget');
  await expect(page.locator('.budget-page')).toBeVisible();

  const tempPotName = `E2E Umzug Topf ${Date.now()}`;
  await page.getByRole('button', { name: 'Budget anlegen' }).click();
  await page.getByPlaceholder('Name (z. B. Souvenirs)').fill(tempPotName);
  await page.getByRole('button', { name: 'Anlegen', exact: true }).click();
  const tempPot = page.locator('.pot-card', { hasText: tempPotName });
  await expect(tempPot).toBeVisible();

  const movedExpenseTitle = `E2E Umzug Buchung ${Date.now()}`;
  await page.getByRole('button', { name: /Ausgabe.*eintragen/i }).click();
  await page.getByPlaceholder('Titel').fill(movedExpenseTitle);
  await page.locator('.add-form').getByPlaceholder('Betrag').fill('19');
  await selectOptionByText(page.locator('.modal:visible .add-form select').nth(1), tempPotName);
  await page.locator('.modal:visible').getByRole('button', { name: 'Ausgabe eintragen' }).click();
  await expect(page.locator('.row', { hasText: movedExpenseTitle })).toBeVisible();

  await tempPot.getByRole('button', { name: 'Budget bearbeiten' }).click();
  const editModal = page.locator('.modal:visible', { hasText: 'Budget bearbeiten' });
  await editModal.getByRole('button', { name: 'Löschen', exact: true }).click();

  const confirmDialog = page.locator('.modal:visible', { hasText: 'Budget löschen' });
  await expect(confirmDialog).toBeVisible();
  await expect(confirmDialog).toContainText('1 Buchung gespeichert');
  await selectOptionByText(confirmDialog.locator('select'), 'Gemeinsames Budget');
  await confirmDialog.getByRole('button', { name: 'Verschieben & löschen' }).click();

  await expect(confirmDialog).not.toBeVisible();
  await expect(page.locator('.pot-card', { hasText: tempPotName })).toHaveCount(0);
  await expect(page.locator('.row', { hasText: movedExpenseTitle })).toBeVisible();
});

test('nothing overflows the mobile viewport on the budget view', async ({ page }) => {
  await page.setViewportSize(VIEWPORTS.mobile);
  await page.goto('/budget');
  await expect(page.locator('.budget-page')).toBeVisible();

  async function checkNoOverflow(locator: Locator) {
    await locator.scrollIntoViewIfNeeded();
    await expectWithinViewport(page, locator);
  }

  async function checkNoHorizontalOverflow(locator: Locator) {
    const box = await locator.boundingBox();

    if (!box) {
      throw new Error('Element nicht sichtbar/nicht im DOM');
    }

    const viewport = page.viewportSize();
    expect(viewport, 'page.viewportSize() ist null').not.toBeNull();

    if (!viewport) {
      return;
    }

    expect(box.x, 'Element ragt links aus dem Viewport').toBeGreaterThanOrEqual(-0.5);
    expect(box.x + box.width, 'Element ragt rechts aus dem Viewport').toBeLessThanOrEqual(
      viewport.width + 0.5
    );
  }

  const overviewCard = page.locator('.overview-card');

  if (await overviewCard.count()) {
    await checkNoOverflow(overviewCard);
  }

  const firstPotCard = page.locator('.pot-card').first();

  if (await firstPotCard.count()) {
    await checkNoHorizontalOverflow(firstPotCard);
  }

  const settlementCard = page
    .locator('.card')
    .filter({ has: page.getByRole('heading', { name: 'Wer schuldet wem?' }) });
  await checkNoHorizontalOverflow(settlementCard);

  const expensesCard = page
    .locator('.card')
    .filter({ has: page.getByRole('heading', { name: 'Ausgaben & Gutschriften' }) });
  await checkNoHorizontalOverflow(expensesCard);

  const transfersCard = page
    .locator('.card')
    .filter({ has: page.getByRole('heading', { name: 'Überweisungen' }) });
  await checkNoHorizontalOverflow(transfersCard);
});

test('displays category icon in combobox input and dropdown options', async ({ page }) => {
  await page.goto('/budget');

  await page.getByRole('button', { name: /Ausgabe.*eintragen/i }).click();
  const modal = page.getByRole('dialog', { name: 'Ausgabe eintragen' });
  await expect(modal).toBeVisible();

  const categoryInput = modal.getByPlaceholder('Kategorie');
  await expect(categoryInput).toBeVisible();

  const combobox = modal.locator('.combobox');
  await expect(combobox).not.toHaveClass(/has-leading-icon/);

  await categoryInput.focus();
  const options = page.locator('.options li');
  await expect(options.first()).toBeVisible();
  await expect(options.first().locator('.option-icon')).toBeVisible();

  const opt = options.filter({ hasText: 'Unterkunft' });
  await opt.click();

  await expect(combobox).toHaveClass(/has-leading-icon/);
  await expect(combobox.locator('.combobox-leading-icon')).toBeVisible();

  await page.keyboard.press('Escape');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Entwurf verwerfen' }).click();
  await expect(modal).not.toBeVisible();
});

test('expands category breakdown and inline bookings in seeded budget pot card', async ({
  page,
}) => {
  await page.goto('/budget');
  await expect(page.locator('.budget-page')).toBeVisible();

  const potCard = page.locator('.pot-card', { hasText: 'Gemeinsames Budget' });
  await expect(potCard).toBeVisible();

  const breakdownToggle = potCard.locator('.breakdown-toggle');
  await expect(breakdownToggle).toBeVisible();
  await expect(breakdownToggle).toHaveAttribute('aria-expanded', 'false');

  await breakdownToggle.click();
  await expect(breakdownToggle).toHaveAttribute('aria-expanded', 'true');
  const firstCategoryBtn = potCard.locator('.breakdown-row-btn').first();
  await expect(firstCategoryBtn).toBeVisible();

  await firstCategoryBtn.click();
  await expect(firstCategoryBtn).toHaveAttribute('aria-expanded', 'true');
  await expect(potCard.locator('.drilldown-row').first()).toBeVisible();

  await breakdownToggle.click();
  await expect(breakdownToggle).toHaveAttribute('aria-expanded', 'false');
});
