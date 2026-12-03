import { describe, expect, it } from 'vitest';
import { transformPlot, type Viewport } from './plotViewport';

const bounds = {left:60,right:460,top:40,bottom:240};
const view: Viewport = {x:[-5,15],y:[-3,7]};
const at = (v:Viewport,p:{x:number;y:number}) => [
  v.x[0] + (p.x-60)/400*(v.x[1]-v.x[0]),
  v.y[0] + (240-p.y)/200*(v.y[1]-v.y[0]),
];
describe('масштабирование плоскости', () => {
  it('сохраняет обе координаты под курсором', () => {
    const p={x:390,y:70}, changed=transformPlot(view,bounds,2,p);
    expect(at(changed,p)[0]).toBeCloseTo(at(view,p)[0],12);
    expect(at(changed,p)[1]).toBeCloseTo(at(view,p)[1],12);
    expect(changed.x[1]-changed.x[0]).toBe(10);
  });
  it('переносит центр движения пальцев на новое место при щипке и перемещении', () => {
    const a={x:215,y:113},b={x:237,y:124};
    for (const factor of [1,1.3,.7]) {
      const expected=at(view,a), actual=at(transformPlot(view,bounds,factor,a,b),b);
      expect(actual[0]).toBeCloseTo(expected[0],12); expect(actual[1]).toBeCloseTo(expected[1],12);
    }
  });
  it('ограничивает масштаб точностью представления входных значений', () => {
    const p={x:215,y:113};
    expect(transformPlot(view,bounds,Infinity,p)).toBe(view);
    expect(transformPlot(view,bounds,Number.MAX_VALUE,p)).toBe(view);
  });
});

