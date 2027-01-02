<script setup lang="ts">
import { computed } from 'vue';
import AppIcon from '../AppIcon.vue';
import { ACTION_ICONS } from '../../utils/actionIcons';
import { formatTripDateRange } from '../../utils/dateFormat';
import { formatDistance } from '../../utils/formatRoute';
import { SECTION_ICON_DEFS } from '../../utils/sectionIcons';
import type { PosterHeaderModel } from '../../utils/tripPosterTypes';
import PosterHeaderMap from './PosterHeaderMap.vue';

const props = withDefaults(
  defineProps<{
    header: PosterHeaderModel;
    interactiveMap?: boolean;
  }>(),
  {
    interactiveMap: true,
  }
);

const emit = defineEmits<{
  (e: 'select-spot', spotId: number): void;
}>();

const dateRangeLabel = computed(() => {
  if (!props.header.startDate && !props.header.endDate) {
    return '';
  }

  return formatTripDateRange(props.header.startDate, props.header.endDate);
});

const destinationLabel = computed(() => {
  const parts = [props.header.destination, props.header.countryName]
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part));
  return [...new Set(parts)].join(', ');
});

const statChips = computed(() => {
  const { stats } = props.header;
  const chips: Array<{
    key: string;
    label: string;
    icon: (typeof SECTION_ICON_DEFS)['calendar'];
    group: 'navigation' | 'actions';
    tone: 'sun' | 'coral' | 'teal' | 'sky' | 'berry' | 'lavender';
  }> = [];

  if (stats.daysCount > 0) {
    chips.push({
      key: 'days',
      label: stats.daysCount === 1 ? '1 Tag' : `${stats.daysCount} Tage`,
      icon: SECTION_ICON_DEFS.calendar,
      group: 'navigation',
      tone: 'sun',
    });
  }

  if (stats.placesCount > 0) {
    chips.push({
      key: 'places',
      label: stats.placesCount === 1 ? '1 Ort' : `${stats.placesCount} Orte`,
      icon: ACTION_ICONS.myLocation,
      group: 'actions',
      tone: 'sky',
    });
  }

  if (stats.photosCount > 0) {
    chips.push({
      key: 'photos',
      label: stats.photosCount === 1 ? '1 Foto' : `${stats.photosCount} Fotos`,
      icon: SECTION_ICON_DEFS.photos,
      group: 'navigation',
      tone: 'berry',
    });
  }

  if (stats.toursCount > 0) {
    chips.push({
      key: 'tours',
      label: stats.toursCount === 1 ? '1 Tour' : `${stats.toursCount} Touren`,
      icon: SECTION_ICON_DEFS.excursions,
      group: 'navigation',
      tone: 'coral',
    });
  }

  if (stats.tracksCount > 0) {
    chips.push({
      key: 'tracks',
      label: stats.tracksCount === 1 ? '1 Track' : `${stats.tracksCount} Tracks`,
      icon: ACTION_ICONS.history,
      group: 'actions',
      tone: 'lavender',
    });
  }

  if (stats.totalDistanceMeters > 0) {
    chips.push({
      key: 'distance',
      label: formatDistance(stats.totalDistanceMeters),
      icon: ACTION_ICONS.distance,
      group: 'actions',
      tone: 'teal',
    });
  }

  return chips;
});
</script>

<template>
  <header class="poster-header" :class="{ 'has-map': Boolean(header.schematicMap) }">
    <div class="poster-header-main">
      <div class="poster-header-top-row">
        <span class="poster-eyebrow">
          <AppIcon :icon="ACTION_ICONS.sparkles" group="actions" :size="14" />
          Reiseposter
        </span>
        <div v-if="$slots.actions" class="poster-header-actions">
          <slot name="actions" />
        </div>
      </div>

      <h2 class="poster-title">{{ header.title }}</h2>

      <div v-if="destinationLabel || dateRangeLabel" class="poster-meta-row">
        <span v-if="destinationLabel" class="poster-meta-pill">
          <AppIcon :icon="ACTION_ICONS.region" group="actions" :size="14" />
          <span>{{ destinationLabel }}</span>
        </span>
        <span v-if="dateRangeLabel" class="poster-meta-pill">
          <AppIcon :icon="SECTION_ICON_DEFS.calendar" group="navigation" :size="14" />
          <span>{{ dateRangeLabel }}</span>
        </span>
      </div>

      <ul v-if="statChips.length > 0" class="poster-stats" aria-label="Reise-Übersicht">
        <li
          v-for="chip in statChips"
          :key="chip.key"
          class="poster-stat"
          :class="`tone-${chip.tone}`"
        >
          <AppIcon :icon="chip.icon" :group="chip.group" :size="14" />
          <span>{{ chip.label }}</span>
        </li>
      </ul>
    </div>

    <div v-if="header.schematicMap" class="poster-header-map-wrap">
      <PosterHeaderMap
        :map="header.schematicMap"
        :interactive="interactiveMap"
        @select-spot="emit('select-spot', $event)"
      />
    </div>
  </header>
</template>

<style lang="scss" scoped>
@use '../../styles/breakpoints' as *;

.poster-header {
  container-type: inline-size;
  container-name: poster-header;
  width: 100%;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-lg);
  align-items: center;
  padding: var(--space-lg);
  border-radius: var(--radius-lg-squircle);
  corner-shape: squircle;
  background:
    radial-gradient(
      circle at 12% 18%,
      color-mix(in srgb, var(--color-poster-sun-soft) 78%, transparent),
      transparent 48%
    ),
    radial-gradient(
      circle at 88% 82%,
      color-mix(in srgb, var(--color-poster-teal-soft) 72%, transparent),
      transparent 52%
    ),
    var(--color-poster-canvas-alt);
  border: 1.5px solid var(--color-poster-border);
  color: var(--color-poster-ink);
}

.poster-header.has-map {
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.95fr);
}

.poster-header-main {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  min-width: 0;
}

.poster-header-top-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-sm);
}

.poster-header-actions {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
  flex-wrap: wrap;
}

.poster-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
  padding: var(--space-2xs) var(--space-sm);
  border-radius: var(--radius-pill);
  background: var(--color-poster-berry-soft);
  color: var(--color-poster-berry-ink);
  font-size: var(--font-size-xs);
  font-weight: 700;
  letter-spacing: 0.02em;
}

.poster-title {
  margin: 0;
  font-family: var(--font-poster-display);
  font-size-adjust: from-font;
  font-size: clamp(1.45rem, 1.1rem + 1.8vw, 2.35rem);
  font-weight: 700;
  line-height: 1.12;
  color: var(--color-poster-ink);
  text-wrap: balance;
  overflow-wrap: break-word;
}

.poster-meta-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-xs) var(--space-sm);
}

.poster-meta-pill {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
  font-size: var(--font-size-sm);
  font-weight: 600;
  color: var(--color-poster-ink-muted);
  min-width: 0;
  overflow-wrap: break-word;
}

.poster-stats {
  list-style: none;
  margin: var(--space-xs) 0 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-xs);
}

.poster-stat {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
  padding: var(--space-xs) var(--space-sm);
  border-radius: var(--radius-pill);
  font-size: var(--font-size-xs);
  font-weight: 700;
  line-height: var(--line-height-tight);
  font-variant-numeric: tabular-nums;
}

.poster-stat.tone-sun {
  background: var(--color-poster-sun-soft);
  color: var(--color-poster-sun-ink);
}

.poster-stat.tone-coral {
  background: var(--color-poster-coral-soft);
  color: var(--color-poster-coral-ink);
}

.poster-stat.tone-teal {
  background: var(--color-poster-teal-soft);
  color: var(--color-poster-teal-ink);
}

.poster-stat.tone-sky {
  background: var(--color-poster-sky-soft);
  color: var(--color-poster-sky-ink);
}

.poster-stat.tone-berry {
  background: var(--color-poster-berry-soft);
  color: var(--color-poster-berry-ink);
}

.poster-stat.tone-lavender {
  background: var(--color-poster-lavender-soft);
  color: var(--color-poster-lavender-ink);
}

.poster-header-map-wrap {
  width: 100%;
  min-width: 0;
}

@include container-down('poster-header', 'tablet') {
  .poster-header.has-map {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (forced-colors: active) {
  .poster-header,
  .poster-stat,
  .poster-eyebrow {
    border: 1px solid CanvasText;
  }
}
</style>
