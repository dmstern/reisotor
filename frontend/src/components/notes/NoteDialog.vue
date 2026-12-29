<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { api, ApiError } from '../../api/client';
import type { Attachment, Note } from '../../api/types';
import Modal from '../Modal.vue';
import FormField from '../FormField.vue';
import RichTextEditor from '../RichTextEditor.vue';
import RichTextDisplay from '../RichTextDisplay.vue';
import FileAttachments from '../FileAttachments.vue';
import DraftStatusBar from '../DraftStatusBar.vue';
import DraftBadge from '../DraftBadge.vue';
import PendingSyncBadge from '../PendingSyncBadge.vue';
import EditButton from '../EditButton.vue';
import SocialRow from '../SocialRow.vue';
import Comments, { type CommentItem } from '../Comments.vue';
import TagInput from '../TagInput.vue';
import Badge from '../primitives/Badge.vue';
import Button from '../primitives/Button.vue';
import ButtonGroup from '../primitives/ButtonGroup.vue';
import Input from '../primitives/Input.vue';
import { isEmptyRichText } from '../../utils/richText';
import { useDraftAutosave } from '../../composables/useDraftAutosave';
import { useToast } from '../../composables/useToast';
import { ACTION_ICONS } from '../../utils/actionIcons';

const props = withDefaults(
  defineProps<{
    note: Note | null;
    mode: 'view' | 'edit';
    openedInMode: 'view' | 'edit';
    focusComments?: boolean;
    allTags: string[];
    authorLabel: string;
    dateLabel: string;
    likeCount: number;
    liked: boolean;
    comments: CommentItem[];
    isTagFiltered: (tag: string) => boolean;
  }>(),
  { focusComments: false }
);

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'update:mode', mode: 'view' | 'edit'): void;
  (e: 'saved', updated: Note, returnToView: boolean): void;
  (e: 'draft-saved', updated: Note): void;
  (e: 'draft-removed', noteId: number): void;
  (e: 'delete', noteId: number): void;
  (e: 'update:content', note: Note, html: string): void;
  (e: 'toggle-like', noteId: number): void;
  (e: 'toggle-tag', tag: string): void;
  (e: 'submit-comment', noteId: number, content: string): void;
  (e: 'remove-comment', commentId: number): void;
  (e: 'update-comment', commentId: number, content: string): void;
  (e: 'toggle-comment-like', commentId: number): void;
}>();

const { showToast } = useToast();

const emptyForm = () => ({ title: '', content: '', tags: [] as string[] });

const editForm = ref(emptyForm());
const editorRef = ref<InstanceType<typeof RichTextEditor> | null>(null);
const editFormRef = ref<HTMLFormElement | null>(null);
const headerEditActionRef = ref<HTMLElement | null>(null);
const commentsSectionRef = ref<HTMLElement | null>(null);
const noteContentTouched = ref(false);
const isNoteUploadingAttachments = ref(false);
const saving = ref(false);
const showDiscardToViewConfirm = ref(false);

const editDraft = useDraftAutosave(
  () => `notes:edit:${props.note?.id}`,
  editForm,
  computed(() => props.note !== null && props.mode === 'edit')
);

function populateEditForm(note: Note) {
  noteContentTouched.value = false;
  editForm.value = {
    title: note.title ?? '',
    content: note.content,
    tags: [...(note.tags ?? [])],
  };
}

watch(
  () => [props.note?.id, props.mode] as const,
  ([id, mode], previous) => {
    const prevId = previous?.[0];
    const prevMode = previous?.[1];

    if (id != null && props.note && mode === 'edit' && (id !== prevId || prevMode !== 'edit')) {
      populateEditForm(props.note);
    }

    if (mode !== 'edit') {
      showDiscardToViewConfirm.value = false;
    }

    if (id != null && id === prevId && prevMode != null && prevMode !== mode) {
      if (mode === 'edit') {
        nextTick(() => {
          editFormRef.value?.querySelector<HTMLElement>('input')?.focus({ preventScroll: true });
        });
      } else {
        nextTick(() => {
          headerEditActionRef.value
            ?.querySelector<HTMLElement>('button')
            ?.focus({ preventScroll: true });
        });
      }
    }
  },
  { immediate: true }
);

watch(
  () => [props.note?.id, props.mode, props.focusComments] as const,
  ([id, mode, focusComments]) => {
    if (id == null || mode !== 'view' || !focusComments) {
      return;
    }

    nextTick(() => {
      requestAnimationFrame(() => {
        commentsSectionRef.value?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    });
  }
);

// Tags gelten als Inhalt: ein Entwurf nur mit Tags wird beim Schließen nicht automatisch gelöscht.
function hasFormContent(form: { title: string; content: string; tags: string[] }) {
  return form.title.trim().length > 0 || !isEmptyRichText(form.content) || form.tags.length > 0;
}

const dialogTitle = computed(() => {
  if (props.mode === 'view') {
    return props.note?.title?.trim() || 'Notiz';
  }

  return props.note?.is_draft ? 'Notiz anlegen' : 'Notiz bearbeiten';
});

const isContentEmpty = computed(() => isEmptyRichText(editForm.value.content));
const showContentError = computed(() => noteContentTouched.value && isContentEmpty.value);

const isNewEmptyDraft = computed(
  () => Boolean(props.note?.is_draft) && !hasFormContent(editForm.value)
);

const canSaveNote = computed(
  () => !isContentEmpty.value && !isNoteUploadingAttachments.value && !saving.value
);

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

const isNoteTitleModified = computed(
  () =>
    props.note !== null && !props.note.is_draft && editForm.value.title !== (props.note.title ?? '')
);
const isNoteContentModified = computed(
  () => props.note !== null && !props.note.is_draft && editForm.value.content !== props.note.content
);
const isNoteTagsModified = computed(
  () =>
    props.note !== null &&
    !props.note.is_draft &&
    editForm.value.tags.join('\u0000') !== (props.note.tags ?? []).join('\u0000')
);

const isAnyFieldModified = computed(
  () => isNoteTitleModified.value || isNoteContentModified.value || isNoteTagsModified.value
);

function enterEditMode() {
  emit('update:mode', 'edit');
}

function onViewContentUpdate(html: string) {
  if (!props.note) {
    return;
  }

  emit('update:content', props.note, html);
}

function onSubmitComment(content: string) {
  if (!props.note) {
    return;
  }

  emit('submit-comment', props.note.id, content);
}

function handleViewTagClick(tag: string) {
  emit('toggle-tag', tag);
  emit('close');
}

async function submitEdit() {
  if (isContentEmpty.value) {
    noteContentTouched.value = true;
    editorRef.value?.focus();
    return;
  }

  if (!props.note || isNoteUploadingAttachments.value || saving.value) {
    return;
  }

  saving.value = true;

  try {
    const updated = await api.put<Note>(`/notes/${props.note.id}`, {
      title: editForm.value.title || undefined,
      content: editForm.value.content,
      content_format: 'html',
      is_draft: false,
      tags: editForm.value.tags,
    });

    editDraft.clear();
    emit('saved', updated, props.openedInMode === 'view');
  } catch (err) {
    showToast({
      message: err instanceof ApiError ? err.message : 'Notiz konnte nicht gespeichert werden.',
      type: 'error',
    });
  } finally {
    saving.value = false;
  }
}

async function handleCancelEdit() {
  if (props.openedInMode === 'view') {
    if (!props.note?.is_draft && (editDraft.isDirty.value || isAnyFieldModified.value)) {
      showDiscardToViewConfirm.value = true;
      return;
    }

    editDraft.clear();
    emit('update:mode', 'view');
    return;
  }

  await handleModalClose();
}

function confirmDiscardToView() {
  showDiscardToViewConfirm.value = false;
  editDraft.clear();
  emit('update:mode', 'view');
}

async function handleModalClose() {
  if (props.mode === 'edit' && props.note?.is_draft) {
    if (hasFormContent(editForm.value)) {
      try {
        const updated = await api.put<Note>(`/notes/${props.note.id}`, {
          title: editForm.value.title || undefined,
          content: editForm.value.content,
          content_format: 'html',
          is_draft: true,
          tags: editForm.value.tags,
        });
        emit('draft-saved', updated);
      } catch (err) {
        showToast({
          message:
            err instanceof ApiError ? err.message : 'Entwurf konnte nicht gespeichert werden.',
          type: 'error',
        });
      }
    } else {
      try {
        const attachments = await api.get<Attachment[]>(
          `/attachments?domain=notes&entity_id=${props.note.id}`
        );

        if (attachments.length === 0) {
          await api.delete(`/notes/${props.note.id}`);
          emit('draft-removed', props.note.id);
        }
      } catch (err) {
        console.error('Fehler beim Aufräumen des leeren Entwurfs', err);
      }
    }
  }

  if (props.mode === 'edit') {
    editDraft.clear();
  }

  emit('close');
}

function discardEditDraft() {
  if (!props.note) {
    return;
  }

  const isDraft = props.note.is_draft;
  populateEditForm(props.note);
  editDraft.clear();
  showToast({
    message: isDraft ? 'Entwurf verworfen.' : 'Änderungen verworfen.',
    type: 'info',
  });
}

function deleteEditingNote() {
  if (!props.note || isNoteUploadingAttachments.value) {
    return;
  }

  const id = props.note.id;
  editDraft.clear();
  emit('delete', id);
}
</script>

<template>
  <Modal
    :model-value="note !== null"
    :title="dialogTitle"
    :size="mode === 'view' ? 'lg' : 'xl'"
    :full-height="mode === 'edit'"
    :confirm-close="
      mode === 'edit' && !note?.is_draft && (editDraft.isDirty.value || isAnyFieldModified)
    "
    confirm-close-entity="Notiz"
    @update:model-value="(visible) => !visible && handleModalClose()"
  >
    <template #header-actions>
      <span v-if="mode === 'view' && note" ref="headerEditActionRef" class="note-header-edit-wrap">
        <EditButton
          size="md"
          shape="squircle"
          variant="ghost"
          title="Bearbeiten"
          aria-label="Bearbeiten"
          @click="enterEditMode"
        />
      </span>
    </template>

    <div v-if="mode === 'view' && note" class="note-view">
      <div class="note-view-meta-row">
        <p class="note-view-meta">{{ authorLabel }} · {{ dateLabel }}</p>
        <div v-if="note.is_draft || note._pending" class="note-view-badges">
          <DraftBadge v-if="note.is_draft" />
          <PendingSyncBadge v-if="note._pending" />
        </div>
      </div>

      <div v-if="note.tags?.length" class="note-tags">
        <Badge
          v-for="tag in note.tags"
          :key="tag"
          as="button"
          :variant="isTagFiltered(tag) ? 'primary' : 'default'"
          :aria-pressed="isTagFiltered(tag)"
          :title="
            isTagFiltered(tag)
              ? `Filter nach „${tag}“ aufheben`
              : `Notizen mit dem Tag „${tag}“ zeigen`
          "
          @click="handleViewTagClick(tag)"
        >
          {{ tag }}
        </Badge>
      </div>

      <RichTextDisplay
        class="note-view-content"
        :content="note.content"
        :format="note.content_format"
        interactive
        @update:content="onViewContentUpdate"
      />

      <FileAttachments domain="notes" :entity-id="note.id" :editable="false" />

      <div class="note-view-social">
        <div ref="commentsSectionRef" class="note-view-social-header">
          <h3 class="note-view-comments-title">
            Kommentare
            <span v-if="comments.length" class="note-view-comments-count">
              ({{ comments.length }})
            </span>
          </h3>
          <SocialRow
            :like-count="likeCount"
            :liked="liked"
            :show-comments-button="false"
            @toggle-like="emit('toggle-like', note.id)"
          />
        </div>
        <Comments
          :comments="comments"
          @submit="onSubmitComment"
          @remove="(commentId) => emit('remove-comment', commentId)"
          @update="(commentId, content) => emit('update-comment', commentId, content)"
          @toggle-like="(commentId) => emit('toggle-comment-like', commentId)"
        />
      </div>
    </div>

    <form
      v-else-if="mode === 'edit' && note"
      ref="editFormRef"
      class="add-form"
      @submit.prevent="submitEdit"
    >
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
        domain="notes"
        :entity-id="note.id"
        v-model:uploading="isNoteUploadingAttachments"
      />
      <DraftStatusBar
        :status="editDraft.status.value"
        :restored="editDraft.restored.value"
        :can-discard="true"
        :mode="note.is_draft ? 'create' : 'edit'"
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
        <Button type="button" variant="secondary" class="btn-cancel" @click="handleCancelEdit">
          Abbrechen
        </Button>
        <Button type="submit" :disabled="!canSaveNote" :title="noteSaveTooltip">
          {{ note.is_draft ? 'Veröffentlichen' : 'Speichern' }}
        </Button>
      </ButtonGroup>
    </form>
  </Modal>

  <Modal v-model="showDiscardToViewConfirm" title="Ungespeicherte Änderungen verwerfen?">
    <div class="confirm-discard-modal">
      <p class="confirm-discard-message">
        Du hast ungespeicherte Änderungen an dieser Notiz vorgenommen. Möchtest du sie verwerfen
        oder weiter bearbeiten?
      </p>
      <ButtonGroup no-margin align="stretch" class="actions-row">
        <Button type="button" variant="secondary" @click="showDiscardToViewConfirm = false">
          Weiter bearbeiten
        </Button>
        <Button type="button" variant="danger" @click="confirmDiscardToView">
          Änderungen verwerfen
        </Button>
      </ButtonGroup>
    </div>
  </Modal>
</template>

<style lang="scss" scoped>
.note-view {
  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
}

.note-view-meta-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-sm);
}

.note-view-meta {
  margin: 0;
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
}

.note-view-badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-xs);
}

.note-tags {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1-5);
}

.note-view-content {
  margin: 0;
  color: var(--color-text);
  overflow-wrap: anywhere;
}

.note-view-social {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
  padding-top: var(--space-md);
  @include divider-engraved('top');
}

.note-view-social-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-sm);
}

.note-view-comments-title {
  margin: 0;
  font-size: var(--font-size-md);
  color: var(--color-primary-dark);
}

.note-view-comments-count {
  font-size: var(--font-size-xs);
  font-weight: 600;
  color: var(--color-text-muted);
}

.add-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
}

.note-header-edit-wrap {
  display: inline-flex;
}

.confirm-discard-modal {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
}

.confirm-discard-message {
  margin: 0;
  font-size: var(--font-size-sm);
  line-height: var(--line-height-normal);
  color: var(--color-text-secondary);
}
</style>
