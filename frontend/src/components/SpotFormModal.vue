<script setup lang="ts">
import { computed, ref, toRef, watch } from 'vue';
import type { Spot, User } from '../api/types';
import Modal from './Modal.vue';
import FormField from './FormField.vue';
import Badge from './primitives/Badge.vue';
import Alert from './primitives/Alert.vue';
import Input from './primitives/Input.vue';
import Select from './primitives/Select.vue';
import Button from './primitives/Button.vue';
import ToggleSwitchCard from './primitives/ToggleSwitchCard.vue';
import SegmentedToggle from './SegmentedToggle.vue';
import Checkbox from './primitives/Checkbox.vue';
import CollapsibleFieldset from './primitives/CollapsibleFieldset.vue';
import LocationPicker from './LocationPicker.vue';
import CoverImagePicker from './CoverImagePicker.vue';
import RichTextEditor from './RichTextEditor.vue';
import TourAssignDropdown from './TourAssignDropdown.vue';
import FileAttachments from './FileAttachments.vue';
import EntityRemindersControl from './EntityRemindersControl.vue';
import DraftStatusBar from './DraftStatusBar.vue';
import { useEntityRemindersStore } from '../stores/entityReminders';
import type { EntityReminderRule } from '../api/types';
import PickerMenu from './primitives/PickerMenu.vue';
import InfoPopover from './primitives/InfoPopover.vue';
import DiaryEntryPicker from './DiaryEntryPicker.vue';
import AppIcon from './AppIcon.vue';
import { ACTION_ICONS } from '../utils/actionIcons';
import { FORM_FIELD_ICONS } from '../utils/formFieldIcons';
import { SECTION_ICON_DEFS } from '../utils/sectionIcons';
import { formatDate } from '../utils/dateFormat';
import {
  spotCategoryMeta,
  isTransitCategory,
  isHomeCategory,
  isVacationCategory,
} from '../utils/spotCategory';
import { normalizeWebUrl } from '../utils/linkLabel';
import { formatEuroAmount } from '../utils/tourCosts';
import { useAuthStore } from '../stores/auth';
import {
  hasPositiveSpotAmount,
  useSpotForm,
  type SpotInitialPlace,
} from '../composables/useSpotForm';

const props = defineProps<{
  show: boolean;
  spot?: Spot | null;
  defaultCategory?: string;
  defaultTourTitle?: string;
  initialPlace?: SpotInitialPlace | null;
  tripId: number;
  users: User[];
  spotScheduledDates: Map<number, string>;
}>();

const emit = defineEmits<{
  (e: 'update:show', value: boolean): void;
  (e: 'update:spot', value: Spot | null): void;
  (e: 'openScheduleDetail', item: unknown): void;
  (e: 'created', spot: Spot): void;
}>();

const authStore = useAuthStore();
const entityRemindersStore = useEntityRemindersStore();
const draftReminders = ref<EntityReminderRule[] | null>(null);
const usersRef = toRef(props, 'users');
const spotScheduledDatesRef = toRef(props, 'spotScheduledDates');

const spotFormComposable = useSpotForm({
  tripId: props.tripId,
  users: usersRef,
  spotScheduledDates: spotScheduledDatesRef,
});

const {
  showSpotForm,
  newSpotDraft,
  openSpotForm,
  closeSpotForm,
  discardNewSpotDraft,
  addSpot,
  editingSpot,
  editSpotDraft,
  startEditSpot,
  closeEditSpotForm,
  discardEditSpotDraft,
  submitEditSpot,
  deleteEditingSpot,
  activeSpotForm,
  spotTitleTouched,
  showSpotTitleError,
  canSaveSpot,
  spotSaveTooltip,
  isSpotModalDirty,
  spotManualPin,
  spotLocationError,
  editSpotLocationError,
  isSpotUploadingAttachments,
  isSpotUploadingCoverImage,
  isFetchingSpotPreview,
  spotPreviewImages,
  spotPreviewImage,
  editSpotPreviewImage,
  spotImageSearchContext,
  resetEditSpotImage,
  spotReferencePoints,
  editSpotReferencePoints,
  spotPickerCenter,
  showSpotScheduleSection,
  showSpotCostSection,
  isScheduledDateDone,
  toggleScheduledDateDone,
  removeScheduledDate,
  openScheduledDateInCalendar,
  addSchedulePopoverOpen,
  addScheduleDateVal,
  addScheduleBtnRef,
  addScheduleMenuStyle,
  toggleAddSchedulePopover,
  submitAddSpotToDate,
  modalTourAssignments,
  toggleTourAssignment,
  createTourAssignment,
  removeTourTitle,
  getTourDate,
  isTourTravel,
  isTourDone,
  onSpotMapsLinkUpdate,
  onSpotLocationSelect,
  spotLocationPickerRef,
  onSpotLocationClear,
  resetEditSpotLocation,
  isEditSpotLocationModified,
  isEditSpotTitleModified,
  isEditSpotCategoryModified,
  isEditSpotAddressModified,
  isEditSpotSideModified,
  isEditSpotImageModified,
  isEditSpotNoteModified,
  isEditSpotStartDateModified,
  isEditSpotEndDateModified,
  isEditSpotCheckinModified,
  isEditSpotCheckoutModified,
  isEditSpotContactModified,
  isEditSpotAmountModified,
  isEditSpotPaidByModified,
  isEditSpotLinkModified,
  isEditSpotVeganModified,
  isEditSpotWheelchairModified,
  isEditSpotGuestVisibleModified,
} = spotFormComposable;

const isAccommodation = computed(() => activeSpotForm.value.category === 'Unterkunft');

const hasActiveSpotAmount = computed(() => hasPositiveSpotAmount(activeSpotForm.value.amount));

const spotCostSectionSummary = computed(() => {
  if (!hasActiveSpotAmount.value) {
    return '';
  }

  return formatEuroAmount(Number(activeSpotForm.value.amount));
});

const singleUserPayerId = computed(() => props.users[0]?.id ?? authStore.user?.id ?? null);
const isSingleUserSpotPaid = computed(() => Boolean(activeSpotForm.value.paid_by_user_id));

function onSingleUserSpotPaidToggle(checked: unknown) {
  if (checked && singleUserPayerId.value != null) {
    activeSpotForm.value.paid_by_user_id = String(singleUserPayerId.value);
  } else {
    activeSpotForm.value.paid_by_user_id = '';
  }
}

function onLinkBlur() {
  if (activeSpotForm.value.link?.trim()) {
    activeSpotForm.value.link = normalizeWebUrl(activeSpotForm.value.link);
  }
}

const scheduledCount = computed(() => activeSpotForm.value.scheduledDates?.length ?? 0);

const spotDiaryReferenceDates = computed(() => {
  const dates = new Set<string>();

  for (const scheduledDate of activeSpotForm.value.scheduledDates ?? []) {
    if (scheduledDate) {
      dates.add(scheduledDate);
    }
  }

  for (const tourTitle of activeSpotForm.value.tourTitles ?? []) {
    const tourDate = getTourDate(tourTitle);

    if (tourDate) {
      dates.add(tourDate);
    }
  }

  return Array.from(dates);
});

const manualRegionVisible = ref(false);

const showSpotRegionSection = computed(() => {
  const cat = activeSpotForm.value.category;
  return (
    manualRegionVisible.value ||
    Boolean(editingSpot.value?.is_home) ||
    isTransitCategory(cat) ||
    isHomeCategory(cat) ||
    Boolean(activeSpotForm.value.is_home)
  );
});

const SPOT_REGION_OPTIONS = [
  { value: 'vacation', label: 'Urlaubsregion', icon: ACTION_ICONS.vacation },
  { value: 'home', label: 'Heimat-Seite', icon: ACTION_ICONS.home },
];

const SPOT_VEGAN_OPTIONS = [
  { value: '', label: 'Keine Angabe' },
  { value: 'yes', label: 'Vegane Optionen', icon: ACTION_ICONS.vegan },
  { value: 'only', label: 'Rein vegan', icon: ACTION_ICONS.vegan },
];

const SPOT_WHEELCHAIR_OPTIONS = [
  { value: '', label: 'Keine Angabe' },
  { value: 'limited', label: 'Teilweise barrierefrei', icon: ACTION_ICONS.wheelchair },
  { value: 'yes', label: 'Barrierefrei', icon: ACTION_ICONS.wheelchair },
];

function onVeganChange(val: string) {
  activeSpotForm.value.vegan = val === 'only' || val === 'yes' ? val : null;
}

function onWheelchairChange(val: string) {
  activeSpotForm.value.wheelchair = val === 'yes' || val === 'limited' ? val : null;
}

function onRegionModeChange(mode: string) {
  activeSpotForm.value.is_home = mode === 'home';
}

function enableSpotRegionManual() {
  manualRegionVisible.value = true;
  activeSpotForm.value.is_home = true;
}

watch(
  () => [props.show, props.spot, props.initialPlace],
  ([show, spot, initialPlace]) => {
    manualRegionVisible.value = false;

    if (show) {
      if (spot) {
        startEditSpot(spot as Spot);
      } else {
        openSpotForm(
          props.defaultCategory,
          props.defaultTourTitle,
          (initialPlace as SpotInitialPlace | null | undefined) ?? null
        );
      }
    }
  },
  { immediate: true }
);

function handleClose() {
  manualRegionVisible.value = false;
  draftReminders.value = null;

  if (editingSpot.value !== null) {
    closeEditSpotForm();
  } else {
    closeSpotForm();
  }

  emit('update:show', false);
  emit('update:spot', null);
}

async function handleAddSpot() {
  const pendingReminders = draftReminders.value;
  const created = await addSpot();

  if (!created || showSpotForm.value) {
    return;
  }

  if (created.id && pendingReminders !== null && props.tripId > 0) {
    await entityRemindersStore.setReminders(props.tripId, 'spots', created.id, pendingReminders);
  }

  draftReminders.value = null;
  emit('created', created);
  emit('update:show', false);
  emit('update:spot', null);
}

async function handleSubmitEditSpot() {
  await submitEditSpot();

  if (editingSpot.value === null) {
    emit('update:show', false);
    emit('update:spot', null);
  }
}

async function handleDeleteSpot() {
  await deleteEditingSpot();

  if (editingSpot.value === null) {
    emit('update:show', false);
    emit('update:spot', null);
  }
}

function handleOpenScheduledDate(date: string) {
  openScheduledDateInCalendar(date);
  emit('openScheduleDetail', { date });
}
</script>

<template>
  <Modal
    :model-value="show || editingSpot !== null"
    :title="editingSpot !== null ? 'Spot bearbeiten' : 'Neuer Spot'"
    full-height
    :confirm-close="isSpotModalDirty"
    :confirm-close-mode="editingSpot !== null ? 'unsaved' : 'draft'"
    confirm-close-entity="Spot"
    @update:model-value="(v) => !v && handleClose()"
  >
    <form
      class="edit-form"
      @submit.prevent="editingSpot !== null ? handleSubmitEditSpot() : handleAddSpot()"
    >
      <!-- 1. Standort-Bereich (Vollflächige Minikarte mit schwebender Suche & Polaroid-Card) -->
      <div class="spot-location-section">
        <LocationPicker
          ref="spotLocationPickerRef"
          v-model="spotManualPin"
          v-model:title="activeSpotForm.title"
          v-model:category="activeSpotForm.category"
          :address="activeSpotForm.address"
          :maps-link="activeSpotForm.maps_link"
          :proximity-bias="spotPickerCenter"
          :center="spotPickerCenter"
          :reference-points="editingSpot !== null ? editSpotReferencePoints : spotReferencePoints"
          :title-required="true"
          :title-invalid="showSpotTitleError"
          :modified="isEditSpotLocationModified"
          :modified-fields="{
            title: isEditSpotTitleModified,
            category: isEditSpotCategoryModified,
            address: isEditSpotAddressModified,
          }"
          @update:address="activeSpotForm.address = $event"
          @update:maps-link="onSpotMapsLinkUpdate"
          @select="onSpotLocationSelect"
          @clear="onSpotLocationClear"
          @reset="resetEditSpotLocation"
          @blur="spotTitleTouched = true"
        >
          <template #media>
            <CoverImagePicker
              v-model="activeSpotForm.image_url"
              v-model:uploading="isSpotUploadingCoverImage"
              :trip-id="tripId"
              :loading="isFetchingSpotPreview && !activeSpotForm.image_url.trim()"
              variant="polaroid"
              :preview-image="editingSpot !== null ? editSpotPreviewImage : spotPreviewImage"
              :placeholder-icon="spotCategoryMeta(activeSpotForm.category).tabler"
              icon-group="categories"
              modal-title="Spot-Bild bearbeiten"
              :modified="isEditSpotImageModified"
              :initial-value="editingSpot !== null ? (editingSpot.image_url ?? '') : ''"
              :search-context="spotImageSearchContext"
              :initial-suggestions="spotPreviewImages"
              @reset="resetEditSpotImage"
            />
          </template>
        </LocationPicker>
        <p v-if="showSpotTitleError" class="hint error">
          <AppIcon :icon="ACTION_ICONS.warning" :size="14" group="actions" />
          Bitte gib einen Titel für den Spot ein.
        </p>
        <p
          v-if="editingSpot !== null ? editSpotLocationError : spotLocationError"
          class="hint error"
        >
          <AppIcon :icon="ACTION_ICONS.mapPinExclamation" :size="14" group="actions" /> Der Standort
          konnte auch automatisch nicht ermittelt werden. Bitte tippe auf die Karte, um ihn manuell
          zu setzen.
        </p>
      </div>

      <!-- 2. Urlaubsregion-Umschalter (bei Transit-Orten wie Flughafen/Bahnhof, bei Heimatort oder manuellem Aufruf) -->
      <div v-if="showSpotRegionSection" class="spot-region-section">
        <div class="spot-region-row">
          <div class="spot-region-info">
            <div class="spot-region-header">
              <span
                id="spotRegionLabel"
                class="spot-region-label"
                :class="{ 'is-modified': isEditSpotSideModified }"
              >
                <AppIcon
                  :icon="FORM_FIELD_ICONS.maps"
                  :size="15"
                  group="formFields"
                  class="spot-region-label-icon"
                />
                <span>Zuordnung</span>
                <span
                  v-if="isEditSpotSideModified"
                  class="modified-dot"
                  title="Geändert"
                  aria-label="Geändert"
                />
              </span>
              <InfoPopover
                title="Wofür ist die Zuordnung?"
                aria-label="Hinweise zur Zuordnung von Reiseziel und Heimat-Seite anzeigen"
                :icon-size="15"
                :menu-width="290"
                placement="auto"
                align="left"
              >
                <p class="spot-region-popover-item">
                  <AppIcon
                    :icon="SECTION_ICON_DEFS.map"
                    :size="15"
                    group="actions"
                    class="spot-region-popover-icon"
                    aria-hidden="true"
                  />
                  <span>
                    <strong>Karte:</strong> Hält den Kartenausschnitt auf der Urlaubsregion
                    fokussiert und trennt Urlaubs- und Heimatorte beim Zoomen.
                  </span>
                </p>
                <p class="spot-region-popover-item">
                  <AppIcon
                    :icon="ACTION_ICONS.sun"
                    :size="15"
                    group="actions"
                    class="spot-region-popover-icon"
                    aria-hidden="true"
                  />
                  <span>
                    <strong>Wetter:</strong> Heimatorte liefern die Wetterdaten für das
                    Heimat-Wetter im Dashboard und an An-/Abreisetagen.
                  </span>
                </p>
              </InfoPopover>
            </div>
            <p id="spotRegionHint" class="spot-region-hint">
              {{
                activeSpotForm.is_home
                  ? 'Auf der Heimat-Seite (z. B. Abflughafen, Bahnhof, Zuhause).'
                  : 'Am Reiseziel (z. B. Unterkunft, Restaurant, Strand, Zielflughafen).'
              }}
            </p>
          </div>
          <div class="spot-region-control">
            <SegmentedToggle
              id="spotRegionToggle"
              role="group"
              aria-labelledby="spotRegionLabel"
              aria-describedby="spotRegionHint"
              :model-value="activeSpotForm.is_home ? 'home' : 'vacation'"
              :options="SPOT_REGION_OPTIONS"
              :modified="isEditSpotSideModified"
              @update:model-value="onRegionModeChange"
            />
          </div>
        </div>
        <p
          v-if="activeSpotForm.is_home && isVacationCategory(activeSpotForm.category)"
          class="spot-region-warning-text"
        >
          <AppIcon :icon="ACTION_ICONS.warning" :size="13" group="actions" />
          <span>
            Orte der Kategorie „{{ activeSpotForm.category || 'Unterkunft' }}“ liegen üblicherweise
            am Reiseziel. Als Heimatort wird dieser Ort auf der Karte separat außerhalb der
            Urlaubsregion geführt.
          </span>
        </p>
      </div>
      <div v-else class="spot-region-override-row">
        <button
          type="button"
          class="spot-region-override-btn"
          title="Diesen Ort als Heimat-Seite außerhalb der Urlaubsregion festlegen"
          @click="enableSpotRegionManual"
        >
          <AppIcon :icon="ACTION_ICONS.home" :size="13" group="actions" />
          <span>Als Heimatort festlegen</span>
        </button>
      </div>

      <template v-if="activeSpotForm.category === 'Unterkunft'">
        <div class="row">
          <FormField icon="date" label="Check-in-Datum" :modified="isEditSpotStartDateModified">
            <template #extra>
              <EntityRemindersControl
                v-if="tripId > 0"
                v-model="draftReminders"
                size="sm"
                align="right"
                :trip-id="tripId"
                domain="spots"
                :entity-id="editingSpot?.id ?? null"
                :has-time="!!activeSpotForm.checkin"
                :has-date="!!activeSpotForm.start_date"
              />
            </template>
            <template #default="{ modified }">
              <Input v-model="activeSpotForm.start_date" type="date" :modified="modified" />
            </template>
          </FormField>
          <FormField
            icon="date"
            label="Check-out-Datum"
            :modified="isEditSpotEndDateModified"
            v-slot="{ modified }"
          >
            <Input v-model="activeSpotForm.end_date" type="date" :modified="modified" />
          </FormField>
        </div>
        <div class="row">
          <FormField
            icon="time"
            label="Check-in-Zeit"
            :modified="isEditSpotCheckinModified"
            v-slot="{ modified }"
          >
            <Input v-model="activeSpotForm.checkin" type="time" :modified="modified" />
          </FormField>
          <FormField
            icon="time"
            label="Check-out-Zeit"
            :modified="isEditSpotCheckoutModified"
            v-slot="{ modified }"
          >
            <Input v-model="activeSpotForm.checkout" type="time" :modified="modified" />
          </FormField>
        </div>
        <FormField
          icon="contact"
          label="Kontakt"
          :modified="isEditSpotContactModified"
          v-slot="{ modified }"
        >
          <Input
            v-model="activeSpotForm.contact"
            type="text"
            placeholder="Kontakt (Telefon/E-Mail/Text)"
            :modified="modified"
          />
        </FormField>
        <div class="row">
          <FormField
            icon="amount"
            label="Kosten"
            :modified="isEditSpotAmountModified"
            v-slot="{ modified }"
          >
            <Input
              v-model="activeSpotForm.amount"
              type="number"
              step="0.01"
              placeholder="Kosten (€)"
              :modified="modified"
            />
          </FormField>
          <FormField
            v-if="users.length > 1"
            icon="shared"
            label="Bezahlt von"
            :modified="isEditSpotPaidByModified"
            v-slot="{ modified }"
          >
            <Select v-model="activeSpotForm.paid_by_user_id" :modified="modified">
              <option value="">Bezahlt von –</option>
              <option v-for="u in users" :key="u.id" :value="String(u.id)">
                {{ u.avatar }} {{ u.username }}
              </option>
            </Select>
          </FormField>
        </div>
      </template>

      <FormField
        icon="link"
        :label="isAccommodation ? 'Buchungs-Link' : 'Website / Link'"
        :modified="isEditSpotLinkModified"
        v-slot="{ modified }"
      >
        <Input
          v-model="activeSpotForm.link"
          type="url"
          :placeholder="
            isAccommodation
              ? 'Buchungs-Link (z. B. Airbnb, Booking, Trivago)'
              : 'Website / Link (z. B. Tickets, Speisekarte)'
          "
          :modified="modified"
          @blur="onLinkBlur"
        />
      </FormField>

      <FormField
        :icon="ACTION_ICONS.vegan"
        label="Veganes Angebot"
        :modified="isEditSpotVeganModified"
        v-slot="{ modified }"
      >
        <SegmentedToggle
          id="spotVeganToggle"
          size="sm"
          auto-width
          role="group"
          aria-label="Veganes Angebot"
          :model-value="activeSpotForm.vegan ?? ''"
          :options="SPOT_VEGAN_OPTIONS"
          :modified="modified"
          @update:model-value="onVeganChange"
        />
      </FormField>

      <FormField
        :icon="ACTION_ICONS.wheelchair"
        label="Barrierefreiheit"
        :modified="isEditSpotWheelchairModified"
        v-slot="{ modified }"
      >
        <SegmentedToggle
          id="spotWheelchairToggle"
          size="sm"
          auto-width
          role="group"
          aria-label="Barrierefreiheit"
          :model-value="activeSpotForm.wheelchair ?? ''"
          :options="SPOT_WHEELCHAIR_OPTIONS"
          :modified="modified"
          @update:model-value="onWheelchairChange"
        />
      </FormField>

      <FormField icon="note" label="Notiz" :modified="isEditSpotNoteModified" v-slot="{ modified }">
        <RichTextEditor
          v-model="activeSpotForm.note"
          placeholder="Notiz"
          compact
          expandable
          :modified="modified"
        />
      </FormField>

      <!-- Kombiniertes "Einplanen"-Fieldset: Touren zuordnen + Datum einplanen in einem Bereich -->
      <CollapsibleFieldset
        v-model="showSpotScheduleSection"
        label="Einplanen"
        :icon="FORM_FIELD_ICONS.date"
        icon-group="formFields"
      >
        <template #count>
          <span v-if="activeSpotForm.tourTitles.length || scheduledCount" class="picker-count">
            ({{
              [
                activeSpotForm.tourTitles.length
                  ? `${activeSpotForm.tourTitles.length} ${activeSpotForm.tourTitles.length === 1 ? 'Tour' : 'Touren'}`
                  : '',
                scheduledCount
                  ? `${scheduledCount} ${scheduledCount === 1 ? 'Termin' : 'Termine'}`
                  : '',
              ]
                .filter(Boolean)
                .join(', ')
            }})
          </span>
        </template>
        <!-- Oben: Tour zuordnen (Pop-over) & Datum-Hinzufügen-Button -->
        <div class="schedule-controls">
          <div class="schedule-actions-row">
            <TourAssignDropdown
              :tours="modalTourAssignments"
              @toggle-tour="toggleTourAssignment"
              @create-tour="createTourAssignment"
            />
            <Button
              ref="addScheduleBtnRef"
              type="button"
              variant="secondary"
              size="sm"
              :active="addSchedulePopoverOpen"
              class="add-schedule-btn"
              title="Zu einem Datum einplanen"
              @click="toggleAddSchedulePopover($event)"
            >
              <AppIcon :icon="ACTION_ICONS.calendarPlus" :size="15" group="actions" />
              <span>Datum hinzufügen</span>
            </Button>
            <EntityRemindersControl
              v-if="tripId > 0 && !isAccommodation"
              v-model="draftReminders"
              size="sm"
              :trip-id="tripId"
              domain="spots"
              :entity-id="editingSpot?.id ?? null"
              :has-time="false"
              :has-date="
                (editingSpot?.dates?.length ?? 0) > 0 || spotDiaryReferenceDates.length > 0
              "
            />
            <Teleport to="body">
              <PickerMenu
                :open="addSchedulePopoverOpen"
                class="add-schedule-popover"
                :style="addScheduleMenuStyle"
                @close="addSchedulePopoverOpen = false"
              >
                <!-- eslint-disable-next-line vuejs-accessibility/label-has-for -->
                <label class="add-schedule-label">
                  <span>Datum auswählen:</span>
                  <Input
                    type="date"
                    v-model="addScheduleDateVal"
                    class="field-input add-schedule-input"
                    @change="submitAddSpotToDate"
                    @keyup.enter="submitAddSpotToDate"
                  />
                </label>
              </PickerMenu>
            </Teleport>
          </div>
        </div>

        <!-- Danach: Gemeinsame Chips für ausgewählte Touren (orange) & Termine (grau) -->
        <div v-if="activeSpotForm.tourTitles.length || scheduledCount" class="assign-chips">
          <!-- Tour-Chips (orange) & Reise-Chips (grün) -->
          <Badge
            v-for="title in activeSpotForm.tourTitles"
            :key="'tour-' + title"
            class="assign-chip tour-chip"
            :class="[
              isTourTravel(title) ? 'assign-chip--travel' : 'assign-chip--tour',
              { 'is-done': isTourDone(title) },
            ]"
            variant="custom"
            size="md"
            closable
            close-button-class="assign-chip-remove"
            :close-aria-label="`Von '${title}' entfernen`"
            close-title="Entfernen"
            @close="removeTourTitle(title)"
          >
            <span
              class="assign-chip-action"
              :title="
                title +
                (getTourDate(title) ? ` · ${formatDate(getTourDate(title)!)}` : '') +
                (isTourDone(title) ? ' · Gemacht' : '')
              "
            >
              <AppIcon
                v-if="isTourDone(title)"
                :icon="ACTION_ICONS.done"
                :size="14"
                group="actions"
                class="assign-chip-tour-done-icon"
              />
              <AppIcon
                :icon="
                  isTourTravel(title) ? SECTION_ICON_DEFS.travel : SECTION_ICON_DEFS.excursions
                "
                :size="14"
                group="navigation"
              />
              <span class="assign-chip-label">
                {{ title
                }}<template v-if="getTourDate(title)">
                  &nbsp;·&nbsp;{{ formatDate(getTourDate(title)!) }}</template
                >
              </span>
            </span>
          </Badge>

          <!-- Termin-Chips: grau (--color-calendar-appointment), grün wenn besucht -->
          <Badge
            v-for="date in activeSpotForm.scheduledDates"
            :key="'sched-' + date"
            class="assign-chip assign-chip--schedule"
            :class="{ 'is-done': isScheduledDateDone(date) }"
            variant="custom"
            size="md"
            closable
            close-button-class="assign-chip-remove"
            :close-aria-label="`Termin am ${formatDate(date)} entfernen`"
            close-title="Termin entfernen"
            @close="removeScheduledDate(date)"
          >
            <button
              v-if="!isAccommodation"
              type="button"
              class="assign-chip-done-toggle"
              :title="
                isScheduledDateDone(date) ? 'Als nicht besucht markieren' : 'Als besucht markieren'
              "
              :aria-label="
                isScheduledDateDone(date) ? 'Als nicht besucht markieren' : 'Als besucht markieren'
              "
              @click.stop="toggleScheduledDateDone(date)"
            >
              <AppIcon
                :icon="isScheduledDateDone(date) ? ACTION_ICONS.done : ACTION_ICONS.notDone"
                :size="14"
                group="actions"
              />
            </button>
            <button
              v-if="editingSpot !== null"
              type="button"
              class="assign-chip-action"
              title="Termin im Kalender öffnen"
              @click="handleOpenScheduledDate(date)"
            >
              <span class="assign-chip-label">{{ formatDate(date) }}</span>
            </button>
            <span v-else class="assign-chip-action">
              <AppIcon
                v-if="isAccommodation"
                :icon="FORM_FIELD_ICONS.date"
                :size="14"
                group="formFields"
              />
              <span class="assign-chip-label">{{ formatDate(date) }}</span>
            </span>
          </Badge>
        </div>
      </CollapsibleFieldset>

      <CollapsibleFieldset
        v-if="!isAccommodation"
        v-model="showSpotCostSection"
        label="Kosten"
        :icon="FORM_FIELD_ICONS.amount"
        icon-group="formFields"
      >
        <template #count>
          <span v-if="spotCostSectionSummary" class="picker-count">
            ({{ spotCostSectionSummary }})
          </span>
        </template>
        <div class="row">
          <FormField
            icon="amount"
            label="Kosten"
            :modified="isEditSpotAmountModified"
            v-slot="{ modified }"
          >
            <Input
              v-model="activeSpotForm.amount"
              type="number"
              step="0.01"
              min="0"
              placeholder="Kosten (€)"
              :modified="modified"
            />
          </FormField>
          <FormField
            v-if="users.length > 1"
            icon="shared"
            label="Bezahlt von"
            :modified="isEditSpotPaidByModified"
            v-slot="{ modified }"
          >
            <Select v-model="activeSpotForm.paid_by_user_id" :modified="modified">
              <option value="">– wählen –</option>
              <option v-for="u in users" :key="u.id" :value="String(u.id)">
                {{ u.avatar }} {{ u.username }}
              </option>
            </Select>
          </FormField>
        </div>
        <p
          v-if="users.length > 1 && hasActiveSpotAmount && !activeSpotForm.paid_by_user_id"
          class="spot-cost-hint"
        >
          Ohne Zahler:in wird der Betrag als Richtwert gespeichert und nicht ins Budget übernommen.
        </p>
        <div v-else-if="users.length <= 1" class="spot-cost-paid-row">
          <Checkbox
            id="spotSingleUserPaid"
            size="sm"
            :model-value="isSingleUserSpotPaid"
            @update:model-value="onSingleUserSpotPaidToggle"
          />
          <!-- eslint-disable-next-line vuejs-accessibility/label-has-for -->
          <label for="spotSingleUserPaid" class="spot-cost-paid-label">
            <span>Bereits bezahlt – ins Budget übernehmen</span>
            <span
              v-if="isEditSpotPaidByModified"
              class="modified-dot"
              title="Geändert"
              aria-label="Geändert"
            />
          </label>
        </div>
      </CollapsibleFieldset>

      <DiaryEntryPicker
        v-model="activeSpotForm.diary_ids"
        :dates="spotDiaryReferenceDates"
        id-prefix="spot-diary"
      />

      <FileAttachments
        v-if="editingSpot"
        domain="spots"
        :entity-id="editingSpot.id"
        v-model:uploading="isSpotUploadingAttachments"
      />

      <div class="guest-visibility-block">
        <ToggleSwitchCard
          id="spot-guest-visible"
          v-model="activeSpotForm.guest_visible"
          :icon="
            activeSpotForm.guest_visible ? ACTION_ICONS.guestVisible : ACTION_ICONS.guestHidden
          "
          :modified="isEditSpotGuestVisibleModified"
          label="Auch für Gäste sichtbar"
          :description="
            activeSpotForm.guest_visible
              ? 'Gäste im Lesemodus können diesen Spot sehen.'
              : 'Nur Reisegruppe – für Gäste ausgeblendet.'
          "
        />
        <Alert
          v-if="isAccommodation"
          variant="info"
          size="sm"
          :icon="ACTION_ICONS.lock"
          class="guest-privacy-alert"
        >
          Kosten, Kontaktdaten und Datei-Anhänge von Unterkünften bleiben für Gäste automatisch
          ausgeblendet.
        </Alert>
      </div>

      <DraftStatusBar
        :status="editingSpot !== null ? editSpotDraft.status.value : newSpotDraft.status.value"
        :restored="
          editingSpot !== null ? editSpotDraft.restored.value : newSpotDraft.restored.value
        "
        :mode="editingSpot !== null ? 'edit' : 'create'"
        :can-discard="true"
        @discard="editingSpot !== null ? discardEditSpotDraft() : discardNewSpotDraft()"
      />
      <div class="actions-row">
        <Button
          v-if="editingSpot !== null"
          type="button"
          variant="danger"
          secondary
          :icon="ACTION_ICONS.delete"
          :disabled="isSpotUploadingAttachments || isSpotUploadingCoverImage"
          @click="handleDeleteSpot"
        >
          Löschen
        </Button>
        <div class="spacer"></div>
        <Button type="button" variant="secondary" class="btn-cancel" @click="handleClose">
          Abbrechen
        </Button>
        <Button type="submit" :disabled="!canSaveSpot" :title="spotSaveTooltip">
          {{ editingSpot !== null ? 'Speichern' : 'Hinzufügen' }}
        </Button>
      </div>
    </form>
  </Modal>
</template>

<style scoped lang="scss">
.edit-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
  min-width: 0;
}

.edit-form .row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-lg);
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

.spot-location-section {
  position: relative;
  z-index: var(--z-card-elevated, 5);
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.spot-location-section:focus-within,
.spot-location-section:has(.open),
.spot-location-section:has(.location-dropdown) {
  z-index: var(--z-popover, 1100);
}

.spot-region-section {
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
}

.spot-region-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--space-sm) var(--space-lg);
}

.spot-region-info {
  display: flex;
  flex-direction: column;
  gap: var(--form-field-gap, 5px);
  min-width: 0;
}

.spot-region-header {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  min-width: 0;
}

.spot-region-label {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  font-size: var(--font-size-sm);
  font-weight: 600;
  color: var(--color-text);
  line-height: var(--line-height-snug);
}

.spot-region-label.is-modified {
  color: var(--color-success-dark, var(--color-success));
}

.spot-region-label-icon {
  font-size: var(--font-size-sm);
  line-height: var(--line-height-none);
}

.spot-region-control {
  flex-shrink: 0;
}

@include container-down('mobile') {
  .spot-region-row {
    grid-template-columns: minmax(0, 1fr);
    align-items: stretch;
  }

  .spot-region-control {
    width: 100%;
  }
}

.spot-region-hint {
  margin: 0;
  font-size: var(--font-size-xs);
  font-weight: normal;
  line-height: var(--line-height-snug);
  color: var(--color-text-muted);
}

:global(.spot-region-popover-item) {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
}

:global(.spot-region-popover-icon) {
  flex-shrink: 0;
  margin-top: 2px;
  color: var(--color-primary);
}

.spot-region-override-row {
  display: flex;
  justify-content: flex-start;
  margin: calc(-1 * var(--space-sm)) 0 0;
}

.spot-region-override-btn {
  @include touch-target($expand: true);
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  background: none;
  border: none;
  padding: var(--space-xs) var(--space-1-5);
  font-size: var(--font-size-xs);
  font-weight: 500;
  color: var(--color-text-muted);
  cursor: pointer;
  border-radius: var(--radius-pill);
  transition:
    color 0.15s ease,
    background-color 0.15s ease;
}

@include can-hover {
  .spot-region-override-btn:hover {
    color: var(--color-primary);
    background-color: var(--color-hover);
  }
}

.spot-region-warning-text {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin: 0;
  font-size: var(--font-size-xs);
  line-height: var(--line-height-snug);
  color: var(--color-warning-dark, #92400e);
}

.spot-region-override-btn:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
  outline-offset: var(--focus-ring-offset, 2px);
}

.spot-cost-hint {
  margin: 0;
  font-size: var(--font-size-xs);
  line-height: var(--line-height-snug);
  color: var(--color-text-muted);
}

.spot-cost-paid-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.spot-cost-paid-label {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  font-size: var(--font-size-sm);
  color: var(--color-text);
  cursor: pointer;
  user-select: none;
}

.schedule-controls {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
  max-width: 100%;
}

.schedule-actions-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
  min-width: 0;
  max-width: 100%;
}

.add-schedule-btn span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.add-schedule-popover {
  width: 220px;
  padding: var(--space-2) var(--space-3);
  z-index: calc(var(--z-popover, 1100) + 1);
}

.add-schedule-label {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  font-size: var(--font-size-xs);
  font-weight: 500;
  color: var(--color-text-muted);
}

.add-schedule-input {
  width: 100%;
}

.assign-chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-top: 0;
  min-width: 0;
  max-width: 100%;
}

.assign-chip {
  min-height: 32px;
  max-width: 100%;
  box-sizing: border-box;
  font-size: var(--font-size-sm);
  font-weight: 500;
  border: 1.5px solid;
  line-height: var(--line-height-tight);
}

.assign-chip--tour {
  background: var(--color-tour-tint);
  border-color: var(--color-tour-border);
  color: var(--color-tour);
}

.assign-chip--travel {
  background: var(--color-travel-tint);
  border-color: var(--color-travel-border);
  color: var(--color-travel);
}

.assign-chip--schedule {
  background: var(--color-calendar-appointment-tint);
  border-color: var(--color-calendar-appointment-border);
  color: var(--color-calendar-appointment);
}

.assign-chip--schedule.is-done {
  background: color-mix(in srgb, var(--color-success) 18%, transparent);
  border-color: color-mix(in srgb, var(--color-success) 45%, transparent);
  color: var(--color-success);
}

.assign-chip-tour-done-icon {
  color: var(--color-success);
  flex-shrink: 0;
}

.assign-chip-done-toggle {
  @include touch-target;
  background: none;
  border: none;
  padding: var(--space-2xs);
  color: inherit;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-full);
  line-height: var(--line-height-none);
  opacity: 0.85;
  transition:
    transform 0.15s ease,
    opacity 0.15s ease;
}

@include can-hover {
  .assign-chip-done-toggle:hover {
    opacity: 1;
    transform: scale(1.15);
  }
}

.assign-chip-action {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1-5);
  background: none;
  border: none;
  padding: 0;
  color: inherit;
  font: inherit;
  font-weight: inherit;
  min-width: 0;
  max-width: 100%;
  flex: 1 1 auto;
}

button.assign-chip-action {
  cursor: pointer;
}

@include can-hover {
  button.assign-chip-action:hover {
    text-decoration: underline;
  }
}

.assign-chip-label {
  display: inline-block;
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.assign-chip-done-toggle:focus-visible,
button.assign-chip-action:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-primary));
  outline-offset: var(--focus-ring-offset, 2px);
  box-shadow: var(--focus-ring-halo);
}

.hint.error {
  color: var(--color-danger);
  font-size: var(--font-size-xs);
  display: flex;
  align-items: center;
  gap: var(--space-1-5);
  margin: 0;
}

.modified-dot {
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: var(--radius-pill);
  background-color: var(--color-success);
}

.guest-visibility-block {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

@media (prefers-reduced-motion: reduce) {
  .assign-chip-done-toggle {
    transition: none;
  }
}
</style>
