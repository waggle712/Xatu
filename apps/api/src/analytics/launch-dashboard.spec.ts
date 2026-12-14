import { analyticsEvents } from '@xatu/shared';
import { describe, expect, it } from 'vitest';
import { launchInsights, PILOT_FUNNEL, WEEKLY_REPEAT_BUYERS_HOGQL } from './launch-dashboard.js';

describe('pilot launch dashboard (prompt 30)', () => {
  it('uses only events the app and API actually send', () => {
    const used = JSON.stringify(launchInsights()).match(/"event":"([a-z_]+)"/g) ?? [];
    expect(used.length).toBeGreaterThan(0);
    for (const m of used) {
      const name = m.slice(9, -1);
      expect(Object.keys(analyticsEvents)).toContain(name);
    }
    expect(WEEKLY_REPEAT_BUYERS_HOGQL).toContain("event = 'order_paid'");
  });

  it('the funnel runs from sign-up to a delivered order, payment verified by the server', () => {
    expect(PILOT_FUNNEL[0]).toBe('buyer_signed_up');
    expect(PILOT_FUNNEL.at(-1)).toBe('order_delivered');
    expect(PILOT_FUNNEL.indexOf('order_paid')).toBeGreaterThan(
      PILOT_FUNNEL.indexOf('payment_started'),
    );
  });

  it('has the repeat-buyer table and the funnel, with unique names', () => {
    const names = launchInsights().map((i) => i.name);
    expect(names).toContain('Weekly repeat buyers');
    expect(names).toContain('Pilot funnel (14 days)');
    expect(new Set(names).size).toBe(names.length);
  });
});
