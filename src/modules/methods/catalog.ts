export const systems = ['gauss', 'jacobi', 'seidel', 'compare'] as const;
export const interpolation = ['lagrange', 'newton-interpolation', 'spline'] as const;
export const extrapolation = ['linear', 'polynomial', 'exponential'] as const;
export const groups = {
  continuity: ['continuity'],
  systems,
  interpolation,
  extrapolation,
} as const;
export type Family = keyof typeof groups;
export type SystemMethod = typeof systems[number];
export type CurveMethod = typeof interpolation[number] | typeof extrapolation[number];
export type Method = SystemMethod | CurveMethod | 'continuity';
export const methods: Record<Method, string> = {
  continuity: 'Непрерывность и корни', gauss: 'Метод Гаусса', jacobi: 'Метод Якоби', seidel: 'Метод Зейделя',
  compare: 'Сравнение методов СЛАУ', lagrange: 'Метод Лагранжа', 'newton-interpolation': 'Многочлен Ньютона',
  spline: 'Кубический сплайн', linear: 'Линейная экстраполяция', polynomial: 'Полиномиальная экстраполяция',
  exponential: 'Экспоненциальная экстраполяция',
};
export const familyTitles = {
  continuity: 'Непрерывность и корни', systems: 'Системы уравнений', interpolation: 'Интерполяция', extrapolation: 'Экстраполяция',
};
export const isMethod = (value: string): value is Method => Object.hasOwn(methods, value);
export function family(id: Method): Family {
  if (id === 'continuity') return 'continuity';
  if ((systems as readonly string[]).includes(id)) return 'systems';
  return (interpolation as readonly string[]).includes(id) ? 'interpolation' : 'extrapolation';
}
export type Fields = Record<string, string>;
