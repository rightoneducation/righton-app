/**
 * The checks code makes by itself, so they are made every time: they don't
 * depend on the reviewer noticing. Each returns issues in the check's shape,
 * { rowId, rowLabel, text, why }.
 *
 *   falseEquations    a worked calculation that is wrong, outside the lines
 *                     meant to be wrong
 *   structureIssues   Spot the Slip and Compare the Thinking: the labels and
 *                     the outcome agree with the work
 *   referenceIssues   (reference.mjs) the blind reference, compared with the
 *                     problem, the work and the answers
 *   givenAwayIssues   (givenAway.mjs) a problem that contains the wrong work
 */
import { rowsOf, rowLabel } from './rows.mjs';
import { equation, mathParts, lastValue, partValue } from './arith.mjs';

export const isWrong = (line) => line?.status === 'INCORRECT'
  || line?.annotation?.kind === 'ERROR'
  || line?.highlight === 'ERROR';

const LINE_KEYS = ['steps', 'work', 'workSummary'];

/** "a.b[1].c" → the value there, or undefined. */
export function getAt(obj, path) {
  return [...String(path).matchAll(/([^.[\]]+)|\[(\d+)\]/g)]
    .map(([, name, index]) => (index != null ? Number(index) : name))
    .reduce((node, key) => (node == null ? undefined : node[key]), obj);
}

const issueAt = (item, rowId, why) => ({ rowId, rowLabel: rowLabel(rowId), text: String(getAt(item, rowId) ?? ''), why });

/** The examples and strategies of an activity: [{ path, part, lines, lineKey }]. */
export function parts(activity) {
  const f = activity?.content?.facilitate ?? {};
  const out = [];
  (Array.isArray(f.examples) ? f.examples : []).forEach((part, n) => {
    const lineKey = LINE_KEYS.find((key) => Array.isArray(part?.[key]));
    out.push({ path: `content.facilitate.examples[${n}]`, part, lineKey, lines: lineKey ? part[lineKey] : [] });
  });
  (Array.isArray(f.strategies) ? f.strategies : []).forEach((part, n) => {
    out.push({ path: `content.facilitate.strategies[${n}]`, part, lineKey: 'steps', lines: Array.isArray(part?.steps) ? part.steps : [] });
  });
  return out;
}

// Text that states mistaken or arguable math by design.
const BY_DESIGN = {
  misconception: /(^|\.)(title|description|explanation)$/,
  activity: /(^|\.)(claim|watchFor|tryAsking)$/,
};

/** Paths in an item whose math is meant to be wrong: the wrong lines, a SUPPORT argument. */
function wrongPaths(kind, item) {
  if (kind !== 'activity') return [];
  const paths = parts(item).flatMap(({ path, lines, lineKey }) => lines
    .map((line, k) => (isWrong(line) ? `${path}.${lineKey}[${k}]` : null))
    .filter(Boolean));
  (item?.content?.facilitate?.arguments ?? []).forEach((a, n) => {
    if (a?.stance === 'SUPPORT') paths.push(`content.facilitate.arguments[${n}]`);
  });
  return paths;
}

const squash = (text) => String(text ?? '').replace(/\s+/g, '');

/**
 * A worked calculation that doesn't hold, anywhere it isn't meant to be wrong.
 * One that quotes the wrong work ("If a student says ...") is left alone: its
 * wrong side is on a line the activity marks as wrong.
 */
export function falseEquations(kind, item) {
  const wrong = wrongPaths(kind, item);
  const wrongText = wrong.map((p) => squash(getAt(item, p)?.text ?? JSON.stringify(getAt(item, p) ?? '')));
  const issues = [];
  rowsOf(item).forEach(({ rowId, text }) => {
    if (BY_DESIGN[kind]?.test(rowId) || wrong.some((p) => rowId === p || rowId.startsWith(`${p}.`))) return;
    for (const math of mathParts(text)) {
      const sides = equation(math);
      if (!sides) continue;
      const bad = sides.findIndex((s) => !s.value.equals(sides[0].value));
      if (bad > 0 && !wrongText.some((t) => t.includes(squash(sides[bad].side)))) {
        issues.push(issueAt(item, rowId, `$${math}$ does not hold: $${sides[0].side}$ is ${sides[0].value}, but $${sides[bad].side}$ is ${sides[bad].value}.`));
        return;
      }
    }
  });
  return issues;
}

/** Spot the Slip and Compare the Thinking: labels and outcomes that disagree with the work. */
export function structureIssues(activity) {
  const issues = [];
  const type = activity?.content?.facilitate?.type;
  if (type === 'INCORRECT_WORKED_EXAMPLES') {
    parts(activity).forEach(({ path, part, lines }) => {
      const first = lines.findIndex((s) => s?.annotation?.kind === 'ERROR');
      lines.forEach((s, k) => {
        if (k > first && first >= 0 && s?.annotation?.kind === 'ERROR') {
          issues.push(issueAt(activity, `${path}.steps[${k}].annotation.kind`,
            `Only the first invalid step is labelled ERROR: step ${s.step ?? k + 1} carries the slip forward, so it should be labelled NONE.`));
        }
      });
      const last = lastValue(lines[lines.length - 1]?.text);
      const outcome = mathParts(part?.finalOutcome).map(partValue).filter(Boolean);
      if (last && outcome.length && !outcome.some((v) => v.equals(last) || v.equals(last.neg()))) {
        issues.push(issueAt(activity, `${path}.finalOutcome`,
          `The steps end at ${last}, but the final outcome gives ${outcome[outcome.length - 1]}. The final outcome should be where the worked steps arrive.`));
      }
    });
  }
  if (type === 'COMPARE_THE_THINKING') {
    parts(activity).forEach(({ path, part, lines }) => {
      const errors = lines.map((s, k) => (s?.highlight === 'ERROR' ? k : -1)).filter((k) => k >= 0);
      if (part?.verdict !== 'INCORRECT') {
        errors.forEach((k) => issues.push(issueAt(activity, `${path}.steps[${k}].highlight`,
          `This strategy is marked ${part?.verdict ?? 'not incorrect'}, so none of its steps should be highlighted ERROR.`)));
      } else {
        errors.slice(1).forEach((k) => issues.push(issueAt(activity, `${path}.steps[${k}].highlight`,
          `Only the first invalid step is highlighted ERROR; step ${lines[k]?.step ?? k + 1} follows from it.`)));
      }
    });
  }
  return issues;
}

/** `extra` added to `issues`, one per value: a value already flagged gets the extra reason too. */
export function withIssues(issues, extra) {
  const out = issues.map((issue) => ({ ...issue }));
  for (const issue of extra) {
    const same = out.find((x) => x.rowId === issue.rowId);
    if (!same) out.push(issue);
    else if (!same.why.includes(issue.why)) same.why = `${same.why}\n${issue.why}`;
  }
  return out;
}
