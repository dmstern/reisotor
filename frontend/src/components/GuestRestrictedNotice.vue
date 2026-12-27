<script setup lang="ts">
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { ACTION_ICONS } from '../utils/actionIcons';
import AppIcon from './AppIcon.vue';
import Button from './primitives/Button.vue';
import Card from './primitives/Card.vue';
import EmptyState from './primitives/EmptyState.vue';

const props = defineProps<{
  tripId?: number | null;
}>();

const router = useRouter();

const overviewPath = computed(() => (props.tripId ? `/trip/${props.tripId}` : '/trips'));

function goToOverview() {
  router.push(overviewPath.value);
}
</script>

<template>
  <div class="page guest-restricted-page">
    <Card class="guest-restricted-card">
      <EmptyState tag="div" class="guest-restricted-content">
        <div class="guest-restricted-icon" aria-hidden="true">
          <AppIcon :icon="ACTION_ICONS.private" :size="32" group="actions" />
        </div>
        <h1 class="guest-restricted-title">Dieser Bereich ist nur für Mitreisende sichtbar</h1>
        <p class="guest-restricted-text">
          Als Gast siehst du die freigegebenen Highlights dieses Urlaubs auf der Übersicht, auf der
          Karte und im Tagebuch.
        </p>
        <Button type="button" variant="primary" @click="goToOverview">Zur Übersicht</Button>
      </EmptyState>
    </Card>
  </div>
</template>

<style scoped lang="scss">
.guest-restricted-page {
  display: flex;
  justify-content: center;
  padding-top: var(--space-2xl);
}

.guest-restricted-card {
  width: 100%;
  max-width: 520px;
}

.guest-restricted-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-6) var(--space-4);
}

.guest-restricted-icon {
  width: 56px;
  height: 56px;
  border-radius: var(--radius-pill);
  background: var(--color-surface-muted);
  color: var(--color-text-muted);
  display: flex;
  align-items: center;
  justify-content: center;
}

.guest-restricted-title {
  margin: 0;
  font-size: var(--font-size-lg);
  color: var(--color-text);
}

.guest-restricted-text {
  margin: 0;
  max-width: 40ch;
  font-size: var(--font-size-sm);
  color: var(--color-text-muted);
  line-height: var(--line-height-normal);
}
</style>
