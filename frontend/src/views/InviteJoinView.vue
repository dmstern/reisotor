<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api, ApiError } from '../api/client';
import type { InviteJoinResult, InvitePreview } from '../api/types';
import { useTripStore } from '../stores/trip';
import { useToast } from '../composables/useToast';
import { useAccountTierModal } from '../composables/useAccountTierModal';
import { formatTripDateRange } from '../utils/dateFormat';
import { imageDisplayUrl } from '../utils/imageDisplayUrl';
import { ACTION_ICONS } from '../utils/actionIcons';
import { FORM_FIELD_ICONS } from '../utils/formFieldIcons';
import { TRIP_ROLE_RANK, getTripRoleBadgeVariant, getTripRoleLabel } from '../utils/tripRoles';
import AppIcon from '../components/AppIcon.vue';
import ThemeModeSelect from '../components/ThemeModeSelect.vue';
import Alert from '../components/primitives/Alert.vue';
import Badge from '../components/primitives/Badge.vue';
import Button from '../components/primitives/Button.vue';
import Card from '../components/primitives/Card.vue';
import EmptyState from '../components/primitives/EmptyState.vue';
import LoadingSpinner from '../components/primitives/LoadingSpinner.vue';

const route = useRoute();
const router = useRouter();
const tripStore = useTripStore();
const { showToast } = useToast();
const { openAccountTierModal } = useAccountTierModal();

const preview = ref<InvitePreview | null>(null);
const loading = ref(true);
const joining = ref(false);
const error = ref('');
const joinError = ref('');
const imageFailed = ref(false);

const token = computed(() => String(route.params.token ?? '').trim());

const coverImageSrc = computed(() => {
  if (imageFailed.value || !preview.value?.image_url) {
    return undefined;
  }

  return imageDisplayUrl(preview.value.image_url);
});

const dateRangeLabel = computed(() => {
  if (!preview.value) {
    return '';
  }

  return formatTripDateRange(preview.value.start_date, preview.value.end_date);
});

const isGuestInvite = computed(() => preview.value?.role === 'guest');

const canUpgradeMembership = computed(() => {
  const current = preview.value?.current_role;
  const target = preview.value?.role;

  if (!preview.value?.already_member || !current || !target) {
    return false;
  }

  return TRIP_ROLE_RANK[target] > TRIP_ROLE_RANK[current];
});

async function loadPreview() {
  if (!token.value) {
    preview.value = null;
    error.value = 'Einladungs-Link ungültig oder nicht mehr aktiv.';
    loading.value = false;
    return;
  }

  loading.value = true;
  error.value = '';
  joinError.value = '';
  imageFailed.value = false;

  try {
    preview.value = await api.get<InvitePreview>(`/invites/${encodeURIComponent(token.value)}`);
  } catch (err) {
    preview.value = null;
    error.value =
      err instanceof ApiError
        ? err.message
        : 'Dieser Einladungs-Link ist ungültig oder wurde widerrufen.';
  } finally {
    loading.value = false;
  }
}

watch(
  token,
  () => {
    loadPreview();
  },
  { immediate: true }
);

async function openTrip(tripId: number) {
  await tripStore.ensureLoaded();

  if (!tripStore.hasTrip(tripId)) {
    await tripStore.loadTrips();
  }

  tripStore.selectTrip(tripId);
  await router.push(`/trip/${tripId}`);
}

async function joinTrip() {
  if (!token.value || !preview.value || joining.value) {
    return;
  }

  joining.value = true;
  joinError.value = '';

  try {
    const result = await api.post<InviteJoinResult>(
      `/invites/${encodeURIComponent(token.value)}/join`
    );
    let joinMessage = `Du bist „${preview.value.trip_name}“ beigetreten.`;

    if (result.upgraded) {
      joinMessage = `Deine Rolle in „${preview.value.trip_name}“ wurde auf ${getTripRoleLabel(result.role)} hochgestuft.`;
    } else if (result.role === 'guest') {
      joinMessage = `Du siehst dir „${preview.value.trip_name}“ jetzt als Gast an.`;
    }

    showToast({
      message: joinMessage,
      type: 'success',
    });
    await tripStore.loadTrips();
    tripStore.selectTrip(result.trip_id);
    await router.push(`/trip/${result.trip_id}`);
  } catch (err) {
    if (err instanceof ApiError) {
      joinError.value = err.message;
    } else if (isGuestInvite.value) {
      joinError.value = 'Urlaub konnte nicht geöffnet werden';
    } else {
      joinError.value = 'Beitritt fehlgeschlagen';
    }
  } finally {
    joining.value = false;
  }
}

function goToTrips() {
  router.push({ name: 'trips' });
}
</script>

<template>
  <div class="invite-page">
    <ThemeModeSelect variant="icon" class="theme-toggle" />

    <Card class="invite-card">
      <div v-if="loading" class="invite-loading">
        <LoadingSpinner size="md" />
        <p>Einladung wird geladen…</p>
      </div>

      <div v-else-if="error || !preview" class="invite-invalid">
        <div class="invite-invalid-icon">
          <AppIcon :icon="ACTION_ICONS.warning" :size="32" group="actions" />
        </div>
        <h1>Einladung nicht gültig</h1>
        <EmptyState tag="p">
          {{ error || 'Dieser Einladungs-Link ist ungültig oder wurde widerrufen.' }}
        </EmptyState>
        <div class="invite-actions">
          <Button type="button" variant="secondary" @click="goToTrips">Zu meinen Urlauben</Button>
        </div>
      </div>

      <div v-else class="invite-preview">
        <div class="invite-cover">
          <img
            v-if="coverImageSrc"
            :src="coverImageSrc"
            :alt="preview.trip_name"
            class="invite-cover-img"
            @error="imageFailed = true"
          />
          <div v-else class="invite-cover-placeholder">
            <AppIcon :icon="ACTION_ICONS.vacation" :size="40" group="actions" />
          </div>
        </div>

        <div class="invite-body">
          <div class="invite-role-row">
            <Badge :variant="getTripRoleBadgeVariant(preview.role)" size="md">
              Einladung als {{ getTripRoleLabel(preview.role) }}
            </Badge>
          </div>

          <h1 class="invite-title">{{ preview.trip_name }}</h1>

          <div class="invite-meta">
            <div v-if="preview.destination" class="invite-meta-row">
              <AppIcon :icon="FORM_FIELD_ICONS.location" :size="15" group="formFields" />
              <span>{{ preview.destination }}</span>
            </div>
            <div class="invite-meta-row">
              <AppIcon :icon="FORM_FIELD_ICONS.period" :size="15" group="formFields" />
              <span>{{ dateRangeLabel }}</span>
            </div>
          </div>

          <Alert v-if="joinError" variant="danger" size="sm">{{ joinError }}</Alert>

          <template v-if="preview.already_member && !canUpgradeMembership">
            <Alert variant="info" size="sm">
              <template v-if="preview.current_role === 'guest'">
                Du bist bereits als Gast für diesen Urlaub freigeschaltet.
              </template>
              <template v-else>
                Du bist bereits Mitglied dieses Urlaubs
                <template v-if="preview.current_role">
                  (Rolle: {{ getTripRoleLabel(preview.current_role) }}) </template
                >.
              </template>
            </Alert>
            <div class="invite-actions">
              <Button type="button" variant="primary" @click="openTrip(preview.trip_id)">
                Zum Urlaub
              </Button>
              <Button type="button" variant="ghost" @click="goToTrips">Zu meinen Urlauben</Button>
            </div>
          </template>

          <template v-else-if="preview.already_member && canUpgradeMembership">
            <Alert variant="info" size="sm">
              Du bist bereits als
              {{ preview.current_role ? getTripRoleLabel(preview.current_role) : 'Mitglied' }}
              dabei. Mit diesem Link wirst du auf {{ getTripRoleLabel(preview.role) }} hochgestuft.
            </Alert>
            <div class="invite-actions">
              <Button
                type="button"
                variant="primary"
                :loading="joining"
                :disabled="joining"
                @click="joinTrip"
              >
                Als {{ getTripRoleLabel(preview.role) }} beitreten
              </Button>
              <Button type="button" variant="secondary" @click="openTrip(preview.trip_id)">
                Zum Urlaub
              </Button>
            </div>
          </template>

          <template v-else-if="preview.member_cap_reached">
            <Alert variant="warning" size="sm">
              Eingeschränkter Modus – Das Mitglieder-Limit von drei Personen im Basis-Konto ist für
              diesen Urlaub erreicht.
            </Alert>
            <div class="invite-actions">
              <Button type="button" variant="secondary" @click="openAccountTierModal('members')">
                Mehr zum Basis-Konto
              </Button>
              <Button type="button" variant="ghost" @click="goToTrips">Zu meinen Urlauben</Button>
            </div>
          </template>

          <template v-else>
            <div class="invite-actions">
              <Button
                type="button"
                variant="primary"
                :icon="isGuestInvite ? ACTION_ICONS.show : ACTION_ICONS.userPlus"
                :loading="joining"
                :disabled="joining"
                @click="joinTrip"
              >
                {{ isGuestInvite ? 'Urlaub ansehen' : 'Urlaub beitreten' }}
              </Button>
              <Button type="button" variant="ghost" @click="goToTrips">Abbrechen</Button>
            </div>
          </template>
        </div>
      </div>
    </Card>
  </div>
</template>

<style scoped lang="scss">
.invite-page {
  position: relative;
  min-height: 100vh;
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: var(--space-4);
  background: linear-gradient(160deg, var(--color-primary-tint), var(--color-bg) 60%);
}

.theme-toggle.icon {
  position: absolute;
  top: max(var(--space-4), env(safe-area-inset-top, var(--space-4)));
  right: max(var(--space-4), env(safe-area-inset-right, var(--space-4)));
  background-color: var(--color-surface);
  background-image: var(--gradient-control-3d);
  border: 1px solid var(--color-border-strong);
  border-radius: var(--control-radius-sm);
  box-shadow: var(--shadow-control);
  z-index: var(--z-sticky, 10);
}

.invite-card {
  width: 100%;
  max-width: 460px;
  padding: 0;
  overflow: hidden;
}

.invite-loading,
.invite-invalid {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: var(--space-3);
  padding: var(--space-6) var(--space-5);

  h1 {
    margin: 0;
    font-size: var(--font-size-xl);
    color: var(--color-text);
  }

  p {
    margin: 0;
  }
}

.invite-invalid-icon {
  width: 56px;
  height: 56px;
  border-radius: var(--radius-pill);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--color-warning);
  background: color-mix(in srgb, var(--color-warning) 14%, transparent);
}

.invite-preview {
  display: flex;
  flex-direction: column;
}

.invite-cover {
  width: 100%;
  height: 180px;
  background: linear-gradient(135deg, var(--color-primary-tint), var(--color-surface-muted));
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
}

.invite-cover-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.invite-cover-placeholder {
  color: var(--color-primary);
  opacity: 0.7;
}

.invite-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-5);
}

.invite-role-row {
  display: flex;
  align-items: center;
}

.invite-title {
  margin: 0;
  font-size: var(--font-size-2xl);
  line-height: var(--line-height-tight);
  color: var(--color-text);
  overflow-wrap: break-word;
}

.invite-meta {
  display: flex;
  flex-direction: column;
  gap: var(--space-1-5);
}

.invite-meta-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--font-size-sm);
  color: var(--color-text-muted);
}

.invite-actions {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin-top: var(--space-2);
}
</style>
