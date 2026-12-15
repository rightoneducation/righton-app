import { loadSecret } from './util/loadsecrets.mjs';
// Copy of microcoachv2LLMGenInstrNeed/src/util/formatLearningScience.mjs — each Lambda
// bundles its own src, so shared util is duplicated the same way loadsecrets.mjs is.
import { formatLearningScience } from './util/formatLearningScience.mjs';
import { OpenAI } from 'openai';
import { zodResponseFormat } from 'openai/helpers/zod';
import { z } from 'zod';
import config from './util/config.json' assert { type: 'json' };
import { linkWrongOptions } from './util/linkOptions.mjs';
import { optionFactsFor, factsLine } from './util/optionFacts.mjs';

/**
 * microcoachv2LLMGenMisconception — extracts the misconceptions behind a PPQ's wrong
 * answer options from the questions themselves.
 *
 * The pilot documents carried a teacher-authored Distractors column naming the error
 * behind each wrong option; new documents do not, so the mapping between wrong
 * answers and misconceptions has to be generated here. The only inputs are the
 * question stem and option content where the document provides them, plus how many
 * students chose each option.
 *
 * Input (`event.arguments.input` from AppSync, or `event.input` from a direct
 * invoke), all JSON strings:
 *   questions  [{ questionNumber, ccssStandard, correctAnswer, classPercentCorrect,
 *                 questionText?, answerChoices: [{ letter, isCorrect, content?,
 *                 studentCount? }] }]
 *   context              { subject?, ccssStandards? }
 *   learningScienceData  { standards: KgQueryType[] } — the knowledge-graph payload
 *                        for the session's standards, masked by the eval condition
 *   trace                boolean — echo `_trace` (resolved prompt, model, usage)
 *
 * Output: { ok: true, misconceptions: [{ description, title,
 * learningScienceConnection, wrongAnswers: [{ questionNumber, letter }] }], questions: [{ questionNumber, options: [{ letter,
 * text, confidence }] }], rejected } — wrong options only. A model reference that does
 * not match an input option is dropped rather than repaired. The misconception list
 * is also written to the log as one readable block. On failure: { ok: false,
 * error: { message } }.
 */

const gc = config?.genMisconception ?? {};
const ws = config?.writingStyle ?? {};
export const MODEL   = gc.model ?? 'gpt-5.4-mini';
// gpt-5.4-mini's default reasoning effort is none, where gpt-5-mini reasoned by
// default, so it is set on every call (2026-12-11: gpt-5-mini shut down).
const REASONING_EFFORT = gc.reasoningEffort ?? 'medium';
const MAX_WORDS      = gc.maxWordsPerText ?? 25;
const STYLE_EXAMPLES = gc.styleExamples ?? [];
// The linking checks (util/linkOptions.mjs). On unless config turns it off, so a bad
// deploy can be rolled back by config alone.
const LINK_STEP = gc.linkStep !== false;

// ── Schema ────────────────────────────────────────────────────────────────────

// Step 1 of the task: the misconception list, each mapped to the wrong options it
// produces. Declared before `questions` so the model commits to the list before
// writing the per-option text derived from it.
/**
 * A linked wrong option, with what that option's own value shows.
 *
 * `explanation` exists to make an existing rule checkable. The prompt's merge/split
 * block already ends "The misconception's description must name the reasoning in a
 * way that explains every option listed under it. If it cannot, split." — but with a
 * bare (questionNumber, letter) pair there was nothing to check it against, and the
 * failure it was written to prevent kept happening at the cluster level: a
 * misconception claiming Q3A (0,-5) and Q3C (0,5) as "set one variable to zero"
 * accounts for neither y value, since the system's own answer (5,0) has y = 0.
 *
 * Asked per option, that claim has to be written out twice and stops being available.
 * It stays prose about reasoning rather than a transformation label, because a closed
 * set of transformations ("swapped", "sign flip") would just be procedural
 * descriptions — more of what this is meant to remove.
 */
const WrongAnswerRef = z.object({
  questionNumber: z.number().describe('The question number exactly as given'),
  letter: z.string().describe('The option letter exactly as given — wrong options only'),
  check: z.string().describe(
    'Test THIS option\'s value in the question before explaining it: which condition, equation or graph feature it gets wrong, and the exact comparison that shows it, e.g. "$(3,1)$: $1 \\geq 3+2$ is $1 \\geq 5$, false". Then ask whether the misconception\'s reasoning produces that failure. If it does not, leave the option out.',
  ),
  explanation: z.string().describe(
    'What THIS option\'s own value shows about the reasoning. Account for the actual value, not just the letter: name the numbers or features that distinguish it from the correct answer and from the other options. If the misconception does not determine this option\'s value, it is not the explanation for it — leave the option out.',
  ),
});

// Key order mirrors parts (a)–(d) of the prompt's output instructions.
const MisconceptionOut = z.object({
  description: z.string().describe('(a) The reasoning the chosen answers point to, tailored to the actual steps required to arrive at them — written as the interpretation the evidence supports, tied to what students chose, not as a fact about what they think'),
  title: z.string().describe('(b) A precise title focused on the conceptual error itself'),
  learningScienceConnection: z.string().describe('(c) The mathematical relationship this error breaks — which idea from the standard, its learning components, or its prerequisites the student is not coordinating. A mathematical claim about this error, never a learning-science category.'),
  evidenceBasis: z.enum(['grounded', 'inferred']).describe(
    '(d) "grounded" only when the option text itself states the reasoning; "inferred" otherwise, including a value the reasoning reproduces exactly (the same two numbers in the wrong order) and any bare point or number that merely fails a condition, since many routes reach it. Deliberately not called "confidence" — that word already names the students\' 1-5 self-rating and the per-option grounding label.',
  ),
  wrongAnswers: z.array(WrongAnswerRef).describe(
    'Every wrong option, across all questions, that a student holding this misconception would choose. An option may appear under more than one misconception.',
  ),
});

const OptionText = z.object({
  letter: z.string().describe('The option letter, exactly as given'),
  text: z.string().describe(
    `One sentence, at most ${MAX_WORDS} words, naming the specific procedural or conceptual error a student who chose this option most likely made`,
  ),
  confidence: z.enum(['grounded', 'inferred']).describe(
    '"grounded" when the option content or question text supports the error named; "inferred" when it was derived only from the standard or the response counts',
  ),
});

const QuestionOut = z.object({
  questionNumber: z.number(),
  options: z.array(OptionText).describe('WRONG options only — never the correct answer'),
});

/**
 * The response schema depends on the session: `ccssStandard` is an enum over the
 * standards this quiz assesses, so the model cannot answer with a code we did not
 * ask about. With fewer than two codes there is nothing to choose between, so the
 * field is omitted and the caller keeps its own fallback — `z.enum` also needs a
 * non-empty member list, which an empty `ccssStandards` would not give it.
 */
export function buildGenResponse(sessionCodes) {
  const codes = (sessionCodes ?? []).map((c) => String(c ?? '').trim()).filter(Boolean);
  const misconception = codes.length > 1
    ? MisconceptionOut.extend({
      ccssStandard: z.enum(codes).describe(
        '(e) Which of the standards listed under "Standards assessed" this misconception sits under — the standard the LINKED QUESTIONS assess, chosen from that list exactly. Never a code outside it.',
      ),
    })
    : MisconceptionOut;
  return z.object({
    misconceptions: z.array(misconception).describe('Step 1 — the set of misconceptions surfaced by this quiz'),
    questions: z.array(QuestionOut).describe('Step 2 — the per-option error text, derived from the misconceptions above'),
  });
}

// ── Prompt ────────────────────────────────────────────────────────────────────

export const parseJson = (raw) => (typeof raw === 'string' ? JSON.parse(raw) : raw);

function formatQuestion(q) {
  const pct = q.classPercentCorrect != null
    ? `${Math.round(q.classPercentCorrect * 100)}% correct`
    : 'percent correct unknown';
  const header = `### Q${q.questionNumber}  (standard: ${q.ccssStandard || 'unknown'}, correct: ${q.correctAnswer ?? '?'}, ${pct})`;
  const stem = q.questionText ? `Question: ${q.questionText}` : 'Question: (stem not provided)';
  // Exact facts about each chosen point (util/optionFacts.mjs), so links rest on
  // which conditions a value meets rather than on the model's own arithmetic.
  const facts = optionFactsFor(q);
  const rows = (q.answerChoices ?? []).map((o) => {
    const letter = String(o.letter ?? '').toUpperCase();
    const parts = [`${letter}.`];
    parts.push(o.content ? o.content : '(option content not provided)');
    if (o.isCorrect) parts.push('[CORRECT ANSWER — do not describe]');
    else if (o.studentCount != null) parts.push(`— ${o.studentCount} student${o.studentCount === 1 ? '' : 's'} chose this.${factsLine(facts[letter])}`);
    return `  ${parts.join(' ')}`;
  });
  return `${header}\n${stem}\n${rows.join('\n')}`;
}

// ── LaTeX in the output ───────────────────────────────────────────────────────
// Copied from microcoachv2NextStepOption/src/index.mjs (each Lambda is its own
// package): the descriptions and explanations now carry LaTeX, and the same
// JSON-escape damage ("\\frac" parsed into a form feed + "rac") applies here.
/**
 * Strip control characters from every string in the generated activity.
 *
 * The model reaches for them as invisible separators when a field asks for an
 * "inline sequence". Nothing renders them, so the page looks right while the bytes
 * travel on into the PDF and the database. Tabs and newlines are kept.
 */
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F​-‍﻿]/g;

/**
 * Put back LaTeX commands that JSON parsing turned into control characters.
 *
 * When the model writes a command with a single backslash inside its JSON
 * ("\rightarrow", "\frac", "\times", "\beta", "\neq"), the backslash and the
 * first letter form a valid JSON escape, so parsing yields a carriage return,
 * form feed, tab, backspace or newline followed by the rest of the command
 * ("ightarrow", "rac"). Run 10-09 v29 stored "12ightarrow 3y" this way. A carriage
 * return, tab, form feed or backspace directly before a letter is never intended
 * in this content, so it is restored wherever it appears. A newline before a
 * letter is ordinary prose outside math, so it is restored only inside $…$.
 * Must run before CONTROL_CHARS, which would otherwise delete the form feed and
 * backspace and leave "rac" and "egin" with nothing to show what they were.
 */
const LOST_ESCAPE_LETTER = { '\r': 'r', '\t': 't', '\f': 'f', '\b': 'b' };

// A relation symbol the model wrote as a literal "\u2265" escape or as the Unicode
// character itself, where the command was asked for. v37 stored "$\u2265$" this way
// (and lost the "$\leq$" beside it). Both become the command.
const RELATION_COMMAND = { '2264': '\\leq', '2265': '\\geq', '2260': '\\neq', '≤': '\\leq', '≥': '\\geq', '≠': '\\neq' };

function restoreLostEscapes(text) {
  return text
    .replace(/\\text(greater|less)(?![a-zA-Z])/g, (_, word) => (word === 'greater' ? '>' : '<'))
    .replace(/\\u(226[045])(?![0-9a-fA-F])/g, (_, code) => `${RELATION_COMMAND[code]} `)
    .replace(/\$[^$]*\$/g, (span) => span.replace(/[≤≥≠]/g, (c) => `${RELATION_COMMAND[c]} `))
    .replace(/(\\(?:leq|geq|neq)) +(?=[$}\s,.;:)]|$)/g, '$1')
    .replace(/[\r\t\f\b](?=[a-zA-Z])/g, (c) => `\\${LOST_ESCAPE_LETTER[c]}`)
    .replace(/\$\$[^$]*\$\$|\$[^$]*\$/g, (span) => span.replace(/\n(?=[a-zA-Z])/g, '\\n'));
}

function sanitizeStrings(value) {
  if (typeof value === 'string') {
    // Two or more backslashes before a letter or a space are an over-escaped command,
    // which LaTeX reads as a line break rather than the command meant. Strings
    // with a begin-environment (cases, aligned) keep theirs: there it is the row break.
    const cleaned = restoreLostEscapes(value).replace(CONTROL_CHARS, '');
    const unescaped = /\\begin\{/.test(cleaned) ? cleaned : cleaned.replace(/\\{2,}(?=[a-zA-Z ])/g, '\\');
    return unescaped.replace(/ {2,}/g, ' ').trim();
  }
  if (Array.isArray(value)) return value.map(sanitizeStrings);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, sanitizeStrings(v)]));
  }
  return value;
}

// The activity prompts' math rule (NextStepOption MATH_FORMATTING), scoped to
// the fields the app renders as math. Titles stay plain words: they are short
// noun phrases, and the admission checks read them for "(" and "or".
const MATH_FORMATTING = `## Math formatting
- In descriptions, wrong-answer explanations and question texts, use LaTeX for every mathematical expression: $...$ inline, $$...$$ for a standalone equation. Never use Unicode math symbols (≤ ≥ ≠ × ÷ √ π ½ ²) anywhere, inside the delimiters included, never a \\u escape such as \\u2265, and never caret/underscore notation outside the delimiters. Fractions are $\\frac{a}{b}$, inequalities $\\leq$ / $\\geq$ / $\\neq$, multiplication $\\times$. Every $...$ holds the math it stands for: never leave one empty, e.g. "$>$ versus $\\geq$", not "$>$ versus $$". Write each command with ONE backslash: never \\\\ (a line break) or \\  (a forced space). Never a placeholder symbol such as \\square or \\Box, and never \\textgreater or \\textless: write $>$ and $<$. Keep a whole expression inside one pair of delimiters, never split around punctuation: $(x, y)$, not $($x$, $y$)$. Plain prose stays plain English — only the math goes inside delimiters.
- Titles contain no math and no LaTeX: plain words only.`;

export function buildPrompt(questions, context, learningScienceData) {
  const examples = STYLE_EXAMPLES.map((e) => `- ${e}`).join('\n');
  const learningScienceSection = formatLearningScience(learningScienceData);
  return `
    You are an expert K-12 math instructional coach. You have received a set of multiple choice questions, containing both a correct answer and three wrong answers. The task
    is to analyze these multiple choice questions and identify the set of misconceptions that have been used to arrive at the wrong answers. It is important to note that all questions
    included in this are part of a single quiz activity, so the error that produces the wrong answer will probably be shared across multiple questions. Similarly, it is also important
    to note that some answer may have multiple misconceptions that could produce that wrong answer.

    As such, the first step in the task is to analyze the set of questions and identify the misconceptions the wrong answers actually support, mapped to the affected wrong answers. Account for what students chose rather than cataloguing everything that could in principle go wrong on this standard. 
    This set of questions is grouped per CCSS. Please integrate the Learning Science data into your analysis when generating the misconceptions. There should be
    some tangible connection to the missteps contained in the wrong answers, and what the CCSS is targeting.

    A misconception is a reasoning pattern, not an answer option.
    - Merge: when two wrong options — on the same question or different questions — are produced by the same reasoning, they are ONE misconception. List both under its wrongAnswers. Do not create a separate misconception for each option.
    - Keep separate: options that share a topic but come from different reasoning. "Forgot to find y" and "substituted into the wrong equation" are two misconceptions even though both are wrong answers to the same problem.
    - Do not merge across questions just because the questions share a standard or a skill. Merge across questions only when the same error would produce the wrong option on each.
    - One option may sit under two misconceptions only when its value is genuinely consistent with two different errors; say which reasoning each is.
    - The misconception's description must name the reasoning in a way that explains every option listed under it. If it cannot, split.
    - Where an option carries Facts, the reasoning must predict them. Two options of one question whose Facts differ (a different relation to the correct answer, or different conditions met) come from different reasoning: never list them under the same misconception.
    - Every wrong option that two or more students chose is listed under a misconception.

    The final output will be the set of misconceptions that are being surfaced in the classroom. Export only JSON.

    ## Context
    - Subject: ${context?.subject ?? 'Math'}
    - Standards assessed: ${(context?.ccssStandards ?? []).join(', ') || 'unknown'}

    ## Learning Science Data
    ${learningScienceSection}

    ## Style
    - One sentence, at most ${MAX_WORDS} words. Name the error directly; no preamble like "The student...".
    - Titles: ${ws.titles ?? 'Plain language. No hedging.'}
    - Descriptions: ${ws.descriptions ?? 'Concrete and specific. No hedging words.'}
    - Match the register of these real examples:
    ${examples}

    ${MATH_FORMATTING}

    ## Grounding rules
    - Infer the most plausible mathematical misconception supported by the response pattern and the question content. Do not assume an incorrect answer corresponds to a single known misconception: a distractor can be reached by more than one route, and the Wave 2 answer key says which option is correct without saying what any distractor represents.
    - When several readings fit the same option, pick the one its value actually supports and say what in the value supports it. If two readings genuinely fit, give two misconceptions — never one that hedges between them. A description offering alternatives ("sets a variable to zero, or another arbitrary value", "substitutes wrongly or omits y") is two misconceptions written as one.
    - Mark \`evidenceBasis\` "grounded" only when the option text itself states the reasoning. Mark it "inferred" otherwise, including a value the reasoning reproduces exactly (the same two numbers in the wrong order) and any bare point or number that merely fails a condition: what students chose is observed, how they got there is not, and many routes reach it.
    - Account for every wrong option students chose in numbers. Leaving one unclaimed is allowed and is sometimes the only honest answer — it says the option's value is not produced by any misconception identifiable from this evidence — but it is an exception you make deliberately, not a default. Claiming an option on a reading that does not produce its value is worse than leaving it out; silently dropping an option many students chose is also a failure.
    - Never describe the correct answer, and never build a misconception out of a feature the correct answer also has. If the correct answer is (5,0), "set a variable to zero" describes the key, not an error.
    - Never invent numbers that do not appear in the question or option content.

    ## Questions
    ${questions.map(formatQuestion).join('\n\n')}

    ## Output
    Report the misconceptions this evidence supports — as many as it takes to account
    for the wrong options students chose, and no more. There is no target number.
    Do not pad the list with errors you cannot tie to a specific option, and do not
    trim it to the point where options students chose in numbers go unexplained.

    Two parts, in this order:
    1. \`misconceptions\` — the misconceptions this quiz's wrong answers support
      a. a description of the reasoning that produces the specific wrong values students chose. It must determine those values: if the reasoning you describe would not land a student on the options you list, it is not the misconception behind them.
         Write it as the interpretation the answers support, starting from what was chosen: the answers are the evidence and the reasoning is the reading of them. Selected answers do not show that every student who chose them reasoned the same way, so never state the reasoning as a fact about what students think or believe. This is not hedging: commit to the one reading, without "often", "may" or "perhaps".
         Good: "Choosing $(0,5)$ where the system yields $(5,0)$ points to writing the solution components in the wrong order."
         Not: "Students believe the order of an ordered pair does not matter." — states a belief the answers cannot show.
         Not: "Sets one variable to zero instead of solving the system." — determines neither y = 5 nor y = -5, so it explains neither option.
      b. a precise title naming that reasoning. A plain noun phrase, no parentheticals, no "or".
         Good: "Swapped solution components"
         Not: "Wrong substitution or omitted y" — two misconceptions in one title.
      c. the mathematical relationship this error breaks: which specific idea from the standard, its learning components, or its prerequisites the student is not coordinating. Name the mathematics, not a learning-science category — never "working memory", "representational fluency", "strategy use", "cognitive load", or a named instructional strategy. Do not propose a remedy or solution.
         Good: "Treats the coefficients as graph features without coordinating them with the algebraic form the inequality must be rewritten into first."
         Not: "Reflects weak strategy use and incomplete conceptual understanding."
      d. \`evidenceBasis\`: "grounded" or "inferred", by the rule above.
      e. \`ccssStandard\`: which of the standards under "Standards assessed" this misconception sits under. Choose the standard the linked questions assess — the mathematics the student was actually doing — not the standard a remediation would target. Use one of the listed codes exactly.
      f. \`wrongAnswers\`: the options it produces. For each, first write \`check\`: test the value in the question and state the exact comparison it fails. Link the option only if this misconception's reasoning produces that failure: a reading about ordering negative numbers cannot explain an option whose failing comparison involves no negative numbers. Then write its \`explanation\` of what the value shows, as a complete sentence. Group across questions; an option may sit under more than one misconception only when its value is genuinely consistent with both. If you cannot write the explanation for an option, do not list it.
    2. \`questions\` — for each question, one \`text\` line per WRONG option naming the error a student who chose it most likely made, derived from the misconceptions above.

    Return JSON only.
`.trim();
}

// ── Validate ──────────────────────────────────────────────────────────────────

// Keep only (questionNumber, letter) pairs that exist in the input and are wrong
// options. A reference that does not match is dropped and counted, never guessed at.
// ── Admission checks ──────────────────────────────────────────────────────────

/**
 * Whether a misconception is well-formed enough to go in the list at all.
 *
 * Separate from the rubric on purpose. The rubric scores which misconception the
 * teacher should act on first; it does not ask whether the thing is a properly formed
 * misconception, and it cannot — `conceptualDepth` scored "Set variable to zero
 * unjustified" a 3 of 3 while the true reading of the same two options, the
 * coordinate swap, has never scored above 1. Depth and evidential support are
 * different axes and only one of them is measured.
 *
 * Detection is by surface pattern, so these flag rather than prove, the same posture
 * as seed/eval/scripts/util/checkNeedSeparation.ts. Patterns are grouped and labelled
 * so a false positive can be retired on its own. Off by default: set
 * `genMisconception.enforceAdmission` to true in config.json to drop rather than flag
 * — the channel has never fired in 16 recorded runs, so it earns a report-only pass
 * before it is allowed to remove anything.
 */
const ADMISSION_ENFORCED = gc.enforceAdmission === true;

// Only the title is checked for disjunction. `writingStyle.titles` already forbids
// parentheticals there, and a plain noun phrase naming one error has no reason to
// contain "or", so a hit is nearly always two misconceptions fused into one —
// "Wrong substitution or omitted y" is the shape being caught.
//
// Case-sensitive on lowercase `or`. Upper-case OR is the logical operator and names
// the misconception rather than hedging between two of them — "Treated system as OR"
// and "Used OR instead of AND" are both real titles from past runs, and both are
// output we want.
//
// Descriptions are deliberately NOT checked. A `description: /\(\s*or\b/` rule was
// tried and removed on 2026-10-03: it fired on three of the four hits recorded, and
// on the v22 run it dropped "Took coefficient as slope" — grounded, present in every
// run from v12 to v21, and one of the stable clusters worth keeping — because its
// description carried a clarifying "(or reads -6 as the slope)". The rule could not
// tell that from the hedge it was written for, "sets one variable to zero (or another
// arbitrary value)", where the alternative broadens the claim until it says nothing.
// A title is a short noun phrase; a description is prose, and prose uses parentheses.
// Distinguishing a hedge from a clarification there needs more than a regex.
const DISJUNCTIVE = [
  { label: 'title "or"', field: 'title', re: /\bor\b/ },
  { label: 'title parenthetical', field: 'title', re: /\(/ },
];

// Longer option content is prose that describes the error itself — the graph questions
// render each option as a paragraph — so requiring the explanation to quote it would
// be meaningless. Short content is a bare value, and that is the case where an
// explanation has to name the value to be accounting for anything.
const BARE_VALUE_MAX_CHARS = 24;
const numbersIn = (s) => (String(s).match(/-?\d+(?:\.\d+)?/g) ?? []);
const squash = (s) => String(s).toLowerCase().replace(/\s+/g, '');

/**
 * Does this explanation account for the option's own value?
 *
 * Satisfied by quoting the value, or by naming every number in it. A misconception
 * whose explanation mentions none of the option's numbers is describing something
 * other than the option it claims.
 */
function accountsForValue(explanation, optionContent) {
  const content = String(optionContent ?? '').trim();
  if (!content || content.length > BARE_VALUE_MAX_CHARS) return true;
  const nums = numbersIn(content);
  if (nums.length === 0) return true;
  const exp = squash(explanation);
  if (exp.includes(squash(content))) return true;
  const expNums = new Set(numbersIn(explanation).map(String));
  // Compare on magnitude: an explanation may give a sign in words ("negative five").
  const want = new Set(nums.map((n) => String(Math.abs(Number(n)))));
  const have = new Set([...expNums].map((n) => String(Math.abs(Number(n)))));
  return [...want].every((n) => have.has(n));
}

/**
 * Faults in the misconception itself, which no amount of editing its option list
 * would fix. These justify discarding the whole thing.
 */
export function checkMisconceptionAdmission(m) {
  return DISJUNCTIVE
    .filter(({ field, re }) => re.test(String(m[field] ?? '')))
    .map(({ label }) => label);
}

/**
 * A fault in one option's explanation, or null when it is fine.
 *
 * Deliberately separate from the misconception-level check, because the remedy is
 * different. A weak explanation on one option says nothing about the options the same
 * misconception explained well, so dropping all of them is disproportionate — on the
 * v23 run that discarded "Incorrect substitution for y", which was the correct reading
 * of Q6D `(-32,-58)` (right x, wrong y) and the only thing accounting for those three
 * students. `validateOutput` already handles every other per-option problem this way:
 * `unknownRef` and `markedCorrect` drop the reference and leave the misconception
 * standing, and only a misconception left with nothing at all falls to `noValidRefs`.
 * These checks now follow that.
 */
export function checkOptionAdmission(explanation, optionContent) {
  if (!String(explanation ?? '').trim()) return 'missingExplanation';
  if (!accountsForValue(explanation, optionContent)) return 'unexplainedOption';
  return null;
}

export function validateOutput(structured, questions) {
  const valid = new Map(
    questions.map((q) => [q.questionNumber, new Map((q.answerChoices ?? []).map((o) => [String(o.letter).toUpperCase(), o]))]),
  );
  const rejected = [];
  // Well-formedness flags, kept separate from `rejected` so that array keeps meaning
  // "dropped". While ADMISSION_ENFORCED is false these are recorded and nothing else.
  const admissionFlags = [];

  // Step 1 — misconception refs. Same posture as the per-option check below.
  const misconceptions = [];
  for (const m of structured.misconceptions ?? []) {
    const kept = [];
    const hits = [];
    for (const w of m.wrongAnswers ?? []) {
      const letter = String(w.letter ?? '').trim().toUpperCase();
      const option = valid.get(w.questionNumber)?.get(letter);
      if (!option) { rejected.push({ misconception: m.title, questionNumber: w.questionNumber, letter, reason: 'unknownRef' }); continue; }
      if (option.isCorrect) { rejected.push({ misconception: m.title, questionNumber: w.questionNumber, letter, reason: 'markedCorrect' }); continue; }

      const explanation = String(w.explanation ?? '').trim();
      // A link whose reasoning was never finished explains nothing, and it still adds
      // students to the misconception's reach (v44: 3 of 23, stopping where an
      // inequality symbol belonged; none in the 684 others on record). A complete
      // explanation ends in sentence punctuation.
      if (explanation && !/[.!?][)"']?$/.test(explanation)) {
        rejected.push({ misconception: m.title, questionNumber: w.questionNumber, letter, reason: 'explanationCutOff', explanation });
        continue;
      }
      // Option-level fault, option-level remedy: drop this reference and leave the
      // rest of the misconception standing, exactly as unknownRef and markedCorrect
      // do above. A misconception left with no references at all then falls to
      // noValidRefs below, so nothing is kept that explains nothing.
      // `check` is where the option's value is now tested, so it counts: on v47 the
      // value sat there rather than in `explanation`, and reading only the explanation
      // dropped Q3C, Q3B, Q6B and Q6D, with them every link to Q3.
      const fault = checkOptionAdmission(`${w.check ?? ''} ${explanation}`, option.content);
      if (fault) {
        hits.push(`${fault} Q${w.questionNumber}${letter}`);
        if (ADMISSION_ENFORCED) {
          rejected.push({ misconception: m.title, questionNumber: w.questionNumber, letter, reason: 'notAdmissible', hits: [fault], check: w.check ?? null, explanation });
          continue;
        }
      }
      kept.push({ questionNumber: w.questionNumber, letter, check: w.check ?? null, explanation });
    }

    const titleHits = checkMisconceptionAdmission(m);
    hits.push(...titleHits);
    if (hits.length) admissionFlags.push({ misconception: m.title, hits });

    if (!kept.length) { rejected.push({ misconception: m.title, reason: 'noValidRefs' }); continue; }
    // Misconception-level fault: no edit to the option list would fix it.
    if (titleHits.length && ADMISSION_ENFORCED) {
      rejected.push({ misconception: m.title, reason: 'notAdmissible', hits: titleHits });
      continue;
    }

    misconceptions.push({
      description: m.description,
      title: m.title,
      learningScienceConnection: m.learningScienceConnection,
      evidenceBasis: m.evidenceBasis ?? null,
      // Null when the session had fewer than two codes, so the field was not asked
      // for; the caller then keeps whatever it derived itself.
      ccssStandard: m.ccssStandard ?? null,
      wrongAnswers: kept,
    });
  }

  // Step 2 — per-option text.
  const out = [];
  for (const q of structured.questions ?? []) {
    const options = valid.get(q.questionNumber);
    if (!options) {
      rejected.push({ questionNumber: q.questionNumber, reason: 'unknownQuestion' });
      continue;
    }
    const kept = [];
    for (const o of q.options ?? []) {
      const letter = String(o.letter ?? '').trim().toUpperCase();
      const option = options.get(letter);
      if (!option) { rejected.push({ questionNumber: q.questionNumber, letter, reason: 'unknownOption' }); continue; }
      if (option.isCorrect) { rejected.push({ questionNumber: q.questionNumber, letter, reason: 'markedCorrect' }); continue; }
      if (!o.text?.trim()) { rejected.push({ questionNumber: q.questionNumber, letter, reason: 'emptyText' }); continue; }
      kept.push({ letter, text: o.text.trim(), confidence: o.confidence });
    }
    out.push({ questionNumber: q.questionNumber, options: kept });
  }
  return { misconceptions, questions: out, rejected, admissionFlags };
}

// One log event, readable as a block in CloudWatch: every misconception with the
// options it is connected to, before the per-option breakdown.
function formatMisconceptionLog(misconceptions) {
  const lines = [`[microcoachv2LLMGenMisconception] ${misconceptions.length} misconception(s) extracted:`];
  misconceptions.forEach((m, i) => {
    lines.push(`${i + 1}. ${m.title}`);
    lines.push(`   a. Error: ${m.description}`);
    lines.push(`   b. Title: ${m.title}`);
    lines.push(`   c. Mathematical connection: ${m.learningScienceConnection}`);
    lines.push(`   d. Evidence basis: ${m.evidenceBasis ?? 'not stated'}`);
    lines.push(`   e. Standard: ${m.ccssStandard ?? 'not stated'}`);
    // One line per option rather than a ref list: the per-option explanation is the
    // thing worth reading when a misconception looks wrong, so it belongs in the log.
    lines.push('   f. Wrong answers:');
    for (const w of m.wrongAnswers) {
      lines.push(`      Q${w.questionNumber}${w.letter}: ${w.explanation ?? '(no explanation)'}`);
    }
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
    const questions = parseJson(input.questions);
    if (!Array.isArray(questions) || questions.length === 0) {
      throw new Error('questions is required and must be a non-empty array');
    }
    const context = parseJson(input.context ?? '{}') ?? {};
    const learningScienceData = parseJson(input.learningScienceData ?? '{"standards":[]}') ?? { standards: [] };

    const apiSecret = await loadSecret(apiSecretName);
    const { openai_api, OPENAI_API_KEY, API } = JSON.parse(apiSecret);
    const apiKey = openai_api ?? OPENAI_API_KEY ?? API;
    if (!apiKey) throw new Error('Secret must contain openai_api, OPENAI_API_KEY, or API');
    const openai = new OpenAI({ apiKey });

    const learningScienceSection = formatLearningScience(learningScienceData);
    const GenResponseForSession = buildGenResponse(context?.ccssStandards);
    const userContent = buildPrompt(questions, context, learningScienceData);

    // Timing log, as in NextStepOption: a "still waiting" line every 30 s and an
    // end line with token counts, so a slow call can be told from a stalled one.
    const logTag = '[microcoachv2LLMGenMisconception]';
    const secs = (ms) => `${Math.round(ms / 1000)}s`;
    const t0 = Date.now();
    console.log(`${logTag} start (${MODEL}, prompt ${userContent.length} chars)`);
    const heartbeat = setInterval(() => console.log(`${logTag} still waiting after ${secs(Date.now() - t0)}`), 30_000);
    let completion;
    try {
      completion = await openai.chat.completions.create({
        model: MODEL,
        reasoning_effort: REASONING_EFFORT,
        store: false,
        messages: [
          { role: 'system', content: 'You are an expert K-12 math instructional coach. Output exclusively valid JSON.' },
          { role: 'user', content: userContent },
        ],
        response_format: zodResponseFormat(GenResponseForSession, 'genMisconception'),
      });
    } catch (err) {
      console.log(`${logTag} failed after ${secs(Date.now() - t0)}: ${err?.message ?? err}`);
      throw err;
    } finally {
      clearInterval(heartbeat);
    }
    const u = completion?.usage ?? {};
    console.log(`${logTag} end in ${secs(Date.now() - t0)} · finish ${completion?.choices?.[0]?.finish_reason ?? '?'} · tokens in ${u.prompt_tokens ?? '?'} out ${u.completion_tokens ?? '?'} (reasoning ${u.completion_tokens_details?.reasoning_tokens ?? '?'}, cached in ${u.prompt_tokens_details?.cached_tokens ?? '?'})`);

    const raw = completion.choices[0]?.message?.content;
    if (!raw) throw new Error('Empty completion content');
    // LaTeX commands parsed into control characters are put back before validation.
    const structured = GenResponseForSession.parse(sanitizeStrings(JSON.parse(raw)));
    const validatedOut = validateOutput(structured, questions);
    const { questions: validated, admissionFlags } = validatedOut;
    let { misconceptions, rejected } = validatedOut;

    // Linking checks: the links above are checked in code, and only the questions
    // that fail are relinked, in one call (two at most). See util/linkOptions.mjs.
    let linking = null;
    if (LINK_STEP) {
      const tl = Date.now();
      const call = async (prompt, schema, name) => {
        const res = await openai.chat.completions.create({
          model: MODEL,
          reasoning_effort: REASONING_EFFORT,
          store: false,
          messages: [
            { role: 'system', content: 'You are an expert K-12 math instructional coach. Output exclusively valid JSON.' },
            { role: 'user', content: prompt },
          ],
          response_format: zodResponseFormat(schema, name.replace(/[^a-zA-Z0-9_-]/g, '_')),
        });
        const text = res.choices[0]?.message?.content;
        if (!text) throw new Error(`Empty completion content (${name})`);
        return schema.parse(sanitizeStrings(JSON.parse(text)));
      };
      linking = await linkWrongOptions({
        questions,
        misconceptions,
        call,
        admit: ADMISSION_ENFORCED ? checkOptionAdmission : () => null,
        checkTitle: ADMISSION_ENFORCED ? checkMisconceptionAdmission : () => [],
      });
      misconceptions = linking.misconceptions;
      rejected = [...rejected, ...linking.rejected.map((r) => ({ ...r, step: 'linking' }))];
      console.log(`${logTag} linking checks in ${secs(Date.now() - tl)}, ${linking.calls} repair call(s): ${misconceptions.length} misconception(s), ${linking.unexplained.length} option(s) unexplained, flags ${JSON.stringify(linking.flags)}`);
    }

    console.log(formatMisconceptionLog(misconceptions));
    const generated = validated.reduce((n, q) => n + q.options.length, 0);
    console.log(`[microcoachv2LLMGenMisconception] ${generated} option texts for ${validated.length} question(s), ${rejected.length} rejected`);
    if (rejected.length) console.warn('[microcoachv2LLMGenMisconception] rejected:', JSON.stringify(rejected));
    // Report-only unless genMisconception.enforceAdmission is set; see ADMISSION_ENFORCED.
    if (admissionFlags.length) {
      console.warn(`[microcoachv2LLMGenMisconception] ${admissionFlags.length} misconception(s) flagged as not well formed`
        + `${ADMISSION_ENFORCED ? ' and dropped' : ' (report-only)'}:`, JSON.stringify(admissionFlags));
    }

    return JSON.stringify({
      ok: true,
      misconceptions,
      questions: validated,
      rejected,
      admissionFlags,
      ...(linking && {
        linking: { calls: linking.calls, flags: linking.flags, unexplained: linking.unexplained },
      }),
      ...(wantTrace && {
        _trace: {
          resolvedPrompt: userContent,
          model: MODEL,
          usage: completion.usage ?? null,
          graphStandardCodes: (learningScienceData?.standards ?? []).map((s) => s.code),
          learningScienceSectionChars: learningScienceSection.length,
        },
      }),
    });
  } catch (error) {
    console.error('[microcoachv2LLMGenMisconception] Error', {
      timestamp: new Date().toISOString(),
      message: error?.message,
      stack: error?.stack,
    });
    return JSON.stringify({ ok: false, error: { message: error?.message ?? String(error) } });
  }
};
