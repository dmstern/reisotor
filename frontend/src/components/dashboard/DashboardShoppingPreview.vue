<script setup lang="ts">
import { computed } from 'vue';
import type { ShoppingItem } from '../../api/types';
import { SECTION_ICON_DEFS } from '../../utils/sectionIcons';
import AppIcon from '../AppIcon.vue';

const props = withDefaults(
  defineProps<{
    items?: ShoppingItem[];
    checked: number;
    total: number;
  }>(),
  {
    items: () => [],
  }
);

const MAX_SHOPPING_PREVIEW_ITEMS = 4;

const previewItems = computed(() =>
  [...props.items]
    .sort((a, b) => Number(Boolean(a.checked)) - Number(Boolean(b.checked)))
    .slice(0, MAX_SHOPPING_PREVIEW_ITEMS)
);

const remainingCount = computed(() => Math.max(0, props.items.length - MAX_SHOPPING_PREVIEW_ITEMS));

const percent = computed(() => {
  if (props.total <= 0) {
    return 0;
  }

  return Math.round((props.checked / props.total) * 100);
});
</script>

<template>
  <div class="shopping-preview-stage" aria-hidden="true">
    <!-- Papiertüte (Kraft Paper Shopping Bag) -->
    <div class="paper-bag">
      <!-- Kordelgriffe der Papiertüte -->
      <div class="bag-handles">
        <svg viewBox="0 0 40 18" class="bag-handle-svg" fill="none">
          <path
            d="M 6 18 C 6 2, 34 2, 34 18"
            stroke="#92400e"
            stroke-width="2.5"
            stroke-linecap="round"
          />
        </svg>
      </div>

      <!-- Kassenzettel (Receipt), der aus der Papiertüte ragt -->
      <div class="receipt">
        <!-- Gezackte Abreißkante oben -->
        <div class="receipt-zigzag" />

        <!-- Kassenbon-Kopfzeile -->
        <div class="receipt-header">
          <span class="receipt-logo">REISOTOR MARKT</span>
          <span class="receipt-divider" />
        </div>

        <!-- Posten mit Checkmarks -->
        <template v-if="previewItems.length">
          <div class="receipt-items">
            <div
              v-for="item in previewItems"
              :key="item.id"
              class="receipt-row"
              :class="{ 'is-checked': item.checked }"
            >
              <span class="receipt-check">{{ item.checked ? '✓' : '□' }}</span>
              <span class="receipt-item-text">{{ item.label }}</span>
            </div>
          </div>
          <div v-if="remainingCount > 0" class="receipt-more">+{{ remainingCount }} weitere</div>
        </template>

        <template v-else-if="total > 0">
          <div class="receipt-items">
            <div class="receipt-row" :class="{ 'is-checked': checked >= 1 }">
              <span class="receipt-check">{{ checked >= 1 ? '✓' : '□' }}</span>
              <span class="receipt-line" />
            </div>
            <div class="receipt-row" :class="{ 'is-checked': checked >= 2 }">
              <span class="receipt-check">{{ checked >= 2 ? '✓' : '□' }}</span>
              <span class="receipt-line short" />
            </div>
            <div class="receipt-row" :class="{ 'is-checked': checked >= 3 && total >= 3 }">
              <span class="receipt-check">{{ checked >= 3 && total >= 3 ? '✓' : '□' }}</span>
              <span class="receipt-line medium" />
            </div>
          </div>

          <!-- Summe / Stempel -->
          <div class="receipt-footer">
            <span class="receipt-total">{{ percent }}% ERLEDIGT</span>
          </div>
        </template>

        <div v-else class="receipt-empty">
          <span class="receipt-empty-box">□</span>
          <span class="receipt-empty-text">Einkauf planen…</span>
        </div>
      </div>

      <!-- Vordere Wand der Papiertüte mit Falzlinien -->
      <div class="bag-front">
        <!-- Seitliche Knickfalten -->
        <div class="bag-crease crease-left" />
        <div class="bag-crease crease-right" />
        <!-- Dekoratives Icon / Label -->
        <div class="bag-badge">
          <AppIcon
            :icon="SECTION_ICON_DEFS.shopping"
            :size="11"
            group="actions"
            class="bag-badge-icon"
          />
        </div>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
@use './previewHover' as *;

.shopping-preview-stage {
  position: relative;
  width: 100%;
  max-width: 210px;
  height: auto;
  min-height: 118px;
  margin: 0 auto;
  perspective: 600px;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: auto;
  user-select: none;
}

.paper-bag {
  position: relative;
  width: 100%;
  max-width: 192px;
  height: auto;
  min-height: 118px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  @include preview-spring-transform($preview-duration-fast);
}

/* Griffe */
.bag-handles {
  position: absolute;
  bottom: 22px;
  width: 56px;
  height: 16px;
  z-index: 1;
  transform-origin: center bottom;
  @include preview-spring-transform($preview-duration-fast, 30ms);
}

.bag-handle-svg {
  width: 100%;
  height: 100%;
  overflow: visible;
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.2));
}

/* Kassenzettel */
.receipt {
  position: relative;
  margin-bottom: -6px;
  width: calc(100% - 14px);
  min-height: 94px;
  background: #ffffff;
  border-radius: 2px;
  box-shadow:
    0 2px 8px rgba(0, 0, 0, 0.15),
    0 1px 2px rgba(0, 0, 0, 0.08);
  padding: 6px 8px 10px 8px;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  z-index: 2;
  transform: rotate(-1deg);
  @include preview-spring-transform($preview-duration, 40ms);
}

:root[data-theme='dark'] .receipt {
  background: #f8fafc;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.4);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .receipt {
    background: #f8fafc;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.4);
  }
}

/* Gezackter Rand oben */
.receipt-zigzag {
  position: absolute;
  top: -3px;
  left: 0;
  right: 0;
  height: 4px;
  background: radial-gradient(circle at 3px 0, transparent 3px, #ffffff 3.5px) repeat-x;
  background-size: 6px 4px;
}

:root[data-theme='dark'] .receipt-zigzag {
  background: radial-gradient(circle at 3px 0, transparent 3px, #f8fafc 3.5px) repeat-x;
  background-size: 6px 4px;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .receipt-zigzag {
    background: radial-gradient(circle at 3px 0, transparent 3px, #f8fafc 3.5px) repeat-x;
    background-size: 6px 4px;
  }
}

.receipt-header {
  text-align: center;
  margin-top: 1px;
  margin-bottom: 1px;
}

.receipt-logo {
  font-size: 0.46rem;
  font-weight: 800;
  letter-spacing: 0.25px;
  color: #334155;
  display: block;
  line-height: var(--line-height-none);
}

.receipt-divider {
  display: block;
  height: 0;
  border-bottom: 1px dotted #94a3b8;
  margin-top: 2px;
}

.receipt-items {
  display: flex;
  flex-direction: column;
  gap: 3px;
  margin-top: 4px;
}

.receipt-row {
  display: flex;
  align-items: center;
  gap: 4px;
  line-height: var(--line-height-tight);
}

.receipt-check {
  font-size: 0.66rem;
  color: #64748b;
  line-height: var(--line-height-none);
  width: 11px;
  flex-shrink: 0;
}

.receipt-row.is-checked .receipt-check {
  color: #047857;
  font-weight: 800;
}

.receipt-item-text {
  font-size: 0.68rem;
  font-weight: 600;
  color: #1e293b;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  flex: 1;
  min-width: 0;
}

.receipt-row.is-checked .receipt-item-text {
  text-decoration: line-through;
  color: #64748b;
}

.receipt-more {
  font-size: 0.58rem;
  font-weight: 600;
  color: #64748b;
  margin-top: 2px;
  padding-left: 15px;
  line-height: var(--line-height-tight);
}

.receipt-empty {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 10px;
}

.receipt-empty-box {
  font-size: 0.64rem;
  color: #64748b;
  line-height: var(--line-height-none);
  flex-shrink: 0;
}

.receipt-empty-text {
  font-size: 0.64rem;
  color: #64748b;
  font-style: italic;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  flex: 1;
  min-width: 0;
}

.receipt-line {
  height: 1.5px;
  background: #cbd5e1;
  border-radius: 1px;
  flex: 1;
}

.receipt-row.is-checked .receipt-line {
  background: #94a3b8;
  opacity: 0.6;
}

.receipt-line.short {
  width: 70%;
  flex: none;
}

.receipt-line.medium {
  width: 85%;
  flex: none;
}

.receipt-footer {
  margin-top: auto;
  border-top: 1px dashed #cbd5e1;
  padding-top: 2px;
  text-align: center;
}

.receipt-total {
  font-size: 0.34rem;
  font-weight: 800;
  color: #065f46;
}

/* Papiertüten-Körper */
.bag-front {
  position: relative;
  flex-shrink: 0;
  width: 100%;
  height: 26px;
  background: linear-gradient(135deg, #d97706 0%, #b45309 100%);
  border-radius: var(--radius-2xs);
  box-shadow:
    0 4px 10px rgba(0, 0, 0, 0.18),
    0 1px 3px rgba(0, 0, 0, 0.1);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 3;
  @include preview-spring-transform($preview-duration-fast);
}

:root[data-theme='dark'] .bag-front {
  background: linear-gradient(135deg, #b45309 0%, #78350f 100%);
  box-shadow: 0 6px 14px rgba(0, 0, 0, 0.45);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .bag-front {
    background: linear-gradient(135deg, #b45309 0%, #78350f 100%);
    box-shadow: 0 6px 14px rgba(0, 0, 0, 0.45);
  }
}

.bag-crease {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 1px;
  background: rgba(0, 0, 0, 0.12);
}

.crease-left {
  left: 10px;
}
.crease-right {
  right: 10px;
}

.bag-badge {
  width: 18px;
  height: 18px;
  border-radius: var(--radius-full);
  background: rgba(255, 255, 255, 0.2);
  border: 1px solid rgba(255, 255, 255, 0.3);
  display: flex;
  align-items: center;
  justify-content: center;
  @include preview-spring-transform($preview-duration-fast, 50ms);
}

.bag-badge-icon {
  color: #fff;
  display: inline-flex;
}

/* Hover-Interaktion über Elternelement */
@include tile-hover-motion('.shopping-preview-stage') {
  .paper-bag {
    transform: translateY(-2px);
  }

  .receipt {
    transform: rotate(0.5deg) translateY(-9px) scale(1.02);
  }

  .bag-handles {
    transform: translateY(-2px) scaleY(1.1);
  }

  .bag-front {
    transform: rotate(-1deg);
  }

  .bag-badge {
    transform: scale(1.14);
  }
}
</style>
