// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import BudgetPotCard from './BudgetPotCard.vue';
import { useBudgetStore } from '../stores/budget';
import type { Budget, BudgetExpense } from '../api/types';

vi.mock('../api/client', () => ({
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

describe('BudgetPotCard', () => {
  let pinia: ReturnType<typeof createPinia>;

  beforeEach(() => {
    vi.stubGlobal('EventSource', MockEventSource);
    pinia = createPinia();
    setActivePinia(pinia);
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  function mountCard(
    budget: Budget,
    handlers?: {
      onEdit?: (budget: Budget) => void;
      onEditExpense?: (expense: BudgetExpense) => void;
    }
  ) {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const app = createApp({
      render: () =>
        h(BudgetPotCard, {
          budget,
          onEdit: handlers?.onEdit,
          onEditExpense: handlers?.onEditExpense,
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

  it('shows net spent and remaining budget strictly from assigned expenses', async () => {
    const store = useBudgetStore();
    const pot1: Budget = {
      id: 1,
      trip_id: 1,
      name: 'Urlaubskasse',
      owner_id: null,
      target_amount: 500,
    };
    const pot2: Budget = {
      id: 2,
      trip_id: 1,
      name: 'Camping',
      owner_id: null,
      target_amount: 200,
    };
    store.budgets = [pot1, pot2];
    store.expenses = [
      {
        id: 1,
        trip_id: 1,
        title: 'Supermarkt',
        amount: 85,
        paid_by_user_id: 1,
        category: 'Supermarkt & Lebensmittel',
        date: null,
        note: null,
        budget_id: 1,
      },
      {
        id: 2,
        trip_id: 1,
        title: 'Gaskartusche',
        amount: 30,
        paid_by_user_id: 1,
        category: 'Sonstiges',
        date: null,
        note: null,
        budget_id: 2,
      },
    ];

    const { cleanUp } = mountCard(pot1);
    await nextTick();

    const meterRow = document.querySelector('.total-section .meter-row');
    expect(meterRow?.textContent).toContain('85.00');
    expect(meterRow?.textContent).toContain('500.00');
    expect(document.querySelector('.remaining-line')?.textContent).toContain('415.00');

    cleanUp();
  });

  it('offers "Ziel festlegen" without inline target input when target_amount is null', async () => {
    const store = useBudgetStore();
    const noTargetPot: Budget = {
      id: 1,
      trip_id: 1,
      name: 'Hauptbudget',
      owner_id: null,
      target_amount: null,
    };
    store.budgets = [noTargetPot];
    store.expenses = [];

    const onEdit = vi.fn();
    const { cleanUp } = mountCard(noTargetPot, { onEdit });
    await nextTick();

    expect(document.querySelector('input[type="number"]')).toBeNull();
    const targetBtn = document.querySelector('.set-target-btn') as HTMLButtonElement;
    expect(targetBtn?.textContent).toContain('Ziel festlegen');
    targetBtn.click();
    expect(onEdit).toHaveBeenCalledWith(noTargetPot);

    cleanUp();
  });

  it('shows credits pill and toggles inline credits list while keeping net spent accurate', async () => {
    const store = useBudgetStore();
    const pot: Budget = {
      id: 1,
      trip_id: 1,
      name: 'Urlaubskasse',
      owner_id: null,
      target_amount: 500,
    };
    store.budgets = [pot];
    store.expenses = [
      {
        id: 1,
        trip_id: 1,
        title: 'Ferienwohnung',
        amount: 300,
        paid_by_user_id: 1,
        category: 'Unterkunft',
        date: '2026-07-01',
        note: null,
        budget_id: 1,
      },
      {
        id: 2,
        trip_id: 1,
        title: 'Kaution zurück',
        amount: -50,
        paid_by_user_id: 1,
        category: 'Unterkunft',
        date: '2026-07-08',
        note: null,
        budget_id: 1,
      },
    ];

    const { cleanUp } = mountCard(pot);
    await nextTick();

    const meterRow = document.querySelector('.total-section .meter-row');
    expect(meterRow?.textContent).toContain('250.00');

    const creditsBtn = document.querySelector('.credits-toggle-badge') as HTMLButtonElement;
    expect(creditsBtn).not.toBeNull();
    expect(creditsBtn.textContent).toContain('+50.00');
    expect(creditsBtn.textContent).toContain('Gutschriften (1)');

    creditsBtn.click();
    await nextTick();
    expect(document.querySelector('.credits-box')?.textContent).toContain('Kaution zurück');

    cleanUp();
  });

  it('expands "Nach Kategorien (K)" and reveals inline category drilldown items on click', async () => {
    const store = useBudgetStore();
    const pot: Budget = {
      id: 1,
      trip_id: 1,
      name: 'Hauptbudget',
      owner_id: null,
      target_amount: 400,
    };
    store.budgets = [pot];
    store.expenses = [
      {
        id: 10,
        trip_id: 1,
        title: 'Trattoria',
        amount: 60,
        paid_by_user_id: 1,
        category: 'Essen & Trinken',
        date: '2026-07-02',
        note: null,
        budget_id: 1,
      },
      {
        id: 11,
        trip_id: 1,
        title: 'Unbekannt',
        amount: 20,
        paid_by_user_id: 1,
        category: null,
        date: null,
        note: null,
        budget_id: 1,
      },
    ];

    const onEditExpense = vi.fn();
    const { cleanUp } = mountCard(pot, { onEditExpense });
    await nextTick();

    const breakdownBtn = document.querySelector('.breakdown-toggle') as HTMLButtonElement;
    expect(breakdownBtn.textContent).toContain('Nach Kategorien (2)');
    breakdownBtn.click();
    await nextTick();

    const rows = document.querySelectorAll('.breakdown-row-btn');
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('Essen & Trinken');
    expect(rows[0].textContent).toContain('60.00');
    expect(rows[1].textContent).toContain('Ohne Kategorie');
    expect(rows[1].textContent).toContain('20.00');

    // Drilldown der ersten Kategorie direkt darunter öffnen
    (rows[0] as HTMLButtonElement).click();
    await nextTick();

    const drilldown = document.querySelector('.breakdown-group .drilldown-list');
    expect(drilldown?.textContent).toContain('Trattoria');

    const editExpenseBtn = drilldown?.querySelector('button') as HTMLButtonElement;
    editExpenseBtn.click();
    expect(onEditExpense).toHaveBeenCalledWith(expect.objectContaining({ id: 10 }));

    cleanUp();
  });
});
