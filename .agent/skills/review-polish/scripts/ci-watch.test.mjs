import assert from 'node:assert';
import test, { describe } from 'node:test';
import {
  computePollDelayMs,
  distillJobLog,
  evaluateCiSnapshot,
  parseCheckRunUrl,
  selectRelevantFailedJobs,
} from './ci-watch.mjs';

describe('ci-watch helpers', () => {
  test('parseCheckRunUrl extracts runId and jobId from GitHub Actions URLs', () => {
    assert.deepStrictEqual(
      parseCheckRunUrl(
        'https://github.com/dmstern/reisotor/actions/runs/46993764002/job/143867475116'
      ),
      {
        runId: '46993764002',
        jobId: '143867475116',
      }
    );
    assert.strictEqual(parseCheckRunUrl('https://example.com/status'), null);
    assert.strictEqual(parseCheckRunUrl(null), null);
  });

  test('computePollDelayMs scales across fast, medium, and slow intervals', () => {
    assert.strictEqual(computePollDelayMs(0), 15_000);
    assert.strictEqual(computePollDelayMs(119_999), 15_000);
    assert.strictEqual(computePollDelayMs(120_000), 25_000);
    assert.strictEqual(computePollDelayMs(299_999), 25_000);
    assert.strictEqual(computePollDelayMs(300_000), 40_000);
  });

  test('evaluateCiSnapshot returns NO_RUNS when empty', () => {
    const snapshot = evaluateCiSnapshot({ statusCheckRollup: [], workflowRuns: [] });

    assert.strictEqual(snapshot.state, 'NO_RUNS');
    assert.strictEqual(snapshot.total, 0);
    assert.strictEqual(snapshot.cancelled, 0);
  });

  test('evaluateCiSnapshot treats STALE checks as skipped and passes when all others succeed', () => {
    const snapshot = evaluateCiSnapshot({
      statusCheckRollup: [
        { name: 'Lint & Format Check', status: 'COMPLETED', conclusion: 'SUCCESS' },
        { name: 'Old Check', status: 'COMPLETED', conclusion: 'STALE' },
        { name: 'Docs Skip', status: 'COMPLETED', conclusion: 'SKIPPED' },
      ],
    });

    assert.strictEqual(snapshot.state, 'PASSED');
    assert.strictEqual(snapshot.succeeded, 1);
    assert.strictEqual(snapshot.skipped, 2);
  });

  test('evaluateCiSnapshot prefers newer QUEUED rerun with higher jobId over older failed run', () => {
    const snapshot = evaluateCiSnapshot({
      statusCheckRollup: [
        {
          name: 'E2E Tests (Shard 1/20)',
          workflowName: 'CI',
          status: 'COMPLETED',
          conclusion: 'FAILURE',
          completedAt: '2026-12-02T20:00:00Z',
          detailsUrl: 'https://github.com/dmstern/reisotor/actions/runs/100/job/200',
        },
        {
          name: 'E2E Tests (Shard 1/20)',
          workflowName: 'CI',
          status: 'QUEUED',
          conclusion: null,
          startedAt: null,
          completedAt: null,
          detailsUrl: 'https://github.com/dmstern/reisotor/actions/runs/100/job/201',
        },
      ],
    });

    assert.strictEqual(snapshot.state, 'PENDING');
    assert.strictEqual(snapshot.pending, 1);
    assert.strictEqual(snapshot.failed, 0);
  });

  test('evaluateCiSnapshot keeps identical job names separate across different workflows', () => {
    const snapshot = evaluateCiSnapshot({
      statusCheckRollup: [
        {
          name: 'Lint',
          workflowName: 'CI',
          status: 'COMPLETED',
          conclusion: 'SUCCESS',
          completedAt: '2026-12-02T20:00:00Z',
        },
        {
          name: 'Lint',
          workflowName: 'Security',
          status: 'COMPLETED',
          conclusion: 'FAILURE',
          completedAt: '2026-12-02T19:59:00Z',
        },
      ],
    });

    assert.strictEqual(snapshot.state, 'FAILED');
    assert.strictEqual(snapshot.succeeded, 1);
    assert.strictEqual(snapshot.failed, 1);
  });

  test('evaluateCiSnapshot reports FAILED on partial cancellation or cancelled workflow run', () => {
    const partialCancel = evaluateCiSnapshot({
      statusCheckRollup: [
        { name: 'Lint & Format Check', status: 'COMPLETED', conclusion: 'SUCCESS' },
        { name: 'E2E Tests (Shard 3/20)', status: 'COMPLETED', conclusion: 'CANCELLED' },
      ],
    });

    assert.strictEqual(partialCancel.state, 'FAILED');
    assert.strictEqual(partialCancel.cancelled, 1);
    assert.deepStrictEqual(partialCancel.cancelledNames, ['E2E Tests (Shard 3/20)']);

    const cancelledWorkflow = evaluateCiSnapshot({
      statusCheckRollup: [{ name: 'Lint', status: 'COMPLETED', conclusion: 'SUCCESS' }],
      workflowRuns: [
        { databaseId: 99, workflowName: 'CI', status: 'completed', conclusion: 'cancelled' },
      ],
    });

    assert.strictEqual(cancelledWorkflow.state, 'FAILED');
    assert.strictEqual(cancelledWorkflow.cancelledWorkflowRuns.length, 1);
  });

  test('evaluateCiSnapshot supports failFast while other checks are pending', () => {
    const snapshot = evaluateCiSnapshot({
      statusCheckRollup: [
        { name: 'Lint', status: 'COMPLETED', conclusion: 'FAILURE' },
        { name: 'Build', status: 'IN_PROGRESS', conclusion: null },
      ],
      failFast: true,
    });

    assert.strictEqual(snapshot.state, 'FAILED');
    assert.strictEqual(snapshot.pending, 1);
    assert.strictEqual(snapshot.failed, 1);
  });

  test('selectRelevantFailedJobs hides E2E Required when shard failures exist and respects maxJobs', () => {
    const withShards = selectRelevantFailedJobs([
      { name: 'E2E Required' },
      { name: 'E2E Tests (Shard 2/20)' },
      { name: 'E2E Tests (Shard 5/20)' },
    ]);

    assert.deepStrictEqual(
      withShards.map((job) => job.name),
      ['E2E Tests (Shard 2/20)', 'E2E Tests (Shard 5/20)']
    );

    const onlyAggregator = selectRelevantFailedJobs([{ name: 'E2E Required' }]);

    assert.deepStrictEqual(
      onlyAggregator.map((job) => job.name),
      ['E2E Required']
    );

    const capped = selectRelevantFailedJobs(
      [{ name: 'Job 1' }, { name: 'Job 2' }, { name: 'Job 3' }],
      2
    );

    assert.strictEqual(capped.length, 2);
  });

  test('distillJobLog strips prefixes, keeps multiple failures, and trims post-job cleanup', () => {
    const rawLog = [
      'Job\tStep\t2026-12-02T20:00:00Z ##[command]npm test',
      'Job\tStep\t2026-12-02T20:00:01Z \u001b[31mFAIL\u001b[39m src/a.test.ts',
      'Job\tStep\t2026-12-02T20:00:02Z   × first failure',
      'Job\tStep\t2026-12-02T20:00:03Z   × second failure',
      'Job\tStep\t2026-12-02T20:00:04Z ##[error]Process completed with exit code 1.',
      'Job\tPost\t2026-12-02T20:00:05Z Post job cleanup.',
      'Job\tPost\t2026-12-02T20:00:06Z Uploading artifact: report',
    ].join('\n');

    const distilled = distillJobLog(rawLog, 50);

    assert.strictEqual(distilled.truncatedCount, 0);
    assert.ok(distilled.text.includes('FAIL src/a.test.ts'));
    assert.ok(distilled.text.includes('× first failure'));
    assert.ok(distilled.text.includes('× second failure'));
    assert.ok(!distilled.text.includes('Post job cleanup.'));
    assert.ok(!distilled.text.includes('2026-12-02T'));
  });

  test('distillJobLog keeps trailing stack context when no ##[error] anchor exists', () => {
    const rawLog = [
      '##[command]npx vitest run',
      'FAIL src/foo.test.ts',
      'AssertionError: expected 1 to be 2',
      'Expected: 2',
      'Received: 1',
    ].join('\n');

    const distilled = distillJobLog(rawLog, 50);

    assert.ok(distilled.text.includes('Expected: 2'));
    assert.ok(distilled.text.includes('Received: 1'));
  });

  test('distillJobLog enforces exact maxLines and truncatedCount for 25, 10, and 1', () => {
    const lines = Array.from({ length: 60 }, (_, idx) => `log line ${idx + 1}`);
    lines.push('##[error]Process completed with exit code 1.');
    const rawLog = lines.join('\n');

    const capped25 = distillJobLog(rawLog, 25);

    assert.strictEqual(capped25.lines.length, 25);
    assert.strictEqual(capped25.truncatedCount, 61 - 24);
    assert.ok(capped25.text.includes('(+37 Zeilen gekürzt)'));

    const capped10 = distillJobLog(rawLog, 10);

    assert.strictEqual(capped10.lines.length, 10);
    assert.strictEqual(capped10.truncatedCount, 61 - 9);
    assert.ok(capped10.text.includes('(+52 Zeilen gekürzt)'));

    const capped1 = distillJobLog(rawLog, 1);

    assert.strictEqual(capped1.lines.length, 1);
    assert.strictEqual(capped1.truncatedCount, 60);
    assert.strictEqual(capped1.text, '##[error]Process completed with exit code 1.');
  });
});
