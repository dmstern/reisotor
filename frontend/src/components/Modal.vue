<script setup lang="ts">
// hideHeader: für DetailModal.vue, dessen Bild-Banner randlos bis ganz oben reichen soll – die
// normale .modal-head-Zeile (auch ohne title nur der Close-Button) würde dafür immer eine Lücke
// über dem Banner offen lassen, egal wie stark man das Banner selbst nach oben zieht. In dem Fall
// übernimmt der Aufrufer den Close-Button selbst (siehe DetailModal.vue).
// fullHeight: für Formulare mit einem zentralen Notiz-/Inhalts-Textfeld (Notizen, Tagebuch, Spot-/
// Touren-/Unterkunft-/Reise-Notizen), die sonst nur die feste `rows`-Zahl des Textfelds als Höhe
// bekämen – oft zu wenig Platz zum Tippen, v. a. mobil mit eingeblendeter Tastatur. Streckt den
// Dialog stattdessen auf die verfügbare Höhe; das Formular (und darin per :slotted() jedes
// textarea, siehe unten) wächst mit, alle anderen Felder behalten ihre natürliche Höhe.
import { onUnmounted, watch, useId, ref, nextTick, computed } from 'vue';
import IconButton from './primitives/IconButton.vue';
import Button from './primitives/Button.vue';
import ButtonGroup from './primitives/ButtonGroup.vue';
import { ACTION_ICONS } from '../utils/actionIcons';
import { getFocusableElements, restoreFocusSafely } from '../utils/focusManagement';
import { useModalStore } from '../stores/modal';

const ENTITY_ARTICLES: Record<string, { acc: string; dat: string }> = {
  Termin: { acc: 'diesen Termin', dat: 'diesem Termin' },
  Spot: { acc: 'diesen Spot', dat: 'diesem Spot' },
  Tour: { acc: 'diese Tour', dat: 'dieser Tour' },
  Ausgabe: { acc: 'diese Ausgabe', dat: 'dieser Ausgabe' },
  Gutschrift: { acc: 'diese Gutschrift', dat: 'dieser Gutschrift' },
  Eintrag: { acc: 'diesen Eintrag', dat: 'diesem Eintrag' },
  Notiz: { acc: 'diese Notiz', dat: 'dieser Notiz' },
  Aufgabe: { acc: 'diese Aufgabe', dat: 'dieser Aufgabe' },
  Gegenstand: { acc: 'diesen Gegenstand', dat: 'diesem Gegenstand' },
  Urlaub: { acc: 'diesen Urlaub', dat: 'diesem Urlaub' },
  Budget: { acc: 'dieses Budget', dat: 'diesem Budget' },
  Überweisung: { acc: 'diese Überweisung', dat: 'dieser Überweisung' },
  Aufzeichnung: { acc: 'diese Aufzeichnung', dat: 'dieser Aufzeichnung' },
  Weg: { acc: 'diesen Weg', dat: 'diesem Weg' },
  Kategorie: { acc: 'diese Kategorie', dat: 'dieser Kategorie' },
};

const props = withDefaults(
  defineProps<{
    modelValue: boolean;
    title?: string;
    hideHeader?: boolean;
    fullHeight?: boolean;
    ariaLabel?: string;
    size?: 'sm' | 'md' | 'lg' | 'xl';
    closable?: boolean;
    confirmClose?: boolean;
    confirmCloseMode?: 'unsaved' | 'draft';
    confirmCloseEntity?: string;
    confirmCloseTitle?: string;
    confirmCloseMessage?: string;
    confirmCloseConfirmLabel?: string;
    confirmCloseCancelLabel?: string;
  }>(),
  {
    size: 'md',
    closable: true,
    confirmClose: false,
    confirmCloseMode: 'unsaved',
    confirmCloseCancelLabel: 'Weiter bearbeiten',
  }
);
const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'discard'): void;
}>();

const modalStore = useModalStore();
const modalId = useId();
const titleId = `${modalId}-title`;
const modalRef = ref<HTMLDivElement | null>(null);
const confirmModalRef = ref<HTMLDivElement | null>(null);
const showConfirmClose = ref(false);

const resolvedConfirmTitle = computed(() => {
  if (props.confirmCloseTitle) {
    return props.confirmCloseTitle;
  }

  return props.confirmCloseMode === 'draft'
    ? 'Entwurf verwerfen?'
    : 'Ungespeicherte Änderungen verwerfen?';
});

const resolvedConfirmMessage = computed(() => {
  if (props.confirmCloseMessage) {
    return props.confirmCloseMessage;
  }

  const entity = props.confirmCloseEntity?.trim();

  if (props.confirmCloseMode === 'draft') {
    if (!entity) {
      return 'Du hast bereits Eingaben gemacht. Möchtest du den Entwurf verwerfen?';
    }

    const phrased =
      ENTITY_ARTICLES[entity]?.acc ?? (entity.startsWith('diese') ? entity : `diese(n) ${entity}`);
    return `Du hast bereits Eingaben für ${phrased} gemacht. Möchtest du den Entwurf verwerfen?`;
  }

  if (!entity) {
    return 'Du hast ungespeicherte Änderungen vorgenommen. Möchtest du sie verwerfen oder weiter bearbeiten?';
  }

  const phrased =
    ENTITY_ARTICLES[entity]?.dat ??
    (entity.startsWith('diese') ? entity : `dieser/diesem ${entity}`);
  return `Du hast ungespeicherte Änderungen an ${phrased} vorgenommen. Möchtest du sie verwerfen oder weiter bearbeiten?`;
});

const resolvedConfirmConfirmLabel = computed(() => {
  if (props.confirmCloseConfirmLabel) {
    return props.confirmCloseConfirmLabel;
  }

  return props.confirmCloseMode === 'draft' ? 'Entwurf verwerfen' : 'Änderungen verwerfen';
});

function cancelConfirmClose() {
  showConfirmClose.value = false;
}

function openConfirmClose() {
  confirmCloseReturnEl =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;
  showConfirmClose.value = true;
}

function close() {
  if (!props.closable) {
    return;
  }

  if (props.confirmClose) {
    openConfirmClose();
    return;
  }

  emit('update:modelValue', false);
}

function acceptConfirmClose() {
  showConfirmClose.value = false;
  emit('discard');
  emit('update:modelValue', false);
}

function trapFocus(e: KeyboardEvent, container: HTMLElement | null) {
  const focusables = getFocusableElements(container);

  if (focusables.length === 0) {
    container?.focus({ preventScroll: true });
    e.preventDefault();
    return;
  }

  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const active = document.activeElement as HTMLElement | null;

  if (e.shiftKey) {
    if (active === first || !container?.contains(active)) {
      last.focus();
      e.preventDefault();
    }
  } else if (active === last || !container?.contains(active)) {
    first.focus();
    e.preventDefault();
  }
}

function handleKeydown(e: KeyboardEvent) {
  if (!props.modelValue || e.defaultPrevented) {
    return;
  }

  if (e.key === 'Escape') {
    if (showConfirmClose.value) {
      e.preventDefault();
      e.stopPropagation();
      cancelConfirmClose();
      return;
    }

    if (modalStore.isTop(modalId)) {
      e.preventDefault();
      e.stopPropagation();
      close();
    }

    return;
  }

  if (e.key !== 'Tab' || !modalStore.isTop(modalId)) {
    return;
  }

  const container = showConfirmClose.value ? confirmModalRef.value : modalRef.value;
  trapFocus(e, container);
}

let isRegistered = false;
let previouslyFocusedElement: HTMLElement | null = null;
let confirmCloseReturnEl: HTMLElement | null = null;

const modalBodyRef = ref<HTMLDivElement | null>(null);
const topFadeRef = ref<HTMLDivElement | null>(null);
const bottomFadeRef = ref<HTMLDivElement | null>(null);

let resizeObserver: ResizeObserver | null = null;
let mutationObserver: MutationObserver | null = null;

function getScrollElement(): HTMLElement | null {
  if (!modalRef.value) {
    return null;
  }

  return modalBodyRef.value || modalRef.value.querySelector<HTMLElement>('.modal-body');
}

function updateScrollState() {
  const modalEl = modalRef.value;

  if (!modalEl) {
    return;
  }

  const el = getScrollElement();

  if (!el) {
    modalEl.classList.remove('can-scroll-up', 'can-scroll-down', 'has-actions-row');
    topFadeRef.value?.classList.remove('is-visible');
    bottomFadeRef.value?.classList.remove('is-visible');
    return;
  }

  const canUp = el.scrollTop > 2;
  const canDown = el.scrollTop + el.clientHeight < el.scrollHeight - 2;
  const hasActions = Boolean(modalEl.querySelector('.actions-row'));

  modalEl.classList.toggle('can-scroll-up', canUp);
  modalEl.classList.toggle('can-scroll-down', canDown);
  modalEl.classList.toggle('has-actions-row', hasActions);

  topFadeRef.value?.classList.toggle('is-visible', canUp);
  bottomFadeRef.value?.classList.toggle('is-visible', canDown);
}

function onScroll(e: Event) {
  const target = e.target as HTMLElement | null;
  const scrollEl = getScrollElement();

  if (
    target === scrollEl ||
    target === modalBodyRef.value ||
    target === modalRef.value ||
    modalRef.value?.contains(target as Node)
  ) {
    updateScrollState();
  }
}

function setupScrollObservers() {
  cleanupScrollObservers();

  if (!modalRef.value) {
    return;
  }

  modalRef.value.addEventListener('scroll', onScroll, { capture: true, passive: true });
  window.addEventListener('resize', updateScrollState, { passive: true });

  const scrollEl = getScrollElement();

  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      updateScrollState();
    });

    if (scrollEl) {
      resizeObserver.observe(scrollEl);

      for (const child of scrollEl.children) {
        resizeObserver.observe(child);
      }
    }

    if (modalBodyRef.value && modalBodyRef.value !== scrollEl) {
      resizeObserver.observe(modalBodyRef.value);
    }

    if (modalRef.value && modalRef.value !== scrollEl) {
      resizeObserver.observe(modalRef.value);
    }
  }

  if (typeof MutationObserver !== 'undefined') {
    const observeTarget = scrollEl || modalBodyRef.value || modalRef.value;

    if (observeTarget) {
      mutationObserver = new MutationObserver(() => {
        updateScrollState();

        if (resizeObserver && scrollEl) {
          for (const child of scrollEl.children) {
            resizeObserver.observe(child);
          }
        }
      });
      mutationObserver.observe(observeTarget, { childList: true, subtree: true });
    }
  }

  updateScrollState();
}

function cleanupScrollObservers() {
  if (modalRef.value) {
    modalRef.value.removeEventListener('scroll', onScroll, { capture: true });
    modalRef.value.classList.remove('can-scroll-up', 'can-scroll-down', 'has-actions-row');
  }

  window.removeEventListener('resize', updateScrollState);
  resizeObserver?.disconnect();
  resizeObserver = null;
  mutationObserver?.disconnect();
  mutationObserver = null;
  topFadeRef.value?.classList.remove('is-visible');
  bottomFadeRef.value?.classList.remove('is-visible');
}

function shouldRestoreFocusOnClose(
  wasInsideModalOrBody: boolean,
  modalEl: HTMLElement | null,
  confirmModalEl: HTMLElement | null
): boolean {
  if (!wasInsideModalOrBody) {
    return false;
  }

  const active = document.activeElement as HTMLElement | null;

  if (!active || active === document.body || active === document.documentElement) {
    return true;
  }

  return Boolean(modalEl?.contains(active) || confirmModalEl?.contains(active));
}

watch(
  () => props.modelValue,
  (open) => {
    if (open) {
      if (typeof window === 'undefined' || typeof document === 'undefined') {
        return;
      }

      if (!isRegistered) {
        isRegistered = true;
        previouslyFocusedElement =
          document.activeElement instanceof HTMLElement ? document.activeElement : null;
        modalStore.register(modalId);
        window.addEventListener('keydown', handleKeydown);
        nextTick(() => {
          // Falls ein Popover-Menü das Modal geöffnet hat und inzwischen ungemountet wurde,
          // hat das Popover den Fokus ggf. bereits auf seinen Trigger zurückgelegt.
          if (
            previouslyFocusedElement &&
            !previouslyFocusedElement.isConnected &&
            document.activeElement instanceof HTMLElement &&
            document.activeElement !== document.body &&
            !modalRef.value?.contains(document.activeElement)
          ) {
            previouslyFocusedElement = document.activeElement;
          }

          const focusables = getFocusableElements(modalRef.value);

          if (focusables.length > 0) {
            focusables[0].focus({ preventScroll: true });
          } else {
            modalRef.value?.focus({ preventScroll: true });
          }

          setupScrollObservers();
          requestAnimationFrame(updateScrollState);
        });
      }
    } else {
      showConfirmClose.value = false;
      confirmCloseReturnEl = null;

      if (!isRegistered) {
        return;
      }

      if (typeof window === 'undefined' || typeof document === 'undefined') {
        isRegistered = false;
        modalStore.unregister(modalId);
        cleanupScrollObservers();
        return;
      }

      const modalElBeforeClose = modalRef.value;
      const confirmModalElBeforeClose = confirmModalRef.value;
      const activeBeforeClose = document.activeElement as HTMLElement | null;
      const wasInsideModalOrBody =
        !activeBeforeClose ||
        activeBeforeClose === document.body ||
        activeBeforeClose === document.documentElement ||
        Boolean(
          modalElBeforeClose?.contains(activeBeforeClose) ||
          confirmModalElBeforeClose?.contains(activeBeforeClose)
        );

      isRegistered = false;
      window.removeEventListener('keydown', handleKeydown);
      modalStore.unregister(modalId);
      cleanupScrollObservers();

      const returnTarget = previouslyFocusedElement;
      previouslyFocusedElement = null;

      nextTick(() => {
        if (
          shouldRestoreFocusOnClose(
            wasInsideModalOrBody,
            modalElBeforeClose,
            confirmModalElBeforeClose
          )
        ) {
          restoreFocusSafely(returnTarget);
        }
      });
    }
  },
  { immediate: true }
);

watch(showConfirmClose, (isOpen) => {
  if (isOpen) {
    nextTick(() => {
      const focusables = getFocusableElements(confirmModalRef.value);

      if (focusables.length > 0) {
        focusables[0].focus({ preventScroll: true });
      } else {
        confirmModalRef.value?.focus({ preventScroll: true });
      }
    });
  } else if (props.modelValue) {
    const returnEl = confirmCloseReturnEl;
    confirmCloseReturnEl = null;
    nextTick(() => {
      if (restoreFocusSafely(returnEl)) {
        return;
      }

      const focusables = getFocusableElements(modalRef.value);

      if (focusables.length > 0) {
        focusables[0].focus({ preventScroll: true });
      } else {
        modalRef.value?.focus({ preventScroll: true });
      }
    });
  }
});

watch(
  () => props.fullHeight,
  () => {
    if (props.modelValue) {
      nextTick(() => {
        setupScrollObservers();
      });
    }
  }
);

onUnmounted(() => {
  if (isRegistered) {
    isRegistered = false;

    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      window.removeEventListener('keydown', handleKeydown);
    }

    modalStore.unregister(modalId);

    const returnTarget = previouslyFocusedElement;
    previouslyFocusedElement = null;

    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      restoreFocusSafely(returnTarget);
    }
  }

  cleanupScrollObservers();
});

const currentZIndex = computed(() => modalStore.getZIndex(modalId));
</script>

<template>
  <Teleport to="body">
    <Transition name="modal-fade">
      <!-- eslint-disable-next-line vuejs-accessibility/click-events-have-key-events, vuejs-accessibility/no-static-element-interactions -->
      <div v-if="modelValue" class="overlay" :style="{ zIndex: currentZIndex }" @click.self="close">
        <div
          ref="modalRef"
          class="modal"
          :class="[{ 'full-height': fullHeight }, `size-${size}`]"
          role="dialog"
          aria-modal="true"
          tabindex="-1"
          :aria-labelledby="(title || $slots.title) && !hideHeader ? titleId : undefined"
          :aria-label="
            (!title && !$slots.title) || hideHeader ? ariaLabel || title || 'Dialog' : undefined
          "
        >
          <div class="modal-head" v-if="!hideHeader">
            <h2 v-if="title || $slots.title" :id="titleId">
              <slot name="title">{{ title }}</slot>
            </h2>
            <div class="modal-head-actions">
              <slot name="header-actions" />
              <IconButton
                v-if="closable"
                variant="ghost"
                class="close-btn"
                :icon="ACTION_ICONS.close"
                size="md"
                title="Schließen"
                aria-label="Schließen"
                @click="close"
              />
            </div>
          </div>
          <div class="modal-body-wrap">
            <div class="modal-body" ref="modalBodyRef">
              <div class="modal-body-content">
                <slot :close="close" />
              </div>
            </div>
            <div
              ref="topFadeRef"
              class="modal-scroll-fade modal-scroll-fade--top modal-scroll-shadow--top"
              aria-hidden="true"
            />
            <div
              ref="bottomFadeRef"
              class="modal-scroll-fade modal-scroll-fade--bottom modal-scroll-shadow--bottom"
              aria-hidden="true"
            />
          </div>
        </div>
      </div>
    </Transition>
    <Transition name="modal-fade">
      <!-- eslint-disable-next-line vuejs-accessibility/click-events-have-key-events, vuejs-accessibility/no-static-element-interactions -->
      <div
        v-if="modelValue && showConfirmClose"
        class="overlay confirm-close-overlay"
        :style="{ zIndex: currentZIndex + 5 }"
        @click.self="cancelConfirmClose"
      >
        <div
          ref="confirmModalRef"
          class="modal confirm-close-dialog"
          role="alertdialog"
          aria-modal="true"
          tabindex="-1"
          :aria-labelledby="`${modalId}-confirm-title`"
        >
          <div class="modal-head">
            <h2 :id="`${modalId}-confirm-title`">
              {{ resolvedConfirmTitle }}
            </h2>
          </div>
          <div class="modal-body-wrap">
            <div class="modal-body">
              <div class="modal-body-content confirm-close-body">
                <p class="confirm-close-message">
                  {{ resolvedConfirmMessage }}
                </p>
                <ButtonGroup align="stretch" class="confirm-close-actions">
                  <Button type="button" variant="secondary" @click="cancelConfirmClose">
                    {{ confirmCloseCancelLabel || 'Weiter bearbeiten' }}
                  </Button>
                  <Button type="button" variant="danger" @click="acceptConfirmClose">
                    {{ resolvedConfirmConfirmLabel }}
                  </Button>
                </ButtonGroup>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style lang="scss" scoped>
.overlay {
  position: fixed;
  inset: 0;
  background: rgba(11, 11, 11, 0.45);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: var(--z-modal, 1000);
  /* Safe-Area-Insets (PWA auf iOS mit Dynamic Island / Notch): Ausreichend Abstand reservieren,
     damit Dialog-Header und Schließen-Button nicht im unscharfen Statusleisten-Nebel verschwinden. */
  padding: calc(var(--space-4) + env(safe-area-inset-top, 0px))
    calc(var(--space-4) + env(safe-area-inset-right, 0px))
    calc(var(--space-4) + env(safe-area-inset-bottom, 0px))
    calc(var(--space-4) + env(safe-area-inset-left, 0px));
}

.modal {
  position: relative;
  container-type: inline-size;
  container-name: modal;
  background: var(--color-surface);
  --scroll-fade-bg: var(--color-surface);
  --tab-bar-fade-bg: var(--color-surface);
  border: var(--border-width) solid var(--color-border);
  --modal-inset: var(--space-xl);
  --modal-body-bottom-pad: var(--space-lg);
  @include concentric-parent(
    $radius: var(--radius-xl),
    $inset: var(--modal-inset),
    $border: var(--border-width)
  );
  /* Symmetrischer Gesamt-Abstand unten wie seitlich:
     Desktop 8px Außen-Padding + 16px Innen-Padding in .modal-body = 24px (--space-xl);
     Mobile 4px Außen-Padding + 12px Innen-Padding in .modal-body = 16px (--space-lg).
     So bleiben Button-Schatten und Fokusringe unbeschnitten und Scrollbar/Fade-Overlay
     enden sauber oberhalb der unteren Squircle-Ecken. */
  padding: var(--modal-inset) var(--modal-inset)
    calc(var(--modal-inset) - var(--modal-body-bottom-pad));
  max-width: 480px;
  width: 100%;
  max-height: min(90vh, 100%);
  max-height: min(90dvh, 100%);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow:
    inset 0 1px 0 var(--shadow-control-highlight),
    var(--shadow-md);
  transition:
    max-width var(--duration-base) var(--ease-out),
    height 0.35s cubic-bezier(0.34, 1.2, 0.64, 1),
    max-height 0.35s ease;

  &:focus:not(:focus-visible) {
    outline: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .modal {
    transition: none;
  }
}

@include media-down('tablet-sm') {
  .overlay {
    padding-top: calc(var(--space-3) + env(safe-area-inset-top, 0px));
    padding-right: calc(var(--space-md) + env(safe-area-inset-right, 0px));
    padding-bottom: calc(var(--space-3) + env(safe-area-inset-bottom, 0px));
    padding-left: calc(var(--space-md) + env(safe-area-inset-left, 0px));
  }

  .modal {
    --modal-inset: var(--space-lg);
    --modal-body-bottom-pad: var(--space-md);
  }
}

.modal.size-sm {
  max-width: $bp-mobile-compact;
}

.modal.size-md {
  max-width: $bp-mobile;
}

.modal.size-lg {
  max-width: 720px;
}

.modal.size-xl {
  max-width: $bp-desktop-md;
}

/* Desktop-Breite für inhaltsreiche Formulare (Notizen/Tagebuch/Touren/Spots/Reise), die diese
   Variante nutzen (#88). */
@include media-up('desktop-sm') {
  .modal.full-height {
    max-width: $bp-desktop-md;
  }
}

.modal-body-wrap {
  flex: 1;
  min-width: 0;
  min-height: 0;
  /* Gleicht die 6px Fokusring-Pufferung in .modal-body horizontal aus, damit der Inhalt
     bündig zu .modal-head und symmetrisch zum Modal-Rand sitzt. */
  margin-inline: calc(var(--space-1-5) * -1);
  display: flex;
  flex-direction: column;
  position: relative;
  overflow: hidden;
}

.modal-body {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: block;
  overflow-y: auto;
  overflow-x: hidden;
  position: relative;
  /* 6px oben/seitlich für Fokus-Rahmen (5px); --modal-body-bottom-pad (16px Desktop / 12px Mobile)
     unten zusätzlich für Button-Schatten (--shadow-control: 7px, --shadow-control-hover: 11px) und
     Fokus-Rahmen am Ende des Inhalts. display: block auf dem Scroll-Container stellt sicher, dass
     padding-bottom bei Überlauf nicht von CSS-Flexbox ignoriert wird und Teil von scrollHeight bleibt. */
  padding: var(--space-1-5) var(--space-1-5) var(--modal-body-bottom-pad);
}

.modal-body-content {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 100%;
}

/* Sanfte Fade-Out-Verläufe in die Hintergrundfarbe (--color-surface) am oberen und unteren Rand,
   wenn der Inhalt scrollbar ist. Angelehnt an TabBar.vue. pointer-events: none
   sichert uneingeschränkte Klickbarkeit dahinter liegender Felder. */
.modal-scroll-fade,
.modal-scroll-shadow {
  position: absolute;
  left: 0;
  right: 0;
  height: 28px;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.2s ease;
  z-index: 25;
}

.modal-scroll-fade--top,
.modal-scroll-shadow--top {
  top: 0;
  background: linear-gradient(to bottom, var(--color-surface) 0%, transparent 100%);
}

.modal-scroll-fade--bottom,
.modal-scroll-shadow--bottom {
  bottom: 0;
  background: linear-gradient(to top, var(--color-surface) 0%, transparent 100%);
}

.modal-scroll-fade.is-visible,
.modal-scroll-shadow.is-visible {
  opacity: 1;
}

/* Slot-Inhalt gehört der aufrufenden View. Formulare füllen die verfügbare Höhe; zentrale
   Notiz-/Inhalts-Textfelder (z. B. RichTextEditor / textarea) wachsen mit. */
.modal-body-content :slotted(form) {
  display: flex;
  flex-direction: column;
  flex: 1 0 auto;
  min-width: 0;
  margin: 0;
}

.modal-body-content :slotted(*) form {
  margin: 0;
}

.modal-body-content :slotted(textarea) {
  flex: 1;
  min-height: 120px;
}

/* Aktions-Leiste ("Speichern", "Löschen" etc.) am unteren Rand scrollbarer Dialog-Formulare:
   Sitzt im normalen Inhaltsfluss am Ende des Formulars und scrollt mit dem Inhalt mit,
   sodass bei längeren Formularen die volle Dialoghöhe für Eingaben nutzbar bleibt (#550). */
.modal-body-content :slotted(form) .actions-row,
.modal-body-content :slotted(*) .actions-row,
.modal-body-content :slotted(.actions-row) {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  align-items: center;
  gap: var(--space-sm);
  margin-top: 0;
  padding-top: var(--space-lg);
  padding-bottom: 0;
  @include divider-engraved('top');
}

.modal-body-content :slotted(form) .actions-row .spacer,
.modal-body-content :slotted(*) .actions-row .spacer,
.modal-body-content :slotted(.actions-row) .spacer {
  flex: 1;
}

.modal-body-content :slotted(form) .actions-row.button-group--align-stretch,
.modal-body-content :slotted(*) .actions-row.button-group--align-stretch,
.modal-body-content :slotted(.actions-row.button-group--align-stretch) {
  justify-content: stretch;
  align-items: stretch;
}

@include container-down('modal', 'mobile-sm') {
  .modal-body-content :slotted(form) .actions-row,
  .modal-body-content :slotted(*) .actions-row,
  .modal-body-content :slotted(.actions-row) {
    flex-direction: column-reverse !important;
    align-items: stretch !important;
  }

  .modal-body-content :slotted(form) .actions-row .spacer,
  .modal-body-content :slotted(*) .actions-row .spacer,
  .modal-body-content :slotted(.actions-row) .spacer {
    display: none !important;
  }

  .modal-body-content :slotted(form) .actions-row > :not(.spacer),
  .modal-body-content :slotted(*) .actions-row > :not(.spacer),
  .modal-body-content :slotted(.actions-row) > :not(.spacer),
  .modal-body-content :slotted(form) .actions-row button,
  .modal-body-content :slotted(*) .actions-row button,
  .modal-body-content :slotted(.actions-row) button {
    width: 100% !important;
    flex: initial !important;
    min-width: 0;
  }
}

.modal-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-sm);
  margin-bottom: var(--space-lg);
}

.modal-head h2 {
  margin: 0;
  font-size: var(--font-size-lg);
  color: var(--color-primary-dark);
  min-width: 0;
}

.modal-head-actions {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  flex-shrink: 0;
}

.modal.confirm-close-dialog {
  max-width: 480px;
}

.confirm-close-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.confirm-close-message {
  margin: 0;
  font-size: var(--font-size-sm);
  line-height: var(--line-height-normal);
  color: var(--color-text-secondary);
}

.confirm-close-actions {
  display: flex;
  flex-direction: row;
  align-items: stretch;
  flex-wrap: nowrap;
  gap: var(--space-2);
  width: 100%;
  margin-top: var(--space-2);
}

.confirm-close-actions :deep(.btn),
.confirm-close-actions :deep(button) {
  flex: 1 1 0%;
  min-width: 0;
  justify-content: center;
  text-align: center;
}

@include media-down('tablet-sm') {
  .modal.confirm-close-dialog {
    max-width: 100%;
  }

  .confirm-close-actions {
    flex-direction: column;
    align-items: stretch;
    width: 100%;
  }

  .confirm-close-actions :deep(.btn),
  .confirm-close-actions :deep(button) {
    flex: initial;
    width: 100%;
    justify-content: center;
  }
}
</style>
