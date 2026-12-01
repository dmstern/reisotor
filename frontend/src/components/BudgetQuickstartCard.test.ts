// @vitest-environment jsdom
import { createPinia, setActivePinia } from 'pinia';
import { createApp, h, nextTick } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BudgetQuickstartCard from './BudgetQuickstartCard.vue';
import { useAuthStore } from '../stores/auth';
import { useBudgetStore } from '../stores/budget';
import { useTripStore } from '../stores/trip';
import { isBudgetQuickstartDismissed } from '../utils/budgetQuickstart';

vi.mock('../api/client', () => ({
  ApiError: class ApiError extends Error {
    status: number;
    constructor(status: number, message: string) {
      super(message);
      this.status = status;
    }
  },
  api: {
    get: vi.fn().mockImplementation((url: string) => {
      if (url.includes('/categories')) {
        return Promise.resolve({ categories: [] });
      }

      return Promise.resolve([]);
    }),
    post: vi.fn().mockResolvedValue({}),
    put: vi.fn().mockResolvedValue({}),
    delete: vi.fn().mockResolvedValue({}),
  },
}));

class MockEventSource {
  addEventListener() {}
  removeEventListener() {}
  close() {}
}

describe('BudgetQuickstartCard', () => {
  let pinia: ReturnType<typeof createPinia>;

  beforeEach(async () => {
    vi.stubGlobal('EventSource', MockEventSource);
    localStorage.clear();
    pinia = createPinia();
    setActivePinia(pinia);

    const auth = useAuthStore();
    auth.user = { id: 7, username: 'alice', avatar: '🧑' };

    const tripStore = useTripStore();
    tripStore.trips = [
      {
        id: 1,
        name: 'Testtrip',
        destination: null,
        start_date: null,
        end_date: null,
        maps_link: null,
        lat: null,
        lng: null,
        image_url: null,
        packing_category_required: 1,
        weather_model: 'ecmwf_ifs025',
      },
    ];
    tripStore.currentTripId = 1;
    await useBudgetStore().load();
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  function mountCard(handlers?: {
    onDismiss?: () => void;
    onCreateExpense?: () => void;
    onApplied?: (preset?: string) => void;
  }) {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const app = createApp({
      render: () =>
        h(BudgetQuickstartCard, {
          onDismiss: handlers?.onDismiss,
          onCreateExpense: handlers?.onCreateExpense,
          onApplied: handlers?.onApplied,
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

  it('renders solo mode without group presets and allows saving target or opening expense entry', async () => {
    const budgetStore = useBudgetStore();
    budgetStore.users = [{ id: 7, username: 'alice', avatar: '🧑' }];
    budgetStore.budgets = [
      { id: 1, trip_id: 1, name: 'Gemeinsames Budget', owner_id: null, target_amount: null },
    ];

    const soloSpy = vi.spyOn(budgetStore, 'applySoloQuickstartTarget').mockResolvedValue(undefined);
    const onCreateExpense = vi.fn();
    const onApplied = vi.fn();
    const { container, cleanUp } = mountCard({ onCreateExpense, onApplied });
    await nextTick();

    expect(container.querySelectorAll('.preset-card')).toHaveLength(0);
    expect(container.textContent).toContain('Starte mit deinem Reisebudget');

    const expenseBtn = Array.from(container.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('Erste Ausgabe erfassen')
    );
    expenseBtn?.click();
    expect(onCreateExpense).toHaveBeenCalledTimes(1);

    const input = container.querySelector('input[type="number"]') as HTMLInputElement;
    input.value = '800';
    input.dispatchEvent(new Event('input'));
    await nextTick();

    const form = container.querySelector('form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await Promise.resolve();
    await nextTick();

    expect(soloSpy).toHaveBeenCalledWith(1, 800);
    expect(isBudgetQuickstartDismissed(1)).toBe(true);
    expect(onApplied).toHaveBeenCalledTimes(1);

    cleanUp();
  });

  it('renders all 3 presets in group trips and applies selected preset with optional target', async () => {
    const budgetStore = useBudgetStore();
    budgetStore.users = [
      { id: 7, username: 'alice', avatar: '🧑' },
      { id: 8, username: 'bob', avatar: '👨' },
    ];
    budgetStore.budgets = [
      { id: 1, trip_id: 1, name: 'Gemeinsames Budget', owner_id: null, target_amount: null },
    ];

    const presetSpy = vi.spyOn(budgetStore, 'applyQuickstartPreset').mockResolvedValue(undefined);
    const onApplied = vi.fn();
    const { container, cleanUp } = mountCard({ onApplied });
    await nextTick();

    const presetButtons = container.querySelectorAll<HTMLButtonElement>('.preset-card');
    expect(presetButtons).toHaveLength(3);
    expect(container.textContent).toContain('Alles gemeinsam');
    expect(container.textContent).toContain('Gemeinsame Kasse + eigenes Taschengeld');
    expect(container.textContent).toContain('Jeder zahlt für sich');

    const input = container.querySelector('input[type="number"]') as HTMLInputElement;
    input.value = '1500';
    input.dispatchEvent(new Event('input'));
    await nextTick();

    const sharedAndPrivateBtn = container.querySelector<HTMLButtonElement>(
      '[data-preset="shared_and_private"]'
    );
    sharedAndPrivateBtn?.click();
    await Promise.resolve();
    await nextTick();

    expect(presetSpy).toHaveBeenCalledWith({
      tripId: 1,
      preset: 'shared_and_private',
      currentUserId: 7,
      targetAmount: 1500,
    });
    expect(isBudgetQuickstartDismissed(1)).toBe(true);
    expect(onApplied).toHaveBeenCalledWith('shared_and_private');

    cleanUp();
  });

  it('persists dismissal in localStorage and emits dismiss on Später click', async () => {
    const budgetStore = useBudgetStore();
    budgetStore.users = [
      { id: 7, username: 'alice', avatar: '🧑' },
      { id: 8, username: 'bob', avatar: '👨' },
    ];

    const onDismiss = vi.fn();
    const { container, cleanUp } = mountCard({ onDismiss });
    await nextTick();

    const dismissBtn = container.querySelector<HTMLButtonElement>('.quickstart-dismiss-btn');
    dismissBtn?.click();

    expect(isBudgetQuickstartDismissed(1)).toBe(true);
    expect(onDismiss).toHaveBeenCalledTimes(1);

    cleanUp();
  });
});
