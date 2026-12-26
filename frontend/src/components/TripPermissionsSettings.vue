<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted } from 'vue';
import { useRouter } from 'vue-router';
import { api, ApiError } from '../api/client';
import type {
  InviteLinkRole,
  Trip,
  TripInviteLink,
  TripMember,
  TripRole,
  User,
} from '../api/types';
import { useAuthStore } from '../stores/auth';
import { useTripStore } from '../stores/trip';
import { useToast } from '../composables/useToast';
import {
  buildInviteUrl,
  getTripRoleBadgeVariant,
  getTripRoleLabel,
  isTripAdmin,
  sortTripMembers,
} from '../utils/tripRoles';
import FormField from './FormField.vue';
import TripRolesModal from './TripRolesModal.vue';
import Alert from './primitives/Alert.vue';
import AnimatedList from './primitives/AnimatedList.vue';
import Badge from './primitives/Badge.vue';
import Button from './primitives/Button.vue';
import Card from './primitives/Card.vue';
import CopyButton from './primitives/CopyButton.vue';
import IconButton from './primitives/IconButton.vue';
import InfoPopover from './primitives/InfoPopover.vue';
import Input from './primitives/Input.vue';
import LoadingSpinner from './primitives/LoadingSpinner.vue';
import Select from './primitives/Select.vue';
import ToggleSwitch from './primitives/ToggleSwitch.vue';
import AppIcon from './AppIcon.vue';
import PremiumBadge from './PremiumBadge.vue';
import { useAccountTierModal } from '../composables/useAccountTierModal';
import { ACTION_ICONS } from '../utils/actionIcons';
import { FORM_FIELD_ICONS } from '../utils/formFieldIcons';

// Deckel aus Issue #96 (registrationConfig.ts's RESTRICTED_MAX_MEMBERS)
const RESTRICTED_MAX_MEMBERS = 3;
const USER_SEARCH_DEBOUNCE_MS = 300;
const MIN_SEARCH_CHARS = 2;

interface InviteSlotConfig {
  role: InviteLinkRole;
  title: string;
  description: string;
}

const ACTIVE_INVITE_SLOTS: InviteSlotConfig[] = [
  {
    role: 'member',
    title: 'Einladungs-Link für Mitreisende',
    description:
      'Jede Person mit diesem Link kann dem Urlaub nach Anmeldung als Mitreisende:r beitreten.',
  },
  {
    role: 'guest',
    title: 'Einladungs-Link für Gäste (Fotoalbum)',
    description:
      'Jede Person mit diesem Link kann dem Urlaub nach Anmeldung im lesenden Fotoalbum-Modus als Gast beitreten.',
  },
];

const DIRECT_INVITE_ROLE_OPTIONS: Array<{ value: TripRole; label: string }> = [
  { value: 'member', label: 'Mitreisende:r' },
  { value: 'guest', label: 'Gast / Zuschauer:in' },
  { value: 'admin', label: 'Trip-Admin' },
];

const props = defineProps<{
  tripId: number;
  trip?: Trip | null;
}>();

const emit = defineEmits<{
  (e: 'preview-as-guest'): void;
}>();

const tripStore = useTripStore();
const authStore = useAuthStore();
const router = useRouter();
const { showToast } = useToast();
const { openAccountTierModal } = useAccountTierModal();

const trip = computed(
  () => tripStore.trips.find((candidate) => candidate.id === props.tripId) ?? props.trip
);

const members = ref<TripMember[]>([]);
const inviteLinks = ref<Record<InviteLinkRole, TripInviteLink>>({
  member: { role: 'member', enabled: false, token: null, created_at: null, updated_at: null },
  guest: { role: 'guest', enabled: false, token: null, created_at: null, updated_at: null },
});

const query = ref('');
const inviteRole = ref<TripRole>('member');
const results = ref<User[]>([]);
const loading = ref(false);
const searching = ref(false);
const hasSearched = ref(false);
const initialLoading = ref(false);
const inviteLinksLoading = ref(false);
const inviteLinkBusyRole = ref<InviteLinkRole | null>(null);
const roleUpdatingUserId = ref<number | null>(null);
const leaving = ref(false);
const error = ref('');
const showRolesModal = ref(false);
let searchTimeout: ReturnType<typeof setTimeout> | undefined;

const canManage = computed(() => {
  const selfId = authStore.user?.id;
  const selfMember = members.value.find((member) => member.id === selfId);

  if (selfMember) {
    return selfMember.role === 'admin';
  }

  return isTripAdmin(trip.value);
});

const sortedMembers = computed(() => sortTripMembers(members.value));

const adminCount = computed(() => members.value.filter((member) => member.role === 'admin').length);

const memberCapReached = computed(
  () =>
    !!authStore.user?.restricted &&
    !!trip.value?.owner_restricted &&
    members.value.length >= RESTRICTED_MAX_MEMBERS
);

function isLastAdminWithOthers(member: TripMember): boolean {
  return member.role === 'admin' && adminCount.value <= 1 && members.value.length > 1;
}

function getRoleSelectOptions(): Array<{ value: TripRole; label: string }> {
  return [
    { value: 'admin', label: 'Trip-Admin' },
    { value: 'member', label: 'Mitreisende:r' },
    { value: 'guest', label: 'Gast / Zuschauer:in' },
  ];
}

const canPreviewAsGuest = computed(() => Boolean(props.tripId) && trip.value?.my_role !== 'guest');

async function startGuestPreview() {
  if (!props.tripId || !canPreviewAsGuest.value) {
    return;
  }

  if (tripStore.currentTripId !== props.tripId) {
    tripStore.selectTrip(props.tripId);
  }

  tripStore.enterGuestPreview();
  emit('preview-as-guest');
  await router.push(`/trip/${props.tripId}`);
}

function getInviteSlotUrl(role: InviteLinkRole): string {
  const token = inviteLinks.value[role]?.token;
  return token ? buildInviteUrl(token) : '';
}

async function loadMembers() {
  if (!props.tripId) {
    return;
  }

  initialLoading.value = true;
  error.value = '';

  try {
    members.value = await api.get<TripMember[]>(`/trips/${props.tripId}/members`);
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'Mitglieder konnten nicht geladen werden';
  } finally {
    initialLoading.value = false;
  }
}

async function loadInviteLinks() {
  if (!props.tripId || !canManage.value) {
    return;
  }

  inviteLinksLoading.value = true;

  try {
    const links = await api.get<TripInviteLink[]>(`/trips/${props.tripId}/invite-links`);
    const nextMap: Record<InviteLinkRole, TripInviteLink> = {
      member: { role: 'member', enabled: false, token: null, created_at: null, updated_at: null },
      guest: { role: 'guest', enabled: false, token: null, created_at: null, updated_at: null },
    };

    for (const link of links) {
      nextMap[link.role] = link;
    }

    inviteLinks.value = nextMap;
  } catch {
    // Nicht-Admins oder Netzwerkfehler: Abschnitt bleibt im Default-Zustand
  } finally {
    inviteLinksLoading.value = false;
  }
}

async function loadAll() {
  await loadMembers();

  if (canManage.value) {
    await loadInviteLinks();
  }
}

onMounted(() => {
  loadAll();
});

watch(
  () => props.tripId,
  () => {
    query.value = '';
    results.value = [];
    error.value = '';
    searching.value = false;
    hasSearched.value = false;
    loadAll();
  }
);

onUnmounted(() => {
  clearTimeout(searchTimeout);
});

watch(query, (searchVal) => {
  clearTimeout(searchTimeout);
  const trimmed = searchVal.trim();

  if (trimmed.length < MIN_SEARCH_CHARS) {
    results.value = [];
    searching.value = false;
    hasSearched.value = false;
    return;
  }

  searching.value = true;
  hasSearched.value = false;
  searchTimeout = setTimeout(async () => {
    if (!props.tripId) {
      searching.value = false;
      return;
    }

    try {
      results.value = await api.get<User[]>(
        `/users/search?q=${encodeURIComponent(trimmed)}&trip_id=${props.tripId}`
      );
      hasSearched.value = true;
    } catch {
      results.value = [];
    } finally {
      searching.value = false;
    }
  }, USER_SEARCH_DEBOUNCE_MS);
});

async function invite(user: User) {
  if (!props.tripId || !canManage.value) {
    return;
  }

  if (memberCapReached.value) {
    openAccountTierModal('members');
    return;
  }

  error.value = '';
  loading.value = true;

  try {
    await api.post(`/trips/${props.tripId}/members`, {
      user_id: user.id,
      role: inviteRole.value,
    });
    members.value = [
      ...members.value,
      {
        id: user.id,
        username: user.username,
        avatar: user.avatar,
        role: inviteRole.value,
      },
    ];
    results.value = results.value.filter((candidate) => candidate.id !== user.id);
    query.value = '';
    showToast({
      message: `${user.username} als ${getTripRoleLabel(inviteRole.value)} eingeladen.`,
      type: 'success',
    });
    await tripStore.loadTrips();
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'Einladen fehlgeschlagen';
  } finally {
    loading.value = false;
  }
}

async function updateMemberRole(member: TripMember, nextRoleValue: string) {
  if (!props.tripId || !canManage.value) {
    return;
  }

  const nextRole = nextRoleValue as TripRole;

  if (nextRole === member.role) {
    return;
  }

  error.value = '';
  roleUpdatingUserId.value = member.id;

  try {
    await api.patch(`/trips/${props.tripId}/members/${member.id}`, { role: nextRole });
    members.value = members.value.map((candidate) =>
      candidate.id === member.id ? { ...candidate, role: nextRole } : candidate
    );
    showToast({
      message: `Rolle von ${member.username} auf ${getTripRoleLabel(nextRole)} geändert.`,
      type: 'success',
    });
    await tripStore.loadTrips();
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'Rolle konnte nicht geändert werden';
  } finally {
    roleUpdatingUserId.value = null;
  }
}

async function removeMember(member: TripMember) {
  if (!props.tripId || !canManage.value) {
    return;
  }

  if (member.id === authStore.user?.id) {
    return;
  }

  const confirmed = window.confirm(`„${member.username}“ wirklich aus diesem Urlaub entfernen?`);

  if (!confirmed) {
    return;
  }

  error.value = '';

  try {
    await api.delete(`/trips/${props.tripId}/members/${member.id}`);
    members.value = members.value.filter((candidate) => candidate.id !== member.id);
    showToast({ message: `${member.username} wurde entfernt.`, type: 'success' });
    await tripStore.loadTrips();
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'Entfernen fehlgeschlagen';
  }
}

async function leaveTrip(member: TripMember) {
  if (!props.tripId || isLastAdminWithOthers(member)) {
    return;
  }

  const tripName = trip.value?.name || 'diesen Urlaub';
  const confirmed = window.confirm(
    `Möchtest du „${tripName}“ wirklich verlassen? Du kannst danach nur über eine neue Einladung wieder beitreten.`
  );

  if (!confirmed) {
    return;
  }

  leaving.value = true;
  error.value = '';

  try {
    await api.delete(`/trips/${props.tripId}/members/${member.id}`);
    showToast({ message: `Du hast „${tripName}“ verlassen.`, type: 'success' });
    await tripStore.loadTrips();
    await router.push({ name: 'trips' });
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'Urlaub konnte nicht verlassen werden';
  } finally {
    leaving.value = false;
  }
}

async function toggleInviteLink(role: InviteLinkRole, enabled: boolean) {
  if (!props.tripId || !canManage.value) {
    return;
  }

  inviteLinkBusyRole.value = role;
  error.value = '';

  try {
    const updated = await api.patch<TripInviteLink>(`/trips/${props.tripId}/invite-links/${role}`, {
      enabled,
    });
    inviteLinks.value = { ...inviteLinks.value, [role]: updated };
    showToast({
      message: enabled ? 'Einladungs-Link aktiviert.' : 'Einladungs-Link deaktiviert.',
      type: 'success',
    });
  } catch (err) {
    error.value =
      err instanceof ApiError ? err.message : 'Einladungs-Link konnte nicht aktualisiert werden';
  } finally {
    inviteLinkBusyRole.value = null;
  }
}

async function regenerateInviteLink(role: InviteLinkRole) {
  if (!props.tripId || !canManage.value) {
    return;
  }

  const confirmed = window.confirm(
    'Wirklich einen neuen Einladungs-Link erzeugen? Der bisherige Link wird sofort ungültig.'
  );

  if (!confirmed) {
    return;
  }

  inviteLinkBusyRole.value = role;
  error.value = '';

  try {
    const updated = await api.post<TripInviteLink>(
      `/trips/${props.tripId}/invite-links/${role}/regenerate`
    );
    inviteLinks.value = { ...inviteLinks.value, [role]: updated };
    showToast({
      message: 'Neuer Einladungs-Link erstellt. Der alte Link ist ungültig.',
      type: 'success',
    });
  } catch (err) {
    error.value =
      err instanceof ApiError ? err.message : 'Einladungs-Link konnte nicht neu erzeugt werden';
  } finally {
    inviteLinkBusyRole.value = null;
  }
}
</script>

<template>
  <div class="trip-permissions-settings">
    <Alert v-if="error" variant="danger" size="sm">{{ error }}</Alert>

    <!-- 1. Mitgliederliste -->
    <div class="section-header">
      <div class="section-title">Mitglieder ({{ members.length }})</div>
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
              <strong>Trip-Admin:</strong> Verwaltet Urlaubsdaten, Einstellungen, Kategorien,
              Mitglieder und Einladungs-Links.
            </p>
            <p>
              <strong>Mitreisende:r:</strong> Plant gemeinsam alle Inhalte, verwaltet aber keine
              Urlaubs-Einstellungen oder Mitglieder.
            </p>
            <p>
              <strong>Gast / Zuschauer:in:</strong> Sieht nur freigegebene Highlights (Tagebuch,
              Karte &amp; Touren) im lesenden Fotoalbum-Modus und darf liken &amp; kommentieren.
            </p>
          </div>
        </InfoPopover>
        <Button type="button" variant="ghost" size="xs" @click="showRolesModal = true">
          Rollen-Übersicht
        </Button>
      </div>
    </div>

    <div v-if="canPreviewAsGuest" class="guest-preview-bar">
      <div class="guest-preview-copy">
        <strong class="guest-preview-title">Gast-Vorschau</strong>
        <p class="hint">
          Prüfe den Urlaub 1:1 aus Sicht von Gästen, um freigegebene Inhalte und Fotos zu testen.
        </p>
      </div>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        :icon="ACTION_ICONS.show"
        @click="startGuestPreview"
      >
        Als Gast ansehen
      </Button>
    </div>

    <div v-if="initialLoading" class="loading-state">
      <LoadingSpinner size="sm" />
      <span>Mitglieder laden…</span>
    </div>

    <AnimatedList v-else tag="ul" class="member-rows">
      <li v-for="member in sortedMembers" :key="member.id" class="member-row">
        <div class="member-identity">
          <div class="member-avatar-circle" aria-hidden="true">
            <span>{{ member.avatar }}</span>
          </div>
          <div class="member-name-wrap">
            <span class="member-name" :title="member.username">{{ member.username }}</span>
            <span v-if="member.id === authStore.user?.id" class="self-tag">Du</span>
          </div>
        </div>

        <div class="member-controls">
          <Select
            v-if="canManage"
            :model-value="member.role"
            :options="getRoleSelectOptions()"
            size="sm"
            class="member-role-select"
            :aria-label="`Rolle für ${member.username}`"
            :disabled="roleUpdatingUserId === member.id || isLastAdminWithOthers(member)"
            :title="
              isLastAdminWithOthers(member)
                ? 'Mindestens ein Trip-Admin muss im Urlaub verbleiben.'
                : undefined
            "
            @update:model-value="updateMemberRole(member, $event)"
          />
          <Badge v-else :variant="getTripRoleBadgeVariant(member.role)" size="sm">
            {{ getTripRoleLabel(member.role) }}
          </Badge>

          <Button
            v-if="member.id === authStore.user?.id"
            type="button"
            variant="danger"
            secondary
            size="sm"
            :icon="ACTION_ICONS.logout"
            class="leave-btn"
            :loading="leaving"
            :disabled="leaving || isLastAdminWithOthers(member)"
            :title="
              isLastAdminWithOthers(member)
                ? 'Mindestens ein Trip-Admin muss im Urlaub verbleiben.'
                : 'Urlaub verlassen'
            "
            @click="leaveTrip(member)"
          >
            <span class="leave-btn-label">Verlassen</span>
          </Button>
          <IconButton
            v-else-if="canManage"
            type="button"
            variant="ghost"
            size="sm"
            :icon="ACTION_ICONS.delete"
            :title="`${member.username} entfernen`"
            :aria-label="`${member.username} entfernen`"
            @click="removeMember(member)"
          />
        </div>
      </li>
      <li v-if="!sortedMembers.length" key="empty-members" class="empty">Noch keine Mitglieder.</li>
    </AnimatedList>

    <!-- 2. Direkteinladung (nur Trip-Admins) -->
    <div v-if="canManage" class="invite-section" :class="{ 'is-capped': memberCapReached }">
      <div class="section-title">Person direkt einladen</div>
      <!-- eslint-disable-next-line vuejs-accessibility/click-events-have-key-events, vuejs-accessibility/no-static-element-interactions -->
      <div
        class="invite-header-wrap"
        :class="{ 'is-blocked': memberCapReached }"
        @click="memberCapReached && openAccountTierModal('members')"
      >
        <FormField :icon="FORM_FIELD_ICONS.person" label="Registrierte Nutzer:innen suchen">
          <Input
            v-model="query"
            type="search"
            inputmode="search"
            autocomplete="off"
            autocapitalize="off"
            autocorrect="off"
            :placeholder="
              memberCapReached
                ? 'Limit erreicht (3 Personen im Basis-Konto)…'
                : 'Benutzername oder E-Mail-Adresse…'
            "
            :disabled="memberCapReached"
          />
        </FormField>
        <PremiumBadge v-if="memberCapReached" feature="members" class="member-cap-badge" />
      </div>

      <p v-if="memberCapReached" class="hint warning-hint">
        Eingeschränkter Modus – Maximal drei Nutzer:innen pro Urlaub
      </p>
      <p v-else class="hint">
        Suche nach Benutzername oder E-Mail (mindestens 2 Zeichen) und wähle die gewünschte Rolle.
      </p>

      <div v-if="searching" class="search-status" role="status" aria-live="polite">
        <LoadingSpinner size="sm" decorative /> Suche läuft…
      </div>

      <AnimatedList v-else-if="results.length" tag="ul" class="search-results">
        <li v-for="user in results" :key="user.id">
          <div class="search-result-user">
            <div class="search-avatar-circle" aria-hidden="true">
              <span>{{ user.avatar }}</span>
            </div>
            <span class="member-user" :title="user.username">{{ user.username }}</span>
          </div>
          <div class="search-result-actions">
            <Select
              v-model="inviteRole"
              :options="DIRECT_INVITE_ROLE_OPTIONS"
              size="sm"
              class="invite-role-select"
              aria-label="Rolle für Einladung"
              :disabled="loading"
            />
            <Button
              type="button"
              variant="primary"
              size="sm"
              :disabled="loading"
              @click="invite(user)"
            >
              <AppIcon :icon="ACTION_ICONS.userPlus" :size="14" group="actions" /> Einladen
            </Button>
          </div>
        </li>
      </AnimatedList>

      <p
        v-else-if="hasSearched && !searching && query.trim().length >= MIN_SEARCH_CHARS"
        class="hint"
      >
        Keine registrierten Nutzer:innen für „{{ query.trim() }}“ gefunden.
      </p>
    </div>

    <!-- 3. Einladungs-Links (nur Trip-Admins) -->
    <div v-if="canManage" class="invite-links-section">
      <div class="section-title">Einladungs-Links</div>
      <div v-if="inviteLinksLoading" class="loading-state">
        <LoadingSpinner size="sm" />
        <span>Einladungs-Links laden…</span>
      </div>
      <Card v-for="slot in ACTIVE_INVITE_SLOTS" v-else :key="slot.role" class="invite-link-card">
        <div class="invite-link-header">
          <div class="invite-link-copy">
            <strong class="invite-link-title">{{ slot.title }}</strong>
            <p class="hint">{{ slot.description }}</p>
          </div>
          <ToggleSwitch
            :model-value="inviteLinks[slot.role].enabled"
            :disabled="inviteLinkBusyRole === slot.role"
            :aria-label="`${slot.title} aktivieren oder deaktivieren`"
            @update:model-value="toggleInviteLink(slot.role, $event)"
          />
        </div>

        <div
          v-if="inviteLinks[slot.role].enabled && inviteLinks[slot.role].token"
          class="invite-link-active"
        >
          <div class="invite-link-input-row">
            <Input
              :model-value="getInviteSlotUrl(slot.role)"
              type="text"
              readonly
              size="sm"
              class="invite-link-input"
              :aria-label="`${slot.title} URL`"
            />
            <CopyButton
              :text="getInviteSlotUrl(slot.role)"
              :hover-only="false"
              size="md"
              label="Einladungs-Link kopieren"
              toast-message="Einladungs-Link kopiert."
            />
          </div>
          <div class="invite-link-actions">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              :icon="ACTION_ICONS.refresh"
              :loading="inviteLinkBusyRole === slot.role"
              :disabled="inviteLinkBusyRole === slot.role"
              @click="regenerateInviteLink(slot.role)"
            >
              Link neu generieren
            </Button>
          </div>
        </div>
      </Card>
    </div>

    <TripRolesModal v-model="showRolesModal" :initial-role="trip?.my_role" />
  </div>
</template>

<style scoped lang="scss">
.trip-permissions-settings {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.section-title {
  font-size: var(--font-size-sm);
  font-weight: 600;
  color: var(--color-text-muted);
  text-transform: uppercase;
  letter-spacing: 0.04em;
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

.guest-preview-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-3);
  border-radius: var(--radius-md);
  border: var(--border-width) solid var(--color-border);
  background: var(--color-surface-muted);
  flex-wrap: wrap;
}

.guest-preview-copy {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
  flex: 1 1 200px;
}

.guest-preview-title {
  font-size: var(--font-size-sm);
  color: var(--color-text);
}

.loading-state {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) 0;
  font-size: var(--font-size-sm);
  color: var(--color-text-muted);
}

.member-rows {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  position: relative;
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

.member-avatar-circle,
.search-avatar-circle {
  width: 40px;
  height: 40px;
  flex-shrink: 0;
  border-radius: var(--radius-pill);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: var(--font-size-lg);
  line-height: var(--line-height-none);
  user-select: none;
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

.member-controls {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-shrink: 0;
}

.member-role-select {
  min-width: 136px;
}

.member-rows .empty {
  background: none;
  padding: var(--space-2) 0;
  font-size: var(--font-size-sm);
  color: var(--color-text-muted);
}

.invite-section,
.invite-links-section {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.invite-header-wrap {
  position: relative;

  &.is-blocked {
    cursor: pointer;
  }
}

.member-cap-badge {
  position: absolute;
  top: 0;
  right: 0;
}

.search-status {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--font-size-sm);
  color: var(--color-text-muted);
}

.search-results {
  @include uniform-height-list(0);
  list-style: none;
  margin: 0;
  padding: 0;
  position: relative;
}

.search-results li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-1);
  flex-wrap: wrap;
  @include divider-engraved-row;
}

.search-result-user {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex: 1;
  min-width: 140px;
}

.search-result-actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-shrink: 0;
}

.invite-role-select {
  min-width: 132px;
}

.member-user {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
  color: var(--color-text);
  font-size: var(--font-size-sm);
}

.invite-link-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-3-5);
}

.invite-link-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
}

.invite-link-copy {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
}

.invite-link-title {
  font-size: var(--font-size-sm);
  color: var(--color-text);
}

.invite-link-active {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.invite-link-input-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.invite-link-input {
  flex: 1;
  min-width: 0;
}

.invite-link-actions {
  display: flex;
  justify-content: flex-start;
}

.hint {
  color: var(--color-text-muted);
  margin: 0;
  font-size: var(--font-size-sm);
}

.warning-hint {
  color: var(--color-danger);
  font-weight: 500;
}

@include media-down('mobile') {
  .member-row {
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .member-controls {
    width: 100%;
    justify-content: flex-end;
  }

  .leave-btn-label {
    display: none;
  }
}
</style>
