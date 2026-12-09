<script setup lang="ts">
import { computed } from 'vue';
import type { SpotVeganStatus } from '../api/types';
import { ACTION_ICONS } from '../utils/actionIcons';
import AppIcon from './AppIcon.vue';
import Badge from './primitives/Badge.vue';

const props = withDefaults(
  defineProps<{
    vegan?: SpotVeganStatus | null;
    size?: 'sm' | 'md';
  }>(),
  {
    vegan: null,
    size: 'sm',
  }
);

const isVisible = computed(() => props.vegan === 'only' || props.vegan === 'yes');

const label = computed(() => (props.vegan === 'only' ? 'Rein vegan' : 'Vegane Optionen'));

const tooltip = computed(() =>
  props.vegan === 'only' ? 'Rein veganes Angebot' : 'Vegane Optionen verfügbar'
);
</script>

<template>
  <Badge
    v-if="isVisible"
    variant="success"
    :size="size"
    :translucent="vegan === 'yes'"
    class="spot-vegan-badge"
    :class="vegan === 'only' ? 'spot-vegan-badge--only' : 'spot-vegan-badge--yes'"
    :title="tooltip"
    data-testid="spot-vegan-badge"
    :data-vegan-status="vegan"
  >
    <AppIcon
      :icon="ACTION_ICONS.vegan"
      :size="size === 'md' ? 14 : 12"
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

.spot-vegan-badge--only {
  border-color: color-mix(in srgb, var(--color-success) 38%, transparent);
}
</style>
