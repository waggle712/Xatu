import { describe, expect, it } from 'vitest';
import { expectStatus } from '../lib/http.ts';
import {
  freshLimits,
  placeOrder,
  prepareCart,
  liveProduct,
  openShop,
  paidOrder,
  person,
  sql,
  unbalancedLedgerTransactions,
} from '../lib/world.ts';

describe('01 Last unit bought concurrently', () => {
  it('20 buyers check out the last unit at the same moment: one order, 19 told it is gone', async () => {
    const shop = await openShop();
    const product = await liveProduct(shop, { stock: 1 });
    const buyers = [];
    for (let i = 0; i < 20; i++) {
      const buyer = await person();
      buyers.push({ buyer, slot: await prepareCart(buyer, product, 1) });
    }
    freshLimits();

    const results = await Promise.all(
      buyers.map((b) => placeOrder(b.buyer, product.pricePaise, b.slot)),
    );
    const created = results.filter((r) => r.status === 201);
    const refused = results.filter((r) => r.status !== 201);
    expect(created).toHaveLength(1);
    expect(refused.map((r) => r.status)).toEqual(Array(19).fill(409));
    for (const r of refused) expect(r.body.error.code).toBe('out_of_stock');

    // Exactly one unit is held and the shelf shows none left.
    const [held] = await sql<{ n: string }>(
      `SELECT COALESCE(SUM(quantity), 0)::text AS n FROM inventory_reservations
        WHERE variant_id = $1 AND status = 'active'`,
      [product.variantId],
    );
    expect(held!.n).toBe('1');
  });

  it('once that order is paid, the stock is 0 and a later buyer is still refused', async () => {
    const shop = await openShop();
    const product = await liveProduct(shop, { stock: 1 });
    await paidOrder(product, 1);
    const [variant] = await sql<{ stock: number }>(
      'SELECT stock FROM product_variants WHERE id = $1',
      [product.variantId],
    );
    expect(variant!.stock).toBe(0);
    // A later buyer sees it in the bag as sold out, and checkout is refused.
    const lateBuyer = await person();
    await expectStatus(200, 'PUT', `/cart/items/${product.variantId}`, {
      token: lateBuyer.token,
      body: { quantity: 1 },
    });
    const cart = await expectStatus(200, 'GET', '/cart', { token: lateBuyer.token });
    expect(cart.lines[0]).toMatchObject({ available: 0, problem: 'not_enough_stock' });
    expect(cart.pickupSlots).toEqual([]);
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString();
    const late = await placeOrder(lateBuyer, product.pricePaise, tomorrow);
    expect(late.status).toBe(409);
    expect(late.body.error.code).toBe('out_of_stock');
    expect(await unbalancedLedgerTransactions()).toEqual([]);
  });
});
