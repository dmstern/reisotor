<script setup lang="ts">
import { computed, useId, useSlots } from 'vue';
import type { IconGroup } from '../../stores/iconStyle';
import type { IconDef } from '../../utils/icon';
import AppIcon from '../AppIcon.vue';
import SegmentedToggle, { type SegmentedToggleOption } from '../SegmentedToggle.vue';

// SegmentedToggleCard.vue: Ruhige Container-Card- und Zeilen-Primitive für SegmentedToggle
// (Pendant zu CheckboxCard.vue / RadioCard.vue / ToggleSwitchCard.vue). Bewusst ohne
// Ganzflächen-Klick oder Hover-Lift, damit das Verhalten bei 2 oder 3+ Optionen einheitlich
// bleibt und versehentliche Umschaltungen neben z. B. einem InfoPopover vermieden werden.
const props = withDefaults(
  defineProps<{
    modelValue: string;
    options: SegmentedToggleOption[];
    disabled?: boolean;
    modified?: boolean;
    id?: string;
    ariaLabel?: string;
    ariaDescribedby?: string;
    /** Hauptbeschriftung */
    label?: string;
    /** Optionale Detailbeschreibung oder Hilfstext */
    description?: string;
    /** Optionales Icon vor dem Label */
    icon?: IconDef;
    /** Icon-Gruppe für AppIcon (Standard: 'actions') */
    iconGroup?: IconGroup;
    /**
     * Darstellungsvariante:
     * - 'card': Ruhige Container-Kachel mit Hintergrund, Rand und Squircle-Rundung
     * - 'row': Flache Zeile ohne Hintergrund für kompakte Dialoge oder dichte Listen
     */
    variant?: 'card' | 'row';
    /** Größe des inneren SegmentedToggle */
    size?: 'md' | 'sm';
    /** Passt die Breite der Segmente dynamisch an deren Label an */
    autoWidth?: boolean;
  }>(),
  {
    disabled: false,
    modified: false,
    id: undefined,
    ariaLabel: undefined,
    ariaDescribedby: undefined,
    label: '',
    description: '',
    icon: undefined,
    iconGroup: 'actions',
    variant: 'card',
    size: 'md',
    autoWidth: false,
  }
);

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
  (e: 'change', value: string): void;
}>();

const slots = useSlots();
const autoId = useId();
const toggleId = computed(() => props.id || autoId);
const labelId = computed(() => `${toggleId.value}-label`);
const descriptionId = computed(() => `${toggleId.value}-desc`);

const hasLabel = computed(() => Boolean(props.label || slots.label));
const hasHeader = computed(() => Boolean(hasLabel.value || props.icon || slots['label-extra']));
const hasDescription = computed(() => Boolean(props.description || slots.description));

const resolvedAriaLabel = computed(() => props.ariaLabel || undefined);
const resolvedAriaLabelledby = computed(() =>
  !props.ariaLabel && hasLabel.value ? labelId.value : undefined
);

const resolvedAriaDescribedby = computed(() => {
  const parts: string[] = [];

  if (props.ariaDescribedby) {
    parts.push(props.ariaDescribedby);
  }

  if (hasDescription.value) {
    parts.push(descriptionId.value);
  }

  return parts.length > 0 ? parts.join(' ') : undefined;
});

function onUpdateModel(val: string) {
  emit('update:modelValue', val);
  emit('change', val);
}
</script>

<template>
  <div
    class="segmented-toggle-card"
    :class="[
      `segmented-toggle-card--${variant}`,
      {
        'is-disabled': disabled,
        'is-modified': modified,
      },
    ]"
  >
    <div class="segmented-toggle-card__row">
      <div class="segmented-toggle-card__body">
        <div v-if="hasHeader" class="segmented-toggle-card__header">
          <span :id="labelId" class="segmented-toggle-card__label">
            <AppIcon
              v-if="icon"
              :icon="icon"
              :size="16"
              :group="iconGroup"
              class="segmented-toggle-card__icon"
            />
            <span class="segmented-toggle-card__label-text">
              <slot name="label">{{ label }}</slot>
            </span>
            <span v-if="modified" class="modified-dot" title="Geändert" aria-label="Geändert" />
          </span>
          <slot name="label-extra" />
        </div>
        <p v-if="hasDescription" :id="descriptionId" class="segmented-toggle-card__description">
          <slot name="description">{{ description }}</slot>
        </p>
      </div>

      <div class="segmented-toggle-card__control">
        <SegmentedToggle
          :id="toggleId"
          role="group"
          :aria-label="resolvedAriaLabel"
          :aria-labelledby="resolvedAriaLabelledby"
          :aria-describedby="resolvedAriaDescribedby"
          :model-value="modelValue"
          :options="options"
          :disabled="disabled"
          :modified="variant === 'row' ? modified : false"
          :size="size"
          :auto-width="autoWidth"
          @update:model-value="onUpdateModel"
        />
      </div>
    </div>

    <div v-if="$slots.default" class="segmented-toggle-card__footer">
      <slot />
    </div>
  </div>
</template>

<style lang="scss" scoped>
.segmented-toggle-card {
  container-type: inline-size;
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  box-sizing: border-box;
  text-align: left;
  margin: 0;
}

/* Card-Variante: Ruhige Container-Kachel passend zu ToggleSwitchCard */
.segmented-toggle-card--card {
  padding: var(--space-lg);
  background-color: var(--color-surface);
  background-image: var(--gradient-surface-3d);
  box-shadow: var(--shadow-card);
  border: var(--border-width) solid var(--color-border);
  @include concentric-child($fallback: var(--radius-md), $min: var(--radius-sm), $squircle: true);
}

/* Row-Variante: Flache Zeile ohne Hintergrund für kompakte Dialoge oder dichte Listen */
.segmented-toggle-card--row {
  padding: var(--space-2) 0;
  background: transparent;
  border: none;
  border-radius: var(--radius-sm);
}

.segmented-toggle-card__row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--space-sm) var(--space-lg);
}

.segmented-toggle-card__body {
  display: flex;
  flex-direction: column;
  gap: var(--space-2xs);
  min-width: 0;
}

.segmented-toggle-card__header {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  min-width: 0;
}

.segmented-toggle-card__label {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  font-size: var(--font-size-sm);
  font-weight: 600;
  line-height: var(--line-height-snug);
  color: var(--color-text);
}

.segmented-toggle-card__icon {
  flex-shrink: 0;
  color: var(--color-text);
}

.segmented-toggle-card__description {
  margin: var(--space-2xs) 0 0;
  font-size: var(--font-size-xs);
  font-weight: normal;
  line-height: var(--line-height-snug);
  color: var(--color-text-muted);
}

.segmented-toggle-card__control {
  flex-shrink: 0;
}

.segmented-toggle-card__footer {
  margin-top: var(--space-sm);
}

.segmented-toggle-card__footer:empty {
  display: none;
}

@include container-down('mobile') {
  .segmented-toggle-card__row {
    grid-template-columns: minmax(0, 1fr);
    align-items: stretch;
  }

  .segmented-toggle-card__control {
    width: 100%;
  }
}

.segmented-toggle-card--card.is-modified {
  @include control-modified-outline;
}

.segmented-toggle-card.is-modified .segmented-toggle-card__label {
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

.segmented-toggle-card.is-disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.segmented-toggle-card.is-disabled :deep(.segmented-toggle.is-disabled) {
  opacity: 1;
}
</style>
