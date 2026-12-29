<script setup lang="ts">
import { ref, watch, computed, useId } from 'vue';
import type { TripFormData } from '../stores/trip';
import { buildGoogleMapsLink, buildOsmLink, parseLatLngFromMapsLink } from '../utils/googleMaps';
import LocationPicker, { type PlaceSearchResult } from './LocationPicker.vue';
import CoverImagePicker from './CoverImagePicker.vue';
import TabBar, { type TabBarItem } from './TabBar.vue';
import AppIcon from './AppIcon.vue';
import Button from './primitives/Button.vue';
import Card from './primitives/Card.vue';

import CheckboxCard from './primitives/CheckboxCard.vue';
import ToggleSwitchCard from './primitives/ToggleSwitchCard.vue';
import Input from './primitives/Input.vue';
import Select from './primitives/Select.vue';
import { IconCloud } from '@tabler/icons-vue';
import type { IconDef } from '../utils/icon';
import { ACTION_ICONS } from '../utils/actionIcons';
import { FORM_FIELD_ICONS } from '../utils/formFieldIcons';
import { SECTION_ICON_DEFS } from '../utils/sectionIcons';
import { WEATHER_MODEL_OPTIONS } from '../stores/weatherProvider';
import TripCategorySettings from './TripCategorySettings.vue';
import TripPermissionsSettings from './TripPermissionsSettings.vue';

export type TripFormTab = 'general' | 'settings' | 'categories' | 'permissions';

const WEATHER_ICON: IconDef = { id: 'cloud', emoji: '🌤️', outline: IconCloud };

// locationError: vom Aufrufer (TripSwitcher.vue) gesetzt, wenn nach dem Speichern auffällt, dass
// auch die serverseitige Maps-Link-Auflösung fehlgeschlagen ist (z. B. Google-Bot-Blocking eines
// Kurzlinks) – öffnet dann automatisch den manuellen Karten-Picker als Fallback.
const props = defineProps<{
  initial?: TripFormData;
  submitLabel?: string;
  locationError?: boolean;
  initialTab?: TripFormTab;
  initialCategoryType?: 'expense' | 'spot';
  tripId?: number;
}>();
const emit = defineEmits<{
  (e: 'submit', data: TripFormData): void;
  (e: 'delete'): void;
  (e: 'cancel'): void;
  (e: 'navigate'): void;
  (e: 'update:dirty', dirty: boolean): void;
}>();

const TABS: TabBarItem[] = [
  { key: 'general', label: 'Allgemein', icon: ACTION_ICONS.edit },
  { key: 'settings', label: 'Einstellungen', icon: ACTION_ICONS.filterSettings },
  { key: 'categories', label: 'Kategorien', icon: FORM_FIELD_ICONS.category },
  { key: 'permissions', label: 'Teilen & Mitglieder', icon: ACTION_ICONS.shared },
];

const activeTab = ref<TripFormTab>(props.initialTab ?? 'general');
const showTabs = computed(() => Boolean(props.initial));
const canDelete = computed(() => Boolean(props.initial));

function blankForm(): TripFormData {
  return {
    name: '',
    destination: '',
    start_date: '',
    end_date: '',
    maps_link: '',
    image_url: '',
    packing_category_required: true,
    weather_model: 'ecmwf_ifs025',
    default_guest_visible: false,
    create_default_entries: true,
  };
}

const form = ref<TripFormData>(props.initial ? { ...props.initial } : blankForm());
const manualPin = ref<{ lat: number; lng: number } | null>(
  props.initial?.lat != null && props.initial?.lng != null
    ? { lat: props.initial.lat, lng: props.initial.lng }
    : null
);

const nameId = useId();
const startDateId = useId();
const endDateId = useId();

const dateError = computed(() => {
  if (form.value.start_date && form.value.end_date && form.value.start_date > form.value.end_date) {
    return 'Das Enddatum darf nicht vor dem Startdatum liegen.';
  }

  return '';
});

function areCoordsEqual(
  a: { lat: number; lng: number } | null | undefined,
  b: { lat: number; lng: number } | null | undefined
): boolean {
  if (!a && !b) {
    return true;
  }

  if (!a || !b) {
    return false;
  }

  const COORD_EQUAL_EPSILON = 1e-6;
  return (
    Math.abs(a.lat - b.lat) < COORD_EQUAL_EPSILON && Math.abs(a.lng - b.lng) < COORD_EQUAL_EPSILON
  );
}

const isLocationModified = computed(() => {
  if (!props.initial) {
    return false;
  }

  const initialPin =
    props.initial.lat != null && props.initial.lng != null
      ? { lat: props.initial.lat, lng: props.initial.lng }
      : null;
  const pinChanged = !areCoordsEqual(manualPin.value, initialPin);
  const destinationChanged =
    (form.value.destination || '').trim() !== (props.initial.destination || '').trim();
  const mapsLinkChanged =
    (form.value.maps_link || '').trim() !== (props.initial.maps_link || '').trim();
  return pinChanged || destinationChanged || mapsLinkChanged;
});

const isNameModified = computed(() => {
  if (!props.initial) {
    return false;
  }

  return (form.value.name || '').trim() !== (props.initial.name || '').trim();
});

const isStartDateModified = computed(() => {
  if (!props.initial) {
    return false;
  }

  return (form.value.start_date || '') !== (props.initial.start_date || '');
});

const isEndDateModified = computed(() => {
  if (!props.initial) {
    return false;
  }

  return (form.value.end_date || '') !== (props.initial.end_date || '');
});

const isImageModified = computed(() => {
  if (!props.initial) {
    return false;
  }

  return (form.value.image_url || '').trim() !== (props.initial.image_url || '').trim();
});

const isWeatherModelModified = computed(() => {
  if (!props.initial) {
    return false;
  }

  return (form.value.weather_model || '') !== (props.initial.weather_model || '');
});

const isDestinationModified = computed(() => {
  if (!props.initial) {
    return false;
  }

  return (form.value.destination || '').trim() !== (props.initial.destination || '').trim();
});

const isPackingCategoryRequiredModified = computed(() => {
  if (!props.initial) {
    return false;
  }

  return (
    Boolean(form.value.packing_category_required) !==
    Boolean(props.initial.packing_category_required)
  );
});

const isDefaultGuestVisibleModified = computed(() => {
  if (!props.initial) {
    return false;
  }

  return Boolean(form.value.default_guest_visible) !== Boolean(props.initial.default_guest_visible);
});

const isDirty = computed(() => {
  if (props.initial) {
    return (
      isNameModified.value ||
      isStartDateModified.value ||
      isEndDateModified.value ||
      isImageModified.value ||
      isWeatherModelModified.value ||
      isLocationModified.value ||
      isPackingCategoryRequiredModified.value ||
      isDefaultGuestVisibleModified.value
    );
  }

  const defaults = blankForm();
  return (
    (form.value.name || '').trim() !== '' ||
    (form.value.destination || '').trim() !== '' ||
    (form.value.start_date || '') !== '' ||
    (form.value.end_date || '') !== '' ||
    (form.value.maps_link || '').trim() !== '' ||
    (form.value.image_url || '').trim() !== '' ||
    manualPin.value !== null ||
    Boolean(form.value.packing_category_required) !== Boolean(defaults.packing_category_required) ||
    (form.value.weather_model || 'ecmwf_ifs025') !== defaults.weather_model ||
    Boolean(form.value.default_guest_visible) !== Boolean(defaults.default_guest_visible) ||
    Boolean(form.value.create_default_entries) !== Boolean(defaults.create_default_entries)
  );
});

watch(
  isDirty,
  (dirty) => {
    emit('update:dirty', dirty);
  },
  { immediate: true }
);

function areTripInitialValuesEqual(a?: TripFormData, b?: TripFormData): boolean {
  if (a === b) {
    return true;
  }

  if (!a || !b) {
    return false;
  }

  const coordsA = a.lat != null && a.lng != null ? { lat: a.lat, lng: a.lng } : null;
  const coordsB = b.lat != null && b.lng != null ? { lat: b.lat, lng: b.lng } : null;

  if (!areCoordsEqual(coordsA, coordsB)) {
    return false;
  }

  const stringKeys = [
    'name',
    'destination',
    'start_date',
    'end_date',
    'maps_link',
    'image_url',
    'weather_model',
  ] as const;

  if (stringKeys.some((key) => (a[key] ?? '') !== (b[key] ?? ''))) {
    return false;
  }

  return (
    Boolean(a.packing_category_required) === Boolean(b.packing_category_required) &&
    Boolean(a.default_guest_visible) === Boolean(b.default_guest_visible) &&
    Boolean(a.create_default_entries) === Boolean(b.create_default_entries)
  );
}

watch(
  () => props.initial,
  (initial, prevInitial) => {
    if (areTripInitialValuesEqual(initial, prevInitial)) {
      return;
    }

    form.value = initial ? { ...initial } : blankForm();
    manualPin.value =
      initial?.lat != null && initial?.lng != null ? { lat: initial.lat, lng: initial.lng } : null;
    activeTab.value = props.initialTab ?? 'general';
  }
);

watch(
  () => props.initialTab,
  (tab) => {
    if (tab) {
      activeTab.value = tab;
    }
  }
);

// Wechselt zum Allgemein-Tab, sobald der Aufrufer einen Fehlschlag meldet;
// ein danach gesetzter Pin löst automatisch einen erneuten Speicherversuch aus.
watch(
  () => props.locationError,
  (err) => {
    if (err) {
      activeTab.value = 'general';
    }
  }
);

// Ein manuell gesetzter Pin übernimmt das Maps-Link-Feld als OpenStreetMap-Link derselben
// Koordinate – zur besseren Nachvollziehbarkeit, welcher Standort tatsächlich für z. B. die
// Wetterabfrage verwendet wird.
watch(manualPin, (pin) => {
  if (!pin) {
    return;
  }

  if (!form.value.maps_link) {
    form.value.maps_link = buildOsmLink(pin.lat, pin.lng);
  }

  if (props.locationError) {
    onSubmit();
  }
});

function onLocationSelect(place: PlaceSearchResult) {
  form.value.destination = place.formatted_address || place.name;
  const coords = { lat: place.lat, lng: place.lng };
  manualPin.value = coords;
  form.value.maps_link = buildGoogleMapsLink(place.lat, place.lng);
}

function onLocationClear() {
  manualPin.value = null;
  form.value.destination = '';
  form.value.maps_link = '';
}

function onLocationReset() {
  if (!props.initial) {
    onLocationClear();
    return;
  }

  form.value.destination = props.initial.destination ?? '';
  form.value.maps_link = props.initial.maps_link ?? '';
  manualPin.value =
    props.initial.lat != null && props.initial.lng != null
      ? { lat: props.initial.lat, lng: props.initial.lng }
      : null;
}

const isUploadingCoverImage = ref(false);

function onSubmit() {
  if (isUploadingCoverImage.value) {
    return;
  }

  if (!form.value.name.trim()) {
    activeTab.value = 'general';
    return;
  }

  if (dateError.value) {
    activeTab.value = 'general';
    return;
  }

  const parsed = parseLatLngFromMapsLink(form.value.maps_link ?? undefined);
  emit('submit', {
    name: form.value.name.trim(),
    destination: form.value.destination || undefined,
    start_date: form.value.start_date || undefined,
    end_date: form.value.end_date || undefined,
    maps_link: form.value.maps_link || undefined,
    lat: manualPin.value?.lat ?? parsed?.lat,
    lng: manualPin.value?.lng ?? parsed?.lng,
    image_url: form.value.image_url || undefined,
    packing_category_required: form.value.packing_category_required ?? true,
    weather_model: form.value.weather_model || 'ecmwf_ifs025',
    default_guest_visible: Boolean(form.value.default_guest_visible),
    create_default_entries: !props.initial
      ? (form.value.create_default_entries ?? true)
      : undefined,
  });
}
</script>

<template>
  <form class="trip-form" @submit.prevent="onSubmit">
    <TabBar
      v-if="showTabs"
      :tabs="TABS"
      :active-key="activeTab"
      class="trip-tab-bar"
      @select="activeTab = $event as TripFormTab"
    />

    <div v-show="!showTabs || activeTab === 'general'" class="tab-content">
      <CoverImagePicker
        v-model="form.image_url"
        v-model:uploading="isUploadingCoverImage"
        :trip-id="props.tripId"
        variant="banner"
        :placeholder-icon="ACTION_ICONS.vacation"
        modal-title="Dashboard-Banner bearbeiten"
        :modified="isImageModified"
        :initial-value="props.initial?.image_url ?? ''"
        :search-context="{ name: form.destination || form.name }"
      />

      <label :for="nameId" :class="{ 'is-modified': isNameModified }">
        <span class="label-text">
          Name des Urlaubs <span class="required-indicator" aria-hidden="true">*</span>
          <span v-if="isNameModified" class="modified-dot" title="Geändert" aria-label="Geändert" />
        </span>
        <Input
          :id="nameId"
          v-model="form.name"
          type="text"
          placeholder="z. B. Italien 2026"
          required
          :modified="isNameModified"
        />
      </label>

      <div class="dates-row">
        <label :for="startDateId" :class="{ 'is-modified': isStartDateModified }">
          <span class="label-text">
            Start
            <span
              v-if="isStartDateModified"
              class="modified-dot"
              title="Geändert"
              aria-label="Geändert"
            />
          </span>
          <Input
            :id="startDateId"
            v-model="form.start_date"
            type="date"
            :modified="isStartDateModified"
          />
        </label>
        <label :for="endDateId" :class="{ 'is-modified': isEndDateModified }">
          <span class="label-text">
            Ende
            <span
              v-if="isEndDateModified"
              class="modified-dot"
              title="Geändert"
              aria-label="Geändert"
            />
          </span>
          <Input
            :id="endDateId"
            v-model="form.end_date"
            type="date"
            :modified="isEndDateModified"
          />
        </label>
      </div>
      <p v-if="dateError" class="hint error">
        <AppIcon :icon="ACTION_ICONS.warning" :size="14" group="actions" />
        {{ dateError }}
      </p>

      <Card class="location-box" :class="{ 'is-modified': isLocationModified }">
        <span class="field-label">
          Ziel &amp; Standort
          <span
            v-if="isLocationModified"
            class="modified-dot"
            title="Geändert"
            aria-label="Geändert"
          />
        </span>
        <p class="hint">Wird für die Wetter-Anzeige und die Position auf der Karte verwendet.</p>
        <p v-if="locationError" class="hint error">
          <AppIcon :icon="ACTION_ICONS.mapPinExclamation" :size="14" group="actions" /> Der Standort
          konnte auch automatisch nicht ermittelt werden. Bitte tippe auf die Karte, um ihn manuell
          zu setzen.
        </p>
        <LocationPicker
          v-model="manualPin"
          :address="form.destination"
          :maps-link="form.maps_link"
          context="trip"
          placeholder="Reiseziel, Stadt oder Maps-Link eingeben..."
          :modified="isLocationModified"
          :modified-fields="{ address: isDestinationModified }"
          @update:address="form.destination = $event"
          @update:maps-link="form.maps_link = $event"
          @select="onLocationSelect"
          @clear="onLocationClear"
          @reset="onLocationReset"
        />
      </Card>

      <CheckboxCard
        v-if="!showTabs"
        id="trip-create-default-entries"
        v-model="form.create_default_entries"
        :icon="SECTION_ICON_DEFS.excursions"
        label="Standard-Touren (An-/Abreise) und Zuhause anlegen"
        description="Erstellt automatisch An- und Abreise passend zu den Urlaubsdaten sowie einen Startpunkt Zuhause"
      />
    </div>

    <div v-if="showTabs && activeTab === 'settings'" class="tab-content settings-tab">
      <Card class="settings-card">
        <div class="settings-card-header">
          <AppIcon :icon="WEATHER_ICON" :size="18" group="weather" />
          <span class="field-label">Wetter</span>
        </div>
        <p class="hint">
          Wettervorhersage über Open-Meteo. Wähle das am besten geeignete Wettermodell für die
          Urlaubsregion (z. B. ECMWF für Europa, ICON für Deutschland &amp; Alpen, GFS für die USA
          oder JMA für Japan).
        </p>
        <label
          for="trip-weather-model"
          class="field-group"
          :class="{ 'is-modified': isWeatherModelModified }"
        >
          <span class="label-text">
            Wettermodell
            <span
              v-if="isWeatherModelModified"
              class="modified-dot"
              title="Geändert"
              aria-label="Geändert"
            />
          </span>
          <Select
            id="trip-weather-model"
            v-model="form.weather_model"
            :modified="isWeatherModelModified"
          >
            <option
              v-for="option in WEATHER_MODEL_OPTIONS"
              :key="option.value"
              :value="option.value"
            >
              {{ option.label }}
            </option>
          </Select>
        </label>
      </Card>

      <CheckboxCard
        id="trip-packing-category-required"
        v-model="form.packing_category_required"
        :icon="SECTION_ICON_DEFS.packing"
        :modified="isPackingCategoryRequiredModified"
        label="Kategorie in der Packliste ist Pflichtfeld"
        description="Beim Anlegen neuer Packlisten-Einträge muss eine Kategorie ausgewählt werden"
      />

      <ToggleSwitchCard
        id="trip-default-guest-visible"
        v-model="form.default_guest_visible"
        :icon="ACTION_ICONS.guestVisible"
        :modified="isDefaultGuestVisibleModified"
        label="Neue Tagebucheinträge, Spots & Touren standardmäßig für Gäste freigeben"
        description="Bestehende Einträge bleiben unverändert. Aufgezeichnete GPX-Tracks starten aus Datenschutzgründen immer privat."
      />
    </div>

    <div v-if="showTabs && activeTab === 'categories'" class="tab-content categories-tab">
      <TripCategorySettings
        v-if="props.tripId"
        :trip-id="props.tripId"
        :initial-type="props.initialCategoryType"
        @navigate="emit('navigate')"
      />
    </div>

    <div v-if="showTabs && activeTab === 'permissions'" class="tab-content permissions-tab">
      <TripPermissionsSettings
        v-if="props.tripId"
        :trip-id="props.tripId"
        @preview-as-guest="emit('cancel')"
      />
    </div>

    <div v-if="activeTab !== 'categories' && activeTab !== 'permissions'" class="actions-row">
      <Button
        v-if="canDelete"
        type="button"
        variant="danger"
        secondary
        :icon="ACTION_ICONS.delete"
        :disabled="isUploadingCoverImage"
        @click="emit('delete')"
      >
        Löschen
      </Button>
      <div class="spacer"></div>
      <Button
        type="button"
        variant="secondary"
        class="btn-cancel"
        :disabled="isUploadingCoverImage"
        @click="emit('cancel')"
      >
        Abbrechen
      </Button>
      <Button type="submit" :disabled="isUploadingCoverImage">{{
        submitLabel ?? 'Speichern'
      }}</Button>
    </div>
  </form>
</template>

<style scoped lang="scss">
.trip-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
}

.trip-tab-bar {
  margin-bottom: var(--space-1);
}

.tab-content {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
}

.settings-tab,
.permissions-tab {
  gap: var(--space-3);
}

.settings-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-3);
}

.settings-card-header {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--font-size-sm);
  font-weight: 600;
  color: var(--color-text);
}

label,
.field-group {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  font-size: var(--font-size-sm);
  color: var(--color-text-muted);
}

.label-text {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2xs);
}

label.is-modified,
label.is-modified .label-text,
.location-box.is-modified .field-label {
  color: var(--color-success-dark, var(--color-success));
}

.modified-dot {
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: var(--radius-pill);
  background-color: var(--color-success);
  margin-left: var(--space-1);
  flex-shrink: 0;
}

.hint {
  margin: calc(-1 * var(--space-xs)) 0 0;
  font-size: var(--font-size-sm);
  color: var(--color-text-muted);
}

.hint.success {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  color: var(--color-success);
}

.hint.error {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  color: var(--color-danger);
}

.dates-row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.dates-row label {
  flex: 1 1 140px;
  min-width: 0;
}

@include media-down('mobile') {
  .dates-row {
    flex-direction: column;
  }

  .dates-row label {
    flex: 1 1 auto;
    width: 100%;
  }
}

.location-box {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-3);
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease;
}

.location-box.is-modified {
  @include control-modified-outline(true);
}

.location-box.is-modified :deep(.polaroid-card.is-modified) {
  outline: none;
  border-color: var(--color-border);
}

.location-box .field-label {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2xs);
  font-size: var(--font-size-sm);
  font-weight: 600;
  color: var(--color-text);
}

.location-box .hint {
  margin-top: 0;
}

.spacer {
  flex: 1;
}
</style>
