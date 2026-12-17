import type { INestApplication } from '@nestjs/common';
import type { MediaPurpose } from '@xatu/shared';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import sharp from 'sharp';
import request from 'supertest';
import { localPath } from '../../src/modules/media/local-storage.js';
import type { PrismaService } from '../../src/prisma/prisma.service.js';

/** Uploads a generated photo the way the phone does and waits until the worker marks it ready. */
export async function readyPhoto(
  app: INestApplication,
  token: string,
  purpose: MediaPurpose = 'product_photo',
): Promise<string> {
  const http = () => request(app.getHttpServer());
  const body = await sharp({
    create: { width: 800, height: 800, channels: 3, background: '#e3a62f' },
  })
    .jpeg()
    .toBuffer();
  const ticket = await http()
    .post('/media/uploads')
    .set('Authorization', `Bearer ${token}`)
    .send({ purpose, contentType: 'image/jpeg', byteSize: body.length })
    .expect(201);
  const { mediaId, uploadUrl } = ticket.body as { mediaId: string; uploadUrl: string };
  await http()
    .put(new URL(uploadUrl).pathname)
    .set('Content-Type', 'image/jpeg')
    .send(body)
    .expect(200);
  await http()
    .post(`/media/${mediaId}/complete`)
    .set('Authorization', `Bearer ${token}`)
    .expect(200);
  for (let i = 0; i < 100; i++) {
    const res = await http()
      .get(`/media/${mediaId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    if (res.body.status === 'ready') return mediaId;
    if (res.body.status === 'rejected') throw new Error(`Photo rejected: ${res.body.rejectReason}`);
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('Timed out waiting for the photo');
}

/** Starts an upload but never sends it, so the asset stays pending. */
export async function pendingPhoto(app: INestApplication, token: string): Promise<string> {
  const res = await request(app.getHttpServer())
    .post('/media/uploads')
    .set('Authorization', `Bearer ${token}`)
    .send({ purpose: 'product_photo', contentType: 'image/jpeg', byteSize: 1000 })
    .expect(201);
  return res.body.mediaId as string;
}

/** Uploads a fake .m4a voice note of `durationMs` and waits until it's ready or rejected. */
export async function voiceNote(
  app: INestApplication,
  token: string,
  durationMs: number,
  purpose: MediaPurpose = 'request_voice_note',
): Promise<{ mediaId: string; status: string; rejectReason: string | null }> {
  const { fakeM4a } = await import('../../src/modules/media/audio-processor.js');
  const http = () => request(app.getHttpServer());
  const body = fakeM4a(durationMs);
  const ticket = await http()
    .post('/media/uploads')
    .set('Authorization', `Bearer ${token}`)
    .send({ purpose, contentType: 'audio/mp4', byteSize: body.length })
    .expect(201);
  const { mediaId, uploadUrl } = ticket.body as { mediaId: string; uploadUrl: string };
  await http()
    .put(new URL(uploadUrl).pathname)
    .set('Content-Type', 'audio/mp4')
    .send(body)
    .expect(200);
  await http()
    .post(`/media/${mediaId}/complete`)
    .set('Authorization', `Bearer ${token}`)
    .expect(200);
  for (let i = 0; i < 100; i++) {
    const res = await http()
      .get(`/media/${mediaId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    if (res.body.status === 'ready' || res.body.status === 'rejected') {
      return { mediaId, status: res.body.status, rejectReason: res.body.rejectReason };
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('Voice note never finished processing');
}

/**
 * A ready reel video owned by `ownerId`, written straight to the database (the video worker has
 * its own tests). `durationMs` defaults to 20 seconds. By default it is an unposted upload: its
 * file sits under the private key, as the worker leaves it. `published: true` makes it look like
 * the video of a posted reel (public key, no file), for tests that create reels directly.
 */
export async function readyReelVideo(
  prisma: PrismaService,
  ownerId: string,
  durationMs = 20_000,
  opts: { published?: boolean } = {},
): Promise<string> {
  const id = randomUUID();
  const storageKey = opts.published ? `media/${id}.mp4` : `private/${id}.mp4`;
  if (!opts.published) {
    const path = localPath(storageKey);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, Buffer.from(`fake mp4 ${id}`));
  }
  await prisma.mediaAsset.create({
    data: {
      id,
      ownerId,
      purpose: 'reel_video',
      status: 'ready',
      uploadKey: `uploads/${id}`,
      storageKey,
      declaredType: 'video/mp4',
      declaredBytes: 5_000_000,
      contentType: 'video/mp4',
      byteSize: 5_000_000,
      width: 720,
      height: 1280,
      durationMs,
      readyAt: new Date(),
      ...(opts.published ? { attachedAt: new Date() } : {}),
    },
  });
  return id;
}
