import type { INestApplication } from '@nestjs/common';
import { LEGAL_VERSIONS } from '@xatu/shared';
import request from 'supertest';
import { GiftsService, safeFirstName } from '../src/modules/gifts/gifts.service.js';
import { PrivacyService } from '../src/modules/privacy/privacy.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { clearRateLimits, createTestApp, type FakeSms } from './support/app.js';
import { flows } from './support/flows.js';
import { voiceNote } from './support/media.js';
import type { FakeRazorpay } from './support/razorpay.js';

// Prompt 28: Gift in Trichy. MONEY: the sender pays in full; an unclaimed gift is refunded.
describe('Gift in Trichy (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let razorpay: FakeRazorpay;
  let sms: FakeSms;
  let gifts: GiftsService;
  let f: ReturnType<typeof flows>;
  let phoneN = 0;

  beforeAll(async () => {
    ({ app, razorpay, sms } = await createTestApp());
    prisma = app.get(PrismaService);
    gifts = app.get(GiftsService);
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
    await f.setFlag('gifts', true);
  });
  afterAll(async () => {
    await prisma.featureFlag.deleteMany();
    await app.close();
  });

  /** A fresh 10-digit mobile number for a recipient. */
  const newPhone = () => `9${String(Date.now() % 100_000_000).padStart(8, '0')}${++phoneN % 10}`;

  /** A delivering maker with a ₹450 product. */
  async function maker() {
    const m = await f.shop();
    await prisma.sellerProfile.update({
      where: { id: m.id },
      data: { localDelivery: true, localDeliveryFeePaise: 3_000n },
    });
    const p = await prisma.product.update({
      where: { id: (await f.product(m)).id },
      data: { fulfilmentModes: ['pickup', 'local_delivery'] },
      include: { variants: true },
    });
    return { m, variantId: p.variants[0]!.id };
  }

  /** A paid gift order. */
  async function giftOrder(gift: Record<string, unknown> = {}) {
    const { m, variantId } = await maker();
    const sender = await f.user();
    await f
      .http()
      .put(`/cart/items/${variantId}`)
      .set(f.auth(sender.token))
      .send({ quantity: 1 })
      .expect(200);
    const phone = newPhone();
    const created = await f
      .http()
      .post('/orders')
      .set(f.auth(sender.token))
      .set(f.key())
      .send({
        fulfilmentMode: 'local_delivery',
        expectedTotalPaise: 48_000,
        gift: { recipientName: 'Amma', recipientPhone: phone, cardText: 'Happy Pongal!', ...gift },
      });
    expect(created.status).toBe(201);
    const start = await f
      .http()
      .post(`/orders/${created.body.id}/pay`)
      .set(f.auth(sender.token))
      .set(f.key())
      .expect(201);
    await f.pay({
      providerOrderId: start.body.providerOrderId,
      total: 48_000,
      orderId: created.body.id,
    });
    await f.settle();
    const view = await f
      .http()
      .get(`/orders/${created.body.id}`)
      .set(f.auth(sender.token))
      .expect(200);
    return { m, sender, phone, orderId: created.body.id as string, view: view.body };
  }

  const pathOf = (url: string) => new URL(url).pathname;

  async function claim(link: string, fields: Record<string, string> = {}) {
    const page = await request(app.getHttpServer()).get(pathOf(link)).expect(200);
    // A page that takes no answer has no times: post one anyway (it must be refused).
    const slot =
      /name="slotStart" value="([^"]+)"/.exec(page.text)?.[1] ?? '2030-01-01T04:30:00.000Z';
    return request(app.getHttpServer())
      .post(pathOf(link))
      .type('form')
      .send({
        name: 'Amma',
        line1: '7, North Car Street',
        landmark: 'Near the temple',
        pincode: '620002',
        slotStart: slot,
        ...fields,
      });
  }

  it('flag off: a gift order is refused', async () => {
    await f.setFlag('gifts', false);
    const { variantId } = await maker();
    const sender = await f.user();
    await f
      .http()
      .put(`/cart/items/${variantId}`)
      .set(f.auth(sender.token))
      .send({ quantity: 1 })
      .expect(200);
    const res = await f
      .http()
      .post('/orders')
      .set(f.auth(sender.token))
      .set(f.key())
      .send({
        fulfilmentMode: 'local_delivery',
        expectedTotalPaise: 48_000,
        gift: { recipientName: 'Amma', recipientPhone: newPhone(), cardText: 'Hi' },
      });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('feature_off');
  });

  it('the recipient gets the link by SMS, picks a time and gives the address; the sender never sees it', async () => {
    const { m, sender, phone, orderId, view } = await giftOrder();
    expect(view).toMatchObject({
      status: 'placed',
      totalPaise: 48_000,
      address: null,
      pickupCode: null,
      gift: { recipientName: 'Amma', status: 'awaiting_recipient', deliverySlot: null },
    });
    const link = view.gift.shareUrl as string;
    expect(link).toMatch(/\/g\//);
    expect(sms.sent.some((s) => s.phone === `+91${phone}` && s.text.includes(link))).toBe(true);

    // The page shows the card and offers delivery times.
    const page = await request(app.getHttpServer()).get(pathOf(link)).expect(200);
    expect(page.text).toContain('Happy Pongal!');
    expect(page.headers['content-security-policy']).toBeTruthy();
    expect(page.headers['cache-control']).toContain('no-store');

    // The maker may accept, but can't start making it before the recipient answers.
    await f.makerAct(m, orderId, 'accept').expect(200);
    const early = await f.makerAct(m, orderId, 'preparing');
    expect(early.status).toBe(409);
    expect(early.body.error.code).toBe('gift_awaiting_recipient');

    const res = await claim(link);
    expect(res.status).toBe(303);
    // A second answer changes nothing.
    expect((await claim(link, { line1: '1, Other Street' })).status).toBe(409);

    const after = await f.http().get(`/orders/${orderId}`).set(f.auth(sender.token)).expect(200);
    expect(after.body.address).toBeNull();
    expect(after.body.pickupCode).toBeNull();
    expect(after.body.gift).toMatchObject({ status: 'confirmed', shareUrl: null });
    expect(after.body.gift.deliverySlot).toBeTruthy();
    expect(JSON.stringify(after.body)).not.toContain('North Car Street');

    // The maker sees the address (with the recipient's phone) and can go on.
    const forMaker = await f
      .http()
      .get(`/seller/orders/${orderId}`)
      .set(f.auth(m.token))
      .expect(200);
    expect(forMaker.body.address).toMatchObject({
      name: 'Amma',
      phone: `+91${phone}`,
      line1: '7, North Car Street',
      pincode: '620002',
    });
    expect(forMaker.body.gift).toMatchObject({ recipientName: 'Amma', confirmed: true });

    // The page shows the handover code to the recipient, never the address back.
    const confirmed = await request(app.getHttpServer()).get(pathOf(link)).expect(200);
    expect(confirmed.text).not.toContain('North Car Street');
    const code = /id="code">(\d{6})</.exec(confirmed.text)?.[1];
    expect(code).toMatch(/^\d{6}$/);
    await f.makerAct(m, orderId, 'preparing').expect(200);
    await f.makerAct(m, orderId, 'ready').expect(200);
    await f.makerAct(m, orderId, 'complete', { code }).expect(200);

    // Both sides heard about the claim.
    await f.settle();
    const templates = (
      await prisma.notification.findMany({
        where: { userId: { in: [sender.userId, m.userId] } },
        select: { template: true },
      })
    ).map((n) => n.template);
    expect(templates).toEqual(
      expect.arrayContaining(['gift_claimed_for_buyer', 'gift_claimed_for_seller']),
    );
  });

  it('a tampered link, a slot not offered, or a bad pincode is refused', async () => {
    const { view } = await giftOrder();
    const link = view.gift.shareUrl as string;
    const bad = pathOf(link).slice(0, -2) + (pathOf(link).endsWith('aa') ? 'bb' : 'aa');
    await request(app.getHttpServer()).get(bad).expect(404);
    expect((await claim(link, { slotStart: '2030-01-01T04:30:00.000Z' })).status).toBe(409);
    expect((await claim(link, { pincode: '12345' })).status).toBe(400);
  });

  it("a voice note must be the sender's own gift note; the page plays it", async () => {
    const other = await f.user();
    const notMine = (await voiceNote(app, other.token, 10_000, 'gift_voice_note')).mediaId;
    const { variantId } = await maker();
    const sender = await f.user();
    await f
      .http()
      .put(`/cart/items/${variantId}`)
      .set(f.auth(sender.token))
      .send({ quantity: 1 })
      .expect(200);
    const refused = await f
      .http()
      .post('/orders')
      .set(f.auth(sender.token))
      .set(f.key())
      .send({
        fulfilmentMode: 'local_delivery',
        expectedTotalPaise: 48_000,
        gift: { recipientName: 'Appa', recipientPhone: newPhone(), voiceNoteId: notMine },
      });
    expect(refused.status).toBeGreaterThanOrEqual(400);
    expect(refused.status).toBeLessThan(500);

    const mine = (await voiceNote(app, sender.token, 12_000, 'gift_voice_note')).mediaId;
    await f
      .http()
      .put(`/cart/items/${variantId}`)
      .set(f.auth(sender.token))
      .send({ quantity: 1 })
      .expect(200);
    const ok = await f
      .http()
      .post('/orders')
      .set(f.auth(sender.token))
      .set(f.key())
      .send({
        fulfilmentMode: 'local_delivery',
        expectedTotalPaise: 48_000,
        gift: { recipientName: 'Appa', recipientPhone: newPhone(), voiceNoteId: mine },
      });
    expect(ok.status).toBe(201);
    expect(ok.body.gift).toMatchObject({ hasVoiceNote: true });
    // Not paid yet: there is no page.
    await request(app.getHttpServer()).get(pathOf(ok.body.gift.shareUrl)).expect(404);
    const start = await f
      .http()
      .post(`/orders/${ok.body.id}/pay`)
      .set(f.auth(sender.token))
      .set(f.key())
      .expect(201);
    await f.pay({
      providerOrderId: start.body.providerOrderId,
      total: 48_000,
      orderId: ok.body.id,
    });
    await f.settle();
    const page = await request(app.getHttpServer()).get(pathOf(ok.body.gift.shareUrl)).expect(200);
    expect(page.text).toContain('<audio');
  });

  it('nobody claims it in time: cancelled and refunded in full to the sender', async () => {
    const { m, sender, orderId, view } = await giftOrder();
    await f.makerAct(m, orderId, 'accept').expect(200);
    await prisma.giftOrder.update({
      where: { orderId },
      data: { claimBy: new Date(Date.now() - 60_000) },
    });
    expect(await gifts.cancelUnclaimed()).toBeGreaterThanOrEqual(1);
    await f.settle();
    const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(order.status).toBe('cancelled_by_buyer');
    const payment = await prisma.payment.findFirstOrThrow({ where: { orderId } });
    expect(razorpay.refunds.get(payment.providerPaymentId!)?.[0]).toMatchObject({
      amount: 48_000,
    });
    expect(
      await prisma.notification.count({
        where: { userId: sender.userId, template: 'gift_unclaimed_for_buyer' },
      }),
    ).toBe(1);
    // The link now says it was cancelled and takes no answer.
    const page = await request(app.getHttpServer()).get(pathOf(view.gift.shareUrl)).expect(200);
    expect(page.text).not.toContain('name="slotStart"');
    expect((await claim(view.gift.shareUrl).catch(() => ({ status: 0 }))).status).not.toBe(303);
  });

  it('7 days after delivery the page and note are gone and the phone is cleared', async () => {
    const { m, orderId, view } = await giftOrder();
    const link = view.gift.shareUrl as string;
    await f.makerAct(m, orderId, 'accept').expect(200);
    await claim(link);
    const code = /id="code">(\d{6})</.exec(
      (await request(app.getHttpServer()).get(pathOf(link))).text,
    )![1]!;
    await f.makerAct(m, orderId, 'preparing').expect(200);
    await f.makerAct(m, orderId, 'ready').expect(200);
    await f.makerAct(m, orderId, 'complete', { code }).expect(200);
    await prisma.order.update({
      where: { id: orderId },
      data: { completedAt: new Date(Date.now() - 8 * 86_400_000) },
    });
    expect(await gifts.clearOld()).toBeGreaterThanOrEqual(1);
    const g = await prisma.giftOrder.findUniqueOrThrow({ where: { orderId } });
    expect(g).toMatchObject({ recipientPhone: null, cardText: null, voiceNoteId: null });
    expect(g.noteGoneAt).not.toBeNull();
    const page = await request(app.getHttpServer()).get(pathOf(link)).expect(410);
    expect(page.text).not.toContain('Happy Pongal!');
  });

  it('recipients who later sign up are counted', async () => {
    const { phone, orderId } = await giftOrder();
    await request(app.getHttpServer())
      .post('/auth/session')
      .send({
        firebaseIdToken: `ok|gift-recipient-${phone}|+91${phone}`,
        language: 'ta',
        consents: [
          { purpose: 'terms', granted: true, version: LEGAL_VERSIONS.terms },
          { purpose: 'privacy', granted: true, version: LEGAL_VERSIONS.privacy },
        ],
      })
      .expect(200);
    await f.settle();
    const g = await prisma.giftOrder.findUniqueOrThrow({ where: { orderId } });
    expect(g.recipientSignedUpAt).not.toBeNull();
    const metrics = await gifts.metrics(30);
    expect(metrics.giftOrders).toBeGreaterThanOrEqual(1);
    expect(metrics.recipientsSignedUp).toBeGreaterThanOrEqual(1);
  });

  it("the sender's data export never carries the recipient's address", async () => {
    const { m, sender, orderId, view } = await giftOrder();
    await f.makerAct(m, orderId, 'accept').expect(200);
    await claim(view.gift.shareUrl);
    const exp = await app.get(PrivacyService).export(sender.userId);
    expect(JSON.stringify(exp)).toContain(orderId);
    expect(JSON.stringify(exp)).not.toContain('North Car Street');
  });

  it('a recipient who deletes their account loses their details from gifts sent to them', async () => {
    const { phone, orderId, m, view } = await giftOrder();
    await f.makerAct(m, orderId, 'accept').expect(200);
    await claim(view.gift.shareUrl);
    const idToken = `ok|gift-erase-${phone}|+91${phone}`;
    const res = await request(app.getHttpServer())
      .post('/auth/session')
      .send({
        firebaseIdToken: idToken,
        language: 'ta',
        consents: [
          { purpose: 'terms', granted: true, version: LEGAL_VERSIONS.terms },
          { purpose: 'privacy', granted: true, version: LEGAL_VERSIONS.privacy },
        ],
      })
      .expect(200);
    // While the gift is on its way, the deletion waits (the maker needs the address).
    const blocked = await f
      .http()
      .post('/me/deletion')
      .set(f.auth(res.body.accessToken))
      .send({ firebaseIdToken: idToken });
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.details.blockers).toEqual([{ kind: 'gifts_on_the_way', count: 1 }]);
    const page = await request(app.getHttpServer()).get(pathOf(view.gift.shareUrl)).expect(200);
    const code = /id="code">(\d{6})</.exec(page.text)?.[1];
    await f.makerAct(m, orderId, 'preparing').expect(200);
    await f.makerAct(m, orderId, 'ready').expect(200);
    await f.makerAct(m, orderId, 'complete', { code }).expect(200);
    await f
      .http()
      .post('/me/deletion')
      .set(f.auth(res.body.accessToken))
      .send({ firebaseIdToken: idToken })
      .expect(201);
    await app.get(PrivacyService).runDue(new Date(Date.now() + 60 * 86_400_000));
    const g = await prisma.giftOrder.findUniqueOrThrow({ where: { orderId } });
    expect(g).toMatchObject({ recipientPhone: null, recipientName: 'Recipient' });
    const o = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(o.addressSnapshot).toBeNull();
  });

  it('a profile name never reaches the text as anything but a plain first name', () => {
    expect(safeFirstName('Priya Raman')).toBe('Priya');
    expect(safeFirstName('ப்ரியா')).toBe('ப்ரியா');
    expect(safeFirstName('http://evil.example')).toBe('Someone');
    expect(safeFirstName('evil.com')).toBe('Someone');
    expect(safeFirstName('bit.ly')).toBe('Someone');
    expect(safeFirstName("O'Neil")).toBe("O'Neil");
    expect(safeFirstName(null)).toBe('Someone');
  });
});
