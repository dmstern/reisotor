<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink, type RouteLocationRaw } from 'vue-router';
import type { IconDef } from '../../utils/icon';
import AppIcon from '../AppIcon.vue';
import { TILE_SHADOW_ALPHA } from '../../utils/widgetColors';

const props = defineProps<{
  to?: RouteLocationRaw | string;
  color: string;
  icon: IconDef;
  title: string;
}>();

defineEmits<{
  (e: 'click', event: MouseEvent): void;
}>();

const isLink = computed(() => !!props.to);
</script>

<template>
  <component
    :is="isLink ? RouterLink : 'button'"
    :to="to"
    :type="isLink ? undefined : 'button'"
    class="card tile"
    :class="{ 'tile-btn': !isLink }"
    :style="{
      background: `${color}0d`,
      borderColor: color,
      '--tile-shadow': `${color}${TILE_SHADOW_ALPHA}`,
    }"
    @click="$emit('click', $event)"
  >
    <AppIcon
      class="tile-icon"
      :size="18"
      :style="{
        background: `${color}26`,
        borderColor: color,
        '--tile-icon-shadow': `${color}26`,
      }"
      :icon="icon"
      group="navigation"
      :color="color"
    />
    <h3>{{ title }}</h3>
    <slot />
  </component>
</template>

<style lang="scss" scoped>
@use './previewHover' as *;

.tile {
  position: relative;
  text-decoration: none;
  color: inherit;
  box-shadow: 0 2px 6px var(--tile-shadow, var(--shadow-sm));
  transition:
    transform var(--transition-fast),
    box-shadow var(--transition-fast);
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
  min-width: 0;
}

@media (hover: hover) {
  #{$tile-interactive-selector}:hover {
    box-shadow: 0 8px 24px var(--tile-shadow, var(--shadow-md));
  }
}

@media (prefers-reduced-motion: no-preference) {
  @media (hover: hover) {
    #{$tile-interactive-selector}:hover {
      transform: translateY(-2px);

      .tile-icon {
        transform: translateX(-50%) translateY(-3px) scale(1.07);
      }
    }
  }

  #{$tile-interactive-selector}:focus-visible {
    transform: translateY(-2px);

    .tile-icon {
      transform: translateX(-50%) translateY(-3px) scale(1.07);
    }
  }

  #{$tile-interactive-selector}:active {
    transform: translateY(0) scale(0.99);
  }
}

.tile:focus-visible {
  outline: 2px solid var(--color-focus-ring, var(--color-primary));
  outline-offset: 2px;
}

.tile-btn {
  width: 100%;
}

.tile-icon {
  position: absolute;
  top: -22px;
  left: 50%;
  transform: translateX(-50%);
  width: 44px;
  height: 44px;
  border-radius: var(--radius-full);
  corner-shape: round;
  border: var(--border-width) solid var(--color-border);
  box-shadow: 0 2px 6px var(--tile-icon-shadow, var(--shadow-sm));
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: var(--font-size-xl);
  padding: var(--space-sm);
  backdrop-filter: blur(2px);
  @include preview-spring-transform($preview-duration-fast);
}

.tile h3 {
  color: var(--color-primary-dark);
  font-size: var(--font-size-md);
  margin: var(--space-sm) 0 0;
  text-align: center;
  min-width: 0;
  word-break: break-word;
  overflow-wrap: break-word;
}

.tile > :deep([class*='-preview-stage']) {
  margin: auto;
}

.tile > :deep(p) {
  text-align: center;
  font-size: var(--font-size-sm);
  margin: 0;
  min-width: 0;
  word-break: break-word;
  overflow-wrap: break-word;
}
</style>
