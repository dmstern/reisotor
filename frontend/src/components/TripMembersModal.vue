<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { api, ApiError } from '../api/client';
import type { Trip, TripMember } from '../api/types';
import { useAuthStore } from '../stores/auth';
import { useTripStore } from '../stores/trip';
import { useToast } from '../composables/useToast';
import {
  getTripRoleBadgeVariant,
  getTripRoleLabel,
  isTripGuest,
  sortTripMembers,
} from '../utils/tripRoles';
import { ACTION_ICONS } from '../utils/actionIcons';
import Modal from './Modal.vue';
import TripRolesModal from './TripRolesModal.vue';
import AnimatedList from './primitives/AnimatedList.vue';
import Badge from './primitives/Badge.vue';
import Button from './primitives/Button.vue';
import ButtonGroup from './primitives/ButtonGroup.vue';
import InfoPopover from './primitives/InfoPopover.vue';
import LoadingSpinner from './primitives/LoadingSpinner.vue';
import Alert from './primitives/Alert.vue';

const props = defineProps<{
  modelValue: boolean;
  trip?: Trip | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
}>();

const authStore = useAuthStore();
const tripStore = useTripStore();
const router = useRouter();
const { showToast } = useToast();

const members = ref<TripMember[]>([]);
const loading = ref(false);
const leaving = ref(false);
const error = ref('');
const showRolesModal = ref(false);

const sortedMembers = computed(() => sortTripMembers(members.value));
const canPreviewAsGuest = computed(() => Boolean(props.trip?.id) && !isTripGuest(props.trip));

async function startGuestPreview() {
  const tripId = props.trip?.id;

  if (!tripId || !canPreviewAsGuest.value) {
    return;
  }

  if (tripStore.currentTripId !== tripId) {
    tripStore.selectTrip(tripId);
  }

  tripStore.enterGuestPreview();
  close();
  await router.push(`/trip/${tripId}`);
}

const isOnlyAdminWithOthers = computed(() => {
  const selfId = authStore.user?.id;

  if (!selfId) {
    return false;
  }

  const selfMember = members.value.find((member) => member.id === selfId);

  if (!selfMember || selfMember.role !== 'admin') {
    return false;
  }

  const adminCount = members.value.filter((member) => member.role === 'admin').length;
  return adminCount <= 1 && members.value.length > 1;
});

async function loadMembers() {
  if (!props.trip?.id) {
    return;
  }

  loading.value = true;
  error.value = '';

  try {
    members.value = await api.get<TripMember[]>(`/trips/${props.trip.id}/members`);
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'Mitglieder konnten nicht geladen werden';
  } finally {
    loading.value = false;
  }
}

watch(
  () => [props.modelValue, props.trip?.id] as const,
  ([isOpen, tripId]) => {
    if (isOpen && tripId) {
      loadMembers();
    }
  },
  { immediate: true }
);

function close() {
  emit('update:modelValue', false);
}

async function leaveTrip() {
  const selfId = authStore.user?.id;
  const tripId = props.trip?.id;

  if (!selfId || !tripId || isOnlyAdminWithOthers.value) {
    return;
  }

  const tripName = props.trip?.name || 'diesen Urlaub';
  const confirmed = window.confirm(
    `Möchtest du „${tripName}“ wirklich verlassen? Du kannst danach nur über eine neue Einladung wieder beitreten.`
  );

  if (!confirmed) {
    return;
  }

  leaving.value = true;
  error.value = '';

  try {
    await api.delete(`/trips/${tripId}/members/${selfId}`);
    showToast({ message: `Du hast „${tripName}“ verlassen.`, type: 'success' });
    close();
    await tripStore.loadTrips();
    await router.push({ name: 'trips' });
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'Urlaub konnte nicht verlassen werden';
  } finally {
    leaving.value = false;
  }
}
</script>

<template>
  <Modal
    :model-value="modelValue"
    title="Mitglieder"
    size="md"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="trip-members-modal">
      <div class="members-header">
        <span class="members-count">
          {{ members.length }} {{ members.length === 1 ? 'Mitglied' : 'Mitglieder' }}
        </span>
        <div class="roles-help">
          <InfoPopover
            title="Rollen im Urlaub"
            aria-label="Infos zu Urlaubs-Rollen"
            size="xs"
            align="right"
            :menu-width="300"
          >
            <div class="roles-popover">
              <p>
                <strong>Trip-Admin:</strong> Verwaltet Urlaubsdaten, Kategorien, Mitglieder und
                Einladungs-Links.
              </p>
              <p>
                <strong>Mitreisende:r:</strong> Plant gemeinsam alle Inhalte, verwaltet aber keine
                Urlaubs-Einstellungen oder Mitglieder.
              </p>
              <p>
                <strong>Gast / Zuschauer:in:</strong> Sieht nur freigegebene Highlights (Tagebuch,
                Karte &amp; Touren) im lesenden Fotoalbum-Modus.
              </p>
            </div>
          </InfoPopover>
          <Button type="button" variant="ghost" size="xs" @click="showRolesModal = true">
            Rollen-Übersicht
          </Button>
        </div>
      </div>

      <Alert v-if="error" variant="danger" size="sm">{{ error }}</Alert>

      <div v-if="loading" class="loading-state">
        <LoadingSpinner size="sm" />
        <span>Mitglieder laden…</span>
      </div>

      <AnimatedList v-else tag="ul" class="member-rows">
        <li v-for="member in sortedMembers" :key="member.id" class="member-row">
          <div class="member-identity">
            <div class="member-avatar" aria-hidden="true">{{ member.avatar }}</div>
            <div class="member-name-wrap">
              <span class="member-name" :title="member.username">{{ member.username }}</span>
              <span v-if="member.id === authStore.user?.id" class="self-tag">Du</span>
            </div>
          </div>
          <Badge :variant="getTripRoleBadgeVariant(member.role)" size="sm">
            {{ getTripRoleLabel(member.role) }}
          </Badge>
        </li>
      </AnimatedList>

      <ButtonGroup no-margin align="stretch" class="actions-row members-actions-row">
        <Button
          v-if="authStore.user"
          type="button"
          variant="danger"
          secondary
          size="md"
          :icon="ACTION_ICONS.logout"
          :loading="leaving"
          :disabled="leaving || isOnlyAdminWithOthers"
          :title="
            isOnlyAdminWithOthers
              ? 'Mindestens ein Trip-Admin muss im Urlaub verbleiben.'
              : 'Diesen Urlaub verlassen'
          "
          @click="leaveTrip"
        >
          Urlaub verlassen
        </Button>
        <Button
          v-if="canPreviewAsGuest"
          type="button"
          variant="secondary"
          size="md"
          :icon="ACTION_ICONS.show"
          @click="startGuestPreview"
        >
          Als Gast ansehen
        </Button>
        <Button type="button" variant="secondary" size="md" @click="close">Schließen</Button>
      </ButtonGroup>
    </div>

    <TripRolesModal v-model="showRolesModal" :initial-role="trip?.my_role" />
  </Modal>
</template>

<style scoped lang="scss">
.trip-members-modal {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.members-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.members-count {
  font-size: var(--font-size-sm);
  font-weight: 600;
  color: var(--color-text-muted);
}

.roles-help {
  display: flex;
  align-items: center;
  gap: var(--space-1);
}

.roles-popover {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  font-size: var(--font-size-xs);
  line-height: var(--line-height-normal);
  color: var(--color-text);

  p {
    margin: 0;
  }
}

.loading-state {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-3) 0;
  font-size: var(--font-size-sm);
  color: var(--color-text-muted);
}

.member-rows {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
}

.member-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-1);
  @include divider-engraved-row;
}

.member-identity {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  flex: 1;
}

.member-avatar {
  width: 38px;
  height: 38px;
  border-radius: var(--radius-pill);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  font-size: var(--font-size-lg);
  line-height: var(--line-height-none);
  background-color: var(--color-surface);
  background-image: var(--gradient-surface-3d);
  border: var(--border-width) solid var(--color-border);
  box-shadow: var(--shadow-card-interactive);
}

.member-name-wrap {
  display: flex;
  align-items: center;
  gap: var(--space-1-5);
  min-width: 0;
}

.member-name {
  font-size: var(--font-size-sm);
  font-weight: 600;
  color: var(--color-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.self-tag {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  font-weight: 500;
  flex-shrink: 0;
}

/* Bei 3 Aktionen (Urlaub verlassen + Als Gast ansehen + Schließen) bricht flex-basis: auto
   sauber in gleichmäßig gefüllte Zeilen um statt die Texte im 480px-Modal zu quetschen. */
.members-actions-row:has(> :nth-child(3)) :deep(.btn) {
  flex: 1 1 auto;
  white-space: nowrap;
}
</style>
