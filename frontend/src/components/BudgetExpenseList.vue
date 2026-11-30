<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { BudgetExpense } from '../api/types';
import { useBudgetStore } from '../stores/budget';
import EditButton from './EditButton.vue';
import Button from './primitives/Button.vue';
import Badge from './primitives/Badge.vue';
import Select from './primitives/Select.vue';
import CategoryChip from './CategoryChip.vue';
import AppIcon from './AppIcon.vue';
import { ACTION_ICONS } from '../utils/actionIcons';
import { UNCATEGORIZED_LABEL } from '../utils/budgetBreakdown';

const FILTER_ALL = 'all';
const FILTER_UNCATEGORIZED = '__uncategorized__';

const props = defineProps<{
  highlightedIds: Set<number>;
  autoSourceFor: (id: number) => { label: string; path: string } | null;
  initialCategory?: string | null;
}>();

const emit = defineEmits<{ (e: 'edit', expense: BudgetExpense): void }>();

const store = useBudgetStore();

const filterBudgetId = ref<string>(FILTER_ALL);
const filterCategory = ref<string>(
  props.initialCategory?.trim() ? props.initialCategory.trim() : FILTER_ALL
);
const filterType = ref<'all' | 'expense' | 'credit'>('all');

watch(
  () => props.initialCategory,
  (nextCategory) => {
    filterCategory.value = nextCategory?.trim() ? nextCategory.trim() : FILTER_ALL;
  }
);

const availableCategories = computed(() => {
  const byLower = new Map<string, string>();

  for (const expense of store.expenses) {
    const trimmed = expense.category?.trim();

    if (trimmed) {
      const lower = trimmed.toLowerCase();

      if (!byLower.has(lower)) {
        byLower.set(lower, trimmed);
      }
    }
  }

  if (filterCategory.value !== FILTER_ALL && filterCategory.value !== FILTER_UNCATEGORIZED) {
    const lowerFilter = filterCategory.value.toLowerCase();

    if (!byLower.has(lowerFilter)) {
      byLower.set(lowerFilter, filterCategory.value);
    }
  }

  return Array.from(byLower.values()).sort((left, right) => left.localeCompare(right, 'de'));
});

watch(
  [availableCategories, () => filterCategory.value],
  ([categories, currentFilter]) => {
    if (currentFilter === FILTER_ALL || currentFilter === FILTER_UNCATEGORIZED) {
      return;
    }

    const canonical = categories.find(
      (category) => category.toLowerCase() === currentFilter.toLowerCase()
    );

    if (canonical && canonical !== currentFilter) {
      filterCategory.value = canonical;
    }
  },
  { immediate: true }
);

const hasUncategorized = computed(() =>
  store.expenses.some((expense) => !expense.category?.trim())
);

const showFilters = computed(
  () =>
    store.expenses.length > 0 &&
    (store.budgets.length >= 2 ||
      availableCategories.value.length > 0 ||
      filterCategory.value !== FILTER_ALL ||
      filterType.value !== 'all' ||
      filterBudgetId.value !== FILTER_ALL)
);

const hasActiveFilter = computed(
  () =>
    filterBudgetId.value !== FILTER_ALL ||
    filterCategory.value !== FILTER_ALL ||
    filterType.value !== 'all'
);

const filteredExpenses = computed(() =>
  store.expenses.filter((expense) => {
    if (filterBudgetId.value !== FILTER_ALL && String(expense.budget_id) !== filterBudgetId.value) {
      return false;
    }

    if (filterType.value === 'expense' && expense.amount < 0) {
      return false;
    }

    if (filterType.value === 'credit' && expense.amount >= 0) {
      return false;
    }

    if (filterCategory.value === FILTER_UNCATEGORIZED) {
      return !expense.category?.trim();
    }

    if (filterCategory.value !== FILTER_ALL) {
      return (
        (expense.category?.trim().toLowerCase() ?? '') === filterCategory.value.trim().toLowerCase()
      );
    }

    return true;
  })
);

function budgetNameFor(budgetId: number): string | null {
  const found = store.budgets.find((budgetItem) => budgetItem.id === budgetId);

  if (!found) {
    return null;
  }

  if (found.name === 'Gemeinsames Budget' && store.users.length <= 1) {
    return 'Hauptbudget';
  }

  return found.name;
}

function resetFilters() {
  filterBudgetId.value = FILTER_ALL;
  filterCategory.value = FILTER_ALL;
  filterType.value = 'all';
}
</script>

<template>
  <div class="expense-list-wrap">
    <div v-if="showFilters" class="expense-filters">
      <div class="type-filter-group" role="group" aria-label="Buchungsart filtern">
        <button
          type="button"
          class="type-pill"
          :class="{ 'is-active': filterType === 'all' }"
          :aria-pressed="filterType === 'all'"
          @click="filterType = 'all'"
        >
          Alle
        </button>
        <button
          type="button"
          class="type-pill"
          :class="{ 'is-active': filterType === 'expense' }"
          :aria-pressed="filterType === 'expense'"
          @click="filterType = 'expense'"
        >
          Ausgaben
        </button>
        <button
          type="button"
          class="type-pill"
          :class="{ 'is-active': filterType === 'credit' }"
          :aria-pressed="filterType === 'credit'"
          @click="filterType = 'credit'"
        >
          Gutschriften
        </button>
      </div>

      <Select
        v-if="store.budgets.length >= 2"
        v-model="filterBudgetId"
        size="sm"
        aria-label="Nach Budget filtern"
        class="filter-select"
      >
        <option :value="FILTER_ALL">Alle Budgets</option>
        <option
          v-for="budgetItem in store.budgets"
          :key="budgetItem.id"
          :value="String(budgetItem.id)"
        >
          {{ budgetNameFor(budgetItem.id) ?? budgetItem.name }}
        </option>
      </Select>

      <Select
        v-if="availableCategories.length > 0 || hasUncategorized || filterCategory !== FILTER_ALL"
        v-model="filterCategory"
        size="sm"
        aria-label="Nach Kategorie filtern"
        class="filter-select"
      >
        <option :value="FILTER_ALL">Alle Kategorien</option>
        <option v-for="category in availableCategories" :key="category" :value="category">
          {{ category }}
        </option>
        <option v-if="hasUncategorized" :value="FILTER_UNCATEGORIZED">
          {{ UNCATEGORIZED_LABEL }}
        </option>
      </Select>

      <Button v-if="hasActiveFilter" type="button" variant="ghost" size="xs" @click="resetFilters">
        Zurücksetzen
      </Button>
    </div>

    <TransitionGroup tag="ul" name="list" class="list">
      <li
        v-for="item in filteredExpenses"
        :key="item.id"
        class="row"
        :class="{
          'new-highlight': highlightedIds.has(item.id),
        }"
      >
        <div class="row-main">
          <span class="row-title"
            >{{ item.title }}<span v-if="item.note" class="note"> · {{ item.note }}</span></span
          >
          <span class="row-meta">
            <Badge v-if="item.date">{{ item.date }}</Badge>
            <Badge v-if="item.amount < 0" variant="success">Gutschrift</Badge>
            <CategoryChip v-if="item.category" type="expense" :category="item.category" />
            <Badge v-if="store.budgets.length >= 2 && budgetNameFor(item.budget_id)">
              {{ budgetNameFor(item.budget_id) }}
            </Badge>
            <Badge v-if="store.users.length > 1"
              >{{ store.userAvatar(item.paid_by_user_id) }}
              {{ store.userName(item.paid_by_user_id) }}</Badge
            >
          </span>
        </div>
        <strong class="row-amount" :class="item.amount < 0 ? 'is-income' : 'is-expense'">
          {{ item.amount < 0 ? '+ ' : '- ' }}{{ Math.abs(item.amount).toFixed(2) }}&nbsp;€
        </strong>
        <!-- Sparkle-Badge für LiveSync-Updates von anderen Nutzern -->
        <span
          v-if="highlightedIds.has(item.id)"
          class="row-sparkle-indicator"
          title="Neu von Mitreisenden hinzugefügt oder geändert"
          aria-label="Neu aktualisiert"
        >
          <AppIcon :icon="ACTION_ICONS.sparkles" :size="13" group="actions" />
        </span>
        <div class="row-actions">
          <template v-if="autoSourceFor(item.id)">
            <Button variant="tonal" size="sm" :to="autoSourceFor(item.id)!.path">
              {{ autoSourceFor(item.id)!.label }}
            </Button>
          </template>
          <template v-else>
            <EditButton
              small
              :icon="ACTION_ICONS.cashBanknoteEdit"
              :aria-label="item.amount < 0 ? 'Gutschrift bearbeiten' : 'Ausgabe bearbeiten'"
              @click="emit('edit', item)"
            />
          </template>
        </div>
      </li>
      <li v-if="!store.expenses.length" key="empty" class="empty">
        Noch keine Ausgaben oder Gutschriften eingetragen.
      </li>
      <li v-else-if="!filteredExpenses.length" key="filtered-empty" class="empty">
        Keine passenden Buchungen für die aktiven Filter.
      </li>
    </TransitionGroup>
  </div>
</template>

<style lang="scss" scoped>
.expense-list-wrap {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
  min-width: 0;
}

.expense-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-xs);
  min-width: 0;
}

.type-filter-group {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 2px;
  padding: 2px;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--color-border) 35%, transparent);
}

.type-pill {
  border: none;
  background: transparent;
  color: var(--color-text-muted);
  font: inherit;
  font-size: var(--font-size-xs);
  font-weight: 600;
  padding: 4px 10px;
  border-radius: var(--radius-pill);
  cursor: pointer;
}

.type-pill.is-active {
  background: var(--color-surface);
  color: var(--color-primary-dark);
  box-shadow: var(--shadow-sm);
}

.filter-select {
  width: auto;
  min-width: 120px;
  max-width: 100%;
  flex: 0 1 auto;
}

.list {
  list-style: none;
  margin: 0;
  padding: 0;
}

.row {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  padding: var(--space-sm) 0;
  @include divider-engraved-row;
  flex-wrap: wrap;
  min-width: 0;
}

.row:first-child:not(.new-highlight) {
  padding-top: 0;
}

.row:last-child:not(.new-highlight) {
  padding-bottom: 0;
}

.row-main {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  flex: 1 1 140px;
  min-width: 0;
}

.row-title {
  font-weight: 600;
  overflow-wrap: anywhere;
}

.row-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-xs);
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  min-width: 0;
}

.note {
  color: var(--color-text-muted);
  font-size: var(--font-size-xs);
}

.row-amount {
  flex-shrink: 0;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  margin-left: auto;
}

.row-amount.is-expense {
  color: var(--color-danger);
}

.row-amount.is-income {
  color: var(--color-success);
}

.row-actions {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  flex-wrap: wrap;
  flex-shrink: 0;
}

.empty {
  padding: var(--space-lg) 0;
  color: var(--color-text-muted);
  text-align: center;
}
</style>
