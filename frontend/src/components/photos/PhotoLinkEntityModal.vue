<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { Note, PhotoLink, PhotoLinkDomain } from '../../api/types';
import type { IconDef } from '../../utils/icon';
import type { IconGroup } from '../../stores/iconStyle';
import { api } from '../../api/client';
import { useAuthStore } from '../../stores/auth';
import { useDiaryStore } from '../../stores/diary';
import { useSpotsStore } from '../../stores/spots';
import { useExcursionsStore } from '../../stores/excursions';
import { useScheduleStore } from '../../stores/schedule';
import { usePhotosStore } from '../../stores/photos';
import { useToast } from '../../composables/useToast';
import { useErrorNotifier } from '../../composables/useErrorNotifier';
import { formatDate } from '../../utils/dateFormat';
import { spotCategoryMeta } from '../../utils/spotCategory';
import {
  computePhotoEntityRecommendations,
  type PhotoEntityRecommendation,
} from '../../utils/photoLinkRecommendations';
import { ACTION_ICONS } from '../../utils/actionIcons';
import { SECTION_ICON_DEFS } from '../../utils/sectionIcons';
import AppIcon from '../AppIcon.vue';
import Modal from '../Modal.vue';
import Badge from '../primitives/Badge.vue';
import Button from '../primitives/Button.vue';
import ButtonGroup from '../primitives/ButtonGroup.vue';
import CollapsibleFieldset from '../primitives/CollapsibleFieldset.vue';
import DropdownMenuItem from '../primitives/DropdownMenuItem.vue';
import EmptyState from '../primitives/EmptyState.vue';
import Input from '../primitives/Input.vue';
import LoadingSpinner from '../primitives/LoadingSpinner.vue';

const MAX_VISIBLE_PILLS = 8;

const props = withDefaults(
  defineProps<{
    modelValue: boolean;
    tripId: number;
    photoIds: number[];
    initialLinks?: PhotoLink[];
  }>(),
  {
    initialLinks: () => [],
  }
);

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'saved', summary: { linked: number; unlinked: number }): void;
}>();

const auth = useAuthStore();
const diaryStore = useDiaryStore();
const spotsStore = useSpotsStore();
const excursionsStore = useExcursionsStore();
const scheduleStore = useScheduleStore();
const photosStore = usePhotosStore();
const { showToast } = useToast();
const { notifyError } = useErrorNotifier();

const loading = ref(false);
const saving = ref(false);
const searchQuery = ref('');
const notes = ref<Note[]>([]);
const dismissedKeys = ref<Set<string>>(new Set());

const selectedDiaryIds = ref<number[]>([]);
const selectedSpotIds = ref<number[]>([]);
const selectedIdeaIds = ref<number[]>([]);
const selectedScheduleIds = ref<number[]>([]);
const selectedNoteIds = ref<number[]>([]);

const openDiary = ref(false);
const openSpots = ref(false);
const openIdeas = ref(false);
const openSchedule = ref(false);
const openNotes = ref(false);

const isSingleMode = computed(() => props.photoIds.length === 1);
const modalTitle = computed(() =>
  props.photoIds.length > 1 ? `${props.photoIds.length} Fotos zuordnen` : 'Objekt zuordnen'
);

const targetPhotos = computed(() => {
  const idSet = new Set(props.photoIds);
  return photosStore.photos.filter((photo) => idSet.has(photo.id));
});

const initialKeySet = computed(() => {
  const set = new Set<string>();

  if (!isSingleMode.value) {
    return set;
  }

  for (const link of props.initialLinks) {
    set.add(`${link.domain}:${link.entity_id}`);
  }

  return set;
});

const alreadyLinkedEverywhere = computed(() => {
  if (isSingleMode.value) {
    return initialKeySet.value;
  }

  const photos = targetPhotos.value;

  if (photos.length === 0) {
    return new Set<string>();
  }

  const firstKeys = new Set(photos[0].links.map((link) => `${link.domain}:${link.entity_id}`));

  for (const photo of photos.slice(1)) {
    const keys = new Set(photo.links.map((link) => `${link.domain}:${link.entity_id}`));

    for (const key of firstKeys) {
      if (!keys.has(key)) {
        firstKeys.delete(key);
      }
    }
  }

  return firstKeys;
});

const recommendationResult = computed(() =>
  computePhotoEntityRecommendations({
    photos: targetPhotos.value,
    diaryEntries: diaryStore.entries.filter((entry) => entry.trip_id === props.tripId),
    spots: spotsStore.spots.filter((spot) => spot.trip_id === props.tripId),
    excursions: excursionsStore.excursions.filter(
      (excursion) => excursion.trip_id === props.tripId
    ),
    scheduleItems: scheduleStore.items.filter((item) => item.trip_id === props.tripId),
    notes: notes.value.filter((note) => note.trip_id === props.tripId),
    currentUserId: auth.user?.id,
  })
);

const visibleRecommendations = computed(() =>
  recommendationResult.value.all
    .filter(
      (rec) => !alreadyLinkedEverywhere.value.has(rec.key) && !dismissedKeys.value.has(rec.key)
    )
    .slice(0, MAX_VISIBLE_PILLS)
);

const unacceptedRecommendations = computed(() =>
  visibleRecommendations.value.filter((rec) => !isEntitySelected(rec.domain, rec.entityId))
);

const queryLower = computed(() => searchQuery.value.trim().toLowerCase());

function matchesQuery(...parts: (string | null | undefined)[]): boolean {
  if (!queryLower.value) {
    return true;
  }

  return parts.some((part) => part?.toLowerCase().includes(queryLower.value));
}

function sortByRecommendation<T extends { recommendation?: PhotoEntityRecommendation }>(
  items: T[]
): T[] {
  return [...items].sort((left, right) => {
    const leftScore = left.recommendation?.score ?? 0;
    const rightScore = right.recommendation?.score ?? 0;
    return rightScore - leftScore;
  });
}

const diaryOptions = computed(() => {
  const myId = auth.user?.id;
  const items = diaryStore.entries
    .filter((entry) => entry.trip_id === props.tripId)
    .filter((entry) => !entry.is_draft || entry.author_id === myId)
    .map((entry) => {
      const dateText = entry.date ? formatDate(entry.date, { includeYear: false }) : '';
      const rawTitle =
        entry.title?.trim() || (dateText ? `Eintrag vom ${dateText}` : 'Tagebucheintrag');
      const label = entry.is_draft ? `${rawTitle} (Entwurf)` : rawTitle;
      const recommendation = recommendationResult.value.byKey.get(`diary:${entry.id}`);
      return { id: entry.id, label, sub: dateText, recommendation };
    })
    .filter((item) => matchesQuery(item.label, item.sub));
  return sortByRecommendation(items);
});

const spotOptions = computed(() => {
  const items = spotsStore.spots
    .filter((spot) => spot.trip_id === props.tripId)
    .map((spot) => ({
      id: spot.id,
      label: spot.title,
      category: spot.category,
      sub: spot.address || '',
      recommendation: recommendationResult.value.byKey.get(`spots:${spot.id}`),
    }))
    .filter((item) => matchesQuery(item.label, item.sub));
  return sortByRecommendation(items);
});

const ideaOptions = computed(() => {
  const items = excursionsStore.excursions
    .filter((ex) => ex.trip_id === props.tripId)
    .map((ex) => {
      const dateText = ex.date ? formatDate(ex.date, { includeYear: false }) : '';
      const recommendation = recommendationResult.value.byKey.get(`ideas:${ex.id}`);
      return { id: ex.id, label: ex.title, sub: dateText, recommendation };
    })
    .filter((item) => matchesQuery(item.label, item.sub));
  return sortByRecommendation(items);
});

const scheduleOptions = computed(() => {
  const items = scheduleStore.items
    .filter((item) => item.trip_id === props.tripId)
    .map((item) => {
      const dateText = item.date ? formatDate(item.date, { includeYear: false }) : '';
      const sub = [dateText, item.time].filter(Boolean).join(' · ');
      const recommendation = recommendationResult.value.byKey.get(`schedule:${item.id}`);
      return { id: item.id, label: item.title, sub, recommendation };
    })
    .filter((item) => matchesQuery(item.label, item.sub));
  return sortByRecommendation(items);
});

const noteOptions = computed(() => {
  const myId = auth.user?.id;
  const items = notes.value
    .filter((note) => note.trip_id === props.tripId)
    .filter((note) => note.is_draft !== 1 || note.created_by === myId)
    .map((note) => {
      const rawTitle = note.title?.trim() || 'Ohne Titel';
      const label = note.is_draft === 1 ? `${rawTitle} (Entwurf)` : rawTitle;
      const recommendation = recommendationResult.value.byKey.get(`notes:${note.id}`);
      return { id: note.id, label, recommendation };
    })
    .filter((item) => matchesQuery(item.label));
  return sortByRecommendation(items);
});

const hasAnyOptions = computed(
  () =>
    diaryOptions.value.length > 0 ||
    spotOptions.value.length > 0 ||
    ideaOptions.value.length > 0 ||
    scheduleOptions.value.length > 0 ||
    noteOptions.value.length > 0
);

function toggleInList(list: number[], id: number, checked: boolean): number[] {
  if (checked) {
    return list.includes(id) ? list : [...list, id];
  }

  return list.filter((item) => item !== id);
}

function selectedListFor(domain: PhotoLinkDomain): number[] {
  switch (domain) {
    case 'diary':
      return selectedDiaryIds.value;
    case 'spots':
      return selectedSpotIds.value;
    case 'ideas':
      return selectedIdeaIds.value;
    case 'schedule':
      return selectedScheduleIds.value;
    case 'notes':
      return selectedNoteIds.value;
  }
}

function isEntitySelected(domain: PhotoLinkDomain, entityId: number): boolean {
  return selectedListFor(domain).includes(entityId);
}

function setEntitySelected(domain: PhotoLinkDomain, entityId: number, checked: boolean) {
  switch (domain) {
    case 'diary':
      selectedDiaryIds.value = toggleInList(selectedDiaryIds.value, entityId, checked);
      break;
    case 'spots':
      selectedSpotIds.value = toggleInList(selectedSpotIds.value, entityId, checked);
      break;
    case 'ideas':
      selectedIdeaIds.value = toggleInList(selectedIdeaIds.value, entityId, checked);
      break;
    case 'schedule':
      selectedScheduleIds.value = toggleInList(selectedScheduleIds.value, entityId, checked);
      break;
    case 'notes':
      selectedNoteIds.value = toggleInList(selectedNoteIds.value, entityId, checked);
      break;
  }
}

function toggleRecommendation(rec: PhotoEntityRecommendation) {
  setEntitySelected(rec.domain, rec.entityId, !isEntitySelected(rec.domain, rec.entityId));
}

function dismissRecommendation(rec: PhotoEntityRecommendation) {
  const next = new Set(dismissedKeys.value);
  next.add(rec.key);
  dismissedKeys.value = next;
  setEntitySelected(rec.domain, rec.entityId, false);
}

function acceptAllRecommendations() {
  for (const rec of unacceptedRecommendations.value) {
    setEntitySelected(rec.domain, rec.entityId, true);
  }
}

function recommendationIcon(rec: PhotoEntityRecommendation): IconDef {
  switch (rec.domain) {
    case 'spots':
      return spotCategoryMeta(rec.category ?? null).tabler;
    case 'diary':
      return SECTION_ICON_DEFS.diary;
    case 'ideas':
      return SECTION_ICON_DEFS.excursions;
    case 'schedule':
      return SECTION_ICON_DEFS.calendar;
    case 'notes':
      return SECTION_ICON_DEFS.notes;
  }
}

function recommendationIconGroup(rec: PhotoEntityRecommendation): IconGroup {
  return rec.domain === 'spots' ? 'categories' : 'navigation';
}

const totalSelectedCount = computed(
  () =>
    selectedDiaryIds.value.length +
    selectedSpotIds.value.length +
    selectedIdeaIds.value.length +
    selectedScheduleIds.value.length +
    selectedNoteIds.value.length
);

const saveButtonLabel = computed(() => {
  if (isSingleMode.value) {
    return 'Speichern';
  }

  return totalSelectedCount.value > 0 ? `Zuordnen (${totalSelectedCount.value})` : 'Zuordnen';
});

const hasPendingChanges = computed(() => {
  if (!isSingleMode.value) {
    return totalSelectedCount.value > 0;
  }

  const currentKeys = new Set<string>();
  const domains: PhotoLinkDomain[] = ['diary', 'spots', 'ideas', 'schedule', 'notes'];

  for (const domain of domains) {
    for (const id of selectedListFor(domain)) {
      currentKeys.add(`${domain}:${id}`);
    }
  }

  if (currentKeys.size !== initialKeySet.value.size) {
    return true;
  }

  for (const key of currentKeys) {
    if (!initialKeySet.value.has(key)) {
      return true;
    }
  }

  return false;
});

function initSelection() {
  searchQuery.value = '';
  dismissedKeys.value = new Set();
  selectedDiaryIds.value = [];
  selectedSpotIds.value = [];
  selectedIdeaIds.value = [];
  selectedScheduleIds.value = [];
  selectedNoteIds.value = [];

  if (isSingleMode.value) {
    for (const link of props.initialLinks) {
      if (link.domain === 'diary') {
        selectedDiaryIds.value.push(link.entity_id);
      } else if (link.domain === 'spots') {
        selectedSpotIds.value.push(link.entity_id);
      } else if (link.domain === 'ideas') {
        selectedIdeaIds.value.push(link.entity_id);
      } else if (link.domain === 'schedule') {
        selectedScheduleIds.value.push(link.entity_id);
      } else if (link.domain === 'notes') {
        selectedNoteIds.value.push(link.entity_id);
      }
    }
  }

  openDiary.value = selectedDiaryIds.value.length > 0;
  openSpots.value = selectedSpotIds.value.length > 0;
  openIdeas.value = selectedIdeaIds.value.length > 0;
  openSchedule.value = selectedScheduleIds.value.length > 0;
  openNotes.value = selectedNoteIds.value.length > 0;
}

async function loadEntities() {
  if (!props.tripId || props.tripId <= 0) {
    return;
  }

  loading.value = true;

  try {
    const [, , , , loadedNotes] = await Promise.all([
      diaryStore.load(),
      spotsStore.load(),
      excursionsStore.load(),
      scheduleStore.load(),
      api.get<Note[]>(`/notes?trip_id=${props.tripId}`).catch(() => [] as Note[]),
    ]);
    notes.value = Array.isArray(loadedNotes) ? loadedNotes : [];
  } finally {
    loading.value = false;
  }
}

watch(
  () => props.modelValue,
  (open) => {
    if (!open) {
      return;
    }

    initSelection();
    void loadEntities();
  },
  { immediate: true }
);

watch(queryLower, (query) => {
  if (!query) {
    return;
  }

  if (diaryOptions.value.length > 0) {
    openDiary.value = true;
  }

  if (spotOptions.value.length > 0) {
    openSpots.value = true;
  }

  if (ideaOptions.value.length > 0) {
    openIdeas.value = true;
  }

  if (scheduleOptions.value.length > 0) {
    openSchedule.value = true;
  }

  if (noteOptions.value.length > 0) {
    openNotes.value = true;
  }
});

async function syncSinglePhotoLinks(
  photoId: number
): Promise<{ linked: number; unlinked: number; diaryChanged: boolean }> {
  const domains: PhotoLinkDomain[] = ['diary', 'spots', 'ideas', 'schedule', 'notes'];
  let linked = 0;
  let unlinked = 0;
  let diaryChanged = false;

  for (const domain of domains) {
    const selectedSet = new Set(selectedListFor(domain));
    const initialSet = new Set(
      props.initialLinks.filter((link) => link.domain === domain).map((link) => link.entity_id)
    );
    const toLink = [...selectedSet].filter((entityId) => !initialSet.has(entityId));
    const toUnlink = [...initialSet].filter((entityId) => !selectedSet.has(entityId));

    for (const entityId of toLink) {
      await photosStore.linkPhoto(photoId, domain, entityId);
      linked += 1;
    }

    for (const entityId of toUnlink) {
      await photosStore.unlinkPhoto(photoId, domain, entityId);
      unlinked += 1;
    }

    if (domain === 'diary' && (toLink.length > 0 || toUnlink.length > 0)) {
      diaryChanged = true;
    }
  }

  return { linked, unlinked, diaryChanged };
}

async function syncBulkPhotoLinks(): Promise<{ linked: number; diaryChanged: boolean }> {
  const domains: PhotoLinkDomain[] = ['diary', 'spots', 'ideas', 'schedule', 'notes'];
  let linked = 0;
  let diaryChanged = false;

  for (const domain of domains) {
    const entityIds = selectedListFor(domain);

    for (const entityId of entityIds) {
      const res = await photosStore.bulkLinkPhotos(props.tripId, props.photoIds, domain, entityId);
      linked += res.linked;
    }

    if (domain === 'diary' && entityIds.length > 0) {
      diaryChanged = true;
    }
  }

  return { linked, diaryChanged };
}

async function handleSave() {
  if (saving.value || props.photoIds.length === 0) {
    return;
  }

  saving.value = true;
  let linked = 0;
  let unlinked = 0;
  let diaryChanged = false;

  try {
    if (isSingleMode.value) {
      const result = await syncSinglePhotoLinks(props.photoIds[0]);
      linked = result.linked;
      unlinked = result.unlinked;
      diaryChanged = result.diaryChanged;
    } else {
      const result = await syncBulkPhotoLinks();
      linked = result.linked;
      diaryChanged = result.diaryChanged;
    }

    if (diaryChanged) {
      void diaryStore.load();
    }

    const parts: string[] = [];

    if (linked > 0) {
      parts.push(
        linked === 1 ? '1 Verknüpfung hinzugefügt' : `${linked} Verknüpfungen hinzugefügt`
      );
    }

    if (unlinked > 0) {
      parts.push(unlinked === 1 ? '1 Verknüpfung gelöst' : `${unlinked} Verknüpfungen gelöst`);
    }

    if (parts.length > 0) {
      showToast({ message: parts.join(' · '), type: 'success' });
    }

    emit('saved', { linked, unlinked });
    emit('update:modelValue', false);
  } catch (err) {
    notifyError(err, 'Zuordnung konnte nicht gespeichert werden');
  } finally {
    saving.value = false;
  }
}

function handleClose() {
  emit('update:modelValue', false);
}
</script>

<template>
  <Modal
    :model-value="modelValue"
    :title="modalTitle"
    size="md"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="link-modal-body">
      <Input
        v-model="searchQuery"
        type="search"
        placeholder="Tagebuch, Spots, Touren, Termine oder Notizen suchen…"
        aria-label="Objekte durchsuchen"
      />

      <section
        v-if="!loading && !queryLower && visibleRecommendations.length > 0"
        class="recommendations-box"
        aria-label="Smarte Empfehlungen"
      >
        <div class="recommendations-header">
          <span class="recommendations-title">
            <AppIcon
              :icon="ACTION_ICONS.sparkles"
              :size="15"
              group="actions"
              class="recommendations-title-icon"
            />
            <span>{{
              isSingleMode
                ? 'Empfehlungen für dieses Foto'
                : `Empfehlungen für ${photoIds.length} Fotos`
            }}</span>
          </span>
          <Button
            v-if="unacceptedRecommendations.length > 0"
            type="button"
            variant="ghost"
            size="sm"
            :icon="ACTION_ICONS.check"
            class="recommendations-accept-all"
            @click="acceptAllRecommendations"
          >
            {{
              unacceptedRecommendations.length > 1
                ? `Alle ${unacceptedRecommendations.length} übernehmen`
                : 'Übernehmen'
            }}
          </Button>
        </div>

        <div class="recommendations-pills">
          <div
            v-for="rec in visibleRecommendations"
            :key="rec.key"
            class="rec-pill"
            :class="isEntitySelected(rec.domain, rec.entityId) ? 'is-accepted' : 'has-dismiss'"
          >
            <button
              type="button"
              class="rec-pill-main"
              :aria-pressed="isEntitySelected(rec.domain, rec.entityId)"
              :title="`${rec.label} (${rec.reason})`"
              @click="toggleRecommendation(rec)"
            >
              <AppIcon
                :icon="
                  isEntitySelected(rec.domain, rec.entityId)
                    ? ACTION_ICONS.check
                    : recommendationIcon(rec)
                "
                :size="14"
                :group="
                  isEntitySelected(rec.domain, rec.entityId)
                    ? 'actions'
                    : recommendationIconGroup(rec)
                "
                class="rec-pill-icon"
              />
              <span class="rec-pill-label">{{ rec.label }}</span>
              <span class="rec-pill-reason">{{ rec.reason }}</span>
            </button>
            <button
              v-if="!isEntitySelected(rec.domain, rec.entityId)"
              type="button"
              class="rec-pill-dismiss"
              :aria-label="`Vorschlag ${rec.label} ablehnen`"
              title="Vorschlag ablehnen"
              @click="dismissRecommendation(rec)"
            >
              <AppIcon :icon="ACTION_ICONS.close" :size="12" group="actions" />
            </button>
          </div>
        </div>
      </section>

      <div v-if="loading" class="link-loading" role="status" aria-live="polite">
        <LoadingSpinner size="md" />
        <span>Objekte werden geladen…</span>
      </div>

      <EmptyState
        v-else-if="!hasAnyOptions"
        :icon="ACTION_ICONS.search"
        title="Keine passenden Objekte gefunden"
        description="Passe deinen Suchbegriff an oder lege zuerst ein Objekt im Urlaub an."
      />

      <div v-else class="link-sections">
        <CollapsibleFieldset
          v-if="diaryOptions.length"
          v-model="openDiary"
          label="Tagebucheinträge"
          :count="selectedDiaryIds.length ? `(${selectedDiaryIds.length} ausgewählt)` : undefined"
          :icon="SECTION_ICON_DEFS.diary"
          icon-group="navigation"
        >
          <div class="entity-option-list">
            <DropdownMenuItem
              v-for="item in diaryOptions"
              :key="`diary-${item.id}`"
              multiselect
              :input-id="`link-diary-${item.id}`"
              :checked="selectedDiaryIds.includes(item.id)"
              :active="selectedDiaryIds.includes(item.id)"
              :value="item.id"
              :label="item.label"
              :class="{
                'is-recommended-row':
                  Boolean(item.recommendation) && !selectedDiaryIds.includes(item.id),
              }"
              @update:checked="selectedDiaryIds = toggleInList(selectedDiaryIds, item.id, $event)"
            >
              <template v-if="item.recommendation || item.sub" #trailing>
                <Badge
                  v-if="item.recommendation"
                  variant="warning"
                  size="sm"
                  class="rec-inline-badge"
                >
                  <AppIcon :icon="ACTION_ICONS.recommended" :size="12" group="actions" />
                  {{ item.recommendation.reason }}
                </Badge>
                <span v-else-if="item.sub" class="entity-meta">{{ item.sub }}</span>
              </template>
            </DropdownMenuItem>
          </div>
        </CollapsibleFieldset>

        <CollapsibleFieldset
          v-if="spotOptions.length"
          v-model="openSpots"
          label="Spots & Unterkünfte"
          :count="selectedSpotIds.length ? `(${selectedSpotIds.length} ausgewählt)` : undefined"
          :icon="SECTION_ICON_DEFS.map"
          icon-group="navigation"
        >
          <div class="entity-option-list">
            <DropdownMenuItem
              v-for="item in spotOptions"
              :key="`spot-${item.id}`"
              multiselect
              :input-id="`link-spot-${item.id}`"
              :icon="spotCategoryMeta(item.category).tabler"
              icon-group="categories"
              :icon-size="14"
              :checked="selectedSpotIds.includes(item.id)"
              :active="selectedSpotIds.includes(item.id)"
              :value="item.id"
              :label="item.label"
              :class="{
                'is-recommended-row':
                  Boolean(item.recommendation) && !selectedSpotIds.includes(item.id),
              }"
              @update:checked="selectedSpotIds = toggleInList(selectedSpotIds, item.id, $event)"
            >
              <template v-if="item.recommendation" #trailing>
                <Badge variant="warning" size="sm" class="rec-inline-badge">
                  <AppIcon :icon="ACTION_ICONS.recommended" :size="12" group="actions" />
                  {{ item.recommendation.reason }}
                </Badge>
              </template>
            </DropdownMenuItem>
          </div>
        </CollapsibleFieldset>

        <CollapsibleFieldset
          v-if="ideaOptions.length"
          v-model="openIdeas"
          label="Touren"
          :count="selectedIdeaIds.length ? `(${selectedIdeaIds.length} ausgewählt)` : undefined"
          :icon="SECTION_ICON_DEFS.excursions"
          icon-group="navigation"
        >
          <div class="entity-option-list">
            <DropdownMenuItem
              v-for="item in ideaOptions"
              :key="`idea-${item.id}`"
              multiselect
              :input-id="`link-idea-${item.id}`"
              :checked="selectedIdeaIds.includes(item.id)"
              :active="selectedIdeaIds.includes(item.id)"
              :value="item.id"
              :label="item.label"
              :class="{
                'is-recommended-row':
                  Boolean(item.recommendation) && !selectedIdeaIds.includes(item.id),
              }"
              @update:checked="selectedIdeaIds = toggleInList(selectedIdeaIds, item.id, $event)"
            >
              <template v-if="item.recommendation || item.sub" #trailing>
                <Badge
                  v-if="item.recommendation"
                  variant="warning"
                  size="sm"
                  class="rec-inline-badge"
                >
                  <AppIcon :icon="ACTION_ICONS.recommended" :size="12" group="actions" />
                  {{ item.recommendation.reason }}
                </Badge>
                <span v-else-if="item.sub" class="entity-meta">{{ item.sub }}</span>
              </template>
            </DropdownMenuItem>
          </div>
        </CollapsibleFieldset>

        <CollapsibleFieldset
          v-if="scheduleOptions.length"
          v-model="openSchedule"
          label="Termine"
          :count="
            selectedScheduleIds.length ? `(${selectedScheduleIds.length} ausgewählt)` : undefined
          "
          :icon="SECTION_ICON_DEFS.calendar"
          icon-group="navigation"
        >
          <div class="entity-option-list">
            <DropdownMenuItem
              v-for="item in scheduleOptions"
              :key="`schedule-${item.id}`"
              multiselect
              :input-id="`link-schedule-${item.id}`"
              :checked="selectedScheduleIds.includes(item.id)"
              :active="selectedScheduleIds.includes(item.id)"
              :value="item.id"
              :label="item.label"
              :class="{
                'is-recommended-row':
                  Boolean(item.recommendation) && !selectedScheduleIds.includes(item.id),
              }"
              @update:checked="
                selectedScheduleIds = toggleInList(selectedScheduleIds, item.id, $event)
              "
            >
              <template v-if="item.recommendation || item.sub" #trailing>
                <Badge
                  v-if="item.recommendation"
                  variant="warning"
                  size="sm"
                  class="rec-inline-badge"
                >
                  <AppIcon :icon="ACTION_ICONS.recommended" :size="12" group="actions" />
                  {{ item.recommendation.reason }}
                </Badge>
                <span v-else-if="item.sub" class="entity-meta">{{ item.sub }}</span>
              </template>
            </DropdownMenuItem>
          </div>
        </CollapsibleFieldset>

        <CollapsibleFieldset
          v-if="noteOptions.length"
          v-model="openNotes"
          label="Notizen"
          :count="selectedNoteIds.length ? `(${selectedNoteIds.length} ausgewählt)` : undefined"
          :icon="SECTION_ICON_DEFS.notes"
          icon-group="navigation"
        >
          <div class="entity-option-list">
            <DropdownMenuItem
              v-for="item in noteOptions"
              :key="`note-${item.id}`"
              multiselect
              :input-id="`link-note-${item.id}`"
              :checked="selectedNoteIds.includes(item.id)"
              :active="selectedNoteIds.includes(item.id)"
              :value="item.id"
              :label="item.label"
              :class="{
                'is-recommended-row':
                  Boolean(item.recommendation) && !selectedNoteIds.includes(item.id),
              }"
              @update:checked="selectedNoteIds = toggleInList(selectedNoteIds, item.id, $event)"
            >
              <template v-if="item.recommendation" #trailing>
                <Badge variant="warning" size="sm" class="rec-inline-badge">
                  <AppIcon :icon="ACTION_ICONS.recommended" :size="12" group="actions" />
                  {{ item.recommendation.reason }}
                </Badge>
              </template>
            </DropdownMenuItem>
          </div>
        </CollapsibleFieldset>
      </div>

      <ButtonGroup align="end" no-margin class="link-footer">
        <Button type="button" variant="secondary" :disabled="saving" @click="handleClose">
          Abbrechen
        </Button>
        <Button
          type="button"
          variant="primary"
          :loading="saving"
          :disabled="!hasPendingChanges || saving"
          @click="handleSave"
        >
          {{ saveButtonLabel }}
        </Button>
      </ButtonGroup>
    </div>
  </Modal>
</template>

<style lang="scss" scoped>
.link-modal-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
}

.recommendations-box {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  padding: var(--space-sm);
  background: color-mix(in srgb, var(--color-warning) 9%, var(--color-surface));
  border: 1px solid color-mix(in srgb, var(--color-warning) 35%, var(--color-border-divider));
  @include concentric-parent($radius: var(--radius-md), $inset: var(--space-sm), $border: 1px);
}

.recommendations-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-xs);
}

.recommendations-title {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  font-size: var(--font-size-xs);
  font-weight: 700;
  color: var(--color-text);
}

.recommendations-title-icon {
  color: var(--color-warning-dark);
}

.recommendations-accept-all {
  flex-shrink: 0;
}

.recommendations-pills {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-xs);
}

.rec-pill {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2xs);
  max-width: 100%;
  min-width: 0;
  border-radius: var(--radius-pill);
  border: 1px solid color-mix(in srgb, var(--color-warning) 42%, var(--color-border-divider));
  background: var(--color-badge-warning-bg, var(--color-warning-tint));
  color: var(--color-warning-dark);
  transition:
    background-color var(--transition-fast),
    border-color var(--transition-fast),
    color var(--transition-fast),
    transform var(--transition-fast);
}

.rec-pill.has-dismiss {
  @include concentric-pill(
    $padding-block: var(--space-2xs),
    $padding-inline: var(--space-sm),
    $circle-end: true
  );
}

.rec-pill.is-accepted {
  @include concentric-pill($padding-block: var(--space-2xs), $padding-inline: var(--space-sm));
  background: var(--color-primary-tint);
  border-color: color-mix(in srgb, var(--color-primary) 55%, var(--color-border-divider));
  color: var(--color-primary-dark);
}

.rec-pill-main {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  min-width: 0;
  padding: 0;
  border: none;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: var(--font-size-xs);
  font-weight: 600;
  cursor: pointer;
  text-align: left;
  min-height: 22px;
}

.rec-pill-main:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
  outline-offset: 2px;
  border-radius: var(--radius-pill);
}

.rec-pill-icon {
  flex-shrink: 0;
}

.rec-pill-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 180px;
}

.rec-pill-reason {
  font-weight: 500;
  opacity: 0.78;
  white-space: nowrap;
  flex-shrink: 0;
}

.rec-pill-reason::before {
  content: '·';
  margin-right: var(--space-1);
}

.rec-pill-dismiss {
  @include touch-target($expand: true);
  width: 22px;
  height: 22px;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: none;
  border-radius: var(--radius-pill);
  background: transparent;
  color: inherit;
  opacity: 0.75;
  cursor: pointer;
  padding: 0;
  transition:
    background-color var(--transition-fast),
    opacity var(--transition-fast),
    transform var(--transition-fast);
}

@include can-hover {
  .rec-pill:hover {
    transform: translateY(-1px);
  }

  .rec-pill-dismiss:hover {
    opacity: 1;
    background: color-mix(in srgb, currentColor 16%, transparent);
  }
}

.rec-pill-dismiss:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
  outline-offset: 1px;
}

.link-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-sm);
  padding: var(--space-xl) var(--space-md);
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

.link-sections {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  max-height: 50vh;
  overflow-y: auto;
  padding-right: var(--space-2xs);
}

.entity-option-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2xs);
}

.is-recommended-row {
  background: color-mix(in srgb, var(--color-warning) 10%, transparent);
}

.rec-inline-badge {
  flex-shrink: 0;
}

.entity-meta {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  white-space: nowrap;
}

.link-footer {
  padding-top: var(--space-xs);
  @include divider-engraved('top');
}

@media (prefers-reduced-motion: reduce) {
  .rec-pill,
  .rec-pill-dismiss {
    transition: none;
    transform: none;
  }
}
</style>
