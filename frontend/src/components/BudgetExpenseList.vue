<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { BudgetExpense } from '../api/types';
import { useBudgetStore } from '../stores/budget';
import { useTripStore } from '../stores/trip';
import { useTripCategoriesStore } from '../stores/tripCategories';
import EditButton from './EditButton.vue';
import FilterDropdownMenu, {
  type FilterDropdownOption,
  type FilterDropdownSection,
} from './FilterDropdownMenu.vue';
import SegmentedToggle from './SegmentedToggle.vue';
import Button from './primitives/Button.vue';
import Badge from './primitives/Badge.vue';
import AnimatedList from './primitives/AnimatedList.vue';
import CategoryBadge from './CategoryBadge.vue';
import AppIcon from './AppIcon.vue';
import { ACTION_ICONS } from '../utils/actionIcons';
import { UNCATEGORIZED_LABEL } from '../utils/budgetBreakdown';

const FILTER_UNCATEGORIZED = '__uncategorized__';

type ExpenseTypeFilter = 'all' | 'expense' | 'credit';

const TYPE_FILTER_OPTIONS: { value: ExpenseTypeFilter; label: string }[] = [
  { value: 'all', label: 'Alle' },
  { value: 'expense', label: 'Ausgaben' },
  { value: 'credit', label: 'Gutschriften' },
];

const props = defineProps<{
  highlightedIds: Set<number>;
  autoSourceFor: (id: number) => { label: string; path: string } | null;
  initialCategory?: string | null;
}>();

const emit = defineEmits<{ (e: 'edit', expense: BudgetExpense): void }>();

const store = useBudgetStore();
const tripStore = useTripStore();
const tripCategoriesStore = useTripCategoriesStore();

const filterBudgetIds = ref<string[]>([]);
const filterCategories = ref<string[]>(
  props.initialCategory?.trim() ? [props.initialCategory.trim()] : []
);
const filterType = ref<ExpenseTypeFilter>('all');

watch(
  () => props.initialCategory,
  (nextCategory) => {
    filterCategories.value = nextCategory?.trim() ? [nextCategory.trim()] : [];
  }
);

watch(
  () => tripStore.currentTripId,
  () => {
    filterBudgetIds.value = [];
  }
);

watch(
  () => store.budgets,
  (budgets) => {
    if (filterBudgetIds.value.length === 0) {
      return;
    }

    const validIds = new Set(budgets.map((budget) => String(budget.id)));
    const nextIds = filterBudgetIds.value.filter((id) => validIds.has(id));

    if (nextIds.length !== filterBudgetIds.value.length) {
      filterBudgetIds.value = nextIds;
    }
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

  for (const selected of filterCategories.value) {
    if (selected !== FILTER_UNCATEGORIZED) {
      const lowerFilter = selected.toLowerCase();

      if (!byLower.has(lowerFilter)) {
        byLower.set(lowerFilter, selected);
      }
    }
  }

  return Array.from(byLower.values()).sort((left, right) => left.localeCompare(right, 'de'));
});

watch(
  [availableCategories, filterCategories],
  ([categories, currentFilters]) => {
    let changed = false;
    const nextFilters = currentFilters.map((currentFilter) => {
      if (currentFilter === FILTER_UNCATEGORIZED) {
        return currentFilter;
      }

      const canonical = categories.find(
        (category) => category.toLowerCase() === currentFilter.toLowerCase()
      );

      if (canonical && canonical !== currentFilter) {
        changed = true;
        return canonical;
      }

      return currentFilter;
    });

    if (changed) {
      filterCategories.value = nextFilters;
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
      hasUncategorized.value ||
      filterCategories.value.length > 0 ||
      filterType.value !== 'all' ||
      filterBudgetIds.value.length > 0)
);

const dropdownActiveCount = computed(
  () => filterCategories.value.length + filterBudgetIds.value.length
);

const filteredExpenses = computed(() =>
  store.expenses.filter((expense) => {
    if (
      filterBudgetIds.value.length > 0 &&
      !filterBudgetIds.value.includes(String(expense.budget_id))
    ) {
      return false;
    }

    if (filterType.value === 'expense' && expense.amount < 0) {
      return false;
    }

    if (filterType.value === 'credit' && expense.amount >= 0) {
      return false;
    }

    if (filterCategories.value.length > 0) {
      const trimmedCategory = expense.category?.trim();

      if (!trimmedCategory) {
        return filterCategories.value.includes(FILTER_UNCATEGORIZED);
      }

      const lowerCategory = trimmedCategory.toLowerCase();
      return filterCategories.value.some(
        (cat) => cat !== FILTER_UNCATEGORIZED && cat.toLowerCase() === lowerCategory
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

  return store.budgetDisplayName(found);
}

const filterSections = computed<FilterDropdownSection[]>(() => {
  const sections: FilterDropdownSection[] = [];
  const hasCategorySection =
    availableCategories.value.length > 0 ||
    hasUncategorized.value ||
    filterCategories.value.length > 0;

  if (hasCategorySection) {
    const categoryOptions: FilterDropdownOption[] = availableCategories.value.map((category) => ({
      value: category,
      label: category,
      icon: tripCategoriesStore.categoryMeta(category, 'expense').tabler,
      iconGroup: 'categories',
      selected: filterCategories.value.includes(category),
    }));

    if (hasUncategorized.value || filterCategories.value.includes(FILTER_UNCATEGORIZED)) {
      categoryOptions.push({
        value: FILTER_UNCATEGORIZED,
        label: UNCATEGORIZED_LABEL,
        icon: ACTION_ICONS.filter,
        iconGroup: 'actions',
        selected: filterCategories.value.includes(FILTER_UNCATEGORIZED),
      });
    }

    sections.push({
      key: 'categories',
      title: 'Kategorien',
      icon: ACTION_ICONS.filter,
      mode: 'multi',
      activeCount: filterCategories.value.length,
      defaultExpanded: true,
      options: categoryOptions,
    });
  }

  if (store.budgets.length >= 2) {
    sections.push({
      key: 'budgets',
      title: 'Budgets',
      icon: ACTION_ICONS.cashCoin,
      mode: 'multi',
      activeCount: filterBudgetIds.value.length,
      defaultExpanded: !hasCategorySection,
      options: store.budgets.map((budgetItem) => ({
        value: String(budgetItem.id),
        label: budgetNameFor(budgetItem.id) ?? budgetItem.name,
        selected: filterBudgetIds.value.includes(String(budgetItem.id)),
      })),
    });
  }

  return sections;
});

function toggleArrayItem(list: string[], value: string): string[] {
  const next = [...list];
  const idx = next.indexOf(value);

  if (idx >= 0) {
    next.splice(idx, 1);
  } else {
    next.push(value);
  }

  return next;
}

function onFilterSelect(payload: { sectionKey: string; value: string }) {
  if (payload.sectionKey === 'categories') {
    filterCategories.value = toggleArrayItem(filterCategories.value, payload.value);
  } else if (payload.sectionKey === 'budgets') {
    filterBudgetIds.value = toggleArrayItem(filterBudgetIds.value, payload.value);
  }
}

function resetDropdownFilters() {
  filterBudgetIds.value = [];
  filterCategories.value = [];
}
</script>

<template>
  <div class="expense-list-wrap">
    <div v-if="showFilters" class="expense-filters">
      <SegmentedToggle
        :model-value="filterType"
        :options="TYPE_FILTER_OPTIONS"
        class="type-filter-toggle"
        aria-label="Buchungsart filtern"
        @update:model-value="filterType = $event as ExpenseTypeFilter"
      />

      <FilterDropdownMenu
        v-if="filterSections.length > 0"
        :sections="filterSections"
        :active-count="dropdownActiveCount"
        label="Buchungen filtern"
        reset-label="Filter zurücksetzen"
        @select="onFilterSelect"
        @reset="resetDropdownFilters"
      />
    </div>

    <AnimatedList tag="ul" class="list">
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
            <CategoryBadge v-if="item.category" type="expense" :category="item.category" />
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
              size="md"
              shape="squircle"
              variant="ghost"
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
    </AnimatedList>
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

.type-filter-toggle {
  max-width: 100%;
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

.row.new-highlight {
  padding-inline: var(--space-sm);
  margin-inline: calc(var(--space-sm) * -1);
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
