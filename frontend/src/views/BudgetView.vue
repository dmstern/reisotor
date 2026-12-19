<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import type { Budget, BudgetExpense, BudgetTransfer } from '../api/types';
import type { SettlementSuggestion } from '../utils/budgetBalances';
import { useSpotsStore } from '../stores/spots';
import { useBudgetStore } from '../stores/budget';
import { useLiveSyncStore } from '../stores/liveSync';
import { useTripStore } from '../stores/trip';
import BudgetOverviewCard from '../components/BudgetOverviewCard.vue';
import BudgetQuickstartCard from '../components/BudgetQuickstartCard.vue';
import BudgetPotCard from '../components/BudgetPotCard.vue';
import BudgetSettlementCard from '../components/BudgetSettlementCard.vue';
import BudgetExpenseList from '../components/BudgetExpenseList.vue';
import BudgetTransferList from '../components/BudgetTransferList.vue';
import BudgetPotModal from '../components/BudgetPotModal.vue';
import BudgetExpenseModal from '../components/BudgetExpenseModal.vue';
import BudgetTransferModal from '../components/BudgetTransferModal.vue';
import ViewLoadingState from '../components/ViewLoadingState.vue';
import AppIcon from '../components/AppIcon.vue';
import Button from '../components/primitives/Button.vue';
import Card from '../components/primitives/Card.vue';
import EmptyState from '../components/primitives/EmptyState.vue';
import AnimatedList from '../components/primitives/AnimatedList.vue';
import { ACTION_ICONS } from '../utils/actionIcons';
import { useBudgetSources } from '../composables/useBudgetSources';
import { isBudgetQuickstartDismissed, shouldShowBudgetQuickstart } from '../utils/budgetQuickstart';

const route = useRoute();
const spotsStore = useSpotsStore();
const budgetStore = useBudgetStore();
const liveSync = useLiveSyncStore();
const tripStore = useTripStore();
const loading = ref(true);
const highlightedIds = ref<Set<number>>(new Set());
const quickstartDismissed = ref(isBudgetQuickstartDismissed(tripStore.currentTripId));

watch(
  () => tripStore.currentTripId,
  (tripId) => {
    quickstartDismissed.value = isBudgetQuickstartDismissed(tripId);
  }
);

const showQuickstart = computed(() =>
  shouldShowBudgetQuickstart({
    tripId: tripStore.currentTripId,
    loaded: budgetStore.loaded,
    expenses: budgetStore.expenses,
    budgets: budgetStore.budgets,
    dismissed: quickstartDismissed.value,
  })
);

function handleQuickstartDone() {
  quickstartDismissed.value = true;
}

const categoryFilterFromQuery = computed(() =>
  typeof route.query.category === 'string' && route.query.category.trim()
    ? route.query.category.trim()
    : null
);

// Modals state
const showPotModal = ref(false);
const editingBudget = ref<Budget | null>(null);

const showExpenseModal = ref(false);
const editingExpense = ref<BudgetExpense | null>(null);
const expenseInitialType = ref<'expense' | 'income'>('expense');

const showTransferModal = ref(false);
const editingTransfer = ref<BudgetTransfer | null>(null);
const settlementSuggestion = ref<SettlementSuggestion | null>(null);

const { autoSourceFor } = useBudgetSources();

async function load() {
  try {
    await Promise.all([spotsStore.load(), budgetStore.load()]);
  } catch {
    // Offline und (noch) kein Cache-Eintrag für mindestens einen der Endpunkte - Seite soll trotzdem
    // rendern (ggf. mit leeren/vorherigen Daten) statt durch das v-if="!loading" unten für immer
    // blank zu bleiben (siehe api/client.ts's Offline-Fallback-Konzept).
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  highlightedIds.value = liveSync.markSeen('budget');
  load();
});

watch(() => liveSync.domainVersion.budget, load);

function openCreateBudget() {
  editingBudget.value = null;
  showPotModal.value = true;
}

function openEditBudget(budget: Budget) {
  editingBudget.value = budget;
  showPotModal.value = true;
}

function openCreateExpense(type: 'expense' | 'income' = 'expense') {
  editingExpense.value = null;
  expenseInitialType.value = type;
  showExpenseModal.value = true;
}

function openEditExpense(expense: BudgetExpense) {
  editingExpense.value = expense;
  showExpenseModal.value = true;
}

function openCreateTransfer() {
  editingTransfer.value = null;
  settlementSuggestion.value = null;
  showTransferModal.value = true;
}

function openEditTransfer(transfer: BudgetTransfer) {
  editingTransfer.value = transfer;
  settlementSuggestion.value = null;
  showTransferModal.value = true;
}

function openTransferWithSuggestion(suggestion: SettlementSuggestion) {
  editingTransfer.value = null;
  settlementSuggestion.value = suggestion;
  showTransferModal.value = true;
}
</script>

<template>
  <div class="page budget-page" v-if="!loading">
    <div class="budget-header-bar">
      <div class="title-wrap">
        <h1>Budget</h1>
        <span
          v-if="budgetStore.grandTotal > 0"
          class="budget-kpi-pill"
          :class="{
            'is-over': budgetStore.remaining < 0,
            'is-warning':
              budgetStore.remaining >= 0 && budgetStore.remaining / budgetStore.grandTotal <= 0.2,
          }"
        >
          <span class="pill-dot" aria-hidden="true"></span>
          <span v-if="budgetStore.remaining < 0">
            <span class="nobr">{{ Math.abs(budgetStore.remaining).toFixed(2) }}&nbsp;€</span> über
            Budget
          </span>
          <span v-else>
            <span class="nobr"
              >{{
                Math.max(0, Math.round((budgetStore.totalSpent / budgetStore.grandTotal) * 100))
              }}&nbsp;%</span
            >
            ausgeschöpft
          </span>
        </span>
      </div>
    </div>

    <!-- Schnellstart-Karte für noch leere Urlaube (0 Ausgaben, kein Zielbetrag) -->
    <BudgetQuickstartCard
      v-if="showQuickstart"
      @dismiss="handleQuickstartDone"
      @applied="handleQuickstartDone"
      @create-expense="openCreateExpense('expense')"
    />

    <!-- Main Content Grid: Linke Spalte Budgets/Töpfe & Übersicht, Rechte Spalte Bezahlungen, Überweisungen & Abrechnung -->
    <div class="budget-main-grid">
      <!-- Linke Spalte: Gesamt-Übersicht & Budgets -->
      <div class="budget-col-pots">
        <BudgetOverviewCard v-if="budgetStore.hasMultipleSharedBudgets" />

        <Card class="pots-card">
          <div class="pots-head-group">
            <div class="header">
              <h2>Budgets</h2>
              <Button @click="openCreateBudget"
                ><AppIcon :icon="ACTION_ICONS.moneybagPlus" :size="14" group="actions" /> Budget
                anlegen</Button
              >
            </div>
            <p v-if="budgetStore.users.length > 1" class="hint">
              Geteilte Budgets sehen alle Mitreisenden, private Budgets nur du selbst.
            </p>
          </div>

          <AnimatedList tag="div" class="pot-grid">
            <BudgetPotCard
              v-for="budget in budgetStore.budgets"
              :key="budget.id"
              :budget="budget"
              :auto-source-for="autoSourceFor"
              @edit="openEditBudget"
              @edit-expense="openEditExpense"
            />
            <EmptyState v-if="!budgetStore.budgets.length" key="empty">
              Noch keine Budgets angelegt.
            </EmptyState>
          </AnimatedList>
        </Card>
      </div>

      <!-- Rechte Spalte: Wer schuldet wem?, Bezahlungen & Überweisungen -->
      <div class="budget-col-transactions">
        <BudgetSettlementCard
          v-if="budgetStore.users.length > 1"
          class="budget-settlement-card"
          @use-suggestion="openTransferWithSuggestion"
        />

        <!-- Ausgaben & Gutschriften -->
        <Card class="expenses-card">
          <div class="header">
            <h2>Ausgaben & Gutschriften</h2>
            <Button @click="openCreateExpense('expense')"
              ><AppIcon :icon="ACTION_ICONS.cashBanknotePlus" :size="14" group="actions" /> Ausgabe
              / Gutschrift eintragen</Button
            >
          </div>

          <BudgetExpenseList
            :highlighted-ids="highlightedIds"
            :auto-source-for="autoSourceFor"
            :initial-category="categoryFilterFromQuery"
            @edit="openEditExpense"
          />
        </Card>

        <!-- Überweisungen -->
        <Card v-if="budgetStore.users.length > 1" class="transfers-card">
          <div class="header">
            <h2>Überweisungen</h2>
            <Button @click="openCreateTransfer"
              ><AppIcon :icon="ACTION_ICONS.cashMove" :size="14" group="actions" /> Überweisung
              eintragen</Button
            >
          </div>

          <BudgetTransferList :highlighted-ids="highlightedIds" @edit="openEditTransfer" />
        </Card>
      </div>
    </div>

    <!-- Modals -->
    <BudgetPotModal v-model="showPotModal" :budget="editingBudget" />
    <BudgetExpenseModal
      v-model="showExpenseModal"
      :expense="editingExpense"
      :initial-type="expenseInitialType"
    />
    <BudgetTransferModal
      v-model="showTransferModal"
      :transfer="editingTransfer"
      :suggestion="settlementSuggestion"
    />
  </div>
  <ViewLoadingState v-else />
</template>

<style scoped lang="scss">
.budget-page {
  display: flex;
  flex-direction: column;
  gap: var(--space-xl);
  min-width: 0;
}

.budget-header-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-sm);
}

.title-wrap {
  display: flex;
  align-items: center;
  gap: var(--space-lg);
  flex-wrap: wrap;
  min-width: 0;
}

.title-wrap h1 {
  margin: 0;
}

.budget-kpi-pill {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
  max-width: 100%;
  font-size: var(--font-size-sm);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  padding: var(--space-xs) var(--space-lg);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--color-success) 12%, var(--color-surface));
  color: var(--color-success);
  border: 1px solid color-mix(in srgb, var(--color-success) 25%, transparent);
  animation: pill-pop 0.4s cubic-bezier(0.34, 1.56, 0.64, 1) both;
}

.budget-kpi-pill.is-warning {
  background: color-mix(in srgb, var(--color-warning) 12%, var(--color-surface));
  color: var(--color-warning);
  border-color: color-mix(in srgb, var(--color-warning) 25%, transparent);
}

.budget-kpi-pill.is-over {
  background: color-mix(in srgb, var(--color-danger) 12%, var(--color-surface));
  color: var(--color-danger);
  border-color: color-mix(in srgb, var(--color-danger) 25%, transparent);
}

.pill-dot {
  width: 6px;
  height: 6px;
  border-radius: var(--radius-pill);
  background: currentColor;
  flex-shrink: 0;
}

@keyframes pill-pop {
  from {
    opacity: 0;
    transform: scale(0.85);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

/* Main 2-Column Content Grid:
   Desktop: Linke Spalte (Gesamt-Übersicht + Budgets), Rechte Spalte (Abrechnung + Bezahlungen + Überweisungen).
   Container-resilient gegenüber der Kalenderschublade auf Desktop. */
.budget-main-grid {
  display: flex;
  flex-direction: column;
  gap: var(--space-xl);
}

@include container-app-main-up('desktop-md') {
  .budget-main-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
    align-items: start;
    gap: var(--space-xl);
  }
}

@include container-app-main-up('page-max') {
  .budget-main-grid {
    grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
    gap: var(--space-2xl);
  }
}

.budget-col-pots,
.budget-col-transactions {
  display: flex;
  flex-direction: column;
  gap: var(--space-xl);
  min-width: 0;
}

.budget-page :deep(h2) {
  font-size: var(--font-size-md);
  color: var(--color-primary-dark);
}

.pots-head-group {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
}

.hint {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  margin: 0;
}

.header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-sm);
  margin-bottom: 0;
}

.header h2 {
  margin: 0;
  min-width: 0;
}

/* Budget-Cards werden immer einspaltig untereinander dargestellt, damit ungleiche
   Höhen durch ein-/ausgeklappte Kategorien keine Lücken im Layout erzeugen */
.pot-grid {
  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
  width: 100%;
  min-width: 0;
}

/* Cards animation on view mount */
.pots-card,
.expenses-card,
.transfers-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
  animation: card-appear 0.45s cubic-bezier(0.16, 1, 0.3, 1) both;
}

.pots-card {
  animation-delay: 130ms;
}

.expenses-card {
  animation-delay: 190ms;
}

.transfers-card {
  animation-delay: 250ms;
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
  .budget-kpi-pill,
  .pots-card,
  .expenses-card,
  .transfers-card {
    animation: none !important;
    transition: none !important;
    transform: none !important;
  }
}
</style>
