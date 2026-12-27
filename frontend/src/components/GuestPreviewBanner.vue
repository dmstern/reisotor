<script setup lang="ts">
import { useTripStore } from '../stores/trip';
import { ACTION_ICONS } from '../utils/actionIcons';
import AppIcon from './AppIcon.vue';
import Button from './primitives/Button.vue';

const tripStore = useTripStore();
</script>

<template>
  <div class="guest-preview-banner" role="status" aria-live="polite">
    <span class="guest-preview-text">
      <AppIcon :icon="ACTION_ICONS.show" :size="16" group="actions" />
      <span>Vorschau: Gast-Ansicht – du siehst nur für Gäste freigegebene Inhalte</span>
    </span>
    <Button
      type="button"
      variant="secondary"
      size="sm"
      class="guest-preview-exit-btn"
      @click="tripStore.exitGuestPreview()"
    >
      Vorschau beenden
    </Button>
  </div>
</template>

<style scoped>
.guest-preview-banner {
  position: relative;
  z-index: 2;
  pointer-events: auto;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  padding: var(--space-1-5) var(--space-3);
  background: var(--color-primary-tint);
  color: var(--color-primary-dark);
  font-size: var(--font-size-sm);
  text-align: center;
  border-bottom: var(--border-width) solid var(--color-primary);
}

.guest-preview-text {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1-5);
  font-weight: 500;
}

.guest-preview-exit-btn {
  font-size: var(--font-size-sm);
}
</style>
