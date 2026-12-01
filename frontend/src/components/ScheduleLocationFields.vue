<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue';
import type { Spot } from '../api/types';
import type { SchedulePlaceMeta } from '../composables/useScheduleItemForm';
import { useSpotsStore } from '../stores/spots';
import { useTripStore } from '../stores/trip';
import { usePlaceSearch, type PlaceSearchResult } from '../composables/usePlaceSearch';
import { classifyLocationInput } from '../utils/locationInputClassifier';
import { buildGoogleMapsLink, buildOsmLink } from '../utils/googleMaps';
import { spotCategoryMeta } from '../utils/spotCategory';
import { ACTION_ICONS } from '../utils/actionIcons';
import { FORM_FIELD_ICONS } from '../utils/formFieldIcons';
import FormField from './FormField.vue';
import Input from './primitives/Input.vue';
import IconButton from './primitives/IconButton.vue';
import Badge from './primitives/Badge.vue';
import Checkbox from './primitives/Checkbox.vue';
import LoadingSpinner from './primitives/LoadingSpinner.vue';
import CategoryChip from './CategoryChip.vue';
import AppIcon from './AppIcon.vue';

const ScheduleLocationMiniMap = defineAsyncComponent(() => import('./ScheduleLocationMiniMap.vue'));

const MIN_PLACE_QUERY_LENGTH = 2;
const DEFAULT_MAX_DROPDOWN_HEIGHT = 280;
const MIN_DROPDOWN_HEIGHT = 100;
const MIN_SPACE_BELOW_FOR_DROPDOWN = 220;
const DROPDOWN_OFFSET_PX = 4;
const VIEWPORT_PADDING_PX = 8;
const VIEWPORT_FALLBACK_WIDTH = 1024;
const VIEWPORT_FALLBACK_HEIGHT = 768;
const BLUR_CLOSE_DELAY_MS = 180;
const LOAD_MORE_SCROLL_THRESHOLD_PX = 36;
const REVERSE_GEOCODE_TIMEOUT_MS = 4000;

const linkKey = defineModel<string>('linkKey', { default: '' });
const location = defineModel<string>('location', { default: '' });
const mapsLink = defineModel<string>('mapsLink', { default: '' });
const lat = defineModel<number | null>('lat', { default: null });
const lng = defineModel<number | null>('lng', { default: null });
const saveAsSpot = defineModel<boolean>('saveAsSpot', { default: false });

const props = withDefaults(
  defineProps<{
    modified?: boolean;
    teleport?: boolean;
  }>(),
  {
    modified: false,
    teleport: true,
  }
);

const emit = defineEmits<{
  (e: 'place-selected', place: SchedulePlaceMeta): void;
  (e: 'place-meta', meta: SchedulePlaceMeta): void;
}>();

const spotsStore = useSpotsStore();
const tripStore = useTripStore();

const generatedId = useId();
const listboxId = `schedule-location-listbox-${generatedId}`;
const saveAsSpotId = `schedule-save-as-spot-${generatedId}`;

const searchWrapRef = ref<HTMLElement | null>(null);
const searchInputRef = ref<InstanceType<typeof Input> | null>(null);
const dropdownRef = ref<HTMLElement | null>(null);

const isInputFocused = ref(false);
const isDropdownOpen = ref(false);
const isEditingSearch = ref(false);
const isMiniMapOpen = ref(false);
const isReverseGeocoding = ref(false);
const activeIndex = ref(-1);
const flipUp = ref(false);
const maxMenuHeight = ref<number | undefined>(undefined);
const menuCoords = ref<{ top?: string; bottom?: string; left?: string; width?: string }>({});

let blurTimer: ReturnType<typeof setTimeout> | null = null;
let reverseAbortController: AbortController | null = null;

function parseSpotId(key: string): number | null {
  if (!key.startsWith('spot:')) {
    return null;
  }

  const parsed = Number(key.slice('spot:'.length));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

const linkedSpot = computed<Spot | null>(() => {
  const spotId = parseSpotId(linkKey.value);

  if (spotId == null) {
    return null;
  }

  return spotsStore.spots.find((spot) => spot.id === spotId) ?? null;
});

const hasCoords = computed(() => lat.value != null && lng.value != null);

const currentCoords = computed<{ lat: number; lng: number } | null>(() => {
  if (lat.value != null && lng.value != null) {
    return { lat: lat.value, lng: lng.value };
  }

  return null;
});

const hasCustomLocation = computed(() =>
  Boolean(location.value.trim() || mapsLink.value.trim() || hasCoords.value)
);

const hasSelection = computed(() => Boolean(linkKey.value) || hasCustomLocation.value);

const showSearchField = computed(() => !hasSelection.value || isEditingSearch.value);

const canSaveAsSpot = computed(
  () => !linkKey.value && (hasCoords.value || Boolean(mapsLink.value.trim()))
);

const proximityBias = computed<{ lat: number; lng: number } | null>(() => {
  const trip = tripStore.currentTrip;

  if (trip?.lat != null && trip?.lng != null) {
    return { lat: trip.lat, lng: trip.lng };
  }

  const firstSpotWithCoords = spotsStore.spots.find((spot) => spot.lat != null && spot.lng != null);

  if (firstSpotWithCoords?.lat != null && firstSpotWithCoords?.lng != null) {
    return { lat: firstSpotWithCoords.lat, lng: firstSpotWithCoords.lng };
  }

  return null;
});

function abortReverseGeocode() {
  if (reverseAbortController) {
    reverseAbortController.abort();
    reverseAbortController = null;
  }

  isReverseGeocoding.value = false;
}

function formatReversePlaceLabel(name: string | undefined, address: string | undefined): string {
  const cleanName = name?.trim() ?? '';
  const cleanAddr = address?.trim() ?? '';

  if (cleanName && cleanAddr) {
    if (cleanAddr.toLowerCase().startsWith(cleanName.toLowerCase())) {
      return cleanAddr;
    }

    return `${cleanName}, ${cleanAddr}`;
  }

  return cleanName || cleanAddr;
}

async function reverseGeocodeCoords(targetLat: number, targetLng: number) {
  abortReverseGeocode();
  const controller = new AbortController();
  reverseAbortController = controller;
  isReverseGeocoding.value = true;

  const timeoutId = window.setTimeout(() => controller.abort(), REVERSE_GEOCODE_TIMEOUT_MS);

  try {
    const res = await fetch(`/api/places/reverse?lat=${targetLat}&lng=${targetLng}`, {
      signal: controller.signal,
    });

    if (!res.ok) {
      return;
    }

    const data = (await res.json()) as {
      name?: string;
      formatted_address?: string;
      address?: string;
      category?: string;
    } | null;

    if (!data || controller.signal.aborted) {
      return;
    }

    const address = data.formatted_address || data.address || '';
    const label = formatReversePlaceLabel(data.name, address);

    if (label) {
      location.value = label;
    }

    emit('place-meta', {
      name: data.name?.trim() || label,
      address: address || label,
      category: data.category,
    });
  } catch {
    // Abbruch oder Netzwerkfehler: Ortsbezeichnung bleibt manuell editierbar.
  } finally {
    window.clearTimeout(timeoutId);

    if (reverseAbortController === controller) {
      reverseAbortController = null;
      isReverseGeocoding.value = false;
    }
  }
}

function closeDropdown() {
  isDropdownOpen.value = false;
  activeIndex.value = -1;
}

const search = usePlaceSearch({
  proximityBias,
  onSelectPlace: (place: PlaceSearchResult) => {
    selectOnlinePlace(place);
  },
  onMapsLinkResolved: (coords, url) => {
    if (classifyLocationInput(url).type !== 'maps_link') {
      return;
    }

    abortReverseGeocode();
    linkKey.value = '';
    mapsLink.value = url;
    lat.value = coords.lat;
    lng.value = coords.lng;
    isEditingSearch.value = false;
    closeDropdown();
    search.resetSearch();
    void reverseGeocodeCoords(coords.lat, coords.lng);
  },
  onMapsLinkInput: (url) => {
    const classification = classifyLocationInput(url);

    if (classification.type !== 'maps_link' || classification.coords) {
      return;
    }

    abortReverseGeocode();
    linkKey.value = '';
    mapsLink.value = classification.url;
    lat.value = null;
    lng.value = null;
    isEditingSearch.value = false;
    closeDropdown();
    search.resetSearch();
  },
});

const trimmedQuery = computed(() => search.inputText.value.trim());

const inputClassification = computed(() => classifyLocationInput(search.inputText.value));

const sortedSpots = computed(() =>
  [...spotsStore.spots].sort((spotA, spotB) =>
    spotA.title.localeCompare(spotB.title, 'de', { sensitivity: 'base' })
  )
);

const filteredSpots = computed(() => {
  const query = trimmedQuery.value.toLocaleLowerCase();

  if (!query) {
    return sortedSpots.value;
  }

  return sortedSpots.value.filter((spot) => {
    const titleMatch = spot.title.toLocaleLowerCase().includes(query);
    const addressMatch = spot.address?.toLocaleLowerCase().includes(query) ?? false;
    const categoryMatch = spot.category?.toLocaleLowerCase().includes(query) ?? false;
    return titleMatch || addressMatch || categoryMatch;
  });
});

const showPlacesGroup = computed(
  () =>
    inputClassification.value.type === 'query' &&
    trimmedQuery.value.length >= MIN_PLACE_QUERY_LENGTH
);

const showFreeTextOption = computed(
  () => inputClassification.value.type === 'query' && trimmedQuery.value.length >= 1
);

const hasDropdownContent = computed(
  () => filteredSpots.value.length > 0 || showPlacesGroup.value || showFreeTextOption.value
);

type SelectableOption =
  | { kind: 'spot'; id: string; spot: Spot }
  | { kind: 'place'; id: string; place: PlaceSearchResult }
  | { kind: 'freetext'; id: string; text: string };

const selectableOptions = computed<SelectableOption[]>(() => {
  const list: SelectableOption[] = [];

  for (const spot of filteredSpots.value) {
    list.push({ kind: 'spot', id: `${listboxId}-spot-${spot.id}`, spot });
  }

  if (showPlacesGroup.value) {
    search.results.value.forEach((place, idx) => {
      list.push({ kind: 'place', id: `${listboxId}-place-${place.id ?? idx}`, place });
    });
  }

  if (showFreeTextOption.value) {
    list.push({ kind: 'freetext', id: `${listboxId}-freetext`, text: trimmedQuery.value });
  }

  return list;
});

const activeOptionId = computed(() => {
  if (!isDropdownOpen.value || activeIndex.value < 0) {
    return undefined;
  }

  return selectableOptions.value[activeIndex.value]?.id;
});

function optionIndexForSpot(spotId: number): number {
  return selectableOptions.value.findIndex((opt) => opt.kind === 'spot' && opt.spot.id === spotId);
}

function optionIndexForPlace(indexInResults: number): number {
  const offset = filteredSpots.value.length;
  return offset + indexInResults;
}

const freeTextOptionIndex = computed(() =>
  selectableOptions.value.findIndex((opt) => opt.kind === 'freetext')
);

const locationStatus = computed(() => {
  if (isReverseGeocoding.value) {
    return { kind: 'loading' as const, text: 'Adresse wird ermittelt…' };
  }

  if (hasCoords.value) {
    return { kind: 'coords' as const, text: 'Pin gesetzt', icon: FORM_FIELD_ICONS.pinSet };
  }

  const trimmedLink = mapsLink.value.trim();

  if (trimmedLink) {
    const classified = classifyLocationInput(trimmedLink);

    if (classified.type === 'maps_link' && classified.isShortlink) {
      return {
        kind: 'shortlink' as const,
        text: 'Maps-Kurzlink wird beim Speichern aufgelöst',
        icon: FORM_FIELD_ICONS.maps,
      };
    }

    return {
      kind: 'link' as const,
      text: 'Maps-Link hinterlegt',
      icon: FORM_FIELD_ICONS.maps,
    };
  }

  return { kind: 'text' as const, text: 'Reiner Text-Ort', icon: FORM_FIELD_ICONS.location };
});

function selectSpot(spot: Spot) {
  abortReverseGeocode();
  linkKey.value = `spot:${spot.id}`;
  location.value = '';
  mapsLink.value = '';
  lat.value = null;
  lng.value = null;
  saveAsSpot.value = false;
  isEditingSearch.value = false;
  isMiniMapOpen.value = false;
  closeDropdown();
  search.resetSearch();
}

function selectOnlinePlace(place: PlaceSearchResult) {
  abortReverseGeocode();
  const address = place.formatted_address || place.address || '';
  const displayLabel = formatReversePlaceLabel(place.name, address);

  linkKey.value = '';
  location.value = displayLabel || place.name;
  mapsLink.value = buildGoogleMapsLink(place.lat, place.lng);
  lat.value = place.lat;
  lng.value = place.lng;
  isEditingSearch.value = false;
  closeDropdown();
  search.resetSearch();

  emit('place-selected', {
    name: place.name,
    address: address || place.name,
    category: place.category,
  });
}

function acceptFreeText(text: string) {
  const clean = text.trim();

  if (!clean) {
    return;
  }

  abortReverseGeocode();
  linkKey.value = '';
  location.value = clean;
  mapsLink.value = '';
  lat.value = null;
  lng.value = null;
  saveAsSpot.value = false;
  isEditingSearch.value = false;
  closeDropdown();
  search.resetSearch();
}

function startEditSearch() {
  isEditingSearch.value = true;
  isMiniMapOpen.value = false;
  search.resetSearch();
  nextTick(() => {
    searchInputRef.value?.focus();
    openDropdownIfContent();
  });
}

function cancelEditSearch() {
  isEditingSearch.value = false;
  closeDropdown();
  search.resetSearch();
}

function clearLocation() {
  abortReverseGeocode();
  linkKey.value = '';
  location.value = '';
  mapsLink.value = '';
  lat.value = null;
  lng.value = null;
  saveAsSpot.value = false;
  isEditingSearch.value = false;
  isMiniMapOpen.value = false;
  closeDropdown();
  search.resetSearch();
}

function toggleMiniMap() {
  isMiniMapOpen.value = !isMiniMapOpen.value;
  closeDropdown();
}

function onManualPinSet(coords: { lat: number; lng: number }) {
  linkKey.value = '';
  lat.value = coords.lat;
  lng.value = coords.lng;
  mapsLink.value = buildOsmLink(coords.lat, coords.lng);
  isEditingSearch.value = false;
  closeDropdown();
  search.resetSearch();
  void reverseGeocodeCoords(coords.lat, coords.lng);
}

function openDropdownIfContent() {
  if (hasDropdownContent.value) {
    isDropdownOpen.value = true;
  } else {
    isDropdownOpen.value = false;
  }
}

function handleSearchInput(val: string) {
  search.handleInput(val);
  activeIndex.value = -1;
  openDropdownIfContent();
}

function handleSearchFocus() {
  if (blurTimer) {
    clearTimeout(blurTimer);
    blurTimer = null;
  }

  isInputFocused.value = true;
  openDropdownIfContent();
}

function handleSearchBlur() {
  isInputFocused.value = false;

  if (blurTimer) {
    clearTimeout(blurTimer);
  }

  blurTimer = window.setTimeout(() => {
    blurTimer = null;
    const activeEl = document.activeElement;

    if (
      activeEl &&
      (searchWrapRef.value?.contains(activeEl) || dropdownRef.value?.contains(activeEl))
    ) {
      return;
    }

    closeDropdown();

    if (inputClassification.value.type === 'query' && trimmedQuery.value.length >= 1) {
      acceptFreeText(trimmedQuery.value);
      return;
    }

    if (isEditingSearch.value && !trimmedQuery.value) {
      isEditingSearch.value = false;
    }
  }, BLUR_CLOSE_DELAY_MS);
}

function scrollActiveOptionIntoView() {
  nextTick(() => {
    if (!dropdownRef.value || activeIndex.value < 0) {
      return;
    }

    const activeEl = dropdownRef.value.querySelector<HTMLElement>('.is-active');
    activeEl?.scrollIntoView({ block: 'nearest' });
  });
}

function selectOption(opt: SelectableOption) {
  if (opt.kind === 'spot') {
    selectSpot(opt.spot);
  } else if (opt.kind === 'place') {
    selectOnlinePlace(opt.place);
  } else {
    acceptFreeText(opt.text);
  }
}

function handleSearchKeydown(event: KeyboardEvent) {
  const optionsCount = selectableOptions.value.length;

  if (event.key === 'ArrowDown') {
    event.preventDefault();

    if (!isDropdownOpen.value) {
      openDropdownIfContent();
      activeIndex.value = optionsCount > 0 ? 0 : -1;
    } else if (optionsCount > 0) {
      activeIndex.value = (activeIndex.value + 1) % optionsCount;
    }

    scrollActiveOptionIntoView();
    return;
  }

  if (event.key === 'ArrowUp') {
    if (!isDropdownOpen.value) {
      return;
    }

    event.preventDefault();

    if (optionsCount > 0) {
      activeIndex.value = activeIndex.value <= 0 ? optionsCount - 1 : activeIndex.value - 1;
    }

    scrollActiveOptionIntoView();
    return;
  }

  if (event.key === 'Enter') {
    if (isDropdownOpen.value && activeIndex.value >= 0 && activeIndex.value < optionsCount) {
      event.preventDefault();
      selectOption(selectableOptions.value[activeIndex.value]);
      return;
    }

    if (inputClassification.value.type === 'query' && trimmedQuery.value) {
      event.preventDefault();
      acceptFreeText(trimmedQuery.value);
    }

    return;
  }

  if (event.key === 'Escape') {
    if (isDropdownOpen.value || isEditingSearch.value) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();

      if (isEditingSearch.value) {
        cancelEditSearch();
      } else {
        closeDropdown();
      }
    }
  }
}

function onDropdownScroll(event: Event) {
  const el = event.target as HTMLElement | null;

  if (!el) {
    return;
  }

  const nearBottom =
    el.scrollHeight - el.scrollTop - el.clientHeight < LOAD_MORE_SCROLL_THRESHOLD_PX;

  if (!nearBottom) {
    return;
  }

  if (search.hasMore.value && !search.isLoadingMore.value && !search.isSearching.value) {
    void search.loadMore();
  }
}

function updatePlacement() {
  if (!searchWrapRef.value) {
    return;
  }

  const rect = searchWrapRef.value.getBoundingClientRect();
  const viewportHeight =
    typeof window !== 'undefined'
      ? window.innerHeight || document.documentElement.clientHeight
      : VIEWPORT_FALLBACK_HEIGHT;
  const viewportWidth =
    typeof window !== 'undefined'
      ? window.innerWidth || document.documentElement.clientWidth
      : VIEWPORT_FALLBACK_WIDTH;

  if (rect.bottom < 0 || rect.top > viewportHeight) {
    closeDropdown();
    return;
  }

  const spaceBelow = viewportHeight - rect.bottom - DROPDOWN_OFFSET_PX - VIEWPORT_PADDING_PX;
  const spaceAbove = rect.top - DROPDOWN_OFFSET_PX - VIEWPORT_PADDING_PX;
  const shouldFlip = spaceBelow < MIN_SPACE_BELOW_FOR_DROPDOWN && spaceAbove > spaceBelow;
  flipUp.value = shouldFlip;

  const availableHeight = shouldFlip ? spaceAbove : spaceBelow;
  maxMenuHeight.value = Math.min(
    DEFAULT_MAX_DROPDOWN_HEIGHT,
    Math.max(MIN_DROPDOWN_HEIGHT, Math.floor(availableHeight))
  );

  const left = Math.max(
    VIEWPORT_PADDING_PX,
    Math.min(rect.left, viewportWidth - rect.width - VIEWPORT_PADDING_PX)
  );
  const width = Math.min(rect.width, viewportWidth - 2 * VIEWPORT_PADDING_PX);

  if (shouldFlip) {
    menuCoords.value = {
      bottom: `${Math.round(viewportHeight - rect.top + DROPDOWN_OFFSET_PX)}px`,
      top: undefined,
      left: `${Math.round(left)}px`,
      width: `${Math.round(width)}px`,
    };
  } else {
    menuCoords.value = {
      top: `${Math.round(rect.bottom + DROPDOWN_OFFSET_PX)}px`,
      bottom: undefined,
      left: `${Math.round(left)}px`,
      width: `${Math.round(width)}px`,
    };
  }
}

const dropdownStyle = computed(() => {
  if (!props.teleport) {
    return maxMenuHeight.value ? { maxHeight: `${maxMenuHeight.value}px` } : {};
  }

  return {
    position: 'fixed' as const,
    top: menuCoords.value.top,
    bottom: menuCoords.value.bottom,
    left: menuCoords.value.left,
    width: menuCoords.value.width,
    maxHeight: maxMenuHeight.value ? `${maxMenuHeight.value}px` : undefined,
    zIndex: 'var(--z-popover, 1100)',
  };
});

function onDocumentMousedown(event: MouseEvent) {
  const target = event.target as Node | null;

  if (!target) {
    return;
  }

  if (searchWrapRef.value?.contains(target) || dropdownRef.value?.contains(target)) {
    return;
  }

  closeDropdown();
}

function onWindowEscape(event: KeyboardEvent) {
  if (event.key !== 'Escape') {
    return;
  }

  if (!isDropdownOpen.value && !isEditingSearch.value) {
    return;
  }

  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();

  if (isEditingSearch.value) {
    cancelEditSearch();
  } else {
    closeDropdown();
  }
}

watch(isDropdownOpen, (open) => {
  if (open) {
    updatePlacement();
    nextTick(() => updatePlacement());

    if (typeof window !== 'undefined') {
      window.addEventListener('resize', updatePlacement, { passive: true });
      window.addEventListener('scroll', updatePlacement, { passive: true, capture: true });
      document.addEventListener('mousedown', onDocumentMousedown, true);
    }
  } else if (typeof window !== 'undefined') {
    window.removeEventListener('resize', updatePlacement);
    window.removeEventListener('scroll', updatePlacement, { capture: true });
    document.removeEventListener('mousedown', onDocumentMousedown, true);
  }
});

watch(
  () => isDropdownOpen.value || isEditingSearch.value,
  (active) => {
    if (typeof window === 'undefined') {
      return;
    }

    if (active) {
      window.addEventListener('keydown', onWindowEscape, true);
    } else {
      window.removeEventListener('keydown', onWindowEscape, true);
    }
  }
);

watch([hasDropdownContent, isInputFocused], ([hasContent, focused]) => {
  if (focused && hasContent && showSearchField.value) {
    isDropdownOpen.value = true;
  } else if (!hasContent) {
    closeDropdown();
  }
});

onBeforeUnmount(() => {
  abortReverseGeocode();

  if (blurTimer) {
    clearTimeout(blurTimer);
  }

  if (typeof window !== 'undefined') {
    window.removeEventListener('resize', updatePlacement);
    window.removeEventListener('scroll', updatePlacement, { capture: true });
    window.removeEventListener('keydown', onWindowEscape, true);
    document.removeEventListener('mousedown', onDocumentMousedown, true);
  }
});
</script>

<template>
  <FormField
    icon="location"
    label="Ort"
    :modified="modified"
    v-slot="{ id, modified: fieldModified }"
  >
    <div class="schedule-location-field">
      <!-- 1. Kombiniertes Suchfeld (Omni-Suche) + Karten-Button -->
      <div v-if="showSearchField" class="schedule-location-search-row">
        <div
          ref="searchWrapRef"
          class="schedule-location-input-wrap"
          :class="{ 'is-focused': isInputFocused }"
        >
          <AppIcon
            :icon="ACTION_ICONS.search"
            :size="15"
            group="actions"
            class="schedule-location-search-icon"
            aria-hidden="true"
          />
          <Input
            :id="id"
            ref="searchInputRef"
            :model-value="search.inputText.value"
            type="search"
            shape="pill"
            placeholder="Spot wählen, Ort suchen oder Maps-Link einfügen…"
            aria-label="Ort"
            role="combobox"
            :aria-expanded="isDropdownOpen"
            :aria-controls="listboxId"
            :aria-activedescendant="activeOptionId"
            autocomplete="off"
            :modified="fieldModified"
            class="schedule-location-input"
            @update:model-value="handleSearchInput"
            @focus="handleSearchFocus"
            @blur="handleSearchBlur"
            @keydown="handleSearchKeydown"
          />
          <div class="schedule-location-input-trailing">
            <LoadingSpinner
              v-if="search.isSearching.value"
              size="sm"
              decorative
              class="schedule-location-spinner"
            />
            <IconButton
              v-if="isEditingSearch"
              :icon="ACTION_ICONS.close"
              size="xs"
              variant="ghost"
              title="Änderung abbrechen"
              aria-label="Änderung abbrechen"
              @mousedown.prevent
              @click="cancelEditSearch"
            />
          </div>
        </div>

        <IconButton
          :icon="ACTION_ICONS.mapPinPlus"
          variant="secondary"
          size="md"
          :active="isMiniMapOpen"
          title="Pin auf Karte setzen"
          aria-label="Pin auf Karte setzen"
          @click="toggleMiniMap"
        />

        <Teleport to="body" :disabled="!teleport">
          <ul
            v-if="isDropdownOpen && hasDropdownContent"
            :id="listboxId"
            ref="dropdownRef"
            role="listbox"
            aria-label="Ortsvorschläge"
            class="schedule-location-dropdown"
            :class="{ 'is-flipped': flipUp }"
            :style="dropdownStyle"
            @scroll="onDropdownScroll"
          >
            <!-- Gruppe 1: Deine Spots -->
            <template v-if="filteredSpots.length > 0">
              <li class="schedule-dropdown-group-label" role="presentation">Deine Spots</li>
              <li
                v-for="spot in filteredSpots"
                :id="`${listboxId}-spot-${spot.id}`"
                :key="`spot-${spot.id}`"
                role="option"
                tabindex="-1"
                class="schedule-dropdown-option"
                :class="{ 'is-active': optionIndexForSpot(spot.id) === activeIndex }"
                :aria-selected="optionIndexForSpot(spot.id) === activeIndex"
                @mousedown.prevent="selectSpot(spot)"
                @click="selectSpot(spot)"
              >
                <AppIcon
                  :icon="spotCategoryMeta(spot.category).tabler"
                  :size="16"
                  group="categories"
                  class="option-icon"
                  :style="{ color: spotCategoryMeta(spot.category).color }"
                />
                <div class="option-content">
                  <div class="option-title-row">
                    <span class="option-title">{{ spot.title }}</span>
                    <CategoryChip v-if="spot.category" :category="spot.category" type="spot" />
                  </div>
                  <span v-if="spot.address" class="option-subtitle">{{ spot.address }}</span>
                </div>
              </li>
            </template>

            <!-- Gruppe 2: Online-Orte suchen -->
            <template v-if="showPlacesGroup">
              <li class="schedule-dropdown-group-label" role="presentation">Orte suchen</li>
              <li
                v-if="search.isSearching.value && search.results.value.length === 0"
                class="schedule-dropdown-status"
                role="status"
              >
                <LoadingSpinner size="sm" decorative />
                <span>Orte werden gesucht…</span>
              </li>
              <li
                v-else-if="!search.isSearching.value && search.results.value.length === 0"
                class="schedule-dropdown-status"
                role="status"
              >
                <span>Keine Online-Treffer gefunden</span>
              </li>
              <li
                v-for="(place, idx) in search.results.value"
                :id="`${listboxId}-place-${place.id ?? idx}`"
                :key="place.id || `${place.lat}-${place.lng}-${idx}`"
                role="option"
                tabindex="-1"
                class="schedule-dropdown-option"
                :class="{ 'is-active': optionIndexForPlace(idx) === activeIndex }"
                :aria-selected="optionIndexForPlace(idx) === activeIndex"
                @mousedown.prevent="selectOnlinePlace(place)"
                @click="selectOnlinePlace(place)"
              >
                <AppIcon
                  :icon="FORM_FIELD_ICONS.location"
                  :size="16"
                  group="formFields"
                  class="option-icon"
                />
                <div class="option-content">
                  <div class="option-title-row">
                    <span class="option-title">{{ place.name }}</span>
                    <CategoryChip v-if="place.category" :category="place.category" type="spot" />
                  </div>
                  <span class="option-subtitle">{{
                    place.formatted_address || place.address
                  }}</span>
                </div>
              </li>
              <li
                v-if="
                  search.results.value.length > 0 &&
                  (search.hasMore.value || search.isLoadingMore.value)
                "
                role="button"
                tabindex="0"
                class="schedule-dropdown-load-more"
                @mousedown.prevent="search.loadMore()"
                @click="search.loadMore()"
              >
                <LoadingSpinner v-if="search.isLoadingMore.value" size="sm" decorative />
                <AppIcon v-else :icon="ACTION_ICONS.search" :size="14" group="actions" />
                <span>{{
                  search.isLoadingMore.value
                    ? 'Weitere Orte werden geladen…'
                    : 'Weitere Orte suchen…'
                }}</span>
              </li>
            </template>

            <!-- Gruppe 3: Freitext-Fallback -->
            <li
              v-if="showFreeTextOption"
              :id="`${listboxId}-freetext`"
              role="option"
              tabindex="-1"
              class="schedule-dropdown-option schedule-dropdown-option--freetext"
              :class="{ 'is-active': freeTextOptionIndex === activeIndex }"
              :aria-selected="freeTextOptionIndex === activeIndex"
              @mousedown.prevent="acceptFreeText(trimmedQuery)"
              @click="acceptFreeText(trimmedQuery)"
            >
              <AppIcon :icon="ACTION_ICONS.write" :size="16" group="actions" class="option-icon" />
              <span class="option-freetext-label"
                >„{{ trimmedQuery }}“ als freien Ort übernehmen</span
              >
            </li>
          </ul>
        </Teleport>
      </div>

      <!-- 2. Kompakte Orts-Karte nach Auswahl -->
      <div v-else class="schedule-location-card" :class="{ 'is-modified': fieldModified }">
        <!-- 2a. Verknüpfter Spot -->
        <template v-if="linkKey">
          <div class="location-card-main">
            <img
              v-if="linkedSpot?.image_url"
              :src="linkedSpot.image_url"
              :alt="linkedSpot.title"
              class="location-card-thumb"
            />
            <div
              v-else
              class="location-card-icon-box"
              :style="
                linkedSpot?.category
                  ? { '--card-accent': spotCategoryMeta(linkedSpot.category).color }
                  : undefined
              "
            >
              <AppIcon
                :icon="spotCategoryMeta(linkedSpot?.category).tabler"
                :size="18"
                group="categories"
              />
            </div>

            <div class="location-card-info">
              <div class="location-card-title-row">
                <span class="location-card-title">{{
                  linkedSpot?.title || 'Verknüpfter Spot'
                }}</span>
                <Badge variant="primary" size="sm">Spot</Badge>
              </div>
              <span v-if="linkedSpot?.address" class="location-card-subtitle">{{
                linkedSpot.address
              }}</span>
            </div>

            <div class="location-card-actions">
              <IconButton
                :icon="ACTION_ICONS.edit"
                size="sm"
                variant="ghost"
                title="Ort ändern"
                aria-label="Ort ändern"
                @click="startEditSearch"
              />
              <IconButton
                :icon="ACTION_ICONS.close"
                size="sm"
                variant="ghost"
                title="Ort entfernen"
                aria-label="Ort entfernen"
                @click="clearLocation"
              />
            </div>
          </div>
        </template>

        <!-- 2b. Eigener Termin-Ort (Suche / Maps-Link / Pin / Freitext) -->
        <template v-else>
          <div class="location-card-main">
            <div class="location-card-icon-box location-card-icon-box--pin">
              <AppIcon
                :icon="hasCoords ? FORM_FIELD_ICONS.pinSet : FORM_FIELD_ICONS.location"
                :size="18"
                group="formFields"
              />
            </div>

            <div class="location-card-info">
              <Input
                :id="id"
                v-model="location"
                size="sm"
                placeholder="Ortsbezeichnung eingeben…"
                aria-label="Ortsbezeichnung"
                class="location-card-input"
              />
              <div class="location-card-status">
                <LoadingSpinner v-if="locationStatus.kind === 'loading'" size="sm" decorative />
                <AppIcon v-else :icon="locationStatus.icon" :size="13" group="formFields" />
                <span>{{ locationStatus.text }}</span>
              </div>
            </div>

            <div class="location-card-actions">
              <IconButton
                :icon="ACTION_ICONS.openStreetMap"
                size="sm"
                variant="ghost"
                :active="isMiniMapOpen"
                title="Auf Karte anpassen"
                aria-label="Auf Karte anpassen"
                @click="toggleMiniMap"
              />
              <IconButton
                :icon="ACTION_ICONS.edit"
                size="sm"
                variant="ghost"
                title="Ort ändern"
                aria-label="Ort ändern"
                @click="startEditSearch"
              />
              <IconButton
                :icon="ACTION_ICONS.close"
                size="sm"
                variant="ghost"
                title="Ort entfernen"
                aria-label="Ort entfernen"
                @click="clearLocation"
              />
            </div>
          </div>

          <label :for="saveAsSpotId" v-if="canSaveAsSpot" class="save-as-spot-row">
            <Checkbox :id="saveAsSpotId" v-model="saveAsSpot" size="sm" />
            <span>Auch als Spot auf der Karte speichern</span>
          </label>
        </template>
      </div>

      <!-- 3. Ausklappbare Mini-Karte zum Setzen/Verschieben des Pins -->
      <ScheduleLocationMiniMap
        v-if="isMiniMapOpen"
        :model-value="currentCoords"
        :proximity-bias="proximityBias"
        @select-coords="onManualPinSet"
        @close="isMiniMapOpen = false"
      />
    </div>
  </FormField>
</template>

<style scoped lang="scss">
.schedule-location-field {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  width: 100%;
  min-width: 0;
  position: relative;
}

.schedule-location-search-row {
  display: flex;
  align-items: center;
  gap: var(--space-1-5);
  width: 100%;
  min-width: 0;
  position: relative;
}

.schedule-location-input-wrap {
  position: relative;
  flex: 1;
  min-width: 0;
}

.schedule-location-search-icon {
  position: absolute;
  left: 14px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--color-text-muted);
  pointer-events: none;
  z-index: 2;
  transition: color var(--transition-fast);

  .schedule-location-input-wrap.is-focused & {
    color: var(--color-primary);
  }
}

.schedule-location-input-wrap :deep(.schedule-location-input) {
  width: 100%;
  padding-left: 38px;
  padding-right: 40px;
}

.schedule-location-input-trailing {
  position: absolute;
  right: 8px;
  top: 50%;
  transform: translateY(-50%);
  display: flex;
  align-items: center;
  gap: var(--space-1);
  z-index: 2;
}

.schedule-location-spinner {
  pointer-events: none;
}

.schedule-location-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-sm);
  background: var(--color-surface-elevated, var(--color-surface));
  border: 1px solid var(--color-border-divider);
  border-radius: var(--radius-md-squircle);
  corner-shape: squircle;
  min-width: 0;
  transition:
    border-color var(--transition-fast),
    box-shadow var(--transition-fast);

  &.is-modified {
    @include control-modified-outline(true);
  }
}

.location-card-main {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.location-card-thumb {
  width: 40px;
  height: 40px;
  border-radius: var(--radius-xs-squircle, var(--radius-xs));
  object-fit: cover;
  flex-shrink: 0;
  border: 1px solid var(--color-border-divider);
}

.location-card-icon-box {
  --card-accent: var(--color-primary);

  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border-radius: var(--radius-xs-squircle, var(--radius-xs));
  background: color-mix(in srgb, var(--card-accent) 12%, var(--color-surface));
  color: var(--card-accent);
  flex-shrink: 0;
}

.location-card-info {
  display: flex;
  flex-direction: column;
  gap: var(--space-2xs);
  flex: 1;
  min-width: 0;
}

.location-card-title-row {
  display: flex;
  align-items: center;
  gap: var(--space-1-5);
  min-width: 0;
}

.location-card-title {
  font-weight: 600;
  font-size: var(--font-size-sm);
  color: var(--color-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.location-card-subtitle {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.location-card-input {
  width: 100%;
}

.location-card-status {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  line-height: var(--line-height-tight);
}

.location-card-actions {
  display: flex;
  align-items: center;
  gap: var(--space-2xs);
  flex-shrink: 0;
}

.save-as-spot-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding-top: var(--space-1-5);
  border-top: 1px dashed var(--color-border-divider);
  font-size: var(--font-size-xs);
  font-weight: 500;
  color: var(--color-text-muted);
  cursor: pointer;
  user-select: none;
}

@include media-down('mobile') {
  .location-card-main {
    flex-wrap: wrap;
    align-items: flex-start;
  }

  .location-card-info {
    flex: 1 1 calc(100% - 56px);
  }

  .location-card-actions {
    width: 100%;
    justify-content: flex-end;
  }
}

.schedule-location-dropdown {
  background: color-mix(in srgb, var(--color-surface) 94%, transparent);
  backdrop-filter: blur(max(12px, var(--glass-blur, 6px))) saturate(180%);
  border: 1px solid var(--color-surface-glass-border, var(--color-border));
  border-radius: var(--radius-md-squircle);
  corner-shape: squircle;
  box-shadow: var(--shadow-floating-island);
  list-style: none;
  padding: var(--space-1) 0;
  margin: 0;
  max-height: 280px;
  overflow-y: auto;
  z-index: var(--z-popover, 1100);
}

.schedule-dropdown-group-label {
  padding: var(--space-1-5) var(--space-md) var(--space-2xs);
  font-size: var(--font-size-xs);
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  color: var(--color-text-muted);
  user-select: none;
}

.schedule-dropdown-option {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-md);
  cursor: pointer;
  transition: background var(--transition-fast);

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

.schedule-dropdown-option--freetext {
  align-items: center;
  border-top: 1px dashed var(--color-border-divider);
  margin-top: var(--space-2xs);
  color: var(--color-primary);
  font-weight: 500;
  font-size: var(--font-size-sm);
}

.option-icon {
  margin-top: var(--space-2xs);
  color: var(--color-text-muted);
  flex-shrink: 0;

  .schedule-dropdown-option--freetext & {
    margin-top: 0;
    color: var(--color-primary);
  }
}

.option-content {
  display: flex;
  flex-direction: column;
  gap: var(--space-2xs);
  min-width: 0;
  flex: 1;
}

.option-title-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.option-title {
  font-weight: 600;
  font-size: var(--font-size-sm);
  color: var(--color-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.option-subtitle {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.option-freetext-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.schedule-dropdown-status {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-md);
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
}

.schedule-dropdown-load-more {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-md);
  border-top: 1px dashed var(--color-border-divider);
  color: var(--color-primary);
  font-size: var(--font-size-xs);
  font-weight: 500;
  cursor: pointer;

  @include can-hover {
    &:hover {
      background: var(--color-hover);
    }
  }
}
</style>
