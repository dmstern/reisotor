<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { TripPhoto } from '../../api/types';
import { useAuthStore } from '../../stores/auth';
import { useTripStore } from '../../stores/trip';
import { usePhotosStore } from '../../stores/photos';
import { usePhotosFilter } from '../../composables/usePhotosFilter';
import {
  computeRecommendedPhotos,
  type PhotoRecommendContext,
} from '../../utils/photoLinkRecommendations';
import { ACTION_ICONS } from '../../utils/actionIcons';
import { SECTION_ICON_DEFS } from '../../utils/sectionIcons';
import AppIcon from '../AppIcon.vue';
import Modal from '../Modal.vue';
import Button from '../primitives/Button.vue';
import ButtonGroup from '../primitives/ButtonGroup.vue';
import EmptyState from '../primitives/EmptyState.vue';
import Input from '../primitives/Input.vue';
import LoadingSpinner from '../primitives/LoadingSpinner.vue';
import Select from '../primitives/Select.vue';
import PhotoGridTile from './PhotoGridTile.vue';

const props = withDefaults(
  defineProps<{
    modelValue: boolean;
    tripId: number;
    multiple?: boolean;
    title?: string;
    alreadySelectedUrls?: string[];
    disabledLabel?: string;
    recommendContext?: PhotoRecommendContext;
  }>(),
  {
    multiple: true,
    title: 'Aus Foto-Album wählen',
    alreadySelectedUrls: () => [],
    disabledLabel: 'Bereits verknüpft',
    recommendContext: undefined,
  }
);

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'select', photos: TripPhoto[]): void;
}>();

const auth = useAuthStore();
const tripStore = useTripStore();
const photosStore = usePhotosStore();

const loading = ref(false);
const selectedIds = ref<number[]>([]);

const trip = computed(
  () => tripStore.trips.find((item) => item.id === props.tripId) ?? tripStore.currentTrip
);
const currentUserId = computed(() => auth.user?.id);
const isGuestView = computed(() => tripStore.isGuestView);
const allPhotos = computed(() =>
  photosStore.photos.filter((photo) => photo.trip_id === props.tripId)
);

const { searchQuery, authorFilter, authorOptions, filteredPhotos, dayGroups, resetFilters } =
  usePhotosFilter({
    photos: allPhotos,
    trip,
    currentUserId,
    isGuestView,
  });

function extractFilename(urlOrName: string): string {
  if (urlOrName.startsWith('data:')) {
    return '';
  }

  const clean = urlOrName.split('?')[0];
  const idx = clean.lastIndexOf('/');
  return idx >= 0 ? clean.slice(idx + 1) : clean;
}

const alreadyLinkedSet = computed(() => {
  const set = new Set<string>();

  for (const raw of props.alreadySelectedUrls) {
    if (!raw) {
      continue;
    }

    set.add(raw);
    const filename = extractFilename(raw);

    if (filename) {
      set.add(filename);
    }
  }

  return set;
});

function isPhotoDisabled(photo: TripPhoto): boolean {
  if (alreadyLinkedSet.value.size === 0) {
    return false;
  }

  return (
    alreadyLinkedSet.value.has(photo.url) ||
    alreadyLinkedSet.value.has(photo.thumb_url) ||
    alreadyLinkedSet.value.has(photo.filename)
  );
}

const selectedCount = computed(() => selectedIds.value.length);

const recommendedMap = computed(() =>
  computeRecommendedPhotos(
    filteredPhotos.value.filter((photo) => !isPhotoDisabled(photo)),
    props.recommendContext
  )
);

const recommendedPhotos = computed(() =>
  filteredPhotos.value
    .filter((photo) => recommendedMap.value.has(photo.id))
    .sort(
      (left, right) =>
        (recommendedMap.value.get(right.id)?.score ?? 0) -
        (recommendedMap.value.get(left.id)?.score ?? 0)
    )
);

const unselectedRecommendedIds = computed(() =>
  recommendedPhotos.value.map((photo) => photo.id).filter((id) => !selectedIds.value.includes(id))
);

function selectAllRecommended() {
  if (!props.multiple || unselectedRecommendedIds.value.length === 0) {
    return;
  }

  selectedIds.value = [...selectedIds.value, ...unselectedRecommendedIds.value];
}

const confirmLabel = computed(() => {
  if (!props.multiple) {
    return 'Foto übernehmen';
  }

  if (selectedCount.value === 1) {
    return '1 Foto übernehmen';
  }

  if (selectedCount.value > 1) {
    return `${selectedCount.value} Fotos übernehmen`;
  }

  return 'Übernehmen';
});

function togglePhoto(photo: TripPhoto) {
  if (isPhotoDisabled(photo)) {
    return;
  }

  if (!props.multiple) {
    selectedIds.value = selectedIds.value[0] === photo.id ? [] : [photo.id];
    return;
  }

  const idx = selectedIds.value.indexOf(photo.id);

  if (idx >= 0) {
    selectedIds.value = selectedIds.value.filter((id) => id !== photo.id);
  } else {
    selectedIds.value = [...selectedIds.value, photo.id];
  }
}

function handleConfirm() {
  if (selectedIds.value.length === 0) {
    return;
  }

  const idSet = new Set(selectedIds.value);
  const picked = allPhotos.value.filter((photo) => idSet.has(photo.id));
  emit('select', picked);
  emit('update:modelValue', false);
}

function handleClose() {
  emit('update:modelValue', false);
}

watch(
  () => props.modelValue,
  async (open) => {
    if (!open) {
      return;
    }

    selectedIds.value = [];
    resetFilters();

    const needsLoad = !photosStore.loaded || photosStore.loadedTripId !== props.tripId;

    if (needsLoad && props.tripId > 0) {
      loading.value = true;

      try {
        await photosStore.load(props.tripId);
      } finally {
        loading.value = false;
      }
    }
  },
  { immediate: true }
);
</script>

<template>
  <Modal
    :model-value="modelValue"
    :title="title"
    size="lg"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="picker-body">
      <div v-if="allPhotos.length > 0" class="picker-toolbar">
        <Input
          v-model="searchQuery"
          type="search"
          placeholder="Nach Beschreibung, Datei oder Ort suchen…"
          aria-label="Fotos durchsuchen"
          class="picker-search"
        />
        <Select
          v-if="authorOptions.length > 1"
          v-model="authorFilter"
          aria-label="Nach Autor filtern"
          class="picker-author"
        >
          <option value="all">Alle Mitglieder</option>
          <option value="mine">Meine Fotos</option>
          <option value="others">Von anderen</option>
          <option v-for="author in authorOptions" :key="author.id" :value="String(author.id)">
            {{ author.avatar }} {{ author.username }}
          </option>
        </Select>
      </div>

      <div v-if="loading" class="picker-loading" role="status" aria-live="polite">
        <LoadingSpinner size="md" />
        <span>Fotos werden geladen…</span>
      </div>

      <EmptyState
        v-else-if="allPhotos.length === 0"
        :icon="SECTION_ICON_DEFS.photos"
        icon-group="navigation"
        title="Noch keine Fotos im Album"
        description="Lade zuerst Fotos im Foto-Album oder direkt über die Datei-Auswahl hoch."
      />

      <EmptyState
        v-else-if="filteredPhotos.length === 0"
        :icon="ACTION_ICONS.search"
        title="Keine passenden Fotos gefunden"
        description="Passe Suchbegriff oder Filter an, um Fotos anzuzeigen."
      >
        <Button type="button" variant="secondary" size="md" @click="resetFilters">
          Filter zurücksetzen
        </Button>
      </EmptyState>

      <div v-else class="picker-groups">
        <section
          v-if="recommendedPhotos.length > 0"
          class="picker-recommended"
          aria-label="Passende Fotos"
        >
          <div class="picker-recommended-header">
            <span class="picker-recommended-title">
              <AppIcon
                :icon="ACTION_ICONS.sparkles"
                :size="15"
                group="actions"
                class="picker-recommended-icon"
              />
              <span>Passende Fotos</span>
            </span>
            <Button
              v-if="multiple && unselectedRecommendedIds.length > 0"
              type="button"
              variant="ghost"
              size="sm"
              :icon="ACTION_ICONS.check"
              @click="selectAllRecommended"
            >
              Alle {{ unselectedRecommendedIds.length }} auswählen
            </Button>
          </div>
          <div class="picker-grid">
            <PhotoGridTile
              v-for="photo in recommendedPhotos"
              :key="`rec-${photo.id}`"
              :photo="photo"
              :selection-mode="true"
              :selected="selectedIds.includes(photo.id)"
              :disabled="isPhotoDisabled(photo)"
              :disabled-label="disabledLabel"
              :current-user-id="currentUserId"
              @open="togglePhoto"
              @toggle-select="togglePhoto"
            />
          </div>
        </section>

        <section v-for="group in dayGroups" :key="group.date" class="picker-day-group">
          <div class="picker-day-header">
            <h3 class="picker-day-title">{{ group.label }}</h3>
            <span v-if="group.tripDayLabel" class="picker-day-meta">{{ group.tripDayLabel }}</span>
          </div>
          <div class="picker-grid">
            <PhotoGridTile
              v-for="photo in group.photos"
              :key="photo.id"
              :photo="photo"
              :selection-mode="true"
              :selected="selectedIds.includes(photo.id)"
              :disabled="isPhotoDisabled(photo)"
              :disabled-label="disabledLabel"
              :current-user-id="currentUserId"
              @open="togglePhoto"
              @toggle-select="togglePhoto"
            />
          </div>
        </section>
      </div>

      <ButtonGroup align="end" no-margin class="picker-footer">
        <Button type="button" variant="secondary" @click="handleClose">Abbrechen</Button>
        <Button
          type="button"
          variant="primary"
          :disabled="selectedCount === 0"
          @click="handleConfirm"
        >
          {{ confirmLabel }}
        </Button>
      </ButtonGroup>
    </div>
  </Modal>
</template>

<style lang="scss" scoped>
.picker-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
}

.picker-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-xs);
  align-items: center;
}

.picker-search {
  flex: 1 1 220px;
  min-width: 0;
}

.picker-author {
  flex: 0 1 190px;
  min-width: 0;
}

.picker-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-sm);
  padding: var(--space-2xl) var(--space-md);
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

.picker-groups {
  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
  max-height: 55vh;
  overflow-y: auto;
  padding-right: var(--space-2xs);
}

.picker-recommended {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  padding: var(--space-sm);
  background: color-mix(in srgb, var(--color-warning) 9%, var(--color-surface));
  border: 1px solid color-mix(in srgb, var(--color-warning) 35%, var(--color-border-divider));
  @include concentric-parent($radius: var(--radius-md), $inset: var(--space-sm), $border: 1px);
}

.picker-recommended-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-xs);
}

.picker-recommended-title {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  font-size: var(--font-size-xs);
  font-weight: 700;
  color: var(--color-text);
}

.picker-recommended-icon {
  color: var(--color-warning-dark);
}

.picker-day-group {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
}

.picker-day-header {
  display: flex;
  align-items: baseline;
  gap: var(--space-xs);
  flex-wrap: wrap;
}

.picker-day-title {
  margin: 0;
  font-size: var(--font-size-sm);
  font-weight: 700;
  color: var(--color-text);
}

.picker-day-meta {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
}

.picker-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(116px, 100%), 1fr));
  gap: var(--space-xs);
}

.picker-footer {
  padding-top: var(--space-xs);
  @include divider-engraved('top');
}
</style>
