<script setup lang="ts">
import { computed } from 'vue';
import {
  shouldOpenAccommodationDialog,
  type DrawerNearbyPlace,
} from '../composables/useDrawerNearbySearch';
import { ACTION_ICONS } from '../utils/actionIcons';
import AppIcon from './AppIcon.vue';
import CategoryChip from './CategoryChip.vue';
import SpotVeganBadge from './SpotVeganBadge.vue';
import SpotWheelchairBadge from './SpotWheelchairBadge.vue';
import Badge from './primitives/Badge.vue';
import Button from './primitives/Button.vue';
import ButtonGroup from './primitives/ButtonGroup.vue';
import Card from './primitives/Card.vue';
import IconButton from './primitives/IconButton.vue';

const props = defineProps<{
  place: DrawerNearbyPlace;
  saved: boolean;
  saving: boolean;
}>();

const emit = defineEmits<{
  (e: 'save'): void;
  (e: 'customize'): void;
  (e: 'edit-saved'): void;
  (e: 'open-saved'): void;
  (e: 'close'): void;
}>();

const subtitle = computed(() => props.place.formatted_address || '');

const hasBadges = computed(() =>
  Boolean(props.saved || props.place.category || props.place.vegan || props.place.wheelchair)
);

const requiresDialogAction = computed(
  () =>
    shouldOpenAccommodationDialog(props.place) ||
    !Number.isFinite(props.place.lat) ||
    !Number.isFinite(props.place.lng)
);
</script>

<template>
  <Card variant="elevated" class="search-preview-popup-card" data-testid="search-preview-popup">
    <div class="search-preview-popup-header">
      <div class="search-preview-popup-title">{{ place.name }}</div>
      <IconButton
        variant="ghost"
        size="sm"
        :icon="ACTION_ICONS.close"
        aria-label="Schließen"
        title="Schließen"
        class="search-preview-popup-close"
        data-testid="preview-popup-close-btn"
        @click.stop="emit('close')"
      />
    </div>
    <div v-if="subtitle" class="search-preview-popup-sub">{{ subtitle }}</div>

    <div v-if="hasBadges" class="search-preview-popup-badges">
      <Badge v-if="saved" variant="success" size="sm" data-testid="preview-popup-saved-badge">
        <AppIcon :icon="ACTION_ICONS.check" :size="12" group="actions" aria-hidden="true" />
        <span>Gespeichert</span>
      </Badge>
      <CategoryChip v-if="place.category" :category="place.category" :size="11" translucent />
      <SpotVeganBadge v-if="place.vegan" :vegan="place.vegan" size="sm" />
      <SpotWheelchairBadge v-if="place.wheelchair" :wheelchair="place.wheelchair" size="sm" />
    </div>

    <ButtonGroup v-if="saved" align="stretch" no-margin class="search-preview-popup-actions">
      <Button
        variant="secondary"
        size="sm"
        :icon="ACTION_ICONS.edit"
        data-testid="preview-popup-edit-saved-btn"
        @click.stop="emit('edit-saved')"
      >
        Bearbeiten
      </Button>
      <Button
        variant="primary"
        size="sm"
        :icon="ACTION_ICONS.scrollRight"
        data-testid="preview-popup-open-saved-btn"
        @click.stop="emit('open-saved')"
      >
        Details
      </Button>
    </ButtonGroup>

    <ButtonGroup
      v-else-if="requiresDialogAction"
      align="stretch"
      no-margin
      class="search-preview-popup-actions"
    >
      <Button
        variant="primary"
        size="sm"
        :icon="ACTION_ICONS.edit"
        data-testid="preview-popup-customize-btn"
        @click.stop="emit('customize')"
      >
        Übernehmen…
      </Button>
    </ButtonGroup>

    <ButtonGroup v-else align="stretch" no-margin class="search-preview-popup-actions">
      <Button
        variant="secondary"
        size="sm"
        :icon="ACTION_ICONS.edit"
        data-testid="preview-popup-customize-btn"
        @click.stop="emit('customize')"
      >
        Anpassen…
      </Button>
      <Button
        variant="primary"
        size="sm"
        :icon="ACTION_ICONS.add"
        :loading="saving"
        data-testid="preview-popup-save-btn"
        @click.stop="emit('save')"
      >
        Speichern
      </Button>
    </ButtonGroup>
  </Card>
</template>

<style scoped>
.search-preview-popup-card {
  --card-padding: var(--space-md);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  width: min(296px, calc(100vw - var(--space-6)));
  max-width: 320px;
}

.search-preview-popup-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.search-preview-popup-title {
  flex: 1;
  min-width: 0;
  font-size: var(--font-size-md);
  font-weight: 700;
  color: var(--color-text);
  line-height: var(--line-height-snug);
}

.search-preview-popup-close {
  flex-shrink: 0;
  align-self: flex-start;
}

.search-preview-popup-sub {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  line-height: var(--line-height-snug);
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.search-preview-popup-badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1) var(--space-1-5);
}

.search-preview-popup-actions {
  flex-wrap: nowrap;
  margin-top: var(--space-1);
}

.search-preview-popup-actions :deep(.btn) {
  white-space: nowrap;
}
</style>
