import { z } from 'zod';
import { optionFactsFor, factsLine } from './optionFacts.mjs';

/**
 * Linking checks: are the misconception call's links between wrong options and
 * misconceptions sound, and if not, one repair call for just the questions at fault.
 *
 * Those links varied run to run in ways no prompt line held still: v78 merged a
 * swap with sign errors and put an option that fails both conditions under "checks
 * one condition"; v79 left Q4C, chosen by 8 students, linked to nothing. The
 * misconception call now sees exact facts about each chosen point
 * (optionFacts.mjs), and the code checks what it returns:
 *
 *   coverage  every option chosen by 2+ students is linked to a misconception
 *   merges    two options of one question share a misconception only when their
 *             facts match (same relation to the answer, same conditions met)
 *   basis     a misconception that links a bare value is "inferred" (set, not asked)
 *
 * A clean result costs no call. Otherwise one call relinks the failing questions,
 * and one more is made if problems remain; each question's relinking is kept only
 * when that question is left with fewer problems, and whatever is left is recorded.
 */

const MAX_REPAIRS = 2;
export const NEW = 'NEW';
export const UNEXPLAINED = 'UNEXPLAINED';
// Options this short are bare values (a point, a number); the existing admission
// check in index.mjs uses the same line.
export const BARE_VALUE_MAX_CHARS = 24;

const letterOf = (o) => String(o.letter ?? '').trim().toUpperCase();
const chosenWrong = (q) => (q.answerChoices ?? []).filter((o) => !o.isCorrect && o.studentCount > 0);
const plural = (n) => `${n} student${n === 1 ? '' : 's'}`;
const isBare = (content) => {
  const s = String(content ?? '').trim();
  return s.length > 0 && s.length <= BARE_VALUE_MAX_CHARS;
};
const squashTitle = (t) => String(t ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

/** What a link must agree on: the parts of the facts that tell options apart. */
export const factSignature = (f) => (f ? `${f.relation}|${f.pattern ?? ''}` : null);

// ── Checks ────────────────────────────────────────────────────────────────────

// A relation that names two changes ("swapped, then y sign flipped") is two errors.
const isCompound = (f) => /,/.test(f?.relation ?? '');

/**
 * Per question, the options at fault: `gaps` (chosen by 2+ students, linked to
 * nothing) and `conflicts` (one misconception joining options whose facts differ).
 *
 * An option whose facts show two errors, linked to two misconceptions, is read as
 * one link per error rather than a merge (v80 link-1: Q3A (0,-5), swapped and
 * sign-flipped, under both "Swapped" and "Flipped sign"), so it is left out of
 * the comparison. Linked to only one, it is compared like any other option.
 */
export function findProblems(misconceptions, questions) {
  const problems = [];
  for (const q of questions) {
    const facts = optionFactsFor(q);
    const linksPer = new Map();
    for (const m of misconceptions) {
      for (const w of m.wrongAnswers) {
        if (w.questionNumber === q.questionNumber) linksPer.set(w.letter, (linksPer.get(w.letter) ?? 0) + 1);
      }
    }
    const linked = new Set(linksPer.keys());
    const conflicts = [];
    for (const m of misconceptions) {
      const letters = m.wrongAnswers.filter((w) => w.questionNumber === q.questionNumber).map((w) => w.letter);
      const compared = letters.filter((l) => !(isCompound(facts[l]) && linksPer.get(l) >= 2));
      const sigs = new Set(compared.map((l) => factSignature(facts[l])).filter(Boolean));
      if (sigs.size > 1) conflicts.push({ title: m.title, letters });
    }
    const gaps = chosenWrong(q).filter((o) => o.studentCount >= 2 && !linked.has(letterOf(o))).map(letterOf);
    if (gaps.length || conflicts.length) problems.push({ questionNumber: q.questionNumber, gaps, conflicts });
  }
  return problems;
}

const problemCount = (problems) => problems.reduce((n, p) => n + p.gaps.length + p.conflicts.length, 0);

// ── Repair call ───────────────────────────────────────────────────────────────

const NewMisconception = z.object({
  title: z.string().describe('3-6 words naming ONE error. No "or", no parentheses.'),
  description: z.string().describe('2-3 sentences: the one reading this option points to, framed as the reading of what was chosen, not a fact about what students think.'),
  learningScienceConnection: z.string().describe('The mathematical relationship this error breaks.'),
});

/** One field per failing question, and in it one per chosen option, so none can be left out. */
export function repairSchema(questions, titles) {
  const choice = z.object({
    check: z.string().describe('Test THIS option\'s value against the question: the exact comparison or step that shows what is wrong with it.'),
    links: z.array(z.enum([...titles, NEW, UNEXPLAINED])).min(1).max(2).describe(`The misconception whose reasoning produces this exact value — usually one; a second only when the option shows two separate errors. "${NEW}" when none of them does; "${UNEXPLAINED}" alone, only when no single reasoning can be read from the value at all.`),
    explanation: z.string().describe('What this option\'s own value shows about the reasoning, naming its numbers or features. For UNEXPLAINED, why no reading fits. Complete sentences.'),
    newMisconception: NewMisconception.nullable().describe(`Only when links has "${NEW}"; null otherwise.`),
  });
  return z.object(Object.fromEntries(questions.map((q) => [
    `Q${q.questionNumber}`,
    z.object(Object.fromEntries(chosenWrong(q).map((o) => [letterOf(o), choice]))),
  ])));
}

function problemLines(p) {
  return [
    ...p.conflicts.map((c) => `- ${c.letters.join(', ')} are all under "${c.title}", but their facts differ.`),
    ...(p.gaps.length ? [`- ${p.gaps.join(', ')} ${p.gaps.length === 1 ? 'is' : 'are'} linked to nothing, though several students chose ${p.gaps.length === 1 ? 'it' : 'them'}.`] : []),
  ];
}

export function buildRepairPrompt(problems, questions, misconceptions) {
  const byNumber = new Map(questions.map((q) => [q.questionNumber, q]));
  const blocks = problems.map((p) => {
    const q = byNumber.get(p.questionNumber);
    const facts = optionFactsFor(q);
    const key = (q.answerChoices ?? []).find((o) => o.isCorrect);
    const rows = chosenWrong(q).map((o) => {
      const now = misconceptions.filter((m) => m.wrongAnswers.some((w) => w.questionNumber === q.questionNumber && w.letter === letterOf(o))).map((m) => `"${m.title}"`);
      return `- ${letterOf(o)}. ${o.content ?? '(content not provided)'} — ${plural(o.studentCount)}.${factsLine(facts[letterOf(o)])} Now linked to: ${now.join(', ') || 'nothing'}.`;
    });
    return [
      `## Q${q.questionNumber}`,
      `Question: ${q.questionText ?? '(stem not provided)'}`,
      `Correct answer: ${key ? `${letterOf(key)}. ${key.content ?? ''}` : '?'}`,
      'Wrong answers chosen:',
      ...rows,
      'What is wrong with the current links:',
      ...problemLines(p),
    ].join('\n');
  });
  return [
    'Some wrong answers on a quiz are linked to the wrong misconceptions, or to none. Relink every chosen wrong answer of the questions below.',
    '',
    '## Misconceptions found across the quiz',
    ...misconceptions.map((m) => `- "${m.title}": ${m.description}`),
    '',
    ...blocks.flatMap((b) => [b, '']),
    '## Rules',
    '- Link an option to a misconception only when that reasoning, carried out, produces this exact value. Being compatible with it is not enough.',
    '- The reasoning must predict the option\'s facts: a reading about checking only one condition predicts a value that meets one condition and fails the other, not one that fails every condition; a reading about writing coordinates in the wrong order predicts "swapped", not a changed sign.',
    '- Two options of one question whose facts differ come from different reasoning: never link them to the same misconception.',
    '- Give a second misconception only when the option shows two separate errors; otherwise give one.',
    `- When no listed misconception produces an option's value, answer "${NEW}" and describe the one reading that does. One reading only, never "X or Y".`,
    `- "${UNEXPLAINED}" is for a value no single reasoning explains. Prefer a precise "${NEW}" reading when one exists.`,
    '- Describe what the chosen value shows; never state how students reached it as fact.',
  ].join('\n');
}

// ── Rebuild ───────────────────────────────────────────────────────────────────

/**
 * The misconception list with the relinked questions' chosen options replaced by
 * the repair's links. Every other link is kept as the misconception call made it.
 */
export function rebuild({ misconceptions, questions, relinked, admit }) {
  const relinkedQs = new Set(relinked.map((r) => r.questionNumber));
  const replaced = new Set(questions
    .filter((q) => relinkedQs.has(q.questionNumber))
    .flatMap((q) => chosenWrong(q).map((o) => `${q.questionNumber}${letterOf(o)}`)));
  const contentOf = new Map(questions.flatMap((q) => (q.answerChoices ?? []).map((o) => [`${q.questionNumber}${letterOf(o)}`, o.content])));
  const standardOf = new Map(questions.map((q) => [q.questionNumber, q.ccssStandard ?? null]));
  const out = new Map();
  const rejected = [];
  const unexplained = [];

  for (const m of misconceptions) {
    out.set(squashTitle(m.title), {
      ...m,
      wrongAnswers: m.wrongAnswers.filter((w) => !replaced.has(`${w.questionNumber}${w.letter}`)),
    });
  }

  for (const { questionNumber, links } of relinked) {
    for (const [letter, c] of Object.entries(links ?? {})) {
      const ref = { questionNumber, letter, check: c.check ?? null, explanation: String(c.explanation ?? '').trim() };
      const chosen = [...new Set(c.links ?? [])];
      const linksOf = chosen.length > 1 ? chosen.filter((l) => l !== UNEXPLAINED) : chosen;
      if (linksOf.includes(UNEXPLAINED)) { unexplained.push({ ...ref, reason: ref.explanation }); continue; }
      const fault = admit(`${ref.check ?? ''} ${ref.explanation}`, contentOf.get(`${questionNumber}${letter}`));
      if (fault) { rejected.push({ ...ref, reason: 'notAdmissible', hits: [fault], misconception: linksOf.join(' + ') }); continue; }
      for (const l of linksOf) {
        let target;
        if (l === NEW) {
          const nm = c.newMisconception;
          if (!nm?.title?.trim()) { rejected.push({ ...ref, reason: 'newWithoutMisconception' }); continue; }
          const k = squashTitle(nm.title);
          if (!out.has(k)) {
            const standard = standardOf.get(questionNumber);
            out.set(k, {
              description: nm.description,
              title: nm.title.trim(),
              learningScienceConnection: nm.learningScienceConnection,
              evidenceBasis: 'inferred',
              ccssStandard: standard && !standard.includes(',') ? standard : null,
              wrongAnswers: [],
            });
          }
          target = out.get(k);
        } else {
          target = out.get(squashTitle(l));
        }
        if (!target) { rejected.push({ ...ref, reason: 'unknownLink', misconception: l }); continue; }
        target.wrongAnswers.push({ ...ref });
      }
    }
  }

  const kept = [];
  for (const m of out.values()) {
    if (!m.wrongAnswers.length) { rejected.push({ misconception: m.title, reason: 'noValidRefs' }); continue; }
    m.wrongAnswers.sort((a, b) => a.questionNumber - b.questionNumber || a.letter.localeCompare(b.letter));
    kept.push(m);
  }
  return { misconceptions: kept, rejected, unexplained };
}

/**
 * Any bare value makes the whole reading inferred: the value shows what was
 * chosen, never how, and one grounded option cannot vouch for the others.
 */
export function withEvidenceRule(misconceptions, questions) {
  const contentOf = new Map(questions.flatMap((q) => (q.answerChoices ?? []).map((o) => [`${q.questionNumber}${letterOf(o)}`, o.content])));
  return misconceptions.map((m) => {
    const anyBare = m.wrongAnswers.some((w) => isBare(contentOf.get(`${w.questionNumber}${w.letter}`)));
    return anyBare && m.evidenceBasis !== 'inferred' ? { ...m, evidenceBasis: 'inferred' } : m;
  });
}

// ── Entry ─────────────────────────────────────────────────────────────────────

/**
 * Check the misconception call's links and repair what fails. `call(prompt,
 * schema, name)` returns the parsed object; it is not made when the links pass.
 */
export async function linkWrongOptions({ questions, misconceptions, call, admit, checkTitle }) {
  const flags = [];
  const rejected = [];
  let unexplained = [];
  let current = misconceptions;
  let problems = findProblems(current, questions);

  for (let attempt = 1; attempt <= MAX_REPAIRS && problems.length && current.length; attempt += 1) {
    const qs = questions.filter((q) => problems.some((p) => p.questionNumber === q.questionNumber));
    const titles = [...new Set(current.map((m) => m.title))];
    const result = await call(buildRepairPrompt(problems, questions, current), repairSchema(qs, titles), `link-repair-${attempt}`);
    const relinkedAll = qs.map((q) => ({ questionNumber: q.questionNumber, links: result[`Q${q.questionNumber}`] }));

    // Kept per question: a question's relinking stays only when that question has
    // fewer problems after it (v80 link-3 lost a correct Q4 split because Q3 did
    // not improve in the same call). Each question is judged with only its own
    // relinking applied, so one question's result cannot decide another's.
    const countFor = (list, qn) => problemCount(list.filter((p) => p.questionNumber === qn));
    const improved = relinkedAll.filter((r) => {
      const trial = rebuild({ misconceptions: current, questions, relinked: [r], admit });
      const known = new Set(current.map((m) => squashTitle(m.title)));
      const ok = trial.misconceptions.filter((m) => known.has(squashTitle(m.title)) || !checkTitle(m).length);
      return countFor(findProblems(ok, questions), r.questionNumber) < countFor(problems, r.questionNumber);
    });

    const rebuilt = rebuild({ misconceptions: current, questions, relinked: improved, admit });
    // A new misconception's title gets the same well-formedness check as the
    // misconception call's; a failing one goes, and its options show up as gaps.
    const known = new Set(current.map((m) => squashTitle(m.title)));
    const titleFails = rebuilt.misconceptions.filter((m) => !known.has(squashTitle(m.title)) && checkTitle(m).length);
    const candidate = rebuilt.misconceptions.filter((m) => !titleFails.includes(m));
    const after = findProblems(candidate, questions);
    const keptQs = improved.map((r) => r.questionNumber);
    flags.push({
      label: attempt === 1 ? 'link-repair' : 'link-repair-retry',
      before: problems, after, keptQuestions: keptQs, fixed: after.length === 0,
    });
    if (!keptQs.length) break;
    current = candidate;
    problems = after;
    rejected.push(...rebuilt.rejected, ...titleFails.map((m) => ({ misconception: m.title, reason: 'notAdmissible', hits: checkTitle(m) })));
    const relinkedQs = new Set(keptQs);
    unexplained = [...unexplained.filter((u) => !relinkedQs.has(u.questionNumber)), ...rebuilt.unexplained];
  }
  if (problems.length) flags.push({ label: 'link-problems-left', problems });

  return {
    misconceptions: withEvidenceRule(current, questions),
    rejected,
    unexplained,
    flags,
    calls: flags.filter((f) => f.label.startsWith('link-repair')).length,
  };
}
