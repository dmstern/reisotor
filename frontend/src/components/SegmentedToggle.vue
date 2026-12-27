<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import AppIcon from './AppIcon.vue';
import type { IconGroup, IconStyle, IconVariant } from '../stores/iconStyle';
import type { IconDef } from '../utils/icon';

// Echter schiebender Segmented-Control (statt zweier unabhängig hervorgehobener Buttons wie
// bisher, siehe ExcursionsView.vue's Gruppieren/Sortieren-Umschalter): eine animierte Hintergrund-
// Pille gleitet zwischen den Optionen statt nur die Farbe hart umzuschalten. Die exakte Position
// und Breite wird wie bei NavBar.vue / TabBar.vue am aktiven Button gemessen, damit die Pille bei
// beliebigen Textlängen, Gaps und Auflösungen exakt zentriert hinter dem Label sitzt.
export interface SegmentedToggleOption {
  value: string;
  label: string;
  dot?: boolean;
  icon?: IconDef;
  iconGroup?: IconGroup;
  forceStyle?: IconStyle;
  forceVariant?: IconVariant;
  disabled?: boolean;
}

const props = withDefaults(
  defineProps<{
    modelValue: string;
    disabled?: boolean;
    modified?: boolean;
    size?: 'md' | 'sm';
    autoWidth?: boolean;
    // dot: optionaler roter "neu"-Punkt je Option (z. B. Spots/Touren-Umschalter in
    // ExcursionsView.vue), gleiches Aussehen wie NavBar.vue's .unseen-dot. Optional, bestehende
    // Verwendungsstellen ohne dot bleiben unverändert.
    // icon/iconGroup: optionales Icon vor dem Label (siehe utils/icon.ts) statt eines ins Label
    // eingebackenen Emoji-Zeichens - iconGroup default 'actions', da die meisten Verwendungsstellen
    // Toggle-/Filter-Buttons sind (siehe stores/iconStyle.ts's ICON_GROUP_OPTIONS).
    // forceStyle/forceVariant: optional, an das AppIcon durchgereicht (siehe dortige Props) - nötig
    // für Optionen, die IMMER eine bestimmte Darstellung zeigen sollen (z. B. IconStyleSettings.vue's
    // Emoji/Symbole- bzw. Outline/Gefüllt-Beispiel-Icons), unabhängig vom aktuell aktiven Store-Wert.
    options: SegmentedToggleOption[];
  }>(),
  {
    disabled: false,
    modified: false,
    size: 'md',
    autoWidth: false,
  }
);
const emit = defineEmits<{ (e: 'update:modelValue', value: string): void }>();

// -1 (kein Match) statt auf 0 zu klammern, wenn modelValue keiner der options entspricht (z. B.
// "individuell angepasst" bei den Push-Leveln in SettingsView.vue) - die Pille wird dann komplett
// ausgeblendet statt fälschlich unter der ersten Option zu kleben.
const activeIndex = computed(() =>
  props.options.findIndex((option) => option.value === props.modelValue)
);

const toggleEl = ref<HTMLElement | null>(null);
const thumbLeft = ref(0);
const thumbTop = ref(0);
const thumbWidth = ref(0);
const thumbHeight = ref(0);
const thumbVisible = ref(false);
let resizeObserver: ResizeObserver | null = null;

function updateThumb() {
  if (activeIndex.value === -1) {
    thumbVisible.value = false;
    return;
  }

  const activeEl = toggleEl.value?.querySelector<HTMLElement>('.segmented-option.active');

  if (!activeEl) {
    thumbVisible.value = false;
    return;
  }

  thumbLeft.value = activeEl.offsetLeft;
  thumbTop.value = activeEl.offsetTop;
  thumbWidth.value = activeEl.offsetWidth;
  thumbHeight.value = activeEl.offsetHeight;
  thumbVisible.value = true;
}

// Positioniert die Pille sofort am angeklickten Button (statt erst nach dem Re-Render des Eltern-
// Views), damit der Wechsel von jeder Option zu jeder anderen als Gleiten startet - auch dann, wenn
// der Eltern-View beim Umschalten (z. B. Spots -> Touren) schwere Inhalte neu rendert.
function onSelect(option: { value: string; disabled?: boolean }, event: MouseEvent) {
  if (props.disabled || option.disabled) {
    return;
  }

  const target = event.currentTarget as HTMLElement | null;

  if (target) {
    thumbLeft.value = target.offsetLeft;
    thumbTop.value = target.offsetTop;
    thumbWidth.value = target.offsetWidth;
    thumbHeight.value = target.offsetHeight;
    thumbVisible.value = true;
  }

  emit('update:modelValue', option.value);
}

onMounted(() => {
  updateThumb();

  if (typeof ResizeObserver !== 'undefined' && toggleEl.value) {
    resizeObserver = new ResizeObserver(() => {
      updateThumb();
    });
    resizeObserver.observe(toggleEl.value);
  }
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
});

watch(
  () => props.modelValue,
  () => nextTick(updateThumb)
);

watch(
  () => props.options,
  () => nextTick(updateThumb),
  { deep: true }
);
</script>

<template>
  <div
    ref="toggleEl"
    class="segmented-toggle"
    :class="{
      'is-disabled': disabled,
      'is-modified': modified,
      'is-sm': size === 'sm',
      'is-auto-width': autoWidth,
    }"
    :style="{ '--count': options.length, '--active-index': Math.max(0, activeIndex) }"
  >
    <span
      v-if="activeIndex !== -1"
      class="segmented-thumb"
      :class="{ 'is-visible': thumbVisible }"
      :style="
        thumbWidth > 0
          ? {
              top: '0px',
              left: '0px',
              bottom: 'auto',
              transform: `translate(${thumbLeft}px, ${thumbTop}px)`,
              width: `${thumbWidth}px`,
              height: `${thumbHeight}px`,
            }
          : undefined
      "
      aria-hidden="true"
    ></span>
    <button
      v-for="option in options"
      :key="option.value"
      type="button"
      class="segmented-option"
      :class="{
        active: option.value === modelValue,
        'is-disabled': disabled || option.disabled,
      }"
      :aria-pressed="option.value === modelValue"
      :title="option.label"
      :aria-label="option.label"
      :disabled="disabled || option.disabled"
      @click="onSelect(option, $event)"
    >
      <AppIcon
        v-if="option.icon"
        :icon="option.icon"
        :group="option.iconGroup ?? 'actions'"
        :force-style="option.forceStyle"
        :force-variant="option.forceVariant"
        :active="option.value === modelValue"
        :size="size === 'sm' ? 13 : 14"
        class="segmented-option-icon"
      />
      <span class="segmented-option-label">{{ option.label }}</span>
      <span v-if="option.dot" class="segmented-dot" aria-label="Neue Änderungen" />
    </button>
  </div>
</template>

<style scoped lang="scss">
/* Voll rund (border-radius:999px) statt Squircle - ein Segmented-Control ist konzeptionell näher an
   den anderen "vollständig runden" Pillen/Chips (siehe DESIGN.md, Abschnitt "Eckenrundung") als an
   einer Card/einem Button. --shadow-inset + --texture-grain (siehe DESIGN.md, Abschnitt "Weiches
   Material") lassen den Track wie eine leicht eingelassene Rinne wirken, in der die Pille unten
   sichtbar "liegt", statt nur eine flache zweite Fläche zu sein. */
.segmented-toggle {
  position: relative;
  display: grid;
  grid-template-columns: repeat(var(--count), minmax(0, 1fr));
  min-height: 40px;
  box-sizing: border-box;
  background-color: var(--color-control-track-bg);
  background-image: var(--texture-grain);
  background-blend-mode: overlay;
  border-radius: var(--radius-pill);
  padding: var(--space-xs);
  gap: var(--space-2xs);
  box-shadow:
    var(--shadow-inset),
    0 1px 0 var(--shadow-control-highlight);
}

.segmented-toggle.is-modified {
  @include control-modified-outline;
}

.segmented-toggle.is-sm {
  min-height: 32px;
  padding: 3px;
}

.segmented-toggle.is-sm .segmented-option {
  padding: var(--space-1) var(--space-2);
  font-size: var(--font-size-xs);
}

.segmented-toggle.is-auto-width {
  display: flex;
  align-items: stretch;
}

.segmented-toggle.is-auto-width .segmented-option {
  flex: 1 1 auto;
}

/* Gleitet per transform zum aktiven Button. Durch Messung von offsetLeft/offsetWidth (analog NavBar.vue/
   TabBar.vue) sitzt die Pille exakt zentriert hinter dem Button. Für CSS-Fallback/SSR wird die
   Spaltenberechnung unter Berücksichtigung von gap verwendet. */
.segmented-thumb {
  position: absolute;
  top: 4px;
  left: 4px;
  bottom: 4px;
  width: calc((100% - 8px - (var(--count) - 1) * 2px) / var(--count));
  background-color: var(--color-control-thumb-bg);
  background-image: var(--gradient-control-3d);
  border-radius: var(--radius-pill);
  box-shadow:
    inset 0 1px 0 var(--shadow-control-highlight),
    var(--shadow-pill-raised);
  transform: translateX(calc(var(--active-index) * (100% + 2px)));
  transition:
    transform 0.2s ease,
    width 0.2s ease,
    height 0.2s ease,
    opacity 0.15s ease;
  pointer-events: none;
  opacity: 0;
}

.segmented-thumb.is-visible {
  opacity: 1;
}

.segmented-toggle.is-disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.segmented-toggle.is-disabled .segmented-option,
.segmented-option:disabled,
.segmented-option.is-disabled {
  cursor: not-allowed;
  pointer-events: none;
}

.segmented-option {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-1);
  padding: var(--space-1-5) var(--space-md);
  border: none;
  /* Explizit zurückgesetzt statt sich auf style.css's globale button-Regel zu verlassen (#95 gab
     jedem <button> per Default einen Schatten) - hier trägt bereits .segmented-thumb den einzigen
     gewollten Schatten (--shadow-pill-raised) für die aktive Option; ein zusätzlicher Schatten auf
     JEDER Option (auch den inaktiven, gegen den flachen Track sichtbar) sah wie ein Rendering-Fehler
     aus statt einer bewusst erhobenen Pille. */
  box-shadow: none;
  background: none;
  border-radius: var(--radius-pill);
  font-size: var(--font-size-sm);
  font-weight: 600;
  line-height: var(--line-height-none);
  color: var(--color-text-muted);
  white-space: nowrap;
  cursor: pointer;
  transition: color 0.15s ease;
  min-width: 0;
}

.segmented-option:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
  outline-offset: var(--focus-ring-offset, 2px);
  box-shadow: var(--focus-ring-halo);
}

.segmented-option-icon {
  flex-shrink: 0;
}

.segmented-option-label {
  display: inline-flex;
  align-items: center;
  line-height: var(--line-height-none);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.segmented-option.active {
  color: var(--color-primary-dark);
}

.segmented-dot {
  position: absolute;
  top: -2px;
  right: -2px;
  width: 8px;
  height: 8px;
  border-radius: var(--radius-pill);
  background: var(--color-danger);
  border: 1.5px solid var(--color-surface);
}

@media (prefers-reduced-motion: reduce) {
  .segmented-thumb,
  .segmented-option {
    transition: none;
  }
}
</style>
