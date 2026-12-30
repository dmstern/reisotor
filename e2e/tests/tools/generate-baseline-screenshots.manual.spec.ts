import { test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';
import { forceFontDisplayBlock, waitForAppReady, waitForMapTiles } from '../helpers/fonts.js';
import {
  recordScreenshotComparison,
  generateScreenshotHtmlReport,
} from '../helpers/screenshotReport.js';
import {
  SCREENSHOT_REFERENCE_DATE,
  SCREENSHOT_TRIP_DATES,
  SCREENSHOT_TODOS,
  SCREENSHOT_SCHEDULE,
  SCREENSHOT_BUDGET_EXPENSES,
  SCREENSHOT_BUDGET_TRANSFERS,
  SCREENSHOT_DIARY,
  SCREENSHOT_NOTES,
  SCREENSHOT_WEATHER,
  SCREENSHOT_REGION_INFO,
} from '../../../frontend/src/demo/screenshotData.js';

const LANDING_SYNC_MAP: Record<string, string> = {
  'dashboard-desktop-light.png': 'screenshot-dashboard-light.png',
  'dashboard-desktop-dark.png': 'screenshot-dashboard-dark.png',
  'dashboard-mobile-light.png': 'screenshot-dashboard-mobile-light.png',
  'dashboard-mobile-dark.png': 'screenshot-dashboard-mobile-dark.png',
  'tour-desktop-light.png': 'screenshot-tour-light.png',
  'tour-desktop-dark.png': 'screenshot-tour-dark.png',
  'tour-mobile-light.png': 'screenshot-tour-mobile-light.png',
  'tour-mobile-dark.png': 'screenshot-tour-mobile-dark.png',
  'budget-desktop-light.png': 'screenshot-budget-light.png',
  'budget-desktop-dark.png': 'screenshot-budget-dark.png',
  'budget-mobile-light.png': 'screenshot-budget-mobile-light.png',
  'budget-mobile-dark.png': 'screenshot-budget-mobile-dark.png',
  'packing-desktop-light.png': 'screenshot-packing-light.png',
  'packing-desktop-dark.png': 'screenshot-packing-dark.png',
  'packing-mobile-light.png': 'screenshot-packing-mobile-light.png',
  'packing-mobile-dark.png': 'screenshot-packing-mobile-dark.png',
  'diary-desktop-light.png': 'screenshot-diary-light.png',
  'diary-desktop-dark.png': 'screenshot-diary-dark.png',
  'diary-mobile-light.png': 'screenshot-diary-mobile-light.png',
  'diary-mobile-dark.png': 'screenshot-diary-mobile-dark.png',
  'photos-desktop-light.png': 'screenshot-photos-light.png',
  'photos-desktop-dark.png': 'screenshot-photos-dark.png',
  'photos-mobile-light.png': 'screenshot-photos-mobile-light.png',
  'photos-mobile-dark.png': 'screenshot-photos-mobile-dark.png',
  'spots-desktop-light.png': 'screenshot-spots-light.png',
  'spots-desktop-dark.png': 'screenshot-spots-dark.png',
  'spots-mobile-light.png': 'screenshot-spots-mobile-light.png',
  'spots-mobile-dark.png': 'screenshot-spots-mobile-dark.png',
  'calendar-desktop-light.png': 'screenshot-calendar-light.png',
  'calendar-desktop-dark.png': 'screenshot-calendar-dark.png',
  'calendar-mobile-light.png': 'screenshot-calendar-mobile-light.png',
  'calendar-mobile-dark.png': 'screenshot-calendar-mobile-dark.png',
  'dialog-leg-desktop-light.png': 'screenshot-dialog-leg-light.png',
  'dialog-leg-desktop-dark.png': 'screenshot-dialog-leg-dark.png',
  'dialog-leg-mobile-light.png': 'screenshot-dialog-leg-mobile-light.png',
  'dialog-leg-mobile-dark.png': 'screenshot-dialog-leg-mobile-dark.png',
  'dialog-budget-pot-desktop-light.png': 'screenshot-dialog-budget-pot-light.png',
  'dialog-budget-pot-desktop-dark.png': 'screenshot-dialog-budget-pot-dark.png',
  'dialog-budget-pot-mobile-light.png': 'screenshot-dialog-budget-pot-mobile-light.png',
  'dialog-budget-pot-mobile-dark.png': 'screenshot-dialog-budget-pot-mobile-dark.png',
  'dialog-packing-desktop-light.png': 'screenshot-dialog-packing-light.png',
  'dialog-packing-desktop-dark.png': 'screenshot-dialog-packing-dark.png',
  'dialog-packing-mobile-light.png': 'screenshot-dialog-packing-mobile-light.png',
  'dialog-packing-mobile-dark.png': 'screenshot-dialog-packing-mobile-dark.png',
  'dialog-spot-create-desktop-light.png': 'screenshot-dialog-spot-create-light.png',
  'dialog-spot-create-desktop-dark.png': 'screenshot-dialog-spot-create-dark.png',
  'dialog-spot-create-mobile-light.png': 'screenshot-dialog-spot-create-mobile-light.png',
  'dialog-spot-create-mobile-dark.png': 'screenshot-dialog-spot-create-mobile-dark.png',
  'map-photos-desktop-light.png': 'screenshot-map-photos-light.png',
  'map-photos-desktop-dark.png': 'screenshot-map-photos-dark.png',
  'map-photos-mobile-light.png': 'screenshot-map-photos-mobile-light.png',
  'map-photos-mobile-dark.png': 'screenshot-map-photos-mobile-dark.png',
};

const ALIAS_COPY_MAP: Record<string, string> = {
  'packing-desktop-light.png': 'lists-desktop-light.png',
  'packing-desktop-dark.png': 'lists-desktop-dark.png',
  'packing-mobile-light.png': 'lists-mobile-light.png',
  'packing-mobile-dark.png': 'lists-mobile-dark.png',
  'settings-account-desktop-light.png': 'settings-desktop-light.png',
  'settings-account-desktop-dark.png': 'settings-desktop-dark.png',
  'settings-account-mobile-light.png': 'settings-mobile-light.png',
  'settings-account-mobile-dark.png': 'settings-mobile-dark.png',
};

function checkAndCopyAlias(screenshotPath: string) {
  const baseName = path.basename(screenshotPath);
  const aliasName = ALIAS_COPY_MAP[baseName];

  if (aliasName) {
    const aliasPath = path.join(path.dirname(screenshotPath), aliasName);
    fs.copyFileSync(screenshotPath, aliasPath);
    console.log(`[Copied alias] ${baseName} -> ${aliasName}`);
  }
}

function syncToLandingIfMapped(screenshotPath: string) {
  const baseName = path.basename(screenshotPath);
  const targetLandingName = LANDING_SYNC_MAP[baseName];

  if (targetLandingName) {
    const landingPath = path.join(
      process.cwd(),
      '..',
      'frontend',
      'public',
      'landing',
      targetLandingName
    );
    fs.mkdirSync(path.dirname(landingPath), { recursive: true });
    fs.copyFileSync(screenshotPath, landingPath);
    console.log(`[Synced to landing] ${baseName} -> ${targetLandingName}`);
  }
}

let cachedGitRepoRoot: string | null = null;

/**
 * Liest den bestehenden Baseline-Buffer von Disk. Falls die Datei im Dateisystem gelöscht wurde
 * (z. B. bei manuellem Vorab-Aufräumen), wird die committete Version aus Git HEAD wiederhergestellt,
 * damit immer ein valider visueller Diff berechnet werden kann.
 */
function getBaselineBuffer(
  screenshotPath: string
): { buffer: Buffer; source: 'disk' | 'git' } | null {
  if (fs.existsSync(screenshotPath)) {
    return { buffer: fs.readFileSync(screenshotPath), source: 'disk' };
  }

  try {
    if (!cachedGitRepoRoot) {
      cachedGitRepoRoot = execFileSync('git', ['rev-parse', '--show-toplevel'], {
        encoding: 'utf-8',
      }).trim();
    }

    const relPath = path.relative(cachedGitRepoRoot, screenshotPath);
    const buffer = execFileSync('git', ['show', `HEAD:${relPath}`], {
      maxBuffer: 30 * 1024 * 1024,
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    return { buffer, source: 'git' };
  } catch {
    return null;
  }
}

interface MapBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Begrenzt Karten-Boxen auf die Bildfläche und entfernt leere Rechtecke.
 */
function normalizeMapBoxes(boxes: MapBox[], width: number, height: number): MapBox[] {
  return boxes
    .map((box) => {
      const x = Math.max(0, Math.min(width, Math.round(box.x)));
      const y = Math.max(0, Math.min(height, Math.round(box.y)));
      const right = Math.max(0, Math.min(width, Math.round(box.x + box.width)));
      const bottom = Math.max(0, Math.min(height, Math.round(box.y + box.height)));
      return { x, y, width: right - x, height: bottom - y };
    })
    .filter((box) => box.width > 0 && box.height > 0);
}

/**
 * Gleicht die Pixel innerhalb der aktuellen Karten-Boxen in img2 an img1 an,
 * damit Kachel-/Canvas-Rauschen dort 0 Diff erzeugt. UI-Overlays (Drawer/Sheet, Header,
 * Navbar, Modals, Floating-Controls), die über der vollflächigen Karte liegen, werden
 * wieder aus der Maske ausgespart, damit echte UI-Fixes dort weiterhin als Diff auffallen.
 * Layout-Änderungen, die die Karte verschieben oder vergrößern/verkleinern, fallen dadurch
 * außerhalb der Maske weiterhin auf. Gibt die Anzahl der maskierten Pixel zurück.
 */
function maskMapRegions(img1: PNG, img2: PNG, mapBoxes: MapBox[], overlayBoxes: MapBox[]): number {
  const mask = new Uint8Array(img1.width * img1.height);

  const paintBox = (box: MapBox, value: 0 | 1) => {
    for (let y = box.y; y < box.y + box.height; y++) {
      for (let x = box.x; x < box.x + box.width; x++) {
        mask[y * img1.width + x] = value;
      }
    }
  };

  for (const box of mapBoxes) {
    paintBox(box, 1);
  }

  // Overlays zuletzt ausschneiden, damit ihre Pixel nie angeglichen werden.
  for (const box of overlayBoxes) {
    paintBox(box, 0);
  }

  let maskedPixels = 0;

  for (let i = 0; i < mask.length; i++) {
    if (mask[i] === 1) {
      maskedPixels++;
      const idx = i * 4;
      img2.data[idx] = img1.data[idx];
      img2.data[idx + 1] = img1.data[idx + 1];
      img2.data[idx + 2] = img1.data[idx + 2];
      img2.data[idx + 3] = img1.data[idx + 3];
    }
  }

  return maskedPixels;
}

async function saveScreenshotIfChanged(
  page: Page,
  screenshotPath: string,
  options: { fullPage?: boolean; maxDiffPixels?: number } = {}
): Promise<{ status: 'created' | 'updated' | 'unchanged'; diffPixels?: number }> {
  // Immer sicherstellen, dass auf Seiten oder Dialogen mit einer Karte alle Kartenkacheln vollständig geladen sind
  await waitForMapTiles(page);
  await page.evaluate(() => document.fonts?.ready).catch(() => {});

  const { fullPage = false, maxDiffPixels } = options;

  // Sicherheitsnetz: Falls Leaflet-Karten auf der Seite gerendert werden, darf NIEMALS ein Screenshot
  // mit unvollständigen, noch ladenden oder fehlenden Kacheln gespeichert werden.
  // Koordinaten: Bei fullPage-Screenshots sind Dokument-Koordinaten nötig (inkl. Scroll-Offset,
  // da Playwright die ganze Seite ab scrollY=0 aufnimmt); bei Viewport-Screenshots gelten
  // Viewport-Koordinaten (ohne Scroll-Offset), da page.screenshot nur den sichtbaren Ausschnitt liefert.
  const mapCheck = await page.evaluate((isFullPage: boolean) => {
    const visibleContainers = Array.from(
      document.querySelectorAll<HTMLElement>('.leaflet-container')
    ).filter((el) => {
      const rect = el.getBoundingClientRect();
      const style = window.getComputedStyle(el);
      return (
        rect.width > 0 &&
        rect.height > 0 &&
        style.visibility !== 'hidden' &&
        style.display !== 'none'
      );
    });

    const toBox = (rect: DOMRect) => ({
      x: rect.left + (isFullPage ? window.scrollX : 0),
      y: rect.top + (isFullPage ? window.scrollY : 0),
      width: rect.width,
      height: rect.height,
    });

    const isVisibleRect = (rect: DOMRect, style: CSSStyleDeclaration) =>
      rect.width > 0 &&
      rect.height > 0 &&
      style.visibility !== 'hidden' &&
      style.display !== 'none';

    const mapBoxes = visibleContainers.map((el) => toBox(el.getBoundingClientRect()));

    // App-Chrome und schwebende Panels, die als Overlay über der vollflächigen Karte liegen.
    const overlayElements = new Set<HTMLElement>(
      document.querySelectorAll<HTMLElement>(
        ['.app-header', '.navbar', '.drawer-panel', '.drawer-tab', '.modal', '.spots-col'].join(',')
      )
    );

    // Generisch alle opaken Flächen außerhalb der Karte einsammeln (Floating-Buttons,
    // Filter-Pills etc.), damit nicht jeder neue Overlay-Baustein manuell ergänzt werden muss.
    const viewportArea = window.innerWidth * window.innerHeight;

    for (const el of document.querySelectorAll<HTMLElement>('body *')) {
      if (el.closest('.leaflet-container')) {
        continue;
      }

      const style = window.getComputedStyle(el);
      const rect = el.getBoundingClientRect();

      if (!isVisibleRect(rect, style)) {
        continue;
      }

      const alphaParts = style.backgroundColor.match(/[\d.]+/g);
      const alpha =
        alphaParts && alphaParts.length === 4
          ? Number.parseFloat(alphaParts[3])
          : alphaParts
            ? 1
            : 0;

      if (alpha < 0.9) {
        continue;
      }

      // Vollflächige Hintergründe/Wrapper überspringen (sonst würde die ganze Karten-Maske
      // wieder gelöscht); echte Chrome-Panels sind bereits über die Selektor-Liste erfasst.
      if (rect.width * rect.height >= 0.9 * viewportArea) {
        continue;
      }

      overlayElements.add(el);
    }

    const overlayBoxes = Array.from(overlayElements)
      .map((el) => {
        const rect = el.getBoundingClientRect();
        const style = window.getComputedStyle(el);
        return isVisibleRect(rect, style) ? toBox(rect) : null;
      })
      .filter((box): box is NonNullable<typeof box> => box !== null);

    if (visibleContainers.length === 0) {
      return { hasMap: false, mapBoxes, overlayBoxes: [] };
    }

    for (const container of visibleContainers) {
      if (container.hasAttribute('data-tiles-loading')) {
        return {
          hasMap: true,
          mapBoxes,
          overlayBoxes,
          error: 'Leaflet-Kartenkacheln laden noch (data-tiles-loading)!',
        };
      }

      const tiles = Array.from(
        container.querySelectorAll<HTMLImageElement>('.leaflet-tile-pane img.leaflet-tile')
      );

      if (tiles.length === 0) {
        return {
          hasMap: true,
          mapBoxes,
          overlayBoxes,
          error: 'Sichtbare Leaflet-Karte hat 0 Kacheln (Kartenmaterial nicht gerendert)!',
        };
      }

      const hasIncomplete = tiles.some(
        (img) =>
          !img.complete ||
          img.naturalWidth === 0 ||
          !img.classList.contains('leaflet-tile-loaded') ||
          parseFloat(window.getComputedStyle(img).opacity || '0') < 0.9
      );

      if (hasIncomplete) {
        return {
          hasMap: true,
          mapBoxes,
          overlayBoxes,
          error:
            'Nicht alle Leaflet-Kartenkacheln wurden vollständig geladen/gerendert oder sind noch transparent!',
        };
      }
    }

    return { hasMap: true, mapBoxes, overlayBoxes };
  }, fullPage);

  if (mapCheck.hasMap && mapCheck.error) {
    throw new Error(
      `[Sicherheitsabbruch] Screenshot '${path.basename(screenshotPath)}' kann nicht gespeichert werden: ${mapCheck.error}`
    );
  }

  // Differenzierte Toleranzen:
  // - Karten-Views mit ermittelbarer Map-Box: Die aktuelle Karten-Region wird in beiden Bildern
  //   maskiert (0 Diff durch Kachel-/Canvas-Rauschen), UI-Overlays werden ausgespart. Für die
  //   verbleibende Fläche gilt die UI-Toleranz (0.3% mobil / 0.6% Desktop, min. 150 px mobil),
  //   damit auch kleine UI-Fixes auf Karten-Views sofort erfasst werden.
  // - Karten-Views ohne ermittelbare Map-Box (Fallback): 2.0% der Gesamtfläche (mobil min. 800 px).
  // - Reine UI-Seiten: Ausbalancierte 0.6% (~12.400 px Full HD) bzw. 0.3% (~987 px Mobile, min. 300 px).
  const newBuffer = await page.screenshot({ fullPage, animations: 'disabled', caret: 'hide' });
  const hasMap = Boolean(mapCheck.hasMap);

  let result: { status: 'created' | 'updated' | 'unchanged'; diffPixels?: number };
  const baselineInfo = getBaselineBuffer(screenshotPath);

  if (!baselineInfo) {
    fs.mkdirSync(path.dirname(screenshotPath), { recursive: true });
    fs.writeFileSync(screenshotPath, newBuffer);
    console.log(`[Created] ${path.basename(screenshotPath)}`);
    result = { status: 'created' };
    const imgNew = PNG.sync.read(newBuffer);
    recordScreenshotComparison({
      baseName: path.basename(screenshotPath),
      status: 'created',
      diffPixels: 0,
      totalPixels: imgNew.width * imgNew.height,
      effectiveMaxDiff: 0,
      hasMap,
      width: imgNew.width,
      height: imgNew.height,
      newBuffer,
    });
  } else {
    try {
      const existingBuffer = baselineInfo.buffer;
      const img1 = PNG.sync.read(existingBuffer);
      const img2 = PNG.sync.read(newBuffer);

      if (img1.width !== img2.width || img1.height !== img2.height) {
        fs.writeFileSync(screenshotPath, newBuffer);
        console.log(`[Updated: dimensions changed] ${path.basename(screenshotPath)}`);
        result = { status: 'updated' };
        recordScreenshotComparison({
          baseName: path.basename(screenshotPath),
          status: 'updated',
          diffPixels: img2.width * img2.height,
          totalPixels: img2.width * img2.height,
          effectiveMaxDiff: 0,
          hasMap,
          width: img2.width,
          height: img2.height,
          existingBuffer,
          newBuffer,
        });
      } else {
        const totalPixels = img1.width * img1.height;
        const mapMaskBoxes = normalizeMapBoxes(mapCheck.mapBoxes ?? [], img1.width, img1.height);
        const overlayMaskBoxes = normalizeMapBoxes(
          mapCheck.overlayBoxes ?? [],
          img1.width,
          img1.height
        );
        const useMapMask = hasMap && mapMaskBoxes.length > 0;
        const maskedPixels = useMapMask
          ? maskMapRegions(img1, img2, mapMaskBoxes, overlayMaskBoxes)
          : 0;
        const comparedPixels = totalPixels - maskedPixels;

        const diff = new PNG({ width: img1.width, height: img1.height });
        const numDiffPixels = pixelmatch(img1.data, img2.data, diff.data, img1.width, img1.height, {
          threshold: 0.2,
        });

        const effectiveMaxDiff =
          maxDiffPixels ??
          (useMapMask
            ? img1.width <= 500
              ? Math.max(150, Math.round(comparedPixels * 0.003))
              : Math.round(comparedPixels * 0.006)
            : hasMap
              ? img1.width <= 500
                ? Math.max(800, Math.round(totalPixels * 0.02))
                : Math.round(totalPixels * 0.02)
              : img1.width <= 500
                ? Math.max(300, Math.round(totalPixels * 0.003))
                : Math.round(totalPixels * 0.006));

        if (numDiffPixels > 0 && process.env.FORCE_SCREENSHOTS) {
          fs.writeFileSync(screenshotPath, newBuffer);
          console.log(
            `[Updated: ${numDiffPixels} px diff (forced)] ${path.basename(screenshotPath)}`
          );
          result = { status: 'updated', diffPixels: numDiffPixels };
        } else if (numDiffPixels > effectiveMaxDiff) {
          fs.writeFileSync(screenshotPath, newBuffer);
          console.log(`[Updated: ${numDiffPixels} px diff] ${path.basename(screenshotPath)}`);
          result = { status: 'updated', diffPixels: numDiffPixels };
        } else {
          // Falls die Datei auf Disk vorab gelöscht wurde, stellen wir sie wieder her
          if (!fs.existsSync(screenshotPath)) {
            fs.mkdirSync(path.dirname(screenshotPath), { recursive: true });
            fs.writeFileSync(screenshotPath, newBuffer);
          }

          console.log(`[Unchanged: ${numDiffPixels} px diff] ${path.basename(screenshotPath)}`);
          result = { status: 'unchanged', diffPixels: numDiffPixels };
        }

        const diffBuffer = numDiffPixels > 0 ? PNG.sync.write(diff) : undefined;
        recordScreenshotComparison({
          baseName: path.basename(screenshotPath),
          status: result.status,
          diffPixels: numDiffPixels,
          totalPixels,
          comparedPixels,
          effectiveMaxDiff,
          hasMap,
          mapMaskBoxes: useMapMask ? mapMaskBoxes : undefined,
          mapOverlayBoxes: useMapMask ? overlayMaskBoxes : undefined,
          width: img1.width,
          height: img1.height,
          existingBuffer,
          newBuffer,
          diffBuffer,
        });
      }
    } catch {
      fs.writeFileSync(screenshotPath, newBuffer);
      console.log(`[Updated: fallback] ${path.basename(screenshotPath)}`);
      result = { status: 'updated' };
    }
  }

  syncToLandingIfMapped(screenshotPath);
  checkAndCopyAlias(screenshotPath);
  return result;
}

async function setupScreenshotMocks(page: Page) {
  // Set fixed clock to SCREENSHOT_REFERENCE_DATE (2026-08-07T10:00:00Z - 1 week before departure)
  await page.clock.setFixedTime(new Date(SCREENSHOT_REFERENCE_DATE));

  // 1. Intercept trip API calls to set start_date and end_date to static mid-August dates
  await page.route('**/api/trips*', async (route) => {
    const response = await route.fetch();
    const json = await response.json();

    if (Array.isArray(json)) {
      for (const t of json) {
        if (t.id === 1) {
          t.start_date = SCREENSHOT_TRIP_DATES.start;
          t.end_date = SCREENSHOT_TRIP_DATES.end;
          t.image_url = '/demo/lissabon.jpg';
        }
      }
    } else if (json && typeof json === 'object') {
      if (json.id === 1) {
        json.start_date = SCREENSHOT_TRIP_DATES.start;
        json.end_date = SCREENSHOT_TRIP_DATES.end;
        json.image_url = '/demo/lissabon.jpg';
      }
    }

    await route.fulfill({ json });
  });

  // 2. Mock weather forecast proxy with 18 days of static realistic summer weather in Lisbon
  await page.route('**/api/weather*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(SCREENSHOT_WEATHER),
    });
  });

  // 2b. Mock region-info proxy (REST Countries / Auswärtiges Amt) for deterministic dashboard screenshots
  await page.route('**/api/trips/*/region-info*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(SCREENSHOT_REGION_INFO),
    });
  });

  // 3. Intercept todos API calls to align due dates with static August timeline
  await page.route('**/api/todos*', async (route) => {
    const response = await route.fetch();
    const json = await response.json();

    if (Array.isArray(json)) {
      for (const item of json) {
        const match = SCREENSHOT_TODOS.find((t) => item.title.includes(t.title.slice(0, 15)));

        if (match) {
          item.due_date = match.due_date;
          item.done = match.done;
        }
      }
    }

    await route.fulfill({ json });
  });

  // 4. Intercept schedule API calls so items align with static August trip days
  await page.route('**/api/schedule*', async (route) => {
    const response = await route.fetch();
    const json = await response.json();

    if (Array.isArray(json)) {
      for (const item of json) {
        const match = SCREENSHOT_SCHEDULE.find((s) => item.title.includes(s.title.slice(0, 15)));

        if (match) {
          item.date = match.date;
          item.time = match.time;
          item.end_time = match.end_time;
        }
      }
    }

    await route.fulfill({ json });
  });

  // 5. Intercept budget expenses & transfers to ensure static August dates
  await page.route('**/api/budget*', async (route) => {
    const url = route.request().url();
    const response = await route.fetch();
    const json = await response.json();

    if (url.includes('/transfers') && Array.isArray(json)) {
      for (const item of json) {
        const match = SCREENSHOT_BUDGET_TRANSFERS.find((t) =>
          item.note?.includes(t.note?.slice(0, 10) ?? '')
        );

        if (match) {
          item.date = match.date;
        }
      }
    } else if (Array.isArray(json)) {
      for (const item of json) {
        const match = SCREENSHOT_BUDGET_EXPENSES.find((e) =>
          item.title.includes(e.title.slice(0, 12))
        );

        if (match) {
          item.date = match.date;
        }
      }
    }

    await route.fulfill({ json });
  });

  // 6. Intercept diary API calls to align dates with static August timeline
  await page.route('**/api/diary*', async (route) => {
    const url = route.request().url();
    const response = await route.fetch();
    const json = await response.json();

    if (url.includes('/comments') && Array.isArray(json)) {
      for (const item of json) {
        item.created_at = '2026-08-14T21:15:00.000Z';
      }
    } else if (Array.isArray(json)) {
      for (const item of json) {
        const match = SCREENSHOT_DIARY.find((d) =>
          item.title?.includes(d.title?.slice(0, 10) ?? '')
        );

        if (match) {
          item.date = match.date;
          item.created_at = match.created_at;
        }
      }
    }

    await route.fulfill({ json });
  });

  // 7. Intercept notes API calls to set static August creation date
  await page.route('**/api/notes*', async (route) => {
    const url = route.request().url();
    const response = await route.fetch();
    const json = await response.json();

    if (url.includes('/comments') && Array.isArray(json)) {
      for (const item of json) {
        item.created_at = '2026-08-05T12:00:00.000Z';
      }
    } else if (Array.isArray(json)) {
      for (const item of json) {
        const match = SCREENSHOT_NOTES.find((n) =>
          item.title?.includes(n.title?.slice(0, 10) ?? '')
        );

        if (match) {
          item.created_at = match.created_at;
          item.updated_at = match.updated_at;
        } else {
          item.created_at = '2026-08-05T11:35:00.000Z';
        }
      }
    }

    await route.fulfill({ json });
  });

  // 8. Intercept spots API calls so accommodation dates and comments align with August timeline
  await page.route('**/api/spots*', async (route) => {
    const url = route.request().url();
    const response = await route.fetch();
    const json = await response.json();

    if (url.includes('/comments') && Array.isArray(json)) {
      for (const item of json) {
        item.created_at = '2026-08-06T14:15:00.000Z';
      }
    } else if (Array.isArray(json)) {
      for (const item of json) {
        if (item.category === 'Unterkunft' || item.start_date) {
          item.start_date = SCREENSHOT_TRIP_DATES.start;
          item.end_date = SCREENSHOT_TRIP_DATES.end;
        }
      }
    }

    await route.fulfill({ json });
  });

  // 9. Intercept ideas/excursions comments to set static August dates
  await page.route('**/api/ideas*', async (route) => {
    const url = route.request().url();
    const response = await route.fetch();
    const json = await response.json();

    if (url.includes('/comments') && Array.isArray(json)) {
      for (const item of json) {
        item.created_at = '2026-08-06T16:00:00.000Z';
      }
    }

    await route.fulfill({ json });
  });

  // 10. Intercept tracks to ensure static August dates
  await page.route('**/api/**/tracks*', async (route) => {
    const response = await route.fetch();
    const json = await response.json();

    if (Array.isArray(json)) {
      for (const item of json) {
        item.started_at = '2026-08-15T18:30:00.000Z';
        item.ended_at = '2026-08-15T19:45:00.000Z';
      }
    }

    await route.fulfill({ json });
  });

  // 11. Mock places search for spot creation dialog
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

  // 12. Mock attachments for map-photos view
  await page.route('**/api/attachments*', async (route) => {
    const url = route.request().url();

    if (url.includes('trip_id=')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: 101,
            url: '/demo/spot-hotel-alfama.jpg',
            original_name: 'Hotel Alfama Innenhof.jpg',
            mime_type: 'image/jpeg',
            created_at: '2026-08-14T16:00:00Z',
          },
          {
            id: 102,
            url: '/demo/spot-santa-luzia.jpg',
            original_name: 'Miradouro Santa Luzia Azulejos.jpg',
            mime_type: 'image/jpeg',
            created_at: '2026-08-15T10:30:00Z',
          },
          {
            id: 103,
            url: '/demo/spot-castelo-de-sao-jorge.jpg',
            original_name: 'Ausblick vom Castelo.jpg',
            mime_type: 'image/jpeg',
            created_at: '2026-08-15T14:00:00Z',
          },
          {
            id: 104,
            url: '/demo/spot-time-out-market.jpg',
            original_name: 'Time Out Market Petiscos.jpg',
            mime_type: 'image/jpeg',
            created_at: '2026-08-15T19:30:00Z',
          },
          {
            id: 105,
            url: '/demo/spot-torre-de-belem.jpg',
            original_name: 'Torre de Belém Sonnenuntergang.jpg',
            mime_type: 'image/jpeg',
            created_at: '2026-08-16T11:00:00Z',
          },
        ]),
      });
      return;
    }

    const response = await route.fetch();
    await route.fulfill({ response });
  });

  await page.addInitScript(() => {
    (window as unknown as Record<string, unknown>).__REISOTOR_EXIF_MAP__ = {
      '/demo/spot-hotel-alfama.jpg': {
        latitude: 38.7125,
        longitude: -9.1298,
        dateTime: new Date('2026-08-14T16:00:00Z'),
      },
      '/demo/spot-santa-luzia.jpg': {
        latitude: 38.7116,
        longitude: -9.1302,
        dateTime: new Date('2026-08-15T10:30:00Z'),
      },
      '/demo/spot-castelo-de-sao-jorge.jpg': {
        latitude: 38.7139,
        longitude: -9.1334,
        dateTime: new Date('2026-08-15T14:00:00Z'),
      },
      '/demo/spot-time-out-market.jpg': {
        latitude: 38.7069,
        longitude: -9.1459,
        dateTime: new Date('2026-08-15T19:30:00Z'),
      },
      '/demo/spot-torre-de-belem.jpg': {
        latitude: 38.6916,
        longitude: -9.216,
        dateTime: new Date('2026-08-16T11:00:00Z'),
      },
    };
  });
}

async function applyScreenshotStyles(page: Page) {
  await page.addStyleTag({
    content: `
      .demo-banner,
      .pwa-pill,
      .dev-badge,
      .environment-badge,
      #splash,
      .splash {
        display: none !important;
      }
      .app-header.non-prod {
        border-bottom: none !important;
        box-shadow: none !important;
      }
      .leaflet-container,
      .leaflet-container *,
      .leaflet-container *::before,
      .leaflet-container *::after {
        transition: none !important;
        animation: none !important;
      }
      .leaflet-tile.leaflet-tile-loaded {
        opacity: 1 !important;
      }
    `,
  });
}

const VIEWS = [
  { slug: 'dashboard', path: '/' },
  { slug: 'trips', path: '/trips' },
  { slug: 'packing', path: '/listen?tab=packing' },
  { slug: 'todo', path: '/listen?tab=todo' },
  { slug: 'shopping', path: '/listen?tab=shopping' },
  { slug: 'spots', path: '/excursions?group=category' },
  { slug: 'tour', path: '/excursions?group=tours#excursion-3' },
  { slug: 'tracks', path: '/excursions?group=tracks' },
  { slug: 'map-photos', path: '/excursions?group=category' },
  { slug: 'calendar', path: '/calendar' },
  { slug: 'budget', path: '/budget' },
  { slug: 'notes', path: '/notes' },
  { slug: 'diary', path: '/diary' },
  { slug: 'photos', path: '/photos' },
  { slug: 'settings-account', path: '/settings?tab=account' },
  { slug: 'settings-users', path: '/settings?tab=users' },
  { slug: 'settings-app', path: '/settings?tab=app' },
  { slug: 'settings-trip', path: '/settings?tab=trip' },
  { slug: 'settings-notifications', path: '/settings?tab=notifications' },
  { slug: 'settings-about', path: '/settings?tab=about' },
];

interface DialogSpec {
  slug: string;
  path: string;
  open: (page: Page) => Promise<void>;
  waitSelector: string;
}

const DIALOGS: DialogSpec[] = [
  {
    slug: 'dialog-trip',
    path: '/trips',
    open: async (page) => {
      const btn = page.locator('.trip-card').first().locator('.edit-btn');
      await btn.scrollIntoViewIfNeeded();
      await btn.click();
    },
    waitSelector: '.modal:has-text("Urlaub bearbeiten"), .trip-form',
  },
  {
    slug: 'dialog-create-user',
    path: '/settings?tab=users',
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
    open: async (page) => {
      const card = page.locator('.spot-card').first();
      await card.waitFor({ state: 'visible', timeout: 15000 });
      const titleBtn = card.locator('.spot-card-title-btn').first();
      await titleBtn.scrollIntoViewIfNeeded();
      await titleBtn.click();
      const btn = page
        .locator(
          '.spot-detail-view .spot-edit-btn, .spot-detail-view button[aria-label*="bearbeiten"]'
        )
        .first();
      await btn.waitFor({ state: 'visible', timeout: 10000 });
      await btn.click();
    },
    waitSelector: '.modal:has-text("Spot bearbeiten")',
  },
  {
    slug: 'dialog-spot-create',
    path: '/excursions?group=category',
    open: async (page) => {
      const addBtn = page
        .locator(
          'button[aria-label="Neuer Spot"]:visible, button[title="Neuer Spot"]:visible, button:has-text("Neuer Spot"):visible'
        )
        .first();
      await addBtn.waitFor({ state: 'visible', timeout: 15000 });
      await addBtn.click();
      const modal = page.locator('.modal:has-text("Neuer Spot")');
      await modal.waitFor({ state: 'visible', timeout: 10000 });
      const searchInput = modal.locator('.location-picker-input');
      await searchInput.fill('Pastéis de Belém');
      await page
        .locator('.location-result-item')
        .first()
        .waitFor({ state: 'visible', timeout: 10000 });
      await page.waitForTimeout(400);
    },
    waitSelector: '.modal:has-text("Neuer Spot")',
  },
  {
    slug: 'dialog-tour',
    path: '/excursions?group=tours#excursion-3',
    open: async (page) => {
      const editBtn = page.locator('.tour-edit-btn').first();
      await editBtn.waitFor({ state: 'visible', timeout: 15000 });
      await editBtn.scrollIntoViewIfNeeded();
      await editBtn.click();
    },
    waitSelector: '.modal:has-text("Tour bearbeiten")',
  },
  {
    slug: 'dialog-leg',
    path: '/excursions?group=tours#excursion-3',
    open: async (page) => {
      const legPill = page.locator('.tour-leg-pill[aria-label*="Hotel Alfama"]').first();
      await legPill.waitFor({ state: 'visible', timeout: 15000 });
      await legPill.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'center' }));
      await page.waitForTimeout(200);
      await legPill.click({ force: true });
    },
    waitSelector: '.modal:has-text("Teilstrecke:"), .leg-form',
  },
  {
    slug: 'dialog-track',
    path: '/excursions?group=tracks',
    open: async (page) => {
      const btn = page.locator('[aria-label="Aufzeichnung bearbeiten"]').first();
      await btn.waitFor({ state: 'visible', timeout: 15000 });
      await btn.scrollIntoViewIfNeeded();
      await btn.click();
    },
    waitSelector: '.modal:has-text("Aufzeichnung bearbeiten")',
  },
  {
    slug: 'dialog-todo',
    path: '/listen?tab=todo',
    open: async (page) => {
      await page.locator('.todo-page').waitFor({ state: 'visible', timeout: 15000 });
      const item = page.locator('.checkable-list-item').first();
      await item.waitFor({ state: 'visible', timeout: 15000 });
      const btn = item.locator('.edit-btn');
      await btn.scrollIntoViewIfNeeded();
      await btn.click();
    },
    waitSelector: '.modal:has-text("Aufgabe bearbeiten")',
  },
  {
    slug: 'dialog-packing',
    path: '/listen?tab=packing',
    open: async (page) => {
      await page.locator('.packing-page').waitFor({ state: 'visible', timeout: 15000 });
      const item = page.locator('.checkable-list-item').first();
      await item.waitFor({ state: 'visible', timeout: 15000 });
      const btn = item.locator('.edit-btn');
      await btn.scrollIntoViewIfNeeded();
      await btn.click();
    },
    waitSelector: '.modal:has-text("Gegenstand bearbeiten")',
  },
  {
    slug: 'dialog-shopping',
    path: '/listen?tab=shopping',
    open: async (page) => {
      await page.locator('.shopping-page').waitFor({ state: 'visible', timeout: 15000 });
      const item = page.locator('.checkable-list-item').first();
      await item.waitFor({ state: 'visible', timeout: 15000 });
      const btn = item.locator('.edit-btn');
      await btn.scrollIntoViewIfNeeded();
      await btn.click();
    },
    waitSelector: '.modal:has-text("Artikel bearbeiten")',
  },
  {
    slug: 'dialog-budget-pot',
    path: '/budget',
    open: async (page) => {
      const btn = page.locator('button:has-text("Budget anlegen")').first();
      await btn.waitFor({ state: 'visible', timeout: 15000 });
      await btn.scrollIntoViewIfNeeded();
      await btn.click();
    },
    waitSelector: '.modal:has-text("Budget anlegen")',
  },
  {
    slug: 'dialog-budget-expense',
    path: '/budget',
    open: async (page) => {
      const btn = page.getByRole('button', { name: /Ausgabe.*eintragen/i }).first();
      await btn.waitFor({ state: 'visible', timeout: 15000 });
      await btn.scrollIntoViewIfNeeded();
      await btn.click();
    },
    waitSelector: '.modal:has-text("Ausgabe eintragen")',
  },
  {
    slug: 'dialog-budget-transfer',
    path: '/budget',
    open: async (page) => {
      const btn = page.locator('button:has-text("Überweisung eintragen")').first();
      await btn.waitFor({ state: 'visible', timeout: 15000 });
      await btn.scrollIntoViewIfNeeded();
      await btn.click();
    },
    waitSelector: '.modal:has-text("Überweisung eintragen")',
  },
  {
    slug: 'dialog-schedule',
    path: '/calendar',
    open: async (page) => {
      const btn = page
        .locator(
          '.calendar-drawer-content button:has-text("Neu"), .calendar-controls button:has-text("Neu"), button:has-text("Neu")'
        )
        .first();
      await btn.waitFor({ state: 'visible', timeout: 15000 });
      await btn.scrollIntoViewIfNeeded();
      await btn.click();
    },
    waitSelector: '.modal:has-text("Termin anlegen")',
  },
  {
    slug: 'dialog-note',
    path: '/notes',
    open: async (page) => {
      const card = page.locator('.note-card').first();
      await card.waitFor({ state: 'visible', timeout: 15000 });
      const btn = card.locator('.edit-btn');
      await btn.scrollIntoViewIfNeeded();
      await btn.click();
    },
    waitSelector: '.modal:has-text("Notiz bearbeiten")',
  },
  {
    slug: 'dialog-diary',
    path: '/diary',
    open: async (page) => {
      const entry = page.locator('.entries .entry').first();
      await entry.waitFor({ state: 'visible', timeout: 15000 });
      const btn = entry.locator('.edit-btn');
      await btn.scrollIntoViewIfNeeded();
      await btn.click();
    },
    waitSelector: '.modal:has-text("Eintrag bearbeiten")',
  },
];

const VIEWPORTS = [
  { name: 'desktop', width: 1920, height: 1080 },
  { name: 'mobile', width: 390, height: 844 },
];

const THEMES = ['light', 'dark'] as const;

test.use({
  timezoneId: 'UTC',
  locale: 'de-DE',
});

test.describe('Generate Clean Production Baseline Screenshots (Full HD)', () => {
  test.beforeEach(async ({ page }) => {
    await page.request.put('/api/users/me/icon-settings', {
      data: {
        settings: {
          groups: { navigation: 'icons', categories: 'emoji', weather: 'icons' },
          variants: { navigation: 'outline', categories: 'outline', weather: 'outline' },
          navColored: true,
          colorizeWeather: true,
          colorizeCategories: true,
        },
      },
    });
  });

  test.afterAll(() => {
    generateScreenshotHtmlReport();
  });

  test('Capture screenshots for view: login', async ({ browser }) => {
    test.setTimeout(90000);
    const context = await browser.newContext({
      storageState: undefined,
      locale: 'de-DE',
      timezoneId: 'UTC',
    });
    const page = await context.newPage();
    await setupScreenshotMocks(page);

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await forceFontDisplayBlock(page);
      await page.goto('/login');
      await page.locator('.login-page').waitFor({ state: 'visible', timeout: 15000 });
      await applyScreenshotStyles(page);

      for (const theme of THEMES) {
        await page.emulateMedia({ colorScheme: theme });
        await page.evaluate((t) => {
          localStorage.setItem('reisotor-theme', t);
          document.documentElement.setAttribute('data-theme', t);
        }, theme);
        await page.waitForTimeout(400);

        const screenshotPath = path.join(
          process.cwd(),
          '..',
          'docs',
          'screenshots',
          `login-${vp.name}-${theme}.png`
        );

        await saveScreenshotIfChanged(page, screenshotPath, { fullPage: false });
      }
    }

    await context.close();
  });

  for (const view of VIEWS) {
    test(`Capture screenshots for view: ${view.slug}`, async ({ page }) => {
      test.setTimeout(90000);
      await setupScreenshotMocks(page);

      for (const vp of VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await forceFontDisplayBlock(page);

        // Pre-configure localStorage before navigation:
        // - Close calendar drawer on all desktop views except calendar (including dashboard)
        // - Open calendar drawer on calendar view on desktop, pulled to 1/3 screen width (640px)
        // - Set spots drawer width to half of viewport on desktop (960px for 1920px Full HD) for all spots/tour/tracks views
        await page.addInitScript(
          ({ slug, isDesktop }) => {
            if (slug === 'calendar' && isDesktop) {
              localStorage.setItem('reisotor-drawer-calendar-open', 'true');
              localStorage.setItem('reisotor-drawer-calendar-width', '640');
            } else {
              localStorage.setItem('reisotor-drawer-calendar-open', 'false');
            }

            if (
              isDesktop &&
              (slug === 'spots' || slug === 'tour' || slug === 'tracks' || slug === 'map-photos')
            ) {
              localStorage.setItem('reisotor-spots-col-width', '960');
            } else if (!isDesktop) {
              localStorage.setItem('reisotor-spots-col-width', '380');

              if (slug === 'map-photos') {
                localStorage.setItem('reisotor-spots-sheet-state', 'collapsed');
              }
            }
          },
          { slug: view.slug, isDesktop: vp.name === 'desktop' }
        );

        const targetPath =
          view.slug === 'calendar' && vp.name === 'desktop' ? '/listen?tab=todo' : view.path;
        await page.goto(targetPath);
        await waitForAppReady(page);
        await waitForMapTiles(page);

        // Ensure Calendar drawer is closed on non-calendar desktop views if it was already open
        if (vp.name === 'desktop' && view.slug !== 'calendar') {
          const calendarTab = page.locator('.drawer-tab[aria-label*="Kalender"]');

          if (
            (await calendarTab.count()) > 0 &&
            (await calendarTab.getAttribute('aria-expanded')) === 'true'
          ) {
            await calendarTab.click();
            await page.waitForTimeout(300);
          }
        }

        // Ensure Calendar drawer is open on desktop calendar screenshot and wait for content
        if (vp.name === 'desktop' && view.slug === 'calendar') {
          const calendarTab = page.locator('.drawer-tab[aria-label*="Kalender"]');

          if (
            (await calendarTab.count()) > 0 &&
            (await calendarTab.getAttribute('aria-expanded')) !== 'true'
          ) {
            await calendarTab.click();
            await page.waitForTimeout(300);
          }

          await page.locator('.drawer-panel').waitFor({ state: 'visible', timeout: 15_000 });
          await page.locator('.todo-page').waitFor({ state: 'visible', timeout: 15_000 });
        }

        // Dashboard view specific preparation: wait until mocked region-info (inkl. Reisehinweis) is rendered
        if (view.slug === 'dashboard') {
          await page.locator('.region-details').waitFor({ state: 'visible', timeout: 10_000 });
        }

        // Photos view specific preparation: wait for photo tiles and loaded images
        if (view.slug === 'photos') {
          await page.locator('.photo-tile').first().waitFor({ state: 'visible', timeout: 15_000 });
          await page
            .evaluate(async () => {
              const imgs = Array.from(document.querySelectorAll<HTMLImageElement>('.photo-img'));
              await Promise.all(
                imgs.map((img) => {
                  if (img.complete && img.naturalWidth > 0) {
                    return Promise.resolve();
                  }

                  return new Promise<void>((resolve) => {
                    const done = () => resolve();
                    img.addEventListener('load', done, { once: true });
                    img.addEventListener('error', done, { once: true });
                    setTimeout(done, 5000);
                  });
                })
              );
            })
            .catch(() => {});
        }

        // Calendar view specific preparation: focus "Urlaub" instead of "Heute" (Requirement: Urlaub focused in August)
        if (view.slug === 'calendar') {
          const vacationBtn = page
            .locator('.jump-row button')
            .filter({ hasText: 'Urlaub' })
            .first();
          await vacationBtn.waitFor({ state: 'visible', timeout: 15_000 });
          await vacationBtn.click();
          await page
            .locator('.jump-row button.is-active')
            .filter({ hasText: 'Urlaub' })
            .first()
            .waitFor({ state: 'visible', timeout: 5_000 });
          await page.waitForTimeout(400);
        }

        // Spots / Tour / Tracks / Map-Photos view specific preparation: wait for spots drawer & map container to be visible
        if (
          view.slug === 'spots' ||
          view.slug === 'tour' ||
          view.slug === 'tracks' ||
          view.slug === 'map-photos'
        ) {
          await page.locator('.spots-col').waitFor({ state: 'visible', timeout: 15_000 });
          await page.locator('.leaflet-container').waitFor({ state: 'visible', timeout: 15_000 });
          await waitForMapTiles(page);
        }

        // Map-Photos view specific preparation: trigger map focus on all photos
        if (view.slug === 'map-photos') {
          const focusBtn = page
            .locator('.fit-btn.focus-btn, button[aria-label*="Kartenausschnitt & Ausrichtung"]')
            .first();

          if (await focusBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
            await focusBtn.click();
            const photoItem = page.locator(
              '.focus-picker-menu button:has-text("Alle Fotos mit Standort"), .dropdown-item:has-text("Alle Fotos mit Standort")'
            );
            await photoItem.waitFor({ state: 'visible', timeout: 5000 });
            await photoItem.click();
          }

          await page
            .locator('.photo-map-pin')
            .first()
            .waitFor({ state: 'visible', timeout: 10000 })
            .catch(() => {});
          await waitForMapTiles(page);
        }

        // Tour view specific preparation: trigger map focus on tour & wait for serpentine path & Leaflet settle
        if (view.slug === 'tour') {
          const tourCard = page.locator('.tour-group-card').filter({ hasText: 'Panoramatour' });
          const showOnMapBtn = tourCard.locator('.show-on-map-btn');

          if (await showOnMapBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
            await showOnMapBtn.click();
          }

          await page
            .locator('.tour-station-line path')
            .first()
            .waitFor({ state: 'visible', timeout: 5000 })
            .catch(() => {});
          await waitForMapTiles(page);
        }

        await applyScreenshotStyles(page);

        for (const theme of THEMES) {
          await page.emulateMedia({ colorScheme: theme });
          await page.evaluate((t) => {
            localStorage.setItem('reisotor-theme', t);
            document.documentElement.setAttribute('data-theme', t);
          }, theme);
          await page.waitForTimeout(400);
          await waitForMapTiles(page);

          const screenshotPath = path.join(
            process.cwd(),
            '..',
            'docs',
            'screenshots',
            `${view.slug}-${vp.name}-${theme}.png`
          );

          await saveScreenshotIfChanged(page, screenshotPath, { fullPage: false });
        }
      }
    });
  }

  for (const dlg of DIALOGS) {
    test(`Capture screenshots for dialog: ${dlg.slug}`, async ({ page }) => {
      test.setTimeout(90000);
      await setupScreenshotMocks(page);

      for (const vp of VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await forceFontDisplayBlock(page);

        await page.addInitScript(
          ({ isDesktop, isScheduleDlg }) => {
            if (isScheduleDlg && isDesktop) {
              localStorage.setItem('reisotor-drawer-calendar-open', 'true');
              localStorage.setItem('reisotor-drawer-calendar-width', '640');
            } else {
              localStorage.setItem('reisotor-drawer-calendar-open', 'false');
            }

            if (isDesktop) {
              localStorage.setItem('reisotor-spots-col-width', '960');
            } else {
              localStorage.setItem('reisotor-spots-col-width', '380');
              localStorage.setItem('reisotor-spots-sheet-state', 'half');
            }
          },
          { isDesktop: vp.name === 'desktop', isScheduleDlg: dlg.slug === 'dialog-schedule' }
        );

        const targetPath =
          dlg.slug === 'dialog-schedule' && vp.name === 'desktop' ? '/listen?tab=todo' : dlg.path;
        await page.goto(targetPath);
        await waitForAppReady(page);
        await waitForMapTiles(page);

        // Ensure Calendar drawer state on desktop
        if (vp.name === 'desktop') {
          const calendarTab = page.locator('.drawer-tab[aria-label*="Kalender"]');

          if (dlg.slug === 'dialog-schedule') {
            if (
              (await calendarTab.count()) > 0 &&
              (await calendarTab.getAttribute('aria-expanded')) !== 'true'
            ) {
              await calendarTab.click();
              await page.waitForTimeout(300);
            }
          } else if (
            (await calendarTab.count()) > 0 &&
            (await calendarTab.getAttribute('aria-expanded')) === 'true'
          ) {
            await calendarTab.click();
            await page.waitForTimeout(300);
          }
        }

        await applyScreenshotStyles(page);

        // Open the dialog
        await dlg.open(page);
        await page.locator(dlg.waitSelector).first().waitFor({ state: 'visible', timeout: 15_000 });
        await page.waitForTimeout(400);
        await waitForMapTiles(page);

        for (const theme of THEMES) {
          await page.emulateMedia({ colorScheme: theme });
          await page.evaluate((t) => {
            localStorage.setItem('reisotor-theme', t);
            document.documentElement.setAttribute('data-theme', t);
          }, theme);
          await page.waitForTimeout(300);
          await waitForMapTiles(page);

          const screenshotPath = path.join(
            process.cwd(),
            '..',
            'docs',
            'screenshots',
            `${dlg.slug}-${vp.name}-${theme}.png`
          );

          await saveScreenshotIfChanged(page, screenshotPath, { fullPage: false });
        }
      }
    });
  }

  test('Capture screenshots for landing page', async ({ page }) => {
    test.setTimeout(180000);
    await page.clock.setFixedTime(new Date(SCREENSHOT_REFERENCE_DATE));
    await forceFontDisplayBlock(page);

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/landing.html');
      await page.waitForTimeout(500);

      await applyScreenshotStyles(page);

      for (const theme of THEMES) {
        await page.emulateMedia({ colorScheme: theme });
        await page.evaluate((t) => {
          localStorage.setItem('reisotor-theme', t);
          document.documentElement.setAttribute('data-theme', t);
        }, theme);
        await page.waitForTimeout(300);

        const screenshotPath = path.join(
          process.cwd(),
          '..',
          'docs',
          'screenshots',
          `landing-${vp.name}-${theme}.png`
        );

        await saveScreenshotIfChanged(page, screenshotPath, { fullPage: false });
      }
    }
  });
});
