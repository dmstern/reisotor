<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api, ApiError } from '../api/client';
import type { Note, NoteComment, NoteLike, User } from '../api/types';
import { useAuthStore } from '../stores/auth';
import { useTripStore } from '../stores/trip';
import { useLiveSyncStore } from '../stores/liveSync';
import { createLatestWinsSaveQueue } from '../utils/richTextChecklist';
import ViewLoadingState from '../components/ViewLoadingState.vue';
import AnimatedList from '../components/primitives/AnimatedList.vue';
import NoteCard from '../components/notes/NoteCard.vue';
import NoteDialog from '../components/notes/NoteDialog.vue';
import { formatDateTime } from '../utils/dateFormat';
import { useToast } from '../composables/useToast';
import { restoreTrashItem } from '../api/trash';
import AppIcon from '../components/AppIcon.vue';
import Button from '../components/primitives/Button.vue';
import EmptyState from '../components/primitives/EmptyState.vue';
import ListSettingsMenu from '../components/ListSettingsMenu.vue';
import { useNotesFilter } from '../composables/useNotesFilter';
import {
  distributeMasonryColumns,
  estimateNoteCardWeight,
  useMasonryColumnCount,
} from '../composables/useMasonryColumns';
import { ACTION_ICONS } from '../utils/actionIcons';

const STAGGER_DELAY_MS = 60;

const auth = useAuthStore();
const tripStore = useTripStore();
const liveSync = useLiveSyncStore();
const tripId = tripStore.currentTripId as number;
const notes = ref<Note[]>([]);
const { showToast } = useToast();
const users = ref<User[]>([]);
const likes = ref<NoteLike[]>([]);
const comments = ref<NoteComment[]>([]);
const loading = ref(true);
const error = ref('');
const highlightedIds = ref<Set<number>>(new Set());

const groupsContainerRef = ref<HTMLElement | null>(null);
const { columnCount } = useMasonryColumnCount(groupsContainerRef);

// Tag-Gruppierung/-Filter der Notiz-Liste (#1056) - Zustand deeplink-bar über URL-Parameter
// (group/tags), siehe composables/useNotesFilter.ts.
const {
  groupMode,
  tagFilter,
  allTags,
  filteredNotes,
  groupedNotes,
  hasActiveTagFilter,
  isTagFiltered,
  toggleTagFilter,
} = useNotesFilter({ route: useRoute(), router: useRouter(), notes });

// Gruppierungs-Ansicht: bei groupMode 'tags' eine Sektion pro Tag, sonst eine einzelne
// pseudo-Gruppe ohne Überschrift - jede Gruppe wird horizontal auf Masonry-Spalten verteilt.
const displayGroups = computed(() => {
  const rawGroups =
    groupMode.value === 'tags'
      ? groupedNotes.value
      : [{ key: '__all__', label: '', notes: filteredNotes.value }];

  return rawGroups.map((group) => ({
    ...group,
    columns: distributeMasonryColumns(group.notes, columnCount.value, estimateNoteCardWeight),
  }));
});

const noteGroupByOptions = [
  { value: 'none', label: 'Keine' },
  { value: 'tags', label: 'Tags' },
];

function onGroupByChange(value: string) {
  groupMode.value = value === 'tags' ? 'tags' : 'none';
}

const activeNoteId = ref<number | null>(null);
const dialogMode = ref<'view' | 'edit'>('view');
const dialogOpenedInMode = ref<'view' | 'edit'>('view');
const focusCommentsOnOpen = ref(false);

const activeNote = computed(
  () => notes.value.find((note) => note.id === activeNoteId.value) ?? null
);

// Bereits als Entwurf gesicherte, aber noch nicht veröffentlichte eigene Notiz (#89) - höchstens
// eine gleichzeitig, siehe openNew(), das genau diesen Entwurf statt eines zweiten wiederverwendet.
const myDraft = computed(
  () => notes.value.find((note) => note.is_draft && note.created_by === auth.user?.id) ?? null
);

async function load() {
  try {
    const [notesRes, usersRes, likesRes, commentsRes] = await Promise.all([
      api.get<Note[]>(`/notes?trip_id=${tripId}`),
      api.get<User[]>(`/trips/${tripId}/members`),
      api.get<NoteLike[]>(`/notes/likes?trip_id=${tripId}`),
      api.get<NoteComment[]>(`/notes/comments?trip_id=${tripId}`),
    ]);
    notes.value = notesRes;
    users.value = usersRes;
    likes.value = likesRes;
    comments.value = commentsRes;
  } catch {
    // Offline und (noch) kein Cache-Eintrag für mindestens einen der Endpunkte - Seite soll trotzdem
    // rendern (ggf. mit leeren/vorherigen Daten) statt durch das v-if="!loading" unten für immer
    // blank zu bleiben (siehe api/client.ts's Offline-Fallback-Konzept).
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  highlightedIds.value = liveSync.markSeen('notes');
  load();
});

watch(() => liveSync.domainVersion.notes, load);

function author(id: number) {
  return users.value.find((user) => user.id === id);
}

function likesFor(noteId: number) {
  return likes.value.filter((like) => like.note_id === noteId);
}

function likedByMe(noteId: number) {
  return likesFor(noteId).some((like) => like.user_id === auth.user?.id);
}

function commentsFor(noteId: number) {
  return comments.value
    .filter((comment) => comment.note_id === noteId)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
}

function commentItemsFor(noteId: number) {
  return commentsFor(noteId).map((comment) => ({
    id: comment.id,
    avatar: author(comment.author_id)?.avatar ?? '❓',
    username: author(comment.author_id)?.username ?? '?',
    content: comment.content,
    created_at: comment.created_at,
    updated_at: comment.updated_at,
    canRemove: comment.author_id === auth.user?.id,
    canEdit: comment.author_id === auth.user?.id,
    likeCount: comment.like_count ?? 0,
    liked: Boolean(comment.liked),
  }));
}

const noteSaveQueue = createLatestWinsSaveQueue<Note>();

function replaceNote(updated: Note) {
  const idx = notes.value.findIndex((item) => item.id === updated.id);

  if (idx !== -1) {
    notes.value[idx] = updated;
  }
}

async function updateNoteContent(note: Note, html: string) {
  const snapshot: Note = { ...note };
  note.content = html;
  note.content_format = 'html';

  await noteSaveQueue.enqueue(String(note.id), {
    captureSnapshot: () => snapshot,
    persist: () =>
      api.put<Note>(`/notes/${note.id}`, {
        title: note.title ?? '',
        content: html,
        content_format: 'html',
        is_draft: Boolean(note.is_draft),
      }),
    onCommitted: (updated) => {
      replaceNote(updated);
    },
    onRollback: (confirmed) => {
      note.content = confirmed.content;
      note.content_format = confirmed.content_format;
      replaceNote(confirmed);
      showToast({
        message: 'Checklisten-Status konnte nicht gespeichert werden.',
        type: 'error',
      });
    },
  });
}

async function toggleLike(noteId: number) {
  const result = await api.post<{ liked: boolean }>(`/notes/${noteId}/like`);

  if (result.liked) {
    likes.value.push({ id: Date.now(), note_id: noteId, user_id: auth.user!.id });
  } else {
    likes.value = likes.value.filter(
      (like) => !(like.note_id === noteId && like.user_id === auth.user?.id)
    );
  }
}

async function toggleCommentLike(commentId: number) {
  const targetComment = comments.value.find((item) => item.id === commentId);

  if (targetComment) {
    const wasLiked = Boolean(targetComment.liked);
    targetComment.liked = !wasLiked;
    targetComment.like_count = Math.max(0, (targetComment.like_count ?? 0) + (wasLiked ? -1 : 1));
  }

  try {
    const result = await api.post<{ liked: boolean; like_count: number }>(
      `/notes/comments/${commentId}/like`
    );

    if (targetComment) {
      targetComment.liked = result.liked;
      targetComment.like_count = result.like_count;
    }
  } catch (err) {
    if (targetComment) {
      const wasLiked = Boolean(targetComment.liked);
      targetComment.liked = !wasLiked;
      targetComment.like_count = Math.max(0, (targetComment.like_count ?? 0) + (wasLiked ? -1 : 1));
    }

    throw err;
  }
}

async function submitComment(noteId: number, content: string) {
  const created = await api.post<NoteComment>(`/notes/${noteId}/comments`, { content });
  comments.value.push(created);
}

async function removeComment(id: number) {
  await api.delete(`/notes/comments/${id}`);
  comments.value = comments.value.filter((comment) => comment.id !== id);
}

async function updateComment(id: number, content: string) {
  const updated = await api.put<NoteComment>(`/notes/comments/${id}`, { content });
  const idx = comments.value.findIndex((comment) => comment.id === id);

  if (idx !== -1) {
    comments.value[idx] = updated;
  }
}

function authorLabel(id: number | null) {
  if (id == null) {
    return '';
  }

  const member = users.value.find((candidate) => candidate.id === id);
  return member ? `${member.avatar} ${member.username}` : '';
}

function formatDate(iso?: string | null) {
  return iso ? formatDateTime(iso) : '';
}

function openNoteView(note: Note, options?: { focusComments?: boolean }) {
  if (note.is_draft) {
    openNoteEdit(note);
    return;
  }

  activeNoteId.value = note.id;
  dialogMode.value = 'view';
  dialogOpenedInMode.value = 'view';
  focusCommentsOnOpen.value = Boolean(options?.focusComments);
}

function openNoteEdit(note: Note) {
  activeNoteId.value = note.id;
  dialogMode.value = 'edit';
  dialogOpenedInMode.value = 'edit';
  focusCommentsOnOpen.value = false;
}

// "+ Neue Notiz": ein bereits gesicherter eigener Entwurf wird weiterbearbeitet statt einen
// zweiten, parallelen Entwurf anzulegen (#89). Ansonsten wird direkt ein neuer Entwurf in
// der Datenbank angelegt, damit sofort Anhänge (Bilder/Dateien) hochgeladen werden können.
async function openNew() {
  if (myDraft.value) {
    openNoteEdit(myDraft.value);
    return;
  }

  try {
    const created = await api.post<Note>('/notes', {
      trip_id: tripId,
      title: undefined,
      content: '',
      content_format: 'html',
      is_draft: true,
    });
    notes.value.unshift(created);
    openNoteEdit(created);
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'Fehler beim Anlegen der Notiz.';
  }
}

function closeDialog() {
  activeNoteId.value = null;
  focusCommentsOnOpen.value = false;
}

function onDialogSaved(updated: Note, returnToView: boolean) {
  replaceNote(updated);

  if (returnToView) {
    dialogMode.value = 'view';
    focusCommentsOnOpen.value = false;
    return;
  }

  closeDialog();
}

function onDialogDraftSaved(updated: Note) {
  replaceNote(updated);
}

function onDialogDraftRemoved(noteId: number) {
  notes.value = notes.value.filter((note) => note.id !== noteId);
}

async function onDialogDelete(noteId: number) {
  closeDialog();
  await remove(noteId);
}

async function remove(id: number) {
  error.value = '';

  try {
    await api.delete(`/notes/${id}`);
    notes.value = notes.value.filter((note) => note.id !== id);
    showToast({
      message: 'Notiz gelöscht. Sie befindet sich nun im Papierkorb.',
      type: 'info',
      onRestore: async () => {
        await restoreTrashItem('note', id);
        await load();
      },
    });
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'Notiz konnte nicht gelöscht werden.';
  }
}
</script>

<template>
  <div class="page" v-if="!loading">
    <div class="header">
      <h1>Notizen</h1>
      <div class="header-actions">
        <ListSettingsMenu
          v-if="allTags.length > 0"
          :group-by="groupMode"
          :group-by-options="noteGroupByOptions"
          default-group-by="none"
          :filter-options="allTags.map((tag) => ({ value: tag, label: tag }))"
          :filter-value="tagFilter"
          filter-label="Nach Tags filtern"
          @update:group-by="onGroupByChange"
          @update:filter="tagFilter = $event"
        />
        <Button @click="openNew">
          <AppIcon :icon="ACTION_ICONS.filePlus" :size="14" group="actions" /> Neue Notiz
        </Button>
      </div>
    </div>

    <p v-if="error" class="error">{{ error }}</p>

    <div ref="groupsContainerRef" class="notes-groups">
      <template v-if="filteredNotes.length">
        <section v-for="group in displayGroups" :key="group.key" class="note-group">
          <h2 v-if="groupMode === 'tags'" class="note-group-title">
            {{ group.label }}
            <span class="note-group-count">({{ group.notes.length }})</span>
          </h2>
          <div :key="`${group.key}-grid-${columnCount}`" class="notes-masonry-grid">
            <AnimatedList
              v-for="(column, colIndex) in group.columns"
              :key="`${group.key}-col-${colIndex}`"
              tag="div"
              class="notes-masonry-column"
              :pin-leaving="false"
              :animate-height="false"
            >
              <NoteCard
                v-for="entry in column"
                :key="entry.item.id"
                :note="entry.item"
                :author-label="authorLabel(entry.item.created_by)"
                :date-label="formatDate(entry.item.updated_at ?? entry.item.created_at)"
                :like-count="likesFor(entry.item.id).length"
                :liked="likedByMe(entry.item.id)"
                :comment-count="commentsFor(entry.item.id).length"
                :highlight="highlightedIds.has(entry.item.id)"
                :stagger-delay="entry.originalIndex * STAGGER_DELAY_MS"
                :is-tag-filtered="isTagFiltered"
                @open-view="openNoteView"
                @open-comments="(note) => openNoteView(note, { focusComments: true })"
                @edit="openNoteEdit"
                @toggle-like="toggleLike"
                @toggle-tag="toggleTagFilter"
                @update:content="updateNoteContent"
              />
            </AnimatedList>
          </div>
        </section>
      </template>
    </div>

    <EmptyState v-if="!filteredNotes.length">
      {{ hasActiveTagFilter ? 'Keine Notizen mit den gewählten Tags.' : 'Noch keine Notizen.' }}
    </EmptyState>

    <NoteDialog
      :note="activeNote"
      :mode="dialogMode"
      :opened-in-mode="dialogOpenedInMode"
      :focus-comments="focusCommentsOnOpen"
      :all-tags="allTags"
      :author-label="activeNote ? authorLabel(activeNote.created_by) : ''"
      :date-label="activeNote ? formatDate(activeNote.updated_at ?? activeNote.created_at) : ''"
      :like-count="activeNote ? likesFor(activeNote.id).length : 0"
      :liked="activeNote ? likedByMe(activeNote.id) : false"
      :comments="activeNote ? commentItemsFor(activeNote.id) : []"
      :is-tag-filtered="isTagFiltered"
      @close="closeDialog"
      @update:mode="dialogMode = $event"
      @saved="onDialogSaved"
      @draft-saved="onDialogDraftSaved"
      @draft-removed="onDialogDraftRemoved"
      @delete="onDialogDelete"
      @update:content="updateNoteContent"
      @toggle-like="toggleLike"
      @toggle-tag="toggleTagFilter"
      @submit-comment="submitComment"
      @remove-comment="removeComment"
      @update-comment="updateComment"
      @toggle-comment-like="toggleCommentLike"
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
}

.header h1 {
  margin: 0;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
}

@include container-app-main-down('mobile') {
  .header {
    flex-direction: column;
    align-items: stretch;
  }

  .header :deep(.btn) {
    width: 100%;
    justify-content: center;
  }

  .header-actions {
    width: 100%;
  }

  /* "Neue Notiz" füllt die Restbreite, der Einstellungs-Trigger daneben bleibt icon-groß. */
  .header-actions :deep(.btn) {
    flex: 1;
  }
}

.notes-groups {
  width: 100%;
}

.note-group {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

/* Abstands-Regel: sichtbarer --space-*-Gap zwischen den Tag-Gruppen statt unsichtbarem Anliegen. */
.note-group + .note-group {
  margin-top: var(--space-xl);
}

.note-group-title {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  margin: 0;
  font-size: var(--font-size-md);
  color: var(--color-primary-dark);
}

.note-group-count {
  font-size: var(--font-size-xs);
  font-weight: 600;
  color: var(--color-text-muted);
}

.notes-masonry-grid {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
}

.notes-masonry-column {
  flex: 1 1 0%;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.error {
  color: var(--color-danger);
  margin: 0 0 var(--space-lg);
}
</style>
