import { describe, expect, it } from 'vitest';
import { axisTicks, horizontalRange, inspectCurve, methodDrawing, verticalRange } from './planeGeometry';
import { solveEquation } from './solve';

const inputs = { expression: 'x^2-2', a: '1', b: '2', x0: '1.5', epsilon: '1e-8', maxIterations: '100' };
const evaluate = (x: number) => x * x - 2;

describe('построения на координатной плоскости', () => {
  it('подсвечивает половину, содержащую корень', () => {
    const answer = solveEquation('bisection', inputs);
    const draw = methodDrawing('bisection', inputs, answer.steps[0], evaluate, [0, 3]);
    expect(draw.interval).toEqual([1, 2]);
    expect(draw.retained).toEqual([1, 1.5]);
    expect(draw.estimate).toEqual({ x: 1.5, y: 0.25 });
  });

  it('хорда проходит через обе точки кривой и пересекает ось в приближении', () => {
    const step = solveEquation('chord', inputs).steps[0];
    const { line } = methodDrawing('chord', inputs, step, evaluate, [0, 3]);
    const [a, b] = line!;
    expect(a.y).toBe(evaluate(a.x));
    expect(b.y).toBe(evaluate(b.x));
    expect(a.x - a.y * (b.x - a.x) / (b.y - a.y)).toBeCloseTo(step.x, 13);
  });

  it('масштаб не меняет начальную точку Ньютона, а касательная лежит на правильной прямой', () => {
    const source = { ...inputs, x0: '', derivative: '2*x' };
    const draw = methodDrawing('newton', source, undefined, evaluate, [1.3, 1.4]);
    expect(draw.marks[0].x).toBe(1.5);
    for (const point of draw.line!) expect(point.y).toBeCloseTo(0.25 + 3 * (point.x - 1.5), 13);
    const step = solveEquation('newton', source).steps[0];
    const [a, b] = methodDrawing('newton', source, step, evaluate, [0, 3]).line!;
    expect(a.x - a.y * (b.x - a.x) / (b.y - a.y)).toBeCloseTo(step.x, 13);
  });

  it('рисует обе ветви с разрывом и показывает сообщение, если формула недописана', () => {
    const curve = inspectCurve('1/(x-0.125)', -1, 1);
    expect(curve.segments!.length).toBeGreaterThan(1);
    expect(curve.segments!.some(line => line[0].x < 0.125 && line.at(-1)!.x > 0.125)).toBe(false);
    expect(inspectCurve('sin(', -1, 1).error).toBeTruthy();
  });

  it('обрабатывает корень в исходной точке и разумное число делений при малом диапазоне', () => {
    const source = { ...inputs, expression: 'x-2', x0: '2' };
    const answer = solveEquation('newton', source);
    expect(answer.steps).toEqual([]);
    const [a, b] = horizontalRange('newton', source, answer);
    expect(a).toBeLessThan(2);
    expect(b).toBeGreaterThan(2);
    const vertical = verticalRange([1, 3], { marks: [] }, a, b);
    expect(vertical[0]).toBeLessThan(0);
    const ticks = axisTicks(2.0945514801, 2.0945514811, 6);
    expect(ticks.length).toBeGreaterThan(2);
    expect(ticks.length).toBeLessThan(8);
    expect(new Set(ticks).size).toBe(ticks.length);
  });
});
