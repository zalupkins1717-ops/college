import { useEffect, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight, Check, ChevronRight, Search, X } from 'lucide-react';
import { guideGroups, guides, isToolId, toolIds } from './guides';
import type { ToolId } from './guides';
import './reference.css';

function normalize(value: string) {
  return value.normalize('NFKC').toLowerCase().replaceAll('ё', 'е')
    .replace(/[−–]/g, '-').replace(/[·×]/g, '*').replaceAll('÷', '/').replace(/[′’]/g, "'");
}

const index = toolIds.map(id => {
  const guide = guides[id];
  const text = normalize([guide.title, guide.group, guide.aliases, guide.summary, ...guide.symbols.flat(),
    ...guide.formulas.flat(), ...guide.limits].join(' '));
  return { id, text, compact: text.replace(/\s+/g, '') };
});

function findTopics(query: string) {
  const term = normalize(query.trim());
  if (!term) return toolIds;
  const words = term.split(/\s+/);
  const formula = term.replace(/\s+/g, '');
  return index.filter(item => item.compact.includes(formula) || words.every(word => item.text.includes(word))).map(item => item.id);
}

function ExpressionHelp() {
  return <details className="formula-guide-help">
    <summary>Как вводить выражения</summary>
    <p>Используйте <code>x</code>, а для частной производной также <code>y</code> и <code>z</code>. Например, можно ввести <code>2*x</code>, <code>x^2</code>, <code>cos(x)-x</code> или <code>sqrt(x+1)</code>. Показатель степени можно записать через <code>^</code> или <code>**</code>. Для отрицательного основания нужны скобки. Выражение <code>(-2)^2</code> равно 4, а <code>-2^2</code> равно −4.</p>
    <p>Константы <code>pi</code> (π) и <code>e</code> доступны во всех выражениях. Десятичные числа можно вводить с точкой или запятой. Экспоненциальная запись <code>1e-6</code> означает 0,000001.</p>
    <p>Поддерживаются <code>sin</code>, <code>cos</code>, <code>tan</code>, <code>asin</code>, <code>acos</code>, <code>atan</code>, <code>sqrt</code>, <code>cbrt</code>, <code>abs</code>, <code>exp</code>, <code>ln</code>, <code>log</code> и <code>log10</code>. Аргументы заключайте в скобки. Углы измеряются в радианах. <code>ln(x)</code> — натуральный логарифм, <code>log(x)</code> и <code>log10(x)</code> — десятичные.</p>
    <p>Длина выражения ограничена 512 символами. У логарифма аргумент должен быть положительным, у квадратного корня — неотрицательным.</p>
  </details>;
}

function ConvergenceHelp({ mode }: { mode: ToolId }) {
  return <details className="formula-guide-help">
    <summary>Точность, остановка и подбор отрезка</summary>
    <p>Поле ε задаёт положительную точность по x. Поле предела итераций принимает целое число от 1 до 5000. Точное равенство f(x) = 0 завершает поиск сразу. При исчерпании лимита приложение сообщит, что заданная точность не достигнута.</p>
    <p>В остальных случаях сначала проверяется {mode === 'bisection' ? 'полудлина текущего отрезка' : 'модуль изменения текущего приближения'} ≤ ε. Затем оценивается невязка ρ = |f(x)| относительно стартовой величины B = {mode === 'newton' ? '|f(x₀)|' : 'min(|f(a₀)|, |f(b₀)|)'}. Обычная проверка имеет вид ρ / B ≤ min(1, ε).</p>
    <p>Если численное округление мешает достичь этого отношения, проверяются x − ε и x + ε. На границах должен быть ноль или смена знака, невязка в x должна уменьшиться относительно B и быть меньше наибольшего модуля функции на этих границах. Поэтому значения ε и ρ в готовом ответе могут различаться на несколько порядков.</p>
    <p>При подборе отрезка приложение проходит сетку с шагом h &gt; 0 и выделяет соседние значения с разными знаками либо точный ноль в узле. Разрешено до 4000 интервалов. Крупный шаг может пропустить два корня внутри одной ячейки или касание оси без смены знака.</p>
  </details>;
}

function GuideDetail({ id }: { id: ToolId }) {
  const guide = guides[id];
  return <article className="formula-guide-article" aria-label={guide.title}>
    <section className="formula-guide-section">
      <h2>Формулы и смысл</h2>
      <dl className="formula-definitions">{guide.formulas.map(([name, expression, explanation]) =>
        <div key={name}><dt>{name}</dt><dd><div className="guide-expression">{expression}</div><p>{explanation}</p></dd></div>)}</dl>
    </section>
    <section className="formula-guide-section">
      <h2>Обозначения и единицы</h2>
      <dl className="guide-symbols">{guide.symbols.map(([symbol, meaning]) =>
        <div key={symbol}><dt>{symbol}</dt><dd>{meaning}</dd></div>)}</dl>
    </section>
    <section className="formula-guide-section">
      <h2>Как выполнить расчёт</h2>
      <p>{guide.procedure}</p>
      <div className="guide-example">
        <h3>Числовой пример</h3><p className="guide-given">{guide.given}</p>
        <ol>{guide.example.map(([action, substitution]) => <li key={action}><p>{action}</p><div className="guide-substitution">{substitution}</div></li>)}</ol>
        <div className="guide-check"><Check size={18} aria-hidden="true"/><div><h4>Проверка</h4><p>{guide.check}</p></div></div>
      </div>
    </section>
    <section className="formula-guide-section">
      <h2>Как читать результат</h2><p>{guide.interpretation}</p>
      <h3>Условия применения</h3>
      <ul className="guide-limits">{guide.limits.map(item => <li key={item}>{item}</li>)}</ul>
      {guide.group === 'Решение уравнений' && <ConvergenceHelp mode={id} />}
      {(guide.group === 'Функции и производные' || guide.group === 'Решение уравнений') && <ExpressionHelp />}
    </section>
  </article>;
}

export default function ReferencePage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const query = params.get('q') ?? '';
  const heading = useRef<HTMLHeadingElement>(null);
  const key = params.get('tool');
  const id = isToolId(key) ? key : null;
  const previous = useRef(id);
  useEffect(() => {
    if (previous.current === id) return;
    previous.current = id;
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'start' });
  }, [id]);
  const searching = Boolean(query.trim());
  const current = searching ? null : id;
  const guide = current ? guides[current] : null;
  const matches = findTopics(query);
  function setQuery(value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set('q', value);
    else next.delete('q');
    setParams(next, { replace: true, preventScrollReset: true });
  }
  return <div className="formula-guide">
    {current && <Link to="/reference" className="guide-back"><ArrowLeft size={15} aria-hidden="true"/> Все темы</Link>}
    <header className="page-heading formula-guide-heading">
      <div><h1 ref={heading} tabIndex={-1}>{guide?.title ?? 'Справочник формул'}</h1>
        <p className="page-description">{guide?.summary ?? 'Выберите инструмент или найдите формулу. В каждой теме есть обозначения, расчёт на числах и проверка ответа.'}</p>
      </div>
      {current && <Link className="button button-primary" to={'/' + current}>Открыть калькулятор <ArrowUpRight size={17} aria-hidden="true"/></Link>}
    </header>
    <div className="guide-controls">
      <label className="guide-search"><Search size={17} aria-hidden="true"/>
        <input type="search" aria-label="Поиск по названию или формуле" autoComplete="off" placeholder="Поиск по названию или формуле" maxLength={150} value={query} onChange={event => setQuery(event.target.value)} />
        {query && <button type="button" aria-label="Очистить поиск" onClick={() => setQuery('')}><X size={15} aria-hidden="true"/></button>}
      </label>
      {current && <label className="guide-switch"><span>Перейти к теме</span>
        <select value={current} onChange={event => navigate('/reference?tool=' + event.target.value)}>{guideGroups.map(group =>
          <optgroup key={group} label={group}>{toolIds.filter(tool => guides[tool].group === group).map(tool =>
            <option key={tool} value={tool}>{guides[tool].title}</option>)}</optgroup>)}</select>
      </label>}
    </div>
    {current ? <GuideDetail key={current} id={current}/> : <>
      {searching && <p className="guide-found" role="status">{matches.length ? 'Найдено тем — ' + matches.length : 'Совпадений нет. Попробуйте другое название, обозначение или часть формулы.'}</p>}
      <nav className="guide-index" aria-label="Темы справочника">{guideGroups.map(group => {
        const ids = matches.filter(tool => guides[tool].group === group);
        return ids.length > 0 && <section key={group}><h2>{group}</h2><div className="guide-topic-grid">{ids.map(tool =>
          <Link key={tool} to={'/reference?tool=' + tool} className="guide-topic">
            <span className="guide-topic-title">{guides[tool].title}<ChevronRight size={16} aria-hidden="true"/></span>
            <span className="guide-topic-expression">{guides[tool].formulas[tool === 'newton' ? 1 : 0][1]}</span>
          </Link>)}</div></section>;
      })}</nav>
    </>}
  </div>;
}
