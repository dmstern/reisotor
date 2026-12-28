---
name: release-audit
description: >-
  Ganzheitliches Pre-Release-Stabilitäts-Gate über die 6 Fachdomänen
  (Orchestrator + strikt sequenzielle Team-Subagenten). Aktivieren bei
  „Release Audit Auto“, „Mach ein Pre-Release Audit“, „Pre-Release Audit starten
  / fortsetzen“, „Release Audit: <Team | Route>“ oder „Release Audit Gate“.
---

# Pre-Release-Stabilitäts-Gate (Release Audit)

Vor großen Releases (z. B. neuen Minor- oder Major-Versionen) erfolgt die ganzheitliche visuelle Härtung und Prüfung aller Bereiche der App.

## Leitphilosophie & strikte Sicherheits-Schranke

> [!CAUTION]
> **Stabilisierung & Polishing statt blinder Groß-Refactorings!**
> Ein Pre-Release-Audit darf **niemals als pauschaler „Such-und-Reparier-alles-auf-einmal“-Auftrag** in einem einzelnen Kontext ausgeführt werden (Gefahr von Sycophancy, Aktionismus-Regressionen und Kontext-Kollaps).
> **Verbindliche Regel:** Vor einem Release finden **KEINE Architektur-Refactorings** statt (keine neuen Props/Emits, keine Store-Umbauten, keine Komponenten-Zerlegung). Das Pre-Release-Gate dient ausschließlich der **visuellen Härtung, Konsistenz und chirurgischen Fehlerbehebung**.

## Kurz-Trigger

| Modus                          | Kurz-Trigger                                                                                       | Beschreibung                                                                                                                                                                                                                                     |
| :----------------------------- | :------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Vollautomatisch (Default)**  | `Release Audit Auto` / _„Mach ein Pre-Release-Audit“_ / _„Pre-Release Audit starten / fortsetzen“_ | **Orchestrator + sequenzielle Subagenten:** Arbeitet alle offenen/betroffenen Teams nacheinander in isolierten Subagenten (`self` in Antigravity, `general` in OpenCode) ab, führt am Ende das `Release Audit Gate` aus und aktualisiert den PR. |
| **Einzel-Team** _(optional)_   | `Release Audit: <Team \| Route>`                                                                   | Prüft, poliert und committet genau ein einzelnes angegebenes Team direkt (Details siehe [`references/team-subagent-brief.md`](./references/team-subagent-brief.md)).                                                                             |
| **Abschluss-Gate** _(einzeln)_ | `Release Audit Gate`                                                                               | Führt isoliert `npm run check`, Axe-A11y (`npm run test:a11y`) und Layout-Stichprobe aus (Details siehe [`references/team-subagent-brief.md`](./references/team-subagent-brief.md)).                                                             |

## Striktes Orchestrator-Protokoll (`Release Audit Auto`)

1. **Kontext-Disziplin im Haupt-Chat:** Der Haupt-Agent darf **niemals selbst alle 6 Teams im eigenen Kontextfenster** untersuchen und bearbeiten (Gefahr von Kontext-Kollaps und Attention Dilution). Er liest selbst **keinen** Komponenten-Code, sondern agiert rein als **Orchestrator**.
2. **Status & Git-Delta ermitteln:**
   - Existiert bereits ein laufender Audit-Branch/PR (`gh pr view` / `git log main..HEAD --oneline`), prüft der Orchestrator, welche Teams bereits erledigt sind und welche noch ausstehen.
   - Bei einem Neustart aktualisiert er zuerst die Release-Tags (`git fetch --tags --force`) und ermittelt per Git, welche Frontend-Bereiche seit dem letzten Release-Tag verändert wurden (`git log $(git describe --tags --abbrev=0 --match "v*" 2>/dev/null || echo "v1.0.0")..HEAD --name-only frontend/`), oder nimmt auf Wunsch alle Teams 1–6.
3. **Sequenzielle Subagenten-Orchestrierung (`invoke_subagent` / OpenCode `subagent`):**
   - Für jedes ausstehende Team spawnt der Orchestrator **nacheinander (strikt sequenziell, immer erst warten, bis das vorherige Team fertig ist!)** einen isolierten Subagenten mit dem Arbeitsauftrag aus [`references/team-subagent-brief.md`](./references/team-subagent-brief.md) und den Domänen/Kriterien aus [`references/domains-and-criteria.md`](./references/domains-and-criteria.md):
     - **Antigravity:** `invoke_subagent(TypeName: "self", Workspace: "inherit", Prompt: <Arbeitsauftrag>)`.
     - **OpenCode:** `subagent`-Tool mit `agent: "general"` und `prompt: <Arbeitsauftrag>`. Der Aufruf liefert sofort eine `sessionID`; erst wenn das `<background-result>` des Teams eingetroffen ist, den nächsten Subagenten starten.
   - **Warum strikt sequenziell:**
     1. Keine Port- & DB-Kollisionen bei Playwright (`npm run test:audit` nutzt feste Test-Ports 3100/5273 und eine gemeinsame E2E-SQLite-DB).
     2. Saubere Git-Historie ohne `.git/index.lock` (genau ein atomarer Commit pro Team).
     3. Sicherheitsschranke gegen Aktionismus (strukturelle Umbauten werden als `⏭️ Übersprungen (Nach-Release)` gemeldet).
4. **Finales Gate & Abschlussbericht:**
   - Sobald das letzte Team abgeschlossen ist, führt der Orchestrator einmalig das `Release Audit Gate` (`npm run check`, `npm run test:a11y`, `AUDIT_ROUTE=/trip/1 npm run test:audit`) aus, aktualisiert den PR (`gh pr edit`), pusht den Branch (`git push`) und gibt die konsolidierte Gesamt-Übersicht aller Teams an die Nutzerin / den Nutzer aus.

## Referenzen

- [`references/domains-and-criteria.md`](./references/domains-and-criteria.md): Die 6 Fachdomänen (Team 1–6) und die 5 Prüf-Dimensionen pro Domäne.
- [`references/team-subagent-brief.md`](./references/team-subagent-brief.md): Verbindlicher Arbeitsauftrag pro Team-Subagent (`Release Audit: <Team | Route>`) und Ablauf des finalen `Release Audit Gate`.
