/**
 * Exact arithmetic on the math in generated text, for the checks code can make
 * by itself: numbers, fractions, mixed numbers, + − × ÷ and brackets, worked
 * with fractions so 0.1 + 0.2 is exactly 0.3.
 *
 * Anything else (a variable, a power, a root, an inequality) is not read: those
 * functions return null, and the check says nothing about that math.
 */

const gcd = (a, b) => {
  let [x, y] = [a < 0n ? -a : a, b < 0n ? -b : b];
  while (y) [x, y] = [y, x % y];
  return x;
};

/** An exact fraction n/d, kept in lowest terms with d > 0. */
export class Fraction {
  constructor(n, d = 1n) {
    if (d === 0n) throw new RangeError('division by zero');
    const sign = d < 0n ? -1n : 1n;
    const g = gcd(n, d) || 1n;
    this.n = (sign * n) / g;
    this.d = (sign * d) / g;
  }

  add(o) { return new Fraction(this.n * o.d + o.n * this.d, this.d * o.d); }

  sub(o) { return new Fraction(this.n * o.d - o.n * this.d, this.d * o.d); }

  mul(o) { return new Fraction(this.n * o.n, this.d * o.d); }

  div(o) { return new Fraction(this.n * o.d, this.d * o.n); }

  neg() { return new Fraction(-this.n, this.d); }

  equals(o) { return this.n === o.n && this.d === o.d; }

  /** As a teacher would write it: a decimal when it ends, otherwise a fraction. */
  toString() {
    let d = this.d;
    while (d % 2n === 0n) d /= 2n;
    while (d % 5n === 0n) d /= 5n;
    if (d !== 1n) return `${this.n}/${this.d}`;
    return String(Number(this.n) / Number(this.d));
  }
}

const NOT_READ = Symbol('not read');

/** The math in one $...$ part, as tokens; null when it holds anything not read. */
function tokens(math) {
  const text = String(math)
    .replace(/\\left|\\right|\\[,;:! ]/g, '')
    .replace(/\\[dt]frac/g, '\\frac')
    .replace(/\\(times|cdot)|×|·/g, '*')
    .replace(/\\div|÷/g, '/')
    .replace(/[−–]/g, '-')
    .replace(/\s+/g, '');
  const out = [];
  const re = /\d+(?:\.\d+)?|\.\d+|\\frac|[-+*/=(){}[\]]/y;
  let at = 0;
  while (at < text.length) {
    re.lastIndex = at;
    const m = re.exec(text);
    if (!m) return null;
    out.push(m[0]);
    at = re.lastIndex;
  }
  return out;
}

const number = (t) => {
  const [whole, part = ''] = t.split('.');
  return new Fraction(BigInt(`${whole || 0}${part}`), 10n ** BigInt(part.length));
};

/** One side of an equation: tokens → Fraction. Throws NOT_READ on anything else. */
function evaluate(toks) {
  let i = 0;
  const peek = () => toks[i];
  const take = (want) => {
    if (want != null && toks[i] !== want) throw NOT_READ;
    i += 1;
    return toks[i - 1];
  };
  const isNumber = (t) => /^[\d.]/.test(t ?? '');

  // \frac{a}{b}, or \frac35 for single digits.
  const frac = () => {
    take('\\frac');
    const arg = () => {
      if (peek() === '{') {
        take('{');
        const v = expr();
        take('}');
        return v;
      }
      const t = take();
      if (!/^\d$/.test(t)) throw NOT_READ;
      return number(t);
    };
    if (isNumber(peek()) && /^\d\d$/.test(peek())) {
      const [a, b] = take();
      return number(a).div(number(b));
    }
    return arg().div(arg());
  };

  const primary = () => {
    const t = peek();
    let v;
    if (isNumber(t)) {
      v = number(take());
      // 15\frac{1}{4}: a mixed number.
      if (peek() === '\\frac' && /^\d+$/.test(t)) v = v.add(frac());
    } else if (t === '\\frac') {
      v = frac();
    } else if (t === '(' || t === '[' || t === '{') {
      take();
      v = expr();
      take({ '(': ')', '[': ']', '{': '}' }[t]);
    } else {
      throw NOT_READ;
    }
    // 2(3) or (1)(2): implied multiplication is not read.
    if (['(', '[', '\\frac'].includes(peek()) || isNumber(peek())) throw NOT_READ;
    return v;
  };
  const unary = () => {
    if (peek() === '-') { take(); return unary().neg(); }
    if (peek() === '+') { take(); return unary(); }
    return primary();
  };
  const term = () => {
    let v = unary();
    while (peek() === '*' || peek() === '/') v = take() === '*' ? v.mul(unary()) : v.div(unary());
    return v;
  };
  function expr() {
    let v = term();
    while (peek() === '+' || peek() === '-') v = take() === '+' ? v.add(term()) : v.sub(term());
    return v;
  }

  const v = expr();
  if (i !== toks.length) throw NOT_READ;
  return v;
}

/** The value of `math` (no equals sign), or null when it isn't plain arithmetic. */
export function valueOf(math) {
  const toks = tokens(String(math).replace(/\$/g, ''));
  if (!toks || toks.length === 0 || toks.includes('=')) return null;
  try {
    return evaluate(toks);
  } catch (err) {
    if (err === NOT_READ || err instanceof RangeError) return null;
    throw err;
  }
}

/** The $...$ parts of a text. */
export const mathParts = (text) => [...String(text ?? '').matchAll(/\$([^$]+)\$/g)].map(([, math]) => math);

/**
 * An equation's sides ("a = b = c"), each with its value; null unless it has an
 * equals sign and every side is plain arithmetic.
 */
export function equation(math) {
  const sides = String(math).split('=');
  if (sides.length < 2) return null;
  const values = sides.map(valueOf);
  return values.every(Boolean) ? sides.map((side, k) => ({ side: side.trim(), value: values[k] })) : null;
}

/** The value of one $...$ part: its last side, when every side is plain arithmetic. */
export function partValue(math) {
  if (!String(math).includes('=')) return valueOf(math);
  const sides = equation(math);
  return sides ? sides[sides.length - 1].value : null;
}

/** The value a text ends on: its last $...$ part that is plain arithmetic. */
export function lastValue(text) {
  const parts = mathParts(text);
  for (let k = parts.length - 1; k >= 0; k -= 1) {
    const v = partValue(parts[k]);
    if (v) return v;
  }
  return null;
}
