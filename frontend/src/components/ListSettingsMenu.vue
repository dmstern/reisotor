<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch, type ComponentPublicInstance } from 'vue';
import type { IconDef } from '../utils/icon';
import type { IconGroup } from '../stores/iconStyle';
import { ACTION_ICONS } from '../utils/actionIcons';
import AppIcon from './AppIcon.vue';
import Button from './primitives/Button.vue';
import IconButton from './primitives/IconButton.vue';
import DropdownMenuItem from './primitives/DropdownMenuItem.vue';
import PickerMenu from './primitives/PickerMenu.vue';
import { observePopoverPosition, type PopoverPositionResult } from '../utils/popoverPosition';

const DEFAULT_SETTINGS_MENU_WIDTH_PX = 220;
const DEFAULT_SETTINGS_MENU_HEIGHT_PX = 240;
const SETTINGS_MENU_OFFSET_PX = 6;
const SETTINGS_MENU_VIEWPORT_PADDING_PX = 8;

export interface ListOption {
  value: string;
  label: string;
  icon?: IconDef;
  iconGroup?: IconGroup;
}

const props = withDefaults(
  defineProps<{
    /** Aktueller Gruppierungs-Wert */
    groupBy?: string;
    /** Verfügbare Gruppierungs-Optionen */
    groupByOptions?: ListOption[];
    /** Standardwert für Gruppierung (um aktive Änderungen zu erkennen) */
    defaultGroupBy?: string;

    /** Aktueller Sortier-Wert */
    sortBy?: string;
    /** Verfügbare Sortier-Optionen */
    sortByOptions?: ListOption[];
    /** Standardwert für Sortierung (um aktive Änderungen zu erkennen) */
    defaultSortBy?: string;

    /** Ob erledigte/gepackte Einträge ausgeblendet sind */
    hideCompleted?: boolean;
    /** Label für den Ausblenden-Toggle (z. B. "Erledigte ausblenden", "Gepackte ausblenden") */
    hideCompletedLabel?: string;

    /** Aktuell aktive Filter-Werte (Multiselect, #1056) */
    filterValue?: string[];
    /** Verfügbare Filter-Optionen - leer/undefined blendet die Filter-Sektion aus */
    filterOptions?: ListOption[];
    /** Titel der Filter-Sektion (z. B. "Nach Tags filtern") */
    filterLabel?: string;

    /** Titel/Tooltip des Menü-Buttons */
    title?: string;
    /** ARIA-Label des Menü-Buttons */
    ariaLabel?: string;
    /** Icon des Menü-Buttons (Standard: ACTION_ICONS.filterSettings / IconAdjustments) */
    icon?: IconDef;
  }>(),
  {
    groupBy: undefined,
    groupByOptions: () => [],
    defaultGroupBy: undefined,
    sortBy: undefined,
    sortByOptions: () => [],
    defaultSortBy: undefined,
    hideCompleted: undefined,
    hideCompletedLabel: 'Erledigte ausblenden',
    filterValue: undefined,
    filterOptions: () => [],
    filterLabel: 'Filtern nach',
    title: 'Ansichts- und Filtereinstellungen',
    ariaLabel: 'Ansichts- und Filtereinstellungen anpassen',
    icon: () => ACTION_ICONS.filterSettings,
  }
);

const emit = defineEmits<{
  (e: 'update:groupBy', value: string): void;
  (e: 'update:sortBy', value: string): void;
  (e: 'update:hideCompleted', value: boolean): void;
  (e: 'update:filter', value: string[]): void;
  (e: 'reset'): void;
}>();

const open = ref(false);
const btnRef = ref<HTMLElement | ComponentPublicInstance | null>(null);
const menuRef = ref<InstanceType<typeof PickerMenu> | ComponentPublicInstance | null>(null);
const menuStyle = ref<PopoverPositionResult>({
  top: '0px',
  left: '0px',
  maxHeight: 'calc(100dvh - 16px)',
});
let stopObserveSettingsMenu: (() => void) | null = null;

const isHideCompletedActive = computed(() => props.hideCompleted === true);
const activeFilterCount = computed(() =>
  props.filterOptions.length > 0 ? (props.filterValue?.length ?? 0) : 0
);
const isGroupByActive = computed(
  () =>
    props.defaultGroupBy !== undefined &&
    props.groupBy !== undefined &&
    props.groupBy !== props.defaultGroupBy
);
const isSortByActive = computed(
  () =>
    props.defaultSortBy !== undefined &&
    props.sortBy !== undefined &&
    props.sortBy !== props.defaultSortBy
);

const activeCount = computed(() => {
  let count = 0;

  if (isHideCompletedActive.value) {
    count += 1;
  }

  if (activeFilterCount.value > 0) {
    count += activeFilterCount.value;
  }

  if (isGroupByActive.value) {
    count += 1;
  }

  if (isSortByActive.value) {
    count += 1;
  }

  return count;
});

function resolveTriggerEl(fallbackTarget?: HTMLElement | null): HTMLElement | null {
  return (
    fallbackTarget ||
    ((btnRef.value as ComponentPublicInstance | null)?.$el as HTMLElement | null) ||
    (btnRef.value as HTMLElement | null)
  );
}

function resolveMenuEl(): HTMLElement | null {
  const menuInstance = menuRef.value as
    (ComponentPublicInstance & { el?: HTMLElement | null }) | null;
  const rawEl = menuInstance?.el ?? menuInstance?.$el;

  return rawEl instanceof HTMLElement ? rawEl : null;
}

function startSettingsMenuObserver(fallbackTarget?: HTMLElement | null) {
  stopObserveSettingsMenu?.();
  stopObserveSettingsMenu = observePopoverPosition({
    getTrigger: () => resolveTriggerEl(fallbackTarget),
    getMenu: resolveMenuEl,
    menuWidth: DEFAULT_SETTINGS_MENU_WIDTH_PX,
    menuHeight: DEFAULT_SETTINGS_MENU_HEIGHT_PX,
    align: 'right',
    offset: SETTINGS_MENU_OFFSET_PX,
    viewportPadding: SETTINGS_MENU_VIEWPORT_PADDING_PX,
    onUpdate: (coords) => {
      menuStyle.value = coords;
    },
  });
}

function toggleMenu(event?: MouseEvent) {
  if (!open.value) {
    const target = (event?.currentTarget as HTMLElement | null) ?? null;
    startSettingsMenuObserver(target);
    open.value = true;
    nextTick(() => startSettingsMenuObserver(target));
  } else {
    open.value = false;
  }
}

watch(open, (isOpen) => {
  if (!isOpen) {
    stopObserveSettingsMenu?.();
    stopObserveSettingsMenu = null;
  }
});

onBeforeUnmount(() => {
  stopObserveSettingsMenu?.();
  stopObserveSettingsMenu = null;
});

function selectGroupBy(val: string) {
  emit('update:groupBy', val);
}

function selectSortBy(val: string) {
  emit('update:sortBy', val);
}

function onToggleHideCompleted(val: boolean) {
  emit('update:hideCompleted', val);
}

function toggleFilter(value: string) {
  const current = [...(props.filterValue ?? [])];
  const index = current.indexOf(value);

  if (index >= 0) {
    current.splice(index, 1);
  } else {
    current.push(value);
  }

  emit('update:filter', current);
}

function resetDefaults() {
  if (props.defaultGroupBy !== undefined) {
    emit('update:groupBy', props.defaultGroupBy);
  }

  if (props.defaultSortBy !== undefined) {
    emit('update:sortBy', props.defaultSortBy);
  }

  if (props.hideCompleted !== undefined) {
    emit('update:hideCompleted', false);
  }

  if (props.filterOptions.length > 0) {
    emit('update:filter', []);
  }

  emit('reset');
}
</script>

<template>
  <div class="dropdown list-settings-dropdown">
    <IconButton
      ref="btnRef"
      variant="ghost"
      :active="activeCount > 0"
      :badge="activeCount > 0 ? activeCount : undefined"
      :icon="icon"
      :title="title"
      :aria-label="ariaLabel"
      class="bar-icon-btn list-settings-trigger"
      @click="toggleMenu($event)"
    />

    <Teleport to="body">
      <PickerMenu
        :open="open"
        ref="menuRef"
        class="list-settings-popover-menu"
        origin="top-right"
        :style="menuStyle"
        @close="open = false"
      >
        <!-- Anzeige -->
        <template v-if="hideCompleted !== undefined">
          <div class="popover-section-header">
            <AppIcon :icon="ACTION_ICONS.filter" group="actions" :size="12" class="section-icon" />
            <span>Anzeige</span>
          </div>
          <div class="popover-options-list">
            <DropdownMenuItem
              multiselect
              :label="hideCompletedLabel"
              :checked="hideCompleted"
              @update:checked="onToggleHideCompleted"
            />
          </div>
        </template>

        <!-- Filtern (Multiselect, #1056) -->
        <template v-if="filterOptions && filterOptions.length > 0">
          <div class="popover-section-header">
            <AppIcon :icon="ACTION_ICONS.tag" group="actions" :size="12" class="section-icon" />
            <span>{{ filterLabel }}</span>
          </div>
          <div class="popover-options-list">
            <DropdownMenuItem
              v-for="opt in filterOptions"
              :key="opt.value"
              multiselect
              :label="opt.label"
              :checked="(filterValue ?? []).includes(opt.value)"
              @update:checked="toggleFilter(opt.value)"
            />
          </div>
        </template>

        <!-- Gruppieren -->
        <template v-if="groupByOptions && groupByOptions.length > 0">
          <div class="popover-section-header">
            <AppIcon :icon="ACTION_ICONS.group" group="actions" :size="12" class="section-icon" />
            <span>Gruppieren nach</span>
          </div>
          <div class="popover-options-list">
            <DropdownMenuItem
              v-for="opt in groupByOptions"
              :key="opt.value"
              :label="opt.label"
              :active="groupBy === opt.value"
              :icon="opt.icon || undefined"
              :icon-group="opt.iconGroup || 'formFields'"
              :trailing-icon="groupBy === opt.value ? ACTION_ICONS.done : undefined"
              trailing-icon-group="actions"
              @click="selectGroupBy(opt.value)"
            />
          </div>
        </template>

        <!-- Sortieren -->
        <template v-if="sortByOptions && sortByOptions.length > 0">
          <div class="popover-section-header">
            <AppIcon :icon="ACTION_ICONS.sort" group="actions" :size="12" class="section-icon" />
            <span>Sortieren nach</span>
          </div>
          <div class="popover-options-list">
            <DropdownMenuItem
              v-for="opt in sortByOptions"
              :key="opt.value"
              :label="opt.label"
              :active="sortBy === opt.value"
              :icon="opt.icon || undefined"
              :icon-group="opt.iconGroup || 'formFields'"
              :trailing-icon="sortBy === opt.value ? ACTION_ICONS.done : undefined"
              trailing-icon-group="actions"
              @click="selectSortBy(opt.value)"
            />
          </div>
        </template>

        <!-- Reset Button -->
        <div v-if="activeCount > 0" class="popover-footer">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            :icon="ACTION_ICONS.refresh"
            class="reset-settings-btn"
            @click="resetDefaults"
          >
            <span>Standard wiederherstellen</span>
          </Button>
        </div>
      </PickerMenu>
    </Teleport>
  </div>
</template>

<style lang="scss" scoped>
.dropdown {
  position: relative;
  display: inline-flex;
}

:global(.list-settings-popover-menu) {
  min-width: 210px;
  max-width: 280px;
  max-height: calc(100vh - 16px);
  max-height: calc(100dvh - 16px);
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
}

.popover-section-header {
  display: flex;
  align-items: center;
  gap: var(--space-1-5);
  font-size: var(--font-size-xs);
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--color-text-muted);
  padding: var(--space-1) var(--space-2) var(--space-1);
  margin-top: var(--space-1);
  @include divider-engraved('top');
}

.section-icon {
  opacity: 0.75;
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
}

.popover-section-header:first-child {
  margin-top: 0;
  border-top: none;
  box-shadow: none;
  padding-top: var(--space-2xs);
}

.popover-options-list {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.popover-footer {
  position: sticky;
  bottom: calc(-1 * var(--space-2));
  margin: var(--space-2) calc(-1 * var(--space-2)) calc(-1 * var(--space-2));
  padding: var(--space-1) var(--space-2) var(--space-2);
  background: var(--color-surface);
  @include divider-engraved('top');
  z-index: 2;
}

.reset-settings-btn {
  width: 100%;
  color: var(--color-text-muted);
  font-weight: 500;
}

@include can-hover {
  .reset-settings-btn:hover:not(:disabled) {
    color: var(--color-danger);
  }
}
</style>
