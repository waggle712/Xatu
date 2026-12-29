import type { OpeningHours, Weekday } from '@xatu/shared';
import { WEEKDAYS } from '@xatu/shared';
import { timeOf } from '../fulfilment/format';

/** The day and time in India, whatever the phone is set to: shops keep Indian hours. */
export function istNow(at: Date = new Date()): { day: Weekday; time: string } {
  const ist = new Date(at.getTime() + 330 * 60_000);
  // WEEKDAYS starts on Monday; getUTCDay() starts on Sunday.
  return {
    day: WEEKDAYS[(ist.getUTCDay() + 6) % 7]!,
    time: ist.toISOString().slice(11, 16),
  };
}

/** A shop's "14:00" as people read it: "2:00 PM", like every other time in the app. */
export function clockLabel(hhmm: string, lang: 'ta' | 'en'): string {
  return timeOf(new Date(`2026-01-01T${hhmm}:00+05:30`), lang);
}

/** A closed shop still takes orders, or questions while ordering is off, or neither. */
export function closedText(can: { order: boolean; ask: boolean }) {
  if (can.order) return 'v.store.closedNowOrder' as const;
  return can.ask ? ('v.store.closedNowAsk' as const) : ('v.store.closedNow' as const);
}

/** Open now (and until when), or closed. Null when the maker has not set any hours. */
export function openState(
  hours: OpeningHours,
  at?: Date,
): { open: true; until: string } | { open: false } | null {
  if (!WEEKDAYS.some((d) => (hours[d] ?? []).length > 0)) return null;
  const { day, time } = istNow(at);
  const now = (hours[day] ?? []).find((r) => r.open <= time && time < r.close);
  return now ? { open: true, until: now.close } : { open: false };
}
