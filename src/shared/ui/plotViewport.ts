import type { Position } from './plotGestures';

export type Range = [number, number];
export interface Viewport { x: Range; y: Range }
export interface Frame { left: number; right: number; top: number; bottom: number }

function moveRange([low,high]: Range, from: number, to: number, scale: number): Range | undefined {
  function at(ratio: number) {
    return low < 0 && high > 0 ? low * (1 - ratio) + high * ratio : low + (high - low) * ratio;
  }
  const start = from - to / scale;
  const a = at(start), b = at(start + 1 / scale);
  const halfSpan = b / 2 - a / 2;
  if (!Number.isFinite(a) || !Number.isFinite(b) || !(halfSpan > 0) || a + halfSpan / 320 === a || b - halfSpan / 320 === b) return;
  return [a,b];
}

/** Move the world point under 'from' to 'to' on both axes at the new scale. */
export function transformPlot(view: Viewport, frame: Frame, scale: number, from: Position, to = from): Viewport {
  if (!(scale > 0) || !Number.isFinite(scale)) return view;
  const sx = (p: Position) => (p.x-frame.left)/(frame.right-frame.left);
  const sy = (p: Position) => (frame.bottom-p.y)/(frame.bottom-frame.top);
  const x = moveRange(view.x,sx(from),sx(to),scale), y = moveRange(view.y,sy(from),sy(to),scale);
  return x && y ? {x,y} : view;
}

