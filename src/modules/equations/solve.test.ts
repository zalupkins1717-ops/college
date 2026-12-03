import { describe, expect, it } from 'vitest';
import { scanBrackets, solveEquation } from './solve';
import type { EquationMode } from './solve';

const cubic = {
  expression: 'x^3 - 2*x - 5', derivative: '', a: '1', b: '3', x0: '2',
  epsilon: '0,0001', maxIterations: '100',
};
const modes: EquationMode[] = ['bisection', 'chord', 'newton'];

describe('решение f(x) = 0', () => {
  it.each(modes)('решает пример из работы методом %s', mode => {
    const result = solveEquation(mode, cubic);
    expect(result.root).toBeCloseTo(2.0945514815423265, 4);
    expect(result.residual).toBeCloseTo(Math.abs(result.root ** 3 - 2 * result.root - 5), 14);
    expect(result.iterations).toBe(result.steps.length);
    expect(result.steps.at(-1)?.x).toBe(result.root);
    expect(JSON.parse(JSON.stringify(result))).toEqual(result);
    for (const [i, step] of result.steps.entries()) {
      expect(step.k).toBe(i + 1);
      expect(step.fx).toBeCloseTo(step.x ** 3 - 2 * step.x - 5, 12);
      if (mode === 'newton') {
        expect(step.x).toBeCloseTo(step.previousX! - step.previousFx! / step.slope!, 12);
      } else {
        expect(step.a).toBeLessThan(step.x);
        expect(step.b).toBeGreaterThan(step.x);
        expect(Math.sign(step.fa!)).toBe(-Math.sign(step.fb!));
      }
    }
  });

  it.each(['bisection', 'chord'] as const)('принимает переставленные границы и точный конец: %s', mode => {
    expect(solveEquation(mode, { ...cubic, a: '3', b: '1' })).toEqual(solveEquation(mode, cubic));
    for (const [a, b] of [['1', '3'], ['3', '4'], ['3', '3']]) {
      const exact = solveEquation(mode, { ...cubic, expression: 'x-3', a, b });
      expect([exact.root, exact.residual, exact.iterations, exact.steps]).toEqual([3, 0, 0, []]);
    }
    expect(() => solveEquation(mode, { ...cubic, a: '3', b: '4' })).toThrow(/знаки/);
    expect(() => solveEquation(mode, { ...cubic, expression: '1/(x-2)' })).toThrow(/не определена/);
    expect(() => solveEquation(mode, { ...cubic, expression: '1/(x-2.013)' })).toThrow();
  });

  it('использует аналитическую производную и середину отрезка при пустом x₀', () => {
    const answer = solveEquation('newton', { ...cubic, x0: '', derivative: '3*x**2-2' });
    expect(answer.steps[0].slope).toBe(10);
    expect(answer.steps[0].previousX).toBe(2);
    expect(answer.root).toBeCloseTo(2.0945514815423265, 7);
  });

  it('останавливается в точном кратном корне до деления на нулевую производную', () => {
    const result = solveEquation('newton', { ...cubic, expression: 'x^2', x0: '0' });
    expect([result.root, result.iterations]).toEqual([0, 0]);
  });

  it('различает нулевую производную, стагнацию и исчерпание лимита', () => {
    expect(() => solveEquation('newton', { ...cubic, derivative: '0' })).toThrow(/производная/);
    expect(() => solveEquation('newton', { ...cubic, derivative: '1e100' })).toThrow(/перестало/);
    expect(() => solveEquation('chord', { ...cubic, expression: '(x^10-1)*1e-200', a: '0', b: '20', maxIterations: '20' })).toThrow(/итераций/);
    for (const mode of modes) expect(() => solveEquation(mode, { ...cubic, maxIterations: '1' })).toThrow(/итераций/);
  });

  it('проверяет конечность на каждом шаге и однозначность полей', () => {
    expect(() => solveEquation('newton', { ...cubic, derivative: 'sqrt(-1)' })).toThrow(/производная/);
    expect(() => solveEquation('newton', { ...cubic, expression: 'ln(x)+10', x0: '1' })).toThrow(/не определена/);
    for (const val of ['0', 'NaN', '-1', '1foo']) {
      expect(() => solveEquation('chord', { ...cubic, epsilon: val })).toThrow();
    }
    for (const val of ['0', '5001', '1.8']) {
      expect(() => solveEquation('chord', { ...cubic, maxIterations: val })).toThrow();
    }
    expect(() => solveEquation('chord', { ...cubic, expression: 'globalThis.x' })).toThrow();
  });

  it.each(modes)('допускает произвольный масштаб выражения: %s', mode => {
    const answer = solveEquation(mode, { ...cubic, expression: '1e-100*(x^3-2*x-5)' });
    expect(answer.root).toBeCloseTo(2.0945514815423265, 4);
  });

  it.each(modes)('подтверждает близкий исходный корень при машинном округлении: %s', mode => {
    const result = solveEquation(mode, { ...cubic, expression: 'x^2-2',
      a: '1.41421356', b: '1.5', x0: '1.41421356', epsilon: '1e-10' });
    expect(Math.abs(result.root - Math.SQRT2)).toBeLessThan(1e-10);
  });

  it.each(['bisection', 'chord'] as const)('не принимает сужение к полюсу при растущей невязке: %s', mode => {
    expect(() => solveEquation(mode, { ...cubic, expression: '1e-20/(x-2.013)', epsilon: '1e-6' })).toThrow();
  });

  it.each(['bisection', 'chord'] as const)('обрабатывает огромный отрезок без переполнения: %s', mode => {
    const result = solveEquation(mode, { ...cubic, expression: 'x', a: '-1e308', b: '1e308' });
    expect(result.root).toBe(0);
    expect(result.steps.every(s => Object.values(s).every(v => v === null || Number.isFinite(v)))).toBe(true);
  });
});

describe('отделение корней', () => {
  it('включает остаточный интервал и оба точных конца по одному разу', () => {
    const scan = scanBrackets({ expression: 'x*(x-1)*(x-2.6)', a: '2.6', b: '0', h: '0.5' });
    expect(scan.rows.at(-1)).toEqual({ x: 2.6, y: 0 });
    expect(scan.brackets).toEqual([[0, 0], [1, 1], [2.6, 2.6]]);
    expect(scanBrackets({ expression: 'x-1.6', a: '0', b: '1.7', h: '1' }).brackets).toEqual([[1, 1.7]]);
  });

  it('не соединяет соседей через неопределённую точку и ограничивает объём табуляции', () => {
    const scan = scanBrackets({ expression: '1/x', a: '-1', b: '1', h: '1' });
    expect(scan.rows[1]).toEqual({ x: 0, y: null });
    expect(scan.brackets).toEqual([]);
    expect(() => scanBrackets({ expression: 'x', a: '0', b: '8', h: '0' })).toThrow();
    expect(() => scanBrackets({ expression: 'x', a: '0', b: '8', h: '0.00001' })).toThrow(/точек/);
  });

  it('включает обе границы на очень узком и очень широком отрезке', () => {
    const narrow = scanBrackets({ expression: 'x', a: '0', b: '5e-324', h: '1e308' });
    expect(narrow.rows.map(p => p.x)).toEqual([0, 5e-324]);
    const wide = scanBrackets({ expression: 'x', a: '-1e308', b: '1e308', h: '1e308' });
    expect(wide.rows.map(p => p.x)).toEqual([-1e308, 0, 1e308]);
  });
});
