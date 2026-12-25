import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { StaffService } from '../src/modules/admin/staff.service.js';
import { FinanceService } from '../src/modules/ledger/finance.service.js';
import { LedgerService } from '../src/modules/ledger/ledger.service.js';
import { SettlementsService } from '../src/modules/ledger/settlements.service.js';
import { NotificationsService } from '../src/modules/notifications/notifications.service.js';
import { PaymentsPoller } from '../src/modules/payments/payments.poller.js';
import { WebhookProcessor } from '../src/modules/payments/webhook.processor.js';
import { OutboxRelay } from '../src/outbox/outbox.relay.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { approvedKyc } from './support/kyc.js';
import { clearRateLimits, createTestApp, signInNewUser, staffSession } from './support/app.js';
import { withSlot } from './support/orders.js';
import { type FakeRazorpay, sign, webhookBody } from './support/razorpay.js';

// Prompt 18: staff refunds (full and partial, role limits, approvals), the maker cancelling
// after acceptance, and the ledger / settlements staying correct. Mithun reviews this.
describe('Refunds and cancellations (e2e)', () => {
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

  async function staff(role: 'support' | 'ops' | 'finance' | 'admin' | 'super_admin') {
    const u = await user();
    await prisma.staffMember.create({ data: { userId: u.userId, role } });
    return { ...u, appToken: u.token, token: await staffSession(app, u.token) };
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

  /** A paid (placed) pickup order of 2 units. */
  async function paidOrder(price = 45_000n) {
    const owner = await user();
    n += 1;
    const shop = await http()
      .post('/sellers')
      .set(auth(owner.token))
      .send({
        businessName: `Refund Maker ${n}`,
        handle: `rfd_${Date.now().toString(36)}${n}`,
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
        title: `Refund pot ${n}`,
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
    return {
      seller: { ...owner, id: shop.body.id as string },
      buyer,
      total,
      variantId: product.variants[0]!.id,
      orderId: order.body.id as string,
      paymentId: start.body.paymentId as string,
      providerPaymentId: captured.id,
      providerOrderId: start.body.providerOrderId as string,
    };
  }
  type Paid = Awaited<ReturnType<typeof paidOrder>>;

  const sellerAction = (o: Paid, action: string, body: object = {}) =>
    http()
      .post(`/seller/orders/${o.orderId}/${action}`)
      .set(auth(o.seller.token))
      .set(key())
      .send(body);

  /** Through the maker's real flow: accept, make, ready, hand over with the buyer's code. */
  async function handOver(o: Paid, hoursAgo = 0) {
    await sellerAction(o, 'accept').expect(200);
    await sellerAction(o, 'preparing').expect(200);
    await sellerAction(o, 'ready').expect(200);
    const code = (await http().get(`/orders/${o.orderId}`).set(auth(o.buyer.token))).body
      .pickupCode;
    await sellerAction(o, 'complete', { code }).expect(200);
    await settle();
    if (hoursAgo) {
      await prisma.order.update({
        where: { id: o.orderId },
        data: { completedAt: new Date(Date.now() - hoursAgo * 3600_000) },
      });
    }
  }

  const refund = (token: string, o: Paid, amountPaise: number, reason = 'Item arrived chipped') =>
    http()
      .post(`/admin/orders/${o.orderId}/refunds`)
      .set(auth(token))
      .set(key())
      .send({ amountPaise, reason });

  /** Razorpay confirms every refund of this payment. */
  async function razorpayProcesses(o: Paid) {
    for (const r of await prisma.refundRequest.findMany({
      where: { paymentId: o.paymentId, status: 'processing' },
    })) {
      await webhook('refund.processed', {
        orderId: o.providerOrderId,
        paymentId: o.providerPaymentId,
        amount: Number(r.amountPaise),
        xatuOrderId: o.orderId,
        refundId: r.providerRefundId!,
        receipt: r.id,
      });
    }
    await settle();
  }

  const net = async (code: string, refs?: string[]) => {
    const rows = await prisma.$queryRaw<{ net: bigint }[]>`
      SELECT COALESCE(SUM(CASE WHEN e.direction = 'credit' THEN e.amount_paise ELSE -e.amount_paise END), 0)::bigint AS net
      FROM ledger_entries e
      JOIN ledger_accounts a ON a.id = e.account_id
      JOIN ledger_transactions t ON t.id = e.transaction_id
      WHERE a.code = ${code} AND (${refs ?? null}::text[] IS NULL OR t.reference_id = ANY(${refs ?? null}::text[]))`;
    return rows[0]!.net;
  };
  const statusOf = async (id: string) =>
    (await prisma.order.findUniqueOrThrow({ where: { id } })).status;

  async function payOut(sellerId: string) {
    const batch = await prisma.settlementBatch.findFirstOrThrow({ where: { sellerId } });
    const admin = await user();
    await prisma.user.update({ where: { id: admin.userId }, data: { roles: ['buyer', 'admin'] } });
    const phone = (await prisma.user.findUniqueOrThrow({ where: { id: admin.userId } })).phone;
    const finance = app.get(FinanceService);
    await approvedKyc(prisma, sellerId);
    await finance.approve({ batchIds: [batch.id], adminPhone: phone, reason: 'Checked' });
    await finance.exportCsv({ adminPhone: phone, reason: 'Bank upload' });
    await finance.markPaid({
      batchId: batch.id,
      adminPhone: phone,
      reference: 'UTR1',
      reason: 'Sent',
    });
    return batch;
  }

  // ───────────────────────────── Who may refund ─────────────────────────────

  it('only staff with a console session can refund; an app token never works', async () => {
    const o = await paidOrder();
    await handOver(o);
    const fin = await staff('finance');
    for (const token of [o.buyer.token, o.seller.token, (await user()).token, fin.appToken]) {
      await refund(token, o, 1_000).expect(401);
      await http().get(`/admin/orders/${o.orderId}/refunds`).set(auth(token)).expect(401);
    }
    expect(await prisma.refundRequest.count({ where: { orderId: o.orderId } })).toBe(0);
  });

  // ───────────────────────────── Full refund ─────────────────────────────

  it('finance refunds a whole handed-over order: Razorpay, order refunded, ledger balanced, never settled', async () => {
    const o = await paidOrder();
    await handOver(o, 50);
    const fin = await staff('finance');
    const res = await refund(fin.token, o, o.total).expect(201);
    expect(res.body).toMatchObject({ status: 'approved', kind: 'staff', amountPaise: o.total });
    expect(await statusOf(o.orderId)).toBe('refunded');
    await settle(); // refund.approved → Razorpay
    expect(razorpay.refunds.get(o.providerPaymentId)).toHaveLength(1);
    expect(razorpay.refunds.get(o.providerPaymentId)![0]).toMatchObject({ amount: o.total });
    await razorpayProcesses(o);
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: o.paymentId } })).status).toBe(
      'refunded',
    );

    const refundId = res.body.id as string;
    expect(await net(`seller_payable:${o.seller.id}`)).toBe(0n);
    expect(await net('customer_receipts', [o.orderId, o.paymentId, refundId])).toBe(0n);
    const kinds = (
      await prisma.ledgerTransaction.findMany({
        where: { referenceId: { in: [o.orderId, refundId] } },
      })
    ).map((t) => t.kind);
    expect(kinds.sort()).toEqual(['refund', 'seller_payable', 'seller_payable_refund']);

    await app.get(SettlementsService).createBatches(new Date());
    expect(await prisma.settlementLine.count({ where: { orderId: o.orderId } })).toBe(0);
    // Running the backfill again changes nothing.
    await app.get(LedgerService).backfill();
    expect(await prisma.ledgerTransaction.count({ where: { referenceId: refundId } })).toBe(2);

    const audit = await prisma.adminAuditLog.findMany({ where: { targetId: refundId } });
    expect(audit).toMatchObject([
      { action: 'refund.create_approved', adminId: fin.userId, reason: 'Item arrived chipped' },
    ]);
    await refund(fin.token, o, 100).expect(409); // already fully refunded
  });

  // ───────────────────────────── Partial refund ─────────────────────────────

  it('support refunds part of it; the rest settles net and the maker is owed nothing after payout', async () => {
    const o = await paidOrder(); // ₹900
    await handOver(o, 50);
    const sup = await staff('support');
    const res = await refund(sup.token, o, 50_000).expect(201); // ₹500, within ₹2,000
    expect(res.body.status).toBe('approved');
    expect(await statusOf(o.orderId)).toBe('partially_refunded');
    await settle();
    await razorpayProcesses(o);
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: o.paymentId } })).status).toBe(
      'partially_refunded',
    );
    const pay = await http()
      .get(`/orders/${o.orderId}/payment`)
      .set(auth(o.buyer.token))
      .expect(200);
    expect(pay.body.payment).toMatchObject({ refundedPaise: 50_000, status: 'partially_refunded' });

    await app.get(SettlementsService).createBatches(new Date());
    const line = await prisma.settlementLine.findUniqueOrThrow({ where: { orderId: o.orderId } });
    expect(line.grossPaise).toBe(BigInt(o.total - 50_000));
    expect(line.itemsPaise + line.deliveryPaise).toBe(BigInt(o.total - 50_000));
    await payOut(o.seller.id);
    expect(await net(`seller_payable:${o.seller.id}`)).toBe(0n);
    // No refunds after the order is paid out (clawback isn't supported yet).
    const late = await refund(sup.token, o, 1_000).expect(409);
    expect(late.body.error.code).toBe('order_settled');
  });

  // ───────────────────────────── Limits and approvals ─────────────────────────────

  it('the support limit is per order; above it the refund waits, and finance approves or rejects', async () => {
    const o = await paidOrder(150_000n); // ₹3,000
    await handOver(o);
    const sup = await staff('support');
    await refund(sup.token, o, 150_000).expect(201); // ₹1,500
    await settle();
    await razorpayProcesses(o);
    // ₹1,500 + ₹1,000 > ₹2,000 for this order: waits, nothing sent.
    const big = await refund(sup.token, o, 100_000).expect(201);
    expect(big.body.status).toBe('requested');
    await settle();
    expect(razorpay.refunds.get(o.providerPaymentId)).toHaveLength(1);
    expect(await statusOf(o.orderId)).toBe('partially_refunded');

    // Support can't approve; the requester can't approve their own; finance can.
    await http()
      .post(`/admin/refunds/${big.body.id}/approve`)
      .set(auth(sup.token))
      .set(key())
      .send({ reason: 'Looks fine to me' })
      .expect(403);
    await prisma.staffMember.update({ where: { userId: sup.userId }, data: { role: 'finance' } });
    const own = await http()
      .post(`/admin/refunds/${big.body.id}/approve`)
      .set(auth(sup.token))
      .set(key())
      .send({ reason: 'Approving my own' })
      .expect(403);
    expect(own.body.error.code).toBe('refund_needs_another_approver');
    await prisma.staffMember.update({ where: { userId: sup.userId }, data: { role: 'support' } });
    const fin = await staff('finance');
    const ok = await http()
      .post(`/admin/refunds/${big.body.id}/approve`)
      .set(auth(fin.token))
      .set(key())
      .send({ reason: 'Photos confirm damage' })
      .expect(200);
    expect(ok.body).toMatchObject({ status: 'approved', approvedById: fin.userId });
    await settle();
    expect(razorpay.refunds.get(o.providerPaymentId)).toHaveLength(2);
    await http()
      .post(`/admin/refunds/${big.body.id}/reject`)
      .set(auth(fin.token))
      .set(key())
      .send({ reason: 'Too late now' })
      .expect(409);

    // A waiting refund can be rejected instead.
    await razorpayProcesses(o);
    const third = await refund(sup.token, o, 10_000).expect(201);
    expect(third.body.status).toBe('requested');
    await http()
      .post(`/admin/refunds/${third.body.id}/reject`)
      .set(auth(fin.token))
      .set(key())
      .send({ reason: 'Not justified' })
      .expect(200);
    await settle();
    expect(razorpay.refunds.get(o.providerPaymentId)).toHaveLength(2);

    const actions = (
      await prisma.adminAuditLog.findMany({
        where: { targetType: 'refund_request', targetId: { in: [big.body.id, third.body.id] } },
        orderBy: { createdAt: 'asc' },
      })
    ).map((a) => a.action);
    expect(actions).toEqual([
      'refund.request',
      'refund.approve',
      'refund.request',
      'refund.reject',
    ]);
  });

  it('refuses more than is left, refunds before handover, and a second refund while one is open', async () => {
    const o = await paidOrder();
    await sellerAction(o, 'accept').expect(200);
    const fin = await staff('finance');
    const early = await refund(fin.token, o, 1_000).expect(409);
    expect(early.body.error.code).toBe('refund_not_allowed');

    await sellerAction(o, 'preparing').expect(200);
    await sellerAction(o, 'ready').expect(200);
    const code = (await http().get(`/orders/${o.orderId}`).set(auth(o.buyer.token))).body
      .pickupCode;
    await sellerAction(o, 'complete', { code }).expect(200);

    const tooMuch = await refund(fin.token, o, o.total + 1).expect(422);
    expect(tooMuch.body.error.details).toMatchObject({ remainingPaise: o.total });
    // Two at once: exactly one goes through.
    const both = await Promise.all([refund(fin.token, o, 10_000), refund(fin.token, o, 20_000)]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(both.find((r) => r.status === 409)!.body.error.code).toBe('refund_in_progress');
  });

  it('settlement waits while a refund is open, then settles what is left', async () => {
    const o = await paidOrder();
    await handOver(o, 50);
    const sup = await staff('support');
    await refund(sup.token, o, 20_000).expect(201);
    await settle(); // sent; Razorpay hasn't confirmed yet
    await app.get(SettlementsService).createBatches(new Date());
    expect(await prisma.settlementLine.count({ where: { orderId: o.orderId } })).toBe(0);
    await razorpayProcesses(o);
    await app.get(SettlementsService).createBatches(new Date(Date.now() + 86_400_000));
    const line = await prisma.settlementLine.findUniqueOrThrow({ where: { orderId: o.orderId } });
    expect(line.grossPaise).toBe(BigInt(o.total - 20_000));
  });

  // ───────────────────────────── Try again ─────────────────────────────

  const retry = (token: string, id: string, reason = 'Razorpay balance topped up') =>
    http().post(`/admin/refunds/${id}/retry`).set(auth(token)).set(key()).send({ reason });

  /** Razorpay takes the order's only refund, then fails it. Returns our row for it. */
  async function razorpayFails(o: Paid) {
    await settle();
    const atRazorpay = razorpay.refunds.get(o.providerPaymentId)!.at(-1)!;
    atRazorpay.status = 'failed';
    await webhook('refund.failed', {
      orderId: o.providerOrderId,
      paymentId: o.providerPaymentId,
      amount: atRazorpay.amount,
      xatuOrderId: o.orderId,
      refundId: atRazorpay.id,
      receipt: atRazorpay.receipt!,
    });
    await settle();
    const row = await prisma.refundRequest.findUniqueOrThrow({
      where: { id: atRazorpay.receipt! },
    });
    expect(row.status).toBe('failed');
    return { row, atRazorpay };
  }
  /** Razorpay says a refund it had failed went through after all. */
  async function lateSuccess(o: Paid, f: Awaited<ReturnType<typeof razorpayFails>>) {
    f.atRazorpay.status = 'processed';
    await webhook('refund.processed', {
      orderId: o.providerOrderId,
      paymentId: o.providerPaymentId,
      amount: f.atRazorpay.amount,
      xatuOrderId: o.orderId,
      refundId: f.atRazorpay.id,
      receipt: f.row.id,
    });
    await settle();
  }
  const refundedTwice = (paymentId: string) =>
    prisma.reconciliationIssue.findMany({
      where: { kind: 'refunded_twice', details: { path: ['paymentId'], equals: paymentId } },
    });
  /** The poller's next pass, once the new refund's first wait is over. */
  async function nextPass(id: string) {
    await prisma.$executeRaw`UPDATE refund_requests SET updated_at = now() - interval '2 minutes' WHERE id = ${id}::uuid`;
    await app.get(PaymentsPoller).pollOnce();
  }

  it('a refund Razorpay failed: the maker waits, and Try again sends one new refund', async () => {
    const o = await paidOrder();
    await handOver(o, 50);
    const sup = await staff('support');
    const fin = await staff('finance');
    await refund(sup.token, o, 20_000).expect(201);
    const { row } = await razorpayFails(o);

    // The buyer is still owed ₹200: the maker is not paid it, and nobody refunds it a second way.
    await app.get(SettlementsService).createBatches(new Date());
    expect(await prisma.settlementLine.count({ where: { orderId: o.orderId } })).toBe(0);
    const byHand = await refund(fin.token, o, 20_000).expect(409);
    expect(byHand.body.error.code).toBe('refund_in_progress');

    await retry(sup.token, row.id).expect(403);
    const two = await Promise.all([retry(fin.token, row.id), retry(fin.token, row.id)]);
    expect(two.map((r) => r.status).sort()).toEqual([200, 409]);
    const made = two.find((r) => r.status === 200)!.body;
    expect(made).toMatchObject({ status: 'approved', kind: 'staff', amountPaise: 20_000 });
    expect(made.requestedById).toBe(sup.userId);
    const old = await prisma.refundRequest.findUniqueOrThrow({ where: { id: row.id } });
    expect(old).toMatchObject({ status: 'failed', replacedById: made.id });
    const waiting = await http().get('/admin/refunds/waiting').set(auth(fin.token)).expect(200);
    expect(waiting.body.items.map((w: { id: string }) => w.id)).not.toContain(row.id);

    await nextPass(made.id);
    expect(razorpay.refunds.get(o.providerPaymentId)).toHaveLength(2);
    await razorpayProcesses(o);
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: o.paymentId } })).status).toBe(
      'partially_refunded',
    );
    await app.get(SettlementsService).createBatches(new Date(Date.now() + 86_400_000));
    const line = await prisma.settlementLine.findUniqueOrThrow({ where: { orderId: o.orderId } });
    expect(line.grossPaise).toBe(BigInt(o.total - 20_000));
    const audit = await prisma.adminAuditLog.findMany({
      where: { targetId: row.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(audit).toMatchObject([
      { action: 'refund.create_approved' },
      { action: 'refund.retry', adminId: fin.userId, reason: 'Razorpay balance topped up' },
    ]);
    await retry(fin.token, made.id).expect(409); // it went through: nothing to try again
  });

  it('Try again on a whole-order refund and on an automatic one; both reach the buyer', async () => {
    const fin = await staff('finance');
    const whole = await paidOrder();
    await handOver(whole, 50);
    await refund(fin.token, whole, whole.total).expect(201);
    const cancelled = await paidOrder();
    await sellerAction(cancelled, 'accept').expect(200);
    await sellerAction(cancelled, 'cancel', { reason: 'damaged' }).expect(200);
    for (const o of [whole, cancelled]) {
      const { row } = await razorpayFails(o);
      const made = (await retry(fin.token, row.id).expect(200)).body;
      expect(made).toMatchObject({ kind: row.kind, amountPaise: o.total });
      await nextPass(made.id);
      expect(razorpay.refunds.get(o.providerPaymentId)).toHaveLength(2);
      await razorpayProcesses(o);
      expect((await prisma.payment.findUniqueOrThrow({ where: { id: o.paymentId } })).status).toBe(
        'refunded',
      );
      expect(await net(`seller_payable:${o.seller.id}`)).toBe(0n);
    }
  });

  it('Try again asks Razorpay first: a refund that did go through is never sent twice', async () => {
    const o = await paidOrder();
    await handOver(o, 50);
    const fin = await staff('finance');
    await refund(fin.token, o, 20_000).expect(201);
    const { row, atRazorpay } = await razorpayFails(o);

    razorpay.refundsDown = true;
    try {
      const down = await retry(fin.token, row.id).expect(503);
      expect(down.body.error.code).toBe('razorpay_unavailable');
    } finally {
      razorpay.refundsDown = false;
    }
    expect(await prisma.refundRequest.count({ where: { paymentId: o.paymentId } })).toBe(1);

    atRazorpay.status = 'processed';
    const res = await retry(fin.token, row.id).expect(200);
    expect(res.body).toMatchObject({ id: row.id, status: 'completed' });
    expect(razorpay.refunds.get(o.providerPaymentId)).toHaveLength(1);
    expect(await prisma.refundRequest.count({ where: { paymentId: o.paymentId } })).toBe(1);
  });

  it('the failed refund goes through before its replacement is sent: nothing more is sent', async () => {
    const o = await paidOrder();
    await handOver(o, 50);
    const fin = await staff('finance');
    await refund(fin.token, o, 20_000).expect(201);
    const first = await razorpayFails(o);
    const second = (await retry(fin.token, first.row.id).expect(200)).body;
    await nextPass(second.id);
    const failedToo = await razorpayFails(o);
    expect(failedToo.row.id).toBe(second.id);
    const third = (await retry(fin.token, second.id).expect(200)).body;

    first.atRazorpay.status = 'processed'; // the very first one, two tries back
    await nextPass(third.id);
    await settle();
    expect(razorpay.refunds.get(o.providerPaymentId)).toHaveLength(2);
    const rows = await prisma.refundRequest.findMany({
      where: { paymentId: o.paymentId },
      orderBy: { createdAt: 'asc' },
    });
    expect(rows).toMatchObject([
      { id: first.row.id, status: 'completed', replacedById: null },
      { id: second.id, status: 'failed', replacedById: third.id },
      {
        id: third.id,
        status: 'rejected',
        replacedById: first.row.id,
        failureReason: 'earlier_refund_went_through',
      },
    ]);
    await app.get(SettlementsService).createBatches(new Date(Date.now() + 86_400_000));
    const line = await prisma.settlementLine.findUniqueOrThrow({ where: { orderId: o.orderId } });
    expect(line.grossPaise).toBe(BigInt(o.total - 20_000));
    expect(await refundedTwice(o.paymentId)).toHaveLength(0);

    // The second one goes through as well, long after: staff see that one.
    await lateSuccess(o, failedToo);
    expect(await refundedTwice(o.paymentId)).toMatchObject([
      { entityId: failedToo.atRazorpay.id, details: { otherRefundId: first.atRazorpay.id } },
    ]);
  });

  it('two failed refunds both go through: one is recorded, the other is shown to staff', async () => {
    const fin = await staff('finance');
    const failTwice = async () => {
      const o = await paidOrder();
      await handOver(o, 50);
      await refund(fin.token, o, 20_000).expect(201);
      const first = await razorpayFails(o);
      const second = (await retry(fin.token, first.row.id).expect(200)).body;
      await nextPass(second.id);
      return { o, first, second: await razorpayFails(o) };
    };
    const statuses = async (o: Paid) =>
      (
        await prisma.refundRequest.findMany({
          where: { paymentId: o.paymentId },
          orderBy: { createdAt: 'asc' },
        })
      ).map((r) => r.status);

    // Both before the third one is sent.
    const a = await failTwice();
    const third = (await retry(fin.token, a.second.row.id).expect(200)).body;
    await lateSuccess(a.o, a.first);
    await lateSuccess(a.o, a.second);
    await nextPass(third.id);
    await settle();
    expect(razorpay.refunds.get(a.o.providerPaymentId)).toHaveLength(2);
    expect(await statuses(a.o)).toEqual(['failed', 'completed', 'rejected']);
    expect(await refundedTwice(a.o.paymentId)).toMatchObject([
      { entityId: a.first.atRazorpay.id, details: { otherRefundId: a.second.atRazorpay.id } },
    ]);

    // Both before staff press Try again: nothing new is made.
    const b = await failTwice();
    await lateSuccess(b.o, b.first);
    await lateSuccess(b.o, b.second);
    await retry(fin.token, b.second.row.id).expect(200);
    await settle();
    expect(razorpay.refunds.get(b.o.providerPaymentId)).toHaveLength(2);
    expect(await statuses(b.o)).toEqual(['failed', 'completed']);
    expect(await refundedTwice(b.o.paymentId)).toMatchObject([{ entityId: b.first.atRazorpay.id }]);
  });

  it('the failed refund goes through after its replacement was sent: staff see it, once', async () => {
    const fin = await staff('finance');
    const issues = (id: string) => prisma.reconciliationIssue.findMany({ where: { entityId: id } });
    const start = async () => {
      const o = await paidOrder();
      await handOver(o, 50);
      await refund(fin.token, o, 20_000).expect(201);
      const first = await razorpayFails(o);
      const made = (await retry(fin.token, first.row.id).expect(200)).body;
      return { o, first, made };
    };
    // Razorpay tells us later.
    const { o, first, made } = await start();
    await nextPass(made.id);
    await razorpayProcesses(o);
    expect(await issues(first.atRazorpay.id)).toHaveLength(0);
    for (let i = 0; i < 2; i++) await lateSuccess(o, first);
    expect(await issues(first.atRazorpay.id)).toMatchObject([
      {
        kind: 'refunded_twice',
        resolvedAt: null,
        details: { orderId: o.orderId, paymentId: o.paymentId, amountPaise: 20_000 },
      },
    ]);
    // Not the maker's loss: the payout takes the refund off once.
    await app.get(SettlementsService).createBatches(new Date(Date.now() + 86_400_000));
    const line = await prisma.settlementLine.findUniqueOrThrow({ where: { orderId: o.orderId } });
    expect(line.grossPaise).toBe(BigInt(o.total - 20_000));

    // Or it happens in the very moment the replacement is being sent.
    const b = await start();
    const create = razorpay.createRefund.bind(razorpay);
    razorpay.createRefund = async (input) => {
      const sent = await create(input);
      b.first.atRazorpay.status = 'processed';
      return sent;
    };
    try {
      await nextPass(b.made.id);
    } finally {
      razorpay.createRefund = create;
    }
    expect(razorpay.refunds.get(b.o.providerPaymentId)).toHaveLength(2);
    expect(await issues(b.first.atRazorpay.id)).toMatchObject([{ kind: 'refunded_twice' }]);
  });

  it('Try again on a refund Razorpay refused sends the same one on the next pass, not hours later', async () => {
    const o = await paidOrder();
    await handOver(o, 50);
    const fin = await staff('finance');
    razorpay.refundRefusal = 'Your account does not have enough balance.';
    try {
      const { id } = (await refund(fin.token, o, 20_000).expect(201)).body;
      await settle();
      const tooSoon = await retry(fin.token, id).expect(409); // tried a moment ago
      expect(tooSoon.body.error.code).toBe('refund_just_tried');
      await prisma.$executeRaw`UPDATE refund_requests SET attempts = 40, updated_at = now() - interval '1 hour' WHERE id = ${id}::uuid`;
      razorpay.refundRefusal = null;
      await app.get(PaymentsPoller).pollOnce();
      expect(razorpay.refunds.get(o.providerPaymentId) ?? []).toHaveLength(0); // 6-hour gap
      expect((await retry(fin.token, id).expect(200)).body).toMatchObject({ id });
      await app.get(PaymentsPoller).pollOnce();
      expect(razorpay.refunds.get(o.providerPaymentId)).toHaveLength(1);
      await retry(fin.token, id).expect(409); // Razorpay has it now
    } finally {
      razorpay.refundRefusal = null;
    }
    // A refund that still waits for approval can't be pushed through this way.
    const other = await paidOrder(150_000n);
    await handOver(other);
    const sup = await staff('support');
    const big = await refund(sup.token, other, 250_000).expect(201);
    expect(big.body.status).toBe('requested');
    await retry(fin.token, big.body.id).expect(409);
  });

  // ───────────────────────────── Maker cancels after accepting ─────────────────────────────

  it.each(['accepted', 'ready_for_pickup'] as const)(
    'the maker cancels after accepting (%s): full refund, stock back, owed nothing',
    async (at) => {
      const o = await paidOrder();
      await sellerAction(o, 'accept').expect(200);
      if (at === 'ready_for_pickup') {
        await sellerAction(o, 'preparing').expect(200);
        await sellerAction(o, 'ready').expect(200);
      }
      const res = await sellerAction(o, 'cancel', { reason: 'damaged' }).expect(200);
      expect(res.body.status).toBe('cancelled_by_seller');
      expect(
        (await prisma.productVariant.findUniqueOrThrow({ where: { id: o.variantId } })).stock,
      ).toBe(5);
      await settle();
      expect(razorpay.refunds.get(o.providerPaymentId)).toHaveLength(1);
      expect(razorpay.refunds.get(o.providerPaymentId)![0]).toMatchObject({ amount: o.total });
      await razorpayProcesses(o);
      expect((await prisma.payment.findUniqueOrThrow({ where: { id: o.paymentId } })).status).toBe(
        'refunded',
      );
      expect(await net(`seller_payable:${o.seller.id}`)).toBe(0n);
      const kinds = (
        await prisma.ledgerTransaction.findMany({ where: { referenceId: o.orderId } })
      ).map((t) => t.kind);
      expect(kinds.sort()).toEqual(['seller_payable', 'seller_payable_reversal']);
      expect(
        (await prisma.refundRequest.findFirstOrThrow({ where: { paymentId: o.paymentId } })).kind,
      ).toBe('order_cancelled');
      await app.get(NotificationsService).sendPendingNow();
      const t = await prisma.notification.findMany({ where: { userId: o.buyer.userId } });
      expect(t.map((x) => x.template)).toContain('order_cancelled_by_seller_for_buyer');
    },
  );

  it('the maker cannot cancel after handover (that is a staff refund) or another maker’s order', async () => {
    const o = await paidOrder();
    const other = await paidOrder();
    await sellerAction(o, 'accept').expect(200);
    await http()
      .post(`/seller/orders/${o.orderId}/cancel`)
      .set(auth(other.seller.token))
      .set(key())
      .send({ reason: 'other' })
      .expect(404);
    await sellerAction(o, 'cancel', { reason: 'nope' }).expect(400);
    await sellerAction(o, 'preparing').expect(200);
    await sellerAction(o, 'ready').expect(200);
    const code = (await http().get(`/orders/${o.orderId}`).set(auth(o.buyer.token))).body
      .pickupCode;
    await sellerAction(o, 'complete', { code }).expect(200);
    await sellerAction(o, 'cancel', { reason: 'other' }).expect(409);
  });

  // ───────────────────────────── Granting staff roles ─────────────────────────────

  it('roles are granted by a super admin only (the first one bootstraps), all audited', async () => {
    const staffService = app.get(StaffService);
    if ((await prisma.staffMember.count()) === 0) {
      const first = await user();
      const phone = (await prisma.user.findUniqueOrThrow({ where: { id: first.userId } })).phone;
      await expect(staffService.grant({ phone, role: 'support', reason: 'x' })).rejects.toThrow(
        /super_admin/,
      );
    }
    const boss = await staff('super_admin');
    const bossPhone = (await prisma.user.findUniqueOrThrow({ where: { id: boss.userId } })).phone;
    const hire = await user();
    const hirePhone = (await prisma.user.findUniqueOrThrow({ where: { id: hire.userId } })).phone;
    const sup = await staff('support');
    const supPhone = (await prisma.user.findUniqueOrThrow({ where: { id: sup.userId } })).phone;
    await expect(
      staffService.grant({
        phone: hirePhone,
        role: 'finance',
        byPhone: supPhone,
        reason: 'Promotion',
      }),
    ).rejects.toThrow(/super_admin/);
    const granted = await staffService.grant({
      phone: hirePhone,
      role: 'finance',
      byPhone: bossPhone,
      reason: 'New finance hire',
    });
    expect(granted.role).toBe('finance');
    const audit = await prisma.adminAuditLog.findFirstOrThrow({ where: { targetId: granted.id } });
    expect(audit).toMatchObject({
      action: 'staff.grant',
      adminId: boss.userId,
      reason: 'New finance hire',
    });
  });
});
