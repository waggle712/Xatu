import { describe, expect, it } from 'vitest';
import { freshDayStart, istDay, postBatchSchema } from './fresh.ts';

describe('fresh', () => {
  it('istDay: 23:30 IST belongs to that IST day; 00:10 IST to the next', () => {
    // 2026-12-15 23:30 IST = 18:00Z
    const late = istDay(new Date('2026-12-15T18:00:00Z'));
    expect(late.start.toISOString()).toBe('2026-12-14T18:30:00.000Z');
    expect(late.end.toISOString()).toBe('2026-12-15T18:30:00.000Z');
    const early = istDay(new Date('2026-12-15T18:40:00Z'));
    expect(early.start.toISOString()).toBe('2026-12-15T18:30:00.000Z');
  });

  it('the rail opens at 6 am IST', () => {
    expect(freshDayStart(new Date('2026-12-15T05:00:00Z')).toISOString()).toBe(
      '2026-12-15T00:30:00.000Z',
    );
  });

  it('a batch needs a quantity of 1–500', () => {
    const base = {
      productId: '7d3c1f5e-1a2b-4c3d-8e9f-0a1b2c3d4e5f',
      variantId: '7d3c1f5e-1a2b-4c3d-8e9f-0a1b2c3d4e50',
      mediaId: '7d3c1f5e-1a2b-4c3d-8e9f-0a1b2c3d4e51',
      readyAt: '2026-12-15T10:00:00+05:30',
    };
    expect(postBatchSchema.safeParse({ ...base, quantity: 20 }).success).toBe(true);
    expect(postBatchSchema.safeParse({ ...base, quantity: 0 }).success).toBe(false);
    expect(postBatchSchema.safeParse({ ...base, quantity: 501 }).success).toBe(false);
  });
});
