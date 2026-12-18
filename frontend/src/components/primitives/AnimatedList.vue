<script setup lang="ts">
import { onBeforeUnmount, onBeforeUpdate, ref, type ComponentPublicInstance } from 'vue';
import {
  clearLeavingElementRect,
  createListHeightController,
  pinLeavingElementRect,
} from '../../utils/listTransition';

const props = withDefaults(
  defineProps<{
    /** HTML-Tag für den Listen-Container */
    tag?: string;
    /** Name der Vue-Transition-Klassen (Standard: 'list') */
    name?: string;
    /** Ob initiale Elemente beim Mounten animiert einblenden sollen */
    appear?: boolean;
    /** Ob die Container-Höhe beim Ein-/Ausblenden weich mitanimiert werden soll */
    animateHeight?: boolean;
    /** Ob ausblendende Elemente vor dem Entfernen exakt an ihrer Position fixiert werden */
    pinLeaving?: boolean;
  }>(),
  {
    tag: 'div',
    name: 'list',
    appear: false,
    animateHeight: true,
    pinLeaving: true,
  }
);

const emit = defineEmits<{
  (e: 'before-enter', el: Element): void;
  (e: 'after-enter', el: Element): void;
  (e: 'before-leave', el: Element): void;
  (e: 'after-leave', el: Element): void;
  (e: 'leave-cancelled', el: Element): void;
}>();

const groupRef = ref<ComponentPublicInstance | null>(null);
const heightController = createListHeightController();

function getContainerEl(el?: Element): HTMLElement | null {
  if (el?.parentElement instanceof HTMLElement) {
    return el.parentElement;
  }

  const rootEl = groupRef.value?.$el;

  if (rootEl instanceof HTMLElement) {
    return rootEl;
  }

  return null;
}

onBeforeUpdate(() => {
  if (!props.animateHeight) {
    return;
  }

  heightController.captureBeforeUpdate(getContainerEl());
});

onBeforeUnmount(() => {
  heightController.dispose();
});

function handleBeforeEnter(el: Element): void {
  if (props.animateHeight) {
    heightController.prepareTransition(getContainerEl(el));
  }

  emit('before-enter', el);
}

function handleAfterEnter(el: Element): void {
  emit('after-enter', el);
}

function handleBeforeLeave(el: Element): void {
  if (props.animateHeight) {
    heightController.prepareTransition(getContainerEl(el));
  }

  if (props.pinLeaving) {
    pinLeavingElementRect(el);
  }

  emit('before-leave', el);
}

function handleAfterLeave(el: Element): void {
  if (props.pinLeaving) {
    clearLeavingElementRect(el);
  }

  emit('after-leave', el);
}

function handleLeaveCancelled(el: Element): void {
  if (props.pinLeaving) {
    clearLeavingElementRect(el);
  }

  emit('leave-cancelled', el);
}
</script>

<template>
  <TransitionGroup
    ref="groupRef"
    :tag="tag"
    :name="name"
    :appear="appear"
    class="animated-list"
    @before-enter="handleBeforeEnter"
    @after-enter="handleAfterEnter"
    @before-leave="handleBeforeLeave"
    @after-leave="handleAfterLeave"
    @leave-cancelled="handleLeaveCancelled"
  >
    <slot />
  </TransitionGroup>
</template>
