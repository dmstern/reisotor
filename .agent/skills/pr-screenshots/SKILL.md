---
name: pr-screenshots
description: >-
  Erstellt Baseline-Screenshots (`docs/screenshots/`), den interaktiven
  HTML-Diff-Report (`e2e/.tmp/screenshot-diffs/index.html`) oder temporäre
  Scratch-Screenshots für PRs. NUR auf ausdrückliche Nutzer-Aufforderung
  aktivieren (z. B. „Aktualisiere die Screenshots“, „Erstelle
  Vorher-/Nachher-Screenshots“, „Baseline-Screenshots generieren“,
  „HTML-Diff-Report“) — niemals automatisch ausführen.
---

# PR-Screenshots & Visueller Diff-Report (On-Demand)

## Strikte Schutzregeln

1. **Keine automatischen Screenshots im Standard-Workflow:** Screenshots (weder Baseline-Updates noch Scratch-Screenshots) dürfen **niemals automatisch oder unaufgefordert** angefertigt werden, sondern ausschließlich auf explizite Aufforderung der Nutzerin / des Nutzers.
2. **Kein Selbst-Inspizieren von Bilddateien:** Wenn der Nutzer Screenshots anfordert, erzeugt der Agent diese, legt sie ab und verlinkt sie per Markdown (`![Label](URL)` ohne Backticks um die URL) im Chat oder Walkthrough. Der Agent ruft **niemals `read` / `view_file` / `read_file` auf Bilddateien auf** (~4.000 multimodale Tokens pro Bild). Die visuelle Prüfung erfolgt rein durch das menschliche Auge.
3. **Baseline-Disziplin:** In `docs/screenshots/` niemals willkürliche neue Dateinamen erfinden oder blind ablegen.

---

## Workflow A: Baseline-Screenshots (`docs/screenshots/`) & HTML-Diff-Report

Bilden den aktuellen Stand aller relevanten Ansichten der gesamten App im Git-Repo ab (`<view>-desktop-light.png` etc.) und spiegeln Landingpage-relevante Baselines automatisch nach `frontend/public/landing/`.

### Befehle

- **Alle Ansichten generieren:**
  ```bash
  npm run generate:screenshots
  ```
- **Einzelne Ansicht isoliert generieren:**
  ```bash
  cd e2e && SCREENSHOT_MODE=1 E2E_PROD_MODE=1 INCLUDE_MANUAL=1 npx -y playwright test tests/tools/generate-baseline-screenshots.manual.spec.ts -g "<view>"
  ```
- **Alle Abweichungen (> 0 px) bedingungslos als neue Baseline speichern:**
  ```bash
  FORCE_SCREENSHOTS=1 npm run generate:screenshots
  ```

### Diff-Report & Schwellwerte

- **Interaktiver HTML-Diff-Report (`e2e/.tmp/screenshot-diffs/index.html`):** Nach jedem Lauf wird automatisch ein lokaler visueller Diff-Report erzeugt und der `file://`-Pfad im Terminal ausgegeben:
  - **3-Spalten-Gegenüberstellung:** _Vorher (Baseline / Git HEAD)_ | _Diff (Pixelmatch mit roten Markierungen)_ | _Nachher (Neu)_.
  - **Metriken & Filter:** Zeigt geänderte Pixel und Prozentabweichung pro Screenshot sowie Filter-Tabs (_Aktualisiert_, _Unter Schwelle_, _Identisch_, _Neu angelegt_).
- **Differenzierte Schwellwerte:** Normale UI-Ansichten nutzen feine Schwellen (~0.6 % Desktop, ~0.3 % Mobile für Text- und Layout-Änderungen), während Leaflet-Kartenansichten (`spots`, `tour`, `tracks`, Map-Dialoge) dynamisch erkannt und mit 2.0 % Toleranz vor OSM-Kachel- und Canvas-Anti-Aliasing-Rauschen geschützt werden.
- **Git-HEAD-Fallback:** Selbst wenn Baseline-Dateien lokal vor der Generierung gelöscht wurden, lädt der Generator das bisherige Bild per `git show HEAD:<pfad>` direkt aus Git, sodass der Report stets einen validen Vorher/Nachher-Pixelvergleich ermöglicht.
- **PR-Einbindung:** Im PR per Markdown verlinken (`![Label](URL)` ohne Backticks um die URL).

---

## Workflow B: Temporäre Scratch-Screenshots (Detail-/Sonderfälle)

Ist eine sichtbare UI-Änderung nicht durch die regulären Baseline-Images abgedeckt (z. B. einzelner Dialog, Teilkomponente, Hover-/Fehlerzustand) und der Nutzer wünscht explizit Screenshots:

1. In einer temporären Scratch-Spec vor `page.goto(...)` immer `forceFontDisplayBlock(page)` aufrufen und Daten aus `e2e/fixtures/seeded-data.json` nutzen.
2. Vorher- und Nachher-Screenshot anfertigen und direkt im Chat/Walkthrough per Markdown verlinken (ohne `read` / `view_file` / `read_file` auf die Bilder).
3. Diese temporären Scratch-Screenshots gehören **nicht** in `docs/screenshots/`, sondern können per GitHub-CLI (`gh`) als Attachment an den PR angehängt werden. Temporäre Scratch-Dateien vor dem Commit wieder entfernen.
