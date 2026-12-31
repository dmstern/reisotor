import { computed, onMounted, onUnmounted, ref, watch, type Ref } from 'vue';
import { api } from '../api/client';
import type {
  Attachment,
  DiaryEntry,
  Excursion,
  Note,
  ScheduleItem,
  Spot,
  TripPhoto,
  User,
} from '../api/types';
import { useTripStore } from '../stores/trip';
import { useSpotsStore } from '../stores/spots';
import { useExcursionsStore } from '../stores/excursions';
import { usePhotosStore } from '../stores/photos';
import { useLiveSyncStore, type LiveDomain } from '../stores/liveSync';
import { useToast } from './useToast';
import { parseRouteGeometry } from '../utils/mapRoute';
import { createLatestWinsSaveQueue } from '../utils/richTextChecklist';
import { computeBoardLayout, normalizeBoardItems, type BoardItem } from '../utils/tripBoardLayout';

export interface UseTripBoardDataOptions {
  tripId: number;
  schedule?: Ref<ScheduleItem[]>;
  diaryEntries?: Ref<DiaryEntry[]>;
  notes?: Ref<Note[]>;
  users?: Ref<User[]>;
}

type InlineEntity = Spot | Excursion | DiaryEntry | ScheduleItem | Note | TripPhoto;

const HIGHLIGHT_DURATION_MS = 12_000;
const BOARD_LIVE_DOMAINS: LiveDomain[] = ['spots', 'ideas', 'diary', 'schedule', 'notes', 'photos'];

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Wandelt eingegebenen Klartext in minimales HTML für Rich-Text-Felder um. */
function plainTextToHtml(value: string): string {
  const normalized = value.replace(/\r\n?/g, '\n');
  const paragraphs = normalized.split(/\n{2,}/);
  return paragraphs
    .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, '<br>')}</p>`)
    .join('');
}

function sanitizeDiaryEntry(updated: DiaryEntry): DiaryEntry {
  return {
    ...updated,
    images: Array.isArray(updated.images) ? updated.images : [],
    excursion_ids: Array.isArray(updated.excursion_ids) ? updated.excursion_ids : [],
    spot_ids: Array.isArray(updated.spot_ids) ? updated.spot_ids : [],
    editor_ids: Array.isArray(updated.editor_ids) ? updated.editor_ids : [],
  };
}

function buildSpotPayload(spot: Spot) {
  return {
    trip_id: spot.trip_id,
    title: spot.title,
    image_url: spot.image_url ?? undefined,
    category: spot.category ?? undefined,
    note: spot.note ?? undefined,
    note_format: spot.note_format ?? 'html',
    maps_link: spot.maps_link ?? undefined,
    lat: spot.lat ?? undefined,
    lng: spot.lng ?? undefined,
    is_home: Boolean(spot.is_home),
    address: spot.address ?? undefined,
    start_date: spot.start_date ?? undefined,
    end_date: spot.end_date ?? undefined,
    checkin: spot.checkin ?? undefined,
    checkout: spot.checkout ?? undefined,
    contact: spot.contact ?? undefined,
    amount: spot.amount ?? undefined,
    paid_by_user_id: spot.paid_by_user_id ?? undefined,
    dates: spot.dates?.map((entry) => ({ date: entry.date, done: entry.done })),
    done: Boolean(spot.done),
    vegan: spot.vegan ?? null,
    wheelchair: spot.wheelchair ?? null,
    guest_visible: Boolean(spot.guest_visible),
  };
}

function buildExcursionPayload(excursion: Excursion) {
  return {
    title: excursion.title,
    image_url: excursion.image_url ?? undefined,
    note: excursion.note ?? undefined,
    note_format: excursion.note_format ?? 'html',
    date: excursion.date ?? undefined,
    spot_ids: excursion.spot_ids,
    legs: excursion.legs,
    role: excursion.role,
    transport_type: excursion.transport_type,
    departure_time: excursion.departure_time,
    arrival_time: excursion.arrival_time,
    checkin_info: excursion.checkin_info,
    amount: excursion.amount,
    paid_by_user_id: excursion.paid_by_user_id,
    luggage: excursion.luggage,
    seat: excursion.seat,
    ticket_link: excursion.ticket_link,
    done: Boolean(excursion.done),
    guest_visible: Boolean(excursion.guest_visible),
  };
}

function buildDiaryPayload(entry: DiaryEntry) {
  return {
    title: entry.title ?? undefined,
    content: entry.content ?? '',
    content_format: entry.content_format || 'html',
    images: Array.isArray(entry.images) ? entry.images : [],
    excursion_ids: Array.isArray(entry.excursion_ids) ? entry.excursion_ids : [],
    spot_ids: Array.isArray(entry.spot_ids) ? entry.spot_ids : [],
    date: entry.date,
    guest_visible: Boolean(entry.guest_visible),
    is_draft: Boolean(entry.is_draft),
  };
}

function buildSchedulePayload(item: ScheduleItem) {
  return {
    trip_id: item.trip_id,
    date: item.date,
    end_date: item.end_date ?? null,
    time: item.time ?? undefined,
    end_time: item.end_time ?? undefined,
    title: item.title,
    note: item.note ?? undefined,
    location: item.location ?? undefined,
    maps_link: item.maps_link ?? undefined,
    lat: item.lat ?? undefined,
    lng: item.lng ?? undefined,
    spot_id: item.spot_id ?? null,
    idea_id: item.idea_id ?? null,
    auto_created: item.auto_created ?? null,
    user_modified: item.user_modified ?? null,
    done: item.done ?? null,
  };
}

export function useTripBoardData(options: UseTripBoardDataOptions) {
  const tripStore = useTripStore();
  const spotsStore = useSpotsStore();
  const excursionsStore = useExcursionsStore();
  const photosStore = usePhotosStore();
  const liveSync = useLiveSyncStore();
  const { showToast } = useToast();
  const tripId = options.tripId;

  const isGuest = computed(() => tripStore.isGuestView);

  const internalSchedule = ref<ScheduleItem[]>([]);
  const internalNotes = ref<Note[]>([]);
  const internalDiary = ref<DiaryEntry[]>([]);
  const internalUsers = ref<User[]>([]);
  const scheduleItems = options.schedule ?? internalSchedule;
  const notes = options.notes ?? internalNotes;
  const diaryEntries = options.diaryEntries ?? internalDiary;
  const users = options.users ?? internalUsers;

  const attachments = ref<Attachment[]>([]);
  const highlightedKeys = ref<Set<string>>(new Set());
  const highlightTimers = new Map<string, ReturnType<typeof setTimeout>>();
  let attachmentLoadSeq = 0;
  let disposed = false;
  const cleanups: (() => void)[] = [];

  async function loadAttachments() {
    const seq = ++attachmentLoadSeq;

    if (isGuest.value || !tripId) {
      attachments.value = [];
      return;
    }

    try {
      const res = await api.get<Attachment[]>(`/attachments?trip_id=${tripId}`);

      if (seq !== attachmentLoadSeq || disposed || isGuest.value) {
        return;
      }

      attachments.value = Array.isArray(res) ? res : [];
    } catch {
      if (seq === attachmentLoadSeq && !disposed) {
        attachments.value = [];
      }
    }
  }

  async function loadInternalSchedule() {
    if (options.schedule || isGuest.value || !tripId) {
      return;
    }

    try {
      const res = await api.get<ScheduleItem[]>(`/schedule?trip_id=${tripId}`);

      if (!disposed) {
        internalSchedule.value = Array.isArray(res) ? res : [];
      }
    } catch {
      // offline / ignorable
    }
  }

  async function loadInternalNotes() {
    if (options.notes || isGuest.value || !tripId) {
      return;
    }

    try {
      const res = await api.get<Note[]>(`/notes?trip_id=${tripId}`);

      if (!disposed) {
        internalNotes.value = Array.isArray(res) ? res : [];
      }
    } catch {
      // offline / ignorable
    }
  }

  async function loadInternalDiary() {
    if (options.diaryEntries || !tripId) {
      return;
    }

    try {
      const res = await api.get<DiaryEntry[]>(`/diary?trip_id=${tripId}`);

      if (!disposed) {
        internalDiary.value = Array.isArray(res) ? res : [];
      }
    } catch {
      // offline / ignorable
    }
  }

  async function loadInternalUsers() {
    if (options.users || isGuest.value || !tripId) {
      return;
    }

    try {
      const res = await api.get<User[]>(`/trips/${tripId}/members`);

      if (!disposed) {
        internalUsers.value = Array.isArray(res) ? res : [];
      }
    } catch {
      // offline / ignorable
    }
  }

  const routeGeometryByExcursion = computed(() => {
    const map = new Map<number, [number, number][]>();

    for (const excursion of excursionsStore.excursions) {
      const points: [number, number][] = [];

      for (const leg of excursion.legs ?? []) {
        const parsed = parseRouteGeometry(leg.route_geometry);

        if (!parsed) {
          continue;
        }

        for (const point of parsed) {
          const prev = points[points.length - 1];

          if (!prev || prev[0] !== point[0] || prev[1] !== point[1]) {
            points.push(point);
          }
        }
      }

      if (points.length >= 2) {
        map.set(excursion.id, points);
      }
    }

    return map;
  });

  const items = computed<BoardItem[]>(() =>
    normalizeBoardItems({
      tripId,
      isGuest: isGuest.value,
      spots: spotsStore.spots,
      excursions: excursionsStore.excursions,
      diaryEntries: diaryEntries.value,
      scheduleItems: scheduleItems.value,
      notes: notes.value,
      photos: photosStore.photos,
      attachments: attachments.value,
      routeGeometryByExcursion: routeGeometryByExcursion.value,
    })
  );

  const layout = computed(() =>
    computeBoardLayout(items.value, {
      tripStartDate: tripStore.currentTrip?.start_date ?? null,
      tripEndDate: tripStore.currentTrip?.end_date ?? null,
    })
  );

  // --- LiveSync: neue/geänderte IDs der sechs Board-Domänen hervorheben ---
  function addHighlight(domain: LiveDomain, id: number) {
    if (id == null) {
      return;
    }

    const key = `${domain}:${id}`;
    const next = new Set(highlightedKeys.value);
    next.add(key);
    highlightedKeys.value = next;
    const existingTimer = highlightTimers.get(key);

    if (existingTimer) {
      clearTimeout(existingTimer);
    }

    const timer = setTimeout(() => {
      highlightTimers.delete(key);
      const after = new Set(highlightedKeys.value);
      after.delete(key);
      highlightedKeys.value = after;
    }, HIGHLIGHT_DURATION_MS);
    highlightTimers.set(key, timer);
  }

  function captureSeen(domain: LiveDomain) {
    if (isGuest.value && (domain === 'schedule' || domain === 'notes')) {
      return;
    }

    for (const id of liveSync.markSeen(domain)) {
      addHighlight(domain, id);
    }
  }

  function isHighlighted(item: BoardItem): boolean {
    return highlightedKeys.value.has(`${item.domain}:${item.entityId}`);
  }

  // --- Inline-Edit-Persistenz (optimistisch, pro Entität serialisiert/gecoalesct) ---
  const inlineSaveQueue = createLatestWinsSaveQueue<InlineEntity>();

  function getRawEntity(kind: BoardItem['kind'], entityId: number): InlineEntity | null {
    switch (kind) {
      case 'spot':
        return spotsStore.spots.find((spot) => spot.id === entityId) ?? null;
      case 'excursion':
        return excursionsStore.excursions.find((item) => item.id === entityId) ?? null;
      case 'diary':
        return diaryEntries.value.find((entry) => entry.id === entityId) ?? null;
      case 'schedule':
        return scheduleItems.value.find((item) => item.id === entityId) ?? null;
      case 'note':
        return notes.value.find((note) => note.id === entityId) ?? null;
      case 'photo':
        return photosStore.photos.find((photo) => photo.id === entityId) ?? null;
    }
  }

  function replaceRawEntity(kind: BoardItem['kind'], updated: InlineEntity) {
    switch (kind) {
      case 'spot':
        spotsStore.spots = spotsStore.spots.map((spot) =>
          spot.id === updated.id ? (updated as Spot) : spot
        );
        break;
      case 'excursion':
        excursionsStore.excursions = excursionsStore.excursions.map((item) =>
          item.id === updated.id ? (updated as Excursion) : item
        );
        break;
      case 'diary':
        diaryEntries.value = diaryEntries.value.map((entry) =>
          entry.id === updated.id ? sanitizeDiaryEntry(updated as DiaryEntry) : entry
        );
        break;
      case 'schedule':
        scheduleItems.value = scheduleItems.value.map((item) =>
          item.id === updated.id ? (updated as ScheduleItem) : item
        );
        break;
      case 'note':
        notes.value = notes.value.map((note) =>
          note.id === updated.id ? (updated as Note) : note
        );
        break;
      case 'photo':
        photosStore.photos = photosStore.photos.map((photo) =>
          photo.id === updated.id ? (updated as TripPhoto) : photo
        );
        break;
    }
  }

  function applyInlineField(
    item: BoardItem,
    field: 'title' | 'text',
    value: string
  ): InlineEntity | null {
    const raw = getRawEntity(item.kind, item.entityId);

    if (!raw) {
      return null;
    }

    const trimmed = field === 'title' ? value.trim() : value;

    if (field === 'title' && !trimmed) {
      return null;
    }

    const textHtml = plainTextToHtml(value);

    switch (item.kind) {
      case 'spot': {
        const spot = raw as Spot;
        return field === 'title'
          ? { ...spot, title: trimmed }
          : { ...spot, note: value.trim() ? textHtml : null, note_format: 'html' };
      }

      case 'excursion': {
        const excursion = raw as Excursion;
        return field === 'title'
          ? { ...excursion, title: trimmed }
          : { ...excursion, note: value.trim() ? textHtml : null, note_format: 'html' };
      }

      case 'diary': {
        const entry = raw as DiaryEntry;
        return field === 'title'
          ? { ...entry, title: trimmed }
          : { ...entry, content: textHtml, content_format: 'html' };
      }

      case 'schedule': {
        const schedule = raw as ScheduleItem;
        return field === 'title'
          ? { ...schedule, title: trimmed }
          : { ...schedule, note: value.trim() ? textHtml : null };
      }

      case 'note': {
        const note = raw as Note;
        return field === 'title'
          ? { ...note, title: trimmed }
          : { ...note, content: textHtml, content_format: 'html' };
      }

      case 'photo': {
        const photo = raw as TripPhoto;

        if (item.source !== 'photo-album' || field !== 'text') {
          return null;
        }

        return { ...photo, caption: value.trim() ? value.trim() : null };
      }
    }
  }

  async function persistInlineEntity(
    kind: BoardItem['kind'],
    entityId: number
  ): Promise<InlineEntity> {
    const raw = getRawEntity(kind, entityId);

    if (!raw) {
      throw new Error('Eintrag nicht gefunden');
    }

    switch (kind) {
      case 'spot':
        return api.put<Spot>(`/spots/${entityId}`, buildSpotPayload(raw as Spot));
      case 'excursion':
        return api.put<Excursion>(`/ideas/${entityId}`, buildExcursionPayload(raw as Excursion));

      case 'diary': {
        const updated = await api.put<DiaryEntry>(
          `/diary/${entityId}`,
          buildDiaryPayload(raw as DiaryEntry)
        );
        return sanitizeDiaryEntry(updated);
      }

      case 'schedule':
        return api.put<ScheduleItem>(
          `/schedule/${entityId}`,
          buildSchedulePayload(raw as ScheduleItem)
        );

      case 'note': {
        const note = raw as Note;
        return api.put<Note>(`/notes/${entityId}`, {
          title: note.title ?? '',
          content: note.content ?? '',
          content_format: note.content_format || 'html',
          is_draft: Boolean(note.is_draft),
        });
      }

      case 'photo': {
        const photo = raw as TripPhoto;
        return photosStore.updatePhoto(photo.id, { caption: photo.caption ?? null });
      }
    }
  }

  async function saveInlineEdit(
    item: BoardItem,
    field: 'title' | 'text',
    value: string
  ): Promise<boolean> {
    if (isGuest.value) {
      return false;
    }

    if (item.kind === 'photo' && (item.source !== 'photo-album' || field !== 'text')) {
      return false;
    }

    const snapshot = getRawEntity(item.kind, item.entityId);

    if (!snapshot) {
      return false;
    }

    const updated = applyInlineField(item, field, value);

    if (!updated) {
      return false;
    }

    replaceRawEntity(item.kind, updated);

    await inlineSaveQueue.enqueue(`${item.kind}:${item.entityId}`, {
      captureSnapshot: () => ({ ...snapshot }) as InlineEntity,
      persist: () => persistInlineEntity(item.kind, item.entityId),
      onCommitted: (result) => {
        replaceRawEntity(item.kind, result);
      },
      onRollback: (confirmed) => {
        replaceRawEntity(item.kind, confirmed);
        showToast({ message: 'Änderung konnte nicht gespeichert werden.', type: 'error' });
      },
    });
    return true;
  }

  function replaceDiaryEntry(updated: DiaryEntry) {
    const sanitized = sanitizeDiaryEntry(updated);
    diaryEntries.value = diaryEntries.value.map((entry) =>
      entry.id === sanitized.id ? sanitized : entry
    );
  }

  function removeDiaryEntry(id: number) {
    diaryEntries.value = diaryEntries.value.filter((entry) => entry.id !== id);
  }

  function replaceNote(updated: Note) {
    notes.value = notes.value.map((note) => (note.id === updated.id ? updated : note));
  }

  function removeNote(id: number) {
    notes.value = notes.value.filter((note) => note.id !== id);
  }

  async function refreshSchedule() {
    if (isGuest.value || !tripId) {
      return;
    }

    try {
      const res = await api.get<ScheduleItem[]>(`/schedule?trip_id=${tripId}`);
      scheduleItems.value = Array.isArray(res) ? res : [];
    } catch {
      // offline / ignorable
    }
  }

  async function refreshNotes() {
    if (isGuest.value || !tripId) {
      return;
    }

    try {
      const res = await api.get<Note[]>(`/notes?trip_id=${tripId}`);
      notes.value = Array.isArray(res) ? res : [];
    } catch {
      // offline / ignorable
    }
  }

  watch(isGuest, (guest) => {
    if (guest) {
      attachments.value = [];
      internalSchedule.value = [];
      internalNotes.value = [];
      internalUsers.value = [];
    } else {
      void loadAttachments();
      void loadInternalSchedule();
      void loadInternalNotes();
      void loadInternalUsers();
    }
  });

  onMounted(() => {
    for (const domain of BOARD_LIVE_DOMAINS) {
      captureSeen(domain);
    }

    void loadAttachments();
    void loadInternalSchedule();
    void loadInternalNotes();
    void loadInternalDiary();
    void loadInternalUsers();

    for (const domain of BOARD_LIVE_DOMAINS) {
      cleanups.push(
        watch(
          () => liveSync.domainVersion[domain],
          () => {
            captureSeen(domain);

            if (domain === 'schedule' && !options.schedule && !isGuest.value) {
              void loadInternalSchedule();
            } else if (domain === 'notes' && !options.notes && !isGuest.value) {
              void loadInternalNotes();
            } else if (domain === 'diary' && !options.diaryEntries) {
              void loadInternalDiary();
            } else if (domain === 'spots' || domain === 'ideas') {
              if (!isGuest.value) {
                void loadAttachments();
              }
            } else if (domain === 'photos' && !isGuest.value) {
              void loadAttachments();
            }
          }
        )
      );
    }

    const onAttachmentsChanged = () => {
      void loadAttachments();
    };

    window.addEventListener('attachments-changed', onAttachmentsChanged);
    cleanups.push(() => window.removeEventListener('attachments-changed', onAttachmentsChanged));
  });

  onUnmounted(() => {
    disposed = true;

    for (const cleanup of cleanups) {
      cleanup();
    }

    cleanups.length = 0;

    for (const timer of highlightTimers.values()) {
      clearTimeout(timer);
    }

    highlightTimers.clear();
  });

  const itemsById = computed(() => new Map(items.value.map((item) => [item.id, item])));
  const tripStartDate = computed(() => tripStore.currentTrip?.start_date ?? null);

  return {
    tripId,
    isGuest,
    items,
    itemsById,
    layout,
    highlightedKeys,
    tripStartDate,
    totalCount: computed(() => items.value.length),
    isHighlighted,
    saveInlineEdit,
    getRawEntity,
    diaryEntries,
    notes,
    scheduleItems,
    users,
    replaceDiaryEntry,
    removeDiaryEntry,
    replaceNote,
    removeNote,
    refreshSchedule,
    refreshNotes,
  };
}

export type TripBoardData = ReturnType<typeof useTripBoardData>;
