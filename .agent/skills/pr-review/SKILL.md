---
name: pr-review
description: >-
  Systematic GitHub Pull Request review, status overview, and label management
  using the repository's review:* label system (needed, needs-polish, reviewed,
  needs-manual-test, manually-tested, discussed, ready-to-merge). Use when the
  user asks to review a PR, update PR review/test/discussion labels, or get an
  overview of open pull requests.
---

# Systematic PR Review & Label Workflow

Führt strukturierte Code-Reviews für Pull Requests durch, hält den Status über das `review:*`-Labelsystem konsistent und hinterlässt ein übersichtliches Review-Ergebnis als PR-Kommentar.

> **Hinweis:** Sollen gefundene Blocker/Polish-Punkte direkt token-schonend behoben und bis zum grünen CI-Lauf verifiziert werden, stattdessen den Skill [review-polish](../review-polish/SKILL.md) verwenden.

Helper-Skript für alle Label-Operationen und das PR-Board: [pr-labels.mjs](./scripts/pr-labels.mjs)

## Das Label-System (`review:*`)

Das System bildet die vier Fragen bei parallelen PRs orthogonal ab:

### 1. Code-Review-Stand (exklusiv: maximal 1 Label)

| Label                    | Bedeutung                    | Wann setzen?                                                                                                                                                                         |
| :----------------------- | :--------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `👀️ review:needed`       | Wartet auf Code-Review       | Bei neuer PR-Erstellung oder nach externen/separaten Fixes auf `needs-polish`.                                                                                                       |
| `🛠️ review:needs-polish` | Fixes / Feinschliff nötig    | Review fand Blocker, fehlende Tests/Checks oder konkreten Polish-Bedarf.                                                                                                             |
| `👍️ review:reviewed`     | Code-Review erfolgt & sauber | Das Code-Review ist bestanden – auch wenn der Reviewer seine eigenen Polish-Befunde direkt selbst behoben & verifiziert hat (unabhängig von offenem manuellem Test oder Abstimmung). |

### 2. Manueller Test (exklusiv untereinander, entfällt wenn Test n/a)

| Label                         | Bedeutung            | Wann setzen?                                                                                                                                                                                                                                                                                                       |
| :---------------------------- | :------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `🧪️ review:needs-manual-test` | Manueller Test offen | Nur bei sichtbaren UI-/UX-Änderungen für Endnutzer (`frontend/src/**/*.{vue,scss,css}` jenseits kleiner Token-/Cleanup-/Refactoring-Fixes), solange noch nicht manuell getestet wurde. Entfällt bei reinen Backend-, Cleanup-, Doku-, Test- oder Agent-/CI-PRs (`pr-labels.mjs recommend` / `--manual-test auto`). |
| `✅️ review:manually-tested`   | Manuell getestet     | Sobald ein manueller/visueller Test erfolgreich bestätigt wurde.                                                                                                                                                                                                                                                   |

### 3. Abstimmung & Merge-Freigabe (Merk-Flags)

| Label                      | Bedeutung            | Wann setzen?                                                                                             |
| :------------------------- | :------------------- | :------------------------------------------------------------------------------------------------------- |
| `💬️ review:discussed`      | Gemeinsam besprochen | Nur wenn Mensch & Agent/Team den PR-Stand bereits besprochen haben (nicht bei rein asynchronem Review).  |
| `🚀️ review:ready-to-merge` | Bereit zum Mergen    | Wenn Code-Review grün (`👍️`), kein Polish offen und manueller Test erledigt (`✅️`) oder nicht nötig ist. |

Falls die Labels in einem neuen Klon/Fork fehlen, einmalig synchronisieren:

```bash
node .agent/skills/pr-review/scripts/pr-labels.mjs sync
```

## Modi

### Modus 1: Übersicht über parallele PRs („PR-Board“)

Wenn der Nutzer nach dem Überblick über offene PRs fragt:

```bash
node .agent/skills/pr-review/scripts/pr-labels.mjs board
```

Gib die erzeugte Tabelle direkt im Chat aus und fasse kurz zusammen, welche PRs auf Code-Review, Gespräch, manuellen Test oder Merge warten.

### Modus 2: Schnelles Label-Update auf Zuruf

Wenn der Nutzer nur Status/Test/Gespräch markiert (z. B. _„PR #901 manuell getestet“_, _„Über #900 haben wir geredet, braucht noch Polish“_):

```bash
node .agent/skills/pr-review/scripts/pr-labels.mjs set <pr-nr> \
  [--review needed|needs-polish|reviewed] \
  [--manual-test needed|done|none] \
  [--discussed true|false] \
  [--ready true|false]
```

**Übergangs-Regel:** Meldet der Nutzer _„manuell getestet, passt“_, setze auf einem noch nicht reviewten PR (`👀️ review:needed`) nur `--manual-test done` (behält `👀️ review:needed` für das anschließende Review); liegt bereits `👍️ review:reviewed` vor, setze `--manual-test done --ready true` (entfernt `needs-manual-test` automatisch und behält `👍️ review:reviewed`).

### Modus 3: Systematisches Code Review (Vollablauf)

1. **PR-Kontext laden:**

   ```bash
   gh pr view <nr> --json number,title,body,state,isDraft,baseRefName,headRefName,headRefOid,labels,files,additions,deletions,statusCheckRollup
   ```

   Bei **jeder** Issue-Referenz (`Fixes`/`Closes`/`Part of`/`#<nr>`) im PR-Titel oder -Body das zugehörige Issue kurz via `gh issue view <issue-nr> --json number,title,body,labels` lesen und zusätzlich `node scripts/issue-checklist-sync.mjs inspect --pr <nr>` ausführen.

2. **Diff & betroffene Dateien prüfen:**
   - Diff laden (`gh pr diff <nr>`). Bei großen PRs zuerst `files` sichten und gezielt relevante Dateien im lokalen Repo oder per `git diff origin/<baseRefName>...HEAD -- <pfad>` lesen.
   - Prüfkriterien durchgehen:
     1. **Anforderung & Scope:** Erfüllt der PR das Issue/Ziel ohne ungewollten Scope-Creep? Bei Cluster-/Teilpaket-PRs sauber `Part of #<nr>: <Paket>` (bzw. `Fixes #<nr>` beim letzten offenen Paket / Sub-Issue) verknüpft oder Checklisten-Punkt abgehakt?
     2. **Korrektheit & Edge-Cases:** Logik, Fehlerbehandlung, Race Conditions, Offline-Sync/Optimistic-State, Boundary-Werte.
     3. **Sicherheit & Datenmodell:** Input-Validierung, Auth/`trip_members`-Zugriffsprüfung, XSS/Sanitizing, rein additive DB-Migrationen + Migrationstest (`backend/test/unit/dbMigration.test.ts`).
     4. **Clean Code & Architektur (`AGENTS.md`):** SoC/DRY/KISS, keine Magic Numbers, geschweifte Klammern bei `if`/`for`, frühe Returns, keine ungenutzten Props/Dead Code.
     5. **UI-, Primitives- & Design-System-Gate (`DESIGN.md` / `AGENTS.md`)** _(Pflicht bei jeder Änderung an `frontend/src/**/*.{vue,scss,css}`; sonst `➖`)_ — siehe Detail-Gate im nächsten Abschnitt.
     6. **Tests, CI & Release-Notes:** Passende Unit-/E2E-Tests vorhanden (inkl. angepasster E2E-Selektoren bei geänderten Labels/Klassen)? `statusCheckRollup` grün? Bei Endnutzer-Änderungen genau 1 valides Fragment in `release-notes/pending/<slug>.md` (keines bei rein internen Änderungen).

   #### Verbindliches UI-, Primitives- & Design-System-Gate (bei Frontend-UI-Diffs)

   Detail-Perfektion und visuelle Konsistenz sind ein Kernprinzip des Projekts. Verstöße gegen diese Punkte sind **keine bloßen Nits (`💡`)**, sondern mindestens **🟡 Polish** (bei kaputtem Layout, Overflow, Verdeckung oder Dark-Mode-Bruch **🔴 Blocker**) und lösen zwingend `🛠️ review:needs-polish` aus (oder werden vom Reviewer direkt behoben & verifiziert):

   - **Stufe A — Statisches Diff-Gate (immer bei UI-Änderungen, ~0 Extra-Tokens):**
     1. **Primitives statt Eigenbau:** Keine rohen `<button>`, `<input>`, `<select>`, `<textarea>` oder selbst gebauten Badges, Cards, Dropdowns, Toggles, Modals, Divider oder Empty-States in Fachkomponenten, wenn ein Primitive unter `frontend/src/components/primitives/` (z. B. `Button`, `IconButton`, `Badge`, `Card`, `Input`, `Select`, `PickerMenu`, `Accordion`, `ToggleSwitch`, `EmptyState`, `DetailRow`, `Divider`), `FormField.vue` oder `frontend/src/styles/_controls.scss` existiert. Keine Ausnahme-Rationalisierung für 3rd-Party-DOM: Auch Leaflet-Popups etc. per `<Teleport>` + UI-Lib-Primitives statt `document.createElement` bauen.
     2. **Zentrale Variante statt lokalem Fachkomponenten-Styling:** Lokale CSS-Overrides (`:deep(...)`, `!important`), kopierte Style-Blöcke zwischen Views oder eine abweichende Button-/Badge-/Card-Optik in einer Fachkomponente kritisch hinterfragen — gehört das als neue zentrale Variante/Prop ins Primitive statt in die View?
     3. **Tokens, Abstände & visuelle Harmonie (`DESIGN.md`):** Nur `--space-*`, `--color-*` (Dark-Mode-fähig, keine harten Hex-Werte), `--shadow-sm`/`--shadow-md` und `--radius-pill` (nie `border-radius: 50%` für Pillen/Kreise); **konzentrische Ecken- & Abstands-Regel** (`DESIGN.md`): runde Elemente am Anfang/Ende von Pillen mit symmetrischem End-Padding (`padding-inline-start/end === effektiver vertikaler Abstand`) sowie innere rechteckige Flächen mit eigener Kante/Füllung in Container-Ecken mit symmetrischem Eck-Inset (`inset_x === inset_y`) und abgeleitetem Innenradius (`@include concentric-parent`/`concentric-child`/`concentric-pill`); keine freien Pixel-Abstände; harmonische Höhen/Baselines in Flex-Zeilen (z. B. gemeinsames `FormField.vue`-Muster statt gestreckter Geschwisterfelder).
     4. **Icons streng nach Regel:** UI-Icons immer über `<AppIcon :icon="..." />` (`utils/actionIcons.ts`, `utils/formFieldIcons.ts`, `utils/sectionIcons.ts`) mit `group="actions"` bzw. `group="navigation"` — keine rohen Unicode-Emojis. `group="categories"` / `stores/iconStyle.ts` **ausschließlich** für echte Kategorie- oder Rollenwerte (z. B. Spot-Kategorien, Tour-Typen), niemals für UI-Steuerungen, Tabs oder Filter-Header (einzige weitere Ausnahme: `user.avatar`).
     5. **Layout, Enge-Resilienz & Desktop+Mobile:** Zentrale SCSS-Mixins (`src/styles/_breakpoints.scss`) / `BREAKPOINTS` statt freier Breakpoints; `@container app-main` statt `@media` für Inhalts-Komponenten (Drawer-Effekt); `min-width: 0` + Overflow-/Ellipsis-Schutz in Flex-Zeilen; keine kollidierenden `position: absolute`-Elemente in derselben Ecke; `<Teleport to="body">` für Popovers/Dropdowns in Scroll-/Modal-Containern; variable Header-/Footer-Offsets statt harter Pixelwerte; Touch-Targets (`>= 44px`), kein Hover-only-Zugang, Desktop-Gegenwert für mobile Vollbreiten-Elemente (`flex-basis: 100%`).
     6. **Nachbarschafts- & Muster-Konsistenz:** Bei neuen oder umgebauten Toolbars, Filter-Leisten, Listen-Zeilen, Karten-Headern oder Modals gezielt 1–2 bestehende Referenz-Komponenten desselben Musters gegenprüfen (Abstände, Icon+Label-Schema, Button-Reihenfolge, Typografie).
   - **Stufe B — Selektives Layout-Audit (nur bei echten Layout-, Grid-/Flex-, Drawer-, Modal- oder Responsive-Umbauten):**
     - Reine Diff-Reviews erkennen Überlappungen, Abschneiden und Horizontal-Overflow nicht zuverlässig. Führe bei relevanten Layout-Änderungen gezielt für die betroffene Route (Routen-Mapping siehe `.agent/skills/ui-audit/SKILL.md`) das kompakte maschinelle Audit aus:

       ```bash
       AUDIT_ROUTE=<route> npm --prefix e2e run test:audit -- --reporter=line
       ```

     - **Token-Schutz (strikt):** Nur bei echten Layout-Änderungen ausführen (bei reinen Copy-, Text-, Logik-, Backend- oder isolierten Token-Fixes überspringen); **niemals** `AUDIT_SCREENSHOTS=true` ohne expliziten Nutzerwunsch und **niemals** Bilder per Datei-/Read-Tool öffnen (`read`, `read_file`, `view_file`).
     - Bei größeren visuellen Umbauten, bei denen rein ästhetische Harmonie/Proportionen geprüft werden müssen, zusätzlich im Review-Kommentar unter _Manueller Test-Check_ konkrete Blickpunkte benennen (z. B. Light/Dark Mode, `320px` Mobile vs. Desktop mit geöffneter Kalenderschublade, Alignment zu Nachbarelementen).

3. **Review-Ergebnis & Ziel-Labels bestimmen:**
   - **Blocker oder Nachbesserungen (`🔴` / `🟡`):** `--review needs-polish --ready false` (falls ein manueller UI-Test ohnehin nötig ist, kann `--manual-test needed` bereits gesetzt oder beibehalten werden).
     - **Quota-Regel bei direkter Behebung durch den Reviewer:** Werden gemeldete Polish-Punkte anschließend direkt im selben Review-Kontext behoben, verifiziert und gepusht, setzt der Agent abschließend `--review reviewed` (plus `--manual-test needed` oder `--ready true` gemäß den folgenden Punkten) statt erneut `👀️ review:needed`.
   - **Review sauber (`✅`):** `--review reviewed`, und zusätzlich:
     - **Manueller Test erforderlich** (sichtbare UI-/UX-/API-Änderung) und noch kein `✅️ review:manually-tested`: `--manual-test needed --ready false`.
     - **Manueller Test bereits erledigt (`✅️`) oder n/a** (reine Doku, CI/Workflow, Agent-Config, Tests-only, grüner Dependabot-PR): `--ready true` (oder wenn erst noch besprochen werden soll, nur `--review reviewed` ohne `--ready true`).
   - Setze das Ergebnis direkt per [pr-labels.mjs](./scripts/pr-labels.mjs).

4. **Übersichtlichen Review-Kommentar im PR posten:**
   Nutze `gh pr comment <nr> --body-file - <<'EOF'` (ohne temporäre Dateien im Worktree abzulegen) nach folgendem Schema:

   ```markdown
   ## 🔍 Code Review — <Status-Urteil, z. B. "Review erfolgt · manueller Test offen" / "Polish nötig" / "Ready to Merge">

   **Geprüfter Stand:** `<kurzer-commit-sha>` · **Gesetzte Labels:** `<aktuelle review-labels>`

   <2–3 Sätze Kurzfazit zu Qualität, Risiko und Gesamteindruck.>

   ### Checkliste

   | Bereich                        |      Status       | Kurznotiz |
   | :----------------------------- | :---------------: | :-------- |
   | Anforderung & Scope            |   ✅ / ⚠️ / ❌    | ...       |
   | Korrektheit & Edge-Cases       |   ✅ / ⚠️ / ❌    | ...       |
   | Sicherheit & Datenmodell       |   ✅ / ➖ / ❌    | ...       |
   | Clean Code & Architektur       |   ✅ / ⚠️ / ❌    | ...       |
   | UI, Primitives & Design-System | ✅ / ⚠️ / ❌ / ➖ | ...       |
   | Tests, CI & Release-Notes      |   ✅ / ⚠️ / ❌    | ...       |

   ### Befunde

   - 🔴 **Blocker:** _(falls vorhanden, sonst weglassen)_ `pfad/zur/datei.ts:42` — Konkretes Problem & Lösung.
   - 🟡 **Polish:** _(falls vorhanden)_ `pfad/zur/datei.vue:88` — Konkretes Problem & Verbesserung.
   - 💡 **Optional / Nit:** _(falls vorhanden)_ ...
     _(Falls alles sauber: „Keine Blocker oder offenen Polish-Punkte gefunden.“)_

   ### Manueller Test-Check _(nur bei `🧪️ review:needs-manual-test`)_

   - [ ] <Konkreter Prüfschritt 1 im Browser / Flow>
   - [ ] <Konkreter visueller/Layout-Check (z. B. Light/Dark Mode, `320px` Mobile vs. Desktop mit geöffneter Kalenderschublade, Alignment/Abstände zu Nachbarelementen)>

   ---

   👉 **Nächster Schritt:** <z. B. „Manuell testen und danach mit `✅️ review:manually-tested` + `🚀️ review:ready-to-merge` freigeben.“ oder „Polish-Punkte beheben und danach wieder auf `👀️ review:needed` (bzw. bei direkter Behebung durch den Reviewer auf `👍️ review:reviewed`) setzen.“>
   ```

5. **Abschluss im Chat:**
   Gib dem Nutzer eine kurze Zusammenfassung des Urteils, der gesetzten Labels und den direkten Link zum PR-Kommentar aus.
