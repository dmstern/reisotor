// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { createApp, h } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { renderToString } from 'vue/server-renderer';
import SpotCoverImage from './SpotCoverImage.vue';
import type { Spot } from '../api/types';

describe('SpotCoverImage', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  const mockSpot: Spot = {
    id: 1,
    trip_id: 1,
    title: 'Brandenburger Tor',
    category: 'Sehenswürdigkeit',
    lat: 52.5163,
    lng: 13.3777,
    image_url: null,
    address: 'Pariser Platz, 10117 Berlin',
    note: 'Ein schöner historischer Ort',
    note_format: 'text',
    created_by: 1,
    is_home: 0,
  } as Spot;

  function mountComponent(props: { spot: Spot }) {
    const app = createApp({
      render: () => h(SpotCoverImage, props),
    });
    app.use(createPinia());
    return renderToString(app);
  }

  it('renders placeholder icon when no image_url is provided', async () => {
    const html = await mountComponent({
      spot: mockSpot,
    });
    expect(html).toContain('placeholder');
    expect(html).not.toContain('background-image');
  });

  it('renders background-image style when image_url is provided', async () => {
    const html = await mountComponent({
      spot: { ...mockSpot, image_url: 'https://example.com/gate.jpg' },
    });
    expect(html).toContain(
      '/api/images/proxy?url=' + encodeURIComponent('https://example.com/gate.jpg')
    );
    expect(html).not.toContain('placeholder');
  });
});
