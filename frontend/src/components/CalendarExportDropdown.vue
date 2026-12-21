<script setup lang="ts">
import { ref, computed, nextTick, watch, onUnmounted, type ComponentPublicInstance } from 'vue';
import type { CalendarEntry } from '../api/types';
import Button from './primitives/Button.vue';
import AppIcon from './AppIcon.vue';
import PickerMenu from './primitives/PickerMenu.vue';
import DropdownMenuItem from './primitives/DropdownMenuItem.vue';
import { FORM_FIELD_ICONS } from '../utils/formFieldIcons';
import { ACTION_ICONS } from '../utils/actionIcons';
import {
  calendarEventFromEntry,
  googleCalendarHref,
  outlookCalendarHref,
  triggerIcsDownload,
} from '../utils/calendarExport';
import { observePopoverPosition, type PopoverPositionResult } from '../utils/popoverPosition';

const CALENDAR_MENU_WIDTH_PX = 188;
const CALENDAR_MENU_HEIGHT_PX = 160;

const props = withDefaults(
  defineProps<{
    entry: CalendarEntry;
    variant?: 'secondary' | 'tonal' | 'ghost';
    size?: 'sm' | 'md';
    label?: string;
    showLabel?: boolean;
    title?: string;
    ariaLabel?: string;
  }>(),
  {
    variant: 'secondary',
    size: 'sm',
    label: 'In Kalender',
    showLabel: false,
    title: 'Zum eigenen Kalender hinzufügen',
    ariaLabel: 'Zum eigenen Kalender hinzufügen',
  }
);

const isOpen = ref(false);
const buttonRef = ref<InstanceType<typeof Button> | null>(null);
const menuRef = ref<InstanceType<typeof PickerMenu> | null>(null);
const pickerStyle = ref<PopoverPositionResult>({
  top: '0px',
  left: '0px',
  maxHeight: 'calc(100dvh - 16px)',
});
let stopObserveMenu: (() => void) | null = null;
let isUnmounted = false;
const eventData = computed(() => calendarEventFromEntry(props.entry));

function resolveTriggerEl(fallbackTarget?: HTMLElement | null): HTMLElement | null {
  return fallbackTarget || ((buttonRef.value?.$el as HTMLElement | undefined) ?? null);
}

function resolveMenuEl(): HTMLElement | null {
  const menuInstance = menuRef.value as
    (ComponentPublicInstance & { el?: HTMLElement | null }) | null;
  const rawEl = menuInstance?.el ?? menuInstance?.$el;

  return rawEl instanceof HTMLElement ? rawEl : null;
}

function startMenuObserver(fallbackTarget?: HTMLElement | null) {
  stopObserveMenu?.();
  stopObserveMenu = observePopoverPosition({
    getTrigger: () => resolveTriggerEl(fallbackTarget),
    getMenu: resolveMenuEl,
    menuWidth: CALENDAR_MENU_WIDTH_PX,
    menuHeight: CALENDAR_MENU_HEIGHT_PX,
    align: 'right',
    onUpdate: (coords) => {
      pickerStyle.value = coords;
    },
  });
}

watch(isOpen, (open) => {
  if (!open) {
    stopObserveMenu?.();
    stopObserveMenu = null;
  }
});

onUnmounted(() => {
  isUnmounted = true;
  stopObserveMenu?.();
  stopObserveMenu = null;
});

function togglePicker(event: MouseEvent) {
  if (isOpen.value) {
    isOpen.value = false;
    return;
  }

  const target = event.currentTarget as HTMLElement;
  startMenuObserver(target);
  isOpen.value = true;
  nextTick(() => {
    if (isOpen.value && !isUnmounted) {
      startMenuObserver(target);
    }
  });
}

function downloadIcs() {
  triggerIcsDownload(eventData.value);
  isOpen.value = false;
}
</script>

<template>
  <div class="calendar-export">
    <Button
      ref="buttonRef"
      :variant="variant"
      :size="size"
      class="calendar-btn"
      :class="[`calendar-btn--${size}`, { 'always-show-label': showLabel }]"
      :title="title"
      :aria-label="ariaLabel"
      @click.stop="togglePicker($event)"
    >
      <AppIcon :icon="FORM_FIELD_ICONS.date" :size="14" group="formFields" />
      <span class="calendar-btn-label">{{ label }}</span>
    </Button>
    <Teleport to="body">
      <PickerMenu
        :open="isOpen"
        ref="menuRef"
        class="calendar-export-menu"
        :style="pickerStyle"
        origin="top-right"
        @close="isOpen = false"
      >
        <DropdownMenuItem :icon="ACTION_ICONS.apple" label="Apple/iPhone" @click="downloadIcs" />
        <DropdownMenuItem
          :href="googleCalendarHref(eventData)"
          target="_blank"
          rel="noopener"
          :icon="ACTION_ICONS.googleCalendar"
          label="Google Kalender"
          @click="isOpen = false"
        />
        <DropdownMenuItem
          :href="outlookCalendarHref(eventData)"
          target="_blank"
          rel="noopener"
          :icon="FORM_FIELD_ICONS.email"
          icon-group="formFields"
          label="Outlook"
          @click="isOpen = false"
        />
        <DropdownMenuItem :icon="ACTION_ICONS.android" label="Android" @click="downloadIcs" />
      </PickerMenu>
    </Teleport>
  </div>
</template>

<style scoped>
.calendar-export {
  display: inline-flex;
}

.calendar-btn {
  padding: var(--space-1) var(--space-2);
  font-size: var(--font-size-xs);
  font-weight: 500;
  line-height: var(--line-height-tight);
  gap: var(--space-1);
  white-space: nowrap;
}

/* Ohne Label ist der Button quadratisch (Kantenlänge = Eingabefeld-Höhe der jeweiligen Größe). */
.calendar-btn:not(.always-show-label) {
  padding: 0;
  aspect-ratio: 1;
}

.calendar-btn--sm:not(.always-show-label) {
  width: var(--control-height-sm, 36px);
}

.calendar-btn--md:not(.always-show-label) {
  width: var(--control-height-md, 46px);
}

.calendar-btn-label {
  display: none;
}

.calendar-btn.always-show-label .calendar-btn-label {
  display: inline;
}

@container day-detail (min-width: 440px) {
  .calendar-btn:not(.always-show-label) {
    width: auto;
    aspect-ratio: auto;
    padding: var(--space-1) var(--space-2);
  }

  .calendar-btn-label {
    display: inline;
  }
}
</style>
