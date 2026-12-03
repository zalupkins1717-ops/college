import type { EquationMode, EquationResult, EquationStep } from './solve';

const formatter = new Intl.NumberFormat('ru-RU', { maximumSignificantDigits: 9, useGrouping: false });

interface Props { mode: EquationMode; spatial?: boolean; result?: EquationResult; step?: EquationStep }
export function GraphPoints({ mode, spatial = false, result, step }: Props) {
  if (!result) return null;
  const points: { name: string; x: number; y: number; layer: string }[] = [];
  if (step) {
    const layer = String(step.k);
    if (step.a !== undefined && step.fa !== undefined) points.push({ name: 'A · начало отрезка', x: step.a, y: step.fa, layer });
    if (step.b !== undefined && step.fb !== undefined) points.push({ name: 'B · конец отрезка', x: step.b, y: step.fb, layer });
    if (step.previousX !== undefined && step.previousFx !== undefined) {
      points.push({ name: 'xₙ · точка касания', x: step.previousX, y: step.previousFx, layer });
    }
    const label = mode === 'newton' ? 'xₙ₊₁' : mode === 'bisection' ? 'c' : 'xₖ';
    points.push({ name: label + ' · на оси x', x: step.x, y: 0, layer });
    points.push({ name: label + ' · на кривой', x: step.x, y: step.fx, layer });
  }
  points.push({ name: 'Корень · на оси x', x: result.root, y: 0, layer: result.iterations ? '0, ' + result.iterations : '0' });
  return <details className="mera-graph-points">
    <summary>Координаты точек</summary>
    <div><table><caption>{step ? 'Точки шага ' + step.k : 'Точный корень'}</caption>
      <thead><tr><th scope="col">Точка</th><th scope="col">x</th><th scope="col">{spatial ? 'Высота' : 'y'}</th>{spatial && <th scope="col">Слой k</th>}</tr></thead>
      <tbody>{points.map(p => <tr key={p.name}><th scope="row">{p.name}</th><td>{formatter.format(p.x)}</td><td>{formatter.format(p.y)}</td>{spatial && <td>{p.layer}</td>}</tr>)}</tbody>
    </table></div>
  </details>;
}
