import { computed, ref, type ComputedRef, type Ref } from 'vue';
import type { PhotoSourceType, Trip, TripPhoto } from '../api/types';
import {
  GUEST_VISIBILITY_FILTER_LABELS,
  matchesGuestVisibilityFilter,
  type GuestVisibilityFilter,
} from '../utils/guestVisibility';
import { formatDate } from '../utils/dateFormat';

export type PhotoSortOrder = 'newest' | 'oldest';
export type PhotoDownloadFilter = 'all' | 'not_downloaded' | 'downloaded';
export type PhotoLikesFilter = 'all' | 'liked_by_me' | 'has_likes';

export interface PhotoAuthorOption {
  id: number;
  username: string;
  avatar: string;
}

export interface PhotoLocationOption {
  value: string;
  label: string;
  kind: 'spot' | 'idea' | 'exif';
}

export interface PhotoDayGroup {
  date: string;
  label: string;
  tripDayLabel: string | null;
  photos: TripPhoto[];
}

export interface ActivePhotoFilterChip {
  key: string;
  label: string;
  onRemove: () => void;
}

export const PHOTO_SOURCE_LABELS: Record<PhotoSourceType, string> = {
  album: 'Album',
  diary: 'Tagebuch',
  spots: 'Spots',
  schedule: 'Termine',
  notes: 'Notizen',
  ideas: 'Touren',
};

const MS_PER_DAY = 86_400_000;
const DAY_HEADING_FORMATTER = new Intl.DateTimeFormat('de-DE', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

function formatDayHeading(dateStr: string): string {
  const parsed = new Date(`${dateStr}T12:00:00`);

  if (Number.isNaN(parsed.getTime())) {
    return dateStr;
  }

  return DAY_HEADING_FORMATTER.format(parsed);
}

function computeTripDayLabel(dateStr: string, trip: Trip | null | undefined): string | null {
  if (!trip?.start_date) {
    return null;
  }

  const start = new Date(`${trip.start_date.slice(0, 10)}T12:00:00`);
  const current = new Date(`${dateStr}T12:00:00`);

  if (Number.isNaN(start.getTime()) || Number.isNaN(current.getTime())) {
    return null;
  }

  const diffDays = Math.round((current.getTime() - start.getTime()) / MS_PER_DAY);

  if (diffDays < 0) {
    return null;
  }

  if (trip.end_date) {
    const end = new Date(`${trip.end_date.slice(0, 10)}T12:00:00`);

    if (!Number.isNaN(end.getTime()) && current.getTime() > end.getTime()) {
      return null;
    }
  }

  return `Tag ${diffDays + 1}`;
}

function matchesLocation(photo: TripPhoto, filterValue: string): boolean {
  if (filterValue === 'all') {
    return true;
  }

  if (filterValue === 'none') {
    const hasLinkedPlace = photo.links.some(
      (link) => link.domain === 'spots' || link.domain === 'ideas'
    );
    return !photo.location_name && !hasLinkedPlace;
  }

  if (filterValue.startsWith('spot:')) {
    const spotId = Number(filterValue.slice('spot:'.length));
    return photo.links.some((link) => link.domain === 'spots' && link.entity_id === spotId);
  }

  if (filterValue.startsWith('idea:')) {
    const ideaId = Number(filterValue.slice('idea:'.length));
    return photo.links.some((link) => link.domain === 'ideas' && link.entity_id === ideaId);
  }

  if (filterValue.startsWith('exif:')) {
    const name = filterValue.slice('exif:'.length);
    return photo.location_name === name;
  }

  return true;
}

function matchesSource(photo: TripPhoto, sourceFilter: PhotoSourceType[]): boolean {
  if (sourceFilter.length === 0) {
    return true;
  }

  return sourceFilter.some((source) => {
    if (source === 'album') {
      return photo.source_type === 'album';
    }

    return photo.source_type === source || photo.links.some((link) => link.domain === source);
  });
}

function matchesSearch(photo: TripPhoto, query: string): boolean {
  if (!query) {
    return true;
  }

  const haystacks = [
    photo.caption ?? '',
    photo.original_name ?? '',
    photo.location_name ?? '',
    photo.uploader_username ?? '',
    ...photo.links.map((link) => link.title ?? ''),
  ];
  return haystacks.some((text) => text.toLowerCase().includes(query));
}

export interface UsePhotosFilterOptions {
  photos: Ref<TripPhoto[]> | ComputedRef<TripPhoto[]>;
  trip: Ref<Trip | null | undefined> | ComputedRef<Trip | null | undefined>;
  currentUserId: Ref<number | undefined> | ComputedRef<number | undefined>;
  isGuestView: Ref<boolean> | ComputedRef<boolean>;
}

export function usePhotosFilter(options: UsePhotosFilterOptions) {
  const searchQuery = ref('');
  const dateFrom = ref('');
  const dateTo = ref('');
  const authorFilter = ref('all');
  const locationFilter = ref('all');
  const downloadFilter = ref<PhotoDownloadFilter>('all');
  const sourceFilter = ref<PhotoSourceType[]>([]);
  const guestVisibilityFilter = ref<GuestVisibilityFilter>('all');
  const likesFilter = ref<PhotoLikesFilter>('all');
  const sortOrder = ref<PhotoSortOrder>('newest');

  const authorOptions = computed<PhotoAuthorOption[]>(() => {
    const byId = new Map<number, PhotoAuthorOption>();

    for (const photo of options.photos.value) {
      if (photo.uploaded_by == null || byId.has(photo.uploaded_by)) {
        continue;
      }

      byId.set(photo.uploaded_by, {
        id: photo.uploaded_by,
        username: photo.uploader_username || `Mitglied #${photo.uploaded_by}`,
        avatar: photo.uploader_avatar || '👤',
      });
    }

    return [...byId.values()].sort((a, b) =>
      a.username.localeCompare(b.username, 'de', { sensitivity: 'base' })
    );
  });

  const locationOptions = computed<PhotoLocationOption[]>(() => {
    const spots = new Map<string, PhotoLocationOption>();
    const ideas = new Map<string, PhotoLocationOption>();
    const exifNames = new Map<string, PhotoLocationOption>();

    for (const photo of options.photos.value) {
      if (photo.location_name) {
        const key = `exif:${photo.location_name}`;

        if (!exifNames.has(key)) {
          exifNames.set(key, { value: key, label: photo.location_name, kind: 'exif' });
        }
      }

      for (const link of photo.links) {
        if (link.domain === 'spots' && link.title) {
          const key = `spot:${link.entity_id}`;

          if (!spots.has(key)) {
            spots.set(key, { value: key, label: link.title, kind: 'spot' });
          }
        } else if (link.domain === 'ideas' && link.title) {
          const key = `idea:${link.entity_id}`;

          if (!ideas.has(key)) {
            ideas.set(key, { value: key, label: link.title, kind: 'idea' });
          }
        }
      }
    }

    const byLabel = (a: PhotoLocationOption, b: PhotoLocationOption) =>
      a.label.localeCompare(b.label, 'de', { sensitivity: 'base' });

    return [
      ...[...spots.values()].sort(byLabel),
      ...[...ideas.values()].sort(byLabel),
      ...[...exifNames.values()].sort(byLabel),
    ];
  });

  const filteredPhotos = computed<TripPhoto[]>(() => {
    const query = searchQuery.value.trim().toLowerCase();
    const myId = options.currentUserId.value;
    const isGuest = options.isGuestView.value;

    const list = options.photos.value.filter((photo) => {
      if (dateFrom.value && photo.effective_date < dateFrom.value) {
        return false;
      }

      if (dateTo.value && photo.effective_date > dateTo.value) {
        return false;
      }

      if (authorFilter.value !== 'all') {
        if (authorFilter.value === 'mine') {
          if (!isGuest && photo.uploaded_by !== myId) {
            return false;
          }
        } else if (authorFilter.value === 'others') {
          if (!isGuest && photo.uploaded_by === myId) {
            return false;
          }
        } else if (String(photo.uploaded_by) !== authorFilter.value) {
          return false;
        }
      }

      if (!matchesLocation(photo, locationFilter.value)) {
        return false;
      }

      if (!isGuest && downloadFilter.value !== 'all') {
        if (downloadFilter.value === 'downloaded' && !photo.downloaded) {
          return false;
        }

        if (downloadFilter.value === 'not_downloaded' && photo.downloaded) {
          return false;
        }
      }

      if (!matchesSource(photo, sourceFilter.value)) {
        return false;
      }

      if (
        !isGuest &&
        !matchesGuestVisibilityFilter(photo.guest_visible, guestVisibilityFilter.value)
      ) {
        return false;
      }

      if (likesFilter.value === 'liked_by_me' && !photo.liked) {
        return false;
      }

      if (likesFilter.value === 'has_likes' && photo.like_count <= 0) {
        return false;
      }

      return matchesSearch(photo, query);
    });

    const dir = sortOrder.value === 'newest' ? -1 : 1;
    return [...list].sort((left, right) => {
      const tsCmp = left.effective_timestamp.localeCompare(right.effective_timestamp);
      return tsCmp !== 0 ? tsCmp * dir : (left.id - right.id) * dir;
    });
  });

  const dayGroups = computed<PhotoDayGroup[]>(() => {
    const groupsMap = new Map<string, TripPhoto[]>();

    for (const photo of filteredPhotos.value) {
      const dateKey = photo.effective_date || 'unbekannt';
      const bucket = groupsMap.get(dateKey);

      if (bucket) {
        bucket.push(photo);
      } else {
        groupsMap.set(dateKey, [photo]);
      }
    }

    const dir = sortOrder.value === 'newest' ? -1 : 1;
    const sortedDates = [...groupsMap.keys()].sort((a, b) => a.localeCompare(b) * dir);

    return sortedDates.map((date) => ({
      date,
      label: formatDayHeading(date),
      tripDayLabel: computeTripDayLabel(date, options.trip.value),
      photos: groupsMap.get(date) ?? [],
    }));
  });

  const activeFilterCount = computed(() => {
    let count = 0;

    if (dateFrom.value || dateTo.value) {
      count += 1;
    }

    if (authorFilter.value !== 'all') {
      count += 1;
    }

    if (locationFilter.value !== 'all') {
      count += 1;
    }

    if (!options.isGuestView.value && downloadFilter.value !== 'all') {
      count += 1;
    }

    count += sourceFilter.value.length;

    if (!options.isGuestView.value && guestVisibilityFilter.value !== 'all') {
      count += 1;
    }

    if (likesFilter.value !== 'all') {
      count += 1;
    }

    return count;
  });

  const activeFilterChips = computed<ActivePhotoFilterChip[]>(() => {
    const chips: ActivePhotoFilterChip[] = [];

    if (dateFrom.value || dateTo.value) {
      const fromText = dateFrom.value ? formatDate(dateFrom.value, { includeYear: false }) : '…';
      const toText = dateTo.value ? formatDate(dateTo.value, { includeYear: false }) : '…';
      chips.push({
        key: 'date',
        label: `Zeitraum: ${fromText} – ${toText}`,
        onRemove: () => {
          dateFrom.value = '';
          dateTo.value = '';
        },
      });
    }

    if (authorFilter.value !== 'all') {
      let label = 'Autor:in';

      if (authorFilter.value === 'mine') {
        label = 'Meine Fotos';
      } else if (authorFilter.value === 'others') {
        label = 'Von anderen';
      } else {
        const match = authorOptions.value.find((opt) => String(opt.id) === authorFilter.value);
        label = match ? `${match.avatar} ${match.username}` : `Autor #${authorFilter.value}`;
      }

      chips.push({
        key: 'author',
        label,
        onRemove: () => {
          authorFilter.value = 'all';
        },
      });
    }

    if (locationFilter.value !== 'all') {
      const match = locationOptions.value.find((opt) => opt.value === locationFilter.value);
      const label =
        locationFilter.value === 'none' ? 'Ohne Ort' : (match?.label ?? locationFilter.value);
      chips.push({
        key: 'location',
        label: `Ort: ${label}`,
        onRemove: () => {
          locationFilter.value = 'all';
        },
      });
    }

    if (!options.isGuestView.value && downloadFilter.value !== 'all') {
      chips.push({
        key: 'download',
        label:
          downloadFilter.value === 'downloaded' ? 'Heruntergeladen' : 'Noch nicht heruntergeladen',
        onRemove: () => {
          downloadFilter.value = 'all';
        },
      });
    }

    for (const source of sourceFilter.value) {
      chips.push({
        key: `source-${source}`,
        label: `Quelle: ${PHOTO_SOURCE_LABELS[source]}`,
        onRemove: () => {
          sourceFilter.value = sourceFilter.value.filter((item) => item !== source);
        },
      });
    }

    if (!options.isGuestView.value && guestVisibilityFilter.value !== 'all') {
      chips.push({
        key: 'guestVisibility',
        label: GUEST_VISIBILITY_FILTER_LABELS[guestVisibilityFilter.value],
        onRemove: () => {
          guestVisibilityFilter.value = 'all';
        },
      });
    }

    if (likesFilter.value !== 'all') {
      chips.push({
        key: 'likes',
        label: likesFilter.value === 'liked_by_me' ? 'Von mir geliked' : 'Mit Likes',
        onRemove: () => {
          likesFilter.value = 'all';
        },
      });
    }

    return chips;
  });

  function resetFilters() {
    searchQuery.value = '';
    dateFrom.value = '';
    dateTo.value = '';
    authorFilter.value = 'all';
    locationFilter.value = 'all';
    downloadFilter.value = 'all';
    sourceFilter.value = [];
    guestVisibilityFilter.value = 'all';
    likesFilter.value = 'all';
  }

  return {
    searchQuery,
    dateFrom,
    dateTo,
    authorFilter,
    locationFilter,
    downloadFilter,
    sourceFilter,
    guestVisibilityFilter,
    likesFilter,
    sortOrder,
    authorOptions,
    locationOptions,
    filteredPhotos,
    dayGroups,
    activeFilterCount,
    activeFilterChips,
    resetFilters,
  };
}
