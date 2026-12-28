import { computed, ref, watch, type Ref } from 'vue';
import type { EntityReminderRule, ScheduleItem } from '../api/types';
import { useTripStore } from '../stores/trip';
import { useSpotsStore } from '../stores/spots';
import { useScheduleStore } from '../stores/schedule';
import { useEntityRemindersStore } from '../stores/entityReminders';
import { useDraftAutosave } from './useDraftAutosave';
import { useToast } from './useToast';
import { useOutsideTripDateConfirm } from './useOutsideTripDateConfirm';
import { restoreTrashItem } from '../api/trash';
import { parseLatLngFromMapsLink } from '../utils/googleMaps';

export interface UseScheduleItemFormOptions {
  selectedDate?: Ref<string | null>;
}

export interface SchedulePlaceMeta {
  name: string;
  address: string;
  category?: string;
}

interface MaybeCreateSpotOptions {
  tripId: number;
  fallbackTitle: string;
  location: string;
  mapsLink: string;
  lat: number | null;
  lng: number | null;
  detectedPlaceName: string;
  detectedAddress: string;
  detectedCategory: string;
  saveAsSpot: boolean;
}

export function parseLinkKey(key: string): { spot_id: number | null; idea_id: null } {
  if (key.startsWith('spot:')) {
    return { spot_id: Number(key.slice('spot:'.length)), idea_id: null };
  }

  return { spot_id: null, idea_id: null };
}

export function linkKeyFor(item: Pick<ScheduleItem, 'spot_id'>): string {
  if (item.spot_id != null) {
    return `spot:${item.spot_id}`;
  }

  return '';
}

/**
 * Bündelt die State- und Formularlogik zum Anlegen und Bearbeiten von Terminen,
 * inklusive Entwurfs-Autosave, Validierung, Verknüpfungen (Spot), optionaler Spot-Erstellung und Löschung.
 */
export function useScheduleItemForm(options: UseScheduleItemFormOptions = {}) {
  const tripStore = useTripStore();
  const spotsStore = useSpotsStore();
  const scheduleStore = useScheduleStore();
  const entityRemindersStore = useEntityRemindersStore();
  const { showToast } = useToast();
  const { confirmOutsideTripDates } = useOutsideTripDateConfirm();

  // --- Add Form State ---
  const newStartDate = ref('');
  const newTime = ref('');
  const newEndTime = ref('');
  const newTitle = ref('');
  const newNote = ref('');
  const newEndDate = ref('');
  const newReminders = ref<EntityReminderRule[] | null>(null);
  const newLocation = ref('');
  const newMapsLink = ref('');
  const newLinkKey = ref('');
  const newLat = ref<number | null>(null);
  const newLng = ref<number | null>(null);
  const newDetectedPlaceName = ref('');
  const newDetectedAddress = ref('');
  const newDetectedCategory = ref('');
  const newSaveAsSpot = ref(false);
  const showAddForm = ref(false);

  const newTitleTouched = ref(false);
  const newStartDateTouched = ref(false);
  const showNewTitleError = computed(() => newTitleTouched.value && !newTitle.value.trim());
  const showNewStartDateError = computed(() => newStartDateTouched.value && !newStartDate.value);

  const canAddScheduleItem = computed(() => !!newTitle.value.trim() && !!newStartDate.value);
  const addScheduleItemTooltip = computed(() => {
    if (!newTitle.value.trim()) {
      return 'Bitte gib zuerst einen Titel für den Termin ein';
    }

    if (!newStartDate.value) {
      return 'Bitte wähle ein Startdatum aus';
    }

    return undefined;
  });

  const newFormBundle = computed<Record<string, unknown>>({
    get: () => ({
      newStartDate: newStartDate.value,
      newTime: newTime.value,
      newEndTime: newEndTime.value,
      newTitle: newTitle.value,
      newNote: newNote.value,
      newEndDate: newEndDate.value,
      newLocation: newLocation.value,
      newMapsLink: newMapsLink.value,
      newLinkKey: newLinkKey.value,
      newLat: newLat.value,
      newLng: newLng.value,
      newDetectedPlaceName: newDetectedPlaceName.value,
      newDetectedAddress: newDetectedAddress.value,
      newDetectedCategory: newDetectedCategory.value,
      newSaveAsSpot: newSaveAsSpot.value,
    }),
    set: (v) => {
      newStartDate.value = (v.newStartDate as string) ?? '';
      newTime.value = (v.newTime as string) ?? '';
      newEndTime.value = (v.newEndTime as string) ?? '';
      newTitle.value = (v.newTitle as string) ?? '';
      newNote.value = (v.newNote as string) ?? '';
      newEndDate.value = (v.newEndDate as string) ?? '';
      newLocation.value = (v.newLocation as string) ?? '';
      newMapsLink.value = (v.newMapsLink as string) ?? '';
      newLinkKey.value = (v.newLinkKey as string) ?? '';
      newLat.value = typeof v.newLat === 'number' ? v.newLat : null;
      newLng.value = typeof v.newLng === 'number' ? v.newLng : null;
      newDetectedPlaceName.value = (v.newDetectedPlaceName as string) ?? '';
      newDetectedAddress.value = (v.newDetectedAddress as string) ?? '';
      newDetectedCategory.value = (v.newDetectedCategory as string) ?? '';
      newSaveAsSpot.value = Boolean(v.newSaveAsSpot);
    },
  });
  const newDraft = useDraftAutosave('schedule:new', newFormBundle, showAddForm);

  // --- Edit Form State ---
  const editingItem = ref<ScheduleItem | null>(null);
  const isItemUploadingAttachments = ref(false);
  const editTitleTouched = ref(false);

  const editForm = ref({
    time: '',
    endTime: '',
    title: '',
    note: '',
    endDate: '',
    location: '',
    mapsLink: '',
    linkKey: '',
    lat: null as number | null,
    lng: null as number | null,
    detectedPlaceName: '',
    detectedAddress: '',
    detectedCategory: '',
    saveAsSpot: false,
  });

  const showEditTitleError = computed(() => editTitleTouched.value && !editForm.value.title.trim());

  const canSaveEditScheduleItem = computed(
    () => !!editForm.value.title.trim() && !isItemUploadingAttachments.value
  );
  const editScheduleItemTooltip = computed(() => {
    if (isItemUploadingAttachments.value) {
      return 'Dateianhänge werden noch hochgeladen…';
    }

    if (!editForm.value.title.trim()) {
      return 'Bitte gib zuerst einen Titel für den Termin ein';
    }

    return undefined;
  });

  const editDraft = useDraftAutosave(
    () => `schedule:edit:${editingItem.value?.id}`,
    editForm,
    computed(() => editingItem.value !== null)
  );

  // --- Link Key & Place Metadata resolution ---
  function titleForLinkKey(key: string): string | null {
    const { spot_id } = parseLinkKey(key);

    if (spot_id != null) {
      return spotsStore.spots.find((spot) => spot.id === spot_id)?.title ?? null;
    }

    return null;
  }

  watch(newLinkKey, (key) => {
    const linkTitle = key && titleForLinkKey(key);

    if (linkTitle && !newTitle.value.trim()) {
      newTitle.value = linkTitle;
    }
  });

  watch(
    () => editForm.value.linkKey,
    (key) => {
      const linkTitle = key && titleForLinkKey(key);

      if (linkTitle && !editForm.value.title.trim()) {
        editForm.value.title = linkTitle;
      }
    }
  );

  function handleAddPlaceMeta(meta: SchedulePlaceMeta) {
    newDetectedPlaceName.value = meta.name;
    newDetectedAddress.value = meta.address;
    newDetectedCategory.value = meta.category ?? '';
  }

  function handleAddPlaceSelected(place: SchedulePlaceMeta) {
    handleAddPlaceMeta(place);

    if (place.name.trim() && !newTitle.value.trim()) {
      newTitle.value = place.name.trim();
    }
  }

  function handleEditPlaceMeta(meta: SchedulePlaceMeta) {
    editForm.value.detectedPlaceName = meta.name;
    editForm.value.detectedAddress = meta.address;
    editForm.value.detectedCategory = meta.category ?? '';
  }

  function handleEditPlaceSelected(place: SchedulePlaceMeta) {
    handleEditPlaceMeta(place);

    if (place.name.trim() && !editForm.value.title.trim()) {
      editForm.value.title = place.name.trim();
    }
  }

  async function maybeCreateSpotFromLocation(opts: MaybeCreateSpotOptions): Promise<number | null> {
    const hasCoords = opts.lat != null && opts.lng != null;
    const trimmedMapsLink = opts.mapsLink.trim();

    if (!opts.saveAsSpot || (!hasCoords && !trimmedMapsLink)) {
      return null;
    }

    const trimmedLocation = opts.location.trim();
    const detectedName = opts.detectedPlaceName.trim();
    const detectedAddr = opts.detectedAddress.trim();
    const matchesDetectedName =
      Boolean(detectedName) && trimmedLocation.toLowerCase().startsWith(detectedName.toLowerCase());

    const spotTitle = matchesDetectedName
      ? detectedName
      : trimmedLocation || opts.fallbackTitle.trim();
    let spotAddress: string | undefined;

    if (matchesDetectedName) {
      spotAddress = detectedAddr || undefined;
    } else if (trimmedLocation && trimmedLocation !== spotTitle) {
      spotAddress = trimmedLocation;
    }

    // Bewusst kein dates-Array übergeben, damit buildSpotEntries() keinen zweiten Kalendereintrag erzeugt.
    const created = await spotsStore.create({
      trip_id: opts.tripId,
      title: spotTitle,
      address: spotAddress || undefined,
      lat: opts.lat ?? undefined,
      lng: opts.lng ?? undefined,
      maps_link: trimmedMapsLink || undefined,
      category: opts.detectedCategory.trim() || undefined,
    });

    showToast({
      message: `„${created.title}“ wurde auch als Spot gespeichert.`,
      type: 'success',
    });

    return created.id;
  }

  // --- Add Form Actions ---
  function resetAddLocationState() {
    newLocation.value = '';
    newMapsLink.value = '';
    newLinkKey.value = '';
    newLat.value = null;
    newLng.value = null;
    newDetectedPlaceName.value = '';
    newDetectedAddress.value = '';
    newDetectedCategory.value = '';
    newSaveAsSpot.value = false;
  }

  function openAddForm(defaultDate?: string | Event) {
    newTitleTouched.value = false;
    newStartDateTouched.value = false;
    newStartDate.value =
      typeof defaultDate === 'string' ? defaultDate : (options.selectedDate?.value ?? '');
    showAddForm.value = true;
  }

  function closeAddForm() {
    newTitleTouched.value = false;
    newStartDateTouched.value = false;
    showAddForm.value = false;
    newStartDate.value = '';
    newTime.value = '';
    newEndTime.value = '';
    newTitle.value = '';
    newNote.value = '';
    newEndDate.value = '';
    newReminders.value = null;
    resetAddLocationState();
    newDraft.clear();
  }

  function discardNewDraft() {
    newTitleTouched.value = false;
    newStartDateTouched.value = false;
    newStartDate.value = '';
    newTime.value = '';
    newEndTime.value = '';
    newTitle.value = '';
    newNote.value = '';
    newEndDate.value = '';
    newReminders.value = null;
    resetAddLocationState();
    newDraft.clear();
    showToast({ message: 'Entwurf verworfen.', type: 'info' });
  }

  async function addItem() {
    if (!newStartDate.value || !newTitle.value.trim() || tripStore.currentTripId == null) {
      if (!newTitle.value.trim()) {
        newTitleTouched.value = true;
      }

      if (!newStartDate.value) {
        newStartDateTouched.value = true;
      }

      return;
    }

    // #1053: Liegt der Termin außerhalb des Urlaubszeitraums, nachfragen – bewusst VOR der
    // optionalen Spot-Erstellung, damit bei „Nein, ändern“ kein Spot angelegt wurde.
    if (!(await confirmOutsideTripDates([newStartDate.value, newEndDate.value]))) {
      return;
    }

    await persistAddItem(tripStore.currentTripId);
  }

  /** Persistiert den Termin nach bestandener Validierung (+ ggf. Warn-Dialog): löst Koordinaten
   *  auf, erstellt auf Wunsch einen Spot aus dem Ort und speichert Termin wie auch Erinnerungen. */
  async function persistAddItem(tripId: number) {
    const parsed = parseLatLngFromMapsLink(newMapsLink.value);
    const resolvedLat = newLat.value ?? parsed?.lat ?? undefined;
    const resolvedLng = newLng.value ?? parsed?.lng ?? undefined;
    let { spot_id } = parseLinkKey(newLinkKey.value);

    if (spot_id == null && newSaveAsSpot.value) {
      const createdSpotId = await maybeCreateSpotFromLocation({
        tripId,
        fallbackTitle: newTitle.value,
        location: newLocation.value,
        mapsLink: newMapsLink.value,
        lat: resolvedLat ?? null,
        lng: resolvedLng ?? null,
        detectedPlaceName: newDetectedPlaceName.value,
        detectedAddress: newDetectedAddress.value,
        detectedCategory: newDetectedCategory.value,
        saveAsSpot: newSaveAsSpot.value,
      });

      if (createdSpotId != null) {
        spot_id = createdSpotId;
      }
    }

    const linked = spot_id != null;
    const pendingReminders = newReminders.value;
    const created = await scheduleStore.create({
      trip_id: tripId,
      date: newStartDate.value,
      end_date: newEndDate.value || undefined,
      time: newTime.value || undefined,
      end_time: newEndTime.value || undefined,
      title: newTitle.value.trim(),
      note: newNote.value || undefined,
      location: linked ? undefined : newLocation.value.trim() || undefined,
      maps_link: linked ? undefined : newMapsLink.value.trim() || undefined,
      lat: linked ? undefined : resolvedLat,
      lng: linked ? undefined : resolvedLng,
      spot_id,
    });

    if (created?.id && pendingReminders !== null) {
      await entityRemindersStore.setReminders(tripId, 'schedule', created.id, pendingReminders);
    }

    closeAddForm();
  }

  // --- Edit Form Actions ---
  function startEdit(item: ScheduleItem) {
    editTitleTouched.value = false;
    editForm.value = {
      time: item.time ?? '',
      endTime: item.end_time ?? '',
      title: item.title,
      note: item.note ?? '',
      endDate: item.end_date ?? '',
      location: item.location ?? '',
      mapsLink: item.maps_link ?? '',
      linkKey: linkKeyFor(item),
      lat: item.lat ?? null,
      lng: item.lng ?? null,
      detectedPlaceName: '',
      detectedAddress: '',
      detectedCategory: '',
      saveAsSpot: false,
    };
    editingItem.value = item;
  }

  async function submitEdit() {
    if (!editForm.value.title.trim()) {
      editTitleTouched.value = true;
      return;
    }

    if (!editingItem.value || isItemUploadingAttachments.value || tripStore.currentTripId == null) {
      return;
    }

    // #1053: Das Startdatum ist im Bearbeiten-Formular nicht änderbar – nur ein geändertes
    // Enddatum wird geprüft und angemahnt (bewusst vor der optionalen Spot-Erstellung).
    const isEndDateModified = (editForm.value.endDate || '') !== (editingItem.value.end_date || '');

    if (isEndDateModified && !(await confirmOutsideTripDates([editForm.value.endDate]))) {
      return;
    }

    const parsed = parseLatLngFromMapsLink(editForm.value.mapsLink);
    const resolvedLat = editForm.value.lat ?? parsed?.lat ?? undefined;
    const resolvedLng = editForm.value.lng ?? parsed?.lng ?? undefined;
    let { spot_id } = parseLinkKey(editForm.value.linkKey);

    if (spot_id == null && editForm.value.saveAsSpot) {
      const createdSpotId = await maybeCreateSpotFromLocation({
        tripId: tripStore.currentTripId,
        fallbackTitle: editForm.value.title,
        location: editForm.value.location,
        mapsLink: editForm.value.mapsLink,
        lat: resolvedLat ?? null,
        lng: resolvedLng ?? null,
        detectedPlaceName: editForm.value.detectedPlaceName,
        detectedAddress: editForm.value.detectedAddress,
        detectedCategory: editForm.value.detectedCategory,
        saveAsSpot: editForm.value.saveAsSpot,
      });

      if (createdSpotId != null) {
        spot_id = createdSpotId;
      }
    }

    const linked = spot_id != null;
    await scheduleStore.update(editingItem.value.id, {
      trip_id: tripStore.currentTripId,
      date: editingItem.value.date,
      end_date: editForm.value.endDate || undefined,
      time: editForm.value.time || undefined,
      end_time: editForm.value.endTime || undefined,
      title: editForm.value.title.trim(),
      note: editForm.value.note || undefined,
      location: linked ? undefined : editForm.value.location.trim() || undefined,
      maps_link: linked ? undefined : editForm.value.mapsLink.trim() || undefined,
      lat: linked ? undefined : resolvedLat,
      lng: linked ? undefined : resolvedLng,
      spot_id,
      user_modified: 1,
    });
    editDraft.clear();
    editingItem.value = null;
  }

  function closeEditForm() {
    editTitleTouched.value = false;
    editDraft.clear();
    editingItem.value = null;
  }

  function discardEditDraft() {
    if (!editingItem.value) {
      return;
    }

    startEdit(editingItem.value);
    editDraft.clear();
    showToast({ message: 'Änderungen verworfen.', type: 'info' });
  }

  async function deleteEditingItem() {
    if (!editingItem.value || isItemUploadingAttachments.value) {
      return;
    }

    const id = editingItem.value.id;
    await scheduleStore.remove(id);
    showToast({
      message: 'Termin gelöscht. Er befindet sich nun im Papierkorb.',
      type: 'info',
      onRestore: async () => {
        await restoreTrashItem('schedule_item', id);
        await scheduleStore.load();
      },
    });
    closeEditForm();
  }

  return {
    // Add form
    newStartDate,
    newTime,
    newEndTime,
    newTitle,
    newNote,
    newEndDate,
    newReminders,
    newLocation,
    newMapsLink,
    newLinkKey,
    newLat,
    newLng,
    newSaveAsSpot,
    showAddForm,
    newTitleTouched,
    newStartDateTouched,
    showNewTitleError,
    showNewStartDateError,
    canAddScheduleItem,
    addScheduleItemTooltip,
    newDraft,
    handleAddPlaceSelected,
    handleAddPlaceMeta,
    openAddForm,
    closeAddForm,
    discardNewDraft,
    addItem,
    // Edit form
    editingItem,
    isItemUploadingAttachments,
    editTitleTouched,
    editForm,
    showEditTitleError,
    canSaveEditScheduleItem,
    editScheduleItemTooltip,
    editDraft,
    handleEditPlaceSelected,
    handleEditPlaceMeta,
    startEdit,
    submitEdit,
    closeEditForm,
    discardEditDraft,
    deleteEditingItem,
  };
}
