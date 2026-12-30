<script setup lang="ts">
import { computed, useId, useSlots } from 'vue';
import type { IconGroup } from '../../stores/iconStyle';
import type { IconDef } from '../../utils/icon';
import AppIcon from '../AppIcon.vue';
import ToggleSwitch from './ToggleSwitch.vue';

// ToggleSwitchCard.vue: Wiederverwendbares Kachel-, Feld- und Zeilen-Primitive für echte
// An/Aus-Schalter (Pendant zu CheckboxCard.vue / RadioCard.vue). Für zwei oder mehr
// gleichwertige, benannte Zustände stattdessen SegmentedToggle.vue verwenden.
const props = withDefaults(
  defineProps<{
    modelValue?: boolean;
    disabled?: boolean;
    modified?: boolean;
    id?: string;
    name?: string;
    ariaLabel?: string;
    ariaDescribedby?: string;
    /** Hauptbeschriftung */
    label?: string;
    /** Optionale Detailbeschreibung oder Hilfstext */
    description?: string;
    /** Optionaler sekundärer Hinweis unterhalb der Beschreibung (z. B. Datenschutzhinweis) */
    note?: string;
    /** Optionales monochromes Icon vor dem Label */
    icon?: IconDef;
    /** Icon-Gruppe für AppIcon (Standard: 'actions') */
    iconGroup?: IconGroup;
    /**
     * Darstellungsvariante:
     * - 'field': Eingebettete Formularfeld-Box im Input-Look (46px Höhe) für <FormField>
     * - 'card': Taktile Kachel mit Hintergrund, Rand und Hover-Feedback
     * - 'row': Flache Zeile ohne Hintergrund für kompakte Dialoge oder dichte Listen
     */
    variant?: 'field' | 'card' | 'row';
    /** Größe des inneren ToggleSwitch */
    size?: 'sm' | 'md' | 'lg';
    /** Semantische Akzentfarbe des Schalters im aktiven Zustand */
    tone?: 'primary' | 'warning' | 'success';
    /** Entfernt den äußeren vertikalen Abstand (z. B. in Flex-Gap-Formularen) */
    noMargin?: boolean;
  }>(),
  {
    modelValue: false,
    disabled: false,
    modified: false,
    id: undefined,
    name: undefined,
    ariaLabel: undefined,
    ariaDescribedby: undefined,
    label: '',
    description: '',
    note: '',
    icon: undefined,
    iconGroup: 'actions',
    variant: 'card',
    size: 'md',
    tone: 'primary',
    noMargin: false,
  }
);

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'change', value: boolean): void;
}>();

const slots = useSlots();
const autoId = useId();
const switchId = computed(() => props.id || autoId);
const hasDescription = computed(() => Boolean(props.description || slots.description));
const descriptionId = computed(() => `${switchId.value}-desc`);
const hasNote = computed(() => Boolean(props.note || slots.note));
const noteId = computed(() => `${switchId.value}-note`);

const resolvedAriaDescribedby = computed(() => {
  const parts: string[] = [];

  if (hasDescription.value) {
    parts.push(descriptionId.value);
  }

  if (hasNote.value) {
    parts.push(noteId.value);
  }

  if (props.ariaDescribedby) {
    parts.push(props.ariaDescribedby);
  }

  return parts.length > 0 ? parts.join(' ') : undefined;
});

function onUpdateModel(val: boolean) {
  emit('update:modelValue', val);
}

function onChange(val: boolean) {
  emit('change', val);
}
</script>

<template>
  <!-- eslint-disable-next-line vuejs-accessibility/label-has-for -->
  <label
    :for="switchId"
    class="toggle-switch-card"
    :class="[
      `toggle-switch-card--${variant}`,
      tone !== 'primary' ? `toggle-switch-card--tone-${tone}` : undefined,
      {
        'toggle-switch-card--no-margin': noMargin,
        'is-active': modelValue,
        'is-disabled': disabled,
        'is-modified': modified,
      },
    ]"
  >
    <div class="toggle-switch-card__body">
      <div class="toggle-switch-card__header">
        <AppIcon
          v-if="icon"
          :icon="icon"
          :size="16"
          :group="iconGroup"
          class="toggle-switch-card__icon"
        />
        <span class="toggle-switch-card__label">
          <slot name="label">{{ label }}</slot>
        </span>
        <span
          v-if="modified && variant !== 'field'"
          class="modified-dot"
          title="Geändert"
          aria-label="Geändert"
        />
      </div>
      <p v-if="hasDescription" :id="descriptionId" class="toggle-switch-card__description">
        <slot name="description">{{ description }}</slot>
      </p>
      <p v-if="hasNote" :id="noteId" class="toggle-switch-card__note">
        <slot name="note">{{ note }}</slot>
      </p>
      <slot />
    </div>

    <div v-if="$slots.extra" class="toggle-switch-card__extra">
      <slot name="extra" />
    </div>

    <div class="toggle-switch-card__control">
      <ToggleSwitch
        :id="switchId"
        :name="name"
        :size="size"
        :tone="tone"
        :model-value="modelValue"
        :disabled="disabled"
        :aria-label="ariaLabel || label || undefined"
        :aria-describedby="resolvedAriaDescribedby"
        @update:model-value="onUpdateModel"
        @change="onChange"
      />
    </div>
  </label>
</template>

<style lang="scss" scoped>
.toggle-switch-card {
  position: relative;
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  width: 100%;
  box-sizing: border-box;
  text-align: left;
  cursor: pointer;
  user-select: none;
  transition: var(--transition-control);
}

/* Field-Variante: Eingebettete Formularfeld-Box im Input-Look für <FormField>.
   Bewusst über :has(:focus-visible) statt :focus-within (wie bei Textfeldern),
   damit ein regulärer Mausklick auf den Switch keinen Fokusring stehen lässt. */
.toggle-switch-card--field {
  min-height: var(--input-height, 46px);
  padding: var(--space-xs) var(--space-md);
  margin: 0;
  background: var(--color-input-bg);
  border: 1.5px solid var(--input-border-color);
  @include concentric-child($fallback: var(--control-radius-md), $min: var(--control-radius-sm));
  box-shadow: var(--control-field-rest-shadow, none);

  &:hover:not(.is-disabled):not(:focus-visible):not(:has(:focus-visible)) {
    border-color: color-mix(in srgb, var(--color-primary) 35%, var(--input-border-color));
    box-shadow: var(--shadow-control-inset-hover);
  }

  &:focus-visible,
  &:has(:focus-visible) {
    outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
    outline-offset: var(--focus-ring-offset, 2px);
    box-shadow: var(--focus-ring-halo, 0 0 0 2px var(--color-surface)), var(--shadow-control-inset);
  }

  &.is-modified {
    @include control-modified-outline;
    box-shadow: var(--shadow-control-inset);

    &:hover:not(.is-disabled):not(:focus-visible):not(:has(:focus-visible)) {
      @include control-modified-outline;
      box-shadow: var(--shadow-control-inset-hover);
    }

    &:focus-visible,
    &:has(:focus-visible) {
      border-color: var(--input-border-color);
      outline: var(--focus-ring-width, 3px) solid var(--color-success);
      outline-offset: var(--focus-ring-offset, 2px);
      box-shadow:
        var(--focus-ring-halo, 0 0 0 2px var(--color-surface)), var(--shadow-control-inset);
    }
  }
}

.toggle-switch-card--field .toggle-switch-card__label {
  font-weight: 500;
}

/* Card-Variante: Taktile Einstellungs-Kachel */
.toggle-switch-card--card {
  padding: var(--space-lg);
  margin: var(--space-3) 0;
  background-color: var(--color-surface);
  background-image: var(--gradient-surface-3d);
  box-shadow: var(--shadow-card);
  border: var(--border-width) solid var(--color-border);
  @include concentric-child($fallback: var(--radius-md), $min: var(--radius-sm), $squircle: true);
}

.toggle-switch-card--card:hover:not(.is-disabled),
.toggle-switch-card--card:has(:focus-visible):not(.is-disabled) {
  background-color: color-mix(in srgb, white 2.5%, var(--color-surface));
  border-color: var(--color-primary-dark);
  box-shadow: var(--shadow-card-hover);
  translate: 0 -1px;
}

.toggle-switch-card--card:active:not(.is-disabled) {
  background-color: color-mix(in srgb, black 2%, var(--color-surface));
  box-shadow: var(--shadow-card-active);
  transform: translateY(1px) scale(0.99);
  translate: 0 0;
}

.toggle-switch-card--card.is-active {
  background-color: color-mix(in srgb, var(--color-primary-tint) 45%, var(--color-surface));
  border-color: color-mix(in srgb, var(--color-primary) 55%, var(--color-border));
}

.toggle-switch-card--card.is-active:hover:not(.is-disabled) {
  background-color: color-mix(in srgb, var(--color-primary-tint) 65%, var(--color-surface));
  border-color: var(--color-primary);
}

/* Row-Variante: Flache Zeile ohne Hintergrund für kompakte Dialoge oder dichte Listen */
.toggle-switch-card--row {
  padding: var(--space-2) 0;
  margin: var(--space-2) 0;
  background: transparent;
  border: none;
  border-radius: var(--radius-sm);
}

.toggle-switch-card--row:hover:not(.is-disabled) .toggle-switch-card__label {
  color: var(--color-primary);
}

.toggle-switch-card--tone-warning.is-active .toggle-switch-card__icon {
  color: var(--color-warning-dark);
}

.toggle-switch-card--row.toggle-switch-card--tone-warning:hover:not(.is-disabled)
  .toggle-switch-card__label {
  color: var(--color-warning-dark);
}

.toggle-switch-card--tone-success.is-active .toggle-switch-card__icon {
  color: var(--color-success-dark, var(--color-success));
}

.toggle-switch-card--row.toggle-switch-card--tone-success:hover:not(.is-disabled)
  .toggle-switch-card__label {
  color: var(--color-success-dark, var(--color-success));
}

.toggle-switch-card:first-child {
  margin-top: 0;
}

.toggle-switch-card:last-child {
  margin-bottom: 0;
}

.toggle-switch-card--no-margin {
  margin: 0;
}

.toggle-switch-card__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-2xs);
}

.toggle-switch-card__header {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.toggle-switch-card__icon {
  flex-shrink: 0;
  color: var(--color-text);
  transition: color 0.15s ease;
}

.toggle-switch-card__label {
  font-size: var(--font-size-sm);
  font-weight: 600;
  line-height: var(--line-height-snug);
  color: var(--color-text);
  transition: color 0.15s ease;
}

.toggle-switch-card__description,
.toggle-switch-card__note {
  margin: var(--space-2xs) 0 0;
  font-size: var(--font-size-xs);
  font-weight: normal;
  line-height: var(--line-height-snug);
  color: var(--color-text-muted);
}

.toggle-switch-card__extra {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  margin-left: auto;
}

.toggle-switch-card__control {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.toggle-switch-card__control :deep(.toggle-switch:focus-visible) {
  outline: none;
  box-shadow: none;
}

.toggle-switch-card--card:focus-visible,
.toggle-switch-card--card:has(:focus-visible),
.toggle-switch-card--row:focus-visible,
.toggle-switch-card--row:has(:focus-visible) {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
  outline-offset: var(--focus-ring-offset, 2px);
  box-shadow: var(--focus-ring-halo);
}

.toggle-switch-card--card.is-modified,
.toggle-switch-card--row.is-modified {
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

.toggle-switch-card--card.is-modified .toggle-switch-card__label,
.toggle-switch-card--row.is-modified .toggle-switch-card__label {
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

.toggle-switch-card.is-disabled {
  opacity: 0.5;
  cursor: not-allowed;
  pointer-events: none;
}

.toggle-switch-card.is-disabled :deep(.toggle-switch) {
  opacity: 1;
}

@media (prefers-reduced-motion: reduce) {
  .toggle-switch-card,
  .toggle-switch-card__icon,
  .toggle-switch-card__label {
    transition: none !important;
    transform: none !important;
    translate: none !important;
  }
}
</style>
