<script setup lang="ts">
import { computed } from 'vue';
import Button from './primitives/Button.vue';
import AppIcon from './AppIcon.vue';
import { ACTION_ICONS } from '../utils/actionIcons';

const props = withDefaults(
  defineProps<{
    count: number;
    liked: boolean;
    small?: boolean;
    size?: 'sm' | 'md';
  }>(),
  {
    small: false,
    size: undefined,
  }
);
const emit = defineEmits<{ (e: 'toggle'): void }>();

const ICON_SIZE_SMALL = 16;
const ICON_SIZE_SM = 18;
const ICON_SIZE_MD = 20;

const resolvedSize = computed(() => props.size ?? (props.small ? 'sm' : 'md'));
const iconSize = computed(() => {
  if (props.small) {
    return ICON_SIZE_SMALL;
  }

  return resolvedSize.value === 'md' ? ICON_SIZE_MD : ICON_SIZE_SM;
});
</script>

<template>
  <Button
    type="button"
    variant="ghost"
    :size="resolvedSize"
    class="like-btn"
    :class="{ liked, small }"
    :aria-label="liked ? 'Gefällt mir nicht mehr' : 'Gefällt mir'"
    :title="liked ? 'Gefällt mir nicht mehr' : 'Gefällt mir'"
    @click.stop="emit('toggle')"
  >
    <AppIcon
      :icon="liked ? ACTION_ICONS.liked : ACTION_ICONS.unliked"
      :size="iconSize"
      group="actions"
    />
    <span v-if="count > 0" class="social-count">{{ count }}</span>
  </Button>
</template>

<style lang="scss" scoped>
.like-btn {
  color: var(--color-text-muted);
}

.like-btn.liked {
  color: var(--color-like);
}

@include can-hover {
  .like-btn.btn.liked:hover:not(:disabled) {
    background-color: var(--color-like-tint);
  }
}

.social-count {
  font-size: var(--font-size-xs);
  font-weight: 600;
  margin-left: var(--space-2xs);
}
</style>
