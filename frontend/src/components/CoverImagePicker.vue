<script lang="ts">
export interface ImageSearchContext {
  name?: string;
  city?: string;
  category?: string;
  lat?: number;
  lng?: number;
  maps_link?: string;
}

export function buildDefaultImageSearchQuery(context?: ImageSearchContext): string {
  if (!context) {
    return '';
  }

  const parts: string[] = [];
  const rawName = context.name?.trim();

  if (rawName) {
    parts.push(rawName);
  }

  const rawCity = context.city?.trim();

  if (rawCity && (!rawName || !rawName.toLowerCase().includes(rawCity.toLowerCase()))) {
    parts.push(rawCity);
  }

  const rawCategory = context.category?.trim();

  if (
    rawCategory &&
    (!rawName || !rawName.toLowerCase().includes(rawCategory.toLowerCase())) &&
    (!rawCity || !rawCity.toLowerCase().includes(rawCategory.toLowerCase()))
  ) {
    parts.push(rawCategory);
  }

  return parts.join(' ');
}
</script>

<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue';
import type { TripPhoto } from '../api/types';
import type { IconDef } from '../utils/icon';
import type { IconGroup } from '../stores/iconStyle';
import { ACTION_ICONS } from '../utils/actionIcons';
import { SECTION_ICON_DEFS } from '../utils/sectionIcons';
import { useTripStore } from '../stores/trip';
import AppIcon from './AppIcon.vue';
import Button from './primitives/Button.vue';
import ButtonGroup from './primitives/ButtonGroup.vue';
import Badge from './primitives/Badge.vue';
import LoadingSpinner from './primitives/LoadingSpinner.vue';
import ImageUrlInput from './ImageUrlInput.vue';
import Input from './primitives/Input.vue';
import Modal from './Modal.vue';
import TripPhotoPickerModal from './photos/TripPhotoPickerModal.vue';
import { api } from '../api/client';
import { imageDisplayUrl } from '../utils/imageDisplayUrl';

const props = withDefaults(
  defineProps<{
    modelValue?: string;
    previewImage?: string | null;
    placeholderIcon?: IconDef;
    iconGroup?: IconGroup;
    modalTitle?: string;
    variant?: 'banner' | 'polaroid';
    modified?: boolean;
    uploading?: boolean;
    loading?: boolean;
    loadingText?: string;
    initialValue?: string;
    searchContext?: ImageSearchContext;
    initialSuggestions?: string[];
    tripId?: number;
  }>(),
  {
    modelValue: '',
    previewImage: null,
    placeholderIcon: () => ACTION_ICONS.vacation,
    iconGroup: 'actions',
    modalTitle: 'Bild bearbeiten',
    variant: 'banner',
    modified: false,
    uploading: false,
    loading: false,
    loadingText: 'Bild wird gesucht…',
    initialValue: undefined,
    searchContext: undefined,
    initialSuggestions: () => [],
  }
);

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
  (e: 'update:uploading', value: boolean): void;
  (e: 'reset'): void;
}>();

const tripStore = useTripStore();
const showModal = ref(false);
const showPhotoPicker = ref(false);
const isUploading = ref(false);
const imageUrlInputRef = ref<InstanceType<typeof ImageUrlInput> | null>(null);

const canPickFromAlbum = computed(
  () => !tripStore.isGuestView && typeof props.tripId === 'number' && props.tripId > 0
);

function onAlbumPhotoSelected(selected: TripPhoto[]) {
  const first = selected[0];

  if (!first) {
    return;
  }

  emit('update:modelValue', first.url);
  searchMessage.value = null;
}

const suggestions = ref<string[]>([]);
const currentIndex = ref<number>(-1);
const isSearchingAction = ref<'query' | 'next' | null>(null);
const isSearching = computed(() => isSearchingAction.value !== null);
const searchMessage = ref<string | null>(null);

const searchInputId = useId();
const searchQuery = ref(buildDefaultImageSearchQuery(props.searchContext));

function hasInitialImageOrSuggestions(): boolean {
  return (
    (props.initialSuggestions && props.initialSuggestions.length > 0) ||
    Boolean(props.modelValue?.trim())
  );
}

const lastSearchedQuery = ref(
  hasInitialImageOrSuggestions() ? buildDefaultImageSearchQuery(props.searchContext) : ''
);

watch(
  () => [props.searchContext?.name, props.searchContext?.city, props.searchContext?.category],
  () => {
    if (showModal.value) {
      return;
    }

    const defaultQuery = buildDefaultImageSearchQuery(props.searchContext);
    searchQuery.value = defaultQuery;

    if (suggestions.value.length === 0 && !props.modelValue?.trim()) {
      lastSearchedQuery.value = '';
    } else if (!lastSearchedQuery.value) {
      lastSearchedQuery.value = defaultQuery;
    }
  }
);

watch(
  () => showModal.value,
  (isOpen) => {
    if (!isOpen) {
      return;
    }

    const defaultQuery = buildDefaultImageSearchQuery(props.searchContext);
    searchQuery.value = defaultQuery;

    if (suggestions.value.length === 0 && !props.modelValue?.trim()) {
      lastSearchedQuery.value = '';
    } else {
      lastSearchedQuery.value = defaultQuery;
    }

    searchMessage.value = null;
  }
);

watch(isUploading, (uploading) => {
  emit('update:uploading', uploading);
});

const isModified = computed(() => {
  if (props.modified) {
    return true;
  }

  if (props.initialValue !== undefined) {
    return (props.modelValue || '').trim() !== (props.initialValue || '').trim();
  }

  return false;
});

function syncSuggestions(newSuggs?: string[]) {
  if (newSuggs && newSuggs.length > 0) {
    for (const suggestion of newSuggs) {
      if (suggestion && !suggestions.value.includes(suggestion)) {
        suggestions.value.push(suggestion);
      }
    }
  }

  if (props.modelValue && suggestions.value.includes(props.modelValue)) {
    currentIndex.value = suggestions.value.indexOf(props.modelValue);
  }
}

watch(
  () => props.initialSuggestions,
  (val) => {
    syncSuggestions(val);

    if ((!val || val.length === 0) && !props.modelValue?.trim()) {
      lastSearchedQuery.value = '';
    }
  },
  { immediate: true }
);

watch(
  () => props.modelValue,
  (val) => {
    if (val && !suggestions.value.includes(val)) {
      if (currentIndex.value === -1) {
        suggestions.value.unshift(val);
        currentIndex.value = 0;
      }
    } else if (val && suggestions.value.includes(val)) {
      currentIndex.value = suggestions.value.indexOf(val);
    }
  },
  { immediate: true }
);

const effectivePreview = computed(() => {
  if (props.modelValue) {
    return imageDisplayUrl(props.modelValue) ?? null;
  }

  if (props.previewImage) {
    return imageDisplayUrl(props.previewImage) ?? null;
  }

  return null;
});

const canBrowse = computed(() => {
  return Boolean(props.searchContext !== undefined || suggestions.value.length > 0);
});

const suggestionStatusText = computed(() => {
  if (suggestions.value.length === 0) {
    return '';
  }

  if (currentIndex.value >= 0) {
    return `Vorschlag ${currentIndex.value + 1} von ${suggestions.value.length}`;
  }

  return `${suggestions.value.length} Vorschläge`;
});

const isSearchButtonPrimary = computed(() => {
  const trimmed = searchQuery.value.trim();

  if (!trimmed) {
    return false;
  }

  return trimmed !== lastSearchedQuery.value.trim();
});

function buildPreviewSearchParams(termOverride?: string): URLSearchParams {
  const term = (termOverride !== undefined ? termOverride : searchQuery.value).trim();
  const params = new URLSearchParams();

  if (term) {
    params.set('name', term);
  }

  if (props.searchContext?.city) {
    params.set('city', props.searchContext.city);
  }

  if (props.searchContext?.category) {
    params.set('category', props.searchContext.category);
  }

  if (props.searchContext?.lat != null) {
    params.set('lat', String(props.searchContext.lat));
  }

  if (props.searchContext?.lng != null) {
    params.set('lng', String(props.searchContext.lng));
  }

  if (props.variant) {
    params.set('variant', props.variant);
  }

  if (!term || term === (props.searchContext?.name ?? '')) {
    if (props.searchContext?.maps_link) {
      params.set('maps_link', props.searchContext.maps_link);
    }
  }

  return params;
}

async function executeSearch(queryOverride?: string, action: 'query' | 'next' = 'query') {
  if (isSearching.value || isUploading.value) {
    return;
  }

  const term = (queryOverride !== undefined ? queryOverride : searchQuery.value).trim();

  if (!term && !props.searchContext?.maps_link) {
    searchMessage.value = 'Bitte gib einen Suchbegriff ein.';
    return;
  }

  isSearchingAction.value = action;
  searchMessage.value = null;

  try {
    const params = buildPreviewSearchParams(queryOverride);

    const res = await api.get<{
      name: string | null;
      imageUrl: string | null;
      images?: string[];
    }>(`/spots/preview?${params.toString()}`);

    const newImages = res.images || (res.imageUrl ? [res.imageUrl] : []);
    const validImages = newImages.filter((img): img is string => Boolean(img));

    lastSearchedQuery.value = term;

    if (validImages.length === 0) {
      searchMessage.value = term
        ? `Keine Bilder für „${term}“ gefunden.`
        : 'Keine Bilder gefunden.';
      suggestions.value = [];
      currentIndex.value = -1;
      return;
    }

    suggestions.value = validImages;
    currentIndex.value = 0;
    emit('update:modelValue', validImages[0]);
  } catch {
    searchMessage.value = 'Bilder-Suche fehlgeschlagen.';
  } finally {
    isSearchingAction.value = null;
  }
}

async function fetchSuggestionsFromApi(termOverride?: string): Promise<number> {
  const term = (termOverride !== undefined ? termOverride : searchQuery.value).trim();

  if (!term && (!props.searchContext || !props.searchContext.maps_link)) {
    return 0;
  }

  const params = buildPreviewSearchParams(termOverride);

  const res = await api.get<{ name: string | null; imageUrl: string | null; images?: string[] }>(
    `/spots/preview?${params.toString()}`
  );
  const newImages = res.images || (res.imageUrl ? [res.imageUrl] : []);
  let added = 0;

  for (const img of newImages) {
    if (img && !suggestions.value.includes(img)) {
      suggestions.value.push(img);
      added++;
    }
  }

  return added;
}

async function nextSuggestion() {
  if (isSearching.value || isUploading.value) {
    return;
  }

  searchMessage.value = null;

  const currentTerm = searchQuery.value.trim();

  if (currentTerm !== lastSearchedQuery.value) {
    await executeSearch(currentTerm, 'next');
    return;
  }

  if (suggestions.value.length === 0 || currentIndex.value >= suggestions.value.length - 1) {
    isSearchingAction.value = 'next';

    try {
      const added = await fetchSuggestionsFromApi(currentTerm);

      if (added > 0 && currentIndex.value < suggestions.value.length - 1) {
        currentIndex.value++;
        emit('update:modelValue', suggestions.value[currentIndex.value]);
        return;
      }
    } catch {
      searchMessage.value = 'Bilder-Suche fehlgeschlagen.';
      return;
    } finally {
      isSearchingAction.value = null;
    }

    if (suggestions.value.length === 0) {
      searchMessage.value = currentTerm
        ? `Keine Bilder für „${currentTerm}“ gefunden.`
        : 'Keine Bilder gefunden.';
      return;
    }

    if (currentIndex.value >= suggestions.value.length - 1) {
      if (suggestions.value.length > 1) {
        currentIndex.value = 0;
        emit('update:modelValue', suggestions.value[0]);
        searchMessage.value = 'Wieder von vorne begonnen.';
      } else {
        searchMessage.value = 'Keine weiteren Vorschläge gefunden.';
      }

      return;
    }
  }

  currentIndex.value++;
  emit('update:modelValue', suggestions.value[currentIndex.value]);
}

async function prevSuggestion() {
  if (isSearching.value || isUploading.value) {
    return;
  }

  searchMessage.value = null;

  const currentTerm = searchQuery.value.trim();

  if (currentTerm !== lastSearchedQuery.value) {
    await executeSearch(currentTerm, 'query');
    return;
  }

  if (currentIndex.value > 0) {
    currentIndex.value--;
    emit('update:modelValue', suggestions.value[currentIndex.value]);
  }
}

function removeImage() {
  if (isUploading.value) {
    return;
  }

  emit('update:modelValue', '');
  showModal.value = false;
  searchMessage.value = null;
}

function resetImage() {
  if (isUploading.value) {
    return;
  }

  const resetTo = props.initialValue ?? '';
  emit('update:modelValue', resetTo);
  emit('reset');
  searchMessage.value = null;
  searchQuery.value = props.searchContext?.name ?? '';
  lastSearchedQuery.value = props.searchContext?.name ?? '';

  if (props.initialSuggestions && props.initialSuggestions.length > 0) {
    suggestions.value = [...props.initialSuggestions];
  }

  if (resetTo && suggestions.value.includes(resetTo)) {
    currentIndex.value = suggestions.value.indexOf(resetTo);
  } else if (suggestions.value.length > 0 && resetTo) {
    suggestions.value.unshift(resetTo);
    currentIndex.value = 0;
  } else if (suggestions.value.length > 0) {
    currentIndex.value = 0;
  } else {
    currentIndex.value = -1;
  }
}

function handleModalClose(visible: boolean) {
  if (visible) {
    return;
  }

  if (isUploading.value) {
    imageUrlInputRef.value?.abortUpload();
  }

  showModal.value = false;
  searchMessage.value = null;
}
</script>

<template>
  <div class="cover-image-picker" :class="`cover-image-picker--${variant}`">
    <div
      class="form-image-banner"
      :class="[
        `form-image-banner--${variant}`,
        { 'is-modified': isModified, 'is-loading': loading },
      ]"
      :style="effectivePreview ? { backgroundImage: `url(&quot;${effectivePreview}&quot;)` } : {}"
    >
      <div v-if="loading" class="banner-loading-overlay" role="status" aria-live="polite">
        <div class="banner-loading-shimmer" aria-hidden="true" />
        <LoadingSpinner :size="variant === 'polaroid' ? 'md' : 'sm'" decorative />
        <span class="banner-loading-text">{{ loadingText || 'Bild wird gesucht…' }}</span>
      </div>

      <template v-else>
        <Badge v-if="isModified" variant="success" size="sm" class="banner-badge-modified">
          <AppIcon :icon="ACTION_ICONS.done" :size="12" group="actions" />
          Bild geändert
        </Badge>
        <AppIcon
          v-if="!effectivePreview"
          class="placeholder"
          :size="variant === 'polaroid' ? 28 : 35"
          :icon="placeholderIcon"
          :group="iconGroup"
        />
        <div class="banner-actions">
          <Button
            v-if="isModified"
            type="button"
            variant="overlay"
            :size="variant === 'polaroid' ? 'sm' : 'md'"
            :icon="ACTION_ICONS.restore"
            class="banner-reset-btn"
            title="Änderungen am Bild zurücksetzen"
            aria-label="Änderungen am Bild zurücksetzen"
            @click.stop="resetImage"
          >
            <span v-if="variant !== 'polaroid'" class="banner-reset-label">Zurücksetzen</span>
          </Button>
          <Button
            type="button"
            variant="overlay"
            :size="variant === 'polaroid' ? 'sm' : 'md'"
            :icon="ACTION_ICONS.edit"
            class="banner-edit-btn"
            @click="showModal = true"
          >
            {{
              variant === 'polaroid'
                ? modelValue
                  ? 'Ändern'
                  : 'Foto'
                : modelValue
                  ? 'Bild bearbeiten'
                  : 'Bild hinzufügen'
            }}
          </Button>
        </div>
      </template>
    </div>

    <Modal :model-value="showModal" :title="modalTitle" @update:model-value="handleModalClose">
      <div class="image-submodal">
        <!-- Live-Vorschau des aktuellen Bilds im Dialog -->
        <div v-if="effectivePreview" class="dialog-image-preview">
          <img
            :src="effectivePreview"
            alt="Vorschau"
            class="dialog-preview-img"
            referrerpolicy="no-referrer"
          />
          <Badge v-if="isModified" variant="success" size="sm" class="dialog-preview-badge">
            <AppIcon :icon="ACTION_ICONS.done" :size="12" group="actions" />
            Bild geändert
          </Badge>
        </div>

        <!-- Bildvorschläge durchblättern -->
        <div v-if="canBrowse" class="suggestion-browse-bar">
          <div class="browse-header">
            <!-- eslint-disable-next-line vuejs-accessibility/label-has-for -->
            <label :for="searchInputId" class="browse-title">Vorschläge aus der Ortssuche</label>
            <span v-if="suggestionStatusText" class="browse-counter">
              {{ suggestionStatusText }}
            </span>
          </div>

          <div class="browse-search-row">
            <!-- eslint-disable-next-line vuejs-accessibility/form-control-has-label -->
            <Input
              :id="searchInputId"
              v-model="searchQuery"
              type="text"
              inputmode="search"
              class="browse-search-input"
              placeholder="Suchbegriff für Bildersuche…"
              aria-label="Suchbegriff für Bildersuche"
              :disabled="isSearching || isUploading"
              @input="searchMessage = null"
              @keydown.enter.prevent="executeSearch()"
            />
            <Button
              type="button"
              class="browse-search-btn"
              :variant="isSearchButtonPrimary ? 'primary' : 'secondary'"
              size="md"
              :icon="isSearchingAction === 'query' ? undefined : ACTION_ICONS.search"
              :disabled="!searchQuery.trim() || isSearching || isUploading"
              title="Nach Bildern für diesen Suchbegriff suchen"
              @click="executeSearch()"
            >
              <LoadingSpinner
                v-if="isSearchingAction === 'query'"
                size="sm"
                :inverted="isSearchButtonPrimary"
                decorative
              />
              <span>{{ isSearchingAction === 'query' ? 'Sucht…' : 'Suchen' }}</span>
            </Button>
          </div>

          <div class="browse-buttons">
            <Button
              type="button"
              variant="secondary"
              size="md"
              :icon="ACTION_ICONS.scrollLeft"
              :disabled="currentIndex <= 0 || isSearching || isUploading"
              title="Zurück zum vorherigen Bild"
              @click="prevSuggestion"
            >
              Vorheriges Bild
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="md"
              :disabled="
                isSearching ||
                isUploading ||
                (suggestions.length === 0 && !searchQuery.trim() && !props.searchContext?.maps_link)
              "
              title="Nächstes Bild"
              @click="nextSuggestion"
            >
              <LoadingSpinner v-if="isSearchingAction === 'next'" size="sm" decorative />
              <span>{{ isSearchingAction === 'next' ? 'Sucht…' : 'Nächstes Bild' }}</span>
              <AppIcon
                v-if="isSearchingAction !== 'next'"
                :icon="ACTION_ICONS.scrollRight"
                :size="20"
                group="actions"
              />
            </Button>
          </div>
          <div v-if="searchMessage" class="browse-msg">
            {{ searchMessage }}
          </div>
        </div>

        <ImageUrlInput
          ref="imageUrlInputRef"
          :model-value="modelValue"
          :trip-id="tripId"
          :variant="variant"
          v-model:uploading="isUploading"
          @update:model-value="(val) => emit('update:modelValue', val)"
        />

        <Button
          v-if="canPickFromAlbum"
          type="button"
          variant="secondary"
          size="md"
          :icon="SECTION_ICON_DEFS.photos"
          icon-group="navigation"
          class="album-picker-btn"
          :disabled="isUploading || isSearching"
          @click="showPhotoPicker = true"
        >
          Aus Foto-Album wählen
        </Button>

        <ButtonGroup no-margin align="stretch" class="actions-row">
          <Button
            v-if="modelValue"
            type="button"
            variant="danger"
            secondary
            :icon="ACTION_ICONS.delete"
            title="Bild entfernen"
            aria-label="Bild entfernen"
            :disabled="isUploading || isSearching"
            @click="removeImage"
          >
            Entfernen
          </Button>
          <Button
            v-if="isModified"
            type="button"
            variant="secondary"
            :icon="ACTION_ICONS.restore"
            title="Änderungen am Bild zurücksetzen"
            aria-label="Änderungen am Bild zurücksetzen"
            :disabled="isUploading || isSearching"
            @click="resetImage"
          >
            Zurücksetzen
          </Button>
          <Button type="button" :disabled="isUploading" @click="showModal = false">Fertig</Button>
        </ButtonGroup>
      </div>
    </Modal>

    <TripPhotoPickerModal
      v-if="canPickFromAlbum && tripId"
      v-model="showPhotoPicker"
      :trip-id="tripId"
      :multiple="false"
      :already-selected-urls="modelValue ? [modelValue] : []"
      disabled-label="Aktuelles Titelbild"
      @select="onAlbumPhotoSelected"
    />
  </div>
</template>

<style scoped lang="scss">
.cover-image-picker {
  container: cover-image-picker / inline-size;
  width: 100%;
}

.form-image-banner {
  position: relative;
  margin: 0 0 var(--space-2);
  height: 6.5rem;
  @include concentric-parent($radius: var(--radius-md), $inset: var(--space-2), $border: 0px);
  background: var(--color-primary-tint) center/cover no-repeat;
  background-origin: border-box;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  padding: var(--space-3);
  overflow: hidden;
  transition: box-shadow 0.15s ease;
}

.form-image-banner.is-modified {
  @include control-modified-outline(true);
}

.form-image-banner--polaroid {
  height: 140px;
  width: 100%;
  margin: 0;
  @include concentric-parent($radius: var(--radius-sm), $inset: var(--space-1), $border: 1px);
  background-color: var(--color-surface-sunken);
  border: 1px solid var(--color-border-divider);
  padding: var(--space-2);
}

.form-image-banner--polaroid .banner-actions {
  left: var(--space-1);
  right: var(--space-1);
  bottom: var(--space-1);
  gap: var(--space-1);
}

.banner-loading-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  background: color-mix(in srgb, var(--color-surface) 85%, transparent);
  backdrop-filter: blur(4px);
  z-index: 2;
  border-radius: inherit;
  padding: var(--space-2);
  text-align: center;
  overflow: hidden;
}

.cover-image-picker--banner .banner-loading-overlay {
  flex-direction: row;
  gap: var(--space-3);
}

.banner-loading-text {
  font-size: var(--font-size-sm);
  font-weight: 500;
  color: var(--color-text-secondary);
  line-height: var(--line-height-tight);
}

.banner-loading-shimmer {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: linear-gradient(
    90deg,
    transparent 0%,
    rgba(255, 255, 255, 0.15) 35%,
    rgba(255, 255, 255, 0.35) 50%,
    rgba(255, 255, 255, 0.15) 65%,
    transparent 100%
  );
  transform: translateX(-100%);
  animation: banner-shimmer-sweep 1.8s infinite;
  pointer-events: none;
}

[data-theme='dark'] .banner-loading-shimmer,
:root:not([data-theme='light']) .banner-loading-shimmer {
  background: linear-gradient(
    90deg,
    transparent 0%,
    rgba(255, 255, 255, 0.03) 35%,
    rgba(255, 255, 255, 0.08) 50%,
    rgba(255, 255, 255, 0.03) 65%,
    transparent 100%
  );
}

@keyframes banner-shimmer-sweep {
  100% {
    transform: translateX(100%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .banner-loading-shimmer {
    animation: none;
    display: none;
  }
}

.banner-badge-modified {
  position: absolute;
  top: var(--space-2);
  left: var(--space-2);
  box-shadow: var(--shadow-sm);
  z-index: 1;
}

.form-image-banner .placeholder {
  font-size: var(--font-size-2xl);
  margin: auto;
}

.form-image-banner .banner-actions {
  position: absolute;
  left: var(--space-2);
  right: var(--space-2);
  bottom: var(--space-2);
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--space-2);
  z-index: 1;
}

.banner-reset-btn {
  color: var(--color-success);
}

@include container-down('cover-image-picker', 'mobile-sm') {
  .form-image-banner--banner .banner-reset-label {
    display: none;
  }

  .form-image-banner--banner .banner-reset-btn {
    padding: 0;
    gap: 0;
    width: var(--control-height-md, 46px);
    height: var(--control-height-md, 46px);
    min-width: var(--control-height-md, 46px);
    min-height: var(--control-height-md, 46px);
  }
}

.image-submodal {
  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
}

.dialog-image-preview {
  position: relative;
  width: 100%;
  height: 9rem;
  @include concentric-child($fallback: var(--radius-sm), $min: var(--radius-sm), $squircle: true);
  overflow: hidden;
  border: 1px solid var(--color-border-divider);
  background: var(--color-surface-sunken);
}

.dialog-preview-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.dialog-preview-badge {
  position: absolute;
  top: var(--space-2);
  left: var(--space-2);
  box-shadow: var(--shadow-sm);
  z-index: 1;
}

.suggestion-browse-bar {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  padding: var(--space-md);
  @include surface-sunken-box;
  @include concentric-parent($radius: var(--radius-sm), $inset: var(--space-md), $border: 1px);
}

.browse-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-sm);
  min-width: 0;
  font-size: var(--font-size-sm);
}

.browse-title {
  font-weight: 600;
  color: var(--color-text);
}

.browse-counter {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
}

.browse-search-row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-sm);
  align-items: stretch;
}

.browse-search-input {
  flex: 999 1 160px;
  min-width: 0;
}

.browse-search-btn {
  flex: 1 0 auto;
}

.browse-buttons {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(165px, 100%), 1fr));
  gap: var(--space-sm);
}

.browse-msg {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  font-style: italic;
}

.album-picker-btn {
  width: 100%;
}
</style>
