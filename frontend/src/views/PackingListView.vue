<script setup lang="ts">
import { ref } from 'vue';
import type { PackingItem } from '../api/types';
import { useUiSettingsStore } from '../stores/uiSettings';
import { usePackingList, type PackingEditFormInput } from '../composables/usePackingList';
import PackingItemRow from '../components/PackingItem.vue';
import PackingEditModal from '../components/PackingEditModal.vue';
import PackingAddRow from '../components/PackingAddRow.vue';
import ListProgressHeader from '../components/ListProgressHeader.vue';
import ListSettingsMenu from '../components/ListSettingsMenu.vue';
import EmptyState from '../components/primitives/EmptyState.vue';
import AnimatedList from '../components/primitives/AnimatedList.vue';
import ViewLoadingState from '../components/ViewLoadingState.vue';

const uiSettings = useUiSettingsStore();

const {
  users,
  loading,
  highlightedIds,
  categoryRequired,
  categories,
  subcategories,
  lists,
  overallProgress,
  updateCounts,
  quickAdd,
  submitEdit: submitEditItem,
  remove,
  groupByCategory,
  progress,
} = usePackingList();

const editingItem = ref<PackingItem | null>(null);

async function handleEditSubmit(
  id: number,
  form: PackingEditFormInput,
  laidOutCount: number,
  packedCount: number
) {
  await submitEditItem(id, form, laidOutCount, packedCount);
  editingItem.value = null;
}

async function handleEditDelete(id: number) {
  editingItem.value = null;
  await remove(id);
}
</script>

<template>
  <div class="page packing-page" v-if="!loading">
    <ListProgressHeader
      title="Packliste"
      :total="overallProgress.total"
      :completed="overallProgress.packed"
      completed-label="gepackt"
    >
      <template #actions>
        <ListSettingsMenu
          v-model:hide-completed="uiSettings.hideCompletedPacking"
          hide-completed-label="Gepackte ausblenden"
        />
      </template>
    </ListProgressHeader>

    <div class="lists-grid">
      <section
        class="list-section animate-cascade"
        v-for="(list, index) in lists"
        :key="list.key"
        :style="{ '--stagger-delay': `${index * 60}ms` }"
      >
        <div class="list-header" v-if="users.length > 1">
          <h2>{{ list.title }}</h2>
          <span class="progress"
            >{{ progress(list.items).packed }}/{{ progress(list.items).total }} gepackt</span
          >
        </div>

        <PackingAddRow
          :list="list"
          :placeholder="
            users.length > 1 ? `Neuer Gegenstand für ${list.title}` : 'Neuer Gegenstand'
          "
          :categories="categories"
          :subcategories="subcategories"
          :category-required="Boolean(categoryRequired)"
          @submit="
            (payload) =>
              quickAdd(list, payload.label, {
                category: payload.category,
                subcategory: payload.subcategory,
                quantity: payload.quantity,
              })
          "
        />

        <div
          class="card group"
          v-for="catGroup in groupByCategory(list.items)"
          :key="catGroup.category"
        >
          <h3>{{ catGroup.category }}</h3>
          <template v-for="sub in catGroup.subgroups" :key="sub.subcategory ?? '_'">
            <h4 v-if="sub.subcategory" class="subcategory">{{ sub.subcategory }}</h4>
            <AnimatedList tag="ul" class="list">
              <PackingItemRow
                v-for="item in sub.items"
                :key="item.id"
                :item="item"
                :highlighted="highlightedIds.has(item.id)"
                @update-counts="updateCounts"
                @edit="editingItem = $event"
              />
            </AnimatedList>
          </template>
        </div>
        <div v-if="!list.items.length" class="card empty-card">
          <EmptyState>Noch keine Gegenstände auf dieser Liste.</EmptyState>
        </div>
        <div
          v-else-if="uiSettings.hideCompletedPacking && !groupByCategory(list.items).length"
          class="card empty-card"
        >
          <EmptyState>Alle Gegenstände eingepackt.</EmptyState>
        </div>
      </section>
    </div>

    <PackingEditModal
      :item="editingItem"
      :users="users"
      :categories="categories"
      :subcategories="subcategories"
      :category-required="Boolean(categoryRequired)"
      @close="editingItem = null"
      @submit="handleEditSubmit"
      @delete="handleEditDelete"
    />
  </div>
  <ViewLoadingState v-else />
</template>

<style lang="scss" scoped>
:deep(.quick-add-row) {
  margin-bottom: var(--space-lg);
}

.lists-grid {
  display: flex;
  flex-direction: column;
  gap: var(--space-2xl);
}

.list-section {
  min-width: 0;
}

.list-section:focus-within {
  position: relative;
  z-index: 5;
}

.list-header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: baseline;
  gap: var(--space-xs) var(--space-sm);
  margin-bottom: var(--space-sm);
}

.list-header h2 {
  flex: 1;
  min-width: 0;
  font-size: var(--font-size-md);
  color: var(--color-primary-dark);
  margin: 0;
  overflow-wrap: break-word;
}

.progress {
  font-size: var(--font-size-sm);
  color: var(--color-text-muted);
  white-space: nowrap;
  flex-shrink: 0;
}

.group {
  margin-bottom: var(--space-lg);
  padding: var(--space-lg);
}

.group h3 {
  font-size: var(--font-size-sm);
  color: var(--color-text-muted);
  margin: 0 0 var(--space-sm);
  overflow-wrap: break-word;
}

.subcategory {
  font-size: var(--font-size-xs);
  font-weight: 600;
  color: var(--color-text-muted);
  text-transform: uppercase;
  letter-spacing: 0.02em;
  margin: var(--space-sm) 0 var(--space-xs);
  overflow-wrap: break-word;
}

.list {
  list-style: none;
  margin: 0;
  padding: 0;
}

.empty-card {
  margin-bottom: var(--space-lg);
}

/* Desktop: Listen nebeneinander statt untereinander, um den vorhandenen Platz besser zu nutzen
   (Batch-Anfrage) – auto-fit/minmax statt einer festen Spaltenzahl, damit sich die Spaltenzahl der
   tatsächlichen Fensterbreite und Anzahl an Listen (gemeinsam + je Person) anpasst. */
@include container-app-main-up('desktop-md') {
  .lists-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(360px, 1fr));
    align-items: start;
    gap: var(--space-xl);
  }
}
</style>
