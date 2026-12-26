<script setup lang="ts">
// Taktiler, eindrückbarer Toggle-Button (Pille) für Mehrfachauswahl-Filter und Options-Chips
// (analog zur 3D-Beleuchtung von SegmentedToggle und _controls.scss).
// Ungedrückt: leicht erhaben mit weichem Rahmen (--color-border-strong).
// Gedrückt: physisch eingedrückt mit Inset-Shadow (--shadow-control-choice) und Akzent-Tint.
const props = withDefaults(
  defineProps<{
    id?: string;
    modelValue?: boolean;
    size?: 'sm' | 'md';
    disabled?: boolean;
    ariaLabel?: string;
    title?: string;
  }>(),
  {
    id: undefined,
    modelValue: false,
    size: 'md',
    disabled: false,
    ariaLabel: undefined,
    title: undefined,
  }
);

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'click', event: MouseEvent): void;
}>();

function onClick(event: MouseEvent) {
  if (props.disabled) {
    return;
  }

  emit('update:modelValue', !props.modelValue);
  emit('click', event);
}
</script>

<template>
  <button
    :id="id"
    type="button"
    class="toggle-pill"
    :class="[
      `toggle-pill--${size}`,
      {
        'is-active': modelValue,
        'is-disabled': disabled,
      },
    ]"
    :disabled="disabled"
    :aria-pressed="modelValue"
    :aria-label="ariaLabel"
    :title="title"
    @click="onClick"
  >
    <span class="toggle-pill__label">
      <slot />
    </span>
  </button>
</template>

<style lang="scss" scoped>
.toggle-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-1);
  border-radius: var(--radius-pill);
  corner-shape: round;
  border: var(--border-width, 1px) solid var(--color-border-strong);
  background-color: var(--color-surface);
  background-image: var(--gradient-control-3d);
  background-origin: border-box;
  box-shadow: var(--shadow-control);
  color: var(--color-text);
  font-family: inherit;
  font-weight: 500;
  line-height: var(--line-height-none);
  white-space: nowrap;
  cursor: pointer;
  user-select: none;
  box-sizing: border-box;
  transition: var(--transition-control);

  &--md {
    min-height: 36px;
    padding: var(--space-1-5) var(--space-md);
    font-size: var(--font-size-sm);
  }

  &--sm {
    min-height: 30px;
    padding: var(--space-1) var(--space-sm);
    font-size: var(--font-size-xs);
  }

  &__label {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    line-height: var(--line-height-none);
  }

  @include can-hover {
    &:hover:not(:disabled):not(.is-active) {
      translate: 0 -1px;
      border-color: color-mix(in srgb, var(--color-primary) 45%, var(--color-border-strong));
      box-shadow: var(--shadow-control-hover);
    }

    &:hover:not(:disabled).is-active {
      background-color: color-mix(in srgb, var(--color-primary) 16%, var(--color-surface));
      border-color: var(--color-primary);
    }
  }

  &:active:not(:disabled) {
    transform: translateY(1px) scale(0.985);
    translate: 0 0;
    box-shadow: var(--shadow-control-active);
  }

  &:focus-visible {
    outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
    outline-offset: var(--focus-ring-offset, 2px);
    box-shadow: var(--focus-ring-halo, 0 0 0 2px var(--color-surface)), var(--shadow-control);
  }

  &.is-active {
    background-color: var(--color-primary-tint);
    background-image: none;
    border-color: color-mix(in srgb, var(--color-primary) 65%, var(--color-border-strong));
    color: var(--color-primary-dark);
    font-weight: 600;
    box-shadow: var(--shadow-control-choice);
    translate: 0 0;

    &:focus-visible {
      box-shadow:
        var(--focus-ring-halo, 0 0 0 2px var(--color-surface)), var(--shadow-control-choice);
    }
  }

  &:disabled,
  &.is-disabled {
    opacity: 0.5;
    cursor: not-allowed;
    box-shadow: none;
  }

  @media (prefers-reduced-motion: reduce) {
    transition:
      background-color 0.15s ease,
      border-color 0.15s ease,
      color 0.15s ease,
      box-shadow 0.15s ease,
      opacity 0.15s ease !important;

    &:hover:not(:disabled),
    &:active:not(:disabled) {
      translate: none !important;
      transform: none !important;
    }
  }
}
</style>
