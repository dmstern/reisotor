# Phase 0: Triage & Zielbild-Assessment (`Refactor Assess: <datei>`)

**Ziel:** Verhindern von _Over-Modularization_ und _Prop-Drilling Hell_. Feststellen, ob ein Refactoring wirklich nötig ist, und Definieren des maßgeschneiderten Phasen-Pfads.

- **Sweet-Spot-Referenz:** Atomare Primitives wie `Modal.vue` (~710 Z.), `Drawer.vue` (~640 Z.), `Card.vue` (~600 Z.) oder `PolaroidStack.vue` (~780 Z.), Orchestratoren wie `AppHeader.vue` (~690 Z., Script nur 101 Z.) sowie hochkohärente Controller wie `TrackPlayback.vue` (~745 Z.), `CoverImagePicker.vue` (~730 Z.), `SpotOrderPicker.vue` (~700 Z.) und `NotificationInbox.vue` (~650 Z., Script nur 146 Z.) enthalten geschlossene Logik und verbleiben nach Phase-0-Triage intakt im gesunden Sweet Spot.

## Ausführungs-Protokoll

````text
Führe Phase 0 (Triage & Zielbild-Assessment) für [KOMPONENTE / VIEW, z. B. frontend/src/views/SettingsView.vue] durch.
Prüfe objektiv und token-sparend, ob und welche Refactoring-Schritte für diese Datei sinnvoll sind.

1. Ist-Zustand & Schichten-Metriken erfassen:
   - Ermittle die Zeilenzahlen der drei SFC-Blöcke (<script>, <template>, <style>).
   - Analysiere die Komplexität: Wie viele Imports, reaktive States (ref/computed), Event-Handler und CSS-Regeln existieren?

2. Rollenanalyse & Sweet-Spot-Prüfung:
   - Handelt es sich um eine legitime Orchestrator-View (z. B. ~1.500–2.000 Zeilen zur Koordination von Karte, Kalender, Drawern und Realtime-Sync)?
   - Wurden bereits in früheren Schritten grobe Klumpen ausgelagert, sodass die Komponente bereits in einem gesunden "Sweet Spot" ist?
   - Stop-Kriterium: Wenn der verbleibende Code kohärent ist und eine weitere Zerlegung nur indifferente Wrapper erzeugen würde -> Transparent begründen und KEIN Refactoring durchführen!

3. Anti-Pattern-Radar (Gefahr von "Separation Hell"):
   - Kopplungs-Kostenrechnung: Würde das Herauslösen von Template-Abschnitten in Subkomponenten dazu führen, dass mehr als 3–4 Props/Emits durchgereicht werden müssen (Prop-Drilling)?
   - Locality of Behavior: Geht der Überblick über Benutzerinteraktionen verloren, wenn zusammenhängender UI-State künstlich auf mehrere Dateien verteilt wird?
   - Echte Synergien: Gibt es tatsächlich wiederverwendbare UI-Elemente (Kandidaten für Primitives) oder in sich geschlossene Großdialoge mit eigenem Lifecycle?

4. Maßgeschneiderte Phasen-Empfehlung ableiten:
   - Lege fest, welche der Phasen 1 bis 4 ausgeführt werden sollen und welche explizit übersprungen werden:
     * Phase 1 (Script): Nur wenn fachliche Logik, Berechnungen oder Form-Drafts sauber in Composables isoliert werden können.
     * Phase 2 (Template): NUR wenn echte Wiederverwendbarkeit vorliegt oder Modals einen autarken Lifecycle haben. Bei hoher Kopplung: Phase 2 überspringen!
     * Phase 3 (Styles): Nur wenn harte @media-Queries, fehlende Design-Tokens oder Enge-Probleme vorliegen.
     * Phase 4 (Review): Zur finalen PR-Konsolidierung des gewählten Pfads.

5. PR-Initialisierung (Single Source of Truth im PR):
   - Phase 0 legt den PR an, damit die Triage-Ergebnisse für Folgesessions persistent verfügbar sind:
     - Initial-Commit durchführen: `git commit --allow-empty -m "refactor(<scope>): phase 0 - triage & target architecture assessment"`.
     - Branch pushen: `git push -u origin <branch>`.
     - Draft-PR erstellen: `gh pr create --draft --title "refactor(<scope>): 4-Phasen-Refactoring <Name> (#446)" --body "..."`.
   - Die PR-Beschreibung MUSS die maßgeschneiderte Phasen-Checkliste (geplante vs. übersprungene Phasen) sowie die Triage-Befunde enthalten:
     ```markdown
     ## Refactoring-Phasen: [Komponenten-Name]
     - [x] Phase 0: Triage & Zielbild-Assessment
     - [ ] Phase 1: Logik & State-Entflechtung (Composables) <!-- [Status: Geplant / Übersprungen] -->
     - [ ] Phase 2: UI-Dekomposition & Subkomponenten <!-- [Status: Geplant / Übersprungen wegen Kopplung] -->
     - [ ] Phase 3: Design-Tokens & Enge-Härtung <!-- [Status: Geplant / Übersprungen] -->
     - [ ] Phase 4: Review, Synergien & Meta-Refinement

     ### 🎯 Triage-Ergebnis & Zielbild (Phase 0)
     - **Rollenanalyse:** ...
     - **Anti-Pattern-Radar:** ...
     - **Maßgeschneiderter Pfad:** ...
     ```

6. Handoff & Ausgabe des nächsten Schritts:
   - Fasse die Analyse kurz und prägnant zusammen (Metriken, identifizierter Pfad, Begründung).
   - Prüfe die PR-Checkliste: Gib als Folge-Trigger die erste **aktive (nicht übersprungene)** Phase aus:
     👉 Nächster Schritt: Öffne einen frischen Chat und starte mit:
     `Refactor Phase <N>: <datei>`
````
