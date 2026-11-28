export const STANDARD_SPOT_CATEGORIES: string[] = [
  'Restaurant',
  'Café',
  'Ausflugsziel',
  'Shop',
  'Museum',
  'Aktivität',
  'Sehenswürdigkeit',
  'Strand',
  'Natur',
  'Aussichtspunkt',
  'Wanderweg',
  'Bar',
  'Kneipe',
  'Club',
  'Nachtleben',
  'Supermarkt',
  'Bäckerei',
  'Apotheke',
  'Tankstelle',
  'Flughafen',
  'Bahnhof',
  'Busbahnhof',
  'Hafen',
  'Raststätte',
  'Zuhause',
  'Unterkunft',
  'Park & Garten',
  'Zoo & Tierpark',
  'Spielplatz',
  'Kirche & Tempel',
  'Theater & Bühne',
  'Kino',
  'Eiscafé',
  'Bibliothek & Buchhandlung',
  'Krankenhaus & Klinik',
  'Gesundheit',
  'Agentur',
  'Unternehmen',
  'Sport & Fitness',
  'Wellness & Therme',
  'Campingplatz',
  'Parkplatz',
  'Geldautomat & Bank',
];

export const STANDARD_EXPENSE_CATEGORIES: string[] = [
  'Unterkunft',
  'Essen & Trinken',
  'Supermarkt & Lebensmittel',
  'Transport',
  'Flug & Anreise',
  'Mietwagen & Roller',
  'Tanken & Laden',
  'Maut & Vignetten',
  'Parken & Stellplatz',
  'Aktivitäten & Spaß',
  'Kultur & Sehenswürdigkeiten',
  'Tickets & Events',
  'Natur & Nationalparks',
  'Strand & Wasser',
  'Nachtleben & Bars',
  'Shopping & Mode',
  'Souvenirs',
  'Wellness & Entspannung',
  'Gesundheit & Apotheke',
  'Kurtaxe & Gebühren',
  'Trinkgelder',
  'SIM-Karte & Internet',
  'Versicherungen & Schutz',
  'Ausrüstung & Outdoor',
  'Wäsche & Reinigung',
  'Sonstiges',
];

export const STANDARD_PACKING_CATEGORIES: string[] = [
  'Kleidung',
  'Elektronik',
  'Dokumente',
  'Kosmetik & Gesundheit',
  'Sonstiges',
];

export const STANDARD_CATEGORIES_BY_TYPE: Record<string, string[]> = {
  spot: STANDARD_SPOT_CATEGORIES,
  expense: STANDARD_EXPENSE_CATEGORIES,
  packing: STANDARD_PACKING_CATEGORIES,
};

export const DEFAULT_SPOT_EXPENSE_CATEGORY = 'Aktivitäten & Spaß';

export const SPOT_TO_EXPENSE_CATEGORY_MAP: Record<string, string> = {
  unterkunft: 'Unterkunft',
  campingplatz: 'Unterkunft',
  restaurant: 'Essen & Trinken',
  café: 'Essen & Trinken',
  bäckerei: 'Essen & Trinken',
  eiscafé: 'Essen & Trinken',
  supermarkt: 'Supermarkt & Lebensmittel',
  bar: 'Nachtleben & Bars',
  kneipe: 'Nachtleben & Bars',
  club: 'Nachtleben & Bars',
  nachtleben: 'Nachtleben & Bars',
  museum: 'Kultur & Sehenswürdigkeiten',
  sehenswürdigkeit: 'Kultur & Sehenswürdigkeiten',
  'kirche & tempel': 'Kultur & Sehenswürdigkeiten',
  'bibliothek & buchhandlung': 'Kultur & Sehenswürdigkeiten',
  'theater & bühne': 'Tickets & Events',
  kino: 'Tickets & Events',
  natur: 'Natur & Nationalparks',
  aussichtspunkt: 'Natur & Nationalparks',
  wanderweg: 'Natur & Nationalparks',
  'park & garten': 'Natur & Nationalparks',
  strand: 'Strand & Wasser',
  'wellness & therme': 'Wellness & Entspannung',
  shop: 'Shopping & Mode',
  apotheke: 'Gesundheit & Apotheke',
  'krankenhaus & klinik': 'Gesundheit & Apotheke',
  gesundheit: 'Gesundheit & Apotheke',
  tankstelle: 'Tanken & Laden',
  raststätte: 'Tanken & Laden',
  parkplatz: 'Parken & Stellplatz',
  flughafen: 'Flug & Anreise',
  bahnhof: 'Transport',
  busbahnhof: 'Transport',
  hafen: 'Transport',
  ausflugsziel: 'Aktivitäten & Spaß',
  aktivität: 'Aktivitäten & Spaß',
  'zoo & tierpark': 'Aktivitäten & Spaß',
  spielplatz: 'Aktivitäten & Spaß',
  'sport & fitness': 'Aktivitäten & Spaß',
};

export function mapSpotCategoryToExpenseCategory(spotCategory?: string | null): string {
  const trimmed = spotCategory?.trim().toLowerCase();

  if (!trimmed) {
    return DEFAULT_SPOT_EXPENSE_CATEGORY;
  }

  return SPOT_TO_EXPENSE_CATEGORY_MAP[trimmed] ?? DEFAULT_SPOT_EXPENSE_CATEGORY;
}

export function findStandardCategory(type: string, name: string): string | undefined {
  const standards = STANDARD_CATEGORIES_BY_TYPE[type] || [];
  const trimmed = name?.trim().toLowerCase();

  if (!trimmed) {
    return undefined;
  }

  return standards.find((category) => category.toLowerCase() === trimmed);
}
