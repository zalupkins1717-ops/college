import { Focus, Minus, Plus, RotateCcw } from 'lucide-react';
import './plotControls.css';

interface Props {
  name: string;
  zoom: (scale: number) => void;
  reset: () => void;
  focusStep?: () => void;
}
export function PlotControls({ name, zoom, reset, focusStep }: Props) {
  return <div className="mera-plot-tools" role="group" aria-label={'Управление графиком ' + name}>
    <button type="button" aria-label={'Уменьшить масштаб ' + name} title="Уменьшить масштаб" onClick={() => zoom(1/1.35)}><Minus size={16}/></button>
    <button type="button" aria-label={'Увеличить масштаб ' + name} title="Увеличить масштаб" onClick={() => zoom(1.35)}><Plus size={16}/></button>
    {focusStep && <button type="button" aria-label="Приблизить текущий шаг" title="Приблизить текущий шаг" onClick={focusStep}><Focus size={16}/></button>}
    <button type="button" aria-label={'Сбросить вид ' + name} title="Исходный вид" onClick={reset}><RotateCcw size={15}/></button>
  </div>;
}

