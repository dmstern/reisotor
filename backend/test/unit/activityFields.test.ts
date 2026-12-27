import { describe, expect, it } from 'vitest';
import {
  diffIdeaChangedFields,
  diffSpotChangedFields,
  filterGuestVisibleChangedFields,
  formatActivityActionLabel,
  parseChangedFields,
  serializeChangedFields,
} from '../../src/activityFields.js';

const FALLBACK_LABELS = {
  created: 'etwas hinzugefügt',
  updated: 'etwas geändert',
  deleted: 'etwas gelöscht',
};

describe('activityFields', () => {
  it('serializes and parses unique known field keys', () => {
    const serialized = serializeChangedFields(['note', 'costs', 'note', 'unknown_field']);
    expect(serialized).toBe('["note","costs"]');
    expect(parseChangedFields(serialized)).toEqual(['note', 'costs']);
    expect(serializeChangedFields([])).toBeNull();
    expect(parseChangedFields('not-json')).toEqual([]);
  });

  it('filters sensitive fields for guests', () => {
    expect(
      filterGuestVisibleChangedFields(['title', 'costs', 'contact', 'attachments', 'note'])
    ).toEqual(['title', 'note']);
  });

  it('formats action labels for 0, 1, 2, 3, and 4+ changed fields', () => {
    expect(formatActivityActionLabel('updated', [], FALLBACK_LABELS)).toBe('etwas geändert');
    expect(formatActivityActionLabel('updated', ['note'], FALLBACK_LABELS)).toBe(
      'Beschreibung geändert'
    );
    expect(formatActivityActionLabel('updated', ['note', 'costs'], FALLBACK_LABELS)).toBe(
      'Beschreibung & Kosten geändert'
    );
    expect(
      formatActivityActionLabel('updated', ['note', 'costs', 'distance'], FALLBACK_LABELS)
    ).toBe('Beschreibung, Kosten & Entfernung geändert');
    expect(
      formatActivityActionLabel('updated', ['note', 'costs', 'distance', 'title'], FALLBACK_LABELS)
    ).toBe('Beschreibung, Kosten & 2 weitere Felder geändert');
    expect(formatActivityActionLabel('created', ['note'], FALLBACK_LABELS)).toBe(
      'etwas hinzugefügt'
    );
  });

  it('diffs idea fields including costs, distance, note, and stations', () => {
    const baseRow = {
      title: 'Küstenwanderung',
      note: 'Alte Beschreibung',
      date: '2026-08-10',
      role: null,
      image_url: null,
      done: 0,
      guest_visible: 0,
      amount: 10,
      paid_by_user_id: 1,
      departure_time: '09:00',
      arrival_time: '12:00',
      transport_type: 'zu Fuß',
      checkin_info: null,
      seat: null,
      luggage: null,
      ticket_link: null,
    };

    expect(
      diffIdeaChangedFields(
        { row: baseRow, spotIds: [1, 2], legs: [{ distance_meters: 5000 }] },
        { row: baseRow, spotIds: [1, 2], legs: [{ distance_meters: 5000 }] }
      )
    ).toEqual([]);

    expect(
      diffIdeaChangedFields(
        { row: baseRow, spotIds: [1, 2], legs: [{ distance_meters: 5000 }] },
        {
          row: { ...baseRow, note: 'Neue Beschreibung', amount: 25 },
          spotIds: [1, 2, 3],
          legs: [{ distance_meters: 7200 }],
        }
      )
    ).toEqual(['note', 'stations', 'costs', 'distance']);
  });

  it('ignores empty added legs and treats null/0 amounts as equal', () => {
    const baseRow = {
      title: 'Altstadt',
      note: 'Spaziergang',
      date: '2026-08-10',
      role: null,
      image_url: null,
      done: 0,
      guest_visible: 0,
      amount: null,
      paid_by_user_id: null,
      departure_time: null,
      arrival_time: null,
      transport_type: null,
      checkin_info: null,
      seat: null,
      luggage: null,
      ticket_link: null,
    };

    const existingLeg = {
      from_spot_id: 1,
      to_spot_id: 2,
      amount: null,
      paid_by_user_id: null,
      distance_meters: null,
      departure_time: null,
      arrival_time: null,
      duration_seconds: null,
      transport_type: null,
      routing_profile: null,
      route_geometry: null,
      checkin_info: null,
      seat: null,
      luggage: null,
      ticket_link: null,
      note: null,
    };

    expect(
      diffIdeaChangedFields(
        { row: baseRow, spotIds: [1, 2], legs: [existingLeg] },
        {
          row: { ...baseRow, amount: 0 },
          spotIds: [1, 2, 3],
          legs: [existingLeg, { ...existingLeg, from_spot_id: 2, to_spot_id: 3 }],
        }
      )
    ).toEqual(['stations']);

    expect(
      diffIdeaChangedFields(
        { row: baseRow, spotIds: [1, 2], legs: [existingLeg] },
        {
          row: baseRow,
          spotIds: [1, 2, 3],
          legs: [existingLeg, { ...existingLeg, from_spot_id: 2, to_spot_id: 3, amount: 15 }],
        }
      )
    ).toEqual(['stations', 'costs']);
  });

  it('diffs spot fields and ignores automatic tile preview updates when only location changed', () => {
    const baseRow = {
      title: 'Strand',
      category: 'Natur',
      note: 'Ruhig',
      image_url: 'https://a.tile.openstreetmap.org/14/1/1.png',
      maps_link: 'https://maps.google.com/?q=1,1',
      lat: 1,
      lng: 1,
      is_home: 0,
      address: 'Hauptstraße 1',
      start_date: null,
      end_date: null,
      checkin: null,
      checkout: null,
      contact: null,
      amount: 0,
      paid_by_user_id: null,
      link: null,
      vegan: null,
      wheelchair: null,
      done: 0,
      guest_visible: 0,
    };

    expect(
      diffSpotChangedFields(
        { row: baseRow, dates: [] },
        {
          row: {
            ...baseRow,
            lat: 2,
            lng: 2,
            image_url: 'https://b.tile.openstreetmap.org/14/2/2.png',
            address: 'Nebenstraße 2',
            note: 'Sehr ruhig',
          },
          dates: [],
        }
      )
    ).toEqual(['note', 'location', 'address']);
  });
});
