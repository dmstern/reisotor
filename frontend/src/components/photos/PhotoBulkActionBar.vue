<script setup lang="ts">
import { onBeforeUnmount, onBeforeUpdate, onUpdated, ref } from 'vue';
import { ACTION_ICONS } from '../../utils/actionIcons';
import Button from '../primitives/Button.vue';
import IconButton from '../primitives/IconButton.vue';

const MIN_SIZE_DELTA_PX = 1;
const SIZE_TRANSITION_DURATION_MS = 340;
const SIZE_TRANSITION_EASING = 'cubic-bezier(0.16, 1, 0.3, 1)';
const CENTER_DIVISOR = 2;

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
const contentRef = ref<HTMLElement | null>(null);
let pendingPrevRect: DOMRect | null = null;
let pendingChildRects = new Map<string, DOMRect>();
let activeAnims: Animation[] = [];
let animToken = 0;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function resetLockedStyles() {
  if (barRef.value) {
    barRef.value.style.overflow = '';
  }

  if (contentRef.value) {
    contentRef.value.style.width = '';
    contentRef.value.style.flexShrink = '';
  }
}

function cancelSizeAnimation() {
  animToken += 1;

  if (activeAnims.length > 0) {
    const anims = activeAnims;
    activeAnims = [];

    for (const anim of anims) {
      anim.cancel();
    }
  }

  resetLockedStyles();
}

function collectFlipRects(root: HTMLElement): Map<string, DOMRect> {
  const map = new Map<string, DOMRect>();

  for (const node of root.querySelectorAll<HTMLElement>('[data-flip-key]')) {
    const key = node.dataset.flipKey;

    if (key) {
      map.set(key, node.getBoundingClientRect());
    }
  }

  return map;
}

function animateFlipChildren(
  root: HTMLElement,
  prevRects: Map<string, DOMRect>,
  nextRects: Map<string, DOMRect>,
  options: KeyframeAnimationOptions
): Animation[] {
  const created: Animation[] = [];

  for (const node of root.querySelectorAll<HTMLElement>('[data-flip-key]')) {
    const key = node.dataset.flipKey;

    if (!key) {
      continue;
    }

    const next = nextRects.get(key);

    if (!next) {
      continue;
    }

    const prev = prevRects.get(key);

    if (!prev) {
      created.push(
        node.animate(
          [
            { opacity: 0, transform: 'scale(0.92)' },
            { opacity: 1, transform: 'scale(1)' },
          ],
          options
        )
      );
      continue;
    }

    const dx = prev.left + prev.width / CENTER_DIVISOR - (next.left + next.width / CENTER_DIVISOR);
    const dy = prev.top + prev.height / CENTER_DIVISOR - (next.top + next.height / CENTER_DIVISOR);

    if (Math.abs(dx) < MIN_SIZE_DELTA_PX && Math.abs(dy) < MIN_SIZE_DELTA_PX) {
      continue;
    }

    created.push(
      node.animate(
        [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }],
        options
      )
    );
  }

  return created;
}

onBeforeUpdate(() => {
  if (props.selectedCount <= 0 || !barRef.value || prefersReducedMotion()) {
    pendingPrevRect = null;
    pendingChildRects.clear();
    return;
  }

  pendingPrevRect = barRef.value.getBoundingClientRect();
  pendingChildRects = collectFlipRects(barRef.value);
});

onUpdated(() => {
  const prevRect = pendingPrevRect;
  const prevChildRects = pendingChildRects;
  pendingPrevRect = null;
  pendingChildRects = new Map();

  const el = barRef.value;
  const contentEl = contentRef.value;

  if (!el || !contentEl || props.selectedCount <= 0) {
    cancelSizeAnimation();
    return;
  }

  if (!prevRect || prefersReducedMotion() || typeof el.animate !== 'function') {
    return;
  }

  cancelSizeAnimation();
  const nextRect = el.getBoundingClientRect();
  const nextContentWidth = contentEl.getBoundingClientRect().width;
  const nextChildRects = collectFlipRects(el);
  const widthDelta = Math.abs(nextRect.width - prevRect.width);
  const heightDelta = Math.abs(nextRect.height - prevRect.height);
  const sizeChanged = widthDelta >= MIN_SIZE_DELTA_PX || heightDelta >= MIN_SIZE_DELTA_PX;
  const animOptions: KeyframeAnimationOptions = {
    duration: SIZE_TRANSITION_DURATION_MS,
    easing: SIZE_TRANSITION_EASING,
  };
  const created: Animation[] = [];
  let barAnim: Animation | null = null;

  if (sizeChanged) {
    contentEl.style.width = `${nextContentWidth}px`;
    contentEl.style.flexShrink = '0';
    el.style.overflow = 'hidden';
    barAnim = el.animate(
      [
        { width: `${prevRect.width}px`, height: `${prevRect.height}px` },
        { width: `${nextRect.width}px`, height: `${nextRect.height}px` },
      ],
      animOptions
    );
    created.push(barAnim);
  }

  created.push(...animateFlipChildren(el, prevChildRects, nextChildRects, animOptions));

  if (created.length === 0) {
    return;
  }

  const token = animToken;
  activeAnims = created;
  const trackedAnim = barAnim ?? created[created.length - 1];

  const cleanup = () => {
    if (token !== animToken) {
      return;
    }

    activeAnims = [];
    resetLockedStyles();
  };

  trackedAnim.onfinish = cleanup;
});

onBeforeUnmount(() => {
  pendingPrevRect = null;
  pendingChildRects.clear();
  cancelSizeAnimation();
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
        <div ref="contentRef" class="bulk-content">
          <div class="bulk-info">
            <div class="bulk-info-lead" data-flip-key="info-lead">
              <IconButton
                variant="ghost"
                size="md"
                :icon="ACTION_ICONS.close"
                title="Auswahl aufheben"
                aria-label="Auswahl aufheben"
                @click="emit('clear')"
              />
              <span class="bulk-count">{{ selectedCount }} ausgewählt</span>
            </div>
            <Button
              v-if="!allFilteredSelected && filteredCount > selectedCount"
              variant="ghost"
              size="md"
              class="select-all-btn"
              data-flip-key="select-all"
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
              data-flip-key="zip"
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
              data-flip-key="mark-downloaded"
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
              data-flip-key="mark-not-downloaded"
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
              data-flip-key="guest-show"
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
              data-flip-key="guest-hide"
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
              data-flip-key="delete"
              @click="emit('delete-selected')"
            >
              Löschen
            </Button>
          </div>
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
  justify-content: center;
  align-items: flex-end;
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

.bulk-content {
  width: 100%;
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-md);
}

.bulk-info {
  flex: 1 0 auto;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-xs);
  min-width: 0;
}

.bulk-info-lead {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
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
