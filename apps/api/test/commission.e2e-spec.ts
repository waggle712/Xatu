import type { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { clearRateLimits, createTestApp } from './support/app.js';
import { flows } from './support/flows.js';
import type { FakeRazorpay } from './support/razorpay.js';

// Prompt 20: commission rule changes need approval from a second admin.
describe('Commission changes with a second admin (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let razorpay: FakeRazorpay;
  let categoryId: string;
  let f: ReturnType<typeof flows>;

  beforeAll(async () => {
    ({ app, razorpay } = await createTestApp());
    prisma = app.get(PrismaService);
    const c = await prisma.category.upsert({
      where: { slug: 'brass-lamps' },
      update: {},
      create: { slug: 'brass-lamps', nameEn: 'Brass lamps', nameTa: 'பித்தளை விளக்குகள்' },
    });
    categoryId = c.id;
    f = flows(app, razorpay, categoryId);
  });
  beforeEach(async () => clearRateLimits(app));
  afterAll(async () => app.close());

  const propose = (token: string, body: object) =>
    f.http().post('/admin/commission/proposals').set(f.auth(token)).set(f.key()).send(body);
  const decide = (token: string, id: string, decision: 'approve' | 'reject', reason: string) =>
    f
      .http()
      .post(`/admin/commission/proposals/${id}/${decision}`)
      .set(f.auth(token))
      .set(f.key())
      .send({ reason });

  it('a second admin approves; the new rate applies to new orders and closes the old rule', async () => {
    const a = await f.staff('admin');
    const b = await f.staff('super_admin');
    const fin = await f.staff('finance');
    const body = {
      name: 'Brass lamps 8%',
      categoryId,
      rateBps: 800,
      validFrom: new Date().toISOString(),
      reason: 'CA confirmed the brass lamp rate',
    };
    await propose(fin.token, body).expect(403); // finance can view, not propose
    await propose(a.token, { ...body, rateBps: 6000 }).expect(400); // over 50%
    await propose(a.token, { ...body, validFrom: '2020-01-01T00:00:00Z' }).expect(400);

    const p = await propose(a.token, body).expect(201);
    expect(p.body).toMatchObject({ status: 'pending', rateBps: 800 });

    // The proposer can never approve their own change.
    await decide(a.token, p.body.id, 'approve', 'Approving my own change').expect(403);
    const list = await f.http().get('/admin/commission').set(f.auth(fin.token)).expect(200);
    expect(list.body.proposals.some((x: { id: string }) => x.id === p.body.id)).toBe(true);

    const ok = await decide(b.token, p.body.id, 'approve', 'Checked against the CA note').expect(
      201,
    );
    expect(ok.body).toMatchObject({ status: 'approved' });
    expect(ok.body.ruleId).toBeTruthy();
    await decide(b.token, p.body.id, 'approve', 'Approving it a second time').expect(409);

    // A later change for the same category closes this one when it starts.
    const p2 = await propose(b.token, { ...body, name: 'Brass 9%', rateBps: 900 }).expect(201);
    await decide(a.token, p2.body.id, 'approve', 'Second rate change checked').expect(201);
    const rules = await prisma.commissionRule.findMany({
      where: { categoryId },
      orderBy: { validFrom: 'asc' },
    });
    expect(rules.map((r) => r.rateBps)).toEqual([800, 900]);
    expect(rules[0]!.validTo).toEqual(rules[1]!.validFrom);

    // New orders in the category use it.
    const seller = await f.shop();
    const o = await f.paidOrder(seller);
    const item = await prisma.orderItem.findFirstOrThrow({ where: { orderId: o.orderId } });
    expect(item.commissionRuleId).toBe(rules[1]!.id);

    expect(
      await prisma.adminAuditLog.count({
        where: {
          action: { in: ['commission.propose', 'commission.approve'] },
          targetId: { in: [p.body.id, p2.body.id] },
        },
      }),
    ).toBe(4);
  });

  it('a rejected proposal changes nothing', async () => {
    const a = await f.staff('admin');
    const b = await f.staff('admin');
    const before = await prisma.commissionRule.count();
    const p = await propose(a.token, {
      name: 'Default 12%',
      categoryId: null,
      rateBps: 1200,
      validFrom: new Date(Date.now() + 86_400_000).toISOString(),
      reason: 'Trying a higher default',
    }).expect(201);
    const r = await decide(b.token, p.body.id, 'reject', 'Not agreed with the CA yet').expect(201);
    expect(r.body).toMatchObject({ status: 'rejected', ruleId: null });
    expect(await prisma.commissionRule.count()).toBe(before);
  });
});
