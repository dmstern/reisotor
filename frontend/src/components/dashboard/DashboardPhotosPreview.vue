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
.photos-preview-stage {
  position: relative;
  width: 120px;
  height: 80px;
  margin: 0 auto;
  perspective: 600px;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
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
  transition:
    transform 0.26s cubic-bezier(0.34, 1.4, 0.64, 1),
    box-shadow 0.22s ease;
}

.collage-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  border-radius: 2px;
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
}

.collage-card.card-2 {
  z-index: 1;
  transform: translateX(24px) rotate(10deg) translateY(4px);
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
  transition: transform 0.26s cubic-bezier(0.34, 1.4, 0.64, 1);
}

.empty-icon {
  color: var(--color-text-muted);
  opacity: 0.7;
}

.empty-label {
  font-size: 0.5rem;
  font-weight: 700;
  color: var(--color-text-muted);
}

:deep(.tile:hover) .collage-card.card-0,
.photos-preview-stage:hover .collage-card.card-0 {
  transform: rotate(0deg) translateY(-4px) scale(1.04);
}

:deep(.tile:hover) .collage-card.card-1,
.photos-preview-stage:hover .collage-card.card-1 {
  transform: translateX(-30px) rotate(-14deg) translateY(1px);
}

:deep(.tile:hover) .collage-card.card-2,
.photos-preview-stage:hover .collage-card.card-2 {
  transform: translateX(30px) rotate(13deg) translateY(2px);
}

:deep(.tile:hover) .collage-empty,
.photos-preview-stage:hover .collage-empty {
  transform: rotate(0deg) translateY(-2px);
}

@media (prefers-reduced-motion: reduce) {
  .collage-card,
  .collage-empty {
    transition: none;
  }
}
</style>
