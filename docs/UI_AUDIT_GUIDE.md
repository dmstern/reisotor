# UI-Audit-Guide

Dieses Dokument gibt einen kompakten Überblick über die Architektur-Regeln für UI- und Container-Query-Audits in Reisotor sowie die zugehörigen Antigravity-Skills.

> [!NOTE]
> **Vorgelagerte Code-Refactorings:** Für die strukturelle Überarbeitung überlanger oder historisch gewachsener Komponenten vor einem Layout-Audit (Phasen 0 bis 4) siehe den Skill [`.agent/skills/view-refactor/SKILL.md`](../.agent/skills/view-refactor/SKILL.md) (SFC-Schichten-Modell: `<script>` → `<template>` → `<style>`).

---

## 1. Die 3 goldenen Layout-Regeln (Kurzübersicht)

1. **Drawer-Effekt & `@container app-main`:** Auf Desktop (≥ 1024px) schrumpfen stufenlos verstellbare Seitenelemente (`Drawer.vue` 280–860px, `.spots-col` 280px–75cqw) die Breite von `.app-main` auf bis zu ~340px. Inhalts-Komponenten dürfen daher **kein** `@media (min-width: ...)` für Breiten-Entscheidungen nutzen, sondern `@container app-main` oder `flex-wrap: wrap`.
2. **Die 3-Viewport-Matrix (`e2e/tests/helpers/layout.ts`):** Verifikation auf `narrowMobile` (**320x568px**), `mobile` (**390x844px**) und `desktop` (**1280x800px**, inklusive geöffneter und breit gezogener Schublade via `setCalendarDrawerWidth(page, 500)`).
3. **Mathematische Defensiv-Checks:** Kein horizontaler Overflow (`expectNoHorizontalOverflow`), Mindest-Touch-Targets auf Mobile (`expectMinTouchTarget` ≥ 44x44px) und keine Element-Verdeckung (`expectNotCoveredBy`).

Alle Tooling-Details (`e2e/tests/helpers/layout.ts`, `e2e/tests/scratch/audit-template.spec.ts`, `frontend/src/stories/stressFixtures.ts`) liegen in [`.agent/skills/ui-audit/references/layout-rules.md`](../.agent/skills/ui-audit/references/layout-rules.md).

---

## 2. Die Antigravity-Skills für UI-Audits & Releases

### Lokaler Einzel-View-Audit (`ui-audit`)

Wird nach View-/Layout-Änderungen oder in Phase 3 eines Refactorings eingesetzt. Ermittelt die betroffene Route anhand des Git-Diffs, führt `AUDIT_ROUTE=<route> npm run test:audit` token-schonend ohne Screenshots aus und behebt Layout-Kollisionen defensiv gemäß [`DESIGN.md`](../DESIGN.md).

- **Skill & Routen-Mapping:** [`.agent/skills/ui-audit/SKILL.md`](../.agent/skills/ui-audit/SKILL.md)
- **Typische Trigger:** _„UI-Audit machen“_, _„Mach ein UI-Audit zu dem Change von eben“_, _„Layout-Audit für die Änderungen“_

### Pre-Release-Stabilitäts-Gate (`release-audit`)

Vor großen Releases erfolgt eine ganzheitliche visuelle Härtung und Prüfung über alle 6 Fachdomänen — strikt als **Stabilisierung & Polishing ohne Architektur-Refactorings**.

```mermaid
flowchart TD
    Start["<b>Du im Haupt-Chat:</b><br/><i>Release Audit Auto</i>"] --> Orch["<b>Orchestrator-Agent</b><br/><i>Prüft offene/betroffene Teams via git log / gh pr view</i>"]
    subgraph Subagents["<b>Sequenzielle Subagenten (jeweils frisches Kontextfenster!)</b>"]
        T1["<b>Subagent Team X</b><br/><i>1. test:audit & 5 Dimensionen<br/>2. Chirurgische CSS-/Token-Fixes<br/>3. typecheck, eslint & git commit</i>"]
    end
    Orch -->|Spawnt nacheinander pro Team| T1
    T1 -->|Kompakte Befund-/Fix-Tabelle| Orch
    Orch -->|Alle Teams fertig| Gate["<b>Finales Release-Gate (1x am Ende)</b><br/><i>npm run check, Axe-A11y, PR-Update & Push</i>"]
    Gate --> Done["<b>Gesamtbericht an dich</b><br/><i>Ready to merge!</i>"]
```

```mermaid
sequenceDiagram
    autonumber
    actor Du as Du (Entwickler:in)
    participant O as Orchestrator (Haupt-Chat)
    participant S as Subagent (je Team frisch)

    Du->>O: "Release Audit Auto" (bzw. "Mach Team 4 bis 6 fertig")
    Note over O: Ermittelt offene Teams (z. B. Team 4, 5, 6)<br/>Liest selbst KEINEN Komponenten-Code!
    loop Für jedes offene Team (sequenziell!)
        O->>S: invoke_subagent("self") für Team X
        Note over S: Frischer Kontext!<br/>1. test:audit & 5 Dimensionen<br/>2. Chirurgische CSS-/Token-Fixes<br/>3. typecheck, eslint & git commit
        S-->>O: Kurze Befund-/Fix-Tabelle + Commit-Hash
    end
    Note over O: Führt Finales Gate aus:<br/>npm run check & npm run test:a11y<br/>Aktualisiert PR (gh pr edit) & git push
    O-->>Du: Konsolidierte Gesamt-Bilanz aller Teams + PR-Link
```

| Modus                          | Kurz-Trigger                     | Beschreibung                                                                                                                                                                                      |
| :----------------------------- | :------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Vollautomatisch (Default)**  | `Release Audit Auto`             | **Orchestrator + sequenzielle Subagenten:** Arbeitet alle offenen/betroffenen Teams nacheinander in isolierten Subagenten ab, führt am Ende das `Release Audit Gate` aus und aktualisiert den PR. |
| **Einzel-Team** _(optional)_   | `Release Audit: <Team \| Route>` | Prüft, poliert und committet genau ein einzelnes angegebenes Team direkt.                                                                                                                         |
| **Abschluss-Gate** _(einzeln)_ | `Release Audit Gate`             | Führt isoliert `npm run check`, A11y- (Axe) und Release-Notes-Prüfungen für die Merge-Freigabe aus.                                                                                               |

- **Skill, Domänen & Subagenten-Brief:** [`.agent/skills/release-audit/SKILL.md`](../.agent/skills/release-audit/SKILL.md)

### Baseline-Screenshots & HTML-Diff-Report (`pr-screenshots`)

Erzeugt auf ausdrückliche Nutzer-Aufforderung Baseline-Screenshots in `docs/screenshots/` (`npm run generate:screenshots`), aktualisiert Landingpage-Assets und erstellt einen lokalen 3-Spalten-HTML-Diff-Report unter `e2e/.tmp/screenshot-diffs/index.html`.

- **Skill & Befehle:** [`.agent/skills/pr-screenshots/SKILL.md`](../.agent/skills/pr-screenshots/SKILL.md)
