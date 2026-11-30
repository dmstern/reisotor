<script setup lang="ts">
import { computed } from 'vue';
import Card from './primitives/Card.vue';
import Badge from './primitives/Badge.vue';
import BudgetMeter from './BudgetMeter.vue';
import { useBudgetStore } from '../stores/budget';
import { isSharedExpense } from '../utils/budgetBalances';
import { ACTION_ICONS } from '../utils/actionIcons';

const budgetStore = useBudgetStore();

const sharedExpenses = computed(() =>
  budgetStore.expenses.filter((e) => isSharedExpense(e, budgetStore.budgets))
);

const grossExpenses = computed(() => sharedExpenses.value.filter((e) => e.amount >= 0));
const grossIncomes = computed(() => sharedExpenses.value.filter((e) => e.amount < 0));

const expenseCount = computed(() => grossExpenses.value.length);
const incomeCount = computed(() => grossIncomes.value.length);

const totalGrossExpenses = computed(() =>
  grossExpenses.value.reduce((sum, expense) => sum + expense.amount, 0)
);
const totalIncomes = computed(() =>
  grossIncomes.value.reduce((sum, income) => sum + Math.abs(income.amount), 0)
);
</script>

<template>
  <Card class="overview-card">
    <div class="overview-header">
      <h2>Gesamt-Übersicht</h2>
      <div v-if="expenseCount > 0 || incomeCount > 0" class="overview-badges">
        <Badge
          v-if="expenseCount > 0"
          :title="`Gesamtsumme Ausgaben: ${totalGrossExpenses.toFixed(2)} €`"
        >
          {{ expenseCount }} {{ expenseCount === 1 ? 'Ausgabe' : 'Ausgaben' }} ({{
            totalGrossExpenses.toFixed(2)
          }}&nbsp;€)
        </Badge>
        <Badge
          v-if="incomeCount > 0"
          variant="success"
          :title="`Gesamtsumme Gutschriften: ${totalIncomes.toFixed(2)} €`"
        >
          {{ incomeCount }} {{ incomeCount === 1 ? 'Gutschrift' : 'Gutschriften' }} (+{{
            totalIncomes.toFixed(2)
          }}&nbsp;€)
        </Badge>
      </div>
    </div>
    <div class="overview-meter-group">
      <BudgetMeter
        label="Budget"
        :icon="ACTION_ICONS.moneybag"
        icon-group="actions"
        :spent="budgetStore.totalSpent"
        :target="budgetStore.grandTotal"
        :prominent="true"
      />
      <!-- BudgetMeter zeigt den Überzug-Fall (⚠️ X € über Budget) schon selbst an - hier nur den
           positiven Rest-Fall ergänzen, den BudgetMeter (auch anderswo für Packliste/Einkaufsliste/
           ToDo genutzt, siehe DashboardView.vue) bewusst nicht kennt. -->
      <p
        v-if="budgetStore.grandTotal > 0 && budgetStore.remaining >= 0"
        class="remaining-line"
        :class="{
          'is-low': budgetStore.remaining / budgetStore.grandTotal <= 0.2,
        }"
      >
        Noch übrig: <strong class="nobr">{{ budgetStore.remaining.toFixed(2) }}&nbsp;€</strong>
      </p>
    </div>
  </Card>
</template>

<style scoped>
.overview-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
  margin-bottom: 0;
  animation: card-appear 0.45s cubic-bezier(0.16, 1, 0.3, 1) both;
}

.overview-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-sm);
  margin-bottom: 0;
}

.overview-header h2 {
  font-size: var(--font-size-md);
  color: var(--color-primary-dark);
  margin: 0;
  min-width: 0;
}

.overview-badges {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  flex-wrap: wrap;
  min-width: 0;
  font-variant-numeric: tabular-nums;
}

.overview-meter-group {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  min-width: 0;
}

.overview-card :deep(.meter-head) {
  font-size: var(--font-size-md);
}

.overview-card :deep(.track) {
  height: 14px;
}

.remaining-line {
  margin: 0;
  font-size: var(--font-size-sm);
  color: var(--color-success);
  font-variant-numeric: tabular-nums;
}

.remaining-line.is-low {
  color: var(--color-warning);
}

@keyframes card-appear {
  from {
    opacity: 0;
    transform: translateY(12px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .overview-card {
    animation: none !important;
    transition: none !important;
    transform: none !important;
  }
}
</style>
