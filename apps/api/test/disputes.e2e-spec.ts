import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { SettlementsService } from '../src/modules/ledger/settlements.service.js';
import { DisputesService } from '../src/modules/trust/disputes.service.js';
import { WebhookProcessor } from '../src/modules/payments/webhook.processor.js';
import { OutboxRelay } from '../src/outbox/outbox.relay.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { clearRateLimits, createTestApp, signInNewUser } from './support/app.js';
import { readyPhoto } from './support/media.js';
import { withSlot } from './support/orders.js';
import { type FakeRazorpay, sign, webhookBody } from './support/razorpay.js';

// Prompt 19: disputes within 48 hours of completion. Evidence → maker response → ops decision →
// refund (through the staff refund path) or not. Payout is held while a dispute is open.
// Mithun reviews this (money).
describe('Disputes (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let razorpay: FakeRazorpay;
  let categoryId: string;
  const http = () => request(app.getHttpServer());
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const key = () => ({ 'Idempotency-Key': randomUUID() });
  let n = 0;

  beforeAll(async () => {
    ({ app, razorpay } = await createTestApp());
    prisma = app.get(PrismaService);
    const c = await prisma.category.upsert({
      where: { slug: 'terracotta' },
      update: {},
      create: { slug: 'terracotta', nameEn: 'Terracotta', nameTa: 'சுடுமண்' },
    });
    categoryId = c.id;
  });
  beforeEach(async () => clearRateLimits(app));
  afterAll(async () => app.close());

  async function settle() {
    for (let i = 0; i < 6; i++) {
      await app.get(WebhookProcessor).processPending(0);
      await app.get(OutboxRelay).drain();
    }
  }

  async function user() {
    await clearRateLimits(app);
    return signInNewUser(app);
  }

  async function staff(role: 'support' | 'ops' | 'finance' | 'admin') {
    const u = await user();
    await prisma.staffMember.create({ data: { userId: u.userId, role } });
    return u;
  }

  async function webhook(
    event: Parameters<typeof webhookBody>[0],
    p: Parameters<typeof webhookBody>[1],
  ) {
    const body = webhookBody(event, p);
    await http()
      .post('/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', sign(body))
      .set('x-razorpay-event-id', `evt_${randomUUID().replaceAll('-', '').slice(0, 14)}`)
      .send(body)
      .expect(200);
  }

  /** A paid pickup order of 2 units, handed over through the maker's real flow. */
  async function completedOrder(hoursAgo = 1, price = 45_000n) {
    const owner = await user();
    n += 1;
    const shop = await http()
      .post('/sellers')
      .set(auth(owner.token))
      .send({
        businessName: `Dispute Maker ${n}`,
        handle: `dsp_${Date.now().toString(36)}${n}`,
        categoryId,
      })
      .expect(201);
    await prisma.sellerProfile.update({
      where: { id: shop.body.id },
      data: { status: 'active', areaName: 'Woraiyur', city: 'Trichy', pickupAvailable: true },
    });
    const product = await prisma.product.create({
      data: {
        sellerId: shop.body.id,
        categoryId,
        title: `Dispute pot ${n}`,
        status: 'active',
        moderationStatus: 'live',
        publishedAt: new Date(),
        fulfilmentModes: ['pickup'],
        variants: { create: { pricePaise: price, stock: 5 } },
      },
      include: { variants: true },
    });
    const buyer = await user();
    const total = Number(price) * 2;
    await http()
      .put(`/cart/items/${product.variants[0]!.id}`)
      .set(auth(buyer.token))
      .send({ quantity: 2 })
      .expect(200);
    const order = await http()
      .post('/orders')
      .set(auth(buyer.token))
      .set(key())
      .send(withSlot({ fulfilmentMode: 'pickup', expectedTotalPaise: total }))
      .expect(201);
    const start = await http()
      .post(`/orders/${order.body.id}/pay`)
      .set(auth(buyer.token))
      .set(key())
      .expect(201);
    const captured = razorpay.attempt(start.body.providerOrderId, 'captured');
    await webhook('payment.captured', {
      orderId: start.body.providerOrderId,
      paymentId: captured.id,
      amount: total,
      xatuOrderId: order.body.id,
    });
    await settle();
    const o = {
      seller: { ...owner, id: shop.body.id as string },
      buyer,
      total,
      orderId: order.body.id as string,
    };
    const act = (action: string, body: object = {}) =>
      http()
        .post(`/seller/orders/${o.orderId}/${action}`)
        .set(auth(owner.token))
        .set(key())
        .send(body);
    await act('accept').expect(200);
    await act('preparing').expect(200);
    await act('ready').expect(200);
    const code = (await http().get(`/orders/${o.orderId}`).set(auth(buyer.token))).body.pickupCode;
    await act('complete', { code }).expect(200);
    await settle();
    await prisma.order.update({
      where: { id: o.orderId },
      data: { completedAt: new Date(Date.now() - hoursAgo * 3600_000) },
    });
    return o;
  }
  type Done = Awaited<ReturnType<typeof completedOrder>>;

  const open = (o: Done, body: object = {}, token = o.buyer.token) =>
    http()
      .post(`/orders/${o.orderId}/dispute`)
      .set(auth(token))
      .set(key())
      .send({ reason: 'damaged', description: 'The pot arrived cracked at the rim.', ...body });
  const respond = (o: Done, token = o.seller.token, body: object = {}) =>
    http()
      .post(`/orders/${o.orderId}/dispute/respond`)
      .set(auth(token))
      .set(key())
      .send({ response: 'It was packed well; please share a photo.', ...body });
  const decide = (token: string, disputeId: string, body: object, k = key()) =>
    http().post(`/admin/disputes/${disputeId}/decide`).set(auth(token)).set(k).send(body);
  const statusOf = async (id: string) =>
    (await prisma.order.findUniqueOrThrow({ where: { id } })).status;

  // ───────────────────────────── Opening ─────────────────────────────

  it('the buyer opens a dispute with private evidence; the order is held and the maker told', async () => {
    const o = await completedOrder();
    const photo = await readyPhoto(app, o.buyer.token, 'dispute_evidence');
    const res = await open(o, { evidenceMediaIds: [photo] }).expect(201);
    expect(res.body).toMatchObject({ status: 'awaiting_seller', reason: 'damaged' });
    expect(res.body.evidence).toHaveLength(1);
    expect(new URL(res.body.evidence[0].url).pathname).toMatch(/^\/media\/local\/private\//);
    expect(await statusOf(o.orderId)).toBe('in_dispute');

    // The maker sees the same case, evidence included; nobody else does.
    const seen = await http().get(`/orders/${o.orderId}/dispute`).set(auth(o.seller.token));
    expect(seen.status).toBe(200);
    expect(seen.body.evidence).toHaveLength(1);
    await http()
      .get(`/orders/${o.orderId}/dispute`)
      .set(auth((await user()).token))
      .expect(404);

    await settle();
    const sellerNote = await prisma.notification.findFirst({
      where: { userId: o.seller.userId, template: 'dispute_opened_for_seller' },
    });
    expect(sellerNote).not.toBeNull();
  });

  it('only the buyer, only once, only with their own evidence photos', async () => {
    const o = await completedOrder();
    await open(o, {}, o.seller.token).expect(404);
    await open(o, {}, (await user()).token).expect(404);
    const someoneElses = await readyPhoto(app, o.seller.token, 'dispute_evidence');
    await open(o, { evidenceMediaIds: [someoneElses] }).expect(403);
    const wrongPurpose = await readyPhoto(app, o.buyer.token, 'product_photo');
    await open(o, { evidenceMediaIds: [wrongPurpose] }).expect(422);
    await open(o).expect(201);
    await open(o).expect(409);
  });

  it('refuses after the 48-hour window', async () => {
    const late = await completedOrder(48.1);
    const res = await open(late).expect(422);
    expect(res.body.error.code).toBe('dispute_window_closed');
    expect(await statusOf(late.orderId)).toBe('completed');
  });

  it('a disputed order is not paid out; once decided without refund it settles the next night', async () => {
    const o = await completedOrder(47);
    const d = await open(o).expect(201);
    const settlements = app.get(SettlementsService);
    await settlements.createBatches(new Date(Date.now() + 2 * 3600_000));
    expect(await prisma.settlementLine.count({ where: { orderId: o.orderId } })).toBe(0);

    const ops = await staff('ops');
    await respond(o).expect(200);
    await decide(ops.token, d.body.id, {
      decision: 'no_refund',
      reason: 'Photo shows no damage on delivery.',
    }).expect(200);
    expect(await statusOf(o.orderId)).toBe('completed');
    await settlements.createBatches(new Date(Date.now() + 2 * 3600_000));
    expect(await prisma.settlementLine.count({ where: { orderId: o.orderId } })).toBe(1);
  });

  it('a settled order can no longer be disputed (the window and settlement never overlap)', async () => {
    const o = await completedOrder(49);
    await app.get(SettlementsService).createBatches(new Date());
    expect(await prisma.settlementLine.count({ where: { orderId: o.orderId } })).toBe(1);
    await open(o).expect(422);
  });

  // ───────────────────────────── Maker response ─────────────────────────────

  it('only that maker responds, once; the case then goes to ops', async () => {
    const o = await completedOrder();
    await open(o).expect(201);
    await respond(o, o.buyer.token).expect(404);
    await respond(o, (await user()).token).expect(404);
    const res = await respond(o).expect(200);
    expect(res.body).toMatchObject({
      status: 'under_review',
      sellerResponse: 'It was packed well; please share a photo.',
    });
    await respond(o).expect(409);
  });

  it('with no response by the deadline, the case goes to ops anyway', async () => {
    const o = await completedOrder();
    const d = await open(o).expect(201);
    await prisma.dispute.update({
      where: { id: d.body.id },
      data: { respondBy: new Date(Date.now() - 60_000) },
    });
    expect(await app.get(DisputesService).moveOverdue()).toBeGreaterThanOrEqual(1);
    expect((await prisma.dispute.findUniqueOrThrow({ where: { id: d.body.id } })).status).toBe(
      'under_review',
    );
    await respond(o).expect(409);
  });

  // ───────────────────────────── Ops decision ─────────────────────────────

  it('ops decides a refund: it goes through the staff refund path, audited, idempotent', async () => {
    const o = await completedOrder();
    const d = await open(o).expect(201);
    await respond(o).expect(200);
    const ops = await staff('ops');
    const k = key();
    const body = { decision: 'refund', amountPaise: 20_000, reason: 'One pot chipped, refund it.' };
    const res = await decide(ops.token, d.body.id, body, k).expect(200);
    expect(res.body).toMatchObject({ status: 'resolved_refund', refundPaise: 20_000 });
    const again = await decide(ops.token, d.body.id, body, k).expect(200);
    expect(again.body).toEqual(res.body);

    const refunds = await prisma.refundRequest.findMany({ where: { orderId: o.orderId } });
    expect(refunds).toHaveLength(1);
    expect(refunds[0]).toMatchObject({ kind: 'staff', amountPaise: 20_000n });
    expect(await statusOf(o.orderId)).toBe('partially_refunded');
    expect(
      await prisma.adminAuditLog.count({
        where: { targetType: 'dispute', targetId: d.body.id, action: 'dispute.decide_refund' },
      }),
    ).toBe(1);
    // Decided once: a second, different decision is refused.
    await decide(ops.token, d.body.id, { decision: 'no_refund', reason: 'Changed mind' }).expect(
      409,
    );
  });

  it('ops cannot decide a refund above their limit; finance can, up to what was paid', async () => {
    const o = await completedOrder(1, 400_000n); // ₹8,000 order
    const d = await open(o).expect(201);
    await respond(o).expect(200);
    const ops = await staff('ops');
    const over = await decide(ops.token, d.body.id, {
      decision: 'refund',
      amountPaise: 600_000,
      reason: 'Whole set broken.',
    }).expect(403);
    expect(over.body.error.code).toBe('refund_over_limit');
    const fin = await staff('finance');
    await decide(fin.token, d.body.id, {
      decision: 'refund',
      amountPaise: o.total + 1,
      reason: 'Whole set broken.',
    }).expect(422);
    await decide(fin.token, d.body.id, {
      decision: 'refund',
      amountPaise: o.total,
      reason: 'Whole set broken.',
    }).expect(200);
    expect(await statusOf(o.orderId)).toBe('refunded');
  });

  it('support can see disputes but not decide; buyers and makers cannot use staff routes', async () => {
    const o = await completedOrder();
    const d = await open(o).expect(201);
    const support = await staff('support');
    const list = await http().get('/admin/disputes').set(auth(support.token)).expect(200);
    expect(list.body.items.some((i: { id: string }) => i.id === d.body.id)).toBe(true);
    await decide(support.token, d.body.id, { decision: 'no_refund', reason: 'Not enough' }).expect(
      403,
    );
    for (const token of [o.buyer.token, o.seller.token]) {
      await http().get('/admin/disputes').set(auth(token)).expect(403);
    }
  });

  it('the buyer can withdraw before a decision; the order is completed again', async () => {
    const o = await completedOrder();
    await open(o).expect(201);
    await http()
      .post(`/orders/${o.orderId}/dispute/withdraw`)
      .set(auth(o.seller.token))
      .set(key())
      .expect(404);
    const res = await http()
      .post(`/orders/${o.orderId}/dispute/withdraw`)
      .set(auth(o.buyer.token))
      .set(key())
      .expect(200);
    expect(res.body.status).toBe('withdrawn');
    expect(await statusOf(o.orderId)).toBe('completed');
  });
});
