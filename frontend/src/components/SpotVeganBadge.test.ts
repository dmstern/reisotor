// @vitest-environment jsdom

import { describe, expect, it } from 'vitest';
import { createApp, h } from 'vue';
import { createPinia } from 'pinia';
import { renderToString } from 'vue/server-renderer';
import SpotVeganBadge from './SpotVeganBadge.vue';

describe('SpotVeganBadge', () => {
  it('renders nothing when vegan is null or undefined', async () => {
    for (const vegan of [null, undefined] as const) {
      const app = createApp({
        render: () => h(SpotVeganBadge, { vegan }),
      });
      app.use(createPinia());
      const html = await renderToString(app);
      expect(html).not.toContain('spot-vegan-badge');
    }
  });

  it('renders "Rein vegan" badge for vegan="only"', async () => {
    const app = createApp({
      render: () => h(SpotVeganBadge, { vegan: 'only' }),
    });
    app.use(createPinia());
    const html = await renderToString(app);
    expect(html).toContain('spot-vegan-badge');
    expect(html).toContain('spot-vegan-badge--only');
    expect(html).toContain('data-vegan-status="only"');
    expect(html).toContain('Rein vegan');
  });

  it('renders "Vegane Optionen" translucent badge for vegan="yes"', async () => {
    const app = createApp({
      render: () => h(SpotVeganBadge, { vegan: 'yes' }),
    });
    app.use(createPinia());
    const html = await renderToString(app);
    expect(html).toContain('spot-vegan-badge');
    expect(html).toContain('spot-vegan-badge--yes');
    expect(html).toContain('badge--translucent');
    expect(html).toContain('data-vegan-status="yes"');
    expect(html).toContain('Vegane Optionen');
  });
});
