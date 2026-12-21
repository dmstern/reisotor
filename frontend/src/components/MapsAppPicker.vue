<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch, type ComponentPublicInstance } from 'vue';
import AppIcon from './AppIcon.vue';
import Button from './primitives/Button.vue';
import DropdownMenuItem from './primitives/DropdownMenuItem.vue';
import PickerMenu from './primitives/PickerMenu.vue';
import { ACTION_ICONS } from '../utils/actionIcons';
import { FORM_FIELD_ICONS } from '../utils/formFieldIcons';
import {
  buildAppleMapsLink,
  buildGenericMapsLink,
  buildGoogleMapsLink,
  buildOsmLink,
} from '../utils/googleMaps';
import { observePopoverPosition, type PopoverPositionResult } from '../utils/popoverPosition';

const MAPS_PICKER_MENU_WIDTH_PX = 216;
const MAPS_PICKER_MENU_HEIGHT_PX = 220;

// Eigenständige Komponente (Spot/Unterkunft/Reise): zeigt ein Auswahl-Menü der gängigen Karten-Apps.
// Nutzt Teleport nach <body> und feste Positionierung (DESIGN.md, Z-Index-Stapelung), damit
// das Menü weder von Modal.vue's overflow-y:auto noch von Card-/Akkordeon-overflow:hidden abgeschnitten wird.
const props = withDefaults(
  defineProps<{
    lat: number;
    lng: number;
    title: string;
    mapsLink?: string | null;
    variant?: 'primary' | 'secondary' | 'tonal' | 'danger' | 'ghost';
    size?: 'sm' | 'md' | 'lg';
  }>(),
  {
    mapsLink: null,
    variant: 'tonal',
    size: 'sm',
  }
);
const open = ref(false);
const buttonRef = ref<InstanceType<typeof Button> | null>(null);
const menuRef = ref<InstanceType<typeof PickerMenu> | null>(null);
const menuStyle = ref<PopoverPositionResult>({
  top: '0px',
  left: '0px',
  maxHeight: 'calc(100dvh - 16px)',
});
let stopObserveMenu: (() => void) | null = null;
let isUnmounted = false;

const genericMapsUrl = computed(() => buildGenericMapsLink(props.lat, props.lng, props.title));
const googleMapsUrl = computed(() => buildGoogleMapsLink(props.lat, props.lng));
const appleMapsUrl = computed(() => buildAppleMapsLink(props.lat, props.lng, props.title));
const OSM_DEFAULT_ZOOM = 16;
const osmUrl = computed(() => buildOsmLink(props.lat, props.lng, OSM_DEFAULT_ZOOM));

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
    menuWidth: MAPS_PICKER_MENU_WIDTH_PX,
    menuHeight: MAPS_PICKER_MENU_HEIGHT_PX,
    onUpdate: (coords) => {
      menuStyle.value = coords;
    },
  });
}

function toggle(event?: MouseEvent) {
  if (open.value) {
    open.value = false;
    return;
  }

  const target = (event?.currentTarget as HTMLElement | null) ?? null;
  startMenuObserver(target);
  open.value = true;
  nextTick(() => {
    if (open.value && !isUnmounted) {
      startMenuObserver(target);
    }
  });
}

function close() {
  open.value = false;
}

watch(open, (isOpen) => {
  if (!isOpen) {
    stopObserveMenu?.();
    stopObserveMenu = null;
  }
});

onUnmounted(() => {
  isUnmounted = true;
  stopObserveMenu?.();
  stopObserveMenu = null;
});
</script>

<template>
  <div class="maps-picker" @click.stop>
    <Button
      ref="buttonRef"
      :variant="props.variant"
      :size="props.size"
      aria-label="In Maps-App öffnen"
      title="In Maps-App öffnen"
      @click="toggle($event)"
    >
      <AppIcon :icon="ACTION_ICONS.mapsApp" :size="props.size === 'sm' ? 14 : 16" group="actions" />
      In Maps-App öffnen
    </Button>
    <Teleport to="body">
      <PickerMenu
        :open="open"
        ref="menuRef"
        class="maps-picker-menu"
        :style="menuStyle"
        @close="close"
      >
        <DropdownMenuItem
          :href="genericMapsUrl"
          :icon="ACTION_ICONS.deviceMobile"
          label="Standard-Karten-App"
          @click="close"
        />
        <DropdownMenuItem
          :href="googleMapsUrl"
          target="_blank"
          rel="noopener"
          :icon="ACTION_ICONS.googleMaps"
          label="Google Maps"
          @click="close"
        />
        <DropdownMenuItem
          :href="appleMapsUrl"
          target="_blank"
          rel="noopener"
          :icon="ACTION_ICONS.apple"
          label="Apple Maps"
          @click="close"
        />
        <DropdownMenuItem
          :href="osmUrl"
          target="_blank"
          rel="noopener"
          :icon="ACTION_ICONS.openStreetMap"
          label="OpenStreetMap"
          @click="close"
        />
        <DropdownMenuItem
          v-if="props.mapsLink"
          :href="props.mapsLink"
          target="_blank"
          rel="noopener"
          :icon="FORM_FIELD_ICONS.link"
          icon-group="formFields"
          label="Ursprünglichen Link öffnen"
          @click="close"
        />
      </PickerMenu>
    </Teleport>
  </div>
</template>

<style scoped>
.maps-picker {
  display: inline-flex;
}
</style>
