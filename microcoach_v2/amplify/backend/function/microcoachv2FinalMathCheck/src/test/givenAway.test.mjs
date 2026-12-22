// Problems that hand students the wrong work.
//   node --test test/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { givenAwayIssues } from '../util/givenAway.mjs';

const withExample = (example) => ({ content: { facilitate: { examples: [example] } } });

test('a problem containing the step marked wrong is reported once', () => {
  const issues = givenAwayIssues(withExample({
    problem: '$2\\frac{1}{2} + 7 = 9\\frac{1}{2}$',
    prompt: 'Find the elevation: $2\\frac{1}{2}+7 = 9\\frac{1}{2}$',
    workSummary: [
      { text: 'Rise $7$ feet.', status: 'CORRECT' },
      { text: 'Add: $2\\frac{1}{2} + 7 = 9\\frac{1}{2}$.', status: 'INCORRECT' },
    ],
  }));
  assert.deepEqual(issues.map((i) => i.rowId), ['content.facilitate.examples[0].prompt']);
  assert.equal(issues[0].rowLabel, 'Example 1 › Prompt');
});

test('the correct expression to evaluate is not reported', () => {
  assert.deepEqual(givenAwayIssues(withExample({
    problem: '$-8+5\\times 2$',
    prompt: 'Find the elevation: $-8+5\\times 2$',
    steps: [
      { text: '$5\\times 2=10$', annotation: { kind: 'CORRECT' } },
      { text: '$-8-10=-18$', annotation: { kind: 'ERROR' } },
    ],
  })), []);
});

test('an equation to solve may appear in both', () => {
  assert.deepEqual(givenAwayIssues(withExample({
    prompt: 'Solve $2x = 6$',
    work: [{ text: '$2x = 6$ gives $x = 12$', status: 'INCORRECT' }],
  })), []);
});

test('compared strategies share one problem, and other activities pass through', () => {
  const activity = {
    content: {
      facilitate: {
        problem: 'Evaluate $3-5 = 2$',
        strategies: [{ steps: [{ text: '$3-5=2$', highlight: 'ERROR' }] }],
      },
    },
  };
  assert.deepEqual(givenAwayIssues(activity).map((i) => i.rowId), ['content.facilitate.problem']);
  assert.deepEqual(givenAwayIssues({ content: { facilitate: { claim: 'x' } } }), []);
  assert.deepEqual(givenAwayIssues({}), []);
});
