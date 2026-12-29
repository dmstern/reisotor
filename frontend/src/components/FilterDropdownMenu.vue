<script setup lang="ts">
import { ref, computed, watch, nextTick, onBeforeUnmount, type ComponentPublicInstance } from 'vue';
import AppIcon from './AppIcon.vue';
import Accordion from './primitives/Accordion.vue';
import Button from './primitives/Button.vue';
import IconButton from './primitives/IconButton.vue';
import Badge from './primitives/Badge.vue';
import DropdownMenuItem from './primitives/DropdownMenuItem.vue';
import PickerMenu from './primitives/PickerMenu.vue';
import { ACTION_ICONS } from '../utils/actionIcons';
import type { IconDef } from '../utils/icon';
import type { IconGroup } from '../stores/iconStyle';
import { observePopoverPosition, type PopoverPositionResult } from '../utils/popoverPosition';

export interface FilterDropdownOption {
  value: string;
  label: string;
  icon?: IconDef;
  iconGroup?: IconGroup;
  selected: boolean;
  itemClass?: string;
}

export interface FilterDropdownSection {
  key: string;
  title: string;
  icon: IconDef;
  iconGroup?: IconGroup;
  mode: 'single' | 'multi';
  options: FilterDropdownOption[];
  activeCount?: number;
  hint?: string;
  hintActive?: boolean;
  defaultExpanded?: boolean;
  allowToggleAll?: boolean;
}

const DEFAULT_FILTER_MENU_WIDTH_PX = 240;
const DEFAULT_FILTER_MENU_HEIGHT_PX = 260;
const FILTER_MENU_OFFSET_PX = 6;
const FILTER_MENU_VIEWPORT_PADDING_PX = 8;

const props = withDefaults(
  defineProps<{
    sections: FilterDropdownSection[];
    activeCount?: number;
    icon?: IconDef;
    label?: string;
    resetLabel?: string;
    align?: 'left' | 'right';
    buttonVariant?:
      'ghost' | 'secondary' | 'tonal' | 'danger' | 'primary' | 'overlay' | 'floating' | 'glass';
    buttonShape?: 'squircle' | 'circle';
    buttonClass?: string;
    menuClass?: string;
    wide?: boolean;
  }>(),
  {
    activeCount: 0,
    icon: () => ACTION_ICONS.filterSettings,
    label: 'Filtern',
    resetLabel: 'Filter zurücksetzen',
    align: 'right',
    buttonVariant: 'ghost',
    buttonShape: 'squircle',
    buttonClass: undefined,
    menuClass: undefined,
    wide: false,
  }
);

const emit = defineEmits<{
  (e: 'open'): void;
  (e: 'select', payload: { sectionKey: string; value: string }): void;
  (e: 'toggle-section-all', sectionKey: string): void;
  (e: 'reset'): void;
}>();

const filterMenuOpen = ref(false);
const filterBtnRef = ref<HTMLElement | ComponentPublicInstance | null>(null);
const filterMenuRef = ref<InstanceType<typeof PickerMenu> | ComponentPublicInstance | null>(null);
const filterMenuStyle = ref<PopoverPositionResult>({
  top: '0px',
  left: '0px',
  maxHeight: 'calc(100dvh - 16px)',
});
let stopObserveFilterMenu: (() => void) | null = null;

function createInitialOpenSections(sections: FilterDropdownSection[]): Record<string, boolean> {
  const initial: Record<string, boolean> = {};

  for (const section of sections) {
    initial[section.key] = Boolean(section.defaultExpanded) || (section.activeCount ?? 0) > 0;
  }

  return initial;
}

const openSections = ref<Record<string, boolean>>(createInitialOpenSections(props.sections));

watch(
  () => props.sections,
  (sections) => {
    for (const section of sections) {
      if (!(section.key in openSections.value)) {
        openSections.value[section.key] =
          Boolean(section.defaultExpanded) || (section.activeCount ?? 0) > 0;
      } else if ((section.activeCount ?? 0) > 0) {
        openSections.value[section.key] = true;
      }
    }
  },
  { deep: true }
);

function isSectionOpen(key: string): boolean {
  return Boolean(openSections.value[key]);
}

function toggleSection(key: string) {
  openSections.value[key] = !openSections.value[key];
}

const triggerLabel = computed(() =>
  props.activeCount > 0 ? `${props.label} (${props.activeCount} aktiv)` : props.label
);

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
  const rawEl = menuInstance?.el ?? menuInstance?.$el;

  return rawEl instanceof HTMLElement ? rawEl : null;
}

function startFilterMenuObserver(fallbackTarget?: HTMLElement | null) {
  stopObserveFilterMenu?.();
  stopObserveFilterMenu = observePopoverPosition({
    getTrigger: () => resolveTriggerEl(fallbackTarget),
    getMenu: resolveMenuEl,
    menuWidth: DEFAULT_FILTER_MENU_WIDTH_PX,
    menuHeight: DEFAULT_FILTER_MENU_HEIGHT_PX,
    align: props.align,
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

    for (const section of props.sections) {
      if ((section.activeCount ?? 0) > 0) {
        openSections.value[section.key] = true;
      }
    }

    startFilterMenuObserver(target);
    emit('open');
    filterMenuOpen.value = true;
    nextTick(() => startFilterMenuObserver(target));
  } else {
    filterMenuOpen.value = false;
  }
}

defineExpose({
  close: () => {
    filterMenuOpen.value = false;
  },
  open: (event?: MouseEvent) => {
    if (!filterMenuOpen.value) {
      toggleFilterMenu(event);
    }
  },
});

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
</script>

<template>
  <div class="dropdown filter-dropdown">
    <IconButton
      ref="filterBtnRef"
      :variant="buttonVariant"
      :shape="buttonShape"
      :active="activeCount > 0"
      :badge="activeCount > 0 ? activeCount : undefined"
      :icon="icon"
      :title="triggerLabel"
      :aria-label="triggerLabel"
      :class="buttonClass ? buttonClass : 'bar-icon-btn'"
      @click="toggleFilterMenu($event)"
    />

    <Teleport to="body">
      <PickerMenu
        :open="filterMenuOpen"
        ref="filterMenuRef"
        :wide="wide"
        :class="['filter-popover-menu', menuClass]"
        :origin="align === 'left' ? 'top-left' : 'top-right'"
        :style="filterMenuStyle"
        @close="filterMenuOpen = false"
      >
        <slot name="header" />

        <div v-for="section in sections" :key="section.key" class="popover-section">
          <Button
            variant="ghost"
            size="sm"
            class="popover-section-header popover-section-toggle"
            :aria-expanded="isSectionOpen(section.key)"
            @click="toggleSection(section.key)"
          >
            <AppIcon
              :icon="section.icon"
              :group="section.iconGroup ?? 'actions'"
              :size="13"
              class="section-icon"
            />
            <span class="popover-section-title">{{ section.title }}</span>
            <span
              v-if="section.hint"
              class="popover-section-hint"
              :class="{ 'is-active': section.hintActive }"
            >
              {{ section.hint }}
            </span>
            <Badge
              v-if="(section.activeCount ?? 0) > 0"
              variant="primary"
              class="section-active-badge"
            >
              {{ section.activeCount }}
            </Badge>
            <AppIcon
              :icon="ACTION_ICONS.chevronDown"
              group="actions"
              :size="13"
              class="section-chevron"
              :class="{ 'is-open': isSectionOpen(section.key) }"
            />
          </Button>
          <Accordion
            :expanded="isSectionOpen(section.key)"
            stagger
            inner-class="popover-options-list"
          >
            <Button
              v-if="
                section.mode === 'multi' && section.allowToggleAll && section.options.length > 1
              "
              type="button"
              variant="ghost"
              size="xs"
              class="section-toggle-all-btn"
              @click="emit('toggle-section-all', section.key)"
            >
              {{
                section.options.every((opt) => opt.selected) ? 'Alle abwählen' : 'Alle auswählen'
              }}
            </Button>
            <template v-for="option in section.options" :key="option.value">
              <DropdownMenuItem
                v-if="section.mode === 'multi'"
                multiselect
                :class="option.itemClass"
                :icon="option.icon"
                :icon-group="option.iconGroup"
                :label="option.label"
                :checked="option.selected"
                @update:checked="emit('select', { sectionKey: section.key, value: option.value })"
              />
              <DropdownMenuItem
                v-else
                :class="option.itemClass"
                :icon="option.icon"
                :icon-group="option.iconGroup"
                :label="option.label"
                :active="option.selected"
                :trailing-icon="option.selected ? ACTION_ICONS.done : undefined"
                trailing-icon-group="actions"
                :trailing-icon-size="14"
                @click="emit('select', { sectionKey: section.key, value: option.value })"
              />
            </template>
          </Accordion>
        </div>

        <div v-if="activeCount > 0" class="popover-footer">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            :icon="ACTION_ICONS.refresh"
            class="clear-filters-btn"
            @click="emit('reset')"
          >
            <span>{{ resetLabel }}</span>
          </Button>
        </div>
      </PickerMenu>
    </Teleport>
  </div>
</template>

<style lang="scss" scoped>
.dropdown {
  position: relative;
}

.bar-icon-btn {
  @include touch-target($expand: true);
  position: relative;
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
  transition: var(--transition-caret, transform 0.32s cubic-bezier(0.34, 1.4, 0.64, 1));
}

.section-chevron.is-open {
  transform: rotate(180deg);
}

@media (prefers-reduced-motion: reduce) {
  .section-chevron {
    transition: none !important;
  }
}

.section-toggle-all-btn {
  align-self: flex-start;
  margin-bottom: var(--space-2xs);
  padding: var(--space-2xs) var(--space-sm);
  font-size: var(--font-size-xs);
  font-weight: 600;
  color: var(--color-text-muted);
}

@include can-hover {
  .section-toggle-all-btn:hover:not(:disabled) {
    color: var(--color-primary);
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
