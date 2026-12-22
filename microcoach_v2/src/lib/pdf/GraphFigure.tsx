import React from 'react';
import { Svg, Line, Rect, Text } from '@react-pdf/renderer';
import parseLinear, { LinearRelation } from '../linearRelations';
import { buildSystemGeometry } from '../graphGeometry';
import mathText from '../mathText';
import { pdfColors } from './pdfTheme';

/**
 * The graph a Make Your Case activity works from, printed so the teacher need
 * not draw it: each boundary line, dashed for < and >, solid otherwise, and no
 * shading — which region is the solution stays for the class to decide.
 *
 * Restored from the prototype's GraphFigure (deleted in 303a28b84), which drew
 * one line from slope and intercept; this one draws a system from its LaTeX.
 * If any expression can't be read for certain, it draws nothing at all.
 */

const LABEL_SIZE = 8;
const LINE_COLORS = [pdfColors.accent, pdfColors.prerequisite, pdfColors.success];

/** @react-pdf has no paint-order, so a label's halo is a white box behind it. */
function HaloText({
  x,
  y,
  children,
  fill,
  anchor = 'start',
}: {
  x: number;
  y: number;
  children: string;
  fill: string;
  anchor?: 'start' | 'end';
}) {
  const width = children.length * LABEL_SIZE * 0.52;
  const boxX = anchor === 'end' ? x - width - 2 : x - 2;
  return (
    <>
      <Rect x={boxX} y={y - LABEL_SIZE} width={width + 4} height={LABEL_SIZE + 3} fill={pdfColors.white} />
      <Text x={x} y={y} textAnchor={anchor} style={{ fontFamily: 'Rubik', fontSize: LABEL_SIZE, fill }}>
        {children}
      </Text>
    </>
  );
}

export default function GraphFigure({ expressions, size = 230 }: { expressions: string[]; size?: number }) {
  const relations = expressions.map(parseLinear);
  if (relations.length === 0 || relations.some((r) => r === null)) return null;
  const geometry = buildSystemGeometry(relations as LinearRelation[], size);
  if (!geometry) return null;
  const { left, right, top, bottom, toX, toY, ticks, labelledTicks, lines } = geometry;

  return (
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      {ticks.map((v) => (
        <Line key={`gx${v}`} x1={toX(v)} y1={top} x2={toX(v)} y2={bottom} strokeWidth={0.4} stroke={pdfColors.neutralGrey} />
      ))}
      {ticks.map((v) => (
        <Line key={`gy${v}`} x1={left} y1={toY(v)} x2={right} y2={toY(v)} strokeWidth={0.4} stroke={pdfColors.neutralGrey} />
      ))}
      <Line x1={left} y1={toY(0)} x2={right} y2={toY(0)} strokeWidth={1} stroke={pdfColors.navy} />
      <Line x1={toX(0)} y1={top} x2={toX(0)} y2={bottom} strokeWidth={1} stroke={pdfColors.navy} />
      {labelledTicks.map((v) => (
        <Text key={`tx${v}`} x={toX(v)} y={toY(0) + 9} textAnchor="middle" style={{ fontFamily: 'Rubik', fontSize: 6.5, fill: pdfColors.muted }}>
          {String(v)}
        </Text>
      ))}
      {labelledTicks.map((v) => (
        <Text key={`ty${v}`} x={toX(0) - 3} y={toY(v) + 2.5} textAnchor="end" style={{ fontFamily: 'Rubik', fontSize: 6.5, fill: pdfColors.muted }}>
          {String(v)}
        </Text>
      ))}
      <Text x={right + 4} y={toY(0) + 2.5} style={{ fontFamily: 'Rubik', fontSize: 8, fill: pdfColors.navy }}>x</Text>
      <Text x={toX(0)} y={top - 5} textAnchor="middle" style={{ fontFamily: 'Rubik', fontSize: 8, fill: pdfColors.navy }}>y</Text>

      {lines.map((line, i) => (
        <Line
          key={line.label}
          x1={toX(line.from.x)}
          y1={toY(line.from.y)}
          x2={toX(line.to.x)}
          y2={toY(line.to.y)}
          strokeWidth={1.6}
          stroke={LINE_COLORS[i % LINE_COLORS.length]}
          {...(line.dashed ? { strokeDasharray: '5 3' } : {})}
        />
      ))}
      {/* Labels last, so no line paints over them. Each sits just inside the
          line's right-hand end, stacked when two ends are close. */}
      {lines.map((line, i) => {
        const end = line.from.x > line.to.x || (line.from.x === line.to.x && line.from.y > line.to.y) ? line.from : line.to;
        const x = Math.min(toX(end.x), right) - 3;
        const y = Math.min(Math.max(toY(end.y) + (end.y >= 0 ? 10 : -4) + i * 2, top + 9), bottom - 3);
        return (
          <HaloText key={`l${line.label}`} x={x} y={y} anchor="end" fill={LINE_COLORS[i % LINE_COLORS.length]}>
            {mathText(`$${line.label}$`)}
          </HaloText>
        );
      })}
    </Svg>
  );
}
