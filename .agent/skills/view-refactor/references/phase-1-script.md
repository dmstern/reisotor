# Phase 1: Logik- & State-Entflechtung (`<script setup>` & Composables)

**Ziel:** Den Script-Bereich massiv verschlanken, tote Altlasten eliminieren und saubere State-Schnittstellen schaffen. Das Template und die Styles bleiben in diesem Schritt im Wesentlichen unangetastet.

## Ausführungs-Protokoll

```text
Führe Phase 1 (Logik- & State-Entflechtung) für [KOMPONENTE / VIEW, z. B. frontend/src/views/SettingsView.vue] durch.
Ziel ist die Entflechtung des <script setup>-Bereichs, die Beseitigung von Altlasten und das Auslagern von Logik in fokussierte Composables.

0. Pre-Flight PR-Check & Triage einlesen (Pflicht):
   - Führe zuerst `gh pr view` aus!
   - Lies die Triage-Ergebnisse und die individuelle Phasen-Checkliste aus Phase 0 ein.
   - Merke dir den geplanten Phasen-Pfad (insbesondere, ob Phase 2 geplant oder übersprungen ist).

1. Synergie-Harvesting vor Neuentwicklung (Wiederverwenden statt Klonen):
   - Konsultiere vor der Neuerstellung eigener Composables den Synergie-Katalog (`references/synergy-catalog.md`) sowie frontend/src/composables/.
   - Prüfe, ob bereits existierende Composables (z. B. für Filterung, Formulare, Berechtigungen oder Modals) aus vorangegangenen Refactorings direkt wiederverwendet oder leicht generalisiert werden können, anstatt parallele Duplikate zu schaffen.

2. Entrümpelung & Dead-Code-Beseitigung:
   - Identifiziere und lösche unbenutzte Imports, verwaiste ref()s/computed()s, tote Hilfsfunktionen und auskommentierten Code.
   - Beseitige frühere Agenten-Workarounds, redundante Berechnungen oder doppelte State-Haltungen.

3. State & Fachlogik in Composables extrahieren:
   - Lagere zusammenhängende Geschäfts-, Berechnungs-, Filter- oder Sortierlogik in neue, fokussierte Composables unter frontend/src/composables/ (z. B. useSettingsForm.ts, useTripPermissions.ts) oder Pinia-Stores aus.
   - Vermeide riesige "Sammelbecken"-Composables: Schneide Logik gezielt nach fachlichen Domänen (z. B. useUserManagement.ts, usePushSettings.ts).
   - Formular- & Modal-State entkoppeln: Vermeide übergroße "Super-Form"-Composables, die Add- UND Edit-Logik samt Drafts in ein einziges 300+-Zeilen-Objekt stopfen. Trenne Formulare nach Verwendungszweck (z. B. useAddExpenseForm vs. useEditExpenseForm) oder bereite den State so vor, dass Modals ihren lokalen Form-Lifecycle in Phase 2 selbst instanziieren können, anstatt monströse State-Objekte durch die Haupt-View zu schleusen.
   - Definiere klare TypeScript-Interfaces für Optionen und Rückgabewerte.
   - Halte das <script setup> der Hauptkomponente schlank: Es dient nur noch der Orchestrierung und Bereitstellung der Daten.

4. Template & Styles intakt lassen (Verhinderung von Prop-Drilling-Spaghetti):
   - Zerlege in diesem Schritt noch KEIN Template in Kindkomponenten! Zuerst muss der State sauber sein, damit wir in Phase 2 wissen, welche Subkomponente welche Schnittstelle benötigt.
   - Ändere keine CSS-Klassen oder Styles.

5. Verifikation, PR-Update & Handoff:
   - Führe npm run typecheck und betroffene Unit-Tests aus (Backend: npx -y vitest run <testdatei> --bail 1, Frontend: npm --prefix frontend test -- <testdatei> --bail 1).
   - Formatiere alle geänderten und neu erstellten Dateien (npx -y prettier --write <datei>).
   - Führe einen sauberen semantischen Commit durch: `refactor(<scope>): phase 1 - extract composables from <Name>`.
   - Aktualisiere die PR-Beschreibung (via `gh pr edit`): Checkbox für Phase 1 abhaken, Vorher/Nachher-Zeilenstand und extrahierte Composables dokumentieren.
   - Handoff-Intelligenz: Prüfe die PR-Checkliste! Falls Phase 2 laut PR übersprungen ist, überspringe sie zwingend im Handoff-Trigger und gib direkt Phase 3 aus:
     👉 **Nächster Schritt:** Öffne einen **frischen Chat** und starte mit:
     `Refactor Phase <N>: <datei>`
```
