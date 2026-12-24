import { FunctionSquare, List } from 'lucide-react';

export type ExtrapolationInputMode = 'points' | 'function';

interface Props {
  mode: ExtrapolationInputMode;
  onModeChange: (mode: ExtrapolationInputMode) => void;
  expression: string;
  onExpressionChange: (value: string) => void;
  min: string;
  max: string;
  onMinChange: (value: string) => void;
  onMaxChange: (value: string) => void;
  points: string;
  onPointsChange: (value: string) => void;
}

export function FunctionInput({
  mode, onModeChange, expression, onExpressionChange,
  min, max, onMinChange, onMaxChange,
  points, onPointsChange,
}: Props) {
  return (
    <div className="extrapolation-input">
      <div className="extrapolation-mode-switch" role="tablist" aria-label="Способ задания зависимости">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'points'}
          onClick={() => onModeChange('points')}
        >
          <List size={16} /> Точки
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'function'}
          onClick={() => onModeChange('function')}
        >
          <FunctionSquare size={16} /> Функция
        </button>
      </div>

      {mode === 'points' ? (
        <label className="nm-input">Точки (x, y)
          <textarea
            name="points"
            rows={5}
            spellCheck={false}
            value={points}
            onChange={(e) => onPointsChange(e.target.value)}
          />
          <small>От 2 до 30 строк. Разделите координаты пробелом или точкой с запятой.</small>
        </label>
      ) : (
        <div className="extrapolation-function-fields">
          <div className="numeric-field">
            <label htmlFor="extrapolation-expression">Функция f(x)</label>
            <div className="input-wrap">
              <input
                id="extrapolation-expression"
                name="expression"
                type="text"
                spellCheck={false}
                autoComplete="off"
                autoCapitalize="none"
                className="numerical-expression"
                value={expression}
                onChange={(e) => onExpressionChange(e.target.value)}
              />
            </div>
          </div>
          <div className="fields-grid numerical-coordinates">
            <div className="numeric-field">
              <label htmlFor="extrapolation-min">Начало интервала x</label>
              <input
                id="extrapolation-min"
                type="text"
                inputMode="decimal"
                value={min}
                onChange={(e) => onMinChange(e.target.value)}
              />
            </div>
            <div className="numeric-field">
              <label htmlFor="extrapolation-max">Конец интервала x</label>
              <input
                id="extrapolation-max"
                type="text"
                inputMode="decimal"
                value={max}
                onChange={(e) => onMaxChange(e.target.value)}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
