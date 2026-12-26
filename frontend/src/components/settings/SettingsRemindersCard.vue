<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { IconClock, IconCloudRain, IconMapPin } from '@tabler/icons-vue';
import Card from '../primitives/Card.vue';
import Checkbox from '../primitives/Checkbox.vue';
import CollapseTransition from '../primitives/CollapseTransition.vue';
import CollapsibleFieldset from '../primitives/CollapsibleFieldset.vue';
import Divider from '../primitives/Divider.vue';
import Input from '../primitives/Input.vue';
import Select from '../primitives/Select.vue';
import AppIcon from '../AppIcon.vue';
import SegmentedToggle from '../SegmentedToggle.vue';
import SettingsCardHeader from './SettingsCardHeader.vue';
import {
  DEFAULT_REMINDER_DAILY_TIME,
  DEFAULT_REMINDER_DEPARTURE_DAYS,
  DEFAULT_REMINDER_PACKING_DAYS,
  DEFAULT_REMINDER_SHOPPING_DAYS,
  DEFAULT_REMINDER_TIMED_OFFSETS,
  DEFAULT_REMINDER_WEATHER_LEAD_DAYS,
  REMINDER_CATEGORIES,
  useReminderSettingsStore,
} from '../../stores/reminderSettings';
import { SECTION_ICON_DEFS } from '../../utils/sectionIcons';
import type { IconDef } from '../../utils/icon';
import type { ReminderCategory, ReminderChannelConfig, ReminderMode } from '../../api/types';

const props = defineProps<{
  pushSupported: boolean;
  pushEnabled: boolean | null;
}>();

const reminderStore = useReminderSettingsStore();
const showChannels = ref(false);

const CLOCK_ICON: IconDef = { id: 'clock', emoji: '⏰', outline: IconClock };
const SPOT_ICON: IconDef = { id: 'map-pin', emoji: '📍', outline: IconMapPin };
const WEATHER_ICON: IconDef = { id: 'cloud-rain', emoji: '🌦️', outline: IconCloudRain };

const TIMED_OFFSET_OPTIONS: { minutes: number; label: string }[] = [
  { minutes: 15, label: '15 Min.' },
  { minutes: 30, label: '30 Min.' },
  { minutes: 60, label: '1 Std.' },
  { minutes: 120, label: '2 Std.' },
  { minutes: 1440, label: '1 Tag' },
];

const DEPARTURE_DAY_OPTIONS: { days: number; label: string }[] = [
  { days: 30, label: '30 Tage' },
  { days: 14, label: '14 Tage' },
  { days: 7, label: '7 Tage' },
  { days: 3, label: '3 Tage' },
  { days: 2, label: '2 Tage' },
  { days: 1, label: '1 Tag' },
  { days: 0, label: 'Abreisetag' },
];

const PRE_TRIP_MODE_OPTIONS: { value: ReminderMode; label: string }[] = [
  { value: 'smart', label: 'Smart (nach Reisedauer)' },
  { value: 'custom', label: 'Eigene Tage' },
];

const PRE_TRIP_DAY_OPTIONS: { days: number; label: string }[] = [
  { days: 14, label: '14 Tage' },
  { days: 10, label: '10 Tage' },
  { days: 7, label: '7 Tage' },
  { days: 5, label: '5 Tage' },
  { days: 4, label: '4 Tage' },
  { days: 3, label: '3 Tage' },
  { days: 2, label: '2 Tage' },
  { days: 1, label: '1 Tag' },
];

const WEATHER_LEAD_DAY_OPTIONS: { value: number; label: string }[] = [
  { value: 3, label: '3 Tage vor Abreise & während der Reise' },
  { value: 5, label: '5 Tage vor Abreise & während der Reise' },
  { value: 7, label: '7 Tage vor Abreise & während der Reise (Standard)' },
  { value: 10, label: '10 Tage vor Abreise & während der Reise' },
  { value: 14, label: '14 Tage vor Abreise & während der Reise' },
];

const REMINDER_CATEGORY_META: Record<ReminderCategory, { label: string; icon: IconDef }> = {
  departure: { label: 'Abreise-Countdown', icon: SECTION_ICON_DEFS.travel },
  todos: { label: 'Fällige ToDos', icon: SECTION_ICON_DEFS.todo },
  schedule: { label: 'Termine', icon: SECTION_ICON_DEFS.calendar },
  ideas: { label: 'Touren & Etappen', icon: SECTION_ICON_DEFS.excursions },
  spots: { label: 'Geplante Spots & Check-in/-out', icon: SPOT_ICON },
  packing: { label: 'Packliste', icon: SECTION_ICON_DEFS.packing },
  shopping: { label: 'Einkaufsliste', icon: SECTION_ICON_DEFS.shopping },
  weather: { label: 'Wetterhinweise', icon: WEATHER_ICON },
};

const dailyTime = computed(() => reminderStore.settings?.daily_time ?? DEFAULT_REMINDER_DAILY_TIME);
const timedOffsets = computed(
  () => reminderStore.settings?.timed_event_offsets ?? DEFAULT_REMINDER_TIMED_OFFSETS
);
const departureDays = computed(
  () => reminderStore.settings?.departure_days ?? DEFAULT_REMINDER_DEPARTURE_DAYS
);
const packingMode = computed<ReminderMode>(() => reminderStore.settings?.packing_mode ?? 'smart');
const packingDays = computed(
  () => reminderStore.settings?.packing_days ?? DEFAULT_REMINDER_PACKING_DAYS
);
const shoppingMode = computed<ReminderMode>(() => reminderStore.settings?.shopping_mode ?? 'smart');
const shoppingDays = computed(
  () => reminderStore.settings?.shopping_days ?? DEFAULT_REMINDER_SHOPPING_DAYS
);
const weatherLeadDays = computed(
  () => reminderStore.settings?.weather_lead_days ?? DEFAULT_REMINDER_WEATHER_LEAD_DAYS
);
const timezoneLabel = computed(() => reminderStore.settings?.timezone ?? 'Europe/Berlin');

function sameNumberSet(left: readonly number[], right: readonly number[]): boolean {
  if (left.length !== right.length) {
    return false;
  }

  const sortedLeft = [...left].sort((a, b) => a - b);
  const sortedRight = [...right].sort((a, b) => a - b);
  return sortedLeft.every((val, idx) => val === sortedRight[idx]);
}

const isDefault = computed(() => {
  const current = reminderStore.settings;

  if (!current) {
    return true;
  }

  const channelsDefault = REMINDER_CATEGORIES.every((category) => {
    const cfg = current.channels?.[category];
    return cfg && cfg.in_app === true && cfg.push === true && cfg.email === false;
  });

  return (
    current.daily_time === DEFAULT_REMINDER_DAILY_TIME &&
    Array.isArray(current.timed_event_offsets) &&
    sameNumberSet(current.timed_event_offsets, DEFAULT_REMINDER_TIMED_OFFSETS) &&
    Array.isArray(current.departure_days) &&
    sameNumberSet(current.departure_days, DEFAULT_REMINDER_DEPARTURE_DAYS) &&
    current.packing_mode === 'smart' &&
    Array.isArray(current.packing_days) &&
    sameNumberSet(current.packing_days, DEFAULT_REMINDER_PACKING_DAYS) &&
    current.shopping_mode === 'smart' &&
    Array.isArray(current.shopping_days) &&
    sameNumberSet(current.shopping_days, DEFAULT_REMINDER_SHOPPING_DAYS) &&
    current.weather_lead_days === DEFAULT_REMINDER_WEATHER_LEAD_DAYS &&
    channelsDefault
  );
});

async function onDailyTimeChange(value: string) {
  if (!/^\d{2}:\d{2}$/.test(value)) {
    return;
  }

  await reminderStore.update({ daily_time: value });
}

async function toggleTimedOffset(minutes: number) {
  const next = timedOffsets.value.includes(minutes)
    ? timedOffsets.value.filter((item) => item !== minutes)
    : [...timedOffsets.value, minutes];
  await reminderStore.update({ timed_event_offsets: next });
}

async function toggleDepartureDay(days: number) {
  const next = departureDays.value.includes(days)
    ? departureDays.value.filter((item) => item !== days)
    : [...departureDays.value, days];
  await reminderStore.update({ departure_days: next });
}

async function setPackingMode(mode: string) {
  if (mode !== 'smart' && mode !== 'custom') {
    return;
  }

  await reminderStore.update({ packing_mode: mode });
}

async function togglePackingDay(days: number) {
  const next = packingDays.value.includes(days)
    ? packingDays.value.filter((item) => item !== days)
    : [...packingDays.value, days];
  await reminderStore.update({ packing_days: next });
}

async function setShoppingMode(mode: string) {
  if (mode !== 'smart' && mode !== 'custom') {
    return;
  }

  await reminderStore.update({ shopping_mode: mode });
}

async function toggleShoppingDay(days: number) {
  const next = shoppingDays.value.includes(days)
    ? shoppingDays.value.filter((item) => item !== days)
    : [...shoppingDays.value, days];
  await reminderStore.update({ shopping_days: next });
}

async function onWeatherLeadDaysChange(value: string) {
  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed < 1) {
    return;
  }

  await reminderStore.update({ weather_lead_days: parsed });
}

function getChannelValue(
  category: ReminderCategory,
  channel: keyof ReminderChannelConfig
): boolean {
  const cfg = reminderStore.settings?.channels?.[category];

  if (!cfg) {
    return channel !== 'email';
  }

  return cfg[channel];
}

async function setChannel(
  category: ReminderCategory,
  channel: keyof ReminderChannelConfig,
  enabled: boolean
) {
  await reminderStore.update({
    channels: {
      [category]: { [channel]: enabled },
    },
  });
}

async function resetReminders() {
  await reminderStore.resetToDefaults();
}

onMounted(() => {
  reminderStore.load();
});
</script>

<template>
  <Card class="settings-reminders-card">
    <SettingsCardHeader
      title="Erinnerungen"
      :icon="CLOCK_ICON"
      show-reset
      :is-default="isDefault"
      :reset-title="isDefault ? 'Bereits auf Standard-Erinnerungen' : 'Auf Standard zurücksetzen'"
      @reset="resetReminders"
    />
    <p class="hint intro-hint">
      Persönliche Erinnerungen für fällige ToDos, Termine, Touren, geplante Spots, Unterkünfte und
      den Abreise-Countdown – getrennt von Aktivitäten anderer Mitreisender. Zeitzone:
      <strong>{{ timezoneLabel }}</strong>.
    </p>

    <div class="reminder-controls">
      <div class="reminder-field">
        <label for="reminder-daily-time" class="field-label time-field-label">
          <span>Tages-Briefing (Wunsch-Uhrzeit)</span>
          <span class="field-hint">
            Bündelt alle tagesbezogenen Erinnerungen eines Urlaubs in einer gemeinsamen Meldung.
          </span>
          <span class="time-input-wrap">
            <Input
              id="reminder-daily-time"
              type="time"
              :model-value="dailyTime"
              @update:model-value="onDailyTimeChange"
            />
          </span>
        </label>
      </div>

      <Divider spacing="md" />

      <div class="reminder-field">
        <span class="field-label">Vorlauf vor Uhrzeit-Events</span>
        <p class="field-hint">
          Zusätzliche Erinnerung vor Terminen, Tour-Abfahrten sowie Check-in/-out mit konkreter
          Uhrzeit (mehrere wählbar oder alle abwählen).
        </p>
        <div class="pill-group" role="group" aria-label="Vorlauf vor Uhrzeit-Events">
          <button
            v-for="opt in TIMED_OFFSET_OPTIONS"
            :key="opt.minutes"
            type="button"
            class="choice-pill"
            :class="{ 'is-active': timedOffsets.includes(opt.minutes) }"
            :aria-pressed="timedOffsets.includes(opt.minutes)"
            @click="toggleTimedOffset(opt.minutes)"
          >
            {{ opt.label }}
          </button>
        </div>
      </div>

      <Divider spacing="md" />

      <div class="reminder-field">
        <span class="field-label">Abreise-Countdown</span>
        <p class="field-hint">An welchen Tagen vor der Abreise erinnert werden soll.</p>
        <div class="pill-group" role="group" aria-label="Abreise-Countdown-Tage">
          <button
            v-for="opt in DEPARTURE_DAY_OPTIONS"
            :key="opt.days"
            type="button"
            class="choice-pill"
            :class="{ 'is-active': departureDays.includes(opt.days) }"
            :aria-pressed="departureDays.includes(opt.days)"
            @click="toggleDepartureDay(opt.days)"
          >
            {{ opt.label }}
          </button>
        </div>
      </div>

      <Divider spacing="md" />

      <div class="reminder-field pre-trip-section">
        <span class="field-label">Vorab-Erinnerungen vor der Abreise</span>
        <p class="field-hint">
          Passt die Vorlauf-Tage automatisch an die Reisedauer an oder nutzt deine eigene Auswahl.
          Erinnerungen entfallen automatisch, sobald alles eingepackt bzw. eingekauft ist.
        </p>

        <div class="pre-trip-block">
          <div class="pre-trip-row">
            <div class="pre-trip-meta">
              <AppIcon
                :icon="SECTION_ICON_DEFS.packing"
                group="navigation"
                :size="18"
                class="category-icon"
              />
              <span class="pre-trip-label">Packliste</span>
            </div>
            <SegmentedToggle
              :model-value="packingMode"
              :options="PRE_TRIP_MODE_OPTIONS"
              size="sm"
              auto-width
              @update:model-value="setPackingMode"
            />
          </div>
          <CollapseTransition>
            <div v-if="packingMode === 'custom'" class="pre-trip-days-collapse">
              <div class="pre-trip-days-inner">
                <div class="pill-group" role="group" aria-label="Packliste: Eigene Vorlauf-Tage">
                  <button
                    v-for="opt in PRE_TRIP_DAY_OPTIONS"
                    :key="`packing-${opt.days}`"
                    type="button"
                    class="choice-pill"
                    :class="{ 'is-active': packingDays.includes(opt.days) }"
                    :aria-pressed="packingDays.includes(opt.days)"
                    @click="togglePackingDay(opt.days)"
                  >
                    {{ opt.label }}
                  </button>
                </div>
              </div>
            </div>
          </CollapseTransition>
        </div>

        <div class="pre-trip-block">
          <div class="pre-trip-row">
            <div class="pre-trip-meta">
              <AppIcon
                :icon="SECTION_ICON_DEFS.shopping"
                group="navigation"
                :size="18"
                class="category-icon"
              />
              <span class="pre-trip-label">Einkäufe vor dem Urlaub</span>
            </div>
            <SegmentedToggle
              :model-value="shoppingMode"
              :options="PRE_TRIP_MODE_OPTIONS"
              size="sm"
              auto-width
              @update:model-value="setShoppingMode"
            />
          </div>
          <CollapseTransition>
            <div v-if="shoppingMode === 'custom'" class="pre-trip-days-collapse">
              <div class="pre-trip-days-inner">
                <div
                  class="pill-group"
                  role="group"
                  aria-label="Einkäufe vor dem Urlaub: Eigene Vorlauf-Tage"
                >
                  <button
                    v-for="opt in PRE_TRIP_DAY_OPTIONS"
                    :key="`shopping-${opt.days}`"
                    type="button"
                    class="choice-pill"
                    :class="{ 'is-active': shoppingDays.includes(opt.days) }"
                    :aria-pressed="shoppingDays.includes(opt.days)"
                    @click="toggleShoppingDay(opt.days)"
                  >
                    {{ opt.label }}
                  </button>
                </div>
              </div>
            </div>
          </CollapseTransition>
        </div>
      </div>

      <Divider spacing="md" />

      <div class="reminder-field">
        <label for="reminder-weather-lead-days" class="field-label time-field-label">
          <span>Wetter-Überwachung</span>
          <span class="field-hint">
            Meldet relevante Wetter-Umschwünge und neu auftretende Unwetter-Warnungen einmal täglich
            im Briefing.
          </span>
          <span class="weather-select-wrap">
            <Select
              id="reminder-weather-lead-days"
              :model-value="weatherLeadDays"
              :options="WEATHER_LEAD_DAY_OPTIONS"
              size="sm"
              @update:model-value="onWeatherLeadDaysChange"
            />
          </span>
        </label>
      </div>
    </div>

    <CollapsibleFieldset
      v-model="showChannels"
      label="Bereiche & Kanäle anpassen (In-App, Push & E-Mail)"
      class="reminder-channels-collapsible"
    >
      <div class="reminder-channels-table">
        <div class="channels-table-header">
          <span class="col-header-label">Bereich</span>
          <span class="col-header-channel">In-App</span>
          <span
            v-if="props.pushSupported"
            class="col-header-channel"
            :class="{ 'is-disabled': !props.pushEnabled }"
          >
            Push
          </span>
          <span class="col-header-channel">E-Mail</span>
        </div>
        <ul class="reminder-category-list">
          <li v-for="category in REMINDER_CATEGORIES" :key="category" class="reminder-category-row">
            <div class="category-info">
              <AppIcon
                :icon="REMINDER_CATEGORY_META[category].icon"
                group="navigation"
                :size="18"
                class="category-icon"
              />
              <span class="category-label">{{ REMINDER_CATEGORY_META[category].label }}</span>
            </div>
            <div class="category-channel">
              <Checkbox
                :id="`reminder-inapp-${category}`"
                :checked="getChannelValue(category, 'in_app')"
                :aria-label="`${REMINDER_CATEGORY_META[category].label}: In-App-Glocke`"
                @change="
                  setChannel(category, 'in_app', ($event.target as HTMLInputElement).checked)
                "
              />
            </div>
            <div
              v-if="props.pushSupported"
              class="category-channel"
              :class="{ 'is-disabled': !props.pushEnabled }"
            >
              <Checkbox
                :id="`reminder-push-${category}`"
                :checked="props.pushEnabled ? getChannelValue(category, 'push') : false"
                :disabled="!props.pushEnabled"
                :aria-label="`${REMINDER_CATEGORY_META[category].label}: Push ${!props.pushEnabled ? '(deaktiviert)' : ''}`"
                @change="setChannel(category, 'push', ($event.target as HTMLInputElement).checked)"
              />
            </div>
            <div class="category-channel">
              <Checkbox
                :id="`reminder-email-${category}`"
                :checked="getChannelValue(category, 'email')"
                :aria-label="`${REMINDER_CATEGORY_META[category].label}: E-Mail`"
                @change="setChannel(category, 'email', ($event.target as HTMLInputElement).checked)"
              />
            </div>
          </li>
        </ul>
      </div>
    </CollapsibleFieldset>

    <p v-if="reminderStore.error" class="hint error">
      {{ reminderStore.error }}
    </p>
  </Card>
</template>

<style lang="scss" scoped>
.hint {
  margin: 0 0 var(--space-lg);
  font-size: var(--font-size-sm);
  line-height: var(--line-height-normal);
}

.hint.error {
  margin: var(--space-md) 0 0;
  color: var(--color-danger);
}

.reminder-controls {
  display: flex;
  flex-direction: column;
}

.reminder-field {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
}

.field-label {
  font-weight: 600;
  font-size: var(--font-size-sm);
  color: var(--color-text);
}

.time-field-label {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
}

.field-hint {
  margin: 0 0 var(--space-xs);
  font-size: var(--font-size-xs);
  font-weight: 400;
  color: var(--color-text-muted);
  line-height: var(--line-height-normal);
}

.time-input-wrap {
  width: 100%;
  max-width: 180px;
}

.weather-select-wrap {
  width: 100%;
  max-width: 380px;
}

.pill-group {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-xs);
}

.choice-pill {
  padding: var(--space-1-5) var(--space-md);
  border-radius: var(--radius-pill);
  border: var(--border-width) solid var(--color-border);
  background: var(--color-surface);
  color: var(--color-text);
  font-family: inherit;
  font-size: var(--font-size-sm);
  font-weight: 500;
  cursor: pointer;
  transition:
    background var(--duration-fast, 0.15s) var(--ease-standard, ease),
    border-color var(--duration-fast, 0.15s) var(--ease-standard, ease),
    color var(--duration-fast, 0.15s) var(--ease-standard, ease);

  &:focus-visible {
    outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
    outline-offset: var(--focus-ring-offset, 2px);
  }
}

@include can-hover {
  .choice-pill:hover {
    background: var(--color-hover);
  }
}

.choice-pill.is-active {
  background: var(--color-primary-tint);
  border-color: var(--color-primary);
  color: var(--color-primary-dark);
  font-weight: 600;
}

.pre-trip-section {
  gap: var(--space-sm);
}

.pre-trip-block {
  display: flex;
  flex-direction: column;
}

.pre-trip-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--space-sm);
}

.pre-trip-meta {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.pre-trip-label {
  font-size: var(--font-size-sm);
  font-weight: 500;
  color: var(--color-text);
}

.pre-trip-days-inner {
  padding-top: var(--space-sm);
}

@include container-app-main-down('mobile') {
  .pre-trip-row {
    grid-template-columns: minmax(0, 1fr);
    justify-items: start;
  }
}

.reminder-channels-collapsible.collapsible-fieldset,
.reminder-channels-collapsible.collapsible-fieldset.is-closed {
  margin: var(--space-lg) 0 0;
}

.channels-table-header {
  display: flex;
  align-items: center;
  padding: var(--space-sm) 0;
  @include divider-engraved('bottom');
  font-weight: 600;
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.col-header-label {
  flex: 1;
  min-width: 0;
}

.col-header-channel {
  width: 56px;
  text-align: center;
  flex-shrink: 0;
  transition: opacity var(--duration-normal, 0.2s) var(--ease-standard, ease);
}

.col-header-channel.is-disabled {
  opacity: 0.45;
}

.reminder-category-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
}

.reminder-category-row {
  display: flex;
  align-items: center;
  padding: var(--space-sm) 0;
  @include divider-engraved-row;
  gap: var(--space-sm);
}

.category-info {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex: 1;
  min-width: 0;
}

.category-icon {
  flex-shrink: 0;
  color: var(--color-text-muted);
}

.category-label {
  overflow-wrap: break-word;
  min-width: 0;
  font-size: var(--font-size-sm);
}

.category-channel {
  width: 56px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  transition: opacity var(--duration-normal, 0.2s) var(--ease-standard, ease);
}

.category-channel.is-disabled {
  opacity: 0.45;
}
</style>
