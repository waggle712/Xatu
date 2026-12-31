import type { INestApplication } from '@nestjs/common';
import { FLAG_KEYS } from '@xatu/shared';
import { env } from '../src/config/env.js';
import { bucket } from '../src/modules/flags/flags.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { clearRateLimits, createTestApp } from './support/app.js';
import { flows } from './support/flows.js';
import type { FakeRazorpay } from './support/razorpay.js';

// Server feature flags and kill switches (base for prompts 23–30).
describe('Feature flags and kill switches (e2e)', () => {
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
  beforeEach(async () => {
    await clearRateLimits(app);
    await prisma.featureFlag.deleteMany();
  });
  afterAll(async () => {
    await prisma.featureFlag.deleteMany();
    await app.close();
  });

  it('defaults: features off, kill switches on; every key is listed', async () => {
    await f.setFlag('gifts', false);
    await prisma.featureFlag.deleteMany();
    const u = await f.user();
    const res = await f.http().get('/me/flags').set(f.auth(u.token)).expect(200);
    expect(Object.keys(res.body).sort()).toEqual([...FLAG_KEYS].sort());
    expect(res.body.fresh_today).toBe(false);
    expect(res.body.checkout).toBe(true);
    expect((await f.http().get('/flags').expect(200)).body.push_campaigns).toBe(true);
  });

  it('an admin turns a feature on, audited with the reason; ops may not, support may only read', async () => {
    const admin = await f.staff('admin');
    const ops = await f.staff('ops');
    const support = await f.staff('support');
    await f
      .http()
      .post('/admin/flags/fresh_today')
      .set(f.auth(ops.token))
      .set(f.key())
      .send({ enabled: true, reason: 'Pilot in Woraiyur' })
      .expect(403);
    await f
      .http()
      .post('/admin/flags/fresh_today')
      .set(f.auth(support.token))
      .set(f.key())
      .send({ enabled: true, reason: 'Pilot in Woraiyur' })
      .expect(403);
    // The console reads every staff list from `items`; a bare array crashed its page.
    const list = await f.http().get('/admin/flags').set(f.auth(support.token)).expect(200);
    expect(list.body.items.map((x: { key: string }) => x.key)).toEqual([...FLAG_KEYS]);
    await f
      .http()
      .post('/admin/flags/fresh_today')
      .set(f.auth(admin.token))
      .set(f.key())
      .send({ enabled: true, reason: 'x' })
      .expect(400);
    await f
      .http()
      .post('/admin/flags/not_a_flag')
      .set(f.auth(admin.token))
      .set(f.key())
      .send({ enabled: true, reason: 'Pilot in Woraiyur' })
      .expect(400);

    const res = await f
      .http()
      .post('/admin/flags/fresh_today')
      .set(f.auth(admin.token))
      .set(f.key())
      .send({ enabled: true, reason: 'Pilot in Woraiyur' })
      .expect(200);
    expect(res.body).toMatchObject({ key: 'fresh_today', enabled: true, killSwitch: false });
    const u = await f.user();
    expect(
      (await f.http().get('/me/flags').set(f.auth(u.token)).expect(200)).body.fresh_today,
    ).toBe(true);
    const audit = await prisma.adminAuditLog.findFirst({
      where: { action: 'flag.set', targetId: 'fresh_today', adminId: admin.userId },
    });
    expect(audit).toMatchObject({
      reason: 'Pilot in Woraiyur',
      before: { enabled: false, rolloutPercent: 100 },
      after: { enabled: true, rolloutPercent: 100 },
    });
  });

  it('ops can stop checkout with the kill switch: placing an order returns 503', async () => {
    const ops = await f.staff('ops');
    const seller = await f.shop();
    await f
      .http()
      .post('/admin/flags/checkout')
      .set(f.auth(ops.token))
      .set(f.key())
      .send({ enabled: false, reason: 'Payment provider outage' })
      .expect(200);
    expect(
      await prisma.adminAuditLog.count({
        where: { action: 'kill_switch.set', targetId: 'checkout' },
      }),
    ).toBeGreaterThan(0);
    await expect(f.unpaidOrder(seller)).rejects.toThrow(/503/);
    await f.setFlag('checkout', true);
    await f.unpaidOrder(seller);
  });

  it('online orders: off until staff open them, and never open without payment keys', async () => {
    const e = env as { RAZORPAY_KEY_ID: string; NODE_ENV: string };
    const before = { key: e.RAZORPAY_KEY_ID, node: e.NODE_ENV };
    const u = await f.user();
    const seen = async () =>
      (await f.http().get('/me/flags').set(f.auth(u.token)).expect(200)).body.online_orders;
    const seller = await f.shop();
    try {
      e.RAZORPAY_KEY_ID = 'rzp_test_flags';
      expect(await seen()).toBe(false);
      await f.setFlag('online_orders', true);
      expect(await seen()).toBe(true);
      // The live site before payments: staff can't open ordering by mistake, and an order is refused.
      e.RAZORPAY_KEY_ID = '';
      e.NODE_ENV = 'production';
      expect(await seen()).toBe(false);
      await expect(f.unpaidOrder(seller)).rejects.toThrow(/503/);
    } finally {
      e.RAZORPAY_KEY_ID = before.key;
      e.NODE_ENV = before.node;
    }
  });

  it('while ordering is off nothing goes into a bag; it can still be seen and emptied', async () => {
    const e = env as { RAZORPAY_KEY_ID: string; NODE_ENV: string };
    const before = { key: e.RAZORPAY_KEY_ID, node: e.NODE_ENV };
    const seller = await f.shop();
    const variantId = (await f.product(seller, 45_000n)).variants[0]!.id;
    const u = await f.user();
    const put = (quantity: number) =>
      f.http().put(`/cart/items/${variantId}`).set(f.auth(u.token)).send({ quantity });
    await put(1).expect(200);
    const refused = async (code: string) => {
      expect((await put(2).expect(503)).body.error.code).toBe(code);
      const again = await f
        .http()
        .post('/orders/0190c1f2-0000-7000-8000-000000000001/reorder')
        .set(f.auth(u.token))
        .expect(503);
      expect(again.body.error.code).toBe(code);
      const bag = await f.http().get('/cart').set(f.auth(u.token)).expect(200);
      expect(bag.body.lines).toMatchObject([{ quantity: 1 }]);
    };
    try {
      await f.setFlag('checkout', false);
      await refused('temporarily_unavailable');
      await f.setFlag('checkout', true);
      // The live site before payments.
      e.RAZORPAY_KEY_ID = '';
      e.NODE_ENV = 'production';
      await refused('payments_unavailable');
      expect((await put(0).expect(200)).body.lines).toEqual([]);
      await f.http().delete('/cart').set(f.auth(u.token)).expect(204);
    } finally {
      e.RAZORPAY_KEY_ID = before.key;
      e.NODE_ENV = before.node;
      await f.setFlag('checkout', true);
    }
  });

  it('tells the app its newest build: nothing until it is set, per platform, without a login', async () => {
    const e = env as { ANDROID_LATEST_BUILD: number; IOS_LATEST_BUILD: number };
    const latest = async (platform: string) =>
      (await f.http().get('/app/latest').query({ platform }).expect(200)).body;
    expect((await latest('android')).build).toBe(0);
    expect(await latest('ios')).toEqual({ build: 0, storeUrl: null });
    try {
      e.ANDROID_LATEST_BUILD = 9;
      expect(await latest('android')).toEqual({
        build: 9,
        storeUrl: 'https://play.google.com/store/apps/details?id=in.varor.app',
      });
      expect((await latest('ios')).build).toBe(0);
    } finally {
      e.ANDROID_LATEST_BUILD = 0;
    }
    await f.http().get('/app/latest').query({ platform: 'windows' }).expect(400);
    await f.http().get('/app/latest').expect(400);
  });

  it('the seller-signup kill switch stops new shops (503); existing shops are untouched', async () => {
    const existing = await f.shop();
    await f.setFlag('seller_signups', false);
    await expect(f.shop()).rejects.toThrow(/503/);
    // A shop that already exists still sells.
    await f.unpaidOrder(existing);
    await f.setFlag('seller_signups', true);
    await f.shop();
  });

  it('a rollout percentage keeps the same people in', async () => {
    await f.setFlag('gifts', true, 30);
    const u = await f.user();
    const expected = bucket('gifts', u.userId) < 30;
    for (let i = 0; i < 3; i++) {
      expect((await f.http().get('/me/flags').set(f.auth(u.token)).expect(200)).body.gifts).toBe(
        expected,
      );
    }
    // Signed out, a partial rollout is off.
    expect((await f.http().get('/flags').expect(200)).body.gifts).toBe(false);
  });
});
