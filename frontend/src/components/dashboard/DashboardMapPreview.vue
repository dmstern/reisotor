<script setup lang="ts">
import { computed } from 'vue';

const props = withDefaults(
  defineProps<{
    spotsCount: number;
    excursionsCount: number;
    tracksCount?: number;
  }>(),
  {
    tracksCount: 0,
  }
);

const MIN_SPOTS_FOR_TERTIARY_PIN = 3;

const hasRoute = computed(() => props.excursionsCount > 0 || props.tracksCount > 0);
const showPrimaryPin = computed(() => props.spotsCount >= 1);
const showSecondaryPin = computed(() => props.spotsCount >= 2 || props.excursionsCount >= 1);
const showTertiaryPin = computed(
  () => props.spotsCount >= MIN_SPOTS_FOR_TERTIARY_PIN || props.tracksCount >= 1
);
</script>

<template>
  <div class="map-preview-stage" aria-hidden="true">
    <div class="folded-map">
      <div class="map-panel map-panel--left">
        <span class="map-park map-park--left" />
        <span class="map-road map-road--h1" />
        <span class="map-road map-road--v1" />
        <span v-if="showPrimaryPin" class="map-pin map-pin--primary">
          <span class="map-pin-dot" />
        </span>
      </div>

      <div class="map-panel map-panel--center">
        <span class="map-water" />
        <span class="map-park map-park--center" />
        <span class="map-road map-road--h2" />
        <span v-if="showSecondaryPin" class="map-pin map-pin--secondary">
          <span class="map-pin-dot" />
        </span>
        <span class="map-compass">N</span>
      </div>

      <div class="map-panel map-panel--right">
        <span class="map-park map-park--right" />
        <span class="map-road map-road--h3" />
        <span class="map-road map-road--v2" />
        <span v-if="showTertiaryPin" class="map-pin map-pin--tertiary">
          <span class="map-pin-dot" />
        </span>
      </div>

      <svg
        v-if="hasRoute"
        class="map-route-svg"
        viewBox="0 0 108 68"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M 18 46 C 34 38, 42 18, 56 26 C 68 33, 76 48, 92 22"
          class="map-route-line"
          stroke-width="2.2"
          stroke-linecap="round"
          stroke-dasharray="4 3"
        />
      </svg>
    </div>
  </div>
</template>

<style lang="scss" scoped>
@use './previewHover' as *;

.map-preview-stage {
  position: relative;
  width: 120px;
  height: 80px;
  margin: 0 auto;
  perspective: 600px;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: auto;
  user-select: none;
}

.folded-map {
  position: relative;
  width: 108px;
  height: 68px;
  display: flex;
  border-radius: var(--radius-xs);
  box-shadow:
    0 5px 14px rgba(0, 0, 0, 0.16),
    0 1px 3px rgba(0, 0, 0, 0.08);
  transform: rotateX(10deg) rotateZ(-1.5deg);
  overflow: visible;
  @include preview-spring-and(box-shadow, 0.26s, $preview-duration);
}

:root[data-theme='dark'] .folded-map {
  box-shadow:
    0 6px 16px rgba(0, 0, 0, 0.48),
    0 2px 4px rgba(0, 0, 0, 0.28);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .folded-map {
    box-shadow:
      0 6px 16px rgba(0, 0, 0, 0.48),
      0 2px 4px rgba(0, 0, 0, 0.28);
  }
}

.map-panel {
  position: relative;
  flex: 1;
  height: 100%;
  background: #f5f2e8;
  border: 1px solid rgba(15, 23, 42, 0.08);
  overflow: hidden;
  @include preview-spring-transform($preview-duration-slow);
}

:root[data-theme='dark'] .map-panel {
  background: #1f2924;
  border-color: rgba(255, 255, 255, 0.12);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .map-panel {
    background: #1f2924;
    border-color: rgba(255, 255, 255, 0.12);
  }
}

.map-panel--left {
  border-top-left-radius: var(--radius-xs);
  border-bottom-left-radius: var(--radius-xs);
  transform-origin: right center;
  transform: skewY(4deg);
  background: linear-gradient(110deg, #f5f2e8 0%, #eae4d3 100%);
}

:root[data-theme='dark'] .map-panel--left {
  background: linear-gradient(110deg, #212e27 0%, #19241e 100%);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .map-panel--left {
    background: linear-gradient(110deg, #212e27 0%, #19241e 100%);
  }
}

.map-panel--center {
  margin-top: 2px;
  transform: skewY(-4deg);
  background: linear-gradient(90deg, #ede9da 0%, #f8f6ee 50%, #e7e2d1 100%);
}

:root[data-theme='dark'] .map-panel--center {
  background: linear-gradient(90deg, #1b2620 0%, #24332b 55%, #18231d 100%);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .map-panel--center {
    background: linear-gradient(90deg, #1b2620 0%, #24332b 55%, #18231d 100%);
  }
}

.map-panel--right {
  border-top-right-radius: var(--radius-xs);
  border-bottom-right-radius: var(--radius-xs);
  transform-origin: left center;
  transform: skewY(4deg);
  background: linear-gradient(90deg, #f6f3ea 0%, #e6e0cf 100%);
}

:root[data-theme='dark'] .map-panel--right {
  background: linear-gradient(90deg, #223029 0%, #1a2620 100%);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .map-panel--right {
    background: linear-gradient(90deg, #223029 0%, #1a2620 100%);
  }
}

.map-park {
  position: absolute;
  border-radius: var(--radius-2xs);
  background: rgba(0, 131, 0, 0.22);
}

:root[data-theme='dark'] .map-park {
  background: rgba(52, 211, 153, 0.2);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .map-park {
    background: rgba(52, 211, 153, 0.2);
  }
}

.map-park--left {
  top: 8px;
  left: 4px;
  width: 22px;
  height: 18px;
  border-radius: var(--radius-pill);
}

.map-park--center {
  bottom: 6px;
  left: 6px;
  width: 20px;
  height: 14px;
}

.map-park--right {
  top: 10px;
  right: 4px;
  width: 18px;
  height: 22px;
}

.map-water {
  position: absolute;
  top: -8px;
  right: -4px;
  width: 14px;
  height: 82px;
  background: rgba(42, 120, 214, 0.28);
  border-radius: var(--radius-pill);
  transform: rotate(18deg);
}

:root[data-theme='dark'] .map-water {
  background: rgba(96, 165, 250, 0.28);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .map-water {
    background: rgba(96, 165, 250, 0.28);
  }
}

.map-road {
  position: absolute;
  background: rgba(255, 255, 255, 0.85);
}

:root[data-theme='dark'] .map-road {
  background: rgba(203, 213, 225, 0.28);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .map-road {
    background: rgba(203, 213, 225, 0.28);
  }
}

.map-road--h1 {
  top: 38px;
  left: 0;
  right: 0;
  height: 2px;
  transform: rotate(-8deg);
}

.map-road--v1 {
  top: 0;
  bottom: 0;
  left: 16px;
  width: 2px;
}

.map-road--h2 {
  top: 28px;
  left: 0;
  right: 0;
  height: 2px;
  transform: rotate(10deg);
}

.map-road--h3 {
  top: 42px;
  left: 0;
  right: 0;
  height: 2px;
  transform: rotate(-12deg);
}

.map-road--v2 {
  top: 0;
  bottom: 0;
  right: 12px;
  width: 2px;
}

.map-route-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  z-index: 2;
}

.map-route-line {
  stroke: #008300;
  stroke-dashoffset: 0;
  transition: stroke-dashoffset 0.65s $preview-ease-smooth;
}

:root[data-theme='dark'] .map-route-line {
  stroke: #4ade80;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .map-route-line {
    stroke: #4ade80;
  }
}

.map-pin {
  position: absolute;
  width: 11px;
  height: 11px;
  border-radius: var(--radius-pill);
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.25);
  z-index: 3;
  @include preview-spring-transform($preview-duration-fast);
}

.map-pin-dot {
  width: 4px;
  height: 4px;
  border-radius: var(--radius-pill);
  background: #ffffff;
}

.map-pin--primary {
  left: 12px;
  bottom: 18px;
  background: #e34948;
  transition-delay: 35ms;
}

.map-pin--secondary {
  left: 15px;
  top: 18px;
  background: #008300;
  transition-delay: 105ms;
}

.map-pin--tertiary {
  right: 10px;
  top: 14px;
  background: #2a78d6;
  transition-delay: 175ms;
}

.map-compass {
  position: absolute;
  top: 4px;
  left: 4px;
  width: 12px;
  height: 12px;
  border-radius: var(--radius-pill);
  background: rgba(255, 255, 255, 0.86);
  border: 1px solid rgba(0, 131, 0, 0.35);
  color: #008300;
  font-size: 0.34rem;
  font-weight: 800;
  line-height: var(--line-height-none);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 2;
  @include preview-spring-transform($preview-duration-slow, 40ms);
}

:root[data-theme='dark'] .map-compass {
  background: rgba(15, 23, 42, 0.82);
  border-color: rgba(74, 222, 128, 0.45);
  color: #4ade80;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .map-compass {
    background: rgba(15, 23, 42, 0.82);
    border-color: rgba(74, 222, 128, 0.45);
    color: #4ade80;
  }
}

@include tile-hover-motion('.map-preview-stage') {
  .folded-map {
    transform: rotateX(2deg) rotateZ(0deg) translateY(-4px) scale(1.04);
    box-shadow:
      0 9px 20px rgba(0, 0, 0, 0.22),
      0 3px 6px rgba(0, 0, 0, 0.12);
  }

  .map-panel--left {
    transform: skewY(0.8deg);
  }

  .map-panel--center {
    transform: skewY(-0.8deg);
  }

  .map-panel--right {
    transform: skewY(0.8deg);
  }

  .map-pin {
    transform: translateY(-5px) scale(1.18);
  }

  .map-route-line {
    stroke-dashoffset: -14;
  }

  .map-compass {
    transform: rotate(24deg) scale(1.12);
  }
}
</style>
