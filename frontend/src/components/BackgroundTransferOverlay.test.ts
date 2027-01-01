// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createApp, nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { createRouter, createMemoryHistory } from 'vue-router';
import BackgroundTransferOverlay from './BackgroundTransferOverlay.vue';
import { usePhotoTransfersStore } from '../stores/photoTransfers';

describe('BackgroundTransferOverlay', () => {
  let pinia: ReturnType<typeof createPinia>;
  let router: ReturnType<typeof createRouter>;
  let container: HTMLDivElement;
  let app: ReturnType<typeof createApp>;

  beforeEach(async () => {
    pinia = createPinia();
    setActivePinia(pinia);

    router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/trip/:tripId', name: 'dashboard', component: { template: '<div>Dash</div>' } },
        {
          path: '/trip/:tripId/photos',
          name: 'photos',
          component: { template: '<div>Photos</div>' },
        },
      ],
    });

    await router.push('/trip/42');
    await router.isReady();

    container = document.createElement('div');
    document.body.appendChild(container);

    app = createApp(BackgroundTransferOverlay);
    app.use(pinia);
    app.use(router);
    app.mount(container);
  });

  afterEach(() => {
    app.unmount();
    container.remove();
    document.body.innerHTML = '';
  });

  it('renders no transfer cards when no transfer is active', () => {
    expect(container.querySelectorAll('.transfer-card')).toHaveLength(0);
  });

  it('hides upload card on the same trip photos view and shows it on other routes or trips', async () => {
    const store = usePhotoTransfersStore();
    store.uploadActive = true;
    store.uploadTripId = 42;
    store.uploadCurrent = 2;
    store.uploadTotal = 5;
    store.uploadPercent = 40;
    store.uploadFileName = 'strand.jpg';
    await nextTick();

    const card = container.querySelector('.transfer-card');
    expect(card).not.toBeNull();
    expect(card?.textContent).toContain('Lade 2 von 5 Fotos hoch… (40%)');
    expect(card?.textContent).toContain('strand.jpg');

    const progress = card?.querySelector('[role="progressbar"]');
    expect(progress?.getAttribute('aria-valuenow')).toBe('40');

    const link = card?.querySelector('a.transfer-link') as HTMLAnchorElement;
    expect(link?.getAttribute('href')).toBe('/trip/42/photos');

    await router.push('/trip/42/photos');
    await nextTick();
    expect(
      container.querySelectorAll('.transfer-card:not(.transfer-list-leave-active)')
    ).toHaveLength(0);

    await router.push('/trip/99/photos');
    await nextTick();
    expect(
      container.querySelectorAll('.transfer-card:not(.transfer-list-leave-active)')
    ).toHaveLength(1);
  });

  it('calls cancelUpload when clicking the upload cancel button', async () => {
    const store = usePhotoTransfersStore();
    const cancelSpy = vi.spyOn(store, 'cancelUpload').mockImplementation(() => {});
    store.uploadActive = true;
    store.uploadTripId = 42;
    store.uploadTotal = 1;
    store.uploadPercent = 50;
    await nextTick();

    const cancelBtn = container.querySelector(
      'button[aria-label="Upload abbrechen"]'
    ) as HTMLButtonElement;
    expect(cancelBtn).not.toBeNull();
    cancelBtn.click();
    expect(cancelSpy).toHaveBeenCalledTimes(1);
  });

  it('shows ZIP download card with link outside photos view and tab hint on photos view', async () => {
    const store = usePhotoTransfersStore();
    const cancelSpy = vi.spyOn(store, 'cancelDownload').mockImplementation(() => {});
    store.downloadActive = true;
    store.downloadTripId = 42;
    store.downloadMode = 'selected';
    store.downloadCount = 6;
    await nextTick();

    expect(container.textContent).toContain('6 Fotos werden als ZIP gepackt…');
    expect(container.textContent).toContain('Zu Fotos wechseln');
    const link = container.querySelector('a.transfer-link') as HTMLAnchorElement;
    expect(link?.getAttribute('href')).toBe('/trip/42/photos');

    const cancelBtn = container.querySelector(
      'button[aria-label="Download abbrechen"]'
    ) as HTMLButtonElement;
    cancelBtn.click();
    expect(cancelSpy).toHaveBeenCalledTimes(1);

    await router.push('/trip/42/photos');
    await nextTick();
    expect(container.textContent).toContain('Bitte Browser-Tab nicht schließen');
    expect(container.querySelector('a.transfer-link')).toBeNull();
  });
});
