<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { usePhotoTransfersStore } from '../stores/photoTransfers';
import { ACTION_ICONS } from '../utils/actionIcons';
import AppIcon from './AppIcon.vue';
import Card from './primitives/Card.vue';
import IconButton from './primitives/IconButton.vue';
import LoadingSpinner from './primitives/LoadingSpinner.vue';

const LINK_ICON_SIZE = 13;
const MAX_PERCENT = 100;

const photoTransfers = usePhotoTransfersStore();
const route = useRoute();

const isViewingUploadTripPhotos = computed(
  () =>
    photoTransfers.uploadTripId != null &&
    route.name === 'photos' &&
    Number(route.params.tripId) === photoTransfers.uploadTripId
);

const isViewingDownloadTripPhotos = computed(
  () =>
    photoTransfers.downloadTripId != null &&
    route.name === 'photos' &&
    Number(route.params.tripId) === photoTransfers.downloadTripId
);

const showUploadCard = computed(
  () => photoTransfers.uploadActive && !isViewingUploadTripPhotos.value
);

const showDownloadCard = computed(() => photoTransfers.downloadActive);

const uploadPercentClamped = computed(() =>
  Math.min(MAX_PERCENT, Math.max(0, photoTransfers.uploadPercent))
);

const uploadStatusLabel = computed(() => {
  const rounded = Math.round(uploadPercentClamped.value);

  if (photoTransfers.uploadTotal > 1) {
    return `Lade ${photoTransfers.uploadCurrent} von ${photoTransfers.uploadTotal} Fotos hoch… (${rounded}%)`;
  }

  return `Lade Foto hoch… (${rounded}%)`;
});

const downloadStatusLabel = computed(() => {
  if (photoTransfers.downloadMode === 'new_from_others') {
    return photoTransfers.downloadCount > 0
      ? `${photoTransfers.downloadCount} neue Fotos werden als ZIP gepackt…`
      : 'Neue Fotos werden als ZIP gepackt…';
  }

  if (photoTransfers.downloadCount === 1) {
    return 'Foto wird vorbereitet…';
  }

  return `${photoTransfers.downloadCount} Fotos werden als ZIP gepackt…`;
});
</script>

<template>
  <TransitionGroup name="transfer-list">
    <Card
      v-if="showUploadCard"
      key="photo-upload"
      variant="elevated"
      class="transfer-card"
      role="region"
      aria-label="Laufender Foto-Upload"
    >
      <div class="transfer-row">
        <RouterLink
          v-if="photoTransfers.uploadTripId != null"
          :to="`/trip/${photoTransfers.uploadTripId}/photos`"
          class="transfer-link"
        >
          <LoadingSpinner size="sm" decorative />
          <div class="transfer-text">
            <span class="transfer-status">{{ uploadStatusLabel }}</span>
            <span
              v-if="photoTransfers.uploadFileName"
              class="transfer-sub"
              :title="photoTransfers.uploadFileName"
            >
              {{ photoTransfers.uploadFileName }}
            </span>
            <span class="transfer-cta">
              <AppIcon :icon="ACTION_ICONS.arrowRight" :size="LINK_ICON_SIZE" group="actions" />
              <span>Zu Fotos</span>
            </span>
          </div>
        </RouterLink>
        <IconButton
          variant="ghost"
          size="xs"
          :icon="ACTION_ICONS.close"
          class="transfer-cancel"
          aria-label="Upload abbrechen"
          title="Upload abbrechen"
          @click="photoTransfers.cancelUpload()"
        />
      </div>
      <div
        class="transfer-progress-track"
        role="progressbar"
        :aria-valuenow="Math.round(uploadPercentClamped)"
        aria-valuemin="0"
        aria-valuemax="100"
        aria-label="Foto-Upload-Fortschritt"
      >
        <div class="transfer-progress-fill" :style="{ width: `${uploadPercentClamped}%` }" />
      </div>
    </Card>

    <Card
      v-if="showDownloadCard"
      key="photo-download"
      variant="elevated"
      class="transfer-card"
      role="region"
      aria-label="Laufender ZIP-Download"
    >
      <div class="transfer-row">
        <RouterLink
          v-if="!isViewingDownloadTripPhotos && photoTransfers.downloadTripId != null"
          :to="`/trip/${photoTransfers.downloadTripId}/photos`"
          class="transfer-link"
        >
          <LoadingSpinner size="sm" decorative />
          <div class="transfer-text">
            <span class="transfer-status">{{ downloadStatusLabel }}</span>
            <span class="transfer-cta">
              <AppIcon :icon="ACTION_ICONS.arrowRight" :size="LINK_ICON_SIZE" group="actions" />
              <span>Zu Fotos wechseln</span>
            </span>
          </div>
        </RouterLink>
        <div v-else class="transfer-info">
          <LoadingSpinner size="sm" decorative />
          <div class="transfer-text">
            <span class="transfer-status">{{ downloadStatusLabel }}</span>
            <span class="transfer-sub">Bitte Browser-Tab nicht schließen</span>
          </div>
        </div>
        <IconButton
          variant="ghost"
          size="xs"
          :icon="ACTION_ICONS.close"
          class="transfer-cancel"
          aria-label="Download abbrechen"
          title="Download abbrechen"
          @click="photoTransfers.cancelDownload()"
        />
      </div>
      <div
        class="transfer-progress-track"
        role="progressbar"
        aria-label="ZIP-Download wird vorbereitet"
      >
        <div class="transfer-progress-indeterminate" />
      </div>
    </Card>
  </TransitionGroup>
</template>

<style scoped lang="scss">
.transfer-card {
  --card-radius: var(--radius-lg);
  --card-padding: var(--space-md);

  pointer-events: auto;
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  padding: var(--card-padding) var(--card-padding) var(--card-padding) var(--space-lg);
  border-left: 4px solid var(--color-primary);
  color: var(--color-text);
  font-size: var(--font-size-sm);
  line-height: var(--line-height-snug);
}

.transfer-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-sm);
}

.transfer-link,
.transfer-info {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  flex: 1;
  min-width: 0;
  color: inherit;
  text-decoration: none;
}

.transfer-link {
  border-radius: var(--radius-sm);
  transition: opacity var(--transition-fast);

  @include hover {
    opacity: 0.88;
  }
}

.transfer-link:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

.transfer-text {
  display: flex;
  flex-direction: column;
  gap: var(--space-2xs);
  min-width: 0;
}

.transfer-status {
  font-weight: 600;
  color: var(--color-text);
  font-variant-numeric: tabular-nums;
}

.transfer-sub {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.transfer-cta {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2xs);
  font-size: var(--font-size-xs);
  font-weight: 600;
  color: var(--color-primary);
}

.transfer-cancel {
  flex-shrink: 0;
  color: var(--color-text-muted);
  @include concentric-child(
    $fallback: var(--control-radius-sm),
    $min: var(--control-radius-xs),
    $squircle: true
  );
}

.transfer-progress-track {
  position: relative;
  width: 100%;
  height: 5px;
  background: color-mix(in srgb, var(--color-primary) 15%, var(--color-hover));
  border-radius: var(--radius-pill);
  overflow: hidden;
}

.transfer-progress-fill {
  height: 100%;
  background: var(--color-primary);
  border-radius: var(--radius-pill);
  transition: width 0.25s cubic-bezier(0.4, 0, 0.2, 1);
}

.transfer-progress-indeterminate {
  position: absolute;
  inset-block: 0;
  width: 38%;
  background: var(--color-primary);
  border-radius: var(--radius-pill);
  animation: transfer-indeterminate 1.4s ease-in-out infinite;
}

@keyframes transfer-indeterminate {
  0% {
    transform: translateX(-110%);
  }

  100% {
    transform: translateX(370%);
  }
}

.transfer-list-enter-active,
.transfer-list-leave-active {
  transition:
    opacity 0.25s ease,
    transform 0.25s ease;
}

.transfer-list-enter-from {
  opacity: 0;
  transform: translateY(12px) scale(0.96);
}

.transfer-list-leave-to {
  opacity: 0;
  transform: translateY(-8px) scale(0.96);
}

@media (prefers-reduced-motion: reduce) {
  .transfer-progress-fill,
  .transfer-list-enter-active,
  .transfer-list-leave-active {
    transition: none;
  }

  .transfer-progress-indeterminate {
    width: 100%;
    opacity: 0.55;
    animation: none;
  }
}
</style>
