import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { FlagsService } from '../src/modules/flags/flags.service.js';
import { MediaService } from '../src/modules/media/media.service.js';
import { OutboxRelay } from '../src/outbox/outbox.relay.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { clearRateLimits, createTestApp, signInNewUser } from './support/app.js';
import { readyPhoto, readyReelVideo } from './support/media.js';

// Seller reels: posting, editing, deleting and the seller's own list (reels flag).
describe('Seller reels (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let categoryId: string;
  const http = () => request(app.getHttpServer());
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  let n = 0;

  async function setFlag(enabled: boolean) {
    await prisma.featureFlag.upsert({
      where: { key: 'reels' },
      create: {
        key: 'reels',
        enabled,
        rolloutPercent: 100,
        reason: 'e2e test',
        updatedById: randomUUID(),
      },
      update: { enabled, rolloutPercent: 100 },
    });
    app.get(FlagsService).invalidate();
  }

  beforeAll(async () => {
    ({ app } = await createTestApp());
    prisma = app.get(PrismaService);
    const c = await prisma.category.upsert({
      where: { slug: 'terracotta' },
      update: {},
      create: { slug: 'terracotta', nameEn: 'Terracotta', nameTa: 'சுடுமண்' },
    });
    categoryId = c.id;
    await setFlag(true);
  });
  beforeEach(async () => clearRateLimits(app));
  afterAll(async () => {
    await prisma.featureFlag.deleteMany({ where: { key: 'reels' } });
    await app.close();
  });

  async function shop(status: 'draft' | 'kyc_pending' | 'active' = 'active') {
    const owner = await signInNewUser(app);
    n += 1;
    const created = await http()
      .post('/sellers')
      .set(auth(owner.token))
      .send({
        businessName: `Reel Maker ${n}`,
        handle: `reel_${Date.now().toString(36)}${n}`,
        categoryId,
      })
      .expect(201);
    await prisma.sellerProfile.update({
      where: { id: created.body.id },
      data: { status, areaName: 'Woraiyur', city: 'Trichy' },
    });
    return { ...owner, id: created.body.id as string, handle: created.body.handle as string };
  }

  async function product(sellerId: string, moderationStatus: 'live' | 'held' = 'live') {
    n += 1;
    return prisma.product.create({
      data: {
        sellerId,
        categoryId,
        title: `Reel pot ${n}`,
        status: 'active',
        moderationStatus,
        publishedAt: new Date(),
        fulfilmentModes: ['pickup'],
        variants: { create: { pricePaise: 45_000n, stock: 5 } },
      },
    });
  }

  async function media(token: string, userId: string) {
    return {
      videoId: await readyReelVideo(prisma, userId),
      coverId: await readyPhoto(app, token, 'reel_cover'),
    };
  }

  const post = (token: string, body: object, key: string = randomUUID()) =>
    http().post('/seller/reels').set(auth(token)).set('Idempotency-Key', key).send(body);

  async function body(s: { token: string; userId: string; id: string }, extra: object = {}) {
    const p = await product(s.id);
    return {
      ...(await media(s.token, s.userId)),
      caption: 'Fresh pots',
      productIds: [p.id],
      ...extra,
    };
  }

  it('serves the config publicly, and 404s when the flag is off', async () => {
    const res = await http().get('/reels/config').expect(200);
    expect(res.body).toMatchObject({ maxProducts: 5, captionMax: 300, perDay: 10 });
    await setFlag(false);
    const off = await http().get('/reels/config').expect(404);
    expect(off.body.code ?? off.body.error?.code).toBe('feature_off');
    const s = await shop();
    await post(s.token, await body(s)).expect(404);
    await setFlag(true);
  });

  it('active shop posts a reel with 2 own products -> 201, status live', async () => {
    const s = await shop();
    const a = await product(s.id);
    const b = await product(s.id);
    const res = await post(s.token, {
      ...(await media(s.token, s.userId)),
      caption: 'Diwali diyas',
      productIds: [a.id, b.id],
    }).expect(201);
    expect(res.body).toMatchObject({
      status: 'live',
      caption: 'Diwali diyas',
      durationMs: 20_000,
      stats: { views: 0, likes: 0, productTaps: 0, follows: 0, chats: 0 },
    });
    expect(res.body.products.map((p: { id: string }) => p.id)).toEqual([a.id, b.id]);
    expect(res.body.products[0].priceFromPaise).toBe('45000');
    expect(res.body.shop.handle).toBe(s.handle);
    expect(res.body.videoUrl).toContain('/media/reels/');
    expect(res.body.coverUrl).toMatch(/^http/);
    expect(res.body.liked).toBe(false);
  });

  it('replays the same answer for the same Idempotency-Key', async () => {
    const s = await shop();
    const b = await body(s);
    const key = randomUUID();
    const one = await post(s.token, b, key).expect(201);
    const two = await post(s.token, b, key).expect(201);
    expect(two.body.id).toBe(one.body.id);
    expect(await prisma.reel.count({ where: { sellerId: s.id } })).toBe(1);
    await http().post('/seller/reels').set(auth(s.token)).send(b).expect(400);
  });

  it('draft or kyc_pending shop -> 403 shop_not_active', async () => {
    for (const status of ['draft', 'kyc_pending'] as const) {
      const s = await shop(status);
      const res = await post(s.token, await body(s)).expect(403);
      expect(res.body.code ?? res.body.error?.code).toBe('shop_not_active');
    }
  });

  it("another shop's product or a held product -> 400 invalid_products", async () => {
    const s = await shop();
    const other = await shop();
    const theirs = await product(other.id);
    const held = await product(s.id, 'held');
    for (const id of [theirs.id, held.id]) {
      const res = await post(s.token, {
        ...(await media(s.token, s.userId)),
        caption: '',
        productIds: [id],
      }).expect(400);
      expect(res.body.code ?? res.body.error?.code).toBe('invalid_products');
    }
  });

  it('wrong, foreign, reused or not-ready media -> 400 invalid_media', async () => {
    const s = await shop();
    const other = await shop();
    const mine = await media(s.token, s.userId);
    const photo = await readyPhoto(app, s.token, 'product_photo');
    const foreign = await readyReelVideo(prisma, other.userId);
    const pendingId = randomUUID();
    await prisma.mediaAsset.create({
      data: {
        id: pendingId,
        ownerId: s.userId,
        purpose: 'reel_video',
        uploadKey: `uploads/${pendingId}`,
        declaredType: 'video/mp4',
        declaredBytes: 1000,
      },
    });
    const bad = [
      { ...mine, videoId: photo },
      { ...mine, videoId: foreign },
      { ...mine, coverId: photo },
      { ...mine, videoId: pendingId },
    ];
    for (const b of bad) {
      const res = await post(s.token, { ...b, caption: '', productIds: [] }).expect(400);
      expect(res.body.code ?? res.body.error?.code).toBe('invalid_media');
    }
    // Reusing the assets of an existing reel is refused too (not a 500).
    await post(s.token, { ...mine, caption: '', productIds: [] }).expect(201);
    const reuse = await post(s.token, { ...mine, caption: 'again', productIds: [] }).expect(400);
    expect(reuse.body.code ?? reuse.body.error?.code).toBe('invalid_media');
  });

  it('refuses a seller with no shop (403 shop_not_active)', async () => {
    const u = await signInNewUser(app);
    const res = await post(u.token, {
      videoId: randomUUID(),
      coverId: randomUUID(),
      caption: '',
      productIds: [],
    }).expect(403);
    expect(res.body.code ?? res.body.error?.code).toBe('shop_not_active');
  });

  it('11th reel in the same IST day -> 429 reel_daily_limit (10 succeed); deleted ones count', async () => {
    const s = await shop();
    for (let i = 0; i < 10; i++) {
      const res = await post(s.token, {
        ...(await media(s.token, s.userId)),
        caption: `r${i}`,
        productIds: [],
      });
      expect(res.status).toBe(201);
      if (i === 0)
        await http().delete(`/seller/reels/${res.body.id}`).set(auth(s.token)).expect(204);
    }
    const res = await post(s.token, {
      ...(await media(s.token, s.userId)),
      caption: 'one too many',
      productIds: [],
    }).expect(429);
    expect(res.body.code ?? res.body.error?.code).toBe('reel_daily_limit');
  });

  it('edit caption -> ReelEdit row with before/after; non-owner -> 404 reel_not_found', async () => {
    const s = await shop();
    const other = await shop();
    const created = (await post(s.token, await body(s, { caption: 'old' })).expect(201)).body;
    const res = await http()
      .patch(`/seller/reels/${created.id}`)
      .set(auth(s.token))
      .send({ caption: 'new caption' })
      .expect(200);
    expect(res.body.caption).toBe('new caption');
    const edits = await prisma.reelEdit.findMany({ where: { reelId: created.id } });
    expect(edits).toHaveLength(1);
    expect(edits[0]!.before).toMatchObject({ caption: 'old' });
    expect(edits[0]!.after).toMatchObject({ caption: 'new caption' });
    const nf = await http()
      .patch(`/seller/reels/${created.id}`)
      .set(auth(other.token))
      .send({ caption: 'hijack' })
      .expect(404);
    expect(nf.body.code ?? nf.body.error?.code).toBe('reel_not_found');
    await http().delete(`/seller/reels/${created.id}`).set(auth(other.token)).expect(404);
  });

  it('edit products re-validates ownership and visibility, and replaces the tags', async () => {
    const s = await shop();
    const other = await shop();
    const created = (await post(s.token, await body(s)).expect(201)).body;
    const mine = await product(s.id);
    const theirs = await product(other.id);
    const held = await product(s.id, 'held');
    for (const id of [theirs.id, held.id]) {
      const res = await http()
        .patch(`/seller/reels/${created.id}`)
        .set(auth(s.token))
        .send({ productIds: [id] })
        .expect(400);
      expect(res.body.code ?? res.body.error?.code).toBe('invalid_products');
    }
    const ok = await http()
      .patch(`/seller/reels/${created.id}`)
      .set(auth(s.token))
      .send({ productIds: [mine.id] })
      .expect(200);
    expect(ok.body.products.map((p: { id: string }) => p.id)).toEqual([mine.id]);
    const edit = await prisma.reelEdit.findFirstOrThrow({ where: { reelId: created.id } });
    expect((edit.after as { productIds: string[] }).productIds).toEqual([mine.id]);
  });

  it('delete -> gone from GET /seller/reels and storage delete called for both files', async () => {
    const s = await shop();
    const created = (await post(s.token, await body(s)).expect(201)).body;
    const row = await prisma.reel.findUniqueOrThrow({ where: { id: created.id } });
    const spy = vi.spyOn(app.get(MediaService), 'deleteFiles');
    await http().delete(`/seller/reels/${created.id}`).set(auth(s.token)).expect(204);
    await app.get(OutboxRelay).drain();
    expect(spy).toHaveBeenCalledWith([row.videoMediaId, row.coverMediaId]);
    spy.mockRestore();
    const list = await http().get('/seller/reels').set(auth(s.token)).expect(200);
    expect(list.body.items).toHaveLength(0);
    expect(list.body.nextCursor).toBeNull();
    expect(
      (await prisma.reel.findUniqueOrThrow({ where: { id: created.id } })).deletedAt,
    ).not.toBeNull();
    await http().delete(`/seller/reels/${created.id}`).set(auth(s.token)).expect(404);
  });

  it('lists newest first with stats.follows and stats.chats', async () => {
    const s = await shop();
    const first = (await post(s.token, await body(s, { caption: 'first' })).expect(201)).body;
    const second = (await post(s.token, await body(s, { caption: 'second' })).expect(201)).body;
    const f1 = await signInNewUser(app);
    const f2 = await signInNewUser(app);
    await prisma.shopFollow.create({
      data: { userId: f1.userId, sellerId: s.id, sourceReelId: first.id },
    });
    await prisma.shopFollow.create({ data: { userId: f2.userId, sellerId: s.id } });
    await prisma.shopConversation.create({
      data: {
        buyerId: f1.userId,
        sellerId: s.id,
        sourceReelId: first.id,
        lastMessageAt: new Date(),
      },
    });
    const list = await http().get('/seller/reels').set(auth(s.token)).expect(200);
    expect(list.body.items.map((r: { id: string }) => r.id)).toEqual([second.id, first.id]);
    expect(list.body.items[1].stats).toMatchObject({ follows: 1, chats: 1 });
    expect(list.body.items[0].stats).toMatchObject({ follows: 0, chats: 0 });
  });

  it('delete: the files are removed through the outbox, retried until storage succeeds', async () => {
    const s = await shop();
    const created = (await post(s.token, await body(s)).expect(201)).body;
    const relay = app.get(OutboxRelay);
    await relay.drain(); // nothing left over from earlier tests
    const media = app.get(MediaService);
    const spy = vi.spyOn(media, 'deleteFiles').mockRejectedValueOnce(new Error('r2'));
    await http().delete(`/seller/reels/${created.id}`).set(auth(s.token)).expect(204);
    const row = await prisma.reel.findUniqueOrThrow({ where: { id: created.id } });
    expect(row.deletedAt).not.toBeNull();
    const event = await prisma.outboxEvent.findFirstOrThrow({
      where: { topic: 'reel.files_delete', aggregateId: created.id },
    });
    expect(event.payload).toEqual({ mediaIds: [row.videoMediaId, row.coverMediaId] });

    // First attempt fails: the event stays unpublished, to be retried.
    await relay.drain();
    let after = await prisma.outboxEvent.findUniqueOrThrow({ where: { id: event.id } });
    expect(after.publishedAt).toBeNull();
    expect(after.attempts).toBe(1);

    // The retry goes through.
    await prisma.outboxEvent.update({ where: { id: event.id }, data: { nextAttemptAt: null } });
    await relay.drain();
    after = await prisma.outboxEvent.findUniqueOrThrow({ where: { id: event.id } });
    expect(after.publishedAt).not.toBeNull();
    const ours = spy.mock.calls.filter((c) => c[0].includes(row.videoMediaId));
    expect(ours).toEqual([
      [[row.videoMediaId, row.coverMediaId]],
      [[row.videoMediaId, row.coverMediaId]],
    ]);
    spy.mockRestore();
  });

  it('pages the list 20 at a time with a cursor; a bad cursor -> 400', async () => {
    const s = await shop();
    for (let i = 0; i < 21; i++) {
      await prisma.reel.create({
        data: {
          sellerId: s.id,
          videoMediaId: await readyReelVideo(prisma, s.userId),
          coverMediaId: await readyReelVideo(prisma, s.userId),
          caption: `r${i}`,
          durationMs: 20_000,
          createdAt: new Date(Date.now() - (30 - i) * 1000),
        },
      });
    }
    const one = await http().get('/seller/reels').set(auth(s.token)).expect(200);
    expect(one.body.items).toHaveLength(20);
    expect(one.body.items[0].caption).toBe('r20');
    expect(one.body.nextCursor).toEqual(expect.any(String));
    const two = await http()
      .get('/seller/reels')
      .query({ cursor: one.body.nextCursor })
      .set(auth(s.token))
      .expect(200);
    expect(two.body.items.map((r: { caption: string }) => r.caption)).toEqual(['r0']);
    expect(two.body.nextCursor).toBeNull();
    const bad = await http().get('/seller/reels?cursor=nonsense').set(auth(s.token)).expect(400);
    expect(bad.body.code ?? bad.body.error?.code).toBe('invalid_cursor');
  });

  it('a held reel shows as held with its reason, and its edits are allowed and stay held', async () => {
    const s = await shop();
    const created = (await post(s.token, await body(s, { caption: 'before' })).expect(201)).body;
    await prisma.reel.update({
      where: { id: created.id },
      data: { moderationStatus: 'held', heldReason: 'Reported 3 times' },
    });
    const list = await http().get('/seller/reels').set(auth(s.token)).expect(200);
    expect(list.body.items[0]).toMatchObject({ status: 'held', heldReason: 'Reported 3 times' });
    const res = await http()
      .patch(`/seller/reels/${created.id}`)
      .set(auth(s.token))
      .send({ caption: 'after' })
      .expect(200);
    expect(res.body).toMatchObject({ caption: 'after', status: 'held' });
    const row = await prisma.reel.findUniqueOrThrow({ where: { id: created.id } });
    expect(row.moderationStatus).toBe('held');
  });

  it('an edit that changes nothing writes no ReelEdit', async () => {
    const s = await shop();
    const created = (await post(s.token, await body(s, { caption: 'same' })).expect(201)).body;
    await http()
      .patch(`/seller/reels/${created.id}`)
      .set(auth(s.token))
      .send({ caption: 'same' })
      .expect(200);
    expect(await prisma.reelEdit.count({ where: { reelId: created.id } })).toBe(0);
  });

  it('a video outside the allowed length -> 400 invalid_media', async () => {
    const s = await shop();
    for (const ms of [2_000, 200_000]) {
      const res = await post(s.token, {
        videoId: await readyReelVideo(prisma, s.userId, ms),
        coverId: await readyPhoto(app, s.token, 'reel_cover'),
        caption: '',
        productIds: [],
      }).expect(400);
      expect(res.body.code ?? res.body.error?.code).toBe('invalid_media');
    }
  });

  it('visibleWhere hides deleted, held and inactive-shop reels', async () => {
    const { ReelsService } = await import('../src/modules/reels/reels.service.js');
    expect(app.get(ReelsService).visibleWhere()).toEqual({
      deletedAt: null,
      moderationStatus: 'live',
      seller: { status: 'active' },
    });
  });
});
