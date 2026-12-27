<script setup lang="ts">
import { computed } from 'vue';
import type { SpotWheelchairStatus } from '../api/types';
import { ACTION_ICONS } from '../utils/actionIcons';
import AppIcon from './AppIcon.vue';
import Badge from './primitives/Badge.vue';

const ICON_SIZE_SM = 12;
const ICON_SIZE_CLOSABLE = 13;
const ICON_SIZE_MD = 14;

const props = withDefaults(
  defineProps<{
    wheelchair?: SpotWheelchairStatus | null;
    size?: 'sm' | 'md';
    closable?: boolean;
    closeTitle?: string;
    closeAriaLabel?: string;
  }>(),
  {
    wheelchair: null,
    size: 'sm',
    closable: false,
    closeTitle: undefined,
    closeAriaLabel: undefined,
  }
);

const emit = defineEmits<{
  (e: 'close'): void;
}>();

const isVisible = computed(() => props.wheelchair === 'yes' || props.wheelchair === 'limited');

const label = computed(() =>
  props.wheelchair === 'yes' ? 'Barrierefrei' : 'Teilweise barrierefrei'
);

const tooltip = computed(() =>
  props.wheelchair === 'yes'
    ? 'Vollständig barrierefrei (rollstuhlgerecht)'
    : 'Teilweise barrierefrei'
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
    variant="info"
    :size="size"
    :translucent="!closable && wheelchair === 'limited'"
    :closable="closable"
    :close-title="closeTitle"
    :close-aria-label="closeAriaLabel"
    class="spot-wheelchair-badge"
    :class="wheelchair === 'yes' ? 'spot-wheelchair-badge--yes' : 'spot-wheelchair-badge--limited'"
    :title="closable ? undefined : tooltip"
    data-testid="spot-wheelchair-badge"
    :data-wheelchair-status="wheelchair"
    @close="emit('close')"
  >
    <AppIcon
      :icon="ACTION_ICONS.wheelchair"
      :size="iconSize"
      group="actions"
      aria-hidden="true"
      class="spot-wheelchair-badge__icon"
    />
    <span class="spot-wheelchair-badge__label">{{ label }}</span>
  </Badge>
</template>

<style scoped lang="scss">
.spot-wheelchair-badge {
  flex-shrink: 0;
}
</style>
