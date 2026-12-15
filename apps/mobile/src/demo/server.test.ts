import { DEMO_OTP } from './config';
import { demoCompletePayment, demoRequest } from './server';

jest.useFakeTimers({ advanceTimers: true });

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

describe('demo server checkout', () => {
  it('places an order and marks it placed after a demo payment', async () => {
    await demoRequest('POST', '/auth/session', {
      firebaseIdToken: `dev|+919876543210|${DEMO_OTP}`,
    });
    const feed = (await demoRequest('GET', '/feed', undefined)) as Any;
    const product = (await demoRequest('GET', `/products/${feed.items[0].id}`, undefined)) as Any;
    const variant = product.variants[0];
    await demoRequest('PUT', `/cart/items/${variant.id}`, { quantity: 1 });
    const cart = (await demoRequest('GET', '/cart', undefined)) as Any;
    const order = (await demoRequest('POST', '/orders', {
      fulfilmentMode: 'pickup',
      pickupSlotStart: cart.pickupSlots[0]?.start,
    })) as Any;
    expect(order.status).toBe('awaiting_payment');
    const start = (await demoRequest('POST', `/orders/${order.id}/pay`, undefined)) as Any;
    demoCompletePayment(start.paymentId, true);
    const pay = (await demoRequest('GET', `/payments/${start.paymentId}`, undefined)) as Any;
    expect(pay.status).toBe('verified');
    const after = (await demoRequest('GET', `/orders/${order.id}`, undefined)) as Any;
    expect(after.status).toBe('placed');
  });
});
