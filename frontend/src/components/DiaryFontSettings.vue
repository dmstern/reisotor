<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import {
  useUiSettingsStore,
  DIARY_FONT_OPTIONS,
  DEFAULT_DIARY_FONT,
  type DiaryFont,
} from '../stores/uiSettings';
import Card from './primitives/Card.vue';
import Badge from './primitives/Badge.vue';
import SettingsCardHeader from './settings/SettingsCardHeader.vue';

const uiSettings = useUiSettingsStore();
const fontGridRef = ref<HTMLElement | null>(null);

const isDefault = computed(() => {
  return uiSettings.diaryFont === DEFAULT_DIARY_FONT;
});

const tabbableFontId = computed<DiaryFont | undefined>(() => {
  if (DIARY_FONT_OPTIONS.some((option) => option.id === uiSettings.diaryFont)) {
    return uiSettings.diaryFont;
  }

  return DIARY_FONT_OPTIONS[0]?.id;
});

function selectFont(fontId: DiaryFont) {
  uiSettings.diaryFont = fontId;
}

function onFontKeydown(event: KeyboardEvent, index: number) {
  const count = DIARY_FONT_OPTIONS.length;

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
  const nextOption = DIARY_FONT_OPTIONS[targetIdx];

  if (!nextOption) {
    return;
  }

  selectFont(nextOption.id);
  void nextTick(() => {
    fontGridRef.value
      ?.querySelector<HTMLButtonElement>(`[data-font-id="${nextOption.id}"]`)
      ?.focus();
  });
}

function resetFont() {
  uiSettings.diaryFont = DEFAULT_DIARY_FONT;
}

const currentFont = computed(() => {
  return (
    DIARY_FONT_OPTIONS.find((option) => option.id === uiSettings.diaryFont) ?? DIARY_FONT_OPTIONS[0]
  );
});
</script>

<template>
  <Card>
    <SettingsCardHeader
      title="Tagebuch-Schriftart"
      show-reset
      :is-default="isDefault"
      :reset-title="isDefault ? 'Bereits auf Standard-Schriftart' : 'Auf Standard zurücksetzen'"
      @reset="resetFont"
    />
    <p class="hint">
      Wähle die Schriftart, in der Tagebucheinträge für deinen Account dargestellt werden.
    </p>

    <!-- Schriftarten-Auswahl -->
    <div
      ref="fontGridRef"
      class="font-options-grid"
      role="radiogroup"
      aria-label="Tagebuch-Schriftart auswählen"
    >
      <button
        v-for="(font, index) in DIARY_FONT_OPTIONS"
        :key="font.id"
        type="button"
        role="radio"
        :aria-checked="uiSettings.diaryFont === font.id"
        :tabindex="font.id === tabbableFontId ? 0 : -1"
        :data-font-id="font.id"
        class="font-option-card"
        :class="{ active: uiSettings.diaryFont === font.id }"
        @click="selectFont(font.id)"
        @keydown="onFontKeydown($event, index)"
      >
        <div class="font-option-header">
          <span class="font-name">{{ font.name }}</span>
          <Badge v-if="font.id === DEFAULT_DIARY_FONT" variant="default" size="sm">Standard</Badge>
        </div>
        <div class="font-sample" :style="{ fontFamily: font.fontFamily }">
          Liebes Reisetagebuch… ☀️
        </div>
      </button>
    </div>

    <!-- Live Vorschau -->
    <div class="preview-stage">
      <div class="diary-preview-card" :style="{ fontFamily: currentFont.fontFamily }">
        <div class="preview-entry-head">
          <span class="preview-avatar">🌅</span>
          <div class="preview-meta">
            <strong class="preview-title">Sonnenuntergang an der Klippe</strong>
            <span class="preview-date">Heute · Reisetag</span>
          </div>
        </div>
        <p class="preview-body">
          Nach einer langen Wanderung haben wir den perfekten Aussichtspunkt gefunden. Die Farben am
          Horizont waren einfach atemberaubend!
        </p>
      </div>
    </div>
  </Card>
</template>

<style scoped lang="scss">
.font-options-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 220px), 1fr));
  gap: var(--space-sm);
}

.font-option-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  text-align: left;
  padding: var(--space-lg);
  gap: var(--space-1-5);
  background: var(--color-surface);
  border: var(--border-width) solid var(--color-border-divider);
  @include concentric-child($fallback: var(--radius-md), $min: var(--radius-sm), $squircle: true);
  cursor: pointer;
  transition: all 0.15s ease;
  box-shadow: none;
}

.font-option-card:hover {
  background: var(--color-hover);
  border-color: var(--color-border-strong);
}

.font-option-card.active {
  background: var(--color-primary-tint);
  border-color: var(--color-primary);
}

.font-option-card:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
  outline-offset: var(--focus-ring-offset, 2px);
  box-shadow: var(--focus-ring-halo);
}

.font-option-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  gap: var(--space-sm);
}

.font-name {
  font-size: var(--font-size-sm);
  font-weight: 600;
  color: var(--color-text);
}

.font-sample {
  font-size: var(--font-size-md);
  color: var(--color-primary-dark);
  line-height: var(--line-height-snug);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  width: 100%;
}

.preview-stage {
  margin-top: var(--space-xl);
  padding: var(--space-lg);
  @include surface-sunken-box;
  @include concentric-parent(
    $radius: var(--radius-sm),
    $inset: var(--space-lg),
    $border: var(--border-width)
  );
}

.diary-preview-card {
  background: var(--color-surface);
  border: var(--border-width) solid var(--color-border-divider);
  @include concentric-child($fallback: var(--radius-xs), $min: var(--radius-xs));
  padding: var(--space-lg);
  transition: font-family 0.2s ease;
}

.preview-entry-head {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  margin-bottom: var(--space-sm);
}

.preview-avatar {
  font-size: var(--font-size-xl);
  line-height: var(--line-height-none);
}

.preview-meta {
  display: flex;
  flex-direction: column;
  gap: var(--space-2xs);
}

.preview-title {
  font-size: var(--font-size-lg);
  color: var(--color-primary-dark);
  line-height: var(--line-height-tight);
}

.preview-date {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  font-family: var(--font-sans);
}

.preview-body {
  margin: 0;
  font-size: var(--font-size-md);
  line-height: var(--line-height-normal);
  color: var(--color-text);
}
</style>
