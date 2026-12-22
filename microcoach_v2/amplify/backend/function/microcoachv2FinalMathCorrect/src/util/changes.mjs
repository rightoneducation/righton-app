/**
 * Which values a correction may change, and turning the model's answer into
 * changes. Reworking an example means changing several values that must agree,
 * so an item's changes are taken all together or not at all.
 */
import { getAt, coerceLike } from './paths.mjs';
import { rowsOf } from './rows.mjs';

// The generated text of each kind of item. Everything else (standards from the
// knowledge graph, counts, template ids) isn't the model's to rewrite.
const TEXT_OF = {
  misconception: /^(description$|learningScienceConnection$|wrongAnswers\[\d+\]\.(check|explanation)$|instructionalNeed\.(text$|evidenceUsed\[)|rationale\.(prevalence|confidenceSignal|whyThisNeed)$|selectedTemplates\..*\.(instructionalApproach|studentsDo|rationale|distinctFrom|whyNot)$)/,
  activity: /^(targets$|instructionalMove$|aiReasoning$|content\.)/,
};
// CORRECT, KEY_EVIDENCE, a strategy's "A": the app and the PDFs match on these.
const isLabel = (text) => /^[A-Z][A-Z_]*$/.test(text);
// Text the app matches on or works out: a run step's title, a card's type, the timings.
const FIXED = /(^|\.)(type|kind|title)$|\.groupings\[|^content\.durations\./;

/** The rows a correction may change: the item's text, and any flagged value. */
export function changeableRows(kind, item, flaggedIds) {
  const flagged = new Set(flaggedIds);
  return rowsOf(item).filter(({ rowId, text }) => flagged.has(rowId) || (
    TEXT_OF[kind].test(rowId)
    && typeof getAt(item, rowId) === 'string'
    && !isLabel(text)
    && !FIXED.test(rowId)));
}

/**
 * The model's `changes` ([{ row: 'r3', value }]) as [{ rowId, rowLabel, before, value }],
 * without those that change nothing. Throws when any of them can't be applied.
 */
export function readChanges(item, rows, changes) {
  const byRow = new Map();
  changes.forEach(({ row, value }) => {
    const target = rows[Number(/^r(\d+)$/.exec(row.trim())?.[1] ?? NaN)];
    if (!target) throw new Error(`The corrector named a value that can't be changed (${row})`);
    const before = getAt(item, target.rowId);
    if (String(value).trim() === '') throw new Error(`The corrector emptied ${target.rowId}`);
    byRow.set(target.rowId, {
      rowId: target.rowId, rowLabel: target.rowLabel, before, value: coerceLike(before, value, target.rowId),
    });
  });
  return [...byRow.values()].filter((c) => c.value !== c.before);
}

/**
 * The check's issues after some items were re-checked. An item that changed
 * gets its fresh issues in place of its old ones. One that didn't keeps its
 * old issues, since nothing about it was fixed, and gains any new ones.
 *
 * @param old     the stored issues
 * @param fresh   issues from the re-check
 * @param changed itemKeys that were changed and re-checked
 */
export function mergeIssues(old, fresh, changed, itemKey, issueKey) {
  const kept = old.filter((issue) => !changed.has(itemKey(issue)));
  const keptKeys = new Set(kept.map(issueKey));
  return [...kept, ...fresh.filter((issue) => !keptKeys.has(issueKey(issue)))];
}
