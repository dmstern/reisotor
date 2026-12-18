<script setup lang="ts">
import { prefersReducedMotion } from '../../utils/listTransition';

/**
 * Hinweis: Für ein völlig sprungfreies Einklappen auf `0px` unter globalem
 * `box-sizing: border-box` sollten vertikale Paddings/Borders idealerweise auf
 * einem inneren Kindelement statt direkt auf dem animierten Wurzelelement liegen.
 */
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

function measureBorderBoxHeight(el: HTMLElement): number {
  const computed = window.getComputedStyle(el);

  if (computed.boxSizing === 'content-box') {
    return el.scrollHeight;
  }

  const borderTop = parseFloat(computed.borderTopWidth) || 0;
  const borderBottom = parseFloat(computed.borderBottomWidth) || 0;
  return el.scrollHeight + borderTop + borderBottom;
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
  el.style.height = `${measureBorderBoxHeight(el)}px`;

  if (props.fade) {
    el.style.opacity = '1';
  }
}

function handleBeforeLeave(el: Element): void {
  if (!(el instanceof HTMLElement) || prefersReducedMotion()) {
    return;
  }

  const rectHeight = el.getBoundingClientRect().height;
  const startHeight = rectHeight > 0 ? rectHeight : measureBorderBoxHeight(el);
  el.style.height = `${startHeight}px`;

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
