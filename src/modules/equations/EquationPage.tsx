import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, Check } from 'lucide-react';
import { NumericField } from '../../shared/ui/NumericField';
import type { HistoryEntry } from '../../shared/history/database';
import { historyRepository } from '../../shared/history/repository';
import { equationTitles } from './solve';
import type { EquationMode, EquationResult } from './solve';
import IterationReport, { displayNumber } from './IterationReport';
import BracketPicker from './BracketPicker';
import '../numerical/numerical.css';
import './equations.css';

type Inputs = Record<string, string>;
const examples = [
  { expression: 'x^3 - 2*x - 5', a: '1', b: '3', x0: '2' },
  { expression: 'x^2 - 2', a: '1', b: '2', x0: '1.5' },
  { expression: 'cos(x) - x', a: '0', b: '1', x0: '0.5' },
];
const methods = {
  bisection: {
    description: 'Найдите корень последовательным делением отрезка пополам.',
    formula: 'c = (a + b) / 2',
    hint: 'Для непрерывной функции выберите отрезок, на концах которого f(x) принимает значения разных знаков. На каждом шаге границы сближаются вдвое.',
  },
  chord: {
    description: 'Найдите корень по точкам пересечения хорд с осью x.',
    formula: 'x = a − f(a) · (b − a) / (f(b) − f(a))',
    hint: 'Хорда проходит через концы графика на выбранном отрезке. После каждого приближения остаётся часть отрезка, на которой сохраняется смена знака.',
  },
  newton: {
    description: 'Приближайтесь к корню по касательным из начальной точки.',
    formula: 'xₙ₊₁ = xₙ − f(xₙ) / f′(xₙ)',
    hint: 'Касательная к графику в текущей точке пересекает ось x в следующем приближении. Удачный выбор начальной точки ускоряет сходимость.',
  },
};

function isEquationResult(value: unknown): value is EquationResult {
  if (!value || typeof value !== 'object') return false;
  const r = value as Partial<EquationResult>;
  return Number.isFinite(r.root) && Number.isFinite(r.residual) && Number.isInteger(r.iterations) && Array.isArray(r.steps);
}

export default function EquationPage({ mode }: { mode: EquationMode }) {
  const location = useLocation();
  const restored = (location.state as { restore?: HistoryEntry } | null)?.restore;
  return <Workspace key={location.key + mode} mode={mode} restore={restored?.calculatorId === mode ? restored : undefined} />;
}

function Workspace({ mode, restore }: { mode: EquationMode; restore?: HistoryEntry }) {
  const [inputs, setInputs] = useState<Inputs>(() => ({
    ...examples[0], derivative: '', epsilon: '0.0001', maxIterations: '100', ...restore?.inputs,
  }));
  const initial = isEquationResult(restore?.savedResult) ? restore.savedResult : undefined;
  const [result, setResult] = useState<EquationResult | undefined>(initial);
  const [entry, setEntry] = useState<HistoryEntry | undefined>(restore);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const revision = useRef(0);
  const sending = useRef(false);
  const requestId = useRef<string | undefined>(undefined);
  const newton = mode === 'newton';
  const method = methods[mode];

  useEffect(() => {
    const version = revision.current;
    let active = true;
    if (restore && !initial) {
      historyRepository.get(restore.id).then(record => {
        if (active && revision.current === version && isEquationResult(record.savedResult)) setResult(record.savedResult);
      }).catch(() => {
        if (active && revision.current === version) setError('Не удалось загрузить шаги решения. Сохранённый итог приведён ниже.');
      });
    }
    return () => { active = false; revision.current++; };
  }, [restore, initial]);

  function update(change: Inputs) {
    revision.current++;
    sending.current = false;
    requestId.current = undefined;
    setInputs(current => ({ ...current, ...change }));
    setPending(false);
    setResult(undefined);
    setEntry(undefined);
    setError('');
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending.current) return;
    const version = ++revision.current;
    sending.current = true;
    setPending(true);
    setError('');
    try {
      requestId.current ??= crypto.randomUUID();
      const fields: Inputs = { expression: inputs.expression, epsilon: inputs.epsilon, maxIterations: inputs.maxIterations };
      if (newton) Object.assign(fields, { x0: inputs.x0, derivative: inputs.derivative, a: inputs.a, b: inputs.b });
      else Object.assign(fields, { a: inputs.a, b: inputs.b });
      const response = await historyRepository.calculate<EquationResult>(mode, fields, requestId.current);
      if (revision.current !== version) return;
      setResult(response.result);
      setEntry(response.entry);
    } catch (reason) {
      if (revision.current === version) setError(reason instanceof Error ? reason.message : 'Не удалось выполнить расчёт.');
    } finally {
      if (revision.current === version) { sending.current = false; setPending(false); }
    }
  }

  const field = (name: string, label: string) =>
    <NumericField name={name} label={label} value={inputs[name]} onChange={value => update({ [name]: value })} />;
  return <>
    <header className="page-heading"><div><h1>{equationTitles[mode]}</h1><p className="page-description">{method.description}</p></div></header>
    <div className="numerical-layout">
      <form className="panel numerical-form" onSubmit={submit}>
        <h2>Исходные данные</h2>
        <div className="numerical-fieldset">
          <div className="numeric-field">
            <label htmlFor="equation-function">Функция f(x)</label>
            <div className="input-wrap"><input id="equation-function" className="numerical-expression" name="expression"
              value={inputs.expression} onChange={e => update({ expression: e.target.value })} required spellCheck={false} autoComplete="off" maxLength={512} /></div>
          </div>
          <div className="numerical-examples"><span>Примеры</span>{examples.map(example => <button key={example.expression} type="button"
            onClick={() => update({ ...example, derivative: '' })}>{example.expression}</button>)}</div>
          {newton ? <>
            {field('x0', 'Начальное приближение x₀')}
            <div className="numeric-field">
              <label htmlFor="equation-derivative">Производная f′(x)</label>
              <div className="input-wrap"><input id="equation-derivative" name="derivative" className="numerical-expression"
                placeholder="Автоматически" aria-describedby="equation-derivative-hint" value={inputs.derivative}
                onChange={e => update({ derivative: e.target.value })} spellCheck={false} autoComplete="off" maxLength={512} /></div>
              <span className="field-hint" id="equation-derivative-hint">Оставьте поле пустым для численного вычисления производной.</span>
            </div>
          </> : <div className="fields-grid numerical-coordinates">
            {field('a', 'Начало отрезка a')}{field('b', 'Конец отрезка b')}
          </div>}
          <div className="fields-grid numerical-coordinates">{field('epsilon', 'Точность ε')}{field('maxIterations', 'Предел итераций')}</div>
          <button type="submit" className="button button-primary numerical-submit" disabled={pending}>
            {pending ? 'Вычисление…' : 'Вычислить и сохранить'}<ArrowRight size={16} aria-hidden="true" />
          </button>
        </div>
        <BracketPicker inputs={inputs} showBounds={newton} onBounds={update} onChoose={(a, b) => update(
          newton ? { x0: String(a / 2 + b / 2), a: String(a), b: String(b) } : { a: String(a), b: String(b) }
        )} />
      </form>
      <section className="result-panel numerical-result" aria-live="polite">
        <div className="result-heading"><h2>Результат</h2></div>
        {error && <p className="inline-error" role="alert">{error}</p>}
        {result ? <>
          <p className="result-label">Приближённый корень</p><p className="numerical-answer equation-answer">x ≈ {displayNumber(result.root)}</p>
          <div className="metrics-grid"><div className="metric"><p>Невязка |f(x)|</p><div>{displayNumber(result.residual)}</div></div>
            <div className="metric"><p>Итераций</p><div>{result.iterations}</div></div></div>
        </> : entry ? <><p className="numerical-answer">{entry.summary}</p><p className="result-expression">{entry.details.join(' · ')}</p></> :
          <p className="numerical-empty">{pending ? 'Сервер вычисляет корень…' : 'После расчёта здесь появятся корень, невязка и число итераций.'}</p>}
        <div className="formula-block">{method.formula}</div>
        <p className="equation-method-hint">{method.hint}</p>
        {entry && <p className="numerical-saved"><Check size={16} />Сохранено в истории <Link to="/history">Открыть историю</Link></p>}
      </section>
    </div>
    {result && <IterationReport key={entry?.id} mode={mode} inputs={inputs} result={result} />}
  </>;
}
