import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, NavLink, useLocation, useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowRight, BookOpen, Box, ChartNoAxesCombined, Check, ChevronLeft, ChevronRight, Maximize2, Minimize2, Pause, Play, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { useExpandedGraph } from '../../shared/hooks/useExpandedGraph';
import { NumericField } from '../../shared/ui/NumericField';
import type { HistoryEntry } from '../../shared/history/database';
import { historyRepository } from '../../shared/history/repository';
import { equationTitles, solveEquation } from './solve';
import type { EquationMode, EquationResult } from './solve';
import IterationReport, { displayNumber } from './IterationReport';
import BracketPicker from './BracketPicker';
import EquationScene2D from './EquationScene2D';
import '../numerical/numerical.css';
import './equations.css';

const EquationScene3D = lazy(() => import('./EquationScene3D'));
type Inputs = Record<string, string>;
type View = '2D' | '3D';
interface Navigation { restore?: HistoryEntry; draft?: Inputs; view?: View; example?: number | null }
const examples = [
  { title: 'Кубическое уравнение', expression: 'x^3 - 2*x - 5', a: '1', b: '3', x0: '2' },
  { title: 'Квадратный корень из двух', expression: 'x^2 - 2', a: '1', b: '2', x0: '1.5' },
  { title: 'Косинус и прямая', expression: 'cos(x) - x', a: '0', b: '1', x0: '0.5' },
];
function exampleInputs(index: number): Inputs {
  const { expression, a, b, x0 } = examples[index];
  return { expression, a, b, x0, derivative: '', epsilon: '0.0001', maxIterations: '100' };
}

const modes: EquationMode[] = ['bisection', 'chord', 'newton'];
const shortTitle = { bisection: 'Деление пополам', chord: 'Хорды', newton: 'Ньютон' };
const methods = {
  bisection: {
    description: 'Делите отрезок пополам и следите, какая половина сохраняет смену знака.',
    formula: 'c = (a + b) / 2',
    reading: 'A и B задают границы отрезка. Точка c лежит посередине. Знак f(c) показывает, какую половину взять для следующего шага.',
    check: 'На концах отрезка функция должна иметь разные знаки или равняться нулю.',
  },
  chord: {
    description: 'Соедините две точки кривой. Пересечение хорды с осью x даст следующее приближение.',
    formula: 'x = a − f(a) · (b − a) / (f(b) − f(a))',
    reading: 'Хорда проходит через A = (a, f(a)) и B = (b, f(b)). Её пересечение с осью x даёт приближение. Точка на кривой над ним показывает f(x) на этом шаге.',
    check: 'Выберите отрезок, на концах которого f(x) имеет разные знаки.',
  },
  newton: {
    description: 'Проведите касательную к кривой. Её пересечение с осью x задаёт следующую точку.',
    formula: 'xₙ₊₁ = xₙ − f(xₙ) / f′(xₙ)',
    reading: 'В точке (xₙ, f(xₙ)) проведена касательная. Там, где она пересекает ось x, находится следующее приближение xₙ₊₁.',
    check: 'Выберите начальную точку с ненулевой производной. Производную можно оставить пустой.',
  },
};

const metricNumber = new Intl.NumberFormat('ru-RU', { maximumSignificantDigits: 4, useGrouping: false });
const compactScientific = new Intl.NumberFormat('ru-RU', { maximumSignificantDigits: 4, notation: 'scientific' });
function compactMetric(n: number) {
  return n !== 0 && (Math.abs(n) < .001 || Math.abs(n) >= 1e7) ? compactScientific.format(n) : metricNumber.format(n);
}

function prettyExpression(text: string) {
  return text.replaceAll('**', '^').replace(/\^([23])(?![\d.])/g, (_, power: string) => power === '2' ? '²' : '³')
    .replaceAll('*', '·').replaceAll('-', '−');
}
function isEquationResult(value: unknown): value is EquationResult {
  if (!value || typeof value !== 'object') return false;
  const r = value as Partial<EquationResult>;
  return Number.isFinite(r.root) && Number.isFinite(r.residual) && Number.isInteger(r.iterations) && Array.isArray(r.steps);
}

export default function EquationPage({ mode }: { mode: EquationMode }) {
  const location = useLocation();
  const navigation = location.state as Navigation | null;
  const restore = navigation?.restore;
  return <Workspace key={mode + ':' + (restore?.id ?? 'draft')} mode={mode} navigation={navigation}
    restore={restore?.calculatorId === mode ? restore : undefined} />;
}

function Workspace({ mode, navigation, restore }: { mode: EquationMode; navigation: Navigation | null; restore?: HistoryEntry }) {
  const [inputs, setInputs] = useState<Inputs>(() => ({ ...exampleInputs(0), ...navigation?.draft, ...restore?.inputs }));
  const [example, setExample] = useState<number | null>(() => restore ? null : navigation?.draft ? navigation.example ?? null : 0);
  const demo = useMemo(() => example === null ? undefined : solveEquation(mode, exampleInputs(example)), [mode, example]);
  const initial = isEquationResult(restore?.savedResult) ? restore.savedResult : undefined;
  const [savedResult, setSavedResult] = useState<EquationResult | undefined>(initial);
  const [entry, setEntry] = useState<HistoryEntry | undefined>(restore);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [restoring, setRestoring] = useState(Boolean(restore && !initial));
  const { expanded, toggle, panelRef } = useExpandedGraph();
  const normalHeight = useRef(0);
  const [search, setSearch] = useSearchParams();
  const view: View = (search.get('view') ?? navigation?.view)?.toUpperCase() === '3D' ? '3D' : '2D';
  function setView(next: View) {
    if (next === view) return;
    const updated = new URLSearchParams(search);
    updated.set('view', next.toLowerCase());
    setSearch(updated, { replace: true, state: navigation, preventScrollReset: true });
  }
  const [stepIndex, setStepIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [delay, setDelay] = useState(1100);
  const revision = useRef(0);
  const sending = useRef(false);
  const requestId = useRef<string | undefined>(undefined);
  const newton = mode === 'newton';
  const method = methods[mode];
  const result = savedResult ?? demo;
  const count = result?.steps.length ?? 0;
  const last = Math.max(0, count - 1);
  const step = Math.min(stepIndex, last);

  useEffect(() => {
    const version = revision.current;
    let active = true;
    if (restore && !initial) {
      historyRepository.get(restore.id).then(record => {
        if (active && revision.current === version && isEquationResult(record.savedResult)) setSavedResult(record.savedResult);
      }).catch(() => {
        if (active && revision.current === version) setError('Не удалось загрузить шаги решения. Сохранённый итог приведён ниже.');
      }).finally(() => { if (active && revision.current === version) setRestoring(false); });
    }
    return () => { active = false; revision.current++; };
  }, [restore, initial]);

  useEffect(() => {
    if (!playing) return;
    if (step >= last) { setPlaying(false); return; }
    const timer = window.setTimeout(() => setStepIndex(step + 1), delay);
    return () => window.clearTimeout(timer);
  }, [playing, step, last, delay]);

  function selectStep(index: number) {
    setPlaying(false);
    setStepIndex(Math.max(0, Math.min(index, last)));
  }

  function update(change: Inputs, preset: number | null = null) {
    revision.current++;
    sending.current = false;
    requestId.current = undefined;
    setInputs(current => ({ ...current, ...change }));
    setExample(preset);
    setRestoring(false);
    setPlaying(false);
    setStepIndex(0);
    setPending(false);
    setSavedResult(undefined);
    setEntry(undefined);
    setError('');
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending.current) return;
    const version = ++revision.current;
    sending.current = true;
    setPending(true);
    setPlaying(false);
    setError('');
    try {
      requestId.current ??= crypto.randomUUID();
      const fields: Inputs = { expression: inputs.expression, epsilon: inputs.epsilon, maxIterations: inputs.maxIterations };
      if (newton) Object.assign(fields, { x0: inputs.x0, derivative: inputs.derivative, a: inputs.a, b: inputs.b });
      else Object.assign(fields, { a: inputs.a, b: inputs.b });
      const response = await historyRepository.calculate<EquationResult>(mode, fields, requestId.current);
      if (revision.current !== version) return;
      setSavedResult(response.result);
      setEntry(response.entry);
      setStepIndex(0);
    } catch (reason) {
      if (revision.current === version) setError(reason instanceof Error ? reason.message : 'Не удалось выполнить расчёт.');
    } finally {
      if (revision.current === version) { sending.current = false; setPending(false); }
    }
  }

  const field = (name: string, label: string) =>
    <NumericField name={name} label={label} value={inputs[name]} onChange={value => update({ [name]: value })} />;
  const scene = { mode, inputs, result, stepIndex: step };
  const busy = pending || restoring;
  const metric = (value: string | undefined) => busy ? <i className="skeleton-line" aria-label="Загрузка" /> : value ?? '—';
  const stateLabel = pending ? 'Вычисление…' : restoring ? 'Загрузка записи…' : entry ? 'Сохранено в истории' :
    result ? 'Учебный пример' : error ? 'Проверьте параметры' : 'Исходные данные изменены';
  const sceneName = view === '2D' ? 'График функции' : 'Итерации в 3D';
  return <div className="equation-studio">
    <header className="studio-intro">
      <div><h1>{equationTitles[mode]}</h1><p>{method.description}</p></div>
      <button className="studio-jump" type="button" onClick={() => document.getElementById('studio-expression')?.focus()}>
        К параметрам <ArrowDown size={15} aria-hidden="true" />
      </button>
    </header>
    <nav className="studio-methods" aria-label="Метод решения уравнения">
      {modes.map(id => <NavLink key={id} to={{ pathname: '/' + id, search: view === '3D' ? '?view=3d' : '' }} state={{ draft: inputs, view, example }}
        onClick={event => { if (id === mode) event.preventDefault(); }}>{shortTitle[id]}</NavLink>)}
    </nav>
    <div className="studio-workspace">
      <div className="studio-board-slot" style={expanded ? { minHeight: normalHeight.current } : undefined}>
      <section ref={panelRef} className={'studio-board' + (expanded ? ' graph-expanded' : '')}
        role={expanded ? 'dialog' : 'region'} aria-modal={expanded || undefined} aria-label="График и ход решения">
        <div className="studio-board-head">
          <div className="studio-plot-heading"><h2>{sceneName}</h2><p title={inputs.expression}>f(x) = {prettyExpression(inputs.expression) || '…'}</p></div>
          <div className="studio-tools"><div className="studio-view-switch" role="group" aria-label="Вид графика">
            {(['2D', '3D'] as const).map(item => { const Icon = item === '2D' ? ChartNoAxesCombined : Box;
              return <button key={item} type="button" aria-pressed={view === item} onClick={() => setView(item)}>
                <Icon size={16} aria-hidden="true"/>{item}</button>; })}
          </div>
          <button type="button" className="button icon-button studio-expand" aria-label={expanded ? 'Свернуть график' : 'Развернуть график'}
            title={expanded ? 'Свернуть график (Esc)' : 'Развернуть график'} aria-pressed={expanded}
            onClick={() => { if (!expanded) normalHeight.current = panelRef.current?.offsetHeight ?? 0; toggle(); }}>
            {expanded ? <Minimize2 size={17}/> : <Maximize2 size={17}/>}
          </button></div>
        </div>
        <div className="studio-viewport">{view === '2D' ? <EquationScene2D {...scene} /> :
          <Suspense fallback={<div className="studio-loading" role="status"><span className="sr-only">Загрузка 3D-графика</span><i className="skeleton-block" aria-hidden="true"/></div>}><EquationScene3D {...scene} /></Suspense>}</div>
        <div className="studio-playback" role="group" aria-label="Воспроизведение итераций">
          <button type="button" className="studio-play" disabled={count < 2 || busy}
            aria-label={playing ? 'Пауза' : step === last ? 'Воспроизвести сначала' : 'Воспроизвести шаги'}
            onClick={() => { if (!playing && step === last) setStepIndex(0); setPlaying(!playing); }}>
            {playing ? <Pause size={17} /> : step === last ? <RotateCcw size={17} /> : <Play size={17} />}
          </button>
          <button className="studio-nudge" type="button" aria-label="Предыдущий шаг" disabled={!step || busy} onClick={() => selectStep(step - 1)}><ChevronLeft size={17}/></button>
          <label className="studio-step-label" htmlFor="studio-step">Шаг <b>{count ? step + 1 : '—'}</b> из {count || '—'}</label>
          <input id="studio-step" type="range" min={1} max={Math.max(1, count)} value={step + 1} disabled={count < 2 || busy}
            aria-valuetext={'Шаг ' + (step + 1) + ' из ' + count} onChange={e => selectStep(Number(e.target.value) - 1)} />
          <button className="studio-nudge" type="button" aria-label="Следующий шаг" disabled={step === last || busy} onClick={() => selectStep(step + 1)}><ChevronRight size={17}/></button>
          <select aria-label="Скорость воспроизведения" disabled={count < 2 || busy} value={delay} onChange={e => setDelay(Number(e.target.value))}>
            <option value={2200}>0,5×</option><option value={1100}>1×</option><option value={550}>2×</option>
          </select>
        </div>
        <div className="studio-outcome" aria-busy={busy}>
          <div className="studio-outcome-status" role="status">
            <span>{entry && !busy && <Check size={14} aria-hidden="true"/>}{stateLabel}</span>
            {entry && <Link to="/history">Открыть историю <ArrowRight size={13}/></Link>}
          </div>
          <dl>
            <div><dt>Корень x</dt><dd className="equation-answer">{metric(result ? '≈ ' + displayNumber(result.root) : entry?.summary)}</dd></div>
            <div><dt>Невязка |f(x)|</dt><dd title={result ? displayNumber(result.residual) : undefined}>{metric(result ? compactMetric(result.residual) : undefined)}</dd></div>
            <div><dt>Итераций</dt><dd>{metric(result ? String(result.iterations) : undefined)}</dd></div>
          </dl>
        </div>
        <details className="studio-reading"><summary>Как читать график {view}</summary>
          <p>{view === '3D' ? 'Горизонтальная ось x показывает аргумент, высота — значение f(x), глубина k — номер итерации. Каждое сечение соответствует одному шагу. ' :
            'По горизонтали отложен x, по вертикали — f(x). В точке корня график касается или пересекает ось x. '}{method.reading}</p>
          <p>Невязка |f(x)| показывает, насколько значение функции в найденной точке близко к нулю.</p>
        </details>
      </section></div>
      <form className="studio-form" onSubmit={submit}>
        <div className="studio-form-head"><h2><SlidersHorizontal size={18} aria-hidden="true" />Параметры</h2>
          <Link className="studio-reference" to={'/reference?tool=' + mode} aria-label={'Справка по методу: ' + equationTitles[mode]} title="Формулы и разобранный пример"><BookOpen size={17}/></Link>
        </div>
        <div className="numeric-field"><label htmlFor="studio-example">Учебный пример</label>
          <select id="studio-example" value={example ?? ''} onChange={e => { if (e.target.value !== '') {
            const index = Number(e.target.value); update(exampleInputs(index), index); } }}>
            <option value="" disabled>Своя функция</option>{examples.map((item, index) => <option key={item.expression} value={index}>{item.title}</option>)}
          </select>
        </div>
        <div className="numeric-field"><label htmlFor="studio-expression">Функция f(x)</label>
          <div className="input-wrap"><input id="studio-expression" className="numerical-expression" name="expression"
            value={inputs.expression} onChange={e => update({ expression: e.target.value })} required spellCheck={false} autoComplete="off" maxLength={512} /></div>
        </div>
        {newton ? <>{field('x0', 'Начальная точка x₀')}
          <div className="numeric-field"><label htmlFor="studio-derivative">Производная f′(x)</label>
            <div className="input-wrap"><input id="studio-derivative" name="derivative" className="numerical-expression"
              placeholder="Автоматически" value={inputs.derivative}
              onChange={e => update({ derivative: e.target.value })} spellCheck={false} autoComplete="off" maxLength={512} /></div>
          </div></> : <div className="fields-grid">{field('a', 'Отрезок от a')}{field('b', 'До b')}</div>}
        <div className="fields-grid">{field('epsilon', 'Точность ε')}{field('maxIterations', 'Макс. итераций')}</div>
        <button type="submit" className="button button-primary studio-submit" disabled={pending}>{pending ? 'Вычисление…' : 'Вычислить и сохранить'}<ArrowRight size={17}/></button>
        <p className={'studio-feedback' + (error ? ' has-error' : '')} role={error ? 'alert' : undefined}>
          {error || method.check}
        </p>
        <BracketPicker inputs={inputs} showBounds={newton} onBounds={update} onChoose={(a, b) => update(
          newton ? { x0: String(a / 2 + b / 2), a: String(a), b: String(b) } : { a: String(a), b: String(b) }
        )} />
        <details className="studio-notation"><summary>Как вводить формулы</summary><p>Пишите <code>x^2</code> для степени и <code>2*x</code> для умножения. Например, <code>sin(x) - x/2</code>. Углы задаются в радианах.</p></details>
      </form>
    </div>
    {result ? <IterationReport mode={mode} inputs={inputs} result={result} stepIndex={step} onStepChange={selectStep}/> :
      <section className="iteration-report studio-report-placeholder" aria-busy={busy}>
        <article className="iteration-insight"><h2>Разбор шага</h2><p className="studio-preview-formula">{method.formula}</p>
          {busy ? <><span className="sr-only">Загрузка шагов решения</span><i className="skeleton-line"/></> :
            <p className="muted">Выполните расчёт, чтобы увидеть подстановку чисел и объяснение выбранного шага.</p>}</article>
        <div className="iteration-log"><header><h2>Таблица итераций</h2></header>
          <div className="studio-table-placeholder">{busy ? <><i className="skeleton-line"/><i className="skeleton-line"/><i className="skeleton-line"/></> :
            <p className="muted">Здесь появятся последовательные приближения корня.</p>}</div></div>
      </section>}
  </div>;
}
