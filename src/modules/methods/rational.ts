// Exact fractions for elementary row operations. The calculation never rounds a pivot.
export type Q = readonly [bigint, bigint];
function gcd(a: bigint, b: bigint): bigint {
  while (b !== 0n) [a, b] = [b, a % b];
  return a < 0n ? -a : a;
}

export function q(a: bigint, b = 1n): Q {
  if (b === 0n) throw new Error('В дроби нельзя делить на ноль.');
  const d = gcd(a, b) * (b < 0n ? -1n : 1n);
  return [a / d, b / d];
}
export const add = ([a, b]: Q, [c, d]: Q) => q(a * d + c * b, b * d);
export const sub = ([a, b]: Q, [c, d]: Q) => q(a * d - c * b, b * d);
export const mul = ([a, b]: Q, [c, d]: Q) => q(a * c, b * d);
export const div = ([a, b]: Q, [c, d]: Q) => q(a * d, b * c);
export const magnitude = ([a, b]: Q): Q => [a < 0n ? -a : a, b];
export const real = ([a, b]: Q) => Number(a) / Number(b);
export function exact([a, b]: Q) {
  if (b === 1n) return String(a);
  let d = b;
  while (d % 2n === 0n) d /= 2n;
  while (d % 5n === 0n) d /= 5n;
  if (d !== 1n) return a + '/' + b;
  const abs = a < 0n ? -a : a;
  let remainder = abs % b, text = (a < 0n ? '-' : '') + String(abs / b) + ',';
  while (remainder) {
    text += String(10n * remainder / b);
    remainder = 10n * remainder % b;
  }
  return text;
}

function readQ(text: string) {
  function decimal(raw: string) {
    if (raw.length > 16) throw new Error('Сократите коэффициент до 16 символов.');
    const [a, b = ''] = raw.split('.');
    return q(BigInt(a + b), 10n ** BigInt(b.length));
  }
  const [a, b] = text.split('/');
  return b === undefined ? decimal(a) : div(decimal(a), decimal(b));
}

function side(text: string, line: number): Q[] {
  const values = [q(0n), q(0n), q(0n), q(0n)];
  const term = /([+-]?)(?:(\d+(?:\.\d*)?|\.\d+)(?:\/(\d+(?:\.\d*)?|\.\d+))?(\*)?)?([xyz]?)/y;
  let pos = 0;
  while (pos < text.length) {
    term.lastIndex = pos;
    const [, sign, number, denominator, star, name] = term.exec(text)!;
    if ((!number && !name) || (pos > 0 && !sign) || (star && !name)) {
      throw new Error('Строка ' + line + '. Используйте линейные слагаемые, например 2x − y + z = 4.');
    }
    const value = readQ((number || '1') + (denominator ? '/' + denominator : ''));
    const index = name ? 'xyz'.indexOf(name) : 3;
    values[index] = sign === '-' ? sub(values[index], value) : add(values[index], value);
    pos = term.lastIndex;
  }
  return values;
}

export function parseSystem(text: string) {
  const lines = text.trim().split(/\r?\n/).filter(line => line.trim());
  if (lines.length !== 3) throw new Error('Запишите три уравнения, каждое с новой строки.');
  return lines.map((line, i) => {
    if (line.length > 160 || /\d\s+\d/.test(line)) throw new Error('Проверьте запись чисел в строке ' + (i + 1) + '.');
    const parts = line.toLowerCase().replace(/\s/g, '').replaceAll(',', '.').replaceAll('−', '-')
      .replace(/[·×]/g, '*').replaceAll('х', 'x').replaceAll('у', 'y').split('=');
    if (parts.length !== 2 || parts.some(p => !p)) throw new Error('В строке ' + (i + 1) + ' нужны две части и один знак равенства.');
    const left = side(parts[0], i + 1), right = side(parts[1], i + 1);
    const row = left.map((v, j) => j === 3 ? sub(right[j], v) : sub(v, right[j]));
    if (row.some(([a, b]) => String(a).length > 30 || String(b).length > 30)) throw new Error('Слишком сложная дробь. Сократите коэффициенты.');
    return row;
  });
}
