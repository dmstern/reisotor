# Phase 3: Design-Tokens, Container-Queries & Layout-Härtung (`<style>` & Browser-Stresstest)

**Ziel:** CSS-Bereinigung mit Design-Tokens und visueller Härtung gegen Viewports und stufenlose Engezustände im echten Browser.

## Ausführungs-Protokoll

```text
Führe Phase 3 (Design-Tokens & Layout-Härtung) für [KOMPONENTE / VIEW, z. B. frontend/src/views/SettingsView.vue] durch.
Prüfe auf Einhaltung der Richtlinien aus DESIGN.md und führe einen Browser-Stresstest durch:

0. Pre-Flight PR-Check & Triage einlesen (Pflicht):
   - Führe zuerst `gh pr view` aus!
   - Lies die Vorarbeiten (Phase 0, 1 und ggf. 2) sowie die spezifischen Styling-/Token-Vorgaben ein.

1. Design-Tokens & CSS-Bereinigung:
   - Keine freien Pixelwerte oder Ad-hoc-Farben: Ersetze lokale Werte konsequent durch --space-*, --font-size-*, --radius-* und --color-*-Tokens aus style.css.
   - Eckenrundungen (Squircle vs. Kreisbogen), Typografie und Schatten (--shadow-sm/--shadow-md) strikt gemäß DESIGN.md vereinheitlichen.
   - Additive Token-Ergänzungen in style.css: Fehlt für kleine UI-Elemente (z. B. Sub-Badges, Kalender-Pillen, Metatags) ein kleinerer Radius- oder Abstandswert im Design-System, darf dieser additiv in style.css ergänzt werden (z. B. --radius-2xs: 4px; / --radius-xs: 6px; für kleine Elemente bzw. --radius-*-squircle ab >= 10px inklusive Squircle-Feature-Query), anstatt unsaubere Ad-hoc-Pixelwerte im Komponenten-Style zu belassen.
   - Beseitige CSS-Hacks früherer Agenten (!important, negative Margins, willkürliche Z-Indizes) durch sauberes Flexbox/Grid.
   - Grid-Row-Gaps bei herausragenden Elementen: Ragen visuelle Elemente (z. B. absolute Icons oder Badges) über den oberen Rand einer Kachel hinaus, muss der vertikale Abstand des Grids defensiv erhöht werden (z. B. `row-gap: var(--space-5)`), um Überdeckungen der darüberliegenden Kachelreihe zu verhindern.
   - Imperatives Third-Party-DOM (Leaflet, Mapbox, Canvas): Markup, das von externen Bibliotheken per JavaScript oder innerHTML erzeugt wird, erhält keine Scoped-CSS-Attribute (data-v-*). Kapsele solche Stile in einem separaten, ungescopten <style>-Block mit präzisen Selektoren und Begründungskommentar.
   - Vestibuläre Sicherheit & Animationen (prefers-reduced-motion): Bei Reduktion von Animationen für Barrierefreiheit immer auch `animation-iteration-count: 1 !important` setzen, wenn unendliche Keyframe-Schleifen (infinite) existieren, um ein 100Hz-Strobe-Flickern bei minimierter Dauer zu verhindern.
   - Abstands- & Primitive-Checkliste aus DESIGN.md („Praxis-Checkliste für harmonische Abstände“): Prüfe aktiv auf doppelte Abstände (gap + margin/padding, globale h3/p/FormField-Margins in Flex-/Grid-Cards, doppeltes Padding in Modal-.edit-form und lokales .actions-row-Override), asymmetrische oder flache 1px-Trennlinien (immer <Divider /> oder @include divider-engraved nutzen), einheitliches 4-Seiten-Card-Padding (--space-lg), quadratische <IconButton :badge /> statt <Button> sowie tote :deep()-Selektoren.

2. Container-Queries & Enge-Resilienz (Ersetzen statt Duplizieren):
   - Keine starren Pixelbreiten in Subkomponenten.
   - Vektor- & Artwork-Stages: Auf grafischen/SVG-Bühnen `container-type: inline-size` nutzen und absolute Overlays/Partikel per `clamp(min, Xcqi, max)` skalieren, statt feste Viewport-Einheiten (`vw`) zu nutzen, damit Maskottchen und Grafiken auch in miniaturisierten Kontexten (z. B. Dashboards) stimmig bleiben.
   - Ersetze bestehende @media-Breakpoints innerhalb von .app-main restlos durch @container app-main (max-width/min-width: ...) oder flexibles Flexbox-Wrapping (flex-wrap: wrap).
   - Container-Queries in Modals & Dialogen: Dialoge liegen außerhalb von .app-main; `Modal.vue` setzt bereits `container-type: inline-size; container-name: modal;` auf `.modal`. Innere Formulare (`.edit-form` / `.add-form`) dürfen **kein** zweites `container-type: inline-size` setzen (sonst schrumpft `.modal-body`-Padding den inneren Container auf Desktop auf `418px <= 420px` und löst die `mobile-sm`-Falle aus), sondern nutzen direkt `@include container-down('modal', ...)` (z. B. `@include container-down('modal', 'mobile-sm')`).
   - Keine redundanten @media-Blöcke parallel stehen lassen: Alte @media-Regeln müssen gelöscht werden, um CSS-Duplikate und unerwünschte Drawer-Effekte zu vermeiden.
   - Teleport-Kontext beachten: Teleportierte DOM-Knoten (z. B. in #map-focus-dock oder body) liegen außerhalb des lokalen @container-Geltungsbereichs ihrer Ursprungskomponente. Stelle sicher, dass ihre Styles kontextunabhängig greifen.

3. Adversarial Browser-Stresstest (Playwright):
   - Nutze die Vorlage unter e2e/tests/scratch/audit-template.spec.ts für die Route [z. B. /settings bzw. /trip/1/excursions].
   - 3-Viewport-Matrix: narrowMobile (320x568px), mobile (390x844px), desktop (1280x800px).
   - Enge-Matrix: Desktop mit maximal breit gezogener Schublade (setCalendarDrawerWidth(page, 500)) bzw. Spots-Spalte (setSpotsColumnWidth).
   - Checks: expectNoHorizontalOverflow(page), Touch-Targets auf Mobile (expectMinTouchTarget), lange Strings und expectNotCoveredBy().
   - Behebe gefundene Layout-Kollisionen direkt defensiv mit Tokens.
   - Scope-Disziplin: Härte primär die dekomponierten Subkomponenten und die View selbst. Externe, bereits eigenständige Komponenten nur anpassen, wenn der Stresstest auf der Route dort konkrete Kollisionen meldet.

4. Verifikation, PR-Update & Handoff:
   - Führe npm run typecheck und AUDIT_ROUTE=<route> npm run test:audit aus.
   - Formatiere alle geänderten Dateien (npx -y prettier --write <datei>).
   - Binde Screenshots nur auf explizite Aufforderung in den Walkthrough ein.
   - Führe einen sauberen semantischen Commit durch: `refactor(<scope>): phase 3 - token cleanup and layout hardening`.
   - Aktualisiere die PR-Beschreibung (z. B. via `gh pr edit`): Checkbox für Phase 3 abhaken, vereinheitlichte Tokens und Enge-Korrekturen festhalten.
   - Gib prominent den genauen Kurz-Trigger für den Folge-Schritt im Chat aus:
     👉 **Nächster Schritt:** Öffne einen **frischen Chat** und starte mit:
     `Refactor Phase 4: <datei>`
```
