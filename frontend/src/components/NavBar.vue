<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useNavConfigStore } from '../stores/navConfig';
import { useLiveSyncStore } from '../stores/liveSync';
import { SECTION_ICON_DEFS } from '../utils/sectionIcons';
import { NAV_LINKS, type NavLinkDef } from '../utils/navLinks';
import { NAV_LINK_COLORS } from '../utils/widgetColors';
import { useIconStyleStore } from '../stores/iconStyle';
import { useTripStore } from '../stores/trip';
import { useIsDesktop } from '../composables/useIsDesktop';
import AppIcon from './AppIcon.vue';
import UnseenDot from './primitives/UnseenDot.vue';

const props = withDefaults(
  defineProps<{
    embedded?: boolean;
  }>(),
  {
    embedded: false,
  }
);

const route = useRoute();
const navConfig = useNavConfigStore();
const liveSync = useLiveSyncStore();
const tripStore = useTripStore();
const iconStyle = useIconStyleStore();
const isDesktop = useIsDesktop();

// Schubladen (Drawer.vue) kleben ebenfalls "oben" fest und müssen wissen, wie viel Platz die
// NavBar dort tatsächlich einnimmt, um sie nicht zu überdecken – siehe --navbar-offset in
// style.css. Höhe hängt vom Breakpoint (mobil/Desktop) und der jeweiligen Positions-Einstellung
// ab, daher live per ResizeObserver statt fest verdrahtet.
const navEl = ref<HTMLElement | null>(null);
let resizeObserver: ResizeObserver | null = null;

function updateOffset() {
  if (props.embedded) {
    document.documentElement.style.setProperty('--navbar-offset', '0px');
    document.documentElement.style.setProperty('--navbar-bottom-offset', '0px');
    return;
  }

  const height = navEl.value ? navEl.value.getBoundingClientRect().height : 0;
  // Die schwebende Pille hat zusätzlich zu ihrer eigenen Höhe noch einen Rand-Abstand zum
  // Viewport-Rand (var(--space-4)) - der muss mit in den reservierten Content-Abstand einfließen,
  // sonst würde scrollbarer Inhalt optisch bis unter die Pille statt sauber darüber enden.
  const FALLBACK_FLOATING_GAP_PX = 16;
  const floatingGap =
    parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--space-4')) ||
    FALLBACK_FLOATING_GAP_PX;
  document.documentElement.style.setProperty('--navbar-offset', '0px');
  document.documentElement.style.setProperty(
    '--navbar-bottom-offset',
    `${height > 0 ? height + floatingGap : 0}px`
  );
}

// Aktive Hervorhebung gleitet per JS-gemessener transform/width-Animation zwischen den Nav-Punkten
// statt hart umzuschalten (gleiches Grundprinzip wie SegmentedToggle.vue's Pille) - anders als dort
// haben Nav-Links aber unterschiedliche Breiten und eine dynamische, nutzerkonfigurierbare Anzahl
// (navConfig.ts), ein reines CSS-Grid mit gleich breiten Spalten funktioniert hier also nicht. Statt
// dessen wird die tatsächliche Position/Breite des aktiven `.link`-Elements per offsetLeft/
// offsetWidth ausgelesen und einem absolut positionierten Geschwister-Element zugewiesen.
const linksEl = ref<HTMLElement | null>(null);
const highlightLeft = ref(0);
const highlightWidth = ref(0);
const highlightVisible = ref(false);

const isMapViewRoute = computed(
  () =>
    Boolean(route.meta?.isMapView) ||
    route.path.includes('/excursions') ||
    route.path.includes('/spots')
);

const isTravelActive = computed(() => {
  if (!isMapViewRoute.value) {
    return false;
  }

  const tourRole = route.query.tourRole;

  if (!tourRole) {
    return false;
  }

  const roles = (Array.isArray(tourRole) ? tourRole.join(',') : String(tourRole)).split(',');
  return roles.includes('arrival') || roles.includes('departure') || roles.includes('onward');
});

const isAccommodationActive = computed(() => {
  if (!isMapViewRoute.value) {
    return false;
  }

  const category = route.query.category;

  if (!category) {
    return false;
  }

  const categories = (Array.isArray(category) ? category.join(',') : String(category)).split(',');
  return categories.includes('Unterkunft');
});

const isDashboardActive = computed(() => {
  const targetPath = tripStore.currentTripId ? `/trip/${tripStore.currentTripId}` : '/';
  return route.path === targetPath || route.path === `${targetPath}/`;
});

function isLinkActive(link: NavLinkDef): boolean {
  if (link.key === 'accommodation') {
    return isAccommodationActive.value;
  }

  if (link.key === 'travel') {
    return isTravelActive.value;
  }

  if (link.key === 'excursions') {
    const travelVisible = visibleLinks.value.some(
      (candidateLink) => candidateLink.key === 'travel'
    );

    if (travelVisible && isTravelActive.value) {
      return false;
    }

    const accommodationVisible = visibleLinks.value.some(
      (candidateLink) => candidateLink.key === 'accommodation'
    );

    if (accommodationVisible && isAccommodationActive.value) {
      return false;
    }

    return isMapViewRoute.value;
  }

  const targetPath = tripStore.currentTripId
    ? `/trip/${tripStore.currentTripId}${link.to}`
    : link.to;
  return route.path.startsWith(targetPath);
}

function getLinkTarget(link: NavLinkDef) {
  if (link.key === 'travel') {
    const basePath = tripStore.currentTripId
      ? `/trip/${tripStore.currentTripId}/excursions`
      : '/excursions';
    return {
      path: basePath,
      query: { group: 'tours', tourRole: 'arrival,departure,onward' },
    };
  }

  if (link.key === 'accommodation') {
    const basePath = tripStore.currentTripId
      ? `/trip/${tripStore.currentTripId}/excursions`
      : '/excursions';
    return {
      path: basePath,
      query: { category: 'Unterkunft' },
    };
  }

  return tripStore.currentTripId ? `/trip/${tripStore.currentTripId}${link.to}` : link.to;
}

function updateHighlight() {
  const activeEl = linksEl.value?.querySelector<HTMLElement>(
    '.link.active, .link.router-link-active:not(.custom-inactive)'
  );

  if (!activeEl) {
    highlightVisible.value = false;
    return;
  }

  highlightLeft.value = activeEl.offsetLeft;
  highlightWidth.value = activeEl.offsetWidth;
  highlightVisible.value = true;
}

onMounted(() => {
  resizeObserver = new ResizeObserver(() => {
    updateOffset();
    updateHighlight();
  });

  if (navEl.value) {
    resizeObserver.observe(navEl.value);
  }

  updateOffset();
  nextTick(updateHighlight);
});

onUnmounted(() => {
  resizeObserver?.disconnect();
  document.documentElement.style.setProperty('--navbar-offset', '0px');
  document.documentElement.style.setProperty('--navbar-bottom-offset', '0px');
});

watch(() => props.embedded, updateOffset);

// "Übersicht" (Dashboard) bleibt fix, nicht Teil der konfigurierbaren Liste (siehe navLinks.ts) -
// zentraler Einstiegspunkt der App, soll nicht ausblendbar/verschiebbar sein.
const DASHBOARD_LINK: NavLinkDef = {
  key: 'dashboard',
  to: '/',
  label: 'Übersicht',
  icon: SECTION_ICON_DEFS.dashboard,
};

const GUEST_NAV_LINK_KEYS = ['excursions', 'diary', 'photos'] as const;

// Sichtbare Einträge in der vom Nutzer konfigurierten Reihenfolge (siehe stores/navConfig.ts,
// SettingsView.vue) - ausgeblendete Einträge werden hier bereits rausgefiltert, nicht erst im
// Template, damit z. B. der "Touren neben Karte"-Sondereinschub unten unverändert funktioniert.
// Für Gäste (und im „Als Gast ansehen“-Vorschaumodus) fix: Übersicht (oben) + Karte + Tagebuch.
const visibleLinks = computed<NavLinkDef[]>(() => {
  if (tripStore.isGuestView) {
    return GUEST_NAV_LINK_KEYS.map((key) => NAV_LINKS.find((def) => def.key === key)).filter(
      (def): def is NavLinkDef => !!def
    );
  }

  return navConfig
    .getEffectiveEntries(isDesktop.value)
    .filter((e) => e.visible)
    .map((e) => NAV_LINKS.find((def) => def.key === e.key))
    .filter((def): def is NavLinkDef => !!def);
});

// route.fullPath (nicht nur .path) reicht auch für den seltenen Fall, dass sich nur Query/Hash
// ändern und `router-link-active` dadurch nicht neu berechnet wird - dann bleibt updateHighlight()
// einfach ein No-Op, da sich die aktive Klasse nicht verschiebt. visibleLinks zusätzlich beobachten,
// da sich Breite/Position aller Links ändert, sobald Einträge in SettingsView.vue aus-/eingeblendet
// werden.
watch([() => route.fullPath, visibleLinks], () => {
  nextTick(() => {
    updateOffset();
    updateHighlight();
  });
});

function hasUnseenAny(link: NavLinkDef): boolean {
  if (link.domain) {
    return liveSync.hasUnseen(link.domain);
  }

  if (link.domains) {
    return link.domains.some((domain) => liveSync.hasUnseen(domain));
  }

  return false;
}

// Scrollt ein angeklicktes Nav-Icon vollständig in den sichtbaren Bereich – wichtig auf
// mobilen Geräten, wo die Leiste horizontal scrollt und rechte Icons teils abgeschnitten sind.
function onLinkClick(event: MouseEvent) {
  (event.currentTarget as HTMLElement).scrollIntoView({
    behavior: 'smooth',
    inline: 'nearest',
    block: 'nearest',
  });
}
</script>

<template>
  <nav ref="navEl" class="navbar" :class="props.embedded ? 'embedded' : 'floating-bottom'">
    <div class="links" ref="linksEl">
      <!-- Gleitende Hervorhebung hinter den Links (siehe updateHighlight() oben) - ein einzelnes
           Element statt einer Hintergrundfarbe je aktivem .link, damit sich beim Wechseln eine
           durchgehende Bewegung statt eines harten Umschaltens ergibt. -->
      <span
        class="nav-highlight"
        :class="{ visible: highlightVisible }"
        :style="{ transform: `translateX(${highlightLeft}px)`, width: `${highlightWidth}px` }"
        aria-hidden="true"
      ></span>
      <!-- Übersicht (Dashboard) ganz links, noch vor dem mobilen Kalender-Link: der zentrale
           Einstiegspunkt der App soll auf mobile immer der allererste (am wenigsten wegscrollte)
           Nav-Punkt sein. -->
      <router-link
        :to="tripStore.currentTripId ? `/trip/${tripStore.currentTripId}` : '/'"
        class="link"
        :class="{ active: isDashboardActive, 'custom-inactive': !isDashboardActive }"
        @click="onLinkClick"
      >
        <AppIcon
          class="icon"
          :icon="DASHBOARD_LINK.icon"
          group="navigation"
          :active="isDashboardActive"
          :color="iconStyle.navColored ? NAV_LINK_COLORS.get('dashboard') : undefined"
        />
        <span class="label">{{ DASHBOARD_LINK.label }}</span>
      </router-link>
      <router-link
        v-for="link in visibleLinks"
        :key="link.key"
        :to="getLinkTarget(link)"
        class="link"
        :class="{ active: isLinkActive(link), 'custom-inactive': !isLinkActive(link) }"
        @click="onLinkClick"
      >
        <span class="icon-wrap">
          <AppIcon
            class="icon"
            :icon="link.icon"
            group="navigation"
            :active="isLinkActive(link)"
            :color="iconStyle.navColored ? NAV_LINK_COLORS.get(link.key) : undefined"
          />
          <UnseenDot v-if="hasUnseenAny(link)" />
        </span>
        <span class="label">{{ link.label }}</span>
      </router-link>
    </div>
  </nav>
</template>

<style scoped>
.navbar {
  display: flex;
  align-items: center;
  box-sizing: border-box;
}

.navbar.embedded {
  position: static;
  background: transparent;
  border: none;
  box-shadow: none;
  padding: var(--space-1-5);
  margin: calc(-1 * var(--space-1-5));
  overflow-x: auto;
  overflow-y: hidden;
  max-width: calc(100% + var(--space-1-5) * 2);
  z-index: 1;
}

.navbar.embedded .links {
  align-items: center;
}

.navbar.embedded .link {
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: var(--space-2) var(--space-3);
  gap: 1px;
  border-radius: var(--radius-pill);
  corner-shape: round;
  min-width: 44px;
}

.navbar.embedded .label {
  font-size: var(--font-size-xs);
  font-weight: 500;
  line-height: var(--line-height-tight);
  letter-spacing: 0.01em;
}

/* Schwebende Pille am unteren Bildschirmrand: width: fit-content sorgt dafür, dass die Leiste bei
   wenigen Menüpunkten (z. B. 3 oder 4) kompakt zusammen schrumpft und kein unnötiger Leerraum entsteht.
   Die Maximalbreite nutzt den Platz zu den Bildschirmrändern bis auf var(--space-2) (8px) aus,
   sodass auch 6 Menüpunkte bequem ohne horizontales Scrollen hineinpassen (z. B. auf 390px-Viewports).
   Erst ab 7 Menüpunkten greift overflow-x: auto. */
.navbar.floating-bottom {
  position: fixed;
  top: auto;
  bottom: var(--space-4);
  left: 0;
  right: 0;
  margin-inline: auto;
  width: fit-content;
  max-width: calc(
    100vw - max(var(--space-2), env(safe-area-inset-left, 0px)) -
      max(var(--space-2), env(safe-area-inset-right, 0px))
  );
  padding: var(--space-1-5);
  border: 1px solid var(--color-surface-glass-border);
  border-radius: var(--radius-pill);
  background: var(--color-surface-glass);
  backdrop-filter: var(--backdrop-blur-md);
  box-shadow: var(--shadow-floating-island);
  z-index: var(--z-nav, 100);
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: none;
}

.navbar.floating-bottom::-webkit-scrollbar {
  display: none;
}

.navbar.floating-bottom .links {
  gap: var(--space-2xs);
}

.navbar.floating-bottom .link {
  padding: var(--space-xs) var(--space-sm);
}

.links {
  position: relative;
  display: flex;
  gap: var(--space-1);
  flex: 1;
  align-items: center;
}

/* Gleitende Hervorhebungs-Pille hinter den Links (siehe updateHighlight() im Script-Block) - ersetzt
   die vorher pro Link hart umgeschaltete Hintergrundfarbe durch ein einzelnes, per transform/width
   animiertes Element, das zwischen den Nav-Punkten hinüberrutscht (gleiches Grundprinzip wie
   SegmentedToggle.vue's .segmented-thumb). Volle Pille (border-radius:999px) statt Squircle - näher
   an Apples Tab-Bar-Sprache (z. B. Apple Podcasts), gleiche Konvention wie .navbar.floating-bottom/
   .category-nav (siehe DESIGN.md). "Größere Bewegung" laut DESIGN.md's Animations-Abschnitt (0.25s
   ease) statt der 0.15s-Mikro-Interaktions-Stufe, da die Pille teils über mehrere Nav-Punkte hinweg
   wandert statt nur an Ort und Stelle zu reagieren. */
.nav-highlight {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  background: var(--color-primary-tint);
  border: 1px solid color-mix(in srgb, var(--color-primary) 45%, transparent);
  border-radius: var(--radius-pill);
  opacity: 0;
  transition:
    transform 0.25s ease,
    width 0.25s ease,
    opacity 0.15s ease;
  pointer-events: none;
}

.nav-highlight.visible {
  opacity: 1;
}

.link {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-2xs);
  padding: var(--space-xs) 10px;
  border-radius: var(--radius-pill);
  corner-shape: round;
  color: var(--color-text-muted);
  text-decoration: none;
  font-size: var(--font-size-xs);
  white-space: nowrap;
  min-width: 44px;
  min-height: 44px;
}

.link.active,
.link.router-link-active:not(.custom-inactive) {
  color: var(--color-primary-dark);
}

.link:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
  outline-offset: var(--focus-ring-offset, 2px);
  box-shadow: var(--focus-ring-halo);
}

/* Aktives Icon etwas leuchtender als die (dunklere) Textfarbe daneben - .icon bekommt AppIcon.vue's
   Default-color-Prop 'currentColor' (siehe dort), übernimmt diese Regel hier also automatisch für
   die Tabler-Variante. Wirkt bewusst NICHT bei aktivierter navColored-Einstellung (dort setzt
   AppIcon einen expliziten Farb-Prop pro Bereich, der als Inline-Style immer gewinnt) und auch
   nicht für die Emoji-Variante (Emoji ignorieren CSS color ohnehin). */
.link.active .icon,
.link.router-link-active:not(.custom-inactive) .icon {
  color: var(--color-primary);
}

.icon-wrap {
  position: relative;
  display: inline-flex;
}

.icon {
  font-size: var(--font-size-lg);
}
</style>
