import type { INestApplication } from '@nestjs/common';
import { istDay, LEGAL_VERSIONS } from '@xatu/shared';
import { EngagementService } from '../src/modules/engagement/engagement.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { clearRateLimits, createTestApp } from './support/app.js';
import { flows } from './support/flows.js';
import { readyPhoto } from './support/media.js';
import type { FakeRazorpay } from './support/razorpay.js';

// Prompt 25: wishlist alerts, seller nudges and the Friday digest.
describe('Wishlist alerts, seller nudges, weekly digest (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let razorpay: FakeRazorpay;
  let engagement: EngagementService;
  let f: ReturnType<typeof flows>;
  const at = (hourIst: number) =>
    new Date(istDay(new Date()).start.getTime() + hourIst * 3_600_000);

  beforeAll(async () => {
    ({ app, razorpay } = await createTestApp());
    prisma = app.get(PrismaService);
    engagement = app.get(EngagementService);
    const c = await prisma.category.upsert({
      where: { slug: 'terracotta' },
      update: {},
      create: { slug: 'terracotta', nameEn: 'Terracotta', nameTa: 'சுடுமண்' },
    });
    f = flows(app, razorpay, c.id);
  });
  beforeEach(async () => {
    await clearRateLimits(app);
    await prisma.featureFlag.deleteMany();
  });
  afterAll(async () => {
    await prisma.featureFlag.deleteMany();
    await app.close();
  });

  const consent = (token: string, marketing: boolean) =>
    f
      .http()
      .post('/me/consents')
      .set(f.auth(token))
      .send({
        decisions: [
          { purpose: 'terms', granted: true, version: LEGAL_VERSIONS.terms },
          { purpose: 'privacy', granted: true, version: LEGAL_VERSIONS.privacy },
          { purpose: 'marketing_push', granted: marketing, version: LEGAL_VERSIONS.privacy },
        ],
      })
      .expect(200);

  /** A live product the maker can edit (a live product needs a photo). */
  const editable = async (m: { id: string; token: string }, price: bigint) => {
    const p = await f.product(m, price);
    const mediaId = await readyPhoto(app, m.token);
    await f
      .http()
      .put(`/seller/products/${p.id}/photos`)
      .set(f.auth(m.token))
      .send({ mediaIds: [mediaId] })
      .expect(200);
    return p;
  };

  const notices = (userId: string, template: string) =>
    prisma.notification.findMany({ where: { userId, template }, include: { deliveries: true } });

  it('a price drop and a restock alert people who saved it (with consent), once a day', async () => {
    await f.setFlag('wishlist_alerts', true);
    const m = await f.shop();
    const p = await editable(m, 50_000n);
    const v = p.variants[0]!;
    const saver = await f.user();
    const noConsent = await f.user();
    await consent(saver.token, true);
    await consent(noConsent.token, false);
    for (const u of [saver, noConsent]) {
      await f.http().put(`/me/saved-products/${p.id}`).set(f.auth(u.token)).expect(204);
    }

    // The maker lowers the price in the editor.
    await f
      .http()
      .patch(`/seller/products/${p.id}`)
      .set(f.auth(m.token))
      .send({ variants: [{ id: v.id, pricePaise: 40_000, stock: 5, stockBefore: 5 }] })
      .expect(200);
    await f.settle();
    const drops = await notices(saver.userId, 'wishlist_price_drop');
    expect(drops).toHaveLength(1);
    expect(drops[0]!.params).toMatchObject({ item: p.title, price: '₹400' });
    expect(drops[0]!.data).toMatchObject({ productId: p.id });
    expect(await notices(noConsent.userId, 'wishlist_price_drop')).toHaveLength(0);

    // A raise is not an alert.
    await f
      .http()
      .patch(`/seller/products/${p.id}`)
      .set(f.auth(m.token))
      .send({ variants: [{ id: v.id, pricePaise: 45_000, stock: 5, stockBefore: 5 }] })
      .expect(200);
    await f.settle();
    expect(await notices(saver.userId, 'wishlist_price_drop')).toHaveLength(1);

    // Sold out, then restocked: "back in stock" (a second maker; the first already used
    // today's one push per maker, so its restock stays quiet).
    const restock = async (mk: { token: string }, prod: { id: string }, variantId: string) => {
      for (const [stock, stockBefore] of [
        [0, 5],
        [3, 0],
      ]) {
        await f
          .http()
          .post(`/seller/products/${prod.id}/variants/${variantId}/stock`)
          .set(f.auth(mk.token))
          .send({ stock, stockBefore })
          .expect(200);
      }
      await f.settle();
    };
    await restock(m, p, v.id);
    expect(await notices(saver.userId, 'wishlist_back_in_stock')).toHaveLength(0);
    const m2 = await f.shop();
    const p2 = await editable(m2, 20_000n);
    await f.http().put(`/me/saved-products/${p2.id}`).set(f.auth(saver.token)).expect(204);
    await restock(m2, p2, p2.variants[0]!.id);
    const back = await notices(saver.userId, 'wishlist_back_in_stock');
    expect(back).toHaveLength(1);
    expect(back[0]!.params).toMatchObject({ item: p2.title });
  });

  it('flag off: no wishlist alerts', async () => {
    const m = await f.shop();
    const p = await editable(m, 50_000n);
    const saver = await f.user();
    await consent(saver.token, true);
    await f.http().put(`/me/saved-products/${p.id}`).set(f.auth(saver.token)).expect(204);
    await f
      .http()
      .patch(`/seller/products/${p.id}`)
      .set(f.auth(m.token))
      .send({
        variants: [{ id: p.variants[0]!.id, pricePaise: 30_000, stock: 5, stockBefore: 5 }],
      })
      .expect(200);
    await f.settle();
    expect(await notices(saver.userId, 'wishlist_price_drop')).toHaveLength(0);
  });

  it("seller nudges: the day's summary, low stock and quiet hours", async () => {
    await f.setFlag('seller_nudges', true);
    const m = await f.shop();
    await f.paidOrder(m, 45_000n); // 2 of 5 sold: 3 left
    const o2 = await f.paidOrder(m, 30_000n);
    // The second product sold down to 1 left.
    await prisma.productVariant.update({ where: { id: o2.variantId }, data: { stock: 1 } });

    // Other tests' makers sold today too: look only at this maker's notices.
    await engagement.sellerDailySummaries(at(20));
    const [summary] = await notices(m.userId, 'seller_daily_summary_for_seller');
    expect(summary!.params).toEqual({ count: '2', total: '₹1,500' });
    // Once a day.
    await engagement.sellerDailySummaries(at(20));
    expect(await notices(m.userId, 'seller_daily_summary_for_seller')).toHaveLength(1);

    await engagement.lowStockNudges(new Date());
    await engagement.lowStockNudges(new Date());
    const low = await notices(m.userId, 'seller_low_stock_for_seller');
    expect(low).toHaveLength(1);
    expect(low[0]!.params).toMatchObject({ count: '1' });

    // A nudge planned at 10 pm waits until 7 am and stays out of the inbox until then.
    const late = await f.shop();
    await f.paidOrder(late);
    await engagement.sellerDailySummaries(at(22));
    const [n] = await notices(late.userId, 'seller_daily_summary_for_seller');
    expect(n!.deliveries[0]!.notBefore!.toISOString()).toBe(
      new Date(istDay(new Date()).end.getTime() + 7 * 3_600_000).toISOString(),
    );
  });

  it("the batch reminder goes at the maker's usual hour, only if they haven't posted today", async () => {
    await f.setFlag('seller_nudges', true);
    await f.setFlag('fresh_today', true);
    const m = await f.shop();
    const p = await f.product(m);
    const mediaId = await readyPhoto(app, m.token);
    const day = 86_400_000;
    const today = istDay(new Date()).start.getTime();
    for (const d of [1, 2, 3]) {
      await prisma.batch.create({
        data: {
          sellerId: m.id,
          productId: p.id,
          variantId: p.variants[0]!.id,
          title: 'Ragi cookies',
          mediaId,
          quantity: 5,
          readyAt: new Date(today - d * day + 9 * 3_600_000),
          closesAt: new Date(today - d * day + 23 * 3_600_000),
          status: 'closed',
          createdAt: new Date(today - d * day + 9 * 3_600_000 + 10 * 60_000),
        },
      });
    }
    const reminders = () => notices(m.userId, 'seller_batch_reminder_for_seller');
    await engagement.batchReminders(at(8));
    expect(await reminders()).toHaveLength(0);
    await engagement.batchReminders(at(9));
    await engagement.batchReminders(at(9));
    expect(await reminders()).toHaveLength(1);
  });

  it('Friday digest: opt-in with a rounded point; counts new things within 5 km', async () => {
    await f.setFlag('weekly_digest', true);
    const buyer = await f.user();
    await consent(buyer.token, true);
    await f
      .http()
      .put('/me/preferences/weekly-digest')
      .set(f.auth(buyer.token))
      .send({ enabled: true })
      .expect(400);
    const res = await f
      .http()
      .put('/me/preferences/weekly-digest')
      .set(f.auth(buyer.token))
      .send({ enabled: true, lat: 10.80512, lng: 78.68567 })
      .expect(200);
    expect(res.body).toEqual({ autoFollowMakers: true, weeklyDigest: true });
    expect(
      await prisma.user.findUniqueOrThrow({
        where: { id: buyer.userId },
        select: { digestLat: true, digestLng: true },
      }),
    ).toEqual({ digestLat: 10.81, digestLng: 78.69 });

    const near = await f.shop();
    const far = await f.shop();
    await prisma.$executeRaw`UPDATE seller_profiles SET approx_location = ST_SetSRID(ST_MakePoint(78.69, 10.81), 4326)::geography WHERE id = ${near.id}::uuid`;
    await prisma.$executeRaw`UPDATE seller_profiles SET approx_location = ST_SetSRID(ST_MakePoint(79.5, 11.5), 4326)::geography WHERE id = ${far.id}::uuid`;
    await f.product(near);
    await f.product(near);
    await f.product(far);

    await engagement.weeklyDigest(at(18));
    const [d] = await notices(buyer.userId, 'weekly_digest');
    expect(Number((d!.params as { count: string }).count)).toBeGreaterThanOrEqual(2);
    // Once a week.
    await engagement.weeklyDigest(at(18));
    expect(await notices(buyer.userId, 'weekly_digest')).toHaveLength(1);

    // Opting out clears the point.
    await f
      .http()
      .put('/me/preferences/weekly-digest')
      .set(f.auth(buyer.token))
      .send({ enabled: false })
      .expect(200);
    expect(
      await prisma.user.findUniqueOrThrow({
        where: { id: buyer.userId },
        select: { weeklyDigest: true, digestLat: true },
      }),
    ).toEqual({ weeklyDigest: false, digestLat: null });
  });
});
