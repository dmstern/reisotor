# Issue-Workflow: Triage, Refinement & Komplexitätsanalyse

Dieses Dokument beschreibt den Lebenszyklus von GitHub-Issues in `dmstern/reisotor` — von der Erfassung (`🔍️ needs-triage`) über fachliches Refinement (`⚠️ needs-refinement`) und Umsetzungsreife (`✅️ dev-ready`) bis zur Komplexitätsanalyse (`🚦️ complexity:*`) und Übergabe in den [PR-Review-Workflow](./PR_REVIEW_GUIDE.md).

## 1. Beteiligte Labels

| Label                   | Bedeutung                                            | Wann gesetzt / entfernt?                                                                                 |
| :---------------------- | :--------------------------------------------------- | :------------------------------------------------------------------------------------------------------- |
| `🔍️ needs-triage`       | Neu eingegangen, noch ungesichtet                    | Standard bei App-Feedback (`githubIssue.ts`) oder neuen Roh-Issues; wird nach der Erstsichtung entfernt. |
| `⚠️ needs-refinement`   | Fachlich / technisch noch unklar                     | Scope, UX, Edge-Cases oder Akzeptanzkriterien müssen erst geschärft werden.                              |
| `✅️ dev-ready`          | Bereit zur Umsetzung                                 | Anforderungen sind klar und abgestimmt; ein Agent oder Entwickler kann direkt starten.                   |
| `🚦️ complexity:trivial` | `T1` · 1–2 Dateien (Typo, Copy, CSS-Fix)             | Setzt Modell-Setup: **Gemini 4 Hydrogen (`Low`)**.                                                       |
| `🚦️ complexity:low`     | `T2` · 2–5 Dateien, klares Muster                    | Setzt Modell-Setup: **Gemini 4 Hydrogen (`Medium`–`High`)**.                                             |
| `🚦️ complexity:mid`     | `T3` · Mehrere Schichten, Default                    | Setzt Modell-Setup: **Orchestrator (`Gemini 4 Neon Medium`)**.                                           |
| `🚦️ complexity:high`    | `T4` · Architektur, Migration, Auth, vage Root-Cause | Setzt 2-Phasen-Setup: **Plan `4 Carbon` → Code `4 Neon`/`4 Hydrogen`**.                                  |

## 2. Ablauf-Diagramm

```mermaid
flowchart TD
    New["Neues Issue (GitHub oder App-Feedback)"] --> Triage["🔍️ needs-triage"]
    Triage --> CheckDup{"Duplikat oder wontfix?"}
    CheckDup -->|"Ja"| Close["👯‍♀️ duplicate / 🤷️ wontfix → Issue schließen"]
    CheckDup -->|"Nein"| CheckSpec{"Anforderungen und Scope klar?"}

    CheckSpec -->|"Nein / Fragen offen"| Refine["⚠️ needs-refinement (needs-triage entfernen)"]
    Refine -->|"Konzept & Akzeptanzkriterien geschärft"| DevReady["✅️ dev-ready (needs-refinement entfernen)"]
    CheckSpec -->|"Ja"| DevReady

    DevReady --> HasComplexity{"🚦️ complexity:* bereits gesetzt?"}
    Triage -.->|"Optional schon bei Erstsichtung"| HasComplexity

    HasComplexity -->|"Nein (Zero-Code-Triage-Gate)"| Classify["gh issue view ohne Code-Read → T1–T4 einstufen & Label setzen"]
    Classify --> Route
    HasComplexity -->|"Ja"| Route{"Komplexitätsstufe & Modell-Check"}

    Route -->|"🩵 T1 · trivial"| M1["Gemini 4 Hydrogen (Low) → direkt umsetzen"]
    Route -->|"🟢 T2 · low"| M2["Gemini 4 Hydrogen (Medium–High) → direkt umsetzen"]
    Route -->|"🟡 T3 · mid"| M3["Orchestrator (4 Neon Medium) → Plan & Umsetzung"]
    Route -->|"🔴 T4 · high"| M4["Plan: 4 Carbon → Freigabe → Code: 4 Neon / 4 Hydrogen"]

    M1 --> PR["PR erstellen mit 👀️ review:needed (+ 🧪️ review:needs-manual-test bei UI-Änderungen) → weiter im PR-Review-Workflow"]
    M2 --> PR
    M3 --> PR
    M4 --> PR
```

## 3. Zusammenspiel der Phasen

- **`⚠️ needs-refinement` vs. `🚦️ complexity:*`:** `needs-refinement` beantwortet _„Wissen wir schon genau, WAS gebaut werden soll?“_, während `🚦️ complexity:*` beantwortet _„Wie komplex wird die Umsetzung und welches Modell braucht der Agent?“_. Ein unlares Issue kann bereits grob eingeschätzt sein (`T4` solange vage) oder erhält sein `🚦️ complexity:*`-Label spätestens beim Wechsel auf `✅️ dev-ready` bzw. im `/triage`-Gate.
- **Zero-Code-Triage-Gate vor dem Start:** Sobald ein Agent auf ein Issue angesetzt wird (mit oder ohne `✅️ dev-ready`), liest er **vorab keinen Code** (`.agent/skills/triage/SKILL.md`), prüft nur `gh issue view`, ergänzt ein fehlendes `🚦️ complexity:*`-Label und stoppt mit dem Triage-Kompass, falls ein Modellwechsel nötig ist.
- **Übergang zum PR:** Nach erfolgreicher Umsetzung legt der Agent automatisch einen Nicht-Draft-PR mit `👀️ review:needed` an — bei sichtbaren UI-/Frontend-Änderungen (`frontend/src/**/*.{vue,scss,css}`) verpflichtend zusätzlich mit `🧪️ review:needs-manual-test`; ab dort greift der Lebenszyklus aus [`PR_REVIEW_GUIDE.md`](./PR_REVIEW_GUIDE.md).

## 4. Große Issues, Cluster & automatischer Checklisten-Sync

Größere Vorhaben nutzen im Repo zwei Muster, die beide automatisch über [`.github/workflows/issue-checklist-sync.yml`](../.github/workflows/issue-checklist-sync.yml) und [`scripts/issue-checklist-sync.mjs`](../scripts/issue-checklist-sync.mjs) (mit Concurrency-Lock gegen parallele Merges) synchronisiert werden:

1. **Inline-Checkliste im Sammel-Issue (z. B. `- [ ] **Paket C** – ...`):**
   - Bei Teilpaketen **nicht** `Fixes #<nr>` verwenden (schließt das Sammel-Issue zu früh), sondern im PR-Body eine eigene Zeile setzen:
     `Part of #<nr>: <Paket/Stichwort>` (z. B. `Part of #969: Paket C`; erst beim letzten offenen Paket `Fixes #<nr>`).
   - Beim **Merge** hakt der Workflow genau den eindeutig passenden offenen Punkt auf `- [x]` ab und hängt optional `(#<pr-nr>)` an. Bei fehlendem oder mehrdeutigem Treffer einer expliziten `Part of`-Zeile kommentiert der Workflow einmalig idempotent am PR.
2. **Eltern-Issue mit Sub-Issues (z. B. `- [ ] #998 — **Paket 1 ...**`):**
   - Der PR nutzt regulär `Fixes #<sub-nr>`. Sobald das Sub-Issue geschlossen wird (außer `not_planned`), hakt der Workflow den passenden Checklisten-Punkt im referenzierten Eltern-Issue automatisch ab (Abhängigkeitshinweise wie _„Abhängig von #694“_ werden bewusst ignoriert).

**Lokale Helfer & Stolperdraht:**

- `node .agent/skills/pr-review/scripts/pr-labels.mjs recommend --gh-flags` prüft referenzierte Issues (inkl. Branch-/Commit-Refs) automatisch mit und meldet offene Checklisten-Punkte auf `stderr` (ohne `--gh-flags`-Stdout zu verändern).
- Manuelle Prüfung oder gezieltes Nachtragen eines einzelnen Punkts:
  - `node scripts/issue-checklist-sync.mjs inspect [--pr <nr> | --issue <nr>]`
  - `node scripts/issue-checklist-sync.mjs check <issue-nr> --match "<Paket>" --pr <pr-nr>`
