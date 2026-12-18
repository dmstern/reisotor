// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, ref } from 'vue';
import { renderToString } from 'vue/server-renderer';
import CollapseTransition from './CollapseTransition.vue';

function mockReducedMotion(matches: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)' ? matches : false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

describe('CollapseTransition primitive', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders slotted element when visible and omits it when hidden', async () => {
    const visibleApp = createApp({
      render: () =>
        h(CollapseTransition, null, {
          default: () => h('div', { class: 'panel' }, 'Panel Content'),
        }),
    });

    const visibleHtml = await renderToString(visibleApp);
    expect(visibleHtml).toContain('Panel Content');

    const hiddenApp = createApp({
      render: () =>
        h(CollapseTransition, null, {
          default: () => null,
        }),
    });

    const hiddenHtml = await renderToString(hiddenApp);
    expect(hiddenHtml).not.toContain('Panel Content');
  });

  it('animates height from 0px to scrollHeight on enter and cleans up after transitionend', async () => {
    mockReducedMotion(false);
    vi.spyOn(window, 'getComputedStyle').mockImplementation(
      () =>
        ({
          transitionDelay: '0s',
          transitionDuration: '0.35s',
          transitionProperty: 'height',
          animationDelay: '0s',
          animationDuration: '0s',
        }) as CSSStyleDeclaration
    );
    const visible = ref(false);
    const root = document.createElement('div');
    document.body.appendChild(root);

    const Comp = defineComponent({
      setup() {
        return () =>
          h(CollapseTransition, null, {
            default: () =>
              visible.value ? h('div', { class: 'collapsible-box' }, 'Expandable body') : null,
          });
      },
    });

    const app = createApp(Comp);
    app.mount(root);

    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(128);

    visible.value = true;
    await nextTick();

    const box = root.querySelector('.collapsible-box') as HTMLElement;
    expect(box).not.toBeNull();
    expect(box.style.height).toBe('128px');
    expect(box.style.opacity).toBe('1');

    await new Promise((resolve) => setTimeout(resolve, 40));
    box.dispatchEvent(new Event('transitionend'));
    await nextTick();

    expect(box.style.height).toBe('');
    expect(box.style.opacity).toBe('');

    app.unmount();
    root.remove();
  });

  it('skips inline height/opacity styles when prefers-reduced-motion is enabled', async () => {
    mockReducedMotion(true);
    const visible = ref(false);
    const root = document.createElement('div');
    document.body.appendChild(root);

    const Comp = defineComponent({
      setup() {
        return () =>
          h(CollapseTransition, null, {
            default: () => (visible.value ? h('div', { class: 'reduced-box' }, 'Instant') : null),
          });
      },
    });

    const app = createApp(Comp);
    app.mount(root);

    visible.value = true;
    await nextTick();

    const box = root.querySelector('.reduced-box') as HTMLElement;
    expect(box).not.toBeNull();
    expect(box.style.height).toBe('');
    expect(box.style.opacity).toBe('');

    app.unmount();
    root.remove();
  });

  it('animates height to 0px on leave and cleans up after transitionend', async () => {
    mockReducedMotion(false);
    vi.spyOn(window, 'getComputedStyle').mockImplementation(
      () =>
        ({
          transitionDelay: '0s',
          transitionDuration: '0.26s',
          transitionProperty: 'height',
          animationDelay: '0s',
          animationDuration: '0s',
          boxSizing: 'border-box',
          borderTopWidth: '0px',
          borderBottomWidth: '0px',
        }) as CSSStyleDeclaration
    );
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(128);

    const visible = ref(true);
    const root = document.createElement('div');
    document.body.appendChild(root);

    const Comp = defineComponent({
      setup() {
        return () =>
          h(CollapseTransition, null, {
            default: () =>
              visible.value ? h('div', { class: 'collapsible-box' }, 'Expandable body') : null,
          });
      },
    });

    const app = createApp(Comp);
    app.mount(root);

    visible.value = false;
    await nextTick();

    const box = root.querySelector('.collapsible-box') as HTMLElement;
    expect(box).not.toBeNull();
    expect(box.style.height).toBe('0px');
    expect(box.style.opacity).toBe('0');

    await new Promise((resolve) => setTimeout(resolve, 40));
    box.dispatchEvent(new Event('transitionend'));
    await nextTick();

    expect(root.querySelector('.collapsible-box')).toBeNull();
    expect(box.style.height).toBe('');
    expect(box.style.opacity).toBe('');

    app.unmount();
    root.remove();
  });

  it('adds vertical border widths when box-sizing is border-box', async () => {
    mockReducedMotion(false);
    vi.spyOn(window, 'getComputedStyle').mockImplementation(
      () =>
        ({
          transitionDelay: '0s',
          transitionDuration: '0.35s',
          transitionProperty: 'height',
          animationDelay: '0s',
          animationDuration: '0s',
          boxSizing: 'border-box',
          borderTopWidth: '1px',
          borderBottomWidth: '1px',
        }) as CSSStyleDeclaration
    );
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(128);

    const visible = ref(false);
    const root = document.createElement('div');
    document.body.appendChild(root);

    const Comp = defineComponent({
      setup() {
        return () =>
          h(CollapseTransition, null, {
            default: () =>
              visible.value ? h('div', { class: 'bordered-box' }, 'Bordered body') : null,
          });
      },
    });

    const app = createApp(Comp);
    app.mount(root);

    visible.value = true;
    await nextTick();

    const box = root.querySelector('.bordered-box') as HTMLElement;
    expect(box).not.toBeNull();
    expect(box.style.height).toBe('130px');

    app.unmount();
    root.remove();
  });
});
