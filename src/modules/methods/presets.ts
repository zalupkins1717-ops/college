import type { Family, Fields } from './catalog';
type Preset = { title: string; fields: Fields };
function system(title: string, text: string): Preset {
  return { title, fields: { system: text, epsilon: '0.0001', maxIterations: '1000' } };
}
const datasets = [
  ['Квадратичная зависимость', '0  1\n1  2\n2  5\n3  10\n4  17'],
  ['Удвоение на каждом шаге', '0  1\n1  2\n2  4\n3  8\n4  16'],
  ['Неравномерные узлы', '0  1\n0.7  3\n2  2\n3.5  4\n4  3.5'],
];
const points = (target: string) => datasets.map(([title, points]) => ({ title, fields: { points, target } }));
export const presets: Record<Family, Preset[]> = {
  systems: [
    system('Исходная система', '4x + y + z = 6\nx + 5y + z = 7\nx + y + 6z = 8'),
    system('Новая правая часть', '4x + y + z = 9\nx + 5y + z = 14\nx + y + 6z = 21'),
    system('Без преобладания', 'x + y + z = 6\nx - y + 2z = 5\n2x - y - z = -3'),
    system('Перестановка строк', '4x + 2y - z = 1\n5x + 3y - 2z = 2\n3x + 2y - 3z = 0'),
    system('Дробный ответ', '3x + y = 1\n4y + z = 1\n5z = 1'),
  ],
  continuity: [
    { title: 'Три корня', fields: { expression: 'x^3 - 3*x', a: '-2.5', b: '2.5', h: '0.25', epsilon: '0.0001' } },
    { title: 'Разрыв между узлами', fields: { expression: '1/(x - 0.3)', a: '-2', b: '2', h: '0.5', epsilon: '0.0001' } },
    { title: 'Граница области определения', fields: { expression: 'sqrt(x) - 1', a: '-2', b: '3', h: '0.25', epsilon: '0.0001' } },
    { title: 'Полюсы тангенса', fields: { expression: 'tan(x)', a: '-4', b: '4', h: '0.2', epsilon: '0.0001' } },
  ],
  interpolation: points('2.5'),
  extrapolation: points('5'),
};
