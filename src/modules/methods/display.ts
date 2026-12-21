// Truncate only the displayed digits. Keep all intermediate calculations unchanged.
export function show(n: number, digits = 8): string {
  if (n === 0) return '0';
  if (!Number.isFinite(n)) return '—';
  const raw = Math.abs(n);
  // Remove ulp-sized noise around an exact decimal, e.g. exp(log(16)).
  const decimal = Number(raw.toPrecision(14));
  const value = Math.abs(raw - decimal) <= raw * Number.EPSILON * 8 ? decimal : raw;
  const sign = n < 0 ? '−' : '';
  if (value < 1e-7 || value >= 1e10) {
    const [mantissa, power] = value.toExponential().split('e');
    return sign + Number(mantissa.slice(0, 3)).toString().replace('.', ',') + '×10^' + Number(power).toString().replace('-', '−');
  }
  // Work on the shortest decimal notation to avoid 0.29 * 100 = 28.999...
  const text = value < 1e-6 ? value.toFixed(18) : String(value);
  const [whole, fraction = ''] = text.split('.');
  const first = fraction.search(/[1-9]/);
  const tail = fraction.slice(0, Math.max(digits, whole === '0' ? first + 2 : 0)).replace(/0+$/, '');
  return sign + whole + (tail ? ',' + tail : '');
}
export function parenthetic(text: string) {
  return /^[-−]/.test(text) ? '(' + text + ')' : text;
}
