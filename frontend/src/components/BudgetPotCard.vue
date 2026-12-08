<script setup lang="ts">
import { computed, ref } from 'vue';
import type { Budget, BudgetExpense } from '../api/types';
import { useBudgetStore } from '../stores/budget';
import { useTripCategoriesStore } from '../stores/tripCategories';
import {
  computeBudgetSummary,
  computeCategoryBreakdown,
  type CategoryBreakdownRow,
} from '../utils/budgetBreakdown';
import { ACTION_ICONS } from '../utils/actionIcons';
import { FORM_FIELD_ICONS } from '../utils/formFieldIcons';
import BudgetMeter from './BudgetMeter.vue';
import EditButton from './EditButton.vue';
import AppIcon from './AppIcon.vue';
import Badge from './primitives/Badge.vue';
import Button from './primitives/Button.vue';
import Accordion from './primitives/Accordion.vue';

const LOW_REMAINING_THRESHOLD = 0.2;
const FULL_PERCENT = 100;

const props = defineProps<{
  budget: Budget;
  autoSourceFor?: (id: number) => { label: string; path: string } | null;
}>();

const emit = defineEmits<{
  (e: 'edit', budget: Budget): void;
  (e: 'edit-expense', expense: BudgetExpense): void;
}>();

const store = useBudgetStore();
const tripCategoriesStore = useTripCategoriesStore();

const showCredits = ref(false);
const showCategories = ref(false);
const expandedCategoryKey = ref<string | null>(null);

const displayBudgetName = computed(() => store.budgetDisplayName(props.budget));

const summary = computed(() => computeBudgetSummary(props.budget, store.expenses));

const breakdown = computed(() =>
  computeCategoryBreakdown(props.budget.id, store.expenses, props.budget.target_amount)
);

const showRemainingLine = computed(
  () => summary.value.hasTarget && summary.value.remaining !== null && summary.value.remaining >= 0
);

const showTransparencyRow = computed(
  () => !summary.value.hasTarget || showRemainingLine.value || summary.value.totalCredits > 0
);

const isLowRemaining = computed(() => {
  const current = summary.value;

  if (
    !current.hasTarget ||
    current.remaining === null ||
    current.remaining < 0 ||
    current.target <= 0
  ) {
    return false;
  }

  return current.remaining / current.target <= LOW_REMAINING_THRESHOLD;
});

function toggleCategoryRow(key: string) {
  expandedCategoryKey.value = expandedCategoryKey.value === key ? null : key;
}

function sharePercent(row: CategoryBreakdownRow): number {
  const ratio = row.shareOfTarget ?? row.shareOfGross;
  return Math.min(FULL_PERCENT, Math.max(0, Math.round(ratio * FULL_PERCENT)));
}

function resolveAutoSource(expenseId: number) {
  return props.autoSourceFor ? props.autoSourceFor(expenseId) : null;
}

function categoryIcon(row: CategoryBreakdownRow) {
  if (row.isUncategorized) {
    return FORM_FIELD_ICONS.category;
  }

  return tripCategoriesStore.categoryMeta(row.category, 'expense').tabler;
}
</script>

<template>
  <section class="pot-card">
    <div class="pot-top">
      <div class="pot-head">
        <div class="pot-title">
          <h3>{{ displayBudgetName }}</h3>
          <span v-if="store.users.length > 1" class="kind-badge">
            <template v-if="budget.owner_id == null"
              ><AppIcon :icon="ACTION_ICONS.shared" :size="14" group="actions" /> Geteilt</template
            >
            <template v-else
              ><AppIcon :icon="ACTION_ICONS.private" :size="14" group="actions" /> Privat</template
            >
          </span>
        </div>
        <div class="pot-actions">
          <EditButton
            size="md"
            shape="squircle"
            variant="ghost"
            :icon="ACTION_ICONS.moneybagEdit"
            aria-label="Budget bearbeiten"
            @click="emit('edit', budget)"
          />
        </div>
      </div>

      <div class="total-section">
        <BudgetMeter
          label="Gesamt"
          :icon="ACTION_ICONS.moneybag"
          icon-group="actions"
          :spent="summary.netSpent"
          :target="summary.target"
          :prominent="true"
        />
      </div>

      <div v-if="showTransparencyRow" class="pot-transparency">
        <p
          v-if="showRemainingLine && summary.remaining !== null"
          class="remaining-line"
          :class="{ 'is-low': isLowRemaining }"
        >
          Noch <strong class="nobr">{{ summary.remaining.toFixed(2) }}&nbsp;€</strong> übrig
        </p>
        <Button
          v-else-if="!summary.hasTarget"
          type="button"
          variant="ghost"
          size="xs"
          class="set-target-btn"
          @click="emit('edit', budget)"
        >
          Ziel festlegen
        </Button>

        <Badge
          v-if="summary.totalCredits > 0"
          as="button"
          variant="success"
          interactive
          class="credits-toggle-badge"
          :aria-expanded="showCredits"
          :aria-controls="`budget-credits-${budget.id}`"
          @click="showCredits = !showCredits"
        >
          +{{ summary.totalCredits.toFixed(2) }}&nbsp;€ Gutschriften ({{ summary.creditCount }})
        </Badge>
      </div>
    </div>

    <Accordion
      v-if="summary.totalCredits > 0"
      :id="`budget-credits-${budget.id}`"
      :expanded="showCredits"
      :inert-when-closed="true"
      class="credits-accordion"
    >
      <div class="credits-box">
        <span class="sub-heading">Enthaltene Gutschriften</span>
        <ul class="drilldown-list">
          <li v-for="credit in summary.creditItems" :key="credit.id" class="drilldown-row">
            <div class="drilldown-main">
              <span class="drilldown-title">{{ credit.title }}</span>
              <span class="drilldown-meta">
                <span v-if="credit.date">{{ credit.date }}</span>
                <span v-if="credit.category">{{ credit.category }}</span>
                <span v-if="store.users.length > 1">{{
                  store.userName(credit.paid_by_user_id)
                }}</span>
              </span>
            </div>
            <strong class="drilldown-amount is-income">
              + {{ Math.abs(credit.amount).toFixed(2) }}&nbsp;€
            </strong>
            <EditButton
              v-if="!resolveAutoSource(credit.id)"
              small
              :icon="ACTION_ICONS.cashBanknoteEdit"
              aria-label="Gutschrift bearbeiten"
              @click="emit('edit-expense', credit)"
            />
          </li>
        </ul>
      </div>
    </Accordion>

    <div v-if="breakdown.length > 0" class="breakdown-section">
      <Button
        type="button"
        variant="ghost"
        size="xs"
        class="breakdown-toggle"
        :aria-expanded="showCategories"
        :aria-controls="`budget-categories-${budget.id}`"
        @click="showCategories = !showCategories"
      >
        <AppIcon :icon="FORM_FIELD_ICONS.category" :size="14" group="formFields" />
        <span>Nach Kategorien ({{ breakdown.length }})</span>
        <AppIcon
          :icon="ACTION_ICONS.chevronDown"
          :size="14"
          group="actions"
          class="toggle-chevron"
          :class="{ 'is-open': showCategories }"
        />
      </Button>

      <Accordion
        :id="`budget-categories-${budget.id}`"
        :expanded="showCategories"
        :inert-when-closed="true"
        class="categories-accordion"
      >
        <div class="breakdown-list">
          <div v-for="row in breakdown" :key="row.key" class="breakdown-group">
            <button
              type="button"
              class="breakdown-row-btn"
              :class="{ 'is-open': expandedCategoryKey === row.key }"
              :aria-expanded="expandedCategoryKey === row.key"
              :aria-controls="`budget-cat-${budget.id}-${row.key}`"
              @click="toggleCategoryRow(row.key)"
            >
              <span class="breakdown-row-label">
                <AppIcon
                  :icon="categoryIcon(row)"
                  :size="15"
                  :group="row.isUncategorized ? 'formFields' : 'categories'"
                />
                <span :class="{ 'is-muted': row.isUncategorized }">{{ row.category }}</span>
                <span class="item-count">({{ row.items.length }})</span>
              </span>
              <span class="breakdown-row-values">
                <span v-if="row.shareOfTarget !== null" class="share-pct">
                  {{ sharePercent(row) }}&nbsp;%
                </span>
                <strong class="nobr breakdown-amount">{{ row.netAmount.toFixed(2) }}&nbsp;€</strong>
                <AppIcon
                  :icon="ACTION_ICONS.chevronDown"
                  :size="14"
                  group="actions"
                  class="toggle-chevron"
                  :class="{ 'is-open': expandedCategoryKey === row.key }"
                />
              </span>
              <span class="share-track" aria-hidden="true">
                <span class="share-fill" :style="{ width: `${sharePercent(row)}%` }"></span>
              </span>
            </button>

            <ul
              v-if="expandedCategoryKey === row.key"
              :id="`budget-cat-${budget.id}-${row.key}`"
              class="drilldown-list"
            >
              <li v-for="item in row.items" :key="item.id" class="drilldown-row">
                <div class="drilldown-main">
                  <span class="drilldown-title">{{ item.title }}</span>
                  <span class="drilldown-meta">
                    <span v-if="item.date">{{ item.date }}</span>
                    <span v-if="store.users.length > 1">{{
                      store.userName(item.paid_by_user_id)
                    }}</span>
                  </span>
                </div>
                <strong
                  class="drilldown-amount"
                  :class="item.amount < 0 ? 'is-income' : 'is-expense'"
                >
                  {{ item.amount < 0 ? '+ ' : '- ' }}{{ Math.abs(item.amount).toFixed(2) }}&nbsp;€
                </strong>
                <Button
                  v-if="resolveAutoSource(item.id)"
                  variant="tonal"
                  size="xs"
                  :to="resolveAutoSource(item.id)!.path"
                >
                  {{ resolveAutoSource(item.id)!.label }}
                </Button>
                <EditButton
                  v-else
                  small
                  :icon="ACTION_ICONS.cashBanknoteEdit"
                  :aria-label="item.amount < 0 ? 'Gutschrift bearbeiten' : 'Ausgabe bearbeiten'"
                  @click="emit('edit-expense', item)"
                />
              </li>
            </ul>
          </div>
        </div>
      </Accordion>
    </div>

    <p v-else class="pot-empty">Noch keine Buchungen in diesem Budget.</p>
  </section>
</template>

<style scoped lang="scss">
.pot-card {
  @include surface-sunken-box;
  @include concentric-parent($radius: var(--radius-sm), $inset: var(--space-lg));
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  min-width: 0;
  width: 100%;
  padding: var(--space-lg);
  box-sizing: border-box;
}

.pot-top {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  min-width: 0;
}

.pot-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-sm);
  min-width: 0;
}

.pot-title {
  display: flex;
  flex-direction: column;
  gap: var(--space-2xs);
  min-width: 0;
  flex: 1 1 auto;
}

.pot-title h3 {
  margin: 0;
  font-size: var(--font-size-sm);
  color: var(--color-text);
  overflow-wrap: anywhere;
}

.kind-badge {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
}

.pot-actions {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  flex-shrink: 0;
}

.total-section {
  width: 100%;
  min-width: 0;
}

.pot-transparency {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-xs) var(--space-sm);
  min-width: 0;
}

.remaining-line {
  margin: 0;
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
}

.remaining-line strong {
  color: var(--color-success);
  font-variant-numeric: tabular-nums;
}

.remaining-line.is-low strong {
  color: var(--color-warning);
}

.set-target-btn {
  padding-left: 0;
  padding-right: var(--space-xs);
  color: var(--color-primary-dark);
}

.credits-box {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  padding: var(--space-sm);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--color-success) 7%, var(--color-surface));
  border: 1px solid color-mix(in srgb, var(--color-success) 20%, transparent);
}

.sub-heading {
  font-size: var(--font-size-xs);
  font-weight: 700;
  color: var(--color-success);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.breakdown-section {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  min-width: 0;
}

.breakdown-toggle {
  align-self: flex-start;
  padding-left: 0;
  padding-right: var(--space-xs);
  color: var(--color-primary-dark);
}

@include can-hover {
  .breakdown-row-btn:hover {
    background: color-mix(in srgb, var(--color-primary) 8%, transparent);
  }
}

.breakdown-row-btn:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
  outline-offset: var(--focus-ring-offset, 2px);
  box-shadow: var(--focus-ring-halo);
}

.breakdown-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  border-left: 2px solid color-mix(in srgb, var(--color-primary) 20%, var(--color-border));
  padding-left: var(--space-md);
  min-width: 0;
}

.breakdown-group {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  min-width: 0;
}

.breakdown-row-btn {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--space-2xs) var(--space-sm);
  width: 100%;
  min-height: 44px;
  border: none;
  background: transparent;
  color: var(--color-text);
  font: inherit;
  font-size: var(--font-size-sm);
  text-align: left;
  padding: var(--space-xs) var(--space-sm);
  border-radius: var(--radius-sm);
  cursor: pointer;
}

.breakdown-row-label {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
  min-width: 0;
}

.breakdown-row-label span {
  overflow-wrap: anywhere;
}

.is-muted,
.item-count,
.share-pct {
  color: var(--color-text-muted);
  font-size: var(--font-size-xs);
}

.breakdown-row-values {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
  flex-shrink: 0;
}

.breakdown-amount {
  font-variant-numeric: tabular-nums;
}

.share-track {
  grid-column: 1 / -1;
  height: 4px;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--color-border) 55%, transparent);
  overflow: hidden;
}

.share-fill {
  display: block;
  height: 100%;
  border-radius: var(--radius-pill);
  background: var(--color-primary);
}

.drilldown-list {
  list-style: none;
  margin: 0;
  padding: 0 0 var(--space-xs) var(--space-md);
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
}

.drilldown-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-sm);
  padding: var(--space-2xs) 0;
  min-width: 0;
}

.drilldown-main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1 1 120px;
  min-width: 0;
}

.drilldown-title {
  font-size: var(--font-size-xs);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.drilldown-meta {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-xs);
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
}

.drilldown-amount {
  font-size: var(--font-size-xs);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.drilldown-amount.is-expense {
  color: var(--color-danger);
}

.drilldown-amount.is-income {
  color: var(--color-success);
}

.pot-empty {
  margin: 0;
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
}

.toggle-chevron {
  transition: transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1);
  color: var(--color-text-muted);
}

.toggle-chevron.is-open {
  transform: rotate(180deg);
}

@media (prefers-reduced-motion: reduce) {
  .toggle-chevron {
    transition: none;
  }
}
</style>
