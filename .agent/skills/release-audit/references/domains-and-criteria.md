# Die 6 Fachdomänen & 5 Prüf-Dimensionen

## Die 6 Fachdomänen

Um das Kontextfenster zu schonen, wird die Anwendung in 6 klar abgegrenzte Domänen aufgeteilt:

- **Team 1 (Dashboard, Navigation & Trips):** `/trip/1`, `/trips` (Header, Navbar, Widgets, Reise-Wechsel)
- **Team 2 (Spots, Touren & Karten):** `/trip/1/spots`, `/trip/1/excursions` (MapLibre-Karte, Split-View, stufenlose Spots-Spalte, Bottom-Sheets)
- **Team 3 (Kalender & Zeitplan):** `/trip/1/calendar`, Desktop-Kalenderschublade `Drawer.vue` (Tages-/Wochenansicht, Drag-Handles, Termin-Modals, Export)
- **Team 4 (Listen, Notizen & Content):** `/trip/1/packing`, `/trip/1/shopping`, `/trip/1/todo`, `/trip/1/notes`, `/trip/1/diary` (Tabs in `ListenView`, Notizen-Grid & Rich-Text, Tagebuch-Timeline)
- **Team 5 (Finanzen & Budget):** `/trip/1/budget` (Budget-Töpfe, Transaktionslisten, Währungsumrechnung, Ausgleichs-Karten, Modals; Enge-Stresstest auf 320px)
- **Team 6 (Einstellungen, Auth & Hilfsansichten):** `/settings` (7 Tabs: Account, Users, App/Wetter, Trip, Notifications, Data, About), `/login`, `/security-check`, `/trip/1/trash`

---

## Die 5 Prüf-Dimensionen pro Domäne

Jeder Prüfdurchlauf analysiert systematisch folgende fünf Kriterien:

1. **Enge- & Overflow-Matrix (320x568px narrowMobile & 390x844px mobile):**
   - Gibt es horizontalen Scroll-Overflow (`expectNoHorizontalOverflow`)?
   - Brechen Zahlenwerte, Währungen oder Datum-Badges unschön um?
   - Fehlt bei Flex-Kindern `min-width: 0` oder `overflow-wrap: break-word`?
2. **Overlay-, Popover- & Modal-Matrix:**
   - Öffnen sich alle Dropdowns, Kontext-Menüs, Popovers und Filter-Sheets vollständig?
   - Werden Menüs durch `overflow: hidden` auf umliegenden Containern abgeschnitten?
   - Stimmen Z-Indizes gegenüber Sticky-Headern und Kartenelementen?
   - Bleiben Modal-Footer-Buttons (`.actions-row`) auf Desktop horizontal (`row`) angeordnet, statt durch verschachtelte `container-type: inline-size`-Wrapper in den mobilen Stapelmodus zu kippen?
3. **Interaktionen, Hover- & Focus-States:**
   - Besitzen interaktive Kacheln, Buttons und Zeilen sichtbare, ruhige `:hover`- und `:focus-visible`-Zustände?
   - Werden Touch-Targets von mindestens 44x44px auf Mobile eingehalten (`expectMinTouchTarget`)?
4. **Visuelle Konsistenz & Design-Tokens:**
   - Halten alle Abstände die Token-Skala (`--space-xs` bis `--space-2xl`) ein?
   - Sind Sekundär- und Badge-Labels lesbar (nicht unter 11-12px) und semantisch gefärbt?
   - Werden für Badges/Pillen niemals `border-radius: 50%`, sondern `--radius-pill` verwendet?
   - Greift die konzentrische Ecken- & Abstands-Regel (`DESIGN.md`): symmetrisches End-Padding bei runden Elementen am Rand von Pillen, symmetrischer Eck-Inset (`inset_x === inset_y`) sowie abgeleiteter Innenradius (`@include concentric-parent`/`concentric-child`/`concentric-pill`) bei verschachtelten Boxen/Controls?
   - Werden alle Punkte der „Praxis-Checkliste für harmonische Abstände (Audit-Learnings)“ in `DESIGN.md` eingehalten (einheitliches Card-Padding `--space-lg`, symmetrische `<Divider />` / `@include divider-engraved` statt flacher 1px-Linien, kein doppeltes Padding/`margin-bottom` bei `h3`/`p`/`FormField`/`.edit-form`/`.actions-row`, quadratische `<IconButton :badge />` statt `<Button>`)?
   - Auch nicht-initiale Zustände im Code mitprüfen (aufgeklappte Accordions/Details, fokussierte Inline-Formulare, bedingte Status-/Entwurfsleisten): keine abstandslos angeklebten Statuszeilen in Containern ohne `gap`, keine verkleinerten `:deep(...)`-Control-Overrides neben größeren Hauptfeldern, kein `width: auto`-Ausfransen in schmalen Spalten und bei gepaddeten Badges neben Überschriften auf saubere Grundlinien- bzw. Mittelausrichtung achten (`align-items: baseline` mit `line-height: var(--line-height-none)` bei kurzen einzeiligen Überschriften, sonst `align-items: center`).
5. **Desktop-Drawer-Stresstest (1280x800px mit Kalenderschublade auf 500px+):**
   - Hält der Inhaltsbereich die reduzierte Breite stabil aus?
   - Springen Elemente oder bricht das Layout unruhig um?
