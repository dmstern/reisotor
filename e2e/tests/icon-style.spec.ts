import { test, expect, request as playwrightRequest, type Page } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { E2E_FRONTEND_PORT } from '../constants.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const authFile = path.join(__dirname, '..', '.auth', 'user.json');

// Regressionstest für die Emoji↔Tabler-Icons-Einstellung (stores/iconStyle.ts,
// components/AppIcon.vue, components/IconStyleSettings.vue): jeder konfigurierbare Bereich
// (Navigation, Kategorien, Wetter) hat immer einen konkreten Wert (kein globaler Fallback mehr,
// siehe Issue #74), Default ist überall Symbole außer bei Kategorien (Emoji). Formularfelder und
// Aktionen/Buttons sind seit #168 NICHT mehr konfigurierbar und zeigen immer Symbole (SVG), egal was
// im gespeicherten Blob steht. Ein "Für alle Bereiche umstellen"-Bulk-Toggle sowie
// Einfärben-Checkboxen für Navigation/Wetter und ein Reset-Button runden die Karte ab. Das
// Nutzer-Avatar bleibt davon in jedem Fall unberührt.
//
// Seit #105 kontoweit über /api/users/me/icon-settings persistiert statt in localStorage - die
// Helper unten sprechen direkt mit der API (page.request teilt sich die Session-Cookies mit page),
// statt localStorage zu lesen/schreiben.
//
// Wichtig für die Selektoren unten: AppIcon.vue setzt seine eigenen Klassen (app-icon, app-icon-
// tabler/-emoji) direkt auf sein Root-Element - im Tabler-Fall ist das Root-Element bereits das
// <svg> selbst (Vues automatisches Attribut-Durchreichen mergt eine vom Aufrufer übergebene class
// wie NavBar.vue's `<AppIcon class="icon">` ebenfalls direkt auf dieses <svg>), im Emoji-Fall ein
// <span>. Es gibt also KEIN <span class="icon"> als Wrapper um ein <svg> - svg.icon bzw. span.icon
// statt eines verschachtelten ".icon svg"-Selektors.
//
// tests/auth.setup.ts setzt für die restliche Suite bewusst alle Bereiche auf Emoji (damit
// unabhängige Tests ein Icon beiläufig per festem Emoji-Zeichen identifizieren können) - dieser
// Spec hier überschreibt das gezielt pro Test, um die tatsächliche Icon-Stil-Funktionalität zu
// prüfen. Seit #105 ist das eine geteilte Account-Einstellung statt (wie zuvor) in localStorage,
// das per storageState-Snapshot für jeden Test frisch aus tests/.auth/user.json geladen wurde -
// eine Änderung hier bleibt jetzt über das Ende dieser Datei hinaus für den Rest des Testlaufs
// bestehen. afterAll unten stellt deshalb die Emoji-Baseline explizit wieder her, statt spätere,
// unabhängige Specs (z. B. listen-merge.spec.ts, track-recording.spec.ts) auf einem Icon-Stil
// laufen zu lassen, den zufällig der letzte Test hier zurückgelassen hat.

interface StoredIconSettings {
  groups?: Record<string, string>;
  variants?: Record<string, string>;
  navColored?: boolean;
  colorizeWeather?: boolean;
  colorizeCategories?: boolean;
}

async function getIconSettings(page: Page): Promise<StoredIconSettings> {
  const res = await page.request.get('/api/users/me/icon-settings');
  return res.json();
}

async function putIconSettings(page: Page, settings: StoredIconSettings): Promise<void> {
  await page.request.put('/api/users/me/icon-settings', { data: { settings } });
}

test.describe('Icon-Stil: Emoji/Symbole', () => {
  // Eigener APIRequestContext statt der `page`-Fixture: die ist test-scoped und in afterAll() nicht
  // zuverlässig verfügbar. storageState: authFile lädt dieselben Session-Cookies wie tests/
  // auth.setup.ts, der PUT läuft also authentifiziert für denselben Account.
  test.afterAll(async () => {
    const api = await playwrightRequest.newContext({
      baseURL: `http://localhost:${E2E_FRONTEND_PORT}`,
      storageState: authFile,
    });
    await api.put('/api/users/me/icon-settings', {
      data: {
        settings: {
          groups: { navigation: 'emoji', categories: 'emoji', weather: 'emoji' },
        },
      },
    });
    await api.dispose();
  });

  test('Default ist überall Symbole, Bereichs-Toggle ändert das NavBar-Icon und persistiert', async ({
    page,
  }) => {
    await putIconSettings(page, {});
    await page.goto('/');
    const dashboardLink = page.locator('.navbar .link').first();

    // Default: Navigation-Bereich steht auf Symbole -> SVG, kein Emoji-Text.
    await expect(dashboardLink.locator('svg.icon')).toBeVisible();
    expect(await dashboardLink.locator('span.icon').count()).toBe(0);

    await page.goto('/settings?tab=app');
    const iconsCard = page.locator('.card', {
      has: page.getByRole('heading', { name: 'Icons', exact: true }),
    });
    await expect(iconsCard).toBeVisible();

    const navRow = iconsCard.locator('.group-override-row', { hasText: 'Navigation & Dashboard' });
    await navRow.locator('.segmented-option', { hasText: 'Emoji' }).click();
    // Warten, bis der Store die Änderung tatsächlich an die API übermittelt hat, statt sofort zu
    // lesen (persist() ist ein Fire-and-forget-PUT, siehe stores/iconStyle.ts).
    await expect.poll(async () => (await getIconSettings(page)).groups?.navigation).toBe('emoji');

    await page.goto('/');
    const dashboardLinkAfter = page.locator('.navbar .link').first();
    await expect(dashboardLinkAfter.locator('span.icon')).toHaveText('🏠');
    expect(await dashboardLinkAfter.locator('svg.icon').count()).toBe(0);

    await page.reload();
    await expect(page.locator('.navbar .link').first().locator('span.icon')).toHaveText('🏠');
  });

  test('"Für alle Bereiche umstellen" setzt alle Bereichs-Toggles auf einmal', async ({ page }) => {
    await page.goto('/settings?tab=app');
    const iconsCard = page.locator('.card', {
      has: page.getByRole('heading', { name: 'Icons', exact: true }),
    });
    await expect(iconsCard).toBeVisible();

    await iconsCard.locator('.all-groups-row .segmented-option', { hasText: 'Emoji' }).click();
    await expect
      .poll(async () => Object.values((await getIconSettings(page)).groups ?? {}))
      .toEqual(['emoji', 'emoji', 'emoji']);

    await iconsCard.locator('.all-groups-row .segmented-option', { hasText: 'Symbole' }).click();
    await expect
      .poll(async () => Object.values((await getIconSettings(page)).groups ?? {}))
      .toEqual(['icons', 'icons', 'icons']);
  });

  test('Gefüllt-Variante wird automatisch für aktive Navigations-Elemente verwendet, nicht mehr manuell konfigurierbar', async ({
    page,
  }) => {
    // Navigation auf Symbole stellen, um Icons statt Emojis zu testen.
    const current = await getIconSettings(page);
    await putIconSettings(page, { ...current, groups: { ...current.groups, navigation: 'icons' } });
    await page.goto('/settings?tab=app');
    const iconsCard = page.locator('.card', {
      has: page.getByRole('heading', { name: 'Icons', exact: true }),
    });
    await expect(iconsCard).toBeVisible();

    // Keine Varianten-Zeilen (Gefüllt/Outline) mehr in den Einstellungen konfigurierbar
    await expect(iconsCard.locator('.variant-row')).toHaveCount(0);

    const dashboardIcon = () => page.locator('.navbar .link').first().locator('svg.icon');
    const listenLink = page.locator('.navbar .link', { hasText: 'Listen' });
    const listenIcon = () => listenLink.locator('svg.icon');

    // Auf dem Dashboard: Dashboard-Link ist aktiv -> Filled (fill !== 'none'), Listen ist inaktiv -> Outline (fill === 'none')
    await page.goto('/');
    await expect(dashboardIcon()).not.toHaveAttribute('fill', 'none');
    await expect(listenIcon()).toHaveAttribute('fill', 'none');

    // Nach Navigation zu Listen: Listen ist aktiv -> Filled, Dashboard ist inaktiv -> Outline
    await page.goto('/listen');
    await expect(listenIcon()).not.toHaveAttribute('fill', 'none');
    await expect(dashboardIcon()).toHaveAttribute('fill', 'none');
  });

  test('Avatar bleibt Emoji, unabhängig vom Icon-Stil', async ({ page }) => {
    await page.goto('/');
    const avatar = page.locator('.app-header .avatar');
    const avatarText = await avatar.textContent();
    expect(avatarText?.trim().length).toBeGreaterThan(0);
    expect(await avatar.locator('svg').count()).toBe(0);

    await putIconSettings(page, {
      groups: { navigation: 'icons', categories: 'icons', weather: 'icons' },
    });
    await page.reload();
    // Kontrollcheck, dass die Einstellung diesmal tatsächlich griff (Nav-Icon jetzt ein SVG) -
    // sonst würde dieser Test auch bei kaputter Einstellung grün bleiben, weil das Avatar ja ohnehin
    // nie ein SVG zeigt.
    await expect(page.locator('.navbar .link').first().locator('svg.icon')).toBeVisible();

    await expect(page.locator('.app-header .avatar')).toHaveText(avatarText ?? '');
    expect(await page.locator('.app-header .avatar').locator('svg').count()).toBe(0);
  });

  test('Bereichs-Defaults setzen überall Symbole, mit Monochrom für Navigation/Kategorien und Farbig für Wetter', async ({
    page,
  }) => {
    await page.goto('/settings?tab=app');
    const iconsCard = page.locator('.card', {
      has: page.getByRole('heading', { name: 'Icons', exact: true }),
    });
    await expect(iconsCard).toBeVisible();

    // Standard-Zustand (keine gespeicherten Einstellungen) erzwingen.
    await putIconSettings(page, {});
    await page.reload();
    await expect(iconsCard).toBeVisible();

    const categoriesGroup = iconsCard.locator('.group-item', { hasText: 'Kategorien' });
    await expect(
      categoriesGroup.locator('.group-style-row .segmented-option', { hasText: 'Symbole' })
    ).toHaveClass(/active/);
    await expect(
      categoriesGroup.locator('.group-color-row .segmented-option', { hasText: 'Monochrom' })
    ).toHaveClass(/active/);

    const navGroup = iconsCard.locator('.group-item', { hasText: 'Navigation & Dashboard' });
    await expect(
      navGroup.locator('.group-style-row .segmented-option', { hasText: 'Symbole' })
    ).toHaveClass(/active/);
    await expect(
      navGroup.locator('.group-color-row .segmented-option', { hasText: 'Monochrom' })
    ).toHaveClass(/active/);

    const weatherGroup = iconsCard.locator('.group-item', { hasText: 'Wetter' });
    await expect(
      weatherGroup.locator('.group-color-row .segmented-option', { hasText: 'Farbig' })
    ).toHaveClass(/active/);
  });

  test('Formularfelder/Aktionen sind nicht mehr konfigurierbar und zeigen immer Symbole (#168)', async ({
    page,
  }) => {
    // Simuliert einen vor #168 gespeicherten Blob mit altem 'formFields'/'actions'-Eintrag auf
    // Emoji - das Frontend ignoriert diese Werte jetzt und erzwingt SVG.
    await putIconSettings(page, {
      groups: {
        navigation: 'emoji',
        categories: 'emoji',
        weather: 'emoji',
        formFields: 'emoji',
        actions: 'emoji',
      },
    });
    await page.goto('/settings?tab=app');
    const iconsCard = page.locator('.card', {
      has: page.getByRole('heading', { name: 'Icons', exact: true }),
    });
    await expect(iconsCard).toBeVisible();

    // Keine Einstellungs-Zeilen mehr für diese beiden Bereiche.
    await expect(
      iconsCard.locator('.group-override-row', { hasText: 'Formularfelder' })
    ).toHaveCount(0);
    await expect(
      iconsCard.locator('.group-override-row', { hasText: 'Aktionen & Buttons' })
    ).toHaveCount(0);

    // Der Reset-Button (group="actions") zeigt trotz gespeichertem 'emoji' ein SVG-Icon
    // (AppIcon.vue setzt app-icon-tabler/-emoji unabhängig von einer per Aufrufer übergebenen
    // class, siehe dortiger Kommentar zu den Root-Klassen).
    const resetButton = iconsCard.locator('.card-reset-btn');
    await expect(resetButton.locator('.app-icon-tabler')).toBeVisible();
    expect(await resetButton.locator('.app-icon-emoji').count()).toBe(0);
  });

  test('"Icons in der Navigation einfärben" setzt eine Akzentfarbe auf das NavBar-Icon', async ({
    page,
  }) => {
    // tests/auth.setup.ts setzt für die restliche Suite bewusst alle Bereiche auf Emoji - hier
    // gezielt Navigation auf Symbole zurückstellen, sonst gibt es kein SVG zum Einfärben.
    const current = await getIconSettings(page);
    await putIconSettings(page, { ...current, groups: { ...current.groups, navigation: 'icons' } });
    await page.goto('/settings?tab=app');
    const iconsCard = page.locator('.card', {
      has: page.getByRole('heading', { name: 'Icons', exact: true }),
    });
    await expect(iconsCard).toBeVisible();
    // Ausgangspunkt: Einfärben aus (Default ist zwar "an", hier gezielt auf "Monochrom" gesetzt, um den
    // Kontrast zu prüfen).
    const navGroup = iconsCard.locator('.group-item', { hasText: 'Navigation & Dashboard' });
    const monochromeBtn = navGroup.locator('.group-color-row .segmented-option', {
      hasText: 'Monochrom',
    });
    const coloredBtn = navGroup.locator('.group-color-row .segmented-option', {
      hasText: 'Farbig',
    });

    await coloredBtn.click();
    await expect.poll(async () => (await getIconSettings(page)).navColored).toBe(true);

    const getIconSvgColor = (svg: Element) => {
      const fill = svg.getAttribute('fill');

      if (fill && fill !== 'none') {
        return fill;
      }

      return svg.getAttribute('stroke') ?? svg.getAttribute('color');
    };

    const dashboardIcon = () => page.locator('.navbar .link').first().locator('svg.icon');
    await page.goto('/');
    await expect.poll(() => dashboardIcon().evaluate(getIconSvgColor)).not.toBe('currentColor');
    await expect.poll(() => dashboardIcon().evaluate(getIconSvgColor)).toBeTruthy();

    await page.goto('/settings?tab=app');
    await monochromeBtn.click();
    await expect.poll(async () => (await getIconSettings(page)).navColored).toBe(false);

    await page.goto('/');
    await expect.poll(() => dashboardIcon().evaluate(getIconSvgColor)).toBe('currentColor');

    // Wenn Navigation auf Emoji umgestellt wird, ist der Farb-Toggle deaktiviert
    await page.goto('/settings?tab=app');
    await navGroup.locator('.group-style-row .segmented-option', { hasText: 'Emoji' }).click();
    await expect(coloredBtn).toBeDisabled();
    await expect(monochromeBtn).toBeDisabled();
  });

  test('"Auf Standard-Einstellungen zurücksetzen" stellt Defaults wieder her', async ({ page }) => {
    await page.goto('/settings?tab=app');
    const iconsCard = page.locator('.card', {
      has: page.getByRole('heading', { name: 'Icons', exact: true }),
    });
    await expect(iconsCard).toBeVisible();

    await iconsCard.locator('.all-groups-row .segmented-option', { hasText: 'Emoji' }).click();
    await expect.poll(async () => (await getIconSettings(page)).groups?.navigation).toBe('emoji');

    await iconsCard.locator('.card-reset-btn').click();

    await expect
      .poll(async () => {
        const groups = (await getIconSettings(page)).groups ?? {};
        return [groups.navigation, groups.categories, groups.weather];
      })
      .toEqual(['icons', 'icons', 'icons']);
  });
});
