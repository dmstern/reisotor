<script setup lang="ts">
import type { useScheduleItemForm } from '../composables/useScheduleItemForm';
import { useTripStore } from '../stores/trip';
import Modal from './Modal.vue';
import FormField from './FormField.vue';
import Input from './primitives/Input.vue';
import RichTextEditor from './RichTextEditor.vue';
import EntityRemindersControl from './EntityRemindersControl.vue';
import DraftStatusBar from './DraftStatusBar.vue';
import Button from './primitives/Button.vue';
import ScheduleLocationFields from './ScheduleLocationFields.vue';

const tripStore = useTripStore();

const props = defineProps<{
  modelValue: boolean;
  form: ReturnType<typeof useScheduleItemForm>;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
}>();

const {
  newTitle,
  newStartDate,
  newTime,
  newEndDate,
  newEndTime,
  newLinkKey,
  newLocation,
  newMapsLink,
  newLat,
  newLng,
  newSaveAsSpot,
  newNote,
  newReminders,
  showNewTitleError,
  showNewStartDateError,
  canAddScheduleItem,
  addScheduleItemTooltip,
  newTitleTouched,
  newStartDateTouched,
  newDraft,
  handleAddPlaceSelected,
  handleAddPlaceMeta,
  addItem,
  closeAddForm,
  discardNewDraft,
} = props.form;
</script>

<template>
  <Modal
    :model-value="modelValue"
    title="Termin anlegen"
    full-height
    :confirm-close="newDraft.isDirty.value"
    confirm-close-mode="draft"
    confirm-close-entity="Termin"
    @update:model-value="(v) => emit('update:modelValue', v)"
  >
    <form class="edit-form" @submit.prevent="addItem">
      <FormField
        icon="title"
        label="Titel"
        required
        :invalid="showNewTitleError"
        :error="showNewTitleError ? 'Dieses Feld muss noch ausgefüllt werden.' : undefined"
        v-slot="{ id, invalid }"
      >
        <Input
          :id="id"
          v-model="newTitle"
          type="text"
          placeholder="Titel"
          required
          :invalid="invalid"
          @blur="newTitleTouched = true"
        />
      </FormField>

      <div class="row">
        <FormField
          icon="date"
          label="Startdatum"
          required
          :invalid="showNewStartDateError"
          :error="showNewStartDateError ? 'Dieses Feld muss noch ausgefüllt werden.' : undefined"
        >
          <template #extra>
            <EntityRemindersControl
              v-if="tripStore.currentTripId"
              v-model="newReminders"
              align="right"
              :trip-id="tripStore.currentTripId"
              domain="schedule"
              :has-time="!!newTime"
              :has-date="!!newStartDate"
            />
          </template>
          <template #default="{ id, invalid }">
            <Input
              :id="id"
              v-model="newStartDate"
              type="date"
              required
              :invalid="invalid"
              @blur="newStartDateTouched = true"
            />
          </template>
        </FormField>
        <FormField icon="time" label="Startzeit" v-slot="{ id }">
          <Input :id="id" v-model="newTime" type="time" />
        </FormField>
      </div>

      <div class="row">
        <FormField icon="date" label="Enddatum" v-slot="{ id }">
          <Input :id="id" v-model="newEndDate" type="date" :min="newStartDate || undefined" />
        </FormField>
        <FormField icon="time" label="Enduhrzeit" v-slot="{ id }">
          <Input :id="id" v-model="newEndTime" type="time" />
        </FormField>
      </div>

      <ScheduleLocationFields
        v-model:link-key="newLinkKey"
        v-model:location="newLocation"
        v-model:maps-link="newMapsLink"
        v-model:lat="newLat"
        v-model:lng="newLng"
        v-model:save-as-spot="newSaveAsSpot"
        @place-selected="handleAddPlaceSelected"
        @place-meta="handleAddPlaceMeta"
      />

      <FormField icon="note" label="Notiz">
        <RichTextEditor v-model="newNote" placeholder="Notiz" compact expandable />
      </FormField>

      <DraftStatusBar
        :status="newDraft.status.value"
        :restored="newDraft.restored.value"
        :can-discard="true"
        mode="create"
        @discard="discardNewDraft"
      />

      <div class="actions-row">
        <div class="spacer"></div>
        <Button type="button" variant="secondary" class="btn-cancel" @click="closeAddForm">
          Abbrechen
        </Button>
        <Button type="submit" :disabled="!canAddScheduleItem" :title="addScheduleItemTooltip">
          Hinzufügen
        </Button>
      </div>
    </form>
  </Modal>
</template>

<style scoped lang="scss">
.edit-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
}

.edit-form .row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.edit-form .row > * {
  flex: 1 1 140px;
  min-width: 0;
}

@include media-down('mobile') {
  .edit-form .row {
    flex-direction: column;
  }

  .edit-form .row > * {
    flex: 1 1 auto;
    width: 100%;
  }
}

.actions-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-top: var(--space-2);
}

.spacer {
  flex: 1;
}
</style>
