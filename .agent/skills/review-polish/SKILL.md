---
name: review-polish
description: >-
  Full-cycle PR review, token-efficient automated fixing, zero-token CI polling,
  and review:* label management. Includes all pr-review capabilities (PR board,
  review:* label updates, 6-point checklist + 2-stage UI/Primitives/Design-System
  gate, structured PR comments), checks and fixes open PR comments and manual
  test feedback first before the code review, and fixes discovered
  blockers/polish issues via a cheaper model (flash/code-fixer subagent or
  orchestration split) until CI passes. Use when the user asks for
  "review-polish", "review-fix", or to review a PR, address PR/manual-test
  feedback, fix findings directly, and ensure CI is green.
---

# Review-Polish & CI-Green Workflow

Kombiniert das systematische Code-Review aus `pr-review` mit **token-schonender direkter Behebung** (`code-fixer` auf `flash` bzw. Orchestrator-Split), **0-Token-CI-Warten** und abschließender `review:*`-Label-Pflege.

## Helfer-Skripte

- **Label- & PR-Board-CLI** (wiederverwendet aus `pr-review`): [pr-labels.mjs](../../pr-review/scripts/pr-labels.mjs)
  - `node .agent/skills/pr-review/scripts/pr-labels.mjs sync|board|set ...`
- **CI-Wächter & Log-Destillierer**: [ci-watch.mjs](./scripts/ci-watch.mjs)
  - `node .agent/skills/review-polish/scripts/ci-watch.mjs status <pr> [--sha <sha>]`
  - `node .agent/skills/review-polish/scripts/ci-watch.mjs wait <pr> [--sha <sha>] [--timeout 1200] [--max-lines 120]`
  - `node .agent/skills/review-polish/scripts/ci-watch.mjs logs <pr> [--run <runId> --job <jobId>] [--max-lines 120]`
- **Issue-Checklisten-Sync**: [issue-checklist-sync.mjs](../../../scripts/issue-checklist-sync.mjs)
  - `node scripts/issue-checklist-sync.mjs inspect --pr <nr>`
  - `node scripts/issue-checklist-sync.mjs check <issue> --match "<paket>" --pr <nr>`

## Das `review:*`-Label-System (Superset von `pr-review`)

| Dimension               | Labels                                                                 | Regeln & Übergänge                                                                                                                                                                                        |
| :---------------------- | :--------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Code-Review**      | `👀️ review:needed` \| `🛠️ review:needs-polish` \| `👍️ review:reviewed` | Exklusiv (max. 1). **Quota-Regel:** Behebt & verifiziert der Reviewer seine Befunde direkt selbst und CI ist grün → direkt `👍️ review:reviewed`.                                                          |
| **2. Manueller Test**   | `🧪️ review:needs-manual-test` \| `✅️ review:manually-tested`           | Exklusiv (entfällt bei reinen Backend-, Doku-, CI-/Agent-, Test- oder internen Cleanup-/Token-PRs; Prüfung via `pr-labels.mjs set <pr> --manual-test auto`). Nur bei sichtbaren UI-/UX-Änderungen setzen. |
| **3. Merge & Gespräch** | `💬️ review:discussed` \| `🚀️ review:ready-to-merge`                    | `--ready true` nur bei `👍️ review:reviewed` + kein Polish offen + (`✅️ review:manually-tested` oder Test n/a).                                                                                            |

Falls Labels in einem Fork fehlen: `node .agent/skills/pr-review/scripts/pr-labels.mjs sync`.

## Modi

### Modus 1: PR-Board (`board`)

```bash
node .agent/skills/pr-review/scripts/pr-labels.mjs board
```

Tabelle direkt im Chat ausgeben und kurz zusammenfassen, welche PRs auf Review, Gespräch, manuellen Test oder Merge warten.

### Modus 2: Schnelles Label-Update (`set`)

```bash
node .agent/skills/pr-review/scripts/pr-labels.mjs set <pr-nr> \
  [--review needed|needs-polish|reviewed] \
  [--manual-test needed|done|none] \
  [--discussed true|false] \
  [--ready true|false]
```

**Übergangs-Regel:** Meldet der Nutzer _„manuell getestet, passt“_, setze auf einem noch nicht reviewten PR (`👀️ review:needed`) nur `--manual-test done` (damit danach einmalig `review-polish` läuft); liegt bereits `👍️ review:reviewed` vor, setze `--manual-test done --ready true`.

### Modus 3: Review-Only (explizit ohne Fixes)

Wenn der Nutzer ausdrücklich **nur** ein Review ohne Code-Änderungen verlangt, führe Phase 1a + 1b rein lesend (ohne lokale Vorab-Fixes) durch und setze je nach Befund `--review needs-polish` oder `--review reviewed` (+ PR-Kommentar) ohne Phase 2–4.

### Modus 4 (Default): Review → Token-schonender Fix → 0-Token CI-Green → Abnahme

## Token- & Modell-Architektur (Strikt einhalten!)

1. **Rollen-Split:**
   - **Haupt-Agent (Reviewer, starkes Modell):** Diff-Analyse, Risikobewertung, präzises Fix-Briefing, kurze End-Abnahme (`git diff <old>..<new>`), Labels & **genau 1** konsolidierter PR-Kommentar.
   - **Strikte Verbote im Haupt-Agenten:** Keine Routine-Edits oder Format-Runden direkt im teuren Review-Kontext; **niemals** `gh run view --log` / `--log-failed` roh aufrufen (immer `ci-watch.mjs`); **niemals** `gh pr checks` oder `schedule` in einer Polling-Schleife nutzen; **niemals** Screenshots/Bilder per Read-Tool öffnen (`read`, `read_file`, `view_file`).
2. **Fix-Ausführung auf günstigerem Modell (2 Pfade):**
   - **Pfad A — Dedizierter `code-fixer`-Subagent (Standard im Einzel-Modell-Chat):**
     - **Antigravity:** Einmalig definieren über `define_subagent`:
       - `Name`: `"code-fixer"`
       - `EnableWriteTools`: `true`, `EnableSubagentTools`: `false`, `EnableMCPTools`: `false`
       - `SystemPrompt`: Kompakte Reisotor-Umsetzungsregeln (`AGENTS.md`: ESLint `curly: all`, keine Magic Numbers, frühe Returns, `npx -y prettier --write <dateien>`, `npx -y eslint <dateien>`, `npm run typecheck`, nur gezielte Einzel-Tests mit `--bail 1` statt Voll-Suiten, kein Scope-Creep, niemals auf `main` pushen; Rückgabe als kurzes JSON/Markdown mit Commit-SHA, geänderten Dateien, verifizierten Befehlen und offenen Risiken).
       - Aufruf: `invoke_subagent(TypeName: "code-fixer", Model: "flash", Workspace: "inherit", Role: "PR Polish Fixer", Prompt: <Fix-Briefing>)`.
       - Bei CI-Nachbesserungen **denselben** Subagenten via `send_message` wiederverwenden (behält Kontext seiner Änderungen).
     - **OpenCode:** Der Custom-Agent [`code-fixer`](../../../.opencode/agents/code-fixer.md) ist vorkonfiguriert (`mode: subagent`, günstiges Modell, kompakte Reisotor-Regeln). Aufruf mit dem `subagent`-Tool: `agent: "code-fixer"`, `prompt: <Fix-Briefing>`; der Aufruf liefert eine `sessionID` und das Ergebnis asynchron als `<background-result>`. Bei CI-Nachbesserungen **denselben** Subagenten über `subagent` mit derselben `sessionID` fortsetzen (behält Kontext seiner Änderungen).
   - **Pfad B — Orchestrator Plan-Execute-Split:**
     - **Antigravity:** Läuft der Chat bereits im Plan-Execute-Orchestrator, schließt das Planungsmodell Phase 1a + 1b read-only ab und übergibt Fix-Briefing + CI-Watch-Loop via `exit_plan_mode` ans günstigere Execution-Modell.
     - **OpenCode:** Kein `exit_plan_mode`-Auto-Switch; entweder Pfad A (Fix-Subagent) nutzen oder den Nutzer bitten, für die Umsetzung manuell auf das günstigere Modell zu wechseln (T3/T4-Plan→Code-Split gemäß Skill `triage`).
3. **0-Token CI-Polling:**
   - Starte `node .agent/skills/review-polish/scripts/ci-watch.mjs wait <pr> --sha <sha>` als **einzelnen** Hintergrund-Befehl (Antigravity: `run_command` mit `WaitMsBeforeAsync: 5000`, `NotificationTimeoutSeconds: 1200`, `IsDaemon: false`; OpenCode: Shell-Tool mit `background: true`) und **beende den Turn** (keine weiteren Tool-Calls). Das Node-Skript pollt adaptiv im Hintergrund (0 LLM-Tokens!) und weckt dich reaktiv beim Ergebnis.

## Ablauf Modus 4 (Phasen 0–5)

### Phase 0: Pre-Flight, Worktree-Sicherheit & Sprechende Benennung

1. `git status --porcelain` prüfen. Bei uncommitteten Fremdänderungen **sofort stoppen**, Dateien nennen und Nutzer fragen.
2. PR-Metadaten (inkl. `title`, `headRefName`, `headRefOid`, Kommentaren und Reviews) kompakt **ohne** `statusCheckRollup` laden:
   ```bash
   gh pr view <nr> --json number,title,body,state,isDraft,baseRefName,headRefName,headRefOid,labels,files,additions,deletions,comments,reviews
   ```
3. **Sprechende Benennung (Session/Chat & neuer Worktree):** Aus dem PR-Titel (ohne Conventional-Commit-Präfix wie `feat(ui):` oder `docs(agent):`) **2–4 prägnante Wörter** ableiten:
   - **Antigravity-Chat umbenennen (best-effort):** Wenn `$ANTIGRAVITY_LS_ADDRESS`, `$ANTIGRAVITY_CSRF_TOKEN` und `$ANTIGRAVITY_CONVERSATION_ID` gesetzt sind, den aktuellen Chat über `ConversationService/UpdateConversation` (siehe Skill `conversations`) auf `Review #<nr>: <2–4 prägnante Wörter>` umbenennen (z. B. `Review #953: PR-Kommentare in review-polish`) — per kompaktem Node-Einzeiler (`fetch` + `JSON.stringify`, damit Sonderzeichen im Titel nie kaputtes JSON erzeugen; best-effort, blockiert das Review nicht, falls Sandbox lokal blockt). In OpenCode optional den Session-Titel sprechend setzen (kein Pflichtschritt).
   - **Worktree sprechend benennen (beim Neuanlegen):** Stimmt `git branch --show-current` nicht mit `headRefName` überein, zuerst `git worktree list` prüfen (ob ein anderer Worktree den Branch bereits ausgecheckt hat). Wird ein neuer Worktree angelegt (z. B. über `git worktree add ../pr-<nr>-<kurz-slug> <headRefName>`), das Verzeichnis nach `pr-<nr>-<kurz-slug>` benennen (kleingeschrieben, Bindestriche, 2–4 prägnante Wörter aus dem PR-Titel, max. ~40 Zeichen, z. B. `pr-953-review-polish-pr-comments` statt nur `pr-953`). **Schutzregel:** Einen bereits aktiven Worktree der laufenden Session **niemals** per `git worktree move` verschieben (würde das aktive Workspace-`cwd` brechen).
4. Ist der aktuelle Worktree sauber und auf `main`/anderem Branch ohne eigenen Worktree-Bedarf, alternativ `gh pr checkout <nr>` nutzen. **Niemals auf `main` committen**, **niemals PRs automatisch mergen**.

### Phase 1a: PR-Kommentare, Inline-Threads & Manuelles Test-Feedback prüfen (vor dem Code-Review!)

1. Inline-Review-Kommentare zum bereits in Phase 0 geladenen PR token-schonend per `--jq` abrufen:
   ```bash
   gh api --paginate repos/{owner}/{repo}/pulls/<nr>/comments --jq '.[] | {id, path, line: (.line // .original_line), outdated: (.position == null), author: .user.login, created_at, in_reply_to_id, body}'
   ```
2. **Token-Schutz & Relevanz-Filter:** Fokus auf menschliche Kommentare, offene Punkte aus früheren Review-Checklisten und Rückmeldungen aus manuellem Testen seit dem letzten Fix-Commit. Bereits erledigte oder veraltete Bot-Kommentare ignorieren.
3. **Autonomie-Check auf das Feedback:** Unklare Produkt-/UX-Fragen oder große Scope-Erweiterungen **sofort stoppen** (`🛠️ review:needs-polish` + Rückfrage), bevor unnötig Review- oder Fix-Tokens verbraucht werden.
4. **Umsetzung vor dem Code-Review (2 Fälle):**
   - **Funktionales/größeres Test- oder Kommentar-Feedback:** Zuerst über den `code-fixer`-Subagenten bzw. das Execution-Modell lokal umsetzen und gezielt testen (noch **kein** verfrühter CI-Wait!). Danach läuft Phase 1b direkt auf dem aktualisierten Diff — das verhindert ein doppeltes Review auf veraltetem Code.
   - **Kleine, isolierte Punkte (z. B. 1–2 Zeilen Copy/CSS):** Direkt vormerken und gemeinsam mit den Befunden aus Phase 1b in einem einzigen Fix-Briefing & Push in Phase 2 bündeln.

### Phase 1b: CI-Kurzcheck & Systematisches Code-Review

1. Bei **jeder** Issue-Referenz (`Fixes`/`Closes`/`Part of`/`#<nr>`) im PR-Titel oder -Body kurz `gh issue view <issue-nr> --json number,title,body,labels` lesen und zusätzlich `node scripts/issue-checklist-sync.mjs inspect --pr <nr>` ausführen.
2. Kompakten CI-Status abrufen:
   ```bash
   node .agent/skills/review-polish/scripts/ci-watch.mjs status <nr>
   ```
   Ist CI bereits rot (`Exit 1`), sofort destillierten Digest holen und ins Fix-Briefing aufnehmen (behebt Review-Befunde + CI-Fehler in einem Push):
   ```bash
   node .agent/skills/review-polish/scripts/ci-watch.mjs logs <nr> --max-lines 120
   ```
3. Diff (`gh pr diff <nr>` für den Remote-Stand bzw. `git diff origin/<baseRefName>...HEAD -- <pfad>` für gezielte Pfad-Filter und zwingend bei lokalen Vorab-Fixes aus Phase 1a) gegen alle 6 Prüfkriterien aus `pr-review` prüfen:
   1. **Anforderung & Scope:** Erfüllt der PR das Ziel ohne ungewollten Scope-Creep? Bei Cluster-/Teilpaket-PRs sauber `Part of #<nr>: <Paket>` (bzw. `Fixes #<nr>` beim letzten offenen Paket / Sub-Issue) verknüpft oder Checklisten-Punkt abgehakt?
   2. **Korrektheit & Edge-Cases:** Logik, Fehlerbehandlung, Race Conditions, Optimistic-UI-/Offline-Sync-Concurrency, Boundary-Werte.
   3. **Sicherheit & Datenmodell:** Validierung, Auth/`trip_members`-Zugriffsprüfung, XSS/Sanitizing, rein additive DB-Migrationen + Migrationstest (`backend/test/unit/dbMigration.test.ts`).
   4. **Clean Code & Architektur (`AGENTS.md`):** SoC/DRY/KISS, benannte `const` statt Magic Numbers, `curly: all`, frühe Returns, kein Dead Code.
   5. **Verbindliches 2-stufiges UI-, Primitives- & Design-System-Gate** _(Pflicht bei `frontend/src/**/*.{vue,scss,css}`; sonst `➖`)_:
      - **Stufe A (Statisches Diff-Gate):** Bestehende Primitives (`frontend/src/components/primitives/`, `FormField.vue`, `_controls.scss`) statt roher Controls/Eigenbau — keine Ausnahme-Rationalisierung für 3rd-Party-DOM (Leaflet-Popups etc. per `<Teleport>` + UI-Lib-Primitives statt `document.createElement`); keine lokalen `:deep(...)`/`!important`-Overrides oder CSS-Kopien; Tokens (`--space-*`, `--color-*`, `--radius-pill` statt `border-radius: 50%`); **konzentrische Ecken & Abstände (`DESIGN.md`)**: runde Elemente am Rand von Pillen mit symmetrischem End-Padding sowie innere Flächen in Container-Ecken mit symmetrischem Eck-Inset und dynamischem Innenradius (`concentric-parent`/`concentric-child`/`concentric-pill`); `<AppIcon>` (`group="actions"`/`"navigation"`, `group="categories"` nur für echte Kategorien/Rollen); `_breakpoints.scss` + `@container app-main` + `min-width: 0` + `<Teleport to="body">` + Touch-Targets (`>= 44px`); Abgleich mit 1–2 Referenz-Komponenten. Verstöße sind mindestens **🟡 Polish** (Layout-/Dark-Mode-Bruch **🔴 Blocker**).
      - **Stufe B (Selektives Layout-Audit, nur bei echten Layout-/Grid-/Flex-/Drawer-/Modal-/Responsive-Umbauten):** `AUDIT_ROUTE=<route> npm --prefix e2e run test:audit -- --reporter=line` (ohne `AUDIT_SCREENSHOTS=true`!).
   6. **Tests, CI & Release-Notes:** Unit-/E2E-Tests & geänderte E2E-Selektoren aktuell? Lockfile-Sync (`package-lock.json`)? Bei Endnutzer-Änderungen genau 1 valides Fragment in `release-notes/pending/<slug>.md` (keines bei Internas; prüfen mit `npm run check:release-notes`).
4. **Autonomie-Check (Direkt fixen vs. Stopp & Fragen):**
   - **Direkt beheben:** Bugs, Edge-Cases, Validierung, ESLint/Prettier/TS, fehlende/defekte Unit-/E2E-Tests & Selektoren, UI-Gate-Verstöße, Release-Notes-Fragment, Lockfile-Sync, fehlende `Part of #<nr>: <Paket>`-PR-Body-Referenz (per `gh pr edit`) / offener Checklisten-Sync, CI-Fehler.
   - **Harter Stopp (`🛠️ review:needs-polish` + Rückfrage):** Unklare Produkt-/UX-Entscheidung, großer Architektur-Umbau, riskante DB-Migration mit Datenverlust-Risiko, oder Scope-Explosion (`> 8` neue Dateien außerhalb des PR-Scopes).
5. **Kurzschluss bei sauberem PR:**
   - 0 offene Kommentar-/Test-Feedback-Punkte, 0 Review-Befunde und CI bereits `CI_PASSED` (`Exit 0`) → direkt zu Phase 5.
   - 0 offene Kommentar-/Test-Feedback-Punkte, 0 Review-Befunde und CI noch `CI_PENDING` (`Exit 4`) → direkt zu Phase 3 (`ci-watch.mjs wait`).

### Phase 2: Fix-Briefing & Umsetzung auf günstigem Modell

Übergib dem `code-fixer`-Subagenten (Antigravity `Model: "flash"`; OpenCode `agent: "code-fixer"`) bzw. dem Execution-Modell ein kompaktes, konkretes Briefing:

- Branch & aktueller Commit-SHA,
- alle vorgemerkten offenen PR-Kommentar- und manuellen Test-Feedback-Punkte aus Phase 1a (sofern nicht bereits vorab in Phase 1a erledigt),
- nummerierte `🔴 Blocker` und `🟡 Polish` aus Phase 1b (mit `Datei:Zeile`, Ursache und exakter Lösung; triviale `💡 Nits` in derselben Datei optional mitnehmen),
- ggf. destillierter CI-Fehler-Digest aus Phase 1b,
- Pflicht-Checks vor Push: `npx -y prettier --write <dateien>`, `npx -y eslint <dateien>`, `npm run typecheck`, gezielte Einzel-Tests (`--bail 1`), ggf. `npm run check:release-notes`, semantischer Commit (`fix:`/`polish:`) & `git push`.

### Phase 3: 0-Token CI-Watch-Loop & CI-Fixes (max. 2 Runden)

1. Starte `node .agent/skills/review-polish/scripts/ci-watch.mjs wait <pr> --sha <new-sha>` als Hintergrund-Befehl (Antigravity: `run_command` mit `WaitMsBeforeAsync: 5000`, `NotificationTimeoutSeconds: 1200`; OpenCode: Shell-Tool mit `background: true`) und beende den Turn.
2. Reaktion auf das Ergebnis:
   - **`Exit 0` (`CI_PASSED`):** Weiter zu Phase 4.
   - **`Exit 1` (`CI_FAILED`):** Sende den gedruckten destillierten Fehler-Digest (max. ~120 Zeilen) per `send_message` (Antigravity) bzw. `subagent` mit derselben `sessionID` (OpenCode) an `code-fixer`. Braucht der Fixer für einen Job mehr Kontext, nutzt er gezielt `node .agent/skills/review-polish/scripts/ci-watch.mjs logs <pr> --run <runId> --job <jobId> --max-lines 250`. Fixer reproduziert nur den betroffenen Einzeltest lokal (`--bail 1`), fixt, prüft, committet & pusht → danach erneuter 0-Token `ci-watch.mjs wait`.
   - **Flake-Ausnahme:** Scheitert ein einzelner E2E-Shard offensichtlich flaky (Timeout ohne Bezug zum PR-Diff) und läuft lokal 2× grün → max. 1× `gh run rerun <runId> --failed` + erneut `ci-watch.mjs wait`.
   - **Harte Obergrenze:** Maximal **2 automatische CI-Fix-Runden**. Bleibt CI danach rot (oder bei `Exit 3` Timeout / `Exit 2` SHA-Drift) → sofort stoppen, `🛠️ review:needs-polish` setzen, Befund & verbleibenden CI-Fehler im PR kommentieren und Nutzer informieren.
   - **Eskalation:** Scheitert `code-fixer` 2× am selben technischen Problem, übernimmt der Haupt-Agent kurz die Root-Cause-Korrektur oder stoppt sauber mit Rückfrage.

### Phase 4: Kurze Abnahme durch den Reviewer

Nach `CI_PASSED` prüft der Haupt-Agent kurz `git diff <review-start-sha>..<final-sha> --stat` (mit `<review-start-sha>` = initialer `headRefOid` des PRs aus Phase 0, sodass sowohl Phase-1a- als auch Phase-2-Fixes abgedeckt sind) und den kompakten Fix-Diff auf Korrektheit und Seiteneffekte (kein zweites Voll-Review des gesamten PRs!).

### Phase 5: `review:*`-Labels & 1 konsolidierter PR-Kommentar

1. Labels über `node .agent/skills/pr-review/scripts/pr-labels.mjs set <nr> ...` aktualisieren:
   - Nach erfolgreichem Review + Fix + `CI_PASSED`: `--review reviewed` und je nach Änderung `--manual-test needed --ready false` (sichtbare UI-/UX-/API-Änderung ohne `✅️ review:manually-tested`) oder `--ready true` (bereits `✅️` oder Test n/a).
   - **Retest-Regel bei behobenem Test-Feedback:** Wurden sichtbare UI-/UX-/Verhaltensfehler aus manuellem Test-Feedback behoben, setze/behalte `--manual-test needed --ready false` (auch falls zuvor bereits `✅️ review:manually-tested` gesetzt war), damit die geänderten Punkte kurz nachgetestet werden können — es sei denn, der Nutzer hat ausdrücklich auf einen Retest verzichtet.
2. Genau **1** konsolidierten Kommentar via `gh pr comment <nr> --body-file - <<'EOF'` posten:

   ```markdown
   ## 🔍 Code Review & Polish — <Status-Urteil, z. B. "Review & Fixes erfolgt · CI grün · manueller Test offen" / "Ready to Merge">

   **Geprüfter Stand:** `<final-short-sha>` · **CI-Status:** ✅ Grün · **Gesetzte Labels:** `<aktuelle review-labels>`

   <2–3 Sätze Kurzfazit zu Qualität, vorgenommenen Fixes (inkl. PR-Feedback) und Gesamteindruck.>

   ### Checkliste

   | Bereich                        |      Status       | Kurznotiz |
   | :----------------------------- | :---------------: | :-------- |
   | Anforderung & Scope            |   ✅ / ⚠️ / ❌    | ...       |
   | Korrektheit & Edge-Cases       |   ✅ / ⚠️ / ❌    | ...       |
   | Sicherheit & Datenmodell       |   ✅ / ➖ / ❌    | ...       |
   | Clean Code & Architektur       |   ✅ / ⚠️ / ❌    | ...       |
   | UI, Primitives & Design-System | ✅ / ⚠️ / ❌ / ➖ | ...       |
   | Tests, CI & Release-Notes      |   ✅ / ⚠️ / ❌    | ...       |

   ### Direkt behobene Befunde & PR-Feedback _(falls Fixes vorgenommen wurden)_

   - ✅ **PR-Feedback / Manueller Test (`<fix-short-sha>`):** Bezug auf Kommentar/Test-Punkt — Kurzbeschreibung von Problem & Fix.
   - ✅ **Review-Befund (`<fix-short-sha>`):** `pfad/zur/datei.ts:42` — Kurzbeschreibung von Problem & Fix.

   ### Offene Punkte _(nur falls Abbruch/Rückfrage nötig war)_

   - 🔴/🟡 `pfad/zur/datei.ts:88` — Konkreter offener Punkt.

   ### Manueller Test-Check _(nur bei `🧪️ review:needs-manual-test`)_

   - [ ] <Konkreter Prüfschritt im Browser / Flow (inkl. Retest-Checks zu behobenem Test-Feedback)>

   ---

   👉 **Nächster Schritt:** <z. B. „Manuell testen und mit `✅️ review:manually-tested` + `🚀️ review:ready-to-merge` freigeben.“ oder „Bereit zum Merge.“>
   ```

3. Kurze Abschlussmeldung im Chat: Urteil, Fix-Commit-SHAs, CI-Status, gesetzte Labels und Link zum PR-Kommentar.
