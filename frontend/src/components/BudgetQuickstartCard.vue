<script setup lang="ts">
import { computed, ref, useId } from 'vue';
import AppIcon from './AppIcon.vue';
import FormField from './FormField.vue';
import Badge from './primitives/Badge.vue';
import Button from './primitives/Button.vue';
import Card from './primitives/Card.vue';
import Input from './primitives/Input.vue';
import Kicker from './primitives/Kicker.vue';
import { useAuthStore } from '../stores/auth';
import { useBudgetStore } from '../stores/budget';
import { useTripStore } from '../stores/trip';
import { useToast } from '../composables/useToast';
import { ACTION_ICONS } from '../utils/actionIcons';
import {
  BUDGET_QUICKSTART_PRESETS,
  dismissBudgetQuickstart,
  parseQuickstartTarget,
  type BudgetQuickstartPreset,
} from '../utils/budgetQuickstart';

const emit = defineEmits<{
  (e: 'dismiss'): void;
  (e: 'create-expense'): void;
  (e: 'applied', preset?: BudgetQuickstartPreset): void;
}>();

const budgetStore = useBudgetStore();
const tripStore = useTripStore();
const auth = useAuthStore();
const { showToast } = useToast();

const titleId = useId();
const targetAmountRaw = ref('');
const targetError = ref<string | null>(null);
const activePreset = ref<BudgetQuickstartPreset | null>(null);
const isApplyingSolo = ref(false);

const isGroupTrip = computed(() => budgetStore.users.length >= 2);
const isBusy = computed(() => isApplyingSolo.value || activePreset.value !== null);

function clearTargetError() {
  targetError.value = null;
}

function resolveErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) {
    return err.message;
  }

  return fallback;
}

function handleDismiss() {
  dismissBudgetQuickstart(tripStore.currentTripId);
  emit('dismiss');
}

async function handleSoloSaveTarget() {
  const tripId = tripStore.currentTripId;

  if (tripId == null || isBusy.value) {
    return;
  }

  const parsed = parseQuickstartTarget(targetAmountRaw.value);

  if (!parsed.valid) {
    targetError.value = 'Gesamtziel muss größer als 0 € sein.';
    return;
  }

  if (parsed.value == null) {
    targetError.value = 'Bitte gib ein Gesamtziel größer als 0 € ein.';
    return;
  }

  isApplyingSolo.value = true;

  try {
    await budgetStore.applySoloQuickstartTarget(tripId, parsed.value);
    dismissBudgetQuickstart(tripId);
    showToast({ message: 'Gesamtziel gespeichert.', type: 'success' });
    emit('applied');
  } catch (err: unknown) {
    showToast({
      message: resolveErrorMessage(err, 'Gesamtziel konnte nicht gespeichert werden.'),
      type: 'error',
    });
  } finally {
    isApplyingSolo.value = false;
  }
}

async function handleSelectPreset(preset: BudgetQuickstartPreset) {
  const tripId = tripStore.currentTripId;

  if (tripId == null || isBusy.value) {
    return;
  }

  const parsed = parseQuickstartTarget(targetAmountRaw.value);

  if (!parsed.valid) {
    targetError.value = 'Gesamtziel muss größer als 0 € sein oder leer bleiben.';
    return;
  }

  activePreset.value = preset;

  try {
    await budgetStore.applyQuickstartPreset({
      tripId,
      preset,
      currentUserId: auth.user?.id,
      targetAmount: parsed.value,
    });
    dismissBudgetQuickstart(tripId);
    showToast({ message: 'Budget-Setup übernommen.', type: 'success' });
    emit('applied', preset);
  } catch (err: unknown) {
    showToast({
      message: resolveErrorMessage(err, 'Budget-Setup konnte nicht angewendet werden.'),
      type: 'error',
    });
  } finally {
    activePreset.value = null;
  }
}
</script>

<template>
  <Card tag="section" class="quickstart-card" :aria-labelledby="titleId">
    <div class="quickstart-head">
      <div class="quickstart-intro">
        <Kicker>Schnellstart</Kicker>
        <h2 :id="titleId">
          {{ isGroupTrip ? 'Budget passend einrichten' : 'Starte mit deinem Reisebudget' }}
        </h2>
        <p class="quickstart-subtitle">
          <template v-if="isGroupTrip">
            Wähle mit einem Klick, wie ihr die Kosten in diesem Urlaub aufteilen wollt – später
            jederzeit anpassbar.
          </template>
          <template v-else>
            Lege optional ein Gesamtziel für dein Hauptbudget fest oder trage direkt deine erste
            Ausgabe ein.
          </template>
        </p>
      </div>

      <Button
        type="button"
        variant="ghost"
        size="sm"
        class="quickstart-dismiss-btn"
        :icon="ACTION_ICONS.close"
        :disabled="isBusy"
        title="Schnellstart ausblenden"
        @click="handleDismiss"
      >
        Später
      </Button>
    </div>

    <form v-if="!isGroupTrip" class="quickstart-solo-form" @submit.prevent="handleSoloSaveTarget">
      <div class="quickstart-target-wrap">
        <FormField
          icon="amount"
          label="Optionales Gesamtziel (€)"
          :error="targetError ?? undefined"
          v-slot="{ id, invalid }"
        >
          <Input
            :id="id"
            v-model="targetAmountRaw"
            type="number"
            inputmode="decimal"
            step="0.01"
            min="0.01"
            placeholder="z. B. 1200"
            :invalid="invalid"
            :disabled="isBusy"
            @input="clearTargetError"
          />
        </FormField>
      </div>

      <div class="quickstart-solo-actions">
        <Button
          type="submit"
          :icon="ACTION_ICONS.moneybagPlus"
          :loading="isApplyingSolo"
          :disabled="isBusy"
        >
          Gesamtziel speichern
        </Button>
        <Button
          type="button"
          variant="tonal"
          :icon="ACTION_ICONS.cashBanknotePlus"
          :disabled="isBusy"
          @click="emit('create-expense')"
        >
          Erste Ausgabe erfassen
        </Button>
      </div>
    </form>

    <div v-else class="quickstart-group-body">
      <div class="quickstart-target-wrap">
        <FormField
          icon="amount"
          label="Optionales Gesamtziel (€)"
          :error="targetError ?? undefined"
          v-slot="{ id, invalid }"
        >
          <Input
            :id="id"
            v-model="targetAmountRaw"
            type="number"
            inputmode="decimal"
            step="0.01"
            min="0.01"
            placeholder="z. B. 1500 (optional)"
            :invalid="invalid"
            :disabled="isBusy"
            @input="clearTargetError"
          />
        </FormField>
      </div>

      <div class="quickstart-presets" role="group" aria-label="Budget-Vorlagen">
        <button
          v-for="preset in BUDGET_QUICKSTART_PRESETS"
          :key="preset.id"
          type="button"
          class="preset-card"
          :class="{ 'is-applying': activePreset === preset.id }"
          :disabled="isBusy"
          :data-preset="preset.id"
          @click="handleSelectPreset(preset.id)"
        >
          <div class="preset-card-top">
            <span class="preset-icon-wrap" aria-hidden="true">
              <AppIcon :icon="ACTION_ICONS[preset.icon]" :size="18" group="actions" />
            </span>
            <Badge size="sm" variant="default">{{ preset.audience }}</Badge>
          </div>
          <strong class="preset-title">{{ preset.title }}</strong>
          <span class="preset-desc">{{ preset.description }}</span>
          <span class="preset-cta">
            {{ activePreset === preset.id ? 'Wird eingerichtet …' : 'Auswählen' }}
            <AppIcon
              v-if="activePreset !== preset.id"
              :icon="ACTION_ICONS.arrowRight"
              :size="14"
              group="actions"
            />
          </span>
        </button>
      </div>
    </div>
  </Card>
</template>

<style scoped lang="scss">
.quickstart-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
  border: 1px solid color-mix(in srgb, var(--color-primary) 24%, var(--color-border));
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--color-primary) 5%, var(--color-surface)) 0%,
    var(--color-surface) 100%
  );
  animation: quickstart-appear 0.3s cubic-bezier(0.16, 1, 0.3, 1) both;
}

.quickstart-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-md);
  flex-wrap: wrap;
}

.quickstart-intro {
  display: flex;
  flex-direction: column;
  gap: var(--space-2xs);
  min-width: 0;
  flex: 1 1 16rem;
}

.quickstart-intro h2 {
  margin: 0;
  font-size: var(--font-size-md);
  color: var(--color-primary-dark);
}

.quickstart-subtitle {
  margin: 0;
  font-size: var(--font-size-sm);
  color: var(--color-text-muted);
  line-height: 1.45;
}

.quickstart-dismiss-btn {
  flex-shrink: 0;
}

.quickstart-solo-form,
.quickstart-group-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
}

.quickstart-target-wrap {
  width: 100%;
  max-width: 20rem;
}

.quickstart-solo-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-sm);
}

.quickstart-presets {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-md);
}

@include container-app-main-up('desktop-sm') {
  .quickstart-presets {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

.preset-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-xs);
  width: 100%;
  min-width: 0;
  min-height: 44px;
  padding: var(--space-md);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md-squircle);
  corner-shape: squircle;
  background: var(--color-surface);
  box-shadow: var(--shadow-sm);
  color: var(--color-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    transform 0.15s ease,
    border-color 0.15s ease,
    box-shadow 0.15s ease,
    background-color 0.15s ease;
}

@include can-hover {
  .preset-card:hover:not(:disabled) {
    transform: translateY(-2px);
    border-color: color-mix(in srgb, var(--color-primary) 55%, var(--color-border));
    background: color-mix(in srgb, var(--color-primary) 4%, var(--color-surface));
    box-shadow: var(--shadow-md);
  }
}

.preset-card:active:not(:disabled) {
  transform: translateY(0);
}

.preset-card:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
  outline-offset: var(--focus-ring-offset, 2px);
  box-shadow: var(--focus-ring-halo);
}

.preset-card:disabled {
  opacity: 0.65;
  cursor: wait;
}

.preset-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-sm);
  width: 100%;
  flex-wrap: wrap;
  margin-bottom: var(--space-2xs);
}

.preset-icon-wrap {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2rem;
  height: 2rem;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--color-primary) 12%, var(--color-surface));
  color: var(--color-primary);
  flex-shrink: 0;
}

.preset-title {
  font-size: var(--font-size-md);
  font-weight: 700;
  line-height: 1.3;
  color: var(--color-text);
  max-width: 100%;
  overflow-wrap: break-word;
}

.preset-desc {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  line-height: 1.45;
  flex: 1;
  max-width: 100%;
  overflow-wrap: break-word;
}

.preset-cta {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2xs);
  margin-top: var(--space-xs);
  font-size: var(--font-size-xs);
  font-weight: 600;
  color: var(--color-primary);
}

@keyframes quickstart-appear {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .quickstart-card,
  .preset-card {
    animation: none;
    transition: none;
    transform: none;
  }

  .preset-card:hover:not(:disabled) {
    transform: none;
  }
}
</style>
