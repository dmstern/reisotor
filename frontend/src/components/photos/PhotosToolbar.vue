<script setup lang="ts">
import { computed } from 'vue';
import type { PhotoSourceType } from '../../api/types';
import type {
  ActivePhotoFilterChip,
  PhotoAuthorOption,
  PhotoDownloadFilter,
  PhotoLikesFilter,
  PhotoLocationOption,
  PhotoSortOrder,
} from '../../composables/usePhotosFilter';
import { PHOTO_SOURCE_LABELS } from '../../composables/usePhotosFilter';
import type { GuestVisibilityFilter } from '../../utils/guestVisibility';
import { GUEST_VISIBILITY_FILTER_LABELS } from '../../utils/guestVisibility';
import { ACTION_ICONS } from '../../utils/actionIcons';
import { FORM_FIELD_ICONS } from '../../utils/formFieldIcons';
import { SECTION_ICON_DEFS } from '../../utils/sectionIcons';
import AppIcon from '../AppIcon.vue';
import FilterDropdownMenu, { type FilterDropdownSection } from '../FilterDropdownMenu.vue';
import SegmentedToggle from '../SegmentedToggle.vue';
import Badge from '../primitives/Badge.vue';
import Button from '../primitives/Button.vue';
import IconButton from '../primitives/IconButton.vue';
import Input from '../primitives/Input.vue';

const props = defineProps<{
  searchQuery: string;
  dateFrom: string;
  dateTo: string;
  authorFilter: string;
  locationFilter: string;
  downloadFilter: PhotoDownloadFilter;
  sourceFilter: PhotoSourceType[];
  guestVisibilityFilter: GuestVisibilityFilter;
  likesFilter: PhotoLikesFilter;
  sortOrder: PhotoSortOrder;
  authorOptions: PhotoAuthorOption[];
  locationOptions: PhotoLocationOption[];
  activeFilterCount: number;
  activeFilterChips: ActivePhotoFilterChip[];
  filteredCount: number;
  totalCount: number;
  isGuestView: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:searchQuery', value: string): void;
  (e: 'update:dateFrom', value: string): void;
  (e: 'update:dateTo', value: string): void;
  (e: 'update:authorFilter', value: string): void;
  (e: 'update:locationFilter', value: string): void;
  (e: 'update:downloadFilter', value: PhotoDownloadFilter): void;
  (e: 'update:sourceFilter', value: PhotoSourceType[]): void;
  (e: 'update:guestVisibilityFilter', value: GuestVisibilityFilter): void;
  (e: 'update:likesFilter', value: PhotoLikesFilter): void;
  (e: 'update:sortOrder', value: PhotoSortOrder): void;
  (e: 'reset'): void;
}>();

const SORT_OPTIONS = [
  { value: 'newest', label: 'Neueste' },
  { value: 'oldest', label: 'Chronologisch' },
];

const SOURCE_OPTIONS = computed<{ value: PhotoSourceType; label: string }[]>(() => {
  const base: { value: PhotoSourceType; label: string }[] = [
    { value: 'album', label: PHOTO_SOURCE_LABELS.album },
    { value: 'diary', label: PHOTO_SOURCE_LABELS.diary },
    { value: 'spots', label: PHOTO_SOURCE_LABELS.spots },
  ];

  if (!props.isGuestView) {
    base.push(
      { value: 'schedule', label: PHOTO_SOURCE_LABELS.schedule },
      { value: 'notes', label: PHOTO_SOURCE_LABELS.notes }
    );
  }

  base.push({ value: 'ideas', label: PHOTO_SOURCE_LABELS.ideas });
  return base;
});

const authorHint = computed(() => {
  if (props.authorFilter === 'all') {
    return 'Alle';
  }

  if (props.authorFilter === 'mine') {
    return 'Meine';
  }

  if (props.authorFilter === 'others') {
    return 'Andere';
  }

  return (
    props.authorOptions.find((opt) => String(opt.id) === props.authorFilter)?.username ?? 'Filter'
  );
});

const locationHint = computed(() => {
  if (props.locationFilter === 'all') {
    return 'Alle';
  }

  if (props.locationFilter === 'none') {
    return 'Ohne Ort';
  }

  return (
    props.locationOptions.find((opt) => opt.value === props.locationFilter)?.label ?? 'Ausgewählt'
  );
});

function locationOptionIcon(kind: PhotoLocationOption['kind']) {
  if (kind === 'idea') {
    return SECTION_ICON_DEFS.excursions;
  }

  if (kind === 'spot') {
    return SECTION_ICON_DEFS.map;
  }

  return FORM_FIELD_ICONS.location;
}

const downloadHint = computed(() => {
  if (props.downloadFilter === 'all') {
    return 'Alle';
  }

  if (props.downloadFilter === 'downloaded') {
    return 'Geladen';
  }

  return 'Neu';
});

const likesHint = computed(() => {
  if (props.likesFilter === 'all') {
    return 'Alle';
  }

  if (props.likesFilter === 'liked_by_me') {
    return 'Geliked';
  }

  return 'Mit Likes';
});

const filterSections = computed<FilterDropdownSection[]>(() => {
  const sections: FilterDropdownSection[] = [
    {
      key: 'author',
      title: 'Autor:in',
      icon: FORM_FIELD_ICONS.person,
      iconGroup: 'formFields',
      mode: 'single',
      hint: authorHint.value,
      hintActive: props.authorFilter !== 'all',
      activeCount: props.authorFilter !== 'all' ? 1 : 0,
      options: [
        { value: 'all', label: 'Alle', selected: props.authorFilter === 'all' },
        ...(!props.isGuestView
          ? [
              { value: 'mine', label: 'Meine Fotos', selected: props.authorFilter === 'mine' },
              {
                value: 'others',
                label: 'Von anderen (nicht meine)',
                selected: props.authorFilter === 'others',
              },
            ]
          : []),
        ...props.authorOptions.map((opt) => ({
          value: String(opt.id),
          label: opt.username,
          selected: props.authorFilter === String(opt.id),
        })),
      ],
    },
    {
      key: 'location',
      title: 'Ort',
      icon: FORM_FIELD_ICONS.location,
      iconGroup: 'formFields',
      mode: 'single',
      hint: locationHint.value,
      hintActive: props.locationFilter !== 'all',
      activeCount: props.locationFilter !== 'all' ? 1 : 0,
      options: [
        { value: 'all', label: 'Alle Orte', selected: props.locationFilter === 'all' },
        ...props.locationOptions.map((opt) => ({
          value: opt.value,
          label: opt.label,
          icon: locationOptionIcon(opt.kind),
          iconGroup: (opt.kind === 'exif' ? 'formFields' : 'navigation') as
            'formFields' | 'navigation',
          selected: props.locationFilter === opt.value,
        })),
        { value: 'none', label: 'Ohne Ort', selected: props.locationFilter === 'none' },
      ],
    },
  ];

  if (!props.isGuestView) {
    sections.push({
      key: 'download',
      title: 'Download-Status',
      icon: ACTION_ICONS.download,
      mode: 'single',
      hint: downloadHint.value,
      hintActive: props.downloadFilter !== 'all',
      activeCount: props.downloadFilter !== 'all' ? 1 : 0,
      options: [
        { value: 'all', label: 'Alle', selected: props.downloadFilter === 'all' },
        {
          value: 'not_downloaded',
          label: 'Noch nicht heruntergeladen',
          selected: props.downloadFilter === 'not_downloaded',
        },
        {
          value: 'downloaded',
          label: 'Heruntergeladen',
          icon: ACTION_ICONS.done,
          iconGroup: 'actions',
          selected: props.downloadFilter === 'downloaded',
        },
      ],
    });
  }

  sections.push({
    key: 'source',
    title: 'Quelle / Objekt-Typ',
    icon: ACTION_ICONS.filter,
    mode: 'multi',
    activeCount: props.sourceFilter.length,
    options: SOURCE_OPTIONS.value.map((opt) => ({
      value: opt.value,
      label: opt.label,
      selected: props.sourceFilter.includes(opt.value),
    })),
  });

  if (!props.isGuestView) {
    sections.push({
      key: 'guestVisibility',
      title: 'Gast-Sichtbarkeit',
      icon: ACTION_ICONS.guestVisible,
      mode: 'single',
      hint: GUEST_VISIBILITY_FILTER_LABELS[props.guestVisibilityFilter],
      hintActive: props.guestVisibilityFilter !== 'all',
      activeCount: props.guestVisibilityFilter !== 'all' ? 1 : 0,
      options: [
        {
          value: 'all',
          label: GUEST_VISIBILITY_FILTER_LABELS.all,
          selected: props.guestVisibilityFilter === 'all',
        },
        {
          value: 'guests',
          label: GUEST_VISIBILITY_FILTER_LABELS.guests,
          icon: ACTION_ICONS.guestVisible,
          iconGroup: 'actions',
          selected: props.guestVisibilityFilter === 'guests',
        },
        {
          value: 'group',
          label: GUEST_VISIBILITY_FILTER_LABELS.group,
          icon: ACTION_ICONS.guestHidden,
          iconGroup: 'actions',
          selected: props.guestVisibilityFilter === 'group',
        },
      ],
    });
  }

  sections.push({
    key: 'likes',
    title: 'Likes / Favoriten',
    icon: ACTION_ICONS.liked,
    mode: 'single',
    hint: likesHint.value,
    hintActive: props.likesFilter !== 'all',
    activeCount: props.likesFilter !== 'all' ? 1 : 0,
    options: [
      { value: 'all', label: 'Alle', selected: props.likesFilter === 'all' },
      {
        value: 'liked_by_me',
        label: 'Von mir geliked',
        icon: ACTION_ICONS.liked,
        iconGroup: 'actions',
        selected: props.likesFilter === 'liked_by_me',
      },
      {
        value: 'has_likes',
        label: 'Mit Likes',
        icon: ACTION_ICONS.sortLikes,
        iconGroup: 'actions',
        selected: props.likesFilter === 'has_likes',
      },
    ],
  });

  return sections;
});

function onFilterSelect(payload: { sectionKey: string; value: string }) {
  if (payload.sectionKey === 'author') {
    emit('update:authorFilter', payload.value);
    return;
  }

  if (payload.sectionKey === 'location') {
    emit('update:locationFilter', payload.value);
    return;
  }

  if (payload.sectionKey === 'download') {
    emit('update:downloadFilter', payload.value as PhotoDownloadFilter);
    return;
  }

  if (payload.sectionKey === 'source') {
    const src = payload.value as PhotoSourceType;
    const current = [...props.sourceFilter];
    const idx = current.indexOf(src);

    if (idx >= 0) {
      current.splice(idx, 1);
    } else {
      current.push(src);
    }

    emit('update:sourceFilter', current);
    return;
  }

  if (payload.sectionKey === 'guestVisibility') {
    const next: GuestVisibilityFilter =
      payload.value === 'guests' || payload.value === 'group' ? payload.value : 'all';
    emit('update:guestVisibilityFilter', next);
    return;
  }

  if (payload.sectionKey === 'likes') {
    emit('update:likesFilter', payload.value as PhotoLikesFilter);
  }
}

const hasActiveFilterOrSearch = computed(
  () => props.activeFilterCount > 0 || props.searchQuery.trim().length > 0
);
</script>

<template>
  <div class="photos-toolbar">
    <div class="toolbar-main">
      <div class="search-wrap">
        <AppIcon :icon="ACTION_ICONS.search" :size="15" group="actions" class="search-icon" />
        <Input
          :model-value="searchQuery"
          type="search"
          shape="pill"
          class="search-input"
          placeholder="Fotos, Orte, Autor:innen suchen…"
          aria-label="Fotos suchen"
          @update:model-value="emit('update:searchQuery', $event)"
        />
        <IconButton
          v-if="searchQuery"
          variant="ghost"
          size="xs"
          :icon="ACTION_ICONS.close"
          class="search-clear-btn"
          title="Suche löschen"
          aria-label="Suche löschen"
          @click="emit('update:searchQuery', '')"
        />
      </div>

      <FilterDropdownMenu
        :sections="filterSections"
        :active-count="activeFilterCount"
        label="Fotos filtern"
        reset-label="Alle Filter zurücksetzen"
        wide
        @select="onFilterSelect"
        @reset="emit('reset')"
      >
        <template #header>
          <div class="date-filter-box">
            <div class="date-filter-head">
              <span class="date-filter-title">
                <AppIcon :icon="FORM_FIELD_ICONS.date" :size="13" group="formFields" />
                Zeitraum
              </span>
              <Button
                v-if="dateFrom || dateTo"
                variant="ghost"
                size="xs"
                class="date-clear-btn"
                @click="
                  emit('update:dateFrom', '');
                  emit('update:dateTo', '');
                "
              >
                Leeren
              </Button>
            </div>
            <div class="date-filter-inputs">
              <Input
                :model-value="dateFrom"
                type="date"
                size="sm"
                aria-label="Datum von"
                @update:model-value="emit('update:dateFrom', $event)"
              />
              <span class="date-sep" aria-hidden="true">–</span>
              <Input
                :model-value="dateTo"
                type="date"
                size="sm"
                aria-label="Datum bis"
                @update:model-value="emit('update:dateTo', $event)"
              />
            </div>
          </div>
        </template>
      </FilterDropdownMenu>

      <SegmentedToggle
        class="sort-toggle"
        :model-value="sortOrder"
        :options="SORT_OPTIONS"
        size="sm"
        aria-label="Sortierung"
        @update:model-value="emit('update:sortOrder', $event as PhotoSortOrder)"
      />
    </div>

    <div v-if="hasActiveFilterOrSearch" class="active-chips">
      <Badge
        v-for="chip in activeFilterChips"
        :key="chip.key"
        variant="primary"
        closable
        :close-aria-label="`Filter ${chip.label} entfernen`"
        @close="chip.onRemove()"
      >
        {{ chip.label }}
      </Badge>
      <Button
        variant="ghost"
        size="xs"
        :icon="ACTION_ICONS.refresh"
        class="reset-all-btn"
        @click="emit('reset')"
      >
        Zurücksetzen
      </Button>
      <span class="result-count">{{ filteredCount }} von {{ totalCount }}</span>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.photos-toolbar {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  padding: var(--space-sm);
  background: var(--color-primary-tint);
  border-radius: var(--radius-md-squircle);
  corner-shape: squircle;
  margin-bottom: var(--space-lg);
}

.toolbar-main {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  flex-wrap: wrap;
}

.search-wrap {
  position: relative;
  flex: 1 1 220px;
  min-width: 0;
  display: flex;
  align-items: center;
}

.search-icon {
  position: absolute;
  left: 12px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--color-text-muted);
  pointer-events: none;
  z-index: 1;
}

.search-wrap .search-input {
  width: 100%;
  padding: 0 36px 0 38px;
  font-size: var(--font-size-sm);
}

.search-clear-btn {
  position: absolute;
  right: 8px;
  top: 0;
  bottom: 0;
  margin-block: auto;
  color: var(--color-text-muted);
  z-index: 1;
}

.sort-toggle {
  flex-shrink: 0;
}

.active-chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-xs);
}

.reset-all-btn {
  color: var(--color-text-muted);
}

.result-count {
  margin-left: auto;
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  font-variant-numeric: tabular-nums;
}

.date-filter-box {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  padding: var(--space-1) var(--space-sm) var(--space-sm);
  @include divider-engraved('bottom');
  margin-bottom: var(--space-sm);
}

.date-filter-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-xs);
}

.date-filter-title {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1-5);
  font-size: var(--font-size-xs);
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--color-text-muted);
}

.date-clear-btn {
  font-size: var(--font-size-xs);
}

.date-filter-inputs {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: var(--space-xs);
}

.date-sep {
  color: var(--color-text-muted);
  font-size: var(--font-size-xs);
}

@include container-app-main-down('tablet-sm') {
  .sort-toggle {
    width: 100%;
  }

  .result-count {
    margin-left: 0;
  }
}
</style>
