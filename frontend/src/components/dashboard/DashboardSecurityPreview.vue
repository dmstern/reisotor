<script setup lang="ts">
import ReisotorRobot from '../ReisotorRobot.vue';

defineProps<{
  destination?: string | null;
}>();
</script>

<template>
  <div class="security-preview-stage" aria-hidden="true">
    <!-- Holografische Radar-Plattform -->
    <div class="radar-dish">
      <!-- Konzentrische Radarringe & Fadenkreuz -->
      <div class="radar-rings">
        <span class="ring ring-outer" />
        <span class="ring ring-mid" />
        <span class="ring ring-inner" />
        <span class="ring ring-ping" />
        <span class="crosshair crosshair-h" />
        <span class="crosshair crosshair-v" />
      </div>

      <!-- Rotierender Radar-Scanner-Strahl -->
      <div class="radar-sweep" />

      <!-- Reisotor Roboter schwebt über dem Scanner -->
      <div class="robot-wrap">
        <ReisotorRobot size="54px" phase="scanning" />
      </div>

      <!-- Status-Badge -->
      <div class="status-pill">
        <span class="status-dot" />
        <span class="status-label">BEREIT</span>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
@use './previewHover' as *;

.security-preview-stage {
  position: relative;
  width: 90px;
  height: 80px;
  margin: 0 auto;
  perspective: 600px;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: auto;
  user-select: none;
}

.radar-dish {
  position: relative;
  width: 78px;
  height: 74px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}

/* Konzentrische Radar-Ringe */
.radar-rings {
  position: absolute;
  bottom: 4px;
  width: 66px;
  height: 32px;
  border-radius: var(--radius-pill);
  transform: rotateX(60deg);
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}

.ring {
  position: absolute;
  border-radius: var(--radius-full);
  border: 1px solid rgba(234, 88, 12, 0.4);
}

.ring-outer {
  width: 66px;
  height: 66px;
  box-shadow: 0 0 8px rgba(234, 88, 12, 0.2);
  @include preview-spring-and(border-color, 0.26s, $preview-duration);
}

.ring-mid {
  width: 44px;
  height: 44px;
  @include preview-spring-and(border-color, 0.26s, $preview-duration, 40ms);
}

.ring-inner {
  width: 22px;
  height: 22px;
  background: rgba(234, 88, 12, 0.15);
}

.ring-ping {
  width: 66px;
  height: 66px;
  border: 2px solid rgba(234, 88, 12, 0.72);
  opacity: 0;
  transform: scale(0.35);
  pointer-events: none;
}

.crosshair {
  position: absolute;
  background: rgba(234, 88, 12, 0.3);
}

.crosshair-h {
  width: 66px;
  height: 1px;
}

.crosshair-v {
  width: 1px;
  height: 66px;
}

/* Radar-Sweep */
.radar-sweep {
  position: absolute;
  bottom: 4px;
  width: 66px;
  height: 32px;
  border-radius: var(--radius-pill);
  transform: rotateX(60deg);
  background: conic-gradient(
    from 0deg,
    rgba(234, 88, 12, 0) 0deg,
    rgba(234, 88, 12, 0.4) 60deg,
    rgba(234, 88, 12, 0) 65deg
  );
  opacity: 0.35;
  transition: opacity 0.32s $preview-ease-smooth;
  pointer-events: none;
}

@keyframes radar-spin {
  from {
    transform: rotateX(60deg) rotateZ(0deg);
  }
  to {
    transform: rotateX(60deg) rotateZ(360deg);
  }
}

/* Roboter im Zentrum */
.robot-wrap {
  position: relative;
  z-index: 2;
  margin-top: -6px;
  filter: drop-shadow(0 4px 10px rgba(0, 0, 0, 0.2));
  --robot-scanner-opacity: 0;
  @include preview-spring-transform($preview-duration);

  @media (prefers-reduced-motion: no-preference) {
    --robot-animation-play-state: paused;
  }
}

:root[data-theme='dark'] .robot-wrap {
  filter: drop-shadow(0 4px 12px rgba(234, 88, 12, 0.35));
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .robot-wrap {
    filter: drop-shadow(0 4px 12px rgba(234, 88, 12, 0.35));
  }
}

/* Status-Pill */
.status-pill {
  position: absolute;
  bottom: 2px;
  background: rgba(234, 88, 12, 0.15);
  border: 1px solid rgba(234, 88, 12, 0.4);
  padding: 1px 5px;
  border-radius: var(--radius-pill);
  display: flex;
  align-items: center;
  gap: 3px;
  z-index: 3;
  @include preview-spring-transform($preview-duration-fast, 50ms);
}

:root[data-theme='dark'] .status-pill {
  background: rgba(234, 88, 12, 0.25);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .status-pill {
    background: rgba(234, 88, 12, 0.25);
  }
}

.status-dot {
  width: 4px;
  height: 4px;
  border-radius: var(--radius-full);
  background: #ea580c;
  box-shadow: 0 0 4px #ea580c;
}

@keyframes pulse-dot {
  0%,
  100% {
    opacity: 1;
    transform: scale(1);
  }
  50% {
    opacity: 0.4;
    transform: scale(0.8);
  }
}

.status-label {
  font-size: 0.34rem;
  font-weight: 800;
  color: #7c2d12;
  letter-spacing: 0.5px;
}

:root[data-theme='dark'] .status-label {
  color: #fdba74;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .status-label {
    color: #fdba74;
  }
}

/* Hover-Interaktion über Elternelement */
@keyframes security-radar-ping {
  0% {
    opacity: 0.78;
    transform: scale(0.35);
  }
  100% {
    opacity: 0;
    transform: scale(1.22);
  }
}

@include tile-hover-motion('.security-preview-stage') {
  .robot-wrap {
    transform: translateY(-6px) rotate(-4deg) scale(1.1);
    --robot-animation-play-state: running;
    --robot-scanner-opacity: 1;
  }

  .radar-sweep {
    opacity: 1;
    animation: radar-spin 2.4s linear infinite;
  }

  .status-dot {
    animation: pulse-dot 1.4s ease-in-out infinite;
  }

  .ring-outer {
    transform: scale(1.08);
    border-color: rgba(234, 88, 12, 0.72);
  }

  .ring-mid {
    transform: scale(1.06);
    border-color: rgba(234, 88, 12, 0.6);
  }

  .ring-ping {
    animation: security-radar-ping 0.75s $preview-ease-smooth forwards;
  }

  .status-pill {
    transform: translateY(1px) scale(1.08);
  }
}
</style>
