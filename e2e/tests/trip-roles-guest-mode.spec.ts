import { test, expect, type Page } from '@playwright/test';
import { E2E_PASSWORD, E2E_PASSWORD_3, E2E_USERNAME, E2E_USERNAME_3 } from '../constants.js';
import { newContextWithReducedMotion } from './helpers/context';
import { mockWeatherAndRegionInfo } from './helpers/externalMocks';

const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const TINY_PNG_DATA_URL = `data:image/png;base64,${TINY_PNG_BASE64}`;

async function login(page: Page, username: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Benutzername').fill(username);
  await page.getByLabel('Passwort').fill(password);
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
  await expect(page.locator('.trip-name').or(page.locator('.trip-select')).first()).toBeVisible({
    timeout: 30_000,
  });
}

async function createTestTrip(adminPage: Page, name: string) {
  const tripRes = await adminPage.request.post('/api/trips', {
    data: {
      name,
      destination: 'Lissabon',
      start_date: '2026-09-01',
      end_date: '2026-09-10',
      default_guest_visible: false,
    },
  });
  expect(tripRes.ok()).toBeTruthy();
  const trip = (await tripRes.json()) as { id: number };
  return trip.id;
}

async function createGuestInviteToken(adminPage: Page, tripId: number) {
  const inviteRes = await adminPage.request.patch(`/api/trips/${tripId}/invite-links/guest`, {
    data: { enabled: true },
  });
  expect(inviteRes.ok()).toBeTruthy();
  const invite = (await inviteRes.json()) as { token: string };
  expect(invite.token).toBeTruthy();
  return invite.token;
}

async function uploadDiaryPhoto(adminPage: Page, tripId: number, filename: string) {
  const uploadRes = await adminPage.request.post('/api/diary/images', {
    data: {
      trip_id: tripId,
      data: TINY_PNG_DATA_URL,
      filename,
    },
  });
  expect(uploadRes.status()).toBe(201);
  return (await uploadRes.json()) as { url: string; original_name: string };
}

test('guest invite join, "Urlaube von anderen", zero 403s on allowed flows & reloads, and restricted routes', async ({
  browser,
}) => {
  test.setTimeout(60_000);
  const ctxAdmin = await newContextWithReducedMotion(browser, {
    storageState: { cookies: [], origins: [] },
  });
  const ctxGuest = await newContextWithReducedMotion(browser, {
    storageState: { cookies: [], origins: [] },
  });
  const adminPage = await ctxAdmin.newPage();
  const guestPage = await ctxGuest.newPage();

  await mockWeatherAndRegionInfo(adminPage);
  await mockWeatherAndRegionInfo(guestPage);

  let tripId: number | null = null;
  const suffix = Date.now();
  const tripName = `E2E Gast-Rollen ${suffix}`;
  const visibleSpotTitle = `Sichtbarer Spot ${suffix}`;
  const hiddenSpotTitle = `Interner Spot ${suffix}`;
  const visibleTourTitle = `Sichtbare Tour ${suffix}`;
  const hiddenTourTitle = `Interne Tour ${suffix}`;
  const visibleDiaryTitle = `Sichtbarer Eintrag ${suffix}`;
  const hiddenDiaryTitle = `Interner Eintrag ${suffix}`;
  const unexpectedErrors: string[] = [];

  try {
    await login(adminPage, E2E_USERNAME, E2E_PASSWORD);
    tripId = await createTestTrip(adminPage, tripName);

    const visibleSpotRes = await adminPage.request.post('/api/spots', {
      data: {
        trip_id: tripId,
        title: visibleSpotTitle,
        category: 'Sehenswürdigkeit',
        lat: 38.72,
        lng: -9.14,
        guest_visible: true,
      },
    });
    expect(visibleSpotRes.ok()).toBeTruthy();

    const hiddenSpotRes = await adminPage.request.post('/api/spots', {
      data: {
        trip_id: tripId,
        title: hiddenSpotTitle,
        category: 'Sehenswürdigkeit',
        lat: 38.73,
        lng: -9.15,
        guest_visible: false,
      },
    });
    expect(hiddenSpotRes.ok()).toBeTruthy();

    const visibleTourRes = await adminPage.request.post('/api/ideas', {
      data: {
        trip_id: tripId,
        title: visibleTourTitle,
        spot_ids: [],
        guest_visible: true,
      },
    });
    expect(visibleTourRes.ok()).toBeTruthy();

    const hiddenTourRes = await adminPage.request.post('/api/ideas', {
      data: {
        trip_id: tripId,
        title: hiddenTourTitle,
        spot_ids: [],
        guest_visible: false,
      },
    });
    expect(hiddenTourRes.ok()).toBeTruthy();

    const visibleDiaryRes = await adminPage.request.post('/api/diary', {
      data: {
        trip_id: tripId,
        date: '2026-09-02',
        title: visibleDiaryTitle,
        content: 'Wunderbarer Tag am Atlantik!',
        guest_visible: true,
      },
    });
    expect(visibleDiaryRes.ok()).toBeTruthy();

    const hiddenDiaryRes = await adminPage.request.post('/api/diary', {
      data: {
        trip_id: tripId,
        date: '2026-09-03',
        title: hiddenDiaryTitle,
        content: 'Nur für uns.',
        guest_visible: false,
      },
    });
    expect(hiddenDiaryRes.ok()).toBeTruthy();

    const token = await createGuestInviteToken(adminPage, tripId);

    await login(guestPage, E2E_USERNAME_3, E2E_PASSWORD_3);
    guestPage.on('response', (response) => {
      const url = response.url();

      if (url.includes('/api/') && (response.status() === 403 || response.status() >= 500)) {
        unexpectedErrors.push(`${response.status()} ${url}`);
      }
    });

    // Gast tritt per Einladungs-Link bei
    await guestPage.goto(`/invite/${token}`);
    await expect(guestPage.getByText(tripName)).toBeVisible();
    await guestPage.getByRole('button', { name: 'Urlaub ansehen' }).click();
    await expect(guestPage).toHaveURL(new RegExp(`/trip/${tripId}$`));

    // In der Urlaubs-Übersicht steht der Urlaub unter „Urlaube von anderen“
    await guestPage.goto('/trips');
    const guestSection = guestPage.locator('section.guest-trips-section');
    await expect(guestSection).toBeVisible();
    await expect(guestSection.getByRole('heading', { name: 'Urlaube von anderen' })).toBeVisible();
    const guestTripCard = guestSection.locator('.trip-card', { hasText: tripName });
    await expect(guestTripCard).toBeVisible();
    await expect(guestTripCard.getByText('Gast', { exact: true })).toBeVisible();
    await expect(guestTripCard.locator('.trip-edit-btn')).toHaveCount(0);
    await expect(guestTripCard).not.toContainText('gepackt');
    await expect(guestPage.locator('.page > .trip-grid', { hasText: tripName })).toHaveCount(0);

    // Dashboard inkl. Reload: Gast-Hero, 4-Punkt-NavBar, farbige „Karte & Touren“-Kachel
    await guestPage.goto(`/trip/${tripId}`);
    await guestPage.reload();
    await expect(guestPage.getByText('Gast · kann zuschauen')).toBeVisible();
    await expect(guestPage.getByRole('button', { name: 'Urlaub verlassen' })).toBeVisible();
    await expect(guestPage.locator('nav a.link')).toHaveCount(4);

    const mapTile = guestPage.locator('.grid.cards .tile', { hasText: 'Karte & Touren' });
    await expect(mapTile).toBeVisible();
    await expect(mapTile.locator('.map-preview-stage')).toBeVisible();
    await expect(mapTile).not.toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)');

    // Karte & Touren inkl. Reload: nur freigegebene Spots/Touren + Like & Kommentar
    await guestPage.goto(`/trip/${tripId}/excursions`);
    await guestPage.reload();
    const visibleSpotCard = guestPage.locator('.spot-card', { hasText: visibleSpotTitle });
    await expect(visibleSpotCard).toBeVisible();
    await expect(guestPage.locator('.spot-card', { hasText: hiddenSpotTitle })).toHaveCount(0);

    await visibleSpotCard.click();
    const spotDetail = guestPage.locator('.spot-detail-view');
    await expect(spotDetail).toBeVisible();
    await spotDetail.locator('.social-row button[aria-label*="Kommentare anzeigen"]').click();
    await spotDetail.getByLabel('Kommentar schreiben').fill('Toller Tipp!');
    await spotDetail.getByRole('button', { name: 'Kommentar senden' }).click();
    await expect(spotDetail.getByText('Toller Tipp!')).toBeVisible();
    await expect(spotDetail.getByText(E2E_USERNAME_3)).toBeVisible();

    await guestPage.goto(`/trip/${tripId}/excursions?group=tours`);
    await expect(guestPage.locator('.excursion-card', { hasText: visibleTourTitle })).toBeVisible();
    await expect(guestPage.locator('.excursion-card', { hasText: hiddenTourTitle })).toHaveCount(0);

    // Tagebuch inkl. Reload: nur freigegebener Eintrag + Like & Kommentar
    await guestPage.goto(`/trip/${tripId}/diary`);
    await guestPage.reload();
    const visibleDiaryCard = guestPage.locator('article.entry', { hasText: visibleDiaryTitle });
    await expect(visibleDiaryCard).toBeVisible();
    await expect(guestPage.locator('article.entry', { hasText: hiddenDiaryTitle })).toHaveCount(0);

    await visibleDiaryCard.locator('.social-row button[aria-label*="Kommentare anzeigen"]').click();
    await visibleDiaryCard.getByLabel('Kommentar schreiben').fill('Schönes Fotoalbum!');
    await visibleDiaryCard.getByRole('button', { name: 'Kommentar senden' }).click();
    await expect(visibleDiaryCard.getByText('Schönes Fotoalbum!')).toBeVisible();

    // Auf keinem der erlaubten Gast-Flows oder Reloads darf ein 403/5xx auftreten
    expect(unexpectedErrors).toEqual([]);

    // Direktaufruf gesperrter Routen zeigt freundlichen EmptyState statt Redirect/Crash
    for (const restrictedPath of ['budget', 'listen', 'notes']) {
      await guestPage.goto(`/trip/${tripId}/${restrictedPath}`);
      await expect(
        guestPage.getByText('Dieser Bereich ist nur für Mitreisende sichtbar')
      ).toBeVisible();
      await expect(guestPage.getByRole('button', { name: 'Zur Übersicht' })).toBeVisible();
    }
  } finally {
    if (tripId != null) {
      await adminPage.request.delete(`/api/trips/${tripId}`);
    }

    await ctxAdmin.close();
    await ctxGuest.close();
  }
});

test('spot visibility toggle (admin <-> guest), Map & Tours tile for members, and guest preview mode', async ({
  browser,
}) => {
  const ctxAdmin = await newContextWithReducedMotion(browser, {
    storageState: { cookies: [], origins: [] },
  });
  const ctxGuest = await newContextWithReducedMotion(browser, {
    storageState: { cookies: [], origins: [] },
  });
  const adminPage = await ctxAdmin.newPage();
  const guestPage = await ctxGuest.newPage();

  await mockWeatherAndRegionInfo(adminPage);
  await mockWeatherAndRegionInfo(guestPage);

  let tripId: number | null = null;
  const suffix = Date.now();
  const tripName = `E2E Spot-Toggle ${suffix}`;
  const toggleSpotTitle = `Geheimer Strand ${suffix}`;
  const publicSpotTitle = `Hafenpromenade ${suffix}`;

  try {
    await login(adminPage, E2E_USERNAME, E2E_PASSWORD);
    tripId = await createTestTrip(adminPage, tripName);

    const publicSpotRes = await adminPage.request.post('/api/spots', {
      data: {
        trip_id: tripId,
        title: publicSpotTitle,
        category: 'Sehenswürdigkeit',
        lat: 38.71,
        lng: -9.13,
        guest_visible: true,
      },
    });
    expect(publicSpotRes.ok()).toBeTruthy();

    const toggleSpotRes = await adminPage.request.post('/api/spots', {
      data: {
        trip_id: tripId,
        title: toggleSpotTitle,
        category: 'Sehenswürdigkeit',
        lat: 38.74,
        lng: -9.16,
        guest_visible: false,
      },
    });
    expect(toggleSpotRes.ok()).toBeTruthy();

    const token = await createGuestInviteToken(adminPage, tripId);
    await login(guestPage, E2E_USERNAME_3, E2E_PASSWORD_3);
    const joinRes = await guestPage.request.post(`/api/invites/${token}/join`);
    expect(joinRes.ok()).toBeTruthy();

    // Admin sieht „Karte & Touren“-Kachel auf eigenem Dashboard
    await adminPage.goto(`/trip/${tripId}`);
    const adminMapTile = adminPage.locator('.grid.cards .tile', { hasText: 'Karte & Touren' });
    await expect(adminMapTile).toBeVisible();
    await expect(adminMapTile.locator('.map-preview-stage')).toBeVisible();

    // Admin gibt Spot in der Detailansicht für Gäste frei
    await adminPage.goto(`/trip/${tripId}/excursions`);
    await adminPage.locator('.spot-card', { hasText: toggleSpotTitle }).click();
    const detailView = adminPage.locator('.spot-detail-view');
    await detailView
      .locator(`button[aria-label="${toggleSpotTitle}: für Gäste sichtbar machen"]`)
      .click();
    await expect(detailView.getByText('Für Gäste sichtbar')).toBeVisible();

    // Gast sieht den Spot jetzt
    await guestPage.goto(`/trip/${tripId}/excursions`);
    await expect(guestPage.locator('.spot-card', { hasText: toggleSpotTitle })).toBeVisible();

    // Admin verbirgt den Spot wieder
    await detailView
      .locator(`button[aria-label="${toggleSpotTitle}: für Gäste ausblenden"]`)
      .click();
    await expect(detailView.getByText('Für Gäste sichtbar')).toHaveCount(0);

    // Gast sieht den Spot nicht mehr
    await guestPage.reload();
    await expect(guestPage.locator('.spot-card', { hasText: toggleSpotTitle })).toHaveCount(0);
    await expect(guestPage.locator('.spot-card', { hasText: publicSpotTitle })).toBeVisible();

    // Admin nutzt „Als Gast ansehen“-Vorschaumodus (SPA-Navigation erhält den In-Memory-Vorschau-State)
    await adminPage.goto(`/trip/${tripId}`);
    await adminPage.getByRole('button', { name: /Teilen/i }).click();
    await adminPage.getByRole('button', { name: 'Als Gast ansehen' }).click();
    await expect(adminPage.getByText('Vorschau: Gast-Ansicht')).toBeVisible();

    await adminPage.locator('nav a.link', { hasText: 'Karte' }).click();
    await expect(adminPage.locator('.spot-card', { hasText: publicSpotTitle })).toBeVisible();
    await expect(adminPage.locator('.spot-card', { hasText: toggleSpotTitle })).toHaveCount(0);

    await adminPage.getByRole('button', { name: 'Vorschau beenden' }).click();
    await expect(adminPage.getByText('Vorschau: Gast-Ansicht')).toHaveCount(0);
    await expect(adminPage.locator('.spot-card', { hasText: toggleSpotTitle })).toBeVisible();
  } finally {
    if (tripId != null) {
      await adminPage.request.delete(`/api/trips/${tripId}`);
    }

    await ctxAdmin.close();
    await ctxGuest.close();
  }
});

test('diary entry and single photo visibility toggle with /api/uploads authorization', async ({
  browser,
}) => {
  const ctxAdmin = await newContextWithReducedMotion(browser, {
    storageState: { cookies: [], origins: [] },
  });
  const ctxGuest = await newContextWithReducedMotion(browser, {
    storageState: { cookies: [], origins: [] },
  });
  const adminPage = await ctxAdmin.newPage();
  const guestPage = await ctxGuest.newPage();

  await mockWeatherAndRegionInfo(adminPage);
  await mockWeatherAndRegionInfo(guestPage);

  let tripId: number | null = null;
  const suffix = Date.now();
  const tripName = `E2E Foto-Sichtbarkeit ${suffix}`;
  const diaryTitle = `Fotoalbum Tag ${suffix}`;

  try {
    await login(adminPage, E2E_USERNAME, E2E_PASSWORD);
    tripId = await createTestTrip(adminPage, tripName);

    const photo1 = await uploadDiaryPhoto(adminPage, tripId, 'foto-1.png');
    const photo2 = await uploadDiaryPhoto(adminPage, tripId, 'foto-2.png');

    const diaryRes = await adminPage.request.post('/api/diary', {
      data: {
        trip_id: tripId,
        date: '2026-09-04',
        title: diaryTitle,
        content: 'Zwei Fotos für unseren Test.',
        guest_visible: true,
        images: [photo1, photo2],
      },
    });
    expect(diaryRes.ok()).toBeTruthy();

    const token = await createGuestInviteToken(adminPage, tripId);
    await login(guestPage, E2E_USERNAME_3, E2E_PASSWORD_3);
    const joinRes = await guestPage.request.post(`/api/invites/${token}/join`);
    expect(joinRes.ok()).toBeTruthy();

    // Admin öffnet das Foto-Vorschau-Modal, wechselt zu foto-2.png und blendet es für Gäste aus
    await adminPage.goto(`/trip/${tripId}/diary`);
    const adminEntryCard = adminPage.locator('article.entry', { hasText: diaryTitle });
    await expect(adminEntryCard).toBeVisible();
    await adminEntryCard.locator('.polaroid-stack').click();

    const previewModal = adminPage.locator('.attachment-preview-modal, .modal').last();
    await expect(previewModal).toBeVisible();
    await previewModal.locator('.next-btn').click();
    await previewModal.getByRole('button', { name: 'Für Gäste ausblenden' }).click();
    await expect(previewModal.getByText('Nur Reisegruppe')).toBeVisible();
    await expect(previewModal.getByRole('button', { name: 'Für Gäste freigeben' })).toBeVisible();

    await adminPage.keyboard.press('Escape');
    await expect(previewModal).toBeHidden();

    // Gast sieht nur 1 Foto und bekommt 403 auf das verborgene Foto
    await guestPage.goto(`/trip/${tripId}/diary`);
    const guestEntryCard = guestPage.locator('article.entry', { hasText: diaryTitle });
    await expect(guestEntryCard).toBeVisible();
    await expect(guestEntryCard.locator('.polaroid-photo')).toHaveCount(1);

    const hiddenFetch = await guestPage.request.get(photo2.url);
    expect(hiddenFetch.status()).toBe(403);
    const visibleFetch = await guestPage.request.get(photo1.url);
    expect(visibleFetch.status()).toBe(200);

    // Admin gibt das 2. Foto wieder frei
    await adminEntryCard.locator('.polaroid-stack').click();
    await expect(previewModal).toBeVisible();
    await previewModal.locator('.next-btn').click();
    await previewModal.getByRole('button', { name: 'Für Gäste freigeben' }).click();
    await expect(previewModal.getByRole('button', { name: 'Für Gäste ausblenden' })).toBeVisible();
    await adminPage.keyboard.press('Escape');

    await guestPage.reload();
    await expect(guestEntryCard.locator('.polaroid-photo')).toHaveCount(2);
    const restoredFetch = await guestPage.request.get(photo2.url);
    expect(restoredFetch.status()).toBe(200);

    // Admin verbirgt den gesamten Tagebucheintrag
    await adminEntryCard.locator('.guest-visibility-toggle-btn').click();
    await guestPage.reload();
    await expect(guestPage.locator('article.entry', { hasText: diaryTitle })).toHaveCount(0);

    const entryHiddenFetch = await guestPage.request.get(photo1.url);
    expect(entryHiddenFetch.status()).toBe(403);
  } finally {
    if (tripId != null) {
      await adminPage.request.delete(`/api/trips/${tripId}`);
    }

    await ctxAdmin.close();
    await ctxGuest.close();
  }
});
