<script setup lang="ts">
import type { PosterRouteVignette } from '../../utils/tripPosterTypes';

withDefaults(
  defineProps<{
    vignette: PosterRouteVignette;
    variant?: 'tour' | 'track';
  }>(),
  {
    variant: 'tour',
  }
);
</script>

<template>
  <svg
    class="poster-mini-route-svg"
    :class="`variant-${variant}`"
    :viewBox="vignette.viewBox"
    aria-hidden="true"
    focusable="false"
    preserveAspectRatio="xMidYMid meet"
  >
    <rect x="0" y="0" :width="vignette.width" :height="vignette.height" class="mini-route-bg" />

    <path
      v-for="(seg, idx) in vignette.segments"
      :key="`seg-${idx}`"
      :d="seg.path"
      class="mini-route-segment"
      :class="`is-${seg.kind}`"
    />

    <g
      v-for="(pin, idx) in vignette.pins"
      :key="pin.spotId != null ? `pin-${pin.spotId}-${idx}` : `pin-${idx}`"
      class="mini-route-pin"
      :class="{
        'is-start': pin.isStart,
        'is-end': pin.isEnd && !pin.isStart,
      }"
    >
      <circle
        :cx="pin.x"
        :cy="pin.y"
        :r="pin.isStart || pin.isEnd ? 5.5 : 4"
        class="mini-pin-halo"
      />
      <circle
        :cx="pin.x"
        :cy="pin.y"
        :r="pin.isStart || pin.isEnd ? 3.8 : 2.6"
        class="mini-pin-dot"
      />
    </g>
  </svg>
</template>

<style lang="scss" scoped>
.poster-mini-route-svg {
  display: block;
  width: 100%;
  height: auto;
  overflow: hidden;
  @include concentric-child($fallback: var(--radius-sm), $min: var(--radius-sm), $squircle: true);
  border: 1px solid var(--color-poster-border);
  background: var(--color-poster-map-bg);
}

.mini-route-bg {
  fill: var(--color-poster-map-bg);
}

.mini-route-segment {
  fill: none;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.mini-route-segment.is-route {
  stroke: var(--color-poster-route-line);
  stroke-width: 2.6;
}

.mini-route-segment.is-arc {
  stroke: var(--color-poster-coral);
  stroke-width: 2;
  stroke-dasharray: 4 3;
}

.mini-route-segment.is-track {
  stroke: var(--color-poster-route-track);
  stroke-width: 2.4;
}

.mini-pin-halo {
  fill: var(--color-poster-paper);
}

.mini-pin-dot {
  fill: var(--color-poster-sky);
}

.mini-route-pin.is-start .mini-pin-dot {
  fill: var(--color-poster-teal);
}

.mini-route-pin.is-end .mini-pin-dot {
  fill: var(--color-poster-coral);
}

.variant-track .mini-route-pin.is-end .mini-pin-dot {
  fill: var(--color-poster-berry);
}
</style>
