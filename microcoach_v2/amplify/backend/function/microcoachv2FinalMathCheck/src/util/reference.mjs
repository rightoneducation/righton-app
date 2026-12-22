/**
 * The blind reference: each problem worked out from its situation alone,
 * before any of the material's work or answers is seen, and then compared with
 * what is written, in code.
 *
 * Why blind: a checker that reads the work first tends to agree with it. Solving
 * first, then comparing, is what stops that (see
 * ~/Desktop/claudemds/math-check-reliability-research.md, finding 3).
 *
 * A reference part is one problem to solve:
 *   { id, label, situation, misconception, writtenRow?, compare: [...] }
 * `compare` says which written values to set against the reference once it is
 * back. Code compares them: the model never sees the material's work here.
 */
import { valueOf, mathParts, partValue, lastValue } from './arith.mjs';
import { getAt, parts } from './codeChecks.mjs';
import { rowLabel } from './rows.mjs';

const squash = (text) => String(text ?? '').replace(/\s+/g, '');
const DIRECTION = /\b(below|above|under|depth|deep|sea level|left of|right of)\b/i;

/**
 * Whether a piece of math is an expression (values combined by an operator)
 * rather than one quantity from the story. "6", "-18" and "15\frac{1}{4}" are
 * quantities; "7\frac{1}{4}+2\frac{1}{2}\times3" is an expression. Only an
 * expression can be the calculation the material wrote for a problem.
 */
export function isExpression(math) {
  const s = squash(math).replace(/\\(left|right)/g, '').replace(/^\(?[-\u2212]/, '');
  return /[+\-\u2212*/]|\\times|\\div|\\cdot/.test(s);
}

/** The value a text states: its last plain-arithmetic $...$ part, or the text itself as arithmetic. */
export function statedValue(text) {
  const clean = withoutUnits(text);
  return lastValue(clean) ?? valueOf(clean.trim());
}

/** The text with units written inside its math removed ("2\\frac{1}{2}^\\circ\\mathrm{F}" reads as 2 1/2). */
function withoutUnits(text) {
  const strip = (math) => math
    .replace(/\^\{?\\circ\}?|\\circ|\u00b0/g, '')
    .replace(/\\(mathrm|text|mbox)\{[^}]*\}/g, '')
    .replace(/\\[,;!]/g, '');
  const s = String(text ?? '');
  return s.includes('$') ? s.replace(/\$([^$]+)\$/g, (_, math) => `$${strip(math)}$`) : strip(s);
}

/**
 * Whether `written` (with its text) states `expected`. A text that names a
 * direction in words ("3/4 foot below sea level") may write the size alone.
 */
export function states(written, text, expected) {
  if (!written || !expected) return false;
  return written.equals(expected) || (DIRECTION.test(String(text ?? '')) && written.equals(expected.neg()));
}

/**
 * The situation a student is given, without the expression the material wrote
 * for it, so the reference has to set the calculation up itself. When the
 * problem is the expression alone ("Evaluate: ..."), the expression is the situation.
 */
export function situationOf(example) {
  const prompt = typeof example?.prompt === 'string' ? example.prompt : '';
  const problem = typeof example?.problem === 'string' ? example.problem : '';
  const full = prompt || problem;
  const written = mathParts(problem).filter(isExpression).map(squash);
  if (!prompt || written.length === 0) return full;
  const stripped = prompt.replace(/\$([^$]+)\$/g, (whole, math) => (written.includes(squash(math)) ? '' : whole))
    .replace(/[:\s]+$/, '').trim();
  return /\$|\d/.test(stripped) ? stripped : full;
}

/** The row holding the expression the material wrote for a problem, if it has one that code can read. */
function writtenRowOf(base, example) {
  for (const key of ['problem', 'prompt']) {
    const text = example?.[key];
    if (typeof text !== 'string') continue;
    const math = mathParts(text);
    const last = math[math.length - 1];
    if (last && isExpression(last) && valueOf(last)) return `${base}.${key}`;
  }
  return null;
}

/** The value the work in a part reaches: its last line that states a value. */
function workEnd(p) {
  for (let k = p.lines.length - 1; k >= 0; k -= 1) {
    const text = p.lines[k]?.text;
    const v = statedValue(text);
    if (v) return { value: v, text, rowId: `${p.path}.${p.lineKey}[${k}].text` };
  }
  return null;
}

/** An activity's problems to solve blind. */
export function activityReferenceParts(activity, misconception) {
  const named = { title: misconception?.title ?? '', description: misconception?.description ?? '' };
  const f = activity?.content?.facilitate ?? {};
  const out = [];
  if (f.type === 'MAKE_YOUR_CASE') return out; // a claim to argue, not a calculation
  const all = parts(activity);

  all.filter((p) => p.path.includes('examples')).forEach((p, n) => {
    const situation = situationOf(p.part);
    if (!situation) return;
    out.push({
      id: p.path, label: `Example ${n + 1}`, situation, misconception: named,
      writtenRow: writtenRowOf(p.path, p.part),
      compare: [{ what: 'mistake', part: p }],
    });
  });

  const strategies = all.filter((p) => p.path.includes('strategies'));
  if (strategies.length && typeof f.problem === 'string' && f.problem.trim()) {
    out.push({
      id: 'content.facilitate.problem', label: 'The problem', situation: f.problem, misconception: named,
      writtenRow: null, // the problem is the situation itself
      compare: strategies.map((p) => ({ what: p.part?.verdict === 'INCORRECT' ? 'mistake' : 'correct', part: p })),
    });
  }
  return out;
}

/** The question text without its options, as a student first reads it. */
const stemOf = (q) => `Question ${q.questionNumber}: ${q.questionText ?? ''}`;

/** A misconception's linked questions to solve blind: does the mistake give the option students chose? */
export function misconceptionReferenceParts(misconception, questions = []) {
  const named = { title: misconception?.title ?? '', description: misconception?.description ?? '' };
  return (misconception?.wrongAnswers ?? []).map((w, k) => {
    const q = questions.find((x) => Number(x.questionNumber) === Number(w.questionNumber));
    if (!q?.questionText) return null;
    const option = (q.answerChoices ?? []).find((o) => o.letter === w.letter);
    const keyed = (q.answerChoices ?? []).find((o) => o.letter === q.correctAnswer);
    return {
      id: `wrongAnswers[${k}]`, label: `Question ${q.questionNumber}`, situation: stemOf(q), misconception: named,
      writtenRow: null,
      compare: [{ what: 'option', k, letter: w.letter, option: option?.content ?? '', keyed: keyed?.content ?? null }],
    };
  }).filter(Boolean);
}

const issue = (item, rowId, why) => ({ rowId, rowLabel: rowLabel(rowId), text: String(getAt(item, rowId) ?? ''), why });

/**
 * The reference compared with what is written. Returns { issues, reference }:
 * `reference` is what the reviewer is shown, with `unchecked` listing what code
 * could not compare (a value it can't read is never counted as agreeing).
 */
export function referenceIssues(item, part, ref) {
  const issues = [];
  const unchecked = [];
  // Mismatches with the reference's version of the mistake. The model applies a
  // misconception's mistake inconsistently from call to call, so a mismatch is
  // shown to the reviewer to confirm, never raised as an issue on its own.
  const toConfirm = [];
  const correct = valueOf(ref?.correct);
  const mistake = ref?.mistakeApplies ? valueOf(ref?.mistakeAnswer) : null;
  const expression = valueOf(ref?.expression);
  const shown = {
    id: part.id, label: part.label,
    expression: ref?.expression ?? '', correct: ref?.correct ?? '',
    mistakeApplies: Boolean(ref?.mistakeApplies),
    mistake: (ref?.mistake ?? []).map((s) => `${s.work} = ${s.value}`),
    mistakeAnswer: ref?.mistakeAnswer ?? '',
    unchecked,
    toConfirm,
  };
  if (!correct) {
    unchecked.push('The reference has no single correct value, so nothing was compared.');
    return { issues, reference: shown };
  }
  if (expression && !expression.equals(correct)) {
    unchecked.push(`The reference's expression (${expression}) and answer (${correct}) disagree, so nothing was compared.`);
    return { issues, reference: shown };
  }

  // 1. The expression the material wrote for the situation.
  if (part.writtenRow) {
    const text = getAt(item, part.writtenRow);
    const math = mathParts(text);
    const written = math.length ? valueOf(math[math.length - 1]) : null;
    if (written && !written.equals(correct)) {
      issues.push(issue(item, part.writtenRow,
        `Worked from the situation alone, the calculation is $${ref.expression}$ = ${correct}, but the expression written here gives ${written}. Check that it keeps the situation's signs (a position below zero or below sea level is negative).`));
    }
  }

  for (const c of part.compare) {
    if (c.what === 'option') {
      const optionValue = statedValue(c.option);
      const keyedValue = statedValue(c.keyed);
      if (keyedValue && !states(keyedValue, c.keyed, correct)) {
        unchecked.push(`${part.label}: the reference's answer (${correct}) differs from the keyed answer (${keyedValue}), so its mistake was not compared.`);
        continue;
      }
      if (!ref.mistakeApplies) {
        issues.push(issue(item, `wrongAnswers[${c.k}].explanation`,
          `Worked independently, this misconception's mistake does not apply to ${part.label}, so it does not explain why students chose option ${c.letter}.`));
      } else if (!mistake || !optionValue) {
        unchecked.push(`${part.label}: option ${c.letter} or the mistake's result could not be read as a number.`);
      } else if (!states(optionValue, c.option, mistake)) {
        issues.push(issue(item, `wrongAnswers[${c.k}].explanation`,
          `Worked independently, this misconception's mistake on ${part.label} gives ${mistake} (${shown.mistake.join('; ')}), but option ${c.letter} is ${optionValue}. The misconception as described does not produce the answer students chose.`));
      }
      continue;
    }

    const end = workEnd(c.part);
    const name = c.part.path.includes('strategies') ? `Strategy ${c.part.part?.label ?? ''}`.trim() : part.label;
    if (!end) {
      unchecked.push(`${name}: the work's result could not be read as a number.`);
      continue;
    }
    if (c.what === 'correct' && !states(end.value, end.text, correct)) {
      issues.push(issue(item, end.rowId,
        `This approach is marked ${c.part.part?.verdict ?? 'correct'}, but it ends at ${end.value}; worked independently, the answer is ${correct} ($${ref.expression}$).`));
    }
    if (c.what === 'mistake') {
            if (!ref.mistakeApplies) {
        unchecked.push(`${name}: the reference found this misconception's mistake does not apply to this problem.`);
      } else if (!mistake) {
        unchecked.push(`${name}: the mistake's result could not be read as a number.`);
      } else if (mistake.equals(correct)) {
        const row = part.writtenRow ?? part.id;
        issues.push(issue(item, row,
          `With these numbers this misconception's mistake gives ${mistake}, which is also the correct answer, so students can't see the mistake. Choose numbers where they differ.`));
      } else if (!states(end.value, end.text, mistake)) {
        toConfirm.push(`${name}: the work reaches ${end.value}, but the reference's version of this misconception's mistake gives ${mistake}. Check that the work shows the mistake students made.`);
      }
    }
  }
  return { issues, reference: shown };
}
