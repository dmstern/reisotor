// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { ApiError, rawRequest } from '../api/client';
import {
  useErrorNotifier,
  formatDiagnosticMarkdown,
  buildFeedbackPrefill,
  createCapturedError,
} from './useErrorNotifier';
import { useToast } from './useToast';
import { useBuildInfoStore } from '../stores/buildInfo';

describe('useErrorNotifier', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    const { clearToasts } = useToast();
    clearToasts();
    const { clearErrors } = useErrorNotifier();
    clearErrors();
  });

  it('normalizes an ApiError with method and path and triggers an error toast with action', () => {
    const { notifyError, recentErrors, isErrorModalOpen, activeError } = useErrorNotifier();
    const { toasts } = useToast();

    const err = new ApiError(500, 'Datenbank-Fehler', {
      method: 'PUT',
      path: '/diary/42',
    });

    const captured = notifyError(err, 'Tagebucheintrag konnte nicht gespeichert werden');

    expect(captured).not.toBeNull();
    expect(captured?.kind).toBe('api');
    expect(captured?.status).toBe(500);
    expect(captured?.method).toBe('PUT');
    expect(captured?.path).toBe('/diary/42');
    expect(captured?.summary).toBe(
      'Tagebucheintrag konnte nicht gespeichert werden: Datenbank-Fehler (HTTP 500)'
    );
    expect(recentErrors.value).toHaveLength(1);

    expect(toasts.value).toHaveLength(1);
    expect(toasts.value[0].type).toBe('error');
    expect(toasts.value[0].duration).toBeGreaterThanOrEqual(8000);
    expect(toasts.value[0].action?.label).toBe('Details anzeigen');

    // Triggering toast action opens the ErrorDetailModal
    if (toasts.value[0].action && 'onClick' in toasts.value[0].action) {
      toasts.value[0].action.onClick?.();
    }

    expect(isErrorModalOpen.value).toBe(true);
    expect(activeError.value?.id).toBe(captured?.id);
  });

  it('ignores AbortError, HTTP 401, and HTTP 0 (offline cache miss)', () => {
    const { notifyError, recentErrors } = useErrorNotifier();
    const { toasts } = useToast();

    const abortErr = new DOMException('The user aborted a request.', 'AbortError');
    const authErr = new ApiError(401, 'Unauthorized', { method: 'GET', path: '/todos' });
    const offlineCacheMiss = new ApiError(0, 'Offline', { method: 'GET', path: '/todos' });

    expect(notifyError(abortErr)).toBeNull();
    expect(notifyError(authErr)).toBeNull();
    expect(notifyError(offlineCacheMiss)).toBeNull();

    expect(recentErrors.value).toHaveLength(0);
    expect(toasts.value).toHaveLength(0);
  });

  it('marks an error as handled so a subsequent rethrow does not trigger a duplicate toast', () => {
    const { notifyError } = useErrorNotifier();
    const { toasts } = useToast();

    const err = new TypeError('Cannot read properties of null');
    const first = notifyError(err, 'Speichern fehlgeschlagen');
    const second = notifyError(err);

    expect(first).not.toBeNull();
    expect(second).toBeNull();
    expect(toasts.value).toHaveLength(1);
  });

  it('deduplicates identical errors within 2000ms flood window', () => {
    vi.useFakeTimers();

    try {
      const { notifyError, recentErrors } = useErrorNotifier();
      const { toasts } = useToast();

      const err1 = new ApiError(502, 'Bad Gateway', { method: 'GET', path: '/spots' });
      const err2 = new ApiError(502, 'Bad Gateway', { method: 'GET', path: '/spots' });

      expect(notifyError(err1)).not.toBeNull();
      expect(notifyError(err2)).toBeNull();
      expect(toasts.value).toHaveLength(1);
      expect(recentErrors.value).toHaveLength(1);

      vi.advanceTimersByTime(2500);
      const err3 = new ApiError(502, 'Bad Gateway', { method: 'GET', path: '/spots' });
      expect(notifyError(err3)).not.toBeNull();
      expect(recentErrors.value).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('formats diagnostic markdown with metadata and stacktrace', () => {
    const buildInfoStore = useBuildInfoStore();
    buildInfoStore.buildInfo = {
      version: '1.12.0',
      ref: 'abcdef123456',
      builtAt: '2026-10-18T12:00:00Z',
      changelog: null,
      repoUrl: '',
      hostingLocation: '',
      environment: 'production',
    };

    const { notifyOutboxRejected } = useErrorNotifier();
    const err = new ApiError(400, 'Ungültiges Datum', { method: 'POST', path: '/schedule' });
    const captured = notifyOutboxRejected(
      {
        id: 'outbox-1',
        method: 'POST',
        path: '/schedule',
        body: { title: 'Test' },
        createdAt: '2026-10-18T12:00:00Z',
      },
      err
    );

    expect(captured).not.toBeNull();
    expect(captured?.kind).toBe('sync');
    expect(captured?.summary).toContain('Offline-Änderung vom Server abgelehnt');

    const md = formatDiagnosticMarkdown(captured!);
    expect(md).toContain('### Fehlerdiagnose');
    expect(md).toContain('Offline-Sync-Konflikt (HTTP 400)');
    expect(md).toContain('`POST /schedule`');
    expect(md).toContain('v1.12.0 (abcdef1)');
  });

  it('notifies on outbox failure with 500 error', () => {
    const { notifyOutboxFailed } = useErrorNotifier();
    const err = new ApiError(500, 'Internal Server Error', { method: 'POST', path: '/budget' });
    const captured = notifyOutboxFailed(
      {
        id: 'outbox-2',
        method: 'POST',
        path: '/budget',
        body: { amount: 50 },
        createdAt: '2026-10-18T12:00:00Z',
      },
      err
    );

    expect(captured).not.toBeNull();
    expect(captured?.kind).toBe('sync');
    expect(captured?.summary).toContain('Synchronisierung fehlgeschlagen');
    expect(captured?.status).toBe(500);
  });

  it('includes ApiError data details in diagnostic stack output', () => {
    const err = new ApiError(404, 'Keine Route', {
      method: 'POST',
      path: '/trips/1/routes/directions',
      data: { details: 'OpenRouteService HTTP 404: code 2010' },
    });

    const captured = createCapturedError(err, 'Routenberechnung');

    expect(captured.stack).toContain('Response Details:');
    expect(captured.stack).toContain('OpenRouteService HTTP 404: code 2010');
  });

  it('enriches string-based openErrorModal calls with recent rawRequest ApiError metadata', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: 'Upstream quota exceeded' }), {
        status: 429,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    try {
      await expect(
        rawRequest('/trips/1/routes/directions', { method: 'POST', body: '{}' })
      ).rejects.toThrow('Upstream quota exceeded');

      const { openErrorModal, activeError, isErrorModalOpen } = useErrorNotifier();
      openErrorModal('Routenberechnung fehlgeschlagen', { context: 'Routenberechnung' });

      expect(isErrorModalOpen.value).toBe(true);
      expect(activeError.value?.kind).toBe('api');
      expect(activeError.value?.status).toBe(429);
      expect(activeError.value?.method).toBe('POST');
      expect(activeError.value?.path).toBe('/trips/1/routes/directions');
      expect(activeError.value?.summary).toContain(
        'Routenberechnung: Routenberechnung fehlgeschlagen'
      );
      expect(activeError.value?.summary).toContain('(HTTP 429)');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('opens FeedbackDialog state directly via openErrorFeedback', () => {
    const { openErrorFeedback, isFeedbackModalOpen, isErrorModalOpen, activeError } =
      useErrorNotifier();

    openErrorFeedback(new Error('Verbindung unterbrochen'), 'Wetterdaten laden');

    expect(isErrorModalOpen.value).toBe(false);
    expect(isFeedbackModalOpen.value).toBe(true);
    expect(activeError.value?.summary).toContain('Wetterdaten laden');
  });

  it('strips HTML from error payloads, avoids V8 stack header duplication, and formats multiline messages safely', () => {
    const htmlMessage = `<html lang="en">
<head><title>Deprecated HeiGIT API URL</title><style>.hidden{display:none}</style></head>
<body><h1>410: GONE</h1><p>Use api.heigit.org instead.</p></body>
</html>
Profil: driving-car (fastest)
Koordinaten: [38.7055, -9.133] -> [38.6916, -9.2159]`;

    const err = new Error(htmlMessage);
    err.stack = `Error: ${htmlMessage}\n    at calculateRoute (useRouteCalculation.ts:260:62)\n    at run (vue.js:10:5)`;

    const captured = createCapturedError(err, {
      context: 'Routenberechnung (Auto)',
      summaryOverride: `Routenberechnung (Auto): OpenRouteService meldete Fehler (410): ${htmlMessage}`,
    });

    expect(captured.summary).not.toMatch(/<(?:html|head|body|style|h1|p)\b/i);
    expect(captured.rawMessage).not.toMatch(/<(?:html|head|body|style|h1|p)\b/i);
    expect(captured.rawMessage).toContain('Koordinaten: [38.7055, -9.133] -> [38.6916, -9.2159]');
    expect(captured.stack).not.toContain('Deprecated HeiGIT API URL');
    expect(captured.stack).toContain('calculateRoute (useRouteCalculation.ts:260:62)');

    const md = formatDiagnosticMarkdown(captured);
    expect(md).toContain('- **Fehlermeldung:** `Error`');
    expect(md).toContain('```text');
    expect(md).not.toContain('- **Fehlermeldung:** `Error: Error:');
  });

  it('bounds buildFeedbackPrefill description well below 5000 chars and keeps details tags balanced', () => {
    const hugeHtml = `<html><body><h1>410 GONE</h1><p>${'Very long error response '.repeat(250)}</p></body></html>`;
    const hugeStack = Array.from(
      { length: 60 },
      (_, idx) =>
        `    at frame${idx} (http://localhost:5173/src/very/long/module/path/file-${idx}.ts:100:20)`
    ).join('\n');

    const err = new Error(hugeHtml);
    err.stack = `Error: ${hugeHtml}\n${hugeStack}`;

    const captured = createCapturedError(err, {
      context: 'Routenberechnung (Auto)',
      summaryOverride: `Routenberechnung (Auto): ${hugeHtml}`,
    });

    const prefill = buildFeedbackPrefill(captured);
    expect(prefill.title.length).toBeLessThanOrEqual(200);
    expect(prefill.description.length).toBeLessThanOrEqual(3800);
    expect(prefill.description).not.toMatch(/<(?:html|body|h1|p)\b/i);
    expect(prefill.description).toContain('<details>');
    expect(prefill.description).toContain('</details>');
    expect(prefill.description.endsWith('</details>')).toBe(true);
  });

  it('enforces maxLength strictly in formatDiagnosticMarkdown including redundant-message and tight-budget cases', () => {
    const repeatedMsg = 'Langer wiederholter Fehlertext '.repeat(6);
    const err = new Error(repeatedMsg);
    err.stack = `Error: ${repeatedMsg}\n    at a (app.ts:1:1)\n    at b (app.ts:2:2)`;

    const captured = createCapturedError(err, {
      context: 'Sync',
      summaryOverride: `Sync: ${repeatedMsg}`,
      componentInfo: 'TripView -> LegRouteSection',
    });
    captured.route = '/trips/123/very/long/route/path';

    for (const limit of [200, 380, 450, 600]) {
      const md = formatDiagnosticMarkdown(captured, { maxLength: limit });
      expect(md.length).toBeLessThanOrEqual(limit);
    }
  });

  it('preserves Response Details when stack has more than 25 frames', () => {
    const longStack = Array.from(
      { length: 40 },
      (_, idx) => `    at frame${idx} (src/module/file-${idx}.ts:10:2)`
    ).join('\n');

    const err = new ApiError(502, 'Bad Gateway', {
      method: 'POST',
      path: '/trips/1/routes/directions',
      data: { details: 'Upstream proxy timeout at node-3' },
    });
    err.stack = `ApiError: Bad Gateway\n${longStack}`;

    const captured = createCapturedError(err, 'Routenberechnung');

    expect(captured.stack).toContain('Response Details:\nUpstream proxy timeout at node-3');
    const md = formatDiagnosticMarkdown(captured);
    expect(md).toContain('Response Details:\nUpstream proxy timeout at node-3');
  });

  it('handles single-pass entity decoding, unclosed style blocks, partial stack prefixes, and backtick/tilde fences', () => {
    const htmlWithEncodedAndNewline =
      '<html><body><p>&amp;lt;div&amp;gt;safe&amp;lt;/div&amp;gt;</p><style>.css{color:red}' +
      '\nSecond line outside html';
    const closedDocWithEncoded =
      '<html><body><p>&amp;lt;div&amp;gt;inside&amp;lt;/div&amp;gt;</p></body></html>\nSecond line preserved';

    const docErr = new Error(closedDocWithEncoded);
    docErr.stack = `Error: Foo\n    at fn (file.ts:1:1)`;

    const docCaptured = createCapturedError(docErr);
    expect(docCaptured.rawMessage).toContain(
      '&lt;div&gt;inside&lt;/div&gt;\nSecond line preserved'
    );
    expect(docCaptured.rawMessage).not.toContain('<div>');

    const unclosedErr = new Error(htmlWithEncodedAndNewline);
    const unclosedCaptured = createCapturedError(unclosedErr);
    expect(unclosedCaptured.rawMessage).not.toContain('.css');
    expect(unclosedCaptured.rawMessage).toContain('&lt;div&gt;safe&lt;/div&gt;');

    const partialPrefixErr = new Error('Foo');
    partialPrefixErr.stack = 'Error: Foobar\n    at fn (file.ts:1:1)';
    const partialCaptured = createCapturedError(partialPrefixErr);
    expect(partialCaptured.stack).toContain('Error: Foobar');

    const fencePayloadErr = new Error('Contains ``` and ~~~ fences\nsecond line');
    const fenceCaptured = createCapturedError(fencePayloadErr);
    const md = formatDiagnosticMarkdown(fenceCaptured);
    expect(md).toContain('````text\nContains ``` and ~~~ fences\nsecond line\n````');
  });
});
