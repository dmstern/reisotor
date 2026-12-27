<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { IconBell, IconBellOff, IconRotateClockwise } from '@tabler/icons-vue';
import AnimatedList from './primitives/AnimatedList.vue';
import Button from './primitives/Button.vue';
import IconButton from './primitives/IconButton.vue';
import Input from './primitives/Input.vue';
import PickerMenu from './primitives/PickerMenu.vue';
import Select from './primitives/Select.vue';
import AppIcon from './AppIcon.vue';
import {
  DEFAULT_REMINDER_DAILY_TIME,
  DEFAULT_REMINDER_TIMED_OFFSETS,
  useReminderSettingsStore,
} from '../stores/reminderSettings';
import { useEntityRemindersStore } from '../stores/entityReminders';
import { ACTION_ICONS } from '../utils/actionIcons';
import { observePopoverPosition, type PopoverPositionResult } from '../utils/popoverPosition';
import type { IconDef } from '../utils/icon';
import type { EntityReminderDomain, EntityReminderRule } from '../api/types';

const MAX_ENTITY_REMINDERS = 5;
const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 1440;
const SUGGESTED_OFFSET_MINUTES = [60, 180, 30, 1440, 15] as const;
const SUGGESTED_DAYS_BEFORE = [1, 0, 2, 3, 7] as const;
const POPOVER_WIDTH_PX = 352;
const POPOVER_HEIGHT_PX = 160;
const POPOVER_Z_INDEX = 1101;
const POPOVER_BACKDROP_Z_INDEX = 1100;
const TRIGGER_ICON_SIZE_XS = 14;
const TRIGGER_ICON_SIZE_SM = 18;
const TRIGGER_ICON_SIZE_MD = 20;

const BELL_ICON: IconDef = { id: 'bell', emoji: '🔔', outline: IconBell };
const BELL_OFF_ICON: IconDef = { id: 'bell-off', emoji: '🔕', outline: IconBellOff };
const RESET_ICON: IconDef = { id: 'rotate-clockwise', emoji: '↺', outline: IconRotateClockwise };

const OFFSET_MINUTE_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: 'Zur Startzeit' },
  { value: 15, label: '15 Min. vorher' },
  { value: 30, label: '30 Min. vorher' },
  { value: 60, label: '1 Std. vorher' },
  { value: 120, label: '2 Std. vorher' },
  { value: 180, label: '3 Std. vorher' },
  { value: 360, label: '6 Std. vorher' },
  { value: 720, label: '12 Std. vorher' },
  { value: 1440, label: '1 Tag vorher' },
];

const DAY_OFFSET_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: 'Am selben Tag' },
  { value: 1, label: '1 Tag vorher' },
  { value: 2, label: '2 Tage vorher' },
  { value: 3, label: '3 Tage vorher' },
  { value: 5, label: '5 Tage vorher' },
  { value: 7, label: '7 Tage vorher' },
  { value: 14, label: '14 Tage vorher' },
];

const props = withDefaults(
  defineProps<{
    tripId: number;
    domain: EntityReminderDomain;
    entityId?: number | null;
    hasTime?: boolean;
    hasDate?: boolean;
    modelValue?: EntityReminderRule[] | null;
    size?: 'xs' | 'sm' | 'md';
    align?: 'left' | 'right';
  }>(),
  {
    entityId: null,
    hasTime: false,
    hasDate: true,
    modelValue: undefined,
    size: 'xs',
    align: 'left',
  }
);

const emit = defineEmits<{
  (e: 'update:modelValue', value: EntityReminderRule[] | null): void;
}>();

const reminderSettingsStore = useReminderSettingsStore();
const entityRemindersStore = useEntityRemindersStore();

const popoverOpen = ref(false);
const triggerRef = ref<InstanceType<typeof Button> | null>(null);
const menuRef = ref<InstanceType<typeof PickerMenu> | null>(null);
const popoverStyle = ref<PopoverPositionResult>({
  top: '0px',
  left: '0px',
  maxHeight: '420px',
});
let stopPositionObserver: (() => void) | null = null;

const isPersistedMode = computed(
  () => typeof props.entityId === 'number' && Number.isInteger(props.entityId) && props.entityId > 0
);

onMounted(() => {
  if (!reminderSettingsStore.settings && !reminderSettingsStore.loading) {
    void reminderSettingsStore.load();
  }

  if (isPersistedMode.value && props.tripId > 0) {
    void entityRemindersStore.ensureLoaded(props.tripId);
  }
});

watch(
  () => [props.tripId, props.entityId] as const,
  ([tripId, entityId]) => {
    if (typeof entityId === 'number' && entityId > 0 && tripId > 0) {
      void entityRemindersStore.ensureLoaded(tripId);
    }
  }
);

function startPopoverPositioning() {
  stopPositionObserver?.();
  stopPositionObserver = observePopoverPosition({
    getTrigger: () => (triggerRef.value?.$el as HTMLElement | null) ?? null,
    getMenu: () => menuRef.value?.el ?? null,
    menuWidth: POPOVER_WIDTH_PX,
    menuHeight: POPOVER_HEIGHT_PX,
    placement: 'auto',
    align: props.align,
    onUpdate: (coords) => {
      popoverStyle.value = coords;
    },
  });
}

function stopPopoverPositioning() {
  stopPositionObserver?.();
  stopPositionObserver = null;
}

function togglePopover() {
  if (popoverOpen.value) {
    closePopover();
    return;
  }

  popoverOpen.value = true;
  nextTick(() => {
    if (popoverOpen.value) {
      startPopoverPositioning();
    }
  });
}

function closePopover() {
  popoverOpen.value = false;
  stopPopoverPositioning();
}

onBeforeUnmount(() => {
  stopPopoverPositioning();
});

const currentOverride = computed<EntityReminderRule[] | null>(() => {
  if (isPersistedMode.value) {
    const found = entityRemindersStore.getOverride(props.tripId, props.domain, props.entityId!);
    return found === undefined ? null : found;
  }

  return props.modelValue ?? null;
});

const mode = computed<'default' | 'muted' | 'custom'>(() => {
  if (currentOverride.value === null) {
    return 'default';
  }

  if (currentOverride.value.length === 0) {
    return 'muted';
  }

  return 'custom';
});

const customRules = computed<EntityReminderRule[]>(() =>
  mode.value === 'custom' && currentOverride.value ? currentOverride.value : []
);

function formatOffsetShort(minutes: number): string {
  if (minutes === 0) {
    return 'zur Startzeit';
  }

  if (minutes % MINUTES_PER_DAY === 0) {
    const days = minutes / MINUTES_PER_DAY;
    return days === 1 ? '1 Tag vorher' : `${days} Tage vorher`;
  }

  if (minutes % MINUTES_PER_HOUR === 0) {
    const hours = minutes / MINUTES_PER_HOUR;
    return hours === 1 ? '1 Std. vorher' : `${hours} Std. vorher`;
  }

  return `${minutes} Min. vorher`;
}

const globalSummary = computed(() => {
  const settings = reminderSettingsStore.settings;
  const channel = settings?.channels?.[props.domain];

  if (channel && !channel.in_app && !channel.push && !channel.email) {
    return 'Standard: Erinnerungen für diesen Bereich deaktiviert';
  }

  const dailyTime = settings?.daily_time ?? DEFAULT_REMINDER_DAILY_TIME;
  const offsets = Array.isArray(settings?.timed_event_offsets)
    ? settings.timed_event_offsets
    : DEFAULT_REMINDER_TIMED_OFFSETS;

  if (props.hasTime && offsets.length > 0) {
    const offsetText = [...offsets]
      .sort((a, b) => b - a)
      .map(formatOffsetShort)
      .join(', ');
    return `Standard: Tages-Briefing (${dailyTime}) + ${offsetText}`;
  }

  return `Standard: Tages-Briefing (${dailyTime})`;
});

const triggerTitle = computed(() => {
  if (!props.hasDate) {
    return 'Persönliche Erinnerungen (ab Datum aktiv)';
  }

  if (mode.value === 'muted') {
    return 'Persönliche Erinnerungen: Stummgeschaltet';
  }

  if (mode.value === 'custom') {
    const countText =
      customRules.value.length === 1
        ? '1 eigene Regel'
        : `${customRules.value.length} eigene Regeln`;
    return `Persönliche Erinnerungen: ${countText}`;
  }

  return `Persönliche Erinnerungen (${globalSummary.value})`;
});

const triggerIconSize = computed(() => {
  if (props.size === 'xs') {
    return TRIGGER_ICON_SIZE_XS;
  }

  if (props.size === 'sm') {
    return TRIGGER_ICON_SIZE_SM;
  }

  return TRIGGER_ICON_SIZE_MD;
});

const canAddRule = computed(() => customRules.value.length < MAX_ENTITY_REMINDERS);

function ruleTypeOptions(rule: EntityReminderRule): { value: string; label: string }[] {
  if (props.hasTime || rule.type === 'offset_minutes') {
    return [
      { value: 'offset_minutes', label: 'Vor Uhrzeit' },
      { value: 'day_offset_time', label: 'Tag & Uhrzeit' },
    ];
  }

  return [{ value: 'day_offset_time', label: 'Tag & Uhrzeit' }];
}

function buildInitialRule(): EntityReminderRule {
  if (props.hasTime) {
    return { type: 'offset_minutes', minutes: 60 };
  }

  const defaultTime = reminderSettingsStore.settings?.daily_time ?? DEFAULT_REMINDER_DAILY_TIME;
  return { type: 'day_offset_time', days_before: 1, time: defaultTime };
}

function buildNextAdditionalRule(existing: EntityReminderRule[]): EntityReminderRule {
  const defaultTime = reminderSettingsStore.settings?.daily_time ?? DEFAULT_REMINDER_DAILY_TIME;

  if (props.hasTime) {
    const usedOffsets = new Set(
      existing
        .filter(
          (rule): rule is { type: 'offset_minutes'; minutes: number } =>
            rule.type === 'offset_minutes'
        )
        .map((rule) => rule.minutes)
    );

    for (const candidate of SUGGESTED_OFFSET_MINUTES) {
      if (!usedOffsets.has(candidate)) {
        return { type: 'offset_minutes', minutes: candidate };
      }
    }
  }

  const usedDays = new Set(
    existing
      .filter(
        (rule): rule is { type: 'day_offset_time'; days_before: number; time: string } =>
          rule.type === 'day_offset_time'
      )
      .map((rule) => rule.days_before)
  );

  for (const day of SUGGESTED_DAYS_BEFORE) {
    if (!usedDays.has(day)) {
      return { type: 'day_offset_time', days_before: day, time: defaultTime };
    }
  }

  return { type: 'day_offset_time', days_before: 1, time: defaultTime };
}

function commitRules(next: EntityReminderRule[] | null) {
  if (isPersistedMode.value) {
    if (next === null) {
      void entityRemindersStore.resetToDefault(props.tripId, props.domain, props.entityId!);
    } else {
      void entityRemindersStore.setReminders(props.tripId, props.domain, props.entityId!, next);
    }

    return;
  }

  emit('update:modelValue', next);
}

function startCustomize() {
  commitRules([buildInitialRule()]);
}

function mute() {
  commitRules([]);
}

function resetToDefault() {
  commitRules(null);
}

function addRule() {
  if (!canAddRule.value) {
    return;
  }

  commitRules([...customRules.value, buildNextAdditionalRule(customRules.value)]);
}

function removeRule(index: number) {
  const next = customRules.value.filter((_, idx) => idx !== index);

  if (next.length === 0) {
    resetToDefault();
    return;
  }

  commitRules(next);
}

function changeRuleType(index: number, newType: string) {
  const defaultTime = reminderSettingsStore.settings?.daily_time ?? DEFAULT_REMINDER_DAILY_TIME;
  const next = customRules.value.map((rule, idx) => {
    if (idx !== index) {
      return rule;
    }

    if (newType === 'offset_minutes') {
      return { type: 'offset_minutes', minutes: 60 } as EntityReminderRule;
    }

    return { type: 'day_offset_time', days_before: 1, time: defaultTime } as EntityReminderRule;
  });

  commitRules(next);
}

function changeOffsetMinutes(index: number, rawValue: string) {
  const minutes = Number(rawValue);

  if (!Number.isInteger(minutes) || minutes < 0) {
    return;
  }

  const next = customRules.value.map((rule, idx) =>
    idx === index ? ({ type: 'offset_minutes', minutes } as EntityReminderRule) : rule
  );
  commitRules(next);
}

function changeDaysBefore(index: number, rawValue: string) {
  const daysBefore = Number(rawValue);

  if (!Number.isInteger(daysBefore) || daysBefore < 0) {
    return;
  }

  const next = customRules.value.map((rule, idx) => {
    if (idx !== index || rule.type !== 'day_offset_time') {
      return rule;
    }

    return { ...rule, days_before: daysBefore };
  });
  commitRules(next);
}

function changeRuleTime(index: number, rawValue: string) {
  if (!/^\d{2}:\d{2}$/.test(rawValue)) {
    return;
  }

  const next = customRules.value.map((rule, idx) => {
    if (idx !== index || rule.type !== 'day_offset_time') {
      return rule;
    }

    return { ...rule, time: rawValue };
  });
  commitRules(next);
}

function ruleKey(rule: EntityReminderRule, index: number): string {
  if (rule.type === 'offset_minutes') {
    return `offset-${index}-${rule.minutes}`;
  }

  return `day-${index}-${rule.days_before}-${rule.time}`;
}
</script>

<template>
  <span class="entity-reminders-popover-wrap">
    <Button
      ref="triggerRef"
      type="button"
      variant="ghost"
      shape="circle"
      :size="size"
      :active="popoverOpen"
      class="entity-reminders-trigger"
      :class="{
        'is-custom': mode === 'custom',
        'is-muted': mode === 'muted',
      }"
      :title="triggerTitle"
      :aria-label="triggerTitle"
      :aria-expanded="popoverOpen"
      aria-haspopup="dialog"
      data-testid="entity-reminders-trigger"
      @click.stop="togglePopover"
    >
      <span class="entity-reminders-trigger__icon-wrap">
        <AppIcon
          :icon="mode === 'muted' ? BELL_OFF_ICON : BELL_ICON"
          group="actions"
          :size="triggerIconSize"
        />
        <span v-if="mode === 'custom'" class="entity-reminders-trigger__dot" aria-hidden="true" />
      </span>
    </Button>

    <Teleport to="body">
      <PickerMenu
        ref="menuRef"
        :open="popoverOpen"
        class="entity-reminders-popover-menu"
        role="dialog"
        aria-label="Persönliche Erinnerungen"
        :style="popoverStyle"
        :z-index="POPOVER_Z_INDEX"
        :backdrop-z-index="POPOVER_BACKDROP_Z_INDEX"
        @close="closePopover"
      >
        <div class="entity-reminders-panel" data-testid="entity-reminders-control">
          <div class="entity-reminders-panel__header">
            <span class="entity-reminders-panel__title">
              <AppIcon
                :icon="mode === 'muted' ? BELL_OFF_ICON : BELL_ICON"
                group="actions"
                :size="15"
              />
              <span>Persönliche Erinnerungen</span>
            </span>
            <span class="entity-reminders__privacy-hint">Nur für dich</span>
          </div>

          <p v-if="!hasDate" class="entity-reminders__hint">
            Sobald ein Datum gesetzt ist, greifen deine Erinnerungen für dieses Element.
          </p>

          <template v-else-if="mode === 'default'">
            <p class="entity-reminders__summary" data-testid="entity-reminders-summary">
              {{ globalSummary }}
            </p>
            <div class="entity-reminders__actions">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                :icon="ACTION_ICONS.edit"
                data-testid="entity-reminders-customize"
                @click="startCustomize"
              >
                Anpassen
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                :icon="BELL_OFF_ICON"
                data-testid="entity-reminders-mute"
                @click="mute"
              >
                Stummschalten
              </Button>
            </div>
          </template>

          <template v-else-if="mode === 'muted'">
            <p
              class="entity-reminders__summary entity-reminders__summary--muted"
              data-testid="entity-reminders-muted"
            >
              Für dich stummgeschaltet
            </p>
            <div class="entity-reminders__actions">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                :icon="ACTION_ICONS.edit"
                data-testid="entity-reminders-customize"
                @click="startCustomize"
              >
                Anpassen
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                :icon="RESET_ICON"
                data-testid="entity-reminders-reset"
                @click="resetToDefault"
              >
                Standard
              </Button>
            </div>
          </template>

          <template v-else>
            <AnimatedList tag="div" class="entity-reminders__list" :animate-height="true">
              <div
                v-for="(rule, index) in customRules"
                :key="ruleKey(rule, index)"
                class="entity-reminders__row"
                data-testid="entity-reminder-row"
              >
                <Select
                  class="entity-reminders__type-select"
                  size="sm"
                  :model-value="rule.type"
                  :options="ruleTypeOptions(rule)"
                  aria-label="Erinnerungstyp"
                  @update:model-value="(val) => changeRuleType(index, val)"
                />

                <Select
                  v-if="rule.type === 'offset_minutes'"
                  class="entity-reminders__value-select"
                  size="sm"
                  :model-value="rule.minutes"
                  :options="OFFSET_MINUTE_OPTIONS"
                  aria-label="Vorlaufzeit"
                  @update:model-value="(val) => changeOffsetMinutes(index, val)"
                />

                <template v-else>
                  <Select
                    class="entity-reminders__value-select"
                    size="sm"
                    :model-value="rule.days_before"
                    :options="DAY_OFFSET_OPTIONS"
                    aria-label="Tage vorher"
                    @update:model-value="(val) => changeDaysBefore(index, val)"
                  />
                  <Input
                    class="entity-reminders__time-input"
                    type="time"
                    size="sm"
                    :model-value="rule.time"
                    aria-label="Erinnerungsuhrzeit"
                    @update:model-value="(val) => changeRuleTime(index, val)"
                  />
                </template>

                <IconButton
                  type="button"
                  variant="ghost"
                  size="xs"
                  :icon="ACTION_ICONS.delete"
                  aria-label="Erinnerung entfernen"
                  data-testid="entity-reminder-remove"
                  @click="removeRule(index)"
                />
              </div>
            </AnimatedList>

            <div class="entity-reminders__footer">
              <Button
                v-if="canAddRule"
                type="button"
                variant="secondary"
                size="sm"
                :icon="ACTION_ICONS.add"
                data-testid="entity-reminders-add"
                @click="addRule"
              >
                Hinzufügen
              </Button>
              <div class="entity-reminders__footer-secondary">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  :icon="BELL_OFF_ICON"
                  data-testid="entity-reminders-mute"
                  @click="mute"
                >
                  Stumm
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  :icon="RESET_ICON"
                  data-testid="entity-reminders-reset"
                  @click="resetToDefault"
                >
                  Standard
                </Button>
              </div>
            </div>
          </template>
        </div>
      </PickerMenu>
    </Teleport>
  </span>
</template>

<style scoped lang="scss">
.entity-reminders-popover-wrap {
  display: inline-flex;
  align-items: center;
  line-height: var(--line-height-none);
  flex-shrink: 0;
}

.entity-reminders-trigger.btn:where(
    :not(.is-active):not(.is-custom):not(:hover):not(:focus-visible)
  ) {
  color: var(--color-text-muted);
}

.entity-reminders-trigger.is-custom.btn {
  color: var(--color-primary);
}

.entity-reminders-trigger.is-muted.btn {
  opacity: 0.65;
}

.entity-reminders-trigger__icon-wrap {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.entity-reminders-trigger__dot {
  position: absolute;
  top: -2px;
  right: -2px;
  width: 6px;
  height: 6px;
  border-radius: var(--radius-pill);
  background: var(--color-primary);
}

:global(.entity-reminders-popover-menu.picker-menu) {
  width: min(352px, calc(100vw - 24px));
  max-width: calc(100vw - 24px);
  padding: var(--space-3);
}

:global(.entity-reminders-panel) {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

:global(.entity-reminders-panel__header) {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

:global(.entity-reminders-panel__title) {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1-5, 0.375rem);
  font-size: var(--font-size-sm);
  font-weight: 600;
  color: var(--color-text);
}

:global(.entity-reminders-panel .entity-reminders__privacy-hint) {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  white-space: nowrap;
}

:global(.entity-reminders-panel .entity-reminders__hint),
:global(.entity-reminders-panel .entity-reminders__summary) {
  margin: 0;
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  line-height: var(--line-height-snug);
}

:global(.entity-reminders-panel .entity-reminders__summary--muted) {
  font-style: italic;
}

:global(.entity-reminders-panel .entity-reminders__actions) {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1-5, 0.375rem);
}

:global(.entity-reminders-panel .entity-reminders__list) {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

:global(.entity-reminders-panel .entity-reminders__row) {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1-5, 0.375rem);
}

:global(.entity-reminders-panel .entity-reminders__type-select) {
  flex: 1 1 7.5rem;
  min-width: 7rem;
}

:global(.entity-reminders-panel .entity-reminders__value-select) {
  flex: 1 1 8.5rem;
  min-width: 7.5rem;
}

:global(.entity-reminders-panel .entity-reminders__time-input) {
  width: 6.75rem;
  flex: 0 0 auto;
}

:global(.entity-reminders-panel .entity-reminders__footer) {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-1-5, 0.375rem);
  padding-top: var(--space-1);
}

:global(.entity-reminders-panel .entity-reminders__footer-secondary) {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1);
}
</style>
