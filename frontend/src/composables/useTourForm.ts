import { ref, computed, type Ref } from 'vue';
import type { Excursion, ExcursionLeg, IdeaRole, LocationTrack, User } from '../api/types';
import { useExcursionsStore } from '../stores/excursions';
import { useTracksStore } from '../stores/tracks';
import { useDiaryStore } from '../stores/diary';
import { useTripStore } from '../stores/trip';
import { useToast } from './useToast';
import { useOutsideTripDateConfirm } from './useOutsideTripDateConfirm';
import { useDraftAutosave } from './useDraftAutosave';
import { isEmptyRichText } from '../utils/richText';

export interface ExcursionFormData {
  title: string;
  image_url: string;
  note: string;
  date: string;
  done: boolean;
  spot_ids: number[];
  diary_ids: number[];
  role: IdeaRole | '';
  legs: ExcursionLeg[];
  track_ids: number[];
  guest_visible: boolean;
}

export function emptyExcursionForm(defaultGuestVisible = false): ExcursionFormData {
  return {
    title: '',
    image_url: '',
    note: '',
    date: '',
    done: false,
    spot_ids: [] as number[],
    diary_ids: [] as number[],
    role: '' as IdeaRole | '',
    legs: [] as ExcursionLeg[],
    track_ids: [] as number[],
    guest_visible: defaultGuestVisible,
  };
}

export function tourPayload(form: ExcursionFormData) {
  return {
    title: form.title.trim(),
    image_url: form.image_url || undefined,
    note: form.note && !isEmptyRichText(form.note) ? form.note : undefined,
    note_format: 'html' as const,
    date: form.date || undefined,
    done: Boolean(form.done),
    spot_ids: form.spot_ids,
    diary_ids: Array.isArray(form.diary_ids) ? form.diary_ids : [],
    role: form.role ? form.role : null,
    legs: form.legs,
    guest_visible: Boolean(form.guest_visible),
  };
}

export interface UseTourFormOptions {
  users: Ref<User[]>;
  tracksToShareOnSave: Ref<Set<number>>;
  onTrackPrivateWarning?: (track: LocationTrack, tourTitle: string) => void;
  excursionForGroupTitle?: (title: string) => Excursion | null;
}

export function useTourForm(options: UseTourFormOptions) {
  const { users, tracksToShareOnSave, onTrackPrivateWarning, excursionForGroupTitle } = options;

  const excursionsStore = useExcursionsStore();
  const tracksStore = useTracksStore();
  const diaryStore = useDiaryStore();
  const tripStore = useTripStore();
  const { showToast } = useToast();
  const { confirmOutsideTripDates } = useOutsideTripDateConfirm();

  const showExcursionForm = ref(false);
  const excursionForm = ref<ExcursionFormData>(emptyExcursionForm());

  const showExcursionTracksSection = ref(false);
  const showEditExcursionTracksSection = ref(false);
  const showExcursionSpotsSection = ref(false);
  const showEditExcursionSpotsSection = ref(false);

  const editingExcursion = ref<number | null>(null);
  const isExcursionUploadingAttachments = ref(false);
  const editExcursionForm = ref<ExcursionFormData>(emptyExcursionForm());

  const activeExcursionForm = computed(() =>
    editingExcursion.value !== null ? editExcursionForm.value : excursionForm.value
  );

  const excursionTitleTouched = ref(false);
  const showExcursionTitleError = computed(
    () => excursionTitleTouched.value && !activeExcursionForm.value.title.trim()
  );

  const canSaveExcursion = computed(
    () => !!activeExcursionForm.value.title.trim() && !isExcursionUploadingAttachments.value
  );

  const excursionSaveTooltip = computed(() => {
    if (isExcursionUploadingAttachments.value) {
      return 'Dateianhänge werden noch hochgeladen…';
    }

    if (!activeExcursionForm.value.title.trim()) {
      return 'Bitte gib zuerst einen Titel für die Tour ein';
    }

    return undefined;
  });

  const newExcursionDraft = useDraftAutosave('excursions:new', excursionForm, showExcursionForm);
  const editExcursionDraft = useDraftAutosave(
    () => `excursions:edit:${editingExcursion.value}`,
    editExcursionForm,
    computed(() => editingExcursion.value !== null)
  );

  // Beim Öffnen des Bearbeiten-Formulars eingefrorenes Datum – Basis für den #1053-Warn-Dialog.
  // Bewusst NICHT der Live-Stand aus dem Store: eine zwischenzeitliche Echtzeit-Sync-Änderung
  // eines Mitreisenden würde sonst das unangetastete Formular-Datum als „geändert“ melden und
  // spuriously den Warn-Dialog auslösen (und ein „Ja, speichern“ würde die Änderung des
  // Mitreisenden stillschweigend zurückrollen).
  const editExcursionInitialDate = ref('');

  const initialEditingExcursion = computed(() => {
    if (editingExcursion.value == null) {
      return null;
    }

    return excursionsStore.excursions.find((e) => e.id === editingExcursion.value) ?? null;
  });

  const isEditTourTitleModified = computed(() => {
    if (!initialEditingExcursion.value) {
      return false;
    }

    return (
      (editExcursionForm.value.title || '').trim() !==
      (initialEditingExcursion.value.title || '').trim()
    );
  });

  const isEditTourDateModified = computed(() => {
    if (!initialEditingExcursion.value) {
      return false;
    }

    return (editExcursionForm.value.date || '') !== (initialEditingExcursion.value.date || '');
  });

  const isEditTourDoneModified = computed(() => {
    if (!initialEditingExcursion.value) {
      return false;
    }

    return Boolean(editExcursionForm.value.done) !== Boolean(initialEditingExcursion.value.done);
  });

  const isEditTourNoteModified = computed(() => {
    if (!initialEditingExcursion.value) {
      return false;
    }

    return (
      (editExcursionForm.value.note || '').trim() !==
      (initialEditingExcursion.value.note || '').trim()
    );
  });

  const isEditTourRoleModified = computed(() => {
    if (!initialEditingExcursion.value) {
      return false;
    }

    return (
      (editExcursionForm.value.role || '').trim() !==
      (initialEditingExcursion.value.role || '').trim()
    );
  });

  const isEditTourGuestVisibleModified = computed(() => {
    if (!initialEditingExcursion.value) {
      return false;
    }

    return (
      Boolean(editExcursionForm.value.guest_visible) !==
      Boolean(initialEditingExcursion.value.guest_visible)
    );
  });

  const isExcursionModalDirty = computed(() =>
    editingExcursion.value !== null
      ? editExcursionDraft.isDirty.value
      : newExcursionDraft.isDirty.value
  );

  const selectableTracksForTour = computed(() => {
    const currentExcursionId = editingExcursion.value;
    return tracksStore.tracks.filter(
      (track) => track.excursion_id == null || track.excursion_id === currentExcursionId
    );
  });

  function onToggleTourTrack(trk: LocationTrack) {
    const isAssigned = activeExcursionForm.value.track_ids.includes(trk.id);

    if (isAssigned) {
      activeExcursionForm.value.track_ids = activeExcursionForm.value.track_ids.filter(
        (id) => id !== trk.id
      );
      tracksToShareOnSave.value.delete(trk.id);
    } else if (trk.visibility === 'private' && users.value.length > 1) {
      if (onTrackPrivateWarning) {
        onTrackPrivateWarning(trk, activeExcursionForm.value.title.trim() || 'Tour');
      }
    } else {
      activeExcursionForm.value.track_ids.push(trk.id);
    }
  }

  function openExcursionForm(initialRole?: IdeaRole | '', initialTitle?: string) {
    excursionTitleTouched.value = false;
    excursionForm.value = emptyExcursionForm(Boolean(tripStore.currentTrip?.default_guest_visible));

    if (initialRole) {
      excursionForm.value.role = initialRole;
    }

    if (initialTitle) {
      excursionForm.value.title = initialTitle;
    }

    if (!Array.isArray(excursionForm.value.diary_ids)) {
      excursionForm.value.diary_ids = [];
    }

    showExcursionSpotsSection.value = Boolean(initialRole);
    showExcursionTracksSection.value = false;
    tracksToShareOnSave.value.clear();
    showExcursionForm.value = true;
  }

  function closeExcursionForm() {
    excursionTitleTouched.value = false;
    showExcursionForm.value = false;
    excursionForm.value = emptyExcursionForm();
    tracksToShareOnSave.value.clear();
    newExcursionDraft.clear();
  }

  function discardNewExcursionDraft() {
    excursionTitleTouched.value = false;
    excursionForm.value = emptyExcursionForm();
    showExcursionSpotsSection.value = false;
    showExcursionTracksSection.value = false;
    tracksToShareOnSave.value.clear();
    newExcursionDraft.clear();
    showToast({ message: 'Entwurf verworfen.', type: 'info' });
  }

  async function addExcursion() {
    if (!excursionForm.value.title.trim()) {
      excursionTitleTouched.value = true;
      return;
    }

    // #1053: Liegt das Touren-Datum außerhalb des Urlaubszeitraums, nachfragen bevor gespeichert wird.
    if (!(await confirmOutsideTripDates([excursionForm.value.date]))) {
      return;
    }

    const created = await excursionsStore.create(tourPayload(excursionForm.value));
    diaryStore.syncLinksForExcursion(
      created.id,
      Array.isArray(excursionForm.value.diary_ids) ? excursionForm.value.diary_ids : []
    );

    for (const trackId of excursionForm.value.track_ids) {
      const shouldShare = tracksToShareOnSave.value.has(trackId);
      await tracksStore.update(trackId, {
        excursion_id: created.id,
        ...(shouldShare ? { visibility: 'shared' } : {}),
      });
    }

    tracksToShareOnSave.value.clear();
    closeExcursionForm();
    return created;
  }

  function startEditExcursion(excursion: Excursion) {
    excursionTitleTouched.value = false;
    showEditExcursionSpotsSection.value = false;
    showEditExcursionTracksSection.value = false;
    tracksToShareOnSave.value.clear();
    editExcursionForm.value = {
      title: excursion.title,
      image_url: excursion.image_url ?? '',
      note: excursion.note ?? '',
      date: excursion.date ?? '',
      done: Boolean(excursion.done),
      spot_ids: [...excursion.spot_ids],
      diary_ids: diaryStore.entries
        .filter((entry) => !entry.is_draft && (entry.excursion_ids ?? []).includes(excursion.id))
        .map((entry) => entry.id),
      role: excursion.role ?? '',
      legs: excursion.legs ? excursion.legs.map((leg) => ({ ...leg })) : [],
      track_ids: tracksStore.tracks
        .filter((track) => track.excursion_id === excursion.id)
        .map((track) => track.id),
      guest_visible: Boolean(excursion.guest_visible),
    };
    editExcursionInitialDate.value = editExcursionForm.value.date;
    editingExcursion.value = excursion.id;
  }

  async function submitEditExcursion() {
    if (
      editingExcursion.value == null ||
      isExcursionUploadingAttachments.value ||
      !editExcursionForm.value.title.trim()
    ) {
      if (!editExcursionForm.value.title.trim()) {
        excursionTitleTouched.value = true;
      }

      return;
    }

    const excId = editingExcursion.value;

    // #1053: Liegt das geänderte Touren-Datum außerhalb des Urlaubszeitraums, nachfragen – ein
    // unverändertes Datum wird bewusst nicht erneut angemahnt. Als Basis dient das beim Öffnen
    // eingefrorene initialDate, nicht der Live-Stand (siehe editExcursionInitialDate).
    if (
      (editExcursionForm.value.date || '') !== editExcursionInitialDate.value &&
      !(await confirmOutsideTripDates([editExcursionForm.value.date]))
    ) {
      return;
    }

    await excursionsStore.update(excId, tourPayload(editExcursionForm.value));
    diaryStore.syncLinksForExcursion(
      excId,
      Array.isArray(editExcursionForm.value.diary_ids) ? editExcursionForm.value.diary_ids : []
    );
    const currentAssigned = tracksStore.tracks
      .filter((track) => track.excursion_id === excId)
      .map((track) => track.id);
    const nextAssigned = editExcursionForm.value.track_ids;

    for (const oldId of currentAssigned) {
      if (!nextAssigned.includes(oldId)) {
        await tracksStore.update(oldId, { excursion_id: null });
      }
    }

    for (const newId of nextAssigned) {
      if (!currentAssigned.includes(newId)) {
        const shouldShare = tracksToShareOnSave.value.has(newId);
        await tracksStore.update(newId, {
          excursion_id: excId,
          ...(shouldShare ? { visibility: 'shared' } : {}),
        });
      }
    }

    tracksToShareOnSave.value.clear();
    editExcursionDraft.clear();
    editingExcursion.value = null;
  }

  function closeEditExcursionForm() {
    excursionTitleTouched.value = false;
    tracksToShareOnSave.value.clear();
    editExcursionDraft.clear();
    editingExcursion.value = null;
  }

  function discardEditExcursionDraft() {
    if (!initialEditingExcursion.value) {
      return;
    }

    startEditExcursion(initialEditingExcursion.value);
    editExcursionDraft.clear();
    showToast({ message: 'Änderungen verworfen.', type: 'info' });
  }

  async function deleteEditingExcursion() {
    if (editingExcursion.value === null || isExcursionUploadingAttachments.value) {
      return;
    }

    const id = editingExcursion.value;
    const excursion = excursionsStore.excursions.find((e) => e.id === id);

    if (excursion?.date) {
      const confirmed = window.confirm(
        'Diese Tour ist bereits im Kalender eingeplant. Wirklich löschen? Die zugeordneten Spots bleiben erhalten und werden nicht mitgelöscht.'
      );

      if (!confirmed) {
        return;
      }
    }

    await excursionsStore.remove(id);
    closeEditExcursionForm();
  }

  async function addSpotToExcursion(excursionId: number, spotId: number) {
    const excursion = excursionsStore.excursions.find((e) => e.id === excursionId);

    if (!excursion || excursion.spot_ids.includes(spotId)) {
      return;
    }

    await excursionsStore.update(excursionId, {
      title: excursion.title,
      image_url: excursion.image_url ?? undefined,
      note: excursion.note ?? undefined,
      date: excursion.date ?? undefined,
      spot_ids: [...excursion.spot_ids, spotId],
    });
  }

  async function assignSpotToTourTitle(spotId: number, title: string) {
    const excursion = excursionForGroupTitle
      ? excursionForGroupTitle(title)
      : (excursionsStore.excursions.find((e) => e.title === title) ?? null);

    if (excursion) {
      if (!excursion.spot_ids.includes(spotId)) {
        await addSpotToExcursion(excursion.id, spotId);
      }
    } else {
      await excursionsStore.create({ title, spot_ids: [spotId] });
    }
  }

  return {
    showExcursionForm,
    excursionForm,
    showExcursionTracksSection,
    showEditExcursionTracksSection,
    showExcursionSpotsSection,
    showEditExcursionSpotsSection,
    editingExcursion,
    isExcursionUploadingAttachments,
    editExcursionForm,
    activeExcursionForm,
    excursionTitleTouched,
    showExcursionTitleError,
    canSaveExcursion,
    excursionSaveTooltip,
    newExcursionDraft,
    editExcursionDraft,
    initialEditingExcursion,
    isEditTourTitleModified,
    isEditTourDateModified,
    isEditTourDoneModified,
    isEditTourNoteModified,
    isEditTourRoleModified,
    isEditTourGuestVisibleModified,
    isExcursionModalDirty,
    selectableTracksForTour,
    onToggleTourTrack,
    openExcursionForm,
    closeExcursionForm,
    discardNewExcursionDraft,
    addExcursion,
    startEditExcursion,
    submitEditExcursion,
    closeEditExcursionForm,
    discardEditExcursionDraft,
    deleteEditingExcursion,
    addSpotToExcursion,
    assignSpotToTourTitle,
  };
}
