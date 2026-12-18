// @vitest-environment jsdom

import { describe, expect, it } from 'vitest';
import { createApp, h } from 'vue';
import { createPinia } from 'pinia';
import { renderToString } from 'vue/server-renderer';
import SpotWheelchairBadge from './SpotWheelchairBadge.vue';

describe('SpotWheelchairBadge', () => {
  it('renders nothing when wheelchair is null or undefined', async () => {
    for (const wheelchair of [null, undefined] as const) {
      const app = createApp({
        render: () => h(SpotWheelchairBadge, { wheelchair }),
      });
      app.use(createPinia());
      const html = await renderToString(app);
      expect(html).not.toContain('spot-wheelchair-badge');
    }
  });

  it('renders "Barrierefrei" primary badge for wheelchair="yes"', async () => {
    const app = createApp({
      render: () => h(SpotWheelchairBadge, { wheelchair: 'yes' }),
    });
    app.use(createPinia());
    const html = await renderToString(app);
    expect(html).toContain('spot-wheelchair-badge');
    expect(html).toContain('spot-wheelchair-badge--yes');
    expect(html).toContain('badge--primary');
    expect(html).not.toContain('badge--translucent');
    expect(html).toContain('data-wheelchair-status="yes"');
    expect(html).toContain('Barrierefrei');
  });

  it('renders "Teilweise barrierefrei" translucent badge for wheelchair="limited"', async () => {
    const app = createApp({
      render: () => h(SpotWheelchairBadge, { wheelchair: 'limited' }),
    });
    app.use(createPinia());
    const html = await renderToString(app);
    expect(html).toContain('spot-wheelchair-badge');
    expect(html).toContain('spot-wheelchair-badge--limited');
    expect(html).toContain('badge--primary');
    expect(html).toContain('badge--translucent');
    expect(html).toContain('data-wheelchair-status="limited"');
    expect(html).toContain('Teilweise barrierefrei');
  });
});
