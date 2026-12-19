<script setup lang="ts">
import { nextTick, ref, watch } from 'vue';
import {
  shouldOpenAccommodationDialog,
  type DrawerNearbyPlace,
} from '../composables/useDrawerNearbySearch';
import type { CapturedError } from '../composables/useErrorNotifier';
import { ACTION_ICONS } from '../utils/actionIcons';
import { formatDate } from '../utils/dateFormat';
import { formatEuroAmount } from '../utils/tourCosts';
import AppIcon from './AppIcon.vue';
import CategoryChip from './CategoryChip.vue';
import SpotVeganBadge from './SpotVeganBadge.vue';
import SpotWheelchairBadge from './SpotWheelchairBadge.vue';
import Alert from './primitives/Alert.vue';
import AnimatedList from './primitives/AnimatedList.vue';
import Badge from './primitives/Badge.vue';
import Button from './primitives/Button.vue';
import ButtonGroup from './primitives/ButtonGroup.vue';
import Card from './primitives/Card.vue';
import CollapseTransition from './primitives/CollapseTransition.vue';
import EmptyState from './primitives/EmptyState.vue';
import IconButton from './primitives/IconButton.vue';
import LoadingSpinner from './primitives/LoadingSpinner.vue';

const props = withDefaults(
  defineProps<{
    results: DrawerNearbyPlace[];
    isSearching: boolean;
    isLoadingMore: boolean;
    hasMore: boolean;
    hasSearched: boolean;
    isOffline: boolean;
    searchError: CapturedError | null;
    activePlaceKey: string | null;
    savingPlaceKeys: Set<string>;
    morphingLeavingKeys?: ReadonlySet<string>;
    query: string;
    hasLocalResults?: boolean;
  }>(),
  {
    hasLocalResults: false,
  }
);

const emit = defineEmits<{
  (e: 'select', place: DrawerNearbyPlace): void;
  (e: 'quick-save', place: DrawerNearbyPlace): void;
  (e: 'customize', place: DrawerNearbyPlace): void;
  (e: 'load-more'): void;
  (e: 'retry'): void;
  (e: 'report-error'): void;
}>();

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

function getRowElement(key: string): HTMLElement | null {
  return rowElements.get(key) ?? null;
}

defineExpose({ getRowElement });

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
    :class="{ 'has-top-divider': hasLocalResults }"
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

    <!-- Trefferliste + sanft einblendender Leer-Zustand -->
    <template v-else>
      <AnimatedList tag="div" class="nearby-results-list" aria-label="Gefundene neue Orte">
        <Card
          v-for="(place, index) in results"
          :key="place.key"
          :ref="(el) => setRowRef(place.key, el)"
          interactive
          :button-role="false"
          :map-focused="place.key === activePlaceKey"
          class="nearby-place-card"
          :class="{ 'is-morph-leaving': morphingLeavingKeys?.has(place.key) }"
          data-testid="nearby-place-row"
        >
          <div class="nearby-card-header">
            <button
              type="button"
              class="nearby-row-main"
              :aria-pressed="place.key === activePlaceKey"
              @click="emit('select', place)"
            >
              <span class="nearby-pin-number" aria-hidden="true">
                {{ index + 1 }}
              </span>
              <span class="nearby-row-content">
                <span class="nearby-row-title">{{ place.name }}</span>
                <span
                  v-if="place.formatted_address"
                  class="nearby-row-address"
                  :class="{ 'is-expanded': place.key === activePlaceKey }"
                >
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

            <div v-if="place.key !== activePlaceKey" class="nearby-row-quick-action">
              <Button
                v-if="requiresDialogAction(place)"
                variant="tonal"
                size="sm"
                class="nearby-adopt-btn"
                data-testid="nearby-place-customize-btn"
                @click="emit('customize', place)"
              >
                <span>Übernehmen</span>
              </Button>
              <IconButton
                v-else
                variant="tonal"
                size="sm"
                :icon="ACTION_ICONS.add"
                :disabled="savingPlaceKeys.has(place.key)"
                aria-label="Als Spot speichern"
                title="Direkt speichern"
                data-testid="nearby-place-quick-save-btn"
                @click="emit('quick-save', place)"
              />
            </div>
          </div>

          <CollapseTransition>
            <div v-if="place.key === activePlaceKey" class="nearby-card-expanded">
              <div class="nearby-card-expanded-inner">
                <ButtonGroup align="stretch" no-margin class="nearby-card-expanded-actions">
                  <Button
                    v-if="requiresDialogAction(place)"
                    variant="primary"
                    size="sm"
                    :icon="ACTION_ICONS.edit"
                    data-testid="nearby-place-customize-btn"
                    @click="emit('customize', place)"
                  >
                    Übernehmen…
                  </Button>
                  <template v-else>
                    <Button
                      variant="secondary"
                      size="sm"
                      :icon="ACTION_ICONS.edit"
                      data-testid="nearby-place-customize-btn"
                      @click="emit('customize', place)"
                    >
                      Anpassen…
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      :icon="ACTION_ICONS.add"
                      :loading="savingPlaceKeys.has(place.key)"
                      data-testid="nearby-place-quick-save-btn"
                      @click="emit('quick-save', place)"
                    >
                      Speichern
                    </Button>
                  </template>
                </ButtonGroup>
              </div>
            </div>
          </CollapseTransition>
        </Card>
      </AnimatedList>

      <CollapseTransition>
        <div v-if="hasSearched && results.length === 0" class="nearby-empty-wrap">
          <div class="nearby-empty-inner">
            <EmptyState>
              <template v-if="hasLocalResults">
                Keine weiteren neuen Orte für „{{ query.trim() || 'aktuelle Filter' }}“ in diesem
                Bereich gefunden.
              </template>
              <template v-else>
                Keine neuen Orte für „{{ query.trim() || 'aktuelle Filter' }}“ in diesem Bereich
                gefunden.
              </template>
            </EmptyState>
          </div>
        </div>
      </CollapseTransition>
    </template>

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
}

.nearby-search-section.has-top-divider {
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
  flex-direction: column;
  align-items: stretch;
  gap: 0;
}

.nearby-place-card.is-morph-leaving {
  opacity: 0 !important;
  transition: none !important;
  pointer-events: none;
}

.nearby-empty-inner {
  padding-top: var(--space-1);
}

.nearby-card-header {
  display: flex;
  align-items: flex-start;
  gap: var(--space-sm);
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

.nearby-row-address.is-expanded {
  white-space: normal;
  overflow: visible;
  text-overflow: clip;
  overflow-wrap: anywhere;
}

.nearby-row-badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1) var(--space-1-5);
  margin-top: 2px;
}

.nearby-row-quick-action {
  display: flex;
  align-items: center;
  flex-shrink: 0;
}

.nearby-card-expanded-inner {
  margin-top: var(--space-sm);
  padding-top: var(--space-sm);
  @include divider-engraved('top');
}

.nearby-card-expanded-actions :deep(.btn) {
  white-space: nowrap;
}

@include can-hover {
  .nearby-place-card:hover .nearby-row-title {
    color: var(--color-primary-dark);
  }
}

.nearby-load-more-wrap {
  display: flex;
  justify-content: center;
  padding-top: var(--space-1);
}

@media (prefers-reduced-motion: reduce) {
  .nearby-pin-number,
  .nearby-row-title {
    transition: none;
  }
}

@include media-down('mobile-compact') {
  .nearby-place-card {
    --card-padding: var(--space-sm);
  }

  .nearby-card-header {
    gap: var(--space-1-5);
  }

  .nearby-row-main {
    gap: var(--space-sm);
  }
}

@include container-spots-col-down('mobile-compact') {
  .nearby-place-card {
    --card-padding: var(--space-sm);
  }

  .nearby-card-header {
    gap: var(--space-1-5);
  }

  .nearby-row-main {
    gap: var(--space-sm);
  }
}
</style>
