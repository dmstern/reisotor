<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import {
  useUiSettingsStore,
  PRIMARY_COLOR_PRESETS,
  DEFAULT_PRIMARY_COLOR,
} from '../stores/uiSettings';
import Button from './primitives/Button.vue';
import Card from './primitives/Card.vue';
import Badge from './primitives/Badge.vue';
import AppIcon from './AppIcon.vue';
import SettingsCardHeader from './settings/SettingsCardHeader.vue';
import { SECTION_ICON_DEFS } from '../utils/sectionIcons';

const uiSettings = useUiSettingsStore();
const colorGridRef = ref<HTMLElement | null>(null);

const isDefault = computed(() => {
  return uiSettings.primaryColor.toLowerCase() === DEFAULT_PRIMARY_COLOR.toLowerCase();
});

const tabbableColorHex = computed<string | undefined>(() => {
  const currentHex = uiSettings.primaryColor.toLowerCase();

  if (PRIMARY_COLOR_PRESETS.some((preset) => preset.hex.toLowerCase() === currentHex)) {
    return currentHex;
  }

  return PRIMARY_COLOR_PRESETS[0]?.hex.toLowerCase();
});

function isPresetActive(hex: string): boolean {
  return uiSettings.primaryColor.toLowerCase() === hex.toLowerCase();
}

function selectColor(hex: string) {
  uiSettings.primaryColor = hex;
}

function onColorKeydown(event: KeyboardEvent, index: number) {
  const count = PRIMARY_COLOR_PRESETS.length;

  if (count === 0) {
    return;
  }

  let targetIdx = -1;

  if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
    targetIdx = (index + 1) % count;
  } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
    targetIdx = (index - 1 + count) % count;
  } else if (event.key === 'Home') {
    targetIdx = 0;
  } else if (event.key === 'End') {
    targetIdx = count - 1;
  } else {
    return;
  }

  event.preventDefault();
  const nextPreset = PRIMARY_COLOR_PRESETS[targetIdx];

  if (!nextPreset) {
    return;
  }

  selectColor(nextPreset.hex);
  void nextTick(() => {
    colorGridRef.value
      ?.querySelector<HTMLButtonElement>(`[data-color-hex="${nextPreset.hex.toLowerCase()}"]`)
      ?.focus();
  });
}

function resetColor() {
  uiSettings.primaryColor = DEFAULT_PRIMARY_COLOR;
}
</script>

<template>
  <Card>
    <SettingsCardHeader
      title="Akzentfarbe"
      show-reset
      :is-default="isDefault"
      :reset-title="isDefault ? 'Bereits auf Standard-Farbe' : 'Auf Standard zurücksetzen'"
      @reset="resetColor"
    />
    <p class="hint">
      Wähle deine persönliche Haupt-Akzentfarbe für Buttons, aktive Toggles, Links und Icons.
    </p>

    <!-- Farbauswahl-Grid -->
    <div
      ref="colorGridRef"
      class="color-presets-grid"
      role="radiogroup"
      aria-label="Akzentfarbe auswählen"
    >
      <button
        v-for="(preset, index) in PRIMARY_COLOR_PRESETS"
        :key="preset.hex"
        type="button"
        role="radio"
        :aria-checked="isPresetActive(preset.hex)"
        :tabindex="preset.hex.toLowerCase() === tabbableColorHex ? 0 : -1"
        :data-color-hex="preset.hex.toLowerCase()"
        class="color-preset-btn"
        :class="{ active: isPresetActive(preset.hex) }"
        :style="{ '--preset-color': preset.hex }"
        :aria-label="`Akzentfarbe ${preset.name} wählen`"
        :title="preset.name"
        @click="selectColor(preset.hex)"
        @keydown="onColorKeydown($event, index)"
      >
        <span class="color-swatch"></span>
        <span class="color-name">{{ preset.name }}</span>
      </button>
    </div>

    <!-- Live Demo Vorschau -->
    <div class="color-preview-stage" inert>
      <div class="preview-header">
        <AppIcon :icon="SECTION_ICON_DEFS.dashboard" :size="20" group="navigation" />
        <span class="preview-title">Live Vorschau</span>
        <Badge variant="primary">Aktiv</Badge>
      </div>
      <div class="preview-actions">
        <Button variant="primary" size="sm">Primär-Button</Button>
        <Button variant="secondary" size="sm">Sekundär-Button</Button>
      </div>
    </div>
  </Card>
</template>

<style scoped lang="scss">
.color-presets-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
  gap: var(--space-sm);
}

.color-preset-btn {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  @include concentric-pill(var(--space-sm), var(--space-md), $circle-start: true);
  border: var(--border-width) solid var(--color-border-divider);
  background: var(--color-surface);
  cursor: pointer;
  transition:
    transform 0.15s ease,
    border-color 0.15s ease,
    box-shadow 0.15s ease;
}

.color-preset-btn:hover {
  transform: translateY(-1px);
  border-color: var(--color-border-strong);
}

.color-preset-btn.active {
  border-color: var(--color-primary);
  box-shadow: 0 0 0 2px var(--color-primary);
  background: var(--color-primary-tint);
}

.color-preset-btn:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
  outline-offset: var(--focus-ring-offset, 2px);
  box-shadow: var(--focus-ring-halo);
}

.color-swatch {
  width: 18px;
  height: 18px;
  border-radius: var(--radius-pill);
  background: var(--preset-color);
  flex-shrink: 0;
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.15);
}

:root[data-theme='dark'] .color-swatch {
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.24);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .color-swatch {
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.24);
  }
}

.color-name {
  font-size: var(--font-size-sm);
  font-weight: 600;
  color: var(--color-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.color-preview-stage {
  margin-top: var(--space-xl);
  padding: var(--space-lg);
  @include surface-sunken-box;
  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
}

.preview-header {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  color: var(--color-primary);
}

.preview-title {
  font-size: var(--font-size-sm);
  font-weight: 700;
  color: var(--color-text);
  flex: 1;
}

.preview-actions {
  display: flex;
  gap: var(--space-sm);
}
</style>
