/**
 * The math check's two prompts. Both state a method, never a list of past errors.
 *
 *   referencePromptFor  one problem, worked out blind: the situation and the
 *                       misconception only, never the material's work or answers
 *   narrowPromptFor     yes/no questions about the values that need judgement,
 *                       each about one value, with code having decided what
 *                       each value is for (statements.mjs)
 *
 * Background: ~/Desktop/claudemds/math-check-reliability-research.md.
 */
import { WRONG_ON_PURPOSE } from './statements.mjs';

/**
 * @param situation      the problem as a student is given it, without the material's expression
 * @param misconception  { title, description }
 */
export const referencePromptFor = ({ situation, misconception }) => `
You are working out one math problem from scratch. Nobody's work on it is shown to you.

## The problem
${situation}

## A misconception some students have
${misconception.title}: ${misconception.description}

## What to do
1. expression: the single calculation that answers the problem, set up exactly as the situation means it. A position below zero or below sea level, a loss, a debt or a decrease is negative.
2. correct: the value of that calculation.
3. mistake: carry out this misconception's mistake on this problem's own numbers, step by step, the way a student who has it would. mistakeAnswer is where those steps end. Set mistakeApplies to false, with no steps, only when this mistake cannot be made on this problem.

## How to write numbers
expression, correct, each step's value and mistakeAnswer are compared by a program, so write them as plain arithmetic: integers, decimals and fractions a/b, a mixed number in brackets as (15+1/4) and its negative as -(15+1/4), * for times, / for divide, brackets where needed. No units, no words, no LaTeX. In a step, work is the calculation and value is its result. Write "none" for correct or mistakeAnswer when the answer is not a single number.
`.trim();

/**
 * @param what       what the material is, in a few words
 * @param focus      the misconception, the answers students chose, and their questions (misconceptionFocus)
 * @param material   the material as text (activityParts), or '' when the statements carry it
 * @param statements [{ ask }], from statements.mjs
 */
export const narrowPromptFor = ({ what, focus, material, statements }) => `
You are a mathematics reviewer giving generated teaching material its last check before a teacher uses it. The material is ${what}.

## The misconception it is written for
${focus}
${material ? `
## The material
${material}
` : ''}
## How to judge
Each statement below is one question about one value. Answer each on its own: work it out from the problem, the work as written, and the reference where one is given, before you decide.
- holds is true when you have checked it and it is right.
- holds is false when you can show what is wrong: a number, sign, operation or direction that is wrong; a description that does not match the work as it is written; a rule stated more generally than it is true; a label that does not fit what it labels.
- Work marked as the student's error is wrong on purpose. It is checked separately; never count it as a failure. Judge only what each statement asks.${material.includes(`### ${WRONG_ON_PURPOSE}`) ? `
- Other text, such as the steps for running the activity, may quote or retell the work listed under "${WRONG_ON_PURPOSE}", to show it to students. That quoted work is wrong on purpose too: never fail a statement because the quoted work is wrong. Fail it only when the quote does not match that work as written there (a different number, sign or step), or when the text presents that work as correct.` : ''}
- Judge each value on its own. A statement that is right in itself holds even when a value it relies on is wrong elsewhere: that other value is the one that fails.
- Counts, percentages and confidence figures from the class's responses are not all shown here. Never fail a statement only because such a figure is not shown; fail it only when it contradicts a figure that is.
- Wording, style and teaching choices never make a statement fail.
- why: when holds is false, one or two sentences a teacher can act on, saying what is wrong and what is right. Empty when it holds.

## The statements
${statements.map((s, n) => `- s${n}: ${s.ask}`).join('\n')}
`.trim();
