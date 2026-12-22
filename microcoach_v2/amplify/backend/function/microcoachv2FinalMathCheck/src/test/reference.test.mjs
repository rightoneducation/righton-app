// What the blind reference sees, and which written row it compares against.
//   node --test test/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isExpression, situationOf, activityReferenceParts, statedValue, states, referenceIssues } from '../util/reference.mjs';
import { valueOf } from '../util/arith.mjs';

const misconception = { title: 'Kept final sign negative', description: 'The final sign stayed negative.' };
const withExample = (example) => ({
  templateId: 'spot-the-slip',
  content: { facilitate: { type: 'INCORRECT_WORKED_EXAMPLES', examples: [{ steps: [], ...example }] } },
});

test('a lone quantity is not an expression; values joined by an operator are', () => {
  for (const q of ['6', '-18', '15\\frac{1}{4}', '\\left(-0.5\\right)', '2\\frac{1}{2}^\\circ\\mathrm{F}']) assert.equal(isExpression(q), false, q);
  for (const e of ['7\\frac{1}{4} + 2\\frac{1}{2} \\times 3', '-0.35\\div\\left(-0.5\\right)', '-9.40 + 2.50 \\times 4']) assert.equal(isExpression(e), true, e);
});

test('a question-type problem leaves the story whole and has no written expression', () => {
  const example = {
    problem: 'Find his elevation after $6$ hours',
    prompt: 'A hiker starts at $-15\\frac{1}{4}$ feet relative to sea level. For $6$ hours, he climbs at $3\\frac{1}{2}$ feet per hour. Find his elevation after $6$ hours',
  };
  assert.equal(situationOf(example), example.prompt);
  const [part] = activityReferenceParts(withExample(example), misconception);
  assert.equal(part.writtenRow ?? null, null);
});

test('a word prompt with no problem expression has no written expression', () => {
  const example = {
    problem: 'Find the final account balance after the deposits',
    prompt: 'A checking account starts at $-9.40$. Then $2.50$ is deposited each week for $4$ weeks. Find the final account balance after the deposits.',
  };
  const [part] = activityReferenceParts(withExample(example), misconception);
  assert.equal(part.writtenRow ?? null, null);
});

test('an expression problem is still stripped from the story and compared', () => {
  const example = {
    problem: '$7\\frac{1}{4} + 2\\frac{1}{2} \\times 3$',
    prompt: 'A hiker starts at $7\\frac{1}{4}$ feet below sea level and climbs for $3$ hours at a rate of $2\\frac{1}{2}$ feet per hour. Find the hiker\'s elevation after $3$ hours: $7\\frac{1}{4} + 2\\frac{1}{2} \\times 3$',
  };
  assert.ok(!situationOf(example).includes('\\times'));
  const [part] = activityReferenceParts(withExample(example), misconception);
  assert.equal(part.writtenRow, 'content.facilitate.examples[0].problem');
});

test('units inside the math do not stop a value being read', () => {
  const text = '$2\\frac{1}{2}^\\circ\\mathrm{F}$ below zero.';
  assert.equal(String(statedValue(text)), String(valueOf('5/2')));
  assert.equal(states(statedValue(text), text, valueOf('-(2+1/2)')), true);
  assert.equal(String(statedValue('$-6\\frac{1}{2}^{\\circ}\\text{F}$')), String(valueOf('-13/2')));
});

test('work that differs from the reference\'s mistake is listed to confirm, not raised as an issue', () => {
  const activity = withExample({
    problem: '$\\left(-1.2+0.35\\right)\\div(-0.5)$',
    prompt: 'Evaluate the expression: $\\left(-1.2+0.35\\right)\\div(-0.5)$',
    steps: [
      { step: 1, text: '$-1.2+0.35=-0.85$', annotation: { kind: 'CORRECT', text: '' } },
      { step: 2, text: '$-0.85\\div(-0.5)=-0.85\\times0.5$', annotation: { kind: 'ERROR', text: '' } },
      { step: 3, text: '$-0.85\\times0.5=-0.425$', annotation: null },
    ],
  });
  const [part] = activityReferenceParts(activity, { title: 'Multiplied by the divisor', description: 'Multiplies by 0.5 instead of dividing by -0.5.' });
  const ref = { expression: '(-1.2+0.35)/(-0.5)', correct: '1.7', mistakeApplies: true, mistake: [{ work: '-0.85*(-0.5)', value: '0.425' }], mistakeAnswer: '0.425' };
  const { issues, reference } = referenceIssues(activity, part, ref);
  assert.equal(issues.length, 0);
  assert.equal(reference.toConfirm.length, 1);
  assert.match(reference.toConfirm[0], /reaches -0\.425|reaches -17\/40/);
});
