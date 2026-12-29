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

const tripRangeLabel = computed(() => {
  const start = tripStore.currentTrip?.start_date;
  const end = tripStore.currentTrip?.end_date;

  if (start && !end) {
    return `ab ${formatDate(start)}`;
  }

  if (!start && end) {
    return `bis ${formatDate(end)}`;
  }

  return formatTripDateRange(start, end);
});

const introText = computed(() => {
  const range = tripRangeLabel.value;

  return isSingleDate.value
    ? `Das Datum ${formattedDates.value} liegt außerhalb des Urlaubszeitraums (${range}).`
    : `Die Daten ${formattedDates.value} liegen außerhalb des Urlaubszeitraums (${range}).`;
});

const questionText = computed(() =>
  isSingleDate.value
    ? 'Möchtest du das Datum trotzdem speichern? Du kannst es auch später noch ändern.'
    : 'Möchtest du die Daten trotzdem speichern? Du kannst sie später auch noch ändern.'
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
    <template #title>
      <span class="trip-date-warning-title">
        <AppIcon
          :icon="ACTION_ICONS.warning"
          :size="20"
          group="actions"
          class="trip-date-warning-title-icon"
          aria-hidden="true"
        />
        <span>Datum außerhalb des Urlaubszeitraums</span>
      </span>
    </template>
    <div class="trip-date-warning-modal">
      <p class="trip-date-warning-intro">{{ introText }}</p>
      <p class="trip-date-warning-desc">{{ questionText }}</p>
      <ButtonGroup no-margin align="stretch" class="actions-row">
        <Button type="button" variant="secondary" class="btn-cancel" @click="handleDecline">
          Nein, ändern
        </Button>
        <Button type="button" @click="handleAccept"> Ja, speichern </Button>
      </ButtonGroup>
    </div>
  </Modal>
</template>

<style scoped>
.trip-date-warning-title {
  display: inline-flex;
  align-items: flex-start;
  gap: var(--space-2);
  min-width: 0;
}

.trip-date-warning-title-icon {
  flex-shrink: 0;
  margin-top: 2px;
  color: var(--color-warning-dark);
}

.trip-date-warning-modal {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
  padding: 0;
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
