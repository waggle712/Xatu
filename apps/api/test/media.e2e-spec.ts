import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import sharp from 'sharp';
import request from 'supertest';
import { env } from '../src/config/env.js';
import { FlagsService } from '../src/modules/flags/flags.service.js';
import { localPath } from '../src/modules/media/local-storage.js';
import { MediaService } from '../src/modules/media/media.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { clearRateLimits, createTestApp, signInNewUser } from './support/app.js';

// Runs against Testcontainers with the local media storage (see test/global-setup.ts).
describe('Media pipeline (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());

  async function photo(width = 900, height = 700): Promise<Buffer> {
    return sharp({ create: { width, height, channels: 3, background: '#c98a96' } })
      .jpeg()
      .withExif({
        IFD0: { Make: 'TestCam' },
        IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '10/1 49/1 42/1' },
      })
      .toBuffer();
  }

  /** Requests a ticket and PUTs the bytes to it, like the phone does. */
  async function upload(
    token: string,
    body: Buffer,
    opts: { contentType?: string; purpose?: string; declaredBytes?: number } = {},
  ) {
    const contentType = opts.contentType ?? 'image/jpeg';
    const ticket = await http()
      .post('/media/uploads')
      .set('Authorization', `Bearer ${token}`)
      .send({
        purpose: opts.purpose ?? 'shop_cover',
        contentType,
        byteSize: opts.declaredBytes ?? body.length,
      })
      .expect(201);
    const path = new URL(ticket.body.uploadUrl).pathname;
    return {
      ticket: ticket.body as { mediaId: string; uploadUrl: string },
      put: () => http().put(path).set('Content-Type', contentType).send(body),
    };
  }

  async function waitFor(token: string, mediaId: string, status: 'ready' | 'rejected') {
    for (let i = 0; i < 100; i++) {
      const res = await http()
        .get(`/media/${mediaId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      if (res.body.status === status) return res.body;
      if (res.body.status === 'ready' || res.body.status === 'rejected')
        throw new Error(`Expected ${status}, got ${res.body.status} (${res.body.rejectReason})`);
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error('Timed out waiting for media processing');
  }

  beforeAll(async () => {
    ({ app } = await createTestApp());
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => clearRateLimits(app));
  afterAll(async () => app.close());

  it('uploads, processes and serves an image with GPS removed', async () => {
    const { token } = await signInNewUser(app);
    const { ticket, put } = await upload(token, await photo());
    await put().expect(200);
    await http()
      .post(`/media/${ticket.mediaId}/complete`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const ready = await waitFor(token, ticket.mediaId, 'ready');
    expect(ready.image).toMatchObject({ width: 900, height: 700, blurhash: expect.any(String) });
    expect(Object.keys(ready.image.urls)).toEqual(['thumb', 'card', 'full']);

    const row = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: ticket.mediaId } });
    expect(row.storageKey).toBe(`media/${ticket.mediaId}.jpg`);
    const stored = await sharp(localPath(row.storageKey!)).metadata();
    expect(stored.exif).toBeUndefined();
    expect(existsSync(localPath(row.uploadKey))).toBe(false); // original upload deleted

    const thumbPath = new URL(ready.image.urls.thumb).pathname;
    const thumb = await http().get(thumbPath).expect(200);
    expect((await sharp(thumb.body as Buffer).metadata()).width).toBe(320);

    expect(
      await prisma.outboxEvent.count({
        where: { topic: 'media.ready', aggregateId: ticket.mediaId },
      }),
    ).toBe(1);
  });

  it('keeps dispute evidence private: no public URL, only short-lived signed links', async () => {
    const { token } = await signInNewUser(app);
    const { ticket, put } = await upload(token, await photo(), { purpose: 'dispute_evidence' });
    await put().expect(200);
    await http()
      .post(`/media/${ticket.mediaId}/complete`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const ready = await waitFor(token, ticket.mediaId, 'ready');
    expect(ready.image).toBeNull();

    const row = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: ticket.mediaId } });
    expect(row.storageKey).toBe(`private/${ticket.mediaId}.jpg`);
    await http().get(`/media/local/file/${row.storageKey}`).expect(404);
    await http().get(`/media/local/file/${row.uploadKey}`).expect(404);

    const [signed] = await app.get(MediaService).privateImages([ticket.mediaId], 60);
    const served = await http().get(new URL(signed!.urls.full).pathname).expect(200);
    expect(served.headers['cache-control']).toBe('private, no-store');
    await http().get('/media/local/private/forged.token').expect(404);
  });

  it('completing twice processes once', async () => {
    const { token } = await signInNewUser(app);
    const { ticket, put } = await upload(token, await photo());
    await put().expect(200);
    for (let i = 0; i < 3; i++)
      await http()
        .post(`/media/${ticket.mediaId}/complete`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
    await waitFor(token, ticket.mediaId, 'ready');
    expect(
      await prisma.outboxEvent.count({
        where: { topic: 'media.ready', aggregateId: ticket.mediaId },
      }),
    ).toBe(1);
  });

  it('rejects a file that is not really an image, without retrying', async () => {
    const { token } = await signInNewUser(app);
    const fake = Buffer.from('%PDF-1.7 pretending to be a photo'.padEnd(400, ' '));
    const { ticket, put } = await upload(token, fake);
    await put().expect(200);
    await http()
      .post(`/media/${ticket.mediaId}/complete`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const rejected = await waitFor(token, ticket.mediaId, 'rejected');
    expect(rejected).toMatchObject({ rejectReason: 'not_an_image', image: null });
    const row = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: ticket.mediaId } });
    expect(row.attempts).toBe(1);
  });

  it('refuses uploads that do not match the signed request', async () => {
    const { token } = await signInNewUser(app);
    const body = await photo();
    const declaredSmaller = await upload(token, body, { declaredBytes: body.length - 10 });
    await declaredSmaller.put().expect(403);
    await http()
      .put('/media/local/upload/forged.token')
      .set('Content-Type', 'image/jpeg')
      .send(body)
      .expect(403);
  });

  it('validates the upload request', async () => {
    const { token } = await signInNewUser(app);
    const auth = { Authorization: `Bearer ${token}` };
    await http()
      .post('/media/uploads')
      .set(auth)
      .send({ purpose: 'shop_cover', contentType: 'image/gif', byteSize: 100 })
      .expect(400);
    await http()
      .post('/media/uploads')
      .set(auth)
      .send({ purpose: 'shop_cover', contentType: 'image/jpeg', byteSize: 11 * 1024 * 1024 })
      .expect(400);
    await http()
      .post('/media/uploads')
      .send({ purpose: 'shop_cover', contentType: 'image/jpeg', byteSize: 100 })
      .expect(401);
  });

  it('retries a missing upload, then dead-letters it and marks it rejected', async () => {
    const { token } = await signInNewUser(app);
    const { ticket } = await upload(token, await photo()); // never PUT
    const media = app.get(MediaService);
    await media.queue.add(
      'process',
      { mediaId: ticket.mediaId },
      { jobId: `dlq-${ticket.mediaId}`, attempts: 2, backoff: { type: 'fixed', delay: 50 } },
    );
    const rejected = await waitFor(token, ticket.mediaId, 'rejected');
    expect(rejected.rejectReason).toBe('processing_failed');
    const row = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: ticket.mediaId } });
    expect(row.attempts).toBe(2);
  });

  describe('ownership: one user can never use another user’s photo', () => {
    it('refuses to read, complete or attach someone else’s media', async () => {
      const a = await signInNewUser(app);
      const b = await signInNewUser(app);
      const { ticket, put } = await upload(a.token, await photo());
      await put().expect(200);
      await http()
        .post(`/media/${ticket.mediaId}/complete`)
        .set('Authorization', `Bearer ${a.token}`)
        .expect(200);
      await waitFor(a.token, ticket.mediaId, 'ready');

      await http()
        .get(`/media/${ticket.mediaId}`)
        .set('Authorization', `Bearer ${b.token}`)
        .expect(403);
      await http()
        .post(`/media/${ticket.mediaId}/complete`)
        .set('Authorization', `Bearer ${b.token}`)
        .expect(403);

      const category = await prisma.category.upsert({
        where: { slug: 'terracotta' },
        update: {},
        create: { slug: 'terracotta', nameEn: 'Terracotta', nameTa: 'சுடுமண்' },
      });
      const shopB = await http()
        .post('/sellers')
        .set('Authorization', `Bearer ${b.token}`)
        .send({
          businessName: 'Shop B',
          handle: `b_${Date.now().toString(36)}`,
          categoryId: category.id,
        })
        .expect(201);
      const res = await http()
        .patch(`/sellers/${shopB.body.id}`)
        .set('Authorization', `Bearer ${b.token}`)
        .send({ coverMediaId: ticket.mediaId })
        .expect(403);
      expect(res.body.error.code).toBe('forbidden');
    });
  });

  describe('reels', () => {
    const clip = (name: string) =>
      readFileSync(new URL(`./fixtures/video/${name}`, import.meta.url));

    beforeAll(async () => {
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
    afterAll(async () => {
      await prisma.featureFlag.deleteMany({ where: { key: 'reels' } });
      app.get(FlagsService).invalidate();
    });

    /** Reel uploads need an active shop (Ruling 24). */
    async function seller(): Promise<{ token: string }> {
      const user = await signInNewUser(app);
      const category = await prisma.category.upsert({
        where: { slug: 'terracotta' },
        update: {},
        create: { slug: 'terracotta', nameEn: 'Terracotta', nameTa: 'சுடுமண்' },
      });
      const shop = await http()
        .post('/sellers')
        .set('Authorization', `Bearer ${user.token}`)
        .send({
          businessName: 'Reel Media Shop',
          handle: `rm_${randomUUID().slice(0, 8)}`,
          categoryId: category.id,
        })
        .expect(201);
      await prisma.sellerProfile.update({
        where: { id: shop.body.id },
        data: { status: 'active' },
      });
      return user;
    }

    async function finish(token: string, body: Buffer, opts: { contentType?: string } = {}) {
      const { ticket, put } = await upload(token, body, {
        purpose: 'reel_video',
        contentType: opts.contentType ?? 'video/mp4',
      });
      await put().expect(200);
      await http()
        .post(`/media/${ticket.mediaId}/complete`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      return ticket.mediaId;
    }

    it('checks a reel video, wipes its location, keeps it private, and serves it once published', async () => {
      const { token } = await seller();
      const input = clip('clip-30s-location.mp4');
      const mediaId = await finish(token, input);
      const ready = await waitFor(token, mediaId, 'ready');
      expect(ready.image).toBeNull(); // no image variants for a video

      const row = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: mediaId } });
      expect(row).toMatchObject({
        storageKey: `private/${mediaId}.mp4`,
        contentType: 'video/mp4',
        byteSize: input.length,
        width: 64,
        height: 114,
      });
      expect(Math.abs(row.durationMs! - 30_000)).toBeLessThan(200);
      const stored = readFileSync(localPath(row.storageKey!));
      expect(stored.includes(Buffer.from('\u00a9xyz', 'latin1'))).toBe(false);
      expect(stored.includes(Buffer.from('+10.7905'))).toBe(false);
      expect(existsSync(localPath(row.uploadKey))).toBe(false);
      expect(
        await prisma.outboxEvent.count({ where: { topic: 'media.ready', aggregateId: mediaId } }),
      ).toBe(1);

      // Not posted yet: nothing public.
      expect(() => app.get(MediaService).videoUrl(row.storageKey!)).toThrow();
      await http().get(`/media/local/file/media/${mediaId}.mp4`).expect(404);
      await app.get(MediaService).setReelFilesPublic([mediaId], true);
      const published = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: mediaId } });
      expect(published.storageKey).toMatch(
        new RegExp(`^media/reels/${mediaId}-[A-Za-z0-9_-]+\\.mp4$`),
      );
      expect(existsSync(localPath(row.storageKey!))).toBe(false);
      const url = app.get(MediaService).videoUrl(published.storageKey!);
      expect(url).toContain(published.storageKey);
      const served = await http().get(new URL(url).pathname).responseType('blob').expect(200);
      expect(served.headers['content-type']).toBe('video/mp4');
      expect((served.body as Buffer).equals(stored)).toBe(true);
      const part = await http()
        .get(new URL(url).pathname)
        .set('Range', 'bytes=0-99')
        .responseType('blob')
        .expect(206);
      expect((part.body as Buffer).length).toBe(100);
      // Ruling 28: reel files are cached for 5 minutes only.
      expect(served.headers['cache-control']).toBe('public, max-age=300');
      expect(() => app.get(MediaService).videoUrl(`private/${mediaId}.mp4`)).toThrow();
    });

    it('rejects a photo sent as a reel video, once, with the reason stored', async () => {
      const { token } = await seller();
      const mediaId = await finish(token, await photo());
      const rejected = await waitFor(token, mediaId, 'rejected');
      expect(rejected.rejectReason).toBe('not_video');
      const row = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: mediaId } });
      expect(row.attempts).toBe(1);
      expect(row.storageKey).toBeNull();
    });

    it('rejects clips that are too short or too long', async () => {
      const { token } = await seller();
      const short = await finish(token, clip('clip-3s.mp4'));
      expect((await waitFor(token, short, 'rejected')).rejectReason).toBe('too_short');
      const long = await finish(token, clip('clip-95s.mp4'));
      expect((await waitFor(token, long, 'rejected')).rejectReason).toBe('too_long');
    });

    it('validates the reel upload request', async () => {
      const { token } = await seller();
      const auth = { Authorization: `Bearer ${token}` };
      const res = await http()
        .post('/media/uploads')
        .set(auth)
        .send({
          purpose: 'reel_video',
          contentType: 'video/mp4',
          byteSize: env.REELS_MAX_BYTES + 1,
        })
        .expect(400);
      expect(res.body.error.code).toBe('validation_failed');
      await http()
        .post('/media/uploads')
        .set(auth)
        .send({ purpose: 'reel_video', contentType: 'video/mp4', byteSize: env.REELS_MAX_BYTES })
        .expect(201);
      await http()
        .post('/media/uploads')
        .set(auth)
        .send({ purpose: 'reel_video', contentType: 'image/jpeg', byteSize: 1000 })
        .expect(400);
      await http()
        .post('/media/uploads')
        .set(auth)
        .send({ purpose: 'product_photo', contentType: 'video/mp4', byteSize: 1000 })
        .expect(400);
    });

    it('a reel cover is private until posted, then a public photo with the three sizes', async () => {
      const { token } = await seller();
      const { ticket, put } = await upload(token, await photo(), { purpose: 'reel_cover' });
      await put().expect(200);
      await http()
        .post(`/media/${ticket.mediaId}/complete`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      const ready = await waitFor(token, ticket.mediaId, 'ready');
      expect(ready.image).toBeNull();
      const row = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: ticket.mediaId } });
      expect(row.storageKey).toBe(`private/${ticket.mediaId}.jpg`);
      await app.get(MediaService).setReelFilesPublic([ticket.mediaId], true);
      const after = await http()
        .get(`/media/${ticket.mediaId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(Object.keys(after.body.image.urls)).toEqual(['thumb', 'card', 'full']);
      await http().get(new URL(after.body.image.urls.card).pathname).expect(200);
      // And back to private: the public copy and its sizes are gone.
      await app.get(MediaService).setReelFilesPublic([ticket.mediaId], false);
      await http().get(new URL(after.body.image.urls.card).pathname).expect(404);
      expect(existsSync(localPath(`private/${ticket.mediaId}.jpg`))).toBe(true);
      expect(existsSync(localPath(`media/${ticket.mediaId}.jpg`))).toBe(false);
    });

    it('serves only reel videos and variants publicly, never uploads or private files', async () => {
      await http().get('/media/local/file/media/not-a-uuid.mp4').expect(404);
      await http().get('/media/local/file/media/../private/x.mp4').expect(404);
      await http().get('/media/local/file/uploads/x/y').expect(404);
    });
  });

  it('sets a ready photo as the shop cover and shows it on the public page', async () => {
    const { token } = await signInNewUser(app);
    const category = await prisma.category.upsert({
      where: { slug: 'terracotta' },
      update: {},
      create: { slug: 'terracotta', nameEn: 'Terracotta', nameTa: 'சுடுமண்' },
    });
    const shop = await http()
      .post('/sellers')
      .set('Authorization', `Bearer ${token}`)
      .send({
        businessName: 'Cover Shop',
        handle: `c_${Date.now().toString(36)}`,
        categoryId: category.id,
      })
      .expect(201);

    const pending = await upload(token, await photo());
    await http()
      .patch(`/sellers/${shop.body.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ coverMediaId: pending.ticket.mediaId })
      .expect(409);

    const product = await upload(token, await photo(), { purpose: 'product_photo' });
    await product.put().expect(200);
    await http()
      .post(`/media/${product.ticket.mediaId}/complete`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    await waitFor(token, product.ticket.mediaId, 'ready');
    await http()
      .patch(`/sellers/${shop.body.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ coverMediaId: product.ticket.mediaId })
      .expect(422);

    await pending.put().expect(200);
    await http()
      .post(`/media/${pending.ticket.mediaId}/complete`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    await waitFor(token, pending.ticket.mediaId, 'ready');
    const updated = await http()
      .patch(`/sellers/${shop.body.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ coverMediaId: pending.ticket.mediaId })
      .expect(200);
    expect(updated.body.cover).toMatchObject({
      id: pending.ticket.mediaId,
      blurhash: expect.any(String),
    });

    await prisma.sellerProfile.update({ where: { id: shop.body.id }, data: { status: 'active' } });
    const pub = await http().get(`/shops/${shop.body.handle}`).expect(200);
    expect(pub.body.cover.urls.card).toContain(env.PUBLIC_API_URL);
  });
});
