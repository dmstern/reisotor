<script setup lang="ts">
import { computed, useId } from 'vue';
import { FORM_FIELD_ICONS, type FormFieldIconKey } from '../utils/formFieldIcons';
import { ACTION_ICONS } from '../utils/actionIcons';
import type { IconDef } from '../utils/icon';
import AppIcon from './AppIcon.vue';

// Einheitlicher Feld-Wrapper für Anlege-/Bearbeiten-Formulare: Icon + kleines Label bleiben auch
// dann sichtbar, wenn das Feld schon einen Wert trägt (reine Beschriftung per placeholder
// verschwindet dann, siehe CLAUDE.md-Feedback dazu) – Icon/Label sind rein zusätzlich, das
// Eingabefeld selbst behält wie bisher sein placeholder als Beispiel-/Hinweistext.
// icon: entweder ein Konzept-Key aus FORM_FIELD_ICONS (Normalfall) oder ein fertiges IconDef für
// Einzelfälle ohne geteiltes Konzept - bewusst kein roher Emoji-String mehr (siehe DESIGN.md
// "Formularfelder"), damit jede Aufrufstelle zwischen Emoji/Tabler-Icons umschaltbar bleibt.
const props = defineProps<{
  id?: string;
  icon?: FormFieldIconKey | IconDef;
  label: string;
  labelClass?: string;
  required?: boolean;
  error?: string;
  invalid?: boolean;
  modified?: boolean;
}>();

const isRequired = computed(() => Boolean(props.required || props.label.trim().endsWith('*')));
const displayLabel = computed(() => {
  const trimmed = props.label.trim();
  return trimmed.endsWith('*') ? trimmed.slice(0, -1).trim() : props.label;
});

const resolvedIcon = computed<IconDef | undefined>(() => {
  if (!props.icon) {
    return undefined;
  }

  return typeof props.icon === 'string' ? FORM_FIELD_ICONS[props.icon] : props.icon;
});

const autoId = useId();
const id = computed(() => props.id || autoId);
</script>

<template>
  <div
    class="form-field"
    :class="{ 'has-error': Boolean(error || invalid), 'is-modified': modified }"
  >
    <div class="form-field-header">
      <!-- eslint-disable-next-line vuejs-accessibility/label-has-for -->
      <label :for="id" class="form-field-label" :class="labelClass">
        <AppIcon
          v-if="resolvedIcon"
          class="form-field-icon"
          :size="15"
          :icon="resolvedIcon"
          group="formFields"
        />
        {{ displayLabel
        }}<span v-if="isRequired" class="required-indicator" aria-hidden="true">*</span>
        <span
          v-if="modified && !error && !invalid"
          class="modified-dot"
          title="Geändert"
          aria-label="Geändert"
        />
      </label>
      <slot name="extra" />
    </div>
    <slot :id="id" :invalid="Boolean(invalid || error)" :modified="modified" />
    <p v-if="error" class="field-error-hint" role="alert">
      <AppIcon :icon="ACTION_ICONS.warning" :size="13" group="actions" />
      {{ error }}
    </p>
  </div>
</template>

<style scoped lang="scss">
.form-field {
  display: flex;
  flex-direction: column;
  gap: var(--form-field-gap, 5px);
  min-width: 0;
}

.form-field:focus-within {
  position: relative;
  z-index: 10;
}

.form-field-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  min-width: 0;
  width: 100%;
  min-height: 1.25rem;
}

.form-field-header :deep(.entity-reminders-popover-wrap),
.form-field-header :deep(.info-popover-wrap) {
  height: 1.25rem;
  overflow: visible;
}

.form-field-label {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1);
  font-size: var(--font-size-sm);
  font-weight: 600;
  color: var(--color-text);
  line-height: var(--line-height-snug);
  min-width: 0;
  word-break: break-word;
}

.form-field-icon {
  font-size: var(--font-size-sm);
  line-height: var(--line-height-none);
}

.required-indicator {
  color: var(--color-danger, #ef4444);
  font-weight: 700;
  margin-left: 1px;
}

.field-error-hint {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  margin: var(--space-2xs) 0 0;
  font-size: var(--font-size-xs);
  color: var(--color-danger, #ef4444);
  font-weight: 500;
}

.form-field.is-modified:not(.has-error) .form-field-label {
  color: var(--color-success-dark, var(--color-success));
}

.modified-dot {
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: var(--radius-pill);
  background-color: var(--color-success);
  margin-left: var(--space-1);
  flex-shrink: 0;
}

.form-field.is-modified:not(.has-error)
  :deep(.input:not(:focus):not(:focus-visible):not([data-skip-modified-outline])),
.form-field.is-modified:not(.has-error) :deep(.select:not(:focus):not(:focus-visible)),
.form-field.is-modified:not(.has-error) :deep(.textarea:not(:focus):not(:focus-visible)),
.form-field.is-modified:not(.has-error) :deep(.richtext-editor:not(:focus-within):not(.is-focused)),
.form-field.is-modified:not(.has-error) :deep(.action-input:not(:focus-within)),
.form-field.is-modified:not(.has-error) :deep(.collapsed-trigger:not(:focus):not(:focus-visible)),
.form-field.is-modified:not(.has-error) :deep(.segmented-toggle:not(:focus-within)),
.form-field.is-modified:not(.has-error)
  :deep(
    input:not([type='checkbox']):not([type='radio']):not(:focus):not(:focus-visible):not(
        [data-skip-modified-outline]
      )
  ),
.form-field.is-modified:not(.has-error) :deep(select:not(:focus):not(:focus-visible)),
.form-field.is-modified:not(.has-error) :deep(textarea:not(:focus):not(:focus-visible)) {
  @include control-modified-outline(true);
}
</style>
