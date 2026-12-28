<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api, ApiError } from '../api/client';
import type { Note, NoteComment, NoteLike, User, Attachment } from '../api/types';
import { useAuthStore } from '../stores/auth';
import { useTripStore } from '../stores/trip';
import { useLiveSyncStore } from '../stores/liveSync';
import RichTextEditor from '../components/RichTextEditor.vue';
import FormField from '../components/FormField.vue';
import RichTextDisplay from '../components/RichTextDisplay.vue';
import { isEmptyRichText } from '../utils/richText';
import { createLatestWinsSaveQueue } from '../utils/richTextChecklist';
import Modal from '../components/Modal.vue';
import EditButton from '../components/EditButton.vue';
import SocialRow from '../components/SocialRow.vue';
import Comments from '../components/Comments.vue';
import FileAttachments from '../components/FileAttachments.vue';
import ViewLoadingState from '../components/ViewLoadingState.vue';
import AnimatedList from '../components/primitives/AnimatedList.vue';
import DraftStatusBar from '../components/DraftStatusBar.vue';
import DraftBadge from '../components/DraftBadge.vue';
import PendingSyncBadge from '../components/PendingSyncBadge.vue';
import { formatDateTime } from '../utils/dateFormat';
import { useToast } from '../composables/useToast';
import { restoreTrashItem } from '../api/trash';
import { useDraftAutosave } from '../composables/useDraftAutosave';
import AppIcon from '../components/AppIcon.vue';
import Accordion from '../components/primitives/Accordion.vue';
import Button from '../components/primitives/Button.vue';
import ButtonGroup from '../components/primitives/ButtonGroup.vue';
import Card from '../components/primitives/Card.vue';
import EmptyState from '../components/primitives/EmptyState.vue';
import Input from '../components/primitives/Input.vue';
import ListSettingsMenu from '../components/ListSettingsMenu.vue';
import TagInput from '../components/TagInput.vue';
import { useNotesFilter } from '../composables/useNotesFilter';
import { ACTION_ICONS } from '../utils/actionIcons';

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
const openComments = ref<Set<number>>(new Set());
const highlightedIds = ref<Set<number>>(new Set());

const emptyForm = () => ({ title: '', content: '', tags: [] as string[] });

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
// pseudo-Gruppe ohne Überschrift - damit die Karten-Markup nur einmal existiert.
const displayGroups = computed(() => {
  if (groupMode.value === 'tags') {
    return groupedNotes.value;
  }

  return [{ key: '__all__', label: '', notes: filteredNotes.value }];
});

const noteGroupByOptions = [
  { value: 'none', label: 'Keine' },
  { value: 'tags', label: 'Tags' },
];

function onGroupByChange(value: string) {
  groupMode.value = value === 'tags' ? 'tags' : 'none';
}

const editingNote = ref<Note | null>(null);
const isNoteUploadingAttachments = ref(false);
const editForm = ref(emptyForm());
const editorRef = ref<InstanceType<typeof RichTextEditor> | null>(null);
const noteContentTouched = ref(false);

const isContentEmpty = computed(() => isEmptyRichText(editForm.value.content));
const showContentError = computed(() => noteContentTouched.value && isContentEmpty.value);

const isNewEmptyDraft = computed(
  () => Boolean(editingNote.value?.is_draft) && !hasFormContent(editForm.value)
);

const canSaveNote = computed(() => !isContentEmpty.value && !isNoteUploadingAttachments.value);
const noteSaveTooltip = computed(() => {
  if (isNoteUploadingAttachments.value) {
    return 'Dateianhänge werden noch hochgeladen…';
  }

  if (isContentEmpty.value) {
    return 'Bitte fülle zuerst den Inhalt der Notiz aus';
  }

  return undefined;
});

const isNoteDeleteDisabled = computed(
  () => isNoteUploadingAttachments.value || isNewEmptyDraft.value
);
const noteDeleteTooltip = computed(() => {
  if (isNoteUploadingAttachments.value) {
    return 'Dateianhänge werden noch hochgeladen…';
  }

  if (isNewEmptyDraft.value) {
    return 'Neuer Entwurf ist noch leer';
  }

  return undefined;
});

// Entwurfs-Zwischenspeicherung (Nutzer-Feedback: Eingaben sollen bei einem App-Absturz nicht
// verloren gehen) - siehe composables/useDraftAutosave.ts. draftKey der Edit-Instanz wird erst beim
// Öffnen ausgewertet (editingNote ist zu dem Zeitpunkt bereits gesetzt), daher als Getter statt
// eines statischen Strings.
const editDraft = useDraftAutosave(
  () => `notes:edit:${editingNote.value?.id}`,
  editForm,
  computed(() => editingNote.value !== null)
);

// Bereits als Entwurf gesicherte, aber noch nicht veröffentlichte eigene Notiz (#89) - höchstens
// eine gleichzeitig, siehe openNew()/closeForm() unten, die genau diesen Entwurf statt eines
// zusätzlichen zweiten wiederverwenden.
const myDraft = computed(
  () => notes.value.find((note) => note.is_draft && note.created_by === auth.user?.id) ?? null
);

// Tags gelten als Inhalt: ein Entwurf nur mit Tags wird beim Schließen nicht automatisch gelöscht
// (sonst würde die Eingabe stillschweigend verloren gehen) und darf nicht als "leer" gelten.
function hasFormContent(form: { title: string; content: string; tags: string[] }) {
  return form.title.trim().length > 0 || !isEmptyRichText(form.content) || form.tags.length > 0;
}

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

function toggleComments(noteId: number) {
  if (openComments.value.has(noteId)) {
    openComments.value.delete(noteId);
  } else {
    openComments.value.add(noteId);
  }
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
      (like) => !(like.note_id === noteId && like.user_id === auth.user!.id)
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

// "+ Neue Notiz": ein bereits gesicherter eigener Entwurf wird weiterbearbeitet statt einen
// zweiten, parallelen Entwurf anzulegen (#89). Ansonsten wird direkt ein neuer Entwurf in
// der Datenbank angelegt, damit sofort Anhänge (Bilder/Dateien) hochgeladen werden können.
async function openNew() {
  noteContentTouched.value = false;

  if (myDraft.value) {
    startEdit(myDraft.value);
  } else {
    try {
      const created = await api.post<Note>('/notes', {
        trip_id: tripId,
        title: undefined,
        content: '',
        content_format: 'html',
        is_draft: true,
      });
      notes.value.unshift(created);
      startEdit(created);
    } catch (err) {
      error.value = err instanceof ApiError ? err.message : 'Fehler beim Anlegen der Notiz.';
    }
  }
}

function startEdit(note: Note) {
  noteContentTouched.value = false;
  editForm.value = { title: note.title ?? '', content: note.content, tags: [...(note.tags ?? [])] };
  editingNote.value = note;
}

const isNoteTitleModified = computed(
  () =>
    editingNote.value !== null &&
    !editingNote.value.is_draft &&
    editForm.value.title !== (editingNote.value.title ?? '')
);
const isNoteContentModified = computed(
  () =>
    editingNote.value !== null &&
    !editingNote.value.is_draft &&
    editForm.value.content !== editingNote.value.content
);
const isNoteTagsModified = computed(
  () =>
    editingNote.value !== null &&
    !editingNote.value.is_draft &&
    editForm.value.tags.join('\u0000') !== (editingNote.value.tags ?? []).join('\u0000')
);

// Explizites "Speichern"/"Veröffentlichen" macht aus einem Entwurf immer eine veröffentlichte Notiz
// (is_draft:false) - für bereits veröffentlichte Notizen ist das ein No-op, da dort schon 0.
async function submitEdit() {
  if (isContentEmpty.value) {
    noteContentTouched.value = true;
    editorRef.value?.focus();
    return;
  }

  if (!editingNote.value || isNoteUploadingAttachments.value) {
    return;
  }

  const updated = await api.put<Note>(`/notes/${editingNote.value.id}`, {
    title: editForm.value.title || undefined,
    content: editForm.value.content,
    content_format: 'html',
    is_draft: false,
    tags: editForm.value.tags,
  });
  const idx = notes.value.findIndex((note) => note.id === updated.id);

  if (idx !== -1) {
    notes.value[idx] = updated;
  }

  editDraft.clear();
  editingNote.value = null;
}

// Schließen ohne "Speichern" bei einem noch unveröffentlichten Entwurf sichert den aktuellen Stand
// weiterhin als Entwurf (statt die Änderungen zu verwerfen) - bei einer bereits veröffentlichten
// Notiz bleibt es wie bisher beim reinen Verwerfen des Bearbeitungs-Zwischenstands.
// Leere Entwürfe (ohne Titel/Inhalt und ohne Anhänge) werden automatisch wieder gelöscht,
// um die Übersicht nicht mit Dateileichen zu füllen.
async function closeEditForm() {
  if (editingNote.value?.is_draft) {
    if (hasFormContent(editForm.value)) {
      const updated = await api.put<Note>(`/notes/${editingNote.value.id}`, {
        title: editForm.value.title || undefined,
        content: editForm.value.content,
        content_format: 'html',
        is_draft: true,
        tags: editForm.value.tags,
      });
      const idx = notes.value.findIndex((note) => note.id === updated.id);

      if (idx !== -1) {
        notes.value[idx] = updated;
      }
    } else {
      // Prüfen, ob Dateianhänge existieren - wenn nein, den leeren Entwurf löschen.
      try {
        const attachments = await api.get<Attachment[]>(
          `/attachments?domain=notes&entity_id=${editingNote.value.id}`
        );

        if (attachments.length === 0) {
          await api.delete(`/notes/${editingNote.value.id}`);
          notes.value = notes.value.filter((note) => note.id !== editingNote.value!.id);
        }
      } catch (e) {
        console.error('Fehler beim Aufräumen des leeren Entwurfs', e);
      }
    }
  }

  editDraft.clear();
  editingNote.value = null;
}

function discardEditDraft() {
  if (!editingNote.value) {
    return;
  }

  const isDraft = editingNote.value.is_draft;
  startEdit(editingNote.value);
  editDraft.clear();
  showToast({
    message: isDraft ? 'Entwurf verworfen.' : 'Änderungen verworfen.',
    type: 'info',
  });
}

async function deleteEditingNote() {
  if (!editingNote.value || isNoteUploadingAttachments.value) {
    return;
  }

  const id = editingNote.value.id;
  editDraft.clear();
  editingNote.value = null;
  await remove(id);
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
        <Button @click="openNew"
          ><AppIcon :icon="ACTION_ICONS.filePlus" :size="14" group="actions" /> Neue Notiz</Button
        >
      </div>
    </div>

    <p v-if="error" class="error">{{ error }}</p>

    <section v-for="group in displayGroups" :key="group.key" class="note-group">
      <h2 v-if="groupMode === 'tags'" class="note-group-title">
        {{ group.label }}
        <span class="note-group-count">({{ group.notes.length }})</span>
      </h2>
      <AnimatedList tag="div" class="masonry cards" :pin-leaving="false" :animate-height="false">
        <Card
          v-for="(note, index) in group.notes"
          :key="note.id"
          class="note-card animate-cascade"
          :style="{ '--stagger-delay': `${index * 60}ms` }"
          :highlight="highlightedIds.has(note.id)"
        >
          <div class="note-body">
            <div class="note-head">
              <h3 v-if="note.title">{{ note.title }}</h3>
              <DraftBadge v-if="note.is_draft" />
              <PendingSyncBadge v-if="note._pending" />
              <div class="note-actions">
                <EditButton size="md" shape="squircle" variant="ghost" @click="startEdit(note)" />
              </div>
            </div>
            <div v-if="note.tags?.length" class="note-tags">
              <button
                v-for="tag in note.tags"
                :key="tag"
                type="button"
                class="note-tag"
                :class="{ 'note-tag--active': isTagFiltered(tag) }"
                :aria-pressed="isTagFiltered(tag)"
                :title="
                  isTagFiltered(tag)
                    ? `Filter nach „${tag}“ aufheben`
                    : `Notizen mit dem Tag „${tag}“ zeigen`
                "
                @click="toggleTagFilter(tag)"
              >
                {{ tag }}
              </button>
            </div>
            <RichTextDisplay
              class="content"
              :content="note.content"
              :format="note.content_format"
              interactive
              @update:content="(html) => updateNoteContent(note, html)"
            />
            <FileAttachments domain="notes" :entity-id="note.id" :editable="false" />
            <div class="note-footer">
              <p class="meta">
                {{ authorLabel(note.created_by) }} ·
                {{ formatDate(note.updated_at ?? note.created_at) }}
              </p>
              <SocialRow
                :like-count="likesFor(note.id).length"
                :liked="likedByMe(note.id)"
                :comment-count="commentsFor(note.id).length"
                :comments-open="openComments.has(note.id)"
                @toggle-like="toggleLike(note.id)"
                @toggle-comments="toggleComments(note.id)"
              />
            </div>
          </div>
          <Accordion :expanded="openComments.has(note.id)">
            <Comments
              :comments="commentItemsFor(note.id)"
              @submit="(content) => submitComment(note.id, content)"
              @remove="removeComment"
              @update="updateComment"
              @toggle-like="toggleCommentLike"
            />
          </Accordion>
        </Card>
      </AnimatedList>
    </section>
    <EmptyState v-if="!filteredNotes.length">
      {{ hasActiveTagFilter ? 'Keine Notizen mit den gewählten Tags.' : 'Noch keine Notizen.' }}
    </EmptyState>

    <Modal
      :model-value="editingNote !== null"
      :title="editingNote?.is_draft ? 'Notiz anlegen' : 'Notiz bearbeiten'"
      full-height
      :confirm-close="!editingNote?.is_draft && editDraft.isDirty.value"
      confirm-close-entity="Notiz"
      @update:model-value="(v) => !v && closeEditForm()"
    >
      <form class="add-form" @submit.prevent="submitEdit">
        <FormField
          icon="title"
          label="Titel"
          :modified="isNoteTitleModified"
          v-slot="{ id, modified }"
        >
          <Input
            :id="id"
            v-model="editForm.title"
            type="text"
            placeholder="Titel"
            :modified="modified"
          />
        </FormField>
        <FormField icon="category" label="Tags" :modified="isNoteTagsModified">
          <TagInput v-model="editForm.tags" :suggestions="allTags" />
        </FormField>
        <FormField
          icon="note"
          label="Inhalt"
          required
          :invalid="showContentError"
          :modified="isNoteContentModified"
          :error="showContentError ? 'Dieses Feld muss noch ausgefüllt werden.' : undefined"
          v-slot="{ invalid, modified }"
        >
          <RichTextEditor
            ref="editorRef"
            v-model="editForm.content"
            :invalid="invalid"
            :modified="modified"
            @blur="noteContentTouched = true"
          />
        </FormField>
        <FileAttachments
          v-if="editingNote"
          domain="notes"
          :entity-id="editingNote.id"
          v-model:uploading="isNoteUploadingAttachments"
        />
        <DraftStatusBar
          :status="editDraft.status.value"
          :restored="editDraft.restored.value"
          :can-discard="true"
          :mode="editingNote?.is_draft ? 'create' : 'edit'"
          @discard="discardEditDraft"
        />
        <ButtonGroup no-margin class="actions-row">
          <Button
            type="button"
            variant="danger"
            secondary
            :icon="ACTION_ICONS.delete"
            :disabled="isNoteDeleteDisabled"
            :title="noteDeleteTooltip"
            @click="deleteEditingNote"
          >
            Löschen
          </Button>
          <div class="spacer"></div>
          <Button type="button" variant="secondary" class="btn-cancel" @click="closeEditForm">
            Abbrechen
          </Button>
          <Button type="submit" :disabled="!canSaveNote" :title="noteSaveTooltip">{{
            editingNote?.is_draft ? 'Veröffentlichen' : 'Speichern'
          }}</Button>
        </ButtonGroup>
      </form>
    </Modal>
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

.add-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
}

.cards {
  column-width: 280px;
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

/* Tag-Pille (#1056): Klick aktiviert/deaktiviert den Tag-Filter - aktive Pills heben sich mit
   Primary-Tint ab (analog Badge--primary), sonst gleiche Optik wie die Vorschlags-Chips. */
.note-tags {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
}

.note-tag {
  padding: var(--space-2xs) var(--space-sm);
  font-family: inherit;
  font-size: var(--font-size-xs);
  font-weight: 600;
  line-height: var(--line-height-tight);
  white-space: nowrap;
  color: var(--color-text-muted);
  background: var(--color-hover);
  border: none;
  border-radius: var(--radius-pill);
  cursor: pointer;
  transition:
    color var(--transition-fast) var(--ease-out),
    background-color var(--transition-fast) var(--ease-out);
}

.note-tag--active {
  background: var(--color-primary-tint);
  color: var(--color-primary-dark);
}

.note-tag:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
  box-shadow: var(--focus-ring-halo, 0 0 0 2px var(--color-surface));
}

@include can-hover {
  .note-tag:not(.note-tag--active):is(:hover, :focus-visible) {
    color: var(--color-text);
    background: var(--color-control-hover-bg);
  }
}

.note-card {
  display: flex;
  flex-direction: column;
}

.note-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
  flex: 1;
}

.note-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-sm);
  margin-top: auto;
}

.note-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-sm);
}

.note-head h3 {
  flex: 1;
  min-width: 0;
  margin: 0;
  font-size: var(--font-size-md);
  color: var(--color-primary-dark);
  overflow-wrap: break-word;
}

.note-actions {
  display: flex;
  gap: var(--space-xs);
  flex-shrink: 0;
  /* Rückt die Buttons auch dann ans rechte Zeilenende, wenn kein h3 (flex:1) daneben steht, das
     sie von selbst dorthin schiebt - z. B. bei einem Entwurf ohne Titel, wo nur DraftBadge.vue's
     Pille (white-space:nowrap, kein flex:1) davor sitzt. Ohne das drängten Badge+Buttons auf
     schmalen Karten/Screens ungebremst über den rechten Card-Rand hinaus (siehe flex-wrap oben,
     das genau für diesen Fall zusätzlich einen Zeilenumbruch statt Überlauf erlaubt). */
  margin-left: auto;
}

.error {
  color: var(--color-danger);
  margin: 0 0 var(--space-lg);
}

.content {
  margin: 0;
  color: var(--color-text);
  overflow-wrap: anywhere;
}

.meta {
  margin: 0;
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  min-width: 0;
  overflow-wrap: break-word;
}
</style>
