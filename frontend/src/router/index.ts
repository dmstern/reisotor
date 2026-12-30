import { createRouter, createWebHistory, createMemoryHistory } from 'vue-router';
import { ref } from 'vue';
import { MEDIA_QUERIES } from '../tokens/breakpoints';
import { useAuthStore } from '../stores/auth';

export const isNavigating = ref(false);
export const navigatingTo = ref<string | null>(null);
import { useIconStyleStore } from '../stores/iconStyle';
import { useUiSettingsStore } from '../stores/uiSettings';
// Statisch (nicht dynamisch wie die übrigen Routen) importiert: App.vue bindet dieselbe Komponente
// bereits statisch für die Desktop-Kalender-Schublade ein – ein zusätzlicher dynamischer Import
// hier würde sie nur unnötig erneut anfordern (Vite kann sie ohnehin nicht in einen separaten Chunk
// auslagern, da sie schon Teil des Hauptbundles ist).
import { useTripStore } from '../stores/trip';
import { useModalStore } from '../stores/modal';
import { useToast } from '../composables/useToast';
import { sanitizeRedirectPath } from '../utils/tripRoles';
import ScheduleView from '../views/ScheduleView.vue';

// Viele Sichten (z. B. SettingsView.vue) rendern ihr Template erst hinter einem v-if="!loading" nach
// einem asynchronen API-Aufruf – ein Sprungziel wie #weather-provider-settings existiert direkt nach
// dem Routenwechsel deshalb oft noch gar nicht im DOM. Ein fester setTimeout wäre abhängig von der
// (auf dem Pi ggf. langsameren) API-Antwortzeit unzuverlässig; stattdessen wird auf das Element
// gewartet (Poll pro Frame), bis es erscheint oder ein Timeout greift.
function waitForElement(selector: string, timeoutMs = 3000): Promise<boolean> {
  return new Promise((resolve) => {
    const start = performance.now();

    function check() {
      if (document.querySelector(selector)) {
        resolve(true);
      } else if (performance.now() - start > timeoutMs) {
        resolve(false);
      } else {
        requestAnimationFrame(check);
      }
    }

    check();
  });
}

const router = createRouter({
  // import.meta.env.BASE_URL statt keinem Argument: entspricht immer dem tatsächlich konfigurierten
  // Vite-`base` (vite.config.ts) - für den normalen App-Build weiterhin '/', für den Demo-Build
  // unter GitHub Pages (VITE_BASE=/reisotor/demo/, Issue #172) aber genau dieser Unterpfad. Ohne das
  // würde createWebHistory() intern auf '/' zurückfallen (kein <base>-Tag im HTML), Vue Router
  // versucht dann den KOMPLETTEN Pfad inkl. "/reisotor/demo/"-Präfix gegen die Routen (die alle bei
  // '/' beginnen) zu matchen - schlägt fehl, <router-view> bleibt dauerhaft leer.
  // In isolierten Unit-Testumgebungen (Node.js) wird createMemoryHistory verwendet.
  history:
    typeof window !== 'undefined'
      ? createWebHistory(import.meta.env.BASE_URL)
      : createMemoryHistory(import.meta.env.BASE_URL),
  // Nur für echte Hash-Sprünge (z. B. der "Anbieter wechseln"-Link im Wetter-Widget,
  // DashboardView.vue -> /settings#weather-provider-settings) – kein genereller Scroll-Reset auf
  // Position 0 bei jeder Navigation, um das bisherige Verhalten (Scroll-Position bleibt bei
  // normaler Navigation unangetastet) nicht zu verändern.
  async scrollBehavior(to) {
    if (to.hash) {
      const found = await waitForElement(to.hash);

      if (found) {
        return { el: to.hash, behavior: 'smooth' };
      }
    }

    if (to.path.includes('/excursions') || to.path.includes('/spots')) {
      return { top: 0, left: 0 };
    }
  },
  routes: [
    { path: '/login', name: 'login', component: () => import('../views/LoginView.vue') },
    {
      path: '/reset-password',
      name: 'reset-password',
      component: () => import('../views/ResetPasswordView.vue'),
    },
    {
      path: '/verify-email',
      name: 'verify-email',
      component: () => import('../views/VerifyEmailView.vue'),
    },
    { path: '/privacy', name: 'privacy', component: () => import('../views/LegalView.vue') },
    { path: '/imprint', name: 'imprint', component: () => import('../views/LegalView.vue') },
    { path: '/datenschutz', redirect: '/privacy' },
    { path: '/impressum', redirect: '/imprint' },
    { path: '/trips', name: 'trips', component: () => import('../views/TripsView.vue') },
    {
      path: '/invite/:token',
      name: 'invite-join',
      component: () => import('../views/InviteJoinView.vue'),
    },
    { path: '/settings', name: 'settings', component: () => import('../views/SettingsView.vue') },
    {
      path: '/security-check',
      name: 'security-check',
      component: () => import('../views/SecurityCheckView.vue'),
    },

    // Deeplinks zu bestimmten Urlauben (#368): /trip/:tripId/...
    {
      path: '/trip/:tripId',
      name: 'dashboard',
      component: () => import('../views/DashboardView.vue'),
    },
    {
      path: '/trip/:tripId/listen',
      name: 'listen',
      component: () => import('../views/ListenView.vue'),
    },
    {
      path: '/trip/:tripId/packing',
      redirect: (to) => ({
        path: `/trip/${to.params.tripId}/listen`,
        query: { ...to.query, tab: 'packing' },
      }),
    },
    {
      path: '/trip/:tripId/shopping',
      redirect: (to) => ({
        path: `/trip/${to.params.tripId}/listen`,
        query: { ...to.query, tab: 'shopping' },
      }),
    },
    {
      path: '/trip/:tripId/todo',
      redirect: (to) => ({
        path: `/trip/${to.params.tripId}/listen`,
        query: { ...to.query, tab: 'todo' },
      }),
    },
    {
      path: '/trip/:tripId/excursions/:excursionId(\\d+)?',
      name: 'excursions',
      component: () => import('../views/ExcursionsView.vue'),
      meta: { isMapView: true },
    },
    {
      path: '/trip/:tripId/excursions/:excursionId(\\d+)/spots/:spotId(\\d+)',
      name: 'excursion-spot-detail',
      component: () => import('../views/ExcursionsView.vue'),
      meta: { isMapView: true },
    },
    {
      path: '/trip/:tripId/spots/:spotId(\\d+)',
      name: 'spot-detail',
      component: () => import('../views/ExcursionsView.vue'),
      meta: { isMapView: true },
    },
    {
      path: '/trip/:tripId/spots',
      redirect: (to) => ({
        path: `/trip/${to.params.tripId}/excursions`,
        query: { group: 'spots', ...to.query },
      }),
    },
    {
      path: '/trip/:tripId/calendar',
      name: 'calendar',
      component: ScheduleView,
      props: { standalone: true },
    },
    {
      path: '/trip/:tripId/travel',
      redirect: (to) => ({
        path: `/trip/${to.params.tripId}/excursions`,
        query: { ...to.query, group: 'tours', tourRole: 'arrival,departure,onward' },
      }),
    },
    {
      path: '/trip/:tripId/accommodation',
      redirect: (to) => ({
        path: `/trip/${to.params.tripId}/excursions`,
        query: { ...to.query, category: 'Unterkunft' },
      }),
    },
    {
      path: '/trip/:tripId/budget',
      name: 'budget',
      component: () => import('../views/BudgetView.vue'),
    },
    {
      path: '/trip/:tripId/notes',
      name: 'notes',
      component: () => import('../views/NotesView.vue'),
    },
    {
      path: '/trip/:tripId/diary',
      name: 'diary',
      component: () => import('../views/DiaryView.vue'),
    },
    {
      path: '/trip/:tripId/photos',
      name: 'photos',
      component: () => import('../views/PhotosView.vue'),
    },
    {
      path: '/trip/:tripId/trash',
      name: 'trash',
      component: () => import('../views/TrashView.vue'),
    },

    // Legacy-Routen ohne :tripId: Platzhalter-Pfade, werden im beforeEach Guard auf
    // /trip/:currentTripId/... weitergeleitet
    { path: '/', name: 'legacy-dashboard', component: () => import('../views/DashboardView.vue') },
    { path: '/listen', name: 'legacy-listen', component: () => import('../views/ListenView.vue') },
    { path: '/packing', redirect: '/listen?tab=packing' },
    { path: '/shopping', redirect: '/listen?tab=shopping' },
    { path: '/todo', redirect: '/listen?tab=todo' },
    {
      path: '/excursions/:excursionId(\\d+)?',
      name: 'legacy-excursions',
      component: () => import('../views/ExcursionsView.vue'),
      meta: { isMapView: true },
    },
    {
      path: '/excursions/:excursionId(\\d+)/spots/:spotId(\\d+)',
      name: 'legacy-excursion-spot-detail',
      component: () => import('../views/ExcursionsView.vue'),
      meta: { isMapView: true },
    },
    {
      path: '/spots/:spotId(\\d+)',
      name: 'legacy-spot-detail',
      component: () => import('../views/ExcursionsView.vue'),
      meta: { isMapView: true },
    },
    { path: '/spots', redirect: '/excursions?group=spots' },
    {
      path: '/calendar',
      name: 'legacy-calendar',
      component: ScheduleView,
      props: { standalone: true },
    },
    {
      path: '/travel',
      redirect: (to) => ({
        path: '/excursions',
        query: { ...to.query, group: 'tours', tourRole: 'arrival,departure,onward' },
      }),
    },
    {
      path: '/accommodation',
      redirect: (to) => ({
        path: '/excursions',
        query: { ...to.query, category: 'Unterkunft' },
      }),
    },
    { path: '/budget', name: 'legacy-budget', component: () => import('../views/BudgetView.vue') },
    { path: '/notes', name: 'legacy-notes', component: () => import('../views/NotesView.vue') },
    { path: '/diary', name: 'legacy-diary', component: () => import('../views/DiaryView.vue') },
    { path: '/photos', name: 'legacy-photos', component: () => import('../views/PhotosView.vue') },
    { path: '/trash', name: 'legacy-trash', component: () => import('../views/TrashView.vue') },
  ],
});

const PUBLIC_ROUTE_NAMES = new Set([
  'login',
  'reset-password',
  'verify-email',
  'privacy',
  'imprint',
]);

const GLOBAL_ROUTE_NAMES = new Set([
  'trips',
  'invite-join',
  'settings',
  'security-check',
  'reset-password',
  'verify-email',
  'privacy',
  'imprint',
]);

router.beforeEach(async (to) => {
  isNavigating.value = true;
  navigatingTo.value = to.path;

  const auth = useAuthStore();

  if (!auth.checked) {
    await auth.checkSession();
  }

  // Einmalig nach bestätigter Session laden (load() ist intern gegen Mehrfachaufrufe abgesichert)
  // - Icons rendern app-weit (AppIcon.vue), nicht erst nach einem Besuch der Einstellungs-Ansicht wie bei
  // den Push-Präferenzen.
  if (auth.user) {
    useIconStyleStore().load();
    useUiSettingsStore().load();
  }

  const routeName = String(to.name ?? '');
  const isPublicRoute = PUBLIC_ROUTE_NAMES.has(routeName);

  if (!isPublicRoute && !auth.user) {
    return to.name === 'invite-join'
      ? { name: 'login', query: { redirect: to.fullPath } }
      : { name: 'login' };
  }

  if (to.name === 'login' && auth.user) {
    const redirectTarget = sanitizeRedirectPath(to.query.redirect);

    if (redirectTarget) {
      return redirectTarget;
    }

    const tripStore = useTripStore();
    await tripStore.ensureLoaded();

    return tripStore.currentTripId != null
      ? { path: `/trip/${tripStore.currentTripId}` }
      : { name: 'trips' };
  }

  // Für alle nicht-Login Routen bei eingeloggtem Nutzer: sicherstellen, dass Trips geladen sind
  const isGlobalRoute = GLOBAL_ROUTE_NAMES.has(routeName);

  if (auth.user && !isGlobalRoute) {
    const tripStore = useTripStore();
    await tripStore.ensureLoaded();

    // 1. Wenn eine :tripId in den Parametern übergeben wurde
    if (to.params.tripId) {
      const paramTripId = Number(to.params.tripId);

      if (!Number.isFinite(paramTripId) || !tripStore.hasTrip(paramTripId)) {
        useToast().showToast({
          message: 'Kein Zugriff auf diesen Urlaub oder nicht gefunden',
          type: 'error',
        });
        return { name: 'trips' };
      }

      if (tripStore.currentTripId !== paramTripId) {
        tripStore.selectTrip(paramTripId);
      }
    } else {
      // 2. Legacy-Routen ohne :tripId (z. B. /, /listen, /excursions, ...)
      const subpath = to.path === '/' ? '' : to.path;

      if (tripStore.currentTripId != null) {
        return {
          path: `/trip/${tripStore.currentTripId}${subpath}`,
          query: to.query,
          hash: to.hash,
        };
      }

      return { name: 'trips' };
    }
  }

  // Auf Desktop ist der Kalender bereits als globale Schublade gemountet (App.vue) – ein direkter
  // Aufruf dieser Mobil-Seiten-Route (z. B. per eingetippter URL, kein Nav-Link dorthin auf
  // Desktop) würde dieselbe Komponente sonst ein zweites Mal unabhängig mounten (doppelte
  // API-Aufrufe, zwei auseinanderlaufende lokale Zustände).
  if (
    to.name === 'calendar' &&
    !useTripStore().isGuestView &&
    window.matchMedia(MEDIA_QUERIES.desktop).matches
  ) {
    const tripId = to.params.tripId ? String(to.params.tripId) : '';
    return tripId ? { path: `/trip/${tripId}` } : { name: 'trips' };
  }

  return true;
});

router.afterEach(() => {
  isNavigating.value = false;
  navigatingTo.value = null;

  if (typeof document !== 'undefined' && document.body.style.overflow === 'hidden') {
    const modalStore = useModalStore();

    if (modalStore.activeStack.length === 0) {
      document.body.style.overflow = '';
    }
  }
});

router.onError(() => {
  isNavigating.value = false;
  navigatingTo.value = null;
});

export default router;
