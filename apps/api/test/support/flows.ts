import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { WebhookProcessor } from '../../src/modules/payments/webhook.processor.js';
import { OutboxRelay } from '../../src/outbox/outbox.relay.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { clearRateLimits, signInNewUser, staffSession } from './app.js';
import { withSlot } from './orders.js';
import { type FakeRazorpay, sign, webhookBody } from './razorpay.js';

let n = 0;

/** Real flows the trust tests build on: a paid pickup order, handed over with the buyer's code. */
export function flows(app: INestApplication, razorpay: FakeRazorpay, categoryId: string) {
  const prisma = app.get(PrismaService);
  const http = () => request(app.getHttpServer());
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const key = () => ({ 'Idempotency-Key': randomUUID() });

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

  /** A staff member signed in to the console; `token` is the admin session. */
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

  /** A shop with one live product. */
  async function shop() {
    const owner = await user();
    n += 1;
    const res = await http()
      .post('/sellers')
      .set(auth(owner.token))
      .send({
        businessName: `Trust Maker ${n}`,
        handle: `tst_${Date.now().toString(36)}${n}`,
        categoryId,
      })
      .expect(201);
    await prisma.sellerProfile.update({
      where: { id: res.body.id },
      data: { status: 'active', areaName: 'Woraiyur', city: 'Trichy', pickupAvailable: true },
    });
    return { ...owner, id: res.body.id as string, handle: res.body.handle as string };
  }

  /** A paid pickup order of 2 units, handed over `hoursAgo` hours ago. */
  async function completedOrder(hoursAgo = 1, price = 45_000n) {
    const seller = await shop();
    const product = await prisma.product.create({
      data: {
        sellerId: seller.id,
        categoryId,
        title: `Trust pot ${n}`,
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
    const orderId = order.body.id as string;
    const act = (action: string, body: object = {}) =>
      http()
        .post(`/seller/orders/${orderId}/${action}`)
        .set(auth(seller.token))
        .set(key())
        .send(body);
    await act('accept').expect(200);
    await act('preparing').expect(200);
    await act('ready').expect(200);
    const code = (await http().get(`/orders/${orderId}`).set(auth(buyer.token))).body.pickupCode;
    await act('complete', { code }).expect(200);
    await settle();
    await prisma.order.update({
      where: { id: orderId },
      data: { completedAt: new Date(Date.now() - hoursAgo * 3600_000) },
    });
    const item = await prisma.orderItem.findFirstOrThrow({ where: { orderId } });
    return { seller, buyer, total, orderId, orderItemId: item.id, productId: product.id };
  }

  return { http, auth, key, settle, user, staff, shop, completedOrder };
}
