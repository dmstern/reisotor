<script setup lang="ts">
import { computed } from 'vue';
import { useUiSettingsStore, type GlassStyle, computeGlassCssValues } from '../stores/uiSettings';
import SegmentedToggle from './SegmentedToggle.vue';
import AppIcon from './AppIcon.vue';
import Card from './primitives/Card.vue';
import SettingsCardHeader from './settings/SettingsCardHeader.vue';
import { SECTION_ICON_DEFS } from '../utils/sectionIcons';

const uiSettings = useUiSettingsStore();

const GLASS_OPTIONS = [
  { value: 'glass', label: 'Glass' },
  { value: 'frosted', label: 'Frosted' },
  { value: 'opaque', label: 'Solide' },
];

function selectPreset(val: string) {
  uiSettings.glassStyle = val as GlassStyle;
}

const isDefault = computed(() => uiSettings.glassStyle === 'glass');

function resetGlass() {
  selectPreset('glass');
}

const previewStyle = computed(() => {
  const { opacity, blur } = computeGlassCssValues(uiSettings.glassStyle);
  return {
    '--preview-glass-opacity': String(opacity),
    '--preview-glass-blur': `${blur}px`,
  };
});
</script>

<template>
  <Card>
    <SettingsCardHeader
      title="Glass-Effekt & Transparenz"
      show-reset
      :is-default="isDefault"
      :reset-title="isDefault ? 'Bereits auf Standard-Glas-Effekt' : 'Auf Standard zurücksetzen'"
      @reset="resetGlass"
    />
    <p class="hint">
      Passe das Erscheinungsbild der schwebenden Navigationsleiste und Overlays an. Wähle zwischen
      klassischem Glas, mattem Milchglas (Frosted) oder komplett blickdicht (Solide).
    </p>

    <div class="preset-toggle-wrap">
      <SegmentedToggle
        :model-value="uiSettings.glassStyle"
        :options="GLASS_OPTIONS"
        @update:model-value="selectPreset"
      />
    </div>

    <div class="preview-stage">
      <div class="preview-bg-content">
        <div class="bg-row header-row">
          <span class="preview-badge">Sommerurlaub 2026</span>
          <span class="preview-tag success">28°C Sonnig</span>
        </div>
        <div class="bg-row underlay-row">
          <span>Strandpromenade · Trattoria Bella · Altstadt-Tour</span>
        </div>
      </div>

      <div class="preview-glass-pill" :style="previewStyle">
        <div class="preview-pill-item active">
          <AppIcon :icon="SECTION_ICON_DEFS.dashboard" :size="18" group="navigation" />
          <span>Übersicht</span>
        </div>
        <div class="preview-pill-item">
          <AppIcon :icon="SECTION_ICON_DEFS.todo" :size="18" group="navigation" />
          <span>Listen</span>
        </div>
        <div class="preview-pill-item">
          <AppIcon :icon="SECTION_ICON_DEFS.budget" :size="18" group="navigation" />
          <span>Budget</span>
        </div>
      </div>
    </div>
  </Card>
</template>

<style scoped lang="scss">
.preview-stage {
  position: relative;
  margin-top: var(--space-lg);
  padding: var(--space-lg);
  border-radius: var(--radius-md-squircle);
  corner-shape: squircle;
  background: linear-gradient(135deg, #fef3c7 0%, #dbeafe 50%, #fce7f3 100%);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
  gap: 0;
}

:root[data-theme='dark'] .preview-stage {
  background: linear-gradient(135deg, #2a2115 0%, #17253d 50%, #2b172a 100%);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .preview-stage {
    background: linear-gradient(135deg, #2a2115 0%, #17253d 50%, #2b172a 100%);
  }
}

.preview-bg-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-sm);
  width: 100%;
  font-size: var(--font-size-sm);
  font-weight: 500;
  color: var(--color-text);
  text-align: center;
  pointer-events: none;
  user-select: none;
}

.bg-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-sm);
  flex-wrap: wrap;
  line-height: var(--line-height-snug);
}

.underlay-row {
  font-weight: 600;
  color: var(--color-primary-dark);
  font-size: var(--font-size-sm);
}

.preview-tag {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
  padding: var(--space-2xs) var(--space-sm);
  border-radius: var(--radius-pill);
  font-size: var(--font-size-xs);
  font-weight: 700;
}

.preview-tag.success {
  background: #dcfce7;
  color: #166534;
}

.preview-badge {
  background: #e0f2fe;
  color: #075985;
  padding: var(--space-2xs) var(--space-sm);
  border-radius: var(--radius-pill);
  font-size: var(--font-size-xs);
  font-weight: 700;
}

.preview-glass-pill {
  position: relative;
  z-index: 2;
  margin-top: -12px;
  display: flex;
  align-items: center;
  gap: var(--space-xl);
  padding: var(--space-sm) var(--space-xl);
  border-radius: var(--radius-pill);
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.18);
  background: rgb(255 255 255 / var(--preview-glass-opacity, 0.42));
  border: 1px solid rgb(232 226 217 / calc(var(--preview-glass-opacity, 0.42) * 0.9));
  backdrop-filter: blur(var(--preview-glass-blur, 6px)) saturate(180%);
  transition:
    background 0.2s ease,
    border-color 0.2s ease,
    backdrop-filter 0.2s ease;
  white-space: nowrap;
}

:root[data-theme='dark'] .preview-glass-pill,
[data-theme='dark'] .preview-glass-pill {
  background: rgb(35 34 32 / var(--preview-glass-opacity, 0.42));
  border-color: rgb(56 53 47 / calc(var(--preview-glass-opacity, 0.42) * 0.9));
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .preview-glass-pill {
    background: rgb(35 34 32 / var(--preview-glass-opacity, 0.42));
    border-color: rgb(56 53 47 / calc(var(--preview-glass-opacity, 0.42) * 0.9));
  }
}

.preview-pill-item {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  font-size: var(--font-size-sm);
  font-weight: 600;
  color: var(--color-text-muted);
}

.preview-pill-item.active {
  color: var(--color-primary);
}

@include container-app-main-down('mobile') {
  .preview-glass-pill {
    gap: var(--space-md);
    padding: var(--space-xs) var(--space-md);
    max-width: calc(100% - var(--space-md));
  }

  .preview-pill-item {
    gap: var(--space-xs);
    font-size: var(--font-size-xs);
  }
}
</style>
