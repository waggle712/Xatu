import { describe, expect, it } from 'vitest';
import { call, expectStatus } from '../lib/http.ts';
import { devIdToken, signIn } from '../lib/people.ts';
import { freshLimits, handOver, liveProduct, openShop, paidOrder, sql } from '../lib/world.ts';

describe('10 Account deletion', () => {
  it('blocked while an order is open; then signed out everywhere and old refresh tokens rejected; signing in again cancels', async () => {
    const shop = await openShop();
    const product = await liveProduct(shop, { stock: 3 });
    const order = await paidOrder(product, 1);
    const buyer = order.buyer;
    freshLimits();
    const otherDevice = await signIn(buyer.phone);

    const blocked = await call('POST', '/me/deletion', {
      token: buyer.token,
      body: { firebaseIdToken: devIdToken(buyer.phone) },
    });
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('deletion_blocked');
    expect(JSON.stringify(blocked.body)).toContain('open_orders');

    await handOver(shop, order);
    const ok = await expectStatus(201, 'POST', '/me/deletion', {
      token: buyer.token,
      body: { firebaseIdToken: devIdToken(buyer.phone) },
    });
    const due = new Date(ok.dueAt).getTime();
    expect(due - Date.now()).toBeGreaterThan(29 * 86_400_000);

    // Signed out on every device at once: access and refresh tokens are dead.
    expect((await call('GET', '/me', { token: buyer.token })).status).toBe(401);
    expect((await call('GET', '/me', { token: otherDevice.token })).status).toBe(401);
    for (const refreshToken of [buyer.refreshToken, otherDevice.refreshToken]) {
      const r = await call('POST', '/auth/refresh', { body: { refreshToken } });
      expect(r.status).toBe(401);
    }

    // Signing in again within 30 days cancels the deletion; the old tokens stay dead.
    freshLimits();
    const back = await signIn(buyer.phone);
    const [user] = await sql<{ deletion_requested_at: Date | null }>(
      'SELECT deletion_requested_at FROM users WHERE id = $1',
      [buyer.userId],
    );
    expect(user!.deletion_requested_at).toBeNull();
    expect(
      (await call('POST', '/auth/refresh', { body: { refreshToken: buyer.refreshToken } })).status,
    ).toBe(401);
    expect((await call('GET', '/me', { token: back.token })).status).toBe(200);
  });

  it("a maker's shop is hidden the moment they ask for deletion", async () => {
    const shop = await openShop();
    await liveProduct(shop, { stock: 1 });
    expect((await call('GET', `/shops/${shop.handle}`)).status).toBe(200);
    await expectStatus(201, 'POST', '/me/deletion', {
      token: shop.token,
      body: { firebaseIdToken: devIdToken(shop.phone) },
    });
    expect((await call('GET', `/shops/${shop.handle}`)).status).toBe(404);
    expect(
      (await call('POST', '/auth/refresh', { body: { refreshToken: shop.refreshToken } })).status,
    ).toBe(401);
  });
});
