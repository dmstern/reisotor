// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { createApp, h, type Component } from 'vue';
import { createPinia } from 'pinia';
import { renderToString } from 'vue/server-renderer';
import DashboardNotesPreview from './DashboardNotesPreview.vue';
import DashboardTrashPreview from './DashboardTrashPreview.vue';
import DashboardAccommodationPreview from './DashboardAccommodationPreview.vue';
import DashboardDiaryPreview from './DashboardDiaryPreview.vue';
import DashboardPhotosPreview from './DashboardPhotosPreview.vue';
import DashboardSuitcasePreview from './DashboardSuitcasePreview.vue';
import DashboardShoppingPreview from './DashboardShoppingPreview.vue';
import DashboardTodoPreview from './DashboardTodoPreview.vue';
import DashboardBudgetPreview from './DashboardBudgetPreview.vue';
import DashboardTravelPreview from './DashboardTravelPreview.vue';
import DashboardMapPreview from './DashboardMapPreview.vue';
import DashboardCalendarPreview from './DashboardCalendarPreview.vue';
import DashboardSecurityPreview from './DashboardSecurityPreview.vue';

function createTestApp(rootComponent: Component, props: Record<string, unknown> = {}) {
  const pinia = createPinia();
  const app = createApp({
    render: () => h(rootComponent, props),
  });
  app.use(pinia);
  return app;
}

describe('Dashboard 3D Preview Components', () => {
  describe('DashboardNotesPreview', () => {
    it('renders note preview text when notes exist', async () => {
      const app = createTestApp(DashboardNotesPreview, {
        notes: [
          {
            id: 1,
            trip_id: 1,
            title: 'Wanderkarte besorgen',
            content: '',
            content_format: 'text',
            created_by: 1,
            created_at: '',
            updated_at: '',
            is_draft: 0,
          },
        ],
      });
      const html = await renderToString(app);
      expect(html).toContain('Wanderkarte besorgen');
      expect(html).toContain('sticky-note');
      expect(html).toContain('washi-tape');
    });

    it('strips HTML tags and renders plain text when notes lack a title', async () => {
      const app = createTestApp(DashboardNotesPreview, {
        notes: [
          {
            id: 1,
            trip_id: 1,
            title: '',
            content: '<p>Wanderroute planen</p><p>Zweiter Absatz</p>',
            content_format: 'html',
            created_by: 1,
            created_at: '',
            updated_at: '',
            is_draft: 0,
          },
          {
            id: 2,
            trip_id: 1,
            title: '',
            content: '<p>Sonnencreme kaufen</p>',
            content_format: 'html',
            created_by: 1,
            created_at: '',
            updated_at: '',
            is_draft: 0,
          },
        ],
      });
      const html = await renderToString(app);
      expect(html).toContain('Wanderroute planen');
      expect(html).toContain('Sonnencreme kaufen');
      expect(html).not.toContain('<p>');
      expect(html).not.toContain('&lt;p&gt;');
    });

    it('renders placeholder when no notes exist', async () => {
      const app = createTestApp(DashboardNotesPreview, { notes: [] });
      const html = await renderToString(app);
      expect(html).toContain('Notiz schreiben');
      expect(html).toContain('is-empty');
      expect((html.match(/class="sticky-note\b/g) ?? []).length).toBe(1);
    });

    it('renders sticky note layers matching actual note count up to 5 with overflow badge', async () => {
      const makeNotes = (count: number) =>
        Array.from({ length: count }, (_, idx) => ({
          id: idx + 1,
          trip_id: 1,
          title: `Notiz ${idx + 1}`,
          content: '',
          content_format: 'text',
          created_by: 1,
          created_at: '',
          updated_at: '',
          is_draft: 0,
        }));

      const html1 = await renderToString(
        createTestApp(DashboardNotesPreview, { notes: makeNotes(1) })
      );
      expect((html1.match(/class="sticky-note\b/g) ?? []).length).toBe(1);
      expect(html1).not.toContain('overflow-badge');

      const html2 = await renderToString(
        createTestApp(DashboardNotesPreview, { notes: makeNotes(2) })
      );
      expect((html2.match(/class="sticky-note\b/g) ?? []).length).toBe(2);

      const html3 = await renderToString(
        createTestApp(DashboardNotesPreview, { notes: makeNotes(3) })
      );
      expect((html3.match(/class="sticky-note\b/g) ?? []).length).toBe(3);

      const html5 = await renderToString(
        createTestApp(DashboardNotesPreview, { notes: makeNotes(5) })
      );
      expect((html5.match(/class="sticky-note\b/g) ?? []).length).toBe(5);
      expect(html5).not.toContain('overflow-badge');

      const html7 = await renderToString(
        createTestApp(DashboardNotesPreview, { notes: makeNotes(7) })
      );
      expect((html7.match(/class="sticky-note\b/g) ?? []).length).toBe(5);
      expect(html7).toContain('overflow-badge');
      expect(html7).toContain('+2');
    });

    it('shows content snippet alongside title for a single note', async () => {
      const app = createTestApp(DashboardNotesPreview, {
        notes: [
          {
            id: 1,
            trip_id: 1,
            title: 'WLAN',
            content: '<p>Passwort hängt am Kühlschrank</p>',
            content_format: 'html',
            created_by: 1,
            created_at: '',
            updated_at: '',
            is_draft: 0,
          },
        ],
      });
      const html = await renderToString(app);
      expect(html).toContain('WLAN');
      expect(html).toContain('Passwort hängt am Kühlschrank');
    });
  });

  describe('DashboardTrashPreview', () => {
    it('renders empty wastebasket when count is 0', async () => {
      const app = createTestApp(DashboardTrashPreview, { count: 0 });
      const html = await renderToString(app);
      expect(html).toContain('tier-0');
      expect(html).not.toContain('ball-bottom-center');
    });

    it('renders crumpled paper balls when count > 0', async () => {
      const app = createTestApp(DashboardTrashPreview, { count: 5 });
      const html = await renderToString(app);
      expect(html).toContain('tier-3');
      expect(html).toContain('ball-bottom-center');
      expect(html).toContain('ball-top-overflow');
    });
  });

  describe('DashboardAccommodationPreview', () => {
    it('renders polaroid with photo eagerly and trims whitespace in image_url', async () => {
      const app = createTestApp(DashboardAccommodationPreview, {
        accommodation: {
          id: 1,
          trip_id: 1,
          title: 'Strandvilla',
          image_url: '  https://example.com/villa.jpg  ',
          category: 'Unterkunft',
          note: null,
          note_format: 'text',
          maps_link: null,
          lat: 0,
          lng: 0,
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
        },
      });
      const html = await renderToString(app);
      expect(html).toContain('Strandvilla');
      expect(html).toContain('src="/api/images/proxy?url=https%3A%2F%2Fexample.com%2Fvilla.jpg"');
      expect(html).not.toContain('loading="lazy"');
      expect(html).toContain('polaroid-card');
    });

    it('renders empty sketch when accommodation is null', async () => {
      const app = createTestApp(DashboardAccommodationPreview, { accommodation: null });
      const html = await renderToString(app);
      expect(html).toContain('is-empty');
      expect(html).toContain('Freie Wahl');
    });
  });

  describe('DashboardDiaryPreview', () => {
    it('renders open book with latest entry title', async () => {
      const app = createTestApp(DashboardDiaryPreview, {
        entries: [
          {
            id: 1,
            trip_id: 1,
            date: '2026-07-15',
            title: 'Tag am Meer',
            content: '',
            created_by: 1,
            created_at: '',
          },
        ],
        latestEntry: {
          id: 1,
          trip_id: 1,
          date: '2026-07-15',
          title: 'Tag am Meer',
          content: '',
          created_by: 1,
          created_at: '',
        },
      });
      const html = await renderToString(app);
      expect(html).toContain('Tag am Meer');
      expect(html).toContain('bookmark-ribbon');
      expect(html).toContain('travel-stamp');
    });

    it('strips HTML tags and renders plain text when diary entry lacks a title', async () => {
      const app = createTestApp(DashboardDiaryPreview, {
        entries: [],
        latestEntry: {
          id: 1,
          trip_id: 1,
          date: '2026-07-15',
          title: '',
          content: '<p>Erster Reisetag am Strand</p>',
          created_by: 1,
          created_at: '',
        },
      });
      const html = await renderToString(app);
      expect(html).toContain('Erster Reisetag am Strand');
      expect(html).not.toContain('<p>');
      expect(html).not.toContain('&lt;p&gt;');
    });
  });

  describe('DashboardPhotosPreview', () => {
    it('renders collage cards when photos exist', async () => {
      const app = createTestApp(DashboardPhotosPreview, {
        photos: [
          {
            id: 1,
            trip_id: 1,
            filename: 'a.jpg',
            thumb_filename: 'a-thumb.jpg',
            original_name: 'a.jpg',
            mime_type: 'image/jpeg',
            size_bytes: 1000,
            sha256: null,
            original_sha256: null,
            width: 800,
            height: 600,
            caption: null,
            taken_at: null,
            taken_at_manual: 0,
            lat: null,
            lng: null,
            altitude: null,
            location_name: null,
            location_resolved_at: null,
            source_type: 'album',
            guest_visible: 0,
            uploaded_by: 1,
            created_at: '2026-07-15T12:00:00.000Z',
            updated_at: null,
            deleted_at: null,
            url: '/api/uploads/a.jpg',
            thumb_url: '/api/uploads/a-thumb.jpg',
            has_thumb: true,
            downloaded: false,
            downloaded_at: null,
            like_count: 0,
            liked: false,
            comment_count: 0,
            links: [],
            effective_date: '2026-07-15',
            effective_timestamp: '2026-07-15T12:00:00.000Z',
            date_source: 'upload',
          },
        ],
      });
      const html = await renderToString(app);
      expect(html).toContain('collage-stack');
      expect(html).toContain('src="/api/uploads/a-thumb.jpg"');
    });

    it('renders empty state when no photos exist', async () => {
      const app = createTestApp(DashboardPhotosPreview, { photos: [] });
      const html = await renderToString(app);
      expect(html).toContain('collage-empty');
      expect(html).toContain('Foto-Album');
    });
  });

  describe('DashboardSuitcasePreview', () => {
    it('renders packing layers based on percentage', async () => {
      const app = createTestApp(DashboardSuitcasePreview, { packed: 10, total: 10 });
      const html = await renderToString(app);
      expect(html).toContain('tier-4');
      expect(html).toContain('luggage-tag');
      expect(html).toContain('READY');
    });

    it('renders empty suitcase with straps when 0%', async () => {
      const app = createTestApp(DashboardSuitcasePreview, { packed: 0, total: 5 });
      const html = await renderToString(app);
      expect(html).toContain('tier-0');
      expect(html).toContain('interior-straps');
    });

    it('renders one suitcase per member with luggage tags and individual fill tiers', async () => {
      const app = createTestApp(DashboardSuitcasePreview, {
        members: [
          { key: 'user-1', userId: 1, name: 'Alex', avatar: '🐱', total: 2, checked: 2 },
          { key: 'user-2', userId: 2, name: 'Amari', avatar: '🐼', total: 4, checked: 1 },
          { key: 'user-3', userId: 3, name: 'Sam', avatar: '🦊', total: 2, checked: 0 },
        ],
      });
      const html = await renderToString(app);
      expect(html).toContain('is-fleet');
      expect(html).toContain('fleet-3');
      expect(html).toContain('member-luggage-tag');
      expect(html).toContain('tag-handle-strap');
      expect(html).toContain('member-tag-eyelet');
      expect(html).toContain('is-ready');
      expect(html).toContain('🐱');
      expect(html).toContain('Alex');
      expect(html).toContain('🐼');
      expect(html).toContain('Amari');
      expect(html).toContain('tier-4');
      expect(html).toContain('tier-1');
      expect(html).toContain('tier-0');
      expect(html).not.toContain('suitcase-overflow-badge');
    });

    it('renders overflow badge when more than 6 members are provided', async () => {
      const members = Array.from({ length: 8 }, (_, idx) => ({
        key: `user-${idx + 1}`,
        userId: idx + 1,
        name: `P${idx + 1}`,
        avatar: '🧳',
        total: 2,
        checked: 0,
      }));
      const app = createTestApp(DashboardSuitcasePreview, { members });
      const html = await renderToString(app);
      expect((html.match(/class="member-suitcase-item\b/g) ?? []).length).toBe(6);
      expect(html).toContain('suitcase-overflow-badge');
      expect(html).toContain('+2');
    });
  });

  describe('DashboardShoppingPreview', () => {
    it('renders grocery bag with receipt checkmarks when only counts are passed', async () => {
      const app = createTestApp(DashboardShoppingPreview, { checked: 2, total: 4 });
      const html = await renderToString(app);
      expect(html).toContain('paper-bag');
      expect(html).toContain('receipt');
      expect(html).toContain('50% ERLEDIGT');
    });

    it('renders real shopping items with unchecked sorted first, max 4 rows, and overflow counter', async () => {
      const app = createTestApp(DashboardShoppingPreview, {
        items: [
          {
            id: 1,
            trip_id: 1,
            label: 'Erledigt 1',
            checked: 1,
            assigned_to_user_id: null,
            link: null,
            note: null,
            shop: null,
            period: null,
          },
          {
            id: 2,
            trip_id: 1,
            label: 'Sonnencreme',
            checked: 0,
            assigned_to_user_id: null,
            link: null,
            note: null,
            shop: null,
            period: null,
          },
          {
            id: 3,
            trip_id: 1,
            label: 'Reiseadapter',
            checked: 0,
            assigned_to_user_id: null,
            link: null,
            note: null,
            shop: null,
            period: null,
          },
          {
            id: 4,
            trip_id: 1,
            label: 'Snacks',
            checked: 0,
            assigned_to_user_id: null,
            link: null,
            note: null,
            shop: null,
            period: null,
          },
          {
            id: 5,
            trip_id: 1,
            label: 'Wasser',
            checked: 0,
            assigned_to_user_id: null,
            link: null,
            note: null,
            shop: null,
            period: null,
          },
        ],
        checked: 1,
        total: 5,
      });
      const html = await renderToString(app);
      expect(html).toContain('Sonnencreme');
      expect(html).toContain('Reiseadapter');
      expect(html).toContain('Snacks');
      expect(html).toContain('Wasser');
      expect(html).not.toContain('Erledigt 1');
      expect((html.match(/class="receipt-row\b/g) ?? []).length).toBe(4);
      expect(html).toContain('+1 weitere');
    });

    it('marks checked shopping items with is-checked when displayed', async () => {
      const app = createTestApp(DashboardShoppingPreview, {
        items: [
          {
            id: 1,
            trip_id: 1,
            label: 'Sonnencreme',
            checked: 1,
            assigned_to_user_id: null,
            link: null,
            note: null,
            shop: null,
            period: null,
          },
        ],
        checked: 1,
        total: 1,
      });
      const html = await renderToString(app);
      expect(html).toContain('Sonnencreme');
      expect(html).toContain('is-checked');
    });

    it('renders empty state when there are no shopping items', async () => {
      const app = createTestApp(DashboardShoppingPreview, { items: [], checked: 0, total: 0 });
      const html = await renderToString(app);
      expect(html).toContain('Einkauf planen');
    });
  });

  describe('DashboardTodoPreview', () => {
    it('renders clipboard with task titles', async () => {
      const app = createTestApp(DashboardTodoPreview, {
        todos: [
          {
            id: 1,
            trip_id: 1,
            title: 'Kamera laden',
            done: 1,
            priority: 'high',
            note: null,
            due_date: null,
            assigned_to_user_id: null,
          },
        ],
        done: 1,
        total: 1,
      });
      const html = await renderToString(app);
      expect(html).toContain('Kamera laden');
      expect(html).toContain('metal-clip');
      expect(html).toContain('is-done');
    });

    it('sorts open todos first, caps at 4 rows, and renders overflow count', async () => {
      const app = createTestApp(DashboardTodoPreview, {
        todos: [
          {
            id: 1,
            trip_id: 1,
            title: 'Schon fertig',
            done: 1,
            priority: 'low',
            note: null,
            due_date: null,
            assigned_to_user_id: null,
          },
          {
            id: 2,
            trip_id: 1,
            title: 'Offen 1',
            done: 0,
            priority: 'high',
            note: null,
            due_date: null,
            assigned_to_user_id: null,
          },
          {
            id: 3,
            trip_id: 1,
            title: 'Offen 2',
            done: 0,
            priority: 'medium',
            note: null,
            due_date: null,
            assigned_to_user_id: null,
          },
          {
            id: 4,
            trip_id: 1,
            title: 'Offen 3',
            done: 0,
            priority: 'medium',
            note: null,
            due_date: null,
            assigned_to_user_id: null,
          },
          {
            id: 5,
            trip_id: 1,
            title: 'Offen 4',
            done: 0,
            priority: 'low',
            note: null,
            due_date: null,
            assigned_to_user_id: null,
          },
        ],
        done: 1,
        total: 5,
      });
      const html = await renderToString(app);
      expect(html).toContain('Offen 1');
      expect(html).toContain('Offen 4');
      expect(html).not.toContain('Schon fertig');
      expect((html.match(/class="todo-row\b/g) ?? []).length).toBe(4);
      expect(html).toContain('+1 weitere');
    });
  });

  describe('DashboardBudgetPreview', () => {
    it('renders wallet with card and cash', async () => {
      const app = createTestApp(DashboardBudgetPreview, { spent: 200, target: 500 });
      const html = await renderToString(app);
      expect(html).toContain('credit-card');
      expect(html).toContain('bill-green');
      expect(html).toContain('coin');
    });

    it('renders low-budget state without green bill', async () => {
      const app = createTestApp(DashboardBudgetPreview, { spent: 460, target: 500 });
      const html = await renderToString(app);
      expect(html).toContain('is-low');
      expect(html).not.toContain('bill-green');
      expect(html).not.toContain('bill-cyan');
      expect(html).toContain('coin');
    });

    it('renders over-budget state without cash and with warning badge', async () => {
      const app = createTestApp(DashboardBudgetPreview, { spent: 600, target: 500 });
      const html = await renderToString(app);
      expect(html).toContain('is-over');
      expect(html).toContain('wallet-over-badge');
      expect(html).not.toContain('bill-green');
      expect(html).not.toContain('bill-cyan');
      expect(html).not.toContain('coin');
    });
  });

  describe('DashboardTravelPreview', () => {
    it('renders boarding pass with route', async () => {
      const app = createTestApp(DashboardTravelPreview, {
        nextItem: {
          id: 1,
          trip_id: 1,
          title: 'Flug',
          type: 'Flug',
          from_location: 'Berlin',
          to_location: 'Lissabon',
          date: '2026-08-01',
          departure_time: '14:30',
          arrival_time: '17:00',
          checkin_info: null,
          amount: null,
          paid_by_user_id: null,
          luggage: null,
          seat: null,
          link: null,
          note: null,
          note_format: 'text',
          budget_expense_id: null,
          from_maps_link: null,
          from_lat: null,
          from_lng: null,
          to_maps_link: null,
          to_lat: null,
          to_lng: null,
          role: 'arrival',
          from_place_id: null,
          to_place_id: null,
        },
        count: 1,
      });
      const html = await renderToString(app);
      expect(html).toContain('Berlin');
      expect(html).toContain('Lissabon');
      expect(html).toContain('14:30');
      expect(html).toContain('ticket-stub');
      expect(html).toContain('ticket-outline');
      expect(html).not.toContain('notch-top');
      expect(html).not.toContain('notch-bottom');
      expect(html).not.toContain('GATE 1');
    });

    it('omits fake GATE 1 and 08:00 fallbacks when seat and departure_time are missing', async () => {
      const app = createTestApp(DashboardTravelPreview, {
        nextItem: {
          id: 2,
          trip_id: 1,
          title: 'Bahnreise',
          type: 'Zug',
          from_location: 'München',
          to_location: 'Innsbruck',
          date: '2026-08-05',
          departure_time: null,
          arrival_time: null,
          checkin_info: null,
          amount: null,
          paid_by_user_id: null,
          luggage: null,
          seat: null,
          link: null,
          note: null,
          note_format: 'text',
          budget_expense_id: null,
          from_maps_link: null,
          from_lat: null,
          from_lng: null,
          to_maps_link: null,
          to_lat: null,
          to_lng: null,
          role: 'arrival',
          from_place_id: null,
          to_place_id: null,
        },
        count: 1,
      });
      const html = await renderToString(app);
      expect(html).toContain('BAHNTICKET');
      expect(html).not.toContain('GATE 1');
      expect(html).not.toContain('08:00');
    });
  });

  describe('DashboardMapPreview', () => {
    it('renders folded map with pins and route when spots and tours exist', async () => {
      const app = createTestApp(DashboardMapPreview, {
        spotsCount: 3,
        excursionsCount: 2,
        tracksCount: 1,
      });
      const html = await renderToString(app);
      expect(html).toContain('folded-map');
      expect(html).toContain('map-route-svg');
      expect(html).toContain('map-pin--primary');
      expect(html).toContain('map-pin--secondary');
      expect(html).toContain('map-pin--tertiary');
    });

    it('renders empty folded map without route or pins when counts are zero', async () => {
      const app = createTestApp(DashboardMapPreview, {
        spotsCount: 0,
        excursionsCount: 0,
        tracksCount: 0,
      });
      const html = await renderToString(app);
      expect(html).toContain('folded-map');
      expect(html).not.toContain('map-route-svg');
      expect(html).not.toContain('map-pin--primary');
    });
  });

  describe('DashboardCalendarPreview', () => {
    it('renders desk calendar', async () => {
      const app = createTestApp(DashboardCalendarPreview, { upcoming: [] });
      const html = await renderToString(app);
      expect(html).toContain('desk-calendar');
      expect(html).toContain('spiral-rings');
      expect(html).toContain('day-number');
    });

    it('renders at most 4 agenda rows with overflow indicator for 5 entries', async () => {
      const upcoming = Array.from({ length: 5 }, (_, idx) => ({
        key: `entry-${idx + 1}`,
        date: `2026-08-0${idx + 1}`,
        endDate: `2026-08-0${idx + 1}`,
        time: idx === 0 ? '09:30' : undefined,
        title: `Termin ${idx + 1}`,
        category: 'other',
      }));
      const app = createTestApp(DashboardCalendarPreview, { upcoming });
      const html = await renderToString(app);
      expect((html.match(/class="calendar-entry-row"/g) ?? []).length).toBe(4);
      expect(html).toContain('Termin 1');
      expect(html).toContain('09:30');
      expect(html).toContain('Termin 4');
      expect(html).not.toContain('Termin 5');
      expect(html).toContain('+1 weitere');
    });
  });

  describe('DashboardSecurityPreview', () => {
    it('renders radar scanner with robot', async () => {
      const app = createTestApp(DashboardSecurityPreview, { destination: 'Paris' });
      const html = await renderToString(app);
      expect(html).toContain('radar-dish');
      expect(html).toContain('radar-sweep');
      expect(html).toContain('robot-wrap');
    });
  });
});
