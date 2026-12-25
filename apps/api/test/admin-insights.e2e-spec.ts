import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { clearRateLimits, createTestApp } from './support/app.js';
import { flows } from './support/flows.js';
import type { FakeRazorpay } from './support/razorpay.js';
import { approvedKyc } from './support/kyc.js';

type Role = 'support' | 'ops' | 'finance' | 'admin' | 'super_admin';

// The staff console's dashboard, badges, search and detail pages. Other test files share this
// database, so numbers are compared before and after instead of with fixed totals.
describe('Admin console: dashboard, search and detail pages (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let f: ReturnType<typeof flows>;
  const staff = {} as Record<Role, { token: string; userId: string }>;

  beforeAll(async () => {
    let razorpay: FakeRazorpay;
    ({ app, razorpay } = await createTestApp());
    prisma = app.get(PrismaService);
    const c = await prisma.category.upsert({
      where: { slug: 'terracotta' },
      update: {},
      create: { slug: 'terracotta', nameEn: 'Terracotta', nameTa: 'சுடுமண்' },
    });
    f = flows(app, razorpay, c.id);
    for (const role of ['support', 'ops', 'finance', 'admin', 'super_admin'] as const) {
      await clearRateLimits(app);
      staff[role] = await f.staff(role);
    }
  });
  beforeEach(async () => clearRateLimits(app));
  afterAll(async () => app.close());

  const get = async (path: string, role: Role, status = 200) =>
    (await f.http().get(path).set(f.auth(staff[role].token)).expect(status)).body;

  it('the dashboard counts a new paid order, maker and customer from real rows', async () => {
    const before = await get('/admin/overview?days=7', 'admin');
    const o = await f.completedOrder();
    const after = await get('/admin/overview?days=7', 'admin');

    expect(after.totals.orders).toBeGreaterThanOrEqual(before.totals.orders + 1);
    expect(after.totals.makers).toBeGreaterThanOrEqual(before.totals.makers + 1);
    expect(after.totals.customers).toBeGreaterThanOrEqual(before.totals.customers + 1);
    expect(after.totals.salesPaise).toBeGreaterThanOrEqual(before.totals.salesPaise + o.total);
    expect(after.series).toHaveLength(7);
    // Today (IST) is the last day of the series.
    const today = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
    expect(after.series[6].day).toBe(today);
    expect(after.series[6].orders).toBeGreaterThanOrEqual(1);
    expect(after.period.salesPaise).toBe(
      after.series.reduce((a: number, d: { salesPaise: number }) => a + d.salesPaise, 0),
    );
    expect(after.categories.map((c: { nameEn: string }) => c.nameEn)).toContain('Terracotta');
    expect(after.recentOrders[0]).toMatchObject({
      shop: { businessName: expect.any(String) },
      item: { title: expect.any(String), more: 0 },
      paymentStatus: expect.any(String),
    });
    await get('/admin/overview?days=11', 'admin', 400);
  });

  it('leaves out what a role may not see instead of showing a wrong zero', async () => {
    await f.completedOrder();
    const support = await get('/admin/overview', 'support');
    expect(support.days).toBe(30);
    expect(support.totals).toMatchObject({ salesPaise: null, commissionPaise: null });
    expect(support.totals.customers).toBeGreaterThan(0);
    expect(support.kycWaiting).toBeNull();
    expect(support.activity).toBeNull();

    const finance = await get('/admin/overview', 'finance');
    expect(finance.totals.salesPaise).toBeGreaterThan(0);
    expect(finance.totals.customers).toBeNull();
    expect(finance.newProducts).toBeNull();
    // Finance sees orders but not who the customer is.
    expect(finance.recentOrders[0].buyer).toMatchObject({ name: null, phone: null });

    const counts = await get('/admin/counts', 'finance');
    expect(counts).toMatchObject({ kyc: null, products: null, reels: null, grievances: null });
    expect(counts.settlements).not.toBeNull();
    const ops = await get('/admin/counts', 'ops');
    expect(ops.settlements).toBeNull();
    expect(ops.kyc).not.toBeNull();
  });

  it('counts what is waiting: a held product and an order in a state', async () => {
    const before = await get('/admin/counts', 'ops');
    const seller = await f.shop();
    const product = await f.product(seller);
    await prisma.product.update({ where: { id: product.id }, data: { moderationStatus: 'held' } });
    await f.unpaidOrder(seller);
    const after = await get('/admin/counts', 'ops');
    expect(after.products.held).toBeGreaterThanOrEqual((before.products.held ?? 0) + 1);
    expect(after.orders.awaiting_payment).toBeGreaterThanOrEqual(
      (before.orders.awaiting_payment ?? 0) + 1,
    );
  });

  it('searches orders, shops, people and products, and people only for allowed roles', async () => {
    const o = await f.completedOrder();
    const order = await prisma.order.findUniqueOrThrow({ where: { id: o.orderId } });
    const shop = await prisma.sellerProfile.findUniqueOrThrow({ where: { id: o.seller.id } });
    const buyer = await prisma.user.findUniqueOrThrow({ where: { id: o.buyer.userId } });

    const byCode = await get(`/admin/search?q=${order.code.toLowerCase()}`, 'support');
    expect(byCode.orders.map((x: { id: string }) => x.id)).toEqual([order.id]);
    const byShop = await get(`/admin/search?q=${shop.handle}`, 'support');
    expect(byShop.sellers.map((x: { id: string }) => x.id)).toEqual([shop.id]);
    const phone = encodeURIComponent(buyer.phone);
    const byPhone = await get(`/admin/search?q=${phone}`, 'support');
    expect(byPhone.users.map((x: { id: string }) => x.id)).toEqual([buyer.id]);
    const finance = await get(`/admin/search?q=${phone}`, 'finance');
    expect(finance).toMatchObject({ users: null, products: null, grievances: null });
    await get('/admin/search?q=a', 'support', 400);
  });

  it('opens a customer with orders and spend, and writes down who opened it', async () => {
    const o = await f.completedOrder();
    await prisma.address.create({
      data: {
        userId: o.buyer.userId,
        name: 'Test Buyer',
        phone: '+919000000001',
        line1: '12 Test Street',
        city: 'Tiruchirappalli',
        pincode: '620001',
        isDefault: true,
      },
    });
    const u = await get(`/admin/users/${o.buyer.userId}`, 'support');
    expect(u).toMatchObject({ orderCount: 1, spentPaise: o.total, shop: null });
    expect(u.orders.map((x: { id: string }) => x.id)).toEqual([o.orderId]);
    expect(u.addresses).toEqual([
      expect.objectContaining({ lines: '12 Test Street', isDefault: true }),
    ]);
    expect(u).not.toHaveProperty('sessions');
    expect(
      await prisma.adminAuditLog.count({
        where: {
          action: 'user.view',
          targetId: o.buyer.userId,
          adminId: staff.support.userId,
        },
      }),
    ).toBe(1);
    await get(`/admin/users/${o.buyer.userId}`, 'finance', 403);
    await get(`/admin/users/${o.orderId}`, 'support', 404);

    const list = await get(
      `/admin/users?show=customers&q=${encodeURIComponent(u.phone)}`,
      'support',
    );
    expect(list.items).toEqual([expect.objectContaining({ id: u.id, orderCount: 1 })]);
    const makers = await get(
      `/admin/users?show=makers&q=${encodeURIComponent(u.phone)}`,
      'support',
    );
    expect(makers.items).toEqual([]);
  });

  it('shows the day a shop was verified, and none before its KYC is approved', async () => {
    const o = await f.completedOrder();
    const reviewedAt = new Date('2026-12-20T06:00:00.000Z');
    await approvedKyc(prisma, o.seller.id);
    const set = (status: 'approved' | 'rejected') =>
      prisma.sellerKyc.update({ where: { sellerId: o.seller.id }, data: { status, reviewedAt } });
    await set('approved');
    for (const role of ['admin', 'support'] as const) {
      const shop = await get(`/admin/sellers/${o.seller.id}`, role);
      expect(shop.verifiedAt).toBe(reviewedAt.toISOString());
    }
    await set('rejected');
    expect((await get(`/admin/sellers/${o.seller.id}`, 'admin')).verifiedAt).toBeNull();
  });

  it('opens a shop; KYC, contact and sales only for the roles that may see them', async () => {
    const o = await f.completedOrder();
    await prisma.sellerKyc.upsert({
      where: { sellerId: o.seller.id },
      update: {},
      create: {
        sellerId: o.seller.id,
        status: 'submitted',
        legalName: 'Test Maker',
        panLast4: '234F',
        bankToken: 'secret-token',
        bankLast4: '6789',
      },
    });
    const admin = await get(`/admin/sellers/${o.seller.id}`, 'admin');
    expect(admin).toMatchObject({ orderCount: 1, salesPaise: o.total });
    expect(admin.owner.phone).toMatch(/^\+91/);
    expect(admin.kyc).toMatchObject({ panLast4: expect.any(String) });
    expect(JSON.stringify(admin)).not.toContain('secret-token');
    expect(admin.products[0]).toMatchObject({ fromPaise: expect.any(Number) });
    expect(admin.history).toEqual(expect.any(Array));

    await prisma.sellerProfile.update({
      where: { id: o.seller.id },
      data: { pickupAddressLine: '12 Secret Street' },
    });
    const ops = await get(`/admin/sellers/${o.seller.id}`, 'ops');
    expect(ops.pickupAddress).toBe('12 Secret Street');
    // Support helps buyers, but doesn't decide KYC: no exact address.
    const support = await get(`/admin/sellers/${o.seller.id}`, 'support');
    expect(support).toMatchObject({
      kyc: null,
      pickupAddress: null,
      salesPaise: null,
      history: null,
    });
    const views = (adminId: string) =>
      prisma.adminAuditLog.count({
        where: { action: 'seller.view', targetId: o.seller.id, adminId },
      });
    expect(await views(staff.support.userId)).toBe(1);
    // The short history on the page shows changes, not who looked.
    expect(admin.history.filter((h: { action: string }) => /view$/.test(h.action))).toEqual([]);
    const finance = await get(`/admin/sellers/${o.seller.id}`, 'finance');
    expect(finance).toMatchObject({
      kyc: null,
      pickupAddress: null,
      ownerName: null,
      owner: { name: null, phone: null },
      salesPaise: o.total,
    });
    // Finance saw no contact details, so there is nothing to write down.
    expect(await views(staff.finance.userId)).toBe(0);
  });

  it('an order shows its buyer, address and commission by role, and says who did what', async () => {
    const o = await f.completedOrder();
    const support = await get(`/admin/orders/${o.orderId}`, 'support');
    expect(support.buyer.phone).toMatch(/^\+91/);
    expect(support.commissionPaise).toBeNull();
    expect(support.gift).toBe(false);
    expect(new Set(support.timeline.map((e: { by: string }) => e.by))).toContain('maker');
    const finance = await get(`/admin/orders/${o.orderId}`, 'finance');
    expect(finance.buyer).toMatchObject({ name: null, phone: null });
    expect(finance.deliveryAddress).toBeNull();
    expect(finance.commissionPaise).toEqual(expect.any(Number));
    const views = await prisma.adminAuditLog.findMany({
      where: { action: 'order.view', targetId: o.orderId },
    });
    expect(views.map((v) => v.adminId)).toEqual([staff.support.userId]);

    const day = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
    const q = `q=${support.code}`;
    const ids = async (query: string) =>
      (await get(`/admin/orders?${q}&${query}`, 'support')).items.map((x: { id: string }) => x.id);
    expect(await ids(`from=${day}&to=${day}`)).toEqual([o.orderId]);
    expect(await ids('to=2020-01-01')).toEqual([]);
    expect(await ids(`mode=${support.fulfilmentMode}`)).toEqual([o.orderId]);
    expect(await ids(`payment=${support.paymentStatus}`)).toEqual([o.orderId]);
    expect(await ids('payment=failed')).toEqual([]);
    expect(await ids('refund=to_approve')).toEqual([]);
    await get('/admin/orders?from=yesterday', 'support', 400);
  });

  it('opens a product with prices and stock; search works across states', async () => {
    const seller = await f.shop();
    const product = await f.product(seller);
    const title = `Findable ${product.id.slice(-8)}`;
    await prisma.product.update({ where: { id: product.id }, data: { title } });
    const p = await get(`/admin/products/${product.id}`, 'ops');
    expect(p).toMatchObject({
      title,
      sold: 0,
      openReports: 0,
      shop: { id: seller.id },
      history: null,
    });
    expect(p.variants[0]).toMatchObject({
      pricePaise: expect.any(Number),
      stock: expect.any(Number),
    });
    const list = await get(
      `/admin/products?moderation=all&q=${encodeURIComponent(title)}`,
      'support',
    );
    expect(list.items.map((x: { id: string }) => x.id)).toEqual([product.id]);
    await get(`/admin/products/${product.id}`, 'finance', 403);
  });

  it('money pages: payout details, reconciliation lines and commission by maker', async () => {
    const o = await f.completedOrder();
    const batch = await prisma.settlementBatch.create({
      data: {
        sellerId: o.seller.id,
        businessDay: new Date('2026-12-20'),
        grossPaise: 100_00n,
        commissionPaise: 10_00n,
        commissionGstPaise: 1_80n,
        tcsPaise: 50n,
        tdsPaise: 10n,
        netPaise: 87_60n,
        lines: {
          create: {
            orderId: o.orderId,
            itemsPaise: 100_00n,
            deliveryPaise: 0n,
            grossPaise: 100_00n,
            commissionPaise: 10_00n,
            commissionGstPaise: 1_80n,
            tcsPaise: 50n,
            tdsPaise: 10n,
            netPaise: 87_60n,
            tcsBps: 50,
            tdsBps: 10,
            commissionGstBps: 1800,
            ratesAt: new Date(),
          },
        },
      },
    });
    const s = await get(`/admin/settlements/${batch.id}`, 'finance');
    expect(s).toMatchObject({
      netPaise: 87_60,
      commissionGstPaise: 1_80,
      shop: { id: o.seller.id },
    });
    expect(s.lines).toEqual([expect.objectContaining({ orderId: o.orderId, netPaise: 87_60 })]);
    const mine = await get(`/admin/settlements?sellerId=${o.seller.id}`, 'finance');
    expect(mine.items.map((b: { id: string }) => b.id)).toEqual([batch.id]);
    await get(`/admin/settlements/${batch.id}`, 'ops', 403);

    const ok = `pay_ok_${batch.id.slice(-12)}`;
    const bad = `pay_bad_${batch.id.slice(-12)}`;
    for (const entityId of [ok, bad]) {
      await prisma.reconciliationItem.create({
        data: {
          entityId,
          type: 'payment',
          amountPaise: 100_00n,
          feePaise: 2_00n,
          taxPaise: 36n,
          settled: true,
          day: new Date('2026-12-20'),
        },
      });
    }
    await prisma.reconciliationIssue.create({
      data: { kind: 'missing_payment', entityId: bad, details: {} },
    });
    const items = await get('/admin/reconciliation/items?type=payment', 'finance');
    const matched = Object.fromEntries(
      items.items.map((i: { entityId: string; matched: boolean }) => [i.entityId, i.matched]),
    );
    expect(matched).toMatchObject({ [ok]: true, [bad]: false });
    const summary = await get('/admin/reconciliation/summary', 'finance');
    expect(summary.openByKind.map((k: { kind: string }) => k.kind)).toContain('missing_payment');

    // Solved, with how: it leaves the open list, once, and the reason stays with it.
    const { id } = await prisma.reconciliationIssue.findFirstOrThrow({ where: { entityId: bad } });
    const solve = (role: keyof typeof staff, reason: string) =>
      f
        .http()
        .post(`/admin/reconciliation/${id}/resolve`)
        .set(f.auth(staff[role].token))
        .set('Idempotency-Key', randomUUID())
        .send({ reason });
    await solve('ops', 'Found it in the next report').expect(403);
    await solve('finance', 'ok').expect(400);
    await solve('finance', 'Found it in the next report').expect(200);
    await solve('finance', 'Found it in the next report').expect(409);
    const ids = async (state: string) =>
      (await get(`/admin/reconciliation?state=${state}`, 'finance')).items;
    expect((await ids('open')).map((i: { id: string }) => i.id)).not.toContain(id);
    expect(await ids('resolved')).toContainEqual(
      expect.objectContaining({ id, resolution: 'Found it in the next report' }),
    );
    expect(await prisma.adminAuditLog.findMany({ where: { targetId: id } })).toMatchObject([
      { action: 'reconciliation.resolve', adminId: staff.finance.userId },
    ]);

    const makers = await get('/admin/commission/makers?days=30', 'finance');
    expect(makers.items.length).toBeGreaterThan(0);
    // The commission page and the dashboard count the same orders on the same days.
    const overview = await get('/admin/overview?days=30', 'finance');
    expect(makers.totalPaise).toBe(
      overview.series.reduce(
        (a: number, d: { commissionPaise: number }) => a + d.commissionPaise,
        0,
      ),
    );
  });

  it('lists staff for admins only, without anything secret', async () => {
    const list = await get('/admin/staff', 'admin');
    const me = list.items.find((s: { userId: string }) => s.userId === staff.admin.userId);
    expect(me).toMatchObject({ role: 'admin', active: true, authenticator: true });
    expect(JSON.stringify(list)).not.toMatch(/secret|tokenHash/i);
    await get('/admin/staff', 'ops', 403);
  });
});
