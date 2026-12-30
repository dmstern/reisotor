import { test, expect, type Page } from '@playwright/test';
import { VIEWPORTS } from './helpers/layout';

// Regressionstest für einen real gemeldeten Bug (Nutzer-Feedback per Video-Vergleich mit Google
// Maps): das mobile Spots-Bottom-Sheet (ExcursionsView.vue) reagierte bei einem kurzen, schnellen
// Wisch (Flick) auf den Anfasser nicht wie erwartet mit einem Wechsel in den nächsten Zustand,
// sondern "poppte" beim Loslassen zurück auf den Ausgangszustand - closestSheetState() entschied
// bisher ausschließlich nach der End-Position (nächster von drei Höhen-Zuständen), eine kurze
// Wisch-Distanz landete dadurch fast immer wieder beim Start. Fix: resolveSheetTargetState() im
// Script erkennt jetzt zusätzlich die Zieh-Geschwindigkeit (dragFlickVelocity()) und schaltet bei
// einem knackigen Flick unabhängig von der Distanz einen Zustand weiter - wie bei Google Maps.

// Deterministischer Flick auf den Anfasser: Alle Pointer-Events werden synchron innerhalb eines
// einzigen page.evaluate() abgesetzt, damit die performance.now()-Abstände zwischen den Samples
// (sub-Millisekunde) unabhängig von CDP-Roundtrips und langsamen CI-Runnern konstant klein bleiben.
// Der frühere Echt-Maus-Ablauf (mouse.down()/mouse.move() als getrennte Roundtrips) konnte auf
// belasteten CI-Runnern das 120ms-Fenster von FLICK_SAMPLE_WINDOW_MS reißen, wodurch das Down-Sample
// herausfiel und dragFlickVelocity() 0 lieferte.
async function flickSheetHandle(page: Page, deltaY: number) {
  const handle = page.locator('.sheet-handle');
  const box = await handle.boundingBox();

  if (!box) {
    throw new Error('sheet-handle nicht sichtbar');
  }

  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;

  await page.evaluate(
    ({ x, y, deltaY }) => {
      const target = document.querySelector('.sheet-handle');

      if (!target) {
        throw new Error('sheet-handle nicht sichtbar');
      }

      const init = {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        isPrimary: true,
        button: 0,
        buttons: 1,
        clientX: x,
        clientY: y,
      };

      target.dispatchEvent(new PointerEvent('pointerdown', init));
      window.dispatchEvent(new PointerEvent('pointermove', { ...init, clientY: y + deltaY }));
      window.dispatchEvent(
        new PointerEvent('pointerup', { ...init, buttons: 0, clientY: y + deltaY })
      );
    },
    { x, y, deltaY }
  );
}

test.describe('Mobile Spots-Sheet: knackiger Flick schaltet einen Zustand weiter statt zurückzupoppen', () => {
  test.use({ viewport: VIEWPORTS.mobile });

  test('kurzer, schneller Wisch nach oben am Anfasser wechselt von "angeschnitten" auf "voll"', async ({
    page,
  }) => {
    await page.goto('/excursions');
    const sheet = page.locator('.spots-col');
    await expect(sheet).toBeVisible();
    await expect(sheet).not.toHaveClass(/full/);
    await expect(sheet).not.toHaveClass(/collapsed/);

    // Kurze Distanz (30px, deutlich weniger als die Hälfte des Abstands zwischen "angeschnitten"
    // und "voll" und unter der 48px-Stufendistanz SHEET_STEP_DRAG_DISTANCE_PX). Reine
    // Positions-Logik (closestSheetState) würde bei 30px beim Ausgangszustand bleiben, nur die
    // Geschwindigkeits-Erkennung (dragFlickVelocity) schaltet trotzdem weiter.
    await flickSheetHandle(page, -30);

    await expect(sheet).toHaveClass(/full/);
  });

  test('kurzer, schneller Wisch nach unten am Anfasser wechselt von "voll" auf "angeschnitten"', async ({
    page,
  }) => {
    await page.goto('/excursions');
    const sheet = page.locator('.spots-col');
    await expect(sheet).toBeVisible();

    // Erst per Stufen-Button auf "voll" bringen (deterministischer Ausgangspunkt als ein zweiter Flick).
    await page.getByRole('button', { name: 'Spots-Liste weiter hochschieben' }).click();
    await expect(sheet).toHaveClass(/full/);
    // Die Höhen-Transition (0.3s) muss erst abgeschlossen sein, bevor die Anfasser-Position unten
    // gemessen wird - sonst greift boundingBox() eine noch mitten in der Animation befindliche
    // (und damit gleich wieder überholte) Zwischenposition ab.
    await page.waitForTimeout(400);

    // 30px nach unten bleibt unter der 48px-Stufendistanz, nur der Flick (Geschwindigkeit) zählt.
    await flickSheetHandle(page, 30);

    await expect(sheet).not.toHaveClass(/full/);
    await expect(sheet).not.toHaveClass(/collapsed/);
  });
});
