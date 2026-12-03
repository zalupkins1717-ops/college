import { parseNumber } from '../../shared/utils/format';
import { centralDifference, plotFunction } from '../numerical/math';
import type { PlotPoint } from '../numerical/math';
import { compileExpression } from '../numerical/parser';
import type { EquationMode, EquationResult, EquationStep } from './solve';

type Inputs = Record<string, string>;
type Interval = [number, number];
type Scalar = (x: number) => number;

function read(raw?: string) {
  try { return parseNumber(raw ?? '', 'Координата'); }
  catch { return undefined; }
}

function padded(low: number, high: number, portion: number): Interval {
  const padding = low === high ? Math.max(Math.abs(low) * 0.1, 1) : high * portion - low * portion;
  const start = low - padding, end = high + padding;
  return [Number.isFinite(start) ? start : low, Number.isFinite(end) ? end : high];
}

export function horizontalRange(mode: EquationMode, inputs: Inputs, result?: EquationResult): Interval {
  const points = [read(inputs.a), read(inputs.b), mode === 'newton' ? read(inputs.x0) : undefined, result?.root]
    .filter((x): x is number => x !== undefined && Number.isFinite(x));
  if (!points.length) return [-3, 3];
  let low = Math.min(...points), high = Math.max(...points);
  if (mode === 'newton' && result) {
    for (const step of result.steps) {
      low = Math.min(low, step.x, step.previousX ?? step.x);
      high = Math.max(high, step.x, step.previousX ?? step.x);
    }
  }
  return padded(low, high, 0.18);
}

export function inspectCurve(expression: string, low: number, high: number) {
  try {
    const segments = plotFunction(expression, low, high);
    const expressionAt = compileExpression(expression, ['x']);
    const evaluate: Scalar = x => expressionAt({ x, y: 0, z: 0 });
    // An isolated sample near a pole must not flatten the rest of the curve.
    const heights = segments.flatMap(points => points.map(p => p.y)).sort((a, b) => a - b);
    const last = heights.length - 1;
    const envelope: Interval = [heights[Math.floor(last * 0.025)], heights[Math.ceil(last * 0.975)]];
    return { segments, evaluate, envelope };
  } catch (reason) {
    const error = reason instanceof Error ? reason.message : 'Проверьте функцию и интервал.';
    return { error };
  }
}

export interface MethodDrawing {
  interval?: Interval;
  retained?: Interval;
  line?: [PlotPoint, PlotPoint];
  marks: Array<PlotPoint & { label: string }>;
  estimate?: PlotPoint;
}

export function methodDrawing(mode: EquationMode, inputs: Inputs, step: EquationStep | undefined,
  evaluate: Scalar, viewport: Interval): MethodDrawing {
  if (mode === 'newton') {
    const a = read(inputs.a), b = read(inputs.b);
    const x = step?.previousX ?? read(inputs.x0) ?? (a !== undefined && b !== undefined ? a / 2 + b / 2 : undefined);
    if (x === undefined) return { marks: [] };
    const y = step?.previousFx ?? evaluate(x);
    if (!Number.isFinite(y)) return { marks: [] };
    const mark = { x, y, label: step ? 'xₙ' : 'x₀' };
    let slope = step?.slope;
    if (slope === undefined) {
      try {
        slope = inputs.derivative?.trim()
          ? compileExpression(inputs.derivative, ['x'])({ x, y: 0, z: 0 })
          : centralDifference(evaluate, x);
      } catch { return { marks: [mark] }; }
    }
    const at = (u: number) => y + slope * (u - x);
    const line: [PlotPoint, PlotPoint] = [{ x: viewport[0], y: at(viewport[0]) }, { x: viewport[1], y: at(viewport[1]) }];
    return { marks: [mark], line: line.every(p => Number.isFinite(p.y)) ? line : undefined,
      estimate: step ? { x: step.x, y: step.fx } : undefined };
  }
  const a = step?.a ?? read(inputs.a), b = step?.b ?? read(inputs.b);
  if (a === undefined || b === undefined) return { marks: [] };
  const fa = step?.fa ?? evaluate(a), fb = step?.fb ?? evaluate(b);
  const endpoints = [{ x: a, y: fa, label: 'a' }, { x: b, y: fb, label: 'b' }];
  const drawing: MethodDrawing = { marks: endpoints.filter(p => Number.isFinite(p.y)), interval: [Math.min(a, b), Math.max(a, b)] };
  if (mode === 'chord' && drawing.marks.length === 2) drawing.line = [endpoints[0], endpoints[1]];
  if (step) {
    drawing.estimate = { x: step.x, y: step.fx };
    if (mode === 'bisection' && step.fx !== 0) {
      drawing.retained = (fa > 0) !== (step.fx > 0) ? [a, step.x] : [step.x, b];
    }
  }
  return drawing;
}

export function verticalRange(envelope: Interval, drawing: MethodDrawing, lowX: number, highX: number): Interval {
  let low = Math.min(0, envelope[0]), high = Math.max(0, envelope[1]);
  const anchors = drawing.estimate ? [...drawing.marks, drawing.estimate] : drawing.marks;
  for (const p of anchors) {
    if (lowX <= p.x && p.x <= highX) { low = Math.min(low, p.y); high = Math.max(high, p.y); }
  }
  return padded(low, high, 0.13);
}

export function axisTicks(low: number, high: number, target: number) {
  const rough = high / target - low / target;
  if (!(rough > 0) || !Number.isFinite(rough)) return [];
  const power = 10 ** Math.floor(Math.log10(rough));
  if (!(power > 0)) return [];
  const step = ([1, 2, 2.5, 5, 10].find(n => n * power >= rough) ?? 10) * power;
  if (!Number.isFinite(step)) return [];
  const first = Math.ceil(low / step);
  const ticks: number[] = [];
  for (let i = 0; i <= target + 2; i++) {
    const n = (first + i) * step;
    if (!Number.isFinite(n) || n > high) break;
    if (n >= low && n !== ticks.at(-1)) ticks.push(n);
  }
  return ticks;
}
