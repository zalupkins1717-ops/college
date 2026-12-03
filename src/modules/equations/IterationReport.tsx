import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { EquationMode, EquationResult, EquationStep } from './solve';
import './iteration-report.css';

const decimal = new Intl.NumberFormat('ru-RU', { maximumSignificantDigits: 10, useGrouping: false });
const scientific = new Intl.NumberFormat('ru-RU', { maximumSignificantDigits: 6, notation: 'scientific' });

export function displayNumber(n: number) {
  if (n === 0) return '0';
  const size = Math.abs(n);
  return size < 1e-5 || size >= 1e10 ? scientific.format(n) : decimal.format(n);
}

type Column = readonly [keyof EquationStep, string];
const columns: Record<EquationMode, readonly Column[]> = {
  bisection: [['a', 'a'], ['b', 'b'], ['x', 'Середина c'], ['fa', 'f(a)'], ['fx', 'f(c)'], ['fb', 'f(b)'], ['error', '(b − a) / 2']],
  chord: [['a', 'a'], ['b', 'b'], ['fa', 'f(a)'], ['fb', 'f(b)'], ['x', 'xₖ'], ['fx', 'f(xₖ)'], ['error', '|Δx|']],
  newton: [['previousX', 'xₙ'], ['previousFx', 'f(xₙ)'], ['slope', 'f′(xₙ)'], ['x', 'xₙ₊₁'], ['fx', 'f(xₙ₊₁)'], ['error', '|Δx|']],
};

// Near a root, different coordinates may round to the same ten-digit label.
function numbersForStep(step: EquationStep) {
  const coordinates = [step.a, step.b, step.previousX, step.x].filter((n): n is number => n !== undefined);
  const close = new Set(coordinates.filter(value => coordinates.some(other =>
    other !== value && displayNumber(other) === displayNumber(value))));
  return (value: number) => close.has(value)
    ? value.toString().replace('.', ',').replace(/e\+?/i, 'E')
    : displayNumber(value);
}

function describeStep(mode: EquationMode, step: EquationStep, last: boolean, epsilon: string, format: (value: number) => string) {
  const operand = (value: number) => value < 0 ? '(' + format(value) + ')' : format(value);
  const { a, b, fa, fb, previousX, previousFx, slope, x, fx } = step;
  const value = format(x);
  let construction = '';
  let formula = '';
  let next = '';

  if (mode === 'newton' && previousX !== undefined && previousFx !== undefined && slope !== undefined) {
    construction = 'Касательная пересекает ось x';
    formula = 'xₙ₊₁ = ' + format(previousX) + ' − ' + operand(previousFx) + ' / ' + operand(slope);
    next = 'От точки x = ' + format(previousX) + ' проводим касательную с наклоном ' + format(slope) +
      '. Пересечение с осью x даёт новое приближение ' + value + '.';
  } else if (a !== undefined && b !== undefined && fa !== undefined && fb !== undefined) {
    if (mode === 'bisection') {
      construction = 'Середина отрезка';
      formula = 'c = (' + format(a) + ' + ' + operand(b) + ') / 2';
    } else {
      construction = 'Хорда пересекает ось x';
      formula = 'xₖ = ' + format(a) + ' − ' + operand(fa) + ' · (' +
        format(b) + ' − ' + operand(a) + ') / (' + format(fb) + ' − ' + operand(fa) + ')';
    }
    if (fx !== 0 && !last) {
      const moveLeft = (fa > 0) === (fx > 0);
      next = 'В точке x = ' + value + ' значение функции ' + (fx > 0 ? 'положительное' : 'отрицательное') +
        ', как и на ' + (moveLeft ? 'левом' : 'правом') + ' конце. ' +
        (moveLeft ? 'Переносим левую границу' : 'Переносим правую границу') + ' в эту точку. ' +
        'Смена знака сохраняется на [' + format(moveLeft ? x : a) + '; ' + format(moveLeft ? b : x) + '].';
    }
  }

  if (fx === 0) {
    next += (next ? ' ' : '') + 'В этой точке f(x) = 0. Найден точный корень, вычисление завершено.';
  } else if (last) {
    const distance = mode === 'bisection' ? 'Половина длины отрезка' : 'Изменение приближения';
    const accuracy = step.error === null ? '' : distance + ' ' + format(step.error) + ' ≤ ε = ' + epsilon + '. ';
    next += (next ? ' ' : '') + accuracy + 'Проверка невязки пройдена. Приближённый корень равен ' + value + '.';
  }
  return { construction, formula, next };
}

interface Props {
  mode: EquationMode;
  inputs: Record<string, string>;
  result: EquationResult;
  stepIndex: number;
  onStepChange: (index: number) => void;
}

const PAGE_SIZE = 12;

export default function IterationReport({ mode, inputs, result, stepIndex, onStepChange }: Props) {
  const { steps } = result;

  if (!steps.length) {
    return <section className="iteration-report iteration-exact">
      <h2>Проверка исходной точки</h2>
      <p className="iteration-equation">f({displayNumber(result.root)}) = 0</p>
      <p>{mode === 'newton' ? 'Начальное приближение' : 'Один из концов отрезка'} уже даёт точный корень. Итерации не потребовались.</p>
    </section>;
  }

  const index = Math.max(0, Math.min(stepIndex, steps.length - 1));
  const step = steps[index];
  const format = numbersForStep(step);
  const epsilon = (inputs.epsilon || '—').replace('.', ',');
  const text = describeStep(mode, step, index === steps.length - 1, epsilon, format);
  const offset = Math.floor(index / PAGE_SIZE) * PAGE_SIZE;
  const visible = steps.slice(offset, offset + PAGE_SIZE);
  const x = format(step.x);
  return <section className="iteration-report">
    <article className="iteration-insight" aria-label="Разбор выбранного шага">
      <header className="iteration-insight-heading">
        <h2>Разбор шага {step.k}</h2>
        <span>{step.k} из {steps.length}</span>
      </header>
      <div className="iteration-insight-body">
        <div className="iteration-calculation">
          <h3>{text.construction || 'Приближение корня'}</h3>
          <p className="iteration-equation">{text.formula} <strong>≈ {x}</strong></p>
          <p className="iteration-rationale">{text.next}</p>
        </div>
        <dl className="iteration-values">
          <div><dt>Значение f(x)</dt><dd>{displayNumber(step.fx)}</dd></div>
          <div><dt>Невязка |f(x)|</dt><dd>{displayNumber(Math.abs(step.fx))}</dd></div>
          <div><dt>{mode === 'bisection' ? 'Половина отрезка' : 'Изменение |Δx|'}</dt>
            <dd>{step.error === null ? 'Первый шаг' : displayNumber(step.error)}</dd></div>
        </dl>
      </div>
    </article>

    <div className="iteration-log">
      <header><h2>Таблица итераций</h2><p>Выберите строку, чтобы увидеть её на графике и в разборе.</p></header>
      <div className="iteration-table-scroll" tabIndex={0} role="region" aria-label="Таблица итераций">
        <table>
          <caption className="sr-only">Приближения корня по шагам</caption>
          <thead><tr><th scope="col">Шаг</th>{columns[mode].map(([key, title]) => <th key={key} scope="col">{title}</th>)}</tr></thead>
          <tbody>{visible.map((row, i) => {
            const rowIndex = offset + i;
            const selected = rowIndex === index;
            const rowNumber = numbersForStep(row);
            return <tr key={row.k} className={selected ? 'iteration-current' : undefined} onClick={() => onStepChange(rowIndex)}>
              <th scope="row"><button type="button" aria-label={'Показать шаг ' + row.k} aria-pressed={selected}>{row.k}</button></th>
              {columns[mode].map(([key]) => {
                const value = row[key];
                return <td key={key} className={key === 'x' ? 'iteration-x' : undefined}>{typeof value === 'number' ? rowNumber(value) : '—'}</td>;
              })}
            </tr>;
          })}</tbody>
        </table>
      </div>
      {steps.length > PAGE_SIZE && <nav aria-label="Страницы итераций" className="iteration-pagination">
        <span>Строки {offset + 1}–{offset + visible.length} из {steps.length}</span>
        <div>
          <button type="button" disabled={offset === 0} onClick={() => onStepChange(offset - PAGE_SIZE)} aria-label="Предыдущая страница таблицы"><ChevronLeft size={16} aria-hidden="true" /></button>
          <button type="button" disabled={offset + PAGE_SIZE >= steps.length} onClick={() => onStepChange(offset + PAGE_SIZE)} aria-label="Следующая страница таблицы"><ChevronRight size={16} aria-hidden="true" /></button>
        </div>
      </nav>}
    </div>
  </section>;
}
