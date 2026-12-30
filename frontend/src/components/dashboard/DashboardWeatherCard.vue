<script setup lang="ts">
import { computed, onMounted, ref, watch, type Ref } from 'vue';
import type { Trip } from '../../api/types';
import type { DailyWeather } from '../../utils/weather';
import { useTripStore } from '../../stores/trip';
import { useHomeCurrencyStore } from '../../stores/homeCurrency';
import { useUiSettingsStore } from '../../stores/uiSettings';
import {
  DASHBOARD_WEATHER_WIDTH_OPTIONS,
  DEFAULT_WEATHER_WIDTH,
  type DashboardWeatherWidth,
} from '../../stores/dashboardConfig';
import { useDashboardWeather } from '../../composables/useDashboardWeather';
import { useRegionInfo } from '../../composables/useRegionInfo';
import { ACTION_ICONS } from '../../utils/actionIcons';
import { isNewWeek } from '../../utils/dateFormat';
import { DEMO_MODE } from '../../demo/isDemoMode';
import AppIcon from '../AppIcon.vue';
import Alert from '../primitives/Alert.vue';
import DetailRow from '../primitives/DetailRow.vue';
import HorizontalScroller from '../primitives/HorizontalScroller.vue';
import IconButton from '../primitives/IconButton.vue';
import LoadingSpinner from '../primitives/LoadingSpinner.vue';
import SegmentedToggle from '../SegmentedToggle.vue';
import WeatherDayDetailDialog from '../WeatherDayDetailDialog.vue';
import DashboardWeatherTodayRow from './DashboardWeatherTodayRow.vue';
import DashboardWeatherDayItem from './DashboardWeatherDayItem.vue';

const props = withDefaults(
  defineProps<{
    trip: Trip;
    isTripOver?: boolean;
    inGrid?: boolean;
    customizing?: boolean;
    weatherWidth?: DashboardWeatherWidth;
  }>(),
  {
    isTripOver: false,
    inGrid: false,
    customizing: false,
    weatherWidth: DEFAULT_WEATHER_WIDTH,
  }
);

const emit = defineEmits<{
  (e: 'forecast-days-change', count: number): void;
  (e: 'update:weatherWidth', value: DashboardWeatherWidth): void;
  (e: 'hide'): void;
}>();

const tripStore = useTripStore();
const homeCurrency = useHomeCurrencyStore();
const uiSettings = useUiSettingsStore();

const tripRef = computed(() => props.trip);
const isTripOverRef = computed(() => !!props.isTripOver);

const {
  weatherDays,
  weatherError,
  weatherLoading,
  home,
  homeSpot,
  homeWeatherDays,
  homeWeatherError,
  homeWeatherLoading,
  destinationName,
  destinationLocationLabel,
  homeLocationLabel,
  overDestinationLabel,
  weatherModelLabel,
  vacationForecastDays,
  homeForecastDays,
  allWeatherDays,
  todayWeather,
  todayHomeWeather,
  selectedWeatherDay,
  selectedWeatherLocationType,
  selectedWeatherLocation,
  selectedVacationDay,
  selectedHomeDay,
  weatherDayDialogOpen,
  openWeatherDayDialog,
  getDayAlert,
  loadWeather,
  loadHomeWeather,
  formatWeekdayDate,
} = useDashboardWeather({ trip: tripRef, isTripOver: isTripOverRef });

const {
  regionInfo,
  regionError,
  regionLoading,
  regionSourceParts,
  regionShowsExchange,
  loadRegionInfo,
} = useRegionInfo(tripRef);

const todayStr = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

type ScrollerInstance = InstanceType<typeof HorizontalScroller>;
const vacationScrollerRef = ref<ScrollerInstance | null>(null);
const homeScrollerRef = ref<ScrollerInstance | null>(null);

function setupTodayAutoScroll(
  scrollerRef: Ref<ScrollerInstance | null>,
  daysRef: Ref<DailyWeather[]>
) {
  let lastScrolledKey = '';

  watch(
    [daysRef, scrollerRef],
    ([days, scroller]) => {
      if (!scroller?.viewportEl || !days.length) {
        lastScrolledKey = '';
        return;
      }

      const today = todayStr();

      if (!days.some((day) => day.date === today)) {
        lastScrolledKey = '';
        return;
      }

      const scrollKey = `${props.trip.id}:${today}:${days[0]?.date ?? ''}:${days.length}`;

      if (scrollKey === lastScrolledKey) {
        return;
      }

      const todayEl = scroller.viewportEl.querySelector<HTMLElement>('.weather-day.today');

      if (!todayEl) {
        return;
      }

      scroller.scrollToElement(todayEl);
      lastScrolledKey = scrollKey;
    },
    { flush: 'post', immediate: true }
  );
}

setupTodayAutoScroll(vacationScrollerRef, vacationForecastDays);
setupTodayAutoScroll(homeScrollerRef, homeForecastDays);

const maxForecastDays = computed(() =>
  props.isTripOver
    ? vacationForecastDays.value.length
    : Math.max(vacationForecastDays.value.length, homeForecastDays.value.length)
);

watch(
  maxForecastDays,
  (count) => {
    emit('forecast-days-change', count);
  },
  { immediate: true }
);

onMounted(() => {
  loadWeather();
  loadHomeWeather();
  loadRegionInfo();
});
</script>

<template>
  <section
    class="card weather-card"
    :class="{ 'is-in-grid': inGrid, 'is-customizing': customizing }"
  >
    <div v-if="customizing" class="tile-hide-anchor">
      <IconButton
        variant="danger"
        shape="circle"
        size="xs"
        :icon="ACTION_ICONS.minus"
        class="tile-hide-btn"
        title="Wetter-Widget ausblenden"
        aria-label="Wetter-Widget ausblenden"
        @pointerdown.stop
        @click.stop="emit('hide')"
      />
    </div>
    <div class="weather-header">
      <div class="weather-title-row">
        <h3><AppIcon :icon="ACTION_ICONS.sun" :size="16" group="actions" /> Wetter</h3>
        <SegmentedToggle
          v-if="customizing"
          class="weather-width-toggle"
          size="sm"
          auto-width
          :model-value="weatherWidth"
          :options="[...DASHBOARD_WEATHER_WIDTH_OPTIONS]"
          @update:model-value="(val) => emit('update:weatherWidth', val as DashboardWeatherWidth)"
        />
      </div>
      <div class="weather-header-body" :class="{ 'is-paused': customizing }">
        <template v-if="trip.lat != null && trip.lng != null">
          <p
            v-if="weatherLoading && !weatherDays"
            class="hint weather-loading-hint"
            role="status"
            aria-live="polite"
          >
            <LoadingSpinner size="sm" decorative />
            <span>Lädt …</span>
          </p>
          <Alert
            v-else-if="weatherError"
            variant="danger"
            size="sm"
            reportable
            :description="weatherError"
            error-context="Wetterdaten laden"
          />
          <template v-else>
            <!-- Nach Urlaubsende (isTripOver): Falls ein Heimatort mit Koordinaten
               hinterlegt ist, wird das heutige Wetter zuhause angezeigt (Nutzer:innen sind wieder
               daheim), und das Reiseziel-Wetter transparent als "Heute am Reiseziel" ausgewiesen.
               Vor/während des Urlaubs wird nur das Reiseziel transparent benannt. -->
            <DashboardWeatherTodayRow
              v-if="isTripOver && home && todayHomeWeather"
              :weather="todayHomeWeather"
              :label="`Heute ${homeLocationLabel}`"
              :icon="ACTION_ICONS.home"
              :alert="getDayAlert(todayHomeWeather)"
              @click="
                openWeatherDayDialog(todayHomeWeather, {
                  lat: home.lat,
                  lng: home.lng,
                  label: homeSpot?.title || 'Zuhause',
                  type: 'home',
                })
              "
            />

            <DashboardWeatherTodayRow
              v-if="todayWeather"
              :weather="todayWeather"
              :label="`Heute ${isTripOver ? overDestinationLabel : destinationLocationLabel}`"
              :icon="isTripOver ? ACTION_ICONS.vacation : undefined"
              :alert="getDayAlert(todayWeather)"
              @click="openWeatherDayDialog(todayWeather)"
            />
          </template>
        </template>
        <p v-else class="hint">
          Hinterlege beim Urlaub einen Maps-Link, um hier die Wettervorhersage für die Urlaubstage
          zu sehen.
        </p>
      </div>
    </div>

    <div
      v-if="
        trip.lat != null && trip.lng != null && !(weatherLoading && !weatherDays) && !weatherError
      "
      class="weather-section"
      :class="{ 'is-paused': customizing }"
    >
      <h4 class="weather-section-label">
        <AppIcon
          :icon="isTripOver ? ACTION_ICONS.sun : ACTION_ICONS.vacation"
          :size="14"
          group="actions"
        />
        {{ isTripOver ? 'Rückblick: Wetter im Urlaub' : 'Wetter im Urlaub' }}
      </h4>
      <p v-if="!trip.start_date" class="hint">
        Hinterlege einen Reisezeitraum beim Urlaub, um hier die Wettervorhersage für die Urlaubstage
        zu sehen.
      </p>
      <p v-else-if="!vacationForecastDays.length && !isTripOver" class="hint">
        Für die Urlaubstage liegt noch keine Vorhersage vor – Open-Meteo deckt nur die kommenden ~16
        Tage ab, schau kurz vorher nochmal vorbei.
      </p>
      <p v-else-if="!vacationForecastDays.length" class="hint">
        Für diesen Zeitraum sind keine Wetterdaten gespeichert.
      </p>
      <HorizontalScroller
        v-else
        ref="vacationScrollerRef"
        class="weather-days"
        prev-label="Urlaubswetter nach links scrollen"
        next-label="Urlaubswetter nach rechts scrollen"
      >
        <template v-for="(day, index) in vacationForecastDays" :key="day.date">
          <span
            v-if="index > 0 && isNewWeek(vacationForecastDays[index - 1]?.date, day.date)"
            class="weather-week-divider"
            aria-hidden="true"
          />
          <DashboardWeatherDayItem
            :day="day"
            :date-label="formatWeekdayDate(day.date)"
            :is-past="day.date < todayStr()"
            :is-today="day.date === todayStr()"
            :alert="getDayAlert(day)"
            @click="openWeatherDayDialog(day)"
          />
        </template>
      </HorizontalScroller>

      <p v-if="DEMO_MODE" class="weather-source static">
        Demo-Wetterdaten (keine echte Vorhersage)
      </p>
      <button
        v-else
        type="button"
        class="weather-source"
        @click="tripStore.requestEditTrip('settings')"
      >
        Quelle: Open-Meteo ({{ weatherModelLabel }}) · Anbieter wechseln
      </button>
    </div>

    <div v-if="!isTripOver" class="weather-section" :class="{ 'is-paused': customizing }">
      <h4 class="weather-section-label">
        <AppIcon :icon="ACTION_ICONS.home" :size="14" group="actions" /> Wetter zuhause
      </h4>
      <template v-if="home">
        <p v-if="homeWeatherLoading && !homeWeatherDays" class="hint">Lädt …</p>
        <Alert
          v-else-if="homeWeatherError"
          variant="danger"
          size="sm"
          reportable
          :description="homeWeatherError"
          error-context="Wetterdaten (Zuhause) laden"
        />
        <p v-else-if="!homeForecastDays.length" class="hint">
          Für
          {{
            uiSettings.showHomeWeatherFullTrip ? 'den Urlaubszeitraum' : 'die letzten Urlaubstage'
          }}
          liegt noch keine Vorhersage vor – Open-Meteo deckt nur die kommenden ~16 Tage ab, schau
          kurz vorher nochmal vorbei.
        </p>
        <HorizontalScroller
          v-else
          ref="homeScrollerRef"
          class="weather-days"
          prev-label="Wetter zuhause nach links scrollen"
          next-label="Wetter zuhause nach rechts scrollen"
        >
          <template v-for="(day, index) in homeForecastDays" :key="day.date">
            <span
              v-if="index > 0 && isNewWeek(homeForecastDays[index - 1]?.date, day.date)"
              class="weather-week-divider"
              aria-hidden="true"
            />
            <DashboardWeatherDayItem
              :day="day"
              :date-label="formatWeekdayDate(day.date)"
              :is-today="day.date === todayStr()"
              :alert="getDayAlert(day)"
              @click="
                openWeatherDayDialog(day, {
                  lat: home.lat,
                  lng: home.lng,
                  label: homeSpot?.title || 'Zuhause',
                  type: 'home',
                })
              "
            />
          </template>
        </HorizontalScroller>
      </template>
      <p v-else class="hint">
        Markiere in der Karte unter Spots einen Spot mit
        <AppIcon :icon="ACTION_ICONS.home" :size="13" group="actions" /> „Zuhause“, um hier
        zusätzlich das Wetter zuhause gegen Ende des Urlaubs zu sehen.
      </p>
    </div>

    <div
      v-if="
        (regionLoading && !regionInfo) ||
        regionError ||
        (regionInfo && (regionInfo.languages.length || regionInfo.currency || regionInfo.advisory))
      "
      class="weather-section"
      :class="{ 'is-paused': customizing }"
    >
      <h4 class="weather-section-label">
        <AppIcon :icon="ACTION_ICONS.region" :size="14" group="actions" /> Reiseregion
      </h4>
      <p v-if="regionLoading && !regionInfo" class="hint">Lädt …</p>
      <Alert
        v-else-if="regionError"
        variant="danger"
        size="sm"
        reportable
        :description="regionError"
        error-context="Regionsinfos laden"
      />
      <template v-else-if="regionInfo">
        <dl class="region-details">
          <DetailRow
            v-if="regionInfo.languages.length"
            label="Sprache"
            :icon="ACTION_ICONS.region"
            icon-group="actions"
          >
            {{ regionInfo.languages.join(', ') }}
          </DetailRow>
          <DetailRow
            v-if="regionInfo.currency"
            label="Währung"
            :icon="ACTION_ICONS.currency"
            icon-group="actions"
          >
            <span class="detail-chunk"
              >{{ regionInfo.currency.name }} ({{ regionInfo.currency.code }})</span
            >
            <span v-if="regionInfo.exchangeRate != null" class="detail-chunk">
              · <span class="nobr">1&nbsp;{{ regionInfo.currency.code }}</span> ≈
              <span class="nobr"
                >{{ regionInfo.exchangeRate.toFixed(2) }}&nbsp;{{ homeCurrency.currency }}</span
              >
            </span>
          </DetailRow>
          <DetailRow
            v-if="regionInfo.advisory"
            label="Sicherheit"
            :icon="
              regionInfo.advisory.score > 2.0 ? ACTION_ICONS.warning : ACTION_ICONS.shieldCheck
            "
            icon-group="actions"
          >
            {{ regionInfo.advisory.message }}
            <span class="region-advisory-score detail-chunk"
              >({{ regionInfo.advisory.score.toFixed(1) }}/5)</span
            >
          </DetailRow>
        </dl>
        <router-link
          v-if="regionShowsExchange"
          to="/settings?tab=trip#home-currency-settings"
          class="weather-source"
        >
          Quelle: {{ regionSourceParts.join(' · ') }} · Anbieter wechseln
        </router-link>
        <p v-else class="weather-source static">Quelle: {{ regionSourceParts.join(' · ') }}</p>
      </template>
    </div>
  </section>

  <WeatherDayDetailDialog
    v-model="weatherDayDialogOpen"
    :date="selectedWeatherDay?.date"
    :day="selectedWeatherDay"
    :lat="selectedWeatherLocation?.lat ?? trip.lat"
    :lng="selectedWeatherLocation?.lng ?? trip.lng"
    :location-label="selectedWeatherLocation?.label || destinationName || 'Reiseziel'"
    :vacation-day="selectedVacationDay"
    :vacation-lat="trip.lat"
    :vacation-lng="trip.lng"
    :vacation-location-label="destinationName || 'Reiseziel'"
    :vacation-days="allWeatherDays"
    :home-day="selectedHomeDay"
    :home-lat="home?.lat"
    :home-lng="home?.lng"
    :home-location-label="homeSpot?.title || 'Zuhause'"
    :home-days="homeWeatherDays || undefined"
    :initial-location="selectedWeatherLocationType"
    @navigate-day="(d) => (selectedWeatherDay = d)"
  />
</template>

<style lang="scss" scoped>
.weather-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
  margin-bottom: var(--space-xl);
  min-width: 0;
}

.weather-card.is-in-grid {
  margin-bottom: 0;
  height: 100%;
}

.weather-card.is-customizing {
  border-style: dashed;
  border-color: color-mix(in srgb, var(--color-primary) 55%, var(--color-border));
}

.weather-header {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.weather-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-sm);
}

.weather-card.is-customizing .weather-title-row {
  padding-right: var(--space-md);
}

.weather-header-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.weather-width-toggle {
  flex-shrink: 0;
}

.tile-hide-anchor {
  position: absolute;
  top: calc(-1 * var(--space-md));
  right: calc(-1 * var(--space-md));
  z-index: var(--z-card-elevated);
  border-radius: var(--radius-pill);
  box-shadow: 0 0 0 2px var(--color-surface);
}

.is-paused {
  pointer-events: none;
  user-select: none;
}

.weather-card h3 {
  display: flex;
  gap: var(--space-sm);
  align-items: center;
  margin: 0;
  color: var(--color-primary-dark);
  font-size: var(--font-size-lg);
  font-weight: 600;
  line-height: var(--line-height-tight);
}

.weather-section {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  padding-top: var(--space-md);
  @include divider-engraved('top');
}

.weather-section-label {
  display: flex;
  align-items: center;
  gap: var(--space-1-5);
  margin: 0;
  color: var(--color-text);
  font-size: var(--font-size-sm);
  font-weight: 600;
  line-height: var(--line-height-snug);
}

.region-details {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  column-gap: var(--space-sm);
  row-gap: var(--space-1-5);
  align-items: baseline;
  margin: 0;
}

.region-details :deep(.detail-row) {
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: subgrid;
  margin: 0;
}

.weather-card .hint {
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

.weather-days {
  --horizontal-scroller-gap: var(--space-sm);
  --horizontal-scroller-padding: var(--space-sm);
  margin: calc(-1 * var(--space-sm));
}

.weather-week-divider {
  flex: 0 0 auto;
  align-self: stretch;
  width: 1px;
  margin: var(--space-sm) var(--space-xs);
  background: var(--color-divider-groove);
  box-shadow: 1px 0 0 var(--color-divider-highlight);
  border-radius: var(--radius-pill);
}

.weather-source {
  align-self: flex-start;
  margin: 0;
  padding: 0;
  font-size: var(--font-size-xs);
  line-height: var(--line-height-snug);
  color: var(--color-text-muted);
  text-decoration: underline;
  text-decoration-style: dotted;
  text-align: left;
  background: none;
  border: none;
  cursor: pointer;
  font-family: inherit;
  word-break: break-word;
}

.weather-source:not(.static) {
  @include touch-target($expand: true);
}

.weather-source:hover {
  color: var(--color-primary-dark);
}

.weather-source:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
  outline-offset: var(--focus-ring-offset, 2px);
  box-shadow: var(--focus-ring-halo);
  border-radius: var(--radius-xs);
}

.weather-source.static {
  text-decoration: none;
  cursor: default;
}

.weather-source.static:hover {
  color: var(--color-text-muted);
}

.weather-loading-hint {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
}

.region-advisory-score {
  color: var(--color-text-muted);
  font-size: var(--font-size-xs);
}
</style>
