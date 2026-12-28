---
name: triage
description: >-
  Zero-Code-Triage-Gate & Model-Routing-Check (T1-T4) für Antigravity (Gemini 4)
  und OpenCode Go / Openweight-Modelle. Triggered via /triage, @triage (OpenCode)
  or when the user asks to assess task complexity, choose the right model and
  thinking level, or check for model overkill before reading code.
---

# Zero-Code Triage & Model Routing

Führe eine reine Komplexitäts- und Modell-Einschätzung durch, **ohne die Aufgabe zu lösen und ohne Code einzulesen**.

> **Aufruf in OpenCode:** Skill per `@triage` oder Slash-Command `/triage` laden (der Command weist das Modell an, diesen Skill über das `skill`-Tool zu laden).

## Strikte Leitplanken

1. **Zero-Code-Read:** Lies **keine** Quelldateien, starte **kein** `grep`/Code-Search, führe **keine** Edits aus und rufe **kein** `exit_plan_mode` auf (Antigravity); starte in OpenCode keine Umsetzung oder Edits.
2. **Einzige erlaubte Lese-Aktion:** Wenn eine GitHub-Issue-Nummer genannt wird, prüfe sie per `gh issue view <nr> --json number,title,body,labels`.
3. **Issue-Label (optional, bei GitHub-Issues):** Fehlt ein `complexity:*`-Label im Repo, prüfe kurz per `gh label list --search "complexity"` die exakte Schreibweise (z. B. `🚦️ complexity:...`) und ergänze das passende Label per `gh issue edit <nr> --add-label "<label>"`.
4. **Harter Stopp:** Nach Ausgabe des Kompasses **immer anhalten** (kein Kontext-Check, keine weiteren Tool-Calls) und auf Modellwechsel bzw. ein kurzes „weiter“ warten.

## 4-Stufen-Matrix (T1–T4)

| Stufe                                      | Kriterien                                                    | Empfohlenes Setup                                                                                   | Modus / Wechsel                                                   | 2.-Agent-Review                                    |
| :----------------------------------------- | :----------------------------------------------------------- | :-------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------- | :------------------------------------------------- |
| 🩵 **T1 · Trivial** (`complexity:trivial`) | 1–2 Dateien, Typo, Copy, CSS-Fix, kleiner Test               | **Gemini 4 Hydrogen (`Low`)**                                                                       | Kein Wechsel (direkt in einem Rutsch).                            | Kein 2. Chat (CI + Nutzer-Diff).                   |
| 🟢 **T2 · Lokal** (`complexity:low`)       | 2–5 Dateien, bekanntes Muster, klare Ursache                 | **Gemini 4 Hydrogen (`Medium`–`High`)**                                                             | Kein Wechsel (Eskalation erst nach 2 Fehlversuchen).              | Kein 2. Chat (außer Eskalation / >5 Dateien).      |
| 🟡 **T3 · Standard** (`complexity:mid`)    | Mehrere Schichten (API + Store + UI + Tests), Edge-Cases     | **Orchestrator (`Gemini 4 Neon Medium`)**                                                           | Automatischer Plan-Execute-Split im Chat (**kein** Auto-Review!). | Selektiv (frischer Diff-Chat bei Risiko-Signalen). |
| 🔴 **T4 · Kritisch** (`complexity:high`)   | Neues Subsystem, DB-Migration, Auth/Security, Root-Cause-Bug | **Plan/Review:** `4 Carbon (Medium/High)`<br>**Code:** `4 Neon (Medium)` _oder_ `4 Hydrogen (High)` | Bewusster Wechsel nach freigegebenem Plan.                        | Immer frischer Review-Chat auf Planungsniveau.     |

- **Quota-Fallback (Antigravity):** `Claude Sonnet 5.5 (Medium)` ≈ T3, `Claude Opus 5.5 (Medium)` ≈ T4.

## Harness-Erkennung (Antigravity vs. OpenCode Go)

Prüfe **ohne zusätzliche Tool-Calls** (anhand von eigenem Systemkontext, Tool-/Harness-Namen und aktuellem Modell), in welcher Umgebung die Session läuft:

1. **Explizite Angabe hat Vorrang:** Nennt der Nutzer ausdrücklich `OpenCode`/`Openweight` oder `Antigravity`/`Gemini`, nutze diese Empfehlungsspalte.
2. **Antigravity erkannt:** Empfiehl ausschließlich das passende **Gemini-4-Setup** (bzw. Antigravity-Quota-Fallback) aus der 4-Stufen-Matrix.
3. **OpenCode erkannt:** Empfiehl ausschließlich das passende **OpenCode-Go- / Openweight-Modell** aus dem Mapping unten.
4. **Unklar / nicht eindeutig erkennbar:** Gib beide Zeilen (`Antigravity` + `OpenCode Go`) aus.

## OpenCode Go / Openweight-Mapping

Referenz-Übersetzung für Sessions in **OpenCode Go** (bzw. bei expliziter Nachfrage):

| Antigravity (Referenz)                 | OpenCode Go (Empfehlung)                                                      | Alternative                                             | Wann / Warum                                                                                                             |
| :------------------------------------- | :---------------------------------------------------------------------------- | :------------------------------------------------------ | :----------------------------------------------------------------------------------------------------------------------- |
| **`Gemini Helium`** _(Default)_        | **`DeepSeek V4.1 Flash 1214`** _(oder `... Fast`)_                            | **`Claude Haiku 5.5`**                                  | Schnelles, sparsames Arbeitspferd für alltägliche Edits, Tests und Agent-Loops (T1/kleine Edits).                        |
| **`Gemini Hydrogen`**                  | **`Kimi K3.2 Flash`**                                                         | **`DeepSeek V4.1 Flash 1214`**                          | Flotter Allrounder für schnelle Umsetzung, Skripte und große Kontexte (1M Tokens) ohne Limit-Burn (T1–T2).               |
| **`Gemini Neon`**                      | **`Qwen4 Max`**                                                               | **`MiniMax M4`** _(stark bei UI/Screenshots)_           | Starkes Mittelding für anspruchsvolles tägliches Coding und Multi-File-Refactors (T3/T4-Code).                           |
| **`Gemini Carbon`**                    | **`Kimi K3.1 Pro`**                                                           | **`Grok 4.7`** _(oder `Gemini 4 Argon`)_                | Schwere Reasoning-Modelle für komplexe Architektur, hartnäckige Bugs und lange Repo-Analysen (T4-Plan/Review).           |
| **`Orchestrator`** _(Plan + Executor)_ | **Plan:** `Gemini 4 Argon` / `GLM-5.4` → **Code:** `DeepSeek V4.1 Flash 1214` | **Plan:** `Kimi K3.1 Pro` → **Code:** `Kimi K3.2 Flash` | **Kein Auto-Switch in OpenCode Go:** kurz im großen Modell planen, dann fürs Umsetzen manuell auf Flash umschalten (T3). |
| **`Claude Sonnet 5.5`**                | **`Qwen4 Max`**                                                               | **`GLM-5.4`**                                           | Verlässliche Code-Qualität für größere Features und saubere Reviews (T3-Fallback).                                       |
| **`Claude Opus 5.5`**                  | **`Grok 4.7`**                                                                | **`Kimi K3.1 Pro`**                                     | Schwergewichte für die ganz harten Brocken mit maximaler Genauigkeit (T4-Fallback).                                      |

**Kurz-Mapping auf T1–T4:**

- 🩵 **T1:** `DeepSeek V4.1 Flash 1214` _(oder `... Fast`)_ · Alt: `Claude Haiku 5.5`
- 🟢 **T2:** `Kimi K3.2 Flash` · Alt: `DeepSeek V4.1 Flash 1214`
- 🟡 **T3:** **Plan:** `Gemini 4 Argon` / `GLM-5.4` → **Code:** `DeepSeek V4.1 Flash 1214` _(oder durchgehend `Qwen4 Max`; bei UI/Screenshots: `MiniMax M4`)_
- 🔴 **T4:** **Plan/Review:** `Kimi K3.1 Pro` _(Alt: `Grok 4.7` / `Gemini 4 Argon`)_ → **Code:** `Qwen4 Max` _(Alt: `MiniMax M4` / `Kimi K3.2 Flash`)_

> **Hinweis OpenCode Go (Region `Global`):** `DeepSeek V4.1 Flash 1214` (inkl. `... Fast`) ist in Workspaces mit der Standard-Region **Europe & United States** blockiert und erscheint in `/models` sonst nicht. Ein Admin muss in **Settings › Privacy › Regions** `Global` aktivieren; alternativ auf `Claude Haiku 5.5` bzw. `Kimi K3.2 Flash` ausweichen.

## Scope- & Review-Regeln

- **Scope-Cap & Refinement-Gate (`T3` & `T4`):** Sobald eine Aufgabe voraussichtlich `> 8–10` Dateien, `> ~800` LoC oder **Logik/State/Map-Layer + größere neue UI** in einem PR bündelt (oder `⚠️ needs-refinement` mit offenen UX-Zuständen trägt), im Kompass explizit vor Context-Creep warnen und einen **Split in 2–3 eigenständige Phasen/PRs** (z. B. Logik/State vs. UI) empfehlen – statt einen > 100-Schritte-PR in einem Rutsch zu bauen.
- **Review-Schwelle:** `T1`/`T2` kein zweiter Chat; `T3`-Orchestrator macht **kein** Auto-Review → frischer Diff-Chat (`gh pr diff <nr>`) nur bei Risiko-Signalen (`>8–10` Dateien / `>300` LoC / Security / Sanitizing / Optimistic State & Concurrency / DB-Migration / Auth); `T4` immer frischer Review-Chat.

## Pflicht-Output (genau dieses kompakte Format)

> **🧭 Triage & Modell-Kompass** _(`#<nr>` oder Aufgabe)_
>
> - **Stufe:** _[🩵 T1 / 🟢 T2 / 🟡 T3 / 🔴 T4]_ · _[`complexity:<...>` oder ohne Issue]_
> - **Empfohlenes Setup:** _[Erkannter Harness: **Antigravity** → Gemini 4 Modell + Thinking-Level | **OpenCode Go** → Openweight-/Go-Modell (bei T3/T4 ggf. Plan → Code + Alt bei UI/Screenshots). Nur bei unklarer Erkennung beide Zeilen ausgeben.]_
> - **Vermuteter Bereich:** _[1 kurze Zeile, welche Schicht/Dateigruppe vermutlich betroffen ist]_
> - **👉 Nächster Schritt:** _[„Setup passt – sag einfach ‚weiter‘“ ODER „Bitte auf **<Ziel-Modell>** wechseln und kurz ‚weiter‘ schreiben“]_
