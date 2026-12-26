import type { INestApplication } from '@nestjs/common';
import { istDay } from '@xatu/shared';
import { FreshService } from '../src/modules/fresh/fresh.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { clearRateLimits, createTestApp } from './support/app.js';
import { flows } from './support/flows.js';
import { readyPhoto } from './support/media.js';
import { withSlot } from './support/orders.js';
import type { FakeRazorpay } from './support/razorpay.js';

// Prompt 23: Fresh Today.
describe('Fresh Today (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let razorpay: FakeRazorpay;
  let fresh: FreshService;
  let f: ReturnType<typeof flows>;

  // Woraiyur, Trichy, and a point ~3 km away; Srirangam-ish ~8 km away.
  const NEAR = { lat: 10.8285, lng: 78.6795 };
  const BUYER = { lat: 10.805, lng: 78.69 };
  const FAR = { lat: 10.87, lng: 78.74 };
  // Noon IST today.
  const noon = new Date(istDay(new Date()).start.getTime() + 12 * 3_600_000);

  beforeAll(async () => {
    ({ app, razorpay } = await createTestApp());
    prisma = app.get(PrismaService);
    fresh = app.get(FreshService);
    const c = await prisma.category.upsert({
      where: { slug: 'terracotta' },
      update: {},
      create: { slug: 'terracotta', nameEn: 'Terracotta', nameTa: 'சுடுமண்' },
    });
    f = flows(app, razorpay, c.id);
  });
  beforeEach(async () => {
    await clearRateLimits(app);
    await f.setFlag('fresh_today', true);
    // Earlier runs' batches near the test points would show up in the rail.
    await prisma.batch.updateMany({ data: { status: 'closed' } });
  });
  afterAll(async () => {
    await prisma.featureFlag.deleteMany();
    await app.close();
  });

  async function maker(at = NEAR) {
    const s = await f.shop();
    await prisma.$executeRaw`
      UPDATE seller_profiles
      SET approx_location = ST_SetSRID(ST_MakePoint(${at.lng}, ${at.lat}), 4326)::geography
      WHERE id = ${s.id}::uuid`;
    const p = await f.product(s);
    const mediaId = await readyPhoto(app, s.token);
    return { ...s, productId: p.id, variantId: p.variants[0]!.id, mediaId };
  }
  const batchInput = (m: Awaited<ReturnType<typeof maker>>, quantity: number, readyAt: Date) => ({
    productId: m.productId,
    variantId: m.variantId,
    mediaId: m.mediaId,
    quantity,
    readyAt: readyAt.toISOString(),
  });

  it('a maker posts a batch over HTTP: stock becomes the batch, flag off → 404', async () => {
    const m = await maker();
    const res = await f
      .http()
      .post('/seller/batches')
      .set(f.auth(m.token))
      .set(f.key())
      .send(batchInput(m, 20, new Date()))
      .expect(201);
    expect(res.body).toMatchObject({
      quantity: 20,
      left: 20,
      status: 'live',
      title: expect.any(String),
    });
    expect(res.body.photo).toBeTruthy();
    // The maker's own list can name it in Tamil too.
    await prisma.product.update({ where: { id: m.productId }, data: { titleTa: 'முறுக்கு' } });
    const own = await f.http().get('/seller/batches').set(f.auth(m.token)).expect(200);
    expect(JSON.stringify(own.body)).toContain('"titleTa":"முறுக்கு"');
    const v = await prisma.productVariant.findUniqueOrThrow({ where: { id: m.variantId } });
    expect(v.stock).toBe(20);
    expect(
      await prisma.stockMovement.count({
        where: { variantId: m.variantId, reason: 'batch_posted' },
      }),
    ).toBe(1);
    // A second open batch of the same option is refused.
    await f
      .http()
      .post('/seller/batches')
      .set(f.auth(m.token))
      .set(f.key())
      .send(batchInput(m, 5, new Date()))
      .expect(409);
    expect(
      (await f.http().get('/seller/batches').set(f.auth(m.token)).expect(200)).body,
    ).toHaveLength(1);

    await f.setFlag('fresh_today', false);
    await f
      .http()
      .post('/seller/batches')
      .set(f.auth(m.token))
      .set(f.key())
      .send(batchInput(m, 5, new Date()))
      .expect(404);
    await f.http().get(`/fresh?lat=${BUYER.lat}&lng=${BUYER.lng}`).expect(404);
  });

  it("another maker's product, a photo that isn't yours, or a time tomorrow are refused", async () => {
    const a = await maker();
    const b = await maker();
    await expect(
      fresh.post(
        a.userId,
        { ...batchInput(a, 5, noon), productId: b.productId, variantId: b.variantId },
        noon,
      ),
    ).rejects.toMatchObject({ code: 'product_not_found' });
    await expect(
      fresh.post(a.userId, { ...batchInput(a, 5, noon), mediaId: b.mediaId }, noon),
    ).rejects.toThrow();
    const tomorrow = new Date(istDay(noon).end.getTime() + 3_600_000);
    await expect(fresh.post(a.userId, batchInput(a, 5, tomorrow), noon)).rejects.toMatchObject({
      code: 'ready_time_invalid',
    });
  });

  it('the rail: within 5 km, by ready time, live left counts, empty before 6 am', async () => {
    const early = await maker();
    const later = await maker();
    const far = await maker(FAR);
    const at11 = new Date(noon.getTime() - 3_600_000);
    const at17 = new Date(noon.getTime() + 5 * 3_600_000);
    await fresh.post(later.userId, batchInput(later, 10, at17), noon);
    await fresh.post(early.userId, batchInput(early, 20, at11), noon);
    await fresh.post(far.userId, batchInput(far, 8, at11), noon);

    const rail = await fresh.rail(BUYER, null, noon);
    expect(rail.open).toBe(true);
    const mine = rail.batches.filter((b) =>
      [early.handle, later.handle, far.handle].includes(b.shop.handle),
    );
    expect(mine.map((b) => b.shop.handle)).toEqual([early.handle, later.handle]);
    expect(mine[0]).toMatchObject({ status: 'live', quantity: 20, left: 20 });
    expect(mine[1]).toMatchObject({ status: 'announced', quantity: 10 });
    expect(mine[0]!.distanceKm).toBeLessThanOrEqual(5);

    // A buyer orders 2: "18 of 20 left" (held in checkout counts as gone).
    const product = await prisma.product.findUniqueOrThrow({ where: { id: early.productId } });
    const buyer = await f.user();
    await f
      .http()
      .put(`/cart/items/${early.variantId}`)
      .set(f.auth(buyer.token))
      .send({ quantity: 2 })
      .expect(200);
    await f
      .http()
      .post('/orders')
      .set(f.auth(buyer.token))
      .set(f.key())
      .send(withSlot({ fulfilmentMode: 'pickup', expectedTotalPaise: 2 * 45_000 }))
      .expect(201);
    expect(product.id).toBe(early.productId);
    const after = (await fresh.rail(BUYER, null, noon)).batches.find(
      (b) => b.shop.handle === early.handle,
    );
    expect(after!.left).toBe(18);

    // Before 6 am IST the rail is closed.
    const fiveAm = new Date(istDay(noon).start.getTime() + 5 * 3_600_000);
    expect(await fresh.rail(BUYER, null, fiveAm)).toEqual({ open: false, batches: [] });
  });

  it('the minute tick: goes live, sells out, comes back on a cancel, closes at day end', async () => {
    const m = await maker();
    const at13 = new Date(noon.getTime() + 3_600_000);
    const b = await fresh.post(m.userId, batchInput(m, 3, at13), noon);
    expect(b.status).toBe('announced');
    await fresh.tick(new Date(at13.getTime() + 1000));
    expect((await prisma.batch.findUniqueOrThrow({ where: { id: b.id } })).status).toBe('live');

    await prisma.productVariant.update({ where: { id: m.variantId }, data: { stock: 0 } });
    await fresh.tick(new Date(at13.getTime() + 60_000));
    const sold = await prisma.batch.findUniqueOrThrow({ where: { id: b.id } });
    expect(sold.status).toBe('sold_out');
    expect(sold.soldOutAt).not.toBeNull();

    await prisma.productVariant.update({ where: { id: m.variantId }, data: { stock: 1 } });
    await fresh.tick(new Date(at13.getTime() + 120_000));
    expect((await prisma.batch.findUniqueOrThrow({ where: { id: b.id } })).status).toBe('live');

    await fresh.tick(istDay(noon).end);
    expect((await prisma.batch.findUniqueOrThrow({ where: { id: b.id } })).status).toBe('closed');
    // Closed batches leave the rail; the maker can post the same thing again tomorrow.
    expect(
      (await fresh.rail(BUYER, null, noon)).batches.find((x) => x.id === b.id),
    ).toBeUndefined();
  });

  it('a maker closes their own batch; not someone else’s', async () => {
    const a = await maker();
    const other = await maker();
    const b = await fresh.post(a.userId, batchInput(a, 4, noon), noon);
    await f.http().post(`/seller/batches/${b.id}/close`).set(f.auth(other.token)).expect(404);
    const res = await f
      .http()
      .post(`/seller/batches/${b.id}/close`)
      .set(f.auth(a.token))
      .expect(200);
    expect(res.body.status).toBe('closed');
  });
});
