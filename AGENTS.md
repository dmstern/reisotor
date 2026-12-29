<!-- Budget: Ziel < 10 KB, hartes CI-Limit 12 KB (Antigravity schneidet Rule-Dateien bei 24 KB ab). Vor neuen Regeln prüfen: gehört es in eslint.config.js, einen Skill (.agent/skills/) oder docs/? -->

# AGENTS.md

Reisotor ist eine Vue 3 + Fastify-Web-App zur gemeinsamen Reiseplanung. Registrierung ist offen (`routes/auth.ts`), Trip-Zugriff erfolgt über Mitgliedschaft (`trip_members`).

**Referenzen (gezielt vor blindem Explorieren lesen):** [`ARCHITECTURE.md`](ARCHITECTURE.md) (Architektur & **Code-Map**), [`DESIGN.md`](DESIGN.md) (Design-System), [`README.md`](README.md) (Features/Setup), [`DEPLOYMENT.md`](DEPLOYMENT.md) (Server/Env-Vars).

## 1. Zero-Code-Triage-Gate (vor neuen Aufgaben)

- Vor neuen Aufgaben/Issues **keinen** Code lesen und **kein** `grep`/Code-Search starten — zuerst den Skill [`triage`](.agent/skills/triage/SKILL.md) laden (`gh issue view <nr> --json number,title,body,labels` ist erlaubt).
- Fehlendes `🚦️ complexity:*`-Label beim Issue ergänzen; bei unpassendem Modell **hart stoppen** (keine Edits, kein `exit_plan_mode`) und Kompass ausgeben.
- Vollständige Modell-Tabellen, Scope-Cap und Ablauf: [`triage`](.agent/skills/triage/SKILL.md) & [`docs/ISSUE_WORKFLOW_GUIDE.md`](docs/ISSUE_WORKFLOW_GUIDE.md).

## 2. Git, Worktrees & PR-Pflicht

- **Pre-Flight:** Vor Edits `git status --porcelain` prüfen. Bei uncommitteten Fremdänderungen **niemals** überschreiben, zurücksetzen oder mischen und kein Polling — sofort stoppen, Dateien nennen und fragen.
- **Worktrees & Branch:** Niemals direkt auf `main` committen (`git checkout -b <type>/<slug>`). Für parallele Sessions Worktree nutzen (`git worktree add ../reisotor-<task> -b <branch>` bzw. UI „New Worktree“), danach `npm run dev:fresh` oder `npm run setup:worktree`.
- **Clean Exit (immer ohne Rückfrage):** Formatieren, prüfen, semantisch committen (`feat:`, `fix:`, `feat!:`, `refactor:`, `chore:`, `docs:`; keine fachfremden Sammel-Commits) und pushen; Worktree sauber hinterlassen.
- **PR & Labels (Pflicht):**
  - Offener PR auf aktuellem Branch vorhanden (`gh pr view --json state 2>/dev/null`) → direkt pushen und ggf. `gh pr edit` (nach externen/separaten Fixes wieder `👀️ review:needed`; behebt und verifiziert der Reviewer eigene Polish-Befunde selbst, stattdessen `👍️ review:reviewed`).
  - Kein offener PR → automatisch `gh pr create` mit den Labels aus **`node .agent/skills/pr-review/scripts/pr-labels.mjs recommend --gh-flags`** (immer `👀️ review:needed`; `🧪️ review:needs-manual-test` nur bei sichtbaren UI-/UX-Änderungen für Endnutzer) sowie Issue-Referenz (`Fixes #<nr>` bzw. bei Teilpaketen/offenen Issue-Checklisten `Part of #<nr>: <Paket>` — `recommend` warnt auf `stderr`).
  - PRs **niemals automatisch mergen**.

## 3. Befehle, Tests & Token-Schutz

- Skripte zentral in [`package.json`](package.json) (Voraussetzungen: Node.js 24+, `make`/`gcc`/`python3`). **Niemals `npx` ohne `-y` / `--yes`**.
- **Pflicht vor Commit:** `npx -y prettier --write <dateien>`, `npx -y eslint <dateien>`, `npm run typecheck` (nie rohes `npx vue-tsc`; bei fehlendem `vue-tsc` zuerst `cd frontend && npm install`).
- **Einzelne Tests (strikte Pflicht, niemals ganze Suiten im Chat):**
  - Backend: `npx -y vitest run backend/test/<pfad> --bail 1` bzw. `npx -y vitest run -t "<name>" --bail 1`
  - Frontend: `npm --prefix frontend test -- <pfad> --bail 1`
  - E2E: `npx -y playwright test <spec>`
- **Token-Schutz:** Kompakte Outputs (`git diff --stat`, `| head -n 30`); nach 2–3 Fehlversuchen stoppen und fragen; **keine** unaufgeforderten Screenshots und **niemals** Bilder per `read_file`/`view_file` öffnen.

## 4. Projekt-Regeln (nicht durch ESLint abgedeckt)

_(Code-Style, Webkit-Präfixe, `AnimatedList`, `max-height`-Transitions, Design-Tokens und imperative Buttons prüft `eslint.config.js` automatisch.)_

- **Fokus:** Nur für die Aufgabe nötige Dateien anfassen, kein ungefragter Scope-Creep.
- **UI & Design ([`DESIGN.md`](DESIGN.md)):** Bestehende Primitives (`frontend/src/components/`) und `_controls.scss` nutzen statt CSS-Kopien; `style.css` nur global; Badges/Pillen/Kreise mit `--radius-pill` statt `border-radius: 50%`; konzentrische Ecken & symmetrische Eck-/Pill-End-Abstände über `@include concentric-parent`/`concentric-child`/`concentric-pill`; Storybook (`*.stories.ts`) nur auf expliziten Wunsch.
- **Tabler-Icons statt Emojis (strikt):** Für UI-Icons immer `<AppIcon :icon="..." />` (`utils/actionIcons.ts`, `formFieldIcons.ts`, `sectionIcons.ts`) mit `group="actions"`/`"navigation"` statt Emojis. Ausnahmen nur `user.avatar` und `group="categories"` (`stores/iconStyle.ts`) **ausschließlich** für echte Kategorie-/Rollenwerte (Spot-Kategorien, Wetter, Tour-Typen _Ausflug_/_Anreise_/_Weiterreise_) — niemals für UI-Steuerungen, Tabs oder Filter-Header.
- **Breakpoints:** Keine willkürlichen px-Werte — immer Mixins aus `src/styles/_breakpoints.scss` (`media-up`/`down`, `container-down`, `container-app-main-down`) bzw. `BREAKPOINTS` (`src/tokens/breakpoints.ts`).
- **DB-Migrationen (`backend/src/db/index.ts`):** Prod-Status via `git merge-base` gegen letzten Release-Tag prüfen; rein additiv (`ensureColumn` nullable/DEFAULT, `CREATE TABLE IF NOT EXISTS`); Backfill vor `dropColumnIfExists`; gegen echten DB-Zustand testen + Migrationstest analog `backend/test/unit/dbMigration.test.ts`.
- **Tests:** Bestehende Unit-Tests bei Änderungen immer anpassen; neue persistente Tests nur vorschlagen, nicht unaufgefordert schreiben. E2E (Ports 3100/5273, A11y via `npm run test:a11y`): keine `toHaveScreenshot()` in der Haupt-Suite; Scratch-Specs vor `page.goto(...)` mit `forceFontDisplayBlock(page)` und `e2e/fixtures/seeded-data.json`.

## 5. Pre-PR-Checkliste (vor Commit/PR gegen `git diff --stat`)

- **Release-Notes:** Sichtbare Endnutzer-Änderung gegenüber dem letzten Release-Tag? → 1 Fragment unter `release-notes/pending/<slug>.md` (Endnutzer-Deutsch ohne Backticks, CSS-Variablen, Dateinamen oder Issue-/PR-Nummern; erlaubte `### `-Kategorien & Entscheidungsbaum in [`docs/PR_AND_RELEASE_NOTES.md`](docs/PR_AND_RELEASE_NOTES.md)) und `npm run check:release-notes`.
- **Lockfile-Sync:** Bei Änderungen an einer `package.json` die zugehörige `package-lock.json` (`npm install --package-lock-only`) mit aktualisieren.
- **Optimistic UI & Concurrency:** Wiederholte schnelle Nutzer-Aktionen pro Entität serialisieren/coalescen, damit ältere Antworten keinen neueren State überschreiben und Fehler-Rollbacks keine Folge-Klicks vernichten.
- **E2E-Selektoren & Verdrahtung:** Alle Caller/Props prüfen; bei umbenannten UI-Labels/Klassen `rg "<alter-text>" e2e/tests/` ausführen.
- **Externe Dienste & Datenschutz:** Neue externe Dienste, APIs oder Portale auch in [`README.md`](README.md) (`## 🌐 Angebundene externe Dienste & APIs`) und `frontend/src/components/legal/LegalContent.vue` dokumentieren.
- **Issue-Checkliste & Teilpakete:** Offene `- [ ]`-Punkte im Issue/Eltern-Issue prüfen (`pr-labels.mjs recommend` warnt automatisch; manueller Fallback: `node scripts/issue-checklist-sync.mjs inspect` / `check`).

## 6. Skills, Subagenten & Detail-Doku

- **Skills (`.agent/skills/`):** Bedarfsgesteuert laden (`triage`, `plan-execute`, `pr-review`, `review-polish`, `pr-screenshots`, `release-notes-review`, `ui-audit`, `release-audit`, `view-refactor`). GitHub-Skills erfordern `gh` im PATH. Normale Einzel-Features ohne Subagent ausführen (Ausnahmen: `plan-execute`, `review-polish`, `release-audit`).
- **`coder`-Subagent:** Kanonischer Prompt & Modell-Mapping in [`.agent/agents/coder.md`](.agent/agents/coder.md) (in Antigravity einmalig via `define_subagent` mit `Name: "coder"`, `EnableWriteTools: true`, `EnableSubagentTools: false`, `EnableMCPTools: false`, Aufruf `invoke_subagent(TypeName: "coder", Model: "flash", Workspace: "inherit")`).
- **Detail-Guides:** [`docs/ISSUE_WORKFLOW_GUIDE.md`](docs/ISSUE_WORKFLOW_GUIDE.md), [`docs/PR_REVIEW_GUIDE.md`](docs/PR_REVIEW_GUIDE.md), [`docs/PR_AND_RELEASE_NOTES.md`](docs/PR_AND_RELEASE_NOTES.md), [`docs/UI_AUDIT_GUIDE.md`](docs/UI_AUDIT_GUIDE.md).
