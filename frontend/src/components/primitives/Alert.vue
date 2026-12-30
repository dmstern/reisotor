<script setup lang="ts">
import { computed, useSlots } from 'vue';
import type { IconDef } from '../../utils/icon';
import { ACTION_ICONS } from '../../utils/actionIcons';
import AppIcon from '../AppIcon.vue';
import IconButton from './IconButton.vue';
import { useErrorNotifier, type CapturedError } from '../../composables/useErrorNotifier';

export type AlertVariant = 'info' | 'warning' | 'success' | 'danger' | 'neutral';

const props = withDefaults(
  defineProps<{
    variant?: AlertVariant;
    size?: 'sm' | 'md';
    title?: string;
    description?: string;
    icon?: IconDef | boolean;
    reportable?: boolean;
    errorDetails?: CapturedError | unknown;
    errorContext?: string;
    reportLabel?: string;
    actionsPlacement?: 'inline' | 'bottom';
    dismissible?: boolean;
    dismissLabel?: string;
  }>(),
  {
    variant: 'info',
    size: 'md',
    title: '',
    description: '',
    icon: true,
    reportable: false,
    errorDetails: undefined,
    errorContext: undefined,
    reportLabel: 'Fehlerdetails anzeigen & melden',
    actionsPlacement: 'inline',
    dismissible: false,
    dismissLabel: 'Hinweis schließen',
  }
);

const emit = defineEmits<{
  (e: 'dismiss'): void;
}>();

const slots = useSlots();
const isInteractiveButton = computed(
  () => props.reportable && !slots.actions && !props.dismissible
);

function handleReportClick() {
  if (!props.reportable) {
    return;
  }

  const target = props.errorDetails ?? (props.description || props.title || 'Unbekannter Fehler');
  useErrorNotifier().openErrorModal(
    target,
    props.errorContext ? { context: props.errorContext } : undefined
  );
}

const resolvedIcon = computed<IconDef | null>(() => {
  if (props.icon === false) {
    return null;
  }

  if (typeof props.icon === 'object') {
    return props.icon;
  }

  switch (props.variant) {
    case 'warning':
      return ACTION_ICONS.warning;
    case 'danger':
      return ACTION_ICONS.warning;
    case 'success':
      return ACTION_ICONS.done;
    case 'info':
      return ACTION_ICONS.info;
    case 'neutral':
    default:
      return null;
  }
});
</script>

<template>
  <button
    v-if="isInteractiveButton"
    type="button"
    class="alert alert--reportable"
    :class="[`alert--${variant}`, `alert--${size}`]"
    @click="handleReportClick"
  >
    <span class="alert__main">
      <slot name="icon">
        <span v-if="resolvedIcon" class="alert__icon">
          <AppIcon :icon="resolvedIcon" :size="size === 'sm' ? 15 : 18" group="actions" />
        </span>
      </slot>
      <span class="alert__content">
        <slot name="title">
          <strong v-if="title" class="alert__title">{{ title }}</strong>
        </slot>
        <span v-if="$slots.default || description" class="alert__desc">
          <slot>{{ description }}</slot>
        </span>
        <span class="alert__report-cta">
          <AppIcon :icon="ACTION_ICONS.comment" :size="13" group="actions" />
          <span>{{ reportLabel }}</span>
        </span>
      </span>
    </span>
  </button>

  <div
    v-else
    class="alert"
    :class="[
      `alert--${variant}`,
      `alert--${size}`,
      {
        'alert--actions-bottom': actionsPlacement === 'bottom',
        'alert--dismiss-top': dismissible && !$slots.actions,
      },
    ]"
    role="status"
  >
    <div class="alert__main">
      <slot name="icon">
        <span v-if="resolvedIcon" class="alert__icon">
          <AppIcon :icon="resolvedIcon" :size="size === 'sm' ? 15 : 18" group="actions" />
        </span>
      </slot>
      <div class="alert__content">
        <slot name="title">
          <strong v-if="title" class="alert__title">{{ title }}</strong>
        </slot>
        <div v-if="$slots.default || description" class="alert__desc">
          <slot>{{ description }}</slot>
        </div>
        <button
          v-if="reportable"
          type="button"
          class="alert__report-btn"
          @click="handleReportClick"
        >
          <AppIcon :icon="ACTION_ICONS.comment" :size="13" group="actions" />
          <span>{{ reportLabel }}</span>
        </button>
      </div>
    </div>
    <div
      v-if="$slots.actions || dismissible"
      class="alert__actions"
      :class="{ 'alert__actions--top': dismissible && !$slots.actions }"
    >
      <slot name="actions" />
      <IconButton
        v-if="dismissible"
        variant="ghost"
        size="xs"
        :icon="ACTION_ICONS.close"
        :title="dismissLabel"
        :aria-label="dismissLabel"
        class="alert__dismiss"
        @click="emit('dismiss')"
      />
    </div>
  </div>
</template>

<style lang="scss" scoped>
.alert {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  @include concentric-parent($radius: var(--radius-md), $inset: var(--space-sm), $border: 1px);
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease,
    color 0.15s ease;
  line-height: var(--line-height-snug);
  border: 1px solid var(--color-border-divider);
}

.alert--sm {
  padding: var(--space-1-5) 10px;
  font-size: var(--font-size-xs);
}

.alert--md {
  padding: 10px 14px;
  font-size: var(--font-size-sm);
}

.alert--sm.alert--dismiss-top {
  padding-right: var(--space-1-5);
}

.alert--md.alert--dismiss-top {
  padding-right: 10px;
}

.alert__main {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  flex: 1;
  min-width: 0;
}

.alert__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  margin-top: 1px;
}

.alert__content {
  display: flex;
  flex-direction: column;
  gap: var(--space-2xs);
  flex: 1;
  min-width: 0;
}

.alert__title {
  font-weight: 600;
  font-size: inherit;
  color: inherit;
  overflow-wrap: anywhere;
  word-break: break-word;
  text-wrap: pretty;
}

.alert__desc {
  color: inherit;
  line-height: var(--line-height-normal);
  overflow-wrap: anywhere;
  word-break: break-word;
  text-wrap: pretty;
}

.alert--reportable {
  width: 100%;
  max-width: 100%;
  min-width: 0;
  min-block-size: 44px;
  box-sizing: border-box;
  margin: 0;
  font-family: inherit;
  text-align: start;
  cursor: pointer;
}

.alert--reportable.alert--danger {
  border-color: color-mix(in srgb, var(--color-danger) 45%, transparent);
}

.alert--reportable.alert--danger:hover {
  border-color: var(--color-danger);
  background: color-mix(in srgb, var(--color-danger) 14%, var(--color-danger-tint));
}

.alert--reportable:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
  outline-offset: var(--focus-ring-offset, 2px);
  box-shadow: var(--focus-ring-halo);
}

.alert__report-cta,
.alert__report-btn {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  gap: var(--space-xs);
  margin-top: var(--space-2xs);
  font-weight: 600;
  font-size: inherit;
  color: inherit;
  text-decoration: underline;
  text-underline-offset: 2px;
  opacity: 0.92;
}

.alert__report-btn {
  background: transparent;
  border: none;
  padding: var(--space-2xs) 0;
  min-block-size: 32px;
  font-family: inherit;
  cursor: pointer;
}

.alert__actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-shrink: 0;
}

.alert__actions--top {
  align-self: flex-start;
}

.alert--actions-bottom {
  flex-direction: column;
  align-items: stretch;
  gap: var(--space-md);
}

.alert--actions-bottom .alert__actions {
  align-self: flex-start;
  flex-wrap: wrap;
}

/* Varianten – nutzen konsequent Design-Tokens für Light & Dark Mode */
.alert--warning {
  background: var(--color-warning-tint);
  border-color: var(--color-warning);
  color: var(--color-warning-dark);
}

.alert--warning .alert__icon {
  color: var(--color-warning);
}

.alert--danger {
  background: var(--color-danger-tint);
  border-color: var(--color-danger);
  color: var(--color-danger-dark);
}

.alert--danger .alert__icon {
  color: var(--color-danger);
}

.alert--success {
  background: color-mix(in srgb, var(--color-success) 12%, var(--color-surface));
  border-color: color-mix(in srgb, var(--color-success) 40%, transparent);
  color: var(--color-text);
}

.alert--success .alert__icon {
  color: var(--color-success);
}

.alert--info {
  background: var(--color-primary-tint);
  border-color: color-mix(in srgb, var(--color-primary) 35%, transparent);
  color: var(--color-text);
}

.alert--info .alert__icon {
  color: var(--color-primary);
}

.alert--neutral {
  background: var(--color-hover);
  border-color: var(--color-border-divider);
  color: var(--color-text-muted);
}

.alert--neutral .alert__icon {
  color: var(--color-text-muted);
}
</style>
