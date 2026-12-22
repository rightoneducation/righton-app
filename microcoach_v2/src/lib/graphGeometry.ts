import { IRepresentation } from './PipelineModels';
import { LinearRelation } from './linearRelations';

/**
 * The plotting maths for the Graph representation, with no JSX in sight.
 *
 * Two renderers draw this figure — the screen with DOM SVG elements and the
 * PDF export with @react-pdf's own primitives — and neither can import the
 * other's tags. Keeping the geometry here means they walk identical numbers
 * and only the element names differ, the same split activityMarks uses for
 * the correctness marks.
 */

export interface GraphBox {
  width: number;
  /** Reserved above the plot for the equation label. */
  labelBand: number;
  plotHeight: number;
  padX: number;
  padY: number;
}

/** Shared by both renderers so the figure is the same shape in each. */
export const GRAPH_BOX: GraphBox = {
  width: 300,
  labelBand: 22,
  plotHeight: 200,
  padX: 30,
  padY: 22,
};

export interface GraphPoint {
  label: string;
  x: number;
  y: number;
}

export interface GraphGeometry {
  viewWidth: number;
  viewHeight: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
  toX: (x: number) => number;
  toY: (y: number) => number;
  ticksX: number[];
  ticksY: number[];
  /** The plotted line, already clipped to the visible band. */
  segment: { x: number; y: number }[];
  points: GraphPoint[];
  riseRun: { from: GraphPoint; to: GraphPoint } | null;
}

const range = (min: number, max: number) =>
  Array.from({ length: max - min + 1 }, (unused, i) => min + i);

/** Parses the "(0, 1)" strings the card already lists, so the plotted dots
 *  and their labels cannot disagree. */
function parsePoints(labels: string[] | undefined): GraphPoint[] {
  return (labels ?? [])
    .map((label) => {
      const match = label.match(/\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\)/);
      return match ? { label, x: Number(match[1]), y: Number(match[2]) } : null;
    })
    .filter((point): point is GraphPoint => point !== null);
}

export default function buildGraphGeometry(
  item: IRepresentation,
  box: GraphBox = GRAPH_BOX,
): GraphGeometry | null {
  const { line, axisRange, slopeAnnotation } = item;
  if (!line || !axisRange) return null;

  const { xMin, xMax, yMin, yMax } = axisRange;
  const viewHeight = box.plotHeight + box.labelBand;
  const left = box.padX;
  const right = box.width - box.padX;
  const top = box.labelBand + box.padY;
  const bottom = viewHeight - box.padY;

  const toX = (x: number) =>
    left + ((x - xMin) / (xMax - xMin)) * (right - left);
  const toY = (y: number) =>
    bottom - ((y - yMin) / (yMax - yMin)) * (bottom - top);

  const at = (x: number) => line.slope * x + line.intercept;
  // Clip to the visible band so a steep slope can't run out of the card.
  const segment = [xMin, xMax]
    .map((x) => ({ x, y: at(x) }))
    .map(({ x, y }) => {
      if (y > yMax) return { x: (yMax - line.intercept) / line.slope, y: yMax };
      if (y < yMin) return { x: (yMin - line.intercept) / line.slope, y: yMin };
      return { x, y };
    });

  const points = parsePoints(item.plottedPoints);

  return {
    viewWidth: box.width,
    viewHeight,
    left,
    right,
    top,
    bottom,
    toX,
    toY,
    ticksX: range(xMin, xMax),
    ticksY: range(yMin, yMax),
    segment,
    points,
    riseRun:
      points.length === 2 && slopeAnnotation
        ? { from: points[0], to: points[1] }
        : null,
  };
}

/* ── Systems: several lines, no shading ──────────────────────────────────── */

export interface SystemLine {
  from: { x: number; y: number };
  to: { x: number; y: number };
  /** Strict inequalities (< and >) are drawn dashed, everything else solid. */
  dashed: boolean;
  label: string;
}

export interface SystemGeometry {
  size: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** The axes run from -bound to bound on both sides. */
  bound: number;
  toX: (x: number) => number;
  toY: (y: number) => number;
  ticks: number[];
  labelledTicks: number[];
  lines: SystemLine[];
}

const MIN_BOUND = 10;
const MAX_BOUND = 20;

/** Where a·x + b·y = c meets the square -bound..bound, or null if it misses it. */
function clipLine(
  { a, b, c }: LinearRelation,
  bound: number,
): [{ x: number; y: number }, { x: number; y: number }] | null {
  const ends: { x: number; y: number }[] = [];
  const add = (x: number, y: number) => {
    const inside = Math.abs(x) <= bound + 1e-9 && Math.abs(y) <= bound + 1e-9;
    const seen = ends.some((e) => Math.abs(e.x - x) < 1e-9 && Math.abs(e.y - y) < 1e-9);
    if (inside && !seen) ends.push({ x, y });
  };
  if (b !== 0) [-bound, bound].forEach((x) => add(x, (c - a * x) / b));
  if (a !== 0) [-bound, bound].forEach((y) => add((c - b * y) / a, y));
  return ends.length >= 2 ? [ends[0], ends[1]] : null;
}

/**
 * The boundary lines of a system on one square grid. The grid is -10..10,
 * widened (to at most ±20) so every intercept and every crossing point shows.
 * Returns null when a line would fall outside even the widest grid.
 */
export function buildSystemGeometry(
  relations: LinearRelation[],
  width = 260,
  pad = 24,
): SystemGeometry | null {
  if (relations.length === 0) return null;
  const extents: number[] = [];
  relations.forEach(({ a, b, c }) => {
    if (a !== 0) extents.push(c / a);
    if (b !== 0) extents.push(c / b);
  });
  relations.forEach((p, i) => relations.slice(i + 1).forEach((q) => {
    const det = p.a * q.b - q.a * p.b;
    if (det === 0) return;
    extents.push((p.c * q.b - q.c * p.b) / det, (p.a * q.c - q.a * p.c) / det);
  }));
  const needed = Math.max(MIN_BOUND, ...extents.filter(Number.isFinite).map((v) => Math.ceil(Math.abs(v) + 1)));
  const bound = Math.min(MAX_BOUND, needed);

  const left = pad;
  const right = width - pad;
  const top = pad;
  const bottom = width - pad;
  const toX = (x: number) => left + ((x + bound) / (2 * bound)) * (right - left);
  const toY = (y: number) => bottom - ((y + bound) / (2 * bound)) * (bottom - top);

  const clipped = relations.map((relation) => clipLine(relation, bound));
  if (clipped.some((ends) => ends === null)) return null;
  const lines: SystemLine[] = relations.map((relation, i) => {
    const [from, to] = clipped[i] as NonNullable<(typeof clipped)[number]>;
    return { from, to, dashed: relation.op === '<' || relation.op === '>', label: relation.text };
  });

  const step = bound > MIN_BOUND ? 2 : 1;
  const ticks = range(-bound, bound).filter((v) => v % step === 0);
  return {
    size: width,
    left,
    right,
    top,
    bottom,
    bound,
    toX,
    toY,
    ticks,
    labelledTicks: ticks.filter((v) => v !== 0 && v % 5 === 0),
    lines,
  };
}
