import { ref, computed, watch, nextTick, getCurrentInstance, onUnmounted, type Ref } from 'vue';

export type SheetState = 'collapsed' | 'partial' | 'full';
export const SHEET_ORDER: readonly SheetState[] = ['collapsed', 'partial', 'full'];

export interface UseBottomSheetOptions {
  /** Aktiviert Overlay-Physik, Gesten und Transitionen (z. B. nur auf Mobilgeräten). */
  enabled?: Ref<boolean>;
  /** Initialer Zustand, wenn kein externer `state` übergeben wird. */
  initialState?: SheetState;
  /** Erlaubte Zustände in aufsteigender Höhenreihenfolge. */
  states?: readonly SheetState[];
  /** Optional extern kontrollierter Zustand (z. B. für `v-model:state`). */
  state?: Ref<SheetState>;
  /** Optionaler dynamischer Höhen-Resolver für `'partial'` (z. B. für `fitContent`-Sheets). */
  partialHeightPx?: () => number | null;
  /** Höhe im eingeklappten `'collapsed'`-Zustand in Pixeln. */
  collapsedHeightPx?: number;
  /** Friert die Body-Höhe während Drag/Transition ein (für lange scrollbare Listen). */
  freezeBodyDuringMotion?: boolean;
  /** Optionaler Filter, ob ein Pointer-Drag im Body starten darf. */
  allowBodyDrag?: (event: PointerEvent) => boolean;
}

export interface SheetViewportMetrics {
  headerHeight: number;
  navbarOffset: number;
  navbarBottomOffset: number;
  drawerGap: number;
  innerHeight: number;
}

const SSR_FALLBACK_SHEET_HEIGHT_PX = 340;
const FALLBACK_HEADER_HEIGHT_PX = 56;
const FALLBACK_DRAWER_GAP_PX = 12;
const MIN_SHEET_HEIGHT_PX = 160;
const SHEET_TOP_SAFE_GAP_PX = 8;
const COLLAPSED_SHEET_HEIGHT_PX = 64;
const PARTIAL_SHEET_VIEWPORT_RATIO = 0.46;
const SHEET_TRANSITION_SETTLE_MS = 340;

const FLICK_SAMPLE_WINDOW_MS = 120;
const FLICK_VELOCITY_PX_MS = 0.22;
const SHEET_DRAG_THRESHOLD_PX = 8;
const SHEET_STEP_DRAG_DISTANCE_PX = 48;
const CLICK_SUPPRESSION_TIMEOUT_MS = 250;

export function useBottomSheet(options: UseBottomSheetOptions = {}) {
  const enabled = options.enabled ?? ref(true);
  const sheetStates: readonly SheetState[] =
    options.states && options.states.length > 0 ? options.states : SHEET_ORDER;
  const collapsedHeightPx = options.collapsedHeightPx ?? COLLAPSED_SHEET_HEIGHT_PX;
  const freezeBodyDuringMotion = options.freezeBodyDuringMotion ?? true;

  const sheetState = options.state ?? ref<SheetState>(options.initialState ?? 'partial');
  const sheetDragging = ref(false);
  const sheetTransitioning = ref(false);
  const sheetDragHeightPx = ref<number | null>(null);
  const sheetEl = ref<HTMLElement | null>(null);

  function readSheetViewportMetrics(): SheetViewportMetrics | null {
    if (typeof document === 'undefined') {
      return null;
    }

    const rootStyle = getComputedStyle(document.documentElement);
    return {
      headerHeight:
        parseFloat(rootStyle.getPropertyValue('--app-header-height')) || FALLBACK_HEADER_HEIGHT_PX,
      navbarOffset: parseFloat(rootStyle.getPropertyValue('--navbar-offset')) || 0,
      navbarBottomOffset: parseFloat(rootStyle.getPropertyValue('--navbar-bottom-offset')) || 0,
      drawerGap: parseFloat(rootStyle.getPropertyValue('--space-3')) || FALLBACK_DRAWER_GAP_PX,
      innerHeight: window.innerHeight,
    };
  }

  function sheetHeightPxFromMetrics(
    state: SheetState,
    metrics: SheetViewportMetrics | null
  ): number {
    if (!metrics) {
      return SSR_FALLBACK_SHEET_HEIGHT_PX;
    }

    const bottomOffset = state === 'full' ? 0 : metrics.drawerGap + metrics.navbarBottomOffset;

    const maxAvailable = Math.max(
      MIN_SHEET_HEIGHT_PX,
      metrics.innerHeight -
        metrics.headerHeight -
        metrics.navbarOffset -
        SHEET_TOP_SAFE_GAP_PX -
        bottomOffset
    );

    if (state === 'collapsed') {
      return Math.min(collapsedHeightPx, maxAvailable);
    }

    if (state === 'partial') {
      const resolved = options.partialHeightPx?.();

      if (resolved != null && Number.isFinite(resolved) && resolved > 0) {
        return Math.min(Math.max(collapsedHeightPx, resolved), maxAvailable);
      }

      return Math.min(metrics.innerHeight * PARTIAL_SHEET_VIEWPORT_RATIO, maxAvailable);
    }

    return maxAvailable;
  }

  function sheetHeightPx(state: SheetState): number {
    return sheetHeightPxFromMetrics(state, readSheetViewportMetrics());
  }

  function prefersReducedMotion(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  function applyFrozenBodyHeight(fullHeightPx?: number) {
    if (!freezeBodyDuringMotion || !sheetEl.value) {
      return;
    }

    if (sheetEl.value.style.getPropertyValue('--sheet-body-frozen-height')) {
      return;
    }

    const baseHeight = fullHeightPx ?? sheetHeightPx('full');
    const frozenHeight = Math.max(MIN_SHEET_HEIGHT_PX, baseHeight - collapsedHeightPx);
    sheetEl.value.style.setProperty('--sheet-body-frozen-height', `${frozenHeight}px`);
  }

  function clearFrozenBodyHeight() {
    if (sheetEl.value) {
      sheetEl.value.style.removeProperty('--sheet-body-frozen-height');
    }
  }

  function applySheetHeight(heightPx: number) {
    if (sheetEl.value) {
      sheetEl.value.style.height = `${heightPx}px`;
    }
  }

  function clearSheetHeightOverride() {
    if (sheetEl.value) {
      sheetEl.value.style.height = '';
    }
  }

  let pendingDragHeight: number | null = null;
  let dragRafId: number | null = null;

  function cancelScheduledSheetHeight() {
    if (dragRafId != null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(dragRafId);
    }

    dragRafId = null;
    pendingDragHeight = null;
  }

  function scheduleSheetHeight(heightPx: number) {
    pendingDragHeight = heightPx;

    if (typeof requestAnimationFrame === 'undefined') {
      applySheetHeight(heightPx);
      return;
    }

    if (dragRafId == null) {
      dragRafId = requestAnimationFrame(() => {
        dragRafId = null;

        if (pendingDragHeight != null) {
          applySheetHeight(pendingDragHeight);
        }
      });
    }
  }

  let sheetTransitionTimer: ReturnType<typeof setTimeout> | null = null;
  let sheetTransitionEl: HTMLElement | null = null;

  function onSheetTransitionEnd(event: TransitionEvent) {
    if (
      event.target === sheetTransitionEl &&
      (event.propertyName === 'height' || event.propertyName === 'bottom')
    ) {
      stopSheetTransition();
    }
  }

  function stopSheetTransition(clearFrozen = true) {
    if (sheetTransitionTimer != null) {
      clearTimeout(sheetTransitionTimer);
      sheetTransitionTimer = null;
    }

    if (sheetTransitionEl) {
      sheetTransitionEl.removeEventListener('transitionend', onSheetTransitionEnd);
      sheetTransitionEl = null;
    }

    sheetTransitioning.value = false;

    if (clearFrozen && !sheetDragging.value) {
      clearFrozenBodyHeight();
    }
  }

  function startSheetTransition() {
    stopSheetTransition(false);

    if (!enabled.value || prefersReducedMotion() || !sheetEl.value) {
      if (!sheetDragging.value) {
        clearFrozenBodyHeight();
      }

      return;
    }

    sheetTransitioning.value = true;
    applyFrozenBodyHeight();
    sheetTransitionEl = sheetEl.value;
    sheetTransitionEl.addEventListener('transitionend', onSheetTransitionEnd);
    sheetTransitionTimer = setTimeout(() => stopSheetTransition(), SHEET_TRANSITION_SETTLE_MS);
  }

  let dragSamples: { y: number; t: number }[] = [];

  function resetDragSamples() {
    dragSamples = [];
  }

  function recordDragSample(y: number) {
    const sampleTime = performance.now();
    dragSamples.push({ y, t: sampleTime });

    while (dragSamples.length > 1 && sampleTime - dragSamples[0].t > FLICK_SAMPLE_WINDOW_MS) {
      dragSamples.shift();
    }
  }

  function dragFlickVelocity(): number {
    if (dragSamples.length < 2) {
      return 0;
    }

    const first = dragSamples[0];
    const last = dragSamples[dragSamples.length - 1];
    const dt = last.t - first.t;
    return dt > 0 ? (last.y - first.y) / dt : 0;
  }

  let activePointerId: number | null = null;
  let activePointerSource: 'handle' | 'body' | null = null;
  let activePointerTarget: HTMLElement | null = null;
  let sheetStartY = 0;
  let sheetStartHeight = 0;
  let dragMinHeight = 0;
  let dragMaxHeight = 0;

  function isInteractiveTarget(target: HTMLElement | null): boolean {
    return Boolean(target?.closest('button, a, [role="button"], [role="link"], [role="tab"]'));
  }

  function suppressNextClick() {
    let timer: ReturnType<typeof setTimeout> | null = null;

    const handler = (event: MouseEvent) => {
      event.stopPropagation();
      event.preventDefault();

      if (timer != null) {
        clearTimeout(timer);
        timer = null;
      }
    };

    window.addEventListener('click', handler, { capture: true, once: true });
    timer = setTimeout(() => {
      window.removeEventListener('click', handler, { capture: true });
      timer = null;
    }, CLICK_SUPPRESSION_TIMEOUT_MS);
  }

  function closestSheetState(heightPx: number): SheetState {
    let closest: SheetState = sheetStates.includes('partial') ? 'partial' : sheetStates[0];
    let bestDist = Infinity;

    for (const sheet of sheetStates) {
      const dist = Math.abs(sheetHeightPx(sheet) - heightPx);

      if (dist < bestDist) {
        bestDist = dist;
        closest = sheet;
      }
    }

    return closest;
  }

  function resolveSheetTargetState(startState: SheetState, heightPx: number): SheetState {
    const velocity = dragFlickVelocity();
    const startIdx = sheetStates.indexOf(startState);

    if (Math.abs(velocity) > FLICK_VELOCITY_PX_MS) {
      const direction = velocity < 0 ? 1 : -1;
      const next = sheetStates[startIdx + direction];

      if (next) {
        return next;
      }
    }

    const startStateHeight = sheetHeightPx(startState);
    const heightDelta = heightPx - startStateHeight;

    if (
      Math.abs(heightDelta) >= SHEET_STEP_DRAG_DISTANCE_PX &&
      ((heightDelta > 0 && velocity <= 0) || (heightDelta < 0 && velocity >= 0))
    ) {
      const stepDirection = heightDelta > 0 ? 1 : -1;
      const nextState = sheetStates[startIdx + stepDirection];

      if (nextState) {
        return nextState;
      }
    }

    return closestSheetState(heightPx);
  }

  function cleanUpPointerListeners() {
    cancelScheduledSheetHeight();
    activePointerId = null;
    activePointerSource = null;
    activePointerTarget = null;
    sheetDragging.value = false;
    window.removeEventListener('pointermove', onSheetPointerMove);
    window.removeEventListener('pointerup', onSheetPointerUp);
    window.removeEventListener('pointercancel', onSheetPointerCancel);
  }

  function handlePointerDown(event: PointerEvent, source: 'handle' | 'body') {
    if (event.button !== 0) {
      return;
    }

    if (event.pointerType === 'mouse' && !enabled.value) {
      return;
    }

    if (source === 'body') {
      if (sheetState.value === 'full') {
        return;
      }

      if (options.allowBodyDrag && !options.allowBodyDrag(event)) {
        return;
      }
    }

    const target = event.target as HTMLElement | null;

    if (
      target?.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]')
    ) {
      return;
    }

    const metrics = readSheetViewportMetrics();
    dragMinHeight = sheetHeightPxFromMetrics(sheetStates[0], metrics);
    dragMaxHeight = sheetHeightPxFromMetrics(sheetStates[sheetStates.length - 1], metrics);

    activePointerId = event.pointerId;
    activePointerSource = source;
    activePointerTarget = target;
    sheetStartY = event.clientY;
    sheetStartHeight =
      sheetDragHeightPx.value ?? sheetHeightPxFromMetrics(sheetState.value, metrics);
    sheetDragging.value = false;

    resetDragSamples();
    recordDragSample(event.clientY);

    window.addEventListener('pointermove', onSheetPointerMove);
    window.addEventListener('pointerup', onSheetPointerUp);
    window.addEventListener('pointercancel', onSheetPointerCancel);
  }

  function onSheetPointerMove(event: PointerEvent) {
    if (activePointerId != null && event.pointerId !== activePointerId) {
      return;
    }

    const delta = sheetStartY - event.clientY;

    if (!sheetDragging.value) {
      if (Math.abs(delta) < SHEET_DRAG_THRESHOLD_PX) {
        return;
      }

      stopSheetTransition();
      applyFrozenBodyHeight(dragMaxHeight);
      sheetDragging.value = true;
    }

    const next = sheetStartHeight + delta;
    const clamped = Math.min(dragMaxHeight, Math.max(dragMinHeight, next));
    sheetDragHeightPx.value = clamped;
    scheduleSheetHeight(clamped);
    recordDragSample(event.clientY);
    event.preventDefault();
  }

  function onSheetPointerUp(event: PointerEvent) {
    if (activePointerId != null && event.pointerId !== activePointerId) {
      return;
    }

    const wasDragging = sheetDragging.value;
    const source = activePointerSource;
    const target = activePointerTarget;

    if (wasDragging && enabled.value) {
      startSheetTransition();
    }

    cleanUpPointerListeners();

    if (wasDragging) {
      suppressNextClick();
      const current = sheetDragHeightPx.value;

      if (current != null) {
        sheetState.value = resolveSheetTargetState(sheetState.value, current);
      }
    } else if (source === 'handle' && !isInteractiveTarget(target)) {
      const idx = sheetStates.indexOf(sheetState.value);
      sheetState.value = sheetStates[(idx + 1) % sheetStates.length];
    }

    nextTick(() => {
      cancelScheduledSheetHeight();
      sheetDragHeightPx.value = null;
      clearSheetHeightOverride();
    });
  }

  function onSheetPointerCancel(event: PointerEvent) {
    if (activePointerId != null && event.pointerId !== activePointerId) {
      return;
    }

    const wasDragging = sheetDragging.value;

    if (wasDragging && enabled.value) {
      startSheetTransition();
    }

    cleanUpPointerListeners();

    nextTick(() => {
      cancelScheduledSheetHeight();
      sheetDragHeightPx.value = null;
      clearSheetHeightOverride();
    });
  }

  function onSheetDragStart(event: PointerEvent) {
    handlePointerDown(event, 'handle');
  }

  function onSheetBodyPointerDown(event: PointerEvent) {
    handlePointerDown(event, 'body');
  }

  function stepSheet(direction: 1 | -1) {
    const next = sheetStates[sheetStates.indexOf(sheetState.value) + direction];

    if (next) {
      sheetState.value = next;
    }
  }

  const canExpandSheet = computed(
    () => sheetStates.indexOf(sheetState.value) < sheetStates.length - 1
  );
  const canCollapseSheet = computed(() => sheetStates.indexOf(sheetState.value) > 0);
  const isSheetMoving = computed(
    () => enabled.value && (sheetDragging.value || sheetTransitioning.value)
  );

  const currentSheetHeightPx = computed(() => {
    let targetState: SheetState = sheetState.value;

    if (targetState === 'full') {
      targetState = sheetStates.includes('partial') ? 'partial' : sheetStates[0];
    }

    return sheetHeightPx(targetState);
  });

  watch(
    sheetState,
    () => {
      if (enabled.value && !sheetDragging.value) {
        startSheetTransition();
      }
    },
    { flush: 'sync' }
  );

  watch(
    enabled,
    (isOverlay) => {
      clearSheetHeightOverride();

      if (!isOverlay) {
        stopSheetTransition();
        clearFrozenBodyHeight();
      }
    },
    { immediate: true }
  );

  if (getCurrentInstance()) {
    onUnmounted(() => {
      stopSheetTransition();
      cancelScheduledSheetHeight();
      cleanUpPointerListeners();
    });
  }

  return {
    sheetState,
    sheetDragging,
    sheetTransitioning,
    isSheetMoving,
    sheetDragHeightPx,
    sheetEl,
    sheetHeightPx,
    applySheetHeight,
    clearSheetHeightOverride,
    onSheetDragStart,
    onSheetBodyPointerDown,
    stepSheet,
    canExpandSheet,
    canCollapseSheet,
    currentSheetHeightPx,
    stopSheetTransition,
    cancelScheduledSheetHeight,
    cleanUpPointerListeners,
  };
}

export type BottomSheetController = ReturnType<typeof useBottomSheet>;
