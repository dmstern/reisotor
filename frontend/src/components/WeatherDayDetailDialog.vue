<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, useId, watch } from 'vue';
import { useTripStore } from '../stores/trip';
import Modal from './Modal.vue';
import WeatherIcon from './WeatherIcon.vue';
import AppIcon from './AppIcon.vue';
import Button from './primitives/Button.vue';
import Badge from './primitives/Badge.vue';
import Alert from './primitives/Alert.vue';
import PagerButton from './primitives/PagerButton.vue';
import HorizontalScroller from './primitives/HorizontalScroller.vue';
import LoadingSpinner from './primitives/LoadingSpinner.vue';
import SegmentedToggle from './SegmentedToggle.vue';
import WeatherAlertCard from './WeatherAlertCard.vue';
import {
  detectWeatherAlerts,
  fetchHourlyForecast,
  getWeatherUnknownExplanation,
  weatherCodeMeta,
  type DailyWeather,
  type HourlyWeather,
} from '../utils/weather';
import { formatDate as formatDateShared, toLocalDateString } from '../utils/dateFormat';
import { useWeatherProviderStore, WEATHER_MODEL_OPTIONS } from '../stores/weatherProvider';
import { FORM_FIELD_ICONS } from '../utils/formFieldIcons';
import { ACTION_ICONS } from '../utils/actionIcons';

export interface WeatherLocationOption {
  key: string;
  label: string;
  lat: number;
  lng: number;
  days: DailyWeather[];
  day?: DailyWeather | null;
  isHome?: boolean;
}

const props = defineProps<{
  modelValue: boolean;
  date?: string;
  day?: DailyWeather | null;
  lat?: number | null;
  lng?: number | null;
  locationLabel?: string;
  vacationDay?: DailyWeather | null;
  vacationLat?: number | null;
  vacationLng?: number | null;
  vacationLocationLabel?: string;
  vacationDays?: DailyWeather[];
  homeDay?: DailyWeather | null;
  homeLat?: number | null;
  homeLng?: number | null;
  homeLocationLabel?: string;
  homeDays?: DailyWeather[];
  initialLocation?: 'vacation' | 'home';
  days?: DailyWeather[];
  locations?: WeatherLocationOption[];
  initialLocationKey?: string | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'update:date', date: string): void;
  (e: 'navigate-day', day: DailyWeather): void;
}>();

const tripStore = useTripStore();
const weatherProvider = useWeatherProviderStore();
const dialogId = useId();
const activeLocation = ref<'vacation' | 'home'>('vacation');
const activeLocationKey = ref('');
const stationScrollerRef = ref<InstanceType<typeof HorizontalScroller> | null>(null);
const hourlyList = ref<HourlyWeather[]>([]);
const loading = ref(false);
const hourlyCache = new Map<string, HourlyWeather[]>();
let hourlyRequestSeq = 0;
const selectedDate = ref<string>('');

const hasLocations = computed(() => Boolean(props.locations && props.locations.length > 0));
const hasMultipleLocations = computed(() => (props.locations?.length ?? 0) > 1);

const activeStationLocation = computed<WeatherLocationOption | null>(() => {
  if (!props.locations?.length) {
    return null;
  }

  return (
    props.locations.find((loc) => loc.key === activeLocationKey.value) ?? props.locations[0] ?? null
  );
});

const activeStationIndex = computed(() => {
  if (!props.locations?.length || !activeStationLocation.value) {
    return -1;
  }

  return props.locations.findIndex((loc) => loc.key === activeStationLocation.value!.key);
});

function resolveInitialLocationKey(): string {
  if (!props.locations?.length) {
    return '';
  }

  if (
    props.initialLocationKey &&
    props.locations.some((loc) => loc.key === props.initialLocationKey)
  ) {
    return props.initialLocationKey;
  }

  return props.locations[0].key;
}

function scrollActiveChipIntoView() {
  const viewport = stationScrollerRef.value?.viewportEl;

  if (!viewport) {
    return;
  }

  const activeChip = viewport.querySelector<HTMLElement>('.station-chip[aria-selected="true"]');
  activeChip?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
}

function selectLocation(key: string) {
  activeLocationKey.value = key;
  nextTick(() => {
    scrollActiveChipIntoView();
  });
}

function collectLocationDays(
  target: Map<string, DailyWeather>,
  loc: WeatherLocationOption,
  overwrite: boolean
) {
  for (const day of loc.days) {
    if (day?.date && (overwrite || !target.has(day.date))) {
      target.set(day.date, day);
    }
  }

  if (loc.day?.date && (overwrite || !target.has(loc.day.date))) {
    target.set(loc.day.date, loc.day);
  }
}

function mergeLocationNavigationDays(
  locations: WeatherLocationOption[],
  activeStation: WeatherLocationOption | null
): DailyWeather[] {
  const byDate = new Map<string, DailyWeather>();

  for (const loc of locations) {
    collectLocationDays(byDate, loc, false);
  }

  if (activeStation) {
    collectLocationDays(byDate, activeStation, true);
  }

  return [...byDate.values()];
}

const navigationDays = computed<DailyWeather[]>(() => {
  if (hasLocations.value && props.locations) {
    return mergeLocationNavigationDays(props.locations, activeStationLocation.value);
  }

  if (props.vacationDays && props.vacationDays.length > 0) {
    return props.vacationDays;
  }

  if (props.days && props.days.length > 0) {
    return props.days;
  }

  if (props.homeDays && props.homeDays.length > 0) {
    return props.homeDays;
  }

  const single = props.day ?? props.vacationDay ?? props.homeDay;
  return single ? [single] : [];
});

const sortedNavigationDays = computed(() => {
  const map = new Map<string, DailyWeather>();

  for (const day of navigationDays.value) {
    if (day?.date && !map.has(day.date)) {
      map.set(day.date, day);
    }
  }

  const cur =
    selectedDate.value ||
    props.date ||
    props.day?.date ||
    props.vacationDay?.date ||
    props.homeDay?.date;

  if (cur && !map.has(cur)) {
    const single = props.day ?? props.vacationDay ?? props.homeDay;
    map.set(
      cur,
      single && single.date === cur
        ? single
        : {
            date: cur,
            weatherCode: null,
            tempMax: null,
            tempMin: null,
            precipitationProbability: null,
          }
    );
  }

  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
});

watch(
  () =>
    [
      props.modelValue,
      props.date,
      props.day?.date,
      props.vacationDay?.date,
      props.homeDay?.date,
      props.initialLocation,
      props.initialLocationKey,
    ] as const,
  ([open, propDate, dayDate, vacDate, homeDate, initial]) => {
    if (!open) {
      return;
    }

    activeLocation.value = initial || 'vacation';
    activeLocationKey.value = resolveInitialLocationKey();
    selectedDate.value =
      propDate || dayDate || vacDate || homeDate || sortedNavigationDays.value[0]?.date || '';
    nextTick(() => {
      scrollActiveChipIntoView();
    });
  },
  { immediate: true }
);

watch(
  () => [props.modelValue, props.locations, props.initialLocationKey] as const,
  ([open, locations]) => {
    if (!open || !locations?.length) {
      return;
    }

    if (!locations.some((loc) => loc.key === activeLocationKey.value)) {
      activeLocationKey.value = resolveInitialLocationKey();
      nextTick(() => {
        scrollActiveChipIntoView();
      });
    }
  }
);

const hasHomeLocation = computed(() => {
  const hasVacation =
    (props.vacationLat != null && props.vacationLng != null) ||
    (props.lat != null && props.lng != null);
  const hasHome = props.homeLat != null && props.homeLng != null;
  return Boolean(hasVacation && hasHome);
});

const locationToggleOptions = computed(() => [
  {
    value: 'vacation',
    label: 'Urlaubsort',
    icon: ACTION_ICONS.vacation,
    iconGroup: 'actions' as const,
  },
  {
    value: 'home',
    label: 'Heimatort',
    icon: ACTION_ICONS.home,
    iconGroup: 'actions' as const,
  },
]);

const currentLat = computed(() => {
  if (hasLocations.value) {
    return activeStationLocation.value?.lat ?? null;
  }

  return activeLocation.value === 'home'
    ? (props.homeLat ?? null)
    : (props.vacationLat ?? props.lat ?? null);
});

const currentLng = computed(() => {
  if (hasLocations.value) {
    return activeStationLocation.value?.lng ?? null;
  }

  return activeLocation.value === 'home'
    ? (props.homeLng ?? null)
    : (props.vacationLng ?? props.lng ?? null);
});

const currentLocationLabel = computed(() => {
  if (hasLocations.value) {
    return activeStationLocation.value?.label || props.locationLabel || 'Reiseziel';
  }

  return activeLocation.value === 'home'
    ? props.homeLocationLabel || 'Zuhause'
    : props.vacationLocationLabel || props.locationLabel || 'Reiseziel';
});

const currentLocationIcon = computed(() => {
  if (hasLocations.value) {
    return activeStationLocation.value?.isHome ? ACTION_ICONS.home : FORM_FIELD_ICONS.maps;
  }

  return activeLocation.value === 'home' ? ACTION_ICONS.home : FORM_FIELD_ICONS.maps;
});

const currentLocationIconGroup = computed(() => {
  if (hasLocations.value) {
    return activeStationLocation.value?.isHome ? ('actions' as const) : ('formFields' as const);
  }

  return activeLocation.value === 'home' ? ('actions' as const) : ('formFields' as const);
});

const currentDate = computed(
  () =>
    selectedDate.value ||
    props.date ||
    props.day?.date ||
    props.vacationDay?.date ||
    props.homeDay?.date ||
    ''
);

const currentVacationDay = computed<DailyWeather | null>(() => {
  if (props.vacationDays?.length) {
    const found = props.vacationDays.find((day) => day.date === currentDate.value);

    if (found) {
      return found;
    }
  }

  if (props.days?.length) {
    const found = props.days.find((day) => day.date === currentDate.value);

    if (found) {
      return found;
    }
  }

  if (props.vacationDay && props.vacationDay.date === currentDate.value) {
    return props.vacationDay;
  }

  if (props.day && props.day.date === currentDate.value) {
    return props.day;
  }

  return null;
});

const currentHomeDay = computed<DailyWeather | null>(() => {
  if (props.homeDays?.length) {
    const found = props.homeDays.find((day) => day.date === currentDate.value);

    if (found) {
      return found;
    }
  }

  if (props.homeDay && props.homeDay.date === currentDate.value) {
    return props.homeDay;
  }

  return null;
});

const currentDay = computed<DailyWeather | null>(() => {
  if (hasLocations.value) {
    const station = activeStationLocation.value;

    if (!station) {
      return null;
    }

    const found = station.days.find((day) => day.date === currentDate.value);

    if (found) {
      return found;
    }

    if (station.day && station.day.date === currentDate.value) {
      return station.day;
    }

    return null;
  }

  if (activeLocation.value === 'home') {
    return currentHomeDay.value;
  }

  return currentVacationDay.value;
});

const currentIndex = computed(() => {
  if (!currentDate.value || !sortedNavigationDays.value.length) {
    return -1;
  }

  return sortedNavigationDays.value.findIndex((day) => day.date === currentDate.value);
});

const hasMultipleDays = computed(() => sortedNavigationDays.value.length > 1);
const canGoPrev = computed(() => currentIndex.value > 0);
const canGoNext = computed(
  () => currentIndex.value >= 0 && currentIndex.value < sortedNavigationDays.value.length - 1
);

function goToPrevDay() {
  if (!canGoPrev.value) {
    return;
  }

  const targetDay = sortedNavigationDays.value[currentIndex.value - 1];

  if (!targetDay) {
    return;
  }

  selectedDate.value = targetDay.date;
  emit('update:date', targetDay.date);
  emit('navigate-day', targetDay);
}

function goToNextDay() {
  if (!canGoNext.value) {
    return;
  }

  const targetDay = sortedNavigationDays.value[currentIndex.value + 1];

  if (!targetDay) {
    return;
  }

  selectedDate.value = targetDay.date;
  emit('update:date', targetDay.date);
  emit('navigate-day', targetDay);
}

const prevDayLabel = computed(() => {
  if (!canGoPrev.value) {
    return 'Vorheriger Tag';
  }

  const prev = sortedNavigationDays.value[currentIndex.value - 1];
  return prev ? `Vorheriger Tag (${formatDate(prev.date)})` : 'Vorheriger Tag';
});

const nextDayLabel = computed(() => {
  if (!canGoNext.value) {
    return 'Nächster Tag';
  }

  const next = sortedNavigationDays.value[currentIndex.value + 1];
  return next ? `Nächster Tag (${formatDate(next.date)})` : 'Nächster Tag';
});

const prevDayTitle = computed(() =>
  canGoPrev.value ? `${prevDayLabel.value} (Pfeiltaste links)` : 'Kein vorheriger Tag'
);

const nextDayTitle = computed(() =>
  canGoNext.value ? `${nextDayLabel.value} (Pfeiltaste rechts)` : 'Kein weiterer Tag'
);

function handleKeydown(e: KeyboardEvent) {
  if (!props.modelValue) {
    return;
  }

  const targetEl = e.target as HTMLElement | null;
  const tag = targetEl?.tagName;

  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return;
  }

  if (targetEl && typeof targetEl.closest === 'function' && targetEl.closest('[role="tablist"]')) {
    return;
  }

  if (e.key === 'ArrowLeft') {
    if (canGoPrev.value) {
      e.preventDefault();
      goToPrevDay();
    }
  } else if (e.key === 'ArrowRight') {
    if (canGoNext.value) {
      e.preventDefault();
      goToNextDay();
    }
  }
}

function stationTabId(key: string): string {
  return `${dialogId}-station-${key}`;
}

function stationChipWeather(loc: WeatherLocationOption): DailyWeather | null {
  if (!currentDate.value) {
    return loc.day ?? loc.days[0] ?? null;
  }

  return (
    loc.days.find((day) => day.date === currentDate.value) ??
    (loc.day?.date === currentDate.value ? loc.day : null)
  );
}

function stationChipTemp(loc: WeatherLocationOption): string | null {
  const weather = stationChipWeather(loc);
  const temp = weather?.tempMax ?? weather?.tempMin;
  return temp != null ? `${Math.round(temp)}°` : null;
}

function stationChipTitle(loc: WeatherLocationOption): string {
  const temp = stationChipTemp(loc);
  return temp ? `${loc.label} (${temp})` : loc.label;
}

function onStationTabKeydown(event: KeyboardEvent, idx: number) {
  const locations = props.locations;

  if (!locations || locations.length <= 1) {
    return;
  }

  let nextIdx: number | null = null;

  if (event.key === 'ArrowRight') {
    nextIdx = (idx + 1) % locations.length;
  } else if (event.key === 'ArrowLeft') {
    nextIdx = (idx - 1 + locations.length) % locations.length;
  } else if (event.key === 'Home') {
    nextIdx = 0;
  } else if (event.key === 'End') {
    nextIdx = locations.length - 1;
  }

  if (nextIdx === null) {
    return;
  }

  event.preventDefault();
  event.stopPropagation();

  const target = locations[nextIdx];

  if (!target) {
    return;
  }

  selectLocation(target.key);
  nextTick(() => {
    const viewport = stationScrollerRef.value?.viewportEl;
    const buttons = viewport?.querySelectorAll<HTMLButtonElement>('.station-chip');
    buttons?.[nextIdx]?.focus();
  });
}

watch(
  () => props.modelValue,
  (open) => {
    if (open) {
      window.addEventListener('keydown', handleKeydown);
    } else {
      window.removeEventListener('keydown', handleKeydown);
    }
  },
  { immediate: true }
);

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown);
});

const derivedDayFromHourly = computed<DailyWeather | null>(() => {
  if (currentDay.value) {
    return currentDay.value;
  }

  if (!hourlyList.value.length || !currentDate.value) {
    return null;
  }

  const temps = hourlyList.value.map((h) => h.temp).filter((temp): temp is number => temp != null);
  const rainProbs = hourlyList.value
    .map((h) => h.precipitationProbability)
    .filter((prob): prob is number => prob != null);
  const midday =
    hourlyList.value.find(
      (h) => (h.time === '12:00' || h.time === '15:00') && h.weatherCode != null
    ) ??
    hourlyList.value.find((h) => h.weatherCode != null) ??
    hourlyList.value[0];
  return {
    date: currentDate.value,
    tempMax: temps.length ? Math.max(...temps) : null,
    tempMin: temps.length ? Math.min(...temps) : null,
    weatherCode: midday?.weatherCode ?? null,
    precipitationProbability: rainProbs.length ? Math.max(...rainProbs) : null,
  };
});

const displayDay = computed(() => currentDay.value ?? derivedDayFromHourly.value);
const dayAlerts = computed(() => (displayDay.value ? detectWeatherAlerts([displayDay.value]) : []));

const isDayUnknown = computed(() => {
  if (!displayDay.value) {
    return true;
  }

  const isUnknownCode =
    displayDay.value.weatherCode == null ||
    weatherCodeMeta(displayDay.value.weatherCode).label === 'Unbekannt';
  const noTemps = displayDay.value.tempMax == null && displayDay.value.tempMin == null;
  return isUnknownCode && noTemps;
});

const weatherUnknownExplanation = computed(() => getWeatherUnknownExplanation(currentDate.value));

const isPastDay = computed(() => {
  if (!currentDate.value) {
    return false;
  }

  return currentDate.value < toLocalDateString(new Date());
});

const hourlyEmptyText = computed(() => {
  if (isPastDay.value) {
    return 'Für diesen vergangenen Tag sind keine stündlichen Verlaufsdaten verfügbar.';
  }

  const today = toLocalDateString(new Date());

  if (currentDate.value && currentDate.value > today) {
    return 'Kein stündlicher Verlauf verfügbar (Tag liegt zu weit in der Zukunft).';
  }

  return 'Kein stündlicher Verlauf verfügbar.';
});

const weatherModelLabel = computed(
  () =>
    WEATHER_MODEL_OPTIONS.find((option) => option.value === weatherProvider.model)?.label ??
    weatherProvider.model
);

watch(
  () =>
    [
      props.modelValue,
      currentDate.value,
      currentLat.value,
      currentLng.value,
      weatherProvider.model,
    ] as const,
  async ([open, date, lat, lng, model]) => {
    const requestSeq = ++hourlyRequestSeq;

    if (!open || !date || lat == null || lng == null) {
      loading.value = false;
      hourlyList.value = [];
      return;
    }

    const cacheKey = `${lat},${lng},${date},${model}`;

    if (hourlyCache.has(cacheKey)) {
      loading.value = false;
      hourlyList.value = hourlyCache.get(cacheKey)!;
      return;
    }

    loading.value = true;

    try {
      const data = await fetchHourlyForecast(lat, lng, date, model);
      hourlyCache.set(cacheKey, data);

      if (requestSeq !== hourlyRequestSeq) {
        return;
      }

      hourlyList.value = data;
    } catch {
      if (requestSeq === hourlyRequestSeq) {
        hourlyList.value = [];
      }
    } finally {
      if (requestSeq === hourlyRequestSeq) {
        loading.value = false;
      }
    }
  },
  { immediate: true }
);

function close() {
  emit('update:modelValue', false);
}

function goToSettings() {
  close();
  tripStore.requestEditTrip('settings');
}

function formatDate(dateStr: string) {
  return formatDateShared(dateStr, { includeYear: false });
}
</script>

<template>
  <Modal
    :model-value="modelValue"
    :title="currentDate ? `Wetter am ${formatDate(currentDate)}` : 'Wetter-Details'"
    @update:model-value="close"
  >
    <template #header-actions>
      <div v-if="hasMultipleDays" class="weather-pager">
        <PagerButton
          direction="prev"
          size="md"
          :disabled="!canGoPrev"
          :aria-label="prevDayLabel"
          :title="prevDayTitle"
          @click="goToPrevDay"
        />
        <PagerButton
          direction="next"
          size="md"
          :disabled="!canGoNext"
          :aria-label="nextDayLabel"
          :title="nextDayTitle"
          @click="goToNextDay"
        />
      </div>
    </template>
    <div v-if="currentDate || displayDay" class="weather-detail-body">
      <!-- Tour-Stationen-Auswahl (horizontal scrollbar, ab 2 Stationen) -->
      <div v-if="hasMultipleLocations" class="station-selector-wrap">
        <HorizontalScroller
          ref="stationScrollerRef"
          class="station-selector"
          prev-label="Stationen nach links scrollen"
          next-label="Stationen nach rechts scrollen"
          role="tablist"
          aria-label="Tour-Station für Wetterdetails wählen"
        >
          <button
            v-for="(loc, idx) in locations"
            :id="stationTabId(loc.key)"
            :key="loc.key"
            type="button"
            role="tab"
            class="station-chip"
            :data-location-key="loc.key"
            :aria-selected="loc.key === activeStationLocation?.key"
            :tabindex="loc.key === activeStationLocation?.key ? 0 : -1"
            :title="stationChipTitle(loc)"
            @click="selectLocation(loc.key)"
            @keydown="onStationTabKeydown($event, idx)"
          >
            <span class="station-chip-index" aria-hidden="true">{{ idx + 1 }}</span>
            <span class="station-chip-label">{{ loc.label }}</span>
            <span
              v-if="
                stationChipWeather(loc) &&
                (stationChipWeather(loc)!.weatherCode != null || stationChipTemp(loc))
              "
              class="station-chip-weather"
              aria-hidden="true"
            >
              <WeatherIcon
                v-if="stationChipWeather(loc)!.weatherCode != null"
                :code="stationChipWeather(loc)!.weatherCode"
                :size="15"
              />
              <span v-if="stationChipTemp(loc)" class="station-chip-temp">
                {{ stationChipTemp(loc) }}
              </span>
            </span>
          </button>
        </HorizontalScroller>
      </div>

      <!-- Standort-Toggle (Urlaubsort vs. Heimatort) -->
      <div v-else-if="hasHomeLocation" class="location-toggle-wrap">
        <SegmentedToggle
          :model-value="activeLocation"
          :options="locationToggleOptions"
          aria-label="Wetter-Standort umschalten"
          @update:model-value="(val) => (activeLocation = val as 'vacation' | 'home')"
        />
      </div>

      <div
        class="weather-detail-panel"
        :role="hasMultipleLocations ? 'tabpanel' : undefined"
        :aria-labelledby="
          hasMultipleLocations && activeStationLocation
            ? stationTabId(activeStationLocation.key)
            : undefined
        "
      >
        <!-- Unwetter- / Wetter-Warnungen für diesen Tag (Issue #296) -->
        <div v-if="dayAlerts.length" class="weather-dialog-alerts">
          <WeatherAlertCard
            v-for="alert in dayAlerts"
            :key="alert.id"
            :severity="alert.severity"
            :title="alert.title"
            :description="alert.description"
          />
        </div>

        <!-- Haupt-Zusammenfassung -->
        <div
          class="summary-card"
          :class="{ 'is-unknown': displayDay && isDayUnknown, 'empty-card': !displayDay }"
        >
          <div v-if="currentLocationLabel" class="location-badge">
            <AppIcon :icon="currentLocationIcon" :size="14" :group="currentLocationIconGroup" />
            <span
              v-if="hasMultipleLocations && activeStationIndex >= 0"
              class="location-step-badge"
            >
              {{ activeStationIndex + 1 }}/{{ locations!.length }}
            </span>
            <span class="location-badge-text">{{ currentLocationLabel }}</span>
          </div>

          <template v-if="displayDay">
            <div class="main-weather">
              <WeatherIcon :code="displayDay.weatherCode" :size="48" />
              <div class="meta">
                <span class="label">{{ weatherCodeMeta(displayDay.weatherCode).label }}</span>
                <div class="temps">
                  <template v-if="displayDay.tempMax != null && displayDay.tempMin != null">
                    <span class="temp-max">{{ Math.round(displayDay.tempMax) }}°</span>
                    <span class="temp-sep" aria-hidden="true">/</span>
                    <span class="temp-min">{{ Math.round(displayDay.tempMin) }}°</span>
                  </template>
                  <template v-else-if="displayDay.tempMax != null">
                    <span class="temp-max">{{ Math.round(displayDay.tempMax) }}°</span>
                  </template>
                  <template v-else-if="displayDay.tempMin != null">
                    <span class="temp-min">{{ Math.round(displayDay.tempMin) }}°</span>
                  </template>
                  <span v-else class="temp-unavailable">–</span>
                </div>
              </div>
            </div>
            <p v-if="isDayUnknown" class="unknown-explanation">
              {{ weatherUnknownExplanation }}
            </p>
            <div v-else-if="displayDay.precipitationProbability != null" class="rain-meta">
              <span class="rain-label">Regenwahrscheinlichkeit</span>
              <span class="rain-val">
                <AppIcon :icon="ACTION_ICONS.rain" :size="14" group="actions" />
                <span>{{ displayDay.precipitationProbability }}%</span>
              </span>
            </div>
          </template>
          <p v-else class="hint">
            {{ weatherUnknownExplanation }}
          </p>
        </div>

        <!-- Stündlicher Verlauf -->
        <div class="hourly-section" :class="{ 'is-loading': loading }">
          <div class="hourly-header">
            <h3>Tagesverlauf</h3>
            <Transition name="badge-fade">
              <Badge
                v-if="loading"
                variant="primary"
                class="hourly-loading-badge"
                role="status"
                aria-live="polite"
              >
                <LoadingSpinner size="sm" decorative />
                <span>Lade Verlauf…</span>
              </Badge>
            </Transition>
          </div>

          <div class="hourly-stage">
            <Transition name="hourly-swap" mode="out-in">
              <!-- Loading Skeleton Grid (6 Kacheln wie die Zielansicht) -->
              <div
                v-if="loading"
                key="skeleton"
                class="hourly-grid skeleton-grid"
                aria-busy="true"
                aria-label="Lade stündlichen Wetterverlauf"
              >
                <div
                  v-for="idx in 6"
                  :key="idx"
                  class="hourly-item skeleton-item"
                  :style="{ '--index': idx - 1 }"
                >
                  <div class="skeleton-bar skeleton-time"></div>
                  <div class="skeleton-icon-placeholder"></div>
                  <div class="skeleton-bar skeleton-temp"></div>
                  <div class="skeleton-bar skeleton-rain"></div>
                </div>
              </div>

              <!-- Geladene Kacheln mit sanft-schlangigem Hereingleiten -->
              <div
                v-else-if="hourlyList.length"
                key="list"
                class="hourly-grid"
                role="region"
                aria-label="Stündlicher Wetterverlauf"
              >
                <div
                  v-for="(h, idx) in hourlyList"
                  :key="h.time"
                  class="hourly-item loaded-item"
                  :style="{
                    '--index': idx,
                    '--dir': idx % 2 === 0 ? -1 : 1,
                  }"
                >
                  <span class="time">{{ h.time }}</span>
                  <WeatherIcon :code="h.weatherCode" :size="24" />
                  <span class="temp">{{ h.temp != null ? `${Math.round(h.temp)}°` : '–' }}</span>
                  <span
                    v-if="h.precipitationProbability != null && h.precipitationProbability > 0"
                    class="rain"
                    title="Regenwahrscheinlichkeit"
                  >
                    <AppIcon :icon="ACTION_ICONS.rain" :size="11" group="actions" />
                    <span>{{ h.precipitationProbability }}%</span>
                  </span>
                  <span v-else class="rain rain-placeholder" aria-hidden="true">&nbsp;</span>
                </div>
              </div>

              <!-- Leerer Zustand -->
              <div v-else key="empty" class="hourly-empty">{{ hourlyEmptyText }}</div>
            </Transition>
          </div>
        </div>
      </div>

      <!-- Modell-Hinweis & Einstellungen (Issue #133) -->
      <Alert
        variant="info"
        size="md"
        actions-placement="bottom"
        :title="`Wettermodell: ${weatherModelLabel}`"
        description="Wetterdaten können je nach Modell abweichen."
        class="model-info-alert"
      >
        <template #actions>
          <Button variant="secondary" size="sm" class="model-btn" @click="goToSettings">
            <AppIcon :icon="ACTION_ICONS.filterSettings" :size="14" group="actions" /> Modell in
            Urlaubs-Einstellungen ändern
          </Button>
        </template>
      </Alert>
    </div>
  </Modal>
</template>

<style lang="scss" scoped>
.weather-detail-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
}

.weather-detail-panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
}

.station-selector-wrap {
  min-width: 0;
  width: 100%;
}

.station-selector {
  --horizontal-scroller-gap: var(--space-1-5);
  --horizontal-scroller-padding: 2px 1px;
}

.station-chip {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: var(--space-1-5);
  padding: var(--space-1-5) var(--space-2-5);
  border-radius: var(--radius-pill);
  border: 1.5px solid var(--color-border);
  background: var(--color-surface);
  color: var(--color-text-muted);
  font-family: inherit;
  font-size: var(--font-size-xs);
  font-weight: 600;
  line-height: var(--line-height-snug);
  cursor: pointer;
  white-space: nowrap;
  transition:
    color 0.15s ease,
    background-color 0.15s ease,
    border-color 0.15s ease;
}

@include can-hover {
  .station-chip:not([aria-selected='true']):hover {
    color: var(--color-text);
    background: var(--color-hover);
    border-color: var(--color-border-strong, var(--color-border));
  }
}

.station-chip[aria-selected='true'] {
  border-color: var(--color-primary);
  background: color-mix(in srgb, var(--color-primary) 10%, var(--color-surface));
  color: var(--color-primary-dark);
}

.station-chip:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
  outline-offset: var(--focus-ring-offset, 2px);
}

.station-chip-index {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 1.15rem;
  height: 1.15rem;
  padding: 0 var(--space-2xs);
  border-radius: var(--radius-pill);
  background: var(--color-hover);
  color: var(--color-text-muted);
  font-size: 0.7rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1;
}

.station-chip[aria-selected='true'] .station-chip-index {
  background: var(--color-primary);
  color: var(--color-on-primary, #fff);
}

.station-chip-label {
  max-width: 10.5rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.station-chip-weather {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2xs);
  padding-inline-start: var(--space-2xs);
  color: var(--color-text);
  font-variant-numeric: tabular-nums;
}

.station-chip-temp {
  font-weight: 700;
}

.location-step-badge {
  display: inline-flex;
  align-items: center;
  padding: 1px var(--space-1-5);
  border-radius: var(--radius-pill);
  background: var(--color-hover);
  color: var(--color-text-muted);
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

.location-toggle-wrap {
  display: flex;
  width: 100%;
}

.location-toggle-wrap :deep(.segmented-toggle) {
  width: 100%;
}

.weather-dialog-alerts {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.summary-card {
  @include surface-sunken-box(var(--radius-sm-squircle));
  padding: var(--space-lg);
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
}

.summary-card.empty-card {
  align-items: center;
  text-align: center;
  padding: var(--space-lg);
}

.empty-card .hint {
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
  line-height: var(--line-height-snug);
}

.location-badge {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
  font-size: var(--font-size-xs);
  font-weight: 600;
  line-height: var(--line-height-snug);
  color: var(--color-text-muted);
  min-width: 0;
}

.location-badge :deep(.app-icon) {
  color: var(--color-primary-dark);
  flex-shrink: 0;
}

.location-badge-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.main-weather {
  display: flex;
  align-items: center;
  gap: var(--space-lg);
}

.meta {
  display: flex;
  flex-direction: column;
  gap: var(--space-2xs);
  min-width: 0;
}

.label {
  font-weight: 600;
  font-size: var(--font-size-md);
  line-height: var(--line-height-snug);
  color: var(--color-text);
}

.temps {
  display: flex;
  gap: var(--space-1-5);
  align-items: baseline;
  font-variant-numeric: tabular-nums;
}

.temp-max {
  font-size: var(--font-size-2xl);
  font-weight: 700;
  line-height: var(--line-height-none);
  color: var(--color-text);
}

.temp-sep {
  font-size: var(--font-size-md);
  font-weight: 500;
  color: var(--color-text-muted);
  opacity: 0.65;
}

.temp-min {
  font-size: var(--font-size-md);
  font-weight: 500;
  line-height: var(--line-height-none);
  color: var(--color-text-muted);
}

.temp-unavailable {
  font-size: var(--font-size-xl);
  font-weight: 600;
  line-height: var(--line-height-none);
  color: var(--color-text-muted);
}

.unknown-explanation {
  margin: 0;
  font-size: var(--font-size-sm);
  color: var(--color-text-muted);
  line-height: var(--line-height-snug);
  padding-top: var(--space-md);
  @include divider-engraved('top');
}

.rain-meta {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-sm);
  font-size: var(--font-size-sm);
  line-height: var(--line-height-snug);
  padding-top: var(--space-md);
  @include divider-engraved('top');
}

.rain-label {
  color: var(--color-text-muted);
}

.rain-val {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--color-accent-secondary);
}

.hourly-section {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  transition: min-height 0.35s cubic-bezier(0.34, 1.2, 0.64, 1);
  min-height: 118px;
}

.hourly-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-sm);
  min-height: 22px;
}

.hourly-header h3 {
  font-size: var(--font-size-sm);
  font-weight: 600;
  line-height: var(--line-height-snug);
  color: var(--color-text);
  margin: 0;
}

.badge-fade-enter-active,
.badge-fade-leave-active {
  transition:
    opacity 0.2s ease,
    transform 0.2s ease;
}

.badge-fade-enter-from,
.badge-fade-leave-to {
  opacity: 0;
  transform: scale(0.92);
}

.hourly-stage {
  position: relative;
  width: 100%;
}

.hourly-grid {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  column-gap: var(--space-sm);
  row-gap: var(--space-lg);
}

@include container-down('modal', 'mobile-sm') {
  .hourly-section {
    min-height: 224px;
  }

  .hourly-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    column-gap: var(--space-md);
    row-gap: var(--space-lg);
  }
}

.hourly-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-1-5);
  padding: var(--space-xs) 0;
  min-height: 88px;
  min-width: 0;
  background: transparent;
  border: none;
  box-shadow: none;
}

.hourly-item.loaded-item {
  animation: hourly-snake-in 0.52s cubic-bezier(0.34, 1.35, 0.64, 1) both;
  animation-delay: calc(var(--index, 0) * 55ms);
}

@keyframes hourly-snake-in {
  0% {
    opacity: 0;
    transform: translateY(20px) translateX(calc(var(--dir, 1) * 7px))
      rotate(calc(var(--dir, 1) * 2.8deg)) scale(0.92);
  }
  65% {
    opacity: 1;
    transform: translateY(-2px) translateX(calc(var(--dir, 1) * -1px))
      rotate(calc(var(--dir, 1) * -0.5deg)) scale(1.015);
  }
  100% {
    opacity: 1;
    transform: translateY(0) translateX(0) rotate(0deg) scale(1);
  }
}

/* Luftige Skeleton-Platzhalter während des Ladens */
.skeleton-bar,
.skeleton-icon-placeholder {
  background: var(--color-hover);
  animation: skeleton-pulse 1.4s ease-in-out infinite;
  animation-delay: calc(var(--index, 0) * 90ms);
}

.skeleton-bar {
  border-radius: var(--radius-xs);
}

@keyframes skeleton-pulse {
  0%,
  100% {
    opacity: 0.45;
  }
  50% {
    opacity: 0.9;
  }
}

.skeleton-time {
  width: 30px;
  height: 11px;
}

.skeleton-icon-placeholder {
  width: 24px;
  height: 24px;
  border-radius: var(--radius-pill);
}

.skeleton-temp {
  width: 26px;
  height: 14px;
}

.skeleton-rain {
  width: 28px;
  height: 10px;
}

.hourly-swap-enter-active,
.hourly-swap-leave-active {
  transition: opacity 0.18s ease;
}

.hourly-swap-enter-from,
.hourly-swap-leave-to {
  opacity: 0;
}

.time {
  font-size: var(--font-size-xs);
  font-weight: 500;
  color: var(--color-text-muted);
  line-height: var(--line-height-none);
  font-variant-numeric: tabular-nums;
}

.temp {
  font-weight: 700;
  font-size: var(--font-size-md);
  color: var(--color-text);
  line-height: var(--line-height-none);
  font-variant-numeric: tabular-nums;
}

.rain {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2xs);
  font-size: var(--font-size-xs);
  font-weight: 500;
  color: var(--color-accent-secondary);
  min-height: 14px;
  line-height: var(--line-height-none);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.rain.rain-placeholder {
  visibility: hidden;
  user-select: none;
}

.hourly-empty {
  @include surface-sunken-box(var(--radius-sm-squircle), dashed);
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 88px;
  font-size: var(--font-size-sm);
  line-height: var(--line-height-snug);
  color: var(--color-text-muted);
  text-align: center;
  padding: var(--space-lg);
}

@media (prefers-reduced-motion: reduce) {
  .skeleton-bar,
  .skeleton-icon-placeholder {
    animation: none !important;
    animation-iteration-count: 1 !important;
  }

  .hourly-item.loaded-item {
    animation: none !important;
    transition: none !important;
    transform: none !important;
  }
}

.weather-pager {
  display: flex;
  align-items: center;
  gap: var(--space-2xs);
  margin-right: var(--space-1);
}
</style>
