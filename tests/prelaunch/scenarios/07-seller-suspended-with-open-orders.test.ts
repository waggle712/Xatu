import { describe, expect, it } from 'vitest';
import { call, expectStatus, waitFor } from '../lib/http.ts';
import {
  checkout,
  fakeState,
  liveProduct,
  makerAct,
  openShop,
  paidOrder,
  person,
  sql,
  staff,
  unbalancedLedgerTransactions,
  waitForOrderStatus,
} from '../lib/world.ts';

describe('07 Seller suspended with open orders', () => {
  it('staff suspend a maker: shop hidden and payouts held at once; each open order refunded or finished as chosen', async () => {
    const shop = await openShop();
    const product = await liveProduct(shop, { stock: 6 });
    const toRefund = await paidOrder(product, 1);
    const toComplete = await paidOrder(product, 1);
    expect((await makerAct(shop, toComplete.orderId, 'accept')).status).toBe(200);
    const byDefault = await paidOrder(product, 1);

    const open = await expectStatus(200, 'GET', `/admin/sellers/${shop.shopId}/open-orders`, {
      token: staff().ops.console,
    });
    expect(JSON.stringify(open)).toContain(toRefund.orderId);

    // Ops can look but only admins suspend.
    const opsTry = await call('POST', `/admin/sellers/${shop.shopId}/suspend`, {
      token: staff().ops.console,
      idem: true,
      body: { reason: 'Selling counterfeit goods', orders: [] },
    });
    expect(opsTry.status).toBe(403);

    await expectStatus(201, 'POST', `/admin/sellers/${shop.shopId}/suspend`, {
      token: staff().admin.console,
      idem: true,
      body: {
        reason: 'Selling counterfeit goods, reported by 3 buyers',
        orders: [
          { orderId: toRefund.orderId, action: 'refund' },
          { orderId: toComplete.orderId, action: 'complete' },
        ],
      },
    });

    // Hidden at once: no shop page, no product, no new orders.
    expect((await call('GET', `/shops/${shop.handle}`)).status).toBe(404);
    expect((await call('GET', `/products/${product.id}`)).status).toBe(404);
    const blocked = await checkout(await person(), product, 1).catch(() => ({ status: 409 }));
    expect(blocked.status).toBeGreaterThanOrEqual(400);
    const [seller] = await sql<{ status: string; payouts_held_at: Date | null }>(
      'SELECT status, payouts_held_at FROM seller_profiles WHERE id = $1',
      [shop.shopId],
    );
    expect(seller!.status).toBe('suspended');
    expect(seller!.payouts_held_at).not.toBeNull();

    // Refunded in full: the one chosen, and the one not listed (the default).
    for (const o of [toRefund, byDefault]) {
      await waitForOrderStatus(o, 'cancelled_by_seller', 60_000);
      await waitFor(
        `the refund of ${o.orderId}`,
        async () =>
          ((await fakeState()).refunds[o.paymentId] ?? []).some(
            (r) => r.amount === o.totalPaise && r.status === 'processed',
          ),
        60_000,
      );
    }
    // Let it complete: the maker can still hand it over (it was already accepted).
    for (const step of ['preparing', 'ready']) {
      expect((await makerAct(shop, toComplete.orderId, step)).status).toBe(200);
    }
    const { pickupCode } = await expectStatus(200, 'GET', `/orders/${toComplete.orderId}`, {
      token: toComplete.buyer.token,
    });
    const done = await makerAct(shop, toComplete.orderId, 'complete', { code: pickupCode });
    expect(done.status).toBe(200);
    await waitForOrderStatus(toComplete, 'completed');
    expect((await fakeState()).refunds[toComplete.paymentId] ?? []).toEqual([]);

    // Audited: the suspension and each order decision, with the reason.
    const audit = await expectStatus(200, 'GET', `/admin/audit?targetId=${shop.shopId}`, {
      token: staff().admin.console,
    });
    expect(JSON.stringify(audit)).toContain('seller.suspend');
    expect(JSON.stringify(audit)).toContain('Selling counterfeit goods');
    expect(await unbalancedLedgerTransactions()).toEqual([]);
  });
});
