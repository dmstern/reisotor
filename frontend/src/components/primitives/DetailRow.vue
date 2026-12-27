<script setup lang="ts">
import { computed } from 'vue';
import { FORM_FIELD_ICONS, type FormFieldIconKey } from '../../utils/formFieldIcons';
import type { IconDef } from '../../utils/icon';
import type { IconGroup } from '../../stores/iconStyle';
import AppIcon from '../AppIcon.vue';

const props = withDefaults(
  defineProps<{
    label?: string;
    icon?: FormFieldIconKey | IconDef;
    iconGroup?: IconGroup;
    tag?: string;
  }>(),
  {
    label: '',
    icon: undefined,
    iconGroup: 'formFields',
    tag: 'div',
  }
);

const resolvedIcon = computed<IconDef | undefined>(() => {
  if (!props.icon) {
    return undefined;
  }

  return typeof props.icon === 'string' ? FORM_FIELD_ICONS[props.icon] : props.icon;
});
</script>

<template>
  <component :is="tag" class="detail-row">
    <slot name="label">
      <dt v-if="label || resolvedIcon" class="detail-row__label">
        <AppIcon
          v-if="resolvedIcon"
          :icon="resolvedIcon"
          :size="13"
          :group="iconGroup"
          class="detail-row__icon"
        /><span v-if="label" class="detail-row__label-text">{{ label }}</span>
      </dt>
    </slot>
    <dd
      class="detail-row__value"
      :class="{ 'detail-row__value--with-actions': Boolean($slots.actions) }"
    >
      <template v-if="$slots.actions">
        <span class="detail-row__content">
          <slot />
        </span>
        <span class="detail-row__actions">
          <slot name="actions" />
        </span>
      </template>
      <slot v-else />
    </dd>
  </component>
</template>

<style scoped>
.detail-row {
  margin: 0 0 var(--space-2);
  font-size: var(--font-size-sm);
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: baseline;
  column-gap: var(--space-sm);
  row-gap: var(--space-2xs);
  overflow-wrap: break-word;
  min-width: 0;
}

.detail-row__label {
  margin: 0;
  font-size: var(--font-size-xs);
  font-weight: 600;
  line-height: var(--line-height-snug);
  color: var(--color-text-muted);
  text-transform: uppercase;
  letter-spacing: 0.02em;
  white-space: nowrap;
}

.detail-row__icon {
  vertical-align: -2px;
}

.detail-row__icon + .detail-row__label-text {
  margin-left: var(--space-xs);
}

.detail-row__value {
  margin: 0;
  min-width: 0;
  line-height: var(--line-height-snug);
  color: var(--color-text);
  overflow-wrap: break-word;
}

.detail-row__value :deep(.detail-chunk) {
  display: inline-block;
  max-width: 100%;
}

.detail-row__value--with-actions {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-sm);
}

.detail-row__content {
  flex: 1 1 auto;
  min-width: 0;
  overflow-wrap: break-word;
}

.detail-row__actions {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--space-1);
  flex-shrink: 0;
  min-height: calc(var(--font-size-sm) * var(--line-height-snug));
}

.detail-row__actions :deep(.copy-btn--sm) {
  margin-left: 0;
  margin-block: -2px;
}

.detail-row__actions :deep(.entity-reminders-popover-wrap) {
  display: inline-flex;
  align-items: center;
}

.detail-row__actions :deep(.entity-reminders-trigger) {
  width: 22px;
  height: 22px;
  min-width: 22px;
  min-height: 22px;
  margin-block: -2px;
}
</style>
