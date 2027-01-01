<script setup lang="ts">
import { computed, ref, watch, onUnmounted, nextTick, type ComponentPublicInstance } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useTripStore } from '../stores/trip';
import { useAuthStore } from '../stores/auth';
import { useTripEditor } from '../composables/useTripEditor';
import Modal from './Modal.vue';
import TripForm from './TripForm.vue';
import EditButton from './EditButton.vue';
import AppIcon from './AppIcon.vue';
import Badge from './primitives/Badge.vue';
import Button from './primitives/Button.vue';
import DropdownMenuItem from './primitives/DropdownMenuItem.vue';
import PickerMenu from './primitives/PickerMenu.vue';
import UnseenDot from './primitives/UnseenDot.vue';
import PremiumBadge from './PremiumBadge.vue';
import { useAccountTierModal } from '../composables/useAccountTierModal';
import { ACTION_ICONS } from '../utils/actionIcons';
import { isTripAdmin, isTripGuest } from '../utils/tripRoles';

const DEFAULT_MENU_WIDTH = 260;
const VIEWPORT_PADDING = 8;
const MENU_OFFSET = 6;
const MAX_DROPDOWN_UNREAD_BADGE = 9;

const props = withDefaults(
  defineProps<{
    docked?: boolean;
  }>(),
  {
    docked: false,
  }
);

const tripStore = useTripStore();
const auth = useAuthStore();
const switcherTitle = computed(() =>
  tripStore.hasOtherTripsUnread
    ? 'Urlaub wechseln – Ungelesene Neuigkeiten in anderen Urlauben'
    : 'Urlaub wechseln'
);

function formatUnreadCount(count: number): string {
  return count > MAX_DROPDOWN_UNREAD_BADGE ? `${MAX_DROPDOWN_UNREAD_BADGE}+` : String(count);
}

function formatUnreadTitle(count: number): string {
  return count === 1 ? '1 ungelesene Neuigkeit' : `${count} ungelesene Neuigkeiten`;
}

const open = ref(false);
const switcherBtnRef = ref<ComponentPublicInstance | null>(null);
const dropdownRef = ref<InstanceType<typeof PickerMenu> | null>(null);
const dropdownStyle = ref<{ top: string; left: string }>({ top: '0px', left: '0px' });
const {
  showForm,
  editingTrip,
  editingTripInitial,
  tripFormLocationError,
  isFormDirty,
  openCreate,
  openEdit,
  closeForm,
  onSubmit,
  onDelete,
} = useTripEditor();
// Issue #96: siehe TripsView.vue's tripCreationBlocked() - dieselbe Regel, hier gedoppelt statt
// geteilt, weil beide Komponenten bereits unabhängige useTripEditor()-Instanzen halten.
const tripCreationBlocked = () =>
  !!auth.user?.restricted && tripStore.trips.some((trip) => trip.created_by_me !== false);
const { openAccountTierModal } = useAccountTierModal();

function handleCreateTrip() {
  close();

  if (tripCreationBlocked()) {
    openAccountTierModal('trips');
    return;
  }

  openCreate();
}

// Sprungziel für Fremdobjekte (z. B. Urlaub-Einträge im Kalender): öffnet das Edit-Modal
// des aktuellen Urlaubs, ohne dass die einbettende Sicht selbst editieren muss.
watch(
  () => tripStore.editTripRequestId,
  (id) => {
    if (id > 0 && tripStore.currentTrip && isTripAdmin(tripStore.currentTrip)) {
      openEdit(tripStore.currentTrip);
      close();
    }
  }
);

const router = useRouter();
const route = useRoute();

function updateDropdownPosition() {
  const btnEl = switcherBtnRef.value?.$el as HTMLElement | undefined;

  if (!btnEl) {
    return;
  }

  const rect = btnEl.getBoundingClientRect();
  const menuWidth = dropdownRef.value?.el?.getBoundingClientRect().width || DEFAULT_MENU_WIDTH;
  const viewportWidth = window.innerWidth;

  const triggerCenter = rect.left + rect.width / 2;
  let left = triggerCenter - menuWidth / 2;
  left = Math.max(VIEWPORT_PADDING, Math.min(left, viewportWidth - menuWidth - VIEWPORT_PADDING));

  const top = rect.bottom + MENU_OFFSET;

  dropdownStyle.value = {
    top: `${Math.round(top)}px`,
    left: `${Math.round(left)}px`,
  };
}

async function toggle() {
  if (open.value) {
    close();
    return;
  }

  updateDropdownPosition();
  open.value = true;
  await nextTick();
  updateDropdownPosition();
}

function close() {
  open.value = false;
}

watch(open, (isOpen) => {
  if (isOpen) {
    window.addEventListener('resize', close, { passive: true });
  } else {
    window.removeEventListener('resize', close);
  }
});

watch(
  () => route.fullPath,
  () => {
    close();
    closeForm();
  }
);

onUnmounted(() => {
  window.removeEventListener('resize', close);
});

function selectAndClose(id: number) {
  tripStore.selectTrip(id);
  close();

  if (route.params.tripId) {
    router.push({
      name: route.name ?? undefined,
      params: { ...route.params, tripId: id },
      query: route.query,
      hash: route.hash,
    });
  } else {
    router.push(`/trip/${id}`);
  }
}
</script>

<template>
  <div class="trip-switcher" :class="{ 'is-docked': props.docked }">
    <div class="switcher-btn-wrap">
      <Button
        ref="switcherBtnRef"
        variant="tonal"
        shape="pill"
        :size="props.docked ? 'xs' : 'sm'"
        class="switcher-btn"
        :title="switcherTitle"
        :aria-expanded="open"
        aria-haspopup="true"
        @click="toggle"
      >
        <span class="trip-name">{{ tripStore.currentTrip?.name ?? 'Urlaub wählen' }}</span>
        <AppIcon :icon="ACTION_ICONS.chevronDown" :size="12" group="actions" class="caret" />
      </Button>
      <UnseenDot
        v-if="tripStore.hasOtherTripsUnread"
        class="switcher-unread-dot"
        aria-label="Ungelesene Neuigkeiten in anderen Urlauben"
      />
    </div>

    <Teleport to="body">
      <PickerMenu
        :open="open"
        ref="dropdownRef"
        class="dropdown trip-switcher-dropdown"
        :style="dropdownStyle"
        aria-label="Urlaube"
        @close="close"
      >
        <div
          v-for="trip in tripStore.trips"
          :key="trip.id"
          class="trip-row"
          :class="{ active: trip.id === tripStore.currentTripId }"
        >
          <DropdownMenuItem
            :label="trip.name"
            :active="trip.id === tripStore.currentTripId"
            class="trip-select"
            @click="selectAndClose(trip.id)"
          >
            <template v-if="(trip.unread_notifications ?? 0) > 0" #trailing>
              <Badge
                variant="danger"
                size="sm"
                class="trip-row-unread-badge"
                :title="formatUnreadTitle(trip.unread_notifications!)"
                :aria-label="formatUnreadTitle(trip.unread_notifications!)"
              >
                {{ formatUnreadCount(trip.unread_notifications!) }}
              </Badge>
            </template>
          </DropdownMenuItem>
          <Badge v-if="isTripGuest(trip)" variant="default" size="sm" class="trip-role-badge">
            Gast
          </Badge>
          <div v-if="isTripAdmin(trip)" class="row-actions">
            <EditButton
              size="md"
              shape="squircle"
              variant="ghost"
              @click="
                () => {
                  openEdit(trip);
                  close();
                }
              "
            />
          </div>
        </div>
        <p v-if="!tripStore.trips.length" class="empty">Noch keine Urlaube.</p>
        <Button type="button" variant="ghost" class="new-trip-btn" @click="handleCreateTrip">
          <span class="new-trip-label">
            <AppIcon :icon="ACTION_ICONS.mapPlus" :size="14" group="actions" />
            <span>Neuer Urlaub</span>
          </span>
          <PremiumBadge v-if="tripCreationBlocked()" feature="trips" as="span" :stop="false" />
        </Button>
        <router-link to="/trips" class="manage-trips-btn" @click="close"
          >Alle Urlaube verwalten</router-link
        >
      </PickerMenu>
    </Teleport>

    <Modal
      :model-value="showForm"
      :title="editingTrip ? 'Urlaub bearbeiten' : 'Neuen Urlaub anlegen'"
      full-height
      :confirm-close="isFormDirty"
      :confirm-close-mode="editingTrip ? 'unsaved' : 'draft'"
      confirm-close-entity="Urlaub"
      @update:model-value="(v) => !v && closeForm()"
    >
      <TripForm
        :trip-id="editingTrip?.id"
        :location-error="tripFormLocationError"
        :initial-tab="tripStore.editTripInitialTab"
        :initial-category-type="tripStore.editTripInitialCategoryType"
        :initial="editingTripInitial"
        @update:dirty="isFormDirty = $event"
        @submit="onSubmit"
        @delete="onDelete"
        @cancel="closeForm()"
        @navigate="closeForm()"
      />
    </Modal>
  </div>
</template>

<style lang="scss" scoped>
.trip-switcher {
  position: relative;
  display: inline-flex;
  min-width: 0;
  max-width: 100%;
}

.switcher-btn-wrap {
  position: relative;
  display: inline-flex;
  min-width: 0;
  max-width: 100%;
}

.switcher-btn-wrap :deep(.switcher-unread-dot),
.switcher-unread-dot {
  top: 0;
  right: 2px;
  pointer-events: none;
}

.trip-row-unread-badge {
  flex-shrink: 0;
}

.switcher-btn {
  max-width: min(100%, 280px);
  /* Ohne min-width:0 verweigert der Button als Flex-Kind das
     Schrumpfen unter die Content-Breite von .trip-name (white-space:nowrap) - max-width
     greift dann nicht mehr zuverlässig, sobald .switcher selbst durch weitere Header-Icons
     auf schmalen Viewports enger wird. min-width:0 lässt .trip-name's Ellipsis wie
     vorgesehen greifen. */
  min-width: 0;
}

@include media-down('mobile') {
  .switcher-btn {
    padding: 5px 10px;
    gap: var(--space-xs);
    font-size: var(--font-size-xs);
  }
}

.trip-switcher.is-docked {
  /* Konzentrischer Start-Abstand zum Pillen-Rand der Floating-Island (Vertikal ≈ 15px, Island-Padding = 4px + 12px = 16px) */
  margin: 0 var(--space-2) 0 var(--space-md);
}

.trip-switcher.is-docked .switcher-btn {
  max-width: 180px;
}

.trip-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.caret {
  flex-shrink: 0;
}

.dropdown {
  min-width: 240px;
  max-width: min(340px, calc(100vw - 16px));
  max-height: min(70vh, 480px);
  gap: var(--space-xs);
}

.trip-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  border-radius: var(--control-radius-sm);
}

.trip-select {
  flex: 1;
  min-width: 0;
}

.row-actions {
  display: flex;
  gap: var(--space-2xs);
  flex-shrink: 0;
}

.empty {
  font-size: var(--font-size-sm);
  padding: var(--space-1-5) var(--space-sm);
}

.new-trip-btn {
  margin-top: var(--space-1);
  text-align: left;
  border: 1px dashed var(--color-border-divider);
  border-radius: var(--control-radius-sm);
  padding: var(--space-1-5) var(--space-sm);
  font-size: var(--font-size-sm);
  color: var(--color-primary-dark);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.new-trip-label {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.manage-trips-btn {
  display: flex;
  align-items: center;
  min-height: 44px;
  text-align: left;
  background: none;
  border: none;
  border-radius: var(--control-radius-sm);
  padding: var(--space-1-5) var(--space-sm);
  font-size: var(--font-size-sm);
  color: var(--color-text-muted);
  text-decoration: none;
  cursor: pointer;
}

.manage-trips-btn:hover {
  background: var(--color-menu-item-hover);
}

.manage-trips-btn:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-primary));
  outline-offset: var(--focus-ring-offset, 2px);
  box-shadow: var(--focus-ring-halo);
}
</style>
