import { analyzeInterval } from './continuity';
import { solveCurve } from './curves';
import { solveSystem } from './systems';
import type { Fields, Method } from './catalog';

export function runMethod(id: Method, data: Fields) {
  switch (id) {
    case 'continuity': return analyzeInterval(data);
    case 'gauss': case 'jacobi': case 'seidel': case 'compare': return solveSystem(id, data);
    default: return solveCurve(id, data);
  }
}
export type Result = ReturnType<typeof runMethod>;
