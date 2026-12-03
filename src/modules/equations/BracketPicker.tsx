import { useState } from 'react';
import { NumericField } from '../../shared/ui/NumericField';
import { scanBrackets } from './solve';
import { displayNumber } from './IterationReport';

type Scan = ReturnType<typeof scanBrackets>;
interface Props {
  inputs: Record<string, string>;
  showBounds: boolean;
  onBounds: (change: Record<string, string>) => void;
  onChoose: (a: number, b: number) => void;
}

export default function BracketPicker({ inputs, showBounds, onBounds, onChoose }: Props) {
  const [spacing, setSpacing] = useState('0.5');
  const [selection, setSelection] = useState(0);
  const [output, setOutput] = useState<{ key: string; scan?: Scan; error?: string }>();
  const key = JSON.stringify([inputs.expression, inputs.a, inputs.b, spacing]);
  const current = output?.key === key ? output : undefined;
  const matches = current?.scan?.brackets;
  function scan() {
    try {
      setOutput({ key, scan: scanBrackets({ ...inputs, h: spacing }) });
      setSelection(0);
    } catch (error) {
      setOutput({ key, error: error instanceof Error ? error.message : 'Не удалось проверить отрезок.' });
    }
  }

  return <details className="numerical-help equation-scan">
    <summary>Отделить корни на отрезке</summary>
    <p>Проверяются значения функции с шагом h. При смене знака между соседними точками внутри может быть корень. Корни без смены знака такой поиск может пропустить.</p>
    {showBounds && <div className="fields-grid numerical-coordinates">
      <NumericField name="scan-a" label="От a" value={inputs.a} onChange={a => onBounds({ a })} />
      <NumericField name="scan-b" label="До b" value={inputs.b} onChange={b => onBounds({ b })} />
    </div>}
    <div className="equation-scan-actions">
      <NumericField name="scan-h" label="Шаг h" value={spacing} onChange={setSpacing} />
      <button type="button" className="button button-secondary" onClick={scan}>Проверить отрезок</button>
    </div>
    {current?.error && <p className="inline-error" role="alert">{current.error}</p>}
    {matches && <div className="equation-brackets">
      {matches.length ? <>
        <label>Найденные интервалы
          <select value={selection} onChange={event => setSelection(Number(event.target.value))}>
            {matches.map(([a, b], i) => <option key={i} value={i}>
              {a === b ? 'Точный корень ' + displayNumber(a) : '[' + displayNumber(a) + '; ' + displayNumber(b) + ']'}
            </option>)}
          </select>
        </label>
        <button type="button" className="button button-secondary" onClick={() => onChoose(...matches[selection])}>
          {showBounds ? 'Взять середину за x₀' : 'Выбрать интервал'}
        </button>
      </> : <p role="status">При этом шаге смена знака и точные нули не найдены.</p>}
    </div>}
  </details>;
}
