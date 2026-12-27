<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { ACTION_ICONS } from '../utils/actionIcons';
import { FORM_FIELD_ICONS } from '../utils/formFieldIcons';
import AppIcon from './AppIcon.vue';
import Button from './primitives/Button.vue';
import Input from './primitives/Input.vue';
import LoadingSpinner from './primitives/LoadingSpinner.vue';
import InfoPopover from './primitives/InfoPopover.vue';
import SegmentedToggle from './SegmentedToggle.vue';
import CategoryBadge from './CategoryBadge.vue';
import SpotVeganBadge from './SpotVeganBadge.vue';
import SpotWheelchairBadge from './SpotWheelchairBadge.vue';
import type {
  PlaceSearchResult,
  PlaceVeganFilter,
  PlaceWheelchairFilter,
} from '../composables/usePlaceSearch';
import type { CapturedError } from '../composables/useErrorNotifier';
import { useAnimatedPlaceholder } from '../composables/useAnimatedPlaceholder';

const props = defineProps<{
  modelValue: string;
  isSearching: boolean;
  isOpen: boolean;
  results: PlaceSearchResult[];
  activeIndex: number;
  placeholder?: string;
  placeholderPhrases?: string[];
  isDetailsVisible: boolean;
  hasMore?: boolean;
  isLoadingMore?: boolean;
  searchError?: CapturedError | null;
  hasSearched?: boolean;
  showVeganFilter?: boolean;
  veganFilter?: PlaceVeganFilter;
  isVeganActive?: boolean;
  showWheelchairFilter?: boolean;
  wheelchairFilter?: PlaceWheelchairFilter;
  isWheelchairActive?: boolean;
  showGlobalSearchHint?: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
  (e: 'update:veganFilter', value: PlaceVeganFilter): void;
  (e: 'update:wheelchairFilter', value: PlaceWheelchairFilter): void;
  (e: 'openDropdown'): void;
  (e: 'select', place: PlaceSearchResult): void;
  (e: 'keydown', event: KeyboardEvent): void;
  (e: 'focus', event: FocusEvent): void;
  (e: 'blur', event: FocusEvent): void;
  (e: 'openManualDetails'): void;
  (e: 'loadMore'): void;
  (e: 'reportError'): void;
  (e: 'close'): void;
}>();

const VEGAN_FILTER_OPTIONS = [
  { value: 'all', label: 'Alle' },
  { value: 'yes', label: 'Vegane Optionen', icon: ACTION_ICONS.vegan },
  { value: 'only', label: 'Rein vegan', icon: ACTION_ICONS.vegan },
];

const WHEELCHAIR_FILTER_OPTIONS = [
  { value: 'all', label: 'Alle' },
  { value: 'limited', label: 'Teilweise', icon: ACTION_ICONS.wheelchair },
  { value: 'yes', label: 'Barrierefrei', icon: ACTION_ICONS.wheelchair },
];

const rootRef = ref<HTMLElement | null>(null);
const searchInputRef = ref<InstanceType<typeof Input> | null>(null);
const isFocused = ref(false);

const currentVeganFilter = computed<PlaceVeganFilter>(() => props.veganFilter ?? 'all');
const currentWheelchairFilter = computed<PlaceWheelchairFilter>(
  () => props.wheelchairFilter ?? 'all'
);
const hasActiveVeganFilter = computed(() =>
  Boolean(props.showVeganFilter && currentVeganFilter.value !== 'all')
);
const hasActiveWheelchairFilter = computed(() =>
  Boolean(props.showWheelchairFilter && currentWheelchairFilter.value !== 'all')
);
const hasAnyFilterHeader = computed(() =>
  Boolean(props.showVeganFilter || props.showWheelchairFilter)
);
const areBothAttributeFiltersActive = computed(
  () => hasActiveVeganFilter.value && hasActiveWheelchairFilter.value
);

const isDropdownVisible = computed(() => {
  if (!props.isOpen) {
    return false;
  }

  if (props.results.length > 0) {
    return true;
  }

  if (hasActiveVeganFilter.value || hasActiveWheelchairFilter.value) {
    return true;
  }

  return !props.isSearching && (Boolean(props.searchError) || props.modelValue.trim().length >= 2);
});

const attributeTriggers = computed(() => {
  const triggers: {
    key: 'vegan' | 'wheelchair';
    testId: string;
    icon: typeof ACTION_ICONS.vegan;
    title: string;
    label: string;
    ariaLabel: string;
    isActive: boolean;
    isStrict: boolean;
    isKeywordActive: boolean;
  }[] = [];

  if (props.showVeganFilter) {
    let label = '';
    let ariaLabel = 'Vegan-Filter aktivieren';

    if (currentVeganFilter.value === 'only') {
      label = 'Rein vegan';
      ariaLabel = 'Rein vegan – Vegan-Filter zurücksetzen oder anpassen';
    } else if (currentVeganFilter.value === 'yes') {
      label = 'Optionen';
      ariaLabel = 'Optionen – Vegan-Filter zurücksetzen oder anpassen';
    }

    triggers.push({
      key: 'vegan',
      testId: 'location-vegan-trigger',
      icon: ACTION_ICONS.vegan,
      title: 'Nach veganem Angebot filtern',
      label,
      ariaLabel,
      isActive: currentVeganFilter.value !== 'all',
      isStrict: currentVeganFilter.value === 'only',
      isKeywordActive: currentVeganFilter.value === 'all' && Boolean(props.isVeganActive),
    });
  }

  if (props.showWheelchairFilter) {
    let label = '';
    let ariaLabel = 'Barrierefrei-Filter aktivieren';

    if (currentWheelchairFilter.value === 'yes') {
      label = 'Barrierefrei';
      ariaLabel = 'Barrierefrei – Barrierefrei-Filter zurücksetzen oder anpassen';
    } else if (currentWheelchairFilter.value === 'limited') {
      label = 'Teilweise';
      ariaLabel = 'Teilweise – Barrierefrei-Filter zurücksetzen oder anpassen';
    }

    triggers.push({
      key: 'wheelchair',
      testId: 'location-wheelchair-trigger',
      icon: ACTION_ICONS.wheelchair,
      title: 'Nach Barrierefreiheit filtern',
      label,
      ariaLabel,
      isActive: currentWheelchairFilter.value !== 'all',
      isStrict: currentWheelchairFilter.value === 'yes',
      isKeywordActive: currentWheelchairFilter.value === 'all' && Boolean(props.isWheelchairActive),
    });
  }

  return triggers;
});

const activeFilterEmptyState = computed(() => {
  if (hasActiveVeganFilter.value && hasActiveWheelchairFilter.value) {
    return {
      icon: ACTION_ICONS.filter,
      title: 'Vegan- & Barrierefrei-Filter aktiv',
      desc: 'Gib einen Ort oder Suchbegriff ein (z. B. „Café Berlin“), um passende vegane und barrierefreie Orte zu finden.',
    };
  }

  if (hasActiveWheelchairFilter.value) {
    return {
      icon: ACTION_ICONS.wheelchair,
      title: 'Barrierefrei-Filter aktiv',
      desc: 'Gib einen Ort oder Suchbegriff ein (z. B. „Café Berlin“), um passende barrierefreie Orte zu finden.',
    };
  }

  return {
    icon: ACTION_ICONS.vegan,
    title: 'Vegan-Filter aktiv',
    desc: 'Gib einen Ort oder Suchbegriff ein (z. B. „Restaurant Berlin“), um passende vegane Orte zu finden.',
  };
});

const noResultsHint = computed(() => {
  if (currentVeganFilter.value === 'only' && currentWheelchairFilter.value === 'yes') {
    return 'Versuche „Vegane Optionen“ oder „Teilweise“ oder fülle die Details manuell aus.';
  }

  if (currentVeganFilter.value === 'only') {
    return 'Versuche „Vegane Optionen“ oder fülle die Details manuell aus.';
  }

  if (currentWheelchairFilter.value === 'yes') {
    return 'Versuche „Teilweise“ oder fülle die Details manuell aus.';
  }

  return 'Du kannst die Details manuell ausfüllen oder direkt auf die Karte tippen.';
});

const phrases = computed(() => props.placeholderPhrases || []);

const { placeholder: animatedPlaceholder } = useAnimatedPlaceholder(phrases, {
  fallback: () => props.placeholder,
  disabled: () => Boolean(props.modelValue) || isFocused.value || phrases.value.length === 0,
});

const activePlaceholder = computed(() => {
  if (phrases.value.length > 0 && !isFocused.value && !props.modelValue) {
    return animatedPlaceholder.value;
  }

  return props.placeholder;
});

function handleFocus(event: FocusEvent) {
  isFocused.value = true;
  emit('focus', event);
}

function handleInputClick() {
  if (
    !props.isOpen &&
    (props.results.length > 0 ||
      Boolean(props.searchError) ||
      hasActiveVeganFilter.value ||
      hasActiveWheelchairFilter.value)
  ) {
    emit('openDropdown');
  }
}

function handleBlur(event: FocusEvent) {
  isFocused.value = false;

  if (event.relatedTarget instanceof Node && rootRef.value?.contains(event.relatedTarget)) {
    return;
  }

  emit('blur', event);
}

function onRootFocusOut(event: FocusEvent) {
  if (event.target instanceof HTMLInputElement) {
    return;
  }

  if (event.relatedTarget instanceof Node && rootRef.value?.contains(event.relatedTarget)) {
    return;
  }

  emit('blur', event);
}

function onAttributeTriggerClick(key: 'vegan' | 'wheelchair') {
  if (key === 'vegan') {
    if (!isDropdownVisible.value && currentVeganFilter.value !== 'all') {
      emit('openDropdown');
    } else if (currentVeganFilter.value === 'all') {
      emit('update:veganFilter', 'yes');
    } else {
      emit('update:veganFilter', 'all');
    }
  } else if (!isDropdownVisible.value && currentWheelchairFilter.value !== 'all') {
    emit('openDropdown');
  } else if (currentWheelchairFilter.value === 'all') {
    emit('update:wheelchairFilter', 'limited');
  } else {
    emit('update:wheelchairFilter', 'all');
  }

  searchInputRef.value?.focus();
}

function onSelectVeganFilter(val: string) {
  const next: PlaceVeganFilter = val === 'only' || val === 'yes' ? val : 'all';
  emit('update:veganFilter', next);
}

function onSelectWheelchairFilter(val: string) {
  const next: PlaceWheelchairFilter = val === 'yes' || val === 'limited' ? val : 'all';
  emit('update:wheelchairFilter', next);
}

function onEscapeFromHeader() {
  emit('close');
  searchInputRef.value?.focus();
}

function handleDocumentPointerDown(event: Event) {
  if (!rootRef.value || !(event.target instanceof Node)) {
    return;
  }

  if (!rootRef.value.contains(event.target)) {
    emit('close');
  }
}

watch(
  () => props.isOpen,
  (open) => {
    if (typeof document === 'undefined') {
      return;
    }

    document.removeEventListener('pointerdown', handleDocumentPointerDown);

    if (open) {
      document.addEventListener('pointerdown', handleDocumentPointerDown);
    }
  },
  { immediate: true }
);

onBeforeUnmount(() => {
  if (typeof document !== 'undefined') {
    document.removeEventListener('pointerdown', handleDocumentPointerDown);
  }
});

const LOAD_MORE_SCROLL_THRESHOLD_PX = 36;

function onDropdownScroll(e: Event) {
  const el = e.target as HTMLElement;

  if (!el) {
    return;
  }

  if (el.scrollHeight - el.scrollTop - el.clientHeight < LOAD_MORE_SCROLL_THRESHOLD_PX) {
    if (props.hasMore && !props.isLoadingMore && !props.isSearching) {
      emit('loadMore');
    }
  }
}

defineExpose({
  rootRef,
});
</script>

<template>
  <div
    ref="rootRef"
    class="location-search-row location-search-floating"
    :class="{ 'has-details': isDetailsVisible }"
    @focusout="onRootFocusOut"
  >
    <div class="location-search-field">
      <div
        class="location-search-wrap"
        :class="{ 'is-loading': isSearching, loading: isSearching, 'is-focused': isFocused }"
        :aria-busy="isSearching"
      >
        <div class="location-search-inner">
          <AppIcon
            :icon="ACTION_ICONS.search"
            :size="16"
            group="actions"
            class="location-search-icon"
            aria-hidden="true"
          />
          <Input
            ref="searchInputRef"
            :model-value="modelValue"
            class="location-picker-input"
            type="search"
            name="location-search"
            data-testid="location-search-input"
            :placeholder="activePlaceholder"
            aria-label="Ort suchen oder Maps-Link einfügen"
            autocomplete="off"
            @update:model-value="emit('update:modelValue', $event)"
            @keydown="emit('keydown', $event)"
            @click="handleInputClick"
            @focus="handleFocus"
            @blur="handleBlur"
          />
          <div
            class="search-right-actions"
            :class="{ 'is-compact-triggers': areBothAttributeFiltersActive }"
          >
            <div v-if="isSearching" class="input-spinner-wrap" aria-hidden="true">
              <LoadingSpinner size="sm" decorative class="input-spinner" />
            </div>
            <button
              v-for="trigger in attributeTriggers"
              :key="trigger.key"
              type="button"
              class="attribute-trigger-btn"
              :class="[
                `attribute-trigger-btn--${trigger.key}`,
                {
                  'is-active': trigger.isActive,
                  'is-strict': trigger.isStrict,
                  'is-keyword-active': trigger.isKeywordActive,
                },
              ]"
              :aria-label="trigger.ariaLabel"
              :aria-expanded="isDropdownVisible"
              :data-testid="trigger.testId"
              :title="trigger.title"
              @mousedown.prevent
              @click="onAttributeTriggerClick(trigger.key)"
              @keydown.escape.stop.prevent="emit('close')"
            >
              <AppIcon
                :icon="trigger.icon"
                :size="15"
                group="actions"
                aria-hidden="true"
                class="attribute-trigger-icon"
              />
              <span v-if="trigger.label" class="attribute-trigger-label">{{ trigger.label }}</span>
            </button>
            <InfoPopover
              title="Suchtipps, Maps- & Buchungs-Links"
              aria-label="Suchtipps und Maps-Links anzeigen"
              size="xs"
              align="right"
              placement="bottom"
              :menu-width="290"
              class="search-info-popover"
            >
              <p>
                <strong>Ortssuche:</strong> Du kannst nach Adressen, Cafés, Sehenswürdigkeiten oder
                Orten weltweit suchen.
              </p>
              <p>
                <strong>Karten-Links:</strong> Kopiere einfach einen Link von Google Maps, Apple
                Maps oder OpenStreetMap (OSM) hier hinein.
              </p>
              <p>
                <strong>Buchungs-Links:</strong> Füge einen Link von Booking.com, Airbnb oder
                Trivago ein – Name, Fotos, Adresse, Preis und Reisedaten werden automatisch
                übernommen.
              </p>
              <p>
                <strong>Orts-Links:</strong> Füge z. B. einen HappyCow- oder Wheelmap-Link ein –
                Name, Adresse, Kategorie und Position werden automatisch übernommen.
              </p>
              <p v-if="showVeganFilter">
                <strong>Vegan-Suche:</strong> Tippe auf das Blatt-Symbol oder schreibe „vegan“, um
                gezielt zwischen „Alle“, „Vegane Optionen“ und „Rein vegan“ zu filtern.
              </p>
              <p v-if="showWheelchairFilter">
                <strong>Barrierefrei-Suche:</strong> Tippe auf das Rollstuhl-Symbol oder schreibe
                „barrierefrei“, um gezielt zwischen „Alle“, „Teilweise“ und „Barrierefrei“ zu
                filtern.
              </p>
              <p class="popover-tip">
                <AppIcon
                  :icon="FORM_FIELD_ICONS.location"
                  :size="14"
                  group="formFields"
                  class="popover-tip-icon"
                  aria-hidden="true"
                />
                <span
                  >Du kannst auch direkt auf die Karte tippen, um die Stecknadel manuell zu
                  platzieren.</span
                >
              </p>
            </InfoPopover>
          </div>
        </div>
      </div>

      <!-- Autocomplete Dropdown Overlay (außerhalb von .location-search-wrap, damit backdrop-filter nicht durch den Eltern-Backdrop-Root blockiert wird) -->
      <Transition name="dropdown-unfold">
        <div v-if="isDropdownVisible" class="location-dropdown">
          <div
            v-if="hasAnyFilterHeader"
            class="location-dropdown-header"
            data-testid="location-vegan-header"
            @mousedown.prevent
          >
            <div v-if="showVeganFilter" class="location-filter-row location-filter-row--vegan">
              <SegmentedToggle
                :model-value="currentVeganFilter"
                :options="VEGAN_FILTER_OPTIONS"
                size="sm"
                auto-width
                role="group"
                aria-label="Nach veganem Angebot filtern"
                data-testid="location-vegan-segmented"
                @mousedown.prevent
                @keydown.escape.stop.prevent="onEscapeFromHeader"
                @update:model-value="onSelectVeganFilter"
              />
            </div>
            <div
              v-if="showWheelchairFilter"
              class="location-filter-row location-filter-row--wheelchair"
            >
              <SegmentedToggle
                :model-value="currentWheelchairFilter"
                :options="WHEELCHAIR_FILTER_OPTIONS"
                size="sm"
                auto-width
                role="group"
                aria-label="Nach Barrierefreiheit filtern"
                data-testid="location-wheelchair-segmented"
                @mousedown.prevent
                @keydown.escape.stop.prevent="onEscapeFromHeader"
                @update:model-value="onSelectWheelchairFilter"
              />
            </div>
          </div>
          <ul
            class="location-dropdown-list options"
            role="listbox"
            aria-label="Suchergebnisse"
            @scroll="onDropdownScroll"
          >
            <li
              v-if="isSearching && results.length === 0"
              role="status"
              class="location-result-empty location-result-loading"
            >
              <LoadingSpinner size="sm" decorative class="item-icon" />
              <div class="location-empty-content">
                <span class="empty-title">Passende Orte werden gesucht…</span>
              </div>
            </li>
            <li
              v-else-if="!isSearching && results.length === 0 && searchError"
              role="alert"
              class="location-result-empty location-result-error"
              data-testid="location-search-error"
            >
              <AppIcon
                :icon="ACTION_ICONS.warning"
                :size="16"
                group="actions"
                aria-hidden="true"
                class="item-icon item-icon-error"
              />
              <div class="location-empty-content">
                <span class="empty-title">Ortssuche momentan nicht erreichbar</span>
                <span class="empty-desc">
                  Die Kartendienste antworten derzeit nicht. Du kannst die Details manuell
                  ausfüllen, direkt auf die Karte tippen oder das Problem melden.
                </span>
                <div class="location-error-actions">
                  <Button
                    variant="secondary"
                    size="sm"
                    type="button"
                    :icon="ACTION_ICONS.comment"
                    data-testid="location-search-report-error-btn"
                    @mousedown.prevent
                    @click="emit('reportError')"
                  >
                    Fehler melden
                  </Button>
                </div>
              </div>
            </li>
            <li
              v-else-if="
                !isSearching && results.length === 0 && modelValue.trim().length < 2 && !hasSearched
              "
              role="status"
              class="location-result-empty"
            >
              <AppIcon
                :icon="activeFilterEmptyState.icon"
                :size="16"
                group="actions"
                class="item-icon"
              />
              <div class="location-empty-content">
                <span class="empty-title">{{ activeFilterEmptyState.title }}</span>
                <span class="empty-desc">
                  {{ activeFilterEmptyState.desc }}
                </span>
              </div>
            </li>
            <li
              v-else-if="!isSearching && results.length === 0"
              role="status"
              class="location-result-empty"
            >
              <AppIcon :icon="ACTION_ICONS.warning" :size="16" group="actions" class="item-icon" />
              <div class="location-empty-content">
                <span class="empty-title">Kein passender Ort gefunden</span>
                <span class="empty-desc">
                  {{ noResultsHint }}
                </span>
              </div>
            </li>
            <li
              v-for="(place, index) in results"
              :key="place.id || `${place.lat}-${place.lng}-${index}`"
              role="option"
              tabindex="-1"
              class="location-result-item"
              :class="{ 'is-active': index === activeIndex }"
              :aria-selected="index === activeIndex"
              @mousedown.prevent="emit('select', place)"
              @click="emit('select', place)"
              @keydown.enter.prevent="emit('select', place)"
            >
              <AppIcon
                :icon="FORM_FIELD_ICONS.location"
                :size="16"
                group="formFields"
                class="item-icon"
              />
              <div class="location-item-content">
                <div class="location-item-title-row">
                  <span class="location-item-name">{{ place.name }}</span>
                  <CategoryBadge
                    v-if="place.category"
                    :category="place.category"
                    type="spot"
                    class="location-category-badge"
                  />
                  <SpotVeganBadge
                    v-if="place.vegan"
                    :vegan="place.vegan"
                    class="location-vegan-badge"
                  />
                  <SpotWheelchairBadge
                    v-if="place.wheelchair"
                    :wheelchair="place.wheelchair"
                    class="location-wheelchair-badge"
                  />
                </div>
                <span class="location-item-address">{{
                  place.formatted_address || place.address
                }}</span>
              </div>
            </li>

            <!-- "Weiter suchen" Lazy Loading Meta-Eintrag -->
            <li
              v-if="results.length > 0 && (hasMore || isLoadingMore)"
              class="location-load-more-item"
            >
              <button
                type="button"
                class="location-load-more"
                :class="{ 'is-loading': isLoadingMore }"
                :disabled="isLoadingMore"
                :aria-label="isLoadingMore ? 'Weitere Orte werden geladen' : 'Weitere Orte suchen'"
                @mousedown.prevent
                @click="emit('loadMore')"
              >
                <LoadingSpinner
                  v-if="isLoadingMore"
                  size="sm"
                  decorative
                  class="load-more-spinner"
                />
                <AppIcon
                  v-else
                  :icon="ACTION_ICONS.search"
                  :size="14"
                  group="actions"
                  class="load-more-icon"
                  aria-hidden="true"
                />
                <span class="load-more-text">
                  {{ isLoadingMore ? 'Weitere Orte werden geladen…' : 'Weitere Orte suchen…' }}
                </span>
              </button>
            </li>
          </ul>
          <div
            v-if="showGlobalSearchHint"
            class="location-dropdown-hint"
            data-testid="location-global-search-hint"
            @mousedown.prevent
          >
            <AppIcon
              :icon="ACTION_ICONS.info"
              :size="14"
              group="actions"
              class="dropdown-hint-icon"
              aria-hidden="true"
            />
            <span>
              Tipp: Drücke <strong>Enter</strong>, um die Treffer auf der Karte anzuzeigen. Wenn du
              noch bequemer durch die Suchergebnisse auf der Karte blättern möchtest, schließe den
              Dialog und nutze die globale Suche in der Spots-Übersicht.
            </span>
          </div>
        </div>
      </Transition>
    </div>

    <!-- Subbar: "Details manuell ausfüllen" -->
    <div v-if="!isDetailsVisible" class="location-search-subbar">
      <Button
        variant="secondary"
        size="sm"
        type="button"
        class="manual-details-btn"
        :icon="ACTION_ICONS.edit"
        @click="emit('openManualDetails')"
      >
        Details manuell ausfüllen
      </Button>
    </div>
  </div>
</template>

<style scoped lang="scss">
.location-search-row {
  width: 100%;
  min-width: 0;
}

.location-search-floating {
  position: absolute;
  top: 12px;
  left: 12px;
  right: 12px;
  width: auto;
  box-sizing: border-box;
  z-index: var(--z-dropdown, 500);
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.location-search-floating:focus-within,
.location-search-floating:has(.location-dropdown) {
  z-index: var(--z-popover, 1100);
}

.location-search-subbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-start;
  gap: var(--space-1-5);
  margin: 0;
}

.manual-details-btn {
  @include touch-target($expand: true);
  font-size: var(--font-size-xs);
  color: var(--color-text);
  background: var(--color-surface-glass);
  backdrop-filter: var(--backdrop-blur-md);
  box-shadow: var(--shadow-sm);
  border: 1px solid var(--color-surface-glass-border);
  border-radius: var(--radius-pill);
  height: 28px;
  padding: var(--space-2xs) var(--space-2);
  cursor: pointer;
  transition: var(--transition-glass);

  @include can-hover {
    &:hover {
      background: var(--color-surface-glass-hover);
      border-color: var(--color-surface-glass-hover-border);
      box-shadow: var(--shadow-md);
    }
  }
}

.location-search-field {
  position: relative;
  width: 100%;
}

.location-search-wrap {
  @include control-glass-field(true);
  width: 100%;
  box-sizing: border-box;
  padding: 5px;

  &:focus-within:not(.is-focused) {
    background-color: var(--color-surface-glass);
    outline: none;
    box-shadow: var(--shadow-floating-island);

    &:hover {
      background-color: var(--color-surface-glass-hover);
      box-shadow: var(--shadow-floating-island-hover);
    }
  }

  &.is-focused {
    background-color: var(--color-surface-glass-active);
    outline: none;
    box-shadow: var(--shadow-floating-island-hover);
  }
}

.location-search-inner {
  --search-groove-edge: rgba(43, 42, 40, 0.15);
  --search-groove-depth: rgba(43, 42, 40, 0.08);
  --search-groove-gloss-top: rgba(255, 255, 255, 0.72);
  --search-groove-gloss-bottom: rgba(255, 255, 255, 0.64);

  position: relative;
  width: 100%;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  background: transparent;
  border: 2px solid transparent;
  border-radius: var(--radius-pill);
  corner-shape: round;

  &::before {
    content: '';
    position: absolute;
    inset: -2px;
    border-radius: inherit;
    corner-shape: round;
    border: 1px solid var(--search-groove-edge);
    box-shadow:
      inset 0 1px 0.5px var(--search-groove-gloss-top),
      0 1px 0.5px var(--search-groove-gloss-bottom),
      inset 0 0 0 1px var(--search-groove-depth);
    pointer-events: none;
    transition:
      border-color 0.15s ease,
      box-shadow 0.15s ease;
  }

  .location-search-wrap.is-focused &::before {
    border-color: var(--focus-ring-color, var(--color-primary));
    box-shadow:
      inset 0 0 0 1px var(--focus-ring-color, var(--color-primary)),
      0 0 0 1px color-mix(in srgb, var(--focus-ring-color, var(--color-primary)) 25%, transparent);
  }

  @media (prefers-reduced-motion: reduce) {
    &::before {
      transition: none;
    }
  }
}

:root[data-theme='dark'] .location-search-inner {
  --search-groove-edge: rgba(0, 0, 0, 0.44);
  --search-groove-depth: rgba(0, 0, 0, 0.16);
  --search-groove-gloss-top: rgba(255, 255, 255, 0.16);
  --search-groove-gloss-bottom: rgba(255, 255, 255, 0.12);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .location-search-inner {
    --search-groove-edge: rgba(0, 0, 0, 0.44);
    --search-groove-depth: rgba(0, 0, 0, 0.16);
    --search-groove-gloss-top: rgba(255, 255, 255, 0.16);
    --search-groove-gloss-bottom: rgba(255, 255, 255, 0.12);
  }
}

.location-search-icon {
  position: absolute;
  left: 14px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--color-text-muted);
  pointer-events: none;
  z-index: 2;
  transition: color 0.15s ease;

  .location-search-wrap.is-focused & {
    color: var(--color-primary);
  }
}

.location-search-wrap .location-search-inner :deep(.location-picker-input) {
  flex: 1 1 auto;
  min-width: 0;
  width: auto;
  box-sizing: border-box;
  min-height: 40px;
  background: transparent !important;
  border: none !important;
  box-shadow: none !important;
  outline: none !important;
  padding-top: 7px;
  padding-bottom: 7px;
  padding-left: 38px;
  padding-right: var(--space-2);
  border-radius: var(--radius-pill);
  corner-shape: round;
  color: var(--color-text);

  &:hover,
  &:focus,
  &:focus-visible,
  &:active {
    background: transparent !important;
    border: none !important;
    box-shadow: none !important;
    outline: none !important;
  }
}

.location-search-wrap .location-search-inner :deep(.location-picker-input)::placeholder {
  text-overflow: ellipsis;
  overflow: hidden;
  white-space: nowrap;
}

.search-right-actions {
  position: static;
  transform: none;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: var(--space-1);
  padding-right: 5px;
  z-index: 3;
}

.attribute-trigger-btn {
  @include touch-target($expand: true);
  @include control-glass-interactive('embedded');
  --attr-accent: var(--color-primary);
  --attr-accent-dark: var(--color-primary-dark, var(--color-primary));
  --attr-accent-tint: var(
    --color-primary-tint,
    color-mix(in srgb, var(--color-primary) 18%, var(--color-surface-glass))
  );

  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-1);
  height: 30px;
  min-width: 30px;
  padding: 0 var(--space-1-5);
  box-sizing: border-box;
  border-radius: var(--radius-pill);
  font-family: inherit;
  font-size: var(--font-size-xs);
  font-weight: 600;
  line-height: var(--line-height-none);
  color: var(--color-text-muted);
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;

  &.attribute-trigger-btn--vegan {
    --attr-accent: var(--color-success);
    --attr-accent-dark: var(--color-success-dark, var(--color-success));
    --attr-accent-tint: var(--color-success-tint);
  }

  &.attribute-trigger-btn--wheelchair {
    --attr-accent: var(--color-info);
    --attr-accent-dark: var(--color-info-dark, var(--color-info));
    --attr-accent-tint: var(--color-info-tint);
  }

  &.is-keyword-active {
    color: var(--attr-accent-dark);
    border-color: color-mix(in srgb, var(--attr-accent) 40%, var(--color-surface-glass-border));
  }

  &.is-active {
    padding: 0 var(--space-2);
    background: color-mix(in srgb, var(--attr-accent) 14%, var(--color-surface-glass));
    border-color: color-mix(in srgb, var(--attr-accent) 32%, transparent);
    color: var(--attr-accent-dark);

    &.is-strict {
      background: var(--attr-accent-tint);
      border-color: color-mix(in srgb, var(--attr-accent) 52%, transparent);
    }

    @include can-hover {
      &:hover {
        background: color-mix(in srgb, var(--attr-accent) 20%, var(--color-surface-glass));
        border-color: var(--attr-accent);
      }
    }
  }

  &:focus-visible {
    outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
    outline-offset: var(--focus-ring-offset, 2px);
    box-shadow: var(--focus-ring-halo);
  }

  @media (forced-colors: active) {
    border: 1px solid ButtonText;

    &.is-active {
      border-color: Highlight;
      color: Highlight;
    }
  }
}

.attribute-trigger-icon {
  flex-shrink: 0;
}

.attribute-trigger-label {
  line-height: var(--line-height-none);
}

.search-right-actions.is-compact-triggers {
  .attribute-trigger-btn.is-active {
    padding: 0 var(--space-1-5);
  }

  .attribute-trigger-label {
    display: none;
  }
}

@include container-down('mobile') {
  .attribute-trigger-btn.is-active {
    padding: 0 var(--space-1-5);
  }

  .attribute-trigger-label {
    display: none;
  }
}

.search-info-popover :deep(.info-popover-btn:not(.is-active)) {
  @include control-glass-interactive('embedded');
  color: var(--color-text-muted);
}

.search-right-actions .input-spinner-wrap {
  position: static;
  transform: none;
  display: flex;
  align-items: center;
  justify-content: center;
  line-height: var(--line-height-none);
}

.input-spinner {
  pointer-events: none;
}

.location-dropdown {
  position: absolute;
  top: calc(100% + var(--space-1));
  left: 0;
  right: 0;
  z-index: var(--z-popover, 1100);
  background: color-mix(in srgb, var(--color-surface) 92%, transparent);
  backdrop-filter: blur(max(12px, var(--glass-blur, 6px))) saturate(180%);
  border: 1px solid var(--color-surface-glass-border);
  border-radius: var(--radius-md-squircle);
  corner-shape: squircle;
  box-shadow: var(--shadow-floating-island);
  max-height: 320px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.location-dropdown-header {
  padding: var(--space-2);
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-1-5);
  @include divider-engraved('bottom');
}

.location-filter-row--vegan :deep(.segmented-option.active) {
  color: var(--color-success-dark, var(--color-success));
}

.location-filter-row--wheelchair :deep(.segmented-option.active) {
  color: var(--color-info-dark, var(--color-info));
}

.location-dropdown-list {
  list-style: none;
  padding: var(--space-1) 0;
  margin: 0;
  overflow-y: auto;
  flex: 1 1 auto;
  min-height: 0;
}

.location-result-item {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-md);
  cursor: pointer;
  transition: background 0.15s ease;

  &.is-active,
  &[aria-selected='true'] {
    background: var(--color-hover);
  }

  @include can-hover {
    &:hover {
      background: var(--color-hover);
    }
  }
}

.item-icon {
  margin-top: var(--space-2xs);
  color: var(--color-text-muted);
  flex-shrink: 0;
}

.location-item-content {
  display: flex;
  flex-direction: column;
  gap: var(--space-2xs);
  min-width: 0;
  flex: 1;
}

.location-item-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1) var(--space-2);
}

.location-item-name {
  min-width: 0;
  max-width: 100%;
  font-weight: 600;
  font-size: var(--font-size-sm);
  color: var(--color-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.location-category-badge,
.location-vegan-badge,
.location-wheelchair-badge {
  flex-shrink: 0;
}

.location-item-address {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.location-result-empty {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  padding: 10px var(--space-md);
  color: var(--color-text-muted);
  user-select: none;
}

.location-empty-content {
  display: flex;
  flex-direction: column;
  gap: var(--space-2xs);
}

.location-empty-content .empty-title {
  font-weight: 600;
  font-size: var(--font-size-sm);
  color: var(--color-text);
}

.location-empty-content .empty-desc {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  line-height: var(--line-height-snug);
}

.item-icon-error {
  color: var(--color-danger);
}

.location-error-actions {
  margin-top: var(--space-1);
  display: flex;
}

.location-load-more-item {
  list-style: none;
  margin-top: var(--space-1);
}

.location-load-more {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  width: 100%;
  min-height: 44px;
  box-sizing: border-box;
  padding: var(--space-2) var(--space-md);
  border: none;
  border-top: 1px dashed var(--color-surface-glass-border);
  background: transparent;
  font-family: inherit;
  cursor: pointer;
  color: var(--color-primary);
  font-size: var(--font-size-xs);
  font-weight: 500;
  transition:
    background 0.15s ease,
    color 0.15s ease;
  user-select: none;
}

@include can-hover {
  .location-load-more:hover {
    background: var(--color-hover);
  }
}

.location-load-more:focus-visible {
  background: var(--color-hover);
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
  outline-offset: -3px;
}

.location-load-more.is-loading {
  cursor: default;
  color: var(--color-text-muted);
}

.load-more-spinner,
.load-more-icon {
  flex-shrink: 0;
}

.location-dropdown-hint {
  flex-shrink: 0;
  display: flex;
  align-items: flex-start;
  gap: var(--space-1-5);
  padding: var(--space-2) var(--space-md);
  background: color-mix(in srgb, var(--color-surface-glass) 55%, transparent);
  color: var(--color-text-muted);
  font-size: var(--font-size-xs);
  line-height: var(--line-height-snug);
  @include divider-engraved('top');
}

.dropdown-hint-icon {
  flex-shrink: 0;
  margin-top: var(--space-2xs);
  color: var(--color-info-dark, var(--color-info));
}

.popover-tip {
  display: flex;
  align-items: flex-start;
  gap: var(--space-1);
  margin-top: var(--space-1);
  color: var(--color-text-muted);
  font-size: var(--font-size-xs);
}

.popover-tip-icon {
  flex-shrink: 0;
  margin-top: var(--space-2xs);
  color: var(--color-primary);
}

/* Auf schmalen Containern (<= tablet-sm) mit sichtbaren Details wird die Suchleiste über der Karte gestackt */
/* statt darüber zu schweben — dann den normalen Eingabefeld-Look ohne Glas-Rahmen verwenden. */
@include container-down('tablet-sm') {
  .location-search-row.has-details {
    .location-search-wrap {
      background-color: var(--color-input-bg);
      backdrop-filter: none;
      border: 1.5px solid var(--color-search-field-border);
      box-shadow: var(--shadow-search-field-inset);
      padding: 0;
      transition: var(--transition-control);

      &:hover:not(.is-focused) {
        background-color: var(--color-input-bg);
        border-color: color-mix(
          in srgb,
          var(--color-primary) 35%,
          var(--color-search-field-border)
        );
        box-shadow: var(--shadow-control-inset-hover);
      }

      &:focus-within:not(.is-focused) {
        background-color: var(--color-input-bg);
        outline: none;
        box-shadow: var(--shadow-search-field-inset);

        &:hover {
          background-color: var(--color-input-bg);
          border-color: color-mix(
            in srgb,
            var(--color-primary) 35%,
            var(--color-search-field-border)
          );
          box-shadow: var(--shadow-control-inset-hover);
        }
      }

      &.is-focused {
        background-color: var(--color-input-bg);
        border-color: var(--color-search-field-border);
        outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-primary));
        outline-offset: var(--focus-ring-offset, 2px);
        box-shadow:
          var(--focus-ring-halo, 0 0 0 2px var(--color-surface)), var(--shadow-control-inset);
      }
    }

    .location-search-inner {
      border: none;

      &::before {
        display: none;
      }
    }

    .location-search-wrap .location-search-inner :deep(.location-picker-input) {
      min-height: calc(var(--input-height, 46px) - 3px);
    }

    .search-right-actions {
      padding-right: 6px;
    }
  }
}
</style>
