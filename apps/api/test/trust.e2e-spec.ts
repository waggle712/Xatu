import type { INestApplication } from '@nestjs/common';
import { env } from '../src/config/env.js';
import { KycService } from '../src/modules/profiles/kyc.service.js';
import { GrievancesService } from '../src/modules/trust/grievances.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { clearRateLimits, createTestApp, staffSession } from './support/app.js';
import { flows } from './support/flows.js';
import { readyPhoto } from './support/media.js';
import type { FakeRazorpay } from './support/razorpay.js';

// Prompt 19: seller KYC (badge, payouts), reviews, the reports queue and grievances.
describe('Trust: KYC, reviews, reports, grievances (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let razorpay: FakeRazorpay;
  let categoryId: string;
  let foodCategoryId: string;
  let f: ReturnType<typeof flows>;

  beforeAll(async () => {
    ({ app, razorpay } = await createTestApp());
    prisma = app.get(PrismaService);
    const c = await prisma.category.upsert({
      where: { slug: 'terracotta' },
      update: {},
      create: { slug: 'terracotta', nameEn: 'Terracotta', nameTa: 'சுடுமண்' },
    });
    categoryId = c.id;
    const food = await prisma.category.upsert({
      where: { slug: 'home-food' },
      update: { requiresFssai: true },
      create: {
        slug: 'home-food',
        nameEn: 'Home food',
        nameTa: 'வீட்டு உணவு',
        requiresFssai: true,
      },
    });
    foodCategoryId = food.id;
    f = flows(app, razorpay, categoryId);
  });
  beforeEach(async () => clearRateLimits(app));
  afterAll(async () => app.close());

  const PAN = 'ABCDE1234F';
  const ACCOUNT = '123456789012';
  const kycBody = (extra: object = {}) => ({
    legalName: 'Lakshmi Narayanan',
    pan: PAN,
    bankAccountNumber: ACCOUNT,
    ifsc: 'SBIN0001234',
    ...extra,
  });
  const submitKyc = (token: string, extra: object = {}) =>
    f.http().put('/seller/kyc').set(f.auth(token)).send(kycBody(extra));
  const decideKyc = (token: string, sellerId: string, body: object) =>
    f.http().post(`/admin/kyc/${sellerId}/decide`).set(f.auth(token)).set(f.key()).send(body);

  // ───────────────────────────── KYC ─────────────────────────────

  it('KYC on a site without payments: PAN and bank are not needed, and not kept if sent', async () => {
    const shop = await f.shop();
    const before = env.VERIFICATION_PROVIDER;
    (env as { VERIFICATION_PROVIDER: string }).VERIFICATION_PROVIDER = 'manual';
    try {
      const sent = await submitKyc(shop.token).expect(200);
      expect(sent.body).toMatchObject({
        status: 'submitted',
        legalName: 'Lakshmi Narayanan',
        payoutDetailsRequired: false,
        panLast4: null,
        panVerified: false,
        bankLast4: null,
      });
      await f
        .http()
        .put('/seller/kyc')
        .set(f.auth(shop.token))
        .send({ legalName: 'Lakshmi Narayanan' })
        .expect(200);
      const row = await prisma.sellerKyc.findUniqueOrThrow({ where: { sellerId: shop.id } });
      expect(row).toMatchObject({
        panLast4: null,
        bankToken: null,
        bankLast4: null,
        bankIfsc: null,
      });
      // Staff can approve such a maker: this is how every shop on the first live site opens.
      await decideKyc((await f.staff('ops')).token, shop.id, {
        decision: 'approve',
        note: 'Spoke to the maker',
      }).expect(200);
      expect(
        await prisma.sellerProfile.findUniqueOrThrow({ where: { id: shop.id } }),
      ).toMatchObject({ verificationStatus: 'verified' });
      // Approved or not, such a maker can never be paid out.
      const payout = await app.get(KycService).payoutDetails([shop.id]);
      expect(payout.get(shop.id)?.ready).toBe(false);
    } finally {
      (env as { VERIFICATION_PROVIDER: string }).VERIFICATION_PROVIDER = before;
    }
    // Once payouts exist the details are needed again.
    const missing = await f
      .http()
      .put('/seller/kyc')
      .set(f.auth(shop.token))
      .send({ legalName: 'Lakshmi Narayanan' })
      .expect(422);
    expect(missing.body.error?.code ?? missing.body.code).toBe('payout_details_required');
  });

  it('KYC: stores only PAN last 4 and a bank token; ops approves and the shop shows Verified', async () => {
    const shop = await f.shop();
    const sent = await submitKyc(shop.token).expect(200);
    expect(sent.body).toMatchObject({ status: 'submitted', panLast4: '234F', bankLast4: '9012' });

    const row = await prisma.sellerKyc.findUniqueOrThrow({ where: { sellerId: shop.id } });
    const everything = JSON.stringify(row);
    expect(everything).not.toContain(PAN);
    expect(everything).not.toContain(ACCOUNT);
    expect(row.bankToken).toMatch(/^fake_ba_/);

    // Under review, the maker can't change the details; the badge waits.
    expect((await f.http().get(`/shops/${shop.handle}`)).body.verified).toBe(false);

    const ops = await f.staff('ops');
    const queue = await f.http().get('/admin/kyc').set(f.auth(ops.token)).expect(200);
    const item = queue.body.items.find((i: { sellerId: string }) => i.sellerId === shop.id);
    expect(item).toMatchObject({ status: 'submitted', shop: { handle: shop.handle } });
    expect(JSON.stringify(queue.body)).not.toContain('fake_ba_');

    const ok = await decideKyc(ops.token, shop.id, {
      decision: 'approve',
      note: 'PAN and bank match',
    }).expect(200);
    expect(ok.body.status).toBe('approved');
    expect((await f.http().get(`/shops/${shop.handle}`)).body.verified).toBe(true);

    const audits = await prisma.adminAuditLog.findMany({
      where: { targetType: 'seller_kyc', targetId: shop.id },
    });
    expect(audits.map((a) => a.action)).toEqual(['kyc.approve']);
    const audited = JSON.stringify(audits);
    expect(audited).not.toContain(PAN);
    expect(audited).not.toContain(ACCOUNT);
    expect(audited).not.toContain(row.bankToken!);
    const idem = JSON.stringify(await prisma.idempotencyRecord.findMany());
    expect(idem).not.toContain(PAN);
    expect(idem).not.toContain(ACCOUNT);
  });

  it('KYC: approving a waiting shop opens it (one review), audited; rejecting keeps it waiting', async () => {
    const shop = await f.shop();
    await prisma.sellerProfile.update({ where: { id: shop.id }, data: { status: 'kyc_pending' } });
    const ops = await f.staff('ops');
    await submitKyc(shop.token).expect(200);
    await decideKyc(ops.token, shop.id, { decision: 'reject', reason: 'Blurry PAN' }).expect(200);
    expect((await prisma.sellerProfile.findUniqueOrThrow({ where: { id: shop.id } })).status).toBe(
      'kyc_pending',
    );
    await f.http().get(`/shops/${shop.handle}`).expect(404);

    await submitKyc(shop.token).expect(200);
    await decideKyc(ops.token, shop.id, { decision: 'approve', note: 'All good' }).expect(200);
    const opened = await f.http().get(`/shops/${shop.handle}`).expect(200);
    expect(opened.body).toMatchObject({ verified: true });
    expect((await prisma.sellerProfile.findUniqueOrThrow({ where: { id: shop.id } })).status).toBe(
      'active',
    );
    const audits = await prisma.adminAuditLog.findMany({
      where: { targetType: 'seller', targetId: shop.id, action: 'seller.approve' },
    });
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      adminId: ops.userId,
      before: { status: 'kyc_pending' },
      after: { status: 'active' },
    });
    const changes = await prisma.outboxEvent.findMany({
      where: { topic: 'profiles.shop_status_changed', aggregateId: shop.id },
    });
    expect(changes.map((c) => c.payload)).toContainEqual(
      expect.objectContaining({ from: 'kyc_pending', to: 'active', actor: 'admin' }),
    );
  });

  it('KYC approved before the shop is submitted: submitting opens the shop at once', async () => {
    const owner = await f.user();
    const res = await f
      .http()
      .post('/sellers')
      .set(f.auth(owner.token))
      .send({ businessName: 'Early KYC', handle: `early_${Date.now().toString(36)}`, categoryId })
      .expect(201);
    const sellerId = res.body.id as string;
    await submitKyc(owner.token).expect(200);
    const ops = await f.staff('ops');
    await decideKyc(ops.token, sellerId, { decision: 'approve', note: 'All good' }).expect(200);
    // Still a draft: approving the KYC doesn't open an unfinished shop.
    expect((await prisma.sellerProfile.findUniqueOrThrow({ where: { id: sellerId } })).status).toBe(
      'draft',
    );

    await f
      .http()
      .patch(`/sellers/${sellerId}`)
      .set(f.auth(owner.token))
      .send({
        storyEn: 'Potter.',
        storyTa: 'குயவர்.',
        areaName: 'Woraiyur',
        city: 'Trichy',
        pincode: '620003',
        location: { lat: 10.828512, lng: 78.679534 },
        pickupAddressLine: '12, Kumaran Street',
        pickupLandmark: 'Temple tank',
        openingHours: { mon: [{ open: '09:00', close: '18:00' }] },
      })
      .expect(200);
    const submitted = await f
      .http()
      .post(`/sellers/${sellerId}/submit`)
      .set(f.auth(owner.token))
      .expect(200);
    expect(submitted.body.status).toBe('active');
    const changes = await prisma.outboxEvent.findMany({
      where: { topic: 'profiles.shop_status_changed', aggregateId: sellerId },
      orderBy: { createdAt: 'asc' },
    });
    expect(changes.map((c) => c.payload)).toEqual([
      expect.objectContaining({ from: 'draft', to: 'kyc_pending', actor: 'owner' }),
      expect.objectContaining({ from: 'kyc_pending', to: 'active', actor: 'kyc_approved' }),
    ]);
  });

  it('KYC: approving the KYC of a paused or suspended shop never reopens it', async () => {
    for (const status of ['paused', 'suspended'] as const) {
      const shop = await f.shop();
      await submitKyc(shop.token).expect(200);
      await prisma.sellerProfile.update({ where: { id: shop.id }, data: { status } });
      const ops = await f.staff('ops');
      await decideKyc(ops.token, shop.id, { decision: 'approve', note: 'All good' }).expect(200);
      const row = await prisma.sellerProfile.findUniqueOrThrow({ where: { id: shop.id } });
      expect(row.status).toBe(status);
    }
  });

  it('KYC: rejection needs a reason, keeps the badge off, and the maker can send again', async () => {
    const shop = await f.shop();
    await submitKyc(shop.token).expect(200);
    const ops = await f.staff('ops');
    await decideKyc(ops.token, shop.id, { decision: 'reject' }).expect(400);
    const res = await decideKyc(ops.token, shop.id, {
      decision: 'reject',
      reason: 'Name on PAN does not match the bank account',
    }).expect(200);
    expect(res.body).toMatchObject({ status: 'rejected' });
    await decideKyc(ops.token, shop.id, { decision: 'approve', note: 'oops' }).expect(409);
    expect((await f.http().get(`/shops/${shop.handle}`)).body.verified).toBe(false);
    await submitKyc(shop.token).expect(200);
  });

  it('KYC: nobody decides about their own shop, whatever their role; a colleague can', async () => {
    const shop = await f.shop();
    await prisma.sellerProfile.update({ where: { id: shop.id }, data: { status: 'kyc_pending' } });
    await submitKyc(shop.token).expect(200);
    await prisma.staffMember.create({ data: { userId: shop.userId, role: 'super_admin' } });
    const own = await staffSession(app, shop.token);
    for (const body of [
      { decision: 'approve', note: 'I know this maker' },
      { decision: 'reject', reason: 'Please correct your name' },
      { decision: 'refuse', reason: 'We cannot open this shop' },
    ]) {
      const res = await decideKyc(own, shop.id, body).expect(403);
      expect(res.body.error.code).toBe('own_shop');
    }
    expect(
      await prisma.sellerKyc.findUniqueOrThrow({ where: { sellerId: shop.id } }),
    ).toMatchObject({ status: 'submitted', reviewerId: null });
    const colleague = await f.staff('ops');
    await decideKyc(colleague.token, shop.id, {
      decision: 'approve',
      note: 'Checked by phone',
    }).expect(200);
  });

  it('KYC: a refusal is told apart from a correction, is audited, and new details start again', async () => {
    const shop = await f.shop();
    await submitKyc(shop.token).expect(200);
    const ops = await f.staff('ops');
    await decideKyc(ops.token, shop.id, { decision: 'refuse' }).expect(400);
    const mine = async () =>
      (await f.http().get('/seller/kyc').set(f.auth(shop.token)).expect(200)).body;
    const reason = 'We do not accept resold factory goods';
    await decideKyc(ops.token, shop.id, { decision: 'refuse', reason }).expect(200);
    expect(await mine()).toMatchObject({
      status: 'rejected',
      refused: true,
      rejectionReason: reason,
    });
    const [audit] = await prisma.adminAuditLog.findMany({
      where: { targetType: 'seller_kyc', targetId: shop.id },
    });
    expect(audit).toMatchObject({ action: 'kyc.refuse', reason });
    await submitKyc(shop.token).expect(200);
    expect(await mine()).toMatchObject({ status: 'submitted', refused: false });
    await decideKyc(ops.token, shop.id, {
      decision: 'reject',
      reason: 'Please correct your name',
    }).expect(200);
    expect(await mine()).toMatchObject({ status: 'rejected', refused: false });
  });

  it('KYC: the maker is told about each decision once, in the app and by push', async () => {
    const ops = await f.staff('ops');
    const told = async (userId: string) => {
      await f.settle();
      const rows = await prisma.notification.findMany({
        where: { userId, template: { startsWith: 'shop_' } },
        orderBy: { createdAt: 'asc' },
      });
      return rows.map((r) => r.template);
    };
    // Waiting for review: a correction, a refusal, then the approval that opens it.
    const waiting = await f.shop();
    await prisma.sellerProfile.update({
      where: { id: waiting.id },
      data: { status: 'kyc_pending' },
    });
    for (const body of [
      { decision: 'reject', reason: 'Please correct your name' },
      { decision: 'refuse', reason: 'We cannot open this shop' },
      { decision: 'approve', note: 'Checked by phone' },
    ]) {
      await submitKyc(waiting.token).expect(200);
      await decideKyc(ops.token, waiting.id, body).expect(200);
    }
    expect(await told(waiting.userId)).toEqual([
      'shop_changes_for_seller',
      'shop_refused_for_seller',
      'shop_open_for_seller',
    ]);
    // Already open: only the details were checked.
    const open = await f.shop();
    await submitKyc(open.token).expect(200);
    await decideKyc(ops.token, open.id, { decision: 'approve', note: 'All good' }).expect(200);
    expect(await told(open.userId)).toEqual(['shop_verified_for_seller']);
    // The reason is read in the app, never on a lock screen.
    const inbox = await f.http().get('/me/notifications').set(f.auth(waiting.token)).expect(200);
    expect(inbox.body.items[0]).toMatchObject({
      template: 'shop_open_for_seller',
      title: 'Your shop is open',
    });
    expect(JSON.stringify(inbox.body)).not.toContain('We cannot open this shop');
  });

  it('KYC: only ops and admins decide; makers and support cannot', async () => {
    const shop = await f.shop();
    await submitKyc(shop.token).expect(200);
    const support = await f.staff('support');
    // A maker's app token is not a console session; support has one but not the role.
    await decideKyc(shop.token, shop.id, { decision: 'approve', note: 'Looks fine' }).expect(401);
    await f.http().get('/admin/kyc').set(f.auth(shop.token)).expect(401);
    await decideKyc(support.token, shop.id, { decision: 'approve', note: 'Looks fine' }).expect(
      403,
    );
    await f.http().get('/admin/kyc').set(f.auth(support.token)).expect(403);
  });

  it('KYC: food makers need FSSAI; an expired licence expires the KYC and the badge', async () => {
    const owner = await f.user();
    const res = await f
      .http()
      .post('/sellers')
      .set(f.auth(owner.token))
      .send({
        businessName: 'Food Maker',
        handle: `food_${Date.now().toString(36)}`,
        categoryId: foodCategoryId,
      })
      .expect(201);
    const sellerId = res.body.id as string;
    await prisma.sellerProfile.update({ where: { id: sellerId }, data: { status: 'active' } });
    const needs = await submitKyc(owner.token).expect(422);
    expect(needs.body.error.code).toBe('fssai_required');
    const until = new Date(Date.now() + 200 * 86_400_000).toISOString().slice(0, 10);
    await submitKyc(owner.token, {
      fssaiNumber: '12345678901234',
      fssaiValidUntil: until,
    }).expect(200);
    const ops = await f.staff('ops');
    await decideKyc(ops.token, sellerId, { decision: 'approve', note: 'Licence seen' }).expect(200);

    await prisma.sellerKyc.update({
      where: { sellerId },
      data: { fssaiValidUntil: new Date(Date.now() - 86_400_000) },
    });
    expect(await app.get(KycService).expireDue()).toBeGreaterThanOrEqual(1);
    const k = await prisma.sellerKyc.findUniqueOrThrow({ where: { sellerId } });
    expect(k.status).toBe('expired');
    const p = await prisma.sellerProfile.findUniqueOrThrow({ where: { id: sellerId } });
    expect(p.verificationStatus).toBe('unverified');
  });

  // ───────────────────────────── Reviews ─────────────────────────────

  const review = (token: string, body: object) =>
    f.http().post('/reviews').set(f.auth(token)).set(f.key()).send(body);

  it('reviews: only the buyer, only after completion, once, with public photos', async () => {
    const o = await f.completedOrder(2);
    await review(o.seller.token, { orderItemId: o.orderItemId, rating: 5 }).expect(404);
    await review((await f.user()).token, { orderItemId: o.orderItemId, rating: 5 }).expect(404);
    const photo = await readyPhoto(app, o.buyer.token, 'review_photo');
    const res = await review(o.buyer.token, {
      orderItemId: o.orderItemId,
      rating: 4,
      body: 'Lovely glaze, one tiny chip.',
      photoMediaIds: [photo],
    }).expect(201);
    expect(res.body).toMatchObject({ rating: 4, reply: null });
    expect(res.body.photos).toHaveLength(1);
    await review(o.buyer.token, { orderItemId: o.orderItemId, rating: 1 }).expect(409);

    const product = await f.http().get(`/products/${o.productId}/reviews`).expect(200);
    expect(product.body.summary).toEqual({ average: 4, count: 1 });
    expect(product.body.items[0].body).toBe('Lovely glaze, one tiny chip.');
    const shop = await f.http().get(`/shops/${o.seller.handle}/reviews`).expect(200);
    expect(shop.body.summary.count).toBe(1);

    const mine = await f
      .http()
      .get(`/me/reviews?items=${o.orderItemId}`)
      .set(f.auth(o.buyer.token))
      .expect(200);
    expect(mine.body.items).toHaveLength(1);
  });

  it('reviews: not before the order is completed, nor after 30 days', async () => {
    const old = await f.completedOrder(31 * 24);
    const late = await review(old.buyer.token, { orderItemId: old.orderItemId, rating: 5 });
    expect(late.status).toBe(422);
    expect(late.body.error.code).toBe('review_window_closed');

    const o = await f.completedOrder();
    await prisma.order.update({ where: { id: o.orderId }, data: { status: 'ready_for_pickup' } });
    const early = await review(o.buyer.token, { orderItemId: o.orderItemId, rating: 5 });
    expect(early.status).toBe(422);
    expect(early.body.error.code).toBe('review_not_allowed');
  });

  it('reviews: the maker replies once; nobody else can', async () => {
    const o = await f.completedOrder();
    const r = await review(o.buyer.token, { orderItemId: o.orderItemId, rating: 5 }).expect(201);
    const reply = (token: string) =>
      f
        .http()
        .post(`/reviews/${r.body.id}/reply`)
        .set(f.auth(token))
        .set(f.key())
        .send({ body: 'Thank you!' });
    await reply(o.buyer.token).expect(404);
    await reply((await f.shop()).token).expect(404);
    const res = await reply(o.seller.token).expect(200);
    expect(res.body.reply.body).toBe('Thank you!');
    await reply(o.seller.token).expect(409);
  });

  // ───────────────────────────── Reports queue ─────────────────────────────

  it('reports: a maker reports a review; support hides it and it leaves the ratings', async () => {
    const o = await f.completedOrder();
    const r = await review(o.buyer.token, {
      orderItemId: o.orderItemId,
      rating: 1,
      body: 'Call me on my number, terrible.',
    }).expect(201);
    await f
      .http()
      .post('/reports')
      .set(f.auth(o.buyer.token))
      .send({ target: { type: 'review', id: r.body.id }, reason: 'offensive' })
      .expect(400); // not your own review
    const rep = await f
      .http()
      .post('/reports')
      .set(f.auth(o.seller.token))
      .send({
        target: { type: 'review', id: r.body.id },
        reason: 'other',
        details: 'Abusive and not about the product',
      })
      .expect(201);

    const support = await f.staff('support');
    const queue = await f.http().get('/admin/reports').set(f.auth(support.token)).expect(200);
    expect(queue.body.items.some((i: { id: string }) => i.id === rep.body.id)).toBe(true);
    await f.http().get('/admin/reports').set(f.auth(o.seller.token)).expect(401);

    await f
      .http()
      .post(`/admin/reports/${rep.body.id}/resolve`)
      .set(f.auth(support.token))
      .set(f.key())
      .send({ status: 'actioned', resolution: 'Abusive; hidden.', holdContent: true })
      .expect(204);
    const after = await f.http().get(`/products/${o.productId}/reviews`).expect(200);
    expect(after.body.summary).toEqual({ average: null, count: 0 });
    expect(
      await prisma.adminAuditLog.count({
        where: { action: 'report.actioned', targetId: r.body.id },
      }),
    ).toBe(1);
    await f
      .http()
      .post(`/admin/reports/${rep.body.id}/resolve`)
      .set(f.auth(support.token))
      .set(f.key())
      .send({ status: 'dismissed', resolution: 'Again' })
      .expect(409);
  });

  // ───────────────────────────── Grievances ─────────────────────────────

  it('grievances: officer page (placeholders until configured), form with 48h / 1-month deadlines', async () => {
    const officer = await f.http().get('/grievance-officer').expect(200);
    expect(officer.body.configured).toBe(false);
    const page = await f.http().get('/grievance-officer.html').expect(200);
    expect(page.headers['content-security-policy']).toContain("default-src 'none'");
    expect(page.text).not.toContain('<script');

    const u = await f.user();
    const before = Date.now();
    const g = await f
      .http()
      .post('/grievances')
      .set(f.auth(u.token))
      .set(f.key())
      .send({ category: 'other', description: 'The app showed a wrong price on checkout once.' })
      .expect(201);
    expect(g.body.ticket).toMatch(/^GRV-\d{8}-[A-Z2-9]{5}$/);
    const ack = new Date(g.body.acknowledgeBy).getTime() - before;
    const resolve = new Date(g.body.resolveBy).getTime() - before;
    expect(ack).toBeGreaterThanOrEqual(47.9 * 3600_000);
    expect(ack).toBeLessThanOrEqual(48.1 * 3600_000);
    expect(Math.round(resolve / 86_400_000)).toBe(30);
    const mine = await f.http().get('/me/grievances').set(f.auth(u.token)).expect(200);
    expect(mine.body.items.map((i: { id: string }) => i.id)).toContain(g.body.id);

    // An order the user isn't on can't be attached.
    const o = await f.completedOrder();
    await f
      .http()
      .post('/grievances')
      .set(f.auth(u.token))
      .set(f.key())
      .send({
        category: 'order',
        description: 'Something about an order I am not on.',
        orderId: o.orderId,
      })
      .expect(404);

    const support = await f.staff('support');
    await f
      .http()
      .post(`/admin/grievances/${g.body.id}/acknowledge`)
      .set(f.auth(support.token))
      .set(f.key())
      .send({ note: 'Looking into it' })
      .expect(200);
    const done = await f
      .http()
      .post(`/admin/grievances/${g.body.id}/resolve`)
      .set(f.auth(support.token))
      .set(f.key())
      .send({ resolution: 'Fixed the price rounding in the app.' })
      .expect(200);
    expect(done.body).toMatchObject({ status: 'resolved', acknowledgedAt: expect.any(String) });
    expect(
      await prisma.adminAuditLog.count({ where: { targetType: 'grievance', targetId: g.body.id } }),
    ).toBe(2);
  });

  it('grievances: the daily check counts anything past its deadline', async () => {
    const u = await f.user();
    const g = await f
      .http()
      .post('/grievances')
      .set(f.auth(u.token))
      .set(f.key())
      .send({ category: 'account_privacy', description: 'Please delete my old address data.' })
      .expect(201);
    await prisma.grievance.update({
      where: { id: g.body.id },
      data: {
        createdAt: new Date(Date.now() - 3 * 86_400_000),
        acknowledgeBy: new Date(Date.now() - 1000),
      },
    });
    const late = await app.get(GrievancesService).checkDeadlines();
    expect(late.unacknowledged).toBeGreaterThanOrEqual(1);
  });
});
