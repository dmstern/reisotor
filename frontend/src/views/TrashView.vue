<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { api } from '../api/client';
import { restoreTrashItem } from '../api/trash';
import type { User } from '../api/types';
import { useTripStore } from '../stores/trip';
import ViewLoadingState from '../components/ViewLoadingState.vue';
import AppIcon from '../components/AppIcon.vue';
import Button from '../components/primitives/Button.vue';
import Card from '../components/primitives/Card.vue';
import EmptyState from '../components/primitives/EmptyState.vue';
import AnimatedList from '../components/primitives/AnimatedList.vue';
import { SECTION_ICON_DEFS } from '../utils/sectionIcons';
import { ACTION_ICONS } from '../utils/actionIcons';
import { FORM_FIELD_ICONS } from '../utils/formFieldIcons';
import type { IconDef } from '../utils/icon';
import { stripHtml } from '../utils/richText';

// Eintrag aus GET /trash (routes/trash.ts): `data` trägt die komplette, noch nicht formatierte
// Zeile – jeder Objekttyp braucht eine eigene kleine Extraktionsregel (titleFor unten), da die
// Tabellen unterschiedliche Feldnamen für "den Titel" verwenden (title/name/label/content).
interface TrashEntry {
  type: string;
  id: number;
  label: string;
  deletedAt: string;
  data: Record<string, unknown>;
}

const route = useRoute();
const tripStore = useTripStore();
const tripId = computed(() => Number(route.params.tripId) || (tripStore.currentTripId as number));
const currentTrip = computed(
  () => tripStore.trips.find((trip) => trip.id === tripId.value) || tripStore.currentTrip
);
const entries = ref<TrashEntry[]>([]);
const users = ref<User[]>([]);
const loading = ref(true);
const restoringKey = ref<string | null>(null);
const deletingKey = ref<string | null>(null);
const emptyingTrash = ref(false);
const error = ref('');
const failedThumbKeys = ref<Set<string>>(new Set());

// Dieselben Icons wie in der NavBar/den jeweiligen Fachsichten (siehe App.vue/NavBar.vue), damit
// ein Objekttyp im Papierkorb auf den ersten Blick genauso aussieht wie überall sonst in der App.
const TYPE_ICON: Record<string, IconDef> = {
  schedule_item: SECTION_ICON_DEFS.calendar,
  excursion: SECTION_ICON_DEFS.excursions,
  spot: SECTION_ICON_DEFS.map,
  travel_item: SECTION_ICON_DEFS.travel,
  budget_item: SECTION_ICON_DEFS.budget,
  budget_transfer: SECTION_ICON_DEFS.budget,
  todo: SECTION_ICON_DEFS.todo,
  packing_item: SECTION_ICON_DEFS.packing,
  shopping_item: SECTION_ICON_DEFS.shopping,
  note: SECTION_ICON_DEFS.notes,
  diary_entry: SECTION_ICON_DEFS.diary,
  trip_photo: SECTION_ICON_DEFS.photos,
  location_track: SECTION_ICON_DEFS.map,
  trip_category: FORM_FIELD_ICONS.category,
};

function userLabel(id: unknown) {
  const user = users.value.find((candidate) => candidate.id === id);
  return user ? `${user.avatar} ${user.username}` : '?';
}

function truncate(text: string, max = 80) {
  const plain = text.replace(/\s+/g, ' ').trim();
  return plain.length > max ? `${plain.slice(0, max)}…` : plain;
}

function titleFor(entry: TrashEntry): string {
  const itemData = entry.data;

  switch (entry.type) {
    case 'schedule_item':
    case 'excursion':
    case 'spot':
    case 'travel_item':
    case 'budget_item':
    case 'todo':
      return (itemData.title as string) || '(ohne Titel)';
    case 'location_track':
      return (itemData.title as string) || 'Standort-Aufzeichnung';
    case 'packing_item':
    case 'shopping_item':
      return (itemData.label as string) || '(ohne Titel)';
    case 'trip_category':
      return (itemData.name as string) || '(ohne Name)';
    case 'trip_photo':
      return (
        (itemData.caption as string | null)?.trim() ||
        (itemData.original_name as string | null)?.trim() ||
        'Foto'
      );
    case 'budget_transfer':
      return `${(itemData.amount as number).toFixed(2)}\u00A0€ · ${userLabel(itemData.from_user_id)} → ${userLabel(itemData.to_user_id)}`;
    case 'note':

    case 'diary_entry': {
      const title = (itemData.title as string | null)?.trim();
      const plain = stripHtml(itemData.content as string | null | undefined);
      return title || (plain ? truncate(plain) : '(ohne Titel)');
    }

    default:
      return '(ohne Titel)';
  }
}

const dateFormatter = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' });

function formatDeletedAt(iso: string) {
  return dateFormatter.format(new Date(iso));
}

const TRASH_RETENTION_DAYS = 30;

function daysRemaining(iso: string): number {
  const deletedAt = new Date(iso).getTime();
  const expiresAt = deletedAt + TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000;
  const remainingMs = expiresAt - Date.now();
  return Math.max(0, Math.ceil(remainingMs / (24 * 60 * 60 * 1000)));
}

async function load() {
  if (tripId.value == null) {
    return;
  }

  try {
    const [entriesRes, usersRes] = await Promise.all([
      api.get<TrashEntry[]>(`/trash?trip_id=${tripId.value}`),
      api.get<User[]>(`/trips/${tripId.value}/members`),
    ]);
    entries.value = entriesRes;
    users.value = usersRes;
    failedThumbKeys.value = new Set();
  } catch {
    // Offline und (noch) kein Cache-Eintrag für mindestens einen der Endpunkte - Seite soll trotzdem
    // rendern (ggf. mit leeren/vorherigen Daten) statt durch das v-if="!loading" unten für immer
    // blank zu bleiben (siehe api/client.ts's Offline-Fallback-Konzept).
  } finally {
    loading.value = false;
  }
}

onMounted(load);
watch(tripId, () => {
  loading.value = true;
  load();
});

function keyOf(entry: TrashEntry) {
  return `${entry.type}-${entry.id}`;
}

function thumbnailUrlFor(entry: TrashEntry): string | null {
  if (entry.type !== 'trip_photo' || failedThumbKeys.value.has(keyOf(entry))) {
    return null;
  }

  const thumbFilename = (entry.data.thumb_filename as string | null | undefined)?.trim();
  const filename = (entry.data.filename as string | null | undefined)?.trim();
  const chosen = thumbFilename || filename;
  return chosen ? `/api/uploads/${encodeURIComponent(chosen)}` : null;
}

function onThumbError(entry: TrashEntry) {
  const next = new Set(failedThumbKeys.value);
  next.add(keyOf(entry));
  failedThumbKeys.value = next;
}

async function restore(entry: TrashEntry) {
  error.value = '';
  const key = keyOf(entry);
  restoringKey.value = key;

  try {
    await restoreTrashItem(entry.type, entry.id);
    entries.value = entries.value.filter((e) => keyOf(e) !== key);
  } catch {
    error.value = 'Wiederherstellen fehlgeschlagen. Bitte erneut versuchen.';
  } finally {
    restoringKey.value = null;
  }
}

async function permanentlyDelete(entry: TrashEntry) {
  if (
    !confirm(
      'Dieses Element wirklich endgültig löschen? Diese Aktion kann nicht rückgängig gemacht werden.'
    )
  ) {
    return;
  }

  error.value = '';
  const key = keyOf(entry);
  deletingKey.value = key;

  try {
    await api.delete(`/trash/${entry.type}/${entry.id}`);
    entries.value = entries.value.filter((e) => keyOf(e) !== key);
  } catch {
    error.value = 'Löschen fehlgeschlagen. Bitte erneut versuchen.';
  } finally {
    deletingKey.value = null;
  }
}

async function emptyTrash() {
  if (
    !confirm(
      'Möchtest du den gesamten Papierkorb für diesen Urlaub endgültig leeren? Diese Aktion kann nicht rückgängig gemacht werden.'
    )
  ) {
    return;
  }

  error.value = '';
  emptyingTrash.value = true;

  try {
    await api.delete(`/trash?trip_id=${tripId.value}`);
    entries.value = [];
  } catch {
    error.value = 'Papierkorb konnte nicht geleert werden.';
  } finally {
    emptyingTrash.value = false;
  }
}
</script>

<template>
  <div class="page" v-if="!loading">
    <div class="header-row">
      <h1><AppIcon :icon="ACTION_ICONS.delete" :size="24" group="navigation" /> Papierkorb</h1>
      <Button
        v-if="entries.length > 0"
        variant="danger"
        :disabled="emptyingTrash"
        @click="emptyTrash"
      >
        <AppIcon :icon="ACTION_ICONS.delete" :size="14" group="actions" /> Leeren
      </Button>
    </div>
    <p class="hint">
      Gelöschte Termine, Ausflüge, Spots und mehr<template v-if="currentTrip?.name">
        aus „{{ currentTrip.name }}“</template
      >
      bleiben hier für <strong class="nobr">30&nbsp;Tage</strong> erhalten, bevor sie automatisch
      endgültig gelöscht werden. In dieser Zeit lassen sie sich jederzeit wiederherstellen.
    </p>
    <p v-if="error" class="error">{{ error }}</p>

    <AnimatedList tag="ul" class="trash-list">
      <Card
        tag="li"
        class="trash-row animate-cascade"
        :class="{ 'is-loading': restoringKey === keyOf(entry) || deletingKey === keyOf(entry) }"
        v-for="(entry, index) in entries"
        :key="keyOf(entry)"
        :style="{ '--stagger-delay': `${index * 60}ms` }"
      >
        <img
          v-if="thumbnailUrlFor(entry)"
          :src="thumbnailUrlFor(entry)!"
          :alt="titleFor(entry)"
          class="trash-thumb"
          loading="lazy"
          decoding="async"
          @error="onThumbError(entry)"
        />
        <span v-else class="trash-icon"
          ><AppIcon
            :icon="TYPE_ICON[entry.type] ?? ACTION_ICONS.delete"
            :size="18"
            group="categories"
        /></span>
        <div class="trash-info">
          <span class="trash-title">{{ titleFor(entry) }}</span>
          <span class="trash-meta"
            >{{ entry.label }} · Gelöscht am {{ formatDeletedAt(entry.deletedAt) }} (Noch
            <span class="nobr"
              >{{ daysRemaining(entry.deletedAt) }}&nbsp;{{
                daysRemaining(entry.deletedAt) === 1 ? 'Tag' : 'Tage'
              }}</span
            >)</span
          >
        </div>
        <div class="trash-actions">
          <Button
            variant="ghost"
            size="md"
            :icon="ACTION_ICONS.delete"
            class="text-danger"
            :disabled="restoringKey === keyOf(entry) || deletingKey === keyOf(entry)"
            @click="permanentlyDelete(entry)"
            title="Endgültig löschen"
            aria-label="Endgültig löschen"
          />
          <Button
            variant="tonal"
            size="md"
            :icon="ACTION_ICONS.restore"
            class="restore-btn"
            :disabled="restoringKey === keyOf(entry) || deletingKey === keyOf(entry)"
            @click="restore(entry)"
            title="Wiederherstellen"
            aria-label="Wiederherstellen"
          >
            <span class="hide-on-mobile">Wiederherstellen</span>
          </Button>
        </div>
      </Card>
    </AnimatedList>
    <EmptyState v-if="!entries.length">
      <AppIcon :icon="ACTION_ICONS.delete" :size="32" group="actions" />
      <p>Der Papierkorb ist leer.</p>
    </EmptyState>
  </div>
  <ViewLoadingState v-else />
</template>

<style lang="scss" scoped>
.header-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-3);
}

.header-row h1 {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.trash-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin-top: var(--space-3);
  padding: 0;
  list-style: none;
}

.trash-row {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}

.trash-row.is-loading {
  opacity: 0.5;
  pointer-events: none;
}

.trash-actions {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  flex-shrink: 0;
}

.text-danger {
  color: var(--color-danger);
}

.trash-icon {
  flex-shrink: 0;
  font-size: var(--font-size-xl);
}

.trash-thumb {
  width: var(--control-height-md, 46px);
  height: var(--control-height-md, 46px);
  flex-shrink: 0;
  object-fit: cover;
  display: block;
  background: var(--color-hover);
  border: var(--border-width) solid var(--color-border-divider, var(--color-border));
  @include concentric-child($fallback: var(--control-radius-sm), $min: var(--radius-xs));
}

.trash-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-2xs);
}

.trash-title {
  font-weight: 600;
  color: var(--color-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.trash-meta {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  word-break: break-word;
}

.error {
  color: var(--color-danger);
}

@include container-app-main-down('tablet-sm') {
  .hide-on-mobile {
    display: none;
  }

  .restore-btn {
    padding: 0;
    gap: 0;
    width: var(--control-height-md, 46px);
    height: var(--control-height-md, 46px);
    min-width: var(--control-height-md, 46px);
    min-height: var(--control-height-md, 46px);
  }
}
</style>
