import { randomUUID } from 'node:crypto';
import {
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import {
  type CreateUploadRequest,
  type Image,
  isReelMediaPurpose,
  isVideoPurpose,
  type MediaAsset,
  type MediaPurpose,
  type UploadTicket,
} from '@xatu/shared';
import { Queue } from 'bullmq';
import type { Redis } from 'ioredis';
import { AppError } from '../../common/errors.js';
import { env } from '../../config/env.js';
import type { MediaAsset as MediaAssetRow, Prisma } from '../../generated/prisma/client.js';
import { OutboxRelay } from '../../outbox/outbox.relay.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { bullConnection, QUEUES } from '../../queue/queue.js';
import { IMAGE_VARIANTS, type ImageVariants, MEDIA_STORAGE, type MediaStorage } from './storage.js';

const UPLOAD_TICKET_SECONDS = 15 * 60;
/** Unposted reel uploads are swept after this long (Ruling 24). */
const UNATTACHED_REEL_MEDIA_MS = 24 * 3600_000;
/** Outbox topic: delete these assets' files (both reel keys too). */
export const MEDIA_FILES_DELETE = 'media.files_delete';

export interface MediaJob {
  mediaId: string;
}

/** Who may upload a reel video or cover; throws when not allowed (registered by the reels module). */
export type ReelUploadPolicy = (userId: string) => Promise<void>;

/** Upload tickets, status and ownership for media. Processing happens in MediaWorker. */
@Injectable()
export class MediaService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MediaService.name);
  private reelUploadPolicy?: ReelUploadPolicy;
  private readonly connection: Redis = bullConnection();
  readonly queue = new Queue<MediaJob>(QUEUES.media, {
    connection: this.connection,
    defaultJobOptions: {
      attempts: 5,
      backoff: { type: 'exponential', delay: 2_000 },
      removeOnComplete: 1_000,
      removeOnFail: false,
    },
  });

  constructor(
    private readonly prisma: PrismaService,
    @Inject(MEDIA_STORAGE) private readonly storage: MediaStorage,
    @Inject(IMAGE_VARIANTS) private readonly variants: ImageVariants,
    private readonly relay: OutboxRelay,
  ) {}

  onModuleInit(): void {
    this.relay.on(MEDIA_FILES_DELETE, async (m) => {
      const ids = m.payload.mediaIds;
      if (!Array.isArray(ids) || !ids.every((id): id is string => typeof id === 'string')) {
        this.logger.error(`Bad ${MEDIA_FILES_DELETE} payload; skipped`);
        return;
      }
      await this.deleteFiles(ids);
    });
  }

  /**
   * The reels module says who may upload reel videos and covers (flag on, own active shop).
   * Until it does, nobody may (fail closed).
   */
  setReelUploadPolicy(policy: ReelUploadPolicy): void {
    this.reelUploadPolicy = policy;
  }

  /**
   * Account deletion: removes the files (original upload, clean copy and generated sizes) of
   * these assets. Safe to run twice; a missing file counts as removed. Cloudflare's resized
   * copies are made from the clean copy and drop out of the edge cache when it expires. A reel
   * file may be at its private or its public key (or both, after a move cut short): both go.
   */
  async deleteFiles(mediaIds: string[]): Promise<void> {
    const assets = await this.prisma.mediaAsset.findMany({
      where: { id: { in: mediaIds } },
      select: { uploadKey: true, storageKey: true, purpose: true },
    });
    for (const a of assets) {
      await this.storage.delete(a.uploadKey);
      if (!a.storageKey) continue;
      const keys = isReelMediaPurpose(a.purpose)
        ? [reelKey(a.storageKey, 'private'), reelKey(a.storageKey, 'media')]
        : [a.storageKey];
      for (const key of keys) {
        await this.storage.delete(key);
        if (!key.startsWith('private/')) await this.variants.remove(key);
      }
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.queue.close();
    await this.connection.quit().catch(() => undefined);
  }

  /** Step 1: create a pending asset and a short-lived, single-object upload URL. */
  async createUpload(userId: string, input: CreateUploadRequest): Promise<UploadTicket> {
    if (isReelMediaPurpose(input.purpose)) {
      if (!this.reelUploadPolicy) {
        throw new AppError('forbidden', 'Reel uploads are not open.', HttpStatus.FORBIDDEN);
      }
      await this.reelUploadPolicy(userId);
    }
    if (isVideoPurpose(input.purpose) && input.byteSize > env.REELS_MAX_BYTES) {
      throw new AppError(
        'validation_failed',
        'Some fields are missing or invalid.',
        HttpStatus.BAD_REQUEST,
        [{ path: 'byteSize', message: 'This video is too big.' }],
      );
    }
    const id = randomUUID();
    const uploadKey = `uploads/${userId}/${id}`;
    const asset = await this.prisma.mediaAsset.create({
      data: {
        ownerId: userId,
        purpose: input.purpose,
        uploadKey,
        declaredType: input.contentType,
        declaredBytes: input.byteSize,
        capturedInApp: input.capturedInApp ?? false,
      },
    });
    const { url, headers } = await this.storage.createUploadUrl({
      key: uploadKey,
      contentType: input.contentType,
      byteSize: input.byteSize,
      expiresInSeconds: UPLOAD_TICKET_SECONDS,
    });
    return {
      mediaId: asset.id,
      uploadUrl: url,
      method: 'PUT',
      headers,
      expiresAt: new Date(Date.now() + UPLOAD_TICKET_SECONDS * 1000).toISOString(),
    };
  }

  /** Step 2: the phone says the upload finished; queue processing. Safe to call more than once. */
  async complete(userId: string, mediaId: string): Promise<MediaAsset> {
    const asset = await this.loadOwned(userId, mediaId);
    if (asset.status === 'pending') {
      // jobId = media id, so a repeated call never queues the same image twice.
      await this.queue.add('process', { mediaId: asset.id }, { jobId: asset.id });
    }
    return this.toView(asset);
  }

  async get(userId: string, mediaId: string): Promise<MediaAsset> {
    return this.toView(await this.loadOwned(userId, mediaId));
  }

  /** For other modules: a ready image of the right purpose that this user owns. */
  async requireReady(
    userId: string,
    mediaId: string,
    purpose: MediaPurpose,
  ): Promise<MediaAssetRow> {
    const asset = await this.loadOwned(userId, mediaId);
    if (asset.purpose !== purpose) {
      throw new AppError(
        'media_wrong_purpose',
        'This photo was uploaded for something else.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    if (asset.status !== 'ready') {
      throw new AppError(
        'media_not_ready',
        'The photo is still being processed.',
        HttpStatus.CONFLICT,
      );
    }
    return asset;
  }

  /** requireReady for several photos at once (all must pass). */
  async requireReadyMany(
    userId: string,
    mediaIds: string[],
    purpose: MediaPurpose,
  ): Promise<MediaAssetRow[]> {
    const assets: MediaAssetRow[] = [];
    for (const id of mediaIds) assets.push(await this.requireReady(userId, id, purpose));
    return assets;
  }

  /** True when every id is an asset this user owns, of `purpose`, and ready (repeats allowed). */
  async ownsReady(userId: string, mediaIds: string[], purpose: MediaPurpose): Promise<boolean> {
    const ids = [...new Set(mediaIds)];
    const count = await this.prisma.mediaAsset.count({
      where: { id: { in: ids }, ownerId: userId, purpose, status: 'ready' },
    });
    return count === ids.length;
  }

  /**
   * For reels: the ready, not yet posted reel video and cover this user owns, or null when either
   * is not theirs, not ready, of another purpose, or already used by a reel.
   */
  async readyReelAssets(
    userId: string,
    videoId: string,
    coverId: string,
  ): Promise<{ video: { storageKey: string; durationMs: number }; coverId: string } | null> {
    if (videoId === coverId) return null;
    const rows = await this.prisma.mediaAsset.findMany({
      where: {
        id: { in: [videoId, coverId] },
        ownerId: userId,
        status: 'ready',
        attachedAt: null,
      },
    });
    const video = rows.find((r) => r.id === videoId && r.purpose === 'reel_video');
    const cover = rows.find((r) => r.id === coverId && r.purpose === 'reel_cover');
    if (!video?.storageKey || !video.durationMs || !cover?.storageKey) return null;
    return { video: { storageKey: video.storageKey, durationMs: video.durationMs }, coverId };
  }

  /**
   * Inside the transaction that posts a reel: marks its two uploads as taken. False when either
   * is no longer a ready, unposted upload of this user (posted by a parallel request, or swept),
   * so the caller rolls back. The row locks this takes also keep the sweeper off them.
   */
  async attachReelAssets(
    tx: Prisma.TransactionClient,
    userId: string,
    mediaIds: [string, string],
  ): Promise<boolean> {
    const { count } = await tx.mediaAsset.updateMany({
      where: {
        id: { in: mediaIds },
        ownerId: userId,
        status: 'ready',
        attachedAt: null,
        purpose: { in: ['reel_video', 'reel_cover'] },
      },
      data: { attachedAt: new Date() },
    });
    return count === 2;
  }

  /**
   * Moves reel files to their public (`media/`) or private (`private/`) key. Safe to repeat and to
   * resume after a crash: each step looks at where the file is now. Order per file: copy to the
   * new key (and, for a public cover, prepare its sizes), point the row at it, then delete the old
   * copy. So the row never names a key that has no file. Throws on a storage error (retry).
   */
  async setReelFilesPublic(mediaIds: string[], isPublic: boolean): Promise<void> {
    const rows = await this.prisma.mediaAsset.findMany({
      where: { id: { in: mediaIds }, status: 'ready' },
    });
    const to = isPublic ? 'media' : 'private';
    const from = isPublic ? 'private' : 'media';
    for (const a of rows) {
      if (!a.storageKey || !isReelMediaPurpose(a.purpose)) continue;
      const target = reelKey(a.storageKey, to);
      const old = reelKey(a.storageKey, from);
      const isImage = a.purpose === 'reel_cover';
      if (a.storageKey !== target) {
        const copied = await this.storage.copy(a.storageKey, target, a.contentType ?? '');
        if (!copied && !(await this.storage.exists(target))) {
          // Both copies gone (deleted with the account, or by hand): nothing to move.
          this.logger.error(`Reel file ${a.id} missing at ${a.storageKey} and ${target}`);
          continue;
        }
        if (isImage && isPublic) {
          const body = await this.storage.read(target);
          if (body) await this.variants.register(target, body);
        }
        await this.prisma.mediaAsset.updateMany({
          where: { id: a.id, storageKey: a.storageKey },
          data: { storageKey: target },
        });
      }
      await this.storage.delete(old);
      if (isImage && !isPublic) await this.variants.remove(old);
    }
  }

  /**
   * Sweeps reel uploads that no reel took within 24 hours: marks them rejected ('unattached') and
   * queues their files for deletion in the same transaction (the outbox retries a failed delete).
   * Returns how many were swept. Run hourly by ReelsJobs; exposed for tests.
   */
  async sweepUnattachedReelMedia(now = new Date()): Promise<number> {
    const before = new Date(now.getTime() - UNATTACHED_REEL_MEDIA_MS);
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ id: string }[]>`
        UPDATE media_assets
        SET status = 'rejected', reject_reason = 'unattached', updated_at = now()
        WHERE id IN (
          SELECT id FROM media_assets
          WHERE attached_at IS NULL AND status = 'ready'
            AND purpose IN ('reel_video', 'reel_cover') AND ready_at < ${before}::timestamp
          ORDER BY ready_at
          LIMIT 1000
          FOR UPDATE SKIP LOCKED)
        RETURNING id`;
      if (rows.length > 0) {
        await tx.outboxEvent.create({
          data: {
            topic: MEDIA_FILES_DELETE,
            aggregateId: rows[0]!.id,
            payload: { mediaIds: rows.map((r) => r.id) },
          },
        });
      }
      return rows.length;
    });
  }

  /**
   * A reel video's URL for someone allowed to see it: the public URL for a published file, a
   * short-lived signed link for a private one (only with `allowPrivate`: the seller or staff),
   * else null (an unexpected key; the caller leaves the reel out).
   */
  async reelVideoUrl(storageKey: string | null, allowPrivate: boolean): Promise<string | null> {
    if (storageKey?.startsWith('media/')) return this.variants.publicUrl(storageKey);
    if (allowPrivate && storageKey?.startsWith('private/'))
      return this.storage.createReadUrl(storageKey, 3600);
    return null;
  }

  /** Short-lived links to private reel covers by id (for the seller and staff), card size. */
  async privateCoverUrls(mediaIds: string[]): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    if (mediaIds.length === 0) return out;
    const rows = await this.prisma.mediaAsset.findMany({
      where: { id: { in: mediaIds }, status: 'ready', purpose: 'reel_cover' },
      select: { id: true, storageKey: true },
    });
    for (const r of rows) {
      if (r.storageKey?.startsWith('private/'))
        out.set(r.id, await this.storage.createReadUrl(r.storageKey, 3600));
    }
    return out;
  }

  /**
   * A short-lived link to one private ready file (a request's voice note or photo), for a caller
   * that already checked the person may see it. Null if it isn't ready or isn't private.
   */
  async privateUrl(mediaId: string | null, expiresInSeconds = 600): Promise<string | null> {
    if (!mediaId) return null;
    const a = await this.prisma.mediaAsset.findUnique({ where: { id: mediaId } });
    if (!a || a.status !== 'ready' || !a.storageKey?.startsWith('private/')) return null;
    return this.storage.createReadUrl(a.storageKey, expiresInSeconds);
  }

  /**
   * Public URL of a ready reel video, built from its storage key at read time (never stored).
   * Callers check that the reel may be shown; private keys never get a public URL.
   */
  videoUrl(storageKey: string): string {
    if (!storageKey.startsWith('media/')) throw new Error(`Not a public media key: ${storageKey}`);
    return this.variants.publicUrl(storageKey);
  }

  /** Ready images by id, for other modules that store media ids (product photos). */
  async imagesFor(mediaIds: string[]): Promise<Map<string, Image>> {
    if (mediaIds.length === 0) return new Map();
    const rows = await this.prisma.mediaAsset.findMany({ where: { id: { in: mediaIds } } });
    const images = new Map<string, Image>();
    for (const row of rows) {
      const image = this.toImage(row);
      if (image) images.set(row.id, image);
    }
    return images;
  }

  /** Public image view built from the storage key (never stored URLs). */
  toImage(
    asset: Pick<
      MediaAssetRow,
      'id' | 'status' | 'storageKey' | 'width' | 'height' | 'blurhash'
    > | null,
  ): Image | null {
    if (
      !asset ||
      asset.status !== 'ready' ||
      !asset.storageKey ||
      !asset.width ||
      !asset.height ||
      !asset.blurhash ||
      asset.storageKey.startsWith('private/') // private evidence never gets a public URL
    )
      return null;
    return {
      id: asset.id,
      width: asset.width,
      height: asset.height,
      blurhash: asset.blurhash,
      urls: this.variants.urls(asset.storageKey),
    };
  }

  /**
   * Private photos (dispute evidence) as short-lived signed links. Callers must have checked
   * that the viewer is on the case (buyer, seller or staff) before calling this.
   */
  async privateImages(mediaIds: string[], expiresInSeconds = 600): Promise<Image[]> {
    if (mediaIds.length === 0) return [];
    const rows = await this.prisma.mediaAsset.findMany({ where: { id: { in: mediaIds } } });
    const byId = new Map(rows.map((r) => [r.id, r]));
    const images: Image[] = [];
    for (const id of mediaIds) {
      const a = byId.get(id);
      if (!a || a.status !== 'ready' || !a.storageKey?.startsWith('private/')) continue;
      const url = await this.storage.createReadUrl(a.storageKey, expiresInSeconds);
      images.push({
        id: a.id,
        width: a.width ?? 0,
        height: a.height ?? 0,
        blurhash: a.blurhash ?? '',
        urls: { thumb: url, card: url, full: url },
      });
    }
    return images;
  }

  private toView(asset: MediaAssetRow): MediaAsset {
    return {
      id: asset.id,
      purpose: asset.purpose,
      status: asset.status,
      rejectReason: asset.rejectReason,
      image: this.toImage(asset),
    };
  }

  private async loadOwned(userId: string, mediaId: string): Promise<MediaAssetRow> {
    const asset = await this.prisma.mediaAsset.findUnique({ where: { id: mediaId } });
    if (!asset) throw new AppError('media_not_found', 'Photo not found.', HttpStatus.NOT_FOUND);
    if (asset.ownerId !== userId)
      throw new AppError('forbidden', 'You can only use your own photos.', HttpStatus.FORBIDDEN);
    return asset;
  }
}

/** The same file name under the other prefix: private/<id>.<ext> <-> media/<id>.<ext>. */
function reelKey(storageKey: string, prefix: 'private' | 'media'): string {
  return `${prefix}/${storageKey.slice(storageKey.indexOf('/') + 1)}`;
}
