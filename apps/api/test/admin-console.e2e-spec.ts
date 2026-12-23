import type { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { clearRateLimits, createTestApp } from './support/app.js';
import { flows } from './support/flows.js';
import type { FakeRazorpay } from './support/razorpay.js';

// Prompt 20: console lists, product moderation and audit search.
describe('Admin console lists, moderation and audit search (e2e)', () => {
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

  it('ops holds and restores a product; the audit log finds both with their reasons', async () => {
    const seller = await f.shop();
    const product = await f.product(seller);
    const ops = await f.staff('ops');
    const admin = await f.staff('admin');
    const moderate = (status: string, reason: string) =>
      f
        .http()
        .post(`/admin/products/${product.id}/moderate`)
        .set(f.auth(ops.token))
        .set(f.key())
        .send({ status, reason });

    await moderate('held', 'x').expect(400); // reason too short
    await moderate('held', 'Looks like a copied photo').expect(201);
    await f.http().get(`/products/${product.id}`).expect(404);
    const held = await f
      .http()
      .get('/admin/products?moderation=held')
      .set(f.auth(ops.token))
      .expect(200);
    expect(held.body.items.some((p: { id: string }) => p.id === product.id)).toBe(true);
    await moderate('held', 'Holding it a second time').expect(409);
    await moderate('live', 'Maker sent the original photo').expect(201);
    await f.http().get(`/products/${product.id}`).expect(200);

    const audit = await f
      .http()
      .get(`/admin/audit?action=product.&targetId=${product.id}`)
      .set(f.auth(admin.token))
      .expect(200);
    expect(audit.body.items.map((a: { reason: string }) => a.reason)).toEqual([
      'Maker sent the original photo',
      'Looks like a copied photo',
    ]);
    const byActor = await f
      .http()
      .get(`/admin/audit?actorId=${ops.userId}`)
      .set(f.auth(admin.token))
      .expect(200);
    // Two moderations, authenticator set up, console sign-in.
    expect(byActor.body.items.map((a: { action: string }) => a.action).sort()).toEqual([
      'product.moderate',
      'product.moderate',
      'staff.mfa_enrolled',
      'staff.sign_in',
    ]);
    await f.http().get('/admin/orders?status=nonsense').set(f.auth(admin.token)).expect(400);
  });

  it('lists orders newest first, page by page, though order ids are random', async () => {
    const seller = await f.shop();
    for (let i = 0; i < 6; i++) await f.unpaidOrder(seller);
    const support = await f.staff('support');
    const list = async (query: string) =>
      (
        await f.http().get(`/admin/orders${query}`).set(f.auth(support.token)).expect(200)
      ).body.items.map((o: { id: string }) => o.id) as string[];
    const newestFirst = (
      await prisma.order.findMany({ orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 6 })
    ).map((o) => o.id);
    expect((await list('')).slice(0, 6)).toEqual(newestFirst);
    expect((await list(`?cursor=${newestFirst[1]}`)).slice(0, 4)).toEqual(newestFirst.slice(2));
  });

  it('lists sellers, orders and users with search and cursor pages', async () => {
    const o = await f.completedOrder();
    const support = await f.staff('support');
    const order = await prisma.order.findUniqueOrThrow({ where: { id: o.orderId } });

    const orders = await f
      .http()
      .get(`/admin/orders?q=${order.code}`)
      .set(f.auth(support.token))
      .expect(200);
    expect(orders.body.items).toEqual([
      expect.objectContaining({ id: o.orderId, status: 'completed', totalPaise: o.total }),
    ]);

    const detail = await f
      .http()
      .get(`/admin/orders/${o.orderId}`)
      .set(f.auth(support.token))
      .expect(200);
    expect(detail.body).toMatchObject({ code: order.code, totalPaise: o.total });
    expect(detail.body.items).toHaveLength(1);
    expect(detail.body.timeline.map((e: { to: string }) => e.to)).toContain('completed');
    expect(detail.body.payments[0]).toMatchObject({ status: expect.any(String) });

    const seller = await prisma.sellerProfile.findUniqueOrThrow({ where: { id: o.seller.id } });
    const sellers = await f
      .http()
      .get(`/admin/sellers?q=${seller.handle}`)
      .set(f.auth(support.token))
      .expect(200);
    expect(sellers.body.items.map((s: { id: string }) => s.id)).toEqual([seller.id]);

    const buyer = await prisma.user.findUniqueOrThrow({ where: { id: o.buyer.userId } });
    const users = await f
      .http()
      .get(`/admin/users?q=${encodeURIComponent(buyer.phone)}`)
      .set(f.auth(support.token))
      .expect(200);
    expect(users.body.items.map((u: { id: string }) => u.id)).toEqual([buyer.id]);

    const all = await f.http().get('/admin/users').set(f.auth(support.token)).expect(200);
    if (all.body.nextCursor) {
      const next = await f
        .http()
        .get(`/admin/users?cursor=${all.body.nextCursor}`)
        .set(f.auth(support.token))
        .expect(200);
      expect(next.body.items[0].id < all.body.nextCursor).toBe(true);
    }
  });
});
