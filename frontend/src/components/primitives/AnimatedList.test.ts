// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, ref } from 'vue';
import { renderToString } from 'vue/server-renderer';
import AnimatedList from './AnimatedList.vue';
import * as listTransition from '../../utils/listTransition';

describe('AnimatedList primitive', () => {
  it('renders default div.animated-list and custom tag with fallthrough class', async () => {
    const defaultApp = createApp({
      render: () =>
        h(
          AnimatedList,
          { class: 'custom-list' },
          {
            default: () => [h('div', { key: 'a' }, 'Item A')],
          }
        ),
    });

    const defaultHtml = await renderToString(defaultApp);
    expect(defaultHtml).toContain('class="animated-list custom-list"');
    expect(defaultHtml).toContain('<div');
    expect(defaultHtml).toContain('Item A');

    const ulApp = createApp({
      render: () =>
        h(
          AnimatedList,
          { tag: 'ul', class: 'entries' },
          {
            default: () => [h('li', { key: 'b' }, 'Item B')],
          }
        ),
    });

    const ulHtml = await renderToString(ulApp);
    expect(ulHtml).toContain('<ul');
    expect(ulHtml).toContain('class="animated-list entries"');
    expect(ulHtml).toContain('<li>Item B</li>');
  });

  it('pins leaving elements by default and skips pinning when pinLeaving is false', async () => {
    const pinSpy = vi.spyOn(listTransition, 'pinLeavingElementRect');

    function mountList(pinLeaving: boolean) {
      const items = ref(['one', 'two']);
      const root = document.createElement('div');
      document.body.appendChild(root);

      const Comp = defineComponent({
        setup() {
          return () =>
            h(
              AnimatedList,
              { tag: 'ul', pinLeaving },
              {
                default: () => items.value.map((item) => h('li', { key: item }, item)),
              }
            );
        },
      });

      const app = createApp(Comp);
      app.mount(root);
      return {
        items,
        cleanup: () => {
          app.unmount();
          root.remove();
        },
      };
    }

    const firstMount = mountList(true);
    firstMount.items.value = ['one'];
    await nextTick();
    expect(pinSpy).toHaveBeenCalledTimes(1);
    firstMount.cleanup();

    pinSpy.mockClear();

    const secondMount = mountList(false);
    secondMount.items.value = ['one'];
    await nextTick();
    expect(pinSpy).not.toHaveBeenCalled();
    secondMount.cleanup();

    pinSpy.mockRestore();
  });
});
