// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import BudgetExpenseModal from './BudgetExpenseModal.vue';
import { useBudgetStore } from '../stores/budget';
import { useTripStore } from '../stores/trip';
import type { BudgetExpense } from '../api/types';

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

describe('BudgetExpenseModal', () => {
  let pinia: ReturnType<typeof createPinia>;

  beforeEach(async () => {
    vi.stubGlobal('EventSource', MockEventSource);
    localStorage.clear();
    pinia = createPinia();
    setActivePinia(pinia);
    useTripStore().currentTripId = 1;
    // Initiales Store-load() aus dem immediate Watcher abschließen lassen, bevor Tests Store-Daten setzen
    useBudgetStore();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  function mountModal(props: {
    modelValue: boolean;
    expense?: BudgetExpense | null;
    initialType?: 'expense' | 'income';
    'onUpdate:modelValue'?: (v: boolean) => void;
    onSaved?: () => void;
    onDeleted?: () => void;
  }) {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const app = createApp({
      render: () => h(BudgetExpenseModal, props),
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

  it('renders "Ausgabe eintragen" and hides budget select when only 1 budget exists', async () => {
    const store = useBudgetStore();
    store.budgets = [
      { id: 1, trip_id: 1, name: 'Hauptbudget', owner_id: null, target_amount: 500 },
    ];
    const submitSpy = vi
      .spyOn(store, 'submitExpense')
      .mockResolvedValue({} as unknown as BudgetExpense);

    const { cleanUp } = mountModal({ modelValue: true, expense: null });
    await nextTick();

    const titleEl = document.querySelector('.modal-head h2');
    expect(titleEl?.textContent).toContain('Ausgabe eintragen');
    expect(document.body.textContent).not.toContain('Weitere Angaben');
    expect(document.querySelectorAll('select').length).toBe(0);

    const titleInput = document.querySelector('input[placeholder*="Titel"]') as HTMLInputElement;
    titleInput.value = 'Eis';
    titleInput.dispatchEvent(new Event('input'));

    const amountInput = document.querySelector('input[type="number"]') as HTMLInputElement;
    amountInput.value = '8.5';
    amountInput.dispatchEvent(new Event('input'));

    const form = document.querySelector('form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit'));
    await nextTick();

    expect(submitSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Eis',
        amount: 8.5,
        budget_id: 1,
      })
    );

    cleanUp();
  });

  it('renders "Ausgabe bearbeiten" and populates fields in edit mode', async () => {
    const mockExpense: BudgetExpense = {
      id: 88,
      trip_id: 1,
      title: 'Konzertkarten',
      amount: 75,
      category: 'Aktivitäten & Ausflüge',
      paid_by_user_id: 1,
      date: '2026-07-12',
      note: 'Stehplatz',
      budget_id: 1,
    };

    const { cleanUp } = mountModal({ modelValue: true, expense: mockExpense });
    await nextTick();

    const titleEl = document.querySelector('.modal-head h2');
    expect(titleEl?.textContent).toContain('Ausgabe bearbeiten');

    const titleInput = document.querySelector('input[placeholder*="Titel"]') as HTMLInputElement;
    expect(titleInput?.value).toBe('Konzertkarten');

    const noteInput = document.querySelector('input[placeholder="Notiz"]') as HTMLInputElement;
    expect(noteInput?.value).toBe('Stehplatz');

    const deleteBtn = document.querySelector('button.btn--danger');
    expect(deleteBtn).not.toBeNull();
    expect(deleteBtn?.textContent).toContain('Löschen');

    cleanUp();
  });

  it('calls removeExpense and emits deleted when clicking delete button', async () => {
    const store = useBudgetStore();
    store.budgets = [
      { id: 1, trip_id: 1, name: 'Hauptbudget', owner_id: null, target_amount: 500 },
    ];
    const removeSpy = vi.spyOn(store, 'removeExpense').mockResolvedValue(undefined);
    const onDeleted = vi.fn();

    const mockExpense: BudgetExpense = {
      id: 88,
      trip_id: 1,
      title: 'Konzertkarten',
      amount: 75,
      category: 'Aktivitäten & Ausflüge',
      paid_by_user_id: 1,
      date: '2026-07-12',
      note: 'Stehplatz',
      budget_id: 1,
    };

    const { cleanUp } = mountModal({
      modelValue: true,
      expense: mockExpense,
      onDeleted,
    });
    await nextTick();

    const deleteBtn = document.querySelector('button.btn--danger') as HTMLButtonElement;
    expect(deleteBtn).not.toBeNull();
    deleteBtn.click();
    await nextTick();

    expect(removeSpy).toHaveBeenCalledWith(88);
    expect(onDeleted).toHaveBeenCalled();

    cleanUp();
  });

  it('renders "Gutschrift bearbeiten" and shows positive amount when expense has amount < 0', async () => {
    const mockIncome: BudgetExpense = {
      id: 99,
      trip_id: 1,
      title: 'Kaution zurück',
      amount: -100,
      category: 'Unterkunft',
      paid_by_user_id: 1,
      date: '2026-07-12',
      note: 'Ferienwohnung',
      budget_id: 1,
    };

    const { cleanUp } = mountModal({ modelValue: true, expense: mockIncome });
    await nextTick();

    const titleEl = document.querySelector('.modal-head h2');
    expect(titleEl?.textContent).toContain('Gutschrift bearbeiten');

    const amountInput = document.querySelector('input[type="number"]') as HTMLInputElement;
    expect(amountInput?.value).toBe('100');

    cleanUp();
  });

  it('renders "Gutschrift eintragen" and "Erstattung / Gutschrift" option when initialType is income', async () => {
    const { cleanUp } = mountModal({
      modelValue: true,
      expense: null,
      initialType: 'income',
    });
    await nextTick();

    const titleEl = document.querySelector('.modal-head h2');
    expect(titleEl?.textContent).toContain('Gutschrift eintragen');
    expect(document.body.textContent).toContain('Erstattung / Gutschrift');

    cleanUp();
  });

  it('allows choosing "Gemeinsam (Reisekasse / Barkasse)" and auto-assigns single budget_id', async () => {
    const store = useBudgetStore();
    await new Promise((resolve) => setTimeout(resolve, 0));
    store.users = [
      { id: 1, username: 'Alice', avatar: '👩' },
      { id: 2, username: 'Bob', avatar: '👨' },
    ];
    store.budgets = [
      { id: 3, trip_id: 1, name: 'Gemeinsames Budget', owner_id: null, target_amount: 800 },
    ];
    const submitSpy = vi
      .spyOn(store, 'submitExpense')
      .mockResolvedValue({} as unknown as BudgetExpense);

    const { cleanUp } = mountModal({ modelValue: true, expense: null });
    await nextTick();

    const titleInput = document.querySelector('input[placeholder*="Titel"]') as HTMLInputElement;
    titleInput.value = 'Gruppentickets';
    titleInput.dispatchEvent(new Event('input'));

    const amountInput = document.querySelector('input[type="number"]') as HTMLInputElement;
    amountInput.value = '60';
    amountInput.dispatchEvent(new Event('input'));

    // Nur 1 Select ("Bezahlt von"), Budget-Select ist ausgeblendet
    const selects = document.querySelectorAll('select');
    expect(selects.length).toBe(1);
    const paidBySelect = selects[0] as HTMLSelectElement;
    const jointOption = Array.from(paidBySelect.options).find((opt) => opt.value === '');
    expect(jointOption?.text).toContain('Gemeinsam (Reisekasse / Barkasse)');

    paidBySelect.value = '';
    paidBySelect.dispatchEvent(new Event('change'));

    const form = document.querySelector('form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit'));
    await nextTick();

    expect(submitSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Gruppentickets',
        amount: 60,
        paid_by_user_id: null,
        budget_id: 3,
      })
    );

    cleanUp();
  });

  it('shows required budget selector directly when >= 2 budgets exist, locks paid_by on private pot, and remembers choice', async () => {
    const store = useBudgetStore();
    await new Promise((resolve) => setTimeout(resolve, 0));
    store.users = [
      { id: 1, username: 'Alice', avatar: '👩' },
      { id: 2, username: 'Bob', avatar: '👨' },
    ];
    store.budgets = [
      { id: 1, trip_id: 1, name: 'Gemeinsames Budget', owner_id: null, target_amount: 500 },
      { id: 10, trip_id: 1, name: 'Bobs Taschengeld', owner_id: 2, target_amount: 100 },
    ];
    const submitSpy = vi
      .spyOn(store, 'submitExpense')
      .mockResolvedValue({} as unknown as BudgetExpense);
    const savePreferredSpy = vi.spyOn(store, 'savePreferredBudgetId');

    const { cleanUp } = mountModal({ modelValue: true, expense: null });
    await nextTick();

    const titleInput = document.querySelector('input[placeholder*="Titel"]') as HTMLInputElement;
    titleInput.value = 'Souvenir für Bob';
    titleInput.dispatchEvent(new Event('input'));

    const amountInput = document.querySelector('input[type="number"]') as HTMLInputElement;
    amountInput.value = '25';
    amountInput.dispatchEvent(new Event('input'));

    // "Bezahlt von"-Select ist index 0, Budget-Select (required) ist index 1
    const selects = document.querySelectorAll('select');
    expect(selects.length).toBe(2);
    const paidBySelect = selects[0] as HTMLSelectElement;
    const budgetSelect = selects[1] as HTMLSelectElement;
    expect(budgetSelect.required).toBe(true);
    expect(budgetSelect.value).toBe('1');

    budgetSelect.value = '10';
    budgetSelect.dispatchEvent(new Event('change'));
    await nextTick();

    expect(paidBySelect.disabled).toBe(true);
    expect(paidBySelect.value).toBe('2');

    const form = document.querySelector('form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit'));
    await nextTick();

    expect(submitSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Souvenir für Bob',
        amount: 25,
        paid_by_user_id: 2,
        budget_id: 10,
      })
    );
    expect(savePreferredSpy).toHaveBeenCalledWith(1, 10);

    cleanUp();
  });
});
