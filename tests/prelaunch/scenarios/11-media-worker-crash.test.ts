import { describe, expect, it } from 'vitest';
import { compose } from '../lib/docker.ts';
import { call, expectStatus, sleep, waitFor } from '../lib/http.ts';
import {
  envFile,
  liveProduct,
  openShop,
  orderStatus,
  payAtRazorpay,
  sql,
  startPayment,
  unpaidOrder,
  uploadPhoto,
  waitForOrderStatus,
} from '../lib/world.ts';

const mediaStatus = async (token: string, id: string) =>
  (await expectStatus<{ status: string }>(200, 'GET', `/media/${id}`, { token })).status;

describe('11 Media worker crash', () => {
  it('the worker is killed mid-job: uploads and payments wait safely, and finish once it is back', async () => {
    const shop = await openShop();
    const product = await liveProduct(shop, { stock: 2 });
    const order = await unpaidOrder(product, 1);
    const providerOrderId = await startPayment(order);

    // A big photo, so the worker is busy with it when it dies.
    const photo = await uploadPhoto(shop.token, 4000);
    compose(envFile(), ['kill', '-s', 'SIGKILL', 'worker']);
    const crashedAt = Date.now();

    // While the worker is down the API keeps answering, photos wait, and a payment webhook is
    // stored but not acted on yet.
    expect((await call('GET', '/health')).status).toBe(200);
    expect((await call('GET', `/shops/${shop.handle}`)).status).toBe(200);
    const second = await uploadPhoto(shop.token, 800);
    const paid = await payAtRazorpay(providerOrderId);
    expect(paid.statuses).toEqual([200]);
    await sleep(3_000);
    expect(await mediaStatus(shop.token, photo)).not.toBe('ready');
    expect(await mediaStatus(shop.token, second)).not.toBe('ready');
    expect(await orderStatus(order)).toBe('awaiting_payment');

    // The worker comes back (ECS restarts a crashed task the same way).
    compose(envFile(), ['up', '-d', 'worker']);
    await waitForOrderStatus(order, 'placed', 90_000);
    for (const id of [photo, second]) {
      await waitFor(
        `photo ${id} to be ready`,
        async () => (await mediaStatus(shop.token, id)) === 'ready',
        120_000,
      );
    }
    const recoveredInSeconds = Math.round((Date.now() - crashedAt) / 1000);
    console.log(`[11] recovered ${recoveredInSeconds} s after the crash`);

    // Each photo was finished once: one stored file, never rejected, within the retry budget.
    const rows = await sql<{ status: string; storage_key: string | null; attempts: number }>(
      'SELECT status, storage_key, attempts FROM media_assets WHERE id = ANY($1::uuid[])',
      [[photo, second]],
    );
    for (const r of rows) {
      expect(r.status).toBe('ready');
      expect(r.storage_key).toBeTruthy();
      expect(r.attempts).toBeLessThanOrEqual(5);
    }
    const placed = await sql(
      `SELECT id FROM order_events WHERE order_id = $1 AND to_status = 'placed'`,
      [order.orderId],
    );
    expect(placed).toHaveLength(1);
  });
});
