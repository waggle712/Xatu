import type { INestApplication } from '@nestjs/common';
import { SettlementsService } from '../src/modules/ledger/settlements.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { clearRateLimits, createTestApp, staffSession } from './support/app.js';
import { flows } from './support/flows.js';
import type { FakeRazorpay } from './support/razorpay.js';

// Prompt 20: suspending a seller hides the shop at once, holds payouts, and staff choose per
// open order: let it complete, or cancel it with a full refund (the default).
describe('Seller suspension (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let razorpay: FakeRazorpay;
  let f: ReturnType<typeof flows>;

  beforeAll(async () => {
    ({ app, razorpay } = await createTestApp());
    prisma = app.get(PrismaService);
    const c = await prisma.category.upsert({
      where: { slug: 'terracotta' },
      update: {},
      create: { slug: 'terracotta', nameEn: 'Terracotta', nameTa: 'சுடுமண்' },
    });
    f = flows(app, razorpay, c.id);
  });
  beforeEach(async () => clearRateLimits(app));
  afterAll(async () => app.close());

  const suspend = (token: string, sellerId: string, body: object) =>
    f.http().post(`/admin/sellers/${sellerId}/suspend`).set(f.auth(token)).set(f.key()).send(body);

  it('hides the shop, holds payouts, and closes or keeps each open order as staff chose', async () => {
    const seller = await f.shop();
    const unpaid = await f.unpaidOrder(seller);
    const placed = await f.paidOrder(seller); // default: cancel and refund
    const keep = await f.paidOrder(seller); // staff: let it complete
    await f.makerAct(seller, keep.orderId, 'accept').expect(200);
    const done = await f.completedOrder(); // a different seller, untouched
    const product = await f.product(seller);
    const buyer = await f.user();

    // Only admins suspend; ops can see the open orders to choose from.
    const ops = await f.staff('ops');
    const admin = await f.staff('admin');
    await suspend(ops.token, seller.id, { reason: 'Fake products reported' }).expect(403);
    const open = await f
      .http()
      .get(`/admin/sellers/${seller.id}/open-orders`)
      .set(f.auth(ops.token))
      .expect(200);
    expect(open.body.items.map((o: { id: string }) => o.id).sort()).toEqual(
      [unpaid.orderId, placed.orderId, keep.orderId].sort(),
    );

    await suspend(admin.token, seller.id, { reason: 'short' }).expect(400); // reason too short
    const res = await suspend(admin.token, seller.id, {
      reason: 'Fake products reported by buyers',
      orders: [{ orderId: keep.orderId, action: 'complete' }],
    }).expect(201);
    await f.settle();
    expect(res.body.seller).toMatchObject({ status: 'suspended' });
    expect(res.body.seller.payoutsHeldAt).toBeTruthy();
    const outcome = Object.fromEntries(
      res.body.orders.map((o: { orderId: string; outcome: string }) => [o.orderId, o.outcome]),
    );
    expect(outcome).toEqual({
      [unpaid.orderId]: 'expired',
      [placed.orderId]: 'refunded',
      [keep.orderId]: 'left_to_complete',
    });

    // Hidden at once.
    await f.http().get(`/shops/${seller.handle}`).expect(404);
    await f.http().get(`/products/${product.id}`).expect(404);
    // Web preview pages (shared links) too.
    await f.http().get(`/s/${seller.handle}`).expect(404);
    await f.http().get(`/p/${product.id}`).expect(404);
    await f
      .http()
      .put(`/cart/items/${product.variants[0]!.id}`)
      .set(f.auth(buyer.token))
      .send({ quantity: 1 })
      .expect((r) => expect(r.status).toBeGreaterThanOrEqual(400));

    // The refunded order: cancelled, stock back, payment marked for refund.
    const o2 = await prisma.order.findUniqueOrThrow({ where: { id: placed.orderId } });
    expect(o2.status).toBe('cancelled_by_seller');
    const pay2 = await prisma.payment.findFirstOrThrow({ where: { orderId: placed.orderId } });
    expect(pay2.status).toBe('refund_pending');
    expect(
      (await prisma.productVariant.findUniqueOrThrow({ where: { id: placed.variantId } })).stock,
    ).toBe(5);

    // The unpaid order expired; paying it late never places it: the money goes back.
    expect((await prisma.order.findUniqueOrThrow({ where: { id: unpaid.orderId } })).status).toBe(
      'expired',
    );
    await f.pay(unpaid);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: unpaid.orderId } })).status).toBe(
      'expired',
    );
    const pay1 = await prisma.payment.findFirstOrThrow({ where: { orderId: unpaid.orderId } });
    expect(pay1).toMatchObject({ status: 'refund_pending', failureReason: 'seller_suspended' });

    // The kept order goes on as normal.
    await f.makerAct(seller, keep.orderId, 'preparing').expect(200);

    // Audited with the reason.
    const audit = await prisma.adminAuditLog.findFirstOrThrow({
      where: { action: 'seller.suspend', targetId: seller.id },
    });
    expect(audit.reason).toBe('Fake products reported by buyers');
    expect(audit.adminId).toBe(admin.userId);
    expect(
      await prisma.adminAuditLog.count({
        where: {
          action: 'seller.suspend_order',
          targetId: { in: [placed.orderId, unpaid.orderId, keep.orderId] },
        },
      }),
    ).toBe(3); // "let it complete" is a staff decision too

    // Suspending again is refused; staff close a kept order later with close-orders instead.
    await suspend(admin.token, seller.id, { reason: 'Fake products reported again' }).expect(409);
    const later = await f
      .http()
      .post(`/admin/sellers/${seller.id}/close-orders`)
      .set(f.auth(admin.token))
      .set(f.key())
      .send({
        reason: 'Maker stopped answering the buyer',
        orders: [{ orderId: keep.orderId, action: 'refund' }],
      })
      .expect(201);
    expect(later.body.orders).toEqual([
      { orderId: keep.orderId, from: 'preparing', outcome: 'refunded' },
    ]);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: keep.orderId } })).status).toBe(
      'cancelled_by_seller',
    );
    // Untouched: another maker's order.
    expect((await prisma.order.findUniqueOrThrow({ where: { id: done.orderId } })).status).toBe(
      'completed',
    );
  });

  it('held payouts are not batched until an admin releases them', async () => {
    const done = await f.completedOrder(24 * 9);
    const admin = await f.staff('admin');
    const hold = (held: boolean) =>
      f
        .http()
        .post(`/admin/sellers/${done.seller.id}/payout-hold`)
        .set(f.auth(admin.token))
        .set(f.key())
        .send({ held, reason: held ? 'Checking a complaint' : 'Complaint cleared' });

    await hold(true).expect(201);
    await app.get(SettlementsService).createBatches(new Date());
    expect(await prisma.settlementLine.count({ where: { orderId: done.orderId } })).toBe(0);

    await hold(false).expect(201);
    await app.get(SettlementsService).createBatches(new Date());
    expect(await prisma.settlementLine.count({ where: { orderId: done.orderId } })).toBe(1);
    expect(
      await prisma.adminAuditLog.count({
        where: {
          action: { in: ['seller.payout_hold', 'seller.payout_release'] },
          targetId: done.seller.id,
        },
      }),
    ).toBe(2);
  });

  it('an admin can reinstate a suspended seller as paused; payouts stay held', async () => {
    const seller = await f.shop();
    const admin = await f.staff('admin');
    await suspend(admin.token, seller.id, { reason: 'Investigating a complaint' }).expect(201);
    const res = await f
      .http()
      .post(`/admin/sellers/${seller.id}/reinstate`)
      .set(f.auth(admin.token))
      .set(f.key())
      .send({ reason: 'Complaint was not upheld' })
      .expect(201);
    expect(res.body).toMatchObject({ status: 'paused' });
    expect(res.body.payoutsHeldAt).toBeTruthy();
    await f.http().get(`/shops/${seller.handle}`).expect(200);
  });

  it('staff never act on their own shop; the maker is told about a suspension and its end', async () => {
    const seller = await f.shop();
    await prisma.staffMember.create({ data: { userId: seller.userId, role: 'super_admin' } });
    const own = await staffSession(app, seller.token);
    const act = (token: string, path: string, body: object) =>
      f
        .http()
        .post(`/admin/sellers/${seller.id}/${path}`)
        .set(f.auth(token))
        .set(f.key())
        .send(body);
    const reason = 'Investigating a complaint';
    const refused = async (path: string, body: object) =>
      expect((await act(own, path, body).expect(403)).body.error.code).toBe('own_shop');
    await refused('suspend', { reason });
    await refused('payout-hold', { held: true, reason });

    const admin = await f.staff('admin');
    await act(admin.token, 'suspend', { reason }).expect(201);
    await refused('reinstate', { reason });
    const mine = async () =>
      (await f.http().get('/sellers/me').set(f.auth(seller.token)).expect(200)).body.shop;
    expect(await mine()).toMatchObject({ status: 'suspended', suspensionReason: reason });
    await refused('close-orders', {
      reason,
      orders: [{ orderId: seller.id, action: 'refund' }],
    });
    await act(admin.token, 'reinstate', { reason: 'Complaint was not upheld' }).expect(201);
    expect(await mine()).toMatchObject({ status: 'paused', suspensionReason: null });
    await f.settle();
    const told = await prisma.notification.findMany({
      where: { userId: seller.userId, template: { startsWith: 'shop_' } },
      orderBy: { createdAt: 'asc' },
    });
    expect(told.map((n) => n.template)).toEqual([
      'shop_suspended_for_seller',
      'shop_reinstated_for_seller',
    ]);
  });
});
