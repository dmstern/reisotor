import { defineStore } from 'pinia';
import { ref, watch } from 'vue';
import router from '../router';
import { MEDIA_QUERIES } from '../tokens/breakpoints';

const CALENDAR_OPEN_KEY = 'reisotor-drawer-calendar-open';
const CALENDAR_WIDTH_KEY = 'reisotor-drawer-calendar-width';

export const DEFAULT_DRAWER_WIDTH = 360;
export const MIN_DRAWER_WIDTH = 280;
export const MAX_DRAWER_WIDTH = 860;
export const MAX_DRAWER_WIDTH_COMPACT = 320;
const WIDE_VIEWPORT_MIN_WIDTH = 1280;

export function getMaxDrawerWidth(): number {
  if (typeof window !== 'undefined' && window.innerWidth < WIDE_VIEWPORT_MIN_WIDTH) {
    return MAX_DRAWER_WIDTH_COMPACT;
  }

  return MAX_DRAWER_WIDTH;
}

function isDesktop() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(MEDIA_QUERIES.desktop).matches
    : false;
}

function loadOpen(key: string): boolean {
  if (typeof localStorage === 'undefined') {
    return false;
  }

  // Mobil gibt es keine Kalender-Schublade (Kalender ist eine eigenständige Seite unter /calendar)
  if (!isDesktop()) {
    return false;
  }

  const stored = localStorage.getItem(key);

  if (stored !== null) {
    return stored === 'true';
  }

  // Noch keine explizite Präferenz gespeichert: auf Desktop standardmäßig ausgeklappt (genug
  // Platz), mobil zu (Platz ist dort knapp, Schublade würde sonst direkt den Inhalt verdecken).
  return isDesktop();
}

function loadWidth(key: string): number {
  if (typeof localStorage === 'undefined') {
    return DEFAULT_DRAWER_WIDTH;
  }

  const stored = Number(localStorage.getItem(key));
  const maxAllowed = getMaxDrawerWidth();
  return Number.isFinite(stored) && stored >= MIN_DRAWER_WIDTH && stored <= MAX_DRAWER_WIDTH
    ? Math.min(stored, maxAllowed)
    : Math.min(DEFAULT_DRAWER_WIDTH, maxAllowed);
}

// Kalender ist keine Nav-Seite mehr, sondern eine global gemountete, in der Breite verstellbare
// Schublade (App.vue) – die Karte (inkl. Touren, seit deren Verschmelzung in die Spots-Sicht) ist
// dagegen fest in die Karte-Hauptsicht (ExcursionsView.vue, Route /excursions) eingebettet, kein
// Schubladen-Toggle mehr nötig. Auf-/Zu-Zustand und Breite der Kalender-Schublade werden hier
// zentral gehalten (persistiert in localStorage), damit z. B. das Dashboard oder
// "Auf Karte anzeigen"-Buttons aus beliebigen Sichten sie öffnen können, ohne die Route zu wechseln.
export interface MapFocusGalleryItem {
  id?: number;
  url: string;
  original_name?: string;
  filename?: string;
  mime_type?: string;
  size_bytes?: number;
  metadata?: unknown;
}

export interface MapFocusGallery {
  attachments: MapFocusGalleryItem[];
  initialIndex: number;
}

export interface OpenMapAtLocationOptions {
  title?: string;
  imageUrl?: string;
  gallery?: MapFocusGallery;
  dateBadge?: string;
}

export const useDrawersStore = defineStore('drawers', () => {
  const calendarOpen = ref(loadOpen(CALENDAR_OPEN_KEY));
  const mapFocusKey = ref<string | null>(null);
  // Ausflug, dessen Stationen gerade isoliert auf der Karte gezeigt werden (alle anderen Spots
  // ausgeblendet, siehe TripMap.vue) – exklusiv zu mapFocusKey, daher setzt jede der beiden
  // Focus-Arten die jeweils andere zurück.
  const mapFocusExcursionId = ref<number | null>(null);
  // Kalendertag, dessen Ausflüge (auch mehrere, z. B. mehrere spontan eingeplante Einzel-Spots)
  // zusammen als eine Route auf der Karte gezeigt werden – ebenfalls exklusiv zu den beiden
  // anderen Fokus-Arten (siehe focusMapOnDate).
  const mapFocusDate = ref<string | null>(null);
  // Standort-Aufzeichnung, deren aufgezeichnete Route + Zeit-Slider gerade auf der Karte gezeigt
  // wird (ExcursionsView.vue's Aufzeichnungen-Liste) – exklusiv zu den drei Fokus-Arten oben,
  // gleiches Muster wie mapFocusExcursionId.
  const mapFocusTrackId = ref<number | null>(null);
  // Beliebiger Standort (z. B. EXIF-Geolocation eines Fotos), der auf der Karte fokussiert wird.
  const mapFocusLocation = ref<{
    lat: number;
    lng: number;
    title?: string;
    imageUrl?: string;
    dateBadge?: string;
    gallery?: MapFocusGallery;
  } | null>(null);
  // Zeigt alle Fotos mit Geolocation im gesamten Urlaub auf einmal auf der Karte an.
  const mapFocusAllPhotos = ref(false);
  const calendarWidth = ref(loadWidth(CALENDAR_WIDTH_KEY));
  // Ob die Kalender-Schublade gerade als Vollbild-Overlay maximiert ist (Drawer.vue). Zentral statt
  // lokal im Drawer gehalten (bewusst nicht in localStorage persistiert, flüchtiger UI-Zustand) –
  // seit der Verschmelzung der Touren-Schublade in die Spots-Sicht gibt es nur noch diese eine
  // Schublade, 'right' bleibt als Wert dadurch ungenutzt, der Typ blieb aber generisch (Drawer.vue
  // ist weiterhin eine für beide Seiten wiederverwendbare Komponente).
  const maximizedSide = ref<'left' | 'right' | null>(null);
  // Zähler statt Boolean: Unterkunft/Reise/Spots liegen nicht in einer gemeinsamen Pinia-Quelle
  // und laden deshalb nicht automatisch neu, wenn irgendwo sonst in der App ein Ort mit Maps-Link
  // angelegt/bearbeitet wird. touchLocations() signalisiert genau das – ein Zähler statt Boolean,
  // damit auch zwei schnell aufeinanderfolgende Änderungen zuverlässig je einen watch()-Trigger
  const locationsVersion = ref(0);

  function touchLocations() {
    locationsVersion.value++;
  }

  // Kalender ist auf Desktop eine globale Schublade, auf Mobil dagegen eine eigenständige Seite
  // (/calendar – siehe router/index.ts, dieselbe Komponente wie in der Schublade). Jede Stelle in
  // der App, die die "Kalender-Schublade öffnen" will (Dashboard-Kachel, ExcursionCard/SpotCard-
  // Anfasser, TripMap-Detailsprünge, …), ruft deshalb diese Funktion statt direkt calendarOpen zu
  // setzen – so bleibt die Desktop/Mobil-Weiche an einer einzigen Stelle statt an jedem einzelnen
  // Aufrufort dupliziert.
  const calendarTargetDate = ref<string | null>(null);

  function openCalendar(date?: string) {
    if (date) {
      calendarTargetDate.value = date;
    }

    if (isDesktop()) {
      calendarOpen.value = true;
    } else {
      router.push(date ? { path: '/calendar', query: { date } } : '/calendar');
    }
  }

  // Einplanen-/Bestätigungs-Workflow über das Kalender-Auswahl-Menü (SpotDoneStatus.vue /
  // ExcursionDoneStatus.vue): öffnet die Kalender-Schublade + merkt sich, was eingeplant oder
  // bestätigt werden soll; danach tippt man einen Tag an (ScheduleView.vue's handleDaySelect()
  // löst das auf und ruft clearPendingSchedule() auf).
  // mode 'confirm-done' (#106): beim Markieren als "gemacht"/"besucht" den Tag im Kalender
  // bestätigen (usePendingSchedule.ts setzt danach zusätzlich den "gemacht"-Status) – eigener
  // Banner-Hinweistext und Rücksprung zur Karte gelten für beide Modi gleich.
  const pendingSchedule = ref<{
    kind: 'excursion' | 'spot';
    id: number;
    mode: 'plan' | 'confirm-done';
  } | null>(null);

  function startPendingSchedule(
    kind: 'excursion' | 'spot',
    id: number,
    mode: 'plan' | 'confirm-done' = 'plan'
  ) {
    pendingSchedule.value = { kind, id, mode };
    openCalendar();
  }

  function clearPendingSchedule() {
    pendingSchedule.value = null;
  }

  watch(calendarOpen, (v) => {
    // Nur auf Desktop persistieren, da mobil keine Schublade existiert
    if (typeof localStorage !== 'undefined' && isDesktop()) {
      localStorage.setItem(CALENDAR_OPEN_KEY, String(v));
    }
  });
  watch(calendarWidth, (v) => {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CALENDAR_WIDTH_KEY, String(v));
    }
  });

  // Springt zur Karte-Hauptsicht, falls man gerade woanders ist (z. B. "Auf Karte anzeigen" aus
  // TravelSection.vue/ExcursionsView.vue) – ein Push auf die bereits aktive Route würde
  // vue-router sonst unnötig (harmlos, aber unsauber) erneut auflösen lassen.
  const MAP_ROUTE_NAMES = new Set(['excursions', 'spot-detail', 'excursion-spot-detail']);

  function ensureMapRoute() {
    const current = router.currentRoute.value;
    const isMapRoute =
      Boolean(current.meta?.isMapView) ||
      (typeof current.name === 'string' && MAP_ROUTE_NAMES.has(current.name));

    if (!isMapRoute) {
      router.push('/excursions');
    }
  }

  const focusVersion = ref(0);

  function triggerFocusChange() {
    focusVersion.value++;
  }

  function openMapAt(key: string) {
    if (key.startsWith('excursion-')) {
      const excursionId = Number(key.replace('excursion-', ''));

      if (!Number.isNaN(excursionId)) {
        openMapForExcursion(excursionId);

        return;
      }
    }

    mapFocusKey.value = key;
    mapFocusExcursionId.value = null;
    mapFocusDate.value = null;
    mapFocusTrackId.value = null;
    mapFocusLocation.value = null;
    mapFocusAllPhotos.value = false;
    triggerFocusChange();
    ensureMapRoute();
  }

  function openMapForExcursion(excursionId: number) {
    mapFocusExcursionId.value = excursionId;
    mapFocusKey.value = null;
    mapFocusDate.value = null;
    mapFocusTrackId.value = null;
    mapFocusLocation.value = null;
    mapFocusAllPhotos.value = false;
    triggerFocusChange();
    ensureMapRoute();
  }

  // Zeigt alle Ausflüge eines Tages zusammen auf der Karte (gestrichelte Route über alle
  // Stationen) – z. B. wenn an einem Tag mehrere Spots spontan eingeplant wurden, ohne dass sie
  // zu einem gemeinsamen Ausflug zusammengefasst sind. Aufruf aus ScheduleView.vue.
  function focusMapOnDate(date: string) {
    mapFocusDate.value = date;
    mapFocusKey.value = null;
    mapFocusExcursionId.value = null;
    mapFocusTrackId.value = null;
    mapFocusLocation.value = null;
    mapFocusAllPhotos.value = false;
    triggerFocusChange();
    ensureMapRoute();
  }

  // Zeigt eine aufgezeichnete Route (ExcursionsView.vue's Aufzeichnungen-Liste) auf der Karte,
  // inkl. Zeit-Slider/Playback (TripMap.vue) – gleiches Muster wie openMapForExcursion.
  function openMapForTrack(trackId: number) {
    mapFocusTrackId.value = trackId;
    mapFocusKey.value = null;
    mapFocusExcursionId.value = null;
    mapFocusDate.value = null;
    mapFocusLocation.value = null;
    mapFocusAllPhotos.value = false;
    triggerFocusChange();
    ensureMapRoute();
  }

  // Zeigt einen konkreten geografischen Ort (z. B. EXIF-Aufnahmeort eines Fotos) auf der Karte.
  // Optional kann die zugehörige Anhang-Galerie mitgegeben werden, damit ein Klick auf den Foto-Pin
  // auf der Karte die Galerie am selben Bild wieder öffnet.
  function openMapAtLocation(lat: number, lng: number, options?: OpenMapAtLocationOptions) {
    const { title, imageUrl, gallery, dateBadge } = options ?? {};
    mapFocusLocation.value = { lat, lng, title, imageUrl, gallery, dateBadge };
    mapFocusKey.value = 'photo-location';
    mapFocusExcursionId.value = null;
    mapFocusDate.value = null;
    mapFocusTrackId.value = null;
    mapFocusAllPhotos.value = false;
    triggerFocusChange();
    ensureMapRoute();
  }

  // Zeigt alle Fotos mit Geolocation im gesamten Urlaub auf einmal auf der Karte an.
  function openMapForAllPhotos() {
    mapFocusAllPhotos.value = true;
    mapFocusKey.value = null;
    mapFocusExcursionId.value = null;
    mapFocusDate.value = null;
    mapFocusTrackId.value = null;
    mapFocusLocation.value = null;
    triggerFocusChange();
    ensureMapRoute();
  }

  // Seit der Verschmelzung der Touren-Schublade in die Spots-Sicht gibt es nur noch die
  // Kalender-Schublade – "die jeweils andere zuklappen" gibt es dadurch nicht mehr zu tun, die
  // Funktion bleibt aber (samt generischem side-Parameter) bestehen, da Drawer.vue weiterhin eine
  // für beide Seiten wiederverwendbare Komponente ist.
  function maximize(side: 'left' | 'right') {
    maximizedSide.value = side;
  }

  function restoreMaximized() {
    maximizedSide.value = null;
  }

  return {
    calendarOpen,
    mapFocusKey,
    mapFocusExcursionId,
    mapFocusDate,
    mapFocusTrackId,
    mapFocusLocation,
    mapFocusAllPhotos,
    focusVersion,
    calendarWidth,
    maximizedSide,
    locationsVersion,
    pendingSchedule,
    calendarTargetDate,
    openCalendar,
    openMapAt,
    openMapForExcursion,
    openMapForTrack,
    openMapAtLocation,
    openMapForAllPhotos,
    focusMapOnDate,
    maximize,
    restoreMaximized,
    touchLocations,
    startPendingSchedule,
    clearPendingSchedule,
  };
});
