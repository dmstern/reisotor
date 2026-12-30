<script setup lang="ts">
import { onBeforeUnmount, onBeforeUpdate, onMounted, onUpdated, ref, watch } from 'vue';
import { ACTION_ICONS } from '../../utils/actionIcons';
import { MEDIA_QUERIES } from '../../tokens/breakpoints';
import type { SheetState } from '../../composables/useBottomSheet';
import AppIcon from '../AppIcon.vue';
import BottomSheet from '../primitives/BottomSheet.vue';
import Button from '../primitives/Button.vue';
import DropdownMenu from '../primitives/DropdownMenu.vue';
import DropdownMenuItem from '../primitives/DropdownMenuItem.vue';
import IconButton from '../primitives/IconButton.vue';
import PickerMenu from '../primitives/PickerMenu.vue';

type BulkMenuKey = 'download' | 'guest';

const MIN_SIZE_DELTA_PX = 1;
const SIZE_TRANSITION_DURATION_MS = 340;
const SIZE_TRANSITION_EASING = 'cubic-bezier(0.16, 1, 0.3, 1)';
const CENTER_DIVISOR = 2;
const MOBILE_SHEET_STATES: readonly SheetState[] = ['collapsed', 'partial'];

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
  (e: 'link-selected'): void;
  (e: 'delete-selected'): void;
}>();

const isMobileDrawer = ref(
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(MEDIA_QUERIES.tabletSm).matches
    : false
);
const mobileSheetState = ref<SheetState>('collapsed');
const openMenu = ref<BulkMenuKey | null>(null);
let mobileMediaQuery: MediaQueryList | null = null;

function closeMenus() {
  openMenu.value = null;
}

function toggleMenu(key: BulkMenuKey) {
  if (props.busy) {
    return;
  }

  openMenu.value = openMenu.value === key ? null : key;
}

function onSelectMarkDownloaded(value: boolean) {
  closeMenus();
  emit('mark-downloaded', value);
}

function onSelectGuestVisible(value: boolean) {
  closeMenus();
  emit('set-guest-visible', value);
}

function onMobileQueryChange(event: MediaQueryListEvent) {
  isMobileDrawer.value = event.matches;
}

watch(
  () => props.selectedCount,
  (count, prev) => {
    if (count <= 0 || (prev ?? 0) <= 0) {
      mobileSheetState.value = 'collapsed';
      closeMenus();
    }
  }
);

watch(isMobileDrawer, () => {
  closeMenus();
});

watch(mobileSheetState, (state) => {
  if (state === 'collapsed') {
    closeMenus();
  }
});

watch(
  () => props.busy,
  (isBusy) => {
    if (isBusy) {
      closeMenus();
    }
  }
);

onMounted(() => {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return;
  }

  mobileMediaQuery = window.matchMedia(MEDIA_QUERIES.tabletSm);
  isMobileDrawer.value = mobileMediaQuery.matches;
  mobileMediaQuery.addEventListener('change', onMobileQueryChange);
});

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
  if (isMobileDrawer.value || props.selectedCount <= 0 || !barRef.value || prefersReducedMotion()) {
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

  if (isMobileDrawer.value || !el || !contentEl || props.selectedCount <= 0) {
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
  mobileMediaQuery?.removeEventListener('change', onMobileQueryChange);
  mobileMediaQuery = null;
  pendingPrevRect = null;
  pendingChildRects.clear();
  cancelSizeAnimation();
});
</script>

<template>
  <Teleport to="body">
    <Transition name="bulk-bar-slide">
      <div
        v-if="selectedCount > 0 && !isMobileDrawer"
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

            <DropdownMenu
              :open="openMenu === 'download'"
              :disabled="busy"
              aria-label="Download-Status setzen"
              aria-haspopup="menu"
              data-flip-key="mark-status"
              @toggle="toggleMenu('download')"
            >
              <template #trigger>
                <Button
                  variant="secondary"
                  size="md"
                  :icon="ACTION_ICONS.done"
                  :disabled="busy"
                  :active="openMenu === 'download'"
                  class="dropdown__button bulk-dropdown-trigger"
                  :aria-expanded="openMenu === 'download'"
                  aria-haspopup="menu"
                  @click="toggleMenu('download')"
                >
                  <span>Markieren als</span>
                  <AppIcon
                    :icon="ACTION_ICONS.chevronDown"
                    :size="14"
                    group="actions"
                    class="bulk-dropdown-caret"
                    :class="{ 'is-open': openMenu === 'download' }"
                  />
                </Button>
              </template>
              <PickerMenu
                :open="openMenu === 'download'"
                position="absolute"
                origin="bottom"
                class="bulk-dropdown-menu"
                role="menu"
                aria-label="Download-Status setzen"
                @close="closeMenus"
              >
                <DropdownMenuItem
                  label="Heruntergeladen"
                  :icon="ACTION_ICONS.done"
                  :active="!hasAnyNotDownloaded"
                  :disabled="busy || !hasAnyNotDownloaded"
                  :trailing-icon="!hasAnyNotDownloaded ? ACTION_ICONS.check : undefined"
                  role="menuitem"
                  @click="onSelectMarkDownloaded(true)"
                />
                <DropdownMenuItem
                  label="Nicht heruntergeladen"
                  :icon="ACTION_ICONS.refresh"
                  :active="!hasAnyDownloaded"
                  :disabled="busy || !hasAnyDownloaded"
                  :trailing-icon="!hasAnyDownloaded ? ACTION_ICONS.check : undefined"
                  role="menuitem"
                  @click="onSelectMarkDownloaded(false)"
                />
              </PickerMenu>
            </DropdownMenu>

            <DropdownMenu
              :open="openMenu === 'guest'"
              :disabled="busy"
              aria-label="Gast-Sichtbarkeit ändern"
              aria-haspopup="menu"
              data-flip-key="guest-visibility"
              @toggle="toggleMenu('guest')"
            >
              <template #trigger>
                <Button
                  variant="secondary"
                  size="md"
                  :icon="ACTION_ICONS.guestVisible"
                  :disabled="busy"
                  :active="openMenu === 'guest'"
                  class="dropdown__button bulk-dropdown-trigger"
                  :aria-expanded="openMenu === 'guest'"
                  aria-haspopup="menu"
                  @click="toggleMenu('guest')"
                >
                  <span>Für Gäste</span>
                  <AppIcon
                    :icon="ACTION_ICONS.chevronDown"
                    :size="14"
                    group="actions"
                    class="bulk-dropdown-caret"
                    :class="{ 'is-open': openMenu === 'guest' }"
                  />
                </Button>
              </template>
              <PickerMenu
                :open="openMenu === 'guest'"
                position="absolute"
                origin="bottom"
                class="bulk-dropdown-menu"
                role="menu"
                aria-label="Gast-Sichtbarkeit ändern"
                @close="closeMenus"
              >
                <DropdownMenuItem
                  label="Freigeben"
                  :icon="ACTION_ICONS.guestVisible"
                  :active="!hasAnyHiddenFromGuests"
                  :disabled="busy || !hasAnyHiddenFromGuests"
                  :trailing-icon="!hasAnyHiddenFromGuests ? ACTION_ICONS.check : undefined"
                  role="menuitem"
                  @click="onSelectGuestVisible(true)"
                />
                <DropdownMenuItem
                  label="Ausblenden"
                  :icon="ACTION_ICONS.guestHidden"
                  :active="!hasAnyVisibleToGuests"
                  :disabled="busy || !hasAnyVisibleToGuests"
                  :trailing-icon="!hasAnyVisibleToGuests ? ACTION_ICONS.check : undefined"
                  role="menuitem"
                  @click="onSelectGuestVisible(false)"
                />
              </PickerMenu>
            </DropdownMenu>

            <Button
              variant="secondary"
              size="md"
              :icon="ACTION_ICONS.link"
              :disabled="busy"
              data-flip-key="link"
              @click="emit('link-selected')"
            >
              Zuordnen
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

    <Transition name="bulk-sheet-slide">
      <BottomSheet
        v-if="selectedCount > 0 && isMobileDrawer"
        v-model:state="mobileSheetState"
        :states="MOBILE_SHEET_STATES"
        :fit-content="true"
        :overlay="true"
        position="fixed"
        class="photo-bulk-sheet"
        role="region"
        aria-label="Aktionen für ausgewählte Fotos"
        expand-label="Foto-Aktionen einblenden"
        collapse-label="Foto-Aktionen ausblenden"
      >
        <template #header-lead>
          <div class="bulk-mobile-header-lead">
            <IconButton
              variant="ghost"
              size="md"
              :icon="ACTION_ICONS.close"
              title="Auswahl aufheben"
              aria-label="Auswahl aufheben"
              @click="emit('clear')"
            />
            <div
              class="sheet-handle bulk-mobile-handle"
              role="separator"
              aria-orientation="horizontal"
              aria-label="Foto-Aktionen ein-/ausklappen"
            >
              <span class="bulk-count">{{ selectedCount }} ausgewählt</span>
            </div>
          </div>
        </template>

        <div class="bulk-actions-mobile">
          <Button
            v-if="!allFilteredSelected && filteredCount > selectedCount"
            variant="ghost"
            size="md"
            @click="emit('select-all-filtered')"
          >
            Alle {{ filteredCount }} auswählen
          </Button>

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

          <DropdownMenu
            :open="openMenu === 'download'"
            block
            :disabled="busy"
            aria-label="Download-Status setzen"
            aria-haspopup="menu"
            @toggle="toggleMenu('download')"
          >
            <template #trigger>
              <Button
                variant="secondary"
                size="md"
                :icon="ACTION_ICONS.done"
                :disabled="busy"
                :active="openMenu === 'download'"
                class="dropdown__button bulk-dropdown-trigger"
                :aria-expanded="openMenu === 'download'"
                aria-haspopup="menu"
                @click="toggleMenu('download')"
              >
                <span>Markieren als</span>
                <AppIcon
                  :icon="ACTION_ICONS.chevronDown"
                  :size="14"
                  group="actions"
                  class="bulk-dropdown-caret"
                  :class="{ 'is-open': openMenu === 'download' }"
                />
              </Button>
            </template>
            <PickerMenu
              :open="openMenu === 'download'"
              position="absolute"
              origin="bottom"
              class="bulk-dropdown-menu"
              role="menu"
              aria-label="Download-Status setzen"
              @close="closeMenus"
            >
              <DropdownMenuItem
                label="Heruntergeladen"
                :icon="ACTION_ICONS.done"
                :active="!hasAnyNotDownloaded"
                :disabled="busy || !hasAnyNotDownloaded"
                :trailing-icon="!hasAnyNotDownloaded ? ACTION_ICONS.check : undefined"
                role="menuitem"
                @click="onSelectMarkDownloaded(true)"
              />
              <DropdownMenuItem
                label="Nicht heruntergeladen"
                :icon="ACTION_ICONS.refresh"
                :active="!hasAnyDownloaded"
                :disabled="busy || !hasAnyDownloaded"
                :trailing-icon="!hasAnyDownloaded ? ACTION_ICONS.check : undefined"
                role="menuitem"
                @click="onSelectMarkDownloaded(false)"
              />
            </PickerMenu>
          </DropdownMenu>

          <DropdownMenu
            :open="openMenu === 'guest'"
            block
            :disabled="busy"
            aria-label="Gast-Sichtbarkeit ändern"
            aria-haspopup="menu"
            @toggle="toggleMenu('guest')"
          >
            <template #trigger>
              <Button
                variant="secondary"
                size="md"
                :icon="ACTION_ICONS.guestVisible"
                :disabled="busy"
                :active="openMenu === 'guest'"
                class="dropdown__button bulk-dropdown-trigger"
                :aria-expanded="openMenu === 'guest'"
                aria-haspopup="menu"
                @click="toggleMenu('guest')"
              >
                <span>Für Gäste</span>
                <AppIcon
                  :icon="ACTION_ICONS.chevronDown"
                  :size="14"
                  group="actions"
                  class="bulk-dropdown-caret"
                  :class="{ 'is-open': openMenu === 'guest' }"
                />
              </Button>
            </template>
            <PickerMenu
              :open="openMenu === 'guest'"
              position="absolute"
              origin="bottom"
              class="bulk-dropdown-menu"
              role="menu"
              aria-label="Gast-Sichtbarkeit ändern"
              @close="closeMenus"
            >
              <DropdownMenuItem
                label="Freigeben"
                :icon="ACTION_ICONS.guestVisible"
                :active="!hasAnyHiddenFromGuests"
                :disabled="busy || !hasAnyHiddenFromGuests"
                :trailing-icon="!hasAnyHiddenFromGuests ? ACTION_ICONS.check : undefined"
                role="menuitem"
                @click="onSelectGuestVisible(true)"
              />
              <DropdownMenuItem
                label="Ausblenden"
                :icon="ACTION_ICONS.guestHidden"
                :active="!hasAnyVisibleToGuests"
                :disabled="busy || !hasAnyVisibleToGuests"
                :trailing-icon="!hasAnyVisibleToGuests ? ACTION_ICONS.check : undefined"
                role="menuitem"
                @click="onSelectGuestVisible(false)"
              />
            </PickerMenu>
          </DropdownMenu>

          <Button
            variant="secondary"
            size="md"
            :icon="ACTION_ICONS.link"
            :disabled="busy"
            @click="emit('link-selected')"
          >
            Zuordnen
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
      </BottomSheet>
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

.bulk-actions > * {
  flex: 1 0 auto;
}

.bulk-dropdown-trigger {
  width: 100%;
}

.bulk-dropdown-caret {
  transition: transform var(--transition-fast);
}

.bulk-dropdown-caret.is-open {
  transform: rotate(180deg);
}

.bulk-dropdown-menu {
  min-width: 100%;
  box-sizing: border-box;
  white-space: nowrap;
}

.photo-bulk-sheet {
  z-index: calc(var(--z-nav, 100) + 10);
}

.bulk-mobile-header-lead {
  flex: 1 1 auto;
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  min-width: 0;
}

.bulk-mobile-handle {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  align-items: center;
  min-height: 38px;
  cursor: grab;
  touch-action: none;
  user-select: none;
}

.bulk-actions-mobile {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.bulk-actions-mobile > * {
  width: 100%;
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

.bulk-sheet-slide-enter-active,
.bulk-sheet-slide-leave-active {
  transition:
    opacity var(--transition-fast),
    transform var(--transition-fast);
}

.bulk-sheet-slide-enter-from,
.bulk-sheet-slide-leave-to {
  opacity: 0;
  transform: translateY(16px);
}

@media (prefers-reduced-motion: reduce) {
  .bulk-bar-slide-enter-active,
  .bulk-bar-slide-leave-active,
  .bulk-sheet-slide-enter-active,
  .bulk-sheet-slide-leave-active,
  .bulk-dropdown-caret {
    transition: none;
  }
}
</style>
