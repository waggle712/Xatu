import { dayOffset, orderSteps, slotPassed, slotsByDay, timeRange, weekdayTime } from './format';

const ist = (s: string) => new Date(`${s}+05:30`);

describe('fulfilment formatting', () => {
  it('days are counted in India time, not the phone clock', () => {
    const now = ist('2026-11-12T23:30:00');
    expect(dayOffset(ist('2026-11-12T10:00:00'), now)).toBe(0);
    expect(dayOffset(ist('2026-11-13T00:30:00'), now)).toBe(1);
    expect(dayOffset(ist('2026-11-15T10:00:00'), now)).toBe(3);
  });

  it('names the weekday, in the reader’s language, in a message read later', () => {
    const at = ist('2026-12-26T14:35:00');
    expect(weekdayTime(at, 'en')).toMatch(/^Sat, 2:35\spm$/i);
    expect(weekdayTime(at, 'ta')).toMatch(/^சனி, .*2:35/);
  });

  it('groups slots by India day, in order', () => {
    const groups = slotsByDay([
      {
        start: ist('2026-11-13T11:00:00').toISOString(),
        end: ist('2026-11-13T12:00:00').toISOString(),
      },
      {
        start: ist('2026-11-12T16:00:00').toISOString(),
        end: ist('2026-11-12T17:00:00').toISOString(),
      },
      {
        start: ist('2026-11-13T10:00:00').toISOString(),
        end: ist('2026-11-13T11:00:00').toISOString(),
      },
    ]);
    expect(groups.map((g) => [g.day, g.slots.length])).toEqual([
      ['2026-11-12', 1],
      ['2026-11-13', 2],
    ]);
    expect(groups[1]!.slots[0]!.start).toBe(ist('2026-11-13T10:00:00').toISOString());
  });

  it('shows slot times in India time', () => {
    expect(timeRange(ist('2026-11-13T16:00:00'), ist('2026-11-13T17:00:00'), 'en')).toMatch(
      /^4:00\s?pm – 5:00\s?pm$/i,
    );
  });

  const t = (status: string, at = '2026-11-12T10:00:00.000Z') => ({ status, at }) as never;

  it('progress for a paid pickup order waiting for the maker', () => {
    const steps = orderSteps({
      status: 'placed',
      fulfilmentMode: 'pickup',
      timeline: [t('awaiting_payment'), t('placed')],
    });
    expect(steps.map((s) => `${s.key}:${s.state}`)).toEqual([
      'placed:current',
      'accepted:todo',
      'preparing:todo',
      'ready_for_pickup:todo',
      'completed:todo',
    ]);
  });

  it('delivery orders end with "on its way", and completed is done', () => {
    const steps = orderSteps({
      status: 'completed',
      fulfilmentMode: 'local_delivery',
      timeline: [
        'awaiting_payment',
        'placed',
        'accepted',
        'preparing',
        'out_for_delivery',
        'completed',
      ].map((s) => t(s)),
    });
    expect(steps.map((s) => s.key)).toContain('out_for_delivery');
    expect(steps.every((s) => s.state === 'done')).toBe(true);
  });

  it('a cancelled order shows what it reached, then cancelled', () => {
    const steps = orderSteps({
      status: 'cancelled_by_seller',
      fulfilmentMode: 'pickup',
      timeline: [
        t('awaiting_payment'),
        t('placed'),
        t('cancelled_by_seller', '2026-11-12T15:30:00.000Z'),
      ],
    });
    expect(steps.map((s) => `${s.key}:${s.state}`)).toEqual(['placed:done', 'cancelled:current']);
    expect(steps[1]!.at).toBe('2026-11-12T15:30:00.000Z');
  });

  it('a collected order refunded by staff shows Refunded, not Cancelled', () => {
    const timeline = [
      'awaiting_payment',
      'placed',
      'accepted',
      'preparing',
      'ready_for_pickup',
      'completed',
    ].map((x) => t(x));
    const partly = orderSteps({
      status: 'partially_refunded',
      fulfilmentMode: 'pickup',
      timeline: [...timeline, t('partially_refunded', '2026-11-13T10:00:00.000Z')],
    });
    expect(partly.at(-1)).toEqual({
      key: 'partially_refunded',
      at: '2026-11-13T10:00:00.000Z',
      state: 'current',
    });
    expect(partly.some((x) => x.key === 'cancelled')).toBe(false);
    expect(partly.slice(0, -1).every((x) => x.state === 'done')).toBe(true);
  });

  it('unpaid orders have no progress yet', () => {
    expect(
      orderSteps({
        status: 'awaiting_payment',
        fulfilmentMode: 'pickup',
        timeline: [t('awaiting_payment')],
      }),
    ).toEqual([]);
  });

  it('flags a pickup time that passed before handover', () => {
    const slot = { start: '2026-11-12T10:30:00.000Z', end: '2026-11-12T11:30:00.000Z' };
    const now = new Date('2026-11-12T12:00:00.000Z');
    expect(slotPassed({ status: 'accepted', pickupSlot: slot }, now)).toBe(true);
    expect(slotPassed({ status: 'completed', pickupSlot: slot }, now)).toBe(false);
    expect(slotPassed({ status: 'accepted', pickupSlot: null }, now)).toBe(false);
  });
});
