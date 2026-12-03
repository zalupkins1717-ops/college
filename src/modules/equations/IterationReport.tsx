import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import FunctionPlot from '../numerical/FunctionPlot';
import { plotFunction } from '../numerical/math';
import type { EquationMode, EquationResult, EquationStep } from './solve';

const decimal = new Intl.NumberFormat('ru-RU', { maximumSignificantDigits: 10, useGrouping: false });
const scientific = new Intl.NumberFormat('ru-RU', { maximumSignificantDigits: 6, notation: 'scientific' });
export function displayNumber(n: number) {
  const size = Math.abs(n);
  return size !== 0 && (size < 1e-5 || size >= 1e10) ? scientific.format(n) : decimal.format(n);
}

type Column = readonly [keyof EquationStep, string];
const columns: Record<EquationMode, readonly Column[]> = {
  bisection: [['a', 'a'], ['b', 'b'], ['x', 'Середина c'], ['fa', 'f(a)'], ['fx', 'f(c)'], ['error', '(b − a) / 2']],
  chord: [['a', 'a'], ['b', 'b'], ['fa', 'f(a)'], ['fb', 'f(b)'], ['x', 'xₖ'], ['fx', 'f(xₖ)'], ['error', '|Δx|']],
  newton: [['previousX', 'xₙ'], ['previousFx', 'f(xₙ)'], ['slope', 'f′(xₙ)'], ['x', 'xₙ₊₁'], ['error', '|Δx|']],
};

function plotBounds(result: EquationResult, inputs: Record<string, string>, mode: EquationMode) {
  let min = result.root;
  let max = result.root;
  const include = (x: number) => {
    if (Number.isFinite(x)) { min = Math.min(min, x); max = Math.max(max, x); }
  };
  if (mode === 'newton') {
    for (const step of result.steps) {
      include(step.x);
      if (step.previousX !== undefined) include(step.previousX);
    }
  } else {
    include(Number(inputs.a.replace(',', '.')));
    include(Number(inputs.b.replace(',', '.')));
  }
  const span = max - min;
  const pad = span > 0 ? span * .12 : Math.max(1, Math.abs(min) * .1);
  return { min: min - pad, max: max + pad };
}

function construction(mode: EquationMode, step: EquationStep | undefined, root: number) {
  if (!step) return { line: [], x: root, label: 'Точный корень' };
  const { a, b, fa, fb, previousX, previousFx, x, fx } = step;
  if (mode === 'chord' && a !== undefined && fa !== undefined && b !== undefined && fb !== undefined) {
    return { line: [{ x: a, y: fa }, { x: b, y: fb }], x, label: 'Хорда' };
  }
  if (mode === 'newton' && previousX !== undefined && previousFx !== undefined) {
    return { line: [{ x: previousX, y: previousFx }, { x, y: 0 }], x, label: 'Касательная' };
  }
  return { line: [{ x, y: 0 }, { x, y: fx }], x, label: 'Середина отрезка' };
}

const PAGE_SIZE = 12;
export default function IterationReport({ mode, inputs, result }: {
  mode: EquationMode; inputs: Record<string, string>; result: EquationResult;
}) {
  const [selected, setSelected] = useState(0);
  const plot = useMemo(() => {
    const bounds = plotBounds(result, inputs, mode);
    try { return { ...bounds, segments: plotFunction(inputs.expression, bounds.min, bounds.max) }; }
    catch { return undefined; }
  }, [inputs, mode, result]);
  const { steps } = result;
  const index = Math.min(selected, Math.max(0, steps.length - 1));
  const step = steps[index];
  const mark = construction(mode, step, result.root);
  const offset = Math.floor(index / PAGE_SIZE) * PAGE_SIZE;
  const visible = steps.slice(offset, offset + PAGE_SIZE);
  return <section className="panel equation-report">
    <h2>{step ? 'Ход решения' : 'График функции'}</h2>
    {plot && <>
      <FunctionPlot expression={inputs.expression} {...plot} construction={mark} />
      <div className="equation-legend"><span>f(x)</span><span>{mark.label}</span></div>
    </>}
    {step ? <>
      <div className="equation-step-controls">
        <label htmlFor="equation-step">Шаг {index + 1} из {steps.length}</label>
        <div>
          <button type="button" className="icon-button" disabled={index === 0} aria-label="Предыдущий шаг" onClick={() => setSelected(index - 1)}><ChevronLeft size={17} /></button>
          <input id="equation-step" type="range" min={1} max={steps.length} value={index + 1} disabled={steps.length === 1}
            onChange={event => setSelected(Number(event.target.value) - 1)} />
          <button type="button" className="icon-button" disabled={index === steps.length - 1} aria-label="Следующий шаг" onClick={() => setSelected(index + 1)}><ChevronRight size={17} /></button>
        </div>
      </div>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Таблица итераций">
        <table>
          <caption className="sr-only">Приближения корня на каждом шаге</caption>
          <thead><tr><th scope="col">Шаг</th>{columns[mode].map(([key, title]) => <th key={key} scope="col">{title}</th>)}</tr></thead>
          <tbody>{visible.map((row, i) => <tr key={row.k} className={index === offset + i ? 'equation-selected-row' : undefined}>
            <th scope="row"><button type="button" aria-label={'Показать шаг ' + row.k} aria-pressed={index === offset + i} onClick={() => setSelected(offset + i)}>{row.k}</button></th>
            {columns[mode].map(([key]) => <td key={key}>{typeof row[key] === 'number' ? displayNumber(row[key]) : '—'}</td>)}
          </tr>)}</tbody>
        </table>
      </div>
      {steps.length > PAGE_SIZE && <nav aria-label="Страницы итераций" className="equation-pages">
        <button type="button" disabled={!offset} onClick={() => setSelected(offset - PAGE_SIZE)}>Назад</button>
        <span>Строки {offset + 1}–{offset + visible.length} из {steps.length}</span>
        <button type="button" disabled={offset + PAGE_SIZE >= steps.length} onClick={() => setSelected(offset + PAGE_SIZE)}>Далее</button>
      </nav>}
    </> : <p className="muted">Функция равна нулю в исходной точке. Итерации не потребовались.</p>}
  </section>;
}
