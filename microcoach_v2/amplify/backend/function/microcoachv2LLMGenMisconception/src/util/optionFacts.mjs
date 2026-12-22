/**
 * Facts about a wrong option that code can know for certain, so the linking step
 * reasons from them instead of guessing. Anything that does not parse cleanly is
 * left out: a missing fact is safe, a wrong one is not.
 */

const OP_RE = /<=|>=|≤|≥|<|>|=/g;
const normOp = (op) => ({ '≤': '<=', '≥': '>=' }[op] ?? op);

/** "3/4" | "0.5" | "-2" → number, else NaN. */
const num = (s) => {
  const m = String(s).match(/^([+-]?\d*\.?\d+)(?:\/(\d*\.?\d+))?$/);
  return m ? Number(m[1]) / (m[2] ? Number(m[2]) : 1) : NaN;
};

/** A linear expression in x and y → { x, y, k }, or null. */
function parseLinear(expr) {
  const s = String(expr).replace(/\s+/g, '').replace(/−/g, '-');
  if (!s || /[^0-9xy+\-./]/.test(s)) return null;
  const terms = s.match(/[+-]?[^+-]+/g);
  if (!terms || terms.join('') !== s) return null;
  const out = { x: 0, y: 0, k: 0 };
  for (const t of terms) {
    const m = t.match(/^([+-]?)([\d./]*)([xy]?)$/);
    if (!m || (!m[2] && !m[3])) return null;
    const size = m[2] ? num(m[2]) : 1;
    if (!Number.isFinite(size)) return null;
    const v = (m[1] === '-' ? -1 : 1) * size;
    out[m[3] || 'k'] += v;
  }
  return out;
}

/** a relation b, as { lhs, op, rhs } of parsed sides, or null. */
function condition(lhs, op, rhs) {
  const l = parseLinear(lhs);
  const r = parseLinear(rhs);
  if (!l || !r || (l.x === r.x && l.y === r.y)) return null;
  return { lhs: l, op: normOp(op), rhs: r, text: `${lhs.trim()} ${op} ${rhs.trim()}` };
}

const value = (e, [x, y]) => e.x * x + e.y * y + e.k;
const EPS = 1e-9;
export function holds(c, p) {
  const d = value(c.lhs, p) - value(c.rhs, p);
  return { '<': d < -EPS, '<=': d <= EPS, '>': d > EPS, '>=': d >= -EPS, '=': Math.abs(d) <= EPS }[c.op];
}

/**
 * The conditions in a question's text. Question text arrives with the conditions
 * run together ("y >= x - 5 y < -2x + 4"), so the text between two relation signs
 * holds one condition's right side and the next one's left side. Try every split
 * at a space followed by a term that starts there ("y", "-4x", never "- 5"), keep
 * the splits whose conditions all parse and that the correct point satisfies, and
 * use the result only if exactly one split survives.
 */
export function parseSystem(questionText, correctPoint) {
  const math = mathOnly(questionText);
  const pieces = math.split(OP_RE);
  const ops = math.match(OP_RE) ?? [];
  if (ops.length < 2) return null;
  // pieces: [lhs0, mid1, ..., rhsLast]; each mid splits into rhs(i) | lhs(i+1).
  let splits = [[]];
  for (let i = 1; i < pieces.length - 1; i += 1) {
    const mid = pieces[i];
    const cuts = [...mid.matchAll(/\s(?=[a-z0-9]|[+-][0-9a-z])/gi)].map((m) => m.index);
    splits = splits.flatMap((s) => cuts.map((c) => [...s, [mid.slice(0, c), mid.slice(c)]]));
  }
  const systems = splits.map((s) => {
    const conds = [];
    for (let i = 0; i < ops.length; i += 1) {
      const lhs = i === 0 ? pieces[0] : s[i - 1][1];
      const rhs = i === ops.length - 1 ? pieces[pieces.length - 1] : s[i][0];
      const c = condition(lhs, ops[i], rhs);
      if (!c) return null;
      conds.push(c);
    }
    return conds;
  }).filter((conds) => conds && (!correctPoint || conds.every((c) => holds(c, correctPoint))));
  return systems.length === 1 ? systems[0] : null;
}

/** The text with its words and separators taken out, leaving the math. */
function mathOnly(text) {
  return String(text ?? '')
    .replace(/−/g, '-')
    .replace(/\b(?![xy]\b)[A-Za-z]+\b[.?:!]?/g, ' ')
    .replace(/[{};,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** "(0,5)" | "(0, 5)" | "x=8,y=1" → [x, y], else null. */
export function parsePoint(content) {
  const s = String(content ?? '').replace(/\s+/g, '').replace(/−/g, '-');
  let m = s.match(/^\(([^,()]+),([^,()]+)\)$/);
  if (!m) m = s.match(/^x=([^,]+),y=([^,]+)$/);
  if (!m) return null;
  const p = [num(m[1]), num(m[2])];
  return p.every(Number.isFinite) ? p : null;
}

/** How a point relates to the correct one, or null when it is none of these. */
function relation([x, y], [cx, cy]) {
  const same = (a, b) => Math.abs(a - b) <= EPS;
  if (same(x, cx) && same(y, cy)) return null;
  const tags = [];
  if (same(x, cy) && same(y, cx)) tags.push('swapped');
  else if (same(x, cy) && same(y, -cx)) tags.push('swapped, then y sign flipped');
  else if (same(x, -cy) && same(y, cx)) tags.push('swapped, then x sign flipped');
  else if (same(x, -cy) && same(y, -cx)) tags.push('swapped, both signs flipped');
  else if (same(x, -cx) && same(y, cy)) tags.push('x sign flipped');
  else if (same(x, cx) && same(y, -cy)) tags.push('y sign flipped');
  else if (same(x, -cx) && same(y, -cy)) tags.push('both signs flipped');
  else if (same(x, cx)) tags.push('x correct, y wrong');
  else if (same(y, cy)) tags.push('y correct, x wrong');
  return tags[0] ?? 'unrelated to the correct point';
}

/**
 * Facts for every chosen wrong option of one question, keyed by letter. Options
 * that are not a bare point get no entry.
 */
export function optionFactsFor(question) {
  const choices = question.answerChoices ?? [];
  const key = choices.find((o) => o.isCorrect);
  const correct = parsePoint(key?.content);
  if (!correct) return {};
  const system = parseSystem(question.questionText, correct);
  const facts = {};
  for (const o of choices) {
    if (o.isCorrect || !(o.studentCount > 0)) continue;
    const p = parsePoint(o.content);
    if (!p) continue;
    const f = { relation: relation(p, correct) };
    if (system) {
      f.conditions = system.map((c) => ({ condition: c.text, satisfied: holds(c, p) }));
      const k = f.conditions.filter((c) => c.satisfied).length;
      f.pattern = `satisfies ${k} of ${system.length}`;
    }
    facts[String(o.letter).toUpperCase()] = f;
  }
  return facts;
}

/** The facts as one prompt clause, or '' when there are none. */
export function factsLine(f) {
  if (!f) return '';
  const conds = (f.conditions ?? [])
    .map((c) => `${c.condition}: ${c.satisfied ? 'true' : 'false'}`)
    .join('; ');
  return ` Facts (computed exactly by code, do not recheck): relation to the correct answer: ${f.relation}`
    + `${conds ? `; ${conds} (${f.pattern})` : ''}.`;
}
