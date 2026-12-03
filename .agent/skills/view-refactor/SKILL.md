---
name: view-refactor
description: >-
  Phasen-basiertes View- und Komponenten-Refactoring (Phasen 0 bis 4, #446) mit
  1 Branch/PR und frischem Chat pro Phase. Aktivieren bei „Refactor Assess:
  <datei>“, „Refactor Triage: <datei>“, „Refactor Phase 1: <datei>“ bis
  „Refactor Phase 4: <datei>“, „Refactor Review: <datei>“ oder der
  strukturellen Überarbeitung überlanger Vue-SFCs. Für Pre-Release-Audits ohne
  Architektur-Refactorings stattdessen `release-audit` verwenden.
---

# View- & Komponenten-Refactoring (Phasen 0 bis 4)

Systematische Qualitätsprüfung und zielgerichtete Überarbeitung überlanger oder historisch gewachsener Views und Komponenten in Reisotor (z. B. im Rahmen von Refactoring-Tickets wie `#446`).

> [!NOTE]
> **Pre-Release-Stabilitäts-Gate:** Für die ganzheitliche visuelle Härtung, Polishing und Stabilitätsprüfung vor einem Release (ohne Architektur-Refactorings) den Skill [`release-audit`](../release-audit/SKILL.md) verwenden.

## Leitphilosophie: Keine blinde Fließbandarbeit – Triage vor Aktion!

Ein stures, lineares Abarbeiten aller Phasen ohne vorherige Prüfung führt zu **Over-Modularization (Über-Modularisierung)**, **Prop-Drilling-Spaghetti** und dem Verlust von Kohäsion (_Loss of Locality of Behavior_ / _Indirection Hell_).

- **Legitime Orchestratoren vs. God-Components:** Eine View, die komplexe UI-Bereiche wie Karte, Schubladen, Routing und Realtime-Sync koordiniert, ist oft bei ~1.500–2.000 Zeilen im gesunden **Sweet Spot**. Sie krampfhaft in 10 isolierte Mikro-Komponenten zu zerlegen, schadet Lesbarkeit und Reaktivität.
- **Fundamentale Basis-Primitives, Layout-Orchestratoren & autarke Controller:** Atomare Primitives (`Modal.vue`, `Drawer.vue`, `Card.vue`, `PolaroidStack.vue`), Orchestratoren (`AppHeader.vue`) sowie hochkohärente Controller (`TrackPlayback.vue`, `CoverImagePicker.vue`, `SpotOrderPicker.vue`, `NotificationInbox.vue`) enthalten geschlossene Verhaltens- und Visualisierungs-Logik — sie verbleiben nach Phase-0-Triage intakt im Sweet Spot.
- **Kopplung vor Zeilenreduktion:** Braucht ein Template-Block mehr als 3–4 Props/Emits und wird nirgendwo sonst wiederverwendet? **Dann bleibt er im Template der View!**
- **Flexibler Pfad:** Jedes Refactoring beginnt zwingend mit **Phase 0 (Triage)**, um den optimalen Pfad festzulegen (z. B. Phase 2 überspringen, nur CSS/Tokens in Phase 3, oder Stopp im Sweet Spot).

## Verbindlicher Workflow: 1 Branch/Worktree, 1 PR, Frischer Chat pro Phase

1. **Ein Branch & ein Worktree pro Refactoring-Ziel** (z. B. `refactor/excursions-view`).
2. **Ein einziger PR für den gesamten Durchlauf (Single Source of Truth):** Phase 0 initialisiert den Draft-PR (`gh pr create --draft`) mit der maßgeschneiderten Phasen-Checkliste und dem Triage-Zielbild.
3. **Frischer Chat pro Phase (Token- & Kontext-Schutz):** Für jede Phase wird eine neue Agent-Session geöffnet.
4. **Pre-Flight-Check zu Beginn jeder Folgephase (Pflicht):** In Phase 1–4 zuerst `gh pr view` ausführen, um Triage-Vorgaben und übersprungene Phasen einzulesen.
5. **Pflicht-Abschluss jeder Phase (Handoff & PR-Update):**
   - Gezielte Tests (`npm run typecheck`, betroffene Unit-Tests) und Formatierung (`npx -y prettier --write <dateien>`).
   - Semantischer Commit (`refactor(<scope>): phase X - ...`).
   - PR-Beschreibung per `gh pr edit` aktualisieren (Checkbox abhaken, Zwischenbilanz eintragen).
   - **Nächsten aktiven Kurz-Trigger** im Chat prominent ausgeben (übersprungene Phasen direkt überspringen).

## Kurz-Trigger & Routing (Progressive Disclosure)

Lies **ausschließlich** die zur angeforderten Phase gehörende Referenz-Datei (und bei Phase 1, 2 und 4 zusätzlich den Synergie-Katalog):

| Phase       | Kurz-Trigger                                                   | Zu ladende Referenz(en)                                                                                                                   | Fokus & Umfang                                                                                                                             |
| :---------- | :------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------- |
| **Phase 0** | `Refactor Assess: <datei>`<br/>_(`Refactor Triage: <datei>`)_  | [`references/phase-0-assess.md`](./references/phase-0-assess.md)                                                                          | **Triage & Zielbild:** Rollenanalyse, Anti-Pattern-Radar, maßgeschneiderter Phasen-Pfad & Draft-PR-Init.                                   |
| **Phase 1** | `Refactor Phase 1: <datei>`                                    | [`references/phase-1-script.md`](./references/phase-1-script.md) + [`references/synergy-catalog.md`](./references/synergy-catalog.md)     | Synergie-Katalog prüfen, `<script setup>` entflechten, Dead Code tilgen, Composables erstellen. Template & Styles unangetastet lassen.     |
| **Phase 2** | `Refactor Phase 2: <datei>`                                    | [`references/phase-2-template.md`](./references/phase-2-template.md) + [`references/synergy-catalog.md`](./references/synergy-catalog.md) | _(Nur wenn in Phase 0 empfohlen; Skip-Guard prüfen!)_ `<template>` dekomponieren, Subkomponenten & Primitives nutzen.                      |
| **Phase 3** | `Refactor Phase 3: <datei>`                                    | [`references/phase-3-style.md`](./references/phase-3-style.md)                                                                            | `<style>` mit Design-Tokens säubern, `@media` durch `@container` ersetzen & Browser-Layout-Audit.                                          |
| **Phase 4** | `Refactor Phase 4: <datei>`<br/>_(`Refactor Review: <datei>`)_ | [`references/phase-4-review.md`](./references/phase-4-review.md) + [`references/synergy-catalog.md`](./references/synergy-catalog.md)     | Ganzheitlicher Branch-Check (`git diff main...HEAD`), Rest-Altlasten tilgen, Synergie-Katalog pflegen, finale PR-Bilanz & Meta-Refinement. |
