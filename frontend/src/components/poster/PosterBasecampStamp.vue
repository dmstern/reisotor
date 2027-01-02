<script setup lang="ts">
import { computed } from 'vue';
import AppIcon from '../AppIcon.vue';
import { ACTION_ICONS } from '../../utils/actionIcons';
import { formatTripDateRange } from '../../utils/dateFormat';
import { spotCategoryMeta } from '../../utils/spotCategory';
import type { PosterBasecampItem } from '../../utils/tripPosterTypes';

const props = defineProps<{
  item: PosterBasecampItem;
}>();

const emit = defineEmits<{
  (e: 'select', item: PosterBasecampItem): void;
}>();

const accommodationIcon = spotCategoryMeta('Unterkunft').tabler;

const nightsLabel = computed(() => {
  if (props.item.nightsCount == null || props.item.nightsCount <= 0) {
    return '';
  }

  return props.item.nightsCount === 1 ? '1 Nacht' : `${props.item.nightsCount} Nächte`;
});

const dateRangeLabel = computed(() => {
  if (!props.item.startDate && !props.item.endDate) {
    return '';
  }

  return formatTripDateRange(props.item.startDate, props.item.endDate);
});

const TIME_PREFIX_LENGTH = 5;

const checkinLabel = computed(() => {
  const parts: string[] = [];

  if (props.item.checkin) {
    parts.push(`Check-in ${props.item.checkin.slice(0, TIME_PREFIX_LENGTH)}`);
  }

  if (props.item.checkout) {
    parts.push(`Check-out ${props.item.checkout.slice(0, TIME_PREFIX_LENGTH)}`);
  }

  return parts.join(' · ');
});
</script>

<template>
  <button
    type="button"
    class="poster-basecamp-stamp"
    :class="{ 'is-highlighted': item.isHighlighted }"
    @click="emit('select', item)"
  >
    <span class="basecamp-inner">
      <span class="basecamp-top-row">
        <span class="basecamp-seal">
          <AppIcon :icon="accommodationIcon" group="categories" :size="15" />
          <span>Basislager</span>
        </span>
        <span v-if="nightsLabel" class="basecamp-nights">{{ nightsLabel }}</span>
        <span
          v-if="item.documentCount > 0"
          class="basecamp-doc"
          :title="item.documentCount === 1 ? '1 Anhang' : `${item.documentCount} Anhänge`"
          :aria-label="item.documentCount === 1 ? '1 Anhang' : `${item.documentCount} Anhänge`"
        >
          <AppIcon :icon="ACTION_ICONS.attachment" group="actions" :size="12" />
          {{ item.documentCount }}
        </span>
      </span>

      <span class="basecamp-body">
        <img
          v-if="item.imageUrl"
          :src="item.imageUrl"
          alt=""
          class="basecamp-thumb"
          loading="lazy"
          decoding="async"
        />
        <span class="basecamp-text">
          <span class="basecamp-title">{{ item.title }}</span>
          <span v-if="item.address" class="basecamp-address">{{ item.address }}</span>
          <span v-if="dateRangeLabel || checkinLabel" class="basecamp-meta">
            <span v-if="dateRangeLabel">{{ dateRangeLabel }}</span>
            <span v-if="checkinLabel">{{ checkinLabel }}</span>
          </span>
        </span>
      </span>
    </span>
  </button>
</template>

<style lang="scss" scoped>
.poster-basecamp-stamp {
  display: block;
  width: 100%;
  min-width: 0;
  padding: var(--space-xs);
  border: 2px solid var(--color-poster-coral);
  @include concentric-parent($radius: var(--radius-md), $inset: var(--space-xs), $border: 2px);
  background: var(--color-poster-sun-soft);
  color: var(--color-poster-sun-ink);
  box-shadow: var(--shadow-sm);
  cursor: pointer;
  text-align: left;
  font-family: inherit;
  transition:
    transform var(--transition-fast),
    box-shadow var(--transition-fast),
    border-color var(--transition-fast);
}

@include can-hover {
  .poster-basecamp-stamp:hover {
    transform: translateY(-2px);
    box-shadow: var(--shadow-md);
  }
}

.poster-basecamp-stamp:active {
  transform: translateY(1px) scale(0.99);
}

.poster-basecamp-stamp:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-primary));
  outline-offset: var(--focus-ring-offset, 2px);
  box-shadow: var(--focus-ring-halo, 0 0 0 2px var(--color-surface));
}

.poster-basecamp-stamp.is-highlighted {
  border-color: var(--color-success);
  box-shadow:
    0 0 0 2px color-mix(in srgb, var(--color-success) 35%, transparent),
    var(--shadow-sm);
}

.basecamp-inner {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  padding: var(--space-sm) var(--space-md);
  border: 1px solid color-mix(in srgb, var(--color-poster-coral) 45%, transparent);
  @include concentric-child($fallback: var(--radius-sm), $min: var(--radius-sm), $squircle: true);
}

.basecamp-top-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-xs);
}

.basecamp-seal {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
  padding: var(--space-2xs) var(--space-sm);
  border-radius: var(--radius-pill);
  background: var(--color-poster-coral-soft);
  color: var(--color-poster-coral-ink);
  font-size: var(--font-size-xs);
  font-weight: 700;
}

.basecamp-nights,
.basecamp-doc {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2xs);
  padding: var(--space-2xs) var(--space-xs);
  border-radius: var(--radius-pill);
  background: var(--color-poster-paper);
  color: var(--color-poster-ink);
  font-size: var(--font-size-xs);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.basecamp-body {
  display: flex;
  align-items: flex-start;
  gap: var(--space-md);
  min-width: 0;
}

.basecamp-thumb {
  width: 56px;
  height: 56px;
  flex-shrink: 0;
  border-radius: var(--radius-sm-squircle);
  corner-shape: squircle;
  object-fit: cover;
  border: 2px solid var(--color-poster-paper);
}

.basecamp-text {
  display: flex;
  flex-direction: column;
  gap: var(--space-2xs);
  min-width: 0;
}

.basecamp-title {
  font-family: var(--font-poster-display);
  font-size-adjust: from-font;
  font-size: var(--font-size-md);
  font-weight: 600;
  line-height: var(--line-height-tight);
  color: var(--color-poster-ink);
  overflow-wrap: break-word;
}

.basecamp-address {
  font-size: var(--font-size-xs);
  color: var(--color-poster-ink-muted);
  overflow-wrap: break-word;
}

.basecamp-meta {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-xs) var(--space-sm);
  font-size: var(--font-size-xs);
  font-weight: 600;
  color: var(--color-poster-sun-ink);
  font-variant-numeric: tabular-nums;
}

@media (forced-colors: active) {
  .poster-basecamp-stamp,
  .basecamp-inner,
  .basecamp-seal,
  .basecamp-nights,
  .basecamp-doc {
    border: 1px solid CanvasText;
  }
}

@media (prefers-reduced-motion: reduce) {
  .poster-basecamp-stamp,
  .poster-basecamp-stamp:hover,
  .poster-basecamp-stamp:active {
    transform: none;
    transition: none;
  }
}
</style>
