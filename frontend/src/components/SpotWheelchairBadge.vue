<script setup lang="ts">
import { computed } from 'vue';
import type { SpotWheelchairStatus } from '../api/types';
import { ACTION_ICONS } from '../utils/actionIcons';
import AppIcon from './AppIcon.vue';
import Badge from './primitives/Badge.vue';

const props = withDefaults(
  defineProps<{
    wheelchair?: SpotWheelchairStatus | null;
    size?: 'sm' | 'md';
  }>(),
  {
    wheelchair: null,
    size: 'sm',
  }
);

const isVisible = computed(() => props.wheelchair === 'yes' || props.wheelchair === 'limited');

const label = computed(() =>
  props.wheelchair === 'yes' ? 'Barrierefrei' : 'Teilweise barrierefrei'
);

const tooltip = computed(() =>
  props.wheelchair === 'yes'
    ? 'Vollständig barrierefrei (rollstuhlgerecht)'
    : 'Teilweise barrierefrei'
);
</script>

<template>
  <Badge
    v-if="isVisible"
    variant="primary"
    :size="size"
    :translucent="wheelchair === 'limited'"
    class="spot-wheelchair-badge"
    :class="wheelchair === 'yes' ? 'spot-wheelchair-badge--yes' : 'spot-wheelchair-badge--limited'"
    :title="tooltip"
    data-testid="spot-wheelchair-badge"
    :data-wheelchair-status="wheelchair"
  >
    <AppIcon
      :icon="ACTION_ICONS.wheelchair"
      :size="size === 'md' ? 14 : 12"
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

.spot-wheelchair-badge--yes {
  border-color: color-mix(in srgb, var(--color-primary) 38%, transparent);
}
</style>
