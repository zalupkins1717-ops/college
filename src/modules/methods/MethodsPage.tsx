import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, BookOpen, Check, SlidersHorizontal, RotateCcw } from 'lucide-react';
import type { HistoryEntry } from '../../shared/history/database';
import { historyRepository } from '../../shared/history/repository';
import { NumericField } from '../../shared/ui/NumericField';
import { family, familyTitles, groups, methods, type Method, type Fields } from './catalog';
import { presets } from './presets';
import { runMethod, type Result } from './run';
import { CurveDetails, CurvePlot, IntervalDetails, IntervalPlot } from './Graphs';
import { SystemOverview, SystemDetails } from './SystemsView';
import { FunctionInput, type ExtrapolationInputMode } from './FunctionInput';
import FunctionPlot from '../numerical/FunctionPlot';
import { plotFunctionExpression, type FunctionPlotData } from '../numerical/math';
import '../numerical/numerical.css';
import './methods.css';

const descriptions = {
  systems: 'Решите три уравнения с неизвестными x, y и z. Сравните точность методов и проверьте ответ подстановкой.',
  interpolation: 'Найдите значение между известными точками. Смените метод, чтобы сравнить форму кривой на тех же данных.',
  extrapolation: 'Продолжите зависимость за пределы известных точек. Затенённая область на графике показывает участок прогноза.',
  continuity: 'Проверьте область определения и найдите корни на отрезке. Подозрительные участки отмечены на графике.',
};
const tabs: Record<Method, string> = {
  gauss: 'Гаусс', jacobi: 'Якоби', seidel: 'Зейдель', compare: 'Сравнение', continuity: 'Анализ',
  lagrange: 'Лагранж', 'newton-interpolation': 'Ньютон', spline: 'Кубический сплайн',
  linear: 'Линейная', polynomial: 'Полиномиальная', exponential: 'Экспоненциальная',
};
const tips: Record<Method, string> = {
  gauss: 'Сначала получим треугольную матрицу, затем найдём z, y и x. Метод работает с точными дробями.',
  jacobi: 'На каждом шаге все три неизвестные вычисляются по предыдущему вектору.',
  seidel: 'Новые значения используются сразу. При вычислении z уже известны новые x и y.',
  compare: 'Каждый метод решает одну и ту же систему. Для Якоби и Зейделя начальное приближение равно (0; 0; 0).',
  lagrange: 'Каждый узел добавляет к ответу свой вклад. Их сумма даёт значение многочлена в точке x*.',
  'newton-interpolation': 'Строим таблицу разделённых разностей и по первой строке вычисляем значение многочлена.',
  spline: 'На каждом отрезке строим кубическую кривую. В узлах согласуем её значение, наклон и вторую производную.',
  linear: 'Продлеваем прямую через две ближайшие к прогнозу точки.',
  polynomial: 'Строим многочлен Ньютона через все узлы и вычисляем его за пределами исходного отрезка.',
  exponential: 'Подбираем прямую для ln y по всем точкам. Значения y должны быть положительными.',
  continuity: 'Шаг h задаёт расстояние между узлами. Точность ε управляет уточнением корня внутри найденного отрезка.',
};

interface Navigation { draft?: Fields; restore?: HistoryEntry }
export default function MethodsPage({ id }: { id: Method }) {
  const location = useLocation();
  const state = location.state as Navigation | null;
  const entry = state?.restore?.calculatorId === id ? state.restore : undefined;
  return <Workspace key={location.key + id} id={id} restore={entry} draft={state?.draft}/>;
}
function Workspace({ id, restore, draft }: { id: Method; restore?: HistoryEntry; draft?: Fields }) {
  const section = family(id);
  const isSystem = section === 'systems', isScan = id === 'continuity';
  const isExtrapolation = section === 'extrapolation';
  const options = presets[section];
  const [data, setData] = useState<Fields>(() => ({ ...options[0].fields, ...draft, ...restore?.inputs }));
  const [result, setResult] = useState<Result>();
  const [busy, setBusy] = useState(Boolean(restore));
  const [error, setError] = useState('');
  const pending = useRef(false);
  const receipt = useRef<string | undefined>(undefined);
  const preset = options.findIndex(item => Object.keys(item.fields).every(k => data[k] === item.fields[k]));
  const demo = useMemo(() => !restore && preset >= 0 ? runMethod(id, options[preset].fields) : undefined, [id, preset, options, restore]);
  const shown = result ?? demo;

  // --- Режим «Функция» для экстраполяции ---
  const [inputMode, setInputMode] = useState<ExtrapolationInputMode>('points');
  const [expression, setExpression] = useState('x^2');
  const [funcMin, setFuncMin] = useState('-5');
  const [funcMax, setFuncMax] = useState('5');
  const [plotData, setPlotData] = useState<FunctionPlotData | null>(null);
  const [plotError, setPlotError] = useState('');

  useEffect(() => {
    let active = true;
    if (restore) historyRepository.get(restore.id).then(record => {
      if (!record.savedResult) throw new Error();
      if (active) setResult(record.savedResult as Result);
    }).catch(() => { if (active) setError('Не удалось восстановить решение. Исходные данные доступны для повторного расчёта.'); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [restore]);

  function update(patch: Fields) {
    setData(prev => ({ ...prev, ...patch }));
    setError(''); setResult(undefined); receipt.current = undefined;
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending.current || busy) return;

    // Ветка для режима «Функция» в экстраполяции
    if (isExtrapolation && inputMode === 'function') {
      setPlotError('');
      try {
        const min = Number(funcMin.trim().replace(',', '.'));
        const max = Number(funcMax.trim().replace(',', '.'));
        if (!Number.isFinite(min) || !Number.isFinite(max) || min >= max) {
          throw new Error('Задайте корректный интервал: начало меньше конца.');
        }
        const expr = expression.trim();
        if (!expr) throw new Error('Введите формулу функции.');
        setPlotData(plotFunctionExpression(expr, min, max));
        setResult(undefined);
      } catch (reason) {
        setPlotError(reason instanceof Error ? reason.message : 'Не удалось построить график.');
        setPlotData(null);
      }
      return;
    }

    pending.current = true;
    setError(''); setBusy(true);
    try {
      receipt.current ??= crypto.randomUUID();
      const inputs = id === 'gauss' ? { system: data.system } : data;
      const saved = await historyRepository.calculate<Result>(id, inputs, receipt.current);
      setResult(saved.result);
      receipt.current = undefined;
    } catch (reason) {
      setError(reason instanceof TypeError ? 'Нет связи с сервером. Проверьте подключение и повторите расчёт.' :
        reason instanceof Error ? reason.message : 'Не удалось выполнить расчёт.');
    } finally { pending.current = false; setBusy(false); }
  }
  const field = (name: string, label: string) => <NumericField name={name} value={data[name]} label={label} onChange={v => update({ [name]: v })}/>;
  const status = busy ? restore && !result ? 'Загрузка решения…' : 'Вычисление…' : error ? 'Ошибка расчёта' :
    result ? 'В истории' : demo ? 'Учебный пример' : 'Новые данные';
  const submitLabel = id === 'compare' ? 'Сравнить методы' : isScan ? 'Проверить отрезок' :
    isExtrapolation && inputMode === 'function' ? 'Построить график' : 'Вычислить';

  return <div className="nm">
    <header className="page-heading"><div>
      <h1>{isSystem ? 'Системы линейных уравнений' : familyTitles[section]}</h1>
      <p className="page-description">{descriptions[section]}</p>
    </div></header>
    {!isScan && <nav className="nm-tabs" aria-label="Метод расчёта">{groups[section].map(mode =>
      <Link key={mode} to={'/' + mode} state={{ draft: data }} aria-current={mode === id ? 'page' : undefined}
        onClick={event => { if (mode === id) event.preventDefault(); }}>{tabs[mode]}</Link>)}</nav>}
    <div className="nm-grid">
      <form className="panel nm-form" onSubmit={submit} aria-label="Исходные данные">
        <fieldset disabled={busy}>
          <div className="nm-form-head"><h2><SlidersHorizontal size={17}/> Параметры</h2>
            <button type="button" aria-label="Вернуть исходный пример" title="Вернуть исходный пример" onClick={() => update(options[0].fields)}><RotateCcw size={16}/></button>
          </div>
          <label className="nm-input">Пример
            <select value={preset} onChange={e => update(options[Number(e.target.value)].fields)}>
              <option value="-1" disabled>Свои данные</option>
              {options.map((p, i) => <option key={i} value={i}>{p.title}</option>)}
            </select>
          </label>
          {isScan ? <>
            <label className="nm-input">Функция f(x)
              <input spellCheck={false} autoComplete="off" name="expression" value={data.expression} onChange={e => update({ expression: e.target.value })}/>
            </label>
            <div className="fields-grid">{field('a', 'От a')}{field('b', 'До b')}{field('h', 'Шаг h')}{field('epsilon', 'Точность ε')}</div>
          </> : isSystem ? <>
            <label className="nm-input">Система 3 × 3
              <textarea name="system" rows={3} spellCheck={false} value={data.system} onChange={e => update({ system: e.target.value })}/>
              <small>Одно уравнение в строке. Можно вводить дроби, например 1/2x и 0,5y.</small>
            </label>
            {id !== 'gauss' && <div className="fields-grid">{field('epsilon', 'Точность ε')}{field('maxIterations', 'Лимит шагов')}</div>}
          </> : isExtrapolation ? <>
            <FunctionInput
              mode={inputMode}
              onModeChange={setInputMode}
              expression={expression}
              onExpressionChange={setExpression}
              min={funcMin}
              max={funcMax}
              onMinChange={setFuncMin}
              onMaxChange={setFuncMax}
              points={data.points}
              onPointsChange={v => update({ points: v })}
            />
            {inputMode === 'points' && field('target', section === 'interpolation' ? 'x* внутри отрезка' : 'x* за пределами отрезка')}
          </> : <>
            <label className="nm-input">Точки (x, y)
              <textarea name="points" rows={5} spellCheck={false} value={data.points} onChange={e => update({ points: e.target.value })}/>
              <small>От 2 до 30 строк. Разделите координаты пробелом или точкой с запятой.</small>
            </label>
            {field('target', section === 'interpolation' ? 'x* внутри отрезка' : 'x* за пределами отрезка')}
          </>}
          <button type="submit" className="button button-primary">{busy ? 'Загрузка…' : submitLabel}<ArrowRight size={17}/></button>
        </fieldset>
        {error && <p className="inline-error" role="alert">{error}</p>}
        {plotError && <p className="inline-error" role="alert">{plotError}</p>}
        <div className="nm-tip"><p>{tips[id]}</p><Link to={'/reference?tool=' + id}><BookOpen size={15}/> Формулы и пример</Link></div>
      </form>
      <section className="panel nm-output" aria-busy={busy} aria-label="Результат">
        {busy && shown && <i className="nm-progress skeleton-line"/>}
        <header><h2>{id === 'compare' ? 'Решение по Гауссу' : isScan ? 'График функции' : methods[id]}</h2>
          <span role="status">{!!result && !busy && !error ? <Link className="nm-history" to="/history"><Check size={15}/>{status}</Link> : status}</span>
        </header>
        {isExtrapolation && inputMode === 'function' ? (
          plotData ? (
            <>
              <div className="nm-answer">f(x) = {plotData.expression}</div>
              <FunctionPlot
                segments={plotData.segments}
                expression={plotData.expression}
                min={plotData.min}
                max={plotData.max}
              />
            </>
          ) : <div className="nm-placeholder">Введите функцию и интервал, затем нажмите «Построить график».</div>
        ) : (
          busy && !shown ? <div className="nm-wait"><i className="skeleton-line"/><i className="skeleton-block"/><i className="skeleton-line"/></div> :
          !shown ? <div className="nm-placeholder">{error ? 'Исправьте данные в форме и повторите расчёт.' : 'Нажмите «' + submitLabel + '», чтобы получить результат и сохранить его в истории.'}</div> :
          shown.kind === 'system' ? <SystemOverview r={shown}/> : <>
            <div className="nm-answer">{shown.summary}</div>
            {shown.kind === 'curve' ? <CurvePlot result={shown}/> : <IntervalPlot r={shown} expression={data.expression}/>}
          </>)}
      </section>
    </div>
    {!isExtrapolation || inputMode === 'points' ? (
      <>
        {shown?.kind === 'system' && <SystemDetails r={shown} fields={data}/>}
        {shown?.kind === 'curve' && <CurveDetails result={shown}/>}
        {shown?.kind === 'scan' && <IntervalDetails r={shown} fields={data}/>}
      </>
    ) : null}
  </div>;
}
