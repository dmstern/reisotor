import { computed, nextTick, onUnmounted, ref, watch, type Ref } from 'vue';
import { useDashboardConfigStore } from '../stores/dashboardConfig';
import { DASHBOARD_TILES } from '../utils/dashboardTiles';

const LONG_PRESS_DURATION_MS = 500;
const TOUCH_DRAG_HOLD_MS = 150;
const SCROLL_CANCEL_PX = 8;
const MOUSE_DRAG_THRESHOLD_PX = 6;
const DROP_SETTLE_DURATION_MS = 300;
const JUST_MOVED_FLASH_MS = 520;
const CLICK_SUPPRESS_MS = 400;
const HAPTIC_VIBRATE_MS = 15;
const DRAG_LIFT_SCALE = 1.04;
const CENTER_DIVISOR = 2;

export interface DropSlotRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface LocalBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface TileSlotSnapshot {
  key: string;
  index: number;
  left: number;
  top: number;
  width: number;
  height: number;
}

interface ActiveDragState {
  phase: 'dragging' | 'dropping';
  commitOnFinish: boolean;
  fromKey: string;
  fromIndex: number;
  targetKey: string;
  targetIndex: number;
  offsetX: number;
  offsetY: number;
  tileOffsets: Record<string, { x: number; y: number }>;
  dropSlot: DropSlotRect;
}

interface PointerSession {
  mode: 'long-press' | 'drag-pending' | 'dragging';
  pointerId: number;
  pointerType: string;
  fromKey: string;
  fromIndex: number;
  currentTargetIndex: number;
  startClientX: number;
  startClientY: number;
  grabOffsetX: number;
  grabOffsetY: number;
  sourceEl: HTMLElement;
  timer: ReturnType<typeof setTimeout> | null;
  snapshots: TileSlotSnapshot[];
  weatherBox: LocalBox | null;
}

export interface UseDashboardCustomizeOptions {
  gridEl: Ref<HTMLElement | null>;
  isGuestView: Ref<boolean>;
  doneButtonEl?: Ref<HTMLElement | null>;
}

function getTileLabel(key: string): string {
  return DASHBOARD_TILES.find((tile) => tile.key === key)?.label ?? key;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function useDashboardCustomize(options: UseDashboardCustomizeOptions) {
  const dashboardConfig = useDashboardConfigStore();
  const isCustomizing = ref(false);
  const activeDrag = ref<ActiveDragState | null>(null);
  const isCommittingDrop = ref(false);
  const justMovedKey = ref<string | null>(null);
  const liveAnnouncement = ref('');

  const isDragTransitionSuspended = computed(
    () => activeDrag.value !== null || isCommittingDrop.value
  );
  const isDropping = computed(() => activeDrag.value?.phase === 'dropping');

  let pointerSession: PointerSession | null = null;
  let flashTimer: ReturnType<typeof setTimeout> | null = null;
  let dropSettleTimer: ReturnType<typeof setTimeout> | null = null;
  let suppressClickTimer: ReturnType<typeof setTimeout> | null = null;
  let cancelCommitRelease: (() => void) | null = null;
  let lastPointerClientX = 0;
  let lastPointerClientY = 0;

  function announce(message: string) {
    liveAnnouncement.value = '';
    void nextTick(() => {
      liveAnnouncement.value = message;
    });
  }

  function triggerMovedFlash(key: string) {
    if (flashTimer !== null) {
      clearTimeout(flashTimer);
    }

    justMovedKey.value = key;
    flashTimer = setTimeout(() => {
      justMovedKey.value = null;
      flashTimer = null;
    }, JUST_MOVED_FLASH_MS);
  }

  function clearDropSettleTimer() {
    if (dropSettleTimer !== null) {
      clearTimeout(dropSettleTimer);
      dropSettleTimer = null;
    }
  }

  function clearCommitRelease() {
    if (cancelCommitRelease) {
      cancelCommitRelease();
      cancelCommitRelease = null;
    }
  }

  function clearSessionTimer() {
    if (pointerSession?.timer !== null && pointerSession?.timer !== undefined) {
      clearTimeout(pointerSession.timer);
      pointerSession.timer = null;
    }
  }

  function detachWindowPointerListeners() {
    window.removeEventListener('pointermove', onWindowPointerMove);
    window.removeEventListener('pointerup', onWindowPointerUp);
    window.removeEventListener('pointercancel', onWindowPointerCancel);
    window.removeEventListener('touchmove', onWindowTouchMove);
    window.removeEventListener('scroll', onWindowScroll, true);
  }

  function onWindowTouchMove(event: TouchEvent) {
    if (pointerSession?.mode === 'dragging' && event.cancelable) {
      event.preventDefault();
    }
  }

  function releasePointerCaptureSafely(el: HTMLElement, pointerId: number) {
    if (el.hasPointerCapture?.(pointerId)) {
      try {
        el.releasePointerCapture(pointerId);
      } catch {
        // ignore
      }
    }
  }

  function endPointerSession() {
    if (!pointerSession) {
      return;
    }

    clearSessionTimer();
    releasePointerCaptureSafely(pointerSession.sourceEl, pointerSession.pointerId);
    pointerSession = null;
    detachWindowPointerListeners();
  }

  function measureGridLayout(): { snapshots: TileSlotSnapshot[]; weatherBox: LocalBox | null } {
    const gridEl = options.gridEl.value;

    if (!gridEl) {
      return { snapshots: [], weatherBox: null };
    }

    const elements = Array.from(gridEl.querySelectorAll<HTMLElement>('[data-dashboard-tile-key]'));
    const snapshots: TileSlotSnapshot[] = [];

    for (const el of elements) {
      const key = el.dataset.dashboardTileKey ?? '';

      if (!key) {
        continue;
      }

      snapshots.push({
        key,
        index: snapshots.length,
        left: el.offsetLeft,
        top: el.offsetTop,
        width: el.offsetWidth,
        height: el.offsetHeight,
      });
    }

    const weatherEl = gridEl.querySelector<HTMLElement>('.weather-grid-slot');
    const weatherBox: LocalBox | null = weatherEl
      ? {
          left: weatherEl.offsetLeft,
          top: weatherEl.offsetTop,
          right: weatherEl.offsetLeft + weatherEl.offsetWidth,
          bottom: weatherEl.offsetTop + weatherEl.offsetHeight,
        }
      : null;

    return { snapshots, weatherBox };
  }

  function findTargetIndex(
    cardCenterX: number,
    cardCenterY: number,
    session: PointerSession
  ): number {
    const { snapshots, weatherBox, currentTargetIndex } = session;

    if (snapshots.length === 0) {
      return currentTargetIndex;
    }

    // 1. Direkter Treffer auf einem festen Grid-Slot (immun gegen Transforms & Wackel-Animation).
    for (const entry of snapshots) {
      if (
        cardCenterX >= entry.left &&
        cardCenterX <= entry.left + entry.width &&
        cardCenterY >= entry.top &&
        cardCenterY <= entry.top + entry.height
      ) {
        return entry.index;
      }
    }

    // 2. Wetter-Widget als Deadzone: beim Überfahren nicht wild in Zeile 3 springen.
    if (
      weatherBox &&
      cardCenterX >= weatherBox.left &&
      cardCenterX <= weatherBox.right &&
      cardCenterY >= weatherBox.top &&
      cardCenterY <= weatherBox.bottom
    ) {
      return currentTargetIndex;
    }

    // 3. Bereiche außerhalb der obersten / untersten Zeile sauber auf Anfang / Ende klemmen.
    const first = snapshots[0];
    const last = snapshots[snapshots.length - 1];

    if (
      cardCenterY > last.top + last.height ||
      (cardCenterY >= last.top && cardCenterX > last.left + last.width)
    ) {
      return snapshots.length - 1;
    }

    if (cardCenterY < first.top) {
      return 0;
    }

    // 4. In Zwischenräumen (Spalten-/Zeilen-Gap) letzte Zielposition halten (kein Flackern).
    return currentTargetIndex;
  }

  function computeSiblingOffsets(
    snapshots: TileSlotSnapshot[],
    fromIndex: number,
    targetIndex: number
  ): Record<string, { x: number; y: number }> {
    const offsets: Record<string, { x: number; y: number }> = {};

    if (targetIndex === fromIndex) {
      return offsets;
    }

    // Apple-Prinzip: Die gezogene Kachel verlässt ihren Slot (fromIndex) und macht Platz.
    // Bewegt sich die Kachel nach rechts/unten (targetIndex > fromIndex), rücken alle Kacheln
    // dazwischen (fromIndex + 1 .. targetIndex) um einen Slot nach links/oben (j -> j - 1).
    // Bewegt sie sich nach links/oben (targetIndex < fromIndex), rücken alle Kacheln
    // dazwischen (targetIndex .. fromIndex - 1) um einen Slot nach rechts/unten (j -> j + 1).
    if (targetIndex > fromIndex) {
      for (let j = fromIndex + 1; j <= targetIndex; j++) {
        offsets[snapshots[j].key] = {
          x: snapshots[j - 1].left - snapshots[j].left,
          y: snapshots[j - 1].top - snapshots[j].top,
        };
      }

      return offsets;
    }

    for (let j = targetIndex; j < fromIndex; j++) {
      offsets[snapshots[j].key] = {
        x: snapshots[j + 1].left - snapshots[j].left,
        y: snapshots[j + 1].top - snapshots[j].top,
      };
    }

    return offsets;
  }

  function buildActiveDragState(
    session: PointerSession,
    clientX: number,
    clientY: number
  ): ActiveDragState | null {
    const fromSlot = session.snapshots[session.fromIndex];
    const gridEl = options.gridEl.value;

    if (!fromSlot || !gridEl) {
      return null;
    }

    lastPointerClientX = clientX;
    lastPointerClientY = clientY;

    const gridRect = gridEl.getBoundingClientRect();
    const dragLeft = clientX - gridRect.left - session.grabOffsetX;
    const dragTop = clientY - gridRect.top - session.grabOffsetY;
    const offsetX = dragLeft - fromSlot.left;
    const offsetY = dragTop - fromSlot.top;
    const cardCenterX = dragLeft + fromSlot.width / CENTER_DIVISOR;
    const cardCenterY = dragTop + fromSlot.height / CENTER_DIVISOR;
    const targetIndex = findTargetIndex(cardCenterX, cardCenterY, session);
    session.currentTargetIndex = targetIndex;
    const targetSlot = session.snapshots[targetIndex] ?? fromSlot;

    return {
      phase: 'dragging',
      commitOnFinish: false,
      fromKey: session.fromKey,
      fromIndex: session.fromIndex,
      targetKey: targetSlot.key,
      targetIndex: targetSlot.index,
      offsetX,
      offsetY,
      tileOffsets: computeSiblingOffsets(session.snapshots, session.fromIndex, targetSlot.index),
      dropSlot: {
        left: targetSlot.left,
        top: targetSlot.top,
        width: targetSlot.width,
        height: targetSlot.height,
      },
    };
  }

  function scheduleCommitRelease() {
    clearCommitRelease();
    let cancelled = false;
    let raf1: number | null = null;
    let raf2: number | null = null;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

    const release = () => {
      if (!cancelled) {
        isCommittingDrop.value = false;
        cancelCommitRelease = null;
      }
    };

    cancelCommitRelease = () => {
      cancelled = true;

      if (raf1 !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(raf1);
      }

      if (raf2 !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(raf2);
      }

      if (fallbackTimer !== null) {
        clearTimeout(fallbackTimer);
      }
    };

    void nextTick(() => {
      if (cancelled) {
        return;
      }

      if (typeof requestAnimationFrame === 'function') {
        raf1 = requestAnimationFrame(() => {
          raf1 = null;

          if (cancelled) {
            return;
          }

          raf2 = requestAnimationFrame(() => {
            raf2 = null;
            release();
          });
        });
      } else {
        fallbackTimer = setTimeout(() => {
          fallbackTimer = null;
          release();
        }, 0);
      }
    });
  }

  function finalizePendingDrop() {
    clearDropSettleTimer();
    clearCommitRelease();

    const pending = activeDrag.value;

    if (!pending) {
      return;
    }

    isCommittingDrop.value = true;

    if (pending.commitOnFinish && pending.fromKey !== pending.targetKey) {
      dashboardConfig.moveKeyToKey(pending.fromKey, pending.targetKey);
      const visibleKeys = dashboardConfig.entries.filter((e) => e.visible).map((e) => e.key);
      const newPos = visibleKeys.indexOf(pending.fromKey) + 1;
      announce(`${getTileLabel(pending.fromKey)} auf Position ${newPos} verschoben.`);
    }

    activeDrag.value = null;
    scheduleCommitRelease();
  }

  function startDropSettlement(
    session: PointerSession,
    currentDrag: ActiveDragState,
    commit: boolean
  ) {
    clearDropSettleTimer();
    const fromSlot = session.snapshots[session.fromIndex];

    if (!fromSlot) {
      activeDrag.value = null;
      return;
    }

    const finalSlot = commit ? (session.snapshots[currentDrag.targetIndex] ?? fromSlot) : fromSlot;
    const dropOffsetX = finalSlot.left - fromSlot.left;
    const dropOffsetY = finalSlot.top - fromSlot.top;

    activeDrag.value = {
      ...currentDrag,
      phase: 'dropping',
      commitOnFinish: commit,
      targetKey: finalSlot.key,
      targetIndex: finalSlot.index,
      offsetX: dropOffsetX,
      offsetY: dropOffsetY,
      tileOffsets: commit ? currentDrag.tileOffsets : {},
      dropSlot: {
        left: finalSlot.left,
        top: finalSlot.top,
        width: finalSlot.width,
        height: finalSlot.height,
      },
    };

    if (prefersReducedMotion()) {
      finalizePendingDrop();
      return;
    }

    dropSettleTimer = setTimeout(() => {
      finalizePendingDrop();
    }, DROP_SETTLE_DURATION_MS);
  }

  function cancelDrag(announceCancellation = false) {
    const session = pointerSession;
    const currentDrag = activeDrag.value;
    endPointerSession();

    if (currentDrag && currentDrag.phase === 'dragging' && session) {
      startDropSettlement(session, currentDrag, false);

      if (announceCancellation) {
        announce('Verschieben abgebrochen.');
      }

      return;
    }

    if (currentDrag && currentDrag.phase === 'dropping') {
      finalizePendingDrop();
      return;
    }

    if (activeDrag.value) {
      activeDrag.value = null;

      if (announceCancellation) {
        announce('Verschieben abgebrochen.');
      }
    }
  }

  function activateDragging(clientX: number, clientY: number) {
    if (!pointerSession) {
      return;
    }

    clearSessionTimer();

    if (activeDrag.value?.phase === 'dropping') {
      finalizePendingDrop();
    }

    clearCommitRelease();
    isCommittingDrop.value = false;

    const { snapshots, weatherBox } = measureGridLayout();
    const fromIndex = snapshots.findIndex((entry) => entry.key === pointerSession?.fromKey);
    const fromSlot = snapshots[fromIndex];
    const gridEl = options.gridEl.value;

    if (!fromSlot || !gridEl) {
      endPointerSession();
      return;
    }

    const gridRect = gridEl.getBoundingClientRect();
    pointerSession.mode = 'dragging';
    pointerSession.snapshots = snapshots;
    pointerSession.weatherBox = weatherBox;
    pointerSession.fromIndex = fromIndex;
    pointerSession.currentTargetIndex = fromIndex;
    pointerSession.grabOffsetX = clamp(
      pointerSession.startClientX - gridRect.left - fromSlot.left,
      0,
      fromSlot.width
    );
    pointerSession.grabOffsetY = clamp(
      pointerSession.startClientY - gridRect.top - fromSlot.top,
      0,
      fromSlot.height
    );

    try {
      pointerSession.sourceEl.setPointerCapture?.(pointerSession.pointerId);
    } catch {
      // Synthetischer oder bereits beendeter Pointer ohne aktiven Capture-Zustand
    }

    window.getSelection?.()?.removeAllRanges?.();

    activeDrag.value = buildActiveDragState(pointerSession, clientX, clientY);
  }

  function onWindowScroll() {
    if (!pointerSession) {
      return;
    }

    if (pointerSession.mode !== 'dragging') {
      endPointerSession();
      return;
    }

    // Beim Scrollen während aktivem Drag Position & Treffer-Slot live nachführen.
    activeDrag.value = buildActiveDragState(pointerSession, lastPointerClientX, lastPointerClientY);
  }

  function onWindowPointerMove(event: PointerEvent) {
    if (!pointerSession || event.pointerId !== pointerSession.pointerId) {
      return;
    }

    const dx = event.clientX - pointerSession.startClientX;
    const dy = event.clientY - pointerSession.startClientY;
    const distance = Math.hypot(dx, dy);

    if (pointerSession.mode === 'long-press') {
      if (distance > SCROLL_CANCEL_PX) {
        endPointerSession();
      }

      return;
    }

    if (pointerSession.mode === 'drag-pending') {
      if (pointerSession.pointerType === 'mouse') {
        if (distance >= MOUSE_DRAG_THRESHOLD_PX) {
          event.preventDefault();
          activateDragging(event.clientX, event.clientY);
        }
      } else if (distance > SCROLL_CANCEL_PX) {
        endPointerSession();
      }

      return;
    }

    event.preventDefault();
    activeDrag.value = buildActiveDragState(pointerSession, event.clientX, event.clientY);
  }

  function onWindowPointerUp(event: PointerEvent) {
    if (!pointerSession || event.pointerId !== pointerSession.pointerId) {
      return;
    }

    const session = pointerSession;
    const currentDrag = activeDrag.value;
    endPointerSession();

    if (session.mode === 'dragging' && currentDrag) {
      startDropSettlement(session, currentDrag, true);
    }
  }

  function onWindowPointerCancel(event: PointerEvent) {
    if (!pointerSession || event.pointerId !== pointerSession.pointerId) {
      return;
    }

    cancelDrag(false);
  }

  function onGlobalKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Escape') {
      return;
    }

    if (activeDrag.value?.phase === 'dragging') {
      event.preventDefault();
      cancelDrag(true);
      return;
    }

    if (activeDrag.value?.phase === 'dropping') {
      event.preventDefault();
      finalizePendingDrop();
      return;
    }

    if (isCustomizing.value) {
      event.preventDefault();
      stopCustomizing();
    }
  }

  function onGlobalClickCapture(event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
  }

  function suppressNextClicks() {
    if (suppressClickTimer === null) {
      window.addEventListener('click', onGlobalClickCapture, true);
    } else {
      clearTimeout(suppressClickTimer);
    }

    suppressClickTimer = setTimeout(() => {
      suppressClickTimer = null;
      window.removeEventListener('click', onGlobalClickCapture, true);
    }, CLICK_SUPPRESS_MS);
  }

  function enterCustomizing(triggerVibrate = false) {
    if (options.isGuestView.value || isCustomizing.value) {
      return;
    }

    isCustomizing.value = true;

    if (triggerVibrate && typeof navigator !== 'undefined') {
      navigator.vibrate?.(HAPTIC_VIBRATE_MS);
    }

    announce('Anpassen-Modus aktiviert. Kacheln ziehen oder mit Pfeiltasten verschieben.');
  }

  function stopCustomizing() {
    if (activeDrag.value?.phase === 'dropping') {
      finalizePendingDrop();
    } else {
      cancelDrag(false);
    }

    if (!isCustomizing.value) {
      return;
    }

    isCustomizing.value = false;
    announce('Anpassen-Modus beendet.');
  }

  function toggleCustomizing() {
    if (isCustomizing.value) {
      stopCustomizing();
    } else {
      enterCustomizing(false);
    }
  }

  function onTilePointerDown(key: string, event: PointerEvent) {
    if (options.isGuestView.value || event.button !== 0) {
      return;
    }

    const target = event.target instanceof Element ? event.target : null;

    if (target?.closest('.tile-hide-btn')) {
      return;
    }

    if (activeDrag.value?.phase === 'dropping') {
      finalizePendingDrop();
    }

    endPointerSession();

    const sourceEl = event.currentTarget as HTMLElement;
    const isHandle = Boolean(target?.closest('.tile-drag-handle'));

    if (!isCustomizing.value) {
      const session: PointerSession = {
        mode: 'long-press',
        pointerId: event.pointerId,
        pointerType: event.pointerType || 'mouse',
        fromKey: key,
        fromIndex: -1,
        currentTargetIndex: -1,
        startClientX: event.clientX,
        startClientY: event.clientY,
        grabOffsetX: 0,
        grabOffsetY: 0,
        sourceEl,
        timer: null,
        snapshots: [],
        weatherBox: null,
      };
      session.timer = setTimeout(() => {
        if (pointerSession !== session) {
          return;
        }

        endPointerSession();
        suppressNextClicks();
        enterCustomizing(true);
      }, LONG_PRESS_DURATION_MS);

      pointerSession = session;
      window.addEventListener('pointermove', onWindowPointerMove);
      window.addEventListener('pointerup', onWindowPointerUp);
      window.addEventListener('pointercancel', onWindowPointerCancel);
      window.addEventListener('scroll', onWindowScroll, true);
      return;
    }

    const session: PointerSession = {
      mode: 'drag-pending',
      pointerId: event.pointerId,
      pointerType: event.pointerType || 'mouse',
      fromKey: key,
      fromIndex: -1,
      currentTargetIndex: -1,
      startClientX: event.clientX,
      startClientY: event.clientY,
      grabOffsetX: 0,
      grabOffsetY: 0,
      sourceEl,
      timer: null,
      snapshots: [],
      weatherBox: null,
    };
    pointerSession = session;
    window.addEventListener('pointermove', onWindowPointerMove, { passive: false });
    window.addEventListener('pointerup', onWindowPointerUp);
    window.addEventListener('pointercancel', onWindowPointerCancel);
    window.addEventListener('touchmove', onWindowTouchMove, { passive: false });
    window.addEventListener('scroll', onWindowScroll, true);

    if (session.pointerType !== 'mouse' && isHandle) {
      event.preventDefault();
      activateDragging(event.clientX, event.clientY);
      return;
    }

    if (session.pointerType !== 'mouse') {
      session.timer = setTimeout(() => {
        if (pointerSession !== session || session.mode !== 'drag-pending') {
          return;
        }

        if (typeof navigator !== 'undefined') {
          navigator.vibrate?.(HAPTIC_VIBRATE_MS);
        }

        activateDragging(session.startClientX, session.startClientY);
      }, TOUCH_DRAG_HOLD_MS);
    }
  }

  function focusTile(key: string) {
    void nextTick(() => {
      const el = options.gridEl.value?.querySelector<HTMLElement>(
        `[data-dashboard-tile-key="${key}"]`
      );
      el?.focus({ preventScroll: true });
    });
  }

  function hideTile(key: string, restoreFocus = false) {
    const visibleBefore = dashboardConfig.entries.filter((e) => e.visible).map((e) => e.key);
    const prevIdx = visibleBefore.indexOf(key);
    dashboardConfig.setVisible(key, false);
    announce(`${getTileLabel(key)} ausgeblendet.`);

    if (!restoreFocus) {
      return;
    }

    const remaining = visibleBefore.filter((k) => k !== key);
    const nextKey = remaining[Math.min(prevIdx, remaining.length - 1)];

    if (nextKey) {
      focusTile(nextKey);
    } else {
      void nextTick(() => options.doneButtonEl?.value?.focus?.());
    }
  }

  function onTileKeyDown(key: string, event: KeyboardEvent) {
    if (!isCustomizing.value) {
      return;
    }

    const target = event.target instanceof Element ? event.target : null;

    if (target?.closest('.tile-hide-btn')) {
      return;
    }

    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      hideTile(key, true);
      return;
    }

    let moved = false;

    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      moved = dashboardConfig.moveVisibleKeyBy(key, -1);
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      moved = dashboardConfig.moveVisibleKeyBy(key, 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      moved = dashboardConfig.moveVisibleKeyToEdge(key, 'start');
    } else if (event.key === 'End') {
      event.preventDefault();
      moved = dashboardConfig.moveVisibleKeyToEdge(key, 'end');
    }

    if (!moved) {
      return;
    }

    triggerMovedFlash(key);
    const visibleKeys = dashboardConfig.entries.filter((e) => e.visible).map((e) => e.key);
    const newPos = visibleKeys.indexOf(key) + 1;
    announce(`${getTileLabel(key)} auf Position ${newPos} verschoben.`);
    focusTile(key);
  }

  function getDragTransform(key: string): string | undefined {
    if (!activeDrag.value) {
      return undefined;
    }

    if (activeDrag.value.fromKey === key) {
      if (activeDrag.value.phase === 'dragging') {
        return `translate3d(${activeDrag.value.offsetX}px, ${activeDrag.value.offsetY}px, 0) scale(${DRAG_LIFT_SCALE})`;
      }

      return `translate3d(${activeDrag.value.offsetX}px, ${activeDrag.value.offsetY}px, 0) scale(1)`;
    }

    const shift = activeDrag.value.tileOffsets[key];

    if (shift && (shift.x !== 0 || shift.y !== 0)) {
      return `translate3d(${shift.x}px, ${shift.y}px, 0)`;
    }

    return undefined;
  }

  function isDraggingTile(key: string): boolean {
    return activeDrag.value?.phase === 'dragging' && activeDrag.value.fromKey === key;
  }

  function isDroppingTile(key: string): boolean {
    return activeDrag.value?.phase === 'dropping' && activeDrag.value.fromKey === key;
  }

  function isShiftingTile(key: string): boolean {
    return Boolean(activeDrag.value) && activeDrag.value?.fromKey !== key;
  }

  const dropSlot = computed<DropSlotRect | null>(() => activeDrag.value?.dropSlot ?? null);

  watch(isCustomizing, (active) => {
    if (active) {
      window.addEventListener('keydown', onGlobalKeyDown);
    } else {
      window.removeEventListener('keydown', onGlobalKeyDown);
    }
  });

  watch(options.isGuestView, (guest) => {
    if (guest && isCustomizing.value) {
      stopCustomizing();
    }
  });

  onUnmounted(() => {
    endPointerSession();
    clearDropSettleTimer();
    clearCommitRelease();
    window.removeEventListener('keydown', onGlobalKeyDown);

    if (suppressClickTimer !== null) {
      clearTimeout(suppressClickTimer);
      suppressClickTimer = null;
    }

    window.removeEventListener('click', onGlobalClickCapture, true);

    if (flashTimer !== null) {
      clearTimeout(flashTimer);
    }
  });

  return {
    isCustomizing,
    activeDrag,
    isDropping,
    isDragTransitionSuspended,
    isCommittingDrop,
    dropSlot,
    justMovedKey,
    liveAnnouncement,
    announce,
    enterCustomizing,
    stopCustomizing,
    toggleCustomizing,
    onTilePointerDown,
    onTileKeyDown,
    hideTile,
    getDragTransform,
    isDraggingTile,
    isDroppingTile,
    isShiftingTile,
  };
}
