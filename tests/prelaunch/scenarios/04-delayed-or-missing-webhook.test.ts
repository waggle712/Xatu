import { describe, expect, it } from 'vitest';
import { sleep } from '../lib/http.ts';
import {
  fake,
  liveProduct,
  openShop,
  orderStatus,
  payAtRazorpay,
  sql,
  startPayment,
  unpaidOrder,
  waitForOrderStatus,
} from '../lib/world.ts';

describe('04 Delayed or missing webhook', () => {
  it('paid but the webhook never comes: the server asks Razorpay itself and places the order', async () => {
    const shop = await openShop();
    const product = await liveProduct(shop, { stock: 2 });
    const order = await unpaidOrder(product, 1);
    const providerOrderId = await startPayment(order);

    const paid = await payAtRazorpay(providerOrderId, { times: 0 });
    // Still waiting: nothing has told us yet, and the app's word is never enough.
    await sleep(5_000);
    expect(await orderStatus(order)).toBe('awaiting_payment');

    // The poller runs every minute and gives the webhook 2 minutes before fetching.
    await waitForOrderStatus(order, 'placed', 4 * 60_000);
    const [payment] = await sql<{ status: string; verified_by: string }>(
      'SELECT status, verified_by FROM payments WHERE order_id = $1',
      [order.orderId],
    );
    expect(payment!.status).toBe('verified');
    expect(payment!.verified_by).not.toBe('webhook');

    // The webhook finally turns up, late: accepted, and nothing changes.
    const late = await fake<{ status: number }>('POST', '/_fake/webhook', {
      paymentId: paid.payment.id,
    });
    expect(late.status).toBe(200);
    await sleep(5_000);
    expect(await orderStatus(order)).toBe('placed');
    const placed = await sql(
      `SELECT id FROM order_events WHERE order_id = $1 AND to_status = 'placed'`,
      [order.orderId],
    );
    expect(placed).toHaveLength(1);
  });
});
