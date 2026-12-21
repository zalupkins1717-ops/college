import type { NewHistoryEntry } from './database';
import { getCalculator, isCalculatorId } from '../../modules/calculators/model/definitions';
import { evaluate } from '../../modules/calculators/model/evaluate';
import { isNumericalMode, numericalTitles, previewNumerical } from '../../modules/numerical/preview';
import { equationTitles, isEquationMode, solveEquation } from '../../modules/equations/solve';

import { isMethod, methods } from '../../modules/methods/catalog';
import { runMethod } from '../../modules/methods/run';

type Inputs = Record<string, string>;

/** The server creates the displayed answer and the database record from the same calculation. */
export function calculateForHistory(calculatorId: string, inputs: Inputs) {
  const base = { calculatorId, inputs, unit: '' };
  if (isMethod(calculatorId)) {
    const result = runMethod(calculatorId, inputs);
    const entry: NewHistoryEntry = { ...base, title: methods[calculatorId], summary: result.summary, details: result.details };
    if (result.kind === 'curve') entry.numericalResult = { value: result.value };
    return { result, entry };
  }
  if (isEquationMode(calculatorId)) {
    const result = solveEquation(calculatorId, inputs);
    const entry: NewHistoryEntry = { ...base, title: equationTitles[calculatorId], summary: result.summary,
      details: result.details, numericalResult: { value: result.root } };
    return { result, entry };
  }
  if (isNumericalMode(calculatorId)) {
    const result = previewNumerical(calculatorId, inputs);
    const entry: NewHistoryEntry = { ...base, title: numericalTitles[calculatorId], summary: result.summary,
      details: result.details, numericalResult: result.segments ? { segments: result.segments } : { value: result.value } };
    return { result, entry };
  }
  if (!isCalculatorId(calculatorId)) throw new Error('Неизвестный метод вычисления.');
  const result = evaluate(calculatorId, inputs, Number(inputs.displayPrecision ?? 2));
  const details = result.metrics.map(metric => [metric.label + ':', metric.value, metric.unit].filter(Boolean).join(' '));
  if (result.interval) details.push(result.interval.label + ': ' + result.interval.value);
  const entry: NewHistoryEntry = { ...base, title: getCalculator(calculatorId).title,
    summary: [result.label + ':', result.value, result.unit].filter(Boolean).join(' '), details, unit: result.unit };
  return { result, entry };
}
