import { parseNumber } from '../../shared/utils/format';
import { scanBrackets, solveBracket } from '../equations/solve';
import { compileExpression, type Coordinates } from '../numerical/parser';
import { plotFunction } from '../numerical/math';
import type { Fields } from './catalog';
import { show } from './display';

type Gap = { a: number; b: number; issue: 'domain' | 'pole' | 'jump' };
type Root = { contact?: boolean; a: number; b: number; x: number; residual: number; iterations: number };
export const issues = {
  domain: 'Функция не определена или значение слишком велико',
  pole: 'Возможный ноль знаменателя или полюс тангенса',
  jump: 'Резкая смена значений. Уменьшите шаг и проверьте пределы',
};

export function analyzeInterval(inputs: Fields) {
  const expression = inputs.expression ?? '';
  const eps = parseNumber(inputs.epsilon ?? '0.0001', 'Точность ε');
  if (eps <= 0) throw new Error('Точность ε должна быть положительной.');
  const { rows } = scanBrackets(inputs);
  const a = rows[0].x, b = rows[rows.length - 1].x;
  if (a === b || !Number.isFinite(b - a)) throw new Error('Задайте отрезок ненулевой конечной длины.');
  const guards: Array<(p: Coordinates) => number> = [];
  const fn = compileExpression(expression, ['x'], guards);
  if (guards.length > 32) throw new Error('Сократите формулу до 32 проверяемых знаменателей, степеней и тангенсов.');
  const f = (x: number) => fn({ x, y: 0, z: 0 });
  let probes = 0;
  function sample(x: number) {
    const p = { x, y: 0, z: 0 };
    probes++;
    return { x, y: fn(p), guards: guards.map(test => test(p)) };
  }
  type Sample = ReturnType<typeof sample>;
  const gaps: Gap[] = [], roots: Root[] = [];
  let unresolved = 0, flat = false;
  function gap(l: Sample, r: Sample, issue: Gap['issue']) {
    const last = gaps.at(-1);
    if (last && last.b === l.x && last.issue === issue) last.b = r.x;
    else gaps.push({ a: l.x, b: r.x, issue });
  }
  function exact(p: Sample) {
    if (p.y === 0 && roots.at(-1)?.x !== p.x) roots.push({ a: p.x, b: p.x, x: p.x, residual: 0, iterations: 0 });
  }
  // Check intermediate samples even if endpoints have the same sign. A sign
  // reversal of a denominator is not a bracket for a zero of the function.
  function inspect(l: Sample, r: Sample, depth: number) {
    const mid = sample(l.x + (r.x - l.x) / 2);
    const valid = [l, mid, r].map(p => Number.isFinite(p.y));
    const pole = l.guards.some((v, i) => (v > 0) !== (mid.guards[i] > 0) || (mid.guards[i] > 0) !== (r.guards[i] > 0));
    // A squared denominator can touch zero without changing sign. Its relative
    // curvature remains large under repeated subdivision near that minimum.
    const valley = l.guards.some((v, i) => {
      const w = r.guards[i], c = mid.guards[i];
      return Math.abs(c - v / 2 - w / 2) > .2 * Math.max(Math.abs(v), Math.abs(c), Math.abs(w));
    });
    const scale = Math.max(Math.abs(l.y), Math.abs(mid.y), Math.abs(r.y));
    const curved = scale > 0 && Math.abs(mid.y - l.y / 2 - r.y / 2) > scale * .55;
    const suspect = !valid.every(Boolean) || pole || valley || curved;
    if (suspect && valid.some(Boolean) && depth < 14 && mid.x > l.x && mid.x < r.x && probes < 65000) {
      inspect(l, mid, depth + 1);
      inspect(mid, r, depth + 1);
      return;
    }
    exact(l);
    if (!valid.every(Boolean)) gap(l, r, 'domain');
    else if (pole || valley) gap(l, r, 'pole');
    else if (curved && ![l.y, mid.y, r.y].includes(0)) gap(l, r, 'jump');
    else if (l.y === 0 && mid.y === 0 && r.y === 0) flat = true;
    else if (mid.y === 0) exact(mid);
    else if (l.y !== 0 && r.y !== 0 && (l.y > 0) !== (r.y > 0)) {
      if (roots.length >= 1000) throw new Error('Более 1000 корней. Уменьшите отрезок.');
      try {
        const { root, residual, iterations } = solveBracket('bisection', f, l.x, r.x, eps, 120);
        roots.push({ a: l.x, b: r.x, x: root, residual, iterations });
      } catch {
        unresolved++;
      }
    }
    exact(r);
  }
  let left = sample(a);
  for (let i = 1; i < rows.length; i++) {
    const start = left.x, end = rows[i].x;
    for (let j = 1; j <= 4; j++) {
      const right = sample(j === 4 ? end : start + (end - start) * (j / 4));
      if (right.x > left.x) inspect(left, right, 0);
      left = right;
    }
  }
  // A double root need not reverse the sign. Search local minima of |f|,
  // but accept a contact only on an actual zero, never just a small value.
  for (let i = 1; i + 1 < rows.length; i++) {
    const l = rows[i - 1], c = rows[i], r = rows[i + 1];
    if (!l.y || !c.y || !r.y || Math.sign(l.y) !== Math.sign(c.y) || Math.sign(r.y) !== Math.sign(c.y)) continue;
    if (Math.abs(c.y) > Math.abs(l.y) || Math.abs(c.y) >= Math.abs(r.y)) continue;
    if (gaps.some(g => g.a <= r.x && g.b >= l.x) || roots.some(t => t.x >= l.x && t.x <= r.x)) continue;
    let u = l.x, v = r.x;
    for (let k = 0; k < 100 && probes < 90000; k++) {
      const p = u + (v - u) / 3, q = v - (v - u) / 3;
      if (p === u || q === v) break;
      const fp = Math.abs(f(p)), fq = Math.abs(f(q));
      probes += 2;
      if (!Number.isFinite(fp) || !Number.isFinite(fq)) break;
      if (fp === 0 || fq === 0) {
        const x = fp === 0 ? p : q;
        roots.push({ a: x, b: x, x, residual: 0, iterations: 0, contact: true });
        break;
      }
      if (fp < fq) v = q;
      else u = p;
    }
  }
  roots.sort((p, q) => p.x - q.x);
  const allZero = flat && gaps.length === 0 && rows.every(row => row.y === 0) && roots.every(root => root.residual === 0 && !root.iterations);
  if (allZero) roots.length = 0;
  if (roots.length > 1000 || gaps.length > 1000) throw new Error('Слишком много особых точек. Сократите отрезок.');
  let segments: ReturnType<typeof plotFunction> = [];
  try {
    const raw = plotFunction(expression, a, b);
    // Do not join the two sides of a detected hole, even for removable discontinuities.
    let g = 0;
    for (const segment of raw) {
      let line: typeof segment = [];
      for (const p of segment) {
        while (g < gaps.length && p.x > gaps[g].b) { g++; line = []; }
        if (g < gaps.length && p.x >= gaps[g].a) { line = []; continue; }
        if (line.length === 0) segments.push(line);
        line.push(p);
      }
    }
  } catch (reason) {
    if (!gaps.length) throw reason;
  }
  const summary = gaps.length ? 'Проблемных участков: ' + gaps.length : 'На сетке разрывов не обнаружено';
  return { kind: 'scan' as const, rows, a, b, probes, gaps, roots, allZero, flat, unresolved, segments, summary,
    details: ['[' + show(a) + '; ' + show(b) + ']', 'Шаг ' + inputs.h,
      allZero ? 'Нули во всех проверенных узлах' : 'Найдено корней: ' + roots.length] };
}
export type ScanResult = ReturnType<typeof analyzeInterval>;
