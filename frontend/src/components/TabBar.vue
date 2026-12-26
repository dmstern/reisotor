<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import AppIcon from './AppIcon.vue';
import PagerButton from './primitives/PagerButton.vue';
import UnseenDot from './primitives/UnseenDot.vue';
import type { IconDef } from '../utils/icon';
import type { IconGroup } from '../stores/iconStyle';

// Gemeinsame Tab-Leiste mit gleitender Unterstreichung (JS-gemessene offsetLeft/offsetWidth des
// aktiven .tab statt eines starren CSS-Grids, da Tab-Label unterschiedlich breit sind) - vorher an
// mindestens zwei Stellen (ListenView.vue, SettingsView.vue) unabhängig voneinander implementiert.
// Genau diese Redundanz führte dazu, dass SettingsView's Kopie beim Bau nie die Gleit-Animation
// bekam (nur ein hart umschaltender border-bottom, siehe Issue #71) - ListenView.vue's Fassung war
// die einzige, die die Animation tatsächlich hatte. Ein einzelner gemeinsamer Ort für dieses Muster
// macht ein "geht hier, geht dort nicht" wie dieses strukturell unmöglich.
export interface TabBarItem {
  key: string;
  label: string;
  icon: IconDef;
  iconGroup?: IconGroup;
  iconColor?: string;
  // Roter Punkt für "seit dem letzten Besuch geändert" (liveSync.ts) - vom aufrufenden View bereits
  // aufgelöst übergeben, damit diese Komponente selbst keine Kenntnis von liveSync/Domains braucht.
  unseen?: boolean;
}

const props = defineProps<{
  tabs: TabBarItem[];
  activeKey: string;
  fadeBg?: 'bg' | 'surface' | (string & {});
}>();
const emit = defineEmits<{ select: [key: string] }>();

const effectiveFadeBg = computed(() => {
  if (props.fadeBg === 'surface') {
    return 'var(--color-surface)';
  }

  if (props.fadeBg === 'bg') {
    return 'var(--color-bg)';
  }

  if (props.fadeBg) {
    return props.fadeBg;
  }

  return undefined;
});

const tabBarEl = ref<HTMLElement | null>(null);
const underlineLeft = ref(0);
const underlineWidth = ref(0);
let resizeObserver: ResizeObserver | null = null;

function updateUnderline() {
  const activeEl = tabBarEl.value?.querySelector<HTMLElement>('.tab.active');

  if (!activeEl) {
    return;
  }

  underlineLeft.value = activeEl.offsetLeft;
  underlineWidth.value = activeEl.offsetWidth;
}

// Klick-Pfeile statt sichtbarem nativen Scrollbalken, wenn mehr Tabs da sind als Platz (#144 -
// zunächst nur in ExcursionsView.vue's separat implementierter .category-nav behoben, dabei aber
// die hier gemeinsam genutzte TabBar.vue vergessen, siehe Issue-Kommentar: genau diese Inkonsistenz
// soll durch EINEN gemeinsamen Ort für das Muster nicht mehr passieren können). 1px Toleranz statt
// exaktem Vergleich - scrollWidth/scrollLeft/clientWidth landen bei fraktionaler Geräte-Pixel-
// Skalierung nicht immer exakt auf demselben Wert, obwohl visuell schon ganz durchgescrollt.
const canScrollLeft = ref(false);
const canScrollRight = ref(false);

function updateScrollArrows() {
  const el = tabBarEl.value;

  if (!el) {
    return;
  }

  canScrollLeft.value = el.scrollLeft > 1;
  canScrollRight.value = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
}

function smoothScrollTo(el: HTMLElement, targetLeft: number) {
  if (typeof el.scrollTo === 'function') {
    el.scrollTo({ left: targetLeft, behavior: 'smooth' });
  } else {
    el.scrollLeft = targetLeft;
  }
}

const TAB_SCROLL_STEP_RATIO = 0.7;
const TAB_ARROW_CLEARANCE_PX = 36;

function scrollBy(direction: 1 | -1) {
  const el = tabBarEl.value;

  if (!el) {
    return;
  }

  const delta = direction * Math.round(el.clientWidth * TAB_SCROLL_STEP_RATIO);

  if (typeof el.scrollBy === 'function') {
    el.scrollBy({ left: delta, behavior: 'smooth' });
  } else {
    el.scrollLeft += delta;
  }
}

function scrollActiveTabIntoView() {
  const activeEl = tabBarEl.value?.querySelector<HTMLElement>('.tab.active');
  const bar = tabBarEl.value;

  if (!activeEl || !bar) {
    return;
  }

  const btnLeft = activeEl.offsetLeft;
  const btnRight = btnLeft + activeEl.offsetWidth;
  const viewLeft = bar.scrollLeft;
  const viewRight = viewLeft + bar.clientWidth;
  const leftOffset = btnLeft > 0 ? TAB_ARROW_CLEARANCE_PX : 0;
  const rightOffset = btnRight < bar.scrollWidth - 1 ? TAB_ARROW_CLEARANCE_PX : 0;

  if (btnLeft - leftOffset < viewLeft) {
    smoothScrollTo(bar, Math.max(0, btnLeft - leftOffset));
  } else if (btnRight + rightOffset > viewRight) {
    smoothScrollTo(bar, btnRight + rightOffset - bar.clientWidth);
  }
}

onMounted(() => {
  nextTick(() => {
    updateUnderline();
    updateScrollArrows();
    scrollActiveTabIntoView();
  });
  resizeObserver = new ResizeObserver(() => {
    updateUnderline();
    updateScrollArrows();
  });

  if (tabBarEl.value) {
    resizeObserver.observe(tabBarEl.value);
  }
});

onUnmounted(() => resizeObserver?.disconnect());

const focusedKey = ref<string | null>(null);

const tabbableKey = computed<string | null>(() => {
  if (focusedKey.value && props.tabs.some((tab) => tab.key === focusedKey.value)) {
    return focusedKey.value;
  }

  if (props.tabs.some((tab) => tab.key === props.activeKey)) {
    return props.activeKey;
  }

  return props.tabs[0]?.key ?? null;
});

watch(
  () => props.activeKey,
  (nextKey) => {
    focusedKey.value = nextKey;
    void nextTick(() => {
      updateUnderline();
      scrollActiveTabIntoView();
    });
  }
);
watch(
  () => props.tabs,
  () =>
    nextTick(() => {
      updateUnderline();
      updateScrollArrows();
      scrollActiveTabIntoView();
    })
);

function scrollTabButtonIntoView(buttonEl: HTMLElement | undefined) {
  const bar = tabBarEl.value;

  if (!buttonEl || !bar) {
    return;
  }

  const btnLeft = buttonEl.offsetLeft;
  const btnRight = btnLeft + buttonEl.offsetWidth;
  const viewLeft = bar.scrollLeft;
  const viewRight = viewLeft + bar.clientWidth;
  const leftOffset = btnLeft > 0 ? TAB_ARROW_CLEARANCE_PX : 0;
  const rightOffset = btnRight < bar.scrollWidth - 1 ? TAB_ARROW_CLEARANCE_PX : 0;

  if (btnLeft - leftOffset < viewLeft) {
    smoothScrollTo(bar, Math.max(0, btnLeft - leftOffset));
  } else if (btnRight + rightOffset > viewRight) {
    smoothScrollTo(bar, btnRight + rightOffset - bar.clientWidth);
  }
}

function onTabKeydown(event: KeyboardEvent, index: number) {
  const tabCount = props.tabs.length;

  if (tabCount === 0) {
    return;
  }

  let targetIndex = -1;

  if (event.key === 'ArrowRight') {
    targetIndex = (index + 1) % tabCount;
  } else if (event.key === 'ArrowLeft') {
    targetIndex = (index - 1 + tabCount) % tabCount;
  } else if (event.key === 'Home') {
    targetIndex = 0;
  } else if (event.key === 'End') {
    targetIndex = tabCount - 1;
  } else {
    return;
  }

  event.preventDefault();
  const targetTab = props.tabs[targetIndex];

  if (!targetTab) {
    return;
  }

  focusedKey.value = targetTab.key;
  void nextTick(() => {
    const buttons = tabBarEl.value?.querySelectorAll<HTMLButtonElement>('.tab');
    const targetBtn = buttons?.[targetIndex];

    if (!targetBtn) {
      return;
    }

    targetBtn.focus({ preventScroll: true });
    scrollTabButtonIntoView(targetBtn);
  });
}

// Scrollt einen angeklickten, teils außerhalb der (bei vielen Tabs horizontal scrollenden) Leiste
// liegenden Tab vollständig in Sicht - gleiches Muster wie NavBar.vue's onLinkClick().
function onTabClick(key: string) {
  focusedKey.value = key;
  emit('select', key);
  nextTick(() => {
    updateUnderline();
    scrollActiveTabIntoView();
  });
}
</script>

<template>
  <div
    class="tab-bar-scroller"
    :style="effectiveFadeBg ? { '--tab-bar-fade-bg': effectiveFadeBg } : undefined"
  >
    <div class="tab-bar" role="tablist" ref="tabBarEl" @scroll="updateScrollArrows">
      <div class="tab-bar-track">
        <button
          v-for="(tab, index) in tabs"
          :key="tab.key"
          type="button"
          class="tab"
          role="tab"
          :class="{ active: activeKey === tab.key }"
          :aria-selected="activeKey === tab.key"
          :tabindex="tab.key === tabbableKey ? 0 : -1"
          @focus="focusedKey = tab.key"
          @keydown="onTabKeydown($event, index)"
          @click="onTabClick(tab.key)"
        >
          <span class="icon-wrap">
            <AppIcon
              class="icon"
              :icon="tab.icon"
              :size="16"
              :group="tab.iconGroup ?? 'navigation'"
              :active="activeKey === tab.key"
              :color="tab.iconColor"
            />
            <UnseenDot v-if="tab.unseen" />
          </span>
          {{ tab.label }}
        </button>
        <span
          class="tab-underline"
          :style="{ transform: `translateX(${underlineLeft}px)`, width: `${underlineWidth}px` }"
          aria-hidden="true"
        ></span>
      </div>
    </div>
    <!-- Dezente Klick-Flächen mit Verlauf statt eines vollflächigen, hart abgesetzten Buttons (#144)
         - nur sichtbar, wenn in die jeweilige Richtung tatsächlich noch etwas zu scrollen ist. -->
    <span v-if="canScrollLeft" class="tab-bar-fade left" aria-hidden="true"></span>
    <PagerButton
      v-if="canScrollLeft"
      direction="prev"
      class="tab-bar-arrow left"
      tabindex="-1"
      aria-hidden="true"
      aria-label="Tabs nach links scrollen"
      @click="scrollBy(-1)"
    />
    <span v-if="canScrollRight" class="tab-bar-fade right" aria-hidden="true"></span>
    <PagerButton
      v-if="canScrollRight"
      direction="next"
      class="tab-bar-arrow right"
      tabindex="-1"
      aria-hidden="true"
      aria-label="Tabs nach rechts scrollen"
      @click="scrollBy(1)"
    />
  </div>
</template>

<style lang="scss" scoped>
.tab-bar-scroller {
  position: relative;
  --tab-bar-effective-fade-bg: var(--tab-bar-fade-bg, var(--scroll-fade-bg, var(--color-bg)));
}

/* Passt den Verlaufshintergrund dynamisch an, wenn TabBar innerhalb eines Modals, Dialogs,
   Drawers oder einer Card mit Oberflächen-Hintergrund (--color-surface) eingebettet ist. */
:where(
    .modal,
    dialog,
    [role='dialog'],
    .drawer,
    .drawer-panel,
    .sheet,
    .bottom-sheet,
    .card,
    [data-surface]
  )
  .tab-bar-scroller,
.tab-bar-scroller:where(.on-surface, [data-surface]) {
  --tab-bar-effective-fade-bg: var(--tab-bar-fade-bg, var(--scroll-fade-bg, var(--color-surface)));
}

.tab-bar-scroller:where(.on-bg) {
  --tab-bar-effective-fade-bg: var(--tab-bar-fade-bg, var(--scroll-fade-bg, var(--color-bg)));
}

.tab-bar {
  @include divider-engraved('bottom');
  /* Scrollbar statt umbrechend, wenn zu viele/zu lange Tab-Label für die verfügbare Breite reichen
     (z. B. SettingsView.vue's 6 Tabs) - gleiches Muster wie NavBar.vue's mobile Scroll-Leiste, statt
     die Tabs auf mehrere Zeilen umbrechen zu lassen. */
  overflow-x: auto;
  overflow-y: hidden;
  scroll-padding: 0 36px;
  /* Nativer Scrollbalken wirkte zusammen mit der gleitenden Unterstreichung (.tab-underline unten)
     unruhig/doppelt gemoppelt (#144) - die beiden Klick-Pfeile (Template) übernehmen die
     Scrollbarkeit stattdessen sichtbar/bedienbar, ohne den permanent sichtbaren Balken.
     scrollbar-width für Firefox, ::-webkit-scrollbar für Chrome/Safari - kein Standard-CSS für
     beide zugleich. */
  scrollbar-width: none;
  -ms-overflow-style: none;
}

.tab-bar::-webkit-scrollbar {
  display: none;
}

.tab-bar-track {
  position: relative;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: max-content;
}

/* Dezente Klick-Fläche mit Verlauf statt eines vollflächigen, hart abgesetzten Buttons (#144) - der
   Farbverlauf zum jeweiligen Rand hin lässt das letzte teils sichtbare Tab-Label unter dem Pfeil
   sanft ausblenden statt hart abzuschneiden. Volle Höhe des Scrollers (top/bottom:0) statt nur
   Icon-Größe, damit die Klickfläche nicht winzig ausfällt.
   Dynamischer Verlaufshintergrund (--tab-bar-effective-fade-bg): passt sich nahtlos an,
   je nachdem ob TabBar auf einer normalen View (--color-bg) oder auf einer erhabenen Fläche wie
   in einem Modal/Dialog/Drawer (--color-surface) verwendet wird. Kann per CSS-Variable
   (--tab-bar-fade-bg bzw. --scroll-fade-bg) oder prop fade-bg explizit überschrieben werden. */
.tab-bar-fade {
  position: absolute;
  top: 0;
  bottom: 0;
  z-index: 1;
  width: 48px;
  pointer-events: none;
}

.tab-bar-fade.left {
  left: 0;
  background: linear-gradient(to right, var(--tab-bar-effective-fade-bg) 65%, transparent);
}

.tab-bar-fade.right {
  right: 0;
  background: linear-gradient(to left, var(--tab-bar-effective-fade-bg) 65%, transparent);
}

.tab-bar-arrow {
  position: absolute;
  top: 0;
  bottom: 0;
  margin-block: auto;
  z-index: 2;
}

.tab-bar-arrow.left {
  left: 0;
}

.tab-bar-arrow.right {
  right: 0;
}

.tab {
  display: flex;
  align-items: center;
  flex-shrink: 0;
  gap: var(--space-1-5);
  padding: var(--space-2) var(--space-3);
  min-height: 44px;
  scroll-margin: 0 36px;
  border: none;
  /* Bleibt als reiner Platzhalter (Farbe kommt von .tab-underline) - ohne das würde der Tab beim
     Wechsel 2px in der Höhe springen. */
  border-bottom: 2px solid transparent;
  border-radius: var(--control-radius-sm);
  /* Explizit zurückgesetzt statt sich auf style.css's globale button-Regel zu verlassen (#95 gab
     jedem <button> per Default einen Schatten) - ein flaches Tab-Item einer
     Tab-Unterstreichungs-Leiste braucht keinen, sonst wirkt jedes Item wie eine eigene erhobene
     Karte statt Teil einer gemeinsamen Leiste. */
  box-shadow: none;
  background: none;
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
  white-space: nowrap;
  cursor: pointer;
}

.tab:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
  outline-offset: -3px;
}

.tab.active {
  color: var(--color-primary-dark);
  font-weight: 600;
}

/* Gleitet per transform/width zum jeweils aktiven Tab statt die Farbe hart umzuschalten - gleiches
   Prinzip wie NavBar.vue's .nav-highlight (dortiger Kommentar für die Begründung, warum JS-gemessene
   Positionen statt eines starren CSS-Grids nötig sind: unterschiedlich breite Tab-Label). */
.tab-underline {
  position: absolute;
  bottom: 0;
  left: 0;
  z-index: 2;
  height: 2px;
  background: var(--color-primary);
  border-radius: 2px 2px 0 0;
  transition:
    transform 0.2s ease,
    width 0.2s ease;
  pointer-events: none;
}

.icon-wrap {
  position: relative;
  display: inline-flex;
}
</style>
