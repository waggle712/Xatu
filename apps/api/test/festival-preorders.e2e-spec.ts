import type { INestApplication } from '@nestjs/common';
import { LEGAL_VERSIONS } from '@xatu/shared';
import { FestivalsService } from '../src/modules/festivals/festivals.service.js';
import { CatalogService } from '../src/modules/catalog/catalog.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { clearRateLimits, createTestApp } from './support/app.js';
import { flows } from './support/flows.js';
import { readyPhoto } from './support/media.js';
import type { FakeRazorpay } from './support/razorpay.js';

// Prompt 27: Festival Pre-order Calendar. MONEY: full payment at checkout, a slot cap enforced
// with the same stock locks as ordinary orders, refunds through the ordinary cancel paths.
describe('Festival pre-orders (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let razorpay: FakeRazorpay;
  let festivals: FestivalsService;
  let f: ReturnType<typeof flows>;
  let n = 0;

  /** "YYYY-MM-DD" n days from today (IST). */
  const day = (d: number) =>
    new Date(Date.now() + 5.5 * 3_600_000 + d * 86_400_000).toISOString().slice(0, 10);
  const istYmd = (iso: string) =>
    new Date(new Date(iso).getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);

  beforeAll(async () => {
    ({ app, razorpay } = await createTestApp());
    prisma = app.get(PrismaService);
    festivals = app.get(FestivalsService);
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
    await f.setFlag('festival_preorders', true);
  });
  afterAll(async () => {
    await prisma.featureFlag.deleteMany();
    await app.close();
  });

  /** An admin sets up a festival (audited). */
  async function festival(fulfilDays = 10) {
    n += 1;
    const admin = await f.staff('admin');
    const res = await f
      .http()
      .post('/admin/festivals')
      .set(f.auth(admin.token))
      .set(f.key())
      .send({
        slug: `pongal-test-${Date.now().toString(36)}-${n}`,
        nameEn: 'Pongal',
        nameTa: 'பொங்கல்',
        city: 'Trichy',
        banner: 'pongal',
        preordersOpenOn: day(0),
        startsOn: day(fulfilDays),
        endsOn: day(fulfilDays + 3),
        active: true,
        reason: 'Pongal pre-orders for the pilot',
      })
      .expect(201);
    return res.body as { id: string; slug: string };
  }

  /** A maker with a live product (with a photo) opens a window with `cap` places. */
  async function window(cap = 3, fulfilDays = 10) {
    const fest = await festival(fulfilDays);
    const m = await f.shop();
    const p = await f.product(m, 30_000n);
    const mediaId = await readyPhoto(app, m.token);
    await f
      .http()
      .put(`/seller/products/${p.id}/photos`)
      .set(f.auth(m.token))
      .send({ mediaIds: [mediaId] })
      .expect(200);
    const res = await f
      .http()
      .post('/seller/preorder-windows')
      .set(f.auth(m.token))
      .set(f.key())
      .send({
        campaignId: fest.id,
        productId: p.id,
        variantId: p.variants[0]!.id,
        slotCap: cap,
        fulfilmentDate: day(fulfilDays),
      })
      .expect(201);
    return {
      fest,
      m,
      p,
      w: res.body as { windowId: string; variantId: string; fulfilmentDate: string },
    };
  }

  /** Puts `qty` of a pre-order in a new buyer's bag and checks out on the fulfilment day. */
  async function preorder(
    variantId: string,
    qty: number,
    buyer?: { token: string; userId: string },
  ) {
    const b = buyer ?? (await f.user());
    await f
      .http()
      .put(`/cart/items/${variantId}`)
      .set(f.auth(b.token))
      .send({ quantity: qty, replaceCart: true })
      .expect(200);
    const bag = await f.http().get('/cart').set(f.auth(b.token)).expect(200);
    const slot = bag.body.pickupSlots[0]?.start as string | undefined;
    const res = await f
      .http()
      .post('/orders')
      .set(f.auth(b.token))
      .set(f.key())
      .send({ fulfilmentMode: 'pickup', expectedTotalPaise: 30_000 * qty, pickupSlotStart: slot });
    return { buyer: b, bag: bag.body, res };
  }

  async function pay(buyer: { token: string }, orderId: string, total: number) {
    const start = await f
      .http()
      .post(`/orders/${orderId}/pay`)
      .set(f.auth(buyer.token))
      .set(f.key())
      .expect(201);
    await f.pay({ providerOrderId: start.body.providerOrderId, total, orderId });
  }

  it('flag off: no festivals, no windows', async () => {
    await f.setFlag('festival_preorders', false);
    const buyer = await f.user();
    await f.http().get('/festivals?city=Trichy').set(f.auth(buyer.token)).expect(404);
  });

  it('only admins set up festivals, with a reason, audited', async () => {
    const support = await f.staff('support');
    await f
      .http()
      .post('/admin/festivals')
      .set(f.auth(support.token))
      .set(f.key())
      .send({})
      .expect(403);
    const fest = await festival();
    expect(
      await prisma.adminAuditLog.count({
        where: { action: 'festival.created', targetId: fest.id },
      }),
    ).toBe(1);
  });

  it('full payment at checkout; pickup only on the fulfilment day; order carries scheduledFor', async () => {
    const { w, m, fest } = await window(3, 10);
    const { buyer, bag, res } = await preorder(w.variantId, 2);
    // Every slot offered is on the fulfilment day.
    expect(bag.pickupSlots.length).toBeGreaterThan(0);
    expect(new Set(bag.pickupSlots.map((s: { start: string }) => istYmd(s.start)))).toEqual(
      new Set([day(10)]),
    );
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ totalPaise: 60_000, scheduledFor: day(10) });
    await pay(buyer, res.body.id, 60_000);
    await f.settle();
    const order = await prisma.order.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(order.status).toBe('placed');
    expect(order.totalPaise).toBe(60_000n);
    // The seller's payable was posted like any order.
    const kinds = (
      await prisma.ledgerTransaction.findMany({ where: { referenceId: order.id } })
    ).map((t) => t.kind);
    expect(kinds).toContain('seller_payable');

    // A pickup time on another day is refused.
    const other = await f.user();
    await f
      .http()
      .put(`/cart/items/${w.variantId}`)
      .set(f.auth(other.token))
      .send({ quantity: 1 })
      .expect(200);
    const wrong = await f
      .http()
      .post('/orders')
      .set(f.auth(other.token))
      .set(f.key())
      .send({
        fulfilmentMode: 'pickup',
        expectedTotalPaise: 30_000,
        // A real hour on another day, inside opening hours: refused for its day alone.
        pickupSlotStart: new Date(`${day(9)}T11:00:00+05:30`).toISOString(),
      })
      .expect(409);
    expect(wrong.body.error.code).toBe('pickup_slot_unavailable');

    // Pre-orders are pickup only, even from a shop that delivers.
    await prisma.sellerProfile.update({ where: { id: m.id }, data: { localDelivery: true } });
    const address = await f.http().post('/me/addresses').set(f.auth(other.token)).send({
      name: 'Test Buyer',
      phone: '+919876543210',
      line1: '12 Main Road',
      city: 'Trichy',
      state: 'Tamil Nadu',
      pincode: '620001',
    });
    const delivered = await f.http().post('/orders').set(f.auth(other.token)).set(f.key()).send({
      fulfilmentMode: 'local_delivery',
      expectedTotalPaise: 30_000,
      addressId: address.body.id,
    });
    expect(delivered.status).toBe(400);
    expect(delivered.body.error.code).toBe('fulfilment_not_offered');

    // The maker sees what was sold; metrics count it.
    const mine = await f.http().get('/seller/preorder-windows').set(f.auth(m.token)).expect(200);
    expect(mine.body[0]).toMatchObject({ sold: 2, slotsLeft: 1, slotCap: 3, status: 'open' });
    const metrics = await festivals.metrics();
    expect(metrics.festivals.find((x) => x.slug === fest.slug)).toMatchObject({
      windows: 1,
      preorders: 1,
      units: 2,
    });
  });

  it('the slot cap holds under a rush; an unpaid order that expires gives its places back', async () => {
    const { w } = await window(3);
    const buyers = [];
    for (let i = 0; i < 3; i++) {
      buyers.push(await f.user());
      await clearRateLimits(app);
    }
    const results = await Promise.all(buyers.map((b) => preorder(w.variantId, 2, b)));
    // Only one of three 2-unit pre-orders fits in 3 places.
    expect(results.filter((r) => r.res.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.res.status !== 201).every((r) => r.res.status === 409)).toBe(
      true,
    );
    const ok = results.find((r) => r.res.status === 201)!;
    // 1 left: a single fits, a second single doesn't.
    const one = await preorder(w.variantId, 1);
    expect(one.res.status).toBe(201);
    const none = await preorder(w.variantId, 1);
    // Sold out: the bag offers no pickup time, and checkout is refused.
    expect(none.bag.pickupSlots).toHaveLength(0);
    expect(none.res.status).not.toBe(201);
    // The unpaid 2-unit order expires: its places come back.
    await prisma.order.update({
      where: { id: ok.res.body.id },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    await prisma.inventoryReservation.updateMany({
      where: { orderId: ok.res.body.id },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    const again = await preorder(w.variantId, 2);
    expect(again.res.status).toBe(201);
  });

  it('a closed window takes no more pre-orders, even from a bag filled before', async () => {
    const { w, m } = await window(5);
    const buyer = await f.user();
    await f
      .http()
      .put(`/cart/items/${w.variantId}`)
      .set(f.auth(buyer.token))
      .send({ quantity: 1 })
      .expect(200);
    const bag = await f.http().get('/cart').set(f.auth(buyer.token)).expect(200);
    const slot = bag.body.pickupSlots[0].start as string;
    const closed = await f
      .http()
      .post(`/seller/preorder-windows/${w.windowId}/close`)
      .set(f.auth(m.token))
      .expect(200);
    expect(closed.body).toMatchObject({ status: 'closed', slotsLeft: 0 });
    const res = await f
      .http()
      .post('/orders')
      .set(f.auth(buyer.token))
      .set(f.key())
      .send({ fulfilmentMode: 'pickup', expectedTotalPaise: 30_000, pickupSlotStart: slot });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('cart_has_problems');
    const again = await f
      .http()
      .put(`/cart/items/${w.variantId}`)
      .set(f.auth(buyer.token))
      .send({ quantity: 1 });
    expect(again.status).toBe(404);
  });

  it('staff hold the listing: its pre-order leaves the festival page and cannot be bought', async () => {
    const { fest, p, w } = await window(3);
    const b = await f.user();
    const shown = async () =>
      (await f.http().get(`/festivals/${fest.slug}`).set(f.auth(b.token)).expect(200)).body
        .preorders.length as number;
    expect(await shown()).toBe(1);
    await f
      .http()
      .put(`/cart/items/${w.variantId}`)
      .set(f.auth(b.token))
      .send({ quantity: 1, replaceCart: true })
      .expect(200);
    const bag = await f.http().get('/cart').set(f.auth(b.token)).expect(200);
    await app.get(CatalogService).holdProduct(p.id);
    expect(await shown()).toBe(0);
    const res = await f.http().post('/orders').set(f.auth(b.token)).set(f.key()).send({
      fulfilmentMode: 'pickup',
      expectedTotalPaise: 30_000,
      pickupSlotStart: bag.body.pickupSlots[0].start,
    });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('cart_has_problems');
  });

  it('flag off: a pre-order in the bag can no longer be checked out', async () => {
    const { w } = await window(5);
    const buyer = await f.user();
    await f
      .http()
      .put(`/cart/items/${w.variantId}`)
      .set(f.auth(buyer.token))
      .send({ quantity: 1 })
      .expect(200);
    const bag = await f.http().get('/cart').set(f.auth(buyer.token)).expect(200);
    await f.setFlag('festival_preorders', false);
    const res = await f.http().post('/orders').set(f.auth(buyer.token)).set(f.key()).send({
      fulfilmentMode: 'pickup',
      expectedTotalPaise: 30_000,
      pickupSlotStart: bag.body.pickupSlots[0].start,
    });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('cart_has_problems');
  });

  it('a pre-order goes alone in the bag: not with ordinary items, nor another day', async () => {
    const { w, m } = await window(5);
    const ordinary = (await f.product(m, 10_000n)).variants[0]!.id;
    const put = (token: string, variantId: string, replaceCart = false) =>
      f
        .http()
        .put(`/cart/items/${variantId}`)
        .set(f.auth(token))
        .send({ quantity: 1, replaceCart });

    // Pre-order first, then an ordinary item.
    const a = await f.user();
    await put(a.token, w.variantId).expect(200);
    const mixed = await put(a.token, ordinary);
    expect(mixed.status).toBe(409);
    expect(mixed.body.error.code).toBe('cart_preorder_mixed');
    // Starting a new bag is allowed.
    await put(a.token, ordinary, true).expect(200);
    const bag = await f.http().get('/cart').set(f.auth(a.token)).expect(200);
    expect(bag.body.lines).toHaveLength(1);

    // Ordinary first, then a pre-order.
    const b = await f.user();
    await put(b.token, ordinary).expect(200);
    expect((await put(b.token, w.variantId)).body.error.code).toBe('cart_preorder_mixed');

    // Two windows from the same maker on different days.
    const fest2 = await festival(12);
    const p2 = await f.product(m, 20_000n);
    const mediaId = await readyPhoto(app, m.token);
    await f
      .http()
      .put(`/seller/products/${p2.id}/photos`)
      .set(f.auth(m.token))
      .send({ mediaIds: [mediaId] })
      .expect(200);
    const w2 = await f
      .http()
      .post('/seller/preorder-windows')
      .set(f.auth(m.token))
      .set(f.key())
      .send({
        campaignId: fest2.id,
        productId: p2.id,
        variantId: p2.variants[0]!.id,
        slotCap: 5,
        fulfilmentDate: day(12),
      })
      .expect(201);
    const c = await f.user();
    await put(c.token, w.variantId).expect(200);
    expect((await put(c.token, w2.body.variantId)).body.error.code).toBe('cart_preorder_mixed');
  });

  it('the maker rejects a paid pre-order: full refund, the place comes back', async () => {
    const { w, m } = await window(2);
    const { buyer, res } = await preorder(w.variantId, 2);
    await pay(buyer, res.body.id, 60_000);
    await f.makerAct(m, res.body.id, 'reject', { reason: 'out_of_stock' }).expect(200);
    await f.settle();
    const payment = await prisma.payment.findFirstOrThrow({ where: { orderId: res.body.id } });
    expect(razorpay.refunds.get(payment.providerPaymentId!)?.[0]).toMatchObject({
      amount: 60_000,
    });
    const v = await prisma.productVariant.findUniqueOrThrow({ where: { id: w.variantId } });
    expect(v.stock).toBe(2);
  });

  it('reminders 7 days and 1 day before, to buyer and maker; pre-order alert to savers', async () => {
    await f.setFlag('wishlist_alerts', true);
    const fest = await festival(7);
    const m = await f.shop();
    const p = await f.product(m, 30_000n);
    const mediaId = await readyPhoto(app, m.token);
    await f
      .http()
      .put(`/seller/products/${p.id}/photos`)
      .set(f.auth(m.token))
      .send({ mediaIds: [mediaId] })
      .expect(200);
    const saver = await f.user();
    await f
      .http()
      .post('/me/consents')
      .set(f.auth(saver.token))
      .send({
        decisions: [
          { purpose: 'terms', granted: true, version: LEGAL_VERSIONS.terms },
          { purpose: 'privacy', granted: true, version: LEGAL_VERSIONS.privacy },
          { purpose: 'marketing_push', granted: true, version: LEGAL_VERSIONS.privacy },
        ],
      })
      .expect(200);
    await f.http().put(`/me/saved-products/${p.id}`).set(f.auth(saver.token)).expect(204);
    const opened = await f
      .http()
      .post('/seller/preorder-windows')
      .set(f.auth(m.token))
      .set(f.key())
      .send({
        campaignId: fest.id,
        productId: p.id,
        variantId: p.variants[0]!.id,
        slotCap: 5,
        fulfilmentDate: day(7),
      })
      .expect(201);
    await f.settle();
    expect(
      await prisma.notification.count({
        where: { userId: saver.userId, template: 'wishlist_preorder_open' },
      }),
    ).toBe(1);

    const { buyer, res } = await preorder(opened.body.variantId, 1);
    await pay(buyer, res.body.id, 30_000);
    await festivals.reminders();
    await festivals.reminders(); // once per order and day
    const forBuyer = await prisma.notification.findMany({
      where: { userId: buyer.userId, template: 'preorder_reminder' },
    });
    expect(forBuyer).toHaveLength(1);
    expect(
      await prisma.notification.count({
        where: { userId: m.userId, template: 'preorder_reminder_for_seller' },
      }),
    ).toBe(1);
  });

  it('buyers see festivals in their city with open windows; past ones drop off', async () => {
    const { fest, w } = await window(4);
    const buyer = await f.user();
    const list = await f.http().get('/festivals?city=Trichy').set(f.auth(buyer.token)).expect(200);
    expect(list.body.find((x: { slug: string }) => x.slug === fest.slug)).toMatchObject({
      openWindows: 1,
    });
    const one = await f.http().get(`/festivals/${fest.slug}`).set(f.auth(buyer.token)).expect(200);
    expect(one.body.preorders[0]).toMatchObject({
      windowId: w.windowId,
      slotsLeft: 4,
      pricePaise: 30_000,
    });
    // The pre-order item itself is never listed in search or on shop pages.
    const item = await prisma.product.findFirstOrThrow({
      where: { variants: { some: { id: w.variantId } } },
    });
    expect(item.status).toBe('preorder');
    await f.http().get(`/products/${item.id}`).expect(404);
  });
});
