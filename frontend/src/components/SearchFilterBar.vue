<script setup lang="ts">
import { ref, computed, watch, nextTick, onBeforeUnmount, type ComponentPublicInstance } from 'vue';
import AppIcon from './AppIcon.vue';
import Accordion from './primitives/Accordion.vue';
import Button from './primitives/Button.vue';
import IconButton from './primitives/IconButton.vue';
import Badge from './primitives/Badge.vue';
import Input from './primitives/Input.vue';
import DropdownMenuItem from './primitives/DropdownMenuItem.vue';
import PickerMenu from './primitives/PickerMenu.vue';
import { ACTION_ICONS } from '../utils/actionIcons';
import { FORM_FIELD_ICONS } from '../utils/formFieldIcons';
import { SECTION_ICON_DEFS } from '../utils/sectionIcons';
import { spotCategoryMeta } from '../utils/spotCategory';
import { TOUR_ROLE_META, TOUR_ROLE_OPTIONS, type TourRoleFilterOption } from '../utils/travelRole';
import { observePopoverPosition, type PopoverPositionResult } from '../utils/popoverPosition';
import type { SpotGroupBy, SpotSortMode, SpotStatusFilter, SpotViewMode } from '../api/types';

export interface SortOption {
  value: SpotSortMode;
  label: string;
}

export type FilterSectionKey = 'group' | 'sort' | 'spots' | 'status' | 'tours';

const DEFAULT_FILTER_MENU_WIDTH_PX = 240;
const DEFAULT_FILTER_MENU_HEIGHT_PX = 260;
const FILTER_MENU_OFFSET_PX = 6;
const FILTER_MENU_VIEWPORT_PADDING_PX = 8;

const SORT_SHORT_LABELS: Record<SpotSortMode, string> = {
  date: 'Datum',
  alpha: 'A–Z',
  likes: 'Likes',
  distance: 'Distanz',
};

const GROUP_BY_SHORT_LABELS: Record<SpotGroupBy, string> = {
  category: 'Kategorie',
  status: 'Status',
};

const props = withDefaults(
  defineProps<{
    searchQuery?: string;
    searchPlaceholder?: string;
    sortMode?: SpotSortMode;
    spotViewMode?: SpotViewMode;
    spotGroupBy?: SpotGroupBy;
    showSpotDisplayOptions?: boolean;
    categoryFilter?: string[];
    categoryOptions?: string[];
    statusFilter?: SpotStatusFilter[] | undefined;
    tourRoleFilter?: TourRoleFilterOption[];
  }>(),
  {
    searchQuery: '',
    searchPlaceholder: 'Spots oder Touren suchen...',
    sortMode: 'date',
    spotViewMode: 'cards',
    spotGroupBy: 'category',
    showSpotDisplayOptions: false,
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
}>();

const searchInputRef = ref<InstanceType<typeof Input> | null>(null);

function focusInput() {
  searchInputRef.value?.focus();
}

defineExpose({ focusInput });

// Popover state für den kombinierten Filter- & Sortierungs-Button (#684, #744)
const filterMenuOpen = ref(false);
const filterBtnRef = ref<HTMLElement | ComponentPublicInstance | null>(null);
const filterMenuRef = ref<InstanceType<typeof PickerMenu> | ComponentPublicInstance | null>(null);
const filterMenuStyle = ref<PopoverPositionResult>({
  top: '0px',
  left: '0px',
  maxHeight: 'calc(100dvh - 16px)',
});
let stopObserveFilterMenu: (() => void) | null = null;

// Aufklapp-Zustand der Sektionen (Smart-Default: Sortierung + aktive Filter-Sektionen offen)
const openSections = ref<Record<FilterSectionKey, boolean>>({
  group: false,
  sort: true,
  spots: (props.categoryFilter?.length || 0) > 0,
  status: (props.statusFilter?.length || 0) > 0,
  tours: (props.tourRoleFilter?.length || 0) > 0,
});

watch(
  () => props.categoryFilter?.length || 0,
  (count) => {
    if (count > 0) {
      openSections.value.spots = true;
    }
  }
);

watch(
  () => props.statusFilter?.length || 0,
  (count) => {
    if (count > 0) {
      openSections.value.status = true;
    }
  }
);

watch(
  () => props.tourRoleFilter?.length || 0,
  (count) => {
    if (count > 0) {
      openSections.value.tours = true;
    }
  }
);

function toggleSection(section: FilterSectionKey) {
  openSections.value[section] = !openSections.value[section];
}

function resolveTriggerEl(fallbackTarget?: HTMLElement | null): HTMLElement | null {
  return (
    fallbackTarget ||
    ((filterBtnRef.value as ComponentPublicInstance | null)?.$el as HTMLElement | null) ||
    (filterBtnRef.value as HTMLElement | null)
  );
}

function resolveMenuEl(): HTMLElement | null {
  const menuInstance = filterMenuRef.value as
    (ComponentPublicInstance & { el?: HTMLElement | null }) | null;
  return menuInstance?.el ?? (menuInstance?.$el as HTMLElement | null) ?? null;
}

function startFilterMenuObserver(fallbackTarget?: HTMLElement | null) {
  stopObserveFilterMenu?.();
  stopObserveFilterMenu = observePopoverPosition({
    getTrigger: () => resolveTriggerEl(fallbackTarget),
    getMenu: resolveMenuEl,
    menuWidth: DEFAULT_FILTER_MENU_WIDTH_PX,
    menuHeight: DEFAULT_FILTER_MENU_HEIGHT_PX,
    align: 'right',
    offset: FILTER_MENU_OFFSET_PX,
    viewportPadding: FILTER_MENU_VIEWPORT_PADDING_PX,
    onUpdate: (coords) => {
      filterMenuStyle.value = coords;
    },
  });
}

function toggleFilterMenu(event?: MouseEvent) {
  if (!filterMenuOpen.value) {
    const target = (event?.currentTarget as HTMLElement | null) ?? null;

    if ((props.categoryFilter?.length || 0) > 0) {
      openSections.value.spots = true;
    }

    if ((props.statusFilter?.length || 0) > 0) {
      openSections.value.status = true;
    }

    if ((props.tourRoleFilter?.length || 0) > 0) {
      openSections.value.tours = true;
    }

    startFilterMenuObserver(target);
    filterMenuOpen.value = true;
    nextTick(() => startFilterMenuObserver(target));
  } else {
    filterMenuOpen.value = false;
  }
}

watch(filterMenuOpen, (isOpen) => {
  if (!isOpen) {
    stopObserveFilterMenu?.();
    stopObserveFilterMenu = null;
  }
});

onBeforeUnmount(() => {
  stopObserveFilterMenu?.();
  stopObserveFilterMenu = null;
});

function groupIconDef(category: string) {
  return spotCategoryMeta(category).tabler;
}

const activeFilterCount = computed(() => {
  return (
    (props.categoryFilter?.length || 0) +
    (props.statusFilter?.length || 0) +
    (props.tourRoleFilter?.length || 0)
  );
});

const isSortActive = computed(() => props.sortMode !== 'date');

const activeSortShortLabel = computed(() => SORT_SHORT_LABELS[props.sortMode ?? 'date']);

const isGroupByActive = computed(() =>
  Boolean(props.showSpotDisplayOptions && props.spotGroupBy !== 'category')
);

const activeGroupByShortLabel = computed(
  () => GROUP_BY_SHORT_LABELS[props.spotGroupBy ?? 'category']
);

const totalActiveCount = computed(
  () => activeFilterCount.value + (isSortActive.value ? 1 : 0) + (isGroupByActive.value ? 1 : 0)
);

function toggleCategory(cat: string) {
  const current = [...(props.categoryFilter || [])];
  const idx = current.indexOf(cat);

  if (idx >= 0) {
    current.splice(idx, 1);
  } else {
    current.push(cat);
  }

  emit('update:categoryFilter', current);
}

function toggleStatus(st: 'planned' | 'unplanned' | 'done') {
  const current = [...(props.statusFilter || [])];
  const idx = current.indexOf(st);

  if (idx >= 0) {
    current.splice(idx, 1);
  } else {
    current.push(st);
  }

  emit('update:statusFilter', current);
}

function toggleTourRole(role: TourRoleFilterOption) {
  const current = [...(props.tourRoleFilter || [])];
  const idx = current.indexOf(role);

  if (idx >= 0) {
    current.splice(idx, 1);
  } else {
    current.push(role);
  }

  emit('update:tourRoleFilter', current);
}

function selectSort(mode: SpotSortMode) {
  emit('update:sortMode', mode);
}

function selectViewMode(mode: SpotViewMode) {
  emit('update:spotViewMode', mode);
}

function selectGroupBy(groupBy: SpotGroupBy) {
  emit('update:spotGroupBy', groupBy);
}

function clearFilters() {
  emit('update:categoryFilter', []);
  emit('update:statusFilter', []);
  emit('update:tourRoleFilter', []);
  emit('update:sortMode', 'date');

  if (props.showSpotDisplayOptions) {
    emit('update:spotGroupBy', 'category');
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
        :placeholder="searchPlaceholder"
        aria-label="Suchen"
        @update:model-value="emit('update:searchQuery', $event)"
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
    <div class="dropdown filter-dropdown">
      <IconButton
        ref="filterBtnRef"
        variant="ghost"
        :active="totalActiveCount > 0"
        :badge="totalActiveCount > 0 ? totalActiveCount : undefined"
        :icon="ACTION_ICONS.filterSettings"
        :title="
          totalActiveCount > 0
            ? `Filtern & Sortieren (${totalActiveCount} aktiv)`
            : 'Filtern & Sortieren'
        "
        :aria-label="
          totalActiveCount > 0
            ? `Filtern & Sortieren (${totalActiveCount} aktiv)`
            : 'Filtern & Sortieren'
        "
        class="bar-icon-btn"
        @click="toggleFilterMenu($event)"
      />

      <Teleport to="body">
        <template v-if="filterMenuOpen">
          <PickerMenu
            ref="filterMenuRef"
            class="filter-popover-menu"
            origin="top-right"
            :style="filterMenuStyle"
            @close="filterMenuOpen = false"
          >
            <!-- Kompakte Ansichts-Umschaltung (nur im Spots-Modus) -->
            <div v-if="showSpotDisplayOptions" class="popover-view-bar">
              <span class="popover-view-label">Ansicht</span>
              <div class="popover-view-toggle" role="group" aria-label="Darstellung wählen">
                <button
                  type="button"
                  class="popover-view-option"
                  :class="{ 'is-active': spotViewMode === 'cards' }"
                  :aria-pressed="spotViewMode === 'cards'"
                  @click="selectViewMode('cards')"
                >
                  <AppIcon :icon="ACTION_ICONS.viewCards" group="actions" :size="14" />
                  <span>Karten</span>
                </button>
                <button
                  type="button"
                  class="popover-view-option"
                  :class="{ 'is-active': spotViewMode === 'list' }"
                  :aria-pressed="spotViewMode === 'list'"
                  @click="selectViewMode('list')"
                >
                  <AppIcon :icon="ACTION_ICONS.viewList" group="actions" :size="14" />
                  <span>Liste</span>
                </button>
              </div>
            </div>

            <!-- Sektion: Gruppieren nach (nur im Spots-Modus) -->
            <div v-if="showSpotDisplayOptions" class="popover-section">
              <Button
                variant="ghost"
                size="sm"
                class="popover-section-header popover-section-toggle"
                :aria-expanded="openSections.group"
                @click="toggleSection('group')"
              >
                <AppIcon
                  :icon="ACTION_ICONS.group"
                  group="actions"
                  :size="13"
                  class="section-icon"
                />
                <span class="popover-section-title">Gruppieren nach</span>
                <span class="popover-section-hint" :class="{ 'is-active': isGroupByActive }">
                  {{ activeGroupByShortLabel }}
                </span>
                <AppIcon
                  :icon="ACTION_ICONS.chevronDown"
                  group="actions"
                  :size="13"
                  class="section-chevron"
                  :class="{ 'is-open': openSections.group }"
                />
              </Button>
              <Accordion :expanded="openSections.group" stagger inner-class="popover-options-list">
                <DropdownMenuItem
                  label="Kategorie"
                  :icon="FORM_FIELD_ICONS.category"
                  icon-group="formFields"
                  :active="spotGroupBy === 'category'"
                  :trailing-icon="spotGroupBy === 'category' ? ACTION_ICONS.done : undefined"
                  trailing-icon-group="actions"
                  :trailing-icon-size="14"
                  @click="selectGroupBy('category')"
                />
                <DropdownMenuItem
                  label="Status"
                  :icon="ACTION_ICONS.done"
                  icon-group="actions"
                  :active="spotGroupBy === 'status'"
                  :trailing-icon="spotGroupBy === 'status' ? ACTION_ICONS.done : undefined"
                  trailing-icon-group="actions"
                  :trailing-icon-size="14"
                  @click="selectGroupBy('status')"
                />
              </Accordion>
            </div>

            <!-- Sektion: Sortieren nach -->
            <div class="popover-section">
              <Button
                variant="ghost"
                size="sm"
                class="popover-section-header popover-section-toggle"
                :aria-expanded="openSections.sort"
                @click="toggleSection('sort')"
              >
                <AppIcon
                  :icon="ACTION_ICONS.sort"
                  group="actions"
                  :size="13"
                  class="section-icon"
                />
                <span class="popover-section-title">Sortieren nach</span>
                <span class="popover-section-hint" :class="{ 'is-active': isSortActive }">
                  {{ activeSortShortLabel }}
                </span>
                <AppIcon
                  :icon="ACTION_ICONS.chevronDown"
                  group="actions"
                  :size="13"
                  class="section-chevron"
                  :class="{ 'is-open': openSections.sort }"
                />
              </Button>
              <Accordion :expanded="openSections.sort" stagger inner-class="popover-options-list">
                <DropdownMenuItem
                  label="Nach Datum"
                  :active="sortMode === 'date'"
                  :trailing-icon="sortMode === 'date' ? ACTION_ICONS.done : undefined"
                  trailing-icon-group="actions"
                  :trailing-icon-size="14"
                  @click="selectSort('date')"
                />
                <DropdownMenuItem
                  label="Alphabetisch"
                  :active="sortMode === 'alpha'"
                  :trailing-icon="sortMode === 'alpha' ? ACTION_ICONS.done : undefined"
                  trailing-icon-group="actions"
                  :trailing-icon-size="14"
                  @click="selectSort('alpha')"
                />
                <DropdownMenuItem
                  label="Nach Likes"
                  :active="sortMode === 'likes'"
                  :trailing-icon="sortMode === 'likes' ? ACTION_ICONS.done : undefined"
                  trailing-icon-group="actions"
                  :trailing-icon-size="14"
                  @click="selectSort('likes')"
                />
                <DropdownMenuItem
                  label="Nach Entfernung"
                  :active="sortMode === 'distance'"
                  :trailing-icon="sortMode === 'distance' ? ACTION_ICONS.done : undefined"
                  trailing-icon-group="actions"
                  :trailing-icon-size="14"
                  @click="selectSort('distance')"
                />
              </Accordion>
            </div>

            <!-- Sektion: Kategorie -->
            <div v-if="categoryOptions.length" class="popover-section">
              <Button
                variant="ghost"
                size="sm"
                class="popover-section-header popover-section-toggle"
                :aria-expanded="openSections.spots"
                @click="toggleSection('spots')"
              >
                <AppIcon
                  :icon="ACTION_ICONS.filter"
                  group="actions"
                  :size="13"
                  class="section-icon"
                />
                <span class="popover-section-title">Kategorie</span>
                <Badge
                  v-if="categoryFilter.length > 0"
                  variant="primary"
                  class="section-active-badge"
                >
                  {{ categoryFilter.length }}
                </Badge>
                <AppIcon
                  :icon="ACTION_ICONS.chevronDown"
                  group="actions"
                  :size="13"
                  class="section-chevron"
                  :class="{ 'is-open': openSections.spots }"
                />
              </Button>
              <Accordion :expanded="openSections.spots" stagger inner-class="popover-options-list">
                <DropdownMenuItem
                  v-for="cat in categoryOptions"
                  :key="cat"
                  class="category-option"
                  multiselect
                  :icon="groupIconDef(cat)"
                  icon-group="categories"
                  :label="cat"
                  :checked="categoryFilter.includes(cat)"
                  @update:checked="toggleCategory(cat)"
                />
              </Accordion>
            </div>

            <!-- Sektion 3: Status -->
            <div class="popover-section">
              <Button
                variant="ghost"
                size="sm"
                class="popover-section-header popover-section-toggle"
                :aria-expanded="openSections.status"
                @click="toggleSection('status')"
              >
                <AppIcon
                  :icon="ACTION_ICONS.done"
                  group="actions"
                  :size="13"
                  class="section-icon"
                />
                <span class="popover-section-title">Status</span>
                <Badge
                  v-if="statusFilter.length > 0"
                  variant="primary"
                  class="section-active-badge"
                >
                  {{ statusFilter.length }}
                </Badge>
                <AppIcon
                  :icon="ACTION_ICONS.chevronDown"
                  group="actions"
                  :size="13"
                  class="section-chevron"
                  :class="{ 'is-open': openSections.status }"
                />
              </Button>
              <Accordion :expanded="openSections.status" stagger inner-class="popover-options-list">
                <DropdownMenuItem
                  multiselect
                  :icon="FORM_FIELD_ICONS.date"
                  icon-group="formFields"
                  label="Geplant"
                  :checked="statusFilter.includes('planned')"
                  @update:checked="toggleStatus('planned')"
                />

                <DropdownMenuItem
                  multiselect
                  :icon="FORM_FIELD_ICONS.note"
                  icon-group="formFields"
                  label="Ungeplant"
                  :checked="statusFilter.includes('unplanned')"
                  @update:checked="toggleStatus('unplanned')"
                />

                <DropdownMenuItem
                  multiselect
                  :icon="ACTION_ICONS.done"
                  label="Gemacht"
                  :checked="statusFilter.includes('done')"
                  @update:checked="toggleStatus('done')"
                />
              </Accordion>
            </div>

            <!-- Sektion: Tour -->
            <div class="popover-section">
              <Button
                variant="ghost"
                size="sm"
                class="popover-section-header popover-section-toggle"
                :aria-expanded="openSections.tours"
                @click="toggleSection('tours')"
              >
                <AppIcon
                  :icon="SECTION_ICON_DEFS.excursions"
                  group="navigation"
                  :size="13"
                  class="section-icon"
                />
                <span class="popover-section-title">Tour</span>
                <Badge
                  v-if="tourRoleFilter.length > 0"
                  variant="primary"
                  class="section-active-badge"
                >
                  {{ tourRoleFilter.length }}
                </Badge>
                <AppIcon
                  :icon="ACTION_ICONS.chevronDown"
                  group="actions"
                  :size="13"
                  class="section-chevron"
                  :class="{ 'is-open': openSections.tours }"
                />
              </Button>
              <Accordion :expanded="openSections.tours" stagger inner-class="popover-options-list">
                <DropdownMenuItem
                  v-for="role in TOUR_ROLE_OPTIONS"
                  :key="role"
                  multiselect
                  :icon="TOUR_ROLE_META[role].tabler"
                  icon-group="categories"
                  :label="TOUR_ROLE_META[role].label"
                  :checked="tourRoleFilter.includes(role)"
                  @update:checked="toggleTourRole(role)"
                />
              </Accordion>
            </div>

            <div v-if="totalActiveCount > 0" class="popover-footer">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                :icon="ACTION_ICONS.refresh"
                class="clear-filters-btn"
                @click="clearFilters"
              >
                <span>Filter & Sortierung zurücksetzen</span>
              </Button>
            </div>
          </PickerMenu>
        </template>
      </Teleport>
    </div>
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

.search-clear-btn {
  position: absolute;
  right: 8px;
  top: 0;
  bottom: 0;
  margin-block: auto;
  color: var(--color-text-muted);
  z-index: 1;
}

.dropdown {
  position: relative;
}

.search-filter-bar .bar-icon-btn {
  @include touch-target($expand: true);
  position: relative;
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

  .search-filter-bar .bar-icon-btn {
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

:global(.filter-popover-menu) {
  gap: 0;
  min-width: 220px;
  max-width: min(290px, calc(100vw - var(--space-4)));
  max-height: calc(100vh - 16px);
  max-height: calc(100dvh - 16px);
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
  interpolate-size: allow-keywords;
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

.popover-view-toggle {
  display: inline-flex;
  align-items: center;
  padding: 2px;
  border-radius: var(--control-radius-sm);
  background: var(--color-surface-sunken, var(--color-hover));
  gap: 2px;
}

.popover-view-option {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  border: none;
  background: transparent;
  color: var(--color-text-muted);
  font-size: var(--font-size-xs);
  font-weight: 600;
  padding: 4px var(--space-2);
  border-radius: calc(var(--control-radius-sm) - 2px);
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    color 0.15s ease,
    box-shadow 0.15s ease;
}

.popover-view-option.is-active {
  background: var(--color-surface);
  color: var(--color-primary-dark);
  box-shadow: var(--shadow-xs);
}

.popover-view-option:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
  outline-offset: 1px;
}

.popover-section {
  display: flex;
  flex-direction: column;
}

.popover-section + .popover-section {
  @include divider-engraved('top');
  margin-top: var(--space-sm);
  padding-top: var(--space-sm);
}

.popover-section-header.popover-section-toggle {
  justify-content: flex-start;
  gap: var(--space-1-5);
  width: 100%;
  padding: var(--space-1-5) var(--space-sm);
  font-size: var(--font-size-xs);
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--color-text-muted);
  text-align: left;
}

@include can-hover {
  .popover-section-header.popover-section-toggle:hover {
    color: var(--color-text);
  }
}

.section-icon {
  opacity: 0.8;
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
}

.popover-section-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.popover-section-hint {
  font-size: var(--font-size-xs);
  font-weight: 600;
  text-transform: none;
  letter-spacing: normal;
  color: var(--color-text-muted);
  padding: 1px var(--space-1-5);
  border-radius: var(--radius-pill);
  background: var(--color-surface-sunken, var(--color-hover));
  flex-shrink: 0;
}

.popover-section-hint.is-active {
  background: var(--color-primary-tint);
  color: var(--color-primary-dark);
}

.section-active-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  font-size: var(--font-size-xs);
  font-weight: 700;
  line-height: var(--line-height-none);
  text-align: center;
  flex-shrink: 0;
}

.section-chevron {
  flex-shrink: 0;
  opacity: 0.7;
  transition: var(--transition-caret, transform 0.24s cubic-bezier(0.34, 1.4, 0.64, 1));
}

.section-chevron.is-open {
  transform: rotate(180deg);
}

@media (prefers-reduced-motion: reduce) {
  .section-chevron {
    transition: none !important;
  }
}

:deep(.popover-options-list) {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding-top: 0;
  padding-bottom: 0;
}

:deep(.accordion.is-expanded > .popover-options-list) {
  padding-top: var(--space-2xs);
  padding-bottom: var(--space-2xs);
}

.popover-footer {
  position: sticky;
  bottom: calc(-1 * var(--space-2));
  margin: var(--space-md) calc(-1 * var(--space-2)) calc(-1 * var(--space-2));
  padding: var(--space-1) var(--space-2) var(--space-2);
  background: var(--color-surface);
  @include divider-engraved('top');
  z-index: 2;
}

.clear-filters-btn {
  width: 100%;
  color: var(--color-text-muted);
  font-weight: 500;
}

@include can-hover {
  .clear-filters-btn:hover:not(:disabled) {
    color: var(--color-danger);
  }
}
</style>
