import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VIEWPORTS, expectWithinBox } from './helpers/layout';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const seeded = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'seeded-data.json'), 'utf-8')
);
const tripId = seeded.trip.id;

function localDateStr(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Der Demo-Urlaub des Seeds liegt in der Zukunft (heute +14 bis +24) – Zeitpunkt- bzw.
// Datumswahlen außerhalb des Zeitraums mahnt der #1053-Warn-Dialog an. Der Bestätigungs-Helper
// klickt durch den Dialog, damit die Specs ihr ursprüngliches Ziel (Gemacht-Status) prüfen.
async function acceptOutsideTripWarning(page: Page) {
  const warning = page.locator('.modal', {
    hasText: 'Datum außerhalb des Urlaubszeitraums',
  });
  await expect(warning).toBeVisible();
  await warning.getByRole('button', { name: 'Ja, speichern' }).click();
  await expect(warning).toBeHidden();
}

// Regressionsnetz für die #106-Überarbeitung: Status-Kette in Planung -> geplant -> gemacht statt
// (wie zuvor) eines von geplant/ungeplant unabhängigen Flags - ein Spot/eine Tour kann nicht ohne
// Datum "gemacht" sein, der Übergang zu "gemacht" führt deshalb immer erst durch den Kalender
// (drawers.pendingSchedule mode 'confirm-done', ScheduleView.vue).
test.describe('"Gemacht"-Status: Spots/Touren', () => {
  test('Markieren als "gemacht" öffnet den Kalender zur Datumsbestätigung und übersteht ein Neuladen', async ({
    page,
  }) => {
    const marker = `E2E-Gemacht-${Date.now()}`;
    const spotTitle = `Spontanbesuch ${marker}`;
    const today = localDateStr(new Date());

    const created = await page.request.post('/api/spots', {
      data: { trip_id: tripId, title: spotTitle, category: 'Sonstiges' },
    });
    expect(created.ok()).toBeTruthy();

    await page.goto('/excursions');
    await page.locator('.segmented-option', { hasText: 'Spots' }).click();
    const spotCard = page.locator('.spot-card', { hasText: spotTitle });
    await expect(spotCard).toBeVisible();
    // Karte aufklappen, damit der Umschalt-Button (nur im aufgeklappten Zustand sichtbar) erreichbar
    // ist. Gezielt auf den Titel statt auf die ganze Karte klicken (gleiches Muster wie
    // map-focus-covered-drawer.spec.ts): ein Klick auf .spot-card selbst landet bei Playwright am
    // geometrischen Mittelpunkt der Karte - der kann in der kompakten Zeilen-Ansicht (schmale
    // .spots-col, z. B. bei geöffneter Kalender-Schublade auf Desktop) zufällig genau auf einem der
    // SocialRow-Buttons (🤍/💬) liegen, die selbst @click.stop setzen und das Aufklappen verhindern.
    await spotCard.locator('.card-title').click();
    const spotDetail = page.locator('.spot-detail-view');
    await expect(spotDetail).toBeVisible();

    // aria-label statt sichtbarem Text: der Toggle (group="actions") zeigt seit #168 immer ein
    // SVG-Icon statt eines Emoji-Zeichens (siehe stores/iconStyle.ts), aria-label/title bleiben die
    // stabile, stilunabhängige Quelle für den Zustand.
    const toggle = spotDetail.locator('.done-toggle');
    await expect(toggle).toHaveAttribute('aria-label', 'Als gemacht markieren');
    await toggle.click();

    // Klick auf "Als gemacht markieren" bei ungeplantem Spot öffnet das Datumsauswahl-Popover;
    // von dort aus kann "Im Kalender auswählen" gewählt werden.
    await page.locator('.spot-unplanned-popover .calendar-alt-link').click();

    // Kalender-Schublade ist auf Desktop bereits offen - der Bestätigungs-Hinweis ersetzt hier den
    // normalen Einplanen-Hinweis (siehe ScheduleView.vue's pending-schedule-banner).
    const banner = page.locator('.pending-schedule-banner');
    await expect(banner).toContainText(spotTitle);
    await expect(banner).toContainText('besucht');
    await page.locator(`.day[data-date="${today}"]`).click();
    await acceptOutsideTripWarning(page);
    await expect(banner).toBeHidden();

    // #147: der Status-Button ist in der Detailansicht ein Dropdown-Trigger (aria-haspopup="menu")
    // und trägt im "gemacht"-Zustand die Klasse .status-done.
    await expect(toggle).toHaveAttribute('aria-label', 'Nicht mehr als gemacht markiert');
    await expect(toggle).toHaveAttribute('aria-haspopup', 'menu');
    await expect(spotDetail.locator('.status.status-done')).toContainText('Besucht am');

    await page.reload();
    const spotDetailAfterReload = page.locator('.spot-detail-view');
    await expect(spotDetailAfterReload).toBeVisible();
    await expect(spotDetailAfterReload.locator('.done-toggle')).toHaveAttribute(
      'aria-label',
      'Nicht mehr als gemacht markiert'
    );
  });

  test('Markieren als "gemacht" auf einem bereits geplanten Spot öffnet den Kalender NICHT (#147)', async ({
    page,
  }) => {
    const marker = `E2E-Gemacht-Direkt-${Date.now()}`;
    const spotTitle = `Bereits geplant ${marker}`;
    const plannedDate = '2025-03-15';

    const created = await page.request.post('/api/spots', {
      data: { trip_id: tripId, title: spotTitle, category: 'Sonstiges' },
    });
    expect(created.ok()).toBeTruthy();
    const spot = await created.json();
    const dateRes = await page.request.post(`/api/spots/${spot.id}/dates`, {
      data: { date: plannedDate },
    });
    expect(dateRes.ok()).toBeTruthy();

    await page.goto('/excursions');
    await page.locator('.segmented-option', { hasText: 'Spots' }).click();
    const spotCard = page.locator('.spot-card', { hasText: spotTitle });
    await spotCard.locator('.card-title').click();
    const spotDetail = page.locator('.spot-detail-view');
    await expect(spotDetail).toBeVisible();
    await expect(spotDetail.locator('.status.planned')).toContainText('Geplant für');

    // Klick auf den einheitlichen Status-Dropdown-Button öffnet das Termine-Popover, über das
    // der Termin ohne Kalender-Bestätigungs-Flow abgehakt werden kann.
    await spotDetail.locator('.done-toggle').click();
    const popover = page.locator('.spot-dates-popover');
    await expect(popover).toBeVisible();
    await popover.locator('.date-check-item').first().click();
    await popover.getByRole('button', { name: 'Fertig' }).click();

    // Kein Kalender-Bestätigungs-Flow - das bereits vorhandene geplante Datum wird direkt als
    // Gemacht-/Besucht-Datum übernommen.
    await expect(page.locator('.pending-schedule-banner')).toBeHidden();
    await expect(spotDetail.locator('.done-toggle')).toHaveAttribute(
      'aria-label',
      'Nicht mehr als gemacht markiert'
    );
    await expect(spotDetail.locator('.status.status-done')).toContainText('Besucht am 15.03');
  });

  test('Abbrechen im Kalender-Bestätigungs-Flow lässt den Status unverändert', async ({ page }) => {
    const marker = `E2E-Gemacht-Abbrechen-${Date.now()}`;
    const spotTitle = `Spontanbesuch ${marker}`;

    const created = await page.request.post('/api/spots', {
      data: { trip_id: tripId, title: spotTitle, category: 'Sonstiges' },
    });
    expect(created.ok()).toBeTruthy();

    await page.goto('/excursions');
    await page.locator('.segmented-option', { hasText: 'Spots' }).click();
    const spotCard = page.locator('.spot-card', { hasText: spotTitle });
    await spotCard.locator('.card-title').click();
    const spotDetail = page.locator('.spot-detail-view');
    await expect(spotDetail).toBeVisible();
    await spotDetail.locator('.done-toggle').click();
    await page.locator('.spot-unplanned-popover .calendar-alt-link').click();

    const banner = page.locator('.pending-schedule-banner');
    await expect(banner).toContainText(spotTitle);
    await banner.getByRole('button', { name: 'Abbrechen' }).click();
    await expect(banner).toBeHidden();

    await expect(spotDetail.locator('.done-toggle')).toHaveAttribute(
      'aria-label',
      'Als gemacht markieren'
    );
    await expect(spotDetail.locator('.status')).toHaveCount(0);
  });

  test('Markieren als "gemacht" über direktes Datumsfeld im Popover bei ungeplantem Spot', async ({
    page,
  }) => {
    const marker = `E2E-Gemacht-Popover-${Date.now()}`;
    const spotTitle = `Direkteingabe ${marker}`;
    const targetDate = '2025-06-12';

    const created = await page.request.post('/api/spots', {
      data: { trip_id: tripId, title: spotTitle, category: 'Sonstiges' },
    });
    expect(created.ok()).toBeTruthy();

    await page.goto('/excursions');
    await page.locator('.segmented-option', { hasText: 'Spots' }).click();
    const spotCard = page.locator('.spot-card', { hasText: spotTitle });
    await spotCard.locator('.card-title').click();
    const spotDetail = page.locator('.spot-detail-view');
    await expect(spotDetail).toBeVisible();

    const toggle = spotDetail.locator('.done-toggle');
    await expect(toggle).toHaveAttribute('aria-label', 'Als gemacht markieren');
    await toggle.click();

    const popover = page.locator('.spot-unplanned-popover');
    await expect(popover).toBeVisible();

    const dateInput = popover.locator('input[type="date"]');
    await dateInput.fill(targetDate);
    await popover.getByRole('button', { name: 'Als besucht markieren' }).click();
    await acceptOutsideTripWarning(page);

    await expect(popover).toBeHidden();
    await expect(toggle).toHaveAttribute('aria-label', 'Nicht mehr als gemacht markiert');
    await expect(spotDetail.locator('.status.status-done')).toContainText('Besucht am 12.06');

    await page.reload();
    const spotDetailAfterReload = page.locator('.spot-detail-view');
    await expect(spotDetailAfterReload).toBeVisible();
    await expect(spotDetailAfterReload.locator('.done-toggle')).toHaveAttribute(
      'aria-label',
      'Nicht mehr als gemacht markiert'
    );
  });

  test('Multi-Datum-Spot: Popover erlaubt individuelles Abhaken einzelner Termine', async ({
    page,
  }) => {
    const marker = `E2E-MultiDate-${Date.now()}`;
    const spotTitle = `Multi-Termin Spot ${marker}`;
    const date1 = '2025-07-10';
    const date2 = '2025-07-20';

    const created = await page.request.post('/api/spots', {
      data: { trip_id: tripId, title: spotTitle, category: 'Sonstiges' },
    });
    expect(created.ok()).toBeTruthy();
    const spot = await created.json();

    const s1 = await page.request.post(`/api/spots/${spot.id}/dates`, {
      data: { date: date1 },
    });
    expect(s1.ok()).toBeTruthy();
    const s2 = await page.request.post(`/api/spots/${spot.id}/dates`, {
      data: { date: date2 },
    });
    expect(s2.ok()).toBeTruthy();

    await page.goto('/excursions');
    await page.locator('.segmented-option', { hasText: 'Spots' }).click();
    const spotCard = page.locator('.spot-card', { hasText: spotTitle });
    await spotCard.locator('.card-title').click();
    const spotDetail = page.locator('.spot-detail-view');
    await expect(spotDetail).toBeVisible();

    // Toggle-Button zeigt initial "Geplant an 2 Tagen"
    const toggle = spotDetail.locator('.done-toggle');
    await expect(toggle).toContainText('Geplant an 2 Tagen');

    // Klick auf den Toggle öffnet das Termine-Popover
    await toggle.click();
    const popover = page.locator('.spot-dates-popover');
    await expect(popover).toBeVisible();

    const checkItems = popover.locator('.date-check-item');
    await expect(checkItems).toHaveCount(2);

    // Ersten Termin abhaken (10.07.)
    await checkItems.first().click();
    await expect(checkItems.first()).toHaveClass(/checked/);

    // Popover schließen
    await popover.getByRole('button', { name: 'Fertig' }).click();
    await expect(popover).toBeHidden();

    // Status aktualisiert auf 1 von 2 Tagen besucht
    await expect(toggle).toContainText('Besucht an 1 von 2 Tagen');

    // Erneut öffnen und zweiten Termin auch abhaken
    await toggle.click();
    await expect(popover).toBeVisible();
    await checkItems.nth(1).click();
    await expect(checkItems.nth(1)).toHaveClass(/checked/);
    await popover.getByRole('button', { name: 'Fertig' }).click();

    // Nun sind alle 2 Tage besucht
    await expect(toggle).toContainText('Besucht an 2 Tagen');
    await expect(spotDetail.locator('.status.status-done')).toContainText('Besucht an 2 Tagen');

    // Nach Reload verifizieren
    await page.reload();
    const spotDetailReloaded = page.locator('.spot-detail-view');
    await expect(spotDetailReloaded).toBeVisible();
    await expect(spotDetailReloaded.locator('.done-toggle')).toContainText('Besucht an 2 Tagen');
  });

  test('Tagebuch: für heute geplante Vorschläge sind als "Empfohlen" markiert, Anhaken setzt automatisch gemacht=true', async ({
    page,
  }) => {
    const marker = `E2E-Diary-Gemacht-${Date.now()}`;
    const tourTitle = `Altstadt-Rundgang ${marker}`;
    const spotTitle = `Café Central ${marker}`;
    const today = localDateStr(new Date());

    // Tour, für heute eingeplant (date === today macht sie im Picker zum "Empfohlen"-Vorschlag).
    const tourRes = await page.request.post('/api/ideas', {
      data: { trip_id: tripId, title: tourTitle, date: today },
    });
    expect(tourRes.ok()).toBeTruthy();
    const tour = await tourRes.json();
    expect(tour.done).toBe(0);

    // Spot, NICHT geplant - wird über den Spot-Picker-Button (nicht die Checkbox-Liste) manuell
    // hinzugefügt, kein "Empfohlen"-Badge erwartet.
    const spotRes = await page.request.post('/api/spots', {
      data: { trip_id: tripId, title: spotTitle, category: 'Restaurant' },
    });
    expect(spotRes.ok()).toBeTruthy();
    const spot = await spotRes.json();
    expect(spot.done).toBe(0);

    await page.goto('/diary');
    await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
    const modal = page.locator('.modal', { hasText: 'Neuer Tagebucheintrag' });
    await expect(modal.locator('input[type="date"]')).toHaveValue(today);

    // Die für heute geplante Tour ist bereits vorausgewählt (bestehendes Verhalten) UND als
    // "Empfohlen" markiert.
    const tourOption = modal.locator('.excursion-option', { hasText: tourTitle });
    await expect(tourOption.locator('input[type="checkbox"]')).toBeChecked();
    await expect(tourOption.locator('.excursion-option-badge.recommended')).toHaveText(/Empfohlen/);

    // Kurzes Settle vor der Editor-Interaktion, statt page.waitForLoadState('networkidle') (frühere
    // Version): die App hält für Echtzeit-Sync dauerhaft eine offene SSE-Verbindung
    // (/realtime/stream, siehe CLAUDE.md "Echtzeit-Sync") - "networkidle" wartet auf keine aktiven
    // Netzwerkverbindungen und wurde dadurch nie zuverlässig erreicht, lief im schlimmsten Fall bis
    // zum vollen Test-Timeout (beobachtete CI-Flakiness). Die Touren-/Spot-Picker-Listen sind an
    // dieser Stelle ohnehin schon geladen (die tourOption-Assertions oben warten bereits implizit
    // darauf) - ein fester kurzer Wait reicht als reines Layout-/Font-Settle, analog zum
    // bestehenden Muster in anderen Specs (z. B. map-focus-covered-drawer.spec.ts).
    await page.waitForTimeout(300);
    await page.evaluate(() => document.fonts.ready);

    const editor = modal.locator('.richtext-content[contenteditable="true"]');
    await editor.scrollIntoViewIfNeeded();
    // .focus() statt .click(): auf dem CI-Runner (nie lokal reproduzierbar, auch nach mehreren
    // App-seitigen Layout-Shift-Fixes nicht) meldete ein echter Maus-Klick hier wiederholt
    // "intercepts pointer events" durch benachbarte Formularfelder (Titel-Input, Bild-Upload) -
    // Playwrights Hit-Test an der Klickposition traf dort offenbar zuverlässig daneben, obwohl das
    // Zielelement selbst laut Playwright bereits "visible, enabled and stable" war. Für diesen Test
    // kommt es nur darauf an, Text in den Editor zu bekommen, nicht das Klick-Verhalten selbst zu
    // prüfen - .focus() setzt den Fokus direkt, ganz ohne Hit-Test an einer Bildschirmposition.
    await editor.focus();
    await editor.pressSequentially(
      'Wir haben die Altstadt erkundet und sind spontan im Café eingekehrt.'
    );

    // Spot-Picker ist standardmäßig eingeklappt (spart Platz, siehe DiaryView.vue), muss also erst
    // aufgeklappt werden, bevor der Picker-Button für den manuellen Spot erreichbar ist.
    await modal.getByRole('button', { name: 'Spots zuordnen' }).click();

    // Spot manuell per Picker-Button hinzufügen (nicht vorab geplant, daher kein Empfohlen-Badge).
    const spotButton = modal.locator('.spot-option-btn', { hasText: spotTitle });
    await expect(spotButton.locator('.excursion-option-badge.recommended')).toHaveCount(0);
    await spotButton.click();
    await expect(spotButton.locator('input[type="checkbox"]')).toBeChecked();

    await modal.locator('button[type="submit"]').click();
    await expect(modal).toBeHidden();

    // Beide verknüpften Objekte müssen jetzt automatisch als "gemacht" markiert sein. Touren-Karten
    // leben seit der Verschmelzung des früheren "erweiterten Touren-Modus" in der Spots-Sicht
    // (/excursions, Touren-Gruppierung) statt in einer eigenständigen Touren-Route.
    await page.goto('/excursions');
    await page.getByRole('button', { name: 'Touren' }).click();
    const tourCard = page.locator('.excursion-card', { hasText: tourTitle });
    // Titel anklicken öffnet die Tour-Detailansicht, in der der volle Status sichtbar ist
    await tourCard.locator('.card-title').click();
    await expect(
      page.locator('.tour-detail-view .tour-detail-status [role="switch"]')
    ).toHaveAttribute('aria-checked', 'true');

    await page.goto('/excursions');
    await page.locator('.segmented-option', { hasText: 'Spots' }).click();
    const spotCard = page.locator('.spot-card', { hasText: spotTitle });
    // Titel statt ganzer Karte anklicken - siehe Kommentar im ersten Test dieser Datei.
    await spotCard.locator('.card-title').click();
    await expect(page.locator('.spot-detail-view .done-toggle')).toHaveAttribute(
      'aria-label',
      'Nicht mehr als gemacht markiert'
    );
  });

  test.describe('Status-Button ragt auf schmalen Breiten nicht über die Karte hinaus', () => {
    test.use({ viewport: VIEWPORTS.mobile });

    // Regressionstest: In der kompakten, nicht-expandierten Kartenansicht ist der Status mit
    // dem Action-Button verschmolzen (.done-toggle) und liegt im Body (nicht mehr als separates Badge auf .image).
    // Auf schmalen Breiten (Mobile) darf der Status-Button nicht aus der Karte herausragen, und
    // auf .image darf kein doppeltes Badge mehr liegen.
    test('gemachter Spot: einheitlicher Status-Button liegt in der Karte und Bild hat kein separates Badge', async ({
      page,
    }) => {
      const marker = `E2E-StatusOverflow-${Date.now()}`;
      const spotTitle = `Überlauf-Check ${marker}`;

      const created = await page.request.post('/api/spots', {
        data: { trip_id: tripId, title: spotTitle, category: 'Sonstiges' },
      });
      expect(created.ok()).toBeTruthy();
      const spot = await created.json();

      const dateRes = await page.request.post(`/api/spots/${spot.id}/dates`, {
        data: { date: localDateStr(new Date()), done: true },
      });
      expect(dateRes.ok()).toBeTruthy();

      await page.goto('/excursions');
      const spotCard = page.locator('.spot-card', { hasText: spotTitle });
      await expect(spotCard).toBeVisible();
      const image = spotCard.locator('.image');
      await expect(image.locator('.status')).toHaveCount(0);
      // Detailansicht öffnen: Aktionen wie der Status-Button sind in der SpotDetailView sichtbar
      await spotCard.locator('.card-title').click();
      const spotDetail = page.locator('.spot-detail-view');
      await expect(spotDetail).toBeVisible();
      const statusBtn = spotDetail.locator('.done-toggle.status-done');
      await expect(statusBtn).toBeVisible();
      await expect(statusBtn).toContainText('Besucht am');
      await expectWithinBox(statusBtn, spotDetail);
    });
  });
});
