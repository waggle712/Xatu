const IST = 'Asia/Kolkata';

/** Whole rupees when there are no paise: ₹1,250 or ₹1,250.50. For headline figures and lists. */
export const money = (paise: number) =>
  `₹${(paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: paise % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;

/** Short form for chart axes: ₹950, ₹12K, ₹3.4L. */
export function moneyShort(paise: number): string {
  const r = paise / 100;
  const short = (n: number, unit: string) => `₹${Number(n.toFixed(1))}${unit}`;
  if (r >= 1e7) return short(r / 1e7, 'Cr');
  if (r >= 1e5) return short(r / 1e5, 'L');
  if (r >= 1e3) return short(r / 1e3, 'K');
  return `₹${Math.round(r)}`;
}

export const count = (n: number) => n.toLocaleString('en-IN');

/** "1 order", "3 orders". */
export const plural = (n: number, one: string, many = `${one}s`) =>
  `${count(n)} ${n === 1 ? one : many}`;

/** 23 Dec 2026 */
export const day = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString('en-IN', { timeZone: IST, dateStyle: 'medium' }) : '—';

/** A calendar day already in IST (YYYY-MM-DD), without shifting it. */
export const calendarDay = (d: string, long = false) =>
  new Date(`${d.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-IN', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    ...(long ? { year: 'numeric', weekday: 'short' } : {}),
  });

const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
/** "3 hours ago", "in 2 days"; older than a week shows the date. */
export function ago(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '—';
  const s = (new Date(iso).getTime() - now) / 1000;
  const abs = Math.abs(s);
  if (abs < 60) return 'just now';
  if (abs < 3600) return relative.format(Math.round(s / 60), 'minute');
  if (abs < 86_400) return relative.format(Math.round(s / 3600), 'hour');
  if (abs < 7 * 86_400) return relative.format(Math.round(s / 86_400), 'day');
  return day(iso);
}

/** 0:24 */
export const clock = (ms: number) => {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** 1500 → "15%", 250 → "2.5%". */
export const percent = (bps: number) => `${Number((bps / 100).toFixed(2))}%`;

/** Rupees typed by a person → paise, or null when it isn't an amount above zero. */
export function toPaise(text: string): number | null {
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(text.trim())) return null;
  const paise = Math.round(Number(text) * 100);
  return paise > 0 ? paise : null;
}
