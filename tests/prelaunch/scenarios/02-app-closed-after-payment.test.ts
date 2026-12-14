import { describe, expect, it } from 'vitest';
import { expectStatus } from '../lib/http.ts';
import {
  liveProduct,
  openShop,
  payAtRazorpay,
  sql,
  startPayment,
  unpaidOrder,
  waitForOrderStatus,
} from '../lib/world.ts';

describe('02 App closed after payment', () => {
  it('the buyer pays and the app is killed: the webhook alone places the order; the app sees it later', async () => {
    const shop = await openShop();
    const product = await liveProduct(shop, { stock: 3 });
    const order = await unpaidOrder(product, 2);
    const providerOrderId = await startPayment(order);

    // The buyer pays in the Razorpay sheet, then the phone dies: the app never calls back.
    await payAtRazorpay(providerOrderId);

    // Nothing from the app; the server finishes the job on its own.
    await waitForOrderStatus(order, 'placed');
    const [payment] = await sql<{ status: string; verified_by: string }>(
      'SELECT status, verified_by FROM payments WHERE order_id = $1',
      [order.orderId],
    );
    expect(payment).toMatchObject({ status: 'verified', verified_by: 'webhook' });

    // The maker has it, and the stock was taken.
    const sellerOrders = await expectStatus(200, 'GET', '/seller/orders', { token: shop.token });
    expect(JSON.stringify(sellerOrders)).toContain(order.orderId);
    const [variant] = await sql<{ stock: number }>(
      'SELECT stock FROM product_variants WHERE id = $1',
      [product.variantId],
    );
    expect(variant!.stock).toBe(1);

    // Later the buyer opens the app again: the order and payment show as paid.
    const { payment: view } = await expectStatus(200, 'GET', `/orders/${order.orderId}/payment`, {
      token: order.buyer.token,
    });
    expect(view).toMatchObject({ status: 'verified', amountPaise: order.totalPaise });
  });
});
