// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { createApp, h } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { renderToString } from 'vue/server-renderer';
import SpotDetails from './SpotDetails.vue';
import type { Spot } from '../api/types';

describe('SpotDetails', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  const baseSpot: Spot = {
    id: 1,
    trip_id: 1,
    title: 'Grand Hotel',
    category: 'Unterkunft',
    lat: 52.5,
    lng: 13.4,
    created_by: 1,
    is_home: 0,
  } as Spot;

  function mountComponent(props: {
    spot: Spot;
    isAccommodation: boolean;
    payerLabel?: string | null;
    hasMultipleMembers?: boolean;
    accommodationDistance?: any;
    highlightedFields?: string[];
  }) {
    const app = createApp({
      render: () => h(SpotDetails, props),
    });
    app.use(createPinia());
    return renderToString(app);
  }

  it('renders nothing when spot is not accommodation and has no address', async () => {
    const html = await mountComponent({
      spot: { ...baseSpot, category: 'Aktivität', address: null },
      isAccommodation: false,
    });
    expect(html).toBe('<!--v-if-->');
  });

  it('renders address detail row when spot has an address and groups comma segments as detail-chunks', async () => {
    const html = await mountComponent({
      spot: {
        ...baseSpot,
        category: 'Aktivität',
        address: 'Av. 24 de Julho 49, 1200-479 Lisboa',
      },
      isAccommodation: false,
    });
    expect(html).toContain('spot-details-list');
    expect(html).toContain('Adresse');
    expect(html).toContain('detail-chunk');
    expect(html).toContain('>Av. 24 de Julho 49,</span>');
    expect(html).toContain('>1200-479 Lisboa</span>');
    expect(html).toContain('Adresse kopieren');
  });

  it('renders accommodation details including dates, checkin, contact and cost', async () => {
    const accommodationSpot: Spot = {
      ...baseSpot,
      start_date: '2026-07-01',
      end_date: '2026-07-05',
      checkin: '15:00',
      checkout: '11:00',
      contact: '+49 30 123456',
      amount: 450,
      paid_by_user_id: 2,
    };

    const html = await mountComponent({
      spot: accommodationSpot,
      isAccommodation: true,
      payerLabel: 'Sarah',
      hasMultipleMembers: true,
    });

    expect(html).toContain('Zeitraum');
    expect(html).toContain('01.07.2026');
    expect(html).toContain('05.07.2026');
    expect(html).toContain('Zeitraum kopieren');
    expect(html).toContain('Check-in/-out');
    expect(html).toContain('15:00 · 11:00');
    expect(html).toContain('Check-in/-out kopieren');
    expect(html).toContain('Kontakt');
    expect(html).toContain('tel:+4930123456');
    expect(html).toContain('Telefonnummer kopieren');
    expect(html).toContain('Kosten');
    expect(html).toContain('450,00');
    expect(html).toContain('bezahlt von Sarah');
    expect(html).toContain('Kosten kopieren');
  });

  it('renders booking link with label Buchung for accommodation', async () => {
    const html = await mountComponent({
      spot: {
        ...baseSpot,
        category: 'Unterkunft',
        link: 'https://www.booking.com/hotel/de/ferienpark.html?checkin=2026-12-11',
      },
      isAccommodation: true,
    });
    expect(html).toContain('Buchung');
    expect(html).toContain('booking.com…');
    expect(html).toContain('https://www.booking.com/hotel/de/ferienpark.html?checkin=2026-12-11');
    expect(html).toContain('Buchungs-Link kopieren');
  });

  it('renders website link with label Website for non-accommodation spots', async () => {
    const html = await mountComponent({
      spot: {
        ...baseSpot,
        category: 'Sehenswürdigkeit',
        address: null,
        link: 'https://www.louvre.fr/tickets',
      },
      isAccommodation: false,
    });
    expect(html).toContain('Website');
    expect(html).toContain('louvre.fr…');
    expect(html).toContain('https://www.louvre.fr/tickets');
    expect(html).toContain('Link kopieren');
  });

  it('renders accommodation distance row with duration and accommodation title', async () => {
    const html = await mountComponent({
      spot: { ...baseSpot, category: 'Aussicht', address: null },
      isAccommodation: false,
      accommodationDistance: {
        accommodationId: 10,
        accommodationTitle: 'Hotel Alpenblick',
        distanceMeters: 4500,
        durationSeconds: 480,
        profile: 'driving-car',
        isFallback: false,
      },
    });

    expect(html).toContain('Entfernung');
    expect(html).toContain('4,5\u00A0km');
    expect(html).toContain('ca. 8\u00A0Min.');
    expect(html).toContain('Hotel Alpenblick');
  });

  it('renders cost row with payer or paid status for non-accommodation spots', async () => {
    const htmlMulti = await mountComponent({
      spot: {
        ...baseSpot,
        category: 'Museum',
        address: null,
        amount: 18,
        paid_by_user_id: 2,
      },
      isAccommodation: false,
      payerLabel: 'Sarah',
      hasMultipleMembers: true,
    });
    expect(htmlMulti).toContain('Kosten');
    expect(htmlMulti).toContain('18,00');
    expect(htmlMulti).toContain('bezahlt von Sarah');

    const htmlSolo = await mountComponent({
      spot: {
        ...baseSpot,
        category: 'Museum',
        address: null,
        amount: 18,
        paid_by_user_id: 1,
      },
      isAccommodation: false,
      hasMultipleMembers: false,
    });
    expect(htmlSolo).toContain('18,00');
    expect(htmlSolo).toContain('· bezahlt');
  });

  it('adds detail-field-highlight class to highlighted detail rows', async () => {
    const html = await mountComponent({
      spot: {
        ...baseSpot,
        address: 'Hauptstraße 1',
        amount: 120,
        paid_by_user_id: 1,
        checkin: '15:00',
      },
      isAccommodation: true,
      highlightedFields: ['costs', 'address'],
    });

    const matches = html.match(/detail-field-highlight/g) ?? [];
    expect(matches).toHaveLength(2);
    expect(html).toMatch(/detail-row detail-field-highlight[^>]*>.*Adresse/);
    expect(html).toMatch(/detail-row detail-field-highlight[^>]*>.*Kosten/);
  });
});
