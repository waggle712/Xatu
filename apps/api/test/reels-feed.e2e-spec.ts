import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { FlagsService } from '../src/modules/flags/flags.service.js';
import { ReelCounters } from '../src/modules/reels/reel-counters.js';
import { REEL_VISIBLE_SQL, ReelVisibility } from '../src/modules/reels/reel-visibility.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { clearRateLimits, createTestApp, signInNewUser } from './support/app.js';
import { readyReelVideo } from './support/media.js';

type Point = { lat: number; lng: number };
type Item = { id: string; products: { id: string; rating: unknown }[] };

// The buyer side of reels: feed, single reel, views, likes, product taps and follow source.
describe('Reels feed (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let counters: ReelCounters;
  let categoryId: string;
  const http = () => request(app.getHttpServer());
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  let n = 0;
  let area = 0;

  beforeAll(async () => {
    ({ app } = await createTestApp());
    prisma = app.get(PrismaService);
    counters = app.get(ReelCounters);
    const c = await prisma.category.upsert({
      where: { slug: 'terracotta' },
      update: {},
      create: { slug: 'terracotta', nameEn: 'Terracotta', nameTa: 'சுடுமண்' },
    });
    categoryId = c.id;
    await prisma.featureFlag.upsert({
      where: { key: 'reels' },
      create: {
        key: 'reels',
        enabled: true,
        rolloutPercent: 100,
        reason: 'e2e test',
        updatedById: randomUUID(),
      },
      update: { enabled: true, rolloutPercent: 100 },
    });
    app.get(FlagsService).invalidate();
  });
  beforeEach(async () => clearRateLimits(app));
  afterAll(async () => {
    await prisma.featureFlag.deleteMany({ where: { key: 'reels' } });
    await app.close();
  });

  /** A fresh area far from Trichy for each test, so other tests' shops never show up. */
  function newArea(): Point {
    area += 1;
    return { lat: 12 + area * 1.5, lng: 76 + area * 1.5 };
  }
  /** A point `km` north of `p`. */
  const north = (p: Point, km: number): Point => ({ lat: p.lat + km / 111.2, lng: p.lng });

  async function shop(at: Point, status: 'active' | 'paused' | 'suspended' = 'active') {
    const owner = await signInNewUser(app);
    n += 1;
    const created = await http()
      .post('/sellers')
      .set(auth(owner.token))
      .send({
        businessName: `Feed Maker ${n}`,
        handle: `feed_${Date.now().toString(36)}${n}`,
        categoryId,
      })
      .expect(201);
    const id = created.body.id as string;
    await prisma.sellerProfile.update({
      where: { id },
      data: { status: 'active', areaName: 'Woraiyur', city: 'Trichy' },
    });
    await prisma.$executeRaw`UPDATE seller_profiles
      SET approx_location = ST_SetSRID(ST_MakePoint(${at.lng}, ${at.lat}), 4326)::geography
      WHERE id = ${id}::uuid`;
    const s = { ...owner, id, handle: created.body.handle as string };
    if (status !== 'active') {
      await prisma.sellerProfile.update({ where: { id }, data: { status } });
    }
    return s;
  }

  async function product(sellerId: string) {
    n += 1;
    return prisma.product.create({
      data: {
        sellerId,
        categoryId,
        title: `Feed pot ${n}`,
        status: 'active',
        moderationStatus: 'live',
        publishedAt: new Date(),
        fulfilmentModes: ['pickup'],
        variants: { create: { pricePaise: 45_000n, stock: 5 } },
      },
      include: { variants: true },
    });
  }

  async function reel(
    s: { id: string; userId: string },
    opts: {
      productIds?: string[];
      createdAt?: Date;
      moderationStatus?: 'live' | 'held' | 'removed';
      deletedAt?: Date;
      likeCount?: number;
    } = {},
  ): Promise<string> {
    const cover = await prisma.mediaAsset.create({
      data: {
        ownerId: s.userId,
        purpose: 'reel_cover',
        status: 'ready',
        uploadKey: `up-${randomUUID()}`,
        declaredType: 'image/jpeg',
        declaredBytes: 1000,
      },
    });
    const r = await prisma.reel.create({
      data: {
        sellerId: s.id,
        videoMediaId: await readyReelVideo(prisma, s.userId, 20_000, { published: true }),
        coverMediaId: cover.id,
        caption: 'Fresh pots',
        durationMs: 20_000,
        moderationStatus: opts.moderationStatus ?? 'live',
        deletedAt: opts.deletedAt ?? null,
        likeCount: opts.likeCount ?? 0,
        ...(opts.createdAt ? { createdAt: opts.createdAt } : {}),
        products: {
          create: (opts.productIds ?? []).map((productId, position) => ({ productId, position })),
        },
      },
    });
    return r.id;
  }

  /** A review of `productId` without going through checkout. */
  async function review(
    p: { id: string; sellerId: string; variants: { id: string }[] },
    rating: number,
    moderationStatus: 'live' | 'held',
  ) {
    const buyer = await signInNewUser(app);
    const order = await prisma.order.create({
      data: {
        code: `RF${randomUUID().slice(0, 8)}`,
        buyerId: buyer.userId,
        sellerId: p.sellerId,
        status: 'completed',
        fulfilmentMode: 'pickup',
        subtotalPaise: 45_000n,
        totalPaise: 45_000n,
        sellerSnapshot: {},
      },
    });
    const item = await prisma.orderItem.create({
      data: {
        orderId: order.id,
        productId: p.id,
        variantId: p.variants[0]!.id,
        titleSnapshot: 'Feed pot',
        unitPricePaise: 45_000n,
        quantity: 1,
        lineTotalPaise: 45_000n,
        commissionBps: 500,
      },
    });
    await prisma.review.create({
      data: {
        orderItemId: item.id,
        buyerId: buyer.userId,
        sellerId: p.sellerId,
        productId: p.id,
        rating,
        moderationStatus,
      },
    });
  }

  function feed(q: Record<string, string | number>, token?: string) {
    const req = http().get('/reels/feed').query(q);
    return token ? req.set(auth(token)) : req;
  }
  const ids = (body: { items: Item[] }) => body.items.map((i) => i.id);

  it('followed shop’s new reel comes before a nearer unfollowed shop’s reel', async () => {
    const o = newArea();
    const followed = await shop(north(o, 60)); // outside the radius: part 1 ignores distance
    const near = await shop(north(o, 0.5));
    const fr = await reel(followed);
    const nr = await reel(near, { likeCount: 50 });
    const viewer = await signInNewUser(app);
    await http().put(`/me/following/${followed.handle}`).set(auth(viewer.token)).expect(204);

    const res = await feed({ ...o, radiusKm: 5 }, viewer.token).expect(200);
    expect(ids(res.body)).toEqual([fr, nr]);
    expect(res.body.next).toBeNull();
    expect(res.body.items[0].shop).toMatchObject({ handle: followed.handle, following: true });
    expect(res.body.items[1].shop.following).toBe(false);

    // A followed reel older than 14 days is not in part 1 (and here not nearby either).
    await prisma.reel.update({
      where: { id: fr },
      data: { createdAt: new Date(Date.now() - 15 * 86_400_000) },
    });
    expect(ids((await feed({ ...o, radiusKm: 5 }, viewer.token).expect(200)).body)).toEqual([nr]);

    // Signed out: no part 1.
    expect(ids((await feed({ ...o, radiusKm: 5 }).expect(200)).body)).toEqual([nr]);
  });

  it('a followed shop that is also nearby is listed once', async () => {
    const o = newArea();
    const s = await shop(north(o, 1));
    const r = await reel(s);
    const viewer = await signInNewUser(app);
    await http().put(`/me/following/${s.handle}`).set(auth(viewer.token)).expect(204);
    expect(ids((await feed({ ...o, radiusKm: 5 }, viewer.token).expect(200)).body)).toEqual([r]);
  });

  it('shop outside radius is excluded from part 2', async () => {
    const o = newArea();
    const far = await shop(north(o, 10));
    const r = await reel(far);
    expect(ids((await feed({ ...o, radiusKm: 5 }).expect(200)).body)).toEqual([]);
    expect(ids((await feed({ ...o, radiusKm: 15 }).expect(200)).body)).toEqual([r]);
  });

  it('nearby reels are ranked by engagement and freshness', async () => {
    const o = newArea();
    const s = await shop(north(o, 1));
    const plain = await reel(s);
    const liked = await reel(s, { likeCount: 30 });
    const old = await reel(s, { createdAt: new Date(Date.now() - 20 * 86_400_000) });
    expect(ids((await feed({ ...o, radiusKm: 5 }).expect(200)).body)).toEqual([liked, plain, old]);
  });

  it('a reel watched to the end comes after the others; one viewed but not completed keeps its place', async () => {
    const o = newArea();
    const s = await shop(north(o, 1));
    const done = await reel(s);
    const partly = await reel(s);
    const deviceId = `device-${randomUUID().slice(0, 8)}`;
    await http()
      .post(`/reels/${done}/view`)
      .send({ watchedMs: 20_000, completed: true, deviceId })
      .expect(204);
    await http()
      .post(`/reels/${partly}/view`)
      .send({ watchedMs: 3_000, completed: false, deviceId })
      .expect(204);
    const mine = await feed({ ...o, radiusKm: 5, deviceId }).expect(200);
    expect(ids(mine.body)).toEqual([partly, done]);
    // Another device still sees both.
    const other = await feed({ ...o, radiusKm: 5, deviceId: 'another-device-1' }).expect(200);
    expect(ids(other.body).sort()).toEqual([done, partly].sort());

    // Signed in, the view is written under the account only (never the device sent along).
    const viewer = await signInNewUser(app);
    await http()
      .post(`/reels/${partly}/view`)
      .set(auth(viewer.token))
      .send({ watchedMs: 20_000, completed: true, deviceId })
      .expect(204);
    const signedIn = await feed({ ...o, radiusKm: 5 }, viewer.token).expect(200);
    expect(ids(signedIn.body)).toEqual([done, partly]);
    // With the phone's device id too, the device's completions also count: both are watched, so the one
    // watched longest ago comes first.
    const withDevice = await feed({ ...o, radiusKm: 5, deviceId }, viewer.token).expect(200);
    expect(ids(withDevice.body)).toEqual([done, partly]);
    const rows = await prisma.reelWatch.findMany({ where: { reelId: partly } });
    expect(rows.map((r) => r.viewerKey).sort()).toEqual([`d:${deviceId}`, `u:${viewer.userId}`]);
    // Watched signed out, then signed in on the same phone: still last.
    const fresh = await signInNewUser(app);
    const both = await feed({ ...o, radiusKm: 5, deviceId }, fresh.token).expect(200);
    expect(ids(both.body)).toEqual([partly, done]);
    expect(ids((await feed({ ...o, radiusKm: 5 }, fresh.token).expect(200)).body).sort()).toEqual(
      [done, partly].sort(),
    );
    // A completion 8 days ago no longer counts: the more liked reel is first again.
    await prisma.reel.update({ where: { id: partly }, data: { likeCount: 30 } });
    const before = await feed({ ...o, radiusKm: 5 }, viewer.token).expect(200);
    expect(ids(before.body)).toEqual([done, partly]);
    await prisma.reelWatch.updateMany({
      where: { reelId: partly, viewerKey: `u:${viewer.userId}` },
      data: { lastSeenAt: new Date(Date.now() - 8 * 86_400_000) },
    });
    const later = await feed({ ...o, radiusKm: 5 }, viewer.token).expect(200);
    expect(ids(later.body)).toEqual([partly, done]);
  });

  it('watched reels follow the same rules: hidden, far and old ones stay out, followed shops stay in', async () => {
    const o = newArea();
    const near = await shop(north(o, 1));
    const far = await shop(north(o, 80));
    const followed = await shop(north(o, 90));
    const viewer = await signInNewUser(app);
    await http().put(`/me/following/${followed.handle}`).set(auth(viewer.token)).expect(204);
    const held = await reel(near, { moderationStatus: 'held' });
    const old = await reel(near, { createdAt: new Date(Date.now() - 61 * 86_400_000) });
    const away = await reel(far);
    const mine = await reel(followed);
    const shown = await reel(near);
    const now = Date.now();
    await prisma.reelWatch.createMany({
      data: [held, old, away, mine, shown].map((reelId, i) => ({
        reelId,
        viewerKey: `u:${viewer.userId}`,
        day: new Date(now),
        completed: true,
        lastSeenAt: new Date(now - (60 - i) * 60_000),
      })),
    });
    const res = await feed({ ...o, radiusKm: 5 }, viewer.token).expect(200);
    expect(ids(res.body)).toEqual([mine, shown]);
  });

  it('pages stay in step while the viewer watches: new reels once, then the watched ones', async () => {
    const o = newArea();
    const s = await shop(north(o, 1));
    const viewer = await signInNewUser(app);
    const watched: string[] = [];
    for (let i = 0; i < 12; i++) watched.push(await reel(s));
    const now = Date.now();
    await prisma.reelWatch.createMany({
      data: watched.map((reelId, i) => ({
        reelId,
        viewerKey: `u:${viewer.userId}`,
        day: new Date(now - 86_400_000),
        completed: true,
        lastSeenAt: new Date(now - 86_400_000 + i * 1000),
      })),
    });
    const fresh: string[] = [];
    for (let i = 0; i < 4; i++) fresh.push(await reel(s));

    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const q: Record<string, string | number> = { ...o, radiusKm: 5 };
      if (cursor) q.cursor = cursor;
      const res = await feed(q, viewer.token).expect(200);
      const page = ids(res.body);
      seen.push(...page);
      // Everything on the page is watched to the end before the next one is asked for.
      for (const id of page) {
        await http()
          .post(`/reels/${id}/view`)
          .set(auth(viewer.token))
          .send({ watchedMs: 20_000, completed: true })
          .expect(204);
      }
      cursor = res.body.next;
      pages += 1;
    } while (cursor && pages < 10);
    expect(pages).toBe(2);
    expect(seen.slice(0, 4).sort()).toEqual([...fresh].sort());
    // Then the watched ones, the one watched longest ago first.
    expect(seen.slice(4)).toEqual(watched);
  });

  it('held, removed, deleted reels and reels of suspended shops never appear', async () => {
    const o = newArea();
    const s = await shop(north(o, 1));
    const suspended = await shop(north(o, 1), 'suspended');
    const paused = await shop(north(o, 1));
    const live = await reel(s);
    const hidden = [
      await reel(s, { moderationStatus: 'held' }),
      await reel(s, { moderationStatus: 'removed' }),
      await reel(s, { deletedAt: new Date() }),
      await reel(suspended),
      await reel(paused),
    ];
    await prisma.sellerProfile.update({ where: { id: paused.id }, data: { status: 'paused' } });
    const viewer = await signInNewUser(app);
    await prisma.shopFollow.createMany({
      data: [s, suspended, paused].map((x) => ({ userId: viewer.userId, sellerId: x.id })),
    });
    expect(ids((await feed({ ...o, radiusKm: 5 }).expect(200)).body)).toEqual([live]);
    expect(ids((await feed({ ...o, radiusKm: 5 }, viewer.token).expect(200)).body)).toEqual([live]);
    await http().get(`/reels/${live}`).expect(200);
    for (const id of hidden) {
      const res = await http().get(`/reels/${id}`).expect(404);
      expect(res.body.error?.code ?? res.body.code).toBe('reel_not_found');
      await http().put(`/reels/${id}/like`).set(auth(viewer.token)).expect(404);
      await http()
        .post(`/reels/${id}/view`)
        .send({ watchedMs: 1, completed: false, deviceId: 'device-hidden' })
        .expect(404);
    }
  });

  it('the SQL visibility rule matches visibleWhere()', async () => {
    const viaPrisma = await prisma.reel.findMany({
      where: app.get(ReelVisibility).visibleWhere(),
      select: { id: true },
    });
    const viaSql = await prisma.$queryRaw<{ id: string }[]>`
      SELECT r.id FROM reels r JOIN seller_profiles s ON s.id = r.seller_id
      WHERE ${REEL_VISIBLE_SQL}`;
    expect(viaSql.map((r) => r.id).sort()).toEqual(viaPrisma.map((r) => r.id).sort());
    expect(await prisma.reel.count()).toBeGreaterThan(viaPrisma.length);
  });

  it('tagged product that is paused is left out of products[]; reel still returned', async () => {
    const o = newArea();
    const s = await shop(north(o, 1));
    const a = await product(s.id);
    const b = await product(s.id);
    const r = await reel(s, { productIds: [a.id, b.id] });
    await prisma.product.update({ where: { id: b.id }, data: { status: 'paused' } });
    const one = await http().get(`/reels/${r}`).expect(200);
    expect(one.body.products.map((p: { id: string }) => p.id)).toEqual([a.id]);
    expect(one.body.videoUrl).toMatch(/\/media\/local\/file\/media\/[0-9a-f-]{36}\.mp4$/);
    const list = await feed({ ...o, radiusKm: 5 }).expect(200);
    expect(list.body.items[0].products.map((p: { id: string }) => p.id)).toEqual([a.id]);
  });

  it('products[].rating comes from live reviews only', async () => {
    const o = newArea();
    const s = await shop(north(o, 1));
    const p = await product(s.id);
    const r = await reel(s, { productIds: [p.id] });
    await review(p, 5, 'live');
    await review(p, 4, 'live');
    await review(p, 1, 'held');
    const res = await http().get(`/reels/${r}`).expect(200);
    expect(res.body.products[0].rating).toEqual({ average: 4.5, count: 2 });
  });

  it('like twice → likes 1; unlike → 0', async () => {
    const o = newArea();
    const s = await shop(north(o, 1));
    const r = await reel(s);
    const viewer = await signInNewUser(app);
    await http().put(`/reels/${r}/like`).expect(401);
    const first = await http().put(`/reels/${r}/like`).set(auth(viewer.token)).expect(200);
    expect(first.body).toEqual({ likes: 1, liked: true });
    const again = await http().put(`/reels/${r}/like`).set(auth(viewer.token)).expect(200);
    expect(again.body).toEqual({ likes: 1, liked: true });
    const seen = await http().get(`/reels/${r}`).set(auth(viewer.token)).expect(200);
    expect(seen.body).toMatchObject({ likes: 1, liked: true });
    expect((await http().get(`/reels/${r}`).expect(200)).body.liked).toBe(false);
    const off = await http().delete(`/reels/${r}/like`).set(auth(viewer.token)).expect(200);
    expect(off.body).toEqual({ likes: 0, liked: false });
    const offAgain = await http().delete(`/reels/${r}/like`).set(auth(viewer.token)).expect(200);
    expect(offAgain.body).toEqual({ likes: 0, liked: false });
  });

  it('view counted once per viewer per day', async () => {
    const o = newArea();
    const s = await shop(north(o, 1));
    const p = await product(s.id);
    const r = await reel(s, { productIds: [p.id] });
    const viewer = await signInNewUser(app);
    await counters.flush();
    const view = (body: object, token?: string) => {
      const req = http().post(`/reels/${r}/view`);
      return (token ? req.set(auth(token)) : req).send(body);
    };
    await view({ watchedMs: 2_000, completed: false }, viewer.token).expect(204);
    await view({ watchedMs: 20_000, completed: true }, viewer.token).expect(204);
    await view({ watchedMs: 5_000, completed: false, deviceId: 'device-view-1' }).expect(204);
    await view({ watchedMs: 5_000, completed: false, deviceId: 'device-view-1' }).expect(204);
    // Signed out without a device id can't be told apart: not counted.
    await view({ watchedMs: 5_000, completed: false }).expect(204);
    await view({ watchedMs: 5_000, completed: false, deviceId: 'short' }).expect(400);
    // A later partial view doesn't undo a completion.
    await view({ watchedMs: 1_000, completed: false }, viewer.token).expect(204);
    const watch = await prisma.reelWatch.findFirstOrThrow({
      where: { reelId: r, viewerKey: `u:${viewer.userId}` },
    });
    expect(watch.completed).toBe(true);

    // Batched: nothing reaches the reel until the flush.
    expect((await prisma.reel.findUniqueOrThrow({ where: { id: r } })).viewCount).toBe(0);
    await http()
      .post(`/reels/${r}/product-tap`)
      .send({ productId: p.id, deviceId: 'device-view-1' })
      .expect(204);
    await http()
      .post(`/reels/${r}/product-tap`)
      .send({ productId: randomUUID(), deviceId: 'device-view-1' })
      .expect(400);
    await counters.flush();
    const after = await prisma.reel.findUniqueOrThrow({ where: { id: r } });
    expect(after.viewCount).toBe(2);
    expect(after.productTapCount).toBe(1);
    await counters.flush();
    expect((await prisma.reel.findUniqueOrThrow({ where: { id: r } })).viewCount).toBe(2);
  });

  it('product taps count once per viewer per reel per day; unidentified taps are not counted', async () => {
    const o = newArea();
    const s = await shop(north(o, 1));
    const p = await product(s.id);
    const q = await product(s.id);
    const r = await reel(s, { productIds: [p.id, q.id] });
    const viewer = await signInNewUser(app);
    await counters.flush();
    const tap = (body: object, token?: string) => {
      const req = http().post(`/reels/${r}/product-tap`);
      return (token ? req.set(auth(token)) : req).send(body);
    };
    for (let i = 0; i < 5; i++) {
      await tap({ productId: p.id }, viewer.token).expect(204);
      await tap({ productId: q.id, deviceId: 'device-tap-1' }).expect(204);
      await tap({ productId: p.id }).expect(204); // nobody: accepted, never counted
    }
    // Signed in, the device id is ignored: still the same viewer.
    await tap({ productId: q.id, deviceId: 'device-tap-2' }, viewer.token).expect(204);
    await tap({ productId: p.id, deviceId: 'short' }).expect(400);
    await counters.flush();
    expect((await prisma.reel.findUniqueOrThrow({ where: { id: r } })).productTapCount).toBe(2);
  });

  it('follow with sourceReelId of another shop’s reel → follow saved with sourceReelId null', async () => {
    const o = newArea();
    const s = await shop(north(o, 1));
    const other = await shop(north(o, 1));
    const own = await reel(s);
    const foreign = await reel(other);
    const held = await reel(s, { moderationStatus: 'held' });
    const source = async (body: object | undefined) => {
      const viewer = await signInNewUser(app);
      const req = http().put(`/me/following/${s.handle}`).set(auth(viewer.token));
      await (body ? req.send(body) : req).expect(204);
      const row = await prisma.shopFollow.findUniqueOrThrow({
        where: { userId_sellerId: { userId: viewer.userId, sellerId: s.id } },
      });
      return row.sourceReelId;
    };
    expect(await source({ sourceReelId: foreign })).toBeNull();
    expect(await source({ sourceReelId: held })).toBeNull();
    expect(await source({ sourceReelId: randomUUID() })).toBeNull();
    expect(await source(undefined)).toBeNull();
    expect(await source({ sourceReelId: own })).toBe(own);
  });

  it('cursor pages don’t repeat items', async () => {
    const o = newArea();
    const a = await shop(north(o, 1));
    const b = await shop(north(o, 2));
    const all: string[] = [];
    for (let i = 0; i < 20; i++) {
      all.push(await reel(i % 2 ? a : b, { likeCount: i % 3 }));
    }
    const followed = await shop(north(o, 80));
    for (let i = 0; i < 3; i++) all.push(await reel(followed));
    const viewer = await signInNewUser(app);
    await http().put(`/me/following/${followed.handle}`).set(auth(viewer.token)).expect(204);

    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const q: Record<string, string | number> = { ...o, radiusKm: 5 };
      if (cursor) q.cursor = cursor;
      const res = await feed(q, viewer.token).expect(200);
      expect(res.body.items.length).toBeLessThanOrEqual(10);
      seen.push(...ids(res.body));
      cursor = res.body.next;
      pages += 1;
    } while (cursor && pages < 10);
    expect(pages).toBe(3);
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen.sort()).toEqual(all.sort());

    // A cursor is only good for the same place and radius.
    const first = await feed({ ...o, radiusKm: 5 }, viewer.token).expect(200);
    const bad = await feed({ ...o, radiusKm: 6, cursor: first.body.next }, viewer.token).expect(
      400,
    );
    expect(bad.body.error?.code ?? bad.body.code).toBe('invalid_cursor');
    await feed({ ...o, cursor: 'nonsense' }).expect(400);

    // Forged cursors are refused, not a 500.
    const real = JSON.parse(Buffer.from(first.body.next, 'base64url').toString('utf8'));
    const forge = (patch: object) =>
      Buffer.from(JSON.stringify({ ...real, ...patch })).toString('base64url');
    const future = new Date(Date.now() + 365 * 86_400_000 * 50).toISOString();
    const stale = new Date(Date.now() - 3 * 86_400_000).toISOString();
    for (const cursor of [
      forge({ asOf: future }),
      forge({ asOf: stale }),
      forge({ s: '9999999999999999999' }),
      forge({ s: '-9999999999999999999' }),
      forge({ p: 4 }),
    ]) {
      const res = await feed({ ...o, radiusKm: 5, cursor }, viewer.token).expect(400);
      expect(res.body.error?.code ?? res.body.code).toBe('invalid_cursor');
    }
  });

  it('nearby reels older than REELS_FEED_MAX_AGE_DAYS (60) are left out; older ones still rank', async () => {
    const o = newArea();
    const s = await shop(north(o, 1));
    const fresh = await reel(s);
    const day = 86_400_000;
    const oldish = await reel(s, { createdAt: new Date(Date.now() - 59 * day) });
    await reel(s, { createdAt: new Date(Date.now() - 61 * day) });
    await reel(s, { createdAt: new Date(Date.now() - 7 * 365 * day) });
    expect(ids((await feed({ ...o, radiusKm: 5 }).expect(200)).body)).toEqual([fresh, oldish]);
  });

  it('a reel whose video has no public file is left out of the page, not a 500', async () => {
    const o = newArea();
    const s = await shop(north(o, 1));
    const good = await reel(s);
    const bad = await reel(s);
    const row = await prisma.reel.findUniqueOrThrow({ where: { id: bad } });
    await prisma.mediaAsset.update({
      where: { id: row.videoMediaId },
      data: { storageKey: `private/${row.videoMediaId}.mp4` },
    });
    expect(ids((await feed({ ...o, radiusKm: 5 }).expect(200)).body)).toEqual([good]);
    await http().get(`/reels/${bad}`).expect(404);
  });

  it('a like on a reel that was held afterwards can still be removed', async () => {
    const o = newArea();
    const s = await shop(north(o, 1));
    const r = await reel(s);
    const viewer = await signInNewUser(app);
    await http().put(`/reels/${r}/like`).set(auth(viewer.token)).expect(200);
    const other = await signInNewUser(app);
    await http().put(`/reels/${r}/like`).set(auth(other.token)).expect(200);
    await prisma.reel.update({ where: { id: r }, data: { moderationStatus: 'held' } });
    await http().put(`/reels/${r}/like`).set(auth(viewer.token)).expect(404);
    // Someone who never liked it can't learn the hidden reel exists, nor its count.
    const stranger = await signInNewUser(app);
    const probe = await http().delete(`/reels/${r}/like`).set(auth(stranger.token)).expect(404);
    expect(probe.body.error?.code ?? probe.body.code).toBe('reel_not_found');
    expect(JSON.stringify(probe.body)).not.toContain('likes');
    // The person who liked it can take the like back; the count is not shown (0).
    const off = await http().delete(`/reels/${r}/like`).set(auth(viewer.token)).expect(200);
    expect(off.body).toEqual({ likes: 0, liked: false });
    expect((await prisma.reel.findUniqueOrThrow({ where: { id: r } })).likeCount).toBe(1);
    // Repeating it is now a 404: no like row left on a hidden reel.
    await http().delete(`/reels/${r}/like`).set(auth(viewer.token)).expect(404);
    await prisma.reel.update({ where: { id: r }, data: { deletedAt: new Date() } });
    await http().delete(`/reels/${r}/like`).set(auth(viewer.token)).expect(404);
  });

  it('watch rows older than 8 IST days are pruned daily', async () => {
    const o = newArea();
    const s = await shop(north(o, 1));
    const r = await reel(s);
    const { ReelsService } = await import('../src/modules/reels/reels.service.js');
    // 20 Dec 2026, 01:00 IST (still 19 Dec in UTC): today is the 20th, the cut-off the 12th.
    const now = new Date('2026-12-19T19:30:00Z');
    const key = `d:prune-${randomUUID()}`;
    await prisma.reelWatch.createMany({
      data: ['2026-12-11', '2026-12-12', '2026-12-19'].map((day) => ({
        reelId: r,
        viewerKey: key,
        day: new Date(`${day}T00:00:00Z`),
        lastSeenAt: new Date(`${day}T06:00:00Z`),
      })),
    });
    await app.get(ReelsService).pruneViews(now);
    const left = await prisma.reelWatch.findMany({
      where: { viewerKey: key },
      orderBy: { day: 'asc' },
    });
    expect(left.map((w) => w.day.toISOString().slice(0, 10))).toEqual(['2026-12-12', '2026-12-19']);
  });

  it('404s when the reels flag is off', async () => {
    await prisma.featureFlag.update({ where: { key: 'reels' }, data: { enabled: false } });
    app.get(FlagsService).invalidate();
    try {
      await http().get('/reels/feed').expect(404);
      await http().get(`/reels/${randomUUID()}`).expect(404);
      const viewer = await signInNewUser(app);
      const off = async (req: request.Test) => {
        const res = await req.expect(404);
        expect(res.body.error?.code ?? res.body.code).toBe('feature_off');
      };
      await off(
        http()
          .post(`/reels/${randomUUID()}/view`)
          .send({ watchedMs: 1, completed: true, deviceId: 'device-off-1' }),
      );
      await off(
        http()
          .post(`/reels/${randomUUID()}/product-tap`)
          .send({ productId: randomUUID(), deviceId: 'device-off-1' }),
      );
      await off(http().put(`/reels/${randomUUID()}/like`).set(auth(viewer.token)));
    } finally {
      await prisma.featureFlag.update({ where: { key: 'reels' }, data: { enabled: true } });
      app.get(FlagsService).invalidate();
    }
  });
});
