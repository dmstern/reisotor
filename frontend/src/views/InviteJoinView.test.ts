// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import InviteJoinView from './InviteJoinView.vue';
import { api, ApiError } from '../api/client';
import type { InvitePreview } from '../api/types';

const pushMock = vi.fn();
const routeState = { params: { token: 'valid-token' } };

vi.mock('vue-router', () => ({
  useRoute: () => routeState,
  useRouter: () => ({ push: pushMock }),
}));

const showToastMock = vi.fn();
vi.mock('../composables/useToast', () => ({
  useToast: () => ({ showToast: showToastMock }),
}));

const openAccountTierModalMock = vi.fn();
vi.mock('../composables/useAccountTierModal', () => ({
  useAccountTierModal: () => ({ openAccountTierModal: openAccountTierModalMock }),
}));

vi.mock('../api/client', () => {
  class MockApiError extends Error {
    status: number;
    constructor(status: number, message: string) {
      super(message);
      this.name = 'ApiError';
      this.status = status;
    }
  }

  return {
    ApiError: MockApiError,
    api: {
      get: vi.fn(),
      post: vi.fn(),
    },
  };
});

async function flushPromises() {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await nextTick();
}

function mountView() {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const pinia = createPinia();
  setActivePinia(pinia);
  const app = createApp({
    render: () => h(InviteJoinView),
  });
  app.use(pinia);
  app.mount(container);

  return {
    container,
    cleanUp() {
      app.unmount();
      container.remove();
    },
  };
}

const samplePreview: InvitePreview = {
  trip_id: 42,
  trip_name: 'Sommer in Lissabon',
  destination: 'Lissabon',
  start_date: '2026-08-01',
  end_date: '2026-08-14',
  image_url: null,
  role: 'member',
  already_member: false,
  current_role: null,
  member_cap_reached: false,
};

describe('InviteJoinView', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    vi.clearAllMocks();
    routeState.params.token = 'valid-token';
  });

  it('renders trip preview and joins on click', async () => {
    vi.mocked(api.get).mockImplementation(async (path: string) => {
      if (path === '/invites/valid-token') {
        return samplePreview;
      }

      if (path === '/trips') {
        return [];
      }

      return [];
    });
    vi.mocked(api.post).mockResolvedValueOnce({
      trip_id: 42,
      role: 'member',
      already_member: false,
      upgraded: false,
    });

    const { container, cleanUp } = mountView();
    await flushPromises();

    expect(container.textContent).toContain('Sommer in Lissabon');
    expect(container.textContent).toContain('Einladung als Mitreisende:r');

    const joinBtn = Array.from(container.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('Urlaub beitreten')
    );
    expect(joinBtn).toBeDefined();
    joinBtn?.click();
    await flushPromises();

    expect(api.post).toHaveBeenCalledWith('/invites/valid-token/join');
    expect(pushMock).toHaveBeenCalledWith('/trip/42');
    cleanUp();
  });

  it('uses viewer-friendly wording for guest invites', async () => {
    vi.mocked(api.get).mockImplementation(async (path: string) => {
      if (path === '/invites/valid-token') {
        return { ...samplePreview, role: 'guest' };
      }

      return [];
    });
    vi.mocked(api.post).mockResolvedValueOnce({
      trip_id: 42,
      role: 'guest',
      already_member: false,
      upgraded: false,
    });

    const { container, cleanUp } = mountView();
    await flushPromises();

    expect(container.textContent).toContain('Einladung als Gast');
    expect(container.textContent).not.toContain('Urlaub beitreten');

    const viewBtn = Array.from(container.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('Urlaub ansehen')
    );
    expect(viewBtn).toBeDefined();
    viewBtn?.click();
    await flushPromises();

    expect(api.post).toHaveBeenCalledWith('/invites/valid-token/join');
    expect(showToastMock).toHaveBeenCalledWith({
      message: 'Du siehst dir „Sommer in Lissabon“ jetzt als Gast an.',
      type: 'success',
    });
    expect(pushMock).toHaveBeenCalledWith('/trip/42');
    cleanUp();
  });

  it('renders invalid link empty state on 404', async () => {
    vi.mocked(api.get).mockRejectedValueOnce(
      new ApiError(404, 'Einladungs-Link ungültig oder nicht mehr aktiv')
    );

    const { container, cleanUp } = mountView();
    await flushPromises();

    expect(container.textContent).toContain('Einladung nicht gültig');
    expect(container.textContent).toContain('Einladungs-Link ungültig oder nicht mehr aktiv');
    cleanUp();
  });

  it('renders already_member state with direct Zum Urlaub button', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      ...samplePreview,
      already_member: true,
      current_role: 'admin',
    });

    const { container, cleanUp } = mountView();
    await flushPromises();

    expect(container.textContent).toContain('Du bist bereits Mitglied dieses Urlaubs');
    expect(container.textContent).toContain('Zum Urlaub');
    expect(container.textContent).not.toContain('Urlaub beitreten');
    cleanUp();
  });

  it('renders member_cap_reached warning and AccountTierModal button', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      ...samplePreview,
      member_cap_reached: true,
    });

    const { container, cleanUp } = mountView();
    await flushPromises();

    expect(container.textContent).toContain('Mitglieder-Limit');
    const tierBtn = Array.from(container.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('Mehr zum Basis-Konto')
    );
    expect(tierBtn).toBeDefined();
    tierBtn?.click();
    expect(openAccountTierModalMock).toHaveBeenCalledWith('members');
    cleanUp();
  });
});
