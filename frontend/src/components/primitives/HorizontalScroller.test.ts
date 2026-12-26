// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import HorizontalScroller from './HorizontalScroller.vue';

(globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
};

describe('HorizontalScroller', () => {
  let pinia: ReturnType<typeof createPinia>;

  beforeEach(() => {
    document.body.innerHTML = '';
    pinia = createPinia();
    setActivePinia(pinia);
  });

  function mountScroller(
    props: {
      prevLabel?: string;
      nextLabel?: string;
      scrollRatio?: number;
      role?: string;
      ariaLabel?: string;
    } = {},
    slotContent: () => ReturnType<typeof h>[] = () => [
      h('div', { class: 'item' }, 'Tag 1'),
      h('div', { class: 'item' }, 'Tag 2'),
    ]
  ) {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const scrollerRef = ref<InstanceType<typeof HorizontalScroller> | null>(null);

    const app = createApp({
      render: () => h(HorizontalScroller, { ...props, ref: scrollerRef }, { default: slotContent }),
    });
    app.use(pinia);
    app.mount(container);

    return {
      container,
      scrollerRef,
      cleanUp: () => {
        app.unmount();
        container.remove();
        document.body.innerHTML = '';
      },
    };
  }

  it('renders slot content inside .horizontal-scroller-track', async () => {
    const { container, cleanUp } = mountScroller();
    await nextTick();

    const track = container.querySelector(
      '.horizontal-scroller-viewport .horizontal-scroller-track'
    );
    expect(track).not.toBeNull();

    const items = track?.querySelectorAll('.item');
    expect(items).toHaveLength(2);
    expect(items?.[0]?.textContent).toBe('Tag 1');
    expect(items?.[1]?.textContent).toBe('Tag 2');

    cleanUp();
  });

  it('hides pager buttons and fade overlays when content does not overflow', async () => {
    const { container, cleanUp } = mountScroller();
    await nextTick();

    const viewport = container.querySelector<HTMLElement>('.horizontal-scroller-viewport');
    expect(viewport).not.toBeNull();

    Object.defineProperty(viewport, 'scrollLeft', { configurable: true, value: 0 });
    Object.defineProperty(viewport, 'clientWidth', { configurable: true, value: 300 });
    Object.defineProperty(viewport, 'scrollWidth', { configurable: true, value: 300 });

    viewport?.dispatchEvent(new Event('scroll'));
    await nextTick();

    expect(container.querySelector('.horizontal-scroller-arrow')).toBeNull();
    expect(viewport?.classList.contains('fade-left')).toBe(false);
    expect(viewport?.classList.contains('fade-right')).toBe(false);

    cleanUp();
  });

  it('applies fade classes and shows PagerButtons with custom labels when scrollable', async () => {
    const { container, cleanUp } = mountScroller({
      prevLabel: 'Urlaubswetter nach links scrollen',
      nextLabel: 'Urlaubswetter nach rechts scrollen',
    });
    await nextTick();

    const viewport = container.querySelector<HTMLElement>('.horizontal-scroller-viewport');
    expect(viewport).not.toBeNull();

    Object.defineProperty(viewport, 'scrollLeft', { configurable: true, value: 50 });
    Object.defineProperty(viewport, 'clientWidth', { configurable: true, value: 100 });
    Object.defineProperty(viewport, 'scrollWidth', { configurable: true, value: 300 });

    viewport?.dispatchEvent(new Event('scroll'));
    await nextTick();

    const arrowLeft = container.querySelector<HTMLButtonElement>('.horizontal-scroller-arrow.left');
    const arrowRight = container.querySelector<HTMLButtonElement>(
      '.horizontal-scroller-arrow.right'
    );

    expect(viewport?.classList.contains('fade-left')).toBe(true);
    expect(viewport?.classList.contains('fade-right')).toBe(true);
    expect(arrowLeft).not.toBeNull();
    expect(arrowRight).not.toBeNull();
    expect(arrowLeft?.getAttribute('aria-label')).toBe('Urlaubswetter nach links scrollen');
    expect(arrowRight?.getAttribute('aria-label')).toBe('Urlaubswetter nach rechts scrollen');
    expect(arrowLeft?.getAttribute('tabindex')).toBe('-1');
    expect(arrowRight?.getAttribute('tabindex')).toBe('-1');
    expect(arrowLeft?.getAttribute('aria-hidden')).toBe('true');
    expect(arrowRight?.getAttribute('aria-hidden')).toBe('true');

    cleanUp();
  });

  it('triggers scrolling when clicking prev and next PagerButtons', async () => {
    const { container, cleanUp } = mountScroller({ scrollRatio: 0.5 });
    await nextTick();

    const viewport = container.querySelector<HTMLElement>('.horizontal-scroller-viewport');
    expect(viewport).not.toBeNull();

    const scrollByMock = vi.fn();
    Object.defineProperty(viewport, 'scrollLeft', { configurable: true, value: 50 });
    Object.defineProperty(viewport, 'clientWidth', { configurable: true, value: 200 });
    Object.defineProperty(viewport, 'scrollWidth', { configurable: true, value: 500 });
    Object.defineProperty(viewport, 'scrollBy', { configurable: true, value: scrollByMock });

    viewport?.dispatchEvent(new Event('scroll'));
    await nextTick();

    const arrowLeft = container.querySelector<HTMLButtonElement>('.horizontal-scroller-arrow.left');
    const arrowRight = container.querySelector<HTMLButtonElement>(
      '.horizontal-scroller-arrow.right'
    );

    arrowRight?.click();
    expect(scrollByMock).toHaveBeenCalledWith({
      left: 100,
      behavior: 'smooth',
    });

    arrowLeft?.click();
    expect(scrollByMock).toHaveBeenCalledWith({
      left: -100,
      behavior: 'smooth',
    });

    cleanUp();
  });

  it('scrolls an out-of-view element smoothly into view with left context via scrollToElement', async () => {
    const { container, scrollerRef, cleanUp } = mountScroller();
    await nextTick();

    const viewport = container.querySelector<HTMLElement>('.horizontal-scroller-viewport');
    const items = container.querySelectorAll<HTMLElement>('.item');
    const target = items[1] ?? null;
    expect(viewport).not.toBeNull();
    expect(target).not.toBeNull();

    const scrollToMock = vi.fn();
    Object.defineProperty(viewport, 'scrollLeft', { configurable: true, writable: true, value: 0 });
    Object.defineProperty(viewport, 'clientWidth', { configurable: true, value: 240 });
    Object.defineProperty(viewport, 'scrollWidth', { configurable: true, value: 600 });
    Object.defineProperty(viewport, 'scrollTo', { configurable: true, value: scrollToMock });
    vi.spyOn(viewport!, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      right: 240,
      top: 0,
      bottom: 100,
      width: 240,
      height: 100,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    vi.spyOn(target!, 'getBoundingClientRect').mockReturnValue({
      left: 300,
      right: 372,
      top: 0,
      bottom: 100,
      width: 72,
      height: 100,
      x: 300,
      y: 0,
      toJSON: () => ({}),
    });

    scrollerRef.value?.scrollToElement(target);

    expect(scrollToMock).toHaveBeenCalledWith({
      left: 212,
      behavior: 'smooth',
    });

    cleanUp();
  });

  it('sets scrollLeft directly and updates scroll arrows when prefers-reduced-motion is enabled', async () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    try {
      const { container, scrollerRef, cleanUp } = mountScroller();
      await nextTick();

      const viewport = container.querySelector<HTMLElement>('.horizontal-scroller-viewport');
      const target = container.querySelectorAll<HTMLElement>('.item')[1] ?? null;
      const scrollToMock = vi.fn();

      Object.defineProperty(viewport, 'scrollLeft', {
        configurable: true,
        writable: true,
        value: 0,
      });
      Object.defineProperty(viewport, 'clientWidth', { configurable: true, value: 240 });
      Object.defineProperty(viewport, 'scrollWidth', { configurable: true, value: 600 });
      Object.defineProperty(viewport, 'scrollTo', { configurable: true, value: scrollToMock });
      vi.spyOn(viewport!, 'getBoundingClientRect').mockReturnValue({
        left: 0,
        right: 240,
        top: 0,
        bottom: 100,
        width: 240,
        height: 100,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      });
      vi.spyOn(target!, 'getBoundingClientRect').mockReturnValue({
        left: 300,
        right: 372,
        top: 0,
        bottom: 100,
        width: 72,
        height: 100,
        x: 300,
        y: 0,
        toJSON: () => ({}),
      });

      scrollerRef.value?.scrollToElement(target);
      await nextTick();

      expect(scrollToMock).not.toHaveBeenCalled();
      expect(viewport?.scrollLeft).toBe(212);
      expect(scrollerRef.value?.canScrollLeft).toBe(true);
      expect(scrollerRef.value?.canScrollRight).toBe(true);

      cleanUp();
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });
});
