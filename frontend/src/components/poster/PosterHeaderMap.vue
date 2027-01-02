<script setup lang="ts">
import { computed, useId } from 'vue';
import type {
  PosterHeaderEdgeArrow,
  PosterHeaderMap,
  PosterHeaderMapPin,
} from '../../utils/tripPosterTypes';

const props = withDefaults(
  defineProps<{
    map: PosterHeaderMap;
    interactive?: boolean;
  }>(),
  {
    interactive: true,
  }
);

const emit = defineEmits<{
  (e: 'select-spot', spotId: number): void;
}>();

const MAX_ARROW_LABEL_CHARS = 16;
const MAX_PIN_LABEL_CHARS = 18;
const PIN_LABEL_CHAR_WIDTH = 5.2;
const PIN_LABEL_HEIGHT = 15;
const PIN_LABEL_MIN_WIDTH = 34;
const PIN_LABEL_PADDING = 10;
const PIN_LABEL_OFFSET_Y = 12;
const PIN_LABEL_BOTTOM_BUFFER = 8;
const PIN_LABEL_BASELINE_OFFSET = 3;
const PIN_RADIUS_BASECAMP = 7;
const PIN_RADIUS_CENTER = 6.5;
const PIN_RADIUS_SPOT = 5;
const MAX_ALWAYS_LABELED_PINS = 5;
const ARROW_LABEL_HEIGHT = 14;
const ARROW_LABEL_MIN_WIDTH = 44;
const ARROW_LABEL_PADDING = 10;
const ARROW_LABEL_CHAR_WIDTH = 4.9;
const ARROW_LABEL_OFFSET_Y = 4;
const ARROW_LABEL_BASELINE_OFFSET = 3;
const FRAME_CLAMP_MARGIN = 6;
const COMPASS_OFFSET = 22;
const COMPASS_RADIUS = 11;
const GRID_SPACING = 18;
const CLUSTER_OFFSET_X = 11;
const CLUSTER_OFFSET_Y = -9;

const patternId = useId();
const arrowMarkerTravelId = useId();
const arrowMarkerCoralId = useId();

const hasBasecampPins = computed(() => props.map.pins.some((pin) => pin.kind === 'basecamp'));
const hasSpotPins = computed(() =>
  props.map.pins.some((pin) => pin.kind === 'spot' || pin.kind === 'trip-center')
);
const hasRouteSegments = computed(() =>
  props.map.segments.some((seg) => seg.kind === 'route' || seg.kind === 'arc')
);
const hasTrackSegments = computed(() => props.map.segments.some((seg) => seg.kind === 'track'));

const mapAriaLabel = computed(() => {
  const parts: string[] = [];

  if (props.map.pins.length > 0) {
    parts.push(`${props.map.pins.length} Orte`);
  }

  if (props.map.segments.length > 0) {
    parts.push(`${props.map.segments.length} Routenabschnitte`);
  }

  if (props.map.edgeArrows.length > 0) {
    parts.push(`${props.map.edgeArrows.length} An- oder Abreisen`);
  }

  if (parts.length === 0) {
    return 'Schematische Routenkarte';
  }

  return `Schematische Routenkarte mit ${parts.join(', ')}`;
});

function truncateLabel(value: string, maxChars: number): string {
  const trimmed = value.trim();

  if (trimmed.length <= maxChars) {
    return trimmed;
  }

  return `${trimmed.slice(0, maxChars - 1).trimEnd()}…`;
}

function clamp(value: number, min: number, max: number): number {
  if (max < min) {
    return min;
  }

  return Math.max(min, Math.min(max, value));
}

function pinRadius(pin: PosterHeaderMapPin): number {
  if (pin.kind === 'basecamp') {
    return PIN_RADIUS_BASECAMP;
  }

  if (pin.kind === 'trip-center') {
    return PIN_RADIUS_CENTER;
  }

  return PIN_RADIUS_SPOT;
}

function pinAriaLabel(pin: PosterHeaderMapPin): string {
  const prefix = pin.kind === 'basecamp' ? 'Basislager' : 'Ort';
  const suffix = pin.clusterCount > 1 ? ` (+${pin.clusterCount - 1} weitere in der Nähe)` : '';
  return `${prefix}: ${pin.title}${suffix}`;
}

function shouldShowPinLabel(pin: PosterHeaderMapPin): boolean {
  return (
    pin.kind === 'basecamp' ||
    pin.kind === 'trip-center' ||
    props.map.pins.length <= MAX_ALWAYS_LABELED_PINS
  );
}

function pinLabelLayout(pin: PosterHeaderMapPin): {
  text: string;
  rectX: number;
  rectY: number;
  rectWidth: number;
  textX: number;
  textY: number;
} {
  const text = truncateLabel(pin.title, MAX_PIN_LABEL_CHARS);
  const rectWidth = Math.max(
    PIN_LABEL_MIN_WIDTH,
    Math.round(text.length * PIN_LABEL_CHAR_WIDTH + PIN_LABEL_PADDING)
  );
  const placeAbove =
    pin.y > props.map.height - (PIN_LABEL_HEIGHT + PIN_LABEL_OFFSET_Y + PIN_LABEL_BOTTOM_BUFFER);
  const rawRectY = placeAbove
    ? pin.y - PIN_LABEL_OFFSET_Y - PIN_LABEL_HEIGHT
    : pin.y + PIN_LABEL_OFFSET_Y;
  const rectX = clamp(
    pin.x - rectWidth / 2,
    FRAME_CLAMP_MARGIN,
    props.map.width - rectWidth - FRAME_CLAMP_MARGIN
  );
  const rectY = clamp(
    rawRectY,
    FRAME_CLAMP_MARGIN,
    props.map.height - PIN_LABEL_HEIGHT - FRAME_CLAMP_MARGIN
  );

  return {
    text,
    rectX,
    rectY,
    rectWidth,
    textX: rectX + rectWidth / 2,
    textY: rectY + PIN_LABEL_HEIGHT / 2 + PIN_LABEL_BASELINE_OFFSET,
  };
}

function arrowLabelLayout(arrow: PosterHeaderEdgeArrow): {
  text: string;
  rectX: number;
  rectY: number;
  rectWidth: number;
  textX: number;
  textY: number;
} {
  const prefix = arrow.kind === 'arrival' ? 'Anreise' : 'Abreise';
  const shortName = arrow.label.trim() ? truncateLabel(arrow.label, MAX_ARROW_LABEL_CHARS) : '';
  const text = shortName ? `${prefix}: ${shortName}` : prefix;
  const rectWidth = Math.max(
    ARROW_LABEL_MIN_WIDTH,
    Math.round(text.length * ARROW_LABEL_CHAR_WIDTH + ARROW_LABEL_PADDING)
  );
  const rawX = arrow.edgeX - rectWidth / 2;
  const rawY =
    arrow.edgeY < props.map.height / 2
      ? arrow.edgeY + ARROW_LABEL_OFFSET_Y
      : arrow.edgeY - ARROW_LABEL_HEIGHT - ARROW_LABEL_OFFSET_Y;
  const rectX = clamp(rawX, FRAME_CLAMP_MARGIN, props.map.width - rectWidth - FRAME_CLAMP_MARGIN);
  const rectY = clamp(
    rawY,
    FRAME_CLAMP_MARGIN,
    props.map.height - ARROW_LABEL_HEIGHT - FRAME_CLAMP_MARGIN
  );

  return {
    text,
    rectX,
    rectY,
    rectWidth,
    textX: rectX + rectWidth / 2,
    textY: rectY + ARROW_LABEL_HEIGHT / 2 + ARROW_LABEL_BASELINE_OFFSET,
  };
}

function handlePinSelect(pin: PosterHeaderMapPin): void {
  if (!props.interactive || pin.spotId == null) {
    return;
  }

  emit('select-spot', pin.spotId);
}
</script>

<template>
  <figure class="poster-header-map">
    <svg
      class="poster-header-map-svg"
      :viewBox="map.viewBox"
      role="img"
      :aria-label="mapAriaLabel"
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        <pattern
          :id="patternId"
          :width="GRID_SPACING"
          :height="GRID_SPACING"
          patternUnits="userSpaceOnUse"
        >
          <circle :cx="GRID_SPACING / 2" :cy="GRID_SPACING / 2" r="1.2" class="map-grid-dot" />
        </pattern>
        <marker
          :id="arrowMarkerTravelId"
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="5.5"
          markerHeight="5.5"
          orient="auto-start-reverse"
        >
          <path d="M 1 1 L 9 5 L 1 9 z" class="map-arrow-head is-travel" />
        </marker>
        <marker
          :id="arrowMarkerCoralId"
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="5.5"
          markerHeight="5.5"
          orient="auto-start-reverse"
        >
          <path d="M 1 1 L 9 5 L 1 9 z" class="map-arrow-head is-coral" />
        </marker>
      </defs>

      <rect x="0" y="0" :width="map.width" :height="map.height" rx="14" class="map-background" />
      <rect
        x="0"
        y="0"
        :width="map.width"
        :height="map.height"
        rx="14"
        :fill="`url(#${patternId})`"
      />

      <!-- Stilisierter Kompass -->
      <g
        class="map-compass"
        :transform="`translate(${map.width - COMPASS_OFFSET}, ${COMPASS_OFFSET})`"
        aria-hidden="true"
      >
        <circle cx="0" cy="0" :r="COMPASS_RADIUS" class="map-compass-ring" />
        <path d="M 0 -7 L 2.5 0 L 0 7 L -2.5 0 Z" class="map-compass-needle" />
        <path d="M 0 -7 L 2.5 0 L -2.5 0 Z" class="map-compass-north" />
      </g>

      <!-- Routen- & Track-Segmente -->
      <g class="map-segments">
        <path
          v-for="(seg, idx) in map.segments"
          :key="`seg-${idx}`"
          :d="seg.path"
          class="map-segment"
          :class="[`is-${seg.kind}`, { 'is-travel': seg.role != null }]"
        />
      </g>

      <!-- Ein- / Ausfliegende Heimat-Randpfeile -->
      <g class="map-edge-arrows">
        <g v-for="(arrow, idx) in map.edgeArrows" :key="`arrow-${idx}`">
          <path
            :d="arrow.path"
            class="map-edge-arrow"
            :class="`is-${arrow.kind}`"
            :marker-end="`url(#${arrow.kind === 'arrival' ? arrowMarkerTravelId : arrowMarkerCoralId})`"
          />
          <g class="map-arrow-label-group">
            <rect
              :x="arrowLabelLayout(arrow).rectX"
              :y="arrowLabelLayout(arrow).rectY"
              :width="arrowLabelLayout(arrow).rectWidth"
              :height="ARROW_LABEL_HEIGHT"
              rx="7"
              class="map-arrow-label-bg"
              :class="`is-${arrow.kind}`"
            />
            <text
              :x="arrowLabelLayout(arrow).textX"
              :y="arrowLabelLayout(arrow).textY"
              text-anchor="middle"
              class="map-arrow-label-text"
              :class="`is-${arrow.kind}`"
            >
              {{ arrowLabelLayout(arrow).text }}
            </text>
          </g>
        </g>
      </g>

      <!-- Pins -->
      <g class="map-pins">
        <template v-for="pin in map.pins" :key="pin.id">
          <g
            v-if="interactive && pin.spotId != null"
            class="map-pin is-interactive"
            :class="`is-${pin.kind}`"
            role="button"
            tabindex="0"
            :aria-label="pinAriaLabel(pin)"
            @click="handlePinSelect(pin)"
            @keydown.enter.prevent="handlePinSelect(pin)"
            @keydown.space.prevent="handlePinSelect(pin)"
          >
            <circle :cx="pin.x" :cy="pin.y" :r="pinRadius(pin) + 3" class="map-pin-halo" />
            <circle :cx="pin.x" :cy="pin.y" :r="pinRadius(pin)" class="map-pin-dot" />
            <g v-if="pin.clusterCount > 1" class="map-pin-cluster" aria-hidden="true">
              <rect
                :x="pin.x + CLUSTER_OFFSET_X - 9"
                :y="pin.y + CLUSTER_OFFSET_Y - 7"
                width="19"
                height="13"
                rx="6.5"
                class="map-pin-cluster-bg"
              />
              <text
                :x="pin.x + CLUSTER_OFFSET_X + 0.5"
                :y="pin.y + CLUSTER_OFFSET_Y + 2.5"
                text-anchor="middle"
                class="map-pin-cluster-text"
              >
                +{{ pin.clusterCount - 1 }}
              </text>
            </g>
            <g v-if="shouldShowPinLabel(pin)" class="map-pin-label" aria-hidden="true">
              <rect
                :x="pinLabelLayout(pin).rectX"
                :y="pinLabelLayout(pin).rectY"
                :width="pinLabelLayout(pin).rectWidth"
                :height="PIN_LABEL_HEIGHT"
                rx="7.5"
                class="map-pin-label-bg"
              />
              <text
                :x="pinLabelLayout(pin).textX"
                :y="pinLabelLayout(pin).textY"
                text-anchor="middle"
                class="map-pin-label-text"
              >
                {{ pinLabelLayout(pin).text }}
              </text>
            </g>
          </g>
          <g v-else class="map-pin" :class="`is-${pin.kind}`">
            <circle :cx="pin.x" :cy="pin.y" :r="pinRadius(pin) + 3" class="map-pin-halo" />
            <circle :cx="pin.x" :cy="pin.y" :r="pinRadius(pin)" class="map-pin-dot" />
            <g v-if="pin.clusterCount > 1" class="map-pin-cluster" aria-hidden="true">
              <rect
                :x="pin.x + CLUSTER_OFFSET_X - 9"
                :y="pin.y + CLUSTER_OFFSET_Y - 7"
                width="19"
                height="13"
                rx="6.5"
                class="map-pin-cluster-bg"
              />
              <text
                :x="pin.x + CLUSTER_OFFSET_X + 0.5"
                :y="pin.y + CLUSTER_OFFSET_Y + 2.5"
                text-anchor="middle"
                class="map-pin-cluster-text"
              >
                +{{ pin.clusterCount - 1 }}
              </text>
            </g>
            <g v-if="shouldShowPinLabel(pin)" class="map-pin-label" aria-hidden="true">
              <rect
                :x="pinLabelLayout(pin).rectX"
                :y="pinLabelLayout(pin).rectY"
                :width="pinLabelLayout(pin).rectWidth"
                :height="PIN_LABEL_HEIGHT"
                rx="7.5"
                class="map-pin-label-bg"
              />
              <text
                :x="pinLabelLayout(pin).textX"
                :y="pinLabelLayout(pin).textY"
                text-anchor="middle"
                class="map-pin-label-text"
              >
                {{ pinLabelLayout(pin).text }}
              </text>
            </g>
          </g>
        </template>
      </g>
    </svg>

    <figcaption
      v-if="hasBasecampPins || hasSpotPins || hasRouteSegments || hasTrackSegments"
      class="poster-header-map-legend"
    >
      <span v-if="hasBasecampPins" class="legend-item">
        <span class="legend-dot is-basecamp" aria-hidden="true" />
        Basislager
      </span>
      <span v-if="hasSpotPins" class="legend-item">
        <span class="legend-dot is-spot" aria-hidden="true" />
        Orte
      </span>
      <span v-if="hasRouteSegments" class="legend-item">
        <span class="legend-line is-route" aria-hidden="true" />
        Route
      </span>
      <span v-if="hasTrackSegments" class="legend-item">
        <span class="legend-line is-track" aria-hidden="true" />
        GPS-Track
      </span>
    </figcaption>
  </figure>
</template>

<style lang="scss" scoped>
.poster-header-map {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  width: 100%;
  min-width: 0;
}

.poster-header-map-svg {
  display: block;
  width: 100%;
  height: auto;
  border-radius: var(--radius-md-squircle);
  corner-shape: squircle;
  border: 2px solid var(--color-poster-paper);
  box-shadow: var(--shadow-sm);
  background: var(--color-poster-map-bg);
}

.map-background {
  fill: var(--color-poster-map-bg);
}

.map-grid-dot {
  fill: var(--color-poster-map-grid);
}

.map-compass-ring {
  fill: var(--color-poster-paper);
  stroke: var(--color-poster-border-strong);
  stroke-width: 1.2;
}

.map-compass-needle {
  fill: var(--color-poster-sky-soft);
  stroke: var(--color-poster-ink-muted);
  stroke-width: 0.7;
}

.map-compass-north {
  fill: var(--color-poster-coral);
}

.map-segment {
  fill: none;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.map-segment.is-route {
  stroke: var(--color-poster-route-line);
  stroke-width: 2.6;
}

.map-segment.is-route.is-travel {
  stroke: var(--color-poster-route-travel);
}

.map-segment.is-arc {
  stroke: var(--color-poster-coral);
  stroke-width: 2.2;
  stroke-dasharray: 5 4;
}

.map-segment.is-arc.is-travel {
  stroke: var(--color-poster-route-travel);
}

.map-segment.is-track {
  stroke: var(--color-poster-route-track);
  stroke-width: 2;
  opacity: 0.9;
}

.map-edge-arrow {
  fill: none;
  stroke-width: 2.2;
  stroke-dasharray: 4 3;
  stroke-linecap: round;
}

.map-edge-arrow.is-arrival {
  stroke: var(--color-poster-route-travel);
}

.map-edge-arrow.is-departure {
  stroke: var(--color-poster-coral);
}

.map-arrow-head.is-travel {
  fill: var(--color-poster-route-travel);
}

.map-arrow-head.is-coral {
  fill: var(--color-poster-coral);
}

.map-arrow-label-bg {
  fill: var(--color-poster-paper);
  stroke-width: 1.2;
}

.map-arrow-label-bg.is-arrival {
  stroke: var(--color-poster-teal);
}

.map-arrow-label-bg.is-departure {
  stroke: var(--color-poster-coral);
}

.map-arrow-label-text {
  font-family: var(--font-sans);
  font-size: 8px;
  font-weight: 700;
}

.map-arrow-label-text.is-arrival {
  fill: var(--color-poster-teal-ink);
}

.map-arrow-label-text.is-departure {
  fill: var(--color-poster-coral-ink);
}

.map-pin-halo {
  fill: var(--color-poster-paper);
  opacity: 0.95;
}

.map-pin.is-basecamp .map-pin-dot {
  fill: var(--color-poster-sun);
  stroke: var(--color-poster-coral);
  stroke-width: 2.2;
}

.map-pin.is-spot .map-pin-dot {
  fill: var(--color-poster-sky);
  stroke: var(--color-poster-paper);
  stroke-width: 1.5;
}

.map-pin.is-trip-center .map-pin-dot {
  fill: var(--color-poster-berry);
  stroke: var(--color-poster-paper);
  stroke-width: 1.8;
}

.map-pin.is-interactive {
  cursor: pointer;
  transition: transform var(--transition-fast);
  transform-box: fill-box;
  transform-origin: center;
}

.map-pin.is-interactive:hover .map-pin-halo,
.map-pin.is-interactive:focus-visible .map-pin-halo {
  stroke: var(--focus-ring-color);
  stroke-width: 2.4;
}

.map-pin.is-interactive:focus-visible {
  outline: none;
}

.map-pin-cluster-bg {
  fill: var(--color-poster-berry);
  stroke: var(--color-poster-paper);
  stroke-width: 1;
}

.map-pin-cluster-text {
  fill: var(--color-poster-paper);
  font-family: var(--font-sans);
  font-size: 7.5px;
  font-weight: 700;
}

.map-pin-label-bg {
  fill: var(--color-poster-paper);
  stroke: var(--color-poster-border-strong);
  stroke-width: 0.9;
  opacity: 0.95;
}

.map-pin-label-text {
  fill: var(--color-poster-ink);
  font-family: var(--font-sans);
  font-size: 8px;
  font-weight: 600;
}

.poster-header-map-legend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-xs) var(--space-md);
  font-size: var(--font-size-xs);
  color: var(--color-poster-ink-muted);
  padding-inline: var(--space-xs);
}

.legend-item {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
}

.legend-dot {
  width: 9px;
  height: 9px;
  border-radius: var(--radius-pill);
  flex-shrink: 0;
}

.legend-dot.is-basecamp {
  background: var(--color-poster-sun);
  border: 2px solid var(--color-poster-coral);
}

.legend-dot.is-spot {
  background: var(--color-poster-sky);
}

.legend-line {
  width: 14px;
  height: 3px;
  border-radius: var(--radius-pill);
  flex-shrink: 0;
}

.legend-line.is-route {
  background: var(--color-poster-route-line);
}

.legend-line.is-track {
  background: var(--color-poster-route-track);
}

@media (forced-colors: active) {
  .poster-header-map-svg {
    border-color: CanvasText;
  }
}

@media (prefers-reduced-motion: reduce) {
  .map-pin.is-interactive {
    transition: none;
  }
}
</style>
