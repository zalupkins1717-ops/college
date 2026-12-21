import { parseNumber } from '../../shared/utils/format';
import { centralDifference } from '../numerical/math';
import { compileExpression } from '../numerical/parser';

export const equationTitles = {
  bisection: 'Половинное деление',
  chord: 'Метод хорд',
  newton: 'Метод Ньютона',
} as const;
export type EquationMode = keyof typeof equationTitles;
export const isEquationMode = (mode: string): mode is EquationMode => Object.hasOwn(equationTitles, mode);

export interface EquationStep {
  k: number;
  x: number;
  fx: number;
  error: number | null;
  a?: number;
  b?: number;
  fa?: number;
  fb?: number;
  previousX?: number;
  previousFx?: number;
  slope?: number;
}

export interface EquationResult {
  root: number;
  residual: number;
  iterations: number;
  steps: EquationStep[];
  summary: string;
  details: string[];
}

type Inputs = Record<string, string>;
type ScalarFunction = (x: number) => number;
const format = (n: number) => String(Number(n.toPrecision(10))).replace('.', ',');

function functionOfX(expression: string): ScalarFunction {
  const evaluate = compileExpression(expression, ['x']);
  return x => evaluate({ x, y: 0, z: 0 });
}

function interval(inputs: Inputs): [number, number] {
  const a = parseNumber(inputs.a ?? '', 'a');
  const b = parseNumber(inputs.b ?? '', 'b');
  return a <= b ? [a, b] : [b, a];
}

function midpoint(a: number, b: number) {
  return a < 0 && b > 0 ? (a + b) / 2 : a + (b - a) / 2;
}

function checked(f: ScalarFunction, x: number): number {
  const value = f(x);
  if (!Number.isFinite(value)) throw new Error('Функция не определена при x = ' + format(x) + '.');
  return value;
}

function completed(x: number, fx: number, steps: EquationStep[]): EquationResult {
  const residual = Math.abs(fx);
  return {
    root: x, residual, iterations: steps.length, steps,
    summary: 'x ≈ ' + format(x),
    details: ['Невязка |f(x)| = ' + format(residual), 'Итераций: ' + steps.length],
  };
}

// A small step alone can also mean stagnation at a nonzero residual or a pole.
// Scale by the initial residual so multiplying the equation by a constant is harmless.
function accurate(f: ScalarFunction, x: number, fx: number, baseline: number, step: number | null, epsilon: number) {
  if (fx === 0) return true;
  if (step === null || step > epsilon) return false;
  const residual = Math.abs(fx);
  if (residual / baseline <= Math.min(1, epsilon)) return true;
  // An accurate starting point can put the relative residual target below roundoff.
  // Verify a sign change within the requested distance and a decreasing residual.
  if (residual >= baseline) return false;
  const left = f(x - epsilon), right = f(x + epsilon);
  return Number.isFinite(left) && Number.isFinite(right) &&
    (left === 0 || right === 0 || (left > 0) !== (right > 0)) &&
    residual < Math.max(Math.abs(left), Math.abs(right));
}

function exhausted(): never {
  throw new Error('За заданное число итераций точность не достигнута. Измените начальные данные или увеличьте лимит.');
}

export function solveBracket(
  mode: 'bisection' | 'chord', f: ScalarFunction, a: number, b: number, epsilon: number, maxIterations: number,
): EquationResult {
  let fa = checked(f, a);
  if (fa === 0) return completed(a, 0, []);
  let fb = checked(f, b);
  if (fb === 0) return completed(b, 0, []);
  if ((fa > 0) === (fb > 0)) throw new Error('На концах отрезка должны быть разные знаки f(x) или точный корень.');

  const baseline = Math.min(Math.abs(fa), Math.abs(fb));
  const steps: EquationStep[] = [];
  let previous: number | undefined;
  for (let k = 1; k <= maxIterations; k++) {
    let x: number, error: number | null;
    if (mode === 'bisection') {
      x = midpoint(a, b);
      const width = b - a;
      error = Number.isFinite(width) ? width / 2 : b / 2 - a / 2;
    } else {
      // Interpolate from the nearer endpoint. The ratio is at most one, even when
      // computing the original differences (fb - fa) or (b - a) would overflow.
      const nearLeft = Math.abs(fa) <= Math.abs(fb);
      const ratio = nearLeft ? -fa / fb : -fb / fa;
      const weight = ratio / (1 + ratio);
      const from = nearLeft ? a : b, to = nearLeft ? b : a;
      const span = to - from;
      x = Number.isFinite(span) ? from + weight * span : from * (1 - weight) + to * weight;
      error = previous === undefined ? null : Math.abs(x - previous);
    }
    if (!Number.isFinite(x) || (error !== null && !Number.isFinite(error))) {
      throw new Error('Приближение выходит за пределы числового диапазона. Уменьшите отрезок.');
    }
    const fx = checked(f, x);
    steps.push({ k, a, fa, b, fb, x, fx, error });
    if (accurate(f, x, fx, baseline, error, epsilon)) return completed(x, fx, steps);
    if (x <= a || x >= b) {
      throw new Error('Границы перестали различаться при заданной точности. Проверьте функцию на разрыв или измените отрезок.');
    }
    if ((fa > 0) === (fx > 0)) { a = x; fa = fx; }
    else { b = x; fb = fx; }
    previous = x;
  }
  return exhausted();
}

function solveNewton(
  f: ScalarFunction, derivative: ScalarFunction, x: number, epsilon: number, maxIterations: number,
): EquationResult {
  let fx = checked(f, x);
  if (fx === 0) return completed(x, fx, []);
  const baseline = Math.abs(fx);
  const steps: EquationStep[] = [];
  for (let k = 1; k <= maxIterations; k++) {
    const slope = derivative(x);
    if (!Number.isFinite(slope) || slope === 0) {
      throw new Error('В текущей точке производная равна нулю или не определена. Измените x₀.');
    }
    const next = x - fx / slope;
    const error = Math.abs(next - x);
    if (!Number.isFinite(next) || !Number.isFinite(error)) throw new Error('Метод Ньютона расходится. Измените x₀.');
    const nextFx = checked(f, next);
    steps.push({ k, x: next, fx: nextFx, error, previousX: x, previousFx: fx, slope });
    if (accurate(f, next, nextFx, baseline, error, epsilon)) return completed(next, nextFx, steps);
    if (x === next) throw new Error('Приближение перестало меняться, но требуемая точность не достигнута.');
    x = next;
    fx = nextFx;
  }
  return exhausted();
}

export function solveEquation(mode: EquationMode, inputs: Inputs): EquationResult {
  const f = functionOfX(inputs.expression ?? '');
  const epsilon = parseNumber(inputs.epsilon ?? '', 'Точность ε');
  const maxIterations = parseNumber(inputs.maxIterations ?? '', 'Число итераций');
  if (epsilon <= 0) throw new Error('Точность ε должна быть больше нуля.');
  if (!Number.isInteger(maxIterations) || maxIterations < 1 || maxIterations > 5000) {
    throw new Error('Число итераций должно быть целым от 1 до 5000.');
  }
  if (mode === 'newton') {
    const x0 = inputs.x0?.trim() ? parseNumber(inputs.x0, 'x₀') : midpoint(...interval(inputs));
    const derivative = inputs.derivative?.trim()
      ? functionOfX(inputs.derivative) : (x: number) => centralDifference(f, x);
    return solveNewton(f, derivative, x0, epsilon, maxIterations);
  }
  if (mode !== 'bisection' && mode !== 'chord') throw new Error('Неизвестный метод решения уравнения.');
  const [a, b] = interval(inputs);
  return solveBracket(mode, f, a, b, epsilon, maxIterations);
}

export function scanBrackets(inputs: Inputs) {
  const f = functionOfX(inputs.expression ?? '');
  const [a, b] = interval(inputs);
  const h = parseNumber(inputs.h ?? '', 'Шаг h');
  if (h <= 0) throw new Error('Шаг h должен быть больше нуля.');
  const width = b - a;
  const intervals = Number.isFinite(width) ? width / h : b / h - a / h;
  const count = a === b ? 0 : Math.max(1, Math.ceil(intervals));
  if (!Number.isFinite(count) || count > 4000) throw new Error('Слишком много точек. Увеличьте шаг h.');
  const rows: Array<{ x: number; y: number | null }> = [];
  const brackets: Array<[number, number]> = [];
  for (let i = 0; i <= count; i++) {
    const offset = i * h;
    const candidate = Number.isFinite(offset) ? a + offset : (a / 2 + i * (h / 2)) * 2;
    const x = i === count ? b : Math.min(b, candidate);
    const previous = rows[rows.length - 1];
    if (previous && x <= previous.x) {
      if (x === b) break;
      throw new Error('Шаг h слишком мал, чтобы различить соседние точки.');
    }
    const value = f(x);
    const y = Number.isFinite(value) ? value : null;
    rows.push({ x, y });
    if (y === 0) brackets.push([x, x]);
    else if (y !== null && previous && previous.y !== null && previous.y !== 0 &&
      (previous.y > 0) !== (y > 0)) brackets.push([previous.x, x]);
  }
  return { rows, brackets };
}
