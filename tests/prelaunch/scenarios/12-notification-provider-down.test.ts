import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { expectStatus, waitFor } from '../lib/http.ts';
import { fake, fakeState, liveProduct, makerAct, openShop, paidOrder, sql } from '../lib/world.ts';

describe('12 Notification provider down', () => {
  afterEach(async () => {
    await fake('POST', '/_fake/push', { down: false });
  });

  it('push is down: orders and payments carry on, the inbox has everything, and push catches up when it is back', async () => {
    const shop = await openShop();
    const pushToken = `ExponentPushToken[${randomUUID().replaceAll('-', '')}]`;
    await expectStatus(204, 'PUT', '/me/push-token', {
      token: shop.token,
      body: { token: pushToken, platform: 'android' },
    });
    const product = await liveProduct(shop, { stock: 3 });

    await fake('POST', '/_fake/push', { down: true });
    const order = await paidOrder(product, 1);
    expect((await makerAct(shop, order.orderId, 'accept')).status).toBe(200);
    const [payment] = await sql<{ status: string }>(
      'SELECT status FROM payments WHERE order_id = $1',
      [order.orderId],
    );
    expect(payment!.status).toBe('verified');

    // The maker's "new order" is in the in-app inbox; its push failed and waits for a retry.
    const inbox = await expectStatus(200, 'GET', '/me/notifications', { token: shop.token });
    expect(JSON.stringify(inbox)).toContain('order_new_for_seller');
    const delivery = () =>
      sql<{ status: string; attempts: number; last_error: string | null }>(
        `SELECT d.status, d.attempts, d.last_error FROM notification_deliveries d
           JOIN notifications n ON n.id = d.notification_id
          WHERE n.order_id = $1 AND n.template = 'order_new_for_seller' AND d.channel = 'push'`,
        [order.orderId],
      );
    await waitFor('the push attempt to fail', async () =>
      (await delivery())[0]?.last_error?.includes('503'),
    );
    expect((await delivery())[0]!.status).toBe('pending');
    expect((await fakeState(pushToken)).pushes).toEqual([]);

    // Push is back: the retry delivers it (BullMQ backoff starts at 30 s).
    await fake('POST', '/_fake/push', { down: false });
    await waitFor(
      'the push to arrive',
      async () =>
        (await fakeState(pushToken)).pushes.some((p) => p.data?.orderId === order.orderId),
      150_000,
      2_000,
    );
    await waitFor(
      'the delivery to be marked sent',
      async () => (await delivery())[0]?.status === 'sent',
    );
  });
});
