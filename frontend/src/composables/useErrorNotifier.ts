import { ref, readonly } from 'vue';
import { clearLastApiError, getLastApiError } from '../utils/apiErrorTracker';
import type { OutboxEntry } from '../api/offline';
import { useToast } from './useToast';
import { useBuildInfoStore } from '../stores/buildInfo';

export interface CapturedError {
  id: number;
  summary: string;
  kind: 'api' | 'runtime' | 'sync';
  errorName: string;
  rawMessage: string;
  status?: number;
  method?: string;
  path?: string;
  route?: string;
  componentInfo?: string;
  stack?: string;
  timestamp: string;
  appVersion?: string;
  online: boolean;
}

export interface NotifyErrorOptions {
  context?: string;
  silent?: boolean;
  kind?: 'api' | 'runtime' | 'sync';
  status?: number;
  method?: string;
  path?: string;
  componentInfo?: string;
  summaryOverride?: string;
}

const MAX_RECENT_ERRORS = 10;
const DEDUPE_WINDOW_MS = 2000;
const RECENT_ERROR_MATCH_WINDOW_MS = 60_000;
const MIN_MATCH_SUBSTRING_LENGTH = 4;
const MAX_FEEDBACK_TITLE_LENGTH = 200;
const MAX_SUMMARY_LENGTH = 260;
const MAX_RAW_MESSAGE_LENGTH = 1000;
const MAX_DATA_DETAILS_LENGTH = 600;
const MAX_STACK_LINES = 25;
const MAX_STACK_LENGTH = 1800;
const REDUNDANT_MESSAGE_THRESHOLD = 100;
const MAX_FEEDBACK_DESCRIPTION_PREFILL_LENGTH = 3800;
const MIN_STACK_BUDGET = 80;
const MIN_CODE_FENCE_LENGTH = 3;
const STACK_BLOCK_SEPARATOR = '\n\n';
const TOAST_ERROR_DURATION_MS = 8000;
const GIT_SHA_PREVIEW_LENGTH = 7;
const HTML_MARKUP_PATTERN =
  /<(?:!doctype\s+html|html|head|body|title|h[1-6]|div|p|style|script)\b/i;
const HTML_DOC_BLOCK_PATTERN = /(?:<!doctype\s+html[^>]*>\s*)?<html\b[\s\S]*?<\/html>/gi;
const HTML_ENTITY_MAP: Record<string, string> = {
  '&nbsp;': ' ',
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&copy;': '©',
};
const HTML_ENTITY_PATTERN = /&(?:nbsp|amp|lt|gt|quot|#39|apos|copy);/gi;

const recentErrors = ref<CapturedError[]>([]);
const activeError = ref<CapturedError | null>(null);
const isErrorModalOpen = ref(false);
const isFeedbackModalOpen = ref(false);

let nextErrorId = 1;
const dedupeMap = new Map<string, number>();

export function markErrorHandled(err: unknown): void {
  if (err && typeof err === 'object') {
    try {
      Object.defineProperty(err, '_reisotorNotified', {
        value: true,
        configurable: true,
        enumerable: false,
      });
    } catch {
      // Frozen object or similar - ignore
    }
  }
}

export function isErrorMarkedHandled(err: unknown): boolean {
  return Boolean(
    err &&
    typeof err === 'object' &&
    '_reisotorNotified' in err &&
    (err as { _reisotorNotified?: boolean })._reisotorNotified
  );
}

export function shouldIgnoreError(err: unknown): boolean {
  if (!err) {
    return true;
  }

  if (isErrorMarkedHandled(err)) {
    return true;
  }

  // Gewollte Request-/Upload-Abbrüche per AbortController
  if (
    (typeof DOMException !== 'undefined' &&
      err instanceof DOMException &&
      err.name === 'AbortError') ||
    (err instanceof Error && err.name === 'AbortError')
  ) {
    return true;
  }

  // ApiError mit Status 401 (Session abgelaufen -> reisotor:session-expired) oder Status 0 (Offline-Cache-Miss beim initialen Laden)
  if (typeof err === 'object' && err !== null && 'status' in err) {
    const status = (err as { status?: unknown }).status;

    if (status === 401 || status === 0) {
      return true;
    }
  }

  return false;
}

function getAppVersionString(): string | undefined {
  try {
    const buildInfoStore = useBuildInfoStore();
    const info = buildInfoStore.buildInfo;

    if (!info) {
      return undefined;
    }

    const parts: string[] = [];

    if (info.version) {
      parts.push(`v${info.version}`);
    }

    if (info.ref) {
      parts.push(`(${info.ref.slice(0, GIT_SHA_PREVIEW_LENGTH)})`);
    }

    return parts.length > 0 ? parts.join(' ') : undefined;
  } catch {
    return undefined;
  }
}

function buildSummary(
  kind: 'api' | 'runtime' | 'sync',
  rawMessage: string,
  context?: string,
  status?: number
): string {
  const cleanMsg = rawMessage.trim() || 'Unbekannter Fehler';

  if (context) {
    if (status) {
      return `${context}: ${cleanMsg} (HTTP ${status})`;
    }

    return `${context}: ${cleanMsg}`;
  }

  if (kind === 'sync') {
    return status
      ? `Offline-Änderung vom Server abgelehnt: ${cleanMsg} (HTTP ${status})`
      : `Offline-Änderung vom Server abgelehnt: ${cleanMsg}`;
  }

  if (kind === 'api') {
    return status
      ? `Anfrage fehlgeschlagen: ${cleanMsg} (HTTP ${status})`
      : `Anfrage fehlgeschlagen: ${cleanMsg}`;
  }

  return `Unerwarteter Anwendungsfehler: ${cleanMsg}`;
}

function decodeHtmlEntities(text: string): string {
  return text.replace(
    HTML_ENTITY_PATTERN,
    (entity) => HTML_ENTITY_MAP[entity.toLowerCase()] ?? entity
  );
}

function htmlToPlainText(html: string): string {
  const stripped = html
    .replace(/<script\b[^>]*>[\s\S]*?(?:<\/script\s*>|$)/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?(?:<\/style\s*>|$)/gi, ' ')
    .replace(/<!--[\s\S]*?(?:--!?>|$)/g, ' ')
    .replace(/<\/?[a-z!][^>]*(?:>|$)/gi, ' ');
  return decodeHtmlEntities(stripped).replace(/\s+/g, ' ').trim();
}

function stripHtmlIfMarkup(text: string): string {
  if (!HTML_MARKUP_PATTERN.test(text)) {
    return text;
  }

  let hadHtmlDoc = false;
  const remainingOutsideDocs = text.replace(HTML_DOC_BLOCK_PATTERN, () => {
    hadHtmlDoc = true;
    return ' ';
  });

  if (hadHtmlDoc && !HTML_MARKUP_PATTERN.test(remainingOutsideDocs)) {
    return text.replace(HTML_DOC_BLOCK_PATTERN, (block) => htmlToPlainText(block));
  }

  return htmlToPlainText(text);
}

function truncateText(text: string, maxLength: number): string {
  if (maxLength <= 0) {
    return '';
  }

  if (text.length <= maxLength) {
    return text;
  }

  return `${text.slice(0, maxLength - 1).trimEnd()}…`;
}

function normalizeSingleLine(text: string, maxLength: number): string {
  return truncateText(stripHtmlIfMarkup(text).replace(/\s+/g, ' ').trim(), maxLength);
}

function stripLeadingErrorFromStack(stack: string, errorName: string, rawMessage: string): string {
  const trimmedMessage = rawMessage.trim();
  const names = errorName === 'Error' ? [errorName] : [errorName, 'Error'];
  const messages =
    trimmedMessage && trimmedMessage !== rawMessage ? [rawMessage, trimmedMessage] : [rawMessage];

  for (const name of names) {
    for (const message of messages) {
      if (!message) {
        continue;
      }

      const prefix = `${name}: ${message}`;

      if (!stack.startsWith(prefix)) {
        continue;
      }

      const rest = stack.slice(prefix.length);

      if (rest === '' || rest.startsWith('\n') || rest.startsWith('\r')) {
        return rest.replace(/^\s+/, '');
      }
    }
  }

  return stack;
}

function boundStackText(text: string): string | undefined {
  const trimmed = text.trim();

  if (!trimmed) {
    return undefined;
  }

  const lines = trimmed.split('\n');
  const limitedLines =
    lines.length > MAX_STACK_LINES
      ? [...lines.slice(0, MAX_STACK_LINES), '… (weitere Frames gekürzt)'].join('\n')
      : trimmed;
  const bounded = truncateText(limitedLines, MAX_STACK_LENGTH).trim();

  return bounded || undefined;
}

function normalizeStack(
  stack: string | undefined,
  errorName: string,
  originalRawMessage: string
): string | undefined {
  if (!stack) {
    return undefined;
  }

  const withoutHeader = stripLeadingErrorFromStack(stack, errorName, originalRawMessage);
  const sanitized = stripHtmlIfMarkup(withoutHeader);

  return boundStackText(sanitized);
}

function getCodeFence(content: string): string {
  let maxBacktickRun = 0;

  for (const match of content.matchAll(/`+/g)) {
    if (match[0].length > maxBacktickRun) {
      maxBacktickRun = match[0].length;
    }
  }

  return '`'.repeat(Math.max(MIN_CODE_FENCE_LENGTH, maxBacktickRun + 1));
}

function formatCodeFence(content: string, lang = 'text'): string {
  const fence = getCodeFence(content);
  return `${fence}${lang}\n${content}\n${fence}`;
}

export function formatDiagnosticMarkdown(
  err: CapturedError,
  options?: { maxLength?: number }
): string {
  let typeLabel = `Laufzeitfehler (${err.errorName})`;

  if (err.kind === 'api') {
    typeLabel = `API-Fehler${err.status ? ` (HTTP ${err.status})` : ''}`;
  } else if (err.kind === 'sync') {
    typeLabel = `Offline-Sync-Konflikt${err.status ? ` (HTTP ${err.status})` : ''}`;
  }

  const cleanSummary = normalizeSingleLine(err.summary, MAX_SUMMARY_LENGTH);
  const initialCleanMessage = truncateText(
    stripHtmlIfMarkup(err.rawMessage).trim() || 'Unbekannter Fehler',
    MAX_RAW_MESSAGE_LENGTH
  );
  const cleanStack = normalizeStack(err.stack, err.errorName, err.rawMessage);

  function buildMetadataMarkdown(messageText: string): string {
    const normalizedCompare = messageText.replace(/\s+/g, ' ').trim();
    const isRedundantLongMessage =
      normalizedCompare.length > REDUNDANT_MESSAGE_THRESHOLD &&
      cleanSummary.includes(normalizedCompare);

    const lines: string[] = [
      `### Fehlerdiagnose`,
      `- **Zusammenfassung:** ${cleanSummary}`,
      `- **Typ:** ${typeLabel}`,
    ];

    if (isRedundantLongMessage) {
      lines.push(`- **Fehlermeldung:** \`${err.errorName}\` (siehe Zusammenfassung)`);
    } else if (messageText.includes('\n') || messageText.includes('`')) {
      lines.push(`- **Fehlermeldung:** \`${err.errorName}\``, formatCodeFence(messageText, 'text'));
    } else {
      lines.push(`- **Fehlermeldung:** \`${err.errorName}: ${messageText}\``);
    }

    if (err.method || err.path) {
      lines.push(`- **Endpunkt:** \`${[err.method, err.path].filter(Boolean).join(' ')}\``);
    }

    if (err.route) {
      lines.push(`- **Route:** \`${err.route}\``);
    }

    if (err.componentInfo) {
      lines.push(`- **Komponente / Hook:** \`${err.componentInfo}\``);
    }

    lines.push(`- **Zeitpunkt:** ${err.timestamp}`);

    if (err.appVersion) {
      lines.push(`- **Version:** ${err.appVersion}`);
    }

    lines.push(`- **Online-Status:** ${err.online ? 'Online' : 'Offline'}`);

    return lines.join('\n');
  }

  let metadataMarkdown = buildMetadataMarkdown(initialCleanMessage);
  const maxLength = options?.maxLength;

  if (maxLength !== undefined && metadataMarkdown.length > maxLength) {
    const overflow = metadataMarkdown.length - maxLength;
    const shortenedMessage = truncateText(
      initialCleanMessage,
      Math.max(0, initialCleanMessage.length - overflow)
    );
    const candidate = buildMetadataMarkdown(shortenedMessage || '…');

    if (candidate.length < metadataMarkdown.length) {
      metadataMarkdown = candidate;
    }

    if (metadataMarkdown.length > maxLength) {
      const minimalCandidate = buildMetadataMarkdown('…');

      if (minimalCandidate.length < metadataMarkdown.length) {
        metadataMarkdown = minimalCandidate;
      }
    }

    if (metadataMarkdown.length > maxLength) {
      metadataMarkdown = truncateText(metadataMarkdown, maxLength);
    }
  }

  if (!cleanStack) {
    return metadataMarkdown;
  }

  const stackBlock = formatCodeFence(cleanStack, 'text');
  const fullMarkdown = `${metadataMarkdown}${STACK_BLOCK_SEPARATOR}${stackBlock}`;

  if (maxLength === undefined || fullMarkdown.length <= maxLength) {
    return fullMarkdown;
  }

  const stackFence = getCodeFence(cleanStack);
  const stackWrapperOverhead =
    STACK_BLOCK_SEPARATOR.length + `${stackFence}text\n\n${stackFence}`.length;
  const availableStackBudget = maxLength - metadataMarkdown.length - stackWrapperOverhead;

  if (availableStackBudget < MIN_STACK_BUDGET) {
    return metadataMarkdown;
  }

  const boundedStack = truncateText(cleanStack, availableStackBudget);
  return `${metadataMarkdown}${STACK_BLOCK_SEPARATOR}${formatCodeFence(boundedStack, 'text')}`;
}

export function buildFeedbackPrefill(err: CapturedError): { title: string; description: string } {
  const prefix = [
    '**Was hast du gerade gemacht, als der Fehler auftrat?**',
    '',
    '',
    '<details>',
    '<summary>Technische Fehlerdiagnose</summary>',
    '',
    '',
  ].join('\n');
  const suffix = '\n</details>';
  const maxDiagLength = MAX_FEEDBACK_DESCRIPTION_PREFILL_LENGTH - prefix.length - suffix.length;
  const diag = formatDiagnosticMarkdown(err, { maxLength: maxDiagLength });

  return {
    title: normalizeSingleLine(err.summary, MAX_FEEDBACK_TITLE_LENGTH),
    description: `${prefix}${diag}${suffix}`,
  };
}

function extractApiDataDetails(err: unknown): string | undefined {
  if (typeof err !== 'object' || err === null || !('data' in err)) {
    return undefined;
  }

  const data = (err as { data?: unknown }).data;

  if (data == null) {
    return undefined;
  }

  if (typeof data === 'string') {
    return data.trim() || undefined;
  }

  if (typeof data === 'object' && 'details' in data) {
    const detailsVal = (data as { details?: unknown }).details;

    if (typeof detailsVal === 'string' && detailsVal.trim()) {
      return detailsVal.trim();
    }
  }

  try {
    return JSON.stringify(data, null, 2);
  } catch {
    return undefined;
  }
}

function extractErrorName(err: unknown, isApi: boolean): string {
  if (err instanceof Error) {
    return err.name || (isApi ? 'ApiError' : 'Error');
  }

  if (isApi) {
    return 'ApiError';
  }

  if (typeof err === 'object' && err !== null && 'name' in err) {
    return String((err as { name: unknown }).name);
  }

  return 'Error';
}

function extractRawMessage(err: unknown): string {
  if (err instanceof Error) {
    return err.message;
  }

  if (typeof err === 'string') {
    return err;
  }

  if (typeof err === 'object' && err !== null && 'message' in err) {
    return String((err as { message: unknown }).message);
  }

  return JSON.stringify(err) || 'Unbekannter Fehler';
}

function isApiErrorLike(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'status' in err &&
    typeof (err as { status: unknown }).status === 'number'
  );
}

function resolveErrorDetails(
  err: unknown,
  opts: NotifyErrorOptions
): {
  status?: number;
  method?: string;
  path?: string;
  kind: 'api' | 'runtime' | 'sync';
  errorName: string;
  rawMessage: string;
  stack?: string;
} {
  const isApi = isApiErrorLike(err);
  const errObj = typeof err === 'object' && err !== null ? (err as Record<string, unknown>) : null;
  const status = opts.status ?? (isApi ? (errObj?.status as number) : undefined);
  const method =
    opts.method ?? (isApi && typeof errObj?.method === 'string' ? errObj.method : undefined);
  const path = opts.path ?? (isApi && typeof errObj?.path === 'string' ? errObj.path : undefined);
  const kind: 'api' | 'runtime' | 'sync' =
    opts.kind ?? (isApi || status !== undefined ? 'api' : 'runtime');

  const errorName = extractErrorName(err, isApi);
  const originalRawMessage = extractRawMessage(err);
  const rawMessage = truncateText(
    stripHtmlIfMarkup(originalRawMessage).trim() || 'Unbekannter Fehler',
    MAX_RAW_MESSAGE_LENGTH
  );

  let stack = normalizeStack(
    err instanceof Error ? err.stack : undefined,
    errorName,
    originalRawMessage
  );
  const rawDataDetails = extractApiDataDetails(err);
  const dataDetails = rawDataDetails
    ? truncateText(stripHtmlIfMarkup(rawDataDetails), MAX_DATA_DETAILS_LENGTH)
    : undefined;

  if (
    dataDetails &&
    !rawMessage.includes(dataDetails) &&
    (!stack || !stack.includes(dataDetails))
  ) {
    const detailsBlock = `Response Details:\n${dataDetails}`;
    const combined = stack ? `${detailsBlock}\n\n${stack}` : detailsBlock;
    stack = boundStackText(combined);
  }

  return {
    status,
    method,
    path,
    kind,
    errorName,
    rawMessage,
    stack,
  };
}

export function isCapturedError(val: unknown): val is CapturedError {
  if (typeof val !== 'object' || val === null) {
    return false;
  }

  const candidate = val as Partial<CapturedError>;

  return (
    typeof candidate.id === 'number' &&
    typeof candidate.summary === 'string' &&
    typeof candidate.rawMessage === 'string' &&
    typeof candidate.timestamp === 'string'
  );
}

function normalizeOptions(contextOrOptions?: string | NotifyErrorOptions): NotifyErrorOptions {
  return typeof contextOrOptions === 'string'
    ? { context: contextOrOptions }
    : (contextOrOptions ?? {});
}

function buildSummaryWithStatus(message: string, context?: string, status?: number): string {
  const base = context ? `${context}: ${message}` : message;

  if (status && !base.includes(String(status))) {
    return `${base} (HTTP ${status})`;
  }

  return base;
}

function findMatchingRecentError(message: string, opts: NotifyErrorOptions): CapturedError | null {
  const now = Date.now();

  for (const entry of recentErrors.value) {
    const ageMs = now - Date.parse(entry.timestamp);

    if (Number.isNaN(ageMs) || ageMs > RECENT_ERROR_MATCH_WINDOW_MS) {
      continue;
    }

    if (opts.context && entry.summary.startsWith(opts.context)) {
      return entry;
    }

    if (
      entry.summary === message ||
      entry.rawMessage === message ||
      (entry.rawMessage.length >= MIN_MATCH_SUBSTRING_LENGTH && message.includes(entry.rawMessage))
    ) {
      return entry;
    }
  }

  return null;
}

function resolveFromStringMessage(message: string, opts: NotifyErrorOptions): CapturedError | null {
  const trimmed = message.trim();

  if (!trimmed) {
    return activeError.value ?? recentErrors.value[0] ?? null;
  }

  const matchedRecent = findMatchingRecentError(trimmed, opts);

  if (matchedRecent) {
    return matchedRecent;
  }

  const lastApi = typeof getLastApiError === 'function' ? getLastApiError() : null;
  const isFreshApiError =
    lastApi !== null && Date.now() - lastApi.timestamp <= RECENT_ERROR_MATCH_WINDOW_MS;

  if (isFreshApiError && opts.kind !== 'runtime') {
    const apiErr = lastApi.error;

    return createCapturedError(apiErr, {
      ...opts,
      summaryOverride:
        opts.summaryOverride ?? buildSummaryWithStatus(trimmed, opts.context, apiErr.status),
    });
  }

  return createCapturedError(new Error(trimmed), {
    ...opts,
    summaryOverride:
      opts.summaryOverride ?? buildSummaryWithStatus(trimmed, opts.context, opts.status),
  });
}

export function resolveOrCreateCapturedError(
  errorOrMessage?: CapturedError | unknown,
  contextOrOptions?: string | NotifyErrorOptions
): CapturedError | null {
  if (errorOrMessage === undefined || errorOrMessage === null) {
    return activeError.value ?? recentErrors.value[0] ?? null;
  }

  if (isCapturedError(errorOrMessage)) {
    return errorOrMessage;
  }

  const opts = normalizeOptions(contextOrOptions);

  if (typeof errorOrMessage === 'string') {
    return resolveFromStringMessage(errorOrMessage, opts);
  }

  return createCapturedError(errorOrMessage, opts);
}

export function createCapturedError(
  err: unknown,
  contextOrOptions?: string | NotifyErrorOptions
): CapturedError {
  const opts = normalizeOptions(contextOrOptions);
  const { status, method, path, kind, errorName, rawMessage, stack } = resolveErrorDetails(
    err,
    opts
  );
  const rawSummary =
    opts.summaryOverride?.trim() || buildSummary(kind, rawMessage, opts.context, status);
  const summary = normalizeSingleLine(rawSummary, MAX_SUMMARY_LENGTH);
  const route =
    typeof window !== 'undefined' ? window.location.pathname + window.location.search : undefined;
  const online = typeof navigator !== 'undefined' ? navigator.onLine : true;

  return {
    id: nextErrorId++,
    summary,
    kind,
    errorName,
    rawMessage,
    status,
    method,
    path,
    route,
    componentInfo: opts.componentInfo,
    stack,
    timestamp: new Date().toISOString(),
    appVersion: getAppVersionString(),
    online,
  };
}

export function useErrorNotifier() {
  const { showToast } = useToast();

  function openErrorModal(
    errorOrMessage?: CapturedError | unknown,
    contextOrOptions?: string | NotifyErrorOptions
  ) {
    const resolved = resolveOrCreateCapturedError(errorOrMessage, contextOrOptions);

    if (!resolved) {
      return;
    }

    activeError.value = resolved;
    isFeedbackModalOpen.value = false;
    isErrorModalOpen.value = true;
  }

  function closeErrorModal() {
    isErrorModalOpen.value = false;
  }

  function openErrorFeedback(
    errorOrMessage?: CapturedError | unknown,
    contextOrOptions?: string | NotifyErrorOptions
  ) {
    const resolved = resolveOrCreateCapturedError(errorOrMessage, contextOrOptions);

    if (!resolved) {
      return;
    }

    activeError.value = resolved;
    isErrorModalOpen.value = false;
    isFeedbackModalOpen.value = true;
  }

  function closeFeedbackModal() {
    isFeedbackModalOpen.value = false;
  }

  function notifyError(
    err: unknown,
    contextOrOptions?: string | NotifyErrorOptions
  ): CapturedError | null {
    if (shouldIgnoreError(err)) {
      return null;
    }

    markErrorHandled(err);

    const opts = normalizeOptions(contextOrOptions);
    const captured = createCapturedError(err, opts);

    // Deduplizierung (Flood-Schutz innerhalb von 2000ms)
    const dedupeKey = `${captured.errorName}|${captured.rawMessage}|${captured.path ?? ''}`;
    const now = Date.now();
    const lastSeen = dedupeMap.get(dedupeKey);

    if (lastSeen !== undefined && now - lastSeen < DEDUPE_WINDOW_MS) {
      return null;
    }

    dedupeMap.set(dedupeKey, now);

    recentErrors.value = [captured, ...recentErrors.value].slice(0, MAX_RECENT_ERRORS);

    if (!opts.silent) {
      showToast({
        message: captured.summary,
        type: 'error',
        duration: TOAST_ERROR_DURATION_MS,
        action: {
          label: 'Details anzeigen',
          onClick: () => openErrorModal(captured),
        },
      });
    }

    return captured;
  }

  function notifyOutboxRejected(entry: OutboxEntry, error: unknown): CapturedError | null {
    return notifyError(error, {
      kind: 'sync',
      method: entry.method,
      path: entry.path,
    });
  }

  function notifyOutboxFailed(entry: OutboxEntry, error: unknown): CapturedError | null {
    return notifyError(error, {
      kind: 'sync',
      method: entry.method,
      path: entry.path,
      context: 'Synchronisierung fehlgeschlagen',
    });
  }

  function clearErrors() {
    recentErrors.value = [];
    activeError.value = null;
    isErrorModalOpen.value = false;
    isFeedbackModalOpen.value = false;
    dedupeMap.clear();

    if (typeof clearLastApiError === 'function') {
      clearLastApiError();
    }
  }

  return {
    recentErrors: readonly(recentErrors),
    activeError: readonly(activeError),
    isErrorModalOpen,
    isFeedbackModalOpen,
    notifyError,
    notifyOutboxRejected,
    notifyOutboxFailed,
    openErrorModal,
    closeErrorModal,
    openErrorFeedback,
    closeFeedbackModal,
    resolveOrCreateCapturedError,
    clearErrors,
    formatDiagnosticMarkdown,
  };
}
