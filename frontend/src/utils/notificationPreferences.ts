import { IconMapPin, IconRocket, IconUsers } from '@tabler/icons-vue';
import { SECTION_ICON_DEFS } from './sectionIcons';
import type { IconDef } from './icon';

// Aktivitäts-Domänen (recordActivity()) plus 'version' für neue App-Releases.
// 'departure' lebt seit #1029 im eigenen Erinnerungs-Subsystem (SettingsRemindersCard.vue).
export const NOTIFICATION_DOMAINS = [
  'schedule',
  'members',
  'version',
  'budget',
  'ideas',
  'spots',
  'diary',
  'photos',
  'notes',
  'packing',
  'shopping',
  'todos',
] as const;
export type NotificationDomain = (typeof NOTIFICATION_DOMAINS)[number];

export type NotificationPreferences = Record<NotificationDomain, boolean> & {
  activity_updates?: boolean;
};

interface DomainMeta {
  label: string;
  icon: IconDef;
}

const MEMBERS_ICON: IconDef = { id: 'users', emoji: '👥', outline: IconUsers };
const VERSION_ICON: IconDef = { id: 'rocket', emoji: '🚀', outline: IconRocket };
const SPOT_ICON: IconDef = { id: 'map-pin', emoji: '📍', outline: IconMapPin };

// Icons wiederverwenden statt neu erfinden (siehe DESIGN.md): die meisten kommen 1:1 aus
// sectionIcons.ts (SECTION_ICON_DEFS); spots/members/version haben dort keinen eigenen Eintrag
// (Spots/Touren teilen sich dort ein gemeinsames "Karte"-Icon, Mitglieder/Versionen haben keinen
// Nav-Punkt) - hier stattdessen dieselben IconDefs wie in SettingsRemindersCard.vue (📍) bzw. die
// anderswo in der App etablierten Motive (👥 users, 🚀 rocket).
export const NOTIFICATION_DOMAIN_META: Record<NotificationDomain, DomainMeta> = {
  schedule: { label: 'Kalender', icon: SECTION_ICON_DEFS.calendar },
  members: { label: 'Mitglieder', icon: MEMBERS_ICON },
  version: { label: 'Neue Versionen', icon: VERSION_ICON },
  budget: { label: 'Budget', icon: SECTION_ICON_DEFS.budget },
  ideas: { label: 'Touren', icon: SECTION_ICON_DEFS.excursions },
  spots: { label: 'Spots', icon: SPOT_ICON },
  diary: { label: 'Tagebuch', icon: SECTION_ICON_DEFS.diary },
  photos: { label: 'Fotos', icon: SECTION_ICON_DEFS.photos },
  notes: { label: 'Notizen', icon: SECTION_ICON_DEFS.notes },
  packing: { label: 'Packliste', icon: SECTION_ICON_DEFS.packing },
  shopping: { label: 'Einkaufsliste', icon: SECTION_ICON_DEFS.shopping },
  todos: { label: 'ToDos', icon: SECTION_ICON_DEFS.todo },
};

// Drei Wichtigkeits-Stufen ("Tiers"), aus denen sich die vier Komplett-Level ableiten - kein
// eigener "Level"-Zustand nötig, ein Level ist nur eine bestimmte An/Aus-Kombination dieser
// Domänen. "chatty" sind die Listen, deren Einträge oft einzeln angehakt werden (Hauptquelle vieler
// Pushes) - die bleiben bei "Ausgewogen" bewusst aus, aber einzeln zuschaltbar.
const ESSENTIAL: NotificationDomain[] = ['schedule', 'members', 'version'];
const NORMAL: NotificationDomain[] = ['budget', 'ideas', 'spots', 'diary', 'photos', 'notes'];
const _CHATTY: NotificationDomain[] = ['packing', 'shopping', 'todos'];

export type NotificationLevel = 'essential' | 'balanced' | 'all';

function presetFor(domains: NotificationDomain[]): NotificationPreferences {
  const enabled = new Set(domains);
  return {
    ...Object.fromEntries(NOTIFICATION_DOMAINS.map((domain) => [domain, enabled.has(domain)])),
    activity_updates: true,
  } as NotificationPreferences;
}

export const NOTIFICATION_LEVEL_PRESETS: Record<NotificationLevel, NotificationPreferences> = {
  essential: presetFor(ESSENTIAL),
  balanced: presetFor([...ESSENTIAL, ...NORMAL]),
  all: presetFor(NOTIFICATION_DOMAINS as unknown as NotificationDomain[]),
};

export const NOTIFICATION_LEVEL_OPTIONS: { value: NotificationLevel; label: string }[] = [
  { value: 'essential', label: 'Nötigste' },
  { value: 'balanced', label: 'Ausgewogen' },
  { value: 'all', label: 'Alles' },
];

/** Vergleicht die aktuellen Präferenzen exakt gegen die drei Presets - passt keins, ist die
 *  Auswahl "individuell angepasst" (die Level-Segmented-Control zeigt dann bewusst keinen aktiven
 *  Zustand). */
export function matchingLevel(prefs: NotificationPreferences): NotificationLevel | null {
  for (const level of Object.keys(NOTIFICATION_LEVEL_PRESETS) as NotificationLevel[]) {
    const preset = NOTIFICATION_LEVEL_PRESETS[level];
    const domainsMatch = NOTIFICATION_DOMAINS.every((domain) => prefs[domain] === preset[domain]);
    const updatesMatch = (prefs.activity_updates ?? true) === (preset.activity_updates ?? true);

    if (domainsMatch && updatesMatch) {
      return level;
    }
  }

  return null;
}
