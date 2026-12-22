/* Amplify Params - DO NOT EDIT
	API_MICROCOACHV2_GRAPHQLAPIIDOUTPUT
	API_MICROCOACHV2_MICROCOACHASSESSMENTTABLE_ARN
	API_MICROCOACHV2_MICROCOACHASSESSMENTTABLE_NAME
	API_MICROCOACHV2_MICROCOACHSESSIONTABLE_ARN
	API_MICROCOACHV2_MICROCOACHSESSIONTABLE_NAME
	ENV
	REGION
Amplify Params - DO NOT EDIT */

/**
 * microcoachv2FinalMathCheck — the reviewer's Check math on /prepublishreview.
 *
 * An independent review of the math and mathematical thinking in everything
 * generated for a session, as stored in session.pipelineOutput (what the
 * reviewer reads): each misconception's analysis and each of its activities.
 * Every value is checked — text, numbers and labels. It shares no code or
 * prompt with the generation pipeline, and it only reports: it never changes
 * what was generated.
 *
 * Two ways in:
 *   - AppSync, `checkSessionMath(sessionId)` (@function, Admins only): marks the
 *     session's mathCheck RUNNING, starts the microcoachv2MathCheck state
 *     machine and returns at once. The page polls the session.
 *   - The state machine, one step per invocation ({ sessionId, runId, step }):
 *       prepare   the items to check: each misconception, then its activities
 *       item      one item ({ kind, i, j }), in three layers:
 *                 1. a blind reference (reference.mjs): each problem worked
 *                    out from its situation and the misconception alone, then
 *                    compared in code with the written expression, the work
 *                    and the answers;
 *                 2. code checks (codeChecks.mjs, givenAway.mjs);
 *                 3. narrow yes/no questions (statements.mjs) about the
 *                    labels, notes and claims that need judgement, with code
 *                    deciding which values are wrong by design.
 *                 Design and evidence: ~/Desktop/claudemds/math-check-reliability-research.md.
 *       finalize  mathCheck = DONE, with the issues
 *       fail      mathCheck = FAILED
 *     An item whose check throws is recorded as unchecked by the state machine
 *     and the run goes on; it is never reported as clean.
 *
 * session.mathCheck (AWSJSON, stored as a string):
 *   { status: RUNNING | DONE | FAILED, executionName, startedAt, finishedAt, model,
 *     itemsChecked, itemsUnchecked, rowsChecked, unchecked, summary, error?,
 *     issues: [{ kind: 'misconception' | 'activity', misconceptionIndex, activityIndex,
 *                misconceptionTitle, templateId, rowId, rowLabel, text, why }],
 *     references: [{ kind, misconceptionIndex, activityIndex, id, label, expression, correct,
 *                    mistakeApplies, mistake: [string], mistakeAnswer, unchecked: [string],
 *                    toConfirm: [string] }] }
 *   activityIndex is null on a misconception's own issues; rowId is the value's
 *   path within that misconception or activity.
 */
import { readFileSync } from 'node:fs';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { SFNClient, StartExecutionCommand } from '@aws-sdk/client-sfn';
import { OpenAI } from 'openai';
import { zodResponseFormat } from 'openai/helpers/zod';
import { z } from 'zod';
import { loadSecret } from './util/loadsecrets.mjs';
import { rowsOf, misconceptionFocus } from './util/rows.mjs';
import { referencePromptFor, narrowPromptFor } from './util/prompt.mjs';
import { givenAwayIssues } from './util/givenAway.mjs';
import { falseEquations, structureIssues, withIssues } from './util/codeChecks.mjs';
import { activityReferenceParts, misconceptionReferenceParts, referenceIssues } from './util/reference.mjs';
import { activityStatements, misconceptionStatements, activityParts, classFigures } from './util/statements.mjs';
import { summarize, describeError, parseOutput, checkItems } from './util/results.mjs';

const config = JSON.parse(readFileSync(new URL('./util/config.json', import.meta.url), 'utf8'));
const fmc = config.finalMathCheck ?? {};
const MODEL = fmc.model ?? 'gpt-5.4-mini';
// Without this the model answers with no reasoning at all (0 reasoning tokens on the 2026-11-16 run).
// config.json sets it: high since 2026-12-21 (Drew), medium before.
const REASONING_EFFORT = fmc.reasoningEffort ?? 'high';
const SYSTEM_PROMPT = fmc.systemPrompt ?? 'You are a K-12 math accuracy reviewer. Output only valid JSON.';

const { env } = process;
const REGION = env.REGION || 'us-east-1';
const SESSION_TABLE = env.API_MICROCOACHV2_MICROCOACHSESSIONTABLE_NAME;
const ASSESSMENT_TABLE = env.API_MICROCOACHV2_MICROCOACHASSESSMENTTABLE_NAME;
const REVIEWER_GROUP = 'Admins';
// A RUNNING check older than this is taken to have died (the state machine
// itself stops at 30 minutes), so a new one may start.
const STALE_AFTER_MS = 35 * 60 * 1000;

const db = DynamoDBDocumentClient.from(new DynamoDBClient({ region: REGION }), {
  marshallOptions: { removeUndefinedValues: true },
});
const sfn = new SFNClient({ region: REGION });

// ── Session ──────────────────────────────────────────────────────────────────

async function getSession(sessionId) {
  const { Item } = await db.send(new GetCommand({ TableName: SESSION_TABLE, Key: { id: sessionId } }));
  if (!Item) throw new Error(`Session ${sessionId} not found`);
  return Item;
}

const readCheck = (session) => parseOutput(session?.mathCheck);

async function writeCheck(sessionId, check) {
  const { Attributes } = await db.send(new UpdateCommand({
    TableName: SESSION_TABLE,
    Key: { id: sessionId },
    UpdateExpression: 'SET mathCheck = :check, updatedAt = :now',
    ConditionExpression: 'attribute_exists(id)',
    ExpressionAttributeValues: { ':check': JSON.stringify(check), ':now': new Date().toISOString() },
    ReturnValues: 'ALL_NEW',
  }));
  return Attributes;
}

/** False when a newer check has replaced this run, so this one must not write. */
async function isCurrentRun(sessionId, runId) {
  const check = readCheck(await getSession(sessionId));
  return check?.executionName === runId;
}

function loadOutput(session) {
  const output = parseOutput(session.pipelineOutput);
  if (!output) throw new Error(`Session ${session.id} has no stored pipeline output to check`);
  return output;
}

// ── Model ────────────────────────────────────────────────────────────────────

let openaiClient;
async function openai() {
  if (openaiClient) return openaiClient;
  const secretName = env.API_SECRET_NAME;
  if (!secretName) throw new Error('API_SECRET_NAME environment variable is required');
  const { openai_api, OPENAI_API_KEY, API } = JSON.parse(await loadSecret(secretName));
  const apiKey = openai_api ?? OPENAI_API_KEY ?? API;
  if (!apiKey) throw new Error('Secret must contain openai_api, OPENAI_API_KEY, or API');
  openaiClient = new OpenAI({ apiKey });
  return openaiClient;
}

/** One structured completion, parsed against `schema`. Throws on anything short of that. */
async function structuredCall(label, prompt, schema, name) {
  const client = await openai();
  const completion = await client.chat.completions.create({
    model: MODEL,
    store: false,
    reasoning_effort: REASONING_EFFORT,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: prompt },
    ],
    response_format: zodResponseFormat(schema, name),
  });
  console.log(`${label}: usage ${JSON.stringify(completion.usage)}`);
  const choice = completion.choices[0];
  if (choice?.finish_reason === 'length') throw new Error(`${label}: the response was cut off`);
  if (choice?.message?.refusal) throw new Error(`${label}: the model declined: ${choice.message.refusal}`);
  const raw = choice?.message?.content;
  if (!raw) throw new Error(`${label}: empty completion content`);
  return schema.parse(JSON.parse(raw));
}

// The blind reference: one problem, worked from its situation alone.
const Reference = z.object({
  expression: z.string().describe('The calculation that answers the problem, as plain arithmetic'),
  correct: z.string().describe('Its value, as one number; "none" when not a single number'),
  mistakeApplies: z.boolean().describe('False only when this mistake cannot be made on this problem'),
  mistake: z.array(z.object({
    work: z.string().describe('One step of the mistake, as plain arithmetic'),
    value: z.string().describe('That step\'s result, as one number'),
  })).describe('The misconception\'s mistake on this problem\'s numbers, step by step'),
  mistakeAnswer: z.string().describe('Where the mistake ends, as one number; "none" when it does not apply'),
});

// The narrow checks: one answer per statement, working first.
const Answers = z.object({
  answers: z.array(z.object({
    id: z.string().describe('The statement id, e.g. s3'),
    working: z.string().describe('Brief working that settles it'),
    holds: z.boolean(),
    why: z.string().describe('When it does not hold: what is wrong and what is right. Empty when it holds'),
  })).describe('One answer for every statement, in order'),
});

// ── Steps ────────────────────────────────────────────────────────────────────

/** AppSync: start a check, unless one is already running. */
async function start(event, context) {
  const { sessionId } = event.arguments;
  const groups = event.identity?.claims?.['cognito:groups'] ?? [];
  if (!Array.isArray(groups) || !groups.includes(REVIEWER_GROUP)) {
    throw new Error('Only reviewers can check math');
  }
  const session = await getSession(sessionId);
  loadOutput(session);

  const current = readCheck(session);
  const startedMs = Date.parse(current?.startedAt ?? '');
  if (current?.status === 'RUNNING' && Date.now() - startedMs < STALE_AFTER_MS) return session;

  // The name is fixed in the custom resource template (as microcoachv2Generate).
  const accountId = context.invokedFunctionArn.split(':')[4];
  const stateMachineArn = `arn:aws:states:${REGION}:${accountId}:stateMachine:microcoachv2MathCheck-${env.ENV}`;
  const executionName = `${sessionId}-${Date.now()}`;
  const running = {
    status: 'RUNNING', executionName, startedAt: new Date().toISOString(), model: MODEL,
  };
  const updated = await writeCheck(sessionId, running);
  try {
    await sfn.send(new StartExecutionCommand({
      stateMachineArn,
      name: executionName,
      input: JSON.stringify({ sessionId }),
    }));
  } catch (err) {
    // Nothing is running, so don't leave the session saying something is.
    await writeCheck(sessionId, {
      ...running, status: 'FAILED', finishedAt: new Date().toISOString(),
      error: `Could not start the check: ${err?.message ?? err}`,
    });
    throw err;
  }
  console.log(`Started math check ${executionName}`);
  return updated;
}

async function prepare({ sessionId }) {
  const items = checkItems(loadOutput(await getSession(sessionId)));
  console.log(`Session ${sessionId}: ${items.length} items to check`);
  return { items };
}

/** The MIU 1 assessment's questions: what everything generated is about. */
async function assessmentQuestions(session) {
  if (!session.ppqAssessmentId) throw new Error(`Session ${session.id} has no MIU 1 assessment`);
  const { Item } = await db.send(new GetCommand({
    TableName: ASSESSMENT_TABLE, Key: { id: session.ppqAssessmentId },
  }));
  if (!Item) throw new Error(`Assessment ${session.ppqAssessmentId} not found`);
  return Item.questions ?? [];
}

/** Each reference part worked out blind, then compared with what is written: { issues, references }. */
async function blindReference(label, item, refParts) {
  const results = await Promise.all(refParts.map((part) => structuredCall(
    `reference ${label} ${part.id}`, referencePromptFor(part), Reference, 'reference',
  ).then((ref) => referenceIssues(item, part, ref)).catch((err) => {
    console.error(`${label}: reference for ${part.id} failed:`, err);
    return {
      issues: [],
      reference: { id: part.id, label: part.label, unchecked: [`The reference could not be worked out: ${err?.message ?? err}`] },
    };
  })));
  const references = results.map((r) => r.reference);
  console.log(`${label}: references ${JSON.stringify(references)}`);
  return { issues: results.flatMap((r) => r.issues), references };
}

/** The narrow yes/no checks: one issue for each statement that does not hold. */
async function narrowChecks(label, item, statements, prompt) {
  if (statements.length === 0) return [];
  const { answers } = await structuredCall(`narrow ${label}`, narrowPromptFor({ ...prompt, statements }), Answers, 'answers');
  const byRow = new Map(rowsOf(item).map((r) => [r.rowId, r]));
  const issues = [];
  for (const a of answers) {
    const n = /^s(\d+)$/.exec(String(a.id).trim())?.[1];
    const s = n == null ? null : statements[Number(n)];
    if (!s) { console.warn(`${label}: dropped an answer to unknown statement ${JSON.stringify(a.id)}`); continue; }
    if (a.holds) continue;
    const row = byRow.get(s.rowId);
    issues.push({ rowId: s.rowId, rowLabel: row?.rowLabel ?? s.rowId, text: row?.text ?? '', why: a.why || a.working });
  }
  const answered = new Set(answers.map((a) => String(a.id).trim()));
  const missed = statements.filter((_, n) => !answered.has(`s${n}`)).length;
  console.log(`${label}: ${statements.length} statements, ${issues.length} do not hold${missed ? `, ${missed} unanswered` : ''}`);
  return issues;
}

async function checkItem({ sessionId, kind, i, j }) {
  const session = await getSession(sessionId);
  const output = loadOutput(session);
  const misconception = output.misconceptions?.[i];
  if (!misconception) throw new Error(`No misconception at ${i}`);
  const base = { kind, i, j: j ?? null, misconceptionTitle: misconception.title ?? '' };
  const questions = await assessmentQuestions(session);
  const focus = misconceptionFocus(misconception, questions);

  if (kind === 'misconception') {
    // Its activities are items of their own.
    const { activities, ...analysis } = misconception;
    const label = `misconception ${i}`;
    const rows = rowsOf(analysis);
    const { issues: refIssues, references } = await blindReference(label, analysis, misconceptionReferenceParts(misconception, questions));
    const worked = references.filter((r) => r.correct).map((r) => (r.mistakeApplies
      ? `${r.label}, worked independently: correct answer ${r.correct}; this misconception's mistake gives ${r.mistake.join('; ')} → ${r.mistakeAnswer}.`
      : `${r.label}, worked independently: correct answer ${r.correct}; this misconception's mistake does not apply.`)).join('\n');
    const figures = classFigures(analysis);
    const material = [
      worked && `### Worked independently\n${worked}`,
      figures && `### Figures from the class's responses\n${figures}`,
    ].filter(Boolean).join('\n\n');
    const narrow = await narrowChecks(label, analysis, misconceptionStatements(analysis), {
      what: 'the analysis of one misconception found in a class\'s answers to a multiple-choice assessment',
      focus, material,
    });
    const issues = withIssues([...refIssues, ...falseEquations('misconception', analysis)], narrow);
    return { ...base, templateId: '', rowsChecked: rows.length, issues, references };
  }
  if (kind === 'activity') {
    const activity = misconception.activities?.[j];
    if (!activity) throw new Error(`No activity at ${i}-${j}`);
    const label = `activity ${i}-${j}`;
    const rows = rowsOf(activity);
    const { issues: refIssues, references } = await blindReference(label, activity, activityReferenceParts(activity, misconception));
    const narrow = await narrowChecks(label, activity, activityStatements(activity), {
      what: `a classroom activity written to address the misconception "${misconception.title ?? ''}"`,
      focus, material: activityParts(activity, references),
    });
    // What code finds first, then the model's answers: one issue per value.
    const issues = withIssues([
      ...refIssues,
      ...givenAwayIssues(activity),
      ...falseEquations('activity', activity),
      ...structureIssues(activity),
    ], narrow);
    return { ...base, templateId: activity.templateId ?? '', rowsChecked: rows.length, issues, references };
  }
  throw new Error(`Unknown item kind: ${kind}`);
}

async function finalize({ sessionId, runId, results }) {
  if (!(await isCurrentRun(sessionId, runId))) {
    console.log(`Run ${runId} was replaced by a newer check; nothing written`);
    return { written: false };
  }
  const current = readCheck(await getSession(sessionId));
  const summary = summarize(results);
  await writeCheck(sessionId, {
    ...current, status: 'DONE', finishedAt: new Date().toISOString(), ...summary,
  });
  console.log(`Session ${sessionId} math check DONE: ${summary.summary}`);
  return { written: true, summary: summary.summary, issues: summary.issues.length };
}

async function fail({ sessionId, runId, error }) {
  console.error(`Math check ${runId} FAILED:`, JSON.stringify(error));
  if (!(await isCurrentRun(sessionId, runId))) return { written: false };
  const current = readCheck(await getSession(sessionId));
  await writeCheck(sessionId, {
    ...current, status: 'FAILED', finishedAt: new Date().toISOString(),
    error: describeError(error).slice(0, 1000),
  });
  return { written: true };
}

export const handler = async (event, context) => {
  if (event?.arguments?.sessionId) return start(event, context);

  const { sessionId, step } = event ?? {};
  if (!sessionId || !step) throw new Error(`Needs sessionId and step: ${JSON.stringify(event)}`);
  console.log(`Step ${step}, session ${sessionId}, run ${event.runId}`);
  switch (step) {
    case 'prepare': return prepare(event);
    case 'item': return checkItem(event);
    case 'finalize': return finalize(event);
    case 'fail': return fail(event);
    default: throw new Error(`Unknown step: ${step}`);
  }
};
