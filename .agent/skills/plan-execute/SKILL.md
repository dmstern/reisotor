---
name: plan-execute
description: >-
  Erzwingt den Plan-/Code-Split (Plan auf starkem Modell, Umsetzung auf dem
  günstigen coder-Subagenten) ohne Antigravity-Orchestrator. Kombiniert
  Complexity-Triage (T1-T4) mit einem Plan-Modell-Gate und delegiert das
  Einlesen/Schreiben von Code an den coder-Subagenten. Triggered via
  /plan-execute, @plan-execute (OpenCode) or when the user asks to enforce the
  plan/coding split, orchestrate plan-then-code, or automatically use a cheaper
  model for implementation.
---

# Plan-Execute Split (Orchestrator ohne Antigravity)

Erzwingt für eine Aufgabe den Split **Plan auf dem starken Modell → Code auf dem günstigen `coder`-Subagenten**, damit das große Einlesen und Schreiben von Code nicht im teuren Plan-/Review-Kontext landet. Funktioniert in OpenCode, Claude Code und Antigravity.

> **Aufruf in OpenCode:** `/plan-execute <Aufgabe>` bzw. `@plan-execute`. Der Command lädt diesen Skill über das `skill`-Tool.

## Wann greift der Split?

- **T1/T2 (trivial/low):** Kein Split nötig – direkt auf dem aktuellen Modell umsetzen (kein Orchestrator-Overhead). Kurz ansagen und an die normale Umsetzung übergeben.
- **T3/T4 (mid/high):** Split anwenden – Plan auf dem Plan-Modell, Umsetzung durch `coder`.

## Ablauf (Phasen 0–4)

### Phase 0: Zero-Code-Triage

Komplexität nach Skill `triage` einstufen (T1–T4), **ohne Code zu lesen** (einzige erlaubte Lese-Aktion: `gh issue view <nr> --json number,title,body,labels` bei genanntem Issue). Bei T1/T2 → direkt umsetzen, Skill endet. Bei T3/T4 → weiter.

### Phase 1: Plan-Modell-Gate (Harness-spezifisch)

Sicherstellen, dass der Plan auf einem Modell auf Planungsniveau entsteht (gemäß `triage`-Mapping):

- **OpenCode:** Kein Auto-Switch des Chat-Modells. Ist das aktuelle Chat-Modell **unter** dem Plan-Niveau der Stufe (T3: `Gemini 4 Argon` / `GLM-5.4`; T4: `Kimi K3.1 Pro`), Kompass ausgeben und **hart stoppen** – auf Modellwechsel + „weiter“ warten. Ist es bereits auf/über Plan-Niveau, direkt weiter.
- **Antigravity:** Orchestrator übernimmt den Wechsel via `exit_plan_mode` (Plan-Modell → Execution).
- **Claude Code:** Plan im Haupt-Chat auf dem starken Modell (z. B. `opus`/`sonnet`); kein erzwungener Wechsel.

### Phase 2: Plan (read-only, starkes Modell)

Konkreten Umsetzungsplan erstellen: betroffene Dateien, exakte Änderungen, Edge-Cases, Tests, Risiken. **Keine Edits** in dieser Phase. Bei unklaren Produkt-/UX-Entscheidungen oder Scope-Explosion (>8–10 Dateien) stoppen und Rückfrage bzw. Split in eigenständige Phasen/PRs empfehlen.

### Phase 3: Umsetzung an `coder` delegieren (günstiges Modell)

Plan als präzises Briefing an den `coder`-Subagenten übergeben (Dateien, exakte Änderungen, Pflicht-Checks):

- **OpenCode:** `subagent`-Tool mit `agent: "coder"` (gepinnt auf `opencode-go/deepseek-v4.1-flash`), `prompt: <Briefing>`. Ergebnis asynchron; bei Nachbesserungen dieselbe `sessionID` wiederverwenden.
- **Claude Code:** `coder`-Subagent (`.claude/agents/coder.md`, `model: haiku`).
- **Antigravity:** `invoke_subagent(TypeName: "coder", Model: "flash", Workspace: "inherit", Prompt: <Briefing>)`; Nachbesserungen via `send_message` an denselben Subagenten.
  Der `coder` liest/schreibt Code, formatiert, prüft (Typecheck, gezielte Einzel-Tests `--bail 1`), committet semantisch und pusht den Feature-Branch. Für T4 den Plan vollständig ausformulieren, damit das günstige Code-Modell sicher umsetzt; der starke Plan compensiert mit Detailtiefe + Abnahme.

### Phase 4: Abnahme (starkes Modell) + Standard-Flow

Kurzer Diff-Review der `coder`-Änderungen (`git diff <start>..<neu>`) auf Korrektheit/Seiteneffekte – **kein zweites Voll-Review**. Bei Befunden Nachbesserung über dieselbe `coder`-Session (max. 2 Runden), dann Eskalation an den Haupt-Agenten oder Stopp mit Rückfrage. Danach Standard-Flow gemäß `AGENTS.md` (PR/Labels) bzw. Skill `review-polish` (CI-Green via `ci-watch.mjs`, `review:*`-Labels, 1 PR-Kommentar).

## Leitplanken

- Keine Voll-Test-Suiten; nur gezielte Einzel-Tests `--bail 1`.
- CI niemals roh pollen/loggen: `ci-watch.mjs` (0-Token-Wait) aus `review-polish`.
- Keine Screenshots/Bilder per Read-Tool.
- Niemals auf `main` committen, keine PRs automatisch mergen.
- Pre-Flight `git status --porcelain`; bei Fremdänderungen stoppen + melden.
- Der Split spart Tokens, weil das laute Einlesen/Schreiben/Prüfen im günstigen `coder`-Kontext bleibt; der Haupt-Agent behält nur Plan, Briefing, kurze Abnahme und Labels.

## Modell-Mapping

Vollständiges Plan-/Code-Mapping: Skill `triage`. Code-Modell je Harness: `.agent/agents/coder.md`. Prinzip: **Plan stark, Code günstig via `coder`**; bei T4 zusätzlich frischer Review-Chat auf Planungsniveau (siehe `triage`).
