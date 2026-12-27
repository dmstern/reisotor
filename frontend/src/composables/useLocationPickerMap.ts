import { getCurrentInstance, nextTick, onMounted, onUnmounted, ref, watch, type Ref } from 'vue';
import leaflet from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { IconCompass, IconCompassFilled } from '@tabler/icons-vue';
import {
  bindMarkerActivation,
  cachedEmojiPin,
  cachedNumberedPreviewPin,
  LEAFLET_ATTRIBUTION_PREFIX,
  pulsingEmojiPin,
} from '../utils/mapRoute';
import { FORM_FIELD_ICONS } from '../utils/formFieldIcons';
import type { IconDef } from '../utils/icon';
import { BREAKPOINTS } from '../tokens/breakpoints';
import type { PlaceSearchResult } from './usePlaceSearch';

export const OWN_LOCATION_ICON: IconDef = {
  id: 'compass',
  emoji: '🧭',
  outline: IconCompass,
  filled: IconCompassFilled,
};

export const FALLBACK_CENTER = { lat: 48.5, lng: 10 };
export const FALLBACK_ZOOM = 4;

const CANDIDATE_MARKER_Z_INDEX_OFFSET = 200;
const CANDIDATE_TOOLTIP_OFFSET_Y = -28;
const CANDIDATE_SINGLE_ZOOM = 15;
const CANDIDATE_FIT_MAX_ZOOM = 15;
const CANDIDATE_SEARCH_BAR_FALLBACK_TOP_PX = 80;
const CANDIDATE_FIT_BASE_PADDING_PX = 28;
const CANDIDATE_FIT_PIN_TOP_EXTRA_PX = 16;
const CANDIDATE_FIT_BOTTOM_PADDING_PX = 48;
const MIN_CANDIDATE_FIT_PADDING_PX = 16;
const MAX_CANDIDATE_FIT_PADDING_RATIO = 0.75;

function escapeTooltipHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatCandidateTooltip(place: PlaceSearchResult): string {
  return place.category ? `${place.name} · ${place.category}` : place.name;
}

export interface UseLocationPickerMapOptions {
  mapEl: Ref<HTMLDivElement | null>;
  polaroidCardEl: Ref<HTMLDivElement | null>;
  searchBarEl?: Ref<HTMLElement | null>;
  modelValue: Ref<{ lat: number; lng: number } | null | undefined>;
  proximityBias?: Ref<{ lat: number; lng: number } | null | undefined>;
  center?: Ref<{ lat: number; lng: number } | undefined>;
  zoom?: Ref<number | undefined>;
  referencePoints?: Ref<{ lat: number; lng: number; icon?: IconDef }[] | undefined>;
  previewCandidates?: Ref<PlaceSearchResult[]>;
  isDetailsVisible: Ref<boolean>;
  hasMediaSlot: Ref<boolean>;
  disableMobileLock?: boolean;
  onManualCoordsSet: (coords: { lat: number; lng: number }) => void;
  onSelectCandidate?: (place: PlaceSearchResult) => void;
}

export function useLocationPickerMap(options: UseLocationPickerMapOptions) {
  let map: leaflet.Map | null = null;
  let marker: leaflet.Marker | null = null;
  let resizeObserver: ResizeObserver | null = null;
  let referenceLayer: leaflet.LayerGroup | null = null;
  let candidateLayer: leaflet.LayerGroup | null = null;
  let ownLocationMarker: leaflet.Marker | null = null;
  let geoWatchId: number | null = null;
  const locatingSelf = ref(false);
  const locateError = ref(false);
  const isMobileMapExpanded = ref(false);
  let isInternalCoordChange = false;

  function markInternalCoordChange() {
    isInternalCoordChange = true;
  }

  function isMobileLayout(): boolean {
    const wrapWidth = options.mapEl.value?.parentElement?.clientWidth;

    if (wrapWidth && wrapWidth > 0) {
      return wrapWidth <= BREAKPOINTS.tabletSm;
    }

    return typeof window !== 'undefined' && window.innerWidth <= BREAKPOINTS.tabletSm;
  }

  function syncMapInteractivity() {
    if (!map) {
      return;
    }

    const isMobile = isMobileLayout();
    const isLockedPreview = !options.disableMobileLock && isMobile && !isMobileMapExpanded.value;
    const isScrollZoomLocked = !options.disableMobileLock && !isMobileMapExpanded.value;

    const toggleHandler = (
      handler: { enable?: () => unknown; disable?: () => unknown } | undefined,
      disabled: boolean
    ) => {
      if (disabled) {
        handler?.disable?.();
      } else {
        handler?.enable?.();
      }
    };

    toggleHandler(map.dragging, isLockedPreview);
    toggleHandler(map.touchZoom, isLockedPreview);
    toggleHandler(map.doubleClickZoom, isLockedPreview);
    toggleHandler(marker?.dragging, isLockedPreview);
    toggleHandler(map.scrollWheelZoom, isScrollZoomLocked);
  }

  function toggleMobileMapExpanded() {
    isMobileMapExpanded.value = !isMobileMapExpanded.value;
    syncMapInteractivity();
    nextTick(() => {
      map?.invalidateSize();

      if (options.previewCandidates?.value?.length) {
        fitCandidates(options.previewCandidates.value);
      } else if (options.modelValue.value) {
        centerOnPoint([options.modelValue.value.lat, options.modelValue.value.lng]);
      }
    });
  }

  function getCoveredOffsets(): { coveredTopPx: number; coveredLeftPx: number } {
    if (!options.isDetailsVisible.value) {
      return { coveredTopPx: 0, coveredLeftPx: 0 };
    }

    const isMobile = isMobileLayout();

    if (isMobile) {
      // Auf Mobile ist die Polaroid-Card im gestapelten Layout und überdeckt die Karte nicht mehr
      return { coveredTopPx: 0, coveredLeftPx: 0 };
    }

    if (options.polaroidCardEl.value && options.mapEl.value) {
      const cardRect = options.polaroidCardEl.value.getBoundingClientRect();
      const mapRect = options.mapEl.value.getBoundingClientRect();

      if (cardRect.height > 0 || cardRect.width > 0) {
        // Auf Desktop überdeckt die Card die linke Seite der Karte.
        // Sichtbar ist der Bereich rechts von der Card.
        const coveredLeftPx = Math.max(0, cardRect.right - mapRect.left);
        return { coveredTopPx: 0, coveredLeftPx };
      }
    }

    // Desktop-Fallback:
    return { coveredTopPx: 0, coveredLeftPx: 272 };
  }

  const DEFAULT_PICKER_ZOOM = 15;
  const OWN_LOCATION_ZOOM = 16;

  function centerOnPoint(latlng: leaflet.LatLngExpression, zoom?: number) {
    if (!map) {
      return;
    }

    const targetZoom =
      zoom ?? (map.getZoom ? map.getZoom() : DEFAULT_PICKER_ZOOM) ?? DEFAULT_PICKER_ZOOM;
    const { coveredTopPx, coveredLeftPx } = getCoveredOffsets();

    if (
      (!coveredTopPx && !coveredLeftPx) ||
      typeof map.project !== 'function' ||
      typeof map.unproject !== 'function'
    ) {
      map.setView(latlng, targetZoom, { animate: false });
      return;
    }

    // Direkte Projektions-Rechnung analog zu TripMap.vue:
    // Der Zielpunkt soll nicht im geometrischen Container-Zentrum liegen, sondern im Zentrum
    // der tatsächlich sichtbaren Fläche:
    // - Auf Mobile (oberer Bereich verdeckt): Versatz nach unten (-coveredTopPx / 2)
    // - Auf Desktop (linker Bereich verdeckt): Versatz nach rechts (-coveredLeftPx / 2)
    const targetPoint = map.project(latlng, targetZoom);
    const shiftedCenter = map.unproject(
      targetPoint.add([-coveredLeftPx / 2, -coveredTopPx / 2]),
      targetZoom
    );
    map.setView(shiftedCenter, targetZoom, { animate: false });
  }

  function placeMarker(lat: number, lng: number) {
    if (!map) {
      return;
    }

    if (marker) {
      marker.setLatLng([lat, lng]);
    } else {
      marker = leaflet
        .marker([lat, lng], {
          icon: cachedEmojiPin(FORM_FIELD_ICONS.location, '#e08e45'),
          draggable: true,
        })
        .addTo(map);

      marker.on('dragend', () => {
        if (!marker) {
          return;
        }

        const latlng = marker.getLatLng();
        options.onManualCoordsSet({ lat: latlng.lat, lng: latlng.lng });
      });
      syncMapInteractivity();
    }
  }

  function removeMarker() {
    if (marker) {
      marker.remove();
      marker = null;
    }
  }

  function renderReferencePoints() {
    if (!map) {
      return;
    }

    referenceLayer?.clearLayers();

    if (!options.referencePoints?.value?.length) {
      return;
    }

    if (!referenceLayer) {
      referenceLayer = leaflet.layerGroup().addTo(map);
    }

    for (const point of options.referencePoints.value) {
      leaflet
        .marker([point.lat, point.lng], {
          icon: cachedEmojiPin(point.icon ?? FORM_FIELD_ICONS.location, '#8a8a86'),
          interactive: false,
          opacity: 0.7,
        })
        .addTo(referenceLayer);
    }
  }

  function renderPreviewCandidates() {
    if (!map) {
      return;
    }

    candidateLayer?.clearLayers();

    const candidates = options.previewCandidates?.value;

    if (!candidates?.length) {
      return;
    }

    if (!candidateLayer) {
      candidateLayer = leaflet.layerGroup().addTo(map);
    }

    for (const [index, place] of candidates.entries()) {
      if (!Number.isFinite(place.lat) || !Number.isFinite(place.lng)) {
        continue;
      }

      const tooltipText = formatCandidateTooltip(place);
      const candidateMarker = leaflet
        .marker([place.lat, place.lng], {
          icon: cachedNumberedPreviewPin(index + 1),
          title: tooltipText,
          alt: tooltipText,
          interactive: true,
          zIndexOffset: CANDIDATE_MARKER_Z_INDEX_OFFSET,
        })
        .addTo(candidateLayer);

      candidateMarker.bindTooltip?.(escapeTooltipHtml(tooltipText), {
        direction: 'top',
        offset: [0, CANDIDATE_TOOLTIP_OFFSET_Y],
        opacity: 0.95,
        className: 'map-marker-tooltip location-candidate-tooltip',
      });

      bindMarkerActivation(candidateMarker, () => options.onSelectCandidate?.(place), {
        stopPropagation: true,
      });
    }
  }

  function clampPaddingPair(
    firstPx: number,
    secondPx: number,
    containerExtentPx: number
  ): [number, number] {
    const maxSum = Math.floor(containerExtentPx * MAX_CANDIDATE_FIT_PADDING_RATIO);
    const total = firstPx + secondPx;

    if (total <= maxSum || total <= 0) {
      return [firstPx, secondPx];
    }

    const scale = maxSum / total;
    return [
      Math.max(MIN_CANDIDATE_FIT_PADDING_PX, Math.floor(firstPx * scale)),
      Math.max(MIN_CANDIDATE_FIT_PADDING_PX, Math.floor(secondPx * scale)),
    ];
  }

  function getCandidateFitPadding(): {
    paddingTop: number;
    paddingBottom: number;
    paddingLeft: number;
    paddingRight: number;
  } {
    const { coveredTopPx, coveredLeftPx } = getCoveredOffsets();
    const isMobile = isMobileLayout();
    const isSearchOverlayingMap = !isMobile || !options.isDetailsVisible.value;

    let searchOverlayTopPx = 0;

    if (isSearchOverlayingMap) {
      if (options.searchBarEl?.value && options.mapEl.value) {
        const searchRect = options.searchBarEl.value.getBoundingClientRect();
        const mapRect = options.mapEl.value.getBoundingClientRect();

        if (searchRect.height > 0 && mapRect.height > 0) {
          searchOverlayTopPx = Math.max(0, Math.round(searchRect.bottom - mapRect.top));
        } else {
          searchOverlayTopPx = CANDIDATE_SEARCH_BAR_FALLBACK_TOP_PX;
        }
      } else {
        searchOverlayTopPx = CANDIDATE_SEARCH_BAR_FALLBACK_TOP_PX;
      }
    }

    let paddingLeft = coveredLeftPx + CANDIDATE_FIT_BASE_PADDING_PX;
    let paddingRight = CANDIDATE_FIT_BASE_PADDING_PX;
    let paddingTop = Math.max(coveredTopPx, searchOverlayTopPx) + CANDIDATE_FIT_PIN_TOP_EXTRA_PX;
    let paddingBottom = CANDIDATE_FIT_BOTTOM_PADDING_PX;

    if (map && typeof map.getSize === 'function') {
      const mapSize = map.getSize();

      if (mapSize && mapSize.x > 0 && mapSize.y > 0) {
        [paddingLeft, paddingRight] = clampPaddingPair(paddingLeft, paddingRight, mapSize.x);
        [paddingTop, paddingBottom] = clampPaddingPair(paddingTop, paddingBottom, mapSize.y);
      }
    }

    return {
      paddingTop,
      paddingBottom,
      paddingLeft,
      paddingRight,
    };
  }

  function fitCandidates(places: PlaceSearchResult[]) {
    if (!map) {
      return;
    }

    const validPlaces = places.filter(
      (place) => Number.isFinite(place.lat) && Number.isFinite(place.lng)
    );

    if (validPlaces.length === 0) {
      return;
    }

    if (validPlaces.length === 1) {
      centerOnPoint([validPlaces[0].lat, validPlaces[0].lng], CANDIDATE_SINGLE_ZOOM);
      return;
    }

    const { paddingTop, paddingBottom, paddingLeft, paddingRight } = getCandidateFitPadding();
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (typeof leaflet.latLngBounds === 'function' && typeof map.fitBounds === 'function') {
      const bounds = leaflet.latLngBounds(
        validPlaces.map((place): leaflet.LatLngExpression => [place.lat, place.lng])
      );
      map.fitBounds(bounds, {
        paddingTopLeft: [paddingLeft, paddingTop],
        paddingBottomRight: [paddingRight, paddingBottom],
        maxZoom: CANDIDATE_FIT_MAX_ZOOM,
        animate: !prefersReducedMotion,
      });
      return;
    }

    const avgLat = validPlaces.reduce((sum, place) => sum + place.lat, 0) / validPlaces.length;
    const avgLng = validPlaces.reduce((sum, place) => sum + place.lng, 0) / validPlaces.length;
    centerOnPoint([avgLat, avgLng]);
  }

  function startOwnLocation() {
    if (!navigator.geolocation) {
      return;
    }

    geoWatchId = navigator.geolocation.watchPosition(
      (position) => {
        if (!map) {
          return;
        }

        const latlng: leaflet.LatLngExpression = [
          position.coords.latitude,
          position.coords.longitude,
        ];

        if (ownLocationMarker) {
          ownLocationMarker.setLatLng(latlng);
        } else {
          ownLocationMarker = leaflet
            .marker(latlng, {
              icon: pulsingEmojiPin(OWN_LOCATION_ICON, '#2f6fed'),
              interactive: false,
            })
            .addTo(map!);
        }
      },
      () => {
        // Permission denied or unavailable - silently ignore
      },
      { enableHighAccuracy: true, maximumAge: 10_000 }
    );
  }

  function useOwnLocation() {
    if (!navigator.geolocation) {
      return;
    }

    locatingSelf.value = true;
    locateError.value = false;
    navigator.geolocation.getCurrentPosition(
      (position) => {
        locatingSelf.value = false;
        const { latitude, longitude } = position.coords;
        options.onManualCoordsSet({ lat: latitude, lng: longitude });
        nextTick(() => {
          centerOnPoint([latitude, longitude], OWN_LOCATION_ZOOM);
        });
      },
      () => {
        locatingSelf.value = false;
        locateError.value = true;
      },
      { enableHighAccuracy: true, maximumAge: 10_000 }
    );
  }

  if (getCurrentInstance()) {
    onMounted(async () => {
      await nextTick();

      if (!options.mapEl.value) {
        return;
      }

      const initial =
        options.modelValue.value ??
        options.proximityBias?.value ??
        options.center?.value ??
        FALLBACK_CENTER;
      const initialZoom = options.modelValue.value
        ? DEFAULT_PICKER_ZOOM
        : (options.zoom?.value ?? FALLBACK_ZOOM);

      map = leaflet
        .map(options.mapEl.value, {
          zoomControl: false,
          rotateControl: false,
          shiftKeyRotate: false,
          scrollWheelZoom: Boolean(options.disableMobileLock),
        })
        .setView([initial.lat, initial.lng], initialZoom);
      map.attributionControl.setPrefix(LEAFLET_ATTRIBUTION_PREFIX);
      leaflet
        .tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; OpenStreetMap-Mitwirkende',
          maxZoom: 19,
        })
        .addTo(map);

      if (options.modelValue.value) {
        placeMarker(options.modelValue.value.lat, options.modelValue.value.lng);
        centerOnPoint([options.modelValue.value.lat, options.modelValue.value.lng], initialZoom);
      } else if (
        options.isDetailsVisible.value &&
        (options.proximityBias?.value || options.center?.value)
      ) {
        centerOnPoint([initial.lat, initial.lng], initialZoom);
      }

      renderReferencePoints();
      renderPreviewCandidates();
      startOwnLocation();
      syncMapInteractivity();

      map.on('click', (e: leaflet.LeafletMouseEvent) => {
        const isMobile = isMobileLayout();
        const isLockedPreview =
          !options.disableMobileLock && isMobile && !isMobileMapExpanded.value;

        if (isLockedPreview) {
          toggleMobileMapExpanded();
          return;
        }

        options.onManualCoordsSet({ lat: e.latlng.lat, lng: e.latlng.lng });
      });

      resizeObserver = new ResizeObserver(() => {
        map?.invalidateSize();
        syncMapInteractivity();

        if (options.modelValue.value) {
          centerOnPoint([options.modelValue.value.lat, options.modelValue.value.lng]);
        }
      });
      resizeObserver.observe(options.mapEl.value);
    });

    onUnmounted(() => {
      resizeObserver?.disconnect();
      resizeObserver = null;

      if (geoWatchId != null) {
        navigator.geolocation.clearWatch(geoWatchId);
      }

      map?.remove();
      map = null;
      candidateLayer = null;
      referenceLayer = null;
    });
  }

  watch(
    options.modelValue,
    (val) => {
      if (val) {
        placeMarker(val.lat, val.lng);

        if (map && !isInternalCoordChange) {
          nextTick(() => {
            centerOnPoint([val.lat, val.lng], map?.getZoom() || DEFAULT_PICKER_ZOOM);
          });
        }

        isInternalCoordChange = false;
      } else {
        removeMarker();
      }
    },
    { deep: true }
  );

  if (options.referencePoints) {
    watch(options.referencePoints, renderReferencePoints, { deep: true });
  }

  if (options.previewCandidates) {
    watch(options.previewCandidates, renderPreviewCandidates, { deep: true });
  }

  watch(
    () => [options.isDetailsVisible.value, isMobileMapExpanded.value],
    ([detailsVisible]) => {
      if (!detailsVisible) {
        isMobileMapExpanded.value = false;
      }

      syncMapInteractivity();
    }
  );

  watch(
    () => options.proximityBias?.value ?? options.center?.value,
    (centerCoord) => {
      if (!map || options.modelValue.value || !centerCoord) {
        return;
      }

      centerOnPoint([centerCoord.lat, centerCoord.lng], options.zoom?.value ?? FALLBACK_ZOOM);
    }
  );

  return {
    locatingSelf,
    locateError,
    isMobileMapExpanded,
    toggleMobileMapExpanded,
    markInternalCoordChange,
    centerOnPoint,
    placeMarker,
    removeMarker,
    renderReferencePoints,
    renderPreviewCandidates,
    fitCandidates,
    useOwnLocation,
  };
}
