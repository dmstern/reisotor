<script setup lang="ts">
import Badge from './Badge.vue';
import AppIcon from '../AppIcon.vue';
import { ACTION_ICONS } from '../../utils/actionIcons';

export type ComparisonBadgeVariant =
  | 'default'
  | 'primary'
  | 'success'
  | 'danger'
  | 'accent'
  | 'warning'
  | 'accent-secondary'
  | 'custom';

export interface ComparisonColumn {
  key: string;
  label: string;
  description: string;
  badgeVariant: ComparisonBadgeVariant;
}

export interface ComparisonCell {
  allowed: boolean;
  text: string;
}

export interface ComparisonRow {
  title: string;
  description: string;
  values: Record<string, ComparisonCell>;
}

withDefaults(
  defineProps<{
    columns: ComparisonColumn[];
    rows: ComparisonRow[];
    highlightedKey?: string | null;
    featureHeader?: string;
  }>(),
  {
    highlightedKey: null,
    featureHeader: 'Berechtigung / Funktion',
  }
);

function getCell(row: ComparisonRow, key: string): ComparisonCell {
  return row.values[key] ?? { allowed: false, text: '–' };
}
</script>

<template>
  <div class="comparison-table-root">
    <!-- Desktop & Tablet: Vergleichstabelle -->
    <div class="comparison-table-wrapper">
      <table class="comparison-table">
        <thead>
          <tr>
            <th class="feature-col">{{ featureHeader }}</th>
            <th
              v-for="col in columns"
              :key="col.key"
              :class="['role-col', { 'is-highlighted': highlightedKey === col.key }]"
            >
              <div class="role-header">
                <Badge :variant="col.badgeVariant">{{ col.label }}</Badge>
                <span class="role-desc">{{ col.description }}</span>
              </div>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.title">
            <td class="feature-col">
              <strong class="feature-title">{{ row.title }}</strong>
              <span class="feature-desc">{{ row.description }}</span>
            </td>
            <td
              v-for="col in columns"
              :key="col.key"
              :class="['role-col', { 'is-highlighted': highlightedKey === col.key }]"
            >
              <div class="cell-content">
                <span
                  class="icon-wrap"
                  :class="getCell(row, col.key).allowed ? 'allowed' : 'denied'"
                >
                  <AppIcon
                    :icon="getCell(row, col.key).allowed ? ACTION_ICONS.done : ACTION_ICONS.private"
                    :size="14"
                    group="actions"
                  />
                </span>
                <span>{{ getCell(row, col.key).text }}</span>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Mobile: Responsive Karten-Ansicht -->
    <div class="comparison-cards-wrapper">
      <div
        v-for="col in columns"
        :key="col.key"
        class="comparison-card"
        :class="{ 'is-highlighted': highlightedKey === col.key }"
      >
        <div class="comparison-card-header">
          <Badge :variant="col.badgeVariant">{{ col.label }}</Badge>
          <span class="role-desc">{{ col.description }}</span>
        </div>
        <ul class="comparison-card-list">
          <li v-for="row in rows" :key="row.title" class="comparison-card-item">
            <span class="icon-wrap" :class="getCell(row, col.key).allowed ? 'allowed' : 'denied'">
              <AppIcon
                :icon="getCell(row, col.key).allowed ? ACTION_ICONS.done : ACTION_ICONS.private"
                :size="14"
                group="actions"
              />
            </span>
            <div class="comparison-card-item-text">
              <strong>{{ row.title }}:</strong> {{ getCell(row, col.key).text }}
            </div>
          </li>
        </ul>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.comparison-table-wrapper {
  overflow-x: auto;
  border: var(--border-width) solid var(--color-border-divider);
  border-radius: var(--radius-md-squircle);
  corner-shape: squircle;
  background: var(--color-surface);
}

.comparison-table {
  width: 100%;
  min-width: 620px;
  border-collapse: collapse;
  font-size: var(--font-size-sm);

  th {
    padding: var(--space-3);
    text-align: left;
    border-bottom: 2px solid var(--color-border-divider);
    background: var(--color-hover);
    vertical-align: top;
  }

  td {
    padding: var(--space-3);
    border-bottom: var(--border-width) solid var(--color-border-divider);
    vertical-align: top;
  }

  tbody tr:last-child td {
    border-bottom: none;
  }
}

.feature-col {
  width: 34%;
}

.role-col {
  width: 22%;

  &.is-highlighted {
    background: var(--color-primary-tint);
  }
}

.role-header {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  align-items: flex-start;
}

.role-desc {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  font-weight: normal;
  line-height: var(--line-height-snug);
}

.feature-title {
  display: block;
  font-weight: 600;
  color: var(--color-text);
  margin-bottom: var(--space-2xs);
}

.feature-desc {
  display: block;
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  line-height: var(--line-height-snug);
}

.cell-content {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  color: var(--color-text);
  line-height: var(--line-height-snug);
}

.icon-wrap {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: var(--radius-pill);
  flex-shrink: 0;
  margin-top: 1px;

  &.allowed {
    background: var(--color-success-tint);
    color: var(--color-success);
  }

  &.denied {
    background: var(--color-hover);
    color: var(--color-text-muted);
  }
}

/* Mobile cards */
.comparison-cards-wrapper {
  display: none;
  flex-direction: column;
  gap: var(--space-3);
}

.comparison-card {
  padding: var(--space-3);
  border: var(--border-width) solid var(--color-border-divider);
  border-radius: var(--radius-sm-squircle);
  corner-shape: squircle;
  background: var(--color-surface);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);

  &.is-highlighted {
    border-color: var(--color-primary);
    box-shadow: 0 0 0 1px var(--color-primary);
    background: var(--color-primary-tint);
  }
}

.comparison-card-header {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.comparison-card-list {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.comparison-card-item {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  font-size: var(--font-size-sm);
  color: var(--color-text);
  line-height: var(--line-height-snug);
}

.comparison-card-item-text {
  flex: 1;
}

@include media-down('tablet') {
  .comparison-table-wrapper {
    display: none;
  }

  .comparison-cards-wrapper {
    display: flex;
  }
}
</style>
