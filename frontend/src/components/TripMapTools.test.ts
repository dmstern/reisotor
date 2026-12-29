// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import TripMapTools from './TripMapTools.vue';

describe('TripMapTools', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  function mountComponent(props: Record<string, unknown> = {}, emitListeners = {}) {
    const container = document.createElement('div');
    document.body.appendChild(container);

    const app = createApp({
      render: () =>
        h(TripMapTools, {
          vacationPointsCount: 1,
          homePointsCount: 1,
          accommodationPointsCount: 1,
          totalAccommodationsCount: 1,
          allTripPhotosLoaded: true,
          allTripPhotoPointsCount: 3,
          hasOwnPosition: true,
          ...props,
          ...emitListeners,
        }),
    });
    app.use(createPinia());
    app.mount(container);
    return {
      container,
      unmount: () => {
        app.unmount();
        container.remove();
      },
    };
  }

  it('renders all 4 floating map buttons and merges location button into focus button', async () => {
    const { container, unmount } = mountComponent();
    await nextTick();

    expect(container.querySelector('.map-filter-btn')).not.toBeNull();
    expect(container.querySelector('.focus-btn')).not.toBeNull();
    expect(container.querySelector('.location-btn')).toBeNull();
    expect(container.querySelector('.offline-download-btn')).toBeNull();
    expect(container.querySelector('.share-location-btn')).not.toBeNull();
    expect(container.querySelector('.record-btn')).not.toBeNull();

    unmount();
  });

  it('opens filter menu, displays excluded badge count, toggles filters including photos and section-all, and closes focus menu', async () => {
    const onTogglePhotosFilter = vi.fn();
    const onToggleStatusFilter = vi.fn();
    const onToggleAreaFilter = vi.fn();
    const onToggleCategoryFilter = vi.fn();
    const onToggleTourRoleFilter = vi.fn();
    const onToggleSectionAll = vi.fn();
    const onResetMapFilters = vi.fn();
    const { container, unmount } = mountComponent(
      {
        statusFilter: ['done'],
        areaFilter: ['vacation'],
        categoryOptions: ['Restaurant', 'Aktivität'],
      },
      {
        onTogglePhotosFilter,
        onToggleStatusFilter,
        onToggleAreaFilter,
        onToggleCategoryFilter,
        onToggleTourRoleFilter,
        onToggleSectionAll,
        onResetMapFilters,
      }
    );
    await nextTick();

    const filterBtn = container.querySelector<HTMLButtonElement>('.map-filter-btn');
    const focusBtn = container.querySelector<HTMLButtonElement>('.focus-btn');
    // Excluded count: status excludes 2 (planned, unplanned) + area excludes 1 (home) = 3
    expect(filterBtn?.textContent).toContain('3');

    // Öffne zuerst Fokus-Menü und prüfe, dass der Filter-Button es schließt
    focusBtn?.click();
    await nextTick();
    expect(document.body.querySelector('.focus-picker-menu')).not.toBeNull();

    filterBtn?.click();
    await nextTick();
    expect(
      document.body.querySelector('.focus-picker-menu:not(.dropdown-unfold-leave-active)')
    ).toBeNull();

    const filterMenu = document.body.querySelector('.map-filter-popover-menu');
    expect(filterMenu).not.toBeNull();
    const menuText = filterMenu?.textContent ?? '';
    expect(menuText).toContain('Fotos');
    expect(menuText).toContain('Orte mit Bildern');
    expect(menuText).toContain('Status');
    expect(menuText).toContain('Gemacht');
    expect(menuText).toContain('Geplant');
    expect(menuText).toContain('Ungeplant');
    expect(menuText).toContain('Bereich');
    expect(menuText).toContain('Urlaubsort');
    expect(menuText).toContain('Heimat');

    const photosLabel = Array.from(
      filterMenu?.querySelectorAll<HTMLLabelElement>('label.dropdown-item--multiselect') ?? []
    ).find((item) => item.textContent?.includes('Orte mit Bildern'));
    const photosCheckbox = photosLabel?.querySelector<HTMLInputElement>('input[type="checkbox"]');
    expect(photosCheckbox?.checked).toBe(true);
    photosCheckbox!.checked = false;
    photosCheckbox!.dispatchEvent(new Event('change', { bubbles: true }));
    await nextTick();
    expect(onTogglePhotosFilter).toHaveBeenCalledTimes(1);

    const plannedLabel = Array.from(
      filterMenu?.querySelectorAll<HTMLLabelElement>('label.dropdown-item--multiselect') ?? []
    ).find((item) => item.textContent?.includes('Geplant'));
    const plannedCheckbox = plannedLabel?.querySelector<HTMLInputElement>('input[type="checkbox"]');
    expect(plannedCheckbox).not.toBeNull();
    plannedCheckbox!.checked = true;
    plannedCheckbox!.dispatchEvent(new Event('change', { bubbles: true }));
    await nextTick();
    expect(onToggleStatusFilter).toHaveBeenCalledWith('planned');

    const homeLabel = Array.from(
      filterMenu?.querySelectorAll<HTMLLabelElement>('label.dropdown-item--multiselect') ?? []
    ).find((item) => item.textContent?.includes('Heimat'));
    const homeCheckbox = homeLabel?.querySelector<HTMLInputElement>('input[type="checkbox"]');
    expect(homeCheckbox).not.toBeNull();
    homeCheckbox!.checked = true;
    homeCheckbox!.dispatchEvent(new Event('change', { bubbles: true }));
    await nextTick();
    expect(onToggleAreaFilter).toHaveBeenCalledWith('home');

    const toggleAllBtn = filterMenu?.querySelector<HTMLButtonElement>('.section-toggle-all-btn');
    toggleAllBtn?.click();
    await nextTick();
    expect(onToggleSectionAll).toHaveBeenCalledWith('status');

    const resetBtn = Array.from(
      filterMenu?.querySelectorAll<HTMLButtonElement>('button') ?? []
    ).find((btn) => btn.textContent?.includes('Kartenfilter zurücksetzen'));
    resetBtn?.click();
    await nextTick();
    expect(onResetMapFilters).toHaveBeenCalledTimes(1);

    unmount();
  });

  it('shows filter-specific tooltip for disabled accommodations item when filters are active', async () => {
    const filteredMount = mountComponent({
      accommodationPointsCount: 0,
      totalAccommodationsCount: 1,
      statusFilter: ['done'],
    });
    await nextTick();

    filteredMount.container.querySelector<HTMLButtonElement>('.focus-btn')?.click();
    await nextTick();

    const filteredItem = Array.from(
      document.body.querySelectorAll<HTMLButtonElement>('.focus-picker-menu button')
    ).find((btn) => btn.textContent?.includes('Auf Unterkünfte fokussieren'));
    expect(filteredItem?.disabled).toBe(true);
    expect(filteredItem?.getAttribute('title')).toBe('Keine Unterkünfte im aktuellen Filter');
    filteredMount.unmount();
    await nextTick();

    const unfilteredMount = mountComponent({
      accommodationPointsCount: 0,
      totalAccommodationsCount: 1,
      statusFilter: [],
    });
    await nextTick();

    unfilteredMount.container.querySelector<HTMLButtonElement>('.focus-btn')?.click();
    await nextTick();

    const unfilteredItem = Array.from(
      document.body.querySelectorAll<HTMLButtonElement>('.focus-picker-menu button')
    ).find((btn) => btn.textContent?.includes('Auf Unterkünfte fokussieren'));
    expect(unfilteredItem?.disabled).toBe(true);
    expect(unfilteredItem?.getAttribute('title')).toBe(
      'Unterkünfte haben keinen Standort auf der Karte (Standort im Spot per Maps-Link oder Pin festlegen)'
    );
    unfilteredMount.unmount();
  });

  it('keeps focus button enabled even when no vacation/home points exist so location and orientation remain accessible', async () => {
    const { container, unmount } = mountComponent({
      vacationPointsCount: 0,
      homePointsCount: 0,
    });
    await nextTick();

    const focusBtn = container.querySelector<HTMLButtonElement>('.focus-btn');
    expect(focusBtn?.disabled).toBe(false);

    unmount();
  });

  it('removes "Alle angezeigten Orte" and emits fit-home and focus-all-photos from the focus menu', async () => {
    const onFitHome = vi.fn();
    const onFocusAllPhotos = vi.fn();
    const onOpenFocusMenu = vi.fn();
    const { container, unmount } = mountComponent(
      {},
      {
        onFitHome,
        onFocusAllPhotos,
        onOpenFocusMenu,
      }
    );
    await nextTick();

    const focusBtn = container.querySelector<HTMLButtonElement>('.focus-btn');
    focusBtn?.click();
    await nextTick();

    expect(onOpenFocusMenu).toHaveBeenCalledTimes(1);

    const fitAllItem = document.body.querySelector<HTMLButtonElement>(
      '.picker-menu [title="Auf alle angezeigten Orte auf der Karte fokussieren"]'
    );
    expect(fitAllItem).toBeNull();

    const fitHomeItem = document.body.querySelector<HTMLButtonElement>(
      '.picker-menu [title="Auf die Heimatorte fokussieren"]'
    );
    expect(fitHomeItem).not.toBeNull();
    fitHomeItem?.click();
    await nextTick();

    expect(onFitHome).toHaveBeenCalledTimes(1);

    focusBtn?.click();
    await nextTick();

    const photosItem = document.body.querySelector<HTMLButtonElement>(
      '.picker-menu [title="Auf 3 Fotos mit Standort fokussieren"]'
    );
    expect(photosItem).not.toBeNull();
    photosItem?.click();
    await nextTick();

    expect(onFocusAllPhotos).toHaveBeenCalledTimes(1);

    unmount();
  });

  it('shows jump-my-location, only members sharing a position, and orientation controls in the merged focus menu', async () => {
    const onJumpMyLocation = vi.fn();
    const onJumpMemberLocation = vi.fn();
    const onSetOrientationMode = vi.fn();
    const { container, unmount } = mountComponent(
      {
        otherMembers: [
          { id: 2, username: 'Amari', avatar: '🐼' },
          { id: 3, username: 'Alex', avatar: '🐱' },
        ],
        hasMemberPosition: (id: number) => id === 2,
      },
      {
        onJumpMyLocation,
        onJumpMemberLocation,
        onSetOrientationMode,
      }
    );
    await nextTick();

    const focusBtn = container.querySelector<HTMLButtonElement>('.focus-btn');
    focusBtn?.click();
    await nextTick();

    const menuText = document.body.querySelector('.picker-menu')?.textContent ?? '';
    expect(menuText).toContain('Zu meinem Standort springen');
    expect(menuText).toContain('Zu Standort von Amari springen');
    expect(menuText).not.toContain('Zu Standort von Alex springen');
    expect(menuText).not.toContain('Nur Tourziele');

    const myLocBtn = document.body.querySelector<HTMLButtonElement>(
      '.picker-menu [title="Auf meinen aktuellen Standort zentrieren"]'
    );
    myLocBtn?.click();
    await nextTick();
    expect(onJumpMyLocation).toHaveBeenCalledTimes(1);

    focusBtn?.click();
    await nextTick();
    const memberBtn = document.body.querySelector<HTMLButtonElement>(
      '.picker-menu [title="Amari teilt gerade den Standort"]'
    );
    memberBtn?.click();
    await nextTick();
    expect(onJumpMemberLocation).toHaveBeenCalledWith(2);

    unmount();
  });
});
