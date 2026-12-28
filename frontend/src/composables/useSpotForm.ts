import { ref, computed, watch, nextTick, type Ref } from 'vue';
import { api } from '../api/client';
import type { Spot, SpotVeganStatus, SpotWheelchairStatus, User } from '../api/types';
import { useSpotsStore } from '../stores/spots';
import { useTripStore } from '../stores/trip';
import { useAuthStore } from '../stores/auth';
import { useDrawersStore } from '../stores/drawers';
import { useExcursionsStore } from '../stores/excursions';
import { useDiaryStore } from '../stores/diary';
import { useDraftAutosave } from './useDraftAutosave';
import { useToast } from './useToast';
import { useOutsideTripDateConfirm } from './useOutsideTripDateConfirm';
import { parseLatLngFromMapsLink, tilePreviewUrl, buildGoogleMapsLink } from '../utils/googleMaps';
import { computePopoverPosition } from '../utils/popoverPosition';
import { spotCategoryMeta, isHomeCategory, isVacationCategory } from '../utils/spotCategory';
import { ACTION_ICONS } from '../utils/actionIcons';
import { normalizeWebUrl } from '../utils/linkLabel';
import { isEmptyRichText } from '../utils/richText';
import { isBookingLink, isPlaceLink } from '../utils/locationInputClassifier';
import { isFutureDate } from '../utils/dateFormat';
import type LocationPicker from '../components/LocationPicker.vue';
import type { PlaceSearchResult } from '../components/LocationPicker.vue';
import type { TourItem } from '../components/TourAssignDropdown.vue';

export interface SpotFormData {
  title: string;
  image_url: string;
  maps_link: string;
  note: string;
  category: string;
  is_home: boolean;
  address: string;
  start_date: string;
  end_date: string;
  checkin: string;
  checkout: string;
  contact: string;
  amount: string;
  paid_by_user_id: string;
  link: string;
  done: boolean;
  tourTitles: string[];
  scheduledDates: string[];
  scheduledDateDone: Record<string, boolean>;
  scheduledDate?: string;
  diary_ids: number[];
  vegan: SpotVeganStatus | null;
  wheelchair: SpotWheelchairStatus | null;
  guest_visible: boolean;
}

export interface SpotInitialPlace {
  name: string;
  address?: string;
  lat?: number;
  lng?: number;
  category?: string;
  city?: string;
  mapsLink?: string;
  link?: string;
  imageUrl?: string | null;
  images?: string[];
  vegan?: SpotVeganStatus | null;
  wheelchair?: SpotWheelchairStatus | null;
  startDate?: string | null;
  endDate?: string | null;
  checkin?: string | null;
  checkout?: string | null;
  contact?: string | null;
  amount?: number | null;
}

export const SPOT_SIDE_OPTIONS = [
  {
    value: 'vacation',
    label: 'Urlaubsort',
    icon: ACTION_ICONS.vacation,
    iconGroup: 'actions' as const,
  },
  {
    value: 'home',
    label: 'Heimat-Seite',
    icon: ACTION_ICONS.home,
    iconGroup: 'actions' as const,
  },
];

export function emptySpotForm(defaultGuestVisible = false): SpotFormData {
  return {
    title: '',
    image_url: '',
    maps_link: '',
    note: '',
    category: '',
    is_home: false,
    address: '',
    start_date: '',
    end_date: '',
    checkin: '',
    checkout: '',
    contact: '',
    amount: '',
    paid_by_user_id: '',
    link: '',
    done: false,
    tourTitles: [] as string[],
    scheduledDates: [] as string[],
    scheduledDateDone: {} as Record<string, boolean>,
    scheduledDate: '',
    diary_ids: [] as number[],
    vegan: null,
    wheelchair: null,
    guest_visible: defaultGuestVisible,
  };
}

export function areCoordsEqual(
  a: { lat: number; lng: number } | null | undefined,
  b: { lat: number; lng: number } | null | undefined
): boolean {
  if (!a && !b) {
    return true;
  }

  if (!a || !b) {
    return false;
  }

  const COORD_EQUAL_EPSILON = 1e-6;
  return (
    Math.abs(a.lat - b.lat) < COORD_EQUAL_EPSILON && Math.abs(a.lng - b.lng) < COORD_EQUAL_EPSILON
  );
}

export function extractCityFromAddress(address?: string): string | undefined {
  if (!address) {
    return undefined;
  }

  const parts = address
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);

  if (parts.length === 0) {
    return undefined;
  }

  for (let i = parts.length - 1; i >= 0; i--) {
    const part = parts[i];

    if (
      [
        'deutschland',
        'germany',
        'österreich',
        'austria',
        'schweiz',
        'switzerland',
        'france',
        'frankreich',
        'italien',
        'italy',
        'spanien',
        'spain',
        'portugal',
        'uk',
        'usa',
      ].includes(part.toLowerCase())
    ) {
      continue;
    }

    const cleaned = part.replace(/^[a-z]{0,3}[-\s]?\d{3,5}(-\d{3,4})?\s+/i, '').trim();

    if (cleaned && !/^\d+$/.test(cleaned) && cleaned.length >= 2) {
      return cleaned;
    }
  }

  return undefined;
}

export function hasPositiveSpotAmount(amount: string | number | null | undefined): boolean {
  if (amount === '' || amount == null) {
    return false;
  }

  const parsed = Number(amount);
  return Number.isFinite(parsed) && parsed > 0;
}

/** Sammelt die Datumskandidaten, die beim Speichern gegen den Urlaubszeitraum geprüft werden
 *  (#1053): beim Anlegen alle Datumswerte, beim Bearbeiten nur solche, die gegenüber dem
 *  bestehenden Spot neu sind oder geändert wurden. Zu den Besuchsterminen kommen die
 *  Zeitraum-Ecken (start_date/end_date) hinzu, sobald sie neu gesetzt oder geändert wurden –
 *  unabhängig von der Kategorie, da spotToBody sie in jedem Fall mitschickt (ein Wechsel der
 *  Kategorie versteckt nur die Felder, verwirft aber nicht ihre Werte). */
export function spotOutsideDateCandidates(
  formData: Pick<SpotFormData, 'scheduledDates' | 'category' | 'start_date' | 'end_date'>,
  initialSpot?: Pick<Spot, 'dates' | 'start_date' | 'end_date'> | null
): (string | null | undefined)[] {
  const initialVisitDates = new Set<string>((initialSpot?.dates ?? []).map((entry) => entry.date));
  const scheduled = Array.isArray(formData.scheduledDates) ? formData.scheduledDates : [];
  const candidates: (string | null | undefined)[] = scheduled.filter(
    (date) => !initialVisitDates.has(date)
  );

  if ((formData.start_date || '') !== (initialSpot?.start_date || '')) {
    candidates.push(formData.start_date || null);
  }

  if ((formData.end_date || '') !== (initialSpot?.end_date || '')) {
    candidates.push(formData.end_date || null);
  }

  return candidates;
}

export function deriveVeganFromPreview(preview: {
  vegan?: SpotVeganStatus | null;
  attributes?: string[];
}): SpotVeganStatus | null {
  if (preview.vegan === 'only' || preview.vegan === 'yes') {
    return preview.vegan;
  }

  const attributes = preview.attributes;

  if (!attributes || attributes.length === 0) {
    return null;
  }

  if (attributes.includes('vegan')) {
    return 'only';
  }

  if (attributes.includes('veg_options') || attributes.includes('vegetarian')) {
    return 'yes';
  }

  return null;
}

export function deriveWheelchairFromPreview(preview: {
  wheelchair?: SpotWheelchairStatus | null;
  attributes?: string[];
}): SpotWheelchairStatus | null {
  if (preview.wheelchair === 'yes' || preview.wheelchair === 'limited') {
    return preview.wheelchair;
  }

  const attributes = preview.attributes;

  if (!attributes || attributes.length === 0) {
    return null;
  }

  if (attributes.includes('wheelchair_accessible')) {
    return 'yes';
  }

  if (attributes.includes('wheelchair_limited')) {
    return 'limited';
  }

  return null;
}

export function deriveAttributesFromPreview(preview: {
  vegan?: SpotVeganStatus | null;
  wheelchair?: SpotWheelchairStatus | null;
  attributes?: string[];
}): { vegan: SpotVeganStatus | null; wheelchair: SpotWheelchairStatus | null } {
  return {
    vegan: deriveVeganFromPreview(preview),
    wheelchair: deriveWheelchairFromPreview(preview),
  };
}

export interface UseSpotFormOptions {
  tripId: number;
  users: Ref<User[]>;
  spotScheduledDates: Ref<Map<number, string>>;
}

export function useSpotForm(options: UseSpotFormOptions) {
  const { tripId, users } = options;

  const spotsStore = useSpotsStore();
  const tripStore = useTripStore();
  const auth = useAuthStore();
  const drawers = useDrawersStore();
  const excursionsStore = useExcursionsStore();
  const diaryStore = useDiaryStore();
  const { showToast } = useToast();
  const { confirmOutsideTripDates } = useOutsideTripDateConfirm();

  const showSpotForm = ref(false);
  const spotForm = ref<SpotFormData>(emptySpotForm());
  const spotManualPin = ref<{ lat: number; lng: number } | null>(null);
  const spotLocationError = ref(false);
  const spotPendingFixId = ref<number | null>(null);
  const showSpotLocationSection = ref(false);
  const showEditSpotLocationSection = ref(false);
  const showSpotScheduleSection = ref(false);
  const showSpotCostSection = ref(false);

  const editingSpot = ref<Spot | null>(null);
  const isSpotUploadingAttachments = ref(false);
  const isSpotUploadingCoverImage = ref(false);
  const editSpotForm = ref<SpotFormData>(emptySpotForm());

  const activeSpotForm = computed(() =>
    editingSpot.value !== null ? editSpotForm.value : spotForm.value
  );

  const hasInitialPlace = ref(false);
  const newSpotDraft = useDraftAutosave(
    () => (hasInitialPlace.value ? '' : 'spots:new'),
    spotForm,
    showSpotForm
  );
  const editSpotDraft = useDraftAutosave(
    () => `spots:edit:${editingSpot.value?.id}`,
    editSpotForm,
    computed(() => editingSpot.value !== null)
  );

  const editSpotManualPin = ref<{ lat: number; lng: number } | null>(null);
  const editSpotLocationError = ref(false);

  const isEditSpotTitleModified = computed(() => {
    if (!editingSpot.value) {
      return false;
    }

    return (editSpotForm.value.title || '').trim() !== (editingSpot.value.title || '').trim();
  });

  const isEditSpotCategoryModified = computed(() => {
    if (!editingSpot.value) {
      return false;
    }

    return (editSpotForm.value.category || '').trim() !== (editingSpot.value.category || '').trim();
  });

  const isEditSpotAddressModified = computed(() => {
    if (!editingSpot.value) {
      return false;
    }

    return (editSpotForm.value.address || '').trim() !== (editingSpot.value.address || '').trim();
  });

  const isEditSpotLocationModified = computed(() => {
    if (!editingSpot.value) {
      return false;
    }

    const initialPin =
      editingSpot.value.lat != null && editingSpot.value.lng != null
        ? { lat: editingSpot.value.lat, lng: editingSpot.value.lng }
        : null;
    const currentPin = editSpotManualPin.value;
    const pinChanged = !areCoordsEqual(currentPin, initialPin);
    const mapsLinkChanged =
      (editSpotForm.value.maps_link || '').trim() !== (editingSpot.value.maps_link || '').trim();
    return (
      pinChanged ||
      mapsLinkChanged ||
      isEditSpotAddressModified.value ||
      isEditSpotTitleModified.value ||
      isEditSpotCategoryModified.value
    );
  });

  const isEditSpotSideModified = computed(() => {
    if (!editingSpot.value) {
      return false;
    }

    const isZuhause = isHomeCategory(editingSpot.value.category);
    const initialSide = isZuhause ? true : !!editingSpot.value.is_home;
    return Boolean(editSpotForm.value.is_home) !== initialSide;
  });

  const isEditSpotImageModified = computed(() => {
    if (!editingSpot.value) {
      return false;
    }

    return (
      (editSpotForm.value.image_url || '').trim() !== (editingSpot.value.image_url || '').trim()
    );
  });

  const isEditSpotNoteModified = computed(() => {
    if (!editingSpot.value) {
      return false;
    }

    return (editSpotForm.value.note || '').trim() !== (editingSpot.value.note || '').trim();
  });

  const isEditSpotStartDateModified = computed(() => {
    if (!editingSpot.value) {
      return false;
    }

    return (editSpotForm.value.start_date || '') !== (editingSpot.value.start_date || '');
  });

  const isEditSpotEndDateModified = computed(() => {
    if (!editingSpot.value) {
      return false;
    }

    return (editSpotForm.value.end_date || '') !== (editingSpot.value.end_date || '');
  });

  const isEditSpotCheckinModified = computed(() => {
    if (!editingSpot.value) {
      return false;
    }

    return (editSpotForm.value.checkin || '').trim() !== (editingSpot.value.checkin || '').trim();
  });

  const isEditSpotCheckoutModified = computed(() => {
    if (!editingSpot.value) {
      return false;
    }

    return (editSpotForm.value.checkout || '').trim() !== (editingSpot.value.checkout || '').trim();
  });

  const isEditSpotContactModified = computed(() => {
    if (!editingSpot.value) {
      return false;
    }

    return (editSpotForm.value.contact || '').trim() !== (editingSpot.value.contact || '').trim();
  });

  const isEditSpotAmountModified = computed(() => {
    if (!editingSpot.value) {
      return false;
    }

    const initialAmount = editingSpot.value.amount != null ? String(editingSpot.value.amount) : '';
    return (editSpotForm.value.amount || '').trim() !== initialAmount.trim();
  });

  const isEditSpotPaidByModified = computed(() => {
    if (!editingSpot.value) {
      return false;
    }

    const initialPaid =
      editingSpot.value.paid_by_user_id != null ? String(editingSpot.value.paid_by_user_id) : '';
    return (editSpotForm.value.paid_by_user_id || '').trim() !== initialPaid.trim();
  });

  const isEditSpotLinkModified = computed(() => {
    if (!editingSpot.value) {
      return false;
    }

    return (editSpotForm.value.link || '').trim() !== (editingSpot.value.link || '').trim();
  });

  const isEditSpotVeganModified = computed(() => {
    if (!editingSpot.value) {
      return false;
    }

    return (editSpotForm.value.vegan ?? null) !== (editingSpot.value.vegan ?? null);
  });

  const isEditSpotWheelchairModified = computed(() => {
    if (!editingSpot.value) {
      return false;
    }

    return (editSpotForm.value.wheelchair ?? null) !== (editingSpot.value.wheelchair ?? null);
  });

  const isEditSpotGuestVisibleModified = computed(() => {
    if (!editingSpot.value) {
      return false;
    }

    return Boolean(editSpotForm.value.guest_visible) !== Boolean(editingSpot.value.guest_visible);
  });

  const isEditSpotDirty = computed(
    () => editSpotDraft.isDirty.value || isEditSpotLocationModified.value
  );

  const isSpotModalDirty = computed(() =>
    editingSpot.value !== null ? isEditSpotDirty.value : newSpotDraft.isDirty.value
  );

  const spotTitleTouched = ref(false);
  const showSpotTitleError = computed(
    () => spotTitleTouched.value && !activeSpotForm.value.title.trim()
  );

  const canSaveSpot = computed(
    () =>
      !!activeSpotForm.value.title.trim() &&
      !isSpotUploadingAttachments.value &&
      !isSpotUploadingCoverImage.value
  );

  const spotSaveTooltip = computed(() => {
    if (isSpotUploadingAttachments.value) {
      return 'Dateianhänge werden noch hochgeladen…';
    }

    if (isSpotUploadingCoverImage.value) {
      return 'Spot-Bild wird noch hochgeladen…';
    }

    if (!activeSpotForm.value.title.trim()) {
      return 'Bitte gib zuerst einen Titel für den Spot ein';
    }

    return undefined;
  });

  let pendingInitialTourTitle: string | null = null;
  let autoPopulatedAttributes: {
    vegan: SpotVeganStatus | null;
    wheelchair: SpotWheelchairStatus | null;
  } = {
    vegan: null,
    wheelchair: null,
  };

  function resetAutoPopulatedAttributes() {
    autoPopulatedAttributes = { vegan: null, wheelchair: null };
  }

  watch(newSpotDraft.restored, (restored) => {
    if (
      restored &&
      pendingInitialTourTitle &&
      !spotForm.value.tourTitles.includes(pendingInitialTourTitle)
    ) {
      spotForm.value.tourTitles.push(pendingInitialTourTitle);
      showSpotScheduleSection.value = true;
    }

    if (restored && hasPositiveSpotAmount(spotForm.value.amount)) {
      showSpotCostSection.value = true;
    }
  });

  function toValidCoords(lat?: number, lng?: number): { lat: number; lng: number } | null {
    if (lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng)) {
      return { lat, lng };
    }

    return null;
  }

  function resolveInitialPlaceImages(initialPlace: SpotInitialPlace): string[] {
    if (initialPlace.images && initialPlace.images.length > 0) {
      return [...initialPlace.images];
    }

    if (initialPlace.imageUrl) {
      return [initialPlace.imageUrl];
    }

    return [];
  }

  function applyInitialPlaceToForm(
    initialPlace: SpotInitialPlace,
    initialCategory?: string,
    initialTourTitle?: string
  ) {
    const category = initialPlace.category || initialCategory || '';
    const amount =
      initialPlace.amount != null && Number.isFinite(initialPlace.amount)
        ? String(initialPlace.amount)
        : '';

    hasInitialPlace.value = true;
    spotForm.value = {
      ...emptySpotForm(Boolean(tripStore.currentTrip?.default_guest_visible)),
      title: initialPlace.name ?? '',
      address: initialPlace.address ?? '',
      maps_link: initialPlace.mapsLink ?? '',
      link: initialPlace.link ?? '',
      image_url: initialPlace.imageUrl ?? '',
      vegan: initialPlace.vegan ?? null,
      wheelchair: initialPlace.wheelchair ?? null,
      start_date: initialPlace.startDate ?? '',
      end_date: initialPlace.endDate ?? '',
      checkin: initialPlace.checkin ?? '',
      checkout: initialPlace.checkout ?? '',
      contact: initialPlace.contact ?? '',
      amount,
      category,
      is_home: isHomeCategory(category),
      tourTitles: initialTourTitle ? [initialTourTitle] : [],
    };
    spotManualPin.value = toValidCoords(initialPlace.lat, initialPlace.lng);
    selectedSpotCity.value = initialPlace.city ?? null;
    spotPreviewImages.value = resolveInitialPlaceImages(initialPlace);
    showSpotLocationSection.value = category === 'Unterkunft' || isHomeCategory(category);
    showSpotScheduleSection.value = Boolean(initialTourTitle);
    showSpotCostSection.value = hasPositiveSpotAmount(spotForm.value.amount);
    showSpotForm.value = true;

    if (!spotForm.value.image_url && (spotForm.value.maps_link || spotForm.value.title)) {
      lastPreviewFetchKey = '';
      void fetchSpotPreview(spotForm.value.maps_link, spotForm, {
        name: spotForm.value.title.trim() || undefined,
        lat: spotManualPin.value?.lat,
        lng: spotManualPin.value?.lng,
        city: initialPlace.city,
        category: category || undefined,
      });
    }
  }

  function normalizeDraftSpotForm(initialCategory?: string, initialTourTitle?: string) {
    const category = initialCategory ?? '';
    const form = spotForm.value;

    hasInitialPlace.value = false;
    form.category = category;
    form.is_home = isHomeCategory(category);
    form.done = Boolean(form.done);
    showSpotLocationSection.value = category === 'Unterkunft' || isHomeCategory(category);

    if (initialTourTitle) {
      form.tourTitles = [initialTourTitle];
    } else if (!Array.isArray(form.tourTitles)) {
      form.tourTitles = [];
    }

    if (
      (!Array.isArray(form.scheduledDates) || form.scheduledDates.length === 0) &&
      form.scheduledDate
    ) {
      form.scheduledDates = [form.scheduledDate];
      form.scheduledDate = '';
    } else if (!Array.isArray(form.scheduledDates)) {
      form.scheduledDates = [];
    }

    if (!form.scheduledDateDone || typeof form.scheduledDateDone !== 'object') {
      form.scheduledDateDone = {};
    }

    if (!Array.isArray(form.diary_ids)) {
      form.diary_ids = [];
    }

    form.vegan = form.vegan === 'only' || form.vegan === 'yes' ? form.vegan : null;
    form.wheelchair =
      form.wheelchair === 'yes' || form.wheelchair === 'limited' ? form.wheelchair : null;

    if (typeof form.guest_visible !== 'boolean' || !newSpotDraft.restored.value) {
      form.guest_visible = Boolean(tripStore.currentTrip?.default_guest_visible);
    }

    showSpotScheduleSection.value = form.tourTitles.length > 0 || form.scheduledDates.length > 0;
    showSpotCostSection.value = hasPositiveSpotAmount(form.amount);
    showSpotForm.value = true;
  }

  function openSpotForm(
    initialCategory?: string,
    initialTourTitle?: string,
    initialPlace?: SpotInitialPlace | null
  ) {
    spotTitleTouched.value = false;
    resetAutoPopulatedAttributes();
    pendingInitialTourTitle = initialTourTitle ?? null;

    if (initialPlace) {
      applyInitialPlaceToForm(initialPlace, initialCategory, initialTourTitle);
      return;
    }

    normalizeDraftSpotForm(initialCategory, initialTourTitle);
  }

  function isScheduledDateDone(date: string): boolean {
    return Boolean(activeSpotForm.value.scheduledDateDone?.[date]);
  }

  function toggleScheduledDateDone(date: string) {
    const form = activeSpotForm.value;
    const currentMap = form.scheduledDateDone ?? {};

    if (!Boolean(currentMap[date]) && isFutureDate(date)) {
      return;
    }

    const nextDone = !Boolean(currentMap[date]);
    form.scheduledDateDone = { ...currentMap, [date]: nextDone };
    form.done = form.scheduledDates.some((scheduledDate) =>
      Boolean(form.scheduledDateDone?.[scheduledDate])
    );
  }

  function removeScheduledDate(date: string) {
    const form = activeSpotForm.value;

    if (!Array.isArray(form.scheduledDates)) {
      return;
    }

    form.scheduledDates = form.scheduledDates.filter((scheduledDate) => scheduledDate !== date);
    form.scheduledDate = '';

    if (form.scheduledDateDone && date in form.scheduledDateDone) {
      const nextMap = { ...form.scheduledDateDone };
      delete nextMap[date];
      form.scheduledDateDone = nextMap;
    }

    if (form.scheduledDates.length > 0) {
      form.done = form.scheduledDates.some((scheduledDate) =>
        Boolean(form.scheduledDateDone?.[scheduledDate])
      );
    }
  }

  function openScheduledDateInCalendar(date: string) {
    drawers.openCalendar(date);
  }

  const spotPickerCenter = computed(() => {
    const currentTrip = tripStore.currentTrip;
    return currentTrip?.lat != null && currentTrip?.lng != null
      ? { lat: currentTrip.lat, lng: currentTrip.lng }
      : undefined;
  });

  const spotPreviewImage = computed(() => {
    if (spotForm.value.image_url) {
      return spotForm.value.image_url;
    }

    const parsed = parseLatLngFromMapsLink(spotForm.value.maps_link);
    const coords = spotManualPin.value ?? parsed;
    return coords ? tilePreviewUrl(coords.lat, coords.lng) : null;
  });

  const editSpotPreviewImage = computed(() => {
    if (editSpotForm.value.image_url) {
      return editSpotForm.value.image_url;
    }

    const parsed = parseLatLngFromMapsLink(editSpotForm.value.maps_link);
    const coords = editSpotManualPin.value ?? parsed;
    return coords ? tilePreviewUrl(coords.lat, coords.lng) : null;
  });

  const spotImageSearchContext = computed(() => {
    const pin = editingSpot.value !== null ? editSpotManualPin.value : spotManualPin.value;
    const city =
      selectedSpotCity.value || extractCityFromAddress(activeSpotForm.value.address) || undefined;
    return {
      name: activeSpotForm.value.title.trim() || undefined,
      city,
      category: activeSpotForm.value.category || undefined,
      lat: pin?.lat,
      lng: pin?.lng,
      maps_link: activeSpotForm.value.maps_link || undefined,
    };
  });

  function resetEditSpotImage() {
    if (editingSpot.value) {
      editSpotForm.value.image_url = editingSpot.value.image_url ?? '';
    } else {
      spotForm.value.image_url = '';
    }
  }

  watch(editingSpot, (val) => {
    if (val) {
      showEditSpotLocationSection.value =
        !!val.maps_link ||
        !!val.is_home ||
        isHomeCategory(val.category) ||
        !!val.address ||
        (val.lat != null && val.lng != null);
      showSpotScheduleSection.value =
        editSpotForm.value.tourTitles.length > 0 || editSpotForm.value.scheduledDates.length > 0;
      showSpotCostSection.value = hasPositiveSpotAmount(editSpotForm.value.amount);
    } else {
      showEditSpotLocationSection.value = false;
      showSpotScheduleSection.value = false;
      showSpotCostSection.value = false;
    }
  });

  watch(
    () => spotForm.value.category,
    (newCat, oldCat) => {
      if (newCat === 'Unterkunft' && oldCat !== 'Unterkunft') {
        showSpotLocationSection.value = true;
      }

      if (isHomeCategory(newCat)) {
        spotForm.value.is_home = true;
        showSpotLocationSection.value = true;
      } else if (isVacationCategory(newCat) && (isHomeCategory(oldCat) || spotForm.value.is_home)) {
        spotForm.value.is_home = false;
      } else if (isHomeCategory(oldCat)) {
        // Bei Wechsel weg von Zuhause (z. B. zu Transit-Hub oder generischer Kategorie)
        // standardmäßig auf Urlaubsregion zurückstellen; eine manuelle Heimat-Zuordnung
        // bei generischen Kategorien bleibt jedoch erhalten.
        spotForm.value.is_home = false;
      }
    }
  );

  watch(
    () => editSpotForm.value.category,
    (newCat, oldCat) => {
      if (!editingSpot.value) {
        return;
      }

      if (newCat === 'Unterkunft' && oldCat !== 'Unterkunft') {
        showEditSpotLocationSection.value = true;
      }

      if (isHomeCategory(newCat)) {
        editSpotForm.value.is_home = true;
        showEditSpotLocationSection.value = true;
      } else if (
        isVacationCategory(newCat) &&
        (isHomeCategory(oldCat) || editSpotForm.value.is_home)
      ) {
        editSpotForm.value.is_home = false;
      } else if (isHomeCategory(oldCat)) {
        editSpotForm.value.is_home = false;
      }
    }
  );

  function getTourDate(title: string): string | null {
    const tour = excursionsStore.excursions.find(
      (e) => e.title.toLowerCase() === title.trim().toLowerCase()
    );
    return tour?.date ?? null;
  }

  function isTourTravel(title: string): boolean {
    const tour = excursionsStore.excursions.find(
      (e) => e.title.toLowerCase() === title.trim().toLowerCase()
    );
    return !!tour?.role;
  }

  function isTourDone(title: string): boolean {
    const tour = excursionsStore.excursions.find(
      (e) => e.title.toLowerCase() === title.trim().toLowerCase()
    );
    return Boolean(tour?.done);
  }

  function removeTourTitle(title: string) {
    if (editingSpot.value !== null) {
      editSpotForm.value.tourTitles = editSpotForm.value.tourTitles.filter(
        (tourTitle) => tourTitle !== title
      );
    } else {
      spotForm.value.tourTitles = spotForm.value.tourTitles.filter(
        (tourTitle) => tourTitle !== title
      );
    }
  }

  const modalTourAssignments = computed<TourItem[]>(() => {
    return excursionsStore.excursions.map((e) => ({
      id: e.id,
      title: e.title,
      assigned: activeSpotForm.value.tourTitles.some(
        (tourTitle) => tourTitle.toLowerCase() === e.title.toLowerCase()
      ),
    }));
  });

  function toggleTourAssignment(tourId: number) {
    const tour = excursionsStore.excursions.find((e) => e.id === tourId);

    if (!tour) {
      return;
    }

    const titles =
      editingSpot.value !== null ? editSpotForm.value.tourTitles : spotForm.value.tourTitles;
    const index = titles.findIndex(
      (tourTitle) => tourTitle.toLowerCase() === tour.title.toLowerCase()
    );

    if (index >= 0) {
      titles.splice(index, 1);
    } else {
      titles.push(tour.title);
    }
  }

  async function createTourAssignment(title: string) {
    const trimmed = title.trim();

    if (!trimmed) {
      return;
    }

    const existing = excursionsStore.excursions.find(
      (e) => e.title.toLowerCase() === trimmed.toLowerCase()
    );
    const titles =
      editingSpot.value !== null ? editSpotForm.value.tourTitles : spotForm.value.tourTitles;

    if (existing) {
      if (!titles.some((tourTitle) => tourTitle.toLowerCase() === existing.title.toLowerCase())) {
        titles.push(existing.title);
      }
    } else {
      const created = await excursionsStore.create({ title: trimmed });
      titles.push(created.title);
    }
  }

  const addSchedulePopoverOpen = ref(false);
  const addScheduleDateVal = ref('');
  const addScheduleBtnRef = ref<{ $el?: HTMLElement } | HTMLElement | null>(null);
  const addScheduleMenuStyle = ref({ top: '0px', left: '0px' });

  async function toggleAddSchedulePopover(event?: MouseEvent) {
    if (!addSchedulePopoverOpen.value) {
      addScheduleDateVal.value = '';
      const refVal = addScheduleBtnRef.value;
      const refEl =
        refVal && '$el' in refVal ? (refVal.$el ?? null) : (refVal as HTMLElement | null);
      const target = (event?.currentTarget || refEl) as HTMLElement | null;

      if (target) {
        addScheduleMenuStyle.value = computePopoverPosition(target, {
          menuWidth: 220,
          align: 'left',
        });
      }

      addSchedulePopoverOpen.value = true;
      await nextTick();
      const inputEl = document.querySelector(
        '.add-schedule-popover input[type="date"]'
      ) as HTMLInputElement | null;
      inputEl?.focus();

      try {
        inputEl?.showPicker?.();
      } catch {
        // showPicker ist optional (z. B. headless oder fehlende Berechtigung)
      }
    } else {
      addSchedulePopoverOpen.value = false;
    }
  }

  function submitAddSpotToDate() {
    const date = addScheduleDateVal.value;

    if (!date || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(date)) {
      return;
    }

    const form = activeSpotForm.value;

    if (!Array.isArray(form.scheduledDates)) {
      form.scheduledDates = [];
    }

    if (!form.scheduledDates.includes(date)) {
      const inheritDone =
        form.scheduledDates.length === 0 && Boolean(form.done) && !isFutureDate(date);
      form.scheduledDates = [...form.scheduledDates, date].sort();
      form.scheduledDateDone = { ...(form.scheduledDateDone ?? {}), [date]: inheritDone };
      form.done = form.scheduledDates.some((scheduledDate) =>
        Boolean(form.scheduledDateDone?.[scheduledDate])
      );
    }

    addScheduleDateVal.value = '';
    addSchedulePopoverOpen.value = false;
  }

  const spotReferencePoints = computed(() =>
    spotsStore.spots
      .filter((spot) => spot.lat != null && spot.lng != null)
      .map((spot) => ({
        lat: spot.lat as number,
        lng: spot.lng as number,
        icon: spotCategoryMeta(spot.category).tabler,
      }))
  );

  const editSpotReferencePoints = computed(() =>
    spotsStore.spots
      .filter((spot) => spot.id !== editingSpot.value?.id && spot.lat != null && spot.lng != null)
      .map((spot) => ({
        lat: spot.lat as number,
        lng: spot.lng as number,
        icon: spotCategoryMeta(spot.category).tabler,
      }))
  );

  let lastPreviewFetchKey = '';
  let previewRequestId = 0;
  const isFetchingSpotPreview = ref(false);
  const spotPreviewImages = ref<string[]>([]);
  const selectedSpotCity = ref<string | null>(null);

  interface SpotPreviewResponse {
    name: string | null;
    imageUrl: string | null;
    images?: string[];
    category?: string | null;
    address?: string | null;
    city?: string | null;
    amount?: number | null;
    currency?: string | null;
    lat?: number | null;
    lng?: number | null;
    checkin?: string | null;
    checkout?: string | null;
    startDate?: string | null;
    endDate?: string | null;
    contact?: string | null;
    sourceUrl?: string | null;
    provider?: string | null;
    attributes?: string[];
    vegan?: SpotVeganStatus | null;
    wheelchair?: SpotWheelchairStatus | null;
  }

  function buildSpotPreviewParams(
    mapsLink: string,
    extra?: { name?: string; lat?: number; lng?: number; city?: string; category?: string }
  ): URLSearchParams {
    const params = new URLSearchParams();

    if (mapsLink) {
      params.set('maps_link', mapsLink);
    }

    if (extra?.name) {
      params.set('name', extra.name);
    }

    if (extra?.lat != null) {
      params.set('lat', String(extra.lat));
    }

    if (extra?.lng != null) {
      params.set('lng', String(extra.lng));
    }

    if (extra?.city) {
      params.set('city', extra.city);
    }

    if (extra?.category) {
      params.set('category', extra.category);
    }

    params.set('variant', 'polaroid');
    return params;
  }

  function applyPreviewTextField(
    currentValue: string | undefined,
    nextValue: string | null | undefined,
    overwrite: boolean
  ): string | null {
    if (nextValue && (!currentValue?.trim() || overwrite)) {
      return nextValue;
    }

    return null;
  }

  function applySpotPreviewAttributes(
    preview: SpotPreviewResponse,
    form: Ref<SpotFormData>,
    overwrite: boolean
  ) {
    const previewAttributes = deriveAttributesFromPreview(preview);

    if (previewAttributes.vegan && (!form.value.vegan || overwrite)) {
      form.value.vegan = previewAttributes.vegan;
      autoPopulatedAttributes.vegan = previewAttributes.vegan;
    }

    if (previewAttributes.wheelchair && (!form.value.wheelchair || overwrite)) {
      form.value.wheelchair = previewAttributes.wheelchair;
      autoPopulatedAttributes.wheelchair = previewAttributes.wheelchair;
    }
  }

  function applySpotPreviewDatesAndTimes(preview: SpotPreviewResponse, form: Ref<SpotFormData>) {
    const checkin = applyPreviewTextField(form.value.checkin, preview.checkin, false);

    if (checkin !== null) {
      form.value.checkin = checkin;
    }

    const checkout = applyPreviewTextField(form.value.checkout, preview.checkout, false);

    if (checkout !== null) {
      form.value.checkout = checkout;
    }

    const startDate = applyPreviewTextField(form.value.start_date, preview.startDate, false);

    if (startDate !== null) {
      form.value.start_date = startDate;
    }

    const endDate = applyPreviewTextField(form.value.end_date, preview.endDate, false);

    if (endDate !== null) {
      form.value.end_date = endDate;
    }
  }

  function applySpotPreviewToForm(
    preview: SpotPreviewResponse,
    mapsLink: string,
    form: Ref<SpotFormData>
  ) {
    if (preview.images && preview.images.length > 0) {
      spotPreviewImages.value = preview.images;
    } else if (preview.imageUrl) {
      spotPreviewImages.value = [preview.imageUrl];
    }

    const isBooking = isBookingLink(mapsLink);
    const isExternalLink = isBooking || isPlaceLink(mapsLink);

    if (isExternalLink) {
      form.value.link = preview.sourceUrl || mapsLink;
    }

    const title = applyPreviewTextField(form.value.title, preview.name, isExternalLink);

    if (title !== null) {
      form.value.title = title;
    }

    const imageUrl = applyPreviewTextField(form.value.image_url, preview.imageUrl, isExternalLink);

    if (imageUrl !== null) {
      form.value.image_url = imageUrl;
    }

    const category = applyPreviewTextField(form.value.category, preview.category, isExternalLink);

    if (category !== null) {
      form.value.category = category;
    }

    const address = applyPreviewTextField(form.value.address, preview.address, isExternalLink);

    if (address !== null) {
      form.value.address = address;
    }

    if (
      preview.amount != null &&
      (form.value.amount === '' || Number(form.value.amount) === 0 || isBooking)
    ) {
      form.value.amount = String(preview.amount);
    }

    applySpotPreviewDatesAndTimes(preview, form);

    const contact = applyPreviewTextField(form.value.contact, preview.contact, isExternalLink);

    if (contact !== null) {
      form.value.contact = contact;
    }

    applySpotPreviewAttributes(preview, form, isExternalLink);

    if (preview.lat == null || preview.lng == null) {
      return;
    }

    const pin = { lat: preview.lat, lng: preview.lng };
    spotManualPin.value = pin;

    if (editingSpot.value !== null) {
      editSpotManualPin.value = pin;
    }
  }

  async function fetchSpotPreview(
    mapsLink: string,
    form: Ref<SpotFormData>,
    extra?: { name?: string; lat?: number; lng?: number; city?: string; category?: string }
  ) {
    if (!mapsLink && !extra?.name) {
      return;
    }

    const key = `${mapsLink}|${extra?.name || ''}|${extra?.lat || ''}|${extra?.lng || ''}|${extra?.city || ''}|${extra?.category || ''}`;

    if (lastPreviewFetchKey === key) {
      return;
    }

    lastPreviewFetchKey = key;
    const reqId = ++previewRequestId;
    isFetchingSpotPreview.value = true;

    try {
      const params = buildSpotPreviewParams(mapsLink, extra);
      const preview = await api.get<SpotPreviewResponse>(`/spots/preview?${params.toString()}`);

      if (reqId !== previewRequestId) {
        return;
      }

      applySpotPreviewToForm(preview, mapsLink, form);
    } catch {
      // Vorschau fehlgeschlagen
    } finally {
      if (reqId === previewRequestId) {
        isFetchingSpotPreview.value = false;
      }
    }
  }

  function onSpotMapsLinkUpdate(val: string) {
    activeSpotForm.value.maps_link = val;

    if (val) {
      const targetForm = editingSpot.value !== null ? editSpotForm : spotForm;

      if (isBookingLink(val) || isPlaceLink(val)) {
        fetchSpotPreview(val, targetForm);
      } else {
        const pin = editingSpot.value !== null ? editSpotManualPin.value : spotManualPin.value;
        fetchSpotPreview(val, targetForm, {
          name: activeSpotForm.value.title.trim() || undefined,
          lat: pin?.lat,
          lng: pin?.lng,
          category: activeSpotForm.value.category || undefined,
        });
      }
    } else {
      previewRequestId++;
      lastPreviewFetchKey = '';
      isFetchingSpotPreview.value = false;
    }
  }

  function resolveSpotBodyCoords(
    formData: SpotFormData,
    manual?: { lat: number; lng: number } | null,
    fallback?: { lat?: number | null; lng?: number | null }
  ): { lat: number | null | undefined; lng: number | null | undefined } {
    const parsed = parseLatLngFromMapsLink(formData.maps_link);

    if (manual === undefined) {
      return {
        lat: parsed?.lat ?? fallback?.lat ?? undefined,
        lng: parsed?.lng ?? fallback?.lng ?? undefined,
      };
    }

    if (manual !== null) {
      return { lat: manual.lat, lng: manual.lng };
    }

    if (!formData.maps_link) {
      return { lat: null, lng: null };
    }

    return { lat: parsed?.lat ?? undefined, lng: parsed?.lng ?? undefined };
  }

  function resolveSpotPaidByUserId(
    formData: SpotFormData,
    hasValidAmount: boolean
  ): number | null | undefined {
    const isAccommodation = formData.category === 'Unterkunft';

    if (isAccommodation) {
      if (formData.paid_by_user_id) {
        return Number(formData.paid_by_user_id);
      }

      if (!hasValidAmount) {
        return undefined;
      }

      if (users.value.length === 1) {
        return users.value[0].id;
      }

      return auth.user?.id ?? undefined;
    }

    if (hasValidAmount && formData.paid_by_user_id) {
      return Number(formData.paid_by_user_id);
    }

    return null;
  }

  function buildSpotDatesPayload(formData: SpotFormData) {
    let normalizedDates = Array.isArray(formData.scheduledDates) ? formData.scheduledDates : [];

    if (normalizedDates.length === 0 && formData.scheduledDate) {
      normalizedDates = [formData.scheduledDate];
    }

    const datesPayload = normalizedDates.map((date) => ({
      date,
      done: Boolean(formData.scheduledDateDone?.[date]),
    }));
    const effectiveDone =
      datesPayload.length > 0 ? datesPayload.some((entry) => entry.done) : Boolean(formData.done);

    return { datesPayload, effectiveDone };
  }

  function spotToBody(
    formData: SpotFormData,
    manual?: { lat: number; lng: number } | null,
    fallback?: { lat?: number | null; lng?: number | null }
  ) {
    const { lat, lng } = resolveSpotBodyCoords(formData, manual, fallback);
    const parsedAmount =
      formData.amount !== '' && formData.amount != null ? Number(formData.amount) : undefined;
    const hasValidAmount =
      parsedAmount != null && Number.isFinite(parsedAmount) && parsedAmount > 0;
    const paidByUserId = resolveSpotPaidByUserId(formData, hasValidAmount);
    const { datesPayload, effectiveDone } = buildSpotDatesPayload(formData);

    return {
      trip_id: tripId,
      title: formData.title.trim(),
      image_url: formData.image_url || undefined,
      category: formData.category || undefined,
      note: formData.note && !isEmptyRichText(formData.note) ? formData.note : undefined,
      note_format: 'html' as const,
      maps_link: formData.maps_link || undefined,
      lat,
      lng,
      is_home: formData.is_home,
      address: formData.address || undefined,
      start_date: formData.start_date || undefined,
      end_date: formData.end_date || undefined,
      checkin: formData.checkin || undefined,
      checkout: formData.checkout || undefined,
      contact: formData.contact || undefined,
      amount: hasValidAmount ? parsedAmount : undefined,
      paid_by_user_id: paidByUserId,
      link: formData.link?.trim() ? normalizeWebUrl(formData.link) : null,
      done: effectiveDone,
      dates: datesPayload,
      diary_ids: Array.isArray(formData.diary_ids) ? formData.diary_ids : [],
      vegan: formData.vegan ?? null,
      wheelchair: formData.wheelchair ?? null,
      guest_visible: Boolean(formData.guest_visible),
    };
  }

  function closeSpotForm() {
    hasInitialPlace.value = false;
    pendingInitialTourTitle = null;
    resetAutoPopulatedAttributes();
    previewRequestId++;
    lastPreviewFetchKey = '';
    isFetchingSpotPreview.value = false;
    spotTitleTouched.value = false;
    showSpotForm.value = false;
    spotForm.value = emptySpotForm();
    spotManualPin.value = null;
    editSpotManualPin.value = null;
    spotLocationError.value = false;
    spotPendingFixId.value = null;
    showSpotLocationSection.value = false;
    showSpotScheduleSection.value = false;
    showSpotCostSection.value = false;
    isSpotUploadingCoverImage.value = false;
    spotPreviewImages.value = [];
    selectedSpotCity.value = null;
    spotLocationPickerRef.value?.reset();
    newSpotDraft.clear();
  }

  function discardNewSpotDraft() {
    hasInitialPlace.value = false;
    pendingInitialTourTitle = null;
    resetAutoPopulatedAttributes();
    previewRequestId++;
    lastPreviewFetchKey = '';
    isFetchingSpotPreview.value = false;
    spotTitleTouched.value = false;
    spotForm.value = emptySpotForm();
    spotManualPin.value = null;
    editSpotManualPin.value = null;
    spotLocationError.value = false;
    spotPendingFixId.value = null;
    showSpotLocationSection.value = false;
    showSpotScheduleSection.value = false;
    showSpotCostSection.value = false;
    isSpotUploadingCoverImage.value = false;
    spotPreviewImages.value = [];
    selectedSpotCity.value = null;
    spotLocationPickerRef.value?.reset();
    newSpotDraft.clear();
    showToast({ message: 'Entwurf verworfen.', type: 'info' });
  }

  const allTourTitles = computed(() => excursionsStore.excursions.map((e) => e.title));

  function tourTitlesFor(spotId: number): string[] {
    return excursionsStore.excursions
      .filter((e) => e.spot_ids.includes(spotId))
      .map((e) => e.title);
  }

  async function syncSpotTours(spotId: number, desiredTitles: string[]) {
    const desiredLower = desiredTitles.map((tourTitle) => tourTitle.toLowerCase());

    for (const tour of excursionsStore.excursions.filter((e) => e.spot_ids.includes(spotId))) {
      if (!desiredLower.includes(tour.title.toLowerCase())) {
        await excursionsStore.update(tour.id, {
          title: tour.title,
          image_url: tour.image_url ?? undefined,
          note: tour.note ?? undefined,
          note_format: (tour.note_format as 'html' | 'legacy') || undefined,
          date: tour.date ?? undefined,
          spot_ids: tour.spot_ids.filter((id) => id !== spotId),
          legs: tour.legs,
          role: tour.role,
          transport_type: tour.transport_type,
          departure_time: tour.departure_time,
          arrival_time: tour.arrival_time,
          checkin_info: tour.checkin_info,
          amount: tour.amount,
          paid_by_user_id: tour.paid_by_user_id,
          luggage: tour.luggage,
          seat: tour.seat,
          ticket_link: tour.ticket_link,
        });
      }
    }

    for (const title of desiredTitles) {
      const existing = excursionsStore.excursions.find(
        (e) => e.title.toLowerCase() === title.toLowerCase()
      );

      if (!existing) {
        await excursionsStore.create({ title, spot_ids: [spotId] });
      } else if (!existing.spot_ids.includes(spotId)) {
        await excursionsStore.update(existing.id, {
          title: existing.title,
          image_url: existing.image_url ?? undefined,
          note: existing.note ?? undefined,
          note_format: (existing.note_format as 'html' | 'legacy') || undefined,
          date: existing.date ?? undefined,
          spot_ids: [...existing.spot_ids, spotId],
          legs: existing.legs,
          role: existing.role,
          transport_type: existing.transport_type,
          departure_time: existing.departure_time,
          arrival_time: existing.arrival_time,
          checkin_info: existing.checkin_info,
          amount: existing.amount,
          paid_by_user_id: existing.paid_by_user_id,
          luggage: existing.luggage,
          seat: existing.seat,
          ticket_link: existing.ticket_link,
        });
      }
    }
  }

  async function addSpot(): Promise<Spot | null> {
    if (!spotForm.value.title.trim()) {
      spotTitleTouched.value = true;
      return null;
    }

    if (isSpotUploadingAttachments.value || isSpotUploadingCoverImage.value) {
      return null;
    }

    // #1053: Liegen Datumswerte außerhalb des Urlaubszeitraums, nachfragen bevor gespeichert wird.
    if (!(await confirmOutsideTripDates(spotOutsideDateCandidates(spotForm.value)))) {
      return null;
    }

    const body = spotToBody(spotForm.value, spotManualPin.value);
    const result =
      spotPendingFixId.value != null
        ? await spotsStore.update(spotPendingFixId.value, body)
        : await spotsStore.create(body);
    diaryStore.syncLinksForSpot(result.id, body.diary_ids);
    drawers.touchLocations();

    if (body.maps_link && result.lat == null && !spotManualPin.value) {
      spotPendingFixId.value = result.id;
      spotLocationError.value = true;
      showSpotLocationSection.value = true;
      return null;
    }

    await syncSpotTours(result.id, spotForm.value.tourTitles);
    closeSpotForm();
    return result;
  }

  function onSpotLocationSelect(place: PlaceSearchResult) {
    selectedSpotCity.value = place.city || null;
    activeSpotForm.value.title = place.name;
    spotTitleTouched.value = false;
    activeSpotForm.value.address = place.formatted_address || place.name;
    const coords = { lat: place.lat, lng: place.lng };
    spotManualPin.value = coords;
    editSpotManualPin.value = coords;
    activeSpotForm.value.maps_link = buildGoogleMapsLink(place.lat, place.lng);

    if (place.category) {
      activeSpotForm.value.category = place.category;
    }

    if (place.vegan) {
      activeSpotForm.value.vegan = place.vegan;
      autoPopulatedAttributes.vegan = place.vegan;
    } else if (
      autoPopulatedAttributes.vegan !== null &&
      activeSpotForm.value.vegan === autoPopulatedAttributes.vegan
    ) {
      activeSpotForm.value.vegan = editingSpot.value?.vegan ?? null;
      autoPopulatedAttributes.vegan = null;
    }

    if (place.wheelchair) {
      activeSpotForm.value.wheelchair = place.wheelchair;
      autoPopulatedAttributes.wheelchair = place.wheelchair;
    } else if (
      autoPopulatedAttributes.wheelchair !== null &&
      activeSpotForm.value.wheelchair === autoPopulatedAttributes.wheelchair
    ) {
      activeSpotForm.value.wheelchair = editingSpot.value?.wheelchair ?? null;
      autoPopulatedAttributes.wheelchair = null;
    }

    lastPreviewFetchKey = '';
    fetchSpotPreview(
      activeSpotForm.value.maps_link,
      editingSpot.value !== null ? editSpotForm : spotForm,
      {
        name: place.name,
        lat: place.lat,
        lng: place.lng,
        city: place.city,
        category: place.category || activeSpotForm.value.category || undefined,
      }
    );
  }

  const spotLocationPickerRef = ref<InstanceType<typeof LocationPicker> | null>(null);

  function triggerSpotLocationClear() {
    if (spotLocationPickerRef.value) {
      spotLocationPickerRef.value.clear();
    } else {
      onSpotLocationClear();
    }
  }

  function onSpotLocationClear() {
    previewRequestId++;
    lastPreviewFetchKey = '';
    isFetchingSpotPreview.value = false;
    spotManualPin.value = null;
    editSpotManualPin.value = null;
    activeSpotForm.value.maps_link = '';
  }

  function resetEditSpotLocation() {
    previewRequestId++;
    lastPreviewFetchKey = '';
    isFetchingSpotPreview.value = false;

    if (!editingSpot.value) {
      triggerSpotLocationClear();
      return;
    }

    const original = editingSpot.value;
    resetAutoPopulatedAttributes();
    const pin =
      original.lat != null && original.lng != null
        ? { lat: original.lat, lng: original.lng }
        : null;
    editSpotManualPin.value = pin;
    spotManualPin.value = pin;
    activeSpotForm.value.title = original.title;
    activeSpotForm.value.address = original.address ?? '';
    activeSpotForm.value.maps_link = original.maps_link ?? '';
    activeSpotForm.value.category = original.category ?? '';
    activeSpotForm.value.vegan = original.vegan ?? null;
    activeSpotForm.value.wheelchair = original.wheelchair ?? null;
    editSpotLocationError.value = false;
    spotLocationPickerRef.value?.reset();
  }

  function startEditSpot(spot: Spot) {
    resetAutoPopulatedAttributes();
    previewRequestId++;
    lastPreviewFetchKey = '';
    isFetchingSpotPreview.value = false;
    spotTitleTouched.value = false;
    selectedSpotCity.value = null;
    const latestSpot = spotsStore.spots.find((item) => item.id === spot.id) ?? spot;
    spotPreviewImages.value = latestSpot.image_url ? [latestSpot.image_url] : [];
    const isZuhause = isHomeCategory(latestSpot.category);
    const existingDates = latestSpot.dates ?? [];
    const scheduledDates = existingDates.map((entry) => entry.date).sort();
    const scheduledDateDone: Record<string, boolean> = {};

    for (const entry of existingDates) {
      scheduledDateDone[entry.date] = Boolean(entry.done);
    }

    const initialDone =
      scheduledDates.length > 0
        ? scheduledDates.some((date) => scheduledDateDone[date])
        : Boolean(latestSpot.done);

    editSpotForm.value = {
      title: latestSpot.title,
      image_url: latestSpot.image_url ?? '',
      maps_link: latestSpot.maps_link ?? '',
      note: latestSpot.note ?? '',
      category: latestSpot.category ?? '',
      is_home: isZuhause ? true : !!latestSpot.is_home,
      address: latestSpot.address ?? '',
      start_date: latestSpot.start_date ?? '',
      end_date: latestSpot.end_date ?? '',
      checkin: latestSpot.checkin ?? '',
      checkout: latestSpot.checkout ?? '',
      contact: latestSpot.contact ?? '',
      amount: latestSpot.amount != null ? String(latestSpot.amount) : '',
      paid_by_user_id: latestSpot.paid_by_user_id != null ? String(latestSpot.paid_by_user_id) : '',
      link: latestSpot.link ?? '',
      done: initialDone,
      tourTitles: tourTitlesFor(latestSpot.id),
      scheduledDates,
      scheduledDateDone,
      scheduledDate: '',
      diary_ids: diaryStore.entries
        .filter((entry) => !entry.is_draft && (entry.spot_ids ?? []).includes(latestSpot.id))
        .map((entry) => entry.id),
      vegan: latestSpot.vegan ?? null,
      wheelchair: latestSpot.wheelchair ?? null,
      guest_visible: Boolean(latestSpot.guest_visible),
    };
    const pin =
      latestSpot.lat != null && latestSpot.lng != null
        ? { lat: latestSpot.lat, lng: latestSpot.lng }
        : null;
    editSpotManualPin.value = pin;
    spotManualPin.value = pin;
    editSpotLocationError.value = false;
    editingSpot.value = latestSpot;
  }

  async function submitEditSpot() {
    if (!editSpotForm.value.title.trim()) {
      spotTitleTouched.value = true;
      return;
    }

    if (!editingSpot.value || isSpotUploadingAttachments.value || isSpotUploadingCoverImage.value) {
      return;
    }

    // #1053: Nur neu hinterlegte/geänderte Datumswerte prüfen – unveränderte nicht erneut anmahnen.
    if (
      !(await confirmOutsideTripDates(
        spotOutsideDateCandidates(editSpotForm.value, editingSpot.value)
      ))
    ) {
      return;
    }

    const body = spotToBody(editSpotForm.value, editSpotManualPin.value, editingSpot.value);
    const updated = await spotsStore.update(editingSpot.value.id, body);
    diaryStore.syncLinksForSpot(editingSpot.value.id, body.diary_ids);
    drawers.touchLocations();

    if (body.maps_link && updated.lat == null && !editSpotManualPin.value) {
      editSpotLocationError.value = true;
      showEditSpotLocationSection.value = true;
      return;
    }

    await syncSpotTours(editingSpot.value.id, editSpotForm.value.tourTitles);
    editSpotLocationError.value = false;
    editSpotDraft.clear();
    editingSpot.value = null;
  }

  function closeEditSpotForm() {
    resetAutoPopulatedAttributes();
    previewRequestId++;
    lastPreviewFetchKey = '';
    isFetchingSpotPreview.value = false;
    spotTitleTouched.value = false;
    spotManualPin.value = null;
    editSpotManualPin.value = null;
    isSpotUploadingCoverImage.value = false;
    spotPreviewImages.value = [];
    selectedSpotCity.value = null;
    editSpotDraft.clear();
    editingSpot.value = null;
  }

  function discardEditSpotDraft() {
    if (!editingSpot.value) {
      return;
    }

    startEditSpot(editingSpot.value);
    editSpotDraft.clear();
    showToast({ message: 'Änderungen verworfen.', type: 'info' });
  }

  async function deleteEditingSpot() {
    if (!editingSpot.value || isSpotUploadingAttachments.value || isSpotUploadingCoverImage.value) {
      return;
    }

    const id = editingSpot.value.id;
    await spotsStore.remove(id);
    drawers.touchLocations();
    closeEditSpotForm();
  }

  watch(spotManualPin, (pin) => {
    if (editingSpot.value !== null) {
      editSpotManualPin.value = pin;
    }

    if (
      pin &&
      (editingSpot.value !== null ? editSpotLocationError.value : spotLocationError.value)
    ) {
      if (editingSpot.value !== null) {
        submitEditSpot();
      } else {
        addSpot();
      }
    }
  });

  watch(editSpotManualPin, (pin) => {
    if (pin && editSpotLocationError.value) {
      submitEditSpot();
    }
  });

  return {
    showSpotForm,
    spotForm,
    newSpotDraft,
    openSpotForm,
    closeSpotForm,
    discardNewSpotDraft,
    addSpot,
    editingSpot,
    editSpotForm,
    editSpotDraft,
    startEditSpot,
    closeEditSpotForm,
    discardEditSpotDraft,
    submitEditSpot,
    deleteEditingSpot,
    activeSpotForm,
    spotTitleTouched,
    showSpotTitleError,
    canSaveSpot,
    spotSaveTooltip,
    isSpotModalDirty,
    spotManualPin,
    editSpotManualPin,
    spotLocationError,
    editSpotLocationError,
    spotPendingFixId,
    isSpotUploadingAttachments,
    isSpotUploadingCoverImage,
    isFetchingSpotPreview,
    spotPreviewImages,
    selectedSpotCity,
    spotPreviewImage,
    editSpotPreviewImage,
    spotImageSearchContext,
    resetEditSpotImage,
    spotReferencePoints,
    editSpotReferencePoints,
    spotPickerCenter,
    SPOT_SIDE_OPTIONS,
    showSpotLocationSection,
    showEditSpotLocationSection,
    showSpotScheduleSection,
    showSpotCostSection,
    isScheduledDateDone,
    toggleScheduledDateDone,
    removeScheduledDate,
    openScheduledDateInCalendar,
    addSchedulePopoverOpen,
    addScheduleDateVal,
    addScheduleBtnRef,
    addScheduleMenuStyle,
    toggleAddSchedulePopover,
    submitAddSpotToDate,
    allTourTitles,
    tourTitlesFor,
    removeTourTitle,
    modalTourAssignments,
    toggleTourAssignment,
    createTourAssignment,
    getTourDate,
    isTourTravel,
    isTourDone,
    onSpotMapsLinkUpdate,
    onSpotLocationSelect,
    spotLocationPickerRef,
    triggerSpotLocationClear,
    onSpotLocationClear,
    resetEditSpotLocation,
    isEditSpotDirty,
    isEditSpotLocationModified,
    isEditSpotTitleModified,
    isEditSpotCategoryModified,
    isEditSpotAddressModified,
    isEditSpotSideModified,
    isEditSpotImageModified,
    isEditSpotNoteModified,
    isEditSpotStartDateModified,
    isEditSpotEndDateModified,
    isEditSpotCheckinModified,
    isEditSpotCheckoutModified,
    isEditSpotContactModified,
    isEditSpotAmountModified,
    isEditSpotPaidByModified,
    isEditSpotLinkModified,
    isEditSpotVeganModified,
    isEditSpotWheelchairModified,
    isEditSpotGuestVisibleModified,
  };
}
