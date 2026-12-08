<script setup lang="ts">
import AppIcon from '../AppIcon.vue';
import { ACTION_ICONS } from '../../utils/actionIcons';

// CheckableListItem.vue: Wiederverwendbare Primitive für abhakbare Zeilen (ToDo, Einkaufsliste, Packliste).
// Kapselt Zeilen-Layout, Trennlinien, Done-Status (Transparenz & Strikethrough), Aktionen und Echtzeit-Highlighting.
withDefaults(
  defineProps<{
    /** Ob das Listenelement als erledigt markiert ist */
    done?: boolean;
    /** Ob das Element durch Echtzeit-Sync neu hervorgehoben werden soll */
    highlighted?: boolean;
    /** Ob das Element durch Kalender-/Hash-Sprung fokussiert ist (Brand-Farbe) */
    focused?: boolean;
    /** HTML-Tag für das Container-Element (Standard: 'li') */
    tag?: string;
  }>(),
  {
    done: false,
    highlighted: false,
    focused: false,
    tag: 'li',
  }
);
</script>

<template>
  <component
    :is="tag"
    class="checkable-list-item row"
    :class="{
      'checkable-list-item--done': done,
      'row--done': done,
      'row-done': done,
      'checkable-list-item--highlighted': highlighted,
      'row--highlighted': highlighted,
      'new-highlight': highlighted,
      'checkable-list-item--focused': focused,
      'row--focused': focused,
      'is-focused': focused,
    }"
  >
    <slot />
    <!-- Sparkle-Badge für LiveSync-Updates von anderen Nutzern -->
    <span
      v-if="highlighted"
      class="list-item-sparkle"
      title="Neu von Mitreisenden hinzugefügt oder geändert"
      aria-label="Neu aktualisiert"
    >
      <AppIcon :icon="ACTION_ICONS.sparkles" :size="13" group="actions" />
    </span>
    <div v-if="$slots.actions" class="checkable-list-item__actions row-actions">
      <slot name="actions" />
    </div>
  </component>
</template>

<style lang="scss" scoped>
.checkable-list-item,
.row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-sm);
  padding: var(--space-sm) var(--space-md);
  @include divider-engraved('bottom');
  min-width: 0;
}

.checkable-list-item:last-child,
.row:last-child {
  border-bottom: none;
  box-shadow: none;
}

.checkable-list-item--done,
.row--done,
.row-done {
  opacity: 0.6;
}

.checkable-list-item--focused,
.row--focused,
.row.is-focused {
  --focus-radius: var(--radius-sm-squircle);
  position: relative;
  z-index: 2;
  border-radius: var(--focus-radius);
  corner-shape: squircle;
}

.checkable-list-item--focused::after,
.row--focused::after,
.row.is-focused::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 2;
  pointer-events: none;
  border-radius: var(--focus-radius);
  corner-shape: squircle;
  box-shadow:
    inset 0 0 0 2px var(--color-primary),
    0 4px 16px -2px color-mix(in srgb, var(--color-primary) 32%, transparent),
    0 2px 6px -1px color-mix(in srgb, var(--color-primary) 20%, transparent);
  animation: rowFocusPulse 0.9s cubic-bezier(0.16, 1, 0.3, 1);
}

@keyframes rowFocusPulse {
  0% {
    box-shadow:
      inset 0 0 0 0px var(--color-primary),
      0 0 0 0 transparent;
  }
  50% {
    box-shadow:
      inset 0 0 0 3.5px var(--color-primary),
      0 0 20px 3px color-mix(in srgb, var(--color-primary) 45%, transparent);
  }
  100% {
    box-shadow:
      inset 0 0 0 2px var(--color-primary),
      0 4px 16px -2px color-mix(in srgb, var(--color-primary) 32%, transparent),
      0 2px 6px -1px color-mix(in srgb, var(--color-primary) 20%, transparent);
  }
}

@media (prefers-reduced-motion: reduce) {
  .checkable-list-item--focused::after,
  .row--focused::after,
  .row.is-focused::after {
    animation: none;
  }
}

:deep(.checkable-list-item__title),
:deep(.row__title),
:deep(.item-title),
:deep(.title) {
  font-size: var(--font-size-md);
  line-height: var(--line-height-snug);
}

:deep(.checkable-list-item__meta),
:deep(.row__meta),
:deep(.item-meta) {
  font-size: var(--font-size-xs);
}

:deep(.checkable-list-item__subtext),
:deep(.row__subtext),
:deep(.item-subtext) {
  font-size: var(--font-size-sm);
}

:deep(input[type='checkbox']),
:deep(.ui-checkbox),
:deep(.state-toggle) {
  @include touch-target($pseudo: 'before');
  position: relative;
  width: 24px;
  height: 24px;
  min-width: 24px;
  min-height: 24px;
  border-width: 2px;
}

.checkable-list-item:focus-visible,
.row:focus-visible,
:deep(input[type='checkbox']:focus-visible),
:deep(.ui-checkbox:focus-visible),
:deep(.state-toggle:focus-visible) {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-primary));
  outline-offset: var(--focus-ring-offset, 2px);
  box-shadow: var(--focus-ring-halo);
}

:deep(.checkable-list-item__text--done),
:deep(.row__text--done),
:deep(.text-done) {
  text-decoration: line-through;
  color: var(--color-text-muted);
}

.list-item-sparkle {
  align-self: flex-start;
  height: var(--control-height-sm, 36px);
  display: inline-flex;
  align-items: center;
}

.checkable-list-item__actions,
:deep(.row-actions) {
  display: flex;
  align-items: center;
  gap: var(--space-1-5);
  flex-shrink: 0;
  margin-left: auto;
  align-self: flex-start;
  height: var(--control-height-sm, 36px);
}
</style>
