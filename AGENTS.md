# AGENTS.md

Guidance für AI Coding Agents in diesem Repository. Reisotor ist eine Vue 3 + Fastify-Web-App zur gemeinsamen Reiseplanung. Registrierung ist offen (`routes/auth.ts`), Trip-Zugriff erfolgt per Mitgliedschaft (`trip_members`). Siehe `README.md` (Features/Setup), `DEPLOYMENT.md` (Server/Env-Vars) und **`ARCHITECTURE.md`** (vollständige Architektur + **Code-Map**: vor blindem Explorieren gezielt lesen).

## Setup & Befehle

Alle Skripte liegen zentral in [`package.json`](package.json) (`npm run dev`, `test`, `build`, `typecheck`, `lint`, `format`, `seed` etc.). Voraussetzungen: Node.js 24+ und `make`/`gcc`/`python3` (`better-sqlite3`, `bcrypt`).

- **Einzelne Tests (strikte Pflicht):** Backend: `npx -y vitest run backend/test/<pfad> --bail 1` bzw. `npx -y vitest run -t "<name>" --bail 1`; Frontend: `npm --prefix frontend test -- <pfad> --bail 1`; E2E: `npx -y playwright test <spec>`. **Niemals** ganze Test-Suiten im Chat ausführen.

## OpenCode-Kompatibilität (Skills, Tools & Slash-Commands)

Alle Skills unter `.agent/skills/` laufen in Antigravity **und** OpenCode: `.opencode/skills` und `.claude/skills` verweisen auf `.agent/skills`, `opencode.json` registriert die Skill-Quelle und Slash-Commands (`/triage`, `/pr-review`, `/review-polish`, `/release-audit`, `/release-notes-review`, `/ui-audit`, `/pr-screenshots`, `/view-refactor`, `/plan-execute`; alternativ `@<skill-id>`). In OpenCode die Antigravity-Toolnamen so übersetzen:

| Antigravity                                                                   | OpenCode                                                                                                                                                                                              |
| :---------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `invoke_subagent(TypeName: "self", Workspace: "inherit")`                     | `subagent`-Tool mit `agent: "general"`; liefert sofort eine `sessionID` und das Ergebnis asynchron als `<background-result>` — strikt sequenziell, nächsten Subagenten erst nach dem Ergebnis starten |
| `define_subagent` / `invoke_subagent(TypeName: "code-fixer", Model: "flash")` | Custom-Agent [`code-fixer`](.opencode/agents/code-fixer.md) über `subagent` mit `agent: "code-fixer"` starten                                                                                         |
| `define_subagent` / `invoke_subagent(TypeName: "coder", Model: "flash")`      | Custom-Agent [`coder`](.opencode/agents/coder.md) über `subagent` mit `agent: "coder"` starten; Claude Code: [`coder`](.claude/agents/coder.md) mit `subagent_type: "coder"`                          |
| `send_message` an Subagent                                                    | `subagent`-Tool mit derselben `sessionID` fortsetzen                                                                                                                                                  |
| `ask_question`                                                                | `question`-Tool                                                                                                                                                                                       |
| `read_file` / `view_file`                                                     | `read` (Bilddateien bleiben weiterhin tabu — nie per Read-Tool öffnen)                                                                                                                                |
| `exit_plan_mode` (Auto-Modellwechsel)                                         | entfällt; manuell Modell wechseln oder Fix-Subagent starten                                                                                                                                           |
| `run_command` als Hintergrund-Task                                            | Shell-Tool mit `background: true` (Turn beenden, Benachrichtigung bei Abschluss)                                                                                                                      |

Voraussetzung für GitHub-Skills (`pr-review`, `review-polish`, `release-audit`, `triage`, `view-refactor`, `pr-screenshots`): `gh` CLI muss im PATH der laufenden Umgebung verfügbar sein.

### `coder`-Subagent (Antigravity, Claude Code, OpenCode)

Der kanonische, harness-neutrale Body inkl. Modell-Mapping liegt in [`.agent/agents/coder.md`](.agent/agents/coder.md). `.opencode/agents/coder.md` und `.claude/agents/coder.md` enthalten denselben Body mit harness-spezifischem Frontmatter (Sync-Quelle per Kommentar markiert).

- **Antigravity** hat keine dateibasierte Agenten-Ablage im Repo: einmalig per `define_subagent` mit `Name: "coder"`, `EnableWriteTools: true`, `EnableSubagentTools: false`, `EnableMCPTools: false` und `SystemPrompt` = Body aus `.agent/agents/coder.md` definieren; aufrufen mit `invoke_subagent(TypeName: "coder", Model: "flash", Workspace: "inherit", Role: "Feature Implementer", Prompt: <Umsetzungsplan>)` (Gemini 4 Hydrogen; Fallback `Claude Sonnet 5.5 (Medium)`). Folgeaufträge an denselben Subagenten per `send_message`.
- **Claude Code:** Projekt-Subagent [`.claude/agents/coder.md`](.claude/agents/coder.md) (`model: haiku`, Fallback `sonnet`) wird automatisch erkannt; Aufruf über das Agent-Tool mit `subagent_type: "coder"`.
- **OpenCode:** Custom-Agent [`.opencode/agents/coder.md`](.opencode/agents/coder.md) (`mode: subagent`, `model: opencode-go/deepseek-v4.1-flash`; nur bei Region `Global` verfügbar, sonst `opencode-go/claude-haiku-5-5` oder `opencode-go/kimi-k3.2-flash`) über `subagent` mit `agent: "coder"` starten.

## Parallele Sessions & Worktree-Disziplin

- **Pre-Flight-Check (Pflicht vor Edits):** `git status --porcelain` prüfen. Bei uncommitteten Fremdänderungen **niemals** blind überschreiben, zurücksetzen (`git restore`/`checkout`) oder in eigenem Commit mischen — und **kein** LLM-Polling (Timer/Sleeps). Sofort stoppen, modifizierte Dateien nennen und Nutzer fragen.
- **Git Worktrees (Best Practice für Parallelität):** Separaten Worktree nutzen (`git worktree add ../reisotor-<task> -b <branch>` bzw. UI **„New Worktree“** / `Ctrl+.`), danach `npm run dev:fresh` (oder `npm run setup:worktree`).
- **Branch- & Clean-Exit-Pflicht:** **Niemals direkt auf `main` committen** (vorab `git checkout -b <type>/<slug>`). Am Ende jeder Aufgabe **immer ohne Rückfrage** formatieren, prüfen, semantisch committen und pushen: Existiert für den aktuellen Worktree/Branch bereits ein offener PR (`gh pr view --json state 2>/dev/null`), direkt darauf committen und pushen; existiert kein offener PR (oder man startet auf `main`), neuen Branch anlegen/nutzen, pushen und automatisch `gh pr create` ausführen. Worktree sauber hinterlassen.

## UI-Audits & Layout-Testing

Konzept-Übersicht: [`docs/UI_AUDIT_GUIDE.md`](docs/UI_AUDIT_GUIDE.md). Die vollständigen Runbooks liegen als Progressive-Disclosure-Skills vor:

- **Lokaler Einzel-View-Audit ([`ui-audit`](.agent/skills/ui-audit/SKILL.md)):** `AUDIT_ROUTE=<route> npm run test:audit` (nur bei dedizierten Audits oder expliziter Aufforderung, nicht bei Standard-Bugfixes).
- **Pre-Release-Audit ([`release-audit`](.agent/skills/release-audit/SKILL.md)):** `Release Audit Auto` / _„Mach ein Pre-Release Audit“_ — Orchestrator + strikt sequenzielle Team-Subagenten (niemals parallel wegen Playwright-Ports & Git-Locks) + finales `Release Audit Gate`.
- **View-/Komponenten-Refactoring #446 ([`view-refactor`](.agent/skills/view-refactor/SKILL.md)):** 1 Branch/PR, frischer Chat pro Phase (`Refactor Assess: <datei>` → `Refactor Phase 1–4: <datei>`).

## Typecheck, Linting & Formatting

- Vor Commit gezielt prüfen: `npm run typecheck` (nie rohes `npx vue-tsc`; bei `vue-tsc` not found zuerst `cd frontend && npm install`) und `npx -y eslint <geänderte-datei>`.
- **Pflicht-Formatierung vor Commit:** `npx -y prettier --write <dateien>` (`npm run format` nur bei repo-weiten Änderungen).
- **Niemals `npx` ohne `-y` / `--yes`** (sonst Hänger ohne TTY).

## Clean Code, Software-Design & Konsistenz

- **Prinzipien:** SoC (Views → Darstellung, Pinia → globaler State, Composables/Utils → Logik, Primitives → generische UI, Backend → HTTP/DB), SRP, KISS, YAGNI, DRY.
- **Fokus:** Nur für die Aufgabe nötige Dateien anfassen, kein ungefragter Scope-Creep.
- **UI & Styling:** Keine CSS-Kopien zwischen Views (Primitives nutzen); `style.css` nur global; `DESIGN.md` beachten; Storybook (`*.stories.ts`) nur auf expliziten Wunsch; Standard-CSS statt Webkit-Präfixe (LightningCSS); für Badges/Pillen/Kreise immer `--radius-pill` (`9999px`) statt `border-radius: 50%`; **konzentrische Ecken- & Abstands-Regel** (`DESIGN.md`): runde Elemente am Anfang/Ende von Pillen sowie rechteckige Flächen mit eigener Kante/Füllung in Container-Ecken brauchen symmetrischen Eck-Abstand (`inset_x === inset_y`) und dynamisch abgeleiteten Innenradius (`@include concentric-parent` / `concentric-child` / `concentric-pill` aus `_controls.scss`); **Animationen & Motion-Primitives (`DESIGN.md`):** für dynamische Listen immer `<AnimatedList>` (kein rohes `<TransitionGroup name="list">`), für Auf-/Zuklappen `<Accordion>`/`<CollapsibleFieldset>`/`<CollapseTransition>` (kein `transition: max-height`), für Dropdowns `<PickerMenu>`/`dropdown-unfold*` und zentrale `--duration-*`/`--ease-*`/`--transition-*`-Tokens aus `style.css` nutzen.
- **Tabler-Icons statt Emojis (strikt):** Für UI-Icons immer `<AppIcon :icon="..." />` (`utils/actionIcons.ts`, `utils/formFieldIcons.ts`, `utils/sectionIcons.ts`) mit `group="actions"` bzw. `group="navigation"` statt Unicode-Emojis oder `group="categories"` verwenden. Ausnahmen nur: benutzerkonfigurierbare Wetter-/Kategorie-Icons (`stores/iconStyle.ts` / `group="categories"` **ausschließlich** für echte Kategorie- bzw. Rollenwerte wie Spot-Kategorien oder Tour-Typen _Ausflug_, _Anreise_, _Weiterreise_ – **niemals** für UI-Steuerungen, Tabs oder Filter-Sektions-Header) und `user.avatar`.
- **Breakpoints:** Keine willkürlichen Pixelwerte — immer Mixins aus `src/styles/_breakpoints.scss` (`media-up`/`down`, `container-down`, `container-app-main-down`) bzw. `BREAKPOINTS` aus `src/tokens/breakpoints.ts` (`mobile-compact` 360, `mobile-sm` 420, `mobile` 480, `tablet-sm` 600, `tablet` 700, `desktop-sm` 800, `desktop-md` 900, `desktop` 1024, `page-max` 1400, `wqhd` 2200, `4k` 3200).
- **ESLint-Code-Style (#712/#714):** Benannte `const`-Konstanten statt Magic Numbers; sprechende Variablennamen (keine 1-Buchstaben-Kürzel außer `_`, `i`/`j`, `e`, `x`/`y`); immer geschweifte Klammern (`curly: all`), Leerzeilen vor/nach Blöcken, `max-depth: 4`, `max-params: 4`, Early Exit / Guard Clauses statt tiefem `else`, kein `else { if }`, keine verschachtelten/redundanten Ternaries.

## Datenmodell-Änderungen (DB-Migrationen)

Jede Änderung an `backend/src/db/index.ts` braucht diesen Check:

1. **Prod-Status prüfen:** `git merge-base` gegen letzten Release-Tag.
2. **Rein additiv:** `ensureColumn` (nullable/DEFAULT), `CREATE TABLE IF NOT EXISTS`.
3. **Vor `dropColumnIfExists`:** Backfill falls Spalte echte Werte haben könnte.
4. **Reihenfolge:** Gegen tatsächlichen DB-Zustand testen.
5. **Migrationstest ergänzen** analog `backend/test/unit/dbMigration.test.ts`.

## Unit-Tests & E2E-Tests

- **Unit (Vitest):** Backend (`:memory:` SQLite), Frontend (isoliert). Bestehende Tests bei Änderungen immer mit anpassen; neue persistente Tests nur vorschlagen, nicht unaufgefordert schreiben.
- **E2E (Playwright):** Ports 3100/5273, Axe via `npm run test:a11y`. Keine Pixel-Diff-Tests (`toHaveScreenshot()`) in der Haupt-Suite. Scratch-Specs vor `page.goto(...)` mit `forceFontDisplayBlock(page)` und Daten aus `e2e/fixtures/seeded-data.json`.

## Token-Effizienz & Kontext-Disziplin

1. **Thread-Hygiene & situationsbezogener Kontext-Check:** Pro Chat 1 zusammenhängende Aufgabe (~30–50 Schritte). Nach Meilensteinen kurze, ehrliche Empfehlung geben:
   - **Schlank (`< ~20` Schritte):** Bei direkter Fortsetzung **im Chat bleiben**; bei neuem Thema optional neuer Chat.
   - **Fortgeschritten (`~20–35` Schritte):** Für letzten Feinschliff bleiben, vor großem nächstem Block neuer Chat.
   - **Schwer (`> ~35–50` Schritte / `> ~150k` Tokens / große Logs):** **Harter Chat-Wechsel** (oder `/compact`) vor jedem neuen Block bzw. vor Nacharbeiten – niemals über > 100 Schritte im aufgeblähten Kontext weiterbauen.
   - **Plan-zu-Code-Reset:** Verbraucht eine Planungsphase bereits `> ~40` Schritte / `> ~100k` Tokens oder umfasst der Plan `> 8` Dateien (z. B. DB + Backend + größere UI), Plan sichern (Artifact/Issue-Kommentar) und die Umsetzung in einem **frischen Chat** starten.
   - **Kopplung mit Model-Routing:** Bei Triage-Stopp **kein** Kontext-Check; bei `T4`-Phasenwechsel Kontext-Check + Ziel-Modell in **einem** Block; bei laufendem `T3`-Orchestrator **kein** manueller Modellwechsel.
2. **Keine Voll-Testsuiten:** Immer gezielte Einzeldateien mit `--bail 1`.
3. **Kompakte Outputs:** Erst `git diff --stat`; lange Listen mit `| head -n 30` begrenzen.
4. **Gezielte Recherche:** Erst `ARCHITECTURE.md` konsultieren; nach 2–3 Fehlversuchen innehalten/fragen statt Endlos-Loop.
5. **Subagenten:** Normale Einzel-Features direkt ohne Subagent; Ausnahme Multi-Team-Workflows wie `Release Audit Auto`.
6. **Keine unaufgeforderten Screenshots & kein `view_file` auf Bilder** (~4.000 Tokens/Bild).

## Issue-Komplexität & Modell-/Thinking-Mapping

Vollständiges Ablaufdiagramm (`🔍️ needs-triage` → `⚠️ needs-refinement` / `✅️ dev-ready` → `🚦️ complexity:*`): [`docs/ISSUE_WORKFLOW_GUIDE.md`](docs/ISSUE_WORKFLOW_GUIDE.md).

> **Harness-Hinweis:** Die Tabelle unten nennt die **Antigravity-/Gemini-4-Modelle**. In **OpenCode Go** laufen stattdessen die OpenCode-Go-/Openweight-Modelle; Harness-Erkennung und vollständiges Mapping stehen im Skill [`triage`](.agent/skills/triage/SKILL.md) (OpenCode: `/triage` bzw. `@triage`). Kurz-Mapping für OpenCode Go:
>
> - 🩵 **`T1`:** `DeepSeek V4.1 Flash 1214` _(Alt: `Claude Haiku 5.5`)_
> - 🟢 **`T2`:** `Kimi K3.2 Flash` _(Alt: `DeepSeek V4.1 Flash 1214`)_
> - 🟡 **`T3`:** **Plan:** `Gemini 4 Argon` / `GLM-5.4` → **Code:** `DeepSeek V4.1 Flash 1214` _(oder `Qwen4 Max`; UI/Screenshots: `MiniMax M4`)_
> - 🔴 **`T4`:** **Plan/Review:** `Kimi K3.1 Pro` _(Alt: `Grok 4.7` / `Gemini 4 Argon`)_ → **Code:** `Qwen4 Max` _(Alt: `MiniMax M4` / `Kimi K3.2 Flash`)_
>
> In OpenCode Go zeigt `DeepSeek V4.1 Flash 1214` nur bei Region `Global` in den Privacy-Settings des Workspaces (sonst auf die Alternativen ausweichen).

Alle Aufgaben (mit/ohne Issue) werden in `T1`–`T4` (`🚦️ complexity:trivial/low/mid/high`) klassifiziert:

- 🩵 **`T1` · `trivial`**: 1–2 Dateien, Typo, Copy, kleiner CSS-Fix, einfacher Test, Config-Bump.
- 🟢 **`T2` · `low`**: 2–5 Dateien, bekanntes Muster, lokales Feature/Refactoring, klare Ursache.
- 🟡 **`T3` · `mid` _(Default)_**: Mehrere Schichten (API + Store + UI + Tests), überschaubare Edge-Cases.
- 🔴 **`T4` · `high`**: Neues Subsystem, komplexe State-/Concurrency-/Offline-Sync-Logik, DB-Migration mit Backfill, Security/Auth, vage Anforderungen/Root-Cause.

| Stufe & Label                              | Setup (Modell & Thinking)                                                                | Wechsel- & Phasen-Modus                                                              | 2.-Agent-Review (Quota-bewusst)                                                             |
| :----------------------------------------- | :--------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------ |
| 🩵 **`T1`** · `complexity:trivial`         | **Gemini 4 Hydrogen (`Low`)**                                                            | Kein Wechsel. Direkt in einem Rutsch.                                                | **Kein 2. Chat** (CI + kurzer Nutzer-Diff-Blick).                                           |
| 🟢 **`T2`** · `complexity:low`             | **Gemini 4 Hydrogen (`Medium`–`High`)**                                                  | Kein Wechsel; Eskalation erst nach 2 Fehlversuchen.                                  | **Kein 2. Chat** (Ausnahme: Eskalation oder Scope-Sprung > 5 Dateien).                      |
| 🟡 **`T3`** · `complexity:mid` _(Default)_ | **Orchestrator (`Gemini 4 Neon Medium`)**                                                | Automatischer Plan-Execute-Split im Chat (**kein automatisches Abschluss-Review!**). | **Selektiv in frischem Diff-Chat (`4 Neon Medium`)** nur bei Risiko-Signalen (siehe unten). |
| 🔴 **`T4`** · `complexity:high`            | **Plan:** `4 Carbon (Medium/High)` · **Code:** `4 Neon (Medium)` / `4 Hydrogen (High)`\* | Bewusster 2-Phasen-Wechsel nach freigegebenem Plan.                                  | **Immer** frischer Review-Chat auf Planungsniveau (`4 Carbon` / `4 Neon High`).             |

_\*`T4`-Umsetzung:_ Bei vollständig ausformuliertem Plan reicht `4 Hydrogen (High)`, sonst `4 Neon (Medium)`. Quota-Fallback (Antigravity): `Claude Sonnet 5.5 (Medium)` ≈ `T3`, `Claude Opus 5.5 (Medium)` ≈ `T4` (OpenCode-Go-Alternativen: siehe Harness-Hinweis oben).

- **Risiko-Signale für selektives `T3`-Diff-Review** (kurzer, frischer Chat auf `gh pr diff <nr>` statt Review im aufgeblähten Bau-Chat):
  - Großer Scope (`> ~8–10` geänderte Dateien oder `> ~300` Zeilen Diff), **oder**
  - Mindestens ein kritischer Bereich: **Security / Auth / HTML-Sanitizing**, **Optimistic UI / Concurrency / Offline-Sync**, **DB-Migration / Backfill**.

### Verbindliches Zero-Code-Triage-Gate (Pflicht vor dem Start)

1. **Zero-Code-Read:** Vor der Einstufung **keine** Code-Dateien lesen und **kein** `grep`/Code-Search starten. Einzige erlaubte Lese-Aktion bei genanntem Issue: `gh issue view <nr> --json number,title,body,labels`.
2. **Label prüfen/setzen:** Fehlt `🚦️ complexity:*` beim Issue, direkt ad-hoc per `gh issue edit <nr> --add-label "🚦️ complexity:<trivial|low|mid|high>"` setzen.
3. **Stopp vs. Go:** Passt das Modell (oder `Orchestrator` für `T3`; in OpenCode Go entspricht `T3` dem Plan→Code-Wechsel `Gemini 4 Argon`/`GLM-5.4` → `DeepSeek V4.1 Flash 1214`), Kompass ausgeben und loslegen. Passt es nicht (zu schwach, deutlicher Overkill wie `Carbon`/`Neon` für `T1`/`T2`, oder Nutzer fragt nach Modell), **hart stoppen** (keine Edits, kein `exit_plan_mode`, kein Kontext-Check), Kompass ausgeben und auf Modellwechsel + „weiter“ warten:
   > **🧭 Triage & Modell-Kompass** _(`#<nr>` oder Aufgabe)_
   >
   > - **Stufe:** _[Stufe & Label]_ | **Setup:** _[Modell + Thinking]_ | **Bereich:** _[1 Zeile]_
   > - **👉 Nächster Schritt:** _[„Setup passt – ich lege los“ ODER „Bitte auf **<Ziel-Modell>** wechseln und kurz ‚weiter‘ schreiben“]_
4. **Leitprinzipien:** Start-Low-and-Escalate (`4 Hydrogen Low`; in OpenCode Go `DeepSeek V4.1 Flash 1214`); kein Wechsel bei `T1`/`T2`; dynamische Eskalation nach 2 Fehlversuchen ohne Label-Drift; neue selbst erstellte Issues immer mit `--label "🚦️ complexity:<...>"`.
5. **Scope-Cap & Refinement-Gate (`T3` & `T4`):** Sobald eine Aufgabe voraussichtlich `> 8–10` Dateien, `> ~800` LoC oder **Logik/State/Map-Layer + größere neue UI** in einem PR bündelt (oder `⚠️ needs-refinement` mit offenen UX-Zuständen trägt), im Kompass explizit vor Context-Creep warnen, einen **Split in 2–3 eigenständige Phasen/PRs** empfehlen und offene UX-Fragen vor Implementierungsstart klären.

## PR-Workflow

### Pre-PR-Self-Checkliste (Pflicht vor Commit & PR)

Vor jedem Commit/PR (insbesondere bei `T3`-Execution ohne separates Review) zwingend gegen `git diff --stat` prüfen:

1. **Release-Notes:** Sichtbare Endnutzer-Änderung gegenüber dem letzten Release-Tag (`$LAST_TAG`)? → Fragment unter `release-notes/pending/<slug>.md` anlegen und `npm run check:release-notes` ausführen.
2. **Lockfile-Sync:** Wurde eine `package.json` (Root, `frontend/`, `backend/`, `e2e/`) geändert? → Zugehörige `package-lock.json` mit aktualisieren (`npm install --package-lock-only` im jeweiligen Paket), niemals desynchronisiert committen.
3. **Optimistic UI & Concurrency:** Werden wiederholte schnelle Nutzer-Aktionen (z. B. Checklisten-Toggles, Likes, Sortierung) optimistisch gespeichert? → Parallele Requests pro Entität serialisieren / coalescen, damit ältere Antworten keinen neueren State überschreiben und Fehler-Rollbacks keinen Folge-Klick vernichten.
4. **UI-Primitives, Styling & E2E-Selektoren:** Vor neuen UI-Controls bestehende Primitives (`frontend/src/components/`, z. B. `SegmentedToggle`, `PickerMenu`, `Button`, `Accordion`, `AnimatedList`, `CollapseTransition`) und `frontend/src/styles/_controls.scss` (`divider-engraved`, `concentric-parent`/`concentric-child`/`concentric-pill` etc.) prüfen statt Eigenbau; bei verschachtelten Boxen/Pillen konzentrische Radien (`R_inner = max(R_outer - inset, R_min)`) und symmetrische Eck-/Pill-End-Abstände prüfen; bei Listen-/Karten-Umbauten Container-Alignment, CSS-Spezifität/`!important`, Auf-/Zuklapp-Animationen und Popover-Positionierung verifizieren; bei umbenannten UI-Labels/Klassen per `rg "<alter-text>" e2e/tests/` betroffene E2E-Selektoren prüfen.
5. **Vollständige Verdrahtung & Cleanup:** Alle Caller/Varianten der geänderten Komponente bzw. Props geprüft, keine verwaisten Referenzen, gezielte Formatierung (`npx -y prettier --write <dateien>`), `npm run typecheck`, `npx -y eslint <dateien>` und fokussierte Tests grün.
6. **Externe Dienste & Datenschutz-Doku:** Werden neue externe Dienste, APIs oder Orts-/Buchungsportale angebunden (z. B. via `placeLink.ts` / `locationInputClassifier.ts`), immer auch die zentrale Dienste-Übersicht in [`README.md`](README.md) (`## 🌐 Angebundene externe Dienste & APIs`) sowie die Datenschutzhinweise in `frontend/src/components/legal/LegalContent.vue` aktualisieren.
7. **Issue-Checkliste & Teilpakete:** Zugehöriges Issue (und bei Sub-Issues auch das Eltern-Issue) auf offene `- [ ]`-Cluster-/Paketpunkte prüfen (`pr-labels.mjs recommend` warnt automatisch; manuell per `node scripts/issue-checklist-sync.mjs inspect`). Bei Teilpaketen **kein** `Fixes #<nr>` (schließt sonst zu früh), sondern im PR-Body `Part of #<nr>: <Paket/Stichwort>` angeben — `.github/workflows/issue-checklist-sync.yml` hakt beim Merge automatisch ab (`Fixes #<nr>` erst beim letzten offenen Paket). Bei Sub-Issues hakt `Fixes #<sub-nr>` den Punkt `- [ ] #<sub-nr>` im Eltern-Issue automatisch beim Schließen ab. Manueller Fallback: `node scripts/issue-checklist-sync.mjs check <nr> --match "<Paket>" --pr <pr-nr>`.

### PR-Erstellung, Screenshots & Release-Notes

- **Automatische PR-Erstellung:** Neuer Branch/Worktree ohne PR (`gh pr view 2>/dev/null`) → pushen und automatisch `gh pr create` mit den passenden Labels aus `node .agent/skills/pr-review/scripts/pr-labels.mjs recommend --gh-flags` (immer `👀️ review:needed`; `🧪️ review:needs-manual-test` **nur** bei sichtbaren UI-/UX-Änderungen für Endnutzer, **nicht** bei reinen Backend-Changes, Cleanup/Refactorings, Token-/Lint-Fixes, Doku, Tests oder Agent-/CI-Workflows) sowie Issue-Referenz (`Fixes #...` bzw. bei Teilpaketen `Part of #<nr>: <Paket>`; `recommend` meldet offene Issue-Checklisten automatisch auf `stderr`). Bei bestehendem PR nur pushen und ggf. `gh pr edit` (nach externen/separaten Review-Fixes wieder `👀️ review:needed` setzen; behebt und verifiziert der Reviewer seine eigenen Polish-Befunde direkt selbst, stattdessen `👍️ review:reviewed` setzen, um doppelte Reviews zu sparen). PRs **niemals automatisch mergen**.
- **PR-Review & Label-System ([`docs/PR_REVIEW_GUIDE.md`](docs/PR_REVIEW_GUIDE.md) & [`.agent/skills/pr-review/SKILL.md`](.agent/skills/pr-review/SKILL.md)):** Offene Nicht-Draft-PRs nutzen orthogonale `review:*`-Labels (`👀️ review:needed` | `🛠️ review:needs-polish` | `👍️ review:reviewed`, `🧪️ review:needs-manual-test` | `✅️ review:manually-tested`, `💬️ review:discussed`, `🚀️ review:ready-to-merge`). Für reine Reviews, Status-Updates und das PR-Board den Skill `pr-review` nutzen (`node .agent/skills/pr-review/scripts/pr-labels.mjs`); für Review + direkte token-schonende Behebung (`flash`-Subagent/Orchestrator-Split) + 0-Token-CI-Polling (`ci-watch.mjs`) den Skill [`review-polish`](.agent/skills/review-polish/SKILL.md) nutzen.
- **Screenshots:** Strikte On-Demand-Pflicht (nie automatisch, kein `view_file` auf Bilder). Ablauf zu Baseline (`docs/screenshots/`), HTML-Diff-Report und Scratch-Screenshots: Skill [`pr-screenshots`](.agent/skills/pr-screenshots/SKILL.md) & [`docs/PR_AND_RELEASE_NOTES.md`](docs/PR_AND_RELEASE_NOTES.md).
- **Release-Notes:** 1 Fragment pro PR unter `release-notes/pending/<slug>.md` (keine für reine Internas). Erlaubte `### `-Kategorien: `Reisen und Urlaube`, `Karte und Navigation`, `Spots, Touren und Unterkünfte`, `Budget und Kasse`, `Kalender und Planung`, `Listen, Notizen und Tagebuch`, `Wetter`, `Verwaltung und Benutzerkonten`, `Design und Bedienung`, `Datenschutz und Sicherheit`, `Einstellungen, Benachrichtigungen und Synchronisation`, `Demo und Feedback`, `Weitere Verbesserungen und Fehlerbehebungen`. Endnutzer-Deutsch **ohne** Backticks, CSS-Variablen, Dateinamen oder Issue-/PR-Nummern; prüfen mit `npm run check:release-notes`. Upgrade-Entscheidungsbaum: [`docs/PR_AND_RELEASE_NOTES.md`](docs/PR_AND_RELEASE_NOTES.md). Pre-Release-Review & `### Highlights`: Skill [`release-notes-review`](.agent/skills/release-notes-review/SKILL.md).
- **Semantische Commits:** Nie fachfremde Themen in einen Riesen-Commit bündeln (`feat:`, `fix:`, `feat!:`, `chore:`, `refactor:`, `docs:`). Jeder Commit muss formatiert, typgeprüft und lauffähig sein.
