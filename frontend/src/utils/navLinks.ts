import { SECTION_ICON_DEFS } from './sectionIcons';
import { ACTION_ICONS } from './actionIcons';
import { ACCOMMODATION_ICON } from './dashboardTiles';
import type { IconDef } from './icon';
import type { LiveDomain } from '../stores/liveSync';

export interface NavLinkDef {
  key: string;
  to: string;
  label: string;
  icon: IconDef;
  domain?: LiveDomain;
  domains?: LiveDomain[];
  defaultVisible?: boolean;
  defaultVisibleMobile?: boolean;
}

// Registry der konfigurierbaren NavBar-Einträge (siehe stores/navConfig.ts, SettingsView.vue) -
// "Übersicht" (Dashboard) ist bewusst NICHT Teil dieser Liste, sie bleibt als fixer, nicht
// ausblendbarer/verschiebbarer erster Eintrag direkt in NavBar.vue (zentraler Einstiegspunkt der
// App). Reihenfolge hier ist nur der Fallback-Default für neue Installationen bzw. neu
// hinzukommende Einträge - die tatsächliche Anzeige-Reihenfolge kommt aus navConfig.ts.
export const NAV_LINKS: NavLinkDef[] = [
  {
    key: 'listen',
    to: '/listen',
    label: 'Listen',
    icon: SECTION_ICON_DEFS.todo,
    domains: ['packing', 'shopping', 'todos'],
  },
  // domains statt domain: ExcursionsView.vue bündelt Spots, Touren (ideas) UND seit #175 auch Reise
  // (travel, eingebettet als TravelSection.vue statt eigener NavBar-Punkt/Route) - alle drei Domänen
  // müssen den Nav-Punkt auslösen können (siehe auch ExcursionsView.vue's markSeen()-Aufrufe).
  {
    key: 'excursions',
    to: '/excursions',
    label: 'Karte',
    icon: SECTION_ICON_DEFS.map,
    domains: ['spots', 'ideas'],
  },
  {
    key: 'travel',
    to: '/travel',
    label: 'An-/Abreise',
    icon: SECTION_ICON_DEFS.travel,
    domains: ['ideas'],
    defaultVisibleMobile: false,
  },
  {
    key: 'accommodation',
    to: '/accommodation',
    label: 'Unterkunft',
    icon: ACCOMMODATION_ICON,
    domains: ['spots'],
  },
  {
    key: 'budget',
    to: '/budget',
    label: 'Budget',
    icon: SECTION_ICON_DEFS.budget,
    domain: 'budget',
  },
  { key: 'diary', to: '/diary', label: 'Tagebuch', icon: SECTION_ICON_DEFS.diary, domain: 'diary' },
  {
    key: 'photos',
    to: '/photos',
    label: 'Fotos',
    icon: SECTION_ICON_DEFS.photos,
    domain: 'photos',
  },
  {
    key: 'notes',
    to: '/notes',
    label: 'Notizen',
    icon: SECTION_ICON_DEFS.notes,
    domain: 'notes',
    defaultVisibleMobile: false,
  },
  {
    key: 'trash',
    to: '/trash',
    label: 'Papierkorb',
    icon: ACTION_ICONS.delete,
    defaultVisible: false,
    defaultVisibleMobile: false,
  },
];
