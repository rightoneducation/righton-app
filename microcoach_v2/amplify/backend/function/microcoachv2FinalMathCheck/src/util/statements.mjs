/**
 * The narrow checks: code decides what each value is for, and asks the model
 * one yes/no question about each value that needs judgement. The material
 * itself says which values are meant to be wrong (its statuses, annotations,
 * verdicts and stances); that is read here, in code, so the model is never
 * left to decide whether a wrong-looking value is wrong on purpose.
 *
 * Every value (rowsOf) gets one role:
 *   label      a label on something else (status, annotation, verdict, stance):
 *              asked whether it fits what it labels
 *   note       a teacher note on a line or an approach: asked whether it
 *              describes that work as written
 *   claim      meant to be correct and says something mathematical: asked
 *              whether it is true
 *   mistake    the student's deliberate error and what follows from it: not
 *              asked; the blind reference checks it (reference.mjs)
 *   skip       not asserted (a claim to argue, a student's thinking, a
 *              question, an instruction), not math, or checked in code
 */
import { rowsOf } from './rows.mjs';
import { getAt, parts, isWrong } from './codeChecks.mjs';

// Says something mathematical: worth asking about.
const MATHY = /\$|\d|negativ|positiv|\bsigns?\b|\bsum\b|product|quotient|difference|greater|less than|more than|fewer|divid|division|multipl|subtract|\badd|equal|reciprocal|fraction|decimal|below|above|\bzero\b|opposite|absolute|distance|number line|increase|decrease|order of operations|exponent|factor|ratio|percent|rate|slope|variable|expression|equation/i;

const SKIP = {
  // Not asserted, not shown as math, or checked elsewhere (the problem: the reference and givenAway).
  activity: /(^|\.)(templateId|activityType|strategyTag|instructionalMove|targets(\[\d+\])?|durationMinutes|schemaVersion|type|minutes|step|label|heading|tone|isEvidence|title|prompt|problem|claim|watchFor|tryAsking|ask|question|sourceNote|groupings(\[\d+\])?|highlight|kind)$|(^|\.)(durations|studentSteps)(\.|\[)|^aiReasoning$/,
  // The misconception itself (wrong by design), counts from the class, ids and reference data.
  misconception: /^(title|description|ccssStandard|standardSource|studentCount|studentPercent|linkedResponses|meanConfidence|priorityRank|isHighestFrequency|isRecommendedFocus|retained)$|^(graphStandard|skillNames)[.[]|(^|\.)(letter|questionNumber|templateId|code|id|priorityRank|prevalence|recurrence|confidenceSignal|title)$|^selectedTemplates\.(considered|distinctInstructionalMoves|noFitReason)|^selectedTemplates\.picks\[\d+\]\.(distinctFrom|instructionalApproach|studentsDo|instructionalFit)$/,
};

// A standard's code ("7.EE.B.4.a"): an identifier, not a claim.
const STANDARD_CODE = /^\s*[A-Z0-9]{1,3}\.[A-Z]{1,4}(\.[A-Z0-9]{1,3})+\s*$/i;

const LINE = /^(content\.facilitate\.(examples|strategies)\[\d+\])\.(steps|work|workSummary)\[(\d+)\]/;

/** Everything about an activity's lines: which are wrong by design. */
function mistakeRows(activity) {
  const out = new Set();
  parts(activity).forEach(({ path, part, lines, lineKey }) => {
    if (path.includes('examples')) {
      lines.forEach((line, k) => { if (isWrong(line)) out.add(`${path}.${lineKey}[${k}].text`); });
      out.add(`${path}.finalOutcome`);
    } else if (part?.verdict === 'INCORRECT') {
      const first = lines.findIndex((s) => s?.highlight === 'ERROR');
      lines.forEach((_, k) => { if (first >= 0 && k >= first) out.add(`${path}.steps[${k}].text`); });
    }
  });
  (activity?.content?.facilitate?.arguments ?? []).forEach((a, n) => {
    if (a?.stance === 'SUPPORT') out.add(`content.facilitate.arguments[${n}].text`);
  });
  return out;
}

const VERDICT_MEANS = {
  CORRECT: 'every step is valid and it reaches the right answer',
  STRONGER: 'it is valid throughout and the stronger of the approaches',
  INCORRECT: 'it contains an invalid move',
};

/** The yes/no question for a label, or null when there is nothing to ask. */
function labelQuestion(activity, rowId, value) {
  const line = LINE.exec(rowId);
  const n = line ? Number(line[4]) + 1 : null;
  if (/\.annotation\.kind$/.test(rowId)) {
    if (value === 'CORRECT') return `Step ${n} is labelled CORRECT: a valid step that follows from the one before. Judge the step's own text only, not its note (the note has its own question). Is that right?`;
    if (value === 'ERROR') return `Step ${n} is labelled ERROR: the first invalid move in this work, the slip. Judge the steps' own text only, not their notes (each note has its own question). Is that right?`;
    return null;
  }
  if (/\.status$/.test(rowId) && line) {
    if (value === 'CORRECT') return `Line ${n} is marked CORRECT. Is this line mathematically right, given the problem and the lines before it?`;
    if (value === 'INCORRECT') return `Line ${n} is marked INCORRECT: the student's error, or a line that follows from it. Is that right?`;
    return null;
  }
  if (/strategies\[\d+\]\.verdict$/.test(rowId)) {
    const label = getAt(activity, rowId.replace(/\.verdict$/, '.label')) ?? '';
    return `Strategy ${label} is marked ${value}: ${VERDICT_MEANS[value] ?? value}. Do its steps bear that out?`;
  }
  if (/arguments\[\d+\]\.stance$/.test(rowId)) {
    const side = value === 'SUPPORT' ? 'that the claim holds' : 'that the claim does not hold';
    return `This argument is labelled ${value}, meaning it argues ${side}. Does its text argue that side? Text: ${JSON.stringify(getAt(activity, rowId.replace(/\.stance$/, '.text')) ?? '')}`;
  }
  if (/resolution\.verdict$/.test(rowId)) {
    return `The claim is resolved ${value}. Is that the right verdict for the claim exactly as stated? A claim about all cases (all, every, always, never) is TRUE only when it holds in every case, and FALSE when any case fails; CONDITIONAL is only for a claim that leaves its scope open.`;
  }
  return null;
}

/** The yes/no question for a note, or null when the value isn't one. */
function noteQuestion(rowId, text) {
  const line = LINE.exec(rowId);
  const n = line ? Number(line[4]) + 1 : null;
  if (/\.annotation\.text$/.test(rowId)) return `This annotation is on step ${n}. Does it correctly describe or compute what step ${n} does? Annotation: ${JSON.stringify(text)}`;
  if (/\.note\.text$/.test(rowId)) return `This teacher note is on line ${n}. Does it describe line ${n} correctly, as the line is written? Note: ${JSON.stringify(text)}`;
  if (/examples\[\d+\]\.slip$/.test(rowId)) return `Does this describe the slip the work actually makes, at the step labelled ERROR? Text: ${JSON.stringify(text)}`;
  if (/examples\[\d+\]\.notice\[\d+\]\.text$/.test(rowId)) return `Does this teacher note describe the student's work correctly, as it is written? Note: ${JSON.stringify(text)}`;
  if (/strategies\[\d+\]\.notes\[\d+\]\.text$/.test(rowId)) return `Does this teacher note describe this strategy correctly, as its steps are written? Note: ${JSON.stringify(text)}`;
  return null;
}

/** The part (example or strategy) a row belongs to, as its path. */
const partOf = (rowId) => /^content\.facilitate\.(examples|strategies)\[\d+\]/.exec(rowId)?.[0] ?? null;

/** An activity's statements to ask about: [{ rowId, role, part, ask }]. */
export function activityStatements(activity) {
  const wrong = mistakeRows(activity);
  const out = [];
  for (const { rowId, text } of rowsOf(activity)) {
    if (wrong.has(rowId)) continue;
    const label = labelQuestion(activity, rowId, text);
    if (label) { out.push({ rowId, role: 'label', part: partOf(rowId), ask: label }); continue; }
    const note = noteQuestion(rowId, text);
    if (note) { out.push({ rowId, role: 'note', part: partOf(rowId), ask: note }); continue; }
    if (SKIP.activity.test(rowId) || LINE.test(rowId) || STANDARD_CODE.test(text) || !MATHY.test(text)) continue;
    const asked = /\.answer$/.test(rowId)
      ? ['question', 'ask'].map((k) => getAt(activity, rowId.replace(/answer$/, k))).find((q) => typeof q === 'string' && q.trim())
      : null;
    out.push({
      rowId, role: 'claim', part: partOf(rowId),
      ask: asked
        ? `This answers the question ${JSON.stringify(asked)}, which may set up its own case. Is every mathematical statement in the answer true for that question? Answer: ${JSON.stringify(text)}`
        : `Is every mathematical statement in this text true for this activity? Text: ${JSON.stringify(text)}`,
    });
  }
  return out;
}

/** A misconception analysis's statements to ask about. */
export function misconceptionStatements(analysis) {
  const out = [];
  for (const { rowId, text } of rowsOf(analysis)) {
    const wa = /^wrongAnswers\[(\d+)\]\.(explanation|check)$/.exec(rowId);
    if (wa) {
      const w = analysis.wrongAnswers[Number(wa[1])] ?? {};
      out.push({
        rowId, role: 'claim', part: null,
        ask: wa[2] === 'explanation'
          ? `Does this explanation describe reasoning that, carried out on Question ${w.questionNumber}'s own numbers and signs, produces option ${w.letter}? Text: ${JSON.stringify(text)}`
          : `This tests option ${w.letter}, the wrong answer students chose, against Question ${w.questionNumber}: it shows what is wrong with that answer. It may show the working that produces option ${w.letter}; that working is wrong on purpose and never a failure. Does it show correctly why option ${w.letter} is wrong: is every value it gives as correct actually correct, and does any wrong working it shows match how option ${w.letter} arises? Text: ${JSON.stringify(text)}`,
      });
      continue;
    }
    if (typeof getAt(analysis, rowId) !== 'string' || SKIP.misconception.test(rowId) || STANDARD_CODE.test(text) || !MATHY.test(text)) continue;
    out.push({ rowId, role: 'claim', part: null, ask: `Is every mathematical statement in this text true for this misconception and these questions? Any student mistake it describes must be the one that produces the answers students chose. Text: ${JSON.stringify(text)}` });
  }
  return out;
}

/** One line of work, with its labels, as the model is shown it. */
function lineText(line, k, lineKey) {
  const name = lineKey === 'steps' ? 'Step' : 'Line';
  const tags = [
    line?.annotation?.kind && `labelled ${line.annotation.kind}`,
    line?.status && `marked ${line.status}`,
    line?.highlight && `highlighted ${line.highlight}`,
  ].filter(Boolean).join(', ');
  const note = line?.annotation?.text ?? line?.note?.text;
  return `  ${name} ${k + 1}: ${line?.text ?? ''}${tags ? `  [${tags}]` : ''}${note ? `\n    note: ${note}` : ''}`;
}

/** The activity's parts as text: each problem, its reference, and its work. */
export function activityParts(activity, references = []) {
  const f = activity?.content?.facilitate ?? {};
  const refText = (id) => {
    const r = references.find((x) => x.id === id);
    if (!r || r.unchecked?.length && !r.correct) return null;
    const mistake = r.mistakeApplies ? `${r.mistake.join('; ')} → ${r.mistakeAnswer}` : 'does not apply to these numbers';
    return `Reference, worked independently from the problem alone: $${r.expression}$ = ${r.correct}. This misconception's mistake on these numbers: ${mistake}.`;
  };
  const blocks = [];
  if (typeof f.problem === 'string' && f.problem.trim()) {
    blocks.push(`### The problem\n${f.problem}${refText('content.facilitate.problem') ? `\n${refText('content.facilitate.problem')}` : ''}`);
  }
  if (typeof f.claim === 'string' && f.claim.trim()) blocks.push(`### The claim students argue about (not asserted)\n${f.claim}`);
  if (typeof f.issue === 'string' && f.issue.trim()) blocks.push(`### The issue the examples share\n${f.issue}`);
  parts(activity).forEach(({ path, part, lines, lineKey }) => {
    const head = path.includes('strategies')
      ? `### ${path}: Strategy ${part?.label ?? ''}, marked ${part?.verdict ?? '?'}`
      : `### ${path}`;
    const body = [
      part?.prompt ?? part?.problem ? `Problem: ${part.prompt ?? part.problem}` : null,
      refText(path),
      lines.length ? `Work:\n${lines.map((line, k) => lineText(line, k, lineKey)).join('\n')}` : null,
      part?.finalOutcome ? `Final outcome: ${part.finalOutcome}` : null,
      part?.slip ? `Slip: ${part.slip}` : null,
      ...(part?.notes ?? []).map((nt) => `Teacher note: ${nt?.text ?? ''}`),
      ...(part?.notice ?? []).map((nt) => `Teacher note (${nt?.kind ?? ''}): ${nt?.text ?? ''}`),
      ...(part?.stages ?? []).map((s) => `Stage ${s?.kind ?? ''}: ask "${s?.ask ?? ''}"; answer "${s?.answer ?? ''}"`),
      part?.answer ? `Answer: ${part.answer}` : null,
    ].filter(Boolean);
    blocks.push(`${head}\n${body.join('\n')}`);
  });
  const wrong = [...mistakeRows(activity)]
    .map((rowId) => ({ place: placeOf(activity, rowId), text: getAt(activity, rowId) }))
    .filter(({ text }) => typeof text === 'string' && text.trim());
  // A claim students argue about that is not true (Make Your Case) is wrong on purpose too: text that quotes it is not asserting it.
  if (typeof f.claim === 'string' && f.claim.trim() && f.resolution?.verdict && f.resolution.verdict !== 'TRUE') {
    wrong.unshift({ place: `The claim students argue about (resolved ${f.resolution.verdict})`, text: f.claim });
  }
  if (wrong.length) {
    blocks.push(`### ${WRONG_ON_PURPOSE}\n${wrong.map(({ place, text }) => `- ${place}: ${text}`).join('\n')}`);
  }
  return blocks.join('\n\n');
}

/** The heading of the list of deliberately wrong work in activityParts; the prompt refers to it. */
export const WRONG_ON_PURPOSE = 'Wrong on purpose: the student work students are asked to examine';

/** "Example 1, step 4" for a row of the material. */
function placeOf(activity, rowId) {
  const part = /^content\.facilitate\.(examples|strategies|arguments)\[(\d+)\]/.exec(rowId);
  if (!part) return rowId;
  const n = Number(part[2]);
  const head = part[1] === 'examples' ? `Example ${n + 1}`
    : part[1] === 'strategies' ? `Strategy ${getAt(activity, `content.facilitate.strategies[${n}].label`) ?? n + 1}`
      : `Argument ${n + 1} (supporting the claim)`;
  const line = LINE.exec(rowId);
  if (line) return `${head}, ${line[3] === 'steps' ? 'step' : 'line'} ${Number(line[4]) + 1}`;
  if (/\.finalOutcome$/.test(rowId)) return `${head}, final outcome`;
  return head;
}

/** The figures from the class's responses that a misconception's text may cite. */
export function classFigures(analysis) {
  const r = analysis?.rationale ?? {};
  const lines = [
    analysis?.studentCount != null && `Students with this misconception: ${analysis.studentCount}`,
    typeof analysis?.studentPercent === 'number' && `Share of the class: ${analysis.studentPercent <= 1 ? Math.round(analysis.studentPercent * 100) : analysis.studentPercent}%`,
    analysis?.meanConfidence != null && `Their mean confidence: ${analysis.meanConfidence}`,
    typeof r.prevalence === 'string' && `Prevalence: ${r.prevalence}`,
    typeof r.recurrence === 'string' && `Recurrence: ${r.recurrence}`,
    typeof r.confidenceSignal === 'string' && `Confidence: ${r.confidenceSignal}`,
  ].filter(Boolean);
  return lines.join('\n');
}
