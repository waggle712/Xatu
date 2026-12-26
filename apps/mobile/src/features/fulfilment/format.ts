import type { OrderStatus } from '@xatu/shared';

const IST = 'Asia/Kolkata';
const ymdIst = new Intl.DateTimeFormat('en-CA', { timeZone: IST });
const locale = (lang: 'ta' | 'en') => (lang === 'ta' ? 'ta-IN' : 'en-IN');

/** Days from today (India time): 0 today, 1 tomorrow. */
export function dayOffset(d: Date, now: Date): number {
  const a = Date.parse(`${ymdIst.format(d)}T00:00:00Z`);
  const b = Date.parse(`${ymdIst.format(now)}T00:00:00Z`);
  return Math.round((a - b) / 86_400_000);
}

/** "Today" / "Tomorrow" (via the given words) or "Fri, 14 Nov". */
export function dayLabel(
  d: Date,
  now: Date,
  lang: 'ta' | 'en',
  words: { today: string; tomorrow: string },
): string {
  const off = dayOffset(d, now);
  if (off === 0) return words.today;
  if (off === 1) return words.tomorrow;
  return d.toLocaleDateString(locale(lang), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: IST,
  });
}

export function timeOf(d: Date, lang: 'ta' | 'en'): string {
  return d.toLocaleTimeString(locale(lang), { hour: 'numeric', minute: '2-digit', timeZone: IST });
}

/** "Sat, 2:35 pm": for a message that may be read on another day, so never "today". */
export function weekdayTime(d: Date, lang: 'ta' | 'en'): string {
  const day = d.toLocaleDateString(locale(lang), { weekday: 'short', timeZone: IST });
  return `${day}, ${timeOf(d, lang)}`;
}

/** "4:00 pm – 5:00 pm" in India time. */
export function timeRange(start: Date, end: Date, lang: 'ta' | 'en'): string {
  return `${timeOf(start, lang)} – ${timeOf(end, lang)}`;
}

export interface Slot {
  start: string;
  end: string;
}

/** Slots grouped by India day, in order. */
export function slotsByDay(slots: Slot[]): { day: string; slots: Slot[] }[] {
  const groups: { day: string; slots: Slot[] }[] = [];
  for (const s of [...slots].sort((a, b) => a.start.localeCompare(b.start))) {
    const day = ymdIst.format(new Date(s.start));
    const last = groups[groups.length - 1];
    if (last?.day === day) last.slots.push(s);
    else groups.push({ day, slots: [s] });
  }
  return groups;
}

export type StepKey =
  | 'placed'
  | 'accepted'
  | 'preparing'
  | 'ready_for_pickup'
  | 'out_for_delivery'
  | 'completed'
  | 'cancelled'
  | 'refunded'
  | 'partially_refunded';
export interface Step {
  key: StepKey;
  at: string | null;
  state: 'done' | 'current' | 'todo';
}

const CLOSED: OrderStatus[] = [
  'cancelled_by_buyer',
  'cancelled_by_seller',
  'refunded',
  'partially_refunded',
];

/**
 * The progress list on an order (the Order design): paid → accepted → being made → ready (or
 * on its way) → done. A cancelled order shows the steps it reached, then "Cancelled". Unpaid
 * orders have no steps yet.
 */
export function orderSteps(order: {
  status: OrderStatus;
  fulfilmentMode: 'pickup' | 'local_delivery';
  timeline: { status: OrderStatus; at: string }[];
}): Step[] {
  const at = new Map<string, string>();
  for (const t of order.timeline) if (!at.has(t.status)) at.set(t.status, t.at);
  if (!at.has('placed')) return [];
  const flow: StepKey[] = [
    'placed',
    'accepted',
    'preparing',
    order.fulfilmentMode === 'pickup' ? 'ready_for_pickup' : 'out_for_delivery',
    'completed',
  ];
  // Collected, then refunded in full or in part by staff: not a cancelled order.
  if (
    (order.status === 'refunded' || order.status === 'partially_refunded') &&
    at.has('completed')
  ) {
    const refundedAt =
      [...order.timeline].reverse().find((t) => t.status === order.status)?.at ?? null;
    return [
      ...flow
        .filter((k) => at.has(k))
        .map((k) => ({ key: k, at: at.get(k)!, state: 'done' as const })),
      { key: order.status, at: refundedAt, state: 'current' as const },
    ];
  }
  if (CLOSED.includes(order.status)) {
    const closedAt =
      [...order.timeline].reverse().find((t) => CLOSED.includes(t.status))?.at ?? null;
    return [
      ...flow
        .filter((k) => at.has(k))
        .map((k) => ({ key: k, at: at.get(k)!, state: 'done' as const })),
      { key: 'cancelled', at: closedAt, state: 'current' },
    ];
  }
  const current = flow.indexOf(order.status as StepKey);
  return flow.map((key, i) => ({
    key,
    at: at.get(key) ?? null,
    state:
      current < 0
        ? at.has(key)
          ? 'done'
          : 'todo'
        : i < current || (i === current && key === 'completed')
          ? 'done'
          : i === current
            ? 'current'
            : 'todo',
  }));
}

/** The pickup time is over but the order isn't handed over yet (e.g. a payment that came late). */
export function slotPassed(
  order: { status: OrderStatus; pickupSlot: Slot | null },
  now = new Date(),
): boolean {
  return (
    !!order.pickupSlot &&
    ['placed', 'accepted', 'preparing', 'ready_for_pickup'].includes(order.status) &&
    new Date(order.pickupSlot.end).getTime() < now.getTime()
  );
}
