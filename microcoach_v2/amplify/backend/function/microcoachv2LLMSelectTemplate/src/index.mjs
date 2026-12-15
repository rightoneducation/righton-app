/**
 * microcoachv2LLMSelectTemplate — top two activity templates per instructional need.
 *
 * For each need from microcoachv2LLMGenInstrNeed, selects the two activity templates
 * (from util/activityLibrary.json) whose primary instructional move best fits the
 * need, the misconception, the student response data, the mathematical content and
 * the lesson context — not the type of question or distractor. One model call covers
 * every need in the session, so the "two different templates when both are strong"
 * rule can be applied across needs and the library is paid for once.
 *
 * Prompt layout is deliberate: the library render is static across sessions and sits
 * FIRST, ahead of any session data, so OpenAI's exact-prefix prompt caching applies
 * to it. `_trace.usage.prompt_tokens_details.cached_tokens` shows whether it landed.
 *
 * Input (`event.arguments.input` from AppSync, or `event.input` from a direct
 * invoke), all JSON strings:
 *   needs           [{ title, description, learningScienceConnection, ccssStandard,
 *                      wrongAnswers, studentCount, studentPercent,
 *                      instructionalNeed: { text, teacherRole, evidenceUsed },
 *                      priorityRank, isRecommendedFocus, rubric,
 *                      rationale: { priorityRank, prerequisiteGaps, forwardImpact,
 *                                   recurrence, whyThisNeed, ... } }]
 *   classroomData   { classroom, ppq (questions + confidenceStats), wrongAnswerDist }
 *   assessmentType  'multiple_choice' | 'open_response'   (default multiple_choice)
 *   rightOnGames    optional [{ title, ccssStandards, description }] — RightOn! is
 *                   only selectable when this is supplied
 *   trace           boolean — echo `_trace`
 *
 * Output: { ok: true, selections: [{ title, picks: [{ templateId, instructionalFit,
 * instructionalApproach, studentsDo, rationale, distinctFrom }], noFitReason,
 * distinctInstructionalMoves, considered: [{ templateId, whyNot }] }],
 * rejected } — one per need, matched by position then exact title. `instructionalFit`
 * is the Wave 2 doc's 0–3 Instructional Fit scale (§3b, mirrored in util/config.json
 * from microcoachv2ScoresCalc/src/activityRubric.json). Picks below that gate are
 * DROPPED rather than returned flagged. Two picks is the target: the doc (Dec 3,
 * Overview + Activity Library) gives every misconception two recommendations, and
 * when only one template fits strongly the second uses that same template with a
 * different problem (`distinctFrom`). One pick survives only when the second was
 * dropped, and none only when no template fits. A dropped pick is recorded in
 * `rejected` with its fit so the trace still shows it was considered.
 * On failure: { ok: false, error: { message } }.
 */

import { loadSecret } from './util/loadsecrets.mjs';
import { loadLibrary, formatForSelection } from './util/activityLibrary.mjs';
import { matchByTitle } from './util/matchByTitle.mjs';
import { OpenAI } from 'openai';
import { zodResponseFormat } from 'openai/helpers/zod';
import { z } from 'zod';
import { processClaims } from './util/processClaims.mjs';
import config from './util/config.json' assert { type: 'json' };
import { streamedCompletion } from './util/debugStream.mjs';

const sc = config?.selectTemplate ?? {};
const MODEL = sc.model ?? 'gpt-5.4-mini';
// gpt-5.4-mini's default reasoning effort is none, where gpt-5-mini reasoned by
// default, so it is set on every call (2026-12-11: gpt-5-mini shut down).
const REASONING_EFFORT = sc.reasoningEffort ?? 'medium';
const TOP_N = 2; // the target per need; the same template twice when only one fits (doc, Dec 3)
const FIT = sc.instructionalFit ?? {};
const FIT_THRESHOLD = FIT.threshold ?? 2;
const FIT_LEVELS = FIT.levels ?? {};
const FIT_EXAMPLES = FIT.examples ?? null;

const library = loadLibrary();
const TEMPLATE_IDS = library.templates.map((t) => t.id);
const CATALOG_ONLY = new Set(library.templates.filter((t) => t.requiresCatalog).map((t) => t.id));

// ── Schema ────────────────────────────────────────────────────────────────────

const templateIdSchema = z.enum(TEMPLATE_IDS);

const Pick = z.object({
  templateId: templateIdSchema,
  instructionalFit: z.number().int().min(0).max(3).describe(`0–3 on the Instructional Fit scale given: 3 exceptional, 2 strong, 1 partial, 0 poor. Do not return a pick below ${FIT_THRESHOLD}; leave it out instead.`),
  instructionalApproach: z.string().describe('The instructional move this template would enact for THIS need, as a short phrase — "contrast correct and incorrect interpretations", "investigate the reasoning behind the error". Not the template name, and not a restatement of the need.'),
  // The move alone left both activities free to land on the same student task
  // (v32: two activities that both had students find the wrong coefficient and
  // rewrite). Saying what students do, per pick, is what the activity is then
  // built to and what the other activity is told to differ from.
  studentsDo: z.string().describe('What students actually do in this activity, in one concrete sentence: what they look at, and what they produce or decide. With two picks, the two must differ in what students do, not only in the template — e.g. "Pairs test points to find where a classmate\'s shading went wrong and repair it" against "Pairs argue for or against the claim that satisfying one inequality is enough".'),
  rationale: z.string().describe('2-3 sentences: why this template\'s primary instructional move fits THIS need at that level, citing the evidence (linked wrong answers, confidence, conceptual depth, the need text). State what the chosen answers show before any reading of them, and give the reading as an interpretation: never assert how students reached their answers (e.g. that they solved correctly and then misreported). Name the fit, not the template description.'),
  distinctFrom: z.string().nullable().describe('Only when both picks use the same template: how the second activity would use a meaningfully different problem, context, or mathematical situation. Otherwise null.'),
});

const Considered = z.object({
  templateId: templateIdSchema,
  whyNot: z.string().describe('One sentence on why this template is a weaker fit for this need than the two selected, naming what about the reasoning in this need makes it weaker. A conceptual or procedural label alone is not a reason. For Spot the Slip, consider a worked example constructed from the evidence: is there a first step students could locate and repair?'),
});

const Selection = z.object({
  title: z.string().describe('The need\'s misconception title, copied exactly as given on its `- title:` line — not the "Need N" heading. This is the join key.'),
  picks: z.array(Pick).max(TOP_N).describe(`${TOP_N} picks whose instructional fit is ${FIT_THRESHOLD} or higher, strongest first: two different templates when both clear the threshold, otherwise the one template that does, twice, with \`distinctFrom\` on the second. An empty list only when no template clears it.`),
  noFitReason: z.string().nullable().describe('Only when `picks` is empty: one sentence on why no available template provides a strong instructional response to this need. Otherwise null.'),
  distinctInstructionalMoves: z.boolean().nullable().describe('With two picks, true when they ask students to do mathematically different things — not merely when they use different templates. Two activities that both amount to "explain the difference between these" are NOT distinct. Null when there are fewer than two picks.'),
  considered: z.array(Considered).describe('Every other available template, each with a reason it was not selected'),
});

const SelectResponse = z.object({
  selections: z.array(Selection).describe('One per need given, in the same order'),
});

// ── Prompt ────────────────────────────────────────────────────────────────────

const parseJson = (raw) => (typeof raw === 'string' ? JSON.parse(raw) : raw);
const pct = (x) => (x == null ? null : `${Math.round(x * 100)}%`);

// Static part: library + output instructions. Nothing session-specific may appear
// here, or the cache prefix breaks.
function buildStaticPrefix(rightOnAvailable) {
  return `
You are an expert K-12 math instructional coach choosing classroom activity templates.

${formatForSelection(library, { rightOnAvailable })}

## Instructional Fit

Score each pick 0–3 on whether the template provides an appropriate instructional response to the identified instructional need, misconception, student evidence, mathematical content, and instructional context — including whether it addresses what students most need to do next rather than simply addressing the topic or misconception at a surface level.

${Object.entries(FIT_LEVELS).sort((a, b) => Number(b[0]) - Number(a[0])).map(([k, v]) => `- **${k}** — ${v}`).join('\n')}
${FIT_EXAMPLES ? `
Example. ${FIT_EXAMPLES.context}
${['3', '2', '1', '0'].filter((k) => FIT_EXAMPLES[k]).map((k) => `- ${k}: ${FIT_EXAMPLES[k]}`).join('\n')}
` : ''}
A pick scoring below ${FIT_THRESHOLD} is a weak recommendation. Select the template whose core instructional move best enables the response identified in the need, not simply the template most commonly associated with the misconception.

## Output

For EACH need, in the same order given:
- \`picks\`: ${TOP_N} picks whose instructional fit is ${FIT_THRESHOLD} or higher, highest first. Judge fit on the template's primary instructional move against the need, the misconception, the student response data, the mathematical content and the lesson context. Every need gets two recommendations. Use two different templates when both clear the threshold. When only one template clears it, return that template twice — two activities built on meaningfully different problems, contexts, or mathematical situations — and say in \`distinctFrom\` how the second differs. Never return a template below the threshold just to create variety. Only when no template clears the threshold, return an empty list and say why in \`noFitReason\`.
- \`instructionalApproach\`: for each pick, the instructional move that template would enact for this need, as a short phrase. Two picks may use different templates and still describe the same move; say what each would actually have students do.
- \`studentsDo\`: for each pick, what students actually do in that activity, in one concrete sentence: what they look at and what they produce or decide. With two picks, make the two genuinely different student experiences — a different problem or representation to work with, a different question to answer, a different thing to produce. If you cannot make them different, the second pick is not adding a recommendation.
- \`distinctInstructionalMoves\`: with two picks, true only when they ask students to do mathematically different things — different templates alone do not make them distinct. Null when there are fewer than two picks.
- \`considered\`: every other available template with one sentence on why it is weaker here.
- \`rationale\` must cite the evidence for THIS need — the linked wrong answers, what students chose, confidence, severity, the need text — not restate the template's description.
- A template marked UNAVAILABLE must not appear in \`picks\`; list it under \`considered\` with whyNot "unavailable".

Return JSON matching the schema.
`.trim();
}

// Session part: only the questions the needs link to, then the needs themselves.
function buildSessionSection({ assessmentType, classroom, ppq, wrongAnswerDist, rightOnGames, needs }) {
  const out = [];
  out.push('## Session');
  out.push(`- Assessment type: ${assessmentType}`);
  out.push(`- Subject: ${classroom?.subject ?? 'Math'} · Class size: ${classroom?.cohortSize ?? 'unknown'}`);

  // Questions any need links to, with the evidence the templates' fit criteria ask about.
  const linkedQ = new Set(needs.flatMap((n) => (n.wrongAnswers ?? []).map((w) => w.questionNumber)));
  const confBy = new Map((ppq?.confidenceStats ?? []).map((c) => [c.questionNumber, c]));
  const questions = (ppq?.questions ?? []).filter((q) => linkedQ.has(q.questionNumber)).sort((a, b) => a.questionNumber - b.questionNumber);
  if (questions.length) {
    out.push('', '## Linked questions');
    for (const q of questions) {
      const conf = confBy.get(q.questionNumber);
      const head = `### Q${q.questionNumber} (standard: ${q.ccssStandard || 'session'}, correct: ${q.correctAnswer ?? '?'}, ${pct(q.classPercentCorrect) ?? '?'} correct${conf?.highConfWrongPct != null ? `, highConfWrongPct ${conf.highConfWrongPct}` : ''})`;
      out.push(head);
      if (q.questionText) out.push(`Question: ${q.questionText}`);
      const dist = wrongAnswerDist?.[q.questionNumber] ?? {};
      for (const o of q.answerChoices ?? []) {
        const letter = String(o.letter).toUpperCase();
        const n = Object.entries(dist).filter(([a]) => String(a).toUpperCase().includes(letter)).reduce((s, [, c]) => s + c, 0);
        out.push(`  ${letter}.${o.content ? ` ${o.content}` : ''}${o.isCorrect ? '  [correct]' : `  — ${n} student${n === 1 ? '' : 's'}`}`);
      }
    }
  }

  if (rightOnGames?.length) {
    out.push('', '## Available RightOn! games');
    for (const g of rightOnGames) out.push(`- ${g.title}${g.ccssStandards?.length ? ` (${g.ccssStandards.join(', ')})` : ''}${g.description ? `: ${g.description}` : ''}`);
  }

  out.push('', '## Needs');
  needs.forEach((n, i) => {
    const r = n.rationale ?? {};
    const need = n.instructionalNeed ?? {};
    // The heading carries only the title: it is the join key the model echoes back,
    // so nothing else may share the line.
    out.push('', `### Need ${i + 1}`, `- title: ${n.title}`);
    const rank = n.priorityRank ?? r.priorityRank;
    if (rank != null) out.push(`- priority (given): #${rank}${n.isRecommendedFocus ? ' — Recommended Focus' : ''}`);
    if (n.rubric?.scores?.conceptualDepth != null) out.push(`- conceptual depth (given): ${n.rubric.scores.conceptualDepth} of 3`);
    out.push(`- standard: ${n.ccssStandard ?? 'unknown'}`);
    if (n.description) out.push(`- error: ${n.description}`);
    if (n.learningScienceConnection) out.push(`- learning science: ${n.learningScienceConnection}`);
    const refs = (n.wrongAnswers ?? []).map((w) => `Q${w.questionNumber}${String(w.letter ?? '').toUpperCase()}`);
    out.push(`- linked wrong answers: ${refs.join(', ') || 'none'}`);
    out.push(`- reach: ${n.studentCount != null ? `${n.studentCount} students${n.studentPercent != null ? ` (${pct(n.studentPercent)})` : ''}` : 'not counted'}`);
    out.push(`- instructional need: ${need.text ?? '(none)'}`);
    if (need.teacherRole) out.push(`- teacher role: ${need.teacherRole}`);
    if (need.evidenceUsed?.length) out.push(`- evidence used: ${need.evidenceUsed.join(' | ')}`);
    if (r.confidenceSignal) out.push(`- confidence signal: ${r.confidenceSignal}`);
    if (r.prerequisiteGaps?.length) out.push(`- prerequisite gaps: ${r.prerequisiteGaps.join(', ')}`);
    if (r.forwardImpact?.length) out.push(`- forward impact: ${r.forwardImpact.join(', ')}`);
    if (r.recurrence) out.push(`- recurrence: ${r.recurrence}`);
    if (r.whyThisNeed) out.push(`- why this need: ${r.whyThisNeed}`);
  });
  return out.join('\n');
}

// ── Validate ──────────────────────────────────────────────────────────────────

function validateOutput(structured, needs, rightOnAvailable) {
  const rows = structured.selections ?? [];
  const seen = new Set();
  const rejected = [];
  const selections = [];
  let positionMatches = 0;

  rows.forEach((s, pos) => {
    const t = String(s.title ?? '').trim();
    const { index: idx, matchedBy } = matchByTitle(s.title, needs, pos, rows.length);
    if (idx == null) { rejected.push({ title: s.title, reason: 'unmatched' }); return; }
    if (seen.has(idx)) { rejected.push({ title: s.title, reason: 'duplicate' }); return; }
    if (matchedBy === 'position') positionMatches += 1;

    const picks = [];
    for (const p of s.picks ?? []) {
      if (!TEMPLATE_IDS.includes(p.templateId)) { rejected.push({ title: t, templateId: p.templateId, reason: 'unknownTemplate' }); continue; }
      if (CATALOG_ONLY.has(p.templateId) && !rightOnAvailable) { rejected.push({ title: t, templateId: p.templateId, reason: 'requiresCatalog' }); continue; }
      // Below the gate the pick is dropped, not returned flagged: the doc is
      // explicit that a template should not be forced when none fits. Recorded with
      // its fit so the trace still shows it was considered and how weakly it scored.
      if (p.instructionalFit < FIT_THRESHOLD) {
        rejected.push({ title: t, templateId: p.templateId, instructionalFit: p.instructionalFit, reason: 'belowThreshold' });
        continue;
      }
      picks.push({
        templateId: p.templateId,
        instructionalFit: p.instructionalFit,
        instructionalApproach: p.instructionalApproach,
        studentsDo: p.studentsDo ?? null,
        rationale: p.rationale,
        distinctFrom: p.distinctFrom ?? null,
      });
    }
    // Fewer than two is kept (the need still gets its activity) and warned below;
    // only more than the maximum is wrong.
    if (picks.length > TOP_N) { rejected.push({ title: t, reason: `expected at most ${TOP_N} picks, got ${picks.length}` }); return; }
    // Highest fit first regardless of the order returned.
    picks.sort((a, b) => b.instructionalFit - a.instructionalFit);

    // The same-template and distinctness rules only mean anything with a pair.
    let distinctInstructionalMoves = null;
    if (picks.length === 2) {
      // A same-template pair keeps its distinctFrom on whichever pick ends up second.
      if (picks[0].templateId === picks[1].templateId && !picks[1].distinctFrom && picks[0].distinctFrom) {
        picks[1].distinctFrom = picks[0].distinctFrom; picks[0].distinctFrom = null;
      }
      if (picks[0].templateId === picks[1].templateId && !picks[1].distinctFrom) {
        rejected.push({ title: t, reason: 'sameTemplateWithoutDistinctFrom' }); return;
      }
      // The model judges distinctness, because two differently worded approaches can
      // still be the same move and only it can read that. Code catches the one case
      // it cannot be wrong about: the two phrases are literally the same.
      const norm = (x) => String(x ?? '').toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
      distinctInstructionalMoves = s.distinctInstructionalMoves === true;
      if (distinctInstructionalMoves && norm(picks[0].instructionalApproach) === norm(picks[1].instructionalApproach)) {
        console.warn(`[microcoachv2LLMSelectTemplate] "${t}": claimed distinct moves but both read "${picks[0].instructionalApproach}" — recording as not distinct`);
        distinctInstructionalMoves = false;
      }
    }
    if (picks.length === 0) {
      console.warn(`[microcoachv2LLMSelectTemplate] "${t}": no template cleared fit ${FIT_THRESHOLD}${s.noFitReason ? ` — ${s.noFitReason}` : ''}`);
    } else if (picks.length === 1) {
      console.warn(`[microcoachv2LLMSelectTemplate] "${t}": one pick (${picks[0].templateId}) where two are expected — the same template twice was not returned`);
    }

    seen.add(idx);
    selections.push({
      title: needs[idx].title,
      picks,
      noFitReason: picks.length === 0 ? (s.noFitReason ?? null) : null,
      distinctInstructionalMoves,
      considered: (s.considered ?? []).filter((c) => TEMPLATE_IDS.includes(c.templateId)),
    });
  });
  return { selections, rejected, positionMatches };
}

function formatSelectionLog(selections, needs) {
  const rank = new Map(needs.map((n) => [n.title, n.priorityRank ?? n.rationale?.priorityRank ?? null]));
  const lines = [`[microcoachv2LLMSelectTemplate] ${selections.length} selection(s):`];
  [...selections].sort((a, b) => (rank.get(a.title) ?? 99) - (rank.get(b.title) ?? 99)).forEach((s) => {
    lines.push(`#${rank.get(s.title) ?? '?'} ${s.title}`);
    if (s.picks.length === 0) lines.push(`   ⚠ no template cleared fit ${FIT_THRESHOLD}${s.noFitReason ? ` — ${s.noFitReason}` : ''}`);
    else if (s.picks.length === 1) lines.push('   ⚠ only one template cleared the threshold');
    else if (s.distinctInstructionalMoves === false) lines.push('   ⚠ the two picks enact the same instructional move');
    s.picks.forEach((p, i) => {
      lines.push(`   ${i + 1}. ${p.templateId} (fit ${p.instructionalFit}/3) — ${p.instructionalApproach}`);
      lines.push(`      ${p.rationale}`);
      if (p.distinctFrom) lines.push(`      distinct from pick 1: ${p.distinctFrom}`);
    });
    lines.push('');
  });
  return lines.join('\n');
}

// ── Rationale rewrite ───────────────────────────────────────────────────────

function rationaleRewritePrompt(flagged) {
  return `
Each rationale below explains why a classroom activity fits a misconception. Each one states, as a fact, how students reached their answers. The chosen answers show what students chose, never how they got there.

Rewrite each rationale:
- State what the chosen answers show as the evidence, and give the reading of them as an interpretation: "the wrong answers suggest students may be treating...", "this pattern is consistent with...".
- Never say how students reached an answer, what they did, found, had, knew or are doing.
- Keep everything else: the evidence it cites (questions, answer choices, percentages, confidence), the reason the activity fits, and its length of 2-3 sentences. Add no new facts.

${flagged.map((f, i) => `- r${i} [${f.title} / ${f.pick.templateId}]: ${JSON.stringify(f.pick.rationale)}\n  The claim: "${f.match}"`).join('\n')}
`.trim();
}

// ── Handler ───────────────────────────────────────────────────────────────────

export const handler = async (event) => {
  const apiSecretName = process.env.API_SECRET_NAME;
  if (!apiSecretName) throw new Error('API_SECRET_NAME environment variable is required');

  const input = event?.arguments?.input ?? event?.input ?? {};
  const wantTrace = input.trace === true;

  try {
    const needs = parseJson(input.needs);
    if (!Array.isArray(needs) || needs.length === 0) {
      throw new Error('needs is required and must be a non-empty array');
    }
    if (input.classroomData == null) throw new Error('classroomData is required');
    const { classroom, ppq, wrongAnswerDist } = parseJson(input.classroomData);
    const assessmentType = input.assessmentType ?? 'multiple_choice';
    const rightOnGames = parseJson(input.rightOnGames ?? null) ?? [];
    const rightOnAvailable = Array.isArray(rightOnGames) && rightOnGames.length > 0;

    const apiSecret = await loadSecret(apiSecretName);
    const { openai_api, OPENAI_API_KEY, API } = JSON.parse(apiSecret);
    const apiKey = openai_api ?? OPENAI_API_KEY ?? API;
    if (!apiKey) throw new Error('Secret must contain openai_api, OPENAI_API_KEY, or API');
    const openai = new OpenAI({ apiKey });

    const staticPrefix = buildStaticPrefix(rightOnAvailable);
    const sessionSection = buildSessionSection({ assessmentType, classroom, ppq, wrongAnswerDist, rightOnGames, needs });
    const userContent = `${staticPrefix}\n\n${sessionSection}`;

    const params = {
      model: MODEL,
      reasoning_effort: REASONING_EFFORT,
      store: false,
      messages: [
        { role: 'system', content: 'You are an expert K-12 math instructional coach. Output exclusively valid JSON.' },
        { role: 'user', content: userContent },
      ],
      response_format: zodResponseFormat(SelectResponse, 'selectTemplate'),
    };
    const select = async () => {
      const completion = input.debugStream === true
        ? await streamedCompletion(openai, params, { tag: '[microcoachv2LLMSelectTemplate] select-template', retries: input.debugStreamRetries ?? 0 })
        : await openai.chat.completions.create(params);
      const raw = completion.choices[0]?.message?.content;
      if (!raw) throw new Error('Empty completion content');
      const structured = SelectResponse.parse(JSON.parse(raw));
      return { completion, ...validateOutput(structured, needs, rightOnAvailable) };
    };
    let attempt = await select();
    const subCalls = [{ label: 'select-template', model: MODEL, usage: attempt.completion.usage ?? null, fellBack: false }];
    // A rationale that states how students got their answers as fact is rewritten,
    // that sentence only. Regenerating the whole selection did not remove a single
    // claim (v80, v82): the model writes the same kind of sentence again. One call,
    // made only when the check fires; it touches nothing but the flagged
    // rationales, a rewrite is kept only when it passes the same check, and on any
    // failure the originals stay.
    const flagged = attempt.selections.flatMap((sel) => (sel.picks ?? []).flatMap((pick) => {
      const [claim] = processClaims([{ title: sel.title, picks: [pick] }]);
      return claim ? [{ title: sel.title, pick, match: claim.match }] : [];
    }));
    if (flagged.length) {
      try {
        const completion = await openai.chat.completions.create({
          model: MODEL,
          reasoning_effort: REASONING_EFFORT,
          store: false,
          messages: [
            { role: 'system', content: 'You are an expert K-12 math instructional coach. Output exclusively valid JSON.' },
            { role: 'user', content: rationaleRewritePrompt(flagged) },
          ],
          response_format: zodResponseFormat(
            z.object(Object.fromEntries(flagged.map((_, i) => [`r${i}`, z.object({ rationale: z.string() })]))),
            'rationaleRewrite',
          ),
        });
        const raw = completion.choices[0]?.message?.content;
        if (!raw) throw new Error('Empty completion content');
        const result = JSON.parse(raw);
        const rewritten = [];
        const left = [];
        flagged.forEach((f, i) => {
          const next = String(result[`r${i}`]?.rationale ?? '').trim();
          const stillClaims = next ? processClaims([{ title: f.title, picks: [{ ...f.pick, rationale: next }] }]) : [];
          if (next && stillClaims.length === 0) {
            rewritten.push({ title: f.title, templateId: f.pick.templateId, before: f.pick.rationale, after: next });
            f.pick.rationale = next;
          } else {
            left.push({ title: f.title, templateId: f.pick.templateId, match: stillClaims[0]?.match ?? f.match });
          }
        });
        subCalls.push({ label: 'rationale-rewrite', model: MODEL, usage: completion.usage ?? null, rewritten, left, fixed: left.length === 0 });
        if (left.length) console.warn('[microcoachv2LLMSelectTemplate] rationale claims left after rewrite:', JSON.stringify(left));
      } catch (err) {
        console.warn('[microcoachv2LLMSelectTemplate] rationale rewrite failed — keeping the originals:', err?.message);
        subCalls.push({
          label: 'rationale-rewrite', model: MODEL, usage: null, rewritten: [], fixed: false, reason: err?.message ?? 'error',
          left: flagged.map((f) => ({ title: f.title, templateId: f.pick.templateId, match: f.match })),
        });
      }
    }
    const { completion, selections, rejected, positionMatches } = attempt;
    if (positionMatches) console.warn(`[microcoachv2LLMSelectTemplate] ${positionMatches} selection(s) paired by position because the title did not match — check the reply order`);

    console.log(formatSelectionLog(selections, needs));
    console.log(`[microcoachv2LLMSelectTemplate] ${selections.length}/${needs.length} selections, ${rejected.length} rejected, cached prompt tokens: ${completion.usage?.prompt_tokens_details?.cached_tokens ?? 0}`);
    if (rejected.length) console.warn('[microcoachv2LLMSelectTemplate] rejected:', JSON.stringify(rejected));

    return JSON.stringify({
      ok: true,
      selections,
      rejected,
      guards: subCalls.filter((c) => c.label !== 'select-template'),
      ...(wantTrace && {
        _trace: {
          resolvedPrompt: userContent,
          model: MODEL,
          usage: completion.usage ?? null,
          staticPrefixChars: staticPrefix.length,
          sessionSectionChars: sessionSection.length,
          rightOnAvailable,
          subCalls,
        },
      }),
    });
  } catch (error) {
    console.error('[microcoachv2LLMSelectTemplate] Error', {
      timestamp: new Date().toISOString(),
      message: error?.message,
      stack: error?.stack,
    });
    return JSON.stringify({ ok: false, error: { message: error?.message ?? String(error) } });
  }
};
