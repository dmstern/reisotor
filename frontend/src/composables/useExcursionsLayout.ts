import {
  ref,
  computed,
  watch,
  nextTick,
  getCurrentInstance,
  onMounted,
  onUnmounted,
  type Ref,
} from 'vue';
import {
  loadStoredSpotsColWidth,
  saveStoredSpotsColWidth,
  calcValidSpotsColWidth,
  MIN_SPOTS_COL_WIDTH,
  MAX_SPOTS_COL_WIDTH,
} from '../utils/spotsColWidth';
import type TripMap from '../components/TripMap.vue';
import { useDrawersStore } from '../stores/drawers';
import { BREAKPOINTS, MEDIA_QUERIES } from '../tokens/breakpoints';

export type SheetState = 'collapsed' | 'partial' | 'full';
export const SHEET_ORDER: SheetState[] = ['collapsed', 'partial', 'full'];

export interface UseExcursionsLayoutOptions {
  isDesktop: Ref<boolean>;
  tripMapRef: Ref<InstanceType<typeof TripMap> | null>;
}

export function useExcursionsLayout(options: UseExcursionsLayoutOptions) {
  const { isDesktop, tripMapRef } = options;
  const drawers = useDrawersStore();

  const spotsColWidth = ref(
    calcValidSpotsColWidth({
      preferredWidth: loadStoredSpotsColWidth(),
      availableWidth: typeof window !== 'undefined' ? window.innerWidth : 1024,
      isDesktop: isDesktop.value,
    })
  );
  watch(spotsColWidth, (v) => saveStoredSpotsColWidth(v));

  const resizingCol = ref(false);
  let colStartX = 0;
  let colStartWidth = 0;

  function onColResizeStart(event: PointerEvent) {
    resizingCol.value = true;
    colStartX = event.clientX;
    colStartWidth = spotsColWidth.value;
    window.addEventListener('pointermove', onColResizeMove);
    window.addEventListener('pointerup', onColResizeEnd);
    event.preventDefault();
  }

  const spotsColMeasuredWidth = ref<number | null>(null);

  function updateSpotsColRight() {
    if (isSheetOverlayMode.value || !sheetEl.value) {
      spotsColRightPx.value = 0;
      spotsColMeasuredWidth.value = null;
      return;
    }

    const spotsRect = sheetEl.value.getBoundingClientRect();
    spotsColMeasuredWidth.value = spotsRect.width > 0 ? Math.round(spotsRect.width) : null;
    const mapLeft = tripMapRef.value?.$el?.getBoundingClientRect().left ?? 0;
    spotsColRightPx.value = Math.max(0, Math.round(spotsRect.right - mapLeft));
  }

  function onColResizeMove(event: PointerEvent) {
    if (!resizingCol.value) {
      return;
    }

    const MIN_MAP_WIDTH_PX = 380;
    const MAP_MARGIN_PX = 16;
    const delta = event.clientX - colStartX;
    const availableWidth =
      appMainWidth.value || (typeof window !== 'undefined' ? window.innerWidth : 1024);
    const maxAllowed = Math.max(
      MIN_SPOTS_COL_WIDTH,
      Math.min(MAX_SPOTS_COL_WIDTH, availableWidth - MIN_MAP_WIDTH_PX - MAP_MARGIN_PX)
    );
    spotsColWidth.value = Math.min(
      maxAllowed,
      Math.max(MIN_SPOTS_COL_WIDTH, colStartWidth + delta)
    );
    updateSpotsColRight();
  }

  function onColResizeEnd() {
    resizingCol.value = false;
    window.removeEventListener('pointermove', onColResizeMove);
    window.removeEventListener('pointerup', onColResizeEnd);
  }

  const sheetState = ref<SheetState>('partial');
  const sheetDragging = ref(false);
  const sheetTransitioning = ref(false);
  const sheetDragHeightPx = ref<number | null>(null);
  const sheetEl = ref<HTMLElement | null>(null);

  const SSR_FALLBACK_SHEET_HEIGHT_PX = 340;
  const FALLBACK_HEADER_HEIGHT_PX = 56;
  const FALLBACK_DRAWER_GAP_PX = 12;
  const MIN_SHEET_HEIGHT_PX = 160;
  const SHEET_TOP_SAFE_GAP_PX = 8;
  const COLLAPSED_SHEET_HEIGHT_PX = 64;
  const PARTIAL_SHEET_VIEWPORT_RATIO = 0.46;
  const SHEET_TRANSITION_SETTLE_MS = 340;

  interface SheetViewportMetrics {
    headerHeight: number;
    navbarOffset: number;
    navbarBottomOffset: number;
    drawerGap: number;
    innerHeight: number;
  }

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
      return Math.min(COLLAPSED_SHEET_HEIGHT_PX, maxAvailable);
    }

    if (state === 'partial') {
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
    if (!sheetEl.value) {
      return;
    }

    if (sheetEl.value.style.getPropertyValue('--sheet-body-frozen-height')) {
      return;
    }

    const baseHeight = fullHeightPx ?? sheetHeightPx('full');
    const frozenHeight = Math.max(MIN_SHEET_HEIGHT_PX, baseHeight - COLLAPSED_SHEET_HEIGHT_PX);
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

    if (!isSheetOverlayMode.value || prefersReducedMotion() || !sheetEl.value) {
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

  const FLICK_SAMPLE_WINDOW_MS = 120;
  const FLICK_VELOCITY_PX_MS = 0.22;
  const SHEET_DRAG_THRESHOLD_PX = 8;
  const SHEET_STEP_DRAG_DISTANCE_PX = 48;
  const CLICK_SUPPRESSION_TIMEOUT_MS = 250;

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
    let closest: SheetState = 'partial';
    let bestDist = Infinity;

    for (const sheet of SHEET_ORDER) {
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

    if (Math.abs(velocity) > FLICK_VELOCITY_PX_MS) {
      const direction = velocity < 0 ? 1 : -1;
      const next = SHEET_ORDER[SHEET_ORDER.indexOf(startState) + direction];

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
      const nextState = SHEET_ORDER[SHEET_ORDER.indexOf(startState) + stepDirection];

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

    if (event.pointerType === 'mouse' && !isSheetOverlayMode.value) {
      return;
    }

    if (source === 'body' && sheetState.value === 'full') {
      return;
    }

    const target = event.target as HTMLElement | null;

    if (
      target?.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]')
    ) {
      return;
    }

    const metrics = readSheetViewportMetrics();
    dragMinHeight = sheetHeightPxFromMetrics('collapsed', metrics);
    dragMaxHeight = sheetHeightPxFromMetrics('full', metrics);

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

    if (wasDragging && isSheetOverlayMode.value) {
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
      sheetState.value =
        SHEET_ORDER[(SHEET_ORDER.indexOf(sheetState.value) + 1) % SHEET_ORDER.length];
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

    if (wasDragging && isSheetOverlayMode.value) {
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
    const next = SHEET_ORDER[SHEET_ORDER.indexOf(sheetState.value) + direction];

    if (next) {
      sheetState.value = next;
    }
  }

  const canExpandSheet = computed(() => sheetState.value !== 'full');
  const canCollapseSheet = computed(() => sheetState.value !== 'collapsed');

  const currentSheetHeightPx = computed(() => {
    const targetState = sheetState.value === 'full' ? 'partial' : sheetState.value;
    return sheetHeightPx(targetState);
  });

  const SPOTS_COL_RIGHT_MARGIN_PX = 16;
  const LAYOUT_SETTLE_FAST_MS = 50;
  const LAYOUT_SETTLE_SLOW_MS = 300;
  const SHEET_OVERLAY_BREAKPOINT_PX = 720;
  const CALENDAR_DRAWER_TRANSITION_MS = 260;

  const appMainWidth = ref(typeof window !== 'undefined' ? window.innerWidth : BREAKPOINTS.desktop);
  const spotsColRightPx = ref(
    typeof window !== 'undefined' && window.matchMedia(MEDIA_QUERIES.desktop).matches
      ? spotsColWidth.value + SPOTS_COL_RIGHT_MARGIN_PX
      : 0
  );
  let appMainResizeObserver: ResizeObserver | null = null;
  let spotsColResizeObserver: ResizeObserver | null = null;

  function syncSpotsColResizeObserver() {
    spotsColResizeObserver?.disconnect();
    spotsColResizeObserver = null;

    if (isSheetOverlayMode.value || !sheetEl.value || typeof ResizeObserver === 'undefined') {
      return;
    }

    spotsColResizeObserver = new ResizeObserver(() => {
      updateSpotsColRight();
    });
    spotsColResizeObserver.observe(sheetEl.value);
  }

  function onWindowResize() {
    const appMainEl = document.querySelector('.app-main');

    if (appMainEl) {
      appMainWidth.value = appMainEl.clientWidth;
    }

    if (!isSheetOverlayMode.value) {
      const validWidth = calcValidSpotsColWidth({
        preferredWidth: spotsColWidth.value,
        availableWidth: appMainWidth.value,
        isDesktop: true,
      });

      if (spotsColWidth.value !== validWidth) {
        spotsColWidth.value = validWidth;
      }
    }

    updateSpotsColRight();
  }

  if (getCurrentInstance()) {
    onMounted(() => {
      const appMainEl = document.querySelector('.app-main');

      if (appMainEl) {
        appMainWidth.value = appMainEl.clientWidth;
        appMainResizeObserver = new ResizeObserver((entries) => {
          for (const entry of entries) {
            appMainWidth.value = entry.contentRect.width;
          }

          if (!isSheetOverlayMode.value) {
            const validWidth = calcValidSpotsColWidth({
              preferredWidth: spotsColWidth.value,
              availableWidth: appMainWidth.value,
              isDesktop: true,
            });

            if (spotsColWidth.value !== validWidth) {
              spotsColWidth.value = validWidth;
            }
          }

          updateSpotsColRight();
        });
        appMainResizeObserver.observe(appMainEl);
      }

      syncSpotsColResizeObserver();

      if (typeof document !== 'undefined') {
        document.documentElement.classList.add('map-view-active');
        document.body.classList.add('map-view-active');
      }

      if (typeof window !== 'undefined') {
        window.scrollTo(0, 0);
      }

      window.addEventListener('resize', onWindowResize);
      updateSpotsColRight();
      nextTick(() => {
        updateSpotsColRight();
        setTimeout(updateSpotsColRight, LAYOUT_SETTLE_FAST_MS);
        setTimeout(updateSpotsColRight, LAYOUT_SETTLE_SLOW_MS);
      });
    });

    onUnmounted(() => {
      if (typeof document !== 'undefined') {
        document.documentElement.classList.remove('map-view-active');
        document.body.classList.remove('map-view-active');
      }

      appMainResizeObserver?.disconnect();
      spotsColResizeObserver?.disconnect();
      spotsColResizeObserver = null;
      window.removeEventListener('resize', onWindowResize);
      stopSheetTransition();
      cancelScheduledSheetHeight();
      cleanUpPointerListeners();
    });
  }

  const isSheetOverlayMode = computed(
    () => !isDesktop.value || appMainWidth.value < SHEET_OVERLAY_BREAKPOINT_PX
  );
  const isSpotsColCompact = computed(() => {
    if (isSheetOverlayMode.value) {
      return false;
    }

    const currentWidth =
      resizingCol.value || spotsColMeasuredWidth.value === null
        ? spotsColWidth.value
        : spotsColMeasuredWidth.value;
    return currentWidth <= BREAKPOINTS.mobileSm;
  });
  const isSheetMoving = computed(
    () => isSheetOverlayMode.value && (sheetDragging.value || sheetTransitioning.value)
  );
  const mapCoveredBottomPx = computed(() =>
    isSheetOverlayMode.value ? currentSheetHeightPx.value : 0
  );
  const mapCoveredLeftPx = computed(() => (isSheetOverlayMode.value ? 0 : spotsColRightPx.value));

  watch(
    sheetState,
    () => {
      if (isSheetOverlayMode.value && !sheetDragging.value) {
        startSheetTransition();
      }
    },
    { flush: 'sync' }
  );

  watch([isSheetOverlayMode, spotsColWidth, tripMapRef], () => nextTick(updateSpotsColRight));

  watch(
    isSheetOverlayMode,
    (overlay) => {
      clearSheetHeightOverride();
      syncSpotsColResizeObserver();

      if (overlay) {
        return;
      }

      stopSheetTransition();
      clearFrozenBodyHeight();

      if (sheetState.value === 'collapsed') {
        sheetState.value = 'partial';
      }

      const validWidth = calcValidSpotsColWidth({
        preferredWidth: loadStoredSpotsColWidth() ?? spotsColWidth.value,
        availableWidth: appMainWidth.value,
        isDesktop: true,
      });

      if (spotsColWidth.value !== validWidth) {
        spotsColWidth.value = validWidth;
      }
    },
    { immediate: true }
  );

  watch(
    () => [drawers.calendarOpen, drawers.calendarWidth],
    () => {
      nextTick(updateSpotsColRight);
      setTimeout(updateSpotsColRight, CALENDAR_DRAWER_TRANSITION_MS);
    },
    { immediate: true }
  );

  return {
    spotsColWidth,
    resizingCol,
    onColResizeStart,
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
    appMainWidth,
    spotsColRightPx,
    isSheetOverlayMode,
    isSpotsColCompact,
    mapCoveredBottomPx,
    mapCoveredLeftPx,
    updateSpotsColRight,
  };
}
