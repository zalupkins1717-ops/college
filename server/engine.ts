import { createInterface } from 'node:readline';
import { calculateForHistory } from '../src/shared/history/recordCalculation';

const requests = createInterface({ input: process.stdin, crlfDelay: Infinity });
requests.on('line', line => {
  try {
    const { calculatorId, inputs } = JSON.parse(line);
    const answer = calculateForHistory(calculatorId, inputs);
    process.stdout.write(JSON.stringify(answer) + '\n');
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Не удалось выполнить расчёт.';
    process.stdout.write(JSON.stringify({ error: message }) + '\n');
  }
});
