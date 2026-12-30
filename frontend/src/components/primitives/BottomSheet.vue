<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, onUpdated, ref, toRef, watch } from 'vue';
import {
  SHEET_ORDER,
  useBottomSheet,
  type BottomSheetController,
  type SheetState,
} from '../../composables/useBottomSheet';
import { ACTION_ICONS } from '../../utils/actionIcons';
import IconButton from './IconButton.vue';

const COLLAPSED_HEIGHT_PX = 64;
const OVERFLOW_EPSILON_PX = 1;
const BORDER_ALLOWANCE_PX = 2;

const props = withDefaults(
  defineProps<{
    /** Externer Controller (z. B. aus useExcursionsLayout). Wenn gesetzt, wird kein eigener erstellt. */
    controller?: BottomSheetController;
    /** Kontrollierter Zustand (`v-model:state`), falls kein externer Controller übergeben wird. */
    state?: SheetState;
    /** Erlaubte Zustände in aufsteigender Höhenreihenfolge. */
    states?: readonly SheetState[];
    /** Aktiviert das mobile Overlay-Bottom-Sheet-Verhalten (deaktiviert = statische Spalte/Container). */
    overlay?: boolean;
    /** Positionierungsart im Overlay-Modus (`fixed` über Viewport oder `absolute` im Container). */
    position?: 'absolute' | 'fixed';
    /** Passt die Höhe im `'partial'`-Zustand dynamisch an die natürliche Inhaltshöhe an. */
    fitContent?: boolean;
    /** Zeigt die Hoch-/Runter-Stepper-Buttons im Header an. */
    showStepper?: boolean;
    /** Barrierefreies Label für den Button zum Hochschieben. */
    expandLabel?: string;
    /** Barrierefreies Label für den Button zum Runterschieben. */
    collapseLabel?: string;
    /** Optionale zusätzliche Klasse auf dem scrollbaren Body-Container. */
    bodyClass?: string;
  }>(),
  {
    controller: undefined,
    state: 'partial',
    states: () => SHEET_ORDER,
    overlay: true,
    position: 'fixed',
    fitContent: false,
    showStepper: true,
    expandLabel: 'Weiter hochschieben',
    collapseLabel: 'Weiter runterschieben',
    bodyClass: undefined,
  }
);

const emit = defineEmits<{
  (e: 'update:state', value: SheetState): void;
  (e: 'body-touchstart', event: TouchEvent): void;
  (e: 'body-wheel', event: WheelEvent): void;
  (e: 'body-touchmove', event: TouchEvent): void;
}>();

const rootEl = ref<HTMLElement | null>(null);
const headerRowEl = ref<HTMLElement | null>(null);
const bodyEl = ref<HTMLElement | null>(null);
const fitContentInnerEl = ref<HTMLElement | null>(null);
const measuredPartialHeightPx = ref<number | null>(null);
const isFitOverflowing = ref(false);

const overlayRef = toRef(props, 'overlay');
const localState = ref<SheetState>(props.state);

watch(
  () => props.state,
  (next) => {
    if (!props.controller && next !== localState.value) {
      localState.value = next;
    }
  }
);

const internalController = props.controller
  ? null
  : useBottomSheet({
      enabled: overlayRef,
      state: localState,
      states: props.states,
      collapsedHeightPx: COLLAPSED_HEIGHT_PX,
      freezeBodyDuringMotion: !props.fitContent,
      partialHeightPx: props.fitContent ? () => measuredPartialHeightPx.value : undefined,
      allowBodyDrag: props.fitContent
        ? () => {
            const el = bodyEl.value;

            if (!el) {
              return true;
            }

            const overflows = el.scrollHeight > el.clientHeight + OVERFLOW_EPSILON_PX;
            return !(overflows && el.scrollTop > 0);
          }
        : undefined,
    });

const activeController = props.controller ?? internalController!;

if (internalController) {
  watch(localState, (next) => {
    emit('update:state', next);
  });
}

watch(
  rootEl,
  (el) => {
    activeController.sheetEl.value = el;
  },
  { immediate: true }
);

const activeSheetState = computed(() => activeController.sheetState.value);
const activeDragging = computed(() => activeController.sheetDragging.value);
const activeMoving = computed(() => activeController.isSheetMoving.value);
const canExpandSheet = computed(() => activeController.canExpandSheet.value);
const canCollapseSheet = computed(() => activeController.canCollapseSheet.value);

const rootStyle = computed(() => {
  if (!props.fitContent || measuredPartialHeightPx.value == null) {
    return undefined;
  }

  return { '--sheet-partial-height': `${measuredPartialHeightPx.value}px` };
});

let fitResizeObserver: ResizeObserver | null = null;

function measureFitContentHeight() {
  if (!props.fitContent || !fitContentInnerEl.value || !bodyEl.value) {
    return;
  }

  const bodyStyle = getComputedStyle(bodyEl.value);
  const paddingTop = parseFloat(bodyStyle.paddingTop) || 0;
  const paddingBottom = parseFloat(bodyStyle.paddingBottom) || 0;
  const headerHeight = headerRowEl.value?.offsetHeight || COLLAPSED_HEIGHT_PX;
  // Rahmen oben + unten (je 1px border)
  const targetHeight = Math.ceil(
    headerHeight +
      fitContentInnerEl.value.offsetHeight +
      paddingTop +
      paddingBottom +
      BORDER_ALLOWANCE_PX
  );

  if (targetHeight > 0) {
    measuredPartialHeightPx.value = Math.max(COLLAPSED_HEIGHT_PX, targetHeight);
  }

  isFitOverflowing.value =
    bodyEl.value.scrollHeight > bodyEl.value.clientHeight + OVERFLOW_EPSILON_PX;
}

function connectFitObserver() {
  fitResizeObserver?.disconnect();
  fitResizeObserver = null;

  if (!props.fitContent || !fitContentInnerEl.value || typeof ResizeObserver === 'undefined') {
    return;
  }

  fitResizeObserver = new ResizeObserver(() => {
    measureFitContentHeight();
  });
  fitResizeObserver.observe(fitContentInnerEl.value);

  if (bodyEl.value) {
    fitResizeObserver.observe(bodyEl.value);
  }
}

watch(
  [fitContentInnerEl, bodyEl, () => props.fitContent],
  () => {
    connectFitObserver();
    void nextTick(measureFitContentHeight);
  },
  { flush: 'post' }
);

onMounted(() => {
  if (props.fitContent) {
    connectFitObserver();
    void nextTick(measureFitContentHeight);
  }
});

onUpdated(() => {
  if (props.fitContent) {
    measureFitContentHeight();
  }
});

onBeforeUnmount(() => {
  fitResizeObserver?.disconnect();
  fitResizeObserver = null;
  activeController.sheetEl.value = null;
});

defineExpose({
  rootEl,
  bodyEl,
  sheetState: activeController.sheetState,
  stepSheet: activeController.stepSheet,
});
</script>

<template>
  <div
    ref="rootEl"
    class="bottom-sheet"
    :class="[
      overlay ? activeSheetState : null,
      {
        'is-overlay': overlay,
        'is-fixed': position === 'fixed',
        'is-absolute': position === 'absolute',
        'is-fit-content': fitContent,
        'is-fit-overflowing': fitContent && isFitOverflowing,
        dragging: activeDragging,
        'is-sheet-moving': activeMoving,
      },
    ]"
    :style="rootStyle"
  >
    <div
      ref="headerRowEl"
      class="sheet-handle-row"
      @pointerdown="activeController.onSheetDragStart"
    >
      <slot name="header-lead" />
      <div class="sheet-handle-actions">
        <slot name="header-actions" />
        <div v-if="showStepper" class="sheet-stepper">
          <IconButton
            variant="ghost"
            size="md"
            class="sheet-step-btn"
            :disabled="!canCollapseSheet"
            :icon="ACTION_ICONS.foldDown"
            :aria-label="collapseLabel"
            title="Runterschieben"
            @click="activeController.stepSheet(-1)"
          />
          <IconButton
            variant="ghost"
            size="md"
            class="sheet-step-btn"
            :disabled="!canExpandSheet"
            :icon="ACTION_ICONS.foldUp"
            :aria-label="expandLabel"
            title="Hochschieben"
            @click="activeController.stepSheet(1)"
          />
        </div>
      </div>
    </div>
    <div
      ref="bodyEl"
      class="bottom-sheet-body"
      :class="bodyClass"
      :inert="overlay && activeSheetState === 'collapsed'"
      @pointerdown="activeController.onSheetBodyPointerDown"
      @touchstart.passive="emit('body-touchstart', $event)"
      @wheel.passive="emit('body-wheel', $event)"
      @touchmove.passive="emit('body-touchmove', $event)"
    >
      <div v-if="fitContent" ref="fitContentInnerEl" class="bottom-sheet-fit-inner">
        <slot />
      </div>
      <slot v-else />
    </div>
  </div>
</template>

<style lang="scss" scoped>
/* Nicht-Overlay-Modus (z. B. Desktop-Sidebar in ExcursionsView): Header-Zeile ausblenden */
.bottom-sheet:not(.is-overlay) > .sheet-handle-row {
  display: none;
}

/* Bottom-Sheet mit variablen Raststufen – bewusst `height` statt `transform: translateY()`,
   um ein bekanntes Race mit Leaflet's ResizeObserver/invalidateSize() zu vermeiden. */
.bottom-sheet.is-overlay {
  --sheet-collapsed-height: 64px;
  --sheet-max-height: calc(100% - var(--app-header-height, 56px) - 8px);
  left: var(--space-4);
  right: var(--space-4);
  bottom: calc(var(--space-3) + var(--navbar-bottom-offset, 0px));
  pointer-events: auto;
  display: flex;
  flex-direction: column;
  background: transparent;
  @include concentric-parent(
    $radius: var(--radius-lg),
    $inset: var(--space-lg),
    $border: var(--border-width)
  );
  border: var(--border-width) solid var(--color-border);
  box-shadow: var(--shadow-md);
  height: min(46vh, var(--sheet-max-height));
  transition:
    height 0.3s cubic-bezier(0.32, 0.72, 0, 1),
    bottom 0.3s cubic-bezier(0.32, 0.72, 0, 1);
  overflow: hidden;
}

.bottom-sheet.is-overlay.is-fixed {
  position: fixed;
  --sheet-max-height: calc(
    100vh - var(--app-header-height, 56px) - var(--navbar-offset, 0px) - var(
        --navbar-bottom-offset,
        0px
      ) - var(--space-3) -
      8px
  );
  --sheet-max-height: calc(
    100dvh - var(--app-header-height, 56px) - var(--navbar-offset, 0px) - var(
        --navbar-bottom-offset,
        0px
      ) - var(--space-3) -
      8px
  );
}

.bottom-sheet.is-overlay.is-absolute {
  position: absolute;
}

.bottom-sheet.is-overlay::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  border-radius: inherit;
  corner-shape: inherit;
  background: var(--color-surface);
  backdrop-filter: none;
  transform: translateZ(0);
  transition: background-color var(--duration-fast) var(--ease-out);
}

.bottom-sheet.is-overlay::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 20;
  pointer-events: none;
  border-radius: inherit;
  corner-shape: inherit;
  box-shadow: inset 0 1px 0 var(--shadow-control-highlight);
}

.bottom-sheet.is-overlay.collapsed,
.bottom-sheet.is-overlay.partial {
  --color-divider-groove: var(--color-divider-groove-glass);
  --color-divider-highlight: var(--color-divider-highlight-glass);
  border-color: var(--color-surface-glass-border);
  box-shadow: var(--shadow-floating-island);
}

.bottom-sheet.is-overlay.collapsed::before,
.bottom-sheet.is-overlay.partial::before {
  background: var(--color-surface-glass);
  backdrop-filter: var(--backdrop-blur-md);
}

.bottom-sheet.is-overlay.collapsed {
  height: min(var(--sheet-collapsed-height), var(--sheet-max-height));
  border-radius: calc(var(--sheet-collapsed-height) / 2);
  corner-shape: round;
}

.bottom-sheet.is-overlay.is-fit-content.partial {
  height: min(var(--sheet-partial-height, 46vh), var(--sheet-max-height));
}

.bottom-sheet.is-overlay.full {
  left: 0;
  right: 0;
  bottom: 0;
  border-left: 0;
  border-right: 0;
  border-radius: var(--radius-lg-squircle) var(--radius-lg-squircle) 0 0;
  corner-shape: squircle;
  height: min(100vh, var(--sheet-max-height));
  height: min(100dvh, var(--sheet-max-height));
}

.bottom-sheet.is-overlay.dragging,
.bottom-sheet.is-overlay.dragging::before {
  transition: none;
}

.bottom-sheet.is-overlay.is-sheet-moving {
  contain: layout style;
}

.bottom-sheet.is-overlay.is-sheet-moving.partial {
  border-radius: var(--radius-lg);
  corner-shape: round;
}

.bottom-sheet.is-overlay.is-sheet-moving.full {
  border-radius: var(--radius-lg) var(--radius-lg) 0 0;
  corner-shape: round;
}

.bottom-sheet.is-overlay.is-sheet-moving.collapsed::before,
.bottom-sheet.is-overlay.is-sheet-moving.partial::before {
  background: var(--color-surface-glass-dense);
  backdrop-filter: none;
  transition: none;
}

.bottom-sheet.is-overlay:not(.is-fit-content).is-sheet-moving .bottom-sheet-body {
  flex: 0 0 auto;
  height: var(--sheet-body-frozen-height, calc(100dvh - var(--app-header-height, 56px) - 72px));
  overflow-y: hidden;
  contain: layout style paint;
  transform: translateZ(0);
  will-change: transform;
}

.sheet-handle-row {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding: var(--space-lg) var(--space-lg) var(--space-md);
  touch-action: none;
}

.bottom-sheet.is-overlay.collapsed .sheet-handle-row,
.bottom-sheet.is-overlay.is-fit-content .sheet-handle-row {
  height: calc(var(--sheet-collapsed-height) - 2 * var(--border-width, 1px));
  box-sizing: border-box;
  align-items: center;
  padding: 0 var(--space-md);
}

.sheet-handle-actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-shrink: 0;
  touch-action: none;

  :deep(button),
  :deep(.btn) {
    touch-action: none;
  }
}

.sheet-stepper {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  margin-left: var(--space-2);
}

.sheet-stepper:first-child {
  margin-left: 0;
}

.sheet-step-btn {
  flex-shrink: 0;
  position: relative;
}

.sheet-step-btn::after {
  content: '';
  position: absolute;
  top: 50%;
  left: 50%;
  width: 44px;
  height: 44px;
  transform: translate(-50%, -50%);
}

.bottom-sheet-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
}

.bottom-sheet.is-overlay.is-fit-content .bottom-sheet-body {
  padding: var(--space-xs) var(--space-lg) var(--space-lg);
}

.bottom-sheet.is-overlay.collapsed .bottom-sheet-body,
.bottom-sheet.is-overlay:not(.is-fit-content).partial .bottom-sheet-body {
  overflow-y: hidden;
  touch-action: none;

  :deep(*) {
    touch-action: none;
  }
}

.bottom-sheet.is-overlay.is-fit-content.partial:not(.is-fit-overflowing) .bottom-sheet-body {
  touch-action: none;

  :deep(*) {
    touch-action: none;
  }
}

.bottom-sheet.is-overlay.is-fit-content.partial.is-fit-overflowing .bottom-sheet-body {
  touch-action: pan-y;
}

@media (prefers-reduced-motion: reduce) {
  .bottom-sheet.is-overlay,
  .bottom-sheet.is-overlay::before {
    transition: none;
  }
}
</style>
