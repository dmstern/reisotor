#!/usr/bin/env node

/**
 * .agent/skills/release-notes-review/scripts/collect-release-context.mjs
 *
 * Read-only Kontext-Sammler für das Pre-Release-Review der Release-Notes.
 * Analysiert Git-Commits seit dem letzten Release-Tag (Bump-Typ, Commits mit/ohne
 * Fragment in release-notes/pending/, interne Commits) sowie alle aktuellen
 * Pending-Dateien inkl. exakter Release-Vorschau.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  GROUP_PRIORITY,
  SLUG_TITLES,
  readPendingReleaseNotes,
  slugToTitle,
} from '../../../../backend/scripts/generate-build-info.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../../../..');
const DEFAULT_PENDING_DIR = path.join(REPO_ROOT, 'release-notes', 'pending');

const LONG_ENTRY_CHAR_LIMIT = 300;
const SHORT_HASH_LENGTH = 7;
const GIT_LOG_MAX_BUFFER_BYTES = 10 * 1024 * 1024;
const FILES_FIELD_INDEX = 3;
const COMMIT_FIELD_COUNT = 4;
const RECORD_SEPARATOR = '\x1e';
const FIELD_SEPARATOR = '\x1f';

const MAJOR_BUMP_PATTERN = /^[a-z]+(\([^)]*\))?!:|BREAKING CHANGE:/m;
const MINOR_BUMP_PATTERN = /^feat(\([^)]*\))?:/m;
const PENDING_NOTE_FILE_PATTERN = /^release-notes\/pending\/.*\.md$/;
const INTERNAL_SUBJECT_PATTERN =
  /^(?:chore\((?:deps(?:-dev)?|release)\)|test|docs|ci)(?:\([^)]*\))?!?:/i;
const RUNTIME_SOURCE_PATTERN = /^(?:frontend|backend)\/src\//;

const INTERNAL_FILE_PATTERNS = [
  /^docs\//,
  /^\.agent\//,
  /^\.agents\//,
  /^\.github\//,
  /^e2e\//,
  /^scripts\//,
  /\.test\.(?:ts|js|mjs|tsx|jsx)$/,
  /\.spec\.(?:ts|js|mjs|tsx|jsx)$/,
  /\.stories\.(?:ts|js|mjs)$/,
  /^[^/]+\.md$/,
  /^\.gitignore$/,
  /^\.prettierignore$/,
  /^eslint\.config\./,
  /^tsconfig\./,
  /^package-lock\.json$/,
  /\/package-lock\.json$/,
  /^playwright\.config\./,
  /^vitest\.config\./,
];

/**
 * Ermittelt den erwarteten SemVer-Bump-Typ analog `.github/workflows/release.yml`.
 */
export function detectBumpType(commitMessagesText) {
  const text = String(commitMessagesText ?? '');

  if (MAJOR_BUMP_PATTERN.test(text)) {
    return 'major';
  }

  if (MINOR_BUMP_PATTERN.test(text)) {
    return 'minor';
  }

  return 'patch';
}

/**
 * Berechnet die erwartete nächste SemVer-Version analog `.github/workflows/release.yml`.
 */
export function computeNextVersion(currentVersion, bumpType) {
  const parts = String(currentVersion ?? '0.0.0')
    .replace(/^v/, '')
    .split('.')
    .map((part) => Number.parseInt(part, 10) || 0);
  const [major = 0, minor = 0, patch = 0] = parts;

  if (bumpType === 'major') {
    return `${major + 1}.0.0`;
  }

  if (bumpType === 'minor') {
    return `${major}.${minor + 1}.0`;
  }

  return `${major}.${minor}.${patch + 1}`;
}

function isInternalFile(filePath) {
  return INTERNAL_FILE_PATTERNS.some((pattern) => pattern.test(filePath));
}

function detectAreas(files) {
  const areas = new Set();

  for (const filePath of files) {
    if (filePath.startsWith('e2e/') || /\.(?:test|spec)\.(?:ts|js|mjs|tsx|jsx)$/.test(filePath)) {
      areas.add('tests');
    } else if (/(?:^|\/)package(?:-lock)?\.json$/.test(filePath)) {
      areas.add('deps');
    } else if (filePath.startsWith('frontend/')) {
      areas.add('frontend');
    } else if (filePath.startsWith('backend/src/db/')) {
      areas.add('db');
    } else if (filePath.startsWith('backend/')) {
      areas.add('backend');
    } else if (filePath.startsWith('docs/') || /^[^/]+\.md$/.test(filePath)) {
      areas.add('docs');
    } else if (
      filePath.startsWith('.github/') ||
      filePath.startsWith('.agent/') ||
      filePath.startsWith('.agents/')
    ) {
      areas.add('ci/agent');
    }
  }

  return Array.from(areas).sort();
}

/**
 * Klassifiziert einen Commit in `has-release-note`, `internal` oder `potential-missing`.
 */
export function classifyCommit({ hash, subject, files = [] }) {
  const normalizedFiles = files.filter(Boolean);
  const pendingFiles = normalizedFiles.filter((filePath) =>
    PENDING_NOTE_FILE_PATTERN.test(filePath)
  );
  const areas = detectAreas(normalizedFiles);

  if (pendingFiles.length > 0) {
    return {
      hash,
      subject,
      files: normalizedFiles,
      pendingFiles,
      areas,
      classification: 'has-release-note',
    };
  }

  const allFilesInternal =
    normalizedFiles.length > 0 && normalizedFiles.every((filePath) => isInternalFile(filePath));
  const touchesRuntimeSource = normalizedFiles.some((filePath) =>
    RUNTIME_SOURCE_PATTERN.test(filePath)
  );
  const isInternalBySubject =
    INTERNAL_SUBJECT_PATTERN.test(String(subject ?? '')) && !touchesRuntimeSource;

  if (allFilesInternal || isInternalBySubject) {
    return {
      hash,
      subject,
      files: normalizedFiles,
      pendingFiles,
      areas,
      classification: 'internal',
    };
  }

  return {
    hash,
    subject,
    files: normalizedFiles,
    pendingFiles,
    areas,
    classification: 'potential-missing',
  };
}

function getGroupSortIndex(title) {
  const slug = Object.entries(SLUG_TITLES).find(([, value]) => value === title)?.[0];

  if (!slug) {
    return -1;
  }

  return GROUP_PRIORITY.indexOf(slug);
}

/**
 * Liest alle Pending-Fragmente detailliert ein und kombiniert sie mit der exakten
 * Release-Gruppierung aus `generate-build-info.mjs`.
 */
export function collectPendingDetails(pendingDir = DEFAULT_PENDING_DIR) {
  if (!fs.existsSync(pendingDir)) {
    return {
      files: [],
      entries: [],
      groups: [],
      totalEntries: 0,
      hasHighlights: false,
      longEntries: [],
    };
  }

  const files = fs
    .readdirSync(pendingDir)
    .filter((fileName) => fileName.endsWith('.md'))
    .sort((a, b) => a.localeCompare(b));

  const entries = [];

  for (const fileName of files) {
    const slug = fileName.replace(/\.md$/, '');
    const content = fs.readFileSync(path.join(pendingDir, fileName), 'utf-8');
    const lines = content.split('\n');
    let currentCategory = slugToTitle(slug);

    for (let i = 0; i < lines.length; i++) {
      const trimmed = lines[i].trim();
      const headingMatch = /^#{1,6}\s+(.+)$/.exec(trimmed);

      if (headingMatch) {
        currentCategory = headingMatch[1].trim();
        continue;
      }

      if (!trimmed.startsWith('- ')) {
        continue;
      }

      const text = trimmed.slice(2).trim();
      entries.push({
        file: fileName,
        category: currentCategory,
        line: i + 1,
        text,
        length: text.length,
      });
    }
  }

  const { groups } = readPendingReleaseNotes(pendingDir);
  const hasHighlights = groups.some((group) => group.title === SLUG_TITLES.highlights);
  const longEntries = entries.filter((entry) => entry.length > LONG_ENTRY_CHAR_LIMIT);

  return {
    files,
    entries,
    groups,
    totalEntries: entries.length,
    hasHighlights,
    longEntries,
  };
}

/**
 * Rendert Gruppen exakt im Format von `.github/workflows/release.yml`.
 */
export function renderChangelogPreview(groups = []) {
  if (groups.length === 0) {
    return '- 🛠️ **Verbesserungen unter der Haube**.';
  }

  return groups
    .map((group) => {
      const lines = group.notes.map((note) => `- ${note}`).join('\n');
      return `### ${group.title}\n\n${lines}`;
    })
    .join('\n\n');
}

function getLastReleaseTag() {
  try {
    const described = execFileSync('git', ['describe', '--tags', '--abbrev=0', '--match', 'v*'], {
      cwd: REPO_ROOT,
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();

    if (described) {
      return described;
    }
  } catch {
    // Fallback auf Tag-Liste
  }

  try {
    const tags = execFileSync('git', ['tag', '-l', 'v*', '--sort=-v:refname'], {
      cwd: REPO_ROOT,
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .trim()
      .split('\n')
      .filter(Boolean);

    return tags[0] ?? null;
  } catch {
    return null;
  }
}

function readPackageVersion() {
  const pkgPath = path.join(REPO_ROOT, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
  return String(pkg.version ?? '0.0.0');
}

function readBumpMessagesSince(sinceRef) {
  const range = sinceRef ? `${sinceRef}..HEAD` : 'HEAD';

  return execFileSync('git', ['log', range, '--format=%s%n%b'], {
    cwd: REPO_ROOT,
    encoding: 'utf-8',
    maxBuffer: GIT_LOG_MAX_BUFFER_BYTES,
  });
}

function readCommitsSince(sinceRef) {
  const range = sinceRef ? `${sinceRef}..HEAD` : 'HEAD';
  const format = `${RECORD_SEPARATOR}%H${FIELD_SEPARATOR}%s${FIELD_SEPARATOR}%b${FIELD_SEPARATOR}`;
  const raw = execFileSync(
    'git',
    ['log', range, '--no-merges', '--name-only', `--format=${format}`],
    {
      cwd: REPO_ROOT,
      encoding: 'utf-8',
      maxBuffer: GIT_LOG_MAX_BUFFER_BYTES,
    }
  );

  const blocks = raw.split(RECORD_SEPARATOR).filter((block) => block.trim().length > 0);
  const commits = [];

  for (const block of blocks) {
    const parts = block.split(FIELD_SEPARATOR);

    if (parts.length < COMMIT_FIELD_COUNT) {
      continue;
    }

    const fullHash = parts[0].trim();
    const subject = parts[1].trim();
    const filesRaw = parts.slice(FILES_FIELD_INDEX).join(FIELD_SEPARATOR);
    const files = filesRaw
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    commits.push(
      classifyCommit({
        hash: fullHash.slice(0, SHORT_HASH_LENGTH),
        subject,
        files,
      })
    );
  }

  return {
    range,
    commits,
  };
}

function validateSinceRef(value) {
  if (!value || value.startsWith('-')) {
    throw new Error(`Ungültiger Wert für --since: ${value || '(leer)'}`);
  }

  return value;
}

export function parseArgs(argv) {
  const options = {
    preview: false,
    json: false,
    allCommits: false,
    since: null,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];

    if (arg === '--preview') {
      options.preview = true;
    } else if (arg === '--json') {
      options.json = true;
    } else if (arg === '--all-commits') {
      options.allCommits = true;
    } else if (arg === '--since') {
      options.since = validateSinceRef(argv[i + 1]);
      i++;
    } else if (arg.startsWith('--since=')) {
      options.since = validateSinceRef(arg.slice('--since='.length));
    }
  }

  return options;
}

function buildReportData(options) {
  const currentVersion = readPackageVersion();
  const sinceRef = options.since ?? getLastReleaseTag();
  const bumpMessages = readBumpMessagesSince(sinceRef);
  const { range, commits } = readCommitsSince(sinceRef);
  const bumpType = detectBumpType(bumpMessages);
  const nextVersion = computeNextVersion(currentVersion, bumpType);
  const pending = collectPendingDetails(DEFAULT_PENDING_DIR);

  const missingCommits = commits.filter((commit) => commit.classification === 'potential-missing');
  const noteCommits = commits.filter((commit) => commit.classification === 'has-release-note');
  const internalCommits = commits.filter((commit) => commit.classification === 'internal');

  return {
    currentVersion,
    sinceRef,
    range,
    bumpType,
    nextVersion,
    counts: {
      totalCommits: commits.length,
      potentialMissing: missingCommits.length,
      hasReleaseNote: noteCommits.length,
      internal: internalCommits.length,
    },
    missingCommits,
    noteCommits,
    internalCommits,
    pending,
  };
}

function formatMarkdownReport(report, options) {
  const lines = [];
  const highlightsStatus = report.pending.hasHighlights ? 'vorhanden' : 'nicht vorhanden';

  lines.push('# Release-Notes Review Kontext');
  lines.push('');
  lines.push(`- **Aktuelle Version:** v${report.currentVersion}`);
  lines.push(`- **Referenz-Tag / Bereich:** ${report.sinceRef ?? 'Anfang'} (\`${report.range}\`)`);
  lines.push(`- **Erkannter Bump:** \`${report.bumpType}\` → **v${report.nextVersion}**`);
  lines.push(
    `- **Commits:** ${report.counts.totalCommits} gesamt (${report.counts.potentialMissing} Prüfkandidaten ohne Fragment, ${report.counts.hasReleaseNote} mit Fragment, ${report.counts.internal} rein intern)`
  );
  lines.push(
    `- **Pending-Fragmente:** ${report.pending.files.length} Dateien, ${report.pending.totalEntries} Einträge, ${report.pending.longEntries.length} lang (>${LONG_ENTRY_CHAR_LIMIT} Zeichen)`
  );
  lines.push(`- **Sektion \`### Highlights\`:** ${highlightsStatus}`);
  lines.push('');

  lines.push(
    `## 1. Commits seit ${report.sinceRef ?? 'Beginn'} ohne Release-Notes-Fragment (Prüfkandidaten)`
  );
  lines.push('');

  if (report.missingCommits.length === 0) {
    lines.push('- Keine Prüfkandidaten gefunden.');
  } else {
    for (const commit of report.missingCommits) {
      const areaLabel = commit.areas.length > 0 ? ` _(${commit.areas.join(', ')})_` : '';
      lines.push(`- \`${commit.hash}\` ${commit.subject}${areaLabel}`);
    }
  }

  lines.push('');
  lines.push('## 2. Commits mit Release-Notes-Fragment');
  lines.push('');

  if (report.noteCommits.length === 0) {
    lines.push('- Keine Commits mit Pending-Fragmenten gefunden.');
  } else {
    for (const commit of report.noteCommits) {
      const fileList = commit.pendingFiles.map((filePath) => path.basename(filePath)).join(', ');
      lines.push(`- \`${commit.hash}\` ${commit.subject} → \`${fileList}\``);
    }
  }

  lines.push('');
  lines.push('## 3. Rein interne Commits');
  lines.push('');
  lines.push(`- ${report.counts.internal} rein interne Commits erkannt.`);

  if (options.allCommits && report.internalCommits.length > 0) {
    lines.push('');

    for (const commit of report.internalCommits) {
      const areaLabel = commit.areas.length > 0 ? ` _(${commit.areas.join(', ')})_` : '';
      lines.push(`  - \`${commit.hash}\` ${commit.subject}${areaLabel}`);
    }
  }

  lines.push('');
  lines.push('## 4. Aktuelle Pending Release-Notes');
  lines.push('');

  const groupedEntries = new Map();

  for (const entry of report.pending.entries) {
    if (!groupedEntries.has(entry.category)) {
      groupedEntries.set(entry.category, []);
    }

    groupedEntries.get(entry.category).push(entry);
  }

  const sortedCategories = Array.from(groupedEntries.keys()).sort((a, b) => {
    const prioA = getGroupSortIndex(a);
    const prioB = getGroupSortIndex(b);

    if (prioA !== -1 && prioB !== -1) {
      return prioA - prioB;
    }

    if (prioA !== -1) {
      return -1;
    }

    if (prioB !== -1) {
      return 1;
    }

    return a.localeCompare(b);
  });

  if (sortedCategories.length === 0) {
    lines.push('- Keine pending Einträge vorhanden.');
  } else {
    for (const category of sortedCategories) {
      lines.push(`### ${category}`);
      lines.push('');

      for (const entry of groupedEntries.get(category)) {
        const lengthFlag =
          entry.length > LONG_ENTRY_CHAR_LIMIT
            ? ` ⚠️ lang (>${LONG_ENTRY_CHAR_LIMIT} Zeichen)`
            : '';
        lines.push(`- [${entry.file}:${entry.line}] (${entry.length} Z.)${lengthFlag}`);
        lines.push(`  - ${entry.text}`);
      }

      lines.push('');
    }
  }

  return lines.join('\n').trimEnd();
}

function main() {
  let options;

  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }

  const report = buildReportData(options);

  if (options.json) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  if (options.preview) {
    console.log(
      `<!-- Vorschau: v${report.currentVersion} -> v${report.nextVersion} (${report.bumpType}), ${report.pending.files.length} Dateien, ${report.pending.totalEntries} Einträge, Highlights: ${report.pending.hasHighlights ? 'ja' : 'nein'} -->`
    );
    console.log('');
    console.log(renderChangelogPreview(report.pending.groups));
    return;
  }

  console.log(formatMarkdownReport(report, options));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main();
}
