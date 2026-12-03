import { describe, expect, it } from 'vitest';
import { sceneDomain, visibleSteps } from './sceneGeometry';
import { solveEquation, type EquationStep } from './solve';

const inputs = { expression: 'x^3 - 2*x - 5', a: '1', b: '3', x0: '2', epsilon: '1e-8', maxIterations: '100' };

describe('геометрия 3D-графика', () => {
  it('показывает исходную кривую до вычисления и сохраняет разрыв у полюса', () => {
    const d = sceneDomain({ mode: 'bisection', inputs: { ...inputs, expression:'1/(x-2)' } });
    expect(d.curves.length).toBeGreaterThanOrEqual(2);
    for (const curve of d.curves) {
      expect(curve.every(p => p.x < 2) || curve.every(p => p.x > 2)).toBe(true);
      expect(curve.every(p => p.y >= d.minF && p.y <= d.maxF)).toBe(true);
    }
  });
  it('вмещает реальные приближения Ньютона за пределами исходного отрезка', () => {
    const data = { ...inputs, expression:'x^2-2', x0:'.1' };
    const result = solveEquation('newton',data);
    const d = sceneDomain({ mode: 'newton', inputs:data, result });
    for (const s of result.steps) {
      expect(s.x).toBeGreaterThan(d.minX); expect(s.x).toBeLessThan(d.maxX);
      expect(s.fx).toBeGreaterThan(d.minF); expect(s.fx).toBeLessThan(d.maxF);
    }
  });
  it('при длинном решении оставляет начальный, выбранный и последний слои', () => {
    const steps: EquationStep[] = Array.from({length:5000},(_,i) => ({ k:i+1,x:i,fx:0,error:null }));
    const layers = visibleSteps(steps,3529).map(s => s.k);
    expect(layers).toEqual([...new Set(layers)].sort((a,b) => a-b));
    expect(layers).toEqual(expect.arrayContaining([1,3530,5000]));
    expect(layers.length).toBeLessThanOrEqual(9);
  });
  it('строит постоянную нулевую функцию и показывает ошибку незавершённого ввода', () => {
    const d = sceneDomain({ mode:'chord', inputs:{...inputs,expression:'0'} });
    expect(d.minF).toBeLessThan(0); expect(d.maxF).toBeGreaterThan(0);
    expect(() => sceneDomain({ mode:'bisection',inputs:{...inputs,a:''} })).toThrow();
  });
});

