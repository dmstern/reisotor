<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type { DiaryEntry } from '../api/types';
import { api } from '../api/client';
import { useAuthStore } from '../stores/auth';
import { useTripStore } from '../stores/trip';
import { useDiaryStore } from '../stores/diary';
import { useToast } from '../composables/useToast';
import { ACTION_ICONS } from '../utils/actionIcons';
import {
  canManageGuestVisibility,
  GUEST_VISIBILITY_FILTER_LABELS,
  isDiaryImageGuestVisible,
  isGuestVisible,
  matchesGuestVisibilityFilter,
  type GuestVisibilityFilter,
} from '../utils/guestVisibility';
import { hashHighlightId } from '../utils/hashHighlight';
import { createLatestWinsSaveQueue } from '../utils/richTextChecklist';

// Subkomponenten & Primitives
import DiaryEntryCard from '../components/DiaryEntryCard.vue';
import DiaryNewModal from '../components/DiaryNewModal.vue';
import DiaryEditModal from '../components/DiaryEditModal.vue';
import AttachmentPreviewModal from '../components/AttachmentPreviewModal.vue';
import FilterDropdownMenu, {
  type FilterDropdownSection,
} from '../components/FilterDropdownMenu.vue';
import ViewLoadingState from '../components/ViewLoadingState.vue';
import EmptyState from '../components/primitives/EmptyState.vue';
import AnimatedList from '../components/primitives/AnimatedList.vue';
import Badge from '../components/primitives/Badge.vue';
import Button from '../components/primitives/Button.vue';
import AppIcon from '../components/AppIcon.vue';

// Composables
import { useDiaryData } from '../composables/useDiaryData';
import { useDiarySocial } from '../composables/useDiarySocial';
import { useDiaryWeather } from '../composables/useDiaryWeather';
import { useDiaryEntityLinks } from '../composables/useDiaryEntityLinks';
import { useDiaryPreview } from '../composables/useDiaryPreview';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const tripStore = useTripStore();
const diaryStore = useDiaryStore();
const tripId = tripStore.currentTripId as number;
const trip = computed(() => tripStore.currentTrip);

// 1. Data & Live Sync
const diaryData = useDiaryData({
  tripId,
  onSocialLoaded: (likes, comments) => {
    social.likes.value = likes;
    social.comments.value = comments;
  },
});
const {
  entries,
  loading,
  highlightedIds,
  author,
  coEditorsFor,
  removeEntry,
  removeImageFromEntry,
  toggleImageGuestVisibility,
} = diaryData;

// 2. Social (Likes & Comments)
const social = useDiarySocial({
  users: diaryData.users,
});
const {
  likesFor,
  likedByMe,
  commentsFor,
  openComments,
  toggleLike,
  toggleComments,
  commentItemsFor,
  submitComment,
  removeComment,
  updateComment,
  toggleCommentLike,
} = social;

// 3. Weather
const weather = useDiaryWeather({
  trip,
  tripId,
});
const { weatherForEntry } = weather;

// 4. Entity Links & Map
const links = useDiaryEntityLinks();
const { hasMapContent, excursionsForEntry, spotsForEntry, markLinkedAsDone } = links;

// 5. Image Preview Modal
const preview = useDiaryPreview();
const {
  diaryPreviewOpen,
  diaryPreviewImages,
  diaryPreviewIndex,
  diaryPreviewEditable,
  diaryPreviewShowGuestToggle,
  openDiaryPreview,
  handleDiaryPreviewRemove,
  handleDiaryPreviewToggleGuestVisibility,
} = preview;

// 5b. Guest Visibility Filter (Admin & Mitreisende)
const isGuestView = computed(() => tripStore.isGuestView);
const canManageGuests = computed(() => !isGuestView.value && canManageGuestVisibility(trip.value));
const guestVisibilityFilter = ref<GuestVisibilityFilter>('all');

const diaryFilterSections = computed<FilterDropdownSection[]>(() => [
  {
    key: 'guestVisibility',
    title: 'Gast-Sichtbarkeit',
    icon: ACTION_ICONS.guestVisible,
    mode: 'single',
    defaultExpanded: true,
    hint: GUEST_VISIBILITY_FILTER_LABELS[guestVisibilityFilter.value],
    hintActive: guestVisibilityFilter.value !== 'all',
    activeCount: guestVisibilityFilter.value !== 'all' ? 1 : 0,
    options: [
      {
        value: 'all',
        label: GUEST_VISIBILITY_FILTER_LABELS.all,
        selected: guestVisibilityFilter.value === 'all',
      },
      {
        value: 'guests',
        label: GUEST_VISIBILITY_FILTER_LABELS.guests,
        icon: ACTION_ICONS.guestVisible,
        iconGroup: 'actions',
        selected: guestVisibilityFilter.value === 'guests',
      },
      {
        value: 'group',
        label: GUEST_VISIBILITY_FILTER_LABELS.group,
        icon: ACTION_ICONS.guestHidden,
        iconGroup: 'actions',
        selected: guestVisibilityFilter.value === 'group',
      },
    ],
  },
]);

function onDiaryFilterSelect(payload: { sectionKey: string; value: string }) {
  if (payload.sectionKey !== 'guestVisibility') {
    return;
  }

  guestVisibilityFilter.value =
    payload.value === 'guests' || payload.value === 'group' ? payload.value : 'all';
}

const filteredEntries = computed(() => {
  if (tripStore.guestPreview) {
    return entries.value
      .filter((entry) => !entry.is_draft && isGuestVisible(entry.guest_visible))
      .map((entry) => ({
        ...entry,
        images: Array.isArray(entry.images)
          ? entry.images.filter((img) => isDiaryImageGuestVisible(img))
          : [],
      }));
  }

  if (!canManageGuests.value || guestVisibilityFilter.value === 'all') {
    return entries.value;
  }

  return entries.value.filter((entry) =>
    matchesGuestVisibilityFilter(entry.guest_visible, guestVisibilityFilter.value)
  );
});

function visibleExcursionsForEntry(entry: DiaryEntry) {
  const list = excursionsForEntry(entry);
  return tripStore.guestPreview ? list.filter((item) => isGuestVisible(item.guest_visible)) : list;
}

function visibleSpotsForEntry(entry: DiaryEntry) {
  const list = spotsForEntry(entry);
  return tripStore.guestPreview ? list.filter((item) => isGuestVisible(item.guest_visible)) : list;
}

// 6. Modals & Hash Navigation
const showNewModal = ref(false);
const editingEntry = ref<DiaryEntry | null>(null);
const focusedEntryId = ref<number | null>(null);
let lastHandledHash: string | null = null;

function clearFocusedEntry(event?: MouseEvent) {
  if (focusedEntryId.value == null) {
    return;
  }

  const target = event?.target as HTMLElement | null;

  if (target?.closest('a, button')) {
    return;
  }

  focusedEntryId.value = null;

  const currentRouteName = router.currentRoute.value.name;

  if (
    (currentRouteName === 'diary' || currentRouteName === 'legacy-diary') &&
    route.hash.startsWith('#entry-')
  ) {
    void router.replace({ path: route.path, query: route.query, hash: '' });
  }
}

function scrollToHashEntry(hash: string) {
  const id = hashHighlightId(hash, 'entry');
  focusedEntryId.value = id;

  if (id == null) {
    lastHandledHash = hash;
    return;
  }

  if (!entries.value.some((entry) => entry.id === id)) {
    return;
  }

  lastHandledHash = hash;

  void nextTick(() => {
    const target = document.getElementById(`entry-${id}`);
    target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
}

watch(
  () => [route.hash, loading.value, entries.value.length] as const,
  ([hash, isLoading]) => {
    if (!hash) {
      lastHandledHash = null;
      focusedEntryId.value = null;
      return;
    }

    if (!isLoading && hash !== lastHandledHash) {
      scrollToHashEntry(hash);
    }
  },
  { immediate: true }
);

function openNewEntry() {
  clearFocusedEntry();
  showNewModal.value = true;
}

function startEditEntry(entry: DiaryEntry) {
  clearFocusedEntry();
  editingEntry.value = entry;
}

function onEntryCreated(created: DiaryEntry) {
  entries.value.unshift({
    ...created,
    images: Array.isArray(created.images) ? created.images : [],
    excursion_ids: Array.isArray(created.excursion_ids) ? created.excursion_ids : [],
    spot_ids: Array.isArray(created.spot_ids) ? created.spot_ids : [],
    editor_ids: Array.isArray(created.editor_ids) ? created.editor_ids : [],
  });
  diaryData.sortEntries();
  diaryStore.setEntries(entries.value);
}

function onEntryUpdated(updated: DiaryEntry) {
  const sanitized: DiaryEntry = {
    ...updated,
    images: Array.isArray(updated.images) ? updated.images : [],
    excursion_ids: Array.isArray(updated.excursion_ids) ? updated.excursion_ids : [],
    spot_ids: Array.isArray(updated.spot_ids) ? updated.spot_ids : [],
    editor_ids: Array.isArray(updated.editor_ids) ? updated.editor_ids : [],
  };
  const idx = entries.value.findIndex((e) => e.id === sanitized.id);

  if (idx !== -1) {
    entries.value[idx] = sanitized;
  }

  diaryData.sortEntries();
  diaryStore.setEntries(entries.value);
}

const contentSaveQueue = createLatestWinsSaveQueue<DiaryEntry>();
const guestVisibilitySaveQueue = createLatestWinsSaveQueue<{
  id: number;
  guest_visible: boolean;
}>();

async function toggleEntryGuestVisibility(entry: DiaryEntry) {
  const nextGuestVisible = !entry.guest_visible;
  const previousFlag: 0 | 1 = entry.guest_visible ? 1 : 0;
  entry.guest_visible = nextGuestVisible ? 1 : 0;
  diaryStore.setEntries(entries.value);

  await guestVisibilitySaveQueue.enqueue(String(entry.id), {
    captureSnapshot: () => ({ id: entry.id, guest_visible: previousFlag === 1 }),
    persist: () => diaryStore.setGuestVisible(entry.id, nextGuestVisible),
    onCommitted: (result) => {
      const target = entries.value.find((item) => item.id === entry.id);

      if (target) {
        target.guest_visible = result.guest_visible ? 1 : 0;
        diaryStore.setEntries(entries.value);
      }
    },
    onRollback: (snapshot) => {
      const target = entries.value.find((item) => item.id === entry.id);

      if (target) {
        target.guest_visible = snapshot.guest_visible ? 1 : 0;
        diaryStore.setEntries(entries.value);
      }

      const { showToast } = useToast();
      showToast({
        message: 'Gast-Sichtbarkeit konnte nicht gespeichert werden.',
        type: 'error',
      });
    },
  });
}

async function updateEntryContent(entry: DiaryEntry, html: string) {
  const snapshot: DiaryEntry = { ...entry };
  entry.content = html;
  entry.content_format = 'html';

  await contentSaveQueue.enqueue(String(entry.id), {
    captureSnapshot: () => snapshot,
    persist: () =>
      api.put<DiaryEntry>(`/diary/${entry.id}`, {
        title: entry.title ?? undefined,
        content: html,
        content_format: 'html',
        images: Array.isArray(entry.images) ? entry.images : [],
        excursion_ids: Array.isArray(entry.excursion_ids) ? entry.excursion_ids : [],
        spot_ids: Array.isArray(entry.spot_ids) ? entry.spot_ids : [],
        date: entry.date,
        guest_visible: Boolean(entry.guest_visible),
        is_draft: Boolean(entry.is_draft),
      }),
    onCommitted: (updated) => {
      onEntryUpdated(updated);
    },
    onRollback: (confirmed) => {
      entry.content = confirmed.content;
      entry.content_format = confirmed.content_format;
      onEntryUpdated(confirmed);
      const { showToast } = useToast();
      showToast({
        message: 'Checklisten-Status konnte nicht gespeichert werden.',
        type: 'error',
      });
    },
  });
}

function openEntryImagesPreview(entry: DiaryEntry, idx: number) {
  const entryId = entry.id;
  openDiaryPreview(() => entries.value.find((item) => item.id === entryId)?.images ?? [], idx, {
    editable: !isGuestView.value && !auth.user?.restricted,
    onRemove: (imageIndex) => {
      const currentEntry = entries.value.find((item) => item.id === entryId);

      if (currentEntry) {
        void removeImageFromEntry(currentEntry, imageIndex);
      }
    },
    guestVisibility:
      canManageGuests.value && Boolean(entry.guest_visible)
        ? {
            enabled: true,
            onToggle: (imageIndex) => {
              const currentEntry = entries.value.find((item) => item.id === entryId);

              if (currentEntry) {
                void toggleImageGuestVisibility(currentEntry, imageIndex);
              }
            },
          }
        : undefined,
  });
}

onMounted(() => {
  weather.loadDiaryWeather();
});
</script>

<template>
  <div class="page" v-if="!loading">
    <div class="header">
      <h1>Tagebuch</h1>
      <div class="header-actions">
        <FilterDropdownMenu
          v-if="canManageGuests && entries.length"
          :sections="diaryFilterSections"
          :active-count="guestVisibilityFilter !== 'all' ? 1 : 0"
          label="Nach Gast-Sichtbarkeit filtern"
          @select="onDiaryFilterSelect"
          @reset="guestVisibilityFilter = 'all'"
        />
        <Button v-if="!isGuestView" class="header-btn" @click="openNewEntry">
          <AppIcon :icon="ACTION_ICONS.write" :size="14" group="actions" /> Neuer Eintrag
        </Button>
      </div>
    </div>

    <div v-if="canManageGuests && guestVisibilityFilter !== 'all'" class="diary-active-filters">
      <Badge
        variant="primary"
        size="sm"
        closable
        close-title="Sichtbarkeits-Filter entfernen"
        close-aria-label="Sichtbarkeits-Filter entfernen"
        @close="guestVisibilityFilter = 'all'"
      >
        <AppIcon
          :icon="
            guestVisibilityFilter === 'guests'
              ? ACTION_ICONS.guestVisible
              : ACTION_ICONS.guestHidden
          "
          :size="13"
          group="actions"
        />
        {{ GUEST_VISIBILITY_FILTER_LABELS[guestVisibilityFilter] }}
      </Badge>
    </div>

    <AnimatedList tag="div" class="entries">
      <DiaryEntryCard
        v-for="(entry, index) in filteredEntries"
        :id="`entry-${entry.id}`"
        :key="entry.id"
        :entry="entry"
        :index="index"
        :highlighted="highlightedIds.has(entry.id)"
        :focused="focusedEntryId === entry.id"
        :author-name="entry.author_username ?? author(entry.author_id)?.username ?? '?'"
        :author-avatar="entry.author_avatar ?? author(entry.author_id)?.avatar ?? '❓'"
        :co-editors="coEditorsFor(entry)"
        :weather="weatherForEntry(entry)"
        :has-map="hasMapContent(entry)"
        :excursions="visibleExcursionsForEntry(entry)"
        :spots="visibleSpotsForEntry(entry)"
        :like-count="likesFor(entry.id).length"
        :liked="likedByMe(entry.id)"
        :comment-count="commentsFor(entry.id).length"
        :comments="commentItemsFor(entry.id)"
        :comments-open="openComments.has(entry.id)"
        :can-manage-guest-visibility="canManageGuests"
        :read-only="isGuestView"
        @click="clearFocusedEntry"
        @edit="startEditEntry(entry)"
        @toggle-guest-visibility="toggleEntryGuestVisibility"
        @preview-images="(_images, idx) => openEntryImagesPreview(entry, idx)"
        @toggle-like="toggleLike(entry.id)"
        @toggle-comments="toggleComments(entry.id)"
        @submit-comment="(content) => submitComment(entry.id, content)"
        @remove-comment="removeComment"
        @update-comment="updateComment"
        @toggle-comment-like="toggleCommentLike"
        @update-content="updateEntryContent"
      />
    </AnimatedList>

    <EmptyState v-if="!filteredEntries.length && isGuestView">
      Noch keine Tagebuch-Einträge für Gäste freigegeben.
    </EmptyState>
    <EmptyState v-else-if="!entries.length">Noch keine Tagebuch-Einträge.</EmptyState>
    <EmptyState v-else-if="!filteredEntries.length">
      Keine Tagebuch-Einträge für diesen Sichtbarkeits-Filter gefunden.
    </EmptyState>

    <DiaryNewModal
      v-if="!isGuestView"
      v-model="showNewModal"
      :trip-id="tripId"
      @created="onEntryCreated"
      @link-done="markLinkedAsDone"
      @preview-image="
        (images, idx, onRemove, guestVisibility) =>
          openDiaryPreview(images, idx, { editable: true, onRemove, guestVisibility })
      "
    />

    <DiaryEditModal
      v-if="!isGuestView"
      v-model:entry="editingEntry"
      @updated="onEntryUpdated"
      @removed="removeEntry"
      @link-done="markLinkedAsDone"
      @preview-image="
        (images, idx, onRemove, guestVisibility) =>
          openDiaryPreview(images, idx, { editable: true, onRemove, guestVisibility })
      "
    />

    <AttachmentPreviewModal
      v-model="diaryPreviewOpen"
      :attachments="diaryPreviewImages"
      :initial-index="diaryPreviewIndex"
      :editable="diaryPreviewEditable"
      :show-guest-visibility-toggle="diaryPreviewShowGuestToggle"
      @remove="handleDiaryPreviewRemove"
      @toggle-guest-visibility="handleDiaryPreviewToggleGuestVisibility"
    />
  </div>
  <ViewLoadingState v-else />
</template>

<style lang="scss" scoped>
.header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-sm);
  margin-bottom: var(--space-lg);
  max-width: 800px;
  margin-left: auto;
  margin-right: auto;
}

.header h1 {
  margin: 0;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
}

.diary-active-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-xs);
  max-width: 800px;
  margin: calc(-1 * var(--space-sm)) auto var(--space-md);
}

@include container-app-main-down('mobile') {
  .header {
    flex-direction: column;
    align-items: stretch;
  }

  .header-actions {
    width: 100%;
  }

  .header-btn {
    flex: 1;
    justify-content: center;
  }
}

.entries {
  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
  max-width: 800px;
  margin: 0 auto;
  width: 100%;
  min-width: 0;
}
</style>
