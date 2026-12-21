import { useEffect, useId, useMemo, useRef, useState } from 'react';

import { Maximize2, Minimize2 } from 'lucide-react';
import { useExpandedGraph } from '../../shared/hooks/useExpandedGraph';
import { usePlotGestures, type Position } from '../../shared/ui/plotGestures';
import { transformPlot, type Viewport } from '../../shared/ui/plotViewport';
import { PlotControls } from '../../shared/ui/PlotControls';
import { compileExpression } from './parser';
import { plotFunction } from './math';
import './functionPlot.css';

interface Point {
  x: number;
  y: number;
}

interface PlotProps {
  segments: Point[][];
  expression: string;
  min: number;
  max: number;
  markers?: (Point & { target?: boolean })[];
  gaps?: { a: number; b: number }[];
  forecast?: [number, number];
  model?: (x: number) => number;
  construction?: { line: Point[]; x: number; label: string };
}

// When the endpoints have opposite signs, their difference can overflow.
function fraction(value: number, low: number, high: number) {
  const range = high - low;
  return Number.isFinite(range) ? (value - low) / range :
    (value / 2 - low / 2) / (high / 2 - low / 2);
}

function interpolate(low: number, high: number, ratio: number) {
  if (ratio === 0) return low;
  if (ratio === 1) return high;
  return low < 0 && high > 0 ? low * (1 - ratio) + high * ratio : low + (high - low) * ratio;
}

function ticks(low: number, high: number, intervals: number) {
  const values = Array.from({ length: intervals + 1 }, (_, i) => interpolate(low, high, i / intervals));
  const step = Math.abs(values[1] - values[0]);
  return [...new Set(values)].map((value) => {
    const magnitude = Math.abs(value);
    let label = '0';
    if (magnitude !== 0 && !(low <= 0 && high >= 0 && magnitude < step * 1e-10)) {
      const precision = Math.min(17, Math.max(3, Math.ceil(Math.log10(magnitude) - Math.log10(step || magnitude)) + 2));
      label = value.toLocaleString('ru-RU', {
        maximumSignificantDigits: precision,
        useGrouping: false,
        notation: magnitude >= 100000 || magnitude < 0.001 ? 'scientific' : 'standard',
      });
    }
    return { value, label };
  });
}

function verticalBounds(segments: Point[][], min: number, max: number, showFullRange: boolean, includeZero: boolean) {
  let low = Infinity;
  let high = -Infinity;
  // Use equally spaced x bins, since adaptive sampling places many points near poles.
  const bins: (Point | undefined)[] = Array.from({ length: 64 });
  for (const segment of segments) {
    for (const point of segment) {
      low = Math.min(low, point.y);
      high = Math.max(high, point.y);
      const index = Math.max(0, Math.min(bins.length - 1, Math.floor(fraction(point.x, min, max) * bins.length)));
      const center = interpolate(min, max, (index + 0.5) / bins.length);
      const previous = bins[index];
      if (!previous || Math.abs(point.x - center) < Math.abs(previous.x - center)) bins[index] = point;
    }
  }
  const typical = bins.flatMap((point) => point ? [point.y] : []).sort((a, b) => a - b);
  const lower = typical[Math.floor(typical.length * .05)];
  const upper = typical[Math.floor(typical.length * .95)];
  const spread = upper - lower;
  const trimLow = typical.length >= 12 && spread > 0 && lower - low > 8 * spread;
  const trimHigh = typical.length >= 12 && spread > 0 && high - upper > 8 * spread;
  if (!showFullRange && trimLow) low = lower - spread * .3;
  if (!showFullRange && trimHigh) high = upper + spread * .3;
  if (includeZero) {
    low = Math.min(0, low);
    high = Math.max(0, high);
  }
  const padding = high === low ? (Math.abs(high) * 0.1 || 1) : (high * 0.06 - low * 0.06);
  const yMin = Number.isFinite(low - padding) ? low - padding : low;
  const yMax = Number.isFinite(high + padding) ? high + padding : high;
  return { yMin, yMax, clipped: trimLow || trimHigh };
}

function Plot({segments,expression,min: originalMin,max: originalMax,construction,markers,gaps,forecast,model}: PlotProps) {
  const host = useRef<HTMLDivElement>(null);
  const [{width,height},setSize] = useState({width:520,height:280});
  const [manual,setManual] = useState<Viewport>();
  const [point,setPoint] = useState<number>();
  const [picked,setPicked] = useState<Point>();
  const [showFullRange,setShowFullRange] = useState(false);
  const { expanded, toggle, panelRef } = useExpandedGraph();
  const id = useId();
  useEffect(() => {
    const node = host.current;
    if (!node) return;
    const resize = () => {
      const w = node.clientWidth, h = node.clientHeight;
      if (w && h) setSize(prev => prev.width === w && prev.height === h ? prev : {width:w,height:h});
    };
    resize();
    const observer = new ResizeObserver(resize); observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const bounds = useMemo(() => verticalBounds(markers?.length ? [...segments,markers] : segments,originalMin,originalMax,showFullRange || !!model,!!construction || !!gaps),
    [segments,originalMin,originalMax,showFullRange,construction,markers,model,gaps]);
  const [min,max] = manual?.x ?? [originalMin,originalMax];
  const [yMin,yMax] = manual?.y ?? [bounds.yMin,bounds.yMax];
  const valid = useMemo(() => {
    if (model) {
      const start = Math.max(originalMin, min), end = Math.min(originalMax, max);
      if (start >= end) return [];
      if (start === originalMin && end === originalMax) return segments;
      try {
        const xs = new Set(Array.from({ length: 401 }, (_, i) => interpolate(start, end, i / 400)));
        for (const p of markers ?? []) if (p.x > start && p.x < end) xs.add(p.x);
        return [[...xs].sort((a, b) => a - b).map(x => ({ x, y: model(x) }))];
      } catch { return segments; }
    }
    if (gaps || (min === originalMin && max === originalMax)) return segments.filter(segment => segment.length);
    try { return plotFunction(expression,min,max); } catch { return []; }
  },[segments,expression,min,max,originalMin,originalMax,model,markers,gaps]);
  const evaluate = useMemo(() => { try {return compileExpression(expression,['x']);} catch {return undefined;} },[expression]);
  const yTicks = ticks(yMin,yMax,4), xTicks = ticks(min,max,width < 440 ? 3 : 4);
  const left = Math.min(width * .22,72), right = width-14, top = 48, bottom = height-29;
  const center = {x:(left+right)/2,y:(top+bottom)/2};
  function transform(scale: number, from: Position,to = from) {
    setManual(previous => transformPlot(previous ?? {x:[min,max],y:[yMin,yMax]}, {left,right,top,bottom}, scale, from,to));
    setPoint(undefined); setPicked(undefined);
  }
  function probe(at: Position) {
    if (at.x < left || at.x > right || at.y < top || at.y > bottom) return;
    const marker = markers?.find(p => Math.hypot(px(p.x) - at.x, py(p.y) - at.y) < 10);
    setPicked(marker);
    setPoint(marker?.x ?? interpolate(min,max,(at.x-left)/(right-left)));
  }
  const gestures = usePlotGestures({transform,tap:probe});
  const reset = () => { setManual(undefined); setPoint(undefined); setPicked(undefined); };
  function keyboard(e: React.KeyboardEvent<SVGSVGElement>) {
    const shift = (high: number) => high * .12;
    switch (e.key) {
      case '+': case '=': transform(1.35,center); break;
      case '-': transform(1/1.35,center); break;
      case 'Home': reset(); break;
      case 'ArrowLeft': transform(1,center,{...center,x:center.x+shift(right-left)}); break;
      case 'ArrowRight': transform(1,center,{...center,x:center.x-shift(right-left)}); break;
      case 'ArrowDown': transform(1,center,{...center,y:center.y-shift(bottom-top)}); break;
      case 'ArrowUp': transform(1,center,{...center,y:center.y+shift(bottom-top)}); break;
      case 'Enter': case ' ': probe(center); break;
      default: return;
    }
    e.preventDefault();
  }
  let selectedY: number | undefined;
  if (point !== undefined && (!(model || gaps) || (point >= originalMin && point <= originalMax))) {
    try { selectedY = model ? model(point) : evaluate?.({ x: point, y: 0, z: 0 }); } catch { selectedY = undefined; }
  }
  if (picked) selectedY = picked.y;
  const number = (v: number) => v.toLocaleString('ru-RU',{maximumSignificantDigits:9,useGrouping:false});
  const px = (x: number) => left + fraction(x, min, max) * (right - left);
  const py = (y: number) => bottom - Math.max(-10, Math.min(11, fraction(y, yMin, yMax))) * (bottom - top);
  return <section ref={panelRef} className={'numerical-plot' + (expanded ? ' graph-expanded' : '')}
    role={expanded ? 'dialog' : undefined} aria-modal={expanded || undefined} aria-label="График функции">
    <div ref={host} className="function-plot-stage">
    <svg ref={gestures} className="plot-surface" tabIndex={0} onKeyDown={keyboard} viewBox={'0 0 ' + width + ' ' + height} role="img" aria-labelledby={id + '-title ' + id + '-desc'}>
      <title id={id + '-title'}>График y = {expression}</title>
      <desc id={id + '-desc'}>По горизонтали x от {min} до {max}.
        {' '}По вертикали y от {yTicks[0].label} до {yTicks[yTicks.length - 1].label}.
        {' '}Отдельных линий на графике — {valid.filter((points) => points.length > 1).length}.</desc>
      <defs><clipPath id={id + '-clip'}><rect x={left-(markers ? 7 : 0)} y={top} width={right-left+(markers ? 14 : 0)} height={bottom-top}/></clipPath></defs>
      <rect x={left} y={top} width={right - left} height={bottom - top} fill="#fafafa" />
      <g clipPath={'url(#' + id + '-clip)'}>
        {forecast && <rect x={px(forecast[0])} width={px(forecast[1])-px(forecast[0])} y={top} height={bottom-top} fill="#fff3e8"/>}
        {gaps?.map(({ a, b }, i) => <rect key={i} x={px(a) - 1} width={Math.max(3, px(b)-px(a)+2)} y={top} height={bottom-top} fill="#fed7aa" opacity=".65"/>)}
      </g>
      {xTicks.map(({ value, label }, index) => <g key={value}>
        <line x1={px(value)} x2={px(value)} y1={top} y2={bottom} className="plot-grid-line" />
        <text x={px(value)} y={bottom + 18}
          textAnchor={index === 0 ? 'start' : index === xTicks.length - 1 ? 'end' : 'middle'}>{label}</text>
      </g>)}
      {yTicks.map(({ value, label }) => <g key={value}>
        <line x1={left} x2={right} y1={py(value)} y2={py(value)} className="plot-grid-line" />
        <text x={left - 6} y={py(value)} textAnchor="end" dominantBaseline="middle">{label}</text>
      </g>)}
      {min <= 0 && max >= 0 && <line x1={px(0)} x2={px(0)} y1={top} y2={bottom} className="plot-axis-line" />}
      {yMin <= 0 && yMax >= 0 && <line x1={left} x2={right} y1={py(0)} y2={py(0)} className="plot-axis-line" />}
      <g clipPath={'url(#' + id + '-clip)'}>
        {valid.map((points, index) => points.length === 1 ?
          <circle key={index} cx={px(points[0].x)} cy={py(points[0].y)} r={2.25} fill="#1d4ed8" /> :
          <polyline key={index} points={points.map((point) => px(point.x).toFixed(2) + ',' + py(point.y).toFixed(2)).join(' ')}
            fill="none" stroke="#1d4ed8" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />)}
        {markers?.map((p, i) => <g key={i}>
          {p.target && <line x1={px(p.x)} x2={px(p.x)} y1={top} y2={bottom} stroke="#b45309" strokeDasharray="4 4"/>}
          <circle cx={px(p.x)} cy={py(p.y)} r={p.target ? 5.5 : 4.5} fill={p.target ? '#b45309' : '#fff'} stroke={p.target ? '#fff' : '#1d4ed8'} strokeWidth={2}>
            <title>{'(' + number(p.x) + '; ' + number(p.y) + ')'}</title>
          </circle>
        </g>)}
        {point !== undefined && selectedY !== undefined && Number.isFinite(selectedY) && <g>
          <line x1={px(point)} x2={px(point)} y1={top} y2={bottom} stroke="#747b86" strokeDasharray="3 4"/>
          <circle cx={px(point)} cy={py(selectedY)} r="5" fill="#19253c" stroke="white" strokeWidth="2"/>
        </g>}
        {construction && <g>
          <title>{construction.label}</title>
          {construction.line.length > 1 && <polyline
            points={construction.line.map(point => px(point.x) + ',' + py(point.y)).join(' ')}
            fill="none" stroke="#ab4b13" strokeWidth="2" strokeDasharray="5 3" />}
          <circle cx={px(construction.x)} cy={py(0)} r="4" fill="#ab4b13" stroke="white" strokeWidth="1.5" />
        </g>}
      </g>
      <text x={right} y={bottom - 5} textAnchor="end" className="plot-axis-name">x</text>
      <text x={left} y={top - 6} className="plot-axis-name">y</text>
    </svg>
    <PlotControls name="графика функции" zoom={scale => transform(scale,center)} reset={reset}/>
    <button className="plot-expand-button" type="button" onClick={toggle} aria-pressed={expanded}
      aria-label={expanded ? 'Свернуть график функции' : 'Развернуть график функции'} title={expanded ? 'Свернуть' : 'На весь экран'}>
      {expanded ? <Minimize2 size={16}/> : <Maximize2 size={16}/>}
    </button>
    </div>
    <div className="function-plot-footer">
      <p>{point === undefined ? 'Щипок или колесо — масштаб. Перетащите для сдвига, нажмите точку для координат.' :
        'x = ' + number(point) + (picked ? ' · y = ' : ' · f(x) = ') + (selectedY !== undefined && Number.isFinite(selectedY) ? number(selectedY) : 'не определена')}</p>
      {!model && bounds.clipped && <button type="button" className="plot-range-button" aria-pressed={showFullRange}
        onClick={() => {reset(); setShowFullRange(!showFullRange);}}>
        {showFullRange ? 'Увеличить основную часть графика' : 'Показать весь диапазон y'}
      </button>}
    </div>
  </section>;
}

export default function FunctionPlot(props: PlotProps) {
  if (!props.segments.some(segment => segment.length) || !Number.isFinite(props.min) || !Number.isFinite(props.max) || props.min >= props.max) {
    return <p className="numerical-empty">На выбранном интервале нет точек графика.</p>;
  }
  return <Plot key={JSON.stringify([props.expression,props.min,props.max])} {...props}/>;
}
