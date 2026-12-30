<script setup lang="ts">
import { computed } from 'vue';
import type { IconDef } from '../../utils/icon';
import type { IconGroup } from '../../stores/iconStyle';
import { ACTION_ICONS } from '../../utils/actionIcons';
import AppIcon from '../AppIcon.vue';
import Button from './Button.vue';

export interface QuickRecommendationItem {
  key: string;
  label: string;
  reason?: string;
  icon: IconDef;
  iconGroup?: IconGroup;
  accepted: boolean;
}

const props = withDefaults(
  defineProps<{
    title: string;
    items: QuickRecommendationItem[];
    ariaLabel?: string;
  }>(),
  {
    ariaLabel: 'Smarte Empfehlungen',
  }
);

const emit = defineEmits<{
  (e: 'toggle', key: string): void;
  (e: 'dismiss', key: string): void;
  (e: 'accept-all'): void;
}>();

const unacceptedCount = computed(() => props.items.filter((item) => !item.accepted).length);
</script>

<template>
  <section v-if="items.length > 0" class="quick-rec-bar" :aria-label="ariaLabel">
    <div class="quick-rec-bar__header">
      <span class="quick-rec-bar__title">
        <AppIcon
          :icon="ACTION_ICONS.sparkles"
          :size="15"
          group="actions"
          class="quick-rec-bar__title-icon"
        />
        <span>{{ title }}</span>
      </span>
      <Button
        v-if="unacceptedCount > 0"
        type="button"
        variant="ghost"
        size="sm"
        :icon="ACTION_ICONS.check"
        class="quick-rec-bar__accept-all"
        @click="emit('accept-all')"
      >
        {{ unacceptedCount > 1 ? `Alle ${unacceptedCount} übernehmen` : 'Übernehmen' }}
      </Button>
    </div>

    <div class="quick-rec-bar__pills">
      <div
        v-for="item in items"
        :key="item.key"
        class="quick-rec-pill"
        :class="item.accepted ? 'is-accepted' : 'has-dismiss'"
      >
        <button
          type="button"
          class="quick-rec-pill__main"
          :aria-pressed="item.accepted"
          :title="item.reason ? `${item.label} (${item.reason})` : item.label"
          @click="emit('toggle', item.key)"
        >
          <AppIcon
            :icon="item.accepted ? ACTION_ICONS.check : item.icon"
            :size="14"
            :group="item.accepted ? 'actions' : (item.iconGroup ?? 'navigation')"
            class="quick-rec-pill__icon"
          />
          <span class="quick-rec-pill__label">{{ item.label }}</span>
          <span v-if="item.reason" class="quick-rec-pill__reason">{{ item.reason }}</span>
        </button>
        <button
          v-if="!item.accepted"
          type="button"
          class="quick-rec-pill__dismiss"
          :aria-label="`Vorschlag ${item.label} ablehnen`"
          title="Vorschlag ablehnen"
          @click="emit('dismiss', item.key)"
        >
          <AppIcon :icon="ACTION_ICONS.close" :size="12" group="actions" />
        </button>
      </div>
    </div>
  </section>
</template>

<style lang="scss" scoped>
.quick-rec-bar {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  padding: var(--space-sm);
  background: color-mix(in srgb, var(--color-primary) 7%, var(--color-surface));
  border: 1px solid color-mix(in srgb, var(--color-primary) 28%, var(--color-border-divider));
  @include concentric-parent($radius: var(--radius-md), $inset: var(--space-sm), $border: 1px);
}

.quick-rec-bar__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-xs);
}

.quick-rec-bar__title {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  font-size: var(--font-size-xs);
  font-weight: 700;
  color: var(--color-text);
}

.quick-rec-bar__title-icon {
  color: var(--color-primary);
}

.quick-rec-bar__accept-all {
  flex-shrink: 0;
}

.quick-rec-bar__pills {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-xs);
}

.quick-rec-pill {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2xs);
  max-width: 100%;
  min-width: 0;
  border-radius: var(--radius-pill);
  border: 1px solid color-mix(in srgb, var(--color-primary) 38%, var(--color-border-divider));
  background: var(--color-badge-primary-bg, var(--color-primary-tint));
  color: var(--color-primary-dark);
  transition:
    background-color var(--transition-fast),
    border-color var(--transition-fast),
    color var(--transition-fast),
    transform var(--transition-fast);
}

.quick-rec-pill.has-dismiss {
  @include concentric-pill(
    $padding-block: var(--space-2xs),
    $padding-inline: var(--space-sm),
    $circle-end: true
  );
}

.quick-rec-pill.is-accepted {
  @include concentric-pill($padding-block: var(--space-2xs), $padding-inline: var(--space-sm));
  background: var(--color-badge-success-bg, var(--color-success-tint));
  border-color: color-mix(in srgb, var(--color-success) 48%, var(--color-border-divider));
  color: var(--color-success-dark, var(--color-success));
}

.quick-rec-pill__main {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  min-width: 0;
  padding: 0;
  border: none;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: var(--font-size-xs);
  font-weight: 600;
  cursor: pointer;
  text-align: left;
  min-height: 22px;
}

.quick-rec-pill__main:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
  outline-offset: 2px;
  border-radius: var(--radius-pill);
}

.quick-rec-pill__icon {
  flex-shrink: 0;
}

.quick-rec-pill__label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 180px;
}

.quick-rec-pill__reason {
  font-weight: 500;
  opacity: 0.78;
  white-space: nowrap;
  flex-shrink: 0;
}

.quick-rec-pill__reason::before {
  content: '·';
  margin-right: var(--space-1);
}

.quick-rec-pill__dismiss {
  width: 22px;
  height: 22px;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: none;
  border-radius: var(--radius-pill);
  background: transparent;
  color: inherit;
  opacity: 0.75;
  cursor: pointer;
  padding: 0;
  transition:
    background-color var(--transition-fast),
    opacity var(--transition-fast),
    transform var(--transition-fast);
}

@media (pointer: coarse) {
  .quick-rec-bar__pills {
    gap: var(--space-sm);
  }

  .quick-rec-pill__main {
    min-height: 36px;
  }

  .quick-rec-pill__dismiss {
    width: 36px;
    height: 36px;
  }
}

@include can-hover {
  .quick-rec-pill:hover {
    transform: translateY(-1px);
  }

  .quick-rec-pill__dismiss:hover {
    opacity: 1;
    background: color-mix(in srgb, currentColor 16%, transparent);
  }
}

.quick-rec-pill__dismiss:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
  outline-offset: 1px;
}

@media (prefers-reduced-motion: reduce) {
  .quick-rec-pill,
  .quick-rec-pill__dismiss {
    transition: none;
    transform: none;
  }
}
</style>
