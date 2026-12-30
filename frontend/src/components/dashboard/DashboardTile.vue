<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink, type RouteLocationRaw } from 'vue-router';
import type { IconDef } from '../../utils/icon';
import { ACTION_ICONS } from '../../utils/actionIcons';
import AppIcon from '../AppIcon.vue';
import IconButton from '../primitives/IconButton.vue';
import { TILE_SHADOW_ALPHA } from '../../utils/widgetColors';

const props = withDefaults(
  defineProps<{
    to?: RouteLocationRaw | string;
    color: string;
    icon: IconDef;
    title: string;
    tileKey?: string;
    customizing?: boolean;
    dragging?: boolean;
    dropping?: boolean;
    shifting?: boolean;
    justMoved?: boolean;
    dragTransform?: string;
  }>(),
  {
    to: undefined,
    tileKey: undefined,
    customizing: false,
    dragging: false,
    dropping: false,
    shifting: false,
    justMoved: false,
    dragTransform: undefined,
  }
);

const emit = defineEmits<{
  (e: 'click', event: MouseEvent): void;
  (e: 'hide'): void;
  (e: 'tile-pointerdown', event: PointerEvent): void;
  (e: 'tile-keydown', event: KeyboardEvent): void;
}>();

const isLink = computed(() => !props.customizing && !!props.to);

const componentTag = computed(() => {
  if (props.customizing) {
    return 'div';
  }

  return isLink.value ? RouterLink : 'button';
});

const tileStyle = computed(() => ({
  background: `${props.color}0d`,
  borderColor: props.color,
  '--tile-shadow': `${props.color}${TILE_SHADOW_ALPHA}`,
  ...(props.dragTransform ? { transform: props.dragTransform } : {}),
}));

function onTileClick(event: MouseEvent) {
  if (props.customizing) {
    event.preventDefault();
    return;
  }

  emit('click', event);
}
</script>

<template>
  <component
    :is="componentTag"
    :to="isLink ? to : undefined"
    :type="!customizing && !isLink ? 'button' : undefined"
    :role="customizing ? 'group' : undefined"
    :tabindex="customizing ? 0 : undefined"
    :aria-roledescription="customizing ? 'Verschiebbare Kachel' : undefined"
    :aria-label="
      customizing
        ? `${title} – zum Verschieben ziehen oder Pfeiltasten nutzen, Entf zum Ausblenden`
        : undefined
    "
    :data-dashboard-tile-key="tileKey"
    class="card tile"
    :class="{
      'tile-btn': !customizing && !isLink,
      'is-customizing': customizing,
      'is-dragging': dragging,
      'is-dropping': dropping,
      'is-shifting': shifting,
      'is-just-moved': justMoved,
    }"
    :style="tileStyle"
    @click="onTileClick"
    @pointerdown="emit('tile-pointerdown', $event)"
    @keydown="emit('tile-keydown', $event)"
    @contextmenu="customizing ? $event.preventDefault() : undefined"
  >
    <div v-if="customizing" class="tile-hide-anchor">
      <IconButton
        variant="danger"
        shape="circle"
        size="xs"
        :icon="ACTION_ICONS.minus"
        class="tile-hide-btn"
        :title="`${title} ausblenden`"
        :aria-label="`${title} ausblenden`"
        @pointerdown.stop
        @click.stop="emit('hide')"
      />
    </div>
    <span v-if="customizing" class="tile-drag-handle" aria-hidden="true">
      <AppIcon :icon="ACTION_ICONS.dragHandle" :size="14" group="actions" />
    </span>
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
    <div v-if="customizing" class="tile-customize-content">
      <slot />
    </div>
    <slot v-else />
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
    box-shadow var(--transition-fast),
    border-color var(--transition-fast),
    opacity var(--transition-fast);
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

.tile.is-customizing {
  cursor: grab;
  user-select: none;
  -webkit-user-select: none;
  touch-action: pan-y;
  border-style: dashed;
  animation: dashboard-tile-jiggle 0.34s ease-in-out infinite alternate;
  transform-origin: center center;
}

.tile.is-customizing:nth-child(2n) {
  animation-delay: -0.14s;
  animation-duration: 0.38s;
}

.tile.is-customizing:nth-child(3n) {
  animation-delay: -0.22s;
  animation-duration: 0.31s;
}

.tile.is-dragging {
  z-index: calc(var(--z-card-elevated) + 3);
  opacity: 0.96;
  box-shadow:
    var(--shadow-lg),
    0 12px 28px -6px var(--tile-shadow, transparent);
  cursor: grabbing;
  pointer-events: none;
  rotate: 0deg;
  animation: none;
  transition:
    box-shadow 0.2s var(--ease-out-expo),
    opacity 0.2s ease;
}

.tile.is-dropping {
  z-index: calc(var(--z-card-elevated) + 3);
  pointer-events: none;
  rotate: 0deg;
  animation: none;
  transition:
    transform 0.3s cubic-bezier(0.22, 1, 0.36, 1),
    box-shadow 0.3s cubic-bezier(0.22, 1, 0.36, 1),
    opacity 0.22s ease;
}

.tile.is-shifting {
  z-index: var(--z-card);
  transition:
    transform 0.32s cubic-bezier(0.22, 1, 0.36, 1),
    box-shadow var(--transition-fast),
    border-color var(--transition-fast),
    opacity var(--transition-fast);
}

.tile.is-just-moved {
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-primary) 40%, transparent);
}

.tile-hide-anchor {
  position: absolute;
  top: calc(-1 * var(--space-md));
  right: calc(-1 * var(--space-md));
  z-index: var(--z-card-elevated);
  border-radius: var(--radius-pill);
  box-shadow: 0 0 0 2px var(--color-surface);
}

.tile-drag-handle {
  position: absolute;
  top: var(--space-sm);
  left: var(--space-sm);
  @include touch-target(44px, $position: null);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: var(--radius-pill);
  color: var(--color-text-muted);
  background: color-mix(in srgb, var(--color-surface) 80%, transparent);
  touch-action: none;
  cursor: grab;
  z-index: 2;
}

.tile-customize-content {
  display: contents;
  pointer-events: none;
}

.tile-icon {
  position: absolute;
  top: -22px;
  left: 50%;
  transform: translateX(-50%);
  width: 44px;
  height: 44px;
  border-radius: var(--radius-pill);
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

.tile > :deep([class*='-preview-stage']),
.tile-customize-content > :deep([class*='-preview-stage']) {
  margin: auto;
}

.tile-customize-content > :deep([class*='-preview-stage']) {
  pointer-events: none;
}

.tile > :deep(p),
.tile-customize-content > :deep(p) {
  text-align: center;
  font-size: var(--font-size-sm);
  margin: 0;
  min-width: 0;
  word-break: break-word;
  overflow-wrap: break-word;
}

@keyframes dashboard-tile-jiggle {
  from {
    rotate: -0.85deg;
  }
  to {
    rotate: 0.85deg;
  }
}

@media (prefers-reduced-motion: reduce) {
  .tile.is-customizing {
    animation: none;
    border-width: 2px;
    border-style: dashed;
  }

  .tile,
  .tile-icon,
  .tile.is-shifting,
  .tile.is-dropping {
    transition: none;
  }
}
</style>
