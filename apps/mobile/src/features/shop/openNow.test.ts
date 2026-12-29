import { clockLabel, closedText, istNow, openState } from './openNow';

const hours = {
  mon: [
    { open: '09:00', close: '13:00' },
    { open: '16:00', close: '20:00' },
  ],
};

describe('a closed shop', () => {
  it('promises an order only while ordering is on', () => {
    expect(closedText({ order: true, ask: true })).toBe('v.store.closedNowOrder');
    expect(closedText({ order: false, ask: true })).toBe('v.store.closedNowAsk');
    expect(closedText({ order: false, ask: false })).toBe('v.store.closedNow');
  });
});

describe('opening hours', () => {
  it('uses Indian time, whatever the phone is set to', () => {
    // Sunday 20:00 UTC is Monday 01:30 in India.
    expect(istNow(new Date('2026-12-27T20:00:00Z'))).toEqual({ day: 'mon', time: '01:30' });
  });

  it('says open until the end of the current range', () => {
    // Monday 10:30 in India.
    expect(openState(hours, new Date('2026-12-28T05:00:00Z'))).toEqual({
      open: true,
      until: '13:00',
    });
  });

  it('is closed in the break, at closing time and on days without hours', () => {
    expect(openState(hours, new Date('2026-12-28T09:00:00Z'))).toEqual({ open: false });
    expect(openState(hours, new Date('2026-12-28T14:30:00Z'))).toEqual({ open: false });
    expect(openState(hours, new Date('2026-12-29T05:00:00Z'))).toEqual({ open: false });
  });

  it('shows a shop time the way every other time is shown', () => {
    expect(clockLabel('14:00', 'en')).toMatch(/^2:00\spm$/i);
    expect(clockLabel('09:30', 'en')).toMatch(/^9:30\sam$/i);
  });

  it('says nothing when the maker has set no hours', () => {
    expect(openState({}, new Date('2026-12-28T05:00:00Z'))).toBeNull();
  });
});
