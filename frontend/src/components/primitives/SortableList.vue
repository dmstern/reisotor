<script setup lang="ts" generic="T">
import { computed, nextTick, onUnmounted, ref } from 'vue';
import { ACTION_ICONS } from '../../utils/actionIcons';
import { pinLeavingElementRect, type LeavingElementRect } from '../../utils/listTransition';
import AppIcon from '../AppIcon.vue';

const GRIP_ICON_SIZE = 15;
const DRAG_THRESHOLD_PX = 4;
const DRAG_OVERSHOOT_PX = 20;
const DEFAULT_ROW_GAP_PX = 6;
const DOWNWARD_CROSS_RATIO = 0.42;
const UPWARD_CROSS_RATIO = 0.58;
const SEAM_EDGE_OFFSET_PX = 8;
const INDICATOR_HALF_HEIGHT_PX = 2;
const JUST_MOVED_FLASH_MS = 520;
const LEAVE_COLLAPSE_TAIL_MS = 420;
const NUDGE_MAX_PX = 12;
const NUDGE_DECAY_PX = 3;

interface RowMetric {
  top: number;
  height: number;
}

interface ActiveDragState {
  fromIndex: number;
  targetIndex: number;
  seamIndex: number | null;
  originTop: number;
  originHeight: number;
  indicatorTop: number | null;
  rowOffsets: number[];
}

interface PointerSession {
  pointerId: number;
  fromIndex: number;
  startClientY: number;
  rowEl: HTMLElement;
  scrollEl: Element | null;
  initialScrollTop: number;
  metrics: RowMetric[];
  gap: number;
}

const props = withDefaults(
  defineProps<{
    items: T[];
    itemKey: (item: T, index: number) => string | number;
    itemLabel?: (item: T, index: number) => string;
    tag?: 'div' | 'ul';
    listClass?: string;
    rowClass?:
      | string
      | ((
          item: T,
          index: number
        ) => string | Record<string, boolean> | (string | Record<string, boolean>)[]);
    disabled?: boolean;
  }>(),
  {
    itemLabel: undefined,
    tag: 'div',
    listClass: undefined,
    rowClass: undefined,
    disabled: false,
  }
);

const emit = defineEmits<{
  (e: 'reorder', payload: { fromIndex: number; toIndex: number }): void;
}>();

const rowTag = computed(() => (props.tag === 'ul' ? 'li' : 'div'));
const isSortable = computed(() => !props.disabled && props.items.length >= 2);

const listWrapRef = ref<HTMLElement | null>(null);
const justMovedKey = ref<string | number | null>(null);
const activeDrag = ref<ActiveDragState | null>(null);
const liveAnnouncement = ref('');

let activeLeavingCount = 0;
let pointerSession: PointerSession | null = null;
let flashTimer: ReturnType<typeof setTimeout> | null = null;
let leaveCollapseTimer: ReturnType<typeof setTimeout> | null = null;
const pendingLeaveRects = new WeakMap<Element, LeavingElementRect>();

function resolveRowClass(item: T, index: number) {
  if (typeof props.rowClass === 'function') {
    return props.rowClass(item, index);
  }

  return props.rowClass;
}

function handleAriaLabel(item: T, index: number): string {
  const label = props.itemLabel?.(item, index);

  if (label) {
    return `${label} verschieben (Pfeiltasten hoch/runter)`;
  }

  return `Eintrag ${index + 1} verschieben (Pfeiltasten hoch/runter)`;
}

function announce(message: string) {
  liveAnnouncement.value = '';
  void nextTick(() => {
    liveAnnouncement.value = message;
  });
}

function triggerMovedFlash(key: string | number) {
  if (flashTimer !== null) {
    clearTimeout(flashTimer);
  }

  justMovedKey.value = key;
  flashTimer = setTimeout(() => {
    justMovedKey.value = null;
    flashTimer = null;
  }, JUST_MOVED_FLASH_MS);
}

function findScrollParent(el: HTMLElement): Element | null {
  let current: HTMLElement | null = el.parentElement;

  while (current) {
    const style = window.getComputedStyle(current);
    const overflowY = style.overflowY;

    if (
      (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') &&
      current.scrollHeight > current.clientHeight
    ) {
      return current;
    }

    current = current.parentElement;
  }

  return document.scrollingElement;
}

function queryRows(): HTMLElement[] {
  if (!listWrapRef.value) {
    return [];
  }

  return Array.from(
    listWrapRef.value.querySelectorAll<HTMLElement>('.sortable-row:not(.list-leave-active)')
  );
}

function prepareRemoveAt(index: number) {
  const wrapEl = listWrapRef.value;
  const rowElements = queryRows();
  const rowEl = rowElements[index];

  if (rowEl) {
    pendingLeaveRects.set(rowEl, {
      top: rowEl.offsetTop,
      left: rowEl.offsetLeft,
      width: rowEl.offsetWidth,
      height: rowEl.offsetHeight,
    });
  }

  if (!wrapEl) {
    return;
  }

  if (leaveCollapseTimer !== null) {
    clearTimeout(leaveCollapseTimer);
    leaveCollapseTimer = null;
  }

  wrapEl.style.height = `${wrapEl.offsetHeight}px`;
  wrapEl.classList.add('is-leaving-list');
}

function computeSeamAndTarget(
  metrics: RowMetric[],
  fromIndex: number,
  rawDeltaY: number
): { seamIndex: number | null; targetIndex: number } {
  const draggedCenter = metrics[fromIndex].top + metrics[fromIndex].height / 2 + rawDeltaY;

  if (rawDeltaY > 0) {
    let seam = fromIndex + 1;

    for (let i = fromIndex + 1; i < metrics.length; i++) {
      if (draggedCenter > metrics[i].top + metrics[i].height * DOWNWARD_CROSS_RATIO) {
        seam = i + 1;
      }
    }

    if (seam === fromIndex + 1) {
      return { seamIndex: null, targetIndex: fromIndex };
    }

    return { seamIndex: seam, targetIndex: seam - 1 };
  }

  if (rawDeltaY < 0) {
    let seam = fromIndex;

    for (let i = fromIndex - 1; i >= 0; i--) {
      if (draggedCenter < metrics[i].top + metrics[i].height * UPWARD_CROSS_RATIO) {
        seam = i;
      }
    }

    if (seam === fromIndex) {
      return { seamIndex: null, targetIndex: fromIndex };
    }

    return { seamIndex: seam, targetIndex: seam };
  }

  return { seamIndex: null, targetIndex: fromIndex };
}

function computeExactTargetOffset(
  metrics: RowMetric[],
  gap: number,
  fromIndex: number,
  targetIndex: number
): number {
  if (targetIndex === fromIndex) {
    return 0;
  }

  let offset = 0;

  if (targetIndex > fromIndex) {
    for (let i = fromIndex + 1; i <= targetIndex; i++) {
      offset += metrics[i].height + gap;
    }

    return offset;
  }

  for (let i = targetIndex; i < fromIndex; i++) {
    offset -= metrics[i].height + gap;
  }

  return offset;
}

function computePartedRowOffsets(options: {
  count: number;
  fromIndex: number;
  seamIndex: number | null;
  draggedDeltaY: number;
}): number[] {
  const { count, fromIndex, seamIndex, draggedDeltaY } = options;
  const offsets = new Array<number>(count).fill(0);
  offsets[fromIndex] = draggedDeltaY;

  if (seamIndex === null) {
    return offsets;
  }

  let distAbove = 0;

  for (let i = seamIndex - 1; i >= 0; i--) {
    if (i !== fromIndex) {
      offsets[i] = -Math.max(0, NUDGE_MAX_PX - distAbove * NUDGE_DECAY_PX);
      distAbove++;
    }
  }

  let distBelow = 0;

  for (let i = seamIndex; i < count; i++) {
    if (i !== fromIndex) {
      offsets[i] = Math.max(0, NUDGE_MAX_PX - distBelow * NUDGE_DECAY_PX);
      distBelow++;
    }
  }

  return offsets;
}

function findNeighborIndex(options: {
  start: number;
  step: -1 | 1;
  limit: number;
  skipIndex: number;
}): number {
  const { start, step, limit, skipIndex } = options;

  for (let i = start; step > 0 ? i <= limit : i >= limit; i += step) {
    if (i !== skipIndex) {
      return i;
    }
  }

  return -1;
}

function computeIndicatorTop(options: {
  metrics: RowMetric[];
  offsets: number[];
  fromIndex: number;
  seamIndex: number | null;
}): number | null {
  const { metrics, offsets, fromIndex, seamIndex } = options;

  if (seamIndex === null) {
    return null;
  }

  const prevIdx = findNeighborIndex({
    start: seamIndex - 1,
    step: -1,
    limit: 0,
    skipIndex: fromIndex,
  });
  const nextIdx = findNeighborIndex({
    start: seamIndex,
    step: 1,
    limit: metrics.length - 1,
    skipIndex: fromIndex,
  });

  if (prevIdx !== -1 && nextIdx !== -1) {
    const prevBottom = metrics[prevIdx].top + offsets[prevIdx] + metrics[prevIdx].height;
    const nextTop = metrics[nextIdx].top + offsets[nextIdx];
    return (prevBottom + nextTop) / 2 - INDICATOR_HALF_HEIGHT_PX;
  }

  if (nextIdx !== -1) {
    return metrics[nextIdx].top + offsets[nextIdx] - SEAM_EDGE_OFFSET_PX;
  }

  if (prevIdx !== -1) {
    return (
      metrics[prevIdx].top +
      offsets[prevIdx] +
      metrics[prevIdx].height +
      SEAM_EDGE_OFFSET_PX -
      INDICATOR_HALF_HEIGHT_PX * 2
    );
  }

  return null;
}

function detachWindowPointerListeners() {
  window.removeEventListener('pointermove', onWindowPointerMove);
  window.removeEventListener('pointerup', onWindowPointerUp);
  window.removeEventListener('pointercancel', onWindowPointerCancel);
  window.removeEventListener('keydown', onWindowKeyDown);
}

function releasePointerCaptureSafely(el: HTMLElement, pointerId: number) {
  if (el.hasPointerCapture?.(pointerId)) {
    el.releasePointerCapture(pointerId);
  }
}

function cancelActivePointerDrag(announceCancellation = false) {
  if (!pointerSession) {
    return;
  }

  releasePointerCaptureSafely(pointerSession.rowEl, pointerSession.pointerId);
  pointerSession = null;
  detachWindowPointerListeners();
  activeDrag.value = null;

  if (announceCancellation) {
    announce('Verschieben abgebrochen.');
  }
}

function onWindowKeyDown(event: KeyboardEvent) {
  if (event.key === 'Escape' && pointerSession) {
    event.preventDefault();
    cancelActivePointerDrag(true);
  }
}

function canStartRowPointerDrag(event: PointerEvent): boolean {
  if (props.disabled || event.button !== 0 || props.items.length < 2) {
    return false;
  }

  const target = event.target instanceof Element ? event.target : null;
  const isHandle = Boolean(target?.closest('.drag-handle'));

  if (!isHandle && target?.closest('button, a, input, select, textarea, label')) {
    return false;
  }

  if (event.pointerType && event.pointerType !== 'mouse' && !isHandle) {
    return false;
  }

  return true;
}

function onRowPointerDown(event: PointerEvent, index: number) {
  if (!canStartRowPointerDrag(event)) {
    return;
  }

  const rowElements = queryRows();
  const metrics = rowElements.map((el) => ({
    top: el.offsetTop,
    height: el.offsetHeight,
  }));

  if (!metrics[index]) {
    return;
  }

  const gap =
    metrics.length > 1
      ? Math.max(0, metrics[1].top - (metrics[0].top + metrics[0].height))
      : DEFAULT_ROW_GAP_PX;
  const rowEl = event.currentTarget as HTMLElement;
  const scrollEl = findScrollParent(rowEl);

  pointerSession = {
    pointerId: event.pointerId,
    fromIndex: index,
    startClientY: event.clientY,
    rowEl,
    scrollEl,
    initialScrollTop: scrollEl?.scrollTop ?? 0,
    metrics,
    gap,
  };

  window.addEventListener('pointermove', onWindowPointerMove, { passive: false });
  window.addEventListener('pointerup', onWindowPointerUp);
  window.addEventListener('pointercancel', onWindowPointerCancel);
  window.addEventListener('keydown', onWindowKeyDown);
}

function onWindowPointerMove(event: PointerEvent) {
  if (!pointerSession || event.pointerId !== pointerSession.pointerId) {
    return;
  }

  const scrollDelta = (pointerSession.scrollEl?.scrollTop ?? 0) - pointerSession.initialScrollTop;
  const rawDeltaY = event.clientY - pointerSession.startClientY + scrollDelta;

  if (!activeDrag.value) {
    if (Math.abs(rawDeltaY) < DRAG_THRESHOLD_PX) {
      return;
    }

    try {
      pointerSession.rowEl.setPointerCapture?.(event.pointerId);
    } catch {
      // Synthetischer oder bereits beendeter Pointer ohne aktiven Capture-Zustand
    }

    window.getSelection?.()?.removeAllRanges?.();
  }

  event.preventDefault();

  const { metrics, gap, fromIndex } = pointerSession;
  const minDelta = computeExactTargetOffset(metrics, gap, fromIndex, 0) - DRAG_OVERSHOOT_PX;
  const maxDelta =
    computeExactTargetOffset(metrics, gap, fromIndex, metrics.length - 1) + DRAG_OVERSHOOT_PX;
  const clampedDeltaY = Math.max(minDelta, Math.min(maxDelta, rawDeltaY));
  const { seamIndex, targetIndex } = computeSeamAndTarget(metrics, fromIndex, rawDeltaY);
  const rowOffsets = computePartedRowOffsets({
    count: metrics.length,
    fromIndex,
    seamIndex,
    draggedDeltaY: clampedDeltaY,
  });
  const indicatorTop = computeIndicatorTop({
    metrics,
    offsets: rowOffsets,
    fromIndex,
    seamIndex,
  });

  activeDrag.value = {
    fromIndex,
    targetIndex,
    seamIndex,
    originTop: metrics[fromIndex].top,
    originHeight: metrics[fromIndex].height,
    indicatorTop,
    rowOffsets,
  };
}

function commitReorder(fromIndex: number, targetIndex: number, restoreHandleFocus = false) {
  const movedItem = props.items[fromIndex];

  if (!movedItem || fromIndex === targetIndex) {
    return;
  }

  const movedKey = props.itemKey(movedItem, fromIndex);
  emit('reorder', { fromIndex, toIndex: targetIndex });
  triggerMovedFlash(movedKey);

  const label = props.itemLabel?.(movedItem, fromIndex) ?? `Eintrag ${fromIndex + 1}`;
  announce(`${label} auf Position ${targetIndex + 1} verschoben.`);

  if (restoreHandleFocus) {
    void nextTick(() => {
      const rows = queryRows();
      const targetRow = rows[targetIndex];
      targetRow?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
      const handle = targetRow?.querySelector<HTMLButtonElement>('.drag-handle');
      handle?.focus({ preventScroll: true });
    });
  }
}

function onWindowPointerUp(event: PointerEvent) {
  if (!pointerSession || event.pointerId !== pointerSession.pointerId) {
    return;
  }

  const session = pointerSession;
  pointerSession = null;
  detachWindowPointerListeners();
  releasePointerCaptureSafely(session.rowEl, event.pointerId);

  if (!activeDrag.value) {
    return;
  }

  const { fromIndex, targetIndex } = activeDrag.value;
  activeDrag.value = null;

  if (fromIndex !== targetIndex) {
    commitReorder(fromIndex, targetIndex);
  }
}

function onWindowPointerCancel(event: PointerEvent) {
  if (!pointerSession || event.pointerId !== pointerSession.pointerId) {
    return;
  }

  cancelActivePointerDrag(false);
}

function onHandleKeyDown(event: KeyboardEvent, index: number) {
  if (props.disabled || props.items.length < 2) {
    return;
  }

  let targetIndex: number | null = null;

  if (event.key === 'ArrowUp' && index > 0) {
    targetIndex = index - 1;
  } else if (event.key === 'ArrowDown' && index < props.items.length - 1) {
    targetIndex = index + 1;
  } else if (event.key === 'Home' && index > 0) {
    targetIndex = 0;
  } else if (event.key === 'End' && index < props.items.length - 1) {
    targetIndex = props.items.length - 1;
  }

  if (targetIndex === null) {
    return;
  }

  event.preventDefault();
  commitReorder(index, targetIndex, true);
}

function displayOrderNumber(index: number): number {
  if (!activeDrag.value) {
    return index + 1;
  }

  const { fromIndex, targetIndex } = activeDrag.value;

  if (index === fromIndex) {
    return targetIndex + 1;
  }

  if (targetIndex > fromIndex && index > fromIndex && index <= targetIndex) {
    return index;
  }

  if (targetIndex < fromIndex && index >= targetIndex && index < fromIndex) {
    return index + 2;
  }

  return index + 1;
}

function rowDynamicStyle(index: number): { transform: string } | undefined {
  if (!activeDrag.value) {
    return undefined;
  }

  const offset = activeDrag.value.rowOffsets[index] ?? 0;
  const isActivelyDragged = index === activeDrag.value.fromIndex;
  const scaleSuffix = isActivelyDragged ? ' scale(1.015)' : '';

  return {
    transform: `translate3d(0, ${offset}px, 0)${scaleSuffix}`,
  };
}

function resetLeaveWrapHeight() {
  leaveCollapseTimer = null;

  if (listWrapRef.value) {
    listWrapRef.value.classList.remove('is-leaving-list');
    listWrapRef.value.style.height = '';
  }
}

function onBeforeLeave(el: Element) {
  if (leaveCollapseTimer !== null) {
    clearTimeout(leaveCollapseTimer);
    leaveCollapseTimer = null;
  }

  activeLeavingCount++;

  const wrapEl = listWrapRef.value;
  const listEl = wrapEl?.querySelector<HTMLElement>('.sortable-list');
  const extraWrapHeight =
    wrapEl && listEl ? Math.max(0, wrapEl.offsetHeight - listEl.offsetHeight) : 0;

  if (wrapEl) {
    if (!wrapEl.style.height) {
      wrapEl.style.height = `${wrapEl.offsetHeight}px`;
    }

    wrapEl.classList.add('is-leaving-list');
  }

  const captured = pendingLeaveRects.get(el);
  pendingLeaveRects.delete(el);
  pinLeavingElementRect(el, captured);

  void nextTick(() => {
    const currentWrap = listWrapRef.value;
    const currentList = currentWrap?.querySelector<HTMLElement>('.sortable-list');

    if (!currentWrap || !currentList) {
      return;
    }

    void currentWrap.offsetHeight;
    const nextHeight = props.items.length > 0 ? currentList.offsetHeight + extraWrapHeight : 0;
    currentWrap.style.height = `${nextHeight}px`;
  });
}

function onAfterLeave() {
  activeLeavingCount = Math.max(0, activeLeavingCount - 1);

  if (activeLeavingCount > 0) {
    return;
  }

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  if (prefersReducedMotion) {
    resetLeaveWrapHeight();
    return;
  }

  leaveCollapseTimer = setTimeout(resetLeaveWrapHeight, LEAVE_COLLAPSE_TAIL_MS);
}

onUnmounted(() => {
  detachWindowPointerListeners();

  if (flashTimer !== null) {
    clearTimeout(flashTimer);
  }

  if (leaveCollapseTimer !== null) {
    clearTimeout(leaveCollapseTimer);
  }
});

defineExpose({
  triggerMovedFlash,
  prepareRemoveAt,
  displayOrderNumber,
});
</script>

<template>
  <div
    ref="listWrapRef"
    class="sortable-list-wrap"
    :class="{
      'is-dragging-list': !!activeDrag,
      'is-sortable': isSortable,
    }"
  >
    <div
      v-if="activeDrag"
      class="sortable-origin-footprint"
      :style="{
        height: `${activeDrag.originHeight}px`,
        transform: `translate3d(0, ${activeDrag.originTop}px, 0)`,
      }"
      aria-hidden="true"
    />
    <div
      v-if="activeDrag && activeDrag.indicatorTop !== null"
      class="sortable-drop-indicator"
      :style="{
        transform: `translate3d(0, ${activeDrag.indicatorTop}px, 0)`,
      }"
      aria-hidden="true"
    />
    <TransitionGroup
      :tag="tag"
      name="list"
      class="sortable-list"
      :class="listClass"
      @before-leave="onBeforeLeave"
      @after-leave="onAfterLeave"
      @leave-cancelled="onAfterLeave"
    >
      <component
        :is="rowTag"
        v-for="(item, index) in items"
        :key="itemKey(item, index)"
        class="sortable-row"
        :class="[
          resolveRowClass(item, index),
          {
            'is-dragging': activeDrag?.fromIndex === index,
            'is-shifting': !!activeDrag && activeDrag.fromIndex !== index,
            'is-just-moved': justMovedKey === itemKey(item, index),
          },
        ]"
        :style="rowDynamicStyle(index)"
        @pointerdown="onRowPointerDown($event, index)"
      >
        <button
          type="button"
          class="drag-handle"
          :disabled="disabled || items.length < 2"
          :aria-label="handleAriaLabel(item, index)"
          title="Zum Verschieben ziehen oder Pfeiltasten nutzen"
          @keydown="onHandleKeyDown($event, index)"
        >
          <AppIcon
            :icon="ACTION_ICONS.dragHandle"
            :size="GRIP_ICON_SIZE"
            group="actions"
            aria-hidden="true"
          />
        </button>
        <slot
          name="item"
          :item="item"
          :index="index"
          :is-dragging="activeDrag?.fromIndex === index"
          :display-index="displayOrderNumber(index)"
        />
      </component>
    </TransitionGroup>
    <span class="sortable-live-region" aria-live="polite" aria-atomic="true">
      {{ liveAnnouncement }}
    </span>
  </div>
</template>

<style scoped lang="scss">
.sortable-list-wrap {
  position: relative;
  padding: var(--space-2xs) 0;
  transition: height 0.52s cubic-bezier(0.22, 1, 0.36, 1) 0.24s;
}

.sortable-list-wrap:not(.is-leaving-list):has(> .sortable-list:empty) {
  display: none;
}

.sortable-list-wrap.is-dragging-list,
.sortable-list-wrap.is-dragging-list * {
  cursor: grabbing;
}

.sortable-origin-footprint {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  z-index: 0;
  border-radius: var(--radius-sm-squircle);
  corner-shape: squircle;
  border: 1px dashed var(--color-border-strong);
  background: color-mix(in srgb, var(--color-hover) 55%, transparent);
  opacity: 0.6;
  pointer-events: none;
  box-sizing: border-box;
}

.sortable-drop-indicator {
  position: absolute;
  top: 0;
  left: var(--space-2);
  right: var(--space-2);
  height: 4px;
  z-index: 15;
  border-radius: var(--radius-pill);
  background: var(--color-primary);
  box-shadow: 0 0 10px color-mix(in srgb, var(--color-primary) 55%, transparent);
  pointer-events: none;
  transition:
    transform 0.32s cubic-bezier(0.22, 1, 0.36, 1),
    opacity 0.2s ease;
}

.sortable-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-1-5);
  min-width: 0;
  position: relative;
}

.sortable-row {
  position: relative;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-1-5);
  min-height: 44px;
  padding: var(--space-1) var(--space-2);
  background: var(--color-surface);
  border: 1px solid var(--color-border-divider);
  border-radius: var(--radius-sm-squircle);
  corner-shape: squircle;
  cursor: default;
  min-width: 0;
  box-sizing: border-box;
  user-select: none;
  transition:
    background-color 0.2s ease,
    border-color 0.22s ease,
    box-shadow 0.22s ease;
}

.sortable-list-wrap.is-sortable .sortable-row {
  cursor: grab;
}

@include can-hover {
  .sortable-list-wrap.is-sortable:not(.is-dragging-list) .sortable-row:hover {
    border-color: var(--color-border-strong);
    background: var(--color-hover);
  }

  .sortable-list-wrap.is-sortable:not(.is-dragging-list)
    .sortable-row:hover
    .drag-handle:not(:disabled) {
    color: var(--color-primary);
    transform: scale(1.08);
  }
}

.sortable-list-wrap.is-dragging-list .sortable-row.is-dragging {
  z-index: 20;
  cursor: grabbing;
  border-color: var(--color-primary);
  background: color-mix(in srgb, var(--color-surface) 84%, transparent);
  backdrop-filter: blur(6px);
  opacity: 0.94;
  box-shadow:
    var(--shadow-lg),
    0 0 0 2px var(--color-primary-tint);
  transition:
    box-shadow 0.24s ease,
    border-color 0.24s ease,
    background-color 0.24s ease;
}

.sortable-row.is-shifting {
  z-index: 1;
  transition:
    transform 0.36s cubic-bezier(0.22, 1, 0.36, 1),
    background-color 0.2s ease,
    border-color 0.2s ease;
}

.sortable-row.is-just-moved {
  border-color: var(--color-primary);
  background: color-mix(in srgb, var(--color-primary-tint) 45%, var(--color-surface));
}

.sortable-row.list-move {
  z-index: 5;
  transition:
    transform 0.44s cubic-bezier(0.22, 1, 0.36, 1),
    opacity 0.28s ease;
}

.sortable-list-wrap.is-leaving-list .sortable-row.list-move {
  transition:
    transform 0.52s cubic-bezier(0.22, 1, 0.36, 1) 0.24s,
    opacity 0.36s ease 0.24s;
}

.sortable-row.list-enter-active {
  transition:
    opacity 0.34s cubic-bezier(0.22, 1, 0.36, 1),
    transform 0.38s cubic-bezier(0.22, 1, 0.36, 1);
}

.sortable-row.list-leave-active {
  position: absolute;
  z-index: 8;
  pointer-events: none;
  background: color-mix(in srgb, var(--color-surface) 78%, transparent);
  backdrop-filter: blur(4px);
  transition:
    opacity 0.36s cubic-bezier(0.22, 1, 0.36, 1),
    transform 0.38s cubic-bezier(0.22, 1, 0.36, 1);
}

.sortable-row.list-enter-from {
  opacity: 0;
  transform: translateY(-8px) scale(0.97);
}

.sortable-row.list-leave-to {
  opacity: 0;
  transform: translateX(48px) scale(0.96);
}

.drag-handle {
  appearance: none;
  @include touch-target(44px);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: var(--space-xs);
  margin: 0;
  border: none;
  background: transparent;
  box-shadow: none;
  border-radius: var(--radius-xs);
  color: var(--color-text-muted);
  flex-shrink: 0;
  cursor: grab;
  touch-action: none;
  user-select: none;
  transition:
    color 0.2s ease,
    transform 0.2s ease,
    background-color 0.15s ease;
}

.drag-handle:hover:not(:disabled),
.drag-handle:focus-visible:not(:disabled) {
  color: var(--color-primary);
  background: var(--color-primary-tint);
}

.drag-handle:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-primary));
  outline-offset: var(--focus-ring-offset, 2px);
}

.drag-handle:disabled {
  opacity: 0.4;
  cursor: default;
}

.sortable-live-region {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

@media (prefers-reduced-motion: reduce) {
  .sortable-list-wrap,
  .sortable-drop-indicator,
  .sortable-row,
  .sortable-row.is-shifting,
  .sortable-row.list-move,
  .sortable-list-wrap.is-leaving-list .sortable-row.list-move,
  .sortable-row.list-enter-active,
  .sortable-row.list-leave-active,
  .drag-handle {
    transition: none !important;
  }
}
</style>
