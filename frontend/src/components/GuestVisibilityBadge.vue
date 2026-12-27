<script setup lang="ts">
import { computed } from 'vue';
import { ACTION_ICONS } from '../utils/actionIcons';
import {
  GUEST_VISIBILITY_BADGE_LABEL,
  GUEST_VISIBILITY_GROUP_ONLY_LABEL,
} from '../utils/guestVisibility';
import AppIcon from './AppIcon.vue';
import Badge from './primitives/Badge.vue';

const ICON_SIZE_SM = 12;
const ICON_SIZE_CLOSABLE = 13;
const ICON_SIZE_MD = 14;

const props = withDefaults(
  defineProps<{
    visible?: boolean;
    size?: 'sm' | 'md';
    closable?: boolean;
    closeTitle?: string;
    closeAriaLabel?: string;
  }>(),
  {
    visible: true,
    size: 'sm',
    closable: false,
    closeTitle: 'Sichtbarkeits-Filter entfernen',
    closeAriaLabel: 'Sichtbarkeits-Filter entfernen',
  }
);

const emit = defineEmits<{
  (e: 'close'): void;
}>();

const variant = computed(() => (props.visible || props.closable ? 'warning' : 'default'));

const label = computed(() =>
  props.visible ? GUEST_VISIBILITY_BADGE_LABEL : GUEST_VISIBILITY_GROUP_ONLY_LABEL
);

const icon = computed(() => (props.visible ? ACTION_ICONS.guestVisible : ACTION_ICONS.guestHidden));

const iconSize = computed(() => {
  if (props.size === 'md') {
    return ICON_SIZE_MD;
  }

  return props.closable ? ICON_SIZE_CLOSABLE : ICON_SIZE_SM;
});
</script>

<template>
  <Badge
    :variant="variant"
    :size="size"
    :closable="closable"
    :close-title="closeTitle"
    :close-aria-label="closeAriaLabel"
    class="guest-visibility-badge"
    :title="closable ? undefined : label"
    @close="emit('close')"
  >
    <AppIcon :icon="icon" :size="iconSize" group="actions" aria-hidden="true" />
    <span>{{ label }}</span>
  </Badge>
</template>

<style scoped lang="scss">
.guest-visibility-badge {
  flex-shrink: 0;
}
</style>
