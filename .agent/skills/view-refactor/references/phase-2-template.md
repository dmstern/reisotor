# Phase 2: UI-Dekomposition & Deduplizierung (`<template>`, Subkomponenten & Primitives)

> [!IMPORTANT]
> **Nur bei klarer Empfehlung aus Phase 0 ausführen!**
> Wenn die View eine legitime Orchestrator-Komponente ist oder ein Template-Schnitt mehr als 3–4 Props/Emits erfordern würde (Gefahr von _Prop-Drilling Hell_ oder _Loss of Cohesion_), wird Phase 2 zwingend übersprungen und direkt mit Phase 3 fortgefahren.

**Ziel:** Das Template modularisieren, redundante UI-Muster zusammenführen und bestehende Design-System-Primitives einbinden – ohne unnötige Indirektionen zu schaffen.

## Ausführungs-Protokoll

```text
Führe Phase 2 (UI-Dekomposition & Deduplizierung) für [KOMPONENTE / VIEW, z. B. frontend/src/views/SettingsView.vue] durch.
Der Script-State ist bereits sauber entflochten. Nun wird das <template> modularisiert und auf Wiederverwendbarkeit getrimmt.

0. Pre-Flight Skip-Guard & Triage-Check (Pflicht):
   - Führe zuerst `gh pr view` aus!
   - **Defensiver Abbruch:** Prüfe die Phasen-Checkliste im PR. Wurde Phase 2 in Phase 0 als übersprungen markiert (z. B. `[ ] Phase 2: UI-Dekomposition & Subkomponenten <!-- [Status: Zwingend übersprungen ...] -->`), führe **KEINE Änderungen am Template** durch!
   - Informiere die Nutzerin / den Nutzer transparent ("Phase 2 wurde in Phase 0 explizit übersprungen, da ...") und leite sofort zu Phase 3 über:
     👉 **Nächster Schritt:** Öffne einen **frischen Chat** und starte mit:
     `Refactor Phase 3: <datei>`
   - Stoppe die Ausführung hier vollständig (keine weiteren Tool-Calls / Edits).

1. Synergie-Harvesting vor Neuentwicklung (Bestehendes nutzen):
   - Prüfe vor dem Schnitt neuer Subkomponenten den Synergie-Katalog (`references/synergy-catalog.md`) sowie frontend/src/components/primitives/.
   - Wurden in vorangegangenen Refactorings anderer Views bereits passende Bausteine bereitgestellt (z. B. Listen-Toolbars, Filter-Pills, Accordions, Modal-Shells)? Binde sie direkt ein, statt lokale Doppelgänger zu bauen.

2. Deduplizierung & Konsolidierung (Gemeinsamkeiten vereinen statt klonen):
   - Analysiere wiederkehrende DOM-Muster im Template (z. B. ähnliche Cards, Listeneinträge, Filterleisten).
   - Führe ähnliche Abschnitte zu EINER flexiblen, wiederverwendbaren Subkomponente zusammen, statt blind 3 leicht unterschiedliche Varianten zu kopieren.

3. UI-Primitives sofort nutzen (components/primitives/):
   - Ersetze lokale HTML-Ad-hoc-Elemente (z. B. eigene <button class="btn...">, Badge-Pills oder Card-Container) direkt durch bestehende Primitives:
     Button, IconButton, Card, Badge, Input, DetailRow, EmptyState.
   - Falls ein neues UI-Element mehrfach nützlich ist: Als neues Primitiv unter frontend/src/components/primitives/ anlegen.

4. Subkomponenten & Dialoge schnüren:
   - Kapsele große Modals, Drawers oder eigenständige Abschnitte in neue Kindkomponenten unter frontend/src/components/...
   - Nutze saubere TypeScript defineProps<{...}>() und defineEmits<{...}>(). Da der State in Phase 1 modularisiert wurde, binde Subkomponenten entweder direkt an das passende Composable an oder übergebe minimale, fokussierte Props.
   - Vermeide monolithisches Prop-Drilling ganzer Composable-Return-Typen (z. B. props.form: ReturnType<typeof useForm>) und Destrukturierungen in <script setup>, die Reaktivität gefährden. Modals/Drawers mit isoliertem Formular-Lifecycle sollten ihr Composable bevorzugt direkt selbst instanziieren.
   - Konditionale Teleports & Docks: Werden UI-Elemente je nach Layout in externe Container verschoben (z. B. Schubladen oder Navigationsleisten), kapsele das konditionale Teleportieren in eine schlanke Hilfskomponente (z. B. DockTeleport mit <Teleport v-if="active" :to="to"><slot /></Teleport><slot v-else />), um doppelte Template-Bäume zu vermeiden.
   - Tastatur-Fokus & Collapsibles (:inert): Bei per CSS (z. B. Grid 0fr/1fr) animierten Ein-/Ausklappbereichen stets `:inert="!isOpen ? true : undefined"` setzen, damit verdeckte Formularfelder und Buttons nicht fälschlich per Tab-Taste fokussiert werden können.

5. Lokalisierung & Refinement von State und Assets:
   - Sobald Subkomponenten stehen: Prüfe, ob in Phase 1 erstellte Composables, Helper oder Icon-Definitionen, die ausschließlich in einer einzigen Subkomponente benötigt werden, direkt dorthin umgezogen oder feiner aufgeteilt werden können (z. B. tab-spezifische Reset-Logik direkt im Tab halten; Sektions-Icons direkt in der Subkomponente instanziieren statt im globalen Tab-Composable).
   - Bereinige historische CSS-Klassennamen aus Copy-Paste-Ursprüngen, damit sie zum neuen Kontext passen.

6. Verifikation, PR-Update & Handoff:
   - Führe npm run typecheck und betroffene Tests aus.
   - Schreibe gezielte Unit-Tests (frontend/src/components/<Name>.test.ts) für neue, deduplizierte Kernkomponenten (insbesondere Toolbars, Formularfeld-Gruppen oder Dropdowns) und führe sie isoliert aus (npm --prefix frontend test -- <testdatei>).
   - Formatiere alle geänderten Dateien (npx -y prettier --write <datei>).
   - Führe einen sauberen semantischen Commit durch: `refactor(<scope>): phase 2 - decompose template and integrate primitives`.
   - Aktualisiere die PR-Beschreibung (z. B. via `gh pr edit`): Checkbox für Phase 2 abhaken, extrahierte Subkomponenten und Primitives festhalten.
   - Gib prominent den genauen Kurz-Trigger für den Folge-Schritt im Chat aus:
     👉 **Nächster Schritt:** Öffne einen **frischen Chat** und starte mit:
     `Refactor Phase 3: <datei>`
```
