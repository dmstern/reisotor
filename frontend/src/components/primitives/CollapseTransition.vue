<script setup lang="ts">
import { prefersReducedMotion } from '../../utils/listTransition';

const props = withDefaults(
  defineProps<{
    /** Ob das Element beim initialen Mounten einblenden soll */
    appear?: boolean;
    /** Ob zusätzlich zur Höhe auch Opazität weich mitgeblendet werden soll */
    fade?: boolean;
  }>(),
  {
    appear: false,
    fade: true,
  }
);

function resetInlineStyles(el: Element): void {
  if (!(el instanceof HTMLElement)) {
    return;
  }

  el.style.height = '';
  el.style.opacity = '';
}

function handleBeforeEnter(el: Element): void {
  if (!(el instanceof HTMLElement) || prefersReducedMotion()) {
    return;
  }

  el.style.height = '0px';

  if (props.fade) {
    el.style.opacity = '0';
  }
}

function handleEnter(el: Element): void {
  if (!(el instanceof HTMLElement) || prefersReducedMotion()) {
    return;
  }

  void el.offsetHeight;
  el.style.height = `${el.scrollHeight}px`;

  if (props.fade) {
    el.style.opacity = '1';
  }
}

function handleBeforeLeave(el: Element): void {
  if (!(el instanceof HTMLElement) || prefersReducedMotion()) {
    return;
  }

  el.style.height = `${el.scrollHeight}px`;

  if (props.fade) {
    el.style.opacity = '1';
  }
}

function handleLeave(el: Element): void {
  if (!(el instanceof HTMLElement) || prefersReducedMotion()) {
    return;
  }

  void el.offsetHeight;
  el.style.height = '0px';

  if (props.fade) {
    el.style.opacity = '0';
  }
}
</script>

<template>
  <Transition
    name="collapse-transition"
    :appear="appear"
    @before-enter="handleBeforeEnter"
    @enter="handleEnter"
    @after-enter="resetInlineStyles"
    @enter-cancelled="resetInlineStyles"
    @before-leave="handleBeforeLeave"
    @leave="handleLeave"
    @after-leave="resetInlineStyles"
    @leave-cancelled="resetInlineStyles"
  >
    <slot />
  </Transition>
</template>
