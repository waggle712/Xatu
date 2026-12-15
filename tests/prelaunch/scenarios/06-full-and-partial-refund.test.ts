import { describe, expect, it } from 'vitest';
import { call, waitFor } from '../lib/http.ts';
import {
  fakeState,
  handOver,
  liveProduct,
  openShop,
  paidOrder,
  sql,
  staff,
  unbalancedLedgerTransactions,
  waitForOrderStatus,
} from '../lib/world.ts';

async function paymentStatus(orderId: string): Promise<string> {
  const [p] = await sql<{ status: string }>('SELECT status FROM payments WHERE order_id = $1', [
    orderId,
  ]);
  return p!.status;
}

const refund = (token: string, orderId: string, amountPaise: number, reason: string) =>
  call('POST', `/admin/orders/${orderId}/refunds`, {
    token,
    idem: true,
    body: { amountPaise, reason },
  });

describe('06 Full and partial refund', () => {
  it('finance refunds a handed-over order in full: Razorpay, order refunded, ledger balanced', async () => {
    const shop = await openShop();
    const product = await liveProduct(shop, { stock: 3 });
    const order = await paidOrder(product, 2);
    await handOver(shop, order);

    const res = await refund(
      staff().finance.console,
      order.orderId,
      order.totalPaise,
      'Pots arrived broken',
    );
    expect([200, 201]).toContain(res.status);
    await waitForOrderStatus(order, 'refunded', 60_000);
    await waitFor(
      'the payment to be refunded',
      async () => (await paymentStatus(order.orderId)) === 'refunded',
      60_000,
    );
    const refunds = (await fakeState()).refunds[order.paymentId] ?? [];
    expect(refunds.map((r) => r.amount)).toEqual([order.totalPaise]);
    expect(await unbalancedLedgerTransactions()).toEqual([]);
  });

  it('support refunds part of an order; more than what is left is refused', async () => {
    const shop = await openShop();
    const product = await liveProduct(shop, { stock: 3 });
    const order = await paidOrder(product, 2);
    await handOver(shop, order);

    const part = 15_000;
    const res = await refund(staff().support.console, order.orderId, part, 'One lamp was chipped');
    expect([200, 201]).toContain(res.status);
    await waitForOrderStatus(order, 'partially_refunded', 60_000);
    await waitFor(
      'the payment to be partly refunded',
      async () => (await paymentStatus(order.orderId)) === 'partially_refunded',
      60_000,
    );
    const view = await call('GET', `/orders/${order.orderId}/payment`, {
      token: order.buyer.token,
    });
    expect(view.body.payment).toMatchObject({ refundedPaise: part });

    const tooMuch = await refund(
      staff().finance.console,
      order.orderId,
      order.totalPaise - part + 1,
      'Refund the rest and a bit',
    );
    expect(tooMuch.status).toBeGreaterThanOrEqual(400);
    expect(tooMuch.status).toBeLessThan(500);
    const refunds = (await fakeState()).refunds[order.paymentId] ?? [];
    expect(refunds.map((r) => r.amount)).toEqual([part]);
    expect(await unbalancedLedgerTransactions()).toEqual([]);
  });

  it('the maker and the buyer can never issue a staff refund', async () => {
    const shop = await openShop();
    const product = await liveProduct(shop, { stock: 2 });
    const order = await paidOrder(product, 1);
    expect((await refund(shop.token, order.orderId, 100, 'Not allowed')).status).toBe(401);
    expect((await refund(order.buyer.token, order.orderId, 100, 'Not allowed')).status).toBe(401);
  });
});
