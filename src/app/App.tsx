import { lazy, Suspense, useLayoutEffect, useRef, useState } from 'react';
import { HashRouter, Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate, useNavigationType, useParams } from 'react-router-dom';
import { BookOpen, ChevronRight, History, Menu, X, Spline, Axis3D, ChartNoAxesCombined, BetweenHorizontalStart, GitCommitHorizontal, Tangent, Grid3X3, ChartSpline, TrendingUp, ScanLine } from 'lucide-react';
import { calculators, getCalculator, isCalculatorId } from '../modules/calculators/model/catalog';
import CalculatorPage from '../modules/calculators/CalculatorPage';
import LoadingPanel from '../shared/ui/LoadingPanel';
import HistoryPage from '../modules/history/HistoryPage';
import { useHistory } from '../shared/hooks/useHistory';
import type { HistoryEntry } from '../shared/hooks/useHistory';
import NumericalPage from '../modules/numerical/NumericalPage';
import { isNumericalMode, numericalTitles } from '../modules/numerical/service';
import { equationTitles, isEquationMode } from '../modules/equations/solve';
import { Logo } from '../shared/ui/Logo';

import { family, familyTitles, isMethod, methods, type Family } from '../modules/methods/catalog';

const MethodsPage = lazy(() => import('../modules/methods/MethodsPage'));
const extraLinks = [
  { id: 'continuity', icon: ScanLine }, { id: 'compare', icon: Grid3X3 },
  { id: 'lagrange', icon: ChartSpline }, { id: 'linear', icon: TrendingUp },
] as const;
const ReferencePage = lazy(() => import('../modules/reference/ReferencePage'));
const EquationPage = lazy(() => import('../modules/equations/EquationPage'));
const equationLinks = [
  { id: 'bisection', icon: BetweenHorizontalStart },
  { id: 'chord', icon: GitCommitHorizontal },
  { id: 'newton', icon: Tangent },
] as const;

export default function App() { return <HashRouter><AppShell /></HashRouter>; }

function AppShell() {
  const history = useHistory();
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigationType = useNavigationType();
  const topic = location.pathname === '/reference' ? new URLSearchParams(location.search).get('tool') ?? '' : '';
  const screen = location.pathname + ':' + topic;
  const previousScreen = useRef(screen);
  useLayoutEffect(() => {
    if (previousScreen.current === screen) return;
    previousScreen.current = screen;
    // In-page changes such as graph mode, search and step selection keep their position.
    if (navigationType !== 'POP') {
      window.scrollTo(0, 0);
      document.getElementById('main-content')?.focus({ preventScroll: true });
    }
  }, [screen, navigationType]);
  const navigate = useNavigate();
  const currentId = location.pathname.split('/')[1];
  const equation = isEquationMode(currentId);
  const section: Family | null = isMethod(currentId) ? family(currentId) : null;
  const title = section ? familyTitles[section] : equation ? equationTitles[currentId] : isCalculatorId(currentId) ? getCalculator(currentId).shortTitle : isNumericalMode(currentId) ? numericalTitles[currentId] : currentId === 'history' ? 'История расчётов' : 'Формулы и обозначения';
  const isLibrary = currentId === 'history' || currentId === 'reference';
  const restore = (entry: HistoryEntry) => {
    if (isMethod(entry.calculatorId) || isCalculatorId(entry.calculatorId) || isNumericalMode(entry.calculatorId) || isEquationMode(entry.calculatorId)) navigate(`/${entry.calculatorId}`, { state: { restore: entry } });
  };
  return <div className="app-shell">
    <a href="#main-content" className="skip-link" onClick={(event) => { event.preventDefault(); document.getElementById('main-content')?.focus(); }}>Перейти к содержимому</a>
    {mobileOpen && <button className="sidebar-backdrop" aria-label="Закрыть меню" onClick={() => setMobileOpen(false)} />}
    <aside className={`sidebar ${mobileOpen ? 'sidebar-open' : ''}`} aria-label="Основное меню">
      <div className="sidebar-brand"><Link to="/" onClick={() => setMobileOpen(false)} aria-label="Мера — главная"><Logo /></Link><button className="mobile-close icon-button" onClick={() => setMobileOpen(false)} aria-label="Закрыть меню"><X size={21} /></button></div>
      <nav className="sidebar-navigation" onClick={() => setMobileOpen(false)}>
        <p className="nav-group-label">Решение уравнений</p>
        {equationLinks.map(({ id, icon: Icon }) => <NavLink key={id} to={`/${id}`} className={({ isActive }) => `nav-item ${isActive ? 'nav-active' : ''}`}><Icon size={18} strokeWidth={1.8} /><span>{equationTitles[id]}</span></NavLink>)}
        <p className="nav-group-label library-label">Калькуляторы</p>
        {calculators.map((calculator) => <NavLink key={calculator.id} to={`/${calculator.id}`} className={({ isActive }) => `nav-item ${isActive ? 'nav-active' : ''}`}><calculator.icon size={18} strokeWidth={1.8} /><span>{calculator.shortTitle}</span></NavLink>)}
        <p className="nav-group-label library-label">Численные методы</p>
        {([{ id: 'derivative', icon: Spline }, { id: 'partial', icon: Axis3D }, { id: 'plot', icon: ChartNoAxesCombined }] as const).map(({ id, icon: Icon }) => <NavLink key={id} to={`/${id}`} className={({ isActive }) => `nav-item ${isActive ? 'nav-active' : ''}`}><Icon size={18} strokeWidth={1.8} /><span>{numericalTitles[id]}</span></NavLink>)}
        {extraLinks.map(({ id, icon: Icon }) => <NavLink key={id} to={'/' + id} className={'nav-item' + (section === family(id) ? ' nav-active' : '')}><Icon size={18} strokeWidth={1.8} /><span>{id === 'continuity' ? 'Проверка отрезка' : familyTitles[family(id)]}</span></NavLink>)}
        <p className="nav-group-label library-label">Материалы</p>
        <NavLink to="/reference" className={({ isActive }) => `nav-item ${isActive ? 'nav-active' : ''}`}><BookOpen size={18} strokeWidth={1.8} /><span>Справочник формул</span></NavLink>
        <NavLink to="/history" className={({ isActive }) => `nav-item ${isActive ? 'nav-active' : ''}`}><History size={18} strokeWidth={1.8} /><span>История расчётов</span>{history.entries.length > 0 && <span className="nav-count">{history.entries.length}{history.hasMore ? '+' : ''}</span>}</NavLink>
      </nav>
    </aside>

    <div className="main-shell"><header className="topbar"><div className="breadcrumbs"><button className="mobile-menu icon-button" aria-label="Открыть меню" onClick={() => setMobileOpen(true)}><Menu size={21} /></button><span className="breadcrumb-root">{isLibrary ? 'Материалы' : equation ? 'Уравнения' : section || isNumericalMode(currentId) ? 'Численные методы' : 'Калькуляторы'}</span><ChevronRight size={13} /><span>{title}</span></div><div className="topbar-right"><Link to={isLibrary ? "/reference" : "/reference?tool=" + currentId} className="topbar-help"><BookOpen size={18} /><span>Справочник</span></Link></div></header>
      <main id="main-content" className={equation ? "main-content main-content-studio" : "main-content"} tabIndex={-1}><Routes>
        <Route path="/" element={<Navigate to="/bisection" replace />} />
        <Route path="/reference" element={<Suspense fallback={<LoadingPanel label="Загрузка справочника" variant="reference" />}><ReferencePage /></Suspense>} />
        <Route path="/history" element={<HistoryPage status={history.status} entries={history.entries} hasMore={history.hasMore} onLoadMore={history.loadMore} onRefresh={history.refresh} readError={history.readError} onRemove={history.remove} onClear={history.clear} onRestore={restore} error={history.error} />} />
        {(['derivative', 'partial', 'plot'] as const).map(mode => <Route key={mode} path={'/' + mode} element={<NumericalPage key={mode} mode={mode} />} />)}
        {equationLinks.map(({ id }) => <Route key={id} path={'/' + id} element={
          <Suspense fallback={<LoadingPanel label="Загрузка метода" />}><EquationPage mode={id} /></Suspense>
        } />)}
        {Object.keys(methods).filter(isMethod).map(id => <Route key={id} path={'/' + id} element={
          <Suspense fallback={<LoadingPanel label="Загрузка численного метода" />}><MethodsPage id={id}/></Suspense>
        }/>)}
        <Route path="/:calculatorId" element={<CalculatorRoute />} />
        <Route path="*" element={<Navigate to="/area" replace />} />
      </Routes></main>
    </div>
  </div>;
}

function CalculatorRoute() {
  const { calculatorId = 'area' } = useParams();
  if (!isCalculatorId(calculatorId)) return <Navigate to="/area" replace />;
  return <CalculatorPage key={calculatorId} id={calculatorId} />;
}
