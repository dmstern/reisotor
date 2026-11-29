<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { BudgetExpense } from '../api/types';
import Modal from './Modal.vue';
import FormField from './FormField.vue';
import Input from './primitives/Input.vue';
import Select from './primitives/Select.vue';
import Button from './primitives/Button.vue';
import ButtonGroup from './primitives/ButtonGroup.vue';
import CategoryCombobox from './CategoryCombobox.vue';
import FileAttachments from './FileAttachments.vue';
import DraftStatusBar from './DraftStatusBar.vue';
import SegmentedToggle from './SegmentedToggle.vue';
import { ACTION_ICONS } from '../utils/actionIcons';
import { useBudgetStore } from '../stores/budget';
import { useTripStore } from '../stores/trip';
import { useAuthStore } from '../stores/auth';
import { useDraftAutosave } from '../composables/useDraftAutosave';
import { useToast } from '../composables/useToast';
import { restoreTrashItem } from '../api/trash';
import { toLocalDateString } from '../utils/dateFormat';

const TYPE_OPTIONS = [
  { value: 'expense', label: 'Ausgabe', icon: ACTION_ICONS.moneybagMinus },
  { value: 'income', label: 'Erstattung / Gutschrift', icon: ACTION_ICONS.moneybagPlus },
];

const props = defineProps<{
  modelValue: boolean;
  expense?: BudgetExpense | null;
  initialType?: 'expense' | 'income';
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'saved'): void;
  (e: 'deleted'): void;
}>();

const budgetStore = useBudgetStore();
const tripStore = useTripStore();
const auth = useAuthStore();
const { showToast } = useToast();

const hasMultipleBudgets = computed(() => budgetStore.budgets.length >= 2);
const showBudgetField = computed(() => hasMultipleBudgets.value);

const selectedBudget = computed(() => {
  if (!form.value.budget_id) {
    return null;
  }

  return (
    budgetStore.budgets.find((item) => String(item.id) === String(form.value.budget_id)) ?? null
  );
});

const isPrivateBudget = computed(() => selectedBudget.value?.owner_id != null);

const form = ref<{
  type: 'expense' | 'income';
  title: string;
  category: string;
  amount: string;
  paid_by_user_id: string;
  date: string;
  note: string;
  budget_id: string;
}>({
  type: 'expense',
  title: '',
  category: '',
  amount: '',
  paid_by_user_id: '',
  date: toLocalDateString(new Date()),
  note: '',
  budget_id: '',
});

const isUploading = ref(false);
const hasAttemptedSubmit = ref(false);

const isEdit = computed(() => Boolean(props.expense));
const isIncome = computed(() => form.value.type === 'income');
const modalTitle = computed(() => {
  if (isEdit.value) {
    return isIncome.value ? 'Gutschrift bearbeiten' : 'Ausgabe bearbeiten';
  }

  return isIncome.value ? 'Gutschrift eintragen' : 'Ausgabe eintragen';
});

const submitLabel = computed(() => {
  if (isEdit.value) {
    return 'Speichern';
  }

  return isIncome.value ? 'Gutschrift eintragen' : 'Ausgabe eintragen';
});

const initialSnapshot = ref<{
  type: 'expense' | 'income';
  title: string;
  category: string;
  amount: string;
  paid_by_user_id: string;
  date: string;
  note: string;
  budget_id: string;
} | null>(null);

function resolveDefaultBudgetId(): string {
  const tripId = tripStore.currentTripId;

  if (tripId != null) {
    const preferred = budgetStore.preferredBudgetId(tripId, auth.user?.id);

    if (preferred != null) {
      return String(preferred);
    }
  }

  return budgetStore.budgets[0] ? String(budgetStore.budgets[0].id) : '';
}

function buildEditFormState(exp: BudgetExpense) {
  const income = exp.amount < 0;
  const resolvedBudgetId = exp.budget_id != null ? String(exp.budget_id) : resolveDefaultBudgetId();
  let initialPaidBy = exp.paid_by_user_id != null ? String(exp.paid_by_user_id) : '';
  const linkedBudget = resolvedBudgetId
    ? budgetStore.budgets.find((item) => String(item.id) === resolvedBudgetId)
    : null;

  if (linkedBudget?.owner_id != null) {
    initialPaidBy = String(linkedBudget.owner_id);
  }

  return {
    type: (income ? 'income' : 'expense') as 'expense' | 'income',
    title: exp.title,
    category: exp.category ?? '',
    amount: String(Math.abs(exp.amount)),
    paid_by_user_id: initialPaidBy,
    date: exp.date ?? toLocalDateString(new Date()),
    note: exp.note ?? '',
    budget_id: resolvedBudgetId,
  };
}

function buildCreateFormState() {
  const defaultBudgetId = resolveDefaultBudgetId();
  const linkedBudget = defaultBudgetId
    ? budgetStore.budgets.find((item) => String(item.id) === defaultBudgetId)
    : null;
  const isInitialIncome = (props.initialType ?? 'expense') === 'income';
  let defaultPaidBy = '';

  if (linkedBudget?.owner_id != null) {
    defaultPaidBy = String(linkedBudget.owner_id);
  } else if (
    !isInitialIncome &&
    auth.user?.id &&
    budgetStore.users.some((member) => member.id === auth.user?.id)
  ) {
    defaultPaidBy = String(auth.user.id);
  }

  return {
    type: props.initialType ?? ('expense' as const),
    title: '',
    category: '',
    amount: '',
    paid_by_user_id: defaultPaidBy,
    date: toLocalDateString(new Date()),
    note: '',
    budget_id: defaultBudgetId,
  };
}

watch(
  () => [props.modelValue, props.expense] as const,
  ([isOpen, exp]) => {
    hasAttemptedSubmit.value = false;

    if (isOpen) {
      if (exp) {
        const initial = buildEditFormState(exp);
        form.value = { ...initial };
        initialSnapshot.value = initial;
      } else {
        form.value = buildCreateFormState();
        initialSnapshot.value = null;
      }
    } else {
      initialSnapshot.value = null;
    }
  },
  { immediate: true }
);

watch(
  () => budgetStore.budgets,
  (budgets) => {
    if (!props.modelValue || budgets.length === 0) {
      return;
    }

    if (budgets.length === 1) {
      form.value.budget_id = String(budgets[0].id);
      return;
    }

    if (
      !form.value.budget_id ||
      !budgets.some((item) => String(item.id) === form.value.budget_id)
    ) {
      form.value.budget_id = resolveDefaultBudgetId();
    }
  }
);

const isTypeModified = computed(
  () => initialSnapshot.value !== null && form.value.type !== initialSnapshot.value.type
);
const isTitleModified = computed(
  () => initialSnapshot.value !== null && form.value.title !== initialSnapshot.value.title
);
const isAmountModified = computed(
  () =>
    initialSnapshot.value !== null &&
    String(form.value.amount) !== String(initialSnapshot.value.amount)
);
const isCategoryModified = computed(
  () => initialSnapshot.value !== null && form.value.category !== initialSnapshot.value.category
);
const isPaidByModified = computed(
  () =>
    initialSnapshot.value !== null &&
    form.value.paid_by_user_id !== initialSnapshot.value.paid_by_user_id
);
const isDateModified = computed(
  () => initialSnapshot.value !== null && form.value.date !== initialSnapshot.value.date
);
const isBudgetIdModified = computed(
  () => initialSnapshot.value !== null && form.value.budget_id !== initialSnapshot.value.budget_id
);
const isNoteModified = computed(
  () => initialSnapshot.value !== null && form.value.note !== initialSnapshot.value.note
);

const draft = useDraftAutosave(
  () => (props.expense ? `budgetExpense:edit:${props.expense.id}` : 'budgetExpense:new'),
  form,
  () => props.modelValue
);

watch(
  () => form.value.budget_id,
  (budgetId) => {
    if (!budgetId) {
      return;
    }

    const linkedBudget = budgetStore.budgets.find((item) => String(item.id) === String(budgetId));

    if (linkedBudget?.owner_id != null) {
      form.value.paid_by_user_id = String(linkedBudget.owner_id);
    }
  }
);

function handleClose() {
  draft.clear();
  emit('update:modelValue', false);
}

function discardDraft() {
  if (props.expense) {
    form.value = buildEditFormState(props.expense);
    draft.clear();
    showToast({ message: 'Änderungen verworfen.', type: 'info' });
  } else {
    form.value = buildCreateFormState();
    draft.clear();
    showToast({ message: 'Entwurf verworfen.', type: 'info' });
  }
}

function resolvePaidByForSubmit(): number | null {
  if (isPrivateBudget.value && selectedBudget.value?.owner_id != null) {
    return selectedBudget.value.owner_id;
  }

  if (form.value.paid_by_user_id) {
    return Number(form.value.paid_by_user_id);
  }

  return budgetStore.users.length === 1 ? budgetStore.users[0].id : null;
}

interface SubmitExpensePayload {
  trip_id: number;
  title: string;
  category?: string;
  amount: number;
  paid_by_user_id: number | null;
  date?: string;
  note?: string;
  budget_id: number;
}

function buildValidatedExpensePayload(): SubmitExpensePayload | null {
  const numericAmount = Math.abs(Number(form.value.amount));

  if (!form.value.title.trim()) {
    showToast({ message: 'Bitte einen Titel eingeben.', type: 'warning' });
    return null;
  }

  if (!form.value.amount || isNaN(numericAmount) || numericAmount <= 0) {
    showToast({ message: 'Bitte einen Betrag größer als 0 eingeben.', type: 'warning' });
    return null;
  }

  if (isUploading.value) {
    return null;
  }

  const effectiveBudgetId = form.value.budget_id
    ? Number(form.value.budget_id)
    : Number(resolveDefaultBudgetId());

  if (!Number.isInteger(effectiveBudgetId) || effectiveBudgetId <= 0) {
    showToast({ message: 'Bitte ein Budget auswählen.', type: 'warning' });
    return null;
  }

  const finalAmount = isIncome.value ? -numericAmount : numericAmount;
  const tripId = tripStore.currentTripId as number;

  return {
    trip_id: tripId,
    title: form.value.title.trim(),
    category: form.value.category || undefined,
    amount: finalAmount,
    paid_by_user_id: resolvePaidByForSubmit(),
    date: form.value.date || undefined,
    note: form.value.note || undefined,
    budget_id: effectiveBudgetId,
  };
}

function saveExpensePayload(body: SubmitExpensePayload): Promise<unknown> {
  if (isEdit.value && props.expense) {
    return budgetStore.updateExpense(props.expense.id, body);
  }

  return budgetStore.submitExpense(body);
}

function resolveSubmitSuccessMessage(): string {
  if (isEdit.value) {
    return isIncome.value ? 'Gutschrift aktualisiert.' : 'Ausgabe aktualisiert.';
  }

  return isIncome.value ? 'Gutschrift eingetragen.' : 'Ausgabe eingetragen.';
}

async function handleSubmit() {
  hasAttemptedSubmit.value = true;
  const body = buildValidatedExpensePayload();

  if (!body) {
    return;
  }

  try {
    await saveExpensePayload(body);
    showToast({ message: resolveSubmitSuccessMessage(), type: 'success' });

    if (body.trip_id != null) {
      budgetStore.savePreferredBudgetId(body.trip_id, body.budget_id);
    }

    draft.clear();
    emit('update:modelValue', false);
    emit('saved');
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Fehler beim Speichern';
    showToast({ message, type: 'error' });
  }
}

async function handleDelete() {
  if (!props.expense) {
    return;
  }

  try {
    const expenseId = props.expense.id;
    await budgetStore.removeExpense(expenseId);
    showToast({
      message: isIncome.value
        ? 'Gutschrift gelöscht. Sie befindet sich nun im Papierkorb.'
        : 'Ausgabe gelöscht. Sie befindet sich nun im Papierkorb.',
      type: 'info',
      onRestore: async () => {
        await restoreTrashItem('budget_item', expenseId);
        await budgetStore.load();
      },
    });
    draft.clear();
    emit('update:modelValue', false);
    emit('deleted');
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Fehler beim Löschen';
    showToast({ message, type: 'error' });
  }
}
</script>

<template>
  <Modal
    :model-value="modelValue"
    :title="modalTitle"
    :confirm-close="draft.isDirty.value"
    :confirm-close-mode="isEdit ? undefined : 'draft'"
    :confirm-close-entity="isIncome ? 'Gutschrift' : 'Ausgabe'"
    @update:model-value="(isOpen) => !isOpen && handleClose()"
  >
    <form class="edit-form add-form" @submit.prevent="handleSubmit">
      <div class="type-toggle-wrapper">
        <SegmentedToggle
          v-model="form.type"
          :options="TYPE_OPTIONS"
          :modified="isTypeModified"
          class="type-toggle"
        />
      </div>

      <FormField
        icon="title"
        label="Titel"
        required
        :modified="isTitleModified"
        v-slot="{ id, modified }"
      >
        <Input
          :id="id"
          v-model="form.title"
          type="text"
          :placeholder="
            isIncome
              ? 'Titel (z. B. Kaution zurück, Teil-Storno, Pfand)'
              : 'Titel (z. B. Restaurant, Tickets)'
          "
          required
          :modified="modified"
        />
      </FormField>

      <div class="row">
        <FormField
          icon="amount"
          label="Betrag"
          required
          :modified="isAmountModified"
          v-slot="{ id, modified }"
        >
          <Input
            :id="id"
            v-model="form.amount"
            type="number"
            inputmode="decimal"
            step="0.01"
            min="0.01"
            placeholder="Betrag €"
            required
            :modified="modified"
          />
        </FormField>
        <FormField
          icon="category"
          label="Kategorie"
          :modified="isCategoryModified"
          v-slot="{ id, modified }"
        >
          <CategoryCombobox
            :id="id"
            v-model="form.category"
            type="expense"
            placeholder="Kategorie"
            :modified="modified"
          />
        </FormField>
      </div>

      <div class="row">
        <FormField
          v-if="budgetStore.users.length > 1"
          icon="shared"
          :label="isIncome ? 'Eingegangen bei' : 'Bezahlt von'"
          :modified="isPaidByModified"
          v-slot="{ id, modified }"
        >
          <Select
            :id="id"
            v-model="form.paid_by_user_id"
            :disabled="isPrivateBudget"
            :modified="modified"
            :title="
              isPrivateBudget ? 'Bei privaten Budgets fest dem Besitzer zugeordnet' : undefined
            "
          >
            <option value="">
              {{
                isIncome
                  ? '🤝 Gemeinsam (Reisekasse / alle)'
                  : '🤝 Gemeinsam (Reisekasse / Barkasse)'
              }}
            </option>
            <option
              v-if="
                isEdit &&
                form.paid_by_user_id &&
                !budgetStore.users.some(
                  (member) => String(member.id) === String(form.paid_by_user_id)
                )
              "
              :value="String(form.paid_by_user_id)"
              disabled
            >
              👤 Ehemaliges Mitglied
            </option>
            <option v-for="member in budgetStore.users" :key="member.id" :value="String(member.id)">
              {{ member.avatar }} {{ member.username }}
            </option>
          </Select>
        </FormField>
        <FormField icon="date" label="Datum" :modified="isDateModified" v-slot="{ id, modified }">
          <Input :id="id" v-model="form.date" type="date" :modified="modified" />
        </FormField>
      </div>

      <FormField
        v-if="showBudgetField"
        icon="pot"
        label="Budget"
        required
        :modified="isBudgetIdModified"
        v-slot="{ id, modified }"
      >
        <Select
          :id="id"
          v-model="form.budget_id"
          required
          :invalid="hasAttemptedSubmit && !form.budget_id"
          :modified="modified"
        >
          <option value="" disabled hidden>Budget wählen …</option>
          <option v-for="pot in budgetStore.budgets" :key="pot.id" :value="String(pot.id)">
            {{ pot.name }} ({{ budgetStore.budgetLabel(pot) }})
          </option>
        </Select>
      </FormField>

      <FormField icon="note" label="Notiz" :modified="isNoteModified" v-slot="{ id, modified }">
        <Input :id="id" v-model="form.note" type="text" placeholder="Notiz" :modified="modified" />
      </FormField>

      <FileAttachments
        v-if="isEdit && expense"
        domain="budget"
        :entity-id="expense.id"
        v-model:uploading="isUploading"
      />

      <DraftStatusBar
        :status="draft.status.value"
        :restored="draft.restored.value"
        :can-discard="true"
        :mode="isEdit ? 'edit' : 'create'"
        @discard="discardDraft"
      />

      <ButtonGroup no-margin class="actions-row">
        <Button
          v-if="isEdit"
          type="button"
          variant="danger"
          secondary
          :icon="ACTION_ICONS.delete"
          :disabled="isUploading"
          @click="handleDelete"
        >
          Löschen
        </Button>
        <div v-if="isEdit" class="spacer"></div>
        <Button type="button" variant="secondary" class="btn-cancel" @click="handleClose">
          Abbrechen
        </Button>
        <Button type="submit" :disabled="isUploading">
          {{ submitLabel }}
        </Button>
      </ButtonGroup>
    </form>
  </Modal>
</template>

<style scoped lang="scss">
.type-toggle-wrapper {
  min-width: 0;
}

.edit-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
  min-width: 0;
}

.row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-md);
}

.row > * {
  flex: 1 1 140px;
  min-width: 0;
}

.row :deep(.combobox) {
  min-width: 0;
  width: 100%;
}

@include container-down('modal', 'mobile-sm') {
  .row {
    flex-direction: column;
    gap: var(--space-lg);
  }

  .row > * {
    flex: 1 1 auto;
    width: 100%;
  }
}
</style>
