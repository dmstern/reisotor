<script setup lang="ts">
import { computed } from 'vue';

const props = defineProps<{
  spent: number;
  target: number;
}>();

const LOW_BUDGET_RATIO = 0.15;
const GREEN_BILL_MIN_RATIO = 0.45;

const hasTarget = computed(() => props.target > 0);
const isOver = computed(() => hasTarget.value && props.spent > props.target);
const remainingRatio = computed(() =>
  hasTarget.value ? Math.max(0, (props.target - props.spent) / props.target) : 1
);
const isLow = computed(
  () => hasTarget.value && !isOver.value && remainingRatio.value <= LOW_BUDGET_RATIO
);

const showGreenBill = computed(
  () => !isOver.value && (!hasTarget.value || remainingRatio.value > GREEN_BILL_MIN_RATIO)
);
const showCyanBill = computed(
  () => !isOver.value && (!hasTarget.value || remainingRatio.value > LOW_BUDGET_RATIO)
);
const showCoin = computed(() => !isOver.value && (!hasTarget.value || remainingRatio.value > 0));
</script>

<template>
  <div class="wallet-preview-stage" aria-hidden="true">
    <!-- Reise-Portemonnaie (Leather Travel Wallet) -->
    <div class="wallet" :class="{ 'is-over': isOver, 'is-low': isLow }">
      <!-- Geldscheine & Münzen, die oben herausragen -->
      <div class="wallet-cash">
        <!-- Blauer/türkiser Geldschein -->
        <div v-if="showCyanBill" class="bill bill-cyan">
          <span class="bill-num">20</span>
        </div>
        <!-- Grüner Geldschein -->
        <div v-if="showGreenBill" class="bill bill-green">
          <span class="bill-num">100</span>
        </div>
        <!-- Goldmünze -->
        <div v-if="showCoin" class="coin">
          <span class="coin-symbol">€</span>
        </div>
      </div>

      <!-- Leder-Geldbörse / Kartenetui -->
      <div class="wallet-body">
        <span v-if="isOver" class="wallet-over-badge">!</span>

        <!-- Ziernaht (Stitching) -->
        <div class="stitch-line stitch-top" />
        <div class="stitch-line stitch-bottom" />

        <!-- Einsteck-Karte (Credit/Travel Card) im vorderen Fach -->
        <div class="credit-card">
          <!-- Goldener EMV-Chip -->
          <div class="chip">
            <span class="chip-grid" />
          </div>
          <!-- Kontaktlos-Symbol -->
          <div class="contactless">
            <span class="wave wave-1" />
            <span class="wave wave-2" />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
@use './previewHover' as *;

.wallet-preview-stage {
  position: relative;
  width: 90px;
  height: 80px;
  margin: 0 auto;
  perspective: 600px;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: auto;
  user-select: none;
}

.wallet {
  position: relative;
  width: 68px;
  display: flex;
  flex-direction: column;
  align-items: center;
  @include preview-spring-transform($preview-duration-fast);
}

/* Geldscheine */
.wallet-cash {
  position: relative;
  width: 56px;
  height: 20px;
  margin-bottom: -6px;
  z-index: 1;
}

.bill {
  position: absolute;
  bottom: 0;
  width: 44px;
  height: 18px;
  border-radius: 2px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.15);
  display: flex;
  align-items: flex-start;
  padding: 1px 3px;
  box-sizing: border-box;
  @include preview-spring-transform($preview-duration);
}

.bill-cyan {
  background: linear-gradient(135deg, #38bdf8 0%, #0284c7 100%);
  border: 1px solid #0369a1;
  left: 2px;
  transform: rotate(-7deg);
}

.bill-green {
  background: linear-gradient(135deg, #4ade80 0%, #16a34a 100%);
  border: 1px solid #15803d;
  right: 2px;
  transform: rotate(5deg);
  transition-delay: 55ms;
}

.bill-num {
  font-size: 0.38rem;
  font-weight: 800;
  color: rgba(255, 255, 255, 0.9);
  letter-spacing: 0.5px;
}

/* Münze */
.coin {
  position: absolute;
  top: 2px;
  right: 6px;
  width: 14px;
  height: 14px;
  border-radius: var(--radius-pill);
  background: linear-gradient(135deg, #fef08a 0%, #eab308 100%);
  border: 1px solid #ca8a04;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 3;
  @include preview-spring-transform($preview-duration, 95ms);
}

.coin-symbol {
  font-size: 0.44rem;
  font-weight: 800;
  color: #854d0e;
  line-height: var(--line-height-none);
}

/* Geldbörsen-Körper */
.wallet-body {
  position: relative;
  width: 68px;
  height: 48px;
  background: linear-gradient(135deg, #334155 0%, #1e293b 100%);
  border-radius: var(--radius-xs);
  border: 1px solid rgba(255, 255, 255, 0.1);
  box-shadow:
    0 6px 14px rgba(0, 0, 0, 0.25),
    0 1px 3px rgba(0, 0, 0, 0.1);
  box-sizing: border-box;
  padding: 6px 4px 4px 4px;
  z-index: 2;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
}

:root[data-theme='dark'] .wallet-body {
  background: linear-gradient(135deg, #1e293b 0%, #0f172a 100%);
  box-shadow: 0 8px 18px rgba(0, 0, 0, 0.5);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .wallet-body {
    background: linear-gradient(135deg, #1e293b 0%, #0f172a 100%);
    box-shadow: 0 8px 18px rgba(0, 0, 0, 0.5);
  }
}

/* Ziernähte */
.stitch-line {
  position: absolute;
  left: 4px;
  right: 4px;
  height: 1px;
  border-bottom: 1px dashed rgba(255, 255, 255, 0.25);
}

.stitch-top {
  top: 3px;
}
.stitch-bottom {
  bottom: 3px;
}

/* Kreditkarte im vorderen Schlitz */
.credit-card {
  position: relative;
  width: 100%;
  height: 32px;
  background: linear-gradient(135deg, #818cf8 0%, #4f46e5 100%);
  border-radius: var(--radius-2xs);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
  padding: 4px 5px;
  box-sizing: border-box;
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  @include preview-spring-transform($preview-duration-fast, 35ms);
}

.wallet.is-over .credit-card {
  background: linear-gradient(135deg, #ef4444 0%, #b91c1c 100%);
}

.wallet.is-low .credit-card {
  background: linear-gradient(135deg, #f59e0b 0%, #d97706 100%);
}

.wallet-over-badge {
  position: absolute;
  top: -7px;
  right: -6px;
  width: 16px;
  height: 16px;
  border-radius: var(--radius-pill);
  background: #dc2626;
  color: #ffffff;
  font-size: 0.65rem;
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 2px 6px rgba(220, 38, 38, 0.45);
  z-index: 4;
  @include preview-spring-transform($preview-duration-fast, 40ms);
}

.chip {
  width: 8px;
  height: 6px;
  background: linear-gradient(135deg, #fef08a 0%, #ca8a04 100%);
  border-radius: 1px;
  border: 0.5px solid #a16207;
}

.contactless {
  display: flex;
  gap: 1px;
}

.wave {
  width: 1px;
  background: rgba(255, 255, 255, 0.75);
  border-radius: 1px;
}

.wave-1 {
  height: 4px;
}
.wave-2 {
  height: 6px;
}

/* Hover-Interaktion über Elternelement */
@keyframes wallet-over-shake {
  0%,
  100% {
    transform: translateY(-2px) rotate(0deg);
  }
  20% {
    transform: translateY(-3px) rotate(-4deg);
  }
  45% {
    transform: translateY(-3px) rotate(4deg);
  }
  70% {
    transform: translateY(-2px) rotate(-2deg);
  }
}

@keyframes wallet-wave-pulse {
  0%,
  100% {
    opacity: 0.75;
    transform: scaleY(1);
  }
  45% {
    opacity: 1;
    transform: scaleY(1.22);
  }
}

@include tile-hover-motion('.wallet-preview-stage') {
  .wallet {
    transform: translateY(-2px) rotate(-1deg);
  }

  .bill-cyan {
    transform: translate(-5px, -11px) rotate(-17deg) scale(1.04);
  }

  .bill-green {
    transform: translate(5px, -13px) rotate(14deg) scale(1.04);
  }

  .coin {
    transform: translate(3px, -12px) rotate(22deg) scale(1.12);
  }

  .credit-card {
    transform: translateY(-4px);
  }

  .wave-1 {
    animation: wallet-wave-pulse 0.8s ease-out;
  }

  .wave-2 {
    animation: wallet-wave-pulse 0.8s ease-out 0.12s;
  }

  .wallet.is-over {
    animation: wallet-over-shake 0.45s ease-in-out;
  }

  .wallet-over-badge {
    transform: scale(1.22) rotate(8deg);
  }
}
</style>
