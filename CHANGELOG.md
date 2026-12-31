# Changelog

Alle nennenswerten Änderungen an Reisotor, für Endnutzer:innen verständlich zusammengefasst.
Format lose an [Keep a Changelog](https://keepachangelog.com/) angelehnt, Versionsnummern folgen
[Semantic Versioning](https://semver.org/). Neue Einträge werden beim Erstellen eines Releases
(`.github/workflows/release.yml`) oben ergänzt.

## [2.8.0] - 2026-12-31

### Reisen und Urlaube

- 📸 **Fotos aus dem Album zuordnen**: Beim Erstellen oder Bearbeiten von Tagebucheinträgen, Spots, Touren, Terminen und Notizen sowie als Titelbild lassen sich jetzt vorhandene Fotos direkt aus dem Urlaubs-Fotoalbum auswählen – ein kompaktes Empfehlungs-Banner hebt passende Tage hervor und springt bei Bedarf direkt dorthin, während die chronologische Reihenfolge erhalten bleibt.
- 🔗 **Objekte am Foto verknüpfen**: Einzelne oder mehrere ausgewählte Fotos kannst du aus der Foto-Ansicht und der Vollansicht bestehenden Einträgen, Spots, Touren, Terminen oder Notizen zuordnen und Verknüpfungen direkt neben den jeweiligen Chips wieder lösen. Einheitliche Schnell-Empfehlungen schlagen dir passende Objekte für Fotos und Tagebucheinträge sofort als Pillen vor (einzeln oder gesammelt per Klick übernehmen bzw. ablehnen), während gelbe Hinweise auf abweichende Daten aufmerksam machen.
- 📥 **Drag-and-Drop für Anhänge und Tagebuch**: Bei Tagebucheinträgen und Datei-Anhängen steht eine Ablagefläche bereit, in die sich Bilder und PDFs am Desktop direkt vom Gerät ziehen lassen.

### Karte und Navigation

- 🔄 **Karte mit Liste synchronisieren**: Der bisherige Fokus-Menüpunkt für alle angezeigten Orte wurde durch einen Umschalter direkt neben dem Filter in der Listenansicht ersetzt. Ist er aktiv, passt sich der Kartenausschnitt automatisch an die aktuell gefilterten Orte an und fokussiert geöffnete Spot- oder Tour-Details direkt auf der Karte.
- 📸 **Orte mit Bildern ein- und ausblendbar**: Fotos mit Standortdaten erscheinen auf der Karte nun standardmäßig und lassen sich im Kartenfilter gezielt aus- und wieder einblenden. Der Fokus-Punkt „Alle Fotos mit Standort“ zoomt auf die Fotos, ohne andere Orte auszublenden.
- ☑️ **Intuitivere Mehrfachfilter**: Filter in Karte und Liste starten nun mit allen Optionen angehakt, sodass sich einzelne Kategorien, Status oder Bereiche direkt mit einem Klick ausblenden lassen. Jede Filter-Sektion bietet zusätzlich eine Schnellaktion für alle Einträge.

### Spots, Touren und Unterkünfte

- 💡 **Datums-Warnungen & smarte Empfehlungen**: Beim Bearbeiten von Touren, Spots und Unterkünften erscheinen jetzt passende Empfehlungen für denselben Tag als Schnellauswahl sowie wegklickbare Warnhinweise bei abweichenden Terminen (inklusive Rückgängig-Toast und direktem Aufheben einzelner oder aller unpassenden Zuordnungen). Tage innerhalb eines Unterkunfts-Aufenthalts lösen dabei keine Fehlwarnung aus.
- 🐛 **Berechtigungen für geteilte Aufzeichnungen**: Mitreisende können für die Reisegruppe oder Gäste freigegebene Tour-Aufzeichnungen jetzt wie andere geteilte Inhalte direkt bearbeiten, mit Touren verknüpfen und nach dem Beenden über den Papierkorb löschen oder wiederherstellen. Private Aufzeichnungen, das Beenden laufender Aufzeichnungen sowie das Zurückstellen auf privat bleiben weiterhin der aufzeichnenden Person vorbehalten.

### Kalender und Planung

- 📅 **Rückfrage bei Daten außerhalb des Urlaubszeitraums**: Wird beim Anlegen oder Bearbeiten von Terminen, Touren, Spots oder Tagebucheinträgen ein Datum hinterlegt, das außerhalb des Urlaubszeitraums liegt, erscheint vor dem Speichern ein Hinweis. Dort kann zwischen „Ja, speichern“ und „Nein, ändern“ gewählt werden. Die Rückfrage erscheint auch, wenn ein Besuchstermin direkt im Pop-up unter „Als gemacht markieren“ oder per Datumsauswahl im Kalender gesetzt wird. Unveränderte vorhandene Daten werden nicht erneut angemahnt, und auch das automatisch mit heute vorbelegte Datum eines neuen Tagebucheintrags löst keinen Hinweis aus.

### Listen, Notizen und Tagebuch

- 🎯 **Notiz-Überschriften bei Entwürfen**: In Notiz-Karten mit Entwurfs- oder Synchronisierungs-Hinweis erscheinen die Hinweise bei vorhandenem Titel jetzt in einer eigenen Zeile unter Titel und Bearbeiten-Button, sodass Überschriften nicht mehr buchstabenweise untereinander umbrechen.
- 🎯 **Tags für Notizen**: Notizen lassen sich jetzt mit frei wählbaren Tags versehen – direkt beim Anlegen oder Bearbeiten, mit Autocomplete für Tags, die im Urlaub bereits vergeben wurden, damit keine Tippfehler entstehen.
- 🎯 **Filtern und Gruppieren nach Tags**: Über den neuen Button für Ansichts- und Filtereinstellungen auf der Notizen-Seite können Notizen nach Tags gruppiert oder auf einzelne Tags gefiltert werden. Ein Tipp auf einen Tag direkt an einer Notiz schaltet den Filter für diesen Tag sofort ein und mit einem weiteren Tipp wieder aus.
- 🎯 **Teilbare Notiz-Ansichten**: Die gewählte Gruppierung und Tag-Auswahl steht in der Adresse – so lässt sich eine gefilterte Notiz-Übersicht direkt verlinken oder als Lesezeichen speichern.
- 🖼️ **Foto-Lightbox mit Likes, Kommentaren und Metadaten**: Ein Tipp auf ein Foto im Album öffnet nun eine eigene Vollbild-Vorschau mit Wisch- und Tastaturnavigation. Direkt im Dialog lassen sich Bildunterschriften pflegen, das Aufnahmedatum manuell korrigieren oder zurücksetzen, Likes vergeben und Kommentare (inklusive Kommentar-Likes und Bearbeitung) schreiben – für freigegebene Fotos auch in der Gast-Ansicht.
- 📍 **Standortkarte, Einzel-Download und Querverweise**: Sind Standortdaten vorhanden, zeigt die Vorschau den aufgelösten Ortsnamen sowie den Direkt-Button „Ort auf Karte anzeigen“. Zudem stehen Einzel-Download (automatisch als heruntergeladen markiert), ein Umschalter für den Download-Status, die Gast-Freigabe sowie klickbare Verknüpfungen zu Tagebucheinträgen, Spots, Touren, Terminen und Notizen bereit.
- 📷 **Zentrales Foto-Album pro Urlaub**: Über die neue Fotos-Ansicht in der Navigation und als eigene Dashboard-Kachel (auch in der Gast-Ansicht) lassen sich Urlaubsfotos per Klick oder Drag & Drop hochladen und automatisch nach Tagen gruppiert durchstöbern. Fotos aus Tagebuch, Spots, Terminen, Notizen und Touren erscheinen hier automatisch gesammelt.
- 🔎 **Flexible Filter, Sortierung & Mehrfachauswahl**: Die Galerie bietet Filter für Zeitraum, Autor:in, Ort, Download-Status, Quelle, Gast-Sichtbarkeit und Likes sowie eine Volltextsuche und eine Umschaltung zwischen neuesten Tagen zuerst und chronologischer Reihenfolge. Über die Mehrfachauswahl (inklusive Tages-Checkbox) lassen sich Fotos gemeinsam für Gäste freigeben oder ausblenden, als ZIP herunterladen oder mit 60-Sekunden-Rückgängig in den Papierkorb verschieben.
- ⬇️ **Massen-Download mit „Heruntergeladen“-Status**: Neue Fotos von anderen Mitreisenden lassen sich mit einem Klick direkt im Header als ZIP-Archiv laden. Bereits heruntergeladene Bilder sind klar mit einem Badge gekennzeichnet und können einzeln oder gesammelt zurückgesetzt werden. Selbst hochgeladene Fotos gelten automatisch als heruntergeladen und tragen das Badge „Eigenes Foto“, sodass der Filter für offene Downloads nur Bilder deiner Mitreisenden zeigt.

### Design und Bedienung

- 📐 **Konzentrische Kalendertage**: Die Tageskacheln im Kalender richten ihre Eckenrundung und Abstände nun sauber am umliegenden Rahmen aus und wirken dadurch harmonischer.
- 🧩 **Einheitliche Button-Formen in Seitenleisten**: Schmal gezogene Seitenleisten reduzieren ihren Außenradius und Innenabstand gemeinsam, sodass Buttons und Eingabefelder in schmalen und breiten Ansichten dieselbe Eckenform behalten.
- ⚖️ **Symmetrischer Abstand & volle Button-Breite in Dialogen**: Aktions-Buttons am unteren Rand von Dialogen sitzen jetzt symmetrisch mit gleichem Abstand nach unten wie zu den Seiten, ohne dass ihre Schatten abgeschnitten werden. In schmalen Dialogen verteilen sich mehrere Buttons zudem gleichmäßig über die volle Dialogbreite.
- 📏 **Einheitlichere Button-Größen in Formularen**: Viele Aktions- und Upload-Buttons in Dialogen, Formularen und Einstellungen nutzen jetzt dieselbe komfortable Standardgröße und lassen sich dadurch ruhiger erfassen und auf Touch-Geräten leichter treffen.
- 💡 **Verbesserung**: Die Dashboard-Kacheln sind aufgeräumter und besser lesbar: Alle Kachel-Grafiken sind nun vertikal zentriert, auf der Budget-Kachel entfällt die doppelte Beschriftung über dem Balken und die Fortschrittsbalken verzichten auf die unruhige Glanz-Animation.
- 💡 **Verbesserung**: Die Vorschauen für Kalender, Einkaufsliste, ToDos, Notizen, Tagebuch und Reise-Ticket wurden vergrößert und zeigen mehr echte Inhalte direkt auf der Kachel (ein Papier-Kalender mit direkten Terminzeilen, vorrangig offene Listenpunkte mit Hinweis auf weitere Einträge, vollständige Strecken ohne Platzhalter-Zeiten sowie eine Budget-Geldbörse, die auf den aktuellen Stand reagiert).
- 💡 **Verbesserung**: Die Packlisten-Kachel zeigt jetzt für jede mitreisende Person einen eigenen Koffer mit passendem Packzustand und schräg am Koffergriff hängendem Flughafen-Gepäckanhänger samt Avatar statt der textlichen Einzelzähler darunter.
- 💡 **Verbesserung**: Alle 13 Dashboard-Kachel-Grafiken reagieren beim Überfahren mit der Maus oder per Tastaturfokus mit eigenen, federnden Hover-Animationen – zum Beispiel fächert sich der Foto-Stapel auf, Geld und Münze lugen aus dem Portemonnaie hervor, das erste offene ToDo wird mit einem animierten Häkchen abgehakt, das Reiseticket reißt an der Perforation ein, Koffer heben gestaffelt ab und die Faltkarte faltet sich samt Routenverlauf auf. Auf Touch-Geräten sowie bei aktivierter Einstellung für reduzierte Bewegung bleiben die Grafiken ruhig.
- ✨ **Neu**: Das Wetter-Widget fügt sich jetzt direkt oben links in das Dashboard-Raster ein und passt seine Breite auf großen Bildschirmen automatisch an die Anzahl der Vorhersagetage an. Über die Breitenauswahl lässt es sich außerdem fest auf Auto, 50 % oder 100 % einstellen.
- ✨ **Neu**: Das Dashboard lässt sich jetzt direkt an Ort und Stelle anpassen: Über den Button „Anpassen“ im Kopfbereich oder langes Drücken auf eine Kachel starten die Wackel-Animation und der Bearbeitungsmodus, in dem sich Kacheln per Ziehen oder Tastatur neu sortieren, über das Minus-Symbol ausblenden und über die Hinzufügen-Leiste inklusive Wetter-Widget jederzeit wieder einblenden lassen.
- 🔒 **Gäste-Datenschutzhinweis integriert**: Der Hinweis zu automatisch ausgeblendeten Kosten, Kontaktdaten und Datei-Anhängen sitzt in Spot- und Tour-Formularen jetzt ohne separaten Alert-Kasten direkt in der Kachel „Auch für Gäste sichtbar“ und wird für alle Spots und Touren angezeigt.
- 📱 **Kurzer Foto-Download auf dem Handy**: Der Button zum Herunterladen neuer Fotos von anderen zeigt auf schmalen Bildschirmen die kürzere Beschriftung „Neue Fotos von anderen“, sodass Text und Zähler vollständig in den Button passen. Die Schaltflächen „Auswählen“ und „Hochladen“ teilen sich auf schmalen Bildschirmen die Breite hälftig.
- 📂 **Einklappbare Anhänge in Dialogen**: Die Anhangsliste in Bearbeiten-Dialogen lässt sich jetzt ein- und ausklappen und ist nur geöffnet, wenn bereits Anhänge vorhanden sind. Die Schaltflächen zum Hinzufügen von Dateien oder Fotos aus dem Album spannen sich mobil über die volle Breite.
- ➕ **Symbol-only Neu-Button in der Spots-Leiste**: Auf schmalen Bildschirmen zeigt die Neu-Schaltfläche in der Spots-Leiste wieder nur ihr Symbol. Das Symbol bleibt im Button zentriert, egal ob ein neuer Spot, eine neue Tour oder eine Aufzeichnung gestartet wird.
- 📅 **Bündige Kalender-Schaltflächen**: Die Sprung-Buttons für heute und den Urlaubszeitraum dehnen sich auf schmalen Ansichten aus, sodass ihre rechte Kante bündig mit dem Kalender abschließt.
- 🏖️ **Titel und Aktionen im Urlaubskopf**: Im Kopfbereich eines Urlaubs steht der Titel mobil links und wird nicht mehr mitten im Wort umbrochen. Darunter stehen Ort, Datum und Countdown links; die Aktions-Buttons stehen untereinander am rechten Rand bereits ab Titel-Höhe, in der Reihenfolge Bearbeiten, Teilen, Anpassen.
- 📷 **Kompakte Foto-Details auf dem Handy**: In der Foto-Ansicht stehen Standort und die Karten-Schaltflächen ohne große Lücke beieinander.
- 🗂️ **Übersichtlicheres Notizen-Layout**: Lange Notizen werden in der Übersicht nun auf eine ruhige Vorschauhöhe begrenzt und bei Bedarf unten sanft ausgeblendet. Die Karten ordnen sich wie bei Google Keep von links nach rechts in Spalten an, Dateianhänge erscheinen kompakt als Büroklammer-Badge.
- 📝 **Kombinierter Anzeige- und Bearbeiten-Dialog für Notizen**: Ein Klick auf eine Notiz-Karte öffnet sie jetzt zuerst in einer lesefreundlichen Detailansicht inklusive Anhängen, Likes und Kommentaren. Über den Bearbeiten-Stift im Dialogkopf wechselst du nahtlos im selben Dialog in den Bearbeitungsmodus.
- 🛡️ **Einheitliche Warnung vor ungespeicherten Änderungen**: Beim Schließen von Dialogen zum Anlegen oder Bearbeiten von Urlauben (sowie Budgets, Überweisungen, GPS-Aufzeichnungen, Wegen und Kategorien) erscheint jetzt einheitlich der Bestätigungsdialog, damit Eingaben nicht mehr versehentlich verloren gehen.

### Einstellungen, Benachrichtigungen und Synchronisation

- 💡 **Verbesserung**: In den Benachrichtigungseinstellungen werden vor den einzelnen Bereichen nun passende Symbole statt Emojis angezeigt.

### Demo und Feedback

- 📸 **Gefülltes Demo-Foto-Album**: Der Demo-Modus enthält ein Foto-Album mit zwölf Beispielbildern aus Lissabon und Sintra – inklusive Orten, Verknüpfungen, Likes, Kommentaren und gemischtem Download-Status. Außerdem stellt die Projekt-Landingpage das Foto-Album als eigenen Bereich vor.

## [2.7.0] - 2026-12-27

### Highlights

- 🛡️ **Urlaubs-Rollen, Einladungs-Links & Gast-Modus**: Teile Urlaube per Link mit Mitreisenden oder als Fotoalbum-Lesemodus für Gäste – inklusive granularer Freigaben pro Eintrag und Foto sowie „Als Gast ansehen“-Vorschau.
- ⏰ **Persönliche Erinnerungen & Tages-Briefing**: Zeitzonenbewusste Tages-Briefings, smarte Pack- und Einkaufs-Erinnerungen, Wetter-Umschwung-Hinweise sowie individuelle Mehrfach-Erinnerungen direkt an einzelnen Elementen.
- 🔍 **Kombinierte Spot- & Umgebungssuche**: Finde gespeicherte Reise-Spots und neue Orte, Lokale oder eingefügte Links gleichzeitig im Kartenausschnitt – ohne Duplikate und mit Wegzeit, Vorschaubild sowie Fokus-Pin.
- ♿ **Barrierefreie Spots suchen & auszeichnen**: Filtere Orte nach teilweiser oder vollständiger Barrierefreiheit (kombiniert mit Vegan-Filter), übernimm Wheelmap-Links direkt und markiere barrierefreie Spots auf Karte und Liste.

### Reisen und Urlaube

- 🛡️ **Urlaubs-Rollen (Trip-Admin, Mitreisende & Gast)**: Jeder Urlaub unterscheidet nun zwischen Trip-Admins (Verwaltung & Mitglieder), Mitreisenden (aktive Planung) und Gästen im übersichtlichen Fotoalbum-Lesemodus inklusive Likes und Kommentaren.
- 🔗 **Einladungs-Links für Mitreisende & Gäste**: Trip-Admins können unter „Teilen & Mitglieder“ separate Einladungs-Links aktivieren, deaktivieren oder erneuern; eingeladene Personen landen direkt bei der Urlaubs-Vorschau und treten mit einem Klick bei.
- 👁️ **Granulare Gast-Sichtbarkeit & Vorschau**: Tagebucheinträge, einzelne Fotos, Spots, Touren und Tracks lassen sich gezielt für Gäste freigeben; über „Als Gast ansehen“ prüfst du jederzeit genau, was Gäste zu sehen bekommen.
- 🗺️ **„Karte & Touren“-Kachel & „Urlaube von anderen“**: Auf dem Dashboard steht für alle Rollen eine farbige Kachel „Karte & Touren“ mit Karten-Vorschau bereit, und Gast-Urlaube erscheinen in einer eigenen Sektion „Urlaube von anderen“.

### Karte und Navigation

- 📍 **Suchtreffer als Pins auf der Mini-Karte**: Ein Druck auf Enter im Standort-Dialog blendet alle gefundenen Orte als nummerierte Vorschau-Pins auf der Mini-Karte ein und passt den Ausschnitt an. Ein Tipp auf einen Pin übernimmt den Ort direkt.
- 🖱️ **Mausrad-Zoom in Dialogen**: Karten in Ortsauswahl- und Routendialogen sperren nun auch auf Desktop das Zoomen per Mausrad bis zur bewussten Freigabe; beim Scrollen über die gesperrte Karte weist ein kurzer Hinweis mit Pfeil auf den Freigabe-Button hin.
- 🔎 **Kartenfilter für Status, Bereich, Kategorie & Touren**: Ein Filter-Menü direkt über dem Fokus-Button filtert Orte sowie Touren- und Reise-Linien per Mehrfachauswahl; bei Auswahl von „Urlaubsort“ blendet die Karte Heimatorte samt An- und Abreise automatisch aus. Aktive Filter lassen sich direkt zurücksetzen.
- 🎯 **Klareres Fokus-Menü**: Das Fokus-Menü bündelt nun ausschließlich Ansichts-Sprünge (alle angezeigten Orte, Urlaubsort, Heimatorte, Unterkünfte, Fotos mit Standort), Live-Standorte und die Kartenausrichtung.
- 🔍 **Präzisere Kategorie- und Umgebungssuche**: Reine Kategoriebegriffe wie Bars, Cafés, Supermärkte oder Apotheken suchen nun direkt in der Zielregion oder im Kartenausschnitt, liefern Vegan- und Barrierefrei-Hinweise mit und wechseln bei Ausfällen nahtlos auf alternative Suchdienste.
- 📱 **Flüssigere mobile Spots-Ansicht & Solide-Glas-Modus**: Das Hoch- und Runterschieben der mobilen Spots-Ansicht läuft spürbar flüssiger, besonders auf Mittelklasse-Android-Geräten. Im Glas-Modus „Solide“ entfallen Hintergrund-Unschärfen komplett für zusätzliche Leistung.

### Spots, Touren und Unterkünfte

- ♿ **Barrierefreie Spots suchen und auszeichnen**: Orte lassen sich nach teilweiser oder vollständiger Barrierefreiheit filtern (auch kombiniert mit dem Vegan-Filter) und direkt über Wheelmap-Links übernehmen. Spots können im Formular entsprechend markiert, per Suchbegriffen wie rollstuhlgerecht oder stufenlos gefunden und über ein eigenes Abzeichen erkannt werden.
- 📅 **Keine Besucht-/Gemacht-Markierung für zukünftige Termine**: Spots und Touren lassen sich weiterhin für Daten in der Zukunft einplanen, die zugehörigen Schaltflächen zum Markieren als besucht oder gemacht sind für zukünftige Tage jedoch deaktiviert. Bereits fälschlicherweise abgehakte Zukunftstermine können weiterhin abgewählt werden.
- 🔍 **Kombinierte Spot- & Umgebungssuche**: Die Suche im Spots-Bereich findet gleichzeitig gespeicherte Reise-Spots und neue Orte, Lokale oder eingefügte Karten- und Buchungs-Links im Kartenausschnitt – ohne Duplikate und mit gemeinsamen Vegan- und Barrierefrei-Filtern. Neue Treffer zeigen Luftlinie, Wegzeit, Vorschaubild und einen Fokus-Pin auf der Karte.
- 🧭 **Fokussierte Filter in der Touren-Ansicht**: Das Filter- und Sortiermenü für Touren konzentriert sich jetzt auf Datum, Alphabet, Tour-Status und Tour-Typ. Spot-Filter wie Kategorie, Likes oder Entfernung blenden dort keine einzelnen Tour-Stationen mehr aus.
- 🧭 **Treffendere Heimat-Hinweise im Spot-Formular**: Der schließbare Hinweis zur Urlaubsregion erscheint nur noch bei typischen Reiseziel-Kategorien wie Unterkünften, Stränden oder Ausflugszielen statt bei Alltags-Services; Parkplätze bieten die Zuordnung nun direkt an.
- 📝 **Platzsparende Notizen bei Unterkünften**: Vorhandene Notizen erscheinen links neben Likes und Kommentaren, zunächst auf bis zu drei Zeilen gekürzt und bei Bedarf per Klick aufklappbar.
- 🧹 **Aufgeräumtere Spot- und Tourenlisten**: Die Like- und Kommentar-Anzeigen werden in den Listen- und Kartenübersichten ausgeblendet und bleiben in der jeweiligen Detailansicht verfügbar.

### Kalender und Planung

- 🌤️ **Schlichtere Wetteranzeige mit Ortsname im Kalender**: Im Tagesdetail erscheint das Wetter als ruhige Infozeile ohne Rahmen und nennt statt des Platzhalters „Urlaubsort“ das konkrete Reiseziel.
- 📅 **Klarere Tagesansicht im Kalender**: Die Tagesansicht liegt ohne zusätzlichen äußeren Kartenrahmen direkt in der Kalender-Seitenleiste, während die einzelnen Einträge darin als anklickbare Karten erscheinen.

### Design und Bedienung

- ✨ **UI-Verbesserungen**: Kurzer Hinweis in der Spot-Ortssuche auf die Kartendarstellung über die globale Suche.
- 🎨 **Ruhigere Badges & eigene Farben für Barrierefreiheit und Gäste**: Status- und Kategorie-Badges verzichten auf äußere Rahmen. Hinweise zur Barrierefreiheit erscheinen nun in klarem Hellblau, und „Für Gäste sichtbar“ hebt sich in einem warmen Goldton deutlich ab.
- 🎫 **Detailreichere Dashboard-Vorschaukarten**: Der Einkaufs-Kassenzettel zeigt bis zu drei offene Einträge direkt an, Notizen spiegeln die tatsächliche Zettelanzahl wider, Unterkünfte zeigen Titelbilder zuverlässiger und die Reise-Karte nutzt echte ausgestanzte Ticket-Einkerbungen.
- ✨ **Ruhigere Übergänge & fließende Listen-Animationen**: Menüs, Info-Fenster und Dialoge blenden sich beim Schließen weich zurück statt abrupt zu verschwinden. Gleichzeitig passen Karten in Listen (Aufgaben, Pack- und Einkaufslisten, Budget, Kalender, Tagebuch und Papierkorb) beim Hinzufügen, Abhaken oder Filtern ihre Höhe fließend an.
- ⌨️ **Durchgängige Tastaturbedienung für Menüs, Dialoge & Kalender**: Dialoge, Auswahlmenüs, Info-Fenster, die Kalender-Seitenleiste und die Benachrichtigungen übernehmen beim Öffnen automatisch den Fokus und geben ihn beim Schließen per Escape sauber zurück. Kalender, Tableisten, Menüs sowie Farb-, Avatar- und Schriftart-Auswahlen lassen sich mit den Pfeiltasten bedienen.
- 🧭 **Klarere Tastatur-Reihenfolge & Fokusrahmen auf der Karte**: Karten-Werkzeuge und Pins sind in logischer Reihenfolge erreichbar, Pins öffnen sich per Enter oder Leertaste und eingeklappte mobile Bereiche werden übersprungen. Einheitlich abgerundete Fokusrahmen und verbesserte Screenreader-Ausgaben sorgen in der gesamten App für bessere Orientierung.

### Einstellungen, Benachrichtigungen und Synchronisation

- 🔔 **Präzisere Änderungs-Benachrichtigungen mit Hervorhebung**: Benachrichtigungen zu bearbeiteten Touren und Spots nennen jetzt konkret die geänderten Eigenschaften (zum Beispiel Beschreibung, Kosten oder Entfernung) und heben sie beim Öffnen in der Detailansicht grün hervor.
- ⏰ **Persönliche Erinnerungen & Vorläufe**: Ein neuer Bereich in den Benachrichtigungs-Einstellungen trennt persönliche, zeitzonenbewusste Erinnerungen klar von Mitreisenden-Aktivitäten – einzeln konfigurierbar für Glocke, Push und E-Mail samt frei wählbaren Vorläufen vor Terminen, Touren sowie Check-in und Check-out.
- 📅 **Tages-Briefing zur Wunsch-Uhrzeit**: Abreise-Countdown, fällige Aufgaben, Termine, Touren, geplante Spots sowie Check-in und Check-out von Unterkünften werden gebündelt zu deiner gewählten Uhrzeit zugestellt.
- 🧳 **Smarte Vorab-Erinnerungen vor dem Urlaub**: Packliste (mit Rauslegen- und Einpacken-Fortschritt) sowie Vorab-Einkäufe und datumlose Aufgaben erinnern je nach Reisedauer automatisch oder an selbst gewählten Tagen – und entfallen, sobald alles erledigt ist.
- 🌦️ **Wetter-Umschwung- & Unwetter-Hinweise**: Vor der Abreise und während des Urlaubs meldet das Tages-Briefing spürbare Wetterwechsel, deutliche Temperatursprünge und neu auftretende Unwetter-Warnungen ohne Benachrichtigungs-Spam.
- 🎯 **Persönliche Mehrfach-Erinnerungen pro Element**: Direkt an einzelnen Terminen, Touren, Aufgaben, Spots und Unterkünften lassen sich mehrere individuelle Erinnerungen kombinieren oder einzelne Einträge privat stummschalten, ohne Mitreisende zu benachrichtigen.

### Weitere Verbesserungen und Fehlerbehebungen

- 🔗 **Direktlinks zu Urlauben**: Das Öffnen eines Direktlinks zu einem Urlaub leitet bei mehreren vorhandenen Reisen nicht mehr vorzeitig auf die Urlaubs-Übersicht um.
- 💬 **Kommentar-Autoren bei Spots & Touren**: Kommentare an Spots und Touren zeigen Name und Avatar der Autorin bzw. des Autors wieder zuverlässig an.

## [2.6.1] - 2026-12-10

- 🛠️ **Verbesserungen unter der Haube**.

## [2.6.0] - 2026-12-10

### Spots, Touren und Unterkünfte

- 🗂️ **Klassische Tab-Navigation im Spots-Drawer**: Bei aktivierter Gruppierung zeigt ein Klick auf einen Tab jetzt gezielt nur noch die Spots dieser Kategorie oder dieses Status an statt zur Gruppe zu scrollen.
- 📋 **Alle Spots direkt im Blick**: Die Gruppierung im Spots-Drawer ist standardmäßig ausgeschaltet, sodass alle Spots sofort untereinander erscheinen und bei Bedarf weiterhin nach Kategorie oder Status gruppiert werden können.

### Einstellungen, Benachrichtigungen und Synchronisation

- ✨ **Glas-Effekt-Einstellungen**: Die Auswahl beschränkt sich nun auf die drei Voreinstellungen Glass, Frosted und Solide ohne zusätzliche Schieberegler, begleitet von einer kompakten zweizeiligen Live-Vorschau.
- 🎨 **Icons & Standardwerte**: Die Icon-Einstellungen verzichten auf technische Bezeichnungen und nutzen standardmäßig überall Symbole – monochrom für Navigation und Kategorien sowie farbig für Wetter.
- 🖤 **Neue Akzentfarbe Schwarz**: Als zusätzliche Akzentfarbe steht nun ein dunkles Anthrazit mit abgestimmtem Kontrast im hellen und dunklen Erscheinungsbild zur Verfügung.
- ↕️ **Sortierung per Anfasser**: Navigationseinträge und Dashboard-Kacheln lassen sich direkt über den linken Anfasser per Ziehen oder Tastatur neu anordnen; zudem ist die optionale mobile Navigation optisch klar mit ihrer Liste verknüpft.
- 🏖️ **Dashboard-Urlaubshinweis**: Die separate Einstellung zum Urlaubs-Hinweis wurde entfernt – im Dashboard-Header erscheinen während eines laufenden Urlaubs nun standardmäßig Grußtext und verbleibende Urlaubstage gemeinsam.

## [2.5.0] - 2026-12-09

### Spots, Touren und Unterkünfte

- 📍 **Zuverlässigere Ortssuche**: Die Ortssuche und die automatische Adressermittlung auf der Karte wechseln nun automatisch auf den alternativen Kartendienst, wenn der primäre Suchdienst nicht erreichbar ist. Fallen alle Suchdienste gleichzeitig aus, erscheint statt einer leeren Trefferliste ein klarer Fehlerhinweis mit direkter Möglichkeit zum Melden.
- 🌿 **HappyCow-Links für Spots**: Beim Anlegen oder Bearbeiten eines Spots können nun auch Links von HappyCow direkt in die Ortssuche eingefügt werden. Name, Adresse, Kategorie, Position und Website-Link werden dabei automatisch über den Server ermittelt und übernommen.
- 🌱 **Vegane Ortssuche**: In der Ortssuche lassen sich nun gezielt Restaurants, Cafés, Eisdielen und weitere Orte mit gutem oder rein veganem Angebot finden, sobald Suchbegriffe wie vegan oder plant-based eingegeben werden. Die Abfrage erfolgt datenschutzfreundlich über den Server mithilfe von OpenStreetMap-Merkmalen.
- 🌱 **Vegan-Filter & Vegan-Badge für Spots**: In der Spot-Ortssuche steht nun ein direkt in die Suchleiste und das Ergebnis-Overlay integrierter Filter („Alle“, „Vegane Optionen“, „Rein vegan“) bereit, um gezielt nach Restaurants, Cafés und weiteren Orten mit veganem Angebot zu suchen – inklusive optimierter Trefferabdeckung und schnellerer Ausfallsicherheit. Gefundene Treffer und gespeicherte Spots zeigen direkt ein entsprechendes Abzeichen für „Rein vegan“ oder „Vegane Optionen“, das sich im Spot-Formular automatisch vorbelegen sowie manuell anpassen und in der Spot-Suche filtern lässt.

### Design und Bedienung

- 💡 **Verbesserung**: Bearbeiten-Buttons sowie häufig genutzte Aktionen (wie Likes, Kommentare, Kalender-Navigation, Zurück-Buttons in Detailansichten, Listen-Aktionen und Wiederherstellen im Papierkorb) sind nun einheitlich größer und auf Desktop sowie Mobilgeräten deutlich komfortabler zu treffen.
- ✨ **Einheitliche Eingabefelder**: Schnelleingabe- und Kommentarfelder nutzen nun ein gemeinsames Split-Design. Der Senden- beziehungsweise Hinzufügen-Button erscheint erst bei Fokus oder Eingabe und sitzt dann in voller Feldhöhe direkt neben dem Eingabefeld.

## [2.4.1] - 2026-12-05

### Spots, Touren und Unterkünfte

- ✨ **Einheitlicheres Listen-Layout**: Spot- und Touren-Listen teilen jetzt dieselben luftigeren Zeilenabstände, einen einheitlichen Abstand des Fokusrahmens zum Drawer-Rand, eine symmetrischere Thumbnail-Einpassung in der Spot-Liste, eine einheitlich größere Schriftgröße für Detailzeilen sowie einen etwas größeren Info-Button neben der Überschrift.

## [2.4.0] - 2026-12-04

### Karte und Navigation

- 🗺️ **Routenberechnung**: Die Routenberechnung nutzt nun den aktuellen OpenRouteService-Endpunkt von HeiGIT, sodass Strecken für Auto, Fahrrad und Fußweg wieder zuverlässig berechnet werden.
- 🗺️ **Eigene Spot-Detailansicht & kompakte Listenansicht**: Spots öffnen sich beim Antippen in der Listen- und Kartenansicht sowie innerhalb von Touren jetzt genau wie Touren in einer eigenen Detailansicht mit voller Breite, Titelbild, Zurück-Navigation und Escape-Unterstützung. Zudem startet die Spot-Übersicht standardmäßig in der ruhigeren Listenansicht und lässt sich bei Bedarf jederzeit wieder auf Karten umstellen.
- 🗺️ **Kontrastreichere Tour- und Routenlinien**: Routenlinien für Fußwege, Fahrradtouren, Autofahrten und Tagesübersichten nutzen jetzt klare, von OpenStreetMap-Straßenfarben abgehobene Farben mit heller bzw. dunkler Kontur, sodass sie auch auf detailreichen Stadtplänen im Hell- und Dunkelmodus gut lesbar bleiben.

### Spots, Touren und Unterkünfte

- 📌 **Einheitliche Spot-Status-Logik**: Die Filterung und Gruppierung nach Geplant, Ungeplant und Gemacht berücksichtigt nun einheitlich Besuchstage, Touren, verknüpfte Kalendertermine sowie Unterkunftszeiträume und trennt bereits gemachte Spots sauber von geplanten oder ungeplanten Einträgen.
- 📝 **Notizen bei Streckenabschnitten**: Das Notizfeld im Dialog für Streckenabschnitte unterstützt jetzt Rich-Text-Formatierungen.
- 🖼️ **Schlauere Polaroid-Vorschau für Touren**: In der Touren-Liste liegt im Polaroid-Stapel jetzt das eigentliche Ausflugsziel ganz oben statt eines wiederkehrenden Startpunkts wie Zuhause, Unterkunft, Bahnhof oder Parkplatz. Bei Rundtouren wird der entfernteste bzw. mittlere Ziel-Spot hervorgehoben und doppelte Start- und Zielkarten im Stapel vermieden.
- 🗂️ **Spot-Liste**: Spots auf der Kartenseite lassen sich jetzt im Darstellungs- und Filtermenü wahlweise als kompakte Liste statt als Kartenraster anzeigen und neben Kategorien auch nach Status (Geplant, Ungeplant, Gemacht) oder ohne Gruppierung darstellen.
- 💾 **Ansichts-Einstellungen**: Die gewählte Ansicht, Gruppierung, Sortierung und die aktiven Filter der Spot-Liste werden pro Urlaub und Konto gespeichert.
- ✨ **Feinschliff der Größenverhältnisse in Spots- und Tour-Ansicht**: Die Aktionsbuttons zum Zurückkehren zur Tourliste, zum Bearbeiten von Spots und Touren, zum Hoch- und Runterschieben des Spot-Drawers sowie der Such-Button im halb geöffneten Drawer sind nun größer und besser greifbar. In der Tour-Detailansicht ersetzt ein kompakter „Gemacht“-Umschalter das Status-Dropdown, das geplante Datum sitzt direkt bei der Wetteranzeige und den Uhrzeiten, und im Tour-Bearbeitungsdialog steht das Status-Label nun einheitlich über dem Umschalter zwischen „Geplant“ und „Gemacht“.
- ✨ **Kategorie- und Rollen-Badges direkt hinter dem Titel**: In Spot-Karten (ein- und aufgeklappt), der Touren-Liste und der Tour-Detailansicht stehen Kategorie-, Rollen- und Status-Badges nun direkt hinter dem Titel statt neben dem Bearbeiten-Button oder Pfeil. Auf schmalen Karten brechen die Badges sauber um und bleiben auch bei längeren Kategorien vollständig lesbar.
- 🪙 **Tour-Gesamtkosten im Überblick**: In der Tour-Detailansicht erscheinen nun die Gesamtkosten aus Wegen sowie Eintritts- oder Ticketkosten der Stationen; per Klick öffnet sich eine Aufschlüsselung nach Wegen und Spots.
- 🧾 **Optionale Kosten für alle Spots**: Alle Spots unterstützen jetzt einen eigenen Bereich für Kosten, die bei Angabe einer zahlenden Person automatisch ins Gemeinschaftsbudget übernommen werden.
- 🕒 **Check-in- und Check-out-Zeit als Uhrzeitfeld**: Bei Unterkünften werden die Felder für die Check-in- und Check-out-Zeit nun als Uhrzeitfelder dargestellt, um Uhrzeiten direkt und einheitlich auswählen zu können.

### Budget und Kasse

- ⚡ **Budget-Schnellstart für neue Urlaube**: Bei einem noch leeren Budget ohne Ausgaben und ohne Zielbetrag hilft jetzt eine wegklickbare Schnellstart-Karte beim schnellen Aufsetzen – bei Alleinreisen direkt mit optionalem Gesamtziel und Einstieg zur ersten Ausgabe, bei Gruppen mit einem Klick zwischen Alles gemeinsam, Gemeinsame Kasse plus eigenes Taschengeld oder Jeder zahlt für sich.
- 💰 **Einfachere Budgets ohne Kategorie-Ziele**: Jedes Budget besteht jetzt nur noch aus Name, Sichtbarkeit für Mitreisende oder privat und einem optionalen Gesamtziel; bisherige Kategorie-Summen bleiben beim Update automatisch als Gesamtziel erhalten.
- 🗂️ **Acht klare Ausgabenkategorien**: Die Standardkategorien für Ausgaben wurden auf acht übersichtliche Bereiche gestrafft, auf die bestehende Buchungen beim Update automatisch zusammengeführt werden.
- 📌 **Immer fest zugeordnet**: Jede Ausgabe und jede Gutschrift ist nun fest einem Budget zugeordnet. Bei mehreren Budgets steht die Auswahl direkt im Formular und merkt sich das zuletzt gewählte Budget pro Reise; Erstattungen und Gutschriften werden getrennt von Ausgaben ausgewiesen.
- 📊 **Kategorie-Aufschlüsselung und sicheres Löschen**: Budgetkarten zeigen Restbetrag, Gutschriften sowie eine aufklappbare Kategorie-Übersicht mit direkter Buchungsansicht, die Liste lässt sich nach Typ, Budget und Kategorie filtern, und beim Löschen befüllter Budgets können Buchungen in ein anderes Budget verschoben werden.

### Kalender und Planung

- 📍 **Komfortable Ortssuche in Terminen**: Im Termindialog ist das Ortsfeld jetzt direkt sichtbar und kombiniert die Auswahl bestehender Spots, die Live-Ortssuche, die Erkennung von Maps-Links (inklusive serverseitiger Kurzlink-Auflösung), eine optionale Mini-Karte zum Setzen des Pins sowie freien Text in einem Feld. Bei neu gesuchten oder auf der Karte gesetzten Orten lässt sich der Ort optional direkt als Spot speichern, und verknüpfte Spots erscheinen auch in der Kalender-Tagesliste und im Kalender-Export.

### Listen, Notizen und Tagebuch

- ✨ **Interaktive Checklisten**: In Notizen, Touren, Reise-Etappen, Kalender-Terminen, Tagebucheinträgen sowie Spots und Unterkünften lassen sich jetzt direkt Checklisten anlegen und in den Detailansichten per Klick abhaken, ohne den Bearbeiten-Dialog öffnen zu müssen.
- 📝 **Überschriften & Tabellen**: Alle Rich-Text-Felder (Notizen, Tagebuch, Touren, Kalender-Termine und Spots) bieten jetzt ein Überschriften-Menü für Titel, Überschrift, Unterüberschrift und Text sowie eine Tabellen-Funktion zum Einfügen und Bearbeiten von Zeilen, Spalten und Kopfzeilen.
- 🛒 **Einkäufer:in nachträglich ändern**: Im Bearbeitungsdialog der Einkaufsliste lässt sich die zuständige Person nun jederzeit auswählen, ändern oder wieder entfernen.

### Wetter

- 📅 **Heutiger Tag im Wetterstreifen hervorgehoben**: Während eines laufenden Urlaubs wird die Kachel des heutigen Tages im Dashboard-Wetterstreifen optisch hervorgehoben und automatisch in den sichtbaren Bereich gescrollt, sodass der aktuelle Tag auch bei längeren Reisen sofort im Blick bleibt.
- 🌦️ **Besseres Wetter für Touren & Stations-Auswahl im Wetterdialog**: Bei Touren richtet sich das Wetter jetzt automatisch nach dem eigentlichen Ausflugsziel statt blind nach der ersten Station (z. B. Unterkunft oder Zuhause), und bei Reise-Etappen steht das Reiseziel im Fokus. Im Wetter-Detaildialog einer Tour lassen sich nun alle Stationen der Route direkt über eine Leiste auswählen und vergleichen, während der Tageswechsel weiterhin erhalten bleibt.
- 🌦️ **Überarbeiteter Wetter-Dialog & einheitliche Tageskacheln**: Der Wetter-Detaildialog wirkt jetzt aufgeräumter und ruhiger – mit besser abgestimmten Schriftgrößen und Abständen, einem einheitlichen Hinweis-Banner für das Wettermodell sowie klar abgegrenzten Infoboxen und luftigen Stundenwerten. Im Dashboard-Wetter trennen dezente vertikale Linien die Kalenderwochen, und anklickbare Kalender- und Wetter-Tageskacheln sind visuell vereinheitlicht.

### Design und Bedienung

- 💡 **Verbesserung**: Schließen- und Aktions-Buttons in Dialogen, der Kalender-Schublade sowie Info-Hinweisen sind nun größer und dadurch auf Desktop und Touch-Geräten komfortabler zu treffen.
- 🎨 **Vereinheitlichte Eckenrundungen**: Größere Flächen wie Karten, Dialoge, Schubladen und Menüs behalten weiche Squircle-Ecken, während Buttons, Eingabefelder und kleinere Bedienelemente klassisch runde Ecken mit harmonisch abgestimmten Innenradien erhalten.
- 🎨 **Harmonische Ecken & Abstände**: Eckenradien und Randabstände von Eingabefeldern, Buttons, Budget-Karten, Polaroid-Bildern und der schwebenden Navigationsleiste wurden harmonisch an ihre umgebenden Karten, Dialoge und Pillen angepasst.
- 🧭 **Dropdown-Positionierung am Bildschirmrand**: Popover- und Dropdown-Menüs (wie die Karten-App-Auswahl sowie Kalender- und Tour-Menüs) berücksichtigen beim Öffnen nun ihre tatsächliche unskalierte Höhe und wandern bei Platzmangel am unteren Bildschirmrand automatisch nach oben, sodass alle Einträge vollständig sichtbar bleiben.
- 🗺️ **Aufgeräumte Auswahllisten**: Die Spot-Auswahl im Touren-Formular nutzt jetzt dasselbe kompakte Popover wie die Tour-Detailansicht – breiter, mit alphabetischer Sortierung ohne Like-Zähler, farblicher Hervorhebung und Zähler-Badge für bereits enthaltene Spots sowie Suchfilter bei längeren Listen. Das Umsortieren der Tour-Stationen per Buttons oder Ziehen wird sanft animiert, und die Auswahllisten für Aufzeichnungen und Tagebucheinträge sind einheitlich und besser per Touch und Tastatur bedienbar.
- 🐛 **Behoben**: Der Abstand des Info-Symbols neben der Überschrift der Spots-, Touren- und Tracks-Ansicht wurde auf Desktop und Mobilgeräten harmonisiert, sodass sich auf schmalen Bildschirmen und Zwischengrößen keine Buttons mehr überlagern.
- 💡 **Einheitliche Änderungsmarkierung in Formularen**: Geänderte Felder werden nun in allen Bearbeitungsdialogen und Einstellungen einheitlich mit einem grünen Rahmen sowie farbig hervorgehobener Beschriftung markiert.
- 🎛️ **Einheitliche Umschalter in Orts- und Tour-Dialogen**: Die Zuordnung eines Ortes zwischen Urlaubsregion und Heimat-Seite nutzt nun eine übersichtliche Segment-Auswahl mit klaren Beschriftungen, während der Abschlussstatus einer Tour als einheitlicher Schalter im gewohnten Formularfeld-Design dargestellt wird.

### Demo und Feedback

- 🐛 **Fehlerdiagnose im Feedback-Formular**: HTML-Fehlerantworten externer Dienste werden in der Diagnose bereinigt, doppelte Fehlertexte vermieden und sehr lange Diagnosen automatisch gekürzt, sodass Bug-Meldungen zuverlässig innerhalb des Zeichenlimits abgeschickt werden können.

## [2.3.1] - 2026-11-23

### Kalender und Planung

- 💡 **Verbesserung**: Der Kopfbereich des Kalenders wurde aufgeräumt: Der Button zum Anlegen neuer Termine bleibt nun auch auf schmalen Bildschirmen stabil oben rechts, während die Pfeile zum Blättern sowie die Schaltflächen für Heute und den Reisezeitraum logisch zusammenstehen und beim Blättern nicht mehr springen.

### Datenschutz und Sicherheit

- 🛡️ **Feedback-Formular (E-Mail-Opt-in)**: Die eigene E-Mail-Adresse aus dem Benutzerkonto wird bei Feedback-Meldungen nicht mehr automatisch im öffentlichen GitHub-Issue veröffentlicht. Stattdessen gibt es jetzt eine standardmäßig deaktivierte Auswahl, mit der die vorausgefüllte oder eine eigene Kontakt-Adresse bewusst für Rückfragen freigegeben werden kann.

## [2.3.0] - 2026-11-22

### Highlights

- ✨ **Urlaubsübersicht im modernen Karten-Design**: Die Urlaubsverwaltung zeigt Urlaube jetzt als übersichtliche Karten-Sammlung mit Titelbild, Zeitraum und Reisedauer, Reiseziel, Mitreisenden sowie kompakten Statistiken.
- ✨ **Übersichtlichere Touren mit eigener Detailansicht**: Statt langer aufklappbarer Karten öffnet ein Tipp auf eine Tour nun eine ruhige Detailansicht mit summierter Reisedauer, Kilometer-Zusammenfassung und Wetter-Anzeige.
- 🥾 **Tour-Aufzeichnungen direkt auf der Karte abspielen**: Verknüpfte Aufzeichnungen lassen sich über den neu gestalteten, touch-freundlichen Player mit breiter Zeitleiste direkt auf der Karte abspielen.
- ✨ **Liquid-Glass-Optik & 3D-Bedienelemente**: Schwebende mobile Listen, transparente Glas-Elemente sowie hintergrundadaptive 3D-Buttons und Menüs sorgen app-weit für ein aufgeräumtes, luftiges Layout.

### Reisen und Urlaube

- ✨ **Urlaubsübersicht im modernen Karten-Design**: Die Urlaubsverwaltung zeigt Urlaube jetzt als übersichtliche Karten-Sammlung mit Titelbild, Zeitraum und Reisedauer, Reiseziel, Mitreisenden sowie kompakten Statistiken zu Spots, Touren, Tagebucheinträgen und Packlisten-Fortschritt. Die Mitglieder-Verwaltung ist einheitlich im Bearbeiten-Dialog gebündelt.

### Karte und Navigation

- 💡 **Routenkarte im Weg-Dialog auf dem Smartphone**: Die Routenführung wird jetzt direkt ohne extra Aufklapp-Menü angezeigt. Auf schmalen Bildschirmen steht die Routen-Auswahl über der Karte statt darüber zu schweben. Beim Herunterscrollen wird die Karte nicht mehr versehentlich verschoben oder gezoomt; mit „Karte bedienen“ lässt sie sich bei Bedarf gezielt freigeben.
- ✨ **Liquid-Glass-Optik für die mobile Spots-Liste**: Im eingeklappten und halb geöffneten Zustand schwebt die mobile Listenansicht über der Karte in halbtransparenter Glas-Optik, inklusive weichgezeichneter Kategorie-Leiste beim Scrollen.
- 🔍 **Direkte Suche im eingeklappten Karten-Fenster**: Im ganz eingeklappten Zustand zeigt die schmale Leiste unten ein eingebettetes Suchfeld samt aktivem Filter-Zähler, das beim Antippen die Ansicht öffnet und die Suche sofort fokussiert.
- 🥾 **Tour-Aufzeichnungen direkt auf der Karte abspielen**: Beim Fokussieren einer Tour werden verknüpfte Aufzeichnungen automatisch auf der Karte angezeigt und lassen sich über den neu gestalteten, touch-freundlichen Player mit breiter Zeitleiste direkt abspielen – bei mehreren Aufzeichnungen kann bequem zwischen ihnen gewechselt werden.

### Spots, Touren und Unterkünfte

- 🐛 **Bugfix**: Touren mit langen Notizen werden im aufgeklappten Zustand nicht mehr abgeschnitten und lassen sich in der mobilen Tourenliste sofort flüssig scrollen.
- 📍 **Spots direkt zur Tour hinzufügen**: Auf Tour-Karten und beim Bearbeiten von Touren lassen sich bestehende Spots über ein eigenes Auswahlmenü direkt als Station ergänzen oder sofort neu anlegen.
- ✨ **Übersichtlichere Touren mit eigener Detailansicht**: Statt langer aufklappbarer Karten öffnet ein Tipp auf eine Tour nun eine ruhige, eigene Detailansicht mit Zurück-Navigation – inklusive Uhrzeit, summierter Reisedauer, kompakter Kilometer- und Dauer-Zusammenfassung nach Verkehrsmittel, Autor, Wetter-Anzeige, Schalter für den Besucht-Status und einer Fokus-Markierung der zuletzt angesehenen Tour beim Zurückkehren in die Liste.
- ✨ **Präzise Teilstrecken-Distanzen & reine Symbole**: In der Tour-Schlange zeigen Teilstrecken-Verbinder nun neben der Dauer auch die exakte Distanz (z. B. aus der Routenberechnung). Alle Verkehrsmittel werden konsistent mit modernen Tabler-Symbolen statt Emojis dargestellt.
- 💡 **Schnellere Eingabe bei Unterkünften**: Beim Anlegen einer Unterkunft schlägt das Suchfeld direkt zu Beginn passende Beispiele für Links von Buchungsportalen vor.
- 🚆 **An- und Abreisen flexibel speichern**: Touren für Anreise, Abreise oder Weiterreise können ab sofort auch ohne zwei zugewiesene Stationen gespeichert werden, sodass fehlende Zwischenhalte bequem später ergänzt werden können.
- ✅ **„Gemacht / Besucht“ auch ohne festes Datum & direkt im Dialog**: Ungeplante Spots und Touren können nun direkt ohne Datumsangabe als erledigt beziehungsweise besucht markiert werden. Im Tour-Dialog lässt sich der Gemacht-Status direkt neben dem Datum umschalten, und im Spot-Dialog können Besuchstage bereits beim Anlegen und Bearbeiten einzeln als besucht abgehakt werden.
- 📖 **Symmetrische Verknüpfungen mit dem Reisetagebuch**: Verknüpfte Tagebucheinträge erscheinen nun auf Spot- und Tour-Karten einheitlich als klickbare Hinweise und weisen ungeplanten Einträgen beim Speichern echte, bearbeitbare Daten zu.
- 💡 **Einheitliches Status- und Einplanen-Menü für Spots und Touren**: Der separate „Einplanen“-Button auf ungeplanten Tour-Karten wurde entfernt. Sowohl Spots als auch Touren nutzen nun unabhängig von der Anzahl der Termine durchgehend denselben Status-Button mit Auswahlmenü, über das Einträge für ein Datum eingeplant, als besucht/gemacht abgehakt oder direkt im Kalender geöffnet werden können.

### Kalender und Planung

- 📅 **Direkte Kalender-Projektion statt versteckter Hintergrund-Termine**: Spots (mit eigenen Besuchsdaten), Touren, Reisen, ToDos und veröffentlichte Tagebucheinträge erscheinen nun direkt anhand ihres jeweiligen Datums im Kalender und öffnen per Klick unmittelbar den zugehörigen Bereich, während die Kalender-Schublade am Desktop geöffnet bleibt. Manuelle Termine über das Plus-Symbol bleiben eigenständig und können optional einen Ort als Treffpunkt oder Adresse referenzieren.
- 🔄 **Sofortige Synchronisation geplanter Aufgaben**: Neue oder geänderte ToDos mit Fälligkeitsdatum werden ab sofort unmittelbar und ohne erneutes Laden im Kalender angezeigt.

### Wetter

- 💡 **Komfortableres Blättern in der Wettervorhersage**: Die Tageskacheln im Wetter-Widget lassen sich nun mit dezenten Pfeil-Schaltflächen und weichem Randverlauf statt über einen nativen Scrollbalken durchblättern.

### Design und Bedienung

- ✨ **Einheitliche Abstände & luftigeres Layout**: Karten, Dialoge, Listen, Übersichten und Formulare nutzen nun app-weit ein harmonisches, einheitliches Abstands- und Fluchtlinien-System. Dadurch wirken alle Ansichten spürbar ruhiger, aufgeräumter und luftiger – sowohl auf großen Bildschirmen als auch auf schmalen Smartphones.
- 💡 **Verbesserung**: Hinweise auf fehlende Standorte nutzen nun ein eigenes Standort-Warnicon, und der Info-Button im „Standort fehlt“-Badge fügt sich mit gleichmäßigem Abstand harmonisch in das Badge ein.
- 📱 **Besseres Layout für Datumsfelder und Smartphones**: Datums- und Zeitfelder bleiben auf iOS und schmalen Bildschirmen sauber innerhalb der Dialoge und ordnen sich bei Bedarf untereinander an. Zudem wurden verschiedene kleine Darstellungs-, Umbruch- und Scroll-Fehler in mobilen Ansichten und bei deaktivierten Auswahlfeldern behoben.
- ✨ **Neues Reisotor-Optik-Ladesystem**: Der bisherige Standard-Spinner wurde durch moderne, auf die aktuelle Primary- und Liquid-Glass-Optik abgestimmte Lade-Animationen ersetzt – mit einem fein skalierenden Glass-Lens-Indikator für allgemeines Laden, einem Visier-Scanner für Orts-, Adress-, Bild- und Nutzersuchen sowie einem ruhigen Spot-Radar für externe Wetterabfragen.
- 🐛 **Bugfix**: Spot-Karten und Listenelemente werden beim Scrollen auf Mobilgeräten und Tablets nicht mehr versehentlich eingedrückt, wenn man die Liste auf einer Karte berührt.
- ✨ **Hintergrundadaptive 3D-Bedienelemente**: Sekundäre Buttons, Umschalter und Status-Pillen passen ihren Hintergrund halbtransparent an helle, dunkle und gläserne Oberflächen an, während die Körnung der Auswahlschalter dezent erhalten bleibt.
- ✨ **3D-Glasoptik für Startseite, Login und bessere Lesbarkeit**: Die öffentliche Startseite und die Anmeldekarte übernehmen nun die aktuelle 3D-Oberflächen- und Glasoptik, und weiße Texte auf hellen Urlaubs-Titelbildern im Dashboard sind dank optimiertem Schattenverlauf deutlich besser lesbar.
- 💡 **Feinschliff an Menüs, Buttons und Eingabefeldern**: Dropdown-Menüs reagieren sauberer beim Überfahren, Listen-Filter nutzen einheitliche Schaltflächen, und kleinere Details wie die Rahmen von Benachrichtigungen, das Symbol für gesetzte Karten-Pins sowie die Höhe des Notiz-Editors wurden optisch angeglichen.
- 💡 **Ruhigere Listen & versenkte Vorschau-Bereiche**: Lange Listen in Einstellungen und Dialogen (etwa Kategorien, betroffene Einträge oder Synchronisations-Warteschlange) trennen Einträge nun mit feinen eingefrästen Glanzkanten statt einzelner Rahmenboxen. Vorschau- und Infobereiche erscheinen einheitlich als dezent abgesetzte, versenkte Flächen im Stil aufklappbarer Bereiche, Mitglieder- und Besuchsdaten-Listen halten ihre Zeilen automatisch gleich hoch, Besuchsdaten nutzen nun die vertrauten Standard-Checkbox-Karten und GPS-Tracks in der Kartenansicht erscheinen in denselben plastischen 3D-Karten mit Hover-Animation wie Spots und Touren.

### Einstellungen, Benachrichtigungen und Synchronisation

- ✨ **Zweistufiges App-Update**: Kleinere Updates lassen sich weiterhin auf später verschieben, während bei tiefgreifenden Serveränderungen direkt eine verbindliche Aktualisierung angezeigt wird – ungespeicherte Offline-Änderungen bleiben dabei sicher erhalten.

### Demo und Feedback

- 🛡️ **Klarerer Schutz vor versehentlich öffentlichen Angaben**: Das Feedback-Formular weist nun deutlich auf die öffentliche Speicherung auf GitHub hin und fragt vor dem endgültigen Absenden über einen Bestätigungsdialog noch einmal nach.

### Weitere Verbesserungen und Fehlerbehebungen

- 🐛 **Entwurfs-Fehlalarm, Überläufe und Kalender-Leiste behoben**: Beim Öffnen bestehender Einträge in Pack-, Einkaufs-, To-do- und Budget-Dialogen wird nicht mehr fälschlich ein ungespeicherter Entwurf angezeigt. Außerdem brechen lange Tour- und Spot-Verknüpfungen im Tagebuch auf Smartphones nicht mehr aus den Karten aus, und die Kalender-Kopfzeile springt beim Blättern durch Zeiträume nicht mehr um.
- 🐛 **Keine falschen „Neu“-Markierungen bei Sprüngen und Fokus**: Beim Wechseln zwischen Tagebucheinträgen, Touren, Spots, Karte und Kalender wird das angesprungene Element nun im Fokusrahmen hervorgehoben statt dauerhaft mit dem grünen „Neu“-Effekt und Funken-Symbol für Änderungen anderer Mitreisender markiert zu bleiben.

## [2.2.0] - 2026-11-15

### Karte und Navigation

- 👆 **Spots-Leiste per Wischgeste vergrößern**: Das Hochwischen der Spots-Leiste auf Mobilgeräten kann nun auch direkt über den oberen Tasten und Bedienelementen begonnen werden, ohne versehentlich Aktionen auszulösen.
- 🔍 **Solide Suchleiste über der Karte**: Die schwebende Ortssuche über der Karte besitzt nun einen klar definierten Rahmen mit Milchglas-Optik und fügt sich harmonisch in die schwebenden Kartenelemente ein.

### Spots, Touren und Unterkünfte

- 🚗 **Routenberechnung für abseits gelegene Orte**: Liegt ein Spot etwas weiter von der nächsten befahrbaren Straße entfernt (etwa im Wald, Moor oder Park), erweitert die Routenberechnung den Suchradius automatisch, sodass Auto-, Fahrrad- und Fußrouten zuverlässig gefunden werden.
- 💬 **Einheitliche Fehlerdetails und direkte Bug-Meldung**: Fehlermeldungen bei der Routenberechnung, in Fehler-Toasts sowie bei Inline-Hinweisen (z. B. Wetter-, Regions-, Upload-, Backup-, Standort- und Sync-Fehler) brechen sauber um und lassen sich direkt anklicken, um über das zentrale Fehlerdetail-Fenster technische Diagnosedaten als Bug-Feedback zu senden.

### Kalender und Planung

- 🗓️ **To-dos im Kalender**: To-do-Einträge im Kalender zeigen einen deutlichen Navigationspfeil, der signalisiert, dass ein Klick direkt zum Eintrag in der Aufgabenliste führt.

### Listen, Notizen und Tagebuch

- 📖 **Tagebuch und Reiseplan entkoppelt**: Das Verknüpfen von Spots mit einem Tagebucheintrag markiert diese als besucht, überschreibt aber nicht mehr ungefragt das geplante Reisedatum im Kalender. Bei abweichenden Terminen kann das Reisedatum auf Wunsch per Auswahlfeld mit einem Klick angepasst werden.
- 🗺️ **Direktsprung aus dem Tagebuch**: Ein Klick auf verknüpfte Spots oder Touren im Tagebuch wechselt zuverlässig in den passenden Reiter der Ausflugsansicht, öffnet die Schublade und hebt den gewählten Ort hervor.

### Design und Bedienung

- 📱 **Ruhigeres Scrollen auf Smartphones**: Beim Scrollen durch Touren- und Spot-Listen auf Touchscreens werden Karten und Listeneinträge nicht mehr bei jeder Berührung hervorgehoben oder verfärbt. Das Scrollen fühlt sich dadurch deutlich ruhiger und natürlicher an, während das taktile Antipp-Feedback beim gezielten Berühren erhalten bleibt.
- 🎯 **Ruhigere Spot-Karten beim Überfahren**: Beim Bewegen des Mauszeigers über eine Spot-Karte bleibt die Ausrichtung der Karte nun stabil und wackelt nicht mehr durch einen zusätzlichen Dreheffekt, während die subtile Anhebung und Schattenbildung für klare Orientierung sorgen.
- ✨ **Harmonische 3D-Wölbung und aufgeräumte Karten-Aktionen**: Knöpfe mit 3D-Effekt besitzen nun unabhängig von ihrer Form einen gleichmäßigen, leicht gewölbten Lichtverlauf. Aktionsbuttons auf Karten ruhen im Ausgangszustand dezent und flach und heben sich erst beim Überfahren plastisch hervor, um visuelle Unruhe zu vermeiden. Zudem fügen sich die Schalter zum Bearbeiten von Urlaubsbannern und Titelbildern im einheitlichen schwebenden Glas-Design stimmig in die Oberfläche ein, und reine Anzeige-Listen bleiben angenehm flach.

## [2.1.0] - 2026-11-11

### Highlights

- ✨ **Buchungs-Links automatisch erkennen**: Links von Buchungsportalen wie Booking.com, Airbnb, Trivago und weiteren Portalen können nun direkt in die Suchleiste von Spots eingefügt werden. Name, Titelbild, Adresse, Preis, Zeitraum, Check-in/-out-Zeiten und Kartenkoordinaten werden automatisch ermittelt und als Unterkunft hinterlegt.
- ✨ **E-Mail-Benachrichtigungen**: Neuigkeiten und Aktivitäten in Urlauben können nun wahlweise auch per E-Mail empfangen werden – in den Detail-Einstellungen lässt sich pro Bereich flexibel zwischen Push, E-Mail, beidem oder keinem wählen.
- 📍 **Modernisierte Polaroid-Karte mit direkter Ortssuche**: Beim Anlegen von Spots und Urlauben sind Name, Kategorie und Adresse auf der Polaroid-Karte sofort sichtbar. Schon beim Eintippen des Namens oder der Adresse werden passende Orte vorgeschlagen und inklusive Koordinaten und Kategorie direkt übernommen; eine dezente Kartensperre auf Smartphones verhindert zudem unbeabsichtigtes Verschieben beim Scrollen.
- 🖐️ **Taktile 3D-Effekte & Micro-Interactions**: Buttons, Umschalter, Checkboxen, Karten, schwebende Karten-Werkzeuge sowie die Anfasser zum Verbreitern der Seitenleisten besitzen nun im hellen wie im dunklen Modus einen abgestimmten 3D-Look mit sanftem Kantenlicht und spürbarem Druck-Feedback beim Anklicken. Textfelder, Auswahlfelder und Aufklappmenüs bleiben im Ruhezustand angenehm ruhig und flach und entfalten ihre räumliche Tiefe weich animiert erst beim Überfahren, Fokussieren oder Eintippen.

### Reisen und Urlaube

- ✨ **Standard-Touren & Zuhause beim Anlegen**: Beim Erstellen eines neuen Urlaubs können Anreise, Abreise und der Heimat-Startpunkt „Zuhause“ direkt automatisch angelegt werden.
- 📋 **Reise-Daten & Standort direkt sichtbar**: Die optionalen Angaben im Dialog zum Anlegen und Bearbeiten von Urlauben (Reisezeitraum sowie Ziel und Standort) werden nun direkt angezeigt, sodass Reisedaten sofort auffindbar sind.

### Karte und Navigation

- 🐛 **Ansichtswechsel zu Tracks**: Das Umschalten auf die Track-Ansicht im Auswahl-Schalter springt bei aktivem Kategoriefilter nicht mehr unerwartet zurück auf die Spot-Ansicht.
- 📱 **Automatisches Ausblenden des Headers auf Mobilgeräten**: Beim Herunterscrollen wandert die obere Leiste auf Smartphones zunächst 1:1 mit dem Seiteninhalt nach oben aus dem Bild, bevor sie bei weiterem Scrollen im Hintergrund bleibt. Beim leichten Hochscrollen oder am Seitenanfang gleitet die Kopfzeile sanft und weich wieder ins Bild.
- 📱 **Breitere mobile Navigation**: Die schwebende Navigationsleiste auf Smartphones nutzt den verfügbaren Bildschirmplatz zu den Rändern besser aus, sodass bis zu 6 Menüpunkte ohne horizontales Scrollen Platz finden. Bei weniger Punkten schrumpft die Leiste weiterhin exakt auf die benötigte Breite zusammen.
- 🛏️ **Unterkunft standardmäßig mobil sichtbar**: Der Menüpunkt „Unterkunft“ ist nun auch auf Smartphones standardmäßig in der Hauptnavigation aktiv (zusammen 6 Menüpunkte).
- 💡 **Filter & Sortierung im Karten-Drawer**: Suchleiste und Filter-Buttons im Spots-Drawer besitzen nun eine einheitliche Höhe und sind in einem kompakten Menü mit einzeln ausklappbaren Bereichen für Sortierung, Kategorien, Status und Touren zusammengefasst.
- 💡 **Schlankere Mobilansicht im Drawer**: Im halb geöffneten Karten-Drawer verbrauchen Steuerungen deutlich weniger Platz, indem Überschrift, Aktionen und die mit klaren Pfeil-Symbolen versehenen Ein-/Ausklapp-Buttons platzsparend in einer gemeinsamen Leiste gebündelt sind; die Spots und die Karte sind dadurch direkt sichtbar und maximal aufgeräumt.
- 📅 **Tages-Navigation im Karten-Fokus**: Liegt der Fokus der Karte auf einem Reisetag, kann über Vor- und Zurück-Pfeile direkt im Fokus-Banner auf der Karte zwischen den Reisetagen gewechselt werden.

### Spots, Touren und Unterkünfte

- 💡 **Schlaue Urlaubsregion-Erkennung**: Der Umschalter zwischen Urlaubsort und Heimatseite wurde durch eine automatische Erkennung anhand der Spot-Kategorie ersetzt. Typische Urlaubsziele (wie Unterkünfte, Restaurants, Strände oder Sehenswürdigkeiten) zählen standardmäßig direkt zur Urlaubsregion, während „Zuhause“ automatisch als Heimatort vorbelegt wird.
- 🎛️ **Klarer Schalter für Transit-Orte**: Bei Reise- und Umsteigepunkten (z. B. Flughäfen oder Bahnhöfen) steht nun ein dezenter Schalter „Teil der Urlaubsregion“ zur Verfügung, mit dem sich heimische Abflugsorte klar von Zielen am Urlaubsort unterscheiden lassen.
- ✏️ **Einheitliche Position und Optik für Bearbeiten-Buttons & Kategorie-Badges**: Der Bearbeiten-Button und die Badges sitzen nun auf Spot- und Tour-Karten einheitlich oben rechts in der Badge-Gruppe – analog zu Terminen, Tagebucheinträgen und Listen –, teilen sich das kreisrunde Oberflächen-Design und die Einklappen-Pille sitzt im aufgeklappten Zustand einheitlich unten rechts. Ausgeklappte Spot-Karten zeigen ihr Kategorie-Badge nun wie Touren mit vollem Text-Label statt nur als reines Symbol.
- 💡 **Aufgeräumte Touren-Ansicht**: In der Touren-Ansicht werden nur noch geplante Touren und deren Stationen angezeigt. Spots ohne Tour werden nicht mehr am Listenende aufgeführt, was die Ansicht übersichtlicher macht.
- 💡 **Aufgeräumte Spot-Aktionen & Verbindungslinie**: Das Zuordnen von Spots zu Touren erfolgt nun fokussiert im Tour- oder Spot-Formular. Zudem wurden der separate Schalter „Ziel der Tour“ auf ausgeklappten Spot-Karten und die zugehörige Checkbox im Tour-Formular entfernt, da Stationen bereits durch ihre Reihenfolge klar definiert sind und die geschwungene Verbindungslinie nun als einheitlicher Pfad gezeichnet wird.
- 💡 **Kontextuelle Anlege-Buttons & dynamische Platzhalter**: Wenn nach Unterkünften oder Reisen gefiltert wird, passt sich der Hauptbutton im Header automatisch an („Neue Unterkunft“ bzw. animiert „Neue Fahrt“ / „Neuer Flug“ / „Neuer Zug“) und öffnet den Dialog direkt passend vorbefüllt. Zudem passt sich der Platzhalter im Titel-Eingabefeld dynamisch an die gewählte Kategorie an (z. B. „Name der Kneipe…“, „Name des Restaurants…“, „Name des Strands…“ oder „Name der Unterkunft…“).
- 🛡️ **Hinweis für Heimatorte**: Wenn bei einem typischen Urlaubsort (wie einer Unterkunft) die Option „Heimatort“ gewählt wird, erklärt ein deutlicher Hinweis direkt am Schalter die Auswirkungen (Verortung außerhalb der Urlaubsregion auf der Karte).
- 🎯 **Fokussierte Leerzustände**: Bei aktiven Filtern ohne Einträge erleichtern aussagekräftige Hinweistexte und direkte Schnellstart-Buttons das Eintragen der ersten Unterkunft oder Anreise.
- ✏️ **Direktes Bearbeiten auf Karten & leeren Touren**: Touren und Spots bieten ihren Bearbeiten-Button (Stift-Icon) nun auch direkt im zugeklappten Zustand an. Bei Touren ohne zugeordnete Stationen ermöglicht ein zusätzlicher Button „Tour bearbeiten“ direkt unter dem Hinweistext das sofortige Hinzufügen von Stationen.
- 💡 **Fokussierter Status-Button auf Spot-Karten**: Der permanente „Einplanen“-Button mit Zieh-Anfasser auf den Spot-Karten wurde entfernt, sodass sich Einplanen und Besuchsstatus übersichtlich auf den kompakten Status-Button bzw. das Spot-Formular konzentrieren. Bereits ab dem ersten Termin öffnet ein Klick auf den Status-Button das Menü „Besuche abhaken“ mit eindeutigem Kontext (Tour vs. Kalender-Termin und passendem Sprungziel).
- ⚡ **Schnellere Datumsauswahl & mobiler Umbruch beim Einplanen**: Beim Klick auf „Datum hinzufügen“ im Spot-Formular wird das gewählte Datum nun sofort als Termin-Chip angelegt, ohne zwischengeschaltete Bestätigungs-Buttons. Auf schmalen Bildschirmen brechen Datums- und Tour-Chips sowie die Felder im Besuchs-Menü zudem sauber und ohne Überlaufen um.

### Kalender und Planung

- 🐛 **Kein horizontaler Overflow im Termin-Dialog**: Die Felder für Ortsangaben (Spot-/Tour-Auswahl, Freitext-Ort und Karten-Link) sind nun vertikal gestaffelt, sodass der Dialog auch auf schmalen Smartphone-Bildschirmen nicht mehr horizontal scrollt oder Inhalte abschneidet.
- 🎯 **Klarere Spot-/Tour-Verknüpfung bei Terminen**: Im Kalender-Dialog „Termin anlegen“ ist die Verknüpfung von Spots und Touren unter Ortsangaben nun eindeutig beschriftet.

### Listen, Notizen und Tagebuch

- 💡 **Sanft animierte Formatierungsleiste**: Die Formatierungs-Werkzeugleiste in Notiz- und Textfeldern fährt beim Fokussieren und Verlassen nun butterweich ein und aus, sodass das Formular ruhig bleibt und keine Layout-Sprünge entstehen.
- 📱 **Tagebuch-Auswahllisten für Spots & Touren optimiert**: Im Tagebucheintrag-Dialog werden Spots nun konsistent wie Touren mit einem Auswahlkästchen ausgewählt. Das Layout passt sich auf mobilen Bildschirmen zweizeilig an, sodass Tour- und Spot-Namen übersichtlich gekürzt werden und Datums-Hinweise oder Warnungen nicht mehr über den Bildschirmrand ragen.

### Design und Bedienung

- 🪄 **Dropdown- und Auswahllisten auf oberster Ebene**: Ausklappbare Auswahlmenüs und Vorschlagslisten (wie die Kategorieauswahl in der Polaroid-Karte im Spot-Dialog) werden nun über der Oberfläche freistehend auf oberster Ebene dargestellt. Dadurch behalten Karten und Dialoge ihre ursprüngliche Größe, ohne unerwünschte Scrollbalken zu erzeugen, und Menü-Optionen werden durch keine übergeordneten Bereiche mehr abgeschnitten.
- 🪟 **Schwebende Buttons im Glas-Design**: Frei schwebende Aktionsbuttons (wie die Werkzeug-Buttons auf der Karte für Fokus, Standort-Freigabe und Strecken-Aufzeichnung sowie schwebende Buttons in Karten und Dialogen) erscheinen nun wie die Navigations- und Kopfleiste in einer halbtransparenten Glas-Optik mit sanftem Weichzeichner, während der plastische 3D-Look flächigen Elementen wie Karten, Dialogen und Seitenleisten vorbehalten bleibt.
- 💡 **Größere Schriften & Buttons**: Texte, Schaltflächen, Auswahlfelder, Auswahlkästchen und Menüs wurden für Smartphone und Desktop spürbar großzügiger und lesefreundlicher gestaltet, sodass sich alle Funktionen auch unterwegs ohne Heranzoomen sicher antippen lassen.
- 🐛 **Kein unerwünschter Auto-Zoom auf Mobilgeräten**: Beim Antippen von kompakten Eingabe- und Auswahlfeldern (z. B. in Schnell-Eingabezeilen) zoomt die Web-App auf Smartphones nicht mehr automatisch heran, sodass die Benutzeroberfläche stabil und die volle Seitenbreite erhalten bleibt.
- 🎯 **Klare Fokus-Rahmen**: Bei der Bedienung per Tastatur sowie in aktiven Eingabefeldern sorgt ein einheitlicher, kräftiger Fokus-Rahmen jederzeit für optimale Orientierung.

### Einstellungen, Benachrichtigungen und Synchronisation

- 💡 **Präziser Benachrichtigungs-Umschalter**: Die Hervorhebungs-Pille im Benachrichtigungs-Umschalter richtet sich nun exakt an der gewählten Option aus. Zudem bleibt der Umschalter auch bei deaktivierten Benachrichtigungen („Aus“) dauerhaft sichtbar, während die darunterliegenden Detailoptionen sanft abgeblendet werden.

## [2.0.1] - 2026-11-01

### Versionshinweise

- 📋 **Versionshinweise und Changelog**: In den Release-Notes führt ein direkter Link zum vollständigen Changelog auf GitHub, und bei Patch-Versionen bleiben die Highlights der aktuellen Hauptversion erhalten.

### Demo-Modus

- 🐛 **Stabilität in der Demo**: Beim Erstellen von Tagebucheinträgen und Notizen sowie beim Verwalten von Urlaubs-Kategorien und Push-Einstellungen im Demo-Modus treten keine Laufzeitfehler mehr auf und Metadaten werden vollständig initialisiert.

### Tagebuch

- ⚠️ **Warnung bei Datumsabweichungen**: Beim Zuordnen von Touren und Spots zu Tagebucheinträgen sowie auf den Tagebuch-Karten wird nun übersichtlich gewarnt, wenn das geplante Datum eines Ausflugs oder Spots vom Tagebuch-Datum abweicht.

### Ausflüge & Touren

- 🐛 **Migrierte Touren bearbeiten**: Touren mit Teilstrecken und Budget-Ausgaben aus früheren Versionen lassen sich nun wieder ohne Fehler bearbeiten und umbenennen.

### Rechtliches & Datenschutz

- 📄 **Hosting-Dienstleister im Impressum**: In den Admin-Einstellungen können Name und Anschrift des externen Webhosters hinterlegt werden, die automatisch rechtssicher im Impressum und in der Datenschutzerklärung ausgewiesen werden.

### Benachrichtigungen

- 🚀 **Versions-Updates**: Bei neuen Releases von Reisotor kann nun automatisch eine Push-Benachrichtigung empfangen werden, um direkt über Neuerungen informiert zu werden.
- 🔔 **Aktivitäts-Umfang**: In den Benachrichtigungs-Einstellungen lässt sich festlegen, ob Push-Mitteilungen bei allen Änderungen oder ausschließlich bei neu angelegten Elementen gesendet werden sollen.
- ⚙️ **Aufklappbare Detail-Einstellungen**: Die erweiterten Einstellungen für einzelne Push-Kategorien sind jetzt übersichtlich in einem aufklappbaren Bereich zusammengefasst.

### App-Updates & PWA

- 🔄 **Zuverlässiges Aktualisieren**: Der „Neu laden“-Button bei verfügbaren App-Updates lädt die Anwendung jetzt sofort und verlässlich auf die neueste Version.
- 🏷️ **Versionsanzeige im Update-Hinweis**: Im Hinweis auf eine neue Version wird die Zielversionsnummer nun auch vor dem Login und bei schnellen Zwischen-Updates zuverlässig angezeigt.

### Reise-Dashboard & Länderinfos

- 🛡️ **Reise- und Sicherheitshinweise**: Die Sicherheits-Einschätzungen im Reise-Dashboard wurden nach dem Ausfall des früheren Drittanbieters neu implementiert und beziehen nun amtliche Reise- und Teilreisewarnungen direkt und verlässlich über die Open-Data-Schnittstelle des Auswärtigen Amts.

## [2.0.0] - 2026-11-01

### Highlights

- 🎨 **Neues Design**: Moderner Markenauftritt mit neuem Logo, schwebender Navigation, randlosen Vollbild-Karten auf Mobilgeräten und animiertem Reisotor-Roboter.
- ✉️ **Registrierung per E-Mail**: Double-Opt-In mit Bestätigungslink, sichere Passwort-Zurücksetzung und zentrale Verwaltung für Benutzerkonten.
- 🔍 **Intelligente Ortssuche**: Ein zentrales Suchfeld findet Cafés, Sehenswürdigkeiten, Adressen oder kopierte Karten-Links und erkennt Kategorien automatisch.
- 🛣️ **Routen- und Reisezeitberechnung**: Echte Straßen- und Wegeverläufe für Auto, Fahrrad oder Fußwege mit automatischer Berechnung von Reisedauer und Distanz.
- 📸 **Automatische Fotovorschau**: Intelligente eingebaute Foto-Suche für gefundene Orte und Urlaubsziele.
- 📎 **Polaroid-Anhänge**: Fotos, Tickets und Buchungsbestätigungen werden als ansprechender Polaroid-Stapel mit Büroklammer und interaktiver Vollbild-Vorschau präsentiert.
- 💰 **Erweiterte Reisekasse**: Mehrere Budget-Töpfe, Erfassung von Einnahmen, Ausgaben direkt aus der gemeinsamen Urlaubskasse und transparente Abrechnung.
- ⏱️ **Streckenaufzeichnung**: Eigene Routen live aufzeichnen und später auf der Karte wiedergeben.

### Reisen und Urlaube

- 📅 **Reisen ohne festes Datum**: Start- und Enddatum beim Anlegen oder Bearbeiten eines Urlaubs sind jetzt optional – ideal für frühe Planungen vorab.
- 👤 **Solo-Reisen**: Wenn du alleine verreist, passen sich Packlisten und Kasse automatisch an und verbergen Gruppen-Optionen.
- 📑 **Strukturierte Einstellungen**: Das Formular zum Bearbeiten von Reisen ist in übersichtliche Reiter aufgeteilt; Zusatzfelder lassen sich bequem ein- und ausklappen.
- 🗑️ **Papierkorb pro Reise**: Gelöschte Elemente werden direkt über das Reise-Dashboard verwaltet und können von allen Mitreisenden eingesehen und wiederhergestellt werden.
- 🏷️ **Eigene Urlaubskategorien**: Kategorien für Ausgaben und Spots lassen sich pro Urlaub individuell anlegen, mit passenden Symbolen versehen oder anpassen.
- 👥 **Mitreisende direkt im Dialog**: Die Verwaltung von Mitreisenden und Zugriffsberechtigungen befindet sich nun als eigener Reiter direkt in den Reiseeinstellungen.

### Karte und Navigation

- 🗺️ **Kombiniertes Schnellmenü**: Ein aufgeräumtes Menü auf der Karte bündelt die Navigation zum Reiseziel, zu Heimatorten sowie zu Mitreisenden.
- 📱 **OpenStreetMap und Karten-Apps**: Orte können direkt in OpenStreetMap oder der bevorzugten Navigations-App des Smartphones geöffnet werden.
- 🗓️ **Kopplung mit dem Reisetag**: Beim Auswählen eines Tages auf der Karte rücken zugehörige Stationen in Liste und Karte automatisch in den Mittelpunkt.
- ⏱️ **Höhenprofil und Statistiken**: Aufgezeichnete Strecken bieten ein interaktives Höhenprofil mit Distanz, Höhenmetern, Dauer und Geschwindigkeit.
- ⏯️ **Interaktive Strecken-Wiedergabe**: Zurückgelegte Wege lassen sich direkt auf der Karte mit regelbarer Geschwindigkeit und mitwanderndem Positions-Pin abspielen.
- 💾 **Offline-Kartennutzung**: Einmal aufgerufene Kartenausschnitte werden im Hintergrund gespeichert und bleiben auch ohne Internetverbindung abrufbar.

### Spots und Touren

- 🚍 **Ausflüge mit Teilstrecken**: Mehrteilige Routen unterstützen individuelle Verkehrsmittel, Zwischenstopps, Abfahrtszeiten, Sitzplätze und Ticketkosten.
- 〰️ **Geschwungene Routenführung**: Mehrteilige Touren werden mit geschwungenen Verbindungslinien und Richtungspfeilen auf der Karte dargestellt.
- 🔎 **Ortssuche und Maps-Links**: Die Suche findet POIs, Cafés und Adressen blitzschnell oder übernimmt kopierte Links aus Google Maps, Apple Maps und OpenStreetMap.
- 📸 **Bildergalerie und Polaroid-Vorschau**: Gefundene Orte erhalten automatische Fotovorschläge per Bildersuche, inklusive Durchblättern alternativer Bilder.
- ☑️ **Besuchs-Status für Reisetage**: Stationen mit mehreren geplanten Terminen oder Touren können gezielt pro Reisetag als besucht abgehakt werden.
- 🏠 **Reiseziel oder Heimatort**: Spots lassen sich flexibel dem Urlaubsort oder der Heimatseite (wie dem Abflughafen oder Bahnhof) zuordnen.
- ⚠️ **Klarer Standort-Status**: Orte ohne hinterlegte Koordinaten signalisieren dies mit einem Warnhinweis und erlauben die sofortige Verortung per Klick.
- 📋 **Schnelles Kopieren**: Adressen, Buchungsdaten und Telefonnummern von Orten lassen sich mit einem Klick in die Zwischenablage kopieren.

### Budget und Kasse

- 💼 **Flexible Budget-Töpfe**: Mehrere Töpfe für unterschiedliche Kategorien mit Zielbetrag, konfigurierbarer Sichtbarkeit (privat vs. geteilt) und nachträglicher Bearbeitung.
- 💰 **Einnahmen und Zuschüsse**: Neben Ausgaben können nun auch Einnahmen oder Urlaubskassenzuschüsse erfasst und verrechnet werden.
- 🤝 **Gemeinsame Reisekasse**: Ausgaben können direkt aus der gemeinsamen Barkasse bezahlt werden, ohne falsche Schulden untereinander zu erzeugen.
- 📉 **Restbudget-Anzeige**: Intuitive Budgetbalken mit Ampelfarben zeigen auf einen Blick das noch verbleibende Restbudget an.
- 💸 **Überweisungen bearbeiten**: Eingetragene Überweisungen und Ausgleichszahlungen lassen sich nachträglich anpassen oder als beglichen verbuchen.

### Kalender und Planung

- 📅 **Endloses Kalenderblättern**: In Wochen-, Doppelwochen- und Monatsansicht lässt sich nun unbegrenzt in die Zukunft und Vergangenheit navigieren.
- 🧭 **Direkte Termin-Verknüpfung**: Klick auf Termine oder Unterkünfte im Kalender öffnet die Stationen zielsicher in der passenden Detailansicht.
- 🗓️ **Sanfte Blätter-Animation**: Beim Vor- und Zurückblättern zwischen Wochen und Monaten gleiten die Kalendertage flüssig zur Seite.

### Listen und Notizen

- 👁️ **Erledigte Einträge ausblenden**: In Pack-, Einkaufs- und Aufgabenlisten können abgehakte Elemente verborgen werden, um den Blick frei zu halten.
- 📊 **Fortschrittsanzeige für Packlisten**: Ein dynamischer Prozentbalken visualisiert den aktuellen Packfortschritt auf einen Blick.
- ⚡ **Schnelleingabe in Listen**: Neue Einträge lassen sich direkt in Untergruppen erfassen, inklusive flexibler Zusatzfelder für Kategorien und Daten.

### Wetter

- 🌤️ **Stündlicher Wetterverlauf**: Klick auf einen Reisetag öffnet den stündlichen Vorhersageverlauf mit Temperatur, Niederschlagswahrscheinlichkeit und Unwetterwarnungen.
- 📡 **Passende Wettermodelle**: Pro Reise kann das optimale Vorhersagemodell (z. B. DWD ICON für Mitteleuropa) ausgewählt werden.
- 📍 **Klarer Ortsbezug**: Schneller Vergleich zwischen Reiseziel und Heimatort sowie automatische Umschaltung nach Urlaubsende.

### Verwaltung und Benutzerkonten

- ⚙️ **Zentraler Administrationsbereich**: Verwaltung von Benutzerkonten, Server-Einstellungen (Mailserver, Geodienste, Web-Push) und Systemdiagnose direkt im Browser.
- ✉️ **E-Mail-Registrierung und Verifikation**: Double-Opt-In bei der Registrierung sowie sicheres Zurücksetzen vergessener Passwörter per E-Mail.
- 🛡️ **Rollen und Kontostufen**: Klare Rollenverteilung (Admin, Plus, Basis) mit transparenter Rechteübersicht.

### Design und Bedienung

- 🫧 **Schwebende Navigationsleiste**: Die Navigation schwebt am oberen Bildschirmrand und blendet beim Scrollen einen sanften Weichzeichner ein.
- 📱 **Randlose Ansichten auf Mobilgeräten**: Die Karten- und Inhaltsansichten nutzen den Bildschirm auf Smartphones vollflächig bis unter die Statusleiste.
- 🧭 **Flexible Navigation**: Menüpunkte lassen sich für Smartphones und Desktop getrennt sortieren und anpassen.
- 🤖 **Reisotor-Roboter**: Ein animiertes Maskottchen begleitet dich beim Login, Passwort-Ändern und bei App-Updates.
- 🌐 **Interaktive Produktvorstellung**: Die öffentliche Landingpage stellt zentrale Funktionen wie Routenplanung, Ortssuche und Reisekasse anschaulich beim Scrollen vor.

### Datenschutz und Sicherheit

- 🔒 **Geschützte Bilder und Anhänge**: Hochgeladene Urlaubsfotos und Dokumente sind nur noch für angemeldete Teilnehmer des jeweiligen Urlaubs zugänglich.
- 🖼️ **Datenschutz bei externen Bildern**: Aus der Bildersuche ausgewählte Titelbilder werden auf dem eigenen Server zwischengespeichert, damit keine IP-Adressen an Drittanbieter übertragen werden.
- ⚖️ **Datenschutzerklärung und Impressum**: Öffentliche, anpassbare Rechtstexte sind direkt in der App und auf der Startseite integriert.

### Einstellungen und Synchronisation

- ⚙️ **Konto-Synchronisation**: Persönliche Farbakzente, Darstellungsmodi und Navigationseinstellungen werden am Benutzerkonto gespeichert und geräteübergreifend synchronisiert.
- 🌈 **Farbakzente zur Auswahl**: Wähle aus 24 vorbereiteten Farbtönen deinen persönlichen Farbakzent für die Benutzeroberfläche.
- 🔄 **Erweiterte Offline-Synchronisation**: Ausstehende Änderungen sind detailliert einsehbar, werden parallel übertragen und bei Versionsupdates automatisch migriert.
- ↩️ **Auf Standard zurücksetzen**: Alle Darstellungs- und Layout-Optionen lassen sich mit einem Klick auf die Standardwerte zurücksetzen.

### Demo und Feedback

- 📬 **Integriertes Feedback-System**: Fehlermeldungen und Vorschläge können direkt aus der App an GitHub übermittelt werden – auch von selbst gehosteten Instanzen ohne eigenen API-Token.
- 🧪 **Aktuelle Online-Demo**: Die öffentliche Demo startet automatisch mit aktuellen Reisedaten in der nahen Zukunft zum unverbindlichen Ausprobieren.

### Weitere Verbesserungen und Fehlerbehebungen

- 🛡️ **Schutz vor Datenverlust**: Dialoge mit ungespeicherten Änderungen warnen vor dem Schließen; Entwürfe können gezielt weiterbearbeitet oder verworfen werden.
- ⏳ **Datei-Uploads**: Das Hochladen von Fotos und Dokumenten zeigt einen Fortschrittsbalken und lässt sich bei Bedarf abbrechen.
- 🗑️ **Wiederherstellen per Benachrichtigung**: Nach dem Löschen von Einträgen erlaubt ein direkter Button in der Erfolgsmeldung das sofortige Rückgängigmachen.
- 🔗 **Direktlinks zu Reisen**: Urlaube können direkt über eindeutige URLs aufgerufen und geteilt werden.
- ♿ **Barrierefreiheit**: Verbesserte semantische Überschriftenstruktur und optimierte Tastaturbedienung in Auswahllisten.
- 🌊 **Flüssige Animationen**: Sanftes Ein- und Ausklappen von Kärtchen und geschmeidige Listenübergänge.
- 🚨 **Transparente Fehlerdiagnose**: Verständliche Hinweise bei Verbindungsproblemen mit technischer Diagnoseansicht und 1-Klick-Fehlermeldung.

## [1.3.0] - 2026-08-22

- Interne Verbesserungen.

## [1.2.3] - 2026-08-22

- Interne Verbesserungen.

## [1.2.2] - 2026-08-22

- Interne Verbesserungen.

## [1.2.1] - 2026-08-22

- Fix: "Demo zurücksetzen" in der öffentlichen Demo-Version führt nicht mehr zu einer 404-Fehlerseite.

## [1.2.0] - 2026-08-22

- Schatten bei den Menüpunkten in den Auswahl-Menüs der Karte entfernt (fiel v. a. auf dem iPhone auf).
- Das Info-Symbol neben der "Spots"-Überschrift ist jetzt gut erkennbar statt fast unsichtbar.
- Neu: eine Marketing-Landingpage stellt Reisotor jetzt öffentlich vor und erklärt, wofür die App gedacht ist.
- Über die Landingpage lässt sich eine Demo-Version ohne eigene Anmeldung und ohne echtes Backend ausprobieren – mit Beispieldaten, nichts wird dauerhaft gespeichert.
- Die Anmeldeseite zeigt jetzt ebenfalls einen Copyright-Hinweis und einen Link zum Quellcode, auch ohne Login sichtbar.
- Das Notizfeld bei Spots und Touren ist jetzt wieder normal groß statt unnötig riesig – groß bleibt es weiterhin dort, wo Text die Hauptsache ist (Tagebuch, Notizen).
- Die Zahl im roten Benachrichtigungs-Symbol ist jetzt sauber zentriert.
- Neuer Hinweis oben im Kopfbereich zeigt, dass sich Reisotor als App installieren lässt - lässt sich wegklicken und erscheint danach nicht mehr.
- Ein Klick öffnet eine kurze, auf das eigene Gerät/Browser zugeschnittene Installationsanleitung samt Erklärung der Vorteile; auch jederzeit im Profil unter "Über" aufrufbar.
- Den Button "Neue Fahrt/Flug" in der Touren-Ansicht entfernt – Transportmittel legt man jetzt über den Haken „Transportmittel“ im normalen „Neue Tour“-Dialog an.
- Der Status-Badge einer Tour überlagert nicht mehr den Bearbeiten-Button.
- Fix: Spots im Tagebuch-Formular zuordnen legt nicht mehr heimlich eine neue Tour an – die Touren-Liste bleibt dadurch übersichtlich.
- Zugeordnete Touren/Spots werden beim Speichern eines Tagebucheintrags jetzt automatisch als "gemacht" markiert, mit dem Datum des Eintrags.
- Neuer Button "Tag auf Karte anzeigen" bei jedem Tagebucheintrag.
- Schatten bei den Spot-Einträgen im Tagebuch-Zuordnen-Dialog entfernt.
- Störende, zu eng aneinanderklebende Schatten in der Spots-Liste beim Anlegen/Bearbeiten einer Tour entfernt.
- Den überflüssigen "Hinzufügen"-Button beim Zuordnen einer Tour im Spot-Formular entfernt – Enter oder Klick auf einen Vorschlag reicht jetzt aus.
- Die unschönen Schlagschatten an den Einträgen im Urlaub-Auswahlmenü wurden entfernt.
- Neuen Urlaub anlegen läuft jetzt als kurzer Assistent mit einzelnen Schritten statt einem langen Formular auf einmal.
- Der Standort-Schritt erklärt jetzt, wofür er verwendet wird, und lässt sich wie alle optionalen Schritte überspringen und später nachholen.
- Im Standort-Menü der Karte lässt sich jetzt auch zum Standort anderer Mitreisender springen, sofern diese ihn gerade teilen.

## [1.1.0] - 2026-08-21

- Neu: Versionierung nach Semver, Releases lassen sich jetzt gezielt auf die Produktion bringen (vorher landete jede Änderung an main automatisch auch auf der Produktion).
- Neu: Der "Über"-Bereich im Profil zeigt jetzt, was sich in der aktuellen Version geändert hat, einen Link zum GitHub-Repository sowie einen Hinweis, wo und wie die App gehostet wird.
