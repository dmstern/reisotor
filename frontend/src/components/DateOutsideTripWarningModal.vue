<script setup lang="ts">
import { computed } from 'vue';
import Modal from './Modal.vue';
import AppIcon from './AppIcon.vue';
import Button from './primitives/Button.vue';
import ButtonGroup from './primitives/ButtonGroup.vue';
import { useOutsideTripDateConfirm } from '../composables/useOutsideTripDateConfirm';
import { useTripStore } from '../stores/trip';
import { ACTION_ICONS } from '../utils/actionIcons';
import { formatDate, formatTripDateRange } from '../utils/dateFormat';

/** Globaler Warn-Dialog (#1053): Ein Datum (Termin, Tour, Spot, Tagebuch) liegt außerhalb des
 *  Urlaubszeitraums – „Ja, speichern“ speichert trotzdem, „Nein, ändern“ lässt das Formular
 *  offen. Wird einmal in App.vue gemountet, Zustand kommt aus useOutsideTripDateConfirm. */
const tripStore = useTripStore();
const { isOpen, outsideDates, settleOutsideTripDateConfirm } = useOutsideTripDateConfirm();

const isSingleDate = computed(() => outsideDates.value.length === 1);

const formattedDates = computed(() =>
  outsideDates.value.map((date) => `„${formatDate(date)}“`).join(', ')
);

const tripRangeLabel = computed(() =>
  formatTripDateRange(tripStore.currentTrip?.start_date, tripStore.currentTrip?.end_date)
);

const introText = computed(() => {
  const range = tripRangeLabel.value;

  return isSingleDate.value
    ? `Das Datum ${formattedDates.value} liegt außerhalb des Urlaubszeitraums (${range}).`
    : `Die Daten ${formattedDates.value} liegen außerhalb des Urlaubszeitraums (${range}).`;
});

const questionText = computed(() =>
  isSingleDate.value
    ? 'Möchtest du das Datum trotzdem speichern? Es kann auch noch einmal geändert werden.'
    : 'Möchtest du die Daten trotzdem speichern? Sie können auch noch einmal geändert werden.'
);

function handleDecline() {
  settleOutsideTripDateConfirm(false);
}

function handleAccept() {
  settleOutsideTripDateConfirm(true);
}
</script>

<template>
  <Modal
    :model-value="isOpen"
    title="Datum außerhalb des Urlaubszeitraums"
    @update:model-value="(v) => !v && handleDecline()"
  >
    <div class="trip-date-warning-modal">
      <div class="trip-date-warning-icon-wrap" aria-hidden="true">
        <span class="icon-bubble icon-bubble--warning">
          <AppIcon :icon="ACTION_ICONS.warning" :size="24" group="actions" />
        </span>
      </div>
      <p class="trip-date-warning-intro">{{ introText }}</p>
      <p class="trip-date-warning-desc">{{ questionText }}</p>
      <ButtonGroup no-margin class="actions-row">
        <Button type="button" variant="secondary" class="btn-cancel" @click="handleDecline">
          Nein, ändern
        </Button>
        <Button type="button" @click="handleAccept"> Ja, speichern </Button>
      </ButtonGroup>
    </div>
  </Modal>
</template>

<style scoped>
.trip-date-warning-modal {
  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
  text-align: center;
  padding: 0;
}

.trip-date-warning-icon-wrap {
  display: flex;
  justify-content: center;
  margin-bottom: 0;
}

.icon-bubble {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 52px;
  height: 52px;
  border-radius: var(--radius-full);
  background: var(--color-warning-tint, rgba(245, 158, 11, 0.12));
  color: var(--color-warning-dark, #b45309);
}

.trip-date-warning-intro {
  margin: 0;
  font-size: var(--font-size-sm);
  line-height: var(--line-height-normal);
  color: var(--color-text);
}

.trip-date-warning-desc {
  margin: 0;
  font-size: var(--font-size-sm);
  line-height: var(--line-height-normal);
  color: var(--color-text-secondary);
}
</style>
