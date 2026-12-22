// The checks code makes by itself, and the arithmetic they rest on.
//   node --test test/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { valueOf, equation, lastValue } from '../util/arith.mjs';
import { falseEquations, structureIssues, withIssues } from '../util/codeChecks.mjs';

const v = (math) => valueOf(math)?.toString() ?? null;

test('arithmetic is exact, and anything else is not read', () => {
  assert.equal(v('0.1+0.2'), '0.3');
  assert.equal(v('-15\\frac{1}{4}+6\\times 3\\frac{1}{2}'), '5.75');
  assert.equal(v('\\left(-\\frac35+0.25\\right)\\div(-0.5)'), '0.7');
  assert.equal(v('−1.2 − 0.45'), '-1.65');
  assert.equal(v('\\dfrac{1}{3}'), '1/3');
  for (const math of ['2x+3', '3^2', '\\sqrt{4}', '2(3)', '1,000', '5/0', 'x > -3', '']) assert.equal(v(math), null, math);
  assert.equal(equation('2+3=5=4+1').length, 3);
  assert.equal(equation('2x=6'), null);
  assert.equal(lastValue('From $-15\\frac14-21=-36\\frac14$, it ends at $-36\\frac{1}{4}$ feet.').toString(), '-36.25');
  assert.equal(lastValue('Then $\\frac{5}{2}x=\\frac{13}{2}$'), null);
});

const spot = (steps, finalOutcome) => ({
  content: { facilitate: { type: 'INCORRECT_WORKED_EXAMPLES', examples: [{ prompt: 'Evaluate $(-0.7+0.15)\\div(-0.5)$', steps, finalOutcome }] } },
});

test('a wrong calculation is reported, except on the line meant to be wrong or quoting it', () => {
  const activity = spot([
    { step: 1, text: '$-0.7+0.15=-0.35$', annotation: { kind: 'CORRECT', text: 'Combined' } },
    { step: 2, text: '$-0.55\\div(-0.5)=-0.55\\times 0.5$', annotation: { kind: 'ERROR', text: 'Swapped' } },
    { step: 3, text: '$-0.55\\times 0.5=-0.275$', annotation: { kind: 'NONE', text: '' } },
  ], '$-0.275$');
  activity.content.discussion = { questions: [{ question: 'A student writes $-0.55\\div(-0.5)=-0.55\\times 0.5$. Why?', answer: 'Because $-0.55\\div(-0.5)=1.1$.' }] };
  const issues = falseEquations('activity', activity);
  assert.deepEqual(issues.map((i) => i.rowId), ['content.facilitate.examples[0].steps[0].text']);
  assert.match(issues[0].why, /-0.55/);
});

test('Spot the Slip labels and outcome must agree with the steps', () => {
  const issues = structureIssues(spot([
    { step: 1, text: '$-0.7+0.15=-0.55$', annotation: { kind: 'CORRECT' } },
    { step: 2, text: '$-0.55\\times 0.5$', annotation: { kind: 'ERROR' } },
    { step: 3, text: '$-0.275$', annotation: { kind: 'ERROR' } },
  ], '$1.1$'));
  assert.deepEqual(issues.map((i) => i.rowId), [
    'content.facilitate.examples[0].steps[2].annotation.kind',
    'content.facilitate.examples[0].finalOutcome',
  ]);
  // A distance below sea level may be named without its sign.
  assert.deepEqual(structureIssues(spot([{ step: 1, text: '$-15\\frac14-21=-36\\frac14$', annotation: { kind: 'ERROR' } }],
    'The work ends at $36\\frac{1}{4}$ feet below sea level.')), []);
});

test('only the first step of an incorrect strategy is highlighted ERROR, and none of a correct one', () => {
  const issues = structureIssues({ content: { facilitate: { type: 'COMPARE_THE_THINKING', strategies: [
    { verdict: 'CORRECT', steps: [{ step: 1, text: 'a', highlight: 'ERROR' }] },
    { verdict: 'INCORRECT', steps: [{ step: 1, text: 'a', highlight: 'ERROR' }, { step: 2, text: 'b', highlight: null }, { step: 3, text: 'c', highlight: 'ERROR' }] },
  ] } } });
  assert.deepEqual(issues.map((i) => i.rowId), ['content.facilitate.strategies[0].steps[0].highlight', 'content.facilitate.strategies[1].steps[2].highlight']);
});

test('one issue per value, with every reason', () => {
  const merged = withIssues([{ rowId: 'a', why: 'model' }], [{ rowId: 'a', why: 'code' }, { rowId: 'b', why: 'code' }, { rowId: 'a', why: 'code' }]);
  assert.deepEqual(merged, [{ rowId: 'a', why: 'model\ncode' }, { rowId: 'b', why: 'code' }]);
});
