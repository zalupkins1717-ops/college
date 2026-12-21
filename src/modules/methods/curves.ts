import { parseNumber } from '../../shared/utils/format';
import { family, type Fields, type CurveMethod } from './catalog';
import { parenthetic, show } from './display';

export type Point = { x: number; y: number };
type Piece = { a: number; b: number; c: number; d: number };
type Model =
  | { kind: 'newton'; table: number[][] }
  | { kind: 'lagrange' }
  | { kind: 'spline'; pieces: Piece[]; second: number[] }
  | { kind: 'linear'; base: Point; slope: number }
  | { kind: 'exponential'; meanX: number; meanLog: number; rate: number };

function checked(n: number) {
  if (!Number.isFinite(n)) throw new Error('Вычисление вышло за числовой диапазон. Проверьте масштаб и расстояния между узлами.');
  return n;
}
export function readPoints(text: string) {
  const lines = text.trim().split(/\r?\n/).filter(line => line.trim());
  if (lines.length < 2 || lines.length > 30) throw new Error('Нужно от 2 до 30 точек, каждая с новой строки.');
  const points = lines.map((line, i) => {
    const pair = line.trim().replaceAll('−', '-').split(/\s*;\s*|\s+/);
    if (pair.length !== 2) throw new Error('Строка ' + (i + 1) + '. Разделите x и y пробелом или точкой с запятой.');
    return { x: parseNumber(pair[0], 'x в строке ' + (i + 1)), y: parseNumber(pair[1], 'y в строке ' + (i + 1)) };
  }).sort((a, b) => a.x - b.x);
  for (let i = 1; i < points.length; i++) {
    if (points[i].x === points[i - 1].x) throw new Error('Координата x = ' + show(points[i].x) + ' повторяется. У каждого узла должен быть свой x.');
  }
  return points;
}

function lagrangeBasis(points: Point[], x: number, i: number) {
  return checked(points.reduce((p, node, j) => i === j ? p : p * ((x - node.x) / (points[i].x - node.x)), 1));
}
function differences(points: Point[]) {
  const table = points.map(p => [p.y]);
  for (let order = 1; order < points.length; order++) {
    for (let i = 0; i + order < points.length; i++) {
      table[i].push(checked((table[i + 1][order - 1] - table[i][order - 1]) / (points[i + order].x - points[i].x)));
    }
  }
  return table;
}

// Natural boundary conditions S''(x0) = S''(xn) = 0. Solve the tridiagonal system.
function spline(points: Point[]): Model {
  const n = points.length;
  const h = points.slice(1).map((p, i) => p.x - points[i].x);
  const slopes = h.map((width, i) => (points[i + 1].y - points[i].y) / width);
  const rhs = Array<number>(n).fill(0), upper = rhs.slice(), second = rhs.slice();
  for (let i = 1; i < n - 1; i++) {
    const pivot = 2 * (h[i - 1] + h[i]) - h[i - 1] * upper[i - 1];
    upper[i] = h[i] / pivot;
    rhs[i] = (6 * (slopes[i] - slopes[i - 1]) - h[i - 1] * rhs[i - 1]) / pivot;
  }
  for (let i = n - 2; i > 0; i--) second[i] = checked(rhs[i] - upper[i] * second[i + 1]);
  const pieces = h.map((width, i) => ({
    a: points[i].y, b: checked(slopes[i] - width * (2 * second[i] + second[i + 1]) / 6),
    c: second[i] / 2, d: checked((second[i + 1] - second[i]) / (6 * width)),
  }));
  return { kind: 'spline', pieces, second };
}
function build(id: CurveMethod, points: Point[], target: number): Model {
  if (id === 'lagrange') return { kind: id };
  if (id === 'spline') return spline(points);
  if (id === 'linear') {
    const [base, end] = target < points[0].x ? points.slice(0, 2) : points.slice(-2);
    return { kind: id, base, slope: checked((end.y - base.y) / (end.x - base.x)) };
  }
  if (id === 'exponential') {
    if (points.some(p => p.y <= 0)) throw new Error('Для экспоненциальной модели все значения y должны быть больше нуля.');
    const meanX = points.reduce((s, p) => s + p.x / points.length, 0);
    const meanLog = points.reduce((s, p) => s + Math.log(p.y) / points.length, 0);
    const covariance = points.reduce((s, p) => s + (p.x - meanX) * (Math.log(p.y) - meanLog), 0);
    const variance = checked(points.reduce((s, p) => s + (p.x - meanX) ** 2, 0));
    return { kind: id, meanX, meanLog, rate: checked(covariance / variance) };
  }
  return { kind: 'newton', table: differences(points) };
}
function pieceIndex(points: Point[], x: number) {
  const end = points.findIndex(p => p.x >= x);
  return end < 0 ? points.length - 2 : Math.max(0, end - 1);
}
export function evaluateCurve({ points, model }: { points: Point[]; model: Model }, x: number) {
  switch (model.kind) {
    case 'lagrange': return checked(points.reduce((s, p, i) => s + p.y * lagrangeBasis(points, x, i), 0));
    case 'newton': {
      const row = model.table[0];
      let p = row[row.length - 1];
      for (let i = row.length - 2; i >= 0; i--) p = row[i] + (x - points[i].x) * p;
      return checked(p);
    }
    case 'spline': {
      const i = pieceIndex(points, x), t = x - points[i].x;
      const { a, b, c, d } = model.pieces[i];
      return checked(a + t * (b + t * (c + t * d)));
    }
    case 'linear': return checked(model.base.y + model.slope * (x - model.base.x));
    case 'exponential': {
      const y = checked(Math.exp(model.meanLog + model.rate * (x - model.meanX)));
      if (y === 0) throw new Error('Прогноз слишком мал для представления числом. Выберите более близкую точку.');
      return y;
    }
  }
}

function explain(points: Point[], model: Model, x: number) {
  const f = (v: number) => parenthetic(show(v));
  const diff = (v: number) => '(' + show(x) + ' − ' + f(v) + ')';
  switch (model.kind) {
    case 'lagrange': {
      const rows = points.map((p, i) => {
        const basis = lagrangeBasis(points, x, i);
        return [i, p.x, p.y, basis, checked(p.y * basis)];
      });
      return { title: 'Вклад каждого узла', formula: 'P(x) = Σ yᵢ · Lᵢ(x)', columns: ['i', 'xᵢ', 'yᵢ', 'Lᵢ(x*)', 'yᵢ · Lᵢ(x*)'], rows,
        calculation: 'P(' + show(x) + ') ≈ ' + rows.map(row => f(row[4])).join(' + '),
        note: 'Для Lᵢ перемножаем (x* − xⱼ)/(xᵢ − xⱼ) по всем j ≠ i. Сумма базисов должна равняться единице.' };
    }
    case 'newton': {
      const coefs = model.table[0];
      let calculation = f(coefs[coefs.length - 1]);
      for (let i = coefs.length - 2; i >= 0; i--) calculation = f(coefs[i]) + ' + ' + diff(points[i].x) + ' · (' + calculation + ')';
      return { title: 'Разделённые разности', formula: 'P(x) = c₀ + c₁(x − x₀) + c₂(x − x₀)(x − x₁) + …',
        columns: ['xᵢ', 'yᵢ', ...points.slice(1).map((_, i) => 'Порядок ' + (i + 1))],
        rows: model.table.map((row, i) => [points[i].x, ...row]), calculation: 'P(' + show(x) + ') ≈ ' + calculation,
        note: 'Вычитаем верхнее значение из нижнего и делим на расстояние между крайними x текущей группы. Коэффициенты берём из первой строки после x₀.' };
    }
    case 'spline': {
      const k = pieceIndex(points, x), { a, b, c, d } = model.pieces[k], t = f(x - points[k].x);
      return { title: 'Коэффициенты сплайна', formula: 'Sᵢ(x) = a + bt + ct² + dt³,   t = x − xᵢ',
        columns: ['От', 'До', 'a', 'b', 'c', 'd', 'S″(xᵢ)'],
        rows: model.pieces.map((p, i) => [points[i].x, points[i + 1].x, p.a, p.b, p.c, p.d, model.second[i]]),
        calculation: 'S(' + show(x) + ') ≈ ' + [show(a), f(b) + ' · ' + t, f(c) + ' · ' + t + '²', f(d) + ' · ' + t + '³'].join(' + '),
        note: 'На концах вторая производная равна нулю. Внутри согласуем значения и две производные. Для x* выбран участок ' + (k + 1) + '.' };
    }
    case 'linear': return { title: 'Продолжение крайнего отрезка', formula: 'y = y₀ + k(x − x₀)',
      columns: ['x₀', 'y₀', 'k', 'x* − x₀'], rows: [[model.base.x, model.base.y, model.slope, x - model.base.x]],
      calculation: 'y ≈ ' + show(model.base.y) + ' + ' + f(model.slope) + ' · ' + diff(model.base.x),
      note: 'Наклон k = Δy/Δx задают две ближайшие к прогнозу точки. Остальные показывают, насколько менялся наклон раньше.' };
    case 'exponential': return { title: 'Линейная модель для ln y', formula: 'y = exp(среднее ln y + k · (x − x̄))',
      columns: ['xᵢ', 'yᵢ', 'ln yᵢ', 'xᵢ − x̄'], rows: points.map(p => [p.x, p.y, Math.log(p.y), p.x - model.meanX]),
      calculation: 'y ≈ exp(' + show(model.meanLog) + ' + ' + f(model.rate) + ' · ' + diff(model.meanX) + ')',
      note: 'Оцениваем наклон прямой методом наименьших квадратов по всем парам (xᵢ, ln yᵢ). Затем возвращаемся к исходному масштабу.' };
  }
}

export function solveCurve(id: CurveMethod, data: Fields) {
  const points = readPoints(data.points ?? '');
  const target = parseNumber(data.target ?? '', 'Искомый x');
  const lo = points[0].x, hi = points[points.length - 1].x;
  const outside = target < lo || target > hi;
  const forecast = family(id) === 'extrapolation';
  if (outside !== forecast) throw new Error('Для ' + (forecast ? 'экстраполяции укажите x* за пределами' : 'интерполяции укажите x* внутри') +
    ' отрезка [' + show(lo) + '; ' + show(hi) + '].');
  const model = build(id, points, target);
  const valueAt = (x: number) => evaluateCurve({ points, model }, x);
  const value = valueAt(target);
  const min = Math.min(lo, target), max = Math.max(hi, target), span = checked(max - min);
  const samples = new Set([target, ...points.map(p => p.x)]);
  for (let i = 1; i < 360; i++) samples.add(min + span * (i / 360));
  const segments = [[...samples].sort((a, b) => a - b).map(x => ({ x, y: valueAt(x) }))];
  const check = points.map(p => [p.x, p.y, valueAt(p.x), checked(p.y - valueAt(p.x))]);
  const deviation = Math.max(...check.map(r => Math.abs(r[3])));
  const warning = forecast ? 'Прогноз зависит от выбранной модели. Чем дальше x* от известных точек, тем выше риск ошибки.' :
    deviation > 1e-8 * Math.max(1, ...points.map(p => Math.abs(p.y))) ? 'Потеря точности в узлах. Проверьте шаг или выберите сплайн.' : '';
  return { kind: 'curve' as const, model, points, target, lo, hi, min, max, forecast, value, check, segments, deviation, warning,
    explanation: explain(points, model, target), summary: 'y(' + show(target) + ') ≈ ' + show(value),
    details: ['Узлов: ' + points.length, 'Отрезок [' + show(lo) + '; ' + show(hi) + ']', forecast ? 'Прогноз' : 'Внутри отрезка'] };
}
export type CurveResult = ReturnType<typeof solveCurve>;
