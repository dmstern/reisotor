#!/usr/bin/env node

/**
 * Zero-token CI watcher and deterministic log distiller for PR reviews.
 *
 * Commands:
 *   status <pr> [--sha <sha>] [--json]
 *   wait   <pr> [--sha <sha>] [--timeout <sec>] [--appear-timeout <sec>] [--max-lines <n>] [--fail-fast] [--json]
 *   logs   <pr> [--sha <sha>] [--run <runId>] [--job <jobId>] [--max-lines <n>]
 */

import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const EXIT_PASSED = 0;
const EXIT_FAILED = 1;
const EXIT_ERROR = 2;
const EXIT_TIMEOUT = 3;
const EXIT_PENDING = 4;

const DEFAULT_TIMEOUT_SECONDS = 1200;
const DEFAULT_APPEAR_TIMEOUT_SECONDS = 90;
const DEFAULT_MAX_LOG_LINES = 120;
const DEEP_LOG_HINT_LINES = 250;
const MAX_LOG_JOBS = 6;
const MAX_CONSECUTIVE_ERRORS = 4;
const MIN_SHA_LENGTH = 7;
const SHORT_SHA_LENGTH = 7;
const GH_RUN_LIST_LIMIT = 20;
const TAB_SPLIT_PARTS = 3;
const LOG_RETRY_DELAY_MS = 3000;
const SEARCH_BACK_WINDOW = 220;
const HEADER_PRESERVE_LINES = 8;
const MIN_HEADER_LINES_FOR_TAIL = 20;
const MAX_PREVIEW_JOB_NAMES = 6;

const FAST_POLL_END_MS = 120_000;
const MEDIUM_POLL_END_MS = 300_000;
const FAST_POLL_DELAY_MS = 15_000;
const MEDIUM_POLL_DELAY_MS = 25_000;
const SLOW_POLL_DELAY_MS = 40_000;

const CHECK_RUN_URL_REGEX = /\/actions\/runs\/(\d+)\/job\/(\d+)/;
const ISO_TIMESTAMP_PREFIX_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z\s?/;
const ANSI_ESCAPE_REGEX = new RegExp('\\x1b\\[[0-9;?]*[A-Za-z]', 'g');
const E2E_SHARD_NAME_REGEX = /^E2E Tests \(Shard /i;
const E2E_AGGREGATOR_NAME = 'E2E Required';

const SUCCEEDED_CONCLUSIONS = new Set(['SUCCESS']);
const SKIPPED_CONCLUSIONS = new Set(['SKIPPED', 'NEUTRAL', 'STALE']);
const FAILED_CONCLUSIONS = new Set([
  'FAILURE',
  'TIMED_OUT',
  'STARTUP_FAILURE',
  'ACTION_REQUIRED',
  'ERROR',
]);

const STEP_START_PATTERN = /^##\[command\]/;
const TRAILING_CONTEXT_LINES = 40;

const POST_CLEANUP_PATTERNS = [
  /^Post job cleanup\./,
  /^Uploading artifact:/,
  /^Stop and remove container:/,
  /^Cleaning up orphan processes/,
];

const ERROR_ANCHOR_PATTERNS = [/^##\[error\]Process completed with exit code/, /^##\[error\]/];

const TOOL_FAILURE_ANCHOR_PATTERNS = [
  /^\s*\d+\s+failed\b/,
  /^\s*FAIL\s+/,
  /error TS\d+:/,
  /✖\s+\d+\s+problem/,
  /Code style issues found/,
  /^\s*Error:\s+/,
];

const BLOCK_START_PATTERNS = [/^\s*1\)\s+\[/, /⎯+\s*Failed Tests/, /^\s*FAIL\s+/, /^\s*×\s+/];

const LOW_SIGNAL_PATTERNS = [
  /^##\[group\]/,
  /^##\[endgroup\]/,
  /^Current runner version:/,
  /^Download action repository\b/,
  /^Cache restored\b/,
  /^Prepare workflow directory$/,
  /^Prepare all required actions$/,
  /^Getting action download info$/,
  /^Complete job name:/,
];

/**
 * Execute the GitHub CLI (`gh`) and return trimmed stdout.
 */
function runGh(args) {
  return execFileSync('gh', args, {
    encoding: 'utf-8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 10 * 1024 * 1024,
  }).trim();
}

/**
 * Execute `gh` and parse its JSON stdout.
 */
function runGhJson(args) {
  const output = runGh(args);

  if (!output) {
    return null;
  }

  return JSON.parse(output);
}

/**
 * Parse GitHub Actions runId and jobId from a check-run detailsUrl.
 */
export function parseCheckRunUrl(detailsUrl) {
  if (!detailsUrl || typeof detailsUrl !== 'string') {
    return null;
  }

  const match = CHECK_RUN_URL_REGEX.exec(detailsUrl);

  if (!match) {
    return null;
  }

  return {
    runId: match[1],
    jobId: match[2],
  };
}

/**
 * Compute adaptive polling delay in milliseconds based on elapsed wait time.
 */
export function computePollDelayMs(elapsedMs) {
  if (elapsedMs < FAST_POLL_END_MS) {
    return FAST_POLL_DELAY_MS;
  }

  if (elapsedMs < MEDIUM_POLL_END_MS) {
    return MEDIUM_POLL_DELAY_MS;
  }

  return SLOW_POLL_DELAY_MS;
}

/**
 * Format elapsed milliseconds as a compact human-readable duration.
 */
function formatDuration(elapsedMs) {
  const totalSeconds = Math.max(0, Math.round(elapsedMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  if (minutes === 0) {
    return `${seconds}s`;
  }

  return `${minutes}m ${seconds}s`;
}

/**
 * Normalize a PR number argument (strip optional leading `#`).
 */
function normalizePrNumber(rawPr) {
  if (!rawPr || rawPr.startsWith('--')) {
    throw new Error('Missing PR number.');
  }

  const cleaned = rawPr.replace(/^#/, '');

  if (!/^\d+$/.test(cleaned)) {
    throw new Error(`Invalid PR number "${rawPr}".`);
  }

  return cleaned;
}

/**
 * Parse a positive integer CLI flag value.
 */
function parsePositiveInt(rawValue, optionName) {
  const parsed = Number.parseInt(rawValue, 10);

  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Invalid integer "${rawValue}" for ${optionName}.`);
  }

  return parsed;
}

/**
 * Check whether an observed SHA matches an expected SHA prefix.
 */
function shaMatches(observedSha, expectedSha) {
  if (!expectedSha) {
    return true;
  }

  if (!observedSha) {
    return false;
  }

  const normalizedExpected = expectedSha.toLowerCase();
  const normalizedObserved = observedSha.toLowerCase();

  if (normalizedExpected.length < MIN_SHA_LENGTH) {
    return normalizedObserved === normalizedExpected;
  }

  return (
    normalizedObserved.startsWith(normalizedExpected) ||
    normalizedExpected.startsWith(normalizedObserved)
  );
}

/**
 * Classify a single check-run or status-context entry into a normalized outcome.
 */
function classifyCheckEntry(entry) {
  if (entry.__typename === 'StatusContext') {
    const state = String(entry.state || '').toUpperCase();

    if (SUCCEEDED_CONCLUSIONS.has(state)) {
      return 'succeeded';
    }

    if (FAILED_CONCLUSIONS.has(state)) {
      return 'failed';
    }

    return 'pending';
  }

  const status = String(entry.status || '').toUpperCase();
  const conclusion = String(entry.conclusion || '').toUpperCase();

  if (status && status !== 'COMPLETED') {
    return 'pending';
  }

  if (SUCCEEDED_CONCLUSIONS.has(conclusion)) {
    return 'succeeded';
  }

  if (SKIPPED_CONCLUSIONS.has(conclusion)) {
    return 'skipped';
  }

  if (conclusion === 'CANCELLED') {
    return 'cancelled';
  }

  if (FAILED_CONCLUSIONS.has(conclusion)) {
    return 'failed';
  }

  return 'pending';
}

/**
 * Extract display name for a check-run or status-context entry.
 */
function getCheckEntryName(entry) {
  return entry.name || entry.context || 'Unknown Check';
}

/**
 * Return timestamp for sorting duplicate check entries (latest wins).
 */
function getCheckSortTime(entry) {
  const raw = entry.completedAt || entry.startedAt || entry.createdAt || '';
  const parsed = Date.parse(raw);

  return Number.isNaN(parsed) || parsed <= 0 ? 0 : parsed;
}

/**
 * Determine whether `candidate` is a newer run than `existing` for the same check.
 */
function isNewerCheckEntry(candidate, existing) {
  const candidateUrl = parseCheckRunUrl(candidate.detailsUrl || candidate.targetUrl);
  const existingUrl = parseCheckRunUrl(existing.detailsUrl || existing.targetUrl);

  if (candidateUrl?.jobId && existingUrl?.jobId) {
    return BigInt(candidateUrl.jobId) >= BigInt(existingUrl.jobId);
  }

  const candidateTime = getCheckSortTime(candidate);

  if (
    classifyCheckEntry(candidate) === 'pending' &&
    classifyCheckEntry(existing) !== 'pending' &&
    candidateTime === 0
  ) {
    return true;
  }

  return candidateTime >= getCheckSortTime(existing);
}

/**
 * Deduplicate check-runs by workflow + name, keeping the latest entry per check.
 */
function deduplicateChecks(statusCheckRollup) {
  const byName = new Map();

  for (const entry of statusCheckRollup) {
    const name = getCheckEntryName(entry);
    const key = `${entry.workflowName || ''}::${name}`;
    const existing = byName.get(key);

    if (!existing || isNewerCheckEntry(entry, existing)) {
      byName.set(key, entry);
    }
  }

  return [...byName.values()];
}

/**
 * Deduplicate workflow runs by workflow name, keeping the highest databaseId.
 */
function deduplicateWorkflowRuns(workflowRuns) {
  const byWorkflow = new Map();

  for (const run of workflowRuns) {
    const key = run.workflowName || run.name || String(run.databaseId);
    const existing = byWorkflow.get(key);

    if (!existing || (run.databaseId ?? 0) > (existing.databaseId ?? 0)) {
      byWorkflow.set(key, run);
    }
  }

  return [...byWorkflow.values()];
}

/**
 * Tally deduplicated check-runs into counts and failed/pending lists.
 */
function tallyChecks(dedupedChecks) {
  const tally = {
    succeeded: 0,
    skipped: 0,
    failed: 0,
    cancelled: 0,
    pending: 0,
    failedChecks: [],
    cancelledNames: [],
    pendingNames: [],
  };

  for (const check of dedupedChecks) {
    const name = getCheckEntryName(check);
    const outcome = classifyCheckEntry(check);

    if (outcome === 'succeeded') {
      tally.succeeded++;
    } else if (outcome === 'skipped') {
      tally.skipped++;
    } else if (outcome === 'failed') {
      tally.failed++;
      tally.failedChecks.push({
        name,
        detailsUrl: check.detailsUrl || check.targetUrl || null,
        parsedUrl: parseCheckRunUrl(check.detailsUrl || check.targetUrl),
      });
    } else if (outcome === 'cancelled') {
      tally.cancelled++;
      tally.cancelledNames.push(name);
    } else {
      tally.pending++;
      tally.pendingNames.push(name);
    }
  }

  return tally;
}

/**
 * Derive overall CI state from check tally and workflow run states.
 */
function determineCiState({
  tally,
  activeWorkflowRuns,
  failedWorkflowRuns,
  cancelledWorkflowRuns,
  failFast,
}) {
  const hasActiveWork = tally.pending > 0 || activeWorkflowRuns.length > 0;
  const hasAnyFailure = tally.failed > 0 || failedWorkflowRuns.length > 0;
  const hasAnyCancellation = tally.cancelled > 0 || cancelledWorkflowRuns.length > 0;

  if (failFast && hasAnyFailure) {
    return 'FAILED';
  }

  if (hasActiveWork) {
    return 'PENDING';
  }

  if (hasAnyFailure || hasAnyCancellation) {
    return 'FAILED';
  }

  return 'PASSED';
}

/**
 * Evaluate PR checks + workflow runs into a deterministic CI snapshot.
 */
export function evaluateCiSnapshot({
  statusCheckRollup = [],
  workflowRuns = [],
  failFast = false,
}) {
  const dedupedChecks = deduplicateChecks(
    Array.isArray(statusCheckRollup) ? statusCheckRollup : []
  );
  const dedupedRuns = deduplicateWorkflowRuns(Array.isArray(workflowRuns) ? workflowRuns : []);

  if (dedupedChecks.length === 0 && dedupedRuns.length === 0) {
    return {
      state: 'NO_RUNS',
      succeeded: 0,
      skipped: 0,
      failed: 0,
      cancelled: 0,
      pending: 0,
      total: 0,
      failedChecks: [],
      cancelledNames: [],
      pendingNames: [],
      activeWorkflowRuns: [],
      failedWorkflowRuns: [],
      cancelledWorkflowRuns: [],
    };
  }

  const tally = tallyChecks(dedupedChecks);
  const activeWorkflowRuns = dedupedRuns.filter(
    (run) => String(run.status || '').toLowerCase() !== 'completed'
  );
  const failedWorkflowRuns = dedupedRuns.filter((run) => {
    const status = String(run.status || '').toLowerCase();
    const conclusion = String(run.conclusion || '').toUpperCase();

    return status === 'completed' && FAILED_CONCLUSIONS.has(conclusion);
  });
  const cancelledWorkflowRuns = dedupedRuns.filter((run) => {
    const status = String(run.status || '').toLowerCase();
    const conclusion = String(run.conclusion || '').toUpperCase();

    return status === 'completed' && conclusion === 'CANCELLED';
  });

  const state = determineCiState({
    tally,
    activeWorkflowRuns,
    failedWorkflowRuns,
    cancelledWorkflowRuns,
    failFast,
  });

  return {
    state,
    succeeded: tally.succeeded,
    skipped: tally.skipped,
    failed: tally.failed,
    cancelled: tally.cancelled,
    pending: tally.pending,
    total: dedupedChecks.length,
    failedChecks: tally.failedChecks,
    cancelledNames: tally.cancelledNames,
    pendingNames: tally.pendingNames,
    activeWorkflowRuns,
    failedWorkflowRuns,
    cancelledWorkflowRuns,
  };
}

/**
 * Filter out meta-aggregator `E2E Required` when real E2E shard failures exist.
 */
export function selectRelevantFailedJobs(failedChecks, maxJobs = MAX_LOG_JOBS) {
  if (!Array.isArray(failedChecks) || failedChecks.length === 0) {
    return [];
  }

  const hasShardFailure = failedChecks.some((job) => E2E_SHARD_NAME_REGEX.test(job.name));

  const filtered = hasShardFailure
    ? failedChecks.filter((job) => job.name !== E2E_AGGREGATOR_NAME)
    : failedChecks;

  return filtered.slice(0, maxJobs);
}

/**
 * Strip GitHub Actions log prefixes, timestamps, BOM, and ANSI sequences.
 */
function normalizeLogLine(rawLine) {
  let line = rawLine.replace(/^\uFEFF/, '');
  const parts = line.split('\t');

  if (parts.length >= TAB_SPLIT_PARTS) {
    line = parts.slice(TAB_SPLIT_PARTS - 1).join('\t');
  }

  line = line.replace(/^\uFEFF/, '');
  line = line.replace(ISO_TIMESTAMP_PREFIX_REGEX, '');
  line = line.replace(ANSI_ESCAPE_REGEX, '');

  return line.replace(/\r$/, '');
}

/**
 * Return true if any regex in `patterns` matches `line`.
 */
function matchesAny(line, patterns) {
  return patterns.some((pattern) => pattern.test(line));
}

/**
 * Find the last index matching any of the given regex patterns.
 */
function findLastMatchingIndex(lines, patterns) {
  for (let i = lines.length - 1; i >= 0; i--) {
    if (matchesAny(lines[i], patterns)) {
      return i;
    }
  }

  return -1;
}

/**
 * Trim trailing post-job cleanup / artifact upload lines after the last error.
 */
function trimPostJobCleanup(lines) {
  const lastErrorIdx = findLastMatchingIndex(lines, ERROR_ANCHOR_PATTERNS);
  const searchStart = lastErrorIdx >= 0 ? lastErrorIdx + 1 : 0;

  for (let i = searchStart; i < lines.length; i++) {
    if (matchesAny(lines[i], POST_CLEANUP_PATTERNS)) {
      return lines.slice(0, i);
    }
  }

  return lines;
}

/**
 * Find the index of the primary failure anchor line and whether it is a process-exit anchor.
 */
function findFailureAnchorIndex(lines) {
  const errorAnchor = findLastMatchingIndex(lines, ERROR_ANCHOR_PATTERNS);

  if (errorAnchor >= 0) {
    return { index: errorAnchor, isExitAnchor: true };
  }

  const toolAnchor = findLastMatchingIndex(lines, TOOL_FAILURE_ANCHOR_PATTERNS);

  if (toolAnchor >= 0) {
    return { index: toolAnchor, isExitAnchor: false };
  }

  return { index: Math.max(0, lines.length - 1), isExitAnchor: false };
}

/**
 * Scan backwards to the failing step command, then forward to the first failure block start.
 */
function findSliceStartIndex(lines, anchorIndex) {
  const windowStart = Math.max(0, anchorIndex - SEARCH_BACK_WINDOW);
  let stepStart = windowStart;

  for (let i = anchorIndex; i >= windowStart; i--) {
    if (STEP_START_PATTERN.test(lines[i])) {
      stepStart = i;
      break;
    }
  }

  for (let i = stepStart; i <= anchorIndex; i++) {
    if (matchesAny(lines[i], BLOCK_START_PATTERNS)) {
      return i;
    }
  }

  return stepStart;
}

/**
 * Remove low-signal GitHub runner lines and collapse consecutive blank lines.
 */
function filterNoiseLines(lines) {
  const result = [];
  let previousBlank = false;

  for (const line of lines) {
    if (matchesAny(line, LOW_SIGNAL_PATTERNS)) {
      continue;
    }

    const isBlank = line.trim() === '';

    if (isBlank && previousBlank) {
      continue;
    }

    result.push(line);
    previousBlank = isBlank;
  }

  while (result.length > 0 && result[0].trim() === '') {
    result.shift();
  }

  while (result.length > 0 && result[result.length - 1].trim() === '') {
    result.pop();
  }

  return result;
}

/**
 * Distill a raw GitHub job log into a compact, failure-focused digest.
 */
export function distillJobLog(rawLog, maxLines = DEFAULT_MAX_LOG_LINES) {
  if (!rawLog || typeof rawLog !== 'string') {
    return {
      lines: [],
      text: '(Leeres Log)',
      truncatedCount: 0,
    };
  }

  const normalized = rawLog.split('\n').map(normalizeLogLine);
  const withoutCleanup = trimPostJobCleanup(normalized);
  const { index: anchorIndex, isExitAnchor } = findFailureAnchorIndex(withoutCleanup);
  const sliceStart = findSliceStartIndex(withoutCleanup, anchorIndex);
  const sliceEnd = isExitAnchor
    ? anchorIndex + 1
    : Math.min(withoutCleanup.length, anchorIndex + 1 + TRAILING_CONTEXT_LINES);
  const focusedSlice = filterNoiseLines(withoutCleanup.slice(sliceStart, sliceEnd));

  if (focusedSlice.length <= maxLines) {
    return {
      lines: focusedSlice,
      text: focusedSlice.join('\n') || '(Keine relevanten Fehlerzeilen gefunden)',
      truncatedCount: 0,
    };
  }

  if (maxLines === 1) {
    const lastLine = focusedSlice[focusedSlice.length - 1];

    return {
      lines: [lastLine],
      text: lastLine,
      truncatedCount: focusedSlice.length - 1,
    };
  }

  let selectedLines;
  const keptRealLines = maxLines - 1;
  const omittedCount = focusedSlice.length - keptRealLines;

  if (maxLines > MIN_HEADER_LINES_FOR_TAIL) {
    const tailCount = keptRealLines - HEADER_PRESERVE_LINES;
    const head = focusedSlice.slice(0, HEADER_PRESERVE_LINES);
    const tail = focusedSlice.slice(focusedSlice.length - tailCount);

    selectedLines = [...head, `... (+${omittedCount} Zeilen gekürzt)`, ...tail];
  } else {
    selectedLines = [
      `... (+${omittedCount} Zeilen gekürzt)`,
      ...focusedSlice.slice(focusedSlice.length - keptRealLines),
    ];
  }

  return {
    lines: selectedLines,
    text: selectedLines.join('\n'),
    truncatedCount: omittedCount,
  };
}

/**
 * Fetch current PR check snapshot and matching workflow runs from GitHub.
 */
function fetchPrCiState({ prNumber, failFast }) {
  const prData = runGhJson([
    'pr',
    'view',
    prNumber,
    '--json',
    'number,headRefName,headRefOid,url,statusCheckRollup',
  ]);

  if (!prData) {
    throw new Error(`PR #${prNumber} not found.`);
  }

  const workflowRuns =
    runGhJson([
      'run',
      'list',
      '--commit',
      prData.headRefOid,
      '--limit',
      String(GH_RUN_LIST_LIMIT),
      '--json',
      'databaseId,name,workflowName,status,conclusion,createdAt,url',
    ]) ?? [];

  const evaluation = evaluateCiSnapshot({
    statusCheckRollup: prData.statusCheckRollup,
    workflowRuns,
    failFast,
  });

  return {
    prNumber: prData.number,
    headRefName: prData.headRefName,
    headRefOid: prData.headRefOid,
    shortSha: String(prData.headRefOid || '').slice(0, SHORT_SHA_LENGTH),
    url: prData.url,
    ...evaluation,
  };
}

/**
 * Fetch raw failed log for a specific runId + jobId, retrying once on API flush lag.
 */
async function fetchJobFailedLog(runId, jobId) {
  const args = ['run', 'view', String(runId), '--job', String(jobId), '--log-failed'];

  try {
    return runGh(args);
  } catch (firstError) {
    await delay(LOG_RETRY_DELAY_MS);

    try {
      return runGh(args);
    } catch {
      throw firstError;
    }
  }
}

/**
 * Resolve missing jobId via `gh run view <runId> --json jobs` when detailsUrl lacks it.
 */
function resolveFailedJobsFromRun(runId) {
  const runData = runGhJson(['run', 'view', String(runId), '--json', 'jobs']);
  const jobs = runData?.jobs ?? [];

  return jobs
    .filter((job) => FAILED_CONCLUSIONS.has(String(job.conclusion || '').toUpperCase()))
    .map((job) => ({
      name: job.name || `Job ${job.databaseId}`,
      parsedUrl: {
        runId: String(runId),
        jobId: String(job.databaseId),
      },
    }));
}

/**
 * Build distilled failure digests for failed jobs in a CI snapshot.
 */
async function collectFailureDigests({ prNumber, snapshot, maxLines }) {
  let candidates = snapshot.failedChecks.filter((job) => job.parsedUrl !== null);

  if (candidates.length === 0 && snapshot.failedWorkflowRuns.length > 0) {
    for (const run of snapshot.failedWorkflowRuns) {
      candidates.push(...resolveFailedJobsFromRun(run.databaseId));
    }
  }

  const selectedJobs = selectRelevantFailedJobs(candidates, MAX_LOG_JOBS);
  const digests = [];

  for (const job of selectedJobs) {
    const { runId, jobId } = job.parsedUrl;

    try {
      const rawLog = await fetchJobFailedLog(runId, jobId);
      const distilled = distillJobLog(rawLog, maxLines);

      digests.push({
        name: job.name,
        runId,
        jobId,
        ...distilled,
      });
    } catch (error) {
      digests.push({
        name: job.name,
        runId,
        jobId,
        lines: [],
        text: `(Log konnte nicht geladen werden: ${error.message})`,
        truncatedCount: 0,
      });
    }
  }

  return {
    digests,
    prNumber,
    omittedJobs: Math.max(0, candidates.length - selectedJobs.length),
  };
}

/**
 * Print compact status summary line(s) for a CI snapshot.
 */
function formatCompactSummary(snapshot, elapsedMs = null) {
  const durationSuffix = elapsedMs === null ? '' : ` | Dauer: ${formatDuration(elapsedMs)}`;

  if (snapshot.state === 'PASSED') {
    return `CI_PASSED | PR #${snapshot.prNumber} (${snapshot.shortSha}) | ${snapshot.succeeded} passed, ${snapshot.skipped} skipped${durationSuffix}`;
  }

  if (snapshot.state === 'PENDING') {
    const pendingPreview = snapshot.pendingNames.slice(0, MAX_PREVIEW_JOB_NAMES).join(', ');
    const morePending =
      snapshot.pendingNames.length > MAX_PREVIEW_JOB_NAMES
        ? `, +${snapshot.pendingNames.length - MAX_PREVIEW_JOB_NAMES} weitere`
        : '';

    return [
      `CI_PENDING | PR #${snapshot.prNumber} (${snapshot.shortSha}) | ${snapshot.succeeded} passed, ${snapshot.pending} pending, ${snapshot.failed} failed${durationSuffix}`,
      pendingPreview ? `Laufend: ${pendingPreview}${morePending}` : null,
    ]
      .filter(Boolean)
      .join('\n');
  }

  if (snapshot.state === 'NO_RUNS') {
    return `CI_NO_RUNS | PR #${snapshot.prNumber} (${snapshot.shortSha}) | Keine CI-Checks gefunden`;
  }

  const failedNames = snapshot.failedChecks.map((job) => job.name);
  const failedPreview = failedNames.slice(0, MAX_PREVIEW_JOB_NAMES).join(', ');
  const moreFailed =
    failedNames.length > MAX_PREVIEW_JOB_NAMES
      ? `, +${failedNames.length - MAX_PREVIEW_JOB_NAMES} weitere`
      : '';
  const cancelledNames = snapshot.cancelledNames ?? [];
  const cancelledPreview = cancelledNames.slice(0, MAX_PREVIEW_JOB_NAMES).join(', ');
  const moreCancelled =
    cancelledNames.length > MAX_PREVIEW_JOB_NAMES
      ? `, +${cancelledNames.length - MAX_PREVIEW_JOB_NAMES} weitere`
      : '';
  const cancelledSuffix = snapshot.cancelled > 0 ? `, ${snapshot.cancelled} cancelled` : '';

  return [
    `CI_FAILED | PR #${snapshot.prNumber} (${snapshot.shortSha}) | ${snapshot.failed} failed${cancelledSuffix}, ${snapshot.succeeded} passed${durationSuffix}`,
    failedPreview ? `Fehlgeschlagen: ${failedPreview}${moreFailed}` : null,
    cancelledPreview ? `Abgebrochen: ${cancelledPreview}${moreCancelled}` : null,
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Print distilled failure logs to stdout.
 */
function printDigests({ prNumber, digests, omittedJobs, maxLines }) {
  if (digests.length === 0) {
    console.log('Keine detaillierten Job-Logs verfügbar.');
    return;
  }

  for (const digest of digests) {
    console.log(`\n=== ${digest.name} (run=${digest.runId}, job=${digest.jobId}) ===`);
    console.log(digest.text);

    if (digest.truncatedCount > 0) {
      console.log(
        `Mehr Details: node .agent/skills/review-polish/scripts/ci-watch.mjs logs ${prNumber} --run ${digest.runId} --job ${digest.jobId} --max-lines ${Math.max(DEEP_LOG_HINT_LINES, maxLines)}`
      );
    }
  }

  if (omittedJobs > 0) {
    console.log(`\nHinweis: ${omittedJobs} weitere fehlgeschlagene Jobs wurden gekürzt.`);
  }
}

/**
 * Map a snapshot state to its CLI exit code.
 */
function exitCodeForState(state) {
  if (state === 'PASSED') {
    return EXIT_PASSED;
  }

  if (state === 'PENDING') {
    return EXIT_PENDING;
  }

  if (state === 'FAILED') {
    return EXIT_FAILED;
  }

  return EXIT_ERROR;
}

/**
 * Parse CLI arguments for `status`, `wait`, and `logs`.
 */
function parseCliArgs(args) {
  const command = args[0];

  if (!command || command === '--help' || command === '-h') {
    return { command: 'help' };
  }

  const prNumber = normalizePrNumber(args[1]);
  const options = {
    command,
    prNumber,
    sha: null,
    timeoutSeconds: DEFAULT_TIMEOUT_SECONDS,
    appearTimeoutSeconds: DEFAULT_APPEAR_TIMEOUT_SECONDS,
    maxLines: DEFAULT_MAX_LOG_LINES,
    failFast: false,
    json: false,
    runId: null,
    jobId: null,
  };

  const VALUE_OPTIONS = new Set([
    '--sha',
    '--timeout',
    '--appear-timeout',
    '--max-lines',
    '--run',
    '--job',
  ]);

  for (let i = 2; i < args.length; i++) {
    const token = args[i];

    if (token === '--fail-fast') {
      options.failFast = true;
      continue;
    }

    if (token === '--json') {
      options.json = true;
      continue;
    }

    if (!VALUE_OPTIONS.has(token)) {
      throw new Error(`Unknown option "${token}".`);
    }

    const nextValue = args[i + 1];

    if (nextValue === undefined) {
      throw new Error(`Missing value after option "${token}".`);
    }

    if (token === '--sha') {
      options.sha = nextValue;
      i++;
      continue;
    }

    if (token === '--timeout') {
      options.timeoutSeconds = parsePositiveInt(nextValue, '--timeout');
      i++;
      continue;
    }

    if (token === '--appear-timeout') {
      options.appearTimeoutSeconds = parsePositiveInt(nextValue, '--appear-timeout');
      i++;
      continue;
    }

    if (token === '--max-lines') {
      options.maxLines = parsePositiveInt(nextValue, '--max-lines');
      i++;
      continue;
    }

    if (token === '--run') {
      options.runId = nextValue;
      i++;
      continue;
    }

    if (token === '--job') {
      options.jobId = nextValue;
      i++;
      continue;
    }
  }

  return options;
}

/**
 * Handle `status` subcommand.
 */
function handleStatus(options) {
  const snapshot = fetchPrCiState({
    prNumber: options.prNumber,
    failFast: options.failFast,
  });

  if (options.sha && !shaMatches(snapshot.headRefOid, options.sha)) {
    console.error(
      `CI_SHA_CHANGED | PR #${snapshot.prNumber} head=${snapshot.shortSha} != expected=${options.sha.slice(0, SHORT_SHA_LENGTH)}`
    );
    return EXIT_ERROR;
  }

  if (options.json) {
    console.log(JSON.stringify(snapshot, null, 2));
  } else {
    console.log(formatCompactSummary(snapshot));
  }

  return exitCodeForState(snapshot.state);
}

/**
 * Handle `logs` subcommand.
 */
async function handleLogs(options) {
  if (options.jobId && !options.runId) {
    throw new Error('--job requires --run.');
  }

  if (options.runId && options.jobId) {
    const rawLog = await fetchJobFailedLog(options.runId, options.jobId);
    const distilled = distillJobLog(rawLog, options.maxLines);

    console.log(`=== Job (run=${options.runId}, job=${options.jobId}) ===`);
    console.log(distilled.text);
    return EXIT_PASSED;
  }

  if (options.runId) {
    const failedJobs = resolveFailedJobsFromRun(options.runId);

    if (failedJobs.length === 0) {
      console.log(`Keine fehlgeschlagenen Jobs in Run ${options.runId}.`);
      return EXIT_PASSED;
    }

    const report = await collectFailureDigests({
      prNumber: options.prNumber,
      snapshot: {
        failedChecks: failedJobs,
        failedWorkflowRuns: [],
      },
      maxLines: options.maxLines,
    });

    printDigests({
      prNumber: options.prNumber,
      digests: report.digests,
      omittedJobs: report.omittedJobs,
      maxLines: options.maxLines,
    });
    return EXIT_PASSED;
  }

  const snapshot = fetchPrCiState({
    prNumber: options.prNumber,
    failFast: true,
  });

  if (options.sha && !shaMatches(snapshot.headRefOid, options.sha)) {
    console.error(
      `CI_SHA_CHANGED | PR #${snapshot.prNumber} head=${snapshot.shortSha} != expected=${options.sha.slice(0, SHORT_SHA_LENGTH)}`
    );
    return EXIT_ERROR;
  }

  if (snapshot.failedChecks.length === 0 && snapshot.failedWorkflowRuns.length === 0) {
    console.log(`Keine fehlgeschlagenen Jobs für PR #${snapshot.prNumber} (${snapshot.shortSha}).`);
    return EXIT_PASSED;
  }

  const report = await collectFailureDigests({
    prNumber: snapshot.prNumber,
    snapshot,
    maxLines: options.maxLines,
  });

  printDigests({
    prNumber: snapshot.prNumber,
    digests: report.digests,
    omittedJobs: report.omittedJobs,
    maxLines: options.maxLines,
  });
  return EXIT_PASSED;
}

/**
 * Report a terminal CI snapshot (`PASSED` or `FAILED`) and return its exit code, or `null` if still pending.
 */
async function reportWaitCompletion(snapshot, options, elapsedMs) {
  if (snapshot.state === 'PASSED') {
    if (options.json) {
      console.log(JSON.stringify({ ...snapshot, elapsedMs }, null, 2));
    } else {
      console.log(formatCompactSummary(snapshot, elapsedMs));
    }

    return EXIT_PASSED;
  }

  if (snapshot.state === 'FAILED') {
    const report = await collectFailureDigests({
      prNumber: snapshot.prNumber,
      snapshot,
      maxLines: options.maxLines,
    });

    if (options.json) {
      console.log(JSON.stringify({ ...snapshot, elapsedMs, digests: report.digests }, null, 2));
    } else {
      console.log(formatCompactSummary(snapshot, elapsedMs));
      printDigests({
        prNumber: snapshot.prNumber,
        digests: report.digests,
        omittedJobs: report.omittedJobs,
        maxLines: options.maxLines,
      });
    }

    return EXIT_FAILED;
  }

  return null;
}

/**
 * Handle `wait` subcommand with adaptive polling and zero LLM overhead.
 */
async function handleWait(options) {
  const startMs = Date.now();
  const timeoutMs = options.timeoutSeconds * 1000;
  const appearTimeoutMs = options.appearTimeoutSeconds * 1000;
  let seenExpectedSha = !options.sha;
  let shaSeenAtMs = options.sha ? null : startMs;
  let consecutiveErrors = 0;

  while (true) {
    const elapsedMs = Date.now() - startMs;
    let snapshot;

    try {
      snapshot = fetchPrCiState({
        prNumber: options.prNumber,
        failFast: options.failFast,
      });
      consecutiveErrors = 0;
    } catch (error) {
      consecutiveErrors++;

      if (consecutiveErrors >= MAX_CONSECUTIVE_ERRORS || elapsedMs >= timeoutMs) {
        console.error(`CI_ERROR | GitHub-Abfrage fehlgeschlagen: ${error.message}`);
        return EXIT_ERROR;
      }

      await delay(computePollDelayMs(elapsedMs));
      continue;
    }

    const matchesSha = shaMatches(snapshot.headRefOid, options.sha);

    if (!matchesSha) {
      if (seenExpectedSha) {
        console.error(
          `CI_SHA_CHANGED | PR #${snapshot.prNumber} wurde auf ${snapshot.shortSha} aktualisiert.`
        );
        return EXIT_ERROR;
      }

      if (elapsedMs >= appearTimeoutMs) {
        console.error(
          `CI_SHA_CHANGED | Erwarteter Commit ${options.sha.slice(0, SHORT_SHA_LENGTH)} erschien nicht auf PR #${snapshot.prNumber} (aktuell: ${snapshot.shortSha}).`
        );
        return EXIT_ERROR;
      }

      await delay(computePollDelayMs(elapsedMs));
      continue;
    }

    seenExpectedSha = true;

    if (shaSeenAtMs === null) {
      shaSeenAtMs = Date.now();
    }

    if (snapshot.state === 'NO_RUNS') {
      if (Date.now() - shaSeenAtMs >= appearTimeoutMs) {
        console.error(formatCompactSummary(snapshot, elapsedMs));
        return EXIT_ERROR;
      }

      await delay(computePollDelayMs(elapsedMs));
      continue;
    }

    const terminalCode = await reportWaitCompletion(snapshot, options, elapsedMs);

    if (terminalCode !== null) {
      return terminalCode;
    }

    if (elapsedMs >= timeoutMs) {
      console.error(
        `CI_TIMEOUT | PR #${snapshot.prNumber} (${snapshot.shortSha}) nach ${formatDuration(elapsedMs)} noch laufend.`
      );
      console.error(formatCompactSummary(snapshot, elapsedMs));
      return EXIT_TIMEOUT;
    }

    await delay(computePollDelayMs(elapsedMs));
  }
}

/**
 * Print CLI usage help.
 */
function printHelp() {
  console.log(`Usage: node ci-watch.mjs <command> [args]

Commands:
  status <pr> [--sha <sha>] [--json]
      Compact CI status summary (exit: 0=passed, 1=failed, 2=error/no-runs, 4=pending).

  wait <pr> [--sha <sha>] [--timeout <sec>] [--appear-timeout <sec>]
            [--max-lines <n>] [--fail-fast] [--json]
      Poll CI in background until completion and print distilled failure logs if red.
      Exit codes: 0=passed, 1=failed, 2=error/sha-changed, 3=timeout.

  logs <pr> [--sha <sha>] [--run <runId>] [--job <jobId>] [--max-lines <n>]
      Fetch and distill failed CI job logs without runner/cleanup noise.`);
}

async function main() {
  const options = parseCliArgs(process.argv.slice(2));

  if (options.command === 'help') {
    printHelp();
    process.exit(EXIT_PASSED);
  }

  if (options.command === 'status') {
    process.exit(handleStatus(options));
  }

  if (options.command === 'logs') {
    const code = await handleLogs(options);
    process.exit(code);
  }

  if (options.command === 'wait') {
    const code = await handleWait(options);
    process.exit(code);
  }

  throw new Error(`Unknown command "${options.command}". Run with --help for usage.`);
}

/**
 * Check whether this file was executed directly as the CLI entrypoint.
 */
function isMainModule() {
  if (!process.argv[1]) {
    return false;
  }

  try {
    const resolvedEntry = realpathSync(resolve(process.argv[1]));

    return import.meta.url === pathToFileURL(resolvedEntry).href;
  } catch {
    return false;
  }
}

if (isMainModule()) {
  main().catch((error) => {
    console.error(`Error: ${error.message}`);
    process.exit(EXIT_ERROR);
  });
}
