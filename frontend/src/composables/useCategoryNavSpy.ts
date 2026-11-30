import { ref, watch, nextTick, onUnmounted, type ComponentPublicInstance, type Ref } from 'vue';
import type { Excursion } from '../api/types';
import type TripMap from '../components/TripMap.vue';
import type { SheetState } from './useExcursionsLayout';

export interface SpotGroupCategory {
  category: string;
  excursion: Excursion | null;
}

export interface UseCategoryNavSpyOptions {
  spotGroups: Ref<SpotGroupCategory[]>;
  isSheetOverlayMode: Ref<boolean>;
  sheetState: Ref<SheetState>;
  sheetHeightPx: (state: SheetState) => number;
  sheetEl: Ref<HTMLElement | null>;
  tripMapRef: Ref<InstanceType<typeof TripMap> | null>;
  shouldFocusMapOnCategorySelect?: () => boolean;
}

export function resolveDomElement(
  el: Element | ComponentPublicInstance | null
): HTMLElement | null {
  if (!el) {
    return null;
  }

  if (el instanceof HTMLElement) {
    return el;
  }

  let dom: Node | null = '$el' in el ? (el.$el as Node | null) : null;

  while (dom && !(dom instanceof HTMLElement)) {
    dom = dom.nextSibling;
  }

  return dom instanceof HTMLElement ? dom : null;
}

export function useCategoryNavSpy(options: UseCategoryNavSpyOptions) {
  const {
    spotGroups,
    isSheetOverlayMode,
    sheetState,
    sheetHeightPx,
    sheetEl,
    tripMapRef,
    shouldFocusMapOnCategorySelect = () => true,
  } = options;

  const pageTitleHeight = ref(0);
  let pageTitleObserver: ResizeObserver | null = null;

  function setPageTitleRef(el: Element | ComponentPublicInstance | null) {
    pageTitleObserver?.disconnect();
    pageTitleObserver = null;

    if (el instanceof HTMLElement) {
      pageTitleObserver = new ResizeObserver(() => {
        const marginBottom = parseFloat(getComputedStyle(el).marginBottom) || 0;
        pageTitleHeight.value = el.getBoundingClientRect().height + marginBottom;
      });
      pageTitleObserver.observe(el);
    }
  }

  const isCategoryNavStuck = ref(false);
  let categoryNavObserver: IntersectionObserver | null = null;

  function setCategoryNavSentinelRef(el: Element | ComponentPublicInstance | null) {
    categoryNavObserver?.disconnect();
    categoryNavObserver = null;

    if (el instanceof HTMLElement) {
      categoryNavObserver = new IntersectionObserver(
        ([entry]) => {
          isCategoryNavStuck.value = !entry.isIntersecting;
        },
        { root: el.closest('.spots-col-body') ?? el.closest('.spots-col'), threshold: 0 }
      );
      categoryNavObserver.observe(el);
    } else {
      isCategoryNavStuck.value = false;
    }
  }

  const categoryRefs = new Map<string, HTMLElement>();

  function setCategoryRef(category: string, el: Element | ComponentPublicInstance | null) {
    const domEl = resolveDomElement(el);

    if (domEl) {
      categoryRefs.set(category, domEl);
    } else {
      categoryRefs.delete(category);
    }
  }

  const excursionRefs = new Map<number, HTMLElement>();

  function setExcursionRef(id: number, el: Element | ComponentPublicInstance | null) {
    const domEl = resolveDomElement(el);

    if (domEl) {
      excursionRefs.set(id, domEl);
    } else {
      excursionRefs.delete(id);
    }
  }

  function setTourCardRef(
    category: string,
    excursionId: number,
    el: Element | ComponentPublicInstance | null
  ) {
    setCategoryRef(category, el);
    setExcursionRef(excursionId, el);
  }

  function getExcursionElement(excursionId: number): HTMLElement | null {
    return excursionRefs.get(excursionId) ?? null;
  }

  const spotRefs = new Map<number, HTMLElement>();
  const spotInstances = new Map<number, Map<number | null, HTMLElement>>();

  function setSpotRef(
    id: number,
    el: Element | ComponentPublicInstance | null,
    excursionId: number | null = null
  ) {
    const domEl = resolveDomElement(el);
    let tourMap = spotInstances.get(id);

    if (!tourMap) {
      tourMap = new Map();
      spotInstances.set(id, tourMap);
    }

    if (domEl) {
      tourMap.set(excursionId, domEl);

      if (!spotRefs.has(id) || !spotRefs.get(id)?.isConnected) {
        spotRefs.set(id, domEl);
      }
    } else {
      tourMap.delete(excursionId);

      if (tourMap.size === 0) {
        spotInstances.delete(id);
        spotRefs.delete(id);
      } else {
        const remaining = Array.from(tourMap.values()).find((e) => e.isConnected);

        if (remaining) {
          spotRefs.set(id, remaining);
        } else {
          spotRefs.delete(id);
        }
      }
    }
  }

  function getSpotElement(id: number, preferredExcursionId?: number | null): HTMLElement | null {
    const tourMap = spotInstances.get(id);

    if (tourMap && tourMap.size > 0) {
      if (preferredExcursionId !== undefined && preferredExcursionId !== null) {
        const preferred = tourMap.get(preferredExcursionId);

        if (preferred && preferred.isConnected) {
          return preferred;
        }
      }

      const connectedElements = Array.from(tourMap.values()).filter((e) => e.isConnected);
      const visible = connectedElements.find(
        (e) => !e.closest('[inert]') && e.offsetParent !== null
      );

      if (visible) {
        return visible;
      }

      if (connectedElements.length > 0) {
        connectedElements.sort((a, b) =>
          a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1
        );
        return connectedElements[0];
      }
    }

    const legacy = spotRefs.get(id);
    return legacy && legacy.isConnected ? legacy : null;
  }

  const spotsColBodyEl = ref<HTMLElement | null>(null);

  let activeScrollToken = 0;
  let programmaticScrollTarget: string | null = null;
  let programmaticScrollTimeout: ReturnType<typeof setTimeout> | null = null;

  function cancelProgrammaticScroll() {
    activeScrollToken++;
    programmaticScrollTarget = null;

    if (programmaticScrollTimeout) {
      clearTimeout(programmaticScrollTimeout);
      programmaticScrollTimeout = null;
    }
  }

  function getNavClearance(body: HTMLElement): number {
    const navWrap = categoryNavEl.value?.closest('.category-nav-wrap') as HTMLElement | null;
    const bodyStyle = getComputedStyle(body);
    const bodyPaddingTop = parseFloat(bodyStyle.paddingTop) || 0;

    const MIN_VISIBLE_NAV_HEIGHT_PX = 5;

    if (navWrap && navWrap.offsetParent !== null) {
      const wrapStyle = getComputedStyle(navWrap);

      if (
        wrapStyle.opacity === '0' ||
        navWrap.getBoundingClientRect().height < MIN_VISIBLE_NAV_HEIGHT_PX
      ) {
        return bodyPaddingTop;
      }

      const navTop = parseFloat(wrapStyle.top) || 0;
      const navHeight = navWrap.getBoundingClientRect().height;
      return Math.max(0, bodyPaddingTop + navTop + navHeight);
    }

    if (categoryNavEl.value && categoryNavEl.value.offsetParent !== null) {
      return bodyPaddingTop + categoryNavEl.value.getBoundingClientRect().height;
    }

    if (categoryNavEl.value && categoryNavHeight.value) {
      return bodyPaddingTop + categoryNavHeight.value;
    }

    return bodyPaddingTop;
  }

  function getEstimatedExpandedHeight(el: HTMLElement): number {
    let height = el.getBoundingClientRect().height;

    // Accordions transitioning with grid-template-rows 0fr -> 1fr (Spot details, action bar)
    const accordions = el.querySelectorAll<HTMLElement>(
      '.spot-accordion.is-expanded, .actions-accordion.is-expanded'
    );

    for (const acc of accordions) {
      const inner = acc.firstElementChild as HTMLElement | null;

      if (inner) {
        const currentAccHeight = acc.getBoundingClientRect().height;
        const fullInnerHeight = inner.scrollHeight;

        if (fullInnerHeight > currentAccHeight) {
          height += fullInnerHeight - currentAccHeight;
        }
      }
    }

    // Tour note container max-height animation
    const tourNote = el.querySelector<HTMLElement>('.tour-note-container.is-expanded');

    if (tourNote) {
      const currentNoteHeight = tourNote.getBoundingClientRect().height;
      const fullNoteHeight = tourNote.scrollHeight;

      if (fullNoteHeight > currentNoteHeight) {
        height += fullNoteHeight - currentNoteHeight;
      }
    }

    // Spot cover image expanding on narrow containers (100px -> 145px)
    const img = el.querySelector<HTMLElement>('.image.is-expanded');

    if (img) {
      const EXPANDED_IMG_HEIGHT_PX = 145;
      const NARROW_SPOTS_COL_MAX_WIDTH_PX = 480;
      const imgHeight = img.getBoundingClientRect().height;
      const spotsColEl = el.closest('.spots-col');

      if (
        imgHeight < EXPANDED_IMG_HEIGHT_PX &&
        spotsColEl &&
        spotsColEl.clientWidth <= NARROW_SPOTS_COL_MAX_WIDTH_PX
      ) {
        height += EXPANDED_IMG_HEIGHT_PX - imgHeight;
      }
    }

    return height;
  }

  function isCardWellVisibleInBody(el: HTMLElement | null, offsetAdjustment = 0): boolean {
    if (!el || !el.isConnected) {
      return false;
    }

    const body = spotsColBodyEl.value;

    if (!body) {
      return false;
    }

    const bodyRect = body.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    const navClearance = getNavClearance(body);
    const bodyPaddingBottom = parseFloat(getComputedStyle(body).paddingBottom) || 0;

    const visibleTop = bodyRect.top + navClearance;
    const visibleBottom = bodyRect.bottom - bodyPaddingBottom;
    const visibleHeight = visibleBottom - visibleTop;

    const projectedTop = elRect.top + offsetAdjustment;
    const expandedHeight = getEstimatedExpandedHeight(el);
    const projectedBottom = projectedTop + expandedHeight;

    const safetyMargin = 8;

    if (expandedHeight > visibleHeight - safetyMargin * 2) {
      return false;
    }

    if (projectedTop < visibleTop + safetyMargin) {
      return false;
    }

    if (projectedBottom > visibleBottom - safetyMargin) {
      return false;
    }

    return true;
  }

  async function scrollToElementInBody(
    elGetter: () => HTMLElement | null | undefined,
    offsetAdjustment = 0,
    overrideBehavior?: ScrollBehavior
  ) {
    const token = ++activeScrollToken;
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (isSheetOverlayMode.value) {
      const sheet = sheetEl.value;

      if (sheet && !prefersReduced) {
        const expectedHeight = sheetHeightPx(sheetState.value);
        const currentHeight = sheet.getBoundingClientRect().height;

        if (Math.abs(currentHeight - expectedHeight) > 2) {
          await new Promise<void>((resolve) => {
            let done = false;

            const finish = () => {
              if (done) {
                return;
              }

              done = true;
              sheet.removeEventListener('transitionend', onEnd);
              clearTimeout(timer);
              resolve();
            };

            const onEnd = (e: TransitionEvent) => {
              if (
                e.target === sheet &&
                (e.propertyName === 'height' || e.propertyName === 'bottom')
              ) {
                finish();
              }
            };

            const SHEET_TRANSITION_FALLBACK_MS = 350;
            sheet.addEventListener('transitionend', onEnd);
            const timer = setTimeout(finish, SHEET_TRANSITION_FALLBACK_MS);
          });
        }
      }

      if (token !== activeScrollToken) {
        return;
      }

      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

      if (token !== activeScrollToken) {
        return;
      }
    }

    let el = elGetter();

    if (!el) {
      await nextTick();

      if (token !== activeScrollToken) {
        return;
      }

      el = elGetter();
    }

    if (!el && typeof window !== 'undefined') {
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => resolve());
      });

      if (token !== activeScrollToken) {
        return;
      }

      el = elGetter();
    }

    if (!el) {
      return;
    }

    const body = spotsColBodyEl.value;

    if (!body) {
      el.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth', block: 'start' });
      return;
    }

    const bodyRect = body.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    const currentScrollTop = body.scrollTop;
    const elTopInBody = currentScrollTop + (elRect.top - bodyRect.top) + offsetAdjustment;

    const navClearance = getNavClearance(body);

    const spacing = 16;
    const targetScrollTop = Math.max(0, elTopInBody - navClearance - spacing);
    const behavior = overrideBehavior ?? (prefersReduced ? 'auto' : 'smooth');
    const SCROLL_POSITION_TOLERANCE_PX = 2;

    if (Math.abs(body.scrollTop - targetScrollTop) <= SCROLL_POSITION_TOLERANCE_PX) {
      return;
    }

    body.scrollTo({ top: targetScrollTop, behavior });
  }

  function scrollToExcursion(
    id: number,
    offsetAdjustment = 0,
    overrideBehavior?: ScrollBehavior
  ): Promise<void> {
    return scrollToElementInBody(
      () => {
        const el = excursionRefs.get(id);

        if (el) {
          return el;
        }

        const grp = spotGroups.value.find((group) => group.excursion?.id === id);

        if (grp) {
          return categoryRefs.get(grp.category) ?? null;
        }

        return null;
      },
      offsetAdjustment,
      overrideBehavior
    );
  }

  function scrollToSpot(
    target: number | HTMLElement,
    offsetAdjustment = 0,
    overrideBehavior?: ScrollBehavior
  ): Promise<void> {
    return scrollToElementInBody(
      () => {
        if (target instanceof HTMLElement) {
          return target.isConnected ? target : null;
        }

        return getSpotElement(target);
      },
      offsetAdjustment,
      overrideBehavior
    );
  }

  const activeCategory = ref<string | null>(null);
  watch(
    spotGroups,
    (groups) => {
      if (!groups.some((group) => group.category === activeCategory.value)) {
        activeCategory.value = groups[0]?.category ?? null;
      }
    },
    { immediate: true }
  );

  const categoryByEl = new Map<HTMLElement, string>();
  const intersectingCategories = new Set<string>();
  let categorySectionObserver: IntersectionObserver | null = null;

  function rebuildCategorySectionObserver() {
    categorySectionObserver?.disconnect();
    categorySectionObserver = null;
    intersectingCategories.clear();
    categoryByEl.clear();
    const firstEl = categoryRefs.values().next().value as HTMLElement | undefined;
    const root = firstEl?.closest('.spots-col-body') ?? firstEl?.closest('.spots-col') ?? null;

    if (!root) {
      return;
    }

    categorySectionObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const category = categoryByEl.get(entry.target as HTMLElement);

          if (!category) {
            continue;
          }

          if (entry.isIntersecting) {
            intersectingCategories.add(category);
          } else {
            intersectingCategories.delete(category);
          }
        }

        if (programmaticScrollTarget) {
          if (intersectingCategories.has(programmaticScrollTarget)) {
            activeCategory.value = programmaticScrollTarget;
            programmaticScrollTarget = null;
          }

          return;
        }

        const active = spotGroups.value.find((group) => intersectingCategories.has(group.category));

        if (active) {
          activeCategory.value = active.category;
        }
      },
      { root, rootMargin: `-${categoryNavHeight.value}px 0px -65% 0px`, threshold: 0 }
    );

    for (const [category, el] of categoryRefs) {
      categoryByEl.set(el, category);
      categorySectionObserver.observe(el);
    }
  }

  watch(spotGroups, () => nextTick(rebuildCategorySectionObserver));

  const navItemRefs = new Map<string, HTMLElement>();

  function setNavItemRef(category: string, el: Element | ComponentPublicInstance | null) {
    if (el instanceof HTMLElement) {
      navItemRefs.set(category, el);
    } else {
      navItemRefs.delete(category);
    }
  }

  const underlineLeft = ref(0);
  const underlineWidth = ref(0);

  function updateCategoryNavUnderline() {
    let activeEl = activeCategory.value ? navItemRefs.get(activeCategory.value) : null;

    if (!activeEl) {
      activeEl =
        categoryNavEl.value?.querySelector<HTMLElement>('.category-nav-item.active') ?? null;
    }

    if (!activeEl) {
      return;
    }

    underlineLeft.value = activeEl.offsetLeft;
    underlineWidth.value = activeEl.offsetWidth;
  }

  const DEFAULT_CATEGORY_NAV_HEIGHT_PX = 44;
  const categoryNavHeight = ref(DEFAULT_CATEGORY_NAV_HEIGHT_PX);
  let categoryNavResizeObserver: ResizeObserver | null = null;
  const categoryNavEl = ref<HTMLElement | null>(null);
  const canScrollNavLeft = ref(false);
  const canScrollNavRight = ref(false);

  function updateNavArrows() {
    const el = categoryNavEl.value;

    if (!el) {
      return;
    }

    canScrollNavLeft.value = el.scrollLeft > 1;
    canScrollNavRight.value = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
  }

  function setCategoryNavRef(el: Element | ComponentPublicInstance | null) {
    categoryNavResizeObserver?.disconnect();
    categoryNavResizeObserver = null;
    categoryNavEl.value = el instanceof HTMLElement ? el : null;

    if (!(el instanceof HTMLElement)) {
      return;
    }

    if (typeof ResizeObserver !== 'undefined') {
      categoryNavResizeObserver = new ResizeObserver(() => {
        updateCategoryNavUnderline();
        categoryNavHeight.value = el.getBoundingClientRect().height;
        updateNavArrows();
      });
      categoryNavResizeObserver.observe(el);
    }

    updateNavArrows();
    nextTick(updateCategoryNavUnderline);
  }

  function scrollNavBy(direction: 1 | -1) {
    const NAV_SCROLL_STEP_RATIO = 0.7;
    const el = categoryNavEl.value;

    if (!el) {
      return;
    }

    el.scrollBy({
      left: direction * Math.round(el.clientWidth * NAV_SCROLL_STEP_RATIO),
      behavior: 'smooth',
    });
  }

  function setProgrammaticActiveCategory(category: string, timeoutMs = 1500) {
    activeCategory.value = category;
    programmaticScrollTarget = category;

    if (programmaticScrollTimeout) {
      clearTimeout(programmaticScrollTimeout);
    }

    programmaticScrollTimeout = setTimeout(() => {
      programmaticScrollTarget = null;
    }, timeoutMs);

    nextTick(() => {
      updateCategoryNavUnderline();
    });

    if (shouldFocusMapOnCategorySelect()) {
      tripMapRef.value?.focusCategory(category);
    }
  }

  function scrollToCategory(category: string) {
    setProgrammaticActiveCategory(category);
    return scrollToElementInBody(() => categoryRefs.get(category));
  }

  watch(spotGroups, () => {
    nextTick(() => {
      updateNavArrows();
      updateCategoryNavUnderline();
    });
  });

  watch(activeCategory, () => {
    nextTick(() => {
      updateCategoryNavUnderline();
      const activeEl = activeCategory.value ? navItemRefs.get(activeCategory.value) : null;
      const navEl = activeEl?.closest('.category-nav') as HTMLElement | null;

      if (!activeEl || !navEl) {
        return;
      }

      const elLeft = activeEl.offsetLeft;
      const elRight = elLeft + activeEl.offsetWidth;
      const viewLeft = navEl.scrollLeft;
      const viewRight = viewLeft + navEl.clientWidth;

      if (elLeft < viewLeft) {
        navEl.scrollTo({ left: elLeft, behavior: 'smooth' });
      } else if (elRight > viewRight) {
        navEl.scrollTo({ left: elRight - navEl.clientWidth, behavior: 'smooth' });
      }
    });
  });

  onUnmounted(() => {
    cancelProgrammaticScroll();
    pageTitleObserver?.disconnect();
    categoryNavObserver?.disconnect();
    categorySectionObserver?.disconnect();
    categoryNavResizeObserver?.disconnect();
  });

  return {
    pageTitleHeight,
    setPageTitleRef,
    isCategoryNavStuck,
    setCategoryNavSentinelRef,
    categoryRefs,
    excursionRefs,
    spotRefs,
    spotsColBodyEl,
    setCategoryRef,
    setExcursionRef,
    setTourCardRef,
    setSpotRef,
    activeCategory,
    rebuildCategorySectionObserver,
    navItemRefs,
    setNavItemRef,
    underlineLeft,
    underlineWidth,
    updateCategoryNavUnderline,
    categoryNavHeight,
    categoryNavEl,
    canScrollNavLeft,
    canScrollNavRight,
    updateNavArrows,
    setCategoryNavRef,
    scrollNavBy,
    scrollToElementInBody,
    setProgrammaticActiveCategory,
    scrollToCategory,
    scrollToExcursion,
    scrollToSpot,
    getExcursionElement,
    getSpotElement,
    isCardWellVisibleInBody,
    cancelProgrammaticScroll,
  };
}
