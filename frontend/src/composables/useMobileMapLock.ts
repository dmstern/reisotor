import { ref, type Ref } from 'vue';
import type leaflet from 'leaflet';
import { BREAKPOINTS } from '../tokens/breakpoints';

/** Leaflet-Gesten, die auf Mobile beim vertikalen Scrollen versehentlich ausgelöst werden. */
const LOCKABLE_HANDLERS = ['dragging', 'touchZoom', 'doubleClickZoom', 'scrollWheelZoom'] as const;

interface MobileMapLockOptions {
  getMap: () => leaflet.Map | null;
  containerEl: Ref<HTMLElement | null>;
}

/**
 * Sperrt auf schmalen Containern alle Leaflet-Gesten als reine Vorschau und deaktiviert auf Desktop
 * das Mausrad-Zoomen, damit beim Scrollen über die Karte nicht versehentlich gezoomt wird.
 * Per `toggleExpanded` lässt sich die Karte bewusst freigeben.
 */
export function useMobileMapLock(options: MobileMapLockOptions) {
  const isExpanded = ref(false);

  function isMobileLayout(): boolean {
    const width = options.containerEl.value?.clientWidth;

    if (width && width > 0) {
      return width <= BREAKPOINTS.tabletSm;
    }

    return typeof window !== 'undefined' && window.innerWidth <= BREAKPOINTS.tabletSm;
  }

  function syncInteractivity(): void {
    const map = options.getMap();

    if (!map) {
      return;
    }

    const isMobile = isMobileLayout();
    const isLocked = !isExpanded.value;

    for (const handler of LOCKABLE_HANDLERS) {
      const shouldDisable = isMobile ? isLocked : handler === 'scrollWheelZoom' && isLocked;

      if (shouldDisable) {
        map[handler]?.disable?.();
      } else {
        map[handler]?.enable?.();
      }
    }
  }

  function toggleExpanded(): void {
    isExpanded.value = !isExpanded.value;
    syncInteractivity();
  }

  return { isExpanded, isMobileLayout, syncInteractivity, toggleExpanded };
}
