import { describe, expect, it } from 'vitest';
import {
  fakeState,
  handOver,
  liveProduct,
  makerAct,
  openShop,
  paidOrder,
  sql,
  unbalancedLedgerTransactions,
  waitForOrderStatus,
} from '../lib/world.ts';
import { waitFor } from '../lib/http.ts';

async function paymentStatus(orderId: string): Promise<string> {
  const [p] = await sql<{ status: string }>('SELECT status FROM payments WHERE order_id = $1', [
    orderId,
  ]);
  return p!.status;
}

async function stock(variantId: string): Promise<number> {
  const [v] = await sql<{ stock: number }>('SELECT stock FROM product_variants WHERE id = $1', [
    variantId,
  ]);
  return v!.stock;
}

describe('05 Seller cancels', () => {
  it('the maker turns down a new order: full refund through Razorpay, stock back, buyer told', async () => {
    const shop = await openShop();
    const product = await liveProduct(shop, { stock: 4 });
    const order = await paidOrder(product, 2);
    expect(await stock(product.variantId)).toBe(2);

    const res = await makerAct(shop, order.orderId, 'reject', { reason: 'out_of_stock' });
    expect(res.status).toBe(200);
    await waitForOrderStatus(order, 'cancelled_by_seller');
    await waitFor(
      'the refund to finish',
      async () => (await paymentStatus(order.orderId)) === 'refunded',
      60_000,
    );

    const refunds = (await fakeState()).refunds[order.paymentId] ?? [];
    expect(refunds.map((r) => r.amount)).toEqual([order.totalPaise]);
    expect(await stock(product.variantId)).toBe(4);
    const inbox = await sql<{ template: string }>(
      'SELECT template FROM notifications WHERE user_id = $1 AND order_id = $2',
      [order.buyer.userId, order.orderId],
    );
    expect(inbox.length).toBeGreaterThan(0);
    expect(await unbalancedLedgerTransactions()).toEqual([]);
  });

  it('the maker accepts, then cannot make it after all: full refund', async () => {
    const shop = await openShop();
    const product = await liveProduct(shop, { stock: 3 });
    const order = await paidOrder(product, 1);
    expect((await makerAct(shop, order.orderId, 'accept')).status).toBe(200);
    expect((await makerAct(shop, order.orderId, 'preparing')).status).toBe(200);
    const res = await makerAct(shop, order.orderId, 'cancel', { reason: 'damaged' });
    expect(res.status).toBe(200);
    await waitForOrderStatus(order, 'cancelled_by_seller');
    await waitFor(
      'the refund to finish',
      async () => (await paymentStatus(order.orderId)) === 'refunded',
      60_000,
    );
    const refunds = (await fakeState()).refunds[order.paymentId] ?? [];
    expect(refunds.map((r) => r.amount)).toEqual([order.totalPaise]);
    expect(await unbalancedLedgerTransactions()).toEqual([]);
  });

  it('after handover the maker can no longer cancel (that is a staff refund)', async () => {
    const shop = await openShop();
    const product = await liveProduct(shop, { stock: 2 });
    const order = await paidOrder(product, 1);
    await handOver(shop, order);
    const res = await makerAct(shop, order.orderId, 'cancel', { reason: 'other' });
    expect(res.status).toBe(409);
    expect((await fakeState()).refunds[order.paymentId] ?? []).toEqual([]);
  });
});
