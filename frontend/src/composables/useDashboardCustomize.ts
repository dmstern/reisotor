import { computed, nextTick, onUnmounted, ref, watch, type Ref } from 'vue';
import { useDashboardConfigStore } from '../stores/dashboardConfig';
import { DASHBOARD_TILES } from '../utils/dashboardTiles';

const LONG_PRESS_DURATION_MS = 500;
const SETTLE_DURATION_MS = 340;
const SETTLE_CLEANUP_BUFFER_MS = 20;
const SETTLE_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';
const TOUCH_DRAG_HOLD_MS = 150;
const SCROLL_CANCEL_PX = 8;
const MOUSE_DRAG_THRESHOLD_PX = 6;
const JUST_MOVED_FLASH_MS = 520;
const CLICK_SUPPRESS_MS = 400;
const HAPTIC_VIBRATE_MS = 15;

export interface DropSlotRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface ActiveDragState {
  fromKey: string;
  fromIndex: number;
  targetKey: string;
  targetIndex: number;
  offsetX: number;
  offsetY: number;
  tileOffsets: Record<string, { x: number; y: number }>;
  dropSlot: DropSlotRect;
}

interface TileSlotSnapshot {
  key: string;
  index: number;
  rect: DOMRect;
  left: number;
  top: number;
  width: number;
  height: number;
}

interface PointerSession {
  mode: 'long-press' | 'drag-pending' | 'dragging';
  pointerId: number;
  pointerType: string;
  fromKey: string;
  fromIndex: number;
  startClientX: number;
  startClientY: number;
  initialScrollX: number;
  initialScrollY: number;
  sourceEl: HTMLElement;
  timer: ReturnType<typeof setTimeout> | null;
  snapshots: TileSlotSnapshot[];
}

export interface UseDashboardCustomizeOptions {
  gridEl: Ref<HTMLElement | null>;
  isGuestView: Ref<boolean>;
  doneButtonEl?: Ref<HTMLElement | null>;
}

function getTileLabel(key: string): string {
  return DASHBOARD_TILES.find((tile) => tile.key === key)?.label ?? key;
}

function setTileTransformImmediate(el: HTMLElement, transform: string) {
  el.style.transition = 'none';
  el.style.transform = transform;
}

function clearTileTransformImmediate(el: HTMLElement) {
  el.style.transition = '';
  el.style.transform = '';
}

export function useDashboardCustomize(options: UseDashboardCustomizeOptions) {
  const dashboardConfig = useDashboardConfigStore();
  const isCustomizing = ref(false);
  const activeDrag = ref<ActiveDragState | null>(null);
  const settlingKey = ref<string | null>(null);
  const justMovedKey = ref<string | null>(null);
  const liveAnnouncement = ref('');

  let pointerSession: PointerSession | null = null;
  let flashTimer: ReturnType<typeof setTimeout> | null = null;
  let settleTimer: ReturnType<typeof setTimeout> | null = null;
  let suppressClickTimer: ReturnType<typeof setTimeout> | null = null;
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

  function clearSettleTimer() {
    if (settleTimer !== null) {
      clearTimeout(settleTimer);
      settleTimer = null;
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

  function cancelDrag(announceCancellation = false) {
    const session = pointerSession;
    const currentDrag = activeDrag.value;
    endPointerSession();

    if (currentDrag && session?.mode === 'dragging') {
      void settleDraggedTile(session, currentDrag, false);

      if (announceCancellation) {
        announce('Verschieben abgebrochen.');
      }

      return;
    }

    if (activeDrag.value) {
      activeDrag.value = null;

      if (announceCancellation) {
        announce('Verschieben abgebrochen.');
      }
    }
  }

  function measureTileSnapshots(): TileSlotSnapshot[] {
    if (!options.gridEl.value) {
      return [];
    }

    const elements = Array.from(
      options.gridEl.value.querySelectorAll<HTMLElement>('[data-dashboard-tile-key]')
    );

    const snapshots: TileSlotSnapshot[] = [];

    for (const el of elements) {
      const key = el.dataset.dashboardTileKey ?? '';

      if (!key) {
        continue;
      }

      snapshots.push({
        key,
        index: snapshots.length,
        rect: el.getBoundingClientRect(),
        left: el.offsetLeft,
        top: el.offsetTop,
        width: el.offsetWidth,
        height: el.offsetHeight,
      });
    }

    return snapshots;
  }

  function findTargetIndex(
    hitX: number,
    hitY: number,
    fromIndex: number,
    snapshots: TileSlotSnapshot[]
  ): number {
    // Trefferprüfung gegen die festen ursprünglichen Slot-Rechtecke (mit leichtem Padding),
    // damit ein Pointer zwischen zwei Kacheln sauber auf die nächste Kachel fällt.
    for (const entry of snapshots) {
      if (
        hitX >= entry.rect.left &&
        hitX <= entry.rect.right &&
        hitY >= entry.rect.top &&
        hitY <= entry.rect.bottom
      ) {
        return entry.index;
      }
    }

    let closestIndex = fromIndex;
    let closestDistance = Number.POSITIVE_INFINITY;

    for (const entry of snapshots) {
      const centerX = entry.rect.left + entry.rect.width / 2;
      const centerY = entry.rect.top + entry.rect.height / 2;
      const dist = Math.hypot(hitX - centerX, hitY - centerY);

      if (dist < closestDistance) {
        closestDistance = dist;
        closestIndex = entry.index;
      }
    }

    return closestIndex;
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

    if (!fromSlot) {
      return null;
    }

    lastPointerClientX = clientX;
    lastPointerClientY = clientY;

    const scrollDx = window.scrollX - session.initialScrollX;
    const scrollDy = window.scrollY - session.initialScrollY;
    const offsetX = clientX - session.startClientX + scrollDx;
    const offsetY = clientY - session.startClientY + scrollDy;
    const hitX = clientX + scrollDx;
    const hitY = clientY + scrollDy;
    const targetIndex = findTargetIndex(hitX, hitY, session.fromIndex, session.snapshots);
    const targetSlot = session.snapshots[targetIndex] ?? fromSlot;

    return {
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

  function queryTileEl(key: string): HTMLElement | null {
    return (
      options.gridEl.value?.querySelector<HTMLElement>(`[data-dashboard-tile-key="${key}"]`) ?? null
    );
  }

  async function settleDraggedTile(
    session: PointerSession,
    currentDrag: ActiveDragState,
    commit: boolean
  ) {
    clearSettleTimer();

    const gridEl = options.gridEl.value;
    const shouldMove = commit && currentDrag.fromKey !== currentDrag.targetKey;
    const fromSlot = session.snapshots[session.fromIndex];
    const draggedElBefore = queryTileEl(currentDrag.fromKey);
    const draggedRectBefore = draggedElBefore?.getBoundingClientRect() ?? null;

    // 1. Alle Geschwister-Kacheln stehen visuell bereits exakt auf ihren Ziel-Slots.
    //    Vor dem DOM-Reorder ihre aktuellen Screen-Offsets einfrieren, damit Vue TransitionGroup
    //    keinen gegenläufigen FLIP-Sprung (vom alten Layout-Slot zum neuen Slot) auslöst!
    if (shouldMove) {
      for (const snap of session.snapshots) {
        if (snap.key === currentDrag.fromKey) {
          continue;
        }

        const el = queryTileEl(snap.key);

        if (el) {
          setTileTransformImmediate(el, 'translate3d(0px, 0px, 0px)');
        }
      }

      if (gridEl) {
        gridEl.classList.add('is-settling-reorder');
      }

      settlingKey.value = currentDrag.fromKey;
      activeDrag.value = null;
      dashboardConfig.moveKeyToKey(currentDrag.fromKey, currentDrag.targetKey);
      triggerMovedFlash(currentDrag.fromKey);

      const visibleKeys = dashboardConfig.entries.filter((e) => e.visible).map((e) => e.key);
      const newPos = visibleKeys.indexOf(currentDrag.fromKey) + 1;
      announce(`${getTileLabel(currentDrag.fromKey)} auf Position ${newPos} verschoben.`);

      await nextTick();

      // 2. Gezogene Kachel von ihrer tatsächlichen Loslass-Position weich in den neuen Slot gleiten lassen.
      const draggedElAfter = queryTileEl(currentDrag.fromKey);

      if (draggedElAfter && draggedRectBefore) {
        const rectAfter = draggedElAfter.getBoundingClientRect();
        const deltaX =
          draggedRectBefore.left +
          draggedRectBefore.width / 2 -
          (rectAfter.left + rectAfter.width / 2);
        const deltaY =
          draggedRectBefore.top +
          draggedRectBefore.height / 2 -
          (rectAfter.top + rectAfter.height / 2);

        setTileTransformImmediate(
          draggedElAfter,
          `translate3d(${deltaX}px, ${deltaY}px, 0) scale(1.03)`
        );
        // Layout-Flush damit die anschließende Transition garantiert bei deltaX/deltaY startet.
        void draggedElAfter.offsetWidth;
        draggedElAfter.style.transition = `transform ${SETTLE_DURATION_MS}ms ${SETTLE_EASING}, box-shadow ${SETTLE_DURATION_MS}ms ${SETTLE_EASING}`;
        draggedElAfter.style.transform = 'translate3d(0px, 0px, 0) scale(1)';
      }

      // Geschwister sofort freigeben (liegen exakt auf ihren finalen Grid-Slots, kein Nachspringen!).
      for (const snap of session.snapshots) {
        if (snap.key === currentDrag.fromKey) {
          continue;
        }

        const el = queryTileEl(snap.key);

        if (el) {
          clearTileTransformImmediate(el);
        }
      }

      settleTimer = setTimeout(() => {
        settleTimer = null;
        const el = queryTileEl(currentDrag.fromKey);

        if (el) {
          clearTileTransformImmediate(el);
        }

        settlingKey.value = null;
        options.gridEl.value?.classList.remove('is-settling-reorder');
      }, SETTLE_DURATION_MS + SETTLE_CLEANUP_BUFFER_MS);

      return;
    }

    // Drop auf eigenem Slot oder Abbruch (Esc/Cancel): Kachel weich zurück in ihren Slot gleiten lassen.
    if (draggedElBefore && fromSlot) {
      if (gridEl) {
        gridEl.classList.add('is-settling-reorder');
      }

      settlingKey.value = currentDrag.fromKey;
      const startTransform = `translate3d(${currentDrag.offsetX}px, ${currentDrag.offsetY}px, 0) scale(1.03)`;
      setTileTransformImmediate(draggedElBefore, startTransform);
      activeDrag.value = null;
      await nextTick();
      void draggedElBefore.offsetWidth;
      draggedElBefore.style.transition = `transform ${SETTLE_DURATION_MS}ms ${SETTLE_EASING}, box-shadow ${SETTLE_DURATION_MS}ms ${SETTLE_EASING}`;
      draggedElBefore.style.transform = 'translate3d(0px, 0px, 0) scale(1)';

      settleTimer = setTimeout(() => {
        settleTimer = null;
        clearTileTransformImmediate(draggedElBefore);
        settlingKey.value = null;
        options.gridEl.value?.classList.remove('is-settling-reorder');
      }, SETTLE_DURATION_MS + SETTLE_CLEANUP_BUFFER_MS);
      return;
    }

    activeDrag.value = null;
  }

  function activateDragging(clientX: number, clientY: number) {
    if (!pointerSession) {
      return;
    }

    clearSessionTimer();
    clearSettleTimer();
    settlingKey.value = null;
    options.gridEl.value?.classList.remove('is-settling-reorder');

    pointerSession.mode = 'dragging';
    pointerSession.initialScrollX = window.scrollX;
    pointerSession.initialScrollY = window.scrollY;
    pointerSession.snapshots = measureTileSnapshots();
    pointerSession.fromIndex = pointerSession.snapshots.findIndex(
      (entry) => entry.key === pointerSession?.fromKey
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

    // Beim Scrollen während aktivem Drag Offset & Treffer-Slot live nachführen.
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
      void settleDraggedTile(session, currentDrag, true);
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

    if (activeDrag.value) {
      event.preventDefault();
      cancelDrag(true);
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
    cancelDrag(false);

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
        startClientX: event.clientX,
        startClientY: event.clientY,
        initialScrollX: window.scrollX,
        initialScrollY: window.scrollY,
        sourceEl,
        timer: null,
        snapshots: [],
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
      startClientX: event.clientX,
      startClientY: event.clientY,
      initialScrollX: window.scrollX,
      initialScrollY: window.scrollY,
      sourceEl,
      timer: null,
      snapshots: [],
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
      return `translate3d(${activeDrag.value.offsetX}px, ${activeDrag.value.offsetY}px, 0) scale(1.03)`;
    }

    const shift = activeDrag.value.tileOffsets[key];

    if (shift && (shift.x !== 0 || shift.y !== 0)) {
      return `translate3d(${shift.x}px, ${shift.y}px, 0)`;
    }

    return undefined;
  }

  function isDraggingTile(key: string): boolean {
    return activeDrag.value?.fromKey === key;
  }

  function isShiftingTile(key: string): boolean {
    return Boolean(activeDrag.value) && activeDrag.value?.fromKey !== key;
  }

  function isDropTargetTile(key: string): boolean {
    return (
      Boolean(activeDrag.value) &&
      activeDrag.value?.fromKey !== key &&
      activeDrag.value?.targetKey === key
    );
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
    clearSettleTimer();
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
    settlingKey,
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
    isShiftingTile,
    isDropTargetTile,
  };
}
