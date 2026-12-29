<script setup lang="ts">
import { ACTION_ICONS } from '../../utils/actionIcons';
import Button from '../primitives/Button.vue';
import IconButton from '../primitives/IconButton.vue';

defineProps<{
  selectedCount: number;
  filteredCount: number;
  allFilteredSelected: boolean;
  canDeleteSelected: boolean;
  hasAnyHiddenFromGuests: boolean;
  hasAnyVisibleToGuests: boolean;
  hasAnyNotDownloaded: boolean;
  hasAnyDownloaded: boolean;
  busy?: boolean;
  downloadingZip?: boolean;
}>();

const emit = defineEmits<{
  (e: 'clear'): void;
  (e: 'select-all-filtered'): void;
  (e: 'download-zip'): void;
  (e: 'mark-downloaded', value: boolean): void;
  (e: 'set-guest-visible', value: boolean): void;
  (e: 'delete-selected'): void;
}>();
</script>

<template>
  <Teleport to="body">
    <Transition name="bulk-bar-slide">
      <div
        v-if="selectedCount > 0"
        class="photo-bulk-bar"
        role="region"
        aria-label="Aktionen für ausgewählte Fotos"
      >
        <div class="bulk-info">
          <IconButton
            variant="ghost"
            size="md"
            :icon="ACTION_ICONS.close"
            title="Auswahl aufheben"
            aria-label="Auswahl aufheben"
            @click="emit('clear')"
          />
          <span class="bulk-count">{{ selectedCount }} ausgewählt</span>
          <Button
            v-if="!allFilteredSelected && filteredCount > selectedCount"
            variant="ghost"
            size="md"
            class="select-all-btn"
            @click="emit('select-all-filtered')"
          >
            Alle {{ filteredCount }} auswählen
          </Button>
        </div>

        <div class="bulk-actions">
          <Button
            variant="primary"
            size="md"
            :icon="ACTION_ICONS.download"
            :loading="downloadingZip"
            :disabled="busy || downloadingZip"
            @click="emit('download-zip')"
          >
            ZIP laden
          </Button>

          <Button
            v-if="hasAnyNotDownloaded"
            variant="secondary"
            size="md"
            :icon="ACTION_ICONS.done"
            :disabled="busy"
            title="Als heruntergeladen markieren"
            @click="emit('mark-downloaded', true)"
          >
            Als geladen
          </Button>
          <Button
            v-if="hasAnyDownloaded"
            variant="secondary"
            size="md"
            :icon="ACTION_ICONS.refresh"
            :disabled="busy"
            title="Download-Status zurücksetzen"
            @click="emit('mark-downloaded', false)"
          >
            Nicht geladen
          </Button>

          <Button
            v-if="hasAnyHiddenFromGuests"
            variant="tonal"
            size="md"
            :icon="ACTION_ICONS.guestVisible"
            :disabled="busy"
            @click="emit('set-guest-visible', true)"
          >
            Für Gäste freigeben
          </Button>
          <Button
            v-if="hasAnyVisibleToGuests"
            variant="secondary"
            size="md"
            :icon="ACTION_ICONS.guestHidden"
            :disabled="busy"
            @click="emit('set-guest-visible', false)"
          >
            Für Gäste ausblenden
          </Button>

          <Button
            variant="danger"
            size="md"
            :icon="ACTION_ICONS.delete"
            :disabled="busy || !canDeleteSelected"
            :title="
              canDeleteSelected
                ? 'Ausgewählte Fotos in den Papierkorb verschieben'
                : 'Nur eigene Fotos oder als Trip-Admin löschbar'
            "
            @click="emit('delete-selected')"
          >
            Löschen
          </Button>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style lang="scss" scoped>
.photo-bulk-bar {
  position: fixed;
  left: 50%;
  transform: translateX(-50%);
  bottom: calc(var(--navbar-bottom-offset, 0px) + var(--space-3));
  z-index: calc(var(--z-nav, 100) + 10);
  width: fit-content;
  max-width: min(var(--page-max-width, 1400px), calc(100vw - var(--space-4)));
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-md);
  padding: var(--space-lg);
  background: var(--color-surface-glass);
  backdrop-filter: var(--backdrop-blur-md);
  border: var(--border-width) solid var(--color-surface-glass-border);
  @include concentric-parent(
    $radius: var(--radius-lg),
    $inset: var(--space-lg),
    $border: var(--border-width)
  );
  box-shadow: var(--shadow-floating-island);
}

.bulk-info {
  flex: 1 0 auto;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-xs);
  min-width: 0;
}

.select-all-btn {
  margin-left: auto;
}

.bulk-count {
  font-size: var(--font-size-sm);
  font-weight: 700;
  color: var(--color-text);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.bulk-actions {
  flex: 1 1 auto;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-sm);
}

.bulk-actions :deep(.btn) {
  flex: 1 0 auto;
}

@include media-down('mobile') {
  .photo-bulk-bar {
    width: calc(100vw - var(--space-4));
    padding: var(--space-md);
    @include concentric-parent(
      $radius: var(--radius-lg),
      $inset: var(--space-md),
      $border: var(--border-width)
    );
  }
}

.bulk-bar-slide-enter-active,
.bulk-bar-slide-leave-active {
  transition:
    opacity var(--transition-fast),
    transform var(--transition-fast);
}

.bulk-bar-slide-enter-from,
.bulk-bar-slide-leave-to {
  opacity: 0;
  transform: translate(-50%, 12px);
}

@media (prefers-reduced-motion: reduce) {
  .bulk-bar-slide-enter-active,
  .bulk-bar-slide-leave-active {
    transition: none;
  }
}
</style>
