<script setup lang="ts">
import { computed } from 'vue';
import type { SpotVeganStatus } from '../api/types';
import { ACTION_ICONS } from '../utils/actionIcons';
import AppIcon from './AppIcon.vue';
import Badge from './primitives/Badge.vue';

const ICON_SIZE_SM = 12;
const ICON_SIZE_CLOSABLE = 13;
const ICON_SIZE_MD = 14;

const props = withDefaults(
  defineProps<{
    vegan?: SpotVeganStatus | null;
    size?: 'sm' | 'md';
    closable?: boolean;
    closeTitle?: string;
    closeAriaLabel?: string;
  }>(),
  {
    vegan: null,
    size: 'sm',
    closable: false,
    closeTitle: undefined,
    closeAriaLabel: undefined,
  }
);

const emit = defineEmits<{
  (e: 'close'): void;
}>();

const isVisible = computed(() => props.vegan === 'only' || props.vegan === 'yes');

const label = computed(() => (props.vegan === 'only' ? 'Rein vegan' : 'Vegane Optionen'));

const tooltip = computed(() =>
  props.vegan === 'only' ? 'Rein veganes Angebot' : 'Vegane Optionen verfügbar'
);

const iconSize = computed(() => {
  if (props.size === 'md') {
    return ICON_SIZE_MD;
  }

  return props.closable ? ICON_SIZE_CLOSABLE : ICON_SIZE_SM;
});
</script>

<template>
  <Badge
    v-if="isVisible"
    variant="success"
    :size="size"
    :translucent="!closable && vegan === 'yes'"
    :closable="closable"
    :close-title="closeTitle"
    :close-aria-label="closeAriaLabel"
    class="spot-vegan-badge"
    :class="vegan === 'only' ? 'spot-vegan-badge--only' : 'spot-vegan-badge--yes'"
    :title="closable ? undefined : tooltip"
    data-testid="spot-vegan-badge"
    :data-vegan-status="vegan"
    @close="emit('close')"
  >
    <AppIcon
      :icon="ACTION_ICONS.vegan"
      :size="iconSize"
      group="actions"
      aria-hidden="true"
      class="spot-vegan-badge__icon"
    />
    <span class="spot-vegan-badge__label">{{ label }}</span>
  </Badge>
</template>

<style scoped lang="scss">
.spot-vegan-badge {
  flex-shrink: 0;
}
</style>
