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
import SegmentedToggle from './SegmentedToggle.vue';
import SpotVeganBadge from './SpotVeganBadge.vue';
import SpotWheelchairBadge from './SpotWheelchairBadge.vue';
import Alert from './primitives/Alert.vue';
import AnimatedList from './primitives/AnimatedList.vue';
import Badge from './primitives/Badge.vue';
import Button from './primitives/Button.vue';
import Card from './primitives/Card.vue';
import EmptyState from './primitives/EmptyState.vue';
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
  (e: 'edit-saved', place: DrawerNearbyPlace): void;
  (e: 'open-saved', place: DrawerNearbyPlace): void;
  (e: 'load-more'): void;
  (e: 'retry'): void;
  (e: 'report-error'): void;
}>();

const VEGAN_FILTER_OPTIONS = [
  { value: 'all', label: 'Alle' },
  { value: 'yes', label: 'Optionen', icon: ACTION_ICONS.vegan },
  { value: 'only', label: 'Rein vegan', icon: ACTION_ICONS.vegan },
];

const WHEELCHAIR_FILTER_OPTIONS = [
  { value: 'all', label: 'Alle' },
  { value: 'limited', label: 'Teilweise', icon: ACTION_ICONS.wheelchair },
  { value: 'yes', label: 'Barrierefrei', icon: ACTION_ICONS.wheelchair },
];

const rowElements = new Map<string, HTMLElement>();
const sectionEl = ref<HTMLElement | null>(null);

function setRowRef(key: string, el: unknown) {
  let domEl: HTMLElement | null = null;

  if (el instanceof HTMLElement) {
    domEl = el;
  } else if ((el as { $el?: unknown } | null)?.$el instanceof HTMLElement) {
    domEl = (el as { $el: HTMLElement }).$el;
  }

  if (domEl) {
    rowElements.set(key, domEl);
  } else {
    rowElements.delete(key);
  }
}

function onSelectVeganFilter(val: string) {
  const next: PlaceVeganFilter = val === 'only' || val === 'yes' ? val : 'all';
  emit('update:veganFilter', next);
}

function onSelectWheelchairFilter(val: string) {
  const next: PlaceWheelchairFilter = val === 'yes' || val === 'limited' ? val : 'all';
  emit('update:wheelchairFilter', next);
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

    <!-- Kompakte Attribut-Filter (Vegan & Barrierefrei) via SegmentedToggle-Primitive -->
    <div class="nearby-attribute-filters">
      <div class="nearby-filter-row nearby-filter-row--vegan">
        <SegmentedToggle
          :model-value="veganFilter"
          :options="VEGAN_FILTER_OPTIONS"
          size="sm"
          auto-width
          role="group"
          aria-label="Veganes Angebot filtern"
          data-testid="nearby-vegan-chips"
          @update:model-value="onSelectVeganFilter"
        />
      </div>

      <div class="nearby-filter-row nearby-filter-row--wheelchair">
        <SegmentedToggle
          :model-value="wheelchairFilter"
          :options="WHEELCHAIR_FILTER_OPTIONS"
          size="sm"
          auto-width
          role="group"
          aria-label="Barrierefreiheit filtern"
          data-testid="nearby-wheelchair-chips"
          @update:model-value="onSelectWheelchairFilter"
        />
      </div>
    </div>

    <!-- Offline-Hinweis -->
    <Alert v-if="isOffline" variant="neutral" size="sm" :icon="ACTION_ICONS.offline">
      Offline – neue Orte können erst wieder mit Internetverbindung gesucht werden.
    </Alert>

    <!-- Fehler-Zustand -->
    <Alert
      v-else-if="searchError && !isSearching"
      variant="danger"
      size="sm"
      actions-placement="bottom"
      role="alert"
    >
      {{ searchError.summary || 'Ortssuche momentan nicht erreichbar.' }}
      <template #actions>
        <Button variant="secondary" size="sm" @click="emit('retry')">
          <AppIcon :icon="ACTION_ICONS.refresh" :size="14" group="actions" />
          <span>Erneut versuchen</span>
        </Button>
        <Button variant="ghost" size="sm" @click="emit('report-error')">Melden</Button>
      </template>
    </Alert>

    <!-- Initialer Ladezustand -->
    <Alert
      v-else-if="isSearching && results.length === 0"
      variant="neutral"
      size="sm"
      :icon="false"
    >
      <div class="nearby-loading-row">
        <LoadingSpinner size="sm" decorative />
        <span>Suche nach neuen Orten…</span>
      </div>
    </Alert>

    <!-- Trefferliste -->
    <AnimatedList
      v-else-if="results.length > 0"
      tag="div"
      class="nearby-results-list"
      aria-label="Gefundene neue Orte"
    >
      <Card
        v-for="(place, index) in results"
        :key="place.key"
        :ref="(el) => setRowRef(place.key, el)"
        interactive
        :button-role="false"
        :map-focused="place.key === activePlaceKey"
        class="nearby-place-card"
        :class="{ 'is-saved': savedPlaceKeys.has(place.key) }"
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
                savedPlaceKeys.has(place.key) ||
                place.category ||
                place.vegan ||
                place.wheelchair ||
                formatBookingSummary(place) ||
                place.providerLabel
              "
              class="nearby-row-badges"
            >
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

        <div
          class="nearby-row-actions"
          :class="{
            'is-single': !savedPlaceKeys.has(place.key) && requiresDialogAction(place),
          }"
        >
          <template v-if="savedPlaceKeys.has(place.key)">
            <IconButton
              variant="ghost"
              size="sm"
              :icon="ACTION_ICONS.edit"
              aria-label="Gespeicherten Spot bearbeiten"
              title="Bearbeiten"
              data-testid="nearby-place-edit-saved-btn"
              @click="emit('edit-saved', place)"
            />
            <IconButton
              variant="ghost"
              size="sm"
              :icon="ACTION_ICONS.scrollRight"
              aria-label="Spot-Details öffnen"
              title="Details öffnen"
              class="nearby-open-details-btn"
              data-testid="nearby-place-open-saved-btn"
              @click="emit('open-saved', place)"
            />
          </template>

          <template v-else-if="requiresDialogAction(place)">
            <Button
              variant="tonal"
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
              variant="ghost"
              size="sm"
              :icon="ACTION_ICONS.edit"
              aria-label="Anpassen…"
              title="Anpassen…"
              data-testid="nearby-place-customize-btn"
              @click="emit('customize', place)"
            />
            <IconButton
              variant="tonal"
              size="sm"
              :icon="ACTION_ICONS.add"
              :disabled="savingPlaceKeys.has(place.key)"
              aria-label="Als Spot speichern"
              title="Direkt speichern"
              data-testid="nearby-place-quick-save-btn"
              @click="emit('quick-save', place)"
            />
          </template>
        </div>
      </Card>
    </AnimatedList>

    <!-- Leerer Trefferzustand -->
    <EmptyState v-else-if="hasSearched">
      Keine neuen Orte für „{{ query.trim() || 'aktuelle Filter' }}“ in diesem Bereich gefunden.
    </EmptyState>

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

.nearby-filter-row {
  display: flex;
  align-items: center;
}

.nearby-filter-row :deep(.segmented-toggle) {
  width: 100%;
}

.nearby-filter-row--vegan :deep(.segmented-option.active) {
  color: var(--color-success-dark, var(--color-success));
}

.nearby-filter-row--wheelchair :deep(.segmented-option.active) {
  color: var(--color-primary-dark, var(--color-primary));
}

.nearby-loading-row {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
}

.nearby-results-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.nearby-place-card {
  --card-padding: var(--space-md);
  display: flex;
  align-items: stretch;
  gap: var(--space-sm);
}

.nearby-place-card.is-saved {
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
  gap: var(--space-md);
  text-align: left;
  color: inherit;
  font-family: inherit;
  cursor: pointer;
}

.nearby-row-main:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
  outline-offset: var(--focus-ring-offset, 2px);
  box-shadow: var(--focus-ring-halo);
  @include concentric-child($fallback: var(--radius-xs), $min: var(--radius-xs));
}

.nearby-pin-number {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: var(--radius-pill);
  background: var(--color-primary);
  color: var(--color-primary-contrast, #ffffff);
  font-size: var(--font-size-xs);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
  transition: background-color 0.2s ease;
}

.nearby-pin-number.is-saved {
  background: var(--color-success);
}

.nearby-row-content {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
  flex: 1;
}

.nearby-row-title {
  font-size: var(--font-size-md);
  font-weight: 600;
  line-height: var(--line-height-snug);
  color: var(--color-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: color 0.2s ease;
}

.nearby-row-address {
  font-size: var(--font-size-xs);
  line-height: var(--line-height-snug);
  color: var(--color-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.nearby-row-badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1) var(--space-1-5);
  margin-top: 2px;
}

.nearby-row-actions {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  justify-content: space-between;
  align-self: stretch;
  gap: var(--space-2);
  flex-shrink: 0;
}

.nearby-row-actions.is-single {
  justify-content: center;
}

.nearby-saved-badge {
  white-space: nowrap;
}

.nearby-open-details-btn {
  color: var(--color-text-muted);
  transition:
    color 0.2s ease,
    transform 0.2s cubic-bezier(0.16, 1, 0.3, 1);
}

@include can-hover {
  .nearby-place-card:hover .nearby-row-title {
    color: var(--color-primary-dark);
  }

  .nearby-place-card:hover .nearby-open-details-btn {
    color: var(--color-primary);
    transform: translateX(2px);
  }
}

.nearby-load-more-wrap {
  display: flex;
  justify-content: center;
  padding-top: var(--space-1);
}

@media (prefers-reduced-motion: reduce) {
  .nearby-pin-number,
  .nearby-row-title,
  .nearby-open-details-btn {
    transition: none;
    transform: none !important;
  }
}

@include media-down('mobile-compact') {
  .nearby-place-card {
    --card-padding: var(--space-sm);
    gap: var(--space-1-5);
  }

  .nearby-row-main {
    gap: var(--space-sm);
  }
}

@include container-spots-col-down('mobile-compact') {
  .nearby-place-card {
    --card-padding: var(--space-sm);
    gap: var(--space-1-5);
  }

  .nearby-row-main {
    gap: var(--space-sm);
  }
}
</style>
