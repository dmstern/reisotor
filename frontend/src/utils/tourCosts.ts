import type { Excursion, Spot } from '../api/types';

const CENTS_PER_EURO = 100;

export interface TourCostItem {
  key: string;
  label: string;
  sublabel: string | null;
  amount: number;
  inBudget: boolean;
  transportType?: string | null;
  spotCategory?: string | null;
}

export interface ExcludedAccommodationCost {
  id: number;
  title: string;
  amount: number;
}

export interface TourCostSummary {
  legItems: TourCostItem[];
  spotItems: TourCostItem[];
  excludedAccommodations: ExcludedAccommodationCost[];
  excludedAccommodationCount: number;
  legsTotal: number;
  spotsTotal: number;
  totalAmount: number;
  hasCosts: boolean;
}

function isPositiveAmount(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function roundCurrency(value: number): number {
  return Math.round(value * CENTS_PER_EURO) / CENTS_PER_EURO;
}

/**
 * Formatiert einen Euro-Betrag im deutschen Format (z. B. "12,50 €").
 */
export function formatEuroAmount(amount: number): string {
  return `${amount.toFixed(2).replace('.', ',')}\u00A0€`;
}

function buildLegCostItem(
  leg: NonNullable<Excursion['legs']>[number],
  index: number,
  spotById: Map<number, Spot>
): TourCostItem | null {
  if (!isPositiveAmount(leg.amount)) {
    return null;
  }

  const fromTitle = spotById.get(leg.from_spot_id)?.title;
  const toTitle = spotById.get(leg.to_spot_id)?.title;
  const hasRouteTitles = Boolean(fromTitle && toTitle);
  const label = hasRouteTitles
    ? `${fromTitle} → ${toTitle}`
    : leg.transport_type || `Weg ${index + 1}`;
  const sublabel = hasRouteTitles ? leg.transport_type || null : null;

  return {
    key: `leg-${leg.id ?? index}`,
    label,
    sublabel,
    amount: leg.amount,
    inBudget: Boolean(leg.budget_expense_id != null || leg.paid_by_user_id != null),
    transportType: leg.transport_type ?? null,
  };
}

function buildLegacyLegCostItem(
  excursion: Pick<
    Excursion,
    | 'title'
    | 'spot_ids'
    | 'legs'
    | 'amount'
    | 'paid_by_user_id'
    | 'budget_expense_id'
    | 'transport_type'
  >,
  spotById: Map<number, Spot>
): TourCostItem | null {
  if (!isPositiveAmount(excursion.amount)) {
    return null;
  }

  const spotIds = excursion.spot_ids ?? [];
  const firstSpot = spotIds.length >= 2 ? spotById.get(spotIds[0]) : undefined;
  const lastSpot = spotIds.length >= 2 ? spotById.get(spotIds[spotIds.length - 1]) : undefined;
  const hasEndpoints = Boolean(firstSpot && lastSpot);

  return {
    key: 'excursion-legacy',
    label: hasEndpoints
      ? `${firstSpot!.title} → ${lastSpot!.title}`
      : excursion.transport_type || excursion.title,
    sublabel: hasEndpoints ? excursion.transport_type || null : null,
    amount: excursion.amount,
    inBudget: Boolean(excursion.budget_expense_id != null || excursion.paid_by_user_id != null),
    transportType: excursion.transport_type ?? null,
  };
}

function collectLegCostItems(
  excursion: Pick<
    Excursion,
    | 'title'
    | 'spot_ids'
    | 'legs'
    | 'amount'
    | 'paid_by_user_id'
    | 'budget_expense_id'
    | 'transport_type'
  >,
  spotById: Map<number, Spot>
): TourCostItem[] {
  const legs = excursion.legs ?? [];

  if (legs.length > 0) {
    return legs
      .map((leg, index) => buildLegCostItem(leg, index, spotById))
      .filter((item): item is TourCostItem => item !== null);
  }

  const legacyItem = buildLegacyLegCostItem(excursion, spotById);
  return legacyItem ? [legacyItem] : [];
}

/**
 * Aggregiert alle Kosten einer Tour aus ihren Wegen (inkl. Legacy-Fallback ohne Legs)
 * und ihren deduplizierten Nicht-Unterkunfts-Spots.
 */
export function summarizeTourCosts(
  excursion: Pick<
    Excursion,
    | 'title'
    | 'spot_ids'
    | 'legs'
    | 'amount'
    | 'paid_by_user_id'
    | 'budget_expense_id'
    | 'transport_type'
  >,
  stations: Spot[]
): TourCostSummary {
  const spotById = new Map(stations.map((spot) => [spot.id, spot]));
  const legItems = collectLegCostItems(excursion, spotById);
  const spotItems: TourCostItem[] = [];
  const excludedAccommodations: ExcludedAccommodationCost[] = [];
  const seenSpotIds = new Set<number>();

  for (const spotId of excursion.spot_ids ?? []) {
    if (seenSpotIds.has(spotId)) {
      continue;
    }

    seenSpotIds.add(spotId);
    const spot = spotById.get(spotId);

    if (!spot || !isPositiveAmount(spot.amount)) {
      continue;
    }

    if (spot.category === 'Unterkunft') {
      excludedAccommodations.push({
        id: spot.id,
        title: spot.title,
        amount: spot.amount,
      });
      continue;
    }

    spotItems.push({
      key: `spot-${spot.id}`,
      label: spot.title,
      sublabel: spot.category || null,
      amount: spot.amount,
      inBudget: Boolean(spot.budget_expense_id != null || spot.paid_by_user_id != null),
      spotCategory: spot.category ?? null,
    });
  }

  const legsTotal = roundCurrency(legItems.reduce((sum, item) => sum + item.amount, 0));
  const spotsTotal = roundCurrency(spotItems.reduce((sum, item) => sum + item.amount, 0));
  const totalAmount = roundCurrency(legsTotal + spotsTotal);

  return {
    legItems,
    spotItems,
    excludedAccommodations,
    excludedAccommodationCount: excludedAccommodations.length,
    legsTotal,
    spotsTotal,
    totalAmount,
    hasCosts: totalAmount > 0,
  };
}
