<script setup lang="ts">
import { computed, ref } from 'vue';
import AppIcon from './AppIcon.vue';
import Badge from './primitives/Badge.vue';
import Input from './primitives/Input.vue';
import { ACTION_ICONS } from '../utils/actionIcons';

/**
 * Freitext-Tag-Eingabe mit Chips (z. B. Notiz-Tags, #1056): Enter/Komma übernimmt den getippten
 * Text als Tag, Backspace in der leeren Eingabe entfernt den letzten Tag. Obergrenzen sind mit
 * den Backend-Validierungen in routes/notes.ts synchron (MAX_TAGS_PER_NOTE/MAX_TAG_LENGTH).
 */

// Bewusst identisch zu routes/notes.ts - eine Änderung hier braucht immer auch eine dort.
const MAX_TAGS = 20;
const MAX_TAG_LENGTH = 40;

const props = withDefaults(
  defineProps<{
    /** Aktuelle Tag-Liste (v-model). */
    modelValue?: string[];
    /** Vorschlags-Tags aus dem Umfeld (z. B. alle im Trip vorhandenen Tags), noch nicht vergebene. */
    suggestions?: string[];
    /** Platzhalter der Eingabe. */
    placeholder?: string;
  }>(),
  {
    modelValue: () => [],
    suggestions: () => [],
    placeholder: 'Tag hinzufügen…',
  }
);

const emit = defineEmits<{
  (e: 'update:modelValue', value: string[]): void;
}>();

const input = ref('');

const isFull = computed(() => props.modelValue.length >= MAX_TAGS);

const availableSuggestions = computed(() =>
  props.suggestions.filter((tag) => !props.modelValue.includes(tag))
);

function addTag(raw: string) {
  const next = [...props.modelValue];

  // Komma ist das Trennzeichen der Deep-Link-URL (tags=A,B) und darf daher nicht Teil eines
  // Tags sein - eingegebene oder per Paste eingefügte Kommas spalten den Text in mehrere Tags.
  for (const part of raw.split(',')) {
    const tag = part.trim().slice(0, MAX_TAG_LENGTH);

    if (!tag || next.length >= MAX_TAGS || next.includes(tag)) {
      continue;
    }

    next.push(tag);
  }

  if (next.length !== props.modelValue.length) {
    emit('update:modelValue', next);
  }
}

function commitInput() {
  if (!input.value.trim()) {
    return;
  }

  addTag(input.value);
  input.value = '';
}

function removeTag(index: number) {
  const next = [...props.modelValue];
  next.splice(index, 1);
  emit('update:modelValue', next);
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter' || event.key === ',') {
    // Enter darf das umgebende Notiz-Formular NICHT abschicken - hier bedeutet es "Tag übernehmen".
    event.preventDefault();
    commitInput();
    return;
  }

  if (event.key === 'Backspace' && !input.value && props.modelValue.length > 0) {
    removeTag(props.modelValue.length - 1);
  }
}
</script>

<template>
  <div class="tag-input">
    <div v-if="modelValue.length" class="tag-input__chips" aria-label="Vergebene Tags">
      <Badge
        v-for="(tag, index) in modelValue"
        :key="tag"
        closable
        close-aria-label="Tag entfernen"
        :close-title="`Tag „${tag}“ entfernen`"
        @close="removeTag(index)"
      >
        {{ tag }}
      </Badge>
    </div>
    <Input
      :model-value="input"
      type="text"
      size="sm"
      :placeholder="isFull ? 'Maximale Anzahl an Tags erreicht' : placeholder"
      :maxlength="MAX_TAG_LENGTH"
      :disabled="isFull"
      aria-label="Tag hinzufügen"
      @update:model-value="input = $event"
      @keydown="onKeydown"
      @blur="commitInput"
    />
    <div v-if="availableSuggestions.length" class="tag-input__suggestions">
      <button
        v-for="tag in availableSuggestions"
        :key="tag"
        type="button"
        class="tag-input__suggestion"
        :title="`Tag „${tag}“ hinzufügen`"
        @click="addTag(tag)"
      >
        <AppIcon :icon="ACTION_ICONS.add" :size="11" group="actions" />
        <span>{{ tag }}</span>
      </button>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.tag-input {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.tag-input__chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1-5);
}

.tag-input__suggestions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
}

.tag-input__suggestion {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-2xs) var(--space-sm);
  font-family: inherit;
  font-size: var(--font-size-xs);
  font-weight: 600;
  line-height: var(--line-height-tight);
  white-space: nowrap;
  color: var(--color-text-muted);
  background: var(--color-hover);
  border: none;
  border-radius: var(--radius-pill);
  cursor: pointer;
  transition:
    color var(--transition-fast) var(--ease-out),
    background-color var(--transition-fast) var(--ease-out);
}

.tag-input__suggestion:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
  box-shadow: var(--focus-ring-halo, 0 0 0 2px var(--color-surface));
}

@include can-hover {
  .tag-input__suggestion:is(:hover, :focus-visible) {
    color: var(--color-text);
    background: var(--color-control-hover-bg);
  }
}
</style>
