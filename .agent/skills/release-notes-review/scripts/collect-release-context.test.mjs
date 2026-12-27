import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { describe } from 'node:test';
import {
  classifyCommit,
  collectPendingDetails,
  computeNextVersion,
  detectBumpType,
  parseArgs,
  renderChangelogPreview,
} from './collect-release-context.mjs';

describe('collect-release-context script', () => {
  test('detectBumpType matches release.yml rules', () => {
    assert.equal(detectBumpType('fix: small issue\nchore: cleanup'), 'patch');
    assert.equal(detectBumpType('feat: add filter'), 'minor');
    assert.equal(detectBumpType('feat(map): add cluster view'), 'minor');
    assert.equal(detectBumpType('feat!: drop legacy api'), 'major');
    assert.equal(detectBumpType('fix: update\n\nBREAKING CHANGE: config renamed'), 'major');
    assert.equal(
      detectBumpType('Merge pull request #1020 from dmstern/branch\n\nfeat(ui): new animation'),
      'minor'
    );
    assert.equal(
      detectBumpType('Merge pull request #1021 from dmstern/branch\n\nfeat!: remove legacy view'),
      'major'
    );
  });

  test('computeNextVersion increments semver parts correctly', () => {
    assert.equal(computeNextVersion('2.6.1', 'patch'), '2.6.2');
    assert.equal(computeNextVersion('2.6.1', 'minor'), '2.7.0');
    assert.equal(computeNextVersion('2.6.1', 'major'), '3.0.0');
  });

  test('classifyCommit separates has-release-note, internal, and potential-missing', () => {
    const withNote = classifyCommit({
      hash: 'abc1234',
      subject: 'feat: cool feature',
      files: ['frontend/src/App.vue', 'release-notes/pending/cool-feature.md'],
    });
    assert.equal(withNote.classification, 'has-release-note');
    assert.deepEqual(withNote.pendingFiles, ['release-notes/pending/cool-feature.md']);

    const internalDocs = classifyCommit({
      hash: 'def5678',
      subject: 'docs: update guide',
      files: ['docs/GUIDE.md', '.agent/skills/demo/SKILL.md', 'frontend/src/foo.test.ts'],
    });
    assert.equal(internalDocs.classification, 'internal');

    const internalChore = classifyCommit({
      hash: 'ghi9012',
      subject: 'chore(deps): bump eslint',
      files: ['package.json', 'package-lock.json'],
    });
    assert.equal(internalChore.classification, 'internal');

    const internalDevDeps = classifyCommit({
      hash: 'mno7890',
      subject: 'chore(deps-dev): bump eslint',
      files: ['package.json', 'package-lock.json'],
    });
    assert.equal(internalDevDeps.classification, 'internal');
    assert.ok(internalDevDeps.areas.includes('deps'));

    const internalWorkspaceDeps = classifyCommit({
      hash: 'pqr1234',
      subject: 'chore(deps): bump vite',
      files: ['frontend/package.json', 'frontend/package-lock.json'],
    });
    assert.equal(internalWorkspaceDeps.classification, 'internal');
    assert.deepEqual(internalWorkspaceDeps.areas, ['deps']);

    const missing = classifyCommit({
      hash: 'jkl3456',
      subject: 'fix: broken button',
      files: ['frontend/src/components/Button.vue', 'frontend/src/components/Button.test.ts'],
    });
    assert.equal(missing.classification, 'potential-missing');
    assert.ok(missing.areas.includes('frontend'));
    assert.ok(missing.areas.includes('tests'));
  });

  test('collectPendingDetails sorts Highlights first and flags long entries', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rn-review-test-'));

    try {
      const longText = `✨ **Sehr ausführlich**: ${'Beschreibung '.repeat(30).trim()}`;
      fs.writeFileSync(
        path.join(tempDir, 'spots.md'),
        `### Spots, Touren und Unterkünfte\n\n- ${longText}\n`
      );
      fs.writeFileSync(
        path.join(tempDir, 'highlights.md'),
        '### Highlights\n\n- ✨ **Kurzfassung**: Das wichtigste Highlight.\n'
      );

      const details = collectPendingDetails(tempDir);
      assert.equal(details.hasHighlights, true);
      assert.equal(details.totalEntries, 2);
      assert.equal(details.groups[0].title, 'Highlights');
      assert.equal(details.groups[1].title, 'Spots, Touren und Unterkünfte');
      assert.equal(details.longEntries.length, 1);
      assert.equal(details.longEntries[0].file, 'spots.md');
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  test('renderChangelogPreview handles empty and grouped notes', () => {
    assert.equal(renderChangelogPreview([]), '- 🛠️ **Verbesserungen unter der Haube**.');

    const rendered = renderChangelogPreview([
      {
        title: 'Highlights',
        notes: ['✨ **Neu**: Kurzbeschreibung.'],
      },
      {
        title: 'Karte und Navigation',
        notes: ['📍 **Suche**: Schneller finden.'],
      },
    ]);

    assert.ok(rendered.startsWith('### Highlights\n\n- ✨ **Neu**: Kurzbeschreibung.'));
    assert.ok(rendered.includes('### Karte und Navigation\n\n- 📍 **Suche**: Schneller finden.'));
  });

  test('parseArgs parses flags and validates --since values', () => {
    assert.deepEqual(parseArgs(['--since', 'v2.6.1', '--preview']), {
      preview: true,
      json: false,
      allCommits: false,
      since: 'v2.6.1',
    });

    assert.deepEqual(parseArgs(['--since=v2.6.1', '--json', '--all-commits']), {
      preview: false,
      json: true,
      allCommits: true,
      since: 'v2.6.1',
    });

    assert.throws(() => parseArgs(['--since']), /--since/);
    assert.throws(() => parseArgs(['--since', '--preview']), /--since/);
    assert.throws(() => parseArgs(['--since=--all']), /--since/);
  });

  test('smoke test against repository pending directory', () => {
    const details = collectPendingDetails();
    assert.ok(Array.isArray(details.files));
    assert.ok(Array.isArray(details.groups));
    assert.equal(typeof details.totalEntries, 'number');
  });
});
