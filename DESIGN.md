# DESIGN.md

Design-Prinzipien für Reisotor: was neue UI-Elemente über Farben, Abstände, Eckenrundung, Schatten,
Animationen, Typografie, Icons und Breakpoints hinweg konsistent halten soll. `frontend/src/style.css`
ist die Quelle der Wahrheit für die tatsächlichen Werte (CSS-Variablen im `:root`-Block) – diese
Datei hält die _Prinzipien_ und _Faustregeln_ dahinter fest, damit sie nicht nur implizit im CSS
stehen. Bei jedem neuen UI-Baustein oder jeder sichtbaren UI-Änderung hier kurz nachschauen, ob ein
bestehendes Muster zutrifft, statt ad hoc neue Werte zu erfinden – und diese Datei ergänzen, wenn
dabei ein neues, wiederverwendbares Prinzip entsteht.

Für architektonische Leitplanken, Kapselungsregeln (`style.css` vs. Komponenten-Styles), Clean-Code-Prinzipien
und den Entwickler-Workflow siehe `AGENTS.md` – diese Datei (`DESIGN.md`) beschränkt sich strikt auf die visuelle
Ebene, Design-Tokens und die Spezifikation des Design Systems.

## Konsistenz (wichtigstes Prinzip)

Dieselbe Art UI-Element muss überall in der App gleich aussehen und sich gleich verhalten –
unabhängig davon, mit welcher technischen Lösung sie an der jeweiligen Stelle gerade umgesetzt
wurde. Der Nutzer sieht keinen Unterschied zwischen "das ist ein natives `<select>`" und "das ist
eine custom Combobox.vue" – beide sind für ihn einfach "ein Dropdown" und müssen deshalb exakt
gleich hoch sein und gleich aussehen. Das gilt für jede der unten dokumentierten Kategorien:

- **UI-Primitives & Komponenten**: Wiederkehrende Oberflächen-, Layout- und Interaktionsbausteine
  (`Button.vue`, `IconButton.vue`, `Card.vue`, `Input.vue`, `ActionInput.vue`, `PickerMenu.vue`, `DropdownMenuItem.vue`,
  `Badge.vue`, `DetailRow.vue`, `EmptyState.vue`, etc. unter `components/primitives/`) teilen dieselbe
  visuelle Sprache (Schatten, Padding, Squircle-Rundung, Zustände) und werden zentral über diese Primitives
  konsistent gehalten. (Die architektonische Kapselungsgrenze zu `style.css` ist verbindlich in `AGENTS.md` geregelt.)
- **Farben**: nur `--color-*`-Variablen, nie ein neuer Hex-Wert lokal (Abschnitt "Farben").
- **Abstände**: nur `--space-*`-Stufen, kein freier px-Wert (Abschnitt "Abstände").
- **Formen/Eckenrundung**: Kreisbogen vs. Squircle konsequent nach Elementtyp, nie gemischt
  innerhalb desselben Elementtyps (Abschnitt "Eckenrundung: Squircle-Prinzip").
- **Schatten**: nur `--shadow-sm`/`--shadow-md`, kein eigener `box-shadow` (Abschnitt "Schatten").
- **Animationen**: Timing/Easing über zentrale Motion-Tokens (`--duration-*`, `--ease-*`,
  `--transition-*` in `frontend/src/style.css`) und einheitliche Primitives (`AnimatedList`,
  `Accordion`, `CollapsibleFieldset`, `CollapseTransition`, `PickerMenu`, `dropdown-unfold*`, `fade`)
  statt lokaler Eigenbauten (Abschnitt "Animationen"). Für Zieh-Interaktionen (Anfasser/Sheets)
  zusätzlich die eigene Faustregel im Unterabschnitt "Zieh-Interaktionen" beachten – dort _bewusst_
  eine eigene, weichere Einrast-Kurve (`--ease-sheet`) statt `ease`.
- **Typografie**: eine Schriftfamilie, Größen/Gewichte an bestehenden Textrollen orientieren
  (Abschnitt "Typografie").
- **Icons**: Emoji aus den bestehenden Registries (`sectionIcons.ts`, `spotCategory.ts`,
  `scheduleCategory.ts`), kein neues Icon für ein bereits vorhandenes Konzept (Abschnitt "Icons").
- **Formularfelder/Labels**: ein einziges Label-Muster app-weit (`components/FormField.vue`), auch
  für `<select>`, sobald es neben einem gelabelten Geschwisterfeld in derselben Flex-Zeile steht –
  ohne eigenes Label wird es vom Flex-Default `align-items: stretch` künstlich in die Höhe gezogen,
  der häufigste Grund für sichtbar unterschiedlich hohe Dropdowns (Abschnitt "Formularfelder").
- **Wiederkehrende Interaktionsmuster** (z. B. Filtern/Gruppieren/Sortieren, aktuell in
  Ausflüge/Spots, Einkauf, ToDo): dasselbe Konzept braucht dieselbe Präsentation überall (durchgehend
  Icon + Label, dieselbe Steuerelement-Art) – nicht in einer View Toggle-Buttons mit Icon, in der
  nächsten ein reiner Text-Label vor einem `<select>`.
- **Alles andere, was diese Liste (noch) nicht nennt**: Button-/Card-Stile, Empty-/Error-/
  Ladezustände, Hover-/Focus-Zustände, Copy-Ton – dasselbe Prinzip gilt sinngemäß, auch wenn es noch
  keinen eigenen Abschnitt dafür gibt. Beim Bauen aktiv mitdenken statt nur die oben gelisteten
  Kategorien als abschließend zu behandeln.

Vor dem Hinzufügen neuer Farben, Abstände oder Komponenten immer erst die bestehenden Tokens und
Primitives in diesem Dokument prüfen (siehe Workflow-Regeln in `AGENTS.md`).

## Desktop UND Mobile – nie nur eines im Kopf

Reisotor wird an beiden Enden intensiv genutzt, zu unterschiedlichen Zeitpunkten der Reise: Desktop
vor allem VOR dem Urlaub (Planung – Reise/Unterkunft/Budget anlegen, Kalender befüllen, in Ruhe am
großen Bildschirm), Mobile (Handy vor allem, Tablet auch) vor allem WÄHREND des Urlaubs (unterwegs
nachschlagen, schnell einen Punkt abhaken, spontan etwas eintragen). Beide Enden sind damit nicht
"Haupt- und Nebenfall", sondern zwei gleichwertige Haupt-Nutzungssituationen zu unterschiedlichen
Zeiten – ein neues Feature, das nur für eines von beiden gut funktioniert, lässt die App in genau der
Phase im Stich, in der sie gerade gebraucht wird.

Bei jedem neuen UI-Baustein oder jeder sichtbaren Änderung deshalb aktiv beide Enden durchdenken/
-testen, nicht nur die Breite, an der man gerade selbst entwickelt/screenshotet:

- **Größenabhängige Layout-Entscheidungen** (Grid- vs. Bottom-Sheet-Modus, Spalten- vs. Stapel-
  Anordnung, Schubladen vs. eigene Route, …) müssen bei _allen_ Kombinationen aus Fenster-/
  Gerätebreite UND gleichzeitig geöffneten Schubladen/Overlays plausibel aussehen – nicht nur beim
  Standard-Fall (Schublade zu, Fenster maximiert). Konkreter Fall: `ExcursionsView.vue`s
  Umschalt-Schwelle für die Desktop-Spalten-Ansicht griff bei geöffneter Kalender-Schublade auf
  gängigen Laptop-Breiten nie, obwohl rechnerisch noch Platz für eine schmalere Spalten-Ansicht
  gewesen wäre.
- **Ein Feature, das auf einer Bildschirmgröße lebt, muss auf der anderen einen (ggf. anderen, aber
  gleichwertigen) Zugang haben** – nicht einfach fehlen. Ein schwebendes Overlay, das auf Mobile von
  einem anderen, dort permanenten UI-Element (z. B. einem Bottom-Sheet) verdeckt wird, zählt als
  fehlend, auch wenn der Code es technisch rendert. Bei Platzmangel lieber in ein bestehendes,
  bereits sichtbares Element integrieren (z. B. denselben Teleport-Dock-Mechanismus wie ein
  verwandtes Feature) statt ein zusätzliches, permanent sichtbares Bedienelement obendrauf zu setzen
  ("schlau eingebaut, ohne die Oberfläche zu überfrachten").
- **Elemente, die sich an der Breite des umgebenden Containers orientieren** (z. B. `flex-basis:
100%` für einen Absenden-Button, damit er auf Mobil die volle, gut antippbare Breite bekommt),
  auf einer breiten Desktop-Karte gegenprüfen – derselbe Wert, der auf Mobil genau richtig wirkt,
  kann auf einer 1400px-Karte überdimensioniert aussehen. Meist reicht ein einzelner
  `@media (min-width: 800px)`-Gegenwert, siehe `ShoppingListView.vue`/`TodoView.vue`.
- **Bedienbarkeit an sich**: Touch-Targets auf Mobil groß genug (siehe globale `min-height:44px`-
  Formularfeld-Regel), Anfasser/Drag-Interaktionen auf Desktop mit Maus testen (nicht nur mit
  Touch-Emulation), Hover-abhängige Zustände (z. B. ein nur bei `:hover` sichtbarer Anfasser) auf
  Touch-Geräten nicht als einzigen Zugang zu einer Funktion verwenden.

Nicht bei jeder trivialen Änderung ein vollständiges Cross-Device-Testprotokoll nötig – aber bei
jedem neuen Layout-Umbruch/jeder neuen Interaktion aktiv kurz "wie sieht das am jeweils anderen Ende
aus" durchdenken, statt es erst bei Nutzer:innen-Feedback zu bemerken.

## Layout-Containment & Z-Index-Stapelung (Überlappung vermeiden)

Damit Elemente (Buttons, Status-Badges, Dropdowns, Navigationsleisten) sich nicht gegenseitig verdecken oder aus ihren Containern herausragen:

1. **Keine kollidierenden `position: absolute`-Badges in derselben Ecke**: Auf schmalen Viewports (Mobile) führen mehrere absolut positionierte Elemente in derselben Ecke (z. B. `.card-delete` oben rechts und ein `.status`-Badge auf der Karte) unvermeidbar zu Überlappungen. Buttons und Status-Badges immer in einer strukturierten Flexbox/Grid-Zeile (`flex-wrap: wrap; gap: var(--space-2)`) anordnen statt sie starr absolut in dieselbe Ecke zu heften.
2. **Container-Overflow-Schutz (`min-width: 0` in Flex-Containern)**: Flex-Items schrumpfen standardmäßig nicht unter ihre minimale Inhaltsbreite (`min-width: auto`). Lange Wörter, Dateipfade oder Buttons in Flex-Zeilen drängen Nachbarelemente aus dem Container oder führen zu horizontalem Overflow. Flex-Childs mit dynamischem Text (z. B. Urlaubsname, Spot-Titel) immer mit `min-width: 0; text-overflow: ellipsis; overflow: hidden;` absichern.
3. **Z-Index-Stapelung über CSS-Variablen/Teleport**:
   - Schwebende Menüs & Dropdowns (z. B. `MapsAppPicker.vue`, Kalender-Export-Dropdown) per `<Teleport to="body">` aus scrollbaren Containern oder Modals herauslösen, damit sie nicht von `overflow: hidden`/`auto` des Eltern-Elements abgeschnitten werden.
   - Z-Index-Ebenen einhalten: Base-Content (`z-index: 1`), Sticky-Header/NavBar (`z-index: 10`), Schubladen/Sheets (`z-index: 20`), Modals/Backdrops (`z-index: 100`), Dropdowns/Popovers (`z-index: 1000`), Toasts/PWA-Prompts (`z-index: 9999`).
4. **Respektierung variabler Header-/Footer-Offsets**:
   - Absolute oder sticky Elemente (wie `.spots-col` oder `nav.navbar.mobile-bottom`) dürfen Offsets wie `--app-header-height` oder `--navbar-bottom-offset` nicht hartcodieren (`top: 56px`), sondern müssen dynamische CSS-Variablen nutzen, falls der Header durch Statusmeldungen (z. B. Offline-Pill) höher wird.

## Farben

Alle Farben laufen über CSS-Variablen (`--color-*` im `:root`-Block), nie als Hex-Wert direkt in
einer Komponente. Grund: Dark Mode (`@media (prefers-color-scheme: dark)` + manueller Override via
`[data-theme]` auf `<html>`, siehe `stores/theme.ts`) überschreibt dieselben Variablennamen komplett
– eine hartkodierte Farbe in einer Komponente hätte keinen Dark-Mode-Gegenpart und bricht dort.
Neue Farbtöne immer als neue `--color-*`-Variable in beiden Blöcken (hell + `@media`/`[data-theme]`)
anlegen, nicht als lokaler Wert in der Komponente.

### Zentrale Farb-Tokens

| Variable                    | Bedeutung / Einsatz                                                                    | Light Mode                  | Dark Mode                   |
| --------------------------- | -------------------------------------------------------------------------------------- | --------------------------- | --------------------------- |
| `--color-bg`                | Haupt-App-Hintergrund                                                                  | `#faf8f5`                   | `#181715`                   |
| `--color-surface`           | Karten, Panels, Modal-Flächen                                                          | `#ffffff`                   | `#232220`                   |
| `--color-border`            | Dekorativer Rahmen (Cards, Drawers, Modals, Popovers, Dropdowns)                       | `#e8e2d9`                   | `#0d0d0c`                   |
| `--color-border-divider`    | Semantischer Trenner für 4-seitige Inset-Boxen, Fieldsets & Zitat-Balken               | `#e8e2d9`                   | `#2e2c28`                   |
| `--color-divider-groove`    | Eingefräste Rille horizontaler Trennlinien (`<Divider>`, `@mixin divider-engraved`)    | `rgba(43, 42, 40, 0.11)`    | `rgba(0, 0, 0, 0.36)`       |
| `--color-divider-highlight` | Untere 3D-Lichtkante horizontaler Trennlinien (`<Divider>`, `@mixin divider-engraved`) | `rgba(255, 255, 255, 0.75)` | `rgba(255, 255, 255, 0.07)` |
| `--color-border-strong`     | Interaktive Controls (Inputs, Selects, Comboboxes, `btn--secondary`, Pill-Outlines)    | `rgba(43, 42, 40, 0.23)`    | `rgba(242, 239, 233, 0.22)` |
| `--color-text`              | Primäre Textfarbe                                                                      | `#2b2a28`                   | `#f2efe9`                   |
| `--color-text-muted`        | Gedämpfter Fließtext & Untertitel                                                      | `#66625b`                   | `#a8a29a`                   |
| `--color-primary`           | Marken-Farbe (Haupt-Buttons & Fokus)                                                   | `#9141ac`                   | `#cf77dd`                   |
| `--color-primary-dark`      | Hover-Status für Marken-Farbe                                                          | `#7b3793`                   | `#d68ee3`                   |
| `--color-primary-tint`      | Leichter Akzentton für Steuerungen & Badges                                            | `#f4ecf7`                   | `#352538`                   |
| `--color-hover`             | Hover-Hintergrund & Muted-Surface                                                      | `#f4f1ec`                   | `#2a2823`                   |
| `--color-accent`            | Echtzeit-Updates / Aufmerksamkeits-Akzent                                              | `#e08e45`                   | `#f0a05a`                   |
| `--color-danger`            | Gefahr / Löschen / Warnungen                                                           | `#c1503f`                   | `#e0685a`                   |
| `--color-success`           | Erfolg / Fertig-Status                                                                 | `#3f8f5c`                   | `#5cb37e`                   |
| `--color-scheduled`         | Geplant (Kalender & Streifen)                                                          | `#1e96d1`                   | `#52b8ea`                   |
| `--color-scheduled-dark`    | Geplant (Text & Kontrast für Chips/Preise)                                             | `#0f70a0`                   | `#7acaf2`                   |
| `--color-tour`              | Touren / Ausflüge (Kacheln, Kalender, Spots)                                           | `#eb6834`                   | `#f08254`                   |
| `--color-travel`            | Reisen / Etappen (Kacheln, Kalender, Chips)                                            | `#1baf7a`                   | `#2ecb91`                   |
| `--color-highlight`         | Highlight-Fläche für Notizen                                                           | `#fff4e8`                   | `#332a1c`                   |
| `--color-accent-secondary`  | Sekundärer Akzent (Indigo)                                                             | `#485acf`                   | `#8b98f0`                   |

Semantische statt beschreibende Namen (`--color-danger`, nicht `--color-red`) – Töne können sich
ändern, die Bedeutung bleibt.

**Eine Bedeutung pro Farbe, nicht umgekehrt**: `--color-success` (Grün) ist app-weit für
"Neu angelegt oder geändert von anderen Nutzern" reserviert (`.new-highlight` in `Card.vue`,
`CheckableListItem.vue`, `BudgetExpenseList.vue`, `BudgetTransferList.vue`). Über den Kalender
oder Querverweise fokussierte Elemente nutzen stattdessen die Markenfarbe `--color-primary`
(`.is-map-focused` bzw. `.is-focused`). `--color-accent` steht für allgemeine Aufmerksamkeit
(`PendingSyncBadge.vue`, `OfflineIndicator.vue`, …) – fachlich unabhängige Konzepte nie
denselben Farbton teilen lassen. Konkret aufgetretener Fall:
`TripMap.vue`s Tage-Streifen zeigte anfangs ebenfalls `--color-accent` für "an diesem Tag ist etwas
geplant" – identisch zur Update-Farbe, an der Karte (wo beide Bedeutungen gleichzeitig auftreten
können: ein Tag kann sowohl geplante Einträge haben als auch gerade frisch synchronisiert worden sein)
nicht mehr unterscheidbar. Dafür gibt es jetzt `--color-scheduled` (sattes Hellblau) als eigenständigen
Ton. Bei einer neuen Farb-Kodierung deshalb immer zuerst prüfen, ob die gewünschte Bedeutung nicht
zufällig schon eine der bestehenden `--color-*`-Variablen besetzt, und im Zweifel lieber eine neue,
klar benannte Variable anlegen statt eine bestehende zweitzuverwenden.

### Dreistufige Border-Token-Regel (Neutrale Ränder & Trennlinien)

Für alle neutralen Ränder und Trennlinien gilt verbindlich eine dreistufige Hierarchie (hartcodierte neutrale Farben wie `#e2e8f0`, `rgba(0,0,0,0.08)` oder `rgba(255,255,255,0.12)` sind nicht zulässig):

1. **`--color-border` (Dekorativer Rahmen):** Für erhobene/schattierte Container (`Card`, `Drawer`, `Modal`, `Popover`, `PickerMenu`/Dropdowns). Im Dark Mode bewusst dunkel (`#0d0d0c`), da sich die Fläche bereits über Hintergrundton und Schatten abhebt.
2. **Horizontale Trennlinien mit Lichtkante (`<Divider>` / `@mixin divider-engraved`) vs. `--color-border-divider` (Inset-Boxen):**
   - **Horizontale Trennlinien (Sektions-Trenner in Cards/Modals/Drawers/Menüs, Listen-Zeilen, `<hr>`):** Dürfen **niemals** als flaches `border-top`/`border-bottom: 1px solid var(--color-border-divider)` gezeichnet werden! In Reisotor besitzen alle horizontalen Trennlinien einen eingefrästen 3D-Look (Licht von oben: oben dunkle Rille `--color-divider-groove`, direkt darunter eine feine 1px-Lichtkante `--color-divider-highlight`). Verwende dafür entweder die UI-Primitive **`<Divider />`** (`components/primitives/Divider.vue`, optional mit `spacing="xs" | "sm" | "md" | "lg" | "xl"`) oder direkt auf einem Sektions-/Zeilen-Container das SCSS-Mixin **`@include divider-engraved('top' | 'bottom' | 'both')`** bzw. **`@include divider-engraved-row`** für Listen-Einträge. Die Tokens passen sich auf opaken Surfaces (Light & Dark Mode) sowie in Liquid-Glass-Containern automatisch an.
   - **`--color-border-divider` (4-seitige Inset-Boxen & vertikale Akzente):** Für geschlossene Rahmen verschachtelter Sub-Boxen/Fieldsets auf gleicher oder versenkter Fläche (`@mixin surface-sunken-box`), vertikale Zitat-Balken (`border-left`) oder gestrichelte Platzhalter-Boxen. Im Light Mode identisch zu `--color-border` (`#e8e2d9`), im Dark Mode ein dezentes Warmgrau (`#2e2c28`) zwischen Surface und `--color-border-strong`.
3. **`--color-border-strong` (Interaktive Controls):** Für Eingabefelder (`--input-border-color`), Selects, Comboboxes, `btn--secondary`, Pill-/Control-Outlines und Toggle-Controls.

_Ausnahmen (nicht Teil dieser Regel):_ Liquid-Glass-Borders (`--color-surface-glass-border`, `--color-glass-field-inset-border`) sowie farbige Akzent-, Domänen- und Status-Borders (`--color-primary`, `--color-danger`, `--color-tour-border`, `--color-travel-border`, `--color-like-border`, etc.).

**Steuerungselement vs. Dateninhalt**: Flächen, die ein Werkzeug/eine Steuerung sind (Gruppieren-/
Sortieren-/Filtern-Leiste, Kategorie-/Touren-Navigationsleiste – der Nutzer interagiert mit der
Fläche selbst, sie zeigt keinen eigenen Inhalt) bekommen `--color-primary-tint` (die leichte
Markenfarbe) als Hintergrund statt des neutralen `--color-hover`/`--color-surface` – macht sie auf
einen Blick als "das ist Bedienung" erkennbar. Flächen, die Dateninhalt zeigen (Spot-/Ausflugs-Cards,
Listenzeilen – der Inhalt selbst ist relevant, nicht die Fläche als Werkzeug) bleiben bei
`--color-surface` (weiß/hell in Light Mode). Beispiel: `ExcursionsView.vue`s `.filter-bar`
(Steuerung, getönt) vs. `SpotCard.vue`/`ExcursionCard.vue` (Dateninhalt, weiß).

Bewusste Ausnahme: `ExcursionsView.vue`s `.category-nav` nutzt trotz Steuerungselement-Charakter
keinen eigenständigen Grünton, sondern passt sich transparent an den jeweils dahinterliegenden
Untergrund an (`--color-surface` mobil im Bottom-Sheet, `--color-bg` auf Desktop) – wie
`NavBar.vue`/`TabBar.vue`. Grund: als sticky-Leiste soll sie sich beim Über-Inhalt-Schweben optisch
dem jeweiligen Kontext unterordnen statt sich als eigene, andersfarbige Fläche davon abzusetzen.

## Abstände

10-stufige T-Shirt-Skala von `--space-2xs` (2px) bis `--space-3xl` (48px). Für Innenabstände, Außenabstände und Gaps immer diese Stufen verwenden statt beliebiger px-Werte – macht Layouts über Views hinweg optisch konsistent und Design-Anpassungen global statt Datei für Datei nötig:

| Variable      | Wert | Alias (Legacy) | Typischer Verwendungszweck                                                   |
| ------------- | ---- | -------------- | ---------------------------------------------------------------------------- |
| `--space-2xs` | 2px  | —              | Haarfeine Abstände (Inline-Dots, Badge-Close-Offset, Switch-Padding)         |
| `--space-xs`  | 4px  | `--space-1`    | Mikro-Abstände (Icon-Gaps, kompakte Badges, Chips, Button-Gap XS)            |
| `--space-1-5` | 6px  | —              | Enge Control-Gaps (`--control-gap-sm`), kleine Button-/Listenaktions-Gaps    |
| `--space-sm`  | 8px  | `--space-2`    | Standard-Gap für dichte Flex-Zeilen (Formularfelder, Button-Gruppen)         |
| `--space-md`  | 12px | —              | Kompaktes Card-/Listen-Padding, horizontales Control-Padding, Drawer-Gap     |
| `--space-lg`  | 16px | `--space-3`    | Standard Card-Padding, Modal-/Drawer-Padding (Mobil), Listen-Gaps, Fließtext |
| `--space-3-5` | 20px | —              | Übergangs-Abstand zwischen Standard- und Groß-Sektion (z. B. Dialog-Köpfe)   |
| `--space-xl`  | 24px | `--space-4`    | Großzügiges Padding (Modals & Drawers Desktop), Sektions-Abstände            |
| `--space-2xl` | 32px | `--space-5`    | Große Trennabstände zwischen Hauptbereichen einer View                       |
| `--space-3xl` | 48px | `--space-6`    | Maximale Außenabstände / Hero-Layouts                                        |

> **Abwärtskompatible Aliase:** Die bisherigen numerischen Tokens `--space-1` (`--space-xs`), `--space-2` (`--space-sm`), `--space-3` (`--space-lg`), `--space-4` (`--space-xl`), `--space-5` (`--space-2xl`) und `--space-6` (`--space-3xl`) bleiben in `style.css` als Aliase erhalten, sodass bestehender Code nahtlos weiterfunktioniert. Für neuen Code und harmonisierte Primitives bevorzugt die T-Shirt-Namen verwenden.

**Einheitliche Container-Innenabstände (verbindlich):**

- **Cards:** Standard-Padding `--space-lg` (16px); kompakte/condensed Cards `--space-md` (12px).
- **Modals & Drawers:** `--space-lg` (16px) auf Mobil, `--space-xl` (24px) auf Desktop.
- **Listen-Einträge:** Vertikales Padding `--space-sm` (8px) bis `--space-md` (12px), horizontales Padding `--space-md` (12px) bis `--space-lg` (16px).

**Absatz vor Button / Aktion (#69)**: Eine erklärende `<p>`-Zeile direkt vor einem Button oder einer
Aktionsleiste braucht zwingend sichtbaren Freiraum nach unten (`margin-top: var(--space-3)` via
`p + button`, `p + .btn`, etc. in `style.css`), damit Handlungsaufruf und Beschreibung optisch
gegliedert sind und nicht zusammenkleben.

**Karten- & Standort-Picker-Abstand (#161)**: Buttons und Auslöser für Maps-App-Picker
(`MapsAppPicker.vue`, `.maps-picker`) oder Standort-Karten (`LocationPicker.vue`) benötigen immer
ausreichend vertikalen Abstand (`margin-top: var(--space-3)` bzw. `.detail-actions { margin-top: var(--space-3); }`)
zu vorhergehenden Zeilen (z. B. Tour-Zuordnungs-Chips, Adresszeilen, Notizen).

**Beschreibungstext vor einer Karte/Liste/einem Grid**: eine erklärende `<p>`-Zeile direkt unter
einer Überschrift, gefolgt von der eigentlichen Karten-/Listen-Sektion, braucht sichtbar mehr Luft
nach unten als reine Fließtext-Abstände – mindestens `--space-3` (16px), bei einer Karten-lastigen
Sektion eher `--space-4` (24px), damit Text und Karte klar als zwei getrennte Blöcke wirken statt
aneinanderzukleben. Der globale `p`-Grundstil in `style.css` liefert bereits `margin: 0 0
var(--space-3)` – reicht meist von allein, sobald keine lokale Regel das wieder auf `margin: 0`
zurücksetzt.

Häufigster Stolperstein: Views nutzen dieselbe generische `.hint`-Klasse sowohl für Mini-Hinweise
knapp unter einem Eingabefeld (dort bewusst `margin: 0`, z. B. `TravelView.vue`) als auch für eine
Seiten-Einleitung vor der Kartenliste. Bei gleicher Spezifität (`.hint` + z. B. `.places-hint`)
entscheidet die Deklarations-Reihenfolge im Stylesheet, nicht die Absicht – eine spätere `.hint`-Regel
kann ein vorher gesetztes `margin-bottom` stillschweigend auf 0 kappen. Für Seiten-Einleitungstext
deshalb eine eigene, von `.hint` unabhängige Klasse verwenden oder per Compound-Selektor
(`.hint.places-hint { margin-bottom: var(--space-4); }`) höhere Spezifität erzwingen. Bei jeder neuen
Einleitungszeile im gerenderten Ergebnis prüfen, ob der Abstand tatsächlich ankommt.

**Überschriften-Hierarchie & Card-Gutters (#239)**:

- `h1`: `margin: 0 0 var(--space-3)` (Seiten-Titel).
- `h2`: `margin: 0 0 var(--space-2)` (Sektions-Überschriften in Cards/Views).
- `h3`: `margin: 0 0 var(--space-1)` (Kompakte Gruppen-Titel).
- **Card-Gutters**: In Grids und Listen beträgt der Abstand zwischen Cards `--space-3` (mobil) bzw. `--space-3` bis `--space-4` (Desktop).
- **Leerzustände (`.empty`)**: Dezent `--color-text-muted` mit mindestens `--space-3` bis `--space-4` vertikalem Innenabstand, um Leere klar als ruhigen Zustand zu vermitteln.

### Praxis-Checkliste für harmonische Abstände (Audit-Learnings)

Typische Abstandsfehler, die im Code unauffällig wirken, aber das visuelle Gleichgewicht stören – bei jedem Spacing-/Typografie-Audit aktiv prüfen:

1. **Keine doppelten Abstände (`gap` + `margin`/`padding`) & versteckte Primitive-Gaps:**
   - In Flex-/Grid-Containern mit `gap` niemals zusätzlich `margin-top` oder vertikales `padding` auf Kindelementen stapeln (z. B. kein `padding-block` auf Listen-Items, wenn die Liste schon `gap` hat, und kein `margin-top` auf Footer-/Collapsible-Kindern).
   - Bringt eine Primitive bereits ein eigenes `gap` mit (z. B. `PickerMenu` mit `gap: var(--space-2xs)`), erzeugt ein zusätzliches `margin-top` auf Sektions-Trennern asymmetrische Abstände (oben enger als unten). Im spezialisierten Container `gap: 0` setzen oder den Container-`gap` rechnerisch ausgleichen.
2. **Zugeklappte CSS-Grid-Akkordions (`grid-template-rows: 0fr`):**
   - Ein `.accordion-inner` mit eigenem vertikalem `padding` behält im `0fr`-Track sein Padding als unsichtbare Resthöhe, was darüberliegende Sektions-Headings optisch nach oben verschiebt. Vertikales Padding im Akkordion-Inhalt darf erst im geöffneten Zustand (`.accordion.is-expanded > ...`) greifen.
3. **Kein Margin-Collapsing zwischen Block-`<p>` und `inline-flex`-`.btn`:**
   - Vertikale Margins zwischen einem Block-Element (`<p>`) und einem `inline-flex`-Button (`.btn`, `<button>`) kollabieren in CSS **nicht**, sondern addieren sich. Die globale Regel `p + button, p + .btn { margin-top: var(--space-3); }` in `style.css` verdoppelt den Abstand auf `32px`, sobald das `<p>` ebenfalls `margin-bottom: var(--space-3)` hat. Bei kontrollierten Intro-Absätzen vor Buttons explizit `margin-top: 0` auf dem Button setzen (oder über Container-`gap` steuern).
4. **Primitive-Verbesserungen immer zentral an der Quelle, nicht als lokaler View-Override:**
   - Fällt bei einer grundlegenden Primitive (z. B. `CollapsibleFieldset`, `SettingsCardHeader`, `Divider`, `CheckboxCard`) ein generelles Abstands- oder Ausrichtungsproblem auf (wie `padding-inline` im `.is-closed`-Zustand von `CollapsibleFieldset`), wird es **immer direkt in der Primitive** behoben, damit alle Views und Dialoge (z. B. Tour-/Spot-Edit-Dialoge, Settings) einheitlich profitieren – niemals als lokaler Workaround in einer einzelnen View.
   - **Spezifitäts-Falle bei Zustands-Klassen:** Zustands-Selektoren wie `.collapsible-fieldset.is-closed` (`0,2,0`) überschreiben einfache Wrapper-Klassen (`0,1,0`) wie `.push-details-collapsible { margin-top: var(--space-3); }`. Außenabstände für solche Primitives über Container-`gap` oder mit entsprechender Spezifität setzen.
5. **Gestalt-Gesetz der Nähe (Hierarchie-Verhältnisse & Fluchtlinien):**
   - **Überschrift → Intro → Inhalt:** Überschrift enger an den eigenen Intro-Text (`--space-md`, `12px`) als Intro-Text an das nachfolgende Control/die Tabelle (`--space-lg` bis `--space-3-5`, `16–20px`); semantisch zusammengehörige Controls enger (`--space-lg`, `16px`) als getrennte Themenblöcke (`--space-xl`, `24px`).
   - **Listen-Hierarchie:** Abstand zwischen einzelnen Punkten (`--space-sm`, `8px`) deutlich enger als zwischen Kategorien (`--space-3-5` bis `--space-xl`, `20–24px`, Faktor ≥ 2).
   - **Symmetrie um Trennlinien:** Ober- und unterhalb von `<Divider />` / `@include divider-engraved` stets symmetrische Abstände halten (nie `16px` oben / `8px` unten) und keine flachen `1px solid/dashed var(--color-border-divider)`-Linien mehr verwenden. Listen mit `@include divider-engraved-row` und `padding-block` auf `<li>` dürfen am umschließenden `<ul>` kein `gap` setzen (`gap: 0`), da der Gap sonst nur unterhalb der Trennlinie wirkt und asymmetrische Abstände (z. B. `8px` oben / `12px` unten) erzeugt; zusätzlich `:first-child { padding-top: 0 }` und `:last-child { padding-bottom: 0 }` für saubere Container-Enden nutzen.
   - **Vertikale Textachse bei Emoji-/Icon-Bullets:** Bullets/Icons vor Listen-Labels mit fester Breite (`width: 1.25em`–`1.4em; text-align: center;`) versehen, damit alle Textanfänge exakt untereinander fluchten.
   - **Saubere Container-Enden:** Karten-Stapel (z. B. Settings-Tabs) über `display: flex; flex-direction: column; gap: var(--space-xl)` statt `margin-bottom` auf `:deep(.card)` trennen; letzte Hinweise/Fehlermeldungen in Cards ohne überhängendes `margin-bottom` (`:last-child { margin-bottom: 0; }`).
6. **Karten-Header in Multi-Column-Grids: eigene Breite statt `app-main` abfragen:**
   - Kompakt-Umschaltungen innerhalb einer Karte (z. B. Ausblenden von `.card-reset-btn-label` in `SettingsCardHeader`) müssen per eigenem `container-type: inline-size` + `@include container-down('mobile-compact')` auf der Header-Zeile/Karte erfolgen, nicht per `@container app-main`. In 3-Spalten-Grids ist `app-main` > 1000px breit, während einzelne Karten nur ~300px messen – ohne eigene Container-Query brechen Aktions-Buttons in schmalen Karten um und zerreißen die horizontale Grundlinie.
   - **`container-type: inline-size` in Flex-Containern:** `container-type: inline-size` aktiviert implizit `contain: inline-size` und setzt die intrinsische Breite auf `0px`. Wird eine solche Primitive (z. B. `SettingsCardHeader`) als Flex-Item ohne `width: 100%` / `flex: 1` gerendert, schrumpft sie auf 1 Zeichen Breite (senkrechter Textumbruch). Primitives mit `container-type: inline-size` daher immer mit `width: 100%` absichern; mehrere Header-Aktionen in einem eigenen Flex-Wrapper (`.card-header-actions`) gruppieren statt direkt über `justify-content: space-between` zu verteilen.
7. **Geteilte Typografie-Klassen & Header in ausgelagerten Komponenten:**
   - Ausgelagerte Karten-Komponenten (z. B. `AccentColorSettings`, `GlassSettings`, `IconStyleSettings`, `DiaryFontSettings`) dürfen niemals scoped `.hint`- oder `.card-header-row`-Regeln der Eltern-View voraussetzen oder duplizieren. Typografie-Basen wie `.hint` gehören zentral in `style.css` (ohne `margin`-Override) und Karten-Header immer über `<SettingsCardHeader />`.
8. **Globale `h3`/`p`-Margins in Flex-Cards & veraltete `:deep()`-Selektoren:**
   - Die globalen Basisregeln `h1, h2, h3 { margin: 0 0 var(--space-3); }` und `p { margin: 0 0 var(--space-3); }` aus `style.css` bleiben auch in Flex-Karten aktiv: Sie erzeugen unter `<h3/>` doppelten Abstand (`16px` + Container-`gap`) und hängen am letzten `<p>` der Karte unsichtbare `16px` Extra-Luft an (`32px` unten vs. `16px` oben). In Flex-Cards `h3` und `p` explizit auf `margin: 0` (bzw. `margin: auto 0 0` für Bottom-Pinned-Texte) zurücksetzen und Spezifität beachten (`.hero .countdown` statt `.countdown`, wenn `.hero p` existiert).
   - Bei `:deep(.klassenname)` in Wrapper-Komponenten (z. B. `DashboardTile` → `BudgetMeter`) nach Umbenennungen der Kind-Wurzelklasse (`.budget-meter` → `.meter-row`) prüfen, ob der Selektor noch greift – tote `:deep()`-Regeln fallen ohne Compiler-Warnung still aus.
9. **Modal-Formulare & `.actions-row` (Kein doppeltes Modal-Padding):**
   - `Modal.vue` bringt bereits eigenes Container-Padding (`--space-lg` / `--space-xl`), `.modal-head`-Margin (`--space-lg`) sowie zentrale `:slotted(form) .actions-row`-Regeln (mit `@include divider-engraved('top')` und symmetrischem `16px`-Abstand) mit.
   - Formulare im Modal-Slot (`.edit-form`) dürfen **niemals eigenes vertikales `padding`** (wie `padding: var(--space-4) 0`) setzen und **niemals `.actions-row` lokal mit `border-top: 1px solid ...` duplizieren** (überschreibt den zentralen engraved Divider und verdoppelt die Abstände nach oben und unten).
10. **Einheitliches Card-Padding & Primitives statt Ad-hoc-Elementen (`<Divider />`, `<IconButton :badge />`, `<FormField />`):**
    - Cards und Formular-Cards (z. B. `.add-form`) nutzen standardmäßig auf allen vier Seiten denselben Innenabstand (`padding: var(--space-lg)` statt `16px` vertikal / `24px` horizontal), damit linke und untere Innenkante optisch gleichmäßig sitzen.
    - Innerhalb von CSS-Grids/Flex-Rows mit `gap` (z. B. `.form-details-grid`) immer `:deep(.form-field) { margin-bottom: 0; }` setzen, damit kein unsichtbarer Zusatzabstand am unteren Card-Rand entsteht.
    - Trennlinien zwischen Inhaltsblöcken in Cards immer über `<Divider spacing="md" />` (oder `@include divider-engraved`) mit symmetrischem Abstand ziehen – niemals per flachem `border-top: 1px solid/dashed`.
    - Quadratische Icon-Trigger mit Zähler-Badge (z. B. Filter-/Settings-Buttons in `SearchFilterBar` und `ListSettingsMenu`) immer über `<IconButton :badge="count" />` bauen – niemals `<Badge>` in den Default-Slot eines normalen `<Button>` legen (macht den Button durch Text-Padding + Slot-Gap rechteckig).
11. **Container-Query-Schwellenwerte auf gepolsterten Containern (`content-box`-Falle):**
    - `container-type: inline-size` misst bei Container-Queries die **Content-Box** (ohne `padding` und `border`). Bei einem `480px`-Modal (`.modal.size-md`) mit `2 × 24px` Padding (`430px` Content-Box) feuert `@include container-down('mobile')` (`480px`) fälschlicherweise permanent auch auf Desktop. Schwellenwerte auf gepolsterten Containern müssen daher das eigene Padding/Border einrechnen (z. B. `mobile-sm` = `420px` für einen echten Desktop/Mobile-Umbruch im `480px`-Dialog).
12. **Globale `h4`-Top-Margin & `<RichTextDisplay>`-Trailing-Margins in Flex-Containern:**
    - Neben `h1–h3` und `p` besitzt auch `h4` in `style.css` eigene Basis-Margins (`margin: var(--space-2) 0 var(--space-1)`). Überschriften wie `.heading` in `FileAttachments` müssen ihre obere Margin explizit auf `0` zurücksetzen (`margin: 0 0 var(--space-sm)`).
    - `<RichTextDisplay>` rendert HTML-`<p>`-Absätze mit globalem `margin-bottom: var(--space-3)` und schließt diesen über `.richtext :deep(> :last-child) { margin-bottom: 0; }` zentral ab, damit Notizblöcke keine überhängende Unterkante in Flex-Containern leaken.
13. **Negative Korrektur-Margins gegen Container-`gap` bei Breakpoints:**
    - Ein negatives `margin-top` zum Heranrücken eines Elements (z. B. `-4px` gegen `8px` Gap) darf bei engeren Breakpoints niemals auf einen kleineren Container-`gap` (z. B. `2px`) treffen, sonst entstehen negative Netto-Abstände bzw. Textüberlappungen.
14. **Full-Bleed-Trennlinien & Sticky-Leisten bei responsivem Drawer-Padding über lokale CSS-Variable:**
    - Wechselt ein Drawer- oder Karten-Container sein Padding responsiv (z. B. `--spots-col-pad`: `16px` mobil → `24px` Desktop), beziehen alle Full-Bleed-Kinder (negative Seitenmargins, innere Fluchtlinien wie `ExcursionCard` und Sticky-Abdeckschatten wie `ExcursionCategoryNav`) denselben Token mit identischem Fallback.
15. **Zugeklappte `<Accordion>`-Elemente in `flex-direction: column`-Containern mit `gap` (Phantom-Gap):**
    - Ein geschlossenes `<Accordion :expanded="false">` hat zwar `0px` Höhe (`grid-template-rows: 0fr`), bleibt aber als Flex-Item im DOM. In einer Flex-Column-Karte mit `gap` (z. B. `.note-card`) fügt Flexbox trotzdem vollen `gap` vor dem unsichtbaren Element ein – das erzeugt am unteren Kartenrand unsichtbaren Extra-Leerraum und verdoppelt im aufgeklappten Zustand den `margin-top` von `<Comments>`. Den Karteninhalt oberhalb von `<Accordion>` in einen eigenen Flex-Container (`.note-body`) kapseln, damit `<Accordion>` außerhalb des `gap`-Flusses sitzt.
16. **Abstandsfreie Status- & Meta-Zeilen innerhalb und außerhalb von `gap`-Containern:**
    - Wiederverwendbare Status-, Hinweis- oder Fußzeilen (z. B. `DraftStatusBar`, Fehlermeldungen, Meta-Leisten) bringen kein eigenes äußeres vertikales Padding/Margin mit (`margin: 0; padding: 0`), damit sie in Flex-Column-Containern mit `gap` symmetrisch sitzen.
    - **Pflicht-Gegenprüfung bei Containern ohne `gap`:** Wird eine solche Komponente in einem Block-Layout oder neben einem `<Accordion>` ohne Container-`gap` gerendert, muss der Parent explizit `margin-top` im Rhythmus des Formulars setzen – sonst klebt die Leiste direkt am vorherigen Element. Bricht die Leiste auf schmalen Flächen mehrzeilig um (z. B. Hinweistext + Action-Button), `margin-top` und `row-gap` aufeinander abstimmen, damit die Abstände nach oben und unten ausgewogen bleiben.
17. **Verschachtelte `container-type: inline-size`-Falle in `<Modal>`-Formularen & symmetrisches `<CollapsibleFieldset>`-Padding:**
    - `Modal.vue` trägt bereits `container-type: inline-size; container-name: modal;` auf `.modal` (`480px - 48px` Padding - `2px` Border = `430px` Content-Box). Ein zweites `container-type: inline-size` auf `.edit-form` innerhalb `.modal-body` (`padding: 6px`) schrumpft den inneren Container auf `418px` – dadurch feuern anonyme `@include container-down('mobile-sm')` (`420px`) fälschlich auch auf Desktop und stapeln `.actions-row`-Buttons vertikal. Modal-Formulare setzen daher kein eigenes `container-type: inline-size`, sondern nutzen `@include container-down('modal', 'mobile-sm')`.
    - In `CollapsibleFieldset` summieren sich `padding-top` und `.collapsible-content { margin-top }` unter dem `<legend>`-Button. Mit `padding: var(--space-xs) var(--space-lg) var(--space-lg)` (`4px` + `12px` = `16px`) bleiben alle vier Innenseiten im geöffneten Zustand symmetrisch.
18. **Kein äußeres `padding-block` auf Meter-Primitives (`BudgetMeter`) & exakt berechnete Fluchtlinien-Spacer:**
    - Wiederverwendbare Meter-/Fortschrittsbalken (`BudgetMeter`) bringen kein eigenes äußeres `padding-block` mit – den vertikalen Rhythmus steuert stets der umschließende Container (`gap`), sonst ragen vertikale Akzentlinien über Balken hinaus und Labels unter dem Balken kleben mit doppeltem Abstand weg.
    - Ausgleichs-Spacer (z. B. `.btn-spacer` für eine fehlende Löschen-Schaltfläche in `.total-row` gegenüber `.category-row`) müssen die umschließende Box-Polsterung (`padding` + `border`) rechnerisch abziehen (`control-height-sm - padding-inline - border-width`), damit Eingabefelder exakt vertikal fluchten.
    - Nicht-interaktive Summen-/Saldenzeilen (z. B. `.balance-row`) erhalten weder `:hover`-Hintergrund noch Schein-Padding, damit Texte links und Badges rechts sauber auf den Kartenkanten fluchten.
19. **Vertikale Ausrichtung gepaddeter Chips/Badges neben Überschriften:**
    - In Flex-Zeilen aus Überschrift (`h1`–`h3`) und gepaddeten Pillen/Badges (z. B. Fortschritts- oder Status-`<Badge>`) weder blind `align-items: baseline` bei lockerer `line-height` noch blind `align-items: center` über hohe `line-height`-Boxen verwenden:
      - Bei kurzen, einzeiligen Überschriften (z. B. `ListProgressHeader`) `line-height: var(--line-height-none)` (`1`) auf die Überschrift setzen und **`align-items: baseline`** nutzen – so sitzt der Badge ohne überschüssigen Zeilenabstand sauber auf der exakten Buchstaben-Grundlinie.
      - Bei potenziell mehrzeiligen Überschriften (`line-height: var(--line-height-tight)` / `1.2`+) stattdessen **`align-items: center`** nutzen, damit der untere Pill-Rahmen nicht sichtbar unter die Grundlinie absackt und mehrzeilige Umbrüche sauber lesbar bleiben.
20. **Konsistente Control-Größen & saubere Fluchten in schmalen Formularen/Spalten:**
    - Eingabefelder, Selects und Comboboxen innerhalb einer zusammengehörigen Formular- oder Quick-Add-Gruppe teilen dieselbe Größenstufe (Standard `md`) – Parent-Styles dürfen Kind-Primitives nicht per `:deep(...)` gegen deren `size`-Prop verkleinern.
    - In schmalen Karten oder Multi-Column-Spalten (z. B. `minmax(360px, 1fr)`) Controls nicht per `width: auto` mit ungleichen Breiten unruhig umbrechen lassen, sondern bündig auf volle Spaltenbreite (`width: 100%`) stapeln bzw. kompakte Felder (z. B. Mengenfeld) als feste Einheit mit dem Nachbarfeld gruppieren.

## Eckenrundung: Squircle-Prinzip

**Grundsatz: nirgends ganz eckige (90°-)Ecken.** Jede eigenständig abgegrenzte Fläche – Card,
Button, Input, Modal, Drawer, aber auch eine flache Werkzeug-/Navigationsleiste wie
`ExcursionsView.vue`s `.category-nav` – bekommt eine der beiden Rundungsarten unten, nie
`border-radius: 0`. Gilt besonders für `position: sticky`/`fixed`-Flächen, die beim Scrollen über
anderem Inhalt schweben: ein scharfkantiges Rechteck fällt dort noch stärker auf, speziell über einem
andersfarbigen Hintergrund (konkreter Fall: `.category-nav` im "stuck"-Zustand wirkte eckig über dem
Seitenhintergrund wie ein Rendering-Fehler). Bei jedem neuen sticky/schwebenden Element deshalb aktiv
Rundung UND Hintergrundfarbe (siehe "Farben" oben) gegen den dahinterliegenden Hintergrund prüfen,
nicht nur im eingebetteten Grundzustand.

### Drei Form-Kategorien in Reisotor

1. **Squircle-Superellipsen (`corner-shape: squircle`, ausschließlich ab ≥ 10px Radius)**: Große und mittlere Container/Flächen nutzen `--radius-*-squircle` kombiniert mit `corner-shape: squircle;` — konkret Cards (`Card.vue`), Modals (`Modal.vue`), Drawers (`Drawer.vue`), Sub-Boxen (`surface-sunken-box`), Popovers/Menüs (`PickerMenu.vue`, `Combobox.vue`, `NotificationInbox.vue`), `CheckboxCard` und `RadioCard`.
2. **Klassisch runde Ecken (`corner-shape: round` / normaler Kreisbogen)**: Alle interaktiven Controls und kleinen Elemente (< 10px) nutzen klassische Kreisbögen ohne `corner-shape: squircle` — konkret Buttons (`Button.vue`), IconButtons, Inputs (`Input.vue`), Selects (`Select.vue`), Textareas (`Textarea.vue`), DropdownMenu-Trigger (`DropdownMenu.vue`), Menüpunkte (`DropdownMenuItem.vue`), Checkboxes (`Checkbox.vue`), `CopyButton`, `<code>` sowie kleine Mikro-Boxen.
3. **Pillen & Vollrundung (`--radius-pill: 9999px`, Alias `--radius-full`)**: Ovale/langgestreckte Pillen für CategoryBadges, Badges, TabBar-Indikatoren & SegmentedToggles sowie vollkommen runde Elemente (`aspect-ratio: 1/1` / echte Kreise wie Circle-Buttons, Avatare & FABs). Einheitlich `9999px` verwenden: `9999px` skaliert bei Rechtecken zur echten Pillen-Form (stadium shape) und bei Quadraten zum perfekten Kreis. `border-radius: 50%` niemals auf Badges oder asymmetrischen Elementen einsetzen, da 50% auf Rechtecken unschöne ovale Eier erzeugt.

**Hero-/Overlay-Action-Buttons & Schatten-Elevation**: Banner-, Hero- und Card-Overlay-Buttons (z. B. der Bearbeiten-Button auf dem `TripBanner`) haben initial **keinen** Schatten (`box-shadow: none`). Sie liegen flach über dem Bild/Banner. Erst bei Hover-Interaktion (`:hover`) steigen sie visuell an und erhalten `box-shadow: var(--shadow-sm)`.

### Verbindliche Radius-Skalen

| Kategorie                | Token                                  | Basiswert | Squircle (`* 1.75`) | Verwendung                                                                            |
| :----------------------- | :------------------------------------- | :-------- | :------------------ | :------------------------------------------------------------------------------------ |
| **Flächen & Container**  | `--radius-2xs`                         | `4px`     | — (round)           | Mikro-Elemente, `<code>`, kleine Inline-Tags                                          |
|                          | `--radius-xs`                          | `6px`     | — (round)           | Sehr kleine Flächen, Mini-Boxen, Checkboxes                                           |
|                          | `--radius-sm` / `--radius-sm-squircle` | `10px`    | `17.5px`            | Sub-Boxen (`surface-sunken-box`), Inset-Container, kleine Popovers                    |
|                          | `--radius-md` / `--radius-md-squircle` | `16px`    | `28px`              | Standard-Cards, Panels, Popover-/Dropdown-Menüs (`PickerMenu`), größere Content-Boxen |
|                          | `--radius-lg` / `--radius-lg-squircle` | `22px`    | `38.5px`            | Drawers, Bottom-Sheets, große Panels                                                  |
|                          | `--radius-xl` / `--radius-xl-squircle` | `28px`    | `49px`              | Modals, Page-Overlays, Hero-Container                                                 |
|                          | `--radius-pill` / `--radius-full`      | `9999px`  | — (round)           | Pillen, Badges, Chips, Avatare, runde IconButtons                                     |
| **Interaktive Controls** | `--control-radius-xs`                  | `6px`     | — (round)           | `xs`-Buttons (30px Höhe), `CopyButton`                                                |
|                          | `--control-radius-sm`                  | `8px`     | — (round)           | `sm`-Buttons/-Inputs/-Selects (36px Höhe), Menüpunkte                                 |
|                          | `--control-radius-md`                  | `10px`    | — (round)           | Standard-Buttons, Inputs, Selects, Textareas, Dropdown-Trigger (46px Höhe)            |
|                          | `--control-radius-lg`                  | `12px`    | — (round)           | `lg`-Buttons/-Inputs/-Selects (52px Höhe)                                             |

### Squircle-Paarung & Konzentrische Ecken-/Abstands-Regel

Für Squircle-Container **immer** beide Deklarationen zusammen setzen (oder direkt `@include concentric-parent(...)` nutzen):

```css
border-radius: var(--radius-md-squircle); /* nicht --radius-md! */
corner-shape: squircle;
```

Warum zwei getrennte Variablen-Sets: `corner-shape: squircle` konzentriert die Rundung stärker auf
den unmittelbaren Eckpunkt als ein Kreisbogen – bei identischem `border-radius`-Wert sieht ein
Squircle sichtbar _weniger_ rund aus. Die `-squircle`-Variablen kompensieren das per `@supports
(corner-shape: squircle)`-Feature-Query über `--squircle-factor` (`1` im Fallback, `1.75` bei
Squircle-Support), damit ein Squircle optisch genauso rund wirkt wie ein normaler Kreisbogen mit dem
Basis-Radius. Ohne Squircle-Unterstützung im Browser fallen `-squircle`-Variablen automatisch auf die
Basiswerte zurück (normaler Kreisbogen, kein optischer Bruch).

**Einheitliches Konzentrizitäts-Prinzip (Form + Abstand zusammen):**

$$R_{\text{inner}} = \max(R_{\text{outer}} - (\text{Padding} + \text{Border}_{\text{outer}}),\; R_{\min})$$

Damit verschachtelte Flächen wie aus einem Guss wirken (gemeinsamer Kurvenmittelpunkt auch in der 45°-Biegung), gelten zwei untrennbare Regeln:

1. **Symmetrischer Eck-Inset ($d_x = d_y$) für jede innere Fläche mit eigener Kante/Füllung/Rahmen:**
   - **Rechteckige Flächen in Box-Ecken** (Buttons, Inputs, Sub-Boxen, Menüpunkte, Kacheln in Cards/Modals/Menüs): Sitzt eine innere Fläche in einer Ecke ihres umschließenden Containers, müssen die beiden angrenzenden Randabstände gleich groß sein (`inset_horizontal === inset_vertical`, z. B. links-unten → `left === bottom`, oben-rechts → `right === top`).
   - **Runde/kreisförmige Elemente am Anfang oder Ende von Pillen (`--radius-pill`) — geometrischer Spezialfall derselben Formel ($R\_{\text{outer}} = H/2$):** Steht ein rundes Element (z. B. Zähler-Kreis `.badge__count`, runder Schließen-Button `.badge__close-btn`, Avatar, runder Status-Indikator oder runder Action-Button) am **Anfang oder Ende** einer Pille, muss sein Abstand zum jeweiligen Pillen-Rand (`padding-inline-start` bzw. `padding-inline-end`) **exakt dem vertikalen Abstand zur Ober- und Unterkante** entsprechen (`padding-inline-start/end === effektiver vertikaler Abstand`), sodass sich die Kreisrundung sauber in die Halbkreis-Kappe der Pille einschmiegt. Die größere Standard-Horizontalpolsterung reiner Text-Pillen (z. B. `4px 10px` bei `Badge` `md` oder `2px 8px` bei `sm`) darf auf der Seite des runden Elements niemals unverändert stehen bleiben, sondern wird über `@include concentric-pill(...)` bzw. Zustands-Klassen (`.badge--has-count`, `.badge--closable`) angeglichen. Ist der Kreis kleiner als die Zeilenhöhe der Pille, zählt entsprechend der tatsächliche vertikale Randabstand `(Innenhöhe - Durchmesser) / 2` (oder der Kreis füllt die volle Content-Höhe aus).
   - **Bewusste Abgrenzung:** Reine Text-Kanten ohne eigene Fläche/Rahmen behalten ihr gewohntes Horizontal-Padding (z. B. rechte Text-Seite einer Pille mit linkem Kreis), da Text optisch mehr seitliche Luft benötigt.

2. **Dynamische CSS-Berechnung statt bloßem Raten (`_controls.scss`-Mixins):**
   - Konzentrische Radien werden immer auf dem **Basis-Radius** berechnet; `--squircle-factor` (`1` / `1.75`) wird ausschließlich auf Squircle-Kinder (`>= 10px`) multipliziert, niemals vor der Subtraktion auf den Außenradius.
   - **Standard-Werkzeuge in `frontend/src/styles/_controls.scss`:**
     - Container: `@include concentric-parent($radius, $inset, $border, $squircle: true)` setzt den Außenradius und vererbt `--concentric-child-radius` ungeclampt an seine Kinder (z. B. `PickerMenu`, `Card`, `Modal`).
     - Kinder: `@include concentric-child($fallback, $min, $squircle: false)` übernimmt automatisch `max(var(--concentric-child-radius, $fallback), $min)` (z. B. `DropdownMenuItem` in `PickerMenu`: `16px - 8px - 1px = 7px`; `surface-sunken-box` ohne explizites Argument in `Modal`: `28px - 24px - 1px` geclampt auf `--radius-sm` `10px`). Ist ein Kind selbst wieder Container für innere Controls, nutzt es `concentric-parent(...)` mit seinem expliziten Basis-Radius (vermeidet CSS-Zyklus).
     - Pillen: `@include concentric-pill($padding-block, $padding-inline, $circle-start, $circle-end)` setzt automatisch symmetrisches End-Padding auf Seiten mit rundem Element.
   - **Untergrenze ($R\_{\min}$):** Ist der Abstand größer oder gleich dem Außenradius ($d \ge R_{\text{outer}}$), greift $R_{\min}$, sodass nirgends 90°-Ecken entstehen:
     - **Standard-Controls (`sm`/`md`/`lg` — `Button`, `Input`, `Select`, `Textarea`, `DropdownMenu`-Trigger, `ToggleSwitchCard`, `RichTextEditor`, `.input-container`):** erben dynamisch über `@include concentric-child($fallback: var(--control-radius-<size>), $min: var(--control-radius-sm))` mit Floor `8px` (`--control-radius-sm`), ohne Obergrenze.
     - **Kompakte Controls & Menüpunkte (`xs`-Buttons, `CopyButton`, `DropdownMenuItem`, `PickerMenu`-Einträge):** `$min: var(--control-radius-xs)` (`6px`).
     - **Squircle-Sub-Boxen (`surface-sunken-box`, Polaroid-Medien):** `$min: var(--radius-sm)` (`10px`).

Bei einer PR-Selbstprüfung: jede neue `border-radius`-Deklaration an einem Container ab ≥ 10px (Card, Modal, Drawer, Sub-Box, Popover/Menü) sollte `@include concentric-parent(...)` bzw. eine `-squircle`-Variable UND `corner-shape: squircle` auf derselben Regel haben; interaktive Controls (`Button`, `Input`, `Select`, `Textarea`, `DropdownMenu`-Trigger, `Checkbox`) und kleine Elemente (`< 10px`) setzen dagegen klassisch runde Radien über `@include concentric-child(...)` ohne `corner-shape: squircle`.

## Schatten

`--shadow-xs` (subtile Abhebung für kleine Pillen/Chips/Badges), `--shadow-sm`/`--shadow-md`, ebenfalls mit eigenen (dunkleren, undurchsichtigeren) Werten im Dark
Mode. Für neue schwebende Elemente (Dropdowns, Tooltips, Cards mit Hebung) eine dieser Stufen
verwenden statt eines eigenen `box-shadow`-Werts.

Für frei schwebende Glas-Inseln und Navigationsleisten (`AppHeader.vue`s `.brand`, `.floating-island`,
`.header-actions`, mobile `.header-pill` sowie `NavBar.vue`s `.navbar.floating-bottom`) gibt es
das Token `--shadow-floating-island` (Alias `--shadow-island`). Es vereint einen weichen Schlagschatten,
einen scharfen Kontaktschatten und eine helle innere Kantenreflexion (`inset 0 1px 0 ...`) zu einem
einheitlichen, viewport-übergreifenden Liquid-Glass-Schwebeeffekt. Für den Unschärfe-Filter wird
das Token `backdrop-filter: var(--backdrop-blur-md);` eingesetzt – stets reines Standard-CSS ohne
manuelle `-webkit-`-Präfixe verwenden (das Autoprefixing übernimmt LightningCSS automatisch).

Für taktile Pillen-Elemente (aktuell: `SegmentedToggle.vue`) gibt es zusätzlich ein zweites,
"weicheres" Paar – siehe Abschnitt "Weiches Material" weiter unten, nicht mit `--shadow-sm`/`-md`
mischen.

**Über anderen Elementen liegen = Schatten haben.** Jedes Element, das sich sichtbar über den
Hintergrund/andere Inhalte legt (aufgeklapptes Panel, Schublade im geöffneten Zustand, Dropdown,
Modal, Popover), braucht einen Schatten (`--shadow-sm`/`-md`) – ohne ihn wirkt es wie ein
gleichrangiges Layout-Element statt einer bewusst "erhobenen" Fläche. Konkreter Fall: `Drawer.vue`s
Desktop-Panel hatte `box-shadow: none` (Rest eines älteren Layouts) und wirkte dadurch trotz
sichtbarem Öffnen/Schließen wie eine flache Nachbarspalte statt einer darüberliegenden Schublade.
Gilt für jeden neuen "erhobenen" Zustand, nicht nur offensichtliche Overlays.

**Moderne 3D-Effekte für Interaktionselemente (Issue #701, #720 & #729)**:
Buttons, Eingabefelder (Input, Textarea), Selects, Dropdown-Trigger, Toggle-Switches, Schubladen-Anfasser und Tasten besitzen app-weit einen soliden, haptischen 3D-Look mit Kantenlicht- und Tiefeneffekten.

- **Theme-abhängige 3D-Gradient-Tokens (Single Source of Truth)**:
  - `--gradient-surface-3d` / `--gradient-surface-3d-hover`: Für Karten und größere Flächen. Im Light Mode dunkelt der Verlauf nach unten dezent ab (`rgba(255, 255, 255, 0.75)` auf `rgba(43, 42, 40, 0.045)`), damit weiße Karten auf weißem Hintergrund plastisch und haptisch wirken; im Dark Mode invertiert der Verlauf entsprechend zu dezentem Licht von oben (`rgba(255, 255, 255, 0.045)` auf `rgba(0, 0, 0, 0.08)`).
  - `--gradient-control-3d`: Für erhabene Steuerelemente (`Button.vue`, `CheckboxCard.vue`, `DoneToggle.vue`, `InfoPopover.vue`, `Drawer.vue`s `.drawer-tab`).
  - Animierbare Gradient-Stopps via `@property --control-grad-top` und `@property --control-grad-bottom`: Erlauben es dynamischen Controls (`Select.vue`, `DropdownMenu.vue`, `ThemeModeSelect.vue`, `TrackVisibilitySelect.vue`), den 3D-Glanzverlauf stufenlos ohne harten Umsprung per CSS-Transition ein- und auszublenden (`--transition-control`).
- **Initialer 3D-Look vs. Flache Eingabe- und Hilfselemente (#871):**
  - **Aktions-Buttons, Dropdown-Menü-Trigger und Sekundär-Pills (`primary`, `secondary`, `danger`, `DropdownMenu.vue`, `DoneToggle.vue`, `LinkedEntityButton.vue`, `CheckboxCard.vue`, `Drawer.vue`s `.drawer-tab`)** besitzen initial ihren erhabenen 3D-Look (`--gradient-control-3d` + `--shadow-control` + `--color-border`-Rahmen für saubere Kanten in Light- und Dark-Mode), um als greifbare Aktionsobjekte im Raum erkennbar zu sein.
  - **Formular-Eingabefelder (`Input.vue`, `Textarea.vue`, `Select.vue`, `Combobox.vue`, `SearchFilterBar.vue`, `RichTextEditor.vue`) sowie ruhige/flache Hilfselemente (`tonal`, `ghost`, `overlay`, `dashed`-Slots und `CollapsibleFieldset.vue` via `flat`)** sind im Ruhezustand bewusst flach gehalten (`box-shadow: none`). Textfelder vertiefen sich bei Interaktion tastbar zum Schacht (`--shadow-control-inset-hover` bzw. Focus-Halo + `--shadow-control-inset`), während `tonal`-/`flat`-Buttons und `dashed`-Slots ihren 3D-Glanzverlauf erst bei Hover/Active einblenden (`control-physics-progressive`).
- **Erhobene Steuerelemente (`Button.vue`, `DropdownMenu.vue`, `ThemeModeSelect.vue`, `TrackVisibilitySelect.vue`, `DoneToggle.vue`, `LinkedEntityButton.vue`)**:
  - Besitzen ein feines Kantenlicht oben (`inset 0 1px 0 var(--shadow-control-highlight)` bzw. `--shadow-control-highlight-strong`), kombiniert mit dezentem Umgebungs- und Kontaktschatten (`--shadow-control`).
  - Ein subtiler vertikaler Farbverlauf (`var(--gradient-control-3d)`) simuliert einfallendes Licht von oben und verleiht den Steuerelementen physisches Volumen.
  - Sekundäre Destruktiv-Buttons (`variant="danger" secondary`, z. B. Löschen-Buttons in Dialog-Footern) teilen dasselbe taktile 3D-Volumen mit roter Kontur und `--shadow-control`, um auf gleicher physischer Ebene wie Abbrechen und Speichern zu stehen.
  - In-Card Toggles und verknüpfte Entitäts-Pills (`DoneToggle`, `LinkedEntityButton`) besitzen dieselbe taktile Basishöhe (`--shadow-control`) und heben sich beim Hover sanft ab.
  - Beim Hovern heben sie sich sanft an (`translate: 0 -1px`, `--shadow-control-hover`).
  - Beim Klick (`:active`) federn sie haptisch ein (`transform: translateY(1px) scale(0.985..0.99)`, `--shadow-control-active`), sodass sich Interaktionen greifbar und solide anfühlen.
- **Drawer-Resizer (`ResizeHandle.vue`) & Schubladen-Tabs (`Drawer.vue`)**:
  - `ResizeHandle.vue`: Die Greifzone `.resize-grip` blendet bei Hover/Drag eine sanft eingelassene Führungsrinne (`--shadow-inset`) ein. Darin liegt als Pseudo-Element `::after` eine zylindrische 3D-Griffpille mit 90°-Lichtgradienten (`var(--gradient-control-top)` / `var(--gradient-control-bottom)`), oberem Kantenlichtsaum und Schwebeschatten. Bei Hover/Drag expandiert die Pille spürbar in der Höhe und skaliert elastisch mit Primärfarbakzent.
  - `.drawer-tab`: Besitzt ebenfalls den haptischen 3D-Look mit `var(--gradient-control-3d)` und `--shadow-control`, der sich bei Hover zu `--shadow-control-hover` anhebt.
- **Floating & Embedded Glass Buttons (`variant="floating"`, `variant="glass"`, `TripMapTools.vue`, `TripMap.vue`, `LocationPicker.vue`, `NotificationInbox.vue`, `AppHeader.vue`)**:
  - Frei schwebende Aktionsbuttons (`variant="floating"`) und Bedienelemente innerhalb von Glas-Inseln (`variant="glass"`, z. B. der Benachrichtigungs-Button in `.header-actions`) nutzen konsequent den **Liquid-Glass-Style** (`var(--color-surface-glass)`, `var(--color-surface-glass-border)`, `backdrop-filter: var(--backdrop-blur-md)`).
  - **Zentraler SCSS-Mixin `@mixin control-glass-interactive($mode)` (`_controls.scss`)**: Kapselt das Zusammenspiel aus semi-transparentem Glas-Material, 3D-Lichtbrechung und haptischer Federung für zwei Modi:
    - `mode: 'floating'`: Für frei schwebende Glas-Buttons (Kartenwerkzeuge, Standort-Picker). Initial mit `--shadow-floating-island`. Beim Hovern heben sie sich dezent an (`translate: 0 -1.5px`), fangen einfallendes Licht per 3D-Lichtgradient (`var(--gradient-glass-highlight)`), oberem Kantenlichtsaum (`inset 0 1px 0.5px ...`) und expandiertem Tiefenschatten (`--shadow-floating-island-hover`) ein, ohne ihre Halbtransparenz zu verlieren. Beim Klick (`:active`) federn sie haptisch ein (`transform: translateY(1px) scale(0.985); translate: 0 0`, `--shadow-floating-island-active`).
    - `mode: 'embedded'`: Für interaktive Buttons innerhalb von Glas-Pills (z. B. Header-Aktionen). Im Ruhezustand transparent, blenden sie bei Hover eine transluzente 3D-Glaskapsel mit feinem Lichtsaum (`--color-glass-control-hover`, `--shadow-glass-control-hover`, `translate: 0 -0.5px`) ein.
  - **Geschmeidige Animation (`--transition-glass`)**: Flüssige cubic-bezier-Übergänge (`cubic-bezier(0.16, 1, 0.3, 1)`) für Translate, Transform, Schatten und Lichtreflexion.
  - Aktive Werkzeuge (Standort-Freigabe, Aufzeichnung) leuchten in satter Primärfarbe mit `var(--shadow-floating-island)`.
- **Floating Glass Search & Input Containers (`LocationSearchBar.vue`, `@mixin control-glass-field`)**:
  - Frei schwebende Eingabe- und Suchleisten über Kartenflächen nutzen `@mixin control-glass-field` (`_controls.scss`).
  - Sie besitzen eine solide Glaskante (`var(--color-surface-glass-border)`), Liquid-Glass-Hintergrund (`var(--color-surface-glass)`), Unschärfefilter (`backdrop-filter: var(--backdrop-blur-md)`) und Schwebeschatten (`--shadow-floating-island`).
  - Bei Hover heben sie sich dezent mit `--shadow-floating-island-hover` ab; bei `:focus-within` leuchtet der Fokusring (`--focus-ring-halo` + Schwebeschatten) ohne doppelten Rahmen, während integrierte Steuerelemente (wie Info-Popovers) den embedded-Glass-Look nutzen.
- **Versenkte Eingabefelder (`Input.vue`, `Textarea.vue`, `RichTextEditor.vue`, `SearchFilterBar.vue`)**:
  - Im Ruhezustand flach (`box-shadow: none`), verwandeln sich bei Hover in eine leicht vertiefte Rinne (`--shadow-control-inset-hover`) und bei Fokus in einen präzisen 3D-Schacht (`--shadow-control-inset` kombiniert mit `--focus-ring-halo`).
- **Umschalter & Toggles (`ToggleSwitch.vue`, `SegmentedToggle.vue`)**:
  - Die Führungsrinne/der Track ist eingelassen (`--shadow-inset` / oberer Inset-Schatten mit Kantenlichtsaum).
  - Der Thumb/Schieber ist als haptischer 3D-Körper mit Lichtkante oben (`inset 0 1px 0 #fff`) und weichem Kontaktschatten (`--shadow-pill-raised`) gestaltet.
- **Dropdown-Menüs & Popovers (`PickerMenu.vue`, `Combobox.vue`, `NotificationInbox.vue`, `@mixin control-menu-surface`)**:
  - Nutzen `@mixin control-menu-surface` (`_controls.scss`): Kombiniert `--color-surface` mit dem subtilen 3D-Oberflächenverlauf (`var(--gradient-surface-3d)`) sowie `--shadow-dropdown-menu` (tieferer Schwebeschatten + Lichtkante oben) für eine schwebende, solide Menü-Platte.
- **Karten & Surfaces (`Card.vue`, `CheckboxCard.vue`, `SpotCard.vue`, `ExcursionCard.vue`)**:
  - Besitzen als solide Oberflächen ein feines Kantenlicht oben und mehrstufige Kontaktschatten (`--shadow-card`).
  - Ein extrem subtiler Oberflächen-Verlauf (`var(--gradient-surface-3d)`) verleiht der Fläche Plastizität ohne die Hintergrundfarbe zu verfälschen.
  - Anklickbare/interaktive Karten (`.card--interactive`, `.card--expandable`, `CheckboxCard`) sind im Ruhezustand bereits leicht erhaben (`--shadow-card-interactive`).
  - Beim Hovern heben sie sich mit dynamischem Schwebeschatten und verstärktem Kantenlicht an (`transform: translateY(-3px) scale(1.012)`, `--shadow-card-hover`).
  - Beim Klick (`:active`) federn sie spürbar ein (`transform: translateY(1px) scale(0.988)`, `--shadow-card-active`), was Klicks und Touch-Interaktionen ein befriedigendes physisches Feedback gibt.
  - Muted- & Popover-Kacheln (`CheckboxCard` mit `variant="muted"` oder `variant="popover"`, sowie `.date-check-item` im Besuche-abhaken-Popover) nutzen `--shadow-control`, Kantenlicht und `var(--gradient-control-3d)` und federn beim Klick haptisch ein (`transform: translateY(1px) scale(0.985..0.99)`).
  - Polaroid-Fotokarten (`variant="polaroid"`, z. B. in `SpotCard.vue`) besitzen maßgeschneiderte Kantenreflexionen und tiefe Vintage-Schlagschatten (`--shadow-card-polaroid`, `--shadow-card-polaroid-hover`, `--shadow-card-polaroid-active`) und interpolieren bei Hover auf `var(--gradient-surface-3d-hover)`.

### Architektur-Regel für Formularfelder & 3D-Controls (Issue #729)

Um CSS-Duplikate, Drift und doppelte Fokusrahmen im Error-/Modified-Zustand zu verhindern, gilt folgende verbindliche Konsistenz-Regel:

1. **Fachkomponenten nutzen zwingend die UI-Primitives:**
   - Einzeilige Eingabefelder (inklusive Suche & Mengenangaben): `<Input>` (`shape="squircle" | "pill"`, `size="sm" | "md" | "lg"`). Niemals rohe `<input>`-Elemente mit nachgebauten Styles verwenden.
   - Kombi-Eingabefelder mit gleich hohem Submit-Button („Micro-Gap Twin“, 4px Fuge, Fokus-Reveal): `<ActionInput>` (`size="sm" | "md" | "lg"`, `subtle`, `icon`, `submitIcon`).
   - Mehrzeilige Freitextfelder: `<Textarea>`.
   - Native OS-Auswahlfelder: `<Select>`.
   - Aktions- & Auswahl-Flyouts (inkl. Block-Dropdowns wie `ThemeModeSelect.vue` oder `TrackVisibilitySelect.vue`): `<DropdownMenu>` (`block`, `size`, `ariaLabel`, `ariaHaspopup`) bzw. `<PickerMenu>` + `<DropdownMenuItem>` für Popover-Listen (`TourSpotAssignDropdown.vue`, `TourAssignDropdown.vue`, `TripSwitcher.vue`).
   - Keine `:deep(...)`-Überschreibungen von Rahmen, Schatten, Backgrounds, Hover- oder Fokus-Styles in Fachkomponenten (wie z. B. in `PackingAddRow.vue` oder `Combobox.vue`).
2. **Zusammengesetzte Spezial-Container nutzen die zentralen SCSS-Mixins:**
   - Spezial-Container, die technisch kein `<input>`-Tag sein können (`ActionInput.vue`s `.action-input__field`, `RichTextEditor.vue`s `.richtext-editor`), binden ausschließlich `@include control-field-inset($focus-within: true);` aus `src/styles/_controls.scss` ein.
   - Spezial-Pills und taktile Kacheln (`SpotCard.vue`s `.spot-expand-pill`, `DoneDatesPopover.vue`s `.date-check-item`, `Drawer.vue`s `.drawer-tab`) nutzen `@include control-3d-raised;`.
   - Schwebende Menü-/Popover-Oberflächen (`PickerMenu.vue`, `Combobox.vue`, `NotificationInbox.vue`) nutzen `@include control-menu-surface;`.
   - **Eingefräste Trennlinien & vertikale Listen (`@mixin divider-engraved`, `@mixin divider-engraved-row`)**: `divider-engraved($edge)` erzeugt eine feine Rille mit Glanzkante (`--color-divider-groove` / `--color-divider-highlight`); `divider-engraved-row` wendet sie für einzelne Listenzeilen unten an und entfernt die Linie automatisch beim letzten Element (`:last-child`).
   - **Versenkte Innenflächen & Inset-Boxen (`@mixin surface-sunken-box($radius, $border-style)`)**: Vereinheitlicht ruhige, gruppierte Sub-Boxen, Fieldsets, Vorschau-Bereiche, Tageszusammenfassungen (z. B. im `WeatherDayDetailDialog`) und Platzhalter (`--color-surface-sunken`, `--color-border-divider`, Squircle-Ecken) und setzt `--color-input-bg: var(--color-input-bg-sunken)` für guten Kontrast darin liegender Eingabefelder in Light & Dark Mode. Rein informative Wiederholungs-Spalten (wie die stündliche Wettervorschau im `WeatherDayDetailDialog`) bleiben dagegen bewusst komplett rahmen- und hintergrundlos, damit sie sich über reine Typografie und Abstände klar von anklickbaren Kacheln unterscheiden.
   - **Interaktive Mini-Kacheln (`@mixin surface-tile-interactive($surface, $radius)`)**: Das interaktive Gegenstück zu `surface-sunken-box` für anklickbare Sub-Kacheln innerhalb von Cards (Standard `$surface: var(--color-surface-sunken)` für Wetter-Tage in `DashboardWeatherDayItem.vue`, `$surface: var(--color-surface)` für luftige Kalender-Grids in `CalendarWeek.vue`). Beide teilen denselben verschachtelten Squircle-Radius (`--radius-sm-squircle` + `corner-shape: squircle`) und bleiben im Ruhezustand bewusst **flach ohne Dauer-Schatten oder 3D-Verlauf** (vermeidet einen unruhigen „Tastatur-/Taschenrechner“-Effekt in dichten Grids). Erst bei Hover/Active erwacht die fokussierte Kachel mit dezenter Anhebung (`--shadow-xs`), Primär-Rahmenakzent und haptischem Einfedern; vergangene/inaktive Varianten (`past`, `other-month`) treten mit gestricheltem Rahmen zurück.
   - **Einheitliche Zeilenhöhen in vertikalen Listen (`@mixin uniform-height-list($gap)`)**: CSS-Grid-Layout (`grid-template-columns: minmax(0, 1fr); grid-auto-rows: 1fr; align-content: start;`), bei dem alle Listeneinträge automatisch exakt die Höhe des höchsten Eintrags annehmen (ohne feste Pixel-Werte) und Höhen-Sprünge durch optionale Action-Buttons oder Sublines vermieden werden.
   - Alle Mixins sind über `_breakpoints.scss` in jeder `<style lang="scss" scoped>`-Komponente automatisch verfügbar.

## Animationen

- **Alle Laufzeit-Style-Änderungen müssen animiert sein (Grundregel)**:
  Jede optische Zustandsänderung zur Laufzeit – egal ob durch direkte Nutzerinteraktion (Hover, Fokus, Klick, Texteingabe, Drag/Resize) oder durch System-/Daten-Änderungen (Daten geladen, Validierungs-/Modified-Zustand, Asynchron-Status) – muss über weiche CSS-Transitions oder Keyframes animiert werden und darf niemals abrupt umspringen. Für Steuerelemente bündelt `--transition-control` alle relevanten Properties (`box-shadow`, `border-color`, `background-color`, `transform`, `translate` sowie Farbverläufe via `@property --control-grad-top` und `--control-grad-bottom`).

Zentrale Motion-Tokens in `frontend/src/style.css` (`:root`) – neue Übergänge immer über diese Tokens
und Primitives aufbauen, keine neuen Magic-Number-Timings oder `max-height`-Transitions erfinden:

| Token                                             | Wert                                | Einsatz                                                                    |
| ------------------------------------------------- | ----------------------------------- | -------------------------------------------------------------------------- |
| `--duration-instant`                              | `0.1s`                              | Reduced-Motion-Fade-Fallback                                               |
| `--duration-fast`                                 | `0.16s`                             | Mikro-Interaktionen (Hover, Focus, Press)                                  |
| `--duration-base`                                 | `0.34s`                             | Standard-Einblenden (`fade`, `dropdown-unfold`, `modal-fade`, Listen-Fade) |
| `--duration-exit`                                 | `0.28s`                             | Reaktionsschnelles Ausblenden (`dropdown-fold*`, `modal-fade`-Leave)       |
| `--duration-list`                                 | `0.38s`                             | Listen-Transform & Container-Höhen-Transition (`AnimatedList`)             |
| `--duration-slow`                                 | `0.42s`                             | Größere Bewegungen (Drawers, Sheets)                                       |
| `--duration-accordion-open` / `-close`            | `0.36s` / `0.28s`                   | Akkordeons & Collapsibles (`Accordion`, `CollapseTransition`)              |
| `--ease-standard` / `--ease-in` / `--ease-in-out` | `ease` / `ease-in` / `ease-in-out`  | Standard-CSS-Transitions                                                   |
| `--ease-out`                                      | `cubic-bezier(0.22, 1, 0.36, 1)`    | Listen-Bewegung, Container-Höhe                                            |
| `--ease-out-expo`                                 | `cubic-bezier(0.16, 1, 0.3, 1)`     | Dropdown-/Popover-/Dialog-Einblenden, Drawer, Akkordeons, Glass, Stagger   |
| `--ease-exit`                                     | `cubic-bezier(0.32, 0.16, 0.22, 1)` | Reaktionsschnelles Aus- & Einklappen (sofortiger Start, weicher Auslauf)   |
| `--ease-sheet`                                    | `cubic-bezier(0.32, 0.72, 0, 1)`    | Drag-Snap (`Drawer`, Bottom-Sheet)                                         |
| `--ease-caret`                                    | `cubic-bezier(0.34, 1.4, 0.64, 1)`  | Caret-/Chevron-Drehung                                                     |
| `--transition-fast` / `--transition-base`         | `0.16s ease` / `0.34s ease`         | Schnelle & mittlere Standard-Transitions                                   |
| `--transition-list` / `--transition-list-height`  | Listen-Item & Container-Höhe        | `AnimatedList` & globale `.list-*`-Klassen                                 |
| `--transition-fade`                               | Opazität + leichtes Scale           | Globale `.fade-*`-Transition                                               |
| `--transition-accordion-open` / `-close`          | `grid-template-rows` + Opazität     | `Accordion` & `CollapsibleFieldset`                                        |

### Welche Primitive für welche Animation?

| Anwendungsfall                               | Verbindliche Primitive / Klasse                                                           | Hinweise                                                                                                  |
| -------------------------------------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Dynamische Listen (Filter, Sort, Add/Remove) | `<AnimatedList>` (`components/primitives/AnimatedList.vue`)                               | Pinnt ausblendende Items + animiert Container-Höhe weich mit (kein rohes `<TransitionGroup name="list">`) |
| Auf-/Zuklappen eines bestehenden Containers  | `<Accordion :expanded="...">` oder `<CollapsibleFieldset>`                                | Nutzt `grid-template-rows: 0fr → 1fr` + `inert` im geschlossenen Zustand                                  |
| Ein-/Ausklappen mit `v-if` / `v-show`        | `<CollapseTransition>` (`components/primitives/CollapseTransition.vue`)                   | Animiert `height: 0 ↔ scrollHeight` + optional Opazität (kein `transition: max-height`)                   |
| Dropdowns & Popover-Menüs                    | `<PickerMenu :open="...">` oder `<Transition name="dropdown-unfold">` / `-up` / `-center` | Organisches Auffalten per `scaleY` und reaktionsschnelles Rückfalten (nie hartes `v-if` auf Menü)         |
| Einfaches Ein-/Ausblenden ohne Höhenänderung | `<Transition name="fade">`                                                                | Nutzt `--transition-fade`                                                                                 |
| Dialoge & Schubladen                         | `<Modal>` / `<Drawer>`                                                                    | Einheitliches Overlay-/Sheet-Verhalten mit Expo-Einblenden und reaktionsschnellem `--ease-exit`           |

- **Mikro-Interaktionen** (Hover/Focus/Press an Buttons, Links, Chips): `var(--transition-fast)` (`0.16s ease`), meist auf `background`/`color`/`border-color`/`transform` (siehe `style.css`s `button`-Grundregel).
- **Ein-/Ausblenden & Listen-Umsortieren**: `<AnimatedList>` für Listen (Ein-/Ausblenden + sanftes Gleiten + weiche Container-Höhe, inkl. `translateY(-6px) scale(0.98)` beim Ein-/Ausblenden) und `<Transition name="fade">` für einfaches Ein-/Ausblenden ohne Liste. Die zentrale `modal-fade`-Transition in `frontend/src/style.css` (für `Modal.vue` und `LandingLegalModal.vue`) nutzt `--duration-base` + `--ease-out-expo` beim Öffnen und `--duration-exit` + `--ease-exit` beim Schließen (`scale(0.93) translateY(12px)` an `.modal` bzw. `.landing-legal-dialog`).
- **Dropdowns & Popovers (Auffalten per `scaleY`, reaktionsschnell zurück beim Schließen)**: `var(--duration-base) var(--ease-out-expo)` beim Öffnen (`dropdown-unfold*`), `var(--duration-exit) var(--ease-exit)` beim Schließen über explizite `dropdown-fold*`-Keyframes (`pointer-events: none` während Leave). Zentral in `frontend/src/style.css` als `.dropdown-unfold`, `.dropdown-unfold-up` bzw. `.dropdown-unfold-center` (für horizontal zentriert ausgerichtete Menüs wie `TripSwitcher.vue`) hinterlegt – auch `PickerMenu.vue` (mit `:open`- und `origin`-Prop) nutzt exakt diese zentralen Keyframes samt interner `<Transition>`-Wrapper für Menü und Backdrop statt eigener Kopien. Startet gestaucht und leicht angehoben (`scaleY(0.68) scaleX(0.94) translateY(-6px)` bzw. invertiert für Menüs, die nach oben aufgehen) bei `opacity: 0` und faltet sich sanft aus dem Anker-Ursprung (`transform-origin`) auf und reaktionsschnell wieder zurück.
- **Größere Bewegungen** (Drawer/Schublade rein-/rausfahren): `var(--duration-slow)` (`0.42s`) mit `--ease-out-expo` – etwas länger als die anderen Stufen, weil die zurückgelegte Strecke selbst größer ist.

Durchgehend `ease`/`ease-in-out` bzw. saubere Bezier-Kurven (`cubic-bezier(0.16, 1, 0.3, 1)`), nie eine
"bouncy"/Spring-artige Easing-Funktion – passt zum insgesamt eher zurückhaltenden, nativen App-Gefühl
statt auffälliger Spielereien (einzige Ausnahme: das Reisotor-Maskottchen `ReisotorRobot.vue`, bei dem
federnde Gesten via `--robot-ease-spring` gezielt den lebendigen Wall-E-Charakter erzeugen). Alle Übergänge
respektieren `@media (prefers-reduced-motion: reduce)`. Bei unendlichen Keyframe-Schleifen (`infinite`) wird
in Reduced-Motion-Blöcken zusätzlich `animation-iteration-count: 1 !important` gesetzt, um 100Hz-Strobe-Flickern
bei minimierter Dauer für Personen mit vestibulären Einschränkungen zuverlässig zu unterbinden.

**Landet ein Element durch eine Interaktion woanders als vorher, muss die Bewegung selbst animiert
sein** – nicht nur der Endzustand hübsch gestylt. Das schließt scheinbar "nur strukturelle" Wechsel
ein: eine aktive Hervorhebung, die zu einem anderen Tab/Nav-Item springt (siehe `NavBar.vue`s
`.nav-highlight`, `SegmentedToggle.vue`s `.segmented-thumb`, `ListenView.vue`s `.tab-underline` –
alle drei gleiten per `transform`/`width`, keins schaltet hart um), ein Panel, das sich öffnet und
dabei Inhalt zur Seite schiebt (`width`/`transform` in der oben genannten "größere Bewegungen"-Stufe),
oder ein neu einsortiertes Listen-Element (`<TransitionGroup name="list">`, siehe oben). Bei jedem
neuen UI-Zustand, der eine Position/Größe/Sichtbarkeit ändert: prüfen, ob der Wechsel gerade hart
umschaltet, und wenn ja, eine der drei Bewegungsgrößen-Stufen oben dafür verwenden statt es beim
ungeprüften Sprung zu belassen.

### Zieh-Interaktionen (Drag-to-Position): butterweich statt hakelig

Gilt für jeden per Maus/Touch frei ziehbaren Anfasser mit anschließendem Einrasten (Bottom-Sheet-
Griffe, Breiten-/Größen-Anfasser, künftige Slider mit festen Stufen) – nicht nur für die aktuell zwei
Umsetzungen (`ExcursionsView.vue`s Spots-Sheet-Anfasser `.sheet-handle`, `Drawer.vue`s
Breiten-Anfasser `.resize-handle`). Ohne die drei Punkte unten fühlt sich eine Zieh-Interaktion
selbst mit korrekter Logik "hakelig"/"störrisch" statt nativ-smooth an – das war konkret der Auslöser
für diesen Abschnitt (Nutzer-Vergleichsvideo gegen Google Maps' Bottom-Sheet).

1. **Während des aktiven Ziehens keine CSS-Transition auf der gezogenen Eigenschaft.** Eine an sich
   sinnvolle Einrast-Transition (siehe Punkt 3) darf nicht auch während des Ziehens selbst aktiv
   sein, sonst hinkt das Element dem Zeiger mit der vollen Transition-Dauer hinterher, statt 1:1 zu
   folgen. Dafür während des Drags eine eigene Zustands-Klasse setzen, die die Transition abschaltet
   (`.spots-col.dragging { transition: none; }` bzw. `.drawer.resizing .drawer-panel { transition:
none; }`) – **und diese Klasse tatsächlich ans Root-/animierte Element binden**; ein reiner
   `resizing`/`dragging`-Ref im Script ohne `:class`-Bindung wirkt nicht (genau dieser Lapsus war der
   kollaterale Bug in `Drawer.vue`, den dieser Abschnitt jetzt festhält).
2. **Pro Zeigerbewegung direkt aufs DOM-Element schreiben statt über eine reaktive `:style`-Bindung.**
   Ein `ref<HTMLElement>` + `el.style.<prop> = …` im `pointermove`-Handler spart einen kompletten
   Vue-Render-Tick pro Event – bei hochfrequenten Events (Touch kann deutlich mehr als 60 Events/s
   liefern) macht das den Unterschied zwischen "folgt spürbar verzögert" und "folgt exakt". Siehe
   `applySheetHeight()`/`clearSheetHeightOverride()` in `ExcursionsView.vue` als Vorlage: der Ref hält
   während des Ziehens die Werte selbst, erst beim Loslassen übernimmt wieder die normale
   Klassen-/State-getriebene Bindung (inkl. der jetzt wieder aktiven Transition aus Punkt 3).
3. **Beim Loslassen bei mehreren festen Zielzuständen (nicht bei einem stufenlosen Anfasser wie
   `Drawer.vue`s Breite) nicht nur nach der End-Position entscheiden, sondern auch nach der
   Zieh-Geschwindigkeit ("Flick").** Ein kurzer, schneller Wisch legt kaum Distanz zurück und landet
   bei reiner Positions-Logik fast immer wieder beim Ausgangszustand ("poppt zurück") – bei einem
   knackigen Flick soll stattdessen trotzdem ein Zustand weitergeschaltet werden, unabhängig von der
   Distanz (wie bei Google Maps). Referenz-Implementierung: `dragFlickVelocity()` +
   `resolveSheetTargetState()` in `ExcursionsView.vue` (rollierendes Zeitfenster der letzten
   Zieh-Positionen, Geschwindigkeits-Schwellwert vor Distanz-Fallback).
4. **Eine eigene, weichere Kurve für die Einrast-Transition selbst**: `cubic-bezier(0.32, 0.72, 0, 1)`
   (iOS-artige Sheet-Kurve) statt des app-weiten `ease`/`ease-in-out` aus dem Abschnitt "Animationen"
   oben – bewusste Ausnahme, nur für das Einrasten nach einem Zieh-Loslassen, nicht für die drei dort
   beschriebenen Standard-Stufen. `ease` wirkt hier spürbar mechanischer als bei einem einfachen
   Ein-/Ausblenden, weil die Nutzer:in unmittelbar zuvor selbst mit dem Element interagiert hat.

**Stolperfalle**: `transform: translateY()` statt `height` für eine gezogene Höhen-Positionierung
wäre die naheliegende GPU-Compositing-Optimierung – bei `.spots-col` (überlagert/grenzt an die
Leaflet-Karte) verursachte das aber ein nicht sauber eingrenzbares Race mit `TripMap.vue`s
`ResizeObserver`/`invalidateSize()` (Karte sprang nach Fokus-Klick auf einen Spot oft an eine falsche
Position). `height` bleibt deshalb für diese Höhen-Animation bewusst die sicherere Wahl. Betrifft nur
`translateY()` für Höhe – `scaleX()` für den Breiten-Skalierungseffekt läuft an `.spots-col` bereits
produktiv, ohne dass das Race auftrat.

**Zweiter, deterministischer Grund gegen `transform` auf Elementen mit `position: fixed`-
Nachfahren**: jedes `transform` außer `none` macht das Element zum Containing Block für alle
`position: fixed`-Nachfahren (CSS-Spezifikation). `.spots-col` enthielt `.picker-backdrop`
(Kategorie-/Status-/Info-Dropdowns, `ExcursionsView.vue`), das bewusst `position: fixed; inset: 0;`
nutzt, um den gesamten Viewport abzudunkeln – ein `transform` auf `.spots-col` hätte das Backdrop auf
die Sheet-Fläche eingeschränkt. Lösung, inzwischen umgesetzt: Picker-Backdrop/-Menu-Paare per
`<Teleport to="body">` herausgelöst, Position beim Öffnen per `getBoundingClientRect()` +
`position: fixed` berechnet (`computeMenuStyle()` in `ExcursionsView.vue`) statt `position: absolute`
relativ zum Button – gleiches Muster wie `MapsAppPicker.vue`s Menü (dort: `Modal.vue`s
`overflow-y: auto` als Auslöser). Bei künftigem `transform` an einem Element mit `position: fixed`-
Nachfahren: dasselbe Teleport-Muster verwenden, nicht neu erfinden.

## Weiches Material (taktile Pillen)

Für Segmented-Controls (`SegmentedToggle.vue`) und ähnliche Umschalter, die wie ein greifbares,
leicht gepolstertes physisches Objekt wirken sollen, gibt es zusätzlich zu `--shadow-sm`/`-md` ein
eigenes Token-Paar:

- `--shadow-inset`: eine leicht eingelassene Rinne für die Track-Fläche (der Bereich, in dem der
  Thumb gleitet) – simuliert per `inset`-Schatten, dass die Fläche selbst zurückversetzt statt nur
  eine zweite flache Ebene ist.
- `--shadow-pill-raised`: eine sanfte Abhebung für den gleitenden Thumb selbst – ein weicher, diffuser
  (zweistufiger) Drop-Shadow, sonst nichts.

**Bewusst KEIN Glanzrand/Highlight-Inset** (z. B. `inset 0 1px 0 rgba(255,255,255,…)`) und **kein**
zusätzlicher Gewichts-Schatten obendrauf – eine frühere Version hatte beides kombiniert und wirkte
dadurch eher wie ein glänzender 2000er-Web-Button bzw. Neumorphismus als modern/dezent. Die Faustregel
für "weich, aber aktuell" statt "retro": **ein** ruhiger, mehrstufiger Drop-Shadow pro Ebene (Träger

- mehr Blur/weniger Deckkraft in der zweiten Stufe für einen weichen statt harten Rand) plus reichlich
  Rundung (siehe unten) – keine Lichtkanten, keine gestapelten Inset-Schatten, kein
  Hell/Dunkel-Kontrast, der wie eine physische Fase/Kante aussehen soll. Bei jeder künftigen Anpassung
  dieser Tokens diese Faustregel zuerst gegenprüfen, bevor eine weitere Schatten-Ebene ergänzt wird.

Beide wie `--shadow-sm`/`-md` je einmal hell (`:root`) und einmal dunkel (beide Dark-Mode-Blöcke)
definiert – nie eine eigene `rgba()`/`box-shadow`-Kombination lokal in einer Komponente bauen, und nie
mehr als diese eine zentrale Stelle pro Token anfassen müssen, um den Look global zu verändern.
Zusätzlich sorgt `--texture-grain` (ein per SVG-`feTurbulence` erzeugtes, extrem dezentes
Rausch-Muster als `background-image` mit `background-blend-mode: overlay`) für einen angenehm
griffigen statt komplett flachen/plastikigen Flächen-Eindruck auf dem Track – theme-unabhängig
(keine eigene Dark-Mode-Variante nötig, der Blend-Mode passt sich automatisch an). Dieses
Rausch-Muster ist der einzige bewusst "physische" Rest des Materials und bleibt unverändert, auch wenn
die Schatten-Tiefe wie oben reduziert wird.

Diese Pillen sind bewusst immer **voll rund** (`border-radius: var(--radius-pill)`, kein Squircle) statt der
Container-Squircle-Regel – ein Segmented-Control ist konzeptionell näher an den anderen
"vollständig runden" Elementen (Pillen/Chips, siehe Abschnitt "Eckenrundung") als an einem Container.

Aktuell nur auf `SegmentedToggle.vue` angewendet. Eine App-weite Ausweitung dieses weicheren
Materials auf normale Buttons/Cards wäre eine größere Design-Entscheidung (siehe `AGENTS.md`,
Abschnitt "Konsistenz-Check bei Änderungen") und sollte erst nach Rücksprache erfolgen, nicht
automatisch bei der nächsten Gelegenheit an einem Button/einer Card mitgezogen werden.

## Typografie

- `--font-sans` (Fira Sans, selbst gehostet als Latin-Subset-WOFF2 – siehe Kommentar in `style.css`
  oben, funktioniert offline). Standard-App-Schrift für die Benutzeroberfläche.
- `--font-diary` (Tagebuch-Schriftart, konfigurierbar pro Nutzer:in über die Einstellungen).
  Standard ist **Architects Daughter** (`'Architects Daughter', cursive, sans-serif`).
  Unterstützte Optionen: _Architects Daughter_ (Standard), _Comic Neue_, _Balsamiq Sans_,
  _Short Stack_, _Patrick Hand_ sowie _Fira Sans (App-Schrift)_. Alle Schriften liegen als optimierte
  WOFF2-Dateien lokal unter `public/fonts/` (keine externen Google-Fonts-Requests zur Laufzeit).

### Schriftgrößen-Skala & CSS-Tokens

Die Schriftgrößen-Skala ist statisch (identisch auf Mobile & Desktop), beginnt bei `12px` (`--font-size-xs`) und verzichtet bewusst auf eine `2xs`-Stufe.

| Variable          | Wert              | Typischer Einsatz                                                                              |
| ----------------- | ----------------- | ---------------------------------------------------------------------------------------------- |
| `--font-size-xs`  | `0.75rem` (12px)  | Pre-Heading Kicker, Badges, Captions, Timestamps, Formular-Meta, kompakte Kalender-/Nav-Labels |
| `--font-size-sm`  | `0.875rem` (14px) | Sekundärtexte, `.hint`, kompakte Listen/Tabellen, `size="sm"` Controls, FormField-Labels       |
| `--font-size-md`  | `1rem` (16px)     | Standard-Fließtext (`body`, `p`), Standard-Inputs & Buttons (`size="md"`), `h4`                |
| `--font-size-lg`  | `1.125rem` (18px) | `h3` Gruppen-Titel, Card-Titel, Dialog-Titel                                                   |
| `--font-size-xl`  | `1.375rem` (22px) | `h2` Sektions-Überschriften                                                                    |
| `--font-size-2xl` | `1.75rem` (28px)  | `h1` Haupt-Seitentitel (700 Bold, `-0.01em` Tracking)                                          |

_Ausnahme:_ Rein dekorative Miniatur-Illustrationen (`< 0.6rem`, z. B. `Dashboard*Preview`, `PolaroidStack`, `ExcursionCoverStack`, `AttachmentThumbnails`) skalieren die Schriftgröße proportional zur Miniatur-Grafik und werden nicht auf `--font-size-xs` hochgezogen.

### Zeilenhöhen-Skala (`--line-height-*`)

Standard-Zeilenhöhe auf `body` ist `var(--line-height-normal)`.

| Variable                | Wert    | Typischer Einsatz                                                                                    |
| ----------------------- | ------- | ---------------------------------------------------------------------------------------------------- |
| `--line-height-none`    | `1`     | Einzeilige Badges, Icons, Zähler, kompakte Pillen                                                    |
| `--line-height-tight`   | `1.2`   | Überschriften (`h1`–`h3`), Kennzahlen, einzeilige Controls                                           |
| `--line-height-snug`    | `1.35`  | Kompakte mehrzeilige UI-Texte (`h4`, Card-Titel/Subtitles, Listeneinträge, Alerts, Popovers, Toasts) |
| `--line-height-normal`  | `1.5`   | Standard-Fließtext (`body`-Default, `p`, Formular-Hinweise, Modal-Beschreibungen)                    |
| `--line-height-relaxed` | `1.625` | Längerer Lesetext (Tagebuch-Einträge, Rich-Text-Notizen, Rechtliches)                                |

### Semantische Textbausteine

1. **Pre-Heading / Kicker (`.kicker`)**: Sehr kleines Ober-Label (`font-size: var(--font-size-xs)`, `font-weight: 700`, `text-transform: uppercase`, `letter-spacing: 0.04em`, `color: var(--color-text-muted)`).
2. **Haupt-Seitentitel (`h1`)**: `font-size: var(--font-size-2xl)`, `font-weight: 700`, `line-height: var(--line-height-tight)`, `letter-spacing: -0.01em`, `margin: 0 0 var(--space-3)`.
3. **Sektions-Überschrift (`h2`)**: `font-size: var(--font-size-xl)`, `font-weight: 600`, `line-height: var(--line-height-tight)`, `margin: 0 0 var(--space-2)`.
4. **Kompakter Gruppen-Titel (`h3`)**: `font-size: var(--font-size-lg)`, `font-weight: 600`, `line-height: var(--line-height-tight)`, `margin: 0 0 var(--space-1)`.
5. **Unterüberschrift / Subheading (`h4`)**: `font-size: var(--font-size-md)`, `font-weight: 600`, `line-height: var(--line-height-snug)`, `margin: var(--space-2) 0 var(--space-1)`.
6. **Fließtext / Absatz (`p`)**: Standard-Fließtext in gedämpfter Schriftfarbe (`var(--color-text-muted)`), `line-height: var(--line-height-normal)` (via `body`-Default), `margin: 0 0 var(--space-3)`.
7. **Erklärtext / Hinweise (`.hint` / `.muted`)**: Dezente Erklärungen vor Listen oder unter Eingabefeldern.
8. **Code & Monospace (`code`)**: Formatiertes Code-Element in `var(--color-bg)` mit 4px Radius.
9. **Button- & Badge-Labels**: Text in Buttons (`font-weight: 600`) und Badges (`font-weight: 600`, `font-size: var(--font-size-xs)`).

**Alle tatsächlich genutzten (Fettung × Schnitt)-Kombinationen brauchen einen echten `@font-face` -
nicht nur alle genutzten `font-weight`-Stufen (aktuell 400/500/600/700) normal, sondern dieselben
Stufen auch **kursiv**, sobald irgendwo `<em>`/`font-style: italic` mit diesem Gewicht zusammentrifft
(z. B. `RichTextEditor.vue`s Kursiv-Knopf `<em>K</em>` innerhalb eines `font-weight:600`-Buttons,
oder von Nutzer:innen im Editor kombiniertes Fett+Kursiv). Fehlt der passende Schnitt, rendert der
Browser einen "faux"/synthetischen Schnitt (schräg gestelltes Kursiv bzw. künstlich verdicktes Fett)
statt eines tatsächlich dafür gezeichneten Buchstabens – sieht in Fira Sans (mit klar unterschiedlich
gestalteten dezidierten Schnitten) sichtbar unrunder/inkonsistenter aus als der Rest der Schrift. Bei
einer neuen Stelle, die eine bisher ungenutzte Kombination einführt (neue `font-weight`-Stufe, neues
`italic`-Vorkommen an einer bereits genutzten Stufe): grep auf `font-weight:`/`italic` in
`frontend/src` gegen die in `style.css` vorhandenen `@font-face`-Blöcke prüfen, fehlenden Schnitt
nachziehen statt den Browser synthetisieren zu lassen.

## Breakpoints & Layout-Container

Zentrale Single Source of Truth für responsive Viewports und Container (Issue #575):

- **SCSS Mixins & Variablen:** `frontend/src/styles/_breakpoints.scss` (in allen Vue-Komponenten via Vite automatisch verfügbar, kein manueller Import nötig).
- **Touch-Target & Hitbox Mixins:** `frontend/src/styles/_touch.scss` (`@include touch-target($size: 44px)` / `@include bigger-touch-area` für Pseudo-Element-Hitboxen sowie `@include min-touch-target`), via `_breakpoints.scss` automatisch verfügbar.
- **3D- & Control-Mixins (Issue #729):** `frontend/src/styles/_controls.scss` (`@include control-field-inset`, `@include control-3d-progressive`, `@include control-3d-raised`), via `_breakpoints.scss` automatisch verfügbar.
- **TypeScript Tokens:** `frontend/src/tokens/breakpoints.ts` (`BREAKPOINTS`, `BREAKPOINTS_PX`, `MEDIA_QUERIES`) für `matchMedia`, ResizeObserver, Storybook und JS-Logik.
- **CSS Custom Properties:** `--breakpoint-*` auf `:root` in `frontend/src/style.css` zur Dokumentation und CSS-Referenzierung.

### Breakpoint-Hierarchie

| Name             | Wert     | Verwendung / Kontext                                                                        |
| ---------------- | -------- | ------------------------------------------------------------------------------------------- |
| `mobile-compact` | `360px`  | Ultra-schmale Mobilgeräte, kompakte Kartenkacheln, Done-Toggles in schmalen Spalten         |
| `mobile-sm`      | `420px`  | Schmale Container, Card-Header, Drawer-Kompaktmodus                                         |
| `mobile`         | `480px`  | Standard Mobil-Grenze: Karten vertikal, Formular-Aktionen untereinander, Modals/Sheets 100% |
| `tablet-sm`      | `600px`  | Breites Smartphone / kleines Tablet, Dialoge & Modals schalten auf schwebende Karten        |
| `tablet`         | `700px`  | Tablet & Kalenderwoche (schaltet auf volle 7-Tage-Wochenansicht um)                         |
| `desktop-sm`     | `800px`  | Frühere Desktop-Grenze, Formular-/Modal-Desktopbreite (`Modal.vue`, `RichTextEditor.vue`)   |
| `desktop-md`     | `900px`  | Breite Tabellen & Grids (Todo-, Pack- & Einkaufslisten schalten auf Spaltenraster um)       |
| `desktop`        | `1024px` | App-weite Haupt-Desktop-Grenze (Top-Header, feste Docked-Drawers in `Drawer.vue`/`App.vue`) |
| `page-max`       | `1400px` | Standard-Inhaltsbreite der Seite (`.page` / `--page-max-width`)                             |
| `wqhd`           | `2200px` | WQHD Ultra-Wide Skalierung (`.page` skaliert auf 1600px)                                    |
| `4k`             | `3200px` | 4K Ultra-Wide Skalierung (`.page` skaliert auf 1920px; in TS: `ultraWide`)                  |

### SCSS Mixins für Komponenten

In Vue-SFCs mit `<style lang="scss" scoped>` stehen folgende Mixins direkt zur Verfügung:

```scss
// Viewport (@media)
@include media-up('desktop') { ... }           // @media (min-width: 1024px)
@include media-down('mobile') { ... }          // @media (max-width: 480px)
@include media-between('tablet', 'desktop') { ... }

// Container Queries (@container)
@include container-down('app-main', 'mobile') { ... }  // benannter Container
@include container-down('mobile') { ... }              // anonymer Container
@include container-up('app-main', 'desktop-md') { ... }

// Bequeme Shortcuts für Reisotor-Hauptcontainer:
@include container-app-main-down('mobile') { ... }
@include container-app-main-up('desktop-md') { ... }
@include container-spots-col-down('mobile') { ... }
```

> [!IMPORTANT]
> **Keine willkürlichen Breakpoints erfinden:** Neue Layout-Umbrüche dürfen keine beliebigen Pixelwerte einführen. Immer aus den oben definierten Tokens wählen oder bestehende Mixins nutzen.

### Page Container-Breiten (`max-width`)

- **`.page` (`var(--page-max-width)`)**: Zentrales responsives Breiten-Token in `style.css` für alle App-Seiten (`max-width: var(--page-max-width); margin: 0 auto; padding: var(--space-4)`).
  - **1400px (Desktop Default)**: Füllt FullHD (1920px) bei geöffnetem Kalender-Drawer (~400px) ideal mit ausgewogenen ~56px Seitenrändern aus. Bei geschlossenem Drawer zentriert sich der Inhalt sauber unter der Top-NavBar.
  - **1600px (WQHD-Skalierung, `min-width: 2200px`)**: Bietet auf 1440p-Monitoren Platz für bis zu 6 Spalten.
  - **1920px (4K-Skalierung, `min-width: 3200px`)**: Bietet auf 2160p-Monitoren Platz für bis zu 8 Spalten.
  - **Typografischer Schutz**: Fließtext (z. B. Tagebucheinträge in `DiaryView.vue`) wird lokal per `max-width: 75ch` begrenzt, um optimale Lesbarkeit ohne überlange Zeilen zu wahren, während Karten, Bilder und Medien die volle Breite nutzen.
- **Full-Split Page Container (1600px)**: Maximale Breite für Karte + Spot-Listen Split-Screen (`ExcursionsView.vue`).
- **Dialog & Modal Container (480px / 900px)**: Standard-Modals (`max-width: 480px` in `Modal.vue`) & breite Formular-Modals (`900px`).

### Raster-Systeme (`.grid` vs. `.masonry`)

- **`.grid`**: Globales CSS-Grid-Grundgerüst in `style.css` (`display: grid; gap: var(--space-3);`) für gleichmäßige Kachel- und Raster-Ansichten. Spezifische Spaltenkonfigurationen (z. B. `grid-template-columns: repeat(auto-fit, minmax(240px, 1fr))` für Dashboard-Kacheln) setzt die jeweilige View über ihre Inhalts-Klasse (wie `.cards`).
- **`.masonry`**: Globales CSS Multi-Column-Grundgerüst in `style.css` (`column-gap: var(--space-3); break-inside: avoid;`) für Karten variabler Höhe (z. B. Notizen in `NotesView.vue`). Die responsive Spaltenbreite (`column-width: 280px`) steuert die View über ihre Inhalts-Klasse.

## Icons

Zwei umschaltbare Icon-Darstellungen statt ausschließlich Emoji: **Emoji** oder **Symbole**
(`@tabler/icons-vue`, MIT-Lizenz, Outline- oder gefüllte Variante) – einstellbar in den
Profil-Einstellungen (`components/IconStyleSettings.vue`, gespeichert per
`frontend/src/stores/iconStyle.ts`, Geräte-lokal wie `calendarSettings.ts`/`weatherProvider.ts`).
Seit Issue #74 gibt es **keinen globalen Fallback-Wert** mehr – jeder Bereich (`groups`/`variants`,
beide `Record<IconGroup, ...>`, localStorage `reisotor-icon-style-groups`/
`reisotor-icon-style-variants`) trägt immer einen konkreten Wert. Standard: überall Symbole/Outline,
außer bei Kategorien (Emoji). Beide Bibliotheken werden zur Build-Zeit
ins Bundle kompiliert (keine Icon-Font, kein CDN-Laden zur Laufzeit) und vom bestehenden
PWA-Service-Worker wie jeder andere App-Code precached – die ursprüngliche Offline-Begründung
("leichtgewichtig, kein zusätzlicher Font-Ladevorgang, funktioniert offline") bleibt für beide
Darstellungen gültig. Rendering läuft zentral über `components/AppIcon.vue` (nimmt ein `IconDef` aus
`utils/icon.ts`, löst je nach Einstellung zu Emoji-Text oder Tabler-Komponente auf; fehlt für ein Icon
die Tabler-Filled-Variante – nicht jedes Outline-Icon hat eine –, fällt automatisch auf Outline
zurück). Drei getrennte, in sich konsistente Icon-Systeme:

- **App-Bereiche** (Navigation, Dashboard-Kacheln, Schubladen-Tabs): zentrale Registry in
  `frontend/src/utils/sectionIcons.ts` (`SECTION_ICONS` fürs Emoji, `SECTION_ICON_DEFS` fürs
  `IconDef`-Pendant). Ein Bereich hat _ein_ Icon, das überall identisch verwendet wird – nie ein Icon
  lokal in einer Komponente neu hartkodieren, sondern aus dieser Registry importieren. Neuer
  App-Bereich → hier (beide Maps) ergänzen, nicht ad hoc irgendwo inline.
- **Kategorien innerhalb eines Bereichs** (Kalender-Kategorien, Spot-Kategorien, Transportmittel,
  Wetter): eigene, getrennte Registries (`scheduleCategory.ts`, `spotCategory.ts`,
  `travelTypeIcon.ts`, `weather.ts`) – bewusst kein gemeinsames System mit `sectionIcons.ts`, da
  Kategorien pro Bereich unterschiedliche Bedeutung haben. Jede trägt neben dem Emoji-String
  zusätzlich ein `tabler: IconDef`-Feld – neues Konzept in einer dieser Registries → immer beide
  Felder ergänzen, nicht nur das Emoji.
- **Aktionen/Status** (Buttons, Toggle-Beschriftungen, Status-Badges – z. B. Bearbeiten/Löschen/
  Schließen, Privat/Geteilt, Erledigt/Nicht erledigt): `frontend/src/utils/actionIcons.ts`s
  `ACTION_ICONS` (analog zu `FORM_FIELD_ICONS` für Formularfeld-Label, siehe eigener Abschnitt unten).
  Ein Konzept-Icon pro Aktion, auch wenn mehrere App-Bereiche zufällig dieselbe Tabler-Komponente
  nutzen (z. B. `vacation` hier und `spotCategory.ts`s "Strand" – bewusst getrennt gehalten, ein
  Button-Aktion-Konzept und eine Spot-Kategorie sind unterschiedliche Dinge). Neues wiederkehrendes
  Aktions-/Status-Icon → hier ergänzen statt lokal in der Komponente ein eigenes `IconDef` zu bauen
  (Einzelfälle ohne Wiederverwendungspotenzial dürfen weiterhin lokal bleiben, siehe
  `LocationPicker.vue`s `OWN_LOCATION_ICON`).

**Icon-Stil pro Bereich einzeln einstellbar, Gefüllt-Variante als Aktiv-Status**: `AppIcon.vue`s Pflicht-Prop `group`
(`IconGroup` aus `stores/iconStyle.ts`: `navigation`, `categories`, `weather`, `formFields`,
`actions`) ordnet jede Aufrufstelle einem groben Bereich zu. Konfigurierbar sind davon
nur `navigation`, `categories` und `weather` (`ICON_GROUP_OPTIONS`/`ConfigurableIconGroup`)
– `formFields` und `actions` (Formularfelder, Buttons/Aktionen, Status-Labels) liefern bei
`iconStyle.styleForGroup(group)` immer `'icons'` und
tauchen in der Bereichstabelle nicht mehr auf: Emoji sah bei diesen Interaktionselementen sichtbar
schlecht aus, deshalb dort erzwungenes SVG statt einer Einstellung. Nie direkt den rohen State in
einer Komponente lesen, wenn ein `AppIcon` gerendert wird, sonst umgeht das die Bereichs-Erzwingung/
-Einstellung. Die Gefüllt-Variante (`IconDef.filled`) ist bewusst keine globale/bereichsweise
Benutzereinstellung mehr, sondern wird app-weit konsistent als **Aktiv-Status** genutzt (z. B.
aktiver Nav-Punkt in der Hauptnavigation, aktiver Tab in der `TabBar`, ausgeklappte Kommentare,
aktive Segmented-Control-Optionen, aktive Filter- und Toggle-Buttons via `:active`).
Die Bereichstabelle in `IconStyleSettings.vue` ist der zentrale, immer sichtbare Teil
der Karte (kein Einklappen mehr) – oben ein "Für alle Bereiche umstellen"-Bulk-Toggle (reiner Setter,
kein eigener Zustand, betrifft nur die drei konfigurierbaren Bereiche), darunter je
`ICON_GROUP_OPTIONS`-Eintrag eine Emoji/Symbole-`SegmentedToggle.vue`-Zeile. Alle Toggle-Arten zeigen
ein Beispiel-Icon je Option (`SegmentedToggle.vue`s optionale `icon`/`iconGroup`/`forceStyle`-Felder
je Option), auf schmalen Karten (`@container`) bleibt nur noch das Icon, das Wort-Label wird ausgeblendet.

**Farbcodierung wiederverwendet, nicht neu erfunden**: `AppIcon.vue`s optionale `color`-Prop
(Default `currentColor`) überschreibt die Icon-Farbe gezielt an einer Aufrufstelle. Für Symbol-Icons
im Dashboard-Widget-Kontext wird dafür **immer** dieselbe Akzentfarbe genutzt, die die Dashboard-
Kachel selbst schon für dieses Widget hat (`frontend/src/utils/widgetColors.ts`s `WIDGET_COLORS`,
ursprünglich aus `DashboardView.vue` extrahiert) – kein zweites, eigenes Farbschema fürs Icon
daneben. `NAV_LINK_COLORS` in derselben Datei überträgt dieselbe Farbzuordnung 1:1 auf die
NavBar-Icons, aktiv per `iconStyle.navColored` (`usePersistedRef`, localStorage
`reisotor-icon-nav-colored`, **Default `true`** seit Issue #74). Farbig/Monochrom-Umschalter dafür in
`IconStyleSettings.vue` (unter Navigation). Ein neues Widget/ein neuer Nav-Punkt
mit eigenem Farbakzent → in `WIDGET_COLORS` (und ggf. `NAV_LINK_COLORS`) ergänzen, nicht lokal eine
Hex-Farbe in der Komponente hartkodieren.

**Wetter als eigener, farbcodierter Icon-Bereich**: `utils/weather.ts`s `WEATHER_CODE_META` trägt
neben `tabler` zusätzlich `color` (einteilige Codes wie Sonne/Wolke) bzw. `parts` (zweiteilige Codes
wie Regen/Schneefall/Gewitter: Basis-Icon Wolke + Akzent-Icon Tropfen/Flocke/Blitz, je mit eigener
Farbe). `components/WeatherIcon.vue` ist die zentrale Render-Stelle (ersetzt direkte
`weatherCodeMeta().tabler`-Aufrufe), stapelt bei aktivierter Einfärbung (`iconStyle.colorizeWeather`,
Default an) die zwei Teil-Icons statt das kombinierte Tabler-Icon pauschal einzufärben – Regentropfen/
Blitz-Akzente sind dabei zusätzlich `forceFilled` (immer gefüllt statt Outline, sonst überlagern sich
zwei Outline-Umrisse unschön).

Kartenmarker (`utils/mapRoute.ts`, genutzt von `TripMap.vue`/`LocationPicker.vue`/
`ExcursionMiniMap.vue`) akzeptieren sowohl ein `IconDef` (Kategorie-/Ortsmarker, respektieren die
Einstellung – rohe Tabler-SVGs dafür kuratiert in `utils/tablerMarkerSvg.ts`, `?raw`-Importe aus dem
vanilla `@tabler/icons`-Paket) als auch einen rohen Emoji-String – Letzteres bewusst nur für das
Nutzer-Avatar (`auth.user.avatar`, `users.avatar`-Spalte): frei aus einem ~180-Emoji-Picker
gewähltes, gespeichertes Identitätsdatum ohne sinnvolles festes Tabler-Äquivalent, bleibt daher
**immer** Emoji, unabhängig von der Einstellung. Dieselbe Ausnahme gilt für jeden Avatar-Fallback
(z. B. `❓` für unbekannte Autor:innen, `🤝` als Platzhalter-"Avatar" für gemeinsame Budget-Töpfe/
Packlisten-Abschnitte ohne festen Besitzer) sowie für native `<select><option>`-Inhalte (können keine
Vue-Komponente rendern, brauchen also weiterhin einen rohen Emoji-String) und für rein dekorative,
einmalige Fließtext-Ausschmückung ohne wiederverwendetes Konzept (z. B. `SecurityCheckView.vue`s
Easter-Egg-Ladehinweise, `DashboardView.vue`s Abreise-Countdown-Sätze).

- **Sichtbarkeits-Kennzeichnung (privat vs. geteilt)**: 🔒 für "nur für eine Person sichtbar", 🤝
  für "für alle Mitreisenden sichtbar" (z. B. Budget-Töpfe, `BudgetPotCard.vue`). Kein eigenes
  drittes System, sondern ein einfaches, wiederverwendbares Paar – bei jedem neuen "privat vs.
  geteilt"-Konzept dieselben zwei Emoji verwenden statt neue zu erfinden. Als `IconDef`-Pendant
  `ACTION_ICONS.private`/`ACTION_ICONS.shared`.

**Jedes neue Icon braucht ein `IconDef`, nie einen rohen Emoji-String direkt im Template.** Auch für
Icons ohne passende der obigen Registries (z. B. Werkzeug-/Aktions-Icons wie `TripMap.vue`s
Kartensteuerung, siehe `utils/mapToolIcons.ts`) gilt dasselbe Muster wie bei
`formFieldIcons.ts`/den Kategorie-Registries: `{ id, emoji, outline, filled? }` statt `{{ '🔍' }}` im
Template, gerendert über `<AppIcon :icon="…" />`. Zwei Gründe, beide nicht verhandelbar:

1. Nur so greift die Emoji/Symbole-Einstellung (`stores/iconStyle.ts`) überhaupt – ein hartkodiertes
   Emoji-Zeichen bleibt für Nutzer:innen mit aktivierten Tabler-Symbolen stur Emoji, ein sichtbarer
   Stilbruch mitten im sonst umgeschalteten Rest der App.
2. Ein separates, aktuell in einer anderen Session laufendes Feature (Icon-Gruppen-Konfiguration –
   welche Icon-Kategorien/-Gruppen wo konfigurierbar sind) baut auf genau dieser Struktur auf: ein
   Icon, das nur als roher Emoji-String existiert, kann von dieser Konfiguration nicht erfasst
   werden. Jedes neue Icon muss deshalb zusätzlich einer sinnvollen Gruppe zugeordnet sein – entweder
   einer bestehenden Registry (passendes Konzept, siehe oben) oder einer neuen, thematisch klar
   benannten Registry-Datei nach demselben Muster (nicht lose Einzel-`IconDef`s verstreut in
   Komponenten). `outline` ist Pflicht, `filled` optional (nicht jedes Tabler-Icon hat ein Filled-
   Pendant) – `resolveIconComponent()`/`AppIcon.vue` fallen dann automatisch auf `outline` zurück.
   Einzige Ausnahme weiterhin das Nutzer-Avatar (siehe "Kartenmarker" oben): ein frei gewähltes
   Emoji ohne festes Tabler-Äquivalent bleibt bewusst immer Emoji, roh, ohne `IconDef`.

## Tab-Navigation (`TabBar.vue`)

Für seiteninterne Register-Navigation (z. B. `SettingsView.vue`, `ListenView.vue`) wird zentral
`components/TabBar.vue` verwendet statt einer lokalen Neuimplementierung (#144):

1. **Gleitende Unterstreichung (`.tab-underline`)**: Die Position und Breite der aktiven
   Unterstreichung werden per JS gemessen (`offsetLeft`, `offsetWidth`) und mit `0.2s ease` sanft
   animiert. Verhindert ruckartige Farbumschaltungen und passt sich dynamisch an unterschiedlich
   breite Tab-Labels an.
2. **Klick-Pfeile statt nativer Scrollbalken (`.tab-bar-arrow`)**: Wenn mehr Tabs vorhanden sind, als
   die Viewport-Breite fassen kann (z. B. 6 Tabs auf Mobile in den Einstellungen), scrollt die Leiste
   horizontal ohne störenden sichtbaren Scrollbalken (`scrollbar-width: none`). Zwei Klick-Pfeile
   blenden sich automatisch per Gradient (`var(--color-bg)`) am linken/rechten Rand ein, sobald in
   die jeweilige Richtung noch Tabs verborgen sind (#144).
3. **Barrierefreiheit & State**: Vollständige ARIA-Semantik (`role="tablist"`, `role="tab"`,
   `aria-selected`). Unterstützt optionale `unseen`-Badges (roter Punkt) für Änderungen seit dem
   letzten Besuch via `liveSync.ts`.

## Formularfelder und Design System Primitives

Reisotor etabliert saubere Design-System-Primitives (`frontend/src/components/primitives/`, Issue #239)
für elementare UI-Bausteine. Formularelemente werden **nicht** über globale Tag-Styles in `style.css` mit
Reisotor-Design (Rahmen, Schatten, Squircle-Formen) versehen, sondern ausschließlich über die Primitives, um
unerwünschte Vererbungen in Spezialfällen (z. B. ungerahmte Inputs in `QuickAddRow.vue`) zu vermeiden:

- **`Button.vue`**: Zentrales Primitive für alle Schaltflächen (konsolidiert in Issue #810). Unterstützt **6 kanonische Varianten** (`primary`, `secondary`, `tonal`, `ghost`, `danger` + `secondary`-Flag, `overlay`), **4 Größen** (`xs` 30px, `sm` 36px, `md` 46px, `lg` 52px — `xs` und `sm` erweitern ihr Touch-Target auf Touch-Geräten automatisch per `@include touch-target($expand: true)` auf ≥ 44px) und **3 Formen** (`squircle` Standard, `circle`, `pill`).
  - **Ruhezustand & 2-Stufen-Hover-Physik:** Nur `primary` und solides `danger` sind dauerhaft leicht erhaben (CTA-Hierarchie). Körperhafte sekundäre Buttons & Trigger (`secondary`, `tonal`, `DropdownMenu`, `DoneToggle`, `CollapsibleFieldset`, `LinkedEntityButton`) sind im Ruhezustand **flach** (`box-shadow: none`) und erhalten den Progressive-3D-Lift (`-1px`, `--shadow-control-hover`) erst bei `@include can-hover` sowie haptisches Einfedern (`translateY(1px) scale(0.985)`) bei `:active` (via `@mixin control-physics-progressive`). Leise **`ghost`-Buttons** (`ghost`, `InfoPopover`, Card-/Listen-Edit, Close-`×`, Like/Comment, Blätter-Pfeile) nutzen dagegen einen **ruhigen, flachen Hover** (`--color-control-hover-bg`, ohne 3D-Verlauf/Schatten/Lift, `:active` nur `scale(0.96)`), damit auf dichten Flächen keine schweren 3D-Kästen aufploppen.
  - **Form-Regel:** `squircle` ist der Standard für alle regulären Buttons sowie alle funktionalen `ghost`- und Card-/Listen-IconButtons (Dialog-/Drawer-Header `×` & Maximieren, Listen-Edit/-Delete, `AssigneeMenu`, `PagerButton`, `DoneDatesPopover`-Jump). `circle` wird bei `ghost` ausschließlich dann genutzt, wenn die Geometrie des Inhalts oder Containers selbst kreisförmig/pillenförmig ist (`InfoPopover` `ⓘ`, Inline-Clear in Pill-Badges wie `LocationPolaroidCard`), sowie bei `overlay`-IconButtons über Fotos/Medien und Liquid-Glass-Spezialvarianten (`floating` Map-FABs, `glass` Header-Pills). `pill` **nur** für Status-/Entity-Chips (`DoneToggle`, `LinkedEntityButton`, `CollapsibleFieldset`), Bild-Overlay-Buttons mit Text (`overlay`) und Card-Disclosure-Pills.
  - **Nachschlage-Matrix (Anwendungsfall → Komponente & Props):**
    - Haupt-CTA (max. 1× pro Kontext) → `<Button variant="primary" />`
    - Sekundäraktion (z. B. Abbrechen) → `<Button variant="secondary" />`
    - Destruktiv (Dialog-Footer / Bestätigung) → `<Button variant="danger" secondary />` bzw. `<Button variant="danger" />`
    - Kontext-Aktion in Card/Modal (z. B. „Auf Karte“) → `<Button variant="tonal" size="sm" />`
    - Card-Edit / Toolbar / Like & Comment → `<IconButton variant="ghost" size="sm" />` bzw. `<Button variant="ghost" size="sm" />`
    - Listen-Zeile (ToDo, Einkauf, Packliste: Edit & Assignee) → `<IconButton variant="ghost" size="sm" />`
    - Foto-/Banner-Overlay (mit Text / nur Icon) → `<Button variant="overlay" shape="pill" size="sm" />` bzw. `<IconButton variant="overlay" shape="circle" size="sm" />`
    - Bewusste Spezial-Controls (nicht in `Button.vue` pressen): `TabBar`, `ExcursionCategoryNav`, `SegmentedToggle`, `Drawer`-Anfasser, `RichTextEditor`-Toolbar, Farbfelder/Icon-Grids.
  - **Disabled-Zustand** (`disabled` prop / `:disabled` Pseudo-Klasse): ausgegraut (`opacity: 0.5`), `cursor: not-allowed`, `pointer-events: none`, keine Schatten oder Transforms.
- **`IconButton.vue`**: Spezielles Primitive für reine Icon- und Emoji-Schaltflächen (Avatar-Auswahl, Verschiebe-Aktionen, Card-Edit, Close-/Toggle-Buttons). Default ist **`variant="ghost"`** (`squircle`), unterstützt `xs` (30px), `sm` (36px), `md` (46px) und `lg` (52px) mit automatischer Touch-Target-Expansion für `xs`/`sm`.
- **`ButtonGroup.vue` & Dialog-Footer (`.actions-row`)**: Standardisierte Aktionsleiste für Modals und
  Dialog-Formulare. Desktop: links destruktive/sekundäre Aktionen (`variant="danger" secondary` für Löschen),
  gefolgt von `.spacer`, und rechts das konsistente Aktionspaar `[Abbrechen]` (`variant="secondary" class="btn-cancel"`)
  und `[Speichern]` / `[Hinzufügen]` (`variant="primary"`). Mobile (`< 600px`): `[Abbrechen]` und `[Speichern]` teilen
  sich daumenfreundlich 50/50 die untere Zeile, während destruktive Aktionen (`[Löschen]`) als Sicherheitsabstand
  in einer eigenen oberen Halbzeile linksbündig platziert werden.
- **`Input.vue`**: Wiederverwendbares Primitive für einzeilige Eingabefelder (`text`, `number`,
  `date`, `time`, `datetime-local`, `email`, `url`, `search`, etc.). Behandelt standardmäßiges
  Squircle-Styling, initial schattenlos (`box-shadow: none`), `min-height: 44px`, Focus-Ringe,
  Disabled-State, `size` (`sm`, `md`, `lg`), `invalid`-Zustand (`aria-invalid`, rote Umrandung),
  Schlagschatten (`var(--shadow-sm)`) nur bei Hover/Active per sanfter Transition (auch bei Blur)
  sowie den Chromium-Höhenausgleich für Datums-/Zeitauswahlen.
- **`Select.vue`**: Formularfeld-Primitive für Einzelauswahl aus einer festen Optionsliste (`<select>`, `v-model`, nutzt auf iOS/Android den nativen OS-Picker). Kapselt Squircle-Styling, Höhenkonsistenz mit `Input.vue`
  (`min-height: 44px`), initial schattenlos (`box-shadow: none`) mit sanft animiertem Schlagschatten
  bei Hover/Active/Fokus, benutzerdefiniertes Pfeil-Icon (automatisch hell/dunkel je nach Theme), Fokus-Ringe,
  `size` (`sm`, `md`, `lg`) sowie `invalid`-Zustand. _(Zur Abgrenzung: Für Freitext mit Vorschlagsliste `Combobox.vue` verwenden; für Aktions-/Flyout-Menüs `DropdownMenu.vue`)._
- **`Textarea.vue`**: Mehrzeiliges Texteingabefeld-Primitive für längere Texte (z. B. Feedback). Kapselt Squircle-Styling,
  initial schattenlos mit animiertem Schlagschatten bei Hover/Active/Fokus, Fokus-Ringe, Resize-Verhalten (`vertical`)
  und Fehlerzustände.
- **`Checkbox.vue`**: Checkbox-Primitive für alle Abhake- und Auswahl-Interaktionen der App (ToDo, Packliste,
  Einkauf, Einstellungen etc.). Kapselt die Reisotor-Custom-Häkchen-Optik (`appearance: none`, SVG-Häkchen,
  Squircle-Eckenrundung) und unterstützt sowohl Booleans als auch Array-Bindungen (`v-model`) sowie `checked`-Props.
- **`CheckboxCard.vue`**: Taktiles Einstellungs- und Optionen-Primitive (`frontend/src/components/primitives/CheckboxCard.vue`)
  für Checkboxen mit Label und optionaler Beschreibung/Icon. Bietet eine großzügige, moderne Kachel-Fläche (`variant="card"`
  mit Squircle-Radius, Hover-Lift, zarter Akzent-Einfärbung im aktiven Zustand sowie zuverlässigen vertikalen Abständen,
  die Ankleben an Nachbarelemente verhindern) oder eine flache Zeile (`variant="row"` für kompakte Dialoge). Die gesamte
  Kachelfläche ist als `<label>` interaktiv anklickbar.
- **`Radio.vue`**: Radio-Primitive (`frontend/src/components/primitives/Radio.vue`) für Einzelauswahlen mit animiertem inneren Punkt, drei Größen (`sm`, `md`, `lg`), `v-model`/`checked`-Bindung und optionalem `visualOnly`-Modus für bereits interaktive Custom-Buttons.
- **`RadioCard.vue`**: Zugängliches Einzelauswahl-Kachel-Primitive (`frontend/src/components/primitives/RadioCard.vue`, Pendant zu `CheckboxCard.vue`). Kapselt `<Radio>` in einer `<label>`-Kachel mit Varianten (`card`, `muted`, `row`), optionaler Squircle-Icon-Box, `#badge`/`#extra`-Slots und wahlweiser Radio-Position (`left` oder `right`).
- **`ToggleSwitch.vue` & `ToggleSwitchCard.vue`**: Binärer An/Aus-Schalter (`frontend/src/components/primitives/ToggleSwitch.vue`, `role="switch"`) für direkte Inline-Umschalter (z. B. `TourDetailView.vue`) sowie die dazugehörige Formular-, Kachel- und Zeilen-Primitive (`frontend/src/components/primitives/ToggleSwitchCard.vue`, `variant="field" | "card" | "row"` mit optionalem monochromen Icon und Beschreibung) für Formulare innerhalb von `<FormField>` und Einstellungs-Kacheln. Abgrenzung: `ToggleSwitch` / `ToggleSwitchCard` ausschließlich für echte binäre An/Aus-Optionen verwenden; für zwei oder mehr gleichwertige, benannte Zustände (z. B. `Urlaubsregion` vs. `Heimat-Seite`) stattdessen `SegmentedToggle.vue` nutzen – in breiten Dialogen und Einstellungs-Karten bevorzugt als kompaktes 2-Spalten-Grid (`minmax(0, 1fr) auto`: links Label + optionales `InfoPopover`/Hinweis, rechts `SegmentedToggle`, mobil gestackt; siehe `IconStyleSettings.vue`, `SpotFormModal.vue` und `SegmentedToggle.stories.ts` → `FormRowWithInfo`).
- **`Card.vue`**: Basis-Fläche für Spots, Touren, Budget-Töpfe, Notizen und Fokus-Panels. Unterstützt
  `variant` (`default`, `muted` für hinterlegte Flächen, `flat` ohne Schatten, `elevated` mit verstärktem Schatten `var(--shadow-md)`,
  `tile` für Dashboard-Kacheln, `polaroid` für authentische Polaroid-Fotokarten mit breitem Rahmen, tiefem Schatten & Vintage-Haptik).
  **Polaroid-Stil & Drehung**: `.card--polaroid` (in `SpotCard.vue`) wird in der Ruheposition ganz leicht schräg rotiert platziert (`--card-rotate`, z. B. `-1.1°` bis `+0.95°` mit stabiler ID-Verteilung), um eine natürliche, fototisch-artige Anordnung zu erzeugen. Beim Aufklappen (`expanded`) richtet sich die Karte auf `0deg` gerade aus.
  **Optischer Hover-Lift ("Anheben")**: Anklickbare Karten (`interactive: true`, `expandable: true`, `ExcursionCard.vue` sowie `.card--polaroid` / `SpotCard.vue`) heben sich beim Hovern spürbar optisch an: sie schweben nach oben (`translateY(-4px)`), skalieren leicht an (`scale(1.015)` bzw. `scale(1.02)`), vertiefen ihren `box-shadow` (`var(--shadow-md)` bzw. tiefer Fotokontaktschatten) und erhöhen den `z-index`, um sich sauber über Nachbarkarten zu legen. Bei Polaroid-Karten entspannt sich zusätzlich der Drehwinkel leicht. Bei `:active` federn sie tastbar zurück (`scale(0.99)`). Im aufgeklappten Zustand (`expanded`) entfällt der Hover-Lift, um die Interaktion mit Innen-Elementen ruhig zu halten.
  **Zustände:** `condensed` ist ein **Zustand/Prop** (komprimiertes Padding & schmale Miniatur-Banner links),
  **Echtzeit- & Fokus-Hervorhebungen**:
  - **Echtzeit-Sync (`highlight` Prop / `.new-highlight`)**: umrandet von anderen Mitgliedern neu angelegte oder geänderte Elemente in Grün (`var(--color-success)`) mit einem samtweichen 2-stufigen Ambient Glow (`0 8px 24px -4px color-mix(in srgb, var(--color-success) 32%, transparent), 0 2px 8px -1px color-mix(in srgb, var(--color-success) 20%, transparent)`), geschmeidiger Eintritts-Puls-Animation (`cardNewHighlightPulse`), einem runden Sparkle-Badge (`.card-sparkle-badge` mit `ACTION_ICONS.sparkles` ✨ und subtilem `sparkleTwinkle`) oben rechts und einer eleganten Glanzanimation (`cardGlanceSweep` via `::before`), die sanft von links nach rechts über die Kartenoberfläche wischt.
  - **Karten- & Kalender-Fokus (`mapFocused` Prop / `.is-map-focused`)**: umrandet fokussierte Spots und Touren in Brand-Farbe (`var(--color-primary)`) mit 2-stufigem Ambient Glow und Eintritts-Puls-Animation (`cardMapFocusPulse`), synchron zum Fokus-Banner auf der Karte.
- **`Badge.vue` & Indikatoren**: `.badge` als leichtgewichtiger Chip für Zustände (`.badge--primary`,
  `.badge--success`, `.badge--danger`, `.badge--accent`), sowie 🔒 Privat (nur für 1 Person) vs. 🤝 Geteilt (für alle Mitreisenden).
- **`DropdownMenu.vue`**: Aktions-Menü / Flyout-Trigger-Container-Primitive. Kapselt `.dropdown`, `.dropdown__button` und `.dropdown__field` gemäß BEM-System mit Slot für Menüs (`PickerMenu.vue`). Dient als Auslöser für Aktions- und Flyout-Menüs (Export, Teilen, Werkzeuge, Filter), nicht für reine Formular-Dateneingaben.
- **`PickerMenu.vue` & `DropdownMenuItem.vue`**: Wiederverwendbare Popover-Menüs und Menü-Einträge für Filter-, Aktionen- und Options-Menüs mit Fokus-Management, Tastaturnavigation und Backdrop. Unterstützt Links (`href`), Aktions-Buttons und Checkbox-Mehrfachauswahl (`multiselect`).
- **`CheckableListItem.vue`**: Wiederverwendbare Primitive für abhakbare Listeneinträge (`ShoppingListView`, `TodoView`, `PackingItem`). Kapselt Zeilen-Layout, Trennlinien, Strikethrough-Text (`row__text--done`), Done-Transparenz (`row--done`), Kalender-Fokus in Brand-Farbe mit Ambient Glow (`row.is-focused`) sowie Echtzeit-Highlighting in Grün mit Ambient Glow (`row.new-highlight`), Sparkle-Badge (`.list-item-sparkle` ✨) und Glanzanimation (`rowGlanceSweep`).
- **`DetailRow.vue`**: Standardisierte, semantische Schlüssel-Wert-Zeile (`<div class="detail-row">` mit `<dt class="detail-row__label">` und `<dd class="detail-row__value">` zur Gruppierung in einer `<dl>`) für Detailansichten (`SpotDetails`, `DashboardWeatherCard`, `ScheduleDetailModal`, `TravelDetailDialog`). Das optionale `icon`-Prop (`FormFieldIconKey | IconDef`, `iconGroup`) rendert das Feld-Icon links vor dem Label im `<dt>` (analog zu `FormField.vue`), während der Wert inkl. Inline-Suffixen wie `<CopyButton>` im `<dd>` zusammenhängend umbricht.
- **`Divider.vue`**: Semantische horizontale Trennlinie (`<hr class="divider">`) im eingefrästen Reisotor-3D-Look (`@include divider-engraved('bottom')`: oben dunkle Rille `--color-divider-groove`, darunter feine 1px-Lichtkante `--color-divider-highlight`). Unterstützt optionales vertikales Spacing (`spacing="none" | "xs" | "sm" | "md" | "lg" | "xl"`, Default `'none'` für Flex-/Grid-Container mit `gap`). Für Sektions-Container, die keinen eigenen `<Divider />`-Knoten rendern, stattdessen `@include divider-engraved('top' | 'bottom')` nutzen — niemals flaches `border-top: 1px solid var(--color-border-divider)` ohne Lichtkante.
- **`EmptyState.vue`**: Einheitlicher Leerzustand mit Icon, Titel, Beschreibung und optionaler Aktions-Schaltfläche.
- **`Kicker.vue`**: Kleiner Eyebrow-/Kicker-Text (`.kicker`) oberhalb von Hauptüberschriften.
- **`UnseenDot.vue`**: Diskreter Indikator-Punkt (roter Punkt) für ungesehene bzw. geänderte Inhalte aus dem Echtzeit-Sync sowie anstehende System-Benachrichtigungen in der Benachrichtigungs-Inbox.
- **`WeatherAlertCard.vue`**: Dedizierte Komponente (`frontend/src/components/WeatherAlertCard.vue`) für Wetterwarnungen (`warning`, `danger`).
- **`FormField.vue`**: Einheitlicher Feld-Wrapper für Anlege- und Bearbeiten-Formulare (Icon + Label).
- **`QuickAddRow.vue`**: Wiederverwendbare Inline-Quick-Add-Zeile für Listen (Einkaufsliste, ToDo-Liste, Packliste). Im Ruhezustand eine kompakte, einladende Eingabekapsel (`padding: 8px 12px`, `min-height: 42px`, `ACTION_ICONS.add`), die sich bei Fokus/Eingabe sanft zu einem voll bedienbaren Formularfeld (`padding: 12px 14px`) mit integriertem Papierflieger-Absenden-Button (`ACTION_ICONS.send`, Squircle, 32×32px) und akkordeon-aufgeklappten Zusatzfeldern (Slot `#extra`, z. B. Zuweisung, Shop, Zeitraum, Kategorie, Priorität) erweitert. Die Zusatzfelder richten sich exakt an der linken Fluchtlinie der Eingabekapsel aus (`margin-left: 0`, `height: 36px` für alle Dropdowns/Inputs) und wahren konsistenten vertikalen Abstand (`margin-top: var(--space-2)`).
- **`PolaroidStack.vue`**: Generisches Primitive (`frontend/src/components/primitives/PolaroidStack.vue`) für gestapelte Mini-Polaroid-Kacheln und ausgedruckte DIN-A4-Zettel mit verspieltem Drehwinkel-Versatz (`[-2°, 6°, -7°, 8°]`), Squircle-Fotoframe bzw. gefalztem Eselsohr (Dog-ear) und taktiler Hover-Auffächerung (`--tile-base-transform` / `--tile-fanned-transform`). Bei anklickbaren Stapeln (`interactive: true`, z. B. Dateianhänge oder Tagebuch-Fotos) fächern sich die Kärtchen beim Drüberfahren mit der Maus geschmeidig auf; bei Tour-Kacheln (`ExcursionCard.vue`) fächert sich der Stations-Stapel bereits beim Hovern über die Tour-Karte auf (`.excursion-card:not(.expanded):hover`). Die Stapelreihenfolge platziert das erste Element (`items[0]`) nach vorn (`z-index: total - idx`), sodass die oberste sichtbare Karte immer dem ersten Element im Klick-/Vorschaudialog entspricht. Fotos und Stationen erscheinen als Polaroid mit Fotorahmen und Kinn; Dokumente (PDFs, Word, Excel etc.) erscheinen als authentischer, schlanker DIN-A4-Zettel mit gedruckten Textzeilen und bunten Dateiformat-Vektorgrafiken. Bei Anhängen wird optional eine filigrane Büroklammer (`clipped: true`) oben links auf der obersten Karte angeheftet. Bei mehr als 4 Elementen erscheint automatisch ein abgerundetes `+N`-Zählerbadge. Klick-Interaktion öffnet standardmäßig die Lightbox-Galerie (`AttachmentPreviewModal.vue`).
- **`FileAttachments.vue`**: Kapselt Datei-Anhänge für Reise-/Spot-/Tour-/Notiz-Entitäten. Im regulären Ansichtsmodus (`editable: false`) wird der verspielte `PolaroidStack` mit Büroklammer und Hover-Fächerung gerendert. Im eingeklappten Zustand (`collapsed: true`, z. B. auf eingeklappten Polaroid-Spot-Karten in `SpotCard.vue`) wird statt des vollen Stapels ein kompaktes, frosted-glass Büroklammer-Badge mit Anzahl (`📎 N`) in der oberen linken Ecke des Bildes angezeigt. Ein Klick auf das Badge öffnet direkt die Lightbox-Vorschau (`AttachmentPreviewModal.vue`), ohne die Spot-Karte aufzuklappen.
- **`FileFormatGraphic.vue`**: Wiederverwendbare Vektorgrafik-Primitive (`frontend/src/components/primitives/FileFormatGraphic.vue`) für realistische, farbenfrohe Dateiformat-Grafiken mit Farbverläufen, Glanzkante, gefalteter Ecke und Formats-Emblemen (PDF in Adobe-Rot, DOC/Word in Königsblau, XLS/Excel in Smaragdgrün, PPT in Orange, TXT in Schiefergrau, ZIP in Amber-Gold, Audio in Violett sowie generische Formate). Wird in `PolaroidStack.vue`, `AttachmentThumbnails.vue` und `AttachmentPreviewModal.vue` verwendet.

Reine Beschriftung eines Textfelds per HTML-`placeholder` verschwindet, sobald das Feld einen Wert
trägt – wer einen bereits ausgefüllten Dialog erneut öffnet (Bearbeiten) sieht dann nicht mehr, wofür
das Feld war. Für Text-/URL-/Nummer-/Zahl-Eingabefelder deshalb `components/FormField.vue` als
Wrapper verwenden statt das Eingabefeld nackt ins Formular zu setzen:

```html
<FormField icon="title" label="Titel">
  <input v-model="form.title" type="text" placeholder="Titel" required />
</FormField>
```

Icon + kleines Label bleiben dauerhaft über dem Feld sichtbar, der `placeholder` bleibt zusätzlich als
Beispiel-/Formatierungshinweis erhalten. **Auch `<select>`-Felder in FormField wrappen**, sobald sie
in derselben Flex-Row wie mindestens ein FormField-umwickeltes Geschwisterfeld stehen (z. B.
gemeinsam in einem `.add-form`/`.edit-form` mit `flex-wrap: wrap`) – ohne eigenes Label ist ein
`<select>` niedriger als ein FormField (Label-Zeile + Feld), und das Default-`align-items: stretch`
des Flex-Containers zieht das unbeschriftete `<select>` dann auf die Höhe des Nachbarfelds in die
Länge. Ergebnis: ungleich hohe, "verrutscht" wirkende Felder in derselben Zeile – genau das Muster,
das zu vermeiden ist. Ein einzelnes `<select>` ganz allein auf eigener Zeile (kein FormField-Nachbar
in derselben Flex-Row) darf ohne Wrapper bleiben.

Kein zweites, abweichendes Label-Muster parallel zu FormField einführen (z. B. ein eigenes
`.date-label`/`.field-label` mit eigener Schriftgröße) – selbst wenn optisch ähnlich, ergibt das exakt
dieselbe Höhen-Inkonsistenz wie beim `<select>` oben, sobald beide Muster in derselben Zeile landen.
`TripForm.vue`/`TravelView.vue` sind die eine bewusste Ausnahme: dort trägt _jedes_ Feld durchgehend
deren eigenes `<label>Text<input/></label>`-Muster (kein Mix mit FormField in derselben Datei), daher
dort keine Migration nötig.

`icon` ist kein roher Emoji-String mehr, sondern ein `FormFieldIconKey` aus
`frontend/src/utils/formFieldIcons.ts`s `FORM_FIELD_ICONS` (z. B. `date` 📅, `time` 🕒, `location`
📍, `maps` 🗺️, `contact` 📞, `amount` 💶, `note` 📝, `category` 🏷️, `person` 🧑, `shared` 🤝, `title`
✏️, …) – kein neues Icon erfinden, wenn ein bestehendes Konzept schon eins hat, sondern dort
ergänzen. Ein fertiges `IconDef` (z. B. aus einer der Kategorie-Registries) ist ebenfalls erlaubt, für
Einzelfälle ohne geteiltes Konzept.

Achtung bei bereits vorhandenem Flex-Row-Layout eines Formulars (z. B. `.add-form input, .add-form
select { flex: 1; min-width: …px; }`): diese Selektoren zielten bisher direkt auf `<input>`/`<select>`,
die jetzt eine Ebene tiefer in `.form-field` sitzen. Selektor auf `.form-field` ummünzen
(`.add-form .form-field { flex: 1; … }`), sonst greift `flex`/`min-width` ins Leere (nur echte
Flex-Items eines Flex-Containers reagieren darauf) und das Feld schrumpft auf seine Inhaltsbreite
zusammen.

## Dokumentation & Interaktiver Showcase (Issue #269)

Zur Vorschau und Dokumentation aller Primitives (`Button.vue`, `IconButton.vue`, `Card.vue`, `Input.vue`, `ButtonGroup.vue`), Design-Tokens (Farben, Abstände, Typografie, Schatten, Radien, Viewport-Breakpoints & Grids) und Kern-UI-Komponenten dient **Storybook (`npm run storybook`)** als zentrale Anlaufstelle. Die Stories liegen co-located direkt neben den Komponenten (`src/components/**/*.stories.ts`) sowie unter `src/stories/tokens/*.stories.ts`.

## Bei neuen Elementen

1. Existiert schon eine passende Farbe/ein passender Radius-/Schatten-/Abstands-Wert/Breakpoint/
   Icon/Animations-Timing? → verwenden, nicht neu erfinden.
2. Handelt es sich um eine Card/Button/Input/Modal/Drawer? → Squircle-Paar setzen (siehe oben).
3. Neues wiederkehrendes Muster nötig? → hier dokumentieren, damit es beim nächsten Mal gefunden
   statt neu erfunden wird (siehe auch `AGENTS.md`, Abschnitt "Konsistenz-Check bei Änderungen").
4. Neue wiederverwendbare UI-Komponente gebaut? → Story in `*.stories.ts` ergänzen.
