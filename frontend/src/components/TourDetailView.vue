<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue';
import type { Excursion, Spot, TravelItem } from '../api/types';
import { useDiaryStore } from '../stores/diary';
import { useTripStore } from '../stores/trip';
import { useExcursionsStore } from '../stores/excursions';
import { isGuestVisible } from '../utils/guestVisibility';
import { useDrawersStore } from '../stores/drawers';
import { useCalendarSettingsStore } from '../stores/calendarSettings';
import { useExcursionStations } from '../composables/useExcursionStations';
import { useExcursionWeather } from '../composables/useExcursionWeather';
import EditButton from './EditButton.vue';
import Comments, { type CommentItem } from './Comments.vue';
import RichTextDisplay from './RichTextDisplay.vue';
import GuestVisibilityBadge from './GuestVisibilityBadge.vue';
import PendingSyncBadge from './PendingSyncBadge.vue';
import SocialRow from './SocialRow.vue';
import Accordion from './primitives/Accordion.vue';
import FileAttachments from './FileAttachments.vue';
import EntityRemindersControl from './EntityRemindersControl.vue';
import TourRoleBadge from './TourRoleBadge.vue';
import ToggleSwitch from './primitives/ToggleSwitch.vue';
import ExcursionMapLinks from './ExcursionMapLinks.vue';
import LinkedDiaryPills from './LinkedDiaryPills.vue';
import Button from './primitives/Button.vue';
import WeatherIcon from './WeatherIcon.vue';
import WeatherDayDetailDialog, { type WeatherLocationOption } from './WeatherDayDetailDialog.vue';
import AppIcon from './AppIcon.vue';
import { ACTION_ICONS } from '../utils/actionIcons';
import { FORM_FIELD_ICONS } from '../utils/formFieldIcons';
import { formatEuroAmount, summarizeTourCosts } from '../utils/tourCosts';
import { summarizeTourLegsByTransport } from '../utils/travelDuration';
import { travelTypeIconDef } from '../utils/travelTypeIcon';
import { weatherCodeMeta } from '../utils/weather';
import {
  formatDate as formatDateShared,
  formatWeekdayDate,
  isFutureDate,
} from '../utils/dateFormat';
import IconButton from './primitives/IconButton.vue';

const props = withDefaults(
  defineProps<{
    excursion: Excursion;
    creatorLabel: string | null;
    likeCount: number;
    liked: boolean;
    comments: CommentItem[];
    stations: Spot[];
    travelItems: TravelItem[];
    headingTag?: 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
    readOnly?: boolean;
    canManageGuestVisibility?: boolean;
    highlightedFields?: string[];
  }>(),
  {
    headingTag: 'h2',
    readOnly: false,
    canManageGuestVisibility: false,
    highlightedFields: () => [],
  }
);

const emit = defineEmits<{
  (e: 'edit', excursion: Excursion): void;
  (e: 'toggle-like'): void;
  (e: 'submit-comment', content: string): void;
  (e: 'remove-comment', id: number): void;
  (e: 'update-comment', id: number, content: string): void;
  (e: 'toggle-comment-like', id: number): void;
  (e: 'show-on-map'): void;
  (e: 'update-note', note: string): void;
  (e: 'toggle-guest-visibility', excursion: Excursion): void;
}>();

const diaryStore = useDiaryStore();
const tripStore = useTripStore();
const excursionsStore = useExcursionsStore();
const drawers = useDrawersStore();
const calendarSettings = useCalendarSettingsStore();
const doneToggleId = useId();
const showComments = ref(false);
const showCostBreakdown = ref(false);

const FUTURE_DONE_DISABLED_TITLE =
  'Termine in der Zukunft können nicht als gemacht markiert werden';

const pendingDone = ref<boolean | null>(null);
const isDone = computed(() => pendingDone.value ?? Boolean(props.excursion.done));
const isDoneFutureDisabled = computed(() => isFutureDate(props.excursion.date) && !isDone.value);
const doneToggleTitle = computed(() => {
  if (isDoneFutureDisabled.value) {
    return FUTURE_DONE_DISABLED_TITLE;
  }

  return isDone.value ? 'Als nicht gemacht markieren' : 'Als gemacht markieren';
});
let doneQueueTail = Promise.resolve();
let doneRequestSeq = 0;

/** Serialisiert schnelle Toggle-Klicks, damit ältere API-Antworten keinen neueren Status überschreiben. */
function onToggleDone(nextDone: boolean) {
  if (nextDone && isFutureDate(props.excursion.date)) {
    return;
  }

  const excursionId = props.excursion.id;
  const requestSeq = ++doneRequestSeq;
  pendingDone.value = nextDone;
  doneQueueTail = doneQueueTail
    .then(async () => {
      await excursionsStore.setDone(excursionId, nextDone);
    })
    .catch(() => {
      // Fehlerbehandlung erfolgt im Store/API-Layer; State fällt im finally auf props.excursion.done zurück.
    })
    .finally(() => {
      if (requestSeq === doneRequestSeq) {
        pendingDone.value = null;
      }
    });
}

const linkedDiaryEntries = computed(() =>
  diaryStore.entries.filter(
    (entry) =>
      !entry.is_draft &&
      (entry.excursion_ids ?? []).includes(props.excursion.id) &&
      (!tripStore.guestPreview || isGuestVisible(entry.guest_visible))
  )
);

const {
  resolvedStations,
  hasMappedStations,
  effectiveDepartureTime,
  effectiveArrivalTime,
  travelDuration,
  linkedTracks,
} = useExcursionStations({
  excursion: () => props.excursion,
  stations: () => props.stations,
  travelItems: () => props.travelItems,
});

const {
  stationWeathers,
  primaryStationKey,
  weatherSummary,
  primaryWeatherDay,
  primaryWeatherDays,
  primaryWeatherLocation,
} = useExcursionWeather({
  excursion: () => props.excursion,
  resolvedStations: () => resolvedStations.value,
});

const weatherLocations = computed<WeatherLocationOption[]>(() =>
  stationWeathers.value.map((station) => ({
    key: station.key,
    label: station.label,
    lat: station.lat,
    lng: station.lng,
    days: station.days,
    day: station.day,
    isHome: station.isHome,
  }))
);

const isWeatherDialogOpen = ref(false);
const selectedWeatherDate = ref('');

function openWeatherDialog() {
  selectedWeatherDate.value = props.excursion.date || '';
  isWeatherDialogOpen.value = true;
}

const timeLabel = computed(() => {
  if (effectiveDepartureTime.value) {
    return effectiveArrivalTime.value
      ? `${effectiveDepartureTime.value}\u2013${effectiveArrivalTime.value}\u00A0Uhr`
      : `${effectiveDepartureTime.value}\u00A0Uhr`;
  }

  if (effectiveArrivalTime.value) {
    return `Ankunft ${effectiveArrivalTime.value}\u00A0Uhr`;
  }

  return null;
});

const plannedDateLabel = computed(() => {
  if (!props.excursion.date) {
    return '';
  }

  const formatted = formatWeekdayDate(props.excursion.date);

  return calendarSettings.dateFormat === 'de' && !formatted.endsWith('.')
    ? `${formatted}.`
    : formatted;
});

function openPlannedDateInCalendar() {
  if (!props.excursion.date) {
    return;
  }

  drawers.openCalendar(props.excursion.date);
}

const hasTimeOrDuration = computed(() => Boolean(timeLabel.value || travelDuration.value));

const hasScheduleRow = computed(() =>
  Boolean(props.excursion.date || weatherSummary.value || hasTimeOrDuration.value)
);

const weatherLabel = computed(() =>
  weatherSummary.value ? weatherCodeMeta(weatherSummary.value.weatherCode).label : ''
);

const weatherButtonTitle = computed(() => {
  if (!weatherSummary.value) {
    return '';
  }

  return primaryWeatherLocation.value?.label
    ? `${weatherLabel.value} (${weatherSummary.value.tempLabel}) – ${primaryWeatherLocation.value.label} – Tagesverlauf anzeigen`
    : `${weatherLabel.value} (${weatherSummary.value.tempLabel}) – Tagesverlauf anzeigen`;
});

const weatherButtonAriaLabel = computed(() => {
  if (!weatherSummary.value) {
    return '';
  }

  return primaryWeatherLocation.value?.label
    ? `Wetter für ${primaryWeatherLocation.value.label}: ${weatherLabel.value}, ${weatherSummary.value.tempLabel} – Tagesverlauf anzeigen`
    : `Wetter: ${weatherLabel.value}, ${weatherSummary.value.tempLabel} – Tagesverlauf anzeigen`;
});

const transportSummary = computed(() => summarizeTourLegsByTransport(props.excursion.legs));
const costSummary = computed(() => summarizeTourCosts(props.excursion, props.stations));

function isFieldHighlighted(field: string): boolean {
  return props.highlightedFields.includes(field);
}

watch(
  () => props.highlightedFields,
  (fields) => {
    if (!fields.length) {
      return;
    }

    if (fields.includes('costs') && !props.readOnly && costSummary.value.hasCosts) {
      showCostBreakdown.value = true;
    }

    if (fields.includes('comments')) {
      showComments.value = true;
    }
  },
  { immediate: true }
);
const costBreakdownId = computed(() => `tour-cost-breakdown-${props.excursion.id}`);
const costToggleAriaLabel = computed(
  () =>
    `Gesamtkosten: ${formatEuroAmount(costSummary.value.totalAmount)} – Aufschlüsselung ${showCostBreakdown.value ? 'ausblenden' : 'anzeigen'}`
);
</script>

<template>
  <article
    class="tour-detail-view"
    :class="{
      'has-role': !!excursion.role,
      'is-travel': !!excursion.role,
    }"
  >
    <header class="tour-detail-header">
      <div class="tour-detail-heading-group">
        <div class="tour-detail-header-top">
          <div class="tour-detail-title-group">
            <component
              :is="headingTag"
              class="tour-detail-title"
              :class="{
                'detail-field-highlight detail-field-highlight--inline':
                  isFieldHighlighted('title'),
              }"
              :title="excursion.title"
            >
              {{ excursion.title }}
            </component>
            <TourRoleBadge
              :role="excursion.role"
              translucent
              :class="{
                'detail-field-highlight detail-field-highlight--inline': isFieldHighlighted('role'),
              }"
            />
            <GuestVisibilityBadge
              v-if="canManageGuestVisibility && excursion.guest_visible"
              :class="{
                'detail-field-highlight detail-field-highlight--inline':
                  isFieldHighlighted('guest_visible'),
              }"
            />
            <PendingSyncBadge v-if="excursion._pending" />
          </div>

          <div v-if="!readOnly" class="tour-detail-header-actions">
            <IconButton
              v-if="canManageGuestVisibility"
              size="md"
              shape="squircle"
              variant="ghost"
              :icon="excursion.guest_visible ? ACTION_ICONS.guestVisible : ACTION_ICONS.guestHidden"
              :title="
                excursion.guest_visible
                  ? 'Für Gäste sichtbar – klicken zum Ausblenden'
                  : 'Nur Reisegruppe – klicken um für Gäste freizugeben'
              "
              :aria-label="
                excursion.guest_visible
                  ? `${excursion.title}: für Gäste ausblenden`
                  : `${excursion.title}: für Gäste sichtbar machen`
              "
              :aria-pressed="Boolean(excursion.guest_visible)"
              class="guest-visibility-toggle-btn"
              :class="{
                'is-guest-visible': Boolean(excursion.guest_visible),
                'detail-field-highlight detail-field-highlight--inline':
                  isFieldHighlighted('guest_visible'),
              }"
              @click="emit('toggle-guest-visibility', excursion)"
            />
            <EditButton
              size="md"
              shape="squircle"
              variant="ghost"
              class="tour-edit-btn"
              @click="emit('edit', excursion)"
            />
          </div>
        </div>

        <div v-if="creatorLabel" class="tour-detail-author-row">
          <span class="tour-detail-author">Von {{ creatorLabel }}</span>
        </div>

        <div v-if="hasScheduleRow" class="tour-detail-meta-row">
          <div v-if="plannedDateLabel || weatherSummary" class="tour-detail-date-weather">
            <Button
              v-if="plannedDateLabel && !readOnly"
              variant="ghost"
              size="sm"
              class="tour-detail-date-btn"
              :class="{
                'detail-field-highlight detail-field-highlight--inline': isFieldHighlighted('date'),
              }"
              title="Diesen Tag im Kalender öffnen"
              :aria-label="`${formatDateShared(excursion.date!)} im Kalender öffnen`"
              @click="openPlannedDateInCalendar"
            >
              <AppIcon
                :icon="FORM_FIELD_ICONS.date"
                :size="15"
                group="formFields"
                aria-hidden="true"
              />
              <span>{{ plannedDateLabel }}</span>
            </Button>
            <span
              v-else-if="plannedDateLabel"
              class="tour-detail-date-btn"
              :class="{
                'detail-field-highlight detail-field-highlight--inline': isFieldHighlighted('date'),
              }"
            >
              <AppIcon
                :icon="FORM_FIELD_ICONS.date"
                :size="15"
                group="formFields"
                aria-hidden="true"
              />
              <span>{{ plannedDateLabel }}</span>
            </span>

            <span
              v-if="plannedDateLabel && weatherSummary"
              class="tour-detail-meta-sep"
              aria-hidden="true"
            >
              ·
            </span>

            <Button
              v-if="weatherSummary"
              variant="ghost"
              size="sm"
              class="tour-detail-weather-btn"
              :title="weatherButtonTitle"
              :aria-label="weatherButtonAriaLabel"
              @click="openWeatherDialog"
            >
              <WeatherIcon :code="weatherSummary.weatherCode" :size="18" aria-hidden="true" />
              <span>{{ weatherSummary.tempLabel }}</span>
            </Button>
          </div>

          <div
            v-if="hasTimeOrDuration"
            class="tour-detail-meta"
            :class="{
              'detail-field-highlight detail-field-highlight--inline': isFieldHighlighted('time'),
            }"
          >
            <span v-if="timeLabel" class="tour-detail-time">
              <AppIcon
                :icon="FORM_FIELD_ICONS.time"
                :size="15"
                group="formFields"
                aria-hidden="true"
              />
              <span class="tour-detail-meta-text">{{ timeLabel }}</span>
            </span>
            <span
              v-if="timeLabel && travelDuration"
              class="tour-detail-meta-sep"
              aria-hidden="true"
            >
              ·
            </span>
            <span v-if="travelDuration" class="tour-detail-duration">
              <AppIcon
                v-if="!timeLabel"
                :icon="FORM_FIELD_ICONS.time"
                :size="15"
                group="formFields"
                aria-hidden="true"
              />
              <span class="tour-detail-meta-text">{{ travelDuration }}</span>
            </span>
          </div>

          <EntityRemindersControl
            v-if="excursion.date && excursion.id > 0 && excursion.trip_id > 0"
            size="sm"
            :trip-id="excursion.trip_id"
            domain="ideas"
            :entity-id="excursion.id"
            :has-time="
              !!(excursion.departure_time || excursion.legs?.some((leg) => !!leg.departure_time))
            "
            :has-date="!!excursion.date"
          />
        </div>

        <div
          v-if="transportSummary.length > 0 || (!readOnly && costSummary.hasCosts)"
          class="tour-detail-summary-row"
        >
          <div
            v-if="transportSummary.length > 0"
            class="tour-detail-transport-summary"
            :class="{
              'detail-field-highlight detail-field-highlight--inline':
                isFieldHighlighted('transport') || isFieldHighlighted('distance'),
            }"
            aria-label="Übersicht Verkehrsmittel"
          >
            <span
              v-for="item in transportSummary"
              :key="item.type"
              class="tour-detail-transport-item"
              :title="item.tooltip"
              :aria-label="item.ariaLabel"
            >
              <AppIcon
                :icon="travelTypeIconDef(item.type)"
                :size="16"
                group="actions"
                force-style="icons"
                aria-hidden="true"
              />
              <span class="tour-detail-transport-text">{{ item.formattedPrimary }}</span>
            </span>
          </div>

          <button
            v-if="!readOnly && costSummary.hasCosts"
            type="button"
            class="tour-detail-cost-toggle"
            :class="{
              'is-open': showCostBreakdown,
              'detail-field-highlight': isFieldHighlighted('costs'),
            }"
            :aria-expanded="showCostBreakdown"
            :aria-controls="costBreakdownId"
            :title="costToggleAriaLabel"
            :aria-label="costToggleAriaLabel"
            @click="showCostBreakdown = !showCostBreakdown"
          >
            <AppIcon
              :icon="FORM_FIELD_ICONS.amount"
              :size="16"
              group="formFields"
              aria-hidden="true"
            />
            <span class="tour-detail-cost-amount">{{
              formatEuroAmount(costSummary.totalAmount)
            }}</span>
            <AppIcon
              :icon="ACTION_ICONS.chevronDown"
              :size="14"
              group="actions"
              class="tour-detail-cost-caret"
              :class="{ 'is-open': showCostBreakdown }"
              aria-hidden="true"
            />
          </button>
        </div>

        <Accordion
          v-if="!readOnly && costSummary.hasCosts"
          :id="costBreakdownId"
          class="tour-detail-cost-accordion"
          :expanded="showCostBreakdown"
        >
          <div
            class="tour-detail-cost-breakdown"
            :class="{
              'detail-field-highlight detail-field-highlight--inset': isFieldHighlighted('costs'),
            }"
          >
            <div v-if="costSummary.legItems.length > 0" class="tour-cost-section">
              <div class="tour-cost-section-header">
                <span class="tour-cost-section-title">Wege</span>
                <span v-if="costSummary.spotItems.length > 0" class="tour-cost-section-subtotal">
                  {{ formatEuroAmount(costSummary.legsTotal) }}
                </span>
              </div>
              <ul class="tour-cost-list">
                <li v-for="item in costSummary.legItems" :key="item.key" class="tour-cost-row">
                  <span class="tour-cost-item-main">
                    <span class="tour-cost-item-label">{{ item.label }}</span>
                    <span v-if="item.sublabel" class="tour-cost-item-sublabel">
                      {{ item.sublabel }}
                    </span>
                  </span>
                  <span class="tour-cost-item-right">
                    <span
                      v-if="item.inBudget"
                      class="tour-cost-budget-pill"
                      title="Im Budget berücksichtigt"
                    >
                      <AppIcon
                        :icon="ACTION_ICONS.check"
                        :size="12"
                        group="actions"
                        aria-hidden="true"
                      />
                      <span>Im Budget</span>
                    </span>
                    <span class="tour-cost-item-amount">{{ formatEuroAmount(item.amount) }}</span>
                  </span>
                </li>
              </ul>
            </div>

            <div v-if="costSummary.spotItems.length > 0" class="tour-cost-section">
              <div class="tour-cost-section-header">
                <span class="tour-cost-section-title">Spots</span>
                <span v-if="costSummary.legItems.length > 0" class="tour-cost-section-subtotal">
                  {{ formatEuroAmount(costSummary.spotsTotal) }}
                </span>
              </div>
              <ul class="tour-cost-list">
                <li v-for="item in costSummary.spotItems" :key="item.key" class="tour-cost-row">
                  <span class="tour-cost-item-main">
                    <span class="tour-cost-item-label">{{ item.label }}</span>
                    <span v-if="item.sublabel" class="tour-cost-item-sublabel">
                      {{ item.sublabel }}
                    </span>
                  </span>
                  <span class="tour-cost-item-right">
                    <span
                      v-if="item.inBudget"
                      class="tour-cost-budget-pill"
                      title="Im Budget berücksichtigt"
                    >
                      <AppIcon
                        :icon="ACTION_ICONS.check"
                        :size="12"
                        group="actions"
                        aria-hidden="true"
                      />
                      <span>Im Budget</span>
                    </span>
                    <span class="tour-cost-item-amount">{{ formatEuroAmount(item.amount) }}</span>
                  </span>
                </li>
              </ul>
            </div>

            <p
              v-if="costSummary.excludedAccommodationCount > 0"
              class="tour-cost-accommodation-note"
            >
              <AppIcon :icon="ACTION_ICONS.info" :size="13" group="actions" aria-hidden="true" />
              <span>
                <template v-if="costSummary.excludedAccommodationCount === 1">
                  Unterkunftskosten ({{ costSummary.excludedAccommodations[0].title }}) sind nicht
                  in der Tour-Summe enthalten.
                </template>
                <template v-else>
                  Unterkunftskosten ({{ costSummary.excludedAccommodationCount }} Unterkünfte) sind
                  nicht in der Tour-Summe enthalten.
                </template>
              </span>
            </p>
          </div>
        </Accordion>
      </div>

      <div class="tour-detail-header-controls">
        <div
          v-if="!readOnly"
          class="tour-detail-status"
          :class="{
            'detail-field-highlight detail-field-highlight--inline': isFieldHighlighted('done'),
          }"
        >
          <ToggleSwitch
            :id="doneToggleId"
            size="sm"
            :model-value="isDone"
            :disabled="isDoneFutureDisabled"
            :aria-label="doneToggleTitle"
            :title="doneToggleTitle"
            @update:model-value="onToggleDone"
          />
          <!-- eslint-disable-next-line vuejs-accessibility/label-has-for -->
          <label
            :for="doneToggleId"
            class="tour-detail-done-label"
            :class="{ 'is-disabled': isDoneFutureDisabled }"
            :title="doneToggleTitle"
            >Gemacht</label
          >
        </div>

        <SocialRow
          :readonly="false"
          :like-count="likeCount"
          :liked="liked"
          :comment-count="comments.length"
          :comments-open="showComments"
          @toggle-like="emit('toggle-like')"
          @toggle-comments="showComments = !showComments"
        />
      </div>
    </header>

    <Accordion
      class="tour-detail-comments-accordion"
      :class="{ 'detail-field-highlight': isFieldHighlighted('comments') }"
      :expanded="showComments"
    >
      <Comments
        :comments="comments"
        @submit="(content) => emit('submit-comment', content)"
        @remove="(id) => emit('remove-comment', id)"
        @update="(id, content) => emit('update-comment', id, content)"
        @toggle-like="(id) => emit('toggle-comment-like', id)"
      />
    </Accordion>

    <div
      v-if="excursion.note"
      class="tour-detail-note-wrap"
      :class="{ 'detail-field-highlight': isFieldHighlighted('note') }"
    >
      <RichTextDisplay
        class="tour-detail-note"
        :content="excursion.note"
        :format="excursion.note_format"
        :interactive="!readOnly"
        @update:content="(html) => !readOnly && emit('update-note', html)"
      />
    </div>

    <FileAttachments
      v-if="!readOnly"
      class="tour-detail-attachments"
      :class="{ 'detail-field-highlight': isFieldHighlighted('attachments') }"
      domain="ideas"
      :entity-id="excursion.id"
      :editable="false"
    />

    <div
      v-if="hasMappedStations || linkedTracks.length || linkedDiaryEntries.length"
      class="tour-detail-links-row"
    >
      <ExcursionMapLinks
        :has-mapped-stations="hasMappedStations"
        :linked-tracks="linkedTracks"
        @show-on-map="emit('show-on-map')"
      />

      <LinkedDiaryPills
        v-if="linkedTracks.length || linkedDiaryEntries.length"
        :class="{
          'detail-field-highlight detail-field-highlight--inline': isFieldHighlighted('diary'),
        }"
        :tracks="linkedTracks"
        :entries="linkedDiaryEntries"
      />
    </div>

    <div
      class="tour-detail-stations"
      :class="{
        'detail-field-highlight':
          isFieldHighlighted('stations') ||
          isFieldHighlighted('travel_details') ||
          (isFieldHighlighted('distance') && transportSummary.length === 0),
      }"
    >
      <slot name="stations" />
    </div>

    <WeatherDayDetailDialog
      v-model="isWeatherDialogOpen"
      :date="selectedWeatherDate || excursion.date || undefined"
      :day="primaryWeatherDay"
      :days="primaryWeatherDays"
      :lat="primaryWeatherLocation?.lat ?? null"
      :lng="primaryWeatherLocation?.lng ?? null"
      :location-label="primaryWeatherLocation?.label || excursion.title"
      :locations="weatherLocations"
      :initial-location-key="primaryStationKey"
      @navigate-day="(d) => (selectedWeatherDate = d.date)"
    />
  </article>
</template>

<style scoped lang="scss">
.tour-detail-view {
  --tour-theme-color: var(--color-tour);
  --tour-theme-dark: var(--color-tour-dark);
  --tour-theme-tint: var(--color-tour-tint);
  --tour-theme-border: var(--color-tour-border);

  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
  padding: var(--space-lg) 0 0;
  min-width: 0;
}

.tour-detail-view.is-travel,
.tour-detail-view.has-role {
  --tour-theme-color: var(--color-travel);
  --tour-theme-dark: var(--color-travel-dark);
  --tour-theme-tint: var(--color-travel-tint);
  --tour-theme-border: var(--color-travel-border);
}

.tour-detail-header {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
  padding-bottom: var(--space-lg);
  @include divider-engraved('bottom');
}

.tour-detail-heading-group {
  --tour-meta-row-height: 1.25rem;

  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  min-width: 0;
}

.tour-detail-header-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-sm);
  min-width: 0;
}

.tour-detail-title-group {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1) var(--space-2);
  padding-top: var(--space-1);
}

.tour-detail-title-group :deep(.category-badge) {
  max-width: 100%;
}

.tour-detail-title {
  margin: 0;
  min-width: 0;
  max-width: 100%;
  font-size: var(--font-size-lg);
  font-weight: 700;
  line-height: var(--line-height-snug);
  color: var(--color-text);
  overflow-wrap: break-word;
}

.tour-detail-header-actions {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  flex-shrink: 0;
}

.tour-edit-btn {
  flex-shrink: 0;
}

.tour-detail-author-row {
  display: flex;
  align-items: safe center;
  min-width: 0;
  min-height: var(--tour-meta-row-height);
  font-size: var(--font-size-sm);
  line-height: var(--tour-meta-row-height);
  color: var(--color-text-muted);
}

.tour-detail-meta-row {
  display: flex;
  align-items: safe center;
  flex-wrap: wrap;
  gap: var(--space-sm) var(--space-md);
  min-width: 0;
}

.tour-detail-meta {
  display: flex;
  align-items: safe center;
  flex-wrap: wrap;
  gap: var(--space-sm) var(--space-1-5);
  min-width: 0;
  min-height: var(--tour-meta-row-height);
  font-size: var(--font-size-sm);
  line-height: var(--tour-meta-row-height);
  color: var(--color-text-muted);
}

.tour-detail-author {
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
}

.tour-detail-meta-sep {
  color: var(--color-text-muted);
  opacity: 0.6;
  flex-shrink: 0;
}

.tour-detail-date-weather {
  display: inline-flex;
  align-items: safe center;
  gap: var(--space-2xs);
  flex-shrink: 0;
  min-height: var(--tour-meta-row-height);
  margin-inline-start: calc(-1 * var(--space-1-5));
}

.tour-detail-date-weather :deep(.tour-detail-date-btn),
.tour-detail-date-weather :deep(.tour-detail-weather-btn) {
  min-height: 0;
  border: 0;
  line-height: var(--tour-meta-row-height);
  padding: var(--space-xs) var(--space-1-5);
  margin-block: calc(-1 * var(--space-xs));
}

.tour-detail-date-weather :deep(.tour-detail-date-btn) {
  color: var(--color-text-muted);
  font-weight: 500;
}

.tour-detail-date-weather :deep(.tour-detail-date-btn:hover) {
  color: var(--color-text);
}

.tour-detail-time,
.tour-detail-duration {
  display: inline-flex;
  align-items: safe center;
  gap: var(--space-xs);
  white-space: nowrap;
  flex-shrink: 0;
}

.tour-detail-meta-text {
  text-box: trim-both cap alphabetic;
}

.tour-detail-summary-row {
  display: flex;
  align-items: safe center;
  flex-wrap: wrap;
  gap: var(--space-sm) var(--space-md);
  min-width: 0;
}

.tour-detail-transport-summary {
  display: flex;
  align-items: safe center;
  flex-wrap: wrap;
  gap: var(--space-sm) var(--space-md);
  min-width: 0;
  min-height: var(--tour-meta-row-height);
  font-size: var(--font-size-sm);
  line-height: var(--tour-meta-row-height);
  color: var(--color-text-muted);
}

.tour-detail-transport-item {
  display: inline-flex;
  align-items: safe center;
  gap: var(--space-xs);
  white-space: nowrap;
  flex-shrink: 0;
}

.tour-detail-transport-text {
  font-weight: 500;
  text-box: trim-both cap alphabetic;
}

.tour-detail-cost-toggle {
  @include touch-target($expand: true);
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
  min-height: var(--tour-meta-row-height);
  padding: 2px var(--space-2);
  border: 1px solid transparent;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--color-text-muted);
  font-family: inherit;
  font-size: var(--font-size-sm);
  font-weight: 600;
  line-height: var(--tour-meta-row-height);
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;
  transition:
    color 0.15s ease,
    background-color 0.15s ease,
    border-color 0.15s ease;
}

@include can-hover {
  .tour-detail-cost-toggle:hover {
    color: var(--tour-theme-dark, var(--color-primary));
    background-color: var(--color-hover);
  }
}

.tour-detail-cost-toggle.is-open {
  color: var(--tour-theme-dark, var(--color-primary));
  background-color: var(--tour-theme-tint, var(--color-surface-sunken));
  border-color: var(--tour-theme-border, var(--color-border));
}

.tour-detail-cost-toggle:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
  outline-offset: var(--focus-ring-offset, 2px);
}

.tour-detail-cost-amount {
  font-variant-numeric: tabular-nums;
  text-box: trim-both cap alphabetic;
}

.tour-detail-cost-caret {
  transition: transform 0.22s cubic-bezier(0.34, 1.4, 0.64, 1);
}

.tour-detail-cost-caret.is-open {
  transform: rotate(180deg);
}

.tour-detail-cost-accordion {
  margin-top: 0;
}

.tour-detail-cost-accordion.is-expanded {
  margin-top: var(--space-1);
}

.tour-detail-cost-breakdown {
  @include surface-sunken-box;
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  padding: var(--space-sm) var(--space-md);
}

.tour-cost-section {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.tour-cost-section-header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-sm);
  font-size: var(--font-size-xs);
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  color: var(--color-text-muted);
}

.tour-cost-section-subtotal {
  font-variant-numeric: tabular-nums;
  font-weight: 600;
}

.tour-cost-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.tour-cost-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-sm);
  font-size: var(--font-size-xs);
  line-height: var(--line-height-snug);
  color: var(--color-text);
  min-width: 0;
}

.tour-cost-item-main {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: var(--space-1);
  min-width: 0;
  flex: 1;
}

.tour-cost-item-label {
  font-weight: 500;
  overflow-wrap: anywhere;
}

.tour-cost-item-sublabel {
  color: var(--color-text-muted);
}

.tour-cost-item-right {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  flex-shrink: 0;
}

.tour-cost-budget-pill {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 1px var(--space-1-5);
  border-radius: var(--radius-pill);
  background: var(--color-surface);
  color: var(--color-text-muted);
  font-size: 0.7rem;
  font-weight: 500;
  white-space: nowrap;
}

.tour-cost-item-amount {
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  white-space: nowrap;
}

.tour-cost-accommodation-note {
  display: flex;
  align-items: flex-start;
  gap: var(--space-1-5);
  margin: 0;
  padding-top: var(--space-1);
  border-top: 1px solid var(--color-border-divider);
  font-size: var(--font-size-xs);
  line-height: var(--line-height-snug);
  color: var(--color-text-muted);
}

.tour-cost-accommodation-note :deep(svg) {
  flex-shrink: 0;
  margin-top: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .tour-detail-cost-toggle,
  .tour-detail-cost-caret {
    transition: none;
  }
}

.tour-detail-header-controls {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-sm);
}

.tour-detail-header-controls > :deep(.social-row) {
  margin-left: auto;
}

.tour-detail-status {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-sm);
  min-width: 0;
}

.tour-detail-done-label {
  font-size: var(--font-size-sm);
  font-weight: 500;
  color: var(--color-text);
  cursor: pointer;
  user-select: none;
}

.tour-detail-done-label.is-disabled {
  color: var(--color-text-muted);
  cursor: not-allowed;
}

.tour-detail-comments-accordion {
  margin-top: calc(-1 * var(--space-lg));
}

.tour-detail-comments-accordion.is-expanded {
  margin-top: 0;
}

.tour-detail-comments-accordion :deep(.comments) {
  margin-top: 0;
  padding-top: 0;
  padding-bottom: var(--space-lg);
  border-top: none;
  box-shadow: none;
  @include divider-engraved('bottom');
}

.tour-detail-note-wrap {
  min-width: 0;
}

.tour-detail-note {
  overflow-wrap: anywhere;
  font-size: var(--font-size-sm);
  line-height: var(--line-height-normal);
  color: var(--color-text);
}

.tour-detail-links-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-sm);
  min-width: 0;
}

.tour-detail-stations {
  min-width: 0;
}
</style>
