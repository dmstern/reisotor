// @vitest-environment jsdom

import { describe, it, expect, vi } from 'vitest';
import { createApp, h, type Component } from 'vue';
import { createPinia } from 'pinia';
import { renderToString } from 'vue/server-renderer';
import Badge from './Badge.vue';

function createTestApp(
  rootComponent: Component,
  props: Record<string, unknown> = {},
  slots: Record<string, () => unknown> = { default: () => 'Test Badge' }
) {
  const pinia = createPinia();
  const app = createApp({
    render: () => h(rootComponent, props, slots),
  });
  app.use(pinia);
  return app;
}

describe('Badge primitive', () => {
  it('renders default badge with slot text', async () => {
    const app = createTestApp(Badge, { variant: 'primary', size: 'sm' });
    const html = await renderToString(app);
    expect(html).toContain('<span');
    expect(html).toContain('badge--primary');
    expect(html).toContain('badge--size-sm');
    expect(html).toContain('Test Badge');
    expect(html).not.toContain('badge__close-btn');
    expect(html).not.toContain('badge--translucent');
  });

  it('adds badge--translucent when translucent is true', async () => {
    const app = createTestApp(Badge, { variant: 'primary', translucent: true });
    const html = await renderToString(app);
    expect(html).toContain('badge--primary');
    expect(html).toContain('badge--translucent');
  });

  it('renders closable badge with integrated close button', async () => {
    const app = createTestApp(Badge, {
      closable: true,
      closeTitle: 'Filter entfernen',
      closeAriaLabel: 'Filter entfernen',
      closeButtonClass: 'custom-close-class',
    });
    const html = await renderToString(app);
    expect(html).toContain('badge--closable');
    expect(html).toContain('<button');
    expect(html).toContain('badge__close-btn');
    expect(html).toContain('custom-close-class');
    expect(html).toContain('aria-label="Filter entfernen"');
    expect(html).toContain('title="Filter entfernen"');
  });

  it('emits close event when close button is clicked', async () => {
    const onClose = vi.fn();
    const container = document.createElement('div');
    document.body.appendChild(container);

    const pinia = createPinia();
    const app = createApp({
      render: () => h(Badge, { closable: true, onClose }, { default: () => 'Klickbar' }),
    });
    app.use(pinia);
    app.mount(container);

    const closeBtn = container.querySelector('.badge__close-btn') as HTMLButtonElement;
    expect(closeBtn).not.toBeNull();
    closeBtn.click();

    expect(onClose).toHaveBeenCalledTimes(1);

    app.unmount();
    container.remove();
  });

  it('renders optional count indicator when count prop is provided (including 0)', async () => {
    const appWithCount = createTestApp(Badge, { as: 'button', variant: 'primary', count: 2 });
    const htmlWithCount = await renderToString(appWithCount);
    expect(htmlWithCount).toContain('<button');
    expect(htmlWithCount).toContain('type="button"');
    expect(htmlWithCount).toContain('badge--interactive');
    expect(htmlWithCount).toContain('badge--has-count');
    expect(htmlWithCount).toContain('badge__count');
    expect(htmlWithCount).toContain('2');

    const appWithZero = createTestApp(Badge, { count: 0 });
    const htmlWithZero = await renderToString(appWithZero);
    expect(htmlWithZero).toContain('badge--has-count');
    expect(htmlWithZero).toContain('badge__count');
    expect(htmlWithZero).toContain('0');

    const appWithoutCount = createTestApp(Badge, {});
    const htmlWithoutCount = await renderToString(appWithoutCount);
    expect(htmlWithoutCount).not.toContain('badge--has-count');
    expect(htmlWithoutCount).not.toContain('badge__count');
  });
});
