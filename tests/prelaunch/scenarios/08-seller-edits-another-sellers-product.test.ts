import { describe, expect, it } from 'vitest';
import { call, expectStatus } from '../lib/http.ts';
import { liveProduct, openShop, paidOrder } from '../lib/world.ts';

describe("08 Seller edits another seller's product (403)", () => {
  it('every product, stock, shop and order route refuses another maker with 403 and changes nothing', async () => {
    const a = await openShop();
    const b = await openShop();
    const product = await liveProduct(a, { stock: 7 });
    const order = await paidOrder(product, 1);

    const p = `/seller/products/${product.id}`;
    const attempts: [string, string, unknown][] = [
      ['GET', p, undefined],
      ['PATCH', p, { title: 'Mine now' }],
      ['PUT', `${p}/photos`, { mediaIds: [] }],
      ['POST', `${p}/variants/${product.variantId}/stock`, { stock: 0, stockBefore: 6 }],
      ['POST', `${p}/publish`, undefined],
      ['POST', `${p}/pause`, undefined],
      ['POST', `${p}/resume`, undefined],
      ['POST', `${p}/archive`, undefined],
      ['POST', `${p}/restore`, undefined],
      ['PATCH', `/sellers/${a.shopId}`, { businessName: 'Taken over' }],
      ['POST', `/sellers/${a.shopId}/pause`, undefined],
    ];
    for (const [method, path, body] of attempts) {
      const res = await call(method, path, { token: b.token, body, idem: true });
      expect(`${method} ${path} → ${res.status}`).toBe(`${method} ${path} → 403`);
      expect(res.body.error.code).toBe('forbidden');
    }
    // Another maker's order: not visible, not actionable.
    for (const action of ['accept', 'reject', 'cancel']) {
      const res = await call('POST', `/seller/orders/${order.orderId}/${action}`, {
        token: b.token,
        idem: true,
        body: action === 'accept' ? {} : { reason: 'other' },
      });
      expect([403, 404]).toContain(res.status);
    }

    const after = await expectStatus(200, 'GET', p, { token: a.token });
    expect(after).toMatchObject({ title: 'Terracotta diya set, 6 pieces', status: 'active' });
    expect(after.variants[0].stock).toBe(6);
    const shop = await expectStatus(200, 'GET', `/shops/${a.handle}`);
    expect(shop.businessName).not.toBe('Taken over');
  });
});
