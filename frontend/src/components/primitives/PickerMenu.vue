<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import {
  getFocusableElements,
  registerOverlayEscape,
  restoreFocusSafely,
} from '../../utils/focusManagement';

defineOptions({
  inheritAttrs: false,
});

const props = withDefaults(
  defineProps<{
    /** Sichtbarkeit des Menüs – ermöglicht saubere Ein- und Ausblend-Animationen statt hartem Unmount per v-if */
    open?: boolean;
    /** Ob ein bildschirmfüllender Backdrop hinter dem Menü gerendert werden soll */
    backdrop?: boolean;
    /** Breitere Variante (252px) für Menüs mit längeren Texten und Zeilenumbruch */
    wide?: boolean;
    /** Positionierungs-Modus: 'fixed' (Standard) oder 'absolute' */
    position?: 'fixed' | 'absolute';
    /** Ausrichtungs-Ursprung für die Auffalt-Animation: 'top' (Standard), 'top-left', 'top-right', 'bottom', 'bottom-left', 'bottom-right' */
    origin?: 'top' | 'top-left' | 'top-right' | 'bottom' | 'bottom-left' | 'bottom-right';
    /** Z-Index für das Menü-Fenster */
    zIndex?: number | string;
    /** Z-Index für den Backdrop */
    backdropZIndex?: number | string;
    /** ARIA-Rolle für das Menü-Element */
    role?: string;
    /** Ob beim Öffnen automatisch in das Menü fokussiert werden soll */
    autoFocus?: boolean;
    /** Ob beim Schließen der Fokus zum vorherigen Element zurückkehren soll */
    restoreFocus?: boolean;
  }>(),
  {
    open: true,
    backdrop: true,
    wide: false,
    position: 'fixed',
    origin: 'top',
    zIndex: undefined,
    backdropZIndex: undefined,
    role: 'menu',
    autoFocus: true,
    restoreFocus: true,
  }
);

const emit = defineEmits<{
  (e: 'close'): void;
}>();

const menuRef = ref<HTMLElement | null>(null);
const transitionName = computed(() =>
  props.origin.startsWith('bottom') ? 'dropdown-unfold-up' : 'dropdown-unfold'
);
let previouslyFocusedEl: HTMLElement | null = null;
let unregisterEscape: (() => void) | null = null;
let closedByEscape = false;
let isSessionActive = false;

defineExpose({
  el: menuRef,
});

function isTextInputTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  return Boolean(
    target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]')
  );
}

function focusInitialItem() {
  const menuEl = menuRef.value;

  if (!menuEl) {
    return;
  }

  const active = document.activeElement as HTMLElement | null;

  if (active && menuEl.contains(active) && active !== menuEl) {
    return;
  }

  const focusables = getFocusableElements(menuEl);
  const preferred =
    focusables.find(
      (el) =>
        el.getAttribute('aria-selected') === 'true' ||
        el.classList.contains('is-active') ||
        el.classList.contains('active')
    ) ?? focusables[0];

  if (preferred) {
    preferred.focus({ preventScroll: true });
    return;
  }

  menuEl.focus({ preventScroll: true });
}

function onMenuKeydown(event: KeyboardEvent) {
  if (props.role !== 'menu' && props.role !== 'listbox') {
    return;
  }

  if (isTextInputTarget(event.target)) {
    return;
  }

  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
    return;
  }

  const menuEl = menuRef.value;

  if (!menuEl) {
    return;
  }

  const items = getFocusableElements(menuEl).filter((el) => !isTextInputTarget(el));

  if (items.length === 0) {
    return;
  }

  event.preventDefault();
  const currentIdx = items.indexOf(document.activeElement as HTMLElement);
  let nextIdx = 0;

  if (event.key === 'Home') {
    nextIdx = 0;
  } else if (event.key === 'End') {
    nextIdx = items.length - 1;
  } else if (event.key === 'ArrowDown') {
    nextIdx = currentIdx >= 0 ? (currentIdx + 1) % items.length : 0;
  } else {
    nextIdx = currentIdx >= 0 ? (currentIdx - 1 + items.length) % items.length : items.length - 1;
  }

  items[nextIdx]?.focus({ preventScroll: true });
}

function activateMenuSession() {
  if (isSessionActive) {
    return;
  }

  isSessionActive = true;
  closedByEscape = false;
  previouslyFocusedEl =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;
  unregisterEscape = registerOverlayEscape(() => {
    closedByEscape = true;
    emit('close');
  });

  if (props.autoFocus) {
    nextTick(() => {
      if (props.open) {
        focusInitialItem();
      }
    });
  }
}

function deactivateMenuSession() {
  if (!isSessionActive) {
    return;
  }

  isSessionActive = false;
  unregisterEscape?.();
  unregisterEscape = null;

  const returnTarget = previouslyFocusedEl;
  previouslyFocusedEl = null;

  if (!props.restoreFocus || !returnTarget) {
    return;
  }

  const active = document.activeElement as HTMLElement | null;
  const shouldRestore =
    closedByEscape ||
    !active ||
    active === document.body ||
    active === document.documentElement ||
    Boolean(menuRef.value?.contains(active));

  if (shouldRestore) {
    restoreFocusSafely(returnTarget);
  }
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      activateMenuSession();
      return;
    }

    deactivateMenuSession();
  },
  { immediate: true }
);

onBeforeUnmount(() => {
  deactivateMenuSession();
});
</script>

<template>
  <Transition name="picker-backdrop-fade" appear>
    <!-- eslint-disable-next-line vuejs-accessibility/click-events-have-key-events, vuejs-accessibility/no-static-element-interactions -->
    <div
      v-if="open && backdrop"
      class="picker-backdrop"
      aria-hidden="true"
      :style="backdropZIndex !== undefined ? { zIndex: backdropZIndex } : undefined"
      @click="emit('close')"
    />
  </Transition>
  <Transition :name="transitionName" appear>
    <!-- eslint-disable-next-line vuejs-accessibility/click-events-have-key-events, vuejs-accessibility/no-static-element-interactions -->
    <div
      v-if="open"
      ref="menuRef"
      v-bind="$attrs"
      class="picker-menu"
      :class="[
        {
          'picker-menu-wide': wide,
          'picker-menu--absolute': position === 'absolute',
        },
        origin ? `picker-menu--origin-${origin}` : undefined,
        $attrs.class,
      ]"
      :style="[$attrs.style as any, zIndex !== undefined ? { zIndex } : undefined]"
      :role="role"
      tabindex="-1"
      @click.stop
      @keydown="onMenuKeydown"
    >
      <slot />
    </div>
  </Transition>
</template>

<style lang="scss" scoped>
.picker-backdrop {
  position: fixed;
  inset: 0;
  z-index: var(--z-popover, 1100);
  background: transparent;
}

.picker-backdrop-fade-enter-active {
  transition: opacity var(--duration-base) var(--ease-out-expo);
}

.picker-backdrop-fade-leave-active {
  transition: opacity var(--duration-exit) var(--ease-in-expo);
  pointer-events: none;
}

.picker-backdrop-fade-enter-from,
.picker-backdrop-fade-leave-to {
  opacity: 0;
}

.picker-menu {
  @include control-menu-surface;
  position: fixed;
  z-index: calc(var(--z-popover, 1100) + 1);
  min-width: 180px;
  max-block-size: calc(100vh - 16px);
  max-block-size: calc(100dvh - 16px);
  overflow-y: auto;
  overflow-x: hidden;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
  border: var(--border-width) solid var(--color-border);
  @include concentric-parent(
    $radius: var(--radius-md),
    $inset: var(--space-2),
    $border: var(--border-width)
  );
  padding: var(--space-2);
  display: flex;
  flex-direction: column;
  gap: var(--space-2xs);
  box-sizing: border-box;
  transform-origin: top center;

  &:focus:not(:focus-visible) {
    outline: none;
  }
}

.picker-menu--origin-top-left {
  transform-origin: top left;
}

.picker-menu--origin-top-right {
  transform-origin: top right;
}

.picker-menu--origin-bottom {
  transform-origin: bottom center;
}

.picker-menu--origin-bottom-left {
  transform-origin: bottom left;
}

.picker-menu--origin-bottom-right {
  transform-origin: bottom right;
}

@media (prefers-reduced-motion: reduce) {
  .picker-backdrop-fade-enter-active,
  .picker-backdrop-fade-leave-active {
    transition: opacity var(--duration-instant) var(--ease-standard);
  }
}

.picker-menu--absolute {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  z-index: calc(var(--z-popover, 1100) + 1);
}

.picker-menu-wide {
  width: 252px;
}

.picker-menu-wide :deep(button),
.picker-menu-wide :deep(.dropdown-item-label) {
  white-space: normal;
}

/* Einheitlicher Menüpunkt-Reset für native <button> und <a> innerhalb des Menüs (schließt Primitives wie Button.vue und SegmentedToggle.vue aus) */
.picker-menu :deep(button:not(.btn, .segmented-option)),
.picker-menu :deep(a:not(.btn)) {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-1-5) var(--space-sm);
  @include concentric-child($fallback: var(--control-radius-sm), $min: var(--radius-xs));
  color: var(--color-text);
  font-family: inherit;
  font-size: var(--font-size-sm);
  font-weight: 500;
  line-height: var(--line-height-snug);
  text-decoration: none;
  white-space: nowrap;
  border: none;
  background: transparent;
  text-align: left;
  cursor: pointer;
  width: 100%;
  box-sizing: border-box;
  box-shadow: none;
  user-select: none;
  transition:
    background-color 0.15s ease,
    color 0.15s ease,
    transform 0.12s cubic-bezier(0.2, 0.8, 0.4, 1);
}

@include can-hover {
  .picker-menu :deep(button:not(.btn, .segmented-option):hover:not(:disabled)),
  .picker-menu :deep(a:not(.btn):hover) {
    background: var(--color-menu-item-hover);
  }
}

.picker-menu :deep(button:not(.btn, .segmented-option):active:not(:disabled)),
.picker-menu :deep(a:not(.btn):active) {
  background: var(--color-menu-item-active);
  transform: scale(0.99);
}

.picker-menu :deep(button:not(.btn, .segmented-option):disabled) {
  opacity: 0.4;
  cursor: not-allowed;
}

.picker-menu :deep(button:not(.btn, .segmented-option).active),
.picker-menu :deep(button:not(.btn, .segmented-option).is-active),
.picker-menu :deep(a:not(.btn).active),
.picker-menu :deep(a:not(.btn).is-active) {
  background: var(--color-primary-tint);
  color: var(--color-primary-dark);
  font-weight: 600;
}

@include can-hover {
  .picker-menu :deep(button:not(.btn, .segmented-option).active:hover:not(:disabled)),
  .picker-menu :deep(button:not(.btn, .segmented-option).is-active:hover:not(:disabled)),
  .picker-menu :deep(a:not(.btn).active:hover),
  .picker-menu :deep(a:not(.btn).is-active:hover) {
    background: var(--color-control-active-tint-hover);
  }
}

@media (prefers-reduced-motion: reduce) {
  .picker-menu :deep(button:not(.btn, .segmented-option):active:not(:disabled)),
  .picker-menu :deep(a:not(.btn):active) {
    transform: none;
  }
}

.picker-menu :deep(.picker-menu-hint) {
  margin: 0 0 var(--space-2xs);
  padding: var(--space-xs) var(--space-sm);
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  white-space: normal;
}
</style>
