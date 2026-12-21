import { lazy, Suspense, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { names, variables, type Solution, type Step, type SystemResult } from './systems';
import type { Fields } from './catalog';
import { parenthetic, show } from './display';
import { Table } from './Table';

const SourcePanel = lazy(() => import('./SourcePanel'));
const display = (x: number | null) => x === null ? '—' : show(x);
const vector = (items: number[]) => '(' + items.map(v => show(v)).join('; ') + ')';
function answer(s: Solution, i: number) {
  const part = s.fractions?.[i];
  return part ? part.includes('/') ? part + ' ≈ ' + show(s.vector![i]) : part : s.vector ? show(s.vector[i]) : '—';
}

function Matrix({ matrix, row }: Pick<Step, 'matrix' | 'row'>) {
  return <div className="nm-matrix-wrap"><table className="nm-matrix" aria-label="Расширенная матрица">
    <thead><tr>{['x', 'y', 'z', 'b'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
    <tbody>{matrix.map((r, i) => <tr key={i} className={row === i ? 'nm-highlight' : ''}>
      {r.map((v, j) => <td key={j}>{v}</td>)}
    </tr>)}</tbody>
  </table></div>;
}

function Operation({ step }: { step: Step }) {
  return <div className="nm-operation">
    <Matrix matrix={step.matrix} row={step.row}/>
    <div><h3>{step.title}</h3>
      {step.lines.map((line, i) => <div key={i} className="nm-line">{step.lines.length === 4 ? ['x', 'y', 'z', 'b'][i] + '  ' : ''}{line}</div>)}
    </div>
  </div>;
}

function Elimination({ steps }: { steps: Step[] }) {
  const [index, setIndex] = useState(0);
  const step = Math.min(index, steps.length - 1);
  return <>
    <div className="nm-steps">
      <button type="button" aria-label="Предыдущий шаг" disabled={!step} onClick={() => setIndex(step - 1)}><ChevronLeft size={18}/></button>
      <span>Шаг {step + 1} из {steps.length}</span>
      <input type="range" min="0" max={steps.length - 1} value={step} onChange={event => setIndex(+event.target.value)} aria-label="Шаг метода Гаусса"/>
      <button type="button" aria-label="Следующий шаг" disabled={step + 1 === steps.length} onClick={() => setIndex(step + 1)}><ChevronRight size={18}/></button>
    </div>
    <Operation step={steps[step]}/>
  </>;
}

function precisionText(r: SystemResult) {
  const [j, s] = r.solutions.slice(1);
  if (!j?.success || !s?.success) return 'Прочерк означает, что за указанный лимит метод не получил подтверждённый результат.';
  const diff = j.iterations.length - s.iterations.length;
  return (diff === 0 ? 'Потребовалось одинаковое число шагов.' : (diff > 0 ? 'Методу Зейделя' : 'Методу Якоби') +
    ' потребовалось меньше шагов (' + (Math.min(j.iterations.length, s.iterations.length) - 1) + ' вместо ' + (Math.max(j.iterations.length, s.iterations.length) - 1) + ').') + ' Для другой матрицы порядок может измениться.';
}
function Comparison({ r }: { r: SystemResult }) {
  return <>
    <Table title="Сравнение методов" headers={['Метод', 'x', 'y', 'z', 'Шаги', 'Невязка ρ', 'Статус']} rows={r.solutions.map(s =>
      [names[s.method], ...variables.map((_, i) => s.success ? answer(s, i) : '—'),
        s.iterations.length ? s.iterations.length - 1 : '—', display(s.residual), s.status])}/>
    <h3>Как точность влияет на число шагов</h3>
    <Table title="Изменение точности" headers={['Точность ε', 'Якоби', 'Зейдель']} rows={r.precision.map(row =>
      [show(row.eps), ...row.counts.map(n => n ?? '—')])}/>
    <p>{precisionText(r)} {r.m <= 0 && 'Строгого диагонального преобладания нет. Остановка по невязке.'}</p>
  </>;
}
function Check({ r, s }: { r: SystemResult; s: Solution }) {
  if (!s.vector) return <p className="nm-notice">{s.status}</p>;
  return <>
    <h3>Проверка подстановкой</h3>
    <Table title="Подстановка решения" headers={['Строка', 'A · x', 'Правая часть b', 'b − A · x']} rows={r.matrix.map((row, i) =>
      [i + 1, s.fractions ? r.exactRows[i][3] : show(s.product[i]), r.exactRows[i][3] ?? show(row[3]), show(s.residuals[i])])}/>
    <p>Максимальная невязка ρ = {display(s.residual)}.{s.bound !== null && ' Оценка ρ/m = ' + show(s.bound) + '.'}
      {s.actual !== null && ' Ошибка относительно контрольного решения равна ' + show(s.actual) + '.'}</p>
  </>;
}

function Dominance({ r }: { r: SystemResult }) {
  return <>
    <h3>Диагональное преобладание</h3>
    <div className="nm-dominance">{r.margins.map((row, i) =>
      <div key={i}><span>Строка {i + 1}</span><strong>{row.diagonal} {row.margin > 0 ? '>' : row.margin === 0 ? '=' : '<'} {row.others}</strong></div>)}</div>
    <p className={r.m > 0 ? '' : 'nm-notice'}>Минимальный запас m = {show(r.m)}. {r.m > 0 ?
      'Проверяем ρ/m ≤ ε. Для начальных нулей оценка равна ' + display(r.initial.bound) + '.' :
      'Строгого преобладания нет. Сходимость не гарантирована, используем условие ρ ≤ ε без оценки ошибки.'}</p>
  </>;
}

function Iterations({ r, s }: { r: SystemResult; s: Solution }) {
  const [k, setK] = useState(1);
  const steps = s.iterations;
  if (!steps.length) return null;
  const last = steps.length - 1;
  const active = Math.min(k, last);
  const seidel = s.method === 'seidel';
  const expressions = (index?: number) => r.exactRows.map((row, i) => {
    const terms = variables.map((v, j) => {
      if (j === i) return '';
      const latest = seidel && j < i;
      const val = index ? parenthetic(show(steps[latest ? index : index - 1].vector[j])) :
        v + (latest ? '₍ₖ₎' : '₍ₖ₋₁₎');
      return ' − ' + parenthetic(row[j]) + ' · ' + val;
    });
    return <div key={i}>{variables[i]} = ({row[3]}{terms.join('')}) / {parenthetic(row[i])}
      {index ? ' ≈ ' + show(steps[index].vector[i]) : ''}</div>;
  });
  return <>
    <h3>Формулы итераций</h3>
    <p>{seidel ? 'В y подставляем новое x, а в z сразу подставляем новые x и y. Индекс k обозначает текущий шаг.' :
      'Все значения справа берём из предыдущего вектора с номером k − 1. До конца шага он остаётся прежним.'}</p>
    <div className="nm-equation">{expressions()}</div>
    <h3>Приближения по шагам</h3>
    <p>Начальный вектор (0; 0; 0) имеет номер 0. Выберите номер шага для подстановки чисел.</p>
    <Table title={'Итерации. ' + names[s.method]} headers={['k', 'x', 'y', 'z', 'ρ', 'Оценка ρ/m', 'Статус']} highlight={active}
      rows={steps.map(step => [step.k ? <button className="nm-pick" type="button" onClick={() => setK(step.k)}>{step.k}</button> : 0,
        ...step.vector.map(v => show(v)), show(step.residual), display(step.bound), step.done ? 'Выполнено' : step.k === last ? 'Остановка' : 'Продолжаем'])}/>
    {active > 0 && <>
      <div className="nm-steps">
        <button type="button" aria-label="Предыдущая итерация" disabled={active <= 1} onClick={() => setK(active - 1)}><ChevronLeft size={18}/></button>
        <span>Подстановка {active} из {last}</span><input aria-label="Номер итерации" type="range" min={1} max={last} value={active} onChange={event => setK(+event.target.value)}/>
        <button type="button" aria-label="Следующая итерация" disabled={active === last} onClick={() => setK(active + 1)}><ChevronRight size={18}/></button>
      </div>
      <div aria-live="polite" className="nm-equation">{expressions(active)}</div>
      <details><summary>Подстановки по шагам</summary>
        {steps.slice(1).map(({ k: n }) => n <= 15 || n > last - 5 ?
          <div className="nm-equation" key={n}><b>Шаг {n}</b>{expressions(n)}</div> :
          n === 16 ? <p key={n}>Шаги 16–{last - 5} доступны по номеру в таблице.</p> : null)}
      </details>
    </>}
  </>;
}

export function SystemOverview({ r }: { r: SystemResult }) {
  const s = r.solutions[0];
  return <>
    <div className={'nm-vector' + (s.success ? '' : ' nm-unconfirmed')}>
      {s.vector ? variables.map((v, i) => <div key={i}><span>{v}</span><strong>{answer(s, i)}</strong></div>) : <p>{s.status}</p>}
    </div>
    {r.solutions.length > 1 ? <Comparison r={r}/> : s.method === 'gauss' ?
      <><Elimination steps={s.steps}/><p>Дроби сокращаются после каждой операции. Последний столбец b меняется вместе с коэффициентами.</p></> :
      <><p className={s.success ? 'nm-result-text' : 'nm-notice'}>{s.status}{s.vector && !s.success ? '. Показано последнее приближение.' : ''}</p>
        <div className="nm-dominance"><div><span>Итераций</span><strong>{s.iterations.length ? s.iterations.length - 1 : '—'}</strong></div>
          <div><span>Невязка ρ</span><strong>{display(s.residual)}</strong></div><div><span>Оценка ρ/m</span><strong>{display(s.bound)}</strong></div></div>
        <Dominance r={r}/></>}
  </>;
}

export function SystemDetails({ r, fields }: { r: SystemResult; fields: Fields }) {
  const compare = r.solutions.length > 1;
  return <>
    <section className="panel nm-section">
      <h2>Проверка решения</h2>
      <p>{r.control ? 'Контроль по правилу Крамера даёт ' + vector(r.control) + '. Для невязки берём наибольший модуль разности b − A · x.' :
        'Определитель равен нулю. Последние строки матрицы после исключения показывают, совместна ли система.'}</p>
      {compare && <Dominance r={r}/>}
      {compare ? <Table title="Проверка трёх решений" headers={['Метод', 'A · x', 'b − A · x', 'Оценка ρ/m', 'Фактическая ошибка']} rows={r.solutions.map(s =>
        [names[s.method], s.vector ? vector(s.product) : '—', s.vector ? vector(s.residuals) : '—', display(s.bound),
          s.method === 'gauss' && s.success ? '0' : display(s.actual)])}/> : <Check r={r} s={r.solutions[0]}/>}
      {compare && <p>Правая часть b = {vector(r.matrix.map(row => row[3]))}. При её замене коэффициенты A сохраняются, поэтому запас преобладания остаётся тем же.</p>}
    </section>
    {r.solutions.map(s => s.method === 'gauss' ?
      <details className="panel nm-section" key={s.method}><summary>Гаусс. Все преобразования матрицы</summary>
        {s.steps.map((step, i) => <Operation key={i} step={step}/>)}
      </details> :
      <details className="panel nm-section" key={s.method} open={!compare}><summary>{names[s.method]}. Таблица итераций и подстановки</summary>
        {compare && <Check r={r} s={s}/>}<Iterations r={r} s={s}/>
      </details>)}
    <Suspense fallback={<div className="skeleton-line"/>}><SourcePanel data={fields}/></Suspense>
  </>;
}
