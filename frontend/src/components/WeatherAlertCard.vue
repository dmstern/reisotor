<script setup lang="ts">
import Alert from './primitives/Alert.vue';

withDefaults(
  defineProps<{
    severity?: 'warning' | 'danger';
    title?: string;
    description?: string;
  }>(),
  {
    severity: 'warning',
    title: '',
    description: '',
  }
);
</script>

<template>
  <Alert
    :variant="severity"
    size="md"
    :title="title"
    :description="description"
    class="weather-alert-card"
    :class="`weather-alert-card--${severity}`"
  >
    <template v-if="$slots.default" #default>
      <slot />
    </template>
  </Alert>
</template>
