import { useState } from 'react';
import { Copy, Download } from 'lucide-react';
import type { Fields } from './catalog';
import rational from './rational.ts?raw';
import systems from './systems.ts?raw';
import display from './display.ts?raw';

export function standalone(data: Fields) {
  // Use the same functions as the server. No network imports or browser globals.
  return [
    '// СЛАУ 3 × 3. Запуск в Node.js 22.18+ командой node slau.ts',
    'type Fields = Record<string, string>;',
    "type SystemMethod = 'gauss' | 'jacobi' | 'seidel' | 'compare';",
    display, rational, systems.replace(/^import .+$/gm, ''),
    'const input = ' + JSON.stringify({ system: data.system, epsilon: data.epsilon, maxIterations: data.maxIterations }, null, 2) + ';',
    "const result = solveSystem('compare', input);",
    "console.log('Матрица A', result.matrix.map(row => row.slice(0, 3)));",
    "console.log('Правая часть b', result.matrix.map(row => row[3]));",
    "const printVector = (v: number[] | null) => v?.map(n => show(n)).join('  ') ?? '—';",
    "const metric = (v: number | null) => v === null ? '—' : show(v);",
    "console.log('Проверка', printVector(result.control), 'Запас m', show(result.m));",
    "for (const s of result.solutions) {",
    "  console.log(names[s.method], s.status, s.fractions?.join('  ') ?? printVector(s.vector));",
    "  console.log('Итераций', s.iterations.length ? s.iterations.length - 1 : '—');",
    "  console.log('A·x', printVector(s.product), 'Невязка', metric(s.residual), 'Оценка', metric(s.bound), 'Ошибка', metric(s.actual));",
    "}",
    "console.table(result.precision.map(r => ({ ε: r.eps, Якоби: r.counts[0], Зейдель: r.counts[1] })));",
  ].join('\n');
}

export default function SourcePanel({ data }: { data: Fields }) {
  const [message, setMessage] = useState('');
  const code = standalone(data);
  async function copy() {
    try { await navigator.clipboard.writeText(code); setMessage('Код скопирован'); }
    catch { setMessage('Выделите код в поле ниже и скопируйте его.'); }
  }
  function save() {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([code], { type: 'text/plain;charset=utf-8' }));
    link.download = 'slau.ts';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  }
  return <section className="panel nm-section">
    <h2>Программа на TypeScript</h2>
    <p>В файле уже указаны ваши уравнения, точность и лимит. Чтобы сравнить три метода отдельно от сайта, выполните <code>node slau.ts</code> в Node.js 22.18 или новее.</p>
    <div className="nm-actions">
      <button type="button" className="button button-secondary" onClick={save}><Download size={16}/> Скачать .ts</button>
      <button type="button" className="button button-secondary" onClick={copy}><Copy size={16}/> Скопировать код</button>
      <span role="status">{message}</span>
    </div>
    <details><summary>Посмотреть код</summary><textarea aria-label="Программа на TypeScript" readOnly value={code} spellCheck={false}/></details>
  </section>;
}
