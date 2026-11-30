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
  'An- & Abreise',
  'Mobilität vor Ort',
  'Essen & Trinken',
  'Supermarkt & Lebensmittel',
  'Aktivitäten & Ausflüge',
  'Shopping & Souvenirs',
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

export const DEFAULT_SPOT_EXPENSE_CATEGORY = 'Aktivitäten & Ausflüge';

export const SPOT_TO_EXPENSE_CATEGORY_MAP: Record<string, string> = {
  unterkunft: 'Unterkunft',
  campingplatz: 'Unterkunft',
  flughafen: 'An- & Abreise',
  bahnhof: 'Mobilität vor Ort',
  busbahnhof: 'Mobilität vor Ort',
  hafen: 'Mobilität vor Ort',
  tankstelle: 'Mobilität vor Ort',
  raststätte: 'Mobilität vor Ort',
  parkplatz: 'Mobilität vor Ort',
  restaurant: 'Essen & Trinken',
  café: 'Essen & Trinken',
  bäckerei: 'Essen & Trinken',
  eiscafé: 'Essen & Trinken',
  bar: 'Essen & Trinken',
  kneipe: 'Essen & Trinken',
  club: 'Essen & Trinken',
  nachtleben: 'Essen & Trinken',
  supermarkt: 'Supermarkt & Lebensmittel',
  museum: 'Aktivitäten & Ausflüge',
  sehenswürdigkeit: 'Aktivitäten & Ausflüge',
  'kirche & tempel': 'Aktivitäten & Ausflüge',
  'bibliothek & buchhandlung': 'Aktivitäten & Ausflüge',
  'theater & bühne': 'Aktivitäten & Ausflüge',
  kino: 'Aktivitäten & Ausflüge',
  natur: 'Aktivitäten & Ausflüge',
  aussichtspunkt: 'Aktivitäten & Ausflüge',
  wanderweg: 'Aktivitäten & Ausflüge',
  'park & garten': 'Aktivitäten & Ausflüge',
  strand: 'Aktivitäten & Ausflüge',
  'wellness & therme': 'Aktivitäten & Ausflüge',
  ausflugsziel: 'Aktivitäten & Ausflüge',
  aktivität: 'Aktivitäten & Ausflüge',
  'zoo & tierpark': 'Aktivitäten & Ausflüge',
  spielplatz: 'Aktivitäten & Ausflüge',
  'sport & fitness': 'Aktivitäten & Ausflüge',
  shop: 'Shopping & Souvenirs',
  apotheke: 'Sonstiges',
  'krankenhaus & klinik': 'Sonstiges',
  gesundheit: 'Sonstiges',
  'geldautomat & bank': 'Sonstiges',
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
