---
name: ui-audit
description: >-
  Lokaler Einzel-View-Layout- und Container-Query-Audit via
  `AUDIT_ROUTE=<route> npm run test:audit`. Aktivieren bei „UI-Audit machen“,
  „Mach ein UI-Audit zu dem Change von eben“, „Layout-Audit für die Änderungen“
  oder nach View-/Layout-Änderungen (z. B. Phase 3 eines Refactorings). Für
  ganzheitliche Pre-Release-Audits über alle 6 Teams stattdessen den Skill
  `release-audit` verwenden.
---

# Lokaler UI- & Layout-Audit (Einzelne View)

Wird ausgeführt nach Änderungen an einer View, im Rahmen von Phase 3 eines Refactorings oder bei der Bearbeitung von UI-Layout-Bugs.

Für die 3 goldenen Architektur-Regeln (Drawer-Effekt & `@container app-main`, 3-Viewport-Matrix, mathematische Layout-Defensiv-Checks) sowie Tooling-Details siehe [`references/layout-rules.md`](./references/layout-rules.md).

## Autonomes Protokoll

1. **Route ermitteln:** Prüfe `git status` / `git diff` und ermittle die modifizierte Frontend-Komponente sowie die passende Route aus dem View-zu-Route-Mapping:
   - `SpotsView.vue` → `/trip/1/spots`
   - `ExcursionsView.vue` → `/trip/1/excursions`
   - `ScheduleView.vue` → `/trip/1/calendar` (sowie Desktop-Schublade `Drawer.vue`)
   - `PackingListView.vue` → `/trip/1/packing`
   - `ShoppingListView` (Tab) → `/trip/1/shopping`
   - `TodoView.vue` → `/trip/1/todo`
   - `NotesView.vue` → `/trip/1/notes`
   - `DiaryView.vue` → `/trip/1/diary`
   - `BudgetView.vue` → `/trip/1/budget`
   - `DashboardView.vue` → `/trip/1`
   - `TripsView.vue` → `/trips`
   - `SettingsView.vue` → `/settings`
   - `LoginView.vue` → `/login`
   - `SecurityCheckView.vue` → `/security-check`
   - `TrashView.vue` → `/trip/1/trash`
2. **Audit ausführen (ohne Screenshots):**
   ```bash
   AUDIT_ROUTE=<route> npm run test:audit
   ```
   (Bei Bedarf mit `-- --reporter=line` für kompakten Output; standardmäßig **ohne** `AUDIT_SCREENSHOTS=true`.)
3. **Ergebnis bewerten:**
   - Wurden horizontale Overflows (`expectNoHorizontalOverflow`) oder Berührungsziel-Verletzungen (`expectMinTouchTarget`, ≥ 44x44px auf Mobile) gefunden?
   - Treten Element-Verdeckungen (`expectNotCoveredBy`) oder Kollisionen bei stufenlos geöffneter Schublade auf Desktop (`setCalendarDrawerWidth(page, 500)`) auf?
   - Meldet `expectConcentricGeometry` Verletzungen der konzentrischen Pill-End-Symmetrie oder invertierte Innenradien (`R_inner > R_outer`)?
4. **Defensiv beheben:** Behebe Layout-Kollisionen ausschließlich unter strikter Einhaltung von [`DESIGN.md`](../../../DESIGN.md) (Design-Tokens `--space-*`, `--color-*`, `--radius-pill`, konzentrische Mixins `@include concentric-parent`/`concentric-child`/`concentric-pill`, Container-Queries `@container app-main`, Flexbox-Wrapping). Keine ad-hoc Inline-Styles oder magische Pixelabstände.
5. **Screenshots nur auf Abruf:** Screenshots werden **niemals unaufgefordert** erstellt. Nur wenn die Nutzerin / der Nutzer explizit Screenshots verlangt, führe den Befehl mit `AUDIT_SCREENSHOTS=true` aus und verlinke die Bilder per Markdown im Walkthrough (**niemals** `read` / `view_file` / `read_file` auf Bilddateien aufrufen).
