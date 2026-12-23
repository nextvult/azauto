/** Brauzer qiymatini (ISO) ilova formatiga: `2026-12-23` → `23.12.2026`, `09:00` → `09:00`. */
export function formatDateInputValue(type: string, v: string): string {
  if (!v) return '';
  const [date = '', time = ''] = type === 'time' ? ['', v] : v.split('T');
  const [y, m, d] = date.split('-');
  const datePart = type === 'month' ? `${m}.${y}` : date ? `${d}.${m}.${y}` : '';
  const timePart = time.slice(0, 5);
  return [datePart, timePart].filter(Boolean).join(' ');
}
