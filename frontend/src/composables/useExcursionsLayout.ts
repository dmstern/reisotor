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
import {
  useBottomSheet,
  SHEET_ORDER,
  type SheetState,
  type BottomSheetController,
} from './useBottomSheet';

export { SHEET_ORDER, type SheetState, type BottomSheetController };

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

  const SPOTS_COL_RIGHT_MARGIN_PX = 16;
  const LAYOUT_SETTLE_FAST_MS = 50;
  const LAYOUT_SETTLE_SLOW_MS = 300;
  const SHEET_OVERLAY_BREAKPOINT_PX = 720;
  const CALENDAR_DRAWER_TRANSITION_MS = 260;

  const appMainWidth = ref(typeof window !== 'undefined' ? window.innerWidth : BREAKPOINTS.desktop);
  const isSheetOverlayMode = computed(
    () => !isDesktop.value || appMainWidth.value < SHEET_OVERLAY_BREAKPOINT_PX
  );

  const sheet: BottomSheetController = useBottomSheet({
    enabled: isSheetOverlayMode,
    initialState: 'partial',
  });

  const {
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
  } = sheet;

  function onColResizeStart(event: PointerEvent) {
    resizingCol.value = true;
    colStartX = event.clientX;
    colStartWidth = spotsColWidth.value;
    window.addEventListener('pointermove', onColResizeMove);
    window.addEventListener('pointerup', onColResizeEnd);
    event.preventDefault();
  }

  const spotsColMeasuredWidth = ref<number | null>(null);
  const spotsColRightPx = ref(
    typeof window !== 'undefined' && window.matchMedia(MEDIA_QUERIES.desktop).matches
      ? spotsColWidth.value + SPOTS_COL_RIGHT_MARGIN_PX
      : 0
  );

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
      sheet.stopSheetTransition();
      sheet.cancelScheduledSheetHeight();
      sheet.cleanUpPointerListeners();
    });
  }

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

  const mapCoveredBottomPx = computed(() =>
    isSheetOverlayMode.value ? currentSheetHeightPx.value : 0
  );
  const mapCoveredLeftPx = computed(() => (isSheetOverlayMode.value ? 0 : spotsColRightPx.value));

  watch([isSheetOverlayMode, spotsColWidth, tripMapRef], () => nextTick(updateSpotsColRight));

  watch(
    isSheetOverlayMode,
    (overlay) => {
      syncSpotsColResizeObserver();

      if (overlay) {
        return;
      }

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
    sheet,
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
