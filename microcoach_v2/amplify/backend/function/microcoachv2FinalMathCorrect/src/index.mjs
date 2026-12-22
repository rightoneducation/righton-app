/* Amplify Params - DO NOT EDIT
	API_MICROCOACHV2_GRAPHQLAPIIDOUTPUT
	API_MICROCOACHV2_MICROCOACHACTIVITYTABLE_ARN
	API_MICROCOACHV2_MICROCOACHACTIVITYTABLE_NAME
	API_MICROCOACHV2_MICROCOACHASSESSMENTTABLE_ARN
	API_MICROCOACHV2_MICROCOACHASSESSMENTTABLE_NAME
	API_MICROCOACHV2_MICROCOACHMISCONCEPTIONTABLE_ARN
	API_MICROCOACHV2_MICROCOACHMISCONCEPTIONTABLE_NAME
	API_MICROCOACHV2_MICROCOACHSESSIONTABLE_ARN
	API_MICROCOACHV2_MICROCOACHSESSIONTABLE_NAME
	ENV
	REGION
Amplify Params - DO NOT EDIT */

/**
 * microcoachv2FinalMathCorrect — the reviewer's Correct and hand edits on
 * /prepublishreview, after Check math (microcoachv2FinalMathCheck).
 *
 * Three ways in:
 *   - AppSync `correctSessionMath(sessionId, issues)` (Admins): marks the
 *     session's mathCorrect RUNNING, invokes itself asynchronously with
 *     { run: 'correct' } and returns at once. The page polls the session.
 *   - { run: 'correct' } (itself): per item with chosen issues, one model call
 *     that reads the whole session and returns every value the fix needs
 *     changed: one line, or a whole example when the problem runs through it.
 *     Misconceptions go first, then activities. The changes are written into
 *     session.pipelineOutput and the teacher's rows, the misconception and all
 *     its activities are re-checked through the check lambda's own `item`
 *     step, and session.mathCheck's issues are updated.
 *   - AppSync `applySessionEdits(sessionId, edits)` (Admins): the reviewer's
 *     hand edits, written when they click Publish. No model, so it returns
 *     within AppSync's limit. Only text values can be hand-edited; anything
 *     wrong with an edit fails the whole call and nothing is written.
 *
 * An item is a misconception (kind 'misconception', activityIndex null) or one
 * of its activities, addressed as in the check: pipelineOutput.misconceptions[i]
 * and its .activities[j]. A rowId is a value's path inside that item.
 *
 * session.mathCorrect (AWSJSON, stored as a string):
 *   { status: RUNNING | DONE | FAILED, runId, startedAt, finishedAt, requested,
 *     fixed: [issue + { before, after }], stillFlagged: [same], notFixed: [issue + { reason }],
 *     alsoChanged: [{ item, rowId, rowLabel, before, after }], changed?, error? }
 */
import { readFileSync } from 'node:fs';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { LambdaClient, InvokeCommand } from '@aws-sdk/client-lambda';
import { OpenAI } from 'openai';
import { zodResponseFormat } from 'openai/helpers/zod';
import { z } from 'zod';
import { loadSecret } from './util/loadsecrets.mjs';
import { getAt, setAt, coerceLike } from './util/paths.mjs';
import { correctPromptFor } from './util/prompt.mjs';
import { sessionContext, misconceptionFocus } from './util/rows.mjs';
import { changeableRows, readChanges, mergeIssues } from './util/changes.mjs';
import {
  findMisconceptionRow, findActivityRow, applyToMisconceptionRow, applyToActivityRow,
} from './util/teacherRows.mjs';

const config = JSON.parse(readFileSync(new URL('./util/config.json', import.meta.url), 'utf8'));
const fmc = config.finalMathCorrect ?? {};
const MODEL = fmc.model ?? 'gpt-5.4-mini';
// gpt-5.4-mini's default reasoning effort is none, where gpt-5-mini reasoned by
// default, so it is set on every call (2026-12-11: gpt-5-mini shut down).
const REASONING_EFFORT = fmc.reasoningEffort ?? 'medium';
const SYSTEM_PROMPT = fmc.systemPrompt ?? 'You are a K-12 mathematics editor. Output only valid JSON.';

const { env } = process;
const REGION = env.REGION || 'us-east-1';
const TABLES = {
  session: env.API_MICROCOACHV2_MICROCOACHSESSIONTABLE_NAME,
  assessment: env.API_MICROCOACHV2_MICROCOACHASSESSMENTTABLE_NAME,
  misconception: env.API_MICROCOACHV2_MICROCOACHMISCONCEPTIONTABLE_NAME,
  activity: env.API_MICROCOACHV2_MICROCOACHACTIVITYTABLE_NAME,
};
const CHECK_FUNCTION = `microcoachv2FinalMathCheck-${env.ENV}`;
const REVIEWER_GROUP = 'Admins';
// A RUNNING correction older than this is taken to have died (the Lambda
// itself stops at 15 minutes), so a new one may start.
const STALE_AFTER_MS = 16 * 60 * 1000;
// Re-checks running at once: each one reads the whole session.
// All at once: on high reasoning a re-check can take minutes, and two
// misconceptions' worth in batches of three could outlast this Lambda's 15.
const RECHECKS_AT_ONCE = 9;

const db = DynamoDBDocumentClient.from(new DynamoDBClient({ region: REGION }), {
  marshallOptions: { removeUndefinedValues: true },
});
const lambda = new LambdaClient({ region: REGION });

// ── Shared ───────────────────────────────────────────────────────────────────

/** AWSJSON (possibly double-encoded) → its object; null when it won't parse. */
function parseJson(raw) {
  let parsed = raw;
  for (let pass = 0; pass < 2 && typeof parsed === 'string'; pass += 1) {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      return null;
    }
  }
  return parsed ?? null;
}

const issueKey = (x) => `${x.kind}|${x.misconceptionIndex}|${x.activityIndex ?? ''}|${x.rowId}`;
const itemKey = (x) => `${x.kind}|${x.misconceptionIndex}|${x.activityIndex ?? ''}`;

function requireReviewer(event) {
  const groups = event.identity?.claims?.['cognito:groups'] ?? [];
  if (!Array.isArray(groups) || !groups.includes(REVIEWER_GROUP)) {
    throw new Error('Only reviewers can change generated results');
  }
}

async function getSession(sessionId) {
  const { Item } = await db.send(new GetCommand({ TableName: TABLES.session, Key: { id: sessionId } }));
  if (!Item) throw new Error(`Session ${sessionId} not found`);
  return Item;
}

function loadOutput(session) {
  const output = parseJson(session.pipelineOutput);
  if (!output || !Array.isArray(output.misconceptions)) {
    throw new Error(`Session ${session.id} has no stored pipeline output`);
  }
  return output;
}

/** The misconception or activity an issue or edit points at. */
function itemOf(output, x) {
  const m = output.misconceptions[x.misconceptionIndex];
  if (!m) throw new Error(`No misconception at ${x.misconceptionIndex}`);
  if (x.kind === 'misconception') return m;
  if (x.kind === 'activity') {
    const a = m.activities?.[x.activityIndex];
    if (!a) throw new Error(`No activity at ${x.misconceptionIndex}-${x.activityIndex}`);
    return a;
  }
  throw new Error(`Unknown kind: ${x.kind}`);
}

async function setSessionFields(sessionId, fields) {
  const names = {};
  const values = { ':now': new Date().toISOString() };
  const sets = ['updatedAt = :now'];
  Object.entries(fields).forEach(([key, value], n) => {
    names[`#f${n}`] = key;
    values[`:v${n}`] = value;
    sets.push(`#f${n} = :v${n}`);
  });
  const { Attributes } = await db.send(new UpdateCommand({
    TableName: TABLES.session,
    Key: { id: sessionId },
    UpdateExpression: `SET ${sets.join(', ')}`,
    ConditionExpression: 'attribute_exists(id)',
    ExpressionAttributeNames: names,
    ExpressionAttributeValues: values,
    ReturnValues: 'ALL_NEW',
  }));
  return Attributes;
}

async function rowsBySession(table, sessionId) {
  const items = [];
  let ExclusiveStartKey;
  do {
    const page = await db.send(new QueryCommand({
      TableName: table,
      IndexName: 'bySession',
      KeyConditionExpression: 'sessionId = :s',
      ExpressionAttributeValues: { ':s': sessionId },
      ExclusiveStartKey,
    }));
    items.push(...(page.Items ?? []));
    ExclusiveStartKey = page.LastEvaluatedKey;
  } while (ExclusiveStartKey);
  return items;
}

// AWSJSON row fields can be stored as a map or as a string: edit either, and
// write each back the way it was found.
const JSON_FIELDS = new Set(['phases', 'studentWork', 'routine']);
function openRow(row) {
  const open = { ...row, _asString: new Set() };
  JSON_FIELDS.forEach((field) => {
    if (typeof row[field] === 'string') {
      open[field] = parseJson(row[field]);
      open._asString.add(field);
    }
  });
  return open;
}

async function writeRowFields(table, row, fields) {
  const unique = [...new Set(fields)];
  if (unique.length === 0) return;
  const names = {};
  const values = { ':now': new Date().toISOString() };
  const sets = ['updatedAt = :now'];
  unique.forEach((field, n) => {
    names[`#f${n}`] = field;
    values[`:v${n}`] = row._asString.has(field) ? JSON.stringify(row[field]) : row[field];
    sets.push(`#f${n} = :v${n}`);
  });
  await db.send(new UpdateCommand({
    TableName: table,
    Key: { id: row.id },
    UpdateExpression: `SET ${sets.join(', ')}`,
    ConditionExpression: 'attribute_exists(id)',
    ExpressionAttributeNames: names,
    ExpressionAttributeValues: values,
  }));
}

/**
 * Writes `changes` ([{ kind, misconceptionIndex, activityIndex, rowId, value }],
 * values already of the right type) into pipelineOutput and the teacher's rows.
 * Reads the session fresh, so it applies on top of whatever is there now.
 */
async function applyValues(sessionId, changes) {
  const session = await getSession(sessionId);
  const output = loadOutput(session);
  changes.forEach((c) => setAt(itemOf(output, c), c.rowId, c.value));

  const [mRows, aRows] = await Promise.all([
    rowsBySession(TABLES.misconception, sessionId),
    rowsBySession(TABLES.activity, sessionId),
  ]);
  const opened = new Map();
  const open = (row) => {
    if (!opened.has(row.id)) opened.set(row.id, { row: openRow(row), fields: [] });
    return opened.get(row.id);
  };
  const tableOf = new Map();
  for (const c of changes) {
    const m = output.misconceptions[c.misconceptionIndex];
    const mRow = findMisconceptionRow(mRows, m);
    if (!mRow) continue;
    if (c.kind === 'misconception') {
      const entry = open(mRow);
      entry.fields.push(...applyToMisconceptionRow(entry.row, m, c.rowId, c.value));
      tableOf.set(mRow.id, TABLES.misconception);
    } else {
      const aRow = findActivityRow(aRows, mRow, m.activities[c.activityIndex]);
      if (!aRow) continue;
      const entry = open(aRow);
      try {
        entry.fields.push(...applyToActivityRow(entry.row, c.rowId, c.value));
      } catch (err) {
        // The row's phases no longer match the stored output there: leave the
        // row as it is rather than fail the other writes.
        console.warn(`Activity row ${aRow.id}: ${err.message}`);
      }
      tableOf.set(aRow.id, TABLES.activity);
    }
  }

  await setSessionFields(sessionId, { pipelineOutput: JSON.stringify(output) });
  await Promise.all([...opened.entries()].map(([id, { row, fields }]) => writeRowFields(tableOf.get(id), row, fields)));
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

async function structuredCall(label, prompt, schema, name) {
  const client = await openai();
  const completion = await client.chat.completions.create({
    model: MODEL,
    reasoning_effort: REASONING_EFFORT,
    store: false,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: prompt },
    ],
    response_format: zodResponseFormat(schema, name),
  });
  const choice = completion.choices[0];
  if (choice?.finish_reason === 'length') throw new Error(`${label}: the response was cut off`);
  if (choice?.message?.refusal) throw new Error(`${label}: the model declined: ${choice.message.refusal}`);
  const raw = choice?.message?.content;
  if (!raw) throw new Error(`${label}: empty completion content`);
  return schema.parse(JSON.parse(raw));
}

const Outcome = z.object({
  fixed: z.boolean().describe('False when the problem cannot be fixed within the rules, or is not a problem'),
  note: z.string().describe('What was changed and why, or why it was not, in one sentence'),
});
const Change = z.object({
  row: z.string().describe('The id of the value to change, as listed, e.g. r12'),
  value: z.string().describe('The whole new value'),
});

/** The MIU 1 assessment's questions: what everything generated is about. */
async function assessmentQuestions(session) {
  if (!session.ppqAssessmentId) return [];
  const { Item } = await db.send(new GetCommand({ TableName: TABLES.assessment, Key: { id: session.ppqAssessmentId } }));
  return Item?.questions ?? [];
}

// ── Correct ──────────────────────────────────────────────────────────────────

const argJson = (value) => (typeof value === 'string' ? parseJson(value) : value);

async function startCorrect(event, context) {
  requireReviewer(event);
  const { sessionId } = event.arguments;
  const requested = argJson(event.arguments.issues);
  if (!Array.isArray(requested) || requested.length === 0) throw new Error('No issues to correct');

  const session = await getSession(sessionId);
  loadOutput(session);
  const current = parseJson(session.mathCorrect);
  if (current?.status === 'RUNNING' && Date.now() - Date.parse(current.startedAt ?? '') < STALE_AFTER_MS) {
    return session;
  }
  // Each issue is taken from the stored check, so its text and working are the
  // check's own and not whatever the page sent.
  const stored = new Map((parseJson(session.mathCheck)?.issues ?? []).map((issue) => [issueKey(issue), issue]));
  const issues = requested.map((r) => stored.get(issueKey(r))).filter(Boolean);
  if (issues.length === 0) throw new Error('None of these issues are in the latest math check');

  const runId = `${Date.now()}`;
  const updated = await setSessionFields(sessionId, {
    mathCorrect: JSON.stringify({ status: 'RUNNING', runId, startedAt: new Date().toISOString(), requested: issues.length }),
  });
  await lambda.send(new InvokeCommand({
    FunctionName: context.functionName,
    InvocationType: 'Event',
    Payload: Buffer.from(JSON.stringify({ run: 'correct', sessionId, runId, issues })),
  }));
  console.log(`Started correction ${runId}: ${issues.length} issues`);
  return updated;
}

/**
 * One item's corrections from the model: the flagged issues it fixed, those it
 * didn't, and every value to change, which can be more than the flagged ones.
 */
async function correctItem(output, questions, issues) {
  const first = issues[0];
  const item = itemOf(output, first);
  const m = output.misconceptions[first.misconceptionIndex];
  const isMisconception = first.kind === 'misconception';
  const { misconceptionIndex, activityIndex = null, kind } = first;
  const { activities, ...analysis } = item;
  const material = isMisconception ? analysis : item;

  const present = issues.filter((issue) => getAt(item, issue.rowId) !== undefined);
  const notFixed = issues.filter((issue) => !present.includes(issue))
    .map((issue) => ({ ...issue, reason: 'The value is no longer there' }));
  if (present.length === 0) return { fixed: [], changes: [], notFixed };

  const rows = changeableRows(kind, material, present.map((issue) => issue.rowId));
  const flagged = present.map((issue) => ({ row: rows.findIndex((r) => r.rowId === issue.rowId), why: issue.why }));
  const where = isMisconception
    ? `misconceptions[${misconceptionIndex}], without its activities`
    : `misconceptions[${misconceptionIndex}].activities[${activityIndex}]`;
  const answer = await structuredCall(`${kind} ${misconceptionIndex}-${activityIndex ?? ''}`, correctPromptFor({
    context: sessionContext(output, questions),
    what: isMisconception
      ? 'the analysis of one misconception found in a class\'s answers to a multiple-choice assessment'
      : `a classroom activity written to address the misconception "${m.title ?? ''}"`,
    where,
    focus: misconceptionFocus(m, questions),
    rows,
    flagged,
  }), z.object({
    outcomes: z.object(Object.fromEntries(present.map((_, n) => [`v${n}`, Outcome]))),
    changes: z.array(Change).describe('Every value to change, flagged or not; empty when nothing was fixed'),
  }), 'corrections');

  const changes = readChanges(material, rows, answer.changes)
    .map((c) => ({ ...c, kind, misconceptionIndex, activityIndex, misconceptionTitle: m.title ?? '', templateId: first.templateId ?? '' }));
  const fixed = [];
  present.forEach((issue, n) => {
    const { fixed: isFixed, note } = answer.outcomes[`v${n}`];
    if (isFixed && changes.length > 0) fixed.push({ ...issue, note });
    else notFixed.push({ ...issue, reason: note || 'The corrector left it unchanged' });
  });
  // Changes with nothing fixed have no reason to be made.
  return { fixed, changes: fixed.length > 0 ? changes : [], notFixed };
}

/** The check lambda's own `item` step, on an item that changed. */
async function recheck(sessionId, x) {
  const resp = await lambda.send(new InvokeCommand({
    FunctionName: CHECK_FUNCTION,
    InvocationType: 'RequestResponse',
    Payload: Buffer.from(JSON.stringify({
      sessionId, step: 'item', runId: 'correct', kind: x.kind, i: x.misconceptionIndex, j: x.activityIndex ?? null,
    })),
  }));
  const body = Buffer.from(resp.Payload).toString('utf8');
  if (resp.FunctionError) throw new Error(`Re-check failed: ${body}`);
  return JSON.parse(body);
}

/** The check's summary line, rebuilt after some items' issues were replaced. */
function summaryAfter(check) {
  const n = check.issues.length;
  const unchecked = check.itemsUnchecked ?? 0;
  const base = n === 0 ? 'No math issues left after correction' : `${n} math issue${n === 1 ? '' : 's'} left after correction`;
  return unchecked > 0 ? `${base}; ${unchecked} not checked` : base;
}

/** `fn` over `items`, at most `limit` at a time, results in order. */
async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const n = next;
      next += 1;
      results[n] = await fn(items[n]);
    }
  }));
  return results;
}

async function runCorrect({ sessionId, runId, issues }) {
  const finish = async (fields) => {
    const current = parseJson((await getSession(sessionId)).mathCorrect);
    if (current?.runId !== runId) return; // a newer correction replaced this one
    await setSessionFields(sessionId, {
      mathCorrect: JSON.stringify({ ...current, ...fields, finishedAt: new Date().toISOString() }),
    });
  };
  let changed = 0;
  try {
    const session = await getSession(sessionId);
    const questions = await assessmentQuestions(session);
    let output = loadOutput(session);
    const byItem = new Map();
    issues.forEach((issue) => byItem.set(itemKey(issue), [...(byItem.get(itemKey(issue)) ?? []), issue]));

    // Misconceptions first, so their activities are corrected against the
    // corrected analysis.
    const results = [];
    for (const kind of ['misconception', 'activity']) {
      const groups = [...byItem.values()].filter((group) => group[0].kind === kind);
      const current = output;
      const batch = await Promise.all(groups.map((group) => correctItem(current, questions, group)
        .catch((err) => ({ fixed: [], changes: [], notFixed: group.map((issue) => ({ ...issue, reason: err.message })) }))));
      results.push(...batch);
      const batchChanges = batch.flatMap((r) => r.changes);
      if (batchChanges.length > 0) {
        output = await applyValues(sessionId, batchChanges);
        changed += batchChanges.length;
      }
    }
    const changes = results.flatMap((r) => r.changes);
    const fixed = results.flatMap((r) => r.fixed);
    const notFixed = results.flatMap((r) => r.notFixed);
    console.log(`Correction ${runId}: ${fixed.length} issues fixed with ${changes.length} values changed, ${notFixed.length} not fixed`);

    // A change can put the rest of its misconception out of step, so the
    // analysis and every activity are re-checked, not just what changed.
    const changedItems = new Set(changes.map(itemKey));
    const toCheck = [...new Set(changes.map((c) => c.misconceptionIndex))].flatMap((i) => [
      { kind: 'misconception', misconceptionIndex: i, activityIndex: null },
      ...(output.misconceptions[i].activities ?? [])
        .map((a, j) => (a ? { kind: 'activity', misconceptionIndex: i, activityIndex: j } : null))
        .filter(Boolean),
    ]);
    const rechecks = await mapLimit(toCheck, RECHECKS_AT_ONCE, (x) => recheck(sessionId, x)
      .then((result) => ({ x, result }))
      .catch((err) => {
        console.error(`Re-check of ${itemKey(x)} failed:`, err);
        return { x, error: err.message };
      }));
    const check = parseJson((await getSession(sessionId)).mathCheck) ?? { issues: [] };
    const fresh = rechecks.filter((r) => r.result).flatMap(({ x, result }) => (result.issues ?? []).map((issue) => ({
      kind: x.kind,
      misconceptionIndex: x.misconceptionIndex,
      activityIndex: x.activityIndex ?? null,
      misconceptionTitle: result.misconceptionTitle ?? '',
      templateId: result.templateId ?? '',
      ...issue,
    })));
    const replaced = new Set(rechecks.filter((r) => r.result).map((r) => itemKey(r.x)).filter((key) => changedItems.has(key)));
    check.issues = mergeIssues(check.issues ?? [], fresh, replaced, itemKey, issueKey);
    // The reference answers of every item re-checked are replaced by the new ones.
    const rechecked = rechecks.filter((r) => r.result);
    const recheckedKeys = new Set(rechecked.map((r) => itemKey(r.x)));
    check.references = [
      ...(check.references ?? []).filter((ref) => !recheckedKeys.has(itemKey(ref))),
      ...rechecked.flatMap(({ x, result }) => (result.references ?? []).map((ref) => ({
        kind: x.kind,
        misconceptionIndex: x.misconceptionIndex,
        activityIndex: x.activityIndex ?? null,
        misconceptionTitle: result.misconceptionTitle ?? '',
        templateId: result.templateId ?? '',
        ...ref,
      }))),
    ];
    check.summary = summaryAfter(check);
    await setSessionFields(sessionId, { mathCheck: JSON.stringify(check) });

    const flaggedAgain = new Set(fresh.map(issueKey));
    const recheckFailed = new Set(rechecks.filter((r) => r.error).map((r) => itemKey(r.x)));
    const changeOf = new Map(changes.map((c) => [issueKey(c), c]));
    // The flagged value itself may be unchanged, when the fix was around it.
    const withValues = (issue) => {
      const c = changeOf.get(issueKey(issue));
      return c ? { ...issue, before: String(c.before), after: String(c.value) } : issue;
    };
    const fixedKeys = new Set(fixed.map(issueKey));
    await finish({
      status: 'DONE',
      fixed: fixed.filter((c) => !flaggedAgain.has(issueKey(c)) && !recheckFailed.has(itemKey(c))).map(withValues),
      stillFlagged: fixed.filter((c) => flaggedAgain.has(issueKey(c))).map(withValues),
      notRechecked: fixed.filter((c) => !flaggedAgain.has(issueKey(c)) && recheckFailed.has(itemKey(c))).map(withValues),
      notFixed,
      alsoChanged: changes.filter((c) => !fixedKeys.has(issueKey(c)))
        .map(({ value, before, ...c }) => ({ ...c, before: String(before), after: String(value) })),
    });
  } catch (err) {
    console.error(`Correction ${runId} FAILED:`, err);
    await finish({ status: 'FAILED', changed, error: String(err?.message ?? err).slice(0, 1000) });
  }
}

// ── Hand edits ───────────────────────────────────────────────────────────────

async function applyEdits(event) {
  requireReviewer(event);
  const { sessionId } = event.arguments;
  const edits = argJson(event.arguments.edits);
  if (!Array.isArray(edits) || edits.length === 0) throw new Error('No edits to apply');

  // Every edit is checked before anything is written: all or nothing.
  const output = loadOutput(await getSession(sessionId));
  const changes = edits.map((edit) => {
    const original = getAt(itemOf(output, edit), edit.rowId);
    if (typeof original !== 'string') throw new Error(`${edit.rowId} is not text, so it can't be edited by hand`);
    if (typeof edit.value !== 'string' || edit.value.trim() === '') throw new Error(`The edit to ${edit.rowId} is empty`);
    return { ...edit, value: edit.value };
  });
  await applyValues(sessionId, changes);
  console.log(`Session ${sessionId}: ${changes.length} hand edits written`);
  return getSession(sessionId);
}

export const handler = async (event, context) => {
  if (event?.run === 'correct') return runCorrect(event);
  const field = event?.fieldName ?? event?.info?.fieldName;
  if (field === 'correctSessionMath') return startCorrect(event, context);
  if (field === 'applySessionEdits') return applyEdits(event);
  throw new Error(`Unknown request: ${JSON.stringify({ field, run: event?.run })}`);
};
