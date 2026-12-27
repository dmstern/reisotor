<script setup lang="ts">
import { onUnmounted, ref, watch } from 'vue';

const HIDE_DELAY_MS = 1800;

const props = withDefaults(
  defineProps<{
    /** Ob der Mausrad-Zoom aktuell gesperrt ist. */
    active: boolean;
    /** DOM-Element, auf dem Wheel-Events zum Auslösen des Hinweises beobachtet werden. */
    targetEl: HTMLElement | null;
    /** Ausrichtung des Pfeils auf Desktop: direkt rechts oder links neben einem FAB (z. B. Locate-Button). */
    align?: 'bottom-right' | 'bottom-right-offset';
    /** Kurzer Hinweistext über dem gestrichelten Pfeil. */
    label?: string;
  }>(),
  {
    align: 'bottom-right',
    label: 'Zum Zoomen freigeben',
  }
);

const emit = defineEmits<{
  (e: 'visible-change', visible: boolean): void;
}>();

const isVisible = ref(false);
let hideTimer: ReturnType<typeof setTimeout> | null = null;

function setVisible(next: boolean): void {
  if (isVisible.value === next) {
    return;
  }

  isVisible.value = next;
  emit('visible-change', next);
}

function clearHideTimer(): void {
  if (hideTimer != null) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }
}

function hideImmediately(): void {
  clearHideTimer();
  setVisible(false);
}

function handleWheel(): void {
  if (!props.active) {
    return;
  }

  setVisible(true);
  clearHideTimer();
  hideTimer = setTimeout(() => {
    hideTimer = null;
    setVisible(false);
  }, HIDE_DELAY_MS);
}

watch(
  () => props.active,
  (isActive) => {
    if (!isActive) {
      hideImmediately();
    }
  }
);

watch(
  () => props.targetEl,
  (el, prevEl) => {
    prevEl?.removeEventListener('wheel', handleWheel);

    if (el) {
      el.addEventListener('wheel', handleWheel, { passive: true });
    }
  },
  { immediate: true }
);

onUnmounted(() => {
  props.targetEl?.removeEventListener('wheel', handleWheel);
  clearHideTimer();
});
</script>

<template>
  <Transition name="scroll-lock-hint-fade">
    <div
      v-if="isVisible && active"
      class="map-scroll-lock-hint"
      :class="`align-${align}`"
      role="status"
      aria-live="polite"
      data-testid="map-scroll-lock-hint"
    >
      <div class="scroll-lock-hint-callout">
        <span class="scroll-lock-hint-pill">{{ label }}</span>
        <svg class="scroll-lock-hint-arrow" viewBox="0 0 80 54" fill="none" aria-hidden="true">
          <path
            d="M 10 8 C 36 8, 56 18, 64 44"
            stroke="currentColor"
            stroke-width="2.25"
            stroke-linecap="round"
            stroke-dasharray="5 5"
          />
          <path
            d="M 55 39 L 65 46 L 70 35"
            stroke="currentColor"
            stroke-width="2.25"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </div>
    </div>
  </Transition>
</template>

<style scoped lang="scss">
.map-scroll-lock-hint {
  position: absolute;
  inset: 0;
  z-index: 2;
  pointer-events: none;
  border-radius: inherit;
  background: rgba(0, 0, 0, 0.36);
  backdrop-filter: blur(1.5px);
}

.scroll-lock-hint-callout {
  position: absolute;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: var(--space-1);
}

.align-bottom-right .scroll-lock-hint-callout {
  bottom: calc(12px + var(--control-height-xs, 30px) + var(--space-1-5));
  right: 28px;
}

.align-bottom-right-offset .scroll-lock-hint-callout {
  bottom: calc(
    12px + (var(--control-height-lg, 52px) + var(--control-height-xs, 30px)) / 2 + var(--space-1-5)
  );
  right: calc(12px + var(--control-height-lg, 52px) + var(--space-2) + 28px);
}

.scroll-lock-hint-pill {
  display: inline-flex;
  align-items: center;
  padding: var(--space-1) var(--space-md);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--color-surface) 94%, transparent);
  color: var(--color-text);
  border: 1px solid color-mix(in srgb, var(--color-primary) 35%, var(--color-border));
  box-shadow: var(--shadow-md);
  font-size: var(--font-size-xs);
  font-weight: 600;
  white-space: nowrap;
}

.scroll-lock-hint-arrow {
  width: 68px;
  height: 46px;
  color: rgba(255, 255, 255, 0.92);
  filter: drop-shadow(0 1px 3px rgba(0, 0, 0, 0.45));
  margin-right: 12px;
}

@include container-down('tablet-sm') {
  .align-bottom-right .scroll-lock-hint-callout,
  .align-bottom-right-offset .scroll-lock-hint-callout {
    bottom: calc(12px + var(--control-height-xs, 30px) + var(--space-1-5));
    left: 24px;
    right: auto;
    align-items: flex-start;
  }

  .scroll-lock-hint-arrow {
    margin-right: 0;
    margin-left: 12px;
    transform: scaleX(-1);
  }
}

.scroll-lock-hint-fade-enter-active {
  transition: opacity var(--duration-fast, 160ms) var(--ease-out, ease-out);
}

.scroll-lock-hint-fade-leave-active {
  transition: opacity var(--duration-normal, 260ms) var(--ease-out, ease-out);
}

.scroll-lock-hint-fade-enter-from,
.scroll-lock-hint-fade-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .scroll-lock-hint-fade-enter-active,
  .scroll-lock-hint-fade-leave-active {
    transition: opacity 0.08s linear;
  }
}
</style>
