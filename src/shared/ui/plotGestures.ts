import { useEffect, useRef, useState } from 'react';

export type Position = { x: number; y: number };
export type PlotTransform = (scale: number, from: Position, to: Position) => void;

interface Actions {
  transform: PlotTransform;
  drag?: (from: Position, to: Position) => void;
  tap?: (at: Position) => void;
  hover?: (at?: Position) => void;
}

type SafariGesture = Event & { scale: number; clientX?: number; clientY?: number };
const midpoint = (a: Position, b: Position) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const distance = (a: Position, b: Position) => Math.hypot(a.x - b.x, a.y - b.y);

/** All event listeners are scoped to this graph. Buttons and page scrolling outside it stay native. */
export function usePlotGestures(actions: Actions) {
  const latest = useRef(actions);
  latest.current = actions;
  const [svg, ref] = useState<SVGSVGElement | null>(null);
  useEffect(() => {
    if (!svg) return;
    const element = svg;
    const points = new Map<number, Position>();
    let tapStart: Position | undefined;
    let lastPointer: Position | undefined;
    let pointerPinched = false;
    let ignoreWheelUntil = 0;
    let latestCtrlWheel = -Infinity;
    let precedingWheelScale = 1;
    let gesture: { scale: number; at: Position } | undefined;

    function relative(x?: number, y?: number): Position {
      const rect = element.getBoundingClientRect();
      if (x === undefined || y === undefined || (x === 0 && y === 0 && (rect.left > 0 || rect.top > 0))) {
        return lastPointer ?? { x: rect.width / 2, y: rect.height / 2 };
      }
      return { x: x - rect.left, y: y - rect.top };
    }
    function wheel(event: WheelEvent) {
      if (!event.deltaY) return;
      event.preventDefault();
      const pinch = event.ctrlKey || event.metaKey;
      const now = performance.now();
      if (gesture || points.size >= 2 || (pinch && now < ignoreWheelUntil)) return;
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientHeight : 1;
      const delta = Math.min(300, Math.max(-300, event.deltaY * unit));
      const scale = Math.exp(-delta * (pinch ? .009 : .0025));
      if (pinch) {
        precedingWheelScale = (now - latestCtrlWheel < 100 ? precedingWheelScale : 1) * scale;
        latestCtrlWheel = now;
      }
      const at = relative(event.clientX,event.clientY);
      latest.current.transform(scale, at, at);
    }
    function start(event: Event) {
      event.preventDefault();
      // iOS may send pointer and WebKit gesture events for the same two fingers.
      // Let the pointer stream handle that contact; desktop Safari uses GestureEvent.
      if (points.size >= 2 || pointerPinched) return;
      const e = event as SafariGesture;
      const alreadyApplied = performance.now() - latestCtrlWheel < 100 ? precedingWheelScale : 1;
      gesture = { scale: alreadyApplied, at: relative(e.clientX,e.clientY) };
      tapStart = undefined;
    }
    function change(event: Event) {
      event.preventDefault();
      if (!gesture) return;
      const e = event as SafariGesture;
      if (!(e.scale > 0) || !Number.isFinite(e.scale)) return;
      const at = relative(e.clientX,e.clientY);
      latest.current.transform(e.scale / gesture.scale, gesture.at, at);
      gesture = { scale: e.scale, at };
    }
    function end(event: Event) {
      event.preventDefault();
      // Some WebKit versions reset gestureend.scale to 1 after the last change.
      gesture = undefined;
      ignoreWheelUntil = performance.now() + 120;
      latestCtrlWheel = -Infinity;
    }
    function down(e: PointerEvent) {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const p = relative(e.clientX,e.clientY);
      points.set(e.pointerId,p);
      if (points.size === 1) { tapStart = p; pointerPinched = false; }
      else { tapStart = undefined; pointerPinched = true; }
      if (element.hasPointerCapture(e.pointerId) === false) {
        try { element.setPointerCapture(e.pointerId); } catch { /* The contact can already have ended. */ }
      }
    }
    function move(e: PointerEvent) {
      const to = relative(e.clientX,e.clientY);
      lastPointer = to;
      const from = points.get(e.pointerId);
      if (!from) {
        if (e.pointerType !== 'touch' && !gesture) latest.current.hover?.(to);
        return;
      }
      const before = [...points.values()];
      points.set(e.pointerId,to);
      if (gesture) return;
      if (points.size === 2) {
        const after = [...points.values()];
        const a = distance(before[0],before[1]), b = distance(after[0],after[1]);
        if (a > 1 && b > 1) latest.current.transform(b / a, midpoint(before[0],before[1]), midpoint(after[0],after[1]));
      } else if (points.size === 1 && !pointerPinched) {
        if (tapStart && distance(tapStart,to) < 3) return;
        const origin = tapStart ?? from;
        tapStart = undefined;
        element.dataset.dragging = 'true';
        if (latest.current.drag) latest.current.drag(origin,to);
        else latest.current.transform(1,origin,to);
      }
    }
    function up(e: PointerEvent) {
      if (!points.has(e.pointerId)) return;
      points.delete(e.pointerId);
      if (e.type === 'pointerup' && tapStart && !pointerPinched && !gesture) latest.current.tap?.(relative(e.clientX,e.clientY));
      tapStart = undefined;
      if (points.size === 0) {
        if (pointerPinched) ignoreWheelUntil = performance.now() + 120;
        pointerPinched = false;
        delete element.dataset.dragging;
      }
    }
    function leave() { if (points.size === 0 && !gesture) latest.current.hover?.(); }
    const events: [string, EventListener][] = [
      ['wheel',wheel as EventListener], ['gesturestart',start], ['gesturechange',change], ['gestureend',end],
      ['pointerdown',down as EventListener], ['pointermove',move as EventListener], ['pointerup',up as EventListener],
      ['pointercancel',up as EventListener], ['lostpointercapture',up as EventListener], ['pointerleave',leave],
    ];
    for (const [type,fn] of events) element.addEventListener(type, fn, { passive: false });
    return () => { for (const [type,fn] of events) element.removeEventListener(type,fn); };
  },[svg]);
  return ref;
}

