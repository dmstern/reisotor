<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import Badge from './primitives/Badge.vue';
import Combobox from './Combobox.vue';

/**
 * Freitext-Tag-Eingabe mit Chips und Autocomplete (z. B. Notiz-Tags, #1056): Tippen filtert die
 * vorhandenen Trip-Tags (Combobox), Enter/Komma übernimmt den getippten oder vorgeschlagenen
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
const container = ref<HTMLElement | null>(null);
let nativeInput: HTMLInputElement | null = null;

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

function onSelect(tag: string) {
  addTag(tag);
  input.value = '';
}

function onKeydown(event: KeyboardEvent) {
  // Von der Combobox bereits behandelte Tasten (Treffer-Auswahl, Navigation, Escape) ignorieren.
  if (event.defaultPrevented) {
    return;
  }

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

onMounted(() => {
  nativeInput = container.value?.querySelector('input') ?? null;
  nativeInput?.addEventListener('keydown', onKeydown);
});

onBeforeUnmount(() => {
  nativeInput?.removeEventListener('keydown', onKeydown);
});
</script>

<template>
  <div ref="container" class="tag-input">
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
    <Combobox
      v-model="input"
      :options="availableSuggestions"
      :placeholder="isFull ? 'Maximale Anzahl an Tags erreicht' : placeholder"
      :maxlength="MAX_TAG_LENGTH"
      :disabled="isFull"
      size="sm"
      autocomplete="off"
      aria-label="Tag hinzufügen"
      @select="onSelect"
      @blur="commitInput"
    />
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
</style>
