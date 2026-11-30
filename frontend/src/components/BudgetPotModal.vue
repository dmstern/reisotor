<script setup lang="ts">
import { computed, nextTick, ref, watch, type ComponentPublicInstance } from 'vue';
import type { Budget } from '../api/types';
import { ApiError } from '../api/client';
import Modal from './Modal.vue';
import FormField from './FormField.vue';
import Input from './primitives/Input.vue';
import Select from './primitives/Select.vue';
import Radio from './primitives/Radio.vue';
import Button from './primitives/Button.vue';
import ButtonGroup from './primitives/ButtonGroup.vue';
import { ACTION_ICONS } from '../utils/actionIcons';
import { useBudgetStore } from '../stores/budget';
import { useAuthStore } from '../stores/auth';
import { useTripStore } from '../stores/trip';
import { useToast } from '../composables/useToast';

const HTTP_CONFLICT = 409;

const props = defineProps<{
  modelValue: boolean;
  budget?: Budget | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'saved'): void;
  (e: 'deleted'): void;
}>();

const budgetStore = useBudgetStore();
const auth = useAuthStore();
const tripStore = useTripStore();
const { showToast } = useToast();

const form = ref({
  name: '',
  kind: 'shared' as 'shared' | 'personal',
  target_amount: '',
});

const initialSnapshot = ref<{
  name: string;
  kind: 'shared' | 'personal';
  target_amount: string;
} | null>(null);

const isSubmitting = ref(false);
const isDeleting = ref(false);
const deleteConfirmMode = ref(false);
const deleteStrategy = ref<'move' | 'delete'>('move');
const targetBudgetId = ref('');
const serverConflictCount = ref<number | null>(null);
const cancelConfirmButton = ref<ComponentPublicInstance | null>(null);

const isEdit = computed(() => Boolean(props.budget));

const displayBudgetName = computed(() => {
  if (!props.budget) {
    return '';
  }

  if (props.budget.name === 'Gemeinsames Budget' && budgetStore.users.length <= 1) {
    return 'Hauptbudget';
  }

  return props.budget.name;
});

const modalTitle = computed(() => {
  if (deleteConfirmMode.value) {
    return 'Budget löschen';
  }

  return isEdit.value ? 'Budget bearbeiten' : 'Budget anlegen';
});

const otherBudgets = computed(() => {
  if (!props.budget) {
    return [];
  }

  return budgetStore.budgets.filter((budgetItem) => budgetItem.id !== props.budget!.id);
});

const isKnownInStore = computed(() =>
  Boolean(
    props.budget && budgetStore.budgets.some((budgetItem) => budgetItem.id === props.budget!.id)
  )
);

const isLastProtectedBudget = computed(
  () => isKnownInStore.value && otherBudgets.value.length === 0
);

const localExpenseCount = computed(() => {
  if (!props.budget) {
    return 0;
  }

  return budgetStore.expenses.filter((e) => e.budget_id === props.budget!.id).length;
});

const confirmExpenseCount = computed(() => serverConflictCount.value ?? localExpenseCount.value);

watch(
  () => [props.modelValue, props.budget] as const,
  ([isOpen, budget]) => {
    deleteConfirmMode.value = false;
    serverConflictCount.value = null;
    isSubmitting.value = false;
    isDeleting.value = false;

    if (!isOpen) {
      initialSnapshot.value = null;
      return;
    }

    if (budget) {
      const initial = {
        name:
          budget.name === 'Gemeinsames Budget' && budgetStore.users.length <= 1
            ? 'Hauptbudget'
            : budget.name,
        kind: (budget.owner_id != null ? 'personal' : 'shared') as 'shared' | 'personal',
        target_amount: budget.target_amount != null ? String(budget.target_amount) : '',
      };
      form.value = { ...initial };
      initialSnapshot.value = initial;
    } else {
      form.value = { name: '', kind: 'shared', target_amount: '' };
      initialSnapshot.value = null;
    }
  },
  { immediate: true }
);

const isNameModified = computed(
  () => initialSnapshot.value !== null && form.value.name !== initialSnapshot.value.name
);
const isKindModified = computed(
  () => initialSnapshot.value !== null && form.value.kind !== initialSnapshot.value.kind
);
const isTargetAmountModified = computed(
  () =>
    initialSnapshot.value !== null &&
    String(form.value.target_amount) !== String(initialSnapshot.value.target_amount)
);

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) {
    return err.message;
  }

  return fallback;
}

function handleClose() {
  deleteConfirmMode.value = false;
  emit('update:modelValue', false);
}

function cancelDeleteConfirm() {
  deleteConfirmMode.value = false;
  serverConflictCount.value = null;
}

async function openDeleteConfirmation(count: number) {
  serverConflictCount.value = count;
  deleteStrategy.value = otherBudgets.value.length > 0 ? 'move' : 'delete';
  targetBudgetId.value = otherBudgets.value[0] ? String(otherBudgets.value[0].id) : '';
  deleteConfirmMode.value = true;

  await nextTick();
  const focusEl = cancelConfirmButton.value?.$el;

  if (focusEl instanceof HTMLElement) {
    focusEl.focus();
  }
}

function saveBudgetChanges(parsedTarget: number | undefined): Promise<unknown> {
  const ownerId = form.value.kind === 'personal' ? auth.user?.id : null;
  const trimmedName = form.value.name.trim();

  if (isEdit.value && props.budget) {
    const persistedName = !isNameModified.value ? props.budget.name : trimmedName;
    return budgetStore.updateBudget(props.budget.id, {
      name: persistedName,
      owner_id: ownerId,
      target_amount: parsedTarget ?? null,
    });
  }

  const tripId = tripStore.currentTripId as number;
  return budgetStore.addBudget(tripId, {
    name: trimmedName,
    owner_id: ownerId ?? undefined,
    target_amount: parsedTarget,
  });
}

async function handleSubmit() {
  if (!form.value.name.trim() || isSubmitting.value) {
    return;
  }

  const rawTarget = String(form.value.target_amount ?? '').trim();
  const parsedTarget = rawTarget ? Number(rawTarget) : undefined;

  if (parsedTarget !== undefined && (Number.isNaN(parsedTarget) || parsedTarget <= 0)) {
    showToast({
      message: 'Gesamtziel muss größer als 0 sein oder leer bleiben.',
      type: 'warning',
    });
    return;
  }

  isSubmitting.value = true;

  try {
    await saveBudgetChanges(parsedTarget);
    showToast({
      message: isEdit.value ? 'Budget aktualisiert.' : 'Budget angelegt.',
      type: 'success',
    });
    emit('update:modelValue', false);
    emit('saved');
  } catch (err: unknown) {
    showToast({
      message: getErrorMessage(err, 'Budget konnte nicht gespeichert werden.'),
      type: 'error',
    });
  } finally {
    isSubmitting.value = false;
  }
}

async function handleDelete() {
  if (!props.budget || isLastProtectedBudget.value || isDeleting.value) {
    return;
  }

  if (localExpenseCount.value > 0) {
    await openDeleteConfirmation(localExpenseCount.value);
    return;
  }

  isDeleting.value = true;

  try {
    await budgetStore.removeBudget(props.budget.id);
    showToast({ message: 'Budget gelöscht.', type: 'info' });
    emit('update:modelValue', false);
    emit('deleted');
  } catch (err: unknown) {
    const errorMeta = err as { status?: number; data?: unknown } | null;
    const status = err instanceof ApiError ? err.status : errorMeta?.status;

    if (status === HTTP_CONFLICT) {
      const conflictData = (err instanceof ApiError ? err.data : errorMeta?.data) as
        { expense_count?: number } | undefined;
      const count = Math.max(1, Number(conflictData?.expense_count) || 1);
      await openDeleteConfirmation(count);
      return;
    }

    showToast({
      message: getErrorMessage(err, 'Budget konnte nicht gelöscht werden.'),
      type: 'error',
    });
  } finally {
    isDeleting.value = false;
  }
}

async function confirmDelete() {
  if (!props.budget || isDeleting.value) {
    return;
  }

  if (deleteStrategy.value === 'move' && !targetBudgetId.value) {
    showToast({ message: 'Bitte ein Ziel-Budget auswählen.', type: 'warning' });
    return;
  }

  isDeleting.value = true;

  try {
    if (deleteStrategy.value === 'move') {
      const destinationId = Number(targetBudgetId.value);
      await budgetStore.removeBudget(props.budget.id, { targetBudgetId: destinationId });
      const targetName = otherBudgets.value.find(
        (budgetItem) => String(budgetItem.id) === targetBudgetId.value
      )?.name;
      showToast({
        message: targetName
          ? `Budget gelöscht und Buchungen nach „${targetName}“ verschoben.`
          : 'Budget gelöscht und Buchungen verschoben.',
        type: 'info',
      });
    } else {
      await budgetStore.removeBudget(props.budget.id, { deleteExpenses: true });
      showToast({ message: 'Budget samt Buchungen gelöscht.', type: 'info' });
    }

    emit('update:modelValue', false);
    emit('deleted');
  } catch (err: unknown) {
    showToast({
      message: getErrorMessage(err, 'Budget konnte nicht gelöscht werden.'),
      type: 'error',
    });
  } finally {
    isDeleting.value = false;
  }
}
</script>

<template>
  <Modal
    :model-value="modelValue"
    :title="modalTitle"
    @update:model-value="(isOpen) => !isOpen && handleClose()"
  >
    <form
      v-if="!deleteConfirmMode"
      class="edit-form add-form new-budget-form"
      @submit.prevent="handleSubmit"
    >
      <FormField
        icon="title"
        label="Name"
        required
        :modified="isNameModified"
        v-slot="{ id, modified }"
      >
        <Input
          :id="id"
          v-model="form.name"
          type="text"
          placeholder="Name (z. B. Souvenirs)"
          required
          :modified="modified"
        />
      </FormField>

      <FormField
        v-if="budgetStore.users.length > 1"
        icon="visibility"
        label="Sichtbarkeit"
        :modified="isKindModified"
        v-slot="{ id, modified }"
      >
        <Select :id="id" v-model="form.kind" :modified="modified">
          <option value="shared">Geteilt (für alle im Urlaub sichtbar)</option>
          <option value="personal">Privat (nur für mich sichtbar)</option>
        </Select>
      </FormField>

      <FormField
        icon="amount"
        label="Gesamtziel"
        :modified="isTargetAmountModified"
        v-slot="{ id, modified }"
      >
        <Input
          :id="id"
          v-model="form.target_amount"
          type="number"
          inputmode="decimal"
          step="0.01"
          min="0.01"
          placeholder="Gesamtziel €"
          :modified="modified"
        />
      </FormField>

      <p v-if="isEdit && isLastProtectedBudget" class="hint protection-hint">
        Das letzte Budget eines Urlaubs kann nicht gelöscht werden.
      </p>

      <ButtonGroup no-margin class="actions-row">
        <Button
          v-if="isEdit"
          type="button"
          variant="danger"
          secondary
          :icon="ACTION_ICONS.delete"
          :disabled="isLastProtectedBudget || isSubmitting || isDeleting"
          :loading="isDeleting"
          @click="handleDelete"
        >
          Löschen
        </Button>
        <div v-if="isEdit" class="spacer"></div>
        <Button type="button" variant="secondary" class="btn-cancel" @click="handleClose">
          Abbrechen
        </Button>
        <Button type="submit" :disabled="isSubmitting || isDeleting" :loading="isSubmitting">
          {{ isEdit ? 'Speichern' : 'Anlegen' }}
        </Button>
      </ButtonGroup>
    </form>

    <form v-else class="delete-confirm-form" @submit.prevent="confirmDelete">
      <p class="delete-confirm-summary">
        In „<strong>{{ displayBudgetName }}</strong
        >“ {{ confirmExpenseCount === 1 ? 'ist noch' : 'sind noch' }}
        <strong>{{ confirmExpenseCount }}</strong>
        {{ confirmExpenseCount === 1 ? 'Buchung' : 'Buchungen' }} gespeichert.
      </p>

      <div
        v-if="otherBudgets.length > 0"
        class="delete-strategy-group"
        role="radiogroup"
        aria-label="Umgang mit vorhandenen Buchungen"
      >
        <label
          for="budget-delete-move"
          class="strategy-option"
          :class="{ 'is-selected': deleteStrategy === 'move' }"
        >
          <Radio
            id="budget-delete-move"
            v-model="deleteStrategy"
            name="budgetDeleteStrategy"
            value="move"
          />
          <span class="strategy-copy">
            <strong>Buchungen verschieben</strong>
            <span class="strategy-hint">
              Alle {{ confirmExpenseCount }}
              {{ confirmExpenseCount === 1 ? 'Buchung' : 'Buchungen' }} bleiben erhalten.
            </span>
          </span>
        </label>

        <FormField
          v-if="deleteStrategy === 'move'"
          icon="pot"
          label="Ziel-Budget"
          required
          class="target-budget-field"
          v-slot="{ id }"
        >
          <Select :id="id" v-model="targetBudgetId" required>
            <option
              v-for="budgetItem in otherBudgets"
              :key="budgetItem.id"
              :value="String(budgetItem.id)"
            >
              {{ budgetItem.name }} ({{ budgetStore.budgetLabel(budgetItem) }})
            </option>
          </Select>
        </FormField>

        <label
          for="budget-delete-all"
          class="strategy-option"
          :class="{ 'is-selected': deleteStrategy === 'delete' }"
        >
          <Radio
            id="budget-delete-all"
            v-model="deleteStrategy"
            name="budgetDeleteStrategy"
            value="delete"
          />
          <span class="strategy-copy">
            <strong>Budget samt aller {{ confirmExpenseCount }} Buchungen endgültig löschen</strong>
            <span class="strategy-hint">
              Verknüpfte Einträge behalten ihre Orte, verlieren aber den Budgetposten
              unwiderruflich.
            </span>
          </span>
        </label>
      </div>

      <p v-else class="delete-warning">
        Beim Löschen werden dieses Budget und alle enthaltenen Buchungen unwiderruflich entfernt.
      </p>

      <ButtonGroup no-margin class="actions-row delete-actions-row">
        <Button
          ref="cancelConfirmButton"
          type="button"
          variant="secondary"
          :disabled="isDeleting"
          @click="cancelDeleteConfirm"
        >
          Abbrechen
        </Button>
        <Button
          type="submit"
          variant="danger"
          :icon="ACTION_ICONS.delete"
          :disabled="isDeleting"
          :loading="isDeleting"
        >
          {{
            deleteStrategy === 'move' && otherBudgets.length > 0
              ? 'Verschieben & löschen'
              : 'Endgültig löschen'
          }}
        </Button>
      </ButtonGroup>
    </form>
  </Modal>
</template>

<style scoped>
.edit-form,
.delete-confirm-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
  min-width: 0;
}

.protection-hint {
  margin: 0;
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
}

.delete-confirm-summary,
.delete-warning {
  margin: 0;
  color: var(--color-text);
  line-height: 1.5;
}

.delete-strategy-group {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.strategy-option {
  display: flex;
  align-items: flex-start;
  gap: var(--space-sm);
  padding: var(--space-sm) var(--space-md);
  border-radius: var(--radius-md);
  border: 1px solid var(--color-border);
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    background-color 0.15s ease;
}

.strategy-option.is-selected {
  border-color: var(--color-primary);
  background: color-mix(in srgb, var(--color-primary) 7%, transparent);
}

.strategy-copy {
  display: flex;
  flex-direction: column;
  gap: var(--space-2xs);
  min-width: 0;
}

.strategy-hint {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  line-height: 1.4;
}

.target-budget-field {
  margin-left: var(--space-md);
}

.delete-actions-row {
  justify-content: flex-end;
}
</style>
