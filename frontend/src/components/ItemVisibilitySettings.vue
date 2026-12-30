<script setup lang="ts">
import { computed, useId } from 'vue';
import type { TrackVisibility } from '../api/types';
import { ACTION_ICONS } from '../utils/actionIcons';
import type { IconDef } from '../utils/icon';
import Alert from './primitives/Alert.vue';
import Badge from './primitives/Badge.vue';
import RadioCard from './primitives/RadioCard.vue';

// ItemVisibilitySettings.vue: Wiederverwendbare Berechtigungs- und Sichtbarkeits-Einstellung
// für Urlaubs-Objekte (Aufzeichnungen/Tracks, Spots, Touren etc.). Nutzt die Primitives
// RadioCard, Badge und Alert für einheitliche Farben, Abstände und Barrierefreiheit.

export interface ItemVisibilityOption {
  value: TrackVisibility;
  label: string;
  description: string;
  badge: string;
  icon: IconDef;
}

const props = withDefaults(
  defineProps<{
    modelValue: TrackVisibility;
    itemLabel?: string;
    disabled?: boolean;
    showHint?: boolean;
    modified?: boolean;
    allowPrivate?: boolean;
  }>(),
  {
    itemLabel: 'Aufzeichnung',
    disabled: false,
    showHint: true,
    modified: false,
    allowPrivate: true,
  }
);

const emit = defineEmits<{
  (e: 'update:modelValue', value: TrackVisibility): void;
  (e: 'change', value: TrackVisibility): void;
}>();

const groupName = `visibility-${useId()}`;

const options = computed<ItemVisibilityOption[]>(() => {
  const allOptions: ItemVisibilityOption[] = [
    {
      value: 'private',
      label: 'Nur für mich sichtbar',
      description: `Nur du kannst diese ${props.itemLabel} sehen und verwalten. Mitreisende haben keinen Zugriff darauf.`,
      badge: 'Privat',
      icon: ACTION_ICONS.private,
    },
    {
      value: 'shared',
      label: 'Für alle Mitreisenden sichtbar',
      description: `Alle Mitglieder dieses Urlaubs können diese ${props.itemLabel} auf der Karte und in Touren sehen.`,
      badge: 'Geteilt',
      icon: ACTION_ICONS.shared,
    },
    {
      value: 'guests',
      label: 'Auch für Gäste sichtbar',
      description: `Zusätzlich zur Reisegruppe können auch Gäste im Lesemodus diese ${props.itemLabel} auf der Karte und in Touren sehen.`,
      badge: 'Gäste',
      icon: ACTION_ICONS.guestVisible,
    },
  ];
  return props.allowPrivate ? allOptions : allOptions.filter((opt) => opt.value !== 'private');
});

function onSelect(val: unknown) {
  if (props.disabled || (val !== 'private' && val !== 'shared' && val !== 'guests')) {
    return;
  }

  if (!props.allowPrivate && val === 'private') {
    return;
  }

  if (props.modelValue === val) {
    return;
  }

  emit('update:modelValue', val);
  emit('change', val);
}
</script>

<template>
  <div
    class="visibility-settings"
    :class="{ 'is-modified': modified }"
    role="radiogroup"
    aria-label="Sichtbarkeit auswählen"
  >
    <div class="visibility-intro">
      <span class="visibility-intro-title">
        Sichtbarkeit in der Reisegruppe
        <span v-if="modified" class="modified-dot" title="Geändert" aria-label="Geändert" />
      </span>
      <p class="visibility-intro-desc">
        Lege fest, wer in deiner Reisegruppe Zugriff auf diese {{ itemLabel }} hat.
      </p>
    </div>

    <div class="visibility-cards">
      <RadioCard
        v-for="opt in options"
        :key="opt.value"
        :model-value="modelValue"
        :name="groupName"
        :value="opt.value"
        :label="opt.label"
        :description="opt.description"
        :icon="opt.icon"
        :disabled="disabled"
        :modified="modified && modelValue === opt.value"
        variant="card"
        radio-position="right"
        radio-size="sm"
        class="visibility-card"
        @update:model-value="onSelect"
      >
        <template #badge>
          <Badge :variant="modelValue === opt.value ? 'primary' : 'default'" size="sm">
            {{ opt.badge }}
          </Badge>
        </template>
      </RadioCard>
    </div>

    <Alert
      v-if="showHint && allowPrivate"
      variant="info"
      size="md"
      :icon="ACTION_ICONS.history"
      class="visibility-hint-alert"
    >
      Private Aufzeichnungen können jederzeit nachträglich für Mitreisende oder Gäste freigegeben
      werden.
    </Alert>
  </div>
</template>

<style scoped lang="scss">
.visibility-settings {
  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
}

.visibility-intro {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
}

.visibility-intro-title {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  font-size: var(--font-size-sm);
  font-weight: 600;
  color: var(--color-text);
}

.visibility-settings.is-modified .visibility-intro-title {
  color: var(--color-success-dark, var(--color-success));
}

.modified-dot {
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: var(--radius-pill);
  background-color: var(--color-success);
  flex-shrink: 0;
}

.visibility-intro-desc {
  margin: 0;
  font-size: var(--font-size-sm);
  color: var(--color-text-muted);
  line-height: var(--line-height-snug);
}

.visibility-cards {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
}

.visibility-hint-alert {
  padding: var(--space-lg);
}
</style>
