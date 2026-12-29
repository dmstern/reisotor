#!/usr/bin/env node

/**
 * scripts/check-agents-budget.mjs
 *
 * Prueft die Dateigroesse von AGENTS.md gegen das vereinbarte Context-Budget.
 * Hintergrund: Antigravity schneidet Rule-Dateien hart bei 24.000 Bytes ab.
 * Warnung ab 10.000 Bytes, harter CI-Fehler ab 12.000 Bytes.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const WARN_BYTES = 10_000;
const MAX_BYTES = 12_000;
const HARNESS_TRUNCATION_BYTES = 24_000;
const BYTES_PER_KB = 1000;

function formatKilobytes(bytes) {
  return `${(bytes / BYTES_PER_KB).toFixed(2)} KB`;
}

export function checkAgentsBudget({
  filePath = path.join(REPO_ROOT, 'AGENTS.md'),
  warnBytes = WARN_BYTES,
  maxBytes = MAX_BYTES,
} = {}) {
  if (!fs.existsSync(filePath)) {
    return {
      ok: false,
      status: 'fail',
      byteLength: 0,
      lineCount: 0,
      warnBytes,
      maxBytes,
      message: `AGENTS.md nicht gefunden unter ${filePath}.`,
    };
  }

  const content = fs.readFileSync(filePath, 'utf8');
  const byteLength = Buffer.byteLength(content, 'utf8');
  const lineCount = content.length === 0 ? 0 : content.replace(/\r?\n$/, '').split(/\r?\n/).length;

  if (byteLength > maxBytes) {
    return {
      ok: false,
      status: 'fail',
      byteLength,
      lineCount,
      warnBytes,
      maxBytes,
      message: [
        `AGENTS.md ueberschreitet das harte Limit: ${byteLength} Bytes (${formatKilobytes(byteLength)}, ${lineCount} Zeilen) > ${maxBytes} Bytes (${formatKilobytes(maxBytes)}).`,
        `Hinweis: Antigravity schneidet Rule-Dateien bei ${HARNESS_TRUNCATION_BYTES} Bytes (${formatKilobytes(HARNESS_TRUNCATION_BYTES)}) hart ab.`,
        'Bitte Inhalte in eslint.config.js, .agent/skills/ oder docs/ auslagern.',
      ].join(' '),
    };
  }

  if (byteLength > warnBytes) {
    return {
      ok: true,
      status: 'warn',
      byteLength,
      lineCount,
      warnBytes,
      maxBytes,
      message: `Warnung: AGENTS.md liegt ueber dem Zielwert: ${byteLength} Bytes (${formatKilobytes(byteLength)}, ${lineCount} Zeilen) > ${warnBytes} Bytes (${formatKilobytes(warnBytes)}). Limit: ${maxBytes} Bytes.`,
    };
  }

  return {
    ok: true,
    status: 'ok',
    byteLength,
    lineCount,
    warnBytes,
    maxBytes,
    message: `AGENTS.md Budget OK: ${byteLength} Bytes (${formatKilobytes(byteLength)}, ${lineCount} Zeilen) <= ${warnBytes} Bytes.`,
  };
}

const isDirectExecution =
  typeof process.argv[1] === 'string' && path.resolve(process.argv[1]) === __filename;

if (isDirectExecution) {
  const result = checkAgentsBudget();

  if (!result.ok) {
    console.error(result.message);
    process.exit(1);
  }

  if (result.status === 'warn') {
    console.warn(result.message);
  } else {
    console.log(result.message);
  }
}
