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

describe('demo server trust (prompt 19)', () => {
  async function completedOrder() {
    await demoRequest('POST', '/auth/session', {
      firebaseIdToken: `dev|+919876543211|${DEMO_OTP}`,
    });
    const list = (await demoRequest('GET', '/orders', undefined)) as Any;
    const order = list.items.find((o: Any) => o.status === 'completed');
    const done = order.timeline.find((s: Any) => s.status === 'completed');
    // Pretend it was handed over an hour ago, inside the 48-hour window.
    jest.setSystemTime(new Date(done.at).getTime() + 3600_000);
    return order;
  }

  it('reviews an item once and shows it in the product reviews', async () => {
    const order = await completedOrder();
    const item = order.items[0];
    const before = (await demoRequest(
      'GET',
      `/products/${item.productId}/reviews`,
      undefined,
    )) as Any;
    const review = (await demoRequest('POST', '/reviews', {
      orderItemId: item.id,
      rating: 5,
      body: 'Lovely',
      photoMediaIds: [],
    })) as Any;
    expect(review.rating).toBe(5);
    await expect(
      demoRequest('POST', '/reviews', { orderItemId: item.id, rating: 4, photoMediaIds: [] }),
    ).rejects.toMatchObject({ status: 409 });
    const mine = (await demoRequest('GET', `/me/reviews?items=${item.id}`, undefined)) as Any;
    expect(mine.items[0].orderItemId).toBe(item.id);
    const after = (await demoRequest(
      'GET',
      `/products/${item.productId}/reviews`,
      undefined,
    )) as Any;
    expect(after.summary.count).toBe(before.summary.count + 1);
    expect(after.items[0].id).toBe(review.id);
  });

  it('opens, then withdraws, a dispute on a completed order', async () => {
    const order = await completedOrder();
    await expect(
      demoRequest('GET', `/orders/${order.id}/dispute`, undefined),
    ).rejects.toMatchObject({ status: 404 });
    const d = (await demoRequest('POST', `/orders/${order.id}/dispute`, {
      reason: 'damaged',
      description: 'Arrived cracked at the rim.',
      evidenceMediaIds: [],
    })) as Any;
    expect(d.status).toBe('awaiting_seller');
    expect(((await demoRequest('GET', `/orders/${order.id}`, undefined)) as Any).status).toBe(
      'in_dispute',
    );
    const w = (await demoRequest('POST', `/orders/${order.id}/dispute/withdraw`, {})) as Any;
    expect(w.status).toBe('withdrawn');
    expect(((await demoRequest('GET', `/orders/${order.id}`, undefined)) as Any).status).toBe(
      'completed',
    );
  });

  it('raises a grievance with a ticket and deadlines', async () => {
    await completedOrder();
    const g = (await demoRequest('POST', '/grievances', {
      category: 'other',
      description: 'Something about the app that needs a look.',
    })) as Any;
    expect(g.ticket).toMatch(/^GRV-\d{8}-[A-Z0-9]{5}$/);
    const mine = (await demoRequest('GET', '/me/grievances', undefined)) as Any;
    expect(mine.items[0].id).toBe(g.id);
  });
});

describe('demo server privacy (prompt 21)', () => {
  it('keeps optional consents, lists open orders and schedules deletion', async () => {
    await demoRequest('POST', '/auth/session', {
      firebaseIdToken: `dev|+919876543212|${DEMO_OTP}`,
    });
    const before = (await demoRequest('GET', '/me/consents', undefined)) as Any[];
    expect(before.find((c) => c.purpose === 'whatsapp')?.granted).toBe(false);
    expect(before.find((c) => c.purpose === 'terms')?.granted).toBe(true);

    const after = (await demoRequest('POST', '/me/consents', {
      decisions: [{ purpose: 'whatsapp', granted: true, version: '2026-12-14' }],
    })) as Any[];
    expect(after.find((c) => c.purpose === 'whatsapp')?.granted).toBe(true);

    const status = (await demoRequest('GET', '/me/deletion', undefined)) as Any;
    expect(status.coolingOffDays).toBe(30);
    const scheduled = (await demoRequest('POST', '/me/deletion', {
      firebaseIdToken: 'x',
    })) as Any;
    expect(new Date(scheduled.dueAt).getTime()).toBeGreaterThan(Date.now() + 29 * 86_400_000);
    // Signed out: the demo forgets the person.
    await expect(demoRequest('GET', '/me', undefined)).rejects.toThrow();
  });
});
