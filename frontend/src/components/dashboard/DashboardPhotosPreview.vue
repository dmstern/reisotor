<script setup lang="ts">
import { computed, ref } from 'vue';
import type { TripPhoto } from '../../api/types';
import { SECTION_ICON_DEFS } from '../../utils/sectionIcons';
import AppIcon from '../AppIcon.vue';

const props = defineProps<{
  photos: TripPhoto[];
}>();

const MAX_COLLAGE_PHOTOS = 3;
const failedIds = ref<Record<number, boolean>>({});

const previewPhotos = computed(() => props.photos.slice(0, MAX_COLLAGE_PHOTOS));

function markFailed(id: number) {
  failedIds.value = { ...failedIds.value, [id]: true };
}
</script>

<template>
  <div class="photos-preview-stage" aria-hidden="true">
    <div
      v-if="previewPhotos.length > 0"
      class="collage-stack"
      :class="`count-${previewPhotos.length}`"
    >
      <div
        v-for="(photo, index) in previewPhotos"
        :key="photo.id"
        class="collage-card"
        :class="`card-${index}`"
      >
        <img
          v-if="!failedIds[photo.id]"
          :src="photo.thumb_url"
          alt=""
          class="collage-img"
          loading="lazy"
          draggable="false"
          @error="markFailed(photo.id)"
        />
        <div v-else class="collage-fallback">
          <AppIcon :icon="SECTION_ICON_DEFS.photos" :size="18" group="navigation" />
        </div>
      </div>
    </div>

    <div v-else class="collage-empty">
      <AppIcon :icon="SECTION_ICON_DEFS.photos" :size="22" group="navigation" class="empty-icon" />
      <span class="empty-label">Foto-Album</span>
    </div>
  </div>
</template>

<style lang="scss" scoped>
@use './previewHover' as *;

.photos-preview-stage {
  position: relative;
  width: 120px;
  height: 80px;
  margin: 0 auto;
  perspective: 600px;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: auto;
  user-select: none;
}

.collage-stack {
  position: relative;
  width: 112px;
  height: 76px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.collage-card {
  position: absolute;
  width: 56px;
  height: 62px;
  padding: 3px 3px 8px;
  background: var(--color-surface);
  border: 1px solid var(--color-border-divider);
  border-radius: var(--radius-xs);
  box-shadow:
    0 4px 10px rgba(0, 0, 0, 0.16),
    0 1px 3px rgba(0, 0, 0, 0.1);
  box-sizing: border-box;
  overflow: hidden;
  @include preview-spring-and(box-shadow, 0.28s, $preview-duration);
}

.collage-card.card-0::after {
  content: '';
  position: absolute;
  inset: -4px -20px;
  background: linear-gradient(
    105deg,
    transparent 35%,
    rgba(255, 255, 255, 0.45) 50%,
    transparent 65%
  );
  transform: translateX(-140%) skewX(-22deg);
  transition: transform 0.6s $preview-ease-smooth;
  pointer-events: none;
}

.collage-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  border-radius: 2px;
  pointer-events: none;
}

.collage-fallback {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--color-hover);
  color: var(--color-text-muted);
  border-radius: 2px;
}

.collage-card.card-0 {
  z-index: 3;
  transform: rotate(-2deg) translateY(0);
}

.collage-card.card-1 {
  z-index: 2;
  transform: translateX(-24px) rotate(-11deg) translateY(3px);
  transition-delay: 45ms, 0ms;
}

.collage-card.card-2 {
  z-index: 1;
  transform: translateX(24px) rotate(10deg) translateY(4px);
  transition-delay: 85ms, 0ms;
}

.collage-empty {
  width: 78px;
  height: 68px;
  border: 1.5px dashed var(--color-border-strong);
  border-radius: var(--radius-sm-squircle);
  corner-shape: squircle;
  background: color-mix(in srgb, var(--color-surface) 80%, transparent);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-2xs);
  transform: rotate(-2deg);
  @include preview-spring-transform($preview-duration);
}

.empty-icon {
  color: var(--color-text-muted);
  opacity: 0.7;
  @include preview-spring-transform($preview-duration-fast, 40ms);
}

.empty-label {
  font-size: 0.5rem;
  font-weight: 700;
  color: var(--color-text-muted);
}

@include tile-hover-motion('.photos-preview-stage') {
  .collage-card {
    box-shadow:
      0 8px 18px rgba(0, 0, 0, 0.2),
      0 2px 6px rgba(0, 0, 0, 0.12);
  }

  .collage-card.card-0::after {
    transform: translateX(180%) skewX(-22deg);
  }

  .collage-stack.count-1 .collage-card.card-0 {
    transform: translateY(-6px) rotate(3deg) scale(1.08);
  }

  .collage-stack.count-2 .collage-card.card-0 {
    transform: translateX(10px) translateY(-5px) rotate(6deg) scale(1.05);
  }

  .collage-stack.count-2 .collage-card.card-1 {
    transform: translateX(-28px) translateY(-1px) rotate(-16deg) scale(1.03);
  }

  .collage-stack.count-3 .collage-card.card-0 {
    transform: rotate(1deg) translateY(-7px) scale(1.07);
  }

  .collage-stack.count-3 .collage-card.card-1 {
    transform: translateX(-38px) rotate(-19deg) translateY(-1px) scale(1.03);
  }

  .collage-stack.count-3 .collage-card.card-2 {
    transform: translateX(38px) rotate(18deg) translateY(0px) scale(1.03);
  }

  .collage-empty {
    transform: rotate(0deg) translateY(-4px) scale(1.03);
  }

  .empty-icon {
    transform: scale(1.14) rotate(-6deg);
  }
}
</style>
