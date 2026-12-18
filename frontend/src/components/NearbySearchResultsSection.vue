<script setup lang="ts">
import { nextTick, ref, watch } from 'vue';
import {
  shouldOpenAccommodationDialog,
  type DrawerNearbyPlace,
} from '../composables/useDrawerNearbySearch';
import type { CapturedError } from '../composables/useErrorNotifier';
import type { PlaceVeganFilter, PlaceWheelchairFilter } from '../composables/usePlaceSearch';
import { ACTION_ICONS } from '../utils/actionIcons';
import { formatDate } from '../utils/dateFormat';
import { formatEuroAmount } from '../utils/tourCosts';
import AppIcon from './AppIcon.vue';
import CategoryChip from './CategoryChip.vue';
import SpotVeganBadge from './SpotVeganBadge.vue';
import SpotWheelchairBadge from './SpotWheelchairBadge.vue';
import AnimatedList from './primitives/AnimatedList.vue';
import Badge from './primitives/Badge.vue';
import Button from './primitives/Button.vue';
import IconButton from './primitives/IconButton.vue';
import LoadingSpinner from './primitives/LoadingSpinner.vue';

const props = defineProps<{
  results: DrawerNearbyPlace[];
  isSearching: boolean;
  isLoadingMore: boolean;
  hasMore: boolean;
  hasSearched: boolean;
  isOffline: boolean;
  searchError: CapturedError | null;
  veganFilter: PlaceVeganFilter;
  wheelchairFilter: PlaceWheelchairFilter;
  isKeywordVeganActive: boolean;
  isKeywordWheelchairActive: boolean;
  activePlaceKey: string | null;
  savedPlaceKeys: Set<string>;
  savingPlaceKeys: Set<string>;
  query: string;
}>();

const emit = defineEmits<{
  (e: 'update:veganFilter', value: PlaceVeganFilter): void;
  (e: 'update:wheelchairFilter', value: PlaceWheelchairFilter): void;
  (e: 'select', place: DrawerNearbyPlace): void;
  (e: 'quick-save', place: DrawerNearbyPlace): void;
  (e: 'customize', place: DrawerNearbyPlace): void;
  (e: 'load-more'): void;
  (e: 'retry'): void;
  (e: 'report-error'): void;
}>();

const VEGAN_CHIPS: readonly { value: PlaceVeganFilter; label: string }[] = [
  { value: 'all', label: 'Alle' },
  { value: 'yes', label: 'Optionen' },
  { value: 'only', label: 'Rein vegan' },
];

const WHEELCHAIR_CHIPS: readonly { value: PlaceWheelchairFilter; label: string }[] = [
  { value: 'all', label: 'Alle' },
  { value: 'limited', label: 'Teilweise' },
  { value: 'yes', label: 'Barrierefrei' },
];

const rowElements = new Map<string, HTMLElement>();
const sectionEl = ref<HTMLElement | null>(null);

function setRowRef(key: string, el: unknown) {
  if (el instanceof HTMLElement) {
    rowElements.set(key, el);
  } else {
    rowElements.delete(key);
  }
}

function isReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

watch(
  () => props.activePlaceKey,
  (key) => {
    if (!key) {
      return;
    }

    void nextTick(() => {
      const target = rowElements.get(key);

      if (target && typeof target.scrollIntoView === 'function') {
        target.scrollIntoView({
          block: 'nearest',
          behavior: isReducedMotion() ? 'auto' : 'smooth',
        });
      }
    });
  }
);

function formatBookingSummary(place: DrawerNearbyPlace): string | null {
  const parts: string[] = [];

  if (place.startDate && place.endDate) {
    parts.push(`${formatDate(place.startDate)} – ${formatDate(place.endDate)}`);
  } else if (place.startDate) {
    parts.push(formatDate(place.startDate));
  }

  if (place.amount != null && Number.isFinite(place.amount) && place.amount > 0) {
    parts.push(formatEuroAmount(place.amount));
  }

  return parts.length > 0 ? parts.join(' · ') : null;
}

function requiresDialogAction(place: DrawerNearbyPlace): boolean {
  return (
    shouldOpenAccommodationDialog(place) ||
    !Number.isFinite(place.lat) ||
    !Number.isFinite(place.lng)
  );
}
</script>

<template>
  <section
    ref="sectionEl"
    class="nearby-search-section"
    aria-label="Neue Orte"
    data-testid="nearby-search-section"
  >
    <div class="nearby-section-header">
      <h3 class="nearby-section-title">
        <span>Neue Orte</span>
        <Badge v-if="results.length > 0" variant="default" size="sm" class="nearby-count-badge">
          {{ results.length }}
        </Badge>
      </h3>
      <LoadingSpinner
        v-if="isSearching && results.length > 0"
        size="sm"
        decorative
        class="nearby-header-spinner"
      />
    </div>

    <!-- Kompakte Attribut-Filter-Chips (Vegan & Barrierefrei), umbrechen sauber auch auf 320px -->
    <div class="nearby-attribute-filters">
      <div
        class="nearby-chip-group"
        role="group"
        aria-label="Veganes Angebot filtern"
        data-testid="nearby-vegan-chips"
      >
        <span
          class="nearby-chip-group-icon nearby-chip-group-icon--vegan"
          :class="{ 'is-keyword-active': veganFilter === 'all' && isKeywordVeganActive }"
          title="Veganes Angebot"
          aria-hidden="true"
        >
          <AppIcon :icon="ACTION_ICONS.vegan" :size="13" group="actions" />
        </span>
        <button
          v-for="chip in VEGAN_CHIPS"
          :key="`vegan-${chip.value}`"
          type="button"
          class="nearby-filter-chip"
          :class="{
            'is-active': veganFilter === chip.value,
            'is-vegan-active': veganFilter === chip.value && chip.value !== 'all',
          }"
          :aria-pressed="veganFilter === chip.value"
          @click="emit('update:veganFilter', chip.value)"
        >
          {{ chip.label }}
        </button>
      </div>

      <div
        class="nearby-chip-group"
        role="group"
        aria-label="Barrierefreiheit filtern"
        data-testid="nearby-wheelchair-chips"
      >
        <span
          class="nearby-chip-group-icon nearby-chip-group-icon--wheelchair"
          :class="{ 'is-keyword-active': wheelchairFilter === 'all' && isKeywordWheelchairActive }"
          title="Barrierefreiheit"
          aria-hidden="true"
        >
          <AppIcon :icon="ACTION_ICONS.wheelchair" :size="13" group="actions" />
        </span>
        <button
          v-for="chip in WHEELCHAIR_CHIPS"
          :key="`wheelchair-${chip.value}`"
          type="button"
          class="nearby-filter-chip"
          :class="{
            'is-active': wheelchairFilter === chip.value,
            'is-wheelchair-active': wheelchairFilter === chip.value && chip.value !== 'all',
          }"
          :aria-pressed="wheelchairFilter === chip.value"
          @click="emit('update:wheelchairFilter', chip.value)"
        >
          {{ chip.label }}
        </button>
      </div>
    </div>

    <!-- Offline-Hinweis -->
    <div v-if="isOffline" class="nearby-state-card nearby-state-card--muted" role="status">
      <AppIcon :icon="ACTION_ICONS.offline" :size="16" group="actions" aria-hidden="true" />
      <p class="nearby-state-text">
        Offline – neue Orte können erst wieder mit Internetverbindung gesucht werden.
      </p>
    </div>

    <!-- Fehler-Zustand -->
    <div
      v-else-if="searchError && !isSearching"
      class="nearby-state-card nearby-state-card--error"
      role="alert"
    >
      <div class="nearby-state-row">
        <AppIcon :icon="ACTION_ICONS.warning" :size="16" group="actions" aria-hidden="true" />
        <p class="nearby-state-text">
          {{ searchError.summary || 'Ortssuche momentan nicht erreichbar.' }}
        </p>
      </div>
      <div class="nearby-state-actions">
        <Button variant="secondary" size="sm" @click="emit('retry')">
          <AppIcon :icon="ACTION_ICONS.refresh" :size="14" group="actions" />
          <span>Erneut versuchen</span>
        </Button>
        <Button variant="ghost" size="sm" @click="emit('report-error')">Melden</Button>
      </div>
    </div>

    <!-- Initialer Ladezustand -->
    <div v-else-if="isSearching && results.length === 0" class="nearby-state-card" role="status">
      <LoadingSpinner size="sm" decorative />
      <p class="nearby-state-text">Suche nach neuen Orten…</p>
    </div>

    <!-- Trefferliste -->
    <AnimatedList
      v-else-if="results.length > 0"
      tag="div"
      class="nearby-results-list"
      aria-label="Gefundene neue Orte"
    >
      <div
        v-for="(place, index) in results"
        :key="place.key"
        :ref="(el) => setRowRef(place.key, el)"
        class="nearby-place-row"
        :class="{
          'is-active': place.key === activePlaceKey,
          'is-saved': savedPlaceKeys.has(place.key),
        }"
        data-testid="nearby-place-row"
      >
        <button
          type="button"
          class="nearby-row-main"
          :aria-pressed="place.key === activePlaceKey"
          @click="emit('select', place)"
        >
          <span
            class="nearby-pin-number"
            :class="{ 'is-saved': savedPlaceKeys.has(place.key) }"
            aria-hidden="true"
          >
            {{ index + 1 }}
          </span>
          <span class="nearby-row-content">
            <span class="nearby-row-title">{{ place.name }}</span>
            <span v-if="place.formatted_address" class="nearby-row-address">
              {{ place.formatted_address }}
            </span>
            <span
              v-if="
                place.category ||
                place.vegan ||
                place.wheelchair ||
                formatBookingSummary(place) ||
                place.providerLabel
              "
              class="nearby-row-badges"
            >
              <CategoryChip
                v-if="place.category"
                :category="place.category"
                :size="11"
                translucent
              />
              <SpotVeganBadge v-if="place.vegan" :vegan="place.vegan" size="sm" />
              <SpotWheelchairBadge
                v-if="place.wheelchair"
                :wheelchair="place.wheelchair"
                size="sm"
              />
              <Badge v-if="formatBookingSummary(place)" variant="primary" size="sm" translucent>
                {{ formatBookingSummary(place) }}
              </Badge>
              <Badge v-else-if="place.providerLabel" variant="default" size="sm">
                {{ place.providerLabel }}
              </Badge>
            </span>
          </span>
        </button>

        <div class="nearby-row-actions">
          <Badge
            v-if="savedPlaceKeys.has(place.key)"
            variant="success"
            size="sm"
            class="nearby-saved-badge"
            data-testid="nearby-place-saved-badge"
          >
            <AppIcon :icon="ACTION_ICONS.check" :size="12" group="actions" aria-hidden="true" />
            <span>Gespeichert</span>
          </Badge>

          <template v-else-if="requiresDialogAction(place)">
            <Button
              variant="primary"
              size="sm"
              class="nearby-adopt-btn"
              data-testid="nearby-place-customize-btn"
              @click="emit('customize', place)"
            >
              <span>Übernehmen</span>
            </Button>
          </template>

          <template v-else>
            <IconButton
              variant="primary"
              size="sm"
              :icon="ACTION_ICONS.add"
              :disabled="savingPlaceKeys.has(place.key)"
              aria-label="Als Spot speichern"
              title="Direkt speichern"
              data-testid="nearby-place-quick-save-btn"
              @click="emit('quick-save', place)"
            />
            <IconButton
              variant="ghost"
              size="sm"
              :icon="ACTION_ICONS.edit"
              aria-label="Anpassen…"
              title="Anpassen…"
              data-testid="nearby-place-customize-btn"
              @click="emit('customize', place)"
            />
          </template>
        </div>
      </div>
    </AnimatedList>

    <!-- Leerer Trefferzustand -->
    <div v-else-if="hasSearched" class="nearby-state-card nearby-state-card--muted" role="status">
      <p class="nearby-state-text">
        Keine neuen Orte für „{{ query.trim() || 'aktuelle Filter' }}“ in diesem Bereich gefunden.
      </p>
    </div>

    <!-- Pagination -->
    <div v-if="hasMore && !isOffline && !searchError" class="nearby-load-more-wrap">
      <Button
        variant="secondary"
        size="sm"
        class="nearby-load-more-btn"
        :disabled="isLoadingMore"
        data-testid="nearby-load-more-btn"
        @click="emit('load-more')"
      >
        <LoadingSpinner v-if="isLoadingMore" size="sm" decorative />
        <span>Weitere Orte laden…</span>
      </Button>
    </div>
  </section>
</template>

<style lang="scss" scoped>
.nearby-search-section {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin-top: var(--space-4);
  padding-top: var(--space-3);
  @include divider-engraved('top');
}

.nearby-section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.nearby-section-title {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  margin: 0;
  font-size: var(--font-size-md);
  font-weight: 700;
  color: var(--color-text);
}

.nearby-count-badge {
  font-variant-numeric: tabular-nums;
}

.nearby-attribute-filters {
  display: flex;
  flex-direction: column;
  gap: var(--space-1-5);
}

.nearby-chip-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1);
}

.nearby-chip-group-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: var(--radius-pill);
  color: var(--color-text-muted);
  flex-shrink: 0;
}

.nearby-chip-group-icon--vegan.is-keyword-active {
  color: var(--color-success-dark, var(--color-success));
  background: color-mix(in srgb, var(--color-success) 14%, transparent);
}

.nearby-chip-group-icon--wheelchair.is-keyword-active {
  color: var(--color-primary-dark);
  background: color-mix(in srgb, var(--color-primary) 14%, transparent);
}

.nearby-filter-chip {
  appearance: none;
  border: 1px solid var(--color-border);
  background: var(--color-surface);
  color: var(--color-text-muted);
  border-radius: var(--radius-pill);
  padding: 4px var(--space-2-5);
  min-height: 28px;
  font-family: inherit;
  font-size: var(--font-size-xs);
  font-weight: 600;
  cursor: pointer;
  transition:
    background-color var(--transition-fast),
    border-color var(--transition-fast),
    color var(--transition-fast);
}

@include can-hover {
  .nearby-filter-chip:hover {
    background: var(--color-hover);
    color: var(--color-text);
  }
}

.nearby-filter-chip:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
  outline-offset: 2px;
}

.nearby-filter-chip.is-active {
  background: var(--color-primary-tint);
  border-color: var(--color-primary);
  color: var(--color-primary-dark);
}

.nearby-filter-chip.is-active.is-vegan-active {
  background: color-mix(in srgb, var(--color-success) 15%, var(--color-surface));
  border-color: color-mix(in srgb, var(--color-success) 55%, transparent);
  color: var(--color-success-dark, var(--color-success));
}

.nearby-filter-chip.is-active.is-wheelchair-active {
  background: color-mix(in srgb, var(--color-primary) 15%, var(--color-surface));
  border-color: color-mix(in srgb, var(--color-primary) 55%, transparent);
  color: var(--color-primary-dark);
}

.nearby-results-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.nearby-place-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2);
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  @include concentric-parent(var(--radius-md-squircle), var(--space-2));
  transition:
    border-color var(--transition-fast),
    background-color var(--transition-fast),
    box-shadow var(--transition-fast);
}

.nearby-place-row.is-active {
  border-color: var(--color-primary);
  background: color-mix(in srgb, var(--color-primary) 6%, var(--color-surface));
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--color-primary) 35%, transparent);
}

.nearby-place-row.is-saved {
  border-color: color-mix(in srgb, var(--color-success) 38%, var(--color-border));
}

.nearby-row-main {
  appearance: none;
  border: none;
  background: transparent;
  padding: 0;
  margin: 0;
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  text-align: left;
  color: inherit;
  font-family: inherit;
  cursor: pointer;
}

.nearby-row-main:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
  outline-offset: 2px;
  border-radius: var(--radius-sm-squircle);
}

.nearby-pin-number {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: var(--radius-pill);
  background: var(--color-primary);
  color: var(--color-primary-contrast, #ffffff);
  font-size: var(--font-size-xs);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
  margin-top: 2px;
}

.nearby-pin-number.is-saved {
  background: var(--color-success);
}

.nearby-row-content {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1;
}

.nearby-row-title {
  font-size: var(--font-size-sm);
  font-weight: 600;
  color: var(--color-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.nearby-row-address {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.nearby-row-badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1);
  margin-top: 2px;
}

.nearby-row-actions {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  flex-shrink: 0;
}

.nearby-saved-badge {
  white-space: nowrap;
}

.nearby-state-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-3);
  border-radius: var(--radius-md-squircle);
  corner-shape: squircle;
  border: 1px solid var(--color-border);
  background: var(--color-surface);
  font-size: var(--font-size-sm);
  color: var(--color-text);
}

.nearby-state-card--muted {
  color: var(--color-text-muted);
  background: color-mix(in srgb, var(--color-surface) 75%, transparent);
}

.nearby-state-card--error {
  border-color: color-mix(in srgb, var(--color-danger) 40%, var(--color-border));
}

.nearby-state-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.nearby-state-text {
  margin: 0;
  font-size: var(--font-size-xs);
  line-height: var(--line-height-snug);
}

.nearby-state-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.nearby-load-more-wrap {
  display: flex;
  justify-content: center;
  padding-top: var(--space-1);
}

@media (prefers-reduced-motion: reduce) {
  .nearby-filter-chip,
  .nearby-place-row {
    transition: none;
  }
}

@include media-down('mobile-compact') {
  .nearby-place-row {
    padding: var(--space-1-5);
    gap: var(--space-1-5);
  }
}

@include container-spots-col-down('mobile-compact') {
  .nearby-place-row {
    padding: var(--space-1-5);
    gap: var(--space-1-5);
  }
}
</style>
