/** Local business dates stay consistent between the calendar and purchase reports. */
export function purchaseDateKey(value: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? value : '';
  }
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function purchaseMatchesRange(value: string, start: string, end: string): boolean {
  const key = purchaseDateKey(value);
  return Boolean(key) && (!start || key >= start) && (!end || key <= end);
}

export function purchaseCalendarIndex(purchases: { date: string; quantity: number }[]) {
  const dates = new Map<string, { entries: number; quantity: number }>();
  for (const purchase of purchases) {
    const key = purchaseDateKey(purchase.date);
    if (!key) continue;
    const current = dates.get(key) ?? { entries: 0, quantity: 0 };
    dates.set(key, { entries: current.entries + 1, quantity: current.quantity + (Number(purchase.quantity) || 0) });
  }
  const months = [...new Set([...dates.keys()].map(key => key.slice(0, 7)))].sort();
  const years = [...new Set(months.map(key => key.slice(0, 4)))].sort().reverse();
  return { dates, months, years };
}

export function purchaseMonthDays(monthKey: string) {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return { offset: 0, days: [] as string[] };
  const [year, month] = monthKey.split('-').map(Number);
  if (month < 1 || month > 12) return { offset: 0, days: [] as string[] };
  const offset = new Date(year, month - 1, 1).getDay();
  const count = new Date(year, month, 0).getDate();
  return { offset, days: Array.from({ length: count }, (_, i) => `${monthKey}-${String(i + 1).padStart(2, '0')}`) };
}
