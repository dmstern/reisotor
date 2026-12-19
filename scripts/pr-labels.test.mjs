import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { classifyPrManualTest } from '../.agent/skills/pr-review/scripts/pr-labels.mjs';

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
});
