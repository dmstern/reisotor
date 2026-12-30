<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import type { TripPhoto } from '../../api/types';
import { useAuthStore } from '../../stores/auth';
import { useTripStore } from '../../stores/trip';
import { usePhotosStore } from '../../stores/photos';
import { usePhotosFilter, type PhotoDayGroup } from '../../composables/usePhotosFilter';
import { useToast } from '../../composables/useToast';
import { formatDate } from '../../utils/dateFormat';
import {
  addDismissedMismatchKeys,
  loadDismissedMismatchKeys,
  removeDismissedMismatchKeys,
} from '../../utils/dismissedMismatchAlerts';
import {
  computeRecommendedPhotos,
  type PhotoRecommendContext,
} from '../../utils/photoLinkRecommendations';
import { ACTION_ICONS } from '../../utils/actionIcons';
import { SECTION_ICON_DEFS } from '../../utils/sectionIcons';
import AppIcon from '../AppIcon.vue';
import Modal from '../Modal.vue';
import Alert from '../primitives/Alert.vue';
import Badge from '../primitives/Badge.vue';
import Button from '../primitives/Button.vue';
import ButtonGroup from '../primitives/ButtonGroup.vue';
import Checkbox from '../primitives/Checkbox.vue';
import EmptyState from '../primitives/EmptyState.vue';
import IconButton from '../primitives/IconButton.vue';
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

const DISMISS_TOAST_DURATION_MS = 8000;
const MAX_INDIVIDUAL_MISMATCH_ROWS = 3;

const auth = useAuthStore();
const tripStore = useTripStore();
const photosStore = usePhotosStore();
const { showToast } = useToast();

const loading = ref(false);
const selectedIds = ref<number[]>([]);
const lastSelectedId = ref<number | null>(null);
const dismissedMismatchKeys = ref<Set<string>>(new Set());
const pickerGroupsRef = ref<HTMLElement | null>(null);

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

const selectableFilteredPhotos = computed(() =>
  filteredPhotos.value.filter((photo) => !isPhotoDisabled(photo))
);

const allSelectableSelected = computed(
  () =>
    selectableFilteredPhotos.value.length > 0 &&
    selectableFilteredPhotos.value.every((photo) => selectedIds.value.includes(photo.id))
);

const selectedCount = computed(() => selectedIds.value.length);

const contextDates = computed(() =>
  Array.from(new Set((props.recommendContext?.dates ?? []).filter(Boolean))).sort()
);

const contextDatesSet = computed(() => new Set(contextDates.value));

function mismatchCaseKey(photoId: number): string {
  return `photo-picker:${props.tripId}:${contextDates.value.join(',')}|photo:${photoId}`;
}

const mismatchedSelectedPhotos = computed(() => {
  if (contextDatesSet.value.size === 0 || selectedIds.value.length === 0) {
    return [];
  }

  const byId = new Map(allPhotos.value.map((photo) => [photo.id, photo]));
  const result: TripPhoto[] = [];

  for (const id of selectedIds.value) {
    const photo = byId.get(id);

    if (!photo || photo.date_source === 'upload' || !photo.effective_date) {
      continue;
    }

    if (!contextDatesSet.value.has(photo.effective_date)) {
      result.push(photo);
    }
  }

  return result;
});

const visibleMismatchedPhotos = computed(() =>
  mismatchedSelectedPhotos.value.filter(
    (photo) => !dismissedMismatchKeys.value.has(mismatchCaseKey(photo.id))
  )
);

const mismatchDisplayRows = computed(() => {
  const photos = visibleMismatchedPhotos.value;

  if (photos.length <= MAX_INDIVIDUAL_MISMATCH_ROWS) {
    return photos.map((photo) => ({
      key: `photo:${photo.id}`,
      label: photo.caption?.trim() || photo.original_name || 'Foto',
      meta: `vom ${formatDate(photo.effective_date)}`,
      photoIds: [photo.id],
    }));
  }

  const grouped = new Map<string, number[]>();

  for (const photo of photos) {
    const list = grouped.get(photo.effective_date) ?? [];
    list.push(photo.id);
    grouped.set(photo.effective_date, list);
  }

  return Array.from(grouped.entries())
    .sort(([leftDate], [rightDate]) => leftDate.localeCompare(rightDate))
    .map(([date, ids]) => ({
      key: `date:${date}`,
      label:
        ids.length === 1
          ? `1 Foto vom ${formatDate(date)}`
          : `${ids.length} Fotos vom ${formatDate(date)}`,
      meta: '',
      photoIds: ids,
    }));
});

function unselectPhotoIds(idsToRemove: number[]) {
  const removeSet = new Set(idsToRemove);
  selectedIds.value = selectedIds.value.filter((id) => !removeSet.has(id));
}

function unselectAllMismatchedPhotos() {
  unselectPhotoIds(visibleMismatchedPhotos.value.map((photo) => photo.id));
}

function handleDismissMismatchAlert() {
  const keysToDismiss = visibleMismatchedPhotos.value.map((photo) => mismatchCaseKey(photo.id));

  if (keysToDismiss.length === 0) {
    return;
  }

  dismissedMismatchKeys.value = addDismissedMismatchKeys(keysToDismiss, auth.user?.id);
  showToast({
    message: 'Datums-Hinweis für diese Auswahl ausgeblendet.',
    type: 'info',
    duration: DISMISS_TOAST_DURATION_MS,
    action: {
      label: 'Wieder anzeigen',
      onClick: () => {
        dismissedMismatchKeys.value = removeDismissedMismatchKeys(keysToDismiss, auth.user?.id);
      },
    },
  });
}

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

const recommendedDayGroups = computed<PhotoDayGroup[]>(() => {
  if (contextDatesSet.value.size === 0) {
    return [];
  }

  return dayGroups.value.filter((group) => contextDatesSet.value.has(group.date));
});

function isRecommendedDay(date: string): boolean {
  return contextDatesSet.value.has(date);
}

function unselectedInGroupIds(group: PhotoDayGroup): number[] {
  return selectableInGroup(group)
    .map((photo) => photo.id)
    .filter((id) => !selectedIds.value.includes(id));
}

function selectAllInGroup(group: PhotoDayGroup) {
  if (!props.multiple) {
    return;
  }

  const toAdd = unselectedInGroupIds(group);

  if (toAdd.length === 0) {
    return;
  }

  selectedIds.value = [...selectedIds.value, ...toAdd];
}

const unselectedRecommendedDayPhotoIds = computed(() =>
  recommendedDayGroups.value.flatMap((group) => unselectedInGroupIds(group))
);

function selectAllRecommendedDays() {
  if (!props.multiple || unselectedRecommendedDayPhotoIds.value.length === 0) {
    return;
  }

  const nextSet = new Set([...selectedIds.value, ...unselectedRecommendedDayPhotoIds.value]);
  selectedIds.value = Array.from(nextSet);
}

function scrollToDayGroup(date: string) {
  const container = pickerGroupsRef.value;

  if (!container) {
    return;
  }

  const target = Array.from(container.querySelectorAll<HTMLElement>('[data-day-date]')).find(
    (el) => el.dataset.dayDate === date
  );

  if (!target) {
    return;
  }

  const prefersReducedMotion =
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  target.scrollIntoView({
    behavior: prefersReducedMotion ? 'auto' : 'smooth',
    block: 'start',
  });
}

const gpsFallbackRecommendedPhotos = computed(() =>
  recommendedDayGroups.value.length === 0 ? recommendedPhotos.value : []
);

const unselectedGpsFallbackIds = computed(() =>
  gpsFallbackRecommendedPhotos.value
    .map((photo) => photo.id)
    .filter((id) => !selectedIds.value.includes(id))
);

function selectAllGpsFallback() {
  if (!props.multiple || unselectedGpsFallbackIds.value.length === 0) {
    return;
  }

  selectedIds.value = [...selectedIds.value, ...unselectedGpsFallbackIds.value];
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

function togglePhoto(photo: TripPhoto, shiftKey = false) {
  if (isPhotoDisabled(photo)) {
    return;
  }

  if (!props.multiple) {
    selectedIds.value = selectedIds.value[0] === photo.id ? [] : [photo.id];
    lastSelectedId.value = photo.id;
    return;
  }

  if (shiftKey && lastSelectedId.value != null && lastSelectedId.value !== photo.id) {
    const flat = selectableFilteredPhotos.value;
    const startIdx = flat.findIndex((item) => item.id === lastSelectedId.value);
    const endIdx = flat.findIndex((item) => item.id === photo.id);

    if (startIdx !== -1 && endIdx !== -1) {
      const from = Math.min(startIdx, endIdx);
      const to = Math.max(startIdx, endIdx);
      const nextSet = new Set(selectedIds.value);

      for (let i = from; i <= to; i += 1) {
        nextSet.add(flat[i].id);
      }

      selectedIds.value = Array.from(nextSet);
      lastSelectedId.value = photo.id;
      return;
    }
  }

  const idx = selectedIds.value.indexOf(photo.id);

  if (idx >= 0) {
    selectedIds.value = selectedIds.value.filter((id) => id !== photo.id);
  } else {
    selectedIds.value = [...selectedIds.value, photo.id];
  }

  lastSelectedId.value = photo.id;
}

function selectableInGroup(group: PhotoDayGroup): TripPhoto[] {
  return group.photos.filter((photo) => !isPhotoDisabled(photo));
}

function isDayAllSelected(group: PhotoDayGroup): boolean {
  const selectable = selectableInGroup(group);
  return selectable.length > 0 && selectable.every((photo) => selectedIds.value.includes(photo.id));
}

function isDayPartiallySelected(group: PhotoDayGroup): boolean {
  const selectable = selectableInGroup(group);
  const count = selectable.filter((photo) => selectedIds.value.includes(photo.id)).length;
  return count > 0 && count < selectable.length;
}

function toggleSelectDay(group: PhotoDayGroup) {
  const selectable = selectableInGroup(group);
  const nextSet = new Set(selectedIds.value);
  const allSelected = isDayAllSelected(group);

  for (const photo of selectable) {
    if (allSelected) {
      nextSet.delete(photo.id);
    } else {
      nextSet.add(photo.id);
    }
  }

  selectedIds.value = Array.from(nextSet);
}

function selectAllFiltered() {
  if (!props.multiple) {
    return;
  }

  const nextSet = new Set(selectedIds.value);

  for (const photo of selectableFilteredPhotos.value) {
    nextSet.add(photo.id);
  }

  selectedIds.value = Array.from(nextSet);
}

function clearSelection() {
  selectedIds.value = [];
  lastSelectedId.value = null;
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function handleKeydown(event: KeyboardEvent) {
  if (!props.modelValue || !props.multiple) {
    return;
  }

  if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'a') {
    return;
  }

  if (isTypingTarget(document.activeElement)) {
    return;
  }

  event.preventDefault();
  selectAllFiltered();
}

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('keydown', handleKeydown);
  }
});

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
    if (typeof window !== 'undefined') {
      if (open) {
        window.addEventListener('keydown', handleKeydown);
      } else {
        window.removeEventListener('keydown', handleKeydown);
      }
    }

    if (!open) {
      return;
    }

    selectedIds.value = [];
    lastSelectedId.value = null;
    dismissedMismatchKeys.value = loadDismissedMismatchKeys(auth.user?.id);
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

      <div
        v-if="multiple && !loading && selectableFilteredPhotos.length > 0"
        class="picker-selection-bar"
      >
        <div class="picker-selection-meta">
          <span class="picker-selection-count">{{
            selectedCount > 0
              ? `${selectedCount} ausgewählt`
              : `${selectableFilteredPhotos.length} auswählbar`
          }}</span>
          <span class="picker-selection-hint">Shift für Bereich</span>
        </div>
        <div class="picker-selection-actions">
          <Button
            v-if="!allSelectableSelected"
            type="button"
            variant="ghost"
            size="sm"
            :icon="ACTION_ICONS.checklist"
            @click="selectAllFiltered"
          >
            Alle auswählen
          </Button>
          <Button
            v-if="selectedCount > 0"
            type="button"
            variant="ghost"
            size="sm"
            :icon="ACTION_ICONS.close"
            @click="clearSelection"
          >
            Auswahl aufheben
          </Button>
        </div>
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

      <template v-else>
        <section
          v-if="recommendedDayGroups.length > 0"
          class="picker-recommended-banner"
          aria-label="Empfohlene Tage"
        >
          <div v-if="recommendedDayGroups.length === 1" class="picker-recommended-row">
            <span class="picker-recommended-title">
              <AppIcon
                :icon="ACTION_ICONS.sparkles"
                :size="15"
                group="actions"
                class="picker-recommended-icon"
              />
              <span>Empfohlen: {{ recommendedDayGroups[0].label }}</span>
              <span class="picker-day-count">({{ recommendedDayGroups[0].photos.length }})</span>
            </span>
            <div class="picker-recommended-actions">
              <Button
                v-if="multiple && unselectedInGroupIds(recommendedDayGroups[0]).length > 0"
                type="button"
                variant="ghost"
                size="sm"
                :icon="ACTION_ICONS.check"
                @click="selectAllInGroup(recommendedDayGroups[0])"
              >
                Alle {{ unselectedInGroupIds(recommendedDayGroups[0]).length }} auswählen
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                :icon="ACTION_ICONS.chevronDown"
                @click="scrollToDayGroup(recommendedDayGroups[0].date)"
              >
                Zum Tag springen
              </Button>
            </div>
          </div>
          <template v-else>
            <div class="picker-recommended-row">
              <span class="picker-recommended-title">
                <AppIcon
                  :icon="ACTION_ICONS.sparkles"
                  :size="15"
                  group="actions"
                  class="picker-recommended-icon"
                />
                <span>Empfohlene Tage</span>
              </span>
              <Button
                v-if="multiple && unselectedRecommendedDayPhotoIds.length > 0"
                type="button"
                variant="ghost"
                size="sm"
                :icon="ACTION_ICONS.check"
                @click="selectAllRecommendedDays"
              >
                Alle {{ unselectedRecommendedDayPhotoIds.length }} auswählen
              </Button>
            </div>
            <div class="picker-recommended-day-chips">
              <Button
                v-for="group in recommendedDayGroups"
                :key="`jump-${group.date}`"
                type="button"
                variant="ghost"
                size="sm"
                :icon="ACTION_ICONS.chevronDown"
                @click="scrollToDayGroup(group.date)"
              >
                {{ group.label }} ({{ group.photos.length }})
              </Button>
            </div>
          </template>
        </section>

        <div ref="pickerGroupsRef" class="picker-groups">
          <section
            v-if="gpsFallbackRecommendedPhotos.length > 0"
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
                v-if="multiple && unselectedGpsFallbackIds.length > 0"
                type="button"
                variant="ghost"
                size="sm"
                :icon="ACTION_ICONS.check"
                @click="selectAllGpsFallback"
              >
                Alle {{ unselectedGpsFallbackIds.length }} auswählen
              </Button>
            </div>
            <div class="picker-grid">
              <PhotoGridTile
                v-for="photo in gpsFallbackRecommendedPhotos"
                :key="`rec-${photo.id}`"
                :photo="photo"
                :selection-mode="true"
                :selected="selectedIds.includes(photo.id)"
                :disabled="isPhotoDisabled(photo)"
                :disabled-label="disabledLabel"
                :current-user-id="currentUserId"
                @open="(picked) => togglePhoto(picked, false)"
                @toggle-select="togglePhoto"
              />
            </div>
          </section>

          <section
            v-for="group in dayGroups"
            :key="group.date"
            :data-day-date="group.date"
            class="picker-day-group"
            :class="{ 'picker-day-group--recommended': isRecommendedDay(group.date) }"
          >
            <div class="picker-day-header">
              <Checkbox
                v-if="multiple && selectableInGroup(group).length > 0"
                size="sm"
                :checked="isDayAllSelected(group)"
                :indeterminate="isDayPartiallySelected(group)"
                :aria-label="`Alle Fotos vom ${group.label} auswählen`"
                @change="toggleSelectDay(group)"
              />
              <AppIcon
                v-if="isRecommendedDay(group.date)"
                :icon="ACTION_ICONS.sparkles"
                :size="15"
                group="actions"
                class="picker-recommended-icon"
              />
              <h3 class="picker-day-title">{{ group.label }}</h3>
              <Badge v-if="isRecommendedDay(group.date)" variant="primary" size="sm"
                >Empfohlen</Badge
              >
              <Badge
                v-if="group.tripDayLabel"
                :variant="isRecommendedDay(group.date) ? 'default' : 'primary'"
                size="sm"
              >
                {{ group.tripDayLabel }}
              </Badge>
              <span class="picker-day-count">{{ group.photos.length }}</span>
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
                @open="(picked) => togglePhoto(picked, false)"
                @toggle-select="togglePhoto"
              />
            </div>
          </section>
        </div>
      </template>

      <Alert
        v-if="visibleMismatchedPhotos.length > 0"
        variant="warning"
        size="sm"
        :icon="ACTION_ICONS.warning"
        dismissible
        dismiss-label="Datums-Hinweis ausblenden"
        class="picker-mismatch-alert"
        data-testid="photo-picker-date-mismatch-alert"
        @dismiss="handleDismissMismatchAlert"
      >
        <div class="mismatch-alert-content">
          <span class="mismatch-alert-header">{{
            contextDates.length === 1
              ? `Folgende ausgewählte Fotos haben ein anderes Datum (${formatDate(contextDates[0])}):`
              : 'Folgende ausgewählte Fotos haben ein anderes Datum als dieses Objekt:'
          }}</span>
          <ul class="mismatch-list">
            <li v-for="row in mismatchDisplayRows" :key="row.key">
              <div class="mismatch-item-row">
                <span>
                  <strong>{{ row.label }}</strong>
                  <template v-if="row.meta"> ({{ row.meta }})</template>
                </span>
                <IconButton
                  variant="ghost"
                  size="xs"
                  :icon="ACTION_ICONS.close"
                  :title="`${row.label} abwählen`"
                  :aria-label="`${row.label} abwählen`"
                  class="mismatch-item-remove"
                  @click="unselectPhotoIds(row.photoIds)"
                />
              </div>
            </li>
          </ul>
          <div class="mismatch-alert-actions">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              :icon="ACTION_ICONS.close"
              @click="unselectAllMismatchedPhotos"
            >
              {{
                visibleMismatchedPhotos.length > 1
                  ? `Alle ${visibleMismatchedPhotos.length} Fotos abwählen`
                  : 'Foto abwählen'
              }}
            </Button>
          </div>
        </div>
      </Alert>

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
  background: color-mix(in srgb, var(--color-primary) 7%, var(--color-surface));
  border: 1px solid color-mix(in srgb, var(--color-primary) 28%, var(--color-border-divider));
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
  color: var(--color-primary);
}

.picker-day-group {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
}

.picker-recommended-banner {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  padding: var(--space-xs) var(--space-sm);
  background: color-mix(in srgb, var(--color-primary) 7%, var(--color-surface));
  border: 1px solid color-mix(in srgb, var(--color-primary) 28%, var(--color-border-divider));
  @include concentric-parent($radius: var(--radius-md), $inset: var(--space-sm), $border: 1px);
}

.picker-recommended-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-xs);
}

.picker-recommended-actions,
.picker-recommended-day-chips {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2xs);
}

.picker-day-group--recommended {
  padding: var(--space-sm);
  background: color-mix(in srgb, var(--color-primary) 7%, var(--color-surface));
  border: 1px solid color-mix(in srgb, var(--color-primary) 28%, var(--color-border-divider));
  @include concentric-parent($radius: var(--radius-md), $inset: var(--space-sm), $border: 1px);
}

.picker-selection-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-xs);
  min-height: 32px;
}

.picker-selection-meta {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
}

.picker-selection-count {
  font-weight: 600;
  color: var(--color-text);
}

.picker-selection-hint {
  display: none;
  opacity: 0.78;
}

@include can-hover {
  .picker-selection-hint {
    display: inline;
  }
}

.picker-selection-actions {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2xs);
}

.picker-day-header {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  flex-wrap: wrap;
}

.picker-day-title {
  margin: 0;
  font-size: var(--font-size-sm);
  font-weight: 700;
  color: var(--color-text);
}

.picker-day-count {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
}

.picker-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(116px, 100%), 1fr));
  gap: var(--space-xs);
}

.picker-mismatch-alert {
  margin: 0;
}

.mismatch-alert-content {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  font-size: var(--font-size-xs);
}

.mismatch-alert-header {
  font-weight: 600;
}

.mismatch-list {
  margin: 0;
  padding-left: var(--space-lg);
  display: flex;
  flex-direction: column;
  gap: var(--space-2xs);
}

.mismatch-item-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-xs);
}

.mismatch-item-remove {
  flex-shrink: 0;
  color: inherit;
}

.mismatch-alert-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-xs);
  margin-top: var(--space-2xs);
}

.picker-footer {
  padding-top: var(--space-xs);
  @include divider-engraved('top');
}
</style>
