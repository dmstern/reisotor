// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import BudgetPotModal from './BudgetPotModal.vue';
import type { Budget } from '../api/types';
import { ApiError } from '../api/client';
import { useBudgetStore } from '../stores/budget';
import { useTripStore } from '../stores/trip';

const mockShowToast = vi.fn();
vi.mock('../composables/useToast', () => ({
  useToast: () => ({
    showToast: mockShowToast,
  }),
}));

vi.mock('../api/client', async () => {
  const actual = await vi.importActual<typeof import('../api/client')>('../api/client');
  return {
    ...actual,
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
  };
});

class MockEventSource {
  addEventListener() {}
  removeEventListener() {}
  close() {}
}

describe('BudgetPotModal', () => {
  beforeEach(() => {
    mockShowToast.mockClear();
    vi.stubGlobal('EventSource', MockEventSource);
    setActivePinia(createPinia());
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  async function mountModal(props: {
    modelValue: boolean;
    budget?: Budget | null;
    'onUpdate:modelValue'?: (v: boolean) => void;
    onSaved?: () => void;
    onDeleted?: () => void;
  }) {
    const pinia = createPinia();
    setActivePinia(pinia);
    const store = useBudgetStore();
    const tripStore = useTripStore();
    tripStore.currentTripId = 1;
    // Initialen asynchonen store.load()-Aufruf aus dem Watcher abwarten, damit spätere Test-Zuweisungen an store.budgets/expenses nicht überschrieben werden
    await Promise.resolve();
    await Promise.resolve();
    await nextTick();

    const container = document.createElement('div');
    document.body.appendChild(container);
    const app = createApp({
      render: () => h(BudgetPotModal, props),
    });
    app.use(pinia);
    app.mount(container);
    return {
      container,
      store,
      cleanUp: () => {
        app.unmount();
        container.remove();
        document.body.innerHTML = '';
      },
    };
  }

  it('renders "Budget anlegen" title when creating a new budget', async () => {
    const { cleanUp } = await mountModal({ modelValue: true, budget: null });
    await nextTick();

    const titleEl = document.querySelector('.modal-head h2');
    expect(titleEl?.textContent).toContain('Budget anlegen');
    cleanUp();
  });

  it('renders "Budget bearbeiten" and delete button when editing an existing budget', async () => {
    const mockBudget: Budget = {
      id: 5,
      trip_id: 1,
      name: 'Verpflegung',
      owner_id: null,
      target_amount: 300,
    };

    const { cleanUp } = await mountModal({ modelValue: true, budget: mockBudget });
    await nextTick();

    const titleEl = document.querySelector('.modal-head h2');
    expect(titleEl?.textContent).toContain('Budget bearbeiten');

    const nameInput = document.querySelector('input[type="text"]') as HTMLInputElement;
    expect(nameInput?.value).toBe('Verpflegung');

    const deleteBtn = document.querySelector('button.btn--danger');
    expect(deleteBtn).not.toBeNull();

    cleanUp();
  });

  it('disables the delete button and shows a hint when editing the last remaining budget', async () => {
    const mockBudget: Budget = {
      id: 5,
      trip_id: 1,
      name: 'Hauptbudget',
      owner_id: null,
      target_amount: 300,
    };

    const { cleanUp, store } = await mountModal({ modelValue: true, budget: mockBudget });
    store.budgets = [mockBudget];
    await nextTick();

    const deleteBtn = document.querySelector('button.btn--danger') as HTMLButtonElement;
    expect(deleteBtn.disabled).toBe(true);
    expect(document.body.textContent).toContain(
      'Das letzte Budget eines Urlaubs kann nicht gelöscht werden.'
    );

    cleanUp();
  });

  it('renders currency-neutral coins icon for Gesamtziel instead of a dollar sign', async () => {
    const { cleanUp } = await mountModal({ modelValue: true, budget: null });
    await nextTick();

    const coinsIcon = document.querySelector('.tabler-icon-coins');
    expect(coinsIcon).not.toBeNull();

    // Ensure legacy dollar icon (tabler-icon-coin) is NOT present
    const dollarIcon = document.querySelector('.tabler-icon-coin');
    expect(dollarIcon).toBeNull();

    cleanUp();
  });

  it('shows toast "Budget angelegt." when submitting a new budget', async () => {
    const onSaved = vi.fn();
    const { cleanUp, store } = await mountModal({ modelValue: true, budget: null, onSaved });
    const addSpy = vi.spyOn(store, 'addBudget').mockResolvedValue({ id: 10 } as unknown as Budget);
    await nextTick();

    const nameInput = document.querySelector('input[type="text"]') as HTMLInputElement;
    nameInput.value = 'Mietwagen';
    nameInput.dispatchEvent(new Event('input'));
    await nextTick();

    const form = document.querySelector('form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await nextTick();

    expect(addSpy).toHaveBeenCalled();
    expect(onSaved).toHaveBeenCalled();
    expect(mockShowToast).toHaveBeenCalledWith({
      message: 'Budget angelegt.',
      type: 'success',
    });

    cleanUp();
  });

  it('shows toast "Budget aktualisiert." when updating an existing budget', async () => {
    const mockBudget: Budget = {
      id: 5,
      trip_id: 1,
      name: 'Verpflegung',
      owner_id: null,
      target_amount: 300,
    };
    const onSaved = vi.fn();
    const { cleanUp, store } = await mountModal({ modelValue: true, budget: mockBudget, onSaved });
    const updateSpy = vi
      .spyOn(store, 'updateBudget')
      .mockResolvedValue({ id: 5 } as unknown as Budget);
    await nextTick();

    const form = document.querySelector('form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await nextTick();

    expect(updateSpy).toHaveBeenCalled();
    expect(onSaved).toHaveBeenCalled();
    expect(mockShowToast).toHaveBeenCalledWith({
      message: 'Budget aktualisiert.',
      type: 'success',
    });

    cleanUp();
  });

  it('preserves underlying "Gemeinsames Budget" name on solo trips when only target_amount is edited', async () => {
    const mockBudget: Budget = {
      id: 7,
      trip_id: 1,
      name: 'Gemeinsames Budget',
      owner_id: null,
      target_amount: 300,
    };
    const { cleanUp, store } = await mountModal({ modelValue: true, budget: mockBudget });
    store.users = [];
    const updateSpy = vi
      .spyOn(store, 'updateBudget')
      .mockResolvedValue({ id: 7 } as unknown as Budget);
    await nextTick();

    const nameInput = document.querySelector('input[type="text"]') as HTMLInputElement;
    expect(nameInput.value).toBe('Hauptbudget');

    const targetInput = document.querySelector('input[type="number"]') as HTMLInputElement;
    targetInput.value = '450';
    targetInput.dispatchEvent(new Event('input'));
    await nextTick();

    const form = document.querySelector('form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await nextTick();

    expect(updateSpy).toHaveBeenCalledWith(7, {
      name: 'Gemeinsames Budget',
      owner_id: null,
      target_amount: 450,
    });

    cleanUp();
  });

  it('preserves "Gemeinsames Budget" in DB when editing target_amount on a solo trip without changing the name', async () => {
    const mockBudget: Budget = {
      id: 7,
      trip_id: 1,
      name: 'Gemeinsames Budget',
      owner_id: null,
      target_amount: null,
    };
    const onSaved = vi.fn();
    const { cleanUp, store } = await mountModal({ modelValue: true, budget: mockBudget, onSaved });
    store.users = [{ id: 1, username: 'Solo', avatar: '🧑' }];
    const updateSpy = vi
      .spyOn(store, 'updateBudget')
      .mockResolvedValue({ id: 7 } as unknown as Budget);
    await nextTick();

    const nameInput = document.querySelector('input[type="text"]') as HTMLInputElement;
    expect(nameInput.value).toBe('Hauptbudget');

    const targetInput = document.querySelector('input[type="number"]') as HTMLInputElement;
    targetInput.value = '450';
    targetInput.dispatchEvent(new Event('input'));
    await nextTick();

    const form = document.querySelector('form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await nextTick();

    expect(updateSpy).toHaveBeenCalledWith(7, {
      name: 'Gemeinsames Budget',
      owner_id: null,
      target_amount: 450,
    });

    cleanUp();
  });

  it('shows honest toast "Budget gelöscht." when deleting an empty budget', async () => {
    const mockBudget: Budget = {
      id: 5,
      trip_id: 1,
      name: 'Verpflegung',
      owner_id: null,
      target_amount: 300,
    };
    const backupBudget: Budget = {
      id: 6,
      trip_id: 1,
      name: 'Hauptbudget',
      owner_id: null,
      target_amount: 1000,
    };
    const onDeleted = vi.fn();
    const { cleanUp, store } = await mountModal({
      modelValue: true,
      budget: mockBudget,
      onDeleted,
    });
    store.budgets = [mockBudget, backupBudget];
    store.expenses = [];
    const removeSpy = vi.spyOn(store, 'removeBudget').mockResolvedValue(undefined);
    await nextTick();

    const deleteBtn = document.querySelector('button.btn--danger') as HTMLButtonElement;
    deleteBtn.click();
    await nextTick();

    expect(removeSpy).toHaveBeenCalledWith(5);
    expect(onDeleted).toHaveBeenCalled();
    expect(mockShowToast).toHaveBeenCalledWith({
      message: 'Budget gelöscht.',
      type: 'info',
    });

    cleanUp();
  });

  it('opens confirmation step with move option and autofocuses cancel button when budget has expenses', async () => {
    const potA: Budget = {
      id: 5,
      trip_id: 1,
      name: 'Verpflegung',
      owner_id: null,
      target_amount: 300,
    };
    const potB: Budget = {
      id: 6,
      trip_id: 1,
      name: 'Hauptbudget',
      owner_id: null,
      target_amount: 1000,
    };
    const onDeleted = vi.fn();
    const { cleanUp, store } = await mountModal({ modelValue: true, budget: potA, onDeleted });
    store.budgets = [potA, potB];
    store.expenses = [
      {
        id: 101,
        trip_id: 1,
        title: 'Abendessen',
        amount: 42,
        category: 'Essen & Trinken',
        paid_by_user_id: 1,
        date: '2026-07-01',
        note: null,
        budget_id: 5,
      },
    ];
    const removeSpy = vi.spyOn(store, 'removeBudget').mockResolvedValue(undefined);
    await nextTick();

    const deleteBtn = document.querySelector('button.btn--danger') as HTMLButtonElement;
    deleteBtn.click();
    await nextTick();
    await nextTick();

    // Must not delete immediately when expenses exist
    expect(removeSpy).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('ist noch');
    expect(document.body.textContent).toContain('1 Buchung gespeichert.');

    const confirmForm = document.querySelector('.delete-confirm-form') as HTMLFormElement;
    expect(confirmForm).not.toBeNull();
    const cancelBtn = confirmForm.querySelector('button.btn--secondary') as HTMLButtonElement;
    expect(document.activeElement).toBe(cancelBtn);

    // Default choice is Option A (move to potB = 6)
    confirmForm.dispatchEvent(new Event('submit', { cancelable: true }));
    await nextTick();

    expect(removeSpy).toHaveBeenCalledWith(5, { targetBudgetId: 6 });
    expect(onDeleted).toHaveBeenCalled();

    cleanUp();
  });

  it('supports Option B (delete_expenses) and server 409 conflict fallback', async () => {
    const potA: Budget = {
      id: 5,
      trip_id: 1,
      name: 'Ausflüge',
      owner_id: null,
      target_amount: 300,
    };
    const potB: Budget = {
      id: 6,
      trip_id: 1,
      name: 'Hauptbudget',
      owner_id: null,
      target_amount: 1000,
    };
    const onDeleted = vi.fn();
    const { cleanUp, store } = await mountModal({ modelValue: true, budget: potA, onDeleted });
    store.budgets = [potA, potB];
    store.expenses = [];
    const removeSpy = vi
      .spyOn(store, 'removeBudget')
      .mockRejectedValueOnce(new ApiError(409, 'Conflict', { data: { expense_count: 2 } }))
      .mockResolvedValueOnce(undefined);
    await nextTick();

    const deleteBtn = document.querySelector('button.btn--danger') as HTMLButtonElement;
    deleteBtn.click();
    await nextTick();
    await nextTick();
    await nextTick();

    const confirmForm = document.querySelector('.delete-confirm-form') as HTMLFormElement;
    expect(confirmForm).not.toBeNull();
    expect(confirmForm.textContent).toContain('2 Buchungen');

    const deleteAllRadio = confirmForm.querySelector(
      'input[type="radio"][value="delete"]'
    ) as HTMLInputElement;
    deleteAllRadio.checked = true;
    deleteAllRadio.dispatchEvent(new Event('change'));
    await nextTick();

    confirmForm.dispatchEvent(new Event('submit', { cancelable: true }));
    await nextTick();

    expect(removeSpy).toHaveBeenNthCalledWith(2, 5, { deleteExpenses: true });
    expect(onDeleted).toHaveBeenCalled();

    cleanUp();
  });
});
