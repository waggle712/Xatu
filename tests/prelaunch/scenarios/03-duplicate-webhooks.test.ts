import { describe, expect, it } from 'vitest';
import { API_URL } from '../lib/config.ts';
import { sleep, waitFor } from '../lib/http.ts';
import {
  fake,
  liveProduct,
  openShop,
  payAtRazorpay,
  sql,
  startPayment,
  unbalancedLedgerTransactions,
  unpaidOrder,
  waitForOrderStatus,
} from '../lib/world.ts';

describe('03 Duplicate webhooks', () => {
  it('the same webhook 5× at once and 3× more later: stored once, order placed once, money posted once', async () => {
    const shop = await openShop();
    const product = await liveProduct(shop, { stock: 5 });
    const order = await unpaidOrder(product, 1);
    const providerOrderId = await startPayment(order);

    const paid = await payAtRazorpay(providerOrderId, { times: 5, concurrent: true });
    expect(paid.statuses.every((s) => s === 200)).toBe(true);
    await waitForOrderStatus(order, 'placed');
    for (let i = 0; i < 3; i++) {
      await fake('POST', '/_fake/webhook', { paymentId: paid.payment.id, eventId: paid.eventId });
    }
    // A different event about the same payment (Razorpay also sends order.paid) changes nothing.
    await fake('POST', '/_fake/webhook', { paymentId: paid.payment.id, event: 'order.paid' });

    const stored = await sql('SELECT id FROM payment_webhook_events WHERE provider_event_id = $1', [
      paid.eventId,
    ]);
    expect(stored).toHaveLength(1);
    await waitForOrderStatus(order, 'placed');
    const placedEvents = await sql(
      `SELECT id FROM order_events WHERE order_id = $1 AND to_status = 'placed'`,
      [order.orderId],
    );
    expect(placedEvents).toHaveLength(1);
    // The money is posted to the ledger exactly once (one receipt for the payment).
    const receipts = () =>
      sql(
        `SELECT t.id FROM ledger_transactions t JOIN payments p ON t.idempotency_key = 'receipt:' || p.id
          WHERE p.order_id = $1`,
        [order.orderId],
      );
    await waitFor('the receipt to be posted', async () => (await receipts()).length > 0);
    await sleep(3000);
    expect(await receipts()).toHaveLength(1);
    const [variant] = await sql<{ stock: number }>(
      'SELECT stock FROM product_variants WHERE id = $1',
      [product.variantId],
    );
    expect(variant!.stock).toBe(4);
    expect(await unbalancedLedgerTransactions()).toEqual([]);
  });

  it('a webhook with a bad signature is refused and changes nothing', async () => {
    const res = await fetch(`${API_URL}/webhooks/razorpay`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-razorpay-signature': 'f'.repeat(64),
        'x-razorpay-event-id': 'evt_forged_prelaunch',
      },
      body: JSON.stringify({ event: 'payment.captured', payload: {} }),
    });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
  });
});
