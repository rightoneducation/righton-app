/**
 * One linear equation or inequality in x and y, read from the LaTeX the
 * pipeline writes ("$y \leq 2x - 2$", "$-6x + 3y > 12$"), as a·x + b·y op c.
 *
 * Anything it cannot read for certain comes back null — a power, a product of
 * variables, a bracket around a variable, two relation signs — so a caller
 * draws nothing rather than a wrong line. The normalisation follows the
 * pipeline's parseSystem (microcoachv2LLMGenMisconception/src/util/optionFacts.mjs).
 */

export type RelationOp = '<' | '>' | '<=' | '>=' | '=';

export interface LinearRelation {
  a: number;
  b: number;
  c: number;
  op: RelationOp;
  /** The expression as written, without its $ delimiters. */
  text: string;
}

const OPS: Record<string, RelationOp> = { '≤': '<=', '≥': '>=', '<': '<', '>': '>', '=': '=' };

/** "2/3" → 0.666…, "" → 1, "-" → -1, "+" → 1, otherwise NaN. */
function coefficient(raw: string): number {
  if (raw === '' || raw === '+') return 1;
  if (raw === '-') return -1;
  const fraction = raw.match(/^([+-]?)\(?(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)\)?$/);
  if (fraction) return (fraction[1] === '-' ? -1 : 1) * (Number(fraction[2]) / Number(fraction[3]));
  return /^[+-]?\d+(?:\.\d+)?$/.test(raw) ? Number(raw) : NaN;
}

/** One side's x, y and constant totals, or null if any term is not linear. */
function readSide(side: string): { x: number; y: number; k: number } | null {
  if (!side) return null;
  const totals = { x: 0, y: 0, k: 0 };
  const terms = side.match(/[+-]?[^+-]+/g);
  if (!terms) return null;
  const readable = terms.every((term) => {
    const variable = term.match(/^([+-]?[\d./()]*)\*?([xy])$/);
    const value = coefficient(variable ? variable[1] : term);
    if (Number.isNaN(value) || (!variable && (term === '+' || term === '-'))) return false;
    if (variable) totals[variable[2] as 'x' | 'y'] += value;
    else totals.k += value;
    return true;
  });
  return readable ? totals : null;
}

export default function parseLinear(expression: string): LinearRelation | null {
  const text = expression.trim().replace(/^\$|\$$/g, '').trim();
  const s = text
    .replace(/\\leqslant|\\leq|\\le(?![a-z])/g, '≤')
    .replace(/\\geqslant|\\geq|\\ge(?![a-z])/g, '≥')
    .replace(/\\lt(?![a-z])/g, '<')
    .replace(/\\gt(?![a-z])/g, '>')
    .replace(/<=/g, '≤')
    .replace(/>=/g, '≥')
    .replace(/\\(?:d|t)?frac\{([^{}]+)\}\{([^{}]+)\}/g, '($1/$2)')
    // Spacing commands, line breaks, braces and a closing full stop carry no math.
    .replace(/\\\\(?:\[[^\]]*\])?|\\left|\\right|\\q?quad|\\[,;:! ]|\\cdot/g, '')
    .replace(/[{}]/g, '')
    .replace(/\.$/, '')
    .replace(/[−–]/g, '-')
    .replace(/\s+/g, '');
  const ops = s.match(/[≤≥<>=]/g);
  if (!ops || ops.length !== 1) return null;
  const [left, right] = s.split(ops[0]);
  const l = readSide(left);
  const r = readSide(right);
  if (!l || !r) return null;
  const a = l.x - r.x;
  const b = l.y - r.y;
  if (a === 0 && b === 0) return null;
  return { a, b, c: r.k - l.k, op: OPS[ops[0]], text };
}
