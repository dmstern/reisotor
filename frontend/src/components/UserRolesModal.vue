<script setup lang="ts">
import Modal from './Modal.vue';
import Button from './primitives/Button.vue';
import ComparisonTable, {
  type ComparisonColumn,
  type ComparisonRow,
} from './primitives/ComparisonTable.vue';
import type { UserRole } from '../composables/useUserManagement';

defineProps<{
  modelValue: boolean;
  initialRole?: UserRole | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
}>();

const columns: ComparisonColumn[] = [
  {
    key: 'restricted',
    label: 'Basis-Konto',
    description: 'Standard bei Selbstregistrierung',
    badgeVariant: 'warning',
  },
  {
    key: 'plus',
    label: 'Plus',
    description: 'Vollzugriff auf alle Reise-Features',
    badgeVariant: 'success',
  },
  {
    key: 'admin',
    label: 'Admin',
    description: 'Instanz- & Nutzerverwaltung',
    badgeVariant: 'accent-secondary',
  },
];

const rows: ComparisonRow[] = [
  {
    title: 'Eigene Urlaube anlegen',
    description: 'Erstellen und Verwalten von eigenen Urlaubsreisen',
    values: {
      restricted: { allowed: true, text: 'Max. 1 eigener Urlaub' },
      plus: { allowed: true, text: 'Unbegrenzt' },
      admin: { allowed: true, text: 'Unbegrenzt' },
    },
  },
  {
    title: 'Mitglieder pro Urlaub',
    description:
      'Max. 3 Personen in reinen Basis-Gruppen. Sobald ein Mitglied Vollzugriff hat, unbegrenzt (Sponsor-Prinzip)',
    values: {
      restricted: { allowed: true, text: 'Max. 3 (ungesponsert)' },
      plus: { allowed: true, text: 'Unbegrenzt (Sponsor)' },
      admin: { allowed: true, text: 'Unbegrenzt (Sponsor)' },
    },
  },
  {
    title: 'Datei- & Foto-Uploads',
    description: 'Anhänge wie Tickets, PDFs, Buchungen & Tagebuch-Fotos',
    values: {
      restricted: { allowed: false, text: 'Deaktiviert' },
      plus: { allowed: true, text: 'Vollzugriff' },
      admin: { allowed: true, text: 'Vollzugriff' },
    },
  },
  {
    title: 'Urlaubsplanung & Beitreten',
    description: 'Einladungen annehmen, Spots, Touren, Termine, Notizen, Packliste & Ausgaben',
    values: {
      restricted: { allowed: true, text: 'Unbegrenzt' },
      plus: { allowed: true, text: 'Unbegrenzt' },
      admin: { allowed: true, text: 'Unbegrenzt' },
    },
  },
  {
    title: 'Benutzerverwaltung',
    description: 'Nutzerkonten anlegen, Passwörter zurücksetzen, Rollen vergeben & Konten löschen',
    values: {
      restricted: { allowed: false, text: 'Kein Zugriff' },
      plus: { allowed: false, text: 'Kein Zugriff' },
      admin: { allowed: true, text: 'Vollzugriff' },
    },
  },
  {
    title: 'Instanz- & Serververwaltung',
    description: 'Instanzeinstellungen, Registrierungsmodus, Datensicherung & Backups',
    values: {
      restricted: { allowed: false, text: 'Kein Zugriff' },
      plus: { allowed: false, text: 'Kein Zugriff' },
      admin: { allowed: true, text: 'Vollzugriff' },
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
    title="Rollen & Berechtigungen"
    size="lg"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="roles-modal-body">
      <p class="roles-intro">
        Übersicht über alle Benutzerrollen und Berechtigungen in Reisotor. Administrator:innen
        können die Rolle jedes Nutzers in der Benutzerverwaltung über das Dropdown-Menü anpassen.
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
