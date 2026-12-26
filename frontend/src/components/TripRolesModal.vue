<script setup lang="ts">
import Modal from './Modal.vue';
import Button from './primitives/Button.vue';
import ComparisonTable, {
  type ComparisonColumn,
  type ComparisonRow,
} from './primitives/ComparisonTable.vue';
import type { TripRole } from '../api/types';

defineProps<{
  modelValue: boolean;
  initialRole?: TripRole | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
}>();

const columns: ComparisonColumn[] = [
  {
    key: 'admin',
    label: 'Trip-Admin',
    description: 'Verwaltung & Planung',
    badgeVariant: 'accent-secondary',
  },
  {
    key: 'member',
    label: 'Mitreisende:r',
    description: 'Standard beim Einladen',
    badgeVariant: 'primary',
  },
  {
    key: 'guest',
    label: 'Gast',
    description: 'Fotoalbum / Lesemodus',
    badgeVariant: 'default',
  },
];

const rows: ComparisonRow[] = [
  {
    title: 'Freigegebene Highlights (Tagebuch, Karte & Touren)',
    description: 'Für Gäste freigegebene Einträge, Spots, Touren, Tracks & Fotos ansehen',
    values: {
      admin: { allowed: true, text: 'Lesen & Bearbeiten' },
      member: { allowed: true, text: 'Lesen & Bearbeiten' },
      guest: { allowed: true, text: 'Nur lesen + Likes/Kommentare' },
    },
  },
  {
    title: 'Interne Planung & Listen',
    description:
      'Kalender, Pack-/Einkaufs-/ToDo-Listen, Notizen, Budget, Papierkorb & Live-Standort',
    values: {
      admin: { allowed: true, text: 'Lesen & Bearbeiten' },
      member: { allowed: true, text: 'Lesen & Bearbeiten' },
      guest: { allowed: false, text: 'Nicht sichtbar' },
    },
  },
  {
    title: 'Urlaubs-Stammdaten & Einstellungen',
    description: 'Titel, Zeitraum, Zielort, Banner, Wettermodell & Urlaubs-Optionen bearbeiten',
    values: {
      admin: { allowed: true, text: 'Vollzugriff' },
      member: { allowed: false, text: 'Kein Zugriff' },
      guest: { allowed: false, text: 'Kein Zugriff' },
    },
  },
  {
    title: 'Kategorien verwalten',
    description: 'Eigene Spot- & Ausgaben-Kategorien anlegen, umbenennen oder entfernen',
    values: {
      admin: { allowed: true, text: 'Vollzugriff' },
      member: { allowed: false, text: 'Kein Zugriff' },
      guest: { allowed: false, text: 'Kein Zugriff' },
    },
  },
  {
    title: 'Mitglieder & Einladungs-Links',
    description: 'Personen einladen, Rollen vergeben, entfernen sowie Einladungs-Links steuern',
    values: {
      admin: { allowed: true, text: 'Vollzugriff' },
      member: { allowed: false, text: 'Nur ansehen' },
      guest: { allowed: false, text: 'Nicht sichtbar' },
    },
  },
  {
    title: 'Urlaub löschen',
    description: 'Den gesamten Urlaub dauerhaft entfernen',
    values: {
      admin: { allowed: true, text: 'Erlaubt' },
      member: { allowed: false, text: 'Nicht erlaubt' },
      guest: { allowed: false, text: 'Nicht erlaubt' },
    },
  },
  {
    title: 'Urlaub selbst verlassen',
    description: 'Eigene Mitgliedschaft im Urlaub beenden',
    values: {
      admin: { allowed: true, text: 'Sofern mind. 1 weiterer Admin bleibt' },
      member: { allowed: true, text: 'Jederzeit möglich' },
      guest: { allowed: true, text: 'Jederzeit möglich' },
    },
  },
];

function close() {
  emit('update:modelValue', false);
}
</script>

<template>
  <Modal
    :model-value="modelValue"
    title="Urlaubs-Rollen & Berechtigungen"
    size="lg"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="roles-modal-body">
      <p class="roles-intro">
        Innerhalb jedes Urlaubs bestimmen Rollen, wer planen darf und wer Urlaubsdaten sowie
        Mitglieder verwaltet. Nur Trip-Admins können neue Personen einladen, Rollen ändern oder
        Einladungs-Links steuern.
      </p>

      <ComparisonTable :columns="columns" :rows="rows" :highlighted-key="initialRole" />

      <div class="modal-actions actions-row">
        <Button variant="secondary" @click="close">Schließen</Button>
      </div>
    </div>
  </Modal>
</template>

<style scoped>
.roles-modal-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.roles-intro {
  margin: 0;
  font-size: var(--font-size-sm);
  color: var(--color-text-muted);
  line-height: var(--line-height-normal);
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: var(--space-2);
}
</style>
