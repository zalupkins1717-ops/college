import { describe, expect, it } from 'vitest';
import { calculateForHistory } from './recordCalculation';
import { getDefaults } from '../../modules/calculators/model/definitions';

describe('единый результат для экрана и истории сервера', () => {
  it('сохраняет исходный ввод с запятой и выбранную точность', () => {
    const inputs = { ...getDefaults('area'), a: '3,25', b: '4', displayPrecision: '4' };
    const { entry } = calculateForHistory('area', inputs);
    expect(entry.inputs).toEqual(inputs);
    expect(entry.summary).toContain('13,0000');
    expect(entry.unit).toBe('см²');
  });

  it('сохраняет неокруглённое значение частной производной и ветви графика', () => {
    const partial = { expression: 'x*y^2', axis: 'y', x: '2', y: '4', z: '0', h: '0,01' };
    expect(calculateForHistory('partial', partial).entry.numericalResult?.value).toBeCloseTo(16);
    const plot = calculateForHistory('plot', { expression: '1/x', min: '-1', max: '1' });
    expect(plot.entry.numericalResult?.segments?.length).toBeGreaterThan(1);
  });

  it.each(['bisection', 'chord', 'newton'])('сохраняет корень, выдаваемый методом %s', calculatorId => {
    const inputs = { expression: 'x^3 - 2*x - 5', a: '1', b: '3', x0: '2', derivative: '', epsilon: '0.000001', maxIterations: '100' };
    const { result, entry } = calculateForHistory(calculatorId, inputs);
    expect(entry.inputs).toEqual(inputs);
    expect(entry.numericalResult?.value).toBeCloseTo(2.09455148, 5);
    expect(result).toHaveProperty('root', entry.numericalResult?.value);
  });

  it('отклоняет неизвестные методы и неверные данные', () => {
    expect(() => calculateForHistory('другое', {})).toThrow();
    expect(() => calculateForHistory('derivative', { expression: 'x+', x: '2' })).toThrow();
    expect(() => calculateForHistory('area', { ...getDefaults('area'), a: '' })).toThrow();
  });
});
