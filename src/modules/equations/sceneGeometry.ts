import { plotFunction, type PlotPoint } from '../numerical/math';
import type { EquationMode, EquationResult, EquationStep } from './solve';

export interface SceneProps {
  mode: EquationMode;
  inputs: Record<string, string>;
  result?: EquationResult;
  stepIndex: number;
}
export interface SceneDomain {
  minX: number;
  maxX: number;
  minF: number;
  maxF: number;
  curves: PlotPoint[][];
}

const finite = (n: number | undefined): n is number => n !== undefined && Number.isFinite(n);

export function sceneDomain({ mode, inputs, result }: Omit<SceneProps, 'stepIndex'>): SceneDomain {
  function read(name: string) {
    const raw = inputs[name]?.trim();
    return raw ? Number(raw.replace(',', '.').replace('−', '-')) : NaN;
  }
  let min = Infinity, max = -Infinity;
  function include(x?: number) {
    if (finite(x)) { min = Math.min(min, x); max = Math.max(max, x); }
  }
  const a = read('a'), b = read('b');
  if (mode !== 'newton' && (!finite(a) || !finite(b))) throw new Error('Введите обе границы отрезка.');
  include(a); include(b);
  if (mode === 'newton') {
    include(read('x0'));
    result?.steps.forEach(step => { include(step.previousX); include(step.x); });
  }
  include(result?.root);
  if (!finite(min) || !finite(max)) throw new Error('Введите начальное приближение.');
  const pad = max > min ? (max - min) * .17 : Math.max(1, Math.abs(min) * .12);
  const minX = min - pad, maxX = max + pad;
  const segments = plotFunction(inputs.expression || '', minX, maxX);
  const heights = segments.flatMap(seg => seg.map(p => p.y)).sort((l, r) => l - r);
  let minF = Math.min(0, heights[Math.floor((heights.length - 1) * .025)]);
  let maxF = Math.max(0, heights[Math.ceil((heights.length - 1) * .975)]);
  for (const step of result?.steps ?? []) {
    for (const y of [step.fx, step.previousFx, step.fa, step.fb]) {
      if (finite(y)) { minF = Math.min(minF, y); maxF = Math.max(maxF, y); }
    }
  }
  const fPad = maxF > minF ? maxF * .1 - minF * .1 : 1;
  minF -= fPad; maxF += fPad;
  if (!finite(minF) || !finite(maxF) || !finite(maxF - minF)) {
    throw new Error('Уменьшите диапазон значений, чтобы построить график.');
  }
  // Clip disconnected branches separately. A pole must not become a line through zero.
  const clipped: PlotPoint[][] = [];
  let total = 0;
  for (const segment of segments) {
    let path: PlotPoint[] = [];
    function finish() { if (path.length > 1) { clipped.push(path); total += path.length; } path = []; }
    for (let i = 1; i < segment.length; i++) {
      const start = segment[i - 1], end = segment[i];
      if ((start.y < minF && end.y < minF) || (start.y > maxF && end.y > maxF)) { finish(); continue; }
      function clippedPoint(p: PlotPoint) {
        const y = Math.max(minF, Math.min(maxF, p.y));
        if (p.y === y) return p;
        const t = (y / 2 - start.y / 2) / (end.y / 2 - start.y / 2);
        return { x: start.x + t * (end.x - start.x), y };
      }
      if (!path.length) path.push(clippedPoint(start));
      path.push(clippedPoint(end));
      if (end.y < minF || end.y > maxF) finish();
    }
    finish();
  }
  // Bound the SVG work per view, preserving segment ends and never joining branches.
  const stride = Math.max(1, Math.ceil(total / 560));
  const curves = clipped.slice(0, 500).map(segment =>
    segment.filter((_, i) => i % stride === 0 || i === segment.length - 1));
  return { minX, maxX, minF, maxF, curves };
}

/** Keep the selected step and both ends of a long trajectory on screen. */
export function visibleSteps(steps: EquationStep[], index: number, limit = 9): EquationStep[] {
  if (steps.length <= limit) return steps;
  const chosen = Math.max(0, Math.min(steps.length - 1, index));
  const indices = new Set([chosen]);
  for (let i = 0; i < limit - 1; i++) indices.add(Math.round(i * (steps.length - 1) / (limit - 2)));
  return [...indices].sort((a, b) => a - b).map(i => steps[i]);
}

