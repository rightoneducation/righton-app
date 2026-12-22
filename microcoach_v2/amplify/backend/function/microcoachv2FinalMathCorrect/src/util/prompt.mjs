/**
 * The correction prompt. Like the check's, it states a method and carries no
 * examples of past errors.
 */

/**
 * @param context the whole session as text (sessionContext)
 * @param what    what the material is, in a few words
 * @param where   where it sits in the session, e.g. misconceptions[0].activities[1]
 * @param focus   the misconception, the answers students chose, and their questions (misconceptionFocus)
 * @param rows    [{ rowId, text }]: the values that may be changed
 * @param flagged [{ row, why }]: what to fix, as an index into rows, and why it is wrong
 */
export const correctPromptFor = ({ context, what, where, focus, rows, flagged }) => `
You are correcting specific mathematical errors in generated K-12 teaching material before a teacher uses it.

## The whole session, for reference
${context}

## The part you are correcting
It is ${what}. In the session above it is ${where}. An independent reviewer checked it and flagged the values listed at the end; its working is given with each.

## The misconception it must match
${focus}

## Rules
- Fix every flagged problem completely. When one value is wrong, change that value. When the problem runs through an example or strategy, such as student work that shows the wrong mistake, rework all of that example or strategy: the problem statement if needed, every step, the annotations and notes, the slip, the outcome, and anything elsewhere in the material that refers to it.
- Return every value you change, flagged or not, in changes. Only the rows listed below can be changed, and anything you leave out stays exactly as it is, so what you return must agree with what stays.
- Change nothing that the flagged problems do not require. Keep the wording, purpose and length of each value as close to the original as the fix allows.
- Labels (statuses, verdicts, highlights, annotation kinds) stay as they are unless a label itself is flagged, and no step can be added or removed. A reworked example must therefore fit the labels it has: the same number of steps, with the mistake on the step already marked as the error, correct steps before it, and later steps that carry the wrong value forward.
- Keep each value's role. The material deliberately contains incorrect student work and says so itself. Work meant to show an error must still show one, and it must be this misconception's mistake: the reasoning that produces the answer students chose. Carry out the mistake on the linked question yourself and check that it gives that option before you use it. Then make the same mistake with each example's own numbers: an example goes wrong in the same way, and does not have to reach the option's value.
- A problem statement must not contain the student's incorrect work or its result. When the same problem is stated in more than one value, such as problem and prompt, correct all of them.
- Keep the same kind of value: text stays text in the same style, with math written in LaTeX between $...$ as the material does; a label stays one of the labels the material uses for it; a number stays a number.
- Work out the mathematics yourself, then re-read the whole part with your changes in place and check that every value is right and that they all agree.
- If a flagged problem cannot be fixed within these rules, or the reviewer's working is itself wrong, set fixed to false for it, make no change for it, and say why in note.

## The values that can be changed
${rows.map((r, n) => `- r${n} [${r.rowId}]: ${JSON.stringify(r.text)}`).join('\n')}

## The flagged problems
${flagged.map((f, n) => `- v${n}, on r${f.row}: ${f.why}`).join('\n')}
`.trim();
