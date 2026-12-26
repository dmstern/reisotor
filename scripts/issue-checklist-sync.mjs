#!/usr/bin/env node

/**
 * Helper CLI and GitHub Actions script for keeping issue checklists in sync
 * across multi-PR clusters (e.g. `Part of #969: Paket C`) and parent/sub-issue
 * hierarchies (e.g. closing #998 checks `- [ ] #998` in #507).
 *
 * Commands:
 *   sync-pr <pr-number> [--dry-run] [--comment-on-mismatch] [--summary-file <path>]
 *   sync-issue <closed-issue-number> [--dry-run] [--summary-file <path>]
 *   inspect [--issue <nr>]... [--pr <nr>] [--branch]
 *   check <issue-number> --match "<text>" [--pr <pr-number>] [--dry-run]
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const HELP_EXIT_CODE = 0;
const ERROR_EXIT_CODE = 1;
const MIN_ARGS_COUNT = 2;
const DECIMAL_RADIX = 10;
const YEAR_DIGITS_LENGTH = 4;
const MIN_YEAR_FILTER = 2020;
const MAX_YEAR_FILTER = 2039;
const MAX_INSPECT_ISSUES = 5;
const MAX_PARENT_CANDIDATES = 10;
const MAX_DISPLAY_ITEMS = 8;
const MIN_FENCE_LENGTH = 3;
const FENCE_PATTERN = /^\s*(`{3,}|~{3,})(.*)$/;
const CHECKLIST_LINE_PATTERN = /^(\s*[-*+]\s+)\[([ xX])\](\s+.*)$/;
const INLINE_CODE_PATTERN = /(``+)[^\n]*?\1|`[^`\n]+`/g;
const ISSUE_REF_PATTERN = /(?<!\w)#(\d+)(?!\w)/g;
const BRANCH_EXPLICIT_ISSUE_PATTERN = /#(\d+)/g;
const BRANCH_ISO_DATE_PATTERN = /(?:^|[/_-])20\d{2}-\d{2}-\d{2}(?=$|[/_-])/g;
const BRANCH_PR_PREFIX_PATTERN = /(?:^|[/_-])pr[-_]?$/i;
const BRANCH_NUMERIC_ISSUE_PATTERN = /(?:^|[/_-])(?:issue[-_]?)?(\d{2,5})(?=$|[/_-])/gi;
const STRICT_POSITIVE_INT_PATTERN = /^\d+$/;
const MARKDOWN_HEADING_PATTERN = /^#{1,6}\s+/;
const HTML_COMMENT_LINE_PATTERN = /^<!--.*-->$/;
const DIRECTIVE_COLON_PATTERN =
  /^\s*(?:[-*]\s+)?(?:Part\s+of|Checks?|Checklist)\s+#(\d+)\s*(?::|[-–—])\s*(.+?)\s*$/i;
const DIRECTIVE_PAREN_PATTERN =
  /^\s*(?:[-*]\s+)?(?:Part\s+of|Checks?|Checklist)\s+#(\d+)\s*\(\s*([^)\n]+?)\s*\)\s*$/i;
const CLUSTER_TOKEN_PATTERN =
  /(?:^|[^\p{L}\p{N}])(?:Teil)?(Paket|Cluster|Phase|Step|Schritt)\s+([A-Za-z0-9]+(?:\.\d+)?)(?=$|[^\p{L}\p{N}])/giu;
const VALID_CLUSTER_ID_PATTERN = /^(?:\d+(?:\.\d+)?|[A-Z]\d?|\d+[A-Z])$/;
const DEPENDENCY_KEYWORD_SOURCE =
  '(?:\\b(?:abhängig\\s+von|depends\\s+on|blocked\\s+by|requires|voraussetzung(?:\\s*:)?|erst\\s+nach)\\s+[^.\\n]*|\\bnach\\s+(?:(?:abschluss\\s+von\\s+)?(?:issue\\s+)?)?)';
const SUB_ISSUE_MATCHER_PATTERN = /^#(\d+)$/;

/**
 * Strip fenced Markdown code blocks while preserving line count.
 */
export function stripFencedCodeBlocks(text = '') {
  if (!text || typeof text !== 'string') {
    return '';
  }

  const lines = text.split(/\r?\n/);
  const result = [];
  let activeFenceChar = null;
  let activeFenceLength = 0;

  for (const line of lines) {
    const fenceMatch = line.match(FENCE_PATTERN);

    if (fenceMatch) {
      const marker = fenceMatch[1];
      const fenceChar = marker[0];

      if (!activeFenceChar) {
        activeFenceChar = fenceChar;
        activeFenceLength = marker.length;
        result.push('');
        continue;
      }

      if (
        fenceChar === activeFenceChar &&
        marker.length >= Math.max(activeFenceLength, MIN_FENCE_LENGTH) &&
        fenceMatch[2].trim() === ''
      ) {
        activeFenceChar = null;
        activeFenceLength = 0;
        result.push('');
        continue;
      }
    }

    result.push(activeFenceChar ? '' : line);
  }

  return result.join('\n');
}

/**
 * Parse Markdown checklist items from an issue body, ignoring fenced code blocks.
 */
export function parseChecklistItems(body = '') {
  if (!body || typeof body !== 'string') {
    return [];
  }

  const strippedLines = stripFencedCodeBlocks(body).split('\n');
  const rawLines = body.split(/\r?\n/);
  const items = [];

  for (let i = 0; i < strippedLines.length; i++) {
    const match = strippedLines[i].match(CHECKLIST_LINE_PATTERN);

    if (!match) {
      continue;
    }

    items.push({
      lineIndex: i,
      indentPrefix: match[1],
      checked: match[2].toLowerCase() === 'x',
      text: match[3].trim(),
      rawLine: rawLines[i],
    });
  }

  return items;
}

/**
 * Normalize text for case- and Markdown-insensitive checklist matching.
 */
export function normalizeForMatch(text = '') {
  if (!text || typeof text !== 'string') {
    return '';
  }

  return text
    .replaceAll('**', '')
    .replaceAll('__', '')
    .replaceAll('~~', '')
    .replaceAll('`', '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Escape special regex characters in a literal string.
 */
function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Parse a positive integer safely, returning null if invalid.
 */
function parsePositiveInt(rawValue) {
  if (rawValue === null || rawValue === undefined) {
    return null;
  }

  const normalized = String(rawValue).trim().replace(/^#/, '');

  if (!STRICT_POSITIVE_INT_PATTERN.test(normalized)) {
    return null;
  }

  const parsed = Number.parseInt(normalized, DECIMAL_RADIX);

  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    return null;
  }

  return parsed;
}

/**
 * Extract unique positive issue numbers referenced as `#<num>` outside fenced code blocks.
 */
export function extractIssueNumbers(text = '', { exclude = [] } = {}) {
  if (!text || typeof text !== 'string') {
    return [];
  }

  const excludedSet = new Set(exclude.map((item) => parsePositiveInt(item)).filter(Boolean));
  const stripped = stripFencedCodeBlocks(text).replace(INLINE_CODE_PATTERN, '');
  const seen = new Set();
  const numbers = [];

  for (const match of stripped.matchAll(ISSUE_REF_PATTERN)) {
    const issueNumber = parsePositiveInt(match[1]);

    if (!issueNumber || excludedSet.has(issueNumber) || seen.has(issueNumber)) {
      continue;
    }

    seen.add(issueNumber);
    numbers.push(issueNumber);
  }

  return numbers;
}

/**
 * Check whether a numeric branch token looks like a year or semver segment.
 */
function isExcludedBranchNumber(branchName, matchIndex, digits) {
  const numericValue = parsePositiveInt(digits);

  if (!numericValue) {
    return true;
  }

  if (
    digits.length === YEAR_DIGITS_LENGTH &&
    numericValue >= MIN_YEAR_FILTER &&
    numericValue <= MAX_YEAR_FILTER
  ) {
    return true;
  }

  const tokenStart = branchName.indexOf(digits, matchIndex);
  const charBefore = tokenStart > 0 ? branchName[tokenStart - 1] : '';
  const charAfter = branchName[tokenStart + digits.length] ?? '';

  if (charBefore === '.' || charAfter === '.') {
    return true;
  }

  return BRANCH_PR_PREFIX_PATTERN.test(branchName.slice(0, tokenStart));
}

/**
 * Extract likely issue numbers from a git branch name.
 */
export function extractBranchIssueNumbers(branchName = '') {
  if (!branchName || typeof branchName !== 'string') {
    return [];
  }

  const seen = new Set();
  const numbers = [];

  for (const match of branchName.matchAll(BRANCH_EXPLICIT_ISSUE_PATTERN)) {
    const issueNumber = parsePositiveInt(match[1]);

    if (issueNumber && !seen.has(issueNumber)) {
      seen.add(issueNumber);
      numbers.push(issueNumber);
    }
  }

  const sanitizedBranchName = branchName.replace(BRANCH_ISO_DATE_PATTERN, '/');

  for (const match of sanitizedBranchName.matchAll(BRANCH_NUMERIC_ISSUE_PATTERN)) {
    const digits = match[1];
    const issueNumber = parsePositiveInt(digits);

    if (!issueNumber || seen.has(issueNumber)) {
      continue;
    }

    if (isExcludedBranchNumber(sanitizedBranchName, match.index ?? 0, digits)) {
      continue;
    }

    seen.add(issueNumber);
    numbers.push(issueNumber);
  }

  return numbers;
}

/**
 * Clean surrounding Markdown emphasis, backticks, and trailing punctuation from a matcher string.
 */
function cleanMatcher(rawMatcher = '') {
  return rawMatcher
    .trim()
    .replace(/[.;,]+$/g, '')
    .replace(/^[`*_]+|[`*_]+$/g, '')
    .replace(/[.;,]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extract normalized cluster tokens (e.g. `Teilpaket C` -> `Paket C`) from a single line of text.
 */
function extractClusterTokens(text = '') {
  const tokens = [];
  const seen = new Set();

  for (const match of text.matchAll(CLUSTER_TOKEN_PATTERN)) {
    const rawKeyword = match[1];
    const rawId = match[2];

    if (!VALID_CLUSTER_ID_PATTERN.test(rawId)) {
      continue;
    }

    const keyword = rawKeyword[0].toUpperCase() + rawKeyword.slice(1).toLowerCase();
    const token = `${keyword} ${rawId}`;
    const key = normalizeForMatch(token);

    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    tokens.push(token);
  }

  return tokens;
}

/**
 * Add a target entry to `targets` if the `(issueNumber, normalizedMatcher)` pair is not yet stored.
 */
function pushUniqueTarget(targets, seenKeys, entry) {
  const cleanedMatcher = cleanMatcher(entry.matcher);

  if (!entry.issueNumber || !cleanedMatcher) {
    return;
  }

  const dedupeKey = `${entry.issueNumber}:${normalizeForMatch(cleanedMatcher)}`;

  if (seenKeys.has(dedupeKey)) {
    return;
  }

  seenKeys.add(dedupeKey);
  targets.push({
    issueNumber: entry.issueNumber,
    matcher: cleanedMatcher,
    source: entry.source,
  });
}

/**
 * Collect explicit line-start directives (`Part of #969: Paket C`, `Checks #969 (Paket D)`).
 */
function collectDirectiveTargets(strippedBody, targets, seenKeys) {
  const linePatterns = [DIRECTIVE_COLON_PATTERN, DIRECTIVE_PAREN_PATTERN];

  for (const line of strippedBody.split('\n')) {
    for (const pattern of linePatterns) {
      const match = line.match(pattern);

      if (!match) {
        continue;
      }

      pushUniqueTarget(targets, seenKeys, {
        issueNumber: parsePositiveInt(match[1]),
        matcher: match[2],
        source: 'directive',
      });
      break;
    }
  }
}

/**
 * Collect fallback cluster targets from a PR title or the first non-empty line of its body.
 */
function collectFallbackTargetsFromLine(line, targets, seenKeys) {
  if (!line) {
    return;
  }

  const issueNumbers = extractIssueNumbers(line);

  if (issueNumbers.length !== 1) {
    return;
  }

  const clusterTokens = extractClusterTokens(line);

  if (clusterTokens.length === 0) {
    return;
  }

  const issueNumber = issueNumbers[0];

  for (const token of clusterTokens) {
    pushUniqueTarget(targets, seenKeys, {
      issueNumber,
      matcher: token,
      source: 'fallback',
    });
  }
}

/**
 * Extract checklist update targets from a PR title and body.
 */
export function extractPrChecklistTargets({ title = '', body = '' } = {}) {
  const strippedBody = stripFencedCodeBlocks(body);
  const targets = [];
  const seenKeys = new Set();

  collectDirectiveTargets(strippedBody, targets, seenKeys);

  if (targets.length > 0) {
    return targets;
  }

  const sanitizedTitle = title.replace(INLINE_CODE_PATTERN, '');

  collectFallbackTargetsFromLine(sanitizedTitle, targets, seenKeys);

  const firstIntroLine = strippedBody
    .split('\n')
    .map((line) => line.replace(INLINE_CODE_PATTERN, '').trim())
    .find(
      (line) =>
        Boolean(line) &&
        !MARKDOWN_HEADING_PATTERN.test(line) &&
        !HTML_COMMENT_LINE_PATTERN.test(line)
    );

  collectFallbackTargetsFromLine(firstIntroLine ?? '', targets, seenKeys);

  return targets;
}

/**
 * Find checklist items matching either a sub-issue reference (`#998`) or a normalized text token.
 */
export function findMatchingChecklistItems(items = [], matcher = '') {
  const trimmedMatcher = String(matcher).trim();

  if (!trimmedMatcher) {
    return [];
  }

  const subIssueMatch = trimmedMatcher.match(SUB_ISSUE_MATCHER_PATTERN);

  if (subIssueMatch) {
    const issueNum = subIssueMatch[1];
    const refRegex = new RegExp(`(?<!\\w)#${issueNum}(?!\\w)`);
    const dependencyRegex = new RegExp(`${DEPENDENCY_KEYWORD_SOURCE}#${issueNum}(?!\\w)`, 'iu');

    return items.filter((item) => refRegex.test(item.text) && !dependencyRegex.test(item.text));
  }

  const normalizedMatcher = normalizeForMatch(trimmedMatcher);

  if (!normalizedMatcher) {
    return [];
  }

  const tokenRegex = new RegExp(
    `(?:^|[^\\p{L}\\p{N}])${escapeRegex(normalizedMatcher)}(?:$|[^\\p{L}\\p{N}])`,
    'iu'
  );

  return items.filter((item) => tokenRegex.test(normalizeForMatch(item.text)));
}

/**
 * Check off exactly one matching unchecked checklist item in a Markdown body.
 */
export function applyChecklistMatch(body = '', matcher = '', { prNumber = null } = {}) {
  const items = parseChecklistItems(body);
  const matches = findMatchingChecklistItems(items, matcher);
  const totalUnchecked = items.filter((item) => !item.checked).length;

  if (matches.length === 0) {
    return { status: 'not_found', body, matches: [] };
  }

  const uncheckedMatches = matches.filter((item) => !item.checked);

  if (uncheckedMatches.length === 0) {
    return {
      status: 'already_checked',
      body,
      item: matches[0],
      remainingUnchecked: totalUnchecked,
    };
  }

  if (uncheckedMatches.length > 1) {
    return {
      status: 'ambiguous',
      body,
      matches: uncheckedMatches,
    };
  }

  const targetItem = uncheckedMatches[0];
  const lineEnding = body.includes('\r\n') ? '\r\n' : '\n';
  const lines = body.split(/\r?\n/);
  let updatedLine = targetItem.rawLine.replace(/^(\s*[-*+]\s+)\[ \]/, '$1[x]');
  const parsedPr = prNumber ? parsePositiveInt(prNumber) : null;

  if (parsedPr) {
    const prRefRegex = new RegExp(`(?<!\\w)#${parsedPr}(?!\\w)`);

    if (!prRefRegex.test(updatedLine)) {
      const trailingMatch = updatedLine.match(/^(.*?)(\s*)$/);
      const contentPart = trailingMatch ? trailingMatch[1] : updatedLine;
      const trailingWhitespace = trailingMatch ? trailingMatch[2] : '';

      updatedLine = `${contentPart} (#${parsedPr})${trailingWhitespace}`;
    }
  }

  lines[targetItem.lineIndex] = updatedLine;

  return {
    status: 'updated',
    body: lines.join(lineEnding),
    item: targetItem,
    updatedLine,
    remainingUnchecked: Math.max(0, totalUnchecked - 1),
  };
}

/**
 * Inspect referenced issues (and one level of parent issues) for open checklist items.
 */
export function inspectReferencedIssues({ issueNumbers = [], prNumber = null, fetcher }) {
  const excludedPr = prNumber ? parsePositiveInt(prNumber) : null;
  const uniqueIssueNumbers = [];
  const seen = new Set();

  for (const rawNum of issueNumbers) {
    const parsed = parsePositiveInt(rawNum);

    if (!parsed || parsed === excludedPr || seen.has(parsed)) {
      continue;
    }

    seen.add(parsed);
    uniqueIssueNumbers.push(parsed);

    if (uniqueIssueNumbers.length >= MAX_INSPECT_ISSUES) {
      break;
    }
  }

  const reports = [];
  const fetchedCache = new Map();

  const loadIssue = (issueNumber) => {
    if (fetchedCache.has(issueNumber)) {
      return fetchedCache.get(issueNumber);
    }

    const fetched = fetcher(issueNumber);
    fetchedCache.set(issueNumber, fetched);
    return fetched;
  };

  for (const issueNumber of uniqueIssueNumbers) {
    const issue = loadIssue(issueNumber);

    if (!issue || issue.pull_request || issue.state === 'closed') {
      continue;
    }

    const items = parseChecklistItems(issue.body ?? '');
    const uncheckedItems = items.filter((item) => !item.checked);
    const parentMatches = [];
    const parentCandidates = extractIssueNumbers(`${issue.title ?? ''}\n${issue.body ?? ''}`, {
      exclude: [issueNumber, ...(excludedPr ? [excludedPr] : [])],
    }).slice(0, MAX_PARENT_CANDIDATES);

    for (const parentNumber of parentCandidates) {
      const parentIssue = loadIssue(parentNumber);

      if (!parentIssue || parentIssue.pull_request || parentIssue.state === 'closed') {
        continue;
      }

      const parentItems = parseChecklistItems(parentIssue.body ?? '');
      const matchingParentItems = findMatchingChecklistItems(parentItems, `#${issueNumber}`).filter(
        (item) => !item.checked
      );

      if (matchingParentItems.length > 0) {
        parentMatches.push({
          parentNumber,
          parentTitle: parentIssue.title ?? '',
          items: matchingParentItems,
        });
      }
    }

    if (uncheckedItems.length > 0 || parentMatches.length > 0) {
      reports.push({
        issueNumber,
        issueTitle: issue.title ?? '',
        uncheckedItems,
        parentMatches,
      });
    }
  }

  return reports;
}

/**
 * Format a compact German terminal reminder for open checklist items on referenced issues.
 */
export function formatInspectReminder(reports = []) {
  if (!Array.isArray(reports) || reports.length === 0) {
    return '';
  }

  const lines = [];

  for (const report of reports) {
    if (report.uncheckedItems.length > 0) {
      lines.push(
        `ℹ️ Issue #${report.issueNumber} hat ${report.uncheckedItems.length} offene Checklisten-Punkt(e):`
      );

      const displayed = report.uncheckedItems.slice(0, MAX_DISPLAY_ITEMS);

      for (const item of displayed) {
        lines.push(`   - [ ] ${item.text}`);
      }

      const remaining = report.uncheckedItems.length - displayed.length;

      if (remaining > 0) {
        lines.push(`   … und ${remaining} weitere.`);
      }

      lines.push(
        `   → Bei Teilpaket im PR-Body angeben: "Part of #${report.issueNumber}: <Paket/Stichwort>" (oder erst beim letzten Paket "Fixes #${report.issueNumber}").`
      );
      lines.push(
        `   → Manuell abhaken: node scripts/issue-checklist-sync.mjs check ${report.issueNumber} --match "<Paket>" --pr <pr-nr>`
      );
    }

    for (const parentMatch of report.parentMatches) {
      lines.push(
        `ℹ️ Eltern-Issue #${parentMatch.parentNumber} enthält offenen Checklisten-Punkt für #${report.issueNumber} → wird beim Schließen von #${report.issueNumber} (z. B. via "Fixes #${report.issueNumber}") automatisch abgehakt.`
      );
    }
  }

  return lines.join('\n');
}

/**
 * Resolve the GitHub repository slug (`owner/repo`) or `{owner}/{repo}` placeholder for `gh api`.
 */
function resolveRepoPath() {
  const envRepo = process.env.GITHUB_REPOSITORY?.trim();

  return envRepo || '{owner}/{repo}';
}

/**
 * Execute `gh` CLI and return trimmed stdout.
 */
function runGh(args, { input } = {}) {
  const options = {
    encoding: 'utf-8',
    stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
  };

  if (input !== undefined) {
    options.input = input;
  }

  return execFileSync('gh', args, options).trim();
}

/**
 * Execute `git` CLI and return trimmed stdout.
 */
function runGit(args) {
  return execFileSync('git', args, {
    encoding: 'utf-8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

/**
 * Fetch a GitHub issue JSON object by number; returns null on failure when called safely.
 */
export function fetchIssueSafe(issueNumber) {
  const parsed = parsePositiveInt(issueNumber);

  if (!parsed) {
    return null;
  }

  try {
    const raw = runGh(['api', `repos/${resolveRepoPath()}/issues/${parsed}`]);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/**
 * Fetch a GitHub pull request JSON object by number.
 */
function fetchPr(prNumber) {
  const parsed = parsePositiveInt(prNumber);

  if (!parsed) {
    throw new Error(`Invalid PR number: ${prNumber}`);
  }

  const raw = runGh(['api', `repos/${resolveRepoPath()}/pulls/${parsed}`]);
  return JSON.parse(raw);
}

/**
 * Update a GitHub issue body via PATCH without shell escaping or temp files.
 */
function patchIssueBody(issueNumber, body) {
  const parsed = parsePositiveInt(issueNumber);

  runGh(['api', '-X', 'PATCH', `repos/${resolveRepoPath()}/issues/${parsed}`, '--input', '-'], {
    input: JSON.stringify({ body }),
  });
}

/**
 * Post a PR comment only if no existing comment already contains `marker`.
 */
function postIdempotentPrComment(prNumber, marker, body) {
  const parsed = parsePositiveInt(prNumber);
  const existingBodiesRaw = runGh([
    'api',
    '--paginate',
    `repos/${resolveRepoPath()}/issues/${parsed}/comments`,
    '--jq',
    '.[].body',
  ]);

  if (existingBodiesRaw.includes(marker)) {
    return false;
  }

  runGh(
    ['api', '-X', 'POST', `repos/${resolveRepoPath()}/issues/${parsed}/comments`, '--input', '-'],
    {
      input: JSON.stringify({ body: `${marker}\n${body}` }),
    }
  );

  return true;
}

/**
 * Write a Markdown summary to the requested summary file path (if provided).
 */
function writeSummary(summaryFile, lines) {
  if (!summaryFile || lines.length === 0) {
    return;
  }

  fs.appendFileSync(summaryFile, `${lines.join('\n')}\n`, 'utf-8');
}

/**
 * Extract the value for a named CLI flag (e.g. `--summary-file <path>`).
 */
function readFlagValue(args, flagName) {
  const index = args.indexOf(flagName);

  if (index === -1 || index + 1 >= args.length) {
    return null;
  }

  return args[index + 1];
}

/**
 * Collect all values for a repeatable CLI flag (e.g. `--issue 1 --issue 2`).
 */
function readAllFlagValues(args, flagName) {
  const values = [];

  for (let i = 0; i < args.length; i++) {
    if (args[i] === flagName && i + 1 < args.length) {
      values.push(args[i + 1]);
    }
  }

  return values;
}

/**
 * Apply all PR targets for a single issue sequentially and patch once if changed.
 */
function processIssueTargetsForPr({ issueNumber, targets, prNumber, dryRun }) {
  const issue = fetchIssueSafe(issueNumber);
  const summaryLines = [];
  const mismatches = [];

  if (!issue || issue.pull_request) {
    summaryLines.push(`- ⏭️ #${issueNumber}: übersprungen (nicht gefunden oder PR).`);
    return { summaryLines, mismatches };
  }

  let currentBody = issue.body ?? '';
  let changed = false;

  for (const target of targets) {
    const result = applyChecklistMatch(currentBody, target.matcher, { prNumber });

    if (result.status === 'updated') {
      currentBody = result.body;
      changed = true;
      summaryLines.push(
        `- ✅ #${issueNumber} (${target.matcher}): abgehakt${dryRun ? ' (dry-run)' : ''} — ${result.item.text}`
      );
      continue;
    }

    if (result.status === 'already_checked') {
      summaryLines.push(`- ☑️ #${issueNumber} (${target.matcher}): bereits abgehakt.`);
      continue;
    }

    if (result.status === 'ambiguous') {
      const reason = `mehrdeutig (${result.matches.length} offene Treffer)`;

      mismatches.push({ issueNumber, matcher: target.matcher, reason, source: target.source });
      summaryLines.push(`- ⚠️ #${issueNumber} (${target.matcher}): ${reason}.`);
      continue;
    }

    mismatches.push({
      issueNumber,
      matcher: target.matcher,
      reason: 'kein passender Checklisten-Punkt gefunden',
      source: target.source,
    });
    summaryLines.push(`- ⚠️ #${issueNumber} (${target.matcher}): nicht gefunden.`);
  }

  if (changed && !dryRun) {
    patchIssueBody(issueNumber, currentBody);
  }

  return { summaryLines, mismatches };
}

/**
 * Synchronize checklist entries on parent/cluster issues referenced by a merged PR.
 */
function commandSyncPr(args) {
  const prNumber = parsePositiveInt(args[0]);

  if (!prNumber) {
    throw new Error(
      'Usage: sync-pr <pr-number> [--dry-run] [--comment-on-mismatch] [--summary-file <path>]'
    );
  }

  const dryRun = args.includes('--dry-run');
  const commentOnMismatch = args.includes('--comment-on-mismatch');
  const summaryFile = readFlagValue(args, '--summary-file');
  const prData = fetchPr(prNumber);
  const targets = extractPrChecklistTargets({
    title: prData.title ?? '',
    body: prData.body ?? '',
  });
  const summaryLines = [`### Issue-Checklisten-Sync für PR #${prNumber}`];

  if (targets.length === 0) {
    summaryLines.push('- Keine `Part of #<nr>: <Paket>`-Ziele im PR gefunden.');
    console.log(summaryLines.join('\n'));
    writeSummary(summaryFile, summaryLines);
    return;
  }

  const groupedTargets = new Map();

  for (const target of targets) {
    const existing = groupedTargets.get(target.issueNumber) ?? [];

    existing.push(target);
    groupedTargets.set(target.issueNumber, existing);
  }

  const mismatches = [];

  for (const [issueNumber, issueTargets] of groupedTargets.entries()) {
    const outcome = processIssueTargetsForPr({
      issueNumber,
      targets: issueTargets,
      prNumber,
      dryRun,
    });

    summaryLines.push(...outcome.summaryLines);
    mismatches.push(...outcome.mismatches);
  }

  const actionableMismatches = mismatches.filter((entry) => entry.source === 'directive');

  if (commentOnMismatch && !dryRun && actionableMismatches.length > 0) {
    const marker = `<!-- issue-checklist-sync:pr-${prNumber} -->`;
    const commentLines = [
      '### ⚠️ Issue-Checklisten-Sync: manueller Check nötig',
      '',
      'Folgende Checklisten-Ziele aus diesem PR konnten nicht eindeutig abgehakt werden:',
      '',
      ...actionableMismatches.map(
        (entry) => `- **#${entry.issueNumber}** (\`${entry.matcher}\`): ${entry.reason}`
      ),
      '',
      'Bitte kurz im jeweiligen Issue prüfen oder per `node scripts/issue-checklist-sync.mjs check <issue> --match "<paket>" --pr ' +
        `${prNumber}\` nachtragen.`,
    ];

    postIdempotentPrComment(prNumber, marker, commentLines.join('\n'));
  }

  console.log(summaryLines.join('\n'));
  writeSummary(summaryFile, summaryLines);
}

/**
 * Check off a closed sub-issue in any parent issue that tracks it in a checklist.
 */
function commandSyncIssue(args) {
  const closedIssueNumber = parsePositiveInt(args[0]);

  if (!closedIssueNumber) {
    throw new Error('Usage: sync-issue <closed-issue-number> [--dry-run] [--summary-file <path>]');
  }

  const dryRun = args.includes('--dry-run');
  const summaryFile = readFlagValue(args, '--summary-file');
  const issue = fetchIssueSafe(closedIssueNumber);
  const summaryLines = [`### Eltern-Checklisten-Sync für Issue #${closedIssueNumber}`];

  if (!issue || issue.pull_request) {
    summaryLines.push(`- ⏭️ #${closedIssueNumber}: nicht gefunden oder ein Pull Request.`);
    console.log(summaryLines.join('\n'));
    writeSummary(summaryFile, summaryLines);
    return;
  }

  if (issue.state_reason === 'not_planned' || issue.state_reason === 'duplicate') {
    summaryLines.push(
      `- ⏭️ #${closedIssueNumber}: als \`${issue.state_reason}\` geschlossen, übersprungen.`
    );
    console.log(summaryLines.join('\n'));
    writeSummary(summaryFile, summaryLines);
    return;
  }

  const parentCandidates = extractIssueNumbers(`${issue.title ?? ''}\n${issue.body ?? ''}`, {
    exclude: [closedIssueNumber],
  }).slice(0, MAX_PARENT_CANDIDATES);

  if (parentCandidates.length === 0) {
    summaryLines.push('- Keine referenzierten Eltern-Issues gefunden.');
    console.log(summaryLines.join('\n'));
    writeSummary(summaryFile, summaryLines);
    return;
  }

  let matchedAny = false;

  for (const parentNumber of parentCandidates) {
    const parentIssue = fetchIssueSafe(parentNumber);

    if (!parentIssue || parentIssue.pull_request) {
      continue;
    }

    const result = applyChecklistMatch(parentIssue.body ?? '', `#${closedIssueNumber}`);

    if (result.status === 'updated') {
      matchedAny = true;

      if (!dryRun) {
        patchIssueBody(parentNumber, result.body);
      }

      summaryLines.push(
        `- ✅ Eltern-Issue #${parentNumber}: Punkt für #${closedIssueNumber} abgehakt${dryRun ? ' (dry-run)' : ''} — ${result.item.text}`
      );
      continue;
    }

    if (result.status === 'already_checked') {
      matchedAny = true;
      summaryLines.push(
        `- ☑️ Eltern-Issue #${parentNumber}: Punkt für #${closedIssueNumber} war bereits abgehakt.`
      );
      continue;
    }

    if (result.status === 'ambiguous') {
      matchedAny = true;
      summaryLines.push(
        `- ⚠️ Eltern-Issue #${parentNumber}: mehrere offene Punkte für #${closedIssueNumber} gefunden (${result.matches.length}).`
      );
    }
  }

  if (!matchedAny) {
    summaryLines.push(
      `- Keine passende Checklisten-Zeile für #${closedIssueNumber} in referenzierten Issues gefunden.`
    );
  }

  console.log(summaryLines.join('\n'));
  writeSummary(summaryFile, summaryLines);
}

/**
 * Resolve issue numbers for `inspect` from explicit flags, PR metadata, or current git branch/commits.
 */
function resolveInspectIssueNumbers(args, prNumber) {
  const explicitIssues = readAllFlagValues(args, '--issue')
    .map((raw) => parsePositiveInt(raw))
    .filter(Boolean);
  const collected = [...explicitIssues];

  if (prNumber) {
    const prData = fetchPr(prNumber);
    const prIssueNumbers = extractIssueNumbers(`${prData.title ?? ''}\n${prData.body ?? ''}`, {
      exclude: [prNumber],
    });

    collected.push(...prIssueNumbers);
  }

  if (args.includes('--branch') || (explicitIssues.length === 0 && !prNumber)) {
    try {
      const branchName = runGit(['branch', '--show-current']);
      collected.push(...extractBranchIssueNumbers(branchName));
    } catch {
      // Branch lookup is best-effort outside a git repository.
    }

    try {
      const commitMessages = runGit(['log', '--format=%B', 'origin/main..HEAD']);
      collected.push(...extractIssueNumbers(commitMessages));
    } catch {
      // Commit range lookup is best-effort when origin/main is unavailable.
    }
  }

  return collected;
}

/**
 * Inspect referenced issues for open checklist items and print a reminder.
 */
function commandInspect(args) {
  const prNumber = parsePositiveInt(readFlagValue(args, '--pr'));
  const issueNumbers = resolveInspectIssueNumbers(args, prNumber);
  const reports = inspectReferencedIssues({
    issueNumbers,
    prNumber,
    fetcher: fetchIssueSafe,
  });
  const reminder = formatInspectReminder(reports);

  if (!reminder) {
    console.log('Keine offenen Checklisten-Punkte gefunden.');
    return;
  }

  console.log(reminder);
}

/**
 * Manually check off a single matching item in an issue checklist.
 */
function commandCheck(args) {
  const issueNumber = parsePositiveInt(args[0]);
  const matcher = readFlagValue(args, '--match');
  const prNumber = parsePositiveInt(readFlagValue(args, '--pr'));
  const dryRun = args.includes('--dry-run');

  if (!issueNumber || !matcher) {
    throw new Error('Usage: check <issue-number> --match "<text>" [--pr <pr-number>] [--dry-run]');
  }

  const issue = fetchIssueSafe(issueNumber);

  if (!issue || issue.pull_request) {
    throw new Error(`Issue #${issueNumber} not found.`);
  }

  const result = applyChecklistMatch(issue.body ?? '', matcher, { prNumber });

  if (result.status === 'updated') {
    if (!dryRun) {
      patchIssueBody(issueNumber, result.body);
    }

    console.log(
      `✅ Issue #${issueNumber} (${matcher}): abgehakt${dryRun ? ' (dry-run)' : ''} — ${result.updatedLine.trim()}`
    );
    return;
  }

  if (result.status === 'already_checked') {
    console.log(`☑️ Issue #${issueNumber} (${matcher}): war bereits abgehakt.`);
    return;
  }

  if (result.status === 'ambiguous') {
    console.error(
      `⚠️ Issue #${issueNumber} (${matcher}): mehrdeutig (${result.matches.length} offene Treffer):`
    );

    for (const match of result.matches) {
      console.error(`   - [ ] ${match.text}`);
    }

    process.exit(ERROR_EXIT_CODE);
  }

  console.error(
    `❌ Issue #${issueNumber} (${matcher}): keinen passenden Checklisten-Punkt gefunden.`
  );
  process.exit(ERROR_EXIT_CODE);
}

/**
 * Print CLI usage help.
 */
function printHelp() {
  console.log(`Usage: node scripts/issue-checklist-sync.mjs <command> [args]

Commands:
  sync-pr <pr-number> [--dry-run] [--comment-on-mismatch] [--summary-file <path>]
      Check off matching checklist items on issues referenced by a merged PR.

  sync-issue <closed-issue-number> [--dry-run] [--summary-file <path>]
      Check off a closed sub-issue in any parent issue checklist referencing it.

  inspect [--issue <nr>]... [--pr <nr>] [--branch]
      Report open checklist items on referenced issues (and parent issues).

  check <issue-number> --match "<text>" [--pr <pr-number>] [--dry-run]
      Check off exactly one matching checklist item on an issue.`);
}

function main() {
  const args = process.argv.slice(MIN_ARGS_COUNT);
  const command = args[0];

  if (!command || command === '--help' || command === '-h') {
    printHelp();
    process.exit(HELP_EXIT_CODE);
  }

  if (command === 'sync-pr') {
    commandSyncPr(args.slice(1));
    return;
  }

  if (command === 'sync-issue') {
    commandSyncIssue(args.slice(1));
    return;
  }

  if (command === 'inspect') {
    commandInspect(args.slice(1));
    return;
  }

  if (command === 'check') {
    commandCheck(args.slice(1));
    return;
  }

  throw new Error(`Unknown command "${command}". Run with --help for usage.`);
}

const isDirectExecution =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  try {
    main();
  } catch (error) {
    console.error(`Error: ${error.message}`);
    process.exit(ERROR_EXIT_CODE);
  }
}
