<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import ActionInput from './primitives/ActionInput.vue';
import Accordion from './primitives/Accordion.vue';
import { ACTION_ICONS } from '../utils/actionIcons';
import type { IconDef } from '../utils/icon';

const BLUR_COLLAPSE_DELAY_MS = 150;

// Wiederverwendbare Inline-Quick-Add-Zeile für Listen (Einkauf, ToDo, Packliste):
// Im Ruhezustand eine dezente, einladende Eingabekapsel mit Plus-Icon.
// Bei Fokus/Eingabe expandiert die Zeile zu einem voll bedienbaren Formularfeld inklusive
// integriertem Häkchen-Absenden-Button (ACTION_ICONS.check) und optionalen Zusatzfeldern
// (Slot "extra", z. B. Shop/Zeitraum bei Einkauf, Zuweisung/Priorität bei ToDo) mit sauber
// an der linken Fluchtlinie ausgerichteten Dropdowns (siehe DESIGN.md).
const props = withDefaults(
  defineProps<{
    modelValue?: string;
    placeholder?: string;
    disabled?: boolean;
    icon?: IconDef;
    forceExpanded?: boolean;
    stackExtra?: boolean;
  }>(),
  {
    modelValue: undefined,
    placeholder: 'Hinzufügen…',
    disabled: false,
    icon: () => ACTION_ICONS.add,
    forceExpanded: false,
    stackExtra: false,
  }
);
const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
  (e: 'submit', label: string): void;
}>();

const innerLabel = ref('');
const label = computed({
  get: () => (props.modelValue !== undefined ? props.modelValue : innerLabel.value),
  set: (val: string) => {
    innerLabel.value = val;
    emit('update:modelValue', val);
  },
});
const focused = ref(false);
const actionInputRef = ref<InstanceType<typeof ActionInput> | null>(null);
const formRef = ref<HTMLFormElement | null>(null);
let blurTimer: number | null = null;

const expanded = computed(
  () => props.forceExpanded || focused.value || label.value.trim().length > 0
);

function clearBlurTimer() {
  if (blurTimer !== null) {
    window.clearTimeout(blurTimer);
    blurTimer = null;
  }
}

function submit() {
  const trimmed = label.value.trim();

  if (!trimmed) {
    return;
  }

  emit('submit', trimmed);
  label.value = '';
  actionInputRef.value?.focus();
}

function onFocusIn() {
  clearBlurTimer();
  focused.value = true;
}

function onFocusOut(event: FocusEvent) {
  // Springt der Fokus innerhalb des Formulars weiter (z. B. in ein Zusatzfeld im "extra"-Slot),
  // trägt relatedTarget das bereits - dann sofort nicht einklappen (Bug 126).
  const next = event.relatedTarget as Node | null;

  if (next && formRef.value?.contains(next)) {
    return;
  }

  clearBlurTimer();
  // Leichte Verzögerung: ein Klick auf ein Zusatzfeld im "extra"-Slot (z. B. ein <select>) löst vorher
  // ein focusout auf dem vorherigen Element aus - ohne Verzögerung würde die Zeile schon einklappen,
  // bevor der Fokus/die Auswahl im Zusatzfeld ankommt.
  blurTimer = window.setTimeout(() => {
    blurTimer = null;

    if (
      !props.forceExpanded &&
      !label.value.trim() &&
      !formRef.value?.contains(document.activeElement)
    ) {
      focused.value = false;
    }
  }, BLUR_COLLAPSE_DELAY_MS);
}

onBeforeUnmount(clearBlurTimer);
</script>

<template>
  <form
    ref="formRef"
    class="quick-add-row"
    :class="{ expanded }"
    @submit.prevent="submit"
    @focusin="onFocusIn"
    @focusout="onFocusOut"
  >
    <ActionInput
      ref="actionInputRef"
      v-model="label"
      :placeholder="props.placeholder"
      :disabled="props.disabled"
      :icon="props.icon"
      :submit-icon="ACTION_ICONS.check"
      submit-label="Hinzufügen"
      enterkeyhint="done"
      :force-expanded="expanded"
      subtle
      input-class="label-input"
    />

    <!-- Eigene Zeile für Zusatzfelder (Kategorie/Shop/Zeitraum/…):
         Bei Fokus sanft eingeblendet, bündig an der linken Fluchtlinie der Eingabekapsel ausgerichtet. -->
    <Accordion v-if="$slots.extra" :expanded="expanded" class="extra-fields-accordion">
      <div class="extra-fields" :class="{ 'extra-fields--stacked': props.stackExtra }">
        <slot name="extra" />
      </div>
    </Accordion>

    <slot name="footer" :expanded="expanded" />
  </form>
</template>

<style scoped lang="scss">
.quick-add-row {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  padding: var(--space-md);
  @include concentric-parent(
    $radius: var(--radius-md),
    $inset: var(--space-md),
    $border: var(--border-width, 1px)
  );
  transition:
    padding 0.2s cubic-bezier(0.16, 1, 0.3, 1),
    border-color 0.2s ease,
    box-shadow 0.2s cubic-bezier(0.16, 1, 0.3, 1);
}

.quick-add-row.expanded,
.quick-add-row:focus-within {
  z-index: 5;
}

.extra-fields-accordion {
  min-width: 0;
  width: 100%;
}

.extra-fields {
  display: flex;
  align-items: center;
  column-gap: var(--space-2);
  row-gap: var(--space-2);
  flex-wrap: wrap;
  /* Bündig an der linken Fluchtlinie der Eingabekapsel ausgerichtet */
  margin-left: 0;
  margin-top: var(--space-2);
  opacity: 0;
  transform: translateY(-4px);
  transition:
    opacity 0.25s ease,
    transform 0.25s cubic-bezier(0.16, 1, 0.3, 1);
}

.quick-add-row.expanded .extra-fields {
  opacity: 1;
  transform: translateY(0);
  transition:
    opacity 0.3s cubic-bezier(0.16, 1, 0.3, 1) 0.05s,
    transform 0.3s cubic-bezier(0.16, 1, 0.3, 1) 0.05s;
}

@media (prefers-reduced-motion: reduce) {
  .quick-add-row,
  .extra-fields {
    transition: none !important;
    transform: none !important;
    opacity: 1 !important;
  }
}

.extra-fields :deep(select),
.extra-fields :deep(.select) {
  min-width: 0;
  width: auto;
}

.extra-fields :deep(.combobox) {
  min-width: 0;
  flex: 0 1 auto;
}

.extra-fields--stacked {
  flex-direction: column;
  align-items: stretch;
  gap: var(--space-md);
  margin-top: var(--space-md);
}

.extra-fields--stacked :deep(select),
.extra-fields--stacked :deep(.select),
.extra-fields--stacked :deep(.combobox),
.extra-fields--stacked :deep(.input) {
  width: 100%;
  min-width: 0;
  flex: 0 0 auto;
}
</style>
