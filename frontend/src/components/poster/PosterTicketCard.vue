<script setup lang="ts">
import { computed } from 'vue';
import AppIcon from '../AppIcon.vue';
import { ACTION_ICONS } from '../../utils/actionIcons';
import { SCHEDULE_CATEGORY_META } from '../../utils/scheduleCategory';
import type { PosterTicketItem } from '../../utils/tripPosterTypes';

const props = defineProps<{
  item: PosterTicketItem;
}>();

const emit = defineEmits<{
  (e: 'select', item: PosterTicketItem): void;
}>();

const categoryMeta = computed(
  () => SCHEDULE_CATEGORY_META[props.item.category] ?? SCHEDULE_CATEGORY_META.other
);

const TIME_PREFIX_LENGTH = 5;

function formatClock(value: string | null): string {
  if (!value) {
    return '';
  }

  return value.trim().slice(0, TIME_PREFIX_LENGTH);
}

const timeLabel = computed(() => {
  const start = formatClock(props.item.time);
  const end = formatClock(props.item.endTime);

  if (start && end && end !== start) {
    return `${start}–${end}`;
  }

  return start;
});
</script>

<template>
  <button
    type="button"
    class="poster-ticket"
    :class="{ 'is-highlighted': item.isHighlighted, 'is-done': item.done }"
    @click="emit('select', item)"
  >
    <span class="ticket-layout">
      <span class="ticket-stub">
        <AppIcon :icon="categoryMeta.tabler" group="categories" :size="18" />
        <span class="ticket-category-label">{{ categoryMeta.label }}</span>
      </span>

      <span class="ticket-content">
        <span class="ticket-top-row">
          <span v-if="timeLabel" class="ticket-time">{{ timeLabel }}</span>
          <span class="ticket-badges">
            <span v-if="item.done" class="ticket-done-badge">
              <AppIcon :icon="ACTION_ICONS.done" group="actions" :size="12" />
              Erledigt
            </span>
            <span
              v-if="item.documentCount > 0"
              class="ticket-doc-badge"
              :title="item.documentCount === 1 ? '1 Anhang' : `${item.documentCount} Anhänge`"
              :aria-label="item.documentCount === 1 ? '1 Anhang' : `${item.documentCount} Anhänge`"
            >
              <AppIcon :icon="ACTION_ICONS.attachment" group="actions" :size="12" />
              {{ item.documentCount }}
            </span>
          </span>
        </span>

        <span class="ticket-title">{{ item.title }}</span>
        <span v-if="item.location" class="ticket-location">
          <AppIcon :icon="ACTION_ICONS.myLocation" group="actions" :size="12" />
          <span>{{ item.location }}</span>
        </span>
      </span>
    </span>
  </button>
</template>

<style lang="scss" scoped>
.poster-ticket {
  display: block;
  container-type: inline-size;
  container-name: poster-ticket;
  width: 100%;
  min-width: 0;
  padding: 0;
  overflow: hidden;
  border: 1.5px solid var(--color-poster-border-strong);
  border-radius: var(--radius-sm-squircle);
  corner-shape: squircle;
  background: var(--color-poster-paper);
  color: var(--color-poster-ink);
  box-shadow: var(--shadow-sm);
  cursor: pointer;
  text-align: left;
  font-family: inherit;
  transition:
    transform var(--transition-fast),
    box-shadow var(--transition-fast),
    border-color var(--transition-fast);
}

.ticket-layout {
  position: relative;
  display: grid;
  grid-template-columns: 76px minmax(0, 1fr);
  align-items: stretch;
}

.ticket-layout::before,
.ticket-layout::after {
  content: '';
  position: absolute;
  left: 69px;
  width: 14px;
  height: 14px;
  border-radius: var(--radius-pill);
  background: var(--color-poster-canvas);
  border: 1.5px solid var(--color-poster-border-strong);
  pointer-events: none;
}

.ticket-layout::before {
  top: -8px;
}

.ticket-layout::after {
  bottom: -8px;
}

@include can-hover {
  .poster-ticket:hover {
    transform: translateY(-2px);
    box-shadow: var(--shadow-md);
  }
}

.poster-ticket:active {
  transform: translateY(1px) scale(0.99);
}

.poster-ticket:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-primary));
  outline-offset: var(--focus-ring-offset, 2px);
  box-shadow: var(--focus-ring-halo, 0 0 0 2px var(--color-surface));
}

.poster-ticket.is-highlighted {
  border-color: var(--color-success);
  box-shadow:
    0 0 0 2px color-mix(in srgb, var(--color-success) 35%, transparent),
    var(--shadow-sm);
}

.poster-ticket.is-done {
  opacity: 0.78;
}

.ticket-stub {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-2xs);
  padding: var(--space-sm) var(--space-xs);
  background: var(--color-poster-sun-soft);
  color: var(--color-poster-sun-ink);
  border-right: 1.5px dashed var(--color-poster-border-strong);
}

.ticket-category-label {
  font-size: var(--font-size-xs);
  font-weight: 700;
  line-height: var(--line-height-none);
  text-align: center;
  overflow-wrap: break-word;
}

.ticket-content {
  display: flex;
  flex-direction: column;
  gap: var(--space-2xs);
  padding: var(--space-sm) var(--space-md);
  min-width: 0;
}

.ticket-top-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-xs);
}

.ticket-time {
  font-size: var(--font-size-xs);
  font-weight: 700;
  color: var(--color-poster-coral-ink);
  background: var(--color-poster-coral-soft);
  padding: var(--space-2xs) var(--space-xs);
  border-radius: var(--radius-pill);
  font-variant-numeric: tabular-nums;
}

.ticket-badges {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
}

.ticket-done-badge,
.ticket-doc-badge {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2xs);
  padding: var(--space-2xs) var(--space-xs);
  border-radius: var(--radius-pill);
  font-size: var(--font-size-xs);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.ticket-done-badge {
  background: var(--color-poster-teal-soft);
  color: var(--color-poster-teal-ink);
}

.ticket-doc-badge {
  background: var(--color-poster-canvas-alt);
  color: var(--color-poster-ink-muted);
}

.ticket-title {
  font-weight: 700;
  font-size: var(--font-size-sm);
  line-height: var(--line-height-snug);
  color: var(--color-poster-ink);
  overflow-wrap: break-word;
}

.is-done .ticket-title {
  text-decoration: line-through;
}

.ticket-location {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2xs);
  font-size: var(--font-size-xs);
  color: var(--color-poster-ink-muted);
  overflow-wrap: break-word;
  min-width: 0;
}

@include container-down('poster-ticket', 'mobile-compact') {
  .ticket-layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .ticket-layout::before,
  .ticket-layout::after {
    display: none;
  }

  .ticket-stub {
    flex-direction: row;
    justify-content: flex-start;
    padding: var(--space-xs) var(--space-md);
    border-right: none;
    border-bottom: 1.5px dashed var(--color-poster-border-strong);
  }
}

@media (forced-colors: active) {
  .poster-ticket,
  .ticket-time,
  .ticket-done-badge,
  .ticket-doc-badge {
    border: 1px solid CanvasText;
  }

  .ticket-layout::before,
  .ticket-layout::after {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .poster-ticket,
  .poster-ticket:hover,
  .poster-ticket:active {
    transform: none;
    transition: none;
  }
}
</style>
