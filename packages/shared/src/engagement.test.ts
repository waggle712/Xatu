import { describe, expect, it } from 'vitest';
import { afterQuietHours } from './engagement.ts';

const ist = (iso: string) => new Date(`${iso}+05:30`);

describe('afterQuietHours', () => {
  it('daytime pushes go now', () => {
    const at = ist('2026-12-15T13:00:00');
    expect(afterQuietHours(at)).toEqual(at);
    expect(afterQuietHours(ist('2026-12-15T07:00:00'))).toEqual(ist('2026-12-15T07:00:00'));
  });
  it('9 pm–midnight waits for 7 am tomorrow; midnight–7 am waits for 7 am today', () => {
    expect(afterQuietHours(ist('2026-12-15T21:00:00'))).toEqual(ist('2026-12-16T07:00:00'));
    expect(afterQuietHours(ist('2026-12-15T23:59:00'))).toEqual(ist('2026-12-16T07:00:00'));
    expect(afterQuietHours(ist('2026-12-16T05:30:00'))).toEqual(ist('2026-12-16T07:00:00'));
  });
});
