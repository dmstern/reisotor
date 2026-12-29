<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, watch, ref } from 'vue';
import {
  MAX_DRAWER_WIDTH,
  MAX_DRAWER_WIDTH_COMPACT,
  MIN_DRAWER_WIDTH,
  useDrawersStore,
} from '../stores/drawers';
import { BREAKPOINTS } from '../tokens/breakpoints';
import AppIcon from './AppIcon.vue';
import ResizeHandle from './ResizeHandle.vue';
import IconButton from './primitives/IconButton.vue';
import UnseenDot from './primitives/UnseenDot.vue';
import { ACTION_ICONS } from '../utils/actionIcons';
import type { IconDef } from '../utils/icon';

const props = defineProps<{
  side: 'left' | 'right';
  open: boolean;
  label: string;
  icon: IconDef;
  width: number;
  hasUnseen?: boolean;
  /** Blendet nur die Lasche aus (den Klick-Einstieg), NICHT die Schublade selbst - die bleibt
   *  weiterhin über `open`/den Store programmatisch erreichbar. Aktuell ungenutzt (nur die
   *  Kalender-Schublade bleibt seit der Verschmelzung der Touren-Schublade in die Spots-Sicht
   *  übrig), die Drawer-Komponente unterstützt es aber weiterhin generisch. */
  hideTab?: boolean;
}>();
const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
  (e: 'update:width', value: number): void;
}>();

const drawers = useDrawersStore();
const panelEl = ref<HTMLDivElement | null>(null);
const tabBtnEl = ref<HTMLButtonElement | null>(null);

const FOCUSABLE_SELECTOR =
  'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

function findFirstVisibleFocusable(root: HTMLElement | null): HTMLElement | null {
  if (!root) {
    return null;
  }

  const candidates = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));

  for (const candidate of candidates) {
    if (candidate.closest('[inert]')) {
      continue;
    }

    const style = window.getComputedStyle(candidate);

    if (style.display === 'none' || style.visibility === 'hidden') {
      continue;
    }

    if (candidate.getClientRects().length > 0) {
      return candidate;
    }
  }

  return null;
}

async function toggle() {
  const nextOpen = !props.open;
  const wasTabFocused = document.activeElement === tabBtnEl.value;
  emit('update:open', nextOpen);

  if (nextOpen && wasTabFocused) {
    await nextTick();
    findFirstVisibleFocusable(panelEl.value)?.focus();
  }
}

async function closeDrawer() {
  const wasInsidePanel = Boolean(panelEl.value?.contains(document.activeElement));
  emit('update:open', false);

  if (wasInsidePanel) {
    await nextTick();
    tabBtnEl.value?.focus();
  }
}

// Maximieren nur auf Desktop nutzbar (siehe .maximize-btn CSS) – Mobil verhält sich ohnehin
// bereits wie "maximiert" (Panel als Vollbild-Overlay). Zustand liegt zentral im Store statt lokal,
// da eine maximierte Schublade die jeweils andere automatisch zuklappen und deren Lasche
// deaktivieren muss (siehe drawers.maximize()).
const maximized = computed(() => drawers.maximizedSide === props.side);
const tabDisabled = computed(
  () => drawers.maximizedSide !== null && drawers.maximizedSide !== props.side
);

// Der Wechsel zwischen "normal" (sticky, Flex-Geschwister) und "maximiert" (fixed, Vollbild) lässt
// sich nicht per reiner CSS-Transition animieren – der Sprung von sticky zu fixed ist nicht
// interpolierbar. Stattdessen FLIP-Technik: alte Bildschirmposition/-größe vor der Änderung messen,
// nach der Änderung erneut messen, die Differenz per (sehr wohl animierbarem) transform "rückgängig"
// setzen und dann zur Zielgröße zurück-transitionieren – so sieht der Nutzer ein flüssiges
// Auf-/Zuklappen statt eines harten Sprungs und versteht dadurch, was gerade passiert ist.
async function toggleMaximize() {
  const el = panelEl.value;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const first = el && !reduceMotion ? el.getBoundingClientRect() : null;

  if (maximized.value) {
    drawers.restoreMaximized();
  } else {
    drawers.maximize(props.side);
  }

  if (!el || !first) {
    return;
  }

  await nextTick();
  const last = el.getBoundingClientRect();
  const dx = first.left - last.left;
  const dy = first.top - last.top;
  const scaleX = last.width ? first.width / last.width : 1;
  const scaleY = last.height ? first.height / last.height : 1;

  if (!dx && !dy && scaleX === 1 && scaleY === 1) {
    return;
  }

  el.style.transition = 'none';
  el.style.transformOrigin = 'top left';
  el.style.transform = `translate(${dx}px, ${dy}px) scale(${scaleX}, ${scaleY})`;
  void el.offsetWidth; // Reflow erzwingen, damit die Startposition tatsächlich gerendert wird.
  el.style.transition = 'transform var(--duration-slow) var(--ease-out-expo)';
  el.style.transform = 'none';

  const cleanup = () => {
    el.style.transition = '';
    el.style.transform = '';
    el.style.transformOrigin = '';
    el.removeEventListener('transitionend', cleanup);
  };

  el.addEventListener('transitionend', cleanup);
}

// Schließt man die gerade maximierte Schublade über ihre eigene Lasche, soll sie nicht als
// "maximiert" hängen bleiben (sonst zeigt der Store beim nächsten Öffnen wieder Vollbild an).
watch(
  () => props.open,
  (open) => {
    if (!open && maximized.value) {
      drawers.restoreMaximized();
    }
  }
);

// Fensterbreite zur Deckelung auf Zwischengrößen (<1280px max 320px, ab 1280px max 860px)
const WIDE_VIEWPORT_MIN_WIDTH = 1280;
const windowWidth = ref(
  typeof window !== 'undefined' ? window.innerWidth : WIDE_VIEWPORT_MIN_WIDTH
);

function onWindowResize() {
  windowWidth.value = window.innerWidth;
}

onMounted(() => {
  window.addEventListener('resize', onWindowResize);
});

function getMaxWidth(): number {
  return windowWidth.value < WIDE_VIEWPORT_MIN_WIDTH ? MAX_DRAWER_WIDTH_COMPACT : MAX_DRAWER_WIDTH;
}

const effectiveWidth = computed(() => Math.min(getMaxWidth(), props.width));

const isCompact = computed(() => {
  if (maximized.value) {
    return false;
  }

  const panelWidth =
    windowWidth.value < BREAKPOINTS.desktop ? windowWidth.value : effectiveWidth.value;
  return panelWidth <= BREAKPOINTS.mobileSm;
});

// Anfasser zum Grösser-/Kleinerziehen der Schublade (Pointer Events statt separater Maus-/Touch-
// Handler, damit derselbe Code auch auf Tablets funktioniert).
const resizing = ref(false);
let startX = 0;
let startWidth = 0;
let activeTarget: HTMLElement | null = null;
let activePointerId: number | null = null;

function onResizeStart(event: PointerEvent) {
  if (event.button !== 0) {
    return;
  }

  resizing.value = true;
  startX = event.clientX;
  startWidth = effectiveWidth.value;
  activePointerId = event.pointerId;
  activeTarget = (event.currentTarget as HTMLElement) ?? (event.target as HTMLElement);

  if (activeTarget?.setPointerCapture && activePointerId !== null) {
    try {
      activeTarget.setPointerCapture(activePointerId);
    } catch {
      // Ignorieren falls vom Browser nicht unterstützt
    }
  }

  document.body.classList.add('resizing-col');
  window.addEventListener('pointermove', onResizeMove);
  window.addEventListener('pointerup', onResizeEnd);
  window.addEventListener('pointercancel', onResizeEnd);
  event.preventDefault();
}

function onResizeMove(event: PointerEvent) {
  if (!resizing.value) {
    return;
  }

  const delta = event.clientX - startX;
  // Linke Schublade: nach rechts ziehen vergrößert. Rechte Schublade: nach links ziehen vergrößert.
  const signedDelta = props.side === 'left' ? delta : -delta;
  const next = Math.min(getMaxWidth(), Math.max(MIN_DRAWER_WIDTH, startWidth + signedDelta));
  emit('update:width', next);
}

function onResizeEnd() {
  if (!resizing.value) {
    return;
  }

  resizing.value = false;

  if (activeTarget && activePointerId !== null) {
    try {
      activeTarget.releasePointerCapture(activePointerId);
    } catch {
      // Ignorieren falls nicht mehr gekoppelt
    }

    activePointerId = null;
    activeTarget = null;
  }

  document.body.classList.remove('resizing-col');
  window.removeEventListener('pointermove', onResizeMove);
  window.removeEventListener('pointerup', onResizeEnd);
  window.removeEventListener('pointercancel', onResizeEnd);
}

onBeforeUnmount(() => {
  onResizeEnd();
  window.removeEventListener('resize', onWindowResize);
});
</script>

<template>
  <div
    class="drawer"
    :class="[side, { open, maximized, resizing }]"
    :style="{ '--drawer-width': `${effectiveWidth}px` }"
  >
    <button
      v-if="!hideTab"
      ref="tabBtnEl"
      type="button"
      class="drawer-tab"
      :aria-expanded="open"
      :aria-label="(open ? 'Schließen: ' : 'Öffnen: ') + label"
      :disabled="tabDisabled"
      @click="toggle"
    >
      <span class="tab-icon-wrap">
        <AppIcon class="tab-icon" :size="18" :icon="icon" group="navigation" :active="open" />
        <UnseenDot v-if="hasUnseen" />
      </span>
      <span class="tab-label">{{ label }}</span>
    </button>
    <div
      v-if="open"
      class="drawer-backdrop"
      aria-hidden="true"
      @click="emit('update:open', false)"
    ></div>
    <div ref="panelEl" class="drawer-panel" :class="{ 'is-compact': isCompact }" :inert="!open">
      <div v-if="open" class="drawer-header-actions">
        <IconButton
          class="maximize-btn"
          variant="ghost"
          size="md"
          :icon="ACTION_ICONS.minimize"
          v-if="maximized"
          :aria-pressed="true"
          aria-label="Verkleinern: Kalender"
          title="Verkleinern"
          @click="toggleMaximize"
        />
        <IconButton
          class="maximize-btn"
          variant="ghost"
          size="md"
          :icon="ACTION_ICONS.maximize"
          v-else
          :aria-pressed="false"
          aria-label="Maximieren: Kalender"
          title="Maximieren"
          @click="toggleMaximize"
        />
        <IconButton
          class="close-drawer-btn"
          variant="ghost"
          size="md"
          :icon="ACTION_ICONS.close"
          :aria-label="'Schließen: ' + label"
          title="Schließen"
          @click="closeDrawer"
        />
      </div>
      <div class="drawer-content"><slot /></div>
    </div>
    <!-- Bewusst AUSSERHALB von .drawer-panel (statt wie früher darin verschachtelt): .drawer-panel
         ist scrollbar (overflow-y:auto) und clippt (overflow-x:hidden) alles, was über seinen
         eigenen Rand hinausragt – ein Anfasser, der teilweise außerhalb des Panels liegen soll (um
         nicht mit dem nativen Scrollbalken um dieselben Pixel zu konkurrieren), würde dort
         unsichtbar/nicht klickbar. Als Geschwister-Element mit eigener fixed-Positionierung (analog
         zu .drawer-panel selbst) liegt er stattdessen im eigens dafür vorgesehenen Zwischenraum
         zwischen Panel und Lasche (siehe --drawer-handle-gap unten), außerhalb jeder Clip-Box. -->
    <ResizeHandle
      v-if="open"
      :label="`Breite von ${label} anpassen`"
      :is-resizing="resizing"
      @pointerdown="onResizeStart"
    />
  </div>
</template>

<style lang="scss" scoped>
.drawer {
  /* Fester Zwischenraum zwischen Schublade und Ausklapp-Lasche, in dem der Größen-Anfasser
     (.resize-handle) exklusiv liegt – überlappt dadurch nie mit dem nativen Scrollbalken des
     Panels (dessen Breite je nach Betriebssystem/Browser variiert), egal wie breit dieser
     tatsächlich ist. */
  --drawer-handle-gap: var(--space-md);
}

/* Mobil (Default): Panel als fixed Overlay, Tab bleibt als touch-tauglicher Griff permanent am
   Bildschirmrand sichtbar. Wächst zusätzlich bei Hover (Desktop-Maus) für präziseres Klicken,
   ohne die Grundgröße dauerhaft so groß zu machen, dass sie Inhalte am Rand überlagert.
   Kalender/Touren nutzen Drawer.vue inzwischen nur noch auf Desktop (App.vue rendert es dort
   gar nicht mehr, siehe App.vue/router/index.ts – auf Mobil ersetzen eigene Seiten dieselben
   Schubladen-Inhalte), diese mobile Darstellung bleibt hier trotzdem als generisches, für sich
   responsives Verhalten der Komponente erhalten. */
.drawer-tab {
  @include control-3d-raised;
  background-color: var(--color-surface);
  position: fixed;
  top: 50%;
  transform: translateY(-50%);
  z-index: 13;
  min-height: 72px;
  width: var(--drawer-tab-width);
  padding: var(--space-2) var(--space-1);
  border: var(--border-width) solid var(--color-border);
  corner-shape: squircle;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-1);
  cursor: pointer;
  color: var(--color-text-muted);
  transition:
    left var(--duration-slow) var(--ease-out-expo),
    right var(--duration-slow) var(--ease-out-expo),
    width var(--duration-fast) var(--ease-standard),
    min-height var(--duration-fast) var(--ease-standard),
    transform var(--duration-fast) var(--ease-standard),
    box-shadow var(--duration-fast) var(--ease-standard),
    color var(--duration-fast) var(--ease-standard),
    background-color var(--duration-fast) var(--ease-standard);
}

@include can-hover {
  .drawer-tab:hover:not(:disabled) {
    width: 46px;
    min-height: 84px;
    color: var(--color-primary-dark);
    box-shadow: var(--shadow-control-hover);
    translate: 0 0;
  }

  .drawer-tab:disabled:hover {
    width: var(--drawer-tab-width);
    min-height: 72px;
    color: var(--color-text-muted);
  }
}

.drawer-tab:active:not(:disabled) {
  transform: translateY(-50%) scale(0.985);
  translate: 0 0;
  box-shadow: var(--shadow-control-active);
}

.drawer-tab:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
  outline-offset: var(--focus-ring-offset, 2px);
  box-shadow: var(--focus-ring-halo);
}

.drawer-tab:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.drawer.left .drawer-tab {
  left: 0;
  border-left: none;
  border-radius: 0 var(--radius-sm-squircle) var(--radius-sm-squircle) 0;
  corner-shape: squircle;
}

.drawer.right .drawer-tab {
  right: 0;
  border-right: none;
  border-radius: var(--radius-sm-squircle) 0 0 var(--radius-sm-squircle);
  corner-shape: squircle;
}

/* Bei ausgeklappter Schublade übernimmt der Schließen-Button (oben im Panel) die Schließen-
   Funktion – die Lasche selbst wäre dann redundant und (da sie mobil ohnehin am äußersten Rand
   läge) auch optisch im Weg. Gilt jetzt für Mobil UND Desktop gleichermaßen (vorher nur Desktop,
   siehe @media weiter unten), auf Mobil ersetzt seitdem ebenfalls der Schließen-Button die Lasche
   statt sie nur an den (jetzt nicht mehr vorhandenen) Panel-Rand zu verschieben. */
.drawer.open .drawer-tab {
  display: none;
}

.tab-icon-wrap {
  position: relative;
  display: inline-flex;
}

.tab-icon {
  font-size: var(--font-size-lg);
  line-height: var(--line-height-none);
}

.tab-label {
  font-size: var(--font-size-xs);
  writing-mode: vertical-rl;
  text-orientation: mixed;
  white-space: nowrap;
}

/* top:56px/bottom:0 (statt vorher unter Einbeziehung von --navbar-offset/60px) lässt die Schublade
   bewusst bis zum Viewport-Rand reichen und dabei die NavBar überdecken (egal ob sie gerade oben
   oder unten positioniert ist, siehe stores/navPosition.ts) – nutzt den Platz voll aus UND
   verhindert, dass ein Tippen auf die (sonst darunter noch sichtbare/klickbare) NavBar versehentlich
   in einen anderen Tab navigiert, während man denkt, die Schublade sei noch im Weg. */
.drawer-backdrop {
  position: fixed;
  top: var(--app-header-height, 56px);
  bottom: 0;
  left: 0;
  right: 0;
  background: rgba(0, 0, 0, 0.35);
  z-index: 11;
}

.drawer-panel {
  position: fixed;
  top: var(--app-header-height, 56px);
  bottom: 0;
  /* Volle Breite auf Mobil (statt vorher min(85vw, var(--drawer-width))) – ausgeklappt ist eine
     Schublade auf Mobil ohnehin bereits gleichbedeutend mit "maximiert" (kein eigener Maximieren-
     Button dort, siehe .maximize-btn unten), soll den verfügbaren Platz dafür auch komplett nutzen. */
  width: 100vw;
  background: var(--color-surface);
  --scroll-fade-bg: var(--color-surface);
  --tab-bar-fade-bg: var(--color-surface);
  border: var(--border-width) solid var(--color-border);
  @include concentric-parent(
    $radius: var(--drawer-radius),
    $inset: var(--drawer-padding),
    $border: var(--border-width)
  );
  --card-radius: max(
    calc(var(--drawer-radius) - var(--drawer-padding) - var(--border-width)),
    var(--radius-sm)
  );
  box-shadow:
    inset 0 1px 0 var(--shadow-control-highlight),
    var(--shadow-md);
  z-index: 12;
  overflow-y: auto;
  container: drawer-panel / inline-size;
  /* Rein defensiv (kein bekannter aktueller Grund für horizontalen Überlauf) – .resize-handle liegt
     bewusst NICHT mehr innerhalb dieser Box (siehe dort), gerade damit overflow-x:hidden es nicht
     mit clippen kann. */
  overflow-x: hidden;
  transition:
    transform var(--duration-slow) var(--ease-out-expo),
    visibility var(--duration-slow);
}

.drawer-panel:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
  outline-offset: -3px;
  box-shadow:
    var(--focus-ring-halo),
    inset 0 1px 0 var(--shadow-control-highlight),
    var(--shadow-md);
}

.drawer:not(.open) .drawer-panel {
  visibility: hidden;
}

.drawer.left .drawer-panel {
  left: 0;
  transform: translateX(-100%);
}

.drawer.right .drawer-panel {
  right: 0;
  transform: translateX(100%);
}

.drawer.open .drawer-panel {
  transform: translateX(0);
}

.drawer-content {
  min-height: 100%;
  min-width: 0;
}

/* Nur Positionierung/Größe hier – die eigentliche Anfasser-Optik (Hover-Hintergrund, zentrierter
   Griff-Strich) kommt aus der geteilten .resize-grip-Klasse (style.css), damit sie überall gleich
   aussieht (z. B. ExcursionsView.vue's Anfasser zwischen Spots-Liste und Karte nutzt dieselbe
   Klasse). */
/* Auf Mobil kein Anfasser: das Panel ist dort immer 100vw breit (siehe .drawer-panel oben), eine
   Größenänderung gibt es nicht. Erst auf Desktop wieder eingeblendet (siehe @media unten). */
.resize-handle {
  display: none;
  z-index: 5;
}

.drawer-header-actions {
  position: absolute;
  top: var(--space-2);
  right: var(--space-2);
  display: flex;
  align-items: center;
  gap: var(--space-2);
  z-index: 14;
  transition:
    top var(--duration-base) var(--ease-out-expo),
    right var(--duration-base) var(--ease-out-expo);
}

/* Maximieren gibt es nur auf Desktop (siehe @media unten) */
.maximize-btn {
  display: none;
}

/* Desktop: Panel wird echtes Flex-Geschwisterelement (schiebt den Arbeitsbereich zur Seite),
   kein Overlay/Backdrop mehr. App.vue setzt display:flex auf den umgebenden .app-shell-Container;
   die Reihenfolge der Flex-Kinder (Tab vs. Panel) steuert `order` statt DOM-Reihenfolge. */
@include media-up('desktop') {
  .drawer {
    display: flex;
    align-items: stretch;
  }

  .drawer-header-actions {
    top: var(--drawer-padding);
    right: var(--drawer-padding);
    gap: var(--space-xs);
  }

  .drawer-backdrop {
    display: none;
  }

  /* position:sticky statt static: .drawer ist (wie .drawer-panel) auf die volle Höhe des
     Hauptinhalts gestreckt (.app-shell/.drawer align-items:stretch) – mit align-self:center hängt
     die vertikale Position des Tabs dadurch von der GESAMTEN Dokumenthöhe ab und "scrollt" bei
     langen Seiten sichtbar mit, statt am Viewport zu kleben. Sticky + top:50% + translateY(-50%)
     ist derselbe Trick wie beim Panel selbst (top: calc(...)), nur mit 50% als Schwelle: der Tab
     rutscht dadurch beim Scrollen nie höher als vertikal mittig im sichtbaren Bereich. */
  .drawer-tab {
    position: sticky;
    top: 50%;
    transform: translateY(-50%);
    min-height: auto;
    align-self: flex-start;
  }

  /* Auf Desktop ist der Tab ein echtes Flex-Geschwisterelement neben dem Hauptinhalt – eine
     Breitenänderung bei Hover (wie mobil) würde den Arbeitsbereich seitlich verschieben. Der
     Vergrößerungseffekt läuft hier stattdessen rein visuell zusätzlich über scale() (kombiniert
     mit dem translateY(-50%) von oben, sonst spränge der Tab beim Hover aus der Zentrierung), das
     nimmt keinen Platz im Flex-Layout ein und schiebt daher nichts. */
  @include can-hover {
    .drawer-tab:hover:not(:disabled) {
      width: var(--drawer-tab-width, 32px);
      min-height: auto;
      transform: translateY(-50%) scale(1.4);
    }

    .drawer-tab:disabled:hover {
      width: var(--drawer-tab-width, 32px);
      min-height: auto;
      transform: translateY(-50%);
    }

    .drawer.left .drawer-tab:hover:not(:disabled) {
      transform-origin: left center;
    }

    .drawer.right .drawer-tab:hover:not(:disabled) {
      transform-origin: right center;
    }
  }

  /* left/right stammen aus der mobilen position:fixed-Darstellung und wirkten bei position:static
     bisher folgenlos mit (statische Elemente ignorieren sie komplett). Jetzt, wo der Tab auf
     Desktop position:sticky ist, würden sie sonst als (hier ungewollte) horizontale
     Sticky-Schwellen aktiv – die horizontale Position kommt auf Desktop ausschließlich aus dem
     Flex-`order`. Bewusst OHNE margin zum Panel hin (frühere Version hatte hier
     margin-left/-right: var(--drawer-handle-gap) für Abstand im geöffneten Zustand) – die Lasche
     ist jetzt bei geöffneter Schublade ohnehin komplett ausgeblendet (siehe .drawer.open
     .drawer-tab weiter unten), ein Abstand zum (dann unsichtbaren) Panel wird nicht mehr gebraucht.
     Ohne diesen Rest-Margin klebt die Lasche im geschlossenen Zustand jetzt korrekt direkt am
     Bildschirmrand statt mit ungewolltem Abstand davor zu schweben. */
  .drawer.left .drawer-tab {
    order: 2;
    left: auto;
  }
  .drawer.right .drawer-tab {
    order: 1;
    right: auto;
  }

  /* Auf Desktop ist .drawer-panel nicht mehr auf 85vw gedeckelt (siehe .drawer-panel weiter unten,
     width: var(--drawer-width)) – der Anfasser muss der ungeklammerten Breite folgen, sonst
     driftet er bei sehr breiten Schubladen vom tatsächlichen Panel-Rand weg. bottom:0 statt 60px,
     da hier keine untere Navigationsleiste im Weg ist (siehe .drawer-panel's eigenes bottom:auto/
     max-height weiter unten). display:flex hebt das mobile display:none wieder auf – nur auf
     Desktop gibt es (bei fester Panel-Breite statt 100vw) überhaupt etwas zum Anfassen.
     position:fixed fehlte hier bisher komplett – ohne das ignoriert der Browser left/right/top/
     bottom (Grundregel für alles außer position:static), das Element blieb also position:static und
     landete dadurch als normales, winziges Flex-Geschwisterelement ganz am linken Rand von .drawer
     (vor .drawer-panel im Quellcode, unbeeinflusst von left/bottom) statt sichtbar an der
     Panel-Kante zu liegen – der Anfasser war dadurch faktisch unauffindbar/nicht bedienbar. */
  .resize-handle {
    display: flex;
    position: fixed;
    top: calc(var(--app-header-height, 56px) + var(--navbar-offset, 0px) + var(--space-4));
    bottom: calc(var(--navbar-bottom-offset, 0px) + var(--space-4));
    width: var(--drawer-handle-gap);
    z-index: 20;
  }
  .drawer.left .resize-handle {
    left: calc(
      var(--space-4) + var(--drawer-width) + (var(--space-4) - var(--drawer-handle-gap)) / 2
    );
  }
  .drawer.right .resize-handle {
    right: calc(
      var(--space-4) + var(--drawer-width) + (var(--space-4) - var(--drawer-handle-gap)) / 2
    );
  }

  .drawer-panel {
    /* Floating Drawer (#311): Auf Desktop nimmt die ausgeklappte Schublade stets die volle Höhe ein,
       schwebt aber frei mit margin: var(--space-4) zu allen Seiten und abgerundeten Ecken
       (Squircle). top/height beziehen --navbar-offset/--navbar-bottom-offset ein, damit der Header
       und eine evtl. unten positionierte NavBar nie überdeckt werden. */
    position: sticky;
    top: calc(var(--app-header-height, 56px) + var(--navbar-offset, 0px) + var(--space-4));
    bottom: auto;
    margin: var(--space-4);
    height: calc(
      100vh - var(--app-header-height, 56px) - var(--navbar-offset, 0px) - var(
          --navbar-bottom-offset,
          0px
        ) - var(--space-4) *
        2
    );
    max-height: calc(
      100vh - var(--app-header-height, 56px) - var(--navbar-offset, 0px) - var(
          --navbar-bottom-offset,
          0px
        ) - var(--space-4) *
        2
    );
    transform: none;
    box-shadow:
      inset 0 1px 0 var(--shadow-control-highlight),
      var(--shadow-md);
    border: var(--border-width) solid var(--color-border);
    width: var(--drawer-width);
    transition:
      width var(--duration-slow) var(--ease-out-expo),
      margin var(--duration-slow) var(--ease-out-expo),
      border-radius var(--duration-base) var(--ease-out-expo),
      opacity var(--duration-base) var(--ease-out-expo),
      visibility var(--duration-slow),
      box-shadow var(--duration-base) var(--ease-out-expo);
  }
  .drawer-panel:focus-visible {
    outline-offset: var(--focus-ring-offset, 2px);
  }
  /* Während des Ziehens am Breiten-Anfasser (onResizeMove) darf width nicht animiert sein, sonst
     hinkt das Panel dem Mauszeiger mit 0.25s Verzögerung hinterher statt 1:1 zu folgen - gleiches
     Muster wie .spots-col.dragging in ExcursionsView.vue's Bottom-Sheet. */
  .drawer.resizing .drawer-panel {
    transition: border-radius var(--duration-base) var(--ease-out-expo);
  }
  .drawer.left .drawer-panel {
    order: 1;
    border-right: var(--border-width) solid var(--color-border);
  }
  .drawer.right .drawer-panel {
    order: 2;
    border-left: var(--border-width) solid var(--color-border);
  }

  .drawer:not(.open) .drawer-panel {
    width: 0;
    margin: 0;
    opacity: 0;
    overflow: hidden;
    pointer-events: none;
    border: none;
    visibility: hidden;
  }

  /* Nur auf Desktop überhaupt vorhanden (mobil bleibt .maximize-btn display:none, siehe oben) – der
     Schließen-Button selbst ist bereits app-weit (auch mobil) fertig gestylt, hier kommt nur der
     Maximieren-Button dazu und rückt dafür etwas nach links, damit beide nebeneinander Platz haben. */
  .maximize-btn {
    display: inline-flex;
    position: static;
    top: auto;
    right: auto;
  }

  /* Maximiert: Panel verlässt den Flex-Verbund und legt sich als Vollbild-Overlay über den
     Hauptbereich (ähnlich der mobilen Darstellung) – lässt aber nach allen Seiten margin: var(--space-4)
     und Platz für Header und NavBar frei (--navbar-offset/--navbar-bottom-offset). */
  .drawer.maximized .drawer-panel {
    position: fixed;
    top: calc(var(--app-header-height, 56px) + var(--navbar-offset, 0px));
    bottom: var(--navbar-bottom-offset, 0px);
    left: 0;
    right: 0;
    margin: var(--space-4);
    width: auto;
    height: auto;
    max-height: none;
    transform: none;
    border: var(--border-width) solid var(--color-border);
    z-index: 16;
  }

  .drawer.maximized .resize-handle {
    display: none;
  }
}

/* Schmale Drawer (<= 420px, analog .spots-col.is-compact in ExcursionsView.vue):
   Innenabstand auf --drawer-padding-compact (16px) und Außenradius eine Stufe kleiner
   auf --drawer-radius-compact (25px), damit innere Buttons/Controls ihren konzentrischen
   --control-radius-sm (8px) exakt behalten (25px - 16px - 1px = 8px). */
.drawer-panel.is-compact {
  --drawer-padding: var(--drawer-padding-compact);
  --drawer-radius: var(--drawer-radius-compact);
  @include concentric-parent(
    $radius: var(--drawer-radius),
    $inset: var(--drawer-padding),
    $border: var(--border-width)
  );
  --card-radius: max(
    calc(var(--drawer-radius) - var(--drawer-padding) - var(--border-width)),
    var(--radius-sm)
  );
}

@media (prefers-reduced-motion: reduce) {
  .drawer-tab,
  .drawer-panel,
  .drawer-header-actions {
    transition: none;
  }
}

/* Leucht-Effekt, wenn der "Einplanen"-Modus über das Kalender-Auswahl-Menü aktiv ist */
:global(body.is-dragging-calendar .drawer.left .drawer-panel) {
  border-right-color: var(--color-scheduled);
  box-shadow:
    4px 0 24px -2px color-mix(in srgb, var(--color-scheduled) 40%, transparent),
    0 0 0 1.5px color-mix(in srgb, var(--color-scheduled) 30%, transparent);
  transition:
    box-shadow 0.25s ease,
    border-color 0.25s ease;
}
</style>
