import { refundState } from './refund';

const order = (status: string, placed = true) =>
  ({
    status,
    timeline: placed ? [{ status: 'placed', at: '2026-12-23T00:33:11.000Z' }] : [],
  }) as Parameters<typeof refundState>[0];
const payment = (status: string) => ({ status }) as Parameters<typeof refundState>[1];

describe('refundState', () => {
  it('says the money is coming back as soon as a paid order is cancelled', () => {
    // The server marks the payment a moment after the order.
    expect(refundState(order('cancelled_by_buyer'), payment('verified'))).toBe('coming');
    expect(refundState(order('cancelled_by_seller'), payment('refund_pending'))).toBe('coming');
  });

  it('follows the payment once the refund is done', () => {
    expect(refundState(order('cancelled_by_buyer'), payment('refunded'))).toBe('refunded');
    expect(refundState(order('partially_refunded'), payment('partially_refunded'))).toBe('partly');
  });

  it('promises nothing when no money is coming back', () => {
    expect(refundState(order('placed'), payment('verified'))).toBeNull();
    expect(refundState(order('cancelled_by_buyer', false), payment('expired'))).toBeNull();
    expect(refundState(order('cancelled_by_buyer', false), null)).toBeNull();
    expect(refundState(order('cancelled_by_buyer'), undefined)).toBeNull();
  });

  it('a late payment on an expired order is coming back too', () => {
    expect(refundState(order('expired', false), payment('refund_pending'))).toBe('coming');
  });
});
