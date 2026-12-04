<script setup lang="ts">
import { computed, useId } from 'vue';
import type { IconDef } from '../../utils/icon';
import AppIcon from '../AppIcon.vue';
import Checkbox from './Checkbox.vue';

// CheckboxCard.vue: Modernes, zugängliches Kachel- und Zeilen-Primitive für Einstellungen,
// Optionen und Formular-Toggles (Reise-Optionen, Benachrichtigungen, Anzeige-Optionen etc.).
// Verhindert Layout-Clips, sorgt für konsistente Abstände nach oben und unten und bietet
// eine großzügige, taktile Klickfläche.
const props = withDefaults(
  defineProps<{
    modelValue?: unknown;
    checked?: unknown;
    value?: unknown;
    trueValue?: boolean | string | number;
    falseValue?: boolean | string | number;
    disabled?: boolean;
    modified?: boolean;
    id?: string;
    name?: string;
    ariaLabel?: string;
    /** Hauptbeschriftung */
    label?: string;
    /** Optionale Detailbeschreibung oder Hilfstext */
    description?: string;
    /** Optionales Icon vor dem Label */
    icon?: IconDef;
    /**
     * Darstellungsvariante:
     * - 'card': Moderne, taktile Kachel mit weichem Hintergrund, Rand und Hover-Feedback
     * - 'row': Flache Zeile ohne Hintergrund für kompakte Dialoge oder dichte Listen
     * - 'muted': Dezente hinterlegte Fläche mit taktilem 3D-Feedback
     * - 'popover': Taktile Kachel optimiert für dichte Dialoge, Modals und Popover-Menüs
     */
    variant?: 'card' | 'row' | 'muted' | 'popover';
  }>(),
  {
    trueValue: true,
    falseValue: false,
    disabled: false,
    modified: false,
    label: '',
    description: '',
    icon: undefined,
    variant: 'card',
  }
);

const emit = defineEmits<{
  (e: 'update:modelValue', value: unknown): void;
  (e: 'change', event: Event): void;
}>();

const autoId = useId();
const inputId = computed(() => props.id || autoId);

const isChecked = computed(() => {
  if (props.checked !== undefined) {
    return Boolean(props.checked);
  }

  if (Array.isArray(props.modelValue)) {
    return props.modelValue.includes(props.value);
  }

  return props.modelValue === props.trueValue;
});

function onUpdateModel(val: unknown) {
  emit('update:modelValue', val);
}

function onChange(event: Event) {
  emit('change', event);
}
</script>

<template>
  <label
    :for="inputId"
    class="checkbox-card"
    :class="[
      `checkbox-card--${variant}`,
      {
        'is-checked': isChecked,
        'is-disabled': disabled,
        'is-modified': modified,
      },
    ]"
  >
    <div class="checkbox-card__control">
      <Checkbox
        :id="inputId"
        :name="name"
        :model-value="modelValue"
        :checked="checked"
        :value="value"
        :true-value="trueValue"
        :false-value="falseValue"
        :disabled="disabled"
        :aria-label="ariaLabel || label"
        @update:model-value="onUpdateModel"
        @change="onChange"
      />
    </div>
    <div class="checkbox-card__body">
      <div class="checkbox-card__header">
        <AppIcon v-if="icon" :icon="icon" :size="16" group="actions" class="checkbox-card__icon" />
        <span class="checkbox-card__label">
          <slot name="label">{{ label }}</slot>
        </span>
        <span v-if="modified" class="modified-dot" title="Geändert" aria-label="Geändert" />
      </div>
      <p v-if="description || $slots.description" class="checkbox-card__description">
        <slot name="description">{{ description }}</slot>
      </p>
      <slot />
    </div>
    <div v-if="$slots.extra" class="checkbox-card__extra">
      <slot name="extra" />
    </div>
  </label>
</template>

<style lang="scss" scoped>
.checkbox-card {
  position: relative;
  display: flex;
  flex-direction: row;
  align-items: flex-start;
  gap: var(--space-3);
  text-align: left;
  cursor: pointer;
  user-select: none;
  box-sizing: border-box;
  width: 100%;
  transition:
    background 0.18s cubic-bezier(0.16, 1, 0.3, 1),
    border-color 0.18s ease,
    box-shadow 0.18s cubic-bezier(0.16, 1, 0.3, 1),
    transform 0.18s cubic-bezier(0.16, 1, 0.3, 1),
    translate 0.18s cubic-bezier(0.16, 1, 0.3, 1);
}

/* Card-Variante: Die moderne Einstellungs-Kachel */
.checkbox-card--card {
  padding: var(--space-lg);
  margin: var(--space-3) 0;
  background-color: var(--color-surface);
  background-image: var(--gradient-surface-3d);
  box-shadow: var(--shadow-card);
  border: var(--border-width) solid var(--color-border);
  @include concentric-child($fallback: var(--radius-md), $min: var(--radius-sm), $squircle: true);
}

.checkbox-card--card:hover:not(.is-disabled),
.checkbox-card--card:focus-within:not(.is-disabled) {
  background-color: color-mix(in srgb, white 2.5%, var(--color-surface));
  border-color: var(--color-primary-dark);
  box-shadow: var(--shadow-card-hover);
  translate: 0 -1px;
}

.checkbox-card--card:active:not(.is-disabled) {
  background-color: color-mix(in srgb, black 2%, var(--color-surface));
  box-shadow: var(--shadow-card-active);
  transform: translateY(1px) scale(0.99);
  translate: 0 0;
}

.checkbox-card--card.is-checked {
  background-color: color-mix(in srgb, var(--color-primary-tint) 45%, var(--color-surface));
  border-color: color-mix(in srgb, var(--color-primary) 55%, var(--color-border));
}

.checkbox-card--card.is-checked:hover:not(.is-disabled) {
  background-color: color-mix(in srgb, var(--color-primary-tint) 65%, var(--color-surface));
  border-color: var(--color-primary);
}

/* Muted- & Popover-Variante: Taktile Kachel für dichte Dialoge, Modals und Popover-Menüs */
.checkbox-card--muted,
.checkbox-card--popover {
  @include control-3d-raised;
  padding: var(--space-3);
  margin: var(--space-2) 0;
  background-color: var(--color-hover);
  border: var(--border-width) solid var(--color-border-strong);
  @include concentric-child($fallback: var(--radius-md), $min: var(--radius-sm), $squircle: true);
}

.checkbox-card--popover {
  @include concentric-child($fallback: var(--radius-sm), $min: var(--radius-sm), $squircle: true);
}

.checkbox-card--muted:hover:not(.is-disabled),
.checkbox-card--popover:hover:not(.is-disabled),
.checkbox-card--muted:focus-within:not(.is-disabled),
.checkbox-card--popover:focus-within:not(.is-disabled) {
  background-color: color-mix(in srgb, var(--color-primary-tint) 20%, var(--color-hover));
  border-color: var(--color-primary);
}

.checkbox-card--muted:active:not(.is-disabled),
.checkbox-card--popover:active:not(.is-disabled) {
  background-color: color-mix(in srgb, black 3%, var(--color-hover));
}

.checkbox-card--muted.is-checked,
.checkbox-card--popover.is-checked {
  background-color: color-mix(in srgb, var(--color-primary-tint) 45%, var(--color-surface));
  border-color: color-mix(in srgb, var(--color-primary) 55%, var(--color-border));
}

.checkbox-card--muted.is-checked:hover:not(.is-disabled),
.checkbox-card--popover.is-checked:hover:not(.is-disabled) {
  background-color: color-mix(in srgb, var(--color-primary-tint) 65%, var(--color-surface));
  border-color: var(--color-primary);
}

/* Row-Variante für kompakte Einbettung in Modals oder dichte Listen */
.checkbox-card--row {
  padding: var(--space-2) 0;
  margin: var(--space-2) 0;
  background: transparent;
  border: none;
}

.checkbox-card--row:hover:not(.is-disabled) .checkbox-card__label {
  color: var(--color-primary);
}

.checkbox-card:first-child {
  margin-top: 0;
}

.checkbox-card:last-child {
  margin-bottom: 0;
}

/* Checkbox-Container: Vertikal feinjustiert mit der Text-Grundlinie */
.checkbox-card__control {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  padding-top: 1px;
}

.checkbox-card__control :deep(.checkbox) {
  width: 24px;
  height: 24px;
  border-width: 2px;
}

.checkbox-card__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-2xs);
}

.checkbox-card__header {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.checkbox-card__icon {
  flex-shrink: 0;
  color: var(--color-primary);
}

.checkbox-card__label {
  font-size: var(--font-size-sm);
  font-weight: 600;
  line-height: var(--line-height-snug);
  color: var(--color-text);
  transition: color 0.15s ease;
}

.checkbox-card__description {
  margin: var(--space-2xs) 0 0;
  font-size: var(--font-size-xs);
  font-weight: normal;
  line-height: var(--line-height-snug);
  color: var(--color-text-muted);
}

.checkbox-card__extra {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  margin-left: auto;
}

/* Focus-Visible über Checkbox hebt die Karte hervor */
.checkbox-card:focus-visible,
.checkbox-card:has(:focus-visible) {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
  outline-offset: var(--focus-ring-offset, 2px);
  box-shadow: var(--focus-ring-halo);
}

.checkbox-card.is-modified {
  @include control-modified-outline;

  &:hover:not(.is-disabled) {
    border-color: transparent;
  }

  &:focus-visible,
  &:has(:focus-visible) {
    border-color: var(--input-border-color);
    outline: var(--focus-ring-width, 3px) solid var(--color-success);
    outline-offset: var(--focus-ring-offset, 2px);
    box-shadow: var(--focus-ring-halo);
  }
}

.checkbox-card.is-modified .checkbox-card__label {
  color: var(--color-success-dark, var(--color-success));
}

.modified-dot {
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: var(--radius-pill);
  background-color: var(--color-success);
  flex-shrink: 0;
}

/* Deaktivierter Zustand */
.checkbox-card.is-disabled {
  opacity: 0.5;
  cursor: not-allowed;
  pointer-events: none;
}

@media (prefers-reduced-motion: reduce) {
  .checkbox-card {
    transition: none !important;
    transform: none !important;
  }
}
</style>
