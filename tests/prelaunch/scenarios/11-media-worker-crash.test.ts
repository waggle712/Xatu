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

    // A big, noisy photo keeps the worker busy; kill it while it is processing that photo.
    const photo = await uploadPhoto(shop.token, 3600, true);
    await waitFor(
      'the worker to start processing the photo',
      async () =>
        (await sql<{ status: string }>('SELECT status FROM media_assets WHERE id = $1', [photo]))[0]
          ?.status === 'processing',
      20_000,
      20,
    );
    compose(envFile(), ['kill', '-s', 'SIGKILL', 'worker']);
    const crashedAt = Date.now();
    const [mid] = await sql<{ status: string; attempts: number }>(
      'SELECT status, attempts FROM media_assets WHERE id = $1',
      [photo],
    );
    // Killed mid-job: started once, not finished.
    expect(mid).toMatchObject({ status: 'processing', attempts: 1 });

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

    // The interrupted job was picked up again (BullMQ found it stalled) and finished once: one
    // stored file, never rejected, within the retry budget.
    const rows = await sql<{
      id: string;
      status: string;
      storage_key: string | null;
      attempts: number;
    }>('SELECT id, status, storage_key, attempts FROM media_assets WHERE id = ANY($1::uuid[])', [
      [photo, second],
    ]);
    expect(rows).toHaveLength(2);
    for (const r of rows) {
      expect(r.status).toBe('ready');
      expect(r.storage_key).toBeTruthy();
      expect(r.attempts).toBeLessThanOrEqual(5);
    }
    expect(rows.find((r) => r.id === photo)!.attempts).toBeGreaterThanOrEqual(2);
    const placed = await sql(
      `SELECT id FROM order_events WHERE order_id = $1 AND to_status = 'placed'`,
      [order.orderId],
    );
    expect(placed).toHaveLength(1);
  });
});
