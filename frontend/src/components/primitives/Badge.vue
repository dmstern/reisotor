<script setup lang="ts">
import { computed } from 'vue';
import AppIcon from '../AppIcon.vue';
import { ACTION_ICONS } from '../../utils/actionIcons';

const props = withDefaults(
  defineProps<{
    variant?:
      | 'default'
      | 'primary'
      | 'success'
      | 'danger'
      | 'accent'
      | 'warning'
      | 'accent-secondary'
      | 'custom';
    size?: 'sm' | 'md';
    as?: string;
    interactive?: boolean;
    /** Wenn true, wird ein Schließen-/Entfernen-Button gerendert */
    closable?: boolean;
    /** Zugänglichkeits-Label für den Schließen-Button */
    closeAriaLabel?: string;
    /** Titel / Tooltip für den Schließen-Button */
    closeTitle?: string;
    /** Zusätzliche CSS-Klassen für den Schließen-Button (z. B. für bestehende Selektoren) */
    closeButtonClass?: string;
    /** Transluzenter Hintergrund (mischt gegen transparent statt --color-surface), passend für farbige/glasige Flächen */
    translucent?: boolean;
    /** Optionaler führender Zähler / Positions-Indikator (z. B. Stationsnummer) */
    count?: number | string;
  }>(),
  {
    variant: 'default',
    size: 'sm',
    as: 'span',
    interactive: false,
    closable: false,
    closeAriaLabel: 'Entfernen',
    closeTitle: 'Entfernen',
    closeButtonClass: '',
    translucent: false,
    count: undefined,
  }
);

const emit = defineEmits<{
  (e: 'close', event: MouseEvent): void;
}>();

const hasCount = computed(
  () => props.count !== undefined && props.count !== null && props.count !== ''
);
</script>

<template>
  <component
    :is="as"
    class="badge"
    :class="[
      `badge--${variant}`,
      `badge--size-${size}`,
      {
        'badge--interactive': interactive || as === 'button',
        'badge--closable': closable,
        'badge--has-count': hasCount,
        'badge--translucent': translucent,
      },
    ]"
    :type="as === 'button' ? 'button' : undefined"
  >
    <span v-if="hasCount" class="badge__count" aria-hidden="true">
      {{ count }}
    </span>
    <slot />
    <button
      v-if="closable"
      type="button"
      class="badge__close-btn"
      :class="closeButtonClass"
      :aria-label="closeAriaLabel"
      :title="closeTitle"
      @click.stop="emit('close', $event)"
    >
      <AppIcon :icon="ACTION_ICONS.close" :size="size === 'md' ? 13 : 11" group="actions" />
    </button>
  </component>
</template>

<style lang="scss" scoped>
.badge {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  font-family: inherit;
  font-weight: 600;
  border-radius: var(--radius-pill);
  line-height: var(--line-height-tight);
  white-space: nowrap;
  background: var(--color-hover);
  color: var(--color-text-muted);
  border: 1px solid var(--color-border-strong);
  margin: 0;
  max-width: 100%;
  box-sizing: border-box;
}

.badge--size-sm {
  padding: var(--space-2xs) var(--space-sm);
  font-size: var(--font-size-xs);
}

.badge--size-md {
  padding: var(--space-xs) 10px;
  font-size: var(--font-size-sm);
}

.badge--has-count.badge--size-sm {
  padding-left: var(--space-2xs);
}

.badge--has-count.badge--size-md {
  padding-left: var(--space-xs);
}

.badge--closable.badge--size-sm {
  padding-right: var(--space-2xs);
}

.badge--closable.badge--size-md {
  padding-right: var(--space-xs);
}

.badge--primary {
  background: var(--color-primary-tint);
  color: var(--color-primary-dark);
  border-color: transparent;
}

.badge--success {
  background: var(--color-success-tint);
  color: var(--color-success-dark, var(--color-success));
  border-color: transparent;
}

.badge--danger {
  background: var(--color-danger-tint);
  color: var(--color-danger-dark, var(--color-danger));
  border-color: transparent;
}

.badge--accent {
  background: var(--color-highlight);
  color: var(--color-accent-dark, var(--color-accent));
  border-color: var(--color-highlight-border);
}

.badge--warning {
  background: var(--color-warning-tint);
  color: var(--color-warning-dark);
  border-color: transparent;
}

.badge--accent-secondary {
  background: var(--color-accent-secondary-bg);
  color: var(--color-accent-secondary);
  border-color: transparent;
}

.badge--custom {
  background: var(--badge-bg, var(--color-hover));
  color: var(--badge-color, var(--color-text));
  border-color: var(--badge-border, transparent);
}

.badge--default.badge--translucent {
  background: var(--color-control-hover-bg);
  border-color: color-mix(in srgb, var(--color-border-strong) 50%, transparent);
}

.badge--primary.badge--translucent {
  background: var(--color-control-active-tint);
  border-color: color-mix(in srgb, var(--color-primary) 24%, transparent);
}

.badge--success.badge--translucent {
  background: color-mix(in srgb, var(--color-success) 14%, transparent);
  border-color: color-mix(in srgb, var(--color-success) 24%, transparent);
}

.badge--danger.badge--translucent {
  background: color-mix(in srgb, var(--color-danger) 14%, transparent);
  border-color: color-mix(in srgb, var(--color-danger) 24%, transparent);
}

.badge--warning.badge--translucent {
  background: color-mix(in srgb, var(--color-warning) 16%, transparent);
  border-color: color-mix(in srgb, var(--color-warning) 26%, transparent);
}

.badge--accent.badge--translucent {
  background: color-mix(in srgb, var(--color-accent) 14%, transparent);
  border-color: color-mix(in srgb, var(--color-accent) 26%, transparent);
}

.badge--accent-secondary.badge--translucent {
  background: color-mix(in srgb, var(--color-accent-secondary) 14%, transparent);
  border-color: color-mix(in srgb, var(--color-accent-secondary) 24%, transparent);
}

.badge--interactive {
  cursor: pointer;
  text-align: left;
  user-select: none;
  transition:
    transform var(--transition-fast),
    box-shadow var(--transition-fast),
    background-color var(--transition-fast),
    color var(--transition-fast),
    border-color var(--transition-fast);
}

.badge--interactive:hover {
  transform: translateY(-1px);
  box-shadow: var(--shadow-sm);
}

.badge--interactive:active {
  transform: translateY(0);
}

.badge--interactive:focus-visible,
.badge:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-primary));
  outline-offset: var(--focus-ring-offset, 2px);
  box-shadow: var(--focus-ring-halo, 0 0 0 2px var(--color-surface));
}

.badge__close-btn {
  @include touch-target($expand: true);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  border: none;
  border-radius: var(--radius-pill);
  color: inherit;
  cursor: pointer;
  padding: 0;
  line-height: var(--line-height-none);
  opacity: 0.8;
  margin-left: var(--space-2xs);
  flex-shrink: 0;
  transition:
    background-color var(--transition-fast),
    opacity var(--transition-fast),
    transform var(--transition-fast);

  &:hover {
    opacity: 1;
    background-color: color-mix(in srgb, currentColor 16%, transparent);
  }

  &:active {
    opacity: 1;
    transform: scale(0.92);
    background-color: color-mix(in srgb, currentColor 24%, transparent);
  }

  &:focus-visible {
    outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-primary));
    outline-offset: 1px;
    box-shadow: var(--focus-ring-halo, 0 0 0 2px var(--color-surface));
  }
}

.badge--size-sm .badge__close-btn {
  width: 18px;
  height: 18px;
  min-width: 18px;
  min-height: 18px;
}

.badge--size-md .badge__close-btn {
  width: 22px;
  height: 22px;
  min-width: 22px;
  min-height: 22px;
}

.badge__count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 1.15rem;
  height: 1.15rem;
  padding: 0 var(--space-2xs);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, currentColor 14%, transparent);
  color: inherit;
  font-size: 0.75em;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  flex-shrink: 0;
  transition:
    background-color var(--transition-fast),
    color var(--transition-fast);
}

.badge--primary .badge__count {
  background: var(--color-primary);
  color: var(--color-primary-contrast, white);
}

@media (prefers-reduced-motion: reduce) {
  .badge--interactive,
  .badge__close-btn,
  .badge__count {
    transition: none;
    transform: none;
  }
}
</style>
