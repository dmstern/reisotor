<script setup lang="ts">
import { nextTick, ref } from 'vue';

const props = withDefaults(
  defineProps<{
    value: string;
    multiline?: boolean;
    editable?: boolean;
    placeholder?: string;
    tag?: string;
    ariaLabel?: string;
  }>(),
  {
    multiline: false,
    editable: false,
    placeholder: '',
    tag: 'span',
    ariaLabel: 'Text bearbeiten',
  }
);

const emit = defineEmits<{
  (e: 'save', value: string): void;
}>();

const editing = ref(false);
const draft = ref('');
const inputRef = ref<HTMLInputElement | HTMLTextAreaElement | null>(null);

function focusInput() {
  nextTick(() => {
    const el = inputRef.value;

    if (!el) {
      return;
    }

    el.focus();

    if (el instanceof HTMLInputElement) {
      el.select();
    } else {
      el.setSelectionRange(el.value.length, el.value.length);
    }
  });
}

function start() {
  if (!props.editable || editing.value) {
    return;
  }

  draft.value = props.value;
  editing.value = true;
  focusInput();
}

function commit() {
  if (!editing.value) {
    return;
  }

  editing.value = false;

  if (draft.value === props.value) {
    return;
  }

  emit('save', draft.value);
}

function cancel() {
  editing.value = false;
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    cancel();
    return;
  }

  if (event.key === 'Enter') {
    if (event.shiftKey && props.multiline) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    commit();
  }
}
</script>

<template>
  <textarea
    v-if="editing && multiline"
    ref="inputRef"
    v-model="draft"
    class="board-editable-input board-editable-input--multiline"
    rows="3"
    :aria-label="ariaLabel"
    @click.stop
    @keydown="onKeydown"
    @blur="commit"
  />
  <input
    v-else-if="editing"
    ref="inputRef"
    v-model="draft"
    type="text"
    class="board-editable-input"
    :aria-label="ariaLabel"
    @click.stop
    @keydown="onKeydown"
    @blur="commit"
  />
  <component
    :is="tag"
    v-else
    class="board-editable"
    :class="{ 'board-editable--editable': editable, 'board-editable--empty': !value }"
    :tabindex="editable ? 0 : undefined"
    :role="editable ? 'button' : undefined"
    :aria-label="editable ? ariaLabel : undefined"
    :title="editable ? 'Zum Bearbeiten anklicken' : undefined"
    @click.stop="start"
    @keydown.enter.prevent.stop="start"
    @keydown.space.prevent.stop="start"
  >
    {{ value || (editable ? placeholder : '') }}
  </component>
</template>

<style lang="scss" scoped>
.board-editable {
  display: block;
  min-width: 0;
  overflow-wrap: anywhere;
}

.board-editable--editable {
  cursor: text;
  border-radius: var(--radius-2xs);
  outline: none;
}

.board-editable--editable:hover,
.board-editable--editable:focus-visible {
  background: color-mix(in srgb, var(--color-board-accent) 16%, transparent);
  box-shadow: 0 0 0 1px var(--color-board-line);
}

.board-editable--empty {
  color: var(--color-board-ink-muted);
  font-style: italic;
}

.board-editable-input {
  display: block;
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
  padding: 2px 4px;
  border: 1px solid var(--color-board-pin);
  border-radius: var(--radius-2xs);
  background: var(--color-board-paper-raised);
  color: var(--color-board-ink);
  font: inherit;
  line-height: 1.3;
  outline: none;
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--color-board-pin) 24%, transparent);
}

.board-editable-input--multiline {
  resize: vertical;
  min-height: 56px;
}
</style>
