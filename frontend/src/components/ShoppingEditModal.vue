<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { Period, ShoppingItem, User } from '../api/types';
import type { ShoppingFormInput } from '../composables/useShoppingList';
import { useDraftAutosave } from '../composables/useDraftAutosave';
import { useToast } from '../composables/useToast';
import { PERIOD_META } from '../utils/period';
import { ACTION_ICONS } from '../utils/actionIcons';
import Modal from './Modal.vue';
import FormField from './FormField.vue';
import Input from './primitives/Input.vue';
import Select from './primitives/Select.vue';
import Combobox from './Combobox.vue';
import Button from './primitives/Button.vue';
import DraftStatusBar from './DraftStatusBar.vue';

const props = defineProps<{
  item: ShoppingItem | null;
  users: User[];
  knownShops: string[];
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'submit', id: number, form: ShoppingFormInput, checked: boolean): void;
  (e: 'delete', id: number): void;
}>();

const { showToast } = useToast();

const emptyForm = () => ({
  label: '',
  assigned_to_user_id: '' as string | number,
  link: '',
  note: '',
  shop: '',
  period: '' as Period | '',
});

function formValuesFromItem(item: ShoppingItem) {
  return {
    label: item.label,
    assigned_to_user_id: item.assigned_to_user_id != null ? String(item.assigned_to_user_id) : '',
    link: item.link ?? '',
    note: item.note ?? '',
    shop: item.shop ?? '',
    period: (item.period as Period | '') ?? '',
  };
}

const editForm = ref(emptyForm());
const initialSnapshot = ref<ReturnType<typeof emptyForm> | null>(null);
const editLabelTouched = ref(false);

watch(
  () => props.item,
  (newItem) => {
    editLabelTouched.value = false;

    if (newItem) {
      const initial = formValuesFromItem(newItem);
      editForm.value = { ...initial };
      initialSnapshot.value = initial;
    } else {
      initialSnapshot.value = null;
    }
  },
  { immediate: true }
);

const isLabelModified = computed(
  () => initialSnapshot.value !== null && editForm.value.label !== initialSnapshot.value.label
);
const isBuyerModified = computed(
  () =>
    initialSnapshot.value !== null &&
    String(editForm.value.assigned_to_user_id) !== String(initialSnapshot.value.assigned_to_user_id)
);
const isShopModified = computed(
  () => initialSnapshot.value !== null && editForm.value.shop !== initialSnapshot.value.shop
);
const isPeriodModified = computed(
  () => initialSnapshot.value !== null && editForm.value.period !== initialSnapshot.value.period
);
const isLinkModified = computed(
  () => initialSnapshot.value !== null && editForm.value.link !== initialSnapshot.value.link
);
const isNoteModified = computed(
  () => initialSnapshot.value !== null && editForm.value.note !== initialSnapshot.value.note
);
const isFormerBuyer = computed(
  () =>
    props.item?.assigned_to_user_id != null &&
    !props.users.some((candidate) => candidate.id === props.item?.assigned_to_user_id)
);

const editDraft = useDraftAutosave(
  () => `shopping:edit:${props.item?.id}`,
  editForm,
  computed(() => props.item !== null)
);

function handleSubmit() {
  if (!editForm.value.label.trim()) {
    editLabelTouched.value = true;
    return;
  }

  if (!props.item) {
    return;
  }

  emit(
    'submit',
    props.item.id,
    {
      label: editForm.value.label.trim(),
      assigned_to_user_id: editForm.value.assigned_to_user_id
        ? Number(editForm.value.assigned_to_user_id)
        : null,
      link: editForm.value.link || undefined,
      note: editForm.value.note || undefined,
      shop: editForm.value.shop || undefined,
      period: editForm.value.period || undefined,
    },
    !!props.item.checked
  );
  editDraft.clear();
  emit('close');
}

function handleClose() {
  editLabelTouched.value = false;
  editDraft.clear();
  emit('close');
}

function discardDraft() {
  if (!props.item) {
    return;
  }

  editForm.value = formValuesFromItem(props.item);
  editDraft.clear();
  showToast({ message: 'Änderungen verworfen.', type: 'info' });
}

function handleDelete() {
  if (!props.item) {
    return;
  }

  const id = props.item.id;
  handleClose();
  emit('delete', id);
}
</script>

<template>
  <Modal
    :model-value="item !== null"
    title="Artikel bearbeiten"
    full-height
    :confirm-close="editDraft.isDirty.value"
    confirm-close-entity="Eintrag"
    @update:model-value="(v) => !v && handleClose()"
  >
    <form class="edit-form" @submit.prevent="handleSubmit">
      <FormField
        icon="title"
        label="Artikel"
        required
        :invalid="editLabelTouched && !editForm.label.trim()"
        :modified="isLabelModified"
        :error="
          editLabelTouched && !editForm.label.trim()
            ? 'Dieses Feld muss noch ausgefüllt werden.'
            : undefined
        "
        v-slot="{ id, invalid, modified }"
      >
        <Input
          :id="id"
          v-model="editForm.label"
          type="text"
          placeholder="Artikel"
          required
          :invalid="invalid"
          :modified="modified"
          @blur="editLabelTouched = true"
        />
      </FormField>

      <FormField icon="shop" label="Shop" :modified="isShopModified" v-slot="{ id, modified }">
        <Combobox
          :id="id"
          v-model="editForm.shop"
          :options="knownShops"
          placeholder="Shop/Laden"
          :modified="modified"
        />
      </FormField>

      <FormField
        v-if="users.length > 1 || isFormerBuyer"
        icon="person"
        label="Einkäufer:in"
        :modified="isBuyerModified"
        v-slot="{ id, modified }"
      >
        <Select :id="id" v-model="editForm.assigned_to_user_id" :modified="modified">
          <option value="">Kein:e Einkäufer:in</option>
          <option v-if="isFormerBuyer" :value="String(item!.assigned_to_user_id)">
            👤 Ehemaliges Mitglied
          </option>
          <option v-for="u in users" :key="u.id" :value="String(u.id)">
            {{ u.avatar }} {{ u.username }}
          </option>
        </Select>
      </FormField>

      <FormField
        icon="period"
        label="Zeitraum"
        :modified="isPeriodModified"
        v-slot="{ id, modified }"
      >
        <Select :id="id" v-model="editForm.period" :modified="modified">
          <option value="">Kein Zeitraum</option>
          <option value="before">{{ PERIOD_META.before }}</option>
          <option value="during">{{ PERIOD_META.during }}</option>
        </Select>
      </FormField>

      <FormField icon="link" label="Link" :modified="isLinkModified" v-slot="{ id, modified }">
        <Input
          :id="id"
          v-model="editForm.link"
          type="url"
          placeholder="Link"
          :modified="modified"
        />
      </FormField>

      <FormField icon="note" label="Notiz" :modified="isNoteModified" v-slot="{ id, modified }">
        <Input
          :id="id"
          v-model="editForm.note"
          type="text"
          placeholder="Notiz"
          :modified="modified"
        />
      </FormField>

      <DraftStatusBar
        :status="editDraft.status.value"
        :restored="editDraft.restored.value"
        :can-discard="true"
        mode="edit"
        @discard="discardDraft"
      />

      <div class="actions-row">
        <Button
          type="button"
          variant="danger"
          secondary
          :icon="ACTION_ICONS.delete"
          @click="handleDelete"
        >
          Löschen
        </Button>
        <div class="spacer"></div>
        <Button type="button" variant="secondary" class="btn-cancel" @click="handleClose">
          Abbrechen
        </Button>
        <Button type="submit" variant="primary" :disabled="!editForm.label.trim()">
          Speichern
        </Button>
      </div>
    </form>
  </Modal>
</template>

<style scoped>
.edit-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
  padding: 0;
}
</style>
