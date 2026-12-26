import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import request from 'supertest';
import { bucket, FlagsService } from '../src/modules/flags/flags.service.js';
import type { Redis } from 'ioredis';
import { RATE_LIMIT_KEY_PREFIX } from '../src/common/rate-limit.js';
import { localPath } from '../src/modules/media/local-storage.js';
import { REDIS } from '../src/redis/redis.module.js';
import { MediaService } from '../src/modules/media/media.service.js';
import {
  IMAGE_VARIANTS,
  type ImageVariants,
  MEDIA_STORAGE,
  type MediaStorage,
} from '../src/modules/media/storage.js';
import { OUTBOX_LOCK_KEY, OutboxRelay } from '../src/outbox/outbox.relay.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { clearRateLimits, createTestApp, signInNewUser, staffSession } from './support/app.js';
import { readyPhoto, readyReelVideo } from './support/media.js';
import { APP_SCHEME } from '@xatu/config/brand';
import type { StaffRole } from '@xatu/shared';

// Seller reels: posting, editing, deleting and the seller's own list (reels flag).
describe('Seller reels (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let categoryId: string;
  const http = () => request(app.getHttpServer());
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  let n = 0;

  /** These tests post reels that go live at once; reel-shopping.e2e covers staff approval. */
  async function postAtOnce() {
    const data = {
      enabled: false,
      rolloutPercent: 100,
      reason: 'e2e test',
      updatedById: randomUUID(),
    };
    await prisma.featureFlag.upsert({
      where: { key: 'reel_review' },
      create: { key: 'reel_review', ...data },
      update: data,
    });
  }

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
    await postAtOnce();
    await setFlag(true);
  });
  beforeEach(async () => clearRateLimits(app));
  afterAll(async () => {
    await prisma.featureFlag.deleteMany({ where: { key: { in: ['reels', 'reel_review'] } } });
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
    const s = await shop();
    const b = await body(s);
    await setFlag(false);
    const off = await http().get('/reels/config').expect(404);
    expect(off.body.code ?? off.body.error?.code).toBe('feature_off');
    await post(s.token, b).expect(404);
    await setFlag(true);
  });

  it('config follows a per-user rollout for a signed-in caller, as /me/flags does', async () => {
    // A user whose bucket is below 99, so a rollout of bucket+1 includes them but not everyone.
    let user = await signInNewUser(app);
    while (bucket('reels', user.userId) >= 99) user = await signInNewUser(app);
    await prisma.featureFlag.update({
      where: { key: 'reels' },
      data: { rolloutPercent: bucket('reels', user.userId) + 1 },
    });
    app.get(FlagsService).invalidate();
    try {
      const flags = await http().get('/me/flags').set(auth(user.token)).expect(200);
      expect(flags.body.reels).toBe(true);
      await http().get('/reels/config').set(auth(user.token)).expect(200);
      const out = await http().get('/reels/config').expect(404);
      expect(out.body.code ?? out.body.error?.code).toBe('feature_off');
    } finally {
      await setFlag(true);
    }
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
    expect(res.body.products[0].hasOptions).toBe(false);
    expect(res.body.shop.handle).toBe(s.handle);
    expect(res.body.videoUrl).toMatch(
      /\/media\/local\/file\/media\/reels\/[0-9a-f-]{36}-[A-Za-z0-9_-]+\.mp4$/,
    );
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
      // Uploads need an active shop too, so the files come first.
      const s = await shop();
      const b = await body(s);
      await prisma.sellerProfile.update({ where: { id: s.id }, data: { status } });
      const res = await post(s.token, b).expect(403);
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
          videoMediaId: await readyReelVideo(prisma, s.userId, 20_000, { published: true }),
          coverMediaId: await readyReelVideo(prisma, s.userId, 20_000, { published: true }),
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

  it('seller routes are rate limited per signed-in user', async () => {
    const s = await shop();
    const created = (await post(s.token, await body(s)).expect(201)).body;
    await http().get('/seller/reels').set(auth(s.token)).expect(200);
    await http()
      .patch(`/seller/reels/${created.id}`)
      .set(auth(s.token))
      .send({ caption: 'x' })
      .expect(200);
    await http().delete(`/seller/reels/${created.id}`).set(auth(s.token)).expect(204);
    const redis = app.get<Redis>(REDIS);
    for (const name of ['reels:post', 'reels:mine', 'reels:edit', 'reels:delete']) {
      const keys = await redis.keys(`${RATE_LIMIT_KEY_PREFIX}${name}:u:${s.userId}:*`);
      expect(keys, name).toHaveLength(1);
    }
  });

  it('has partial indexes on the reel a follow or a chat came from', async () => {
    const rows = await prisma.$queryRaw<{ indexname: string; indexdef: string }[]>`
      SELECT indexname, indexdef FROM pg_indexes
      WHERE indexname IN ('shop_follows_source_reel_id_idx', 'shop_conversations_source_reel_id_idx')
      ORDER BY indexname`;
    expect(rows.map((r) => r.indexname)).toEqual([
      'shop_conversations_source_reel_id_idx',
      'shop_follows_source_reel_id_idx',
    ]);
    for (const r of rows) expect(r.indexdef).toContain('WHERE (source_reel_id IS NOT NULL)');
  });

  it('the reel constraints added NOT VALID end up validated', async () => {
    const rows = await prisma.$queryRaw<{ conname: string; convalidated: boolean }[]>`
      SELECT conname, convalidated FROM pg_constraint
      WHERE conname = 'media_assets_declared_bytes_check'
         OR conname LIKE 'reel%_fkey' OR conname LIKE '%_source_reel_id_fkey'`;
    expect(rows.length).toBeGreaterThanOrEqual(12);
    expect(rows.filter((r) => !r.convalidated)).toEqual([]);
  });

  it('visibleWhere hides deleted, held and inactive-shop reels', async () => {
    const { ReelsService } = await import('../src/modules/reels/reels.service.js');
    expect(app.get(ReelsService).visibleWhere()).toEqual({
      deletedAt: null,
      moderationStatus: 'live',
      seller: { status: 'active' },
    });
  });

  // ───────────────────── Moderation, reports, share links (Task 6) ─────────────────────

  async function liveReel(
    s: { token: string; userId: string; id: string },
    caption = 'Fresh pots',
  ) {
    const res = await post(s.token, await body(s, { caption })).expect(201);
    return res.body.id as string;
  }

  async function staff(role: StaffRole = 'ops') {
    const u = await signInNewUser(app);
    await prisma.staffMember.create({ data: { userId: u.userId, role } });
    return { ...u, appToken: u.token, token: await staffSession(app, u.token) };
  }

  const report = (token: string, reelId: string, reason = 'scam') =>
    http()
      .post('/reports')
      .set(auth(token))
      .send({ target: { type: 'reel', id: reelId }, reason });

  const reelRow = (id: string) => prisma.reel.findUniqueOrThrow({ where: { id } });

  describe('reports and auto-hide', () => {
    it('a visible reel can be reported; hidden, unknown and own reels cannot', async () => {
      const s = await shop();
      const id = await liveReel(s);
      const buyer = await signInNewUser(app);
      const first = await report(buyer.token, id).expect(201);
      expect(first.body.alreadyReported).toBe(false);
      await report(s.token, id).expect(400);
      await report(buyer.token, randomUUID()).expect(404);
      await prisma.reel.update({ where: { id }, data: { moderationStatus: 'held' } });
      const other = await signInNewUser(app);
      const res = await report(other.token, id).expect(404);
      expect(res.body.code ?? res.body.error?.code).toBe('reel_not_found');
    });

    it('reporting a reel needs the reels flag for the reporter', async () => {
      const s = await shop();
      const id = await liveReel(s);
      const buyer = await signInNewUser(app);
      await setFlag(false);
      try {
        const res = await report(buyer.token, id).expect(404);
        expect(res.body.code ?? res.body.error?.code).toBe('feature_off');
      } finally {
        await setFlag(true);
      }
      await report(buyer.token, id).expect(201);
    });

    it("the third distinct reporter auto-hides; two reports from one person don't", async () => {
      const s = await shop();
      const id = await liveReel(s);
      const a = await signInNewUser(app);
      const b = await signInNewUser(app);
      const c = await signInNewUser(app);
      await report(a.token, id).expect(201);
      // The same person again (a different reason) is the same open report.
      const again = await report(a.token, id, 'misleading').expect(201);
      expect(again.body.alreadyReported).toBe(true);
      await report(b.token, id).expect(201);
      expect((await reelRow(id)).moderationStatus).toBe('live');
      await report(c.token, id).expect(201);
      const row = await reelRow(id);
      expect(row).toMatchObject({ moderationStatus: 'held', heldReason: 'auto_hidden_reports' });
      // Not shown to buyers; the seller sees it held with the reason.
      await http().get(`/reels/${id}`).expect(404);
      const mine = await http().get('/seller/reels').set(auth(s.token)).expect(200);
      expect(mine.body.items[0]).toMatchObject({
        status: 'held',
        heldReason: 'auto_hidden_reports',
      });
      // No staff audit row for the automatic hold.
      expect(await prisma.adminAuditLog.count({ where: { targetId: id } })).toBe(0);
    });

    it('two parallel third reports hide once without an error', async () => {
      const s = await shop();
      const id = await liveReel(s);
      const users = await Promise.all([1, 2, 3, 4, 5].map(() => signInNewUser(app)));
      const results = await Promise.all(users.map((u) => report(u.token, id)));
      expect(results.map((r) => r.status)).toEqual([201, 201, 201, 201, 201]);
      expect(await reelRow(id)).toMatchObject({
        moderationStatus: 'held',
        heldReason: 'auto_hidden_reports',
      });
    });

    it('staff resolving a report with holdContent holds the reel with a fixed reason', async () => {
      const s = await shop();
      const id = await liveReel(s);
      const buyer = await signInNewUser(app);
      const rep = await report(buyer.token, id).expect(201);
      const support = await staff('support');
      await http()
        .post(`/admin/reports/${rep.body.id}/resolve`)
        .set(auth(support.token))
        .set('Idempotency-Key', randomUUID())
        .send({
          status: 'actioned',
          resolution: 'Misleading claims in the video.',
          holdContent: true,
        })
        .expect(204);
      expect(await reelRow(id)).toMatchObject({
        moderationStatus: 'held',
        heldReason: 'held_after_report',
      });
      expect(
        await prisma.adminAuditLog.count({ where: { action: 'report.actioned', targetId: id } }),
      ).toBe(1);
    });
  });

  describe('staff moderation', () => {
    const modPost = (token: string, id: string, b: object) =>
      http()
        .post(`/admin/reels/${id}/moderation`)
        .set(auth(token))
        .set('Idempotency-Key', randomUUID())
        .send(b);

    it('non-staff and app tokens are refused on the admin routes', async () => {
      const s = await shop();
      const id = await liveReel(s);
      const buyer = await signInNewUser(app);
      await http().get('/admin/reels').expect(401);
      await http().get('/admin/reels').set(auth(buyer.token)).expect(401);
      await http().get(`/admin/reels/${id}`).set(auth(s.token)).expect(401);
      await modPost(buyer.token, id, { status: 'held', reason: 'nope nope' }).expect(401);
      const finance = await staff('finance');
      await http().get('/admin/reels').set(auth(finance.token)).expect(403);
    });

    it('hold shows heldReason to the seller and hides it from buyers; live restores it; both audited', async () => {
      const s = await shop();
      const id = await liveReel(s);
      const ops = await staff('ops');
      await http().get(`/reels/${id}`).expect(200);
      await modPost(ops.token, id, { status: 'held', reason: 'Claims need checking' }).expect(201);
      await http().get(`/reels/${id}`).expect(404);
      const mine = await http().get('/seller/reels').set(auth(s.token)).expect(200);
      expect(mine.body.items[0]).toMatchObject({
        status: 'held',
        heldReason: 'Claims need checking',
      });
      await modPost(ops.token, id, { status: 'live', reason: 'Checked, all fine' }).expect(201);
      // Its files come back from the private folder through the outbox (2 s in the real app).
      await app.get(OutboxRelay).drain();
      await http().get(`/reels/${id}`).expect(200);
      expect(await reelRow(id)).toMatchObject({ moderationStatus: 'live', heldReason: null });
      const audits = await prisma.adminAuditLog.findMany({
        where: { action: 'reel.moderation', targetId: id },
        orderBy: { createdAt: 'asc' },
      });
      expect(audits.map((a) => a.after)).toEqual([
        { moderationStatus: 'held', heldReason: 'Claims need checking', closedReports: 0 },
        { moderationStatus: 'live', heldReason: null, closedReports: 0 },
      ]);
      expect(audits[0]!.before).toEqual({ moderationStatus: 'live', heldReason: null });
      expect(audits[0]!.reason).toBe('Claims need checking');
    });

    it('removed hides it too; bad bodies and unknown or deleted reels are refused', async () => {
      const s = await shop();
      const id = await liveReel(s);
      const ops = await staff('ops');
      await modPost(ops.token, id, { status: 'removed', reason: 'Not allowed here' }).expect(201);
      await http().get(`/reels/${id}`).expect(404);
      expect((await reelRow(id)).moderationStatus).toBe('removed');
      await modPost(ops.token, id, { status: 'held', reason: 'abc' }).expect(400);
      await modPost(ops.token, id, { status: 'held', reason: 'x'.repeat(501) }).expect(400);
      await modPost(ops.token, id, { status: 'pending', reason: 'Not a choice' }).expect(400);
      await modPost(ops.token, randomUUID(), { status: 'held', reason: 'No such reel' }).expect(
        404,
      );
      await prisma.reel.update({ where: { id }, data: { deletedAt: new Date() } });
      await modPost(ops.token, id, { status: 'live', reason: 'Deleted reel' }).expect(404);
    });

    it('lists newest first with open report counts and filters; the detail shows everything', async () => {
      const s = await shop();
      const older = await liveReel(s, 'older');
      const newer = await liveReel(s, 'newer');
      await http()
        .patch(`/seller/reels/${newer}`)
        .set(auth(s.token))
        .send({ caption: 'newer, edited' })
        .expect(200);
      const buyer = await signInNewUser(app);
      await report(buyer.token, newer, 'offensive').expect(201);
      const support = await staff('support');
      const list = await http()
        .get(`/admin/reels?shop=${s.handle}`)
        .set(auth(support.token))
        .expect(200);
      expect(list.body.items.map((i: { id: string }) => i.id)).toEqual([newer, older]);
      expect(list.body.items[0]).toMatchObject({
        id: newer,
        status: 'live',
        openReports: 1,
        caption: 'newer, edited',
        shop: { handle: s.handle },
      });
      expect(list.body.items[1].openReports).toBe(0);
      expect(list.body.nextCursor).toBeNull();
      const reported = await http()
        .get(`/admin/reels?shop=${s.handle}&reported=true`)
        .set(auth(support.token))
        .expect(200);
      expect(reported.body.items.map((i: { id: string }) => i.id)).toEqual([newer]);
      const held = await http()
        .get(`/admin/reels?status=held&shop=${s.id}`)
        .set(auth(support.token))
        .expect(200);
      expect(held.body.items).toEqual([]);
      await http().get('/admin/reels?status=nonsense').set(auth(support.token)).expect(400);
      await http().get('/admin/reels?cursor=junk').set(auth(support.token)).expect(400);

      const detail = await http().get(`/admin/reels/${newer}`).set(auth(support.token)).expect(200);
      expect(detail.body).toMatchObject({
        id: newer,
        status: 'live',
        caption: 'newer, edited',
        shop: { id: s.id, handle: s.handle },
        openReports: 1,
      });
      expect(detail.body.videoUrl).toMatch(
        /\/media\/local\/file\/media\/reels\/[0-9a-f-]{36}-[A-Za-z0-9_-]+\.mp4$/,
      );
      expect(detail.body.products).toHaveLength(1);
      expect(detail.body.products[0]).toMatchObject({ title: expect.stringContaining('Reel pot') });
      expect(detail.body.edits).toHaveLength(1);
      expect(detail.body.edits[0]).toMatchObject({
        before: { caption: 'newer' },
        after: { caption: 'newer, edited' },
      });
      expect(detail.body.reports).toHaveLength(1);
      expect(detail.body.reports[0]).toMatchObject({ reason: 'offensive', status: 'open' });
      await http().get(`/admin/reels/${randomUUID()}`).set(auth(support.token)).expect(404);

      // Deleted by its maker: marked in the full list, and no longer among the live ones.
      await http().delete(`/seller/reels/${older}`).set(auth(s.token)).expect(204);
      const ids = async (query: string) =>
        (
          await http().get(`/admin/reels?shop=${s.handle}${query}`).set(auth(support.token))
        ).body.items.map((i: { id: string; deleted: boolean }) => [i.id, i.deleted]);
      expect(await ids('')).toEqual([
        [newer, false],
        [older, true],
      ]);
      expect(await ids('&status=live')).toEqual([[newer, false]]);
    });

    it('restoring to live closes the open reports, so one new reporter does not re-hide it', async () => {
      const s = await shop();
      const id = await liveReel(s);
      for (let i = 0; i < 3; i++) await report((await signInNewUser(app)).token, id).expect(201);
      expect((await reelRow(id)).moderationStatus).toBe('held');
      const ops = await staff('ops');
      await modPost(ops.token, id, { status: 'live', reason: 'Checked, all fine' }).expect(201);
      const closed = await prisma.report.findMany({ where: { targetType: 'reel', targetId: id } });
      expect(closed.map((r) => r.status)).toEqual(['dismissed', 'dismissed', 'dismissed']);
      expect(closed[0]!.resolution).toBe('Checked, all fine');
      expect(closed[0]!.handledById).toBe(ops.userId);
      const audit = await prisma.adminAuditLog.findFirstOrThrow({
        where: { action: 'reel.moderation', targetId: id },
      });
      expect(audit.after).toMatchObject({ moderationStatus: 'live', closedReports: 3 });
      await report((await signInNewUser(app)).token, id).expect(201);
      expect((await reelRow(id)).moderationStatus).toBe('live');
    });

    it('shows an automatic hold as a reason the console can explain', async () => {
      const s = await shop();
      const id = await liveReel(s);
      for (let i = 0; i < 3; i++) await report((await signInNewUser(app)).token, id).expect(201);
      const support = await staff('support');
      const detail = await http().get(`/admin/reels/${id}`).set(auth(support.token)).expect(200);
      expect(detail.body).toMatchObject({
        status: 'held',
        heldReason: 'auto_hidden_reports',
        openReports: 3,
      });
    });
  });

  // ───────────── Files: private until posted, private again while held (Rulings 24, 25) ─────────────

  describe('reel files', () => {
    const modPost = (token: string, id: string, b: object) =>
      http()
        .post(`/admin/reels/${id}/moderation`)
        .set(auth(token))
        .set('Idempotency-Key', randomUUID())
        .send(b);
    const asset = (id: string) => prisma.mediaAsset.findUniqueOrThrow({ where: { id } });
    const ticket = (token: string, purpose: 'reel_video' | 'reel_cover') =>
      http()
        .post('/media/uploads')
        .set(auth(token))
        .send(
          purpose === 'reel_video'
            ? { purpose, contentType: 'video/mp4', byteSize: 1_000_000 }
            : { purpose, contentType: 'image/jpeg', byteSize: 10_000 },
        );
    /**
     * Runs `fn` while the background relay, which drains every 2 s, is kept out, so what is
     * checked in between can't change under the test.
     */
    async function relayPaused(fn: () => Promise<void>) {
      const redis = app.get<Redis>(REDIS);
      while ((await redis.set(OUTBOX_LOCK_KEY, 'reels test', 'PX', 60_000, 'NX')) !== 'OK')
        await new Promise((r) => setTimeout(r, 20));
      try {
        await fn();
      } finally {
        await redis.del(OUTBOX_LOCK_KEY);
      }
    }
    /**
     * Both files of a reel: the key the row names, whether any public copy exists (a public key is
     * media/reels/<id>-<suffix>.<ext>) and whether the private copy exists.
     */
    async function files(reelId: string) {
      const r = await reelRow(reelId);
      const out = [];
      const reelsDir = localPath('media/reels/x').slice(0, -2);
      for (const id of [r.videoMediaId, r.coverMediaId]) {
        const a = await asset(id);
        const ext = a.storageKey!.slice(a.storageKey!.lastIndexOf('.'));
        const publicCopies = existsSync(reelsDir)
          ? readdirSync(reelsDir).filter((f) => f.startsWith(`${id}-`))
          : [];
        out.push({
          key: a.storageKey!,
          publicExists: publicCopies.length > 0,
          privateExists: existsSync(localPath(`private/${id}${ext}`)),
        });
      }
      return out;
    }

    it('reel uploads need the reels flag and an active shop of your own', async () => {
      const nobody = await signInNewUser(app);
      for (const purpose of ['reel_video', 'reel_cover'] as const) {
        const res = await ticket(nobody.token, purpose).expect(403);
        expect(res.body.code ?? res.body.error?.code).toBe('shop_not_active');
      }
      const draft = await shop('draft');
      await ticket(draft.token, 'reel_video').expect(403);
      const s = await shop();
      await ticket(s.token, 'reel_video').expect(201);
      await ticket(s.token, 'reel_cover').expect(201);
      await setFlag(false);
      try {
        const off = await ticket(s.token, 'reel_video').expect(404);
        expect(off.body.code ?? off.body.error?.code).toBe('feature_off');
      } finally {
        await setFlag(true);
      }
      // Other purposes are not affected.
      await http()
        .post('/media/uploads')
        .set(auth(nobody.token))
        .send({ purpose: 'product_photo', contentType: 'image/jpeg', byteSize: 1000 })
        .expect(201);
    });

    it('an unposted reel video and cover are stored privately and never get a public URL', async () => {
      const s = await shop();
      const { videoId, coverId } = await media(s.token, s.userId);
      expect((await asset(videoId)).storageKey).toBe(`private/${videoId}.mp4`);
      const cover = await asset(coverId);
      expect(cover.storageKey).toBe(`private/${coverId}.jpg`);
      expect(existsSync(localPath(cover.storageKey!))).toBe(true);
      const view = await http().get(`/media/${coverId}`).set(auth(s.token)).expect(200);
      expect(view.body.image).toBeNull();
      await http().get(`/media/local/file/media/${videoId}.mp4`).expect(404);
    });

    it('posting moves the video and cover to public keys and drops the private copies', async () => {
      const s = await shop();
      const created = (await post(s.token, await body(s)).expect(201)).body;
      expect(created.status).toBe('live');
      const [video, cover] = await files(created.id);
      expect(video).toMatchObject({ publicExists: true, privateExists: false });
      expect(video!.key).toMatch(/^media\/reels\//);
      expect(cover).toMatchObject({ publicExists: true, privateExists: false });
      expect(cover!.key).toMatch(/^media\/reels\//);
      // Ruling 28: reel files are cached for 5 minutes only, so a takedown needs no CDN purge.
      const served = await http().get(new URL(created.videoUrl).pathname).expect(200);
      expect(served.headers['cache-control']).toBe('public, max-age=300');
      const coverRes = await http().get(new URL(created.coverUrl).pathname).expect(200);
      expect(coverRes.headers['cache-control']).toBe('public, max-age=300');
      expect(created.videoUrl).toMatch(/\/media\/reels\/[0-9a-f-]{36}-[A-Za-z0-9_-]+\.mp4$/);
      const row = await reelRow(created.id);
      expect((await asset(row.videoMediaId)).attachedAt).not.toBeNull();
      expect((await asset(row.coverMediaId)).attachedAt).not.toBeNull();
    });

    it('a storage failure while posting leaves the reel hidden until the relay finishes it', async () => {
      const s = await shop();
      await app.get(OutboxRelay).drain();
      let id = '';
      await relayPaused(async () => {
        const spy = vi
          .spyOn(app.get(MediaService), 'setReelFilesPublic')
          .mockRejectedValueOnce(new Error('r2 down'));
        let created;
        try {
          created = (await post(s.token, await body(s)).expect(201)).body;
        } finally {
          spy.mockRestore();
        }
        id = created.id;
        expect(created.status).toBe('processing');
        expect((await reelRow(id)).moderationStatus).toBe('pending');
        await http().get(`/reels/${id}`).expect(404);
        expect((await files(id)).map((f) => f.key.split('/')[0])).toEqual(['private', 'private']);
      });
      await app.get(OutboxRelay).drain();
      expect((await reelRow(id)).moderationStatus).toBe('live');
      expect((await files(id)).map((f) => f.key.split('/')[0])).toEqual(['media', 'media']);
      await http().get(`/reels/${id}`).expect(200);
    });

    it('staff hold and removal move the files private (kept); restore makes them public again', async () => {
      const s = await shop();
      const id = await liveReel(s);
      const publicVideo = (await http().get(`/reels/${id}`).expect(200)).body.videoUrl as string;
      const ops = await staff('ops');
      for (const status of ['held', 'removed'] as const) {
        await modPost(ops.token, id, { status, reason: 'Claims need checking' }).expect(201);
        await app.get(OutboxRelay).drain();
        for (const f of await files(id)) {
          expect(f.key).toMatch(/^private\//);
          expect(f).toMatchObject({ publicExists: false, privateExists: true });
        }
        await http().get(new URL(publicVideo).pathname).expect(404);
        // The seller still sees the reel, its status and reason, through short-lived links.
        const mine = await http().get('/seller/reels').set(auth(s.token)).expect(200);
        expect(mine.body.items[0]).toMatchObject({
          id,
          status,
          heldReason: 'Claims need checking',
        });
        expect(mine.body.items[0].videoUrl).toContain('/media/local/private/');
        expect(mine.body.items[0].coverUrl).toContain('/media/local/private/');
        // Staff can still review it.
        const detail = await http().get(`/admin/reels/${id}`).set(auth(ops.token)).expect(200);
        expect(detail.body.videoUrl).toContain('/media/local/private/');
        expect(detail.body.coverUrl).toContain('/media/local/private/');
        await http().get(new URL(detail.body.videoUrl).pathname).expect(200);
      }
      const before = (await files(id)).map((f) => f.key);
      await modPost(ops.token, id, { status: 'live', reason: 'Checked, all fine' }).expect(201);
      await app.get(OutboxRelay).drain();
      for (const f of await files(id)) {
        expect(f.key).toMatch(/^media\/reels\//);
        expect(f).toMatchObject({ publicExists: true, privateExists: false });
      }
      // Restored under fresh public keys: the old (possibly cached) URL never comes back.
      const restored = (await http().get(`/reels/${id}`).expect(200)).body.videoUrl as string;
      expect(restored).not.toBe(publicVideo);
      expect((await files(id)).map((f) => f.key)).not.toContain(before[0]);
      await http().get(new URL(publicVideo).pathname).expect(404);
      await http().get(new URL(restored).pathname).expect(200);
    });

    it('an automatic hold and a report-resolve hold move the files private too', async () => {
      const s = await shop();
      const auto = await liveReel(s);
      for (let i = 0; i < 3; i++) await report((await signInNewUser(app)).token, auto).expect(201);
      const resolved = await liveReel(s);
      const rep = await report((await signInNewUser(app)).token, resolved).expect(201);
      const support = await staff('support');
      await http()
        .post(`/admin/reports/${rep.body.id}/resolve`)
        .set(auth(support.token))
        .set('Idempotency-Key', randomUUID())
        .send({ status: 'actioned', resolution: 'Misleading claims.', holdContent: true })
        .expect(204);
      await app.get(OutboxRelay).drain();
      for (const id of [auto, resolved]) {
        expect((await reelRow(id)).moderationStatus).toBe('held');
        for (const f of await files(id)) {
          expect(f.key).toMatch(/^private\//);
          expect(f).toMatchObject({ publicExists: false, privateExists: true });
        }
      }
    });

    it('the file move is safe to repeat', async () => {
      const s = await shop();
      const id = await liveReel(s);
      const ops = await staff('ops');
      await modPost(ops.token, id, { status: 'held', reason: 'Claims need checking' }).expect(201);
      const { ReelsService } = await import('../src/modules/reels/reels.service.js');
      const reels = app.get(ReelsService);
      await reels.syncFiles(id);
      await reels.syncFiles(id);
      await app.get(OutboxRelay).drain();
      for (const f of await files(id)) {
        expect(f).toMatchObject({ publicExists: false, privateExists: true });
      }
    });

    /** The row's key for each file exists on disk. */
    async function keysExist(reelId: string) {
      const r = await reelRow(reelId);
      const out = [];
      for (const id of [r.videoMediaId, r.coverMediaId]) {
        const key = (await asset(id)).storageKey!;
        out.push({ key, exists: existsSync(localPath(key)) });
      }
      return out;
    }

    it('a crash while going private, then a restore: the files survive and the reel plays', async () => {
      const s = await shop();
      const id = await liveReel(s);
      const ops = await staff('ops');
      const storage = app.get<MediaStorage>(MEDIA_STORAGE);
      const variants = app.get<ImageVariants>(IMAGE_VARIANTS);
      await app.get(OutboxRelay).drain();
      // Every delete and size removal fails once while the reel is held.
      const del = vi.spyOn(storage, 'delete').mockRejectedValueOnce(new Error('r2 down'));
      const rm = vi.spyOn(variants, 'remove').mockRejectedValueOnce(new Error('r2 down'));
      try {
        await modPost(ops.token, id, { status: 'held', reason: 'Claims need checking' }).expect(
          201,
        );
        await app.get(OutboxRelay).drain();
      } finally {
        del.mockRestore();
        rm.mockRestore();
      }
      for (const f of await keysExist(id)) {
        expect(f.key).toMatch(/^private\//);
        expect(f.exists).toBe(true);
      }
      // The leftover public copies are removed by the retried outbox delete.
      await prisma.outboxEvent.updateMany({
        where: { publishedAt: null },
        data: { nextAttemptAt: null },
      });
      await app.get(OutboxRelay).drain();
      for (const f of await files(id)) expect(f.publicExists).toBe(false);

      await modPost(ops.token, id, { status: 'live', reason: 'Checked, all fine' }).expect(201);
      await app.get(OutboxRelay).drain();
      for (const f of await keysExist(id)) {
        expect(f.key).toMatch(/^media\/reels\//);
        expect(f.exists).toBe(true);
      }
      const view = await http().get(`/reels/${id}`).expect(200);
      await http().get(new URL(view.body.videoUrl).pathname).expect(200);
    });

    it('a live reel whose public copy is gone is republished from the private copy, never deleting it first', async () => {
      const s = await shop();
      const id = await liveReel(s);
      const row = await reelRow(id);
      const video = await asset(row.videoMediaId);
      // The state an older crash could leave: the row names a public key with no file, and the
      // private copy is still there.
      const privateKey = `private/${video.id}.mp4`;
      await app.get<MediaStorage>(MEDIA_STORAGE).copy(video.storageKey!, privateKey, 'video/mp4');
      await app.get<MediaStorage>(MEDIA_STORAGE).delete(video.storageKey!);
      const { ReelsService } = await import('../src/modules/reels/reels.service.js');
      await app.get(ReelsService).syncFiles(id);
      const after = await asset(video.id);
      expect(after.storageKey).toMatch(/^media\/reels\//);
      expect(after.storageKey).not.toBe(video.storageKey);
      expect(existsSync(localPath(after.storageKey!))).toBe(true);
      expect(existsSync(localPath(privateKey))).toBe(false);
    });

    it('a reel whose video file is gone stays pending and the relay keeps retrying', async () => {
      const s = await shop();
      const { videoId, coverId } = await media(s.token, s.userId);
      await app.get<MediaStorage>(MEDIA_STORAGE).delete(`private/${videoId}.mp4`);
      const created = (
        await post(s.token, { videoId, coverId, caption: '', productIds: [] }).expect(201)
      ).body;
      // Its video can't be published: it stays pending (hidden), and the relay keeps retrying.
      expect(created.status).toBe('processing');
      await app.get(OutboxRelay).drain();
      expect((await reelRow(created.id)).moderationStatus).toBe('pending');
      await http().get(`/reels/${created.id}`).expect(404);
      const event = await prisma.outboxEvent.findFirstOrThrow({
        where: { topic: 'reel.files_sync', aggregateId: created.id },
      });
      expect(event.publishedAt).toBeNull();
      expect(event.attempts).toBeGreaterThanOrEqual(1);
      // The cover it could publish is still there.
      expect(existsSync(localPath((await asset(coverId)).storageKey!))).toBe(true);
    });

    it('the public key suffix is fixed in the outbox event, so a retry reuses it', async () => {
      const s = await shop();
      const id = await liveReel(s);
      const ops = await staff('ops');
      await modPost(ops.token, id, { status: 'held', reason: 'Claims need checking' }).expect(201);
      await app.get(OutboxRelay).drain();
      let suffix = '';
      await relayPaused(async () => {
        await modPost(ops.token, id, { status: 'live', reason: 'Checked, all fine' }).expect(201);
        const event = await prisma.outboxEvent.findFirstOrThrow({
          where: { topic: 'reel.files_sync', aggregateId: id, publishedAt: null },
        });
        suffix = (event.payload as { suffix: string }).suffix;
        expect(suffix).toMatch(/^[A-Za-z0-9_-]{8,}$/);
        // A like (which changes updatedAt) before the relay runs does not change the key.
        const buyer = await signInNewUser(app);
        await prisma.reelLike.create({ data: { userId: buyer.userId, reelId: id } });
        await prisma.reel.update({ where: { id }, data: { likeCount: { increment: 1 } } });
      });
      await app.get(OutboxRelay).drain();
      for (const f of await keysExist(id)) {
        expect(f.key).toContain(`-${suffix}.`);
        expect(f.exists).toBe(true);
      }
    });

    it('a seller deleting a held reel deletes both copies of its files', async () => {
      const s = await shop();
      const id = await liveReel(s);
      const ops = await staff('ops');
      await modPost(ops.token, id, { status: 'held', reason: 'Claims need checking' }).expect(201);
      await app.get(OutboxRelay).drain();
      await http().delete(`/seller/reels/${id}`).set(auth(s.token)).expect(204);
      await app.get(OutboxRelay).drain();
      for (const f of await files(id)) {
        expect(f).toMatchObject({ publicExists: false, privateExists: false });
      }
    });

    it('the sweeper rejects and deletes unposted reel uploads older than a day, and nothing else', async () => {
      const s = await shop();
      const old = await media(s.token, s.userId);
      const fresh = await media(s.token, s.userId);
      const posted = await liveReel(s);
      const dayAgo = new Date(Date.now() - 25 * 3600_000);
      await prisma.mediaAsset.updateMany({
        where: { id: { in: [old.videoId, old.coverId] } },
        data: { readyAt: dayAgo },
      });
      const postedRow = await reelRow(posted);
      await prisma.mediaAsset.updateMany({
        where: { id: { in: [postedRow.videoMediaId, postedRow.coverMediaId] } },
        data: { readyAt: dayAgo },
      });
      const productPhoto = await readyPhoto(app, s.token, 'product_photo');
      await prisma.mediaAsset.update({ where: { id: productPhoto }, data: { readyAt: dayAgo } });

      const swept = await app.get(MediaService).sweepUnattachedReelMedia();
      expect(swept).toBeGreaterThanOrEqual(2);
      await app.get(OutboxRelay).drain();
      for (const id of [old.videoId, old.coverId]) {
        const a = await asset(id);
        expect(a).toMatchObject({ status: 'rejected', rejectReason: 'unattached' });
        expect(existsSync(localPath(a.storageKey!))).toBe(false);
      }
      for (const id of [fresh.videoId, fresh.coverId, productPhoto]) {
        expect((await asset(id)).status).toBe('ready');
      }
      for (const f of await files(posted)) expect(f.publicExists).toBe(true);
      // A swept upload can't be posted any more.
      const res = await post(s.token, { ...old, caption: '', productIds: [] }).expect(400);
      expect(res.body.code ?? res.body.error?.code).toBe('invalid_media');
    });
  });

  describe('share page /r/:id', () => {
    it('shows OG tags for a live reel, escaping the caption; the app link opens the reel', async () => {
      const s = await shop();
      const id = await liveReel(s, '"><script>alert(1)</script> & <b>pots</b>');
      const res = await http().get(`/r/${id}`).expect(200);
      expect(res.headers['content-type']).toMatch(/^text\/html/);
      expect(res.headers['content-security-policy']).toContain("default-src 'none'");
      expect(res.text).not.toContain('<script');
      expect(res.text).not.toContain('<b>');
      expect(res.text).toContain(
        '&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt; &amp; &lt;b&gt;pots',
      );
      expect(res.text).toContain(`<meta property="og:url" content="https://links.test/r/${id}">`);
      expect(res.text).toMatch(/<meta property="og:image" content="http[^"]+">/);
      expect(res.text).toContain('<meta property="og:title"');
      expect(res.text).not.toContain('Google Play'); // not in the store yet
      expect(res.text).toContain(`${APP_SCHEME}://r/${id}`);
      expect(res.text).toContain('Reel Maker');
    });

    it('answers 404 "no longer available" without the caption when not visible', async () => {
      const s = await shop();
      const id = await liveReel(s, 'Zyxsecret caption');
      for (const data of [
        { moderationStatus: 'held' as const },
        { moderationStatus: 'removed' as const },
        { moderationStatus: 'live' as const, deletedAt: new Date() },
      ]) {
        await prisma.reel.update({ where: { id }, data });
        const res = await http().get(`/r/${id}`).expect(404);
        expect(res.headers['content-type']).toMatch(/^text\/html/);
        expect(res.text).toContain("This isn't available any more");
        expect(res.text).not.toContain('Zyxsecret');
        await prisma.reel.update({ where: { id }, data: { deletedAt: null } });
      }
      await prisma.reel.update({ where: { id }, data: { moderationStatus: 'live' } });
      await prisma.sellerProfile.update({ where: { id: s.id }, data: { status: 'paused' } });
      await http().get(`/r/${id}`).expect(404);
      for (const path of [`/r/${randomUUID()}`, '/r/not-a-uuid']) {
        const res = await http().get(path).expect(404);
        expect(res.text).not.toContain('Zyxsecret');
      }
    });

    it('is a 404 with the reels flag off', async () => {
      const s = await shop();
      const id = await liveReel(s);
      await setFlag(false);
      await http().get(`/r/${id}`).expect(404);
      await setFlag(true);
      await http().get(`/r/${id}`).expect(200);
    });
  });
});
