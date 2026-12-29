<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { ACTION_ICONS } from '../../utils/actionIcons';
import Button from '../primitives/Button.vue';
import IconButton from '../primitives/IconButton.vue';

const MIN_SIZE_DELTA_PX = 1;
const SIZE_TRANSITION_FALLBACK_MS = 420;

const props = defineProps<{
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

const barRef = ref<HTMLElement | null>(null);
let animSeq = 0;
let cleanupSizeAnim: (() => void) | null = null;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function clearSizeAnimation(resetInlineStyles = false) {
  cleanupSizeAnim?.();
  cleanupSizeAnim = null;

  if (!resetInlineStyles || !barRef.value) {
    return;
  }

  barRef.value.style.width = '';
  barRef.value.style.height = '';
  barRef.value.style.overflow = '';
  barRef.value.style.transition = '';
}

watch(
  () =>
    [
      props.selectedCount,
      props.filteredCount,
      props.allFilteredSelected,
      props.hasAnyHiddenFromGuests,
      props.hasAnyVisibleToGuests,
      props.hasAnyNotDownloaded,
      props.hasAnyDownloaded,
    ] as const,
  async ([newCount], [oldCount]) => {
    if (newCount === 0) {
      animSeq += 1;
      clearSizeAnimation(false);
      return;
    }

    if (!oldCount || oldCount <= 0 || prefersReducedMotion()) {
      return;
    }

    const el = barRef.value;

    if (!el) {
      return;
    }

    const seq = ++animSeq;
    const prevRect = el.getBoundingClientRect();
    clearSizeAnimation(false);

    await nextTick();

    if (seq !== animSeq || !barRef.value) {
      return;
    }

    const targetEl = barRef.value;
    targetEl.style.transition = 'none';
    targetEl.style.width = '';
    targetEl.style.height = '';
    targetEl.style.overflow = '';

    const nextRect = targetEl.getBoundingClientRect();
    const widthDelta = Math.abs(nextRect.width - prevRect.width);
    const heightDelta = Math.abs(nextRect.height - prevRect.height);

    if (widthDelta < MIN_SIZE_DELTA_PX && heightDelta < MIN_SIZE_DELTA_PX) {
      targetEl.style.transition = '';
      return;
    }

    targetEl.style.width = `${prevRect.width}px`;
    targetEl.style.height = `${prevRect.height}px`;
    targetEl.style.overflow = 'hidden';

    // Reflow erzwingen, damit der Browser vom Startwert aus interpoliert
    void targetEl.offsetWidth;

    targetEl.style.transition = '';
    targetEl.style.width = `${nextRect.width}px`;
    targetEl.style.height = `${nextRect.height}px`;

    const finish = () => {
      if (seq !== animSeq) {
        return;
      }

      clearSizeAnimation(true);
    };

    const onTransitionEnd = (event: TransitionEvent) => {
      if (
        event.target === targetEl &&
        (event.propertyName === 'width' || event.propertyName === 'height')
      ) {
        finish();
      }
    };

    const fallbackTimer = window.setTimeout(finish, SIZE_TRANSITION_FALLBACK_MS);
    targetEl.addEventListener('transitionend', onTransitionEnd);

    cleanupSizeAnim = () => {
      window.clearTimeout(fallbackTimer);
      targetEl.removeEventListener('transitionend', onTransitionEnd);
    };
  }
);

onBeforeUnmount(() => {
  animSeq += 1;
  clearSizeAnimation(false);
});
</script>

<template>
  <Teleport to="body">
    <Transition name="bulk-bar-slide">
      <div
        v-if="selectedCount > 0"
        ref="barRef"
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
  box-sizing: border-box;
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
  transition:
    width var(--duration-base) var(--ease-out-expo),
    height var(--duration-base) var(--ease-out-expo);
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
  .photo-bulk-bar,
  .bulk-bar-slide-enter-active,
  .bulk-bar-slide-leave-active {
    transition: none;
  }
}
</style>
