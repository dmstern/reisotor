import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mockOsmTiles } from './helpers/externalMocks';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const seeded = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'seeded-data.json'), 'utf-8')
);
const tripId = seeded.trip.id;

test.beforeEach(async ({ page }) => {
  await mockOsmTiles(page);
  // Sicherstellen, dass in der DB gespeicherte Filter/Ansichts-Präferenzen (#928)
  // nicht aus vorherigen Tests in dieser Suite durchsickern.
  await page.request.put(`/api/trips/${tripId}/preferences`, {
    data: {
      spots_view_mode: 'cards',
      spots_group_by: 'none',
      spots_sort_mode: 'date',
      spots_category_filter: [],
      spots_status_filter: [],
      spots_tour_role_filter: [],
    },
  });
});

// Regressionstest für den neuen "✅ Gemacht"-Status-Filter (ExcursionsView.vue's statusFilter/
// itemDone()) - unabhängig von planned/unplanned per ODER kombinierbar (ein Spot kann gleichzeitig
// geplant UND gemacht sein), deshalb eigener Test statt nur einer Erweiterung des bestehenden
// Kategorie-Filter-Tests oben.
test.describe('Spots-Liste: "Gemacht"-Status-Filter', () => {
  test('Filtern nach "✅ Gemacht" zeigt nur als gemacht markierte Spots', async ({ page }) => {
    const marker = `E2E-GemachtFilter-${Date.now()}`;
    const doneTitle = `Erledigt ${marker}`;
    const openTitle = `Noch offen ${marker}`;

    const doneRes = await page.request.post('/api/spots', {
      data: { trip_id: tripId, title: doneTitle, category: 'Sonstiges' },
    });
    expect(doneRes.ok()).toBeTruthy();
    const doneSpot = await doneRes.json();
    const dateRes = await page.request.post(`/api/spots/${doneSpot.id}/dates`, {
      data: { date: '2026-01-02', done: true },
    });
    expect(dateRes.ok()).toBeTruthy();

    const openRes = await page.request.post('/api/spots', {
      data: { trip_id: tripId, title: openTitle, category: 'Sonstiges' },
    });
    expect(openRes.ok()).toBeTruthy();

    await page.goto('/excursions');
    await expect(page.locator('.spot-card', { hasText: doneTitle })).toBeVisible();
    await expect(page.locator('.spot-card', { hasText: openTitle })).toBeVisible();

    await page.waitForSelector('.search-filter-bar');
    await page.getByRole('button', { name: 'Filtern & Sortieren' }).click();
    await page.locator('.popover-section-toggle', { hasText: 'Status' }).click();
    // Standardmäßig sind alle Haken an: Klick auf „Gemacht“ blendet erledigte Spots aus.
    const gemachtOption = page.locator('.dropdown-item', { hasText: 'Gemacht' });
    await gemachtOption.evaluate((el: HTMLElement) => el.click());
    await page.locator('.picker-backdrop').click({ position: { x: 10, y: 10 } });
    await expect(page.locator('.picker-backdrop')).toBeHidden();

    await expect(page.locator('.spot-card', { hasText: doneTitle })).toHaveCount(0);
    await expect(page.locator('.spot-card', { hasText: openTitle })).toBeVisible();

    // Aufräumen: Filter zurücksetzen, damit er nicht in andere Tests dieser Suite durchsickert.
    await page.getByRole('button', { name: 'Filtern & Sortieren' }).click();
    const gemachtOptionReset = page.locator('.dropdown-item', { hasText: 'Gemacht' });
    await gemachtOptionReset.evaluate((el: HTMLElement) => el.click());
    await page.locator('.picker-backdrop').click({ position: { x: 10, y: 10 } });
    await expect(page.locator('.picker-backdrop')).toBeHidden();
  });
});

test.describe('Spots-Karte: Kategorie-Filter wird zuverlässig auf die Marker angewendet', () => {
  // Regressionstest für einen vom Nutzer gemeldeten Bug: der Kategorie-/Status-Filter aus der
  // Spots-Liste wirkte sich zwar auf filteredPoints/visiblePoints (computed) in TripMap.vue aus,
  // aber nichts beobachtete diese Props, um renderMarkers() (eine reine, imperative Funktion, kein
  // reaktiver Template-Ausdruck) danach erneut aufzurufen - die Karte blieb auf dem zuletzt
  // gezeichneten Stand hängen, bis irgendein ANDERER beobachteter Zustand (Fokus, Tripwechsel, …)
  // zufällig ebenfalls ein renderMarkers() auslöste. Fix: eigener watch() auf
  // categoryFilter/statusFilter in TripMap.vue.
  test('Marker-Anzahl sinkt sofort, wenn eine Kategorie gefiltert wird', async ({ page }) => {
    await page.goto('/excursions');
    await page.waitForSelector('.leaflet-marker-icon');
    // Kurze Ruhe, bis alle Marker (Spots + Unterkunft/Reise) tatsächlich gezeichnet sind.
    await page.waitForTimeout(300);
    const markers = page.locator('.leaflet-marker-icon');
    const beforeCount = await markers.count();
    expect(beforeCount).toBeGreaterThan(1);

    await page.waitForSelector('.search-filter-bar');
    await page.getByRole('button', { name: 'Filtern & Sortieren' }).click();
    await page
      .locator('.popover-section-toggle', {
        has: page.locator('.popover-section-title', { hasText: 'Kategorie' }),
      })
      .click();
    // Erste Kategorie-Checkbox aus dem Menü wählen - welche das genau ist, ist für diesen Test
    // irrelevant, nur dass danach WENIGER Marker als vorher sichtbar sind.
    const firstCatOption = page.locator('.category-option').first();
    await firstCatOption.waitFor();
    await firstCatOption.evaluate((el: HTMLElement) => el.click());
    await page.locator('.picker-backdrop').click({ position: { x: 10, y: 10 } });
    await expect(page.locator('.picker-backdrop')).toBeHidden();

    await expect(async () => {
      const afterCount = await markers.count();
      expect(afterCount).toBeLessThan(beforeCount);
    }).toPass({ timeout: 5000 });
  });

  test('MapsAppPicker in SpotCard is not clipped by the card or accordion', async ({ page }) => {
    const marker = `E2E-SpotMapPicker-${Date.now()}`;
    const spotRes = await page.request.post('/api/spots', {
      data: {
        trip_id: tripId,
        title: `Spot ${marker}`,
        category: 'Sonstiges',
        lat: 38.6916,
        lng: -9.2159,
        maps_link: 'https://www.google.com/maps/@38.6916,-9.2159,17z',
      },
    });
    expect(spotRes.ok()).toBeTruthy();

    await page.goto('/excursions');
    const card = page.locator('.spot-card', { hasText: `Spot ${marker}` });
    await expect(card).toBeVisible();

    // Detailansicht öffnen
    await card.click();
    const detail = page.locator('.spot-detail-view');
    await expect(detail).toBeVisible();

    // Buttons in .map-actions prüfen: beide müssen einheitlich hoch sein (#audit)
    const showOnMapBtn = detail.getByRole('button', { name: 'Auf Karte anzeigen' });
    const mapsBtn = detail.getByRole('button', { name: 'In Maps-App öffnen' });
    await expect(showOnMapBtn).toBeVisible();
    await expect(mapsBtn).toBeVisible();

    const showOnMapBox = await showOnMapBtn.boundingBox();
    const mapsBox = await mapsBtn.boundingBox();
    expect(showOnMapBox).not.toBeNull();
    expect(mapsBox).not.toBeNull();
    expect(showOnMapBox!.height).toBeCloseTo(mapsBox!.height, 0);

    // Button "In Maps-App öffnen" klicken
    await mapsBtn.click();

    // Menü per Teleport gerendert und sichtbar
    const appleMaps = page.getByRole('link', { name: 'Apple Maps' });
    const googleMaps = page.getByRole('link', { name: 'Google Maps' });
    await expect(appleMaps).toBeVisible();
    await expect(googleMaps).toBeVisible();

    const menuBox = await page.locator('.maps-picker-menu').boundingBox();
    const viewport = page.viewportSize();
    expect(menuBox).not.toBeNull();
    expect(viewport).not.toBeNull();

    if (menuBox && viewport) {
      expect(menuBox.x).toBeGreaterThanOrEqual(0);
      expect(menuBox.y).toBeGreaterThanOrEqual(0);
      expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(viewport.width);
    }
  });
});
