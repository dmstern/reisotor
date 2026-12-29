import { assignCategoryColors } from './categoryColors';

// Feste, deterministische Farbzuordnung je Dashboard-Kachel (dataviz-Skill: kategoriale Identität,
// fixe Reihenfolge statt gewürfelter Farben) – dieselbe validierte Palette wie überall sonst in der
// App. Aus DashboardView.vue extrahiert, damit NavBar.vue (siehe NAV_LINK_COLORS unten) dieselben
// Farben für Budget/Reise/Tagebuch/Notizen wiederverwenden kann, statt eine zweite, potenziell
// abweichende Zuordnung für dieselben Konzepte zu erfinden.
export const WIDGET_COLORS = assignCategoryColors([
  'accommodation',
  'budget',
  'diary',
  'notes',
  'packing',
  'schedule',
  'shopping',
  'todo',
  'travel',
]);

// Eigene feste Farbe für „Karte & Touren“ (identisch mit dem Karte-Eintrag in NAV_LINK_COLORS),
// bewusst außerhalb von assignCategoryColors(), damit bestehende Kachelfarben stabil bleiben.
export const EXCURSIONS_TILE_COLOR = '#008300';

// Eigene feste Farbe für das Foto-Album (bewusst außerhalb von assignCategoryColors(), damit
// bestehende Kachelfarben nicht alphabetisch neu verschoben werden).
export const PHOTOS_TILE_COLOR = '#0891b2';

// Eigene feste Farbe statt Teil der WIDGET_COLORS-Zuweisung oben: der Sicherheits-Check ist ein
// reines Spaß-Gimmick, kein echtes Inhalts-Widget – über die kategoriale Palette laufen zu lassen
// würde bei jeder künftigen Erweiterung dieser Liste die Farben der ECHTEN Widgets mitverschieben
// (assignCategoryColors sortiert alphabetisch neu). Teal passend zum Reisotor-Roboter-Logo.
export const SECURITY_TILE_COLOR = '#4FB3A9';

// Eigene feste Farbe für den Papierkorb (gelöschte/archivierte Objekte): dezentes Schiefergrau.
export const TRASH_TILE_COLOR = '#8c8c8c';

// Alpha-Hex-Suffix für den farbigen Dropshadow der Dashboard-Kacheln (z. B. '70' für ~44 %,
// '26' für ~15 %, '0d' für ~5 %). Zentral konfigurierbar, um die Opazität aller
// Kachel-Dropshadows an einer Stelle anpassen zu können.
export const TILE_SHADOW_ALPHA = '60';

// Analoge Farbzuordnung für die NavBar (siehe stores/iconStyle.ts's navColored-Einstellung,
// components/NavBar.vue) - bewusst eine EIGENE assignCategoryColors()-Zuweisung statt WIDGET_COLORS
// direkt mit den Nav-Keys wiederzuverwenden (die Nav-Linkliste hat einen anderen, kleineren
// Schlüsselsatz - 'listen' bündelt z. B. packing/shopping/todo - eine gemeinsame Zuweisung würde die
// bestehenden, eingespielten Dashboard-Kachelfarben verschieben, sobald neue Keys dazukommen, da
// assignCategoryColors() alphabetisch neu sortiert). Für Konzepte, die es in beiden Listen gibt
// (Budget/Reise/Tagebuch/Notizen), wird trotzdem bewusst exakt dieselbe WIDGET_COLORS-Farbe
// übernommen statt eine zweite, abweichende zuzuweisen - dieselbe Kategorie soll app-weit dieselbe
// Farbe tragen.
export const NAV_LINK_COLORS = new Map<string, string>([
  ['dashboard', '#2a78d6'],
  ['calendar', WIDGET_COLORS.get('schedule')!],
  ['listen', '#e87ba4'],
  ['excursions', EXCURSIONS_TILE_COLOR],
  ['travel', WIDGET_COLORS.get('travel')!],
  ['accommodation', WIDGET_COLORS.get('accommodation')!],
  ['budget', WIDGET_COLORS.get('budget')!],
  ['diary', WIDGET_COLORS.get('diary')!],
  ['photos', PHOTOS_TILE_COLOR],
  ['notes', WIDGET_COLORS.get('notes')!],
  ['trash', TRASH_TILE_COLOR],
]);
