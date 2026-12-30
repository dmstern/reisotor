<script setup lang="ts">
import { computed } from 'vue';
import type { TravelItem } from '../../api/types';
import { formatDate as formatDateShared } from '../../utils/dateFormat';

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

const ticketHeaderLabel = computed(() => {
  const type = props.nextItem?.type?.toLowerCase() || '';

  if (type.includes('flug') || type.includes('flight') || type.includes('plane')) {
    return 'FLUGTICKET';
  }

  if (type.includes('zug') || type.includes('bahn') || type.includes('train')) {
    return 'BAHNTICKET';
  }

  if (type.includes('auto') || type.includes('car') || type.includes('bus')) {
    return 'FAHRT';
  }

  if (type.includes('fähr') || type.includes('schiff') || type.includes('boat')) {
    return 'FÄHRE';
  }

  return 'REISE';
});

const origin = computed(() => props.nextItem?.from_location?.trim() || 'Start');

const destination = computed(
  () => props.nextItem?.to_location?.trim() || props.nextItem?.title?.trim() || 'Ziel'
);

const timeStr = computed(() => props.nextItem?.departure_time?.trim() || '');

const secondaryBadge = computed(() => {
  const seat = props.nextItem?.seat?.trim();

  if (seat) {
    return seat;
  }

  if (props.nextItem?.date) {
    return formatDateShared(props.nextItem.date, { includeYear: false });
  }

  return props.nextItem?.type?.trim() || '';
});
</script>

<template>
  <div class="travel-preview-stage" aria-hidden="true">
    <!-- Boarding Pass / Ticket -->
    <div class="ticket-wrap">
      <div class="ticket">
        <!-- Haupt-Ticketbereich links -->
        <div class="ticket-main">
          <!-- Obere Kopfzeile mit Icon & Transportart -->
          <div class="ticket-header">
            <span class="ticket-icon">{{ transportEmoji }}</span>
            <span class="ticket-code">{{ ticketHeaderLabel }}</span>
          </div>

          <!-- Strecke: Von ➔ Nach -->
          <div class="ticket-route">
            <span class="route-point">{{ origin }}</span>
            <span class="route-arrow">➔</span>
            <span class="route-point bold">{{ destination }}</span>
          </div>

          <!-- Zeit & Datum/Sitzplatz -->
          <div v-if="timeStr || secondaryBadge" class="ticket-time">
            <span v-if="timeStr" class="time-badge">{{ timeStr }}</span>
            <span v-if="secondaryBadge" class="seat-badge">{{ secondaryBadge }}</span>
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
        viewBox="0 0 176 82"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <path
          d="M 6 0.5 H 127.5 A 4.5 4.5 0 0 0 136.5 0.5 H 170 A 5.5 5.5 0 0 1 175.5 6 V 76 A 5.5 5.5 0 0 1 170 81.5 H 136.5 A 4.5 4.5 0 0 0 127.5 81.5 H 6 A 5.5 5.5 0 0 1 0.5 76 V 6 A 5.5 5.5 0 0 1 6 0.5 Z"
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
  width: 100%;
  max-width: 210px;
  height: auto;
  min-height: 92px;
  margin: 0 auto;
  perspective: 600px;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}

.ticket-wrap {
  position: relative;
  width: 176px;
  height: 82px;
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
    radial-gradient(circle 4.5px at 132px 0.5px, transparent 4.25px, #000 4.75px),
    radial-gradient(circle 4.5px at 132px 81.5px, transparent 4.25px, #000 4.75px);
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
  min-width: 0;
  padding: 7px 8px 6px 8px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}

.ticket-header {
  display: flex;
  align-items: center;
  gap: 5px;
}

.ticket-icon {
  font-size: var(--font-size-sm);
  line-height: var(--line-height-none);
}

.ticket-code {
  font-size: 0.46rem;
  font-weight: 800;
  letter-spacing: 0.5px;
  color: var(--color-accent-secondary);
}

.ticket-route {
  display: flex;
  align-items: center;
  gap: 4px;
  margin: 2px 0;
  min-width: 0;
}

.route-point {
  font-size: 0.64rem;
  color: var(--color-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}

.route-point.bold {
  font-weight: 800;
  color: var(--color-text);
}

.route-arrow {
  font-size: 0.56rem;
  color: var(--color-text-muted);
  flex-shrink: 0;
}

.ticket-time {
  display: flex;
  gap: 4px;
  flex-wrap: nowrap;
  min-width: 0;
}

.time-badge,
.seat-badge {
  font-size: 0.5rem;
  background: #f1f5f9;
  color: #475569;
  padding: 1.5px 4px;
  border-radius: 3px;
  font-weight: 700;
  white-space: nowrap;
}

.time-badge {
  flex-shrink: 0;
}

.seat-badge {
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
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
  width: 44px;
  padding: 7px 6px 6px 6px;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  transform-origin: left center;
  transition: transform 0.28s cubic-bezier(0.34, 1.4, 0.64, 1);
}

.stub-tag {
  font-size: 0.44rem;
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
