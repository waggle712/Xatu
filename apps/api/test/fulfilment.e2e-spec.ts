import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { NotificationsService } from '../src/modules/notifications/notifications.service.js';
import { OrderDeadlines } from '../src/modules/orders/orders.deadlines.js';
import { WebhookProcessor } from '../src/modules/payments/webhook.processor.js';
import { OutboxRelay } from '../src/outbox/outbox.relay.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import {
  clearRateLimits,
  createTestApp,
  type FakePush,
  type FakeSms,
  type RecordedEvent,
  signInNewUser,
} from './support/app.js';
import { testSlot, withSlot } from './support/orders.js';
import { type FakeRazorpay, sign, webhookBody } from './support/razorpay.js';

// Prompt 17: the maker's side of an order (accept / reject / ready / handover code), buyer
// cancel before acceptance, the reply deadline, order chat and notifications.
describe('Fulfilment, chat and notifications (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let razorpay: FakeRazorpay;
  let push: FakePush;
  let sms: FakeSms;
  let events: RecordedEvent[];
  let categoryId: string;
  const http = () => request(app.getHttpServer());
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const key = () => ({ 'Idempotency-Key': randomUUID() });
  let n = 0;

  beforeAll(async () => {
    ({ app, razorpay, push, sms, events } = await createTestApp());
    prisma = app.get(PrismaService);
    const c = await prisma.category.upsert({
      where: { slug: 'terracotta' },
      update: {},
      create: { slug: 'terracotta', nameEn: 'Terracotta', nameTa: 'சுடுமண்' },
    });
    categoryId = c.id;
  });
  beforeEach(async () => {
    await clearRateLimits(app);
    push.down = false;
    sms.down = false;
  });
  afterAll(async () => app.close());

  const notifications = () => app.get(NotificationsService);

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

  async function shop(opts: { localDelivery?: boolean } = {}) {
    const owner = await user();
    n += 1;
    const created = await http()
      .post('/sellers')
      .set(auth(owner.token))
      .send({
        businessName: `Fulfil Maker ${n}`,
        handle: `ful_${Date.now().toString(36)}${n}`,
        categoryId,
      })
      .expect(201);
    await prisma.sellerProfile.update({
      where: { id: created.body.id },
      data: {
        status: 'active',
        areaName: 'Woraiyur',
        city: 'Trichy',
        pickupAvailable: true,
        localDelivery: opts.localDelivery ?? false,
        pickupAddressLine: '12 Secret Street, Woraiyur',
        pickupLandmark: 'Near the temple tank',
      },
    });
    return { ...owner, id: created.body.id as string };
  }

  /** A paid (placed) order: bag → order → pay → captured webhook → settled. */
  async function paidOrder(
    opts: { seller?: Awaited<ReturnType<typeof shop>>; mode?: 'pickup' | 'local_delivery' } = {},
  ) {
    const seller = opts.seller ?? (await shop({ localDelivery: opts.mode === 'local_delivery' }));
    const product = await prisma.product.create({
      data: {
        sellerId: seller.id,
        categoryId,
        title: `Fulfil pot ${++n}`,
        status: 'active',
        moderationStatus: 'live',
        publishedAt: new Date(),
        fulfilmentModes: ['pickup', 'local_delivery'],
        variants: { create: { pricePaise: 45_000n, stock: 5 } },
      },
      include: { variants: true },
    });
    const buyer = await user();
    const variantId = product.variants[0]!.id;
    await http()
      .put(`/cart/items/${variantId}`)
      .set(auth(buyer.token))
      .send({ quantity: 2 })
      .expect(200);
    let body: Record<string, unknown> = { fulfilmentMode: 'pickup', expectedTotalPaise: 90_000 };
    if (opts.mode === 'local_delivery') {
      const address = await http()
        .post('/me/addresses')
        .set(auth(buyer.token))
        .send({
          name: 'Lakshmi',
          phone: '9876543210',
          line1: '4, East Street',
          city: 'Trichy',
          pincode: '620003',
        })
        .expect(201);
      body = {
        fulfilmentMode: 'local_delivery',
        addressId: address.body.id,
        expectedTotalPaise: 90_000,
      };
    }
    const order = await http()
      .post('/orders')
      .set(auth(buyer.token))
      .set(key())
      .send(withSlot(body))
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
      amount: 90_000,
      xatuOrderId: order.body.id,
    });
    await settle();
    return {
      seller,
      buyer,
      variantId,
      orderId: order.body.id as string,
      paymentId: start.body.paymentId as string,
      providerPaymentId: captured.id,
      providerOrderId: start.body.providerOrderId as string,
    };
  }
  type Paid = Awaited<ReturnType<typeof paidOrder>>;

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

  /** Razorpay confirms the automatic refund for this order. */
  async function refundProcessed(o: Paid) {
    const refund = await prisma.refundRequest.findFirstOrThrow({
      where: { paymentId: o.paymentId },
    });
    await webhook('refund.processed', {
      orderId: o.providerOrderId,
      paymentId: o.providerPaymentId,
      amount: 90_000,
      xatuOrderId: o.orderId,
      refundId: refund.providerRefundId!,
      receipt: refund.id,
    });
    await settle();
  }

  const sellerAction = (o: Paid, action: string, body: object = {}) =>
    http()
      .post(`/seller/orders/${o.orderId}/${action}`)
      .set(auth(o.seller.token))
      .set(key())
      .send(body);
  const buyerView = async (o: Paid) =>
    (await http().get(`/orders/${o.orderId}`).set(auth(o.buyer.token)).expect(200)).body;
  const statusOf = async (orderId: string) =>
    (await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status;
  const stockOf = async (variantId: string) =>
    (await prisma.productVariant.findUniqueOrThrow({ where: { id: variantId } })).stock;
  const templatesFor = async (userId: string) =>
    (await prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } })).map(
      (r) => r.template,
    );

  async function toReady(o: Paid) {
    await sellerAction(o, 'accept').expect(200);
    await sellerAction(o, 'preparing').expect(200);
    await sellerAction(o, 'ready').expect(200);
    await settle();
  }

  // ───────────────────────────── Checkout: pickup slots ─────────────────────────────

  describe('pickup slot at checkout', () => {
    it('the bag offers slots; an order needs one of them, checked on the server', async () => {
      const s = await shop();
      const p = await prisma.product.create({
        data: {
          sellerId: s.id,
          categoryId,
          title: `Slot pot ${++n}`,
          status: 'active',
          moderationStatus: 'live',
          publishedAt: new Date(),
          fulfilmentModes: ['pickup'],
          variants: { create: { pricePaise: 45_000n, stock: 5 } },
        },
        include: { variants: true },
      });
      const b = await user();
      const cart = await http()
        .put(`/cart/items/${p.variants[0]!.id}`)
        .set(auth(b.token))
        .send({ quantity: 1 })
        .expect(200);
      expect(cart.body.pickupSlots.length).toBeGreaterThan(0);
      expect(cart.body.pickupSlots.map((t: { start: string }) => t.start)).toContain(testSlot());
      for (const slot of cart.body.pickupSlots as { start: string; end: string }[]) {
        expect(new Date(slot.start).getTime()).toBeGreaterThanOrEqual(
          Date.now() + 2 * 3600_000 - 60_000,
        );
        expect(new Date(slot.end).getTime() - new Date(slot.start).getTime()).toBe(3600_000);
      }

      // Not one of the offered slots (half past, or in the past): refused, nothing held.
      for (const bad of [
        new Date(new Date(testSlot()).getTime() + 30 * 60_000).toISOString(),
        new Date(Date.now() - 3600_000).toISOString(),
      ]) {
        const res = await http()
          .post('/orders')
          .set(auth(b.token))
          .set(key())
          .send({ fulfilmentMode: 'pickup', pickupSlotStart: bad, expectedTotalPaise: 45_000 })
          .expect(409);
        expect(res.body.error.code).toBe('pickup_slot_unavailable');
      }
      expect(await prisma.order.count({ where: { buyerId: b.userId } })).toBe(0);

      const ok = await http()
        .post('/orders')
        .set(auth(b.token))
        .set(key())
        .send({ fulfilmentMode: 'pickup', pickupSlotStart: testSlot(), expectedTotalPaise: 45_000 })
        .expect(201);
      expect(ok.body.pickupSlot.start).toBe(testSlot());
      expect(ok.body.timeline).toEqual([{ status: 'awaiting_payment', at: expect.any(String) }]);
    });
  });

  // ───────────────────────────── The happy path ─────────────────────────────

  describe('accept → ready → handover with the code', () => {
    it('runs the whole order and shows the right things to the right person', async () => {
      const o = await paidOrder();
      const placed = await buyerView(o);
      expect(placed).toMatchObject({
        status: 'placed',
        canCancel: true,
        pickupCode: null,
        pickupPlace: null,
      });
      expect(new Date(placed.respondBy).getTime()).toBeGreaterThan(Date.now());

      // The maker's inbox: new paid orders only.
      const inbox = await http()
        .get('/seller/orders?filter=new')
        .set(auth(o.seller.token))
        .expect(200);
      expect(inbox.body.items.map((i: { id: string }) => i.id)).toEqual([o.orderId]);
      expect(inbox.body.items[0].actions).toEqual(['accept', 'reject']);

      const accepted = await sellerAction(o, 'accept').expect(200);
      expect(accepted.body).toMatchObject({ status: 'accepted', actions: ['preparing', 'cancel'] });
      await settle();

      const afterAccept = await buyerView(o);
      expect(afterAccept.pickupCode).toMatch(/^\d{6}$/);
      expect(afterAccept.pickupPlace).toEqual({
        addressLine: '12 Secret Street, Woraiyur',
        landmark: 'Near the temple tank',
      });
      expect(afterAccept.canCancel).toBe(false);
      const code = afterAccept.pickupCode as string;

      // The code is never in the maker's view, the stored row, analytics or any notification.
      const sellerView = await http()
        .get(`/seller/orders/${o.orderId}`)
        .set(auth(o.seller.token))
        .expect(200);
      expect(JSON.stringify(sellerView.body)).not.toContain(code);
      const row = await prisma.order.findUniqueOrThrow({ where: { id: o.orderId } });
      expect(
        JSON.stringify({
          ...row,
          totalPaise: 0,
          subtotalPaise: 0,
          deliveryFeePaise: 0,
          commissionPaise: 0,
        }),
      ).not.toContain(code);

      await sellerAction(o, 'preparing').expect(200);
      const ready = await sellerAction(o, 'ready').expect(200);
      expect(ready.body).toMatchObject({
        status: 'ready_for_pickup',
        actions: ['complete', 'cancel'],
      });

      const wrong = code === '000000' ? '000001' : '000000';
      const miss = await sellerAction(o, 'complete', { code: wrong }).expect(400);
      expect(miss.body.error).toMatchObject({ code: 'pickup_code_wrong' });
      expect(miss.body.error.details?.attemptsLeft ?? miss.body.error.attemptsLeft).toBe(4);

      const done = await sellerAction(o, 'complete', { code }).expect(200);
      expect(done.body.status).toBe('completed');
      expect(
        (await prisma.order.findUniqueOrThrow({ where: { id: o.orderId } })).completedAt,
      ).not.toBeNull();
      expect(
        events.some((e) => e.event === 'order_delivered' && e.properties.order_id === o.orderId),
      ).toBe(true);
      expect(
        events.some((e) => e.event === 'order_accepted' && e.properties.order_id === o.orderId),
      ).toBe(true);

      // Single use: the same code can't complete it again.
      await sellerAction(o, 'complete', { code }).expect(409);
      expect((await buyerView(o)).pickupCode).toBeNull();

      const timeline = (await buyerView(o)).timeline.map((t: { status: string }) => t.status);
      expect(timeline).toEqual([
        'awaiting_payment',
        'placed',
        'accepted',
        'preparing',
        'ready_for_pickup',
        'completed',
      ]);

      await settle();
      await notifications().sendPendingNow();
      expect(await templatesFor(o.seller.userId)).toEqual([
        'order_new_for_seller',
        'order_completed_for_seller',
      ]);
      expect(await templatesFor(o.buyer.userId)).toEqual([
        'order_accepted_for_buyer',
        'order_ready_for_buyer',
      ]);
      expect(JSON.stringify(push.sent) + JSON.stringify(sms.sent)).not.toContain(code);
      expect(JSON.stringify(events)).not.toContain(code);
      const outbox = await prisma.outboxEvent.findMany({ where: { aggregateId: o.orderId } });
      expect(JSON.stringify(outbox)).not.toContain(code);
    });

    it('local delivery: the maker sees only the pincode until accepting, then the address', async () => {
      const o = await paidOrder({ mode: 'local_delivery' });
      const before = await http()
        .get(`/seller/orders/${o.orderId}`)
        .set(auth(o.seller.token))
        .expect(200);
      expect(before.body.address).toBeNull();
      expect(before.body.deliveryPincode).toBe('620003');
      await sellerAction(o, 'accept').expect(200);
      const after = await http()
        .get(`/seller/orders/${o.orderId}`)
        .set(auth(o.seller.token))
        .expect(200);
      expect(after.body.address).toMatchObject({ line1: '4, East Street', phone: '+919876543210' });
      await sellerAction(o, 'preparing').expect(200);
      const out = await sellerAction(o, 'ready').expect(200);
      expect(out.body.status).toBe('out_for_delivery');
      // Delivery orders never show a pickup place.
      expect((await buyerView(o)).pickupPlace).toBeNull();
    });

    it('steps can only go forward in order, and a replayed accept is a no-op', async () => {
      const o = await paidOrder();
      await sellerAction(o, 'ready').expect(409);
      await sellerAction(o, 'complete', { code: '123456' }).expect(409);
      const headers = key();
      const first = await http()
        .post(`/seller/orders/${o.orderId}/accept`)
        .set(auth(o.seller.token))
        .set(headers)
        .send({});
      const retry = await http()
        .post(`/seller/orders/${o.orderId}/accept`)
        .set(auth(o.seller.token))
        .set(headers)
        .send({});
      expect(first.status).toBe(200);
      expect(retry.body).toEqual(first.body);
      await sellerAction(o, 'accept').expect(409);
      await sellerAction(o, 'reject', { reason: 'other' }).expect(409);
      expect(
        await prisma.orderEvent.count({ where: { orderId: o.orderId, toStatus: 'accepted' } }),
      ).toBe(1);
    });
  });

  // ───────────────────────────── The code ─────────────────────────────

  describe('handover code', () => {
    it('10 wrong guesses at once: exactly 5 are counted, then it is locked even for the right code', async () => {
      const o = await paidOrder();
      await toReady(o);
      const code = (await buyerView(o)).pickupCode as string;
      const guesses = Array.from({ length: 10 }, (_, i) =>
        String((Number(code) + 1 + i) % 1_000_000).padStart(6, '0'),
      );
      const results = await Promise.all(
        guesses.map((g) => sellerAction(o, 'complete', { code: g })),
      );
      expect(results.filter((r) => r.status === 400)).toHaveLength(5);
      expect(
        results
          .filter((r) => r.status === 409)
          .every((r) => r.body.error.code === 'pickup_code_locked'),
      ).toBe(true);
      expect(
        (await prisma.order.findUniqueOrThrow({ where: { id: o.orderId } })).pickupCodeAttempts,
      ).toBe(5);

      const locked = await sellerAction(o, 'complete', { code }).expect(409);
      expect(locked.body.error.code).toBe('pickup_code_locked');
      expect(await statusOf(o.orderId)).toBe('ready_for_pickup');
    });

    it('codes are 6 digits only, and different for every order', async () => {
      const a = await paidOrder();
      const b = await paidOrder({ seller: a.seller });
      await sellerAction(a, 'accept').expect(200);
      await sellerAction(b, 'accept').expect(200);
      expect((await buyerView(a)).pickupCode).not.toBe((await buyerView(b)).pickupCode);
      for (const bad of ['12345', '1234567', 'abcdef', '12 456']) {
        await sellerAction(a, 'complete', { code: bad }).expect(400);
      }
      expect(
        (await prisma.order.findUniqueOrThrow({ where: { id: a.orderId } })).pickupCodeAttempts,
      ).toBe(0);
    });
  });

  // ───────────────────────────── Who can see and do what ─────────────────────────────

  describe('ownership', () => {
    it("another maker, the buyer and strangers can't see or act on a maker's order", async () => {
      const o = await paidOrder();
      const other = await shop();
      const stranger = await user();
      for (const token of [other.token, o.buyer.token, stranger.token]) {
        await http().get(`/seller/orders/${o.orderId}`).set(auth(token)).expect(404);
        await http()
          .post(`/seller/orders/${o.orderId}/accept`)
          .set(auth(token))
          .set(key())
          .send({})
          .expect(404);
        await http()
          .post(`/seller/orders/${o.orderId}/reject`)
          .set(auth(token))
          .set(key())
          .send({ reason: 'other' })
          .expect(404);
        await http()
          .post(`/seller/orders/${o.orderId}/complete`)
          .set(auth(token))
          .set(key())
          .send({ code: '123456' })
          .expect(404);
      }
      expect(
        (await http().get('/seller/orders?filter=new').set(auth(other.token)).expect(200)).body
          .items,
      ).toEqual([]);
      // The maker can't use the buyer's endpoints for it either.
      await http().get(`/orders/${o.orderId}`).set(auth(o.seller.token)).expect(404);
      await http()
        .post(`/orders/${o.orderId}/cancel`)
        .set(auth(o.seller.token))
        .set(key())
        .expect(404);
      expect(await statusOf(o.orderId)).toBe('placed');
    });

    it('a maker never sees an unpaid order', async () => {
      const s = await shop();
      const p = await prisma.product.create({
        data: {
          sellerId: s.id,
          categoryId,
          title: `Unpaid pot ${++n}`,
          status: 'active',
          moderationStatus: 'live',
          publishedAt: new Date(),
          fulfilmentModes: ['pickup'],
          variants: { create: { pricePaise: 45_000n, stock: 5 } },
        },
        include: { variants: true },
      });
      const b = await user();
      await http()
        .put(`/cart/items/${p.variants[0]!.id}`)
        .set(auth(b.token))
        .send({ quantity: 1 })
        .expect(200);
      const order = await http()
        .post('/orders')
        .set(auth(b.token))
        .set(key())
        .send(withSlot({ fulfilmentMode: 'pickup', expectedTotalPaise: 45_000 }))
        .expect(201);
      for (const filter of ['new', 'active', 'done']) {
        const res = await http()
          .get(`/seller/orders?filter=${filter}`)
          .set(auth(s.token))
          .expect(200);
        expect(res.body.items).toEqual([]);
      }
      await http().get(`/seller/orders/${order.body.id}`).set(auth(s.token)).expect(404);
      await http().get('/seller/orders?filter=everything').set(auth(s.token)).expect(400);

      // Cancelled before paying: still nothing for the maker, and no chat on it.
      await http()
        .post(`/orders/${order.body.id}/cancel`)
        .set(auth(b.token))
        .set(key())
        .expect(200);
      expect(await statusOf(order.body.id)).toBe('cancelled_by_buyer');
      for (const filter of ['new', 'active', 'done']) {
        const res = await http()
          .get(`/seller/orders?filter=${filter}`)
          .set(auth(s.token))
          .expect(200);
        expect(res.body.items).toEqual([]);
      }
      await http().get(`/seller/orders/${order.body.id}`).set(auth(s.token)).expect(404);
      await http().get(`/orders/${order.body.id}/messages`).set(auth(s.token)).expect(404);
      await http().get(`/orders/${order.body.id}/messages`).set(auth(b.token)).expect(404);
      await settle();
      expect(await templatesFor(s.userId)).toEqual([]);
    });
  });

  // ───────────────────────────── Cancels and refunds ─────────────────────────────

  describe('cancel before acceptance', () => {
    async function expectRefundedAndNetted(o: Paid) {
      expect(await stockOf(o.variantId)).toBe(5); // 2 sold, 2 back
      expect(
        await prisma.stockMovement.count({
          where: { variantId: o.variantId, reason: 'order_cancelled', delta: 2 },
        }),
      ).toBe(1);
      expect(razorpay.refunds.get(o.providerPaymentId)).toHaveLength(1);
      expect(razorpay.refunds.get(o.providerPaymentId)![0]).toMatchObject({ amount: 90_000 });
      await refundProcessed(o);
      expect((await prisma.payment.findUniqueOrThrow({ where: { id: o.paymentId } })).status).toBe(
        'refunded',
      );
      // The seller payable was posted and reversed: the maker is owed nothing for it.
      const kinds = (
        await prisma.ledgerTransaction.findMany({
          where: { referenceId: o.orderId },
          orderBy: { postedAt: 'asc' },
        })
      ).map((t) => t.kind);
      expect(kinds.sort()).toEqual(['seller_payable', 'seller_payable_reversal']);
      const rows = await prisma.$queryRaw<{ net: bigint }[]>`
        SELECT COALESCE(SUM(CASE WHEN e.direction = 'credit' THEN e.amount_paise ELSE -e.amount_paise END), 0)::bigint AS net
        FROM ledger_entries e JOIN ledger_accounts a ON a.id = e.account_id
        WHERE a.code = ${`seller_payable:${o.seller.id}`}`;
      expect(rows[0]!.net).toBe(0n);
      // And the buyer's money: captured, allocated, reversed and refunded = nothing left owed.
      const refund = await prisma.refundRequest.findFirstOrThrow({
        where: { paymentId: o.paymentId },
      });
      const receipts = await prisma.$queryRaw<{ net: bigint }[]>`
        SELECT COALESCE(SUM(CASE WHEN e.direction = 'credit' THEN e.amount_paise ELSE -e.amount_paise END), 0)::bigint AS net
        FROM ledger_entries e
        JOIN ledger_accounts a ON a.id = e.account_id
        JOIN ledger_transactions t ON t.id = e.transaction_id
        WHERE a.code = 'customer_receipts'
          AND t.reference_id IN (${o.orderId}, ${o.paymentId}, ${refund.id})`;
      expect(receipts[0]!.net).toBe(0n);
      const kindsAll = (
        await prisma.ledgerTransaction.findMany({
          where: { referenceId: { in: [o.orderId, o.paymentId, refund.id] } },
        })
      ).map((t) => t.kind);
      expect(kindsAll.sort()).toEqual([
        'payment_capture',
        'refund',
        'seller_payable',
        'seller_payable_reversal',
      ]);
      // Running the completeness backfill again changes nothing.
      const { LedgerService } = await import('../src/modules/ledger/ledger.service.js');
      await app.get(LedgerService).backfill();
      expect(await prisma.ledgerTransaction.count({ where: { referenceId: o.orderId } })).toBe(2);
    }

    it('the buyer cancels a paid order: stock back, refunded automatically, ledger nets to zero', async () => {
      const o = await paidOrder();
      expect(await stockOf(o.variantId)).toBe(3);
      const res = await http()
        .post(`/orders/${o.orderId}/cancel`)
        .set(auth(o.buyer.token))
        .set(key())
        .expect(200);
      expect(res.body).toMatchObject({ status: 'cancelled_by_buyer', canCancel: false });
      await settle();
      await expectRefundedAndNetted(o);
      await notifications().sendPendingNow();
      expect(await templatesFor(o.seller.userId)).toEqual([
        'order_new_for_seller',
        'order_cancelled_by_buyer_for_seller',
      ]);
      expect(await templatesFor(o.buyer.userId)).toEqual(['refund_processed_for_buyer']);
      // The maker can't accept it any more.
      await sellerAction(o, 'accept').expect(409);
    });

    it('the maker rejects: same refund and restock, and the buyer is told', async () => {
      const o = await paidOrder();
      const res = await sellerAction(o, 'reject', { reason: 'out_of_stock' }).expect(200);
      expect(res.body.status).toBe('cancelled_by_seller');
      await settle();
      await expectRefundedAndNetted(o);
      expect(await templatesFor(o.buyer.userId)).toEqual([
        'order_rejected_for_buyer',
        'refund_processed_for_buyer',
      ]);
      expect(
        events.some((e) => e.event === 'order_rejected' && e.properties.reason === 'out_of_stock'),
      ).toBe(true);
      await sellerAction(o, 'reject', { reason: 'nope' }).expect(400);
    });

    it('the ledger reversal still lands when the cancel is relayed before order.placed was handled', async () => {
      const o = await paidOrder();
      // Lose the allocation: as if the order.placed handler never ran.
      await prisma.outboxEvent.updateMany({
        where: { aggregateId: o.orderId, topic: 'order.placed' },
        data: { publishedAt: new Date() },
      });
      await http()
        .post(`/orders/${o.orderId}/cancel`)
        .set(auth(o.buyer.token))
        .set(key())
        .expect(200);
      await settle();
      const kinds = (await prisma.ledgerTransaction.findMany({ where: { referenceId: o.orderId } }))
        .map((t) => t.kind)
        .sort();
      expect(kinds).toEqual(['seller_payable', 'seller_payable_reversal']);
    });
  });

  // ───────────────────────────── Reply deadline ─────────────────────────────

  describe('reply deadline', () => {
    const deadlines = () => app.get(OrderDeadlines);

    it('reminds the maker twice (2 h and 30 min before), once each', async () => {
      const o = await paidOrder();
      const now = new Date();
      await prisma.order.update({
        where: { id: o.orderId },
        data: { respondBy: new Date(now.getTime() + 90 * 60_000) },
      });
      expect((await deadlines().runOnce(now)).reminded).toBeGreaterThanOrEqual(1);
      expect(
        (await prisma.order.findUniqueOrThrow({ where: { id: o.orderId } })).sellerRemindedAt,
      ).not.toBeNull();
      await deadlines().runOnce(now);
      await prisma.order.update({
        where: { id: o.orderId },
        data: { respondBy: new Date(now.getTime() + 20 * 60_000) },
      });
      await deadlines().runOnce(now);
      await deadlines().runOnce(now);
      await settle();
      const reminders = await prisma.notification.count({
        where: { userId: o.seller.userId, template: 'order_reminder_for_seller' },
      });
      expect(reminders).toBe(2);
      expect(await statusOf(o.orderId)).toBe('placed');
    });

    it("a maker can't accept after the deadline, even before the job runs", async () => {
      const o = await paidOrder();
      await prisma.order.update({
        where: { id: o.orderId },
        data: { respondBy: new Date(Date.now() - 1_000) },
      });
      const res = await sellerAction(o, 'accept').expect(409);
      expect(res.body.error.code).toBe('reply_deadline_passed');
      expect(await statusOf(o.orderId)).toBe('placed');
      await deadlines().runOnce();
      expect(await statusOf(o.orderId)).toBe('cancelled_by_seller');
    });

    it('cancels and refunds an order the maker never answered', async () => {
      const o = await paidOrder();
      await prisma.order.update({
        where: { id: o.orderId },
        data: { respondBy: new Date(Date.now() - 60_000) },
      });
      const r = await deadlines().runOnce();
      expect(r.cancelled).toBeGreaterThanOrEqual(1);
      expect(await statusOf(o.orderId)).toBe('cancelled_by_seller');
      const event = await prisma.orderEvent.findFirstOrThrow({
        where: { orderId: o.orderId, toStatus: 'cancelled_by_seller' },
      });
      expect(event).toMatchObject({ actorId: null, note: 'no_reply_in_time' });
      await settle();
      expect(await stockOf(o.variantId)).toBe(5);
      expect(razorpay.refunds.get(o.providerPaymentId)).toHaveLength(1);
      expect(await templatesFor(o.seller.userId)).toEqual([
        'order_new_for_seller',
        'order_auto_cancelled_for_seller',
      ]);
      expect(await templatesFor(o.buyer.userId)).toEqual(['order_rejected_for_buyer']);
    });

    it('an accept racing the deadline job: exactly one of them wins, never both', async () => {
      for (let i = 0; i < 5; i++) {
        const o = await paidOrder();
        // Still open for the accept; the job runs as if it were already a little later, so both
        // pass their checks and only the compare-and-set on the order decides.
        await prisma.order.update({
          where: { id: o.orderId },
          data: { respondBy: new Date(Date.now() + 5_000) },
        });
        const [accept] = await Promise.all([
          sellerAction(o, 'accept'),
          deadlines().runOnce(new Date(Date.now() + 10_000)),
        ]);
        const status = await statusOf(o.orderId);
        const closing = await prisma.orderEvent.count({
          where: { orderId: o.orderId, toStatus: { in: ['accepted', 'cancelled_by_seller'] } },
        });
        expect(closing).toBe(1);
        if (status === 'accepted') {
          expect(accept.status).toBe(200);
          await settle();
          expect(razorpay.refunds.get(o.providerPaymentId) ?? []).toHaveLength(0);
          expect(await stockOf(o.variantId)).toBe(3);
        } else {
          expect(status).toBe('cancelled_by_seller');
          expect(accept.status).toBe(409);
          await settle();
          expect(razorpay.refunds.get(o.providerPaymentId)).toHaveLength(1);
          expect(await stockOf(o.variantId)).toBe(5);
        }
      }
    });
  });

  // ───────────────────────────── Chat ─────────────────────────────

  describe('order chat', () => {
    it('buyer and maker chat; contact details are masked before storing', async () => {
      const o = await paidOrder();
      const sent = await http()
        .post(`/orders/${o.orderId}/messages`)
        .set(auth(o.buyer.token))
        .send({ body: 'Can I come at 5? Call me on 98765 43210 or pay lakshmi@okaxis' })
        .expect(201);
      expect(sent.body.body).toBe('Can I come at 5? Call me on ••• or pay •••');
      const stored = await prisma.orderMessage.findFirstOrThrow({ where: { orderId: o.orderId } });
      expect(stored.body).not.toMatch(/98765|okaxis/);

      await http()
        .post(`/orders/${o.orderId}/messages`)
        .set(auth(o.seller.token))
        .send({ body: 'Yes, 5 pm is fine. Pincode 620003, order total ₹900.' })
        .expect(201);
      const list = await http()
        .get(`/orders/${o.orderId}/messages`)
        .set(auth(o.seller.token))
        .expect(200);
      expect(list.body).toMatchObject({ open: true, me: 'seller' });
      expect(list.body.items.map((m: { from: string }) => m.from)).toEqual(['buyer', 'seller']);
      expect(list.body.items[1].body).toBe('Yes, 5 pm is fine. Pincode 620003, order total ₹900.');

      await settle();
      await notifications().sendPendingNow();
      expect(await templatesFor(o.seller.userId)).toContain('chat_message');
      expect(await templatesFor(o.buyer.userId)).toContain('chat_message');
      expect(JSON.stringify(push.sent)).not.toContain('5 pm');
      expect(
        events.some((e) => e.event === 'chat_message_sent' && e.properties.masked === true),
      ).toBe(true);
    });

    it("strangers can't read or write, unpaid orders have no chat, and old chats close", async () => {
      const o = await paidOrder();
      const stranger = await user();
      await http().get(`/orders/${o.orderId}/messages`).set(auth(stranger.token)).expect(404);
      await http()
        .post(`/orders/${o.orderId}/messages`)
        .set(auth(stranger.token))
        .send({ body: 'hi' })
        .expect(404);
      await http()
        .post(`/orders/${o.orderId}/messages`)
        .set(auth(o.buyer.token))
        .send({ body: '   ' })
        .expect(400);
      await http()
        .post(`/orders/${o.orderId}/messages`)
        .set(auth(o.buyer.token))
        .send({ body: 'x'.repeat(1001) })
        .expect(400);

      await prisma.order.update({
        where: { id: o.orderId },
        data: { status: 'completed', completedAt: new Date(Date.now() - 8 * 24 * 3600_000) },
      });
      const closed = await http()
        .get(`/orders/${o.orderId}/messages`)
        .set(auth(o.buyer.token))
        .expect(200);
      expect(closed.body.open).toBe(false);
      const res = await http()
        .post(`/orders/${o.orderId}/messages`)
        .set(auth(o.buyer.token))
        .send({ body: 'hello?' })
        .expect(409);
      expect(res.body.error.code).toBe('chat_closed');

      await prisma.order.update({
        where: { id: o.orderId },
        data: {
          status: 'awaiting_payment',
          completedAt: null,
          expiresAt: new Date(Date.now() + 600_000),
        },
      });
      await http().get(`/orders/${o.orderId}/messages`).set(auth(o.buyer.token)).expect(404);
    });
  });

  // ───────────────────────────── Notifications ─────────────────────────────

  describe('notifications', () => {
    it('a push and SMS outage changes no order or payment state', async () => {
      push.down = true;
      sms.down = true;
      const seller = await shop();
      const token = `ExponentPushToken[${randomUUID().replaceAll('-', '')}]`;
      await http()
        .put('/me/push-token')
        .set(auth(seller.token))
        .send({ token, platform: 'android' })
        .expect(204);
      const o = await paidOrder({ seller });
      await toReady(o);
      const code = (await buyerView(o)).pickupCode as string;
      await sellerAction(o, 'complete', { code }).expect(200);
      await settle();
      await notifications().sendPendingNow();

      expect(await statusOf(o.orderId)).toBe('completed');
      expect((await prisma.payment.findUniqueOrThrow({ where: { id: o.paymentId } })).status).toBe(
        'verified',
      );
      expect(
        await prisma.outboxEvent.count({ where: { aggregateId: o.orderId, publishedAt: null } }),
      ).toBe(0);
      const deliveries = await prisma.notificationDelivery.findMany({
        where: { notification: { orderId: o.orderId } },
        include: { notification: true },
      });
      expect(deliveries.length).toBeGreaterThan(0);
      expect(deliveries.every((d) => d.status === 'failed' || d.status === 'skipped')).toBe(true);
      // The seller's critical "new order" fell back to SMS, which failed too.
      const newOrder = deliveries.filter((d) => d.notification.template === 'order_new_for_seller');
      expect(newOrder.map((d) => `${d.channel}:${d.status}`).sort()).toEqual([
        'push:failed',
        'sms:failed',
      ]);
      // In-app inbox still has everything.
      const inbox = await http().get('/me/notifications').set(auth(o.seller.token)).expect(200);
      expect(inbox.body.items.map((i: { template: string }) => i.template)).toContain(
        'order_new_for_seller',
      );
    });

    it('sends push to registered devices, drops dead tokens, and falls back to SMS for critical ones', async () => {
      const seller = await shop();
      const live = `ExponentPushToken[${randomUUID().replaceAll('-', '')}]`;
      const dead = `ExponentPushToken[${randomUUID().replaceAll('-', '')}]`;
      push.dead.add(dead);
      await http()
        .put('/me/push-token')
        .set(auth(seller.token))
        .send({ token: dead, platform: 'android' })
        .expect(204);
      await http()
        .put('/me/push-token')
        .set(auth(seller.token))
        .send({ token: 'not-a-token', platform: 'android' })
        .expect(400);
      const o = await paidOrder({ seller });
      await http()
        .put('/me/push-token')
        .set(auth(o.buyer.token))
        .send({ token: live, platform: 'ios' })
        .expect(204);

      await sellerAction(o, 'accept').expect(200);
      await settle();
      await notifications().sendPendingNow();

      expect(push.sent.filter((m) => m.to === live).map((m) => m.data.orderId)).toContain(
        o.orderId,
      );
      expect(await prisma.deviceToken.count({ where: { expoToken: dead } })).toBe(0);
      // Critical for the maker (new order) → SMS; never the code or personal data.
      const sellerUser = await prisma.user.findUniqueOrThrow({ where: { id: o.seller.userId } });
      expect(
        sms.sent.some((s) => s.phone === sellerUser.phone && s.text.startsWith('New order')),
      ).toBe(true);
      const code = (await buyerView(o)).pickupCode as string;
      expect(JSON.stringify(sms.sent.map((x) => x.text))).not.toContain(code);
      expect(JSON.stringify(push.sent)).not.toContain(code);

      // Sign-out removes only the caller's own token.
      await http()
        .delete('/me/push-token')
        .set(auth(o.seller.token))
        .send({ token: live })
        .expect(204);
      expect(await prisma.deviceToken.count({ where: { expoToken: live } })).toBe(1);
      await http()
        .delete('/me/push-token')
        .set(auth(o.buyer.token))
        .send({ token: live })
        .expect(204);
      expect(await prisma.deviceToken.count({ where: { expoToken: live } })).toBe(0);
    });

    it('one notification per event even when the outbox delivers twice; inbox read state is private', async () => {
      const o = await paidOrder();
      await sellerAction(o, 'accept').expect(200);
      await settle();
      const row = await prisma.outboxEvent.findFirstOrThrow({
        where: { aggregateId: o.orderId, topic: 'order.accepted' },
      });
      await prisma.outboxEvent.update({ where: { id: row.id }, data: { publishedAt: null } });
      await settle();
      expect(
        await prisma.notification.count({
          where: { userId: o.buyer.userId, template: 'order_accepted_for_buyer' },
        }),
      ).toBe(1);

      const inbox = await http().get('/me/notifications').set(auth(o.buyer.token)).expect(200);
      expect(inbox.body.unread).toBe(1);
      const id = inbox.body.items[0].id as string;
      expect(inbox.body.items[0]).toMatchObject({ orderId: o.orderId, read: false });
      // In the reader's language (test users sign in with English).
      expect(inbox.body.items[0].title).toMatch(/accepted your order$/);
      await http().post(`/me/notifications/${id}/read`).set(auth(o.seller.token)).expect(204);
      expect((await http().get('/me/notifications').set(auth(o.buyer.token))).body.unread).toBe(1);
      await http().post(`/me/notifications/${id}/read`).set(auth(o.buyer.token)).expect(204);
      expect((await http().get('/me/notifications').set(auth(o.buyer.token))).body.unread).toBe(0);
    });
  });
});
