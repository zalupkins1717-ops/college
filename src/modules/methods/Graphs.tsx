import { Link } from 'react-router-dom';
import { useCallback, useMemo } from 'react';
import FunctionPlot from '../numerical/FunctionPlot';
import { Table } from './Table';
import { issues, type ScanResult } from './continuity';
import { evaluateCurve, type CurveResult } from './curves';
import { show } from './display';
import type { Fields } from './catalog';

export function CurvePlot({ result: r }: { result: CurveResult }) {
  const model = useCallback((x: number) => evaluateCurve(r, x), [r]);
  const markers = useMemo(() => [...r.points, { x: r.target, y: r.value, target: true }], [r]);
  return <>
    <div className="nm-key"><span>Исходные точки</span><span>{r.forecast ? 'Прогноз' : 'Искомая точка'}</span></div>
    <FunctionPlot expression={r.explanation.formula} min={r.min} max={r.max} segments={r.segments} model={model}
      markers={markers} forecast={r.forecast ? r.target < r.lo ? [r.target, r.lo] : [r.hi, r.target] : undefined}/>
  </>;
}
export function CurveDetails({ result: r }: { result: CurveResult }) {
  const e = r.explanation;
  return <>
    {r.warning && <p className="nm-notice">{r.warning}</p>}
    <section className="panel nm-section">
      <h2>{e.title}</h2><p>{e.note}</p>
      <div className="nm-equation">{e.formula}</div>
      <Table title={e.title} headers={e.columns} rows={e.rows.map(row => row.map(n => show(n)))}/>
      <h3>Подстановка для x* = {show(r.target)}</h3>
      <div className="nm-equation">{e.calculation}<br/>{r.summary}</div>
    </section>
    <details className="panel nm-section"><summary>Проверка по исходным точкам</summary>
      <p>Наибольшее отклонение в узлах равно {show(r.deviation)}. {r.forecast ? 'Это отклонение на известных данных. Ошибку прогноза можно узнать, когда появится новое измерение.' : 'Интерполяционная кривая должна проходить через каждый узел с учётом машинного округления.'}</p>
      <Table title="Проверка модели" headers={['xᵢ', 'Задано yᵢ', 'По модели', 'Разность']} rows={r.check.map(row => row.map(n => show(n)))}/>
    </details>
  </>;
}

export function IntervalPlot({ r, expression }: { r: ScanResult; expression: string }) {
  const markers = useMemo(() => r.roots.map(p => ({ x: p.x, y: 0, target: true })), [r]);
  return <>
    <div className="nm-key"><span>f(x)</span><span>{r.allZero ? 'Нули во всех узлах' : 'Корни (' + r.roots.length + ')'}</span>
      {r.gaps.length > 0 && <span>Зона проверки</span>}</div>
    {r.segments.length ? <FunctionPlot expression={expression} min={r.a} max={r.b} segments={r.segments} gaps={r.gaps} markers={markers}/>
      : <div className="nm-placeholder">На этом участке не удалось построить график. Проверьте область определения.</div>}
  </>;
}

export function IntervalDetails({ r, fields }: { r: ScanResult; fields: Fields }) {
  return <>
    <section className="panel nm-section">
      <h2>Проверка непрерывности</h2>
      <p>Проверено {r.rows.length} узлов с шагом {fields.h.replace('.', ',')}. С учётом уточнений выполнено {r.probes} проверок. По конечному набору значений нельзя доказать непрерывность на всём отрезке.</p>
      {r.gaps.length > 0 && <Table title="Подозрительные интервалы" headers={['От', 'До', 'Причина']} rows={r.gaps.map(g => [show(g.a, 12), show(g.b, 12), issues[g.issue]])}/>}
      {r.unresolved > 0 && <p className="nm-notice">Не удалось уточнить смену знака на {r.unresolved} участках. Проверьте функцию и шаг.</p>}
    </section>
    <section className="panel nm-section">
      <h2>Локализация корней</h2>
      <p>Нули в узлах отмечены сразу. На подотрезках со сменой знака корни уточнены половинным делением до ε = {fields.epsilon.replace('.', ',')}. Дополнительно проверены локальные минимумы |f|. Крупный шаг может пропустить близкие корни и касания оси.</p>
      {r.flat && <p className="nm-notice">На части сетки получены подряд нулевые значения. Проверьте, не равна ли функция нулю на целом промежутке.</p>}
      {r.roots.length ? <Table title="Корни и интервалы" headers={['Подотрезок', 'x', '|f(x)|', 'Шагов', 'Открыть решение']} rows={r.roots.map(p => {
        const draft = { expression: fields.expression, a: String(p.a), b: String(p.b), x0: String(p.a / 2 + p.b / 2), epsilon: fields.epsilon, maxIterations: '120', derivative: '' };
        return [p.a === p.b ? (p.contact ? 'Минимум |f|' : 'Узел сетки') : '[' + show(p.a) + '; ' + show(p.b) + ']', show(p.x, 11), show(p.residual), p.iterations,
          <div className="nm-links"><Link to="/bisection" state={{ draft }}>Деление</Link><Link to="/chord" state={{ draft }}>Хорды</Link><Link to="/newton" state={{ draft }}>Ньютон</Link></div>];
      })}/> : <p>{r.allZero ? 'Во всех проверенных узлах получены нули.' : 'Изолированные корни на этой сетке не найдены.'}</p>}
    </section>
    <details className="panel nm-section"><summary>Таблица значений на сетке</summary>
      <Table title="Узлы сетки" headers={['Номер', 'x', 'f(x)', 'Знак']} rows={r.rows.map(({ x, y }, i) =>
        [i, show(x, 12), y === null ? 'Не определена' : show(y), y === null ? '—' : y === 0 ? 'Ноль' : y > 0 ? '+' : '−'])}/>
    </details>
  </>;
}
