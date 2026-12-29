<script setup lang="ts">
import { computed, ref, toRef, watch } from 'vue';
import type { Excursion, IdeaRole, LocationTrack, User } from '../api/types';
import Modal from './Modal.vue';
import FormField from './FormField.vue';
import ToggleSwitchCard from './primitives/ToggleSwitchCard.vue';
import Input from './primitives/Input.vue';
import Select from './primitives/Select.vue';
import Button from './primitives/Button.vue';
import CollapsibleFieldset from './primitives/CollapsibleFieldset.vue';
import SpotOrderPicker from './SpotOrderPicker.vue';
import Badge from './primitives/Badge.vue';
import DropdownMenuItem from './primitives/DropdownMenuItem.vue';
import FileAttachments from './FileAttachments.vue';
import EntityRemindersControl from './EntityRemindersControl.vue';
import DraftStatusBar from './DraftStatusBar.vue';
import { useTripStore } from '../stores/trip';
import { useEntityRemindersStore } from '../stores/entityReminders';
import type { EntityReminderRule } from '../api/types';
import RichTextEditor from './RichTextEditor.vue';
import TrackShareWarningModal from './TrackShareWarningModal.vue';
import DiaryEntryPicker from './DiaryEntryPicker.vue';
import AppIcon from './AppIcon.vue';
import { ACTION_ICONS } from '../utils/actionIcons';
import { FORM_FIELD_ICONS } from '../utils/formFieldIcons';
import { formatDateTime, isFutureDate } from '../utils/dateFormat';
import { formatDurationShort } from '../utils/trackGeometry';
import { getTrackTitle } from '../utils/trackTitles';
import { TRAVEL_ROLE_OPTIONS, TRAVEL_ROLE_META } from '../utils/travelRole';
import { useSpotsStore } from '../stores/spots';
import { useTracksStore } from '../stores/tracks';
import { useTourForm } from '../composables/useTourForm';

const props = defineProps<{
  show: boolean;
  excursion?: Excursion | null;
  defaultRole?: IdeaRole | '';
  defaultTitle?: string;
  users: User[];
  excursionForGroupTitle?: (title: string) => Excursion | null;
}>();

const emit = defineEmits<{
  (e: 'update:show', value: boolean): void;
  (e: 'update:excursion', value: Excursion | null): void;
  (e: 'create-spot'): void;
}>();

const spotsStore = useSpotsStore();
const tracksStore = useTracksStore();
const tripStore = useTripStore();
const entityRemindersStore = useEntityRemindersStore();
const draftReminders = ref<EntityReminderRule[] | null>(null);
const usersRef = toRef(props, 'users');

const tracksToShareOnSave = ref(new Set<number>());
const showTrackShareWarningModal = ref(false);
const shareWarningTrackTitle = ref('');
const shareWarningTourTitle = ref('');
const pendingShareTrack = ref<LocationTrack | null>(null);

const tourFormComposable = useTourForm({
  users: usersRef,
  tracksToShareOnSave,
  onTrackPrivateWarning: (trk, title) => {
    pendingShareTrack.value = trk;
    shareWarningTrackTitle.value = trk.title || 'Aufzeichnung';
    shareWarningTourTitle.value = title;
    showTrackShareWarningModal.value = true;
  },
  excursionForGroupTitle: props.excursionForGroupTitle,
});

const {
  showExcursionForm,
  showExcursionTracksSection,
  showEditExcursionTracksSection,
  showExcursionSpotsSection,
  showEditExcursionSpotsSection,
  editingExcursion,
  isExcursionUploadingAttachments,
  activeExcursionForm,
  excursionTitleTouched,
  showExcursionTitleError,
  canSaveExcursion,
  excursionSaveTooltip,
  newExcursionDraft,
  editExcursionDraft,
  isEditTourTitleModified,
  isEditTourDateModified,
  isEditTourDoneModified,
  isEditTourNoteModified,
  isEditTourRoleModified,
  isEditTourGuestVisibleModified,
  isExcursionModalDirty,
  selectableTracksForTour,
  onToggleTourTrack,
  openExcursionForm,
  closeExcursionForm,
  discardNewExcursionDraft,
  addExcursion,
  startEditExcursion,
  submitEditExcursion,
  closeEditExcursionForm,
  discardEditExcursionDraft,
  deleteEditingExcursion,
} = tourFormComposable;

const FUTURE_DONE_DISABLED_TITLE =
  'Termine in der Zukunft können nicht als gemacht markiert werden';

const isTourDoneFutureDisabled = computed(
  () => isFutureDate(activeExcursionForm.value.date) && !activeExcursionForm.value.done
);

function handleTourDateUpdate(value: string | number) {
  const nextDate = String(value);
  activeExcursionForm.value.date = nextDate;

  if (isFutureDate(nextDate) && activeExcursionForm.value.done) {
    activeExcursionForm.value.done = false;
  }
}

const tourFormDoneAriaLabel = computed(() => {
  if (isTourDoneFutureDisabled.value) {
    return FUTURE_DONE_DISABLED_TITLE;
  }

  return activeExcursionForm.value.done
    ? 'Status Gemacht, auf nicht gemacht umschalten'
    : 'Status nicht gemacht, als Gemacht markieren';
});

const tourFormDoneTitle = computed(() => {
  if (isTourDoneFutureDisabled.value) {
    return FUTURE_DONE_DISABLED_TITLE;
  }

  return activeExcursionForm.value.done ? 'Als nicht gemacht markieren' : 'Als Gemacht markieren';
});

watch(
  () => [props.show, props.excursion],
  ([show, exc]) => {
    if (show) {
      if (exc) {
        startEditExcursion(exc as Excursion);
      } else {
        openExcursionForm(props.defaultRole, props.defaultTitle);
      }
    }
  },
  { immediate: true }
);

function handleClose() {
  draftReminders.value = null;

  if (editingExcursion.value !== null) {
    closeEditExcursionForm();
  } else {
    closeExcursionForm();
  }

  emit('update:show', false);
  emit('update:excursion', null);
}

async function handleAddExcursion() {
  const pendingReminders = draftReminders.value;
  const created = await addExcursion();

  if (created?.id && pendingReminders !== null && tripStore.currentTripId != null) {
    await entityRemindersStore.setReminders(
      tripStore.currentTripId,
      'ideas',
      created.id,
      pendingReminders
    );
  }

  if (showExcursionForm.value) {
    return;
  }

  draftReminders.value = null;
  emit('update:show', false);
  emit('update:excursion', null);
}

async function handleSubmitEditExcursion() {
  await submitEditExcursion();

  if (editingExcursion.value === null) {
    emit('update:show', false);
    emit('update:excursion', null);
  }
}

async function handleDeleteExcursion() {
  await deleteEditingExcursion();

  if (editingExcursion.value === null) {
    emit('update:show', false);
    emit('update:excursion', null);
  }
}

function onConfirmShareModal() {
  if (pendingShareTrack.value) {
    if (!activeExcursionForm.value.track_ids.includes(pendingShareTrack.value.id)) {
      activeExcursionForm.value.track_ids.push(pendingShareTrack.value.id);
      tracksToShareOnSave.value.add(pendingShareTrack.value.id);
    }

    pendingShareTrack.value = null;
  }

  showTrackShareWarningModal.value = false;
}

function trackTitle(track: LocationTrack): string {
  return getTrackTitle(track);
}

function trackDurationLabel(track: LocationTrack): string | null {
  if (!track.started_at || !track.ended_at) {
    return null;
  }

  const ms = Math.max(0, new Date(track.ended_at).getTime() - new Date(track.started_at).getTime());
  return formatDurationShort(ms);
}

function addSpotIdToActiveForm(spotId: number) {
  activeExcursionForm.value.spot_ids = [...activeExcursionForm.value.spot_ids, spotId];
  showEditExcursionSpotsSection.value = true;
  showExcursionSpotsSection.value = true;
}

defineExpose({
  addSpotIdToActiveForm,
});
</script>

<template>
  <Modal
    :model-value="show || editingExcursion !== null"
    :title="editingExcursion !== null ? 'Tour bearbeiten' : 'Neue Tour'"
    full-height
    :confirm-close="isExcursionModalDirty"
    :confirm-close-mode="editingExcursion !== null ? 'unsaved' : 'draft'"
    confirm-close-entity="Tour"
    @update:model-value="(v) => !v && handleClose()"
  >
    <form
      class="edit-form"
      @submit.prevent="
        editingExcursion !== null ? handleSubmitEditExcursion() : handleAddExcursion()
      "
    >
      <FormField
        icon="title"
        label="Titel"
        required
        :invalid="showExcursionTitleError"
        :modified="isEditTourTitleModified"
        :error="showExcursionTitleError ? 'Dieses Feld muss noch ausgefüllt werden.' : undefined"
        v-slot="{ id, invalid, modified }"
      >
        <Input
          :id="id"
          v-model="activeExcursionForm.title"
          type="text"
          placeholder="Titel"
          required
          :invalid="invalid"
          :modified="modified"
          @blur="excursionTitleTouched = true"
        />
      </FormField>
      <FormField icon="note" label="Notiz" :modified="isEditTourNoteModified" v-slot="{ modified }">
        <RichTextEditor
          v-model="activeExcursionForm.note"
          placeholder="Notiz"
          compact
          expandable
          :modified="modified"
        />
      </FormField>
      <FormField
        icon="tour"
        label="Rolle"
        :modified="isEditTourRoleModified"
        v-slot="{ id, modified }"
      >
        <Select :id="id" v-model="activeExcursionForm.role" :modified="modified">
          <option value="">🎒 Ausflug</option>
          <option v-for="roleOption in TRAVEL_ROLE_OPTIONS" :key="roleOption" :value="roleOption">
            {{ TRAVEL_ROLE_META[roleOption].icon }} {{ TRAVEL_ROLE_META[roleOption].label }} ({{
              TRAVEL_ROLE_META[roleOption].hint
            }})
          </option>
        </Select>
      </FormField>
      <p
        v-if="activeExcursionForm.role && activeExcursionForm.spot_ids.length < 2"
        class="hint info"
      >
        <AppIcon :icon="ACTION_ICONS.info" :size="14" group="actions" />
        Tipp: Ordne mindestens zwei Stationen zu, um Teilstrecken, Zeiten und die Route auf der
        Karte zu planen. Du kannst das auch später ergänzen.
      </p>
      <div class="tour-date-status-row">
        <FormField
          icon="date"
          label="Datum (sonst „In Planung“)"
          class="tour-date-field"
          :modified="isEditTourDateModified"
        >
          <template #extra>
            <EntityRemindersControl
              v-if="tripStore.currentTripId"
              v-model="draftReminders"
              size="sm"
              align="right"
              :trip-id="tripStore.currentTripId"
              domain="ideas"
              :entity-id="editingExcursion"
              :has-time="Boolean(activeExcursionForm.legs?.some((leg) => !!leg.departure_time))"
              :has-date="!!activeExcursionForm.date"
            />
          </template>
          <template #default="{ id, modified }">
            <Input
              :id="id"
              :model-value="activeExcursionForm.date"
              type="date"
              :modified="modified"
              @update:model-value="handleTourDateUpdate"
            />
          </template>
        </FormField>
        <FormField
          :icon="ACTION_ICONS.done"
          label="Status"
          class="tour-done-field"
          :modified="isEditTourDoneModified"
          v-slot="{ id, modified }"
        >
          <ToggleSwitchCard
            :id="id"
            v-model="activeExcursionForm.done"
            variant="field"
            label="Gemacht"
            :disabled="isTourDoneFutureDisabled"
            :modified="modified"
            :aria-label="tourFormDoneAriaLabel"
            :title="tourFormDoneTitle"
          />
        </FormField>
      </div>
      <CollapsibleFieldset
        :model-value="
          editingExcursion !== null ? showEditExcursionSpotsSection : showExcursionSpotsSection
        "
        label="Stationen & Route"
        :count="
          activeExcursionForm.spot_ids.length
            ? `(${activeExcursionForm.spot_ids.length} zugeordnet)`
            : undefined
        "
        :icon="FORM_FIELD_ICONS.location"
        icon-group="formFields"
        @update:model-value="
          (val) => {
            if (editingExcursion !== null) {
              showEditExcursionSpotsSection = val;
            } else {
              showExcursionSpotsSection = val;
            }
          }
        "
      >
        <SpotOrderPicker
          v-model="activeExcursionForm.spot_ids"
          v-model:legs="activeExcursionForm.legs"
          :spots="spotsStore.spots"
          @create-spot="emit('create-spot')"
        />
      </CollapsibleFieldset>
      <CollapsibleFieldset
        v-if="tracksStore.tracks.length"
        :model-value="
          editingExcursion !== null ? showEditExcursionTracksSection : showExcursionTracksSection
        "
        label="Aufzeichnungen"
        :count="
          activeExcursionForm.track_ids.length
            ? `(${activeExcursionForm.track_ids.length} zugeordnet)`
            : undefined
        "
        :icon="ACTION_ICONS.recordStart"
        icon-group="actions"
        @update:model-value="
          (val) => {
            if (editingExcursion !== null) {
              showEditExcursionTracksSection = val;
            } else {
              showExcursionTracksSection = val;
            }
          }
        "
      >
        <div class="excursion-tracks-picker">
          <p v-if="!selectableTracksForTour.length" class="empty-subtext">
            Keine verfügbaren Aufzeichnungen für diesen Urlaub vorhanden.
          </p>
          <div v-else class="excursion-tracks-list">
            <DropdownMenuItem
              v-for="trk in selectableTracksForTour"
              :key="trk.id"
              multiselect
              :input-id="`tour-track-${trk.id}`"
              :checked="activeExcursionForm.track_ids.includes(trk.id)"
              :active="activeExcursionForm.track_ids.includes(trk.id)"
              :label="trackTitle(trk)"
              class="excursion-track-item"
              @update:checked="onToggleTourTrack(trk)"
            >
              <template #subtitle>
                <span>{{ formatDateTime(trk.started_at) }}</span>
                <template v-if="trackDurationLabel(trk)">
                  · <span>{{ trackDurationLabel(trk) }}</span>
                </template>
              </template>
              <template v-if="trk.visibility === 'private'" #trailing>
                <Badge size="sm" title="Aktuell nur für dich sichtbar">
                  <AppIcon :icon="ACTION_ICONS.private" :size="11" group="actions" />
                  Privat
                </Badge>
              </template>
            </DropdownMenuItem>
          </div>
        </div>
      </CollapsibleFieldset>
      <DiaryEntryPicker
        v-model="activeExcursionForm.diary_ids"
        :dates="activeExcursionForm.date ? [activeExcursionForm.date] : []"
        id-prefix="tour-diary"
      />
      <FileAttachments
        v-if="editingExcursion"
        domain="ideas"
        :entity-id="editingExcursion"
        v-model:uploading="isExcursionUploadingAttachments"
      />
      <ToggleSwitchCard
        id="tour-guest-visible"
        v-model="activeExcursionForm.guest_visible"
        class="guest-visibility-card"
        :icon="
          activeExcursionForm.guest_visible ? ACTION_ICONS.guestVisible : ACTION_ICONS.guestHidden
        "
        :modified="isEditTourGuestVisibleModified"
        :aria-describedby="activeExcursionForm.role ? 'tour-guest-privacy-note' : undefined"
        label="Auch für Gäste sichtbar"
        :description="
          activeExcursionForm.guest_visible
            ? 'Gäste im Lesemodus können diese Tour sehen.'
            : 'Nur Reisegruppe – für Gäste ausgeblendet.'
        "
      >
        <p v-if="activeExcursionForm.role" id="tour-guest-privacy-note" class="guest-privacy-note">
          <AppIcon
            :icon="ACTION_ICONS.lock"
            :size="13"
            group="actions"
            class="guest-privacy-note__icon"
          />
          <span>
            Kosten, Buchungs-/Kontaktdaten und Datei-Anhänge von An-, Ab- und Weiterreisen bleiben
            für Gäste automatisch ausgeblendet.
          </span>
        </p>
      </ToggleSwitchCard>
      <DraftStatusBar
        :status="
          editingExcursion !== null
            ? editExcursionDraft.status.value
            : newExcursionDraft.status.value
        "
        :restored="
          editingExcursion !== null
            ? editExcursionDraft.restored.value
            : newExcursionDraft.restored.value
        "
        :mode="editingExcursion !== null ? 'edit' : 'create'"
        :can-discard="true"
        @discard="
          editingExcursion !== null ? discardEditExcursionDraft() : discardNewExcursionDraft()
        "
      />
      <div class="actions-row">
        <Button
          v-if="editingExcursion !== null"
          type="button"
          variant="danger"
          secondary
          :icon="ACTION_ICONS.delete"
          :disabled="isExcursionUploadingAttachments"
          @click="handleDeleteExcursion"
        >
          Löschen
        </Button>
        <div class="spacer"></div>
        <Button type="button" variant="secondary" class="btn-cancel" @click="handleClose">
          Abbrechen
        </Button>
        <Button type="submit" :disabled="!canSaveExcursion" :title="excursionSaveTooltip">
          {{ editingExcursion !== null ? 'Speichern' : 'Hinzufügen' }}
        </Button>
      </div>
    </form>
  </Modal>

  <!-- Datenschutz-Hinweis bei Zuordnung einer privaten Aufzeichnung zur Tour -->
  <TrackShareWarningModal
    v-model="showTrackShareWarningModal"
    :track-title="shareWarningTrackTitle"
    :tour-title="shareWarningTourTitle"
    @confirm="onConfirmShareModal"
  />
</template>

<style scoped lang="scss">
.edit-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
}

.tour-date-status-row {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--space-lg);
}

.tour-date-field,
.tour-done-field {
  flex: 1 1 200px;
  min-width: 0;
}

.hint.info {
  color: var(--color-text-muted);
  font-size: var(--font-size-xs);
  display: flex;
  align-items: center;
  gap: var(--space-1-5);
  margin: 0;
}

.excursion-tracks-picker {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.excursion-tracks-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2xs);
}

.empty-subtext {
  font-size: var(--font-size-sm);
  color: var(--color-text-muted);
  display: block;
  margin: 0;
}

.guest-visibility-card {
  margin: 0;
}

.guest-privacy-note {
  display: flex;
  align-items: flex-start;
  gap: var(--space-1-5);
  margin: var(--space-2xs) 0 0;
  font-size: var(--font-size-xs);
  font-weight: normal;
  line-height: var(--line-height-snug);
  color: var(--color-text-muted);
}

.guest-privacy-note__icon {
  flex-shrink: 0;
  margin-top: 2px;
  color: var(--color-primary);
}
</style>
