import { describe, it, expect } from 'vitest';
import type { Excursion, Spot } from '../api/types';
import { formatEuroAmount, summarizeTourCosts } from './tourCosts';

function makeSpot(overrides: Partial<Spot> & { id: number; title: string }): Spot {
  return {
    trip_id: 1,
    image_url: null,
    category: 'Sehenswürdigkeit',
    note: null,
    note_format: 'text',
    maps_link: null,
    lat: null,
    lng: null,
    created_by: 1,
    is_home: 0,
    address: null,
    start_date: null,
    end_date: null,
    checkin: null,
    checkout: null,
    contact: null,
    amount: null,
    paid_by_user_id: null,
    budget_expense_id: null,
    done: 0,
    ...overrides,
  };
}

function makeExcursion(overrides: Partial<Excursion> = {}): Excursion {
  return {
    id: 1,
    trip_id: 1,
    title: 'Stadtrundgang',
    image_url: null,
    note: null,
    note_format: 'text',
    date: null,
    created_by: 1,
    spot_ids: [],
    legs: [],
    done: 0,
    role: null,
    transport_type: null,
    departure_time: null,
    arrival_time: null,
    checkin_info: null,
    amount: null,
    paid_by_user_id: null,
    luggage: null,
    seat: null,
    ticket_link: null,
    budget_expense_id: null,
    ...overrides,
  };
}

describe('tourCosts', () => {
  it('formats euro amounts in German locale style', () => {
    expect(formatEuroAmount(12.5)).toBe('12,50\u00A0€');
    expect(formatEuroAmount(0)).toBe('0,00\u00A0€');
  });

  it('aggregates leg costs and deduplicated non-accommodation spot costs', () => {
    const hotel = makeSpot({
      id: 1,
      title: 'Hotel Zentrum',
      category: 'Unterkunft',
      amount: 240,
      paid_by_user_id: 1,
      budget_expense_id: 501,
    });
    const museum = makeSpot({
      id: 2,
      title: 'Kunstmuseum',
      category: 'Museum',
      amount: 18.5,
      paid_by_user_id: 1,
      budget_expense_id: 502,
    });
    const concert = makeSpot({
      id: 3,
      title: 'Konzertsaal',
      category: 'Theater & Bühne',
      amount: 45,
    });

    const excursion = makeExcursion({
      spot_ids: [1, 2, 3, 2, 1],
      legs: [
        {
          id: 11,
          position: 0,
          from_spot_id: 1,
          to_spot_id: 2,
          transport_type: 'U-Bahn',
          amount: 3.4,
          paid_by_user_id: 1,
          budget_expense_id: 601,
        },
        {
          id: 12,
          position: 1,
          from_spot_id: 2,
          to_spot_id: 3,
          transport_type: 'zu Fuß',
          amount: 0,
        },
        {
          id: 13,
          position: 2,
          from_spot_id: 3,
          to_spot_id: 1,
          transport_type: 'Taxi',
          amount: 14.1,
        },
      ],
    });

    const summary = summarizeTourCosts(excursion, [hotel, museum, concert]);

    expect(summary.hasCosts).toBe(true);
    expect(summary.legsTotal).toBe(17.5);
    expect(summary.spotsTotal).toBe(63.5);
    expect(summary.totalAmount).toBe(81);
    expect(summary.legItems).toHaveLength(2);
    expect(summary.legItems[0]).toMatchObject({
      label: 'Hotel Zentrum → Kunstmuseum',
      sublabel: 'U-Bahn',
      amount: 3.4,
      inBudget: true,
    });
    expect(summary.legItems[1]).toMatchObject({
      label: 'Konzertsaal → Hotel Zentrum',
      sublabel: 'Taxi',
      amount: 14.1,
      inBudget: false,
    });
    expect(summary.spotItems).toHaveLength(2);
    expect(summary.spotItems.map((item) => item.label)).toEqual(['Kunstmuseum', 'Konzertsaal']);
    expect(summary.spotItems[0].inBudget).toBe(true);
    expect(summary.spotItems[1].inBudget).toBe(false);
    expect(summary.excludedAccommodationCount).toBe(1);
    expect(summary.excludedAccommodations).toEqual([
      { id: 1, title: 'Hotel Zentrum', amount: 240 },
    ]);
  });

  it('falls back to legacy excursion.amount when no legs exist', () => {
    const start = makeSpot({ id: 10, title: 'Berlin Hbf', category: 'Bahnhof' });
    const end = makeSpot({ id: 11, title: 'München Hbf', category: 'Bahnhof' });
    const excursion = makeExcursion({
      title: 'ICE nach München',
      role: 'arrival',
      transport_type: 'Zug',
      spot_ids: [10, 11],
      legs: [],
      amount: 79.9,
      paid_by_user_id: 2,
      budget_expense_id: 77,
    });

    const summary = summarizeTourCosts(excursion, [start, end]);

    expect(summary.hasCosts).toBe(true);
    expect(summary.legsTotal).toBe(79.9);
    expect(summary.totalAmount).toBe(79.9);
    expect(summary.legItems).toEqual([
      {
        key: 'excursion-legacy',
        label: 'Berlin Hbf → München Hbf',
        sublabel: 'Zug',
        amount: 79.9,
        inBudget: true,
        transportType: 'Zug',
      },
    ]);
  });

  it('returns hasCosts false when only accommodation costs or zero amounts exist', () => {
    const hotel = makeSpot({ id: 1, title: 'Hotel', category: 'Unterkunft', amount: 199 });
    const park = makeSpot({ id: 2, title: 'Stadtpark', category: 'Park & Garten', amount: 0 });
    const excursion = makeExcursion({
      spot_ids: [1, 2],
      legs: [{ id: 1, position: 0, from_spot_id: 1, to_spot_id: 2, amount: null }],
    });

    const summary = summarizeTourCosts(excursion, [hotel, park]);

    expect(summary.hasCosts).toBe(false);
    expect(summary.totalAmount).toBe(0);
    expect(summary.excludedAccommodationCount).toBe(1);
  });
});
