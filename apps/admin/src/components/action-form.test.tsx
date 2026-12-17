import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiPost = vi.fn();
vi.mock('@/lib/client/api', () => ({
  apiPost: (...a: unknown[]) => apiPost(...a),
  newKey: () => 'k',
}));

import { runAction } from './action-form';

const base = {
  path: 'reels/r/moderation',
  min: 5,
  key: 'k1',
  body: (reason: string) => ({ status: 'held', reason }),
};

describe('runAction with minReason 5', () => {
  beforeEach(() => apiPost.mockReset().mockResolvedValue({ ok: true }));

  it('rejects a reason that is too short after trimming', async () => {
    const out = await runAction({ ...base, reason: '  abc ' });
    expect(out).toEqual({ error: 'Give a reason of at least 5 characters.' });
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('accepts 5 characters and posts { status, reason } with the trimmed reason', async () => {
    const out = await runAction({ ...base, reason: '  abcde ' });
    expect(out).toEqual({ result: { ok: true } });
    expect(apiPost).toHaveBeenCalledWith(
      'reels/r/moderation',
      { status: 'held', reason: 'abcde' },
      'k1',
    );
  });
});
