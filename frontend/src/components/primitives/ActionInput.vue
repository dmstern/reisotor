<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import Button from './Button.vue';
import AppIcon from '../AppIcon.vue';
import { ACTION_ICONS } from '../../utils/actionIcons';
import type { IconDef } from '../../utils/icon';

// Wiederverwendbare Kombi-Primitive aus einzeiligem Eingabefeld und gleich hohem Submit-Button
// ("Micro-Gap Twin"): Im Ruhezustand nimmt das Feld die volle Breite ein; bei Fokus oder Text
// fährt rechts mit 4px Fuge und asymmetrisch abgestimmten Innenradien der gleich hohe Button ein
// (flach/tonal im Leer-Zustand, 3D-primary sobald Eingabe vorhanden ist).

const ICON_SIZE_SM = 15;
const ICON_SIZE_MD = 16;
const ICON_SIZE_LG = 18;
const BLUR_COLLAPSE_DELAY_MS = 120;

const props = withDefaults(
  defineProps<{
    /** Eingabewert (v-model). */
    modelValue?: string;
    /** ID-Attribut für Verknüpfung mit <label>. */
    id?: string;
    /** Name-Attribut. */
    name?: string;
    /** HTML-Input-Type (Standard: 'text'). */
    type?: 'text' | 'search' | 'url' | 'email';
    /** Platzhaltertext. */
    placeholder?: string;
    /** Zugänglichkeits-Label (falls kein externes <label> verknüpft ist). */
    ariaLabel?: string;
    /** Deaktiviert-Zustand. */
    disabled?: boolean;
    /** Pflichtfeld. */
    required?: boolean;
    /** Nur lesbar. */
    readonly?: boolean;
    /** Fehler-/Ungültig-Zustand. */
    invalid?: boolean;
    /** Geändert-Zustand (grüne Markierung). */
    modified?: boolean;
    /** Maximale Zeichenlänge. */
    maxlength?: number;
    /** Automatische Vervollständigung. */
    autocomplete?: string;
    /** Virtual Keyboard Mode. */
    inputmode?: 'none' | 'text' | 'decimal' | 'numeric' | 'tel' | 'search' | 'email' | 'url';
    /** Beschriftung der Enter-Taste auf Mobil-Tastaturen. */
    enterkeyhint?: 'enter' | 'done' | 'go' | 'next' | 'previous' | 'search' | 'send';
    /** Größe: 'sm' (36px), 'md' (46px, Standard), 'lg' (52px). */
    size?: 'sm' | 'md' | 'lg';
    /** Optionales Leading-Icon links im Eingabefeld. */
    icon?: IconDef;
    /** Icon des Submit-Buttons (Standard: Häkchen). */
    submitIcon?: IconDef;
    /** Zugänglichkeits-Label / Tooltip des Submit-Buttons. */
    submitLabel?: string;
    /** Native Button-Type ('submit' für <form>-Einbettung, 'button' für eigenständige Nutzung). */
    submitType?: 'submit' | 'button';
    /** Hält den Submit-Button auch ohne Fokus/Text sichtbar. */
    forceExpanded?: boolean;
    /** Dezenter Ruhe-Hintergrund (--color-hover) wie in Inline-Quick-Add-Zeilen. */
    subtle?: boolean;
    /** Optionale Zusatzklasse für das innere <input>-Element. */
    inputClass?: string;
  }>(),
  {
    modelValue: '',
    id: undefined,
    name: undefined,
    type: 'text',
    placeholder: undefined,
    ariaLabel: undefined,
    disabled: false,
    required: false,
    readonly: false,
    invalid: false,
    modified: false,
    maxlength: undefined,
    autocomplete: undefined,
    inputmode: undefined,
    enterkeyhint: 'done',
    size: 'md',
    icon: undefined,
    submitIcon: () => ACTION_ICONS.check,
    submitLabel: 'Absenden',
    submitType: 'submit',
    forceExpanded: false,
    subtle: false,
    inputClass: undefined,
  }
);

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
  (e: 'submit', value: string): void;
  (e: 'focus', event: FocusEvent): void;
  (e: 'blur', event: FocusEvent): void;
  (e: 'keydown', event: KeyboardEvent): void;
}>();

const rootRef = ref<HTMLElement | null>(null);
const inputRef = ref<HTMLInputElement | null>(null);
const focused = ref(false);
let blurTimer: number | null = null;

const hasValue = computed(() => (props.modelValue ?? '').trim().length > 0);
const canSubmit = computed(() => !props.disabled && hasValue.value);
const isExpanded = computed(
  () => !props.disabled && (props.forceExpanded || focused.value || hasValue.value)
);

const leadingIconSize = computed(() => {
  if (props.size === 'sm') {
    return ICON_SIZE_SM;
  }

  if (props.size === 'lg') {
    return ICON_SIZE_LG;
  }

  return ICON_SIZE_MD;
});

function clearBlurTimer() {
  if (blurTimer !== null) {
    window.clearTimeout(blurTimer);
    blurTimer = null;
  }
}

watch(
  canSubmit,
  (ready, prevReady) => {
    if (prevReady && !ready && focused.value && document.activeElement !== inputRef.value) {
      clearBlurTimer();
      focused.value = false;
    }
  },
  { flush: 'post' }
);

watch(
  () => props.disabled,
  (isDisabled) => {
    if (isDisabled) {
      clearBlurTimer();
      focused.value = false;
    }
  }
);

function onInput(event: Event) {
  const target = event.target as HTMLInputElement;
  emit('update:modelValue', target.value);
}

function onInputFocus(event: FocusEvent) {
  clearBlurTimer();
  focused.value = true;
  emit('focus', event);
}

function onFocusOut(event: FocusEvent) {
  const next = event.relatedTarget as Node | null;

  if (next && rootRef.value?.contains(next)) {
    return;
  }

  clearBlurTimer();
  blurTimer = window.setTimeout(() => {
    blurTimer = null;

    if (!rootRef.value?.contains(document.activeElement)) {
      focused.value = false;
    }
  }, BLUR_COLLAPSE_DELAY_MS);
}

function onKeydown(event: KeyboardEvent) {
  emit('keydown', event);

  if (event.key !== 'Enter') {
    return;
  }

  if (event.isComposing) {
    event.preventDefault();
    return;
  }

  if (props.submitType === 'button' && canSubmit.value) {
    event.preventDefault();
    emit('submit', (props.modelValue ?? '').trim());
  }
}

function onButtonClick() {
  if (props.submitType === 'button' && canSubmit.value) {
    emit('submit', (props.modelValue ?? '').trim());
  }
}

onBeforeUnmount(() => {
  clearBlurTimer();
});

defineExpose({
  focus: () => inputRef.value?.focus(),
  el: inputRef,
});
</script>

<template>
  <div
    ref="rootRef"
    class="action-input"
    :class="[
      size !== 'md' ? `action-input--${size}` : undefined,
      {
        'action-input--expanded': isExpanded,
        'action-input--subtle': subtle,
        'action-input--disabled': disabled,
        'is-invalid': invalid,
        'is-modified': modified,
      },
    ]"
    @focusout="onFocusOut"
  >
    <div
      class="action-input__field"
      :class="{
        'is-invalid': invalid,
        'is-disabled': disabled,
      }"
    >
      <AppIcon
        v-if="icon"
        :icon="icon"
        :size="leadingIconSize"
        group="actions"
        class="action-input__leading-icon"
        aria-hidden="true"
      />
      <!-- eslint-disable-next-line vuejs-accessibility/form-control-has-label -->
      <input
        ref="inputRef"
        :id="id"
        :name="name"
        :type="type"
        :value="modelValue ?? ''"
        :placeholder="placeholder"
        :aria-label="ariaLabel || (!id ? placeholder : undefined)"
        :aria-invalid="invalid || undefined"
        :disabled="disabled"
        :required="required"
        :readonly="readonly"
        :maxlength="maxlength"
        :autocomplete="autocomplete"
        :inputmode="inputmode"
        :enterkeyhint="enterkeyhint"
        data-skip-modified-outline
        class="action-input__input"
        :class="inputClass"
        @input="onInput"
        @focus="onInputFocus"
        @blur="emit('blur', $event)"
        @keydown="onKeydown"
      />
    </div>

    <div class="action-input__action" :inert="!isExpanded || undefined">
      <Button
        :type="submitType"
        :variant="canSubmit ? 'primary' : 'tonal'"
        :size="size"
        :icon="submitIcon"
        :disabled="!canSubmit"
        :aria-label="submitLabel"
        :title="submitLabel"
        :tabindex="isExpanded ? undefined : -1"
        icon-only
        class="action-input__btn"
        :class="{ 'action-input__btn--ready': canSubmit }"
        @click="onButtonClick"
      />
    </div>
  </div>
</template>

<style scoped lang="scss">
.action-input {
  --action-input-height: var(--control-height-md, 46px);
  --action-input-outer-radius: max(
    var(--concentric-child-radius, var(--control-radius-md, 10px)),
    var(--control-radius-sm, 8px)
  );
  --action-input-inner-radius: var(--radius-2xs, 4px);

  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 0px;
  column-gap: 0;
  align-items: stretch;
  width: 100%;
  min-width: 0;
  border-radius: var(--action-input-outer-radius);
  transition:
    grid-template-columns 0.22s cubic-bezier(0.16, 1, 0.3, 1),
    column-gap 0.22s cubic-bezier(0.16, 1, 0.3, 1);
}

.action-input--sm {
  --action-input-height: var(--control-height-sm, 36px);
  --action-input-outer-radius: max(
    var(--concentric-child-radius, var(--control-radius-sm, 8px)),
    var(--control-radius-sm, 8px)
  );
}

.action-input--lg {
  --action-input-height: var(--control-height-lg, 52px);
  --action-input-outer-radius: max(
    var(--concentric-child-radius, var(--control-radius-lg, 12px)),
    var(--control-radius-sm, 8px)
  );
}

.action-input--expanded {
  grid-template-columns: minmax(0, 1fr) var(--action-input-height);
  column-gap: var(--space-xs);
}

.action-input:focus-within:not(.action-input--disabled) {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-primary));
  outline-offset: var(--focus-ring-offset, 2px);
  box-shadow: var(--focus-ring-halo, 0 0 0 2px var(--color-surface));
}

.action-input.is-invalid:focus-within:not(.action-input--disabled) {
  outline-color: var(--color-danger);
}

.action-input.is-modified:not(.is-invalid):not(.action-input--disabled) {
  @include control-modified-outline;

  .action-input__field {
    border-color: transparent;
    box-shadow: var(--shadow-control-inset);
  }

  &:hover:not(:focus-within) .action-input__field {
    box-shadow: var(--shadow-control-inset-hover);
  }

  &:focus-within {
    outline: var(--focus-ring-width, 3px) solid var(--color-success);
    outline-offset: var(--focus-ring-offset, 2px);
    box-shadow: var(--focus-ring-halo, 0 0 0 2px var(--color-surface));

    .action-input__field {
      border-color: var(--input-border-color);
      box-shadow: var(--shadow-control-inset);
    }
  }
}

.action-input__field {
  @include control-field-inset($focus-within: true);
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  min-width: 0;
  height: 100%;
  min-height: var(--action-input-height);
  box-sizing: border-box;
  border-radius: var(--action-input-outer-radius);
  transition:
    var(--transition-control),
    border-radius 0.22s cubic-bezier(0.16, 1, 0.3, 1);

  &:focus-within,
  &.is-focused {
    z-index: 2;
    outline: none;
    box-shadow: var(--shadow-control-inset);
  }

  &.is-invalid:focus-within,
  &.is-invalid.is-focused {
    border-color: var(--input-border-color);
    outline: none;
    box-shadow: var(--shadow-control-inset);
  }

  &.is-disabled {
    opacity: 0.6;
    cursor: not-allowed;
    background-color: var(--color-hover);
    box-shadow: none;

    &:hover {
      border-color: var(--input-border-color);
      box-shadow: none;
    }
  }
}

.action-input--subtle:not(.action-input--expanded) .action-input__field {
  background: var(--color-hover);
}

.action-input--expanded .action-input__field {
  border-start-end-radius: var(--action-input-inner-radius);
  border-end-end-radius: var(--action-input-inner-radius);
}

.action-input__leading-icon {
  margin-inline-start: 10px;
  flex-shrink: 0;
  color: var(--color-text-muted);
  opacity: 0.65;
  transition:
    color 0.15s ease,
    opacity 0.15s ease;
}

.action-input--expanded .action-input__leading-icon,
.action-input__field:focus-within .action-input__leading-icon {
  color: var(--color-primary);
  opacity: 1;
}

.action-input__input {
  flex: 1;
  min-width: 0;
  width: 100%;
  height: 100%;
  border: none;
  background: transparent;
  padding: 9px var(--space-md);
  color: var(--color-text);
  font-family: inherit;
  font-size: var(--font-size-md);
  line-height: var(--line-height-snug);
  outline: none;
  box-shadow: none;
  box-sizing: border-box;

  &:focus,
  &:focus-visible {
    outline: none;
    box-shadow: none;
  }

  &::placeholder {
    color: var(--color-text-muted);
    opacity: 0.65;
  }
}

.action-input__leading-icon + .action-input__input {
  padding-inline-start: var(--space-sm);
}

.action-input--sm .action-input__input {
  padding: var(--space-1-5) 10px;
  font-size: var(--font-size-sm);

  /* iOS/WebKit Auto-Zoom-Prävention: Auf Mobilgeräten & Touchscreens mindestens 16px (1rem) */
  @include media-down('desktop-sm') {
    font-size: var(--font-size-md);
  }

  @media (pointer: coarse) {
    font-size: var(--font-size-md);
  }
}

.action-input--sm .action-input__leading-icon + .action-input__input {
  padding-inline-start: var(--space-1-5);
}

.action-input--lg .action-input__input {
  padding: var(--space-md) var(--space-lg);
}

.action-input--lg .action-input__leading-icon + .action-input__input {
  padding-inline-start: var(--space-sm);
}

.action-input__action {
  display: flex;
  align-items: stretch;
  min-width: 0;
  position: relative;
  z-index: 1;

  &:focus-within {
    z-index: 2;
  }
}

.action-input:not(.action-input--expanded) .action-input__action {
  overflow: hidden;
}

.action-input .action-input__action > .action-input__btn {
  width: 100%;
  min-width: 0;
  height: 100%;
  min-height: var(--action-input-height);
  border-start-start-radius: var(--action-input-inner-radius);
  border-end-start-radius: var(--action-input-inner-radius);
  border-start-end-radius: var(--action-input-outer-radius);
  border-end-end-radius: var(--action-input-outer-radius);
  transition:
    var(--transition-control),
    opacity 0.18s cubic-bezier(0.16, 1, 0.3, 1),
    scale 0.18s cubic-bezier(0.16, 1, 0.3, 1),
    border-radius 0.22s cubic-bezier(0.16, 1, 0.3, 1);
}

.action-input .action-input__action > .action-input__btn.action-input__btn--ready {
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.22),
    0 1px 2px rgba(0, 0, 0, 0.12);
}

@include can-hover {
  .action-input .action-input__action > .action-input__btn:hover:not(:disabled):not(.is-disabled) {
    translate: none;
  }

  .action-input
    .action-input__action
    > .action-input__btn.action-input__btn--ready:hover:not(:disabled):not(.is-disabled) {
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.3),
      0 1px 3px rgba(0, 0, 0, 0.16);
  }
}

.action-input .action-input__action > .action-input__btn:active:not(:disabled):not(.is-disabled) {
  translate: none;
  transform: scale(0.97);
}

.action-input .action-input__action > .action-input__btn:focus-visible {
  outline: 2px solid var(--color-primary-contrast, #fff);
  outline-offset: -4px;
  box-shadow: none;
}

.action-input:not(.action-input--expanded) .action-input__action > .action-input__btn {
  opacity: 0;
  border-width: 0;
  pointer-events: none;
  visibility: hidden;
  overflow: hidden;
  scale: 0.88;
}

.action-input--expanded .action-input__action > .action-input__btn {
  visibility: visible;
  scale: 1;
}

/* Tonal-Leer-Zustand: ruhig & flach sichtbar ohne hartes Ausgrauen */
.action-input--expanded .action-input__action > .action-input__btn:disabled {
  opacity: 0.72;
}

@media (prefers-reduced-motion: reduce) {
  .action-input,
  .action-input__field,
  .action-input__leading-icon,
  .action-input .action-input__action > .action-input__btn {
    transition:
      background-color 0.15s ease,
      border-color 0.15s ease,
      color 0.15s ease,
      box-shadow 0.15s ease,
      opacity 0.15s ease !important;
  }

  .action-input:not(.action-input--expanded) .action-input__action > .action-input__btn {
    scale: none !important;
  }
}
</style>
