<script setup lang="ts">
import { ref, computed } from 'vue';
import AppIcon from './AppIcon.vue';
import FilterDropdownMenu, { type FilterDropdownSection } from './FilterDropdownMenu.vue';
import IconButton from './primitives/IconButton.vue';
import Input from './primitives/Input.vue';
import SegmentedToggle from './SegmentedToggle.vue';
import { ACTION_ICONS } from '../utils/actionIcons';
import { FORM_FIELD_ICONS } from '../utils/formFieldIcons';
import { MAP_TOOL_ICONS } from '../utils/mapToolIcons';
import { SECTION_ICON_DEFS } from '../utils/sectionIcons';
import { spotCategoryMeta } from '../utils/spotCategory';
import { TOUR_ROLE_META, TOUR_ROLE_OPTIONS, type TourRoleFilterOption } from '../utils/travelRole';
import {
  getExcludedCount,
  isMultiOptionChecked,
  toggleAllMultiOptions,
  toggleMultiOption,
} from '../utils/multiSelectFilter';
import type { SpotGroupBy, SpotSortMode, SpotStatusFilter, SpotViewMode } from '../api/types';
import type { PlaceVeganFilter, PlaceWheelchairFilter } from '../composables/usePlaceSearch';
import {
  GUEST_VISIBILITY_FILTER_LABELS,
  type GuestVisibilityFilter,
} from '../utils/guestVisibility';
import { useAnimatedPlaceholder } from '../composables/useAnimatedPlaceholder';

export interface SortOption {
  value: SpotSortMode;
  label: string;
}

export type FilterSectionKey =
  'group' | 'sort' | 'spots' | 'status' | 'vegan' | 'wheelchair' | 'tours' | 'guestVisibility';

const IME_PROCESS_KEY_CODE = 229;

const STATUS_FILTER_OPTIONS: readonly SpotStatusFilter[] = ['planned', 'unplanned', 'done'];

const ALL_SORT_OPTIONS: readonly { value: SpotSortMode; label: string }[] = [
  { value: 'date', label: 'Nach Datum' },
  { value: 'alpha', label: 'Alphabetisch' },
  { value: 'likes', label: 'Nach Likes' },
  { value: 'distance', label: 'Nach Entfernung' },
];

const SORT_SHORT_LABELS: Record<SpotSortMode, string> = {
  date: 'Datum',
  alpha: 'A–Z',
  likes: 'Likes',
  distance: 'Distanz',
};

const GROUP_BY_SHORT_LABELS: Record<SpotGroupBy, string> = {
  none: 'Keine',
  category: 'Kategorie',
  status: 'Status',
};

const VEGAN_SHORT_LABELS: Record<PlaceVeganFilter, string> = {
  all: 'Alle',
  yes: 'Optionen',
  only: 'Rein vegan',
};

const WHEELCHAIR_SHORT_LABELS: Record<PlaceWheelchairFilter, string> = {
  all: 'Alle',
  limited: 'Teilweise',
  yes: 'Barrierefrei',
};

const VIEW_MODE_OPTIONS = [
  { value: 'cards', label: 'Karten', icon: ACTION_ICONS.viewCards },
  { value: 'list', label: 'Liste', icon: ACTION_ICONS.viewList },
];

const props = withDefaults(
  defineProps<{
    searchQuery?: string;
    searchPlaceholder?: string;
    placeholderPhrases?: string[];
    sortMode?: SpotSortMode;
    sortOptions?: readonly SpotSortMode[];
    spotViewMode?: SpotViewMode;
    spotGroupBy?: SpotGroupBy;
    showSpotDisplayOptions?: boolean;
    showPlaceAttributeFilters?: boolean;
    showCategoryFilter?: boolean;
    showGuestVisibilityFilter?: boolean;
    showMapSyncToggle?: boolean;
    mapSyncEnabled?: boolean;
    veganFilter?: PlaceVeganFilter;
    wheelchairFilter?: PlaceWheelchairFilter;
    guestVisibilityFilter?: GuestVisibilityFilter;
    categoryFilter?: string[];
    categoryOptions?: string[];
    statusFilter?: SpotStatusFilter[] | undefined;
    tourRoleFilter?: TourRoleFilterOption[];
  }>(),
  {
    searchQuery: '',
    searchPlaceholder: 'Spots oder Touren suchen...',
    placeholderPhrases: () => [],
    sortMode: 'date',
    sortOptions: () => ['date', 'alpha', 'likes', 'distance'],
    spotViewMode: 'list',
    spotGroupBy: 'none',
    showSpotDisplayOptions: false,
    showPlaceAttributeFilters: false,
    showCategoryFilter: true,
    showGuestVisibilityFilter: false,
    showMapSyncToggle: false,
    mapSyncEnabled: false,
    veganFilter: 'all',
    wheelchairFilter: 'all',
    guestVisibilityFilter: 'all',
    categoryFilter: () => [],
    categoryOptions: () => [],
    statusFilter: () => [],
    tourRoleFilter: () => [],
  }
);

const emit = defineEmits<{
  (e: 'update:searchQuery', value: string): void;
  (e: 'update:sortMode', value: SpotSortMode): void;
  (e: 'update:spotViewMode', value: SpotViewMode): void;
  (e: 'update:spotGroupBy', value: SpotGroupBy): void;
  (e: 'update:categoryFilter', value: string[]): void;
  (e: 'update:statusFilter', value: SpotStatusFilter[]): void;
  (e: 'update:tourRoleFilter', value: TourRoleFilterOption[]): void;
  (e: 'update:veganFilter', value: PlaceVeganFilter): void;
  (e: 'update:wheelchairFilter', value: PlaceWheelchairFilter): void;
  (e: 'update:guestVisibilityFilter', value: GuestVisibilityFilter): void;
  (e: 'update:mapSyncEnabled', value: boolean): void;
  (e: 'submit-search'): void;
}>();

const searchInputRef = ref<InstanceType<typeof Input> | null>(null);
const isSearchFocused = ref(false);

const placeholderPhrases = computed(() => props.placeholderPhrases || []);

const { placeholder: animatedPlaceholder } = useAnimatedPlaceholder(placeholderPhrases, {
  fallback: () => props.searchPlaceholder,
  disabled: () =>
    Boolean(props.searchQuery) || isSearchFocused.value || placeholderPhrases.value.length === 0,
});

const activePlaceholder = computed(() => {
  if (placeholderPhrases.value.length > 0 && !isSearchFocused.value && !props.searchQuery) {
    return animatedPlaceholder.value;
  }

  return props.searchPlaceholder;
});

function focusInput() {
  searchInputRef.value?.focus();
}

function blurInput() {
  searchInputRef.value?.el?.blur();
}

function onSearchKeydown(event: KeyboardEvent) {
  if (event.key !== 'Enter') {
    return;
  }

  if (event.isComposing || event.keyCode === IME_PROCESS_KEY_CODE) {
    return;
  }

  event.preventDefault();
  emit('submit-search');
}

defineExpose({ focusInput, blurInput });

function groupIconDef(category: string) {
  return spotCategoryMeta(category).tabler;
}

const isVeganActive = computed(() =>
  Boolean(props.showPlaceAttributeFilters && props.veganFilter !== 'all')
);

const isWheelchairActive = computed(() =>
  Boolean(props.showPlaceAttributeFilters && props.wheelchairFilter !== 'all')
);

const isGuestVisibilityActive = computed(() =>
  Boolean(props.showGuestVisibilityFilter && props.guestVisibilityFilter !== 'all')
);

const activeFilterCount = computed(() => {
  return (
    (props.showCategoryFilter ? getExcludedCount(props.categoryFilter, props.categoryOptions) : 0) +
    getExcludedCount(props.statusFilter, STATUS_FILTER_OPTIONS) +
    getExcludedCount(props.tourRoleFilter, TOUR_ROLE_OPTIONS) +
    (isVeganActive.value ? 1 : 0) +
    (isWheelchairActive.value ? 1 : 0) +
    (isGuestVisibilityActive.value ? 1 : 0)
  );
});

const effectiveSortMode = computed<SpotSortMode>(() => {
  if (props.sortOptions.includes(props.sortMode)) {
    return props.sortMode;
  }

  return props.sortOptions[0] ?? 'date';
});

const isSortActive = computed(() => effectiveSortMode.value !== 'date');

const activeSortShortLabel = computed(() => SORT_SHORT_LABELS[effectiveSortMode.value]);

const isGroupByActive = computed(() =>
  Boolean(props.showSpotDisplayOptions && props.spotGroupBy !== 'none')
);

const activeGroupByShortLabel = computed(() => GROUP_BY_SHORT_LABELS[props.spotGroupBy ?? 'none']);

const totalActiveCount = computed(
  () => activeFilterCount.value + (isSortActive.value ? 1 : 0) + (isGroupByActive.value ? 1 : 0)
);

const filterSections = computed<FilterDropdownSection[]>(() => {
  const sections: FilterDropdownSection[] = [];

  if (props.showSpotDisplayOptions) {
    sections.push({
      key: 'group',
      title: 'Gruppieren nach',
      icon: ACTION_ICONS.group,
      mode: 'single',
      hint: activeGroupByShortLabel.value,
      hintActive: isGroupByActive.value,
      options: [
        {
          value: 'category',
          label: 'Kategorie',
          icon: FORM_FIELD_ICONS.category,
          iconGroup: 'formFields',
          selected: props.spotGroupBy === 'category',
        },
        {
          value: 'status',
          label: 'Status',
          icon: ACTION_ICONS.done,
          iconGroup: 'actions',
          selected: props.spotGroupBy === 'status',
        },
        {
          value: 'none',
          label: 'Keine',
          icon: ACTION_ICONS.off,
          iconGroup: 'actions',
          selected: props.spotGroupBy === 'none',
        },
      ],
    });
  }

  sections.push({
    key: 'sort',
    title: 'Sortieren nach',
    icon: ACTION_ICONS.sort,
    mode: 'single',
    hint: activeSortShortLabel.value,
    hintActive: isSortActive.value,
    defaultExpanded: true,
    options: ALL_SORT_OPTIONS.filter((opt) => props.sortOptions.includes(opt.value)).map((opt) => ({
      value: opt.value,
      label: opt.label,
      selected: effectiveSortMode.value === opt.value,
    })),
  });

  if (props.showCategoryFilter && props.categoryOptions.length > 0) {
    sections.push({
      key: 'spots',
      title: 'Kategorie',
      icon: ACTION_ICONS.filter,
      mode: 'multi',
      allowToggleAll: true,
      activeCount: getExcludedCount(props.categoryFilter, props.categoryOptions),
      options: props.categoryOptions.map((cat) => ({
        value: cat,
        label: cat,
        icon: groupIconDef(cat),
        iconGroup: 'categories',
        selected: isMultiOptionChecked(props.categoryFilter, cat),
        itemClass: 'category-option',
      })),
    });
  }

  sections.push({
    key: 'status',
    title: 'Status',
    icon: ACTION_ICONS.done,
    mode: 'multi',
    allowToggleAll: true,
    activeCount: getExcludedCount(props.statusFilter, STATUS_FILTER_OPTIONS),
    options: [
      {
        value: 'planned',
        label: 'Geplant',
        icon: FORM_FIELD_ICONS.date,
        iconGroup: 'formFields',
        selected: isMultiOptionChecked(props.statusFilter, 'planned'),
      },
      {
        value: 'unplanned',
        label: 'Ungeplant',
        icon: FORM_FIELD_ICONS.note,
        iconGroup: 'formFields',
        selected: isMultiOptionChecked(props.statusFilter, 'unplanned'),
      },
      {
        value: 'done',
        label: 'Gemacht',
        icon: ACTION_ICONS.done,
        selected: isMultiOptionChecked(props.statusFilter, 'done'),
      },
    ],
  });

  if (props.showPlaceAttributeFilters) {
    sections.push(
      {
        key: 'vegan',
        title: 'Vegan',
        icon: ACTION_ICONS.vegan,
        mode: 'single',
        hint: VEGAN_SHORT_LABELS[props.veganFilter ?? 'all'],
        hintActive: isVeganActive.value,
        activeCount: isVeganActive.value ? 1 : 0,
        options: [
          { value: 'all', label: 'Alle', selected: props.veganFilter === 'all' },
          {
            value: 'yes',
            label: 'Vegane Optionen',
            icon: ACTION_ICONS.vegan,
            iconGroup: 'actions',
            selected: props.veganFilter === 'yes',
          },
          {
            value: 'only',
            label: 'Rein vegan',
            icon: ACTION_ICONS.vegan,
            iconGroup: 'actions',
            selected: props.veganFilter === 'only',
          },
        ],
      },
      {
        key: 'wheelchair',
        title: 'Barrierefreiheit',
        icon: ACTION_ICONS.wheelchair,
        mode: 'single',
        hint: WHEELCHAIR_SHORT_LABELS[props.wheelchairFilter ?? 'all'],
        hintActive: isWheelchairActive.value,
        activeCount: isWheelchairActive.value ? 1 : 0,
        options: [
          { value: 'all', label: 'Alle', selected: props.wheelchairFilter === 'all' },
          {
            value: 'limited',
            label: 'Teilweise barrierefrei',
            icon: ACTION_ICONS.wheelchair,
            iconGroup: 'actions',
            selected: props.wheelchairFilter === 'limited',
          },
          {
            value: 'yes',
            label: 'Barrierefrei',
            icon: ACTION_ICONS.wheelchair,
            iconGroup: 'actions',
            selected: props.wheelchairFilter === 'yes',
          },
        ],
      }
    );
  }

  sections.push({
    key: 'tours',
    title: 'Tour',
    icon: SECTION_ICON_DEFS.excursions,
    iconGroup: 'navigation',
    mode: 'multi',
    allowToggleAll: true,
    activeCount: getExcludedCount(props.tourRoleFilter, TOUR_ROLE_OPTIONS),
    options: TOUR_ROLE_OPTIONS.map((role) => ({
      value: role,
      label: TOUR_ROLE_META[role].label,
      icon: TOUR_ROLE_META[role].tabler,
      iconGroup: 'categories',
      selected: isMultiOptionChecked(props.tourRoleFilter, role),
    })),
  });

  if (props.showGuestVisibilityFilter) {
    sections.push({
      key: 'guestVisibility',
      title: 'Gast-Sichtbarkeit',
      icon: ACTION_ICONS.guestVisible,
      mode: 'single',
      hint: GUEST_VISIBILITY_FILTER_LABELS[props.guestVisibilityFilter ?? 'all'],
      hintActive: isGuestVisibilityActive.value,
      activeCount: isGuestVisibilityActive.value ? 1 : 0,
      options: [
        {
          value: 'all',
          label: GUEST_VISIBILITY_FILTER_LABELS.all,
          selected: props.guestVisibilityFilter === 'all',
        },
        {
          value: 'guests',
          label: GUEST_VISIBILITY_FILTER_LABELS.guests,
          icon: ACTION_ICONS.guestVisible,
          iconGroup: 'actions',
          selected: props.guestVisibilityFilter === 'guests',
        },
        {
          value: 'group',
          label: GUEST_VISIBILITY_FILTER_LABELS.group,
          icon: ACTION_ICONS.guestHidden,
          iconGroup: 'actions',
          selected: props.guestVisibilityFilter === 'group',
        },
      ],
    });
  }

  return sections;
});

function toggleCategory(cat: string) {
  emit(
    'update:categoryFilter',
    toggleMultiOption(props.categoryFilter, cat, props.categoryOptions)
  );
}

function toggleStatus(st: 'planned' | 'unplanned' | 'done') {
  emit('update:statusFilter', toggleMultiOption(props.statusFilter, st, STATUS_FILTER_OPTIONS));
}

function toggleTourRole(role: TourRoleFilterOption) {
  emit('update:tourRoleFilter', toggleMultiOption(props.tourRoleFilter, role, TOUR_ROLE_OPTIONS));
}

function onToggleSectionAll(sectionKey: string) {
  if (sectionKey === 'spots') {
    emit(
      'update:categoryFilter',
      toggleAllMultiOptions(props.categoryFilter, props.categoryOptions)
    );
  } else if (sectionKey === 'status') {
    emit('update:statusFilter', toggleAllMultiOptions(props.statusFilter, STATUS_FILTER_OPTIONS));
  } else if (sectionKey === 'tours') {
    emit('update:tourRoleFilter', toggleAllMultiOptions(props.tourRoleFilter, TOUR_ROLE_OPTIONS));
  }
}

function onFilterSelect(payload: { sectionKey: string; value: string }) {
  if (payload.sectionKey === 'group') {
    emit('update:spotGroupBy', payload.value as SpotGroupBy);
  } else if (payload.sectionKey === 'sort') {
    emit('update:sortMode', payload.value as SpotSortMode);
  } else if (payload.sectionKey === 'spots') {
    toggleCategory(payload.value);
  } else if (payload.sectionKey === 'status') {
    toggleStatus(payload.value as SpotStatusFilter);
  } else if (payload.sectionKey === 'vegan') {
    const next: PlaceVeganFilter =
      payload.value === 'only' || payload.value === 'yes' ? payload.value : 'all';
    emit('update:veganFilter', next);
  } else if (payload.sectionKey === 'wheelchair') {
    const next: PlaceWheelchairFilter =
      payload.value === 'yes' || payload.value === 'limited' ? payload.value : 'all';
    emit('update:wheelchairFilter', next);
  } else if (payload.sectionKey === 'tours') {
    toggleTourRole(payload.value as TourRoleFilterOption);
  } else if (payload.sectionKey === 'guestVisibility') {
    const next: GuestVisibilityFilter =
      payload.value === 'guests' || payload.value === 'group' ? payload.value : 'all';
    emit('update:guestVisibilityFilter', next);
  }
}

function selectViewMode(mode: SpotViewMode) {
  emit('update:spotViewMode', mode);
}

function clearFilters() {
  if (props.showCategoryFilter) {
    emit('update:categoryFilter', []);
  }

  emit('update:statusFilter', []);
  emit('update:tourRoleFilter', []);

  if (isSortActive.value) {
    emit('update:sortMode', 'date');
  }

  if (props.showSpotDisplayOptions) {
    emit('update:spotGroupBy', 'none');
  }

  if (props.showPlaceAttributeFilters) {
    emit('update:veganFilter', 'all');
    emit('update:wheelchairFilter', 'all');
  }

  if (props.showGuestVisibilityFilter) {
    emit('update:guestVisibilityFilter', 'all');
  }
}
</script>

<template>
  <div class="search-filter-bar">
    <!-- Suchleiste -->
    <div class="search-input-wrapper">
      <AppIcon :icon="ACTION_ICONS.search" :size="15" group="actions" class="search-icon" />
      <Input
        ref="searchInputRef"
        :model-value="searchQuery"
        type="search"
        shape="pill"
        class="search-input"
        :placeholder="activePlaceholder"
        enterkeyhint="search"
        aria-label="Suchen"
        @update:model-value="emit('update:searchQuery', $event)"
        @focus="isSearchFocused = true"
        @blur="isSearchFocused = false"
        @keydown="onSearchKeydown"
      />
      <IconButton
        v-if="searchQuery"
        variant="ghost"
        size="xs"
        :icon="ACTION_ICONS.close"
        class="search-clear-btn"
        title="Suche löschen"
        aria-label="Suche löschen"
        @click="emit('update:searchQuery', '')"
      />
    </div>

    <!-- Kombinierter Filter- & Sortieren-Button + Popover (#684) -->
    <FilterDropdownMenu
      :sections="filterSections"
      :active-count="totalActiveCount"
      label="Filtern & Sortieren"
      reset-label="Filter & Sortierung zurücksetzen"
      @select="onFilterSelect"
      @toggle-section-all="onToggleSectionAll"
      @reset="clearFilters"
    >
      <template v-if="showSpotDisplayOptions" #header>
        <div class="popover-view-bar">
          <span class="popover-view-label">Ansicht</span>
          <SegmentedToggle
            :model-value="spotViewMode"
            size="sm"
            :options="VIEW_MODE_OPTIONS"
            aria-label="Darstellung wählen"
            @update:model-value="selectViewMode($event as SpotViewMode)"
          />
        </div>
      </template>
    </FilterDropdownMenu>

    <!-- Toggle zum automatischen Synchronisieren des Kartenausschnitts mit der Liste -->
    <IconButton
      v-if="showMapSyncToggle"
      variant="ghost"
      class="bar-icon-btn map-sync-btn"
      :active="mapSyncEnabled"
      :aria-pressed="mapSyncEnabled"
      :icon="MAP_TOOL_ICONS.focusGroup"
      :title="
        mapSyncEnabled
          ? 'Mit Karte synchronisieren (aktiv) – Karte folgt automatisch Liste und geöffneten Details'
          : 'Mit Karte synchronisieren – Karte automatisch an Liste und geöffnete Details anpassen'
      "
      aria-label="Mit Karte synchronisieren"
      @click="emit('update:mapSyncEnabled', !mapSyncEnabled)"
    />
  </div>
</template>

<style lang="scss" scoped>
.search-filter-bar {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding-top: var(--space-1-5);
  margin-top: calc(-1 * var(--space-1-5));
  margin-bottom: 0;
  width: 100%;
}

.search-input-wrapper {
  position: relative;
  flex: 1;
  display: flex;
  align-items: center;
  min-width: 0;
}

.search-icon {
  position: absolute;
  left: 12px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--color-text-muted);
  pointer-events: none;
  z-index: 1;
}

/* Höhere Spezifität nötig: Input.vue setzt für shape="pill" eigenes seitliches Padding, das sonst den Platz für die Lupe überschreibt. */
.search-input-wrapper .search-input {
  width: 100%;
  padding: 0 36px 0 38px;
  font-size: var(--font-size-sm);
  text-overflow: ellipsis;
}

.map-sync-btn {
  @include touch-target($expand: true);
}

.search-clear-btn {
  position: absolute;
  right: 8px;
  top: 0;
  bottom: 0;
  margin-block: auto;
  color: var(--color-text-muted);
  z-index: 1;
}

@mixin compact-search-filter-bar {
  .search-filter-bar {
    gap: var(--space-1-5);
  }

  .search-input-wrapper .search-input {
    height: var(--input-height-sm, 36px);
    min-height: var(--input-height-sm, 36px);
    padding: 0 32px 0 34px;
  }

  .search-filter-bar :deep(.bar-icon-btn) {
    width: var(--control-height-sm, 36px);
    height: var(--control-height-sm, 36px);
    min-width: var(--control-height-sm, 36px);
    min-height: var(--control-height-sm, 36px);
  }
}

/* Responsiver Fallback auf schmalen Viewports und Containern (<= 360px) (#684) */
@include media-down('mobile-compact') {
  @include compact-search-filter-bar;
}

@include container-spots-col-down('mobile-compact') {
  @include compact-search-filter-bar;
}

.popover-view-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-sm);
  padding: var(--space-1) var(--space-sm) var(--space-sm);
  @include divider-engraved('bottom');
  margin-bottom: var(--space-sm);
}

.popover-view-label {
  font-size: var(--font-size-xs);
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--color-text-muted);
}
</style>
