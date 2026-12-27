// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { createApp, h, type Component, nextTick } from 'vue';
import { createPinia } from 'pinia';
import LocationSearchBar from './LocationSearchBar.vue';
import type { PlaceSearchResult } from '../composables/usePlaceSearch';

function mountLocationSearchBar(
  props: Record<string, unknown> = {},
  emitListeners: Record<string, unknown> = {}
) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const pinia = createPinia();

  const app = createApp({
    render: () =>
      h(LocationSearchBar as unknown as Component, {
        ...props,
        ...emitListeners,
      }),
  });

  app.use(pinia);
  app.mount(container);

  return {
    container,
    cleanUp: () => {
      app.unmount();
      container.remove();
      document.body.innerHTML = '';
    },
  };
}

describe('LocationSearchBar - solid glass feeling (#759)', () => {
  const defaultProps = {
    modelValue: '',
    isSearching: false,
    isOpen: false,
    results: [],
    activeIndex: -1,
    placeholder: 'Reiseziel, Stadt oder Maps-Link eingeben...',
    isDetailsVisible: false,
  };

  it('renders floating search wrap with glass bezel and flush inner input container', () => {
    const { container, cleanUp } = mountLocationSearchBar(defaultProps);

    const wrap = container.querySelector('.location-search-wrap');
    expect(wrap).not.toBeNull();

    const inner = wrap?.querySelector('.location-search-inner');
    expect(inner).not.toBeNull();

    const input = inner?.querySelector('[data-testid="location-search-input"]') as HTMLInputElement;
    expect(input).not.toBeNull();
    expect(input.placeholder).toBe('Reiseziel, Stadt oder Maps-Link eingeben...');

    const searchIcon = inner?.querySelector('.location-search-icon');
    expect(searchIcon).not.toBeNull();

    const infoPopover = inner?.querySelector('.search-info-popover');
    expect(infoPopover).not.toBeNull();

    cleanUp();
  });

  it('toggles is-focused only on search input focus and not when focusing the info popover button', async () => {
    const { container, cleanUp } = mountLocationSearchBar(defaultProps);

    const wrap = container.querySelector('.location-search-wrap');
    const input = container.querySelector(
      '[data-testid="location-search-input"]'
    ) as HTMLInputElement;
    const infoBtn = container.querySelector('.info-popover-btn') as HTMLButtonElement;

    expect(wrap?.classList.contains('is-focused')).toBe(false);

    infoBtn.dispatchEvent(new FocusEvent('focus'));
    await nextTick();
    expect(wrap?.classList.contains('is-focused')).toBe(false);

    input.dispatchEvent(new FocusEvent('focus'));
    await nextTick();
    expect(wrap?.classList.contains('is-focused')).toBe(true);

    input.dispatchEvent(new FocusEvent('blur'));
    await nextTick();
    expect(wrap?.classList.contains('is-focused')).toBe(false);

    cleanUp();
  });

  it('emits update:modelValue on text entry and updates input', async () => {
    let emittedValue = '';
    const { container, cleanUp } = mountLocationSearchBar(defaultProps, {
      'onUpdate:modelValue': (value: string) => {
        emittedValue = value;
      },
    });

    const input = container.querySelector('input[type="search"]') as HTMLInputElement;
    input.value = 'Lissabon';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();

    expect(emittedValue).toBe('Lissabon');
    cleanUp();
  });

  it('renders autocomplete results with glass dropdown when open', () => {
    const place: PlaceSearchResult = {
      id: '1',
      name: 'Lissabon',
      formatted_address: 'Lissabon, Portugal',
      address: 'Portugal',
      lat: 38.72,
      lng: -9.14,
    };

    const { container, cleanUp } = mountLocationSearchBar({
      ...defaultProps,
      isOpen: true,
      results: [place],
    });

    const dropdown = container.querySelector('.location-dropdown');
    expect(dropdown).not.toBeNull();

    const wrap = container.querySelector('.location-search-wrap');
    expect(wrap?.contains(dropdown)).toBe(false);

    const item = container.querySelector('.location-result-item');
    expect(item).not.toBeNull();
    expect(item?.textContent).toContain('Lissabon');

    cleanUp();
  });

  it('emits select when clicking an autocomplete item', async () => {
    const place: PlaceSearchResult = {
      id: '1',
      name: 'Lissabon',
      formatted_address: 'Lissabon, Portugal',
      address: 'Portugal',
      lat: 38.72,
      lng: -9.14,
    };

    let selectedPlace: PlaceSearchResult | null = null;
    const { container, cleanUp } = mountLocationSearchBar(
      {
        ...defaultProps,
        isOpen: true,
        results: [place],
      },
      {
        onSelect: (selected: PlaceSearchResult) => {
          selectedPlace = selected;
        },
      }
    );

    const item = container.querySelector('.location-result-item') as HTMLElement;
    item.click();
    await nextTick();

    expect(selectedPlace).toEqual(place);
    cleanUp();
  });

  it('adds has-details class only when isDetailsVisible is true', () => {
    const first = mountLocationSearchBar({ ...defaultProps, isDetailsVisible: false });
    expect(
      first.container.querySelector('.location-search-row')?.classList.contains('has-details')
    ).toBe(false);
    first.cleanUp();

    const second = mountLocationSearchBar({ ...defaultProps, isDetailsVisible: true });
    expect(
      second.container.querySelector('.location-search-row')?.classList.contains('has-details')
    ).toBe(true);
    second.cleanUp();
  });

  it('renders outage error state with report button instead of empty state when searchError is set', async () => {
    let reportCount = 0;
    const { container, cleanUp } = mountLocationSearchBar(
      {
        ...defaultProps,
        modelValue: 'Wismar',
        isOpen: true,
        results: [],
        searchError: {
          id: 1,
          summary: 'Ortssuche momentan nicht erreichbar',
          kind: 'api',
          errorName: 'Error',
          rawMessage: 'Suchdienste nicht erreichbar',
          timestamp: new Date().toISOString(),
          online: true,
        },
      },
      {
        onReportError: () => {
          reportCount++;
        },
      }
    );

    const errorItem = container.querySelector('[data-testid="location-search-error"]');
    expect(errorItem).not.toBeNull();
    expect(errorItem?.textContent).toContain('Ortssuche momentan nicht erreichbar');
    expect(container.textContent).not.toContain('Kein passender Ort gefunden');

    const reportBtn = container.querySelector(
      '[data-testid="location-search-report-error-btn"]'
    ) as HTMLButtonElement;
    expect(reportBtn).not.toBeNull();
    reportBtn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    reportBtn.click();
    await nextTick();

    expect(reportCount).toBe(1);
    cleanUp();
  });

  it('renders compact vegan trigger in search bar and 3-way SegmentedToggle in dropdown header (outside listbox)', async () => {
    let emittedVegan: string | null = null;
    const { container, cleanUp } = mountLocationSearchBar(
      {
        ...defaultProps,
        showVeganFilter: true,
        veganFilter: 'all',
        isOpen: true,
        results: [
          {
            id: 'osm:10',
            name: 'Veggie Eis',
            formatted_address: 'Eisweg 2, Hamburg',
            lat: 53.55,
            lng: 9.99,
            category: 'Café',
            vegan: 'yes',
          },
        ],
      },
      {
        'onUpdate:veganFilter': (val: string) => {
          emittedVegan = val;
        },
      }
    );

    const inner = container.querySelector('.location-search-inner');
    const trigger = inner?.querySelector(
      '[data-testid="location-vegan-trigger"]'
    ) as HTMLButtonElement;
    expect(trigger).not.toBeNull();

    const header = container.querySelector('[data-testid="location-vegan-header"]');
    const segmented = header?.querySelector('[data-testid="location-vegan-segmented"]');
    const listbox = container.querySelector('ul[role="listbox"]');
    expect(header).not.toBeNull();
    expect(segmented).not.toBeNull();
    expect(listbox?.contains(header)).toBe(false);
    expect(container.textContent).toContain('Vegane Optionen');

    const onlyBtn = Array.from(segmented?.querySelectorAll('button') ?? []).find((btn) =>
      btn.textContent?.includes('Rein vegan')
    ) as HTMLButtonElement;
    expect(onlyBtn).toBeDefined();
    onlyBtn.click();
    await nextTick();
    expect(emittedVegan).toBe('only');

    trigger.click();
    await nextTick();
    expect(emittedVegan).toBe('yes');
    cleanUp();
  });

  it('focuses search input when clicking vegan trigger and emits close on Escape or outside pointerdown', async () => {
    let closeCount = 0;
    let emittedVegan: string | null = null;
    const { container, cleanUp } = mountLocationSearchBar(
      {
        ...defaultProps,
        showVeganFilter: true,
        veganFilter: 'all',
        isOpen: true,
        results: [
          {
            id: 'osm:11',
            name: 'Bistro Grün',
            formatted_address: 'Grünstr. 1, Berlin',
            lat: 52.52,
            lng: 13.4,
            vegan: 'only',
          },
        ],
      },
      {
        'onUpdate:veganFilter': (val: string) => {
          emittedVegan = val;
        },
        onClose: () => {
          closeCount++;
        },
      }
    );

    const input = container.querySelector(
      '[data-testid="location-search-input"]'
    ) as HTMLInputElement;
    const trigger = container.querySelector(
      '[data-testid="location-vegan-trigger"]'
    ) as HTMLButtonElement;
    expect(document.activeElement).not.toBe(input);

    trigger.click();
    await nextTick();
    expect(emittedVegan).toBe('yes');
    expect(document.activeElement).toBe(input);

    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(closeCount).toBe(1);

    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(closeCount).toBe(2);

    cleanUp();
  });

  it('emits blur on focusout from vegan trigger to outside rootRef, but not when moving focus within rootRef', async () => {
    let blurCount = 0;
    const { container, cleanUp } = mountLocationSearchBar(
      {
        ...defaultProps,
        showVeganFilter: true,
        veganFilter: 'yes',
        isOpen: true,
      },
      {
        onBlur: () => {
          blurCount++;
        },
      }
    );

    const input = container.querySelector(
      '[data-testid="location-search-input"]'
    ) as HTMLInputElement;
    const trigger = container.querySelector(
      '[data-testid="location-vegan-trigger"]'
    ) as HTMLButtonElement;

    trigger.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: input }));
    await nextTick();
    expect(blurCount).toBe(0);

    trigger.dispatchEvent(
      new FocusEvent('focusout', { bubbles: true, relatedTarget: document.body })
    );
    await nextTick();
    expect(blurCount).toBe(1);

    cleanUp();
  });

  it('renders wheelchair trigger, 3-way SegmentedToggle, SpotWheelchairBadge and compact mode when both filters are active', async () => {
    let emittedWheelchair: string | null = null;
    const { container, cleanUp } = mountLocationSearchBar(
      {
        ...defaultProps,
        showVeganFilter: true,
        veganFilter: 'yes',
        showWheelchairFilter: true,
        wheelchairFilter: 'all',
        isOpen: true,
        results: [
          {
            id: 'osm:99',
            name: 'Barrierefreies Café',
            formatted_address: 'Hauptstraße 1, Berlin',
            lat: 52.52,
            lng: 13.405,
            category: 'Café',
            wheelchair: 'yes',
          },
        ],
      },
      {
        'onUpdate:wheelchairFilter': (val: string) => {
          emittedWheelchair = val;
        },
      }
    );

    const trigger = container.querySelector(
      '[data-testid="location-wheelchair-trigger"]'
    ) as HTMLButtonElement | null;
    expect(trigger).not.toBeNull();
    expect(container.querySelector('[data-testid="spot-wheelchair-badge"]')).not.toBeNull();
    expect(container.textContent).toContain('Barrierefrei');

    const segmented = container.querySelector('[data-testid="location-wheelchair-segmented"]');
    expect(segmented).not.toBeNull();

    const strictBtn = Array.from(segmented!.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('Barrierefrei')
    ) as HTMLButtonElement | undefined;
    expect(strictBtn).toBeDefined();
    strictBtn!.click();
    await nextTick();
    expect(emittedWheelchair).toBe('yes');

    trigger!.click();
    await nextTick();
    expect(emittedWheelchair).toBe('limited');

    cleanUp();

    const combined = mountLocationSearchBar({
      ...defaultProps,
      showVeganFilter: true,
      veganFilter: 'yes',
      showWheelchairFilter: true,
      wheelchairFilter: 'yes',
      isOpen: true,
      results: [],
    });
    expect(
      combined.container.querySelector('.search-right-actions.is-compact-triggers')
    ).not.toBeNull();
    expect(combined.container.textContent).toContain('Vegan- & Barrierefrei-Filter aktiv');
    combined.cleanUp();
  });

  it('emits loadMore only once on mousedown + click on the load-more button', async () => {
    let loadMoreCount = 0;
    const { container, cleanUp } = mountLocationSearchBar(
      {
        ...defaultProps,
        isOpen: true,
        hasMore: true,
        results: [
          {
            id: 'osm:1',
            name: 'Café Mitte',
            formatted_address: 'Mitte 1, Berlin',
            lat: 52.52,
            lng: 13.4,
            category: 'Café',
          },
        ],
      },
      {
        onLoadMore: () => {
          loadMoreCount += 1;
        },
      }
    );

    const loadMoreBtn = container.querySelector('.location-load-more') as HTMLButtonElement | null;
    expect(loadMoreBtn).not.toBeNull();
    expect(loadMoreBtn!.getAttribute('aria-label')).toBe('Weitere Orte suchen');

    loadMoreBtn!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    loadMoreBtn!.click();
    await nextTick();

    expect(loadMoreCount).toBe(1);
    cleanUp();
  });

  it('renders global search hint outside listbox only when showGlobalSearchHint is enabled', () => {
    const withoutHint = mountLocationSearchBar({
      ...defaultProps,
      isOpen: true,
      results: [
        {
          id: 'osm:1',
          name: 'Café Mitte',
          formatted_address: 'Mitte 1, Berlin',
          lat: 52.52,
          lng: 13.4,
        },
      ],
    });
    expect(
      withoutHint.container.querySelector('[data-testid="location-global-search-hint"]')
    ).toBeNull();
    withoutHint.cleanUp();

    const withHint = mountLocationSearchBar({
      ...defaultProps,
      showGlobalSearchHint: true,
      isOpen: true,
      results: [
        {
          id: 'osm:1',
          name: 'Café Mitte',
          formatted_address: 'Mitte 1, Berlin',
          lat: 52.52,
          lng: 13.4,
        },
      ],
    });
    const hint = withHint.container.querySelector('[data-testid="location-global-search-hint"]');
    const listbox = withHint.container.querySelector('ul[role="listbox"]');
    expect(hint).not.toBeNull();
    expect(listbox?.contains(hint)).toBe(false);
    expect(hint?.textContent).toContain('Drücke Enter');
    expect(hint?.textContent).toContain('globale Suche in der Spots-Übersicht');
    withHint.cleanUp();
  });
});
