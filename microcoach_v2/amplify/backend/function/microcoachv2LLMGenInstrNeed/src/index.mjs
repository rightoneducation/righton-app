/**
 * microcoachv2LLMGenInstrNeed — the instructional need for each misconception.
 *
 * Misconceptions arrive from microcoachv2LLMGenMisconception, already scored and
 * ranked by microcoachv2ScoresCalc on the Wave 2 Misconception Rubric; this Lambda
 * does not identify, reword or rank them. For each one it states the INSTRUCTIONAL
 * NEED — what students most need to understand, examine, or do next mathematically:
 * the thinking they need to develop, revise, test, or make visible, not the activity
 * they should complete — and the RATIONALE for that need, built from the classroom
 * evidence. The need is an internal reasoning step that drives template selection;
 * it is not teacher-facing. (Wave 2 doc §3b "Identify the Instructional Need" —
 * canonical text in microcoachv2ScoresCalc/src/activityRubric.json.)
 *
 * Prevalence, confidence, rank and Conceptual Depth are givens from the caller and
 * the rubric stage; the model is told not to estimate or re-derive them.
 *
 * Input (`event.arguments.input` from AppSync, or `event.input` from a direct
 * invoke), all JSON strings:
 *   misconceptions       [{ title, description, learningScienceConnection,
 *                           wrongAnswers: [{ questionNumber, letter }],
 *                           ccssStandard?, studentCount?, studentPercent?, meanConfidence?,
 *                           priorityRank?, isRecommendedFocus?, rubric? }]
 *   classroomData        { classroom, currentSession, sessionHistory, ppq, wrongAnswerDist }
 *   learningScienceData  { standards: KgQueryType[] } — masked/deduped by the caller
 *   trace                boolean — echo `_trace` (resolved prompt, model, usage)
 *
 * Output: { ok: true, needs: [{ title, wrongAnswers, instructionalNeed: { text,
 * teacherRole, evidenceUsed }, rationale: { priorityRank, prevalence,
 * confidenceSignal, prerequisiteGaps, forwardImpact, recurrence, whyThisNeed },
 * skillNames: [{ code, name }] }],
 * rejected, missing } — one per input misconception, matched by position then exact
 * title; an unmatched need is dropped and counted. `priorityRank` is echoed from the
 * input, never produced here. On failure: { ok: false, error: { message } }.
 */

import { loadSecret } from './util/loadsecrets.mjs';
import { formatLearningScience } from './util/formatLearningScience.mjs';
import { canonicalCcss, matchStandard } from './util/ccssCode.mjs';
import { matchByTitle } from './util/matchByTitle.mjs';
import { OpenAI } from 'openai';
import { zodResponseFormat } from 'openai/helpers/zod';
import { z } from 'zod';
import config from './util/config.json' assert { type: 'json' };

const nc = config?.genInstrNeed ?? {};
const ws = config?.writingStyle ?? {};

const MODEL              = nc.model ?? 'gpt-5.4-mini';
// gpt-5.4-mini's default reasoning effort is none, where gpt-5-mini reasoned by
// default, so it is set on every call (2026-12-11: gpt-5-mini shut down).
const REASONING_EFFORT   = nc.reasoningEffort ?? 'medium';
const NEED_MAX_SENTENCES = nc.maxSentences ?? 3;
const NEED_WORKED        = nc.worked ?? null;
// Skill names in the Related Skills tab (rev5 design note): the focus skill on
// one line, prerequisite and upcoming skills on at most two. Asked for in
// words; anything past the hard cap is cut back with an ellipsis.
const FOCUS_NAME_MAX_WORDS   = nc.focusSkillNameMaxWords ?? 10;
const RELATED_NAME_MAX_WORDS = nc.relatedSkillNameMaxWords ?? 8;
const SKILL_NAME_HARD_WORDS  = nc.skillNameHardMaxWords ?? 10;

// ── Schema ────────────────────────────────────────────────────────────────────

const Rationale = z.object({
  prevalence: z.string().describe(
    'Restate the GIVEN counts as what was observed: N unique students selected one or more responses linked to this misconception, with the linked-response total when given, then each linked question\'s correct rate separately as a whole-number percentage. Never sum or average correct rates across questions. Never write that students "have", "hold" or "demonstrate" the misconception — the responses are observed, the misconception is inferred from them. Do NOT estimate prevalence; it was counted from the response rows.',
  ),
  confidenceSignal: z.string().describe(
    'What the given mean confidence of affected students and the per-question confidenceStats say about whether students hold a wrong model confidently or know they are unsure. "No confidence data" when neither is present.',
  ),
  prerequisiteGaps: z.array(z.string()).describe(
    'CCSS codes from the standard\'s prerequisiteStandards list whose absence would DIRECTLY cause this error. Empty if none apply.',
  ),
  forwardImpact: z.array(z.string()).describe(
    'CCSS codes from the standard\'s futureDependentStandards list this error would DIRECTLY threaten. Empty if none apply.',
  ),
  recurrence: z.enum(['first', 'recurring']).describe(
    '"recurring" only if the same error pattern appears in a prior session\'s data; otherwise "first".',
  ),
  whyThisNeed: z.string().describe(
    '2–3 sentences on what students gain mathematically from addressing this need — what it unlocks in their reasoning, or what it lets them do that they cannot do now. Do not restate the misconception or re-narrate the errors; the evidence is already recorded above.',
  ),
});

const Need = z.object({
  title: z.string().describe('The misconception title, copied exactly as given on its `- title:` line — not the "Misconception N" heading. This is the join key.'),
  instructionalNeed: z.object({
    text: z.string().describe(
      `At most ${NEED_MAX_SENTENCES} sentences. The mathematical understanding or connection students must build to make progress on this misconception. State what they need to understand — never what anyone does to get there: no teacher moves, no student tasks, no grouping, no solution strategies, no activity formats.`,
    ),
    teacherRole: z.string().describe(
      'One clause naming the facilitation this need implies — questioning, comparison, discussion, pressing for justification — without naming an activity or template',
    ),
    evidenceUsed: z.array(z.string()).describe(
      '1-3 specific facts from the student evidence (a wrong answer and what it captures, a count, an error pattern) that this need is anchored in',
    ),
  }),
  rationale: Rationale,
  skillNames: z.array(z.object({
    code: z.string().describe('A CCSS code exactly as written: the misconception\'s standard, or one listed in prerequisiteGaps or forwardImpact'),
    name: z.string().describe(
      `A teacher-facing name for that skill: at most ${FOCUS_NAME_MAX_WORDS} words for the misconception's own standard, at most ${RELATED_NAME_MAX_WORDS} words for a prerequisiteGaps or forwardImpact code. Sentence case, no code, no LaTeX. Name the skill, do not restate the standard. e.g. "Graphing linear inequalities", "Solving systems of equations"`,
    ),
  })).describe('One entry for the misconception\'s standard and one for every code in prerequisiteGaps and forwardImpact'),
});

const NeedResponse = z.object({
  needs: z.array(Need).describe('One per misconception given, in the same order'),
});

// ── Prompt ────────────────────────────────────────────────────────────────────

const parseJson = (raw) => (typeof raw === 'string' ? JSON.parse(raw) : raw);

// Strip individual student responses — the model works from aggregated question
// stats (classPercentCorrect per question + answer key + confidenceStats).
const trimAssessment = (a) => a ? ({
  assessmentCode: a.assessmentCode,
  type: a.type,
  ccssStandards: a.ccssStandards,
  classPercentCorrect: a.classPercentCorrect,
  questions: a.questions,
  ...(a.confidenceStats != null && { confidenceStats: a.confidenceStats }),
}) : null;

// Session-level facts only. The session's own misconception rows are deliberately
// not projected: the misconceptions this call reasons about arrive as input.
const trimSession = (s) => s ? ({
  sessionLabel: s.sessionLabel,
  weekNumber: s.weekNumber,
  topic: s.topic,
  ccssStandards: s.ccssStandards,
  assessments: s.assessments?.items?.map(trimAssessment),
}) : null;

/**
 * Every option on every question, how many students chose it, and — from the input
 * list — which misconception it is linked to. `dist` is
 * `{ [questionNumber]: { [answer]: studentCount } }`.
 */
function formatAnswerOptions(questions, dist, misconceptions) {
  if (!Array.isArray(questions) || !questions.length) {
    return 'No question data available for this assessment.';
  }
  const linked = new Map();
  for (const m of misconceptions) {
    for (const w of m.wrongAnswers ?? []) {
      const key = `${w.questionNumber}:${String(w.letter).toUpperCase()}`;
      linked.set(key, [...(linked.get(key) ?? []), m.title]);
    }
  }
  const countFor = (qNum, letter) => {
    const answers = dist?.[qNum] ?? {};
    // A double-marked response like "BC" counts toward both letters.
    return Object.entries(answers)
      .filter(([ans]) => String(ans).toUpperCase().includes(letter))
      .reduce((n, [, c]) => n + c, 0);
  };
  return [...questions]
    .sort((a, b) => (a.questionNumber ?? 0) - (b.questionNumber ?? 0))
    .map((q) => {
      const pct = q.classPercentCorrect != null
        ? `${Math.round(q.classPercentCorrect * 100)}% correct`
        : 'percent correct unknown';
      const header = `Q${q.questionNumber} (correct: ${q.correctAnswer || '?'}, ${pct})`;
      if (!Array.isArray(q.answerChoices) || !q.answerChoices.length) {
        const answers = dist?.[q.questionNumber] ?? {};
        const chosen = Object.entries(answers)
          .sort((a, b) => b[1] - a[1])
          .map(([ans, n]) => `${ans} — ${n} student${n === 1 ? '' : 's'}`)
          .join('; ');
        return `${header}\n  wrong answers chosen: ${chosen || 'none recorded'}`;
      }
      const rows = q.answerChoices.map((opt) => {
        const letter = String(opt.letter).toUpperCase();
        if (opt.isCorrect) return `  ${letter}.  [correct answer]`;
        const n = countFor(q.questionNumber, letter);
        const who = linked.get(`${q.questionNumber}:${letter}`);
        return `  ${letter}.  — ${n} student${n === 1 ? '' : 's'}${who ? `  → ${who.map((t) => `"${t}"`).join(', ')}` : ''}`;
      });
      return `${header}\n${rows.join('\n')}`;
    })
    .join('\n\n');
}

function formatMisconception(m, i, graphStandards) {
  const lines = [`### Misconception ${i + 1}`, `- title: ${m.title}`];
  // The question's spelling of the code and the graph's often differ; match on the
  // spelling-independent key so the description is not silently dropped.
  const { standard } = matchStandard(m.ccssStandard, graphStandards);
  const desc = standard?.description ?? '';
  lines.push(`- standard: ${m.ccssStandard ?? 'unknown'}${desc ? ` — ${desc}` : ''}`);
  if (m.description) lines.push(`- error: ${m.description}`);
  if (m.learningScienceConnection) lines.push(`- learning science connection: ${m.learningScienceConnection}`);
  const reach = m.studentCount != null
    ? `${m.studentCount} unique students${m.studentPercent != null ? ` (${Math.round(m.studentPercent * 100)}%)` : ''} selected one or more linked responses${m.linkedResponses != null ? `; ${m.linkedResponses} linked responses in total` : ''} — counted from the response rows`
    : 'not counted';
  lines.push(`- evidence (given): ${reach}`);
  if (m.meanConfidence != null) lines.push(`- mean confidence of affected students (given): ${m.meanConfidence} of 5`);
  if (m.priorityRank != null) {
    const depth = m.rubric?.scores?.conceptualDepth;
    lines.push(`- priority (given): #${m.priorityRank}${m.isRecommendedFocus ? ' — Recommended Focus' : ''}${depth != null ? ` · conceptual depth ${depth} of 3` : ''}${m.rubric?.conceptualDepthWhy ? ` (${m.rubric.conceptualDepthWhy})` : ''}`);
  }
  const refs = (m.wrongAnswers ?? []).map((w) => `Q${w.questionNumber}${String(w.letter ?? '').toUpperCase()}`);
  if (refs.length) lines.push(`- linked wrong answers: ${refs.join(', ')}`);
  return lines.join('\n');
}

function buildPrompt(payload, misconceptions, learningScienceSection, graphStandards) {
  const worked = NEED_WORKED
    ? `\nWorked example:\nMisconception: ${NEED_WORKED.misconception}\nInstructional need: ${NEED_WORKED.instructionalNeed}\n`
    : '';
  return `
You are an expert K-12 math instructional coach. For each misconception below — already identified from the assessment's answer choices, and already scored and ranked — determine the INSTRUCTIONAL NEED and the RATIONALE for it, from the classroom evidence.

A misconception does not, by itself, determine the instructional response. The same misconception can call for different next steps depending on what the student evidence reveals about their reasoning — where it breaks down, why the wrong answer looked reasonable, whether they can test or defend a claim. Do not re-identify, rename, merge or re-rank the misconceptions; reason about the ones given, in the order given.

## Writing Style Requirements
- **Descriptions**: ${ws.descriptions ?? 'Short sentences. Plain language. No run-ons.'}

## Math Formatting Requirements
Always use LaTeX for mathematical expressions. Never use Unicode math symbols anywhere (inside LaTeX delimiters included; inequalities are \\leq, \\geq, \\neq), never a \\u escape such as \\u2265, never an empty $...$, never a placeholder symbol such as \\square or \\Box, never \\textgreater or \\textless (write $>$ and $<$), never an expression split across delimiters around punctuation ($(x, y)$, not $($x$, $y$)$), and never caret/underscore ASCII notation outside of LaTeX delimiters. Wrap ALL math in LaTeX delimiters:
- Inline math: $...$ (e.g. $\frac{2}{3} \div \frac{3}{4}$, $-6x + 12$, $x^2$)
- Display/block math (standalone equations): $$...$$ on its own line
Specific rules:
- Exponents: $x^2$, $x^3$, $10^4$ (never x², x³ outside delimiters)
- Subscripts: $x_1$, $x_2$, $x_n$ (never x₁, x₂ outside delimiters)
- Fractions: $\frac{a}{b}$ (never a/b or a÷b for fractions)
- Multiplication: $a \times b$ (never × outside delimiters or *)
- Division: $a \div b$ (never ÷ outside delimiters)
- Square root: $\sqrt{x}$ (never √x outside delimiters)
- Inequalities: $\leq$, $\geq$, $\neq$ (never ≤ ≥ ≠ outside delimiters)
- Approximately equal: $\approx$ (never ≈ outside delimiters)
- Negative numbers: $-6$ (standard minus inside delimiters)
- Pi: $\pi$ (never π outside delimiters)
- Angle/theta: $\angle ABC$, $\theta$ (never ∠ABC, θ outside delimiters)
- Absolute value: $|x|$ (inside delimiters)
Plain prose text should remain as normal English — only wrap actual math expressions in delimiters. Example: "Students who multiply $\frac{2}{3}$ by the reciprocal will get $\frac{8}{9}$, but a common error is to get $\frac{4}{9}$."

## Learning Science Data
${learningScienceSection}

## Classroom
${JSON.stringify(payload.classroom, null, 2)}

## Current Session
${JSON.stringify(payload.currentSession, null, 2)}

## Current PPQ Assessment
${JSON.stringify(payload.ppq, null, 2)}

## Answer Options and What Students Chose
Every option on every question, how many students chose it, and which misconception it is linked to. Ground the rationale in this table and the PPQ question data above rather than inventing plausible-looking values.

${formatAnswerOptions(payload.ppq?.questions, payload.wrongAnswerDist, misconceptions)}

## Session History (prior sessions, oldest first)
${payload.sessionHistory.length ? JSON.stringify(payload.sessionHistory, null, 2) : 'No prior sessions.'}

## Misconceptions
${misconceptions.map((m, i) => formatMisconception(m, i, graphStandards)).join('\n\n')}

---

## Your Task

For EACH misconception above, in the same order, produce one entry. Copy \`title\` exactly as given on its \`- title:\` line — not the "Misconception N" heading. Each entry has:

**1. Instructional need** — what students most need to understand, examine, or do next mathematically to make progress on this misconception.

${worked}
Not the need: "Have students explain why a boundary point is included, then test a convenient point to check the shading."
The need: "Students need to connect the inequality symbol to whether points on the boundary satisfy the inequality."

Rules for the need:
- State it as the mathematical understanding or connection students must build. Never state what anyone DOES to get there — no teacher moves ("have students explain"), no student tasks, no grouping, no solution strategies ("test a convenient point"), no activity formats, routines or templates. Those are decided downstream.
- Phrase it as "Students need to understand / connect / distinguish ...", never "Students should do ..." or "Have students ...".
- Anchor it in the specific wrong reasoning the evidence shows — the linked wrong answers, the error described, the confidence pattern. Name that reasoning; do not restate the misconception title.
- Name the teacher's role in one clause (questioning, comparison, discussion, pressing for justification) without reducing the need to a teacher move.
- evidenceUsed: 1-3 specific facts from the data above that the need rests on.

**2. Rationale** — the analysis that justifies this need. Every field is required.

- prevalence: restate the GIVEN counts as what was observed — N unique students selected one or more responses linked to this misconception, with the linked-response total when given — then give each linked question's correct rate separately, as a whole-number percentage (for example "Q1 75% correct, Q5 57% correct"). Never sum or average correct rates across questions: they describe different items and a combined figure is meaningless. Keep the observed/inferred line: the responses are what we saw, the misconception is what we infer, so never write that students "have", "hold" or "demonstrate" it. A response can be linked to more than one misconception, so these counts do not partition the class. Never estimate prevalence; it was counted from the response rows.
- confidenceSignal: read the given mean confidence of affected students and \`confidenceStats\` for the linked questions when present, and say whether students hold the wrong model confidently or know they are unsure. Say "No confidence data" if neither is present.
- prerequisiteGaps: from the standard's \`prerequisiteStandards\` in the learning science data (EARLIER-grade topics), ONLY the codes where a gap in that skill would DIRECTLY cause this error. Empty if none.
- forwardImpact: from the standard's \`futureDependentStandards\` (LATER-grade topics), ONLY the codes this error would DIRECTLY threaten. Empty if none.
- recurrence: "recurring" only if the same error pattern appears in session history; otherwise "first".
- whyThisNeed: 2–3 sentences on the mathematical value of addressing this need — what it unlocks in students' reasoning, or what it lets them do that they cannot do now. Do not restate the misconception or re-narrate the errors; those are already recorded above.
  Good: "Connecting the algebraic transformation to the meaning of slope and y-intercept lets students see why the inequality must be rewritten before its coefficients can be read graphically — which is what makes the rule generalize rather than be memorized."
  Not: "Students repeatedly shaded the wrong side, so they need to check which side satisfies the inequality." 

**3. Skill names** — skillNames: one entry for the misconception's standard and for each code in prerequisiteGaps and forwardImpact. Each name is at most ${FOCUS_NAME_MAX_WORDS} words for the misconception's own standard and at most ${RELATED_NAME_MAX_WORDS} words for a prerequisite or forward code, naming the skill a teacher would recognise ("Graphing linear inequalities"), never the code or the full standard text.

Return JSON matching the schema.
`.trim();
}

// ── Validate ──────────────────────────────────────────────────────────────────

// The length is asked for, not enforced by the schema, so a name past the hard
// cap is cut back to whole words with an ellipsis rather than failing the call
// over a label. A secondary guard: the prompt asks for fewer.
function clampSkillName(name) {
  const text = String(name ?? '').replace(/\s+/g, ' ').trim();
  const words = text.split(' ');
  if (words.length <= SKILL_NAME_HARD_WORDS) return text;
  return `${words.slice(0, SKILL_NAME_HARD_WORDS).join(' ').replace(/[,;:\-–]+$/, '')}…`;
}

// Names only for the codes this need actually references, one per code.
//
// The prompt shows the misconception's standard as the assessment spells it
// (7.NS.3) and the graph's spelling (7.NS.A.3) in the learning science, and the
// model may name it under either. An exact-only match dropped every name filed
// under the other spelling, so the focus skill showed its code twice (QA #2980).
// A code that matches no wanted code exactly falls back to the spelling-free key
// (canonicalCcss) and is kept under the wanted spelling. Exact first: the key
// drops single letters, so sub-standards (7.NS.A.1.c, .d) share one.
function cleanSkillNames(skillNames, m, rationale) {
  const wanted = new Set([m.ccssStandard, ...(rationale?.prerequisiteGaps ?? []), ...(rationale?.forwardImpact ?? [])]
    .filter(Boolean)
    .map((code) => String(code).trim()));
  const wantedByKey = new Map();
  for (const code of wanted) {
    const key = canonicalCcss(code);
    // A key two wanted codes share can't say which one a variant means.
    wantedByKey.set(key, wantedByKey.has(key) ? null : code);
  }
  const byCode = new Map();
  const variants = [];
  for (const entry of skillNames ?? []) {
    const code = String(entry?.code ?? '').trim();
    const name = clampSkillName(entry?.name);
    if (!name) continue;
    if (wanted.has(code)) {
      if (!byCode.has(code)) byCode.set(code, name);
    } else {
      variants.push({ code, name });
    }
  }
  // After every exact match, so a variant never displaces an exact name.
  for (const { code, name } of variants) {
    const target = wantedByKey.get(canonicalCcss(code));
    if (target && !byCode.has(target)) byCode.set(target, name);
  }
  return [...byCode].map(([code, name]) => ({ code, name }));
}

// One need per input misconception, matched by position when the title agrees,
// else by exact title. A need matching nothing is dropped and counted; a
// misconception that gets two keeps the first. `priorityRank` is copied from the
// input misconception — it was set by the rubric stage, not the model.
function validateOutput(structured, misconceptions) {
  const rows = structured.needs ?? [];
  const seen = new Set();
  const rejected = [];
  const matched = [];
  let positionMatches = 0;
  rows.forEach((n, pos) => {
    const { index: idx, matchedBy } = matchByTitle(n.title, misconceptions, pos, rows.length);
    if (idx == null) { rejected.push({ title: n.title, reason: 'unmatched' }); return; }
    if (seen.has(idx)) { rejected.push({ title: n.title, reason: 'duplicate' }); return; }
    if (!n.instructionalNeed?.text?.trim()) { rejected.push({ title: n.title, reason: 'emptyNeed' }); return; }
    if (matchedBy === 'position') positionMatches += 1;
    seen.add(idx);
    matched.push({ idx, n });
  });

  const needs = matched.map(({ idx, n }) => {
    const m = misconceptions[idx];
    return {
      title: m.title,
      wrongAnswers: m.wrongAnswers ?? [],
      instructionalNeed: {
        text: n.instructionalNeed.text.trim(),
        teacherRole: n.instructionalNeed.teacherRole,
        evidenceUsed: n.instructionalNeed.evidenceUsed ?? [],
      },
      rationale: {
        ...n.rationale,
        priorityRank: m.priorityRank ?? null,
      },
      skillNames: cleanSkillNames(n.skillNames, m, n.rationale),
    };
  });
  // Input misconceptions the model returned nothing for. Distinct from `rejected`
  // (things it returned that could not be used): an omission is silent otherwise.
  const missing = misconceptions
    .map((m, i) => ({ title: m.title, position: i + 1 }))
    .filter((_, i) => !seen.has(i));
  return { needs, rejected, missing, positionMatches };
}

// One log event, readable as a block in CloudWatch.
function formatNeedLog(needs) {
  const lines = [`[microcoachv2LLMGenInstrNeed] ${needs.length} instructional need(s):`];
  [...needs].sort((a, b) => (a.rationale.priorityRank ?? Infinity) - (b.rationale.priorityRank ?? Infinity)).forEach((n) => {
    lines.push(`#${n.rationale.priorityRank ?? '?'} ${n.title}`);
    lines.push(`   need: ${n.instructionalNeed.text}`);
    lines.push(`   teacher: ${n.instructionalNeed.teacherRole}`);
    lines.push(`   prevalence: ${n.rationale.prevalence}`);
    lines.push(`   confidence: ${n.rationale.confidenceSignal}`);
    lines.push(`   prereq gaps: ${n.rationale.prerequisiteGaps.join(', ') || '—'} · forward: ${n.rationale.forwardImpact.join(', ') || '—'} · ${n.rationale.recurrence}`);
    lines.push(`   why: ${n.rationale.whyThisNeed}`);
    lines.push(`   skills: ${n.skillNames.map((s) => `${s.code} "${s.name}"`).join(', ') || '—'}`);
    lines.push('');
  });
  return lines.join('\n');
}

// ── Handler ───────────────────────────────────────────────────────────────────

export const handler = async (event) => {
  const apiSecretName = process.env.API_SECRET_NAME;
  if (!apiSecretName) throw new Error('API_SECRET_NAME environment variable is required');

  const input = event?.arguments?.input ?? event?.input ?? {};
  const wantTrace = input.trace === true;

  try {
    const misconceptions = parseJson(input.misconceptions);
    if (!Array.isArray(misconceptions) || misconceptions.length === 0) {
      throw new Error('misconceptions is required and must be a non-empty array');
    }
    if (input.classroomData == null)       throw new Error('classroomData is required');
    if (input.learningScienceData == null) throw new Error('learningScienceData is required');

    const learningScienceData = parseJson(input.learningScienceData) ?? { standards: [] };
    const learningScienceSection = formatLearningScience(learningScienceData);
    const graphStandards = learningScienceData?.standards ?? [];

    const { classroom, currentSession, sessionHistory, ppq, wrongAnswerDist } = parseJson(input.classroomData);
    const payload = {
      // `grade` is deliberately omitted — it was unvalidated free text that
      // contradicted the standards; the CCSS codes already encode it.
      classroom: {
        classroomName: classroom?.classroomName,
        subject: classroom?.subject,
        cohortSize: classroom?.cohortSize,
      },
      currentSession: trimSession(currentSession),
      sessionHistory: Array.isArray(sessionHistory) ? sessionHistory.map(trimSession) : [],
      ppq: trimAssessment(ppq),
      wrongAnswerDist: wrongAnswerDist ?? {},
    };

    const apiSecret = await loadSecret(apiSecretName);
    const { openai_api, OPENAI_API_KEY, API } = JSON.parse(apiSecret);
    const apiKey = openai_api ?? OPENAI_API_KEY ?? API;
    if (!apiKey) throw new Error('Secret must contain openai_api, OPENAI_API_KEY, or API');
    const openai = new OpenAI({ apiKey });

    const userContent = buildPrompt(payload, misconceptions, learningScienceSection, graphStandards);

    const completion = await openai.chat.completions.create({
      model: MODEL,
      reasoning_effort: REASONING_EFFORT,
      store: false,
      messages: [
        { role: 'system', content: 'You are an expert K-12 math instructional coach. Output exclusively valid JSON.' },
        { role: 'user', content: userContent },
      ],
      response_format: zodResponseFormat(NeedResponse, 'instructionalNeeds'),
    });

    const raw = completion.choices[0]?.message?.content;
    if (!raw) throw new Error('Empty completion content');
    const structured = NeedResponse.parse(JSON.parse(raw));
    const { needs, rejected, missing, positionMatches } = validateOutput(structured, misconceptions);
    if (positionMatches) console.warn(`[microcoachv2LLMGenInstrNeed] ${positionMatches} need(s) paired by position because the title did not match — check the reply order`);

    console.log(formatNeedLog(needs));
    console.log(`[microcoachv2LLMGenInstrNeed] ${needs.length}/${misconceptions.length} needs, ${rejected.length} rejected, ${missing.length} missing`);
    if (rejected.length) console.warn('[microcoachv2LLMGenInstrNeed] rejected:', JSON.stringify(rejected));
    if (missing.length) console.warn('[microcoachv2LLMGenInstrNeed] no need returned for:', JSON.stringify(missing));

    return JSON.stringify({
      ok: true,
      needs,
      rejected,
      missing,
      positionMatches,
      ...(wantTrace && {
        _trace: {
          resolvedPrompt: userContent,
          model: MODEL,
          usage: completion.usage ?? null,
          graphStandardCodes: (learningScienceData?.standards ?? []).map((s) => s.code),
          learningScienceSectionChars: learningScienceSection.length,
          subCalls: [{ label: 'instructional-need', model: MODEL, usage: completion.usage ?? null, fellBack: false }],
        },
      }),
    });
  } catch (error) {
    console.error('[microcoachv2LLMGenInstrNeed] Error', {
      timestamp: new Date().toISOString(),
      message: error?.message,
      stack: error?.stack,
    });
    return JSON.stringify({ ok: false, error: { message: error?.message ?? String(error) } });
  }
};
