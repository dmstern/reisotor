<script setup lang="ts">
import { computed, ref, toRef } from 'vue';
import { FORM_FIELD_ICONS } from '../utils/formFieldIcons';
import { ACTION_ICONS } from '../utils/actionIcons';
import { useLocationPickerMap, OWN_LOCATION_ICON } from '../composables/useLocationPickerMap';
import AppIcon from './AppIcon.vue';
import Alert from './primitives/Alert.vue';
import Button from './primitives/Button.vue';
import IconButton from './primitives/IconButton.vue';

const DEFAULT_TRIP_CITY_ZOOM = 12;

const props = withDefaults(
  defineProps<{
    modelValue: { lat: number; lng: number } | null;
    proximityBias?: { lat: number; lng: number } | null;
  }>(),
  {
    proximityBias: null,
  }
);

const emit = defineEmits<{
  (e: 'select-coords', coords: { lat: number; lng: number }): void;
  (e: 'close'): void;
}>();

const mapEl = ref<HTMLDivElement | null>(null);
const polaroidCardEl = ref<HTMLDivElement | null>(null);
const modelValueRef = toRef(props, 'modelValue');
const proximityBiasRef = toRef(props, 'proximityBias');
const zoomRef = computed(() => (props.proximityBias ? DEFAULT_TRIP_CITY_ZOOM : undefined));

const map = useLocationPickerMap({
  mapEl,
  polaroidCardEl,
  modelValue: modelValueRef,
  proximityBias: proximityBiasRef,
  zoom: zoomRef,
  isDetailsVisible: ref(false),
  hasMediaSlot: ref(false),
  disableMobileLock: true,
  onManualCoordsSet: (coords) => {
    map.markInternalCoordChange();
    map.placeMarker(coords.lat, coords.lng);
    emit('select-coords', coords);
  },
});

const { locatingSelf, locateError, useOwnLocation } = map;
</script>

<template>
  <div class="schedule-mini-map">
    <div class="schedule-mini-map__canvas-wrap">
      <div ref="mapEl" class="schedule-mini-map__canvas" />

      <div class="schedule-mini-map__top-bar">
        <Transition name="fade">
          <div v-if="!modelValue" class="schedule-mini-map__hint">
            <AppIcon :icon="FORM_FIELD_ICONS.maps" :size="13" group="formFields" />
            <span>Tippe auf die Karte, um den Pin zu setzen</span>
          </div>
        </Transition>

        <Button
          type="button"
          variant="overlay"
          shape="pill"
          size="xs"
          class="schedule-mini-map__done-btn"
          :icon="ACTION_ICONS.done"
          @click="emit('close')"
        >
          Fertig
        </Button>
      </div>

      <IconButton
        variant="floating"
        shape="circle"
        size="sm"
        class="schedule-mini-map__locate-btn"
        :class="{ locating: locatingSelf }"
        :disabled="locatingSelf"
        title="Meinen aktuellen Standort verwenden"
        aria-label="Meinen aktuellen Standort verwenden"
        :icon="OWN_LOCATION_ICON"
        type="button"
        @click="useOwnLocation"
      />
    </div>

    <Transition name="fade">
      <Alert
        v-if="locateError"
        variant="danger"
        size="sm"
        :icon="ACTION_ICONS.mapPinExclamation"
        description="Standort konnte nicht ermittelt werden."
        class="schedule-mini-map__error"
      />
    </Transition>
  </div>
</template>

<style scoped lang="scss">
.schedule-mini-map {
  display: flex;
  flex-direction: column;
  gap: var(--space-1-5);
  width: 100%;
  min-width: 0;
}

.schedule-mini-map__canvas-wrap {
  position: relative;
  width: 100%;
}

.schedule-mini-map__canvas {
  position: relative;
  isolation: isolate;
  z-index: var(--z-canvas, 0);
  height: 220px;
  border-radius: var(--radius-sm-squircle);
  corner-shape: squircle;
  overflow: hidden;
  border: 1px solid var(--color-border-divider);
  background: var(--color-surface-sunken);
  box-shadow: none;

  @include media-down('mobile') {
    height: 200px;
  }
}

.schedule-mini-map__top-bar {
  position: absolute;
  top: var(--space-sm);
  left: var(--space-sm);
  right: var(--space-sm);
  z-index: var(--z-dropdown, 500);
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-sm);
  pointer-events: none;
}

.schedule-mini-map__hint {
  position: static;
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
  min-width: 0;
  max-width: 100%;
  padding: var(--space-xs) var(--space-md);
  border-radius: var(--radius-pill);
  background: var(--color-surface-glass);
  backdrop-filter: var(--backdrop-blur-md);
  border: 1px solid var(--color-surface-glass-border);
  box-shadow: var(--shadow-sm);
  color: var(--color-text);
  font-size: var(--font-size-xs);
  font-weight: 500;
  line-height: var(--line-height-snug);
  pointer-events: none;
}

.schedule-mini-map__done-btn {
  position: static;
  margin-left: auto;
  flex-shrink: 0;
  pointer-events: auto;
}

.schedule-mini-map__locate-btn {
  position: absolute;
  right: var(--space-sm);
  bottom: var(--space-sm);
  z-index: var(--z-dropdown, 500);
}

.schedule-mini-map__error {
  margin: 0;
}
</style>
