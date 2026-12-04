# Team-Subagent-Arbeitsauftrag & Finales Release-Gate

## Arbeitsauftrag pro Team-Subagent (`Release Audit: <Team | Route>`)

Diesen Auftrag übergibt der Orchestrator an jeden sequenziellen Team-Subagenten (bzw. führt ihn bei direktem Einzel-Aufruf `Release Audit: Team X` aus):

```text
Release Audit: [Team 1-6, z. B. Team 4 (Listen, Notizen & Content: /trip/1/packing, /trip/1/shopping, /trip/1/todo, /trip/1/notes, /trip/1/diary)]

Führe das komplette Release-Audit (Inspektion -> Chirurgische Fixes -> Verifikation & Eigen-Review -> Commit) für dieses Team durch.

STRIKTE LEITPLANKEN:
- Keine Architektur-Refactorings: Keine neuen Props/Emits, keine Store-Umbauten, keine Komponenten-Zerlegung!
- Ausschließlich risikoarme, zielgerichtete CSS-/Template-/Token-Korrekturen:
  * Design-Tokens (--space-*, --color-*, --radius-pill statt 50% oder magischer Pixel)
  * Konzentrische Ecken & Abstände (`DESIGN.md`: `@include concentric-parent`/`concentric-child`/`concentric-pill`, symmetrischer Eck-/Pill-End-Abstand)
  * Container-Queries (@container app-main statt @media für Komponenten innerhalb von .app-main)
  * Enge-Resilienz (min-width: 0, flex-wrap: wrap, overflow-wrap: break-word, white-space: nowrap für Badges/Beträge)
  * Overlays & Popovers (z-index, kein Abschneiden durch overflow: hidden)
  * Interaktionen (:hover, :focus-visible Ringe via --color-focus-ring, Touch-Targets >= 44px)
- Sicherheitsschranke: Falls ein Befund einen tieferen strukturellen Umbau erfordern würde, führe ihn NICHT eigenmächtig durch, sondern vermerke ihn in der Tabelle als "⏭️ Übersprungen (Nach-Release)".

Vorgehensweise:
1. E2E-Layout-Audit ausführen (bei Multi-Routen-Teams komma-separiert):
   AUDIT_ROUTE=<route1,route2> npm run test:audit
2. Quellcode der relevanten Vue-Komponenten systematisch auf die 5 Prüf-Dimensionen untersuchen.
3. Gefundene Blocker (🔴) und klare Polish-Punkte (🟡) direkt minimal-invasiv im Code beheben.
4. Verifikation & Eigen-Review gegen DESIGN.md:
   - Falls Code geändert wurde: Erneut `AUDIT_ROUTE=<route1,route2> npm run test:audit` ausführen.
   - `npm run typecheck` und `npx -y eslint <geänderte-dateien>` prüfen.
   - Formatieren (`npx -y prettier --write <geänderte-dateien>`) und sauber committen (`git commit -m "fix(ui): polish <domäne> layout & token resilience"`).

Ergebnis (Rückmeldung an den Orchestrator bzw. Nutzer):
Gib eine kompakte Übersichtstabelle und den Commit-Hash zurück:

| Status | Route / Komponente | Viewport / Zustand | Befund | Durchgeführte Maßnahme |
| :--- | :--- | :--- | :--- | :--- |
| 🛠️ Behoben (🔴/🟡) | `/trip/1/budget` | 320px | Betrag bricht um | `white-space: nowrap` ergänzt |
| 🟢 OK | `/trip/1/notes` | 1280px (500px Drawer) | Grid bricht sauber via `@container` um | Kein Handlungsbedarf |
```

---

## Finales Release-Gate (`Release Audit Gate`)

Führt **einmalig ganz am Ende** (nachdem alle Teams abgeschlossen sind) die finale technische Qualitätssicherung vor dem Merge/Tagging durch:

```text
Release Audit Gate

Führe das finale Release-Gate durch, um die Gesamtstabilität des Branches nach Abschluss aller Teams zu zertifizieren.

Prüfschritte:
1. Statisches Gesamt-Gate (Lint, Format, Release-Notes, Typecheck Frontend & Backend): npm run check
2. Barrierefreiheit (Axe): npm run test:a11y
3. Layout-Regressionen Stichprobe: AUDIT_ROUTE=/trip/1 npm run test:audit

Ergebnis:
Gib eine klare Bestätigung im Chat aus:
- Sind alle automatisierten Prüfungen grün?
- Gibt es verbleibende Warnungen oder offene Punkte?
- Ist das Release freigegeben?
- Falls alle Prüfungen erfolgreich sind: Gib explizit die Bestätigung aus, dass das Pre-Release-Audit für alle Teams vollständig abgeschlossen ist und der PR gemergt werden kann.
```
