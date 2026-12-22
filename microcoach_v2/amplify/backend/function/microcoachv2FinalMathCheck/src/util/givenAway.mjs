/**
 * Problems that hand students the wrong work: the calculation on a line the
 * activity itself marks as wrong also appears in the problem statement. Found
 * by comparing text, not by the model, so it is caught every time.
 *
 * Only a worked calculation counts (numbers, no variables, with an equals
 * sign). An equation in x can belong to both, when the problem is to solve it;
 * those are left to the reviewer.
 */
import { rowLabel } from './rows.mjs';

const squash = (text) => String(text ?? '').replace(/\s+/g, '');

const isWrong = (line) => line?.status === 'INCORRECT'
  || line?.annotation?.kind === 'ERROR'
  || line?.highlight === 'ERROR';

/** The worked calculations in a line: its $...$ parts with an equals sign and no variable. */
function calculations(text) {
  return [...String(text ?? '').matchAll(/\$([^$]+)\$/g)]
    .map(([, math]) => math)
    .filter((math) => math.includes('=') && !/[a-z]/i.test(math.replace(/\\[a-z]+/gi, '')));
}

/** The issue for one problem, or null. `holder` has its prompt and/or problem. */
function issueFor(holder, path, lines) {
  const wrong = lines.filter(isWrong).flatMap((line) => calculations(line.text));
  for (const key of ['prompt', 'problem']) {
    const found = wrong.find((math) => squash(holder?.[key]).includes(squash(math)));
    if (found) {
      const rowId = `${path}${key}`;
      return {
        rowId,
        rowLabel: rowLabel(rowId),
        text: holder[key],
        why: `The problem gives students the incorrect work: $${found}$ is the step marked as wrong. Wherever the problem is stated, it should give only the situation or the expression to work out.`,
      };
    }
  }
  return null;
}

/** [{ rowId, rowLabel, text, why }] for an activity: at most one per problem. */
export function givenAwayIssues(activity) {
  const f = activity?.content?.facilitate ?? {};
  const examples = Array.isArray(f.examples) ? f.examples : [];
  const strategies = Array.isArray(f.strategies) ? f.strategies : [];
  return [
    ...examples.map((example, n) => issueFor(
      example,
      `content.facilitate.examples[${n}].`,
      [example?.steps, example?.work, example?.workSummary].flatMap((lines) => lines ?? []),
    )),
    issueFor(f, 'content.facilitate.', strategies.flatMap((s) => s?.steps ?? [])),
  ].filter(Boolean);
}
