import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import {
  classifyPrManualTest,
  countUiChangedLinesFromNumstat,
  countUiChangedLinesFromPrFiles,
  selectBranchTitle,
} from '../.agent/skills/pr-review/scripts/pr-labels.mjs';

describe('pr-labels classifyPrManualTest', () => {
  test('skips manual test for backend-only changes', () => {
    const result = classifyPrManualTest({
      files: ['backend/src/routes/spots.ts', 'backend/test/unit/spots.test.ts'],
      title: 'feat(backend): add spot filter',
    });

    assert.equal(result.needsManualTest, false);
  });

  test('skips manual test for docs, agent skills, CI, and tooling', () => {
    const result = classifyPrManualTest({
      files: [
        'AGENTS.md',
        '.agent/skills/triage/SKILL.md',
        '.github/workflows/ci.yml',
        'eslint.config.js',
        'scripts/eslint-design-system.test.mjs',
      ],
      title: 'chore(guardrails): tighten CI and agent rules',
    });

    assert.equal(result.needsManualTest, false);
  });

  test('skips manual test for frontend TS-only logic without vue/scss/css', () => {
    const result = classifyPrManualTest({
      files: ['frontend/src/utils/formatDate.ts', 'frontend/src/utils/formatDate.test.ts'],
      title: 'refactor(frontend): simplify date formatting',
    });

    assert.equal(result.needsManualTest, false);
  });

  test('skips manual test for small internal chore/style/refactor UI token fix', () => {
    const result = classifyPrManualTest({
      files: ['eslint.config.js', 'frontend/src/components/LocationPicker.vue'],
      title: 'chore(guardrails): add design-system ESLint rules',
      uiChangedLines: 2,
    });

    assert.equal(result.needsManualTest, false);
  });

  test('requires manual test for real UI feature or layout changes', () => {
    const result = classifyPrManualTest({
      files: ['frontend/src/views/ExcursionsView.vue', 'frontend/src/components/SpotCard.vue'],
      title: 'feat(ui): redesign excursion spot card',
      uiChangedLines: 84,
    });

    assert.equal(result.needsManualTest, true);
  });

  test('requires manual test for larger internal UI refactorings', () => {
    const result = classifyPrManualTest({
      files: ['frontend/src/components/SpotCard.vue'],
      title: 'refactor(ui): restructure card layout',
      uiChangedLines: 50,
    });

    assert.equal(result.needsManualTest, true);
  });

  test('fails safe to manual test when internal UI title has unknown diff size', () => {
    const result = classifyPrManualTest({
      files: ['frontend/src/components/SpotCard.vue'],
      title: 'refactor(ui): restructure card layout',
      uiChangedLines: null,
    });

    assert.equal(result.needsManualTest, true);
  });
});

describe('pr-labels countUiChangedLinesFromPrFiles', () => {
  test('sums additions and deletions only for frontend/src vue/scss/css files', () => {
    const total = countUiChangedLinesFromPrFiles([
      { path: 'frontend/src/components/SpotCard.vue', additions: 12, deletions: 4 },
      { path: 'frontend/src/styles/_controls.scss', additions: 5, deletions: 1 },
      { path: 'frontend/src/style.css', additions: 2, deletions: 0 },
      { path: 'frontend/src/utils/formatDate.ts', additions: 80, deletions: 20 },
      { path: 'backend/src/routes/spots.ts', additions: 100, deletions: 50 },
      { path: 'docs/DESIGN.md', additions: 40, deletions: 10 },
    ]);

    assert.equal(total, 24);
  });
});

describe('pr-labels countUiChangedLinesFromNumstat', () => {
  test('parses numstat lines, ignores non-UI files and binary entries', () => {
    const numstatOutput = [
      '10\t3\tfrontend/src/components/SpotCard.vue',
      '-\t-\tfrontend/src/assets/hero.png',
      '-\t-\tfrontend/src/styles/font.css',
      '45\t12\tfrontend/src/stores/trips.ts',
      '7\t2\tfrontend/src/styles/_tokens.scss',
      '30\t5\tREADME.md',
    ].join('\n');

    assert.equal(countUiChangedLinesFromNumstat(numstatOutput), 22);
  });
});

describe('pr-labels selectBranchTitle', () => {
  test('prefers non-internal commit subject even when newest commit is internal', () => {
    const title = selectBranchTitle([
      'chore: format',
      'style: fix lint warnings',
      'feat(ui): add spot quick actions',
    ]);

    assert.equal(title, 'feat(ui): add spot quick actions');
  });

  test('falls back to first non-empty subject when all commits are internal', () => {
    const title = selectBranchTitle(['', 'chore: update eslint rules', 'docs: clarify guide']);

    assert.equal(title, 'chore: update eslint rules');
  });
});
