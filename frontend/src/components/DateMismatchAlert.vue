<script setup lang="ts">
import { ACTION_ICONS } from '../utils/actionIcons';
import Alert from './primitives/Alert.vue';
import Button from './primitives/Button.vue';
import IconButton from './primitives/IconButton.vue';

export interface DateMismatchItem {
  key: string;
  label: string;
  meta?: string;
  removeLabel: string;
}

withDefaults(
  defineProps<{
    header: string;
    items: DateMismatchItem[];
    removeAllLabel: string;
    dismissLabel?: string;
  }>(),
  {
    dismissLabel: 'Datums-Hinweis ausblenden',
  }
);

const emit = defineEmits<{
  (e: 'remove', key: string): void;
  (e: 'remove-all'): void;
  (e: 'dismiss'): void;
}>();
</script>

<template>
  <Alert
    v-if="items.length > 0"
    variant="warning"
    size="sm"
    :icon="ACTION_ICONS.warning"
    dismissible
    :dismiss-label="dismissLabel"
    class="date-mismatch-alert"
    @dismiss="emit('dismiss')"
  >
    <div class="mismatch-alert-content">
      <span class="mismatch-alert-header">{{ header }}</span>
      <ul class="mismatch-list">
        <li v-for="item in items" :key="item.key" class="mismatch-list-item">
          <div class="mismatch-item-wrap">
            <div class="mismatch-item-row">
              <span class="mismatch-item-text">
                <strong>{{ item.label }}</strong>
                <template v-if="item.meta"> ({{ item.meta }})</template>
              </span>
              <IconButton
                variant="ghost"
                size="xs"
                :icon="ACTION_ICONS.close"
                :title="item.removeLabel"
                :aria-label="item.removeLabel"
                class="mismatch-item-remove"
                @click="emit('remove', item.key)"
              />
            </div>
            <slot name="item-extra" :item="item" />
          </div>
        </li>
      </ul>
      <div class="mismatch-alert-actions">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          :icon="ACTION_ICONS.close"
          @click="emit('remove-all')"
        >
          {{ removeAllLabel }}
        </Button>
      </div>
    </div>
  </Alert>
</template>

<style lang="scss" scoped>
.date-mismatch-alert {
  margin: 0;
}

.mismatch-alert-content {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  font-size: var(--font-size-xs);
}

.mismatch-alert-header {
  font-weight: 600;
}

.mismatch-list {
  margin: 0;
  padding-left: var(--space-lg);
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
}

.mismatch-item-wrap {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
}

.mismatch-item-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-xs);
}

.mismatch-item-text {
  min-width: 0;
}

.mismatch-item-remove {
  flex-shrink: 0;
  color: inherit;
}

.mismatch-alert-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-xs);
  margin-top: var(--space-2xs);
}
</style>
