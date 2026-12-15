import { opensOn, slotsFor } from './pickup.js';

// Festival pre-orders (prompt 27): pickup only on the item's day.
describe('slotsFor with a pre-order day', () => {
  const now = new Date('2027-01-02T04:30:00Z'); // 10:00 IST, Saturday 2 Jan 2027

  it('offers slots only on that IST day', () => {
    const slots = slotsFor({}, [{ leadTimeDays: 0, availableOn: '2027-01-14' }], now);
    expect(slots.length).toBeGreaterThan(0);
    const days = new Set(
      slots.map((s) => new Date(s.start.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10)),
    );
    expect([...days]).toEqual(['2027-01-14']);
  });

  it('offers nothing for lines on different days, or a day gone by', () => {
    expect(
      slotsFor(
        {},
        [
          { leadTimeDays: 0, availableOn: '2027-01-14' },
          { leadTimeDays: 0, availableOn: '2027-01-15' },
        ],
        now,
      ),
    ).toEqual([]);
    expect(
      slotsFor({}, [{ leadTimeDays: 0, availableOn: '2027-01-14' }, { leadTimeDays: 0 }], now),
    ).toEqual([]);
    expect(slotsFor({}, [{ leadTimeDays: 0, availableOn: '2027-01-01' }], now)).toEqual([]);
  });

  it('knows which days a shop opens', () => {
    const hours = { mon: [{ open: '09:00', close: '17:00' }] };
    expect(opensOn(hours, '2027-01-04')).toBe(true); // Monday
    expect(opensOn(hours, '2027-01-05')).toBe(false);
    expect(opensOn({}, '2027-01-05')).toBe(true); // default hours every day
  });
});
