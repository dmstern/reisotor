# Phase 4: Konsolidierung, Review & Meta-Refinement (`Refactor Phase 4: <datei>` / `Refactor Review: <datei>`)

**Ziel:** Ganzheitliche Konsolidierung aller Änderungen im Branch, Aufspüren von übrig gebliebenen Altlasten oder Redundanzen über alle Schichten hinweg, Erfassung von Cross-View-Synergien für künftige Sessions, Vorbereitung der finalen PR-Bilanz und iterative Schärfung des Refactoring-Prozesses auf Meta-Ebene.

## Ausführungs-Protokoll

```text
Führe Phase 4 (Konsolidierung, Review & Meta-Refinement) für [KOMPONENTE / VIEW, z. B. frontend/src/views/SettingsView.vue] durch.
Alle drei Schichten (<script>, <template>, <style>) wurden in den Vorphasen überarbeitet. Nun erfolgt die ganzheitliche Konsolidierung, der Synergie-Transfer und der Meta-Review.

0. Pre-Flight PR-Check & Zwischenbilanz einlesen (Pflicht):
   - Führe zuerst `gh pr view` aus!
   - Lies die Vorarbeiten aller bisherigen Phasen und die Checkliste ein.

1. Branch-weites Diff- & Konsolidierungs-Review:
   - Analysiere das gesamte Diff des aktuellen Branches gegen main (git diff main...HEAD --stat).
   - Prüfe auf Rest-Altlasten über alle Phasen hinweg: Gibt es verwaiste Imports, ungenutzte Types/Interfaces, tote CSS-Klassen oder versehentlich stehen gelassene Debug-Logs/Kommentare?
   - Gezielter Altlasten-Scan: Suche nach temporären Unterstrich-Präfixen (z. B. `_store = useStore()`), die beim Auslagern in Phase 1 verwaist zurückblieben, sowie nach toten Selektoren aus früher durch Primitives ersetzten Ad-hoc-Elementen (z. B. `.info-dropdown` vs. `InfoPopover`).
   - Scoped-CSS & Subkomponenten-Audit: Prüfe, ob Selektoren, die Kindkomponenten-Elemente ansprechen, korrekte `:deep()`-Selektoren nutzen oder ob Klassen direkt per Prop/Attribute an die Subkomponente übergeben werden, damit Responsive-Regeln in Breakpoints zuverlässig greifen.
   - Konsistenz-Check: Wurden Composables und Subkomponenten einheitlich benannt und modular in den vorgesehenen Verzeichnissen (frontend/src/composables/, frontend/src/components/...) abgelegt?

2. Cross-View-Synergien & Wiederverwendungs-Transfer (Wissen an nächste Sessions weitergeben):
   - Synergie-Radar für Folge-Views: Analysiere die in diesem Durchlauf neu geschaffenen Composables und Subkomponenten: Welche davon enthalten universelle Muster, die auch in anderen noch zu überarbeitenden Views vorkommen (z. B. TodoView, ShoppingListView, PackingListView, ExcursionsView, BudgetView)?
   - Promotion-Check (Lokale Subkomponente -> Primitiv / Shared): Eignet sich ein Baustein für mehr als diese eine View? Wenn ja: Verschiebe ihn direkt auf Primitiv- oder Shared-Ebene (frontend/src/components/primitives/ oder components/common/), statt ihn im lokalen View-Ordner zu isolieren, und statte ihn mit sauberen Props/Slots aus.
   - Synergie-Katalog pflegen: Trage neu bereitgestellte Bausteine und ihre potenziellen Ziel-Views direkt in `.agent/skills/view-refactor/references/synergy-catalog.md` ein, damit nachfolgende Sessions bei Phase 1 und 2 sofort darauf zugreifen können.

3. Finale Verifikation & CI-Readiness:
   - Führe npm run typecheck und die fokussierten Unit-Tests der neuen Subkomponenten/Composables aus (Backend: npx -y vitest run <testdatei> --bail 1, Frontend: npm --prefix frontend test -- <testdatei> --bail 1).
   - Stelle sicher, dass alle geänderten Dateien mit Prettier formatiert sind (npx -y prettier --write <dateien>).
   - Prüfe git status auf absolute Sauberkeit (keine ungetrackten Testdateien, Scratch-Specs oder temporäre Artefakte).

4. PR-Walkthrough, finale PR-Aktualisierung & Bilanz:
   - Aktualisiere die finale PR-Beschreibung (via `gh pr edit`):
     - Alle durchlaufenen Phasen in der Checkliste abhaken (`[x]`).
     - Vorher/Nachher-Gesamtzeilenbilanz der Haupt-View / Komponente.
     - Liste neu entstandener Composables (inkl. fachlicher Domäne).
     - Liste neu entstandener Subkomponenten & genutzter Primitives.
     - Vereinheitlichte Design-Tokens und behobene Enge-/Layout-Probleme.
     - Identifizierte Cross-View-Synergien und aktualisierter Synergie-Katalog.
   - Führe einen sauberen semantischen Commit durch: `refactor(<scope>): phase 4 - consolidation, synergies and pr summary`.

5. Meta-Evaluation & Chat-Abschluss:
   - Reflektiere den Durchlauf: Gab es spezifische Hürden oder wiederkehrende Fallstricke (z. B. Reaktivitätsverlust beim Prop-Passing, Container-Query-Sonderfälle, unvollständige Mockups in Tests)?
   - Schärfe bei Bedarf direkt die Prompts in `.agent/skills/view-refactor/` oder die Design-Vorgaben in `DESIGN.md` additiv mit den neu gewonnenen Erkenntnissen nach, damit nachfolgende Refactorings automatisch davon profitieren.
   - Informiere den Nutzer, dass das gesamte Refactoring im PR konsolidiert ist und der PR nun bereit für das finale Review ist.
```
