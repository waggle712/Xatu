import { describe, expect, it } from 'vitest';
import { ago, calendarDay, clock, money, moneyShort, percent, plural, toPaise } from './format';
import { statusLabel } from './labels';

describe('formatting', () => {
  it('shows paise only when there are any', () => {
    expect(money(125_000)).toBe('₹1,250');
    expect(money(125_050)).toBe('₹1,250.50');
    expect(money(12_345_600)).toBe('₹1,23,456');
  });
  it('shortens axis labels the Indian way', () => {
    expect(moneyShort(95_000)).toBe('₹950');
    expect(moneyShort(1_250_000)).toBe('₹12.5K');
    expect(moneyShort(34_000_000)).toBe('₹3.4L');
  });
  it('says how long ago, and the date after a week', () => {
    const now = Date.parse('2026-12-23T10:00:00Z');
    expect(ago('2026-12-23T07:00:00Z', now)).toBe('3 hours ago');
    expect(ago('2026-12-25T10:00:00Z', now)).toBe('in 2 days');
    expect(ago('2026-11-01T10:00:00Z', now)).toBe('1 Nov 2026');
  });
  it('keeps an IST calendar day as it is', () => {
    expect(calendarDay('2026-12-01')).toBe('1 Dec');
  });
  it('writes rates, lengths and counts', () => {
    expect(percent(250)).toBe('2.5%');
    expect(clock(24_400)).toBe('0:24');
    expect(plural(1, 'order')).toBe('1 order');
    expect(plural(3, 'reel')).toBe('3 reels');
  });
  it('reads an amount in rupees, and nothing that is not one', () => {
    expect(toPaise('250')).toBe(25_000);
    expect(toPaise(' 99.5 ')).toBe(9_950);
    expect(toPaise('19.99')).toBe(1_999);
    for (const bad of ['', '0', '-5', '1e3', '12.345', 'abc', '1,000'])
      expect(toPaise(bad)).toBeNull();
  });
  it('has words for a state it does not know', () => {
    expect(statusLabel('order', 'in_dispute')).toEqual({ label: 'In dispute', tone: 'bad' });
    expect(statusLabel('order', 'brand_new_state')).toEqual({
      label: 'Brand new state',
      tone: 'neutral',
    });
  });
});
