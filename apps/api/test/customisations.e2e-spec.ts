import type { INestApplication } from '@nestjs/common';
import {
  CUSTOMISE_MAX_OPEN,
  type CustomiseSettings,
  DELETION_COOLING_OFF_DAYS,
} from '@xatu/shared';
import { CatalogService } from '../src/modules/catalog/catalog.service.js';
import { CustomisationsService } from '../src/modules/customs/customisations.service.js';
import { slotsFor } from '../src/modules/orders/pickup.js';
import { PrivacyService } from '../src/modules/privacy/privacy.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { clearRateLimits, createTestApp } from './support/app.js';
import { flows } from './support/flows.js';
import { readyPhoto } from './support/media.js';
import type { FakeRazorpay } from './support/razorpay.js';

// "Customise this product": the maker approves the price and days first, then the buyer pays.
describe('Customise this product (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let razorpay: FakeRazorpay;
  let service: CustomisationsService;
  let f: ReturnType<typeof flows>;

  beforeAll(async () => {
    ({ app, razorpay } = await createTestApp());
    prisma = app.get(PrismaService);
    service = app.get(CustomisationsService);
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

  const SETTINGS: CustomiseSettings = {
    enabled: true,
    description: 'Painted to order',
    options: [
      {
        id: 'colour',
        kind: 'colour',
        label: null,
        required: true,
        choices: [
          { id: 'red', label: 'Red', extraPaise: 0 },
          { id: 'gold', label: 'Gold', extraPaise: 5_000 },
        ],
      },
    ],
    text: { label: 'Name to paint', maxLength: 12, required: false, extraPaise: 2_000 },
    photo: 'optional',
    allowNote: true,
    feePaise: 3_000,
    minDays: 4,
    maxDays: 7,
    restrictions: 'No logos',
  };
  type Auth = { token: string };
  const get = (u: Auth, path: string) => f.http().get(path).set(f.auth(u.token));
  const post = (u: Auth, path: string, body: object = {}) =>
    f.http().post(path).set(f.auth(u.token)).set(f.key()).send(body);
  const put = (u: Auth, path: string, body: object) =>
    f.http().put(path).set(f.auth(u.token)).send(body);

  /** A shop with one live product at ₹450 that can be customised. */
  async function setUp(settings: Partial<CustomiseSettings> = {}) {
    const maker = await f.shop();
    const product = await f.product(maker);
    await put(maker, `/seller/products/${product.id}/customise`, {
      ...SETTINGS,
      ...settings,
    }).expect(200);
    const buyer = await f.user();
    const variantId = product.variants[0]!.id;
    // 2 × (₹450 + ₹30 fee + ₹50 gold + ₹20 name) = ₹1,100
    const body = {
      productId: product.id,
      variantId,
      quantity: 2,
      choices: { colour: 'gold' },
      text: 'Meena',
      note: 'Matte finish please',
      expectedTotalPaise: 1_10_000,
    };
    return { maker, buyer, product, variantId, body };
  }
  const told = async (userId: string, template: string) => {
    await f.settle();
    return prisma.notification.findMany({ where: { userId, template } });
  };
  /** Request → offer → the buyer's yes. */
  async function agreed(price = 1_10_000, days = 5) {
    const s = await setUp();
    const id = (await post(s.buyer, '/customisations', s.body).expect(201)).body.id as string;
    await post(s.maker, `/seller/customisations/${id}/offer`, { pricePaise: price, days }).expect(
      200,
    );
    const acc = await post(s.buyer, `/customisations/${id}/accept`, { pricePaise: price, days });
    expect(acc.status).toBe(200);
    return { ...s, id, itemVariantId: acc.body.variantId as string, price };
  }
  async function checkout(s: Awaited<ReturnType<typeof agreed>>) {
    const bag = await get(s.buyer, '/cart').expect(200);
    const order = await post(s.buyer, '/orders', {
      fulfilmentMode: 'pickup',
      expectedTotalPaise: bag.body.subtotalPaise,
      pickupSlotStart: bag.body.pickupSlots[0].start,
    }).expect(201);
    const start = await post(s.buyer, `/orders/${order.body.id}/pay`).expect(201);
    return {
      orderId: order.body.id as string,
      providerOrderId: start.body.providerOrderId as string,
      total: bag.body.subtotalPaise as number,
      bag: bag.body,
    };
  }

  it('only the owner sets it up; buyers see it only while it is on', async () => {
    const { maker, product } = await setUp();
    const stranger = await f.shop();
    await put(stranger, `/seller/products/${product.id}/customise`, SETTINGS).expect(403);
    expect((await f.http().get(`/products/${product.id}`)).body.customise).toMatchObject({
      feePaise: 3_000,
      minDays: 4,
      maxDays: 7,
    });
    expect((await get(maker, `/seller/products/${product.id}`)).body.customise.enabled).toBe(true);

    await put(maker, `/seller/products/${product.id}/customise`, {
      ...SETTINGS,
      minDays: 9,
    }).expect(400);
    await put(maker, `/seller/products/${product.id}/customise`, {
      ...SETTINGS,
      enabled: false,
    }).expect(200);
    expect((await f.http().get(`/products/${product.id}`)).body.customise).toBeNull();
    // The maker keeps the settings for later.
    expect((await get(maker, `/seller/products/${product.id}`)).body.customise).toMatchObject({
      enabled: false,
      feePaise: 3_000,
    });
  });

  it('the server decides the estimate and checks every choice', async () => {
    const { maker, buyer, body, product } = await setUp();
    // A made-up price is refused with the real one.
    const cheap = await post(buyer, '/customisations', { ...body, expectedTotalPaise: 100 });
    expect(cheap.status).toBe(409);
    expect(cheap.body.error).toMatchObject({
      code: 'price_changed',
      details: { totalPaise: 1_10_000 },
    });
    const bad = async (patch: object, code = 'customise_incomplete', status = 422) => {
      const res = await post(buyer, '/customisations', { ...body, ...patch });
      expect([res.status, res.body.error?.code]).toEqual([status, code]);
    };
    await bad({ choices: {} });
    await bad({ choices: { colour: 'blue' } });
    await bad({ choices: { colour: 'gold', size: 'xl' } });
    await bad({ text: 'A name that is too long' });
    await bad({ text: '9840012345' }, 'contact_details');
    await bad({ neededBy: '2020-01-01' }, 'needed_by_out_of_range');
    const other = await f.product(maker);
    await bad({ variantId: other.variants[0]!.id }, 'product_not_found', 404);
    await bad({ productId: other.id }, 'product_not_found', 404);
    // Someone else's photo can't be used, and a maker can't ask themselves.
    const stranger = await f.user();
    const photoId = await readyPhoto(app, stranger.token, 'request_photo');
    expect((await post(buyer, '/customisations', { ...body, photoId })).status).toBe(403);
    expect((await post(maker, '/customisations', body)).body.error.code).toBe('cannot_buy_own');

    await f.setFlag('custom_products', false);
    await post(buyer, '/customisations', body).expect(503);
    await f.setFlag('custom_products', true);
    const ok = await post(buyer, '/customisations', body).expect(201);
    expect(ok.body).toMatchObject({
      status: 'requested',
      quantity: 2,
      estimatePaise: 1_10_000,
      minDays: 4,
      maxDays: 7,
      offer: null,
      buyerName: null,
      product: { id: product.id },
    });
    expect(ok.body.lines).toEqual([
      { kind: 'colour', label: null, value: 'Gold', extraPaise: 5_000 },
      { kind: 'text', label: 'Name to paint', value: 'Meena', extraPaise: 2_000 },
    ]);
  });

  it('a request belongs to its buyer and its maker only; five open at most', async () => {
    const { maker, buyer, body } = await setUp();
    const id = (await post(buyer, '/customisations', body).expect(201)).body.id as string;
    const stranger = await f.user();
    const otherMaker = await f.shop();
    await get(stranger, `/customisations/${id}`).expect(404);
    await get(maker, `/customisations/${id}`).expect(404);
    await get(otherMaker, `/seller/customisations/${id}`).expect(404);
    const offer = { pricePaise: 1_10_000, days: 5 };
    await post(otherMaker, `/seller/customisations/${id}/offer`, offer).expect(404);
    await post(otherMaker, `/seller/customisations/${id}/decline`, { reason: 'no' }).expect(404);
    await post(stranger, `/customisations/${id}/cancel`).expect(404);
    expect((await get(otherMaker, '/seller/customisations')).body).toEqual([]);
    expect((await get(maker, '/seller/customisations')).body).toHaveLength(1);
    expect(await told(maker.userId, 'customise_request_for_seller')).toHaveLength(1);
    // No phone number reaches the maker.
    const seen = await get(maker, `/seller/customisations/${id}`).expect(200);
    expect(JSON.stringify(seen.body)).not.toContain('+91');

    for (let i = 1; i < CUSTOMISE_MAX_OPEN; i++) {
      await post(buyer, '/customisations', body).expect(201);
    }
    expect((await post(buyer, '/customisations', body)).body.error.code).toBe(
      'too_many_requests_open',
    );
    await post(buyer, `/customisations/${id}/cancel`).expect(200);
    await post(buyer, '/customisations', body).expect(201);
  });

  it('question, answer, a changed offer, then no: everyone hears about it', async () => {
    const { maker, buyer, body } = await setUp();
    const id = (await post(buyer, '/customisations', body).expect(201)).body.id as string;
    const asked = await post(maker, `/seller/customisations/${id}/question`, {
      body: 'Glossy or matte? Call 98400 12345',
    }).expect(200);
    expect(asked.body.status).toBe('question');
    expect(asked.body.messages[0].body).not.toContain('98400');
    expect(await told(buyer.userId, 'customise_question_for_buyer')).toHaveLength(1);

    const answered = await post(buyer, `/customisations/${id}/reply`, { body: 'Matte' });
    expect(answered.body).toMatchObject({ status: 'requested' });
    expect(answered.body.messages.map((m: { from: string }) => m.from)).toEqual(['maker', 'buyer']);
    expect(await told(maker.userId, 'customise_answer_for_seller')).toHaveLength(1);

    const offered = await post(maker, `/seller/customisations/${id}/offer`, {
      pricePaise: 1_30_000,
      days: 10,
      note: 'Gold leaf costs more now',
    }).expect(200);
    expect(offered.body.offer).toEqual({
      pricePaise: 1_30_000,
      days: 10,
      note: 'Gold leaf costs more now',
      changed: true,
    });
    expect(await told(buyer.userId, 'customise_changed_for_buyer')).toHaveLength(1);

    // The buyer asks for a change: the old offer can't be accepted any more.
    await post(buyer, `/customisations/${id}/reply`, { body: 'Can you do it for less?' }).expect(
      200,
    );
    const stale = { pricePaise: 1_30_000, days: 10 };
    expect((await post(buyer, `/customisations/${id}/accept`, stale)).status).toBe(409);

    const no = await post(maker, `/seller/customisations/${id}/decline`, {
      reason: 'No gold leaf left',
    }).expect(200);
    expect(no.body).toMatchObject({ status: 'declined', declineReason: 'No gold leaf left' });
    expect(await told(buyer.userId, 'customise_declined_for_buyer')).toHaveLength(1);
    // Over: nobody can act on it.
    await post(maker, `/seller/customisations/${id}/offer`, stale).expect(409);
    await post(buyer, `/customisations/${id}/reply`, { body: 'Please' }).expect(409);
    await post(buyer, `/customisations/${id}/cancel`).expect(409);
  });

  it('the buyer pays the approved price, and the order needs no second yes', async () => {
    const s = await agreed(1_20_000, 6);
    expect(await told(s.buyer.userId, 'customise_changed_for_buyer')).toHaveLength(1);
    // Accepting twice keeps one item, at the approved price, alone in the bag.
    const again = await post(s.buyer, `/customisations/${s.id}/accept`, {
      pricePaise: 1_20_000,
      days: 6,
    }).expect(200);
    expect(again.body).toEqual({ variantId: s.itemVariantId, orderId: null });
    const { orderId, providerOrderId, total, bag } = await checkout(s);
    expect(total).toBe(1_20_000);
    expect(bag.lines).toHaveLength(1);
    // Ready no sooner than the agreed days.
    const shop = await prisma.sellerProfile.findUniqueOrThrow({ where: { id: s.maker.id } });
    const slots = slotsFor(shop.openingHours as never, [{ leadTimeDays: 6 }] as never, new Date());
    expect(bag.pickupSlots[0].start).toBe(slots[0]!.start.toISOString());

    // A checkout is waiting: accept points to it, and nothing can be pulled away meanwhile.
    expect(
      (await post(s.buyer, `/customisations/${s.id}/accept`, { pricePaise: 1_20_000, days: 6 }))
        .body,
    ).toEqual({ variantId: null, orderId });
    expect(
      (await post(s.maker, `/seller/customisations/${s.id}/decline`, { reason: 'Sorry' })).body
        .error.code,
    ).toBe('payment_in_progress');
    expect((await post(s.buyer, `/customisations/${s.id}/cancel`)).body.error.code).toBe(
      'payment_in_progress',
    );

    await f.pay({ providerOrderId, total, orderId });
    const order = await get(s.buyer, `/orders/${orderId}`).expect(200);
    expect(order.body.status).toBe('accepted');
    expect(order.body.canCancel).toBe(false);
    expect(order.body.items[0].customisation).toMatchObject({
      requestId: s.id,
      quantity: 2,
      pricePaise: 1_20_000,
      estimatePaise: 1_10_000,
      days: 6,
      note: 'Matte finish please',
      hasPhoto: false,
    });
    expect((await get(s.maker, `/seller/orders/${orderId}`)).body.items[0].customisation).toEqual(
      order.body.items[0].customisation,
    );
    expect((await get(s.buyer, `/customisations/${s.id}`)).body).toMatchObject({
      status: 'ordered',
      orderId,
      expiresAt: null,
    });

    // The maker hears "start making it", not "accept it".
    expect(await told(s.maker.userId, 'customise_paid_for_seller')).toHaveLength(1);
    expect(await told(s.maker.userId, 'order_new_for_seller')).toHaveLength(0);
    await f.makerAct(s.maker, orderId, 'preparing').expect(200);
    expect(await told(s.buyer.userId, 'customise_started_for_buyer')).toHaveLength(1);

    // Later listing edits change nothing, and the database refuses to rewrite what was agreed.
    await put(s.maker, `/seller/products/${s.product.id}/customise`, {
      ...SETTINGS,
      feePaise: 9_99_00,
    }).expect(200);
    expect((await get(s.buyer, `/orders/${orderId}`)).body.items[0].customisation).toEqual(
      order.body.items[0].customisation,
    );
    await expect(
      prisma.orderItem.updateMany({ where: { orderId }, data: { customisation: { x: 1 } } }),
    ).rejects.toThrow(/never changes/);
    // The one-off item can't be bought again.
    expect((await put(s.buyer, `/cart/items/${s.itemVariantId}`, { quantity: 1 })).status).toBe(
      404,
    );
  });

  it('a review of the finished piece shows on the listing it was made from', async () => {
    const s = await agreed(1_20_000, 6);
    const { orderId, providerOrderId, total } = await checkout(s);
    await f.pay({ providerOrderId, total, orderId });
    await prisma.order.update({
      where: { id: orderId },
      data: { status: 'completed', completedAt: new Date() },
    });
    const item = await prisma.orderItem.findFirstOrThrow({ where: { orderId } });
    await post(s.buyer, '/reviews', { orderItemId: item.id, rating: 4, body: 'Lovely' }).expect(
      201,
    );
    const seen = (await get(s.buyer, `/products/${s.product.id}/reviews`).expect(200)).body;
    expect(seen.summary).toEqual({ average: 4, count: 1 });
    expect(seen.items[0]).toMatchObject({ rating: 4, body: 'Lovely' });
  });

  it('nobody else can buy the one-off item', async () => {
    const s = await agreed();
    const stranger = await f.user();
    await put(stranger, `/cart/items/${s.itemVariantId}`, { quantity: 1 }).expect(404);
  });

  it('a bag with ordinary items too still waits for the maker', async () => {
    const s = await agreed();
    const extra = await f.product(s.maker, 10_000n);
    await put(s.buyer, `/cart/items/${extra.variants[0]!.id}`, { quantity: 1 }).expect(200);
    const o = await checkout(s);
    await f.pay(o);
    expect((await get(s.buyer, `/orders/${o.orderId}`)).body.status).toBe('placed');
    expect(await told(s.maker.userId, 'order_new_for_seller')).toHaveLength(1);
  });

  it('no answer in 48 hours closes it; a payment in progress is never cut off', async () => {
    const waiting = await setUp();
    const id = (await post(waiting.buyer, '/customisations', waiting.body).expect(201)).body.id;
    const paying = await agreed();
    const o = await checkout(paying);
    const idle = await agreed();
    const later = new Date(Date.now() + 49 * 3_600_000);
    await service.expire(later);
    expect((await get(waiting.buyer, `/customisations/${id}`)).body.status).toBe('expired');
    expect(await told(waiting.buyer.userId, 'customise_expired_for_buyer')).toHaveLength(1);
    expect((await get(idle.buyer, `/customisations/${idle.id}`)).body.status).toBe('expired');
    // The item left the bag's reach with it.
    const bag = await get(idle.buyer, '/cart').expect(200);
    expect(bag.body.lines[0].problem).toBe('unavailable');
    expect((await get(paying.buyer, `/customisations/${paying.id}`)).body.status).toBe('accepted');
    await f.pay(o);
    expect((await get(paying.buyer, `/orders/${o.orderId}`)).body.status).toBe('accepted');
  });

  it('turning it off or pausing the shop stops new requests', async () => {
    const { maker, buyer, body, product } = await setUp();
    await prisma.sellerProfile.update({ where: { id: maker.id }, data: { status: 'paused' } });
    expect((await post(buyer, '/customisations', body)).body.error.code).toBe('shop_not_accepting');
    await prisma.sellerProfile.update({ where: { id: maker.id }, data: { status: 'active' } });
    await put(maker, `/seller/products/${product.id}/customise`, {
      ...SETTINGS,
      enabled: false,
    }).expect(200);
    await post(buyer, '/customisations', body).expect(404);
  });

  it("the export has the buyer's requests, and deleting the account wipes their words", async () => {
    const { maker, buyer, body } = await setUp();
    const id = (await post(buyer, '/customisations', body).expect(201)).body.id as string;
    await post(maker, `/seller/customisations/${id}/question`, { body: 'Which size?' }).expect(200);
    await post(buyer, `/customisations/${id}/reply`, { body: 'For my sister Meena' }).expect(200);
    const mine = await get(buyer, '/me/export').expect(200);
    expect(JSON.stringify(mine.body)).toContain('Matte finish please');
    expect(JSON.stringify(mine.body)).toContain('For my sister Meena');

    await post(buyer, '/me/deletion', { firebaseIdToken: buyer.idToken }).expect(201);
    await app
      .get(PrivacyService)
      .runDue(new Date(Date.now() + (DELETION_COOLING_OFF_DAYS + 1) * 86_400_000));
    const left = await prisma.customisation.findUniqueOrThrow({
      where: { id },
      include: { messages: { orderBy: { createdAt: 'asc' } } },
    });
    expect(left).toMatchObject({ status: 'cancelled', lines: [], note: null, expiresAt: null });
    expect(left.messages.map((m) => m.body)).toEqual(['Which size?', '']);
    // The maker still sees that there was a request, without the person.
    const seen = await get(maker, `/seller/customisations/${id}`).expect(200);
    expect(JSON.stringify(seen.body)).not.toContain('Meena');
  });

  it('money that arrives after the maker said no is refunded, never made into an order', async () => {
    const s = await agreed();
    const { orderId, providerOrderId, total } = await checkout(s);
    // The hold ran out while the buyer was still on the payment page, and the maker took it back.
    await prisma.inventoryReservation.updateMany({
      where: { orderId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await post(s.maker, `/seller/customisations/${s.id}/decline`, { reason: 'No clay' }).expect(
      200,
    );
    await f.pay({ providerOrderId, total, orderId });
    const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(order.acceptedAt).toBeNull();
    expect(['placed', 'accepted']).not.toContain(order.status);
    expect(
      await prisma.outboxEvent.count({
        where: { topic: 'order.refund_needed', aggregateId: orderId },
      }),
    ).toBe(1);
    expect((await get(s.buyer, `/customisations/${s.id}`)).body).toMatchObject({
      status: 'declined',
      orderId: null,
    });
  });

  it('once it is paid nobody can take it back, even before the order is linked', async () => {
    const s = await agreed();
    // What the payment does first, in its own transaction: the one piece is sold.
    await prisma.productVariant.update({ where: { id: s.itemVariantId }, data: { stock: 0 } });
    const no = await post(s.maker, `/seller/customisations/${s.id}/decline`, { reason: 'Sorry' });
    expect(no.body.error.code).toBe('payment_in_progress');
    await prisma.customisation.update({
      where: { id: s.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await service.expire();
    expect((await prisma.customisation.findUniqueOrThrow({ where: { id: s.id } })).status).toBe(
      'accepted',
    );
  });

  it('a product staff take down, or the kill switch, stops offers and payments too', async () => {
    const s = await agreed();
    const seen = { pricePaise: s.price, days: 5 };
    const accept = () => post(s.buyer, `/customisations/${s.id}/accept`, seen);
    const catalog = app.get(CatalogService);
    await catalog.holdProduct(s.product.id);
    expect((await accept()).status).toBe(404);
    const bag = await get(s.buyer, '/cart').expect(200);
    const order = await post(s.buyer, '/orders', {
      fulfilmentMode: 'pickup',
      expectedTotalPaise: s.price,
      pickupSlotStart: new Date(Date.now() + 6 * 86_400_000).toISOString(),
    });
    expect(order.status).toBe(409);
    expect(bag.body.subtotalPaise).not.toBe(s.price);

    // A request that is still waiting can't get an offer, and an old offer can't be accepted.
    const other = await f.user();
    await prisma.product.update({
      where: { id: s.product.id },
      data: { moderationStatus: 'live' },
    });
    const id = (await post(other, '/customisations', s.body).expect(201)).body.id as string;
    await post(s.maker, `/seller/customisations/${id}/offer`, seen).expect(200);
    await catalog.holdProduct(s.product.id);
    expect((await post(s.maker, `/seller/customisations/${id}/offer`, seen)).status).toBe(404);
    expect((await post(other, `/customisations/${id}/accept`, seen)).status).toBe(404);

    // Staff put it back: both go on. A piece they stopped by itself stays stopped.
    const moderate = (productId: string, to: 'live' | 'removed') =>
      prisma.$transaction((tx) => catalog.staffModerateTx(tx, productId, to));
    const piece = await prisma.product.findFirstOrThrow({ where: { customisedAs: { id: s.id } } });
    await moderate(piece.id, 'removed');
    await moderate(s.product.id, 'live');
    expect((await accept()).status).toBe(404);
    await moderate(piece.id, 'live');
    expect((await accept()).status).toBe(200);
    await f.setFlag('custom_products', false);
    expect((await accept()).body.error.code).toBe('temporarily_unavailable');
    expect((await post(s.maker, `/seller/customisations/${id}/offer`, seen)).status).toBe(503);
  });

  it("deleting the maker's account clears their words from old orders, and nothing else", async () => {
    const s = await setUp();
    const id = (await post(s.buyer, '/customisations', s.body).expect(201)).body.id as string;
    const offer = { pricePaise: 1_10_000, days: 5 };
    await post(s.maker, `/seller/customisations/${id}/offer`, {
      ...offer,
      note: 'Zyx will paint it herself',
    }).expect(200);
    const acc = await post(s.buyer, `/customisations/${id}/accept`, offer).expect(200);
    const o = await checkout({ ...s, id, itemVariantId: acc.body.variantId, price: 1_10_000 });
    const paymentId = await f.pay(o);
    const item = () => prisma.orderItem.findFirstOrThrow({ where: { orderId: o.orderId } });
    const before = (await item()).customisation as Record<string, unknown>;
    expect(before.makerNote).toBe('Zyx will paint it herself');
    // The note can only be cleared, and only by itself.
    for (const data of [
      { ...before, makerNote: 'Something else' },
      { ...before, makerNote: null, pricePaise: 1 },
    ]) {
      await expect(
        prisma.orderItem.updateMany({
          where: { orderId: o.orderId },
          data: { customisation: data as never },
        }),
      ).rejects.toThrow(/never changes/);
    }

    await f.makerAct(s.maker, o.orderId, 'cancel', { reason: 'cannot_make_in_time' }).expect(200);
    await f.settle();
    // The buyer's refund has to finish before the shop can be deleted.
    const refund = await prisma.refundRequest.findFirstOrThrow({ where: { orderId: o.orderId } });
    await f.webhook('refund.processed', {
      orderId: o.providerOrderId,
      paymentId,
      amount: o.total,
      xatuOrderId: o.orderId,
      refundId: refund.providerRefundId!,
      receipt: refund.id,
    });
    await f.settle();
    await post(s.maker, '/me/deletion', { firebaseIdToken: s.maker.idToken }).expect(201);
    await app
      .get(PrivacyService)
      .runDue(new Date(Date.now() + (DELETION_COOLING_OFF_DAYS + 1) * 86_400_000));
    expect((await item()).customisation).toEqual({ ...before, makerNote: null });
    const made = await prisma.product.findFirstOrThrow({ where: { customisedAs: { id } } });
    expect(JSON.stringify(made.customisation)).not.toContain('Zyx');
  });
});
