import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { clearRateLimits, createTestApp } from './support/app.js';
import { flows } from './support/flows.js';
import { readyPhoto, readyReelVideo } from './support/media.js';
import type { FakeRazorpay } from './support/razorpay.js';
import { registeredRoutes } from './support/routes.js';

/** Express 5 router: every registered "METHOD /path". */
/** What anyone may open without signing in. Everything else must answer 401. */
const PUBLIC = new Set([
  'GET /health',
  'GET /flags',
  // "There is a new version", also for people who are not signed in.
  'GET /app/latest',
  'GET /categories',
  'GET /products/:id',
  'GET /products/:id/reviews',
  'GET /shops/:handle',
  'GET /shops/:handle/products',
  'GET /shops/:handle/reviews',
  'GET /feed',
  'GET /home',
  'GET /search',
  'GET /search/popular',
  'GET /makers',
  'GET /fresh',
  'GET /festivals',
  'GET /festivals/:slug',
  'GET /reels/config',
  'GET /reels/feed',
  'GET /reels/:id',
  'GET /reels/find',
  'GET /reels/:id/comments',
  'GET /collections',
  'GET /collections/:id',
  // Views and taps count for signed-out visitors too (rate limited, one per device).
  'POST /reels/:id/view',
  'POST /reels/:id/product-tap',
  // Web pages behind shared links, legal pages and the files phones check for app links.
  'GET /p/:id',
  'GET /s/:handle',
  'GET /r/:id',
  'GET /together/:token',
  'GET /g/:token',
  'POST /g/:token',
  'GET /.well-known/apple-app-site-association',
  'GET /.well-known/assetlinks.json',
  'GET /legal/info',
  'GET /',
  'GET /support',
  'GET /site/:file',
  'GET /privacy',
  'GET /terms',
  'GET /account-deletion',
  'GET /grievance-officer',
  'GET /grievance-officer.html',
  // Signing in.
  'POST /auth/session',
  'POST /auth/refresh',
  'POST /auth/logout',
  'GET /auth/methods',
  'POST /auth/otp/start',
  'POST /auth/otp/verify',
  // Proven by a signature or a signed link, not by a session.
  'POST /webhooks/razorpay',
  'PUT /media/local/upload/:token',
  'GET /media/local/file/*path',
  'GET /media/local/private/:token',
]);

// Final feature audit (23 Dec 2026): every app route, not a sample. Staff routes have their own
// sweep (admin-routes.e2e-spec.ts).
describe('Access sweep: every app route (e2e)', () => {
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

  it('answers 401 without a session on everything that is not on the public list', async () => {
    const routes = registeredRoutes(app).filter(
      // Swagger is off in production (app.setup.ts); staff routes have their own sweep.
      (r) => !/^\/(admin|docs)/.test(r.split(' ')[1]!),
    );
    expect(routes.length).toBeGreaterThan(150);
    // A route removed from the server must leave the list too.
    expect([...PUBLIC].filter((r) => !routes.includes(r))).toEqual([]);

    const open: string[] = [];
    for (const route of routes.filter((r) => !PUBLIC.has(r))) {
      await clearRateLimits(app);
      const [method, path] = route.split(' ') as [string, string];
      const url = path.replace(/:[A-Za-z]+/g, () => randomUUID());
      const verb = method.toLowerCase() as 'get' | 'post' | 'put' | 'patch' | 'delete';
      const res = await f.http()[verb](url).set(f.key());
      if (res.status !== 401) open.push(`${route} -> ${res.status}`);
    }
    expect(open).toEqual([]);
  });

  it("a signed-in stranger with a shop of their own can't read or change anyone else's things", async () => {
    await f.setFlag('reel_review', false);
    for (const flag of [
      'custom_products',
      'custom_requests',
      'shop_chat',
      'reels',
      'reel_comments',
      'collections',
      'group_orders',
      'fresh_today',
    ] as const) {
      await f.setFlag(flag, true);
    }
    const done = await f.completedOrder();
    const { seller, buyer } = done;
    const stranger = await f.shop();
    const as = (u: { token: string }, method: string, url: string, body?: object) => {
      const verb = method.toLowerCase() as 'get' | 'post' | 'put' | 'patch' | 'delete';
      const req = f.http()[verb](url).set(f.auth(u.token)).set(f.key());
      return body ? req.send(body) : req;
    };
    const made = async (u: { token: string }, url: string, body: object) => {
      await clearRateLimits(app);
      const res = await as(u, 'POST', url, body);
      expect([200, 201], `${url}: ${JSON.stringify(res.body)}`).toContain(res.status);
      return res.body.id as string;
    };

    // One of everything, belonging to `buyer` and `seller`.
    const paid = await f.paidOrder(seller);
    const unpaid = await f.unpaidOrder(seller);
    const payment = await prisma.payment.findFirstOrThrow({ where: { orderId: paid.orderId } });
    const address = {
      name: 'Lakshmi',
      phone: '9876543210',
      line1: '4, East Street',
      city: 'Trichy',
      pincode: '620003',
    };
    const addressId = await made(buyer, '/me/addresses', address);
    const p = await f.product(seller);
    const variantId = p.variants[0]!.id;
    const customise = {
      enabled: true,
      description: 'Painted to order',
      options: [],
      text: { label: 'Name to paint', maxLength: 12, required: false, extraPaise: 0 },
      photo: 'optional',
      allowNote: true,
      feePaise: 3_000,
      minDays: 4,
      maxDays: 7,
      restrictions: null,
    };
    await as(seller, 'PUT', `/seller/products/${p.id}/customise`, customise).expect(200);
    const customId = await made(buyer, '/customisations', {
      productId: p.id,
      variantId,
      quantity: 1,
      choices: {},
      text: 'Meena',
      expectedTotalPaise: 48_000,
    });
    const chatId = await made(buyer, '/conversations', { shopHandle: seller.handle });
    await made(buyer, `/conversations/${chatId}/messages`, { body: 'Is this ready?' });
    const reviewId = await made(buyer, '/reviews', {
      orderItemId: done.orderItemId,
      rating: 4,
      body: 'Nice pot',
    });
    await made(buyer, `/orders/${done.orderId}/dispute`, {
      reason: 'damaged',
      description: 'The pot arrived cracked at the rim.',
    });
    const reelId = await made(seller, '/seller/reels', {
      videoId: await readyReelVideo(prisma, seller.userId),
      coverId: await readyPhoto(app, seller.token, 'reel_cover'),
      caption: 'Fresh pots',
      productIds: [p.id],
    });
    const commentId = await made(buyer, `/reels/${reelId}/comments`, { body: 'Lovely glaze' });
    const second = await f.product(seller);
    const marked = {
      titleEn: 'A shelf of pots',
      products: [
        { productId: p.id, x: 0.2, y: 0.4 },
        { productId: second.id, x: 0.7, y: 0.5 },
      ],
    };
    const collectionId = await made(seller, '/seller/collections', {
      ...marked,
      photoId: await readyPhoto(app, seller.token, 'collection_photo'),
    });
    const photoId = await readyPhoto(app, buyer.token, 'request_photo');
    const note = await prisma.notification.findFirstOrThrow({ where: { userId: buyer.userId } });

    const buyerOnly: [string, string, object?][] = [
      ['GET', `/orders/${paid.orderId}`],
      ['POST', `/orders/${paid.orderId}/cancel`, {}],
      ['POST', `/orders/${done.orderId}/reorder`, {}],
      ['POST', `/orders/${unpaid.orderId}/pay`],
      ['GET', `/orders/${unpaid.orderId}/payment`],
      ['GET', `/payments/${payment.id}`],
      ['GET', `/orders/${paid.orderId}/messages`],
      ['POST', `/orders/${paid.orderId}/messages`, { body: 'Hello' }],
      ['GET', `/orders/${done.orderId}/dispute`],
      ['POST', `/orders/${done.orderId}/dispute/withdraw`, {}],
      [
        'POST',
        `/orders/${paid.orderId}/dispute`,
        { reason: 'damaged', description: 'The pot arrived cracked at the rim.' },
      ],
      ['PATCH', `/me/addresses/${addressId}`, { ...address, line1: 'Changed by a stranger' }],
      ['DELETE', `/me/addresses/${addressId}`],
      ['GET', `/customisations/${customId}`],
      ['POST', `/customisations/${customId}/reply`, { body: 'Hello' }],
      ['POST', `/customisations/${customId}/cancel`, {}],
      ['POST', `/customisations/${customId}/accept`, { pricePaise: 48_000, days: 5 }],
      ['GET', `/conversations/${chatId}/messages`],
      ['POST', `/conversations/${chatId}/messages`, { body: 'Hello' }],
      ['POST', `/conversations/${chatId}/block`, {}],
      ['DELETE', `/reels/comments/${commentId}`],
      ['GET', `/media/${photoId}`],
      ['POST', `/media/${photoId}/complete`],
      ['POST', '/reviews', { orderItemId: done.orderItemId, rating: 1, body: 'Not mine' }],
    ];
    const sellerOnly: [string, string, object?][] = [
      ['GET', `/seller/orders/${paid.orderId}`],
      ['POST', `/seller/orders/${paid.orderId}/accept`, {}],
      ['POST', `/seller/orders/${paid.orderId}/reject`, { reason: 'other' }],
      ['POST', `/seller/orders/${paid.orderId}/cancel`, { reason: 'other' }],
      ['POST', `/seller/orders/${paid.orderId}/preparing`, {}],
      ['POST', `/seller/orders/${paid.orderId}/ready`, {}],
      ['POST', `/seller/orders/${paid.orderId}/complete`, { code: '123456' }],
      ['POST', `/orders/${done.orderId}/dispute/respond`, { response: 'It was packed well.' }],
      ['GET', `/seller/products/${p.id}`],
      ['PATCH', `/seller/products/${p.id}`, { title: 'Changed by a stranger' }],
      ['PUT', `/seller/products/${p.id}/customise`, customise],
      ['PUT', `/seller/products/${p.id}/photos`, { mediaIds: [] }],
      [
        'POST',
        `/seller/products/${p.id}/variants/${variantId}/stock`,
        { stock: 0, stockBefore: 5 },
      ],
      ['POST', `/seller/products/${p.id}/publish`, {}],
      ['POST', `/seller/products/${p.id}/pause`, {}],
      ['POST', `/seller/products/${p.id}/resume`, {}],
      ['POST', `/seller/products/${p.id}/archive`, {}],
      ['POST', `/seller/products/${p.id}/restore`, {}],
      ['GET', `/seller/customisations/${customId}`],
      ['POST', `/seller/customisations/${customId}/offer`, { pricePaise: 100, days: 5 }],
      ['POST', `/seller/customisations/${customId}/question`, { body: 'Which colour?' }],
      ['POST', `/seller/customisations/${customId}/decline`, { reason: 'too_busy' }],
      ['PATCH', `/sellers/${seller.id}`, { businessName: 'Changed by a stranger' }],
      ['POST', `/sellers/${seller.id}/submit`, {}],
      ['POST', `/sellers/${seller.id}/pause`, {}],
      ['POST', `/sellers/${seller.id}/resume`, {}],
      ['PATCH', `/seller/reels/${reelId}`, { caption: 'Changed by a stranger' }],
      ['DELETE', `/seller/reels/${reelId}`],
      ['PUT', `/seller/collections/${collectionId}`, { ...marked, titleEn: 'Changed' }],
      ['DELETE', `/seller/collections/${collectionId}`],
      ['POST', `/reviews/${reviewId}/reply`, { body: 'Thanks' }],
    ];

    const snapshot = async () =>
      JSON.stringify(
        [
          await prisma.order.findMany({
            where: { id: { in: [paid.orderId, unpaid.orderId, done.orderId] } },
            orderBy: { id: 'asc' },
          }),
          await prisma.payment.findUnique({ where: { id: payment.id } }),
          await prisma.address.findUnique({ where: { id: addressId } }),
          await prisma.product.findUnique({ where: { id: p.id }, include: { variants: true } }),
          await prisma.sellerProfile.findUnique({ where: { id: seller.id } }),
          await prisma.customisation.findUnique({ where: { id: customId } }),
          await prisma.shopMessage.count({ where: { conversationId: chatId } }),
          await prisma.reel.findUnique({ where: { id: reelId } }),
          await prisma.reelComment.findUnique({ where: { id: commentId } }),
          await prisma.collection.findUnique({
            where: { id: collectionId },
            include: { products: true },
          }),
          await prisma.review.findUnique({ where: { id: reviewId } }),
          await prisma.dispute.findFirst({ where: { orderId: done.orderId } }),
          await prisma.notification.findUnique({ where: { id: note.id } }),
        ],
        (_, v) => (typeof v === 'bigint' ? `${v}` : (v as unknown)),
      );

    // The ids are right: the owners can open them.
    for (const [m, url] of buyerOnly.filter(([m]) => m === 'GET')) {
      const owner = url.includes(paid.orderId)
        ? paid.buyer
        : url.includes(unpaid.orderId)
          ? unpaid.buyer
          : url.includes(payment.id)
            ? paid.buyer
            : buyer;
      expect((await as(owner, m, url)).status, `owner ${url}`).toBe(200);
    }
    for (const [m, url] of sellerOnly.filter(([m]) => m === 'GET')) {
      expect((await as(seller, m, url)).status, `owner ${url}`).toBe(200);
    }

    const before = await snapshot();
    const wrong: string[] = [];
    for (const [m, url, body] of [...buyerOnly, ...sellerOnly]) {
      await clearRateLimits(app);
      const res = await as(stranger, m, url, body);
      if (![403, 404].includes(res.status)) {
        wrong.push(`${m} ${url} -> ${res.status} ${JSON.stringify(res.body).slice(0, 160)}`);
      }
    }
    expect(wrong).toEqual([]);
    expect(await snapshot()).toBe(before);

    // Marking read answers 204 either way (it says nothing about whether the id exists), but only
    // ever touches your own.
    await as(stranger, 'POST', `/me/notifications/${note.id}/read`).expect(204);
    expect(await snapshot()).toBe(before);

    // Lists show only what is yours.
    const mine = async (url: string) => JSON.stringify((await as(stranger, 'GET', url)).body);
    for (const url of [
      '/orders',
      '/seller/orders',
      '/customisations',
      '/seller/customisations',
      '/conversations',
      '/seller/products',
      '/seller/reels',
      '/seller/collections',
      '/seller/disputes',
      '/me/addresses',
      '/me/notifications',
      '/me/reviews',
      '/me/export',
    ]) {
      const text = await mine(url);
      for (const id of [paid.orderId, done.orderId, customId, chatId, p.id, reelId, addressId]) {
        expect(text.includes(id), `${url} shows ${id}`).toBe(false);
      }
    }
  }, 60_000);

  it("the buyer can't use the maker's side of their own order, nor the maker the buyer's", async () => {
    const seller = await f.shop();
    const o = await f.paidOrder(seller);
    const makerSide = await f.makerAct(o.buyer, o.orderId, 'accept');
    expect([403, 404]).toContain(makerSide.status);
    for (const path of ['cancel', 'pay']) {
      const res = await f
        .http()
        .post(`/orders/${o.orderId}/${path}`)
        .set(f.auth(seller.token))
        .set(f.key())
        .send({});
      expect([403, 404], path).toContain(res.status);
    }
    // The pickup code is the buyer's proof: the maker must never be shown it.
    const seen = await f.http().get(`/seller/orders/${o.orderId}`).set(f.auth(seller.token));
    expect(seen.status).toBe(200);
    const code = (await f.http().get(`/orders/${o.orderId}`).set(f.auth(o.buyer.token))).body
      .pickupCode as string | null;
    expect(seen.body.pickupCode ?? null).toBeNull();
    if (code) expect(JSON.stringify(seen.body)).not.toContain(code);
  });
});
