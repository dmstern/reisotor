// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import ScheduleLocationFields from './ScheduleLocationFields.vue';
import { useSpotsStore } from '../stores/spots';
import { useExcursionsStore } from '../stores/excursions';
import { useTripStore } from '../stores/trip';
import { useErrorNotifier } from '../composables/useErrorNotifier';
import type { Excursion, Spot, Trip } from '../api/types';

vi.mock('../api/client', () => ({
  api: {
    get: vi.fn().mockResolvedValue([]),
    post: vi.fn().mockResolvedValue({}),
    put: vi.fn().mockResolvedValue({}),
    patch: vi.fn().mockResolvedValue({}),
  },
}));

class MockEventSource {
  addEventListener() {}
  removeEventListener() {}
  close() {}
}

describe('ScheduleLocationFields', () => {
  async function flushPanelTransition() {
    await vi.advanceTimersByTimeAsync(200);
    await nextTick();
  }

  beforeEach(() => {
    vi.stubGlobal('EventSource', MockEventSource);
    vi.useFakeTimers();
    useErrorNotifier().clearErrors();
  });

  afterEach(() => {
    useErrorNotifier().clearErrors();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  async function mountFields(
    initial: {
      linkKey?: string;
      location?: string;
      mapsLink?: string;
      lat?: number | null;
      lng?: number | null;
      saveAsSpot?: boolean;
      modified?: boolean;
      onPlaceSelected?: (place: { name: string; address: string; category?: string }) => void;
    } = {}
  ) {
    const pinia = createPinia();
    setActivePinia(pinia);

    const tripStore = useTripStore();
    tripStore.trips = [
      {
        id: 1,
        name: 'Lissabon',
        lat: 38.7223,
        lng: -9.1393,
      } as unknown as Trip,
    ];
    tripStore.currentTripId = 1;

    const spotsStore = useSpotsStore();
    const excursionsStore = useExcursionsStore();
    await Promise.resolve();
    await nextTick();

    spotsStore.spots = [
      {
        id: 1,
        trip_id: 1,
        title: 'Brandenburger Tor',
        address: 'Pariser Platz, Berlin',
        category: 'Sehenswürdigkeit',
        lat: 52.5163,
        lng: 13.3777,
      } as unknown as Spot,
    ];
    excursionsStore.excursions = [
      {
        id: 2,
        trip_id: 1,
        title: 'Spreefahrt',
      } as unknown as Excursion,
    ];

    const linkKey = ref(initial.linkKey ?? '');
    const location = ref(initial.location ?? '');
    const mapsLink = ref(initial.mapsLink ?? '');
    const lat = ref<number | null>(initial.lat ?? null);
    const lng = ref<number | null>(initial.lng ?? null);
    const saveAsSpot = ref(initial.saveAsSpot ?? false);

    const container = document.createElement('div');
    document.body.appendChild(container);

    const app = createApp({
      render: () =>
        h(ScheduleLocationFields, {
          linkKey: linkKey.value,
          'onUpdate:linkKey': (val: string) => {
            linkKey.value = val;
          },
          location: location.value,
          'onUpdate:location': (val: string) => {
            location.value = val;
          },
          mapsLink: mapsLink.value,
          'onUpdate:mapsLink': (val: string) => {
            mapsLink.value = val;
          },
          lat: lat.value,
          'onUpdate:lat': (val: number | null) => {
            lat.value = val;
          },
          lng: lng.value,
          'onUpdate:lng': (val: number | null) => {
            lng.value = val;
          },
          saveAsSpot: saveAsSpot.value,
          'onUpdate:saveAsSpot': (val: boolean) => {
            saveAsSpot.value = val;
          },
          modified: initial.modified ?? false,
          teleport: false,
          onPlaceSelected: initial.onPlaceSelected,
        }),
    });
    app.use(pinia);
    app.mount(container);

    return {
      container,
      linkKey,
      location,
      mapsLink,
      lat,
      lng,
      saveAsSpot,
      cleanUp: () => {
        app.unmount();
        container.remove();
      },
    };
  }

  it('rendert ein direkt sichtbares Feld „Ort“ ohne eingeklapptes Fieldset', async () => {
    const { container, cleanUp } = await mountFields();
    await nextTick();

    expect(container.querySelector('.collapsible-toggle')).toBeNull();
    expect(container.textContent).toContain('Ort');
    const input = container.querySelector('input[role="combobox"]') as HTMLInputElement | null;
    expect(input).not.toBeNull();
    expect(input?.type).toBe('text');
    expect(input?.getAttribute('inputmode')).toBe('search');

    cleanUp();
  });

  it('zeigt bei Fokus ausschließlich Spots des Urlaubs (ohne Touren)', async () => {
    const { container, cleanUp } = await mountFields();
    await nextTick();

    const input = container.querySelector('input[role="combobox"]') as HTMLInputElement;
    input.dispatchEvent(new FocusEvent('focus'));
    await nextTick();

    const dropdown = container.querySelector('.schedule-location-dropdown');
    expect(dropdown).not.toBeNull();
    expect(dropdown?.textContent).toContain('Deine Spots');
    expect(dropdown?.textContent).toContain('Brandenburger Tor');
    expect(dropdown?.textContent).not.toContain('Spreefahrt');

    cleanUp();
  });

  it('sucht Online-Orte mit Proximity-Bias, emittiert place-selected und zeigt die Spot-Checkbox', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [
        {
          id: 'osm-1',
          name: 'Time Out Market',
          formatted_address: 'Av. 24 de Julho, Lissabon',
          lat: 38.7069,
          lng: -9.1456,
          category: 'Restaurant',
        },
      ],
    });
    vi.stubGlobal('fetch', fetchMock);

    const onPlaceSelected = vi.fn();
    const { container, location, lat, lng, mapsLink, cleanUp } = await mountFields({
      onPlaceSelected,
    });
    await nextTick();

    const input = container.querySelector('input[role="combobox"]') as HTMLInputElement;
    input.dispatchEvent(new FocusEvent('focus'));
    input.value = 'Time Out';
    input.dispatchEvent(new Event('input'));
    await nextTick();

    await vi.advanceTimersByTimeAsync(350);
    await nextTick();

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/places/search?q=Time%20Out&limit=10&lat=38.7223&lng=-9.1393'),
      expect.any(Object)
    );

    const placeOption = Array.from(container.querySelectorAll('.schedule-dropdown-option')).find(
      (el) => el.textContent?.includes('Time Out Market')
    );
    expect(placeOption).toBeDefined();
    placeOption?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    await flushPanelTransition();

    expect(onPlaceSelected).toHaveBeenCalledWith({
      name: 'Time Out Market',
      address: 'Av. 24 de Julho, Lissabon',
      category: 'Restaurant',
    });
    expect(location.value).toBe('Time Out Market, Av. 24 de Julho, Lissabon');
    expect(lat.value).toBe(38.7069);
    expect(lng.value).toBe(-9.1456);
    expect(mapsLink.value).toContain('38.7069,-9.1456');
    expect(container.textContent).toContain('Pin gesetzt');
    expect(container.textContent).toContain('Auch als Spot auf der Karte speichern');

    cleanUp();
  });

  it('übernimmt reinen Freitext ohne Koordinaten und blendet die Spot-Checkbox aus', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [],
      })
    );

    const { container, location, lat, lng, cleanUp } = await mountFields();
    await nextTick();

    const input = container.querySelector('input[role="combobox"]') as HTMLInputElement;
    input.dispatchEvent(new FocusEvent('focus'));
    input.value = 'Hotel-Lobby';
    input.dispatchEvent(new Event('input'));
    await nextTick();

    const freeTextOpt = container.querySelector('.schedule-dropdown-option--freetext');
    expect(freeTextOpt?.textContent).toContain('„Hotel-Lobby“ als freien Ort übernehmen');
    freeTextOpt?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    await flushPanelTransition();

    expect(location.value).toBe('Hotel-Lobby');
    expect(lat.value).toBeNull();
    expect(lng.value).toBeNull();
    expect(container.textContent).toContain('Reiner Text-Ort');
    expect(container.textContent).not.toContain('Auch als Spot auf der Karte speichern');

    cleanUp();
  });

  it('erkennt Maps-Links mit Koordinaten und belegt die Ortsbezeichnung per Reverse-Geocoding vor', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        name: 'Torre de Belém',
        formatted_address: 'Av. Brasília, 1400-038 Lisboa',
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const { container, location, lat, lng, mapsLink, cleanUp } = await mountFields();
    await nextTick();

    const input = container.querySelector('input[role="combobox"]') as HTMLInputElement;
    input.value = 'https://www.google.com/maps/@38.6916,-9.2159,17z';
    input.dispatchEvent(new Event('input'));
    await nextTick();
    await Promise.resolve();
    await flushPanelTransition();

    expect(lat.value).toBe(38.6916);
    expect(lng.value).toBe(-9.2159);
    expect(mapsLink.value).toBe('https://www.google.com/maps/@38.6916,-9.2159,17z');
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/places/reverse?lat=38.6916&lng=-9.2159',
      expect.any(Object)
    );
    expect(location.value).toBe('Torre de Belém, Av. Brasília, 1400-038 Lisboa');
    expect(container.textContent).toContain('Pin gesetzt');
    expect(container.textContent).toContain('Auch als Spot auf der Karte speichern');

    cleanUp();
  });

  it('erkennt Maps-Kurzlinks und zeigt den Hinweis auf serverseitige Auflösung', async () => {
    const { container, mapsLink, lat, lng, cleanUp } = await mountFields();
    await nextTick();

    const input = container.querySelector('input[role="combobox"]') as HTMLInputElement;
    input.value = 'https://maps.app.goo.gl/abc123';
    input.dispatchEvent(new Event('input'));
    await flushPanelTransition();

    expect(mapsLink.value).toBe('https://maps.app.goo.gl/abc123');
    expect(lat.value).toBeNull();
    expect(lng.value).toBeNull();
    expect(container.textContent).toContain('Maps-Kurzlink wird beim Speichern aufgelöst');
    expect(container.textContent).toContain('Auch als Spot auf der Karte speichern');

    cleanUp();
  });

  it('zeigt bei verknüpftem Spot die kompakte Karte und erlaubt Ändern (mit Escape-Abbruch) sowie Entfernen', async () => {
    const { container, linkKey, cleanUp } = await mountFields({ linkKey: 'spot:1' });
    await nextTick();

    expect(container.textContent).toContain('Brandenburger Tor');
    expect(container.textContent).toContain('Pariser Platz, Berlin');
    expect(container.textContent).toContain('Spot');
    expect(container.querySelector('input[role="combobox"]')).toBeNull();

    const editBtn = container.querySelector('button[aria-label="Ort ändern"]') as HTMLButtonElement;
    editBtn.click();
    await flushPanelTransition();

    const input = container.querySelector('input[role="combobox"]') as HTMLInputElement;
    expect(input).not.toBeNull();

    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await flushPanelTransition();

    expect(linkKey.value).toBe('spot:1');
    expect(container.querySelector('input[role="combobox"]')).toBeNull();
    expect(container.textContent).toContain('Brandenburger Tor');

    const removeBtn = container.querySelector(
      'button[aria-label="Ort entfernen"]'
    ) as HTMLButtonElement;
    removeBtn.click();
    await flushPanelTransition();

    expect(linkKey.value).toBe('');
    expect(container.querySelector('input[role="combobox"]')).not.toBeNull();

    cleanUp();
  });

  it('verhindert doppelten Modified-Rahmen am inneren Input und schaltet Mini-Map-Accordion um', async () => {
    const { container, cleanUp } = await mountFields({
      location: 'Torre de Belém',
      lat: 38.6916,
      lng: -9.2159,
      modified: true,
    });
    await nextTick();

    const card = container.querySelector('.schedule-location-card');
    expect(card?.classList.contains('is-modified')).toBe(true);
    const innerInput = container.querySelector('.location-card-input') as HTMLInputElement | null;
    expect(innerInput?.hasAttribute('data-skip-modified-outline')).toBe(true);
    expect(innerInput?.classList.contains('input--sm')).toBe(false);

    const mapToggleBtn = container.querySelector(
      'button[aria-label="Auf Karte anpassen"]'
    ) as HTMLButtonElement | null;
    const accordion = container.querySelector('.mini-map-accordion');
    expect(mapToggleBtn?.getAttribute('aria-expanded')).toBe('false');
    expect(accordion?.classList.contains('is-expanded')).toBe(false);

    mapToggleBtn?.click();
    await nextTick();

    expect(mapToggleBtn?.getAttribute('aria-expanded')).toBe('true');
    expect(accordion?.classList.contains('is-expanded')).toBe(true);

    cleanUp();
  });

  it('zeigt bei komplettem Suchausfall den Fehlerhinweis statt leerer Trefferliste und öffnet Feedback', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        headers: new Headers({ 'X-Places-Error': 'photon:timeout;nominatim:http_503' }),
        json: async () => [],
      })
    );

    const { container, cleanUp } = await mountFields();
    await nextTick();

    const input = container.querySelector('input[role="combobox"]') as HTMLInputElement;
    input.dispatchEvent(new FocusEvent('focus'));
    input.value = 'Wismar';
    input.dispatchEvent(new Event('input'));
    await nextTick();

    await vi.advanceTimersByTimeAsync(350);
    await nextTick();

    const errorEl = container.querySelector('[data-testid="schedule-location-search-error"]');
    expect(errorEl).not.toBeNull();
    expect(errorEl?.textContent).toContain('Ortssuche momentan nicht erreichbar');
    expect(container.textContent).not.toContain('Keine Online-Treffer gefunden');

    const reportBtn = container.querySelector(
      '[data-testid="schedule-location-search-report-error-btn"]'
    ) as HTMLButtonElement;
    expect(reportBtn).not.toBeNull();
    reportBtn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    reportBtn.click();
    await nextTick();

    expect(useErrorNotifier().isFeedbackModalOpen.value).toBe(true);
    cleanUp();
  });
});
