import { historyRepository } from '../../../shared/history/repository';
import type { CalculatorId, Inputs } from './definitions';
import type { Result } from './evaluate';

export const calculationService = {
  run(id: CalculatorId, inputs: Inputs, precision: number, requestId?: string) {
    return historyRepository.calculate<Result>(id, { ...inputs, displayPrecision: String(precision) }, requestId);
  },
};
