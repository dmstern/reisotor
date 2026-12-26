import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import {
  applyChecklistMatch,
  extractBranchIssueNumbers,
  extractIssueNumbers,
  extractPrChecklistTargets,
  findMatchingChecklistItems,
  formatInspectReminder,
  inspectReferencedIssues,
  parseChecklistItems,
  stripFencedCodeBlocks,
} from './issue-checklist-sync.mjs';

describe('issue-checklist-sync stripFencedCodeBlocks & parseChecklistItems', () => {
  test('parses checked, uppercase X, unchecked, and indented checklist items while ignoring code blocks', () => {
    const body = [
      'Intro',
      '- [ ] **Paket A** – Fundament',
      '  - [x] Subpunkt erledigt',
      '  * [X] Subpunkt gross',
      '```markdown',
      '- [ ] Beispiel in Backtick-Block',
      '```',
      '~~~md',
      '- [ ] Beispiel in Tilde-Block',
      '~~~',
      '+ [ ] Paket B – Migration',
    ].join('\r\n');

    const stripped = stripFencedCodeBlocks(body);
    assert.equal(stripped.split('\n').length, body.split(/\r?\n/).length);
    assert.equal(stripped.includes('Beispiel in Backtick-Block'), false);
    assert.equal(stripped.includes('Beispiel in Tilde-Block'), false);

    const items = parseChecklistItems(body);
    assert.equal(items.length, 4);
    assert.equal(items[0].checked, false);
    assert.equal(items[0].text, '**Paket A** – Fundament');
    assert.equal(items[0].lineIndex, 1);
    assert.equal(items[1].checked, true);
    assert.equal(items[1].indentPrefix, '  - ');
    assert.equal(items[2].checked, true);
    assert.equal(items[3].checked, false);
    assert.equal(items[3].text, 'Paket B – Migration');
    assert.equal(items[3].lineIndex, 10);
  });

  test('does not close a fenced code block early when fence marker has trailing text', () => {
    const body = [
      '- [ ] Echtes Item',
      '```markdown',
      '``` Beispieltext',
      '- [ ] Weiterhin im Block',
      '```',
      '- [ ] Zweites echtes Item',
    ].join('\n');

    const items = parseChecklistItems(body);
    assert.deepEqual(
      items.map((item) => item.text),
      ['Echtes Item', 'Zweites echtes Item']
    );
  });
});

describe('issue-checklist-sync extractIssueNumbers & extractBranchIssueNumbers', () => {
  test('extracts unique positive issue references outside fenced code blocks', () => {
    const text = [
      'Siehe #969 und #507, nochmal #969 und #0.',
      '```md',
      'Part of #999: Beispiel',
      '```',
      'Fixes #1001.',
    ].join('\n');

    assert.deepEqual(extractIssueNumbers(text, { exclude: [507] }), [969, 1001]);
  });

  test('ignores single- and double-backtick inline code spans and hex colors', () => {
    const text =
      'Farbe #123abc und #4040ff, Beispiel `#969`, doppelt ``Part of #507: Paket 1``, echt #998.';

    assert.deepEqual(extractIssueNumbers(text), [998]);
  });

  test('extracts issue numbers from branch names and filters years and semver', () => {
    assert.deepEqual(extractBranchIssueNumbers('feat/issue-969-paket-c'), [969]);
    assert.deepEqual(extractBranchIssueNumbers('refactor/969-accordions'), [969]);
    assert.deepEqual(extractBranchIssueNumbers('fix/507-search'), [507]);
    assert.deepEqual(extractBranchIssueNumbers('feat/#998-overpass'), [998]);
    assert.deepEqual(extractBranchIssueNumbers('chore/2026-cleanup'), []);
    assert.deepEqual(extractBranchIssueNumbers('chore/2026-04-12-cleanup'), []);
    assert.deepEqual(extractBranchIssueNumbers('pr-1024-review-polish'), []);
    assert.deepEqual(extractBranchIssueNumbers('release/v2.6.1'), []);
    assert.deepEqual(extractBranchIssueNumbers('release/v12.34.56'), []);
  });
});

describe('issue-checklist-sync extractPrChecklistTargets', () => {
  test('extracts explicit directives in colon, dash, and parenthesis variants with markdown cleanup', () => {
    const body = [
      'Part of #969: **Paket C**.',
      '- Part of #969 (Paket D)',
      '* Checks #507 – `Paket 1`;',
      'Checklist #507 - Paket 2',
      '```md',
      'Part of #969: Paket Z',
      '```',
      'Beispiel in Fließtext: `Part of #969: Paket E`',
      '- `Part of #969: Paket F`',
    ].join('\n');

    const targets = extractPrChecklistTargets({
      title: 'chore(ui): mehrere Pakete',
      body,
    });

    assert.deepEqual(targets, [
      { issueNumber: 969, matcher: 'Paket C', source: 'directive' },
      { issueNumber: 969, matcher: 'Paket D', source: 'directive' },
      { issueNumber: 507, matcher: 'Paket 1', source: 'directive' },
      { issueNumber: 507, matcher: 'Paket 2', source: 'directive' },
    ]);
  });

  test('extracts natural fallback cluster targets and deduplicates against explicit directives', () => {
    const titleFallback = extractPrChecklistTargets({
      title: 'refactor(ui): Paket C – Akkordeons & Collapsibles (#969)',
      body: 'Teilpaket C von #969:\n- Detail',
    });

    assert.deepEqual(titleFallback, [{ issueNumber: 969, matcher: 'Paket C', source: 'fallback' }]);

    const parenTitleFallback = extractPrChecklistTargets({
      title: 'refactor(ui): Dropdown-Transitionen harmonisieren (#969 Paket D)',
      body: 'Details',
    });

    assert.deepEqual(parenTitleFallback, [
      { issueNumber: 969, matcher: 'Paket D', source: 'fallback' },
    ]);

    const bodyFirstLineFallback = extractPrChecklistTargets({
      title: 'refactor(ui): Akkordeons migrieren',
      body: 'Teilpaket C von #969:\n\nDetails',
    });

    assert.deepEqual(bodyFirstLineFallback, [
      { issueNumber: 969, matcher: 'Paket C', source: 'fallback' },
    ]);

    const deduped = extractPrChecklistTargets({
      title: 'refactor(ui): Paket C – Akkordeons (#969)',
      body: 'Part of #969: Paket C\n\nDetails',
    });

    assert.deepEqual(deduped, [{ issueNumber: 969, matcher: 'Paket C', source: 'directive' }]);
  });

  test('skips markdown headings and HTML comments when finding intro fallback line', () => {
    const targets = extractPrChecklistTargets({
      title: 'refactor(ui): Akkordeons migrieren',
      body: '<!-- template -->\n## Zusammenfassung\n\nTeilpaket C von #969:\n\nDetails',
    });

    assert.deepEqual(targets, [{ issueNumber: 969, matcher: 'Paket C', source: 'fallback' }]);
  });

  test('prefers explicit directives over title fallback heuristics', () => {
    const targets = extractPrChecklistTargets({
      title: 'refactor(ui): Paket C – Akkordeons (#969)',
      body: 'Part of #969: Paket D\n\nDetails',
    });

    assert.deepEqual(targets, [{ issueNumber: 969, matcher: 'Paket D', source: 'directive' }]);
  });

  test('ignores ambiguous multi-issue fallback lines and inline code in PR titles', () => {
    const multiIssue = extractPrChecklistTargets({
      title: 'feat(ui): Paket C (#969, vgl. #507)',
      body: 'Details',
    });
    const codeInTitle = extractPrChecklistTargets({
      title: 'chore(workflow): `Part of #969: Paket C` unterstützen',
      body: 'Details',
    });

    assert.deepEqual(multiIssue, []);
    assert.deepEqual(codeInTitle, []);
  });

  test('ignores inline code examples in first body line during fallback detection', () => {
    const targets = extractPrChecklistTargets({
      title: 'chore(workflow): Checklisten-Sync',
      body: 'Unterstützt z. B. `Part of #969: Paket C` für Cluster-Issues.',
    });

    assert.deepEqual(targets, []);
  });

  test('does not match German prose words after Paket keyword', () => {
    const targets = extractPrChecklistTargets({
      title: 'fix(ui): Paket in #969 korrigieren',
      body: 'Dieses Paket wurde angepasst (#969).',
    });

    assert.deepEqual(targets, []);
  });
});

describe('issue-checklist-sync findMatchingChecklistItems & applyChecklistMatch', () => {
  test('updates exactly one match, preserves CRLF, appends PR ref once, and leaves other lines intact', () => {
    const body = [
      '## Pakete',
      '- [x] **Paket A** – Fundament (#1004)',
      '- [ ] **Paket B** – Migration  ',
      '- [ ] **Paket C** – Akkordeons',
    ].join('\r\n');

    const result = applyChecklistMatch(body, 'Paket B', { prNumber: 1008 });
    assert.equal(result.status, 'updated');
    assert.equal(result.remainingUnchecked, 1);

    const expected = [
      '## Pakete',
      '- [x] **Paket A** – Fundament (#1004)',
      '- [x] **Paket B** – Migration (#1008)  ',
      '- [ ] **Paket C** – Akkordeons',
    ].join('\r\n');

    assert.equal(result.body, expected);

    const secondPass = applyChecklistMatch(result.body, 'Paket B', { prNumber: 1008 });
    assert.equal(secondPass.status, 'already_checked');
  });

  test('does not duplicate PR reference when already present on the line', () => {
    const body = '- [ ] **Paket C** – Akkordeons (#1011)';
    const result = applyChecklistMatch(body, 'Paket C', { prNumber: 1011 });

    assert.equal(result.status, 'updated');
    assert.equal(result.updatedLine, '- [x] **Paket C** – Akkordeons (#1011)');
  });

  test('accepts #-prefixed prNumber strings and enforces word boundary on existing PR ref', () => {
    const body = '- [ ] **Paket C** – Akkordeons (#1008a)';
    const result = applyChecklistMatch(body, 'Paket C', { prNumber: '#1008' });

    assert.equal(result.status, 'updated');
    assert.equal(result.updatedLine, '- [x] **Paket C** – Akkordeons (#1008a) (#1008)');
  });

  test('enforces word/token boundaries so Paket 1 does not match Paket 10 and Paket C does not match Paket C2', () => {
    const body = [
      '- [ ] **Paket 10** – Später',
      '- [ ] **Paket C2** – Alternative',
      '- [ ] **Paket 1** – Basis',
    ].join('\n');

    const paket1Result = applyChecklistMatch(body, 'Paket 1');
    assert.equal(paket1Result.status, 'updated');
    assert.equal(paket1Result.item.text, '**Paket 1** – Basis');

    const paketCResult = applyChecklistMatch(body, 'Paket C');
    assert.equal(paketCResult.status, 'not_found');
  });

  test('reports ambiguous when multiple unchecked items match', () => {
    const body = ['- [ ] **Paket C** – Teil 1', '- [ ] **Paket C** – Teil 2'].join('\n');

    const result = applyChecklistMatch(body, 'Paket C');
    assert.equal(result.status, 'ambiguous');
    assert.equal(result.matches.length, 2);
  });

  test('matches sub-issue checklist items and ignores dependency wording', () => {
    const items = parseChecklistItems(
      [
        '- [ ] #998 — **Paket 1 (Backend):** Overpass-Suche',
        '- [ ] **Paket 2** (#999)',
        '- [ ] Abhängig von #694 (setzt vereinfachte Budget-Logik voraus).',
        '- [ ] Depends on #998',
        '- [ ] Blocked by #998',
        '- [ ] Voraussetzung: #998',
        '- [ ] Nach #998 umsetzen',
        '- [ ] Erst nach Abschluss von #998',
        '- [ ] Suche nach veganen Orten (#998)',
        '- [ ] Filter nach Kategorie (#998)',
      ].join('\n')
    );

    const match998 = findMatchingChecklistItems(items, '#998');
    assert.deepEqual(
      match998.map((item) => item.text),
      [
        '#998 — **Paket 1 (Backend):** Overpass-Suche',
        'Suche nach veganen Orten (#998)',
        'Filter nach Kategorie (#998)',
      ]
    );

    const match999 = findMatchingChecklistItems(items, '#999');
    assert.equal(match999.length, 1);
    assert.equal(match999[0].text, '**Paket 2** (#999)');

    const match694 = findMatchingChecklistItems(items, '#694');
    assert.equal(match694.length, 0);
  });
});

describe('issue-checklist-sync inspectReferencedIssues & formatInspectReminder', () => {
  test('reports inline unchecked items and one-level parent issue matches while skipping PRs and missing issues', () => {
    const fixtures = {
      507: {
        number: 507,
        title: 'Epic Ortssuche',
        body: ['- [ ] #998 — Paket 1 Backend', '- [x] #997 — Vorarbeit'].join('\n'),
      },
      998: {
        number: 998,
        title: 'Backend Overpass (#507)',
        body: 'Teil von #507\n- [ ] Tests grün',
      },
      1011: {
        number: 1011,
        title: 'Ein PR',
        body: '- [ ] Ignorieren',
        pull_request: { url: 'https://api.github.com/repos/dmstern/reisotor/pulls/1011' },
      },
    };

    const reports = inspectReferencedIssues({
      issueNumbers: [998, 1011, 4040],
      prNumber: 1200,
      fetcher: (issueNumber) => fixtures[issueNumber] ?? null,
    });

    assert.equal(reports.length, 1);
    assert.equal(reports[0].issueNumber, 998);
    assert.equal(reports[0].uncheckedItems.length, 1);
    assert.equal(reports[0].parentMatches.length, 1);
    assert.equal(reports[0].parentMatches[0].parentNumber, 507);

    const reminder = formatInspectReminder(reports);
    assert.match(reminder, /Issue #998 hat 1 offene Checklisten-Punkt/);
    assert.match(reminder, /Part of #998: <Paket\/Stichwort>/);
    assert.match(reminder, /Eltern-Issue #507 enthält offenen Checklisten-Punkt für #998/);
  });

  test('returns empty string when there are no reports', () => {
    assert.equal(formatInspectReminder([]), '');
  });

  test('skips closed issues and closed parent issues', () => {
    const fixtures = {
      500: {
        number: 500,
        state: 'closed',
        title: 'Closed Parent',
        body: '- [ ] #998 — Paket 1',
      },
      998: {
        number: 998,
        state: 'open',
        title: 'Open Sub (#500)',
        body: 'Teil von #500',
      },
      999: {
        number: 999,
        state: 'closed',
        title: 'Closed Issue',
        body: '- [ ] Offener Punkt',
      },
    };

    const reports = inspectReferencedIssues({
      issueNumbers: [998, 999],
      fetcher: (issueNumber) => fixtures[issueNumber] ?? null,
    });

    assert.deepEqual(reports, []);
  });
});
