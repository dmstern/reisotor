// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { createRouter, createMemoryHistory } from 'vue-router';
import { renderToString } from 'vue/server-renderer';

vi.mock('virtual:pwa-register', () => ({
  registerSW: vi.fn(() => vi.fn()),
}));

vi.mock('../api/client', () => ({
  api: {
    get: vi.fn().mockResolvedValue([]),
    post: vi.fn(),
  },
}));

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

import NotificationInbox from './NotificationInbox.vue';
import { useNotificationsStore } from '../stores/notifications';
import { usePwaUpdateStore } from '../stores/pwaUpdate';
import { usePwaInstallStore } from '../stores/pwaInstall';
import { useAuthStore } from '../stores/auth';
import { useAdminMessagesStore } from '../stores/adminMessages';

describe('NotificationInbox', () => {
  let pinia: ReturnType<typeof createPinia>;
  let router: ReturnType<typeof createRouter>;

  beforeEach(async () => {
    document.body.innerHTML = '';
    pinia = createPinia();
    setActivePinia(pinia);
    router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/', component: { template: '<div />' } }],
    });
    await router.push('/');
    await router.isReady();
    localStorage.clear();
  });

  async function renderInbox() {
    const app = createApp({
      render: () => h(NotificationInbox),
    });
    app.use(pinia);
    app.use(router);
    return renderToString(app);
  }

  it('renders no badge and no dot when there are no unread items or system notices', async () => {
    const pwaInstall = usePwaInstallStore();
    pwaInstall.isStandalone = true; // no install notice

    const html = await renderInbox();
    expect(html).not.toContain('unread-badge');
    expect(html).not.toContain('bell-dot');
    expect(html).not.toContain('unseen-dot');
    expect(html).toContain('aria-label="Benachrichtigungen"');
  });

  it('renders unseen-dot (roter Punkt) when system notices exist and unreadCount is 0', async () => {
    const pwaInstall = usePwaInstallStore();
    pwaInstall.isStandalone = false;
    pwaInstall.dismissed = false; // "Als App installierbar" active

    const html = await renderInbox();
    expect(html).not.toContain('unread-badge');
    expect(html).toContain('bell-dot');
    expect(html).toContain('unseen-dot');
    expect(html).toContain('aria-label="Benachrichtigungen (Neuigkeiten verfügbar)"');
  });

  it('renders unseen-dot when pwa update needRefresh is true', async () => {
    const pwaInstall = usePwaInstallStore();
    pwaInstall.isStandalone = true;
    const pwaUpdate = usePwaUpdateStore();
    pwaUpdate.needRefresh = true;

    const html = await renderInbox();
    expect(html).not.toContain('unread-badge');
    expect(html).toContain('bell-dot');
    expect(html).toContain('unseen-dot');
  });

  it('renders unread-badge with count when notifications.unreadCount > 0', async () => {
    const notifications = useNotificationsStore();
    notifications.items = [
      {
        id: 1,
        trip_id: 1,
        domain: 'packing',
        entity_id: null,
        action: 'create',
        action_label: 'etwas geändert',
        domain_label: 'Packliste',
        created_at: new Date().toISOString(),
        read: false,
        actor: { id: 2, username: 'Alice', avatar: null },
      },
    ];

    const html = await renderInbox();
    expect(html).toContain('unread-badge');
    expect(html).toContain('>1<');
    expect(html).not.toContain('bell-dot');
    expect(html).toContain('aria-label="Benachrichtigungen (1 ungelesen)"');
  });

  it('renders unseen-dot when release notes notice is active', async () => {
    const pwaInstall = usePwaInstallStore();
    pwaInstall.isStandalone = true;
    const pwaUpdate = usePwaUpdateStore();
    pwaUpdate.showReleaseNotesNotice = true;

    const html = await renderInbox();
    expect(html).toContain('bell-dot');
    expect(html).toContain('unseen-dot');
  });

  it('renders unread-badge with count when admin has unread contact messages', async () => {
    const pwaInstall = usePwaInstallStore();
    pwaInstall.isStandalone = true;
    const auth = useAuthStore();
    auth.user = {
      id: 1,
      username: 'admin',
      email: 'admin@example.com',
      is_admin: true,
      avatar: '🙂',
    };
    const adminMessages = useAdminMessagesStore();
    adminMessages.setUnreadCount(3);

    const html = await renderInbox();
    expect(html).toContain('unread-badge');
    expect(html).toContain('>3<');
    expect(html).toContain('aria-label="Benachrichtigungen (3 ungelesen)"');
  });

  it('focuses dropdown on open and restores focus to bell button on Escape', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);

    const app = createApp({
      render: () => h(NotificationInbox),
    });
    app.use(pinia);
    app.use(router);
    app.mount(container);

    const bellBtn = container.querySelector('.bell-btn') as HTMLButtonElement;
    expect(bellBtn).toBeTruthy();
    expect(bellBtn.getAttribute('aria-expanded')).toBe('false');

    bellBtn.focus();
    bellBtn.click();
    await nextTick();
    await nextTick();

    expect(bellBtn.getAttribute('aria-expanded')).toBe('true');
    const dropdown = document.body.querySelector('.notification-dropdown') as HTMLElement;
    expect(dropdown).toBeTruthy();
    expect(dropdown.contains(document.activeElement)).toBe(true);

    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    );
    await nextTick();
    await nextTick();

    expect(bellBtn.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(bellBtn);

    app.unmount();
    container.remove();
  });

  it('renders personal reminder items with title & body and counts them in unread badge', async () => {
    const notifications = useNotificationsStore();
    notifications.items = [
      {
        id: 42,
        kind: 'reminder',
        reminder_kind: 'daily_briefing',
        trip_id: 1,
        domain: 'todos',
        entity_id: 7,
        action: 'daily_briefing',
        action_label: '',
        domain_label: 'ToDos',
        title: 'Tages-Briefing · Sommerurlaub',
        body: 'ToDo fällig: Reisepass prüfen',
        target_url: '/trip/1/listen?tab=todo#todo-7',
        created_at: new Date().toISOString(),
        read: false,
        actor: null,
      },
    ];

    const container = document.createElement('div');
    document.body.appendChild(container);
    const app = createApp({
      render: () => h(NotificationInbox),
    });
    app.use(pinia);
    app.use(router);
    app.mount(container);

    const badge = container.querySelector('.unread-badge');
    expect(badge?.textContent?.trim()).toBe('1');

    const bellBtn = container.querySelector('.bell-btn') as HTMLButtonElement;
    bellBtn.click();
    await nextTick();
    await nextTick();

    const dropdown = document.body.querySelector('.notification-dropdown') as HTMLElement;
    expect(dropdown.textContent).toContain('Tages-Briefing · Sommerurlaub');
    expect(dropdown.textContent).toContain('ToDo fällig: Reisepass prüfen');

    app.unmount();
    container.remove();
  });

  it('shows changed field labels and sets detailFieldHighlight on click', async () => {
    const notifications = useNotificationsStore();
    notifications.items = [
      {
        id: 77,
        kind: 'activity',
        trip_id: 1,
        domain: 'ideas',
        entity_id: 12,
        action: 'updated',
        action_label: 'Beschreibung & Kosten geändert',
        changed_fields: ['note', 'costs'],
        changed_field_labels: ['Beschreibung', 'Kosten'],
        domain_label: 'Touren',
        created_at: new Date().toISOString(),
        read: false,
        actor: { id: 2, username: 'Ben', avatar: null },
      },
    ];

    const container = document.createElement('div');
    document.body.appendChild(container);
    const app = createApp({
      render: () => h(NotificationInbox),
    });
    app.use(pinia);
    app.use(router);
    app.mount(container);

    const bellBtn = container.querySelector('.bell-btn') as HTMLButtonElement;
    bellBtn.click();
    await nextTick();
    await nextTick();

    const row = document.body.querySelector('.notification-row') as HTMLButtonElement;
    expect(row.textContent).toContain('Beschreibung & Kosten geändert');
    row.click();
    await nextTick();

    expect(notifications.detailFieldHighlight).toMatchObject({
      domain: 'ideas',
      entityId: 12,
      fields: ['note', 'costs'],
    });

    app.unmount();
    container.remove();
  });
});
