import type { INestApplication } from '@nestjs/common';
import { CUSTOM_MAX_QUOTES } from '@xatu/shared';
import { CustomsService } from '../src/modules/customs/customs.service.js';
import { slotsFor } from '../src/modules/orders/pickup.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { clearRateLimits, createTestApp } from './support/app.js';
import { flows } from './support/flows.js';
import { readyPhoto, voiceNote } from './support/media.js';
import type { FakeRazorpay } from './support/razorpay.js';

// Prompt 26: Request a Custom.
describe('Request a Custom (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let razorpay: FakeRazorpay;
  let customs: CustomsService;
  let f: ReturnType<typeof flows>;
  let categoryId: string;
  // A spot in Trichy; each test moves a little so earlier tests' makers stay out of range.
  let spot = 0;
  const TRICHY = { lat: 10.8, lng: 78.69 };

  beforeAll(async () => {
    ({ app, razorpay } = await createTestApp());
    prisma = app.get(PrismaService);
    customs = app.get(CustomsService);
    const c = await prisma.category.upsert({
      where: { slug: 'terracotta' },
      update: {},
      create: { slug: 'terracotta', nameEn: 'Terracotta', nameTa: 'சுடுமண்' },
    });
    categoryId = c.id;
    f = flows(app, razorpay, c.id);
  });
  beforeEach(async () => {
    await clearRateLimits(app);
    await prisma.featureFlag.deleteMany();
    await f.setFlag('custom_requests', true);
    spot += 1;
  });
  afterAll(async () => {
    await prisma.featureFlag.deleteMany();
    await app.close();
  });

  /** A point for this test, ~1 degree apart from other tests' (far beyond 10 km). */
  const here = () => ({ lat: TRICHY.lat - spot * 0.5, lng: TRICHY.lng });
  const maker = async (at = here()) => {
    await clearRateLimits(app); // many sign-ups in one test
    const m = await f.shop();
    await prisma.$executeRaw`UPDATE seller_profiles SET approx_location = ST_SetSRID(ST_MakePoint(${at.lng}, ${at.lat}), 4326)::geography WHERE id = ${m.id}::uuid`;
    return m;
  };
  const dayFromNow = (n: number) =>
    new Date(Date.now() + 5.5 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
  const ask = (token: string, extra: Record<string, unknown> = {}) =>
    f
      .http()
      .post('/custom-requests')
      .set(f.auth(token))
      .set(f.key())
      .send({
        categoryId,
        text: 'A Pongal pot painted with our family name',
        budgetMinPaise: 50_000,
        budgetMaxPaise: 1_20_000,
        neededBy: dayFromNow(10),
        ...here(),
        ...extra,
      });
  const quote = (token: string, id: string, pricePaise = 90_000, readyBy = dayFromNow(3)) =>
    f
      .http()
      .post(`/seller/custom-requests/${id}/quotes`)
      .set(f.auth(token))
      .set(f.key())
      .send({ pricePaise, readyBy, note: 'Hand painted, two coats' });

  it('flag off: 404', async () => {
    await f.setFlag('custom_requests', false);
    const buyer = await f.user();
    await ask(buyer.token).expect(404);
  });

  it('nearby makers get it (not far ones); quotes up to 5; buyer accepts one and checks out', async () => {
    const buyer = await f.user();
    const near = [];
    for (let i = 0; i <= CUSTOM_MAX_QUOTES; i++) near.push(await maker());
    const far = await maker({ lat: here().lat + 0.3, lng: here().lng }); // ~33 km away
    const photoId = await readyPhoto(app, buyer.token, 'request_photo');
    const created = await ask(buyer.token, { photoId }).expect(201);
    const id = created.body.id as string;
    expect(created.body).toMatchObject({ status: 'open', quotes: [], hasVoiceNote: false });
    expect(created.body.photo.url).toBeTruthy();
    await f.settle();

    // Told: the near makers, never the far one.
    const told = await prisma.notification.findMany({
      where: { template: 'custom_request_for_seller', data: { path: ['requestId'], equals: id } },
    });
    expect(new Set(told.map((n) => n.userId))).toEqual(new Set(near.map((m) => m.userId)));

    // The far maker can't see or quote it; a near one sees no buyer details.
    expect((await f.http().get('/seller/custom-requests').set(f.auth(far.token))).body).toEqual([]);
    await quote(far.token, id).expect(404);
    const seen = await f
      .http()
      .get('/seller/custom-requests')
      .set(f.auth(near[0]!.token))
      .expect(200);
    expect(seen.body[0]).toMatchObject({ id, quoteCount: 0, myQuote: null });
    expect(seen.body[0]).not.toHaveProperty('buyerId');
    expect(seen.body[0].photoUrl).toBeTruthy();

    // Five quotes, then full; one quote per maker.
    for (const [i, m] of near.slice(0, CUSTOM_MAX_QUOTES).entries()) {
      await quote(m.token, id, 80_000 + i * 5_000).expect(201);
    }
    await quote(near[0]!.token, id).expect(409);
    const sixth = await quote(near[CUSTOM_MAX_QUOTES]!.token, id).expect(409);
    expect(sixth.body.error.code).toBe('quotes_full');
    // The sixth maker no longer sees it.
    expect(
      (await f.http().get('/seller/custom-requests').set(f.auth(near[CUSTOM_MAX_QUOTES]!.token)))
        .body,
    ).toEqual([]);
    await f.settle();

    const mine = await f.http().get(`/custom-requests/${id}`).set(f.auth(buyer.token)).expect(200);
    expect(mine.body.quotes).toHaveLength(CUSTOM_MAX_QUOTES);
    expect(mine.body.quotes[0].pricePaise).toBe(80_000); // cheapest first
    // Someone else can't see it.
    const other = await f.user();
    await f.http().get(`/custom-requests/${id}`).set(f.auth(other.token)).expect(404);

    // Accept the second-cheapest: a one-off item at that price goes in the bag.
    const chosen = mine.body.quotes[1];
    const acc = await f
      .http()
      .post(`/custom-requests/${id}/quotes/${chosen.id}/accept`)
      .set(f.auth(buyer.token))
      .set(f.key())
      .expect(200);
    const bag = await f.http().get('/cart').set(f.auth(buyer.token)).expect(200);
    expect(bag.body.lines).toEqual([
      expect.objectContaining({
        variantId: acc.body.variantId,
        unitPricePaise: 85_000,
        quantity: 1,
      }),
    ]);
    const after = await f.http().get(`/custom-requests/${id}`).set(f.auth(buyer.token));
    expect(after.body.status).toBe('accepted');
    expect(after.body.quotes.map((q: { status: string }) => q.status).sort()).toEqual(
      ['accepted', 'declined', 'declined', 'declined', 'declined'].sort(),
    );

    // Nobody else can buy it, and it's not listed anywhere.
    const product = await prisma.product.findFirstOrThrow({
      where: { variants: { some: { id: acc.body.variantId } } },
    });
    expect(product).toMatchObject({ status: 'custom', customForId: buyer.userId });
    await f
      .http()
      .put(`/cart/items/${acc.body.variantId}`)
      .set(f.auth(other.token))
      .send({ quantity: 1 })
      .expect(404);
    await f.http().get(`/products/${product.id}`).expect(404);
    // The maker can't edit its price in the catalog.
    const winner = near.find((m) => m.id === product.sellerId)!;
    await f
      .http()
      .patch(`/seller/products/${product.id}`)
      .set(f.auth(winner.token))
      .send({ title: 'Cheaper now' })
      .expect(404);

    // Checkout: a normal order at the quoted price, linked back to the request.
    const slot = slotsFor({}, [{ leadTimeDays: product.leadTimeDays ?? 1 }], new Date())[1]!;
    const order = await f
      .http()
      .post('/orders')
      .set(f.auth(buyer.token))
      .set(f.key())
      .send({
        fulfilmentMode: 'pickup',
        expectedTotalPaise: 85_000,
        pickupSlotStart: slot.start.toISOString(),
      })
      .expect(201);
    const start = await f
      .http()
      .post(`/orders/${order.body.id}/pay`)
      .set(f.auth(buyer.token))
      .set(f.key())
      .expect(201);
    await f.pay({
      providerOrderId: start.body.providerOrderId,
      total: 85_000,
      orderId: order.body.id,
    });
    const linked = await f.http().get(`/custom-requests/${id}`).set(f.auth(buyer.token));
    expect(linked.body.orderId).toBe(order.body.id);

    const m = await customs.metrics(1);
    expect(m.withTwoPlusQuotes).toBeGreaterThanOrEqual(1);
    expect(m.ordered).toBeGreaterThanOrEqual(1);
    expect(m.quoteToOrderRate).toBeGreaterThan(0);
  });

  it('3 open requests at most; cancel frees a place', async () => {
    const buyer = await f.user();
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) ids.push((await ask(buyer.token).expect(201)).body.id);
    const fourth = await ask(buyer.token);
    expect([fourth.status, fourth.body.error?.code]).toEqual([409, 'too_many_requests_open']);
    await f.http().post(`/custom-requests/${ids[0]}/cancel`).set(f.auth(buyer.token)).expect(200);
    await ask(buyer.token).expect(201);
  });

  it('a Tamil voice note up to 60 s; longer is rejected by the server', async () => {
    const buyer = await f.user();
    const ok = await voiceNote(app, buyer.token, 58_000);
    expect(ok.status).toBe('ready');
    const long = await voiceNote(app, buyer.token, 75_000);
    expect(long).toMatchObject({ status: 'rejected', rejectReason: 'too_long' });
    // A voice note alone is enough.
    const r = await ask(buyer.token, { text: undefined, voiceNoteId: ok.mediaId }).expect(201);
    expect(r.body.hasVoiceNote).toBe(true);
    await ask(buyer.token, { text: undefined, voiceNoteId: long.mediaId }).expect(409);
    const m = await maker();
    const seen = await f.http().get(`/seller/custom-requests/${r.body.id}`).set(f.auth(m.token));
    expect(seen.body.voiceNoteUrl).toBeTruthy();
  });

  it('expires after 48 hours with its quotes', async () => {
    const buyer = await f.user();
    const m = await maker();
    const id = (await ask(buyer.token).expect(201)).body.id as string;
    await quote(m.token, id).expect(201);
    await customs.expire(new Date(Date.now() + 49 * 3_600_000));
    const r = await f.http().get(`/custom-requests/${id}`).set(f.auth(buyer.token));
    expect(r.body.status).toBe('expired');
    expect(r.body.quotes[0].status).toBe('expired');
    // Closed to new quotes too.
    const late = await quote((await maker()).token, id).expect(409);
    expect(late.body.error.code).toBe('request_closed');
  });

  it('makers report abuse: it leaves their list; three reports take it down', async () => {
    const buyer = await f.user();
    const makers = [await maker(), await maker(), await maker(), await maker()];
    const id = (await ask(buyer.token).expect(201)).body.id as string;
    await f
      .http()
      .post(`/seller/custom-requests/${id}/report`)
      .set(f.auth(makers[0]!.token))
      .send({ reason: 'abusive' })
      .expect(204);
    expect(
      (await f.http().get('/seller/custom-requests').set(f.auth(makers[0]!.token))).body,
    ).toEqual([]);
    expect(
      (await f.http().get('/seller/custom-requests').set(f.auth(makers[3]!.token))).body,
    ).toHaveLength(1);
    for (const m of makers.slice(1, 3)) {
      await f
        .http()
        .post(`/seller/custom-requests/${id}/report`)
        .set(f.auth(m.token))
        .send({ reason: 'spam' })
        .expect(204);
    }
    const r = await f.http().get(`/custom-requests/${id}`).set(f.auth(buyer.token));
    expect(r.body.status).toBe('removed');
    expect(
      (await f.http().get('/seller/custom-requests').set(f.auth(makers[3]!.token))).body,
    ).toEqual([]);
  });
});
