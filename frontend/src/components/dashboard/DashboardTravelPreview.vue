<script setup lang="ts">
import { computed } from 'vue';
import type { TravelItem } from '../../api/types';

const props = defineProps<{
  nextItem?: TravelItem | null;
  count: number;
}>();

const transportEmoji = computed(() => {
  const type = props.nextItem?.type?.toLowerCase() || '';

  if (type.includes('flug') || type.includes('flight') || type.includes('plane')) {
    return '✈️';
  }

  if (type.includes('zug') || type.includes('bahn') || type.includes('train')) {
    return '🚆';
  }

  if (type.includes('auto') || type.includes('car') || type.includes('bus')) {
    return '🚗';
  }

  if (type.includes('fähr') || type.includes('schiff') || type.includes('boat')) {
    return '🚢';
  }

  return '🎫';
});

const origin = computed(() => {
  if (props.nextItem?.from_location) {
    return props.nextItem.from_location.slice(0, 10);
  }

  return 'Start';
});

const destination = computed(() => {
  if (props.nextItem?.to_location) {
    return props.nextItem.to_location.slice(0, 10);
  }

  if (props.nextItem?.title) {
    return props.nextItem.title.slice(0, 10);
  }

  return 'Ziel';
});

const timeStr = computed(() => {
  if (props.nextItem?.departure_time) {
    return props.nextItem.departure_time;
  }

  return '08:00';
});
</script>

<template>
  <div class="travel-preview-stage" aria-hidden="true">
    <!-- Boarding Pass / Ticket -->
    <div class="ticket-wrap">
      <div class="ticket">
        <!-- Haupt-Ticketbereich links -->
        <div class="ticket-main">
          <!-- Obere Kopfzeile mit Icon & Airline/Bahn-Code -->
          <div class="ticket-header">
            <span class="ticket-icon">{{ transportEmoji }}</span>
            <span class="ticket-code">BOARDING PASS</span>
          </div>

          <!-- Strecke: Von ➔ Nach -->
          <div class="ticket-route">
            <span class="route-point">{{ origin }}</span>
            <span class="route-arrow">➔</span>
            <span class="route-point bold">{{ destination }}</span>
          </div>

          <!-- Zeit & Status -->
          <div class="ticket-time">
            <span class="time-badge">{{ timeStr }}</span>
            <span class="seat-badge">GATE 1</span>
          </div>
        </div>

        <!-- Perforationslinie -->
        <div class="perforation" />

        <!-- Abreiß-Abschnitt (Stub) rechts -->
        <div class="ticket-stub">
          <span class="stub-tag">PASS</span>
          <!-- Mini-Barcode -->
          <div class="barcode">
            <span class="bar bar-1" />
            <span class="bar bar-2" />
            <span class="bar bar-1" />
            <span class="bar bar-3" />
            <span class="bar bar-2" />
            <span class="bar bar-1" />
          </div>
        </div>
      </div>

      <svg
        class="ticket-outline"
        viewBox="0 0 114 60"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <path
          d="M 6 0.5 H 79 A 4.5 4.5 0 0 0 88 0.5 H 108 A 5.5 5.5 0 0 1 113.5 6 V 54 A 5.5 5.5 0 0 1 108 59.5 H 88 A 4.5 4.5 0 0 0 79 59.5 H 6 A 5.5 5.5 0 0 1 0.5 54 V 6 A 5.5 5.5 0 0 1 6 0.5 Z"
          class="ticket-outline-path"
          stroke-width="1"
        />
      </svg>
    </div>
  </div>
</template>

<style scoped>
.travel-preview-stage {
  position: relative;
  width: 120px;
  height: 80px;
  margin: 0 auto;
  perspective: 600px;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}

.ticket-wrap {
  position: relative;
  width: 114px;
  height: 60px;
  transform: rotate(-1.5deg);
  filter: drop-shadow(0 5px 10px rgba(0, 0, 0, 0.16)) drop-shadow(0 1px 2px rgba(0, 0, 0, 0.08));
  transition:
    transform 0.28s cubic-bezier(0.34, 1.4, 0.64, 1),
    filter 0.22s ease;
}

:root[data-theme='dark'] .ticket-wrap {
  filter: drop-shadow(0 6px 12px rgba(0, 0, 0, 0.48)) drop-shadow(0 1px 2px rgba(0, 0, 0, 0.24));
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .ticket-wrap {
    filter: drop-shadow(0 6px 12px rgba(0, 0, 0, 0.48)) drop-shadow(0 1px 2px rgba(0, 0, 0, 0.24));
  }
}

.ticket {
  position: relative;
  width: 100%;
  height: 100%;
  background: #ffffff;
  border-radius: var(--radius-xs);
  display: flex;
  overflow: hidden;
  mask-image:
    radial-gradient(circle 4.5px at 83.5px 0.5px, transparent 4.25px, #000 4.75px),
    radial-gradient(circle 4.5px at 83.5px 59.5px, transparent 4.25px, #000 4.75px);
  mask-composite: intersect;
}

:root[data-theme='dark'] .ticket {
  background: #1e293b;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .ticket {
    background: #1e293b;
  }
}

.ticket-outline {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  z-index: 2;
}

.ticket-outline-path {
  stroke: rgba(0, 0, 0, 0.09);
}

:root[data-theme='dark'] .ticket-outline-path {
  stroke: rgba(255, 255, 255, 0.14);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .ticket-outline-path {
    stroke: rgba(255, 255, 255, 0.14);
  }
}

.ticket-main {
  flex: 1;
  padding: 5px 6px 4px 6px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}

.ticket-header {
  display: flex;
  align-items: center;
  gap: 4px;
}

.ticket-icon {
  font-size: var(--font-size-xs);
  line-height: var(--line-height-none);
}

.ticket-code {
  font-size: 0.38rem;
  font-weight: 800;
  letter-spacing: 0.5px;
  color: var(--color-accent-secondary);
}

.ticket-route {
  display: flex;
  align-items: center;
  gap: 3px;
  margin: 2px 0;
}

.route-point {
  font-size: 0.48rem;
  color: var(--color-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 32px;
}

.route-point.bold {
  font-weight: 800;
  color: var(--color-text);
}

.route-arrow {
  font-size: 0.44rem;
  color: var(--color-text-muted);
}

.ticket-time {
  display: flex;
  gap: 4px;
}

.time-badge,
.seat-badge {
  font-size: 0.38rem;
  background: #f1f5f9;
  color: #475569;
  padding: 1px 3px;
  border-radius: 2px;
  font-weight: 700;
}

:root[data-theme='dark'] .time-badge,
:root[data-theme='dark'] .seat-badge {
  background: #334155;
  color: #e2e8f0;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .time-badge,
  :root:not([data-theme='light']) .seat-badge {
    background: #334155;
    color: #e2e8f0;
  }
}

/* Perforation */
.perforation {
  width: 0;
  border-left: 1px dashed rgba(148, 163, 184, 0.45);
  margin: 7px 0;
}

/* Abriss-Abschnitt */
.ticket-stub {
  width: 30px;
  padding: 5px 4px 4px 4px;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  transform-origin: left center;
  transition: transform 0.28s cubic-bezier(0.34, 1.4, 0.64, 1);
}

.stub-tag {
  font-size: 0.36rem;
  font-weight: 800;
  color: #475569;
}

:root[data-theme='dark'] .stub-tag {
  color: #94a3b8;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .stub-tag {
    color: #94a3b8;
  }
}

.barcode {
  display: flex;
  align-items: center;
  gap: 1.5px;
  height: 18px;
}

.bar {
  background: #334155;
  height: 100%;
}

:root[data-theme='dark'] .bar {
  background: #cbd5e1;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .bar {
    background: #cbd5e1;
  }
}

.bar-1 {
  width: 1px;
}
.bar-2 {
  width: 2px;
}
.bar-3 {
  width: 3px;
}

/* Hover-Interaktion über Elternelement */
:deep(.tile:hover) .ticket-wrap,
.travel-preview-stage:hover .ticket-wrap {
  transform: rotate(0deg) translateY(-3px) scale(1.03);
  filter: drop-shadow(0 8px 14px rgba(0, 0, 0, 0.22)) drop-shadow(0 2px 4px rgba(0, 0, 0, 0.1));
}

:root[data-theme='dark'] :deep(.tile:hover) .ticket-wrap,
:root[data-theme='dark'] .travel-preview-stage:hover .ticket-wrap {
  filter: drop-shadow(0 9px 16px rgba(0, 0, 0, 0.56)) drop-shadow(0 2px 4px rgba(0, 0, 0, 0.28));
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) :deep(.tile:hover) .ticket-wrap,
  :root:not([data-theme='light']) .travel-preview-stage:hover .ticket-wrap {
    filter: drop-shadow(0 9px 16px rgba(0, 0, 0, 0.56)) drop-shadow(0 2px 4px rgba(0, 0, 0, 0.28));
  }
}

:deep(.tile:hover) .ticket-stub,
.travel-preview-stage:hover .ticket-stub {
  transform: rotateY(-18deg);
}
</style>
