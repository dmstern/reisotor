<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { Attachment } from '../api/types';
import { isImage, normalizeAttachment, type AttachmentPreviewItem } from '../utils/attachment';
import { useThumbnailStackAnimation } from '../composables/useThumbnailStackAnimation';
import CornerRemoveButton from './primitives/CornerRemoveButton.vue';
import FileFormatGraphic from './primitives/FileFormatGraphic.vue';
import PolaroidStack from './primitives/PolaroidStack.vue';
import Badge from './primitives/Badge.vue';
import IconButton from './primitives/IconButton.vue';
import AppIcon from './AppIcon.vue';
import { ACTION_ICONS } from '../utils/actionIcons';
import { formatFileSize } from '../utils/fileUpload';
import {
  GUEST_VISIBILITY_GROUP_ONLY_LABEL,
  isDiaryImageGuestVisible,
} from '../utils/guestVisibility';

const props = withDefaults(
  defineProps<{
    items: (Attachment | AttachmentPreviewItem | string)[];
    editable?: boolean;
    removeTitle?: string;
    removeAriaLabel?: string;
    fanned?: boolean;
    /** Zeigt pro Foto einen Gast-Sichtbarkeits-Toggle + Overlay-Badge für ausgeblendete Fotos */
    showGuestVisibilityToggle?: boolean;
  }>(),
  {
    editable: true,
    removeTitle: 'Anhang entfernen',
    removeAriaLabel: 'Anhang entfernen',
    fanned: undefined,
    showGuestVisibilityToggle: false,
  }
);

const emit = defineEmits<{
  (e: 'click', index: number): void;
  (e: 'remove', index: number): void;
  (e: 'toggleGuestVisibility', index: number): void;
  (e: 'update:fanned', value: boolean): void;
}>();

const rootRef = ref<HTMLElement | null>(null);
const internalFanned = ref(false);

const isFanned = computed({
  get: () => (props.fanned !== undefined ? props.fanned : internalFanned.value),
  set: (val: boolean) => {
    internalFanned.value = val;
    emit('update:fanned', val);
  },
});

const normalizedList = computed(() =>
  props.items.map((item, idx) => normalizeAttachment(item, idx))
);

const { isCollapsing, expandToFanned, collapseToStacked, clearActiveAnimation } =
  useThumbnailStackAnimation({
    rootRef,
    isFanned,
    items: normalizedList,
  });

watch(
  () => props.fanned,
  (newVal) => {
    if (newVal === undefined) {
      return;
    }

    if (newVal && !isFanned.value) {
      expandToFanned();
    } else if (!newVal && isFanned.value) {
      collapseToStacked();
    }
  }
);

watch(
  () => props.items.length,
  (newLen, oldLen) => {
    if (newLen > (oldLen ?? 0)) {
      // Neu hochgeladene Dateien direkt aufgefächert anzeigen
      expandToFanned();
    } else if (newLen === 0) {
      clearActiveAnimation();
      isCollapsing.value = false;
      isFanned.value = false;
    }
  }
);

const ROTATION_0 = -2.5;
const ROTATION_2 = -1.5;
const ROTATION_3 = 2.5;
const ROTATION_4 = -2;
const ROTATION_5 = 1.8;
const ROTATIONS = [ROTATION_0, 2, ROTATION_2, ROTATION_3, ROTATION_4, ROTATION_5];

function itemRotation(index: number): number {
  return ROTATIONS[index % ROTATIONS.length];
}

const stackTooltip = computed(() => {
  const count = props.items.length;

  if (!count) {
    return '';
  }

  return `${count} ${count === 1 ? 'Anhang' : 'Anhänge'} (Klicken zum Auffächern)`;
});
</script>

<template>
  <div
    v-if="normalizedList.length"
    ref="rootRef"
    class="attachment-thumbnails"
    :class="{ 'is-collapsing': isCollapsing }"
  >
    <!-- 1. STATUS: GESTAPELT (Mini Polaroid Stack mit Büroklammer) -->
    <div v-if="!isFanned && !isCollapsing" class="thumbnails-stacked-container">
      <PolaroidStack
        :items="items"
        clipped
        size="sm"
        :title="stackTooltip"
        @click="expandToFanned"
      />
      <button
        type="button"
        class="stack-fan-pill"
        :title="stackTooltip"
        :aria-label="stackTooltip"
        @click="expandToFanned"
      >
        <span class="fan-pill-count">
          {{ items.length }} {{ items.length === 1 ? 'Anhang' : 'Anhänge' }}
        </span>
        <span class="fan-pill-action">
          <AppIcon :icon="ACTION_ICONS.chevronDown" :size="12" group="actions" />
          <span>Auffächern</span>
        </span>
      </button>
    </div>

    <!-- 2. STATUS: AUFGEFÄCHERT (Nebeneinander, leicht schräg, mit Lösch-Badges) -->
    <div v-else class="thumbnails-fanned-container">
      <div class="fanned-header-bar">
        <span class="fanned-header-count">
          {{ items.length }}
          {{ items.length === 1 ? 'Anhang aufgefächert' : 'Anhänge aufgefächert' }}
        </span>
        <button
          type="button"
          class="stack-collapse-btn"
          title="Anhänge wieder stapeln"
          aria-label="Anhänge wieder stapeln"
          @click="collapseToStacked"
        >
          <AppIcon :icon="ACTION_ICONS.chevronUp" :size="13" group="actions" />
          <span>Stapeln</span>
        </button>
      </div>

      <div class="fanned-list">
        <div
          v-for="(item, index) in normalizedList"
          :key="item.id ?? item.url ?? index"
          class="fanned-item-wrap"
          :style="{ '--item-rot': `${itemRotation(index)}deg` }"
        >
          <!-- FOTO: POLAROID-STIL -->
          <button
            v-if="isImage(item)"
            type="button"
            class="fanned-polaroid is-photo"
            :title="`${item.original_name} (Klicken für Vorschau)`"
            :aria-label="`Vorschau für ${item.original_name} anzeigen`"
            @click="emit('click', index)"
          >
            <div class="polaroid-photo-frame">
              <img
                :src="item.url"
                :alt="item.original_name"
                class="polaroid-photo"
                :class="{
                  'is-group-only': showGuestVisibilityToggle && !isDiaryImageGuestVisible(item),
                }"
                loading="lazy"
              />
              <Badge
                v-if="showGuestVisibilityToggle && !isDiaryImageGuestVisible(item)"
                variant="default"
                size="sm"
                class="polaroid-group-only-badge"
              >
                <AppIcon :icon="ACTION_ICONS.guestHidden" :size="10" group="actions" />
                <span>{{ GUEST_VISIBILITY_GROUP_ONLY_LABEL }}</span>
              </Badge>
            </div>
            <div class="polaroid-chin">
              <span class="polaroid-caption">{{ item.original_name }}</span>
            </div>
          </button>

          <!-- DOKUMENT / PDF: AUSGEDRUCKTER DIN-A4-ZETTEL -->
          <button
            v-else
            type="button"
            class="fanned-polaroid is-doc"
            :title="`${item.original_name}${item.size_bytes ? ' (' + formatFileSize(item.size_bytes) + ')' : ''} (Klicken für Vorschau)`"
            :aria-label="`Vorschau für ${item.original_name} anzeigen`"
            @click="emit('click', index)"
          >
            <div class="doc-sheet">
              <!-- Gefaltetes Eselsohr (Dog-ear) oben rechts -->
              <div class="doc-dogear" aria-hidden="true">
                <svg viewBox="0 0 8 8" fill="none" class="doc-dogear-svg">
                  <path d="M 0 0 L 8 8 H 0 Z" fill="rgba(0, 0, 0, 0.16)" />
                  <path
                    d="M 0 0 L 8 8 H 1 A 1 1 0 0 1 0 7 Z"
                    fill="#e2e8f0"
                    stroke="rgba(0, 0, 0, 0.08)"
                    stroke-width="0.5"
                  />
                </svg>
              </div>
              <div class="doc-badge-wrap">
                <FileFormatGraphic
                  :filename="item.original_name"
                  :mime-type="item.mime_type"
                  :size="26"
                />
              </div>
              <div class="doc-print-lines" aria-hidden="true">
                <span class="doc-line line-1" />
                <span class="doc-line line-2" />
                <span class="doc-line line-3" />
              </div>
              <div class="doc-footer">
                <span class="doc-title">{{ item.original_name }}</span>
              </div>
            </div>
          </button>

          <!-- Gast-Sichtbarkeits-Umschalter am Foto-Polaroid -->
          <IconButton
            v-if="showGuestVisibilityToggle && isImage(item)"
            class="guest-visibility-thumb-btn"
            variant="overlay"
            size="sm"
            shape="circle"
            :active="!isDiaryImageGuestVisible(item)"
            :icon="
              isDiaryImageGuestVisible(item) ? ACTION_ICONS.guestVisible : ACTION_ICONS.guestHidden
            "
            :title="
              isDiaryImageGuestVisible(item)
                ? 'Für Gäste sichtbar – klicken zum Ausblenden'
                : 'Nur Reisegruppe – klicken um für Gäste freizugeben'
            "
            :aria-label="
              isDiaryImageGuestVisible(item)
                ? `${item.original_name}: für Gäste ausblenden`
                : `${item.original_name}: für Gäste sichtbar machen`
            "
            :aria-pressed="!isDiaryImageGuestVisible(item)"
            @click.stop="emit('toggleGuestVisibility', index)"
          />

          <!-- Roter X-Löschen-Button am Polaroid -->
          <CornerRemoveButton
            v-if="editable"
            class="remove-thumb remove-btn"
            :title="removeTitle"
            :aria-label="removeAriaLabel"
            @click="emit('remove', index)"
          />
        </div>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.attachment-thumbnails {
  margin-top: var(--space-2);
  margin-bottom: var(--space-3);
  position: relative;
  box-sizing: border-box;
}

.attachment-thumbnails.is-collapsing {
  pointer-events: none;
}

/* ==========================================================================
   1. GESTAPELTER STATUS (Stacked Container)
   ========================================================================== */
.thumbnails-stacked-container {
  display: inline-flex;
  align-items: center;
  gap: var(--space-3);
  padding: 4px 0 6px 4px;
}

@keyframes fanPillPop {
  0% {
    opacity: 0;
    transform: translate3d(-8px, 0, 0) scale(0.92);
  }
  100% {
    opacity: 1;
    transform: translate3d(0, 0, 0) scale(1);
  }
}

.stack-fan-pill {
  @include touch-target($expand: true);
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: 6px 12px;
  background: var(--color-surface-sunken, rgba(0, 0, 0, 0.04));
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm-squircle, 8px);
  cursor: pointer;
  font: inherit;
  text-align: left;
  animation: fanPillPop 0.28s cubic-bezier(0.34, 1.35, 0.64, 1);
  transition:
    border-color 0.15s ease,
    background-color 0.15s ease,
    transform 0.12s ease;
  user-select: none;
}

@include can-hover {
  .stack-fan-pill:hover {
    border-color: var(--color-primary);
    background: var(--color-primary-tint, rgba(59, 130, 246, 0.08));
    transform: translateY(-1px);
  }
}

.stack-fan-pill:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
  outline-offset: var(--focus-ring-offset, 2px);
  box-shadow: var(--focus-ring-halo);
}

.fan-pill-count {
  font-size: var(--font-size-sm);
  font-weight: 600;
  color: var(--color-text);
  line-height: var(--line-height-tight);
}

.fan-pill-action {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: var(--font-size-xs);
  font-weight: 500;
  color: var(--color-primary);
  line-height: var(--line-height-none);
}

/* ==========================================================================
   2. AUFGEFÄCHERTER STATUS (Fanned Container)
   ========================================================================== */
.thumbnails-fanned-container {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding-top: var(--space-1);
}

.fanned-header-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.fanned-header-count {
  font-size: var(--font-size-xs);
  font-weight: 600;
  color: var(--color-text-muted);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.stack-collapse-btn {
  @include touch-target($expand: true);
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  padding: 3px 10px;
  font-size: var(--font-size-xs);
  font-weight: 500;
  color: var(--color-primary);
  background: var(--color-primary-tint, rgba(59, 130, 246, 0.1));
  border: 1px solid var(--color-primary-border, rgba(59, 130, 246, 0.2));
  border-radius: var(--radius-pill);
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    color 0.15s ease,
    transform 0.12s ease;
  user-select: none;
}

@include can-hover {
  .stack-collapse-btn:hover {
    background: var(--color-primary);
    color: var(--color-primary-contrast, #ffffff);
    transform: translateY(-1px);
  }
}

.stack-collapse-btn:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
  outline-offset: var(--focus-ring-offset, 2px);
  box-shadow: var(--focus-ring-halo);
}

.fanned-list {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-4) var(--space-3);
  padding: 8px 6px 12px 6px;
}

.fanned-item-wrap {
  position: relative;
  transform: rotate(var(--item-rot, 0deg));
  transform-origin: center bottom;
  transition:
    transform 0.22s cubic-bezier(0.34, 1.4, 0.64, 1),
    z-index 0.2s ease;
}

@include can-hover {
  .fanned-item-wrap:hover {
    transform: rotate(var(--item-rot, 0deg)) scale(1.08) translateY(-3px);
    z-index: 10;
  }

  .fanned-item-wrap:hover .fanned-polaroid {
    box-shadow:
      0 8px 18px rgba(0, 0, 0, 0.22),
      0 2px 6px rgba(0, 0, 0, 0.14);
  }
}

/* Basis-Stile für beide Karten-Typen */
.fanned-polaroid {
  padding: 0;
  margin: 0;
  border: none;
  font: inherit;
  color: inherit;
  cursor: pointer;
  display: block;
  text-align: left;
  outline: none;
  transition: box-shadow 0.2s ease;
  user-select: none;
}

.fanned-polaroid:focus-visible {
  box-shadow:
    0 0 0 2px var(--color-bg, var(--color-surface)),
    0 0 0 4px var(--color-focus-ring, var(--color-primary));
}

/* ==========================================================================
   FOTO: POLAROID CARD
   ========================================================================== */
.fanned-polaroid.is-photo {
  width: 68px;
  height: 82px;
  background: #ffffff;
  border-radius: var(--radius-sm-squircle, 6px);
  corner-shape: squircle;
  padding: 3px 3px 8px 3px;
  box-sizing: border-box;
  box-shadow:
    0 4px 10px rgba(0, 0, 0, 0.16),
    0 1px 3px rgba(0, 0, 0, 0.1);
  border: 1px solid var(--color-border-divider);
  display: flex;
  flex-direction: column;
}

:root[data-theme='dark'] .fanned-polaroid.is-photo {
  background: #2a2825;
  box-shadow:
    0 4px 12px rgba(0, 0, 0, 0.45),
    0 1px 3px rgba(0, 0, 0, 0.25);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .fanned-polaroid.is-photo {
    background: #2a2825;
    box-shadow:
      0 4px 12px rgba(0, 0, 0, 0.45),
      0 1px 3px rgba(0, 0, 0, 0.25);
  }
}

.polaroid-photo-frame {
  width: 100%;
  height: 56px;
  border-radius: 3px;
  overflow: hidden;
  background: var(--color-surface-sunken, rgba(0, 0, 0, 0.05));
}

.polaroid-photo {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.polaroid-chin {
  height: 15px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding-top: 2px;
  overflow: hidden;
}

.polaroid-caption {
  font-size: 0.55rem;
  font-weight: 600;
  color: #334155;
  text-overflow: ellipsis;
  white-space: nowrap;
  overflow: hidden;
  max-width: 100%;
  text-align: center;
}

:root[data-theme='dark'] .polaroid-caption {
  color: #f2efe9;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .polaroid-caption {
    color: #f2efe9;
  }
}

/* ==========================================================================
   DOKUMENT: DIN-A4-ZETTEL
   ========================================================================== */
.fanned-polaroid.is-doc {
  width: 58px;
  height: 82px;
  padding: 0;
  border-radius: 2px;
  background: #ffffff;
  border: 1px solid var(--color-border-divider);
  box-shadow:
    0 4px 10px rgba(0, 0, 0, 0.18),
    0 1px 3px rgba(0, 0, 0, 0.12);
  display: block;
  overflow: visible;
}

:root[data-theme='dark'] .fanned-polaroid.is-doc {
  background: #f8fafc;
  box-shadow:
    0 4px 14px rgba(0, 0, 0, 0.55),
    0 1px 3px rgba(0, 0, 0, 0.3);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .fanned-polaroid.is-doc {
    background: #f8fafc;
    box-shadow:
      0 4px 14px rgba(0, 0, 0, 0.55),
      0 1px 3px rgba(0, 0, 0, 0.3);
  }
}

.doc-sheet {
  position: relative;
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 5px 3px 3px 3px;
  box-sizing: border-box;
}

.doc-dogear {
  position: absolute;
  top: -1px;
  right: -1px;
  width: 8px;
  height: 8px;
  pointer-events: none;
  z-index: 2;
}

.doc-dogear-svg {
  width: 100%;
  height: 100%;
  display: block;
}

.doc-badge-wrap {
  margin-top: 1px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.doc-print-lines {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  width: 100%;
  margin-top: 3px;
  pointer-events: none;
}

.doc-line {
  height: 1.5px;
  background: rgba(0, 0, 0, 0.16);
  border-radius: 1px;
}

.doc-line.line-1 {
  width: 80%;
}

.doc-line.line-2 {
  width: 90%;
}

.doc-line.line-3 {
  width: 60%;
}

.doc-footer {
  width: 100%;
  margin-top: auto;
  display: flex;
  align-items: center;
  justify-content: center;
  height: 12px;
  overflow: hidden;
}

.doc-title {
  font-size: 0.52rem;
  font-weight: 600;
  color: #334155;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 52px;
  text-align: center;
}

/* ==========================================================================
   GAST-SICHTBARKEIT PRO FOTO
   ========================================================================== */
.polaroid-photo-frame {
  position: relative;
}

.polaroid-photo.is-group-only {
  opacity: 0.65;
}

.polaroid-group-only-badge {
  position: absolute;
  left: 3px;
  right: 3px;
  bottom: 3px;
  justify-content: center;
  font-size: 0.52rem;
  padding: 1px 4px;
  gap: 2px;
  background: var(--color-surface-glass-dense);
  backdrop-filter: var(--backdrop-blur-md);
  color: var(--color-text);
  border: 1px solid var(--color-surface-glass-border);
  pointer-events: none;
}

.guest-visibility-thumb-btn {
  position: absolute;
  top: -8px;
  left: -8px;
  z-index: 4;
}

/* ==========================================================================
   LÖSCHEN-BADGE (Rotes X oben rechts)
   ========================================================================== */
:root[data-theme='dark'] .remove-thumb {
  --corner-remove-ring: #2a2825;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .remove-thumb {
    --corner-remove-ring: #2a2825;
  }
}

@media (prefers-reduced-motion: reduce) {
  .stack-fan-pill,
  .fanned-item-wrap,
  .fanned-header-bar,
  .attachment-thumbnails {
    animation: none !important;
    transition: none !important;
  }
}
</style>
