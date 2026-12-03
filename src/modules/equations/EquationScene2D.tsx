import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { PlotControls } from '../../shared/ui/PlotControls';
import { usePlotGestures, type Position } from '../../shared/ui/plotGestures';
import { transformPlot, type Viewport } from '../../shared/ui/plotViewport';
import { GraphPoints } from './GraphPoints';
import { axisTicks, horizontalRange, inspectCurve, methodDrawing, verticalRange } from './planeGeometry';
import type { EquationMode, EquationResult } from './solve';
import './scene2d.css';

interface Props {
  mode: EquationMode;
  inputs: Record<string, string>;
  result?: EquationResult;
  stepIndex: number;
}

type Range = [number, number];
const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x));
const short = (n: number) => {
  const compact = Number(n.toPrecision(5)), magnitude = Math.abs(compact);
  const text = magnitude >= 1e7 || (magnitude > 0 && magnitude < 1e-4) ? compact.toExponential() : compact.toString();
  return text.replace('.', ',').replaceAll('-', '−').replace('e+', 'e');
};
const precise = (n: number) => Number(n.toPrecision(9)).toString().replace('.', ',').replace('-', '−');
const ratio = (x: number, lo: number, hi: number) => Number.isFinite(hi - lo)
  ? (x - lo) / (hi - lo) : (x / 2 - lo / 2) / (hi / 2 - lo / 2);

function tickOffset(ticks: number[]) {
  return new Set(ticks.map(short)).size < ticks.length ? ticks[Math.floor(ticks.length / 2)] : 0;
}

function axisTitle(name: string, offset: number) {
  if (!offset) return name;
  const value = Number(Math.abs(offset).toPrecision(16)).toString().replace('.', ',');
  return name + (offset > 0 ? ' − ' : ' + ') + value;
}

function Plane({ mode, inputs, result, stepIndex }: Props) {
  const [manual, setManual] = useState<Viewport>();
  const [focusX, setFocusX] = useState<Range>();
  const [probe, setProbe] = useState<number>();
  const [pinned, setPinned] = useState(false);
  const [{ width, height }, setSize] = useState({width:640,height:340});
  const holder = useRef<HTMLDivElement>(null);
  const clip = useId();
  useEffect(() => {
    const element = holder.current;
    if (!element) return;
    const resize = () => {
      const w = element.clientWidth, h = element.clientHeight;
      if (w > 0 && h > 0) setSize(prev => prev.width === w && prev.height === h ? prev : {width:w, height:h});
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const domain = useMemo(() => horizontalRange(mode, inputs, result), [mode, inputs, result]);
  const [low, high] = manual?.x ?? focusX ?? domain;
  const curve = useMemo(() => inspectCurve(inputs.expression, low, high), [inputs.expression, low, high]);
  const step = result?.steps[stepIndex];
  const drawing = useMemo(() => curve.evaluate
    ? methodDrawing(mode, inputs, step, curve.evaluate, [low, high]) : { marks: [] },
    [mode, inputs, step, curve, low, high]);
  const [floor, ceiling] = manual?.y ?? verticalRange(curve.envelope ?? [-1, 1], drawing, low, high);

  const yTicks = axisTicks(floor, ceiling, 6);
  const yOffset = tickOffset(yTicks);
  const left = Math.min(64,width * .2);
  const right = Math.max(left + 1, width - 18), top = 48, bottom = height - 31;
  const px = (x: number) => left + clamp(ratio(x, low, high), -4, 5) * (right - left);
  const py = (y: number) => bottom - clamp(ratio(y, floor, ceiling), -4, 5) * (bottom - top);
  const xTicks = axisTicks(low, high, Math.max(3, Math.floor((right - left) / 78)));
  const xOffset = tickOffset(xTicks);
  const paths = useMemo(() => (curve.segments ?? []).map(segment => {
    return segment.map(({x, y}, index) => {
      const sx = left + clamp(ratio(x, low, high), -4, 5) * (right - left);
      const sy = bottom - clamp(ratio(y, floor, ceiling), -4, 5) * (bottom - top);
      return (index === 0 ? 'M' : 'L') + sx.toFixed(2) + ',' + sy.toFixed(2);
    }).join(' ') + (segment.length === 1 ? 'h0.03' : '');
  }), [curve, low, high, floor, ceiling, left, right, bottom, top]);

  const [a, b] = drawing.interval ?? [];
  const mark = drawing.estimate;
  const zero = py(0);
  const hasRoot = result !== undefined && result.root >= low && result.root <= high;
  const rootX = hasRoot ? px(result.root) : undefined;
  const probeValue = probe !== undefined && curve.evaluate ? curve.evaluate(probe) : NaN;
  const constructionLabel = mode === 'newton' ? (drawing.line ? 'Касательная' : 'Начальная точка')
    : mode === 'chord' && drawing.line ? 'Хорда' : 'Отрезок [a, b]';

  function setRange(from: number, to: number) {
    const delta = to - from;
    if (!Number.isFinite(delta) || delta <= 0 || from + delta / 320 === from || to - delta / 320 === to) return;
    setManual(undefined);
    setFocusX([from, to]);
    setProbe(undefined);
    setPinned(false);
  }
  function transform(scale: number, from: Position, to = from) {
    setManual(previous => transformPlot(previous ?? {x:[low,high],y:[floor,ceiling]}, {left,right,top,bottom}, scale, from, to));
    setProbe(undefined);
    setPinned(false);
  }
  function zoom(scale: number) {
    transform(scale, {x: pinned && probe !== undefined ? px(probe) : (left+right)/2, y:(top+bottom)/2});
  }
  function reset() { setManual(undefined); setFocusX(undefined); setProbe(undefined); setPinned(false); }
  function focusStep() {
    if (!step) return;
    const anchor = step.a ?? step.previousX ?? step.x;
    const end = step.b ?? step.x;
    const lo = Math.min(anchor, end, step.x), hi = Math.max(anchor, end, step.x);
    const pad = Math.max(hi * 0.26 - lo * 0.26, Math.max(Math.abs(lo), 1) * Number.EPSILON * 5000);
    setRange(lo - pad, hi + pad);
  }
  function atPointer(at: Position) {
    if (at.x < left || at.x > right || at.y < top || at.y > bottom) return undefined;
    const mix = (at.x - left)/(right-left);
    return low*(1-mix) + high*mix;
  }
  const gestures = usePlotGestures({
    transform,
    hover: at => { if (!pinned) setProbe(at ? atPointer(at) : undefined); },
    tap: at => { const x = atPointer(at); setProbe(x); setPinned(x !== undefined && !pinned); },
  });
  function keyboard(event: KeyboardEvent<SVGSVGElement>) {
    if (['+', '=', '-', 'Home'].includes(event.key)) {
      event.preventDefault();
      if (event.key === 'Home') reset(); else zoom(event.key === '-' ? 1/1.35 : 1.35);
      return;
    }
    if (event.key === 'Escape') { setProbe(undefined); setPinned(false); return; }
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const nudge = (high / 100 - low / 100) * (event.shiftKey ? 10 : 1);
    setProbe(clamp((probe ?? (low / 2 + high / 2)) + (event.key === 'ArrowLeft' ? -nudge : nudge), low, high));
    setPinned(true);
  }
  const rootLabel = hasRoot ? 'x ≈ ' + precise(result.root) : '';
  const pillWidth = rootLabel.length * 7.3 + 16;
  const rootLabelX = rootX === undefined ? 0 : clamp(rootX + 9, left + 1, right - pillWidth - 1);
  const rootLabelY = zero + 28 < bottom ? zero + 8 : zero - 28;

  return <section className="mera-plane" aria-label="Двумерная визуализация метода">
    <div className="mera-plane-frame" ref={holder}>
      {curve.error ? <div className="mera-plane-error" style={{ minHeight: height }} role="status">
        <strong>График пока не построен</strong><span>{curve.error}</span>
      </div> : <svg ref={gestures} className="mera-plane-svg" viewBox={`0 0 ${width} ${height}`} role="group" tabIndex={0}
        aria-label={`2D-график функции ${inputs.expression}. Горизонтальная ось x, вертикальная ось f(x). Стрелки перемещают указатель.`}
        aria-keyshortcuts="ArrowLeft ArrowRight Escape + - Home" onKeyDown={keyboard}>
        <defs><clipPath id={clip}><rect x={left} y={top} width={right - left} height={bottom - top}/></clipPath></defs>
        <rect x={left} y={top} width={right - left} height={bottom - top} className="mp-backdrop"/>
        {xTicks.map(x => <g key={x}>
          <line className="mp-grid" x1={px(x)} x2={px(x)} y1={top} y2={bottom}/>
          <text className="mp-tick" x={px(x)} y={bottom + 18} textAnchor="middle">{short(x - xOffset)}</text>
        </g>)}
        {yTicks.map(y => <g key={y}>
          <line className="mp-grid" x1={left} x2={right} y1={py(y)} y2={py(y)}/>
          <text className="mp-tick" x={left - 8} y={py(y) + 4} textAnchor="end">{short(y - yOffset)}</text>
        </g>)}
        <g clipPath={`url(#${clip})`}>
          {a !== undefined && b !== undefined && <g>
            <rect className="mp-interval" x={px(a)} y={top} width={Math.max(0, px(b) - px(a))} height={bottom - top}/>
            {drawing.retained && <rect className="mp-kept" x={px(drawing.retained[0])} y={top}
              width={Math.max(0, px(drawing.retained[1]) - px(drawing.retained[0]))} height={bottom - top}/>}
            {[...new Set([a,b])].map(x => <line key={x} className="mp-bound" x1={px(x)} x2={px(x)} y1={top} y2={bottom}/>)}
          </g>}
          {low <= 0 && high >= 0 && <line className="mp-axis" x1={px(0)} x2={px(0)} y1={top} y2={bottom}/>}
          <line className="mp-axis" x1={left} x2={right} y1={zero} y2={zero}/>
          {mode === 'bisection' && a !== undefined && b !== undefined &&
            <line className="mp-construction" x1={px(a)} x2={px(b)} y1={zero} y2={zero}/>}
          {drawing.line && <line className="mp-construction" x1={px(drawing.line[0].x)} y1={py(drawing.line[0].y)}
            x2={px(drawing.line[1].x)} y2={py(drawing.line[1].y)}/>}
          {paths.map((d, index) => <path key={index} className="mp-curve" d={d}/>)}
          {drawing.marks.map(({ x, y, label }, index) => <g key={label}>
            <circle className="mp-endpoint" cx={px(x)} cy={py(y)} r={4.5}>
              <title>{label} = {precise(x)}, f({label}) = {precise(y)}</title>
            </circle>
            {(index === 0 || Math.abs(px(x) - px(drawing.marks[0].x)) > 25) &&
              <text className="mp-mark-label" x={clamp(px(x) + 9, left + 2, right - 16)}
                y={clamp(py(y) - 8, top + 13, bottom - 4)}>{label}</text>}
          </g>)}
          {mark && <g>
            <line className="mp-step-guide" x1={px(mark.x)} x2={px(mark.x)} y1={zero} y2={py(mark.y)}/>
            <circle className="mp-estimate" cx={px(mark.x)} cy={py(mark.y)} r={4}>
              <title>Шаг {step!.k} · x = {precise(mark.x)}, f(x) = {precise(mark.y)}</title>
            </circle>
            <path className="mp-triangle" d={`M${px(mark.x)} ${zero}l-4.5 -8h9z`}><title>
              Приближение шага {step!.k} · {precise(mark.x)}</title></path>
          </g>}
          {rootX !== undefined && <g>
            <path className="mp-root" d={`M${rootX} ${zero - 6}l6 6 -6 6 -6 -6z`}><title>Корень {precise(result!.root)}</title></path>
            <rect className="mp-root-pill" x={rootLabelX} y={rootLabelY} width={pillWidth} height={20} rx={5}/>
            <text className="mp-root-label" x={rootLabelX + 8} y={rootLabelY + 14}>{rootLabel}</text>
          </g>}
          {probe !== undefined && <g className="mp-probe">
            <line x1={px(probe)} x2={px(probe)} y1={top} y2={bottom}/>
            {Number.isFinite(probeValue) && <circle cx={px(probe)} cy={py(probeValue)} r={5}/>}
          </g>}
        </g>
        <text className="mp-axis-name" x={left + 1} y={top - 9}>{axisTitle('f(x)', yOffset)}</text>
        <text className="mp-axis-name" x={right - 1} y={clamp(zero - 7, top + 11, bottom - 4)} textAnchor="end">{axisTitle('x', xOffset)}</text>
      </svg>}
    </div>
    {(!curve.error || manual || focusX) && <>
      <PlotControls name="2D" zoom={zoom} reset={reset} focusStep={step ? focusStep : undefined}/>
      <GraphPoints mode={mode} result={result} step={step}/>
    </>}
    {!curve.error && <div className="mp-footer">
      <div className="mp-legend"><span><i className="mp-key-curve"/>f(x)</span>
        {(drawing.marks.length > 0 || a !== undefined) && <span><i className="mp-key-step"/>{constructionLabel}</span>}
        {drawing.retained && <span><i className="mp-key-kept"/>Следующий отрезок</span>}
        {mark && <span><i className="mp-key-estimate"/>Приближение</span>}
        {result && <span><i className="mp-key-root"/>Корень</span>}
      </div>
      <div className="mp-readout">{probe === undefined ? 'Щипок или колесо — масштаб. Перетаскивание — сдвиг. Нажмите точку для координат.' :
        <>x = {precise(probe)}<span> · </span>f(x) = {Number.isFinite(probeValue) ? precise(probeValue) : 'не определена'}</>}</div>
    </div>}
  </section>;
}

export default function EquationScene2D(props: Props) {
  const { mode, inputs } = props;
  return <Plane key={JSON.stringify([mode, inputs.expression, inputs.a, inputs.b, inputs.x0])} {...props}/>;
}
