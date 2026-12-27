<script setup lang="ts">
import { computed } from 'vue';
import type { IconDef } from '../utils/icon';
import { useTripCategoriesStore } from '../stores/tripCategories';
import AppIcon from './AppIcon.vue';
import Badge from './primitives/Badge.vue';

// Wiederverwendbares Kategorie-Badge (Icon + Label, eingefärbt nach spotCategoryMeta oder expenseCategoryMeta)
// – nutzt das primitive Badge.vue für konsistente Badge-Darstellung und berücksichtigt Custom-Kategorien.
const props = withDefaults(
  defineProps<{
    category: string | null | undefined;
    type?: 'spot' | 'expense';
    iconOnly?: boolean;
    size?: number;
    customMeta?: { label: string; icon: string; color: string; tabler: IconDef };
    /** Transluzenter Hintergrund für getönte/glasige Flächen statt opaque über --color-surface */
    translucent?: boolean;
  }>(),
  {
    type: 'spot',
    iconOnly: false,
    size: 14,
    translucent: false,
  }
);

const tripCategoriesStore = useTripCategoriesStore();

const meta = computed(() => {
  if (props.customMeta) {
    return props.customMeta;
  }

  if (!props.category) {
    return null;
  }

  return tripCategoriesStore.categoryMeta(props.category, props.type);
});
</script>

<template>
  <Badge
    v-if="category && meta"
    class="category-badge"
    :class="{ 'is-icon-only': iconOnly, 'is-translucent': translucent }"
    :translucent="translucent"
    :title="category"
    :style="{
      '--category-color': meta.color,
    }"
  >
    <!-- Das Icon im bunten Badge übernimmt die kontrastoptimierte Textfarbe (#142, #audit) -->
    <AppIcon :icon="meta.tabler" group="categories" :size="size" color="currentColor" />
    <span class="category-badge-label" :class="{ 'sr-only': iconOnly }">{{ category }}</span>
  </Badge>
</template>

<style scoped>
.category-badge {
  --category-badge-bg: color-mix(in srgb, var(--category-color) 12%, var(--color-surface, #ffffff));
  --category-badge-text: color-mix(in srgb, var(--category-color) 78%, #0f172a);
  --category-badge-border: color-mix(in srgb, var(--category-color) 30%, transparent);

  font-size: var(--font-size-xs);
  max-width: 120px;
  font-weight: 600;
  background: var(--category-badge-bg);
  color: var(--category-badge-text);
  border: 1px solid var(--category-badge-border);
  transition:
    background-color var(--transition-fast),
    border-color var(--transition-fast),
    color var(--transition-fast);
}

.category-badge.is-translucent {
  --category-badge-bg: color-mix(in srgb, var(--category-color) 11%, transparent);
  --category-badge-border: color-mix(in srgb, var(--category-color) 24%, transparent);
}

/* Dunkel-Modus: Strahlend helle Textfarbe (80% weiß gemischt) und satterer Tint-Hintergrund für hohe Leuchtkraft */
:root[data-theme='dark'] .category-badge {
  --category-badge-bg: color-mix(in srgb, var(--category-color) 22%, var(--color-surface, #1e1e24));
  --category-badge-text: color-mix(in srgb, var(--category-color) 20%, #ffffff);
  --category-badge-border: color-mix(in srgb, var(--category-color) 38%, transparent);
}

:root[data-theme='dark'] .category-badge.is-translucent {
  --category-badge-bg: color-mix(in srgb, var(--category-color) 16%, transparent);
  --category-badge-border: color-mix(in srgb, var(--category-color) 26%, transparent);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .category-badge {
    --category-badge-bg: color-mix(
      in srgb,
      var(--category-color) 22%,
      var(--color-surface, #1e1e24)
    );
    --category-badge-text: color-mix(in srgb, var(--category-color) 20%, #ffffff);
    --category-badge-border: color-mix(in srgb, var(--category-color) 38%, transparent);
  }

  :root:not([data-theme='light']) .category-badge.is-translucent {
    --category-badge-bg: color-mix(in srgb, var(--category-color) 16%, transparent);
    --category-badge-border: color-mix(in srgb, var(--category-color) 26%, transparent);
  }
}

.category-badge.is-icon-only {
  padding: 3px var(--space-1-5);
  gap: 0;
  max-width: none;
}

.category-badge-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border-width: 0;
}
</style>
