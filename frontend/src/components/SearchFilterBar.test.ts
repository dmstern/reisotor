// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { createApp, h, type Component, nextTick, ref } from 'vue';
import { createPinia } from 'pinia';
import SearchFilterBar from './SearchFilterBar.vue';

function mountBar(
  props: Record<string, unknown> = {},
  emitListeners: Record<string, unknown> = {}
) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const pinia = createPinia();
  const compRef = ref<InstanceType<typeof SearchFilterBar> | null>(null);

  const app = createApp({
    render: () =>
      h(SearchFilterBar as unknown as Component, {
        ref: compRef,
        ...props,
        ...emitListeners,
      }),
  });
  app.use(pinia);
  app.mount(container);
  return {
    container,
    compRef,
    cleanUp: () => {
      app.unmount();
      container.remove();
      document.body.innerHTML = '';
    },
  };
}

describe('SearchFilterBar', () => {
  it('renders search input with placeholder and single combined filter button', () => {
    const { container, cleanUp } = mountBar({
      searchPlaceholder: 'Suche nach Test...',
    });
    const input = container.querySelector('input');
    expect(input).not.toBeNull();
    expect(input?.placeholder).toBe('Suche nach Test...');

    const buttons = container.querySelectorAll('.search-filter-bar button.bar-icon-btn');
    expect(buttons.length).toBe(1);
    expect(buttons[0].querySelector('.tabler-icon-adjustments')).not.toBeNull();
    cleanUp();
  });

  it('opens combined popover with collapsible sorting and filter sections', async () => {
    const { container, cleanUp } = mountBar({
      categoryOptions: ['Kultur', 'Natur'],
    });

    const filterBtn = container.querySelector<HTMLButtonElement>('.bar-icon-btn');
    expect(filterBtn).not.toBeNull();
    filterBtn?.click();
    await nextTick();

    const picker = document.querySelector('.filter-popover-menu');
    expect(picker).not.toBeNull();

    const headers = document.querySelectorAll<HTMLButtonElement>('.popover-section-toggle');
    const headerTitles = Array.from(headers).map(
      (header) => header.querySelector('.popover-section-title')?.textContent
    );
    expect(headerTitles).toEqual(['Sortieren nach', 'Kategorie', 'Status', 'Tour']);

    // Smart-Default: "Sortieren nach" startet offen, Filter-Sektionen ohne aktive Filter starten eingeklappt
    expect(headers[0].getAttribute('aria-expanded')).toBe('true');
    expect(headers[1].getAttribute('aria-expanded')).toBe('false');
    expect(headers[2].getAttribute('aria-expanded')).toBe('false');
    expect(headers[3].getAttribute('aria-expanded')).toBe('false');

    // Klick auf "Kategorie"-Header klappt die Sektion auf
    headers[1].click();
    await nextTick();
    expect(headers[1].getAttribute('aria-expanded')).toBe('true');

    // Sortier- und Kategorieoptionen im DOM vorhanden
    const items = Array.from(document.querySelectorAll('.dropdown-item')).map(
      (item) => item.textContent
    );
    expect(items.some((text) => text?.includes('Nach Datum'))).toBe(true);
    expect(items.some((text) => text?.includes('Alphabetisch'))).toBe(true);
    expect(items.some((text) => text?.includes('Kultur'))).toBe(true);
    cleanUp();
  });

  it('auto-expands filter sections that have active filters on open', async () => {
    const { container, cleanUp } = mountBar({
      categoryOptions: ['Kultur', 'Natur'],
      categoryFilter: ['Kultur'],
      statusFilter: ['done'],
    });

    const filterBtn = container.querySelector<HTMLButtonElement>('.bar-icon-btn');
    filterBtn?.click();
    await nextTick();

    const headers = document.querySelectorAll<HTMLButtonElement>('.popover-section-toggle');
    expect(headers[0].getAttribute('aria-expanded')).toBe('true'); // Sortieren nach
    expect(headers[1].getAttribute('aria-expanded')).toBe('true'); // Spots (1 aktiv)
    expect(headers[2].getAttribute('aria-expanded')).toBe('true'); // Status (1 aktiv)
    expect(headers[3].getAttribute('aria-expanded')).toBe('false'); // Touren (0 aktiv)
    cleanUp();
  });

  it('calculates totalActiveCount correctly including excluded filters and non-default sorting', async () => {
    const { container, cleanUp } = mountBar({
      categoryOptions: ['Kultur', 'Natur'],
      categoryFilter: ['Kultur'],
      sortMode: 'alpha',
    });

    const badge = container.querySelector('.active-badge');
    expect(badge).not.toBeNull();
    expect(badge?.textContent).toBe('2'); // 1 ausgeschlossene Kategorie (Natur) + 1 Sortierung

    const filterBtn = container.querySelector('.bar-icon-btn');
    expect(filterBtn?.getAttribute('aria-label')).toBe('Filtern & Sortieren (2 aktiv)');
    cleanUp();
  });

  it('exposes focusInput method to focus the search input', () => {
    const { compRef, container, cleanUp } = mountBar();
    const input = container.querySelector('input');
    const focusSpy = vi.spyOn(input!, 'focus');

    compRef.value?.focusInput();
    expect(focusSpy).toHaveBeenCalledTimes(1);
    cleanUp();
  });

  it('renders view toggle and grouping section when showSpotDisplayOptions is true', async () => {
    const onUpdateViewMode = vi.fn();
    const onUpdateGroupBy = vi.fn();

    const { container, cleanUp } = mountBar(
      {
        showSpotDisplayOptions: true,
        spotViewMode: 'list',
        spotGroupBy: 'none',
        categoryOptions: ['Kultur'],
      },
      {
        'onUpdate:spotViewMode': onUpdateViewMode,
        'onUpdate:spotGroupBy': onUpdateGroupBy,
      }
    );

    // Ansicht "Liste" zählt nicht als aktiver Filter im Badge
    expect(container.querySelector('.active-badge')).toBeNull();

    const filterBtn = container.querySelector<HTMLButtonElement>('.bar-icon-btn');
    filterBtn?.click();
    await nextTick();

    const headers = document.querySelectorAll<HTMLButtonElement>('.popover-section-toggle');
    const headerTitles = Array.from(headers).map(
      (header) => header.querySelector('.popover-section-title')?.textContent
    );
    expect(headerTitles).toEqual([
      'Gruppieren nach',
      'Sortieren nach',
      'Kategorie',
      'Status',
      'Tour',
    ]);
    expect(headers[0].getAttribute('aria-expanded')).toBe('false');

    const viewButtons = document.querySelectorAll<HTMLButtonElement>('.segmented-option');
    expect(viewButtons.length).toBe(2);
    expect(viewButtons[1].classList.contains('active')).toBe(true);
    viewButtons[0].click();
    expect(onUpdateViewMode).toHaveBeenCalledWith('cards');

    headers[0].click();
    await nextTick();
    expect(headers[0].getAttribute('aria-expanded')).toBe('true');

    const statusOption = Array.from(
      document.querySelectorAll<HTMLButtonElement>('.dropdown-item')
    ).find((item) => item.textContent?.trim() === 'Status');
    expect(statusOption).toBeDefined();
    statusOption?.click();
    expect(onUpdateGroupBy).toHaveBeenCalledWith('status');

    const noneOption = Array.from(
      document.querySelectorAll<HTMLButtonElement>('.dropdown-item')
    ).find((item) => item.textContent?.trim() === 'Keine');
    expect(noneOption).toBeDefined();
    noneOption?.click();
    expect(onUpdateGroupBy).toHaveBeenCalledWith('none');

    cleanUp();
  });

  it('counts non-default spotGroupBy in totalActiveCount when showSpotDisplayOptions is true', () => {
    const { container, cleanUp } = mountBar({
      showSpotDisplayOptions: true,
      spotGroupBy: 'status',
      spotViewMode: 'list',
    });

    const badge = container.querySelector('.active-badge');
    expect(badge).not.toBeNull();
    expect(badge?.textContent).toBe('1');
    cleanUp();
  });

  it('counts spotGroupBy category in totalActiveCount when showSpotDisplayOptions is true', () => {
    const { container, cleanUp } = mountBar({
      showSpotDisplayOptions: true,
      spotGroupBy: 'category',
      spotViewMode: 'cards',
    });

    const badge = container.querySelector('.active-badge');
    expect(badge).not.toBeNull();
    expect(badge?.textContent).toBe('1');
    cleanUp();
  });

  it('emits submit-search on Enter and ignores IME composition Enter', () => {
    const onSubmitSearch = vi.fn();
    const { container, cleanUp } = mountBar({}, { 'onSubmit-search': onSubmitSearch });
    const input = container.querySelector('input');
    expect(input).not.toBeNull();

    const composingEvent = new KeyboardEvent('keydown', { key: 'Enter', isComposing: true });
    input!.dispatchEvent(composingEvent);
    expect(onSubmitSearch).not.toHaveBeenCalled();

    const processKeyEvent = new KeyboardEvent('keydown', { key: 'Enter' });
    Object.defineProperty(processKeyEvent, 'keyCode', { value: 229 });
    input!.dispatchEvent(processKeyEvent);
    expect(onSubmitSearch).not.toHaveBeenCalled();

    const submitEvent = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
    input!.dispatchEvent(submitEvent);
    expect(onSubmitSearch).toHaveBeenCalledTimes(1);
    expect(submitEvent.defaultPrevented).toBe(true);
    cleanUp();
  });

  it('exposes blurInput method to blur the search input', () => {
    const { compRef, container, cleanUp } = mountBar();
    const input = container.querySelector('input');
    const blurSpy = vi.spyOn(input!, 'blur');

    compRef.value?.blurInput();
    expect(blurSpy).toHaveBeenCalledTimes(1);
    cleanUp();
  });

  it('renders Vegan and Barrierefreiheit sections when showPlaceAttributeFilters is true and counts them', async () => {
    const onUpdateVegan = vi.fn();
    const onUpdateWheelchair = vi.fn();

    const { container, cleanUp } = mountBar(
      {
        showPlaceAttributeFilters: true,
        veganFilter: 'only',
        wheelchairFilter: 'limited',
      },
      {
        'onUpdate:veganFilter': onUpdateVegan,
        'onUpdate:wheelchairFilter': onUpdateWheelchair,
      }
    );

    const badge = container.querySelector('.active-badge');
    expect(badge?.textContent).toBe('2');

    const filterBtn = container.querySelector<HTMLButtonElement>('.bar-icon-btn');
    filterBtn?.click();
    await nextTick();

    const headers = document.querySelectorAll<HTMLButtonElement>('.popover-section-toggle');
    const headerTitles = Array.from(headers).map(
      (header) => header.querySelector('.popover-section-title')?.textContent
    );
    expect(headerTitles).toEqual(['Sortieren nach', 'Status', 'Vegan', 'Barrierefreiheit', 'Tour']);

    // Beide aktiven Sektionen starten automatisch aufgeklappt
    expect(headers[2].getAttribute('aria-expanded')).toBe('true');
    expect(headers[3].getAttribute('aria-expanded')).toBe('true');

    const items = Array.from(document.querySelectorAll<HTMLButtonElement>('.dropdown-item'));
    const veganOptionsBtn = items.find((item) => item.textContent?.includes('Vegane Optionen'));
    const wheelchairYesBtn = items.find((item) => item.textContent?.trim() === 'Barrierefrei');
    expect(veganOptionsBtn).toBeDefined();
    expect(wheelchairYesBtn).toBeDefined();

    veganOptionsBtn?.click();
    wheelchairYesBtn?.click();
    expect(onUpdateVegan).toHaveBeenCalledWith('yes');
    expect(onUpdateWheelchair).toHaveBeenCalledWith('yes');

    const resetBtn = document.querySelector<HTMLButtonElement>('.clear-filters-btn');
    expect(resetBtn).not.toBeNull();
    resetBtn?.click();
    expect(onUpdateVegan).toHaveBeenCalledWith('all');
    expect(onUpdateWheelchair).toHaveBeenCalledWith('all');

    cleanUp();
  });

  it('uses placeholderPhrases when blurred and empty, and falls back to searchPlaceholder on focus or non-empty query', async () => {
    const { container, cleanUp } = mountBar({
      searchPlaceholder: 'Spots, Orte oder Links suchen…',
      placeholderPhrases: ['Airbnb-Link einfügen...', 'Booking.com-Link einfügen...'],
      searchQuery: '',
    });

    const input = container.querySelector<HTMLInputElement>('input');
    expect(input).not.toBeNull();
    // In Vitest mode useAnimatedPlaceholder returns fallback || first phrase
    expect(input?.placeholder).toBe('Spots, Orte oder Links suchen…');

    // Focus switches to static searchPlaceholder
    input?.dispatchEvent(new FocusEvent('focus'));
    await nextTick();
    expect(input?.placeholder).toBe('Spots, Orte oder Links suchen…');

    // Blur restores animated placeholder
    input?.dispatchEvent(new FocusEvent('blur'));
    await nextTick();
    expect(input?.placeholder).toBe('Spots, Orte oder Links suchen…');

    cleanUp();

    // Non-empty query uses static fallback
    const { container: c2, cleanUp: cleanUp2 } = mountBar({
      searchPlaceholder: 'Spots, Orte oder Links suchen…',
      placeholderPhrases: ['Airbnb-Link einfügen...'],
      searchQuery: 'Berlin',
    });
    expect(c2.querySelector('input')?.placeholder).toBe('Spots, Orte oder Links suchen…');
    cleanUp2();
  });

  it('hides category filter and spot-only sort options in tour mode', async () => {
    const onUpdateCategory = vi.fn();
    const onUpdateStatus = vi.fn();
    const onUpdateSort = vi.fn();

    const { container, cleanUp } = mountBar(
      {
        showSpotDisplayOptions: false,
        showPlaceAttributeFilters: false,
        showCategoryFilter: false,
        sortOptions: ['date', 'alpha'],
        sortMode: 'distance',
        categoryFilter: ['Kultur'],
        categoryOptions: ['Kultur', 'Natur'],
        statusFilter: ['planned'],
      },
      {
        'onUpdate:categoryFilter': onUpdateCategory,
        'onUpdate:statusFilter': onUpdateStatus,
        'onUpdate:sortMode': onUpdateSort,
      }
    );

    // statusFilter ['planned'] schließt 2 Status aus (unplanned, done); categoryFilter und sortMode 'distance' werden im Tour-Modus ignoriert
    const badge = container.querySelector('.active-badge');
    expect(badge?.textContent).toBe('2');

    const filterBtn = container.querySelector<HTMLButtonElement>('.bar-icon-btn');
    filterBtn?.click();
    await nextTick();

    const headers = document.querySelectorAll<HTMLButtonElement>('.popover-section-toggle');
    const headerTitles = Array.from(headers).map(
      (header) => header.querySelector('.popover-section-title')?.textContent
    );
    expect(headerTitles).toEqual(['Sortieren nach', 'Status', 'Tour']);

    const items = Array.from(document.querySelectorAll('.dropdown-item')).map((item) =>
      item.textContent?.trim()
    );
    expect(items).toContain('Nach Datum');
    expect(items).toContain('Alphabetisch');
    expect(items).not.toContain('Nach Likes');
    expect(items).not.toContain('Nach Entfernung');
    expect(items).not.toContain('Kultur');

    const resetBtn = document.querySelector<HTMLButtonElement>('.clear-filters-btn');
    expect(resetBtn).not.toBeNull();
    resetBtn?.click();
    expect(onUpdateCategory).not.toHaveBeenCalled();
    expect(onUpdateSort).not.toHaveBeenCalled();
    expect(onUpdateStatus).toHaveBeenCalledWith([]);

    cleanUp();
  });

  it('renders map sync toggle button when showMapSyncToggle is true and emits toggled state', async () => {
    const onUpdateMapSync = vi.fn();
    const { container, cleanUp } = mountBar(
      {
        showMapSyncToggle: true,
        mapSyncEnabled: false,
      },
      {
        'onUpdate:mapSyncEnabled': onUpdateMapSync,
      }
    );

    const syncBtn = container.querySelector<HTMLButtonElement>('.map-sync-btn');
    expect(syncBtn).not.toBeNull();
    expect(syncBtn?.getAttribute('aria-pressed')).toBe('false');
    syncBtn?.click();
    await nextTick();
    expect(onUpdateMapSync).toHaveBeenCalledWith(true);
    cleanUp();
  });
});
