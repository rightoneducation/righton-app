// What each value is asked, and what the model is shown as wrong on purpose.
//   node --test test/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { misconceptionStatements, activityParts, WRONG_ON_PURPOSE } from '../util/statements.mjs';

test('a wrong answer\'s check is asked as a test of that option, with its wrong working allowed', () => {
  const analysis = {
    wrongAnswers: [{ questionNumber: 3, letter: 'A', check: 'For $36\\frac{1}{4}$, $15\\frac{1}{4}+21=36\\frac{1}{4}$, but the hiker started below sea level.', explanation: 'Adds the magnitudes.' }],
  };
  const check = misconceptionStatements(analysis).find((s) => s.rowId === 'wrongAnswers[0].check');
  assert.match(check.ask, /tests option A, the wrong answer students chose, against Question 3/);
  assert.match(check.ask, /wrong on purpose/);
  assert.doesNotMatch(check.ask, /meant to show the correct working/);
});

const makeYourCase = (verdict) => ({
  templateId: 'make-your-case',
  content: {
    facilitate: {
      type: 'MAKE_YOUR_CASE',
      claim: 'To evaluate $-0.35\\div(-0.5)$, you can multiply by $0.5$.',
      resolution: { verdict, why: '' },
      arguments: [{ stance: 'CHALLENGE', text: 'The reciprocal of $-0.5$ is $-2$.' }],
    },
  },
});

test('a claim that is not true is listed as wrong on purpose', () => {
  for (const verdict of ['FALSE', 'CONDITIONAL']) {
    const material = activityParts(makeYourCase(verdict));
    const list = material.slice(material.indexOf(`### ${WRONG_ON_PURPOSE}`));
    assert.match(list, /The claim students argue about \(resolved [A-Z]+\): To evaluate/, verdict);
  }
});

test('a true claim is not listed as wrong on purpose', () => {
  assert.equal(activityParts(makeYourCase('TRUE')).includes(`### ${WRONG_ON_PURPOSE}`), false);
});
