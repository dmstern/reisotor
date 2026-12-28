---
name: release-notes-review
description: >-
  Pre-Release-Review und Kuratierung der gesammelten Release-Notes unter
  `release-notes/pending/*.md`: prüft den Git-Log seit dem letzten Release-Tag
  auf fehlende Einträge, sortiert überflüssige oder zu technische Punkte aus,
  bündelt Duplikate, verdichtet zu lange Beschreibungen und wählt bei größeren
  Releases `### Highlights` aus. Aktivieren bei „Release-Notes reviewen“,
  „Release-Notes kuratieren“, „Highlights für Release auswählen“ oder
  „Release-Notes vor Release prüfen“.
---

# Release-Notes Pre-Release-Review & Highlight-Kuratierung

Prüft und kuratiert die gesammelten Endnutzer-Stichpunkte in `release-notes/pending/` kurz vor einem Release, damit `CHANGELOG.md` und der „Was ist neu“-Dialog klar, vollständig, duplikatfrei und verständlich bleiben.

## Arbeitsmodus

- **Standard (Vorschlag & interaktive Freigabe):** Kontext auswerten, vollständigen Kuratierungs-Bericht (inkl. Highlight-Vorschlag und Begründung) ausgeben und unmittelbar danach über `ask_question` (Antigravity) bzw. `question` (OpenCode) — Anklick-Dialog; Fallback auf Rückfrage im Text, falls das Tool nicht verfügbar ist — abfragen, ob der Vorschlag übernommen oder angepasst werden soll. Dateien in `release-notes/pending/` erst nach dieser Freigabe bearbeiten.
- **Direkt-Modus:** Wenn ausdrücklich gewünscht (z. B. _„direkt aufräumen und Highlights anlegen“_), Änderungen sofort umsetzen, validieren und die finale Vorschau ausgeben.

Helper-Skript (read-only): [collect-release-context.mjs](./scripts/collect-release-context.mjs)

## Ablauf

### 1. Kontext & Baseline laden

1. Falls das Remote erreichbar ist, Release-Tags aktualisieren:
   ```bash
   git fetch --tags --force
   ```
2. Vollständigen Kontextbericht erzeugen:
   ```bash
   node .agent/skills/release-notes-review/scripts/collect-release-context.mjs
   ```
   _(Optionale Flags: `--since <ref>`, `--all-commits`, `--preview`, `--json`.)_
3. Baseline-Validierung ausführen:
   ```bash
   npm run check:release-notes
   ```

### 2. Vollständigkeit gegen Git-Log seit `$LAST_TAG` prüfen

Alle Commits aus Abschnitt `## 1. Commits seit <tag> ohne Release-Notes-Fragment (Prüfkandidaten)` prüfen (bei unklarem Betreff punktuell `git show --stat <hash>` oder Commit-Message lesen — keine kompletten Diffs laden):

- **Upgrade-Perspektive gegen `$LAST_TAG` anlegen:**
  - **Ergänzen:** Echt endnutzer-sichtbare Features, spürbare Verbesserungen oder Bugfixes an Funktionen, die im letzten Release bereits existierten und noch in keinem Fragment stehen.
  - **Ignorieren:** Rein interne Commits (Refactorings, Tests, CI, Doku, Agent-Skills, Dependency-Bumps ohne Nutzer-Auswirkung).
  - **Einarbeiten statt neu anlegen:** Reine Nachbesserungen an Features, die erst nach `$LAST_TAG` auf `main` entstanden sind, gehören in das bestehende Feature-Fragment in `release-notes/pending/` statt als separater Korrektur-Eintrag.

### 3. Pending-Einträge bereinigen & schärfen

Alle Einträge aus Abschnitt `## 4. Aktuelle Pending Release-Notes` prüfen:

- **Überflüssig / streichen:**
  - Interne Änderungen ohne spürbare Auswirkung für Reisende.
  - Mikro-Tweaks ohne echten Bugfix- oder Komfort-Gewinn.
  - Isolierte „Korrektur“-/`Feinschliff`-Punkte zu Features, die es in `$LAST_TAG` noch gar nicht gab.
- **Duplikate & Fragmentierung bündeln:**
  - `readPendingReleaseNotes()` dedupliziert **nicht** automatisch. Mehrere PR-Fragmente zum selben Themenfeld (z. B. mehrere Tastaturnavigations-, Animations- oder Such-PRs) thematisch zusammenführen.
  - Beim Zusammenführen überflüssige Einzelfragmente sauber löschen, damit keine doppelten Aussagen bleiben.
- **Detailgrad verdichten:**
  - Zielgröße: **1–2 prägnante Sätze** (Richtwert `< 280–300` Zeichen; das Helper-Skript markiert Einträge `> 300` Zeichen mit `⚠️ lang`).
  - Alltagsnutzen in den Vordergrund stellen statt jede einzelne UI-Stelle aufzuzählen.
- **Sprache enttechnisieren:**
  - Harte Regeln aus `scripts/check-release-notes.mjs` beachten (keine Backticks, `#123`, CSS-Variablen `--...`, Datei- oder Komponentennamen).
  - Zusätzlich weichen Tech-Jargon in Endnutzer-Deutsch übersetzen:
    - „Drawer“ → „Seitenleiste“ / „Bereich“
    - „Popover“ → „Info-Fenster“ / „Auswahlmenü“
    - „Tab-Stopp“ → „Tastatur-Sprung“
    - „Hover“ → „Überfahren mit der Maus“
    - „Overpass“ → „Kartendienst“ / „Suchdienst“
    - „ARIA“, „DOM“, „State“ → konkrete Wirkung beschreiben
- **Kanonische Kategorien & Format:**
  - Ausschließlich erlaubte `### `-Überschriften aus [`docs/PR_AND_RELEASE_NOTES.md`](../../../docs/PR_AND_RELEASE_NOTES.md).
  - Format pro Zeile: `- <emoji> **Schlagwort**: Beschreibung` mit konkretem statt generischem Schlagwort.

### 4. Einträge gewichten & `### Highlights` kuratieren

**UI-Mechanik (`ChangelogContent.vue` & `generate-build-info.mjs`):**
Sobald eine Gruppe `### Highlights` existiert, wird sie im „Was ist neu“-Dialog oben prominent hervorgehoben und **alle übrigen Kategorien** klappen automatisch in ein geschlossenes `<CollapsibleFieldset>` („Alle weiteren Neuerungen & Details“) ein. Bei späteren Patch-Releases derselben Minor-Serie bleiben diese Highlights als Serien-Highlights sichtbar.

- **Schwellenwert:**
  - `### Highlights` **nur** bei Minor-/Major-Releases oder größeren Feature-Paketen (Richtwert: ab ~5–6 bereinigten Einträgen bzw. mehreren spürbaren Neuerungen).
  - Bei kleinen Patch-Releases (1–4 kleine Punkte / reine Bugfixes) bewusst **keine** `### Highlights` anlegen (bzw. eine vorhandene `highlights.md` entfernen).
- **Bewertungskriterien im Verhältnis zueinander:**
  1. Alltagsnutzen & Reichweite für die meisten Reisenden.
  2. Spürbarer „Aha-Effekt“ / echte neue Fähigkeit statt Rand-Detail.
  3. Thematische Vielfalt — verwandte Detail-Punkte ggf. zu einem starken Leuchtturm-Highlight bündeln.
- **Menge, Datei & Stil:**
  - **3 bis maximal 5** Highlights in **`release-notes/pending/highlights.md`** mit Überschrift `### Highlights`.
  - Jedes Highlight als knackige Kurzfassung (**1 Satz**, Richtwert ~140–200 Zeichen).
  - Die ausführlicheren Einträge bleiben kuratiert in ihren Fachkategorien (im eingeklappten Detailbereich) erhalten — keine bloßen Textwand-Kopien.

### 5. Kuratierungs-Bericht & Abschluss-Checks

Im **Vorschlag** klar gliedern:

1. **Release-Einordnung:** Aktuelle Version → erkannter Bump / Zielversion, Anzahl Commits & Pending-Einträge.
2. **Fehlende Einträge (aus Git-Log):** Prüfkandidaten mit Empfehlung (ergänzen vs. ignorieren).
3. **Streich-Kandidaten:** Überflüssige oder zu interne Punkte mit kurzem Grund.
4. **Konsolidierungen & Umformulierungen:** Duplikate, Bündelungen, enttechnisierte oder gekürzte Texte.
5. **Highlight-Vorschlag (oder bewusster Verzicht):** 3–5 formulierte Highlights inkl. kurzer Begründung, warum genau diese im Verhältnis zu den übrigen gewählt wurden.

**Interaktive Freigabe im Standardmodus (`ask_question` / `question`):**

Direkt nach dem Kuratierungs-Bericht per `ask_question` (Antigravity) bzw. `question`-Tool (OpenCode; beide Fragen können dort gebündelt als `questions`-Array gestellt werden) abfragen (die UI ergänzt automatisch ein Freitext-Feld _Other_ für Gegen- oder Änderungsvorschläge):

1. **Freigabe-Entscheidung (Single-Select):**
   - `(Recommended) Vorschlag inkl. Highlights so übernehmen` _(bei kleinem Patch ohne Highlights: `(Recommended) Kuratierung ohne Highlights so übernehmen`)_
   - `Kuratierung übernehmen, aber Highlights anpassen` _(nur wenn Highlights vorgeschlagen werden)_
   - `Ohne Highlights umsetzen` _(nur wenn Highlights vorgeschlagen werden)_
   - `Nur Bericht – noch nichts ändern`
2. **Highlight-Auswahl (Multi-Select, nur wenn Highlights vorgeschlagen werden):**
   - Die empfohlenen 3–5 Kandidaten zuerst (kurzes Schlagwort + `(Empfohlen)`) sowie 1–2 sinnvolle Alternativ-Kandidaten zum direkten Ab- oder Dazuklicken; über _Other_ können eigene Highlights oder Umformulierungen vorgegeben werden.

Wählt die Nutzerin / der Nutzer Anpassungen oder einen Gegenvorschlag, diese gezielt einarbeiten (bei größeren Abweichungen kurz die finale Highlight-Liste bestätigen lassen) und erst danach umsetzen.

Nach Freigabe und Umsetzung **Pflicht-Checks** ausführen:

1. Formatieren:
   ```bash
   npx -y prettier --write release-notes/pending/*.md
   ```
2. Validieren (muss mit Exit 0 bestehen):
   ```bash
   npm run check:release-notes
   ```
3. Finale gerenderte `CHANGELOG.md`-Vorschau ausgeben:
   ```bash
   node .agent/skills/release-notes-review/scripts/collect-release-context.mjs --preview
   ```
4. Git-Workflow gemäß `AGENTS.md`: Auf eigenem Branch semantisch committen (`docs(release-notes): ...`), pushen und PR erstellen/aktualisieren (`👀️ review:needed`, **kein** `🧪️ review:needs-manual-test`).
