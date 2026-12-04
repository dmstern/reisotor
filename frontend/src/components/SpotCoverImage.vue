<script setup lang="ts">
import { imageDisplayUrl } from '../utils/imageDisplayUrl';
import type { Spot } from '../api/types';
import { spotCategoryMeta } from '../utils/spotCategory';
import AppIcon from './AppIcon.vue';

defineProps<{
  spot: Spot;
}>();
</script>

<template>
  <div
    class="image"
    :style="spot.image_url ? { backgroundImage: `url(${imageDisplayUrl(spot.image_url)})` } : {}"
  >
    <AppIcon
      v-if="!spot.image_url"
      class="placeholder"
      :size="35"
      :icon="spotCategoryMeta(spot.category).tabler"
      group="categories"
    />
  </div>
</template>

<style scoped lang="scss">
.image {
  height: 120px;
  background: var(--color-primary-tint) center/cover no-repeat;
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  box-sizing: border-box;
  @include concentric-child($fallback: var(--radius-sm), $min: var(--radius-sm), $squircle: true);
  overflow: hidden;
  flex-shrink: 0;
}

.placeholder {
  font-size: var(--font-size-2xl);
}

@container spots-col (max-width: 480px) {
  .image {
    height: 100px;
  }
}
</style>
