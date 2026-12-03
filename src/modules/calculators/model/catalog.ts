import { RectangleHorizontal, CircleDot, ArrowDownWideNarrow, Calculator, Minus } from 'lucide-react';
import { calculatorDefinitions } from './definitions';

export * from './definitions';

const icons = { area: RectangleHorizontal, errors: CircleDot, rounding: ArrowDownWideNarrow, operations: Calculator, cancellation: Minus };
export const calculators = calculatorDefinitions.map(item => ({ ...item, icon: icons[item.id] }));
