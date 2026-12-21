import { q, add, sub, mul, div, magnitude, real, exact, parseSystem, type Q } from './rational';
import { parenthetic, show } from './display';
import type { Fields, SystemMethod } from './catalog';

export const variables = ['x', 'y', 'z'];
export const names = { gauss: 'Гаусс', jacobi: 'Якоби', seidel: 'Зейдель' };
type Iterative = 'jacobi' | 'seidel';
export interface Step {
  title: string;
  matrix: string[][];
  lines: string[];
  row: number;
}
export interface Iteration {
  k: number;
  vector: number[];
  residual: number;
  bound: number | null;
  done: boolean;
}
export interface Solution {
  method: 'gauss' | Iterative;
  vector: number[] | null;
  status: string;
  success: boolean;
  residual: number | null;
  residuals: number[];
  product: number[];
  bound: number | null;
  actual: number | null;
  iterations: Iteration[];
  steps: Step[];
  fractions?: string[];
}
function decimalVector(x: Q[]) {
  const values = x.map(real);
  if (!values.every(Number.isFinite)) throw new Error('Величины слишком велики для численного сравнения.');
  return values;
}
function failed(method: Solution['method'], status: string, steps: Step[] = []): Solution {
  return { method, vector: null, status, success: false, residual: null, bound: null, actual: null,
    residuals: [], product: [], iterations: [], steps };
}

export function gauss(original: Q[][]): Solution {
  const rows = original.map(row => row.slice());
  const steps: Step[] = [];
  function record(title: string, row: number, lines: string[]) {
    steps.push({ title, row, matrix: rows.map(r => r.map(exact)), lines });
  }
  record('Исходная матрица [A | b]', -1, ['Последний столбец содержит правые части трёх уравнений.']);
  let k = 0;
  for (let j = 0; j < 3; j++) {
    let pivot = k;
    for (let r = k + 1; r < 3; r++) {
      if (sub(magnitude(rows[r][j]), magnitude(rows[pivot][j]))[0] > 0n) pivot = r;
    }
    const p = rows[pivot][j];
    if (p[0] === 0n) continue;
    const comment = 'В столбце ' + variables[j] + ' наибольший модуль среди оставшихся строк равен ' + exact(magnitude(p)) + '.';
    if (pivot !== k) {
      [rows[k], rows[pivot]] = [rows[pivot], rows[k]];
      record('Меняем строки ' + (k + 1) + ' и ' + (pivot + 1), k, [comment]);
    } else record('Выбираем ведущий элемент ' + exact(p), k, [comment]);
    const old = rows[k];
    rows[k] = old.map(v => div(v, p));
    record('Делим строку ' + (k + 1) + ' на ' + exact(p), k, old.map((v, i) =>
      exact(v) + ' ÷ ' + parenthetic(exact(p)) + ' = ' + exact(rows[k][i])));
    for (let r = k + 1; r < 3; r++) {
      const row = rows[r], factor = row[j];
      if (factor[0] === 0n) continue;
      rows[r] = row.map((v, i) => sub(v, mul(factor, rows[k][i])));
      record('Исключаем ' + variables[j] + ' из строки ' + (r + 1), r, row.map((v, i) =>
        exact(v) + ' − ' + parenthetic(exact(factor)) + ' · ' + parenthetic(exact(rows[k][i])) + ' = ' + exact(rows[r][i])));
    }
    k++;
  }
  if (k < 3) {
    const inconsistent = rows.slice(k).some(row => row[3][0] !== 0n);
    return failed('gauss', inconsistent ? 'Система несовместна' : 'Бесконечно много решений', steps);
  }
  const x = [q(0n), q(0n), q(0n)];
  for (let i = 2; i >= 0; i--) {
    let sum = rows[i][3], equation = exact(sum);
    for (let j = i + 1; j < 3; j++) {
      sum = sub(sum, mul(rows[i][j], x[j]));
      equation += ' − ' + parenthetic(exact(rows[i][j])) + ' · ' + parenthetic(exact(x[j]));
    }
    x[i] = div(sum, rows[i][i]);
    record('Обратный ход. Находим ' + variables[i], i, [variables[i] + ' = (' + equation + ') / ' + exact(rows[i][i]) + ' = ' + exact(x[i])]);
  }
  const product = original.map(row => x.reduce((acc, v, j) => add(acc, mul(v, row[j])), q(0n)));
  const residuals = product.map((v, i) => real(sub(original[i][3], v)));
  return { method: 'gauss', fractions: x.map(exact), vector: decimalVector(x), residual: Math.max(...residuals.map(Math.abs)),
    residuals, product: decimalVector(product), success: true, status: 'Точное решение', steps, iterations: [], bound: null, actual: null };
}

// An independent check for a nonsingular 3 × 3 system, including individual iterative runs.
function det(a: Q[][]) {
  function term(i: number, j: number, k: number) {
    return mul(a[0][i], sub(mul(a[1][j], a[2][k]), mul(a[1][k], a[2][j])));
  }
  return add(add(term(0, 1, 2), term(1, 2, 0)), term(2, 0, 1));
}
function controlVector(matrix: Q[][]) {
  const denominator = det(matrix);
  if (denominator[0] === 0n) return null;
  return decimalVector(variables.map((_, i) => div(det(matrix.map(r => r.map((v, j) => i === j ? r[3] : v))), denominator)));
}
function dominance(matrix: Q[][]) {
  return matrix.map((row, i) => {
    const diagonal = magnitude(row[i]);
    const others = row.slice(0, 3).reduce((s, v, j) => j === i ? s : add(s, magnitude(v)), q(0n));
    return { diagonal: exact(diagonal), others: exact(others), margin: real(sub(diagonal, others)) };
  });
}
function checks(matrix: number[][], vector: number[], m: number) {
  const product = matrix.map(row => vector.reduce((s, x, j) => s + x * row[j], 0));
  const residuals = product.map((v, i) => matrix[i][3] - v);
  const residual = Math.max(...residuals.map(Math.abs));
  const bound = m > 0 ? residual / m : null;
  return { product, residuals, residual, bound };
}
function iterate(method: Iterative, matrix: number[][], m: number, eps: number, max: number, control: number[] | null): Solution {
  const zero = matrix.findIndex((r, i) => r[i] === 0);
  if (zero !== -1) return failed(method, 'Ноль на диагонали в строке ' + (zero + 1) + '. Переставьте уравнения.');
  if (!control) return failed(method, 'Нет единственного решения. Проверьте систему методом Гаусса.');
  const iterations: Iteration[] = [];
  let vector = [0, 0, 0];
  for (let k = 0; k <= max; k++) {
    if (k > 0) {
      const next = vector.slice();
      for (let i = 0; i < 3; i++) {
        const row = matrix[i];
        let sum = 0;
        for (let j = 0; j < 3; j++) {
          if (j !== i) sum += row[j] * (method === 'seidel' && j < i ? next[j] : vector[j]);
        }
        next[i] = (row[3] - sum) / row[i];
      }
      vector = next;
    }
    const check = checks(matrix, vector, m);
    const { residual, bound } = check;
    if (!Number.isFinite(residual) || !Number.isFinite(bound ?? 0) || !vector.every(Number.isFinite)) {
      return { ...failed(method, 'Переполнение. Итерации остановлены.'), iterations };
    }
    const done = (bound ?? residual) <= eps;
    iterations.push({ k, vector, residual, bound, done });
    if (done || k === max) {
      const actual = Math.max(...vector.map((v, i) => Math.abs(v - control[i])));
      return { method, success: done, vector, iterations, steps: [], ...check, actual,
        status: done ? (m > 0 ? 'Точность достигнута' : 'Невязка ≤ ε') : 'Лимит шагов. Точность не достигнута' };
    }
  }
  throw new Error('Проверьте лимит итераций.');
}

export const jacobi = (matrix: number[][], m: number, eps: number, max: number, control: number[] | null) =>
  iterate('jacobi', matrix, m, eps, max, control);
export const seidel = (matrix: number[][], m: number, eps: number, max: number, control: number[] | null) =>
  iterate('seidel', matrix, m, eps, max, control);

export function solveSystem(id: SystemMethod, data: Fields) {
  const original = parseSystem(data.system ?? '');
  const matrix = original.map(decimalVector);
  const margins = dominance(original);
  const m = Math.min(...margins.map(row => row.margin));
  const control = controlVector(original);
  const epsText = (data.epsilon ?? '0.0001').trim().replace(',', '.');
  const epsilon = Number(epsText), max = Number(data.maxIterations ?? 1000);
  if (!/^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(epsText) || !Number.isFinite(epsilon) || epsilon <= 0) {
    throw new Error('Укажите положительную точность ε.');
  }
  if (!/^\d+$/.test((data.maxIterations ?? '1000').trim()) || !Number.isInteger(max) || max < 1 || max > 5000) {
    throw new Error('Лимит итераций должен быть целым числом от 1 до 5000.');
  }
  const solutions: Solution[] = [];
  if (id === 'gauss' || id === 'compare') solutions.push(gauss(original));
  if (id === 'jacobi' || id === 'compare') solutions.push(jacobi(matrix, m, epsilon, max, control));
  if (id === 'seidel' || id === 'compare') solutions.push(seidel(matrix, m, epsilon, max, control));
  const precision = id !== 'compare' ? [] : [1e-2, 1e-4, 1e-6].map(eps => ({
    eps, counts: [jacobi, seidel].map(method => {
      const run = method(matrix, m, eps, max, control);
      return run.success ? run.iterations.length - 1 : null;
    }),
  }));
  const first = solutions[0];
  const summary = first.success && first.vector ? first.vector.map((v, i) =>
    variables[i] + (first.fractions ? ' = ' + first.fractions[i] : ' ≈ ' + show(v))).join('   ') : first.status;
  const details = solutions.map(s => names[s.method] + ' · ' + (s.success ? (s.method === 'gauss' ? 'точно' :
    (s.iterations.length - 1) + ' ит., ρ = ' + show(s.residual!)) : s.status));
  return { kind: 'system' as const, matrix, exactRows: original.map(row => row.map(exact)), control, margins, m,
    initial: checks(matrix, [0, 0, 0], m), epsilon, max, solutions, precision, summary, details };
}
export type SystemResult = ReturnType<typeof solveSystem>;
