<script setup lang="ts">
import { computed, ref } from 'vue';
import type { MapAreaFilter, SpotStatusFilter } from '../api/types';
import { useMapToolMenus } from '../composables/useMapToolMenus';
import { useMapTrackRecording } from '../composables/useMapTrackRecording';
import { MAP_TOOL_ICONS } from '../utils/mapToolIcons';
import { ACTION_ICONS } from '../utils/actionIcons';
import { FORM_FIELD_ICONS } from '../utils/formFieldIcons';
import { SECTION_ICON_DEFS } from '../utils/sectionIcons';
import { spotCategoryMeta } from '../utils/spotCategory';
import { TOUR_ROLE_META, TOUR_ROLE_OPTIONS } from '../utils/travelRole';
import IconButton from './primitives/IconButton.vue';
import Divider from './primitives/Divider.vue';
import PickerMenu from './primitives/PickerMenu.vue';
import DropdownMenuItem from './primitives/DropdownMenuItem.vue';
import FilterDropdownMenu, { type FilterDropdownSection } from './FilterDropdownMenu.vue';
import TrackRecordingWarningModal from './TrackRecordingWarningModal.vue';

interface Props {
  filteredPointsCount: number;
  vacationPointsCount: number;
  homePointsCount: number;
  accommodationPointsCount: number;
  totalAccommodationsCount: number;
  allTripPhotosLoaded: boolean;
  allTripPhotoPointsCount: number;
  hasOwnPosition: boolean;
  userAvatar?: string | null;
  otherMembers?: Array<{ id: number; username: string; avatar: string }>;
  isMemberOnline?: (id: number) => boolean;
  hasMemberPosition?: (id: number) => boolean;
  mapOrientationMode?: 'north' | 'heading';
  readOnly?: boolean;
  statusFilter?: SpotStatusFilter[];
  areaFilter?: MapAreaFilter[];
  categoryFilter?: string[];
  tourRoleFilter?: string[];
  categoryOptions?: string[];
}

const props = withDefaults(defineProps<Props>(), {
  userAvatar: '📍',
  otherMembers: () => [],
  isMemberOnline: () => false,
  hasMemberPosition: () => false,
  mapOrientationMode: 'north',
  readOnly: false,
  statusFilter: () => [],
  areaFilter: () => [],
  categoryFilter: () => [],
  tourRoleFilter: () => [],
  categoryOptions: () => [],
});

const emit = defineEmits<{
  (e: 'fit-all'): void;
  (e: 'fit-vacation'): void;
  (e: 'fit-home'): void;
  (e: 'fit-accommodations'): void;
  (e: 'focus-all-photos'): void;
  (e: 'open-focus-menu'): void;
  (e: 'jump-my-location'): void;
  (e: 'jump-member-location', memberId: number): void;
  (e: 'set-orientation-mode', mode: 'north' | 'heading'): void;
  (e: 'toggle-status-filter', value: SpotStatusFilter): void;
  (e: 'toggle-area-filter', value: MapAreaFilter): void;
  (e: 'toggle-category-filter', value: string): void;
  (e: 'toggle-tour-role-filter', value: string): void;
  (e: 'reset-map-filters'): void;
}>();

const filterDropdownRef = ref<InstanceType<typeof FilterDropdownMenu> | null>(null);

const activeMembersWithPosition = computed(() =>
  props.otherMembers.filter((member) => props.hasMemberPosition(member.id))
);

const activeMapFilterCount = computed(
  () =>
    props.statusFilter.length +
    props.areaFilter.length +
    props.categoryFilter.length +
    props.tourRoleFilter.length
);

const mapFilterSections = computed<FilterDropdownSection[]>(() => {
  const sections: FilterDropdownSection[] = [
    {
      key: 'status',
      title: 'Status',
      icon: ACTION_ICONS.done,
      mode: 'multi',
      defaultExpanded: true,
      activeCount: props.statusFilter.length,
      options: [
        {
          value: 'done',
          label: 'Gemacht',
          icon: ACTION_ICONS.done,
          selected: props.statusFilter.includes('done'),
        },
        {
          value: 'planned',
          label: 'Geplant',
          icon: FORM_FIELD_ICONS.date,
          iconGroup: 'formFields',
          selected: props.statusFilter.includes('planned'),
        },
        {
          value: 'unplanned',
          label: 'Ungeplant',
          icon: FORM_FIELD_ICONS.note,
          iconGroup: 'formFields',
          selected: props.statusFilter.includes('unplanned'),
        },
      ],
    },
    {
      key: 'area',
      title: 'Bereich',
      icon: MAP_TOOL_ICONS.vacation,
      mode: 'multi',
      defaultExpanded: true,
      activeCount: props.areaFilter.length,
      options: [
        {
          value: 'vacation',
          label: 'Urlaubsort',
          icon: MAP_TOOL_ICONS.vacation,
          selected: props.areaFilter.includes('vacation'),
        },
        {
          value: 'home',
          label: 'Heimat',
          icon: MAP_TOOL_ICONS.home,
          selected: props.areaFilter.includes('home'),
        },
      ],
    },
  ];

  if (props.categoryOptions.length > 0) {
    sections.push({
      key: 'category',
      title: 'Kategorie',
      icon: ACTION_ICONS.filter,
      mode: 'multi',
      defaultExpanded: false,
      activeCount: props.categoryFilter.length,
      options: props.categoryOptions.map((cat) => ({
        value: cat,
        label: cat,
        icon: spotCategoryMeta(cat).tabler,
        iconGroup: 'categories',
        selected: props.categoryFilter.includes(cat),
        itemClass: 'category-option',
      })),
    });
  }

  sections.push({
    key: 'tourRole',
    title: 'Tour',
    icon: SECTION_ICON_DEFS.excursions,
    iconGroup: 'navigation',
    mode: 'multi',
    defaultExpanded: false,
    activeCount: props.tourRoleFilter.length,
    options: TOUR_ROLE_OPTIONS.map((role) => {
      const meta = TOUR_ROLE_META[role];
      return {
        value: role,
        label: meta.label,
        icon: meta.tabler,
        iconGroup: 'categories',
        selected: props.tourRoleFilter.includes(role),
      };
    }),
  });

  return sections;
});

function onFilterSelect(payload: { sectionKey: string; value: string }) {
  if (payload.sectionKey === 'status') {
    emit('toggle-status-filter', payload.value as SpotStatusFilter);
    return;
  }

  if (payload.sectionKey === 'area') {
    emit('toggle-area-filter', payload.value as MapAreaFilter);
    return;
  }

  if (payload.sectionKey === 'category') {
    emit('toggle-category-filter', payload.value);
    return;
  }

  if (payload.sectionKey === 'tourRole') {
    emit('toggle-tour-role-filter', payload.value);
  }
}

const {
  focusMenuOpen,
  focusButtonRef,
  focusMenuStyle,
  toggleFocusMenu,
  selectFocus,
  shareMenuOpen,
  shareButtonRef,
  shareMenuStyle,
  shareDurationLabel,
  toggleShareMenu,
  chooseShareDuration,
  closeAllMenus,
  locationSharing,
} = useMapToolMenus({
  onFocusMenuOpen: () => emit('open-focus-menu'),
  onBeforeMenuOpen: () => filterDropdownRef.value?.close(),
});

const {
  showTrackRecordingWarningModal,
  isMapRecordingActive,
  toggleRecord,
  startRecordingConfirmed,
} = useMapTrackRecording();

defineExpose({
  openFilterMenu: () => filterDropdownRef.value?.open(),
});
</script>

<template>
  <!-- Karten-Filter (Status, Bereich, Kategorie, Tour) als eigenständiges Mehrfachauswahl-Popover -->
  <FilterDropdownMenu
    ref="filterDropdownRef"
    class="map-filter-dropdown"
    button-class="fit-btn map-filter-btn"
    button-variant="floating"
    button-shape="circle"
    menu-class="map-filter-popover-menu"
    wide
    align="right"
    :icon="ACTION_ICONS.filter"
    label="Karte filtern"
    reset-label="Kartenfilter zurücksetzen"
    :sections="mapFilterSections"
    :active-count="activeMapFilterCount"
    @open="closeAllMenus"
    @select="onFilterSelect"
    @reset="emit('reset-map-filters')"
  />

  <!-- Fasst einmalige Kartenausschnitts-Sprünge (Orte, Fotos, Live-Standorte) und Kartenausrichtung hinter einem Popover zusammen -->
  <IconButton
    ref="focusButtonRef"
    variant="floating"
    shape="circle"
    class="fit-btn focus-btn"
    title="Kartenausschnitt & Ausrichtung"
    aria-label="Kartenausschnitt & Ausrichtung"
    :icon="MAP_TOOL_ICONS.focusGroup"
    @click="toggleFocusMenu($event)"
  />

  <!-- Standort-Freigabe (stores/locationSharing.ts) -->
  <IconButton
    v-if="!readOnly"
    ref="shareButtonRef"
    variant="floating"
    shape="circle"
    class="fit-btn share-location-btn"
    :active="locationSharing.activeDuration !== 'off'"
    :title="shareDurationLabel"
    :aria-label="shareDurationLabel"
    :icon="ACTION_ICONS.shareLocation"
    @click="toggleShareMenu($event)"
  />

  <!-- Standort-Aufzeichnung (stores/trackRecording.ts) -->
  <IconButton
    v-if="!readOnly"
    variant="floating"
    shape="circle"
    class="fit-btn record-btn"
    :active="isMapRecordingActive"
    :title="isMapRecordingActive ? 'Aufzeichnung beenden' : 'Standort aufzeichnen'"
    :aria-label="isMapRecordingActive ? 'Aufzeichnung beenden' : 'Standort aufzeichnen'"
    :icon="isMapRecordingActive ? ACTION_ICONS.recordStop : ACTION_ICONS.recordStart"
    @click="toggleRecord"
  />

  <Teleport to="body">
    <PickerMenu
      :open="focusMenuOpen"
      wide
      class="focus-picker-menu"
      :style="focusMenuStyle"
      @close="focusMenuOpen = false"
    >
      <DropdownMenuItem
        :disabled="!filteredPointsCount"
        :title="
          !filteredPointsCount
            ? 'Keine angezeigten Orte vorhanden'
            : 'Auf alle angezeigten Orte auf der Karte fokussieren'
        "
        :icon="MAP_TOOL_ICONS.fitAll"
        label="Alle angezeigten Orte"
        @click="selectFocus(() => emit('fit-all'))"
      />
      <DropdownMenuItem
        :disabled="!vacationPointsCount"
        :title="
          !vacationPointsCount
            ? 'Kein Urlaubsort im aktuellen Filter'
            : 'Auf den Urlaubsort fokussieren'
        "
        :icon="MAP_TOOL_ICONS.vacation"
        label="Auf Urlaubsort fokussieren"
        @click="selectFocus(() => emit('fit-vacation'))"
      />
      <DropdownMenuItem
        :disabled="!homePointsCount"
        :title="
          !homePointsCount
            ? 'Keine Heimatorte im aktuellen Filter'
            : 'Auf die Heimatorte fokussieren'
        "
        :icon="MAP_TOOL_ICONS.home"
        label="Auf Heimatorte fokussieren"
        @click="selectFocus(() => emit('fit-home'))"
      />
      <DropdownMenuItem
        :disabled="!accommodationPointsCount"
        :title="
          !accommodationPointsCount
            ? totalAccommodationsCount > 0
              ? 'Unterkünfte haben keinen Standort auf der Karte (Standort im Spot per Maps-Link oder Pin festlegen)'
              : 'Keine Unterkünfte für diesen Urlaub eingetragen'
            : accommodationPointsCount === 1
              ? 'Auf die Unterkunft fokussieren'
              : 'Auf die Unterkünfte fokussieren'
        "
        :icon="MAP_TOOL_ICONS.accommodation"
        label="Auf Unterkünfte fokussieren"
        @click="selectFocus(() => emit('fit-accommodations'))"
      />
      <DropdownMenuItem
        :disabled="allTripPhotosLoaded && !allTripPhotoPointsCount"
        :title="
          !allTripPhotosLoaded
            ? 'Fotos werden geladen...'
            : !allTripPhotoPointsCount
              ? 'Keine Fotos mit Standortinformationen im Urlaub hinterlegt'
              : allTripPhotoPointsCount === 1
                ? '1 Foto mit Standort auf der Karte anzeigen'
                : `${allTripPhotoPointsCount} Fotos mit Standort auf der Karte anzeigen`
        "
        :icon="MAP_TOOL_ICONS.photos"
        label="Alle Fotos mit Standort"
        @click="selectFocus(() => emit('focus-all-photos'))"
      />

      <Divider spacing="xs" />

      <DropdownMenuItem
        :disabled="!hasOwnPosition"
        :title="
          !hasOwnPosition
            ? 'Kein eigener Standort verfügbar'
            : 'Auf meinen aktuellen Standort zentrieren'
        "
        @click="selectFocus(() => emit('jump-my-location'))"
      >
        <span class="picker-item-emoji" aria-hidden="true">{{ userAvatar || '📍' }}</span>
        Zu meinem Standort springen
      </DropdownMenuItem>
      <DropdownMenuItem
        v-for="member in activeMembersWithPosition"
        :key="member.id"
        :title="`${member.username} teilt gerade den Standort`"
        @click="selectFocus(() => emit('jump-member-location', member.id))"
      >
        <span
          class="picker-item-emoji"
          :class="{ offline: !isMemberOnline(member.id) }"
          aria-hidden="true"
        >
          {{ member.avatar }}
          <span v-if="isMemberOnline(member.id)" class="online-dot" aria-hidden="true" />
        </span>
        Zu Standort von {{ member.username }} springen
      </DropdownMenuItem>

      <Divider spacing="xs" />

      <DropdownMenuItem
        :active="mapOrientationMode === 'north'"
        :icon="MAP_TOOL_ICONS.orientationNorth"
        label="Norden oben"
        @click="selectFocus(() => emit('set-orientation-mode', 'north'))"
      />
      <DropdownMenuItem
        :active="mapOrientationMode === 'heading'"
        :icon="MAP_TOOL_ICONS.orientationHeading"
        label="Fahrtrichtung oben"
        @click="selectFocus(() => emit('set-orientation-mode', 'heading'))"
      />
    </PickerMenu>
    <PickerMenu :open="shareMenuOpen" :style="shareMenuStyle" @close="shareMenuOpen = false">
      <DropdownMenuItem
        :active="locationSharing.activeDuration === 'off'"
        :icon="ACTION_ICONS.off"
        label="Nicht teilen"
        @click="chooseShareDuration('off')"
      />
      <DropdownMenuItem
        :active="locationSharing.activeDuration === 'day'"
        :icon="FORM_FIELD_ICONS.date"
        icon-group="formFields"
        label="Für einen Tag"
        @click="chooseShareDuration('day')"
      />
      <DropdownMenuItem
        :active="locationSharing.activeDuration === 'week'"
        :icon="FORM_FIELD_ICONS.period"
        icon-group="formFields"
        label="Für eine Woche"
        @click="chooseShareDuration('week')"
      />
      <DropdownMenuItem
        :active="locationSharing.activeDuration === 'forever'"
        :icon="ACTION_ICONS.forever"
        label="Dauerhaft"
        @click="chooseShareDuration('forever')"
      />
    </PickerMenu>
  </Teleport>

  <TrackRecordingWarningModal
    v-model="showTrackRecordingWarningModal"
    @confirm="startRecordingConfirmed"
  />
</template>

<style lang="scss" scoped>
.map-filter-dropdown {
  position: absolute;
  top: var(--fit-btn-top-inset, var(--fit-btn-inset));
  right: var(--fit-btn-right-inset, var(--fit-btn-inset));
  z-index: 1000;
}

.map-filter-dropdown :deep(.map-filter-btn) {
  position: relative;
  top: auto;
  right: auto;
  width: var(--fit-btn-size);
  height: var(--fit-btn-size);
  min-width: var(--fit-btn-size);
  min-height: var(--fit-btn-size);
}

.fit-btn {
  position: absolute;
  top: var(--fit-btn-top-inset, var(--fit-btn-inset));
  right: var(--fit-btn-right-inset, var(--fit-btn-inset));
  z-index: 1000;
  width: var(--fit-btn-size);
  height: var(--fit-btn-size);
  min-width: var(--fit-btn-size);
  min-height: var(--fit-btn-size);
}

.focus-btn {
  top: calc(var(--fit-btn-top-inset, var(--fit-btn-inset)) + var(--fit-btn-step));
}

.share-location-btn {
  top: calc(var(--fit-btn-top-inset, var(--fit-btn-inset)) + 2 * var(--fit-btn-step));
}

.record-btn {
  top: calc(var(--fit-btn-top-inset, var(--fit-btn-inset)) + 3 * var(--fit-btn-step));
}

@media (prefers-reduced-motion: reduce) {
  .fit-btn {
    transition: none !important;
    transform: none !important;
    translate: none !important;
  }
}

:global(.focus-picker-menu) {
  max-height: calc(100dvh - 80px);
  overflow-y: auto;
}

.picker-item-emoji {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  font-size: var(--font-size-lg);
  line-height: var(--line-height-none);
  flex-shrink: 0;
}

.picker-item-emoji.offline {
  filter: grayscale(1);
  opacity: 0.6;
}

.picker-item-emoji .online-dot {
  position: absolute;
  bottom: -2px;
  right: -2px;
  width: var(--space-2);
  height: var(--space-2);
  border-radius: var(--radius-full);
  background: var(--color-success);
  border: 2px solid var(--color-surface);
}

@container trip-map (min-width: 720px) {
  .fit-btn {
    font-size: var(--font-size-lg);
  }
}
</style>
