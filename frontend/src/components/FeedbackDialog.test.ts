// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import FeedbackDialog from './FeedbackDialog.vue';
import { api, ApiError } from '../api/client';
import { useAuthStore } from '../stores/auth';
import { useBuildInfoStore } from '../stores/buildInfo';

describe('FeedbackDialog', () => {
  let pinia: ReturnType<typeof createPinia>;

  beforeEach(() => {
    document.body.innerHTML = '';
    pinia = createPinia();
    setActivePinia(pinia);
  });

  function mountDialog(props: {
    modelValue: boolean;
    initialTitle?: string;
    initialDescription?: string;
  }) {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const app = createApp({
      render: () => h(FeedbackDialog, props),
    });
    app.use(pinia);
    app.mount(container);
    return {
      cleanUp: () => {
        app.unmount();
        container.remove();
        document.body.innerHTML = '';
      },
    };
  }

  it('renders warning alert, opens confirmation modal on submit, and submits after confirming', async () => {
    const postSpy = vi.spyOn(api, 'post').mockResolvedValue({
      issue_number: 123,
      issue_url: 'https://github.com/dmstern/reisotor/issues/123',
    });

    const { cleanUp } = mountDialog({
      modelValue: true,
      initialTitle: 'Test Fehler',
      initialDescription: 'Beschreibung hier',
    });
    await nextTick();

    expect(document.body.querySelector('.alert--warning')).toBeTruthy();
    expect(document.body.innerHTML).toContain('Öffentlich im Internet sichtbar');

    const form = document.body.querySelector('form');
    expect(form).toBeTruthy();

    form!.dispatchEvent(new Event('submit'));
    await nextTick();

    // Noch nicht abgesendet, erst Bestätigungsdialog sichtbar
    expect(postSpy).not.toHaveBeenCalled();
    expect(document.body.innerHTML).toContain('Öffentlich auf GitHub veröffentlichen?');

    // Abbrechen im Bestätigungsdialog sendet nicht ab
    const cancelConfirmBtn = document.body.querySelector(
      '.publish-confirm-dialog .btn-cancel'
    ) as HTMLButtonElement | null;
    expect(cancelConfirmBtn).toBeTruthy();
    cancelConfirmBtn!.click();
    await nextTick();
    expect(postSpy).not.toHaveBeenCalled();

    // Erneut absenden und diesmal bestätigen
    form!.dispatchEvent(new Event('submit'));
    await nextTick();

    const confirmBtn = document.body.querySelector(
      '.btn-confirm-publish'
    ) as HTMLButtonElement | null;
    expect(confirmBtn).toBeTruthy();
    confirmBtn!.click();
    await nextTick();
    await nextTick();

    expect(postSpy).toHaveBeenCalledWith(
      '/feedback',
      expect.objectContaining({
        title: 'Test Fehler',
        description: 'Beschreibung hier',
        type: 'bug',
      })
    );
    expect(document.body.innerHTML).toContain('Issue #123');

    cleanUp();
  });

  it('displays rich text error and GitHub fallback button with prefilled URL on failure', async () => {
    const buildInfoStore = useBuildInfoStore();
    buildInfoStore.buildInfo = {
      version: '1.3.0',
      ref: null,
      builtAt: null,
      changelog: null,
      repoUrl: 'https://github.com/dmstern/reisotor',
      hostingLocation: 'Berlin',
      environment: 'production',
    };

    vi.spyOn(api, 'post').mockRejectedValue(
      new ApiError(
        503,
        'Auf diesem Server ist kein GitHub-Zugang (GITHUB_TOKEN) eingerichtet. Bei selbstgehosteten Instanzen können Fehler direkt auf GitHub gemeldet werden: https://github.com/dmstern/reisotor/issues'
      )
    );

    const { cleanUp } = mountDialog({
      modelValue: true,
      initialTitle: 'Bug im Kalender',
      initialDescription: 'Details zum Bug',
    });
    await nextTick();

    const form = document.body.querySelector('form');
    form!.dispatchEvent(new Event('submit'));
    await nextTick();

    const confirmBtn = document.body.querySelector(
      '.btn-confirm-publish'
    ) as HTMLButtonElement | null;
    confirmBtn!.click();
    await nextTick();
    await nextTick();

    expect(document.body.innerHTML).toContain('GITHUB_TOKEN');
    expect(document.body.innerHTML).toContain('Als Issue auf GitHub öffnen');

    const fallbackBtn = document.body.querySelector(
      '.github-fallback-btn'
    ) as HTMLAnchorElement | null;
    expect(fallbackBtn).toBeTruthy();
    expect(fallbackBtn?.href).toContain('https://github.com/dmstern/reisotor/issues/new');
    expect(fallbackBtn?.href).toContain('Bug+im+Kalender');
    expect(fallbackBtn?.href).toContain('Details+zum+Bug');

    cleanUp();
  });

  it('renders "Auf GitHub öffnen" button with prefilled title, description and optional email', async () => {
    const buildInfoStore = useBuildInfoStore();
    buildInfoStore.buildInfo = {
      version: '1.3.0',
      ref: null,
      builtAt: null,
      changelog: null,
      repoUrl: 'https://github.com/dmstern/reisotor',
      hostingLocation: 'Berlin',
      environment: 'production',
    };

    const { cleanUp } = mountDialog({
      modelValue: true,
      initialTitle: 'Mein Feedback',
      initialDescription: 'Das ist mein Text',
    });
    await nextTick();

    const directBtn = document.body.querySelector('.btn-github-direct') as HTMLAnchorElement | null;
    expect(directBtn).toBeTruthy();
    expect(directBtn?.href).toContain('https://github.com/dmstern/reisotor/issues/new');
    expect(directBtn?.href).toContain('Mein+Feedback');
    expect(directBtn?.href).toContain('Das+ist+mein+Text');

    cleanUp();
  });

  it('does not include profile email by default when opt-in checkbox is unchecked', async () => {
    const authStore = useAuthStore();
    authStore.user = {
      id: 1,
      username: 'alice',
      avatar: '🧳',
      email: 'alice@example.com',
    };

    const postSpy = vi.spyOn(api, 'post').mockResolvedValue({
      issue_number: 200,
      issue_url: 'https://github.com/dmstern/reisotor/issues/200',
    });

    const { cleanUp } = mountDialog({
      modelValue: true,
      initialTitle: 'Kein Mail-Leak',
      initialDescription: 'Beschreibung ohne Mail',
    });
    await nextTick();

    const optInCheckbox = document.body.querySelector(
      '#feedback-include-email'
    ) as HTMLInputElement | null;
    expect(optInCheckbox).toBeTruthy();
    expect(optInCheckbox?.checked).toBe(false);
    expect(document.body.querySelector('#feedback-contact-email')).toBeNull();

    const directBtn = document.body.querySelector('.btn-github-direct') as HTMLAnchorElement | null;
    expect(directBtn?.href).not.toContain('alice');
    expect(directBtn?.href).not.toContain('Kontakt');

    const form = document.body.querySelector('form');
    form!.dispatchEvent(new Event('submit'));
    await nextTick();

    expect(document.body.innerHTML).toContain('Deine E-Mail-Adresse wird nicht mitgesendet.');

    const confirmBtn = document.body.querySelector(
      '.btn-confirm-publish'
    ) as HTMLButtonElement | null;
    confirmBtn!.click();
    await nextTick();
    await nextTick();

    expect(postSpy).toHaveBeenCalledWith('/feedback', {
      type: 'bug',
      title: 'Kein Mail-Leak',
      description: 'Beschreibung ohne Mail',
      screenshot: undefined,
      includeEmail: false,
      email: undefined,
    });

    cleanUp();
  });

  it('prefills profile email when opt-in checkbox is checked, allows editing, and omits again when unchecked', async () => {
    const authStore = useAuthStore();
    authStore.user = {
      id: 1,
      username: 'alice',
      avatar: '🧳',
      email: 'alice@example.com',
    };

    const postSpy = vi.spyOn(api, 'post').mockResolvedValue({
      issue_number: 201,
      issue_url: 'https://github.com/dmstern/reisotor/issues/201',
    });

    const { cleanUp } = mountDialog({
      modelValue: true,
      initialTitle: 'Mit Mail-Opt-in',
      initialDescription: 'Rückfragen erwünscht',
    });
    await nextTick();

    const optInCheckbox = document.body.querySelector(
      '#feedback-include-email'
    ) as HTMLInputElement;
    optInCheckbox.checked = true;
    optInCheckbox.dispatchEvent(new Event('change'));
    await nextTick();

    const emailInput = document.body.querySelector('#feedback-contact-email') as HTMLInputElement;
    expect(emailInput).toBeTruthy();
    expect(emailInput.value).toBe('alice@example.com');

    const directBtn = document.body.querySelector('.btn-github-direct') as HTMLAnchorElement | null;
    expect(directBtn?.href).toContain('alice%40example.com');

    // Nutzer passt die vorausgefüllte E-Mail-Adresse an
    emailInput.value = 'custom-feedback@example.com';
    emailInput.dispatchEvent(new Event('input'));
    await nextTick();

    expect(directBtn?.href).toContain('custom-feedback%40example.com');

    // Einmal abwählen -> darf E-Mail wieder nicht mitgesendet werden
    optInCheckbox.checked = false;
    optInCheckbox.dispatchEvent(new Event('change'));
    await nextTick();

    expect(document.body.querySelector('#feedback-contact-email')).toBeNull();
    expect(directBtn?.href).not.toContain('custom-feedback');

    // Erneut anhaken -> angepasste Adresse bleibt im Dialog und wird gesendet
    optInCheckbox.checked = true;
    optInCheckbox.dispatchEvent(new Event('change'));
    await nextTick();

    const form = document.body.querySelector('form');
    form!.dispatchEvent(new Event('submit'));
    await nextTick();

    expect(document.body.innerHTML).toContain('custom-feedback@example.com');

    const confirmBtn = document.body.querySelector(
      '.btn-confirm-publish'
    ) as HTMLButtonElement | null;
    confirmBtn!.click();
    await nextTick();
    await nextTick();

    expect(postSpy).toHaveBeenCalledWith('/feedback', {
      type: 'bug',
      title: 'Mit Mail-Opt-in',
      description: 'Rückfragen erwünscht',
      screenshot: undefined,
      includeEmail: true,
      email: 'custom-feedback@example.com',
    });

    cleanUp();
  });

  it('triggers file input click via secondary small screenshot upload button', async () => {
    const { cleanUp } = mountDialog({ modelValue: true });
    await nextTick();

    const uploadBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Screenshot hinzufügen')
    ) as HTMLButtonElement | undefined;
    expect(uploadBtn).toBeDefined();
    expect(uploadBtn?.classList.contains('btn--secondary')).toBe(true);
    expect(uploadBtn?.classList.contains('btn--sm')).toBe(false);

    const fileInput = document.body.querySelector(
      'input[type="file"][aria-label="Screenshot auswählen"]'
    ) as HTMLInputElement | null;
    expect(fileInput).not.toBeNull();
    const clickSpy = vi.spyOn(fileInput!, 'click');

    uploadBtn?.click();
    expect(clickSpy).toHaveBeenCalledTimes(1);

    cleanUp();
  });
});
