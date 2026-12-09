<script setup lang="ts">
import type { IconGroup } from '../../stores/iconStyle';
import type { IconDef } from '../../utils/icon';
import AppIcon from '../AppIcon.vue';
import Checkbox from '../primitives/Checkbox.vue';
import SortableList from '../primitives/SortableList.vue';

export interface ReorderableConfigEntry {
  key: string;
  visible: boolean;
}

withDefaults(
  defineProps<{
    items: ReorderableConfigEntry[];
    labelFor: (key: string) => string;
    iconFor: (key: string) => IconDef | null;
    iconGroup?: IconGroup;
    idPrefix: string;
    listClass: string;
    rowClass: string;
    checkboxAriaLabelFor: (key: string) => string;
  }>(),
  {
    iconGroup: 'navigation',
  }
);

const emit = defineEmits<{
  (e: 'reorder', payload: { fromIndex: number; toIndex: number }): void;
  (e: 'toggle-visible', payload: { key: string; visible: boolean }): void;
}>();
</script>

<template>
  <SortableList
    tag="ul"
    :items="items"
    :item-key="(entry) => entry.key"
    :item-label="(entry) => labelFor(entry.key)"
    :list-class="listClass"
    :row-class="(entry) => [rowClass, { disabled: !entry.visible }]"
    @reorder="emit('reorder', $event)"
  >
    <template #item="{ item }">
      <AppIcon
        v-if="iconFor(item.key)"
        class="nav-config-icon"
        :icon="iconFor(item.key)!"
        :group="iconGroup"
      />
      <span class="nav-config-label" :class="{ hidden: !item.visible }">{{
        labelFor(item.key)
      }}</span>
      <label :for="idPrefix + item.key" class="nav-config-visible">
        <Checkbox
          :id="idPrefix + item.key"
          :checked="item.visible"
          :aria-label="checkboxAriaLabelFor(item.key)"
          @change="
            emit('toggle-visible', {
              key: item.key,
              visible: ($event.target as HTMLInputElement).checked,
            })
          "
        />
      </label>
    </template>
  </SortableList>
</template>

<style scoped lang="scss">
.nav-config-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.4em;
  font-size: var(--font-size-lg);
  flex-shrink: 0;
}

.nav-config-label {
  flex: 1;
  min-width: 0;
  overflow-wrap: break-word;
}

.nav-config-label.hidden {
  color: var(--color-text-muted);
  text-decoration: line-through;
}

.nav-config-visible {
  display: flex;
  align-items: center;
  justify-content: center;
  width: var(--control-height-sm, 36px);
  margin-left: auto;
  flex-shrink: 0;
}
</style>
