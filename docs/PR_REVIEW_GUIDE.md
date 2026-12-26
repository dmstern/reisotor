# PR-Review- & Label-System

Dieses Dokument beschreibt das systematische Code-Review- und Status-System für Pull Requests in `dmstern/reisotor`. Es sorgt bei mehreren parallelen PRs für einen klaren Überblick über vier Fragen:

1. **Ist das Code-Review schon erfolgt?** (`👀️ review:needed` / `🛠️ review:needs-polish` / `👍️ review:reviewed`)
2. **Muss noch manuell getestet werden oder ist das erledigt?** (`🧪️ review:needs-manual-test` / `✅️ review:manually-tested`)
3. **Haben wir darüber schon gesprochen?** (`💬️ review:discussed`)
4. **Kann der PR gemerged werden?** (`🚀️ review:ready-to-merge`)

## 1. Die GitHub-Labels (`review:*`)

### Code-Review-Stand (exklusiv: maximal 1 Label)

| Label                    | Bedeutung                    | Wann wird es gesetzt?                                                                                                                                               |
| :----------------------- | :--------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `👀️ review:needed`       | Wartet auf Code-Review       | Bei PR-Erstellung (Nicht-Draft) oder nach externen/separaten Fixes auf `needs-polish`.                                                                              |
| `🛠️ review:needs-polish` | Fixes / Feinschliff nötig    | Code-Review hat Blocker, fehlende Tests/Checks oder Polish-Bedarf gefunden.                                                                                         |
| `👍️ review:reviewed`     | Code-Review erfolgt & sauber | Code-Review ist bestanden – auch nach direkter Behebung & Verifikation der Polish-Befunde durch den Reviewer (unabhängig von offenem manuellem Test oder Gespräch). |

### Manueller Test (exklusiv untereinander; entfällt wenn Test n/a)

| Label                         | Bedeutung            | Wann wird es gesetzt?                                                                                                                                                                                                                            |
| :---------------------------- | :------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `🧪️ review:needs-manual-test` | Manueller Test offen | Nur bei sichtbaren UI-/UX-Änderungen für Endnutzer (`frontend/src/**/*.{vue,scss,css}` jenseits kleiner Token-/Cleanup-/Refactoring-Fixes); entfällt bei reinen Backend-, Doku-, Test-, Cleanup- oder Agent-/CI-PRs (`pr-labels.mjs recommend`). |
| `✅️ review:manually-tested`   | Manuell getestet     | Sobald ein manueller/visueller Test im Browser erfolgreich bestätigt wurde.                                                                                                                                                                      |

### Abstimmung & Merge-Freigabe

| Label                      | Bedeutung            | Wann wird es gesetzt?                                                                           |
| :------------------------- | :------------------- | :---------------------------------------------------------------------------------------------- |
| `💬️ review:discussed`      | Gemeinsam besprochen | Sobald Mensch und Agent/Team den PR-Stand besprochen und abgestimmt haben.                      |
| `🚀️ review:ready-to-merge` | Bereit zum Mergen    | Code-Review grün (`👍️`), kein Polish offen und manueller Test erledigt (`✅️`) oder nicht nötig. |

## 2. Typischer Lebenszyklus

```mermaid
flowchart TD
    Start["PR erstellt (Nicht-Draft)"] -->|"UI-/App-Änderung"| Manual["👀️ review:needed + 🧪️ review:needs-manual-test"]
    Start -->|"Kein manueller Test nötig (Doku / CI / Tests-only)"| Review["👀️ review:needed → Code-Review"]

    Manual -->|"Test-Feedback / Nacharbeiten"| ManualFix["Nacharbeiten & Push"]
    ManualFix --> Manual
    Manual -->|"Manuell getestet, passt"| Tested["✅️ review:manually-tested + 👀️ review:needed"]

    Tested --> Review
    Review -->|"Befunde / Polish nötig"| ReviewFix["🛠️ review:needs-polish → Nacharbeiten"]
    ReviewFix --> CIFix["CI-Check & ggf. CI-Fix"]
    Review -->|"Code-Review sauber"| CIFix
    CIFix -->|"CI rot"| ReviewFix
    CIFix -->|"CI grün & Review sauber"| Reviewed["👍️ review:reviewed"]
    Reviewed -->|"✅️ getestet oder Test n/a"| Ready["🚀️ review:ready-to-merge"]
    Reviewed -.->|"Größerer UI-Umbau im Review"| Manual
```

- **Empfohlene Reihenfolge (Token-Effizienz):** Bei UI-/App-PRs zuerst manuell testen und Nacharbeiten abschließen (`✅️ review:manually-tested`), bevor das ausführliche Code-Review (`review-polish`) inklusive Nacharbeiten und CI-Fix läuft. So spart man doppelte Review-Durchläufe; kleinere Code-/Test-/CI-Fixes im Review behalten `✅️ review:manually-tested` und führen direkt zu `🚀️ review:ready-to-merge`.

- **`👍️ review:reviewed` vs. `🚀️ review:ready-to-merge`:** `👍️ review:reviewed` bedeutet ausdrücklich _„Code-Review sauber erfolgt“_ — nicht automatisch mergefertig, solange z. B. noch `🧪️ review:needs-manual-test` offen ist oder erst noch gesprochen werden soll.
- **`💬️ review:discussed`** kann zu jedem Zeitpunkt ergänzt werden, sobald ein Gespräch über den PR stattgefunden hat.
- **`✅️ review:manually-tested`** bleibt bei kleineren Polish-Fixes erhalten; nur nach größeren funktionalen Umbauten wird es bewusst wieder entfernt (`--manual-test needed`), damit erneut getestet wird.
- **Quota-Regel bei Reviewer-Fixes:** Behebt der Review-Agent seine gemeldeten Polish-Punkte auf Nutzerwunsch direkt selbst und verifiziert sie, geht der PR nach dem Push direkt auf `👍️ review:reviewed` statt erneut auf `👀️ review:needed`.

## 3. UI-, Primitives- & Design-System-Gate im KI-Review

Um Konsistenz und Detail-Qualität bereits im automatisierten Code-Review abzufangen (statt erst im manuellen Test), wendet der `pr-review`-Skill bei allen Änderungen an `frontend/src/**/*.{vue,scss,css}` ein zweistufiges UI-Gate an:

1. **Stufe A — Statisches Diff-Gate (immer bei UI-Diffs):** Prüft gezielt gegen [`DESIGN.md`](../DESIGN.md) und [`AGENTS.md`](../AGENTS.md) auf Nutzung bestehender Primitives (`frontend/src/components/primitives/`), zentrale Varianten statt lokaler CSS-Overrides in Fachkomponenten, Design-Tokens (`--space-*`, `--color-*`, `--radius-pill`), konzentrische Ecken & symmetrische Eck-/Pill-End-Abstände (`concentric-parent`/`concentric-child`/`concentric-pill`), Icon-Regeln (`<AppIcon>` statt Emojis, `group="categories"` nur für echte Kategorien/Rollen), Enge-Resilienz (`@container app-main`, `min-width: 0`, `<Teleport to="body">`, Touch-Targets) sowie Konsistenz mit 1–2 Referenz-Komponenten desselben Musters. Verstöße gelten mindestens als **🟡 Polish** (bei Layout-/Dark-Mode-Bruch **🔴 Blocker**) und setzen zwingend `🛠️ review:needs-polish`.
2. **Stufe B — Selektives Layout-Audit (nur bei echten Layout-/Responsive-Umbauten):** Führt bei Änderungen an Grids, Flexbox-Strukturen, Toolbars, Drawern, Modals oder Responsive-CSS gezielt `AUDIT_ROUTE=<route> npm --prefix e2e run test:audit -- --reporter=line` aus (token-schlank ohne Screenshots; Routen-Mapping siehe [`.agent/skills/ui-audit/SKILL.md`](../.agent/skills/ui-audit/SKILL.md)). Bei reinen Copy-, Logik-, Backend- oder isolierten Token-Fixes wird Stufe B übersprungen.

## 4. Antigravity-Skill & CLI-Helfer

Der projektspezifische Antigravity-Skill liegt unter [`.agent/skills/pr-review/SKILL.md`](../.agent/skills/pr-review/SKILL.md) und wird automatisch erkannt.

Typische Aufrufe im Chat:

- **Systematisches Review durchführen:** _„Mach ein Code-Review für PR #901“_ (prüft Diff, Kriterien, setzt Labels und postet eine strukturierte Checkliste als PR-Kommentar).
- **Überblick über alle parallelen PRs:** _„Zeig mir das PR-Board“_ / _„Welche PRs muss ich noch testen?“_.
- **Schnelles Status-Update:** _„Setze PR #900 auf besprochen und manuell getestet“_.

Direkte CLI-Nutzung über das Hilfsskript [`.agent/skills/pr-review/scripts/pr-labels.mjs`](../.agent/skills/pr-review/scripts/pr-labels.mjs):

```bash
# Alle 7 review:*-Labels im Repository anlegen / abgleichen
node .agent/skills/pr-review/scripts/pr-labels.mjs sync

# Übersichtstabelle aller offenen PRs anzeigen
node .agent/skills/pr-review/scripts/pr-labels.mjs board

# Labels sauber aktualisieren (tauscht exklusive Gruppen automatisch)
node .agent/skills/pr-review/scripts/pr-labels.mjs set 901 --review reviewed --manual-test done --discussed true --ready true
```

Bei `recommend` prüft `pr-labels.mjs` zusätzlich referenzierte Issues (und ggf. Eltern-Issues) auf offene `- [ ]`-Checklistenpunkte und erinnert automatisch an `Part of #<nr>: <Paket>` bzw. `Fixes #<nr>`. Details zum automatischen Merge-/Close-Sync stehen in [`ISSUE_WORKFLOW_GUIDE.md`](./ISSUE_WORKFLOW_GUIDE.md) (`scripts/issue-checklist-sync.mjs`).

### Automatisches Review + Fix + CI-Green (`review-polish`)

Sollen offene PR-Kommentare, Feedback aus manuellem Testen und gefundene Code-Review-Schwachstellen direkt im selben Durchlauf token-schonend behoben und bis zu grüner CI verifiziert werden, übernimmt das der Skill [`.agent/skills/review-polish/SKILL.md`](../.agent/skills/review-polish/SKILL.md) (prüft zuerst PR-Kommentare & Test-Feedback, benennt Antigravity-Chat und neu angelegte Worktrees sprechend nach `Review #<nr>: ...` bzw. `pr-<nr>-<kurz-slug>`, beinhaltet alle `pr-review`-Funktionen plus `code-fixer`-Subagent/`flash`-Split und das 0-Token-CI-Skript [`.agent/skills/review-polish/scripts/ci-watch.mjs`](../.agent/skills/review-polish/scripts/ci-watch.mjs)):

```bash
# Kompakter CI-Status (2–3 Zeilen statt vollem statusCheckRollup)
node .agent/skills/review-polish/scripts/ci-watch.mjs status 901

# Im Hintergrund auf grüne CI warten (0 LLM-Tokens während CI läuft)
node .agent/skills/review-polish/scripts/ci-watch.mjs wait 901

# Destillierte Fehler-Logs eines fehlgeschlagenen PR-Runs abrufen
node .agent/skills/review-polish/scripts/ci-watch.mjs logs 901 --max-lines 120
```
