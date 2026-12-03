import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react';
import { Minus, Plus, RotateCcw, Rotate3D } from 'lucide-react';
import type { EquationStep } from './solve';
import { sceneDomain, visibleSteps, type SceneDomain, type SceneProps } from './sceneGeometry';
import './scene3d.css';

type WorldPoint = [number, number, number]; // x, k, f(x)
type Camera = { yaw: number; pitch: number; zoom: number };
const initialCamera: Camera = { yaw: -.6, pitch: .41, zoom: 1 };
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const compact = new Intl.NumberFormat('ru-RU', { maximumSignificantDigits: 3, useGrouping: false });
const format = (n: number) => n !== 0 && (Math.abs(n) < .001 || Math.abs(n) >= 1e5)
  ? n.toExponential(1).replace('.', ',') : compact.format(n);
const orange = '#ba521c', teal = '#0b8078', ink = '#20457d';
const labels = { bisection: 'Отрезок и середина', chord: 'Хорда', newton: 'Касательная' };

function useViewport() {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 660, height: 360 });
  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    const update = () => {
      const width = host.clientWidth, height = host.clientHeight;
      if (width > 0 && height > 0) setSize(prev => prev.width === width && prev.height === height ? prev : { width, height });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(host);
    return () => observer.disconnect();
  }, []);
  return { ref, ...size };
}

function Drawing({ domain, mode, result, stepIndex, camera, width, height }: Omit<SceneProps, 'inputs'> & {
  domain: SceneDomain; camera: Camera; width: number; height: number;
}) {
  const { minX, maxX, minF, maxF, curves } = domain;
  const steps = result?.steps;
  const index = clamp(stepIndex, 0, Math.max(0, (steps?.length ?? 0) - 1));
  const active = steps?.[index];
  const last = Math.max(1, steps?.at(-1)?.k ?? 1);
  const x = (n: number) => ((n - minX) / (maxX - minX) - .5) * 2.8;
  const k = (n: number) => n / last * 1.8 - .9;
  const f = (n: number) => ((n - minF) / (maxF - minF) - .5) * 1.54;
  const cx = Math.cos(camera.yaw), sx = Math.sin(camera.yaw);
  const cp = Math.cos(camera.pitch), sp = Math.sin(camera.pitch);
  const worldWidth = 2.8 * Math.abs(cx) + 1.8 * Math.abs(sx);
  const worldHeight = 1.54 * cp + (2.8 * Math.abs(sx) + 1.8 * Math.abs(cx)) * sp;
  const margin = width < 420 ? 29 : 41;
  const scale = Math.min((width - margin * 2) / worldWidth, (height - 72) / worldHeight) * camera.zoom;
  const horizontal = Math.min((width - margin * 2) / worldWidth * camera.zoom, scale * 1.72);
  const centerY = height * .53;
  function project([u, v, w]: WorldPoint) {
    return [width / 2 + horizontal * (u * cx - v * sx), centerY - scale * (w * cp + (u * sx + v * cx) * sp)];
  }
  const screenPoints = (points: WorldPoint[]) => points.map(p => project(p).map(n => n.toFixed(2)).join(',')).join(' ');
  function line(points: WorldPoint[], color: string, weight = 1, dash?: string) {
    return <polyline points={screenPoints(points)} fill="none" stroke={color} strokeWidth={weight}
      strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dash}/>;
  }
  function dot(point: WorldPoint, color: string, radius: number) {
    const [u,v] = project(point);
    return <circle cx={u} cy={v} r={radius} fill={color} stroke="#fff" strokeWidth={radius > 3 ? 1.4 : .8}/>;
  }
  function text(point: WorldPoint, value: string, dx: number, dy: number, axis = false) {
    const [u,v] = project(point);
    return <text x={u + dx} y={v + dy} textAnchor={dx < -2 ? 'end' : dx > 2 ? 'start' : 'middle'}
      className={axis ? 'scene3d-axis-title' : 'scene3d-tick'}>{value}</text>;
  }
  function plane(points: WorldPoint[], fill: string) { return <polygon points={screenPoints(points)} fill={fill}/>; }
  const xmin = -1.4, xmax = 1.4, kmin = -.9, kmax = .9, fmin = -.77, fmax = .77;
  const back = cx >= 0 ? kmax : kmin, front = -back;
  const side = sx >= 0 ? xmax : xmin, edge = -side;
  const grid: ReactNode[] = [];
  for (let i = 0; i <= 6; i++) {
    const xi = xmin + 2.8 * i / 6, ki = kmin + 1.8 * i / 6, fi = fmin + 1.54 * i / 6;
    grid.push(<g key={i}>
      {line([[xi,kmin,fmin],[xi,kmax,fmin]], '#cfdfdf')}
      {line([[xi,back,fmin],[xi,back,fmax]], '#cfdfdf')}
      {line([[xmin,ki,fmin],[xmax,ki,fmin]], '#cfdfdf')}
      {line([[xmin,back,fi],[xmax,back,fi]], '#d9e3e3')}
      {line([[side,kmin,fi],[side,kmax,fi]], '#d9e3e3')}
    </g>);
  }
  const ticks = width < 450 ? [0,1] : [0,.5,1];
  const layers: { depth: number; key: string; node: ReactNode }[] = [];
  function layer(step: EquationStep | undefined) {
    const isActive = !!step && step.k === active?.k;
    const kv = k(step?.k ?? 0);
    const at = (u: number, z: number): WorldPoint => [x(u), kv, f(z)];
    const curve = (color: string, stroke: number, coarse = false) => curves.map((segment, i) => {
      const stride = coarse ? Math.max(1, Math.floor(segment.length / 45)) : 1;
      const points = segment.filter((_, n) => n % stride === 0 || n === segment.length - 1);
      return <g key={i}>{line(points.map(p => at(p.x, p.y)), color, stroke)}</g>;
    });
    const upcoming = step && active && step.k > active.k;
    const color = isActive ? orange : upcoming ? '#bb9781' : '#bc8564';
    let construction: ReactNode;
    if (step) {
      const { a, b, fa, fb, previousX, previousFx } = step;
      if (mode === 'newton' && previousX !== undefined && previousFx !== undefined) {
        construction = <>{line([at(previousX,previousFx),at(step.x,0)], color, isActive ? 3 : 1.4)}
          {dot(at(previousX,previousFx),color,isActive ? 3.6 : 1.8)}</>;
      } else if (a !== undefined && b !== undefined && fa !== undefined && fb !== undefined) {
        construction = mode === 'chord'
          ? <>{line([at(a,fa),at(b,fb)],color,isActive ? 3 : 1.45)}
              {dot(at(a,fa),color,isActive ? 3.6 : 1.8)}{dot(at(b,fb),color,isActive ? 3.6 : 1.8)}</>
          : <>{line([at(a,0),at(b,0)],color,isActive ? 3.4 : 1.4)}
              {line([at(a,0),at(a,fa)],color,1.2,'3 4')}{line([at(b,0),at(b,fb)],color,1.2,'3 4')}
              {dot(at(a,0),color,isActive ? 3 : 1.5)}{dot(at(b,0),color,isActive ? 3 : 1.5)}</>;
      }
    }
    const showRoot = result && (!step || step.k === last);
    let root: ReactNode;
    if (showRoot) {
      const [rx,ry] = project(at(result.root,0));
      root = <rect x={rx-3.7} y={ry-3.7} width="7.4" height="7.4" rx=".7" transform={`rotate(45 ${rx} ${ry})`}
        fill={ink} stroke="white" strokeWidth="1.25"><title>Корень x ≈ {format(result.root)}</title></rect>;
    }
    layers.push({ depth: kv * cx, key: 'layer-' + (step?.k ?? 0),
      node: <g data-layer={step?.k ?? 0} data-selected={isActive || undefined}>
        {isActive && plane([[xmin,kv,fmin],[xmax,kv,fmin],[xmax,kv,fmax],[xmin,kv,fmax]], 'rgba(255,195,126,0.055)')}
        {step && line([[xmin,kv,f(0)],[xmax,kv,f(0)]],isActive ? '#d2a77f' : '#d8e1de',1, isActive ? '4 3' : undefined)}
        {!step ? curve(teal,3.2) : isActive ? curve('#72aba2',1.65) : curve('#b7d4ce',1,true)}
        {construction}
        {step && <>{line([at(step.x,0),at(step.x,step.fx)],color,isActive ? 1.65 : 1,'3 3')}
          {dot(at(step.x,0),color,isActive ? 5 : 2.2)}
          {isActive && dot(at(step.x,step.fx),teal,3)}</>}
        {root}
      </g> });
  }
  layer(undefined);
  for (const step of visibleSteps(steps ?? [], index)) layer(step);
  layers.sort((l,r) => r.depth - l.depth);
  const kTicks = [...new Set([0, ...(!steps?.length ? [] : width >= 470 ? [Math.round(last / 2),last] : [last])])];
  const zside = cx >= 0 ? xmin : xmax;
  const marker = active && project([x(active.x), k(active.k), f(0)]);
  const labelRight = marker && marker[0] < width * .64;
  return <>
    {plane([[xmin,kmin,fmin],[xmin,kmax,fmin],[xmax,kmax,fmin],[xmax,kmin,fmin]], '#e8f1f0')}
    {plane([[xmin,back,fmin],[xmax,back,fmin],[xmax,back,fmax],[xmin,back,fmax]], '#f3f8f7')}
    {plane([[side,kmin,fmin],[side,kmax,fmin],[side,kmax,fmax],[side,kmin,fmax]], '#eef5f4')}
    {grid}
    {plane([[xmin,kmin,f(0)],[xmax,kmin,f(0)],[xmax,kmax,f(0)],[xmin,kmax,f(0)]], 'rgba(96,164,162,0.055)')}
    {line([[xmin,kmin,f(0)],[xmax,kmin,f(0)]],'#789396',1.4)}
    {line([[xmin,front,fmin],[xmax,front,fmin]],'#839a9b',1.15)}
    {line([[edge,kmin,fmin],[edge,kmax,fmin]],'#839a9b',1.15)}
    {line([[zside,front,fmin],[zside,front,fmax]],'#839a9b',1.15)}
    {layers.map(l => <g key={l.key}>{l.node}</g>)}
    {marker && active && <g aria-hidden="true">
      <path d={`M${marker[0]},${marker[1]-5} l${labelRight ? 13 : -13},-16`} stroke={orange} fill="none" strokeWidth="1.1"/>
      <text x={marker[0] + (labelRight ? 15 : -15)} y={marker[1]-19} textAnchor={labelRight ? 'start' : 'end'}
        className="scene3d-active-label">Шаг {active.k}</text>
    </g>}
    {ticks.map(t => <g key={t}>{text([xmin+t*2.8, front, fmin],format(minX*(1-t) + maxX*t),0,14)}</g>)}
    {text([0,front,fmin],'x',0,29,true)}
    {kTicks.map(n => <g key={n}>{text([edge,k(n),fmin],String(n),cx >= 0 ? 8 : -8,1)}</g>)}
    {text([edge,.02,fmin],'k',cx >= 0 ? 16 : -16,14,true)}
    {text([zside,front,fmax],'f(x)',0,-8,true)}
    {text([zside,front,f(0)],'0',cx >= 0 ? -7 : 7,3)}
    {text([zside,front,fmin+.77*1.6],format(minF + (maxF-minF)*.8),cx >= 0 ? -7 : 7,3)}
  </>;
}

type Finger = { x: number; y: number };
function distance(points: Finger[]) { return Math.hypot(points[0].x-points[1].x, points[0].y-points[1].y); }

export default function EquationScene3D({ mode, inputs, result, stepIndex }: SceneProps) {
  const { ref, width, height } = useViewport();
  const scene = useMemo(() => {
    try { return { domain: sceneDomain({ mode,inputs,result }) }; }
    catch (e) { return { error: e instanceof Error ? e.message : 'Проверьте формулу и границы графика.' }; }
  }, [mode,inputs,result]);
  const [camera, setCamera] = useState(initialCamera);
  const fingers = useRef(new Map<number, Finger>());
  const [dragging,setDragging] = useState(false);
  const orbit = (dx: number,dy: number) => setCamera(prev => ({ ...prev,
    yaw: (prev.yaw + dx) % (2 * Math.PI), pitch: clamp(prev.pitch + dy,.09,1.26) }));
  const zoom = (scale: number) => setCamera(prev => ({ ...prev, zoom: clamp(prev.zoom * scale,.65,2.4) }));
  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    // Keep ordinary wheel scrolling available. Trackpad pinch arrives as ctrl+wheel.
    function wheel(event: WheelEvent) {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      zoom(Math.exp(-clamp(event.deltaY,-150,150) * .007));
    }
    host.addEventListener('wheel',wheel,{passive:false});
    return () => host.removeEventListener('wheel',wheel);
  }, [ref]);

  function pointerDown(e: PointerEvent<SVGSVGElement>) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    fingers.current.set(e.pointerId,{x:e.clientX,y:e.clientY});
    setDragging(true);
  }
  function move(e: PointerEvent<SVGSVGElement>) {
    const previous = fingers.current.get(e.pointerId);
    if (!previous) return;
    const before = [...fingers.current.values()];
    fingers.current.set(e.pointerId,{x:e.clientX,y:e.clientY});
    const after = [...fingers.current.values()];
    if (after.length === 2) {
      const old = distance(before);
      if (old > 1) zoom(distance(after)/old);
    } else if (after.length === 1) orbit((e.clientX-previous.x)*.012,(e.clientY-previous.y)*.009);
  }
  function finish(e: PointerEvent<SVGSVGElement>) {
    fingers.current.delete(e.pointerId);
    setDragging(fingers.current.size > 0);
  }
  function key(e: KeyboardEvent<SVGSVGElement>) {
    switch (e.key) {
      case 'ArrowLeft': orbit(-.16,0); break;
      case 'ArrowRight': orbit(.16,0); break;
      case 'ArrowUp': orbit(0,.1); break;
      case 'ArrowDown': orbit(0,-.1); break;
      case '+': case '=': zoom(1.2); break;
      case '-': zoom(1/1.2); break;
      case 'Home': setCamera(initialCamera); break;
      default: return;
    }
    e.preventDefault();
  }
  return <div className="scene3d">
    <div className="scene3d-stage" ref={ref}>
      {scene.domain ? <>
        <svg className={dragging ? 'scene3d-view is-dragging' : 'scene3d-view'} viewBox={`0 0 ${width} ${height}`}
          tabIndex={0} role="img" aria-label="Трёхмерный график. Оси x, номер итерации k и значение функции f(x). Стрелки вращают график, плюс и минус изменяют масштаб, Home возвращает исходный ракурс."
          onPointerDown={pointerDown} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish} onKeyDown={key}>
          <Drawing {...{ domain:scene.domain,mode,result,stepIndex,camera,width,height }}/>
        </svg>
        <div className="scene3d-tools" role="group" aria-label="Управление 3D-графиком">
          <button type="button" aria-label="Уменьшить 3D-график" title="Уменьшить" disabled={camera.zoom <= .65} onClick={() => zoom(1/1.2)}><Minus size={16}/></button>
          <button type="button" aria-label="Увеличить 3D-график" title="Увеличить" disabled={camera.zoom >= 2.4} onClick={() => zoom(1.2)}><Plus size={16}/></button>
          <button type="button" aria-label="Сбросить ракурс 3D" title="Исходный ракурс" onClick={() => setCamera(initialCamera)}><RotateCcw size={15}/></button>
        </div>
      </> : <p className="scene3d-error" role="status">{scene.error}</p>}
    </div>
    {!!scene.domain && <div className="scene3d-caption">
      <div className="scene3d-legend"><span><i className="scene3d-line"/>График f(x)</span>
        {!!result?.steps.length && <span><i className="scene3d-line is-build"/>{labels[mode]}</span>}
        {result && <span><i className="scene3d-diamond"/>Корень</span>}</div>
      <p><Rotate3D size={15} aria-hidden="true"/><span>Перетащите график для вращения. Ось k показывает номер шага.</span></p>
    </div>}
  </div>;
}

