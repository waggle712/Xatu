import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpRazorpayClient, RazorpayError } from './razorpay.client.js';
import { refundRetryDelayMs, shouldAlertStuckRefund } from './refund-retry.js';

const MIN = 60_000;

describe('refund retries', () => {
  it('waits 1, 2, 4 … minutes, then every 6 hours, for as long as it takes', () => {
    expect([1, 2, 3, 5, 9].map((n) => refundRetryDelayMs(n) / MIN)).toEqual([1, 2, 4, 16, 256]);
    for (const n of [10, 11, 40, 5_000]) expect(refundRetryDelayMs(n)).toBe(360 * MIN);
    // Never tried (or a bad count): at most the first gap.
    expect(refundRetryDelayMs(0)).toBe(1 * MIN);
  });

  it('alerts after about a quarter of an hour, then once a day', () => {
    const alerts = Array.from({ length: 21 }, (_, i) => i).filter(shouldAlertStuckRefund);
    expect(alerts).toEqual([5, 12, 16, 20]);
  });
});

describe('Razorpay errors', () => {
  afterEach(() => vi.unstubAllGlobals());

  const refund = () =>
    new HttpRazorpayClient().createRefund({
      paymentId: 'pay_x',
      amountPaise: 15_000,
      receipt: 'r1',
      notes: {},
    });

  it("keeps Razorpay's own code and reason", async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json(
          { error: { code: 'BAD_REQUEST_ERROR', description: 'Not enough balance.' } },
          { status: 400 },
        ),
      ),
    );
    const err = await refund().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RazorpayError);
    expect(err).toMatchObject({ status: 400, code: 'BAD_REQUEST_ERROR' });
    expect(String(err)).toContain('400 BAD_REQUEST_ERROR: Not enough balance.');
  });

  it('still reports the status when the answer is not JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('<html>', { status: 502 })),
    );
    await expect(refund()).rejects.toMatchObject({ status: 502, code: null });
  });
});

describe('Razorpay refund list', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('asks for all of a payment’s refunds: Razorpay sends only the last 10 unless told', async () => {
    const fetched = vi.fn(async (_url: string) => Response.json({ items: [] }));
    vi.stubGlobal('fetch', fetched);
    await new HttpRazorpayClient().fetchPaymentRefunds('pay_x');
    expect(fetched.mock.calls[0]![0]).toMatch(/\/v1\/payments\/pay_x\/refunds\?count=100$/);
  });
});
