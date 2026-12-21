import { describe, expect, it } from 'vitest';
import { type Method, methods, family } from './catalog';
import { solveSystem } from './systems';
import { presets } from './presets';
import { solveCurve, evaluateCurve } from './curves';
import { analyzeInterval } from './continuity';
import { show } from './display';
import { calculateForHistory } from '../../shared/history/recordCalculation';
import { guides } from '../reference/guides';

const initial = presets.systems[0].fields;
const testCurve = { points: '2 5\n0 1\n1 2', target: '1,5' };
const testScan = { a: '-2', b: '2', h: '0.5', epsilon: '1e-8' };

describe('практическая работа по системам уравнений', () => {
  it('проверяет ответы, оценку и первые итерации из задания', () => {
    const report = solveSystem('compare', initial);
    const [g, j, s] = report.solutions;
    expect(report.m).toBe(2);
    expect(report.initial.bound).toBe(4);
    expect(g.fractions).toEqual(['1', '1', '1']);
    expect(g.product).toEqual([6, 7, 8]);
    expect(g.residual).toBe(0);
    expect(j.iterations[1].vector).toEqual([1.5, 1.4, 8 / 6]);
    expect(s.iterations[1].vector).toEqual([1.5, 1.1, 0.9]);
    expect(report.precision.map(t => t.counts)).toEqual([[7, 3], [12, 5], [17, 7]]);
    for (const iterative of [j, s]) {
      expect(iterative.iterations.at(-2)!.bound!).toBeGreaterThan(report.epsilon);
      expect(iterative.bound!).toBeLessThanOrEqual(report.epsilon);
      expect(iterative.actual!).toBeLessThanOrEqual(iterative.bound!);
    }
  });
  it('меняет только правую часть', () => {
    const out = solveSystem('compare', presets.systems[1].fields);
    expect(out.control).toEqual([1, 2, 3]);
    expect(out.solutions[0].product).toEqual([9, 14, 21]);
    expect(out.precision.map(t => t.counts)).toEqual([[8, 4], [13, 6], [18, 8]]);
    expect(out.m).toBe(2);
  });
  it('выбирает ведущий элемент и вычисляет несократимую дробь', () => {
    const r = solveSystem('gauss', {system: 'y=1\n3x=1\nz=1/4'});
    expect(r.solutions[0].steps[1].title).toMatch(/Меняем/);
    expect(r.solutions[0].fractions).toEqual(['1/3', '1', '0,25']);
    expect(r.solutions[0].residuals).toEqual([0, 0, 0]);
  });
  it('поддерживает знаки, дроби и перенос членов через равенство', () => {
    const r = solveSystem('gauss', {system: '0,5*x + 1 = 2\n y − 1/2z = 1\n 1 = z - 1'});
    expect(r.solutions[0].vector).toEqual([2, 2, 2]);
  });
  it.each(['gauss','jacobi','seidel'] as const)('отдельно выполняет %s', id => {
    const r = solveSystem(id, initial);
    expect(r.solutions.map(s => s.method)).toEqual([id]);
    expect(r.precision).toEqual([]);
  });
  it('начальные нули могут быть ответом', () => {
    const r = solveSystem('jacobi', { system: 'x=0\ny=0\nz=0' });
    expect(r.solutions[0].iterations).toHaveLength(1);
    expect(r.solutions[0].bound).toBe(0);
  });
  it('не выдаёт последнее приближение за решение', () => {
    const r = solveSystem('seidel', { ...initial, maxIterations: '1' });
    expect(r.solutions[0].success).toBe(false);
    expect(r.summary).toMatch(/Лимит/);
  });
  it('вычисляет по невязке при отсутствии преобладания', () => {
    const r = solveSystem('compare', presets.systems[3].fields);
    expect(r.m).toBeLessThanOrEqual(0);
    expect(r.solutions[2].bound).toBeNull();
    expect(r.solutions[2].residual!).toBeLessThanOrEqual(r.epsilon);
    expect(r.solutions[0].vector).toEqual([-1, 3, 1]);
  });
  it('различает ноль на диагонали, зависимые строки и противоречие', () => {
    expect(solveSystem('jacobi', {system:'y=1\nx=1\nz=1'}).summary).toMatch(/диагонали/);
    expect(solveSystem('gauss', {system:'x=1\nx=1\nz=1'}).summary).toMatch(/Бесконечно/);
    expect(solveSystem('gauss', {system:'x=1\nx=2\nz=1'}).summary).toMatch(/несовместна/);
  });
  it.each(['x*y=1', 'x^2=1', 'z=1/0', 'x=NaN', '1 2x=0', 'eval(x)=0', 'x==7', 'x+=1'])('отклоняет %s', line => {
    expect(() => solveSystem('gauss', {system:line + '\ny=1\nz=2'})).toThrow();
  });
  it.each([{epsilon:'0'}, {epsilon:'-1'}, {maxIterations:'5001'}, {maxIterations:'2.5'}])('проверяет параметры %o', extra => {
    expect(() => solveSystem('compare', { ...initial, epsilon: extra.epsilon ?? initial.epsilon, maxIterations: extra.maxIterations ?? initial.maxIterations })).toThrow();
  });
});
describe('интерполяция и экстраполяция', () => {
  it.each(['lagrange','newton-interpolation'] as const)('%s восстанавливает квадратный полином', id => {
    const result = solveCurve(id, testCurve);
    expect(result.value).toBeCloseTo(3.25, 12);
    expect(result.deviation).toBeLessThan(1e-12);
    expect(evaluateCurve(JSON.parse(JSON.stringify(result)), 1.75)).toBeCloseTo(4.0625, 12);
  });
  it('натуральный сплайн непрерывен до второй производной', () => {
    const r = solveCurve('spline', {points: '0 0\n1 1\n2 0',target: '0.5'});
    expect(r.value).toBeCloseTo(0.6875, 12);
    if (r.model.kind !== 'spline') throw new Error();
    expect(r.model.second).toEqual([0, -3, 0]);
    const [p, q] = r.model.pieces;
    expect(p.b + 2*p.c + 3*p.d).toBeCloseTo(q.b, 12);
    expect(2*p.c + 6*p.d).toBeCloseTo(2*q.c, 12);
  });
  it.each(['lagrange','spline','newton-interpolation'] as const)('совпадает с узлом для %s', id => {
    expect(solveCurve(id, {...testCurve, target: '1'}).value).toBeCloseTo(2, 12);
  });
  it('продолжает ближайший отрезок справа и слева', () => {
    expect(solveCurve('linear', {...testCurve,target:'3'}).value).toBe(8);
    expect(solveCurve('linear', {...testCurve,target:'-1'}).value).toBe(0);
  });
  it('продолжает полином', () => {
    expect(solveCurve('polynomial', {...testCurve,target:'3'}).value).toBe(10);
  });
  it('удвоение значений', () => {
    const r = solveCurve('exponential', {points:'0 2\n1 4\n2 8',target:'3'});
    expect(r.value).toBeCloseTo(16, 12);
    expect(r.summary).toBe('y(3) ≈ 16');
  });
  it('проверяет область, число точек и корректность узлов', () => {
    expect(() => solveCurve('linear', testCurve)).toThrow(/экстраполяции/);
    expect(() => solveCurve('spline', {...testCurve,target:'3'})).toThrow(/интерполяции/);
    expect(() => solveCurve('exponential', {points:'0 0\n1 1',target:'3'})).toThrow(/полож|больше нуля/);
    expect(() => solveCurve('lagrange', {points:'1 2\n1 3',target:'1'})).toThrow(/повторяется/);
    expect(() => solveCurve('linear', {points:'1 2',target:'3'})).toThrow();
  });
});
describe('численная проверка отрезка', () => {
  it.each(['1/x','1/(x-0.134)','1/(x-0.137)^2','(x-0.233)/(x-0.233)'])('разрыв %s не корень', expression => {
    const r = analyzeInterval({...testScan, expression});
    expect(r.gaps.length).toBeGreaterThan(0);
    expect(r.roots).toEqual([]);
    expect(r.segments.every(line => line.every(p => Number.isFinite(p.y)))).toBe(true);
  });
  it('различает полюсы и корни тангенса', () => {
    const r = analyzeInterval({...testScan, expression:'tan(x)'});
    expect(r.gaps).toHaveLength(2);
    expect(r.roots.map(p => p.x)).toEqual([0]);
  });
  it('отделяет и уточняет несколько корней с изменённым шагом', () => {
    const r = analyzeInterval({...testScan, expression:'x^3 - 3*x', h:'0.3'});
    expect(r.gaps).toEqual([]);
    expect(r.roots).toHaveLength(3);
    [-Math.sqrt(3), 0, Math.sqrt(3)].forEach((value,i) => expect(r.roots[i].x).toBeCloseTo(value, 7));
    expect(r.rows.at(-1)?.x).toBe(2);
  });
  it('учитывает корни на границе и в узле, где нет смены знака', () => {
    expect(analyzeInterval({...testScan, expression:'(x + 2)*x^2*(x - 2)'}).roots.map(p => p.x)).toEqual([-2, 0, 2]);
  });
  it('проверяет касание вне узлов без ложного корня при малом положительном минимуме', () => {
    const roots = analyzeInterval({...testScan,expression:'(x-0.19)^2'}).roots;
    expect(roots.map(p => p.x)).toEqual([0.19]);
    expect(analyzeInterval({...testScan,expression:'(x-0.19)^2+1e-14'}).roots).toEqual([]);
  });
  it('сообщает об отсутствии области определения', () => {
    expect(analyzeInterval({...testScan, expression:'sqrt(-1)'}).segments).toEqual([]);
  });
  it('выделяет нулевую функцию', () => expect(analyzeInterval({...testScan,expression:'0'}).allZero).toBe(true));
  it('убирает отрицательный ноль и хвосты, сохраняя малые ненулевые значения', () => {
    expect([show(-0),show(0.29,2),show(-0.299,2),show(0.000094),show(1.09e-10)]).toEqual(['0','0,29','−0,29','0,000094','1×10^−10']);
  });
});
it.each(Object.keys(methods) as Method[])('есть справка и сериализуемая запись для %s', id => {
  const values = presets[family(id)][0].fields;
  const { entry, result } = calculateForHistory(id, values);
  expect(guides[id].formulas.length).toBeGreaterThan(0);
  expect(entry.inputs).toEqual(values);
  expect(entry.title).toBe(methods[id]);
  expect(JSON.parse(JSON.stringify(result))).toEqual(result);
});
