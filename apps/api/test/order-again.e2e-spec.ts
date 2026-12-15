import type { INestApplication } from '@nestjs/common';
import { istDay, LEGAL_VERSIONS } from '@xatu/shared';
import { EngagementService } from '../src/modules/engagement/engagement.service.js';
import { NotificationsService } from '../src/modules/notifications/notifications.service.js';
import type { OutboxMessage } from '../src/outbox/outbox.relay.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { clearRateLimits, createTestApp } from './support/app.js';
import { flows } from './support/flows.js';
import type { FakeRazorpay } from './support/razorpay.js';

// Prompt 24: Order again, auto-follow, the new-batch push and its limits.
describe('Order again and new-batch push (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let razorpay: FakeRazorpay;
  let engagement: EngagementService;
  let notifications: NotificationsService;
  let f: ReturnType<typeof flows>;
  // The most recent IST noon (yesterday's before midday), so notices sent "then" are due now.
  const noonIst = () => {
    const noon = istDay(new Date()).start.getTime() + 12 * 3_600_000;
    return new Date(noon <= Date.now() ? noon : noon - 86_400_000);
  };

  beforeAll(async () => {
    ({ app, razorpay } = await createTestApp());
    prisma = app.get(PrismaService);
    engagement = app.get(EngagementService);
    notifications = app.get(NotificationsService);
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

  const grantMarketing = (token: string) =>
    f
      .http()
      .post('/me/consents')
      .set(f.auth(token))
      .send({
        decisions: [
          { purpose: 'terms', granted: true, version: LEGAL_VERSIONS.terms },
          { purpose: 'privacy', granted: true, version: LEGAL_VERSIONS.privacy },
          { purpose: 'marketing_push', granted: true, version: LEGAL_VERSIONS.privacy },
        ],
      })
      .expect(200);

  const batchEvent = (sellerId: string, productId: string, quantity = 20): OutboxMessage =>
    ({
      id: crypto.randomUUID(),
      topic: 'fresh.batch_posted',
      aggregateId: crypto.randomUUID(),
      payload: {
        batchId: crypto.randomUUID(),
        sellerId,
        productId,
        title: 'Ragi cookies',
        quantity,
        closesAt: istDay(new Date()).end.toISOString(),
      },
    }) as unknown as OutboxMessage;

  const marketingFor = (userId: string) =>
    prisma.notification.findMany({
      where: { userId, kind: 'marketing' },
      include: { deliveries: true },
    });

  it("Order again: today's prices in the bag, with every change listed", async () => {
    const { buyer, seller, orderId } = await f.completedOrder();
    const item = await prisma.orderItem.findFirstOrThrow({ where: { orderId } });
    // The price went up; stock fell to 1 of the 2 bought.
    await prisma.productVariant.update({
      where: { id: item.variantId },
      data: { pricePaise: 50_000n, stock: 1 },
    });

    const row = await f.http().get('/me/order-again').set(f.auth(buyer.token)).expect(200);
    expect(row.body[0]).toMatchObject({ orderId, shop: { handle: seller.handle } });
    expect(row.body[0].summary).toContain('× 2');

    const res = await f
      .http()
      .post(`/orders/${orderId}/reorder`)
      .set(f.auth(buyer.token))
      .expect(200);
    expect(res.body.cart.lines).toHaveLength(1);
    expect(res.body.cart.lines[0]).toMatchObject({ unitPricePaise: 50_000, quantity: 2 });
    expect(res.body.changes).toEqual([
      expect.objectContaining({
        kind: 'not_enough_stock',
        oldUnitPricePaise: 45_000,
        newUnitPricePaise: 50_000,
        requested: 2,
        available: 1,
      }),
    ]);

    // Someone else's order: not found.
    const other = await f.user();
    await f.http().post(`/orders/${orderId}/reorder`).set(f.auth(other.token)).expect(404);
  });

  it('a removed product is listed as unavailable and left out of the bag', async () => {
    const { buyer, orderId } = await f.completedOrder();
    const item = await prisma.orderItem.findFirstOrThrow({ where: { orderId } });
    await prisma.product.update({ where: { id: item.productId }, data: { status: 'paused' } });
    const res = await f
      .http()
      .post(`/orders/${orderId}/reorder`)
      .set(f.auth(buyer.token))
      .expect(200);
    expect(res.body.cart.lines).toHaveLength(0);
    expect(res.body.changes[0]).toMatchObject({ kind: 'unavailable' });
    expect((await f.http().get('/me/order-again').set(f.auth(buyer.token))).body).toEqual([]);
  });

  it('auto-follow after the first completed order, unless turned off', async () => {
    const { buyer, seller } = await f.completedOrder();
    expect(
      await prisma.shopFollow.count({ where: { userId: buyer.userId, sellerId: seller.id } }),
    ).toBe(1);

    const other = await f.user();
    await f
      .http()
      .put('/me/preferences/auto-follow')
      .set(f.auth(other.token))
      .send({ enabled: false })
      .expect(200);
    expect(
      (await f.http().get('/me/preferences').set(f.auth(other.token)).expect(200)).body,
    ).toMatchObject({ autoFollowMakers: false });
    const order = await prisma.order.findFirstOrThrow({ where: { buyerId: buyer.userId } });
    await engagement.onOrderCompleted({
      id: crypto.randomUUID(),
      topic: 'order.completed',
      aggregateId: order.id,
      payload: { orderId: order.id, from: 'ready_for_pickup' },
    } as unknown as OutboxMessage);
    // (the order is the first buyer's: nothing happens for `other`)
    expect(await prisma.shopFollow.count({ where: { userId: other.userId } })).toBe(0);
  });

  it('new batch: one push to followers with consent; caps 1 per maker and 3 a day', async () => {
    await f.setFlag('new_batch_push', true);
    const buyer = await f.user();
    const noConsent = await f.user();
    await grantMarketing(buyer.token);
    const makers = await Promise.all([f.shop(), f.shop(), f.shop(), f.shop()]);
    for (const m of makers) {
      await prisma.shopFollow.createMany({
        data: [
          { userId: buyer.userId, sellerId: m.id },
          { userId: noConsent.userId, sellerId: m.id },
        ],
        skipDuplicates: true,
      });
    }
    const p = await f.product(makers[0]!);
    const noon = noonIst();
    await engagement.onBatchPosted(batchEvent(makers[0]!.id, p.id, 20), noon);
    // A second batch from the same maker today: no second push.
    await engagement.onBatchPosted(batchEvent(makers[0]!.id, p.id, 5), noon);
    let mine = await marketingFor(buyer.userId);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({
      template: 'batch_ready_for_follower',
      params: { shop: expect.any(String), item: 'Ragi cookies', count: '20' },
      sellerId: makers[0]!.id,
    });
    expect(await marketingFor(noConsent.userId)).toHaveLength(0);

    // Three makers in all per day.
    for (const m of makers.slice(1)) {
      await engagement.onBatchPosted(batchEvent(m.id, p.id), noon);
    }
    mine = await marketingFor(buyer.userId);
    expect(mine).toHaveLength(3);

    // In the inbox, opening the product.
    const inbox = await f.http().get('/me/notifications').set(f.auth(buyer.token)).expect(200);
    expect(
      inbox.body.items.filter(
        (n: { template: string }) => n.template === 'batch_ready_for_follower',
      ),
    ).toHaveLength(3);
    expect(inbox.body.items[0].productId).toBe(p.id);
  });

  it('quiet hours: a push at 10 pm waits until 7 am; the kill switch and flag stop pushes', async () => {
    await f.setFlag('new_batch_push', true);
    const buyer = await f.user();
    await grantMarketing(buyer.token);
    const m = await f.shop();
    await prisma.shopFollow.create({ data: { userId: buyer.userId, sellerId: m.id } });
    const p = await f.product(m);
    const tenPm = new Date(istDay(new Date()).start.getTime() + 22 * 3_600_000);
    const event = batchEvent(m.id, p.id);
    (event.payload as { closesAt: string }).closesAt = new Date(
      tenPm.getTime() + 86_400_000,
    ).toISOString();
    await engagement.onBatchPosted(event, tenPm);
    const [n] = await marketingFor(buyer.userId);
    expect(n!.deliveries[0]!.notBefore!.toISOString()).toBe(
      new Date(istDay(new Date()).end.getTime() + 7 * 3_600_000).toISOString(),
    );

    // Not sent before then, even if a worker picks it up.
    await notifications.deliver(n!.deliveries[0]!.id);
    expect(
      (await prisma.notificationDelivery.findUniqueOrThrow({ where: { id: n!.deliveries[0]!.id } }))
        .status,
    ).toBe('pending');

    // Kill switch: nothing new is planned.
    await f.setFlag('push_campaigns', false);
    const m2 = await f.shop();
    await prisma.shopFollow.create({ data: { userId: buyer.userId, sellerId: m2.id } });
    await engagement.onBatchPosted(batchEvent(m2.id, p.id), noonIst());
    expect(await marketingFor(buyer.userId)).toHaveLength(1);

    // Flag off: nothing either.
    await f.setFlag('push_campaigns', true);
    await f.setFlag('new_batch_push', false);
    await engagement.onBatchPosted(batchEvent(m2.id, p.id), noonIst());
    expect(await marketingFor(buyer.userId)).toHaveLength(1);
  });

  it('a waiting push past its batch day is dropped, not sent', async () => {
    const buyer = await f.user();
    await grantMarketing(buyer.token);
    const m = await f.shop();
    const p = await f.product(m);
    const r = await notifications.sendMarketing({
      userId: buyer.userId,
      sellerId: m.id,
      template: 'batch_ready_for_follower',
      params: { shop: 'S', item: 'I', count: '1' },
      data: { productId: p.id, expiresAt: new Date(Date.now() - 1000).toISOString() },
      dedupeKey: `t:${crypto.randomUUID()}`,
      now: noonIst(),
    });
    expect(r.status).toBe('queued');
    const n = await prisma.notification.findFirstOrThrow({
      where: { userId: buyer.userId },
      include: { deliveries: true },
    });
    await prisma.notificationDelivery.update({
      where: { id: n.deliveries[0]!.id },
      data: { notBefore: null },
    });
    await notifications.deliver(n.deliveries[0]!.id);
    expect(
      await prisma.notificationDelivery.findUniqueOrThrow({ where: { id: n.deliveries[0]!.id } }),
    ).toMatchObject({ status: 'skipped', lastError: 'expired' });
  });
});
