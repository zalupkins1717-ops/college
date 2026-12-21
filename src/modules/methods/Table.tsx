import { useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface Props {
  title: string;
  headers: string[];
  rows: ReactNode[][];
  highlight?: number;
}
export function Table({ title, headers, rows, highlight }: Props) {
  const size = 100;
  const [offset, setOffset] = useState(0);
  const start = offset < rows.length ? offset : 0;
  return <>
    <div className="nm-scroll" role="region" aria-label={title} tabIndex={0}>
      <table><caption className="sr-only">{title}</caption>
        <thead><tr>{headers.map((header, i) => <th scope="col" key={i}>{header}</th>)}</tr></thead>
        <tbody>{rows.slice(start, start + size).map((row, i) => <tr key={start + i} className={highlight === start + i ? 'nm-highlight' : ''}>
          {headers.map((_, j) => <td key={j}>{row[j] ?? ''}</td>)}
        </tr>)}</tbody>
      </table>
    </div>
    {rows.length > size && <div className="nm-pager">
      <button type="button" disabled={!start} onClick={() => setOffset(start - size)} aria-label="Предыдущие строки"><ChevronLeft size={17}/></button>
      {start + 1}–{Math.min(rows.length, start + size)} из {rows.length}
      <button type="button" disabled={start + size >= rows.length} onClick={() => setOffset(start + size)} aria-label="Следующие строки"><ChevronRight size={17}/></button>
      <button type="button" onClick={() => setOffset(start ? 0 : Math.floor((rows.length - 1) / size) * size)}>{start ? 'К началу' : 'К концу'}</button>
    </div>}
  </>;
}
