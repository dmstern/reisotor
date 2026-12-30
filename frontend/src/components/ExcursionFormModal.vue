<script setup lang="ts">
import { computed, ref, toRef, watch } from 'vue';
import type { DiaryEntry, Excursion, IdeaRole, LocationTrack, Spot, User } from '../api/types';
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
import DateMismatchAlert, { type DateMismatchItem } from './DateMismatchAlert.vue';
import QuickRecommendationBar, {
  type QuickRecommendationItem,
} from './primitives/QuickRecommendationBar.vue';
import { useAuthStore } from '../stores/auth';
import { useDiaryStore } from '../stores/diary';
import { useTripStore } from '../stores/trip';
import { useEntityRemindersStore } from '../stores/entityReminders';
import { useToast } from '../composables/useToast';
import type { EntityReminderRule } from '../api/types';
import RichTextEditor from './RichTextEditor.vue';
import TrackShareWarningModal from './TrackShareWarningModal.vue';
import DiaryEntryPicker from './DiaryEntryPicker.vue';
import AppIcon from './AppIcon.vue';
import { ACTION_ICONS } from '../utils/actionIcons';
import { FORM_FIELD_ICONS } from '../utils/formFieldIcons';
import { SECTION_ICON_DEFS } from '../utils/sectionIcons';
import { spotCategoryMeta } from '../utils/spotCategory';
import { formatDate, formatDateTime, isFutureDate } from '../utils/dateFormat';
import {
  formatDatesBadge,
  formatDatesFull,
  getSpotDirectDates,
  getTrackDates,
  spotHasDateMismatch,
  spotMatchesDate,
  trackHasDateMismatch,
  trackMatchesDate,
} from '../utils/dateMismatch';
import {
  addDismissedMismatchKeys,
  loadDismissedMismatchKeys,
  removeDismissedMismatchKeys,
} from '../utils/dismissedMismatchAlerts';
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

const auth = useAuthStore();
const diaryStore = useDiaryStore();
const spotsStore = useSpotsStore();
const tracksStore = useTracksStore();
const tripStore = useTripStore();
const entityRemindersStore = useEntityRemindersStore();
const { showToast } = useToast();
const draftReminders = ref<EntityReminderRule[] | null>(null);
const usersRef = toRef(props, 'users');

const BADGE_ICON_SIZE = 12;
const DISMISS_TOAST_DURATION_MS = 8000;
const REC_SPOT_PREFIX = 'spot:';
const REC_TRACK_PREFIX = 'track:';
const REC_DIARY_PREFIX = 'diary:';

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

const dismissedRecKeys = ref<Set<string>>(new Set());
const initialLinkedKeys = ref<Set<string>>(new Set());
const dismissedMismatchKeys = ref<Set<string>>(loadDismissedMismatchKeys(auth.user?.id));

function captureInitialLinks() {
  const keys = new Set<string>();

  for (const spotId of activeExcursionForm.value.spot_ids) {
    keys.add(`${REC_SPOT_PREFIX}${spotId}`);
  }

  for (const trackId of activeExcursionForm.value.track_ids) {
    keys.add(`${REC_TRACK_PREFIX}${trackId}`);
  }

  for (const diaryId of activeExcursionForm.value.diary_ids) {
    keys.add(`${REC_DIARY_PREFIX}${diaryId}`);
  }

  initialLinkedKeys.value = keys;
}

function resetRecommendationState() {
  dismissedRecKeys.value = new Set();
  dismissedMismatchKeys.value = loadDismissedMismatchKeys(auth.user?.id);
  captureInitialLinks();
}

function cleanupLegsForSpots(newSpotIds: number[]) {
  const adjacentPairs = new Set<string>();

  for (let index = 0; index < newSpotIds.length - 1; index++) {
    adjacentPairs.add(`${newSpotIds[index]}-${newSpotIds[index + 1]}`);
  }

  activeExcursionForm.value.legs = (activeExcursionForm.value.legs || [])
    .filter((leg) => adjacentPairs.has(`${leg.from_spot_id}-${leg.to_spot_id}`))
    .map((leg, index) => ({ ...leg, position: index }));
}

function toggleSpotId(spotId: number, checked: boolean) {
  if (checked) {
    if (!activeExcursionForm.value.spot_ids.includes(spotId)) {
      activeExcursionForm.value.spot_ids = [...activeExcursionForm.value.spot_ids, spotId];
    }

    return;
  }

  const nextSpotIds = activeExcursionForm.value.spot_ids.filter((id) => id !== spotId);
  activeExcursionForm.value.spot_ids = nextSpotIds;
  cleanupLegsForSpots(nextSpotIds);
}

function toggleDiaryId(diaryId: number, checked: boolean) {
  if (checked) {
    if (!activeExcursionForm.value.diary_ids.includes(diaryId)) {
      activeExcursionForm.value.diary_ids = [...activeExcursionForm.value.diary_ids, diaryId];
    }

    return;
  }

  activeExcursionForm.value.diary_ids = activeExcursionForm.value.diary_ids.filter(
    (id) => id !== diaryId
  );
}

watch(
  () => [props.show, props.excursion],
  ([show, exc]) => {
    if (show) {
      if (exc) {
        startEditExcursion(exc as Excursion);
      } else {
        openExcursionForm(props.defaultRole, props.defaultTitle);
      }

      resetRecommendationState();
    }
  },
  { immediate: true }
);

watch(
  () => activeExcursionForm.value.date,
  () => {
    resetRecommendationState();
  }
);

watch(
  () => auth.user?.id,
  (userId) => {
    dismissedMismatchKeys.value = loadDismissedMismatchKeys(userId);
  }
);

const sortedSelectableTracks = computed(() => {
  const tourDate = activeExcursionForm.value.date;

  if (!tourDate) {
    return selectableTracksForTour.value;
  }

  const matching: LocationTrack[] = [];
  const remaining: LocationTrack[] = [];

  for (const track of selectableTracksForTour.value) {
    if (trackMatchesDate(track, tourDate)) {
      matching.push(track);
    } else {
      remaining.push(track);
    }
  }

  return [...matching, ...remaining];
});

const quickRecommendationItems = computed<QuickRecommendationItem[]>(() => {
  const tourDate = activeExcursionForm.value.date;

  if (!tourDate) {
    return [];
  }

  const items: QuickRecommendationItem[] = [];

  for (const spot of spotsStore.spots) {
    if (!spotMatchesDate(spot, tourDate)) {
      continue;
    }

    const key = `${REC_SPOT_PREFIX}${spot.id}`;

    if (initialLinkedKeys.value.has(key) || dismissedRecKeys.value.has(key)) {
      continue;
    }

    items.push({
      key,
      label: spot.title,
      reason: 'Geplant am Tag',
      icon: spotCategoryMeta(spot.category).tabler,
      iconGroup: 'categories',
      accepted: activeExcursionForm.value.spot_ids.includes(spot.id),
    });
  }

  for (const track of selectableTracksForTour.value) {
    if (!trackMatchesDate(track, tourDate)) {
      continue;
    }

    const key = `${REC_TRACK_PREFIX}${track.id}`;

    if (initialLinkedKeys.value.has(key) || dismissedRecKeys.value.has(key)) {
      continue;
    }

    items.push({
      key,
      label: trackTitle(track),
      reason: 'Aufgezeichnet am Tag',
      icon: ACTION_ICONS.recordStart,
      iconGroup: 'actions',
      accepted: activeExcursionForm.value.track_ids.includes(track.id),
    });
  }

  for (const entry of diaryStore.entries) {
    if (entry.is_draft || entry.date !== tourDate) {
      continue;
    }

    const key = `${REC_DIARY_PREFIX}${entry.id}`;

    if (initialLinkedKeys.value.has(key) || dismissedRecKeys.value.has(key)) {
      continue;
    }

    items.push({
      key,
      label: entry.title?.trim() || formatDate(entry.date),
      reason: 'Tagebuch am Tag',
      icon: SECTION_ICON_DEFS.diary,
      iconGroup: 'navigation',
      accepted: activeExcursionForm.value.diary_ids.includes(entry.id),
    });
  }

  return items;
});

function toggleQuickRecommendation(key: string) {
  if (key.startsWith(REC_SPOT_PREFIX)) {
    const spotId = Number(key.slice(REC_SPOT_PREFIX.length));
    toggleSpotId(spotId, !activeExcursionForm.value.spot_ids.includes(spotId));
    return;
  }

  if (key.startsWith(REC_TRACK_PREFIX)) {
    const trackId = Number(key.slice(REC_TRACK_PREFIX.length));
    const track = selectableTracksForTour.value.find((candidate) => candidate.id === trackId);

    if (track) {
      onToggleTourTrack(track);
    }

    return;
  }

  if (key.startsWith(REC_DIARY_PREFIX)) {
    const diaryId = Number(key.slice(REC_DIARY_PREFIX.length));
    toggleDiaryId(diaryId, !activeExcursionForm.value.diary_ids.includes(diaryId));
  }
}

function dismissQuickRecommendation(key: string) {
  const next = new Set(dismissedRecKeys.value);
  next.add(key);
  dismissedRecKeys.value = next;

  if (key.startsWith(REC_SPOT_PREFIX)) {
    toggleSpotId(Number(key.slice(REC_SPOT_PREFIX.length)), false);
    return;
  }

  if (key.startsWith(REC_TRACK_PREFIX)) {
    const trackId = Number(key.slice(REC_TRACK_PREFIX.length));
    activeExcursionForm.value.track_ids = activeExcursionForm.value.track_ids.filter(
      (id) => id !== trackId
    );
    tracksToShareOnSave.value.delete(trackId);
    return;
  }

  if (key.startsWith(REC_DIARY_PREFIX)) {
    toggleDiaryId(Number(key.slice(REC_DIARY_PREFIX.length)), false);
  }
}

function acceptAllQuickRecommendations() {
  let pendingPrivateTrack: LocationTrack | null = null;

  for (const item of quickRecommendationItems.value) {
    if (item.accepted) {
      continue;
    }

    if (item.key.startsWith(REC_SPOT_PREFIX)) {
      toggleSpotId(Number(item.key.slice(REC_SPOT_PREFIX.length)), true);
      continue;
    }

    if (item.key.startsWith(REC_TRACK_PREFIX)) {
      const trackId = Number(item.key.slice(REC_TRACK_PREFIX.length));
      const track = selectableTracksForTour.value.find((candidate) => candidate.id === trackId);

      if (!track) {
        continue;
      }

      if (track.visibility === 'private' && props.users.length > 1) {
        if (!pendingPrivateTrack) {
          pendingPrivateTrack = track;
        }

        continue;
      }

      onToggleTourTrack(track);
      continue;
    }

    if (item.key.startsWith(REC_DIARY_PREFIX)) {
      toggleDiaryId(Number(item.key.slice(REC_DIARY_PREFIX.length)), true);
    }
  }

  if (pendingPrivateTrack) {
    onToggleTourTrack(pendingPrivateTrack);
  }
}

function mismatchCaseKey(kind: 'spot' | 'track' | 'diary', id: number): string {
  return `tour-link:${tripStore.currentTripId ?? 0}:${editingExcursion.value ?? 'new'}:${activeExcursionForm.value.date}|${kind}:${id}`;
}

const mismatchedSpots = computed<Spot[]>(() => {
  const tourDate = activeExcursionForm.value.date;

  if (!tourDate) {
    return [];
  }

  const seen = new Set<number>();
  const result: Spot[] = [];

  for (const spotId of activeExcursionForm.value.spot_ids) {
    if (seen.has(spotId)) {
      continue;
    }

    seen.add(spotId);
    const spot = spotsStore.spots.find((candidate) => candidate.id === spotId);

    if (spot && spotHasDateMismatch(spot, tourDate)) {
      result.push(spot);
    }
  }

  return result;
});

const mismatchedTracks = computed<LocationTrack[]>(() => {
  const tourDate = activeExcursionForm.value.date;

  if (!tourDate) {
    return [];
  }

  const seen = new Set<number>();
  const result: LocationTrack[] = [];

  for (const trackId of activeExcursionForm.value.track_ids) {
    if (seen.has(trackId)) {
      continue;
    }

    seen.add(trackId);
    const track = tracksStore.tracks.find((candidate) => candidate.id === trackId);

    if (track && trackHasDateMismatch(track, tourDate)) {
      result.push(track);
    }
  }

  return result;
});

const mismatchedDiaryEntries = computed<DiaryEntry[]>(() => {
  const tourDate = activeExcursionForm.value.date;

  if (!tourDate) {
    return [];
  }

  const seen = new Set<number>();
  const result: DiaryEntry[] = [];

  for (const diaryId of activeExcursionForm.value.diary_ids) {
    if (seen.has(diaryId)) {
      continue;
    }

    seen.add(diaryId);
    const entry = diaryStore.entries.find(
      (candidate) => candidate.id === diaryId && !candidate.is_draft
    );

    if (entry && entry.date && entry.date !== tourDate) {
      result.push(entry);
    }
  }

  return result;
});

const visibleMismatchedSpots = computed(() =>
  mismatchedSpots.value.filter(
    (spot) => !dismissedMismatchKeys.value.has(mismatchCaseKey('spot', spot.id))
  )
);

const visibleMismatchedTracks = computed(() =>
  mismatchedTracks.value.filter(
    (track) => !dismissedMismatchKeys.value.has(mismatchCaseKey('track', track.id))
  )
);

const visibleMismatchedDiaryEntries = computed(() =>
  mismatchedDiaryEntries.value.filter(
    (entry) => !dismissedMismatchKeys.value.has(mismatchCaseKey('diary', entry.id))
  )
);

const visibleMismatchCount = computed(
  () =>
    visibleMismatchedSpots.value.length +
    visibleMismatchedTracks.value.length +
    visibleMismatchedDiaryEntries.value.length
);

const mismatchAlertItems = computed<DateMismatchItem[]>(() => [
  ...visibleMismatchedSpots.value.map((spot) => ({
    key: `${REC_SPOT_PREFIX}${spot.id}`,
    label: spot.title,
    meta: formatDatesFull(getSpotDirectDates(spot), 'Geplant'),
    removeLabel: `Zuordnung zu ${spot.title} aufheben`,
  })),
  ...visibleMismatchedTracks.value.map((track) => ({
    key: `${REC_TRACK_PREFIX}${track.id}`,
    label: trackTitle(track),
    meta: formatDatesFull(getTrackDates(track), 'Aufgezeichnet'),
    removeLabel: `Zuordnung zu ${trackTitle(track)} aufheben`,
  })),
  ...visibleMismatchedDiaryEntries.value.map((entry) => {
    const label = entry.title?.trim() || formatDate(entry.date);
    return {
      key: `${REC_DIARY_PREFIX}${entry.id}`,
      label,
      meta: `vom ${formatDate(entry.date)}`,
      removeLabel: `Zuordnung zu ${label} aufheben`,
    };
  }),
]);

function removeMismatchByKey(key: string) {
  if (key.startsWith(REC_SPOT_PREFIX)) {
    toggleSpotId(Number(key.slice(REC_SPOT_PREFIX.length)), false);
    return;
  }

  if (key.startsWith(REC_TRACK_PREFIX)) {
    const trackId = Number(key.slice(REC_TRACK_PREFIX.length));
    activeExcursionForm.value.track_ids = activeExcursionForm.value.track_ids.filter(
      (id) => id !== trackId
    );
    tracksToShareOnSave.value.delete(trackId);
    return;
  }

  if (key.startsWith(REC_DIARY_PREFIX)) {
    toggleDiaryId(Number(key.slice(REC_DIARY_PREFIX.length)), false);
  }
}

function unselectAllMismatched() {
  const removeSpotIds = new Set(visibleMismatchedSpots.value.map((spot) => spot.id));
  const removeTrackIds = new Set(visibleMismatchedTracks.value.map((track) => track.id));
  const removeDiaryIds = new Set(visibleMismatchedDiaryEntries.value.map((entry) => entry.id));

  if (removeSpotIds.size > 0) {
    const nextSpotIds = activeExcursionForm.value.spot_ids.filter((id) => !removeSpotIds.has(id));
    activeExcursionForm.value.spot_ids = nextSpotIds;
    cleanupLegsForSpots(nextSpotIds);
  }

  if (removeTrackIds.size > 0) {
    activeExcursionForm.value.track_ids = activeExcursionForm.value.track_ids.filter(
      (id) => !removeTrackIds.has(id)
    );

    for (const trackId of removeTrackIds) {
      tracksToShareOnSave.value.delete(trackId);
    }
  }

  if (removeDiaryIds.size > 0) {
    activeExcursionForm.value.diary_ids = activeExcursionForm.value.diary_ids.filter(
      (id) => !removeDiaryIds.has(id)
    );
  }
}

function handleDismissMismatchAlert() {
  const keysToDismiss = [
    ...visibleMismatchedSpots.value.map((spot) => mismatchCaseKey('spot', spot.id)),
    ...visibleMismatchedTracks.value.map((track) => mismatchCaseKey('track', track.id)),
    ...visibleMismatchedDiaryEntries.value.map((entry) => mismatchCaseKey('diary', entry.id)),
  ];

  if (keysToDismiss.length === 0) {
    return;
  }

  dismissedMismatchKeys.value = addDismissedMismatchKeys(keysToDismiss, auth.user?.id);
  showToast({
    message: 'Datums-Hinweis für diese Zuordnung ausgeblendet.',
    type: 'info',
    duration: DISMISS_TOAST_DURATION_MS,
    action: {
      label: 'Wieder anzeigen',
      onClick: () => {
        dismissedMismatchKeys.value = removeDismissedMismatchKeys(keysToDismiss, auth.user?.id);
      },
    },
  });
}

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
      <QuickRecommendationBar
        v-if="quickRecommendationItems.length > 0"
        title="Empfehlungen für diesen Tag"
        :items="quickRecommendationItems"
        @toggle="toggleQuickRecommendation"
        @dismiss="dismissQuickRecommendation"
        @accept-all="acceptAllQuickRecommendations"
      />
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
          :tour-date="activeExcursionForm.date"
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
              v-for="trk in sortedSelectableTracks"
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
              <template
                v-if="
                  (activeExcursionForm.date &&
                    (trackMatchesDate(trk, activeExcursionForm.date) ||
                      trackHasDateMismatch(trk, activeExcursionForm.date))) ||
                  trk.visibility === 'private'
                "
                #trailing
              >
                <span class="excursion-track-trailing">
                  <Badge
                    v-if="
                      activeExcursionForm.date && trackMatchesDate(trk, activeExcursionForm.date)
                    "
                    variant="primary"
                    size="sm"
                  >
                    <AppIcon
                      :icon="ACTION_ICONS.recommended"
                      :size="BADGE_ICON_SIZE"
                      group="actions"
                    />
                    Empfohlen – gleicher Tag
                  </Badge>
                  <Badge
                    v-else-if="
                      activeExcursionForm.date &&
                      trackHasDateMismatch(trk, activeExcursionForm.date)
                    "
                    variant="warning"
                    size="sm"
                    :title="formatDatesFull(getTrackDates(trk), 'Aufgezeichnet')"
                  >
                    <AppIcon :icon="ACTION_ICONS.warning" :size="BADGE_ICON_SIZE" group="actions" />
                    {{ formatDatesBadge(getTrackDates(trk), 'Vom') }}
                  </Badge>
                  <Badge
                    v-if="trk.visibility === 'private'"
                    size="sm"
                    title="Aktuell nur für dich sichtbar"
                  >
                    <AppIcon :icon="ACTION_ICONS.private" :size="11" group="actions" />
                    Privat
                  </Badge>
                </span>
              </template>
            </DropdownMenuItem>
          </div>
        </div>
      </CollapsibleFieldset>
      <DiaryEntryPicker
        v-model="activeExcursionForm.diary_ids"
        :dates="activeExcursionForm.date ? [activeExcursionForm.date] : []"
        :show-recommendations="false"
        :show-mismatch-alert="false"
        id-prefix="tour-diary"
      />
      <DateMismatchAlert
        v-if="visibleMismatchCount > 0"
        header="Folgende ausgewählte Zuordnungen passen nicht zum Tour-Datum:"
        :items="mismatchAlertItems"
        :remove-all-label="
          visibleMismatchCount > 1
            ? `Alle ${visibleMismatchCount} Zuordnungen aufheben`
            : 'Zuordnung aufheben'
        "
        data-testid="tour-date-mismatch-alert"
        @remove="removeMismatchByKey"
        @remove-all="unselectAllMismatched"
        @dismiss="handleDismissMismatchAlert"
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
        no-margin
        :icon="
          activeExcursionForm.guest_visible ? ACTION_ICONS.guestVisible : ACTION_ICONS.guestHidden
        "
        :modified="isEditTourGuestVisibleModified"
        label="Auch für Gäste sichtbar"
        :description="
          activeExcursionForm.guest_visible
            ? 'Gäste im Lesemodus können diese Tour sehen.'
            : 'Nur Reisegruppe – für Gäste ausgeblendet.'
        "
        note="Kosten und Datei-Anhänge bleiben für Gäste automatisch ausgeblendet."
      />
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

.excursion-track-trailing {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--space-1);
}

.empty-subtext {
  font-size: var(--font-size-sm);
  color: var(--color-text-muted);
  display: block;
  margin: 0;
}
</style>
