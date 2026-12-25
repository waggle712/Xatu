import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { existsSync } from 'node:fs';
import { localPath } from '../src/modules/media/local-storage.js';
import sharp from 'sharp';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { clearRateLimits, createTestApp } from './support/app.js';
import { flows } from './support/flows.js';
import { readyPhoto, readyReelVideo } from './support/media.js';

// Shopping from reels: staff approval, comments, finding reels, photos with product dots, the
// wider filters, makers and popular searches.
describe('Reel shopping (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let f: ReturnType<typeof flows>;
  let categoryId: string;
  let area = 0;

  beforeAll(async () => {
    const made = await createTestApp();
    app = made.app;
    // As behind the load balancer, so each address in the popular-search test is a person.
    (app as NestExpressApplication).set('trust proxy', 1);
    prisma = app.get(PrismaService);
    const c = await prisma.category.upsert({
      where: { slug: 'terracotta' },
      update: {},
      create: { slug: 'terracotta', nameEn: 'Terracotta', nameTa: 'சுடுமண்' },
    });
    categoryId = c.id;
    f = flows(app, made.razorpay, categoryId);
    for (const k of ['reels', 'reel_comments', 'collections'] as const) await f.setFlag(k, true);
  });
  beforeEach(async () => {
    await clearRateLimits(app);
    await f.setFlag('reel_review', false);
  });
  afterAll(async () => {
    await prisma.featureFlag.deleteMany({
      where: { key: { in: ['reels', 'reel_comments', 'collections', 'reel_review'] } },
    });
    await app.close();
  });

  type Shop = Awaited<ReturnType<ReturnType<typeof flows>['shop']>>;

  /** A shop in an area of its own, so other tests' shops never show up near it. */
  async function shopAt() {
    const s = await f.shop();
    area += 1;
    const at = { lat: 20 + area, lng: 60 + area };
    await prisma.$executeRaw`UPDATE seller_profiles
      SET approx_location = ST_SetSRID(ST_MakePoint(${at.lng}, ${at.lat}), 4326)::geography
      WHERE id = ${s.id}::uuid`;
    return { ...s, at };
  }

  async function post(s: Shop, productIds: string[], caption = 'Fresh pots') {
    const res = await f
      .http()
      .post('/seller/reels')
      .set(f.auth(s.token))
      .set(f.key())
      .send({
        videoId: await readyReelVideo(prisma, s.userId),
        coverId: await readyPhoto(app, s.token, 'reel_cover'),
        caption,
        productIds,
      })
      .expect(201);
    return res.body as { id: string; status: string };
  }
  const moderate = (token: string, id: string, status: string) =>
    f
      .http()
      .post(`/admin/reels/${id}/moderation`)
      .set(f.auth(token))
      .set(f.key())
      .send({ status, reason: 'Checked by the test' });

  describe('staff approval', () => {
    it('a new reel waits for staff with its files private, then goes live and the maker is told', async () => {
      await f.setFlag('reel_review', true);
      const s = await f.shop();
      const p = await f.product(s);
      const made = await post(s, [p.id]);
      expect(made.status).toBe('in_review');

      // A sync that runs by mistake must not publish it.
      const row = await prisma.reel.findUniqueOrThrow({ where: { id: made.id } });
      await f.settle();
      expect(await prisma.reel.findUniqueOrThrow({ where: { id: made.id } })).toMatchObject({
        moderationStatus: 'pending',
        needsReview: true,
      });
      const video = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: row.videoMediaId } });
      expect(video.storageKey).toMatch(/^private\//);
      await f.http().get(`/reels/${made.id}`).expect(404);

      const ops = await f.staff('ops');
      const waiting = await f.http().get('/admin/reels?waiting=true').set(f.auth(ops.token));
      expect(waiting.body.items.map((r: { id: string }) => r.id)).toContain(made.id);
      const counts = await f.http().get('/admin/counts').set(f.auth(ops.token)).expect(200);
      expect(counts.body.reels.waiting).toBeGreaterThanOrEqual(1);

      await moderate(ops.token, made.id, 'live').expect(201);
      await f.settle();
      const seen = await f.http().get(`/reels/${made.id}`).expect(200);
      expect(seen.body.products.map((x: { id: string }) => x.id)).toEqual([p.id]);
      const after = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: row.videoMediaId } });
      expect(after.storageKey).toMatch(/^media\/reels\//);
      expect(existsSync(localPath(after.storageKey!))).toBe(true);
      expect(
        await prisma.notification.count({
          where: { userId: s.userId, template: 'reel_approved_for_seller' },
        }),
      ).toBe(1);
    });

    it('a reel staff turn down stays hidden, and the maker sees why', async () => {
      await f.setFlag('reel_review', true);
      const s = await f.shop();
      const made = await post(s, []);
      const ops = await f.staff('ops');
      await moderate(ops.token, made.id, 'held').expect(201);
      await f.settle();
      await f.http().get(`/reels/${made.id}`).expect(404);
      const mine = await f.http().get('/seller/reels').set(f.auth(s.token)).expect(200);
      expect(mine.body.items[0]).toMatchObject({
        status: 'held',
        heldReason: 'Checked by the test',
      });
    });

    it('with the switch off a reel is live as soon as it is posted', async () => {
      const s = await f.shop();
      expect((await post(s, [])).status).toBe('live');
    });
  });

  describe('comments', () => {
    const comment = (token: string, reelId: string, body: string) =>
      f.http().post(`/reels/${reelId}/comments`).set(f.auth(token)).set(f.key()).send({ body });

    it('people read, write and delete them; contact details are masked and names are short', async () => {
      const s = await f.shop();
      const reel = await post(s, []);
      const buyer = await f.user();
      await prisma.user.update({ where: { id: buyer.userId }, data: { name: 'Lakshmi Raman' } });
      await f
        .http()
        .post(`/reels/${reel.id}/comments`)
        .set(f.key())
        .send({ body: 'Hi' })
        .expect(401);
      await comment(buyer.token, reel.id, '   ').expect(400);
      const c = await comment(buyer.token, reel.id, 'Call me on 98765 43210').expect(201);
      expect(c.body.author).toBe('Lakshmi');
      expect(c.body.body).not.toContain('98765');
      const reply = await comment(s.token, reel.id, 'Ready on Friday').expect(201);
      expect(reply.body).toMatchObject({ byMaker: true, mine: true });

      const list = await f.http().get(`/reels/${reel.id}/comments`).expect(200);
      expect(list.body.total).toBe(2);
      expect(list.body.items.map((x: { id: string }) => x.id)).toEqual([reply.body.id, c.body.id]);
      expect(JSON.stringify(list.body)).not.toContain(buyer.userId);
      expect(list.body.items[1]).toMatchObject({ mine: false, canDelete: false });

      const other = await f.user();
      await f.http().delete(`/reels/comments/${c.body.id}`).set(f.auth(other.token)).expect(404);
      // The maker may take down a comment under their own reel.
      await f.http().delete(`/reels/comments/${c.body.id}`).set(f.auth(s.token)).expect(204);
      await f.http().delete(`/reels/comments/${c.body.id}`).set(f.auth(buyer.token)).expect(404);
      expect((await f.http().get(`/reels/${reel.id}`)).body.comments).toBe(1);
      expect((await prisma.reelComment.findUniqueOrThrow({ where: { id: c.body.id } })).body).toBe(
        '',
      );
    });

    it('three reports hide one, staff can show it again, and the count follows', async () => {
      const s = await f.shop();
      const reel = await post(s, []);
      const writer = await f.user();
      const c = await comment(writer.token, reel.id, 'Something rude').expect(201);
      const report = (token: string) =>
        f
          .http()
          .post('/reports')
          .set(f.auth(token))
          .send({ target: { type: 'reel_comment', id: c.body.id }, reason: 'offensive' });
      await report(writer.token).expect(400);
      for (let i = 0; i < 3; i++) await report((await f.user()).token).expect(201);
      const list = async () => (await f.http().get(`/reels/${reel.id}/comments`)).body;
      expect(await list()).toMatchObject({ total: 0, items: [] });

      const ops = await f.staff('ops');
      const queue = await f.http().get('/admin/reports').set(f.auth(ops.token)).expect(200);
      const row = queue.body.items.find((r: { targetId: string }) => r.targetId === c.body.id);
      expect(row.target).toMatchObject({ title: 'Something rude', reelId: reel.id });
      const seen = await f
        .http()
        .get(`/admin/reels/${reel.id}/comments`)
        .set(f.auth(ops.token))
        .expect(200);
      expect(seen.body.items[0]).toMatchObject({ status: 'held', openReports: 3 });

      const decide = (status: string) =>
        f
          .http()
          .post(`/admin/reel-comments/${c.body.id}/moderation`)
          .set(f.auth(ops.token))
          .set(f.key())
          .send({ status, reason: 'Looked at it twice' });
      await decide('live').expect(201);
      expect(await list()).toMatchObject({ total: 1 });
      // Showing it twice must not count it twice.
      await decide('live').expect(201);
      expect((await list()).total).toBe(1);
      await decide('held').expect(201);
      expect((await list()).total).toBe(0);
      const support = await f.staff('support');
      await f
        .http()
        .post(`/admin/reel-comments/${c.body.id}/moderation`)
        .set(f.auth(support.token))
        .set(f.key())
        .send({ status: 'live', reason: 'Not allowed' })
        .expect(403);
    });

    it('are off when their flag is off, but people can still delete their own', async () => {
      const s = await f.shop();
      const reel = await post(s, []);
      const buyer = await f.user();
      const c = await comment(buyer.token, reel.id, 'Nice').expect(201);
      await f.setFlag('reel_comments', false);
      await f.http().get(`/reels/${reel.id}/comments`).expect(404);
      await comment(buyer.token, reel.id, 'Again').expect(404);
      await f.http().delete(`/reels/comments/${c.body.id}`).set(f.auth(buyer.token)).expect(204);
      await f.setFlag('reel_comments', true);
    });
  });

  it('finds reels by words, by product and by shop, and only ones buyers can see', async () => {
    const s = await f.shop();
    const p = await f.product(s);
    await prisma.product.update({ where: { id: p.id }, data: { title: 'Peacock planter' } });
    const a = await post(s, [p.id], 'Painting day');
    const b = await post(s, [], 'Kiln opening');
    await prisma.reel.update({ where: { id: b.id }, data: { moderationStatus: 'held' } });
    const ids = async (q: string) =>
      (await f.http().get(`/reels/find?${q}`).expect(200)).body.items.map(
        (r: { id: string }) => r.id,
      );
    expect(await ids('q=peacock')).toEqual([a.id]);
    expect(await ids('q=painting')).toContain(a.id);
    expect(await ids(`productId=${p.id}`)).toEqual([a.id]);
    expect(await ids(`shop=${s.handle}`)).toEqual([a.id]);
    await f.http().get('/reels/find').expect(400);
    await f.http().get(`/reels/find?q=pot&shop=${s.handle}`).expect(400);
  });

  describe('photos with product dots', () => {
    const body = (photoId: string, ids: string[]) => ({
      photoId,
      titleEn: 'A quiet kitchen shelf',
      products: ids.map((productId, i) => ({ productId, x: 0.1 + i * 0.2, y: 0.5 })),
    });
    const send = (s: Shop, b: object) =>
      f.http().post('/seller/collections').set(f.auth(s.token)).set(f.key()).send(b);

    it('a maker marks only their own products, and buyers see it once staff approve it', async () => {
      const s = await f.shop();
      const other = await f.shop();
      const [a, b, theirs] = [await f.product(s), await f.product(s), await f.product(other)];
      const photoId = await readyPhoto(app, s.token, 'collection_photo');
      const refused = await send(s, body(photoId, [a.id, theirs.id])).expect(400);
      expect(refused.body.code ?? refused.body.error?.code).toBe('invalid_products');
      await send(s, body(photoId, [a.id])).expect(400);
      await send(s, {
        ...body(photoId, [a.id, b.id]),
        products: [
          { productId: a.id, x: 1.2, y: 0.5 },
          { productId: b.id, x: null, y: null },
        ],
      }).expect(400);
      const made = await send(s, body(photoId, [a.id, b.id])).expect(201);
      const id = made.body.id as string;
      expect(made.body.status).toBe('pending');
      await f.http().get(`/collections/${id}`).expect(404);

      // One photo, one post: taking the post down then always takes the photo down too.
      const again = await send(s, body(photoId, [a.id, b.id])).expect(409);
      expect(again.body.code ?? again.body.error?.code).toBe('photo_in_use');

      const ops = await f.staff('ops');
      const open = async () =>
        (await f.http().get(`/admin/collections/${id}`).set(f.auth(ops.token)).expect(200)).body
          .updatedAt as string;
      const decide = async (status: string, seen?: string) =>
        f
          .http()
          .post(`/admin/collections/${id}/moderation`)
          .set(f.auth(ops.token))
          .set(f.key())
          .send({ status, reason: 'Looked at the photo', seen: seen ?? (await open()) });
      const first = await open();
      expect((await decide('live', first)).status).toBe(201);
      const seen = await f.http().get(`/collections/${id}`).expect(200);
      expect(seen.body).toMatchObject({
        titleEn: 'A quiet kitchen shelf',
        shop: { handle: s.handle },
      });
      expect(seen.body.products).toEqual([
        expect.objectContaining({ id: a.id, x: 0.1, y: 0.5 }),
        expect.objectContaining({ id: b.id, x: expect.closeTo(0.3, 5) }),
      ]);
      const listed = await f.http().get(`/collections?shop=${s.handle}`).expect(200);
      expect(listed.body.items).toHaveLength(1);

      // A change goes back to staff first.
      await f
        .http()
        .put(`/seller/collections/${id}`)
        .set(f.auth(s.token))
        .send({ titleEn: 'New words', products: body(photoId, [b.id, a.id]).products })
        .expect(200);
      await f.http().get(`/collections/${id}`).expect(404);
      // Staff who still have the old version open can't approve the new one by accident.
      expect((await decide('live', first)).status).toBe(409);
      expect((await decide('live')).status).toBe(201);

      // With only one product left to buy it is no longer a collection.
      await prisma.product.update({ where: { id: a.id }, data: { status: 'paused' } });
      await f.http().get(`/collections/${id}`).expect(404);
      await prisma.product.update({ where: { id: a.id }, data: { status: 'active' } });
      await f.http().delete(`/seller/collections/${id}`).set(f.auth(s.token)).expect(204);
      await f.http().get(`/collections/${id}`).expect(404);
      // Its photo's files are deleted with it.
      await f.settle();
      const asset = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: photoId } });
      expect(existsSync(localPath(asset.storageKey!))).toBe(false);
    });

    it('staff send a photo through the console and mark any live products', async () => {
      const [s1, s2] = [await f.shop(), await f.shop()];
      const [a, b] = [await f.product(s1), await f.product(s2)];
      const ops = await f.staff('ops');
      const call = (path: string, b2: object, token = ops.token) =>
        f.http().post(`/admin/collections${path}`).set(f.auth(token)).set(f.key()).send(b2);
      const data = await sharp({
        create: { width: 1200, height: 900, channels: 3, background: '#839958' },
      })
        .jpeg()
        .toBuffer();
      const photo = await call('/photo', {
        contentType: 'image/jpeg',
        data: data.toString('base64'),
      }).expect(201);
      let status = photo.body.status as string;
      for (let i = 0; i < 100 && status !== 'ready'; i++) {
        await new Promise((r) => setTimeout(r, 100));
        const res = await f
          .http()
          .get(`/admin/collections/photo/${photo.body.id}`)
          .set(f.auth(ops.token));
        status = res.body.status;
      }
      expect(status).toBe('ready');
      const made = await call('', { ...body(photo.body.id, [a.id, b.id]), categoryId }).expect(201);
      expect(made.body).toMatchObject({ status: 'pending', shop: null, position: 100 });
      await call(`/${made.body.id}/moderation`, {
        status: 'live',
        reason: 'Ready to show',
        seen: made.body.updatedAt,
      }).expect(201);
      const listed = await f.http().get('/collections?category=terracotta').expect(200);
      expect(listed.body.items.map((c: { id: string }) => c.id)).toContain(made.body.id);
      const support = await f.staff('support');
      await call('', body(photo.body.id, [a.id, b.id]), support.token).expect(403);
      expect(
        await prisma.adminAuditLog.count({
          where: { targetType: 'collection', targetId: made.body.id },
        }),
      ).toBe(2);
    });
  });

  describe('filters, makers and popular searches', () => {
    it('filters by making time, personalising, delivery and stars, and sorts by popular', async () => {
      const s = await shopAt();
      const [plain, toOrder, personal] = [
        await f.product(s),
        await f.product(s),
        await f.product(s),
      ];
      await prisma.sellerProfile.update({ where: { id: s.id }, data: { localDelivery: true } });
      await prisma.product.update({
        where: { id: toOrder.id },
        data: { madeToOrder: true, fulfilmentModes: ['pickup', 'local_delivery'] },
      });
      await prisma.productCustomise.create({
        data: { productId: personal.id, enabled: true, minDays: 1, maxDays: 2 },
      });
      const buyer = await f.user();
      await prisma.savedProduct.create({ data: { userId: buyer.userId, productId: toOrder.id } });
      const feed = async (q: string) =>
        (
          await f.http().get(`/feed?lat=${s.at.lat}&lng=${s.at.lng}&radiusKm=5&${q}`).expect(200)
        ).body.items.map((i: { id: string }) => i.id) as string[];
      expect((await feed('')).sort()).toEqual([plain.id, toOrder.id, personal.id].sort());
      expect(await feed('making=to_order')).toEqual([toOrder.id]);
      expect(await feed('making=ready')).not.toContain(toOrder.id);
      expect(await feed('personalised=yes')).toEqual([personal.id]);
      expect(await feed('personalised=no')).not.toContain(personal.id);
      expect(await feed('delivery=local_delivery')).toEqual([toOrder.id]);
      expect(await feed('delivery=pickup')).toHaveLength(3);
      expect(await feed('minRating=4')).toEqual([]);
      expect((await feed('sort=popular'))[0]).toBe(toOrder.id);
      await prisma.sellerProfile.update({ where: { id: s.id }, data: { localDelivery: false } });
      expect(await feed('delivery=local_delivery')).toEqual([]);
    });

    it('finds makers by name and by category', async () => {
      const s = await shopAt();
      await f.product(s);
      await prisma.sellerProfile.update({
        where: { id: s.id },
        data: { businessName: 'Kaveri Clay House' },
      });
      const near = `lat=${s.at.lat}&lng=${s.at.lng}`;
      const get = async (q: string) =>
        (await f.http().get(`/makers?${near}&${q}`).expect(200)).body.items as {
          handle: string;
          rating?: unknown;
        }[];
      expect((await get('q=kaveri')).map((m) => m.handle)).toEqual([s.handle]);
      expect(await get('q=nobody')).toEqual([]);
      expect((await get('category=terracotta&sort=featured')).map((m) => m.handle)).toEqual([
        s.handle,
      ]);
      expect((await get('category=terracotta'))[0]).not.toHaveProperty('rating');
      expect(await get('verified=true')).toEqual([]);
    });

    it('suggests a search only after three people made it, never one with a number', async () => {
      const s = await shopAt();
      const p = await f.product(s);
      await prisma.product.update({
        where: { id: p.id },
        data: { title: 'Zebra lamp 9876543210' },
      });
      const search = (q: string, ip: string, extra = '&submitted=true') =>
        f
          .http()
          .get(`/search?q=${encodeURIComponent(q)}&lat=${s.at.lat}&lng=${s.at.lng}${extra}`)
          .set('X-Forwarded-For', ip)
          .expect(200);
      const top = async () => (await f.http().get('/search/popular').expect(200)).body.terms;
      const from = (n: number) => `10.9.8.${n}`;
      await search('zebra lamp', from(1));
      await search('zebra lamp', from(1));
      await search('zebra lamp', from(2));
      expect(await top()).not.toContain('zebra lamp');
      await search('zebra', from(3), '');
      await search('zebra lamp', from(3));
      for (const i of [1, 2, 3]) await search('zebra lamp 9876543210', from(i));
      const terms = await top();
      expect(terms).toContain('zebra lamp');
      expect(terms).not.toContain('zebra');
      expect(terms.some((t: string) => /\d{4}/.test(t))).toBe(false);
    });
  });
});
