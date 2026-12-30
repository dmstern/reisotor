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
  expandDateRange,
  type PhotoEntityRecommendation,
} from '../../utils/photoLinkRecommendations';
import {
  addDismissedMismatchKeys,
  loadDismissedMismatchKeys,
  removeDismissedMismatchKeys,
} from '../../utils/dismissedMismatchAlerts';
import { ACTION_ICONS } from '../../utils/actionIcons';
import { SECTION_ICON_DEFS } from '../../utils/sectionIcons';
import AppIcon from '../AppIcon.vue';
import Modal from '../Modal.vue';
import Alert from '../primitives/Alert.vue';
import Badge from '../primitives/Badge.vue';
import Button from '../primitives/Button.vue';
import ButtonGroup from '../primitives/ButtonGroup.vue';
import CollapsibleFieldset from '../primitives/CollapsibleFieldset.vue';
import DropdownMenuItem from '../primitives/DropdownMenuItem.vue';
import EmptyState from '../primitives/EmptyState.vue';
import IconButton from '../primitives/IconButton.vue';
import Input from '../primitives/Input.vue';
import LoadingSpinner from '../primitives/LoadingSpinner.vue';
import QuickRecommendationBar, {
  type QuickRecommendationItem,
} from '../primitives/QuickRecommendationBar.vue';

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
const dismissedMismatchKeys = ref<Set<string>>(new Set());

const DISMISS_TOAST_DURATION_MS = 8000;

function mismatchCaseKey(itemKey: string): string {
  const photoKey = [...props.photoIds].sort((left, right) => left - right).join(',');
  return `photo-link:${props.tripId}:${photoKey}|${itemKey}`;
}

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

const trustedPhotoDates = computed(() => {
  const dates = new Set<string>();

  for (const photo of targetPhotos.value) {
    if (photo.date_source !== 'upload' && photo.effective_date) {
      dates.add(photo.effective_date);
    }
  }

  return Array.from(dates).sort();
});

const trustedPhotoDatesSet = computed(() => new Set(trustedPhotoDates.value));

function formatCompactDates(dates: string[]): string {
  if (dates.length === 1) {
    return formatDate(dates[0]);
  }

  if (dates.length === 2) {
    return `${formatDate(dates[0], { includeYear: false })}, ${formatDate(dates[1], { includeYear: false })}`;
  }

  return `${formatDate(dates[0], { includeYear: false })}, ${formatDate(dates[1], { includeYear: false })}, +${dates.length - 2}`;
}

function formatFullDates(dates: string[], prefix: 'Geplant' | 'Vom'): string {
  if (dates.length === 1) {
    return prefix === 'Vom' ? `vom ${formatDate(dates[0])}` : `geplant am ${formatDate(dates[0])}`;
  }

  const joined = dates.map((entryDate) => formatDate(entryDate, { includeYear: false })).join(', ');
  return prefix === 'Vom' ? `vom ${joined}` : `geplant (${joined})`;
}

interface MismatchMeta {
  hasDateMismatch: boolean;
  mismatchBadge: string;
  mismatchFull: string;
}

function computeMismatchMeta(dates: string[], prefix: 'Geplant' | 'Vom'): MismatchMeta {
  if (trustedPhotoDatesSet.value.size === 0 || dates.length === 0) {
    return { hasDateMismatch: false, mismatchBadge: '', mismatchFull: '' };
  }

  const uniqueDates = Array.from(new Set(dates.filter(Boolean))).sort();

  if (
    uniqueDates.length === 0 ||
    uniqueDates.some((date) => trustedPhotoDatesSet.value.has(date))
  ) {
    return { hasDateMismatch: false, mismatchBadge: '', mismatchFull: '' };
  }

  let badge = `Geplant (${formatCompactDates(uniqueDates)})`;

  if (prefix === 'Vom') {
    badge = `Vom ${formatCompactDates(uniqueDates)}`;
  } else if (uniqueDates.length === 1) {
    badge = `Geplant am ${formatDate(uniqueDates[0])}`;
  }

  return {
    hasDateMismatch: true,
    mismatchBadge: badge,
    mismatchFull: formatFullDates(uniqueDates, prefix),
  };
}

const spotDatesMap = computed(() => {
  const map = new Map<number, string[]>();

  for (const spot of spotsStore.spots) {
    if (spot.trip_id !== props.tripId) {
      continue;
    }

    const dates = new Set<string>();

    for (const entry of spot.dates ?? []) {
      if (entry.date) {
        dates.add(entry.date);
      }
    }

    map.set(spot.id, Array.from(dates));
  }

  for (const excursion of excursionsStore.excursions) {
    if (excursion.trip_id !== props.tripId || !excursion.date) {
      continue;
    }

    for (const spotId of excursion.spot_ids ?? []) {
      const list = map.get(spotId);

      if (list && !list.includes(excursion.date)) {
        list.push(excursion.date);
      }
    }
  }

  return map;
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

const quickRecommendationItems = computed<QuickRecommendationItem[]>(() =>
  visibleRecommendations.value.map((rec) => ({
    key: rec.key,
    label: rec.label,
    reason: rec.reason,
    icon: recommendationIcon(rec),
    iconGroup: recommendationIconGroup(rec),
    accepted: isEntitySelected(rec.domain, rec.entityId),
  }))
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
      const mismatch = computeMismatchMeta(entry.date ? [entry.date] : [], 'Vom');
      return { id: entry.id, label, sub: dateText, recommendation, ...mismatch };
    })
    .filter((item) => matchesQuery(item.label, item.sub));
  return sortByRecommendation(items);
});

const spotOptions = computed(() => {
  const items = spotsStore.spots
    .filter((spot) => spot.trip_id === props.tripId)
    .map((spot) => {
      const mismatch = computeMismatchMeta(spotDatesMap.value.get(spot.id) ?? [], 'Geplant');
      return {
        id: spot.id,
        label: spot.title,
        category: spot.category,
        sub: spot.address || '',
        recommendation: recommendationResult.value.byKey.get(`spots:${spot.id}`),
        ...mismatch,
      };
    })
    .filter((item) => matchesQuery(item.label, item.sub));
  return sortByRecommendation(items);
});

const ideaOptions = computed(() => {
  const items = excursionsStore.excursions
    .filter((ex) => ex.trip_id === props.tripId)
    .map((ex) => {
      const dateText = ex.date ? formatDate(ex.date, { includeYear: false }) : '';
      const recommendation = recommendationResult.value.byKey.get(`ideas:${ex.id}`);
      const mismatch = computeMismatchMeta(ex.date ? [ex.date] : [], 'Geplant');
      return { id: ex.id, label: ex.title, sub: dateText, recommendation, ...mismatch };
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
      const mismatch = computeMismatchMeta(expandDateRange(item.date, item.end_date), 'Geplant');
      return { id: item.id, label: item.title, sub, recommendation, ...mismatch };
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

const mismatchedSelectedItems = computed(() => {
  if (trustedPhotoDatesSet.value.size === 0) {
    return [];
  }

  const list: Array<{
    key: string;
    domain: PhotoLinkDomain;
    entityId: number;
    label: string;
    mismatchFull: string;
  }> = [];

  for (const id of selectedDiaryIds.value) {
    const entry = diaryStore.entries.find((item) => item.id === id);

    if (!entry?.date) {
      continue;
    }

    const mismatch = computeMismatchMeta([entry.date], 'Vom');

    if (mismatch.hasDateMismatch) {
      const dateText = formatDate(entry.date, { includeYear: false });
      const label = entry.title?.trim() || `Eintrag vom ${dateText}`;
      list.push({
        key: `diary:${id}`,
        domain: 'diary',
        entityId: id,
        label,
        mismatchFull: mismatch.mismatchFull,
      });
    }
  }

  for (const id of selectedSpotIds.value) {
    const spot = spotsStore.spots.find((item) => item.id === id);

    if (!spot) {
      continue;
    }

    const mismatch = computeMismatchMeta(spotDatesMap.value.get(spot.id) ?? [], 'Geplant');

    if (mismatch.hasDateMismatch) {
      list.push({
        key: `spots:${id}`,
        domain: 'spots',
        entityId: id,
        label: spot.title,
        mismatchFull: mismatch.mismatchFull,
      });
    }
  }

  for (const id of selectedIdeaIds.value) {
    const ex = excursionsStore.excursions.find((item) => item.id === id);

    if (!ex?.date) {
      continue;
    }

    const mismatch = computeMismatchMeta([ex.date], 'Geplant');

    if (mismatch.hasDateMismatch) {
      list.push({
        key: `ideas:${id}`,
        domain: 'ideas',
        entityId: id,
        label: ex.title,
        mismatchFull: mismatch.mismatchFull,
      });
    }
  }

  for (const id of selectedScheduleIds.value) {
    const item = scheduleStore.items.find((entry) => entry.id === id);

    if (!item?.date) {
      continue;
    }

    const mismatch = computeMismatchMeta(expandDateRange(item.date, item.end_date), 'Geplant');

    if (mismatch.hasDateMismatch) {
      list.push({
        key: `schedule:${id}`,
        domain: 'schedule',
        entityId: id,
        label: item.title,
        mismatchFull: mismatch.mismatchFull,
      });
    }
  }

  return list;
});

const visibleMismatchedSelectedItems = computed(() =>
  mismatchedSelectedItems.value.filter(
    (item) => !dismissedMismatchKeys.value.has(mismatchCaseKey(item.key))
  )
);

function unselectMismatchedItem(item: { domain: PhotoLinkDomain; entityId: number }) {
  setEntitySelected(item.domain, item.entityId, false);
}

function unselectAllMismatched() {
  for (const item of visibleMismatchedSelectedItems.value) {
    setEntitySelected(item.domain, item.entityId, false);
  }
}

function handleDismissMismatchAlert() {
  const keysToDismiss = visibleMismatchedSelectedItems.value.map((item) =>
    mismatchCaseKey(item.key)
  );

  if (keysToDismiss.length === 0) {
    return;
  }

  dismissedMismatchKeys.value = addDismissedMismatchKeys(keysToDismiss, auth.user?.id);
  showToast({
    message: 'Datums-Hinweis für diese Zuordnung ausgeblendet.',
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

function toggleRecommendationByKey(key: string) {
  const rec = visibleRecommendations.value.find((item) => item.key === key);

  if (!rec) {
    return;
  }

  setEntitySelected(rec.domain, rec.entityId, !isEntitySelected(rec.domain, rec.entityId));
}

function dismissRecommendationByKey(key: string) {
  const rec = visibleRecommendations.value.find((item) => item.key === key);

  if (!rec) {
    return;
  }

  const next = new Set(dismissedKeys.value);
  next.add(rec.key);
  dismissedKeys.value = next;
  setEntitySelected(rec.domain, rec.entityId, false);
}

function acceptAllRecommendations() {
  for (const rec of visibleRecommendations.value) {
    if (!isEntitySelected(rec.domain, rec.entityId)) {
      setEntitySelected(rec.domain, rec.entityId, true);
    }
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
  dismissedMismatchKeys.value = loadDismissedMismatchKeys(auth.user?.id);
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

      <QuickRecommendationBar
        v-if="!loading && !queryLower && quickRecommendationItems.length > 0"
        :title="
          isSingleMode
            ? 'Empfehlungen für dieses Foto'
            : `Empfehlungen für ${photoIds.length} Fotos`
        "
        :items="quickRecommendationItems"
        @toggle="toggleRecommendationByKey"
        @dismiss="dismissRecommendationByKey"
        @accept-all="acceptAllRecommendations"
      />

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
              <template v-if="item.recommendation || item.hasDateMismatch || item.sub" #trailing>
                <Badge
                  v-if="item.recommendation"
                  variant="primary"
                  size="sm"
                  class="rec-inline-badge"
                >
                  <AppIcon :icon="ACTION_ICONS.recommended" :size="12" group="actions" />
                  {{ item.recommendation.reason }}
                </Badge>
                <Badge
                  v-else-if="item.hasDateMismatch"
                  variant="warning"
                  size="sm"
                  :title="item.mismatchFull"
                  class="rec-inline-badge"
                >
                  <AppIcon :icon="ACTION_ICONS.warning" :size="12" group="actions" />
                  {{ item.mismatchBadge }}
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
              <template v-if="item.recommendation || item.hasDateMismatch" #trailing>
                <Badge
                  v-if="item.recommendation"
                  variant="primary"
                  size="sm"
                  class="rec-inline-badge"
                >
                  <AppIcon :icon="ACTION_ICONS.recommended" :size="12" group="actions" />
                  {{ item.recommendation.reason }}
                </Badge>
                <Badge
                  v-else-if="item.hasDateMismatch"
                  variant="warning"
                  size="sm"
                  :title="item.mismatchFull"
                  class="rec-inline-badge"
                >
                  <AppIcon :icon="ACTION_ICONS.warning" :size="12" group="actions" />
                  {{ item.mismatchBadge }}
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
              <template v-if="item.recommendation || item.hasDateMismatch || item.sub" #trailing>
                <Badge
                  v-if="item.recommendation"
                  variant="primary"
                  size="sm"
                  class="rec-inline-badge"
                >
                  <AppIcon :icon="ACTION_ICONS.recommended" :size="12" group="actions" />
                  {{ item.recommendation.reason }}
                </Badge>
                <Badge
                  v-else-if="item.hasDateMismatch"
                  variant="warning"
                  size="sm"
                  :title="item.mismatchFull"
                  class="rec-inline-badge"
                >
                  <AppIcon :icon="ACTION_ICONS.warning" :size="12" group="actions" />
                  {{ item.mismatchBadge }}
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
              <template v-if="item.recommendation || item.hasDateMismatch || item.sub" #trailing>
                <Badge
                  v-if="item.recommendation"
                  variant="primary"
                  size="sm"
                  class="rec-inline-badge"
                >
                  <AppIcon :icon="ACTION_ICONS.recommended" :size="12" group="actions" />
                  {{ item.recommendation.reason }}
                </Badge>
                <Badge
                  v-else-if="item.hasDateMismatch"
                  variant="warning"
                  size="sm"
                  :title="item.mismatchFull"
                  class="rec-inline-badge"
                >
                  <AppIcon :icon="ACTION_ICONS.warning" :size="12" group="actions" />
                  {{ item.mismatchBadge }}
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
                <Badge variant="primary" size="sm" class="rec-inline-badge">
                  <AppIcon :icon="ACTION_ICONS.recommended" :size="12" group="actions" />
                  {{ item.recommendation.reason }}
                </Badge>
              </template>
            </DropdownMenuItem>
          </div>
        </CollapsibleFieldset>
      </div>

      <Alert
        v-if="visibleMismatchedSelectedItems.length > 0"
        variant="warning"
        size="sm"
        :icon="ACTION_ICONS.warning"
        dismissible
        dismiss-label="Datums-Hinweis ausblenden"
        class="link-mismatch-alert"
        data-testid="photo-link-date-mismatch-alert"
        @dismiss="handleDismissMismatchAlert"
      >
        <div class="mismatch-alert-content">
          <span class="mismatch-alert-header">{{
            trustedPhotoDates.length === 1
              ? `Folgende ausgewählte Objekte haben ein anderes Datum als das Foto (${formatDate(trustedPhotoDates[0])}):`
              : 'Folgende ausgewählte Objekte liegen an anderen Tagen als die ausgewählten Fotos:'
          }}</span>
          <ul class="mismatch-list">
            <li v-for="item in visibleMismatchedSelectedItems" :key="item.key">
              <div class="mismatch-item-row">
                <span>
                  <strong>{{ item.label }}</strong> ({{ item.mismatchFull }})
                </span>
                <IconButton
                  variant="ghost"
                  size="xs"
                  :icon="ACTION_ICONS.close"
                  :title="`Verknüpfung zu ${item.label} aufheben`"
                  :aria-label="`Verknüpfung zu ${item.label} aufheben`"
                  class="mismatch-item-remove"
                  @click="unselectMismatchedItem(item)"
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
              @click="unselectAllMismatched"
            >
              {{
                visibleMismatchedSelectedItems.length > 1
                  ? `Alle ${visibleMismatchedSelectedItems.length} Verknüpfungen aufheben`
                  : 'Verknüpfung aufheben'
              }}
            </Button>
          </div>
        </div>
      </Alert>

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
  max-height: 48vh;
  overflow-y: auto;
  padding: var(--space-2xs);
}

.entity-option-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2xs);
}

.is-recommended-row {
  background: color-mix(in srgb, var(--color-primary) 8%, transparent);
}

.rec-inline-badge {
  flex-shrink: 0;
}

.entity-meta {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  white-space: nowrap;
}

.link-mismatch-alert {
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

.link-footer {
  padding-top: var(--space-xs);
  @include divider-engraved('top');
}
</style>
