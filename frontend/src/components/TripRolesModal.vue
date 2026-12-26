<script setup lang="ts">
import Modal from './Modal.vue';
import Button from './primitives/Button.vue';
import Badge from './primitives/Badge.vue';
import AppIcon from './AppIcon.vue';
import { ACTION_ICONS } from '../utils/actionIcons';
import type { TripRole } from '../api/types';

defineProps<{
  modelValue: boolean;
  initialRole?: TripRole | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
}>();

interface TripRolePermissionRow {
  title: string;
  description: string;
  admin: { allowed: boolean; text: string };
  member: { allowed: boolean; text: string };
  guest: { allowed: boolean; text: string };
}

const permissions: TripRolePermissionRow[] = [
  {
    title: 'Freigegebene Highlights (Tagebuch, Karte & Touren)',
    description: 'Für Gäste freigegebene Einträge, Spots, Touren, Tracks & Fotos ansehen',
    admin: { allowed: true, text: 'Lesen & Bearbeiten' },
    member: { allowed: true, text: 'Lesen & Bearbeiten' },
    guest: { allowed: true, text: 'Nur lesen + Likes/Kommentare' },
  },
  {
    title: 'Interne Planung & Listen',
    description:
      'Kalender, Pack-/Einkaufs-/ToDo-Listen, Notizen, Budget, Papierkorb & Live-Standort',
    admin: { allowed: true, text: 'Lesen & Bearbeiten' },
    member: { allowed: true, text: 'Lesen & Bearbeiten' },
    guest: { allowed: false, text: 'Nicht sichtbar' },
  },
  {
    title: 'Urlaubs-Stammdaten & Einstellungen',
    description: 'Titel, Zeitraum, Zielort, Banner, Wettermodell & Urlaubs-Optionen bearbeiten',
    admin: { allowed: true, text: 'Vollzugriff' },
    member: { allowed: false, text: 'Kein Zugriff' },
    guest: { allowed: false, text: 'Kein Zugriff' },
  },
  {
    title: 'Kategorien verwalten',
    description: 'Eigene Spot- & Ausgaben-Kategorien anlegen, umbenennen oder entfernen',
    admin: { allowed: true, text: 'Vollzugriff' },
    member: { allowed: false, text: 'Kein Zugriff' },
    guest: { allowed: false, text: 'Kein Zugriff' },
  },
  {
    title: 'Mitglieder & Einladungs-Links',
    description: 'Personen einladen, Rollen vergeben, entfernen sowie Einladungs-Links steuern',
    admin: { allowed: true, text: 'Vollzugriff' },
    member: { allowed: false, text: 'Nur ansehen' },
    guest: { allowed: false, text: 'Nicht sichtbar' },
  },
  {
    title: 'Urlaub löschen',
    description: 'Den gesamten Urlaub dauerhaft entfernen',
    admin: { allowed: true, text: 'Erlaubt' },
    member: { allowed: false, text: 'Nicht erlaubt' },
    guest: { allowed: false, text: 'Nicht erlaubt' },
  },
  {
    title: 'Urlaub selbst verlassen',
    description: 'Eigene Mitgliedschaft im Urlaub beenden',
    admin: { allowed: true, text: 'Sofern mind. 1 weiterer Admin bleibt' },
    member: { allowed: true, text: 'Jederzeit möglich' },
    guest: { allowed: true, text: 'Jederzeit möglich' },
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

      <!-- Desktop & Tablet: Vergleichstabelle -->
      <div class="roles-table-wrapper">
        <table class="roles-table">
          <thead>
            <tr>
              <th class="feature-col">Berechtigung / Funktion</th>
              <th :class="['role-col', { 'is-highlighted': initialRole === 'admin' }]">
                <div class="role-header">
                  <Badge variant="accent-secondary">Trip-Admin</Badge>
                  <span class="role-desc">Verwaltung &amp; Planung</span>
                </div>
              </th>
              <th :class="['role-col', { 'is-highlighted': initialRole === 'member' }]">
                <div class="role-header">
                  <Badge variant="primary">Mitreisende:r</Badge>
                  <span class="role-desc">Standard beim Einladen</span>
                </div>
              </th>
              <th :class="['role-col', { 'is-highlighted': initialRole === 'guest' }]">
                <div class="role-header">
                  <Badge variant="default">Gast</Badge>
                  <span class="role-desc">Fotoalbum / Lesemodus</span>
                </div>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in permissions" :key="item.title">
              <td class="feature-col">
                <strong class="feature-title">{{ item.title }}</strong>
                <span class="feature-desc">{{ item.description }}</span>
              </td>
              <td :class="['role-col', { 'is-highlighted': initialRole === 'admin' }]">
                <div class="cell-content">
                  <span class="icon-wrap" :class="item.admin.allowed ? 'allowed' : 'denied'">
                    <AppIcon
                      :icon="item.admin.allowed ? ACTION_ICONS.done : ACTION_ICONS.private"
                      :size="14"
                      group="actions"
                    />
                  </span>
                  <span>{{ item.admin.text }}</span>
                </div>
              </td>
              <td :class="['role-col', { 'is-highlighted': initialRole === 'member' }]">
                <div class="cell-content">
                  <span class="icon-wrap" :class="item.member.allowed ? 'allowed' : 'denied'">
                    <AppIcon
                      :icon="item.member.allowed ? ACTION_ICONS.done : ACTION_ICONS.private"
                      :size="14"
                      group="actions"
                    />
                  </span>
                  <span>{{ item.member.text }}</span>
                </div>
              </td>
              <td :class="['role-col', { 'is-highlighted': initialRole === 'guest' }]">
                <div class="cell-content">
                  <span class="icon-wrap" :class="item.guest.allowed ? 'allowed' : 'denied'">
                    <AppIcon
                      :icon="item.guest.allowed ? ACTION_ICONS.done : ACTION_ICONS.private"
                      :size="14"
                      group="actions"
                    />
                  </span>
                  <span>{{ item.guest.text }}</span>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Mobile: Responsive Karten-Ansicht -->
      <div class="roles-cards-wrapper">
        <div class="role-card" :class="{ 'is-highlighted': initialRole === 'admin' }">
          <div class="role-card-header">
            <Badge variant="accent-secondary">Trip-Admin</Badge>
            <span class="role-desc">Verwaltung &amp; Planung</span>
          </div>
          <ul class="role-card-list">
            <li v-for="item in permissions" :key="item.title" class="role-card-item">
              <span class="icon-wrap" :class="item.admin.allowed ? 'allowed' : 'denied'">
                <AppIcon
                  :icon="item.admin.allowed ? ACTION_ICONS.done : ACTION_ICONS.private"
                  :size="14"
                  group="actions"
                />
              </span>
              <div class="role-card-item-text">
                <strong>{{ item.title }}:</strong> {{ item.admin.text }}
              </div>
            </li>
          </ul>
        </div>

        <div class="role-card" :class="{ 'is-highlighted': initialRole === 'member' }">
          <div class="role-card-header">
            <Badge variant="primary">Mitreisende:r</Badge>
            <span class="role-desc">Standard beim Einladen</span>
          </div>
          <ul class="role-card-list">
            <li v-for="item in permissions" :key="item.title" class="role-card-item">
              <span class="icon-wrap" :class="item.member.allowed ? 'allowed' : 'denied'">
                <AppIcon
                  :icon="item.member.allowed ? ACTION_ICONS.done : ACTION_ICONS.private"
                  :size="14"
                  group="actions"
                />
              </span>
              <div class="role-card-item-text">
                <strong>{{ item.title }}:</strong> {{ item.member.text }}
              </div>
            </li>
          </ul>
        </div>

        <div class="role-card" :class="{ 'is-highlighted': initialRole === 'guest' }">
          <div class="role-card-header">
            <Badge variant="default">Gast</Badge>
            <span class="role-desc">Fotoalbum / Lesemodus</span>
          </div>
          <ul class="role-card-list">
            <li v-for="item in permissions" :key="item.title" class="role-card-item">
              <span class="icon-wrap" :class="item.guest.allowed ? 'allowed' : 'denied'">
                <AppIcon
                  :icon="item.guest.allowed ? ACTION_ICONS.done : ACTION_ICONS.private"
                  :size="14"
                  group="actions"
                />
              </span>
              <div class="role-card-item-text">
                <strong>{{ item.title }}:</strong> {{ item.guest.text }}
              </div>
            </li>
          </ul>
        </div>
      </div>

      <div class="modal-actions actions-row">
        <Button variant="secondary" @click="close">Schließen</Button>
      </div>
    </div>
  </Modal>
</template>

<style scoped lang="scss">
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

.roles-table-wrapper {
  overflow-x: auto;
  border: var(--border-width) solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface);
}

.roles-table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--font-size-sm);

  th,
  td {
    padding: var(--space-3);
    text-align: left;
    border-bottom: var(--border-width) solid var(--color-border);
    vertical-align: top;
  }

  tbody tr:last-child td {
    border-bottom: none;
  }

  th {
    background: var(--color-surface-muted);
  }
}

.feature-col {
  width: 34%;
}

.role-col {
  width: 22%;

  &.is-highlighted {
    background: color-mix(in srgb, var(--color-primary) 7%, transparent);
  }
}

.role-header {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-1);
}

.role-desc {
  font-size: var(--font-size-xs);
  font-weight: 400;
  color: var(--color-text-muted);
}

.feature-title {
  display: block;
  color: var(--color-text);
  margin-bottom: 2px;
}

.feature-desc {
  display: block;
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  line-height: var(--line-height-snug);
}

.cell-content {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  color: var(--color-text);
  line-height: var(--line-height-snug);
}

.icon-wrap {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: var(--radius-pill);
  flex-shrink: 0;
  margin-top: 1px;

  &.allowed {
    color: var(--color-success);
    background: color-mix(in srgb, var(--color-success) 14%, transparent);
  }

  &.denied {
    color: var(--color-text-muted);
    background: var(--color-surface-muted);
  }
}

.roles-cards-wrapper {
  display: none;
  flex-direction: column;
  gap: var(--space-3);
}

.role-card {
  border: var(--border-width) solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface);
  padding: var(--space-3);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);

  &.is-highlighted {
    border-color: var(--color-primary);
    background: color-mix(in srgb, var(--color-primary) 5%, var(--color-surface));
  }
}

.role-card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.role-card-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.role-card-item {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  font-size: var(--font-size-sm);
  color: var(--color-text);
}

.role-card-item-text {
  line-height: var(--line-height-snug);
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
}

@include media-down('tablet') {
  .roles-table-wrapper {
    display: none;
  }

  .roles-cards-wrapper {
    display: flex;
  }
}
</style>
