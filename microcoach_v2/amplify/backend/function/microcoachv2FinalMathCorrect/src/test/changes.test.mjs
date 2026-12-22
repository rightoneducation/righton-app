// Which values a correction may change, and how its answer is applied.
//   node --test test/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { changeableRows, readChanges, mergeIssues } from '../util/changes.mjs';

const activity = {
  templateId: 'spot-the-slip',
  activityType: 'INCORRECT_WORKED_EXAMPLES',
  targets: 'Signs',
  durationMinutes: 12,
  content: {
    durations: { facilitate: '9 min' },
    howToRun: [{ title: 'Present', body: 'Show it.', groupings: ['PAIRS'] }],
    facilitate: {
      type: 'INCORRECT_WORKED_EXAMPLES',
      examples: [{
        prompt: 'Evaluate $1+1$',
        steps: [{ step: 1, text: '$1+1=3$', annotation: { kind: 'ERROR', text: 'Added wrong' } }],
        finalOutcome: '$3$',
      }],
    },
  },
};
const ex = 'content.facilitate.examples[0]';
const ids = (rows) => rows.map((r) => r.rowId);

test('an example can be reworked, but not its labels, numbers or structure', () => {
  assert.deepEqual(ids(changeableRows('activity', activity, [])), [
    'targets', 'content.howToRun[0].body', `${ex}.prompt`, `${ex}.steps[0].text`, `${ex}.steps[0].annotation.text`, `${ex}.finalOutcome`,
  ]);
});

test('a flagged label can be changed', () => {
  assert.ok(ids(changeableRows('activity', activity, [`${ex}.steps[0].annotation.kind`])).includes(`${ex}.steps[0].annotation.kind`));
});

test('a misconception\'s own text can change; standards and counts cannot', () => {
  const m = {
    title: 'T', description: 'What went wrong', ccssStandard: '7.NS.3', studentCount: 9,
    graphStandard: { description: 'the standard' },
    wrongAnswers: [{ questionNumber: 2, letter: 'D', check: 'c', explanation: 'e' }],
    instructionalNeed: { text: 'n', teacherRole: 'questioning', evidenceUsed: ['Q2D'] },
    selectedTemplates: { picks: [{ templateId: 'x', studentsDo: 's' }], considered: [{ templateId: 'y', whyNot: 'w' }] },
  };
  assert.deepEqual(ids(changeableRows('misconception', m, [])), [
    'description', 'wrongAnswers[0].check', 'wrongAnswers[0].explanation', 'instructionalNeed.text',
    'instructionalNeed.evidenceUsed[0]', 'selectedTemplates.picks[0].studentsDo', 'selectedTemplates.considered[0].whyNot',
  ]);
});

test('changes are read together or not at all', () => {
  const rows = changeableRows('activity', activity, []);
  const changes = readChanges(activity, rows, [{ row: 'r3', value: '$1+1=4$' }, { row: 'r5', value: '$4$' }, { row: 'r0', value: 'Signs' }]);
  assert.deepEqual(changes.map((c) => [c.rowId, c.before, c.value]), [
    [`${ex}.steps[0].text`, '$1+1=3$', '$1+1=4$'], [`${ex}.finalOutcome`, '$3$', '$4$'],
  ]);
  assert.throws(() => readChanges(activity, rows, [{ row: 'r5', value: '$4$' }, { row: 'r99', value: 'x' }]), /can't be changed/);
  assert.throws(() => readChanges(activity, rows, [{ row: 'r5', value: ' ' }]), /emptied/);
});

test('a re-check never clears an issue on an item that was not changed', () => {
  const itemKey = (x) => x.item;
  const issueKey = (x) => `${x.item}|${x.rowId}`;
  const old = [{ item: 'a', rowId: '1' }, { item: 'b', rowId: '1', why: 'old' }];
  const fresh = [{ item: 'a', rowId: '2' }, { item: 'b', rowId: '1', why: 'new' }, { item: 'b', rowId: '2' }];
  assert.deepEqual(mergeIssues(old, fresh, new Set(['a']), itemKey, issueKey), [
    { item: 'b', rowId: '1', why: 'old' }, { item: 'a', rowId: '2' }, { item: 'b', rowId: '2' },
  ]);
});

test('rows.mjs is the same file as the check\'s', (t) => {
  const theirs = new URL('../../../microcoachv2FinalMathCheck/src/util/rows.mjs', import.meta.url);
  if (!existsSync(theirs)) return t.skip('not in the repo');
  assert.equal(readFileSync(new URL('../util/rows.mjs', import.meta.url), 'utf8'), readFileSync(theirs, 'utf8'));
  return undefined;
});
