import { historyRepository } from '../../shared/history/repository';
import type { NumericalMode, NumericalOutput } from './preview';

export * from './preview';

export async function runNumerical(mode: NumericalMode, inputs: Record<string, string>, requestId?: string): Promise<NumericalOutput> {
  const { result } = await historyRepository.calculate<NumericalOutput>(mode, inputs, requestId);
  return result;
}
